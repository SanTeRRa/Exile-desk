# Builds the Windows x64 release and writes dist/ExileDesk-Rust-win-x64.zip with a SHA-256 file.
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
cargo test --release --locked
if ($LASTEXITCODE) { exit $LASTEXITCODE }
cargo build --release --locked
if ($LASTEXITCODE) { exit $LASTEXITCODE }
cargo build --release --locked --manifest-path route-timer/Cargo.toml
if ($LASTEXITCODE) { exit $LASTEXITCODE }

$stage = Join-Path 'dist' 'ExileDesk'
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Path $stage | Out-Null
Copy-Item 'target/release/spike-tauri.exe' (Join-Path $stage 'ExileDesk-Rust.exe')
Copy-Item 'route-timer/target/release/spike-win32-d2d.exe' (Join-Path $stage 'ExileDesk-RouteTimer.exe')
Copy-Item 'route-timer/target/release/spike-win32-d2d.exe' 'target/release/ExileDesk-RouteTimer.exe'
if (Test-Path 'target/release/WebView2Loader.dll') { Copy-Item 'target/release/WebView2Loader.dll' $stage }
Copy-Item 'README.md', 'src/craft-data/POE-CRAFT-LICENSE.txt', 'ui/campaign-maps/LICENSE.md' $stage

$zip = Join-Path 'dist' 'ExileDesk-Rust-win-x64.zip'
if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zip
$hash = (Get-FileHash $zip -Algorithm SHA256).Hash
"$hash  ExileDesk-Rust-win-x64.zip" | Set-Content (Join-Path 'dist' 'ExileDesk-Rust-win-x64.zip.sha256') -Encoding ascii
"{0}  {1:N1} MiB" -f $hash, ((Get-Item $zip).Length / 1MB)
