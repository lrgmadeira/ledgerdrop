import { unzipSync } from "fflate";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { pool } from "../src/db";
import { purgeExpired } from "../src/lib/artifacts";
import { connection, conversionQueue } from "../src/lib/queue";
import { access } from "node:fs/promises";
import { basePath, jobDir } from "../src/lib/preview";

assert.equal(process.env.SALDODROP_CI, "1");
const url = "http://127.0.0.1:3000/api/conversions";
const origin = process.env.APP_URL!;
const site = new URL(url).origin;
for (const path of ["/pt", "/pt/convert/sparkasse", "/pt/dashboard"]) {
  const page = await fetch(site + path);
  assert.equal(page.status, 200);
  const markup = await page.text();
  const picker = markup.match(
    /<header[^>]*>[\s\S]*?<select[^>]*>([\s\S]*?)<\/select>/,
  )?.[1];
  assert.ok(picker);
  assert.deepEqual(
    [...picker.matchAll(/value="([a-z]+)"/g)].map((m) => m[1]),
    ["en", "pt"],
  );
  assert.match(
    markup,
    /<button class="button upload-button"(?![^>]*disabled)[^>]*>Escolher ficheiros PDF/,
  );
}
for (const locale of ["en", "pt", "es", "de", "fr", "it", "nl", "pl"]) {
  const page = await fetch(site + "/" + locale);
  assert.equal(page.status, 200);
  const markup = await page.text();
  assert.match(markup, /SaldoDrop/);
  assert.match(markup, /support@saldodrop\.com/);
  assert.match(markup, /saldodrop\.svg/);
  assert.ok(markup.includes("https://saldodrop.com/" + locale));
  assert.doesNotMatch(markup, /ledgerdrop|bancagrid/i);
}
const icon = await fetch(site + "/favicon.ico");
assert.match(icon.headers.get("content-type") ?? "", /image\/svg/);
const landing = await fetch(site + "/pt/convert/sparkasse");
assert.equal(landing.status, 200);
const html = await landing.text();
for (const marker of [
  "FAQPage",
  "SoftwareApplication",
  "SaldoDrop",
  "DATEV",
  "/en/convert/sparkasse",
  "/pt/banks",
])
  assert.ok(html.includes(marker), marker);
assert.equal((await fetch(site + "/en/convert/no-such-bank")).status, 404);
const map = await (await fetch(site + "/sitemap.xml")).text();
assert.match(map, /hreflang="pt"/);
assert.ok(map.includes("https://saldodrop.com/pt"));
assert.doesNotMatch(map, /\/pl\/convert\/wise/);
assert.match(map, /\/pt\/convert\/caixa-geral-de-depositos/);
const excluded = await (await fetch(site + "/pt/convert/wise")).text();
assert.match(excluded, /noindex, nofollow/);
assert.doesNotMatch(html, /noindex, nofollow/);
const directory = await (await fetch(site + "/pt/banks")).text();
assert.doesNotMatch(directory, /\/convert\/wise/);
assert.match(directory, /\/convert\/revolut/);
assert.match(await (await fetch(site + "/robots.txt")).text(), /sitemap.xml/);
const body = new FormData();
body.append(
  "files",
  new Blob(["%PDF-1.7\n%%EOF"], { type: "application/pdf" }),
  "PT50001234567890123456789.pdf",
);
const upload = await fetch(url, { method: "POST", body, headers: { origin } });
assert.equal(upload.status, 202);
const cookie = upload.headers.get("set-cookie")?.split(";")[0];
assert.ok(cookie);
const {
  jobs: [{ id }],
} = await upload.json();
const headers = { cookie, origin };
const endpoint = url + "/" + id;
const download = endpoint + "/download";
assert.equal((await fetch(endpoint)).status, 404);
assert.equal((await fetch(download, { headers })).status, 404);
const preview = Array.from({ length: 5 }, (_, i) => ({
  booking_date: "2026-03-01",
  value_date: null,
  amount: "1.00",
  currency: "EUR",
  description: "row " + i,
  balance: "100.00",
  page: 1,
  row: i + 1,
}));
const result = {
  preview_only: true,
  verification_status: "PREVIEW",
  transaction_count: 6,
  page_count: 2,
  preview,
  discrepancies: [],
  vision_pages: [],
};

