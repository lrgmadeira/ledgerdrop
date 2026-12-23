import { isLocale, type Locale } from "./locales";

// Keep incident codes stable for operators and localize the surrounding text.
const labels = {
  en: {
    critical: "Critical",
    alert: "Alert",
    waiting: "Waiting",
    active: "Active",
    failed: "Failed",
    verified: "Verified",
    refunds: "Refunds",
    credits: "Credits",
    disk: "Disk",
    net: "Net",
    unknown: "Unknown",
    stops: "CAC alerts",
  },
  pt: {
    critical: "Crítico",
    alert: "Alerta",
    waiting: "Em espera",
    active: "Em curso",
    failed: "Falhas",
    verified: "Verificados",
    refunds: "Reembolsos",
    credits: "Créditos",
    disk: "Disco",
    net: "Líquido",
    unknown: "Desconhecido",
    stops: "Alertas de CAC",
  },
  es: {
    critical: "Crítico",
    alert: "Alerta",
    waiting: "En espera",
    active: "En curso",
    failed: "Fallos",
    verified: "Verificados",
    refunds: "Reembolsos",
    credits: "Créditos",
    disk: "Disco",
    net: "Neto",
    unknown: "Desconocido",
    stops: "Alertas de CAC",
  },
  fr: {
    critical: "Critique",
    alert: "Alerte",
    waiting: "En attente",
    active: "En cours",
    failed: "Échecs",
    verified: "Vérifiés",
    refunds: "Remboursements",
    credits: "Crédits",
    disk: "Disque",
    net: "Net",
    unknown: "Inconnu",
    stops: "Alertes CAC",
  },
  de: {
    critical: "Kritisch",
    alert: "Warnung",
    waiting: "Wartend",
    active: "Aktiv",
    failed: "Fehler",
    verified: "Geprüft",
    refunds: "Erstattungen",
    credits: "Guthaben",
    disk: "Speicher",
    net: "Netto",
    unknown: "Unbekannt",
    stops: "CAC-Warnungen",
  },
  it: {
    critical: "Critico",
    alert: "Avviso",
    waiting: "In attesa",
    active: "In corso",
    failed: "Errori",
    verified: "Verificati",
    refunds: "Rimborsi",
    credits: "Crediti",
    disk: "Disco",
    net: "Netto",
    unknown: "Sconosciuto",
    stops: "Avvisi CAC",
  },
  nl: {
    critical: "Kritiek",
    alert: "Melding",
    waiting: "In wachtrij",
    active: "Actief",
    failed: "Mislukt",
    verified: "Geverifieerd",
    refunds: "Terugbetalingen",
    credits: "Credits",
    disk: "Schijf",
    net: "Netto",
    unknown: "Onbekend",
    stops: "CAC-meldingen",
  },
  pl: {
    critical: "Krytyczne",
    alert: "Alert",
    waiting: "W kolejce",
    active: "Aktywne",
    failed: "Błędy",
    verified: "Zweryfikowane",
    refunds: "Zwroty",
    credits: "Kredyty",
    disk: "Dysk",
    net: "Netto",
    unknown: "Brak danych",
    stops: "Alerty CAC",
  },
} satisfies Record<
  Locale,
  Record<
    | "critical"
    | "alert"
    | "waiting"
    | "active"
    | "failed"
    | "verified"
    | "refunds"
    | "credits"
    | "disk"
    | "net"
    | "unknown"
    | "stops",
    string
  >
>;

export function alertLabels(locale = process.env.TELEGRAM_LOCALE ?? "en") {
  return labels[isLocale(locale) ? locale : "en"];
}
