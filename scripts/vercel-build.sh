#!/bin/sh
# Build for wrapped.kurnaz.dev on Vercel (vercel.json buildCommand). The server runs as a Go function, billed only
# while it answers, and a Go function ships only its own binary: the programs for /dl are embedded in it.
set -eu
export CGO_ENABLED=0 GOFLAGS=-mod=vendor

# Programs for install.sh and install.ps1. Same targets and flags as .github/workflows/release.yml.
rm -rf dlbin
mkdir dlbin
for target in linux/amd64 linux/arm64 darwin/amd64 darwin/arm64 windows/amd64; do
  os=${target%/*}; arch=${target#*/}; out=dlbin/wrapped-$os-$arch
  if [ "$os" = windows ]; then out=$out.exe; fi
  GOOS=$os GOARCH=$arch go build -trimpath -ldflags="-s -w" -o "$out" .
done
(cd dlbin && sha256sum wrapped-* > SHA256SUMS)

# Vercel starts the server with no arguments, so its flags are baked in.
flags="-data /tmp/data -base-url https://wrapped.kurnaz.dev -legacy-url https://wrapped.kurnaz.cloud -ip-header CF-Connecting-IP,X-Real-IP"
GOOS=linux GOARCH=amd64 go build -tags embeddl -trimpath -ldflags="-s -w -X 'main.serverArgs=$flags'" \
  -o "${VERCEL_OUTPUT_FILE:-bin/wrapped}" .
