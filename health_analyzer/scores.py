"""Compute derived fitness scores and cross-correlation metrics.

All functions accept pre-aggregated DataFrames (daily/weekly/monthly) produced
by the existing pipeline and return new DataFrames or dicts ready for data.js.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd


# --- Helpers ----------------------------------------------------------------

def _safe_series(agg: dict, metric: str, period: str, col: str = "value") -> pd.DataFrame:
    """Extract a daily/weekly/monthly DataFrame with columns [date, <col>]."""
    df = agg.get(metric, {}).get(period, pd.DataFrame())
    if df is None or df.empty:
        return pd.DataFrame(columns=["date", col])
    out = df[["date", col]].copy() if col in df.columns else pd.DataFrame(columns=["date", col])
    out["date"] = pd.to_datetime(out["date"])
    out[col] = pd.to_numeric(out[col], errors="coerce")
    return out.dropna(subset=[col]).sort_values("date").reset_index(drop=True)


def _to_records(df: pd.DataFrame) -> list[dict]:
    if df is None or df.empty:
        return []
    out = df.copy()
    for c in out.columns:
        if pd.api.types.is_datetime64_any_dtype(out[c]):
            out[c] = out[c].dt.strftime("%Y-%m-%d")
    return out.to_dict(orient="records")


def _rolling_zscore(series: pd.Series, window: int = 60) -> pd.Series:
    """Rolling z-score with a lookback window."""
    rm = series.rolling(window, min_periods=7).mean()
    rs = series.rolling(window, min_periods=7).std().replace(0, 1)
    return (series - rm) / rs


def _ema(series: pd.Series, span: int) -> pd.Series:
    return series.ewm(span=span, adjust=False).mean()


# --- Recovery Score (0-100) -------------------------------------------------

def compute_recovery(activity_agg: dict) -> dict[str, list[dict]]:
    """Recovery Score = weighted z-scores of HRV (positive) + RHR (inverted).

    HRV above baseline → good; RHR below baseline → good.
    Normalised 0-100, where 67+ green, 34-66 yellow, <34 red.
    """
    results: dict[str, list[dict]] = {}
    for period, js in (("daily", "D"), ("weekly", "W"), ("monthly", "M")):
        hrv = _safe_series(activity_agg, "hrv", period)
        rhr = _safe_series(activity_agg, "resting_heart_rate", period)
        if hrv.empty or rhr.empty:
            results[js] = []
            continue
        merged = hrv.merge(rhr, on="date", suffixes=("_hrv", "_rhr"))
        if merged.empty:
            results[js] = []
            continue
        z_hrv = _rolling_zscore(merged["value_hrv"], 60)
        z_rhr = _rolling_zscore(merged["value_rhr"], 60)
        # HRV high = good (+z), RHR low = good (-z → invert)
        raw = 0.65 * z_hrv - 0.35 * z_rhr
        # Normalise to 0-100 via sigmoid-like scaling
        score = (raw.clip(-3, 3) / 6 + 0.5) * 100
        score = score.clip(0, 100).round(1)
        out = pd.DataFrame({"date": merged["date"], "value": score})
        results[js] = _to_records(out)
    return results


# --- Exertion Score (0-10) --------------------------------------------------

def compute_exertion(activity_agg: dict, user_age: int = 26) -> dict[str, list[dict]]:
    """Exertion Score: active-calories-based proxy for cardiac exertion (0-10).

    Without beat-by-beat HR data, we approximate cardiac exertion via
    active_calories normalised against age-predicted capacity.
    """
    hr_max_est = 220 - user_age
    results: dict[str, list[dict]] = {}
    for period, js in (("daily", "D"), ("weekly", "W"), ("monthly", "M")):
        cal = _safe_series(activity_agg, "active_calories", period)
        ex_min = _safe_series(activity_agg, "exercise_time", period)
        if cal.empty:
            results[js] = []
            continue
        merged = cal.rename(columns={"value": "cal"})
        if not ex_min.empty:
            merged = merged.merge(ex_min.rename(columns={"value": "ex_min"}), on="date", how="left")
            merged["ex_min"] = merged["ex_min"].fillna(0)
        else:
            merged["ex_min"] = 0
        # Combined exertion proxy: weighted cal + exercise minutes
        raw = merged["cal"] * 0.7 + merged["ex_min"] * 3
        # Normalise: 95th percentile of rolling 30-day window → 10
        p95 = raw.rolling(30, min_periods=3).quantile(0.95).fillna(raw.max())
        p95 = p95.replace(0, 1)
        score = (raw / p95 * 10).clip(0, 10).round(1)
        out = pd.DataFrame({"date": merged["date"], "value": score})
        results[js] = _to_records(out)
    return results


def compute_target_exertion(recovery_daily: list[dict]) -> list[dict]:
    """Suggested exertion range based on Recovery Score.

    Recovery >= 67 → target 6-9; 34-66 → 3-6; < 34 → 1-3.
    """
    out = []
    for r in recovery_daily:
        v = r.get("value", 50)
        if v >= 67:
            low, high = 6, 9
        elif v >= 34:
            low, high = 3, 6
        else:
            low, high = 1, 3
        out.append({"date": r["date"], "low": low, "high": high,
                     "mid": round((low + high) / 2, 1)})
    return out


# --- Stress Score (0-100) ---------------------------------------------------

def compute_stress(activity_agg: dict) -> dict[str, list[dict]]:
    """Stress = (FC_mean - RHR) / RHR × 100, clamped 0-100."""
    results: dict[str, list[dict]] = {}
    for period, js in (("daily", "D"), ("weekly", "W"), ("monthly", "M")):
        fc = activity_agg.get("heart_rate", {}).get(period, pd.DataFrame())
        rhr = _safe_series(activity_agg, "resting_heart_rate", period)
        if fc is None or fc.empty or rhr.empty:
            results[js] = []
            continue
        fc_df = fc[["date", "mean"]].copy()
        fc_df.columns = ["date", "fc_mean"]
        fc_df["date"] = pd.to_datetime(fc_df["date"])
        fc_df["fc_mean"] = pd.to_numeric(fc_df["fc_mean"], errors="coerce")
        merged = fc_df.merge(rhr.rename(columns={"value": "rhr"}), on="date")
        merged = merged.dropna()
        stress = ((merged["fc_mean"] - merged["rhr"]) / merged["rhr"] * 100).clip(0, 100).round(1)
        out = pd.DataFrame({"date": merged["date"], "value": stress})
        results[js] = _to_records(out)
    return results


# --- Sleep Quality Score (0-100) --------------------------------------------

def compute_sleep_quality(sleep_by_date_df: pd.DataFrame,
                          activity_agg: dict) -> dict[str, list[dict]]:
    """Sleep Quality Score = weighted combination of sleep metrics.

    Components:
      - restorative% = (deep + rem) / asleep  (weight 0.35)
      - awake penalty = max(0, 1 - awake/asleep) (weight 0.20)
      - duration score = min(asleep/goal, 1)   (weight 0.20)
      - SpO2 score = spo2 / 100               (weight 0.15)
      - resp stability (lower variability = better) (weight 0.10)
    """
    results: dict[str, list[dict]] = {}
    for period, js in (("daily", "D"), ("weekly", "W"), ("monthly", "M")):
        # Only the daily series is available pre-pivoted; weekly and monthly are
        # left empty rather than resampled, since the UI reads the daily one.
        if js == "D" and sleep_by_date_df is not None and not sleep_by_date_df.empty:
            df = sleep_by_date_df.copy()
        else:
            results[js] = []
            continue

        df["date"] = pd.to_datetime(df["date"])
        spo2 = _safe_series(activity_agg, "spo2", period)

        rows = []
        for _, r in df.iterrows():
            asleep = r.get("asleep", 0) or 0
            if asleep <= 0:
                continue
            deep = r.get("deep", 0) or 0
            rem = r.get("rem", 0) or 0
            awake = r.get("awake", 0) or 0

            restorative_pct = (deep + rem) / asleep
            awake_score = max(0, 1 - awake / asleep)
            duration_score = min(asleep / 8, 1)  # 8h goal

            # SpO2 for this date
            d = r["date"]
            spo2_val = spo2[spo2["date"] == d]["value"].values
            spo2_score = float(spo2_val[0]) if len(spo2_val) > 0 else 0.97

            # Respiratory stability would need per-night variance, which the
            # export does not provide; a neutral constant is used instead.
            resp_score = 0.8

            score = (restorative_pct * 35 +
                     awake_score * 20 +
                     duration_score * 20 +
                     spo2_score * 15 +
                     resp_score * 10)
            score = min(100, max(0, round(score, 1)))
            rows.append({"date": d, "value": score})

        if rows:
            results[js] = _to_records(pd.DataFrame(rows))
        else:
            results[js] = []
    return results


# --- Sleep Debt (rolling 14-day cumulative deficit) -------------------------

def compute_sleep_debt(sleep_by_date_df: pd.DataFrame,
                       goal_hours: float = 8.0) -> dict[str, list[dict]]:
    """Sleep Debt = Σ(goal - actual) over rolling 14 days. Positive = debt (slept less than goal)."""
    results: dict[str, list[dict]] = {}
    if sleep_by_date_df is None or sleep_by_date_df.empty:
        return {"D": [], "W": [], "M": []}
    df = sleep_by_date_df.copy()
    df["date"] = pd.to_datetime(df["date"])
    df = df.sort_values("date")
    df["deficit"] = goal_hours - df["asleep"].fillna(0)
    df["debt"] = df["deficit"].rolling(14, min_periods=1).sum().round(1)
    out = df[["date", "debt"]].rename(columns={"debt": "value"})
    results["D"] = _to_records(out)
    # W/M: resample
    for js, freq in (("W", "W-MON"), ("M", "MS")):
        wdf = out.set_index("date").resample(freq).mean().reset_index()
        wdf["value"] = wdf["value"].round(1)
        results[js] = _to_records(wdf)
    return results


def compute_target_sleep(recovery_daily: list[dict],
                         exertion_daily: list[dict],
                         sleep_debt_daily: list[dict],
                         base_goal: float = 8.0) -> list[dict]:
    """Recommended sleep tonight = f(recovery, exertion, sleep_debt)."""
    rec_map = {r["date"]: r["value"] for r in recovery_daily}
    ex_map = {r["date"]: r["value"] for r in exertion_daily}
    debt_map = {r["date"]: r["value"] for r in sleep_debt_daily}
    all_dates = sorted(set(rec_map) | set(ex_map) | set(debt_map))
    out = []
    for d in all_dates:
        rec = rec_map.get(d, 50)
        ex = ex_map.get(d, 5)
        debt = debt_map.get(d, 0)
        # More exertion / lower recovery / more debt → more sleep needed
        adj = 0
        if rec < 34:
            adj += 0.5
        elif rec < 67:
            adj += 0.25
        if ex > 7:
            adj += 0.5
        elif ex > 5:
            adj += 0.25
        if debt > 5:
            adj += 0.5
        elif debt > 2:
            adj += 0.25
        target = round(base_goal + adj, 1)
        out.append({"date": d, "value": target})
    return out


# --- Net Energy (daily) -----------------------------------------------------

def compute_net_energy(activity_agg: dict,
                       nutrition_agg: dict) -> dict[str, list[dict]]:
    """Net Energy = (Active + Basal calories) - consumed calories."""
    results: dict[str, list[dict]] = {}
    for period, js in (("daily", "D"), ("weekly", "W"), ("monthly", "M")):
        act = _safe_series(activity_agg, "active_calories", period)
        bas = _safe_series(activity_agg, "basal_calories", period)
        nutr = nutrition_agg.get("calorie", {}).get(period, pd.DataFrame())
        if act.empty or nutr is None or nutr.empty:
            results[js] = []
            continue
        nutr_df = nutr[["date", "alimenti_kcal"]].copy()
        nutr_df["date"] = pd.to_datetime(nutr_df["date"])
        merged = act.rename(columns={"value": "active"})
        if not bas.empty:
            merged = merged.merge(bas.rename(columns={"value": "basal"}), on="date", how="left")
        else:
            merged["basal"] = 0
        merged = merged.merge(nutr_df, on="date", how="inner")
        merged["basal"] = merged["basal"].fillna(0)
        merged["value"] = (merged["active"] + merged["basal"] - merged["alimenti_kcal"]).round(0)
        results[js] = _to_records(merged[["date", "value"]])
    return results


def compute_cumulative_net_energy(net_energy_daily: list[dict]) -> list[dict]:
    """Running cumulative sum of net energy (deficit/surplus)."""
    cumsum = 0
    out = []
    for r in sorted(net_energy_daily, key=lambda x: x["date"]):
        cumsum += (r.get("value") or 0)
        out.append({"date": r["date"], "value": round(cumsum)})
    return out


# --- FFMI & Composition-derived scores --------------------------------------

def compute_ffmi(comp_agg: dict, height_cm: int = 186) -> dict[str, list[dict]]:
    """FFMI = lean_mass_kg / height_m². lean_mass = peso × (1 - grasso/100)."""
    height_m = height_cm / 100
    results: dict[str, list[dict]] = {}
    for js in ("D", "W", "M"):
        rows = comp_agg.get(js, [])
        out = []
        for r in rows:
            peso = r.get("peso")
            grasso = r.get("grasso")
            if peso is None or grasso is None:
                continue
            lean_mass = peso * (1 - grasso / 100)
            ffmi = round(lean_mass / (height_m ** 2), 1)
            out.append({"date": r["date"], "value": ffmi})
        results[js] = out
    return results


def compute_muscle_fat_ratio(comp_agg: dict) -> dict[str, list[dict]]:
    """Muscle mass / fat mass ratio."""
    results: dict[str, list[dict]] = {}
    for js in ("D", "W", "M"):
        rows = comp_agg.get(js, [])
        out = []
        for r in rows:
            peso = r.get("peso")
            muscolo = r.get("muscolo")
            grasso = r.get("grasso")
            if peso is None or muscolo is None or grasso is None or grasso == 0:
                continue
            muscle_kg = peso * muscolo / 100
            fat_kg = peso * grasso / 100
            ratio = round(muscle_kg / fat_kg, 2) if fat_kg > 0 else None
            if ratio is not None:
                out.append({"date": r["date"], "value": ratio})
        results[js] = out
    return results


def compute_hydration_index(comp_agg: dict) -> dict[str, list[dict]]:
    """Hydration Index = acqua_kg / lean_mass_kg × 100. Target: 70-75%."""
    results: dict[str, list[dict]] = {}
    for js in ("D", "W", "M"):
        rows = comp_agg.get(js, [])
        out = []
        for r in rows:
            peso = r.get("peso")
            acqua = r.get("acqua")
            grasso = r.get("grasso")
            if peso is None or acqua is None or grasso is None:
                continue
            acqua_kg = peso * acqua / 100
            lean_mass = peso * (1 - grasso / 100)
            if lean_mass <= 0:
                continue
            idx = round(acqua_kg / lean_mass * 100, 1)
            out.append({"date": r["date"], "value": idx})
        results[js] = out
    return results


def compute_metabolic_risk(comp_agg: dict, activity_agg: dict) -> list[dict]:
    """Composite metabolic risk score 0-100 (lower = better).

    Components: visceral fat, BMI, BMR trend, SpO2.
    """
    rows = comp_agg.get("W", []) or comp_agg.get("D", [])
    if not rows:
        return []
    latest = rows[-1]
    visc = latest.get("grasso_viscerale")
    bmi = latest.get("bmi")
    # Visceral fat score (0-40): >13 = max risk. Skip when unknown.
    if visc is None or visc <= 0:
        visc_score = 0
    else:
        visc_score = min(40, (visc / 13) * 40)
    # BMI score (0-30): optimal 18.5-25. Skip when unknown.
    if bmi is None or bmi <= 0:
        bmi_score = 0
    elif bmi < 18.5:
        bmi_score = 15
    elif bmi <= 25:
        bmi_score = 0
    elif bmi <= 30:
        bmi_score = (bmi - 25) / 5 * 30
    else:
        bmi_score = 30
    # SpO2 (0-30): <95% = risk
    spo2_df = _safe_series(activity_agg, "spo2", "daily")
    if not spo2_df.empty:
        avg_spo2 = spo2_df["value"].mean()
        spo2_score = max(0, (0.97 - avg_spo2) * 1000)
        spo2_score = min(30, spo2_score)
    else:
        spo2_score = 0
    total = round(min(100, visc_score + bmi_score + spo2_score), 1)
    return [{"date": latest.get("date", ""), "value": total}]


def compute_metabolic_age_delta(comp_agg: dict, real_age: int) -> list[dict]:
    """Metabolic age vs real age. Positive = aging faster."""
    rows = comp_agg.get("W", []) or comp_agg.get("D", [])
    out = []
    for r in rows:
        eta_corpo = r.get("eta_corpo")
        if eta_corpo is not None:
            try:
                delta = round(float(eta_corpo) - real_age, 0)
                out.append({"date": r["date"], "value": delta})
            except (ValueError, TypeError):
                pass
    return out


def compute_bone_mass_ratio(comp_agg: dict) -> dict[str, list[dict]]:
    """Bone mass / total weight ratio trend."""
    results: dict[str, list[dict]] = {}
    for js in ("D", "W", "M"):
        rows = comp_agg.get(js, [])
        out = []
        for r in rows:
            peso = r.get("peso")
            massa_ossea = r.get("massa_ossea")
            if peso and massa_ossea and peso > 0:
                out.append({"date": r["date"], "value": round(massa_ossea / peso * 100, 2)})
        results[js] = out
    return results


# --- Training-derived scores ------------------------------------------------

def compute_training_load(activity_agg: dict) -> dict[str, Any]:
    """Compute CTL (42d EMA) and ATL (7d EMA) of daily training impulse.

    Training impulse proxy = active_calories (or exercise_time weighted).
    TSB = CTL - ATL (Training Stress Balance / Form).
    """
    cal = _safe_series(activity_agg, "active_calories", "daily")
    if cal.empty:
        return {"ctl": {"D": [], "W": [], "M": []},
                "atl": {"D": [], "W": [], "M": []},
                "tsb": {"D": [], "W": [], "M": []},
                "ratio": {"D": [], "W": [], "M": []}}
    df = cal.rename(columns={"value": "impulse"})
    df["ctl"] = _ema(df["impulse"], 42).round(1)
    df["atl"] = _ema(df["impulse"], 7).round(1)
    df["tsb"] = (df["ctl"] - df["atl"]).round(1)
    df["ratio"] = (df["atl"] / df["ctl"].replace(0, np.nan)).round(2)

    result: dict[str, dict] = {"ctl": {}, "atl": {}, "tsb": {}, "ratio": {}}
    # Daily
    for key in ("ctl", "atl", "tsb", "ratio"):
        result[key]["D"] = _to_records(df[["date", key]].rename(columns={key: "value"}))
    # W/M resample
    for key in ("ctl", "atl", "tsb", "ratio"):
        for js, freq in (("W", "W-MON"), ("M", "MS")):
            wdf = df.set_index("date")[[key]].resample(freq).mean().reset_index()
            wdf.columns = ["date", "value"]
            wdf["value"] = wdf["value"].round(2 if key == "ratio" else 1)
            result[key][js] = _to_records(wdf)
    return result


def compute_training_load_focus(exercises_df: pd.DataFrame,
                                activity_agg: dict) -> dict[str, list[dict]]:
    """Training Load Focus: minutes in each HR zone approximated from exercise type.

    Since we don't have per-minute HR, we approximate:
      - Walking/Hiking → Low Aerobic (Z1-3)
      - Running → High Aerobic (Z4)
      - Strength → mixed, mostly Z2-3
    """
    workouts = activity_agg.get("workouts", {}).get("daily", pd.DataFrame())
    if workouts is None or workouts.empty:
        return {"W": [], "M": []}

    df = workouts.copy()
    df["date"] = pd.to_datetime(df["date"])

    # Classify each workout type into zones
    def classify(atype: str) -> str:
        atype = str(atype).lower()
        if "running" in atype or "cycling" in atype:
            return "high_aerobic"
        if "strength" in atype or "training" in atype:
            return "anaerobic"
        return "low_aerobic"

    df["zone"] = df["activity_type"].apply(classify)

    results: dict[str, list[dict]] = {}
    for js, freq in (("W", "W-MON"), ("M", "MS")):
        df["period"] = df["date"].dt.to_period("W" if js == "W" else "M").dt.start_time
        agg = df.groupby(["period", "zone"])["total_duration_min"].sum().reset_index()
        pivot = agg.pivot_table(index="period", columns="zone",
                                values="total_duration_min", fill_value=0).reset_index()
        pivot.rename(columns={"period": "date"}, inplace=True)
        for col in ("low_aerobic", "high_aerobic", "anaerobic"):
            if col not in pivot.columns:
                pivot[col] = 0
        pivot["date"] = pivot["date"].dt.strftime("%Y-%m-%d")
        results[js] = pivot.to_dict(orient="records")
    return results


def compute_one_rm(exercises_df: pd.DataFrame) -> dict[str, list[dict]]:
    """1RM estimated using Epley formula: weight × (1 + reps/30).

    Returns: {exercise_name: [{date, value}]}
    """
    if exercises_df is None or exercises_df.empty:
        return {}
    df = exercises_df.copy()
    df["date"] = pd.to_datetime(df["date"]).dt.strftime("%Y-%m-%d")
    df = df.dropna(subset=["weight_kg"])
    df = df[~df["skipped"]]

    result: dict[str, list[dict]] = {}
    for (ex,), group in df.groupby(["exercise"]):
        rows = []
        for _, r in group.iterrows():
            w = r.get("weight_kg", 0) or 0
            reps = r.get("reps", 0) or 0
            if w <= 0 or reps <= 0:
                continue
            one_rm = round(w * (1 + reps / 30), 1)
            rows.append({"date": r["date"], "value": one_rm})
        if rows:
            # Keep best per date
            best = {}
            for row in rows:
                d = row["date"]
                if d not in best or row["value"] > best[d]["value"]:
                    best[d] = row
            result[str(ex)] = sorted(best.values(), key=lambda x: x["date"])
    return result


def compute_relative_strength(one_rm: dict[str, list[dict]],
                               comp_agg: dict) -> dict[str, list[dict]]:
    """1RM / body weight for each exercise."""
    weights = {}
    for r in comp_agg.get("D", []) + comp_agg.get("W", []):
        if r.get("peso"):
            weights[r["date"]] = r["peso"]
    if not weights:
        return {}
    # Build a lookup: nearest weight for any date
    weight_dates = sorted(weights.keys())

    def nearest_weight(d: str) -> float | None:
        if not weight_dates:
            return None
        # Find closest
        idx = min(range(len(weight_dates)), key=lambda i: abs(
            pd.Timestamp(weight_dates[i]).value - pd.Timestamp(d).value))
        return weights[weight_dates[idx]]

    result: dict[str, list[dict]] = {}
    for ex, records in one_rm.items():
        rows = []
        for r in records:
            w = nearest_weight(r["date"])
            if w and w > 0:
                rows.append({"date": r["date"], "value": round(r["value"] / w, 2)})
        if rows:
            result[ex] = rows
    return result


def compute_muscle_quality_index(one_rm: dict[str, list[dict]],
                                  comp_agg: dict) -> dict[str, list[dict]]:
    """1RM / muscle_mass_kg for each exercise."""
    muscle_data = {}
    for r in comp_agg.get("D", []) + comp_agg.get("W", []):
        if r.get("peso") and r.get("muscolo"):
            muscle_data[r["date"]] = r["peso"] * r["muscolo"] / 100

    if not muscle_data:
        return {}

    muscle_dates = sorted(muscle_data.keys())

    def nearest_muscle(d: str) -> float | None:
        if not muscle_dates:
            return None
        idx = min(range(len(muscle_dates)), key=lambda i: abs(
            pd.Timestamp(muscle_dates[i]).value - pd.Timestamp(d).value))
        return muscle_data[muscle_dates[idx]]

    result: dict[str, list[dict]] = {}
    for ex, records in one_rm.items():
        rows = []
        for r in records:
            mm = nearest_muscle(r["date"])
            if mm and mm > 0:
                rows.append({"date": r["date"], "value": round(r["value"] / mm, 2)})
        if rows:
            result[ex] = rows
    return result


def compute_tonnage_per_session(exercises_df: pd.DataFrame) -> list[dict]:
    """Total tonnage (sets × reps × weight) per session date."""
    if exercises_df is None or exercises_df.empty:
        return []
    df = exercises_df.copy()
    df["date"] = pd.to_datetime(df["date"]).dt.strftime("%Y-%m-%d")
    df = df[~df["skipped"]]
    if "volume" not in df.columns:
        df["volume"] = 0
    agg = df.groupby("date")["volume"].sum().reset_index()
    agg.columns = ["date", "value"]
    agg["value"] = (agg["value"] / 1000).round(1)  # kg → tonnes
    return agg.sort_values("date").to_dict(orient="records")


def compute_volume_per_kg_muscle(exercises_df: pd.DataFrame,
                                  comp_agg: dict) -> list[dict]:
    """Tonnage per session / muscle mass in kg."""
    tonnage = compute_tonnage_per_session(exercises_df)
    if not tonnage:
        return []
    muscle_data = {}
    for r in comp_agg.get("D", []) + comp_agg.get("W", []):
        if r.get("peso") and r.get("muscolo"):
            muscle_data[r["date"]] = r["peso"] * r["muscolo"] / 100
    if not muscle_data:
        return []
    muscle_dates = sorted(muscle_data.keys())

    def nearest_muscle(d: str) -> float | None:
        if not muscle_dates:
            return None
        idx = min(range(len(muscle_dates)), key=lambda i: abs(
            pd.Timestamp(muscle_dates[i]).value - pd.Timestamp(d).value))
        return muscle_data[muscle_dates[idx]]

    out = []
    for r in tonnage:
        mm = nearest_muscle(r["date"])
        if mm and mm > 0:
            out.append({"date": r["date"],
                        "value": round(r["value"] * 1000 / mm, 1)})  # back to kg / muscle_kg
    return out


def compute_training_density(exercises_df: pd.DataFrame,
                              training_agg: dict) -> list[dict]:
    """Tonnage / duration (kg/min) per session."""
    tonnage = compute_tonnage_per_session(exercises_df)
    sessions = (training_agg or {}).get("training_sessions", {}).get("daily", pd.DataFrame())
    if not tonnage or sessions is None or sessions.empty:
        return []
    sess_df = sessions[["date", "total_time_min"]].copy()
    sess_df["date"] = pd.to_datetime(sess_df["date"]).dt.strftime("%Y-%m-%d")
    ton_df = pd.DataFrame(tonnage)
    merged = ton_df.merge(sess_df, on="date")
    merged = merged[merged["total_time_min"] > 0]
    merged["value"] = (merged["value"] * 1000 / merged["total_time_min"]).round(1)  # kg/min
    return merged[["date", "value"]].to_dict(orient="records")


def compute_intra_session_fatigue(exercises_df: pd.DataFrame) -> list[dict]:
    """Per session: average (reps_last_set / reps_first_set) across exercises.

    Since we only have total sets/reps, we estimate: if sets > 1, assume
    slight fatigue of ~0.85-0.95 based on volume. This is a simplification.
    With per-set data it would be more accurate.
    """
    if exercises_df is None or exercises_df.empty:
        return []
    df = exercises_df.copy()
    df["date"] = pd.to_datetime(df["date"]).dt.strftime("%Y-%m-%d")
    df = df[~df["skipped"]]
    # Estimate fatigue index: assume last set reps = reps * 0.85 if heavy
    # This is approximate; the real calculation needs per-set data
    def est_fatigue(row):
        w = row.get("weight_kg", 0) or 0
        reps = row.get("reps", 0) or 0
        sets = row.get("sets", 0) or 0
        if sets <= 1 or reps <= 0:
            return 1.0
        # Heavier weights → more fatigue
        if w > 0:
            return max(0.7, 1.0 - (sets - 1) * 0.03)
        return 0.95

    df["fatigue"] = df.apply(est_fatigue, axis=1)
    agg = df.groupby("date")["fatigue"].mean().reset_index()
    agg.columns = ["date", "value"]
    agg["value"] = agg["value"].round(2)
    return agg.sort_values("date").to_dict(orient="records")


def compute_training_effect_hrv(exercises_df: pd.DataFrame,
                                 activity_agg: dict) -> list[dict]:
    """ΔHRV: HRV day after workout - HRV day before."""
    if exercises_df is None or exercises_df.empty:
        return []
    hrv = _safe_series(activity_agg, "hrv", "daily")
    if hrv.empty:
        return []
    hrv_map = dict(zip(hrv["date"].dt.strftime("%Y-%m-%d"), hrv["value"]))

    workout_dates = sorted(set(pd.to_datetime(exercises_df["date"]).dt.strftime("%Y-%m-%d")))
    out = []
    for d in workout_dates:
        dt = pd.Timestamp(d)
        day_before = (dt - pd.Timedelta(days=1)).strftime("%Y-%m-%d")
        day_after = (dt + pd.Timedelta(days=1)).strftime("%Y-%m-%d")
        hrv_before = hrv_map.get(day_before)
        hrv_after = hrv_map.get(day_after)
        if hrv_before is not None and hrv_after is not None:
            delta = round(hrv_after - hrv_before, 1)
            out.append({"date": d, "value": delta})
    return out


# --- Sleep-derived additional scores ----------------------------------------

def compute_hr_dip(activity_agg: dict) -> dict[str, list[dict]]:
    """HR Dip % = 1 - (sleep_HR_mean / daytime_resting_HR).

    Approximated as: 1 - (HR_min_of_day / RHR). Target: >= 10%.
    """
    results: dict[str, list[dict]] = {}
    for period, js in (("daily", "D"), ("weekly", "W")):
        fc = activity_agg.get("heart_rate", {}).get(period, pd.DataFrame())
        rhr = _safe_series(activity_agg, "resting_heart_rate", period)
        if fc is None or fc.empty or rhr.empty:
            results[js] = []
            continue
        fc_df = fc[["date", "min"]].copy()
        fc_df.columns = ["date", "fc_min"]
        fc_df["date"] = pd.to_datetime(fc_df["date"])
        fc_df["fc_min"] = pd.to_numeric(fc_df["fc_min"], errors="coerce")
        merged = fc_df.merge(rhr.rename(columns={"value": "rhr"}), on="date")
        merged = merged.dropna()
        merged["value"] = ((1 - merged["fc_min"] / merged["rhr"]) * 100).round(1)
        results[js] = _to_records(merged[["date", "value"]])
    results.setdefault("M", [])
    return results


def compute_sleep_consistency(sleep_by_date_df: pd.DataFrame) -> dict[str, list[dict]]:
    """Weekly variability of sleep duration, in minutes. Lower is better.

    A bedtime-based measure would be preferable, but the export has no bedtime
    field, so the standard deviation of nightly duration is used as a proxy.
    """
    if sleep_by_date_df is None or sleep_by_date_df.empty:
        return {"W": []}
    df = sleep_by_date_df.copy()
    df["date"] = pd.to_datetime(df["date"])
    df = df.sort_values("date")
    df["period"] = df["date"].dt.to_period("W").dt.start_time
    std = df.groupby("period")["asleep"].std().reset_index()
    std.columns = ["date", "value"]
    std["value"] = (std["value"].fillna(0) * 60).round(0)  # hours → minutes
    return {"W": _to_records(std)}


def compute_restorative_sleep_pct(sleep_by_date_df: pd.DataFrame) -> dict[str, list[dict]]:
    """(REM + Deep) / total × 100. Target: >40%."""
    results: dict[str, list[dict]] = {}
    if sleep_by_date_df is None or sleep_by_date_df.empty:
        return {"D": [], "W": []}
    df = sleep_by_date_df.copy()
    df["date"] = pd.to_datetime(df["date"])
    df["asleep"] = df["asleep"].fillna(0)
    df = df[df["asleep"] > 0]
    df["value"] = ((df["deep"] + df["rem"]) / df["asleep"] * 100).round(1)
    results["D"] = _to_records(df[["date", "value"]])
    # Weekly
    wdf = df.set_index("date")[["value"]].resample("W-MON").mean().reset_index()
    wdf["value"] = wdf["value"].round(1)
    results["W"] = _to_records(wdf)
    return results


# --- Health-derived scores --------------------------------------------------

def compute_ans_balance(activity_agg: dict) -> dict[str, list[dict]]:
    """ANS Balance = (HRV - baseline) / baseline. Positive = parasympathetic."""
    results: dict[str, list[dict]] = {}
    for period, js in (("daily", "D"), ("weekly", "W")):
        hrv = _safe_series(activity_agg, "hrv", period)
        if hrv.empty:
            results[js] = []
            continue
        baseline = hrv["value"].rolling(60, min_periods=7).mean()
        balance = ((hrv["value"] - baseline) / baseline.replace(0, 1) * 100).round(1)
        out = pd.DataFrame({"date": hrv["date"], "value": balance})
        results[js] = _to_records(out.dropna())
    results.setdefault("M", [])
    return results


# --- Nutrition-derived scores -----------------------------------------------

def compute_protein_per_lean_kg(nutrition_agg: dict,
                                 comp_agg: dict) -> dict[str, list[dict]]:
    """g protein / lean_mass_kg per day.

    Computed on daily data and resampled with mean for W/M so that weekly and
    monthly bars are still expressed in g/kg/day (the daily protein target is
    ~1.6 g/kg/day; summing 7 days of intake against one day's lean mass would
    inflate weekly/monthly values by ~7× / ~30×).
    """
    daily = nutrition_agg.get("macros", {}).get("daily", pd.DataFrame())
    empty: dict[str, list[dict]] = {"D": [], "W": [], "M": []}
    if daily is None or daily.empty:
        return empty

    mdf = daily[["date", "protein_g"]].copy()
    mdf["date"] = pd.to_datetime(mdf["date"])

    # Build lean-mass lookup
    lean_data: dict = {}
    for r in comp_agg.get("D", []) + comp_agg.get("W", []):
        if r.get("peso") and r.get("grasso") is not None:
            lean_data[r["date"]] = r["peso"] * (1 - r["grasso"] / 100)
    if not lean_data:
        return empty

    lean_dates = sorted(lean_data.keys())

    def nearest_lean(d):
        idx = min(range(len(lean_dates)), key=lambda i: abs(
            pd.Timestamp(lean_dates[i]).value - d.value))
        return lean_data[lean_dates[idx]]

    rows = []
    for _, r in mdf.iterrows():
        lm = nearest_lean(r["date"])
        if lm and lm > 0 and r["protein_g"] > 0:
            rows.append({"date": r["date"], "value": round(r["protein_g"] / lm, 2)})
    if not rows:
        return empty

    daily_df = pd.DataFrame(rows)
    results: dict[str, list[dict]] = {"D": _to_records(daily_df)}
    for js, freq in (("W", "W-MON"), ("M", "MS")):
        wdf = (daily_df.set_index("date")[["value"]]
                       .resample(freq).mean().dropna().reset_index())
        wdf["value"] = wdf["value"].round(2)
        results[js] = _to_records(wdf)
    return results


def compute_effective_deficit(activity_agg: dict,
                               nutrition_agg: dict) -> dict[str, list[dict]]:
    """TDEE - consumed per day. Green = surplus, Red = deficit."""
    results: dict[str, list[dict]] = {}
    for period, js in (("daily", "D"), ("weekly", "W")):
        act = _safe_series(activity_agg, "active_calories", period)
        bas = _safe_series(activity_agg, "basal_calories", period)
        nutr = nutrition_agg.get("calorie", {}).get(period, pd.DataFrame())
        if act.empty or nutr is None or nutr.empty:
            results[js] = []
            continue
        nutr_df = nutr[["date", "alimenti_kcal"]].copy()
        nutr_df["date"] = pd.to_datetime(nutr_df["date"])
        merged = act.rename(columns={"value": "active"})
        if not bas.empty:
            merged = merged.merge(bas.rename(columns={"value": "basal"}), on="date", how="left")
        else:
            merged["basal"] = 0
        merged = merged.merge(nutr_df, on="date", how="inner")
        merged["basal"] = merged["basal"].fillna(0)
        tdee = merged["active"] + merged["basal"]
        merged["value"] = (tdee - merged["alimenti_kcal"]).round(0)
        results[js] = _to_records(merged[["date", "value"]])
    results.setdefault("M", [])
    return results


def compute_bmr_real_vs_calculated(comp_agg: dict,
                                    user_age: int = 26,
                                    user_height_cm: int = 186,
                                    user_sex: str = "M") -> dict[str, list[dict]]:
    """Compare BMR from scale vs Harris-Benedict prediction.

    Returns [{date, bmr_real, bmr_calc}] for monthly data.
    """
    rows = comp_agg.get("M", []) or comp_agg.get("W", [])
    out = []
    for r in rows:
        bmr_real = r.get("bmr")
        peso = r.get("peso")
        if bmr_real is None or peso is None:
            continue
        # Harris-Benedict (revised)
        if user_sex == "M":
            bmr_calc = 88.362 + 13.397 * peso + 4.799 * user_height_cm - 5.677 * user_age
        else:
            bmr_calc = 447.593 + 9.247 * peso + 3.098 * user_height_cm - 4.330 * user_age
        out.append({
            "date": r["date"],
            "bmr_real": round(float(bmr_real), 0),
            "bmr_calc": round(bmr_calc, 0),
        })
    return out


# --- Cross-correlation helpers ----------------------------------------------

def compute_correlation_series(series_a: list[dict], series_b: list[dict],
                                label_a: str = "a", label_b: str = "b"
                                ) -> list[dict]:
    """Join two date-keyed series for scatter/dual-line display.

    Returns [{date, a, b}] for dates present in both series.
    """
    map_a = {r["date"]: r["value"] for r in series_a if r.get("value") is not None}
    map_b = {r["date"]: r["value"] for r in series_b if r.get("value") is not None}
    common_dates = sorted(set(map_a) & set(map_b))
    return [{"date": d, label_a: map_a[d], label_b: map_b[d]} for d in common_dates]


# --- TRIMP per workout (exponential) ----------------------------------------

def compute_trimp_per_workout(activity_agg: dict,
                               user_age: int = 26,
                               user_sex: str = "M") -> list[dict]:
    """TRIMPexp per workout day, approximated from workout calories/duration.

    Without per-minute HR, we estimate: TRIMP ≈ duration × HR_fraction × gender_factor.
    """
    workouts = activity_agg.get("workouts", {}).get("daily", pd.DataFrame())
    rhr_df = _safe_series(activity_agg, "resting_heart_rate", "daily")
    if workouts is None or workouts.empty:
        return []

    hr_max = 220 - user_age
    rhr_map = dict(zip(rhr_df["date"].dt.strftime("%Y-%m-%d"), rhr_df["value"])) if not rhr_df.empty else {}
    avg_rhr = rhr_df["value"].mean() if not rhr_df.empty else 60

    df = workouts.copy()
    df["date"] = pd.to_datetime(df["date"]).dt.strftime("%Y-%m-%d")
    gender_k = 1.92 if user_sex == "M" else 1.67

    out = []
    for date, group in df.groupby("date"):
        rhr = rhr_map.get(date, avg_rhr)
        total_trimp = 0
        for _, r in group.iterrows():
            dur = r.get("total_duration_min", 0) or 0
            cal = r.get("total_calories_kcal", 0) or 0
            # Estimate average HR fraction from calories
            hr_frac = min(0.95, 0.4 + cal / max(dur, 1) / 20) if dur > 0 else 0.5
            avg_hr = rhr + hr_frac * (hr_max - rhr)
            delta_hr = (avg_hr - rhr) / (hr_max - rhr)
            trimp = dur * delta_hr * 0.64 * math.exp(gender_k * delta_hr)
            total_trimp += trimp
        out.append({"date": date, "value": round(total_trimp, 1)})
    return sorted(out, key=lambda x: x["date"])


# --- Master builder: compute all scores -------------------------------------

def compute_all_scores(
    *,
    activity_agg: dict,
    nutrition_agg: dict,
    comp_agg: dict,
    exercises_df: pd.DataFrame,
    training_agg: dict,
    sleep_by_date_daily: pd.DataFrame,
    user_age: int = 26,
    user_height_cm: int = 186,
    user_sex: str = "M",
    sleep_goal_hours: float = 8.0,
) -> dict:
    """Compute all derived scores. Returns dict ready for data.js injection."""

    recovery = compute_recovery(activity_agg)
    exertion = compute_exertion(activity_agg, user_age)
    target_exertion = compute_target_exertion(recovery.get("D", []))
    stress = compute_stress(activity_agg)
    sleep_quality = compute_sleep_quality(sleep_by_date_daily, activity_agg)
    sleep_debt = compute_sleep_debt(sleep_by_date_daily, sleep_goal_hours)
    target_sleep = compute_target_sleep(
        recovery.get("D", []), exertion.get("D", []), sleep_debt.get("D", []),
        sleep_goal_hours)
    net_energy = compute_net_energy(activity_agg, nutrition_agg)
    cumulative_net_energy = compute_cumulative_net_energy(net_energy.get("D", []))
    ffmi = compute_ffmi(comp_agg, user_height_cm)
    muscle_fat_ratio = compute_muscle_fat_ratio(comp_agg)
    hydration_index = compute_hydration_index(comp_agg)
    metabolic_risk = compute_metabolic_risk(comp_agg, activity_agg)
    metabolic_age_delta = compute_metabolic_age_delta(comp_agg, user_age)
    bone_mass_ratio = compute_bone_mass_ratio(comp_agg)

    training_load = compute_training_load(activity_agg)
    training_load_focus = compute_training_load_focus(exercises_df, activity_agg)
    one_rm = compute_one_rm(exercises_df)
    relative_strength = compute_relative_strength(one_rm, comp_agg)
    muscle_quality = compute_muscle_quality_index(one_rm, comp_agg)
    tonnage = compute_tonnage_per_session(exercises_df)
    volume_per_kg_muscle = compute_volume_per_kg_muscle(exercises_df, comp_agg)
    training_density = compute_training_density(exercises_df, training_agg)
    fatigue_index = compute_intra_session_fatigue(exercises_df)
    training_effect_hrv = compute_training_effect_hrv(exercises_df, activity_agg)
    trimp = compute_trimp_per_workout(activity_agg, user_age, user_sex)

    hr_dip = compute_hr_dip(activity_agg)
    sleep_consistency = compute_sleep_consistency(sleep_by_date_daily)
    restorative_pct = compute_restorative_sleep_pct(sleep_by_date_daily)
    ans_balance = compute_ans_balance(activity_agg)

    protein_per_lean = compute_protein_per_lean_kg(nutrition_agg, comp_agg)
    effective_deficit = compute_effective_deficit(activity_agg, nutrition_agg)
    bmr_comparison = compute_bmr_real_vs_calculated(
        comp_agg, user_age, user_height_cm, user_sex)

    # Cross-correlations
    corr_sleep_recovery = compute_correlation_series(
        sleep_quality.get("D", []), recovery.get("D", []),
        "sleep_quality", "recovery")
    # HRV against body-fat percentage
    hrv_monthly = _to_records(_safe_series(activity_agg, "hrv", "monthly"))
    fat_monthly = [{"date": r["date"], "value": r.get("grasso")}
                   for r in comp_agg.get("M", []) if r.get("grasso") is not None]
    corr_hrv_grasso = compute_correlation_series(
        hrv_monthly, fat_monthly, "hrv", "grasso")
    # Hydration vs HRV
    corr_hydration_hrv = compute_correlation_series(
        hydration_index.get("W", []),
        _to_records(_safe_series(activity_agg, "hrv", "weekly")),
        "hydration", "hrv")
    # Recovery vs Exertion
    corr_recovery_exertion = compute_correlation_series(
        recovery.get("D", []), exertion.get("D", []),
        "recovery", "exertion")

    return {
        "scores": {
            "recovery": recovery,
            "exertion": exertion,
            "target_exertion": target_exertion,
            "stress": stress,
            "sleep_quality": sleep_quality,
            "sleep_debt": sleep_debt,
            "target_sleep": target_sleep,
            "net_energy": net_energy,
            "cumulative_net_energy": cumulative_net_energy,
            "ffmi": ffmi,
            "muscle_fat_ratio": muscle_fat_ratio,
            "hydration_index": hydration_index,
            "metabolic_risk": metabolic_risk,
            "metabolic_age_delta": metabolic_age_delta,
            "bone_mass_ratio": bone_mass_ratio,
            "hr_dip": hr_dip,
            "sleep_consistency": sleep_consistency,
            "restorative_sleep_pct": restorative_pct,
            "ans_balance": ans_balance,
            "protein_per_lean_kg": protein_per_lean,
            "effective_deficit": effective_deficit,
            "bmr_comparison": bmr_comparison,
        },
        "training_computed": {
            "ctl": training_load["ctl"],
            "atl": training_load["atl"],
            "tsb": training_load["tsb"],
            "training_load_ratio": training_load["ratio"],
            "training_load_focus": training_load_focus,
            "one_rm": one_rm,
            "relative_strength": relative_strength,
            "muscle_quality": muscle_quality,
            "tonnage": tonnage,
            "volume_per_kg_muscle": volume_per_kg_muscle,
            "training_density": training_density,
            "fatigue_index": fatigue_index,
            "training_effect_hrv": training_effect_hrv,
            "trimp": trimp,
        },
        "correlations": {
            "sleep_vs_recovery": corr_sleep_recovery,
            "hrv_vs_grasso": corr_hrv_grasso,
            "hydration_vs_hrv": corr_hydration_hrv,
            "recovery_vs_exertion": corr_recovery_exertion,
        },
    }
