# Render stills of one or more plates from the dev server on :5193 and tile them into sheet.jpg.
#   tools\stills.ps1 -Only genesis -Times "20,35,50" [-Name genesis] [-Cols 3] [-Portrait]
param([string]$Only = '', [string]$Times = '10,30', [string]$Name = 'check', [int]$Cols = 3, [string]$Url = 'http://localhost:5193', [switch]$Portrait)
$root = Split-Path $PSScriptRoot
$out = Join-Path $root "out\wip\$Name"
New-Item -ItemType Directory -Force $out | Out-Null
if (Test-Path $out) { Remove-Item "$out\f_*.png" -ErrorAction SilentlyContinue }
Push-Location (Join-Path $root 'app')
$argsList = @('scripts/render.ts', 'stills', '--url', $Url, '--t', $Times, '--out', $out)
if ($Only) { $argsList += @('--only', $Only) }
if ($Portrait) { $argsList += '--portrait' }
& bun @argsList
Pop-Location
Push-Location $out
python (Join-Path $root 'tools\montage.py') sheet.jpg --cols $Cols (Get-ChildItem f_*.png | Sort-Object Name).Name
Pop-Location
