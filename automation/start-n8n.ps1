$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
$bridgePort = 5001

$dockerCandidates = @(
  'C:\Program Files\Docker\Docker\resources\bin\docker.exe',
  (Get-Command docker -ErrorAction SilentlyContinue).Source
)
$docker = $dockerCandidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $docker) {
  Write-Host '[ERROR] Docker was not found. Start Docker Desktop and try again.' -ForegroundColor Red
  exit 1
}

$dockerInfo = & $docker info 2>&1
if ($LASTEXITCODE -ne 0) {
  Write-Host '[ERROR] Docker Desktop is not running.' -ForegroundColor Red
  exit 1
}

function Test-LocalLead {
  try {
    $health = Invoke-RestMethod 'http://127.0.0.1:5000/health' -TimeoutSec 3
    return $health.status -eq 'ONLINE'
  } catch {
    return $false
  }
}

if (-not (Test-LocalLead)) {
  Write-Host '[ERROR] LocalLead is not running on http://127.0.0.1:5000.' -ForegroundColor Red
  Write-Host 'Start it first with start.bat or: cd backend; npm start'
  exit 1
}

$wsl = Get-NetIPAddress -AddressFamily IPv4 |
  Where-Object { $_.InterfaceAlias -like '*WSL*' -and $_.IPAddress -notlike '169.254.*' } |
  Select-Object -First 1
if (-not $wsl) {
  Write-Host '[ERROR] Could not find the WSL/Docker interface.' -ForegroundColor Red
  Write-Host 'Start Docker Desktop once, then run this script again.'
  exit 1
}
$bridgeHost = $wsl.IPAddress

$listener = Get-NetTCPConnection -State Listen -LocalPort $bridgePort -LocalAddress $bridgeHost -ErrorAction SilentlyContinue
if (-not $listener) {
  $bridgeScript = Join-Path $PSScriptRoot 'n8n-bridge.cjs'
  $node = (Get-Command node -ErrorAction Stop).Source
  Start-Process -FilePath $node -ArgumentList @("`"$bridgeScript`"") -WorkingDirectory $root -WindowStyle Hidden
  Start-Sleep -Seconds 2
  $listener = Get-NetTCPConnection -State Listen -LocalPort $bridgePort -LocalAddress $bridgeHost -ErrorAction SilentlyContinue
  if (-not $listener) {
    Write-Host '[ERROR] The n8n host bridge did not start.' -ForegroundColor Red
    Write-Host "Run manually: node `"$bridgeScript`""
    exit 1
  }
}

$container = & $docker ps -a --filter 'name=^/locallead-n8n$' --format '{{.Names}}'
if ($container) {
  & $docker start locallead-n8n 2>&1 | Out-Null
  if ($LASTEXITCODE -ne 0) {
    Write-Host '[ERROR] The existing n8n container could not start.' -ForegroundColor Red
    exit 1
  }
}

if (-not $container) {
  & $docker run -d --name locallead-n8n --restart unless-stopped `
    --add-host "locallead.host:$bridgeHost" `
    -p 127.0.0.1:5678:5678 `
    -v locallead_n8n_data:/home/node/.n8n `
    -e GENERIC_TIMEZONE=Asia/Karachi `
    -e TZ=Asia/Karachi `
    -e N8N_HOST=localhost `
    -e N8N_PORT=5678 `
    -e N8N_PROTOCOL=http `
    -e N8N_WEBHOOK_URL=http://localhost:5678/ `
    -e N8N_SECURE_COOKIE=false `
    -e N8N_DIAGNOSTICS_ENABLED=false `
    -e N8N_VERSION_NOTIFICATIONS_ENABLED=false `
    docker.n8n.io/n8nio/n8n:latest 1>$null | Out-Null
  if ($LASTEXITCODE -ne 0) {
    Write-Host '[ERROR] Could not create the n8n container.' -ForegroundColor Red
    exit 1
  }
}

$ready = $false
for ($i = 0; $i -lt 40; $i++) {
  try {
    Invoke-WebRequest 'http://127.0.0.1:5678/healthz' -UseBasicParsing -TimeoutSec 2 | Out-Null
    $ready = $true
    break
  } catch {
    Start-Sleep -Seconds 1
  }
}
if (-not $ready) {
  Write-Host '[ERROR] n8n did not become ready.' -ForegroundColor Red
  Write-Host "Check logs: `"$docker`" logs --tail 80 locallead-n8n"
  exit 1
}

$aliasOk = $false
try {
  $probe = & $docker exec locallead-n8n node -e "fetch('http://locallead.host:5001/health').then(r=>r.json()).then(j=>process.exit(j.status==='ONLINE'?0:1)).catch(()=>process.exit(1))" 2>$null
  if ($LASTEXITCODE -eq 0) { $aliasOk = $true }
} catch {}

if (-not $aliasOk) {
  Write-Host 'Refreshing the container host alias for the current WSL address...'
  & $docker rm -f locallead-n8n 1>$null 2>$null | Out-Null
  & $docker run -d --name locallead-n8n --restart unless-stopped `
    --add-host "locallead.host:$bridgeHost" `
    -p 127.0.0.1:5678:5678 `
    -v locallead_n8n_data:/home/node/.n8n `
    -e GENERIC_TIMEZONE=Asia/Karachi `
    -e TZ=Asia/Karachi `
    -e N8N_HOST=localhost `
    -e N8N_PORT=5678 `
    -e N8N_PROTOCOL=http `
    -e N8N_WEBHOOK_URL=http://localhost:5678/ `
    -e N8N_SECURE_COOKIE=false `
    -e N8N_DIAGNOSTICS_ENABLED=false `
    -e N8N_VERSION_NOTIFICATIONS_ENABLED=false `
    docker.n8n.io/n8nio/n8n:latest 1>$null | Out-Null
  if ($LASTEXITCODE -ne 0) {
    Write-Host '[ERROR] Could not recreate the n8n container.' -ForegroundColor Red
    exit 1
  }
  Start-Sleep -Seconds 5
}

Write-Host ''
Write-Host 'n8n is ready: http://localhost:5678' -ForegroundColor Green
Write-Host "LocalLead bridge: http://${bridgeHost}:$bridgePort -> http://127.0.0.1:5000"
Write-Host 'Health check: http://localhost:5678/webhook/locallead-health'
Write-Host ''
Start-Process 'http://localhost:5678'