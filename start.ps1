# Gluesday - start everything and open the app window.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File start.ps1            (or double-click start.bat)
#   start.ps1 -Rebuild        rebuild the frontend (app\dist) even if it exists
#   start.ps1 -NoBrowser      only start the backend
#   start.ps1 -Restart        restart a backend that is already running
#   start.ps1 -Stop           stop the backend and start nothing
#   start.ps1 -Ai             ask again about the AI part (it is asked once; said no, or set up before it was offered)
#
# On a new computer it first sets up what is missing, and asks before it installs a program (Node.js, Python).
# Without an NVIDIA graphics card, or if you say no to the AI part, only the small list of packages is installed
# (backend\requirements-light.lock.txt): everything works then but the AI buttons.
#
# 1. builds app\dist with the portable Node in tools\node if it is missing or older than the code
# 2. sets up Python the first time
# 3. starts the backend (FastAPI/uvicorn, 127.0.0.1:8765) in the background unless it runs already, logs in backend\logs
#    (server.log, console.*.log, crash.log, and app.log from the app; -Restart and -Stop first remove
#    backend.running, the marker a crashed backend leaves behind, so a deliberate stop is not reported as a crash)
# 4. opens Edge in app mode as soon as the backend takes calls: msedge --app=http://127.0.0.1:8765/ (it answers a moment later)
# 5. checks the AI models (backend\download_models.py --check) and offers to download missing ones
#
# Every step before the window is timed by app\tests\perf\start.mjs --helper. Nothing slow belongs there: no process list, no
# Python that only looks, no question to a port that is closed (Windows takes 2 s to say so).
param([switch]$Rebuild, [switch]$NoBrowser, [switch]$Restart, [switch]$Stop, [switch]$Ai)
$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$backend = Join-Path $root "backend"
$py = Join-Path $backend ".venv\Scripts\python.exe"
$port = if ($env:CCC_PORT) { $env:CCC_PORT } else { "8765" }
$url = "http://127.0.0.1:$port/"

function Write-Step([string]$msg) { Write-Host "==> $msg" -ForegroundColor Cyan }

function Test-Port {
    # does anything take calls there (asked of Windows, not of the port)
    [bool]([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() | Where-Object { $_.Port -eq [int]$port } | Select-Object -First 1)
}

function Get-Health {
    try { $h = Invoke-RestMethod -UseBasicParsing -Uri "$($url)api/health" -TimeoutSec 3; if ($h.ok) { return $h } } catch { }
    return $null
}

function Get-Backend {
    # this folder's backend: the venv's python.exe and the interpreter it starts, both running backend\server.py
    Get-CimInstance Win32_Process -Filter "Name='python.exe'" |
        Where-Object { $_.CommandLine -and $_.CommandLine -like "*backend\server.py*" -and $_.CommandLine -like "*$root*" }
}

function Confirm-Yes([string]$question) {
    try { return (Read-Host "$question [y/N]") -match '^(y|yes|j|ja)$' } catch { return $false }
}

# The AI part this computer can take, asked once: "full" (an NVIDIA card), "select" (an ARM computer, Snapdragon,
# without one: the AI selection only, on the processor) or "" (not said yes, or nothing to offer). Without anybody to
# answer it is asked next time.
function Request-Ai([string]$exe, [string]$asked) {
    # (both package lists with AI in them are made for Python 3.12)
    $is = "$(& $exe -c "import sys, platform; print(sys.version_info[0], sys.version_info[1], platform.machine())" 2>$null)".Trim()
    if ($is -notmatch "^3 12 ") { return "" }
    if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) {
        $what = "full"
        $question = "Install the AI part too (cut-outs and picture making; several GB, and about 25 GB of models after that)?"
    } elseif ($is -match " ARM64$") {
        $what = "select"
        $question = "Install the AI selection (click or type to cut out a photo, on the processor; about 1 GB, and 2.3 GB of models after that; it uses up to 9 GB of memory)? Picture making needs an NVIDIA card"
    } else { return "" }
    try { $answer = Read-Host "$question [y/N]" } catch { return "" }
    Set-Content -LiteralPath $asked -Value $what
    if ($answer -match "^(y|yes|j|ja)$") { return $what }
    return ""
}

