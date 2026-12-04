# Sentinel AI final report

Verified application revision `55b3eb4`. The documentation commit records the measurements and screenshots for that revision.

## Scope and architecture

Sentinel AI is a local application monitoring and defensive ML platform. The React console uses a versioned FastAPI API. The modular monolith stores workspace identity, application metadata, sanitized events, experiments and investigation records in PostgreSQL. Independent PostgreSQL databases and roles isolate demonstration content from registered workspaces. Alembic applies the initial relational schema. Joblib files live outside the database, with their integrity signatures and model metadata recorded in PostgreSQL.

An application key authenticates event ingestion. The service validates a bounded schema, normalizes routes, pseudonymizes source identifiers, and deduplicates events. Structured rules and compatible application models score fixed-duration UTC windows. Alerts show threshold and historical context. Analysts can record feedback, attach alerts to incidents, and export reports within their workspace. Owners can turn explicitly reviewed evidence into a new dataset.

## Requirements inventory

Each numbered item maps to the source specification. Partial means the core capability is present with some requested behaviors outstanding. Completed and verified means the core requirement was implemented and directly checked. Verification pending marks items whose final repository or document review remains. The requirements overlap, so the counts provide an item-by-item status and do not weight coverage by effort.

| # | Requirement | Status | Implementation and limitations |
| --- | --- | --- | --- |
| 1 | Mission | Partial | Operational detection vertical slice with supervised and unsupervised experiments. |
| 2 | Hardware | Partial | CPU-only, bounded ingestion and data limits. Single in-process training worker. |
| 3 | Technology | Partial | React, Vite, Tailwind, React Router, TanStack Query, Radix, Recharts, React Hook Form, Zod, FastAPI, SQLAlchemy, Alembic and PostgreSQL. TanStack Table integration remains open. |
| 4 | Architecture | Partial | Modular monolith with separate identity, monitoring, evaluation, normalization and operations code. Some operations share the API module. |
| 5 | Public website | Partial | Homepage, interactive labeled simulation, integration links, FAQ and account entry. |
| 6 | Visual identity | Completed and verified | Original mark, theme tokens and light and dark modes. |
| 7 | Authentication and roles | Partial | Registration, login, logout, recovery code reset, profile, password changes and sessions. Email verification, TOTP and a platform administrator role remain open. |
| 8 | Applications | Partial | Create, edit and archive, keys, counts and last event. Application URL and per-app notification preferences remain open. |
| 9 | Integration | Completed and verified | Scoped credentials, rotation, revoke, bounded payload and examples for three frameworks. |
| 10 | Normalization | Partial | Strict fields, normalized routes, pseudonyms and dataset CSV/JSON import. General free-form log import and quarantine remain open. |
| 11 | Event explorer | Partial | Polling, filters, pagination, details and CSV. Saved filters and exact date ranges remain open. |
| 12 | Features | Completed and verified | Consistent UTC windowing, missing treatment, supervised labels and chronological holdout. |
| 13 | Detection models | Completed and verified | Isolation Forest, statistical baseline, three supervised algorithms and bounded DBSCAN exploration. |
| 14 | Rules | Partial | Editable feature thresholds, application scope, severity and cooldown. Compound predicates and rule notification controls remain open. |
| 15 | Hybrid scoring | Partial | Method and evidence-aware severity, fixed severity weights, grouping and deduplication. Calibrated risk and a broader score blend remain open. |
| 16 | Dataset management | Partial | Schema validation, mapping, immutable experiment snapshots, preview, summary and correlation. Named version lineage and richer visualization remain open. |
| 17 | ML Studio | Partial | Dataset input, training controls, async progress and cooperative cancellation. Live estimator progress and benchmark training in UI remain open. |
| 18 | Evaluation | Completed and verified | Time-based holdout for application windows and complete published test partition for UNSW. |
| 19 | Model comparison | Partial | Filter by pipeline, side-by-side table and model detail. Multi-select chart comparisons remain open. |
| 20 | Explainability | Partial | Rule thresholds, model versions, observed and expected features, tree paths and global importance. SHAP remains deferred. |
| 21 | Model registry | Partial | Evaluated, active and archived versions with explicit activation and rollback. Draft approval workflow remains open. |
| 22 | Model monitoring | Partial | Prediction counts, latency, detector flags and reviewed feedback eligibility. Drift alarms remain open. |
| 23 | Dashboard | Partial | Database-backed application counts, volume, detection counts, errors and incident counts. Additional drilldowns and plots remain open. |
| 24 | Alerts | Partial | Evidence, status, feedback and timeline. Assignment and bulk acknowledgment remain open. |
| 25 | Incidents | Partial | Alert grouping, notes, assignee, stage transitions and resolution. Evidentiary export remains open. |
| 26 | Source activity | Partial | Pseudonymous counts and first and last observed time. Source incident and alert pivots remain open. |
| 27 | Recommendations | Partial | Defensive rule and model review guidance. Rich contextual checklists remain open. |
| 28 | Response | Partial | Manual lifecycle, notes and assignee. Developer notifications and incident export remain open. |
| 29 | Health | Partial | Last event, integration state and timing/error statistics. Configured outbound health checks remain open. |
| 30 | Notifications | Partial | High alert and training event receipts with read state. Preferences, quiet hours and email remain open. |
| 31 | Reports | Partial | Period and application filtering, stored findings, PDF and CSV. Chart-rich and incident-specific report types remain open. |
| 32 | Administration | Partial | Workspace membership, retention, sessions, jobs, notifications and audit. Platform-wide admin remains open. |
| 33 | CRUD experience | Partial | Forms, filtering, responsive tables, details and timeline. Saved views and column configuration remain open. |
| 34 | Command palette | Partial | Keyboard page search and navigation. Cross-entity search and quick create remain open. |
| 35 | Motion | Partial | Public simulation and responsive navigation transitions with reduced motion. Additional requested interactions remain open. |
| 36 | Errors | Partial | Validation, unavailable workspace, endpoint errors and 404. Dedicated per-status pages remain open. |
| 37 | Responsive and accessible | Partial | Form labels, dialogs, focus, mobile navigation and theme. French public and navigation translations only. |
| 38 | Database | Completed and verified | Dedicated PostgreSQL databases, relational tenancy, constraints, migrations and private artifact metadata. |
| 39 | REST API | Completed and verified | Versioned endpoints and OpenAPI for the implemented modules. |
| 40 | Security engineering | Partial | Argon2, strict cookies, origin check, validation, quotas, scoped queries, pseudonyms and authenticated model artifacts. Independent production audit remains open. |
| 41 | Privacy and retention | Partial | Data minimization, access scope, manual retention purge and restricted export. Scheduled cleanup and incident holds remain open. |
| 42 | Audit | Partial | Key changes, reviews, reports, model activation and retention records. Formal append-only database privileges remain open. |
| 43 | Performance | Partial | Bounded work, database indexes and chunked pages. Full long-running load and peak-process profiling remain open. |
| 44 | Demo | Completed and verified | Guarded independent workspace, synthetic applications, detections and real experiment records. |
| 45 | Automated tests | Partial | Focused app and model pipeline tests with browser tests. Coverage remains incomplete. |
| 46 | Functional demonstration | Completed and verified | Owner workflow spans integration, evidence, detection, incident, and report export. |
| 47 | Windows launcher | Completed and verified | Independent cluster and dependency preflight, local health checks and owned process cleanup. |
| 48 | Repository | Completed and verified | Dedicated Git root, ignored secrets, runtime data and binaries, setup instructions and tests. |
| 49 | GitHub | Completed and verified | Local milestones and authorized GitHub repository. |
| 50 | Production preparation | Partial | Deployment and storage guidance. Public deployment and formal review remain open. |
| 51 | Roadmap | Partial | Core connected features across phases are present. Remaining coverage is recorded here. |
| 52 | Screenshots | Partial | Screenshots generated from actual demo interfaces where browser verification passes. |
| 53 | Final report | Completed and verified | Current feature inventory, measurements, and known limitations. |

