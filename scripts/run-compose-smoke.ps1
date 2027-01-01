param(
  [string]$BaseUrl = "http://127.0.0.1:8088",
  [int]$TimeoutSeconds = 90
)

$ErrorActionPreference = "Stop"

$deadline = (Get-Date).AddSeconds($TimeoutSeconds)
while ($true) {
  try {
    $health = Invoke-RestMethod -Method Get -Uri "$BaseUrl/health" -TimeoutSec 3
    if ($health.ok) { break }
  } catch {
    if ((Get-Date) -gt $deadline) { throw "gateway health not ready: $($_.Exception.Message)" }
    Start-Sleep -Seconds 2
  }
}

$business = Invoke-WebRequest -Method Get -Uri "$BaseUrl/business/" -UseBasicParsing
if ($business.Content -notmatch "ifrpc") { throw "business page does not contain ifrpc" }

$cascade = Invoke-RestMethod -Method Get -Uri "$BaseUrl/api/cascade/nodes"
if (-not $cascade.node -and -not $cascade.root) { throw "cascade nodes route failed" }
if ($cascade.children -and $cascade.children.Count -lt 2) { throw "cascade children are incomplete" }

& (Join-Path $PSScriptRoot "curl-mcp-smoke.ps1") -BaseUrl $BaseUrl
Write-Host "compose smoke complete for $BaseUrl" -ForegroundColor Green
