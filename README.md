# MyFitness

A personal health analytics pipeline. It reads an Apple Health export together
with a few manually kept files — a food diary, a training log and smart-scale
measurements — and produces three things:

1. **Excel workbooks** with every metric aggregated daily, weekly and monthly.
2. **Standalone HTML charts** (Plotly), one file per metric and granularity.
3. **A React dashboard** served locally, covering activity, nutrition, training,
   body composition, sleep, cardiovascular health and goal tracking.

Everything runs offline on your own machine. No data leaves it, and no health
data is committed to this repository.

> **Note on language.** The code, comments and documentation are English. The
> dashboard, the chart labels and the Excel sheet names are **Italian**, because
> that is the language of the person the reports are written for. The JSON keys
> in the generated `data.js` are Italian for the same reason and form a contract
> between `health_analyzer/data_export.py` and the components in
> `MyFitnessApp/components/`. Renaming a key requires changing both sides.

## Requirements

- Python 3.11 or newer
- A modern browser for the dashboard

```bash
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
```

## Setup

### 1. Create your profile

```bash
cp profile.example.md profile.md
```

Then edit `profile.md`: personal details (used for age, BMR and FFMI) and your
targets for activity, nutrition, training, sleep, heart and body composition.
`profile.md` is git-ignored. `profile.example.md` documents every field.

### 2. Add your data

Drop your files into the `INPUT_*` directories. All of them are git-ignored, so
your health data stays local. Every source except the Apple Health export is
optional — the pipeline skips whatever is missing.

```
INPUT_ACTIVITY/
  export.xml                  Apple Health export (required)
  electrocardiograms/*.csv    ECG recordings (optional)
INPUT_NUTRITION/*.json        Food diary, one file per week (optional)
INPUT_TRAINING/
  Training_Sessions.xlsx      Strength training log (optional)
INPUT_COMPOSITION/*.xlsx      Smart-scale measurements (optional)
INPUT_OBJECTIVE/goals.json    Goal overrides exported by the dashboard (optional)
```

### 3. Run it

```bash
python main.py                       # everything: Excel, HTML charts, data.js
python main.py --format data-js --serve   # dashboard only, then serve it
```

Open <http://localhost:8080/> for the dashboard, or
`http://localhost:8080/mobile.html` for the phone layout preview.

`python app.py` is a shortcut for `python main.py --format data-js --serve`.

## Input formats

### Apple Health export — `INPUT_ACTIVITY/export.xml`

On iPhone: **Health → profile picture → Export All Health Data**. Unzip the
result and copy `export.xml` (also called `esportazione.xml` on non-English
devices) into `INPUT_ACTIVITY/`. It is typically several hundred megabytes and
is parsed with a streaming parser, so memory stays flat.

`health_analyzer/activity_parser.py` reads `Record`, `Workout`, `ActivitySummary`
and `Me` elements. `RECORD_TYPE_MAP` in that module lists the ~35 recognised
`HKQuantityTypeIdentifier`s; anything not in the map is kept under its raw name
and simply not charted.

Cumulative metrics (steps, distance, calories) are often recorded by both the
watch and the phone over overlapping intervals. Summing them would double-count,
so `activity_analysis._deduplicate_sum_records` keeps the higher-priority source
(Apple Watch over iPhone) and only counts the portion of each record's time span
that is not already covered.

### ECG recordings — `INPUT_ACTIVITY/electrocardiograms/*.csv`

Exported from the Health app alongside the XML. Each file has a small key/value
header followed by one µV sample per line.

**These headers are locale-dependent.** The parser expects the Italian field
names produced by an Italian-locale device (`Data di registrazione`,
`Classificazione`, `Sintomi`, `Dispositivo`, `Frequenza campione`) and
comma-as-decimal-separator samples. On a differently localised device, adjust
the keys read in `parse_ecg_csvs`.

### Food diary — `INPUT_NUTRITION/*.json`

One file per week, named `YYYYMM-wN.json` (for example `202604-w1.json` is the
first week of April 2026). The year and month come from the filename; the day is
taken from each entry's `giorno` field. Each file is a JSON array of daily
entries:

```json
[
  {
    "giorno": "Lunedì 6 apr",
    "resoconto_calorie": {
      "obiettivo_kcal": 2000,
      "alimenti_kcal": 1791,
      "rimanenti_kcal": 209
    },
    "diario_alimentare": {
      "prima_colazione": {
        "totale_kcal": 758,
        "alimenti": [
          { "nome": "Colomba pasquale", "porzione": "200 grammo", "kcal": 758 }
        ]
      },
      "pranzo":  { "totale_kcal": 487, "alimenti": [] },
      "cena":    { "totale_kcal": 534, "alimenti": [] },
      "snack":   { "totale_kcal": 12,  "alimenti": [] }
    },
    "macronutrienti": {
      "carboidrati": { "grammi": 201, "percentuale_raggiunta": 46, "percentuale_obiettivo": 35 },
      "grassi":      { "grammi": 52,  "percentuale_raggiunta": 27, "percentuale_obiettivo": 30 },
      "proteine":    { "grammi": 120, "percentuale_raggiunta": 27, "percentuale_obiettivo": 35 }
    }
  }
]
```

The keys mirror the layout of an Italian calorie-tracking app. `giorno` accepts
an Italian weekday plus day and abbreviated month; relative labels such as
`Ieri` or `Oggi` are resolved by position within the file.

### Training log — `INPUT_TRAINING/Training_Sessions.xlsx`

Two sheets, `Present` and `Past`, sharing these columns:

