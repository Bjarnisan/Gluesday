# Backend only (for frontend development with Vite on http://localhost:5173, which proxies /api here).
#   powershell -NoProfile -ExecutionPolicy Bypass -File backend\dev.ps1            # foreground, Ctrl+C to stop
#   powershell -NoProfile -ExecutionPolicy Bypass -File backend\dev.ps1 -Restart   # stop a running one first
#   powershell -NoProfile -ExecutionPolicy Bypass -File backend\dev.ps1 -Stop      # only stop a running one
# Stopping is not a crash: Ctrl+C here, a normal exit, -Stop and -Restart remove the backend's unclean-shutdown
# marker (<logs>\backend.running, see applog.py) if the backend did not get to remove it itself, so the next start
# reports no "previous crash". A backend that dies on its own (a native crash, an uncaught error, a kill from
# outside) keeps it, and the next start reports it. -StopWaitSeconds (20): how long Ctrl+C waits for a clean
# shutdown before the backend is ended.
# Env knobs: CCC_PORT (8765), CCC_PRELOAD ("matting" | "none" | "matting,fast" ...), CCC_VRAM_RESERVE_GB (1.5),
#            CCC_ALLOW_DOWNLOAD=1 (let the server fetch missing models itself; default: offline),
#            CCC_LOG_DIR (backend\logs: the logs and the marker; the backend and start.ps1 honour it too).
# Tested by scripts\__tests__\backend-dev-marker.test.ps1 (a fake backend in a temp folder).
param([switch]$Restart, [switch]$Stop, [int]$StopWaitSeconds = 20)
$ErrorActionPreference = "Stop"
$backend = $PSScriptRoot
$root = Split-Path -Parent $backend
$py = Join-Path $backend ".venv\Scripts\python.exe"
$port = if ($env:CCC_PORT) { $env:CCC_PORT } else { "8765" }
$logs = if ($env:CCC_LOG_DIR) { $env:CCC_LOG_DIR } else { Join-Path $backend "logs" }
$marker = Join-Path $logs "backend.running"
$CtrlCExit = -1073741510   # 0xC000013A STATUS_CONTROL_C_EXIT: Python ended by Ctrl+C (uvicorn re-raises it once it has shut down)

function Get-Backend {
    # this folder's backend: the venv's python.exe and the interpreter it starts, both running backend\server.py
    @(Get-CimInstance Win32_Process -Filter "Name='python.exe'" |
        Where-Object { $_.CommandLine -and $_.CommandLine -like "*backend\server.py*" -and $_.CommandLine -like "*$root*" })
}

