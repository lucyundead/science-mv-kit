# Render the video in parts (no audio), join them, add the audio once, then make the share copy.
# Resumable: a part whose file already has all its frames is skipped. Keeps Windows from idle sleep while it runs.
#   pwsh tools/render_parts.ps1 [-Out ../out/second-light-suno_1080p60.mp4] [-Cuts 0,45,90,135] [-Script scripts/render.ts]
#        [-Url http://localhost:5299] [-Samples auto] [-Portrait]
# -Script: a frozen copy of render.ts, so edits to it during a long run cannot reach the later parts.
# -Url: the server with a frozen build (vite preview of a `vite build`), for the same reason.
# -Samples: 'auto' (adaptive, 12..36 sub-frames) or a fixed count. -Portrait: the phone version (1080x1920), parts in out/parts_portrait.
param([string]$Out = '..\out\read-the-light_1080p60.mp4', [double[]]$Cuts = @(0, 50, 100, 150, 200, 250, 300), [int]$Fps = 60, [string]$Script = 'scripts/render.ts', [string]$Url = 'http://localhost:5299', [string]$Samples = 'auto', [switch]$Portrait)
$ErrorActionPreference = 'Stop'
Add-Type -Namespace W -Name P -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'
[void][W.P]::SetThreadExecutionState([uint32]2147483649)  # ES_CONTINUOUS | ES_SYSTEM_REQUIRED, until this process exits
$root = Split-Path $PSScriptRoot
Set-Location (Join-Path $root 'app')
$parts = Join-Path $root $(if ($Portrait) { 'out\parts_portrait' } else { 'out\parts' })
New-Item -ItemType Directory -Force $parts | Out-Null
$wav = Join-Path $root 'audio\read-the-light.wav'
$dur = [double](ffprobe -v error -show_entries format=duration -of csv=p=0 $wav)
$frames = { param($f) if (Test-Path $f) { [int](ffprobe -v error -count_packets -select_streams v:0 -show_entries stream=nb_read_packets -of csv=p=0 $f 2>$null) } else { 0 } }
$list = @()
for ($i = 0; $i -lt $Cuts.Count; $i++) {
  $from = $Cuts[$i]
  $f0 = [math]::Round($from * $Fps)
  $f1 = if ($i + 1 -lt $Cuts.Count) { [math]::Round($Cuts[$i + 1] * $Fps) } else { [math]::Round($dur * $Fps) }
  $p = Join-Path $parts "part$i.mp4"
  $list += "file '$($p -replace '\\', '/')'"
  if ((& $frames $p) -eq ($f1 - $f0)) { "part $i ok ($($f1 - $f0) frames), skipped"; continue }
  $ra = @($Script, 'video', '--url', $Url, '--samples', $Samples) + $(if ($Samples -eq 'auto') { @('--max-samples', '36') } else { @() }) + @('--shutter', '0.2', '--noaudio', '--from', "$from", '--out', $p)
  if ($Portrait) { $ra += '--portrait' }
  if ($i + 1 -lt $Cuts.Count) { $ra += @('--to', "$($Cuts[$i + 1])") }
  "part ${i}: frames $f0..$f1 at $(Get-Date -Format HH:mm:ss)"
  & bun @ra
  if ($LASTEXITCODE -ne 0) { throw "part $i failed (exit $LASTEXITCODE)" }
  $n = & $frames $p
  if ($n -ne ($f1 - $f0)) { throw "part $i has $n frames, expected $($f1 - $f0)" }
}
$lf = Join-Path $parts 'list.txt'
[IO.File]::WriteAllText($lf, ($list -join "`n") + "`n")
$outAbs = [IO.Path]::GetFullPath((Join-Path (Get-Location) $Out))
"joining at $(Get-Date -Format HH:mm:ss)"
ffmpeg -y -loglevel error -f concat -safe 0 -i $lf -i $wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 320k -shortest -movflags +faststart $outAbs
if ($LASTEXITCODE -ne 0) { throw 'join failed' }
$share = $outAbs -replace '\.mp4$', '_share.mp4'
"share copy at $(Get-Date -Format HH:mm:ss)"
ffmpeg -y -loglevel error -i $outAbs -c:v libx264 -preset slow -crf 22 -tune grain -pix_fmt yuv420p -c:a copy -movflags +faststart $share
if ($LASTEXITCODE -ne 0) { throw 'share encode failed' }
"done at $(Get-Date -Format HH:mm:ss): $outAbs, $share"