function Install-Program([string]$what, [string]$id, [string]$page) {
    # with Windows' own installer (winget), and only after a yes
    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { throw "$what is missing. Install it from $page, then start Gluesday again." }
    if (-not (Confirm-Yes "$what is missing. Install it now (winget, $id)?")) { throw "$what is needed. Install it from $page, then start Gluesday again." }
    winget install --id $id --exact --source winget --accept-package-agreements --accept-source-agreements | Out-Host
    # (this window does not know the new program yet)
    $env:PATH = $env:PATH + ";" + [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
}

function Find-Python {
    # a Python that both package lists are made for
    foreach ($v in "3.12", "3.13", "3.14") {
        if (Get-Command py -ErrorAction SilentlyContinue) {
            $exe = try { & py "-$v" -c "import sys; print(sys.executable)" 2>$null } catch { $null }
            if ($LASTEXITCODE -eq 0 -and $exe) { return @{ Exe = "$exe".Trim(); Version = $v } }
        }
        # (Python for ARM computers has its own folder name)
        foreach ($dir in (Join-Path $env:LOCALAPPDATA "Programs\Python"), $env:ProgramFiles) {
            foreach ($end in "", "-arm64") {
                $exe = Join-Path $dir ("Python" + $v.Replace(".", "") + $end + "\python.exe")
                if (Test-Path $exe) { return @{ Exe = $exe; Version = $v } }
            }
        }
    }
    # one that was put on the PATH (Windows' own "python" only opens the Store: it answers nothing)
    if (Get-Command python -ErrorAction SilentlyContinue) {
        $v = try { "$(& python -c "import sys; print('%d.%d' % sys.version_info[:2])" 2>$null)".Trim() } catch { "" }
        if ($v -in "3.12", "3.13", "3.14") { return @{ Exe = (Get-Command python).Source; Version = $v } }
    }
    return $null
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
    $since = [IO.File]::GetLastWriteTimeUtc($dist)
    foreach ($dir in "src", "public") {
        $d = New-Object IO.DirectoryInfo (Join-Path $app $dir)
        if ($d.Exists) { foreach ($f in $d.EnumerateFiles("*", "AllDirectories")) { if ($f.LastWriteTimeUtc -gt $since) { $stale = $true; break } } }
    }
    foreach ($f in (New-Object IO.DirectoryInfo $app).EnumerateFiles()) { if ($f.LastWriteTimeUtc -gt $since -and $f.Name -match '\.(html|ts)$|^package') { $stale = $true } }
}
if ($Rebuild -or $stale -or -not $built) {
    Write-Step "Building the app (app\dist) ..."
    try {
        $node = Join-Path $root "tools\node"
        if (Test-Path (Join-Path $node "node.exe")) { $env:PATH = "$node;" + $env:PATH }
        if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { Install-Program "Node.js" "OpenJS.NodeJS.LTS" "https://nodejs.org" }
        if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { throw "Node.js was not found. Close this window and start Gluesday again." }
        Push-Location $app
        try {
            # (also after an update that needs other packages)
            node scripts\packages-ok.mjs
            if ($LASTEXITCODE) { npm ci --no-audit --no-fund; if ($LASTEXITCODE) { throw "npm ci failed" } }
            npm run build
            if ($LASTEXITCODE) { throw "npm run build failed" }
        } finally { Pop-Location }
    } catch {
        # (an older build still works; only without one, or when a rebuild was asked for, is this the end)
        if ($Rebuild -or -not (Test-Path $dist)) { Write-Host "$_" -ForegroundColor Red; exit 1 }
        # (said plainly: the page that opens is then older than the helper, and may not work with it)
        $nodeExe = (Get-Command node -ErrorAction SilentlyContinue).Source
        Write-Host "$_. The app could not be built (Node: $nodeExe). The window shows the page that was built before: it is older than the rest of Gluesday and may not work with it. Start Gluesday once more; if this comes again, delete the folder app\node_modules and start it again." -ForegroundColor Yellow
    }
}
# --- 2. python + models --------------------------------------------------------------------------
$venv = Join-Path $backend ".venv"
$light = Join-Path $backend "requirements-light.lock.txt"
$mark = Join-Path $venv "gluesday-light.txt"   # what the light list was when it was installed
try {
    $new = -not (Test-Path $py)
    if ($new) {
        $python = Find-Python
        if (-not $python) { Install-Program "Python 3.12" "Python.Python.3.12" "https://www.python.org/downloads/"; $python = Find-Python }
        if (-not $python) { throw "Python was not found. Close this window and start Gluesday again." }
        Write-Step "Setting up Python (once) ..."
        & $python.Exe -m venv $venv
        if ($LASTEXITCODE) { throw "The Python environment could not be made." }
    }
    # also a computer that was set up without it: it is asked once, and -Ai asks again
    $asked = Join-Path $venv "gluesday-ai-asked.txt"
    $added = $false
    if (-not (Test-Path (Join-Path $venv "Lib\site-packages\torch")) -and ($Ai -or -not (Test-Path $asked))) {
        $offer = Request-Ai $py $asked
        if ($offer) {
            $list = if ($offer -eq "select") { "requirements-arm.lock.txt" } else { "requirements.lock.txt" }
            & $py -m pip install --disable-pip-version-check --require-hashes -r (Join-Path $backend $list) | Out-Host
            if ($LASTEXITCODE) { Write-Host "The AI part could not be installed. Gluesday starts without it (start.ps1 -Ai tries again)." -ForegroundColor Yellow }
            else {
                $added = $true
                Remove-Item -LiteralPath $mark -Force -ErrorAction SilentlyContinue
                # (a backend that is running does not have it yet)
                $Restart = $true
            }
        }
    }
    if (($new -and -not $added) -or ((Test-Path $mark) -and (Get-Content $mark -Raw) -ne (Get-Content $light -Raw))) {
        Write-Step "Installing the packages that save and open your cards ..."
        & $py -m pip install --disable-pip-version-check --require-hashes -r $light | Out-Host
        if ($LASTEXITCODE) { throw "The packages could not be installed. Is the computer online? Start Gluesday again to try once more." }
        Copy-Item -LiteralPath $light -Destination $mark -Force
    }
} catch {
    # (half a set-up would look finished the next time)
    if ($new -and (Test-Path $venv) -and -not (Test-Path $mark)) { Remove-Item -LiteralPath $venv -Recurse -Force -ErrorAction SilentlyContinue }
    Write-Host "$_" -ForegroundColor Red
    exit 1
}
$hasAi = Test-Path (Join-Path $venv "Lib\site-packages\torch")

$alive = $false     # it runs, answers, and is this version: nothing to do but open the window
$running = $null
if ($Restart) { $running = Get-Backend }
elseif (Test-Port) {
    $h = Get-Health
    if ($h) {
        # after an update the backend that is still running is the old one
        $began = (Get-Date).AddSeconds(-1 - [double]$h.uptime_s)
        $Restart = [bool](Get-ChildItem $backend, (Join-Path $backend "ai") -Filter *.py -File -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -gt $began } | Select-Object -First 1)
        $alive = -not $Restart
    }
    if (-not $alive) { $running = Get-Backend }
}
if ($running -and $Restart) {
    Write-Step "Stopping the running backend ..."
    # A deliberate restart is not a crash: remove the unclean-shutdown marker first, or the next backend would
    # report "the AI helper stopped unexpectedly" (Stop-Process -Force skips the backend's clean shutdown).
    Remove-Item -LiteralPath (Join-Path $logs "backend.running") -Force -ErrorAction SilentlyContinue
    $running | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Seconds 1
    $running = $null
}

