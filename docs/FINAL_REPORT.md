# Sentinel AI final report

Verified application revision `2e6d2755b0e201a5e9a202829ecf14bdb1669e03`. The essential local workflows pass browser verification on the HP laptop. The prototype is ready for academic demonstration and portfolio review. Production validation remains a separate requirement.

## Scope and architecture

Sentinel AI is a local application monitoring and defensive ML platform. The React console uses a versioned FastAPI API. The modular monolith stores workspace identity, application metadata, sanitized events, experiments and investigation records in PostgreSQL. Independent PostgreSQL databases and roles isolate demonstration content from registered workspaces. Alembic applies the initial relational schema. Joblib files live outside the database, with their integrity signatures and model metadata recorded in PostgreSQL.

An application key authenticates event ingestion. The service validates a bounded schema, normalizes routes, pseudonymizes source identifiers, and deduplicates events. Structured rules and compatible application models score fixed-duration UTC windows. Alerts show threshold and historical context. Analysts can record feedback, attach alerts to incidents, and export reports within their workspace. Owners can turn explicitly reviewed evidence into a new dataset.

## Requirements inventory

Each numbered item maps to the source specification. Partial means the core capability is present with some requested behaviors outstanding. Completed and verified means the core requirement was implemented and directly checked. The requirements overlap, so the counts provide an item-by-item status and do not weight coverage by effort.

