"""Parse body composition data from INPUT_COMPOSITION/*.xlsx (scale export)."""

from __future__ import annotations

import re
from pathlib import Path

import pandas as pd


def _parse_pct(v: object) -> float | None:
    if v is None:
        return None
    m = re.match(r"([\d.]+)\s*%", str(v).strip())
    return float(m.group(1)) if m else None


def _parse_kg(v: object) -> float | None:
    if v is None:
        return None
    m = re.match(r"([\d.]+)\s*kg", str(v).strip(), re.IGNORECASE)
    if m:
        return float(m.group(1))
    try:
        return float(v)
    except (ValueError, TypeError):
        return None


def parse_composition_dir(directory: str) -> pd.DataFrame:
    """
    Parse all composition xlsx files in *directory*.

    Returns DataFrame with columns:
        date, peso, bmi, grasso, muscolo, acqua, massa_ossea,
        bmr, proteine, eta_corpo, grasso_viscerale, grasso_sottocutaneo
    """
    rows = []
    for p in sorted(Path(directory).glob("*.xlsx")):
        try:
            wb_df = pd.read_excel(p)
        except Exception:
            continue
        for _, row in wb_df.iterrows():
            # Parse date — accepts both datetime and string
            raw_date = row.get("data") or row.get("Data") or row.get("DATE")
            if raw_date is None:
                continue
            try:
                dt = pd.to_datetime(raw_date)
            except Exception:
                continue

            rows.append({
                "date": dt.date(),
                "peso": _parse_kg(row.get("Peso") or row.get("peso")),
                "bmi": _parse_kg(row.get("BMI")),  # dimensionless but same parse
                "grasso": _parse_pct(row.get("Indice di grasso corporeo") or row.get("grasso")),
                "muscolo": _parse_pct(row.get("Muscolo") or row.get("muscolo")),
                "acqua": _parse_pct(row.get("Umidità") or row.get("acqua")),
                "massa_ossea": _parse_kg(row.get("Massa ossea")),
                "bmr": _parse_kg(row.get("BMR")),
                "proteine": _parse_pct(row.get("Tasso di proteine")),
                "eta_corpo": row.get("età del corpo"),
                "grasso_viscerale": row.get("Grasso viscerale"),
                "grasso_sottocutaneo": _parse_pct(row.get("Grasso sottocutaneo")),
            })

    if not rows:
        return pd.DataFrame()
    df = pd.DataFrame(rows)
    df["date"] = pd.to_datetime(df["date"])
    return df.sort_values("date").reset_index(drop=True)


def all_composition_aggregations(df: pd.DataFrame) -> dict[str, list[dict]]:
    """
    Return dict with keys D, W, M — each a list of dicts ready for data.js.
    """
    if df is None or df.empty:
        return {"D": [], "W": [], "M": []}

    numeric_cols = ["peso", "bmi", "grasso", "muscolo", "acqua",
                    "massa_ossea", "proteine", "grasso_viscerale", "grasso_sottocutaneo"]

    def _agg(period: str) -> list[dict]:
        d = df.copy()
        if period == "D":
            d["period"] = d["date"].dt.floor("D")
        elif period == "W":
            d["period"] = d["date"].dt.to_period("W").dt.start_time
        else:
            d["period"] = d["date"].dt.to_period("M").dt.start_time

        cols_present = [c for c in numeric_cols if c in d.columns]
        agg = d.groupby("period")[cols_present].mean().reset_index()
        agg.rename(columns={"period": "date"}, inplace=True)
        agg["date"] = agg["date"].dt.strftime("%Y-%m-%d")
        # Round to 1 decimal
        for c in cols_present:
            agg[c] = agg[c].round(1)
        return agg.to_dict(orient="records")

    return {"D": _agg("D"), "W": _agg("W"), "M": _agg("M")}


# --- Frontend-oriented post-aggregations ------------------------------------

def composition_overall_deltas(comp_agg: dict) -> dict[str, dict]:
    """Percent change from the first to the last record of each period.

    Returns::

        {"D": {peso: -2.3, grasso: 1.1, ...}, "W": {...}, "M": {...}}

    A value of ``None`` is emitted when the metric is missing or the first
    record is 0 (division by zero).  This mirrors the delta the frontend used
    to compute on a dynamically sliced window, but anchored to the full-period
    extremes (first observed vs latest observed).
    """
    out: dict[str, dict] = {}
    for js in ("D", "W", "M"):
        rows = comp_agg.get(js, [])
        if not rows or len(rows) < 2:
            out[js] = {}
            continue
        first = rows[0]
        last = rows[-1]
        deltas: dict[str, float | None] = {}
        for key in first.keys():
            if key == "date":
                continue
            a = first.get(key)
            b = last.get(key)
            if a is None or b is None:
                deltas[key] = None
                continue
            try:
                a_f = float(a)
                b_f = float(b)
            except (TypeError, ValueError):
                deltas[key] = None
                continue
            if a_f == 0:
                deltas[key] = None
            else:
                deltas[key] = round((b_f - a_f) / a_f * 100, 1)
        out[js] = deltas
    return out


def latest_composition(comp_agg: dict) -> dict:
    """Return the most recent weekly (fallback daily) record, or {}."""
    for period in ("W", "D", "M"):
        rows = comp_agg.get(period, [])
        if rows:
            return dict(rows[-1])
    return {}
