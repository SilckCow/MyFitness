"""Plotly chart factories for Apple Health metrics.

Chart titles, axis labels and legends are Italian on purpose: these figures are
written to output/charts/ for the same Italian-language audience as the React
dashboard. Only the code and its documentation are English.
"""

from __future__ import annotations

import numpy as np
import pandas as pd
import plotly.graph_objects as go
import plotly.express as px
from plotly.subplots import make_subplots

from .activity_analysis import METRIC_CONFIG

# Colour palette
COLORS = px.colors.qualitative.Plotly

SLEEP_COLORS = {
    "deep": "#1a237e",
    "rem": "#5c6bc0",
    "core": "#90caf9",
    "in_bed": "#b0bec5",
    "awake": "#ef9a9a",
    "unspecified": "#cfd8dc",
    "other": "#e0e0e0",
}

WORKOUT_COLORS = {
    "Running": "#ef5350",
    "Walking": "#42a5f5",
    "TraditionalStrengthTraining": "#66bb6a",
}

_PERIOD_LABEL = {
    "daily": "Giorno",
    "weekly": "Settimana",
    "monthly": "Mese",
}


def _base_layout(title: str, xaxis_title: str, yaxis_title: str) -> dict:
    return dict(
        title=dict(text=title, font=dict(size=16)),
        xaxis_title=xaxis_title,
        yaxis_title=yaxis_title,
        template="plotly_white",
        hovermode="x unified",
        legend=dict(orientation="h", y=-0.2),
        margin=dict(l=60, r=20, t=60, b=60),
    )


# --- Cardiology -------------------------------------------------------------

def plot_heart_rate(df: pd.DataFrame, period: str = "daily") -> go.Figure:
    """Line chart with avg/min/max band for heart rate."""
    fig = go.Figure()

    if df.empty:
        fig.update_layout(title="Nessun dato sulla frequenza cardiaca")
        return fig

    # Shaded band min–max
    fig.add_trace(
        go.Scatter(
            x=pd.concat([df["date"], df["date"][::-1]]),
            y=pd.concat([df["max"], df["min"][::-1]]),
            fill="toself",
            fillcolor="rgba(239,83,80,0.15)",
            line=dict(color="rgba(0,0,0,0)"),
            name="Min–Max",
            hoverinfo="skip",
        )
    )
    fig.add_trace(
        go.Scatter(
            x=df["date"],
            y=df["max"],
            line=dict(color="rgba(239,83,80,0.4)", width=1, dash="dot"),
            name="Max",
        )
    )
    fig.add_trace(
        go.Scatter(
            x=df["date"],
            y=df["min"],
            line=dict(color="rgba(239,83,80,0.4)", width=1, dash="dot"),
            name="Min",
        )
    )
    fig.add_trace(
        go.Scatter(
            x=df["date"],
            y=df["mean"],
            line=dict(color="#ef5350", width=2),
            name="Media",
        )
    )
    fig.update_layout(
        **_base_layout(
            "Frequenza Cardiaca",
            _PERIOD_LABEL[period],
            "bpm",
        )
    )
    return fig


def plot_simple_line(
    df: pd.DataFrame,
    short_type: str,
    period: str = "daily",
) -> go.Figure:
    """Generic line chart for single-value metrics."""
    cfg = METRIC_CONFIG.get(short_type, {})
    label = cfg.get("label", short_type)
    unit = cfg.get("unit", "")

    fig = go.Figure()
    if df.empty:
        fig.update_layout(title=f"Nessun dato – {label}")
        return fig

    fig.add_trace(
        go.Scatter(
            x=df["date"],
            y=df["value"],
            mode="lines+markers",
            marker=dict(size=4),
            line=dict(width=2, color=COLORS[0]),
            name=label,
            hovertemplate=f"%{{y:.1f}} {unit}<extra></extra>",
        )
    )
    fig.update_layout(**_base_layout(label, _PERIOD_LABEL[period], unit))
    return fig


# --- Activity ---------------------------------------------------------------

def plot_steps(df: pd.DataFrame, period: str = "daily") -> go.Figure:
    fig = go.Figure()
    if df.empty:
        fig.update_layout(title="Nessun dato – Passi")
        return fig

    # Moving average (7-day) only for daily
    fig.add_trace(
        go.Bar(
            x=df["date"],
            y=df["value"],
            marker_color="#42a5f5",
            name="Passi",
        )
    )
    if period == "daily" and len(df) >= 7:
        ma = df["value"].rolling(7, min_periods=1).mean()
        fig.add_trace(
            go.Scatter(
                x=df["date"],
                y=ma,
                line=dict(color="#0d47a1", width=2),
                name="Media mobile 7gg",
            )
        )
    fig.update_layout(**_base_layout("Passi", _PERIOD_LABEL[period], "passi"))
    return fig


