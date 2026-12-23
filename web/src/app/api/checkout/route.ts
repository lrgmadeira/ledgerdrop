import { experiment } from "@/lib/experiment";
import { track } from "@/lib/attribution";
import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { checkouts, users, subscriptions } from "@/db/schema";
import { ensureGuest, ownedJob } from "@/lib/session";
import { planCode, plans } from "@/lib/plans";
import { stripe, priceFor, validatePrice } from "@/lib/stripe";
import { env } from "@/lib/env";
import { isLocale } from "@/lib/locales";
import { takeRateLimit } from "@/lib/queue";
import { ready } from "@/lib/wallet";
import { createHash } from "node:crypto";

export async function POST(req: NextRequest) {
  const base = process.env.APP_URL;
  if (!base || req.headers.get("origin") !== base)
    return new Response(null, { status: 403 });
  if (
    !(await takeRateLimit(
      "checkout:" + req.headers.get("x-forwarded-for"),
      10,
      60,
    ))
  )
    return new Response(null, { status: 429 });
  const form = await req.formData();
  const code = planCode.safeParse(form.get("plan_code"));
  const locale = String(form.get("locale"));
  if (!code.success || !isLocale(locale))
    return new Response(null, { status: 400 });
  const plan = plans[code.data];
  const offer = experiment(req.cookies.get("ld_price")?.value);
  const quotedCents = code.data === "PACK_50" ? offer.cents : plan.cents;
  if (
    code.data === "PACK_50" &&
    form.has("entry_quote") &&
    String(quotedCents) !== form.get("entry_quote")
  )
    return new Response("Price changed. Reload before checkout.", {
      status: 409,
    });
  if (
    process.env.NODE_ENV === "production" &&
    (!process.env.MAIL_FROM ||
      !(process.env.RESEND_API_KEY || process.env.SMTP_URL))
  )
    return new Response("Billing requires email sign-in.", { status: 503 });
  const guest = await ensureGuest();
  const jobId = String(form.get("conversion_job_id") || "");
  if (jobId) {
    const job = await ownedJob(jobId, guest);
    if (
      !job ||
      !ready(job) ||
      job.unlockedAt ||
      !job.reconciliation ||
      job.reconciliation.page_count > plan.credits ||
      (job.userId && job.userId !== guest.userId)
    )
      return new Response(null, { status: 409 });
  }
  const [account] = guest.userId
    ? await db.select().from(users).where(eq(users.id, guest.userId))
    : [];
  if (plan.monthly && account) {
    const [active] = await db
      .select()
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.userId, account.id),
          eq(subscriptions.status, "active"),
        ),
      );
    if (active)
      return new Response(
        "Manage your current subscription in the billing portal.",
        { status: 409 },
      );
  }
  if (!env.STRIPE_WEBHOOK_SECRET)
    return new Response("Billing unavailable", { status: 503 });
  try {
    const client = stripe();
    const price = priceFor(code.data, offer.variant);
    validatePrice(await client.prices.retrieve(price), code.data, quotedCents);
    const metadata = {
      product: "ledgerdrop",
      conversion_job_id: jobId,
      guest_session_id: guest.id,
      plan_code: code.data,
      price_variant: offer.variant ?? "off",
    };
    const key = createHash("sha256")
      .update(
        JSON.stringify([
          guest.id,
          jobId,
          code.data,
          price,
          offer.variant,
          locale,
          Math.floor(Date.now() / 60000),
        ]),
      )
      .digest("hex");
    const session = await client.checkout.sessions.create(
      {
        mode: plan.monthly ? "subscription" : "payment",
        line_items: [{ price, quantity: 1 }],
        automatic_tax: { enabled: true },
        tax_id_collection: { enabled: true },
        billing_address_collection: "required",
        ...(account?.stripeCustomerId
          ? {
              customer: account.stripeCustomerId,
              customer_update: {
                address: "auto" as const,
                name: "auto" as const,
              },
            }
          : {
              ...(account ? { customer_email: account.email } : {}),
              ...(!plan.monthly
                ? { customer_creation: "always" as const }
                : {}),
            }),
        ...(plan.monthly
          ? { subscription_data: { metadata } }
          : { invoice_creation: { enabled: true } }),
        success_url:
          base + "/" + locale + "/dashboard?checkout={CHECKOUT_SESSION_ID}",
        cancel_url: base + "/" + locale + "/dashboard",
        metadata,
      },
      { idempotencyKey: key },
    );
    if (!session.url) throw Error();
    await db.transaction(async (tx) => {
      await tx
        .insert(checkouts)
        .values({
          id: session.id,
          guestId: guest.id,
          userId: guest.userId,
          jobId: jobId || null,
          plan: code.data,
          priceVariant: offer.variant,
          quotedCents,
          price,
        })
        .onConflictDoNothing();
      await track(
        tx,
        "checkout_started",
        session.id,
        guest.id,
        jobId ? "pdf_uploaded:" + jobId : undefined,
        {},
        offer,
      );
    });
    return NextResponse.redirect(session.url, 303);
  } catch {
    return new Response("Checkout is temporarily unavailable.", {
      status: 503,
    });
  }
}
