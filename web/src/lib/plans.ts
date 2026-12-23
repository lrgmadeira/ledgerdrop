import { z } from "zod";
export const codes = [
  "PACK_50",
  "PACK_250",
  "PRO_MONTHLY",
  "ACCOUNTANT_MONTHLY",
] as const;
export const planCode = z.enum(codes);
export type Code = z.infer<typeof planCode>;
export const plans = {
  PACK_50: { name: "Pack 50", credits: 50, cents: 900, monthly: false },
  PACK_250: { name: "Pack 250", credits: 250, cents: 2400, monthly: false },
  PRO_MONTHLY: { name: "Pro", credits: 500, cents: 2900, monthly: true },
  ACCOUNTANT_MONTHLY: {
    name: "Accountant",
    credits: 2500,
    cents: 7900,
    monthly: true,
  },
} as const;
