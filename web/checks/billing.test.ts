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
    "insert into conversion_jobs(id,guest_session_id,status,source_name,source_mime,source_bytes,storage_key,result_storage_key,reconciliation,expires_at) values($1,$2,'completed','test.pdf','application/pdf',20,'test.pdf','test.xlsx',$3,now()+interval '1 day')",
    [job, guest, { page_count: 7, transaction_count: 20 }],
  );
  await pool.query(
    "insert into checkouts(id,guest_id,job_id,plan,price) values('cs_1',$1,$2,'PACK_50','price_pack'),('cs_2',$1,null,'ACCOUNTANT_MONTHLY',$3)",
    [guest, job, price],
  );
  const payment = {
    id: "cs_1",
    mode: "payment",
    payment_status: "paid",
    customer: "cus_1",
    customer_details: { email },
    amount_subtotal: 900,
    currency: "eur",
    metadata: {
      product: "ledgerdrop",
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
            "select id from conversion_jobs where unlocked_at is not null and user_id is not null",
          )
        ).rowCount,
        1,
      );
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
    "expired and reused login tokens never create sessions",
    async () => {
      const old = await issueLink(email, new Date(Date.now() - 1000000));
      assert.ok(old);
      assert.equal(await consumeLink(old), undefined);
      const fresh = await issueLink(email);
      assert.ok(fresh);
      const mail = await sendLink(email, "pt", fresh);
      assert.ok(mail?.text.endsWith("/pt/login#" + fresh));
      assert.ok(await consumeLink(fresh));
      assert.equal(await consumeLink(fresh), undefined);
    },
  );
});
