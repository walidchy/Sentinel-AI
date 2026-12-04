# Sentinel AI final report

Verified application revision `7dce55899cb11deca5b34d68e4c9cc1ff5c19f4e`. This continuation records measured improvements and open requirements. The 53-item specification remains in progress.

## Scope and architecture

Sentinel AI is a local application monitoring and defensive ML platform. The React console uses a versioned FastAPI API. The modular monolith stores workspace identity, application metadata, sanitized events, experiments and investigation records in PostgreSQL. Independent PostgreSQL databases and roles isolate demonstration content from registered workspaces. Alembic applies the initial relational schema. Joblib files live outside the database, with their integrity signatures and model metadata recorded in PostgreSQL.

An application key authenticates event ingestion. The service validates a bounded schema, normalizes routes, pseudonymizes source identifiers, and deduplicates events. Structured rules and compatible application models score fixed-duration UTC windows. Alerts show threshold and historical context. Analysts can record feedback, attach alerts to incidents, and export reports within their workspace. Owners can turn explicitly reviewed evidence into a new dataset.

## Requirements inventory

Each numbered item maps to the source specification. Partial means the core capability is present with some requested behaviors outstanding. Completed and verified means the core requirement was implemented and directly checked. The requirements overlap, so the counts provide an item-by-item status and do not weight coverage by effort.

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
| 9 | Integration | Completed and verified | Scoped credentials, rotation, revoke, bounded payload and retry-limited asynchronous examples for Laravel, Express and FastAPI. |
| 10 | Normalization | Partial | Strict fields, normalized routes, pseudonyms and validated CSV/JSON imports for events and datasets. Free-form log ingestion and quarantine remain open. |
| 11 | Event explorer | Partial | Scoped live stream, polling fallback, exact date filters, one saved browser view per account and workspace, and filtered exports. |
| 12 | Features | Completed and verified | Consistent UTC windowing, missing treatment, supervised labels and chronological holdout. |
| 13 | Detection models | Completed and verified | Isolation Forest, statistical baseline, three supervised algorithms and bounded DBSCAN exploration. |
| 14 | Rules | Partial | Editable thresholds, application scope, severity and cooldown. Compound predicates and per-rule notification policy remain open. |
| 15 | Hybrid scoring | Partial | Validation-selected blend of contextual statistics, rules, Isolation Forest and Extra Trees in the demo. Calibrated production risk and broader analyst feedback correlation remain open. |
| 16 | Dataset management | Partial | Schema validation, mapping, version lineage, histograms, class counts, correlations and immutable snapshots. Broader dataset provenance workflows remain open. |
| 17 | ML Studio | Partial | Dataset and algorithm controls, worker stages, cooperative cancellation, experiment history, operating curves and thresholds. Estimator-level interruption and in-UI benchmark runs remain open. |
| 18 | Evaluation | Partial | Independent synthetic cohorts, validation-only model selection, operating curves and corrected published UNSW split. Separate external validation remains open. |
| 19 | Model comparison | Partial | Pipeline filtering, metric bars for up to four experiments, split labels, and experiment details. |
| 20 | Explainability | Partial | Rule thresholds, model versions, observed and expected features, tree paths and global importance. SHAP remains deferred. |
| 21 | Model registry | Partial | Evaluated, active and archived versions with explicit activation and rollback. Draft approval workflow remains open. |
| 22 | Model monitoring | Partial | Prediction counts, latency and heuristic feature/flag-rate shift warnings from up to 100 distinct windows. Label-based quality drift remains open. |
| 23 | Dashboard | Partial | Database-backed application counts, volume, detection counts, errors and incident counts. Additional drilldowns and plots remain open. |
| 24 | Alerts | Partial | Evidence, status, feedback, analyst assignment, bulk acknowledgment and audit trails. |
| 25 | Incidents | Partial | Alert grouping, evidence, notes and timelines, stage transitions and incident PDF export. Recorded evidence holds remain open. |
| 26 | Source activity | Partial | Pseudonymous counts and first and last observed time. Source incident and alert pivots remain open. |
| 27 | Recommendations | Partial | Defensive rule and model review guidance. Rich contextual checklists remain open. |
| 28 | Response | Partial | Manual lifecycle, notes and assignee. Developer notifications and incident export remain open. |
| 29 | Health | Partial | Last event, credential state, one-hour telemetry freshness and timing/error statistics. Active health probes remain open. |
| 30 | Notifications | Partial | Workspace severity floor and UTC quiet hours for alert notifications. Delivery is in-app. Email remains open. |
| 31 | Reports | Partial | Period and application filtering, stored findings, PDF and CSV. Chart-rich and incident-specific report types remain open. |
| 32 | Administration | Partial | Workspace membership, retention, sessions, jobs, notifications and audit. Platform-wide admin remains open. |
| 33 | CRUD experience | Partial | Forms, filtering, responsive tables, details and timeline. Saved views and column configuration remain open. |
| 34 | Command palette | Partial | Keyboard page search and navigation. Cross-entity search and quick create remain open. |
| 35 | Motion | Partial | Public simulation and responsive navigation transitions with reduced motion. Additional requested interactions remain open. |
| 36 | Errors | Partial | Dedicated workspace states for 401, 403, 500, 503, network failure and offline, plus a standalone 404. Page-level recovery coverage remains partial. |
| 37 | Responsive and accessible | Partial | Form labels, dialogs, focus, mobile navigation and theme. French public and navigation translations only. |
| 38 | Database | Completed and verified | Dedicated PostgreSQL databases, relational tenancy, constraints, migrations and private artifact metadata. |
| 39 | REST API | Completed and verified | Versioned endpoints and OpenAPI for the implemented modules. |
| 40 | Security engineering | Partial | Argon2, strict cookies, origin check, validation, quotas, scoped queries, pseudonyms and authenticated model artifacts. Independent production audit remains open. |
| 41 | Privacy and retention | Partial | Data minimization, restricted export, and owner-enabled manual or scheduled bounded retention cleanup. Incident holds remain open. |
| 42 | Audit | Partial | Key changes, reviews, reports, model activation and retention records. Formal append-only database privileges remain open. |
| 43 | Performance | Partial | Bounded work, database indexes, sampled training peak RSS, and local HTTP measurements. Sustained load and query plan profiling remain open. |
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