function Get-UnixTime { [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() / 1000.0 }

function Test-OwnMarker([int[]]$Pids = @(), [double]$Since = 0) {
    # Is the marker on disk ours: written by one of $Pids, or by a backend started after $Since (Unix seconds)?
    # Not an older one: that one crashed, and the next start still has to report it.
    try {
        $m = Get-Content -LiteralPath $marker -Raw -ErrorAction Stop | ConvertFrom-Json
        if ($m.pid -and $Pids -contains [int]$m.pid) { return $true }
        return [bool]($Since -gt 0 -and $m.started -and [double]$m.started -ge $Since - 2)
    } catch { return $false }   # no marker, or one that cannot be read: leave it to the backend
}

function Clear-Marker([int[]]$Pids = @(), [double]$Since = 0) {
    # a deliberate stop is not a crash: remove our marker (see Test-OwnMarker)
    if (Test-OwnMarker -Pids $Pids -Since $Since) {
        Remove-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue
    }
}

function Test-NativeCrash([int]$Code) {
    # an NTSTATUS error (0xC0000000-0xFFFFFFFE: access violation 0xC0000005, stack overflow, fail-fast ...),
    # but not Ctrl+C; -1 (0xFFFFFFFF) is what a kill (Stop-Process) leaves
    return ($Code -ge -1073741824 -and $Code -le -2 -and $Code -ne $CtrlCExit)
}

function Format-ExitCode([int]$Code) { "{0} (0x{0:X8})" -f $Code }

function Stop-Backend($procs) {
    # Ends these processes. They get no clean shutdown, so their marker is removed (as start.ps1 -Restart does).
    $ids = @($procs | ForEach-Object { [int]$_.ProcessId })
    $procs | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    foreach ($id in $ids) { try { Wait-Process -Id $id -Timeout 10 -ErrorAction Stop } catch { } }
    Clear-Marker -Pids $ids
}

$running = Get-Backend
if ($Stop) {
    if ($running) {
        Stop-Backend $running
        Write-Host "Stopped the backend (pid $($running.ProcessId -join ', '))."
    } else {
        Write-Host "No backend of this folder is running."
    }
    exit 0
}
if ($running) {
    if ($Restart) {
        Stop-Backend $running
        Start-Sleep -Seconds 1
    } else {
        Write-Host "Backend already running (pid $($running.ProcessId -join ', ')) on port $port. Use -Restart to restart it, -Stop to stop it."
        exit 0
    }
}

if (-not (Test-Path $py)) {
    Write-Host "No venv at $py. Create it:" -ForegroundColor Red
    Write-Host "  py -3.12 -m venv backend\.venv; backend\.venv\Scripts\python.exe -m pip install --require-hashes -r backend\requirements.lock.txt"
    exit 1
}

& $py (Join-Path $backend "download_models.py") --check | Out-Host
if ($LASTEXITCODE -ne 0) {
    Write-Host "Some models are missing; the matching features report unavailable in /api/health." -ForegroundColor Yellow
    Write-Host "Download them with: backend\.venv\Scripts\python.exe backend\download_models.py" -ForegroundColor Yellow
}
Set-Location $root

# Start-Process -NoNewWindow rather than &: the backend stays in this console (its output shows here, and Ctrl+C
# reaches it, so it shuts down cleanly), and this script knows its process, so it can tell a stop from a crash.
$launched = Get-UnixTime
$server = Join-Path $backend "server.py"
$proc = Start-Process -FilePath $py -ArgumentList @("-u", "`"$server`"") -WorkingDirectory $root -NoNewWindow -PassThru
$null = $proc.Handle   # keeps the exit code readable once it has exited
$code = 0
try {
    while (-not $proc.WaitForExit(250)) { }
} finally {
    # Everything happens in here: after Ctrl+C this script is being stopped, and only a finally block still runs
    # (Ctrl+C often ends Python before the loop above notices the stop).
    $stopping = -not $proc.HasExited   # Ctrl+C (the backend got it too) or this script was stopped: on purpose
    $killed = $false
    if ($stopping) {
        Write-Host "Stopping the backend ..." -ForegroundColor Yellow
        if (-not $proc.WaitForExit([Math]::Max(0, $StopWaitSeconds) * 1000)) {
            Write-Host "It did not stop within $StopWaitSeconds s: ending it." -ForegroundColor Yellow
            Get-CimInstance Win32_Process -Filter "ParentProcessId=$($proc.Id)" -ErrorAction SilentlyContinue |
                ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
            Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
            $null = $proc.WaitForExit(5000)
            $killed = $true
        }
    }
    $code = $proc.ExitCode
    # A stop is: a normal exit, Ctrl+C, or anything but a native crash while we were stopping it on purpose.
    $clean = $killed -or $code -eq 0 -or $code -eq $CtrlCExit -or ($stopping -and -not (Test-NativeCrash $code))
    if ($clean) {
        Clear-Marker -Since $launched   # the backend normally removed it itself already
        if ($stopping) { Write-Host "Backend stopped." }
    } else {
        # A crash keeps the marker. (The pause: a -Stop or -Restart in another window removes it right after its kill.)
        if (-not $stopping) { Start-Sleep -Milliseconds 1500 }
        if (Test-OwnMarker -Since $launched) {
            Write-Host "The backend $(if ($stopping) { 'crashed while stopping' } else { 'stopped unexpectedly' }) (exit code $(Format-ExitCode $code)). The app reports it at the next start; see $logs\crash.log and server.log." -ForegroundColor Red
        } else {
            Write-Host "The backend stopped (exit code $(Format-ExitCode $code))."
        }
    }
}
exit $code
