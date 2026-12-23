import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { guestSessions } from "@/db/schema";
import { currentGuest, digest, setSession } from "@/lib/session";
import { issueLink, sendLink, consumeLink } from "@/lib/magic";
import { isLocale } from "@/lib/locales";
import { takeRateLimit } from "@/lib/queue";
import { after } from "next/server";

export async function POST(req: Request) {
  const base = process.env.APP_URL;
  if (!base || req.headers.get("origin") !== base)
    return new Response(null, { status: 403 });
  const form = await req.formData();
  const locale = String(form.get("locale"));
  if (!isLocale(locale)) return new Response(null, { status: 400 });
  const back = base + "/" + locale + "/dashboard";
  const previous = await currentGuest();
  if (form.get("action") === "logout") {
    if (previous)
      await db
        .update(guestSessions)
        .set({ expiresAt: new Date() })
        .where(eq(guestSessions.id, previous.id));
    await setSession("", new Date(0));
    return NextResponse.redirect(back, 303);
  }
  if (
    !(await takeRateLimit(
      "auth:" + req.headers.get("x-forwarded-for"),
      15,
      600,
    ))
  )
    return new Response(null, { status: 429 });
  if (form.has("token")) {
    const token = z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .safeParse(form.get("token"));
    const session = token.success
      ? await consumeLink(token.data, previous?.id)
      : null;
    if (!session) return NextResponse.redirect(back + "?login=expired", 303);
    await setSession(session.value, session.expires);
    return NextResponse.redirect(back, 303);
  }
  const email = z
    .string()
    .trim()
    .email()
    .max(320)
    .toLowerCase()
    .safeParse(form.get("email"));
  if (!email.success) return new Response(null, { status: 400 });
  if (
    process.env.NODE_ENV === "production" &&
    (!process.env.MAIL_FROM ||
      !(process.env.RESEND_API_KEY || process.env.SMTP_URL))
  )
    return new Response("Email sign-in unavailable", { status: 503 });
  if (await takeRateLimit("mail:" + digest(email.data), 3, 900)) {
    after(async () => {
      try {
        const token = await issueLink(email.data, new Date(), previous?.id);
        if (token) await sendLink(email.data, locale, token);
      } catch {
        console.error("Sign-in email failed");
      }
    });
  }
  return NextResponse.redirect(back + "?login=sent", 303);
}
