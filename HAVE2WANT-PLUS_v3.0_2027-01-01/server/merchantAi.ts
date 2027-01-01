import { runStructuredPrompt, type AiAssistEnv, type AiAssistResult } from './aiAssist';

export interface MerchantDraft {
  title?: string;
  description?: string;
  category?: string;
  priceEur?: number | string | null;
  pricePi?: number | string | null;
  currency?: string;
  stockCount?: number | string | null;
  availability?: string;
  origin?: string;
  certifications?: string[] | string;
  deliveryMode?: string;
  location?: string;
  merchantName?: string;
}

export interface MerchantComparable {
  title?: string;
  priceEur?: number;
  source?: string;
}

export interface MerchantContext {
  channel?: string;
  locale?: string;
  piEurRate?: number;
  verifiedComparables?: MerchantComparable[];
  merchantVerified?: boolean;
}

export interface MerchantSuggestion {
  title: string;
  subtitle: string;
  description: string;
  cta: string;
  category: string;
  highlights: string[];
  complianceNote: string;
}

export interface MerchantAuditFlag {
  code:
    | 'INVENTED_PRICE'
    | 'UNGROUNDED_MARKET_COMPARISON'
    | 'INVENTED_STOCK'
    | 'GUARANTEED_CLAIM'
    | 'UNDECLARED_CERTIFICATION';
  severity: 'error' | 'warning';
  message: string;
  field?: string;
}

export interface MerchantAuditResult {
  passed: boolean;
  flags: MerchantAuditFlag[];
  sanitizedSuggestion: MerchantSuggestion;
}

export interface MerchantAiResult {
  success: boolean;
  provider: AiAssistResult['provider'];
  identity: string;
  rulesCount: number;
  missingFields: string[];
  suggestion: MerchantSuggestion;
  audit: MerchantAuditResult;
  drawbacksOrRisks: string[];
  transparencyNotices: string[];
  selfCritique: {
    checkedByModel: boolean;
    adjusted: boolean;
    notes: string[];
  };
}

export const MERCHANT_AI_IDENTITY =
  'Commerciante AI di HAVE2WANT PLUS — Assistente editoriale commerciale anti-allucinazione';

export const MERCHANT_AI_CHARTER_BINDING =
  'Conforme a HAVE2WANT — Principi Fondanti e Regolamento Commerciale (Indipendenza, trasparenza e rispetto reciproco, Art. 1–8): nessun favoritismo commerciale, nessuna recensione comprata, trasparenza su prezzi, provenienza e condizioni.';

export const MERCHANT_AI_RULES: readonly string[] = [
  '1. Non inventare mai prezzi in Euro o Pi se non presenti nella bozza del commerciante.',
  '2. Non effettuare confronti con prezzi di mercato o concorrenti senza dati verificati in context.verifiedComparables.',
  '3. Non dichiarare disponibilità di magazzino, scorte limitate o urgenza se non indicate nella bozza.',
  '4. Non promettere garanzie legali, rimborsi garantiti o risultati certi non dichiarati dal venditore.',
  '5. Non attribuire certificazioni (BIO, DOP, IGP, DOC, ISO o simili) se assenti dai dati di partenza.',
  '6. Rispetta rigorosamente origine territoriale, modalità di consegna e categoria reali della bozza.',
  '7. Segnala esplicitamente in missingFields ogni campo commerciale mancante senza colmarlo con supposizioni.',
  '8. Redigi testi italiani brevi, chiari, concreti e privi di slogan iperbolici non verificabili.',
  '9. Mantieni separati i fatti forniti dal venditore dai miglioramenti di leggibilità del testo.',
  '10. Sottoponi sempre la proposta a verifica critica e controllo deterministico prima della risposta finale.',
];

function parsePositiveNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const normalized = typeof val === 'string' ? val.replace(',', '.').trim() : val;
  const num = Number(normalized);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function hasExplicitStock(draft: MerchantDraft): boolean {
  if (draft.stockCount !== null && draft.stockCount !== undefined && String(draft.stockCount).trim() !== '') {
    const n = Number(draft.stockCount);
    if (Number.isFinite(n) && n >= 0) return true;
  }
  return Boolean(String(draft.availability || '').trim());
}

function normalizeCertificationsList(draft: MerchantDraft): string {
  if (Array.isArray(draft.certifications)) {
    return draft.certifications.map((c) => String(c || '').trim()).filter(Boolean).join(' ');
  }
  return String(draft.certifications || '').trim();
}

