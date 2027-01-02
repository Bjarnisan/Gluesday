# Makes a release: Gluesday-Setup-x64.exe, Gluesday-Setup-arm64.exe and latest.json (scripts\installer\README.md).
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\installer\build.ps1 -Parts <folder> -Out <folder>
#
# <Parts> holds what is not made here, one folder for x64 and one for arm64: python\ with Python's "embeddable" zip from
# python.org, and packages\ with the wheels of backend\requirements-light.lock.txt. Every one is checked against a
# SHA-256 written in the repository (parts.json, the lock file). Nothing is downloaded. The compiler is the one Windows has.
param(
    [Parameter(Mandatory = $true)][string]$Parts,
    [Parameter(Mandatory = $true)][string]$Out,
    [string[]]$Arch = @("x64", "arm64"),
    [string]$Dist,                # a built app to carry; without it the app is built now (app\dist)
    [string]$Lock,                # (tests: another lock file, another version)
    [string]$TestVersion
)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem, System.Drawing
$here = $PSScriptRoot
$root = [IO.Path]::GetFullPath((Join-Path $here "..\.."))
$PartsList = Join-Path $here "parts.json"
if (-not $Lock) { $Lock = Join-Path $root "backend\requirements-light.lock.txt" }
$full = { param($p) $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($p) }
$Parts = & $full $Parts
$Out = & $full $Out
$utf8 = New-Object Text.UTF8Encoding $false
$csc = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) { throw "The C# compiler of Windows is not there: $csc" }

function Write-Step([string]$msg) { Write-Host "==> $msg" -ForegroundColor Cyan }
function Get-Sha([string]$file) { (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant() }

$version = (Get-Content -Raw (Join-Path $root "app\package.json") | ConvertFrom-Json).version
if ($TestVersion) { $version = $TestVersion }
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw "app\package.json: '$version' is not a version number like 1.2.0" }

# --- the parts -------------------------------------------------------------------------------------
$list = Get-Content -Raw $PartsList | ConvertFrom-Json
# name -> the hashes the lock file allows
$locked = [ordered]@{}
$name = $null
foreach ($line in Get-Content $Lock) {
    if ($line -match '^([A-Za-z0-9._-]+)==([^\s\\]+)') { $name = ($Matches[1] -replace '[-.]+', '_').ToLowerInvariant(); $locked[$name] = @{ Version = $Matches[2]; Sha = @() } }
    if ($name -and $line -match '--hash=sha256:([0-9a-f]{64})') { $locked[$name].Sha += $Matches[1] }
}
if (-not $locked.Count) { throw "No packages in $Lock" }

function Find-Parts([string]$a) {
    $want = $list.python.$a
    if (-not $want) { throw "$PartsList has no Python for $a" }
    $folder = Join-Path $Parts $a
    $zips = @(Get-ChildItem -Path (Join-Path $folder "python") -Filter $want.file -File)
    if ($zips.Count -ne 1) { throw "$folder\python has no $($want.file)." }
    $is = Get-Sha $zips[0].FullName
    if (-not $want.sha256) { throw "$PartsList has no SHA-256 for $($zips[0].Name). The file here has $is : compare it with python.org's, then write it there." }
    if ($is -ne $want.sha256.ToLowerInvariant()) { throw "$($zips[0].Name) is not the file of $PartsList (it has $is)." }
    $tag = if ($a -eq "x64") { "win_amd64" } else { "win_arm64" }
    $all = @(Get-ChildItem -Path (Join-Path $folder "packages") -Filter *.whl -File | Where-Object { $_.Name -like "*-any.whl" -or $_.Name -like "*-$tag.whl" })
    $wheels = foreach ($pkg in $locked.Keys) {
        $mine = @($all | Where-Object { ($_.Name -split '-')[0].Replace('.', '_').ToLowerInvariant() -eq $pkg -and ($_.Name -split '-')[1] -eq $locked[$pkg].Version })
        if ($mine.Count -ne 1) { throw "$($mine.Count) wheels of $pkg $($locked[$pkg].Version) for $tag in $folder\packages: there must be one." }
        if ($locked[$pkg].Sha -notcontains (Get-Sha $mine[0].FullName)) { throw "$($mine[0].Name) has another SHA-256 than the lock file allows." }
        $mine[0].FullName
    }
    return @{ Python = $zips[0].FullName; Wheels = @($wheels) }
}
$found = @{}
foreach ($a in $Arch) { $found[$a] = Find-Parts $a }  # (all checked before anything is made)

