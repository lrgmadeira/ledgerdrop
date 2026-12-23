# LedgerDrop on one Ubuntu VPS

## Prepare the host once

Use a dedicated Ubuntu 22.04 or 24.04 host with key-based SSH on TCP 22 and provider console access. Point the domain's A record at the VPS. Set AAAA only for working IPv6. Allow TCP 22, 80 and 443 and optional UDP 443 in the provider firewall. Keep the SSH session open until a second login succeeds. Docker can bypass UFW for published ports. Only Caddy publishes ports here.

```bash
sudo -i
apt-get update && apt-get install -y git
git clone --branch main https://github.com/lrgmadeira/ledgerdrop.git /opt/ledgerdrop
cd /opt/ledgerdrop
bash deploy/vps-setup.sh
test -e .env.production || install -m 600 .env.production.example .env.production
```

Setup installs Docker Engine, Compose, UFW, fail2ban, unattended security updates, age and cron. Review conflicting UFW rules if it stops. Disable or encrypt swap and disable core dumps. Drain in-flight jobs before maintenance. Files live in a shared 1 GiB tmpfs with a 30-minute lifetime. Exclude it from snapshots. For existing installations check the [legacy storage notes](README.md) before upgrading.

## Configure production

Edit the root-owned, mode 0600 `/opt/ledgerdrop/.env.production` locally. Keep credentials out of shell history. Single-quote values containing special characters. Never source this file, print expanded Compose configuration or copy it to Git.

1. Set `DOMAIN` to the bare hostname and both URL variables to its HTTPS origin without a trailing slash. Generate three independent values with `openssl rand -hex 32` for the session, extractor and PostgreSQL secrets. With default DB names set `DATABASE_URL` to `postgresql://ledgerdrop:PASSWORD@db:5432/ledgerdrop` using the actual password.
2. On a separate trusted machine run `age-keygen -o ledgerdrop-backup.key`. Preserve the private key offline. Put only its public recipient on a single unquoted line starting `BACKUP_AGE_RECIPIENT=age1`.
3. Configure a live Stripe secret and four live EUR price IDs. PACK_50 and PACK_250 are €9 and €24 once. PRO_MONTHLY and ACCOUNTANT_MONTHLY are €29 and €79 monthly. Configure Stripe Tax, registrations, price tax behavior, product tax codes and Customer Portal invoice history, cancellation and payment updates. Disable portal plan switching.
4. Register the live snapshot webhook at `https://DOMAIN/api/webhooks/stripe` using API version `2026-12-16.endive`. Subscribe to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `invoice.paid`, `customer.subscription.deleted`, `refund.created` and `refund.updated`. Copy the endpoint signing secret into `STRIPE_WEBHOOK_SECRET`. Check delivery after deployment.
5. Set the OpenAI project key, current `USD_TO_EUR`, verified `MAIL_FROM` address and exactly one of Resend or authenticated TLS SMTP. Verify model rates and Stripe fees. For other models configure both request aliases and returned IDs in `LLM_PRICING_NANO_USD` as described in [README](README.md). Set `MODEL_CONTEXT_LIMIT` at least as high as either model's maximum.
6. Keep Pilot Mode enabled and the price experiment disabled initially. Configure both Telegram settings and test delivery before accepting traffic. Without them no messages are sent. Keep read-only report credentials in the operator shell only.

## Deploy and update

Once configured, run this single command for each release after checking CI for main.

```bash
sudo bash /opt/ledgerdrop/deploy/deploy.sh
```

It fast-forwards clean main, checks the merged configuration, validates settings without provider calls, builds the images, validates Caddy and starts the stack. Web applies Drizzle migrations and syncs the catalog before listening. The script waits for health checks, reloads Caddy, verifies the public certificate and health endpoint locally and installs the daily backup schedule. Allow time for Let's Encrypt issuance. Check HTTP redirection and `https://DOMAIN/api/health` from outside the VPS too. Test login, a synthetic preview, paid unlock and deletion before opening traffic. A configuration check cannot authenticate external credentials.

For diagnostics as root run `source /opt/ledgerdrop/deploy/common.sh` then `compose ps -a`. Inspect service logs privately. If a release fails, keep traffic paused, correct the settings or revert the change on main and redeploy. Check migration compatibility first. Never remove the data volumes to fix startup.

## Backup and recovery

Run `sudo bash /opt/ledgerdrop/deploy/backup-db.sh` after first deployment and before upgrades. Cron runs it daily at 02:17 host time. The script streams a compressed PostgreSQL custom dump through age and rotates completed files in `/var/backups/ledgerdrop` after 14 days. PostgreSQL holds sensitive customer and billing metadata. Raw financial documents stay out of PostgreSQL. Monitor backup freshness, replicate encrypted files off-site and regularly verify a restore on an isolated host with an empty database.

```bash
set -o pipefail
age -d -i ledgerdrop-backup.key ledgerdrop-YYYY-MM-DD.dump.age | pg_restore --no-owner --no-acl --exit-on-error -d ledgerdrop_restore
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

- Start with the allowed banks and locales in the template. Verify the pilot sitemap and paused Ads export. Set budgets and a total stop at the advertising provider before enabling any campaigns. LedgerDrop cannot pause campaigns already imported into Google Ads.
- Supply all dated pilot spend in `AD_SPEND_JSON` to the watchdog, Ads exporter and report. For example, use `[{"date":"2026-03-01","country":"PT","bank":"revolut","campaign":"ld-pt-pt","adSpendCents":5000,"clicks":30}]`. Refresh this input and redeploy on updates. Retain the full history. The €300 pilot cap triggers alerts and blocks new pilot exports based on supplied spend. CAC alerts require both 30 clicks and €50 per group by default. Imported click counts take precedence over observed click IDs. Absolute limits bypass sample gates.
- Production reserves worst-case API costs in a persistent per-UTC-day budget before each call. The default cap is €10. Unknown usage retains its reservation. Keep pricing and FX current and set provider limits too. External tools like the workstation benchmark have separate spend.
- A database notification wakes the watchdog on critical, privacy, purge or budget incidents. The periodic check retries outstanding notifications. Investigate immediately, pause intake for privacy failures and verify removal. Use external uptime monitoring for host outages.
- For the optional price test create a distinct live one-time EUR price, set `STRIPE_PRICE_PACK_50_VARIANT_B`, set `PACK_50_VARIANT_B_PRICE_EUR` between 12 and 15 and enable `PRICE_EXPERIMENT_ENABLED=true`. Redeploy. A first-party cookie assigns €9 control or variant B for 30 days. Review cookie disclosure and consent before launch. Run `pnpm ads:report --variants` from web with read-only `REPORT_DATABASE_URL`, FX, fee and spend settings. Compare net contribution per distinct consented visitor. Shared campaign expenses use click shares with page views as fallback. Check missing cost flags before drawing conclusions. Disable and redeploy to stop assignment.
