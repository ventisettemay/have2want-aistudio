/**
 * Servizio PRICE_LOCKED.
 *
 * Il prezzo viene calcolato una sola volta, al momento della pubblicazione, con
 * il prezzo live di Pi. Il record firmato viene salvato lato server e il checkout
 * legge solo quello: nessun ricalcolo, nessuna fiducia nell'importo del client.
 */
import {
  BASE_PRICE_USD,
  LAUNCH_COEFFICIENT,
  LOCK_TTL_MS,
  PRICE_LOCK_SCHEMA,
  amountsMatch,
  computePiAmount,
  getCountryPricing,
  isExpired,
  newPriceLockId,
  parseDurationDays,
  signPriceLock,
  verifyPriceLockSignature,
  DURATION_FACTORS,
  type LocalEquivalent,
  type PriceLockDurationDays,
  type PriceLockRecord,
} from './core';
import { getPiPrice, PiPriceUnavailableError, type PiPriceQuote } from './coingecko';
import { getUsdToCurrency, type FxQuote } from './frankfurter';

export type PriceLockErrorCode =
  | 'invalid-country'
  | 'invalid-duration'
  | 'pi-price-unavailable'
  | 'lock-not-found'
  | 'lock-expired'
  | 'lock-already-consumed'
  | 'lock-signature-invalid'
  | 'amount-mismatch'
  | 'store-unavailable'
  | 'secret-not-configured';

export class PriceLockError extends Error {
  readonly code: PriceLockErrorCode;
  readonly status: number;
  readonly details?: Record<string, unknown>;

  constructor(code: PriceLockErrorCode, message: string, status = 400, details?: Record<string, unknown>) {
    super(message);
    this.name = 'PriceLockError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export interface PriceLockStore {
  save(record: PriceLockRecord): Promise<void>;
  get(id: string): Promise<PriceLockRecord | null>;
  /** Marcatura atomica del consumo: false se il blocco era gia' consumato. */
  consume(
    id: string,
    consumedBy: string,
    consumedAt: string
  ): Promise<{ ok: boolean; reason?: string; record?: PriceLockRecord }>;
}

export interface PriceLockDeps {
  store: PriceLockStore;
  secret: string;
  now?: () => number;
  getPiPrice?: () => Promise<PiPriceQuote>;
  getFx?: (currency: string) => Promise<FxQuote>;
}

function requireSecret(deps: PriceLockDeps): string {
  const secret = String(deps.secret || '').trim();
  if (secret.length < 16) {
    throw new PriceLockError(
      'secret-not-configured',
      'PRICE_LOCK_HMAC_SECRET non configurato (minimo 16 caratteri): blocco prezzo non disponibile',
      503
    );
  }
  return secret;
}

async function buildLocalEquivalent(
  amountPi: number,
  piPriceUsd: number,
  currencyCode: string | null,
  currencyType: string | null,
  getFx: (currency: string) => Promise<FxQuote>
): Promise<{ localEquivalent: LocalEquivalent | null; currencyFallback: boolean }> {
  if (!currencyCode || currencyType !== 'currency') {
    return { localEquivalent: null, currencyFallback: true };
  }
  const quote = await getFx(currencyCode);
  if (!quote.ok) {
    return { localEquivalent: null, currencyFallback: true };
  }
  const usdValue = amountPi * piPriceUsd;
  return {
    localEquivalent: {
      currency: quote.currency,
      amount: Math.round(usdValue * quote.rate * 100) / 100,
      rate: quote.rate,
      rateDate: quote.rateDate,
      source: quote.source,
      isFallback: Boolean(quote.isStale),
    },
    currencyFallback: false,
  };
}

export interface CreatePriceLockInput {
  countryCode: unknown;
  durationDays: unknown;
}

export async function createPriceLock(
  input: CreatePriceLockInput,
  deps: PriceLockDeps
): Promise<PriceLockRecord> {
  const secret = requireSecret(deps);
  const now = deps.now ? deps.now() : Date.now();
  const country = getCountryPricing(input.countryCode);
  if (!country) {
    throw new PriceLockError(
      'invalid-country',
      'Paese non valido: usare un codice ISO 3166-1 alpha-2 tra i 249 supportati',
      400
    );
  }
  const durationDays: PriceLockDurationDays | null = parseDurationDays(input.durationDays);
  if (!durationDays) {
    throw new PriceLockError(
      'invalid-duration',
      'Durata non valida: ammessi 1, 7, 14 o 30 giorni',
      400
    );
  }

  let piPrice: PiPriceQuote;
  try {
    piPrice = await (deps.getPiPrice ? deps.getPiPrice() : getPiPrice());
  } catch (err) {
    const message = err instanceof PiPriceUnavailableError ? err.message : (err as Error)?.message || 'errore prezzo Pi';
    throw new PriceLockError('pi-price-unavailable', message, 503);
  }

  const durationFactor = DURATION_FACTORS[durationDays];
  const amountPi = computePiAmount({
    B: country.B || BASE_PRICE_USD,
    I: country.I,
    coefficient: LAUNCH_COEFFICIENT,
    durationFactor,
    piPriceUsd: piPrice.usd,
  });

  const getFx = deps.getFx ? deps.getFx : (currency: string) => getUsdToCurrency(currency);
  const { localEquivalent, currencyFallback } = await buildLocalEquivalent(
    amountPi,
    piPrice.usd,
    country.currency?.code ?? null,
    country.currency?.type ?? null,
    getFx
  );

  const record: PriceLockRecord = {
    schema: PRICE_LOCK_SCHEMA,
    id: newPriceLockId(),
    status: 'PRICE_LOCKED',
    countryCode: country.alpha2,
    countryName: country.nameIt,
    isSovereign: country.isSovereign,
    currencyCode: country.currency?.code ?? null,
    currencyType: (country.currency?.type as PriceLockRecord['currencyType']) ?? null,
    currencyFallback,
    durationDays,
    durationFactor,
    B: country.B || BASE_PRICE_USD,
    B_currency: 'USD',
    I: country.I,
    I_source: country.I_source,
    launchCoefficient: LAUNCH_COEFFICIENT,
    piPriceUsd: piPrice.usd,
    piPriceEur: piPrice.eur,
    piPriceSource: piPrice.source,
    piPriceFetchedAt: piPrice.fetchedAt,
    piPriceIsStale: piPrice.isStale,
    amountPi,
    localEquivalent,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + LOCK_TTL_MS).toISOString(),
    signature: '',
  };
  record.signature = await signPriceLock(record, secret);
  await deps.store.save(record);
  return record;
}

