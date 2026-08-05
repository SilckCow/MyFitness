"""Aggregate parsed Apple Health data at daily, weekly, and monthly granularity."""

from __future__ import annotations

from datetime import date
import pandas as pd

# --- Metric metadata --------------------------------------------------------

METRIC_CONFIG: dict[str, dict] = {
    # --- Cardiology ---
    "heart_rate":         {"agg": "hr",   "unit": "bpm",        "label": "Freq. Cardiaca",         "category": "Cardiologia"},
    "resting_heart_rate": {"agg": "mean", "unit": "bpm",        "label": "FC a Riposo",            "category": "Cardiologia"},
    "hrv":                {"agg": "mean", "unit": "ms",         "label": "HRV (SDNN)",             "category": "Cardiologia"},
    "hr_recovery":        {"agg": "mean", "unit": "bpm",        "label": "Recupero FC (1 min)",    "category": "Cardiologia"},
    "walking_hr":         {"agg": "mean", "unit": "bpm",        "label": "FC Camminata",           "category": "Cardiologia"},
    # --- Activity ---
    "steps":              {"agg": "sum",  "unit": "passi",      "label": "Passi",                  "category": "Attività"},
    "distance":           {"agg": "sum",  "unit": "km",         "label": "Distanza",               "category": "Attività"},
    "active_calories":    {"agg": "sum",  "unit": "kcal",       "label": "Calorie Attive",         "category": "Attività"},
    "basal_calories":     {"agg": "sum",  "unit": "kcal",       "label": "Calorie Basali",         "category": "Attività"},
    "exercise_time":      {"agg": "sum",  "unit": "min",        "label": "Tempo Esercizio",        "category": "Attività"},
    "flights_climbed":    {"agg": "sum",  "unit": "",           "label": "Piani Saliti",           "category": "Attività"},
    "stand_time":         {"agg": "sum",  "unit": "min",        "label": "Tempo in Piedi",         "category": "Attività"},
    "daylight_time":      {"agg": "sum",  "unit": "min",        "label": "Tempo alla Luce",        "category": "Attività"},
    "physical_effort":    {"agg": "mean", "unit": "MET",        "label": "Sforzo Fisico",          "category": "Attività"},
    # --- Sleep ---
    "wrist_temp":         {"agg": "mean", "unit": "°C",         "label": "Temp. Polso (notte)",    "category": "Sonno"},
    # --- Body ---
    "weight":             {"agg": "last", "unit": "kg",         "label": "Peso",                   "category": "Corpo"},
    "height":             {"agg": "last", "unit": "m",          "label": "Altezza",                "category": "Corpo"},
    "vo2max":             {"agg": "mean", "unit": "mL/kg/min",  "label": "VO₂Max",                 "category": "Corpo"},
    "spo2":               {"agg": "mean", "unit": "%",          "label": "SpO₂",                   "category": "Corpo"},
    "respiratory_rate":   {"agg": "mean", "unit": "br/min",     "label": "Freq. Respiratoria",     "category": "Corpo"},
    # --- Gait ---
    "walking_speed":      {"agg": "mean", "unit": "km/h",       "label": "Velocità Camminata",     "category": "Andatura"},
    "step_length":        {"agg": "mean", "unit": "m",          "label": "Lunghezza Passo",        "category": "Andatura"},
    "walking_asymmetry":  {"agg": "mean", "unit": "%",          "label": "Asimmetria Camminata",   "category": "Andatura"},
    "double_support":     {"agg": "mean", "unit": "%",          "label": "Doppio Appoggio",        "category": "Andatura"},
    "walking_steadiness": {"agg": "mean", "unit": "%",          "label": "Stabilità Camminata",    "category": "Andatura"},
    "stair_ascent":       {"agg": "mean", "unit": "m/s",        "label": "Vel. Salita Scale",      "category": "Andatura"},
    "stair_descent":      {"agg": "mean", "unit": "m/s",        "label": "Vel. Discesa Scale",     "category": "Andatura"},
    "six_min_walk":       {"agg": "mean", "unit": "m",          "label": "Test 6 Minuti",          "category": "Andatura"},
    # --- Audio ---
    "env_audio":          {"agg": "mean", "unit": "dB",         "label": "Esposizione Audio Amb.", "category": "Audio"},
    "headphone_audio":    {"agg": "mean", "unit": "dB",         "label": "Esposizione Cuffie",     "category": "Audio"},
}