export function computeMissingFields(draft: MerchantDraft): string[] {
  const missing: string[] = [];
  if (String(draft.title || '').trim().length < 3) {
    missing.push('title');
  }
  if (String(draft.description || '').trim().length < 12) {
    missing.push('description');
  }
  const hasPrice =
    parsePositiveNumber(draft.priceEur) !== null || parsePositiveNumber(draft.pricePi) !== null;
  if (!hasPrice) {
    missing.push('price');
  }
  if (!String(draft.category || '').trim()) {
    missing.push('category');
  }
  if (!hasExplicitStock(draft)) {
    missing.push('availability');
  }
  if (!String(draft.deliveryMode || '').trim()) {
    missing.push('deliveryMode');
  }
  if (!String(draft.location || '').trim()) {
    missing.push('location');
  }
  return missing;
}

function stripPattern(text: string, regex: RegExp): string {
  const normalized = text.replace(regex, '').split(/\s+/).filter(Boolean).join(' ');
  let out = '';
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (
      ch === ' ' &&
      i + 1 < normalized.length &&
      ',.;:!?'.includes(normalized[i + 1])
    ) {
      continue;
    }
    out += ch;
  }
  return out.trim();
}

export function auditSuggestion(
  suggestion: Partial<MerchantSuggestion>,
  draft: MerchantDraft,
  context: MerchantContext = {}
): MerchantAuditResult {
  const flags: MerchantAuditFlag[] = [];
  const hasDraftPrice =
    parsePositiveNumber(draft.priceEur) !== null || parsePositiveNumber(draft.pricePi) !== null;
  const comparablesCount = Array.isArray(context.verifiedComparables)
    ? context.verifiedComparables.length
    : 0;
  const hasStockInfo = hasExplicitStock(draft);
  const draftSourceText = `${String(draft.title || '')} ${String(draft.description || '')} ${normalizeCertificationsList(draft)}`.toLowerCase();

  const priceRegex =
    /(?:\d{1,12}(?:[.,]\d{1,4})?[ \t]{0,4}(?:€|π|(?:eur|euro|pi)\b)|(?:€|π|\b(?:eur|pi))[ \t]{0,4}\d{1,12}(?:[.,]\d{1,4})?)/gi;
  const comparisonRegex = /(?:prezzo[ \t]{1,4}di[ \t]{1,4}mercato|risparmio[ \t]{1,4}del[ \t]{1,4}\d{1,3}%?|meno[ \t]{1,4}caro|sotto[ \t]{1,4}costo|più[ \t]{1,4}basso[ \t]{1,4}del[ \t]{1,4}mercato|rispetto[ \t]{1,4}alla[ \t]{1,4}concorrenza)/gi;
  const stockRegex = /(?:ultimi[ \t]{1,4}(?:\d{1,6}[ \t]{1,4})?pezzi|solo[ \t]{1,4}\d{1,6}[ \t]{1,4}disponibil[ei]|scorte[ \t]{1,4}limitate|in[ \t]{1,4}esaurimento|disponibilità[ \t]{1,4}immediata[ \t]{1,4}di[ \t]{1,4}\d{1,6})/gi;
  const guaranteeRegex = /(?:100%[ \t]{0,4}garantit[oaie]|garanzia[ \t]{1,4}totale|soddisfatti[ \t]{1,4}o[ \t]{1,4}rimborsati|risultato[ \t]{1,4}assicurato|zero[ \t]{1,4}rischi)/gi;
  const certificationRegex = /\b(?:biologico|bio[ \t]{1,4}certificat[oa]|dop|igp|docg?|iso[ \t]{0,4}\d{1,6})\b/gi;

  const cleanTextField = (raw: string, fieldName: string): string => {
    let text = String(raw || '').trim();
    if (!text) return '';

    if (!hasDraftPrice && priceRegex.test(text)) {
      priceRegex.lastIndex = 0;
      flags.push({
        code: 'INVENTED_PRICE',
        severity: 'error',
        field: fieldName,
        message: 'Prezzo rimosso: assente nella bozza del commerciante.',
      });
      text = stripPattern(text, priceRegex);
    }
    priceRegex.lastIndex = 0;

    if (comparablesCount === 0 && comparisonRegex.test(text)) {
      comparisonRegex.lastIndex = 0;
      flags.push({
        code: 'UNGROUNDED_MARKET_COMPARISON',
        severity: 'error',
        field: fieldName,
        message: 'Confronto di mercato rimosso: nessun dato comparabile verificato disponibile.',
      });
      text = stripPattern(text, comparisonRegex);
    }
    comparisonRegex.lastIndex = 0;

    if (!hasStockInfo && stockRegex.test(text)) {
      stockRegex.lastIndex = 0;
      flags.push({
        code: 'INVENTED_STOCK',
        severity: 'error',
        field: fieldName,
        message: 'Indicazione di scorte o quantità rimossa: non dichiarata dal commerciante.',
      });
      text = stripPattern(text, stockRegex);
    }
    stockRegex.lastIndex = 0;

    if (guaranteeRegex.test(text) && !guaranteeRegex.test(draftSourceText)) {
      guaranteeRegex.lastIndex = 0;
      flags.push({
        code: 'GUARANTEED_CLAIM',
        severity: 'warning',
        field: fieldName,
        message: 'Promessa di garanzia non verificabile rimossa dal testo.',
      });
      text = stripPattern(text, guaranteeRegex);
    }
    guaranteeRegex.lastIndex = 0;

    const certMatches = text.match(certificationRegex);
    if (certMatches && certMatches.some((tok) => !draftSourceText.includes(tok.toLowerCase()))) {
      flags.push({
        code: 'UNDECLARED_CERTIFICATION',
        severity: 'warning',
        field: fieldName,
        message: 'Riferimento a certificazione non dichiarata rimosso dal testo.',
      });
      text = stripPattern(text, certificationRegex);
    }

    return text;
  };

  const title =
    cleanTextField(String(suggestion.title || draft.title || ''), 'title').slice(0, 72) ||
    String(draft.title || 'Proposta commerciale da completare').trim().slice(0, 72);

  const subtitle = cleanTextField(String(suggestion.subtitle || ''), 'subtitle').slice(0, 96);
  const description =
    cleanTextField(String(suggestion.description || draft.description || ''), 'description').slice(0, 420) ||
    String(draft.description || 'Descrizione da integrare a cura del venditore.').trim().slice(0, 420);

  const cta =
    cleanTextField(String(suggestion.cta || 'Contatta il venditore'), 'cta').slice(0, 32) ||
    'Contatta il venditore';

  const highlights = (Array.isArray(suggestion.highlights) ? suggestion.highlights : [])
    .map((h, idx) => cleanTextField(String(h || ''), `highlights[${idx}]`).slice(0, 90))
    .filter(Boolean)
    .slice(0, 4);

  const uniqueFlags: MerchantAuditFlag[] = [];
  const seen = new Set<string>();
  for (const f of flags) {
    const key = `${f.code}:${f.field || ''}`;
    if (!seen.has(key)) {
      seen.add(key);
      uniqueFlags.push(f);
    }
  }

  return {
    passed: uniqueFlags.length === 0,
    flags: uniqueFlags,
    sanitizedSuggestion: {
      title,
      subtitle,
      description,
      cta,
      category: String(suggestion.category || draft.category || 'alimentari_km0').trim(),
      highlights,
      complianceNote:
        uniqueFlags.length === 0
          ? 'Contenuto allineato ai soli dati forniti dal venditore.'
          : 'Alcune affermazioni non presenti nei dati originali sono state rimosse automaticamente.',
    },
  };
}

