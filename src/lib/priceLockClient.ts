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
  let res: Response;
  try {
    res = await fetch('/api/pricing/countries', { signal });
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
    throw new PriceLockApiError(err?.message || 'Errore di rete prezzi', 'pricing-network-error', 503);
  }
  if (!res.ok) throw await parseError(res);
  const payload = (await res.json()) as { success: boolean } & PriceLockCatalogResponse;
  return payload;
}

export async function requestPriceLock(
  countryCode: string,
  durationDays: number,
  signal?: AbortSignal
): Promise<PriceLock> {
  let res: Response;
  try {
    res = await fetch('/api/pricing/lock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ countryCode, durationDays }),
      signal,
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
    throw new PriceLockApiError(err?.message || 'Errore di rete blocco prezzo', 'pricing-network-error', 503);
  }
  if (!res.ok) throw await parseError(res);
  const payload = (await res.json()) as { lock: PriceLock };
  return payload.lock;
}

export async function fetchPriceLock(id: string, signal?: AbortSignal): Promise<PriceLock> {
  let res: Response;
  try {
    res = await fetch(`/api/pricing/lock/${encodeURIComponent(id)}`, { signal });
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
    throw new PriceLockApiError(err?.message || 'Errore di rete lettura blocco prezzo', 'pricing-network-error', 503);
  }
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

  let res: Response;
  try {
    res = await fetch(
      `/api/pricing/quote?countryCode=${encodeURIComponent(normalizedCountry)}&durationDays=${normalizedDays}`,
      { signal }
    );
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
    throw new PriceLockApiError(err?.message || 'Errore di rete preventivo prezzi', 'pricing-network-error', 503);
  }
  if (!res.ok) throw await parseError(res);
  const payload = (await res.json()) as PricingQuote;
  QUOTE_CACHE.set(cacheKey, { quote: payload, cachedAt: Date.now() });
  return payload;
}

const ISO2_RE = /^[A-Z]{2}$/;
const NON_COUNTRY_REGION_CODES = new Set(['XX', 'ZZ', 'EU', 'UN']);

const TIMEZONE_TO_ISO2: Record<string, string> = {
  'Europe/Rome': 'IT', 'Europe/Vatican': 'VA', 'Europe/San_Marino': 'SM',
  'Europe/Paris': 'FR', 'Europe/Berlin': 'DE', 'Europe/Madrid': 'ES',
  'Europe/London': 'GB', 'Europe/Dublin': 'IE', 'Europe/Lisbon': 'PT',
  'Europe/Amsterdam': 'NL', 'Europe/Brussels': 'BE', 'Europe/Luxembourg': 'LU',
  'Europe/Zurich': 'CH', 'Europe/Vienna': 'AT', 'Europe/Warsaw': 'PL',
  'Europe/Prague': 'CZ', 'Europe/Budapest': 'HU', 'Europe/Bucharest': 'RO',
  'Europe/Sofia': 'BG', 'Europe/Athens': 'GR', 'Europe/Stockholm': 'SE',
  'Europe/Oslo': 'NO', 'Europe/Copenhagen': 'DK', 'Europe/Helsinki': 'FI',
  'Europe/Zagreb': 'HR', 'Europe/Ljubljana': 'SI', 'Europe/Bratislava': 'SK',
  'Europe/Belgrade': 'RS', 'Europe/Sarajevo': 'BA', 'Europe/Podgorica': 'ME',
  'Europe/Skopje': 'MK', 'Europe/Tirane': 'AL', 'Europe/Vilnius': 'LT',
  'Europe/Riga': 'LV', 'Europe/Tallinn': 'EE', 'Europe/Malta': 'MT',
  'Europe/Kyiv': 'UA', 'Europe/Kiev': 'UA', 'Europe/Minsk': 'BY',
  'Europe/Chisinau': 'MD', 'Europe/Moscow': 'RU', 'Europe/Istanbul': 'TR',
  'Atlantic/Reykjavik': 'IS', 'Asia/Nicosia': 'CY',
  'America/New_York': 'US', 'America/Chicago': 'US', 'America/Denver': 'US',
  'America/Los_Angeles': 'US', 'America/Phoenix': 'US', 'America/Anchorage': 'US',
  'Pacific/Honolulu': 'US', 'America/Detroit': 'US', 'America/Indiana/Indianapolis': 'US',
  'America/Toronto': 'CA', 'America/Vancouver': 'CA', 'America/Montreal': 'CA',
  'America/Edmonton': 'CA', 'America/Winnipeg': 'CA', 'America/Halifax': 'CA',
  'America/Mexico_City': 'MX', 'America/Cancun': 'MX', 'America/Tijuana': 'MX',
  'America/Monterrey': 'MX', 'America/Sao_Paulo': 'BR', 'America/Rio_Branco': 'BR',
  'America/Manaus': 'BR', 'America/Fortaleza': 'BR', 'America/Recife': 'BR',
  'America/Argentina/Buenos_Aires': 'AR', 'America/Bogota': 'CO',
  'America/Santiago': 'CL', 'America/Lima': 'PE', 'America/Caracas': 'VE',
  'America/Guayaquil': 'EC', 'America/La_Paz': 'BO', 'America/Asuncion': 'PY',
  'America/Montevideo': 'UY', 'America/Panama': 'PA', 'America/Costa_Rica': 'CR',
  'America/Guatemala': 'GT', 'America/Havana': 'CU', 'America/Santo_Domingo': 'DO',
  'America/Puerto_Rico': 'PR', 'America/Jamaica': 'JM',
  'Asia/Tokyo': 'JP', 'Asia/Seoul': 'KR', 'Asia/Shanghai': 'CN',
  'Asia/Hong_Kong': 'HK', 'Asia/Taipei': 'TW', 'Asia/Singapore': 'SG',
  'Asia/Kuala_Lumpur': 'MY', 'Asia/Bangkok': 'TH', 'Asia/Ho_Chi_Minh': 'VN',
  'Asia/Saigon': 'VN', 'Asia/Jakarta': 'ID', 'Asia/Makassar': 'ID',
  'Asia/Manila': 'PH', 'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN',
  'Asia/Karachi': 'PK', 'Asia/Dhaka': 'BD', 'Asia/Colombo': 'LK',
  'Asia/Kathmandu': 'NP', 'Asia/Almaty': 'KZ', 'Asia/Tashkent': 'UZ',
  'Asia/Dubai': 'AE', 'Asia/Riyadh': 'SA', 'Asia/Qatar': 'QA',
  'Asia/Kuwait': 'KW', 'Asia/Bahrain': 'BH', 'Asia/Muscat': 'OM',
  'Asia/Amman': 'JO', 'Asia/Beirut': 'LB', 'Asia/Jerusalem': 'IL',
  'Asia/Tel_Aviv': 'IL', 'Asia/Baghdad': 'IQ', 'Asia/Tehran': 'IR',
  'Asia/Baku': 'AZ', 'Asia/Tbilisi': 'GE', 'Asia/Yerevan': 'AM',
  'Africa/Cairo': 'EG', 'Africa/Casablanca': 'MA', 'Africa/Algiers': 'DZ',
  'Africa/Tunis': 'TN', 'Africa/Tripoli': 'LY', 'Africa/Lagos': 'NG',
  'Africa/Accra': 'GH', 'Africa/Dakar': 'SN', 'Africa/Abidjan': 'CI',
  'Africa/Nairobi': 'KE', 'Africa/Addis_Ababa': 'ET', 'Africa/Dar_es_Salaam': 'TZ',
  'Africa/Kampala': 'UG', 'Africa/Johannesburg': 'ZA', 'Africa/Harare': 'ZW',
  'Africa/Lusaka': 'ZM', 'Africa/Luanda': 'AO', 'Africa/Kinshasa': 'CD',
  'Africa/Maputo': 'MZ', 'Africa/Khartoum': 'SD',
  'Australia/Sydney': 'AU', 'Australia/Melbourne': 'AU', 'Australia/Brisbane': 'AU',
  'Australia/Perth': 'AU', 'Australia/Adelaide': 'AU', 'Pacific/Auckland': 'NZ',
  'Pacific/Fiji': 'FJ',
};

function normalizeIso2(raw?: string | null): string | null {
  const candidate = String(raw || '').trim().toUpperCase();
  if (ISO2_RE.test(candidate) && !NON_COUNTRY_REGION_CODES.has(candidate)) {
    return candidate;
  }
  return null;
}

export function detectBrowserCountryCode(): string | null {
  if (typeof navigator !== 'undefined') {
    const langs = [
      ...(Array.isArray(navigator.languages) ? navigator.languages : []),
      navigator.language,
    ].filter(Boolean) as string[];
    for (const raw of langs) {
      const parts = String(raw).split(/[-_]/);
      for (let i = 1; i < parts.length; i += 1) {
        const iso = normalizeIso2(parts[i]);
        if (iso) return iso;
      }
    }
  }
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && TIMEZONE_TO_ISO2[tz]) return TIMEZONE_TO_ISO2[tz];
  } catch {
    // ignore
  }
  return null;
}

export function resolvePricingCountryCode(selectedCountryCode?: string | null): string | null {
  return normalizeIso2(selectedCountryCode) ?? detectBrowserCountryCode();
}