CATEGORIES = sorted({v["category"] for v in METRIC_CONFIG.values()})


# --- Source deduplication (Apple Health–style) ------------------------------

def _source_priority(source_name: str) -> int:
    """Lower number = higher priority.  Apple Watch > iPhone > others."""
    s = (source_name or "").lower()
    if "apple watch" in s:
        return 1
    if "iphone" in s:
        return 2
    return 3


def _deduplicate_sum_records(df: pd.DataFrame) -> pd.DataFrame:
    """Remove overlapping time intervals from multiple sources.

    Apple Health records cumulative metrics (steps, distance, calories …) from
    both Apple Watch and iPhone.  When both devices cover the same time window
    the values must NOT be summed — only the highest-priority source's data
    should be kept.  For non-overlapping intervals data from any source is
    retained.

    Algorithm (per calendar date):
    1.  Assign a priority to every record based on its source name.
    2.  Sort records by priority (best first), then by start time.
    3.  Walk records in that order, keeping a timeline of already-accepted
        intervals.
    4.  For each record, compute how much of its time span is *not* yet covered.
        Scale its ``value_num`` proportionally and accept the uncovered portion.
    """
    needed = {"start", "end", "source", "value_num", "date"}
    if df.empty or not needed.issubset(df.columns):
        return df

    # Make sure start/end are proper timestamps
    df = df.copy()
    df["start"] = pd.to_datetime(df["start"], utc=True)
    df["end"] = pd.to_datetime(df["end"], utc=True)
    df["prio_"] = df["source"].apply(_source_priority)

    # Pre-compute timestamps as float seconds for speed
    df["start_ts_"] = df["start"].astype("int64") / 1e9
    df["end_ts_"] = df["end"].astype("int64") / 1e9

    # Columns to keep in output (exclude temp columns)
    keep_cols = [c for c in df.columns if not c.endswith("_")]

    result_rows: list[dict] = []

    for _, grp in df.groupby("date"):
        # Fast path: single source → nothing to deduplicate
        if grp["source"].nunique() <= 1:
            result_rows.extend(grp[keep_cols].to_dict("records"))
            continue

        # Sort by priority (best first), then start time
        grp_sorted = grp.sort_values(["prio_", "start_ts_"])

        covered: list[tuple[float, float]] = []

        for row in grp_sorted.itertuples(index=False):
            r_start = row.start_ts_
            r_end = row.end_ts_
            r_dur = r_end - r_start
            if r_dur <= 0:
                continue

            uncov = _uncovered_seconds(r_start, r_end, covered)
            frac = uncov / r_dur

            if frac > 0.01:  # accept if ≥1 % uncovered
                new_row = {col: getattr(row, col) for col in keep_cols}
                new_row["value_num"] = row.value_num * frac
                result_rows.append(new_row)

            # Mark interval as covered
            covered = _merge_interval(covered, r_start, r_end)

    if not result_rows:
        return df.iloc[:0]

    out = pd.DataFrame(result_rows)
    # _prio/_start_ts/_end_ts columns are already excluded by the filter above
    return out


def _uncovered_seconds(start: float, end: float,
                       covered: list[tuple[float, float]]) -> float:
    """Return how many seconds of [start, end) are NOT covered.

    *covered* must already be sorted and non-overlapping (as maintained by
    _merge_interval).
    """
    uncov = 0.0
    pos = start
    for c_s, c_e in covered:
        if c_s >= end:
            break
        if c_e <= pos:
            continue
        if c_s > pos:
            uncov += min(c_s, end) - pos
        pos = max(pos, c_e)
    if pos < end:
        uncov += end - pos
    return uncov


