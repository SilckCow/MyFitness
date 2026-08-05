"""Export aggregated health data as data.js for the MyFitnessApp React frontend.

Reads the user profile and goals from profile.md and converts every parsed and
aggregated DataFrame into the ``window.APP_DATA`` JSON structure consumed by
the React dashboard in MyFitnessApp/.

The JSON keys are Italian because the dashboard is an Italian-language UI; they
form a contract with the components under MyFitnessApp/components/ and must not
be renamed on one side only. ``_METRIC_JS_KEY`` below maps the English metric
names used throughout the analysis pipeline onto those keys.
"""

from __future__ import annotations

import json
import re
from datetime import date, datetime
from pathlib import Path

import pandas as pd

from . import activity_analysis as _aa
from . import nutrition_analysis as _na
from . import training_analysis as _ta
from . import composition_parser as _cp
from . import sleep_analysis as _sa
from .sleep_analysis import all_sleep_aggregations
from .scores import compute_all_scores

# Maps the pipeline's metric short_type onto its key in the data.js metrics dict.
_METRIC_JS_KEY: dict[str, str] = {
    "heart_rate":         "fc",
    "resting_heart_rate": "fc_riposo",
    "hrv":                "hrv",
    "hr_recovery":        "fc_recupero",
    "walking_hr":         "fc_camminata",
    "steps":              "passi",
    "distance":           "distanza",
    "active_calories":    "cal_attive",
    "basal_calories":     "cal_basali",
    "exercise_time":      "esercizio",
    "flights_climbed":    "piani",
    "stand_time":         "in_piedi",
    "daylight_time":      "luce",
    "physical_effort":    "sforzo",
    "wrist_temp":         "temp_polso",
    "weight":             "peso",
    "vo2max":             "vo2max",
    "spo2":               "spo2",
    "respiratory_rate":   "resp",
    "walking_speed":      "vel_camm",
    "step_length":        "lung_passo",
    "walking_asymmetry":  "asimmetria",
    "double_support":     "doppio_app",
    "walking_steadiness": "stabilita",
    "stair_ascent":       "vel_salita",
    "stair_descent":      "vel_discesa",
    "six_min_walk":       "test6min",
    "env_audio":          "audio_amb",
    "headphone_audio":    "audio_cuffie",
}

_PERIOD_JS_KEY = {"hourly": "H", "daily": "D", "weekly": "W", "monthly": "M"}


# --- Profile reader ---------------------------------------------------------

