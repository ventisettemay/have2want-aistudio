/**
 * Motore prezzi internazionale HAVE2WANT PLUS.
 *
 * Formula unica, invariata:
 *   Pi = Math.ceil((B * I * 0.5 * fattoreDurata / P) * 100) / 100
 *
 * B = prezzo base globale in USD (10 USD per campagna settimanale di riferimento)
 * I = indice geografico adimensionale centrato su 1.00
 * 0.5 = coefficiente di lancio
 * P = prezzo corrente di Pi in USD (CoinGecko, lato server)
 *
 * Nessun importo nasce dal client: ogni prezzo viene calcolato qui e congelato
 * in un record PRICE_LOCKED firmato HMAC-SHA256.
 */
import catalogJson from '../data/iso3166-countries.json';

export const PRICE_LOCK_SCHEMA = 'have2want-price-lock-v1';
export const BASE_PRICE_USD = 10;
export const LAUNCH_COEFFICIENT = 0.5;
export const LOCK_TTL_MS = 15 * 60 * 1000;

export const DURATION_FACTORS = {
  1: 0.2,
  7: 1.0,
  14: 2.0,
  30: 3.6,
} as const;

export type PriceLockDurationDays = keyof typeof DURATION_FACTORS;

export const SUPPORTED_DURATIONS: PriceLockDurationDays[] = [1, 7, 14, 30];

export type CurrencyType = 'currency' | 'crypto' | 'metal';

export interface CatalogCurrency {
  code: string;
  type: CurrencyType;
  symbol: string;
  rateToEur: number | null;
  rateDate: string | null;
}

export interface CountryPricingEntry {
  alpha2: string;
  alpha3: string;
  numeric: string;
  nameIt: string;
  nameEn: string;
  currency: CatalogCurrency | null;
  B: number;
  I: number;
  I_source: string;
  isSovereign: boolean;
  currencyNote?: string | null;
}

interface CatalogFile {
  schema: string;
  generatedAt: string;
  source: Record<string, string>;
  formula: string;
  B: number;
  B_currency: string;
  countries: CountryPricingEntry[];
}

export const COUNTRY_CATALOG: CatalogFile = catalogJson as unknown as CatalogFile;

const BY_CODE = new Map<string, CountryPricingEntry>();
for (const entry of COUNTRY_CATALOG.countries) {
  BY_CODE.set(entry.alpha2, entry);
}

export function getCountryPricing(codeInput: unknown): CountryPricingEntry | null {
  if (typeof codeInput !== 'string') return null;
  const code = codeInput.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return null;
  return BY_CODE.get(code) || null;
}

export function listCountries(): CountryPricingEntry[] {
  return [...COUNTRY_CATALOG.countries].sort((a, b) => a.nameIt.localeCompare(b.nameIt, 'it'));
}

export function isValidDurationDays(value: unknown): value is PriceLockDurationDays {
  return value === 1 || value === 7 || value === 14 || value === 30;
}

export function parseDurationDays(value: unknown): PriceLockDurationDays | null {
  const num = typeof value === 'string' ? Number(value.trim()) : value;
  return isValidDurationDays(num) ? num : null;
}

/** Arrotondamento per eccesso al centesimo, immune al rumore di virgola mobile. */
export function ceilToCent(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.ceil(value * 100 - 1e-9) / 100;
}

export interface PiAmountInput {
  B: number;
  I: number;
  coefficient: number;
  durationFactor: number;
  piPriceUsd: number;
}

export function computePiAmount(input: PiAmountInput): number {
  const { B, I, coefficient, durationFactor, piPriceUsd } = input;
  const factors = [B, I, coefficient, durationFactor, piPriceUsd];
  if (!factors.every((n) => Number.isFinite(n) && n > 0)) {
    throw new Error('Parametri di calcolo non validi: B, I, coefficiente, fattore durata e prezzo Pi devono essere numeri positivi');
  }
  return ceilToCent((B * I * coefficient * durationFactor) / piPriceUsd);
}

export interface LocalEquivalent {
  currency: string;
  amount: number;
  rate: number;
  rateDate: string;
  source: string;
  isFallback: boolean;
  fallbackReason?: string;
}

export interface PriceLockRecord {
  schema: string;
  id: string;
  status: 'PRICE_LOCKED' | 'CONSUMED';
  countryCode: string;
  countryName: string;
  isSovereign: boolean;
  currencyCode: string | null;
  currencyType: CurrencyType | null;
  currencyFallback: boolean;
  durationDays: PriceLockDurationDays;
  durationFactor: number;
  B: number;
  B_currency: 'USD';
  I: number;
  I_source: string;
  launchCoefficient: number;
  piPriceUsd: number;
  piPriceEur: number | null;
  piPriceSource: string;
  piPriceFetchedAt: string;
  piPriceIsStale: boolean;
  amountPi: number;
  localEquivalent: LocalEquivalent | null;
  createdAt: string;
  expiresAt: string;
  signature: string;
  consumedAt?: string;
  consumedBy?: string;
}

const encoder = new TextEncoder();

function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomHex(bytes = 16): string {
  const buf = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(buf);
  return [...buf].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function newPriceLockId(): string {
  return `pl_${randomHex(16)}`;
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await globalThis.crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return toHex(signature);
}

/**
 * Serializzazione canonica: solo i campi che definiscono prezzo e validita'.
 * Ordine fisso, nessuna proprieta' opzionale, cosi' la firma resta verificabile
 * anche dopo un riavvio o su un'altra istanza.
 */
export function buildSignablePayload(record: PriceLockRecord): string {
  return JSON.stringify({
    schema: record.schema,
    id: record.id,
    countryCode: record.countryCode,
    currencyCode: record.currencyCode,
    durationDays: record.durationDays,
    durationFactor: record.durationFactor,
    B: record.B,
    I: record.I,
    launchCoefficient: record.launchCoefficient,
    piPriceUsd: record.piPriceUsd,
    amountPi: record.amountPi,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt,
  });
}

export async function signPriceLock(record: PriceLockRecord, secret: string): Promise<string> {
  if (!secret || secret.length < 16) {
    throw new Error('PRICE_LOCK_HMAC_SECRET assente o troppo corto: firma del blocco non disponibile');
  }
  return hmacSha256Hex(secret, buildSignablePayload(record));
}

export async function verifyPriceLockSignature(record: PriceLockRecord, secret: string): Promise<boolean> {
  if (!secret || !record?.signature) return false;
  const expected = await signPriceLock(record, secret);
  const provided = record.signature.toLowerCase();
  if (expected.length !== provided.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) {
    diff |= expected.charCodeAt(i) ^ provided.charCodeAt(i);
  }
  return diff === 0;
}

export function amountsMatch(expectedPi: number, receivedPi: number): boolean {
  if (!Number.isFinite(expectedPi) || !Number.isFinite(receivedPi)) return false;
  return Math.round(expectedPi * 100) === Math.round(receivedPi * 100);
}

export function isExpired(record: PriceLockRecord, nowMs = Date.now()): boolean {
  const expires = new Date(record.expiresAt).getTime();
  return !Number.isFinite(expires) || expires <= nowMs;
}
