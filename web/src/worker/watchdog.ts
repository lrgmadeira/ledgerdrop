import { protectLogs } from "@/lib/logging.mjs";
import { statfs } from "node:fs/promises";
import { z } from "zod";
import { pool } from "@/db";
import { conversionQueue } from "@/lib/queue";
import { storage } from "@/lib/preview";
import { report, dailyExpenses } from "@/lib/report";
import { euroCents, kpi } from "@/lib/kpi";

async function notify(key: string, text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN,
    chat = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chat) return;
  const sent = await pool.query(
    "insert into usage_metrics(event_key,metric,value) values($1,'watchdog_notice',1) on conflict do nothing returning id",
    [key],
  );
  if (!sent.rowCount) return;
  try {
    const res = await fetch(
      "https://api.telegram.org/bot" + token + "/sendMessage",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chat, text }),
        signal: AbortSignal.timeout(8000),
        redirect: "error",
      },
    );
    if (!res.ok || !(await res.json()).ok) throw Error("Telegram failed");
  } catch {
    await pool.query("delete from usage_metrics where event_key=$1", [key]);
    throw Error("Notification failed");
  }
}
export async function inspectDay(start: Date, digest: boolean) {
  const date = start.toISOString().slice(0, 10);
  const bounds: [Date, Date] = [start, new Date(+start + 86400000)];
  const fx = process.env.USD_TO_EUR;
  const rows = await report(
    pool,
    bounds,
    dailyExpenses(process.env.AD_SPEND_JSON, bounds),
    fx,
  );
  const metrics = await pool.query<{ metric: string; n: number }>(
    "select metric,count(*)::int n from usage_metrics where recorded_at >= $1 and recorded_at < $2 group by metric",
    bounds,
  );
  const counts = new Map(metrics.rows.map((r) => [r.metric, r.n]));
  const {
    rows: [result],
  } = await pool.query<{ paid: number; verified: number }>(
    "select count(*)::int paid,count(*) filter(where dimensions->>'status'='VERIFIED')::int verified from usage_metrics where metric='extraction_completed' and dimensions->>'stage'='paid' and recorded_at >= $1 and recorded_at < $2",
    bounds,
  );
  const disk = Math.max(
    ...(await Promise.all(
      [storage, "/"].map(async (path) => {
        const fs = await statfs(path);
        return Math.round(
          (100 * (fs.blocks - fs.bavail)) / Math.max(1, fs.blocks),
        );
      }),
    )),
  );
  const q = await conversionQueue()
    .getJobCounts("waiting", "active", "failed")
    .catch(() => null);
  const workers = await conversionQueue()
    .getWorkers()
    .catch(() => []);
  const stalled = await pool.query(
    "select id from conversion_jobs where status='queued' and created_at<now()-interval '10 minutes' limit 1",
  );
  const health = {
    disk,
    queueOk: workers.length > 0 && !!q && !q.failed && !stalled.rowCount,
    waiting: q?.waiting ?? 0,
    active: q?.active ?? 0,
    completed: counts.get("extraction_completed") ?? 0,
    paid: result?.paid ?? 0,
    verified: result?.verified ?? 0,
    failed: counts.get("extraction_failed") ?? 0,
    creditRefunds: counts.get("credit_refund") ?? 0,
  };
  const cap = euroCents(process.env.DAILY_API_SPEND_CAP_EUR || "10");
  const threshold = z.coerce
    .number()
    .min(0)
    .max(100)
    .parse(process.env.REFUND_ALERT_PERCENT || 5);
  const status = kpi(rows, health, cap, threshold, fx);
  if (digest) {
    if (status.net !== null)
      await pool.query(
        "insert into usage_metrics(event_key,metric,value) values($1,'net_contribution_cents',$2) on conflict(event_key) do update set value=excluded.value",
        ["net:" + date, String(status.net)],
      );
    await notify(
      "digest:" + date,
      "LedgerDrop " + date + " UTC · " + status.text,
    );
  } else {
    for (const code of status.alerts)
      await notify(
        "alert:" + date + ":" + code,
        "LedgerDrop " + code + " · " + status.text,
      );
  }
}
export async function watchdog() {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  try {
    await inspectDay(today, false);
    const yesterday = new Date(+today - 86400000);
    const delivered = await pool.query(
      "select id from usage_metrics where event_key=$1",
      ["digest:" + yesterday.toISOString().slice(0, 10)],
    );
    if (!delivered.rowCount) await inspectDay(yesterday, true);
  } catch {
    console.error("Watchdog unavailable");
  }
  setTimeout(() => void watchdog(), 60000);
}
protectLogs();
if (process.argv.includes("--check")) {
  await inspectDay(new Date(new Date().toISOString().slice(0, 10)), false);
  await conversionQueue().close();
  await pool.end();
  process.exit(0);
} else void watchdog();
