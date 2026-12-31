#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."

case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) target=aarch64-apple-darwin; set -- --config src-tauri/tauri.macos-aarch64.conf.json ;;
  Darwin-x86_64) target=x86_64-apple-darwin; set -- ;;
  *) echo 'Run this script on a Mac.' >&2; exit 1 ;;
esac

bash src-tauri/scripts/prepare-yunet.sh

RUSTUP_TOOLCHAIN=$(awk -F'"' '/^channel = / { print $2 }' src-tauri/rust-toolchain.toml)
export RUSTUP_TOOLCHAIN
rustup toolchain install "$RUSTUP_TOOLCHAIN" --profile minimal --target "$target"
npm ci
npm run typecheck
npm run tauri -- build --target "$target" --bundles app,dmg "$@"
