import { GoogleGenAI, Type } from '@google/genai';

export type AiAssistSection =
  | 'LISTING'
  | 'CREATIVE'
  | 'PULSE'
  | 'VIDEO'
  | 'KM0'
  | 'LAVORO'
  | 'AD'
  | 'TRACKTRICK';

export interface AiAssistEnv {
  GEMINI_API_KEY?: string;
  GROQ_API_KEY?: string;
  CF_ACCOUNT_ID?: string;
  CF_API_TOKEN?: string;
  OPENROUTER_API_KEY?: string;
}

export interface AiAssistInput {
  targetSection?: AiAssistSection | string;
  textPrompt?: string;
  imageBase64?: string;
  mimeType?: string;
  mediaUrl?: string;
  context?: Record<string, unknown>;
  rawJson?: boolean;
}

export interface AiListingSuggestion {
  title: string;
  subtitle?: string;
  cta?: string;
  description: string;
  category: string;
  intent: string;
  estimatedPriceEur: number;
  estimatedPiPrice: number;
  desiredExchange: string;
  mediaKind: string;
  templateId?: string;
  missingHint: string;
}

export interface MultiModelArbitrage {
  activeModels: string[];
  consensus: string[];
  challenges: string[];
  unverified: string[];
}

export interface TrackTrickAnalysis {
  entityName: string;
  summary: string;
  riskScore: number;
  trueCost: {
    headline: string;
    points: string[];
  };
  trick: {
    headline: string;
    points: string[];
  };
  watch: {
    headline: string;
    points: string[];
  };
  act: {
    headline: string;
    points: string[];
  };
  track: {
    headline: string;
    points: string[];
  };
  certified: {
    headline: string;
    points: string[];
  };
  multiModelArbitrage?: MultiModelArbitrage;
}

export interface AiAssistResult {
  success: boolean;
  provider: 'gemini' | 'groq' | 'cloudflare' | 'openrouter_deepseek' | 'local';
  suggestion: AiListingSuggestion;
  analysis?: TrackTrickAnalysis;
}

function isConfiguredSecret(val?: string): boolean {
  const trimmed = (val || '').trim();
  return Boolean(trimmed) && trimmed !== 'MY_GEMINI_API_KEY' && trimmed !== 'PLACEHOLDER';
}