def _merge_interval(covered: list[tuple[float, float]],
                    start: float, end: float) -> list[tuple[float, float]]:
    """Insert [start, end) into *covered*, merging overlaps.

    *covered* is assumed to be sorted and non-overlapping on input; the
    return value maintains that invariant.
    """
    new: list[tuple[float, float]] = []
    inserted = False
    for c_s, c_e in covered:
        if c_e < start:
            new.append((c_s, c_e))
        elif c_s > end:
            if not inserted:
                new.append((start, end))
                inserted = True
            new.append((c_s, c_e))
        else:
            # Overlapping or adjacent — merge
            start = min(start, c_s)
            end = max(end, c_e)
    if not inserted:
        new.append((start, end))
    return new


# --- Internal helpers -------------------------------------------------------

def _resample_period(df: pd.DataFrame, period: str) -> pd.DataFrame:
    """Return df with a 'period' column: 'D', 'W-MON', 'MS', or 'H'."""
    # Ensure date column is datetime
    df = df.copy()
    df["date"] = pd.to_datetime(df["date"])
    if period == "hourly":
        df["period"] = df["date"].dt.floor("h")
    elif period == "daily":
        df["period"] = df["date"].dt.floor("D")
    elif period == "weekly":
        df["period"] = df["date"].dt.to_period("W").dt.start_time
    elif period == "monthly":
        df["period"] = df["date"].dt.to_period("M").dt.start_time
    else:
        raise ValueError(f"Unknown period: {period!r}")
    return df


def _agg_generic(df: pd.DataFrame, short_type: str, period: str) -> pd.DataFrame:
    """Aggregate a single-metric records DataFrame."""
    cfg = METRIC_CONFIG.get(short_type, {})
    agg_type = cfg.get("agg", "mean")
    df = _resample_period(df, period)

    if agg_type == "hr":
        out = (
            df.groupby("period")["value_num"]
            .agg(mean="mean", min="min", max="max")
            .reset_index()
        )
        out.columns = ["date", "mean", "min", "max"]
    elif agg_type == "sum":
        out = df.groupby("period")["value_num"].sum().reset_index()
        out.columns = ["date", "value"]
    elif agg_type == "mean":
        out = df.groupby("period")["value_num"].mean().reset_index()
        out.columns = ["date", "value"]
    elif agg_type == "last":
        out = df.groupby("period")["value_num"].last().reset_index()
        out.columns = ["date", "value"]
    else:
        out = df.groupby("period")["value_num"].mean().reset_index()
        out.columns = ["date", "value"]

    out["date"] = pd.to_datetime(out["date"])
    return out


# --- Public API -------------------------------------------------------------

def get_metric(
    records_df: pd.DataFrame,
    short_type: str,
    period: str = "daily",
    _dedup_cache: dict | None = None,
) -> pd.DataFrame:
    """
    Return aggregated DataFrame for *short_type* at *period* granularity.

    period: 'daily' | 'weekly' | 'monthly'

    *_dedup_cache* is an optional dict used by ``all_aggregations`` to avoid
    re-running deduplication for the same metric across multiple periods.
    """
    subset = records_df[records_df["short_type"] == short_type].dropna(subset=["value_num"])
    if subset.empty:
        return pd.DataFrame()

    # Deduplicate overlapping intervals for cumulative (sum) metrics
    cfg = METRIC_CONFIG.get(short_type, {})
    if cfg.get("agg") == "sum":
        if _dedup_cache is not None and short_type in _dedup_cache:
            subset = _dedup_cache[short_type]
        else:
            subset = _deduplicate_sum_records(subset)
            if _dedup_cache is not None:
                _dedup_cache[short_type] = subset
        if subset.empty:
            return pd.DataFrame()

    return _agg_generic(subset, short_type, period)


