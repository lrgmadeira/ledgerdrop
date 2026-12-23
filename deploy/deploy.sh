#!/usr/bin/env bash
set -Eeuo pipefail
cd /opt/ledgerdrop
[[ $EUID -eq 0 ]] || exit 1
exec 9>/run/lock/ledgerdrop-deploy
flock -n 9 || { echo "Deployment or backup in progress" >&2; exit 1; }
[[ $(git branch --show-current) == main && -z $(git status --porcelain --untracked-files=normal) ]] || { echo "Expected clean main" >&2; exit 1; }
case "$(git remote get-url origin)" in
  https://github.com/lrgmadeira/ledgerdrop|https://github.com/lrgmadeira/ledgerdrop.git|git@github.com:lrgmadeira/ledgerdrop.git) ;;
  *) echo "Unexpected origin" >&2; exit 1 ;;
esac
git fetch origin main
git merge --ff-only origin/main
[[ $(git rev-parse HEAD) == "$(git rev-parse origin/main)" ]] || exit 1
# shellcheck source=deploy/common.sh
source deploy/common.sh
compose config --quiet
compose run --rm --no-deps preflight
compose build --pull web extractor
compose run --rm --no-deps caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
compose up -d --wait --wait-timeout 180 db redis extractor
# The web startup command applies Drizzle migrations and synchronizes the catalog.
compose up -d --wait --wait-timeout 300
compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
domain=$(compose exec -T caddy printenv DOMAIN)
curl --fail --silent --show-error --retry 12 --retry-delay 5 --retry-all-errors --max-time 10 \
  --resolve "$domain:443:127.0.0.1" "https://$domain/api/health"
printf '%s\n' '17 2 * * * root /bin/bash /opt/ledgerdrop/deploy/backup-db.sh' >/etc/cron.d/ledgerdrop-db
chmod 0644 /etc/cron.d/ledgerdrop-db
printf '\nLedgerDrop %s healthy\n' "$(git rev-parse --short HEAD)"
