import { readFile } from "node:fs/promises";
import { ownedJob, identity } from "@/lib/session";
import { basePath, previewSchema } from "@/lib/preview";
import { eraseJob } from "@/lib/artifacts";
type Context = { params: Promise<{ id: string }> };
const headers = { "Cache-Control": "private, no-store" };
export async function GET(_: Request, context: Context) {
  const job = await ownedJob((await context.params).id);
  if (!job) return new Response(null, { status: 404 });
  let result = null;
  if (
    job.reconciliation &&
    ["completed", "review_required"].includes(job.status)
  ) {
    try {
      result = previewSchema.parse(
        JSON.parse(await readFile(basePath(job.id) + ".preview", "utf8")),
      );
    } catch {
      return new Response(null, { status: 404 });
    }
  }
  return Response.json(
    {
      status: job.status,
      expiresAt: job.expiresAt,
      unlocked: Boolean(job.unlockedAt),
      error: job.errorCode,
      result,
    },
    { headers },
  );
}
export async function DELETE(req: Request, context: Context) {
  const actor = await identity();
  if (!actor) return new Response(null, { status: 404 });
  if (actor.id && req.headers.get("origin") !== process.env.APP_URL)
    return new Response(null, { status: 403 });
  const job = await ownedJob((await context.params).id, actor);
  if (!job) return new Response(null, { status: 404 });
  try {
    return Response.json(
      { deletedAt: await eraseJob(job.id, "manual") },
      { headers },
    );
  } catch {
    return new Response(null, { status: 503 });
  }
}
