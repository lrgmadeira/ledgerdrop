import { stripe } from "./stripe";
import { track } from "./attribution";
import type Stripe from "stripe";
import { and, eq, sql, desc, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  checkouts,
  adAttributionEvents as events,
  conversionJobs,
  users,
  subscriptions,
  stripeEvents,
} from "@/db/schema";
import { lockJob, wallet, post, unlock, ready, type Tx } from "./wallet";
import { plans, planCode } from "./plans";

// Webhooks can arrive after a rebrand, including renewals for existing subscriptions.
function ourProduct(value?: string) {
  return (
    value === "saldodrop" || value === "bancagrid" || value === "ledgerdrop"
  );
}

function idOf(v: string | { id: string } | null | undefined) {
  return typeof v === "string" ? v : v?.id;
}

async function fulfill(tx: Tx, s: Stripe.Checkout.Session, paidAt: Date) {
  if (
    !s.metadata ||
    !ourProduct(s.metadata.product) ||
    s.payment_status !== "paid"
  )
    return;
  const [order] = await tx
    .select()
    .from(checkouts)
    .where(eq(checkouts.id, s.id))
    .for("update");
  if (!order) throw Error("Checkout not recorded yet");
  if (order.paidAt) return;
  const code = planCode.parse(order.plan);
  const plan = plans[code];
  const customer = idOf(s.customer);
  if (
    !customer ||
    s.currency !== "eur" ||
    (s.metadata.price_variant ?? "off") !== (order.priceVariant ?? "off") ||
    s.amount_subtotal !== (order.quotedCents ?? plan.cents) ||
    (code === "PACK_50" && order.priceVariant === "B"
      ? !(
          order.quotedCents &&
          order.quotedCents >= 1200 &&
          order.quotedCents <= 1500
        )
      : s.amount_subtotal !== plan.cents) ||
    s.amount_total === null ||
    !Number.isSafeInteger(s.amount_total) ||
    s.mode !== (plan.monthly ? "subscription" : "payment") ||
    s.metadata.guest_session_id !== order.guestId ||
    s.metadata.plan_code !== code ||
    (s.metadata.conversion_job_id || null) !== order.jobId
  )
    throw Error("Checkout mismatch");
  const email = z
    .string()
    .trim()
    .email()
    .max(320)
    .parse(s.customer_details?.email)
    .toLowerCase();
  const [account] = order.userId
    ? await tx
        .select()
        .from(users)
        .where(eq(users.id, order.userId))
        .for("update")
    : await tx
        .insert(users)
        .values({ email })
        .onConflictDoUpdate({
          target: users.email,
          set: { updatedAt: new Date() },
        })
        .returning();
  if (!account) throw Error("Customer missing");
  if (!account.stripeCustomerId)
    await tx
      .update(users)
      .set({ stripeCustomerId: customer })
      .where(eq(users.id, account.id));
  const [previous] = await tx
    .select({ id: checkouts.id })
    .from(checkouts)
    .where(and(eq(checkouts.userId, account.id), isNotNull(checkouts.paidAt)))
    .limit(1);
  const job = order.jobId ? await lockJob(tx, order.jobId) : undefined;
  const w = await wallet(tx, { userId: account.id });
  await post(tx, w, plan.credits, "purchase", "checkout:" + s.id, s.id);
  if (
    job &&
    ready(job) &&
    !job.unlockedAt &&
    (!job.userId || job.userId === account.id) &&
    (job.guestSessionId === order.guestId || job.userId === account.id)
  ) {
    if (!(await unlock(tx, job, w))) throw Error("Cannot unlock paid document");
    await tx
      .update(conversionJobs)
      .set({ userId: account.id })
      .where(eq(conversionJobs.id, job.id));
  }
  if (plan.monthly) {
    const sub = idOf(s.subscription);
    if (!sub) throw Error("Missing subscription");
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${sub}))`);
    const [deleted] = await tx
      .select()
      .from(stripeEvents)
      .where(
        and(
          eq(stripeEvents.objectId, sub),
          eq(stripeEvents.type, "customer.subscription.deleted"),
        ),
      );
    const [first] = await tx
      .select()
      .from(stripeEvents)
      .where(
        and(
          eq(stripeEvents.subscriptionId, sub),
          eq(stripeEvents.customerId, customer),
          eq(stripeEvents.price, order.price),
        ),
      )
      .orderBy(desc(stripeEvents.periodEnd))
      .limit(1);
    await tx.insert(subscriptions).values({
      currentPeriodEnd: first?.periodEnd ?? null,
      userId: account.id,
      stripeSubscriptionId: sub,
      stripePriceId: order.price,
      customerId: customer,
      planCode: code,
      status: deleted ? "canceled" : "active",
    });
  }
  await tx
    .update(checkouts)
    .set({
      paidAt,
      userId: account.id,
      customerId: customer,
      subscriptionId: idOf(s.subscription) ?? null,
    })
    .where(eq(checkouts.id, s.id));
  await track(tx, "payment_succeeded", s.id, null, "checkout_started:" + s.id, {
    createdAt: paidAt,
    paymentIntent: idOf(s.payment_intent) ?? null,
    invoiceId: idOf(s.invoice) ?? null,
    newCustomer: !previous,
    revenueCents: s.amount_total,
    taxCents: s.total_details?.amount_tax ?? null,
  });
}

async function refill(tx: Tx, invoice: Stripe.Invoice, eventId: string) {
  if (
    invoice.status !== "paid" ||
    !["subscription_cycle", "subscription_create"].includes(
      invoice.billing_reason ?? "",
    )
  )
    return;
  const parent = invoice.parent?.subscription_details;
  const sub = idOf(parent?.subscription);
  if (!sub) return;
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${sub}))`);
  const [item] = await tx
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.stripeSubscriptionId, sub))
    .for("update");
  if (!item) {
    if (!ourProduct(parent?.metadata?.product)) return;
    if (invoice.billing_reason !== "subscription_create")
      throw Error("Waiting for checkout");
    const line = invoice.lines.data.find(
      (l) => l.quantity === 1 && l.pricing?.price_details,
    );
    if (!line || invoice.currency !== "eur")
      throw Error("Missing subscription line");
    await tx
      .update(stripeEvents)
      .set({
        subscriptionId: sub,
        customerId: idOf(invoice.customer) ?? null,
        price: idOf(line.pricing?.price_details?.price) ?? null,
        periodEnd: new Date(line.period.end * 1000),
      })
      .where(eq(stripeEvents.id, eventId));
    return;
  }
  const code = planCode.parse(item.planCode);
  const plan = plans[code];
  const line = invoice.lines.data.find(
    (l) =>
      idOf(l.pricing?.price_details?.price) === item.stripePriceId &&
      l.quantity === 1,
  );
  if (
    !line ||
    !plan.monthly ||
    invoice.currency !== "eur" ||
    idOf(invoice.customer) !== item.customerId
  )
    throw Error("Subscription invoice mismatch");
  const end = new Date(line.period.end * 1000);
  if (!item.currentPeriodEnd || item.currentPeriodEnd < end)
    await tx
      .update(subscriptions)
      .set({ currentPeriodEnd: end, updatedAt: new Date() })
      .where(eq(subscriptions.id, item.id));
  if (
    invoice.billing_reason === "subscription_cycle" &&
    invoice.amount_paid > 0
  ) {
    const w = await wallet(tx, { userId: item.userId });
    await post(
      tx,
      w,
      plan.credits,
      "purchase",
      "invoice:" + invoice.id,
      invoice.id,
    );
    const [order] = await tx
      .select()
      .from(checkouts)
      .where(eq(checkouts.subscriptionId, sub));
    await track(
      tx,
      "payment_succeeded",
      invoice.id,
      null,
      order ? "checkout_started:" + order.id : undefined,
      {
        createdAt: new Date(
          (invoice.status_transitions.paid_at ?? invoice.created) * 1000,
        ),
        revenueCents: invoice.amount_paid,
        taxCents:
          invoice.total_taxes?.reduce((sum, tax) => sum + tax.amount, 0) ??
          null,
      },
    );
  }
}

