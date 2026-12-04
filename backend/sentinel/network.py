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
from sklearn.ensemble import (
    ExtraTreesClassifier,
    HistGradientBoostingClassifier,
    RandomForestClassifier,
)
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import precision_recall_curve, roc_curve
from sklearn.model_selection import StratifiedGroupKFold, train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import FunctionTransformer, OneHotEncoder, StandardScaler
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


PROTOCOL = "unsw-grouped-validation-v3"
FPR_BUDGET = 0.10

# These attributes are tied to the capture environment or broader capture history.
CAPTURE_CONTEXT = {
    "sttl",
    "dttl",
    "ct_state_ttl",
    "swin",
    "dwin",
    *(f for f in NUMERIC if f.startswith("ct_")),
}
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
        values = pd.to_numeric(data[col], errors="coerce").replace(
            [np.inf, -np.inf], np.nan
        )
        data[col] = values.where(values >= 0)
    for col in CATEGORICAL:
        data[col] = data[col].astype("object").replace("-", np.nan)
    return data


def checksum(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def validation_threshold(scores, truth, budget=FPR_BUDGET):
    points = ml._operating_points(scores, truth)
    feasible = np.flatnonzero(points["false_positive_rate"] <= budget)
    i = max(
        feasible,
        key=lambda j: (
            points["recall"][j],
            points["f1"][j],
            -points["false_positive_rate"][j],
        ),
    )
    return float(points["threshold"][i])


def development_split(train, keys, sample_size, seed):
    # Contradictory labels on identical inputs are ambiguous development examples.
    conflicts = train.label.groupby(keys).transform("nunique") > 1
    pool = train.loc[~keys.duplicated() & ~conflicts]
    if len(pool) > sample_size:
        pool, _ = train_test_split(
            pool, train_size=sample_size, random_state=seed, stratify=pool.label
        )
    # Keep similar flows together even after exact duplicate filtering. The bins
    # are predetermined and omit label, TCP sequence numbers and capture identifiers.
    shape = pool[["proto", "service", "state"]].copy()
    for col in ("spkts", "dpkts", "sbytes", "dbytes"):
        shape[col] = np.floor(np.log2(1 + pool[col].clip(lower=0)))
    groups = pd.util.hash_pandas_object(shape, index=False)
    split = StratifiedGroupKFold(5, shuffle=True, random_state=seed)
    train_idx, val_idx = next(split.split(pool, pool.label, groups))
    return (
        pool.iloc[train_idx],
        pool.iloc[val_idx],
        {
            "conflicting_development_rows_removed": int(conflicts.sum()),
            "fit_groups": int(groups.iloc[train_idx].nunique()),
            "validation_groups": int(groups.iloc[val_idx].nunique()),
            "shared_groups": int(
                len(set(groups.iloc[train_idx]) & set(groups.iloc[val_idx]))
            ),
        },
    )


def candidate_models(seed):
    for weight in (None, "balanced"):
        for selection in ("all_features", "without_capture_context"):
            algorithms = {
                "random_forest": RandomForestClassifier(
                    n_estimators=64,
                    max_depth=12,
                    min_samples_leaf=5,
                    n_jobs=1,
                    class_weight=weight,
                    random_state=seed,
                ),
                "extra_trees": ExtraTreesClassifier(
                    n_estimators=64,
                    max_depth=14,
                    min_samples_leaf=4,
                    n_jobs=1,
                    class_weight=weight,
                    random_state=seed,
                ),
                "logistic_regression": LogisticRegression(
                    max_iter=400, class_weight=weight, random_state=seed
                ),
                "hist_gradient_boosting": HistGradientBoostingClassifier(
                    max_iter=110,
                    max_leaf_nodes=23,
                    min_samples_leaf=30,
                    class_weight=weight,
                    early_stopping=False,
                    random_state=seed,
                ),
            }
            for algorithm, estimator in algorithms.items():
                numeric = (
                    NUMERIC
                    if selection == "all_features"
                    else [c for c in NUMERIC if c not in CAPTURE_CONTEXT]
                )
                num_steps = [SimpleImputer(strategy="median")]
                if algorithm == "logistic_regression":
                    num_steps += [
                        FunctionTransformer(np.log1p, feature_names_out="one-to-one"),
                        StandardScaler(),
                    ]
                dense = algorithm == "hist_gradient_boosting"
                processor = ColumnTransformer(
                    [
                        ("numeric", make_pipeline(*num_steps), numeric),
                        (
                            "categorical",
                            make_pipeline(
                                SimpleImputer(
                                    strategy="constant", fill_value="missing"
                                ),
                                OneHotEncoder(
                                    handle_unknown="infrequent_if_exist",
                                    min_frequency=12,
                                    max_categories=32,
                                    sparse_output=not dense,
                                ),
                            ),
                            CATEGORICAL,
                        ),
                    ],
                    sparse_threshold=0 if dense else 1,
                )
                yield algorithm, estimator, processor, selection, weight, numeric


def run(folder, max_train=50000, seed=42):
    train, train_hash, dev_audit = partition(folder, "development")
    fit, val, grouping = development_split(train, train_hash, max_train, seed)
    features_hash = train_hash.loc[fit.index.union(val.index)]
    summary = {
        "protocol": PROTOCOL,
        "sample_limit": max_train,
        "seed": seed,
        "features": FEATURES,
        "fit_rows": len(fit),
        "validation_rows": len(val),
        "training_class_counts": fit.label.value_counts().to_dict(),
        "validation_class_counts": val.label.value_counts().to_dict(),
        "development": dev_audit,
        "file_rows": {"train": len(train)},
        "sha256": {p.local: p.digest for p in PARTITIONS.values()},
        **grouping,
        "evaluation_method": "Compare grouped development validation candidates at thresholds chosen for a 10% validation false-positive ceiling. Freeze the best recall before opening the published test.",
    }
    results = []
    truth = val.label.to_numpy(dtype=bool)
    with threadpool_limits(limits=1):
        for (
            algorithm,
            estimator,
            processor,
            selection,
            weight,
            numeric,
        ) in candidate_models(seed):
            pipe = make_pipeline(processor, estimator)
            with measure() as resources:
                pipe.fit(fit[FEATURES], fit.label)
            tic = perf_counter()
            validation = pipe.predict_proba(val[FEATURES])[:, 1]
            latency = 1000 * (perf_counter() - tic) / len(val)
            threshold = validation_threshold(validation, truth)
            rates = ml._rates(truth, validation >= threshold, validation)
            evaluation = {
                **rates,
                **resources,
                "validation": rates,
                "algorithm": algorithm,
                "decision_threshold": threshold,
                "validation_false_positive_budget": FPR_BUDGET,
                "validation_default_threshold": ml._rates(
                    truth, validation >= 0.5, validation
                ),
                "feature_recipe": selection,
                "numeric_features": numeric,
                "classes": ["normal", "intrusion"],
                "hyperparameters": estimator.get_params(),
                "deployable": False,
                "evaluation_split": "grouped development validation",
                "inference_ms_per_flow": latency,
                "evaluation_windows": len(val),
                "confusion_matrix": rates["binary_confusion_matrix"],
            }
            if hasattr(estimator, "feature_importances_"):
                evaluation["global_feature_importance"] = dict(
                    zip(
                        processor.get_feature_names_out(),
                        map(float, estimator.feature_importances_),
                    )
                )
            results.append(
                (
                    f"{algorithm} [{selection}, {weight or 'unweighted'}]",
                    pipe,
                    evaluation,
                )
            )
    name, winner, metrics = max(
        results,
        key=lambda row: (
            row[2]["binary_recall"],
            row[2]["binary_f1"],
            -row[2]["false_positive_rate"],
        ),
    )
    summary["selected_candidate"] = name
    summary["selected_algorithm"] = metrics["algorithm"]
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
    flags = scores >= metrics["decision_threshold"]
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
    normals = test.loc[~truth, ["proto", "service", "state"]].copy()
    normals["false_positive"] = flags[~truth]
    grouped = normals.groupby(
        ["proto", "service", "state"], dropna=False
    ).false_positive.agg(["size", "sum"])
    metrics["normal_false_positives_by_traffic"] = [
        {
            "proto": str(proto),
            "service": str(service),
            "state": str(state),
            "normal_flows": int(row["size"]),
            "false_positives": int(row["sum"]),
        }
        for (proto, service, state), row in grouped.sort_values("sum", ascending=False)
        .head(10)
        .iterrows()
    ]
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
        chosen = summary["selected_candidate"]
        for name, pipe, evaluation in results:
            evaluation["evaluation_method"] = summary["evaluation_method"]
            item = record(
                db,
                workspace.id,
                "models",
                name.replace("_", " ").title() + " · UNSW",
                {
                    "algorithm": evaluation["algorithm"],
                    "candidate": name,
                    "protocol": PROTOCOL,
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
                    "decision_threshold": evaluation["decision_threshold"],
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
            scores = artifact["processor_and_classifier"].predict_proba(data[FEATURES])[
                :, 1
            ]
            predictions = scores >= artifact.get("decision_threshold", 0.5)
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
