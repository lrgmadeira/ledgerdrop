# SaldoDrop deployment

The production origin is https://saldodrop.com. Use support@saldodrop.com for customer enquiries and verify noreply@saldodrop.com with your mail provider. The Git remote retains its original name.

Use the dedicated setup below for a **fresh Ubuntu 24.04 VPS**. If the machine already runs a proxy, skip the dedicated setup and use the [shared host guide](#shared-ubuntu-2404-host-with-timi-hq).

## Dedicated Ubuntu 24.04

Use a dedicated Ubuntu 22.04 or 24.04 host with key-based SSH on TCP 22 and provider console access. Set the A record for `saldodrop.com` to the server IPv4 address and point `www` to `saldodrop.com` with a CNAME. Confirm both names resolve before deploying. Set AAAA only for working IPv6. Allow TCP 22, 80 and 443 and optional UDP 443 in the provider firewall. Keep the SSH session open until a second login succeeds. Docker can bypass UFW for published ports. Only Caddy publishes ports here.

```bash
sudo -i
apt-get update && apt-get install -y git
git clone --branch main https://github.com/lrgmadeira/ledgerdrop.git /opt/saldodrop
cd /opt/saldodrop
bash deploy/vps-setup.sh
test -e .env.production || install -m 600 .env.production.example .env.production
```

Setup installs Docker Engine, Compose, UFW, fail2ban, unattended security updates, age and cron. Review conflicting UFW rules if it stops. Disable or encrypt swap and disable core dumps. Drain in-flight jobs before maintenance. Files live in a shared 1 GiB tmpfs with a 30-minute lifetime. Exclude it from snapshots. For existing installations check the [legacy storage notes](README.md) before upgrading.

## Configure production

Edit the root-owned, mode 0600 `/opt/saldodrop/.env.production` locally. Keep credentials out of shell history. Single-quote values containing special characters. Never source this file, print expanded Compose configuration or copy it to Git.

For upgrades keep the original checkout path, database credentials and project volumes. Use that path in the commands below. Drain pending jobs before changing images. No migrations need renaming. Older Stripe webhook metadata and API keys remain accepted. Confirm the new public domain, webhook destination, return URLs, mail verification and Ads conversion name before switching traffic.

1. Set `DOMAIN=saldodrop.com` and both `APP_URL` and `NEXT_PUBLIC_APP_URL` to `https://saldodrop.com` without a trailing slash. Generate three independent values with `openssl rand -hex 32` for the session, extractor and PostgreSQL secrets. With default DB names set `DATABASE_URL` to `postgresql://saldodrop:PASSWORD@db:5432/saldodrop` using the actual password.
2. On a separate trusted machine run `age-keygen -o saldodrop-backup.key`. Preserve the private key offline. Put only its public recipient on a single unquoted line starting `BACKUP_AGE_RECIPIENT=age1`.
3. Configure a live Stripe secret and four live EUR price IDs. PACK_50 and PACK_250 are €9 and €24 once. PRO_MONTHLY and ACCOUNTANT_MONTHLY are €29 and €79 monthly. Configure Stripe Tax, registrations, price tax behavior, product tax codes and Customer Portal invoice history, cancellation and payment updates. Disable portal plan switching.
4. Register the live snapshot webhook at `https://saldodrop.com/api/webhooks/stripe` using API version `2026-12-16.endive`. Subscribe to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `invoice.paid`, `customer.subscription.deleted`, `refund.created` and `refund.updated`. Copy the endpoint signing secret into `STRIPE_WEBHOOK_SECRET`. Check delivery after deployment.
5. Set the OpenAI project key, current `USD_TO_EUR`, verified `MAIL_FROM=noreply@saldodrop.com` address and exactly one of Resend or authenticated TLS SMTP. Verify model rates and Stripe fees. For other models configure both request aliases and returned IDs in `LLM_PRICING_NANO_USD` as described in [README](README.md). Set `MODEL_CONTEXT_LIMIT` at least as high as either model's maximum.
6. Keep Pilot Mode enabled and the price experiment disabled initially. Configure the Telegram bot token and chat ID. Choose `TELEGRAM_LOCALE` from `en` (default), `pt`, `es`, `fr`, `de`, `it`, `nl` or `pl` and test delivery before accepting traffic. Without them no messages are sent. Keep read-only report credentials in the operator shell only.

## Dedicated host deployment only

Once configured, run this single command for each release after checking CI for main.

```bash
sudo bash /opt/saldodrop/deploy/deploy.sh
```

It fast-forwards clean main, checks the merged configuration, validates settings without provider calls, builds the images, validates Caddy and starts the stack. Web applies Drizzle migrations and syncs the catalog before listening. The script waits for health checks, reloads Caddy, checks the public certificate, `/api/health` and the www redirect through loopback and installs the daily backup schedule. Allow time for Let's Encrypt issuance. Check HTTP redirection and `https://saldodrop.com/api/health` from outside the VPS too. Test login, a synthetic preview, paid unlock and deletion before opening traffic. A configuration check cannot authenticate external credentials.

For diagnostics as root run `source /opt/saldodrop/deploy/common.sh` then `compose ps -a`. Inspect service logs privately. If a release fails, keep traffic paused, correct the settings or revert the change on main and redeploy. Check migration compatibility first. Never remove the data volumes to fix startup.

## Backup and recovery

Run `sudo bash /opt/saldodrop/deploy/backup-db.sh` after first deployment and before upgrades. Cron runs it daily at 02:17 host time. The script streams a compressed PostgreSQL custom dump through age and rotates completed files in `/var/backups/saldodrop` after 14 days. PostgreSQL holds sensitive customer and billing metadata. Raw financial documents stay out of PostgreSQL. Monitor backup freshness, replicate encrypted files off-site and regularly verify a restore on an isolated host with an empty database.

```bash
set -o pipefail
age -d -i saldodrop-backup.key saldodrop-YYYY-MM-DD.dump.age | pg_restore --no-owner --no-acl --exit-on-error -d saldodrop_restore
```

Before switching to a restored database reconcile Stripe events, queued jobs and credits. The dump excludes Redis, temporary files, API spend reservations and deployment secrets.

## Pre-Ads benchmark

Use an approved, private workstation with Python 3.12. This calls the configured OpenAI models and sends statement text or rendered pages, incurring real charges. Use authorized data, a separate capped project and an encrypted, unsynced folder. Never commit input, references or exports. Inject `OPENAI_API_KEY`, the production models and pricing into the process environment. Set the Telegram pair for immediate critical alerts.

Pair each PDF in one flat directory with exactly one UTF-8 file of the same stem, either a JSON array or comma/semicolon CSV with these fields. Use one-based page and transaction row within each page, ISO or DD/MM/YYYY dates, signed decimal amounts and nullable balances. Optional `sign` accepts +, - or 0.

```csv
page;row;date;amount;balance
1;1;08/01/2026;-12,50;987,50
1;2;09/01/2026;2,50;990,00
```

From repository root, using an absolute path for the private directory if outside the checkout, run

```bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r extractor/requirements.txt
npm --prefix web run benchmark -- ../benchmark_data
# Equivalent Python invocation from extractor/
# python -m scripts.benchmark_statements ../benchmark_data
```

Paths resolve from `extractor/`. Output uses document numbers in sorted filename order. Pages lacking usable native text count as scanned. The gate requires scored rows in both groups, at least 99% native and 97% scanned accuracy across date, amount magnitude, sign and balance, at least 98% document completion and zero unflagged critical errors. Missing or extra rows lose four fields. A warning must cover the affected row and field. Page cost percentiles are nearest-rank USD from metered calls including Vision retries. Investigate failed documents and reconcile provider charges separately. Exit 0 means GO, 1 means NO-GO and 2 means invalid input. Keep campaigns paused until representative data passes.

## Pilot controls

- Start with the allowed banks and locales in the template. Verify the pilot sitemap and paused Ads export. Set budgets and a total stop at the advertising provider before enabling any campaigns. SaldoDrop cannot pause campaigns already imported into Google Ads.
- Supply all dated pilot spend in `AD_SPEND_JSON` to the watchdog, Ads exporter and report. For example, use `[{"date":"2026-03-01","country":"PT","bank":"revolut","campaign":"sd-pt-pt","adSpendCents":5000,"clicks":30}]`. Refresh this input and redeploy on updates. Retain the full history. The €300 pilot cap triggers alerts and blocks new pilot exports based on supplied spend. CAC alerts require both 30 clicks and €50 per group by default. Imported click counts take precedence over observed click IDs. Absolute limits bypass sample gates.
- Production reserves worst-case API costs in a persistent per-UTC-day budget before each call. The default cap is €10. Unknown usage retains its reservation. Keep pricing and FX current and set provider limits too. External tools like the workstation benchmark have separate spend.
- A database notification wakes the watchdog on critical, privacy, purge or budget incidents. The periodic check retries outstanding notifications. Investigate immediately, pause intake for privacy failures and verify removal. Use external uptime monitoring for host outages.
- For the optional price test create a distinct live one-time EUR price, set `STRIPE_PRICE_PACK_50_VARIANT_B`, set `PACK_50_VARIANT_B_PRICE_EUR` between 12 and 15 and enable `PRICE_EXPERIMENT_ENABLED=true`. Redeploy. A first-party cookie assigns €9 control or variant B for 30 days. Review cookie disclosure and consent before launch. Run `pnpm ads:report --variants` from web with read-only `REPORT_DATABASE_URL`, FX, fee and spend settings. Compare net contribution per distinct consented visitor. Shared campaign expenses use click shares with page views as fallback. Check missing cost flags before drawing conclusions. Disable and redeploy to stop assignment.

## Shared Ubuntu 24.04 host with TIMI HQ

Choose this path when `timi-hq-edge-proxy.service` owns TCP 80/443. Keep the existing proxy and UFW rules. **Never run the dedicated host setup or a plain Compose up on this server.** The three-file configuration applies the shared overlay last. It excludes the Caddy service and clears its port bindings. Only web publishes TCP 127.0.0.1:3001. PostgreSQL, Redis and the extractor use the project network.

### 1. Prepare once

Use a maintenance window, a current backup of the existing project and provider console access. Verify 3001 is free, check available RAM, disk, active cron and the existing sites before and after setup. Ensure Git and Python 3 are present. From a root shell on the host run

```bash
git clone --branch main https://github.com/lrgmadeira/ledgerdrop.git /opt/saldodrop
cd /opt/saldodrop
bash deploy/shared-vps-setup.sh
test -e .env.production || install -m 600 .env.production.example .env.production
```

Complete [production configuration](#configure-production) before starting containers. The setup script installs missing Docker and Compose components and backup utilities. It refuses package removals and proposed upgrades. It issues no UFW, reverse proxy or other host service commands. Installing Docker starts its own services and creates networking rules. [Docker can bypass UFW for published ports](https://docs.docker.com/engine/network/packet-filtering-firewalls/). Use [Docker Engine 28 or newer](https://docs.docker.com/engine/network/port-publishing/) and [Compose 2.24.4 or newer](https://docs.docker.com/reference/compose-file/merge/). Do not expose port 3001 externally.

Leave swap off by default. On an encrypted filesystem only, `bash deploy/shared-vps-setup.sh --with-swap` can create and activate a private 2 GiB /saldodrop.swap when no swap is active. It leaves fstab unchanged. Activation lasts until reboot. [Equal memory and swap limits](https://docs.docker.com/engine/containers/resource_constraints/) keep SaldoDrop containers from swapping. Disable core dumps and exclude the volatile job store from backups.

### 2. Build away from the shared host

Use a trusted Linux builder with Docker and the same CPU architecture as the VPS. Run in a clean checkout of the exact main commit approved by CI. No production secrets are needed.

```bash
set -eo pipefail
bash deploy/build-shared.sh
rev=$(git rev-parse HEAD)
docker save "saldodrop-web:$rev" "saldodrop-extractor:$rev" | gzip >"/tmp/saldodrop-$rev.tar.gz"
sha256sum "/tmp/saldodrop-$rev.tar.gz"
```

Transfer the archive privately to the server, compare its checksum with the builder output and use `docker load` only with verified images. Keep the previous pair for recovery. No application image is built on the VPS. For each release, replace REVISION with the full verified commit ID.

```bash
docker load -i /root/saldodrop-REVISION.tar.gz
bash /opt/saldodrop/deploy/deploy.sh --shared-proxy
```

The deploy command fetches main, checks the merged configuration, requires matching local images and validates credentials structurally. If main advanced, build its new revision before retrying. Web applies Drizzle migrations. The script waits for service health, tests `http://127.0.0.1:3001/api/health` and schedules the database backup. It never calls host Caddy. For shared diagnostics as root set `shared=1` before sourcing `/opt/saldodrop/deploy/common.sh`, then use `compose ps -a`. Avoid printing resolved Compose configuration.

The combined limits are 2,976 MiB and 1.45 vCPUs including the short-lived preflight. There is one conversion worker slot, one extractor process and a 256 MiB temporary document volume. These are container ceilings. Docker overhead and other host processes need headroom. Check host responsiveness, OOM events and queue delay under a small synthetic workload before accepting traffic. Stop rollout if TIMI HQ latency increases. Keep API and ad caps active.

### 3. Add the SaldoDrop sites to the host proxy manually

Point A records for the apex and www at the VPS. Add AAAA only for functional IPv6. Confirm both hostnames are unused in the existing configuration. Identify the actual Caddy binary, service user, working directory, configuration path, adapter and reload support for `timi-hq-edge-proxy.service`. Do not assume the standard caddy.service or /etc/caddy/Caddyfile. If it uses JSON, a generated file or an external controller, stop and integrate through its owner. Do not overwrite that configuration.

For a Caddyfile, in a root shell set `CFG` and `CADDY` to the verified absolute paths. Back up the real file outside imported directories. Protect the backup because the host configuration may contain secrets. Include any files that you intend to edit in the backup.

```bash
set -eu
umask 077
backup=$(mktemp -d /root/saldodrop-proxy.XXXXXXXX)
cp -pL -- "${CFG:?set the active Caddyfile path}" "$backup/Caddyfile"
"${CADDY:?set the Caddy binary path}" validate --config "$CFG" --adapter caddyfile
```

Copy [Caddyfile.shared-snippet](deploy/Caddyfile.shared-snippet) to a stable, read-only path accessible to the service outside the Git checkout and outside import globs. Add one top-level `import` for that absolute path. Alternatively append its two site blocks once. Keep all existing directives intact. The snippet redirects www to the apex, preserves the request URI and sends requests to loopback. The [request body limit](https://caddyserver.com/docs/caddyfile/directives/request_body) for conversions is 20 MB for the whole multipart upload including all PDFs and form overhead. Split larger batches. Other requests are limited to 1 MiB.

Validate the **entire merged configuration** again using the real binary and the service's environment, permissions and working directory. Check for warnings and domain conflicts. Only after a successful validation and explicit operator approval, use the existing service's supported graceful reload procedure. The commands below assume the unit supports reload.

```bash
"$CADDY" validate --config "$CFG" --adapter caddyfile
systemctl reload timi-hq-edge-proxy.service
curl -fsS https://saldodrop.com/api/health
curl -sSI https://www.saldodrop.com/pt
```

Verify the redirect location, TLS and existing TIMI HQ routes including authentication. On failure restore the backup with `cp -p -- "$backup/Caddyfile" "$CFG"`, validate it again and gracefully reload the known-good configuration. Never restart the proxy as a fallback. App updates do not need a proxy reload.