function buildGroundedFallbackSuggestion(
  draft: MerchantDraft,
  missingFields: string[]
): MerchantSuggestion {
  const rawTitle = String(draft.title || '').trim();
  const rawDesc = String(draft.description || '').trim();
  const priceEur = parsePositiveNumber(draft.priceEur);
  const pricePi = parsePositiveNumber(draft.pricePi);

  const title = rawTitle ? rawTitle.slice(0, 64) : 'Scheda prodotto da completare';
  const subtitleParts: string[] = [];
  if (draft.location) subtitleParts.push(String(draft.location).trim());
  if (draft.deliveryMode) subtitleParts.push(String(draft.deliveryMode).trim());
  if (priceEur !== null) subtitleParts.push(`${priceEur} EUR`);
  else if (pricePi !== null) subtitleParts.push(`${pricePi} π`);

  const highlights: string[] = [];
  if (draft.origin) highlights.push(`Origine dichiarata: ${String(draft.origin).trim()}`);
  if (draft.deliveryMode) highlights.push(`Modalità consegna: ${String(draft.deliveryMode).trim()}`);
  if (hasExplicitStock(draft)) {
    const stockText =
      draft.availability && String(draft.availability).trim()
        ? String(draft.availability).trim()
        : `${draft.stockCount} disponibili`;
    highlights.push(`Disponibilità: ${stockText}`);
  }
  const certs = normalizeCertificationsList(draft);
  if (certs) highlights.push(`Dichiarazioni: ${certs}`);

  const description = rawDesc
    ? rawDesc.slice(0, 380)
    : missingFields.length > 0
    ? `Scheda bozza preparata sui dati disponibili. Campi da completare: ${missingFields.join(', ')}.`
    : 'Offerta commerciale verificabile direttamente con il venditore.';

  return {
    title,
    subtitle: subtitleParts.join(' · ').slice(0, 90) || 'Verifica diretta con il commerciante',
    description,
    cta: 'Richiedi dettagli',
    category: String(draft.category || 'alimentari_km0').trim(),
    highlights: highlights.slice(0, 4),
    complianceNote: 'Testo generato esclusivamente dai campi forniti nella bozza.',
  };
}

