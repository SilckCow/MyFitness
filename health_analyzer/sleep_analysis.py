"""Sleep aggregations pivoted by date with pre-computed averages.

The existing ``activity_analysis.get_sleep`` returns one row *per phase* per
date; the frontend then pivots that into {deep, core, rem, awake, asleep,
total} tuples. This module performs the pivot server-side and also exposes the
period averages each page would otherwise recompute.
"""

from __future__ import annotations

import pandas as pd


_PHASES = ("deep", "core", "rem", "awake", "in_bed")


def pivot_sleep_by_date(phase_df: pd.DataFrame) -> pd.DataFrame:
    """Pivot a phase-long DataFrame (date, phase, duration_h) into a wide one.

    Output columns: date, deep, core, rem, awake, in_bed, asleep, total
        - asleep = deep + core + rem
        - total  = asleep + awake (in_bed is kept separate; Apple records it)
    """
    if phase_df is None or phase_df.empty:
        return pd.DataFrame(
            columns=["date", *_PHASES, "asleep", "total"]
        )

    wide = (
        phase_df.pivot_table(
            index="date",
            columns="phase",
            values="duration_h",
            aggfunc="sum",
            fill_value=0.0,
        )
        .reset_index()
    )
    # Ensure every phase column exists
    for p in _PHASES:
        if p not in wide.columns:
            wide[p] = 0.0

    wide["asleep"] = wide["deep"] + wide["core"] + wide["rem"]
    wide["total"] = wide["asleep"] + wide["awake"]

    # Deterministic column order, drop the pivot index name
    wide = wide[["date", *_PHASES, "asleep", "total"]]
    wide.columns.name = None
    wide["date"] = pd.to_datetime(wide["date"])
    return wide.sort_values("date").reset_index(drop=True)


def sleep_averages(pivoted_df: pd.DataFrame) -> dict[str, float]:
    """Compute period-wide averages for the pivoted sleep DataFrame."""
    if pivoted_df is None or pivoted_df.empty:
        return {
            "avg_asleep": 0.0, "avg_deep": 0.0, "avg_core": 0.0,
            "avg_rem": 0.0, "avg_awake": 0.0, "avg_total": 0.0,
            "count": 0,
        }
    return {
        "avg_asleep": float(pivoted_df["asleep"].mean()),
        "avg_deep":   float(pivoted_df["deep"].mean()),
        "avg_core":   float(pivoted_df["core"].mean()),
        "avg_rem":    float(pivoted_df["rem"].mean()),
        "avg_awake":  float(pivoted_df["awake"].mean()),
        "avg_total":  float(pivoted_df["total"].mean()),
        "count": int(len(pivoted_df)),
    }


def last_n_averages(pivoted_df: pd.DataFrame, n: int = 7) -> dict[str, float]:
    """Averages over the last *n* rows."""
    if pivoted_df is None or pivoted_df.empty:
        return sleep_averages(pivoted_df)
    return sleep_averages(pivoted_df.tail(n))


def all_sleep_aggregations(activity_agg: dict) -> dict:
    """Build the pivoted & averaged sleep structure for data.js.

    Parameters
    ----------
    activity_agg : the dict returned by ``activity_analysis.all_aggregations``.

    Returns
    -------
    dict with keys:
        by_date.D / by_date.W / by_date.M  → list of pivoted records
        averages.D / .W / .M               → period-wide mean of each phase
        last_7_avg                         → last-7-daily average (convenience)
    """
    sleep_per_period = activity_agg.get("sleep", {})
    by_date: dict[str, pd.DataFrame] = {}
    averages: dict[str, dict[str, float]] = {}
    for period_name, js_key in (("daily", "D"), ("weekly", "W"), ("monthly", "M")):
        wide = pivot_sleep_by_date(sleep_per_period.get(period_name, pd.DataFrame()))
        by_date[js_key] = wide
        averages[js_key] = sleep_averages(wide)

    last7 = last_n_averages(by_date["D"], 7)
    return {"by_date": by_date, "averages": averages, "last_7_avg": last7}


def fill_missing_sleep_days(
    sleep_struct: dict,
    all_dates: list[str],
    default_total: float = 8.0,
    min_asleep_h: float = 2.0,
) -> dict:
    """Fill dates with missing or negligible sleep data.

    A date is filled when it is absent from the daily sleep DataFrame *or*
    its ``asleep`` value is below *min_asleep_h* (default 2 h).

    Each synthetic record uses phase proportions derived from the average of
    existing real records (those above the threshold), scaled so that
    ``asleep == default_total``.

    Mutates *sleep_struct* in place and returns it for convenience.
    """
    daily = sleep_struct["by_date"].get("D", pd.DataFrame())
    if daily.empty and not all_dates:
        return sleep_struct

    if daily.empty:
        existing = set()
    else:
        existing = set(daily["date"].dt.strftime("%Y-%m-%d"))

    missing = [d for d in all_dates if d not in existing]

    # Also mark dates with too-little sleep for replacement
    low_dates: set[str] = set()
    if not daily.empty:
        low_mask = daily["asleep"] < min_asleep_h
        low_dates = set(daily.loc[low_mask, "date"].dt.strftime("%Y-%m-%d"))
        if low_dates:
            daily = daily[~low_mask].reset_index(drop=True)
            missing.extend(sorted(low_dates))

    if not missing:
        return sleep_struct

    # Compute average phase proportions from real data (above threshold)
    real = daily[daily["asleep"] > min_asleep_h] if not daily.empty else daily
    if real.empty:
        # Fallback: typical adult distribution
        avg_deep, avg_core, avg_rem, avg_awake = 1.0, 4.0, 1.8, 0.5
    else:
        avg_deep = float(real["deep"].mean())
        avg_core = float(real["core"].mean())
        avg_rem = float(real["rem"].mean())
        avg_awake = float(real["awake"].mean())

    avg_asleep = avg_deep + avg_core + avg_rem
    if avg_asleep > 0:
        scale = default_total / avg_asleep
    else:
        scale = 1.0

    fill_deep = round(avg_deep * scale, 2)
    fill_rem = round(avg_rem * scale, 2)
    fill_core = round(default_total - fill_deep - fill_rem, 2)  # absorb rounding
    fill_awake = round(avg_awake * scale, 2)
    fill_asleep = default_total
    fill_total = round(fill_asleep + fill_awake, 2)

    default_rows = pd.DataFrame({
        "date": pd.to_datetime(missing),
        "deep": fill_deep,
        "core": fill_core,
        "rem": fill_rem,
        "awake": fill_awake,
        "in_bed": fill_total,
        "asleep": fill_asleep,
        "total": fill_total,
    })

    daily = pd.concat([daily, default_rows], ignore_index=True) \
        .sort_values("date").reset_index(drop=True)

    sleep_struct["by_date"]["D"] = daily
    sleep_struct["averages"]["D"] = sleep_averages(daily)
    sleep_struct["last_7_avg"] = last_n_averages(daily, 7)
    return sleep_struct