# --- the app ---------------------------------------------------------------------------------------
if (-not $Dist) {
    Write-Step "Building the app (app\dist) ..."
    $node = Join-Path $root "tools\node"
    if (Test-Path (Join-Path $node "node.exe")) { $env:PATH = "$node;" + $env:PATH }
    Push-Location (Join-Path $root "app")
    try { npm run build | Out-Host; if ($LASTEXITCODE) { throw "npm run build failed" } } finally { Pop-Location }
    $Dist = Join-Path $root "app\dist"
}
$Dist = & $full $Dist
if (-not (Test-Path (Join-Path $Dist "index.html"))) { throw "$Dist is not a built app" }

New-Item -ItemType Directory -Force $Out | Out-Null
$work = Join-Path $Out ".work"
if (Test-Path $work) { Remove-Item -LiteralPath $work -Recurse -Force }
New-Item -ItemType Directory -Force $work | Out-Null

function Copy-Tree([string]$from, [string]$to, [scriptblock]$keep) {
    $from = [IO.Path]::GetFullPath($from).TrimEnd('\')
    foreach ($f in Get-ChildItem -LiteralPath $from -Recurse -File -Force) {
        $rel = $f.FullName.Substring($from.Length + 1)
        if (-not (& $keep $rel)) { continue }
        $target = Join-Path $to $rel
        New-Item -ItemType Directory -Force (Split-Path $target) | Out-Null
        [IO.File]::Copy($f.FullName, $target, $true)
    }
}

# --- the icon: a scrap of red paper with a cream G, glued a little askew -----------------------------
function New-Icon([string]$file) {
    $images = foreach ($size in 16, 32, 48, 256) {
        $bmp = New-Object Drawing.Bitmap $size, $size
        $g = [Drawing.Graphics]::FromImage($bmp)
        $g.SmoothingMode = "AntiAlias"; $g.TextRenderingHint = "AntiAlias"
        $g.TranslateTransform($size / 2, $size / 2); $g.RotateTransform(-5)
        $h = $size * 0.43
        $pts = [Drawing.PointF[]]@(
            (New-Object Drawing.PointF (-$h), (-$h * 0.96)), (New-Object Drawing.PointF ($h * 0.98), (-$h)),
            (New-Object Drawing.PointF ($h), ($h * 0.97)), (New-Object Drawing.PointF (-$h * 0.95), ($h)))
        $g.FillPolygon((New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(179, 38, 44))), $pts)
        $font = New-Object Drawing.Font "Georgia", ($size * 0.62), ([Drawing.FontStyle]::Bold), ([Drawing.GraphicsUnit]::Pixel)
        $fmt = New-Object Drawing.StringFormat; $fmt.Alignment = "Center"; $fmt.LineAlignment = "Center"
        $g.DrawString("G", $font, (New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(250, 242, 224))), (New-Object Drawing.PointF 0, 0), $fmt)
        $g.Dispose()
        $ms = New-Object IO.MemoryStream
        $bmp.Save($ms, [Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
        , @($size, $ms.ToArray())
    }
    $w = New-Object IO.BinaryWriter ([IO.File]::Create($file))
    $w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]$images.Count)
    $at = 6 + 16 * $images.Count
    foreach ($i in $images) {
        $side = [byte]($i[0] % 256)
        $w.Write($side); $w.Write($side); $w.Write([byte]0); $w.Write([byte]0); $w.Write([uint16]1); $w.Write([uint16]32)
        $w.Write([uint32]$i[1].Length); $w.Write([uint32]$at); $at += $i[1].Length
    }
    foreach ($i in $images) { $w.Write([byte[]]$i[1]) }
    $w.Close()
}

