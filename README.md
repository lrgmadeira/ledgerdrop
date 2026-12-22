# LedgerDrop

LedgerDrop turns bank statements and invoice batches into reconciled accounting exports. The repository contains the web application, queue worker, Python extraction service, and a single VPS deployment stack.

## Local development

1. Copy `.env.example` to `.env` and set a unique `SESSION_SECRET` and `POSTGRES_PASSWORD`. For a public VPS, set `DOMAIN`, `APP_URL`, and `NEXT_PUBLIC_APP_URL` to the HTTPS hostname.
2. Run `docker compose up --build`.
3. Open `http://localhost:3000/en`. The public web container redirects to `/en`, `/pt`, `/es`, `/fr`, `/de`, `/it`, `/nl`, or `/pl` using the browser locale.
4. Run `npm run db:migrate` from `web/` to create the schema.

The converter API currently accepts PDF uploads, validates them, stores them in the private job volume and queues extraction. The extractor reads PDF text and produces normalized transaction records with exact decimal reconciliation. Scanned pages are rendered for OCR-capable future providers; no false transaction data is invented when OCR is unavailable. Jobs that cannot be confidently reconciled are marked for review.

See [AGENTS.md](AGENTS.md) for architecture, security and verification rules.