Of the 53 requirements, 41 partial (77.4%), 12 completed and verified (22.6%). This is the count in each status divided by 53.

## Data provenance and deployment

Synthetic events contain fictional application and source identities. Public benchmark data remains in the network research pipeline. Real integrations use independently scoped workspaces and require owner authorization. The public benchmark records in the demo use the academic dataset terms documented in the ML guide. Signed artifacts stay in the private runtime directory. The Windows launcher reloads the active models from disk.

[Reproduction and citation details](ML.md) · [Integration instructions](INTEGRATION.md) · [Windows setup and daily usage](../README.md) · [Production guidance](../SECURITY.md)

## Measured evaluations

### Original application trials

The PostgreSQL demonstration stores 51,000 generated events, 41 real detections, three incidents and seven application model versions. The one-CPU-worker seed run took 33.55 seconds including generation, persistence, fitting and held-out scoring. The original demo used Isolation Forest as an unsupervised investigation aid. Historical alerts still identify their original detectors. The independent cohort study supersedes those active versions. The supervised models remain available for comparison.

Every application in this run contributed 155 chronological held-out windows. Window features are defined in the ML guide. For supervised algorithms, the table reports the binary security decision for comparability. Model detail also stores multiclass evaluation. FPR and FNR are calculated from labeled normal and unusual test windows.

