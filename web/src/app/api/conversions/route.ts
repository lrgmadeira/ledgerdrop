import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { conversionJobs, creditLedger, creditWallets, guestSessions } from "@/db/schema";
import { conversionQueue, takeRateLimit } from "@/lib/queue";
import { env } from "@/lib/env";

export const runtime = "nodejs";
const storageDir = "/var/lib/ledgerdrop/jobs";
function safeFilename(filename: string): string { return filename.replace(/[\u0000-\u001f\\/]/g, "_").slice(0, 200) || "statement.pdf"; }
export async function POST(request: NextRequest): Promise<NextResponse> {
  const address = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!(await takeRateLimit(`upload:${address}`, 10, 60))) return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: { "Retry-After": "60" } });
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > env.UPLOAD_MAX_BYTES * 10) return NextResponse.json({ error: "upload_too_large" }, { status: 413 });
  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "invalid_form" }, { status: 400 });
  const uploads = form.getAll("files").filter((entry): entry is File => entry instanceof File);
  if (!uploads.length || uploads.length > 10) return NextResponse.json({ error: "invalid_file_count" }, { status: 400 });
  if (uploads.some((file) => file.size < 8 || file.size > env.UPLOAD_MAX_BYTES || (!file.type.includes("pdf") && !file.name.toLowerCase().endsWith(".pdf")))) return NextResponse.json({ error: "invalid_pdf" }, { status: 415 });
  const jar = await cookies();
  let token = jar.get("ld_guest")?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const now = new Date();
  const expiry = new Date(now.getTime() + env.DOCUMENT_RETENTION_DAYS * 86_400_000);
  const sessionRows = await db.insert(guestSessions).values({ tokenHash, expiresAt: expiry }).onConflictDoNothing().returning({ id: guestSessions.id });
  const [session] = sessionRows.length ? sessionRows : await db.select({ id: guestSessions.id }).from(guestSessions).where(and(eq(guestSessions.tokenHash, tokenHash), gt(guestSessions.expiresAt, now))).limit(1);
  if (!session) return NextResponse.json({ error: "session_expired" }, { status: 401 });
  const [wallet] = await db.insert(creditWallets).values({ guestSessionId: session.id, balance: 1 }).onConflictDoNothing().returning({ id: creditWallets.id });
  if (wallet) {
    await db.insert(creditLedger).values({ walletId: wallet.id, kind: "grant", amount: 1, balanceAfter: 1, idempotencyKey: `welcome:${session.id}`, metadata: { reason: "first_conversion_credit" } });
  } else {
    const [existingWallet] = await db.select({ id: creditWallets.id }).from(creditWallets).where(eq(creditWallets.guestSessionId, session.id)).limit(1);
    if (!existingWallet) return NextResponse.json({ error: "wallet_unavailable" }, { status: 500 });
  }
  const [existingWallet] = await db.select({ id: creditWallets.id, balance: creditWallets.balance }).from(creditWallets).where(eq(creditWallets.guestSessionId, session.id)).limit(1);
  if (!existingWallet || existingWallet.balance < uploads.length) {
    const response = NextResponse.json({ error: "insufficient_credits" }, { status: 402 });
    response.cookies.set("ld_guest", token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
    return response;
  }
  await mkdir(storageDir, { recursive: true, mode: 0o700 });
  const created: Array<{ id: string; storageKey: string; file: File }> = [];
  let persisted = false;
  try {
    const contents = await Promise.all(uploads.map(async (file) => ({ file, bytes: Buffer.from(await file.arrayBuffer()) })));
    if (contents.some(({ bytes }) => bytes.subarray(0, 5).toString("ascii") !== "%PDF-")) return NextResponse.json({ error: "invalid_pdf_signature" }, { status: 415 });
    for (const { file, bytes } of contents) {
      const id = randomUUID();
      const storageKey = `${id}.pdf`;
      const target = path.join(storageDir, storageKey);
      await writeFile(target, bytes, { flag: "wx", mode: 0o600 });
      created.push({ id, storageKey, file });
    }
    await db.transaction(async (tx) => {
      const [lockedWallet] = await tx.select({ id: creditWallets.id, balance: creditWallets.balance }).from(creditWallets).where(eq(creditWallets.guestSessionId, session.id)).for("update").limit(1);
      if (!lockedWallet || lockedWallet.balance < created.length) throw new Error("insufficient credits");
      const balanceAfter = lockedWallet.balance - created.length;
      await tx.update(creditWallets).set({ balance: balanceAfter, updatedAt: new Date() }).where(eq(creditWallets.id, lockedWallet.id));
      await tx.insert(creditLedger).values({ walletId: lockedWallet.id, kind: "reservation", amount: -created.length, balanceAfter, idempotencyKey: `convert:${created.map(({ id }) => id).sort().join(":")}`, sourceRef: created[0]?.id ?? null });
      for (const item of created) await tx.insert(conversionJobs).values({ id: item.id, guestSessionId: session.id, sourceName: safeFilename(item.file.name), sourceMime: "application/pdf", sourceBytes: item.file.size, storageKey: item.storageKey, expiresAt: expiry });
    });
    persisted = true;
    await conversionQueue.addBulk(created.map((item) => ({ name: "convert", data: { jobId: item.id }, opts: { jobId: item.id } })));
  } catch {
    if (persisted && existingWallet) {
      await db.transaction(async (tx) => {
        const [lockedWallet] = await tx.select({ id: creditWallets.id, balance: creditWallets.balance }).from(creditWallets).where(eq(creditWallets.id, existingWallet.id)).for("update").limit(1);
        if (lockedWallet) {
          const balanceAfter = lockedWallet.balance + created.length;
          await tx.update(creditWallets).set({ balance: balanceAfter, updatedAt: new Date() }).where(eq(creditWallets.id, lockedWallet.id));
          await tx.insert(creditLedger).values({ walletId: lockedWallet.id, kind: "release", amount: created.length, balanceAfter, idempotencyKey: `release:batch:${created.map(({ id }) => id).sort().join(":")}`, sourceRef: created[0]?.id ?? null });
        }
        for (const item of created) await tx.update(conversionJobs).set({ status: "failed", errorCode: "queue_unavailable", completedAt: new Date() }).where(eq(conversionJobs.id, item.id));
      });
    }
    await Promise.all(created.map(async (item) => import("node:fs/promises").then((fs) => fs.unlink(path.join(storageDir, item.storageKey)).catch(() => undefined))));
    return NextResponse.json({ error: "conversion_unavailable" }, { status: 503 });
  }
  const response = NextResponse.json({ jobs: created.map(({ id }) => ({ id, status: "queued" })) }, { status: 202 });
  response.cookies.set("ld_guest", token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return response;
}
