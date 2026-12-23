import { alertLabels } from "../src/lib/alerts";
import { locales } from "../src/lib/locales";
import assert from "node:assert/strict";
import test from "node:test";
import { validateProduction } from "../scripts/check-prod-env";
import { fixture } from "./prod-fixture.mjs";
import { experiment, variantCents } from "../src/lib/experiment";
import { perVisitor } from "../src/lib/report";
import { dispatchIncident } from "../src/lib/incidents";
import { totalAdSpend, kpi } from "../src/lib/kpi";

test("preflight rejects missing, reused and sandbox credentials without disclosing secrets", () => {
  const valid = fixture();
  assert.deepEqual(validateProduction(valid), []);
  for (const k of [
    "DOMAIN",
    "SESSION_SECRET",
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
    "OPENAI_API_KEY",
    "RESEND_API_KEY",
    "DATABASE_URL",
    "BACKUP_AGE_RECIPIENT",
  ]) {
    const errors = validateProduction({ ...valid, [k]: "" });
    assert.ok(errors.length, k);
    assert.ok(!errors.join().includes(valid.SESSION_SECRET));
  }
  assert.ok(
    validateProduction({
      ...valid,
      STRIPE_SECRET_KEY: "sk_test_" + valid.SESSION_SECRET,
    }).length,
  );
  assert.ok(
    validateProduction({ ...valid, EXTRACTOR_SECRET: valid.SESSION_SECRET })
      .length,
  );
  assert.ok(
    validateProduction({
      ...valid,
      PRICE_EXPERIMENT_ENABLED: "true",
      PACK_50_VARIANT_B_PRICE_EUR: "15.01",
    }).length,
  );
});
test("stable first-party allocation and signed net per visitor", () => {
  const config = {
    ...process.env,
    PRICE_EXPERIMENT_ENABLED: "true",
    SESSION_SECRET: "offline-test-seed",
    PACK_50_VARIANT_B_PRICE_EUR: "13.75",
  };
  const groups = new Set<string>();
  for (let i = 0; i < 64; i++) {
    const seed = i.toString(16).padStart(32, "0");
    const offer = experiment(seed, config);
    assert.deepEqual(offer, experiment(seed, config));
    assert.equal(offer.cents, offer.variant === "A" ? 900 : 1375);
    groups.add(offer.variant!);
  }
  assert.equal(groups.size, 2);
  assert.equal(
    experiment("0".repeat(32), { ...config, PRICE_EXPERIMENT_ENABLED: "false" })
      .cents,
    900,
  );
  assert.throws(() => variantCents("11.99"));
  assert.equal(perVisitor(1000n, 3n), "3.3333");
  assert.equal(perVisitor(-55n, 2n), "-0.2750");
  assert.equal(perVisitor(100n, 0n), "");
});
test("all alert locales are available and unsupported configuration is rejected", () => {
  for (const locale of locales) {
    assert.ok(alertLabels(locale).critical);
    assert.deepEqual(
      validateProduction({ ...fixture(), TELEGRAM_LOCALE: locale }),
      [],
    );
  }
  assert.ok(
    validateProduction({ ...fixture(), TELEGRAM_LOCALE: "invalid" }).length,
  );
});
test("privacy failures and unflagged critical errors bypass KPI thresholds", async () => {
  const sent: string[] = [];
  for (const metric of [
    "unflagged_critical_error",
    "privacy_failure",
    "purge_failure",
    "extraction_failed",
  ]) {
    await dispatchIncident("incident-id", metric, async (_key, message) => {
      assert.match(message, /^SaldoDrop · /);
      sent.push(message);
    });
  }
  assert.deepEqual(
    sent.map((s) => s.split(" · ").at(-1)),
    ["UNFLAGGED_CRITICAL_ERROR", "PRIVACY_FAILURE", "PURGE_FAILURE"],
  );
});
test("sample gates use both clicks and spend, never block absolute caps", () => {
  const h = {
    completed: 99,
    failed: 1,
    paid: 24,
    verified: 21,
    creditRefunds: 0,
    waiting: 0,
    active: 1,
    disk: 50,
    queueOk: true,
  };
  const check = (clicks: string, spend: string) =>
    kpi(
      [
        {
          ads_eur: spend,
          clicks,
          stop_loss: "YES",
          refund_count: "0",
          payments: "1",
          new_customers: "1",
          net_contribution_eur: "-1.00",
          llm_usd: "1.000000000",
        },
      ],
      h,
      100n,
      5,
      "1",
    ).alerts;
  assert.deepEqual(check("29", "55.00"), ["API_CAP"]);
  assert.deepEqual(check("30", "49.99"), ["API_CAP"]);
  assert.deepEqual(check("30", "50.00"), ["API_CAP", "CAC"]);
  assert.deepEqual(check("0", "300.00"), ["API_CAP", "AD_CAP"]);
  const cost = {
    country: "PT",
    bank: "revolut",
    campaign: "pilot",
    adSpendCents: 15000,
  };
  assert.equal(
    totalAdSpend(
      JSON.stringify([
        { ...cost, date: "2026-01-02" },
        { ...cost, date: "2026-02-02" },
      ]),
      new Date("2026-03-01"),
    ),
    30000n,
  );
});
