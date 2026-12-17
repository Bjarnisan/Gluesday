# Starts the frontend dev server (http://localhost:5173) using the portable Node in tools\node.
$root = Split-Path -Parent $PSScriptRoot
$env:PATH = "$root\tools\node;$root\tools\git\cmd;" + $env:PATH
Set-Location "$root\app"
npm run dev
