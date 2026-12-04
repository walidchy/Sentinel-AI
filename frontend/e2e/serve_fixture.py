"""Run a disposable API with synthetic demo data for Playwright."""

import os
import secrets
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / "backend"


def run_fixture():
    import uvicorn

    os.chdir(BACKEND)
    sys.path.insert(0, str(BACKEND))
    with TemporaryDirectory(prefix="sentinel-browser-") as tmp:
        urls = [
            f"sqlite:///{Path(tmp, name).as_posix()}"
            for name in ["workspace.db", "demo.db"]
        ]
        os.environ.update(
            DATABASE_URL=urls[0],
            DEMO_DATABASE_URL=urls[1],
            SECRET_KEY=secrets.token_urlsafe(48),
            ML_THREADS="1",
            FRONTEND_ORIGIN="http://127.0.0.1:7892",
            ARTIFACT_DIR=str(Path(tmp, "models")),
        )
        for url in urls:
            subprocess.run(
                [sys.executable, "-m", "alembic", "upgrade", "head"],
                env={**os.environ, "DATABASE_URL": url, "DEMO_DATABASE_URL": ""},
                check=True,
            )
        screenshots = os.getenv("SENTINEL_SCREENSHOTS") == "1"
        subprocess.run(
            [
                sys.executable,
                "-m",
                "sentinel.demo",
                "--events",
                "51000" if screenshots else "3600",
            ],
            check=True,
            stdout=subprocess.DEVNULL,
        )
        if screenshots:
            subprocess.run(
                [sys.executable, "-m", "sentinel.experiment"],
                check=True,
                stdout=subprocess.DEVNULL,
            )
        uvicorn.run("sentinel.main:app", host="127.0.0.1", port=7891, access_log=False)


if __name__ == "__main__":
    run_fixture()