$started = -not $alive -and -not $running
if ($started) {
    # --- 3. backend --------------------------------------------------------------------------------
    Write-Step "Starting the backend on $url ..."
    New-Item -ItemType Directory -Force $logs | Out-Null
    # Started through WMI so the server is fully detached: it keeps running after this window closes and does
    # not inherit this script's console/pipe handles (a piped `start.ps1 | ...` would otherwise never finish).
    $server = Join-Path $backend "server.py"
    # CCC_LAUNCHED_BY tells the backend's crash detection that start.ps1 started it (its -Restart removes the
    # marker); a backend started by hand that is replaced right away counts as a restart, not a crash (applog.py)
    # (a process made this way does not get this window's settings: the port, if it is another one, is passed on)
    $own = if ($env:CCC_PORT -match '^\d{1,5}$') { "set CCC_PORT=$($env:CCC_PORT)&& " } else { "" }
    $cmdLine = "cmd.exe /d /c `"set CCC_LAUNCHED_BY=start.ps1&& $own`"$py`" -u `"$server`" 1>>`"$logs\console.out.log`" 2>>`"$logs\console.err.log`"`""
    $startup = New-CimInstance -CimClass (Get-CimClass Win32_ProcessStartup) -Property @{ ShowWindow = [uint16]0 } -ClientOnly
    $res = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
        CommandLine = $cmdLine; CurrentDirectory = $root; ProcessStartupInformation = $startup }
    if ($res.ReturnValue -ne 0) {
        Write-Host "Could not start the backend (Win32_Process.Create returned $($res.ReturnValue))." -ForegroundColor Red
        exit 1
    }
} else {
    Write-Step "Backend already running."
}

