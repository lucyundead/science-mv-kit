# A 9:16 phone version of a finished 16:9 render: the whole film at full width in the middle of a 1080x1920 frame,
# over a blurred, darkened copy of itself that fills the rest. Nothing is cropped, so every lyric stays readable.
#   tools\make_vertical.ps1 -In out\hold-the-line-remake_1080p60.mp4 [-Out ...] [-From 40 -Dur 12]
param([Parameter(Mandatory)][string]$In, [string]$Out = '', [double]$From = -1, [double]$Dur = -1, [int]$Crf = 20)
$ErrorActionPreference = 'Stop'
if (-not $Out) { $Out = $In -replace '_1080p60', '' -replace '\.mp4$', '_vertical_1080x1920.mp4' }
# background: cover-fill the tall frame, blur hard, darken; foreground: 1920x1080 scaled to 1080x608, centred
$fc = '[0:v]split[a][b];[a]scale=-2:1920,crop=1080:1920,boxblur=28:2,eq=brightness=-0.22:saturation=0.85[bg];' +
      '[b]scale=1080:-2:flags=lanczos[fg];[bg][fg]overlay=0:(H-h)/2,setsar=1,format=yuv420p[v]'
$cut = @(); if ($From -ge 0) { $cut += @('-ss', "$From") }; if ($Dur -gt 0) { $cut += @('-t', "$Dur") }
ffmpeg -y -loglevel error @cut -i $In -filter_complex $fc -map '[v]' -map '0:a?' -c:v libx264 -preset slow -crf $Crf -tune grain -c:a copy -movflags +faststart $Out
if ($LASTEXITCODE -ne 0) { throw 'vertical encode failed' }
"wrote $Out"
