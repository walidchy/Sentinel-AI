import json
import secrets
import time
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient


@pytest.fixture
def environment(tmp_path, monkeypatch):
    monkeypatch.setenv(
        "DATABASE_URL", "sqlite:///" + (tmp_path / "workflow.db").as_posix()
    )
    monkeypatch.setenv("DEMO_DATABASE_URL", "")
    monkeypatch.setenv("SECRET_KEY", secrets.token_urlsafe(32))
    monkeypatch.setenv("ARTIFACT_DIR", str(tmp_path / "artifacts"))
    from sentinel.db import Base, primary
    from sentinel.main import app

    Base.metadata.create_all(primary)
    with TestClient(app) as client:
        yield client
    primary.dispose()


def test_owner_to_model_to_incident_report(environment):
    client = environment
    assert client.get("/api/v1/me", headers={"X-Sentinel-Demo": "1"}).status_code == 503
    assert (
        client.post("/api/v1/auth/logout", headers={"X-Sentinel-Demo": "1"}).status_code
        == 403
    )
    owner = {
        "name": "Owner",
        "email": "owner@example.test",
        "password": "a long owner password",
        "workspace": "Testing",
    }
    registration = client.post("/api/v1/auth/register", json=owner)
    assert registration.status_code == 201
    cookie = registration.headers["Set-Cookie"].lower()
    assert "httponly" in cookie and "samesite=strict" in cookie
    oversized = client.post(
        "/api/v1/ingest/events",
        content='{"oversized":"' + ("x" * 270000) + '"}',
        headers={"Content-Type": "application/json"},
    )
    assert oversized.status_code == 413
    app = client.post(
        "/api/v1/applications", json={"name": "Billing sandbox", "framework": "FastAPI"}
    )
    assert app.status_code == 201
    app_id = app.json()["id"]
    key = app.json()["credential"]
    assert "credential" not in client.get("/api/v1/applications").json()[0]
    headers = {"Authorization": "Bearer " + key}
    current = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    start = current - timedelta(hours=2)
    batch = []
    for i in range(12):
        for j in range(3 + i % 4):
            batch.append(
                {
                    "event_id": f"history-{i}-{j}",
                    "event_type": "http",
                    "route": "/api/v1/orders/ticket-secret?token=sensitive",
                    "timestamp": (
                        start + timedelta(minutes=i * 5, seconds=j)
                    ).isoformat(),
                }
            )
    assert client.post(
        "/api/v1/ingest/events", json={"events": batch}, headers=headers
    ).json()["accepted"] == len(batch)
    assert client.post(
        "/api/v1/ingest/events", json={"events": batch}, headers=headers
    ).json()["duplicates"] == len(batch)
    observed = client.get("/api/v1/events").json()["items"]
    assert all(e["route"] == "/api/v1/orders/{id}" for e in observed)
    event_id = observed[0]["id"]
    nearby = client.get(f"/api/v1/events/{event_id}/timeline").json()["items"]
    assert event_id in {e["id"] for e in nearby}
    assert all(e["app_id"] == app_id and "external_id" not in e for e in nearby)
    interval = {
        "start": start.isoformat(),
        "end": start.isoformat(),
        "event_type": "http",
    }
    assert len(client.get("/api/v1/events", params=interval).json()["items"]) == 1
    assert (
        len(client.get("/api/v1/exports/events.csv", params=interval).text.splitlines())
        == 2
    )
    assert (
        client.get(
            "/api/v1/events",
            params={"start": current.isoformat(), "end": start.isoformat()},
        ).status_code
        == 422
    )
    version = client.get("/api/v1/operations/preferences").json()
    assert (
        client.put(
            "/api/v1/operations/preferences",
            json={**version, "quiet_start_utc": 22, "quiet_end_utc": 7},
        ).status_code
        == 200
    )
    rejected = {**batch[0], "authorization": "sensitive"}
    response = client.post("/api/v1/ingest/events", json=rejected, headers=headers)
    assert response.status_code == 422 and "sensitive" not in response.text
    ds = client.post(
        f"/api/v1/applications/{app_id}/datasets", json={"name": "Baseline windows"}
    )
    assert ds.status_code == 201
    train = client.post(
        "/api/v1/training",
        json={"dataset": ds.json()["id"], "algorithm": "statistical"},
    )
    assert train.status_code == 202
    for _ in range(100):
        jobs = client.get("/api/v1/records/jobs").json()
        if jobs[0]["status"] not in ("queued", "running"):
            break
        time.sleep(0.05)
    assert jobs[0]["status"] == "completed", jobs
    model = jobs[0]["data"]["model"]
    assert client.post(f"/api/v1/models/{model}/activate").status_code == 409
    assert client.post(f"/api/v1/models/{model}/approve").json()["state"] == "approved"
    assert client.post(f"/api/v1/models/{model}/activate").status_code == 200
    found = client.get("/api/v1/search", params={"q": "Billing"})
    assert any(r["id"] == app_id for r in found.json())
    assert client.get("/api/v1/search", params={"q": "%%"}).json() == []
    view = client.put(
        "/api/v1/event-views",
        json={
            "name": "Failures",
            "filters": {
                "app_id": app_id,
                "method": "POST",
                "auth_result": "failure",
                "days": 7,
            },
        },
    ).json()
    assert client.get("/api/v1/event-views").json()[0]["id"] == view["id"]
    assert client.get("/api/v1/events", params=view["filters"]).json()["items"] == []
    assert (
        client.post(
            "/api/v1/training",
            json={"dataset": ds.json()["id"], "algorithm": "statistical"},
        ).status_code
        == 202
    )
    for _ in range(100):
        next_job = client.get("/api/v1/records/jobs").json()[0]
        if next_job["status"] not in ("queued", "running"):
            break
        time.sleep(0.05)
    assert next_job["status"] == "completed"
    replacement = next_job["data"]["model"]
    assert client.post(f"/api/v1/models/{replacement}/approve").status_code == 200
    assert (
        client.post(f"/api/v1/models/{replacement}/activate").json()["previous"]
        == model
    )
    assert (
        client.post(f"/api/v1/models/{model}/activate").json()["previous"]
        == replacement
    )
    assert any(
        row["name"] == "Model rollback"
        for row in client.get("/api/v1/records/audit").json()
    )

    failures = [
        {
            "event_id": f"auth-{i}",
            "event_type": "authentication",
            "auth_result": "failure",
            "status": 401,
            "route": "/auth/login",
            "timestamp": (current + timedelta(seconds=i)).isoformat(),
        }
        for i in range(10)
    ]
    assert (
        client.post(
            "/api/v1/ingest/events", json={"events": failures}, headers=headers
        ).json()["accepted"]
        == 10
    )
    triggered = client.get("/api/v1/events", params=view["filters"]).json()["items"]
    assert (
        not triggered
    )  # The generated failures use the InputEvent default GET method.
    model_view = client.get(f"/api/v1/records/models/{model}").json()
    assert "signature" not in model_view["data"]
    compact = client.get("/api/v1/records/models", params={"compact": True}).json()
    summary = next(row["data"] for row in compact if row["id"] == model)
    assert "training_seconds" in summary["evaluation"]
    assert "monitoring" not in summary and "signature" not in summary
    alerts = client.get("/api/v1/records/alerts").json()
    ids = [alert["id"] for alert in alerts if alert["data"]["method"] == "rule"]
    assert (
        client.post(
            "/api/v1/alerts/acknowledge", json={"ids": [ids[0], "unknown"]}
        ).status_code
        == 404
    )
    assert (
        client.post("/api/v1/alerts/acknowledge", json={"ids": ids}).json()[
            "acknowledged"
        ]
        == 1
    )
    analyst = client.get("/api/v1/analysts").json()[0]["id"]
    assert (
        client.patch(
            "/api/v1/alerts/" + ids[0],
            json={"assignee": "unknown", "status": "acknowledged"},
        ).status_code
        == 422
    )
    assert len(ids) == 1
    assert any(alert["data"]["method"] == "model" for alert in alerts)
    alert = ids[0]
    assert (
        client.patch(
            f"/api/v1/alerts/{alert}",
            json={
                "status": "acknowledged",
                "feedback": "needs investigation",
                "assignee": analyst,
            },
        ).status_code
        == 200
    )
    incident = client.post(
        "/api/v1/incidents", json={"name": "Review case", "alerts": [alert]}
    ).json()
    assert (
        client.patch(
            "/api/v1/incidents/" + incident["id"],
            json={"status": "resolved", "note": "Reviewed test-window activity."},
        ).status_code
        == 200
    )
    assert client.get(
        "/api/v1/incidents/" + incident["id"] + "/pdf"
    ).content.startswith(b"%PDF")
    report = client.post(
        "/api/v1/reports", json={"name": "Investigation overview"}
    ).json()
    assert client.get("/api/v1/reports/" + report["id"] + "/pdf").content.startswith(
        b"%PDF"
    )
    assert (
        str(len(batch) + 10)
        in client.get("/api/v1/reports/" + report["id"] + "/csv").text
    )
    assert (
        client.post(f"/api/v1/applications/{app_id}/credentials/rotate").status_code
        == 200
    )
    assert (
        client.post("/api/v1/ingest/events", json=batch[0], headers=headers).status_code
        == 401
    )
    older = {
        **batch[0],
        "event_id": "expired-test-fixture",
        "timestamp": (start - timedelta(days=2)).isoformat(),
    }
    payload = {
        "name": "Retained sample",
        "format": "json",
        "content": json.dumps([older, older]),
    }
    response = client.post(f"/api/v1/applications/{app_id}/events/import", json=payload)
    assert response.status_code == 201
    assert response.json() == {"accepted": 1, "duplicates": 1}
    assert client.post(
        f"/api/v1/applications/{app_id}/events/import", json=payload
    ).json() == {"accepted": 0, "duplicates": 2}
    contradictory = {**older, "status": 503}
    assert (
        client.post(
            f"/api/v1/applications/{app_id}/events/import",
            json={**payload, "content": json.dumps([older, contradictory])},
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"/api/v1/applications/{app_id}/datasets/import",
            json={**payload, "content": '[{"event_id":"a","event_id":"b"}]'},
        ).status_code
        == 422
    )
    revision = client.post(
        f"/api/v1/applications/{app_id}/datasets",
        json={"name": "ignored for a revision", "parent_version": ds.json()["id"]},
    )
    assert revision.status_code == 201
    assert (
        revision.json()["data"]["version"] == 2
        and revision.json()["name"] == ds.json()["name"]
    )
    revision_id = revision.json()["id"]
    assert (
        client.post(f"/api/v1/datasets/{revision_id}/archive").json()["status"]
        == "archived"
    )
    assert (
        client.post(
            "/api/v1/training",
            json={"dataset": revision_id, "algorithm": "statistical"},
        ).status_code
        == 409
    )
    assert (
        client.post(f"/api/v1/datasets/{revision_id}/restore").json()["status"]
        == "ready"
    )

    archive = [
        {
            **event,
            "event_id": "archive-" + event["event_id"],
            "timestamp": (
                datetime.fromisoformat(event["timestamp"]) - timedelta(days=2)
            ).isoformat(),
        }
        for event in failures
    ]
    assert (
        client.post(
            f"/api/v1/applications/{app_id}/events/import",
            json={
                **payload,
                "content": json.dumps(archive),
            },
        ).json()["accepted"]
        == 10
    )
    old_date = archive[0]["timestamp"][:10]
    old_alert = next(
        a
        for a in client.get("/api/v1/records/alerts").json()
        if a["data"]["method"] == "rule"
        and a["data"]["first_observed"].startswith(old_date)
    )
    evidence = client.post(
        f"/api/v1/incidents/{incident['id']}/evidence",
        json={"alerts": [old_alert["id"]], "preserve": True},
    )
    assert evidence.status_code == 200
    snapshots = evidence.json()["data"]["preserved_events"]
    assert snapshots and all(
        "source" not in e and "external_id" not in e for e in snapshots
    )
    assert (
        client.put(
            "/api/v1/operations/retention", json={"days": 1, "scheduled": True}
        ).status_code
        == 200
    )
    assert client.patch(
        "/api/v1/operations/preferences",
        json={
            "minimum_severity": "critical",
            "quiet_start_utc": 20,
            "quiet_end_utc": 6,
        },
    ).json()["scheduled_retention"]
    assert (
        client.get("/api/v1/operations/retention?days=1").json()["expired_events"] == 11
    )
    from sentinel.operations import cleanup

    cleanup()
    response = client.get(
        "/api/v1/events", params={"days": 7, "end": older["timestamp"]}
    )
    assert response.json()["items"] == []
    assert client.get("/api/v1/events/" + snapshots[0]["id"]).status_code == 404
    assert (
        client.get(f"/api/v1/records/incidents/{incident['id']}").json()["data"][
            "preserved_events"
        ]
        == snapshots
    )
    assert (
        client.get("/api/v1/operations/retention?days=1").json()[
            "last_scheduled_removed"
        ]
        == 11
    )
    assert any(
        x["name"] == "Scheduled retention cleanup"
        for x in client.get("/api/v1/records/audit").json()
    )
    old_session = client.cookies.get("sentinel_session")
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": owner["email"], "password": owner["password"]},
        ).status_code
        == 200
    )
    assert client.post("/api/v1/sessions/revoke-others").json()["revoked"] == 1
    assert (
        client.get(
            "/api/v1/me", headers={"Cookie": "sentinel_session=" + old_session}
        ).status_code
        == 401
    )
    assert client.post("/api/v1/auth/logout").status_code == 200
    owner.update(email="second@example.test", workspace="Other workspace")
    assert client.post("/api/v1/auth/register", json=owner).status_code == 201
    assert client.get("/api/v1/applications").json() == []
    assert client.get("/api/v1/search", params={"q": "Billing"}).json() == []
    assert client.get("/api/v1/event-views").json() == []
    assert client.get(f"/api/v1/events/{event_id}/timeline").status_code == 404
    assert client.delete("/api/v1/event-views/" + view["id"]).status_code == 404
    assert client.get(f"/api/v1/records/models/{model}").status_code == 404
    assert client.post(f"/api/v1/models/{model}/approve").status_code == 404

    assert client.get("/api/v1/incidents/" + incident["id"] + "/pdf").status_code == 404
    assert (
        client.post(
            f"/api/v1/incidents/{incident['id']}/evidence", json={"preserve": True}
        ).status_code
        == 404
    )
    assert (
        client.post("/api/v1/alerts/acknowledge", json={"ids": ids}).status_code == 404
    )
    assert client.get("/api/v1/reports/" + report["id"] + "/csv").status_code == 404
    assert client.post("/api/v1/models/" + model + "/activate").status_code == 404
    assert (
        client.post(
            "/api/v1/auth/logout", headers={"Origin": "http://cross-site.invalid"}
        ).status_code
        == 403
    )


