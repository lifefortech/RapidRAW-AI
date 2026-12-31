#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
verify() {
  if command -v sha256sum >/dev/null; then
    sha256sum -c -
  else
    shasum -a 256 -c -
  fi
}

model=face_detection_yunet_2023mar.onnx
dest="src-tauri/resources/$model"
sha=8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4

if [[ ! -f "$dest" ]]; then
  tmp=$(mktemp)
  trap 'rm -f "$tmp"' EXIT
  curl -fLsS --retry 3 "https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_detection_yunet/$model" -o "$tmp"
  echo "$sha  $tmp" | verify
  cp "$tmp" "$dest"
fi
echo "$sha  $dest" | verify