# --- 4. open + wait --------------------------------------------------------------------------------
# The backend takes its port first and loads the rest after: a window opened now gets its page as soon as there is one.
# (a backend that fell over while loading is told at once: its process is gone)
function Test-Gone { $started -and -not (Get-Process -Id $res.ProcessId -ErrorAction SilentlyContinue) }
$until = (Get-Date).AddSeconds(90)
while (-not (Test-Port) -and -not (Test-Gone) -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 40 }
if (-not $NoBrowser -and (Test-Port)) {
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
$ok = $alive
while (-not $ok -and (Test-Port) -and -not (Test-Gone) -and (Get-Date) -lt $until) {
    if (Get-Health) { $ok = $true } else { Start-Sleep -Milliseconds 200 }
}
if (-not $ok) {
    Write-Host "Backend did not answer on $url. See $logs\server.log, console.err.log and crash.log." -ForegroundColor Red
    exit 1
}
Write-Host "Gluesday is running at $url  (to stop it: start.ps1 -Stop; to restart it: start.ps1 -Restart)"

# --- 5. AI models ----------------------------------------------------------------------------------
if (-not $started -or -not $hasAi) { exit 0 }
# without an NVIDIA card only the selection models: the picture makers need CUDA, and download_models.py takes the
# small SAM 2.1 tiny and BiRefNet lite there (it lists each one with its size)
# (whether there is such a card is known here; without being told, the check would load PyTorch to find out)
$models = if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) { @() } else { @("sam2", "gdino", "birefnet") }
$size = if ($models) { "about 1.3 GB" } else { "about 25 GB" }
if ($hasAi) {
    $size0 = $env:CCC_AI_SIZE
    if (-not $size0) { $env:CCC_AI_SIZE = if ($models) { "small" } else { "large" } }
    $check = & $py (Join-Path $backend "download_models.py") @models --check
    $missing = $LASTEXITCODE -ne 0
    $env:CCC_AI_SIZE = $size0
    $check | Out-Host
    # name what is really missing (two small models are 0.34 GB, not the whole set)
    $line = $check | Where-Object { $_ -match '^Missing .*, about ([\d.]+) GB$' } | Select-Object -Last 1
    if ($line -match 'about ([\d.]+) GB$') { $size = "about $($Matches[1]) GB" }
}
if ($hasAi -and $missing) {
    Write-Host "Some AI models are missing (the app works without them; AI buttons stay disabled)." -ForegroundColor Yellow
    $answer = ""
    try { $answer = Read-Host "Download them now ($size, official Hugging Face repos)? [y/N]" } catch { }
    if ($answer -match '^(y|yes|j|ja)$') {
        & $py (Join-Path $backend "download_models.py") @models
    }
}
exit 0
