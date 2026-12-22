import Stripe from "stripe";
import { NextRequest, NextResponse } from "next/server";
import { ensureGuest } from "@/lib/session";
import { env } from "@/lib/env";
import { isLocale, defaultLocale } from "@/lib/locales";
import { takeRateLimit } from "@/lib/queue";

export const runtime = "nodejs";
export async function POST(request: NextRequest): Promise<NextResponse> {
  if (request.headers.get("origin") !== process.env.APP_URL)
    return new NextResponse(null, { status: 403 });
  const address =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!(await takeRateLimit(`checkout:${address}`, 10, 60)))
    return NextResponse.json(
      { error: "rate_limited" },
      { status: 429, headers: { "Retry-After": "60" } },
    );
  if (
    !env.STRIPE_SECRET_KEY ||
    !env.STRIPE_WEBHOOK_SECRET ||
    !env.STRIPE_PRICE_STARTER
  )
    return NextResponse.json(
      { error: "checkout_not_configured" },
      { status: 503 },
    );
  const stripe = new Stripe(env.STRIPE_SECRET_KEY);
  const form = await request.formData().catch(() => null);
  const requestedLocale = String(form?.get("locale") ?? defaultLocale);
  const locale = isLocale(requestedLocale) ? requestedLocale : defaultLocale;
  const session = await ensureGuest();
  const baseUrl = process.env.APP_URL ?? "http://localhost:3000";
  const checkout = await stripe.checkout.sessions.create({
    mode: "payment",
    line_items: [{ price: env.STRIPE_PRICE_STARTER, quantity: 1 }],
    success_url: `${baseUrl}/${locale}/dashboard?checkout=success`,
    cancel_url: `${baseUrl}/${locale}#pricing`,
    allow_promotion_codes: true,
    billing_address_collection: "auto",
    metadata: {
      product: "ledgerdrop_credit_pack",
      guestSessionId: session.id,
      credits: "100",
    },
  });
  if (!checkout.url)
    return NextResponse.json(
      { error: "checkout_unavailable" },
      { status: 502 },
    );
  const response = NextResponse.redirect(checkout.url, 303);
  return response;
}
