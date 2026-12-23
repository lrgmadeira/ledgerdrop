import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { countries, markets } from "../src/lib/banks";
import { csv } from "../src/lib/csv";
import { editorRows } from "../src/lib/ads";
const { values } = parseArgs({
  options: {
    out: { type: "string", default: "ads" },
    top: { type: "string", default: "10" },
    country: { type: "string" },
  },
});
const top = z.coerce.number().int().positive().parse(values.top);
const targets = countries.filter(
  (c) => !values.country || c === values.country,
);
if (!targets.length) throw Error("Unknown country");
await mkdir(values.out, { recursive: true });
for (const country of targets) {
  const path = join(values.out, country + "-" + markets[country][0] + ".csv");
  await writeFile(path, csv(editorRows(country, top)));
  console.log(path);
}
