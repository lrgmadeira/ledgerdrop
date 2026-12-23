import { protectLogs } from "@/lib/logging.mjs";
import {
  meterJob,
  purgeExpired,
  incident,
  discardSource,
} from "@/lib/artifacts";

protectLogs();
import { failJob } from "@/lib/wallet";
import { Worker } from "bullmq";
import { and, eq, gt, inArray, lt, isNull, isNotNull } from "drizzle-orm";
import { writeFile, rename } from "node:fs/promises";
import Redis from "ioredis";
import { z } from "zod";
import { db } from "@/db";
import {
  adAttributionEvents as events,
  conversionJobs as jobs,
  usageMetrics,
} from "@/db/schema";
import { conversionQueue } from "@/lib/queue";
import { previewSchema, basePath, summary } from "@/lib/preview";
import { env } from "@/lib/env";

const secret = z.string().min(32).parse(process.env.EXTRACTOR_SECRET);
const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
const active = inArray(jobs.status, ["queued", "processing"]);
const worker = new Worker<{ jobId: string }>(
  "conversion",
  async (job) => {
    const id = z.string().uuid().parse(job.data.jobId);
    const pending = and(
      eq(jobs.id, id),
      active,
      job.id?.startsWith("paid-")
        ? isNotNull(jobs.unlockedAt)
        : isNull(jobs.unlockedAt),
    );
    const [claimed] = await db
      .update(jobs)
      .set({ status: "processing" })
      .where(and(pending, gt(jobs.expiresAt, new Date())))
      .returning();
    if (!claimed) return;
    try {
      const response = await fetch(new URL("/convert", env.EXTRACTOR_URL), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + secret,
        },
        body: JSON.stringify({
          job_id: id,
          preview_only: !claimed.unlockedAt,
          expires: claimed.expiresAt.getTime() / 1000,
        }),
        signal: AbortSignal.timeout(
          Math.max(
            1,
            Math.min(900000, claimed.expiresAt.getTime() - Date.now()),
          ),
        ),
      });
      if (response.status === 429) {
        await incident("api_budget_blocked");
        await failJob(id, "Extraction failed");
        await discardSource(id);
        return;
      }
      if (response.status === 422) {
        const reason = z
          .object({ detail: z.string().max(80) })
          .safeParse(await response.json());
        await failJob(
          id,
          reason.success && reason.data.detail.startsWith("Password-protected")
            ? "Password-protected PDF"
            : "Invalid PDF",
        );
        await discardSource(id);
        return;
      }
      if (!response.ok) throw new Error("Extractor unavailable");
      const result = previewSchema.parse(await response.json());
      if (result.preview_only === Boolean(claimed.unlockedAt)) {
        await incident("privacy_failure");
        throw Error("Stage mismatch");
      }
      if (!result.preview_only && !result.transaction_count) {
        await failJob(id, "No transactions");
        return;
      }
      await meterJob(id);
      const path = basePath(id) + ".preview";
      await writeFile(path + ".tmp", JSON.stringify(result), { mode: 0o600 });
      await rename(path + ".tmp", path);
      await db.transaction(async (tx) => {
        const saved = await tx
          .update(jobs)
          .set({
            status:
              result.verification_status === "VERIFIED"
                ? "completed"
                : "review_required",
            reconciliation: summary(result),
            resultStorageKey: result.preview_only ? null : id + ".xlsx",
            completedAt: new Date(),
          })
          .where(and(pending, gt(jobs.expiresAt, new Date())))
          .returning({ id: jobs.id });
        if (saved.length)
          await tx.insert(usageMetrics).values({
            metric: "extraction_completed",
            value: "1",
            dimensions: {
              stage: result.preview_only ? "preview" : "paid",
              status: result.verification_status,
            },
          });
      });
      if (!result.preview_only) await discardSource(id);
    } catch {
      if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) {
        await failJob(id, "Extraction failed");
      }
      throw new Error("Conversion failed");
    } finally {
      await meterJob(id).catch(() => console.error("Meter ingestion pending"));
    }
  },
  {
    connection,
    concurrency: z.coerce
      .number()
      .int()
      .min(1)
      .max(2)
      .parse(process.env.WORKER_CONCURRENCY ?? "2"),
  },
);
worker.on("error", () => console.error("Queue unavailable"));

async function recover() {
  const now = new Date();
  const waiting = await db
    .select({ id: jobs.id, paid: jobs.unlockedAt })
    .from(jobs)
    .where(and(active, gt(jobs.expiresAt, now)))
    .limit(500);
  for (const { id, paid } of waiting) {
    const key = paid ? "paid-" + id : id;
    const queued = await conversionQueue().getJob(key);
    if (!queued)
      await conversionQueue().add("convert", { jobId: id }, { jobId: key });
    else if (await queued.isFailed()) await failJob(id, "Extraction failed");
  }
}
let lastSweep = 0;
async function schedule() {
  const now = Date.now();
  const sweep = now - lastSweep >= 300000;
  try {
    await purgeExpired(new Date(now), sweep).catch(() =>
      incident("purge_failure"),
    );
    if (sweep) {
      await db
        .update(events)
        .set({
          gclid: null,
          experimentVisitor: null,
          priceVariant: null,
          term: null,
          guestSessionId: null,
          consentedAt: null,
        })
        .where(lt(events.consentedAt, new Date(now - 90 * 86400000)));
      lastSweep = now;
    }
    await recover();
    await writeFile("/tmp/heartbeat", "ok");
  } catch {
    console.error("Maintenance failed");
  }
  setTimeout(schedule, 3000);
}
void schedule();

process.on("SIGTERM", () => {
  void worker.close().then(() => process.exit(0));
});
