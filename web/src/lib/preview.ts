import { z } from "zod";

export const formats = [
  "xlsx",
  "csv",
  "dot",
  "eu",
  "datev",
  "xero",
  "quickbooks",
] as const;
export const previewSchema = z
  .object({
    verification_status: z.enum([
      "VERIFIED",
      "PARTIAL_WARNING",
      "BALANCES_MISSING",
      "PREVIEW",
    ]),
    preview_only: z.boolean(),
    page_count: z.number().int().positive(),
    transaction_count: z.number().int().nonnegative(),
    preview: z
      .array(
        z.object({
          booking_date: z.string(),
          value_date: z.string().nullable(),
          description: z.string(),
          currency: z.string().regex(/^[A-Z]{3}$/),
          amount: z.string().regex(/^-?\d+\.\d{2}$/),
          balance: z.string().nullable(),
          page: z.number().int(),
          row: z.number().int(),
        }),
      )
      .max(5),
    discrepancies: z.array(
      z.object({
        page: z.number(),
        row: z.number().nullable(),
        reason: z.string(),
        expected: z.string().nullable(),
        observed: z.string().nullable(),
        difference: z.string().nullable(),
      }),
    ),
    vision_pages: z.array(z.number()),
  })
  .refine(
    (v) =>
      v.preview.length === Math.min(5, v.transaction_count) &&
      (v.verification_status !== "VERIFIED" ||
        (v.transaction_count > 0 &&
          !v.discrepancies.length &&
          v.preview.every((r) => r.balance !== null) &&
          (!v.preview_only || v.page_count === 1))),
  );
export type Preview = z.infer<typeof previewSchema>;
export const storage = "/var/lib/ledgerdrop/jobs";
export function suffix(format: (typeof formats)[number]): string {
  return format === "xlsx" || format === "csv"
    ? "." + format
    : "." + format + ".csv";
}
export const ttlMs = 30 * 60_000;
export function jobDir(id: string) {
  return storage + "/" + z.string().uuid().parse(id);
}
export function basePath(id: string) {
  return jobDir(id) + "/" + id;
}
export function summary(v: Preview) {
  return {
    page_count: v.page_count,
    transaction_count: v.transaction_count,
    preview_only: v.preview_only,
  };
}
