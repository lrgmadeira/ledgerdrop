import { redact } from "../src/lib/logging.mjs";
import { rollout } from "../src/lib/pilot";
import { sitemapRows } from "../src/lib/seo";
import { kpi } from "../src/lib/kpi";
import { dailyExpenses } from "../src/lib/report";
import test from "node:test";
import assert from "node:assert/strict";
import { banks, bankIndex, countries, markets } from "../src/lib/banks";
import { locales, isLocale } from "../src/lib/locales";
import { messages } from "../src/lib/messages";
import { guidance } from "../src/lib/guidance";
import { copy, bankContent } from "../src/lib/bank-copy";
import { editorRows } from "../src/lib/ads";
import { csv } from "../src/lib/csv";
import { alternate, origin } from "../src/lib/seo";
import sitemap from "../src/app/sitemap";
import robots from "../src/app/robots";
import { landing, cost } from "../src/lib/attribution";

test("all locales describe conversion, retention and both consent choices", () => {
  for (const locale of locales) {
    const home = messages(locale);
    const card = guidance[locale];
    const consent = copy[locale];
    assert.match(home.title, /pdf/i);
    assert.match(home.title, /Excel/);
    assert.match(home.title, /CSV/);
    assert.match(home.notice, /30/);
    assert.doesNotMatch(home.notice, /VPS/i);
    assert.match(card.host, /VPS/i);
    assert.match(card.converter, /LedgerDrop/);
    assert.ok(card.secure && consent.allow && consent.decline);
    assert.notEqual(consent.allow, consent.decline);
    assert.notEqual(home.upload, consent.action);
    assert.match(consent.privacy, /cookie/i);
  }
});

