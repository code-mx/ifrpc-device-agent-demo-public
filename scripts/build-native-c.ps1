param(
  [string]$IFRPC_C_ROOT = "../ifrpc-c",
  [string]$BuildDir = "",
  [string]$Config = "Release"
)

$ErrorActionPreference = "Stop"
$repo = Resolve-Path (Join-Path $PSScriptRoot "..")
if (-not $BuildDir) { $BuildDir = Join-Path $repo "build/native-c" }

cmake -S (Join-Path $repo "native/c-device-edge") -B $BuildDir "-DIFRPC_C_ROOT=$IFRPC_C_ROOT" "-DCMAKE_BUILD_TYPE=$Config"
if ($LASTEXITCODE -ne 0) { throw "cmake configure failed for native C edge" }
cmake --build $BuildDir --config $Config -j
if ($LASTEXITCODE -ne 0) { throw "cmake build failed for native C edge" }
Write-Host "native C edge build complete: $BuildDir" -ForegroundColor Green
