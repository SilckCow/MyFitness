"""Aggregate training session data at daily, weekly, and monthly granularity."""

from __future__ import annotations

from datetime import date
import pandas as pd


# --- Internal helpers -------------------------------------------------------

def _add_period(df: pd.DataFrame, period: str) -> pd.DataFrame:
    df = df.copy()
    df["date"] = pd.to_datetime(df["date"])
    if period == "daily":
        df["period"] = df["date"].dt.floor("D")
    elif period == "weekly":
        df["period"] = df["date"].dt.to_period("W").dt.start_time
    elif period == "monthly":
        df["period"] = df["date"].dt.to_period("M").dt.start_time
    else:
        raise ValueError(f"Unknown period: {period!r}")
    return df


# --- Session-level aggregations ---------------------------------------------

def get_session_summary(
    sessions_df: pd.DataFrame, period: str = "daily"
) -> pd.DataFrame:
    """
    Aggregate sessions per period.

    Returns
    -------
    DataFrame with columns:
        date, n_sessions, total_time_min, avg_time_min,
        total_exercises, total_skipped
    """
    if sessions_df.empty:
        return pd.DataFrame()

    df = _add_period(sessions_df, period)
    out = (
        df.groupby("period")
        .agg(
            n_sessions=("scheda", "count"),
            total_time_min=("total_time_min", "sum"),
            avg_time_min=("total_time_min", "mean"),
            total_exercises=("n_exercises", "sum"),
            total_skipped=("n_skipped", "sum"),
        )
        .reset_index()
    )
    out.rename(columns={"period": "date"}, inplace=True)
    out["date"] = pd.to_datetime(out["date"])
    out["avg_time_min"] = out["avg_time_min"].round(1)
    return out


# --- Volume by muscle group -------------------------------------------------

def get_volume_by_focus(
    exercises_df: pd.DataFrame, period: str = "daily"
) -> pd.DataFrame:
    """
    Aggregate non-skipped exercises by muscle focus group per period.

    Returns
    -------
    DataFrame with columns: date, focus, n_exercises, n_sets, volume
    ``volume`` is summed from the ``volume`` column if present (weight × sets
    × reps); falls back to 0 when no weight was tracked.
    """
    if exercises_df.empty:
        return pd.DataFrame()

    df = exercises_df[
        exercises_df["focus"].notna() & ~exercises_df["skipped"]
    ].copy()
    if df.empty:
        return pd.DataFrame()

    if "volume" not in df.columns:
        df["volume"] = 0.0

    df = _add_period(df, period)
    out = (
        df.groupby(["period", "focus"])
        .agg(
            n_exercises=("exercise", "count"),
            n_sets=("sets", "sum"),
            volume=("volume", "sum"),
        )
        .reset_index()
    )
    out.rename(columns={"period": "date"}, inplace=True)
    out["date"] = pd.to_datetime(out["date"])
    out["n_sets"] = out["n_sets"].fillna(0).astype(int)
    out["volume"] = out["volume"].fillna(0.0).round(1)
    return out


# --- Frontend-oriented post-aggregations ------------------------------------

def session_period_totals(training_agg: dict) -> dict[str, dict]:
    """Totals spanning the whole dataset, as the TrainingPage header shows.

    Accepts the pre-computed ``training_sessions`` aggregation (the sub-dict
    produced by ``all_training_aggregations``); sums whichever period bucket
    matches each timeframe.  All three timeframes produce the same totals when
    the data is complete — they differ only when weekly/monthly buckets are
    missing due to filtering.

    Returns {D,W,M: {sessions, time_min, exercises, skipped, avg_time_min}}.
    """
    sessions_agg = (training_agg or {}).get("training_sessions", {})
    out: dict[str, dict] = {}
    for js, period in (("D", "daily"), ("W", "weekly"), ("M", "monthly")):
        df = sessions_agg.get(period, pd.DataFrame())
        if df is None or df.empty:
            out[js] = {"sessions": 0, "time_min": 0.0, "exercises": 0,
                       "skipped": 0, "avg_time_min": 0.0}
            continue
        n_sess = int(df["n_sessions"].sum())
        t = float(pd.to_numeric(df["total_time_min"], errors="coerce").fillna(0).sum())
        out[js] = {
            "sessions": n_sess,
            "time_min": t,
            "exercises": int(pd.to_numeric(df["total_exercises"], errors="coerce").fillna(0).sum()),
            "skipped": int(pd.to_numeric(df["total_skipped"], errors="coerce").fillna(0).sum()),
            "avg_time_min": round(t / n_sess, 1) if n_sess else 0.0,
        }
    return out


