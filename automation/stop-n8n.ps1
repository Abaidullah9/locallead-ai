$ErrorActionPreference = 'Stop'
$dockerCandidates = @(
  'C:\Program Files\Docker\Docker\resources\bin\docker.exe',
  (Get-Command docker -ErrorAction SilentlyContinue).Source
)
$docker = $dockerCandidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1

$bridge = Get-NetTCPConnection -State Listen -LocalPort 5001 -ErrorAction SilentlyContinue | Select-Object -First 1
if ($bridge) {
  $process = Get-CimInstance Win32_Process -Filter "ProcessId=$($bridge.OwningProcess)" -ErrorAction SilentlyContinue
  if ($process -and $process.CommandLine -like '*n8n-bridge.cjs*') {
    Stop-Process -Id $bridge.OwningProcess -Force
    Write-Host 'Stopped the n8n host bridge.'
  } else {
    Write-Host 'Port 5001 is in use by another program; left it alone.'
  }
}

if ($docker) {
  & $docker stop locallead-n8n 1>$null 2>$null | Out-Null
  Write-Host 'Stopped the n8n container.'
}