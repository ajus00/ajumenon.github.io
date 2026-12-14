#!/usr/bin/env bash
# Build the desktop program for all systems into ../dist/release (run python3 build.py first).
set -euo pipefail
cd "$(dirname "$0")"
V=$(python3 -c "import json;print(json.load(open('../project.json'))['version'])")
OUT=../dist/release
mkdir -p "$OUT"
LD="-s -w -X main.version=$V"
GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "$LD -H windowsgui" -o "$OUT/ShearCuttingFEMLab-windows-x64.exe" .
GOOS=windows GOARCH=arm64 go build -trimpath -ldflags "$LD -H windowsgui" -o "$OUT/ShearCuttingFEMLab-windows-arm64.exe" .
GOOS=darwin  GOARCH=arm64 go build -trimpath -ldflags "$LD" -o "$OUT/ShearCuttingFEMLab-macos-arm64" .
GOOS=darwin  GOARCH=amd64 go build -trimpath -ldflags "$LD" -o "$OUT/ShearCuttingFEMLab-macos-x64" .
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags "$LD" -o "$OUT/ShearCuttingFEMLab-linux-x64" .
ls -la "$OUT"
