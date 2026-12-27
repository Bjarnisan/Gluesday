# What start.ps1 does before the page is there, step by step, in ms (called by start.mjs --helper).
# Nothing of the owner's is started or stopped: a helper on a port of its own, with folders of its own, which it ends itself.
param([string]$Tree, [string]$Python, [int]$Reps = 3, [string]$Dist = '', [int]$Port = 5296)
$ErrorActionPreference = 'Stop'
$backend = Join-Path $Tree 'backend'
$app = Join-Path $Tree 'app'
$tmp = Join-Path $env:TEMP "gluesday-steps-$PID"
New-Item -ItemType Directory -Force "$tmp\logs", "$tmp\projects" | Out-Null
$rows = [ordered]@{}
function Add-Time([string]$name, [scriptblock]$what) {
    $w = [Diagnostics.Stopwatch]::StartNew(); $null = & $what; $ms = [math]::Round($w.Elapsed.TotalMilliseconds)
    if (-not $rows.Contains($name)) { $rows[$name] = @() }
    $rows[$name] += $ms
}
$env:CCC_PORT = "$Port"; $env:CCC_LOG_DIR = "$tmp\logs"; $env:CCC_PROJECTS_DIR = "$tmp\projects"; $env:CCC_ALLOW_DOWNLOAD = '0'; $env:CCC_PRELOAD = 'none'
if ($Dist) { $env:CCC_DIST_DIR = $Dist }
$url = "http://127.0.0.1:$Port/"
for ($r = 0; $r -lt $Reps; $r++) {
    Add-Time 'powershell itself' { powershell -NoProfile -ExecutionPolicy Bypass -Command exit }
    Add-Time 'is the build older than the code' {
        $since = Get-Date
        @(Get-ChildItem (Join-Path $app 'src'), (Join-Path $app 'public') -Recurse -File -ErrorAction SilentlyContinue) + @(Get-ChildItem $app -File) | Where-Object { $_.LastWriteTime -gt $since } | Select-Object -First 1
    }
    Add-Time 'does the helper run (process list)' { Get-CimInstance Win32_Process -Filter "Name='python.exe'" | Where-Object { $_.CommandLine -like '*nothing-like-it*' } }
    Add-Time 'is the AI complete (models --check)' { & $Python (Join-Path $backend 'download_models.py') --check }
    Add-Time 'ask a helper that is not there' { try { Invoke-WebRequest -UseBasicParsing -Uri "$($url)api/health" -TimeoutSec 3 } catch { } }
    $w = [Diagnostics.Stopwatch]::StartNew()
    $p = Start-Process $Python -ArgumentList '-B', '-u', "`"$(Join-Path $backend 'server.py')`"" -WorkingDirectory $Tree -WindowStyle Hidden -PassThru -RedirectStandardOutput "$tmp\out.txt" -RedirectStandardError "$tmp\err.txt"
    try {
        $open = 0
        while (-not $open -and $w.ElapsedMilliseconds -lt 90000) {
            $c = New-Object Net.Sockets.TcpClient
            try { if ($c.ConnectAsync('127.0.0.1', $Port).Wait(60) -and $c.Connected) { $open = $w.ElapsedMilliseconds } } catch { } finally { $c.Close() }
            if (-not $open) { Start-Sleep -Milliseconds 15 }
        }
        if (-not $rows.Contains('helper: takes calls')) { $rows['helper: takes calls'] = @(); $rows['helper: has given the page'] = @(); $rows['helper: has said it is well'] = @() }
        $rows['helper: takes calls'] += $open
        $null = Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 60; $rows['helper: has given the page'] += $w.ElapsedMilliseconds
        $null = Invoke-WebRequest -UseBasicParsing -Uri "$($url)api/health" -TimeoutSec 60; $rows['helper: has said it is well'] += $w.ElapsedMilliseconds
        Add-Time 'ask a helper that is there' { Invoke-WebRequest -UseBasicParsing -Uri "$($url)api/health" -TimeoutSec 3 }
    } finally {
        Get-CimInstance Win32_Process -Filter "ParentProcessId=$($p.Id)" | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
        Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
        Start-Sleep -Milliseconds 400
    }
}
'step'.PadRight(42) + 'middle   all'
foreach ($k in $rows.Keys) { $s = @($rows[$k] | Sort-Object); $k.PadRight(42) + "$($s[[math]::Floor($s.Count / 2)])".PadLeft(6) + "   $($rows[$k] -join ', ')" }
''
'what the helper loads (python -X importtime, ms, 30 and more, own and with what it brings):'
$was = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
Push-Location $backend
& $Python -B -X importtime -c "import runpy, sys; sys.argv=['server.py']; import server" 2>"$tmp\imports.txt" | Out-Null
Pop-Location
$ErrorActionPreference = $was
Get-Content "$tmp\imports.txt" | ForEach-Object { if ($_ -match 'import time:\s+(\d+) \|\s+(\d+) \|(\s+)(\S+)' -and [int]$Matches[2] -ge 30000 -and $Matches[3].Length -le 7) { '  {0,6} {1,6}  {2}{3}' -f [math]::Round([int]$Matches[1] / 1000), [math]::Round([int]$Matches[2] / 1000), (' ' * $Matches[3].Length), $Matches[4] } }
Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
