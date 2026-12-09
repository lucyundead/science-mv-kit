# Turn an AI clip into the JPG frames + meta.json that app/src/scenes/clip.ts plays (one file per clip frame).
#   tools\ai_frames.ps1 -In ai\final\A.mp4 -Id A
# (port of Hold the Line's tools/ai_frames.ps1)
param([Parameter(Mandatory)][string]$In, [Parameter(Mandatory)][string]$Id)
$ErrorActionPreference = 'Stop'
$out = Join-Path $PSScriptRoot "..\app\public\ai\$Id"
New-Item -ItemType Directory -Force $out | Out-Null
Get-ChildItem $out -Filter 'f_*.jpg' | ForEach-Object { [IO.File]::Delete($_.FullName) }   # stale frames of an older take
$probe = ffprobe -v error -select_streams v:0 -count_frames -show_entries stream=nb_read_frames,r_frame_rate,width,height -of csv=p=0 $In
$w, $h, $rate, $n = $probe.Split(',')
$a, $b = $rate.Split('/')
ffmpeg -v error -y -i $In -q:v 2 -start_number 0 "$out\f_%04d.jpg"
$got = (Get-ChildItem $out -Filter 'f_*.jpg').Count
if ($got -ne [int]$n) { throw "wrote $got frames, the clip has $n" }
$meta = [ordered]@{ id = $Id; src = (Resolve-Path $In).Path; sha256 = (Get-FileHash $In -Algorithm SHA256).Hash.ToLower()
  n = [int]$n; fps = [double]$a / [double]$b; w = [int]$w; h = [int]$h }
$meta | ConvertTo-Json | Set-Content -Encoding utf8 "$out\meta.json"
"{0}: {1} frames {2}x{3} at {4} fps -> {5}" -f $Id, $n, $w, $h, $meta.fps, (Resolve-Path $out).Path
