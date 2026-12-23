import type { summary } from "@/lib/preview";
import {
  pgTable,
  pgEnum,
  uuid,
  text,
  varchar,
  integer,
  bigint,
  numeric,
  boolean,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
  check,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const jobStatus = pgEnum("job_status", [
  "queued",
  "processing",
  "completed",
  "review_required",
  "failed",
]);
export const ledgerKind = pgEnum("ledger_kind", [
  "purchase",
  "refund",
  "grant",
  "adjustment",
  "reservation",
  "release",
]);

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: varchar("email", { length: 320 }).notNull().unique(),
  defaultFormat: text("default_format").notNull().default("xlsx"),
  apiKeyHash: text("api_key_hash").unique(),
  name: varchar("name", { length: 160 }),
  locale: varchar("locale", { length: 5 }).notNull().default("en"),
  stripeCustomerId: varchar("stripe_customer_id", { length: 128 }).unique(),
  emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
export const guestSessions = pgTable(
  "guest_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    attributionId: uuid("attribution_id"),
    tokenHash: varchar("token_hash", { length: 128 }).notNull().unique(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("guest_sessions_expires_idx").on(table.expiresAt)],
);
export const creditWallets = pgTable(
  "credit_wallets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .unique(),
    guestSessionId: uuid("guest_session_id")
      .references(() => guestSessions.id, { onDelete: "cascade" })
      .unique(),
    balance: bigint("balance", { mode: "number" }).notNull().default(0),
    currency: varchar("currency", { length: 3 }).notNull().default("EUR"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "wallet_owner_check",
      sql`num_nonnulls(${table.userId}, ${table.guestSessionId}) = 1`,
    ),
    check("wallet_balance_nonnegative", sql`${table.balance} >= 0`),
  ],
);
export const creditLedger = pgTable(
  "credit_ledger",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    walletId: uuid("wallet_id")
      .notNull()
      .references(() => creditWallets.id),
    kind: ledgerKind("kind").notNull(),
    amount: bigint("amount", { mode: "number" }).notNull(),
    balanceAfter: bigint("balance_after", { mode: "number" }).notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 160 })
      .notNull()
      .unique(),
    sourceRef: varchar("source_ref", { length: 160 }),
    metadata: jsonb("metadata")
      .$type<Record<string, string | number | boolean>>()
      .notNull()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("credit_ledger_wallet_created_idx").on(
      table.walletId,
      table.createdAt,
    ),
  ],
);
export const conversionJobs = pgTable(
  "conversion_jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    guestSessionId: uuid("guest_session_id").references(
      () => guestSessions.id,
      { onDelete: "set null" },
    ),
    unlockedAt: timestamp("unlocked_at", { withTimezone: true }),
    status: jobStatus("status").notNull().default("queued"),
    sourceName: varchar("source_name", { length: 255 }).notNull(),
    sourceMime: varchar("source_mime", { length: 100 }).notNull(),
    sourceBytes: integer("source_bytes").notNull(),
    storageKey: varchar("storage_key", { length: 256 }).notNull().unique(),
    resultStorageKey: varchar("result_storage_key", { length: 256 }),
    errorCode: varchar("error_code", { length: 80 }),
    reconciliation: jsonb("reconciliation").$type<ReturnType<typeof summary>>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("conversion_jobs_owner_created_idx").on(
      table.userId,
      table.createdAt,
    ),
    index("conversion_jobs_expiry_idx").on(table.expiresAt),
    check(
      "job_summary_only",
      sql`source_name='statement.pdf' AND (reconciliation IS NULL OR (jsonb_typeof(reconciliation)='object' AND reconciliation - 'page_count' - 'transaction_count' - 'preview_only'='{}'::jsonb AND jsonb_typeof(reconciliation->'page_count')='number' AND jsonb_typeof(reconciliation->'transaction_count')='number' AND (NOT reconciliation ? 'preview_only' OR jsonb_typeof(reconciliation->'preview_only')='boolean')))`,
    ),
    index("conversion_jobs_status_idx").on(table.status),
  ],
);
export const subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    customerId: text("customer_id"),
    planCode: text("plan_code"),
    stripeSubscriptionId: varchar("stripe_subscription_id", { length: 128 })
      .notNull()
      .unique(),
    stripePriceId: varchar("stripe_price_id", { length: 128 }).notNull(),
    status: varchar("status", { length: 32 }).notNull(),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("subscriptions_user_idx").on(table.userId)],
);
export const bankLandingPages = pgTable(
  "bank_landing_pages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    country: varchar("country", { length: 2 }),
    currency: varchar("currency", { length: 3 }),
    preset: text("preset"),
    bankSlug: varchar("bank_slug", { length: 100 }).notNull(),
    locale: varchar("locale", { length: 5 }).notNull(),
    title: varchar("title", { length: 180 }).notNull(),
    description: text("description").notNull(),
    content: jsonb("content")
      .$type<{ sections: Array<{ heading: string; body: string }> }>()
      .notNull(),
    published: boolean("published").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("bank_landing_pages_slug_locale_uq").on(
      table.bankSlug,
      table.locale,
    ),
  ],
);
export const adAttributionEvents = pgTable(
  "ad_attribution_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    guestSessionId: uuid("guest_session_id").references(
      () => guestSessions.id,
      { onDelete: "set null" },
    ),
    eventKey: text("event_key").unique(),
    kind: text("kind"),
    country: varchar("country", { length: 2 }),
    locale: text("locale"),
    landingBankSlug: text("landing_bank_slug"),
    term: text("term"),
    gclid: text("gclid"),
    paymentIntent: text("payment_intent"),
    invoiceId: text("invoice_id"),
    priceVariant: varchar("price_variant", { length: 1 }),
    experimentVisitor: varchar("experiment_visitor", { length: 64 }),
    newCustomer: boolean("new_customer"),
    refundCents: integer("refund_cents"),
    revenueCents: integer("revenue_cents"),
    taxCents: integer("tax_cents"),
    llmUsdNano: bigint("llm_usd_nano", { mode: "number" }),
    model: text("model"),
    inputTokens: integer("input_tokens"),
    cachedTokens: integer("cached_tokens"),
    outputTokens: integer("output_tokens"),
    source: varchar("source", { length: 80 }),
    campaign: varchar("campaign", { length: 160 }),
    medium: varchar("medium", { length: 80 }),
    consentedAt: timestamp("consented_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("payment_intent_idx")
      .on(table.paymentIntent)
      .where(sql`payment_intent IS NOT NULL`),
    index("invoice_id_idx")
      .on(table.invoiceId)
      .where(sql`invoice_id IS NOT NULL`),
    index("ad_attribution_created_idx").on(table.createdAt),
    index("attribution_session_idx").on(table.guestSessionId, table.createdAt),
    index("attribution_report_idx").on(
      table.country,
      table.landingBankSlug,
      table.campaign,
    ),
  ],
);
export const usageMetrics = pgTable(
  "usage_metrics",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventKey: text("event_key").unique(),
    metric: varchar("metric", { length: 100 }).notNull(),
    value: numeric("value", { precision: 18, scale: 4 }).notNull().default("0"),
    dimensions: jsonb("dimensions")
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    recordedAt: timestamp("recorded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("usage_metrics_metric_recorded_idx").on(
      table.metric,
      table.recordedAt,
    ),
  ],
);
export const stripeEvents = pgTable("stripe_events", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  subscriptionId: text("subscription_id"),
  customerId: text("customer_id"),
  price: text("price"),
  periodEnd: timestamp("period_end", { withTimezone: true }),
  objectId: text("object_id").notNull(),
  processedAt: timestamp("processed_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});
export const checkouts = pgTable(
  "checkouts",
  {
    id: text("id").primaryKey(),
    guestId: uuid("guest_id")
      .notNull()
      .references(() => guestSessions.id),
    userId: uuid("user_id").references(() => users.id),
    jobId: uuid("job_id"),
    plan: text("plan").notNull(),
    price: text("price").notNull(),
    priceVariant: varchar("price_variant", { length: 1 }),
    quotedCents: integer("quoted_cents"),
    subscriptionId: text("subscription_id").unique(),
    customerId: text("customer_id"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    check(
      "valid_entry_price",
      sql`price_variant IS DISTINCT FROM 'B' OR plan <> 'PACK_50' OR (quoted_cents IS NOT NULL AND quoted_cents BETWEEN 1200 AND 1500)`,
    ),
    index("checkout_user_idx").on(t.userId, t.customerId),
  ],
);
export const magicLinks = pgTable("magic_links", {
  tokenHash: text("token_hash").primaryKey(),
  guestId: uuid("guest_id"),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});