export async function processEvent(event: Stripe.Event) {
  await db.transaction(async (tx) => {
    const object = event.data.object;
    const [receipt] = await tx
      .insert(stripeEvents)
      .values({
        id: event.id,
        type: event.type,
        objectId: "id" in object ? String(object.id) : event.id,
      })
      .onConflictDoNothing()
      .returning();
    if (!receipt) return;
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
        await fulfill(tx, event.data.object, new Date(event.created * 1000));
        break;
      case "refund.created":
      case "refund.updated": {
        const refund = event.data.object;
        const intent = idOf(refund.payment_intent);
        if (
          !intent ||
          refund.currency !== "eur" ||
          refund.status !== "succeeded"
        )
          break;
        let [payment] = await tx
          .select()
          .from(events)
          .where(eq(events.paymentIntent, intent));
        if (!payment) {
          const [link] = (
            await stripe().invoicePayments.list({
              payment: { type: "payment_intent", payment_intent: intent },
              limit: 1,
            })
          ).data;
          const invoice = idOf(link?.invoice);
          if (invoice)
            [payment] = await tx
              .select()
              .from(events)
              .where(eq(events.invoiceId, invoice));
        }
        if (!payment?.eventKey || !payment.revenueCents)
          throw Error("Pending original payment");
        const gross = BigInt(payment.revenueCents);
        const net =
          BigInt(refund.amount) * (gross - BigInt(payment.taxCents ?? 0));
        await track(tx, "refund", refund.id, null, payment.eventKey, {
          refundCents: Number((net + gross / 2n) / gross),
          createdAt: new Date(refund.created * 1000),
        });
        break;
      }
      case "invoice.paid":
        await refill(tx, event.data.object, event.id);
        break;
      case "customer.subscription.deleted": {
        const id = event.data.object.id;
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${id}))`);
        await tx
          .update(subscriptions)
          .set({ status: "canceled", updatedAt: new Date() })
          .where(eq(subscriptions.stripeSubscriptionId, id));
        break;
      }
    }
  });
}
