import Stripe from "stripe";
import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { creditWallets, guestSessions } from "@/db/schema";
import { env } from "@/lib/env";
import { isLocale, defaultLocale } from "@/lib/locales";
import { takeRateLimit } from "@/lib/queue";

export const runtime = "nodejs";
export async function POST(request: NextRequest): Promise<NextResponse> {
  const address = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!(await takeRateLimit(`checkout:${address}`, 10, 60))) return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: { "Retry-After": "60" } });
  if (!env.STRIPE_SECRET_KEY || !env.STRIPE_PRICE_STARTER) return NextResponse.json({ error: "checkout_not_configured" }, { status: 503 });
  const stripe = new Stripe(env.STRIPE_SECRET_KEY);
  const form = await request.formData().catch(() => null);
  const requestedLocale = String(form?.get("locale") ?? defaultLocale);
  const locale = isLocale(requestedLocale) ? requestedLocale : defaultLocale;
  const jar = await cookies();
  let token = jar.get("ld_guest")?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const expiry = new Date(Date.now() + 30 * 86_400_000);
  const inserted = await db.insert(guestSessions).values({ tokenHash, expiresAt: expiry }).onConflictDoNothing().returning({ id: guestSessions.id });
  const [session] = inserted.length ? inserted : await db.select({ id: guestSessions.id }).from(guestSessions).where(and(eq(guestSessions.tokenHash, tokenHash), gt(guestSessions.expiresAt, new Date()))).limit(1);
  if (!session) return NextResponse.json({ error: "session_expired" }, { status: 401 });
  await db.insert(creditWallets).values({ guestSessionId: session.id, balance: 0 }).onConflictDoNothing();
  const baseUrl = process.env.APP_URL ?? "http://localhost:3000";
  const checkout = await stripe.checkout.sessions.create({ mode: "payment", line_items: [{ price: env.STRIPE_PRICE_STARTER, quantity: 1 }], success_url: `${baseUrl}/${locale}/dashboard?checkout=success`, cancel_url: `${baseUrl}/${locale}#pricing`, allow_promotion_codes: true, billing_address_collection: "auto", metadata: { product: "ledgerdrop_credit_pack", guestSessionId: session.id, credits: "100" } });
  if (!checkout.url) return NextResponse.json({ error: "checkout_unavailable" }, { status: 502 });
  const response = NextResponse.redirect(checkout.url, 303);
  response.cookies.set("ld_guest", token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return response;
}
