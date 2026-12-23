import type { Locale } from "./locales";
export const guidance: Record<
  Locale,
  Record<
    | "title"
    | "converter"
    | "secure"
    | "retention"
    | "review"
    | "free"
    | "verified"
    | "missing"
    | "flags"
    | "remove"
    | "deleted"
    | "limit"
    | "help"
    | "refusal"
    | "excel"
    | "eu"
    | "datev"
    | "mapping"
    | "privacy"
    | "host"
    | "api"
    | "stripe"
    | "ads"
    | "page"
    | "date"
    | "description"
    | "amount"
    | "download"
    | "unlock"
    | "invalid",
    string
  >
> = {
  en: {
    title: "Convert PDF bank statements to Excel & CSV",
    converter: "LedgerDrop converter",
    secure: "Secure",
    retention:
      "We process your files in memory on our servers for up to 30 minutes. You can delete them sooner from the preview.",
    review:
      "Totals and running balances are checked automatically. Review flagged rows before importing.",
    free: "Free preview of page 1 only. Up to five rows. Full extraction uses credits.",
    verified: "Balances match",
    missing: "Balances missing from the statement. Review manually.",
    flags: "Rows to review",
    remove: "Delete my file now",
    deleted: "Deleted at",
    limit: "Three free previews per IP in 24 hours.",
    help: "Help and import guide",
    refusal:
      "I can explain exports and show your account status. I cannot give accounting or legal advice.",
    excel: "Open the workbook and check Summary.",
    eu: "Select UTF-8, semicolons and decimal commas.",
    datev: "Map debit, credit and the counter-account in the ASCII import.",
    mapping: "Match date, amount and description. Use day first.",
    privacy: "Privacy and subprocessors",
    host: "The self-hosted VPS processes PDFs, previews and exports in temporary memory for up to 30 minutes. Delete them earlier from the preview. Billing records and aggregate usage remain.",
    api: "OpenAI API receives text and selected images. Training is off by default. Abuse logs may retain content for 30 days or longer in exceptional cases.",
    stripe: "Stripe handles billing and invoices. Sign-in emails go through",
    ads: "With consent, click IDs and purchase values can be shared with Google Ads. Optional Telegram alerts contain aggregate metrics only.",
    page: "Page",
    date: "Date",
    description: "Description",
    amount: "Amount",
    download: "Download",
    unlock: "Unlock",
    invalid: "Incorrect PDF or password required. Upload an unlocked copy.",
  },
  pt: {
    title: "Converta extratos bancários PDF em Excel e CSV",
    converter: "Conversor LedgerDrop",
    secure: "Seguro",
    retention:
      "Processamos os seus ficheiros em memória nos nossos servidores durante até 30 minutos. Pode eliminá-los mais cedo na pré-visualização.",
    review:
      "Os totais e saldos intermédios são verificados automaticamente. Reveja as linhas assinaladas antes de importar.",
    free: "Prévia gratuita da primeira página, até cinco movimentos. A extração completa utiliza créditos.",
    verified: "Saldos conferidos",
    missing: "Faltam saldos no extrato. Recomendamos a revisão manual.",
    flags: "Linhas a rever",
    remove: "Eliminar o meu ficheiro agora",
    deleted: "Eliminado em",
    limit: "Três prévias gratuitas por IP em 24 horas.",
    help: "Ajuda e guia de importação",
    refusal:
      "Posso explicar as exportações e mostrar o estado da conta. Não presto aconselhamento contabilístico ou jurídico.",
    excel: "Abra o livro e consulte a folha Summary.",
    eu: "Escolha UTF-8, ponto e vírgula e vírgula decimal.",
    datev: "Associe débito, crédito e contrapartida na importação ASCII.",
    mapping: "Associe data, valor e descrição. Use o dia primeiro.",
    privacy: "Privacidade e subcontratantes",
    host: "O VPS próprio processa PDF, prévias e exportações em memória temporária durante até 30 minutos. Pode eliminá-los antes na prévia. Mantemos a faturação e métricas agregadas.",
    api: "A API da OpenAI recebe texto e imagens selecionadas. O treino está desativado por predefinição. Os registos de abuso podem conservar conteúdo por 30 dias ou mais em casos excecionais.",
    stripe:
      "A Stripe trata dos pagamentos e faturas. As ligações de acesso são enviadas por",
    ads: "Com consentimento, podemos partilhar identificadores de clique e valores de compra com o Google Ads. Os alertas opcionais do Telegram só incluem métricas agregadas.",
    page: "Página",
    date: "Data",
    description: "Descrição",
    amount: "Valor",
    download: "Descarregar",
    unlock: "Desbloquear",
    invalid: "PDF inválido ou protegido. Envie uma cópia sem palavra-passe.",
  },
  es: {
    title: "Convierte extractos bancarios en PDF a Excel y CSV",
    converter: "Conversor LedgerDrop",
    secure: "Seguro",
    retention:
      "Procesamos tus archivos en la memoria de nuestros servidores durante un máximo de 30 minutos. Puedes borrarlos antes desde la vista previa.",
    review:
      "Comprobamos automáticamente los totales y saldos intermedios. Revisa las filas marcadas antes de importar.",
    free: "Vista previa gratuita de la primera página, hasta cinco filas. La extracción completa usa créditos.",
    verified: "Los saldos coinciden",
    missing: "Faltan saldos en el extracto. Revisa manualmente.",
    flags: "Filas por revisar",
    remove: "Eliminar mi archivo ahora",
    deleted: "Eliminado el",
    limit: "Tres vistas gratuitas por IP en 24 horas.",
    help: "Ayuda para importar",
    refusal:
      "Puedo explicar las exportaciones y mostrar el estado de la cuenta. No doy asesoramiento contable ni jurídico.",
    excel: "Abre el libro y revisa la hoja Summary.",
    eu: "Selecciona UTF-8, punto y coma y coma decimal.",
    datev: "Asigna debe, haber y contrapartida en la importación ASCII.",
    mapping: "Asigna fecha, importe y descripción. Usa el día primero.",
    privacy: "Privacidad y subencargados",
    host: "El VPS propio procesa PDF, vistas y exportaciones en memoria temporal hasta 30 minutos. Puedes borrarlos antes en la vista previa. Se conservan facturación y métricas agregadas.",
    api: "La API de OpenAI recibe texto e imágenes seleccionadas. Entrenamiento desactivado por defecto. Los registros de abuso pueden conservar contenido 30 días o más en casos excepcionales.",
    stripe:
      "Stripe gestiona pagos y facturas. Los enlaces de acceso se envían mediante",
    ads: "Con permiso podemos compartir clics y valores de compra con Google Ads. Telegram solo recibe métricas agregadas si se activa.",
    page: "Página",
    date: "Fecha",
    description: "Descripción",
    amount: "Importe",
    download: "Descargar",
    unlock: "Desbloquear",
    invalid: "PDF inválido o protegido. Envía una copia desbloqueada.",
  },
  fr: {
    title: "Convertissez vos relevés bancaires PDF en Excel et CSV",
    converter: "Convertisseur LedgerDrop",
    secure: "Sécurisé",
    retention:
      "Vos fichiers sont traités en mémoire sur nos serveurs pendant 30 minutes maximum. Vous pouvez les supprimer plus tôt depuis l’aperçu.",
    review:
      "Les totaux et soldes intermédiaires sont contrôlés automatiquement. Vérifiez les lignes signalées avant import.",
    free: "Aperçu gratuit de la première page, cinq lignes maximum. L’extraction complète utilise des crédits.",
    verified: "Soldes concordants",
    missing:
      "Soldes manquants sur le relevé. Vérification manuelle conseillée.",
    flags: "Lignes à vérifier",
    remove: "Supprimer mon fichier maintenant",
    deleted: "Supprimé le",
    limit: "Trois aperçus gratuits par IP en 24 heures.",
    help: "Aide à l’import",
    refusal:
      "Je peux expliquer les exports et afficher l’état du compte. Aucun conseil comptable ou juridique.",
    excel: "Ouvrez le classeur et vérifiez la feuille Summary.",
    eu: "Choisissez UTF-8, point-virgule et virgule décimale.",
    datev: "Associez débit, crédit et contrepartie dans l’import ASCII.",
    mapping: "Associez date, montant et description. Jour en premier.",
    privacy: "Confidentialité et sous-traitants",
    host: "Le VPS autohébergé traite PDF, aperçus et exports en mémoire temporaire durant 30 minutes maximum. Suppression anticipée depuis l’aperçu. Facturation et statistiques agrégées sont conservées.",
    api: "L’API OpenAI reçoit du texte et des images sélectionnées. Entraînement désactivé par défaut. Les journaux anti-abus peuvent conserver du contenu 30 jours ou plus exceptionnellement.",
    stripe: "Stripe gère paiements et factures. Liens de connexion envoyés par",
    ads: "Avec accord, les identifiants de clic et montants peuvent être transmis à Google Ads. Les alertes Telegram facultatives sont agrégées.",
    page: "Page",
    date: "Date",
    description: "Description",
    amount: "Montant",
    download: "Télécharger",
    unlock: "Débloquer",
    invalid: "PDF invalide ou protégé. Envoyez une copie déverrouillée.",
  },
  de: {
    title: "PDF-Kontoauszüge in Excel und CSV umwandeln",
    converter: "LedgerDrop-Konverter",
    secure: "Sicher",
    retention:
      "Wir verarbeiten Ihre Dateien bis zu 30 Minuten im Arbeitsspeicher unserer Server. Sie können sie in der Vorschau früher löschen.",
    review:
      "Summen und laufende Salden werden automatisch geprüft. Markierte Zeilen vor dem Import prüfen.",
    free: "Kostenlose Vorschau der ersten Seite mit bis zu fünf Zeilen. Die vollständige Verarbeitung kostet Guthaben.",
    verified: "Salden stimmen überein",
    missing: "Salden fehlen im Auszug. Bitte manuell prüfen.",
    flags: "Zeilen prüfen",
    remove: "Meine Datei jetzt löschen",
    deleted: "Gelöscht am",
    limit: "Drei kostenlose Vorschauen pro IP in 24 Stunden.",
    help: "Importhilfe",
    refusal:
      "Ich erkläre Exporte und zeige den Kontostatus. Keine Buchhaltungs- oder Rechtsberatung.",
    excel: "Arbeitsmappe öffnen und Summary prüfen.",
    eu: "UTF-8, Semikolon und Dezimalkomma wählen.",
    datev: "Beim ASCII-Import Soll, Haben und Gegenkonto zuordnen.",
    mapping: "Datum, Betrag und Beschreibung zuordnen. Tag zuerst.",
    privacy: "Datenschutz und Unterauftragnehmer",
    host: "Der eigene VPS verarbeitet PDF, Vorschau und Exporte bis zu 30 Minuten im temporären Speicher. In der Vorschau ist früheres Löschen möglich. Abrechnung und aggregierte Kennzahlen bleiben erhalten.",
    api: "Die OpenAI API erhält Text und ausgewählte Bilder. Training ist standardmäßig deaktiviert. Missbrauchsprotokolle können Inhalte 30 Tage oder ausnahmsweise länger speichern.",
    stripe:
      "Stripe verarbeitet Zahlungen und Rechnungen. Anmeldelinks werden versendet über",
    ads: "Mit Zustimmung können Klick-IDs und Kaufwerte an Google Ads gehen. Optionale Telegram-Meldungen enthalten nur aggregierte Werte.",
    page: "Seite",
    date: "Datum",
    description: "Beschreibung",
    amount: "Betrag",
    download: "Herunterladen",
    unlock: "Freischalten",
    invalid: "PDF ungültig oder geschützt. Ungeschützte Kopie hochladen.",
  },
  it: {
    title: "Converti gli estratti conto PDF in Excel e CSV",
    converter: "Convertitore LedgerDrop",
    secure: "Sicuro",
    retention:
      "Elaboriamo i tuoi file nella memoria dei nostri server per un massimo di 30 minuti. Puoi eliminarli prima dall’anteprima.",
    review:
      "Totali e saldi progressivi vengono verificati automaticamente. Controlla le righe segnalate prima di importare.",
    free: "Anteprima gratuita della prima pagina, fino a cinque righe. L’estrazione completa usa crediti.",
    verified: "Saldi corrispondenti",
    missing: "Mancano saldi sull’estratto. Si consiglia una verifica manuale.",
    flags: "Righe da verificare",
    remove: "Elimina subito il file",
    deleted: "Eliminato il",
    limit: "Tre anteprime gratuite per IP in 24 ore.",
    help: "Guida all’importazione",
    refusal:
      "Posso spiegare le esportazioni e mostrare lo stato del conto. Non offro consulenza contabile o legale.",
    excel: "Apri la cartella e controlla Summary.",
    eu: "Seleziona UTF-8, punto e virgola e virgola decimale.",
    datev: "Associa dare, avere e contropartita nell’importazione ASCII.",
    mapping: "Associa data, importo e descrizione. Giorno per primo.",
    privacy: "Privacy e subfornitori",
    host: "Il VPS autonomo elabora PDF, anteprime ed esportazioni in memoria temporanea per 30 minuti al massimo. Puoi eliminarli prima dall’anteprima. Restano fatturazione e metriche aggregate.",
    api: "L’API OpenAI riceve testo e immagini selezionate. Addestramento disattivato per impostazione predefinita. I registri antiabuso possono conservare contenuti per 30 giorni o più in casi eccezionali.",
    stripe:
      "Stripe gestisce pagamenti e fatture. Link di accesso inviati tramite",
    ads: "Con il consenso possiamo condividere identificativi dei clic e valori di acquisto con Google Ads. Gli avvisi Telegram facoltativi contengono solo dati aggregati.",
    page: "Pagina",
    date: "Data",
    description: "Descrizione",
    amount: "Importo",
    download: "Scarica",
    unlock: "Sblocca",
    invalid: "PDF non valido o protetto. Invia una copia sbloccata.",
  },
  nl: {
    title: "Zet bankafschriften in pdf om naar Excel en CSV",
    converter: "LedgerDrop-converter",
    secure: "Veilig",
    retention:
      "We verwerken je bestanden maximaal 30 minuten in het geheugen van onze servers. Je kunt ze eerder verwijderen in de voorbeeldweergave.",
    review:
      "Totalen en tussensaldi worden automatisch gecontroleerd. Controleer gemarkeerde regels vóór de import.",
    free: "Gratis voorbeeld van pagina één, maximaal vijf regels. Volledige verwerking kost credits.",
    verified: "Saldi komen overeen",
    missing: "Er ontbreken saldi op het afschrift. Controleer handmatig.",
    flags: "Te controleren regels",
    remove: "Mijn bestand nu verwijderen",
    deleted: "Verwijderd op",
    limit: "Drie gratis voorbeelden per IP per 24 uur.",
    help: "Hulp bij importeren",
    refusal:
      "Ik leg exports uit en toon de accountstatus. Ik geef geen boekhoudkundig of juridisch advies.",
    excel: "Open de werkmap en controleer Summary.",
    eu: "Kies UTF-8, puntkomma en decimale komma.",
    datev: "Koppel debet, credit en tegenrekening bij de ASCII-import.",
    mapping: "Koppel datum, bedrag en omschrijving. Dag eerst.",
    privacy: "Privacy en subverwerkers",
    host: "De eigen VPS verwerkt pdf’s, voorbeelden en exports maximaal 30 minuten in tijdelijk geheugen. Eerder wissen kan via het voorbeeld. Facturering en totale statistieken blijven bewaard.",
    api: "De OpenAI API ontvangt tekst en geselecteerde beelden. Training staat standaard uit. Misbruiklogboeken kunnen inhoud 30 dagen of uitzonderlijk langer bewaren.",
    stripe:
      "Stripe verwerkt betalingen en facturen. Inloglinks worden verstuurd via",
    ads: "Met toestemming kunnen klik-ID’s en aankoopwaarden naar Google Ads gaan. Optionele Telegram-meldingen bevatten alleen totalen.",
    page: "Pagina",
    date: "Datum",
    description: "Omschrijving",
    amount: "Bedrag",
    download: "Downloaden",
    unlock: "Ontgrendelen",
    invalid: "Ongeldige of beveiligde pdf. Upload een ontgrendelde kopie.",
  },
  pl: {
    title: "Konwertuj wyciągi bankowe PDF do formatów Excel i CSV",
    converter: "Konwerter LedgerDrop",
    secure: "Bezpiecznie",
    retention:
      "Przetwarzamy pliki w pamięci naszych serwerów przez maksymalnie 30 minut. Możesz je wcześniej usunąć w podglądzie.",
    review:
      "Automatycznie sprawdzamy sumy i salda po operacjach. Przed importem przejrzyj oznaczone wiersze.",
    free: "Bezpłatny podgląd pierwszej strony do pięciu wierszy. Pełne przetwarzanie zużywa kredyty.",
    verified: "Salda są zgodne",
    missing: "Na wyciągu brakuje sald. Zalecana kontrola ręczna.",
    flags: "Wiersze do sprawdzenia",
    remove: "Usuń mój plik teraz",
    deleted: "Usunięto",
    limit: "Trzy bezpłatne podglądy na IP na 24 godziny.",
    help: "Pomoc przy imporcie",
    refusal:
      "Wyjaśniam eksport i pokazuję stan konta. Nie udzielam porad księgowych ani prawnych.",
    excel: "Otwórz skoroszyt i sprawdź arkusz Summary.",
    eu: "Wybierz UTF-8, średnik i przecinek dziesiętny.",
    datev: "Przypisz Wn, Ma i konto przeciwstawne w imporcie ASCII.",
    mapping: "Przypisz datę, kwotę i opis. Najpierw dzień.",
    privacy: "Prywatność i podwykonawcy",
    host: "Własny VPS przetwarza PDF, podglądy i eksporty w pamięci tymczasowej do 30 minut. Możesz je usunąć wcześniej w podglądzie. Zachowujemy rozliczenia i zbiorcze statystyki.",
    api: "API OpenAI otrzymuje tekst i wybrane obrazy. Trenowanie jest domyślnie wyłączone. Dzienniki nadużyć mogą przechowywać treść przez 30 dni lub wyjątkowo dłużej.",
    stripe: "Stripe obsługuje płatności i faktury. Linki logowania wysyła",
    ads: "Za zgodą identyfikatory kliknięć i wartości zakupów mogą trafić do Google Ads. Opcjonalne alerty Telegram zawierają tylko dane zbiorcze.",
    page: "Strona",
    date: "Data",
    description: "Opis",
    amount: "Kwota",
    download: "Pobierz",
    unlock: "Odblokuj",
    invalid: "Nieprawidłowy lub chroniony PDF. Prześlij odblokowany plik.",
  },
};
