#!/usr/bin/env python3
"""Command-line entry point for the Apple Health analysis pipeline.

Examples
--------
  # Everything: Excel workbooks, HTML charts and the dashboard's data.js
  python main.py

  # Only the Excel workbooks
  python main.py --format excel

  # Only the standalone HTML charts, restricted to a date range
  python main.py --format html --start-date 2026-04-06 --end-date 2026-06-30

  # Regenerate data.js and serve the dashboard on http://localhost:8080/
  python main.py --format data-js --serve
"""

from __future__ import annotations

import argparse
import sys
from datetime import date, datetime
from pathlib import Path

BASE_DIR = Path(__file__).parent


def _parse_date_arg(s: str) -> date:
    try:
        return datetime.strptime(s, "%Y-%m-%d").date()
    except ValueError:
        raise argparse.ArgumentTypeError(
            f"Invalid date: {s!r}. Expected the format YYYY-MM-DD."
        )


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        description="Analyse an Apple Health export and build reports and a dashboard.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__,
    )
    p.add_argument(
        "--xml",
        default=str(BASE_DIR / "INPUT_ACTIVITY" / "export.xml"),
        help="Apple Health export XML (default: INPUT_ACTIVITY/export.xml)",
    )
    p.add_argument(
        "--ecg-dir",
        default=str(BASE_DIR / "INPUT_ACTIVITY" / "electrocardiograms"),
        help="Directory of ECG CSV files (default: INPUT_ACTIVITY/electrocardiograms)",
    )
    p.add_argument(
        "--nutrition-dir",
        default=str(BASE_DIR / "INPUT_NUTRITION"),
        help="Directory of nutrition JSON files (default: INPUT_NUTRITION)",
    )
    p.add_argument(
        "--composition-dir",
        default=str(BASE_DIR / "INPUT_COMPOSITION"),
        help="Directory of body-composition XLSX files (default: INPUT_COMPOSITION)",
    )
    p.add_argument(
        "--training-file",
        default=str(BASE_DIR / "INPUT_TRAINING" / "Training_Sessions.xlsx"),
        help="Excel workbook of training sessions "
             "(default: INPUT_TRAINING/Training_Sessions.xlsx)",
    )
    p.add_argument(
        "--objectives-dir",
        default=str(BASE_DIR / "INPUT_OBJECTIVE"),
        help="Directory holding an optional goals.json override "
             "(default: INPUT_OBJECTIVE)",
    )
    p.add_argument(
        "--start-date",
        type=_parse_date_arg,
        default=date(2026, 4, 6),
        metavar="YYYY-MM-DD",
        help="Earliest date to include, inclusive (default: 2026-04-06)",
    )
    p.add_argument(
        "--end-date",
        type=_parse_date_arg,
        default=None,
        metavar="YYYY-MM-DD",
        help="Latest date to include, inclusive (default: no upper bound)",
    )
    p.add_argument(
        "--output-dir",
        default=str(BASE_DIR / "output"),
        help="Destination for the Excel and HTML output (default: ./output)",
    )
    p.add_argument(
        "--format",
        choices=["excel", "html", "data-js", "both", "all"],
        default="all",
        help="What to produce: excel | html | data-js | both (excel+html) | "
             "all (default: all)",
    )
    p.add_argument(
        "--period",
        choices=["daily", "weekly", "monthly", "all"],
        default="all",
        help="Granularity of the HTML charts (default: all, i.e. one set each)",
    )
    p.add_argument(
        "--profile",
        default=str(BASE_DIR / "profile.md"),
        help="Profile file with personal details and goals (default: profile.md)",
    )
    p.add_argument(
        "--webapp-dir",
        default=str(BASE_DIR / "MyFitnessApp"),
        help="Directory of the React dashboard (default: MyFitnessApp)",
    )
    p.add_argument(
        "--serve",
        action="store_true",
        help="Serve the dashboard over HTTP once the export has finished",
    )
    p.add_argument(
        "--port",
        type=int,
        default=8080,
        help="Port for the HTTP server (default: 8080)",
    )
    return p


