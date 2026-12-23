import { alertLabels } from "./alerts";
import type { Row } from "./csv";
import { fixed, rate, dailyExpenses } from "./report";
export type Health = {
  completed: number;
  failed: number;
  paid: number;
  verified: number;
  creditRefunds: number;
  waiting: number;
  active: number;
  disk: number;
  queueOk: boolean;
};
function percent(part: number, total: number) {
  return total ? Math.round((part * 1000) / total) / 10 : part ? 100 : 0;
}
export function euroCents(raw: string) {
  if (!/^-?\d+(\.\d{1,2})?$/.test(raw)) throw Error("Invalid EUR amount");
  const [units, fraction = ""] = raw.split(".");
  return BigInt(units! + fraction.padEnd(2, "0"));
}
export function kpi(
  rows: Row[],
  h: Health,
  cap: bigint,
  refundLimit: number,
  fx?: string,
  guard = { minClicks: 30, minSpend: 5000n, totalSpend: 0n, maxSpend: 30000n },
) {
  let net = 0n,
    usd = 0n,
    refunds = 0,
    payments = 0,
    stops = 0,
    customers = 0,
    ads = 0n;
  let incomplete = false,
    unpriced = false,
    missingSpend = false;
  for (const row of rows) {
    if (!row.net_contribution_eur) incomplete = true;
    else net += euroCents(row.net_contribution_eur);
    if (!row.ads_eur) missingSpend = true;
    else ads += euroCents(row.ads_eur);
    if (row.status?.includes("model price")) unpriced = true;
    usd += BigInt(row.llm_usd!.replace(".", ""));
    refunds += Number(row.refund_count);
    payments += Number(row.payments);
    customers += Number(row.new_customers);
    if (
      row.stop_loss === "YES" &&
      Number(row.clicks ?? 0) >= guard.minClicks &&
      row.ads_eur &&
      euroCents(row.ads_eur) >= guard.minSpend
    )
      stops++;
  }
  const failures = percent(h.failed, h.completed + h.failed);
  const verification = percent(h.verified, h.paid);
  const moneyRefund = percent(refunds, payments);
  const credits = percent(h.creditRefunds, h.paid + h.creditRefunds);
  const multiplier = rate(fx);
  const api =
    usd === 0n
      ? 0n
      : multiplier === null
        ? null
        : (usd * multiplier + 5000000000000n) / 10000000000000n;
  const alerts: string[] = [];
  if (!h.queueOk) alerts.push("QUEUE");
  if (h.disk >= 90) alerts.push("DISK");
  if (h.failed * 100 > 5 * (h.failed + h.completed)) alerts.push("FAILURES");
  if (
    refunds * 100 > payments * refundLimit ||
    h.creditRefunds * 100 > (h.paid + h.creditRefunds) * refundLimit
  )
    alerts.push("REFUNDS");
  if (api === null || unpriced) alerts.push("API_COST_UNKNOWN");
  if (
    multiplier !== null &&
    cap > 0n &&
    usd * multiplier >= cap * 10000000000000n
  )
    alerts.push("API_CAP");
  if (guard.totalSpend >= guard.maxSpend || ads >= guard.maxSpend)
    alerts.push("AD_CAP");
  if (stops) alerts.push("CAC");
  if (missingSpend) alerts.push("AD_SPEND_MISSING");
  const t = alertLabels();
  const text = [
    t.waiting + " " + h.waiting + " / " + t.active + " " + h.active,
    t.failed + " " + failures + "%",
    t.verified + " " + (h.paid ? verification + "%" : "—"),
    t.refunds + " " + moneyRefund + "% / " + t.credits + " " + credits + "%",
    t.disk + " " + h.disk + "%",
    t.net + " " + (incomplete ? t.unknown : "€" + fixed(net)),
    "API " + (api === null || unpriced ? t.unknown : "€" + fixed(api)),
    "CAC " +
      (!customers || missingSpend
        ? "—"
        : "€" +
          fixed((ads + BigInt(Math.floor(customers / 2))) / BigInt(customers))),
    t.stops + " " + stops,
  ].join(" · ");
  return { alerts, text, net: incomplete ? null : net };
}
export function totalAdSpend(raw: string | undefined, until: Date) {
  return dailyExpenses(raw, [new Date(0), until]).reduce(
    (total, row) => total + BigInt(row.adSpendCents),
    0n,
  );
}
