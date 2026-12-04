"""CPU-bounded experiments on nonoverlapping UTC application-event windows."""

import math
import statistics
from collections import Counter, defaultdict
from datetime import datetime, timezone
from time import perf_counter

import numpy as np
from sklearn.cluster import DBSCAN
from sklearn.ensemble import (
    ExtraTreesClassifier,
    IsolationForest,
    RandomForestClassifier,
)
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    confusion_matrix,
    f1_score,
    precision_score,
    precision_recall_curve,
    recall_score,
    roc_auc_score,
    roc_curve,
)
from sklearn.preprocessing import StandardScaler
from sklearn.tree import DecisionTreeClassifier
from threadpoolctl import threadpool_limits

FEATURES = (
    "request_count",
    "failed_auth_count",
    "failure_ratio",
    "client_error_ratio",
    "server_error_ratio",
    "denied_count",
    "mean_duration_ms",
    "duration_variance",
    "distinct_routes",
    "max_route_share",
    "requests_per_minute",
    "mean_gap_seconds",
    "auth_share",
    "hour_sin",
    "hour_cos",
    "weekend",
    "denied_ratio",
    "failed_request_ratio",
    "smoothed_auth_failure_ratio",
    "source_concentration",
    "distinct_source_share",
    "route_entropy",
    "median_duration_ms",
    "p95_duration_ms",
)
SUPERVISED = ("logistic_regression", "random_forest", "decision_tree", "extra_trees")
ALGORITHMS = (
    "statistical",
    "isolation_forest",
    *SUPERVISED,
    "dbscan",
    "validated_hybrid",
)
MAX_EVENTS = 100_000
MAX_WINDOWS = 20_000
SCHEMA_VERSION = 1


def _utc(value):
    if isinstance(value, str):
        value = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if not isinstance(value, datetime):
        raise ValueError("A valid UTC timestamp is required")
    # SQLite drivers can strip the zone from an already normalized UTC value.
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _number(value, default=0):
    if value is None:
        return default
    try:
        result = float(value)
    except (ValueError, TypeError) as exc:
        raise ValueError("Feature values must be numeric") from exc
    if not math.isfinite(result):
        raise ValueError("Feature values must be finite")
    return result


def aggregate(events, window_seconds=300):
    """Aggregate normalized events. Keep applications and adjacent UTC windows disjoint."""
    if type(window_seconds) is not int or not 1 <= window_seconds <= 86400:
        raise ValueError("Window size must be between one second and one day")
    groups = defaultdict(list)
    for index, event in enumerate(events):
        if index >= MAX_EVENTS:
            raise ValueError("Dataset exceeds the event limit")
        timestamp = _utc(event.get("timestamp")).timestamp()
        start = math.floor(timestamp / window_seconds) * window_seconds
        app = event.get("app_id", event.get("application_id"))
        if app is None:
            raise ValueError("Application identifier is required")
        groups[(start, str(app))].append((timestamp, event))
        if len(groups) > MAX_WINDOWS:
            raise ValueError("Dataset exceeds the window limit")

    result = []
    for (start, app), observations in sorted(groups.items()):
        n = len(observations)
        routes = Counter()
        sources = Counter()
        durations = []
        labels = set()
        auth = failed = client_errors = server_errors = denied = 0
        first = last = observations[0][0]
        for timestamp, event in observations:
            first, last = min(first, timestamp), max(last, timestamp)
            route = event.get("route") or event.get("normalized_route")
            if route:
                routes[str(route)] += 1
            source = event.get("source") or event.get("source_id")
            if source:
                sources[str(source)] += 1
            status = _number(event.get("status", event.get("status_code")))
            client_errors += int(400 <= status < 500)
            server_errors += int(500 <= status < 600)
            denied += int(status == 403)
            outcome = str(event.get("auth_result") or "").lower()
            known_outcomes = ("failure", "failed", "denied", "success", "succeeded")
            auth += int(outcome in known_outcomes)
            failed += int(outcome in ("failure", "failed", "denied"))
            if event.get("duration_ms") is not None:
                duration = _number(event["duration_ms"])
                if duration < 0:
                    raise ValueError("Request duration must be nonnegative")
                durations.append(duration)
            label = event.get("label")
            labels.add(str(label).strip() if label is not None else "")
        minute = (start % 86400) / 86400 * math.tau
        result.append(
            {
                "app_id": app,
                "window_start": datetime.fromtimestamp(start, timezone.utc).isoformat(),
                "window_seconds": window_seconds,
                "label": next(iter(labels))
                if len(labels) == 1 and "" not in labels
                else None,
                "request_count": n,
                "failed_auth_count": failed,
                "failure_ratio": failed / max(auth, 1),
                "client_error_ratio": client_errors / n,
                "server_error_ratio": server_errors / n,
                "denied_count": denied,
                "mean_duration_ms": statistics.fmean(durations) if durations else 0,
                "duration_variance": statistics.pvariance(durations)
                if durations
                else 0,
                "distinct_routes": len(routes),
                "max_route_share": max(routes.values(), default=0) / n,
                "requests_per_minute": n * 60 / window_seconds,
                "mean_gap_seconds": (last - first) / max(n - 1, 1),
                "auth_share": auth / n,
                "hour_sin": math.sin(minute),
                "hour_cos": math.cos(minute),
                "weekend": int(
                    datetime.fromtimestamp(start, timezone.utc).weekday() >= 5
                ),
                "denied_ratio": denied / n,
                "failed_request_ratio": failed / n,
                "smoothed_auth_failure_ratio": (failed + 1) / (auth + 8),
                "source_concentration": max(sources.values(), default=0) / n,
                "distinct_source_share": len(sources) / n,
                "route_entropy": -sum(
                    (c / n) * math.log2(c / n) for c in routes.values()
                ),
                "median_duration_ms": statistics.median(durations) if durations else 0,
                "p95_duration_ms": float(np.quantile(durations, 0.95))
                if durations
                else 0,
            }
        )
    return result