| # | Requirement | Status | Implementation and limitations |
| --- | --- | --- | --- |
| 1 | Mission | Partial | Operational detection vertical slice with supervised and unsupervised experiments. |
| 2 | Hardware | Partial | CPU-only, bounded ingestion and data limits. Single in-process training worker. |
| 3 | Technology | Partial | React, Vite, Tailwind, React Router, TanStack Query and Table, Radix, Recharts, React Hook Form, Zod, FastAPI, SQLAlchemy, Alembic and PostgreSQL. Verify remaining tooling requirements against the original brief. |
| 4 | Architecture | Partial | Modular monolith with separate identity, monitoring, evaluation, normalization and operations code. Some operations share the API module. |
| 5 | Public website | Partial | Bilingual public product page with a 24-hour watch of a stored synthetic week, an interactive synthetic stream, measured results, integration code and views of the rendered console. A documentation page lists the event fields, limits and responses. |
| 6 | Visual identity | Completed and verified | Original mark, theme tokens and light and dark modes. |
| 7 | Authentication and roles | Partial | Registration, sign-in, recovery codes, password changes, scoped roles, session listing and bulk revocation. TOTP and email verification remain production work. |
| 8 | Applications | Partial | Registration, editing, archive and restore, scoped credential lifecycle, telemetry health and onboarding smoke event. Per-app role grants remain open. |
| 9 | Integration | Completed and verified | Scoped credentials, rotation, revoke, bounded payload and retry-limited asynchronous examples for Laravel, Express and FastAPI. |
| 10 | Normalization | Partial | Normalized routes, pseudonyms, bounded structured imports, schema and column checks, and rejection of conflicting duplicate rows. Quarantine and free-form normalization remain open. |
| 11 | Event explorer | Completed and verified | Live stream with polling fallback, exact local-time input, advanced filters, named server-side views, configurable columns, pagination, evidence drawer, event timeline and authorized CSV export. |
| 12 | Features | Completed and verified | Consistent UTC windowing, missing treatment, supervised labels and chronological holdout. |
| 13 | Detection models | Completed and verified | Application statistical and supervised detectors, Isolation Forest, and bounded DBSCAN exploration. The separate flow study also compares Extra Trees and HistGradientBoosting. |
| 14 | Rules | Partial | Compound any/all rules, two comparison operators, per-rule notification controls and observed predicate evidence. Broader rule families and dry-run tools remain open. |
| 15 | Hybrid scoring | Partial | Validation-selected blend of contextual statistics, rules, Isolation Forest and Extra Trees in the demo. Calibrated production risk and broader analyst feedback correlation remain open. |
| 16 | Dataset management | Completed and verified | Mapped CSV/JSON imports, conflicts and duplicate analysis, summaries, class distribution, feature types and correlations, version history, archive/restore, guarded deletion and eligibility checks. Public flow studies use a separate pipeline. |
| 17 | ML Studio | Partial | CPU training with actual stages, job history and cancellation, validation views, dataset lineage and deployment controls. Fine-grained estimator progress remains open. |
| 18 | Evaluation | Partial | Grouped network development validation with frozen thresholds, same-window synthetic application comparisons and experimental transfer research. Production labels and broader independent verification remain open. |
| 19 | Model comparison | Completed and verified | Interactive metric and configuration comparison covers algorithm, dataset lineage, predictors, training parameters, evaluation and deployed state. |
| 20 | Explainability | Partial | Rule thresholds, model versions, observed and expected features, tree paths and global importance. SHAP remains deferred. |
| 21 | Model registry | Partial | Signed artifacts, owner approval, activation and rollback. Dataset lineage, features, parameters and evaluation are inspectable. Independent approver separation and an editable model draft stage remain open. |
| 22 | Model monitoring | Partial | Active-model health with distinct sampled windows, inference time, feature shift and flag-rate warnings. Calibration and label-based degradation estimates remain open. |
| 23 | Dashboard | Partial | Hourly and daily backed event volume, a 24-hour watch, a heat map of failed responses, the routes with most failures, operations metrics, alert and incident queues and application filters. Additional production drilldowns remain open. |
| 24 | Alerts | Partial | Evidence, status, feedback, analyst assignment, compound predicate results, bulk acknowledgment and audit trails. Broader correlation remains open. |
| 25 | Incidents | Completed and verified | Scoped incident lifecycle, analyst assignment, time bounds, affected applications, resolution notes, linked alerts and retained evidence snapshots with export and owner release. |
| 26 | Source activity | Partial | Pseudonymous counts and first and last observed time. Source incident and alert pivots remain open. |
| 27 | Recommendations | Partial | Defensive rule and model review guidance. Rich contextual checklists remain open. |
| 28 | Response | Partial | Manual lifecycle, notes and assignee. Developer notifications and incident export remain open. |
| 29 | Health | Partial | Last event, credential state, one-hour telemetry freshness and timing/error statistics. Active health probes remain open. |
| 30 | Notifications | Partial | In-app alert and training notifications, read state, severity floor, UTC quiet hours and per-rule controls. Email and wider operational notification coverage remain open. |
| 31 | Reports | Partial | Workspace and application reports, stored findings, localized PDF and CSV labels, and incident evidence PDFs. Broader templates remain open. |
| 32 | Administration | Partial | Owner administration for membership, workspace naming and switching, session revocation, alerts policy, retention, credential management and audit. Platform-wide administration remains open. |
| 33 | CRUD experience | Partial | Forms, named saved views, selectable event columns, responsive tables, details and timeline. Cross-module saved views and richer editing controls remain open. |
| 34 | Command palette | Completed and verified | Keyboard navigation, permission-scoped global search, quick incident and application creation, and appearance switching. |
| 35 | Motion | Partial | Opening mark, startup indicator, the sweep of the watch, streamed event highlights, training stages, data skeletons, drawer transitions and action feedback with reduced motion. Additional requested motion across workflows remains open. |
| 36 | Errors | Partial | Responsive branded 401, 403, 404, 500, 503 and offline states and localized endpoint errors. Coverage of every requested status and recovery action remains open. |
| 37 | Responsive and accessible | Partial | Verified responsive English and French workflows, accessible navigation, labeled forms and localized report controls. Historical model narratives and analyst notes retain their source language. A formal accessibility audit remains open. |
| 38 | Database | Completed and verified | Dedicated PostgreSQL databases, relational tenancy, constraints, migrations and private artifact metadata. |
| 39 | REST API | Completed and verified | Versioned endpoints and OpenAPI for the implemented modules. |
| 40 | Security engineering | Partial | Workspace-scoped authorization, strict cookies, auth throttling, credential rotation, replay deduplication, upload validation, bounded body handling and signed model loading. Independent production audit remains open. |
| 41 | Privacy and retention | Partial | Retention preview, audited bounded scheduled and manual cleanup, independently retained sanitized incident snapshots and owner release. Enterprise legal-hold policy remains open. |
| 42 | Audit | Partial | Key changes, reviews, reports, model activation and retention records. Formal append-only database privileges remain open. |
| 43 | Performance | Partial | Measured one-core fitting, local service RSS/latency, bounded event and record queries and a short ingestion profile. Sustained production workloads remain open. |
| 44 | Demo | Completed and verified | Guarded independent workspace, synthetic applications, detections and real experiment records. |
| 45 | Automated tests | Partial | Backend and rendered Chrome coverage of essential local workflows. Exhaustive concurrency, browser and adversarial testing remain open. |
| 46 | Functional demonstration | Completed and verified | Browser-verified owner workflow from login and app integration through dataset import, training, approval, alert review, incident resolution, exports and administration. |
| 47 | Windows launcher | Completed and verified | Cold Windows launch opens the default browser, preloads signed active models, rejects port conflicts, and stops owned services on console shutdown. |
| 48 | Repository | Completed and verified | Dedicated Git root, ignored secrets, runtime data and binaries, setup instructions and tests. |
| 49 | GitHub | Completed and verified | Local milestones and authorized GitHub repository. |
| 50 | Production preparation | Partial | Deployment and storage guidance. Public deployment and formal review remain open. |
| 51 | Roadmap | Partial | Core connected features across phases are present. Remaining coverage is recorded here. |
| 52 | Screenshots | Completed and verified | Rendered synthetic screenshots include public, desktop and mobile views, rule editing, dataset analysis, model evidence, administration, and the main application cover. |
| 53 | Final report | Completed and verified | Current feature inventory, measurements, and known limitations. |

