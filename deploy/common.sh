#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
unset DOCKER_CONTEXT
export DOCKER_HOST=unix:///var/run/docker.sock
[[ $EUID -eq 0 ]] || { echo "Run with sudo" >&2; exit 1; }
cd "$(dirname "$(realpath "${BASH_SOURCE[0]}")")/.."
[[ $PWD == /opt/saldodrop || $PWD == /opt/bancagrid || $PWD == /opt/ledgerdrop ]] || { echo "Unexpected project directory" >&2; exit 1; }
[[ -f .env.production && ! -L .env.production ]] || { echo "Missing .env.production" >&2; exit 1; }
[[ $(stat -c '%u:%a' .env.production) == 0:600 ]] || { echo "Require root ownership and mode 600 on .env.production" >&2; exit 1; }
# Existing dedicated installations retain their original Compose namespace and volumes.
project=${PWD##*/}
files=(-f docker-compose.yml -f docker-compose.prod.yml)
release=local
if [[ ${shared:-0} == 1 || -f /var/backups/$project/.shared-proxy ]]; then
  [[ $project == saldodrop || $project == bancagrid ]] || { echo "Shared mode requires /opt/saldodrop" >&2; exit 1; }
  files+=(-f deploy/docker-compose.shared-vps.yml)
  release=$(git rev-parse HEAD)
fi
# Recreate Caddy if a Git update replaces the bind-mounted file.
caddy_revision=$(sha256sum Caddyfile | cut -d' ' -f1)
compose() {
  env -i PATH="$PATH" HOME="$HOME" DOCKER_HOST="$DOCKER_HOST" CADDY_REVISION="$caddy_revision" SALDODROP_RELEASE="$release" docker compose -p "$project" --env-file .env.production "${files[@]}" "$@"
}
