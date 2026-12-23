import { rollout } from "../lib/pilot";
import { syncBanks } from "./sync-banks";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db, pool } from "./index";
try {
  rollout();
  await migrate(db, { migrationsFolder: "./drizzle" });
  await syncBanks();
} finally {
  await pool.end();
}