Of the 53 requirements, 40 partial (75.5%), 13 completed and verified (24.5%). This is the count in each status divided by 53.

## Data provenance and deployment

Synthetic events contain fictional application and source identities. Public benchmark data remains in the network research pipeline. Real integrations use independently scoped workspaces and require owner authorization. The public benchmark records in the demo use the academic dataset terms documented in the ML guide.

[Reproduction and citation details](ML.md) · [Integration instructions](INTEGRATION.md) · [Windows setup and daily usage](../README.md) · [Production guidance](../SECURITY.md)

## Measured evaluations

### Application behavior

The PostgreSQL demonstration stores 51,000 generated events, 41 real detections, three incidents and seven application model versions. The one-CPU-worker seed run took 33.55 seconds including generation, persistence, fitting and held-out scoring. The demo deploys Isolation Forest as an unsupervised investigation aid. Three active application artifacts are preloaded when the API starts. The supervised models remain available for comparison.

Every application in this run contributed 155 chronological held-out windows. Window features are defined in the ML guide. For supervised algorithms, the table reports the binary security decision for comparability. Model detail also stores multiclass evaluation. FPR and FNR are calculated from labeled normal and unusual test windows.

| Application and model | Accuracy | Precision | Recall | F1 | FPR | FNR | TN / FP / FN / TP | Benign spikes flagged | Train seconds | Inference ms/window | Bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: |
| LifeOS Sandbox ? statistical | 92.26% | 0.00% | 0.00% | 0.00% | 0.69% | 100.00% | 143 / 1 / 11 / 0 | 0/18 | 0.010 | 0.0014 | 1,334 |
| LifeOS Sandbox ? isolation forest | 92.90% | 50.00% | 27.27% | 35.29% | 2.08% | 72.73% | 141 / 3 / 8 / 3 | 1/18 | 0.189 | 0.0786 | 235,755 |
| LifeOS Sandbox ? logistic regression | 90.32% | 41.67% | 90.91% | 57.14% | 9.72% | 9.09% | 130 / 14 / 1 / 10 | 2/18 | 0.021 | 0.0052 | 2,775 |
| LifeOS Sandbox ? random forest | 96.77% | 100.00% | 54.55% | 70.59% | 0.00% | 45.45% | 144 / 0 / 5 / 6 | 0/18 | 0.207 | 0.1363 | 120,959 |
| LifeOS Sandbox ? decision tree | 96.13% | 66.67% | 90.91% | 76.92% | 3.47% | 9.09% | 139 / 5 / 1 / 10 | 1/18 | 0.011 | 0.0040 | 3,362 |
| AutoSphere Sandbox ? isolation forest | 90.32% | 50.00% | 40.00% | 44.44% | 4.29% | 60.00% | 134 / 6 / 9 / 6 | 2/10 | 0.177 | 0.0659 | 233,193 |
| Portfolio Sandbox ? isolation forest | 87.10% | 25.00% | 21.43% | 23.08% | 6.38% | 78.57% | 132 / 9 / 11 / 3 | 4/20 | 0.168 | 0.0791 | 246,095 |

