param([switch]$LocalPostgres, [switch]$SeedDemo, [switch]$NetworkBenchmark)
$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Push-Location -LiteralPath $projectRoot
try {
    $pythonPath = Join-Path $projectRoot '.venv\Scripts\python.exe'
    if (-not (Test-Path -LiteralPath $pythonPath)) {
        & py -3 -m venv .venv
        if ($LASTEXITCODE -ne 0) { throw 'Could not create the Python virtual environment.' }
    }
    & $pythonPath -m pip install -r backend/requirements.txt
    if ($LASTEXITCODE -ne 0) { throw 'Python dependency installation failed.' }
    Push-Location -LiteralPath frontend
    try {
        if (Test-Path -LiteralPath 'package-lock.json') { & npm.cmd ci } else { & npm.cmd install }
        if ($LASTEXITCODE -ne 0) { throw 'Frontend dependency installation failed.' }
    } finally { Pop-Location }
    if ($LocalPostgres -and -not (Test-Path -LiteralPath '.env')) {
        & $pythonPath scripts/local_postgres.py provision
        if ($LASTEXITCODE -ne 0) { throw 'Private PostgreSQL setup failed.' }
    }
    if (-not (Test-Path -LiteralPath '.env')) {
        throw 'Configure .env from .env.example, or rerun with -LocalPostgres for an isolated private cluster.'
    }
    $options = @()
    if ($SeedDemo) { $options += '--seed-demo' }
    if ($NetworkBenchmark) {
        & $pythonPath scripts/fetch_unsw.py
        if ($LASTEXITCODE -ne 0) { throw 'UNSW dataset acquisition failed.' }
        $options += '--network'
    }
    & $pythonPath scripts/initialize.py @options
    if ($LASTEXITCODE -ne 0) { throw 'Database initialization failed.' }
    Write-Output 'Setup finished. Double-click Start-SentinelAI.bat to open the product.'
} finally { Pop-Location }