export interface PricingQuoteResult {
  countryCode: string;
  countryName: string;
  currencyCode: string | null;
  currencyType: string | null;
  currencyFallback: boolean;
  durationDays: PriceLockDurationDays;
  durationFactor: number;
  B: number;
  B_currency: 'USD';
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
  localEquivalent: LocalEquivalent | null;
  fullLocalEquivalent: LocalEquivalent | null;
}

export async function computePricingQuote(
  input: CreatePriceLockInput,
  deps: {
    getPiPrice?: () => Promise<PiPriceQuote>;
    getFx?: (currency: string) => Promise<FxQuote>;
  } = {}
): Promise<PricingQuoteResult> {
  const country = getCountryPricing(input.countryCode);
  if (!country) {
    throw new PriceLockError(
      'invalid-country',
      'Paese non valido: usare un codice ISO 3166-1 alpha-2 tra i 249 supportati',
      400
    );
  }
  const durationDays: PriceLockDurationDays | null = parseDurationDays(input.durationDays ?? 7);
  if (!durationDays) {
    throw new PriceLockError(
      'invalid-duration',
      'Durata non valida: ammessi 1, 7, 14 o 30 giorni',
      400
    );
  }

  let piPrice: PiPriceQuote;
  try {
    piPrice = await (deps.getPiPrice ? deps.getPiPrice() : getPiPrice());
  } catch (err) {
    const message = err instanceof PiPriceUnavailableError ? err.message : (err as Error)?.message || 'errore prezzo Pi';
    throw new PriceLockError('pi-price-unavailable', message, 503);
  }

  const durationFactor = DURATION_FACTORS[durationDays];
  const baseB = country.B || BASE_PRICE_USD;
  const fullAmountPi = computePiAmount({
    B: baseB,
    I: country.I,
    coefficient: 1,
    durationFactor,
    piPriceUsd: piPrice.usd,
  });
  const discountedAmountPi = computePiAmount({
    B: baseB,
    I: country.I,
    coefficient: LAUNCH_COEFFICIENT,
    durationFactor,
    piPriceUsd: piPrice.usd,
  });

  const getFx = deps.getFx ? deps.getFx : (currency: string) => getUsdToCurrency(currency);
  const [{ localEquivalent, currencyFallback }, { localEquivalent: fullLocalEquivalent }] = await Promise.all([
    buildLocalEquivalent(
      discountedAmountPi,
      piPrice.usd,
      country.currency?.code ?? null,
      country.currency?.type ?? null,
      getFx
    ),
    buildLocalEquivalent(
      fullAmountPi,
      piPrice.usd,
      country.currency?.code ?? null,
      country.currency?.type ?? null,
      getFx
    ),
  ]);

  const discountPercent = Math.max(0, Math.round((1 - LAUNCH_COEFFICIENT) * 100));

  return {
    countryCode: country.alpha2,
    countryName: country.nameIt,
    currencyCode: country.currency?.code ?? null,
    currencyType: country.currency?.type ?? null,
    currencyFallback,
    durationDays,
    durationFactor,
    B: baseB,
    B_currency: 'USD',
    I: country.I,
    I_source: country.I_source,
    launchCoefficient: LAUNCH_COEFFICIENT,
    discountPercent,
    piPriceUsd: piPrice.usd,
    piPriceEur: piPrice.eur,
    piPriceSource: piPrice.source,
    piPriceFetchedAt: piPrice.fetchedAt,
    piPriceIsStale: piPrice.isStale,
    fullAmountPi,
    discountedAmountPi,
    amountPi: discountedAmountPi,
    localEquivalent,
    fullLocalEquivalent,
  };
}

