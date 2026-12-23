#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
[[ $EUID -eq 0 ]] || { echo "Run with sudo" >&2; exit 1; }
cd /opt/ledgerdrop
[[ -f .env.production && ! -L .env.production ]] || { echo "Missing .env.production" >&2; exit 1; }
[[ $(stat -c '%u:%a' .env.production) == 0:600 ]] || { echo "Require root ownership and mode 600 on .env.production" >&2; exit 1; }
# Use only the validated env file for interpolation. Never source it as shell code.
compose() {
  env -i PATH="$PATH" HOME="$HOME" docker compose --env-file .env.production -f docker-compose.yml -f docker-compose.prod.yml "$@"
}
