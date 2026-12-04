# Sentinel AI

Sentinel AI is a local security monitoring platform for developers and analysts. Send structured events from an application, inspect the activity behind an alert, and carry the evidence through an investigation to a PDF or CSV report. The detection service combines configurable rules with CPU-trained models. Each alert identifies the rule or model that raised it.

![Sentinel AI security overview, showing event volume and application signals in a synthetic demo workspace](docs/screenshots/security-dashboard.png)

## Run it on Windows

**Already set up on this laptop?** Double-click [Start-SentinelAI.bat](Start-SentinelAI.bat), then choose **Explore demo**. The launcher starts the API and web console, waits for both health checks, and opens the browser. Saved model versions load at startup. Press **Ctrl+C** in the launcher window to shut down the services it started.

**Starting from a fresh clone?** Have Git, Python 3.13 with the Windows `py` launcher, Node.js 22.12+ with npm, and PostgreSQL 16+ available on your PATH. Include the PostgreSQL command-line tools, particularly `initdb`, `pg_ctl`, `psql`, and `createdb`. Run these commands in PowerShell:

```powershell
git clone https://github.com/walidchy/Sentinel-AI.git
cd Sentinel-AI
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup.ps1 -LocalPostgres -SeedDemo -NetworkBenchmark
.\Start-SentinelAI.bat
```

First-time setup installs dependencies, creates a private local PostgreSQL cluster when configuring a new checkout, and migrates separate workspace and demo databases. It generates fictional application activity and fits the demo models. The optional `-NetworkBenchmark` switch also downloads the two UNSW-NB15 flow CSVs and runs the public benchmark. Allow internet access for setup. Everyday startup uses local services and persisted artifacts.

| Local service | Default |
| --- | --- |
| Web console | `http://127.0.0.1:5173` |
| Interactive API reference | `http://127.0.0.1:8000/api/v1/docs` |
| Project-managed PostgreSQL | `127.0.0.1:55432` |

If the launcher reports an occupied web or API port, set `FRONTEND_PORT` or `BACKEND_PORT` in the project’s private `.env`. Run `.\.venv\Scripts\python.exe scripts/launch.py --check` to check dependencies, configuration, ports, and database revisions.

## Explore an investigation

1. Open **Event explorer** in the read-only demo and select an application. Inspect a request’s normalized route, HTTP status, and duration.
2. Open **Alerts**, inspect a detection, and follow its related events. A rule match shows the observed value and threshold. A model alert includes the model version and historical feature context.
3. Open **Incidents** to see how an analyst groups alerts and records findings on a timeline. In your own workspace, an owner or analyst can record feedback, resolve an incident, and generate a report.
4. Open **Model comparison** to inspect the dataset, confusion matrix, false positives, and inference cost behind an experiment.

The seeded demonstration contains 51,000 synthetic events across fictional LifeOS, AutoSphere, and portfolio applications. The screenshots use an isolated demonstration database. [Explore the screenshots](docs/screenshots/)

## How detection works

| Pipeline | Input and purpose | Evaluation |
| --- | --- | --- |
| Application monitoring | Scoped application events become time windows containing request frequency, authentication outcomes, HTTP errors, route diversity, and latency. Rules and an approved application model score those windows. | Synthetic scenario results and reviewed application datasets are tracked with their model versions. |
| Network research | A separate preprocessing and classification pipeline accepts compatible UNSW-NB15 network-flow features. | The experiment records partition provenance, class balance, model selection, precision, recall, F1, and error counts. |

The local demo starts with three approved synthetic application models. On independently generated evaluation windows, the selected models found **73.9%** of suspicious LifeOS windows, **75.0%** for AutoSphere and **70.6%** for Portfolio. Model details show measured precision, recall, errors, and the operating curves. The revised UNSW Random Forest reduced the published test false-positive rate from **35.44% to 18.25%**, with recall falling from **99.65% to 96.60%**. The research report also shows why a high F1 score concealed poor benign-traffic performance in the independent NetFlow transfer study. [Measured results and limitations](docs/FINAL_REPORT.md) · [Datasets, citations, and reproduction](docs/ML.md)

## Connect your own application

Choose **Create workspace**, register an application, and save its one-time ingestion credential in that application’s private configuration. Send a single event or a batch of up to 200 to `POST /api/v1/ingest/events`. Use a stable event identifier across delivery retries. Send route templates and outcome metadata, keeping customer data and request bodies in the source application. [Laravel, Express, and FastAPI integration examples](docs/INTEGRATION.md)

## Development

The React and TypeScript console lives in [frontend/src](frontend/src/). The [FastAPI backend](backend/sentinel/) handles workspace authorization, event storage, detection, and analyst workflows. PostgreSQL stores events and experiment metadata. Signed Joblib artifacts live outside the database. The training worker runs one job at a time and supports CPU thread limits.

Run these checks from the repository root after setup. The browser suite uses installed Google Chrome and disposable test databases.

```powershell
Push-Location backend
..\.venv\Scripts\python.exe -m pytest
Pop-Location
Push-Location frontend
npm.cmd test
npm.cmd run lint
npm.cmd run build
npm.cmd run e2e
Pop-Location
```

For current implementation status, benchmark details, and outstanding requirements, see the [final report](docs/FINAL_REPORT.md). Deployment assumptions, secret handling, and production prerequisites are in the [security guide](SECURITY.md).
