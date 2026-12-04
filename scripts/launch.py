"""Preflight and supervise the Sentinel AI local API and Vite processes."""

from __future__ import annotations

import argparse
import importlib.util
import os
import shutil
import signal
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
import webbrowser
from contextlib import ExitStack
from pathlib import Path


from local_postgres import ROOT, start, stop

BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"


def available(port):
    with socket.socket() as probe:
        try:
            probe.bind(("127.0.0.1", port))
        except OSError as exc:
            raise RuntimeError(
                f"Loopback port {port} is occupied. Choose a free port in .env."
            ) from exc


def configuration():
    for target in [
        BACKEND / "sentinel",
        BACKEND / "alembic.ini",
        FRONTEND / "package.json",
        ROOT / ".env",
    ]:
        if not target.exists():
            raise RuntimeError(
                f"Missing {target.relative_to(ROOT)}. Run the first-time setup instructions."
            )
    if Path(sys.prefix).resolve() != (ROOT / ".venv").resolve():
        raise RuntimeError(
            "Use the project virtual environment or Start-SentinelAI.bat."
        )
    required = [
        "dotenv",
        "fastapi",
        "sqlalchemy",
        "alembic",
        "pydantic",
        "psutil",
        "uvicorn",
        "psycopg",
        "sklearn",
        "numpy",
        "pandas",
        "scipy",
        "argon2",
        "joblib",
        "reportlab",
    ]
    missing = [package for package in required if not importlib.util.find_spec(package)]
    if missing:
        raise RuntimeError("Missing Python dependencies. Run scripts/setup.ps1.")
    from dotenv import dotenv_values

    config = {
        **os.environ,
        **{
            key: val
            for key, val in dotenv_values(ROOT / ".env").items()
            if val is not None
        },
    }
    if not config.get("DATABASE_URL") or len(config.get("SECRET_KEY", "")) < 32:
        raise RuntimeError(
            "Set DATABASE_URL and a SECRET_KEY of at least 32 characters in .env."
        )
    return config


def database_check(config):
    from alembic.config import Config
    from alembic.migration import MigrationContext
    from alembic.script import ScriptDirectory
    from sqlalchemy import create_engine, text
    from sqlalchemy.engine import make_url
    from sqlalchemy.pool import NullPool

    os.chdir(BACKEND)
    heads = set(
        ScriptDirectory.from_config(Config(str(BACKEND / "alembic.ini"))).get_heads()
    )
    if not heads:
        raise RuntimeError("No migration revisions found.")
    url = make_url(config["DATABASE_URL"])
    if url.get_backend_name() != "postgresql":
        raise RuntimeError("The main workspace requires a PostgreSQL DATABASE_URL.")
    urls = [url]
    if config.get("DEMO_DATABASE_URL"):
        demo = make_url(config["DEMO_DATABASE_URL"])
        if (demo.host, demo.port, demo.database) == (url.host, url.port, url.database):
            raise RuntimeError("Configure a separate demo database.")
        urls.append(demo)
    for target in urls:
        args = (
            {"connect_timeout": 4} if target.get_backend_name() == "postgresql" else {}
        )
        engine = create_engine(target, poolclass=NullPool, connect_args=args)
        try:
            with engine.connect() as conn:
                conn.execute(text("select 1"))
                running_heads = set(
                    MigrationContext.configure(conn).get_current_heads()
                )
            if running_heads != heads:
                raise RuntimeError(
                    "Database revision differs from this checkout. Apply the documented migrations."
                )
        finally:
            engine.dispose()


def frontend_check():
    node = shutil.which("node")
    npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
    if not node or not npm:
        raise RuntimeError("Node.js and npm must be available on PATH.")
    import json

    manifest = json.loads((FRONTEND / "package.json").read_text(encoding="utf-8-sig"))
    required = manifest["dependencies"] | manifest["devDependencies"]
    if any(
        not (FRONTEND / "node_modules" / dep / "package.json").is_file()
        for dep in required
    ):
        raise RuntimeError("Frontend dependencies are missing. Run scripts/setup.ps1.")
    return node


