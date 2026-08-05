"""Parse Apple Health export XML and ECG CSV files using streaming (iterparse)."""

import xml.etree.ElementTree as ET
from datetime import datetime, date
from pathlib import Path
import pandas as pd

DATE_FMT = "%Y-%m-%d %H:%M:%S %z"

# Map HKIdentifier → short name used throughout the app
RECORD_TYPE_MAP = {
    "HKQuantityTypeIdentifierHeartRate": "heart_rate",
    "HKQuantityTypeIdentifierRestingHeartRate": "resting_heart_rate",
    "HKQuantityTypeIdentifierHeartRateVariabilitySDNN": "hrv",
    "HKQuantityTypeIdentifierHeartRateRecoveryOneMinute": "hr_recovery",
    "HKQuantityTypeIdentifierWalkingHeartRateAverage": "walking_hr",
    "HKCategoryTypeIdentifierHighHeartRateEvent": "high_hr_event",
    "HKQuantityTypeIdentifierStepCount": "steps",
    "HKQuantityTypeIdentifierDistanceWalkingRunning": "distance",
    "HKQuantityTypeIdentifierActiveEnergyBurned": "active_calories",
    "HKQuantityTypeIdentifierBasalEnergyBurned": "basal_calories",
    "HKQuantityTypeIdentifierAppleExerciseTime": "exercise_time",
    "HKQuantityTypeIdentifierFlightsClimbed": "flights_climbed",
    "HKQuantityTypeIdentifierAppleStandTime": "stand_time",
    "HKCategoryTypeIdentifierAppleStandHour": "stand_hours",
    "HKCategoryTypeIdentifierSleepAnalysis": "sleep",
    "HKQuantityTypeIdentifierAppleSleepingWristTemperature": "wrist_temp",
    "HKQuantityTypeIdentifierBodyMass": "weight",
    "HKQuantityTypeIdentifierHeight": "height",
    "HKQuantityTypeIdentifierVO2Max": "vo2max",
    "HKQuantityTypeIdentifierOxygenSaturation": "spo2",
    "HKQuantityTypeIdentifierRespiratoryRate": "respiratory_rate",
    "HKQuantityTypeIdentifierWalkingSpeed": "walking_speed",
    "HKQuantityTypeIdentifierWalkingStepLength": "step_length",
    "HKQuantityTypeIdentifierWalkingAsymmetryPercentage": "walking_asymmetry",
    "HKQuantityTypeIdentifierWalkingDoubleSupportPercentage": "double_support",
    "HKQuantityTypeIdentifierAppleWalkingSteadiness": "walking_steadiness",
    "HKQuantityTypeIdentifierEnvironmentalAudioExposure": "env_audio",
    "HKQuantityTypeIdentifierHeadphoneAudioExposure": "headphone_audio",
    "HKQuantityTypeIdentifierTimeInDaylight": "daylight_time",
    "HKQuantityTypeIdentifierStairAscentSpeed": "stair_ascent",
    "HKQuantityTypeIdentifierStairDescentSpeed": "stair_descent",
    "HKQuantityTypeIdentifierPhysicalEffort": "physical_effort",
    "HKQuantityTypeIdentifierSixMinuteWalkTestDistance": "six_min_walk",
    "HKDataTypeSleepDurationGoal": "sleep_goal",
}

SLEEP_PHASE_MAP = {
    "HKCategoryValueSleepAnalysisAsleepCore": "core",
    "HKCategoryValueSleepAnalysisAsleepREM": "rem",
    "HKCategoryValueSleepAnalysisAsleepDeep": "deep",
    "HKCategoryValueSleepAnalysisAsleepUnspecified": "unspecified",
    "HKCategoryValueSleepAnalysisInBed": "in_bed",
    "HKCategoryValueSleepAnalysisAwake": "awake",
}


def _parse_date(date_str: str | None) -> datetime | None:
    if not date_str:
        return None
    try:
        return datetime.strptime(date_str, DATE_FMT)
    except ValueError:
        return None


