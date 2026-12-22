import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { guestSessions, creditWallets, conversionJobs } from "@/db/schema";
import { z } from "zod";

export async function currentGuest() {
  const token = (await cookies()).get("ld_guest")?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return;
  const [session] = await db
    .select({ id: guestSessions.id })
    .from(guestSessions)
    .where(
      and(
        eq(
          guestSessions.tokenHash,
          createHash("sha256").update(token).digest("hex"),
        ),
        gt(guestSessions.expiresAt, new Date()),
      ),
    );
  return session;
}

export async function ensureGuest() {
  const existing = await currentGuest();
  if (existing) return existing;
  const token = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + 30 * 86400000);
  const session = await db.transaction(async (tx) => {
    const [guest] = await tx
      .insert(guestSessions)
      .values({
        tokenHash: createHash("sha256").update(token).digest("hex"),
        expiresAt: expires,
      })
      .returning({ id: guestSessions.id });
    if (!guest) throw new Error("Cannot establish session");
    await tx
      .insert(creditWallets)
      .values({ guestSessionId: guest.id })
      .returning();
    return guest;
  });
  (await cookies()).set("ld_guest", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    expires,
    path: "/",
  });
  return session;
}

export async function ownedJob(id: string) {
  const guest = await currentGuest();
  if (!guest || !z.string().uuid().safeParse(id).success) return;
  const [job] = await db
    .select()
    .from(conversionJobs)
    .where(
      and(
        eq(conversionJobs.id, id),
        eq(conversionJobs.guestSessionId, guest.id),
        gt(conversionJobs.expiresAt, new Date()),
      ),
    );
  return job;
}
