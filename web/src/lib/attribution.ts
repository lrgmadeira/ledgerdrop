import { and, eq, gt } from "drizzle-orm";
import type { experiment } from "./experiment";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Tx } from "./wallet";
import {
  guestSessions,
  usageMetrics,
  adAttributionEvents as events,
} from "@/db/schema";
import { bankIndex, countries } from "./banks";
import { locales } from "./locales";

const field = (len: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(len)
    .refine(
      (v) =>
        !/(?:[A-Z]{2}\d{2}[A-Z\d]{10,}|\d{7,})/i.test(v.replace(/[ -]/g, "")),
    )
    .pipe(z.string().regex(/^[\p{L}\d_][\p{L}\p{M}\d ._+/'’-]*$/u))
    .optional()
    .catch(undefined);
export const landing = z.object({
  locale: z.enum(locales),
  landing_bank_slug: z
    .string()
    .refine((v) => bankIndex.has(v))
    .optional(),
  utm_source: field(80),
  utm_campaign: field(160),
  utm_medium: field(80),
  utm_term: field(160),
  gclid: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,256}$/)
    .optional()
    .catch(undefined),
  market: z.string().length(2).optional().catch(undefined),
});
type Event = typeof events.$inferInsert;
export async function capture(
  tx: Tx,
  guest: string,
  input: unknown,
  offer?: ReturnType<typeof experiment>,
) {
  const p = landing.parse(input);
  const bank = bankIndex.get(p.landing_bank_slug ?? "");
  const country = countries.find((c) => c === p.market) ?? bank?.country;
  // A direct page view during navigation must not replace the acquisition click.
  const [prior] = await tx
    .select({ e: events })
    .from(guestSessions)
    .innerJoin(events, eq(events.id, guestSessions.attributionId))
    .where(eq(guestSessions.id, guest));
  const keep =
    !p.utm_source &&
    !p.utm_campaign &&
    !p.gclid &&
    prior?.e.consentedAt &&
    prior.e.priceVariant === (offer?.variant ?? null) &&
    (prior.e.source || prior.e.campaign || prior.e.gclid);
  const [event] = await tx
    .insert(events)
    .values({
      guestSessionId: guest,
      priceVariant: offer?.variant ?? null,
      experimentVisitor: offer?.visitor ?? null,
      eventKey: "page_view:" + randomUUID(),
      kind: "page_view",
      country: country ?? null,
      locale: p.locale,
      landingBankSlug: bank?.slug ?? null,
      source: p.utm_source ?? null,
      medium: p.utm_medium ?? null,
      campaign: p.utm_campaign ?? null,
      term: p.utm_term ?? null,
      gclid: p.gclid ?? null,
      consentedAt: new Date(),
    })
    .returning();
  if (!event) throw Error("Missing attribution");
  if (!keep)
    await tx
      .update(guestSessions)
      .set({ attributionId: event.id })
      .where(eq(guestSessions.id, guest));
}
export async function revoke(tx: Tx, guest: string) {
  await tx
    .update(guestSessions)
    .set({ attributionId: null })
    .where(eq(guestSessions.id, guest));
  await tx
    .update(events)
    .set({
      consentedAt: null,
      priceVariant: null,
      experimentVisitor: null,
      gclid: null,
      term: null,
      guestSessionId: null,
      source: null,
      campaign: null,
      medium: null,
      landingBankSlug: null,
      country: null,
      locale: null,
    })
    .where(eq(events.guestSessionId, guest));
}
type Kind =
  | "pdf_uploaded"
  | "preview_shown"
  | "checkout_started"
  | "payment_succeeded"
  | "refund"
  | "llm_usage";
type Metrics = Pick<
  Event,
  | "paymentIntent"
  | "invoiceId"
  | "newCustomer"
  | "refundCents"
  | "revenueCents"
  | "taxCents"
  | "llmUsdNano"
  | "model"
  | "inputTokens"
  | "cachedTokens"
  | "outputTokens"
  | "createdAt"
>;
export async function track(
  tx: Tx,
  kind: Kind,
  key: string,
  guest: string | null,
  sourceKey?: string,
  metrics: Metrics = {},
  offer?: ReturnType<typeof experiment>,
) {
  const [parent] = sourceKey
    ? await tx.select().from(events).where(eq(events.eventKey, sourceKey))
    : guest
      ? await tx
          .select({ e: events })
          .from(events)
          .innerJoin(guestSessions, eq(events.id, guestSessions.attributionId))
          .where(
            and(
              eq(guestSessions.id, guest),
              gt(guestSessions.expiresAt, new Date()),
            ),
          )
          .then((rows) => rows.map((r) => r.e))
      : [];
  const attribution = parent?.consentedAt
    ? {
        guestSessionId: parent.guestSessionId,
        priceVariant: offer ? offer.variant : parent.priceVariant,
        experimentVisitor: offer ? offer.visitor : parent.experimentVisitor,
        source: parent.source,
        medium: parent.medium,
        campaign: parent.campaign,
        term: parent.term,
        gclid: parent.gclid,
        landingBankSlug: parent.landingBankSlug,
        locale: parent.locale,
        country: parent.country,
        consentedAt: parent.consentedAt,
      }
    : {};
  if (
    !parent?.consentedAt &&
    kind !== "refund" &&
    kind !== "payment_succeeded" &&
    kind !== "llm_usage"
  )
    return;
  await tx
    .insert(events)
    .values({ ...attribution, kind, eventKey: kind + ":" + key, ...metrics })
    .onConflictDoNothing();
}

export const meter = z.object({
  id: z
    .string()
    .max(200)
    .regex(/^[A-Za-z0-9_-]+$/),
  model: z
    .string()
    .max(150)
    .regex(/^[A-Za-z0-9._:-]+$/),
  vision: z.boolean().optional(),
  input: z.number().int().nonnegative().nullable(),
  cached: z.number().int().nonnegative().nullable(),
  output: z.number().int().nonnegative().nullable(),
});
const rate = z.number().int().nonnegative();
const rates = z.record(z.tuple([rate, rate, rate]));
const customRates = rates.parse(
  JSON.parse(process.env.LLM_PRICING_NANO_USD || "{}"),
);
export function cost(call: z.infer<typeof meter>) {
  if (call.input === null || call.cached === null || call.output === null)
    return null;
  const defaults: Record<string, [number, number, number]> = {
    "gpt-4o-mini": [150, 75, 600],
    "gpt-4o-mini-2024-07-18": [150, 75, 600],
  };
  const price = customRates[call.model] ?? defaults[call.model];
  if (!Array.isArray(price) || call.cached > call.input) return null;
  const value =
    (call.input - call.cached) * price[0] +
    call.cached * price[1] +
    call.output * price[2];
  return Number.isSafeInteger(value) ? value : null;
}
export async function recordUsage(
  tx: Tx,
  job: string,
  call: z.infer<typeof meter>,
) {
  const nano = cost(call);
  await tx
    .insert(usageMetrics)
    .values({
      metric: nano === null ? "unpriced_call" : "api_nano_usd",
      eventKey: "model:" + call.id,
      value: String(nano ?? 1),
      dimensions: { mode: call.vision ? "vision" : "text" },
    })
    .onConflictDoNothing();
  await track(tx, "llm_usage", call.id, null, "pdf_uploaded:" + job, {
    model: call.model,
    inputTokens: call.input,
    cachedTokens: call.cached,
    outputTokens: call.output,
    llmUsdNano: nano,
  });
}
