# LedgerDrop

LedgerDrop processes bank statement PDFs in a private guest session. Upload up to ten separate statements. Each job returns up to five rows, page and transaction counts and a balance check. The first successful unlock costs one credit. Further downloads of that job in any supported format are included until expiry.

## Run on Ubuntu

1. Copy .env.example to .env and restrict permissions with `chmod 600 .env`. Generate independent random credentials for PostgreSQL, SESSION_SECRET and EXTRACTOR_SECRET with `openssl rand -hex 32`. Match DATABASE_URL to POSTGRES_PASSWORD. Use an empty job volume on a fresh install. Existing job volumes need owner UID 1000 and mode 0700.
2. Set DOMAIN to the hostname and APP_URL to its exact HTTPS origin without a trailing slash. Set NEXT_PUBLIC_APP_URL to the same origin. Caddy owns ports 80 and 443. Local Compose uses https://localhost with Caddy's local CA.
3. Set OPENAI_API_KEY. TEXT_MODEL and VISION_MODEL default to gpt-4o-mini. Both need structured outputs and the latter needs image input. Text with word coordinates and selected page images leave the VPS for OpenAI with store disabled. Review provider retention and customer disclosure before accepting live financial data.
4. Configure STRIPE_SECRET_KEY, STRIPE_PRICE_STARTER (a one-time 100-credit pack) and STRIPE_WEBHOOK_SECRET. Subscribe /api/stripe/webhook to checkout.session.completed and checkout.session.async_payment_succeeded. The guest cookie is the access credential for 30 days. Clearing it loses access to this wallet.
5. Run `docker compose config --quiet` and `docker compose up -d --build`. The web entrypoint migrates PostgreSQL. Inspect /api/health and `docker compose logs worker`. Only Caddy publishes ports.

## Verification and data handling

The default limits are 20 MiB and 30 pages per PDF. Unlock encrypted PDFs before upload. Invalid documents fail before model requests. Text extraction runs per page and Vision processes scans and suspect balance intervals. A VERIFIED result means that the reported opening and closing balances and all supplied running balances agree within 0.01. Missing intermediate balances reduce the number of independent checks. Arithmetic cannot detect all omissions, especially cancelling amounts. PARTIAL_WARNING exports require review. The workbook summary lists discrepancy locations and values.

This engine handles single-currency bank statements in forward booking order. It does not reconcile invoice batches. Original PDFs are removed after processing. Exports and database previews expire after DOCUMENT_RETENTION_DAYS (default seven). Protect the data volume, database and backups with host encryption and matching retention.

## Imports

Excel contains typed dates and amounts. Generic EU CSV uses UTF-8 BOM, semicolons and comma decimals, with an alternate point-decimal format. QuickBooks and Xero use comma-separated signed amounts and day-first dates. Choose the matching date format on import. DATEV uses a custom ASCII mapping with Belegdatum, Buchungstext, Umsatz, Soll/Haben-Kennzeichen and WKZ Umsatz. Positive bank movements debit the bank account. Map the bank and counter-account in DATEV. This is not a pre-posted EXTF batch.

## Checks

From web run `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm lint` and `pnpm build` with Node 24 and pnpm 11.25.0. From extractor run `python -m pip install -r dev.txt`, `python -m ruff check app tests`, `python -m mypy app tests` and `python -m pytest -q` with Python 3.12. Tests generate real PDFs and mock the model boundary. The CI guest check seeds a synthetic result and wallet on an isolated Compose database without external API calls.
