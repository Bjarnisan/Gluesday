﻿# Gluesday - start everything and open the app window.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File start.ps1            (or double-click start.bat)
#   start.ps1 -Rebuild        rebuild the frontend (app\dist) even if it exists
#   start.ps1 -NoBrowser      only start the backend
#   start.ps1 -Restart        restart a backend that is already running
#   start.ps1 -Stop           stop the backend and start nothing
#
# 1. builds app\dist with the portable Node in tools\node if it is missing or older than the code
# 2. checks the AI models (backend\download_models.py --check) and offers to download missing ones
# 3. starts the backend (FastAPI/uvicorn, 127.0.0.1:8765) in the background, logs in backend\logs
#    (server.log, console.*.log, crash.log, and app.log from the app; -Restart and -Stop first remove
#    backend.running, the marker a crashed backend leaves behind, so a deliberate stop is not reported as a crash)
# 4. waits for /api/health and opens Edge in app mode: msedge --app=http://127.0.0.1:8765/
param([switch]$Rebuild, [switch]$NoBrowser, [switch]$Restart, [switch]$Stop)
$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$backend = Join-Path $root "backend"
$py = Join-Path $backend ".venv\Scripts\python.exe"
$port = if ($env:CCC_PORT) { $env:CCC_PORT } else { "8765" }
$url = "http://127.0.0.1:$port/"

function Write-Step([string]$msg) { Write-Host "==> $msg" -ForegroundColor Cyan }

function Test-Health {
    try {
        $r = Invoke-WebRequest -UseBasicParsing -Uri "$($url)api/health" -TimeoutSec 3
        return $r.StatusCode -eq 200
    } catch { return $false }
}

function Get-Backend {
    # this folder's backend: the venv's python.exe and the interpreter it starts, both running backend\server.py
    Get-CimInstance Win32_Process -Filter "Name='python.exe'" |
        Where-Object { $_.CommandLine -and $_.CommandLine -like "*backend\server.py*" -and $_.CommandLine -like "*$root*" }
}

$logs = if ($env:CCC_LOG_DIR) { $env:CCC_LOG_DIR } else { Join-Path $backend "logs" }

# --- stop only -------------------------------------------------------------------------------------
if ($Stop) {
    $running = Get-Backend
    if (-not $running) {
        Write-Host "The backend is not running."
        exit 0
    }
    Write-Step "Stopping the backend ..."
    # A deliberate stop is not a crash: remove the unclean-shutdown marker first, as -Restart does below.
    Remove-Item -LiteralPath (Join-Path $logs "backend.running") -Force -ErrorAction SilentlyContinue
    $running | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Write-Host "Stopped (pid $($running.ProcessId -join ', '))."
    exit 0
}

# --- 1. frontend build ---------------------------------------------------------------------------
$app = Join-Path $root "app"
$dist = Join-Path $app "dist\index.html"
$built = Test-Path $dist
$stale = $false
if ($built) {
    # is anything the build reads newer than the build? (after a git pull it is)
    $since = (Get-Item $dist).LastWriteTime
    $stale = [bool](@(Get-ChildItem (Join-Path $app "src"), (Join-Path $app "public") -Recurse -File -ErrorAction SilentlyContinue) +
        @(Get-ChildItem $app -File | Where-Object { $_.Name -match '\.(html|ts)$|^package' }) |
        Where-Object { $_.LastWriteTime -gt $since } | Select-Object -First 1)
}
if ($Rebuild -or $stale -or -not $built) {
    Write-Step "Building the app (app\dist) ..."
    try {
        $node = Join-Path $root "tools\node"
        if (Test-Path (Join-Path $node "node.exe")) { $env:PATH = "$node;" + $env:PATH }
        if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { throw "npm not found (expected the portable Node in tools\node)" }
        Push-Location $app
        try {
            if (-not (Test-Path "node_modules")) { npm ci --no-audit --no-fund; if ($LASTEXITCODE) { throw "npm ci failed" } }
            npm run build
            if ($LASTEXITCODE) { throw "npm run build failed" }
        } finally { Pop-Location }
    } catch {
        # (an older build still works; only without one, or when a rebuild was asked for, is this the end)
        if ($Rebuild -or -not (Test-Path $dist)) { Write-Host "$_" -ForegroundColor Red; exit 1 }
        Write-Host "$_. Starting the version that was built before." -ForegroundColor Yellow
    }
}
# --- 2. python + models --------------------------------------------------------------------------
if (-not (Test-Path $py)) {
    Write-Host "Python environment missing. Create it once with:" -ForegroundColor Red
    Write-Host "  py -3.12 -m venv backend\.venv"
    Write-Host "  backend\.venv\Scripts\python.exe -m pip install --require-hashes -r backend\requirements.lock.txt"
    exit 1
}

