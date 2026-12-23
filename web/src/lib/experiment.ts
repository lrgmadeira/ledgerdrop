import { createHmac } from "node:crypto";
import { plans } from "./plans";

export type Variant = "A" | "B";
export function variantCents(raw: string | undefined) {
  if (!raw || !/^1[2-5](\.\d{1,2})?$/.test(raw))
    throw Error("Invalid PACK_50_VARIANT_B_PRICE_EUR");
  const [units, decimal = ""] = raw.split(".");
  const value = Number(units) * 100 + Number(decimal.padEnd(2, "0"));
  if (value > 1500) throw Error("Variant B exceeds €15");
  return value;
}
export function experiment(
  seed: string | undefined,
  config: NodeJS.ProcessEnv = process.env,
): { variant: Variant | null; cents: number; visitor: string | null } {
  const control = plans.PACK_50.cents;
  if (
    config.PRICE_EXPERIMENT_ENABLED !== "true" ||
    !seed ||
    !/^[a-f0-9]{32}$/.test(seed)
  )
    return { variant: null, cents: control, visitor: null };
  const secret = config.SESSION_SECRET;
  if (!secret) throw Error("Missing session secret");
  const visitor = createHmac("sha256", secret)
    .update("pack50:" + seed)
    .digest("hex");
  const variant = parseInt(visitor[0]!, 16) < 8 ? "A" : "B";
  return {
    variant,
    visitor,
    cents:
      variant === "B"
        ? variantCents(config.PACK_50_VARIANT_B_PRICE_EUR)
        : control,
  };
}
