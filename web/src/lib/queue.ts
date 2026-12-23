import { createHmac, randomUUID } from "node:crypto";
import IORedis from "ioredis";
import { Queue } from "bullmq";
import { env } from "@/lib/env";

export const connection = new IORedis(env.REDIS_URL, {
  lazyConnect: true,
  maxRetriesPerRequest: 1,
  commandTimeout: 5000,
  enableReadyCheck: true,
});
connection.on("error", () => console.error("Queue unavailable"));
function makeQueue() {
  const queue = new Queue<{ jobId: string }>("conversion", {
    connection,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: "exponential", delay: 2_000 },
      removeOnComplete: true,
      removeOnFail: true,
    },
  });
  queue.on("error", () => console.error("Queue unavailable"));
  return queue;
}
let queue: ReturnType<typeof makeQueue> | undefined;
export function conversionQueue() {
  return (queue ??= makeQueue());
}
export async function takeRateLimit(
  key: string,
  maximum: number,
  windowSeconds: number,
): Promise<boolean> {
  const count = Number(
    await connection.eval(
      "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return n",
      1,
      "rate:" + opaque(key),
      windowSeconds,
    ),
  );
  return count <= maximum;
}
function opaque(key: string) {
  return createHmac("sha256", env.SESSION_SECRET).update(key).digest("hex");
}
export async function reservePreviews(ip: string, count: number) {
  if (!Number.isInteger(count) || count < 1 || count > 3) return false;
  return (
    (await connection.eval(
      `
 local t=redis.call("TIME")
 local now=t[1]*1000+math.floor(t[2]/1000)
 redis.call("ZREMRANGEBYSCORE",KEYS[1],"-inf",now-86400000)
 if redis.call("ZCARD",KEYS[1])+tonumber(ARGV[1])>3 then return 0 end
 for i=1,tonumber(ARGV[1]) do redis.call("ZADD",KEYS[1],now,ARGV[2]..i) end
 redis.call("EXPIRE",KEYS[1],86400)
 return 1`,
      1,
      "preview:" + opaque(ip),
      count,
      randomUUID(),
    )) === 1
  );
}
