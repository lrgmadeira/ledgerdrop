#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
unset DOCKER_CONTEXT
export DOCKER_HOST=unix:///var/run/docker.sock
[[ $EUID -eq 0 ]] || { echo "Run with sudo" >&2; exit 1; }
cd "$(dirname "$(realpath "${BASH_SOURCE[0]}")")/.."
[[ $PWD == /opt/bancagrid || $PWD == /opt/ledgerdrop ]] || { echo "Unexpected project directory" >&2; exit 1; }
[[ -f .env.production && ! -L .env.production ]] || { echo "Missing .env.production" >&2; exit 1; }
[[ $(stat -c '%u:%a' .env.production) == 0:600 ]] || { echo "Require root ownership and mode 600 on .env.production" >&2; exit 1; }
# Existing dedicated installations retain their original Compose namespace and volumes.
project=${PWD##*/}
files=(-f docker-compose.yml -f docker-compose.prod.yml)
release=local
if [[ ${shared:-0} == 1 || -f /var/backups/bancagrid/.shared-proxy ]]; then
  [[ $project == bancagrid ]] || { echo "Shared mode requires /opt/bancagrid" >&2; exit 1; }
  files+=(-f deploy/docker-compose.shared-vps.yml)
  release=$(git rev-parse HEAD)
fi
compose() {
  env -i PATH="$PATH" HOME="$HOME" DOCKER_HOST="$DOCKER_HOST" BANCAGRID_RELEASE="$release" docker compose -p "$project" --env-file .env.production "${files[@]}" "$@"
}
