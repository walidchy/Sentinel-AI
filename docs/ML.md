# Datasets and model training

## Sources

| Source | Scope and terms | Use here |
| --- | --- | --- |
| [UNSW-NB15](https://research.unsw.edu.au/projects/unsw-nb15-dataset) | UNSW grants free academic research use, requires the five cited works on its project page, and asks users to seek the authors’ agreement for commercial use. | Named training and testing CSVs only. The pinned public mirror is the transfer source because UNSW’s SharePoint returned HTTP 403. |
| [CIC-IDS2017](https://www.unb.ca/cic/datasets/ids-2017.html) | UNB makes labeled flows and CSVs available to researchers and requests citation of Sharafaldin, Lashkari, and Ghorbani, ICISSP 2018. The download form requests contact details. | Reviewed for future comparable flow experiments. |
| [LogHub](https://github.com/logpai/loghub) | For research and academic use. Cite the LogHub ISSRE 2023 and LogHub-2.0 ISSTA 2024 papers as applicable. Some logs have only limited sanitization. | The bounded Apache structured sample is used for log schema and severity analysis. Its heterogeneous system logs need separate schema and privacy decisions. |

UNSW asks researchers to cite Moustafa and Slay’s MilCIS 2015 dataset paper and their 2016 evaluation, Moustafa et al.’s triangle-area work, Moustafa et al.’s Dirichlet-mixture work, and Sarhan et al.’s NetFlow dataset paper. The project page provides the full references and links. [UNSW citation requirements](https://research.unsw.edu.au/projects/unsw-nb15-dataset)

The application classifies the copied split files by their published partition name. The selected mirror supplies 82,332 records in `train.csv` and 175,341 in `test.csv`. The UNSW landing page lists the counts in the opposite order. Row counts and SHA-256 hashes are recorded with the experiment. [Pinned CSV mirror](https://huggingface.co/datasets/Mireu-Lab/UNSW-NB15/tree/3eb02c4)

## Reproduce

First initialize and seed the local databases as described in the README. The demo command generates 51,000 fictional events using fixed seed 42 and fits application artifacts once. It places the recorded demo events in a recent date range. A fixed-date JSON Lines export is also available for repeatable offline analysis.

```powershell
.\.venv\Scripts\python.exe scripts/fetch_unsw.py
Push-Location backend
..\.venv\Scripts\python.exe -m sentinel.demo --export ../.runtime/synthetic-events.jsonl
Pop-Location
.\.venv\Scripts\python.exe scripts/initialize.py --network
```

The network command requires the configured demo database to be online. It adds model versions and benchmark metadata to the demo workspace. Data, artifacts, and secrets remain in private ignored paths. The local launcher opens pre-trained versions using their stored integrity signatures.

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

The application pipeline uses fixed, non-overlapping windows grouped by UTC start time and holds out the latest windows. Labeled normal training windows anchor the baseline and Isolation Forest when enough labels exist. The generator includes benign traffic spikes, application errors, slow responses, ordinary failed logins, and partially overlapping suspicious patterns. Reviewed analyst evidence requires owner approval before it can become a labeled dataset. Model activation remains explicit.

The flow pipeline removes identifiers and target-derived columns from the predictors. Exact predictor duplicates across partitions are omitted from the fit pool while preserving the complete benchmark test partition. Median imputation, numeric standardization, and categorical one-hot encoding fit on the training subset only. Logistic Regression, Decision Tree, and Random Forest use balanced class weights. Validation selection uses the mean of false-positive and false-negative rate.

Isolation Forest scores, deterministic rule matches, and statistical deviations represent different detection signals. Feature deviations provide context for an individual application window. Supervised global feature importance describes an aggregate property of the fitted estimator. Anomaly or classifier scores are not calibrated probabilities.

[Measured evaluation, comparison, and limitations](FINAL_REPORT.md)


To check persisted flow inference, start the private cluster with `scripts/local_postgres.py start`, then run `python -m sentinel.network ../.runtime/unsw/UNSW_NB15_training-set.csv --score` from the backend directory using the project virtual environment. Choose an authorized compatible CSV under 100,001 rows for other inference runs. Stop the private cluster afterward if you started it for the experiment.