await writeFile(basePath(id) + ".preview", JSON.stringify(result));
await pool.query(
  "update conversion_jobs set status='completed',result_storage_key=$1,reconciliation=$2 where id=$3",
  [null, { page_count: 2, transaction_count: 6, preview_only: true }, id],
);
const persisted = (
  await pool.query("select * from conversion_jobs where id=$1", [id])
).rows[0];
assert.doesNotMatch(JSON.stringify(persisted), /PT5000|row 1|description/);
await assert.rejects(
  pool.query("update conversion_jobs set reconciliation=$1 where id=$2", [
    result,
    id,
  ]),
);
const retry = () => fetch(url, { method: "POST", body, headers: { origin } });
const attempts = await Promise.all([retry(), retry(), retry()]);
assert.deepEqual(attempts.map((r) => r.status).sort(), [202, 202, 429]);
const expired = (await attempts.find((r) => r.status === 202)!.json()).jobs[0]
  .id;
await pool.query(
  "update conversion_jobs set expires_at=now()-interval '1 second' where id=$1",
  [expired],
);
await purgeExpired();
await assert.rejects(access(jobDir(expired)));
assert.equal(await conversionQueue().getJob(expired), undefined);
const response = await fetch(endpoint, { headers });
assert.deepEqual((await response.json()).result, result);
const unlock = () => fetch(download, { method: "POST", headers });
assert.equal((await fetch(download)).status, 404);
assert.equal((await fetch(download, { headers })).status, 402);
assert.equal((await unlock()).status, 402);
await pool.query(
  "update credit_wallets set balance=3 where guest_session_id=(select guest_session_id from conversion_jobs where id=$1)",
  [id],
);
assert.deepEqual(
  (await Promise.all([unlock(), unlock()])).map((r) => r.status),
  [202, 202],
);
assert.equal(
  (await pool.query("select status from conversion_jobs where id=$1", [id]))
    .rows[0].status,
  "queued",
);
assert.equal((await fetch(endpoint, { headers })).status, 200);
await writeFile(basePath(id) + ".xlsx", "synthetic");
await writeFile(
  basePath(id) + ".preview",
  JSON.stringify({
    ...result,
    preview_only: false,
    verification_status: "VERIFIED",
  }),
);
await pool.query(
  "update conversion_jobs set status='completed',result_storage_key=$1,reconciliation=$2 where id=$3",
  [
    id + ".xlsx",
    { page_count: 2, transaction_count: 6, preview_only: false },
    id,
  ],
);
assert.equal((await fetch(download, { headers })).status, 200);
assert.equal(
  (
    await pool.query(
      "select balance from credit_wallets where guest_session_id=(select guest_session_id from conversion_jobs where id=$1)",
      [id],
    )
  ).rows[0].balance,
  "1",
);

// Exercise the paid tier over HTTP against the isolated CI database.
const uid = (
  await pool.query(
    "insert into users(email) values('accountant@example.test') returning id",
  )
).rows[0].id;
const billingUrl = "http://127.0.0.1:3000/api/billing";
const keyRequest = () =>
  fetch(billingUrl, {
    method: "POST",
    headers,
    body: new URLSearchParams({ locale: "en", action: "key" }),
  });
assert.equal((await keyRequest()).status, 403);
await pool.query(
  "update guest_sessions set user_id=$1 where id=(select guest_session_id from conversion_jobs where id=$2)",
  [uid, id],
);
assert.equal((await keyRequest()).status, 403);
await pool.query(
  "insert into subscriptions(user_id,stripe_subscription_id,stripe_price_id,status,plan_code,current_period_end) values ($1,'sub_ci','price_ci','active','ACCOUNTANT_MONTHLY',now()+interval '1 month')",
  [uid],
);
await pool.query("update conversion_jobs set user_id=$1 where id=$2", [
  uid,
  id,
]);
const apiKey = await keyRequest();
assert.equal(apiKey.status, 200);
const auth = { authorization: "Bearer " + (await apiKey.json()).key };
const batch = () =>
  fetch(url + "/batch", {
    method: "POST",
    headers: auth,
    body: new URLSearchParams({ job: id, format: "xlsx" }),
  });
const archive = await batch();
assert.equal(archive.status, 200);
const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
assert.equal(new TextDecoder().decode(files[id + ".xlsx"]), "synthetic");
await pool.query(
  "update subscriptions set status='canceled' where user_id=$1",
  [uid],
);
assert.equal((await batch()).status, 403);
assert.equal(
  (await fetch(endpoint, { method: "DELETE", headers: { origin } })).status,
  404,
);
const deleted = await fetch(endpoint, { method: "DELETE", headers });
assert.equal(deleted.status, 200);
assert.ok(Date.parse((await deleted.json()).deletedAt));
await assert.rejects(access(jobDir(id)));
assert.equal((await fetch(endpoint, { headers })).status, 404);
assert.equal((await fetch(download, { headers })).status, 404);
await conversionQueue().close();
await connection.quit();
await pool.end();