function computeBalancedMerchantAlerts(
  draft: MerchantDraft,
  missingFields: string[],
  context: MerchantContext
): { drawbacksOrRisks: string[]; transparencyNotices: string[] } {
  const drawbacksOrRisks: string[] = [];
  const transparencyNotices: string[] = [];

  if (missingFields.includes('price')) {
    drawbacksOrRisks.push('Prezzo non dichiarato: l’acquirente non può confrontare il costo reale né il prezzo unitario.');
  }
  if (missingFields.includes('availability')) {
    drawbacksOrRisks.push('Disponibilità/scorte non specificate: rischio di ritardi o indisponibilità alla conferma.');
  }
  if (missingFields.includes('deliveryMode')) {
    drawbacksOrRisks.push('Modalità di consegna e costi accessori non dichiarati nella scheda.');
  }
  if (!String(draft.origin || '').trim()) {
    transparencyNotices.push('Origine / provenienza del bene non indicata dal venditore.');
  }
  if (!normalizeCertificationsList(draft)) {
    transparencyNotices.push('Nessuna certificazione documentata fornita in bozza.');
  }
  if (!context.merchantVerified) {
    transparencyNotices.push('Stato commerciante da verificare direttamente su ordini e recensioni reali.');
  }
  transparencyNotices.push(
    'Nota di neutralità HAVE2WANT: il supporto AI non privilegia il venditore nel comparatore né nasconde limiti o dati assenti.'
  );

  return { drawbacksOrRisks, transparencyNotices };
}

function buildMerchantGenerationPrompt(
  draft: MerchantDraft,
  context: MerchantContext,
  missingFields: string[]
): string {
  return `${MERCHANT_AI_IDENTITY}

${MERCHANT_AI_CHARTER_BINDING}

REGOLE INDEROGABILI:
${MERCHANT_AI_RULES.join('\n')}
- Segnala in modo oggettivo eventuali punti deboli, limiti dell'offerta o dati non verificabili senza favorire il commerciante.

DATI BOZZA VENDITORE (unica fonte di verità):
${JSON.stringify(draft)}

CONTESTO:
${JSON.stringify(context)}

CAMPI MANCANTI RILEVATI: ${JSON.stringify(missingFields)}

Restituisci SOLO JSON valido con questa struttura esatta:
{
  "title": "titolo conciso fedele alla bozza (max 64 caratteri)",
  "subtitle": "sottotitolo fattuale basato solo sui dati presenti (max 90 caratteri)",
  "description": "descrizione chiara in italiano senza invenzioni (max 380 caratteri)",
  "cta": "invito sobrio (max 28 caratteri)",
  "category": "categoria della bozza o più pertinente",
  "highlights": ["solo punti basati su fatti reali presenti nella bozza", "punto 2"]
}`;
}

function buildSelfCritiquePrompt(
  candidate: MerchantSuggestion,
  draft: MerchantDraft,
  context: MerchantContext
): string {
  return `Sei il revisore anti-allucinazione di ${MERCHANT_AI_IDENTITY}.
Controlla questa bozza generata rispetto ai dati reali del venditore e rimuovi qualsiasi prezzo inventato, confronto non verificato in context.verifiedComparables, scorta inventata, garanzia o certificazione assente.

REGOLE:
${MERCHANT_AI_RULES.join('\n')}

BOZZA VENDITORE:
${JSON.stringify(draft)}

CONTESTO VERIFICATO:
${JSON.stringify(context)}

TESTO CANDIDATO:
${JSON.stringify(candidate)}

Restituisci SOLO JSON valido:
{
  "adjusted": true/false,
  "notes": ["eventuale correzione sintetica"],
  "revised": {
    "title": "...",
    "subtitle": "...",
    "description": "...",
    "cta": "...",
    "category": "...",
    "highlights": ["..."]
  }
}`;
}