def plot_calories(
    active_df: pd.DataFrame,
    basal_df: pd.DataFrame,
    period: str = "daily",
) -> go.Figure:
    fig = go.Figure()
    if not active_df.empty:
        fig.add_trace(
            go.Bar(
                x=active_df["date"],
                y=active_df["value"],
                name="Calorie Attive",
                marker_color="#ef5350",
            )
        )
    if not basal_df.empty:
        fig.add_trace(
            go.Bar(
                x=basal_df["date"],
                y=basal_df["value"],
                name="Calorie Basali",
                marker_color="#ffa726",
            )
        )
    fig.update_layout(
        barmode="stack",
        **_base_layout("Calorie", _PERIOD_LABEL[period], "kcal"),
    )
    return fig


# --- Sleep ------------------------------------------------------------------

def plot_sleep(df: pd.DataFrame, period: str = "daily") -> go.Figure:
    fig = go.Figure()
    if df.empty:
        fig.update_layout(title="Nessun dato – Sonno")
        return fig

    phase_order = ["deep", "rem", "core", "unspecified", "in_bed", "awake", "other"]
    for phase in phase_order:
        subset = df[df["phase"] == phase]
        if subset.empty:
            continue
        fig.add_trace(
            go.Bar(
                x=subset["date"],
                y=subset["duration_h"],
                name=phase.replace("_", " ").capitalize(),
                marker_color=SLEEP_COLORS.get(phase, "#e0e0e0"),
            )
        )
    fig.update_layout(
        barmode="stack",
        **_base_layout("Sonno", _PERIOD_LABEL[period], "ore"),
    )
    return fig


# --- Body -------------------------------------------------------------------

def plot_weight(df: pd.DataFrame, period: str = "daily") -> go.Figure:
    fig = go.Figure()
    if df.empty:
        fig.update_layout(title="Nessun dato – Peso")
        return fig

    fig.add_trace(
        go.Scatter(
            x=df["date"],
            y=df["value"],
            mode="markers+lines",
            marker=dict(size=6, color="#26a69a"),
            line=dict(color="#26a69a", width=1.5),
            name="Peso (kg)",
        )
    )
    # Trend line using numpy polyfit
    if len(df) >= 3:
        x_num = (df["date"] - df["date"].min()).dt.days.values
        coeffs = np.polyfit(x_num, df["value"].values, 1)
        trend = np.polyval(coeffs, x_num)
        fig.add_trace(
            go.Scatter(
                x=df["date"],
                y=trend,
                line=dict(color="#004d40", width=2, dash="dash"),
                name="Tendenza",
            )
        )
    fig.update_layout(**_base_layout("Peso", _PERIOD_LABEL[period], "kg"))
    return fig


# --- Workouts ---------------------------------------------------------------

def plot_workouts_duration(df: pd.DataFrame, period: str = "daily") -> go.Figure:
    fig = go.Figure()
    if df.empty:
        fig.update_layout(title="Nessun dato – Allenamenti")
        return fig

    for i, activity in enumerate(df["activity_type"].unique()):
        subset = df[df["activity_type"] == activity]
        fig.add_trace(
            go.Bar(
                x=subset["date"],
                y=subset["total_duration_min"],
                name=activity,
                marker_color=WORKOUT_COLORS.get(activity, COLORS[i % len(COLORS)]),
            )
        )
    fig.update_layout(
        barmode="stack",
        **_base_layout("Durata Allenamenti", _PERIOD_LABEL[period], "minuti"),
    )
    return fig