# --- licences of what is carried --------------------------------------------------------------------
function Get-Licences([string]$stage) {
    $text = New-Object Text.StringBuilder
    function Add-Part([string]$title, [string]$body) { [void]$text.Append("`r`n" + ("=" * 78) + "`r`n$title`r`n" + ("=" * 78) + "`r`n`r`n$body`r`n") }
    [void]$text.Append([IO.File]::ReadAllText((Join-Path $root "NOTICE.md")) + "`r`nThe source code of this version: https://github.com/Bjarnisan/Gluesday, tag v$version.`r`n")
    Add-Part "Gluesday: GNU Affero General Public License, version 3" ([IO.File]::ReadAllText((Join-Path $root "LICENSE")))
    [void]$text.Append("`r`nGluesday carries the work of others. Their licences follow.`r`n")
    $py = Join-Path $stage "python\LICENSE.txt"
    if (-not (Test-Path $py)) { throw "Python's LICENSE.txt is missing from the zip." }
    Add-Part "Python" ([IO.File]::ReadAllText($py))
    foreach ($info in Get-ChildItem (Join-Path $stage "python\Lib\site-packages") -Directory -Filter *.dist-info | Sort-Object Name) {
        $files = @(Get-ChildItem $info.FullName -Recurse -File | Where-Object { $_.Name -match '^(LICEN[CS]E|COPYING|NOTICE|AUTHORS)' -or $_.FullName -match '\\licenses\\' })
        $body = ($files | ForEach-Object { [IO.File]::ReadAllText($_.FullName) }) -join "`r`n"
        if (-not $body) { $body = ((Get-Content (Join-Path $info.FullName "METADATA") | Where-Object { $_ -match '^(License|License-Expression|Classifier: License)' }) -join "`r`n") }
        if (-not $body) { throw "No licence found for $($info.Name)" }
        Add-Part ("Python package " + ($info.Name -replace '\.dist-info$', '')) $body
    }
    # the page's: what app\package.json depends on, and what that depends on
    $modules = Join-Path $root "app\node_modules"
    $todo = New-Object Collections.Queue
    $seen = @{}
    (Get-Content -Raw (Join-Path $root "app\package.json") | ConvertFrom-Json).dependencies.PSObject.Properties.Name | ForEach-Object { $todo.Enqueue($_) }
    $npm = @{}
    while ($todo.Count) {
        $n = $todo.Dequeue()
        if ($seen[$n] -or $n -like "@types/*") { continue }
        $seen[$n] = $true
        $dir = Join-Path $modules $n
        $pkg = Get-Content -Raw (Join-Path $dir "package.json") | ConvertFrom-Json
        if ($pkg.dependencies) { $pkg.dependencies.PSObject.Properties.Name | ForEach-Object { $todo.Enqueue($_) } }
        $files = @(Get-ChildItem $dir -File | Where-Object { $_.Name -match '^(LICEN[CS]E|COPYING|NOTICE|OFL)' })
        $body = ($files | ForEach-Object { [IO.File]::ReadAllText($_.FullName) }) -join "`r`n"
        if (-not $body) { $body = "Licence: $($pkg.license)" }
        $npm["$n $($pkg.version)"] = $body
    }
    foreach ($k in $npm.Keys | Sort-Object) { Add-Part $k $npm[$k] }
    [IO.File]::WriteAllText((Join-Path $stage "LICENSES.txt"), $text.ToString(), $utf8)
}