def serve_webapp(webapp_dir: Path, port: int) -> None:
    """Serve *webapp_dir* over HTTP until interrupted."""
    import functools
    import http.server

    handler = functools.partial(
        http.server.SimpleHTTPRequestHandler,
        directory=str(webapp_dir),
    )
    print(f"\nDashboard available at http://localhost:{port}/")
    print("Press Ctrl+C to stop.\n")
    with http.server.HTTPServer(("", port), handler) as httpd:
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nServer stopped.")


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)

    import pandas as pd

    from health_analyzer.activity_analysis import (
        all_aggregations, all_daily_dates, get_metric, get_sleep, get_workouts,
    )
    from health_analyzer.activity_parser import parse_ecg_csvs, parse_health_xml
    from health_analyzer.composition_parser import (
        all_composition_aggregations, parse_composition_dir,
    )
    from health_analyzer.data_export import export_data_js, _read_profile_md
    from health_analyzer.export import save_all_html, to_excel
    from health_analyzer.nutrition_analysis import (
        all_nutrition_aggregations, get_calorie_summary, get_macros, get_top_foods,
    )
    from health_analyzer.nutrition_parser import parse_nutrition_dir
    from health_analyzer.scores import compute_all_scores
    from health_analyzer.sleep_analysis import (
        all_sleep_aggregations, fill_missing_sleep_days,
    )
    from health_analyzer.training_analysis import all_training_aggregations
    from health_analyzer.training_parser import parse_training_xlsx
    from health_analyzer.visualization import (
        plot_calories_intake, plot_ecg, plot_heart_rate, plot_macro_trend,
        plot_macros_bar, plot_macros_pie, plot_simple_line, plot_sleep, plot_steps,
        plot_top_foods, plot_training_duration, plot_training_focus,
        plot_training_frequency, plot_weight, plot_workouts_duration,
        plot_workouts_scatter,
    )

    xml_path = Path(args.xml)
    if not xml_path.exists():
        print(
            f"Apple Health export not found: {xml_path}\n"
            "Export your data from the Health app on iPhone, then place export.xml\n"
            "in INPUT_ACTIVITY/ or point --xml at it. See README.md for details.",
            file=sys.stderr,
        )
        return 1

    profile_path = Path(args.profile)
    if not profile_path.exists():
        print(
            f"Profile not found: {profile_path}\n"
            "Copy profile.example.md to profile.md and fill in your details.",
            file=sys.stderr,
        )
        return 1

    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    # --- Parse the inputs ---------------------------------------------------
    print(f"[1/6] Parsing Apple Health XML: {xml_path}")
    raw = parse_health_xml(xml_path, args.start_date, args.end_date)
    records_df = raw["records"]
    workouts_df = raw["workouts"]
    print(f"      {len(records_df):,} records, {len(workouts_df):,} workouts")

    print(f"[2/6] Parsing ECG recordings: {args.ecg_dir}")
    ecgs = parse_ecg_csvs(args.ecg_dir) if Path(args.ecg_dir).exists() else []
    if args.start_date:
        ecgs = [
            e for e in ecgs
            if e.get("date") is None or e["date"].date() >= args.start_date
        ]
    print(f"      {len(ecgs)} recordings")

    print(f"[3/6] Parsing nutrition: {args.nutrition_dir}")
    nutrition_daily, nutrition_foods = (
        parse_nutrition_dir(args.nutrition_dir, args.start_date, args.end_date)
        if Path(args.nutrition_dir).exists()
        else (pd.DataFrame(), pd.DataFrame())
    )
    print(f"      {len(nutrition_daily)} days")

    print(f"[4/6] Parsing training sessions: {args.training_file}")
    training_sessions_df, training_exercises_df = (
        parse_training_xlsx(args.training_file, args.start_date, args.end_date)
        if Path(args.training_file).exists()
        else (pd.DataFrame(), pd.DataFrame())
    )
    print(f"      {len(training_sessions_df)} sessions")

    composition_dir = Path(args.composition_dir)
    composition_df = (
        parse_composition_dir(str(composition_dir))
        if composition_dir.exists()
        else pd.DataFrame()
    )
    if not composition_df.empty and args.start_date:
        composition_df = composition_df[
            composition_df["date"] >= pd.Timestamp(args.start_date)
        ]
    print(f"      {len(composition_df)} body-composition measurements")

    # --- Aggregate ----------------------------------------------------------
    print("[5/6] Aggregating metrics")
    activity_agg = all_aggregations(records_df, workouts_df)
    nutrition_agg = all_nutrition_aggregations(nutrition_daily)
    training_agg = all_training_aggregations(training_sessions_df, training_exercises_df)
    composition_agg = all_composition_aggregations(composition_df)

    # Flat dict for the Excel export: nutrition keys are prefixed to keep the
    # generated sheet names unique.
    excel_agg = dict(activity_agg)
    excel_agg.update({f"nutr_{k}": v for k, v in nutrition_agg.items()})
    excel_agg.update(training_agg)

    # Nights with no or negligible sleep data get a placeholder built from the
    # average phase split, so the charts stay continuous.
    sleep_struct = all_sleep_aggregations(activity_agg)
    fill_missing_sleep_days(
        sleep_struct, all_daily_dates(activity_agg), default_total=8.0
    )

    profile = _read_profile_md(profile_path)
    user = profile["user"]
    print("      Computing derived scores")
    scores = compute_all_scores(
        activity_agg=activity_agg,
        nutrition_agg=nutrition_agg,
        comp_agg=composition_agg,
        exercises_df=training_exercises_df,
        training_agg=training_agg,
        sleep_by_date_daily=sleep_struct["by_date"].get("D"),
        user_age=user.get("eta", 26),
        user_height_cm=user.get("altezza", 186),
        user_sex=user.get("sesso", "M"),
        sleep_goal_hours=float(profile["goals"].get("sonno", {}).get("ore", 8)),
    )

    # --- Export -------------------------------------------------------------
    print(f"[6/6] Writing output to {output_dir}/")

    do_excel = args.format in ("excel", "both", "all")
    do_html = args.format in ("html", "both", "all")
    do_datajs = args.format in ("data-js", "all")

    if do_excel:
        xlsx_path = output_dir / "apple_health.xlsx"
        to_excel(
            excel_agg, workouts_df, xlsx_path,
            training_exercises_df, nutrition_foods, analytics=scores,
        )
        print(f"      Excel workbook: {xlsx_path}")

        # One row per strength session, joined to the Apple Watch workout that
        # recorded it.
        from health_analyzer.workout_matching import (
            match_strength_workouts, write_strength_workout_excel,
        )
        matched = match_strength_workouts(
            training_sessions_df, workouts_df, records_df, training_exercises_df
        )
        strength_path = output_dir / "strength_workouts_apple_watch.xlsx"
        write_strength_workout_excel(matched, strength_path)
        print(f"      Strength workouts: {strength_path} ({len(matched)} sessions)")

    if do_html:
        periods = (
            ["daily", "weekly", "monthly"] if args.period == "all" else [args.period]
        )
        html_dir = output_dir / "charts"
        figures: dict = {}

        for period in periods:
            figures[f"heart_rate_{period}"] = plot_heart_rate(
                get_metric(records_df, "heart_rate", period), period
            )
            figures[f"steps_{period}"] = plot_steps(
                get_metric(records_df, "steps", period), period
            )
            figures[f"sleep_{period}"] = plot_sleep(
                get_sleep(records_df, period), period
            )
            figures[f"weight_{period}"] = plot_weight(
                get_metric(records_df, "weight", period), period
            )
            figures[f"workouts_{period}"] = plot_workouts_duration(
                get_workouts(workouts_df, period), period
            )
            for metric in ("resting_heart_rate", "hrv", "spo2", "vo2max",
                           "respiratory_rate", "distance", "active_calories"):
                figures[f"{metric}_{period}"] = plot_simple_line(
                    get_metric(records_df, metric, period), metric, period
                )

        # Charts that do not vary by period.
        figures["workouts_scatter"] = plot_workouts_scatter(workouts_df)

        for ecg in ecgs:
            stamp = (
                ecg["date"].strftime("%Y-%m-%d_%H%M") if ecg["date"] else ecg["filename"]
            )
            figures[f"ecg_{stamp}"] = plot_ecg(ecg)

        if not nutrition_daily.empty:
            for period in periods:
                calories = get_calorie_summary(nutrition_daily, period)
                macros = get_macros(nutrition_daily, period)
                figures[f"nutr_calorie_{period}"] = plot_calories_intake(calories, period)
                figures[f"nutr_macro_bar_{period}"] = plot_macros_bar(macros, period)
                figures[f"nutr_macro_trend_{period}"] = plot_macro_trend(macros, period)
            figures["nutr_macro_pie"] = plot_macros_pie(
                get_macros(nutrition_daily, "daily")
            )
            top_foods = get_top_foods(nutrition_foods)
            if not top_foods.empty:
                figures["nutr_top_foods"] = plot_top_foods(top_foods)

        if not training_sessions_df.empty:
            from health_analyzer.training_analysis import (
                get_session_summary, get_volume_by_focus,
            )
            for period in periods:
                summary = get_session_summary(training_sessions_df, period)
                figures[f"training_frequency_{period}"] = plot_training_frequency(
                    summary, period
                )
                figures[f"training_duration_{period}"] = plot_training_duration(
                    summary, period
                )
                if not training_exercises_df.empty:
                    figures[f"training_focus_{period}"] = plot_training_focus(
                        get_volume_by_focus(training_exercises_df, period), period
                    )

        save_all_html(figures, html_dir)
        print(f"      {len(figures)} HTML charts: {html_dir}/")

    webapp_dir = Path(args.webapp_dir)
    if do_datajs:
        datajs_path = webapp_dir / "data.js"
        export_data_js(
            profile_path=profile_path,
            output_path=datajs_path,
            records_df=records_df,
            workouts_df=workouts_df,
            activity_agg=activity_agg,
            nutrition_agg=nutrition_agg,
            nutrition_foods_df=nutrition_foods,
            training_agg=training_agg,
            training_exercises_df=training_exercises_df,
            ecgs=ecgs,
            composizione=composition_agg,
            precomputed_scores=scores,
            objectives_dir=Path(args.objectives_dir),
            training_sessions_df=training_sessions_df,
        )
        print(f"      Dashboard data: {datajs_path}")

    print("\nDone.")

    if args.serve:
        serve_webapp(webapp_dir, args.port)

    return 0


if __name__ == "__main__":
    sys.exit(main())