def test_artifact_signature_is_verified_before_deserialization(
    environment, monkeypatch
):
    from sentinel import artifacts

    model = "ab" * 16
    private = artifacts.location(model)
    private.parent.mkdir(parents=True, exist_ok=True)
    private.write_bytes(b"untrusted payload")

    def fail(_):
        pytest.fail("Untrusted artifact was deserialized")

    monkeypatch.setattr(artifacts.joblib, "load", fail)
    with pytest.raises(ValueError, match="integrity"):
        artifacts.load(model, "00" * 32)


def test_rule_conditions_preserve_legacy_and_support_bounded_compounds(environment):
    from sentinel.monitoring import measure_conditions

    window = {"failed_auth_count": 9, "request_count": 23}
    base = {"feature": "failed_auth_count", "threshold": 8}
    assert measure_conditions(base, window)[0]
    compound = {
        **base,
        "conditions": [
            {"feature": "request_count", "threshold": 12, "comparison": "lte"}
        ],
    }
    matched, evidence = measure_conditions(compound, window)
    assert not matched and [e["matched"] for e in evidence] == [True, False]
    assert measure_conditions({**compound, "match": "any"}, window)[0]


def test_network_threshold_obeys_validation_budget_and_score_ties(environment):
    import numpy as np
    from sentinel.network import validation_threshold

    scores = np.array([0.95, 0.8, 0.8, 0.72, 0.6, 0.5])
    truth = np.array([True, True, False, True, False, False])
    threshold = validation_threshold(scores, truth, 0.20)
    assert threshold == 0.95
    assert (scores >= threshold).tolist() == [True, False, False, False, False, False]
    assert validation_threshold(scores, truth, 0.35) == 0.72


