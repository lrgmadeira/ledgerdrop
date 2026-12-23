# SaldoDrop

[https://saldodrop.com](https://saldodrop.com) · [support@saldodrop.com](mailto:support@saldodrop.com)

Start with the [dedicated Ubuntu 24.04 guide](DEPLOY.md#dedicated-ubuntu-2404) for `saldodrop.com` and `www.saldodrop.com`.

**Sharing a VPS with a host proxy?** Follow the [shared deployment guide](DEPLOY.md#shared-ubuntu-2404-host-with-timi-hq). Use the shared overlay and prebuilt images. The default stack publishes ports 80 and 443 and is for dedicated hosts only.

SaldoDrop processes bank statement PDFs in a private guest session. Guest uploads are limited to three PDFs per IP in a rolling 24-hour window. A batch counts once per PDF. Signed-in accounts can upload up to ten documents at once. The preview extracts page one only and shows up to five rows with the total PDF page count. The first successful unlock costs one credit per PDF page. Further downloads of that job in any supported format are included until expiry.

See [DEPLOY.md](DEPLOY.md) for production VPS setup, encrypted backups, the benchmark gate and price experiments. For local secret and document checks enable `git config core.hooksPath .githooks` on a trusted checkout. CI also scans the index for prohibited paths and common credential formats. Enable GitHub push protection and review staged changes because patterns cannot identify every secret.

## Development Compose setup

1. Copy .env.example to .env and restrict permissions with `chmod 600 .env`. Generate independent random credentials for PostgreSQL, SESSION_SECRET and EXTRACTOR_SECRET with `openssl rand -hex 32`. Match DATABASE_URL to POSTGRES_PASSWORD. The shared volatile-jobs volume uses Linux tmpfs with UID 1000 and mode 0700. Disable swap or encrypt it on the host. Disable core dumps and exclude document paths from backups. Before upgrading a running deployment, drain old jobs and retire its legacy job-data volume under your retention policy. The migration strips names and rows from existing database records. It cannot remove old WAL or backups.
2. Set DOMAIN to the hostname and APP_URL to its exact HTTPS origin without a trailing slash. Set NEXT_PUBLIC_APP_URL to the same origin. Caddy owns ports 80 and 443. Local Compose uses https://localhost with Caddy's local CA.
3. Set OPENAI_API_KEY. TEXT_MODEL and VISION_MODEL default to gpt-4o-mini. Both need structured outputs and the latter needs image input. Text with word coordinates and selected page images leave the VPS for OpenAI with store disabled. Review provider retention and customer disclosure before accepting live financial data.
4. Configure billing and sign-in as described below.
5. Run `docker compose config --quiet` and `docker compose up -d --build`. The web entrypoint migrates PostgreSQL. Inspect /api/health and `docker compose logs worker`. Only Caddy publishes ports in this configuration.

## Billing and sign-in

Set STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET for the same environment. Configure these four Stripe Price IDs. Checkout verifies the price, currency and billing interval before redirecting.

| Environment variable | Price | Pages granted |
| --- | --- | --- |
| STRIPE_PRICE_PACK_50 | EUR 9 once | 50 |
| STRIPE_PRICE_PACK_250 | EUR 24 once | 250 |
| STRIPE_PRICE_PRO_MONTHLY | EUR 29 monthly | 500 |
| STRIPE_PRICE_ACCOUNTANT_MONTHLY | EUR 79 monthly | 2,500 |

Use the API version 2026-12-16.endive and send signed snapshot events to /api/webhooks/stripe. Subscribe to checkout.session.completed, checkout.session.async_payment_succeeded, invoice.paid, refund.created, refund.updated and customer.subscription.deleted. Retire the previous endpoint after settling old sessions. Configure Stripe Tax registrations, business details, product tax codes and price tax behavior. Enable the Customer Portal with invoice history, payment updates and cancellation. Keep plan switching disabled. The application credits the initial subscription payment through Checkout and adds pages for each paid monthly renewal. Unused credits carry forward. ZIP and API privileges require an active paid Accountant period.

Set MAIL_FROM and either RESEND_API_KEY or SMTP_URL using authenticated TLS. Production checkout requires mail configuration. A test sender returns the email in memory when unconfigured outside production. Never store sign-in URLs in logs. The paid document unlocks in the original browser. A 15-minute single-use email link grants account access for 30 days. A separate Stripe customer can result from each anonymous checkout, so the dashboard offers a portal link for each customer.

Accountant API keys are shown once and replaced on rotation. Send Authorization with Bearer and the key on POST /api/conversions (multipart files), GET /api/conversions/{id}, POST /api/conversions/{id}/download?format=xlsx to spend pages or GET for an unlocked document. POST /api/conversions/batch accepts form fields format and repeated job UUIDs for up to 20 unlocked exports, limited to 50 MiB. An unlock may return HTTP 202. Poll the job until processing finishes, then download. DELETE /api/conversions/{id} removes private artifacts and returns deletedAt. Subsequent requests return 404. Keep credentials server-side.

## Verification and data handling

The default limits are 20 MiB and 30 pages per PDF. Unlock encrypted PDFs before upload. Invalid documents fail before model requests. Text extraction runs per page and Vision processes scans and suspect balance intervals. VERIFIED requires explicitly supplied opening, running and closing balances, exact continuity and no flagged rows. PREVIEW covers only page one of a longer document. BALANCES_MISSING means manual review is needed. Ambiguous dates, unclear directions, low confidence and one-cent differences require review. Arithmetic cannot detect all omissions, especially cancelling amounts. PARTIAL_WARNING exports require review. The workbook summary lists discrepancy locations and values.

This engine handles single-currency bank statements in forward booking order. It does not reconcile invoice batches. The PDF remains available until full processing or expiry. The worker deletes the source after full extraction. Temporary directories contain the original, up to five preview rows, usage receipts and exports. The renderer keeps PNGs in memory. PostgreSQL allows only counts and a preview flag in the reconciliation field. Redis contains opaque IDs and rate counters. Access expires at 30 minutes. The worker checks deadlines every three seconds and sweeps for orphans every five minutes. Physical removal may lag during outages. Deletion cannot recall downloaded copies or data already transmitted. OpenAI API requests set store=false. Review [provider monitoring and retention](https://developers.openai.com/api/docs/guides/your-data) separately before launch.

## Imports

Excel contains typed dates and amounts. Generic EU CSV uses UTF-8 BOM, semicolons and comma decimals, with an alternate point-decimal format. QuickBooks and Xero use comma-separated signed amounts and day-first dates. Choose the matching date format on import. DATEV uses a custom ASCII mapping with Belegdatum, Buchungstext, Umsatz, Soll/Haben-Kennzeichen and WKZ Umsatz. Positive bank movements debit the bank account. Map the bank and counter-account in DATEV. This is not a pre-posted EXTF batch.

## Bank pages and search campaigns

Set NEXT_PUBLIC_APP_URL to the production HTTPS origin before building and exporting. Rebuild when changing domains or catalog data. The typed catalog in `web/src/lib/banks.ts` drives all eight language routes, country grouping, presets, sitemap and campaign priority. The migration command also upserts localized records on startup. PILOT_MODE defaults to true. PILOT_ALLOWED_LOCALES defaults to pt,en and PILOT_ALLOWED_BANKS selects Revolut, Millennium BCP, Caixa Geral de Depósitos, Santander Portugal and Sparkasse. Other bank URLs remain accessible with noindex and nofollow. Pages and metadata read runtime policy. Set PILOT_MODE=false and recreate web to expose all markets without rebuilding. Bank names describe compatible statement sources. Listings do not certify every historical template or imply bank endorsement.

With the same pilot and public URL variables exported in the shell, use a fresh output directory to avoid stale campaigns. From `web/`, run `pnpm ads:export --top 10 --out ads` for one [Editor CSV](https://support.google.com/google-ads/editor/answer/57747) per market. Add `--country DE` to select one market. International fintechs are included alongside the ranked banks. Search campaigns start paused with a daily budget of 1.00 and a manual maximum CPC of 0.10 in the account currency. Review targeting, budget, trademark permissions and final URLs in Editor before enabling. Enable auto-tagging to receive gclid. The keyword parameter uses ValueTrack.

## Attribution and offline conversions

With opt-in, the most recent tagged landing is retained across direct navigation. Upload and checkout each freeze their attribution so subsequent campaigns cannot take credit for earlier purchases. Country represents the targeted market or bank market, never a geolocation lookup. Declining removes the session's campaign association. Revenue and model accounting continue without click data. The worker clears click IDs, terms and session references after 90 days. Protect advertising exports like personal data and apply a deletion policy to local output and backups.

Set REPORT_DATABASE_URL in an operator-only shell to a password-authenticated PostgreSQL role with SELECT on ad_attribution_events. Use a private connection or verified TLS. Set USD_TO_EUR to EUR per USD for the reporting period, up to six decimal places, and GOOGLE_ADS_CONVERSION_NAME to the exact conversion action. These variables are separate from web credentials. From `web/` run:

```sh
node --import tsx scripts/attribution-report.ts --from 2026-01-01 --until 2026-02-01 --costs january.costs.json --offline january-clicks.csv > january-summary.csv
```

Bounds are UTC and the end date is exclusive. Omit dates for all history through now. The optional offline file must be new. It includes consented clicks and gross paid EUR including tax, with stable order IDs for repeat imports. Use the [Google Ads click conversion import](https://support.google.com/google-ads/answer/7012522) and the conversion window for your account. The script does not publish ads or upload data.

Optional expense input is a JSON array with one record per country, bank slug and campaign. Use empty strings for missing dimensions. Include refunds net of recovered tax and include expense-only groups.

```json
[{"country":"PT","bank":"caixa-geral-de-depositos","campaign":"sd-pt-pt","adSpendCents":1200,"stripeFeesCents":93,"refundCents":0,"otherCents":50}]
```

Net contribution is gross receipts minus VAT, fees, model costs, net refunds and ad spend. net_eur additionally deducts other costs. Explicit stripeFeesCents and refundCents override estimates and webhook amounts. Defaults are estimates of 150 basis points plus 25 cents per transaction. Adjust STRIPE_FEE_BPS and STRIPE_FEE_FIXED_CENTS for your contract. Successful refunds are prorated net of original tax. Wallet credit refunds only affect operational KPIs. Missing CPC spend, model prices, required FX or tax data leave the result incomplete. Reconcile against provider invoices for credits, discounts or requests that never returned usage. LLM_PRICING_NANO_USD overrides rates by exact response model name using [uncached input, cached input, output] in billionths of a dollar per token. For example, `{"gpt-4o-mini":[150,75,600]}`. Update rates before changing models. Unknown models are flagged.

## Watchdog

Set USD_TO_EUR, DAILY_API_SPEND_CAP_EUR (default 10) and REFUND_ALERT_PERCENT (default 5). Supply actual spend via the AD_SPEND_JSON environment variable shared by the report shell and the watchdog. The CLI also accepts the array directly with --spend. Include explicit zero spend on paid campaigns when appropriate. For example

```sh
AD_SPEND_JSON='[{"date":"2026-03-01","country":"PT","bank":"revolut","campaign":"sd-pt-pt","adSpendCents":1200}]'
```

Recreate the watchdog to load changed environment values. The separate Compose service samples every minute. It compares spend per first-time customer against contribution per first-time customer, flags spend without acquisitions, and reports missing cost data. It checks queue availability and backlog, disk and temporary volume use, paid verification rate, failures above 5%, payment and credit refund spikes and daily API spend. CAC warnings require both CAC_MIN_CLICKS and CAC_MIN_SPEND_EUR. The production extractor enforces a separate daily API budget. The pilot Ads exporter blocks new exports at the reported total cap. Active campaign budgets must be enforced at the provider. Critical accuracy, purge and privacy incidents trigger individual notifications. Configure TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID for aggregate notifications, once per alert category per UTC day and one digest for the previous UTC day. Without both settings no message is sent. No statement, email, job ID or click data goes to Telegram. Host or database outages require external monitoring.

## Checks

From web run `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm build` with Node 24 and pnpm 11.25.0. From extractor run `python -m pip install -r dev.txt`, `python -m ruff check app scripts tests`, `python -m mypy app scripts tests` and `python -m pytest -q` with Python 3.12. Tests generate real PDFs and mock the model boundary. The CI guest check seeds a synthetic result and wallet on an isolated Compose database without external API calls.