def focus_totals(exercises_df: pd.DataFrame) -> list[dict]:
    """Total exercises / sets / volume per focus across all sessions.

    Output rows sorted by volume desc::

        [{"focus": "Push", "n_exercises": 40, "n_sets": 120,
          "volume": 12450.0}, ...]
    """
    if exercises_df is None or exercises_df.empty:
        return []
    df = exercises_df[exercises_df["focus"].notna() & ~exercises_df["skipped"]].copy()
    if df.empty:
        return []
    if "volume" not in df.columns:
        df["volume"] = 0.0
    out = (
        df.groupby("focus", as_index=False)
        .agg(
            n_exercises=("exercise", "count"),
            n_sets=("sets", "sum"),
            volume=("volume", "sum"),
        )
        .sort_values("volume", ascending=False)
    )
    out["n_sets"] = out["n_sets"].fillna(0).astype(int)
    out["volume"] = out["volume"].fillna(0.0).round(1)
    return out.to_dict(orient="records")


def sessions_by_focus(exercises_df: pd.DataFrame) -> dict[str, list[dict]]:
    """Group every session that contains a given focus, keyed by focus name.

    Each list entry::

        {"date": "YYYY-MM-DD",
         "volume": <kg × sets × reps sum for that focus that day>,
         "focuses": [<all focuses present that day>],
         "n_exercises": <count of exercises for this focus that day>,
         "n_sets": <total sets for this focus that day>}

    The frontend uses this to compare "same focus muscolare" session vs the
    previous one.
    """
    if exercises_df is None or exercises_df.empty:
        return {}
    df = exercises_df.copy()
    df["date"] = pd.to_datetime(df["date"]).dt.strftime("%Y-%m-%d")
    if "volume" not in df.columns:
        df["volume"] = 0.0

    # Map date → list[focus] so we can annotate each bucket with all session foci
    foci_per_date: dict[str, list[str]] = (
        df.dropna(subset=["focus"]).groupby("date")["focus"].unique().map(list).to_dict()
    )

    out: dict[str, list[dict]] = {}
    for (focus, date), group in df.dropna(subset=["focus"]).groupby(["focus", "date"]):
        out.setdefault(str(focus), []).append({
            "date": date,
            "volume": float(group["volume"].fillna(0).sum()),
            "n_exercises": int(len(group)),
            "n_sets": int(pd.to_numeric(group["sets"], errors="coerce").fillna(0).sum()),
            "focuses": foci_per_date.get(date, []),
        })
    # Sort every focus's sessions by date
    for focus in out:
        out[focus] = sorted(out[focus], key=lambda r: r["date"])
    return out


