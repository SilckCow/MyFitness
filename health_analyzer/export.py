"""Export Apple Health aggregated data to Excel and standalone Plotly HTML files."""

from __future__ import annotations

from pathlib import Path
import pandas as pd
import plotly.graph_objects as go
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.utils import get_column_letter

from .activity_analysis import METRIC_CONFIG


# --- Excel ------------------------------------------------------------------

_HEADER_FILL = PatternFill(start_color="1565C0", end_color="1565C0", fill_type="solid")
_HEADER_FONT = Font(color="FFFFFF", bold=True)
_ALT_FILL = PatternFill(start_color="E3F2FD", end_color="E3F2FD", fill_type="solid")


def _style_sheet(ws, header_row: list[str]) -> None:
    """Apply basic styling to a worksheet."""
    for col_idx, header in enumerate(header_row, start=1):
        cell = ws.cell(row=1, column=col_idx)
        cell.value = header
        cell.fill = _HEADER_FILL
        cell.font = _HEADER_FONT
        cell.alignment = Alignment(horizontal="center")
        ws.column_dimensions[get_column_letter(col_idx)].width = max(14, len(header) + 2)

    # Alternate row shading
    for row_idx in range(2, ws.max_row + 1):
        if row_idx % 2 == 0:
            for col_idx in range(1, ws.max_column + 1):
                ws.cell(row=row_idx, column=col_idx).fill = _ALT_FILL


def _df_to_sheet(df: pd.DataFrame, ws) -> None:
    """Write a DataFrame to a worksheet (no headers written yet)."""
    if df.empty:
        ws.cell(row=1, column=1).value = "Nessun dato disponibile"
        return

    # Format date column
    df = df.copy()
    if "date" in df.columns:
        df["date"] = df["date"].dt.strftime("%Y-%m-%d")

    headers = list(df.columns)
    _style_sheet(ws, headers)

    for row_idx, row in enumerate(df.itertuples(index=False), start=2):
        for col_idx, val in enumerate(row, start=1):
            ws.cell(row=row_idx, column=col_idx).value = (
                round(val, 2) if isinstance(val, float) else val
            )


def to_excel(
    aggregations: dict[str, dict[str, pd.DataFrame]],
    workouts_df: pd.DataFrame,
    filepath,
    training_exercises_df: pd.DataFrame | None = None,
    nutrition_foods_df: pd.DataFrame | None = None,
    analytics: dict | None = None,
) -> None:
    """
    Write all aggregated metrics to an Excel workbook.

    Sheet naming: 'MetricName_daily', 'MetricName_weekly', 'MetricName_monthly'
    Workouts get their own sheet per period.
    """
    # Only resolve as filesystem path when it's a str/Path (not a file-like BytesIO)
    if isinstance(filepath, (str, Path)):
        filepath = Path(filepath)
        filepath.parent.mkdir(parents=True, exist_ok=True)

    with pd.ExcelWriter(filepath, engine="openpyxl") as writer:
        for metric, periods in aggregations.items():
            cfg = METRIC_CONFIG.get(metric, {})
            label = cfg.get("label", metric)[:18]  # Excel sheet name limit ~31 chars

            for period, df in periods.items():
                sheet_name = f"{label}_{period[0].upper()}"  # e.g. "Passi_D"
                if df.empty:
                    continue
                df_out = df.copy()
                if "date" in df_out.columns:
                    df_out["date"] = pd.to_datetime(df_out["date"]).dt.strftime("%Y-%m-%d")
                df_out.to_excel(writer, sheet_name=sheet_name, index=False)

                ws = writer.sheets[sheet_name]
                _style_sheet(ws, list(df_out.columns))
                # Re-apply row colouring
                for row_idx in range(2, ws.max_row + 1):
                    if row_idx % 2 == 0:
                        for col_idx in range(1, ws.max_column + 1):
                            ws.cell(row=row_idx, column=col_idx).fill = _ALT_FILL

        # Workouts raw sheet
        if not workouts_df.empty:
            df_out = workouts_df.copy()
            if "date" in df_out.columns:
                df_out["date"] = pd.to_datetime(df_out["date"]).dt.strftime("%Y-%m-%d")
            if "start" in df_out.columns:
                df_out["start"] = pd.to_datetime(df_out["start"]).dt.strftime("%Y-%m-%d %H:%M")
            if "end" in df_out.columns:
                df_out["end"] = pd.to_datetime(df_out["end"]).dt.strftime("%Y-%m-%d %H:%M")
            df_out.to_excel(writer, sheet_name="Allenamenti_raw", index=False)
            ws = writer.sheets["Allenamenti_raw"]
            _style_sheet(ws, list(df_out.columns))

        # Training exercises raw sheet
        if training_exercises_df is not None and not training_exercises_df.empty:
            df_out = training_exercises_df.copy()
            if "date" in df_out.columns:
                df_out["date"] = pd.to_datetime(df_out["date"]).dt.strftime("%Y-%m-%d")
            df_out.to_excel(writer, sheet_name="Training_esercizi", index=False)
            ws = writer.sheets["Training_esercizi"]
            _style_sheet(ws, list(df_out.columns))
            for row_idx in range(2, ws.max_row + 1):
                if row_idx % 2 == 0:
                    for col_idx in range(1, ws.max_column + 1):
                        ws.cell(row=row_idx, column=col_idx).fill = _ALT_FILL

        # Nutrition food-level detail sheet
        if nutrition_foods_df is not None and not nutrition_foods_df.empty:
            df_out = nutrition_foods_df.copy()
            if "date" in df_out.columns:
                df_out["date"] = pd.to_datetime(df_out["date"]).dt.strftime("%Y-%m-%d")
            df_out.to_excel(writer, sheet_name="Nutr_diario", index=False)
            ws = writer.sheets["Nutr_diario"]
            _style_sheet(ws, list(df_out.columns))
            for row_idx in range(2, ws.max_row + 1):
                if row_idx % 2 == 0:
                    for col_idx in range(1, ws.max_column + 1):
                        ws.cell(row=row_idx, column=col_idx).fill = _ALT_FILL

        # Analytics (scores + training computed)
        if analytics:
            _add_analytics_sheets(writer, analytics)


