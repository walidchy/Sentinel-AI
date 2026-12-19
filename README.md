# Sentinel AI

A lightweight security operations console for local application telemetry. Register an application, investigate sanitized events and explainable detections, and document the outcome in an incident report. Sentinel AI runs its training and inference on the host CPU.

![Sentinel AI dashboard with event volume, alert severity and recent investigations from the synthetic demo](sentinel-ai.png)

[Install on Windows](#install-on-windows) · [Start the demo](#daily-startup) · [Integration examples](docs/INTEGRATION.md) · [Run checks](#verify-locally)

## Follow a detection

Start with a synthetic event and open its alert. Compare the detection evidence with the incident timeline before looking at aggregate model scores. Keep training and evaluation data separate.

![Timeline of a synthetic incident](docs/screenshots/incident-timeline.png)

## What you can do

- Stream and filter application events, save named views, inspect an event timeline, and export scoped data. The event explorer validates date ranges and lets you retry a failed search or reset its filters.
- Investigate rule and model alerts, assign analysts, preserve incident evidence, and export PDF or CSV reports.
- Import versioned datasets, train models in ML Studio, inspect errors, approve or roll back a version, and monitor drift.
- Manage workspace members, ingestion keys, sessions, notification quiet hours, and scheduled retention. The console supports English and French.

[Mobile dashboard](docs/screenshots/mobile-dashboard.png) · [Live monitoring](docs/screenshots/live-event-explorer.png) · [Model comparison](docs/screenshots/model-comparison.png) · [Incident investigation](docs/screenshots/incident-timeline.png) · [Administration](docs/screenshots/retention-settings.png)

On phones, **Open navigation** moves keyboard focus into the menu. Press **Escape** to return to the trigger. Following a page link or switching to a wider viewport moves focus to the console content.

## Architecture

```mermaid
flowchart LR
  A["Authorized application"] -->|"Scoped key · sanitized events"| B["FastAPI ingestion"]
  B --> C[("Private PostgreSQL")]
  B --> D["Time-window features"]
  D --> E["Rules and approved application model"]
  E -->|"Alerts and evidence"| C
  F["React analyst console"] <-->|"Scoped REST and live stream"| CAPI["FastAPI workspace API"]
  CAPI <--> C
  C --> G["CPU training and evaluation"]
  G -->|"Signed Joblib artifact"| E
  H["Public network benchmarks"] --> I["Separate offline flow evaluation"]
```

**Stack** — React, TypeScript, Vite, TanStack Query and Table, Radix and Recharts. FastAPI, SQLAlchemy, Alembic and PostgreSQL. Scikit-learn and Joblib power the ML pipelines. ReportLab generates PDFs.

**Algorithms** — Statistical baselines, Isolation Forest, Logistic Regression, Decision Tree, Random Forest, Extra Trees, and a validation-selected hybrid. DBSCAN supports exploration. The separate network research pipeline also compares HistGradientBoosting.

## Evaluation

| Evidence | Measured result |
| --- | --- |
| Synthetic application evaluation | The selected models recalled **73.9%** of suspicious LifeOS windows, **75.0%** for AutoSphere, and **70.6%** for Portfolio. False-positive rates were **4.34%**, **4.24%**, and **5.75%**, respectively. |
| Public UNSW-NB15 benchmark | The validation-selected Random Forest scored **91.35% F1** and **96.60% recall**, with **18.25% false positives**. The published test comparison is retrospective. |
| Independent NetFlow transfer study | BoT-IoT’s attack-heavy sample yielded **99.83% F1** while flagging **454 of 468 benign flows**. The transfer model remains a research example. |
| Real application validation | Production effectiveness remains unmeasured. The demo uses fictional applications and events. |

[Measurements, confusion matrices, and limitations](docs/FINAL_REPORT.md) · [Dataset provenance and reproducible training](docs/ML.md)

## Install on Windows

Have Git, Python 3.13 with the Windows `py` launcher, Node.js 22.12+ with npm, and PostgreSQL 16+ on your PATH. PostgreSQL setup uses `initdb`, `pg_ctl`, `psql`, and `createdb`.

```powershell
git clone https://github.com/walidchy/Sentinel-AI.git
cd Sentinel-AI
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup.ps1 -LocalPostgres -SeedDemo
```

The one-time setup installs dependencies, provisions private workspace and demo databases, and seeds the 51,000-event synthetic workspace with signed models. The public UNSW study is optional. Add `-NetworkBenchmark` to the setup command only if you want the additional download and training. See [the dataset guide](docs/ML.md).

### Daily startup

Double-click [Start-SentinelAI.bat](Start-SentinelAI.bat) and choose **Explore demo**. The launcher checks the local services, loads existing models, and opens the browser at `http://127.0.0.1:5173`. Press **Ctrl+C** in the launcher window to stop the services it started.

For the first walkthrough, open an alert in the seeded workspace, inspect its supporting events and open the incident report. You can do this without connecting a real application. To confirm startup from a terminal, run `.\Start-SentinelAI.bat --smoke` from the repository root.

| Service | Default |
| --- | --- |
| Web console | `http://127.0.0.1:5173` |
| API reference | `http://127.0.0.1:8000/api/v1/docs` |
| Private PostgreSQL | `127.0.0.1:55432` |

For an occupied port, choose a free `FRONTEND_PORT` or `BACKEND_PORT` in the private `.env`.

### Connect an application

Create a workspace, register an application, and copy its scoped credential into that application’s private configuration. The onboarding dialog can send a benign test event. Send structured metadata to `POST /api/v1/ingest/events` using stable event IDs and route templates. [Laravel, Express, and FastAPI examples](docs/INTEGRATION.md)

## Check the local endpoints

The default ports in [the environment template](.env.example) are `5173` for the interface and `8000` for the API. After changing ports, restart the launcher and use the printed address. Use synthetic telemetry for the first investigation and keep real authorization headers out of event payloads.

[Model comparison](https://walidchyboub.com/projects/sentinel-ai/#screen/5)

## Verify locally

```powershell
Push-Location backend
..\.venv\Scripts\python.exe -m pytest
Pop-Location
Push-Location frontend
npm.cmd run lint
npm.cmd test
npm.cmd run build
npm.cmd run e2e
Pop-Location
```

The browser tests use installed Chrome and disposable databases. [Final report](docs/FINAL_REPORT.md) · [Security practices and production prerequisites](SECURITY.md)
