import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import {
  creditWallets as wallets,
  creditLedger as ledger,
  conversionJobs as jobs,
  subscriptions,
  usageMetrics,
} from "@/db/schema";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type Job = typeof jobs.$inferSelect;
type Owner = { userId: string } | { guestSessionId: string };

export async function accountant(userId: string) {
  const [active] = await db
    .select({ id: subscriptions.id })
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.userId, userId),
        eq(subscriptions.planCode, "ACCOUNTANT_MONTHLY"),
        eq(subscriptions.status, "active"),
        gt(subscriptions.currentPeriodEnd, new Date()),
      ),
    )
    .limit(1);
  return Boolean(active);
}

export async function wallet(tx: Tx, owner: Owner) {
  await tx.insert(wallets).values(owner).onConflictDoNothing();
  const [item] = await tx
    .select()
    .from(wallets)
    .where(
      "userId" in owner
        ? eq(wallets.userId, owner.userId)
        : eq(wallets.guestSessionId, owner.guestSessionId),
    )
    .for("update");
  if (!item) throw Error("Wallet unavailable");
  return item;
}

export async function post(
  tx: Tx,
  w: typeof wallets.$inferSelect,
  amount: number,
  kind: "purchase" | "refund" | "reservation",
  key: string,
  ref: string,
) {
  const balance = w.balance + amount;
  if (
    !Number.isSafeInteger(balance) ||
    balance < 0 ||
    !Number.isSafeInteger(amount) ||
    !amount
  )
    throw Error("Invalid credit adjustment");
  const [entry] = await tx
    .insert(ledger)
    .values({
      walletId: w.id,
      kind,
      amount,
      balanceAfter: balance,
      idempotencyKey: key,
      sourceRef: ref,
    })
    .onConflictDoNothing()
    .returning();
  if (!entry) return false;
  await tx
    .update(wallets)
    .set({ balance, updatedAt: new Date() })
    .where(eq(wallets.id, w.id));
  w.balance = balance;
  return true;
}

// Acquire the document lock before the wallet lock in every path.
export async function lockJob(tx: Tx, id: string) {
  const [job] = await tx
    .select()
    .from(jobs)
    .where(eq(jobs.id, id))
    .for("update");
  return job;
}
export function ready(job: Job) {
  return Boolean(
    job.expiresAt > new Date() &&
      (job.resultStorageKey || job.reconciliation?.preview_only) &&
      (job.reconciliation?.transaction_count ||
        (job.reconciliation?.preview_only &&
          job.reconciliation.page_count > 1)) &&
      ["completed", "review_required"].includes(job.status),
  );
}
export async function unlock(tx: Tx, job: Job, w: typeof wallets.$inferSelect) {
  if (!ready(job)) return false;
  if (job.unlockedAt) return true;
  const count = job.reconciliation?.page_count;
  if (!count || !Number.isSafeInteger(count) || count < 1 || w.balance < count)
    return false;
  if (!(await post(tx, w, -count, "reservation", "unlock:" + job.id, job.id)))
    throw Error("Inconsistent unlock");
  await tx
    .update(jobs)
    .set({
      unlockedAt: new Date(),
      ...(job.reconciliation?.preview_only
        ? { status: "queued" as const, completedAt: null }
        : {}),
    })
    .where(eq(jobs.id, job.id));
  return true;
}

export async function failJob(
  id: string,
  errorCode:
    | "Invalid PDF"
    | "Password-protected PDF"
    | "Missing export"
    | "Extraction failed"
    | "No transactions"
    | "Expired"
    | "Deleted",
  missingExport = false,
) {
  await db.transaction(async (tx) => {
    const job = await lockJob(tx, id);
    if (
      !job ||
      job.status === "failed" ||
      (!missingExport && !["processing", "queued"].includes(job.status))
    )
      return;
    if (errorCode !== "Deleted")
      await tx
        .insert(usageMetrics)
        .values({
          metric: "extraction_failed",
          value: "1",
          dimensions: { stage: job.unlockedAt ? "paid" : "preview" },
        });
    if (job.unlockedAt) {
      const [debit] = await tx
        .select()
        .from(ledger)
        .where(eq(ledger.idempotencyKey, "unlock:" + id));
      if (!debit || debit.amount >= 0) throw Error("Missing debit");
      const [w] = await tx
        .select()
        .from(wallets)
        .where(eq(wallets.id, debit.walletId))
        .for("update");
      if (!w) throw Error("Missing wallet");
      await tx
        .insert(usageMetrics)
        .values({ metric: "credit_refund", value: "1" });
      await post(tx, w, -debit.amount, "refund", "refund:" + id, id);
    }
    await tx
      .update(jobs)
      .set({
        status: "failed",
        completedAt: new Date(),
        errorCode,
        unlockedAt: null,
        resultStorageKey: null,
      })
      .where(eq(jobs.id, id));
  });
}
