"""Parse nutrition JSON files from INPUT_NUTRITION/.

File naming convention: YYYYMM-wN.json
  e.g. 202604-w1.json  →  April 2026, week 1

Each JSON is a list of daily records with structure:
  giorno           : "Lunedì 6 apr" | "Martedì 7 apr" | "Ieri" | "Oggi"
  resoconto_calorie: { obiettivo_kcal, alimenti_kcal, rimanenti_kcal }
  diario_alimentare: { prima_colazione, pranzo, cena, snack }
                     each meal: { totale_kcal, alimenti: [{nome, porzione, kcal}] }
  macronutrienti   : { carboidrati, grassi, proteine }
                     each macro: { grammi, percentuale_raggiunta, percentuale_obiettivo }
"""

from __future__ import annotations

import json
import re
from datetime import date, timedelta
from pathlib import Path

import pandas as pd

# Italian → month number
_IT_MONTH = {
    "gen": 1, "feb": 2, "mar": 3, "apr": 4, "mag": 5, "giu": 6,
    "lug": 7, "ago": 8, "set": 9, "ott": 10, "nov": 11, "dic": 12,
}

_MEALS = ["prima_colazione", "pranzo", "cena", "snack"]
_MEALS_LABEL = {
    "prima_colazione": "Colazione",
    "pranzo": "Pranzo",
    "cena": "Cena",
    "snack": "Snack",
}


def _filename_year_month(stem: str) -> tuple[int, int]:
    """Extract (year, month) from stem like '202604-w1'."""
    m = re.match(r"(\d{4})(\d{2})", stem)
    if not m:
        raise ValueError(f"Unrecognised file name: {stem!r}. Expected YYYYMM-wN.")
    return int(m.group(1)), int(m.group(2))


def _parse_day_string(giorno: str, year: int, month: int) -> date | None:
    """
    Parse 'Lunedì 6 apr' → date(year, 4, 6).
    Returns None for relative strings like 'Ieri'/'Oggi' (resolved later).
    """
    # Look for a number followed by optional month abbreviation
    m = re.search(r"\b(\d{1,2})\s+([a-z]{3})\b", giorno.lower())
    if m:
        day = int(m.group(1))
        mon_str = m.group(2)
        mon = _IT_MONTH.get(mon_str, month)
        try:
            return date(year, mon, day)
        except ValueError:
            return None
    return None


def _resolve_dates(entries: list[dict], year: int, month: int) -> list[date]:
    """
    Resolve dates for each entry, handling 'Ieri'/'Oggi' by inferring from context.
    Strategy: find the last explicit date; relative names continue the sequence.
    """
    raw_dates: list[date | None] = [
        _parse_day_string(e["giorno"], year, month) for e in entries
    ]

    # Forward-fill: for any None, use last_known_date + 1 per slot
    resolved: list[date] = []
    last_known: date | None = None
    last_known_idx: int = -1

    # First pass: find all explicit dates
    for i, d in enumerate(raw_dates):
        if d is not None:
            last_known = d
            last_known_idx = i

    # Second pass: fill relative dates by extrapolating forward from last known
    if last_known is None:
        # No explicit date found; use month start as anchor
        last_known = date(year, month, 1)
        last_known_idx = -1

    # Fill backward from the first known date
    first_known_idx = next((i for i, d in enumerate(raw_dates) if d is not None), None)
    if first_known_idx is not None:
        first_known_date = raw_dates[first_known_idx]
        for i in range(first_known_idx - 1, -1, -1):
            raw_dates[i] = first_known_date - timedelta(days=(first_known_idx - i))

    # Fill forward from last known date
    if last_known_idx >= 0:
        for i in range(last_known_idx + 1, len(raw_dates)):
            if raw_dates[i] is None:
                prev = resolved[i - 1] if i < len(resolved) else (raw_dates[i - 1] or last_known)
                raw_dates[i] = prev + timedelta(days=1)

    # Final resolution pass
    prev: date = date(year, month, 1)
    for d in raw_dates:
        if d is not None:
            resolved.append(d)
            prev = d
        else:
            prev = prev + timedelta(days=1)
            resolved.append(prev)

    return resolved


