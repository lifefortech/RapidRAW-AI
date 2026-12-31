$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (Test-Path -LiteralPath 'target\cargo\bin\cargo.exe') {
    $env:CARGO_HOME = "$PWD\target\cargo"
    $env:RUSTUP_HOME = "$PWD\target\rustup"
    $env:Path = "$env:CARGO_HOME\bin;$env:Path"
}
if (Test-Path -LiteralPath 'target\runtime') {
    $env:RAPIDRAW_RUNTIME_DIR = "$PWD\target\runtime"
}
$env:CARGO_PROFILE_RELEASE_LTO = 'false'
$env:CARGO_PROFILE_RELEASE_CODEGEN_UNITS = '16'
if (!(Test-Path -LiteralPath 'node_modules\.bin\vite.cmd')) {
    npm.cmd ci --no-fund --no-audit
    if ($LASTEXITCODE) { throw 'npm ci failed' }
}
npm.cmd run typecheck
if ($LASTEXITCODE) { throw 'TypeScript failed' }
npm.cmd run build
if ($LASTEXITCODE) { throw 'Vite failed' }
cargo build --locked --release --features tauri/custom-protocol --manifest-path src-tauri/Cargo.toml
if ($LASTEXITCODE) { throw 'RapidRAW build failed' }
New-Item -ItemType Directory -Force -Path out | Out-Null
Copy-Item -LiteralPath src-tauri\resources,src-tauri\lensfun_db -Destination out -Recurse -Force
$meter = '..\NikonApp\ai\models\face_detection_yunet_2023mar.onnx'
if (Test-Path -LiteralPath $meter -PathType Leaf) {
    Copy-Item -LiteralPath $meter -Destination out\resources -Force
}
Copy-Item -LiteralPath src-tauri\target\release\RapidRAW.exe,LICENSE,AITools.md -Destination out -Force
Get-Item -LiteralPath out\RapidRAW.exe,out\resources\onnxruntime.dll,out\resources\DirectML.dll
