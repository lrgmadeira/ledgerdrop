import { ownedJob } from "@/lib/session";
import { previewSchema } from "@/lib/preview";
export async function GET(
  _: Request,
  context: { params: Promise<{ id: string }> },
) {
  const job = await ownedJob((await context.params).id);
  if (!job) return new Response(null, { status: 404 });
  return Response.json(
    {
      status: job.status,
      unlocked: Boolean(job.unlockedAt),
      error: job.errorCode,
      result: job.reconciliation
        ? previewSchema.parse(job.reconciliation)
        : null,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