def parse_nutrition_dir(
    nutrition_dir: str | Path,
    start_date: date | None = None,
    end_date: date | None = None,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """
    Parse all JSON files in *nutrition_dir*.

    Returns
    -------
    daily_df : one row per day with calorie + macro summary
    foods_df : one row per food item with date + meal context
    """
    nutrition_dir = Path(nutrition_dir)
    daily_rows: list[dict] = []
    food_rows: list[dict] = []

    for json_file in sorted(nutrition_dir.glob("*.json")):
        try:
            year, month = _filename_year_month(json_file.stem)
        except ValueError:
            continue  # skip unrecognised files

        with open(json_file, encoding="utf-8") as fh:
            try:
                entries: list[dict] = json.load(fh)
            except json.JSONDecodeError:
                continue

        if not entries:
            continue

        dates = _resolve_dates(entries, year, month)

        for entry, entry_date in zip(entries, dates):
            # Date filtering
            if start_date and entry_date < start_date:
                continue
            if end_date and entry_date > end_date:
                continue

            rc = entry.get("resoconto_calorie", {})
            macro = entry.get("macronutrienti", {})
            carbs = macro.get("carboidrati", {})
            fats = macro.get("grassi", {})
            proteins = macro.get("proteine", {})

            daily_rows.append(
                {
                    "date": entry_date,
                    "file": json_file.name,
                    "obiettivo_kcal": rc.get("obiettivo_kcal", 0),
                    "alimenti_kcal": rc.get("alimenti_kcal", 0),
                    "rimanenti_kcal": rc.get("rimanenti_kcal", 0),
                    # meals breakdown
                    "colazione_kcal": _meal_kcal(entry, "prima_colazione"),
                    "pranzo_kcal": _meal_kcal(entry, "pranzo"),
                    "cena_kcal": _meal_kcal(entry, "cena"),
                    "snack_kcal": _meal_kcal(entry, "snack"),
                    # macros
                    "carb_g": carbs.get("grammi", 0),
                    "carb_pct": carbs.get("percentuale_raggiunta", 0),
                    "carb_obiettivo_pct": carbs.get("percentuale_obiettivo", 0),
                    "fat_g": fats.get("grammi", 0),
                    "fat_pct": fats.get("percentuale_raggiunta", 0),
                    "fat_obiettivo_pct": fats.get("percentuale_obiettivo", 0),
                    "protein_g": proteins.get("grammi", 0),
                    "protein_pct": proteins.get("percentuale_raggiunta", 0),
                    "protein_obiettivo_pct": proteins.get("percentuale_obiettivo", 0),
                }
            )

            # Per-food rows
            da = entry.get("diario_alimentare", {})
            for meal_key in _MEALS:
                meal = da.get(meal_key, {})
                for food in meal.get("alimenti", []):
                    food_rows.append(
                        {
                            "date": entry_date,
                            "meal": _MEALS_LABEL.get(meal_key, meal_key),
                            "nome": food.get("nome", ""),
                            "porzione": food.get("porzione", ""),
                            "kcal": food.get("kcal", 0),
                        }
                    )

    daily_df = pd.DataFrame(daily_rows)
    if not daily_df.empty:
        daily_df["date"] = pd.to_datetime(daily_df["date"])
        daily_df = daily_df.sort_values("date").reset_index(drop=True)

    foods_df = pd.DataFrame(food_rows)
    if not foods_df.empty:
        foods_df["date"] = pd.to_datetime(foods_df["date"])
        foods_df = foods_df.sort_values("date").reset_index(drop=True)

    return daily_df, foods_df


def _meal_kcal(entry: dict, meal_key: str) -> int:
    return entry.get("diario_alimentare", {}).get(meal_key, {}).get("totale_kcal", 0)