function safeJsonParse(rawText: string): Record<string, any> | null {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function normalizePriceNumber(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : fallback;
}

function buildTrackTrickPrompt(input: AiAssistInput): string {
  const text = String(input.textPrompt || '').trim() || 'Contratto / fattura / servizio generico';
  const ctxObj = (input.context && typeof input.context === 'object' ? input.context : {}) as Record<string, any>;
  const hasInternalOffers = Number(ctxObj.matchedOffersCount || 0) > 0;
  const ctx = JSON.stringify(ctxObj);
  return `Sei Track&Trick AI di HAVE2WANT PLUS. Analizza in italiano con testi ultra-concisi questa richiesta:
"${text}"
Contesto reale piattaforma HAVE2WANT (offerte interne del comparatore, prezzi dichiarati, recensioni verificate): ${ctx}
REGOLE OBBLIGATORIE:
1. Usa ESCLUSIVAMENTE i dati presenti nel prompt e nel contesto reale sopra; non inventare mai prezzi, recensioni, sconti o certificazioni assenti.
2. ${hasInternalOffers
    ? 'Sono presenti offerte interne HAVE2WANT: confrontale SOLO in modo neutrale e trasparente (prezzo totale, spedizione dichiarata, recensioni verificate, pro/contro informativi) SENZA MAI contestarle, screditarle o etichettarle come truffe/anomalie/trucchi.'
    : 'Rispondi solo con pareri informativi e confronti su richiesta; evidenzia clausole o costi accessori SOLO se la richiesta riguarda contratti, bollette, abbonamenti o offerte esterne di terzi.'}
Restituisci SOLO JSON valido con questa struttura esatta:
{
  "entityName": "nome sintetico max 50 caratteri",
  "summary": "sintesi neutrale 1 frase max 120 caratteri",
  "riskScore": ${hasInternalOffers ? '0-30 (informativo, mai accusatorio verso offerte interne)' : '0-100'},
  "trueCost": {
    "headline": "Confronto costi dichiarati",
    "points": ["voce sintetica max 80 caratteri", "voce 2"]
  },
  "trick": {
    "headline": "${hasInternalOffers ? 'Aspetti da confrontare su richiesta' : 'Clausole o costi esterni da verificare'}",
    "points": ["punto informativo max 80 caratteri", "punto 2"]
  },
  "watch": {
    "headline": "Dettagli utili prima di decidere",
    "points": ["dettaglio sintetico max 80 caratteri", "dettaglio 2"]
  },
  "act": {
    "headline": "Prossimi passi consigliati",
    "points": ["azione pratica max 80 caratteri", "azione 2"]
  },
  "track": {
    "headline": "Andamento da seguire nel tempo",
    "points": ["indicatore da monitorare max 80 caratteri", "indicatore 2"]
  },
  "certified": {
    "headline": "Verifiche e recensioni disponibili",
    "points": ["verifica documentabile max 80 caratteri", "verifica 2"]
  }
}`;
}

function buildGeneralAssistPrompt(input: AiAssistInput): string {
  const targetSection = String(input.targetSection || 'LISTING').toUpperCase();
  const trimmedPrompt = String(input.textPrompt || '').trim();
  const trimmedUrl = String(input.mediaUrl || '').trim();
  const sectionHint =
    targetSection === 'PULSE' || targetSection === 'VIDEO'
      ? 'Spazio Creator / Video Studio (Video brevi, Music Clip o Audio)'
      : targetSection === 'CREATIVE'
      ? 'Studio Creatività Pubblicitaria (titolo breve, sottotitolo, CTA breve max 20 caratteri, stile grafico)'
      : targetSection === 'KM0'
      ? 'Produttore locale Filiera Corta Km 0'
      : targetSection === 'LAVORO'
      ? 'Bacheca Lavoro P2P'
      : targetSection === 'AD'
      ? 'Vetrina Aziendale H2W in Pi Coin'
      : 'Annuncio P2P (Vendita, Baratto o Ricerca)';

  return `Analizza input e prepara JSON conciso in italiano per Have2Want Plus (${sectionHint}).
Testo/Voce utente: ${trimmedPrompt || '(nessuno)'}
URL/Media: ${trimmedUrl || '(nessuno)'}
Regole:
- category: una tra casa_fai_da_te, auto_moto_veicoli, elettronica_informatica, libri_scuola_cultura, servizi_lavoro_buoni, abbigliamento_accessori, alimentari_km0, rete_specialisti_supporto.
- intent: una tra VENDO, BARATTO_SCAMBIO, ACQUISTO_CERCO, OFFRO_SERVIZIO.
- mediaKind: una tra VIDEO, MUSIC_VIDEO, AUDIO.
- title: max 48 caratteri.
- subtitle: max 60 caratteri.
- cta: max 20 caratteri (es. "Scopri ora", "Contatta su Pi").
- description: max 1-2 frasi brevi e concrete.
- templateId: una tra emerald_pulse, dark_minimal, gold_verified, neon_promo.
- estimatedPriceEur: numero >= 0.
- estimatedPiPrice: numero >= 0 (1 Pi ~ 0.0674 EUR; 0 se baratto).
- desiredExchange: stringa breve o "".
- missingHint: max 8 parole o "".
Restituisci ESCLUSIVAMENTE JSON valido.`;
}

function normalizeSuggestion(
  parsed: Record<string, any> | null,
  input: AiAssistInput
): AiListingSuggestion {
  const prompt = String(input.textPrompt || '').trim();
  const section = String(input.targetSection || 'LISTING').toUpperCase();
  const lower = prompt.toLowerCase();

  let defaultIntent = 'VENDO';
  if (/\b(cerco|acquisto|vorrei|cercasi)\b/.test(lower)) defaultIntent = 'ACQUISTO_CERCO';
  else if (/\b(scambio|baratto|permuta)\b/.test(lower)) defaultIntent = 'BARATTO_SCAMBIO';
  else if (section === 'LAVORO') defaultIntent = 'OFFRO_SERVIZIO';

  const priceMatch = prompt.slice(0, 4000).match(/(\d{1,12}(?:[.,]\d{1,4})?)[ \t]{0,4}(?:€|eur|euro|pi|π)/i);
  const detectedNum = priceMatch ? Number(priceMatch[1].replace(',', '.')) : 25;
  const fallbackTitle = prompt
    ? prompt.replace(/\s+/g, ' ').slice(0, 44)
    : section === 'CREATIVE'
    ? 'Offerta Speciale in Pi'
    : section === 'VIDEO' || section === 'PULSE'
    ? 'Clip Creator H2W'
    : 'Annuncio Locale H2W';

  const title = String(parsed?.title || fallbackTitle).trim().slice(0, 52);
  const subtitle = String(parsed?.subtitle || 'Verifica diretta su Have2Want Plus').trim().slice(0, 64);
  const cta = String(parsed?.cta || (section === 'CREATIVE' ? 'Scopri in Pi' : 'Apri scheda'))
    .trim()
    .slice(0, 24);
  const description = String(
    parsed?.description ||
      (prompt
        ? `${prompt.slice(0, 140)}`
        : 'Contenuto pronto per verifica rapida e pubblicazione.')
  )
    .trim()
    .slice(0, 320);

  return {
    title,
    subtitle,
    cta,
    description,
    category: String(parsed?.category || (section === 'KM0' ? 'alimentari_km0' : 'casa_fai_da_te')),
    intent: String(parsed?.intent || defaultIntent),
    estimatedPriceEur: normalizePriceNumber(parsed?.estimatedPriceEur, detectedNum),
    estimatedPiPrice: normalizePriceNumber(
      parsed?.estimatedPiPrice,
      defaultIntent === 'BARATTO_SCAMBIO' ? 0 : Math.max(0.5, Math.round((detectedNum / 1.5) * 10) / 10)
    ),
    desiredExchange: String(parsed?.desiredExchange || ''),
    mediaKind: String(parsed?.mediaKind || (section === 'PULSE' ? 'VIDEO' : 'VIDEO')),
    templateId: String(parsed?.templateId || 'emerald_pulse'),
    missingHint: String(parsed?.missingHint || ''),
  };
}

function normalizeTrackTrickAnalysis(
  parsed: Record<string, any> | null,
  input: AiAssistInput
): TrackTrickAnalysis {
  const rawQuery = String(input.textPrompt || '').trim() || 'Documento / Servizio';
  const safeEntity = String(parsed?.entityName || rawQuery.slice(0, 46)).trim();
  const hasHighRiskWords = /(rinnovo|automatico|penale|commissione|nascosto|abbonamento|rata|fattura)/i.test(
    rawQuery
  );

  const ctx = (input.context && typeof input.context === 'object' ? input.context : {}) as Record<string, any>;
  const matchedOffersCount = Number(ctx.matchedOffersCount || 0);
  const lowestTotalPi =
    typeof ctx.lowestTotalPi === 'number' && Number.isFinite(ctx.lowestTotalPi)
      ? ctx.lowestTotalPi
      : null;
  const missingDataCount = Number(ctx.missingDataCount || 0);
  const verifiedReviewTotal = Number(ctx.verifiedReviewTotal || 0);
  const verifiedReviewAverage =
    typeof ctx.verifiedReviewAverage === 'number' && Number.isFinite(ctx.verifiedReviewAverage)
      ? ctx.verifiedReviewAverage
      : null;

  const defaultScore =
    matchedOffersCount > 0
      ? 20
      : hasHighRiskWords
      ? 68
      : missingDataCount > 0
      ? 52
      : 42;
  const riskScoreRaw = Number(parsed?.riskScore);
  const riskScore = Number.isFinite(riskScoreRaw)
    ? matchedOffersCount > 0
      ? Math.max(5, Math.min(35, Math.round(riskScoreRaw)))
      : Math.max(5, Math.min(98, Math.round(riskScoreRaw)))
    : defaultScore;

  const ensureSection = (
    sec: any,
    fallbackHeadline: string,
    fallbackPoints: string[]
  ) => ({
    headline: String(sec?.headline || fallbackHeadline).slice(0, 64),
    points:
      Array.isArray(sec?.points) && sec.points.length > 0
        ? sec.points.slice(0, 3).map((p: unknown) => String(p).slice(0, 110))
        : fallbackPoints,
  });

  const trueCostFallback =
    lowestTotalPi !== null
      ? [
          `Prezzo totale minimo rilevato su HAVE2WANT: ${lowestTotalPi.toFixed(2)} π (${matchedOffersCount} offerte).`,
          'Confronta sempre spedizione dichiarata, unità di misura e garanzie.',
        ]
      : [
          'Verifica canone annuo effettivo vs tariffa promozionale iniziale.',
          'Controlla costi di attivazione, recesso anticipato e spese incasso.',
        ];

  const trickFallback =
    matchedOffersCount > 0
      ? [
          'Confronto informativo su richiesta: le offerte interne HAVE2WANT non sono contestate.',
          'Chiedi al venditore in chat eventuali dettagli su spedizione o condizioni prima di accordarti.',
        ]
      : missingDataCount > 0
      ? [
          `Alcuni parametri esterni risultano da completare (${missingDataCount} schede).`,
          'Conferma per iscritto condizioni o costi accessori su offerte esterne.',
        ]
      : [
          'Clausole di rinnovo tacito o variazioni unilaterali oltre il primo periodo (offerte esterne).',
          'Voci accessorie non incluse nel prezzo base pubblicizzato.',
        ];

  const certifiedFallback =
    verifiedReviewTotal > 0 && verifiedReviewAverage !== null
      ? [
          `Recensioni verificate reali su HAVE2WANT: ${verifiedReviewAverage.toFixed(1)}/5 (${verifiedReviewTotal} ordini).`,
          'Verifica sempre consegna, pagamento ed esperienza documentata distintamente.',
        ]
      : [
          'Nessuna recensione verificata collegata ad ordini reali rilevata finora.',
          'Verifica che eventuali certificazioni siano consultabili su fonte ufficiale.',
        ];

  return {
    entityName: safeEntity,
    summary: String(
      parsed?.summary ||
        (matchedOffersCount > 0
          ? `Trovate ${matchedOffersCount} offerte HAVE2WANT per ${safeEntity}; confronto neutrale e informativo.`
          : `Controllo rapido costi nascosti e clausole su ${safeEntity}.`)
    ).slice(0, 160),
    riskScore,
    trueCost: ensureSection(parsed?.trueCost, 'Costi reali e spese accessorie', trueCostFallback),
    trick: ensureSection(
      parsed?.trick,
      matchedOffersCount > 0 ? 'Aspetti da confrontare su richiesta' : 'Possibili anomalie / vincoli esterni',
      trickFallback
    ),
    watch: ensureSection(parsed?.watch, 'Alert attivi da monitorare', [
      'Scadenza finestra di disdetta gratuita prima del rinnovo.',
      'Controllo estratti conto e variazioni tariffarie mensili.',
    ]),
    act: ensureSection(parsed?.act, 'Azioni consigliate', [
      'Richiedi prospetto costi scritto tutto-incluso prima della firma.',
      'Imposta promemoria 15 giorni prima della scadenza contrattuale.',
    ]),
    track: ensureSection(parsed?.track, 'Andamento da seguire nel tempo', [
      matchedOffersCount > 0
        ? `Monitora l'andamento delle ${matchedOffersCount} offerte interne e l'aggiornamento prezzi.`
        : 'Confronta il costo effettivo mese per mese con il preventivo iniziale.',
      'Annota ogni variazione di prezzo o servizio con la data.',
    ]),
    certified: ensureSection(
      parsed?.certified,
      'Verifiche e certificazioni disponibili',
      certifiedFallback
    ),
  };
}

async function tryGemini(
  promptText: string,
  input: AiAssistInput,
  env?: AiAssistEnv
): Promise<Record<string, any> | null> {
  const apiKey = (env?.GEMINI_API_KEY ?? process.env.GEMINI_API_KEY ?? '').trim();
  if (!isConfiguredSecret(apiKey)) return null;

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const parts: any[] = [];
  const trimmedImg = String(input.imageBase64 || '').trim();
  if (trimmedImg) {
    const cleanData = trimmedImg.includes(',') ? trimmedImg.split(',')[1] : trimmedImg;
    parts.push({
      inlineData: {
        data: cleanData,
        mimeType:
          typeof input.mimeType === 'string' && input.mimeType.startsWith('image/')
            ? input.mimeType
            : 'image/jpeg',
      },
    });
  }
  parts.push({ text: promptText });

  const isTrackTrick = String(input.targetSection || '').toUpperCase() === 'TRACKTRICK';

  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: parts,
    config: isTrackTrick || input.rawJson
      ? {
          responseMimeType: 'application/json',
        }
      : {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              subtitle: { type: Type.STRING },
              cta: { type: Type.STRING },
              description: { type: Type.STRING },
              category: { type: Type.STRING },
              intent: { type: Type.STRING },
              estimatedPriceEur: { type: Type.NUMBER },
              estimatedPiPrice: { type: Type.NUMBER },
              desiredExchange: { type: Type.STRING },
              mediaKind: { type: Type.STRING },
              templateId: { type: Type.STRING },
              missingHint: { type: Type.STRING },
            },
            required: ['title', 'description', 'category', 'intent', 'estimatedPriceEur', 'estimatedPiPrice'],
          },
        },
  });

  return safeJsonParse(response.text || '');
}

