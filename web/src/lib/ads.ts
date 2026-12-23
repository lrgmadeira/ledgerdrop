import { rollout } from "./pilot";
import { banks, markets, type Country, presetLabel } from "./banks";
import type { Locale } from "./locales";
import { copy } from "./bank-copy";
import type { Row } from "./csv";
import { origin } from "./seo";

const assets: Record<
  Locale,
  [string, string, string, string, string, string, string[]]
> = {
  en: [
    "to",
    "PDF to Excel or CSV",
    "Check statement balances",
    "Preview five transactions before paying. Export to Excel or CSV.",
    "Upload a statement PDF. Check opening and closing balances without a bank login.",
    "Convert statement",
    ["freeware", "pirated"],
  ],
  pt: [
    "para",
    "PDF para Excel ou CSV",
    "Confira os saldos",
    "Veja cinco movimentos antes de pagar. Exporte para Excel ou CSV.",
    "Envie o extrato PDF e confira os saldos sem entrar na conta bancária.",
    "Converter extrato",
    ["grátis", "gratis", "gratuito", "pirata"],
  ],
  es: [
    "a",
    "PDF a Excel o CSV",
    "Comprueba los saldos",
    "Revisa cinco movimientos antes de pagar. Exporta a Excel o CSV.",
    "Sube tu extracto PDF y comprueba los saldos sin entrar en tu cuenta bancaria.",
    "Convertir extracto",
    ["gratis", "gratuito", "pirata"],
  ],
  fr: [
    "vers",
    "PDF vers Excel ou CSV",
    "Vérifiez les soldes",
    "Consultez cinq opérations avant de payer. Exportez vers Excel ou CSV.",
    "Importez un relevé PDF et vérifiez les soldes sans connexion à votre banque.",
    "Convertir un relevé",
    ["gratuit", "gratuite", "piraté"],
  ],
  de: [
    "in",
    "PDF in Excel oder CSV",
    "Salden prüfen",
    "Vor dem Kauf fünf Buchungen prüfen. Als Excel oder CSV exportieren.",
    "Kontoauszug als PDF hochladen und Salden ohne Bankzugang abgleichen.",
    "Kontoauszug umwandeln",
    ["gratis", "kostenlos", "umsonst", "raubkopie"],
  ],
  it: [
    "in",
    "PDF in Excel o CSV",
    "Verifica i saldi",
    "Controlla cinque movimenti prima di pagare. Esporta in Excel o CSV.",
    "Carica un estratto conto PDF e verifica i saldi senza accedere alla banca.",
    "Converti estratto conto",
    ["gratis", "gratuito", "pirata"],
  ],
  nl: [
    "naar",
    "PDF naar Excel of CSV",
    "Controleer de saldi",
    "Bekijk vijf transacties voordat je betaalt. Exporteer naar Excel of CSV.",
    "Upload een bankafschrift als PDF en controleer de saldi zonder in te loggen bij je bank.",
    "Bankafschrift omzetten",
    ["gratis", "kosteloos", "illegaal"],
  ],
  pl: [
    "do",
    "PDF do Excela lub CSV",
    "Sprawdź salda",
    "Sprawdź pięć transakcji przed zakupem. Eksportuj do Excela lub CSV.",
    "Prześlij wyciąg PDF i sprawdź salda bez logowania do banku.",
    "Przelicz wyciąg",
    ["darmowy", "darmowe", "za darmo", "piracki"],
  ],
};
export function editorRows(
  country: Country,
  top = 10,
  policy = rollout(),
): Row[] {
  const locale = policy.marketLocale(country);
  const target = markets[country][3];
  const eligible = policy.catalog
    .filter((b) => b.country === country)
    .slice(0, top);
  if (
    policy.active &&
    !eligible.length &&
    !policy.languages.includes(markets[country][0])
  )
    return [];
  if (!eligible.length && !policy.catalog.some((b) => b.international))
    return [];
  const [to, format, balance, first, second, convert, negatives] =
    assets[locale];
  const Campaign = "sd-" + country.toLowerCase() + "-" + locale;
  const rows: Row[] = [
    {
      Campaign,
      "Campaign type": "Search",
      "Campaign status": "Paused",
      Languages: locale,
      Networks: "Google Search",
      Budget: "1.00",
      "Bid strategy type": "Manual CPC",
    },
    { Campaign, "Location ID": String(target) },
  ];
  for (const Keyword of new Set([
    "free",
    "piracy",
    "crack",
    "cracked",
    "torrent",
    "keygen",
    ...negatives,
  ])) {
    rows.push({ Campaign, Keyword, "Match type": "Campaign negative" });
  }
  for (const bank of banks.filter(
    (b) =>
      eligible.includes(b) || (policy.catalog.includes(b) && b.international),
  )) {
    const group = { Campaign, "Ad group": bank.slug };
    rows.push({ ...group, "Max CPC": "0.10" });
    const name = bank.name.split(" (")[0]!.replaceAll("!", "");
    const term = copy[locale].statement;
    for (const targetFormat of new Set([
      "Excel",
      "CSV",
      presetLabel[bank.preset],
    ])) {
      for (const match of ["Exact", "Phrase"]) {
        rows.push({
          ...group,
          Keyword: [name, term, "PDF", to, targetFormat].join(" "),
          "Match type": match,
        });
      }
    }
    const url = new URL("/" + locale + "/convert/" + bank.slug, origin);
    url.search = new URLSearchParams({
      utm_source: "google",
      utm_medium: "cpc",
      utm_campaign: Campaign,
      market: country,
    }).toString();
    const headline = name + " PDF";
    const ad = {
      ...group,
      "Ad type": "Responsive search ad",
      "Headline 1": headline.length <= 30 ? headline : name,
      "Headline 2": format,
      "Headline 3": balance,
      "Headline 4": convert,
      "Description 1": first,
      "Description 2": second,
      "Final URL": url.href + "&utm_term={keyword}",
    };
    for (const [key, value] of Object.entries(ad)) {
      if (
        (key.startsWith("Headline") && value.length > 30) ||
        (key.startsWith("Description") && value.length > 90)
      )
        throw Error("Oversized asset for " + bank.slug);
    }
    rows.push(ad);
  }
  return rows;
}