| Application and model | Accuracy | Precision | Recall | F1 | FPR | FNR | TN / FP / FN / TP | Benign spikes flagged | Train seconds | Inference ms/window | Bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: |
| LifeOS Sandbox · statistical | 92.26% | 0.00% | 0.00% | 0.00% | 0.69% | 100.00% | 143 / 1 / 11 / 0 | 0/18 | 0.010 | 0.0014 | 1,334 |
| LifeOS Sandbox · isolation forest | 92.90% | 50.00% | 27.27% | 35.29% | 2.08% | 72.73% | 141 / 3 / 8 / 3 | 1/18 | 0.189 | 0.0786 | 235,755 |
| LifeOS Sandbox · logistic regression | 90.32% | 41.67% | 90.91% | 57.14% | 9.72% | 9.09% | 130 / 14 / 1 / 10 | 2/18 | 0.021 | 0.0052 | 2,775 |
| LifeOS Sandbox · random forest | 96.77% | 100.00% | 54.55% | 70.59% | 0.00% | 45.45% | 144 / 0 / 5 / 6 | 0/18 | 0.207 | 0.1363 | 120,959 |
| LifeOS Sandbox · decision tree | 96.13% | 66.67% | 90.91% | 76.92% | 3.47% | 9.09% | 139 / 5 / 1 / 10 | 1/18 | 0.011 | 0.0040 | 3,362 |
| AutoSphere Sandbox · isolation forest | 90.32% | 50.00% | 40.00% | 44.44% | 4.29% | 60.00% | 134 / 6 / 9 / 6 | 2/10 | 0.177 | 0.0659 | 233,193 |
| Portfolio Sandbox · isolation forest | 87.10% | 25.00% | 21.43% | 23.08% | 6.38% | 78.57% | 132 / 9 / 11 / 3 | 4/20 | 0.168 | 0.0791 | 246,095 |

The LifeOS synthetic held-out rules achieved 15.38% binary F1. Isolation Forest scored 35.29% F1 and missed 8 of 11 suspicious windows. The statistical model identified none of the 11 at its configured percentile threshold. The decision tree scored 76.92% F1 and flagged 1 of 18 legitimate spikes. Only 11 suspicious test windows makes those rates sensitive to individual windows. Detector performance on authorized live applications remains unmeasured.

### Independent synthetic application cohorts

Each application trained on its own windows using 51,000 generated fit events across the three applications. Separate seeds produced 30,000 validation and 35,000 evaluation events. The test sets contained 434 LifeOS windows, 434 AutoSphere windows and 433 Portfolio windows. The registry stores full operating curves, threshold sensitivity, examples of false positives and misses, and breakdowns by synthetic scenario.

| Application | Method | Precision | Recall | F1 | FPR | Average precision | TN / FP / FN / TP | Benign spikes flagged |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| LifeOS | Contextual Statistical | 0.00% | 0.00% | 0.00% | 0.29% | 35.03% | 345 / 1 / 88 / 0 | 0/38 |
| LifeOS | Structured Rules | 47.06% | 18.18% | 26.23% | 5.20% | 38.69% | 328 / 18 / 72 / 16 | 4/38 |
| LifeOS | Isolation Forest | 68.29% | 31.82% | 43.41% | 3.76% | 58.72% | 333 / 13 / 60 / 28 | 1/38 |
| LifeOS | Extra Trees **(active)** | 81.25% | 73.86% | 77.38% | 4.34% | 81.43% | 331 / 15 / 23 / 65 | 0/38 |
| LifeOS | Validated Hybrid | 84.38% | 61.36% | 71.05% | 2.89% | 77.87% | 336 / 10 / 34 / 54 | 1/38 |
| AutoSphere | Contextual Statistical | 0.00% | 0.00% | 0.00% | 0.00% | 30.90% | 354 / 0 / 80 / 0 | 0/53 |
| AutoSphere | Structured Rules | 57.63% | 42.50% | 48.92% | 7.06% | 53.46% | 329 / 25 / 46 / 34 | 11/53 |
| AutoSphere | Isolation Forest | 63.89% | 28.75% | 39.66% | 3.67% | 55.18% | 341 / 13 / 57 / 23 | 1/53 |
| AutoSphere | Extra Trees **(active)** | 80.00% | 75.00% | 77.42% | 4.24% | 85.65% | 339 / 15 / 20 / 60 | 1/53 |
| AutoSphere | Validated Hybrid | 82.09% | 68.75% | 74.83% | 3.39% | 84.68% | 342 / 12 / 25 / 55 | 2/53 |
| Portfolio | Contextual Statistical | 0.00% | 0.00% | 0.00% | 0.57% | 30.46% | 346 / 2 / 85 / 0 | 0/43 |
| Portfolio | Structured Rules | 52.00% | 15.29% | 23.64% | 3.45% | 35.95% | 336 / 12 / 72 / 13 | 2/43 |
| Portfolio | Isolation Forest | 61.90% | 30.59% | 40.94% | 4.60% | 60.20% | 332 / 16 / 59 / 26 | 5/43 |
| Portfolio | Extra Trees | 88.06% | 69.41% | 77.63% | 2.30% | 86.35% | 340 / 8 / 26 / 59 | 0/43 |
| Portfolio | Validated Hybrid **(active)** | 75.00% | 70.59% | 72.73% | 5.75% | 81.47% | 328 / 20 / 25 / 60 | 1/43 |

