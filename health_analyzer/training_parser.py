"""Parse training session data from INPUT_TRAINING/Training_Sessions.xlsx.

File format (sheets: Present, Past)
-----------------------------------
Columns: Data | Scheda | Focus | Esercizio / Circuito | Serie e Ripetizioni |
         Carico (Peso) | Recupero | Tempo Totale | Note

Both sheets share the same column layout but differ in how the *Serie e
Ripetizioni* column is written:
- "Present" uses mostly ``NxM`` (e.g. ``3x15``) plus a few backslash pyramids
  (``15\\12\\10``) and bare counts (``3``).
- "Past" adds dash pyramids (``15-15-20``, ``10-8-6-5-4-3``), longer backslash
  pyramids, time holds (``3x45"``) and tempo notations (``4x2 + 3T``).

Both sheets are parsed and merged. ``_parse_sets_reps`` understands all of the
above; pyramids collapse to ``(n_segments, mean_reps)`` which preserves the
total volume (volume = weight × sets × reps is commutative).

Structure:
- A row with a *Data* value marks the start of a new session.
  That same row also contains the first Focus/Exercise of the session.
- Subsequent rows (Data=None) belong to the same session.
- Rows whose *Focus* starts with "Recupero" are intra-session rest separators.
- Rows without an *Esercizio / Circuito* value are skipped.
- Exercises with "Saltato" (case-insensitive) in *Note* or *Carico* are flagged.
- Tempo-based exercises whose *Serie e Ripetizioni* contains ``3T`` or a bare
  ``T`` (e.g. ``4x2 + 3T``, ``2S 3T 4/5R``) are excluded for now.
"""

from __future__ import annotations

import re
from datetime import date, datetime
from pathlib import Path

import pandas as pd


# --- Helpers ----------------------------------------------------------------

def _parse_total_time_min(s: object) -> float | None:
    """Parse strings like '50min', '1h10min', '70min' → minutes (float)."""
    if s is None or (isinstance(s, float) and pd.isna(s)):
        return None
    text = str(s).strip().lower()
    # e.g. "1h10min"
    m = re.match(r"^(\d+)h\s*(\d+)\s*min$", text)
    if m:
        return float(m.group(1)) * 60 + float(m.group(2))
    # e.g. "50min"
    m = re.match(r"^(\d+)\s*min$", text)
    if m:
        return float(m.group(1))
    # bare number → interpret as minutes
    m = re.match(r"^(\d+)$", text)
    if m:
        return float(m.group(1))
    return None


def _is_tempo_exercise(s: object) -> bool:
    """True when the set/rep notation is a tempo exercise (contains 3T or a
    standalone T) — these are excluded from the analysis for now."""
    if s is None or (isinstance(s, float) and pd.isna(s)):
        return False
    return bool(re.search(r"\b3?T\b", str(s)))


def _parse_sets_reps(s: object) -> tuple[int | None, int | None]:
    """Parse a *Serie e Ripetizioni* cell into ``(sets, reps)``.

    Handles every format present in both sheets::

        "3x15"            → (3, 15)        sets × reps
        "4 x 12"          → (4, 12)
        "3x45\""          → (3, None)      time hold (reps is a duration)
        "15\\12\\10"      → (3, 12)        backslash pyramid → (count, mean)
        "10-8-6-5-4-3"    → (6, 6)         dash pyramid     → (count, mean)
        "3"               → (3, None)      bare set count
        "1xmax" / "-"     → (None, None)   no parseable reps

    Pyramids collapse to ``(n_segments, mean_reps)`` so the derived
    ``volume = weight × sets × reps`` matches the true per-set total.
    """
    if s is None or (isinstance(s, float) and pd.isna(s)):
        return None, None
    text = str(s).strip()
    if not text or text == "-":
        return None, None

    # "NxM" (optionally with trailing seconds/minutes marker, e.g. 3x45")
    m = re.match(r"^(\d+)\s*[xX]\s*(\d+)", text)
    if m:
        sets = int(m.group(1))
        rest = text[m.end():].lstrip()
        # A quote right after the reps number means a time hold, not reps.
        if rest[:1] in ('"', "'"):
            return sets, None
        return sets, int(m.group(2))

    # Pyramid notations separated by "\" or "-": 15\12\10, 10-8-6, 15-15-20…
    segments = [p.strip() for p in re.split(r"[\\\-]", text)]
    nums = [int(p) for p in segments if re.fullmatch(r"\d+", p)]
    if len(nums) >= 2:
        return len(nums), int(round(sum(nums) / len(nums)))

    # Bare count, e.g. "3"
    if re.fullmatch(r"\d+", text):
        return int(text), None

    return None, None


