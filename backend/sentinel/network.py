"""Evaluate flow classifiers using the published UNSW-NB15 partitions."""

import argparse
import hashlib
import json
from pathlib import Path
from time import perf_counter

import numpy as np
import pandas as pd
import psutil
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score, average_precision_score
from sklearn.model_selection import GroupShuffleSplit, train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.tree import DecisionTreeClassifier
from threadpoolctl import threadpool_limits

from . import artifacts, ml
from .db import Record, Workspace, record
from sqlalchemy import select

CATEGORICAL = ["proto", "service", "state"]
NUMERIC = [
    "dur",
    "spkts",
    "dpkts",
    "sbytes",
    "dbytes",
    "rate",
    "sttl",
    "dttl",
    "sload",
    "dload",
    "sloss",
    "dloss",
    "sinpkt",
    "dinpkt",
    "sjit",
    "djit",
    "swin",
    "dwin",
    "tcprtt",
    "synack",
    "ackdat",
    "smean",
    "dmean",
    "trans_depth",
    "response_body_len",
    "ct_srv_src",
    "ct_state_ttl",
    "ct_dst_ltm",
    "ct_src_dport_ltm",
    "ct_dst_sport_ltm",
    "ct_dst_src_ltm",
    "is_ftp_login",
    "ct_ftp_cmd",
    "ct_flw_http_mthd",
    "ct_src_ltm",
    "ct_srv_dst",
    "is_sm_ips_ports",
]
FEATURES = NUMERIC + CATEGORICAL


def partition(path):
    data = pd.read_csv(path, usecols=["label", *FEATURES], nrows=200001)
    if len(data) not in {82332, 175341} or not set(data.label.unique()).issubset(
        {0, 1}
    ):
        raise ValueError(
            "Expected an intact UNSW-NB15 official partition with binary labels."
        )
    return normalize(data)


def normalize(data):
    for col in NUMERIC:
        data[col] = pd.to_numeric(data[col], errors="coerce").replace(
            [np.inf, -np.inf], np.nan
        )
    for col in CATEGORICAL:
        data[col] = data[col].astype("object").replace("-", np.nan)
    return data


