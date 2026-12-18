# Stopping the backend on purpose must not be reported as a crash; a real crash still must be.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\__tests__\backend-dev-marker.test.ps1
#
# Runs copies of backend\dev.ps1 and start.ps1 against a FAKE backend in a new temp folder (a stand-in server.py
# that writes the unclean-shutdown marker backend.running the way applog.py does, then exits, crashes, hangs or
# waits for Ctrl+C). It never touches the real backend, its port or backend\logs: every process it looks at or
# ends has the temp folder in its command line. Needs backend\.venv (its python.exe is copied to run the fake).
# Real Ctrl+C: dev.ps1 runs in a hidden console of its own and a helper sends that console a CTRL_C_EVENT.
# Exit code 1 on any failure.
param([switch]$Keep)   # keep the temp folder (to look at it after a failure)
$ErrorActionPreference = "Continue"
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$venv = Join-Path $repo "backend\.venv"
if (-not (Test-Path (Join-Path $venv "Scripts\python.exe"))) {
    Write-Host "FAIL: backend\.venv is missing (create it first, see backend\README.md)"
    exit 1
}

$tmp = Join-Path ([IO.Path]::GetTempPath()) ("gluesday-devmarker-" + [guid]::NewGuid().ToString("N").Substring(0, 8))
$fakeRoot = Join-Path $tmp "repo"
$fb = Join-Path $fakeRoot "backend"
$logs = Join-Path $tmp "logs"
$marker = Join-Path $logs "backend.running"
New-Item -ItemType Directory -Force (Join-Path $fb ".venv\Scripts"), $logs | Out-Null
Copy-Item (Join-Path $repo "backend\dev.ps1") $fb
Copy-Item (Join-Path $repo "start.ps1") $fakeRoot
Copy-Item (Join-Path $venv "Scripts\python.exe") (Join-Path $fb ".venv\Scripts")
Copy-Item (Join-Path $venv "pyvenv.cfg") (Join-Path $fb ".venv")
$dev = Join-Path $fb "dev.ps1"
$start = Join-Path $fakeRoot "start.ps1"
$py = Join-Path $fb ".venv\Scripts\python.exe"

Set-Content -LiteralPath (Join-Path $fb "download_models.py") -Encoding ASCII -Value "import sys; sys.exit(0)"
Set-Content -LiteralPath (Join-Path $fb "server.py") -Encoding ASCII -Value @'
"""Fake backend: writes the marker like applog.py, then acts out FAKE_MODE."""
import faulthandler, json, os, signal, sys, time
from pathlib import Path

marker = Path(os.environ["CCC_LOG_DIR"]) / "backend.running"
mode = os.environ.get("FAKE_MODE", "serve")
if mode != "nomarker":
    tmp = marker.with_name("backend.running.tmp")
    tmp.write_text(json.dumps({"pid": os.getpid(), "started": time.time(), "launched_by": "hand"}), encoding="utf-8")
    os.replace(tmp, marker)
print(f"fake backend pid {os.getpid()} mode {mode}", flush=True)
if mode == "clean":                # a clean shutdown: the backend removes its marker itself
    marker.unlink()
    sys.exit(0)
if mode in ("exit0", "nomarker"):  # a normal exit that left its marker (or wrote none)
    sys.exit(0)
if mode == "error":                # an uncaught exception: exit code 1
    raise RuntimeError("fake backend: an uncaught error, on purpose")
if mode == "crash":                # a native crash: access violation 0xC0000005 (no error dialog)
    faulthandler._read_null()
if mode == "hang":                 # ignores Ctrl+C
    signal.signal(signal.SIGINT, signal.SIG_IGN)
    signal.signal(signal.SIGBREAK, signal.SIG_IGN)
while True:                        # "serve": Ctrl+C ends it at once, without removing the marker (a forced exit)
    time.sleep(0.2)
'@
$ctrlc = Join-Path $tmp "ctrlc.py"
Set-Content -LiteralPath $ctrlc -Encoding ASCII -Value @'
"""Sends CTRL_C_EVENT to the console of process argv[1] (and so to every process in that console)."""
import ctypes, sys, time

k = ctypes.WinDLL("kernel32", use_last_error=True)
k.FreeConsole()
if not k.AttachConsole(int(sys.argv[1])):
    sys.exit(2)
k.SetConsoleCtrlHandler(None, True)  # not this process
ok = k.GenerateConsoleCtrlEvent(0, 0)
time.sleep(0.3)
k.FreeConsole()
sys.exit(0 if ok else 3)
'@

$env:CCC_LOG_DIR = $logs    # never the real backend\logs, even if CCC_LOG_DIR is set for the real one
$env:CCC_PORT = "18799"     # never the real backend's port