def parse_weight_kg(raw: object) -> float | None:
    """Extract the leading kilogram value from a raw weight string.

    Accepts formats like "14.5kg", "14,5 kg", "14.5kg (12+2 manubri)", "14",
    "-" (no weight), NaN.  Returns None when no numeric kg value is present.
    """
    if raw is None:
        return None
    if isinstance(raw, float) and pd.isna(raw):
        return None
    s = str(raw).strip()
    if not s or s == "-":
        return None
    # "14.5kg" / "14,5 kg" — explicit kg marker
    m = re.search(r"([\d]+(?:[.,]\d+)?)\s*kg", s, re.IGNORECASE)
    if m:
        return float(m.group(1).replace(",", "."))
    # Bare "14" or "14.5" — treat as kilograms
    m = re.match(r"^([\d]+(?:[.,]\d+)?)$", s)
    if m:
        return float(m.group(1).replace(",", "."))
    return None


def normalize_exercise_name(name: object) -> str:
    """Lower-case, strip accents-preserving, drop parentheticals & punctuation.

    Used to match the "same" exercise across sessions even when the user wrote
    a variant (e.g. "Panca piana (bilanciere)" vs "Panca piana").  Mirrors the
    ``normExName`` helper previously defined in the frontend.
    """
    if name is None:
        return ""
    s = str(name).lower().strip()
    s = re.sub(r"\s*\(.*?\)", "", s)          # strip parentheticals
    s = re.sub(r"[^a-z0-9àèéìòù ]", "", s)    # drop non-word chars
    s = re.sub(r"\s+", " ", s).strip()
    return s


def enrich_exercises(exercises_df: pd.DataFrame) -> pd.DataFrame:
    """Add derived columns the UI used to compute on the fly.

    New columns:
        weight_kg       float | None  — kilograms parsed from weight_raw
        volume          float         — weight_kg × sets × reps (0 when no weight)
        exercise_norm   str           — normalized exercise name for matching
    """
    if exercises_df is None or exercises_df.empty:
        return exercises_df
    df = exercises_df.copy()
    df["weight_kg"] = df["weight_raw"].apply(parse_weight_kg)
    sets = pd.to_numeric(df.get("sets"), errors="coerce").fillna(0)
    reps = pd.to_numeric(df.get("reps"), errors="coerce").fillna(0)
    weights = pd.to_numeric(df["weight_kg"], errors="coerce").fillna(0)
    df["volume"] = (weights * sets * reps).astype(float)
    df["exercise_norm"] = df["exercise"].apply(normalize_exercise_name)
    return df


# --- Public API -------------------------------------------------------------

_EXPECTED_COLS = [
    "Data", "Scheda", "Focus", "Esercizio / Circuito",
    "Serie e Ripetizioni", "Carico (Peso)", "Recupero",
    "Tempo Totale", "Note",
]


def _extract_sessions(raw: pd.DataFrame, sheet: str) -> tuple[list[dict], list[dict]]:
    """Walk one sheet's rows and return (session_rows, exercise_rows).

    Encapsulates the row-state machine so both the "Present" and "Past" sheets
    can be parsed with identical logic.  Tempo exercises (3T / T) are dropped.
    Every emitted row is tagged with its source ``sheet`` so downstream code can
    tell Present from Past (e.g. the Apple-Watch matcher keyed on Present).
    """
    session_rows: list[dict] = []
    exercise_rows: list[dict] = []

    current_date: date | None = None
    current_scheda: int | None = None
    current_time_min: float | None = None
    current_focus: str | None = None
    pending_exercises: list[dict] = []
    session_started = False
    skip_session = False  # True when Data="-" (planned but not yet executed)

    def _flush() -> None:
        nonlocal pending_exercises
        if not session_started or current_date is None:
            return
        n_ex = len(pending_exercises)
        n_skip = sum(1 for e in pending_exercises if e["skipped"])
        session_rows.append(
            {
                "date": current_date,
                "scheda": current_scheda,
                "sheet": sheet,
                "total_time_min": current_time_min,
                "n_exercises": n_ex,
                "n_skipped": n_skip,
            }
        )
        exercise_rows.extend(pending_exercises)
        pending_exercises = []

    for _, row in raw.iterrows():
        raw_date = row.get("Data")
        has_date = pd.notna(raw_date) and isinstance(
            raw_date, (datetime, pd.Timestamp)
        )
        # "-" in the Data column = planned session, not yet executed → skip
        is_planned = (
            pd.notna(raw_date)
            and isinstance(raw_date, str)
            and raw_date.strip() == "-"
        )

        if has_date:
            _flush()
            skip_session = False
            current_date = (
                raw_date.date() if hasattr(raw_date, "date") else raw_date
            )
            scheda_raw = row.get("Scheda")
            current_scheda = (
                int(scheda_raw) if pd.notna(scheda_raw) else None
            )
            current_time_min = _parse_total_time_min(
                row.get("Tempo Totale") if pd.notna(row.get("Tempo Totale", None)) else None
            )
            session_started = True
        elif is_planned:
            _flush()
            skip_session = True
            session_started = False
            continue

        # Update focus (ignore "Recupero NNN"" separator rows)
        focus_raw = row.get("Focus")
        if pd.notna(focus_raw):
            fv = str(focus_raw).strip()
            if not re.match(r"^recupero", fv, re.IGNORECASE):
                current_focus = fv

        if not session_started or skip_session:
            continue

        # Skip rows without an exercise name
        exercise_raw = row.get("Esercizio / Circuito")
        if pd.isna(exercise_raw) or not str(exercise_raw).strip():
            continue

        sets_reps_raw = row.get("Serie e Ripetizioni")
        # Exclude tempo exercises (3T / T) for now
        if _is_tempo_exercise(sets_reps_raw):
            continue

        exercise = str(exercise_raw).strip()
        note = str(row.get("Note", "")).strip() if pd.notna(row.get("Note")) else ""
        weight_raw = (
            str(row.get("Carico (Peso)", "")).strip()
            if pd.notna(row.get("Carico (Peso)"))
            else ""
        )
        rest_raw = (
            str(row.get("Recupero", "")).strip()
            if pd.notna(row.get("Recupero"))
            else ""
        )
        skipped = "saltato" in note.lower() or "saltato" in weight_raw.lower()
        sets, reps = _parse_sets_reps(sets_reps_raw)
        sets_reps_str = (
            str(sets_reps_raw).strip()
            if sets_reps_raw is not None and not (isinstance(sets_reps_raw, float) and pd.isna(sets_reps_raw))
            else ""
        )

        pending_exercises.append(
            {
                "date": current_date,
                "scheda": current_scheda,
                "sheet": sheet,
                "focus": current_focus,
                "exercise": exercise,
                "sets": sets,
                "reps": reps,
                "sets_reps_raw": sets_reps_str,
                "weight_raw": weight_raw,
                "rest_raw": rest_raw,
                "skipped": skipped,
                "notes": note,
            }
        )

    _flush()  # last session
    return session_rows, exercise_rows


