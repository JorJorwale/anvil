# get-data.ps1 - copies the simulator's data into anvil\simulator: the machine geometry (machine\, 38 MB, built from the
# SolidWorks model of the machine by the tools in the source project), the sample job (samples\) and the real
# fixtures (fixtures\). They come from the shop's own files, so they are NOT committed (see .gitignore); desktop\stage.js
# bundles them into the installer when they are here.
#
#   powershell -ExecutionPolicy Bypass -File anvil\simulator\get-data.ps1 [-From <source project folder>]
param([string]$From = (Join-Path $env:USERPROFILE 'Desktop\Output\Simulators\DN NHP5000 HMC'))
$ErrorActionPreference = 'Stop'
$app = Join-Path $From 'app'
if (-not (Test-Path (Join-Path $app 'machine\machine.bin'))) { throw "No simulator data in $app (expected machine\machine.bin)" }
foreach ($d in 'machine', 'samples', 'fixtures') {
  $dst = Join-Path $PSScriptRoot $d
  if (Test-Path $dst) { Remove-Item -Recurse -Force $dst }
  Copy-Item -Recurse (Join-Path $app $d) $dst
  Write-Host ("{0,-9} {1,6:N1} MB" -f $d, ((Get-ChildItem -Recurse -File $dst | Measure-Object Length -Sum).Sum / 1MB))
}
