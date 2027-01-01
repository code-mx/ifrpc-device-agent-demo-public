param(
  [string]$BaseUrl = "http://127.0.0.1:8088",
  [switch]$SkipConfirmed
)

$ErrorActionPreference = "Stop"

function Invoke-Mcp($Method, $Params = @{}) {
  $payload = @{ jsonrpc = "2.0"; id = [int](Get-Random -Minimum 1 -Maximum 1000000); method = $Method; params = $Params } | ConvertTo-Json -Depth 32 -Compress
  Invoke-RestMethod -Method Post -Uri "$BaseUrl/api/mcp" -ContentType "application/json" -Body $payload
}

$health = Invoke-RestMethod -Method Get -Uri "$BaseUrl/health"
if (-not $health.ok) { throw "health check failed" }

$manifest = Invoke-RestMethod -Method Get -Uri "$BaseUrl/api/agent/manifest"
if (-not $manifest.tools -or $manifest.tools.Count -lt 5) { throw "manifest tools too small" }
$native = @($manifest.tools | Where-Object { $_.metadata.'source.runtime' -or $_.metadata.'source.node' }).Count
if ($native -lt 5) { throw "manifest does not look like native ifrpc output" }

$tools = Invoke-Mcp "tools/list"
if (-not $tools.result.tools -or $tools.result.tools.Count -lt 5) { throw "tools/list failed" }

$query = Invoke-Mcp "tools/call" @{ name = "monitor.objects.query"; arguments = @{ labelSelector = "site=shanghai-east,line=line-3" } }
if (-not $query.result) { throw "monitor.objects.query did not return result" }

$blocked = Invoke-Mcp "tools/call" @{ name = "devices.apply_config_patch"; arguments = @{ device_id = "gateway-east-01"; patch = @{ mqtt_keepalive_sec = 45 } } }
$blockedJson = $blocked | ConvertTo-Json -Depth 32
if ($blockedJson -notmatch "confirmation_required") { throw "expected confirmation_required, got $blockedJson" }

if (-not $SkipConfirmed) {
  $confirmed = Invoke-Mcp "tools/call" @{ name = "devices.apply_config_patch"; arguments = @{ device_id = "gateway-east-01"; patch = @{ mqtt_keepalive_sec = 45; session_expire_sec = 120 }; confirmed = $true } }
  $confirmedJson = $confirmed | ConvertTo-Json -Depth 32
  if ($confirmedJson -notmatch '"changed"\s*:\s*true|changed') { throw "confirmed call did not change state: $confirmedJson" }
}

Write-Host (@{ ok = $true; baseUrl = $BaseUrl; tools = $manifest.tools.Count; nativeTools = $native } | ConvertTo-Json -Compress) -ForegroundColor Green