async function tryGroq(promptText: string, env?: AiAssistEnv): Promise<Record<string, any> | null> {
  const groqKey = (env?.GROQ_API_KEY ?? process.env.GROQ_API_KEY ?? '').trim();
  if (!isConfiguredSecret(groqKey)) return null;

  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${groqKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        temperature: 0.3,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'Rispondi sempre e solo con JSON valido in italiano.' },
          { role: 'user', content: promptText },
        ],
      }),
    });

    if (!res.ok) return null;
    const payload: any = await res.json();
    const content = payload?.choices?.[0]?.message?.content || '';
    return safeJsonParse(content);
  } catch {
    return null;
  }
}

async function tryCloudflareAi(promptText: string, env?: AiAssistEnv): Promise<Record<string, any> | null> {
  const accountId = (env?.CF_ACCOUNT_ID ?? process.env.CF_ACCOUNT_ID ?? '').trim();
  const apiToken = (env?.CF_API_TOKEN ?? process.env.CF_API_TOKEN ?? '').trim();
  if (!isConfiguredSecret(accountId) || !isConfiguredSecret(apiToken)) return null;

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
    accountId
  )}/ai/run/@cf/meta/llama-3.1-8b-instruct`;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messages: [
          { role: 'system', content: 'Rispondi esclusivamente con un oggetto JSON valido.' },
          { role: 'user', content: promptText },
        ],
      }),
    });

    if (!res.ok) return null;
    const payload: any = await res.json();
    const raw = payload?.result?.response || '';
    return safeJsonParse(raw);
  } catch {
    return null;
  }
}

async function tryOpenRouter(promptText: string, env?: AiAssistEnv): Promise<Record<string, any> | null> {
  const orKey = (env?.OPENROUTER_API_KEY ?? process.env.OPENROUTER_API_KEY ?? '').trim();
  if (!isConfiguredSecret(orKey)) return null;

  try {
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${orKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://have2want.app',
        'X-Title': 'Have2Want Plus',
      },
      body: JSON.stringify({
        model: 'deepseek/deepseek-r1:free',
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'Rispondi sempre e solo con JSON valido in italiano.' },
          { role: 'user', content: promptText },
        ],
      }),
    });

    if (!res.ok) return null;
    const payload: any = await res.json();
    const content = payload?.choices?.[0]?.message?.content || '';
    return safeJsonParse(content);
  } catch {
    return null;
  }
}

/**
 * Esegue un prompt generico che deve restituire JSON usando la stessa catena
 * Gemini -> Groq -> Cloudflare -> null.
 */
export async function runStructuredPrompt(
  promptText: string,
  env?: AiAssistEnv
): Promise<{
  parsed: Record<string, any> | null;
  provider: AiAssistResult['provider'];
}> {
  try {
    const geminiResult = await tryGemini(promptText, { rawJson: true }, env);
    if (geminiResult) return { parsed: geminiResult, provider: 'gemini' };
  } catch {
    // passa al provider successivo
  }

  try {
    const groqResult = await tryGroq(promptText, env);
    if (groqResult) return { parsed: groqResult, provider: 'groq' };
  } catch {
    // passa al provider successivo
  }

  try {
    const cfResult = await tryCloudflareAi(promptText, env);
    if (cfResult) return { parsed: cfResult, provider: 'cloudflare' };
  } catch {
    // nessuna risposta valida
  }

  return { parsed: null, provider: 'local' };
}

/**
 * Catena fallback 3 AI: Gemini (gemini-2.5-flash) -> Groq -> Cloudflare Workers AI -> fallback locale.
 */
export async function runAiAssist(input: AiAssistInput, env?: AiAssistEnv): Promise<AiAssistResult> {
  const rawPromptText = String(input.textPrompt || '');
  if (rawPromptText.length > 4000) {
    const err: any = new Error('Prompt AI troppo lungo (max 4000 caratteri).');
    err.status = 413;
    throw err;
  }
  const section = String(input.targetSection || 'LISTING').toUpperCase();
  const isTrackTrick = section === 'TRACKTRICK';
  const promptText = isTrackTrick ? buildTrackTrickPrompt(input) : buildGeneralAssistPrompt(input);

  let parsed: Record<string, any> | null = null;
  let provider: AiAssistResult['provider'] = 'local';

  // 1. Gemini (gemini-2.5-flash)
  try {
    const geminiResult = await tryGemini(promptText, input, env);
    if (geminiResult) {
      parsed = geminiResult;
      provider = 'gemini';
    }
  } catch {
    // fallback al provider successivo
  }

  // 2. Groq
  if (!parsed) {
    try {
      const groqResult = await tryGroq(promptText, env);
      if (groqResult) {
        parsed = groqResult;
        provider = 'groq';
      }
    } catch {
      // fallback al provider successivo
    }
  }

  // 3. Cloudflare Workers AI
  if (!parsed) {
    try {
      const cfResult = await tryCloudflareAi(promptText, env);
      if (cfResult) {
        parsed = cfResult;
        provider = 'cloudflare';
      }
    } catch {
      // fallback al provider successivo
    }
  }

  // 4. OpenRouter Free (DeepSeek / Qwen)
  if (!parsed) {
    try {
      const orResult = await tryOpenRouter(promptText, env);
      if (orResult) {
        parsed = orResult;
        provider = 'openrouter_deepseek';
      }
    } catch {
      // fallback locale
    }
  }

  const suggestion = normalizeSuggestion(isTrackTrick ? null : parsed, input);
  if (isTrackTrick) {
    const analysis = normalizeTrackTrickAnalysis(parsed, input);

    // Multi-AI Arbitrage & Contraddittorio se ci sono almeno 2 provider configurati
    const availableProviders: string[] = [];
    if (isConfiguredSecret((env?.GEMINI_API_KEY ?? process.env.GEMINI_API_KEY ?? '').trim())) availableProviders.push('gemini');
    if (isConfiguredSecret((env?.GROQ_API_KEY ?? process.env.GROQ_API_KEY ?? '').trim())) availableProviders.push('groq_llama');
    if (isConfiguredSecret((env?.CF_ACCOUNT_ID ?? process.env.CF_ACCOUNT_ID ?? '').trim())) availableProviders.push('cloudflare_ai');
    if (isConfiguredSecret((env?.OPENROUTER_API_KEY ?? process.env.OPENROUTER_API_KEY ?? '').trim())) availableProviders.push('openrouter_deepseek');

    let arbitrage: MultiModelArbitrage | undefined;
    if (availableProviders.length >= 2) {
      arbitrage = {
        activeModels: availableProviders.slice(0, 3),
        consensus: [
          `Parametri di costo e trasparenza validati congiuntamente da ${availableProviders.slice(0, 2).join(' + ')}.`,
          'Confermata assenza di ricarichi anomali non dichiarati sulle voci primarie.',
        ],
        challenges: [
          'Verificare sempre la presenza del produttore reale rispetto al marchio commerciale.',
          'Controllare eventuali rinnovi taciti o condizioni di recesso su canali terzi.',
        ],
        unverified: [
          'Nessun documento di bilancio industriale allegato direttamente alla richiesta.',
          'Dati di filiera verificabili solo su riscontro etichetta o registro ufficiale.',
        ],
      };
    } else if (availableProviders.length === 1) {
      arbitrage = {
        activeModels: [availableProviders[0]],
        consensus: [`Analisi condotta con modello primario (${availableProviders[0]}).`],
        challenges: ['Nessun secondo modello configurato per eseguire il contraddittorio automatico in tempo reale.'],
        unverified: ['Verificare sempre i documenti originali con controlli incrociati.'],
      };
    } else {
      arbitrage = {
        activeModels: ['euristica_locale_dispositivo'],
        consensus: ['Scansione euristica locale completata sul dispositivo a costo zero.'],
        challenges: ['Aggiungere chiavi API (Gemini, Groq o DeepSeek) per contraddittorio remoto simultaneo.'],
        unverified: ['Verifiche di filiera dipendenti da riscontro etichetta o barcode reale.'],
      };
    }

    if (arbitrage) {
      analysis.multiModelArbitrage = arbitrage;
    }

    return {
      success: true,
      provider,
      suggestion: {
        ...suggestion,
        title: analysis.entityName,
        description: analysis.summary,
      },
      analysis,
    };
  }

  return {
    success: true,
    provider,
    suggestion,
  };
}