$running = Get-Backend
if ($running -and $Restart) {
    Write-Step "Stopping the running backend ..."
    # A deliberate restart is not a crash: remove the unclean-shutdown marker first, or the next backend would
    # report "the AI helper stopped unexpectedly" (Stop-Process -Force skips the backend's clean shutdown).
    Remove-Item -LiteralPath (Join-Path $logs "backend.running") -Force -ErrorAction SilentlyContinue
    $running | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Seconds 1
    $running = $null
}

if (-not $running) {
    & $py (Join-Path $backend "download_models.py") --check | Out-Host
    if ($LASTEXITCODE -ne 0) {
        Write-Host "Some AI models are missing (the app works without them; AI buttons stay disabled)." -ForegroundColor Yellow
        $answer = ""
        try { $answer = Read-Host "Download them now (about 25 GB, official Hugging Face repos)? [y/N]" } catch { }
        if ($answer -match '^(y|yes|j|ja)$') {
            & $py (Join-Path $backend "download_models.py")
        }
    }

    # --- 3. backend --------------------------------------------------------------------------------
    Write-Step "Starting the backend on $url ..."
    New-Item -ItemType Directory -Force $logs | Out-Null
    # Started through WMI so the server is fully detached: it keeps running after this window closes and does
    # not inherit this script's console/pipe handles (a piped `start.ps1 | ...` would otherwise never finish).
    $server = Join-Path $backend "server.py"
    # CCC_LAUNCHED_BY tells the backend's crash detection that start.ps1 started it (its -Restart removes the
    # marker); a backend started by hand that is replaced right away counts as a restart, not a crash (applog.py)
    $cmdLine = "cmd.exe /d /c `"set CCC_LAUNCHED_BY=start.ps1&& `"$py`" -u `"$server`" 1>>`"$logs\console.out.log`" 2>>`"$logs\console.err.log`"`""
    $startup = New-CimInstance -CimClass (Get-CimClass Win32_ProcessStartup) -Property @{ ShowWindow = [uint16]0 } -ClientOnly
    $res = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
        CommandLine = $cmdLine; CurrentDirectory = $root; ProcessStartupInformation = $startup }
    if ($res.ReturnValue -ne 0) {
        Write-Host "Could not start the backend (Win32_Process.Create returned $($res.ReturnValue))." -ForegroundColor Red
        exit 1
    }
} else {
    Write-Step "Backend already running (pid $($running.ProcessId -join ', '))."
}

# --- 4. wait + open --------------------------------------------------------------------------------
$ok = $false
for ($i = 0; $i -lt 90; $i++) {
    if (Test-Health) { $ok = $true; break }
    Start-Sleep -Seconds 1
}
if (-not $ok) {
    Write-Host "Backend did not answer on $url within 90 s. See $logs\server.log, console.err.log and crash.log." -ForegroundColor Red
    exit 1
}
Write-Step "Backend ready."

if (-not $NoBrowser) {
    $edge = @(
        "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
        "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
    ) | Where-Object { Test-Path $_ } | Select-Object -First 1
    if ($edge) {
        Start-Process -FilePath $edge -ArgumentList "--app=$url"
    } else {
        Start-Process $url
    }
}
Write-Host "Gluesday is running at $url  (to stop it: start.ps1 -Stop; to restart it: start.ps1 -Restart)"