export async function getPriceLock(id: string, deps: PriceLockDeps): Promise<PriceLockRecord> {
  const clean = String(id || '').trim();
  if (!/^pl_[a-f0-9]{32}$/.test(clean)) {
    throw new PriceLockError('lock-not-found', 'Identificativo blocco prezzo non valido', 400);
  }
  const record = await deps.store.get(clean);
  if (!record) {
    throw new PriceLockError('lock-not-found', 'Blocco prezzo inesistente', 404);
  }
  return record;
}

export interface ConsumeResult {
  record: PriceLockRecord;
  amountPi: number;
  countryCode: string;
  durationDays: PriceLockDurationDays;
}

/**
 * Verifica e consuma il blocco. Ordine dei controlli:
 * firma -> scadenza -> importo ricevuto -> consumo atomico.
 */
export async function consumePriceLock(
  id: string,
  receivedAmountPi: unknown,
  consumedBy: string,
  deps: PriceLockDeps
): Promise<ConsumeResult> {
  const secret = requireSecret(deps);
  const record = await getPriceLock(id, deps);

  if (!(await verifyPriceLockSignature(record, secret))) {
    throw new PriceLockError('lock-signature-invalid', 'Firma del blocco prezzo non valida: blocco rifiutato', 409);
  }
  if (isExpired(record, deps.now ? deps.now() : Date.now())) {
    throw new PriceLockError('lock-expired', 'Blocco prezzo scaduto: richiedere un nuovo prezzo', 409, {
      expiresAt: record.expiresAt,
    });
  }
  const received = Number(receivedAmountPi);
  if (!amountsMatch(record.amountPi, received)) {
    throw new PriceLockError(
      'amount-mismatch',
      'Importo del pagamento diverso dal prezzo bloccato: pagamento rifiutato',
      409,
      { expectedPi: record.amountPi, receivedPi: Number.isFinite(received) ? received : null }
    );
  }
  const consumedAt = new Date(deps.now ? deps.now() : Date.now()).toISOString();
  const claim = await deps.store.consume(record.id, consumedBy, consumedAt);
  if (!claim.ok) {
    throw new PriceLockError(
      claim.reason === 'not-found' ? 'lock-not-found' : 'lock-already-consumed',
      claim.reason === 'not-found'
        ? 'Blocco prezzo inesistente'
        : 'Blocco prezzo gia\' utilizzato: il prezzo bloccato vale per un solo pagamento',
      claim.reason === 'not-found' ? 404 : 409
    );
  }
  return {
    record: claim.record || { ...record, status: 'CONSUMED', consumedAt, consumedBy },
    amountPi: record.amountPi,
    countryCode: record.countryCode,
    durationDays: record.durationDays,
  };
}

/** Store in memoria: usato dai test e come base per gli store persistenti. */
export class InMemoryPriceLockStore implements PriceLockStore {
  private readonly locks = new Map<string, PriceLockRecord>();

  constructor(seed?: PriceLockRecord[]) {
    for (const record of seed || []) this.locks.set(record.id, record);
  }

  async save(record: PriceLockRecord): Promise<void> {
    this.locks.set(record.id, { ...record });
  }

  async get(id: string): Promise<PriceLockRecord | null> {
    const found = this.locks.get(id);
    return found ? { ...found } : null;
  }

  async consume(
    id: string,
    consumedBy: string,
    consumedAt: string
  ): Promise<{ ok: boolean; reason?: string; record?: PriceLockRecord }> {
    const found = this.locks.get(id);
    if (!found) return { ok: false, reason: 'not-found' };
    if (found.status === 'CONSUMED') return { ok: false, reason: 'already-consumed' };
    const updated: PriceLockRecord = { ...found, status: 'CONSUMED', consumedAt, consumedBy };
    this.locks.set(id, updated);
    return { ok: true, record: { ...updated } };
  }

  snapshot(): PriceLockRecord[] {
    return [...this.locks.values()].map((r) => ({ ...r }));
  }
}
