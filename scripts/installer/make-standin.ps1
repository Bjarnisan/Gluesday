# A stand-in parts folder for trying build.ps1 without downloading anything: the Python behind a virtual environment
# and that environment's packages, packed like Python's embeddable zip and like wheels. NOT for a release.
#
#   make-standin.ps1 -Venv <backend\.venv> -Out <folder>
#   build.ps1 -Parts <folder> -PartsList <folder>\parts.json -Lock <folder>\lock.txt -Arch x64 -Out <folder2>
param([Parameter(Mandatory = $true)][string]$Venv, [Parameter(Mandatory = $true)][string]$Out, [string]$Lock)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
if (-not $Lock) { $Lock = Join-Path $PSScriptRoot "..\..\backend\requirements-light.lock.txt" }
$utf8 = New-Object Text.UTF8Encoding $false
$base = ((Get-Content (Join-Path $Venv "pyvenv.cfg")) -match '^home\s*=') -replace '^home\s*=\s*', ''
$version = (((Get-Content (Join-Path $Venv "pyvenv.cfg")) -match '^version\s*=') -replace '^version\s*=\s*', '')
$short = ($version.Split('.')[0..1]) -join ''
New-Item -ItemType Directory -Force (Join-Path $Out "wheels") | Out-Null
function Add-Entry($zip, [string]$file, [string]$name) { [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $file, $name) }
function New-Zip([string]$file) { if (Test-Path $file) { Remove-Item -LiteralPath $file -Force }; [IO.Compression.ZipFile]::Open($file, "Create") }

$pyzip = Join-Path $Out "python-$version-embed-amd64.zip"
$zip = New-Zip $pyzip
try {
    foreach ($f in Get-ChildItem $base -File | Where-Object { $_.Name -match '^(python\.exe|pythonw\.exe|python3\d*\.dll|vcruntime.*\.dll|LICENSE\.txt)$' }) { Add-Entry $zip $f.FullName $f.Name }
    foreach ($f in Get-ChildItem (Join-Path $base "DLLs") -File | Where-Object { $_.Name -notmatch '^(_test|_tkinter|tcl|tk)|\.ico$' }) { Add-Entry $zip $f.FullName "DLLs/$($f.Name)" }
    $lib = Join-Path $base "Lib"
    foreach ($f in Get-ChildItem $lib -File -Recurse) {
        $rel = $f.FullName.Substring($lib.Length + 1).Replace('\', '/')
        if ($rel -match '(^|/)(site-packages|__pycache__|test|tests|idlelib|tkinter|ensurepip|venv|turtledemo)/') { continue }
        Add-Entry $zip $f.FullName "Lib/$rel"
    }
    $pth = Join-Path $Out "pth.tmp"
    [IO.File]::WriteAllText($pth, "Lib`r`nDLLs`r`n.`r`n", $utf8)
    Add-Entry $zip $pth "python$short._pth"
    Remove-Item -LiteralPath $pth
} finally { $zip.Dispose() }
$list = @{ python = @{ x64 = @{ file = (Split-Path $pyzip -Leaf); sha256 = (Get-FileHash $pyzip).Hash.ToLowerInvariant() } } }
[IO.File]::WriteAllText((Join-Path $Out "parts.json"), ($list | ConvertTo-Json -Depth 5), $utf8)

$site = Join-Path $Venv "Lib\site-packages"
$lines = foreach ($line in Get-Content $Lock) {
    if ($line -notmatch '^([A-Za-z0-9._-]+)==([^\s\\]+)') { continue }
    $pkg = $Matches[1]; $ver = $Matches[2]; $under = $pkg -replace '[-.]+', '_'
    $info = Join-Path $site "$under-$ver.dist-info"
    if (-not (Test-Path $info)) { throw "$pkg $ver is not in $site" }
    $tag = (Get-Content (Join-Path $info "WHEEL") | Where-Object { $_ -like "Tag:*" } | Select-Object -First 1) -replace '^Tag:\s*', ''
    $wheel = Join-Path $Out "wheels\$under-$ver-$tag.whl"
    $zip = New-Zip $wheel
    try {
        foreach ($rec in Get-Content (Join-Path $info "RECORD")) {
            $rel = ($rec -split ',')[0].Trim('"')
            if ($rel -match '^\.\.|^[A-Za-z]:|__pycache__|\.pyc$|/(RECORD|INSTALLER|REQUESTED|direct_url\.json)$') { continue }
            Add-Entry $zip (Join-Path $site $rel) $rel
        }
    } finally { $zip.Dispose() }
    "$pkg==$ver --hash=sha256:$((Get-FileHash $wheel).Hash.ToLowerInvariant())"
}
[IO.File]::WriteAllLines((Join-Path $Out "lock.txt"), [string[]]$lines, $utf8)
Write-Host "Stand-in parts (Python $version, $($lines.Count) packages) in $Out"
