/**
 * Client Frankfurter API v2 (dati BCE).
 *
 * Usato SOLO per mostrare l'equivalente indicativo nella valuta locale del
 * commerciante. Non entra mai nel calcolo dei Pi da pagare.
 *
 * Ogni quotazione porta la propria data: Frankfurter restituisce giorni diversi
 * per valute diverse, quindi la data va salvata per singola valuta.
 */

const FRANKFURTER_BASE = 'https://api.frankfurter.dev/v2';
const FRESH_MS = 6 * 60 * 60 * 1000;
const STALE_MS = 48 * 60 * 60 * 1000;
const TIMEOUT_MS = 8000;

export type FetchLike = (input: string, init?: { signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}>;

interface FxCacheEntry {
  fetchedAt: number;
  quotes: Map<string, { rate: number; date: string }>;
}

let cache: FxCacheEntry | null = null;
let inFlight: Promise<FxCacheEntry> | null = null;

export interface FxQuoteOk {
  ok: true;
  currency: string;
  rate: number;
  rateDate: string;
  source: string;
  isStale: boolean;
}

export interface FxQuoteKo {
  ok: false;
  currency: string;
  reason: string;
}

export type FxQuote = FxQuoteOk | FxQuoteKo;

function parseRatesPayload(payload: unknown): FxCacheEntry {
  if (!Array.isArray(payload)) {
    throw new Error('Risposta Frankfurter non valida: atteso un array di quotazioni');
  }
  const quotes = new Map<string, { rate: number; date: string }>();
  for (const item of payload) {
    const quote = typeof item?.quote === 'string' ? item.quote.trim().toUpperCase() : '';
    const rate = Number(item?.rate);
    const date = typeof item?.date === 'string' ? item.date : '';
    if (!quote || !date || !Number.isFinite(rate) || rate <= 0) continue;
    quotes.set(quote, { rate, date });
  }
  if (quotes.size === 0) {
    throw new Error('Risposta Frankfurter senza quotazioni valide');
  }
  return { fetchedAt: Date.now(), quotes };
}

async function fetchRates(fetchImpl: FetchLike): Promise<FxCacheEntry> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetchImpl(`${FRANKFURTER_BASE}/rates?base=USD`, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Frankfurter HTTP ${res.status}`);
    }
    const payload = await res.json();
    return parseRatesPayload(payload);
  } finally {
    clearTimeout(timer);
  }
}

async function loadCache(fetchImpl: FetchLike): Promise<FxCacheEntry> {
  const age = cache ? Date.now() - cache.fetchedAt : Number.POSITIVE_INFINITY;
  if (cache && age < FRESH_MS) return cache;
  if (!inFlight) {
    inFlight = fetchRates(fetchImpl)
      .then((fresh) => {
        cache = fresh;
        return fresh;
      })
      .finally(() => {
        inFlight = null;
      });
  }
  try {
    return await inFlight;
  } catch (err) {
    if (cache && Date.now() - cache.fetchedAt < STALE_MS) {
      return cache;
    }
    throw err;
  }
}

/**
 * Cambio USD -> valuta locale.
 * - valuta non coperta: ok:false con motivo esplicito (il chiamante mostra solo USD)
 * - rete assente ma cache entro 48h: quota con isStale:true
 * - altrimenti ok:false: mai un numero inventato
 */
export async function getUsdToCurrency(
  currencyInput: unknown,
  fetchImpl: FetchLike = globalThis.fetch as unknown as FetchLike
): Promise<FxQuote> {
  const currency = typeof currencyInput === 'string' ? currencyInput.trim().toUpperCase() : '';
  if (!/^[A-Z]{3}$/.test(currency)) {
    return { ok: false, currency, reason: 'invalid-currency-code' };
  }
  if (currency === 'USD') {
    return {
      ok: true,
      currency,
      rate: 1,
      rateDate: new Date().toISOString().slice(0, 10),
      source: 'identity:USD',
      isStale: false,
    };
  }
  let entry: FxCacheEntry;
  try {
    entry = await loadCache(fetchImpl);
  } catch (err) {
    return { ok: false, currency, reason: `frankfurter-unavailable:${(err as Error)?.message || 'errore rete'}` };
  }
  const quote = entry.quotes.get(currency);
  if (!quote) {
    return { ok: false, currency, reason: 'currency-not-covered-by-frankfurter-v2' };
  }
  return {
    ok: true,
    currency,
    rate: quote.rate,
    rateDate: quote.date,
    source: 'frankfurter-v2:BCE',
    isStale: Date.now() - entry.fetchedAt > FRESH_MS,
  };
}

export function getFxCacheAgeMs(): number | null {
  return cache ? Date.now() - cache.fetchedAt : null;
}

export function setFxCacheForTests(
  quotes: Record<string, { rate: number; date: string }>,
  ageMs = 0
): void {
  cache = {
    fetchedAt: Date.now() - ageMs,
    quotes: new Map(Object.entries(quotes)),
  };
  inFlight = null;
}

export function resetFxCacheForTests(): void {
  cache = null;
  inFlight = null;
}
