"""Apply reviewed Alembic migrations to the configured Sentinel databases."""

import argparse
import os
import subprocess
import sys
from contextlib import ExitStack

from dotenv import dotenv_values
from sqlalchemy import create_engine, inspect
from sqlalchemy.engine import make_url

from local_postgres import ROOT, start, stop


def initialize(seed_demo, network=False, compare=False):
    values = {k: v for k, v in dotenv_values(ROOT / ".env").items() if v is not None}
    env = {**os.environ, **values}
    primary = make_url(env["DATABASE_URL"])
    if primary.get_backend_name() != "postgresql":
        raise RuntimeError(
            "Use a dedicated PostgreSQL database for the primary workspace."
        )
    if len(env.get("SECRET_KEY", "")) < 32 or env["SECRET_KEY"].startswith(
        "replace-with"
    ):
        raise RuntimeError("Configure a private random SECRET_KEY.")
    os.chdir(ROOT / "backend")
    targets = [("workspace", env["DATABASE_URL"])]
    if env.get("DEMO_DATABASE_URL"):
        demo = make_url(env["DEMO_DATABASE_URL"])
        if (demo.host, demo.port, demo.database) == (
            primary.host,
            primary.port,
            primary.database,
        ):
            raise RuntimeError("The demo requires a separate database.")
        if "demo" not in (demo.database or "").lower():
            raise RuntimeError(
                "Include 'demo' in the dedicated demonstration database name."
            )
        targets.append(("demo", env["DEMO_DATABASE_URL"]))
    elif seed_demo:
        raise RuntimeError("Configure a separate DEMO_DATABASE_URL before seeding.")
    with ExitStack() as cleanup:
        if start():
            cleanup.callback(stop)
        for label, target in targets:
            engine = create_engine(target)
            try:
                tables = set(inspect(engine).get_table_names())
            finally:
                engine.dispose()
            if tables and not {
                "alembic_version",
                "workspaces",
                "security_events",
            }.issubset(tables):
                raise RuntimeError(
                    f"The configured {label} database already contains unrelated or unmanaged tables."
                )
            print(f"Applying {label} migrations.", flush=True)
            proc = subprocess.run(
                [sys.executable, "-m", "alembic", "upgrade", "head"],
                env={**env, "DATABASE_URL": target, "DEMO_DATABASE_URL": ""},
                stderr=subprocess.DEVNULL,
            )
            if proc.returncode:
                raise RuntimeError(
                    f"The {label} migration failed. Review privileges and migration compatibility."
                )
        if seed_demo:
            subprocess.run([sys.executable, "-m", "sentinel.demo"], env=env, check=True)
            subprocess.run(
                [sys.executable, "-m", "sentinel.experiment"], env=env, check=True
            )
        if compare:
            subprocess.run(
                [sys.executable, "-m", "sentinel.experiment", "--compare"],
                env=env,
                check=True,
            )
        if network:
            subprocess.run(
                [
                    sys.executable,
                    "-m",
                    "sentinel.network",
                    str(ROOT / ".runtime" / "unsw"),
                ],
                env=env,
                check=True,
            )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seed-demo", action="store_true")
    parser.add_argument("--network", action="store_true")
    parser.add_argument("--compare-application-models", action="store_true")
    try:
        args = parser.parse_args()
        initialize(args.seed_demo, args.network, args.compare_application_models)
    except RuntimeError as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
    except Exception as exc:
        print(
            f"Database initialization failed ({type(exc).__name__}). Verify the configured databases.",
            file=sys.stderr,
        )
        sys.exit(1)
