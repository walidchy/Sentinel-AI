"""Contract and chronology tests using only generated monitoring telemetry."""

import json
import unittest
from datetime import datetime, timedelta, timezone

import numpy as np

from sentinel.ml import ALGORITHMS, FEATURES, aggregate, predict, train


def synthetic_events(count=480):
    """Constant intervals with an annotated, recurring synthetic latency condition."""
    base = datetime(2025, 1, 1, tzinfo=timezone.utc)
    for i in range(count):
        window = i // 8
        slow = window % 5 == 3
        yield {
            "app_id": "fixture",
            "timestamp": base + timedelta(seconds=window * 300 + i % 8),
            "duration_ms": (1100 if slow else 40) + i % 7,
            "route": "/health",
            "status": 200,
            "label": "delayed" if slow else "normal",
            "event_type": "http",
            "auth_result": "none",
        }


class FeatureTests(unittest.TestCase):
    def test_windows_are_time_aligned_and_application_scoped(self):
        events = list(synthetic_events(16))
        events[0].update(
            route="/session", status=403, auth_result="failure", label="review"
        )
        events[1].update(auth_result="success")
        rows = aggregate([dict(events[0], app_id="other"), *reversed(events)])
        self.assertEqual(len(rows), 3)
        first = next(r for r in rows if r["app_id"] == "fixture")
        self.assertEqual(first["request_count"], 8)
        self.assertEqual(first["failed_auth_count"], 1)
        self.assertEqual(first["failure_ratio"], 0.5)
        self.assertEqual(first["client_error_ratio"], 1 / 8)
        self.assertEqual(first["denied_count"], 1)
        self.assertEqual(first["max_route_share"], 7 / 8)
        self.assertEqual(first["mean_gap_seconds"], 1)
        self.assertIsNone(first["label"])
        self.assertTrue(set(FEATURES) <= first.keys())

    def test_missing_values_and_missing_labels(self):
        events = list(synthetic_events(2))
        del events[0]["label"]
        for row in events:
            row.pop("route")
            row.pop("duration_ms")
        window = aggregate(events)[0]
        self.assertIsNone(window["label"])
        self.assertEqual(window["duration_variance"], 0)
        self.assertEqual(window["distinct_routes"], 0)
        with self.assertRaises(ValueError):
            aggregate([dict(events[0], duration_ms=float("inf"))])


class ExperimentTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rows = aggregate(synthetic_events())

    def test_algorithms_train_and_emit_real_scores(self):
        for algorithm in ALGORITHMS:
            with self.subTest(algorithm=algorithm):
                artifact, result = train(self.rows, algorithm)
                self.assertGreater(result["training_windows"], 0)
                self.assertGreater(result["training_seconds"], 0)
                json.dumps(result, allow_nan=False)
                if algorithm == "dbscan":
                    self.assertEqual(
                        sum(result["cluster_sizes"].values()) + result["noise_windows"],
                        result["training_windows"],
                    )
                    with self.assertRaises(ValueError):
                        predict(artifact, self.rows[:1])
                    continue
                decisions = predict(artifact, self.rows[-3:])
                self.assertEqual(len(decisions), 3)
                json.dumps(decisions, allow_nan=False)
                self.assertIn("observed", decisions[0]["evidence"][0])
                self.assertEqual(result["labeled_evaluation_windows"], 15)
                if algorithm == "decision_tree":
                    self.assertTrue(decisions[0]["decision_path"])
                    self.assertEqual(sum(map(sum, result["confusion_matrix"])), 15)
                    self.assertEqual(decisions[1]["label"], "delayed")

    def test_future_distribution_cannot_influence_preprocessing_or_training(self):
        artifact, result = train(self.rows, "logistic_regression")
        revised = [
            dict(r, mean_duration_ms=90000)
            if r["window_start"] >= result["evaluation_cutoff"]
            else r
            for r in self.rows
        ]
        altered, _ = train(revised, "logistic_regression")
        np.testing.assert_array_equal(artifact["scaler"].mean_, altered["scaler"].mean_)
        np.testing.assert_array_equal(
            artifact["baseline"]["median"], altered["baseline"]["median"]
        )
        np.testing.assert_array_equal(
            artifact["estimator"].coef_, altered["estimator"].coef_
        )

    def test_chronological_cutoff_stays_together_across_applications(self):
        joined = self.rows + [dict(r, app_id="another") for r in self.rows]
        _, result = train(joined, "statistical")
        expected = sum(r["window_start"] < result["evaluation_cutoff"] for r in joined)
        self.assertEqual(expected, result["training_windows"])

    def test_eligibility_and_artifact_schema(self):
        for candidate in [
            self.rows + [self.rows[0]],
            [dict(r, window_seconds=600) for r in self.rows],
            [dict(r, window_start="2025-01-01T00:00:01Z") for r in self.rows],
        ]:
            with self.assertRaises(ValueError):
                train(candidate)
        unlabeled = [dict(r, label=None) for r in self.rows]
        with self.assertRaises(ValueError):
            train(unlabeled, "decision_tree")
        with self.assertRaises(ValueError):
            train(self.rows, features=["label"])
        artifact, result = train(
            unlabeled, "statistical", features=["mean_duration_ms"]
        )
        self.assertNotIn("accuracy", result)
        self.assertNotIn("false_positive_rate", result)
        with self.assertRaises(ValueError):
            predict(artifact, [dict(self.rows[0], window_seconds=3)])
        with self.assertRaises(ValueError):
            predict(dict(artifact, schema_version=0), self.rows)
        with self.assertRaises(ValueError):
            train(self.rows * 21, "dbscan")
        with self.assertRaises(ValueError):
            train(self.rows, "isolation_forest", params={"n_estimators": 12000})


if __name__ == "__main__":
    unittest.main()
