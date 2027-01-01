# The whole way, in a folder of its own: build three setups, install, save a card, update from a pretend release as the
# page does, fail on purpose twice, remove. Nothing outside -Work is written but one registry key of its own under
# HKCU\Software, which it deletes. No internet: the release is served from this computer.
#
#   e2e.ps1 -Work <new folder> -Parts <folder> -Dist <built app> [-Arch arm64] [-Port 8850]
#
# In two halves, on two computers (.github\workflows\release.yml): -BuildOnly makes the setups, -Built tries those in -Work.
# -Release <folder>: the first one is the finished setup in there, so the very file that goes out is tried.
param(
    [Parameter(Mandatory = $true)][string]$Work,
    [string]$Parts,
    [string]$Dist,
    [int]$Port = 8850,
    [ValidateSet("x64", "arm64")][string]$Arch = "x64",
    [string]$Release,
    [switch]$BuildOnly,
    [switch]$Built   # the setups in -Work are there already
)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$Work = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Work)
if (-not $Built -and -not ($Parts -and $Dist)) { throw "-Parts and -Dist are needed to build the setups." }
# the version of now, a newer one, and a broken newer one
$first = (Get-Content -Raw (Join-Path $PSScriptRoot "..\..\app\package.json") | ConvertFrom-Json).version
$n = [version]$first
$newer = "$($n.Major).$($n.Minor + 1).0"
$broken = "$($n.Major).$($n.Minor + 2).0"
$utf8 = New-Object Text.UTF8Encoding $false
$failed = @()
function Check([string]$name, [bool]$ok, [string]$info = "") {
    if ($ok) { Write-Host "  ok   $name" } else { Write-Host "  FAIL $name  $info" -ForegroundColor Red; $script:failed += $name; if ($env:GITHUB_ACTIONS) { Write-Host "::error::$name $($info -replace '\s+', ' ')" } }
}
# (at GitHub the log is only for who is signed in; what went wrong stands on the page of the run)
trap { if ($env:GITHUB_ACTIONS) { Write-Host "::error::$($_.Exception.Message -replace '\s+', ' ')" }; break }

function Step([string]$m) { Write-Host "== $m" -ForegroundColor Cyan }

$app = Join-Path $Work "Programs\Gluesday"
$links = Join-Path $Work "shortcuts"
$logs = Join-Path $Work "logs"
$cards = Join-Path $Work "cards"
$served = Join-Path $Work "release"
$key = "Software\GluesdayTest-$Port\Uninstall\Gluesday"
$env:CCC_PORT = "$Port"; $env:CCC_LOG_DIR = $logs; $env:CCC_PROJECTS_DIR = $cards
$url = "http://127.0.0.1:$Port"
$serverPort = $Port + 1

