import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "@/lib/env";
import * as schema from "./schema";

const globalPool = globalThis as typeof globalThis & { saldoDropPool?: Pool };
export const pool = globalPool.saldoDropPool ?? new Pool({ connectionString: env.DATABASE_URL, connectionTimeoutMillis: 2500, query_timeout: 3000, max: 10, idleTimeoutMillis: 30_000 });
if (process.env.NODE_ENV !== "production") globalPool.saldoDropPool = pool;
export const db = drizzle(pool, { schema });
