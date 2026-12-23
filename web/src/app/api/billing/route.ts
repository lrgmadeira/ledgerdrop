import { and, eq, or } from "drizzle-orm";
import { NextResponse, NextRequest } from "next/server";
import { db } from "@/db";
import { users, checkouts } from "@/db/schema";
import { currentGuest, randomToken, digest } from "@/lib/session";
import { accountant } from "@/lib/wallet";
import { stripe } from "@/lib/stripe";
import { formats } from "@/lib/preview";
import { isLocale } from "@/lib/locales";
import { z } from "zod";

export async function GET(req: NextRequest) {
  const actor = await currentGuest();
  if (!actor) return new Response(null, { status: 404 });
  const [order] = await db
    .select({ paidAt: checkouts.paidAt, jobId: checkouts.jobId })
    .from(checkouts)
    .where(
      and(
        eq(checkouts.id, req.nextUrl.searchParams.get("checkout") ?? ""),
        or(
          eq(checkouts.guestId, actor.id),
          actor.userId ? eq(checkouts.userId, actor.userId) : undefined,
        ),
      ),
    );
  if (!order) return new Response(null, { status: 404 });
  return Response.json(
    { paid: !!order.paidAt, jobId: order.jobId },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function POST(req: Request) {
  const base = process.env.APP_URL;
  const actor = await currentGuest();
  if (!actor?.userId || !base || req.headers.get("origin") !== base)
    return new Response(null, { status: 403 });
  const form = await req.formData();
  const locale = String(form.get("locale"));
  if (!isLocale(locale)) return new Response(null, { status: 400 });
  const back = base + "/" + locale + "/dashboard";
  const owner = eq(users.id, actor.userId);
  switch (form.get("action")) {
    case "portal": {
      const customer = String(form.get("customer"));
      const [purchase] = await db
        .select()
        .from(checkouts)
        .where(
          and(
            eq(checkouts.userId, actor.userId),
            eq(checkouts.customerId, customer),
          ),
        );
      if (!purchase?.paidAt) return new Response(null, { status: 403 });
      try {
        const portal = await stripe().billingPortal.sessions.create({
          customer,
          return_url: back,
        });
        return NextResponse.redirect(portal.url, 303);
      } catch {
        return new Response("Portal unavailable", { status: 503 });
      }
    }
    case "key":
    case "revoke": {
      if (form.get("action") === "key" && !(await accountant(actor.userId)))
        return new Response(null, { status: 403 });
      const key = form.get("action") === "key" ? "sd_" + randomToken() : null;
      await db
        .update(users)
        .set({ apiKeyHash: key ? digest(key) : null })
        .where(owner);
      return Response.json(
        { key },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    case "format": {
      const format = z.enum(formats).safeParse(form.get("format"));
      if (!format.success) return new Response(null, { status: 400 });
      await db.update(users).set({ defaultFormat: format.data }).where(owner);
      return NextResponse.redirect(back, 303);
    }
    default:
      return new Response(null, { status: 400 });
  }
}
