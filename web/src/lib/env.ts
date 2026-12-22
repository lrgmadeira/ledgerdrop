import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().url(), REDIS_URL: z.string().url(), EXTRACTOR_URL: z.string().url(),
  SESSION_SECRET: z.string().min(32), UPLOAD_MAX_BYTES: z.coerce.number().int().positive().default(20_971_520),
  DOCUMENT_RETENTION_DAYS: z.coerce.number().int().positive().default(7),
  STRIPE_SECRET_KEY: z.string().optional(), STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_PRICE_STARTER: z.string().optional(), STRIPE_PRICE_GROWTH: z.string().optional(),
});
const source: Record<string, string | undefined> = { ...process.env };
if (process.env.NEXT_PHASE === "phase-production-build") {
  source.DATABASE_URL ??= "postgresql://build:build@127.0.0.1:5432/ledgerdrop";
  source.REDIS_URL ??= "redis://127.0.0.1:6379/0";
  source.EXTRACTOR_URL ??= "http://127.0.0.1:8000";
  source.SESSION_SECRET ??= "ledgerdrop-build-only-secret-000000000000000000000000";
}
export const env = schema.parse({
  DATABASE_URL: source.DATABASE_URL, REDIS_URL: source.REDIS_URL, EXTRACTOR_URL: source.EXTRACTOR_URL,
  SESSION_SECRET: source.SESSION_SECRET, UPLOAD_MAX_BYTES: source.UPLOAD_MAX_BYTES,
  DOCUMENT_RETENTION_DAYS: source.DOCUMENT_RETENTION_DAYS, STRIPE_SECRET_KEY: source.STRIPE_SECRET_KEY,
  STRIPE_WEBHOOK_SECRET: source.STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_STARTER: source.STRIPE_PRICE_STARTER,
  STRIPE_PRICE_GROWTH: source.STRIPE_PRICE_GROWTH,
});
