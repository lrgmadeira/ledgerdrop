import type { Locale } from "./locales";
import { presetLabel, type Bank } from "./banks";

type Text = {
  directory: string;
  statement: string;
  headline: string;
  intro: string;
  trust: [string, string, string];
  faq: [string, string, string, string, string, string];
  notice: string;
  allow: string;
  decline: string;
  privacy: string;
  error: string;
  pending: string;
  action: string;
  file: string;
};
export const copy: Record<Locale, Text> = {
  en: {
    directory: "Bank directory",
    statement: "bank statement",
    headline: "Convert {b} PDF statements to Excel & {p}",
    intro:
      "Drop in a {b} statement. Preview five rows, check the {c} balances and export to {p} or Excel.",
    trust: [
      "100% arithmetic balance check",
      "Automatic file deletion after 30 minutes",
      "No subscription required",
    ],
    faq: [
      "Which {b} file should I upload?",
      "Choose one unlocked PDF per statement in booking order. Scanned pages are supported. No bank login is needed.",
      "How are balances verified?",
      "We compare the opening balance plus signed transactions with the closing balance and check printed running balances. Differences over 0.01 are flagged.",
      "Can I try {p} before paying?",
      "Preview five rows for free. Unlock all formats for one credit per PDF page. {c} is the usual currency for this market, not a conversion rate.",
    ],
    notice: "Text and, when needed, page images are sent to OpenAI.",
    allow: "Allow",
    decline: "Decline",
    privacy:
      "Allow campaign and click IDs to measure purchases and share conversion values with Google Ads?",
    error: "Upload failed. Check the PDF and retry.",
    pending: "Processing PDF",
    action: "Preview statement",
    file: "Choose or drop PDFs",
  },
  pt: {
    directory: "Diretório de bancos",
    statement: "extrato bancário",
    headline: "Converter extratos PDF do {b} em Excel e {p}",
    intro:
      "Envie o extrato do {b}. Veja cinco movimentos, confira os saldos em {c} e exporte para {p} ou Excel.",
    trust: [
      "Verificação 100% matemática dos saldos",
      "Eliminação automática após 30 minutos",
      "Sem subscrição obrigatória",
    ],
    faq: [
      "Que ficheiro do {b} devo enviar?",
      "Escolha um PDF sem palavra-passe por extrato, por ordem de movimento. Aceitamos digitalizações sem acesso à conta bancária.",
      "Como verificam os saldos?",
      "Comparamos o saldo inicial mais os movimentos com o saldo final e verificamos os saldos intermédios impressos. Assinalamos diferenças superiores a 0,01.",
      "Posso experimentar antes de pagar pelo {p}?",
      "Pré-visualize cinco movimentos grátis. Um crédito por página desbloqueia todos os formatos. {c} é a moeda habitual deste mercado. Não fazemos câmbio.",
    ],
    notice:
      "O texto e, quando necessário, imagens das páginas são enviados à OpenAI.",
    allow: "Aceitar",
    decline: "Recusar",
    privacy:
      "Permite guardar a campanha e o identificador do clique para medir compras e partilhar valores de conversão com o Google Ads?",
    error: "Não foi possível enviar o PDF. Verifique o ficheiro.",
    pending: "A processar o PDF",
    action: "Pré-visualizar extrato",
    file: "Escolha ou arraste os PDF",
  },
  es: {
    directory: "Directorio de bancos",
    statement: "extracto bancario",
    headline: "Convertir extractos PDF de {b} a Excel y {p}",
    intro:
      "Sube el extracto de {b}. Revisa cinco movimientos, comprueba los saldos en {c} y exporta a {p} o Excel.",
    trust: [
      "Verificación de saldos 100 % matemática",
      "Eliminación automática a los 30 minutos",
      "Sin suscripción obligatoria",
    ],
    faq: [
      "¿Qué archivo de {b} puedo subir?",
      "Un PDF sin contraseña por extracto, en orden contable. Admitimos escaneos sin acceder a tu cuenta bancaria.",
      "¿Cómo se verifican los saldos?",
      "Sumamos los movimientos al saldo inicial y comprobamos el saldo final y los saldos intermedios impresos. Marcamos diferencias superiores a 0,01.",
      "¿Puedo probar antes de pagar por {p}?",
      "Consulta cinco movimientos gratis. Un crédito por página desbloquea todos los formatos. {c} es la moneda habitual. No se convierte la divisa.",
    ],
    notice: "Enviamos el texto y, si hace falta, imágenes de páginas a OpenAI.",
    allow: "Aceptar",
    decline: "Rechazar",
    privacy:
      "¿Permites guardar la campaña y el ID de clic para medir compras y compartir valores de conversión con Google Ads?",
    error: "Comprueba el PDF e inténtalo de nuevo.",
    pending: "Procesando PDF",
    action: "Vista previa",
    file: "Elige o arrastra los PDF",
  },
  fr: {
    directory: "Annuaire des banques",
    statement: "relevé bancaire",
    headline: "Convertir un relevé PDF {b} en Excel et {p}",
    intro:
      "Déposez un relevé {b}. Consultez cinq opérations, vérifiez les soldes en {c} et exportez en {p} ou Excel.",
    trust: [
      "Vérification des soldes 100 % mathématique",
      "Suppression automatique après 30 minutes",
      "Sans abonnement obligatoire",
    ],
    faq: [
      "Quel fichier {b} importer ?",
      "Un PDF sans mot de passe par relevé, dans l’ordre comptable. Les documents scannés sont acceptés sans connexion à votre banque.",
      "Comment les soldes sont-ils contrôlés ?",
      "Nous ajoutons les opérations au solde initial et comparons le résultat au solde final et aux soldes intermédiaires indiqués. Les écarts supérieurs à 0,01 sont signalés.",
      "Puis-je essayer avant de payer pour {p} ?",
      "Cinq lignes sont visibles gratuitement. Un crédit par page débloque tous les formats. {c} est la devise habituelle, sans conversion.",
    ],
    notice:
      "Le texte et, si nécessaire, les images des pages sont envoyés à OpenAI.",
    allow: "Accepter",
    decline: "Refuser",
    privacy:
      "Acceptez-vous le stockage de la campagne et de l’identifiant de clic pour mesurer les achats et partager les valeurs de conversion avec Google Ads ?",
    error: "Vérifiez le PDF et réessayez.",
    pending: "Traitement du PDF",
    action: "Afficher un aperçu",
    file: "Sélectionnez ou déposez vos PDF",
  },
  de: {
    directory: "Bankenverzeichnis",
    statement: "Kontoauszug",
    headline: "{b} PDF-Kontoauszug in Excel und {p} umwandeln",
    intro:
      "Laden Sie den Auszug von {b} hoch. Prüfen Sie fünf Buchungen und die Salden in {c}. Exportieren Sie nach {p} oder Excel.",
    trust: [
      "100 % rechnerische Saldenprüfung",
      "Automatische Löschung nach 30 Minuten",
      "Kein Abo nötig",
    ],
    faq: [
      "Welche Datei von {b} kann ich hochladen?",
      "Pro Auszug eine PDF ohne Passwort in Buchungsreihenfolge. Auch Scans sind möglich. Ein Bankzugang ist nicht nötig.",
      "Wie funktioniert die Saldenprüfung?",
      "Wir addieren die Buchungen zum Anfangssaldo und prüfen Endsaldo und ausgewiesene Zwischensalden. Abweichungen über 0,01 werden markiert.",
      "Kann ich vor dem {p}-Export testen?",
      "Fünf Buchungen sind kostenlos sichtbar. Ein Credit pro Seite schaltet alle Formate frei. {c} ist die übliche Währung. Es erfolgt keine Umrechnung.",
    ],
    notice: "Text und bei Bedarf Seitenbilder werden an OpenAI gesendet.",
    allow: "Zulassen",
    decline: "Ablehnen",
    privacy:
      "Kampagne und Klick-ID speichern, um Käufe zu messen und Conversion-Werte mit Google Ads zu teilen?",
    error: "PDF prüfen und erneut versuchen.",
    pending: "PDF wird verarbeitet",
    action: "Vorschau anzeigen",
    file: "PDFs wählen oder ablegen",
  },
  it: {
    directory: "Elenco banche",
    statement: "estratto conto",
    headline: "Converti estratti conto PDF {b} in Excel e {p}",
    intro:
      "Carica un estratto {b}. Vedi cinque movimenti, verifica i saldi in {c} ed esporta in {p} o Excel.",
    trust: [
      "Verifica dei saldi 100% matematica",
      "Eliminazione automatica dopo 30 minuti",
      "Nessun abbonamento richiesto",
    ],
    faq: [
      "Quale file {b} posso caricare?",
      "Un PDF senza password per estratto, in ordine contabile. Accettiamo scansioni senza accesso al conto bancario.",
      "Come verificate i saldi?",
      "Sommiamo i movimenti al saldo iniziale e controlliamo il saldo finale e quelli intermedi indicati. Segnaliamo differenze oltre 0,01.",
      "Posso provare prima di pagare per {p}?",
      "Cinque righe in anteprima gratuita. Un credito per pagina sblocca tutti i formati. {c} è la valuta abituale. Non effettuiamo cambi.",
    ],
    notice:
      "Il testo e, se necessario, le immagini delle pagine vengono inviati a OpenAI.",
    allow: "Accetta",
    decline: "Rifiuta",
    privacy:
      "Autorizzi il salvataggio della campagna e dell’ID clic per misurare gli acquisti e condividere i valori di conversione con Google Ads?",
    error: "Controlla il PDF e riprova.",
    pending: "Elaborazione PDF",
    action: "Mostra anteprima",
    file: "Scegli o trascina i PDF",
  },
  nl: {
    directory: "Bankenoverzicht",
    statement: "bankafschrift",
    headline: "{b} bankafschrift van PDF naar Excel en {p}",
    intro:
      "Upload je afschrift van {b}. Bekijk vijf transacties, controleer de saldi in {c} en exporteer naar {p} of Excel.",
    trust: [
      "100% rekenkundige saldocontrole",
      "Automatische verwijdering na 30 minuten",
      "Geen abonnement nodig",
    ],
    faq: [
      "Welk bestand van {b} kan ik uploaden?",
      "Gebruik één pdf zonder wachtwoord per afschrift in boekingsvolgorde. Scans werken ook, zonder banklogin.",
      "Hoe worden de saldi gecontroleerd?",
      "We tellen de transacties bij het beginsaldo op en vergelijken het resultaat met het eindsaldo en de vermelde tussensaldi. Verschillen boven 0,01 worden gemarkeerd.",
      "Kan ik het voor de export naar {p} proberen?",
      "Bekijk vijf regels gratis. Eén credit per pagina geeft toegang tot alle formaten. {c} is de gebruikelijke valuta. Er vindt geen omrekening plaats.",
    ],
    notice:
      "Tekst en zo nodig pagina-afbeeldingen worden naar OpenAI gestuurd.",
    allow: "Toestaan",
    decline: "Weigeren",
    privacy:
      "Mogen we de campagne en klik-ID bewaren om aankopen te meten en conversiewaarden met Google Ads te delen?",
    error: "Controleer de pdf en probeer opnieuw.",
    pending: "Pdf wordt verwerkt",
    action: "Voorbeeld bekijken",
    file: "Kies of sleep pdf’s",
  },
  pl: {
    directory: "Lista banków",
    statement: "wyciąg bankowy",
    headline: "Konwertuj wyciąg PDF z {b} do Excel i {p}",
    intro:
      "Prześlij wyciąg z {b}. Zobacz pięć transakcji, sprawdź salda w {c} i eksportuj do {p} lub Excel.",
    trust: [
      "Weryfikacja sald w 100% matematyczna",
      "Automatyczne usuwanie po 30 minutach",
      "Bez abonamentu",
    ],
    faq: [
      "Jaki plik z {b} przesłać?",
      "Jeden PDF bez hasła na wyciąg, w kolejności księgowania. Obsługujemy skany bez logowania do banku.",
      "Jak sprawdzacie salda?",
      "Dodajemy transakcje do salda początkowego i sprawdzamy saldo końcowe oraz podane salda pośrednie. Oznaczamy różnice powyżej 0,01.",
      "Czy mogę sprawdzić wynik przed eksportem do {p}?",
      "Pięć wierszy w bezpłatnym podglądzie. Jeden kredyt za stronę odblokowuje wszystkie formaty. {c} to typowa waluta. Nie przeliczamy walut.",
    ],
    notice: "Tekst i w razie potrzeby obrazy stron są wysyłane do OpenAI.",
    allow: "Zezwól",
    decline: "Odrzuć",
    privacy:
      "Czy zezwalasz na zapis kampanii i identyfikatora kliknięcia do pomiaru zakupów i udostępniania wartości konwersji Google Ads?",
    error: "Sprawdź PDF i spróbuj ponownie.",
    pending: "Przetwarzanie PDF",
    action: "Pokaż podgląd",
    file: "Wybierz lub upuść pliki PDF",
  },
};

export function bankContent(bank: Bank, locale: Locale) {
  const t = copy[locale];
  const fill = (s: string) =>
    s
      .replaceAll("{b}", bank.name)
      .replaceAll("{p}", presetLabel[bank.preset])
      .replaceAll("{c}", bank.currency);
  const sections = [0, 2, 4].map((i) => ({
    heading: fill(t.faq[i]!),
    body: fill(t.faq[i + 1]!),
  }));
  return {
    title: fill(t.headline),
    description: fill(t.intro),
    content: { sections },
  };
}