def _read_profile_md(path: Path) -> dict:
    """Parse profile.md and return a structured user/goals dict.

    See profile.example.md for the expected headings and metric names.
    """
    text = path.read_text(encoding="utf-8")

    def _table_rows(section_title: str) -> dict[str, str]:
        pattern = rf"## {re.escape(section_title)}\s*\n(?:.*?\n)*?\|.*?\|.*?\|\s*\n\|[-\s|]+\|\s*\n((?:\|.*?\|\s*\n)*)"
        m = re.search(pattern, text)
        if not m:
            return {}
        rows = {}
        for line in m.group(1).strip().split("\n"):
            cells = [c.strip() for c in line.strip("|").split("|")]
            if len(cells) >= 2:
                rows[cells[0].strip()] = cells[1].strip()
        return rows

    personal = _table_rows("Personal Details")
    g_activity = _table_rows("Activity Goals")
    g_nutrition = _table_rows("Nutrition Goals")
    g_training = _table_rows("Training Goals")
    g_sleep = _table_rows("Sleep Goals")
    g_heart = _table_rows("Heart Goals")
    g_composition = _table_rows("Body Composition Goals")

    def _int(v: str, default: int = 0) -> int:
        try:
            return int(v)
        except (ValueError, TypeError):
            return default

    def _float(v: str, default: float = 0.0) -> float:
        try:
            return float(v)
        except (ValueError, TypeError):
            return default

    birth = personal.get("Date of birth", "1990-01-01")
    try:
        birth_date = datetime.strptime(birth, "%Y-%m-%d").date()
        age = (date.today() - birth_date).days // 365
    except ValueError:
        age = 0

    # NOTE: the keys below are the data.js contract consumed by MyFitnessApp/,
    # which is an Italian-language dashboard. They are deliberately left in
    # Italian and must stay in sync with the frontend components.
    return {
        "user": {
            "nome": personal.get("Name", ""),
            "eta": age,
            "sesso": personal.get("Sex", ""),
            "altezza": _int(personal.get("Height (cm)", "0")),
            "data_nascita": birth,
            "inizio_tracking": personal.get("Tracking start", ""),
            "device": personal.get("Device", ""),
        },
        "goals": {
            "attivita": {
                "passi": _int(g_activity.get("Daily steps", "10000")),
                "cal_attive": _int(g_activity.get("Active calories (kcal)", "600")),
                "esercizio_min": _int(g_activity.get("Exercise (min)", "45")),
                "in_piedi_ore": _int(g_activity.get("Stand hours", "12")),
                "piani": _int(g_activity.get("Flights climbed", "10")),
                "luce_min": _int(g_activity.get("Daylight minutes", "60")),
            },
            "nutrizione": {
                "kcal": _int(g_nutrition.get("Calories (kcal)", "2000")),
                "carb_pct": _int(g_nutrition.get("Carbohydrates (%)", "35")),
                "fat_pct": _int(g_nutrition.get("Fat (%)", "30")),
                "protein_pct": _int(g_nutrition.get("Protein (%)", "35")),
            },
            "training": {
                "sessioni_settimana": _int(g_training.get("Sessions per week", "4")),
                "durata_sessione": _int(g_training.get("Session duration (min)", "55")),
                "progressione_pct": _float(g_training.get("Weight progression (%)", "2.5")),
            },
            "sonno": {
                "ore": _int(g_sleep.get("Hours per night", "8")),
                "deep_h": _float(g_sleep.get("Deep sleep (hours)", "1.2")),
                "rem_h": _float(g_sleep.get("REM sleep (hours)", "1.8")),
            },
            "cuore": {
                "fc_riposo_max": _int(g_heart.get("Max resting HR (bpm)", "65")),
                "hrv_min": _int(g_heart.get("Minimum HRV (ms)", "40")),
                "vo2max_min": _int(g_heart.get("Minimum VO₂ max", "42")),
            },
        },
        "composizione_obiettivi": {
            "peso": _int(g_composition.get("Weight (kg)", "85")),
            "grasso": _int(g_composition.get("Body fat (%)", "18")),
            "muscolo": _int(g_composition.get("Muscle mass (%)", "65")),
            "grasso_viscerale": _int(g_composition.get("Visceral fat", "6")),
            "acqua": _int(g_composition.get("Body water (%)", "60")),
        },
    }


