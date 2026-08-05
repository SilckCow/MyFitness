"""Match Present training sessions to the Apple Watch workout that recorded them.

Each row of the *Present* sheet (one per ``Scheda`` = workout number) is the
primary key.  We find the Apple Watch ``Workout`` that recorded that session by
matching on the **date** and the **duration** (the session's declared
``Tempo Totale`` vs the workout's ``duration_min``).

Most sessions are recorded as ``TraditionalStrengthTraining``; when no strength
workout is found on that date we fall back to the closest workout of any other
type and flag it in the ``note`` column so mis-classifications are visible.

The resulting table carries the Apple-Watch data associated with each workout
(type, start/end, duration, distance, calories, source) plus heart-rate stats
(avg/min/max) computed from the heart-rate records inside the workout window.
"""

from __future__ import annotations

from pathlib import Path

import pandas as pd

STRENGTH_TYPE = "TraditionalStrengthTraining"

# Display timezone for start/end times (the Apple Watch stamps are normalised to
# UTC on parse; the workout *date* already reflects local time).
_DISPLAY_TZ = "Europe/Rome"

# Final column order for the exported sheet.
_COLUMNS = [
    "allenamento_n", "data", "focus",
    "durata_dichiarata_min", "durata_apple_min", "diff_durata_min",
    "tipo_apple", "inizio", "fine",
    "distanza_km", "calorie_kcal",
    "fc_media_bpm", "fc_min_bpm", "fc_max_bpm", "n_campioni_fc",
    "sorgente", "note",
]


def _to_local_str(ts: object) -> str | None:
    """Render a tz-aware UTC timestamp as local ``YYYY-MM-DD HH:MM``."""
    if ts is None or pd.isna(ts):
        return None
    t = pd.Timestamp(ts)
    if t.tzinfo is None:
        t = t.tz_localize("UTC")
    try:
        t = t.tz_convert(_DISPLAY_TZ)
    except Exception:
        pass
    return t.strftime("%Y-%m-%d %H:%M")


def _hr_stats(records_df: pd.DataFrame | None, start, end) -> dict:
    """Average/min/max heart rate from records whose start falls in [start, end]."""
    empty = {"fc_media_bpm": None, "fc_min_bpm": None, "fc_max_bpm": None, "n_campioni_fc": 0}
    if (
        records_df is None or records_df.empty
        or start is None or end is None
        or pd.isna(start) or pd.isna(end)
    ):
        return empty
    hr = records_df
    mask = (hr["start"] >= start) & (hr["start"] <= end)
    vals = pd.to_numeric(hr.loc[mask, "value"], errors="coerce").dropna()
    if vals.empty:
        return empty
    return {
        "fc_media_bpm": round(float(vals.mean()), 1),
        "fc_min_bpm": round(float(vals.min()), 1),
        "fc_max_bpm": round(float(vals.max()), 1),
        "n_campioni_fc": int(vals.size),
    }


