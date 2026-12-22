import Stripe from "stripe";
import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { creditLedger, creditWallets, guestSessions } from "@/db/schema";
import { env } from "@/lib/env";

export const runtime = "nodejs";
export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!env.STRIPE_SECRET_KEY || !env.STRIPE_WEBHOOK_SECRET)
    return NextResponse.json(
      { error: "webhook_not_configured" },
      { status: 503 },
    );
  const signature = request.headers.get("stripe-signature");
  if (!signature)
    return NextResponse.json({ error: "missing_signature" }, { status: 400 });
  const stripe = new Stripe(env.STRIPE_SECRET_KEY);
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(
      await request.text(),
      signature,
      env.STRIPE_WEBHOOK_SECRET,
    );
  } catch {
    return NextResponse.json({ error: "invalid_signature" }, { status: 400 });
  }
  if (
    event.type === "checkout.session.completed" ||
    event.type === "checkout.session.async_payment_succeeded"
  ) {
    const checkout = event.data.object;
    if (
      checkout.metadata?.product !== "ledgerdrop_credit_pack" ||
      checkout.mode !== "payment" ||
      checkout.payment_status !== "paid"
    )
      return NextResponse.json({ received: true });
    const guestId = checkout.metadata?.guestSessionId;
    const credits = Number(checkout.metadata?.credits);
    if (!guestId || !Number.isSafeInteger(credits) || credits !== 100)
      return NextResponse.json(
        { error: "invalid_purchase_metadata" },
        { status: 400 },
      );
    await db.transaction(async (tx) => {
      const [session] = await tx
        .select({ id: guestSessions.id })
        .from(guestSessions)
        .where(eq(guestSessions.id, guestId))
        .limit(1);
      if (!session) throw new Error("purchase session not found");
      const [wallet] = await tx
        .select({ id: creditWallets.id, balance: creditWallets.balance })
        .from(creditWallets)
        .where(eq(creditWallets.guestSessionId, session.id))
        .for("update")
        .limit(1);
      if (!wallet) throw new Error("purchase wallet not found");
      const [existing] = await tx
        .select({ id: creditLedger.id })
        .from(creditLedger)
        .where(eq(creditLedger.idempotencyKey, `stripe:${checkout.id}`))
        .limit(1);
      if (existing) return;
      const balanceAfter = wallet.balance + credits;
      await tx
        .update(creditWallets)
        .set({ balance: balanceAfter, updatedAt: new Date() })
        .where(eq(creditWallets.id, wallet.id));
      await tx
        .insert(creditLedger)
        .values({
          walletId: wallet.id,
          kind: "purchase",
          amount: credits,
          balanceAfter,
          idempotencyKey: `stripe:${checkout.id}`,
          sourceRef: checkout.id,
          metadata: { currency: checkout.currency ?? "eur" },
        });
    });
  }
  return NextResponse.json({ received: true });
}
