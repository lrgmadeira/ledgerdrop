#!/usr/bin/env bash
set -Eeuo pipefail
[[ $EUID -eq 0 ]] || exit 1
cd "$(dirname "$(realpath "$0")")/.."
shared=0
case "$#:$*" in
  0:) ;;
  1:--shared-proxy) shared=1 ;;
  *) echo "Usage: $0 [--shared-proxy]" >&2; exit 1 ;;
esac
if (( ! shared )) && { [[ -e /var/backups/bancagrid/.shared-proxy ]] || [[ -n $(ss -H -ltnp 'sport = :443 or sport = :80' | grep -v docker-proxy) ]]; }; then
  echo "Host proxy detected. Use --shared-proxy." >&2
  exit 1
fi
exec 9>/run/lock/bancagrid-deploy
flock -n 9 || { echo "Deployment or backup in progress" >&2; exit 1; }
[[ $(git branch --show-current) == main && -z $(git status --porcelain --untracked-files=normal) ]] || { echo "Expected clean main" >&2; exit 1; }
case "$(git remote get-url origin)" in
  https://github.com/lrgmadeira/ledgerdrop|https://github.com/lrgmadeira/ledgerdrop.git|git@github.com:lrgmadeira/ledgerdrop.git) ;;
  *) echo "Unexpected origin" >&2; exit 1 ;;
esac
git fetch origin main
git merge --ff-only origin/main
[[ $(git rev-parse HEAD) == "$(git rev-parse origin/main)" ]] || exit 1
source deploy/common.sh
compose config --quiet
if (( shared )); then
  source deploy/docker-install.sh
  verify_docker
  compose config --format json | python3 deploy/check-shared.py
  [[ $(compose config --images | grep -Fx "bancagrid-web:$release" | head -1) == "bancagrid-web:$release" ]] || exit 1
  # Only run images built off-host for this exact revision.
  for app in web extractor; do
    docker image inspect "bancagrid-$app:$release" >/dev/null || {
      echo "Missing release images for $release. See DEPLOY.md." >&2
      exit 1
    }
  done
  if [[ -n $(ss -H -ltn 'sport = :3001') && -z $(compose ps -q web) ]]; then
    echo "Port 3001 already in use" >&2
    exit 1
  fi
fi
compose run --rm --no-deps preflight
if (( ! shared )); then
  compose build --pull web extractor
  compose run --rm --no-deps caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
fi
compose up --no-build -d --wait --wait-timeout 180 db redis extractor
# The web startup command applies Drizzle migrations and synchronizes the catalog.
health=(--fail --silent --show-error --retry 12 --retry-delay 5 --retry-all-errors --max-time 10)
if (( shared )); then
  compose up --no-build -d --wait --wait-timeout 300 web worker watchdog
  curl "${health[@]}" --noproxy '*' http://127.0.0.1:3001/api/health
else
  compose up --no-build -d --wait --wait-timeout 300
  compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
  domain=$(compose exec -T caddy printenv DOMAIN)
  curl "${health[@]}" --resolve "$domain:443:127.0.0.1" "https://$domain/api/health"
fi
printf '17 2 * * * root /bin/bash %s/deploy/backup-db.sh\n' "$PWD" >"/etc/cron.d/$project-db"
chmod 0644 "/etc/cron.d/$project-db"
printf '\nBancaGrid %s healthy\n' "$(git rev-parse --short HEAD)"
