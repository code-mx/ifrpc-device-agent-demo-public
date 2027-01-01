param(
  [string]$IFRPC_ROOT = "../ifrpc",
  [string]$BuildDir = "",
  [string]$Config = "Release"
)

$ErrorActionPreference = "Stop"
$repo = Resolve-Path (Join-Path $PSScriptRoot "..")
if (-not $BuildDir) { $BuildDir = Join-Path $repo "build/native-cpp" }

cmake -S (Join-Path $repo "native/cpp-device-system") -B $BuildDir "-DIFRPC_ROOT=$IFRPC_ROOT" "-DCMAKE_BUILD_TYPE=$Config"
if ($LASTEXITCODE -ne 0) { throw "cmake configure failed for native C++" }
cmake --build $BuildDir --config $Config -j
if ($LASTEXITCODE -ne 0) { throw "cmake build failed for native C++" }
Write-Host "native C++ build complete: $BuildDir" -ForegroundColor Green