def _apply_goals_override(profile: dict, objectives_dir: Path) -> dict:
    """Override profile goals from INPUT_OBJECTIVE/goals.json when present.

    The dashboard's Goals page can export an edited goals.json; dropping it into
    INPUT_OBJECTIVE/ makes those edits stick without touching profile.md.
    """
    goals_file = objectives_dir / "goals.json"
    if not goals_file.exists():
        return profile
    try:
        override = json.loads(goals_file.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return profile
    if "goals" in override and isinstance(override["goals"], dict):
        _deep_update(profile["goals"], override["goals"])
    if "composizione_obiettivi" in override and isinstance(override["composizione_obiettivi"], dict):
        _deep_update(profile["composizione_obiettivi"], override["composizione_obiettivi"])
    if "inizio_monitoraggio" in override:
        profile["inizio_monitoraggio"] = override["inizio_monitoraggio"]
    return profile


def _deep_update(base: dict, updates: dict) -> None:
    for k, v in updates.items():
        if isinstance(v, dict) and isinstance(base.get(k), dict):
            _deep_update(base[k], v)
        else:
            base[k] = v


# --- DataFrame to JS-friendly dicts -----------------------------------------

def _df_to_records(df: pd.DataFrame) -> list[dict]:
    """Convert a DataFrame to list[dict] with dates formatted as strings."""
    if df is None or df.empty:
        return []
    out = df.copy()
    for col in out.columns:
        if pd.api.types.is_datetime64_any_dtype(out[col]):
            out[col] = out[col].dt.strftime("%Y-%m-%d")
    return out.to_dict(orient="records")


def _build_metrics(agg: dict) -> dict:
    """Convert activity aggregations to the JS metrics structure."""
    metrics: dict = {}
    for py_key, js_key in _METRIC_JS_KEY.items():
        if py_key not in agg:
            continue
        periods = agg[py_key]
        metrics[js_key] = {}
        for period_name, js_period in _PERIOD_JS_KEY.items():
            df = periods.get(period_name, pd.DataFrame())
            metrics[js_key][js_period] = _df_to_records(df)
    return metrics


def _build_sleep(agg: dict) -> dict:
    """Convert sleep aggregation to JS structure."""
    sleep_data: dict = {}
    if "sleep" not in agg:
        return sleep_data
    for period_name, js_period in _PERIOD_JS_KEY.items():
        df = agg["sleep"].get(period_name, pd.DataFrame())
        sleep_data[js_period] = _df_to_records(df)
    return sleep_data


def _build_workouts(agg: dict, workouts_raw_df: pd.DataFrame) -> dict:
    """Convert workout aggregations to JS structure, including raw data."""
    wo: dict = {}
    if "workouts" not in agg:
        return wo
    for period_name, js_period in _PERIOD_JS_KEY.items():
        df = agg["workouts"].get(period_name, pd.DataFrame())
        wo[js_period] = _df_to_records(df)

    # Raw workouts
    if not workouts_raw_df.empty:
        raw_df = workouts_raw_df.copy()
        for col in ("date", "start", "end"):
            if col in raw_df.columns:
                raw_df[col] = pd.to_datetime(raw_df[col])
                if col == "date":
                    raw_df[col] = raw_df[col].dt.strftime("%Y-%m-%d")
                else:
                    raw_df[col] = raw_df[col].dt.strftime("%Y-%m-%d %H:%M")
        wo["raw"] = raw_df.to_dict(orient="records")
    return wo


def _build_nutrition(nutr_agg: dict, foods_df: pd.DataFrame) -> tuple[dict, dict, list]:
    """Convert nutrition aggregations to the JS nutr_cal, nutr_macros, nutr_diario."""
    nutr_cal: dict = {}
    nutr_macros: dict = {}

    if "calorie" in nutr_agg:
        for period_name, js_period in _PERIOD_JS_KEY.items():
            df = nutr_agg["calorie"].get(period_name, pd.DataFrame())
            nutr_cal[js_period] = _df_to_records(df)

    if "macros" in nutr_agg:
        for period_name, js_period in _PERIOD_JS_KEY.items():
            df = nutr_agg["macros"].get(period_name, pd.DataFrame())
            nutr_macros[js_period] = _df_to_records(df)

    # Food diary
    diario: list[dict] = []
    if not foods_df.empty:
        df = foods_df.copy()
        if "date" in df.columns:
            df["date"] = pd.to_datetime(df["date"]).dt.strftime("%Y-%m-%d")
        diario = df.to_dict(orient="records")

    return nutr_cal, nutr_macros, diario


def _build_training(
    train_agg: dict,
    exercises_df: pd.DataFrame,
) -> tuple[dict, dict, list]:
    """Convert training aggregations to JS training_sessions, training_focus, training_ex."""
    sessions: dict = {}
    focus: dict = {}

    if "training_sessions" in train_agg:
        for period_name, js_period in _PERIOD_JS_KEY.items():
            df = train_agg["training_sessions"].get(period_name, pd.DataFrame())
            sessions[js_period] = _df_to_records(df)

    if "training_focus" in train_agg:
        for period_name, js_period in _PERIOD_JS_KEY.items():
            df = train_agg["training_focus"].get(period_name, pd.DataFrame())
            focus[js_period] = _df_to_records(df)

    # Exercise detail
    ex_list: list[dict] = []
    if not exercises_df.empty:
        df = exercises_df.copy()
        if "date" in df.columns:
            df["date"] = pd.to_datetime(df["date"]).dt.strftime("%Y-%m-%d")
        ex_list = df.to_dict(orient="records")

    return sessions, focus, ex_list


def _build_today(records_df: pd.DataFrame, agg: dict) -> dict:
    """Build the 'today' snapshot from the most recent daily data."""
    today: dict = {"data": date.today().strftime("%Y-%m-%d")}

    # For each metric, grab the last daily value
    simple_metrics = {
        "passi": "steps",
        "distanza_km": "distance",
        "cal_attive": "active_calories",
        "cal_basali": "basal_calories",
        "esercizio_min": "exercise_time",
        "in_piedi_ore": "stand_time",
        "piani": "flights_climbed",
        "luce_min": "daylight_time",
        "fc_media": "heart_rate",
        "fc_riposo": "resting_heart_rate",
        "hrv": "hrv",
        "vo2max": "vo2max",
        "spo2": "spo2",
        "resp": "respiratory_rate",
        "sforzo": "physical_effort",
    }

    for js_key, py_key in simple_metrics.items():
        if py_key in agg and "daily" in agg[py_key]:
            df = agg[py_key]["daily"]
            if not df.empty:
                last = df.iloc[-1]
                if js_key == "fc_media" and "mean" in last:
                    today[js_key] = last["mean"]
                elif "value" in last:
                    today[js_key] = last["value"]
                else:
                    today[js_key] = 0
            else:
                today[js_key] = 0
        else:
            today[js_key] = 0

    return today


def _clean_floats(obj):
    """Recursively replace NaN/inf with None so json.dumps doesn't emit NaN."""
    import math
    if isinstance(obj, dict):
        return {k: _clean_floats(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_clean_floats(v) for v in obj]
    if isinstance(obj, float):
        if math.isnan(obj) or math.isinf(obj):
            return None
        return obj
    return obj


def _pivot_sleep_to_records(sleep_agg_struct: dict) -> dict[str, list[dict]]:
    """Convert the DataFrame-based sleep.by_date into JS-friendly lists."""
    out: dict[str, list[dict]] = {}
    for js in ("D", "W", "M"):
        df = sleep_agg_struct["by_date"].get(js, pd.DataFrame())
        out[js] = _df_to_records(df)
    return out


def _workouts_by_type_js(activity_agg: dict) -> dict[str, list[dict]]:
    return {js: _aa.workouts_by_type(activity_agg, p).to_dict(orient="records")
            for js, p in (("D", "daily"), ("W", "weekly"), ("M", "monthly"))}


def _build_ecg(ecgs: list[dict]) -> list[dict]:
    """Convert parsed ECGs to the compact JS format with downsampled trace data."""
    out = []
    for ecg in ecgs:
        samples = ecg.get("samples", [])
        sr = ecg.get("sample_rate_hz", 512)
        # Downsample to ~128 Hz, cap at 30 seconds of data
        step = max(1, sr // 128)
        max_samp = 30 * 128
        samples_ds = [round(s, 1) for s in samples[::step][:max_samp]]
        out.append({
            "data": ecg["date"].strftime("%Y-%m-%d") if ecg.get("date") else None,
            "ora": ecg["date"].strftime("%H:%M") if ecg.get("date") else None,
            "classificazione": ecg.get("classification", ""),
            "fc": None,  # not available from CSV metadata
            "sintomi": ecg.get("symptoms", "Nessuno"),
            "dispositivo": ecg.get("device", ""),
            "frequenza_hz": 128,
            "durata_s": round(len(samples) / sr) if sr else 0,
            "samples": samples_ds,
        })
    return out


# --- Main export ------------------------------------------------------------

def export_data_js(
    *,
    profile_path: Path,
    output_path: Path,
    records_df: pd.DataFrame,
    workouts_df: pd.DataFrame,
    activity_agg: dict,
    nutrition_agg: dict,
    nutrition_foods_df: pd.DataFrame,
    training_agg: dict,
    training_exercises_df: pd.DataFrame,
    ecgs: list[dict],
    composizione: dict | None = None,
    precomputed_scores: dict | None = None,
    objectives_dir: Path | None = None,
    training_sessions_df: pd.DataFrame | None = None,
) -> None:
    profile = _read_profile_md(profile_path)
    if objectives_dir:
        profile = _apply_goals_override(profile, objectives_dir)

    # Build each section
    metrics = _build_metrics(activity_agg)
    sleep = _build_sleep(activity_agg)
    workouts = _build_workouts(activity_agg, workouts_df)
    nutr_cal, nutr_macros, nutr_diario = _build_nutrition(nutrition_agg, nutrition_foods_df)
    train_sessions, train_focus, train_ex = _build_training(
        training_agg, training_exercises_df
    )
    today = _build_today(records_df, activity_agg)
    ecg_data = _build_ecg(ecgs)

    # Body composition: accept a pre-built dict, otherwise start from empty.
    comp: dict = {}
    if isinstance(composizione, dict):
        comp = dict(composizione)
    comp.setdefault("D", [])
    comp.setdefault("W", [])
    comp.setdefault("M", [])
    comp.setdefault("obiettivi", profile.get("composizione_obiettivi", {}))

    # Everything below is pre-computed here rather than in the browser, so the
    # dashboard only has to read values out of data.js.
    sleep_struct = all_sleep_aggregations(activity_agg)

    # Fill missing daily sleep dates. main.py already does this, but repeat it
    # so export_data_js() is also correct when called on its own.
    all_dates = _aa.all_daily_dates(activity_agg)
    _sa.fill_missing_sleep_days(sleep_struct, all_dates, default_total=8.0)

    sleep_by_date = _pivot_sleep_to_records(sleep_struct)
    sleep_averages = sleep_struct["averages"]
    sleep_last7 = sleep_struct["last_7_avg"]

    workouts_by_type = _workouts_by_type_js(activity_agg)

    def _remap_metric_keys(per_period: dict) -> dict:
        """Rename the Python metric keys inside {D,W,M} dicts to their JS aliases."""
        out: dict = {}
        for period_js, bucket in per_period.items():
            if not isinstance(bucket, dict):
                out[period_js] = bucket
                continue
            out[period_js] = {
                _METRIC_JS_KEY.get(k, k): v for k, v in bucket.items()
            }
        return out

    gait_avg = _remap_metric_keys(_aa.gait_averages(activity_agg))
    heart_avg = _remap_metric_keys(_aa.heart_averages(activity_agg))
    hr_rng = _aa.hr_range(activity_agg)

    # Daily caloric balance joins basal+active with ingested kcal
    nutr_daily_df = nutrition_agg.get("calorie", {}).get("daily", pd.DataFrame())
    cal_balance_df = _aa.daily_caloric_balance(activity_agg, nutr_daily_df)
    daily_caloric_balance = _df_to_records(cal_balance_df)

    last_7_summary = _aa.last_7_days_summary(activity_agg, sleep_struct["by_date"]["D"])

    # Nutrition period stats and diary grouping
    nutrition_stats = _na.calorie_period_stats(nutrition_agg.get("calorie", {}))
    diary_by_meal = _na.diary_by_meal(nutrition_foods_df)

    # Expose macro goals expressed in grams so the UI doesn't recompute kcal/g
    profile_goals = profile["goals"]
    profile_goals = dict(profile_goals)
    nutr_goals = dict(profile_goals.get("nutrizione", {}))
    nutr_goals.update(_na.macro_goals_g(nutr_goals))
    profile_goals["nutrizione"] = nutr_goals

    # Training aggregates
    training_totals = _ta.session_period_totals(training_agg)
    training_focus_totals = _ta.focus_totals(training_exercises_df)
    training_sessions_by_focus = _ta.sessions_by_focus(training_exercises_df)
    training_exercise_aggregates = _ta.exercise_aggregate_per_session(training_exercises_df)
    last_training_session = _ta.last_session_summary(training_exercises_df, training_agg)

    composition_deltas = _cp.composition_overall_deltas(comp)
    latest_composition = _cp.latest_composition(comp)

    # Apple Watch data for each Present strength session, kept as a flat row
    # array so the dashboard can emit it as a CSV inside the download zip
    # instead of embedding it in one of the JSON files.
    strength_workouts: list = []
    if training_sessions_df is not None and not training_sessions_df.empty:
        try:
            from . import workout_matching
            matched = workout_matching.match_strength_workouts(
                training_sessions_df, workouts_df, records_df=records_df,
                exercises_df=training_exercises_df,
            )
            if not matched.empty:
                strength_workouts = matched.where(matched.notna(), None).to_dict("records")
                print(f"      [data.js] {len(strength_workouts)} strength workouts matched")
            else:
                print("      [data.js] warning: no workout matched, CSV will be empty")
        except Exception as exc:  # report the failure instead of silently skipping
            import traceback
            print(f"      [data.js] warning: workout matching failed: {exc}")
            traceback.print_exc()
    else:
        print("      [data.js] warning: no training session, CSV will be empty")

    # Derived scores and cross-correlations.
    user = profile["user"]
    if precomputed_scores is not None:
        all_scores = precomputed_scores
    else:
        all_scores = compute_all_scores(
            activity_agg=activity_agg,
            nutrition_agg=nutrition_agg,
            comp_agg=comp,
            exercises_df=training_exercises_df,
            training_agg=training_agg,
            sleep_by_date_daily=sleep_struct["by_date"]["D"],
            user_age=user.get("eta", 26),
            user_height_cm=user.get("altezza", 186),
            user_sex=user.get("sesso", "M"),
            sleep_goal_hours=float(profile_goals.get("sonno", {}).get("ore", 8)),
        )

    app_data = {
        "user": profile["user"],
        "metrics": metrics,
        "sleep": sleep,
        "sleep_by_date": sleep_by_date,
        "sleep_averages": sleep_averages,
        "sleep_last_7_avg": sleep_last7,
        "workouts": workouts,
        "workouts_by_type": workouts_by_type,
        "nutr_cal": nutr_cal,
        "nutr_macros": nutr_macros,
        "nutr_diario": nutr_diario,
        "nutr_diario_by_meal": diary_by_meal,
        "nutrition_stats": nutrition_stats,
        "training_sessions": train_sessions,
        "training_focus": train_focus,
        "training_ex": train_ex,
        "training_totals": training_totals,
        "training_focus_totals": training_focus_totals,
        "training_sessions_by_focus": training_sessions_by_focus,
        "training_exercise_aggregates": training_exercise_aggregates,
        "last_training_session": last_training_session,
        "today": today,
        "composizione": comp,
        "composizione_deltas": composition_deltas,
        "composizione_latest": latest_composition,
        "gait_averages": gait_avg,
        "heart_averages": heart_avg,
        "hr_range": hr_rng,
        "daily_caloric_balance": daily_caloric_balance,
        "all_daily_dates": all_dates,
        "last_7_days_summary": last_7_summary,
        "goals": profile_goals,
        "ecg": ecg_data,
        "scores": all_scores.get("scores", {}),
        "training_computed": all_scores.get("training_computed", {}),
        "correlations": all_scores.get("correlations", {}),
        "strength_workouts": strength_workouts,
        "monitor_start": profile.get("inizio_monitoraggio", ""),
    }

    app_data = _clean_floats(app_data)

    # Write as JS variable assignment
    json_str = json.dumps(app_data, ensure_ascii=False, default=_json_default)
    js_content = f"window.APP_DATA = {json_str};\n"

    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(js_content, encoding="utf-8")


def _json_default(obj):
    """JSON serializer for types not serializable by default."""
    if isinstance(obj, (date, datetime)):
        return obj.isoformat()
    if isinstance(obj, pd.Timestamp):
        return obj.strftime("%Y-%m-%d")
    if hasattr(obj, "item"):  # numpy int/float
        return obj.item()
    raise TypeError(f"Object of type {type(obj)} is not JSON serializable")