def plot_workouts_scatter(workouts_df: pd.DataFrame) -> go.Figure:
    """Scatter: duration vs distance, coloured by activity type."""
    fig = go.Figure()
    if workouts_df.empty:
        fig.update_layout(title="Nessun allenamento disponibile")
        return fig

    for i, activity in enumerate(workouts_df["activity_type"].unique()):
        subset = workouts_df[workouts_df["activity_type"] == activity]
        fig.add_trace(
            go.Scatter(
                x=subset["duration_min"],
                y=subset["distance_km"],
                mode="markers",
                marker=dict(
                    size=8,
                    color=WORKOUT_COLORS.get(activity, COLORS[i % len(COLORS)]),
                    opacity=0.7,
                ),
                text=subset["date"].dt.strftime("%Y-%m-%d"),
                hovertemplate="Data: %{text}<br>Durata: %{x:.0f} min<br>Distanza: %{y:.2f} km<extra></extra>",
                name=activity,
            )
        )
    fig.update_layout(
        **_base_layout("Allenamenti: Durata vs Distanza", "Durata (min)", "Distanza (km)")
    )
    return fig


# --- ECG --------------------------------------------------------------------

def plot_ecg(ecg: dict) -> go.Figure:
    """Plot ECG waveform (µV vs time in seconds)."""
    samples = ecg.get("samples", [])
    sr = ecg.get("sample_rate_hz", 512)
    classification = ecg.get("classification", "")
    ecg_date = ecg.get("date")

    date_str = ecg_date.strftime("%Y-%m-%d %H:%M") if ecg_date else ""
    title = f"ECG – {date_str}  |  {classification}"

    fig = go.Figure()
    if not samples:
        fig.update_layout(title="ECG: nessun campione disponibile")
        return fig

    t = [i / sr for i in range(len(samples))]
    fig.add_trace(
        go.Scatter(
            x=t,
            y=samples,
            mode="lines",
            line=dict(color="#d32f2f", width=1),
            name="ECG (µV)",
        )
    )
    fig.update_layout(
        title=dict(text=title, font=dict(size=14)),
        xaxis_title="Tempo (s)",
        yaxis_title="µV",
        template="plotly_white",
        hovermode="x",
        margin=dict(l=60, r=20, t=60, b=50),
    )
    return fig


# --- Summary overview -------------------------------------------------------

def plot_overview_cards(records_df: pd.DataFrame, workouts_df: pd.DataFrame) -> go.Figure:
    """Four-panel summary: steps, heart rate, sleep and weight.

    Not part of the default CLI output; call it directly for a single at-a-glance
    figure covering the four headline metrics.
    """
    from .activity_analysis import get_metric, get_sleep

    fig = make_subplots(
        rows=2,
        cols=2,
        subplot_titles=["Passi Giornalieri", "Freq. Cardiaca Media", "Sonno", "Peso"],
    )

    # Steps
    steps = get_metric(records_df, "steps", "daily")
    if not steps.empty:
        fig.add_trace(
            go.Bar(x=steps["date"], y=steps["value"], marker_color="#42a5f5", name="Passi", showlegend=False),
            row=1, col=1,
        )

    # Heart rate
    hr = get_metric(records_df, "heart_rate", "daily")
    if not hr.empty:
        fig.add_trace(
            go.Scatter(x=hr["date"], y=hr["mean"], line=dict(color="#ef5350", width=1.5), name="FC media", showlegend=False),
            row=1, col=2,
        )

    # Sleep total
    sleep = get_sleep(records_df, "daily")
    if not sleep.empty:
        asleep = sleep[sleep["phase"].isin(["deep", "rem", "core", "unspecified"])].groupby("date")["duration_h"].sum().reset_index()
        fig.add_trace(
            go.Bar(x=asleep["date"], y=asleep["duration_h"], marker_color="#5c6bc0", name="Ore sonno", showlegend=False),
            row=2, col=1,
        )

    # Weight
    weight = get_metric(records_df, "weight", "daily")
    if not weight.empty:
        fig.add_trace(
            go.Scatter(x=weight["date"], y=weight["value"], mode="markers", marker=dict(size=4, color="#26a69a"), name="Peso", showlegend=False),
            row=2, col=2,
        )

    fig.update_layout(
        template="plotly_white",
        height=600,
        title_text="Panoramica",
        margin=dict(l=40, r=20, t=60, b=40),
    )
    return fig


# --- Nutrition charts -------------------------------------------------------

_MACRO_COLORS = {
    "carb_g": "#42a5f5",
    "fat_g": "#ffa726",
    "protein_g": "#66bb6a",
}

_MEAL_COLORS = {
    "colazione_kcal": "#80deea",
    "pranzo_kcal": "#a5d6a7",
    "cena_kcal": "#ef9a9a",
    "snack_kcal": "#ffe082",
}


