import { createHash } from "node:crypto";
import type { ClientBase, Pool } from "pg";
import { z } from "zod";
import { csv, type Row } from "./csv";

const cents = z.number().int().safe().nonnegative();
export const expenses = z.array(
  z
    .object({
      country: z.string(),
      bank: z.string(),
      campaign: z.string(),
      adSpendCents: cents,
      clicks: cents.optional(),
      stripeFeesCents: cents.optional(),
      refundCents: cents.optional(),
      otherCents: cents.optional(),
    })
    .strict(),
);
type Expense = z.infer<typeof expenses>[number];
type Group = Pick<Expense, "country" | "bank" | "campaign">;
type Totals = Group &
  Record<
    | "variant"
    | "visitors"
    | "clicks"
    | "page_views"
    | "uploads"
    | "previews"
    | "checkouts"
    | "customers"
    | "refunds"
    | "refund_count"
    | "fee"
    | "paid"
    | "payments"
    | "gross"
    | "tax"
    | "nano"
    | "missing",
    string
  >;
function key(g: Group) {
  return JSON.stringify([g.country, g.bank, g.campaign]);
}
export function fixed(value: bigint, digits = 2) {
  const n = (value < 0n ? -value : value).toString().padStart(digits + 1, "0");
  return (value < 0n ? "-" : "") + n.slice(0, -digits) + "." + n.slice(-digits);
}
export function rate(input?: string) {
  if (!input) return null;
  const [units, fraction = ""] = z
    .string()
    .regex(/^\d{1,3}(\.\d{1,6})?$/)
    .parse(input)
    .split(".");
  const result = BigInt(units! + fraction.padEnd(6, "0"));
  if (!result) throw Error("USD_TO_EUR must be positive");
  return result;
}
const range = " created_at >= $1 and created_at < $2 ";
export async function report(
  db: ClientBase | Pool,
  bounds: [Date, Date],
  costs: Expense[],
  fx?: string,
  byVariant = false,
) {
  const multiplier = rate(fx);
  const bps = z.coerce
    .number()
    .int()
    .min(0)
    .max(10000)
    .parse(process.env.STRIPE_FEE_BPS || 150);
  const flat = z.coerce
    .number()
    .int()
    .min(0)
    .max(10000)
    .parse(process.env.STRIPE_FEE_FIXED_CENTS || 25);
  const totals = await db.query<Totals>(
    "select coalesce(country,'') country, coalesce(landing_bank_slug,'') bank, coalesce(campaign,'') campaign," +
      (byVariant
        ? " coalesce(price_variant,'off') variant,"
        : " 'all'::text variant,") +
      " count(distinct experiment_visitor) filter(where kind='page_view') visitors,count(distinct gclid) filter(where kind='page_view') clicks," +
      " count(*) filter(where kind='page_view') page_views,count(*) filter(where kind='pdf_uploaded') uploads," +
      " count(*) filter(where kind='preview_shown') previews,count(*) filter(where kind='checkout_started') checkouts," +
      " count(*) filter(where new_customer) customers, count(*) filter(where medium='cpc') paid, coalesce(sum(refund_cents),0) refunds, count(*) filter(where kind='refund') refund_count," +
      " coalesce(sum(round(revenue_cents::numeric*$3::numeric/10000)+$4::numeric),0) fee," +
      " count(*) filter(where kind='payment_succeeded') payments, coalesce(sum(revenue_cents),0) gross,coalesce(sum(tax_cents),0) tax," +
      " coalesce(sum(llm_usd_nano),0) nano,count(*) filter(where kind='llm_usage' and llm_usd_nano is null or kind='payment_succeeded' and tax_cents is null) missing" +
      " from ad_attribution_events where kind is not null and " +
      range +
      " group by 1,2,3,4 order by 1,2,3,4",
    [...bounds, bps, flat],
  );
  const groups = totals.rows;
  const external = new Map<string, Expense>();
  for (const e of costs) {
    if (external.has(key(e))) throw Error("Duplicate expense group");
    external.set(key(e), e);
    if (!groups.some((g) => key(g) === key(e)))
      groups.push({
        variant: "off",
        visitors: "0",
        clicks: "0",
        country: e.country,
        bank: e.bank,
        campaign: e.campaign,
        page_views: "0",
        uploads: "0",
        previews: "0",
        checkouts: "0",
        customers: "0",
        refunds: "0",
        refund_count: "0",
        fee: "0",
        paid: "1",
        payments: "0",
        gross: "0",
        tax: "0",
        nano: "0",
        missing: "0",
      });
  }
  const rows: Row[] = [];
  const allocation = new Map<Totals, Expense>();
  for (const [id, expense] of external) {
    const parts = groups.filter((g) => key(g) === id);
    const weight = parts.some((g) => +g.clicks) ? "clicks" : "page_views";
    const total = parts.reduce((sum, g) => sum + BigInt(g[weight]), 0n);
    let cursor = 0n;
    for (const [i, g] of parts.entries()) {
      const next = cursor + BigInt(g[weight]);
      const share = (value: number) =>
        total
          ? Number(
              (BigInt(value) * next) / total - (BigInt(value) * cursor) / total,
            )
          : i === 0
            ? value
            : 0;
      const e = { ...expense, adSpendCents: share(expense.adSpendCents) };
      for (const k of [
        "stripeFeesCents",
        "refundCents",
        "otherCents",
        "clicks",
      ] as const)
        if (expense[k] !== undefined) e[k] = share(expense[k]);
      allocation.set(g, e);
      cursor = next;
    }
  }
  for (const g of groups) {
    const e = allocation.get(g);
    const nano = BigInt(g.nano);
    // Round once per group, after multiplying nano-USD by millionths of EUR/USD.
    const model =
      nano === 0n
        ? 0n
        : multiplier === null
          ? null
          : (nano * multiplier + 5000000000000n) / 10000000000000n;
    const gross = BigInt(g.gross),
      tax = BigInt(g.tax);
    const fees = BigInt(e?.stripeFeesCents ?? g.fee);
    const refunds = BigInt(e?.refundCents ?? g.refunds);
    const spend = e ? BigInt(e.adSpendCents) : BigInt(g.paid) > 0n ? null : 0n;
    const customers = BigInt(g.customers);
    const contribution =
      model === null || BigInt(g.missing) > 0n || spend === null
        ? null
        : gross - tax - model - fees - refunds - spend;
    const net =
      contribution === null
        ? ""
        : fixed(contribution - BigInt(e?.otherCents ?? 0));
    const cac =
      spend !== null && customers > 0n
        ? fixed((spend + customers / 2n) / customers)
        : "";
    // Compare on a per-acquisition basis before rounding. Spend with zero acquisitions is a stop.
    const stop =
      spend === null
        ? "UNKNOWN"
        : spend > 0n && !customers
          ? "YES"
          : contribution === null
            ? "UNKNOWN"
            : customers > 0n && spend > contribution
              ? "YES"
              : "NO";
    rows.push({
      ...(byVariant
        ? {
            price_variant: g.variant,
            visitors: g.visitors,
            net_per_visitor_eur: perVisitor(contribution, BigInt(g.visitors)),
          }
        : {}),
      clicks: String(e?.clicks ?? g.clicks),
      country: g.country,
      bank: g.bank,
      campaign: g.campaign,
      page_views: g.page_views,
      uploads: g.uploads,
      previews: g.previews,
      checkouts: g.checkouts,
      payments: g.payments,
      gross_eur: fixed(gross),
      tax_eur: fixed(tax),
      llm_usd: fixed(nano, 9),
      llm_eur: model === null ? "" : fixed(model),
      new_customers: g.customers,
      refund_count: g.refund_count,
      net_revenue_eur: fixed(gross - tax),
      net_contribution_eur: contribution === null ? "" : fixed(contribution),
      cac_eur: cac,
      stop_loss: stop,
      ads_eur: spend === null ? "" : fixed(spend),
      fees_eur: fixed(fees),
      refunds_eur: fixed(refunds),
      other_eur: fixed(BigInt(e?.otherCents ?? 0)),
      net_eur: net,
      status:
        [
          BigInt(g.missing) > 0n ? "missing tax or model price" : "",
          model === null ? "missing exchange rate" : "",
          spend === null ? "missing ad spend" : "",
        ]
          .filter(Boolean)
          .join(", ") || "complete",
    });
  }
  return rows;
}

