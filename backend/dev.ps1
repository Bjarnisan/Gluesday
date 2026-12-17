# Backend only (for frontend development with Vite on http://localhost:5173, which proxies /api here).
#   powershell -NoProfile -ExecutionPolicy Bypass -File backend\dev.ps1            # foreground, Ctrl+C to stop
#   powershell -NoProfile -ExecutionPolicy Bypass -File backend\dev.ps1 -Restart   # stop a running one first
# Env knobs: CCC_PORT (8765), CCC_PRELOAD ("matting" | "none" | "matting,fast" ...), CCC_VRAM_RESERVE_GB (1.0),
#            CCC_ALLOW_DOWNLOAD=1 (let the server fetch missing models itself; default: offline).
param([switch]$Restart)
$ErrorActionPreference = "Stop"
$backend = $PSScriptRoot
$root = Split-Path -Parent $backend
$py = Join-Path $backend ".venv\Scripts\python.exe"
if (-not (Test-Path $py)) {
    Write-Host "No venv at $py. Create it:" -ForegroundColor Red
    Write-Host "  py -3.12 -m venv backend\.venv; backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt"
    exit 1
}
$port = if ($env:CCC_PORT) { $env:CCC_PORT } else { "8765" }

$running = Get-CimInstance Win32_Process -Filter "Name='python.exe'" |
    Where-Object { $_.CommandLine -and $_.CommandLine -like "*backend\server.py*" -and $_.CommandLine -like "*$root*" }
if ($running) {
    if ($Restart) {
        $running | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
        Start-Sleep -Seconds 1
    } else {
        Write-Host "Backend already running (pid $($running.ProcessId -join ', ')) on port $port. Use -Restart to restart it."
        exit 0
    }
}

& $py (Join-Path $backend "download_models.py") --check | Out-Host
if ($LASTEXITCODE -ne 0) {
    Write-Host "Some models are missing; the matching features report unavailable in /api/health." -ForegroundColor Yellow
    Write-Host "Download them with: backend\.venv\Scripts\python.exe backend\download_models.py" -ForegroundColor Yellow
}
Set-Location $root
& $py -u (Join-Path $backend "server.py")