def get_sleep(records_df: pd.DataFrame, period: str = "daily") -> pd.DataFrame:
    """
    Compute sleep duration per phase per period.

    Returns DataFrame with columns: date, phase, duration_h
    """
    from .activity_parser import SLEEP_PHASE_MAP

    sleep_df = records_df[records_df["short_type"] == "sleep"].copy()
    if sleep_df.empty:
        return pd.DataFrame()

    # --- Deduplicate: prefer Apple Watch over iPhone per date ---------------
    if "source" in sleep_df.columns:
        sleep_df["_date"] = sleep_df["start"].dt.date
        sleep_df["_is_watch"] = sleep_df["source"].str.contains(
            "Watch", case=False, na=False
        )
        watch_dates = set(
            sleep_df.loc[sleep_df["_is_watch"], "_date"].unique()
        )
        sleep_df = sleep_df[
            sleep_df["_is_watch"] | ~sleep_df["_date"].isin(watch_dates)
        ]
        sleep_df.drop(columns=["_date", "_is_watch"], inplace=True)

    sleep_df["phase"] = sleep_df["value"].map(SLEEP_PHASE_MAP).fillna("other")
    sleep_df["duration_h"] = (
        (sleep_df["end"] - sleep_df["start"]).dt.total_seconds() / 3600
    ).abs()

    sleep_df = _resample_period(sleep_df, period)
    out = (
        sleep_df.groupby(["period", "phase"])["duration_h"]
        .sum()
        .reset_index()
    )
    out.columns = ["date", "phase", "duration_h"]
    out["date"] = pd.to_datetime(out["date"])
    return out


def get_workouts(workouts_df: pd.DataFrame, period: str = "daily") -> pd.DataFrame:
    """Aggregate workouts by activity_type and period."""
    if workouts_df.empty:
        return pd.DataFrame()
    df = _resample_period(workouts_df, period)
    out = (
        df.groupby(["period", "activity_type"])
        .agg(
            sessions=("duration_min", "count"),
            total_duration_min=("duration_min", "sum"),
            total_distance_km=("distance_km", "sum"),
            total_calories_kcal=("calories_kcal", "sum"),
        )
        .reset_index()
    )
    out.rename(columns={"period": "date"}, inplace=True)
    out["date"] = pd.to_datetime(out["date"])
    return out


def get_date_range(records_df: pd.DataFrame) -> tuple[date, date]:
    """Return (min_date, max_date) from the records DataFrame."""
    if records_df.empty:
        today = date.today()
        return today, today
    min_d = records_df["date"].min()
    max_d = records_df["date"].max()
    return (
        min_d.date() if hasattr(min_d, "date") else min_d,
        max_d.date() if hasattr(max_d, "date") else max_d,
    )


def filter_records(
    records_df: pd.DataFrame,
    start_date: date | None = None,
    end_date: date | None = None,
) -> pd.DataFrame:
    """Filter records DataFrame by date range."""
    if records_df.empty:
        return records_df
    df = records_df.copy()
    df["date"] = pd.to_datetime(df["date"])
    if start_date:
        df = df[df["date"].dt.date >= start_date]
    if end_date:
        df = df[df["date"].dt.date <= end_date]
    return df


def filter_workouts(
    workouts_df: pd.DataFrame,
    start_date: date | None = None,
    end_date: date | None = None,
) -> pd.DataFrame:
    """Filter workouts DataFrame by date range."""
    if workouts_df.empty:
        return workouts_df
    df = workouts_df.copy()
    df["date"] = pd.to_datetime(df["date"])
    if start_date:
        df = df[df["date"].dt.date >= start_date]
    if end_date:
        df = df[df["date"].dt.date <= end_date]
    return df


# --- Frontend-oriented post-aggregations ------------------------------------
#
# Everything below reshapes/summarises the output of ``all_aggregations`` so
# that data.js contains the values the UI would otherwise derive at render
# time: workouts grouped by activity type, category averages, heart-rate range,
# daily caloric balance, last-7 summary.

# --- Helpers ----------------------------------------------------------------

def _period_df(agg: dict, metric: str, period: str) -> pd.DataFrame:
    return agg.get(metric, {}).get(period, pd.DataFrame())


def _mean_value(df: pd.DataFrame, col: str = "value") -> float | None:
    if df is None or df.empty or col not in df.columns:
        return None
    s = pd.to_numeric(df[col], errors="coerce").dropna()
    return float(s.mean()) if len(s) else None


def _last_value(df: pd.DataFrame, col: str = "value") -> float | None:
    if df is None or df.empty or col not in df.columns:
        return None
    s = pd.to_numeric(df[col], errors="coerce").dropna()
    return float(s.iloc[-1]) if len(s) else None


# --- Workouts grouped by activity_type --------------------------------------

