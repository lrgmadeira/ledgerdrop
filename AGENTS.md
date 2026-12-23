# Engineering guide

## Architecture

- `web/` is the Next.js App Router application. It owns localized pages, authentication boundaries, billing, upload intake and the PostgreSQL data model. Locale is explicit in the URL (`/en`, `/pt`, `/es`, `/fr`, `/de`, `/it`, `/nl`, `/pl`). Middleware negotiates a locale only when a URL has none. Currency and decimal display must use `Intl`; persisted amounts use integer minor units or PostgreSQL `numeric`.
- `web/src/worker/` is a BullMQ worker in the web image. Redis carries job identifiers only. Files stay in the private `volatile-jobs` tmpfs volume and are addressed by opaque IDs.
- `extractor/` is an isolated FastAPI service. It parses native PDF text with `pdfplumber`, renders pages with `pypdfium2`, normalizes data with Pydantic, reconciles with `Decimal`, and generates accounting workbooks with openpyxl and csv. It must not own customer authentication or billing.
- PostgreSQL is the source of truth. Drizzle schema changes are versioned migrations. Credit changes are append-only ledger entries in the same transaction as wallet changes. Queue consumers use distinct preview and paid job IDs. Never persist original names, preview rows, transaction details or document text in PostgreSQL, Redis, exceptions or logs. Store only counts and stage flags for reconciliation. Keep previews on page one until a locked wallet transaction reserves the full page count.
- On dedicated Ubuntu 24.04, `deploy/deploy.sh` uses the base and production Compose files. Only Caddy publishes ports and terminates HTTPS for saldodrop.com and www.saldodrop.com. For the shared Ubuntu host use only `deploy/deploy.sh --shared-proxy` with prebuilt SaldoDrop images. Keep host Caddy and UFW configuration out of the application scripts. Web binds exclusively to loopback port 3001 in shared mode. The host proxy handles HTTPS and security headers in shared mode. Keep PostgreSQL, Redis and the extractor private.

## Type and data rules

- TypeScript uses `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, and Zod validation at external boundaries. Avoid `any`, unsafe casts, and unchecked environment variables. Parse env configuration once and fail startup on invalid or missing values.
- Python uses Python 3.12+, Pydantic v2 models at every HTTP and file boundary, explicit return annotations, and `Decimal` for all financial arithmetic. Never use binary floating point for amounts. Reject invalid dates, currencies and malformed records instead of coercing silently.
- Treat extracted values as untrusted. Keep source page, row and uncertainty metadata with each normalized transaction. A balanced total is necessary but does not prove extraction accuracy; mark incomplete or inconsistent results PARTIAL_WARNING throughout preview and export.

## Security and privacy

- Statement PDFs, invoices, extracted text and exports are highly sensitive personal and financial data. Never log document contents, access tokens, full bank account numbers, or unredacted personal data.
- Enforce upload size/type limits, inspect PDF signatures, use generated opaque filenames, store files outside the web root, and prevent path traversal. Run containers as non-root with read-only root filesystems where practical. Do not mount the Docker socket.
- Use TLS externally, secure HTTP-only SameSite cookies, CSRF protection for state-changing browser routes, strict origin checks, rate limits, and least-privilege service credentials. Never expose DB/Redis/extractor ports publicly.
- Require authorization on every job, download, wallet and subscription lookup. Use short-lived signed download links or authenticated streaming. Delete source and result files after the 30-minute job lifetime; erase associated temporary files on failure and completion.
- Keep secrets in deployment environment/secret storage. `.env.example` contains names and safe local defaults only. Never commit `.env`, uploads, exports, or production data.
- Validate Stripe webhook signatures and process events idempotently before crediting a wallet. Do not grant credits based only on browser redirects.

- Campaign tracking requires opt-in. Keep identifiers out of statement files, application logs and report summaries. Never commit offline conversion CSVs or expense data.

- Keep pilot filtering consistent across directories, metadata, sitemaps and Ads. Keep financial calculations in integer units and flag missing model or spend inputs.

## Verification commands

From `web/`: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm ads:export`, `pnpm build`, `pnpm db:generate`.

From `extractor/`: `python -m mypy app scripts tests`, `python -m ruff check app scripts tests`, `python -m pytest`.

At repository root: `docker compose config` and `docker compose up --build`. Run web checks before release and exercise health endpoints against PostgreSQL, Redis and the extractor.

Run `node deploy/check-tracked.mjs` on the staged index. Keep benchmark PDFs and truth files outside source control. Use [DEPLOY.md](DEPLOY.md) for the production Compose overlay, environment preflight and mandatory pre-Ads benchmark.
