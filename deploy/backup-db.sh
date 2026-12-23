#!/usr/bin/env bash
set -Eeuo pipefail
cd /opt/ledgerdrop
# shellcheck source=deploy/common.sh
source deploy/common.sh
exec 9>/run/lock/ledgerdrop-deploy
flock -w 1800 9
recipient=$(sed -n 's/^BACKUP_AGE_RECIPIENT=//p' .env.production)
[[ $recipient =~ ^age1[023456789acdefghjklmnpqrstuvwxyz]{58}$ ]] || exit 1
directory=/var/backups/ledgerdrop
install -d -m 0700 "$directory"
tmp=$(mktemp "$directory/.backup.XXXXXXXX")
trap 'rm -f -- "$tmp"' EXIT
# Metadata contains account and billing data. Raw financial documents never enter Postgres.
compose exec -T db sh -ec 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -Z 9 --no-owner --no-acl' \
  | age --encrypt -r "$recipient" >"$tmp"
[[ -s $tmp ]]
mv -f -- "$tmp" "$directory/ledgerdrop-$(date -u +%F).dump.age"
find "$directory" -maxdepth 1 -type f -name 'ledgerdrop-????-??-??.dump.age' -mmin +20159 -delete
