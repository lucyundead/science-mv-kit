# Seam check: render the frame before and after every AI hard cut (tools/seam_times.py) and compare them (PSNR above
# the lyric band, y 60..820). A match cut or chain join should be above 35 dB.
#   pwsh tools/check_seams.ps1 [-Name seams_fhd]
param([string]$Name = 'seams')
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$seams = python (Join-Path $root 'tools\seam_times.py') | ForEach-Object { $t, $n = $_ -split '\s+', 2; [pscustomobject]@{ t = [double]$t; name = $n } }
$dt = 1.0 / 60
$times = $seams | ForEach-Object { '{0:F4}' -f ($_.t - $dt); '{0:F4}' -f ($_.t + $dt) }
$out = Join-Path $root "out\wip\$Name"
Push-Location (Join-Path $root 'app')
bun scripts/render.ts stills --url http://localhost:5299 --t ($times -join ',') --out $out 2>&1 | Select-String -NotMatch 'png$|404 \(Not Found\)|^BROWSER LOG:$|X4008'
Pop-Location
foreach ($s in $seams) {
  $a = Join-Path $out ('f_{0:0000.00}.png' -f [math]::Round($s.t - $dt, 2))
  $b = Join-Path $out ('f_{0:0000.00}.png' -f [math]::Round($s.t + $dt, 2))
  $r = ffmpeg -v info -i $a -i $b -lavfi '[0]crop=1920:760:0:60[x];[1]crop=1920:760:0:60[y];[x][y]psnr' -f null - 2>&1 | Select-String average
  '{0,-24} {1,9:F4} s  {2} dB' -f $s.name, $s.t, ($r -replace '.*average:(\S+).*', '$1')
}