$failures = 0
function Test-That([bool]$Cond, [string]$Name, [string]$Detail = "") {
    if ($Cond) { Write-Host "  ok   $Name" } else {
        Write-Host "  FAIL $Name$(if ($Detail) { "`n       $Detail" })"
        $script:failures++
    }
}

function Get-Fake { @(Get-CimInstance Win32_Process -Filter "Name='python.exe'" | Where-Object { $_.CommandLine -like "*$fakeRoot*" }) }

function Clear-Fake {
    Get-Fake | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Milliseconds 300
    Remove-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue
}

function Read-MarkerPid { try { [int](Get-Content -LiteralPath $marker -Raw -ErrorAction Stop | ConvertFrom-Json).pid } catch { 0 } }

function Write-StaleMarker {
    # the marker of an earlier backend that crashed and has not been reported yet
    $old = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds() - 3600
    Set-Content -LiteralPath $marker -Encoding ASCII -Value ('{"pid": 999999, "started": ' + $old + ', "launched_by": "hand"}')
}

function Invoke-Script([string]$Path, [string]$Mode, [string[]]$Arguments = @(), [int]$TimeoutS = 90) {
    # runs it here and now (its output, and the backend's, to a file); returns @{ code; out }. Never hangs: a run
    # that takes longer than $TimeoutS is ended, with its fake backend.
    $env:FAKE_MODE = $Mode
    $outFile = Join-Path $tmp ("out-" + [guid]::NewGuid().ToString("N").Substring(0, 8) + ".txt")
    $p = Start-Process powershell.exe -NoNewWindow -PassThru -RedirectStandardOutput $outFile `
        -ArgumentList (@("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "`"$Path`"") + $Arguments)
    $null = $p.Handle
    if (-not $p.WaitForExit($TimeoutS * 1000)) {
        Get-Fake | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
        Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
        $null = $p.WaitForExit(5000)
        return @{ code = "timed out after $TimeoutS s"; out = [string](Get-Content -LiteralPath $outFile -Raw -ErrorAction SilentlyContinue) }
    }
    $p.WaitForExit()
    return @{ code = $p.ExitCode; out = [string](Get-Content -LiteralPath $outFile -Raw -ErrorAction SilentlyContinue) }
}

function Start-Hidden([string]$Mode, [string[]]$Arguments = @()) {
    # dev.ps1 in a hidden console of its own (so it can get a real Ctrl+C); waits for the fake's marker
    $env:FAKE_MODE = $Mode
    $p = Start-Process powershell.exe -WindowStyle Hidden -PassThru -ArgumentList (@("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "`"$dev`"") + $Arguments)
    $until = (Get-Date).AddSeconds(30)
    while ((Get-Date) -lt $until -and -not ((Read-MarkerPid) -and (Get-Fake).Count -ge 2)) { Start-Sleep -Milliseconds 200 }
    Start-Sleep -Milliseconds 500   # the fake sets up its Ctrl+C handling right after the marker
    return $p
}

function Send-CtrlC($p) {
    & $py $ctrlc $p.Id
    return $LASTEXITCODE
}

try {
    Write-Host "dev.ps1: the backend exits by itself"
    Clear-Fake
    $r = Invoke-Script $dev "exit0"
    Test-That ($r.code -eq 0) "a normal exit: exit code 0 ($($r.code))"
    Test-That (-not (Test-Path $marker)) "a normal exit that left the marker: dev.ps1 removes it"
    Test-That ($r.out -match "fake backend pid \d+ mode exit0") "the backend's output still shows" $r.out.Trim()

    Clear-Fake
    $r = Invoke-Script $dev "clean"
    Test-That ($r.code -eq 0 -and -not (Test-Path $marker)) "a clean shutdown (the backend removed its marker): no marker ($($r.code))"

    Clear-Fake
    $r = Invoke-Script $dev "error"
    Test-That ($r.code -eq 1) "an uncaught error: exit code 1 ($($r.code))"
    Test-That ((Read-MarkerPid) -gt 0) "an uncaught error keeps the marker (the next start reports it)"
    Test-That ($r.out -match "stopped unexpectedly") "... and says so" $r.out.Trim()

    Clear-Fake
    $r = Invoke-Script $dev "crash"
    Test-That ($r.code -eq -1073741819) "a native crash: exit code 0xC0000005 ($(if ($r.code -is [int]) { '0x{0:X8}' -f $r.code } else { $r.code }))"
    Test-That ((Read-MarkerPid) -gt 0) "a native crash keeps the marker (the next start reports it)"
    Test-That ($r.out -match "stopped unexpectedly") "... and says so" $r.out.Trim()

    Clear-Fake
    Write-StaleMarker
    $r = Invoke-Script $dev "nomarker"
    Test-That ($r.code -eq 0 -and (Read-MarkerPid) -eq 999999) "an older crashed backend's marker survives a normal exit of a new one (not reported yet)"

    Write-Host "dev.ps1: Ctrl+C (a real CTRL_C_EVENT to its console)"
    Clear-Fake
    $p = Start-Hidden "serve"
    $pid0 = Read-MarkerPid
    Test-That ($pid0 -gt 0) "the fake backend is up (marker pid $pid0)"
    $sent = Send-CtrlC $p
    Test-That ($sent -eq 0) "Ctrl+C sent ($sent)"
    $done = $p.WaitForExit(30000)
    Test-That $done "dev.ps1 ends after Ctrl+C"
    Test-That (-not (Test-Path $marker)) "Ctrl+C (the backend died without removing its marker): dev.ps1 removes it"
    Test-That ((Get-Fake).Count -eq 0) "no backend process is left"

    Clear-Fake
    $p = Start-Hidden "hang" @("-StopWaitSeconds", "2")
    Test-That ((Read-MarkerPid) -gt 0) "a backend that ignores Ctrl+C is up"
    $t0 = Get-Date
    $sent = Send-CtrlC $p
    $done = $p.WaitForExit(30000)
    $took = ((Get-Date) - $t0).TotalSeconds
    Test-That ($done -and $took -ge 1.5) ("Ctrl+C waits -StopWaitSeconds, then ends it ({0:N1} s)" -f $took)
    Test-That (-not (Test-Path $marker)) "... and removes its marker"
    Test-That ((Get-Fake).Count -eq 0) "... and no backend process is left"

    Write-Host "dev.ps1 -Stop and -Restart"
    Clear-Fake
    $p = Start-Hidden "serve"
    Test-That ((Read-MarkerPid) -gt 0) "a backend is up"
    $r = Invoke-Script $dev "serve" @("-Stop")
    Test-That ($r.code -eq 0 -and $r.out -match "Stopped the backend") "-Stop stops it" $r.out.Trim()
    Test-That (-not (Test-Path $marker)) "-Stop removes its marker"
    Test-That ((Get-Fake).Count -eq 0) "-Stop leaves no backend process"
    Test-That ($p.WaitForExit(15000)) "the dev.ps1 that ran it ends too"

    Clear-Fake
    Write-StaleMarker
    $r = Invoke-Script $dev "serve" @("-Stop")
    Test-That ($r.out -match "No backend" -and (Read-MarkerPid) -eq 999999) "-Stop with nothing running keeps a crashed backend's marker" $r.out.Trim()

    Clear-Fake
    $p = Start-Hidden "serve"
    $old = Read-MarkerPid
    Test-That ($old -gt 0) "a backend is up (marker pid $old)"
    $r = Invoke-Script $dev "exit0" @("-Restart")
    Test-That ($r.code -eq 0 -and $r.out -match "mode exit0") "-Restart starts a new backend ($($r.code))" $r.out.Trim()
    Test-That (-not (Get-Fake | Where-Object { $_.ProcessId -eq $old })) "-Restart ended the old one"
    Test-That (-not (Test-Path $marker)) "no marker is left (the old one's was removed, the new one exited normally)"
    $null = $p.WaitForExit(15000)

    Write-Host "start.ps1 -Stop"
    Clear-Fake
    $p = Start-Hidden "serve"
    Test-That ((Read-MarkerPid) -gt 0) "a backend is up"
    $r = Invoke-Script $start "serve" @("-Stop", "-NoBrowser")
    Test-That ($r.code -eq 0 -and $r.out -match "Stopped") "start.ps1 -Stop stops it" $r.out.Trim()
    Test-That (-not (Test-Path $marker)) "start.ps1 -Stop removes its marker"
    Test-That ((Get-Fake).Count -eq 0) "start.ps1 -Stop leaves no backend process"
    $null = $p.WaitForExit(15000)

    Clear-Fake
    Write-StaleMarker
    $r = Invoke-Script $start "serve" @("-Stop", "-NoBrowser")
    Test-That ($r.out -match "not running" -and (Read-MarkerPid) -eq 999999) "start.ps1 -Stop with nothing running keeps a crashed backend's marker" $r.out.Trim()
} catch {
    Test-That $false "exception" "$_"
} finally {
    Clear-Fake
    Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like "*$fakeRoot*" } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    if ($Keep) { Write-Host "kept $tmp" } else { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue }
}

if ($failures) { Write-Host "$failures FAILURE(S)"; exit 1 }
Write-Host "all backend stop/crash marker checks passed"
exit 0
