import { eq, and, gt, lt, isNull } from "drizzle-orm";
import { db } from "@/db";
import {
  adAttributionEvents,
  magicLinks,
  users,
  guestSessions,
  conversionJobs,
} from "@/db/schema";
import { digest, randomToken } from "./session";
import { createTransport } from "nodemailer";
import type { Locale } from "./locales";

export async function issueLink(
  email: string,
  now = new Date(),
  guestId?: string,
) {
  const [account] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email));
  if (!account) return;
  const token = randomToken();
  await db.delete(magicLinks).where(lt(magicLinks.expiresAt, now));
  await db.insert(magicLinks).values({
    userId: account.id,
    guestId: guestId ?? null,
    tokenHash: digest(token),
    expiresAt: new Date(+now + 900000),
  });
  return token;
}
export async function consumeLink(token: string, previous?: string) {
  return db.transaction(async (tx) => {
    const [link] = await tx
      .delete(magicLinks)
      .where(
        and(
          eq(magicLinks.tokenHash, digest(token)),
          gt(magicLinks.expiresAt, new Date()),
        ),
      )
      .returning();
    if (!link) return;
    const value = randomToken();
    const expires = new Date(Date.now() + 30 * 86400000);
    await tx
      .update(users)
      .set({ emailVerifiedAt: new Date() })
      .where(eq(users.id, link.userId));
    let attributionId: string | null = null;
    if (previous) {
      const [old] = await tx
        .update(guestSessions)
        .set({ expiresAt: new Date() })
        .where(eq(guestSessions.id, previous))
        .returning();
      attributionId = old?.attributionId ?? null;
      if (old && !old.userId && link.guestId === previous)
        await tx
          .update(conversionJobs)
          .set({ userId: link.userId })
          .where(
            and(
              eq(conversionJobs.guestSessionId, previous),
              isNull(conversionJobs.userId),
            ),
          );
    }
    const [session] = await tx
      .insert(guestSessions)
      .values({
        tokenHash: digest(value),
        attributionId,
        userId: link.userId,
        expiresAt: expires,
      })
      .returning({ id: guestSessions.id });
    if (previous && session)
      await tx
        .update(adAttributionEvents)
        .set({ guestSessionId: session.id })
        .where(eq(adAttributionEvents.guestSessionId, previous));
    return { value, expires };
  });
}
export async function sendLink(email: string, locale: Locale, token: string) {
  const url = process.env.APP_URL + "/" + locale + "/login#" + token;
  const from = process.env.MAIL_FROM;
  const message = {
    from: from || "LedgerDrop",
    to: email,
    subject: "LedgerDrop · Sign in",
    text:
      "Sign in to LedgerDrop within 15 minutes. If you did not request this link, ignore it.\n\n" +
      url,
  };
  if (from && process.env.RESEND_API_KEY) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + process.env.RESEND_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw Error("Mail delivery failed");
  } else if (from && process.env.SMTP_URL) {
    const smtp = new URL(process.env.SMTP_URL);
    if (!["smtp:", "smtps:"].includes(smtp.protocol))
      throw Error("Invalid SMTP transport");
    smtp.searchParams.set("requireTLS", "true");
    await createTransport(smtp.toString()).sendMail(message);
  } else if (process.env.NODE_ENV !== "production") {
    console.info("LedgerDrop test mail captured (contents redacted)");
    return message;
  } else throw Error("Mail unavailable");
}
