import { Client } from "pg";
import { parseArgs } from "node:util";
import { readFile, writeFile } from "node:fs/promises";
import { z } from "zod";
import {
  dailyExpenses,
  expenses,
  report,
  offline,
  variantReport,
} from "../src/lib/report";
import { csv } from "../src/lib/csv";
const { values } = parseArgs({
  options: {
    variants: { type: "boolean" },
    costs: { type: "string" },
    spend: { type: "string" },
    from: { type: "string" },
    until: { type: "string" },
    offline: { type: "string" },
  },
});
const connection = process.env.REPORT_DATABASE_URL;
if (
  !connection ||
  !/^postgres(ql)?:\/\//.test(connection) ||
  !new URL(connection).username ||
  !new URL(connection).password
)
  throw Error(
    "Provide REPORT_DATABASE_URL with read-only PostgreSQL credentials",
  );
const date = z.string().date();
const bounds: [Date, Date] = [
  values.from ? new Date(date.parse(values.from)) : new Date(0),
  values.until ? new Date(date.parse(values.until)) : new Date(),
];
if (bounds[0] >= bounds[1]) throw Error("Invalid UTC range");
if (values.costs && values.spend) throw Error("Choose a single expense source");
const costs = values.costs
  ? expenses.parse(JSON.parse(await readFile(values.costs, "utf8")))
  : dailyExpenses(values.spend ?? process.env.AD_SPEND_JSON, bounds);
const db = new Client({
  connectionString: connection,
  connectionTimeoutMillis: 5000,
});
try {
  await db.connect();
  await db.query("begin isolation level repeatable read read only");
  const rows = await (values.variants ? variantReport : report)(
    db,
    bounds,
    costs,
    process.env.USD_TO_EUR,
  );
  if (values.offline) {
    const name = z
      .string()
      .trim()
      .min(1)
      .max(100)
      .parse(process.env.GOOGLE_ADS_CONVERSION_NAME || "LedgerDrop Purchase");
    const data = await offline(db, bounds, name);
    await writeFile(values.offline, data, { flag: "wx", mode: 0o600 });
  }
  await db.query("commit");
  if (rows.length) process.stdout.write(csv(rows));
  else console.error("No events in this period");
} finally {
  await db.end();
}
