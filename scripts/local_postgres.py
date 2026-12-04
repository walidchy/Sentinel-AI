"""Create or operate the optional PostgreSQL cluster owned by this checkout."""

from __future__ import annotations

import argparse
import os
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RUNTIME = ROOT / ".runtime"
DATA = RUNTIME / "postgres"
MARKER = RUNTIME / "managed-postgres"
PORT = 55432


def run(name: str, args: list[str], **options):
    binary = shutil.which(name)
    if not binary:
        raise RuntimeError(
            f"Add the PostgreSQL bin directory to PATH ({name} is required)."
        )
    proc = subprocess.run(
        [binary, *args],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        timeout=90,
        **options,
    )
    if proc.returncode:
        raise RuntimeError(
            f"{name} failed (exit {proc.returncode}). Check PostgreSQL permissions and port availability."
        )
    return proc


def port_available():
    with socket.socket() as probe:
        try:
            probe.bind(("127.0.0.1", PORT))
        except OSError as exc:
            raise RuntimeError(f"Local PostgreSQL port {PORT} is occupied.") from exc


def running():
    return (
        subprocess.run(
            ["pg_ctl", "-D", str(DATA), "status"], capture_output=True, timeout=5
        ).returncode
        == 0
    )


def start():
    if not MARKER.is_file():
        return False
    if running():
        return False
    port_available()
    run(
        "pg_ctl",
        [
            "-D",
            str(DATA),
            "-l",
            str(RUNTIME / "postgres.log"),
            "-w",
            "-t",
            "25",
            "start",
        ],
    )
    return True


def stop():
    if MARKER.is_file() and running():
        run("pg_ctl", ["-D", str(DATA), "-w", "-t", "25", "-m", "fast", "stop"])


def provision():
    env_file = ROOT / ".env"
    if env_file.exists() or DATA.exists():
        raise RuntimeError(
            "Setup needs a fresh .env and private cluster directory. Existing configuration was preserved."
        )
    for command in ["pg_ctl", "psql", "initdb", "createdb"]:
        if not shutil.which(command):
            raise RuntimeError(f"Add PostgreSQL tools to PATH. Missing {command}.")
    port_available()
    RUNTIME.mkdir(exist_ok=True)
    admin_secret = secrets.token_urlsafe(36)
    login = {
        name: secrets.token_urlsafe(36) for name in ["sentinel_app", "sentinel_demo"]
    }
    with tempfile.NamedTemporaryFile(dir=RUNTIME, delete=False) as tmp:
        tmp.write(admin_secret.encode("ascii") + b"\n")
        password_file = Path(tmp.name)
    try:
        run(
            "initdb",
            [
                "-D",
                str(DATA),
                "-U",
                "sentinel_setup",
                "--auth=scram-sha-256",
                "--encoding=UTF8",
                "--locale=C",
                f"--pwfile={password_file}",
            ],
        )
    finally:
        password_file.unlink(missing_ok=True)
    with (DATA / "postgresql.conf").open("a", encoding="ascii") as config:
        config.write(
            f"\nlisten_addresses = '127.0.0.1'\nport = {PORT}\nmax_connections = 30\nshared_buffers = '64MB'\n"
        )
    MARKER.write_text("Sentinel AI private cluster\n", encoding="ascii")
    (RUNTIME / "postgres-admin.secret").write_text(admin_secret, encoding="ascii")
    start()
    try:
        env = {**os.environ, "PGPASSWORD": admin_secret, "PGCONNECT_TIMEOUT": "5"}
        conn = ["-h", "127.0.0.1", "-p", str(PORT), "-U", "sentinel_setup", "-w"]
        for name, password in login.items():
            sql = f"CREATE ROLE {name} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '{password}';"
            run(
                "psql",
                [*conn, "-X", "-d", "postgres", "-v", "ON_ERROR_STOP=1"],
                input=sql.encode(),
                env=env,
            )
            run("createdb", [*conn, "-O", name, name], env=env)
            grants = f"REVOKE CONNECT ON DATABASE {name} FROM PUBLIC; GRANT CONNECT ON DATABASE {name} TO {name};"
            run(
                "psql",
                [*conn, "-X", "-d", "postgres", "-v", "ON_ERROR_STOP=1"],
                input=grants.encode(),
                env=env,
            )
        with env_file.open("x", encoding="utf-8") as config:
            for field, name in [
                ("DATABASE_URL", "sentinel_app"),
                ("DEMO_DATABASE_URL", "sentinel_demo"),
            ]:
                config.write(
                    f"{field}=postgresql+psycopg://{name}:{login[name]}@127.0.0.1:{PORT}/{name}\n"
                )
            config.write(f"SECRET_KEY={secrets.token_urlsafe(48)}\n")
    finally:
        stop()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["provision", "start", "stop"])
    try:
        {"provision": provision, "start": start, "stop": stop}[
            parser.parse_args().action
        ]()
    except (OSError, RuntimeError, subprocess.SubprocessError) as error:
        print(f"PostgreSQL setup: {error}", file=sys.stderr)
        sys.exit(1)