def child_shutdown(child):
    import psutil

    if child.poll() is not None:
        return
    try:
        descendants = psutil.Process(child.pid).children(recursive=True)
    except psutil.NoSuchProcess:
        descendants = []
    child.terminate()
    # Windows virtual-environment shims and Vite can own child interpreters.
    for process in reversed(descendants):
        try:
            process.terminate()
        except psutil.NoSuchProcess:
            pass
    _, alive = psutil.wait_procs(descendants, timeout=4)
    for process in alive:
        try:
            process.kill()
        except psutil.NoSuchProcess:
            pass
    try:
        child.wait(timeout=5)
    except subprocess.TimeoutExpired:
        child.kill()
        child.wait(timeout=5)


def wait_ready(services):
    deadline = time.monotonic() + 35
    pending = dict(services)
    while time.monotonic() < deadline and pending:
        for url, child in list(pending.items()):
            if child.poll() is not None:
                raise RuntimeError("A Sentinel process exited during startup.")
            try:
                with urllib.request.urlopen(url, timeout=1) as reply:
                    if reply.status == 200:
                        del pending[url]
            except (OSError, urllib.error.URLError):
                pass
        if pending:
            time.sleep(0.25)
    if pending:
        raise RuntimeError("A local service failed its startup health check.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Run preflight and exit")
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument(
        "--smoke",
        action="store_true",
        help="Start local services, verify readiness, and shut them down",
    )
    opts = parser.parse_args()
    config = configuration()
    node = frontend_check()
    api_port = int(config.get("BACKEND_PORT", "8000"))
    ui_port = int(config.get("FRONTEND_PORT", "5173"))
    if api_port == ui_port or any(p < 1 or p > 65535 for p in (api_port, ui_port)):
        raise RuntimeError("Choose two distinct ports in the range 1–65535.")
    available(api_port)
    available(ui_port)
    with ExitStack() as cleanup:
        if start():
            cleanup.callback(stop)
        database_check(config)
        print("Sentinel AI preflight passed.", flush=True)
        if opts.check:
            return
        ui_url = f"http://127.0.0.1:{ui_port}"
        api_url = f"http://127.0.0.1:{api_port}"
        config.update(VITE_API_TARGET=api_url, BACKEND_PORT=str(api_port))
        # Keep database credentials and backend configuration out of the Vite process.
        ui_env = {
            **os.environ,
            "VITE_API_TARGET": api_url,
            "BACKEND_PORT": str(api_port),
        }
        flags = subprocess.CREATE_NEW_PROCESS_GROUP if os.name == "nt" else 0
        services = {}
        for command, cwd, env, url in [
            (
                [
                    sys.executable,
                    "-m",
                    "uvicorn",
                    "sentinel.main:app",
                    "--host",
                    "127.0.0.1",
                    "--port",
                    str(api_port),
                    "--no-access-log",
                ],
                BACKEND,
                config,
                api_url + "/api/v1/health",
            ),
            (
                [
                    node,
                    str(FRONTEND / "node_modules/vite/bin/vite.js"),
                    "--host",
                    "127.0.0.1",
                    "--port",
                    str(ui_port),
                    "--strictPort",
                ],
                FRONTEND,
                ui_env,
                ui_url,
            ),
        ]:
            child = subprocess.Popen(command, cwd=cwd, env=env, creationflags=flags)
            cleanup.callback(child_shutdown, child)
            services[url] = child
        wait_ready(services)
        print(
            f"Sentinel AI is ready at {ui_url}. Press Ctrl+C here to stop.", flush=True
        )
        if opts.smoke:
            return
        if not opts.no_browser:
            webbrowser.open(ui_url)
        while all(proc.poll() is None for proc in services.values()):
            time.sleep(0.5)
        raise RuntimeError("A local process stopped unexpectedly.")


if __name__ == "__main__":
    if os.name == "nt":
        signal.signal(signal.SIGBREAK, signal.default_int_handler)
    try:
        main()
    except KeyboardInterrupt:
        print("Sentinel AI stopped.")
    except RuntimeError as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
    except Exception as exc:
        print(
            f"Preflight failed ({type(exc).__name__}). Check database connectivity, configuration and dependencies.",
            file=sys.stderr,
        )
        sys.exit(1)
