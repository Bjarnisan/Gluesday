# Christmas Card Creator - start everything and open the app window.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File start.ps1            (or double-click start.bat)
#   start.ps1 -Rebuild        rebuild the frontend (app\dist) even if it exists
#   start.ps1 -NoBrowser      only start the backend
#   start.ps1 -Restart        restart a backend that is already running
#
# 1. builds app\dist with the portable Node in tools\node if it is missing
# 2. checks the AI models (backend\download_models.py --check) and offers to download missing ones
# 3. starts the backend (FastAPI/uvicorn, 127.0.0.1:8765) in the background, logs in backend\logs
# 4. waits for /api/health and opens Edge in app mode: msedge --app=http://127.0.0.1:8765/
param([switch]$Rebuild, [switch]$NoBrowser, [switch]$Restart)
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

# --- 1. frontend build ---------------------------------------------------------------------------
$dist = Join-Path $root "app\dist\index.html"
if ($Rebuild -or -not (Test-Path $dist)) {
    Write-Step "Building the app (app\dist) ..."
    $node = Join-Path $root "tools\node"
    if (Test-Path (Join-Path $node "node.exe")) { $env:PATH = "$node;" + $env:PATH }
    if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
        Write-Host "npm not found (expected the portable Node in tools\node)." -ForegroundColor Red
        exit 1
    }
    Push-Location (Join-Path $root "app")
    try {
        if (-not (Test-Path "node_modules")) { npm install --no-audit --no-fund; if ($LASTEXITCODE) { throw "npm install failed" } }
        npm run build
        if ($LASTEXITCODE) { throw "npm run build failed" }
    } finally { Pop-Location }
}

# --- 2. python + models --------------------------------------------------------------------------
if (-not (Test-Path $py)) {
    Write-Host "Python environment missing. Create it once with:" -ForegroundColor Red
    Write-Host "  py -3.12 -m venv backend\.venv"
    Write-Host "  backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt"
    exit 1
}

$running = Get-CimInstance Win32_Process -Filter "Name='python.exe'" |
    Where-Object { $_.CommandLine -and $_.CommandLine -like "*backend\server.py*" -and $_.CommandLine -like "*$root*" }
if ($running -and $Restart) {
    Write-Step "Stopping the running backend ..."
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
    $logs = Join-Path $backend "logs"
    New-Item -ItemType Directory -Force $logs | Out-Null
    # Started through WMI so the server is fully detached: it keeps running after this window closes and does
    # not inherit this script's console/pipe handles (a piped `start.ps1 | ...` would otherwise never finish).
    $server = Join-Path $backend "server.py"
    $cmdLine = "cmd.exe /d /c `"`"$py`" -u `"$server`" 1>>`"$logs\console.out.log`" 2>>`"$logs\console.err.log`"`""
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
    Write-Host "Backend did not answer on $url within 90 s. See backend\logs\server.log and console.err.log." -ForegroundColor Red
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
Write-Host "Christmas Card Creator is running at $url  (stop: close this and run 'start.ps1 -Restart' or end python.exe)"