const columns = [
  "Google Click ID",
  "Conversion Name",
  "Conversion Time",
  "Conversion Value",
  "Conversion Currency",
  "Order ID",
  "Ad User Data",
  "Ad Personalization",
];
export async function offline(
  db: ClientBase | Pool,
  bounds: [Date, Date],
  name: string,
) {
  const result = await db.query<{
    gclid: string;
    event_key: string;
    created_at: Date;
    revenue_cents: number;
  }>(
    "select gclid,event_key,created_at,revenue_cents from ad_attribution_events where kind='payment_succeeded' and consented_at is not null and gclid is not null and revenue_cents>0 and " +
      range +
      " order by created_at,event_key",
    bounds,
  );
  return csv(
    result.rows.map((r) => ({
      "Google Click ID": r.gclid,
      "Conversion Name": name,
      "Conversion Time":
        r.created_at.toISOString().slice(0, 19).replace("T", " ") + "+0000",
      "Conversion Value": fixed(BigInt(r.revenue_cents)),
      "Conversion Currency": "EUR",
      "Order ID": createHash("sha256").update(r.event_key).digest("hex"),
      "Ad User Data": "Granted",
      "Ad Personalization": "Denied",
    })),
    columns,
  );
}
const daily = z.array(
  z
    .object({
      date: z.string().date(),
      country: z.string().regex(/^[A-Z]{2}$/),
      bank: z.string().regex(/^[a-z0-9-]+$/),
      campaign: z.string().min(1).max(160),
      adSpendCents: cents,
      clicks: cents.optional(),
    })
    .strict(),
);
export function dailyExpenses(
  raw: string | undefined,
  [from, until]: [Date, Date],
) {
  const merged = new Map<string, Expense>();
  for (const { date, ...row } of daily.parse(JSON.parse(raw || "[]"))) {
    if (new Date(date) < from || new Date(date) >= until) continue;
    const previous = merged.get(key(row));
    merged.set(key(row), {
      ...row,
      ...(row.clicks !== undefined || previous?.clicks !== undefined
        ? { clicks: cents.parse((row.clicks ?? 0) + (previous?.clicks ?? 0)) }
        : {}),
      adSpendCents: cents.parse(
        row.adSpendCents + (previous?.adSpendCents ?? 0),
      ),
    });
  }
  return [...merged.values()];
}
export function perVisitor(cents: bigint | null, visitors: bigint) {
  if (cents === null || visitors === 0n) return "";
  return fixed(
    (cents * 100n + (cents < 0n ? -1n : 1n) * (visitors / 2n)) / visitors,
    4,
  );
}
export async function variantReport(
  db: ClientBase | Pool,
  bounds: [Date, Date],
  costs: Expense[],
  fx?: string,
) {
  const rows = await report(db, bounds, costs, fx, true);
  const visitors = await db.query<{ variant: string; visitors: string }>(
    "select price_variant variant,count(distinct experiment_visitor) visitors from ad_attribution_events where kind='page_view' and consented_at is not null and price_variant is not null and " +
      range +
      " group by 1",
    bounds,
  );
  return ["A", "B"].map((price_variant) => {
    const n = BigInt(
      visitors.rows.find((r) => r.variant === price_variant)?.visitors ?? 0,
    );
    const cohort = rows.filter((r) => r.price_variant === price_variant);
    const net =
      cohort.length && cohort.every((r) => r.net_contribution_eur)
        ? cohort.reduce(
            (sum, r) => sum + BigInt(r.net_contribution_eur!.replace(".", "")),
            0n,
          )
        : null;
    return {
      price_variant,
      visitors: String(n),
      net_contribution_eur: net === null ? "" : fixed(net),
      net_per_visitor_eur: perVisitor(net, n),
    };
  });
}
