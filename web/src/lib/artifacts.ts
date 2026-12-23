import { readFile, readdir, rm, stat } from "node:fs/promises";
import { eq, lte } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { conversionJobs as jobs, usageMetrics } from "@/db/schema";
import { conversionQueue } from "./queue";
import { jobDir, basePath, storage, ttlMs } from "./preview";
import { meter, recordUsage } from "./attribution";
import { failJob } from "./wallet";

export async function meterJob(id: string) {
  const lines = await readFile(basePath(id) + ".usage", "utf8").catch(
    (err: NodeJS.ErrnoException) => {
      if (err.code === "ENOENT") return "";
      throw err;
    },
  );
  if (!lines) return;
  await db.transaction(async (tx) => {
    for (const line of lines.trim().split("\n")) {
      const parsed = meter.parse(JSON.parse(line));
      await recordUsage(tx, id, parsed);
    }
  });
}
export async function eraseJob(id: string, reason: "expired" | "manual") {
  const dir = jobDir(id);
  // A paid job that expires before producing its export must release the debit.
  await failJob(id, reason === "manual" ? "Deleted" : "Expired");
  await meterJob(id).catch(() => console.error("Meter ingestion pending"));
  await db.transaction(async (tx) => {
    const removed = await tx
      .delete(jobs)
      .where(eq(jobs.id, id))
      .returning({ id: jobs.id });
    await rm(dir, { recursive: true, force: true });
    if (removed.length)
      await tx
        .insert(usageMetrics)
        .values({ metric: "purge", value: "1", dimensions: { reason } });
  });
  for (const key of [id, "paid-" + id]) {
    const job = await conversionQueue().getJob(key);
    if (job && !(await job.isActive())) await job.remove();
  }
  return new Date().toISOString();
}
export async function purgeExpired(now = new Date(), sweep = true) {
  const expired = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(lte(jobs.expiresAt, now));
  for (const { id } of expired) await eraseJob(id, "expired");
  if (!sweep) return;
  for (const id of await readdir(storage)) {
    if (!z.string().uuid().safeParse(id).success) continue;
    const dir = jobDir(id);
    const info = await stat(dir).catch(() => null);
    if (
      info &&
      (info.birthtimeMs > 0 ? info.birthtimeMs : info.mtimeMs) <=
        now.getTime() - ttlMs
    )
      await eraseJob(id, "expired");
  }
}