def _matrix(rows, features):
    if any(feature not in row for row in rows for feature in features):
        raise ValueError("A selected feature is missing from a window")
    return np.array([[_number(row[f]) for f in features] for row in rows], dtype=float)


def _split(rows, fraction):
    starts = sorted({_utc(r["window_start"]) for r in rows})
    if len(starts) < 4:
        raise ValueError("At least four distinct eligible UTC windows are required")
    cutoff = starts[max(2, min(len(starts) - 1, int(len(starts) * (1 - fraction))))]
    train_rows = [r for r in rows if _utc(r["window_start"]) < cutoff]
    test_rows = [r for r in rows if _utc(r["window_start"]) >= cutoff]
    return train_rows, test_rows, cutoff.isoformat()


def _baseline(x, quantile):
    median = np.median(x, axis=0)
    mad = np.median(abs(x - median), axis=0)
    std = x.std(axis=0)
    scale = np.where(mad > 1e-9, 1.4826 * mad, np.where(std > 1e-9, std, 1))
    result = {
        "median": median,
        "mad": mad,
        "scale": scale,
        "mean": x.mean(axis=0),
        "std": std,
        "p05": np.quantile(x, 0.05, axis=0),
        "p95": np.quantile(x, 0.95, axis=0),
        "trailing_mean": x[-12:].mean(axis=0),
    }
    scores = _deviations(result, x).max(axis=1)
    result["threshold"] = float(np.quantile(scores, quantile))
    return result


def _deviations(baseline, x):
    return abs(x - baseline["median"]) / baseline["scale"]


def _distribution(values):
    return {
        name: float(np.quantile(values, q))
        for name, q in [
            ("min", 0),
            ("p25", 0.25),
            ("median", 0.5),
            ("p75", 0.75),
            ("p95", 0.95),
            ("max", 1),
        ]
    }


def _rates(y, flags, scores):
    y = np.asarray(y, dtype=bool)
    flags = np.asarray(flags, dtype=bool)
    tn, fp, fn, tp = confusion_matrix(y, flags, labels=[False, True]).ravel()
    result = {
        "false_positive_rate": float(fp / (fp + tn)) if fp + tn else None,
        "false_negative_rate": float(fn / (fn + tp)) if fn + tp else None,
        "detection_rate": float(tp / (tp + fn)) if tp + fn else None,
        "true_positives": int(tp),
        "false_positives": int(fp),
        "true_negatives": int(tn),
        "false_negatives": int(fn),
        "binary_confusion_matrix": [[int(tn), int(fp)], [int(fn), int(tp)]],
        "binary_accuracy": float(accuracy_score(y, flags)),
        "binary_precision": float(precision_score(y, flags, zero_division=0)),
        "binary_recall": float(recall_score(y, flags, zero_division=0)),
        "binary_f1": float(f1_score(y, flags, zero_division=0)),
    }
    if len(set(y)) == 2:
        result["roc_auc"] = float(roc_auc_score(y, scores))
        result["pr_auc_average_precision"] = float(average_precision_score(y, scores))
    return result


COMPONENTS = (
    "contextual_statistical",
    "structured_rules",
    "isolation_forest",
    "extra_trees",
)