# --- nothing of this computer goes along ------------------------------------------------------------
$latin = [Text.Encoding]::GetEncoding(28591)
$names = @($root, $root.Replace('\', '/'), $root.Replace('\', '\\'), $env:USERPROFILE, $env:USERPROFILE.Replace('\', '/'), $env:USERPROFILE.Replace('\', '\\'))
if ($env:USERNAME.Length -ge 4) { $names += $env:USERNAME } else { $names += "\Users\$env:USERNAME\", "/Users/$env:USERNAME/" }
$needles = $names | Where-Object { $_ } | ForEach-Object { $latin.GetString($utf8.GetBytes($_)) } | Select-Object -Unique

function Find-Personal([byte[]]$bytes, [string]$what) {
    $texts = @($latin.GetString($bytes), [Text.Encoding]::Unicode.GetString($bytes))
    if ($bytes.Length -gt 1) { $texts += [Text.Encoding]::Unicode.GetString($bytes, 1, $bytes.Length - 1) }
    foreach ($t in $texts) {
        foreach ($n in $needles) {
            if ($t.IndexOf($n, [StringComparison]::OrdinalIgnoreCase) -ge 0) { throw "A personal path or name is inside $what ('$n'). Nothing was made." }
        }
    }
}
# `$outside`: files that came as they are out of a zip or a wheel whose SHA-256 is pinned. They are the same for everybody and hold nothing of this
# computer, but they can hold the name of the one they were made on: a wheel made at GitHub is full of its "runneradmin", and so is this one there.
function Test-Personal([string]$dir, [Collections.Generic.HashSet[string]]$outside) {
    foreach ($f in Get-ChildItem -LiteralPath $dir -Recurse -File -Force) {
        $rel = $f.FullName.Substring($dir.Length + 1)
        Find-Personal ($utf8.GetBytes($rel)) "the name of $rel"
        if ($outside.Contains($f.FullName)) { continue }
        Find-Personal ([IO.File]::ReadAllBytes($f.FullName)) $rel
        if ($f.Extension -eq ".zip") {
            $zip = [IO.Compression.ZipFile]::OpenRead($f.FullName)
            try {
                foreach ($e in $zip.Entries) {
                    $ms = New-Object IO.MemoryStream; $s = $e.Open(); $s.CopyTo($ms); $s.Dispose()
                    Find-Personal $ms.ToArray() "$rel : $($e.FullName)"
                }
            } finally { $zip.Dispose() }
        }
    }
}

# --- one setup file per kind of computer -------------------------------------------------------------
$icon = Join-Path $work "gluesday.ico"
New-Icon $icon
$info = Join-Path $work "version.cs"
[IO.File]::WriteAllText($info, "[assembly: System.Reflection.AssemblyVersion(`"$version.0`")]`r`n[assembly: System.Reflection.AssemblyFileVersion(`"$version.0`")]`r`n", $utf8)
$common = @("/nologo", "/target:winexe", "/optimize+", "/platform:anycpu", "/win32manifest:$(Join-Path $here 'app.manifest')", "/win32icon:$icon",
    "/r:System.dll", "/r:System.Core.dll", "/r:System.Drawing.dll", "/r:System.Windows.Forms.dll", "/r:System.Web.Extensions.dll")
$shared = @((Join-Path $here "Common.cs"), (Join-Path $here "Installed.cs"), $info)

$latest = [ordered]@{ version = $version; files = [ordered]@{} }
foreach ($a in $Arch) {
    Write-Step "Gluesday-Setup-$a.exe (version $version)"
    $stage = Join-Path $work $a
    $py = Join-Path $stage "python"
    New-Item -ItemType Directory -Force $py | Out-Null
    [IO.Compression.ZipFile]::ExtractToDirectory($found[$a].Python, $py)
    $outside = New-Object Collections.Generic.HashSet[string] ([StringComparer]::OrdinalIgnoreCase)
    Get-ChildItem -LiteralPath $py -Recurse -File -Force | ForEach-Object { [void]$outside.Add($_.FullName) }
    $pth = @(Get-ChildItem $py -Filter python*._pth)
    if ($pth.Count -ne 1) { throw "The Python zip has no ._pth file." }
    $keep = @(Get-Content $pth[0].FullName | Where-Object { $_.Trim() -and $_ -notmatch '^\s*#' -and $_ -notmatch '^import ' })
    [IO.File]::WriteAllLines($pth[0].FullName, [string[]]($keep + "Lib\site-packages" + "import site"), $utf8)
    [void]$outside.Remove($pth[0].FullName)

    # a wheel is a zip of what goes into site-packages
    $site = Join-Path $py "Lib\site-packages"
    New-Item -ItemType Directory -Force $site | Out-Null
    foreach ($wheel in $found[$a].Wheels) {
        $zip = [IO.Compression.ZipFile]::OpenRead($wheel)
        try {
            foreach ($e in $zip.Entries) {
                $rel = $e.FullName
                if ($rel -match '^[^/]+\.data/(purelib|platlib)/(.*)$') { $rel = $Matches[2] } elseif ($rel -match '^[^/]+\.data/') { continue }
                if (-not $rel -or $rel.EndsWith("/") -or $rel.EndsWith(".pyc")) { continue }
                $target = [IO.Path]::GetFullPath((Join-Path $site $rel))
                if (-not $target.StartsWith($site + "\", [StringComparison]::OrdinalIgnoreCase)) { throw "A wheel reaches outside: $rel" }
                New-Item -ItemType Directory -Force (Split-Path $target) | Out-Null
                [IO.Compression.ZipFileExtensions]::ExtractToFile($e, $target, $true)
                [void]$outside.Add($target)
            }
        } finally { $zip.Dispose() }
    }

    Copy-Tree (Join-Path $root "backend") (Join-Path $stage "backend") {
        param($rel) $rel -match '^[^\\]+\.py$|^ai\\[^\\]+\.py$'
    }
    Copy-Tree $Dist (Join-Path $stage "app\dist") { param($rel) $rel -notlike "*.map" -and $rel -notlike "samples\*" }  # (sample photos: only the tests read them)
    [IO.File]::WriteAllText((Join-Path $stage "app\package.json"), "{ `"name`": `"gluesday`", `"version`": `"$version`" }`n", $utf8)
    Get-Licences $stage
    & $csc @common "/out:$(Join-Path $stage 'Gluesday.exe')" @shared (Join-Path $here "Launcher.cs") | Out-Host
    if ($LASTEXITCODE) { throw "Gluesday.exe did not compile." }

    Write-Step "Looking through it for personal paths ..."
    Test-Personal $stage $outside

    # the payload, with its own list: the setup checks every file it writes against it
    $payload = Join-Path $work "payload-$a.zip"
    $files = @(Get-ChildItem -LiteralPath $stage -Recurse -File -Force | Sort-Object FullName)
    $lines = foreach ($f in $files) { "$(Get-Sha $f.FullName) $($f.Length) $($f.FullName.Substring($stage.Length + 1).Replace('\', '/'))" }
    $listFile = Join-Path $work "gluesday-files.txt"
    [IO.File]::WriteAllLines($listFile, [string[]]$lines, $utf8)
    $zip = [IO.Compression.ZipFile]::Open($payload, "Create")
    try {
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $listFile, "gluesday-files.txt")
        foreach ($f in $files) { [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $f.FullName, $f.FullName.Substring($stage.Length + 1).Replace('\', '/'), "Optimal") }
    } finally { $zip.Dispose() }

    [IO.File]::WriteAllText((Join-Path $work "version.txt"), $version, $utf8)
    [IO.File]::WriteAllText((Join-Path $work "arch.txt"), $a, $utf8)
    $exe = Join-Path $Out "Gluesday-Setup-$a.exe"
    & $csc @common "/out:$exe" "/r:System.IO.Compression.dll" "/r:System.IO.Compression.FileSystem.dll" "/r:System.Management.dll" "/r:Microsoft.CSharp.dll" `
        "/resource:$payload,payload.zip" "/resource:$(Join-Path $work 'version.txt'),version.txt" "/resource:$(Join-Path $work 'arch.txt'),arch.txt" `
        @shared (Join-Path $here "Setup.cs") | Out-Host
    if ($LASTEXITCODE) { throw "The setup did not compile." }
    Find-Personal ([IO.File]::ReadAllBytes($exe)) "Gluesday-Setup-$a.exe"
    $size = (Get-Item $exe).Length
    $installed = ($files | Measure-Object Length -Sum).Sum
    Write-Host ("    {0:N1} MB, {1:N1} MB installed, {2} files" -f ($size / 1MB), ($installed / 1MB), $files.Count)
    $latest.files[$a] = [ordered]@{ name = "Gluesday-Setup-$a.exe"; sha256 = (Get-Sha $exe); size = $size }
}
[IO.File]::WriteAllText((Join-Path $Out "latest.json"), ($latest | ConvertTo-Json -Depth 5), $utf8)
Remove-Item -LiteralPath $work -Recurse -Force
Write-Step "Done: $Out"
