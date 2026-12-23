import { euroCents, totalAdSpend } from "../src/lib/kpi";
import { rollout } from "../src/lib/pilot";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { countries } from "../src/lib/banks";
import { csv } from "../src/lib/csv";
import { editorRows } from "../src/lib/ads";
const { values } = parseArgs({
  options: {
    out: { type: "string", default: "ads" },
    top: { type: "string", default: "10" },
    country: { type: "string" },
  },
});
if (
  rollout().active &&
  totalAdSpend(process.env.AD_SPEND_JSON, new Date()) >=
    euroCents(process.env.PILOT_MAX_AD_SPEND_EUR || "300")
)
  throw Error("Pilot advertising cap reached");
const top = z.coerce.number().int().positive().parse(values.top);
const targets = countries.filter(
  (c) => !values.country || c === values.country,
);
if (!targets.length) throw Error("Unknown country");
await mkdir(values.out, { recursive: true });
for (const country of targets) {
  const rows = editorRows(country, top);
  if (!rows.length) continue;
  const path = join(
    values.out,
    country + "-" + rollout().marketLocale(country) + ".csv",
  );
  await writeFile(path, csv(rows));
  console.log(path);
}
