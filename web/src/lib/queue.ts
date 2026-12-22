import IORedis from "ioredis";
import { Queue } from "bullmq";
import { env } from "@/lib/env";

export const connection = new IORedis(env.REDIS_URL, { lazyConnect:true, maxRetriesPerRequest: 1, commandTimeout: 5000, enableReadyCheck: true });
export const conversionQueue = new Queue<{ jobId: string }>("conversion", { connection, defaultJobOptions: { attempts: 3, backoff: { type: "exponential", delay: 2_000 }, removeOnComplete: 1_000, removeOnFail: 2_000 } });
export async function takeRateLimit(key: string, maximum: number, windowSeconds: number): Promise<boolean> {
  const count = await connection.incr(`rate:${key}`);
  if (count === 1) await connection.expire(`rate:${key}`, windowSeconds);
  return count <= maximum;
}
