import { meter, recordUsage } from "@/lib/attribution";
import { failJob } from "@/lib/wallet";
import { Worker } from "bullmq";
import { and, eq, gt, inArray, lt } from "drizzle-orm";
import { readFile, readdir, stat, unlink } from "node:fs/promises";
import Redis from "ioredis";
import { z } from "zod";
import { db } from "@/db";
import {
  adAttributionEvents as events,
  conversionJobs as jobs,
} from "@/db/schema";
import { conversionQueue } from "@/lib/queue";
import { previewSchema, storage } from "@/lib/preview";
import { env } from "@/lib/env";

const secret = z.string().min(32).parse(process.env.EXTRACTOR_SECRET);
const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
const active = inArray(jobs.status, ["queued", "processing"]);
async function meterJob(id: string) {
  const lines = await readFile(storage + "/" + id + ".usage", "utf8").catch(
    (err: NodeJS.ErrnoException) => {
      if (err.code === "ENOENT") return "";
      throw err;
    },
  );
  if (!lines) return;
  await db.transaction(async (tx) => {
    for (const line of lines.trim().split("\n")) {
      const parsed = meter.safeParse(JSON.parse(line));
      if (parsed.success) await recordUsage(tx, id, parsed.data);
    }
  });
}
const worker = new Worker<{ jobId: string }>(
  "conversion",
  async (job) => {
    const id = z.string().uuid().parse(job.data.jobId);
    const pending = and(eq(jobs.id, id), active);
    const [claimed] = await db
      .update(jobs)
      .set({ status: "processing" })
      .where(and(pending, gt(jobs.expiresAt, new Date())))
      .returning({ id: jobs.id });
    if (!claimed) return;
    try {
      const response = await fetch(new URL("/convert", env.EXTRACTOR_URL), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + secret,
        },
        body: JSON.stringify({ job_id: id }),
        signal: AbortSignal.timeout(900000),
      });
      if (response.status === 422) {
        const reason = z
          .object({ detail: z.string().max(80) })
          .safeParse(await response.json());
        await failJob(id, reason.success ? reason.data.detail : "Invalid PDF");
        await unlink(storage + "/" + id + ".pdf").catch(() => undefined);
        return;
      }
      if (!response.ok) throw new Error("Extractor unavailable");
      const result = previewSchema.parse(await response.json());
      await db
        .update(jobs)
        .set({
          status:
            result.verification_status === "VERIFIED"
              ? "completed"
              : "review_required",
          reconciliation: result,
          resultStorageKey: result.transaction_count ? id + ".xlsx" : null,
          completedAt: new Date(),
        })
        .where(pending);
      await unlink(storage + "/" + id + ".pdf").catch(() => undefined);
    } catch {
      if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) {
        await failJob(id, "Extraction failed");
      }
      throw new Error("Conversion failed");
    } finally {
      await meterJob(id).catch(() => console.error("Meter ingestion pending"));
    }
  },
  { connection, concurrency: 2 },
);
worker.on("error", () => console.error("Queue unavailable"));

async function recover() {
  const now = new Date();
  const waiting = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(and(active, gt(jobs.expiresAt, now)))
    .limit(500);
  for (const { id } of waiting) {
    const queued = await conversionQueue.getJob(id);
    if (!queued)
      await conversionQueue.add("convert", { jobId: id }, { jobId: id });
    else if (await queued.isFailed()) await failJob(id, "Extraction failed");
  }
}
async function maintain() {
  const now = new Date();
  await db
    .update(events)
    .set({ gclid: null, term: null, guestSessionId: null, consentedAt: null })
    .where(lt(events.consentedAt, new Date(Date.now() - 90 * 86400000)));
  const expired = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(lt(jobs.expiresAt, now))
    .limit(500);
  const files = await readdir(storage);
  for (const { id } of expired) {
    const metered = await meterJob(id).then(
      () => true,
      () => false,
    );
    for (const name of files.filter(
      (name) =>
        name.startsWith(id + ".") && (metered || !name.endsWith(".usage")),
    ))
      await unlink(storage + "/" + name);
    if (metered) await db.delete(jobs).where(eq(jobs.id, id));
    else
      await db
        .update(jobs)
        .set({ reconciliation: null, sourceName: "expired" })
        .where(eq(jobs.id, id));
  }
  for (const name of await readdir(storage)) {
    const path = storage + "/" + name;
    if (
      (await stat(path)).mtimeMs <
      Date.now() - (name.endsWith(".usage") ? 86400000 : 30 * 60_000)
    )
      await unlink(path);
  }
}
async function schedule() {
  try {
    await Promise.all([maintain(), recover()]);
  } catch {
    console.error("Maintenance failed");
  }
  setTimeout(schedule, 15000);
}
void schedule();
process.on("SIGTERM", () => {
  void worker.close().then(() => process.exit(0));
});