# --- Analytics sheets helper ------------------------------------------------

def _add_analytics_sheets(writer: "pd.ExcelWriter", analytics: dict) -> None:
    """Add score and training-computed sheets to an open ExcelWriter."""
    scores = analytics.get("scores", {})
    tc = analytics.get("training_computed", {})

    def _flatten(data, col_name: str = "value") -> pd.DataFrame:
        if isinstance(data, list):
            rows = data
        elif isinstance(data, dict):
            for p in ("D", "W", "M"):
                if data.get(p):
                    rows = data[p]
                    break
            else:
                return pd.DataFrame()
        else:
            return pd.DataFrame()
        if not rows:
            return pd.DataFrame()
        df = pd.DataFrame(rows)
        if df.empty or "date" not in df.columns:
            return pd.DataFrame()
        df["date"] = pd.to_datetime(df["date"], errors="coerce")
        df = df.dropna(subset=["date"])
        df["date"] = df["date"].dt.strftime("%Y-%m-%d")
        if col_name != "value" and "value" in df.columns:
            df = df.rename(columns={"value": col_name})
        return df

    def _write_df(df: pd.DataFrame, sheet_name: str) -> None:
        if df is None or df.empty:
            return
        sname = sheet_name[:31]
        df.to_excel(writer, sheet_name=sname, index=False)
        ws = writer.sheets[sname]
        _style_sheet(ws, list(df.columns))
        for row_idx in range(2, ws.max_row + 1):
            if row_idx % 2 == 0:
                for col_idx in range(1, ws.max_column + 1):
                    ws.cell(row=row_idx, column=col_idx).fill = _ALT_FILL

    def _merge_series(mapping: list) -> pd.DataFrame:
        parts = []
        for data, col_name in mapping:
            df_s = _flatten(data, col_name)
            if not df_s.empty:
                cols = [c for c in df_s.columns if c != "date"]
                if cols:
                    parts.append(df_s[["date"] + cols].set_index("date"))
        if not parts:
            return pd.DataFrame()
        merged = pd.concat(parts, axis=1, join="outer").reset_index()
        merged = merged.rename(columns={"index": "date"}).sort_values("date").reset_index(drop=True)
        for c in merged.columns:
            if c != "date":
                merged[c] = pd.to_numeric(merged[c], errors="coerce").round(2)
        return merged

    # --- 1. Riepilogo -------------------------------------------------------
    score_meta = [
        ("recovery",             "Recovery Score",            "0-100",  "≥67=buono · 34-67=medio · <34=scarso"),
        ("exertion",             "Exertion Score",            "0-10",   "<2=sedentario · 4-6=moderato · >8=intenso"),
        ("stress",               "Stress Score",              "0-100",  "(FC_media-RHR)/RHR×100"),
        ("sleep_quality",        "Sleep Quality Score",       "0-100",  "≥75=ottimo · 50-75=norma · <50=scarso"),
        ("sleep_debt",           "Sleep Debt",                "ore",    "debito cumulato rolling 14gg"),
        ("net_energy",           "Net Energy",                "kcal",   "surplus(+) / deficit(-)"),
        ("ffmi",                 "FFMI",                      "kg/m²",  "20-22=buono · 22-25=eccellente"),
        ("muscle_fat_ratio",     "Rapporto Muscolo/Grasso",   "x",      ">2.0=ottimale"),
        ("hydration_index",      "Hydration Index",           "%",      "target 70-75%"),
        ("ans_balance",          "ANS Balance",               "σ",      "+= parasimpatico · -= simpatico"),
        ("effective_deficit",    "Deficit/Surplus effettivo", "kcal",   "±200=norma · ±500=moderato"),
        ("protein_per_lean_kg",  "Proteine per kg magra",     "g/kg",   "target 1.6-2.2 g/kg"),
        ("hr_dip",               "HR Dip notturno",           "%",      "target ≥10%"),
        ("restorative_sleep_pct","Sonno ristoratore",         "%",      "target >40%"),
        ("metabolic_risk",       "Rischio metabolico",        "0-100",  "<30=basso · 30-60=medio · >60=alto"),
        ("metabolic_age_delta",  "Delta età metabolica",      "anni",   "<0=metabolismo più giovane dell'età"),
    ]
    tc_meta = [
        ("tonnage",             "Tonnellaggio sessione",     "t"),
        ("training_density",    "Densità allenamento",       "kg/min"),
        ("fatigue_index",       "Indice fatica intra-sessione","0-1"),
        ("trimp",               "TRIMP",                     "u.a."),
        ("training_effect_hrv", "Effetto su HRV (ΔHRV)",    "ms"),
    ]
    summary_rows = []
    for key, label, unit, note in score_meta:
        data = scores.get(key)
        latest_val, trend = None, "—"
        if isinstance(data, list) and data:
            latest_val = data[-1].get("value")
            if len(data) >= 2:
                pv, cv = data[-2].get("value"), data[-1].get("value")
                if pv is not None and cv is not None:
                    trend = "↑" if cv > pv else ("↓" if cv < pv else "→")
        elif isinstance(data, dict):
            for period in ("D", "W", "M"):
                series = data.get(period, [])
                if series:
                    latest_val = series[-1].get("value")
                    if len(series) >= 2:
                        pv, cv = series[-2].get("value"), series[-1].get("value")
                        if pv is not None and cv is not None:
                            trend = "↑" if cv > pv else ("↓" if cv < pv else "→")
                    break
        summary_rows.append({
            "Indicatore":    label,
            "Ultimo valore": round(latest_val, 1) if latest_val is not None else "—",
            "Unità":         unit,
            "Trend":         trend,
            "Note":          note,
        })
    for key, label, unit in tc_meta:
        data = tc.get(key, [])
        latest_val, trend = None, "—"
        if isinstance(data, list) and data:
            latest_val = data[-1].get("value")
            if len(data) >= 2:
                pv, cv = data[-2].get("value"), data[-1].get("value")
                if pv is not None and cv is not None:
                    trend = "↑" if cv > pv else ("↓" if cv < pv else "→")
        summary_rows.append({
            "Indicatore": label, "Ultimo valore": round(latest_val, 1) if latest_val is not None else "—",
            "Unità": unit, "Trend": trend, "Note": "training_computed",
        })
    _write_df(pd.DataFrame(summary_rows), "_Analytics_Riepilogo")

    # --- 2. Punteggi Core ---------------------------------------------------
    _write_df(_merge_series([
        (scores.get("recovery", {}),   "Recovery_0-100"),
        (scores.get("exertion", {}),   "Exertion_0-10"),
        (scores.get("stress", {}),     "Stress_0-100"),
        (scores.get("ans_balance", {}),"ANS_Balance_sigma"),
        (scores.get("net_energy", {}), "Net_Energy_kcal"),
    ]), "Sc_Core")

    # --- 3. Punteggi Sonno --------------------------------------------------
    _write_df(_merge_series([
        (scores.get("sleep_quality", {}),        "SleepQ_0-100"),
        (scores.get("sleep_debt", {}),            "SleepDebt_ore"),
        (scores.get("hr_dip", {}),                "HRDip_pct"),
        (scores.get("restorative_sleep_pct", {}), "Ristoratore_pct"),
        (scores.get("sleep_consistency", {}),     "Consistenza_min"),
    ]), "Sc_Sonno")

    # --- 4. Punteggi Nutrizione ---------------------------------------------
    nutr_mapping = [
        (scores.get("effective_deficit", {}),    "Deficit_Surplus_kcal"),
        (scores.get("protein_per_lean_kg", {}),  "Prot_g_per_kg_magra"),
        (scores.get("net_energy", {}),           "Net_Energy_kcal"),
    ]
    cum = scores.get("cumulative_net_energy", [])
    if cum:
        nutr_mapping.append((cum, "NetE_Cumulativo_kcal"))
    _write_df(_merge_series(nutr_mapping), "Sc_Nutrizione")

    # --- 5. Punteggi Composizione -------------------------------------------
    _write_df(_merge_series([
        (scores.get("ffmi", {}),               "FFMI_kg_m2"),
        (scores.get("muscle_fat_ratio", {}),   "Musc_Grasso_ratio"),
        (scores.get("hydration_index", {}),    "Idratazione_pct"),
        (scores.get("bone_mass_ratio", {}),    "Massa_Ossea_pct"),
        (scores.get("metabolic_risk", []),     "Rischio_Metabolico"),
        (scores.get("metabolic_age_delta", []),"Delta_Eta_Metabolica"),
    ]), "Sc_Composizione")

    # --- 6. Training Load (CTL · ATL · TSB · Ratio) -------------------------
    _write_df(_merge_series([
        (tc.get("ctl", {}),                 "CTL_42d"),
        (tc.get("atl", {}),                 "ATL_7d"),
        (tc.get("tsb", {}),                 "TSB_Form"),
        (tc.get("training_load_ratio", {}), "Ratio_ATL_CTL"),
    ]), "TC_Training_Load")

    # --- 7. Training Computed (per sessione) --------------------------------
    _write_df(_merge_series([
        (tc.get("tonnage", []),             "Tonnellaggio_t"),
        (tc.get("training_density", []),    "Densita_kg_min"),
        (tc.get("fatigue_index", []),       "Fatica_index"),
        (tc.get("trimp", []),               "TRIMP"),
        (tc.get("training_effect_hrv", []), "Delta_HRV_ms"),
        (tc.get("volume_per_kg_muscle", []),"Vol_per_kg_musc"),
    ]), "TC_Allenamento")

    # --- 8. 1RM per esercizio -----------------------------------------------
    one_rm = tc.get("one_rm", {})
    if one_rm:
        rm_parts = []
        for ex, records in list(one_rm.items())[:16]:
            col_name = str(ex)[:24]
            df_s = _flatten(records, col_name)
            if not df_s.empty and col_name in df_s.columns:
                rm_parts.append(df_s[["date", col_name]].set_index("date"))
        if rm_parts:
            rm_df = pd.concat(rm_parts, axis=1, join="outer").reset_index()
            rm_df = rm_df.rename(columns={"index": "date"}).sort_values("date").reset_index(drop=True)
            _write_df(rm_df, "TC_1RM_Esercizi")