The LifeOS synthetic held-out rules achieved 15.38% binary F1. Isolation Forest scored 35.29% F1 and missed 8 of 11 suspicious windows. The statistical model identified none of the 11 at its configured percentile threshold. The decision tree scored 76.92% F1 and flagged 1 of 18 legitimate spikes. Only 11 suspicious test windows makes those rates sensitive to individual windows. Detector performance on authorized live applications remains unmeasured.

### UNSW-NB15 network-flow benchmark

The observed files contained 82,332 training rows and 175,341 test rows. The fitting process dropped 8,542 training records whose predictor vectors also occur in the test file, deduplicated training predictors and sampled 50,000 candidates. The final split was 40,000 fitting rows and 10,000 validation rows. The fitting classes were 25,616 normal and 14,384 intrusion. The full published test partition held 56,000 normal, 119,341 intrusion, and 74,301 duplicate predictor entries. Repeated test rows can overweight particular patterns.

Random Forest had the lowest mean of the two error rates on validation. Its 64 trees use depth 12 and at least five samples per leaf. The baseline Decision Tree uses depth 9 and eight samples per leaf. Logistic Regression uses its native L2 regularization with default C of 1. All three classifiers use balanced class weights and seed 42.

| Model | Accuracy | Precision | Recall | F1 | FPR | FNR | TN / FP / FN / TP | Train seconds | Inference ms/flow | Bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: |
| Logistic Regression | 88.76% | 96.00% | 87.12% | 91.34% | 7.73% | 12.88% | 51669 / 4331 / 15376 / 103965 | 2.088 | 0.0070 | 4,922 |
| Decision Tree | 77.28% | 98.38% | 67.73% | 80.23% | 2.37% | 32.27% | 54671 / 1329 / 38508 / 80833 | 2.102 | 0.0037 | 12,901 |
| Random Forest | 90.40% | 98.51% | 87.21% | 92.52% | 2.81% | 12.79% | 54428 / 1572 / 15264 / 104077 | 10.154 | 0.0084 | 1,305,769 |

