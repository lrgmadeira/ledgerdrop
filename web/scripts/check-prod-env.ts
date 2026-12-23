// Intentionally dependency-free so the same preflight runs before any image build.
import { pathToFileURL } from "node:url";
import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";
type Settings = Record<string, string | undefined>;
export function validateProduction(env: Settings) {
  const errors: string[] = [];
  const placeholder =
    /(replace[-_ ]?me|replace-with|dummy|placeholder|change[-_]?me|your[_-]|example\.|localhost|test[_-]|[<>])/i;
  const get = (k: string) => env[k]?.trim() ?? "";
  function check(key: string, condition: boolean, hint: string) {
    if (!condition) errors.push(key + " — " + hint);
  }
  function required(key: string, pattern: RegExp, hint: string) {
    const value = get(key);
    check(key, pattern.test(value) && !placeholder.test(value), hint);
  }
  check("NODE_ENV", get("NODE_ENV") === "production", "set production");
  required(
    "DOMAIN",
    /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/,
    "use a public DNS hostname without a scheme",
  );
  for (const k of ["APP_URL", "NEXT_PUBLIC_APP_URL"])
    check(
      k,
      get(k) === "https://" + get("DOMAIN"),
      "must equal the HTTPS origin of DOMAIN",
    );
  for (const k of ["SESSION_SECRET", "EXTRACTOR_SECRET", "POSTGRES_PASSWORD"]) {
    required(
      k,
      /^[\w.-]{32,}$/,
      "generate an independent secret of 32+ URL-safe characters",
    );
    check(k, new Set(get(k)).size >= 8, "insufficient character variety");
  }
  check(
    "SESSION_SECRET",
    new Set(
      ["SESSION_SECRET", "EXTRACTOR_SECRET", "POSTGRES_PASSWORD"].map(get),
    ).size === 3,
    "do not reuse credentials",
  );
  for (const k of ["POSTGRES_USER", "POSTGRES_DB"])
    required(k, /^[a-z][a-z0-9_]{0,62}$/, "use a PostgreSQL identifier");
  check(
    "DATABASE_URL",
    get("DATABASE_URL") ===
      "postgresql://" +
        get("POSTGRES_USER") +
        ":" +
        get("POSTGRES_PASSWORD") +
        "@db:5432/" +
        get("POSTGRES_DB"),
    "must match the internal PostgreSQL service and credentials",
  );
  check(
    "REDIS_URL",
    get("REDIS_URL") === "redis://redis:6379/0",
    "use the internal Redis service",
  );
  check(
    "EXTRACTOR_URL",
    get("EXTRACTOR_URL") === "http://extractor:8000",
    "use the internal extractor",
  );
  check(
    "UPLOAD_MAX_BYTES",
    get("UPLOAD_MAX_BYTES") === "20971520",
    "match the 20 MiB per-file Caddy batch limit",
  );
  required("PDF_MAX_PAGES", /^[1-9]\d?$/, "set a positive page limit");
  required(
    "STRIPE_SECRET_KEY",
    /^sk_live_[A-Za-z0-9]{24,}$/,
    "use a live secret key",
  );
  required(
    "STRIPE_WEBHOOK_SECRET",
    /^whsec_[A-Za-z0-9]{20,}$/,
    "use the signing secret of your live endpoint",
  );
  required(
    "OPENAI_API_KEY",
    /^sk-(?!test)[\w-]{25,}$/,
    "use an OpenAI project key",
  );
  for (const k of ["PILOT_MODE", "PRICE_EXPERIMENT_ENABLED"])
    required(k, /^(true|false)$/, "set true or false");
  required(
    "PILOT_ALLOWED_LOCALES",
    /^(?:pt|en|de|es|fr|pl|nl|it)(?:,(?:pt|en|de|es|fr|pl|nl|it))*$/,
    "use supported locale codes",
  );
  required(
    "PILOT_ALLOWED_BANKS",
    /^[a-z0-9-]+(?:,[a-z0-9-]+)*$/,
    "use bank slugs",
  );
  const prices = ["PACK_50", "PACK_250", "PRO_MONTHLY", "ACCOUNTANT_MONTHLY"];
  if (get("PRICE_EXPERIMENT_ENABLED") === "true") {
    prices.push("PACK_50_VARIANT_B");
    required(
      "PACK_50_VARIANT_B_PRICE_EUR",
      /^(?:1[234](\.\d{1,2})?|15(\.00?)?)$/,
      "use 12.00 to 15.00 EUR",
    );
  }
  const ids = prices.map((p) => "STRIPE_PRICE_" + p);
  for (const k of ids)
    required(k, /^price_[a-zA-Z0-9]{10,}$/, "configure a Stripe Price ID");
  check(
    "STRIPE_PRICE",
    new Set(ids.map(get)).size === ids.length,
    "use distinct prices",
  );
  required(
    "MAIL_FROM",
    /^[^@\s<>]+@[^@\s<>]+\.[a-zA-Z]{2,}$/,
    "use a verified sending address",
  );
  check(
    "Email",
    Boolean(get("RESEND_API_KEY")) !== Boolean(get("SMTP_URL")),
    "set exactly one of RESEND_API_KEY and SMTP_URL",
  );
  if (get("RESEND_API_KEY"))
    required("RESEND_API_KEY", /^re_[\w-]{16,}$/, "invalid Resend key");
  if (get("SMTP_URL")) {
    let valid = false;
    try {
      const u = new URL(get("SMTP_URL"));
      valid =
        ["smtp:", "smtps:"].includes(u.protocol) &&
        !!u.username &&
        !!u.password &&
        !placeholder.test(u.href);
    } catch {}
    check("SMTP_URL", valid, "use authenticated SMTP with TLS");
  }
  if (get("TELEGRAM_LOCALE"))
    required(
      "TELEGRAM_LOCALE",
      /^(en|pt|es|fr|de|it|nl|pl)$/,
      "use a supported alert language",
    );
  if (get("TELEGRAM_CHAT_ID") || get("TELEGRAM_BOT_TOKEN")) {
    required(
      "TELEGRAM_CHAT_ID",
      /^(?:-?\d+|@[\w]{5,})$/,
      "set bot destination",
    );
    required("TELEGRAM_BOT_TOKEN", /^\d+:[\w-]{25,}$/, "set bot token");
  }
  for (const k of [
    "DAILY_API_SPEND_CAP_EUR",
    "PILOT_MAX_AD_SPEND_EUR",
    "CAC_MIN_SPEND_EUR",
  ])
    check(
      k,
      /^\d+(\.\d{1,2})?$/.test(get(k)) && Number(get(k)) > 0,
      "use a positive EUR amount",
    );
  required("CAC_MIN_CLICKS", /^\d+$/, "use an integer");
  required("STRIPE_FEE_BPS", /^(?:\d{1,4}|10000)$/, "use basis points");
  required("STRIPE_FEE_FIXED_CENTS", /^\d{1,4}$/, "use cents");
  check(
    "REFUND_ALERT_PERCENT",
    /^\d+$/.test(get("REFUND_ALERT_PERCENT")) &&
      Number(get("REFUND_ALERT_PERCENT")) <= 100,
    "use 0 to 100",
  );
  check(
    "USD_TO_EUR",
    /^\d{1,3}(\.\d{1,6})?$/.test(get("USD_TO_EUR")) &&
      Number(get("USD_TO_EUR")) > 0,
    "supply a positive exchange rate",
  );
  check(
    "MODEL_CONTEXT_LIMIT",
    /^\d+$/.test(get("MODEL_CONTEXT_LIMIT")) &&
      Number(get("MODEL_CONTEXT_LIMIT")) >= 128000,
    "use at least the maximum context of both models",
  );
  try {
    const rates = JSON.parse(get("LLM_PRICING_NANO_USD") || "{}");
    if (
      !rates ||
      Array.isArray(rates) ||
      typeof rates !== "object" ||
      Object.values(rates).some(
        (r) =>
          !Array.isArray(r) ||
          r.length !== 3 ||
          !r.every((n) => Number.isSafeInteger(n) && n > 0),
      )
    )
      throw Error();
    for (const k of ["TEXT_MODEL", "VISION_MODEL"])
      check(
        k,
        ["gpt-4o-mini", "gpt-4o-mini-2024-07-18"].includes(get(k)) ||
          Object.hasOwn(rates, get(k)),
        "supply model and token rates",
      );
  } catch {
    errors.push("LLM_PRICING_NANO_USD — invalid rate map");
  }
  try {
    const data = JSON.parse(get("AD_SPEND_JSON") || "[]");
    if (
      !Array.isArray(data) ||
      data.some(
        (r) =>
          !r ||
          !/^[A-Z]{2}$/.test(r.country) ||
          !r.bank ||
          !r.campaign ||
          !/^\d{4}-\d\d-\d\d$/.test(r.date) ||
          !Number.isSafeInteger(r.adSpendCents) ||
          r.adSpendCents < 0 ||
          (r.clicks !== undefined &&
            (!Number.isSafeInteger(r.clicks) || r.clicks < 0)),
      )
    )
      throw Error();
  } catch {
    errors.push("AD_SPEND_JSON — invalid daily spend");
  }
  required(
    "BACKUP_AGE_RECIPIENT",
    /^age1[023456789acdefghjklmnpqrstuvwxyz]{58}$/,
    "set a public age recipient and keep the private key offline",
  );
  return errors;
}
if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  let errors: string[];
  try {
    errors = validateProduction(
      process.argv[2]
        ? parseEnv(readFileSync(process.argv[2], "utf8"))
        : process.env,
    );
  } catch {
    errors = ["Cannot read the environment file"];
  }
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exitCode = 1;
  } else console.log("Production configuration validated.");
}