const full = rollout({ ...process.env, PILOT_MODE: "false" });
test("bank catalog covers all markets with localized metadata", () => {
  assert.ok(banks.length >= 120);
  assert.equal(banks.length, bankIndex.size);
  assert.deepEqual(new Set(banks.map((b) => b.locale)), new Set(locales));
  for (const b of banks) {
    assert.match(b.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.match(b.currency, /^[A-Z]{3}$/);
    assert.ok(isLocale(b.locale));
    assert.ok(countries.includes(b.country));
    for (const l of locales) {
      const content = bankContent(b, l);
      assert.ok(content.title.includes(b.name) && content.title.length <= 180);
      assert.ok(content.description.includes(b.currency));
      assert.equal(content.content.sections.length, 3);
      assert.doesNotMatch(
        JSON.stringify(
          Object.values(content.content.sections).map((s) => s.body),
        ),
        /\{[bpc]\}/,
      );
    }
  }
});
test("sitemap has reciprocal canonical hreflang, including the directory", () => {
  const rows = sitemapRows(full);
  assert.equal(rows.length, (banks.length + 2) * locales.length);
  const urls = new Set(rows.map((r) => r.url));
  assert.equal(rows.length, urls.size);
  for (const path of [
    "",
    "/banks",
    ...banks.map((b) => "/convert/" + b.slug),
  ]) {
    const { languages } = alternate("en", path, full);
    for (const l of [...locales, "x-default"]) {
      assert.equal(
        languages[l],
        origin + "/" + (l === "x-default" ? "en" : l) + path,
      );
      assert.ok(urls.has(languages[l]!));
    }
  }
  for (const r of rows)
    assert.deepEqual(
      r.alternates?.languages,
      alternate("en", new URL(r.url).pathname.slice(3), full).languages,
    );
  assert.equal(robots().sitemap, origin + "/sitemap.xml");
});
test("Editor exports are paused, localized, linked and within RSA limits", () => {
  const seen = new Set<string>();
  for (const country of countries) {
    const rows = editorRows(country, 100, full);
    assert.equal(rows[0]?.["Campaign status"], "Paused");
    assert.ok(
      rows.some(
        (r) => r["Match type"] === "Campaign negative" && r.Keyword === "crack",
      ),
    );
    assert.ok(csv(rows).startsWith('\ufeff"Campaign"'));
    for (const r of rows.filter((r) => r["Ad type"])) {
      const slug = r["Ad group"]!;
      seen.add(slug);
      const url = new URL(r["Final URL"]!);
      assert.equal(
        url.pathname,
        "/" + markets[country][0] + "/convert/" + slug,
      );
      assert.equal(url.searchParams.get("utm_campaign"), r.Campaign);
      assert.equal(url.searchParams.get("utm_source"), "google");
      assert.equal(url.searchParams.get("utm_medium"), "cpc");
      assert.equal(url.searchParams.get("utm_term"), "{keyword}");
      for (const [key, value] of Object.entries(r)) {
        if (key.startsWith("Headline"))
          assert.ok(value.length > 0 && value.length <= 30);
        if (key.startsWith("Description"))
          assert.ok(value.length > 0 && value.length <= 90);
      }
      for (const match of ["Exact", "Phrase"])
        assert.ok(
          rows.some((k) => k["Match type"] === match && k["Ad group"] === slug),
        );
    }
  }
  assert.equal(seen.size, banks.length);
});
test("invalid attribution and unknown model costs fail closed", () => {
  assert.equal(
    landing.parse({ locale: "pt", utm_source: "=1", gclid: "a b" }).gclid,
    undefined,
  );
  assert.ok(!landing.safeParse({ locale: "xx" }).success);
  assert.equal(
    cost({ model: "unknown", id: "a", input: 10, cached: 0, output: 1 }),
    null,
  );
  assert.ok(csv([{ label: '=CMD("")' }]).includes("'=CMD"));
});
test("pilot settings gate all public surfaces and full mode restores catalog", () => {
  const pilot = rollout({ NODE_ENV: "test" });
  assert.equal(pilot.catalog.length, 5);
  assert.equal(sitemapRows(pilot).length, 14);
  assert.equal(sitemap().length, sitemapRows(rollout()).length);
  assert.deepEqual(pilot.robots("pt", "wise"), { index: false, follow: false });
  assert.ok(!pilot.robots("de", "sparkasse").index);
  assert.ok(full.robots("de", "sparkasse").index);
  const links = countries
    .flatMap((c) => editorRows(c, 100, pilot))
    .filter((r) => r["Final URL"]);
  assert.deepEqual(
    new Set(links.map((r) => r["Ad group"])),
    new Set(pilot.catalog.map((b) => b.slug)),
  );
  for (const row of links)
    assert.match(new URL(row["Final URL"]!).pathname, /^\/(pt|en)\/convert\//);
  assert.equal(
    redact(Error("PT50001234567890123456789 customer")),
    "[redacted]",
  );
  assert.equal(redact("arbitrary transaction text"), "[redacted]");
});
test("daily expenses and strict stop loss thresholds", () => {
  const row = {
    date: "2026-03-01",
    country: "PT",
    bank: "revolut",
    campaign: "test",
    adSpendCents: 30,
  };
  const costs = dailyExpenses(
    JSON.stringify([row, row, { ...row, date: "2026-03-02" }]),
    [new Date("2026-03-01"), new Date("2026-03-02")],
  );
  assert.equal(costs[0]?.adSpendCents, 60);
  const h = {
    completed: 19,
    failed: 1,
    paid: 19,
    verified: 18,
    creditRefunds: 1,
    waiting: 0,
    active: 1,
    disk: 50,
    queueOk: true,
  };
  assert.deepEqual(kpi([], h, 100n, 5, "1").alerts, []);
  const alerts = kpi(
    [
      {
        net_contribution_eur: "-1.20",
        ads_eur: "1.00",
        llm_usd: "1.200000000",
        refund_count: "1",
        payments: "1",
        new_customers: "1",
        stop_loss: "YES",
      },
    ],
    { ...h, failed: 2 },
    100n,
    5,
    "1",
  );
  assert.deepEqual(alerts.alerts, ["FAILURES", "REFUNDS", "API_CAP"]);
  assert.equal(alerts.net, -120n);
});