def parse_health_xml(
    filepath: str | Path,
    start_date: date | None = None,
    end_date: date | None = None,
) -> dict[str, pd.DataFrame]:
    """
    Parse Apple Health export XML using streaming iterparse.

    Parameters
    ----------
    filepath    : path to the Apple Health export.xml
    start_date  : optional lower bound (inclusive)
    end_date    : optional upper bound (inclusive)

    Returns
    -------
    dict with keys 'records', 'workouts', 'activity_summaries', 'me'
    """
    filepath = str(filepath)

    records_list: list[dict] = []
    workouts_list: list[dict] = []
    activity_list: list[dict] = []
    me_info: dict = {}
    root_elem = None

    for event, elem in ET.iterparse(filepath, events=("start", "end")):
        if event == "start" and elem.tag == "HealthData":
            root_elem = elem
            continue

        if event != "end":
            continue

        tag = elem.tag

        if tag == "Me":
            me_info = dict(elem.attrib)
            if root_elem is not None:
                root_elem.clear()
            continue

        if tag == "Record":
            start_dt = _parse_date(elem.get("startDate"))
            end_dt = _parse_date(elem.get("endDate"))
            if start_dt is None:
                if root_elem is not None:
                    root_elem.clear()
                continue

            rec_date = start_dt.date()
            if start_date and rec_date < start_date:
                if root_elem is not None:
                    root_elem.clear()
                continue
            if end_date and rec_date > end_date:
                if root_elem is not None:
                    root_elem.clear()
                continue

            rec_type = elem.get("type", "")
            records_list.append(
                {
                    "type": rec_type,
                    "short_type": RECORD_TYPE_MAP.get(rec_type, rec_type),
                    "value": elem.get("value"),
                    "unit": elem.get("unit"),
                    "source": elem.get("sourceName"),
                    "start": start_dt,
                    "end": end_dt,
                    "date": rec_date,
                }
            )
            if root_elem is not None:
                root_elem.clear()
            continue

        if tag == "Workout":
            start_dt = _parse_date(elem.get("startDate"))
            end_dt = _parse_date(elem.get("endDate"))
            if start_dt is None:
                if root_elem is not None:
                    root_elem.clear()
                continue

            w_date = start_dt.date()
            if start_date and w_date < start_date:
                if root_elem is not None:
                    root_elem.clear()
                continue
            if end_date and w_date > end_date:
                if root_elem is not None:
                    root_elem.clear()
                continue

            activity_type = elem.get("workoutActivityType", "").replace(
                "HKWorkoutActivityType", ""
            )
            try:
                duration_min = float(elem.get("duration") or 0)
            except ValueError:
                duration_min = 0.0

            # Distance and calories: prefer WorkoutStatistics children (newer format)
            distance = 0.0
            calories = 0.0
            for stat in elem.findall("WorkoutStatistics"):
                stat_type = stat.get("type", "")
                if stat_type == "HKQuantityTypeIdentifierDistanceWalkingRunning":
                    try:
                        val = float(stat.get("sum") or 0)
                        unit = stat.get("unit", "km").lower()
                        distance = val if unit == "km" else val * 1.60934
                    except ValueError:
                        pass
                elif stat_type == "HKQuantityTypeIdentifierActiveEnergyBurned":
                    try:
                        calories = float(stat.get("sum") or 0)
                    except ValueError:
                        pass

            # Fallback to legacy root attributes
            if distance == 0.0:
                try:
                    d = float(elem.get("totalDistance") or 0)
                    unit = elem.get("totalDistanceUnit", "km").lower()
                    distance = d if unit in ("km", "") else d * 1.60934
                except ValueError:
                    pass
            if calories == 0.0:
                try:
                    calories = float(elem.get("totalEnergyBurned") or 0)
                except ValueError:
                    pass

            workouts_list.append(
                {
                    "activity_type": activity_type,
                    "duration_min": duration_min,
                    "distance_km": distance,
                    "calories_kcal": calories,
                    "source": elem.get("sourceName"),
                    "start": start_dt,
                    "end": end_dt,
                    "date": w_date,
                }
            )
            if root_elem is not None:
                root_elem.clear()
            continue

        if tag == "ActivitySummary":
            date_str = elem.get("dateComponents", "")
            try:
                a_date = datetime.strptime(date_str, "%Y-%m-%d").date()
            except ValueError:
                if root_elem is not None:
                    root_elem.clear()
                continue

            if start_date and a_date < start_date:
                if root_elem is not None:
                    root_elem.clear()
                continue
            if end_date and a_date > end_date:
                if root_elem is not None:
                    root_elem.clear()
                continue

            def _f(key: str) -> float:
                try:
                    return float(elem.get(key) or 0)
                except ValueError:
                    return 0.0

            activity_list.append(
                {
                    "date": a_date,
                    "active_calories": _f("activeEnergyBurned"),
                    "active_calories_goal": _f("activeEnergyBurnedGoal"),
                    "exercise_min": _f("appleExerciseTime"),
                    "exercise_min_goal": _f("appleExerciseTimeGoal"),
                    "stand_hours": _f("appleStandHours"),
                    "stand_hours_goal": _f("appleStandHoursGoal"),
                }
            )
            if root_elem is not None:
                root_elem.clear()

    # Build DataFrames
    records_df = pd.DataFrame(records_list)
    if not records_df.empty:
        records_df["value_num"] = pd.to_numeric(records_df["value"], errors="coerce")
        records_df["date"] = pd.to_datetime(records_df["date"])
        records_df["start"] = pd.to_datetime(records_df["start"], utc=True)
        records_df["end"] = pd.to_datetime(records_df["end"], utc=True)

    workouts_df = pd.DataFrame(workouts_list)
    if not workouts_df.empty:
        workouts_df["date"] = pd.to_datetime(workouts_df["date"])
        workouts_df["start"] = pd.to_datetime(workouts_df["start"], utc=True)
        workouts_df["end"] = pd.to_datetime(workouts_df["end"], utc=True)

    activity_df = pd.DataFrame(activity_list)
    if not activity_df.empty:
        activity_df["date"] = pd.to_datetime(activity_df["date"])

    return {
        "records": records_df,
        "workouts": workouts_df,
        "activity_summaries": activity_df,
        "me": me_info,
    }