Of the 53 requirements, 18 are completed and verified and 35 are partial. Dataset management, incident management, and portfolio evidence passed the completion checks in this delivery. The count fell from 13 to 12 at `a06a3b5` because requirement 18 was reclassified after the reversed UNSW partitions were identified. The results previously counted as complete depended on that benchmark. The item stays partial while real application labels and independent validation of the 40-feature UNSW model remain open. The event explorer, comparison dashboard and command palette now meet their core requirements.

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

### Same-window comparison of application artifacts

The historical Isolation Forest and current approved artifact were loaded from the signed registry and scored on the same seed-431 evaluation windows. Application names refer to synthetic sandboxes. The measured latency uses one already aggregated window at a time, including the prediction explanation. Real event delivery and five-minute aggregation introduce separate delays.

| Application | Artifact | Precision | Recall | F1 | FPR | FNR | Average precision | TN / FP / FN / TP | Benign spikes flagged | Latency p50 / p95 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| LifeOS | Previous Isolation Forest | 56.00% | 15.91% | 24.78% | 3.18% | 84.09% | 42.37% | 335 / 11 / 74 / 14 | 0/38 | 3.17 / 3.98 |
| LifeOS | Selected Extra Trees | 81.25% | 73.86% | 77.38% | 4.34% | 26.14% | 81.43% | 331 / 15 / 23 / 65 | 0/38 | 2.72 / 3.42 |
| AutoSphere | Previous Isolation Forest | 42.65% | 36.25% | 39.19% | 11.02% | 63.75% | 50.75% | 315 / 39 / 51 / 29 | 12/53 | 3.21 / 4.09 |
| AutoSphere | Selected Extra Trees | 80.00% | 75.00% | 77.42% | 4.24% | 25.00% | 85.65% | 339 / 15 / 20 / 60 | 1/53 | 2.73 / 3.47 |
| Portfolio | Previous Isolation Forest | 40.35% | 27.06% | 32.39% | 9.77% | 72.94% | 39.80% | 314 / 34 / 62 / 23 | 1/43 | 3.18 / 4.00 |
| Portfolio | Selected Validated Hybrid | 75.00% | 70.59% | 72.73% | 5.75% | 29.41% | 81.47% | 328 / 20 / 25 / 60 | 1/43 | 5.70 / 6.87 |


