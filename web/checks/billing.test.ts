import { locales } from "../src/lib/locales";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomInt } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import Stripe from "stripe";

test("Stripe billing and passwordless authentication", async (t) => {
  const memory = await PGlite.create();
  const server = new PGLiteSocketServer({
    db: memory,
    host: "127.0.0.1",
    port: randomInt(30000, 49000),
  });
  await server.start();
  const secret = randomUUID();
  Object.assign(process.env, {
    NODE_ENV: "test",
    APP_URL: "https://localhost",
    MAIL_FROM: "",
    SMTP_URL: "",
    RESEND_API_KEY: "",
    DATABASE_URL:
      "postgresql://postgres@" + server.getServerConn() + "/postgres",
    REDIS_URL: "redis://localhost",
    EXTRACTOR_URL: "http://localhost",
    SESSION_SECRET: randomUUID(),
    STRIPE_SECRET_KEY: "sk_test_offline",
    STRIPE_WEBHOOK_SECRET: secret,
  });
  const { db, pool } = await import("../src/db");
  t.after(async () => {
    await pool.end();
    await server.stop();
    await memory.close();
  });
  await migrate(db, { migrationsFolder: "drizzle" });
  const { POST } = await import("../src/app/api/webhooks/stripe/route");
  const { failJob, accountant } = await import("../src/lib/wallet");
  const { issueLink, consumeLink, sendLink } = await import("../src/lib/magic");
  const { priceFor } = await import("../src/lib/stripe");
  const sdk = new Stripe("sk_test_offline");
  const guest = randomUUID(),
    job = randomUUID();
  const email = "guest@example.test";
  const price = priceFor("ACCOUNTANT_MONTHLY");
  await pool.query(
    "insert into guest_sessions(id,token_hash,expires_at) values($1,'synthetic',now()+interval '1 day')",
    [guest],
  );
  await pool.query(
    "insert into conversion_jobs(id,guest_session_id,status,source_name,source_mime,source_bytes,storage_key,result_storage_key,reconciliation,expires_at) values($1,$2,'completed','statement.pdf','application/pdf',20,'test.pdf',null,$3,now()+interval '1 day')",
    [job, guest, { page_count: 7, transaction_count: 2, preview_only: true }],
  );
  await pool.query(
    "insert into checkouts(id,guest_id,job_id,plan,price) values('cs_1',$1,$2,'PACK_50','price_pack'),('cs_2',$1,null,'ACCOUNTANT_MONTHLY',$3)",
    [guest, job, price],
  );
  const { capture, track, recordUsage, revoke } = await import(
    "../src/lib/attribution"
  );
  const { report, offline, variantReport } = await import("../src/lib/report");
  const bounds: [Date, Date] = [new Date(0), new Date("2100-01-01")];
  await t.test(
    "catalog sync is idempotent and all localized rows are published",
    async () => {
      const { syncBanks } = await import("../src/db/sync-banks");
      const { banks } = await import("../src/lib/banks");
      await syncBanks();
      await syncBanks();
      assert.equal(
        (
          await pool.query(
            "select count(*)::int as n from bank_landing_pages where published",
          )
        ).rows[0].n,
        banks.length * 8,
      );
    },
  );
  await db.transaction(async (tx) => {
    await capture(
      tx,
      guest,
      {
        locale: "pt",
        utm_source: "google",
        utm_medium: "cpc",
        utm_campaign: "sd-pt-pt",
        utm_term: "extrato pdf",
        landing_bank_slug: "caixa-geral-de-depositos",
        gclid: "click123",
      },
      { variant: "A", visitor: "1".repeat(64), cents: 900 },
    );
    await capture(
      tx,
      guest,
      { locale: "en" },
      { variant: "A", visitor: "1".repeat(64), cents: 900 },
    );
    await track(tx, "pdf_uploaded", job, guest);
    for (let i = 0; i < 2; i++)
      await recordUsage(tx, job, {
        model: "gpt-4o-mini",
        id: "resp",
        input: 100000,
        cached: 20000,
        output: 10000,
      });
    await track(tx, "preview_shown", job, null, "pdf_uploaded:" + job);
    await track(tx, "checkout_started", "cs_1", guest, "pdf_uploaded:" + job);
    await capture(tx, guest, {
      locale: "de",
      utm_source: "other",
      landing_bank_slug: "sparkasse",
    });
  });
  const payment = {
    id: "cs_1",
    payment_intent: "pi_1",
    mode: "payment",
    payment_status: "paid",
    customer: "cus_1",
    customer_details: { email },
    amount_subtotal: 900,
    amount_total: 1107,
    total_details: { amount_tax: 207 },
    currency: "eur",
    metadata: {
      product: "saldodrop",
      conversion_job_id: job,
      guest_session_id: guest,
      plan_code: "PACK_50",
    },
  };
  async function send(
    id: string,
    object: object = payment,
    type = "checkout.session.completed",
    valid = true,
  ) {
    const payload = JSON.stringify({
      id,
      created: Math.floor(Date.now() / 1000),
      object: "event",
      type,
      data: { object },
    });
    const signature = sdk.webhooks.generateTestHeaderString({
      payload,
      secret: valid ? secret : "wrong",
    });
    return (
      await POST(
        new Request("https://localhost/api/webhooks/stripe", {
          method: "POST",
          body: payload,
          headers: { "stripe-signature": signature },
        }),
      )
    ).status;
  }
  async function balances() {
    return (
      await pool.query(
        "select amount::int from credit_ledger order by created_at, balance_after desc",
      )
    ).rows.map((r) => r.amount);
  }
  await t.test(
    "rejects forged signatures and rolls back a mismatched purchase",
    async () => {
      assert.equal(await send("evt_1", payment, undefined, false), 400);
      assert.equal(
        await send("evt_1", { ...payment, amount_subtotal: 1 }),
        503,
      );
      assert.deepEqual(await balances(), []);
      assert.equal(
        (await pool.query("select id from stripe_events")).rowCount,
        0,
      );
    },
  );
  await t.test(
    "one purchase, seven page debit and unlock despite duplicate deliveries",
    async () => {
      for (const id of ["evt_1", "evt_1", "evt_2"])
        assert.equal(await send(id), 200);
      assert.deepEqual(await balances(), [50, -7]);
      assert.equal(
        (await pool.query("select balance::int from credit_wallets")).rows[0]
          .balance,
        43,
      );
      assert.equal(
        (
          await pool.query(
            "select id from conversion_jobs where status='queued' and unlocked_at is not null and user_id is not null",
          )
        ).rowCount,
        1,
      );
    },
  );
  await t.test(
    "signed payment preserves original UTM, actual tax, click & deduplicated model usage",
    async () => {
      const events = await pool.query(
        "select * from ad_attribution_events where gclid='click123' and country='PT' and source='google' and medium='cpc' and term='extrato pdf'",
      );
      assert.deepEqual(events.rows.map((r) => r.kind).sort(), [
        "checkout_started",
        "llm_usage",
        "page_view",
        "payment_succeeded",
        "pdf_uploaded",
        "preview_shown",
      ]);
      const rows = await report(
        pool,
        bounds,
        [
          {
            country: "PT",
            bank: "caixa-geral-de-depositos",
            campaign: "sd-pt-pt",
            adSpendCents: 100,
            stripeFeesCents: 40,
            refundCents: 0,
            otherCents: 0,
          },
        ],
        "0.90",
      );
      const bank = rows.find((g) => g.bank === "caixa-geral-de-depositos");
      assert.equal(bank?.gross_eur, "11.07");
      assert.equal(bank?.tax_eur, "2.07");
      assert.equal(bank?.llm_usd, "0.019500000");
      assert.equal(bank?.net_eur, "7.58");
      assert.ok(events.rows.every((r) => r.price_variant === "A"));
      const variants = await variantReport(
        pool,
        bounds,
        [
          {
            country: "PT",
            bank: "caixa-geral-de-depositos",
            campaign: "sd-pt-pt",
            adSpendCents: 100,
            stripeFeesCents: 40,
          },
        ],
        "0.90",
      );
      assert.equal(variants[0]?.net_per_visitor_eur, "7.5800");
      assert.equal(variants[1]?.net_per_visitor_eur, "");
      const data = await offline(pool, bounds, "Purchase");
      assert.match(data, /click123/);
      assert.ok(data.includes('"11.07","EUR"'));
      assert.equal(data.split("click123").length, 2);
      assert.doesNotMatch(data, /cs_1|example.test/);
      assert.equal(bank?.new_customers, "1");
      assert.equal(bank?.stop_loss, "NO");
      for (const event of ["evt_ref1", "evt_ref2"])
        assert.equal(
          await send(
            event,
            {
              id: "re_1",
              currency: "eur",
              status: "succeeded",
              payment_intent: "pi_1",
              created: Math.floor(Date.now() / 1000),
              amount: 1107,
            },
            "refund.updated",
          ),
          200,
        );
      const lost = (
        await report(
          pool,
          bounds,
          [
            {
              country: "PT",
              bank: "caixa-geral-de-depositos",
              campaign: "sd-pt-pt",
              adSpendCents: 100,
            },
          ],
          "0.90",
        )
      ).find((r) => r.country === "PT");
      assert.equal(lost?.refunds_eur, "9.00");
      assert.equal(lost?.net_contribution_eur, "-1.44");
      assert.equal(lost?.stop_loss, "YES");
      await db.transaction((tx) => revoke(tx, guest));
      assert.doesNotMatch(await offline(pool, bounds, "Purchase"), /click123/);
    },
  );
  await t.test(
    "a failed paid export restores the exact debit once",
    async () => {
      await failJob(job, "Missing export", true);
      await failJob(job, "Missing export", true);
      assert.deepEqual(await balances(), [50, -7, 7]);
      assert.equal(
        (await pool.query("select balance::int from credit_wallets")).rows[0]
          .balance,
        50,
      );
    },
  );
  await t.test(
    "subscription invoices tolerate reordering and grant each cycle once",
    async () => {
      const invoice = {
        id: "in_first",
        status: "paid",
        billing_reason: "subscription_create",
        amount_paid: 7900,
        status_transitions: { paid_at: Math.floor(Date.now() / 1000) },
        total_taxes: [],
        currency: "eur",
        customer: "cus_1",
        parent: {
          subscription_details: {
            subscription: "sub_1",
            metadata: { product: "ledgerdrop" },
          },
        },
        lines: {
          data: [
            {
              quantity: 1,
              pricing: { price_details: { price } },
              period: { end: Math.floor(Date.now() / 1000) + 86400 },
            },
          ],
        },
      };
      assert.equal(await send("evt_first", invoice, "invoice.paid"), 200);
      assert.equal(
        await send("evt_sub", {
          ...payment,
          id: "cs_2",
          mode: "subscription",
          amount_subtotal: 7900,
          subscription: "sub_1",
          metadata: {
            ...payment.metadata,
            plan_code: "ACCOUNTANT_MONTHLY",
            conversion_job_id: "",
          },
        }),
        200,
      );
      assert.ok(
        await accountant((await pool.query("select id from users")).rows[0].id),
      );
      assert.equal(await send("evt_first", invoice, "invoice.paid"), 200);
      for (const id of ["evt_cycle", "evt_cycle", "evt_retry"])
        assert.equal(
          await send(
            id,
            { ...invoice, id: "in_next", billing_reason: "subscription_cycle" },
            "invoice.paid",
          ),
          200,
        );
      assert.deepEqual(await balances(), [50, -7, 7, 2500, 2500]);
      const uid = (await pool.query("select id from users")).rows[0].id;
      assert.ok(await accountant(uid));
      assert.equal(
        await send("evt_end", { id: "sub_1" }, "customer.subscription.deleted"),
        200,
      );
      assert.ok(!(await accountant(uid)));
    },
  );
  await t.test(
    "variant B price is locked even if the experiment ends before payment",
    async () => {
      await pool.query(
        "insert into checkouts(id,guest_id,plan,price,quoted_cents,price_variant) values('cs_b',$1,'PACK_50','price_b',1350,'B')",
        [guest],
      );
      const variant = {
        ...payment,
        id: "cs_b",
        payment_intent: "pi_b",
        amount_total: 1350,
        total_details: { amount_tax: 0 },
        metadata: {
          ...payment.metadata,
          conversion_job_id: "",
          price_variant: "B",
        },
      };
      assert.equal(await send("evt_b", variant), 503);
      assert.equal(
        await send("evt_b", { ...variant, amount_subtotal: 1350 }),
        200,
      );
      assert.equal(
        await send("evt_b2", { ...variant, amount_subtotal: 1350 }),
        200,
      );
      assert.deepEqual(await balances(), [50, -7, 7, 2500, 2500, 50]);
    },
  );
  await t.test(
    "all localized sign-in emails use the new brand and sender",
    async () => {
      for (const locale of locales) {
        const delivery = await sendLink(email, locale, "synthetic");
        assert.equal(delivery?.from, "SaldoDrop <noreply@saldodrop.com>");
        assert.match(delivery?.subject ?? "", /^SaldoDrop · /);
        assert.match(delivery?.text ?? "", /SaldoDrop/);
        assert.ok(delivery?.text.endsWith("/" + locale + "/login#synthetic"));
      }
    },
  );
  await t.test(
    "expired and reused login tokens never create sessions",
    async () => {
      const old = await issueLink(email, new Date(Date.now() - 1000000));
      assert.ok(old);
      assert.equal(await consumeLink(old), undefined);
      const fresh = await issueLink(email);
      assert.ok(fresh);
      const mail = await sendLink(email, "pt", fresh);
      assert.equal(mail?.subject, "SaldoDrop · Iniciar sessão");
      assert.match(mail?.from ?? "", /^SaldoDrop </);
      assert.match(mail?.text ?? "", /SaldoDrop.*15 minutos/);
      assert.ok(mail?.text.endsWith("/pt/login#" + fresh));
      assert.ok(await consumeLink(fresh));
      assert.equal(await consumeLink(fresh), undefined);
    },
  );
});