def parse_ecg_csvs(ecg_dir: str | Path) -> list[dict]:
    """
    Parse all ECG CSV files in *ecg_dir*.

    Each file has:
    - Header section: key,value metadata lines
    - Data section: single Italian-decimal float per line (µV samples)

    Returns a list of dicts with keys:
      filename, date, classification, symptoms, sample_rate_hz, device,
      software, samples (list[float])
    """
    ecg_dir = Path(ecg_dir)
    results = []

    for csv_file in sorted(ecg_dir.glob("*.csv")):
        meta: dict[str, str] = {}
        samples: list[float] = []

        with open(csv_file, encoding="utf-8") as fh:
            for raw_line in fh:
                line = raw_line.strip()
                if not line:
                    continue

                # Try to interpret as a numeric sample (Italian decimal)
                try:
                    samples.append(float(line.replace(",", ".")))
                    continue
                except ValueError:
                    pass

                # Parse as metadata key,value (split on first comma only)
                parts = line.split(",", 1)
                key = parts[0].strip()
                val = parts[1].strip().strip('"') if len(parts) > 1 else ""
                meta[key] = val

        # Extract sample rate as integer
        sr_raw = meta.get("Frequenza campione", "512 hertz")
        try:
            sample_rate_hz = int(sr_raw.split()[0])
        except (ValueError, IndexError):
            sample_rate_hz = 512

        # Parse registration date
        reg_date_str = meta.get("Data di registrazione", "")
        ecg_date = None
        if reg_date_str:
            try:
                ecg_date = datetime.strptime(reg_date_str[:19], "%Y-%m-%d %H:%M:%S")
            except ValueError:
                pass

        results.append(
            {
                "filename": csv_file.name,
                "date": ecg_date,
                "classification": meta.get("Classificazione", ""),
                "symptoms": meta.get("Sintomi", ""),
                "sample_rate_hz": sample_rate_hz,
                "device": meta.get("Dispositivo", ""),
                "software": meta.get("Versione software", ""),
                "samples": samples,
                "metadata": meta,
            }
        )

    return results
