#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."

case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) target=aarch64-apple-darwin; set -- --config src-tauri/tauri.macos-aarch64.conf.json ;;
  Darwin-x86_64) target=x86_64-apple-darwin; set -- ;;
  *) echo 'Run this script on a Mac.' >&2; exit 1 ;;
esac

model=face_detection_yunet_2023mar.onnx
dest="src-tauri/resources/$model"
sha=8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4

if [[ ! -f "$dest" ]]; then
  tmp=$(mktemp)
  trap 'rm -f "$tmp"' EXIT
  curl -fLsS --retry 3 "https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_detection_yunet/$model" -o "$tmp"
  echo "$sha  $tmp" | shasum -a 256 -c -
  install -m 644 "$tmp" "$dest"
fi
echo "$sha  $dest" | shasum -a 256 -c -

RUSTUP_TOOLCHAIN=$(awk -F'"' '/^channel = / { print $2 }' src-tauri/rust-toolchain.toml)
export RUSTUP_TOOLCHAIN
rustup toolchain install "$RUSTUP_TOOLCHAIN" --profile minimal --target "$target"
npm ci
npm run typecheck
npm run tauri -- build --target "$target" --bundles app,dmg "$@"
