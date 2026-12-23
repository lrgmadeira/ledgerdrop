import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { and, eq, gt, or } from "drizzle-orm";
import { db } from "@/db";
import {
  users,
  guestSessions,
  creditWallets,
  conversionJobs as jobs,
} from "@/db/schema";
import { accountant } from "./wallet";
import { z } from "zod";

export const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export const randomToken = () => randomBytes(32).toString("hex");
export async function currentGuest() {
  const token = (await cookies()).get("sd_guest")?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return;
  const [session] = await db
    .select({ id: guestSessions.id, userId: guestSessions.userId })
    .from(guestSessions)
    .where(
      and(
        eq(guestSessions.tokenHash, digest(token)),
        gt(guestSessions.expiresAt, new Date()),
      ),
    );
  return session;
}
export async function setSession(token: string, expires: Date) {
  (await cookies()).set("sd_guest", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    expires,
    path: "/",
  });
}
export async function ensureGuest() {
  const existing = await currentGuest();
  if (existing) return existing;
  const token = randomToken();
  const expires = new Date(Date.now() + 30 * 86400000);
  const session = await db.transaction(async (tx) => {
    const [guest] = await tx
      .insert(guestSessions)
      .values({ tokenHash: digest(token), expiresAt: expires })
      .returning({ id: guestSessions.id, userId: guestSessions.userId });
    if (!guest) throw Error("Cannot establish session");
    await tx.insert(creditWallets).values({ guestSessionId: guest.id });
    return guest;
  });
  await setSession(token, expires);
  return session;
}
export async function apiUser(auth: string) {
  if (!/^Bearer (?:sd|bg|ld)_[a-f0-9]{64}$/.test(auth)) return;
  const [user] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.apiKeyHash, digest(auth.slice(7))));
  if (user && (await accountant(user.id))) return user.id;
}
export type Identity = { id: string | null; userId: string | null };
export async function identity(): Promise<Identity | undefined> {
  const auth = (await headers()).get("authorization");
  if (!auth) return currentGuest();
  const userId = await apiUser(auth);
  return userId ? { id: null, userId } : undefined;
}
// A checkout email alone never authenticates the guest as the owner of the wallet.
export function scope(who: Identity) {
  if (!who.userId && !who.id) throw Error("Missing session");
  return and(
    gt(jobs.expiresAt, new Date()),
    or(
      who.id ? eq(jobs.guestSessionId, who.id) : undefined,
      who.userId ? eq(jobs.userId, who.userId) : undefined,
    ),
  );
}
export async function ownedJob(id: string, who?: Identity) {
  const actor = who ?? (await identity());
  if (!actor || !z.string().uuid().safeParse(id).success) return;
  const [job] = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.id, id), scope(actor)));
  return job;
}