def plot_calories_intake(df: pd.DataFrame, period: str = "daily") -> go.Figure:
    """Calories stacked by meal, with the daily goal drawn as a dashed line.

    *df* is the output of nutrition_analysis.get_calorie_summary().
    """
    fig = go.Figure()
    if df.empty:
        fig.update_layout(title="Nessun dato – Calorie")
        return fig

    for col, color in _MEAL_COLORS.items():
        label = col.replace("_kcal", "").replace("colazione", "Colazione").replace(
            "pranzo", "Pranzo"
        ).replace("cena", "Cena").replace("snack", "Snack").capitalize()
        fig.add_trace(
            go.Bar(
                x=df["date"],
                y=df[col],
                name=label,
                marker_color=color,
            )
        )

    # Obiettivo line
    if "obiettivo_kcal" in df.columns:
        fig.add_trace(
            go.Scatter(
                x=df["date"],
                y=df["obiettivo_kcal"],
                mode="lines",
                line=dict(color="#e53935", width=2, dash="dash"),
                name="Obiettivo",
            )
        )

    fig.update_layout(
        barmode="stack",
        **_base_layout("Calorie Assunte", _PERIOD_LABEL[period], "kcal"),
    )
    return fig


def plot_macros_bar(df: pd.DataFrame, period: str = "daily") -> go.Figure:
    """
    Grouped bar chart: carbs / fats / proteins in grams per period.
    df is the output of nutrition_analysis.get_macros().
    """
    fig = go.Figure()
    if df.empty:
        fig.update_layout(title="Nessun dato – Macronutrienti")
        return fig

    labels = {"carb_g": "Carboidrati", "fat_g": "Grassi", "protein_g": "Proteine"}
    for col, label in labels.items():
        fig.add_trace(
            go.Bar(
                x=df["date"],
                y=df[col],
                name=label,
                marker_color=_MACRO_COLORS[col],
            )
        )

    fig.update_layout(
        barmode="group",
        **_base_layout("Macronutrienti", _PERIOD_LABEL[period], "grammi"),
    )
    return fig


def plot_macros_pie(df: pd.DataFrame) -> go.Figure:
    """
    Donut chart showing average macro split (% of total kcal).
    Works on any period df from get_macros().
    """
    fig = go.Figure()
    if df.empty:
        fig.update_layout(title="Nessun dato – Composizione macro")
        return fig

    avg_carb = (df["carb_g"] * 4).mean()
    avg_fat = (df["fat_g"] * 9).mean()
    avg_prot = (df["protein_g"] * 4).mean()
    total = avg_carb + avg_fat + avg_prot

    if total == 0:
        fig.update_layout(title="Nessun dato – Composizione macro")
        return fig

    fig.add_trace(
        go.Pie(
            labels=["Carboidrati", "Grassi", "Proteine"],
            values=[avg_carb, avg_fat, avg_prot],
            hole=0.45,
            marker=dict(colors=["#42a5f5", "#ffa726", "#66bb6a"]),
            textinfo="label+percent",
            hovertemplate="%{label}: %{value:.0f} kcal (%{percent})<extra></extra>",
        )
    )
    fig.update_layout(
        title=dict(text="Composizione Media Macro (kcal)", font=dict(size=15)),
        template="plotly_white",
        margin=dict(l=20, r=20, t=60, b=20),
        legend=dict(orientation="h", y=-0.1),
    )
    return fig


def plot_macro_trend(df: pd.DataFrame, period: str = "daily") -> go.Figure:
    """
    Line chart with one line per macro (grams), useful to spot trends.
    """
    fig = go.Figure()
    if df.empty:
        fig.update_layout(title="Nessun dato – Trend Macro")
        return fig

    labels = {"carb_g": "Carboidrati", "fat_g": "Grassi", "protein_g": "Proteine"}
    for col, label in labels.items():
        fig.add_trace(
            go.Scatter(
                x=df["date"],
                y=df[col],
                mode="lines+markers",
                marker=dict(size=4),
                line=dict(width=2, color=_MACRO_COLORS[col]),
                name=label,
            )
        )

    fig.update_layout(**_base_layout("Trend Macronutrienti", _PERIOD_LABEL[period], "grammi"))
    return fig