def checksum(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def run(folder, max_train=50000, seed=42):
    paths = [folder / f"UNSW_NB15_{split}-set.csv" for split in ("training", "testing")]
    train, test = (partition(p) for p in paths)
    test_hash = pd.util.hash_pandas_object(test[FEATURES], index=False)
    train_hash = pd.util.hash_pandas_object(train[FEATURES], index=False)
    overlap = train_hash.isin(test_hash)
    pool = train.loc[~overlap & ~train_hash.duplicated()]
    if len(pool) > max_train:
        pool, _ = train_test_split(
            pool, train_size=max_train, random_state=seed, stratify=pool.label
        )
    groups = pd.util.hash_pandas_object(pool[FEATURES], index=False)
    fit_idx, val_idx = next(
        GroupShuffleSplit(n_splits=1, test_size=0.2, random_state=seed).split(
            pool, groups=groups
        )
    )
    fit, val = pool.iloc[fit_idx], pool.iloc[val_idx]
    summary = {
        "source": "UNSW-NB15 published flow partitions",
        "file_rows": {"train": len(train), "test": len(test)},
        "sha256": {p.name: checksum(p) for p in paths},
        "removed_exact_train_test_matches": int(overlap.sum()),
        "test_duplicate_predictors": int(test_hash.duplicated().sum()),
        "training_class_counts": {
            str(k): int(v) for k, v in fit.label.value_counts().items()
        },
        "test_class_counts": {
            str(k): int(v) for k, v in test.label.value_counts().items()
        },
        "missing_fit": {k: int(v) for k, v in fit[FEATURES].isna().sum().items()},
        "features": FEATURES,
        "seed": seed,
        "fit_rows": len(fit),
        "validation_rows": len(val),
        "evaluation_method": "Published test CSV in full. Separate grouped validation inside the published training CSV.",
    }
    algorithms = {
        "logistic_regression": LogisticRegression(
            max_iter=600, class_weight="balanced", random_state=seed
        ),
        "decision_tree": DecisionTreeClassifier(
            max_depth=9, min_samples_leaf=8, class_weight="balanced", random_state=seed
        ),
        "random_forest": RandomForestClassifier(
            n_estimators=64,
            max_depth=12,
            min_samples_leaf=5,
            n_jobs=1,
            class_weight="balanced",
            random_state=seed,
        ),
    }
    results = []
    with threadpool_limits(limits=1):
        for name, estimator in algorithms.items():
            processor = ColumnTransformer(
                [
                    (
                        "numeric",
                        make_pipeline(
                            SimpleImputer(strategy="median"), StandardScaler()
                        ),
                        NUMERIC,
                    ),
                    (
                        "categorical",
                        make_pipeline(
                            SimpleImputer(strategy="constant", fill_value="missing"),
                            OneHotEncoder(handle_unknown="ignore", min_frequency=3),
                        ),
                        CATEGORICAL,
                    ),
                ],
                sparse_threshold=1,
            )
            pipe = make_pipeline(processor, estimator)
            process = psutil.Process()
            before = process.memory_info().rss
            started = perf_counter()
            pipe.fit(fit[FEATURES], fit.label)
            training_seconds = perf_counter() - started
            started = perf_counter()
            scores = pipe.predict_proba(test[FEATURES])[:, 1]
            latency = (perf_counter() - started) * 1000 / len(test)
            predicted = scores >= 0.5
            validation = pipe.predict_proba(val[FEATURES])[:, 1]
            evaluation = {
                **ml._rates(test.label, predicted, scores),
                "validation": ml._rates(val.label, validation >= 0.5, validation),
                "training_seconds": training_seconds,
                "inference_ms_per_flow": latency,
                "rss_before_bytes": before,
                "rss_after_bytes": process.memory_info().rss,
                "roc_auc": float(roc_auc_score(test.label, scores)),
                "average_precision": float(average_precision_score(test.label, scores)),
                "classes": ["normal", "intrusion"],
                "hyperparameters": estimator.get_params(),
                "deployable": False,
            }
            evaluation["confusion_matrix"] = evaluation["binary_confusion_matrix"]
            evaluation["false_positive_examples"] = (
                test.loc[
                    (test.label == 0) & predicted,
                    ["proto", "service", "state", "dur", "spkts", "dpkts"],
                ]
                .fillna("")
                .head(12)
                .to_dict("records")
            )
            if hasattr(estimator, "feature_importances_"):
                evaluation["global_feature_importance"] = dict(
                    zip(
                        processor.get_feature_names_out(),
                        map(float, estimator.feature_importances_),
                    )
                )
            results.append((name, pipe, evaluation))
    return summary, results


def publish(summary, results):
    from .db import Demo, demo_engine

    if demo_engine is None:
        raise RuntimeError("Configure the independent demo database.")
    manifest = []
    with Demo() as db:
        workspace = db.get(Workspace, "synthetic-demo")
        if not workspace:
            raise RuntimeError(
                "Prepare the demo workspace before importing benchmarks."
            )
        version = next(iter(summary["sha256"].values()))[:12]
        ds = record(
            db,
            workspace.id,
            "datasets",
            "UNSW-NB15 · official partitions",
            {
                **summary,
                "source": "Public network benchmark",
                "pipeline": "network",
                "version": version,
                "events": sum(summary["file_rows"].values()),
                "classes": summary["test_class_counts"],
            },
            status="ready",
        )
        chosen = min(
            results,
            key=lambda item: (
                (
                    item[2]["validation"]["false_positive_rate"]
                    + item[2]["validation"]["false_negative_rate"]
                )
                / 2
            ),
        )[0]
        for name, pipe, evaluation in results:
            evaluation["evaluation_method"] = summary["evaluation_method"]
            item = record(
                db,
                workspace.id,
                "models",
                name.replace("_", " ").title() + " · UNSW",
                {
                    "algorithm": name,
                    "pipeline": "network",
                    "dataset_id": ds.id,
                    "dataset_name": ds.name,
                    "source": "Public network benchmark",
                    "evaluation": evaluation,
                    "validation_selection": chosen == name,
                },
                status="evaluated",
            )
            artifact = artifacts.save(
                item.id,
                {
                    "pipeline": "network",
                    "processor_and_classifier": pipe,
                    "features": FEATURES,
                },
            )
            item.data = {**item.data, **artifact}
            manifest.append(
                {
                    "model": item.id,
                    "algorithm": name,
                    "artifact_bytes": artifact["artifact_bytes"],
                    "selected_by_validation": chosen == name,
                    **evaluation,
                }
            )
        db.commit()
    return manifest


def score(path):
    """Classify authorized, pre-extracted flow records with the selected benchmark artifact."""
    from .db import Demo

    if path.stat().st_size > 48_000_000:
        raise ValueError("Flow CSV exceeds the local inference limit.")
    data = normalize(pd.read_csv(path, usecols=FEATURES, nrows=100001))
    if not 1 <= len(data) <= 100000:
        raise ValueError("Provide one to 100,000 compatible flow records.")
    with Demo() as db:
        q = (
            select(Record)
            .where(Record.workspace == "synthetic-demo", Record.kind == "models")
            .order_by(Record.created.desc())
        )
        selected = next(
            (
                r
                for r in db.scalars(q)
                if r.data.get("pipeline") == "network"
                and r.data.get("validation_selection")
            ),
            None,
        )
        if selected is None:
            raise ValueError("No evaluated network model is registered.")
        artifact = artifacts.load(selected.id, selected.data["signature"])
        if (
            artifact.get("pipeline") != "network"
            or artifact.get("features") != FEATURES
        ):
            raise ValueError("Saved artifact does not match the flow schema.")
        with threadpool_limits(limits=1):
            predictions = artifact["processor_and_classifier"].predict(data[FEATURES])
        return {
            "model": selected.id,
            "algorithm": selected.data["algorithm"],
            "flows": len(data),
            "flagged": int(predictions.sum()),
        }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument(
        "--score",
        action="store_true",
        help="Classify a compatible local CSV using the validation-selected network model.",
    )
    parser.add_argument("--max-train", type=int, default=50000)
    args = parser.parse_args()
    if not 1000 <= args.max_train <= 100000:
        parser.error("--max-train must be within [1000, 100000]")
    if args.score:
        print(json.dumps(score(args.folder)))
    else:
        summary, results = run(args.folder, args.max_train)
        manifest = publish(summary, results)
        print(json.dumps({"dataset": summary, "models": manifest}, allow_nan=False))
