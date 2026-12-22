/**
 * Client dei prezzi internazionali.
 *
 * Regola: il browser non calcola nulla. Chiede il blocco al server e mostra
 * esattamente i valori che il server ha firmato.
 */

export interface PriceLockCurrencyOption {
  code: string;
  type: 'currency' | 'crypto' | 'metal';
  symbol: string;
}

export interface PriceLockCountryOption {
  alpha2: string;
  alpha3: string;
  nameIt: string;
  nameEn: string;
  isSovereign: boolean;
  currency: PriceLockCurrencyOption | null;
  I: number;
  I_source: string;
}

export interface PriceLockDurationOption {
  days: number;
  factor: number;
}

export interface PriceLockCatalogResponse {
  count: number;
  B: number;
  B_currency: string;
  launchCoefficient: number;
  formula: string;
  durations: PriceLockDurationOption[];
  countries: PriceLockCountryOption[];
}

export interface PriceLockLocalEquivalent {
  currency: string;
  amount: number;
  rate: number;
  rateDate: string;
  source: string;
  isFallback: boolean;
}

export interface PriceLock {
  id: string;
  status: 'PRICE_LOCKED' | 'CONSUMED';
  countryCode: string;
  countryName: string;
  currencyCode: string | null;
  currencyType: string | null;
  currencyFallback: boolean;
  durationDays: number;
  durationFactor: number;
  B: number;
  I: number;
  I_source: string;
  launchCoefficient: number;
  piPriceUsd: number;
  piPriceEur: number | null;
  piPriceSource: string;
  piPriceFetchedAt: string;
  piPriceIsStale: boolean;
  amountPi: number;
  localEquivalent: PriceLockLocalEquivalent | null;
  createdAt: string;
  expiresAt: string;
  signature: string;
}

export class PriceLockApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details: Record<string, unknown> | null;

  constructor(message: string, code: string, status: number, details: Record<string, unknown> | null = null) {
    super(message);
    this.name = 'PriceLockApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

async function parseError(res: Response): Promise<PriceLockApiError> {
  let payload: any = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }
  return new PriceLockApiError(
    payload?.error || `Errore prezzi (HTTP ${res.status})`,
    payload?.code || 'pricing-error',
    res.status,
    payload?.details ?? null
  );
}

export async function fetchPricingCatalog(signal?: AbortSignal): Promise<PriceLockCatalogResponse> {
  const res = await fetch('/api/pricing/countries', { signal });
  if (!res.ok) throw await parseError(res);
  const payload = (await res.json()) as { success: boolean } & PriceLockCatalogResponse;
  return payload;
}

export async function requestPriceLock(
  countryCode: string,
  durationDays: number,
  signal?: AbortSignal
): Promise<PriceLock> {
  const res = await fetch('/api/pricing/lock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ countryCode, durationDays }),
    signal,
  });
  if (!res.ok) throw await parseError(res);
  const payload = (await res.json()) as { lock: PriceLock };
  return payload.lock;
}

export async function fetchPriceLock(id: string, signal?: AbortSignal): Promise<PriceLock> {
  const res = await fetch(`/api/pricing/lock/${encodeURIComponent(id)}`, { signal });
  if (!res.ok) throw await parseError(res);
  const payload = (await res.json()) as { lock: PriceLock };
  return payload.lock;
}

export interface PricingQuote {
  success: boolean;
  sandbox?: boolean;
  countryCode: string;
  countryName: string;
  currencyCode: string | null;
  currencyType: string | null;
  currencyFallback: boolean;
  durationDays: number;
  durationFactor: number;
  B: number;
  B_currency: string;
  I: number;
  I_source: string;
  launchCoefficient: number;
  discountPercent: number;
  piPriceUsd: number;
  piPriceEur: number | null;
  piPriceSource: string;
  piPriceFetchedAt: string;
  piPriceIsStale: boolean;
  fullAmountPi: number;
  discountedAmountPi: number;
  amountPi: number;
  localEquivalent: PriceLockLocalEquivalent | null;
  fullLocalEquivalent: PriceLockLocalEquivalent | null;
}

const QUOTE_CACHE = new Map<string, { quote: PricingQuote; cachedAt: number }>();
const QUOTE_CACHE_TTL_MS = 60_000;

export async function fetchPricingQuote(
  countryCode: string = 'US',
  durationDays: number = 7,
  signal?: AbortSignal
): Promise<PricingQuote> {
  const normalized = (countryCode || '').trim().toUpperCase();
  const normalizedCountry = /^[A-Z]{2}$/.test(normalized) ? normalized : 'US';
  const normalizedDays = [1, 7, 14, 30].includes(Number(durationDays)) ? Number(durationDays) : 7;
  const cacheKey = `${normalizedCountry}:${normalizedDays}`;
  const cached = QUOTE_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < QUOTE_CACHE_TTL_MS) {
    return cached.quote;
  }

  const res = await fetch(
    `/api/pricing/quote?countryCode=${encodeURIComponent(normalizedCountry)}&durationDays=${normalizedDays}`,
    { signal }
  );
  if (!res.ok) throw await parseError(res);
  const payload = (await res.json()) as PricingQuote;
  QUOTE_CACHE.set(cacheKey, { quote: payload, cachedAt: Date.now() });
  return payload;
}
