#!/usr/bin/env bash
# Run only on a shared Ubuntu 24.04 host. No proxy, firewall or existing service management.
set -Eeuo pipefail
[[ $EUID -eq 0 ]] || { echo "Run with sudo" >&2; exit 1; }
[[ $# -eq 0 || ( $# -eq 1 && $1 == --with-swap ) ]] || { echo "Usage: $0 [--with-swap]" >&2; exit 1; }
. /etc/os-release
[[ $ID == ubuntu && $VERSION_ID == 24.04 ]] || { echo "Expected Ubuntu 24.04" >&2; exit 1; }
cd "$(dirname "$(realpath "$0")")"
source ./docker-install.sh
unset DOCKER_CONTEXT
export DOCKER_HOST=unix:///var/run/docker.sock
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=l NEEDRESTART_SUSPEND=1
# Refuse package transactions that would remove or upgrade another package.
install_packages() {
  local plan
  local options=(--no-install-recommends --no-upgrade --no-remove)
  plan=$(LC_ALL=C apt-get -s "${options[@]}" install "$@")
  if grep -Eq '^Inst [^ ]+ \[|^Remv ' <<<"$plan"; then
    echo "Host package changes required. Review separately before installation." >&2
    return 1
  fi
  apt-get -y "${options[@]}" install "$@"
}
for path in /opt/saldodrop /var/backups/saldodrop; do
  [[ ! -L $path ]] || { echo "Unexpected symlink" >&2; exit 1; }
  [[ -d $path ]] || install -d -m 0700 "$path"
done
touch /var/backups/saldodrop/.shared-proxy
if ! docker compose version >/dev/null 2>&1 || ! command -v age >/dev/null || ! command -v curl >/dev/null; then
  apt-get update
  install_packages ca-certificates curl age
  install_docker
fi
verify_docker

# Optional, non-persistent host swap. Use only on encrypted storage.
if [[ ${1:-} == --with-swap && $(awk '/^SwapTotal:/ {print $2}' /proc/meminfo) == 0 ]]; then
  swap=/saldodrop.swap
  [[ ! -e $swap && ! -L $swap ]] || { echo "Swap path already exists. Review it manually." >&2; exit 1; }
  [[ $(df -Pk / | awk 'NR==2 {print $4}') -gt 4194304 ]] || { echo "Insufficient disk space" >&2; exit 1; }
  umask 077
  dd if=/dev/zero of="$swap" bs=1M count=2048 oflag=excl status=none
  chmod 0600 "$swap"
  mkswap "$swap"
  swapon "$swap"
fi
echo "SaldoDrop shared host prerequisites verified"
