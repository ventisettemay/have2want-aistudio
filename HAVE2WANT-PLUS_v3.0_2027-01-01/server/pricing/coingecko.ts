/**
 * Client CoinGecko per il prezzo corrente di Pi Network.
 *
 * Politica (fail-closed):
 *  - cache fresca 60 secondi
 *  - fino a 10 minuti si serve il dato precedente marcato isStale:true
 *  - oltre, errore esplicito: il prezzo non viene mai inventato
 */

const COINGECKO_URL =
  'https://api.coingecko.com/api/v3/simple/price?ids=pi-network&vs_currencies=usd,eur';
const FRESH_MS = 60 * 1000;
const STALE_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 8000;

export type FetchLike = (input: string, init?: { signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}>;

export interface PiPriceQuote {
  usd: number;
  eur: number | null;
  fetchedAt: string;
  source: string;
  isStale: boolean;
}

export class PiPriceUnavailableError extends Error {
  readonly code = 'pi_price_unavailable';
  constructor(message: string) {
    super(message);
    this.name = 'PiPriceUnavailableError';
  }
}

interface CacheEntry {
  usd: number;
  eur: number | null;
  fetchedAt: number;
}

let cache: CacheEntry | null = null;
let inFlight: Promise<CacheEntry> | null = null;

function parsePayload(payload: unknown): CacheEntry {
  const node = (payload as Record<string, Record<string, unknown>>)?.['pi-network'];
  const usd = Number(node?.usd);
  const eurRaw = Number(node?.eur);
  if (!Number.isFinite(usd) || usd <= 0) {
    throw new PiPriceUnavailableError('CoinGecko non ha restituito un prezzo USD valido per pi-network');
  }
  return {
    usd,
    eur: Number.isFinite(eurRaw) && eurRaw > 0 ? eurRaw : null,
    fetchedAt: Date.now(),
  };
}

async function fetchPrice(fetchImpl: FetchLike): Promise<CacheEntry> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetchImpl(COINGECKO_URL, { signal: controller.signal });
    if (!res.ok) {
      throw new PiPriceUnavailableError(`CoinGecko HTTP ${res.status}`);
    }
    return parsePayload(await res.json());
  } finally {
    clearTimeout(timer);
  }
}

export async function getPiPrice(
  fetchImpl: FetchLike = globalThis.fetch as unknown as FetchLike
): Promise<PiPriceQuote> {
  const age = cache ? Date.now() - cache.fetchedAt : Number.POSITIVE_INFINITY;
  if (cache && age < FRESH_MS) {
    return {
      usd: cache.usd,
      eur: cache.eur,
      fetchedAt: new Date(cache.fetchedAt).toISOString(),
      source: 'coingecko:pi-network',
      isStale: false,
    };
  }
  if (!inFlight) {
    inFlight = fetchPrice(fetchImpl)
      .then((fresh) => {
        cache = fresh;
        return fresh;
      })
      .finally(() => {
        inFlight = null;
      });
  }
  try {
    const fresh = await inFlight;
    return {
      usd: fresh.usd,
      eur: fresh.eur,
      fetchedAt: new Date(fresh.fetchedAt).toISOString(),
      source: 'coingecko:pi-network',
      isStale: false,
    };
  } catch (err) {
    if (cache && Date.now() - cache.fetchedAt < STALE_MS) {
      return {
        usd: cache.usd,
        eur: cache.eur,
        fetchedAt: new Date(cache.fetchedAt).toISOString(),
        source: 'coingecko:pi-network',
        isStale: true,
      };
    }
    throw new PiPriceUnavailableError(
      `Prezzo Pi non disponibile: ${(err as Error)?.message || 'errore rete'}. Nessun prezzo sostitutivo inventato.`
    );
  }
}

export function resetPiPriceCacheForTests(): void {
  cache = null;
  inFlight = null;
}

export function setPiPriceCacheForTests(usd: number, eur: number | null, ageMs = 0): void {
  cache = { usd, eur, fetchedAt: Date.now() - ageMs };
}