def workouts_by_type(agg: dict, period: str) -> pd.DataFrame:
    """Sum workout rows of the same activity_type within *period*.

    Mirrors the frontend's ``H.workoutsByType`` helper. Returns columns:
        type, sessions, duration, distance, calories
    """
    df = _period_df(agg, "workouts", period)
    if df is None or df.empty:
        return pd.DataFrame(columns=["type", "sessions", "duration", "distance", "calories"])
    out = (
        df.groupby("activity_type", as_index=False)
        .agg(
            sessions=("sessions", "sum"),
            duration=("total_duration_min", "sum"),
            distance=("total_distance_km", "sum"),
            calories=("total_calories_kcal", "sum"),
        )
        .rename(columns={"activity_type": "type"})
        .sort_values("duration", ascending=False)
        .reset_index(drop=True)
    )
    return out


# --- Gait / heart / audio averages ------------------------------------------

_GAIT_METRICS = [
    "walking_speed", "step_length", "walking_asymmetry", "double_support",
    "walking_steadiness", "stair_ascent", "stair_descent", "six_min_walk",
]

_HEART_METRICS = [
    "resting_heart_rate", "hrv", "hr_recovery", "spo2", "respiratory_rate",
    "walking_hr", "physical_effort", "wrist_temp", "env_audio", "headphone_audio",
]


def _metric_averages(agg: dict, metrics: list[str], period: str) -> dict[str, float | None]:
    out: dict[str, float | None] = {}
    for m in metrics:
        out[m] = _mean_value(_period_df(agg, m, period))
    return out


def gait_averages(agg: dict) -> dict[str, dict[str, float | None]]:
    return {js: _metric_averages(agg, _GAIT_METRICS, p)
            for js, p in (("D", "daily"), ("W", "weekly"), ("M", "monthly"))}


def heart_averages(agg: dict) -> dict[str, dict[str, float | None]]:
    out: dict[str, dict[str, float | None]] = {}
    for js, p in (("D", "daily"), ("W", "weekly"), ("M", "monthly")):
        d = _metric_averages(agg, _HEART_METRICS, p)
        d["vo2max_latest"] = _last_value(_period_df(agg, "vo2max", p))
        out[js] = d
    return out


# --- Heart-rate range over period -------------------------------------------

def hr_range(agg: dict) -> dict[str, dict[str, float | None]]:
    """Overall min/max of heart-rate (HR records have min/max/mean columns)."""
    out: dict[str, dict[str, float | None]] = {}
    for js, p in (("D", "daily"), ("W", "weekly"), ("M", "monthly")):
        df = _period_df(agg, "heart_rate", p)
        if df is None or df.empty:
            out[js] = {"min": None, "max": None, "mean": None}
            continue
        out[js] = {
            "min":  float(pd.to_numeric(df.get("min"), errors="coerce").min())
                    if "min" in df.columns else None,
            "max":  float(pd.to_numeric(df.get("max"), errors="coerce").max())
                    if "max" in df.columns else None,
            "mean": float(pd.to_numeric(df.get("mean"), errors="coerce").mean())
                    if "mean" in df.columns else None,
        }
    return out


# --- Daily caloric balance --------------------------------------------------

def daily_caloric_balance(
    activity_agg: dict,
    nutrition_cal_df: pd.DataFrame | None,
) -> pd.DataFrame:
    """Join active + basal calories with ingested kcal on the date index.

    Output columns: date, cal_attive, cal_basali, alimenti_kcal, net_kcal
    """
    act = _period_df(activity_agg, "active_calories", "daily").copy()
    bas = _period_df(activity_agg, "basal_calories", "daily").copy()

    frames = []
    if not act.empty:
        act["date"] = pd.to_datetime(act["date"])
        frames.append(act.rename(columns={"value": "cal_attive"})[["date", "cal_attive"]])
    if not bas.empty:
        bas["date"] = pd.to_datetime(bas["date"])
        frames.append(bas.rename(columns={"value": "cal_basali"})[["date", "cal_basali"]])
    if nutrition_cal_df is not None and not nutrition_cal_df.empty:
        nut = nutrition_cal_df.copy()
        nut["date"] = pd.to_datetime(nut["date"])
        frames.append(nut[["date", "alimenti_kcal"]])

    if not frames:
        return pd.DataFrame(columns=["date", "cal_attive", "cal_basali", "alimenti_kcal", "net_kcal"])

    out = frames[0]
    for f in frames[1:]:
        out = out.merge(f, on="date", how="outer")
    for col in ("cal_attive", "cal_basali", "alimenti_kcal"):
        if col not in out.columns:
            out[col] = 0.0
        out[col] = out[col].fillna(0.0)
    out["net_kcal"] = out["alimenti_kcal"] - (out["cal_attive"] + out["cal_basali"])
    return out.sort_values("date").reset_index(drop=True)


