import { syncBanks } from "./sync-banks";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db, pool } from "./index";
try {
  await migrate(db, { migrationsFolder: "./drizzle" });
  await syncBanks();
} finally {
  await pool.end();
}
