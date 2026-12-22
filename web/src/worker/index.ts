import { Worker, Job } from "bullmq";
import { and, eq, lt } from "drizzle-orm";
import { unlink } from "node:fs/promises";
import path from "node:path";
import { db } from "@/db";
import { conversionJobs, creditLedger, creditWallets } from "@/db/schema";
import { connection } from "@/lib/queue";
import { env } from "@/lib/env";

interface ConversionPayload { jobId: string }
const worker = new Worker<ConversionPayload>("conversion", async (job: Job<ConversionPayload>) => {
  await db.update(conversionJobs).set({ status: "processing" }).where(and(eq(conversionJobs.id, job.data.jobId), eq(conversionJobs.status, "queued")));
  const response = await fetch(new URL("/convert", env.EXTRACTOR_URL), { method: "POST", headers: { "Content-Type": "application/json", "X-Internal-Job": job.data.jobId }, body: JSON.stringify({ job_id: job.data.jobId }), signal: AbortSignal.timeout(120_000) });
  if (!response.ok) throw new Error(`Extractor failed with ${response.status}`);
  const result = await response.json() as { status: "completed" | "review_required"; reconciliation: Record<string, string | number | boolean | null>; output_file: string | null };
  await db.update(conversionJobs).set({ status: result.status, reconciliation: result.reconciliation, resultStorageKey: result.output_file, completedAt: new Date() }).where(eq(conversionJobs.id, job.data.jobId));
}, { connection, concurrency: 4, limiter: { max: 30, duration: 60_000 } });
worker.on("failed", async (job) => {
  if (job?.attemptsMade && job.attemptsMade >= (job.opts.attempts ?? 1)) {
    await db.transaction(async (tx) => {
      const [conversion] = await tx.select({ guestSessionId: conversionJobs.guestSessionId }).from(conversionJobs).where(eq(conversionJobs.id, job.data.jobId)).limit(1);
      await tx.update(conversionJobs).set({ status: "failed", errorCode: "extraction_failed", completedAt: new Date() }).where(eq(conversionJobs.id, job.data.jobId));
      if (!conversion?.guestSessionId) return;
      const [wallet] = await tx.select({ id: creditWallets.id, balance: creditWallets.balance }).from(creditWallets).where(eq(creditWallets.guestSessionId, conversion.guestSessionId)).for("update").limit(1);
      if (!wallet) return;
      const balanceAfter = wallet.balance + 1;
      await tx.update(creditWallets).set({ balance: balanceAfter, updatedAt: new Date() }).where(eq(creditWallets.id, wallet.id));
      await tx.insert(creditLedger).values({ walletId: wallet.id, kind: "release", amount: 1, balanceAfter, idempotencyKey: `release:${job.data.jobId}`, sourceRef: job.data.jobId });
    });
  }
});
async function removeExpiredDocuments(): Promise<void> {
  const expired = await db.select({ id: conversionJobs.id, storageKey: conversionJobs.storageKey, resultStorageKey: conversionJobs.resultStorageKey }).from(conversionJobs).where(lt(conversionJobs.expiresAt, new Date())).limit(100);
  for (const job of expired) {
    for (const key of [job.storageKey, job.resultStorageKey, `${job.id}.csv`]) {
      if (key) await unlink(path.join("/var/lib/ledgerdrop/jobs", key)).catch(() => undefined);
    }
    await db.delete(conversionJobs).where(eq(conversionJobs.id, job.id));
  }
}
const cleanupTimer = setInterval(() => { void removeExpiredDocuments().catch((error: unknown) => console.error("document cleanup failed", error)); }, 60 * 60 * 1_000);
async function shutdown(signal: string): Promise<void> { console.info(`worker stopping: ${signal}`); clearInterval(cleanupTimer); await worker.close(); await connection.quit(); process.exit(0); }
process.on("SIGTERM", () => { void shutdown("SIGTERM"); });
process.on("SIGINT", () => { void shutdown("SIGINT"); });