# --- Last-7-days summary (Home & Goals pages) -------------------------------

def last_7_days_summary(
    activity_agg: dict,
    sleep_pivoted_daily: pd.DataFrame | None,
) -> dict:
    """One-shot snapshot the Goals / Home page would otherwise recompute."""
    def _last_sum(metric: str) -> float:
        df = _period_df(activity_agg, metric, "daily")
        if df is None or df.empty or "value" not in df.columns:
            return 0.0
        return float(pd.to_numeric(df["value"].tail(7), errors="coerce").fillna(0).sum())

    def _last_avg(metric: str) -> float | None:
        df = _period_df(activity_agg, metric, "daily")
        if df is None or df.empty or "value" not in df.columns:
            return None
        s = pd.to_numeric(df["value"].tail(7), errors="coerce").dropna()
        return float(s.mean()) if len(s) else None

    out = {
        "passi_sum": _last_sum("steps"),
        "passi_avg": _last_avg("steps") or 0.0,
        "cal_attive_sum": _last_sum("active_calories"),
        "cal_basali_sum": _last_sum("basal_calories"),
        "esercizio_sum": _last_sum("exercise_time"),
        "fc_riposo_avg": _last_avg("resting_heart_rate"),
        "hrv_avg": _last_avg("hrv"),
        "vo2max_latest": _last_value(_period_df(activity_agg, "vo2max", "daily")),
    }
    if sleep_pivoted_daily is not None and not sleep_pivoted_daily.empty:
        tail = sleep_pivoted_daily.tail(7)
        out["sleep_asleep_avg"] = float(tail["asleep"].mean())
        out["sleep_deep_avg"]   = float(tail["deep"].mean())
        out["sleep_rem_avg"]    = float(tail["rem"].mean())
    else:
        out["sleep_asleep_avg"] = 0.0
        out["sleep_deep_avg"] = 0.0
        out["sleep_rem_avg"] = 0.0
    return out


# --- All daily dates --------------------------------------------------------

def all_daily_dates(activity_agg: dict) -> list[str]:
    """Sorted union of dates present in the main daily metric series."""
    dates: set[str] = set()
    for m in ("steps", "active_calories"):
        df = _period_df(activity_agg, m, "daily")
        if df is not None and not df.empty and "date" in df.columns:
            dates.update(pd.to_datetime(df["date"]).dt.strftime("%Y-%m-%d"))
    return sorted(dates)


def all_aggregations(
    records_df: pd.DataFrame,
    workouts_df: pd.DataFrame,
) -> dict[str, dict[str, pd.DataFrame]]:
    """
    Compute all metrics × all periods.

    Returns nested dict: result[metric_name][period] = DataFrame
    """
    result: dict[str, dict[str, pd.DataFrame]] = {}

    # Shared deduplication cache: dedup each sum-metric's records only once
    dedup_cache: dict = {}

    # Metrics that make sense to aggregate hourly
    _hourly_metrics = {
        "steps", "active_calories", "basal_calories", "exercise_time",
        "heart_rate", "distance", "flights_climbed", "stand_time",
        "respiratory_rate", "spo2", "physical_effort",
    }

    for short_type in METRIC_CONFIG:
        if short_type == "sleep":
            continue
        periods = ["daily", "weekly", "monthly"]
        if short_type in _hourly_metrics:
            periods = ["hourly"] + periods
        result[short_type] = {
            p: get_metric(records_df, short_type, p, _dedup_cache=dedup_cache)
            for p in periods
        }

    result["sleep"] = {
        p: get_sleep(records_df, p) for p in ("daily", "weekly", "monthly")
    }

    result["workouts"] = {
        p: get_workouts(workouts_df, p) for p in ("daily", "weekly", "monthly")
    }

    return result
