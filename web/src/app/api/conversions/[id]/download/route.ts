import { readFile } from "node:fs/promises";
import { and, eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { db } from "@/db";
import { creditLedger, creditWallets } from "@/db/schema";
import { ownedJob } from "@/lib/session";
import { storage, formats, suffix } from "@/lib/preview";
import { z } from "zod";

type Context = { params: Promise<{ id: string }> };
async function download(req: NextRequest, ctx: Context, unlock: boolean) {
  if (unlock && req.headers.get("origin") !== process.env.APP_URL)
    return new Response(null, { status: 403 });
  const { id } = await ctx.params;
  const job = await ownedJob(id);
  const format = z
    .enum(formats)
    .safeParse(req.nextUrl.searchParams.get("format") ?? "xlsx");
  if (
    !format.success ||
    !job?.guestSessionId ||
    !job.resultStorageKey ||
    !["completed", "review_required"].includes(job.status)
  )
    return new Response(null, { status: 404 });
  const guest = job.guestSessionId;
  const file = job.id + suffix(format.data);
  const read = () => readFile(storage + "/" + file).catch(() => null);
  const allowed = await db.transaction(async (tx) => {
    const [wallet] = await tx
      .select()
      .from(creditWallets)
      .where(eq(creditWallets.guestSessionId, guest))
      .for("update");
    if (!wallet) return false;
    const key = "unlock:" + job.id;
    const [paid] = await tx
      .select({ id: creditLedger.id })
      .from(creditLedger)
      .where(
        and(
          eq(creditLedger.walletId, wallet.id),
          eq(creditLedger.idempotencyKey, key),
        ),
      );
    if (paid) return read();
    if (!unlock || wallet.balance < 1) return false;
    const bytes = await read();
    if (!bytes) return null;
    const balance = wallet.balance - 1;
    await tx
      .update(creditWallets)
      .set({ balance, updatedAt: new Date() })
      .where(eq(creditWallets.id, wallet.id));
    await tx
      .insert(creditLedger)
      .values({
        walletId: wallet.id,
        kind: "reservation",
        amount: -1,
        balanceAfter: balance,
        idempotencyKey: key,
        sourceRef: job.id,
      });
    return bytes;
  });
  if (allowed === null) return new Response(null, { status: 410 });
  if (!allowed)
    return Response.json({ error: "payment_required" }, { status: 402 });
  return new Response(allowed, {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Disposition": 'attachment; filename="' + file + '"',
      "Content-Type":
        format.data === "xlsx"
          ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          : "text/csv; charset=utf-8",
    },
  });
}
export function GET(req: NextRequest, ctx: Context) {
  return download(req, ctx, false);
}
export function POST(req: NextRequest, ctx: Context) {
  return download(req, ctx, true);
}
