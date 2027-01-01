export interface CommercialCharterArticle {
  number: number;
  title: string;
  paragraphs: readonly string[];
}

export type ReviewVerificationDimension =
  | 'identity'
  | 'purchase'
  | 'payment'
  | 'delivery'
  | 'product_experience';

export const REVIEW_VERIFICATION_DIMENSIONS: ReadonlyArray<{
  key: ReviewVerificationDimension;
  label: string;
}> = [
  { key: 'identity', label: 'Identità verificata' },
  { key: 'purchase', label: 'Acquisto' },
  { key: 'payment', label: 'Pagamento' },
  { key: 'delivery', label: 'Consegna' },
  { key: 'product_experience', label: 'Esperienza del prodotto' },
];

export const HAVE2WANT_COMMERCIAL_CHARTER = {
  brandIdentity: 'HAVE2WANT PLUS',
  heading: 'HAVE2WANT — PRINCIPI FONDANTI E REGOLAMENTO COMMERCIALE',
  subheading: 'Indipendenza, trasparenza e rispetto reciproco',
  articles: [
    {
      number: 1,
      title: 'La nostra missione',
      paragraphs: [
        "HAVE2WANT nasce per offrire agli utenti un mercato libero, trasparente e indipendente, nel quale poter conoscere, confrontare e valutare prodotti e servizi senza condizionamenti commerciali.",
        "La nostra priorità è tutelare il diritto dell'utente a scegliere consapevolmente.",
      ],
    },
    {
      number: 2,
      title: 'Libertà commerciale e rispetto reciproco',
      paragraphs: [
        'Qualsiasi commerciante può entrare in HAVE2WANT e utilizzare gli strumenti disponibili per presentare, pubblicizzare e valorizzare i propri prodotti e servizi.',
        'HAVE2WANT offre visibilità, opportunità commerciali e strumenti di confronto.',
        'In cambio pretende correttezza, trasparenza, collaborazione e rispetto nei confronti degli utenti e della piattaforma.',
        'La partecipazione è libera e volontaria. Chi condivide questi principi è il benvenuto. Chi non li condivide è libero di non partecipare.',
      ],
    },
    {
      number: 3,
      title: 'Nessun favoritismo commerciale',
      paragraphs: [
        'HAVE2WANT non vende privilegi commerciali.',
        'Nessun pagamento garantisce una posizione migliore nei confronti.',
        'Nessuna sponsorizzazione influenza le valutazioni.',
        'Nessun marchio riceve trattamenti preferenziali.',
        'Nessun commerciante può acquistare recensioni positive.',
        'Nessuno sponsor può condizionare il giudizio del comparatore.',
        'Nessuna critica documentata può essere nascosta per interesse economico.',
        'La pubblicità, quando presente, deve essere chiaramente identificabile e completamente separata dai giudizi commerciali.',
      ],
    },
    {
      number: 4,
      title: 'Indipendenza del comparatore',
      paragraphs: [
        'Il comparatore HAVE2WANT deve applicare gli stessi criteri a tutti i prodotti e servizi.',
        'Le valutazioni devono basarsi su caratteristiche verificabili, qualità, provenienza, prezzo, condizioni commerciali e documentazione disponibile.',
        'Un prodotto sponsorizzato può ricevere una valutazione negativa, così come un prodotto non sponsorizzato può ricevere una valutazione positiva.',
        "L'interesse economico della piattaforma non deve mai modificare il risultato del confronto.",
      ],
    },
    {
      number: 5,
      title: 'Recensioni e reputazione',
      paragraphs: [
        'La reputazione commerciale non si compra e non si dichiara: si dimostra.',
        "Le recensioni presentate come verificate devono essere sostenute da prove adeguate dell'esperienza commerciale.",
        "L'identità verificata, l'acquisto, il pagamento, la consegna e l'esperienza del prodotto sono elementi distinti e devono essere verificati separatamente.",
        'Le opinioni non supportate da prove non devono essere presentate come esperienze commerciali verificate.',
      ],
    },
    {
      number: 6,
      title: "Tutela dell'utente",
      paragraphs: [
        'HAVE2WANT pretende che ogni commerciante fornisca informazioni corrette e non ingannevoli.',
        'Prezzi, caratteristiche, provenienza, disponibilità, garanzie e condizioni di vendita devono essere dichiarati con trasparenza.',
        'Comportamenti fraudolenti o ripetute violazioni documentate possono comportare provvedimenti proporzionati, nel rispetto del diritto di contestazione.',
      ],
    },
    {
      number: 7,
      title: 'Parità di trattamento',
      paragraphs: [
        'Le regole sono uguali per tutti.',
        'Non importa se un commerciante è grande o piccolo, conosciuto o sconosciuto, sponsorizzato o non sponsorizzato.',
        'Nessuno deve essere favorito o penalizzato per il solo fatto di non investire in pubblicità.',
      ],
    },
    {
      number: 8,
      title: 'Principio di reciprocità',
      paragraphs: [
        'HAVE2WANT rispetta i commercianti corretti e offre loro un’opportunità commerciale.',
        'In cambio pretende rispetto per la piattaforma e soprattutto per le persone che la utilizzano.',
        'Il commerciante è libero di partecipare o andarsene. HAVE2WANT è libera di rifiutare condizioni incompatibili con i propri principi e di intervenire in presenza di violazioni accertate.',
        'La collaborazione commerciale deve produrre valore per entrambe le parti, senza compromettere i diritti dei consumatori.',
      ],
    },
  ] as readonly CommercialCharterArticle[],
  finalDeclaration: {
    title: 'DICHIARAZIONE FINALE',
    paragraphs: [
      'HAVE2WANT non è al servizio degli sponsor. È al servizio delle persone.',
      'Non siamo qui per compiacere i marchi, proteggere interessi commerciali o vendere giudizi.',
      'Siamo qui per offrire un servizio utile, indipendente e trasparente.',
      'Chi vuole partecipare trova spazio, visibilità e opportunità.',
      'Chi vuole privilegi, favoritismi o valutazioni comprate non troverà spazio nel nostro modello commerciale.',
      'Libertà di promozione. Indipendenza di valutazione. Rispetto reciproco. Tutela dell’utente.',
      'La nostra reputazione non è in vendita.',
      'La fiducia si conquista con i fatti.',
    ] as readonly string[],
  },
} as const;