def test_overview_counts_activity_by_hour_route_and_application(environment):
    client = environment
    registration = {
        "name": "Owner",
        "email": "activity@example.test",
        "password": "a long owner password",
        "workspace": "Activity",
    }
    assert client.post("/api/v1/auth/register", json=registration).status_code == 201
    app = client.post(
        "/api/v1/applications", json={"name": "Shop", "framework": "Express"}
    ).json()
    hour = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    batch = [
        {
            "event_id": f"activity-{i}",
            "event_type": "http",
            "route": route,
            "status": status,
            "duration_ms": 40,
            "timestamp": (hour - timedelta(hours=back, minutes=-i)).isoformat(),
        }
        for i, (route, status, back) in enumerate(
            [
                ("/orders", 200, 3),
                ("/orders", 500, 3),
                ("/orders", 404, 2),
                ("/search", 200, 2),
            ]
        )
    ]
    response = client.post(
        "/api/v1/ingest/events",
        json={"events": batch},
        headers={"Authorization": "Bearer " + app["credential"]},
    )
    assert response.json()["accepted"] == 4

    overview = client.get("/api/v1/overview?days=7").json()
    assert [(row["count"], row["failed"]) for row in overview["hours"]] == [
        (2, 1),
        (2, 1),
    ]
    assert overview["hours"][0]["time"] == (hour - timedelta(hours=3)).strftime(
        "%Y-%m-%dT%H"
    )
    assert [
        (row["route"], row["count"], row["failed"]) for row in overview["routes"]
    ] == [("/orders", 3, 2), ("/search", 1, 0)]
    assert {row["app_id"] for row in overview["app_volume"]} == {app["id"]}
    assert sum(row["count"] for row in overview["app_volume"]) == 4
    # Half of the first window failed, so the default error-ratio rule raised it.
    assert [(row["name"], row["severity"]) for row in overview["flagged"]] == [
        ("Elevated server error ratio", "medium")
    ]
    assert overview["flagged"][0]["observed"][:13] == overview["hours"][0]["time"]
    assert client.get("/api/v1/overview?days=90").json()["hours"] == []

    # The histogram answers the same filters as the event search.
    chart = client.get("/api/v1/events/histogram?days=7").json()
    assert chart["unit"] == "hour"
    assert [(row["count"], row["failed"]) for row in chart["items"]] == [(2, 1), (2, 1)]
    orders = client.get(
        "/api/v1/events/histogram", params={"q": "/orders", "status": 404}
    ).json()
    assert [(row["count"], row["failed"]) for row in orders["items"]] == [(1, 1)]
    month = client.get("/api/v1/events/histogram?days=30").json()
    assert month["unit"] == "day"
    assert sum(row["count"] for row in month["items"]) == 4
