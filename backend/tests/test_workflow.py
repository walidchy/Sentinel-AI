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
    owner = {
        "name": "Owner",
        "email": "owner@example.test",
        "password": "a long owner password",
        "workspace": "Testing",
    }
    assert client.post("/api/v1/auth/register", json=owner).status_code == 201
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
    assert client.post(f"/api/v1/models/{model}/activate").status_code == 200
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
    assert client.post("/api/v1/retention?days=1").status_code == 200
    version = client.get("/api/v1/operations/preferences").json()
    assert (
        client.put(
            "/api/v1/operations/preferences",
            json={**version, "scheduled_retention": True},
        ).status_code
        == 200
    )
    from sentinel.operations import cleanup

    cleanup()
    response = client.get(
        "/api/v1/events", params={"days": 7, "end": older["timestamp"]}
    )
    assert response.json()["items"] == []
    assert any(
        x["name"] == "Scheduled retention cleanup"
        for x in client.get("/api/v1/records/audit").json()
    )
    assert client.post("/api/v1/auth/logout").status_code == 200
    owner.update(email="second@example.test", workspace="Other workspace")
    assert client.post("/api/v1/auth/register", json=owner).status_code == 201
    assert client.get("/api/v1/applications").json() == []
    assert client.get("/api/v1/incidents/" + incident["id"] + "/pdf").status_code == 404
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
