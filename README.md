# LedgerDrop

LedgerDrop processes bank statement PDFs in a private guest session. Upload up to ten separate statements. Each job returns up to five rows, page and transaction counts and a balance check. The first successful unlock costs one credit per PDF page. Further downloads of that job in any supported format are included until expiry.

## Run on Ubuntu

1. Copy .env.example to .env and restrict permissions with `chmod 600 .env`. Generate independent random credentials for PostgreSQL, SESSION_SECRET and EXTRACTOR_SECRET with `openssl rand -hex 32`. Match DATABASE_URL to POSTGRES_PASSWORD. Use an empty job volume on a fresh install. Existing job volumes need owner UID 1000 and mode 0700.
2. Set DOMAIN to the hostname and APP_URL to its exact HTTPS origin without a trailing slash. Set NEXT_PUBLIC_APP_URL to the same origin. Caddy owns ports 80 and 443. Local Compose uses https://localhost with Caddy's local CA.
3. Set OPENAI_API_KEY. TEXT_MODEL and VISION_MODEL default to gpt-4o-mini. Both need structured outputs and the latter needs image input. Text with word coordinates and selected page images leave the VPS for OpenAI with store disabled. Review provider retention and customer disclosure before accepting live financial data.
4. Configure billing and sign-in as described below.
5. Run `docker compose config --quiet` and `docker compose up -d --build`. The web entrypoint migrates PostgreSQL. Inspect /api/health and `docker compose logs worker`. Only Caddy publishes ports.

## Billing and sign-in

Set STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET for the same environment. Configure these four Stripe Price IDs. Checkout verifies the price, currency and billing interval before redirecting.

| Environment variable | Price | Pages granted |
| --- | --- | --- |
| STRIPE_PRICE_PACK_50 | EUR 9 once | 50 |
| STRIPE_PRICE_PACK_250 | EUR 24 once | 250 |
| STRIPE_PRICE_PRO_MONTHLY | EUR 29 monthly | 500 |
| STRIPE_PRICE_ACCOUNTANT_MONTHLY | EUR 79 monthly | 2,500 |

Use the API version 2026-12-16.endive and send signed snapshot events to /api/webhooks/stripe. Subscribe to checkout.session.completed, checkout.session.async_payment_succeeded, invoice.paid and customer.subscription.deleted. Retire the previous endpoint after settling old sessions. Configure Stripe Tax registrations, business details, product tax codes and price tax behavior. Enable the Customer Portal with invoice history, payment updates and cancellation. Keep plan switching disabled. The application credits the initial subscription payment through Checkout and adds pages for each paid monthly renewal. Unused credits carry forward. ZIP and API privileges require an active paid Accountant period.

Set MAIL_FROM and either RESEND_API_KEY or SMTP_URL using authenticated TLS. Production checkout requires mail configuration. A test sender returns the email in memory when unconfigured outside production. Never store sign-in URLs in logs. The paid document unlocks in the original browser. A 15-minute single-use email link grants account access for 30 days. A separate Stripe customer can result from each anonymous checkout, so the dashboard offers a portal link for each customer.

Accountant API keys are shown once and replaced on rotation. Send Authorization with Bearer and the key on POST /api/conversions (multipart files), GET /api/conversions/{id}, POST /api/conversions/{id}/download?format=xlsx to spend pages or GET for an unlocked document. POST /api/conversions/batch accepts form fields format and repeated job UUIDs for up to 20 unlocked exports, limited to 50 MiB. Keep credentials server-side.

## Verification and data handling

The default limits are 20 MiB and 30 pages per PDF. Unlock encrypted PDFs before upload. Invalid documents fail before model requests. Text extraction runs per page and Vision processes scans and suspect balance intervals. A VERIFIED result means that the reported opening and closing balances and all supplied running balances agree within 0.01. Missing intermediate balances reduce the number of independent checks. Arithmetic cannot detect all omissions, especially cancelling amounts. PARTIAL_WARNING exports require review. The workbook summary lists discrepancy locations and values.

This engine handles single-currency bank statements in forward booking order. It does not reconcile invoice batches. Original PDFs are removed after processing. Exports and database previews expire after DOCUMENT_RETENTION_DAYS (default seven). Protect the data volume, database and backups with host encryption and matching retention.

## Imports

Excel contains typed dates and amounts. Generic EU CSV uses UTF-8 BOM, semicolons and comma decimals, with an alternate point-decimal format. QuickBooks and Xero use comma-separated signed amounts and day-first dates. Choose the matching date format on import. DATEV uses a custom ASCII mapping with Belegdatum, Buchungstext, Umsatz, Soll/Haben-Kennzeichen and WKZ Umsatz. Positive bank movements debit the bank account. Map the bank and counter-account in DATEV. This is not a pre-posted EXTF batch.

## Checks

From web run `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm build` with Node 24 and pnpm 11.25.0. From extractor run `python -m pip install -r dev.txt`, `python -m ruff check app tests`, `python -m mypy app tests` and `python -m pytest -q` with Python 3.12. Tests generate real PDFs and mock the model boundary. The CI guest check seeds a synthetic result and wallet on an isolated Compose database without external API calls.
