import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { pool } from "../src/db";
import { storage } from "../src/lib/preview";

assert.equal(process.env.LEDGERDROP_CI, "1");
const url = "http://127.0.0.1:3000/api/conversions";
const origin = "https://localhost";
const body = new FormData();
body.append(
  "files",
  new Blob(["%PDF-1.7\n%%EOF"], { type: "application/pdf" }),
  "synthetic.pdf",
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
  balance: null,
  page: 1,
  row: i + 1,
}));
const result = {
  verification_status: "VERIFIED",
  transaction_count: 6,
  page_count: 2,
  preview,
  discrepancies: [],
  vision_pages: [],
};
await writeFile(storage + "/" + id + ".xlsx", "synthetic");
await pool.query(
  "update conversion_jobs set status='completed',result_storage_key=$1,reconciliation=$2 where id=$3",
  [id + ".xlsx", result, id],
);
const response = await fetch(endpoint, { headers });
assert.deepEqual((await response.json()).result, result);
const unlock = () => fetch(download, { method: "POST", headers });
assert.equal((await fetch(download)).status, 404);
assert.equal((await fetch(download, { headers })).status, 402);
assert.equal((await unlock()).status, 402);
await pool.query(
  "update credit_wallets set balance=2 where guest_session_id=(select guest_session_id from conversion_jobs where id=$1)",
  [id],
);
assert.deepEqual(
  (await Promise.all([unlock(), unlock()])).map((r) => r.status),
  [200, 200],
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
await pool.end();
