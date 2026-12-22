import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { conversionJobs, guestSessions } from "@/db/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const { id } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const token = (await cookies()).get("ld_guest")?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const [session] = await db.select({ id: guestSessions.id }).from(guestSessions).where(and(eq(guestSessions.tokenHash, tokenHash), gt(guestSessions.expiresAt, new Date()))).limit(1);
  if (!session) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const [job] = await db.select({ sourceName: conversionJobs.sourceName, status: conversionJobs.status, resultStorageKey: conversionJobs.resultStorageKey, expiresAt: conversionJobs.expiresAt }).from(conversionJobs).where(and(eq(conversionJobs.id, id), eq(conversionJobs.guestSessionId, session.id))).limit(1);
  if (!job || !job.resultStorageKey || job.status === "failed" || job.expiresAt < new Date()) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const format = request.nextUrl.searchParams.get("format") === "csv" ? "csv" : "xlsx";
  const key = format === "csv" ? `${id}.csv` : job.resultStorageKey;
  const filenameBase = job.sourceName.replace(/\.pdf$/i, "").replace(/[^\p{L}\p{N}._-]/gu, "_").slice(0, 100) || "ledgerdrop-export";
  try {
    const bytes = await readFile(path.join("/var/lib/ledgerdrop/jobs", key));
    return new NextResponse(bytes, { headers: { "Content-Type": format === "csv" ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${filenameBase}.${format}"; filename*=UTF-8''${encodeURIComponent(`${filenameBase}.${format}`)}`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch { return NextResponse.json({ error: "export_unavailable" }, { status: 410 }); }
}
