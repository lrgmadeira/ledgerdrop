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
      stripeFeesCents: cents,
      refundCents: cents,
      otherCents: cents,
    })
    .strict(),
);
type Expense = z.infer<typeof expenses>[number];
type Group = Pick<Expense, "country" | "bank" | "campaign">;
type Totals = Group &
  Record<
    | "page_views"
    | "uploads"
    | "previews"
    | "checkouts"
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
function fixed(value: bigint, digits = 2) {
  const n = (value < 0n ? -value : value).toString().padStart(digits + 1, "0");
  return (value < 0n ? "-" : "") + n.slice(0, -digits) + "." + n.slice(-digits);
}
function rate(input?: string) {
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
) {
  const multiplier = rate(fx);
  const totals = await db.query<Totals>(
    "select coalesce(country,'') country, coalesce(landing_bank_slug,'') bank, coalesce(campaign,'') campaign," +
      " count(*) filter(where kind='page_view') page_views,count(*) filter(where kind='pdf_uploaded') uploads," +
      " count(*) filter(where kind='preview_shown') previews,count(*) filter(where kind='checkout_started') checkouts," +
      " count(*) filter(where kind='payment_succeeded') payments, coalesce(sum(revenue_cents),0) gross,coalesce(sum(tax_cents),0) tax," +
      " coalesce(sum(llm_usd_nano),0) nano,count(*) filter(where kind='llm_usage' and llm_usd_nano is null or kind='payment_succeeded' and tax_cents is null) missing" +
      " from ad_attribution_events where kind is not null and " +
      range +
      " group by 1,2,3 order by 1,2,3",
    bounds,
  );
  const groups = new Map(totals.rows.map((g) => [key(g), g]));
  const external = new Map<string, Expense>();
  for (const e of costs) {
    if (external.has(key(e))) throw Error("Duplicate expense group");
    external.set(key(e), e);
    if (!groups.has(key(e)))
      groups.set(key(e), {
        country: e.country,
        bank: e.bank,
        campaign: e.campaign,
        page_views: "0",
        uploads: "0",
        previews: "0",
        checkouts: "0",
        payments: "0",
        gross: "0",
        tax: "0",
        nano: "0",
        missing: "0",
      });
  }
  const rows: Row[] = [];
  for (const [id, g] of groups) {
    const e = external.get(id);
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
    const contribution =
      model === null || BigInt(g.missing) > 0n ? null : gross - tax - model;
    const net =
      e && contribution !== null
        ? fixed(
            contribution -
              BigInt(e.adSpendCents) -
              BigInt(e.stripeFeesCents) -
              BigInt(e.refundCents) -
              BigInt(e.otherCents),
          )
        : "";
    rows.push({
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
      contribution_eur: contribution === null ? "" : fixed(contribution),
      ads_eur: e ? fixed(BigInt(e.adSpendCents)) : "",
      fees_eur: e ? fixed(BigInt(e.stripeFeesCents)) : "",
      refunds_eur: e ? fixed(BigInt(e.refundCents)) : "",
      other_eur: e ? fixed(BigInt(e.otherCents)) : "",
      net_eur: net,
      status:
        [
          BigInt(g.missing) > 0n ? "missing tax or model price" : "",
          model === null ? "missing exchange rate" : "",
          !e ? "missing expenses" : "",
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
