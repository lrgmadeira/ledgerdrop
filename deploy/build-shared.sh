#!/usr/bin/env bash
# Build the release on a separate Linux machine matching the target architecture.
set -Eeuo pipefail
cd "$(dirname "$(realpath "$0")")/.."
[[ -z $(git status --porcelain) ]] || { echo "Expected clean checkout" >&2; exit 1; }
release=$(git rev-parse HEAD)
docker build --pull --build-arg NEXT_PUBLIC_APP_URL=https://saldodrop.com -t "saldodrop-web:$release" web
docker build --pull -t "saldodrop-extractor:$release" extractor
echo "Built SaldoDrop images for $release"
