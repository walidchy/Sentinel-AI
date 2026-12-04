# Datasets and model training

## Sources

| Source | Scope and terms | Use here |
| --- | --- | --- |
| [UNSW-NB15](https://research.unsw.edu.au/projects/unsw-nb15-dataset) | UNSW grants free academic research use, requires the five cited works on its project page, and asks users to seek the authors’ agreement for commercial use. | Named training and testing CSVs only. The pinned public mirror is the transfer source because UNSW’s SharePoint returned HTTP 403. |
| [CIC-IDS2017](https://www.unb.ca/cic/datasets/ids-2017.html) | UNB makes labeled flows and CSVs available to researchers and requests citation of Sharafaldin, Lashkari, and Ghorbani, ICISSP 2018. The download form requests contact details. | Reviewed for future comparable flow experiments. |
| [LogHub](https://github.com/logpai/loghub) | For research and academic use. Cite the LogHub ISSRE 2023 and LogHub-2.0 ISSTA 2024 papers as applicable. Some logs have only limited sanitization. | The bounded Apache structured sample is used for log schema and severity analysis. Its heterogeneous system logs need separate schema and privacy decisions. |

UNSW asks researchers to cite Moustafa and Slay’s MilCIS 2015 dataset paper and their 2016 evaluation, Moustafa et al.’s triangle-area work, Moustafa et al.’s Dirichlet-mixture work, and Sarhan et al.’s NetFlow dataset paper. The project page provides the full references and links. [UNSW citation requirements](https://research.unsw.edu.au/projects/unsw-nb15-dataset)

UNSW identifies the 175,341-row partition as training and the 82,332-row partition as testing. The pinned mirror uses the filenames below. Sentinel verifies file size, SHA-256, the 45-column schema, and binary class counts before assigning roles. The filenames on disk are historical and are retained for compatibility. The hashes identify the verified copies from the mirror. Direct equivalence to publisher-hosted bytes could not be checked because the publisher's download endpoint returned HTTP 403. [UNSW project page](https://research.unsw.edu.au/projects/unsw-nb15-dataset) · [Dataset authors’ evaluation](https://www.tandfonline.com/doi/full/10.1080/19393555.2015.1125974) · [Pinned mirror](https://huggingface.co/datasets/Mireu-Lab/UNSW-NB15/tree/3eb02c4)

| Role | Mirror / local file | Rows | Normal / intrusion | SHA-256 |
| --- | --- | ---: | --- | --- |
| Development | `test.csv` / `UNSW_NB15_testing-set.csv` | 175,341 | 56,000 / 119,341 | `bec7dd5ec88dc2a0ccc7a07879d338395ed7421750f675fd0339e07dfe0648fa` |
| Evaluation | `train.csv` / `UNSW_NB15_training-set.csv` | 82,332 | 37,000 / 45,332 | `734fe6642edf758f7c94d7d9149426b49d202fe8e7bf0bef47392489c3c0a559` |

## Reproduce

First initialize and seed the local databases as described in the README. Seeding generates 51,000 fictional demonstration events using seed 42 and fits the original application models. Initialization also fits and registers the independent-cohort experiment once. It places the recorded demo events in a recent date range. A fixed-date JSON Lines export is also available for repeatable offline analysis.

```powershell
.\.venv\Scripts\python.exe scripts/fetch_unsw.py
Push-Location backend
..\.venv\Scripts\python.exe -m sentinel.demo --export ../.runtime/synthetic-events.jsonl
Pop-Location
.\.venv\Scripts\python.exe scripts/initialize.py --seed-demo --network
```

Initialization starts the private PostgreSQL cluster when required. It adds model versions and benchmark metadata to the demo workspace. Data, artifacts, and secrets remain in private ignored paths. The local launcher opens pre-trained versions using their stored integrity signatures.

## Application window features

| Feature | Definition |
| --- | --- |
| Request count and requests per minute | Count in a fixed UTC window and count divided by window duration. |
| Failed authentication count and failure ratio | Failed authentication events and fraction of authentication outcomes that failed. |
| Authentication share | Fraction of events with a success or failure outcome. |
| Client and server error ratios | Fractions with HTTP 4xx and 5xx responses. |
| Denied count | Count of 403 responses or authorization events. |
| Mean duration and duration variance | Arithmetic mean and population variance of observed durations. |
| Distinct route count and maximum route share | Number of normalized routes and fraction on the most frequent route. |
| Mean event gap | Mean interval between consecutive events inside the same window. |
| Hour sine and cosine | UTC hour encoded as cyclical coordinates. |

The application study uses separate fixed-date generator cohorts. Fitting uses seed 117 with 51,000 events, validation uses seed 239 with 30,000, and evaluation uses seed 431 with 35,000. Within each app, event windows span weekday and weekend activity and include legitimate spikes, temporary errors, maintenance and slow requests. The evaluation cohort also contains a mixed authorization and volume scenario absent from fit and validation. Scenario names, fictional identities and labels stay outside the predictor list. Predictors include within-window request rate, smoothed authentication failures, source concentration, route entropy, latency quantiles and time of week.

The study compares contextual statistics, configurable rules, normal-only Isolation Forest, labeled Extra Trees and a weighted hybrid. Thresholds and hybrid weights are selected using only validation windows. The objective is maximum recall at a validation false-positive budget of 5%, with F1 and then false positives as tie-breakers. The chosen detector per application is persisted in the isolated demo registry. A validation budget is a selection criterion and evaluation FPR can exceed it. Real application data enters training only through scoped snapshots or reviewed labels. Model deployment requires owner action.

The corrected UNSW protocol discards the row ID, the fine-grained attack label and the two TCP sequence-number predictors. It collapses duplicate development predictor vectors, stratifies a 50,000-row pool with seed 42, and splits this pool into 40,000 fitting and 10,000 validation rows. Median imputation, scaling and unknown-safe one-hot encoding are fitted only on the fitting data. All three supervised classifiers use balanced weights. The protocol selects the lowest balanced validation error at the predefined 0.5 decision threshold, then scores its frozen winner on the full published test. It also reports a restricted slice with predictor vectors absent from the corrected development pool and the replayed legacy 50,000-row pool. Because the legacy protocol evaluated candidates on the larger CSV and used part of the smaller CSV during development, this is a retrospective correction. A new entirely untouched corpus is still needed for external verification.

Isolation Forest scores, deterministic rule matches, and statistical deviations represent different detection signals. Feature deviations provide context for an individual application window. Supervised global feature importance describes an aggregate property of the fitted estimator. Anomaly or classifier scores are not calibrated probabilities.

[Measured evaluation, comparison, and limitations](FINAL_REPORT.md)


To check persisted flow inference, start the private cluster with `scripts/local_postgres.py start`, then run `python -m sentinel.network ../.runtime/unsw/UNSW_NB15_training-set.csv --score` from the backend directory using the project virtual environment. Choose an authorized compatible CSV under 100,001 rows for other inference runs. Stop the private cluster afterward if you started it for the experiment.
