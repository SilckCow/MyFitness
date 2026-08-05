"""Aggregate nutrition data at daily, weekly, and monthly granularity."""

from __future__ import annotations

from datetime import date
import pandas as pd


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


# --- Calorie summary --------------------------------------------------------

def get_calorie_summary(daily_df: pd.DataFrame, period: str = "daily") -> pd.DataFrame:
    """
    Returns: date, alimenti_kcal, obiettivo_kcal, rimanenti_kcal,
             colazione_kcal, pranzo_kcal, cena_kcal, snack_kcal
    For weekly/monthly, calorie values are summed; obiettivo is averaged.
    """
    if daily_df.empty:
        return pd.DataFrame()

    df = _add_period(daily_df, period)

    agg_dict: dict = {
        "alimenti_kcal": "sum",
        "obiettivo_kcal": "mean",
        "rimanenti_kcal": "sum",
        "colazione_kcal": "sum",
        "pranzo_kcal": "sum",
        "cena_kcal": "sum",
        "snack_kcal": "sum",
    }
    out = df.groupby("period").agg(agg_dict).reset_index()
    out.rename(columns={"period": "date"}, inplace=True)
    out["date"] = pd.to_datetime(out["date"])
    return out


# --- Macronutrients ---------------------------------------------------------

def get_macros(daily_df: pd.DataFrame, period: str = "daily") -> pd.DataFrame:
    """
    Returns: date, carb_g, fat_g, protein_g (summed per period),
             carb_obiettivo_pct, fat_obiettivo_pct, protein_obiettivo_pct (averaged).
    """
    if daily_df.empty:
        return pd.DataFrame()

    df = _add_period(daily_df, period)
    out = (
        df.groupby("period")
        .agg(
            carb_g=("carb_g", "sum"),
            fat_g=("fat_g", "sum"),
            protein_g=("protein_g", "sum"),
            carb_obiettivo_pct=("carb_obiettivo_pct", "mean"),
            fat_obiettivo_pct=("fat_obiettivo_pct", "mean"),
            protein_obiettivo_pct=("protein_obiettivo_pct", "mean"),
        )
        .reset_index()
    )
    out.rename(columns={"period": "date"}, inplace=True)
    out["date"] = pd.to_datetime(out["date"])

    # Add totals for percentage calculation
    kcal_total = out["carb_g"] * 4 + out["fat_g"] * 9 + out["protein_g"] * 4
    safe_total = kcal_total.where(kcal_total > 0)
    out["carb_pct_actual"] = (out["carb_g"] * 4 / safe_total * 100).round(1)
    out["fat_pct_actual"] = (out["fat_g"] * 9 / safe_total * 100).round(1)
    out["protein_pct_actual"] = (out["protein_g"] * 4 / safe_total * 100).round(1)

    return out


# --- Top foods --------------------------------------------------------------

def get_top_foods(
    foods_df: pd.DataFrame,
    top_n: int = 15,
    start_date: date | None = None,
    end_date: date | None = None,
) -> pd.DataFrame:
    """Return the most frequent foods in the period, ranked by occurrence."""
    if foods_df.empty:
        return pd.DataFrame()

    df = foods_df.copy()
    df["date"] = pd.to_datetime(df["date"])
    if start_date:
        df = df[df["date"].dt.date >= start_date]
    if end_date:
        df = df[df["date"].dt.date <= end_date]

    out = (
        df.groupby("nome")
        .agg(
            occorrenze=("nome", "count"),
            kcal_media=("kcal", "mean"),
            kcal_totale=("kcal", "sum"),
        )
        .sort_values("occorrenze", ascending=False)
        .head(top_n)
        .reset_index()
    )
    out["kcal_media"] = out["kcal_media"].round(1)
    return out


# --- Filter helpers ---------------------------------------------------------

def filter_nutrition(
    daily_df: pd.DataFrame,
    foods_df: pd.DataFrame,
    start_date: date | None = None,
    end_date: date | None = None,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Filter both daily_df and foods_df by date range."""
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

    return _filt(daily_df), _filt(foods_df)


# --- Summary for all periods (used by export) -------------------------------

def all_nutrition_aggregations(
    daily_df: pd.DataFrame,
) -> dict[str, dict[str, pd.DataFrame]]:
    return {
        "calorie": {p: get_calorie_summary(daily_df, p) for p in ("daily", "weekly", "monthly")},
        "macros": {p: get_macros(daily_df, p) for p in ("daily", "weekly", "monthly")},
    }


# --- Frontend-oriented post-aggregations ------------------------------------

def macro_goals_g(nutrition_goals: dict) -> dict[str, int]:
    """Convert macro % goals into grams at the daily kcal target.

    carb/protein → 4 kcal/g, fat → 9 kcal/g.
    """
    kcal = int(nutrition_goals.get("kcal", 0) or 0)
    return {
        "carb_goal_g":    round(kcal * (nutrition_goals.get("carb_pct", 0) or 0) / 100 / 4),
        "protein_goal_g": round(kcal * (nutrition_goals.get("protein_pct", 0) or 0) / 100 / 4),
        "fat_goal_g":     round(kcal * (nutrition_goals.get("fat_pct", 0) or 0) / 100 / 9),
    }


def calorie_period_stats(calorie_agg: dict) -> dict[str, dict]:
    """Build {D,W,M: {avg_kcal, days_over_goal, days_under_goal, count}}.

    Over/under is determined by the ``rimanenti_kcal`` column (<0 = over goal).
    """
    out: dict[str, dict] = {}
    for js, p in (("D", "daily"), ("W", "weekly"), ("M", "monthly")):
        df = calorie_agg.get(p, pd.DataFrame())
        if df is None or df.empty:
            out[js] = {"avg_kcal": 0.0, "days_over_goal": 0,
                       "days_under_goal": 0, "count": 0}
            continue
        rimanenti = pd.to_numeric(df.get("rimanenti_kcal"), errors="coerce")
        out[js] = {
            "avg_kcal": float(pd.to_numeric(df["alimenti_kcal"], errors="coerce").fillna(0).mean()),
            "days_over_goal":  int((rimanenti < 0).sum()) if rimanenti is not None else 0,
            "days_under_goal": int((rimanenti > 0).sum()) if rimanenti is not None else 0,
            "count": int(len(df)),
        }
    return out


def diary_by_meal(foods_df: pd.DataFrame) -> dict[str, dict[str, dict]]:
    """Group the food diary by date → meal → items + total kcal.

    Returns::

        { "YYYY-MM-DD": {
              "Colazione": {"total_kcal": 450, "items": [...]},
              ...
          }, ... }
    """
    if foods_df is None or foods_df.empty:
        return {}
    df = foods_df.copy()
    df["date"] = pd.to_datetime(df["date"]).dt.strftime("%Y-%m-%d")
    out: dict[str, dict[str, dict]] = {}
    for (date, meal), group in df.groupby(["date", "meal"]):
        items = group.drop(columns=[c for c in ("date",) if c in group.columns]).to_dict("records")
        bucket = out.setdefault(date, {})
        bucket[str(meal)] = {
            "total_kcal": float(pd.to_numeric(group.get("kcal"), errors="coerce").fillna(0).sum()),
            "items": items,
        }
    return out
