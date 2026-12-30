# Runs the whole app on this computer, apart from the live one:
#   powershell -ExecutionPolicy Bypass -File scripts\run-local.ps1
# then open http://localhost:3000. Ctrl+C stops it.
#
# backend\.env may point at the live database, so every address is set here
# and wins over that file. The data lives in two Docker containers of its own
# (ports 5544 and 6390). Only CLOUDFLARE_ACCOUNT_ID and
# CLOUDFLARE_API_TOKEN (free, Workers AI) are read from backend\.env. Claude is never called from here.
param([switch]$ApiOnly)
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$python = Join-Path $root "backend\venv\Scripts\python.exe"

function Start-Container($name, $dockerArgs) {
    $state = docker ps -a --filter "name=^$name$" --format "{{.State}}"
    if (-not $state) { docker run -d --name $name @dockerArgs | Out-Null }
    elseif ($state -ne "running") { docker start $name | Out-Null }
    if ($LASTEXITCODE -ne 0) { throw "Docker could not start $name. Is Docker Desktop running?" }
}
Start-Container "ic-local-db" @("-p", "127.0.0.1:5544:5432", "-e", "POSTGRES_USER=admin", "-e", "POSTGRES_PASSWORD=localdevpassword", "-e", "POSTGRES_DB=interviewcoach", "-v", "ic_local_db:/var/lib/postgresql/data", "postgres:16")
Start-Container "ic-local-redis" @("-p", "127.0.0.1:6390:6379", "redis:7-alpine")

$env:DATABASE_URL = "postgresql://admin:localdevpassword@127.0.0.1:5544/interviewcoach"
$env:REDIS_URL = "redis://127.0.0.1:6390/0"
$env:JWT_SECRET_KEY = "local-dev-only-secret-never-use-in-production"
$env:FRONTEND_URL = "http://localhost:3000"
$env:LLM_PROVIDER = "cloudflare"
$env:AI_DAILY_BUDGET_USD = "1"
# A space, not empty: PowerShell drops empty variables, and .env would fill it
# in. main.py reads a blank one as "no error reporting".
$env:SENTRY_DSN = " "

$ready = $false
foreach ($try in 1..30) {
    docker exec ic-local-db pg_isready -q -h 127.0.0.1 -U admin -d interviewcoach
    if ($LASTEXITCODE -eq 0) { $ready = $true; break }
    Start-Sleep -Seconds 1
}
if (-not $ready) { throw "The local database did not start." }

Push-Location (Join-Path $root "backend")
try {
    foreach ($step in @("alembic", "upgrade", "head"), @("scripts.seed_topics"), @("scripts.seed_verified_problems", "all"), @("scripts.question_stock")) {
        & $python -m @step
        if ($LASTEXITCODE -ne 0) { throw "Setup failed at: $step" }
    }
    if ($ApiOnly) { & $python -m uvicorn main:app --port 8000; return }
    $api = Start-Process $python -ArgumentList "-m", "uvicorn", "main:app", "--port", "8000" -NoNewWindow -PassThru
    Set-Location (Join-Path $root "frontend")
    npm run dev
} finally {
    if ($api) { Stop-Process -Id $api.Id -ErrorAction SilentlyContinue }
    Pop-Location
}