function Test-Listening([int]$p) { [bool]([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() | Where-Object { $_.Port -eq $p }) }
if ((Test-Listening $Port) -or (Test-Listening $serverPort)) { throw "Port $Port or $serverPort is taken." }
if ((Test-Path $app) -or (Test-Path "HKCU:\$key")) { throw "Left over from an earlier run: $app or HKCU\$key" }

function Run-Program([string]$exe, [string[]]$arguments, [int]$seconds = 300) {
    # (Start-Process: no handles of this script go along, so nothing waits for a helper that stays)
    $p = Start-Process -FilePath $exe -ArgumentList $arguments -PassThru -WindowStyle Hidden
    $null = $p.Handle
    if (-not $p.WaitForExit($seconds * 1000)) { throw "$exe did not end" }
    return $p.ExitCode
}
function Get-Json([string]$path) { try { Invoke-RestMethod -UseBasicParsing "$url$path" -TimeoutSec 3 } catch { $null } }
function Wait-For([scriptblock]$what, [int]$seconds = 60) {
    $until = (Get-Date).AddSeconds($seconds)
    while ((Get-Date) -lt $until) { $r = & $what; if ($r) { return $r }; Start-Sleep -Milliseconds 300 }
    return $null
}
function Get-Installed { (Get-Content -Raw (Join-Path $app "app\package.json") | ConvertFrom-Json).version }

# --- three setups ----------------------------------------------------------------------------------
if (-not $Built) {
    Step "Building $first, a newer $newer and a broken $broken for $Arch, side by side"
    # broken: a fastapi that Python cannot read, with a lock file that allows it
    $bad = Join-Path $Work "badparts"
    New-Item -ItemType Directory -Force $bad | Out-Null
    Copy-Item (Join-Path $Parts $Arch) $bad -Recurse -Force
    $wheel = @(Get-ChildItem (Join-Path $bad "$Arch\packages") -Filter fastapi-*.whl)[0].FullName
    $was = (Get-FileHash $wheel).Hash.ToLowerInvariant()
    $zip = [IO.Compression.ZipFile]::Open($wheel, "Update")
    try {
        $zip.GetEntry("fastapi/__init__.py").Delete()
        $w = New-Object IO.StreamWriter ($zip.CreateEntry("fastapi/__init__.py").Open()); $w.Write("this is broken ("); $w.Dispose()
    } finally { $zip.Dispose() }
    $lock = Join-Path (Split-Path (Split-Path $PSScriptRoot)) "backend\requirements-light.lock.txt"
    [IO.File]::WriteAllText((Join-Path $bad "lock.txt"), (Get-Content -Raw $lock).Replace($was, (Get-FileHash $wheel).Hash.ToLowerInvariant()), $utf8)
    $build = "-NoProfile -ExecutionPolicy Bypass -File `"$(Join-Path $PSScriptRoot 'build.ps1')`" -Arch $Arch -Dist `"$Dist`""
    $todo = @(
        "$build -Parts `"$Parts`" -Out `"$Work\v2`" -TestVersion $newer",
        "$build -Parts `"$bad`" -Lock `"$bad\lock.txt`" -Out `"$Work\v3`" -TestVersion $broken"
    )
    if ($Release) {
        New-Item -ItemType Directory -Force "$Work\v1" | Out-Null
        Copy-Item (Join-Path $Release "Gluesday-Setup-$Arch.exe") "$Work\v1\"
    } else { $todo += "$build -Parts `"$Parts`" -Out `"$Work\v1`"" }
    $jobs = $todo | ForEach-Object { $p = Start-Process powershell -ArgumentList $_ -PassThru -NoNewWindow; $null = $p.Handle; $p }
    foreach ($p in $jobs) { $p.WaitForExit(); if ($p.ExitCode) { throw "A build failed." } }
}
if ($BuildOnly) { Write-Host "Built: $Work"; exit 0 }
$v1 = Join-Path $Work "v1\Gluesday-Setup-$Arch.exe"
$v2 = Join-Path $Work "v2\Gluesday-Setup-$Arch.exe"
$v3 = Join-Path $Work "v3\Gluesday-Setup-$Arch.exe"

$server = $null
try {
    # --- install, with the cards of an old copy from Git ---------------------------------------------
    Step "Silent install"
    $old = Join-Path $Work "oldcopy"
    New-Item -ItemType Directory -Force (Join-Path $old "projects\.trash"), $cards | Out-Null
    Set-Content (Join-Path $old "start.ps1") "# an old copy"
    Set-Content (Join-Path $old "projects\Birthday.gluesday") "card one"
    Set-Content (Join-Path $old "projects\Old one.xmascard") "card two"
    Set-Content (Join-Path $old "projects\.trash\gone.gluesday") "thrown away"
    Set-Content (Join-Path $cards "Birthday.gluesday") "another card of that name"
    $hashes = Get-ChildItem $old -Recurse -File | Get-FileHash | ForEach-Object Hash
    $code = Run-Program $v1 @("/quiet", "`"/dir=$app`"", "`"/shortcuts=$links`"", "/regkey=$key", "/nostart", "`"/cards=$old`"")
    Check "setup ends well" ($code -eq 0) "exit $code"
    Check "the program is there" ((Test-Path (Join-Path $app "Gluesday.exe")) -and (Test-Path (Join-Path $app "python\python.exe")) -and (Get-Installed) -eq $first)
    Check "no tests and no source maps in it" (-not (Test-Path (Join-Path $app "backend\tests")) -and -not (Get-ChildItem $app -Recurse -Filter *.map))
    Check "shortcuts in the start menu and on the desktop of the test" ((Test-Path "$links\Programs\Gluesday.lnk") -and (Test-Path "$links\Desktop\Gluesday.lnk"))
    $row = Get-ItemProperty "HKCU:\$key"
    Check "the row under Installed apps" ($row.DisplayVersion -eq $first -and $row.InstallLocation -eq $app -and $row.UninstallString -like "*Gluesday.exe*")
    Check "the old cards are copied, a taken name gets a number" ((Test-Path "$cards\Birthday 2.gluesday") -and (Test-Path "$cards\Old one.xmascard") -and (Get-Content "$cards\Birthday.gluesday") -eq "another card of that name" -and -not (Test-Path "$cards\gone.gluesday"))
    Check "and the old ones are untouched" (-not (Compare-Object $hashes (Get-ChildItem $old -Recurse -File | Get-FileHash | ForEach-Object Hash)))
    Check "nothing was started" (-not (Test-Listening $Port))

    # --- start, save a card ----------------------------------------------------------------------------
    Step "Start and save a card"
    $t0 = Get-Date
    $code = Run-Program (Join-Path $app "Gluesday.exe") @("/noopen", "/quiet")
    Check "Gluesday.exe starts the helper" ($code -eq 0 -and (Get-Json "/api/health").ok) "exit $code"
    Write-Host ("       started in {0:N1} s" -f ((Get-Date) - $t0).TotalSeconds)
    $zipFile = Join-Path $Work "card.zip"
    $z = [IO.Compression.ZipFile]::Open($zipFile, "Create")
    $w = New-Object IO.StreamWriter ($z.CreateEntry("project.json").Open()); $w.Write('{"version":1,"name":"e2e"}'); $w.Dispose(); $z.Dispose()
    Invoke-RestMethod -UseBasicParsing -Method Put "$url/api/projects/e2e" -InFile $zipFile -ContentType "application/zip" | Out-Null
    Check "the card is saved in the cards folder" (Test-Path "$cards\e2e.gluesday")
    $card = (Get-FileHash "$cards\e2e.gluesday").Hash

    # --- a newer one, as the page does it ---------------------------------------------------------------
    Step "Update from a pretend release"
    # something of the person's own inside the program folder must survive
    Set-Content (Join-Path $app "mine.txt") "my own note"
    Run-Program (Join-Path $app "Gluesday.exe") @("/stop", "/quiet") | Out-Null
    New-Item -ItemType Directory -Force "$served\files" | Out-Null
    Copy-Item $v2 "$served\files\"
    Copy-Item (Join-Path $Work "v2\latest.json") "$served\files\"
    $base = "http://127.0.0.1:$serverPort"
    [IO.File]::WriteAllText("$served\api", "{`"assets`":[{`"name`":`"latest.json`",`"browser_download_url`":`"$base/files/latest.json`"},{`"name`":`"Gluesday-Setup-$Arch.exe`",`"browser_download_url`":`"$base/files/Gluesday-Setup-$Arch.exe`"}]}", $utf8)
    # the server of the pretend release runs from a copy of the Python: the setup stops whatever runs the installed one
    Copy-Item (Join-Path $app "python") (Join-Path $Work "serve-python") -Recurse
    $server = Start-Process (Join-Path $Work "serve-python\python.exe") -ArgumentList "-B", "-m", "http.server", "$serverPort", "--bind", "127.0.0.1", "--directory", "`"$served`"" -PassThru -WindowStyle Hidden
    # the installed helper, told by a wrapper of the test to read the release there (nothing in the program can be told so)
    [IO.File]::WriteAllText((Join-Path $Work "wrapper.py"), @"
import os, runpy, sys
backend = os.path.join(sys.argv[1], "backend")
sys.path.insert(0, backend)
import updates
updates.SOURCE = updates.Source(api="$base/api", files="$base/files/", hosts=(), scheme="http")
sys.argv = [os.path.join(backend, "server.py")]
runpy.run_path(sys.argv[0], run_name="__main__")
"@, $utf8)
    Start-Process (Join-Path $app "python\python.exe") -ArgumentList "-B", "`"$(Join-Path $Work 'wrapper.py')`"", "`"$app`"" -WindowStyle Hidden -WorkingDirectory $logs
    Check "the helper answers" ([bool](Wait-For { (Get-Json "/api/health").ok }))
    $found = Wait-For { $a = Get-Json "/api/update"; if ($a -and $a.newer) { $a } } 30
    Check "the newer version is told" ($found.newer -eq $newer -and $found.current -eq $first -and $found.can -and $found.how -eq "setup") ($found | ConvertTo-Json -Compress)
    $started = Invoke-RestMethod -UseBasicParsing -Method Post "$url/api/update/start" -TimeoutSec 300
    Check "the download is taken and the setup started" ($started.version -eq $newer)
    $after = Wait-For { $a = Get-Json "/api/update"; if ($a -and $a.current -eq $newer) { $a } } 180
    Check "the new helper answers by itself" ($after -and $after.run -ne $started.run)
    Check "the version is the new one" ((Get-Installed) -eq $newer -and (Get-ItemProperty "HKCU:\$key").DisplayVersion -eq $newer)
    Check "the card is still there, as it was" ((Get-FileHash "$cards\e2e.gluesday").Hash -eq $card -and (Get-Json "/api/projects").name -contains "e2e")
    Check "the person's own file is kept" ((Get-Content (Join-Path $app "mine.txt")) -eq "my own note")
    Check "no folder is left beside the program" (@(Get-ChildItem (Split-Path $app) -Directory | Where-Object { $_.Name -like "Gluesday.new*" }).Count -eq 0)
    Check "the shortcuts are still where the test put them" (Test-Path "$links\Desktop\Gluesday.lnk")

    # --- it goes wrong ------------------------------------------------------------------------------
    Step "A broken newer one"
    Wait-For { (Get-Json "/api/health").ok } | Out-Null
    $pid0 = (Get-Json "/api/update").run
    $code = Run-Program $v3 @("/quiet", "`"/dir=$app`"", "/update", "/noopen")
    Check "the setup refuses" ($code -eq 1) "exit $code"
    Check "the old one is whole and still runs" ((Get-Installed) -eq $newer -and (Get-Json "/api/update").run -eq $pid0)

    Step "A damaged setup file"
    $hurt = Join-Path $Work "damaged.exe"
    $bytes = [IO.File]::ReadAllBytes($v2)
    for ($i = [int]($bytes.Length / 2); $i -lt [int]($bytes.Length / 2) + 4000; $i++) { $bytes[$i] = 0x55 }
    [IO.File]::WriteAllBytes($hurt, $bytes)
    $code = Run-Program $hurt @("/quiet", "`"/dir=$app`"", "/update", "/noopen")
    Check "the setup refuses" ($code -ne 0) "exit $code"
    Check "the old one still runs" ((Get-Json "/api/update").run -eq $pid0)

    Step "A file in use when the folder is to be swapped"
    $hold = [IO.File]::Open((Join-Path $app "app\package.json"), "Open", "Read", "Read")
    try {
        $code = Run-Program $v2 @("/quiet", "`"/dir=$app`"", "/update", "/noopen")
    } finally { $hold.Dispose() }
    Check "the setup says it could not" ($code -eq 1) "exit $code"
    Check "the old one is started again" ([bool](Wait-For { $a = Get-Json "/api/update"; $a -and $a.run -ne $pid0 }) -and (Get-Installed) -eq $newer)
    Check "no half-made folder is left" (@(Get-ChildItem (Split-Path $app) -Directory | Where-Object { $_.Name -like "Gluesday.new*" }).Count -eq 0)

    Step "Into a folder that holds other things"
    $other = Join-Path $Work "other"; New-Item -ItemType Directory -Force $other | Out-Null; Set-Content (Join-Path $other "letter.txt") "x"
    $code = Run-Program $v1 @("/quiet", "`"/dir=$other`"", "`"/shortcuts=$links`"", "/regkey=$key-other", "/nostart")
    Check "refused, nothing touched" ($code -eq 1 -and @(Get-ChildItem $other).Count -eq 1 -and -not (Test-Path "HKCU:\$key-other"))

    # --- remove ---------------------------------------------------------------------------------------
    Step "Remove"
    $code = Run-Program (Join-Path $app "Gluesday.exe") @("/uninstall", "/quiet")
    $gone = Wait-For { -not (Test-Path (Join-Path $app "Gluesday.exe")) -and -not (Test-Path (Join-Path $app "python")) -and -not (Test-Path "HKCU:\$key") } 90
    Check "the program is gone" ([bool]$gone)
    Check "the helper is stopped" (-not (Test-Listening $Port))
    Check "shortcuts and the row are gone" (-not (Test-Path "$links\Desktop\Gluesday.lnk") -and -not (Test-Path "$links\Programs\Gluesday.lnk") -and -not (Test-Path "HKCU:\$key"))
    Check "the cards are all there" ((Test-Path "$cards\e2e.gluesday") -and (Get-FileHash "$cards\e2e.gluesday").Hash -eq $card -and (Test-Path "$cards\Birthday.gluesday") -and (Test-Path "$cards\Old one.xmascard"))
    Check "the person's own file is still there" (Test-Path (Join-Path $app "mine.txt"))
} finally {
    if (Test-Path (Join-Path $app "Gluesday.exe")) { Start-Process (Join-Path $app "Gluesday.exe") -ArgumentList "/stop", "/quiet" -Wait }
    if ($server) { Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue }
    Remove-Item -Path "HKCU:\Software\GluesdayTest-$Port" -Recurse -Force -ErrorAction SilentlyContinue
}
if ($failed) { Write-Host "$($failed.Count) checks failed" -ForegroundColor Red; exit 1 }
Write-Host "All checks passed"
