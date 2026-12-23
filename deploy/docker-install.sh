#!/usr/bin/env bash
# Ubuntu only. Call after apt-get update and installation of curl and CA certificates.
install_docker() {
  local packages=() key=/etc/apt/keyrings/saldodrop-docker.asc
  if ! command -v docker >/dev/null; then
    packages=(docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin)
  elif ! docker compose version >/dev/null 2>&1; then
    if dpkg-query -W -f='${db:Status-Status}' docker.io 2>/dev/null | grep -qx installed; then
      packages=(docker-compose-v2)
    else
      packages=(docker-compose-plugin)
    fi
  else
    return 0
  fi
  if [[ " ${packages[*]} " == *" docker-ce "* ]]; then
    if ! LC_ALL=C apt-cache policy docker-ce | grep -Eq 'Candidate: [0-9]'; then
      install -d -m 0755 /etc/apt/keyrings
      curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o "$key"
      chmod 0644 "$key"
      cat >/etc/apt/sources.list.d/saldodrop-docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $VERSION_CODENAME
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: $key
EOF
      apt-get update
    fi
  fi
  install_packages "${packages[@]}"
}

verify_docker() {
  local version compose_version
  version=$(docker version --format '{{.Server.Version}}')
  compose_version=$(docker compose version --short)
  [[ ${version%%.*} -ge 28 ]] || { echo "Shared mode requires Docker Engine 28+ for loopback isolation" >&2; return 1; }
  [[ $(printf '%s\n' 2.24.4 "${compose_version#v}" | sort -V | head -1) == 2.24.4 ]] || {
    echo "Docker Compose 2.24.4 or newer is required" >&2; return 1
  }
}
# Detect an existing proxy before making changes. Docker may already own the
# ports on repeat deployments of the same dedicated stack.
check_dedicated_host() {
  local listeners
  listeners=$(ss -H -ltunp '( sport = :443 or sport = :80 )')
  if [[ -e /var/backups/saldodrop/.shared-proxy || -e /var/backups/bancagrid/.shared-proxy ]] ||
    grep -vE 'docker-proxy|^$' <<<"$listeners" >/dev/null; then
    echo "Host proxy detected. Dedicated setup is unsafe here." >&2
    return 1
  fi
}