def _period(row):
    moment = _utc(row["window_start"])
    return (moment.weekday() >= 5, moment.hour // 6)


def _context_scores(model, x, rows):
    scores = np.empty(len(x))
    groups = defaultdict(list)
    for i, row in enumerate(rows):
        groups[_period(row)].append(i)
    for period, index in groups.items():
        baseline = model["periods"].get(period, model["baseline"])
        deviations = _deviations(baseline, x[index])
        # Require support from more than the single most extreme feature.
        scores[index] = np.sort(deviations, axis=1)[:, -min(3, x.shape[1]) :].mean(
            axis=1
        )
    return scores


def _component_raw(model, name, x, rows):
    if name == "contextual_statistical":
        return _context_scores(model, x, rows)
    if name == "structured_rules":
        return (
            np.maximum.reduce(
                [x[:, j] / threshold for j, threshold in model["rule_columns"]],
                initial=0.0,
                axis=0,
            )
            if model["rule_columns"]
            else np.zeros(len(x))
        )
    if name == "isolation_forest":
        return -model["isolation_forest"].decision_function(x)
    estimator = model["extra_trees"]
    normal_col = list(estimator.classes_).index(model["normal_label"])
    return 1 - estimator.predict_proba(x)[:, normal_col]


def component_scores(model, x, rows):
    """Transform detector outputs to empirical ranks from the fitting cohort."""
    scores = []
    for name in model["names"]:
        raw = _component_raw(model, name, x, rows)
        reference = model["references"][name]
        left = np.searchsorted(reference, raw, side="left")
        right = np.searchsorted(reference, raw, side="right")
        scores.append((left + right + 1) / (2 * (len(reference) + 1)))
    return np.column_stack(scores)


def _operating_points(scores, truth):
    order = np.argsort(-scores, kind="stable")
    ranked = scores[order]
    positives = truth[order]
    boundaries = np.flatnonzero(np.r_[ranked[1:] != ranked[:-1], True])
    tp = np.r_[0, np.cumsum(positives)[boundaries]]
    fp = np.r_[0, boundaries + 1 - tp[1:]]
    recalls = tp / max(np.sum(truth), 1)
    precisions = tp / np.maximum(tp + fp, 1)
    return {
        "threshold": np.r_[np.nextafter(ranked[0], np.inf), ranked[boundaries]],
        "precision": precisions,
        "recall": recalls,
        "f1": 2 * precisions * recalls / np.maximum(precisions + recalls, 1e-12),
        "false_positive_rate": fp / max(np.sum(~truth), 1),
    }


def _select_threshold(values, truth, weight_options, budget):
    best = None
    for weights in weight_options:
        points = _operating_points(values @ weights, truth)
        eligible = np.flatnonzero(points["false_positive_rate"] <= budget)
        # Higher recall first, then fewer false alerts for equal recall.
        i = max(
            eligible,
            key=lambda k: (
                points["recall"][k],
                points["f1"][k],
                -points["false_positive_rate"][k],
            ),
        )
        preference = (
            points["recall"][i],
            points["f1"][i],
            -points["false_positive_rate"][i],
        )
        if best is None or preference > best[0]:
            best = (
                preference,
                weights,
                {key: float(value[i]) for key, value in points.items()},
            )
    return best[1], best[2]


def _curve(x, y, xname, yname):
    keep = np.unique(np.linspace(0, len(x) - 1, min(80, len(x)), dtype=int))
    return [{xname: float(x[i]), yname: float(y[i])} for i in keep]


def evaluation_details(truth, scores, flags, rows, features, normal):
    """Operating curves and outcome examples derived only from supplied decisions."""
    result = _rates(truth, flags, scores)
    if len(set(truth)) == 2:
        precision, recall, _ = precision_recall_curve(truth, scores)
        fpr, tpr, _ = roc_curve(truth, scores)
        result["pr_curve"] = _curve(recall, precision, "recall", "precision")
        result["roc_curve"] = _curve(fpr, tpr, "fpr", "tpr")
    points = _operating_points(scores, truth)
    idx = np.unique(
        np.linspace(
            0,
            len(points["threshold"]) - 1,
            min(32, len(points["threshold"])),
            dtype=int,
        )
    )
    result["threshold_analysis"] = [
        {k: float(v[i]) for k, v in points.items()} for i in idx
    ]
    for key, mask in [
        ("false_positive_examples", (~truth) & flags),
        ("false_negative_examples", truth & (~flags)),
    ]:
        result[key] = [
            {
                "window_start": rows[i]["window_start"],
                "score": float(scores[i]),
                "label": rows[i]["label"],
                "scenario": rows[i].get("scenario"),
                "observed": {f: rows[i][f] for f in features},
            }
            for i in np.flatnonzero(mask)[:8]
        ]
    by_scenario = defaultdict(lambda: {"windows": 0, "flagged": 0})
    for row, flag in zip(rows, flags):
        group = by_scenario[row.get("scenario") or row["label"]]
        group["windows"] += 1
        group["flagged"] += int(flag)
    result["scenario_outcomes"] = dict(by_scenario)
    spikes = [
        i
        for i, r in enumerate(rows)
        if r.get("scenario_family") == "legitimate_spike" and r["label"] == normal
    ]
    result["legitimate_spikes"] = {
        "windows": len(spikes),
        "flagged": int(flags[spikes].sum()),
    }
    return result


def validated_experiment(
    fit_rows,
    validation,
    final,
    features,
    normal="normal",
    seed=42,
    threads=1,
    budget=0.05,
    n_estimators=72,
    rule_thresholds=None,
):
    """Fit once, freeze weights and operating points on validation, then evaluate."""
    if (
        not all([fit_rows, validation, final])
        or sum(map(len, (fit_rows, validation, final))) > MAX_WINDOWS
    ):
        raise ValueError("Supply three bounded, nonempty application cohorts")
    if not 0 < budget < 1 or not 1 <= threads <= 4 or not 8 <= n_estimators <= 256:
        raise ValueError("Invalid experiment budget")
    rows = [*fit_rows, *validation, *final]
    if (
        len({r["app_id"] for r in rows}) != 1
        or len({r["window_seconds"] for r in rows}) != 1
    ):
        raise ValueError("Use one application and one window width")
    if any(not r.get("label") for r in rows):
        raise ValueError("Three labeled cohorts are required")
    times = [
        [_utc(r["window_start"]).timestamp() for r in part]
        for part in (fit_rows, validation, final)
    ]
    width = rows[0]["window_seconds"]
    if (
        any(len(t) != len(set(t)) or any(s % width for s in t) for t in times)
        or max(times[0]) + width > min(times[1])
        or max(times[1]) + width > min(times[2])
    ):
        raise ValueError(
            "Fitting, validation and final windows must be ordered and disjoint"
        )
    x = _matrix(fit_rows, features)
    labels = np.array([r["label"] for r in fit_rows])
    clean = labels == normal
    truth_v = np.array([r["label"] != normal for r in validation])
    if clean.sum() < 4 or clean.all() or len(set(truth_v)) != 2:
        raise ValueError(
            "Fit and validation both need normal and reviewed suspicious windows"
        )
    clean_rows = [r for r, ordinary in zip(fit_rows, clean) if ordinary]
    if rule_thresholds is None:
        rule_thresholds = [
            {"feature": f, "threshold": t}
            for f, t in [
                ("failed_auth_count", 8),
                ("server_error_ratio", 0.35),
                ("mean_duration_ms", 1800),
                ("denied_count", 8),
                ("request_count", 160),
            ]
        ]
    rule_columns = [
        (features.index(r["feature"]), float(r["threshold"]))
        for r in rule_thresholds
        if r["feature"] in features
        and math.isfinite(float(r["threshold"]))
        and r["threshold"] > 0
    ]
    with threadpool_limits(limits=threads):
        before = perf_counter()
        periods = defaultdict(list)
        for i, r in enumerate(clean_rows):
            periods[_period(r)].append(i)
        ordinary = x[clean]
        model = {
            "names": COMPONENTS,
            "normal_label": normal,
            "baseline": _baseline(ordinary, 0.975),
            "periods": {
                period: _baseline(ordinary[idx], 0.975)
                for period, idx in periods.items()
                if len(idx) >= 12
            },
            "rule_columns": rule_columns,
            "isolation_forest": IsolationForest(
                n_estimators=n_estimators,
                max_samples=min(256, len(ordinary)),
                contamination=0.03,
                n_jobs=threads,
                random_state=seed,
            ).fit(ordinary),
            "extra_trees": ExtraTreesClassifier(
                n_estimators=n_estimators,
                min_samples_leaf=2,
                max_depth=10,
                class_weight="balanced",
                random_state=seed,
                n_jobs=threads,
            ).fit(x, labels),
        }
        model["references"] = {
            name: np.sort(_component_raw(model, name, ordinary, clean_rows))
            for name in COMPONENTS
        }
        values_v = component_scores(model, _matrix(validation, features), validation)
        training_seconds = perf_counter() - before
        # Fixed candidate set. No weights or thresholds are selected on the final cohort.
        grid = [
            [0.15, 0.20, 0.15, 0.50],
            [0.10, 0.20, 0.10, 0.60],
            [0.10, 0.10, 0.10, 0.70],
            [0.10, 0.15, 0.25, 0.50],
            [0.10, 0.45, 0.10, 0.35],
            [0.20, 0.30, 0.20, 0.30],
        ]
        recipes = {
            name: [np.eye(len(COMPONENTS))[i]] for i, name in enumerate(COMPONENTS)
        }
        recipes["validated_hybrid"] = [np.asarray(w) for w in grid]
        frozen = {
            name: _select_threshold(values_v, truth_v, grid, budget)
            for name, grid in recipes.items()
        }
        x_final = _matrix(final, features)
        truth = np.array([r["label"] != normal for r in final])
        results = {}
        for name, (weights, op) in frozen.items():
            keep = np.flatnonzero(weights)
            included = tuple(COMPONENTS[i] for i in keep)
            small = {
                **model,
                "names": included,
                "references": {k: model["references"][k] for k in included},
            }
            for candidate in ("isolation_forest", "extra_trees"):
                if candidate not in included:
                    del small[candidate]
            artifact = {
                "schema_version": SCHEMA_VERSION,
                "algorithm": name,
                "features": list(features),
                "window_seconds": width,
                "normal_label": normal,
                "estimator": None,
                "scaler": None,
                "baseline": model["baseline"],
                "components": small,
                "weights": weights[keep].tolist(),
                "decision_threshold": op["threshold"],
            }
            tic = perf_counter()
            scores, flags, _ = _raw(artifact, x_final, final)
            elapsed = perf_counter() - tic
            metrics = {
                **evaluation_details(truth, scores, flags, final, features, normal),
                "algorithm": name,
                "deployable": True,
                "features": list(features),
                "window_seconds": width,
                "training_windows": len(fit_rows),
                "validation_windows": len(validation),
                "evaluation_windows": len(final),
                "labeled_evaluation_windows": len(final),
                "evaluation_cutoff": min(r["window_start"] for r in final),
                "evaluation_method": "Chronological fit, validation-only threshold selection, frozen final evaluation",
                "score_distribution": _distribution(scores),
                "training_seconds": training_seconds,
                "training_time_scope": "Shared component fitting and validation reference scoring",
                "inference_ms_per_window": elapsed * 1000 / len(final),
                "flagged_windows": int(flags.sum()),
                "flagged_fraction": float(flags.mean()),
                "decision_threshold": op["threshold"],
                "validation_operating_point": op,
                "threads": threads,
                "seed": seed,
                "hyperparameters": {
                    "n_estimators": n_estimators,
                    "false_positive_budget": budget,
                    "weights": dict(zip(included, weights[keep].tolist())),
                    "normal_label": normal,
                    "rules": rule_thresholds,
                },
                "training_class_counts": dict(Counter(r["label"] for r in fit_rows)),
                "evaluation_class_counts": dict(Counter(r["label"] for r in final)),
                "reference_windows": int(clean.sum()),
                "context_bins_fitted": len(model["periods"]),
            }
            if name in ("isolation_forest", "structured_rules"):
                raw = _component_raw(model, name, x_final, final)
                default = raw > 0 if name == "isolation_forest" else raw >= 1
                metrics["default_operating_point"] = _rates(truth, default, raw)
            if name == "extra_trees":
                metrics["global_feature_importance"] = dict(
                    zip(features, model[name].feature_importances_.tolist())
                )
            results[name] = artifact, metrics
        return results


def _raw(artifact, x, rows=None):
    algorithm = artifact["algorithm"]
    if "components" in artifact:
        values = component_scores(artifact["components"], x, rows)
        scores = values @ np.asarray(artifact["weights"])
        flags = scores >= artifact["decision_threshold"]
        return scores, flags, np.where(flags, "unusual", "typical")
    if algorithm == "dbscan":
        raise ValueError("DBSCAN is available for training-set exploration only")
    if algorithm == "statistical":
        scores = _deviations(artifact["baseline"], x).max(axis=1)
        flags = scores > artifact["baseline"]["threshold"]
    elif algorithm == "isolation_forest":
        scores = -artifact["estimator"].decision_function(x)
        flags = scores > 0
    else:
        estimator = artifact["estimator"]
        if artifact["scaler"] is not None:
            x = artifact["scaler"].transform(x)
        labels = estimator.predict(x)
        normal_index = list(estimator.classes_).index(artifact["normal_label"])
        scores = 1 - estimator.predict_proba(x)[:, normal_index]
        return scores, labels != artifact["normal_label"], labels
    return scores, flags, np.where(flags, "unusual", "typical")


def _bounded(params, key, default, lower, upper, integer=False):
    value = params.get(key, default)
    if (
        isinstance(value, bool)
        or not isinstance(value, (int, float))
        or not lower <= value <= upper
    ):
        raise ValueError(f"{key} must be between {lower} and {upper}")
    if integer and type(value) is not int:
        raise ValueError(f"{key} must be an integer")
    return value


def train(
    rows,
    algorithm="isolation_forest",
    *,
    features=None,
    params=None,
    test_fraction=0.25,
    seed=42,
    threads=1,
    rule_thresholds=None,
):
    """Return an in-memory trusted artifact and JSON-compatible holdout evaluation."""
    if algorithm not in ALGORITHMS:
        raise ValueError("Unsupported algorithm")
    if len(rows) > MAX_WINDOWS or not 0.10 <= test_fraction <= 0.5:
        raise ValueError("Use at most 20,000 windows and a 10–50% holdout")
    if type(threads) is not int or not 1 <= threads <= 4:
        raise ValueError("CPU thread limit must be 1–4")
    if type(seed) is not int or not 0 <= seed < 2**32:
        raise ValueError("Random seed must be an unsigned 32-bit integer")
    if algorithm == "dbscan" and len(rows) > 1200:
        raise ValueError("DBSCAN is limited to 1,200 candidate windows")
    selected = list(
        [f for f in FEATURES if all(f in row for row in rows)]
        if features is None
        else features
    )
    if (
        not selected
        or len(set(selected)) != len(selected)
        or set(selected) - set(FEATURES)
    ):
        raise ValueError("Choose distinct features from the application-window schema")
    params = dict(params or {})
    available = {
        "statistical": set(),
        "isolation_forest": {"n_estimators", "contamination"},
        "random_forest": {"n_estimators", "max_depth", "min_samples_leaf"},
        "extra_trees": {"n_estimators", "max_depth", "min_samples_leaf"},
        "validated_hybrid": {"n_estimators", "false_positive_budget"},
        "decision_tree": {"max_depth", "min_samples_leaf"},
        "logistic_regression": {"C"},
        "dbscan": {"eps", "min_samples"},
    }
    if set(params) - available[algorithm] - {"normal_label", "baseline_quantile"}:
        raise ValueError("Unknown hyperparameter for selected algorithm")
    normal = str(params.get("normal_label", "normal"))
    quantile = _bounded(params, "baseline_quantile", 0.975, 0.5, 0.999)
    widths = {row.get("window_seconds") for row in rows}
    if len(widths) != 1:
        raise ValueError("Use one aggregation width per experiment")
    width = widths.pop()
    if type(width) is not int or not 1 <= width <= 86400:
        raise ValueError("Aggregation width is required")
    keys = set()
    for row in rows:
        start = _utc(row["window_start"]).timestamp()
        key = row["app_id"], start
        if key in keys or start % width != 0:
            raise ValueError("Duplicate or overlapping application windows")
        keys.add(key)
    eligible = (
        rows
        if algorithm not in (*SUPERVISED, "validated_hybrid")
        else [r for r in rows if r.get("label")]
    )
    ordered = sorted(
        eligible, key=lambda r: (_utc(r["window_start"]), str(r["app_id"]))
    )
    earlier, later, cutoff = _split(ordered, test_fraction)
    if algorithm == "validated_hybrid":
        fit_rows, validation, _ = _split(earlier, 0.25)
        if len({r["app_id"] for r in ordered}) != 1:
            raise ValueError("Use one application per historical baseline")
        artifact, metrics = validated_experiment(
            fit_rows,
            validation,
            later,
            selected,
            normal,
            seed,
            threads,
            _bounded(params, "false_positive_budget", 0.05, 0.001, 0.25),
            _bounded(params, "n_estimators", 72, 8, 256, True),
            rule_thresholds,
        )[algorithm]
        return artifact, metrics
    normal_rows = [r for r in earlier if r.get("label") == normal]
    baseline_rows = normal_rows if len(normal_rows) >= 10 else earlier
    fit_rows = (
        baseline_rows if algorithm in ("isolation_forest", "statistical") else earlier
    )
    x = _matrix(fit_rows, selected)
    x_eval = _matrix(later, selected)
    y = [str(r["label"]) for r in earlier] if algorithm in SUPERVISED else None
    if y and (len(set(y)) < 2 or normal not in y or len(set(y)) > 32):
        raise ValueError(
            "Training needs a normal class and 1–31 reviewed activity classes"
        )
    artifact = {
        "schema_version": SCHEMA_VERSION,
        "algorithm": algorithm,
        "features": selected,
        "window_seconds": width,
        "normal_label": normal,
        "estimator": None,
        "scaler": None,
    }
    evaluation = {
        "algorithm": algorithm,
        "features": selected,
        "window_seconds": width,
        "training_windows": len(earlier),
        "fitted_windows": len(fit_rows),
        "normal_fit_windows": sum(r.get("label") == normal for r in fit_rows),
        "evaluation_windows": len(later),
        "excluded_unlabeled_windows": len(rows) - len(eligible),
        "evaluation_cutoff": cutoff,
        "evaluation_method": "Chronological holdout grouped by UTC window start",
        "seed": seed,
        "threads": threads,
        "test_fraction": test_fraction,
    }
    with threadpool_limits(limits=threads):
        started = perf_counter()
        baseline = _baseline(_matrix(baseline_rows, selected), quantile)
        artifact["baseline"] = baseline
        estimator = None
        settings = {"baseline_quantile": quantile, "normal_label": normal}
        if algorithm == "isolation_forest":
            settings.update(
                n_estimators=_bounded(params, "n_estimators", 80, 8, 256, True),
                contamination=_bounded(params, "contamination", 0.03, 0.001, 0.5),
            )
            estimator = IsolationForest(
                n_estimators=settings["n_estimators"],
                contamination=settings["contamination"],
                random_state=seed,
                n_jobs=threads,
                max_samples=min(256, len(x)),
            )
        elif algorithm in ("random_forest", "decision_tree", "extra_trees"):
            settings.update(
                max_depth=_bounded(params, "max_depth", 8, 1, 24, True),
                min_samples_leaf=_bounded(params, "min_samples_leaf", 1, 1, 100, True),
            )
            tree_options = {k: settings[k] for k in ("max_depth", "min_samples_leaf")}
            if algorithm in ("random_forest", "extra_trees"):
                settings["n_estimators"] = _bounded(
                    params, "n_estimators", 80, 8, 256, True
                )
                forest_class = (
                    ExtraTreesClassifier
                    if algorithm == "extra_trees"
                    else RandomForestClassifier
                )
                estimator = forest_class(
                    n_estimators=settings["n_estimators"],
                    n_jobs=threads,
                    class_weight="balanced",
                    random_state=seed,
                    **tree_options,
                )
            else:
                estimator = DecisionTreeClassifier(
                    class_weight="balanced", random_state=seed, **tree_options
                )
        elif algorithm == "logistic_regression":
            settings["C"] = _bounded(params, "C", 1, 0.001, 100)
            estimator = LogisticRegression(
                C=settings["C"],
                max_iter=500,
                class_weight="balanced",
                random_state=seed,
            )
            artifact["scaler"] = StandardScaler().fit(x)
        elif algorithm == "dbscan":
            settings.update(
                eps=_bounded(params, "eps", 0.8, 0.01, 5),
                min_samples=_bounded(params, "min_samples", 5, 2, 100, True),
            )
            artifact["scaler"] = StandardScaler().fit(x)
            estimator = DBSCAN(
                eps=settings["eps"], min_samples=settings["min_samples"], n_jobs=threads
            )
        evaluation["hyperparameters"] = settings
        if estimator is not None:
            scaled = (
                artifact["scaler"].transform(x) if artifact["scaler"] is not None else x
            )
            estimator.fit(scaled, y)
            artifact["estimator"] = estimator
        evaluation["training_seconds"] = perf_counter() - started
        if algorithm == "dbscan":
            counts = Counter(int(v) for v in estimator.labels_)
            evaluation.update(
                cluster_sizes={str(k): v for k, v in counts.items() if k >= 0},
                noise_windows=counts.get(-1, 0),
                held_out_windows=len(later),
                evaluation_windows=0,
                deployable=False,
                evaluation_method="Descriptive clustering on training windows only",
            )
            return artifact, evaluation
        t0 = perf_counter()
        scores, flags, labels = _raw(artifact, x_eval)
        evaluation["inference_ms_per_window"] = (
            (perf_counter() - t0) * 1000 / len(later)
        )
        evaluation.update(
            score_distribution=_distribution(scores),
            flagged_windows=int(flags.sum()),
            flagged_fraction=float(np.mean(flags)),
            deployable=True,
        )
        evaluation["chronological_flag_rates"] = [
            float(part.mean()) for part in np.array_split(flags, min(4, len(flags)))
        ]
        base_scores = _deviations(baseline, x_eval).max(axis=1)
        base_flags = base_scores > baseline["threshold"]
        evaluation["baseline"] = {
            "threshold": baseline["threshold"],
            "flagged_fraction": float(base_flags.mean()),
            "score_distribution": _distribution(base_scores),
        }
        known = [i for i, r in enumerate(later) if r.get("label")]
        evaluation["labeled_evaluation_windows"] = len(known)
        if known:
            binary = [later[i]["label"] != normal for i in known]
            evaluation.update(_rates(binary, flags[known], scores[known]))
            evaluation["baseline"].update(
                _rates(binary, base_flags[known], base_scores[known])
            )
            evaluation["false_positive_examples"] = [
                {
                    "window_start": later[i]["window_start"],
                    "score": float(scores[i]),
                    "observed": {f: later[i][f] for f in selected},
                }
                for i in known
                if later[i]["label"] == normal and flags[i]
            ][:15]
        if y is not None:
            truth = [str(r["label"]) for r in later]
            classes = sorted(set(truth) | set(y))
            evaluation.update(
                classes=classes,
                training_class_counts=dict(Counter(y)),
                evaluation_class_counts=dict(Counter(truth)),
                confusion_matrix=confusion_matrix(
                    truth, labels, labels=classes
                ).tolist(),
                accuracy=float(accuracy_score(truth, labels)),
                precision_macro=float(
                    precision_score(truth, labels, average="macro", zero_division=0)
                ),
                recall_macro=float(
                    recall_score(truth, labels, average="macro", zero_division=0)
                ),
                f1_macro=float(
                    f1_score(truth, labels, average="macro", zero_division=0)
                ),
                f1_weighted=float(
                    f1_score(truth, labels, average="weighted", zero_division=0)
                ),
            )
        if hasattr(estimator, "feature_importances_"):
            evaluation["global_feature_importance"] = dict(
                zip(selected, map(float, estimator.feature_importances_))
            )
    return artifact, evaluation


def predict(artifact, rows):
    """Return model decisions and historical context for already aggregated windows."""
    if artifact.get("schema_version") != SCHEMA_VERSION:
        raise ValueError("Unsupported feature schema")
    if len(rows) > MAX_WINDOWS:
        raise ValueError("Prediction batch exceeds the window limit")
    if not rows:
        return []
    if any(r.get("window_seconds") != artifact["window_seconds"] for r in rows):
        raise ValueError("Prediction window width differs from training")
    features = artifact["features"]
    baseline = artifact["baseline"]
    algorithm = artifact["algorithm"]
    x = _matrix(rows, features)
    scores, flags, labels = _raw(artifact, x, rows)
    deviations = _deviations(baseline, x)
    results = []
    paths = (
        artifact["estimator"].decision_path(x) if algorithm == "decision_tree" else None
    )
    for i, row in enumerate(rows):
        evidence = []
        for j in np.argsort(-deviations[i], kind="stable")[:3]:
            evidence.append(
                {
                    "feature": features[j],
                    "observed": float(x[i, j]),
                    "expected_median": float(baseline["median"][j]),
                    "p05": float(baseline["p05"][j]),
                    "p95": float(baseline["p95"][j]),
                    "scaled_deviation": float(deviations[i, j]),
                }
            )
        if "components" in artifact:
            explanation = f"Historical-window score {scores[i]:.3f}; validation-selected review threshold {artifact['decision_threshold']:.3f}."
        elif algorithm == "statistical":
            explanation = f"Maximum scaled deviation {scores[i]:.3g} against a training threshold of {baseline['threshold']:.3g}."
        elif algorithm == "isolation_forest":
            explanation = f"Isolation Forest returned {scores[i]:.3g} on a signed anomaly scale. Scores above zero cross its anomaly threshold."
        else:
            explanation = (
                f"The classifier selected the activity category “{labels[i]}”."
            )
        result = {
            "flagged": bool(flags[i]),
            "label": str(labels[i]),
            "score": float(scores[i]),
            "explanation": explanation,
            "evidence": evidence,
            "method": algorithm,
            "window_start": row.get("window_start"),
            "limitation": "Feature deviations describe training-set context. An unusual window requires analyst review.",
        }
        if paths is not None:
            tree = artifact["estimator"].tree_
            path = []
            for node in paths.indices[paths.indptr[i] : paths.indptr[i + 1]]:
                j = tree.feature[node]
                if j >= 0:
                    value = float(x[i, j])
                    threshold = float(tree.threshold[node])
                    path.append(
                        {
                            "feature": features[j],
                            "observed": value,
                            "threshold": threshold,
                            "branch": "<=" if np.float32(value) <= threshold else ">",
                        }
                    )
            result["decision_path"] = path
        results.append(result)
    return results