The Random Forest missed 15,264 labeled intrusion flows and flagged 1,572 normal flows. Test measurements cover the benchmark distribution. Its extracted flow features and laboratory capture conditions differ from application telemetry or a production network. A separate persisted-artifact check scored 82,332 already acquired flow records without training. That check exercises loading and inference.

### LogHub exploration

The official Apache structured sample contains 2,000 rows. Its severity counts were 1,405 notice and 595 error. We inspected the schema and counted severity locally. Severity is a log property and provides no security ground truth. The sample stays outside the application-event training corpus. The raw CSV contains message text and remains in an ignored directory. [Official Apache sample](https://github.com/logpai/loghub/tree/master/Apache)

### Resource measurements

- Overview API median 60.3 ms, p95 85.1 ms.
- First event page API median 28.8 ms, p95 32.2 ms.
- Model registry API median 8.2 ms, p95 10.6 ms.

The API numbers use 12 sequential in-process requests per endpoint against local PostgreSQL. Application process RSS was 203 MiB after the request loop. CPU time during the loop was 33.2% of one core for the Python process, excluding database time. Application training snapshots ranged from 363 to 368 MiB RSS. Network training snapshots ranged from 350 to 354 MiB RSS. They are process samples and include interpreter, data, libraries, and earlier allocations. Peak RSS and sustained ingestion throughput remain unmeasured.

The production bundle?s largest JavaScript chunks were about 443?446 kB uncompressed and 128?140 kB gzip. Charts and workflow routes load separately from the initial console shell.

## Verification

- Eight Pytest tests passed, including six algorithm subtests. The connected workflow covered credential issuance, duplicate event handling, route redaction, model training and activation, rule and model detections, incident resolution, PDF/CSV export, workspace isolation and tampered artifact rejection.
- Two Vitest tests and nine Playwright tests passed. Chrome covered widths from 320 to 1,600 px, demo navigation, evaluation details, account registration, application credential issuance, theme switching, and the command palette. Browser screenshots use an isolated 3,600-event fixture with fitted models. The provided local PostgreSQL demo holds 51,000 events and additionally includes public benchmark results.
- Ruff, TypeScript, ESLint, production build and Python dependency compatibility checks passed.
- The Windows launcher successfully connected to both migrated PostgreSQL databases, started the backend and Vite on loopback, reached readiness and shut them down. Additional checks preserved a conflicting test listener and returned a clear error for missing configuration.
- A PostgreSQL-specific dashboard query failure surfaced after SQLite tests passed. Grouping by the selected UTC date alias resolved it. The 51,000-event API check verified the revised query on PostgreSQL.
- Starlette emitted an httpx TestClient deprecation warning. The build emitted warnings from dependency annotations. Neither prevented verification.

[Portfolio cover](../sentinel-ai.png) ? [Screenshot collection](screenshots/) ? [Dashboard](screenshots/security-dashboard.png) ? [Application confusion matrix](screenshots/confusion-matrix.png)
