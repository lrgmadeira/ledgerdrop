import { sql } from "drizzle-orm";
import { banks } from "../lib/banks";
import { locales } from "../lib/locales";
import { bankContent } from "../lib/bank-copy";
import { bankLandingPages as pages } from "./schema";
import { db } from "./index";

export async function syncBanks() {
  await db.transaction(async (tx) => {
    for (const locale of locales) {
      const rows = banks.map((b) => ({
        locale,
        bankSlug: b.slug,
        country: b.country,
        currency: b.currency,
        preset: b.preset,
        published: true,
        ...bankContent(b, locale),
      }));
      await tx
        .insert(pages)
        .values(rows)
        .onConflictDoUpdate({
          target: [pages.bankSlug, pages.locale],
          set: {
            country: sql`excluded.country`,
            currency: sql`excluded.currency`,
            preset: sql`excluded.preset`,
            title: sql`excluded.title`,
            description: sql`excluded.description`,
            content: sql`excluded.content`,
            published: true,
            updatedAt: sql`now()`,
          },
          setWhere: sql`(bank_landing_pages.country,bank_landing_pages.currency,bank_landing_pages.preset,bank_landing_pages.title,bank_landing_pages.description,bank_landing_pages.content,bank_landing_pages.published) is distinct from (excluded.country,excluded.currency,excluded.preset,excluded.title,excluded.description,excluded.content,true)`,
        });
    }
  });
}
