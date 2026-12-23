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
const signIn: Record<Locale, [string, string]> = {
  en: [
    "Sign in",
    "Sign in to BancaGrid within 15 minutes. If you did not request this link, ignore it.",
  ],
  pt: [
    "Iniciar sessão",
    "Inicie sessão no BancaGrid nos próximos 15 minutos. Se não pediu esta ligação, ignore esta mensagem.",
  ],
  es: [
    "Iniciar sesión",
    "Inicia sesión en BancaGrid en los próximos 15 minutos. Si no solicitaste este enlace, ignora el mensaje.",
  ],
  fr: [
    "Connexion",
    "Connectez-vous à BancaGrid dans les 15 minutes. Si vous n’avez pas demandé ce lien, ignorez ce message.",
  ],
  de: [
    "Anmelden",
    "Melden Sie sich innerhalb von 15 Minuten bei BancaGrid an. Falls Sie diesen Link nicht angefordert haben, ignorieren Sie diese Nachricht.",
  ],
  it: [
    "Accedi",
    "Accedi a BancaGrid entro 15 minuti. Se non hai richiesto questo link, ignora il messaggio.",
  ],
  nl: [
    "Inloggen",
    "Log binnen 15 minuten in bij BancaGrid. Heb je deze link niet aangevraagd? Negeer dan dit bericht.",
  ],
  pl: [
    "Zaloguj się",
    "Zaloguj się do BancaGrid w ciągu 15 minut. Jeśli nie prosisz o ten link, zignoruj tę wiadomość.",
  ],
};

export async function sendLink(email: string, locale: Locale, token: string) {
  const url = process.env.APP_URL + "/" + locale + "/login#" + token;
  const from = process.env.MAIL_FROM;
  const [subject, body] = signIn[locale];
  const message = {
    from: "BancaGrid <" + (from || "noreply@bancagrid.com") + ">",
    to: email,
    subject: "BancaGrid · " + subject,
    text: body + "\n\n" + url,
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
    console.info("BancaGrid test mail captured (contents redacted)");
    return message;
  } else throw Error("Mail unavailable");
}