def plot_top_foods(top_df: pd.DataFrame) -> go.Figure:
    """Horizontal bar: top N foods by number of occurrences."""
    fig = go.Figure()
    if top_df.empty:
        fig.update_layout(title="Nessun dato – Alimenti più frequenti")
        return fig

    top_df = top_df.sort_values("occorrenze")
    fig.add_trace(
        go.Bar(
            x=top_df["occorrenze"],
            y=top_df["nome"],
            orientation="h",
            marker_color="#7986cb",
            text=top_df["occorrenze"],
            textposition="outside",
            hovertemplate="<b>%{y}</b><br>Occorrenze: %{x}<br>Kcal media: %{customdata:.0f}<extra></extra>",
            customdata=top_df["kcal_media"],
        )
    )
    fig.update_layout(
        title=dict(text="Alimenti Più Frequenti", font=dict(size=15)),
        xaxis_title="Occorrenze",
        yaxis_title="",
        template="plotly_white",
        height=max(300, len(top_df) * 28 + 80),
        margin=dict(l=220, r=60, t=60, b=40),
    )
    return fig


def plot_food_bubble(foods_df: pd.DataFrame, top_n: int = 25) -> go.Figure:
    """Bubble chart showing which foods drive the calorie total.

    x = number of times eaten, y = mean kcal per portion, bubble area = total
    kcal over the period, colour = the meal the food is usually eaten at.
    Not part of the default CLI output.
    """
    fig = go.Figure()
    if foods_df.empty:
        fig.update_layout(title="Nessun dato – Alimenti")
        return fig

    stats = (
        foods_df.groupby("nome")
        .agg(
            occorrenze=("nome", "count"),
            kcal_media=("kcal", "mean"),
            kcal_totale=("kcal", "sum"),
            meal=("meal", lambda s: s.value_counts().index[0]),  # most common meal
        )
        .reset_index()
    )
    stats = stats.nlargest(top_n, "kcal_totale")
    stats["kcal_media"] = stats["kcal_media"].round(1)

    meal_palette = {
        "Colazione": "#80deea",
        "Pranzo": "#a5d6a7",
        "Cena": "#ef9a9a",
        "Snack": "#ffe082",
    }

    for meal, grp in stats.groupby("meal"):
        fig.add_trace(
            go.Scatter(
                x=grp["occorrenze"],
                y=grp["kcal_media"],
                mode="markers+text",
                text=grp["nome"].apply(lambda n: n[:22] + "…" if len(n) > 22 else n),
                textposition="top center",
                textfont=dict(size=9),
                marker=dict(
                    size=grp["kcal_totale"] / grp["kcal_totale"].max() * 55 + 8,
                    color=meal_palette.get(meal, "#bdbdbd"),
                    line=dict(width=1, color="rgba(0,0,0,0.25)"),
                    opacity=0.82,
                ),
                name=meal,
                customdata=grp[["kcal_totale", "meal"]].values,
                hovertemplate=(
                    "<b>%{text}</b><br>"
                    "Occorrenze: %{x}<br>"
                    "Kcal media/porzione: %{y:.0f}<br>"
                    "Kcal totali: %{customdata[0]:.0f}<br>"
                    "Pasto: %{customdata[1]}<extra></extra>"
                ),
            )
        )

    fig.update_layout(
        **_base_layout(
            f"Impatto Calorico Alimenti (top {top_n})",
            "Frequenza (n° volte consumato)",
            "Kcal media per porzione",
        )
    )
    return fig


def plot_meal_treemap(foods_df: pd.DataFrame) -> go.Figure:
    """Treemap of meal to food, sized by total kcal over the period.

    Shows the calorie breakdown per meal and per individual food.
    Not part of the default CLI output.
    """
    fig = go.Figure()
    if foods_df.empty:
        fig.update_layout(title="Nessun dato – Composizione pasti")
        return fig

    agg = (
        foods_df.groupby(["meal", "nome"])
        .agg(kcal_totale=("kcal", "sum"), occorrenze=("nome", "count"))
        .reset_index()
    )
    # Keep top 8 foods per meal to keep the chart readable
    agg = (
        agg.groupby("meal", group_keys=False)
        .apply(lambda g: g.nlargest(8, "kcal_totale"))
        .reset_index(drop=True)
    )

    meal_colors = {
        "Colazione": "#26c6da",
        "Pranzo": "#66bb6a",
        "Cena": "#ef5350",
        "Snack": "#ffa726",
    }

    fig.add_trace(
        go.Treemap(
            ids=agg["meal"] + " / " + agg["nome"],
            labels=agg["nome"].apply(lambda n: n[:28] + "…" if len(n) > 28 else n),
            parents=agg["meal"],
            values=agg["kcal_totale"],
            customdata=agg[["meal", "occorrenze"]].values,
            hovertemplate=(
                "<b>%{label}</b><br>"
                "Kcal totali: %{value:.0f}<br>"
                "Pasto: %{customdata[0]}<br>"
                "Occorrenze: %{customdata[1]}<extra></extra>"
            ),
            marker=dict(
                colors=[meal_colors.get(m, "#bdbdbd") for m in agg["meal"]],
                line=dict(width=1),
            ),
            textinfo="label+value",
            texttemplate="%{label}<br>%{value:.0f} kcal",
        )
    )

    # Add meal root nodes explicitly
    for meal, color in meal_colors.items():
        if meal in agg["meal"].values:
            fig.data[0].ids = list(fig.data[0].ids) + [meal]
            fig.data[0].labels = list(fig.data[0].labels) + [meal]
            fig.data[0].parents = list(fig.data[0].parents) + [""]
            fig.data[0].values = list(fig.data[0].values) + [0]

    fig.update_layout(
        title=dict(text="Composizione Calorica per Pasto (top 8 alimenti)", font=dict(size=15)),
        template="plotly_white",
        height=500,
        margin=dict(l=10, r=10, t=60, b=10),
    )
    return fig