# --- CSV (one file per metric × period) -------------------------------------

def to_csv_folder(
    aggregations: dict[str, dict[str, pd.DataFrame]],
    output_dir: str | Path,
) -> None:
    """Write each metric×period combination as a separate CSV file."""
    output_dir = Path(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    for metric, periods in aggregations.items():
        for period, df in periods.items():
            if df.empty:
                continue
            fname = output_dir / f"{metric}_{period}.csv"
            df_out = df.copy()
            if "date" in df_out.columns:
                df_out["date"] = pd.to_datetime(df_out["date"]).dt.strftime("%Y-%m-%d")
            df_out.to_csv(fname, index=False)


# --- Plotly HTML ------------------------------------------------------------

def save_html(fig: go.Figure, filepath: str | Path) -> None:
    """Save a Plotly figure as a standalone HTML file."""
    filepath = Path(filepath)
    filepath.parent.mkdir(parents=True, exist_ok=True)
    fig.write_html(str(filepath), include_plotlyjs="cdn")


def save_all_html(
    figures: dict[str, go.Figure],
    output_dir: str | Path,
) -> None:
    """Save a dict of {name: figure} to HTML files in *output_dir*."""
    output_dir = Path(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    for name, fig in figures.items():
        safe_name = name.replace(" ", "_").replace("/", "-")
        save_html(fig, output_dir / f"{safe_name}.html")
