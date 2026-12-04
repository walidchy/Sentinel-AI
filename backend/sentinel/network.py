"""Evaluate flow classifiers using the published UNSW-NB15 partitions."""

import argparse
import hashlib
import json
from dataclasses import asdict
from pathlib import Path
from time import perf_counter

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import precision_recall_curve, roc_curve
from sklearn.model_selection import train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.tree import DecisionTreeClassifier
from threadpoolctl import threadpool_limits

from . import artifacts, ml
from .resources import measure
from .db import Record, Workspace, record
from .unsw_source import PARTITIONS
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


PROTOCOL = "unsw-publisher-roles-v2"
RAW_COLUMNS = set(FEATURES) | {"id", "attack_cat", "label", "stcpb", "dtcpb"}


def partition(folder, role):
    source = PARTITIONS[role]
    path = folder / source.local
    if path.stat().st_size != source.size or checksum(path) != source.digest:
        raise ValueError(f"The {role} CSV differs from the pinned source bytes.")
    data = pd.read_csv(path, nrows=sum(source.counts) + 1)
    if set(data.columns) != RAW_COLUMNS or len(data) != sum(source.counts):
        raise ValueError("Unexpected network-flow schema or record count.")
    counts = data.label.value_counts().to_dict()
    if counts != dict(enumerate(source.counts)):
        raise ValueError(
            "The binary class profile does not match the published partition."
        )
    audit = {
        **asdict(source),
        "rows": len(data),
        "columns": data.columns.tolist(),
        "types": data.dtypes.astype(str).to_dict(),
        "binary_counts": {str(k): int(v) for k, v in counts.items()},
        "category_counts": data.attack_cat.value_counts().to_dict(),
        "exact_duplicate_rows": int(data.duplicated().sum()),
        "duplicate_rows_excluding_id": int(data.drop(columns="id").duplicated().sum()),
    }
    data = normalize(data[FEATURES + ["label"]].copy())
    keys = pd.util.hash_pandas_object(data[FEATURES], index=False)
    audit.update(
        duplicate_predictor_rows=int(keys.duplicated().sum()),
        conflicting_predictor_groups=int(
            (data.label.groupby(keys).nunique() > 1).sum()
        ),
        missing_predictors=data[FEATURES].isna().sum().to_dict(),
    )
    return data, keys, audit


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
    train, train_hash, dev_audit = partition(folder, "development")
    pool = train.loc[~train_hash.duplicated()]
    if len(pool) > max_train:
        pool, _ = train_test_split(
            pool, train_size=max_train, random_state=seed, stratify=pool.label
        )
    fit, val = train_test_split(
        pool, test_size=0.2, random_state=seed, stratify=pool.label
    )
    features_hash = train_hash.loc[pool.index]
    summary = {
        "protocol": PROTOCOL,
        "sample_limit": max_train,
        "seed": seed,
        "features": FEATURES,
        "fit_rows": len(fit),
        "validation_rows": len(val),
        "training_class_counts": fit.label.value_counts().to_dict(),
        "development": dev_audit,
        "file_rows": {"train": len(train)},
        "sha256": {p.local: p.digest for p in PARTITIONS.values()},
        "evaluation_method": "Select on stratified validation within 175,341 development flows using balanced error at 0.5. Evaluate the frozen winner on 82,332 published evaluation flows.",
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
            with measure() as resources:
                pipe.fit(fit[FEATURES], fit.label)
            validation = pipe.predict_proba(val[FEATURES])[:, 1]
            evaluation = {
                **ml._rates(val.label, validation >= 0.5, validation),
                "validation": ml._rates(val.label, validation >= 0.5, validation),
                **resources,
                "classes": ["normal", "intrusion"],
                "hyperparameters": estimator.get_params(),
                "deployable": False,
                "evaluation_split": "development validation",
            }
            evaluation["confusion_matrix"] = evaluation["binary_confusion_matrix"]
            if hasattr(estimator, "feature_importances_"):
                evaluation["global_feature_importance"] = dict(
                    zip(
                        processor.get_feature_names_out(),
                        map(float, estimator.feature_importances_),
                    )
                )
            results.append((name, pipe, evaluation))
    name, winner, metrics = min(
        results,
        key=lambda row: row[2]["false_positive_rate"] + row[2]["false_negative_rate"],
    )
    summary["selected_algorithm"] = name
    test, test_hash, audit = partition(folder, "evaluation")
    summary.update(
        evaluation_partition=audit,
        test_class_counts=audit["binary_counts"],
        cross_partition_predictor_matches=int(test_hash.isin(train_hash).sum()),
    )
    summary["file_rows"]["test"] = len(test)
    with threadpool_limits(limits=1):
        start = perf_counter()
        scores = winner.predict_proba(test[FEATURES])[:, 1]
        latency = 1000 * (perf_counter() - start) / len(test)
    flags = scores >= 0.5
    truth = test.label.to_numpy(dtype=bool)
    metrics.update(
        ml._rates(truth, flags, scores),
        evaluation_split="full published evaluation",
        inference_ms_per_flow=latency,
        evaluation_windows=len(test),
    )
    metrics["confusion_matrix"] = metrics["binary_confusion_matrix"]
    prec, rec, _ = precision_recall_curve(truth, scores)
    fpr, tpr, _ = roc_curve(truth, scores)
    metrics["pr_curve"] = ml._curve(rec, prec, "recall", "precision")
    metrics["roc_curve"] = ml._curve(fpr, tpr, "fpr", "tpr")
    for key, mask in [
        ("false_positive_examples", ~truth & flags),
        ("false_negative_examples", truth & ~flags),
    ]:
        metrics[key] = (
            test.loc[mask, ["proto", "service", "state", "dur", "spkts", "dpkts"]]
            .fillna("")
            .head(10)
            .to_dict("records")
        )
    # Replay the exact legacy 50k sampling step to exclude all its fit/validation vectors.
    legacy_pool = test.loc[~test_hash.isin(train_hash) & ~test_hash.duplicated()]
    legacy, _ = train_test_split(
        legacy_pool, train_size=50000, random_state=42, stratify=legacy_pool.label
    )
    unseen = (
        ~test_hash.isin(features_hash) & ~test_hash.isin(test_hash.loc[legacy.index])
    ).to_numpy()
    metrics["unseen_by_both_development_pools"] = {
        "rows": int(unseen.sum()),
        **ml._rates(truth[unseen], flags[unseen], scores[unseen]),
    }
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
        version = PROTOCOL
        for old in db.scalars(
            select(Record).where(
                Record.workspace == workspace.id, Record.kind == "models"
            )
        ):
            if old.data.get("pipeline") == "network" and old.status != "archived":
                old.status = "archived"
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
                if r.status != "archived"
                and r.data.get("pipeline") == "network"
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
        from .db import Demo

        with Demo() as db:
            exists = any(
                d.data.get("protocol") == PROTOCOL
                and d.data.get("sample_limit") == args.max_train
                for d in db.scalars(
                    select(Record).where(
                        Record.workspace == "synthetic-demo", Record.kind == "datasets"
                    )
                )
            )
        if exists:
            print("Corrected benchmark already registered.")
        else:
            summary, results = run(args.folder, args.max_train)
            manifest = publish(summary, results)
            print(json.dumps({"dataset": summary, "models": manifest}, allow_nan=False))