def parse_training_xlsx(
    filepath: str | Path,
    start_date: date | None = None,
    end_date: date | None = None,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """
    Parse Training_Sessions.xlsx (sheets "Present" and "Past").

    Both sheets are read and merged; their differing *Serie e Ripetizioni*
    formats are handled by ``_parse_sets_reps``, and tempo exercises (3T / T)
    are excluded.

    Parameters
    ----------
    filepath   : path to the Excel file
    start_date : optional lower bound filter (inclusive)
    end_date   : optional upper bound filter (inclusive)

    Returns
    -------
    sessions_df  : one row per session
        columns: date, scheda, total_time_min, n_exercises, n_skipped
    exercises_df : one row per exercise
        columns: date, scheda, focus, exercise, sets, reps,
                 weight_raw, rest_raw, skipped, notes
    """
    filepath = Path(filepath)
    if not filepath.exists():
        return pd.DataFrame(), pd.DataFrame()

    xls = pd.ExcelFile(filepath)
    # Parse every known sheet that exists; default to the first sheet if neither
    # of the expected names is present.
    sheet_names = [s for s in ("Present", "Past") if s in xls.sheet_names]
    if not sheet_names:
        sheet_names = xls.sheet_names[:1]

    session_rows: list[dict] = []
    exercise_rows: list[dict] = []
    for sheet in sheet_names:
        raw = pd.read_excel(xls, sheet_name=sheet, header=0)
        raw = raw[[c for c in _EXPECTED_COLS if c in raw.columns]].copy()
        sr, er = _extract_sessions(raw, sheet)
        session_rows.extend(sr)
        exercise_rows.extend(er)

    # Build DataFrames and apply date filters
    sessions_df = pd.DataFrame(session_rows)
    if not sessions_df.empty:
        sessions_df["date"] = pd.to_datetime(sessions_df["date"])
        sessions_df = sessions_df.sort_values("date").reset_index(drop=True)
        if start_date:
            sessions_df = sessions_df[
                sessions_df["date"].dt.date >= start_date
            ]
        if end_date:
            sessions_df = sessions_df[
                sessions_df["date"].dt.date <= end_date
            ]

    exercises_df = pd.DataFrame(exercise_rows)
    if not exercises_df.empty:
        exercises_df["date"] = pd.to_datetime(exercises_df["date"])
        exercises_df = exercises_df.sort_values("date").reset_index(drop=True)
        if start_date:
            exercises_df = exercises_df[
                exercises_df["date"].dt.date >= start_date
            ]
        if end_date:
            exercises_df = exercises_df[
                exercises_df["date"].dt.date <= end_date
            ]
        exercises_df = enrich_exercises(exercises_df)

    return sessions_df, exercises_df
