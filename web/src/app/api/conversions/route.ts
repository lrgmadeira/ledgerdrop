import { track } from "@/lib/attribution";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { ensureGuest, apiUser } from "@/lib/session";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { conversionJobs } from "@/db/schema";
import { conversionQueue, takeRateLimit } from "@/lib/queue";
import { storage as storageDir } from "@/lib/preview";
import { env } from "@/lib/env";

export const runtime = "nodejs";
function safeFilename(filename: string): string {
  return (
    filename.replace(/[\u0000-\u001f\\/]/g, "_").slice(0, 200) ||
    "statement.pdf"
  );
}
export async function POST(request: NextRequest): Promise<Response> {
  const auth = request.headers.get("authorization");
  const userId = auth ? await apiUser(auth) : null;
  if (auth && !userId) return new Response(null, { status: 401 });
  if (!userId && request.headers.get("origin") !== process.env.APP_URL)
    return new NextResponse(null, { status: 403 });
  const address =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!(await takeRateLimit(`upload:${address}`, 10, 60)))
    return NextResponse.json(
      { error: "rate_limited" },
      { status: 429, headers: { "Retry-After": "60" } },
    );
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (
    !Number.isSafeInteger(contentLength) ||
    contentLength <= 0 ||
    contentLength > env.UPLOAD_MAX_BYTES * 10 + 65536
  )
    return NextResponse.json({ error: "upload_too_large" }, { status: 413 });
  const form = await request.formData().catch(() => null);
  if (!form)
    return NextResponse.json({ error: "invalid_form" }, { status: 400 });
  const uploads = form
    .getAll("files")
    .filter((entry): entry is File => entry instanceof File);
  if (!uploads.length || uploads.length > 10)
    return NextResponse.json({ error: "invalid_file_count" }, { status: 400 });
  if (
    uploads.some(
      (file) =>
        file.size < 8 ||
        file.size > env.UPLOAD_MAX_BYTES ||
        (!file.type.includes("pdf") &&
          !file.name.toLowerCase().endsWith(".pdf")),
    )
  )
    return NextResponse.json({ error: "invalid_pdf" }, { status: 415 });
  for (const file of uploads) {
    if ((await file.slice(0, 5).text()) !== "%PDF-")
      return NextResponse.json(
        { error: "invalid_pdf_signature" },
        { status: 415 },
      );
  }
  const session = userId ? { id: null, userId } : await ensureGuest();
  const expiry = new Date(Date.now() + 30 * 60_000);
  await mkdir(storageDir, { recursive: true, mode: 0o700 });
  const created: Array<{ id: string; storageKey: string; file: File }> = [];

  try {
    for (const file of uploads) {
      const bytes = Buffer.from(await file.arrayBuffer());
      const id = randomUUID();
      const storageKey = `${id}.pdf`;
      const target = path.join(storageDir, storageKey);
      created.push({ id, storageKey, file });
      await writeFile(target, bytes, { flag: "wx", mode: 0o600 });
    }
    await db.transaction(async (tx) => {
      for (const item of created) {
        await tx.insert(conversionJobs).values({
          id: item.id,
          guestSessionId: session.id,
          userId: session.userId,
          sourceName: safeFilename(item.file.name),
          sourceMime: "application/pdf",
          sourceBytes: item.file.size,
          storageKey: item.storageKey,
          expiresAt: expiry,
        });
        await track(tx, "pdf_uploaded", item.id, session.id);
      }
    });

    await conversionQueue
      .addBulk(
        created.map(({ id }) => ({
          name: "convert",
          data: { jobId: id },
          opts: { jobId: id },
        })),
      )
      .catch(() => undefined);
  } catch {
    await Promise.all(
      created.map((item) =>
        unlink(path.join(storageDir, item.storageKey)).catch(() => undefined),
      ),
    );
    return NextResponse.json(
      { error: "conversion_unavailable" },
      { status: 503 },
    );
  }
  const response = NextResponse.json(
    { jobs: created.map(({ id }) => ({ id, status: "queued" })) },
    { status: 202 },
  );
  return response;
}
