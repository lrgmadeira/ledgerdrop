import { readFile, stat } from "node:fs/promises";
import { zipSync } from "fflate";
import { z } from "zod";
import { identity, ownedJob } from "@/lib/session";
import { accountant, ready, failJob } from "@/lib/wallet";
import { basePath, suffix, formats } from "@/lib/preview";

export async function POST(req: Request) {
  const actor = await identity();
  if (
    !actor?.userId ||
    (actor.id && req.headers.get("origin") !== process.env.APP_URL) ||
    !(await accountant(actor.userId))
  )
    return new Response(null, { status: 403 });
  const form = await req.formData();
  const ids = z
    .array(z.string().uuid())
    .min(1)
    .max(20)
    .safeParse(form.getAll("job"));
  const format = z.enum(formats).safeParse(form.get("format"));
  if (!ids.success || !format.success)
    return new Response(null, { status: 400 });
  let size = 0;
  const files: Record<string, Uint8Array> = {};
  for (const id of new Set(ids.data)) {
    const job = await ownedJob(id, actor);
    if (!job?.unlockedAt || !ready(job))
      return new Response(null, { status: 404 });
    const name = job.id + suffix(format.data);
    const path = basePath(job.id) + suffix(format.data);
    try {
      size += (await stat(path)).size;
      if (size > 50 * 1024 * 1024) return new Response(null, { status: 413 });
      files[name] = await readFile(path);
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT")
        await failJob(id, "Missing export", true);
      return new Response(null, { status: 410 });
    }
  }
  return new Response(Buffer.from(zipSync(files, { level: 0 })), {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Type": "application/zip",
      "Content-Disposition": "attachment; filename=LedgerDrop.zip",
    },
  });
}