_FOCUS_COLORS = {
    "Petto": "#ef5350",
    "Schiena": "#ab47bc",
    "Gambe": "#42a5f5",
    "Spalle": "#66bb6a",
    "Bicipiti": "#ffa726",
    "Tricipiti": "#26c6da",
    "Addominali": "#8d6e63",
    "Glutei": "#ec407a",
    "Cardio": "#ff7043",
}


def plot_training_frequency(df: pd.DataFrame, period: str = "daily") -> go.Figure:
    """Bar chart of training session count per period.
    df is the output of training_analysis.get_session_summary().
    """
    fig = go.Figure()
    if df.empty:
        fig.update_layout(title="Nessun dato – Frequenza Allenamenti")
        return fig

    fig.add_trace(
        go.Bar(
            x=df["date"],
            y=df["n_sessions"],
            marker_color="#42a5f5",
            name="Sessioni",
            hovertemplate="Sessioni: %{y}<extra></extra>",
        )
    )
    fig.update_layout(
        **_base_layout("Frequenza Allenamenti", _PERIOD_LABEL[period], "Sessioni")
    )
    return fig


def plot_training_duration(df: pd.DataFrame, period: str = "daily") -> go.Figure:
    """Bar chart of total training time per period with average line.
    df is the output of training_analysis.get_session_summary().
    """
    fig = go.Figure()
    if df.empty:
        fig.update_layout(title="Nessun dato – Durata Allenamenti")
        return fig

    fig.add_trace(
        go.Bar(
            x=df["date"],
            y=df["total_time_min"],
            marker_color="#66bb6a",
            name="Durata totale",
            hovertemplate="%{y:.0f} min<extra></extra>",
        )
    )
    if "avg_time_min" in df.columns and not df["avg_time_min"].isna().all():
        fig.add_trace(
            go.Scatter(
                x=df["date"],
                y=df["avg_time_min"],
                mode="lines+markers",
                marker=dict(size=6),
                line=dict(color="#e53935", width=2, dash="dash"),
                name="Media per sessione",
                hovertemplate="%{y:.1f} min<extra></extra>",
            )
        )
    fig.update_layout(
        **_base_layout("Durata Allenamenti", _PERIOD_LABEL[period], "min")
    )
    return fig


def plot_training_focus(df: pd.DataFrame, period: str = "daily") -> go.Figure:
    """Stacked bar chart of exercise count by muscle focus group per period.
    df is the output of training_analysis.get_volume_by_focus().
    """
    fig = go.Figure()
    if df.empty:
        fig.update_layout(title="Nessun dato – Volume per Gruppo Muscolare")
        return fig

    for i, focus in enumerate(sorted(df["focus"].unique())):
        subset = df[df["focus"] == focus]
        color = _FOCUS_COLORS.get(focus, COLORS[i % len(COLORS)])
        fig.add_trace(
            go.Bar(
                x=subset["date"],
                y=subset["n_exercises"],
                name=focus,
                marker_color=color,
                hovertemplate=f"{focus}: %{{y}} esercizi<extra></extra>",
            )
        )
    fig.update_layout(
        barmode="stack",
        **_base_layout(
            "Volume per Gruppo Muscolare", _PERIOD_LABEL[period], "Esercizi"
        ),
    )
    return fig