LifeOS gained 51 true detections and generated four additional false alerts, moving FPR from 3.18% to 4.34%. AutoSphere gained 31 detections and reduced false alerts from 39 to 15. Portfolio gained 37 detections and reduced false alerts from 34 to 20. Portfolio's 5.75% evaluation FPR exceeds the 5% validation target. Its hybrid also raised median per-window inference latency from about 3.18 to 5.70 ms. The deployment choice still requires real labeled telemetry to quantify false-alert burden.

### Previous corrected UNSW-NB15 evaluation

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

### Reliability revision of the public UNSW benchmark

The updated benchmark drops 940 development rows from predictor groups with contradictory labels and then deduplicates the remaining predictors. A 50,000-row draw yields 39,966 fitting rows in 639 flow groups and 10,034 validation rows in 168 groups, with zero groups shared. Grouping uses protocol, service, state and fixed log-sized packet and byte bins. Each model fits its encoders and missing-value preprocessing on the fit data. Logistic Regression also applies log scaling and standardization. Candidate configurations cross balanced and unweighted classes with all predictors or a subset omitting capture-context attributes.

For each candidate the frozen threshold maximizes development validation recall under a 10% FPR ceiling. F1 and FPR resolve ties. Only the selected version sees the published test. XGBoost was omitted after the installed Scikit-learn gradient booster completed its strongest trial in under two seconds and gave nearly the same grouped-validation recall as the winner.

| Best configuration per algorithm | Validation threshold | Precision | Recall | F1 | FPR | FNR | Average precision | Fit s | Peak RSS MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Random Forest · unweighted | 0.6587 | 88.08% | 77.78% | 82.61% | 9.94% | 22.22% | 93.58% | 7.00 | 351.8 |
| Extra Trees · balanced | 0.7474 | 86.84% | 69.74% | 77.36% | 9.98% | 30.26% | 89.02% | 5.60 | 364.2 |
| Logistic Regression · balanced | 0.8767 | 82.38% | 49.49% | 61.83% | 10.00% | 50.51% | 72.42% | 1.26 | 363.0 |
| Hist Gradient Boosting · balanced | 0.7207 | 87.99% | 77.53% | 82.43% | 10.00% | 22.47% | 93.66% | 1.86 | 368.0 |

| Published test (82,332 flows) | Threshold | Precision | Recall | F1 | FPR | FNR | Average precision | TN / FP / FN / TP |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Prior Random Forest | 0.5000 | 77.50% | 99.65% | 87.19% | 35.44% | 0.35% | 98.43% | 23886 / 13114 / 160 / 45172 |
| Grouped-validation Random Forest | 0.6587 | 86.64% | 96.60% | 91.35% | 18.25% | 3.40% | 98.46% | 30246 / 6754 / 1542 / 43790 |

The revised model generated 6,360 fewer false positives and missed 1,382 more intrusion flows. FPR exceeded the validation ceiling on the published test, reaching 18.25%. Benign flows with an unspecified service dominate the remaining errors. There were 3,530 false positives among 17,644 TCP FIN flows and 2,106 among 3,497 UDP INT flows with an unspecified service. Together those groups account for 83.45% of false positives. The grouped validation sample used deduplicated flows, while the full test includes repeated flows and a different traffic mix. These differences are plausible sources of the validation-to-test gap.

The chosen artifact occupies 951,353 bytes and scored batches at 0.0061 ms/flow. The CLI reloaded this signed artifact and reproduced 50,544 flags across the 82,332 compatible flows using the frozen threshold. The 8,221-flow slice excluding both new development and historical fitting vectors had 93.72% F1 and 25.25% FPR. The full published test remains a historical comparison because earlier work inspected this same corpus.

