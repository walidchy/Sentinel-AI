# Sentinel AI

Local application monitoring, explainable detection, and ML experiments. The read-only demonstration workspace shows synthetic application telemetry and public network benchmark evaluations. The main workspace accepts scoped integrations and isolates user-owned data.

## Windows setup

Install Python 3.13, Node.js 22 or newer, and PostgreSQL 16 or newer. In PowerShell at the repository root:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup.ps1 -LocalPostgres -SeedDemo -NetworkBenchmark
```

The setup helper creates a project-local PostgreSQL cluster on port 55432 when requested with an empty configuration. It applies migrations and seeds the demo with actual trained models. It leaves an existing configuration in place and checks its target databases. The PowerShell policy override applies to that setup invocation.

Double-click [Start-SentinelAI.bat](Start-SentinelAI.bat) to start the application. Use **Explore demo** to review sample activity and models. Use **Create workspace** to issue your own application integration credentials. Press Ctrl+C in the launcher window to stop the processes it started.

The launcher uses loopback ports 8000 and 5173 by default. Set different ports in the private `.env` if they are occupied. The demo and application workspace use separate database identities.

## Development checks

```powershell
Push-Location backend
..\.venv\Scripts\python.exe -m pytest
Pop-Location
Push-Location frontend
npm.cmd run build
npm.cmd run e2e
Pop-Location
```

[ML and data](docs/ML.md) · [Application integrations](docs/INTEGRATION.md) · [Security](SECURITY.md) · [Final report](docs/FINAL_REPORT.md)
