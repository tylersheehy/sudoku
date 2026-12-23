# Compiles the engine to WebAssembly and copies it into shared/wasm/, where the extension loads it.
# Needs the Emscripten version in tools/emsdk-version.txt, plus CMake and Ninja on the PATH.
# Usage (from the project folder): powershell -ExecutionPolicy Bypass -File tools/build-wasm.ps1 -Emsdk C:\path\to\emsdk
# The files kept in git come from the "wasm" job on GitHub, which fails if they don't match the source.
param([string]$Emsdk = $env:EMSDK)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
if (-not $Emsdk) { throw 'Pass -Emsdk with the folder where emsdk is installed.' }
$want = (Get-Content "$PSScriptRoot/emsdk-version.txt" -Raw).Trim()
$env:EM_CONFIG = Join-Path $Emsdk '.emscripten'
$have = (Get-Content "$Emsdk/upstream/emscripten/emscripten-version.txt" -Raw).Trim().Trim('"')
if ($have -ne $want) { throw "Emscripten $want is needed, but $have is installed." }

$build = Join-Path $root 'build/wasm'
$toolchain = Join-Path $Emsdk 'upstream/emscripten/cmake/Modules/Platform/Emscripten.cmake'
cmake -S $root -B $build -G Ninja -DCMAKE_BUILD_TYPE=Release "-DCMAKE_TOOLCHAIN_FILE=$toolchain"
if ($LASTEXITCODE) { throw 'Configuring failed.' }
cmake --build $build --parallel
if ($LASTEXITCODE) { throw 'Building failed.' }
New-Item -ItemType Directory -Force "$root/shared/wasm" | Out-Null
Copy-Item "$build/sudoku.js", "$build/sudoku.wasm" "$root/shared/wasm/"
Get-ChildItem "$root/shared/wasm" | ForEach-Object { Write-Host "$($_.Name) $($_.Length) bytes" }