Extra Trees won validation for LifeOS and AutoSphere. The hybrid won validation for Portfolio. The three selected artifacts flagged 0 of 38, 1 of 53 and 1 of 43 legitimate spikes, respectively. Portfolio exceeded the validation false-positive budget on evaluation. Isolation Forest recall improved from the original 27.27% to 31.82% for LifeOS and from 21.43% to 30.59% for Portfolio, while AutoSphere decreased from 40.00% to 28.75%. Comparisons use different generator cohorts and support descriptive comparison only. The normal-only model struggled because unusual windows overlap with ordinary login failures, busy periods and maintenance. The supervised models depend on the assumptions built into the generator. Production effectiveness still requires independently labeled, authorized application telemetry.

| Active synthetic model | Shared fit seconds | Inference ms/window | Sampled peak MiB | Artifact bytes |
| --- | ---: | ---: | ---: | ---: |
| LifeOS Sandbox · Extra Trees | 0.132 | 0.0095 | 292.4 | 338,510 |
| AutoSphere Sandbox · Extra Trees | 0.133 | 0.0104 | 297.1 | 333,153 |
| Portfolio Sandbox · Validated Hybrid | 0.132 | 0.0219 | 298.9 | 612,512 |

### Corrected UNSW-NB15 evaluation

The previous benchmark followed the mirror filenames and reversed the roles documented by UNSW. The 175,341 development records include 56,000 normal and 119,341 intrusion flows. The 82,332 evaluation records include 37,000 normal and 45,332 intrusion flows. Both inputs have 45 columns. Full rows have unique IDs, yet excluding the ID exposes 67,601 duplicate development rows and 26,387 duplicate evaluation rows. With only the 40 retained predictors, those counts rise to 74,301 and 28,386. There are 229 development predictor groups with conflicting labels and six in evaluation. A total of 8,542 evaluation records share predictor vectors with the full development file. The complete evaluation maintains those flows and duplicates. [UNSW dataset and terms](https://research.unsw.edu.au/projects/unsw-nb15-dataset) · [Pinned file hashes and preprocessing](ML.md)

The Random Forest was selected by balanced error on the 10,000 validation flows before the evaluation partition was opened in the corrected run. The archived 92.52% accuracy in the reversed experiment describes a different evaluation partition and a superseded protocol.

| Classifier | Split | Accuracy | Precision | Recall | F1 | FPR | FNR | TN / FP / FN / TP | Fit seconds |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| Logistic Regression | Validation | 90.21% | 84.35% | 98.11% | 90.71% | 17.30% | 1.89% | 4241 / 887 / 92 / 4780 | 1.044 |
| Decision Tree | Validation | 90.84% | 87.14% | 95.26% | 91.02% | 13.36% | 4.74% | 4443 / 685 / 231 / 4641 | 0.976 |
| Random Forest | Validation | 91.57% | 86.54% | 97.93% | 91.88% | 14.47% | 2.07% | 4386 / 742 / 101 / 4771 | 6.778 |
| Random Forest | Full evaluation | 83.88% | 77.50% | 99.65% | 87.19% | 35.44% | 0.35% | 23886 / 13114 / 160 / 45172 | 6.778 |

The Random Forest reaches 98.43% average precision across thresholds on the full test. At its frozen threshold it flagged 13,114 normal flows and missed 160 intrusion flows. It used 391.4 MiB sampled peak process RSS, scored batches at 0.0069 ms per flow and occupies 1,060,961 bytes on disk.

The 8,053-flow slice excludes predictors present in either the corrected development pool or the reconstructed legacy development pool. Its F1 was 91.95% and its false-positive rate was 37.72%, with 957 normal flows flagged and seven intrusions missed. The smaller file supplied some of the original development data. A new independent capture remains necessary for a genuinely untouched evaluation. The UNSW flow classifiers appear in the network benchmark registry and use pre-extracted compatible flow features.

### LogHub exploration

The official Apache structured sample contains 2,000 rows. Its severity counts were 1,405 notice and 595 error. We inspected the schema and counted severity locally. Severity is a log property and provides no security ground truth. The sample stays outside the application-event training corpus. The raw CSV contains message text and remains in an ignored directory. [Official Apache sample](https://github.com/logpai/loghub/tree/master/Apache)

### Resource measurements

Twenty sequential loopback HTTP requests per endpoint passed through Vite to FastAPI and the PostgreSQL demo. Overview latency was 78.6 ms median and 85.3 ms p95. The first event page took 46.1 ms median and 52.2 ms p95. The model registry took 63.1 ms median and 68.6 ms p95.

The summed resident memory of the Python launcher and API, Node, esbuild and private PostgreSQL processes was 674.2 MiB. This sum can count shared pages multiple times and excludes Chrome. Fitting used one estimator worker, with sampled process CPU near one logical core. A short PostgreSQL profiling transaction processed 2,000 authorized synthetic events in ten batches with rule evaluation enabled. The measured service path handled about 6,449 events per second, with 29.5 ms median per batch. The transaction was rolled back. This isolates ingestion and excludes network overhead and commit time. A bounded 51-row query had a 0.156 ms PostgreSQL execution time using the `ix_event_time` index. Sustained ingestion and Chrome memory remain unmeasured.

The largest production JavaScript chunks were about 512 kB and 444 kB uncompressed, or 145 kB and 141 kB gzip. The console routes are lazy-loaded, and Vite warned that the larger chunk exceeds its default size target.

## Verification

- Eight Pytest tests and eight subtests exercised credential issuance and rotation, duplicate event handling, route redaction, exact-date filtering and CSV, alert assignment and acknowledgment, training and model activation, incident evidence PDFs, scheduled retention, workspace isolation and rejection of unsigned model files.
- Two Vitest tests and nine Playwright tests covered the browser workflows. Browser verification included 320–1,600 px widths, desktop and mobile navigation, dark and light themes, live event delivery, saved filters and measured model details. Screenshots use an isolated 51,000-event demonstration database and fitted independent-cohort models.
- Ruff, TypeScript, ESLint, production build and Python dependency checks passed. Starlette reported its existing TestClient deprecation. Vite emitted dependency annotation and chunk size warnings.
- The Windows launcher passed the startup smoke test against both migrated PostgreSQL databases with the active models. The profiling wrapper's console signal did not shut down its detached services. Those profiling processes were identified and stopped, and the standard smoke test then passed again.

[Portfolio cover](../sentinel-ai.png) · [Screenshot collection](screenshots/) · [Dashboard](screenshots/security-dashboard.png) · [Application confusion matrix](screenshots/confusion-matrix.png)

## Remaining production work

Validate performance on a fresh network corpus and on authorized application data with independent analyst labels. Operational work includes sustained throughput profiling, an independent security review, advanced role and permission coverage, incident evidence holds, and stronger approval and model-monitoring workflows. The numbered inventory documents the remaining product and interface gaps.
