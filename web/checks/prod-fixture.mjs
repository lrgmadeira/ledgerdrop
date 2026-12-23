// Ephemeral CI-only values. Never contacts a payment or email provider.
import { randomBytes } from "node:crypto";
import { parseEnv } from "node:util";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const value = () => randomBytes(24).toString("hex");
export function fixture() {
  const fields = parseEnv(
    readFileSync(
      new URL("../../.env.production.example", import.meta.url),
      "utf8",
    ),
  );
  for (const k of Object.keys(fields))
    if (k.startsWith("STRIPE_PRICE_")) fields[k] = "price_" + value();
  const dbPassword = value();
  return {
    ...fields,
    DOMAIN: "ci.ledgerdrop.eu",
    APP_URL: "https://ci.ledgerdrop.eu",
    NEXT_PUBLIC_APP_URL: "https://ci.ledgerdrop.eu",
    POSTGRES_PASSWORD: dbPassword,
    DATABASE_URL:
      "postgresql://ledgerdrop:" + dbPassword + "@db:5432/ledgerdrop",
    SESSION_SECRET: value(),
    EXTRACTOR_SECRET: value(),
    OPENAI_API_KEY: "sk-proj-" + value(),
    STRIPE_SECRET_KEY: "sk_live_" + value(),
    STRIPE_WEBHOOK_SECRET: "whsec_" + value(),
    MAIL_FROM: "ci@ledgerdrop.eu",
    RESEND_API_KEY: "re_" + value(),
    USD_TO_EUR: "0.92",
    BACKUP_AGE_RECIPIENT: "age1" + "p".repeat(58),
  };
}
if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  if (process.env.GITHUB_ACTIONS !== "true") throw Error("CI only");
  writeFileSync(
    ".env.production",
    Object.entries(fixture())
      .map(([k, v]) => k + "='" + v + "'")
      .join("\n") + "\n",
    { flag: "wx", mode: 0o600 },
  );
}
