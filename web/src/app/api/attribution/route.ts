import { cookies } from "next/headers";
import { experiment } from "@/lib/experiment";
import { db } from "@/db";
import { currentGuest, ensureGuest, ownedJob } from "@/lib/session";
import { capture, track, revoke, landing } from "@/lib/attribution";
import { takeRateLimit } from "@/lib/queue";
import { z } from "zod";

export async function POST(req: Request) {
  if (req.headers.get("origin") !== process.env.APP_URL)
    return new Response(null, { status: 403 });
  if (
    !(await takeRateLimit(
      "attribution:" + req.headers.get("x-forwarded-for"),
      100,
      60,
    ))
  )
    return new Response(null, { status: 429 });
  const body = await req.json().catch(() => null);
  if (body?.consent === false) {
    const actor = await currentGuest();
    if (actor) await db.transaction((tx) => revoke(tx, actor.id));
  } else if (body?.consent === true) {
    const parsed = landing.safeParse(body);
    if (!parsed.success) return new Response(null, { status: 400 });
    const actor = await ensureGuest();
    const offer = experiment((await cookies()).get("sd_price")?.value);
    await db.transaction((tx) => capture(tx, actor.id, parsed.data, offer));
  } else if (z.string().uuid().safeParse(body?.job).success) {
    const job = await ownedJob(body.job);
    if (!job?.reconciliation) return new Response(null, { status: 404 });
    await db.transaction((tx) =>
      track(tx, "preview_shown", job.id, null, "pdf_uploaded:" + job.id),
    );
  } else return new Response(null, { status: 400 });
  return new Response(null, { status: 204 });
}