def exercise_aggregate_per_session(exercises_df: pd.DataFrame) -> dict[str, dict[str, list[dict]]]:
    """Per-(focus, date) breakdown: each exercise summed across multiple rows.

    Returns::

        { focus: { "YYYY-MM-DD": [{exercise, sets, reps, volume, weight_kg,
                                   exercise_norm}, ...] } }

    "sets"/"reps" are summed across rows for that exercise; ``volume`` is the
    summed kg-volume.  Used by the focus-comparison panel.
    """
    if exercises_df is None or exercises_df.empty:
        return {}
    df = exercises_df.copy()
    df["date"] = pd.to_datetime(df["date"]).dt.strftime("%Y-%m-%d")
    for col in ("volume", "weight_kg", "exercise_norm"):
        if col not in df.columns:
            df[col] = 0 if col != "exercise_norm" else ""

    has_raw = "sets_reps_raw" in df.columns
    out: dict[str, dict[str, list[dict]]] = {}
    grouped = df.dropna(subset=["focus"]).groupby(["focus", "date", "exercise"])
    for (focus, date, exercise), g in grouped:
        sets_total = int(pd.to_numeric(g["sets"], errors="coerce").fillna(0).sum())
        reps_total = int(pd.to_numeric(g["reps"], errors="coerce").fillna(0).sum())
        raws = (
            " + ".join(dict.fromkeys(s for s in g["sets_reps_raw"].astype(str) if s and s != "nan"))
            if has_raw else ""
        )
        out.setdefault(str(focus), {}).setdefault(date, []).append({
            "exercise": exercise,
            "sets": sets_total,
            "reps": reps_total,
            "sets_reps_raw": raws,
            "volume": float(g["volume"].fillna(0).sum()),
            "weight_kg": float(g["weight_kg"].dropna().iloc[0]) if g["weight_kg"].notna().any() else None,
            "exercise_norm": str(g["exercise_norm"].iloc[0]),
        })
    # Sort each (focus, date) list by volume desc
    for focus, per_date in out.items():
        for date, items in per_date.items():
            per_date[date] = sorted(items, key=lambda r: r["volume"], reverse=True)
    return out


def last_session_summary(exercises_df: pd.DataFrame, training_agg: dict | None = None) -> dict:
    """Convenience snapshot of the most recent tracked session.

    Fields::

        {date, focuses: [...], n_exercises, volume, scheda, total_time_min}

    ``training_agg`` is optional — when provided, its ``training_sessions``
    daily aggregate is consulted to retrieve ``total_time_min`` for the most
    recent session.
    """
    if exercises_df is None or exercises_df.empty:
        return {}
    df = exercises_df.copy()
    df["date"] = pd.to_datetime(df["date"])
    last_date = df["date"].max()
    last = df[df["date"] == last_date]
    date_s = last_date.strftime("%Y-%m-%d")
    out = {
        "date": date_s,
        "focuses": sorted({f for f in last["focus"].dropna().unique()}),
        "n_exercises": int(len(last)),
        "volume": float(last.get("volume", pd.Series(dtype=float)).fillna(0).sum()),
        "scheda": int(last["scheda"].iloc[0]) if "scheda" in last.columns and pd.notna(last["scheda"].iloc[0]) else None,
        "total_time_min": None,
    }
    sessions_agg = (training_agg or {}).get("training_sessions", {}).get("daily", pd.DataFrame())
    if sessions_agg is not None and not sessions_agg.empty:
        sdf = sessions_agg.copy()
        sdf["date"] = pd.to_datetime(sdf["date"])
        match = sdf[sdf["date"] == last_date]
        if not match.empty:
            t = match.iloc[0].get("total_time_min")
            out["total_time_min"] = float(t) if pd.notna(t) else None
    return out


# --- Filter helpers ---------------------------------------------------------

def filter_training(
    sessions_df: pd.DataFrame,
    exercises_df: pd.DataFrame,
    start_date: date | None = None,
    end_date: date | None = None,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Filter both DataFrames by date range."""

    def _filt(df: pd.DataFrame) -> pd.DataFrame:
        if df.empty:
            return df
        d = df.copy()
        d["date"] = pd.to_datetime(d["date"])
        if start_date:
            d = d[d["date"].dt.date >= start_date]
        if end_date:
            d = d[d["date"].dt.date <= end_date]
        return d

    return _filt(sessions_df), _filt(exercises_df)


# --- All-periods summary for export -----------------------------------------

def all_training_aggregations(
    sessions_df: pd.DataFrame,
    exercises_df: pd.DataFrame,
) -> dict[str, dict[str, pd.DataFrame]]:
    """
    Compute all training aggregations × all periods.

    Returns
    -------
    dict[metric_key][period] = DataFrame
    Keys: 'training_sessions', 'training_focus'
    """
    return {
        "training_sessions": {
            p: get_session_summary(sessions_df, p)
            for p in ("daily", "weekly", "monthly")
        },
        "training_focus": {
            p: get_volume_by_focus(exercises_df, p)
            for p in ("daily", "weekly", "monthly")
        },
    }
