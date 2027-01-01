/**
 * Catalogo valute Frankfurter v2 con separazione per tipo.
 *
 * - type "currency": valuta fiat, usata solo per l'equivalente locale indicativo
 * - type "crypto": mezzi di pagamento fuori Pi, tenuti separati
 * - type "metal": metalli preziosi (XAG, XAU, XPD, XPT), categoria separata
 *
 * TON / TONCOIN sono esclusi per contratto di prodotto.
 */

const CURRENCIES_URL = 'https://api.frankfurter.dev/v2/currencies';
const FRESH_MS = 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 8000;

export const TON_DENYLIST = ['TON', 'TONCOIN', 'TONCOIN_MAINNET'];

export type CurrencyKind = 'currency' | 'crypto' | 'metal';

export interface CurrencyCatalogEntry {
  code: string;
  name: string;
  symbol: string;
  type: CurrencyKind;
}

export interface CurrencyCatalog {
  source: string;
  fetchedAt: string;
  counts: Record<CurrencyKind, number>;
  excluded: string[];
  currencies: {
    currency: CurrencyCatalogEntry[];
    crypto: CurrencyCatalogEntry[];
    metal: CurrencyCatalogEntry[];
  };
}

export type FetchLike = (input: string, init?: { signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}>;

let cache: { fetchedAt: number; catalog: CurrencyCatalog } | null = null;
let inFlight: Promise<CurrencyCatalog> | null = null;

function isDenied(code: string): boolean {
  const upper = code.trim().toUpperCase();
  return TON_DENYLIST.includes(upper);
}

function buildCatalog(payload: unknown): CurrencyCatalog {
  if (!Array.isArray(payload)) {
    throw new Error('Risposta Frankfurter /currencies non valida: atteso un array');
  }
  const buckets: Record<CurrencyKind, CurrencyCatalogEntry[]> = { currency: [], crypto: [], metal: [] };
  const excluded: string[] = [];
  for (const item of payload) {
    const code = typeof item?.iso_code === 'string' ? item.iso_code.trim().toUpperCase() : '';
    if (!code) continue;
    if (isDenied(code)) {
      excluded.push(code);
      continue;
    }
    const type = item?.type as CurrencyKind;
    if (type !== 'currency' && type !== 'crypto' && type !== 'metal') continue;
    buckets[type].push({
      code,
      name: typeof item?.name === 'string' ? item.name : code,
      symbol: typeof item?.symbol === 'string' ? item.symbol : code,
      type,
    });
  }
  for (const key of Object.keys(buckets) as CurrencyKind[]) {
    buckets[key].sort((a, b) => a.code.localeCompare(b.code));
  }
  return {
    source: 'frankfurter-v2',
    fetchedAt: new Date().toISOString(),
    counts: {
      currency: buckets.currency.length,
      crypto: buckets.crypto.length,
      metal: buckets.metal.length,
    },
    excluded,
    currencies: buckets,
  };
}

export async function getCurrencyCatalog(
  fetchImpl: FetchLike = globalThis.fetch as unknown as FetchLike
): Promise<CurrencyCatalog> {
  if (cache && Date.now() - cache.fetchedAt < FRESH_MS) return cache.catalog;
  if (!inFlight) {
    inFlight = (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      try {
        const res = await fetchImpl(CURRENCIES_URL, { signal: controller.signal });
        if (!res.ok) throw new Error(`Frankfurter HTTP ${res.status}`);
        return buildCatalog(await res.json());
      } finally {
        clearTimeout(timer);
      }
    })()
      .then((catalog) => {
        cache = { fetchedAt: Date.now(), catalog };
        return catalog;
      })
      .finally(() => {
        inFlight = null;
      });
  }
  try {
    return await inFlight;
  } catch (err) {
    if (cache && Date.now() - cache.fetchedAt < FRESH_MS * 2) return cache.catalog;
    throw err;
  }
}

export function setCurrencyCatalogCacheForTests(catalog: CurrencyCatalog): void {
  cache = { fetchedAt: Date.now(), catalog };
  inFlight = null;
}

export function resetCurrencyCatalogCacheForTests(): void {
  cache = null;
  inFlight = null;
}
