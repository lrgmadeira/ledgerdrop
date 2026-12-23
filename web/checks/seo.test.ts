import test from "node:test";
import assert from "node:assert/strict";
import { banks, bankIndex, countries, markets } from "../src/lib/banks";
import { locales, isLocale } from "../src/lib/locales";
import { bankContent } from "../src/lib/bank-copy";
import { editorRows } from "../src/lib/ads";
import { csv } from "../src/lib/csv";
import { alternate, origin } from "../src/lib/seo";
import sitemap from "../src/app/sitemap";
import robots from "../src/app/robots";
import { landing, cost } from "../src/lib/attribution";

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
  const rows = sitemap();
  assert.equal(rows.length, (banks.length + 2) * locales.length);
  const urls = new Set(rows.map((r) => r.url));
  assert.equal(rows.length, urls.size);
  for (const path of [
    "",
    "/banks",
    ...banks.map((b) => "/convert/" + b.slug),
  ]) {
    const { languages } = alternate("en", path);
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
      alternate("en", new URL(r.url).pathname.slice(3)).languages,
    );
  assert.equal(robots().sitemap, origin + "/sitemap.xml");
});
test("Editor exports are paused, localized, linked and within RSA limits", () => {
  const seen = new Set<string>();
  for (const country of countries) {
    const rows = editorRows(country, 100);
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