def match_strength_workouts(
    sessions_df: pd.DataFrame,
    workouts_df: pd.DataFrame,
    records_df: pd.DataFrame | None = None,
    exercises_df: pd.DataFrame | None = None,
) -> pd.DataFrame:
    """Build the Present-session → Apple-Watch-workout table.

    Parameters
    ----------
    sessions_df  : parsed training sessions (needs ``scheda``, ``date``,
                   ``total_time_min`` and, when available, ``sheet``)
    workouts_df  : Apple Watch workouts (``activity_type``, ``duration_min``,
                   ``distance_km``, ``calories_kcal``, ``source``, ``start``,
                   ``end``, ``date``)
    records_df   : optional health records; ``heart_rate`` rows are used for the
                   per-workout HR stats
    exercises_df : optional parsed exercises, used to annotate the muscle
                   ``focus`` worked in each session

    Returns
    -------
    DataFrame keyed by ``allenamento_n`` (the Present ``Scheda``), one row per
    Present session.
    """
    if sessions_df is None or sessions_df.empty:
        return pd.DataFrame(columns=_COLUMNS)

    sess = sessions_df.copy()
    if "sheet" in sess.columns:
        sess = sess[sess["sheet"] == "Present"]
    sess = sess.dropna(subset=["scheda"])
    if sess.empty:
        return pd.DataFrame(columns=_COLUMNS)
    sess["date"] = pd.to_datetime(sess["date"]).dt.normalize()

    # Focus list per (date, scheda) from the exercise rows
    focus_by_key: dict[tuple, str] = {}
    if exercises_df is not None and not exercises_df.empty and "focus" in exercises_df.columns:
        ex = exercises_df.copy()
        if "sheet" in ex.columns:
            ex = ex[ex["sheet"] == "Present"]
        if not ex.empty:
            ex["date"] = pd.to_datetime(ex["date"]).dt.normalize()
            for (d, sc), g in ex.dropna(subset=["focus"]).groupby(["date", "scheda"]):
                focus_by_key[(d, int(sc))] = ", ".join(
                    dict.fromkeys(g["focus"].astype(str))  # preserve order, dedup
                )

    has_workouts = workouts_df is not None and not workouts_df.empty
    wo = workouts_df.copy() if has_workouts else pd.DataFrame()
    if has_workouts:
        wo["date"] = pd.to_datetime(wo["date"]).dt.normalize()

    # Pre-filter heart-rate records once
    hr = None
    if records_df is not None and not records_df.empty and "short_type" in records_df.columns:
        hr = records_df[records_df["short_type"] == "heart_rate"].copy()
        if hr.empty:
            hr = None

    used_idx: set = set()  # a workout can be claimed by only one session
    rows: list[dict] = []

    for _, s in sess.sort_values(["date", "scheda"]).iterrows():
        day = s["date"]
        scheda = int(s["scheda"])
        decl = s.get("total_time_min")
        decl = float(decl) if pd.notna(decl) else None

        row = {
            "allenamento_n": scheda,
            "data": day.strftime("%Y-%m-%d"),
            "focus": focus_by_key.get((day, scheda)),
            "durata_dichiarata_min": decl,
            "durata_apple_min": None, "diff_durata_min": None,
            "tipo_apple": None, "inizio": None, "fine": None,
            "distanza_km": None, "calorie_kcal": None,
            "fc_media_bpm": None, "fc_min_bpm": None, "fc_max_bpm": None,
            "n_campioni_fc": 0, "sorgente": None,
            "note": "nessun allenamento Apple Watch in questa data",
        }

        cands = wo[(wo["date"] == day) & (~wo.index.isin(used_idx))] if has_workouts else pd.DataFrame()
        if not cands.empty:
            strength = cands[cands["activity_type"] == STRENGTH_TYPE]
            from_strength = not strength.empty
            pool = strength if from_strength else cands

            if decl is not None:
                pool = pool.assign(_diff=(pool["duration_min"].astype(float) - decl).abs())
                chosen = pool.sort_values("_diff").iloc[0]
            else:
                chosen = pool.sort_values("duration_min", ascending=False).iloc[0]

            used_idx.add(chosen.name)
            dur = float(chosen["duration_min"])
            if from_strength:
                note = "abbinato (forza)" if decl is not None else "abbinato per sola data (durata assente)"
            else:
                others = ", ".join(sorted(cands["activity_type"].astype(str).unique()))
                note = f"nessun allenamento di forza in data — abbinato a: {others}"

            row.update({
                "tipo_apple": chosen["activity_type"],
                "inizio": _to_local_str(chosen.get("start")),
                "fine": _to_local_str(chosen.get("end")),
                "durata_apple_min": round(dur, 1),
                "diff_durata_min": round(abs(dur - decl), 1) if decl is not None else None,
                "distanza_km": round(float(chosen.get("distance_km") or 0), 3),
                "calorie_kcal": round(float(chosen.get("calories_kcal") or 0), 1),
                "sorgente": chosen.get("source"),
                "note": note,
            })
            row.update(_hr_stats(hr, chosen.get("start"), chosen.get("end")))

        rows.append(row)

    out = pd.DataFrame(rows, columns=_COLUMNS)
    return out.sort_values("allenamento_n").reset_index(drop=True)


def _renamed_for_export(matched_df: pd.DataFrame) -> pd.DataFrame:
    """Apply the friendly Italian column headers used in the .xlsx output."""
    headers = {
        "allenamento_n": "Allenamento N°",
        "data": "Data",
        "focus": "Focus muscolari",
        "durata_dichiarata_min": "Durata dichiarata (min)",
        "durata_apple_min": "Durata Apple Watch (min)",
        "diff_durata_min": "Δ durata (min)",
        "tipo_apple": "Tipo allenamento Apple",
        "inizio": "Inizio",
        "fine": "Fine",
        "distanza_km": "Distanza (km)",
        "calorie_kcal": "Calorie attive (kcal)",
        "fc_media_bpm": "FC media (bpm)",
        "fc_min_bpm": "FC min (bpm)",
        "fc_max_bpm": "FC max (bpm)",
        "n_campioni_fc": "Campioni FC",
        "sorgente": "Sorgente",
        "note": "Note",
    }
    return matched_df.rename(columns=headers)


def _write_sheet(df: pd.DataFrame, target) -> None:
    """Write *df* to *target* (path or buffer) as a single formatted sheet."""
    with pd.ExcelWriter(target, engine="openpyxl") as xl:
        df.to_excel(xl, index=False, sheet_name="Allenamenti Forza")
        ws = xl.sheets["Allenamenti Forza"]
        for i, col in enumerate(df.columns, start=1):
            lengths = [len(str(col))] + [len(str(v)) for v in df[col].tolist()]
            ws.column_dimensions[ws.cell(row=1, column=i).column_letter].width = min(max(lengths) + 2, 40)


def write_strength_workout_excel(matched_df: pd.DataFrame, path: str | Path) -> None:
    """Write the matched table to an .xlsx file with friendly column headers."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    _write_sheet(_renamed_for_export(matched_df), path)


def strength_workout_xlsx_bytes(matched_df: pd.DataFrame) -> bytes:
    """Return the .xlsx file as raw bytes (for embedding / in-memory transfer)."""
    import io
    buf = io.BytesIO()
    _write_sheet(_renamed_for_export(matched_df), buf)
    return buf.getvalue()