### Independent cross-capture NetFlow transfer study

The UQ NetFlow V3 study trained a separate six-feature Random Forest using 23,754 deduplicated NF-UNSW-NB15-v3 fit flows and selected threshold 0.3487 on 5,498 grouped validation flows. It evaluated 195,598 sampled flows from the independent NF-BoT-IoT-v3 capture, including 468 benign flows. The compact schema makes the two NetFlow versions compatible for this study. The published UNSW experiment retains its distinct 40-feature schema. [UQ datasets and terms](https://www.cyber.uq.edu.au/project/machine-learning-based-nids-datasets) · [Sampling and reproduction](ML.md)

| Capture and role | Precision | Recall | F1 | FPR | FNR | Average precision | TN / FP / FN / TP |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| NF-UNSW-NB15-v3 grouped validation | 92.96% | 100.00% | 96.35% | 0.76% | 0.00% | 99.72% | 4,958 / 38 / 0 / 502 |
| NF-BoT-IoT-v3 independent evaluation | 99.77% | 99.90% | 99.83% | 97.01% | 0.10% | 99.96% | 14 / 454 / 201 / 194,929 |

The high independent F1 reflects a sample dominated by intrusions. The model flagged 454 of 468 benign flows, making the transfer operating point unsuitable for alerting. The result documents a severe domain shift even when predictor schemas are compatible. Fitting took 0.86 s with sampled peak RSS of 202.3 MiB. The study remains separate from both registered UNSW models and real application monitoring.

### LogHub exploration

The official Apache structured sample contains 2,000 rows. Its severity counts were 1,405 notice and 595 error. We inspected the schema and counted severity locally. Severity is a log property and provides no security ground truth. The sample stays outside the application-event training corpus. The raw CSV contains message text and remains in an ignored directory. [Official Apache sample](https://github.com/logpai/loghub/tree/master/Apache)

### Resource measurements

A loopback smoke run loaded the active PostgreSQL demo and measured 12 warmed HTTP requests per endpoint through Vite. Browser verification was also running on the laptop during this sample.

| View | Median | p95 | JSON bytes |
| --- | ---: | ---: | ---: |
| Seven-day dashboard | 209.6 ms | 237.1 ms | 22,320 |
| 24-hour dashboard | 69.6 ms | 98.6 ms | 22,520 |
| First event page | 100.6 ms | 114.9 ms | 16,944 |
| Model registry list | 67.0 ms | 86.9 ms | 69,660 |

The launcher waited 9.64 seconds for API and frontend readiness after starting the services. Launcher, API, Vite, esbuild and PostgreSQL processes totaled 656.3 MiB resident memory. The process sum can double-count shared pages and excludes browsers.

The benchmark ran on the HP laptop’s Intel Core i5-1235U with 10 physical cores, 12 logical processors and 16 GB installed memory. All reported model fits limited estimator and numerical work to one core.

Twenty warmed in-process requests per endpoint against PostgreSQL measured 63.9 ms median for the dashboard, 34.8 ms for the first event page and 5.2 ms for a scoped search. The API process occupied 212.6 MiB RSS during this check. The new registry list returned 69,660 bytes for 44 models, down from 625,678 bytes for the full response. Detailed curves, examples and explanations load when an analyst opens a model.

In the prior release, the summed resident memory of the Python launcher and API, Node, esbuild and private PostgreSQL processes was 674.2 MiB. This sum can count shared pages multiple times and excludes Chrome. Fitting used one estimator worker, with sampled process CPU near one logical core. A short PostgreSQL profiling transaction processed 2,000 authorized synthetic events in ten batches with rule evaluation enabled. The measured service path handled about 6,449 events per second, with 29.5 ms median per batch. The transaction was rolled back. This isolates ingestion and excludes network overhead and commit time. A bounded 51-row query had a 0.156 ms PostgreSQL execution time using the `ix_event_time` index. Sustained ingestion and Chrome memory remain unmeasured.

The chart vendor and console are separate build chunks. The largest JavaScript chunks are about 484 kB and 466 kB uncompressed, or 138 kB and 149 kB gzip. The redesigned console page chunk is about 129 kB uncompressed. The redesign uses the existing chart and icon dependencies.

## Functional and visual verification

- **Essential local workflows passed.** Chrome verified registration and sign-in, scoped key issuance, a live integration test event, event filtering and saved views, timeline drilldown, rule editing, JSON dataset upload and version history, training, approval and activation, alert review, incident resolution, PDF and CSV downloads, notification settings, scheduled-retention configuration, and the French account interface.
- Ten Pytest tests and eight subtests verified retention after expiry, preserved evidence, duplicate imports, session revocation, credential rotation, query escaping, restrictive cookies, cross-origin rejection, workspace isolation, and model integrity. Two Vitest tests passed. Eleven Playwright tests passed with the full 51,000-event synthetic fixture, including application and date-range drilldowns from the overview. The browser suite covers viewports from 320 to 1,600 px and both themes.
- Ruff, TypeScript, ESLint, the production build and dependency compatibility checks passed. Starlette and Vite reported dependency warnings during the checks.
- The actual batch launcher opened Microsoft Edge after both health checks, with signed active models loaded. A parallel preflight rejected the occupied API port and the running app continued to answer health checks. A Windows console break stopped the owned services and released ports 5173, 8000 and 55432.
- The redesigned dashboard groups hourly or daily telemetry, alert severity, active-model health, and investigations. It carries the selected application and date range into the event explorer and links individual events to their evidence. The console adds sticky event filters, dataset version cards, updated investigation drawers, and more readable evaluation charts and confusion matrices. Dark and light themes use the same status vocabulary. Navigation and motion respect keyboard and reduced-motion preferences.

[Portfolio cover](../sentinel-ai.png) · [Mobile dashboard](screenshots/mobile-dashboard.png) · [Public homepage](screenshots/public-homepage.png) · [Model evidence](screenshots/explainable-ai.png) · [Incident timeline](screenshots/incident-timeline.png) · [Retention settings](screenshots/retention-settings.png) · [All screenshots](screenshots/)

## Local startup

Existing installations can open `Start-SentinelAI.bat`. It connects to the private database, verifies the signed active artifacts and starts loopback services. A new installation uses the PowerShell setup command documented in the README. The setup run seeds models and sample telemetry, while daily startup reuses installed artifacts. [Setup and daily use](../README.md) · [Repeat the model experiments](ML.md)

## Security verification and cleanup

The local checks verified escaped search terms, foreign-record rejection, role checks, cross-origin write rejection, strict session cookies, revocation of other sessions, application key rotation, oversize-request rejection, and refusal to deserialize unsigned artifacts. A browser test displayed an HTML-like report title as literal text. Import validation rejects duplicate field names, mapping collisions and conflicting event IDs. HTTP write bodies are capped, limited to eight concurrent requests and time-bounded while receiving. Login and password changes serialize on the account row. Integration examples keep delivery outside the monitored request path and bound queue sizes, timeouts and retries. This verification covers local behavior. Independent security testing remains open. [Integration examples](INTEGRATION.md)

Removed an unused dashboard chart decoration and replaced the homepage screenshot glob with a single image import. The retained browser suite uses disposable databases. Raw datasets, captured logs, local test output and signed models stay in ignored runtime paths. The repository includes source, tests, migrations, documentation and curated synthetic screenshots.

## Remaining production work

Validate the registered 40-feature classifier on a compatible independent corpus and application models on authorized, independently labeled telemetry. Operational work includes sustained throughput profiling, an independent security review, advanced role and permission coverage, incident legal holds, and stronger approval and model-monitoring workflows. The numbered inventory documents the remaining product and interface gaps.
