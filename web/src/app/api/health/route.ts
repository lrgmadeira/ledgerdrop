import { NextResponse } from "next/server";
import { pool } from "@/db";
import { connection } from "@/lib/queue";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";
export async function GET(): Promise<NextResponse> {
  const checks = await Promise.allSettled([
    pool.query("SELECT 1 FROM conversion_jobs LIMIT 1"),
    connection.ping(),
    fetch(new URL("/health", env.EXTRACTOR_URL), {
      signal: AbortSignal.timeout(3_000),
    }).then((response) => {
      if (!response.ok)
        throw new Error("Extractor returned an unhealthy status");
    }),
  ]);
  const services = {
    web: "ok",
    database: checks[0]?.status === "fulfilled" ? "ok" : "error",
    redis: checks[1]?.status === "fulfilled" ? "ok" : "error",
    extractor: checks[2]?.status === "fulfilled" ? "ok" : "error",
  } as const;
  const healthy = Object.values(services).every((status) => status === "ok");
  return NextResponse.json(
    { status: healthy ? "ok" : "degraded", services },
    { status: healthy ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
