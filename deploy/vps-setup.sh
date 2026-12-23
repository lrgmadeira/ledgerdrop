#!/usr/bin/env bash
# Run as root on a dedicated Ubuntu host with SSH on TCP 22.
set -Eeuo pipefail
[[ $EUID -eq 0 ]] || { echo "Run with sudo" >&2; exit 1; }
. /etc/os-release
[[ $ID == ubuntu && ( $VERSION_ID == 22.04 || $VERSION_ID == 24.04 ) ]] || exit 1
if [[ -n ${SSH_CONNECTION:-} && ${SSH_CONNECTION##* } != 22 ]]; then
  echo "This firewall profile requires SSH on TCP 22" >&2
  exit 1
fi
ss -H -ltn 'sport = :22' | grep -q . || { echo "SSH must be listening on port 22" >&2; exit 1; }
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl git ufw fail2ban unattended-upgrades age cron
install -d -m 0755 /etc/apt/keyrings /opt/ledgerdrop
install -d -m 0700 /var/backups/ledgerdrop
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod 0644 /etc/apt/keyrings/docker.asc
cat >/etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $VERSION_CODENAME
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
# Never erase existing host rules or lock out an administrator.
if ufw show added | grep '^ufw ' | grep -Ev '^ufw allow (22/tcp|80/tcp|443/tcp|443/udp)$'; then
  echo "Existing UFW rules outside the dedicated VPS profile. Review them before continuing." >&2
  exit 1
fi
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw default deny incoming
ufw default allow outgoing
ufw --force enable
cat >/etc/fail2ban/jail.d/ledgerdrop.local <<'EOF'
[sshd]
enabled = true
backend = systemd
port = 22
maxretry = 5
findtime = 10m
bantime = 1h
EOF
cat >/etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
EOF
systemctl enable --now docker cron fail2ban unattended-upgrades apt-daily.timer apt-daily-upgrade.timer
systemctl restart fail2ban
docker compose version
ufw status verbose
