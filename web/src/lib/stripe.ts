import Stripe from "stripe";
import { env } from "./env";
import { type Code, plans } from "./plans";

export function priceFor(code: Code) {
  if (process.env.NODE_ENV === "test") return "price_test_" + code;
  const id = process.env["STRIPE_PRICE_" + code];
  if (id?.startsWith("price_")) return id;
  throw Error("Price unavailable");
}
export function stripe() {
  if (!env.STRIPE_SECRET_KEY) throw Error("Stripe unavailable");
  return new Stripe(env.STRIPE_SECRET_KEY, {
    timeout: 10000,
    maxNetworkRetries: 2,
  });
}
export function verifyEvent(raw: string, signature: string) {
  if (!env.STRIPE_WEBHOOK_SECRET || !signature)
    throw Error("Missing signature");
  return stripe().webhooks.constructEvent(
    raw,
    signature,
    env.STRIPE_WEBHOOK_SECRET,
  );
}
export function validatePrice(price: Stripe.Price, code: Code) {
  const plan = plans[code];
  if (
    !price.active ||
    price.currency !== "eur" ||
    price.unit_amount !== plan.cents ||
    (plan.monthly
      ? price.recurring?.interval !== "month" ||
        price.recurring.interval_count !== 1 ||
        price.recurring.usage_type !== "licensed"
      : price.type !== "one_time")
  )
    throw Error("Misconfigured price");
}