| Column                | Meaning                                              |
|-----------------------|------------------------------------------------------|
| `Data`                | Session date. Only the session's first row carries it |
| `Scheda`              | Workout-plan number, the session's identifier         |
| `Focus`               | Muscle group. `Recupero NNN"` marks a rest separator  |
| `Esercizio / Circuito`| Exercise name. Rows without one are skipped           |
| `Serie e Ripetizioni` | Sets and reps, see below                              |
| `Carico (Peso)`       | Load, e.g. `14kg (12.5+1.5 dumbbells)`                |
| `Recupero`            | Rest between sets                                     |
| `Tempo Totale`        | Total session time, e.g. `50min`, `1h10min`           |
| `Note`                | Free text. Containing `Saltato` flags a skipped set    |

A row with a `Data` value starts a new session and also holds its first
exercise; the rows below it belong to the same session until the next date. A
`Data` of `-` marks a planned but unperformed session, which is skipped.

`Serie e Ripetizioni` accepts several notations:

| Written        | Parsed as   | Meaning                             |
|----------------|-------------|-------------------------------------|
| `3x15`         | (3, 15)     | sets × reps                         |
| `3x45"`        | (3, None)   | timed hold, not reps                |
| `15\12\10`     | (3, 12)     | super set → (count, mean reps)       |
| `10-8-6-5-4-3` | (6, 6)      | pyramid → (count, mean reps)         |
| `3`            | (3, None)   | bare set count                      |
| `1xmax`, `-`   | (None, None)| nothing parseable                   |

Pyramids collapse to `(segments, mean reps)` so that
`volume = weight × sets × reps` still matches the true per-set total. Tempo
notations containing `3T` or a standalone `T` are excluded from the analysis.

### Body composition — `INPUT_COMPOSITION/*.xlsx`

Exports from a smart scale, one file per measurement session. Recognised
columns (Italian, as produced by the scale's app): `data`, `Peso`, `BMI`,
`Indice di grasso corporeo`, `Muscolo`, `Umidità`, `Massa ossea`, `BMR`,
`Tasso di proteine`, `età del corpo`, `Grasso viscerale`,
`Grasso sottocutaneo`. Values may carry their unit (`90.3kg`, `23.4%`); the
parser strips it. Missing columns become `None` and the dependent scores are
skipped rather than estimated.

### Goal overrides — `INPUT_OBJECTIVE/goals.json`

The dashboard's goals page can save your edited targets as `goals.json`. Move
that file into `INPUT_OBJECTIVE/` and the next run will apply it on top of
`profile.md`, so you do not have to edit the profile by hand.

## Output

```
output/
  apple_health.xlsx                    every metric × granularity, one sheet each,
                                       plus derived-score summary sheets
  strength_workouts_apple_watch.xlsx   each strength session joined to the Apple
                                       Watch workout that recorded it
  charts/*.html                        standalone Plotly charts
MyFitnessApp/data.js                   the dashboard's data payload
```

All of it is git-ignored and regenerated on every run.

## Project layout

```
main.py                     CLI entry point: parse → aggregate → export → serve
app.py                      shortcut for "build data.js and serve"
profile.example.md          profile template
health_analyzer/
  activity_parser.py        streaming Apple Health XML and ECG CSV parser
  activity_analysis.py      metric metadata, source dedup, period aggregation
  nutrition_parser.py       food diary JSON → daily and per-food DataFrames
  nutrition_analysis.py     calorie and macro aggregation
  training_parser.py        training XLSX → sessions and exercises
  training_analysis.py      session and muscle-group volume aggregation
  composition_parser.py     smart-scale XLSX → composition series
  sleep_analysis.py         sleep phases pivoted by date, gap filling
  scores.py                 derived scores and cross-correlations
  workout_matching.py       training sessions ↔ Apple Watch workouts
  visualization.py          Plotly chart factories
  export.py                 Excel and HTML writers
  data_export.py            builds data.js for the dashboard
MyFitnessApp/
  index.html                desktop dashboard shell
  mobile.html               iOS-framed phone preview
  styles.css                design tokens and component styles
  components/
    helpers.jsx             formatters and UI-level accessors
    charts.jsx              shared chart and UI primitives
    web-home.jsx            home overview
    web-detail.jsx          activity and nutrition pages
    web-detail2.jsx         training, composition, sleep, heart, goals pages
    mobile.jsx              phone layout
    ios-frame.jsx           iOS device frame for the preview
```

### How the pieces fit together

The Python side does all the aggregation. The dashboard performs no domain
computation: `data_export.py` pre-computes every series, average and score and
writes them into `data.js`, and the components only slice the visible window and
render. This keeps the two sides cheap to reason about — if a number looks wrong,
it is wrong in `health_analyzer/`, not in the browser.

The dashboard has no build step. React and Babel load from a CDN and the `.jsx`
files are transpiled in the browser, so there is no `node_modules` and no bundler
— but the directory must be served over HTTP rather than opened as a file. The
`?v=` query strings on the script tags are cache busters; bump them after editing
a component. `jszip.min.js` is vendored because the goals page uses it to build
the download archive.

### Derived scores

`scores.py` computes indicators that are not in the raw export: recovery and
exertion scores, stress, sleep quality and sleep debt, net and cumulative energy
balance, FFMI, muscle-to-fat ratio, hydration index, metabolic risk, training
load (CTL/ATL/TSB), estimated 1RM per exercise, tonnage, training density and
TRIMP, plus correlations between them.

Several of these are **approximations**, and the docstrings say which. The
export has no beat-by-beat heart rate, so exertion is inferred from active
calories and exercise minutes, and TRIMP from workout calories and duration.
Intra-session fatigue is estimated from set counts because per-set reps are not
recorded. Treat them as trend indicators, not measurements.

## Licence

Personal project, no licence granted.