export async function runMerchantAi(
  draft: MerchantDraft,
  context: MerchantContext = {},
  env?: AiAssistEnv
): Promise<MerchantAiResult> {
  const safeDraft: MerchantDraft = draft && typeof draft === 'object' ? draft : {};
  const draftTotalLen =
    String(safeDraft.title || '').length +
    String(safeDraft.description || '').length +
    String(safeDraft.origin || '').length;
  if (draftTotalLen > 4000) {
    const err: any = new Error('Testo bozza commerciante troppo lungo (max 4000 caratteri).');
    err.status = 413;
    throw err;
  }
  const safeContext: MerchantContext = context && typeof context === 'object' ? context : {};
  const missingFields = computeMissingFields(safeDraft);

  const generationPrompt = buildMerchantGenerationPrompt(safeDraft, safeContext, missingFields);
  const generated = await runStructuredPrompt(generationPrompt, env);

  let provider: AiAssistResult['provider'] = generated.provider;
  const fallbackSuggestion = buildGroundedFallbackSuggestion(safeDraft, missingFields);

  let candidate: MerchantSuggestion = generated.parsed
    ? {
        title: String(generated.parsed.title || fallbackSuggestion.title),
        subtitle: String(generated.parsed.subtitle || fallbackSuggestion.subtitle),
        description: String(generated.parsed.description || fallbackSuggestion.description),
        cta: String(generated.parsed.cta || fallbackSuggestion.cta),
        category: String(generated.parsed.category || fallbackSuggestion.category),
        highlights: Array.isArray(generated.parsed.highlights)
          ? generated.parsed.highlights.map((h: unknown) => String(h || '')).filter(Boolean)
          : fallbackSuggestion.highlights,
        complianceNote: fallbackSuggestion.complianceNote,
      }
    : fallbackSuggestion;

  let checkedByModel = false;
  let adjustedByModel = false;
  const selfCritiqueNotes: string[] = [];

  if (generated.parsed) {
    const critiquePrompt = buildSelfCritiquePrompt(candidate, safeDraft, safeContext);
    const critique = await runStructuredPrompt(critiquePrompt, env);
    if (critique.parsed) {
      checkedByModel = true;
      if (critique.provider !== 'local') {
        provider = critique.provider;
      }
      adjustedByModel = Boolean(critique.parsed.adjusted);
      if (Array.isArray(critique.parsed.notes)) {
        for (const n of critique.parsed.notes.slice(0, 4)) {
          const clean = String(n || '').trim();
          if (clean) selfCritiqueNotes.push(clean);
        }
      }
      if (critique.parsed.revised && typeof critique.parsed.revised === 'object') {
        const rev = critique.parsed.revised as Record<string, unknown>;
        candidate = {
          title: String(rev.title || candidate.title),
          subtitle: String(rev.subtitle || candidate.subtitle),
          description: String(rev.description || candidate.description),
          cta: String(rev.cta || candidate.cta),
          category: String(rev.category || candidate.category),
          highlights: Array.isArray(rev.highlights)
            ? rev.highlights.map((h) => String(h || '')).filter(Boolean)
            : candidate.highlights,
          complianceNote: candidate.complianceNote,
        };
      }
    }
  }

  const audit = auditSuggestion(candidate, safeDraft, safeContext);
  if (!audit.passed) {
    for (const f of audit.flags) {
      selfCritiqueNotes.push(f.message);
    }
  }

  const balanced = computeBalancedMerchantAlerts(safeDraft, missingFields, safeContext);

  return {
    success: true,
    provider,
    identity: MERCHANT_AI_IDENTITY,
    rulesCount: MERCHANT_AI_RULES.length,
    missingFields,
    suggestion: audit.sanitizedSuggestion,
    audit,
    drawbacksOrRisks: balanced.drawbacksOrRisks,
    transparencyNotices: balanced.transparencyNotices,
    selfCritique: {
      checkedByModel,
      adjusted: adjustedByModel || !audit.passed,
      notes: selfCritiqueNotes,
    },
  };
}
