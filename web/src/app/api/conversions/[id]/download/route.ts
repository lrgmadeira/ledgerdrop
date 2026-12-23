import { readFile } from "node:fs/promises";
import { NextRequest } from "next/server";
import { db } from "@/db";
import { identity, ownedJob } from "@/lib/session";
import { basePath, formats, suffix } from "@/lib/preview";
import { lockJob, wallet, unlock, ready, failJob } from "@/lib/wallet";
import { z } from "zod";

type Context = { params: Promise<{ id: string }> };
async function download(req: NextRequest, ctx: Context, buy: boolean) {
  const actor = await identity();
  if (!actor) return new Response(null, { status: 404 });
  if (buy && actor.id && req.headers.get("origin") !== process.env.APP_URL)
    return new Response(null, { status: 403 });
  const { id } = await ctx.params;
  const job = await ownedJob(id, actor);
  const format = z
    .enum(formats)
    .safeParse(req.nextUrl.searchParams.get("format") ?? "xlsx");
  if (
    job?.unlockedAt &&
    job.reconciliation?.preview_only &&
    ["queued", "processing"].includes(job.status)
  )
    return Response.json({ status: job.status }, { status: 202 });
  if (!job || !format.success || !ready(job))
    return new Response(null, { status: 404 });
  const required = () =>
    Response.json({ error: "payment_required" }, { status: 402 });
  if (!job.unlockedAt && !buy) return required();
  const file = job.id + suffix(format.data);

  if (!job.unlockedAt) {
    const allowed = await db.transaction(async (tx) => {
      const current = await lockJob(tx, id);
      if (!current) return false;
      if (current.unlockedAt) return true;
      if (!ready(current)) return false;
      if (actor.userId)
        return unlock(tx, current, await wallet(tx, { userId: actor.userId }));
      if (actor.id)
        return unlock(
          tx,
          current,
          await wallet(tx, { guestSessionId: actor.id }),
        );
      return false;
    });
    if (!allowed) return required();
  }
  if (job.reconciliation?.preview_only)
    return Response.json({ status: "queued" }, { status: 202 });
  const data = await readFile(basePath(id) + suffix(format.data)).catch(
    async (e: NodeJS.ErrnoException) => {
      if (e.code === "ENOENT") await failJob(id, "Missing export", true);
      return null;
    },
  );
  if (!data) return new Response(null, { status: 410 });
  return new Response(data, {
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
