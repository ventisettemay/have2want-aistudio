/**
 * Pi Blockchain Monitor (Fase 4 — sola lettura Horizon, verifica pagamenti in entrata).
 *
 * VINCOLI OBBLIGATORI:
 *  - Esclusivamente richieste HTTP GET verso Horizon (redirect: 'error', timeout 8s).
 *  - Zero chiavi private, zero seed, zero firme transazioni, zero operazioni A2U.
 *  - Rete predefinita: 'testnet' (Mainnet solo se PI_EXT_WALLET_NETWORK="mainnet" esplicito).
 *  - Nessuno scheduler automatico in background: solo esecuzione su richiesta admin.
 *  - Nessuna conferma da manualTxId, screenshot o importi dichiarati dal client.
 *  - Nessuna mutazione dello stato ordine (transizioni 10 stati riservate alla Fase 5).
 *  - Fail-closed (503) se Firestore Service Account non è configurato quando si persiste.
 */

import {
  getExternalWalletSummary,
  resolveExternalWalletNetwork,
  STROOPS_PER_PI,
  validateExternalWalletPublicKey,
  type ExternalWalletEnv,
  type ExternalWalletNetwork,
} from './externalWalletManager';
import {
  buildAppendOnlyOrderEvent,
  createMarketplaceDocumentIfAbsent,
  isMarketplaceFirestoreConfigured,
  queryMarketplaceDocumentsByField,
  type MarketplaceDbEnv,
} from './firestoreSchema';
import {
  MARKETPLACE_COLLECTIONS,
  type ExternalOrderRecord,
  type PiTransactionRecord,
  type PiTxVerificationStatus,
} from './types';

export const PI_EXT_MEMO_REGEX = /^H2W-[A-F0-9]{20}$/;
export const TX_HASH_REGEX = /^[a-fA-F0-9]{64}$/;
export const PAGING_CURSOR_REGEX = /^[0-9]{1,30}$/;
export const DEFAULT_MIN_CONFIRMATIONS = 1;
export const MAX_MIN_CONFIRMATIONS = 100;
export const DEFAULT_SCAN_LIMIT = 20;
export const MAX_SCAN_LIMIT = 50;
const HORIZON_TIMEOUT_MS = 8000;
const UNMATCHED_ORDER_SENTINEL = 'UNMATCHED';

export interface PiMonitorEnv extends ExternalWalletEnv, MarketplaceDbEnv {
  PI_EXT_MIN_CONFIRMATIONS?: string;
}

export interface HorizonFetchResponse {
  ok: boolean;
  status: number;
  json: () => Promise<any>;
}

export type HorizonGetFetchLike = (
  url: string,
  init?: { method?: string; redirect?: RequestRedirect; signal?: AbortSignal }
) => Promise<HorizonFetchResponse>;

export interface HorizonTransactionData {
  id: string;
  successful: boolean;
  ledger: number;
  createdAt: string;
  memoType: string;
  memo: string;
}

export interface HorizonPaymentOperationData {
  id: string;
  pagingToken?: string;
  transactionHash: string;
  type: string;
  assetType: string;
  to: string;
  from?: string;
  amount: string;
  transactionSuccessful?: boolean;
  createdAt?: string;
}

export interface PaymentClassificationResult {
  verificationStatus: PiTxVerificationStatus;
  orderId: string;
  amountPi: number;
  amountStroops: string;
  expectedStroops: string | null;
  deltaStroops: string | null;
  confirmations: number;
  reason: string;
}

export interface VerifiedPaymentOutcome {
  txHash: string;
  network: ExternalWalletNetwork;
  record: PiTransactionRecord;
  expectedStroops: string | null;
  deltaStroops: string | null;
  reason: string;
  persisted: boolean;
  idempotentDuplicate: boolean;
  eventPersisted: boolean;
  orderMatched: boolean;
  error?: string;
}

export interface BlockchainMonitorStatus {
  flow: 'EXTERNAL';
  ready: boolean;
  mode: 'manual_or_admin_pull_only';
  schedulerEnabled: false;
  horizonMethod: 'GET_ONLY';
  network: ExternalWalletNetwork;
  horizonUrl: string;
  minConfirmations: number;
  walletConfigured: boolean;
  firestoreConfigured: boolean;
  manualTxIdConfirmationAllowed: false;
  a2uAllowed: false;
  signingKeysStored: false;
  orderStateTransitionsEnabled: false;
}

export interface MonitorPersistenceAdapters {
  findOrderByMemo?: (
    memoCode: string,
    env: PiMonitorEnv
  ) => Promise<{ ok: true; order: ExternalOrderRecord | null } | { ok: false; status: number; error: string }>;
  findConfirmedTxHashForOrder?: (
    orderId: string,
    env: PiMonitorEnv
  ) => Promise<{ ok: true; txHash: string | null } | { ok: false; status: number; error: string }>;
  savePiTransactionIfAbsent?: (
    record: PiTransactionRecord,
    env: PiMonitorEnv
  ) => Promise<{ ok: boolean; status: number; alreadyExists?: boolean; error?: string }>;
  saveOrderEventIfAbsent?: (
    eventInput: Parameters<typeof buildAppendOnlyOrderEvent>[0],
    env: PiMonitorEnv
  ) => Promise<{ ok: boolean; status: number; alreadyExists?: boolean; error?: string }>;
}

/**
 * Risoluzione sicura della soglia minima di conferme ledger (default 1 per consenso SCP Pi/Stellar).
 */
export function resolveMinConfirmations(env: PiMonitorEnv = {}): number {
  const raw = typeof env.PI_EXT_MIN_CONFIRMATIONS === 'string'
    ? env.PI_EXT_MIN_CONFIRMATIONS.trim()
    : '';
  if (!raw) return DEFAULT_MIN_CONFIRMATIONS;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_MIN_CONFIRMATIONS) {
    return DEFAULT_MIN_CONFIRMATIONS;
  }
  return parsed;
}

/**
 * Conversione esatta da stringa decimale Pi (fino a 7 decimali) a stroops interi tramite BigInt.
 * Evita qualsiasi errore di arrotondamento floating-point.
 */
export function parsePiAmountToStroops(
  rawAmount: unknown
): { ok: true; stroops: bigint; stroopsString: string; amountPi: number } | { ok: false; error: string } {
  const str = typeof rawAmount === 'string' ? rawAmount.trim() : typeof rawAmount === 'number' ? String(rawAmount) : '';
  if (!/^\d+(\.\d{1,7})?$/.test(str)) {
    return { ok: false, error: 'Formato importo Pi non valido (ammessi numeri positivi con max 7 decimali).' };
  }
  const [intPart, fracPart = ''] = str.split('.');
  const paddedFrac = fracPart.padEnd(7, '0');
  const stroops = BigInt(intPart) * BigInt(STROOPS_PER_PI) + BigInt(paddedFrac);
  if (stroops <= 0n) {
    return { ok: false, error: 'Importo Pi deve essere strettamente positivo.' };
  }
  if (stroops > BigInt(Number.MAX_SAFE_INTEGER)) {
    return { ok: false, error: 'Importo in stroops oltre i limiti numerici sicuri.' };
  }
  return {
    ok: true,
    stroops,
    stroopsString: stroops.toString(),
    amountPi: Number((Number(stroops) / STROOPS_PER_PI).toFixed(7)),
  };
}

/**
 * Estrae il memo ordine solo se di tipo MEMO_TEXT e conforme a `H2W-<20-hex-maiuscolo>`.
 */
export function extractValidOrderMemo(memoType: unknown, memoValue: unknown): string | null {
  if (String(memoType || '').trim().toLowerCase() !== 'text') {
    return null;
  }
  const clean = typeof memoValue === 'string' ? memoValue.trim().toUpperCase() : '';
  if (!PI_EXT_MEMO_REGEX.test(clean)) {
    return null;
  }
  return clean;
}

export function getBlockchainMonitorStatus(env: PiMonitorEnv = {}): BlockchainMonitorStatus {
  const wallet = getExternalWalletSummary(env);
  const firestoreConfigured = isMarketplaceFirestoreConfigured(env);
  return {
    flow: 'EXTERNAL',
    ready: wallet.valid && firestoreConfigured,
    mode: 'manual_or_admin_pull_only',
    schedulerEnabled: false,
    horizonMethod: 'GET_ONLY',
    network: resolveExternalWalletNetwork(env),
    horizonUrl: wallet.horizonUrl,
    minConfirmations: resolveMinConfirmations(env),
    walletConfigured: wallet.valid,
    firestoreConfigured,
    manualTxIdConfirmationAllowed: false,
    a2uAllowed: false,
    signingKeysStored: false,
    orderStateTransitionsEnabled: false,
  };
}

/**
 * Classificatore puro e deterministico di un pagamento on-chain rispetto ai dati server-side dell'ordine.
 */
export function classifyIncomingPayment(params: {
  tx: HorizonTransactionData;
  payment: HorizonPaymentOperationData;
  expectedDestination: string;
  latestLedger: number;
  minConfirmations: number;
  matchedOrder: ExternalOrderRecord | null;
  existingConfirmedTxHashForOrder: string | null;
}): PaymentClassificationResult {
  const {
    tx,
    payment,
    expectedDestination,
    latestLedger,
    minConfirmations,
    matchedOrder,
    existingConfirmedTxHashForOrder,
  } = params;

  const confirmations =
    Number.isInteger(latestLedger) && Number.isInteger(tx.ledger) && tx.ledger > 0 && latestLedger >= tx.ledger
      ? latestLedger - tx.ledger + 1
      : 0;

  const parsedAmount = parsePiAmountToStroops(payment.amount);
  const amountPi = parsedAmount.ok ? parsedAmount.amountPi : 0;
  const amountStroops = parsedAmount.ok ? parsedAmount.stroopsString : '0';

  if (!tx.successful || payment.transactionSuccessful === false) {
    return {
      verificationStatus: 'REJECTED',
      orderId: matchedOrder?.id || UNMATCHED_ORDER_SENTINEL,
      amountPi,
      amountStroops,
      expectedStroops: matchedOrder?.amountStroopsExpected || null,
      deltaStroops: null,
      confirmations,
      reason: 'Transazione non riuscita on-chain.',
    };
  }

  if (payment.type !== 'payment' || payment.assetType !== 'native') {
    return {
      verificationStatus: 'REJECTED',
      orderId: matchedOrder?.id || UNMATCHED_ORDER_SENTINEL,
      amountPi,
      amountStroops,
      expectedStroops: matchedOrder?.amountStroopsExpected || null,
      deltaStroops: null,
      confirmations,
      reason: 'Solo pagamenti nativi Pi (asset_type=native) sono accettati.',
    };
  }

  if (parsedAmount.ok === false && 'error' in parsedAmount) {
    return {
      verificationStatus: 'REJECTED',
      orderId: matchedOrder?.id || UNMATCHED_ORDER_SENTINEL,
      amountPi: 0,
      amountStroops: '0',
      expectedStroops: matchedOrder?.amountStroopsExpected || null,
      deltaStroops: null,
      confirmations,
      reason: parsedAmount.error,
    };
  }

  if (payment.to !== expectedDestination) {
    return {
      verificationStatus: 'INVALID_DESTINATION',
      orderId: matchedOrder?.id || UNMATCHED_ORDER_SENTINEL,
      amountPi,
      amountStroops,
      expectedStroops: matchedOrder?.amountStroopsExpected || null,
      deltaStroops: null,
      confirmations,
      reason: 'Il destinatario on-chain non coincide con PI_EXT_WALLET_PUBLIC_KEY.',
    };
  }

  const validMemo = extractValidOrderMemo(tx.memoType, tx.memo);
  if (!validMemo) {
    return {
      verificationStatus: 'REJECTED',
      orderId: UNMATCHED_ORDER_SENTINEL,
      amountPi,
      amountStroops,
      expectedStroops: null,
      deltaStroops: null,
      confirmations,
      reason: 'Memo assente o non conforme al formato H2W-<20-hex>.',
    };
  }

  if (!matchedOrder || matchedOrder.paymentMemoCode !== validMemo) {
    return {
      verificationStatus: 'REJECTED',
      orderId: UNMATCHED_ORDER_SENTINEL,
      amountPi,
      amountStroops,
      expectedStroops: null,
      deltaStroops: null,
      confirmations,
      reason: 'Nessun ordine esterno corrispondente al memo on-chain.',
    };
  }

  const expectedRaw = String(matchedOrder.amountStroopsExpected || '').trim();
  if (!/^\d+$/.test(expectedRaw)) {
    return {
      verificationStatus: 'REJECTED',
      orderId: matchedOrder.id,
      amountPi,
      amountStroops,
      expectedStroops: null,
      deltaStroops: null,
      confirmations,
      reason: 'Importo atteso in stroops sull’ordine non valido.',
    };
  }

  const expectedStroops = BigInt(expectedRaw);
  const receivedStroops = parsedAmount.stroops;
  const deltaStroops = receivedStroops - expectedStroops;

  if (
    existingConfirmedTxHashForOrder &&
    existingConfirmedTxHashForOrder.toLowerCase() !== tx.id.toLowerCase()
  ) {
    return {
      verificationStatus: 'DUPLICATE',
      orderId: matchedOrder.id,
      amountPi,
      amountStroops,
      expectedStroops: expectedStroops.toString(),
      deltaStroops: deltaStroops.toString(),
      confirmations,
      reason: 'Ordine già associato a una precedente transazione confermata (revisione manuale richiesta).',
    };
  }

  if (confirmations < minConfirmations) {
    return {
      verificationStatus: 'UNCONFIRMED',
      orderId: matchedOrder.id,
      amountPi,
      amountStroops,
      expectedStroops: expectedStroops.toString(),
      deltaStroops: deltaStroops.toString(),
      confirmations,
      reason: `Conferme ledger insufficienti (${confirmations}/${minConfirmations}).`,
    };
  }

  if (receivedStroops < expectedStroops) {
    return {
      verificationStatus: 'UNDERPAID',
      orderId: matchedOrder.id,
      amountPi,
      amountStroops,
      expectedStroops: expectedStroops.toString(),
      deltaStroops: deltaStroops.toString(),
      confirmations,
      reason: 'Importo ricevuto inferiore all’importo atteso dell’ordine (revisione manuale richiesta).',
    };
  }

  if (receivedStroops > expectedStroops) {
    return {
      verificationStatus: 'OVERPAID',
      orderId: matchedOrder.id,
      amountPi,
      amountStroops,
      expectedStroops: expectedStroops.toString(),
      deltaStroops: deltaStroops.toString(),
      confirmations,
      reason: 'Importo ricevuto superiore all’importo atteso dell’ordine (revisione/rimborso parziale esterno richiesto).',
    };
  }

  return {
    verificationStatus: 'CONFIRMED',
    orderId: matchedOrder.id,
    amountPi,
    amountStroops,
    expectedStroops: expectedStroops.toString(),
    deltaStroops: '0',
    confirmations,
    reason: 'Pagamento on-chain verificato: destinatario, memo, importo esatto in stroops e conferme validi.',
  };
}

async function horizonGetJson(
  url: string,
  fetchFn: HorizonGetFetchLike
): Promise<{ ok: true; data: any } | { ok: false; status: number; error: string }> {
  try {
    const res = await fetchFn(url, {
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(HORIZON_TIMEOUT_MS),
    });
    if (!res.ok) {
      return { ok: false, status: res.status || 502, error: `Horizon HTTP ${res.status}` };
    }
    const data = await res.json();
    return { ok: true, data };
  } catch (err: any) {
    return { ok: false, status: 503, error: err?.message || 'Errore di rete verso Horizon (GET).' };
  }
}

function defaultFindOrderByMemo(
  memoCode: string,
  env: PiMonitorEnv
): Promise<{ ok: true; order: ExternalOrderRecord | null } | { ok: false; status: number; error: string }> {
  return queryMarketplaceDocumentsByField({
    callerFlow: 'EXTERNAL',
    collection: MARKETPLACE_COLLECTIONS.externalOrders,
    fieldPath: 'paymentMemoCode',
    value: memoCode,
    limit: 2,
    env,
  }).then((res) => {
    if (res.ok === false && 'error' in res) {
      return { ok: false, status: res.status, error: res.error };
    }
    if (res.documents.length === 0) {
      return { ok: true, order: null };
    }
    if (res.documents.length > 1) {
      return {
        ok: false,
        status: 409,
        error: 'Anomalia integrità: più ordini esterni condividono lo stesso memo.',
      };
    }
    return { ok: true, order: res.documents[0] as unknown as ExternalOrderRecord };
  });
}

function defaultFindConfirmedTxHashForOrder(
  orderId: string,
  env: PiMonitorEnv
): Promise<{ ok: true; txHash: string | null } | { ok: false; status: number; error: string }> {
  return queryMarketplaceDocumentsByField({
    callerFlow: 'EXTERNAL',
    collection: MARKETPLACE_COLLECTIONS.piTransactions,
    fieldPath: 'orderId',
    value: orderId,
    limit: 20,
    env,
  }).then((res) => {
    if (res.ok === false && 'error' in res) {
      return { ok: false, status: res.status, error: res.error };
    }
    const confirmed = res.documents.find((doc) => doc.verificationStatus === 'CONFIRMED');
    const txHash = typeof confirmed?.txHash === 'string' ? confirmed.txHash : null;
    return { ok: true, txHash };
  });
}

function defaultSavePiTransactionIfAbsent(record: PiTransactionRecord, env: PiMonitorEnv) {
  return createMarketplaceDocumentIfAbsent({
    callerFlow: 'EXTERNAL',
    collection: MARKETPLACE_COLLECTIONS.piTransactions,
    docId: record.id,
    data: record as unknown as Record<string, unknown>,
    env,
  });
}

function defaultSaveOrderEventIfAbsent(
  eventInput: Parameters<typeof buildAppendOnlyOrderEvent>[0],
  env: PiMonitorEnv
): Promise<{ ok: boolean; status: number; alreadyExists?: boolean; error?: string }> {
  const built = buildAppendOnlyOrderEvent(eventInput);
  if (built.ok === false && 'error' in built) {
    return Promise.resolve({ ok: false, status: 400, alreadyExists: false, error: built.error });
  }
  return createMarketplaceDocumentIfAbsent({
    callerFlow: 'EXTERNAL',
    collection: MARKETPLACE_COLLECTIONS.orderEvents,
    docId: built.record.id,
    data: built.record as unknown as Record<string, unknown>,
    env,
  });
}

function parseHorizonTransaction(raw: any): HorizonTransactionData | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' ? raw.id.trim().toLowerCase() : '';
  if (!TX_HASH_REGEX.test(id)) return null;
  const ledger = Number(raw.ledger);
  return {
    id,
    successful: raw.successful === true,
    ledger: Number.isInteger(ledger) && ledger > 0 ? ledger : 0,
    createdAt: typeof raw.created_at === 'string' ? raw.created_at : new Date().toISOString(),
    memoType: typeof raw.memo_type === 'string' ? raw.memo_type : 'none',
    memo: typeof raw.memo === 'string' ? raw.memo : '',
  };
}

function parseHorizonPaymentOperation(raw: any, fallbackTxHash?: string): HorizonPaymentOperationData | null {
  if (!raw || typeof raw !== 'object') return null;
  const txHash =
    (typeof raw.transaction_hash === 'string' && raw.transaction_hash.trim().toLowerCase()) ||
    (fallbackTxHash ? fallbackTxHash.toLowerCase() : '');
  if (!TX_HASH_REGEX.test(txHash)) return null;
  return {
    id: String(raw.id || txHash),
    ...(typeof raw.paging_token === 'string' ? { pagingToken: raw.paging_token } : {}),
    transactionHash: txHash,
    type: String(raw.type || ''),
    assetType: String(raw.asset_type || ''),
    to: String(raw.to || '').trim(),
    ...(typeof raw.from === 'string' ? { from: raw.from.trim() } : {}),
    amount: String(raw.amount || '').trim(),
    ...(typeof raw.transaction_successful === 'boolean'
      ? { transactionSuccessful: raw.transaction_successful }
      : {}),
    ...(typeof raw.created_at === 'string' ? { createdAt: raw.created_at } : {}),
  };
}

function buildDeterministicEventId(txHash: string, status: PiTxVerificationStatus): string {
  return `evt_${txHash.slice(0, 24).toLowerCase()}_${status.toLowerCase()}`;
}

async function evaluateAndOptionallyPersistPayment(params: {
  tx: HorizonTransactionData;
  payment: HorizonPaymentOperationData;
  expectedDestination: string;
  network: ExternalWalletNetwork;
  latestLedger: number;
  minConfirmations: number;
  env: PiMonitorEnv;
  persist: boolean;
  adapters?: MonitorPersistenceAdapters;
  nowIso: string;
}): Promise<{ ok: true; outcome: VerifiedPaymentOutcome } | { ok: false; status: number; error: string }> {
  const findOrderByMemo = params.adapters?.findOrderByMemo || defaultFindOrderByMemo;
  const findConfirmedTx =
    params.adapters?.findConfirmedTxHashForOrder || defaultFindConfirmedTxHashForOrder;
  const saveTx = params.adapters?.savePiTransactionIfAbsent || defaultSavePiTransactionIfAbsent;
  const saveEvent = params.adapters?.saveOrderEventIfAbsent || defaultSaveOrderEventIfAbsent;

  const validMemo = extractValidOrderMemo(params.tx.memoType, params.tx.memo);
  let matchedOrder: ExternalOrderRecord | null = null;
  let existingConfirmedTxHash: string | null = null;

  if (validMemo) {
    const orderRes = await findOrderByMemo(validMemo, params.env);
    if (orderRes.ok === false && 'error' in orderRes) {
      return { ok: false, status: orderRes.status, error: orderRes.error };
    }
    matchedOrder = orderRes.order;

    if (matchedOrder) {
      const existingRes = await findConfirmedTx(matchedOrder.id, params.env);
      if (existingRes.ok === false && 'error' in existingRes) {
        return { ok: false, status: existingRes.status, error: existingRes.error };
      }
      existingConfirmedTxHash = existingRes.txHash;
    }
  }

  const classification = classifyIncomingPayment({
    tx: params.tx,
    payment: params.payment,
    expectedDestination: params.expectedDestination,
    latestLedger: params.latestLedger,
    minConfirmations: params.minConfirmations,
    matchedOrder,
    existingConfirmedTxHashForOrder: existingConfirmedTxHash,
  });

  const record: PiTransactionRecord = {
    id: params.tx.id,
    flow: 'EXTERNAL',
    txHash: params.tx.id,
    orderId: classification.orderId,
    destinationAddress: params.payment.to || '',
    memoCode: validMemo || '',
    amountPi: classification.amountPi,
    amountStroops: classification.amountStroops,
    ...(params.tx.ledger > 0 ? { ledger: params.tx.ledger } : {}),
    confirmations: classification.confirmations,
    verificationStatus: classification.verificationStatus,
    detectedAt: params.nowIso,
    ...(classification.verificationStatus === 'CONFIRMED' ? { confirmedAt: params.nowIso } : {}),
    createdAt: params.nowIso,
  };

  let persisted = false;
  let idempotentDuplicate = false;
  let eventPersisted = false;

  if (params.persist) {
    const txWrite = await saveTx(record, params.env);
    if (txWrite.alreadyExists) {
      idempotentDuplicate = true;
    } else if (!txWrite.ok) {
      return {
        ok: false,
        status: txWrite.status || 503,
        error: txWrite.error || 'Errore di persistenza su pi_transactions.',
      };
    } else {
      persisted = true;
    }

    if (!idempotentDuplicate && matchedOrder) {
      const eventWrite = await saveEvent(
        {
          id: buildDeterministicEventId(params.tx.id, classification.verificationStatus),
          orderId: matchedOrder.id,
          eventType: `PI_TX_${classification.verificationStatus}`,
          actorType: 'BLOCKCHAIN_MONITOR',
          reason: classification.reason,
          correlationId: params.tx.id,
          idempotencyKey: `pi_tx:${params.tx.id}:${classification.verificationStatus}`,
          nowIso: params.nowIso,
        },
        params.env
      );
      if (eventWrite.ok) {
        eventPersisted = true;
      } else if (!eventWrite.alreadyExists) {
        return {
          ok: false,
          status: eventWrite.status || 503,
          error: eventWrite.error || 'Errore di persistenza su order_events.',
        };
      }
    }
  }

  return {
    ok: true,
    outcome: {
      txHash: params.tx.id,
      network: params.network,
      record,
      expectedStroops: classification.expectedStroops,
      deltaStroops: classification.deltaStroops,
      reason: classification.reason,
      persisted,
      idempotentDuplicate,
      eventPersisted,
      orderMatched: Boolean(matchedOrder),
    },
  };
}

/**
 * Verifica puntuale in sola lettura su Horizon di un `txHash` (usato solo come chiave di lookup).
 * Non si fida di alcun dato dichiarato dal client e non modifica mai `external_orders.status`.
 */
export async function verifyTransactionOnHorizon(params: {
  txHash: unknown;
  env: PiMonitorEnv;
  fetchImpl?: HorizonGetFetchLike;
  persist?: boolean;
  adapters?: MonitorPersistenceAdapters;
  nowIso?: string;
}): Promise<{ ok: true; outcome: VerifiedPaymentOutcome } | { ok: false; status: number; code: string; error: string }> {
  const cleanHash = typeof params.txHash === 'string' ? params.txHash.trim().toLowerCase() : '';
  if (!TX_HASH_REGEX.test(cleanHash)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_TX_HASH',
      error: 'txHash non valido: attesi esattamente 64 caratteri esadecimali.',
    };
  }

  const walletCheck = validateExternalWalletPublicKey(params.env.PI_EXT_WALLET_PUBLIC_KEY, params.env);
  if (walletCheck.ok === false && 'error' in walletCheck) {
    return { ok: false, status: 400, code: walletCheck.code, error: walletCheck.error };
  }

  const shouldPersist = params.persist !== false;
  const usingCustomPersistence = Boolean(params.adapters?.savePiTransactionIfAbsent);
  if (shouldPersist && !usingCustomPersistence && !isMarketplaceFirestoreConfigured(params.env)) {
    return {
      ok: false,
      status: 503,
      code: 'FIRESTORE_UNAVAILABLE',
      error: 'Firestore Service Account non configurato: verifica persistente bloccata (fail-closed).',
    };
  }

  const fetchFn: HorizonGetFetchLike =
    params.fetchImpl || (globalThis.fetch as unknown as HorizonGetFetchLike);
  const base = walletCheck.horizonUrl.replace(/\/+$/, '');

  const [rootRes, txRes, opsRes] = await Promise.all([
    horizonGetJson(base, fetchFn),
    horizonGetJson(`${base}/transactions/${encodeURIComponent(cleanHash)}`, fetchFn),
    horizonGetJson(`${base}/transactions/${encodeURIComponent(cleanHash)}/operations?limit=20`, fetchFn),
  ]);

  if (rootRes.ok === false && 'error' in rootRes) {
    return { ok: false, status: 503, code: 'HORIZON_UNREACHABLE', error: rootRes.error };
  }
  if (txRes.ok === false && 'error' in txRes) {
    return {
      ok: false,
      status: txRes.status === 404 ? 404 : 503,
      code: txRes.status === 404 ? 'TX_NOT_FOUND' : 'HORIZON_TX_ERROR',
      error: txRes.status === 404 ? 'Transazione non trovata su Horizon.' : txRes.error,
    };
  }
  if (opsRes.ok === false && 'error' in opsRes) {
    return { ok: false, status: 503, code: 'HORIZON_OPS_ERROR', error: opsRes.error };
  }

  const tx = parseHorizonTransaction(txRes.data);
  if (!tx) {
    return { ok: false, status: 502, code: 'INVALID_HORIZON_TX', error: 'Risposta transazione Horizon non valida.' };
  }

  const records: any[] = Array.isArray(opsRes.data?._embedded?.records)
    ? opsRes.data._embedded.records
    : [];
  const paymentOp =
    records
      .map((r) => parseHorizonPaymentOperation(r, tx.id))
      .find((op) => op !== null && op.type === 'payment' && op.to === walletCheck.publicKey) ||
    records
      .map((r) => parseHorizonPaymentOperation(r, tx.id))
      .find((op) => op !== null && op.type === 'payment') ||
    null;

  if (!paymentOp) {
    return {
      ok: false,
      status: 422,
      code: 'NO_PAYMENT_OPERATION',
      error: 'La transazione non contiene operazioni di pagamento Pi valide.',
    };
  }

  const latestLedger = Number(rootRes.data?.history_latest_ledger) || 0;
  const evaluated = await evaluateAndOptionallyPersistPayment({
    tx,
    payment: paymentOp,
    expectedDestination: walletCheck.publicKey,
    network: walletCheck.network,
    latestLedger,
    minConfirmations: resolveMinConfirmations(params.env),
    env: params.env,
    persist: shouldPersist,
    adapters: params.adapters,
    nowIso: params.nowIso || new Date().toISOString(),
  });

  if (evaluated.ok === false && 'error' in evaluated) {
    return { ok: false, status: evaluated.status, code: 'PERSISTENCE_FAILED', error: evaluated.error };
  }

  return { ok: true, outcome: evaluated.outcome };
}

/**
 * Scansione incrementale manuale/admin in sola lettura dei pagamenti ricevuti su Horizon.
 * Nessun loop/scheduler automatico: ogni invocazione esegue una singola pagina limitata (1..50).
 */
export async function scanExternalWalletPaymentsOnHorizon(params: {
  cursor?: unknown;
  limit?: unknown;
  env: PiMonitorEnv;
  fetchImpl?: HorizonGetFetchLike;
  persist?: boolean;
  adapters?: MonitorPersistenceAdapters;
  nowIso?: string;
}): Promise<
  | {
      ok: true;
      network: ExternalWalletNetwork;
      horizonUrl: string;
      latestLedger: number;
      scannedCount: number;
      nextCursor: string | null;
      persistedCount: number;
      duplicateCount: number;
      confirmedCount: number;
      rejectedCount: number;
      unconfirmedCount: number;
      outcomes: VerifiedPaymentOutcome[];
    }
  | { ok: false; status: number; code: string; error: string }
> {
  const walletCheck = validateExternalWalletPublicKey(params.env.PI_EXT_WALLET_PUBLIC_KEY, params.env);
  if (walletCheck.ok === false && 'error' in walletCheck) {
    return { ok: false, status: 400, code: walletCheck.code, error: walletCheck.error };
  }

  const shouldPersist = params.persist !== false;
  const usingCustomPersistence = Boolean(params.adapters?.savePiTransactionIfAbsent);
  if (shouldPersist && !usingCustomPersistence && !isMarketplaceFirestoreConfigured(params.env)) {
    return {
      ok: false,
      status: 503,
      code: 'FIRESTORE_UNAVAILABLE',
      error: 'Firestore Service Account non configurato: scansione persistente bloccata (fail-closed).',
    };
  }

  const rawCursor = typeof params.cursor === 'string' ? params.cursor.trim() : '';
  if (rawCursor && !PAGING_CURSOR_REGEX.test(rawCursor)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_CURSOR',
      error: 'Cursore Horizon non valido (ammesso solo paging_token numerico).',
    };
  }

  const parsedLimit = Number(params.limit);
  const limit = Number.isInteger(parsedLimit)
    ? Math.max(1, Math.min(MAX_SCAN_LIMIT, parsedLimit))
    : DEFAULT_SCAN_LIMIT;

  const fetchFn: HorizonGetFetchLike =
    params.fetchImpl || (globalThis.fetch as unknown as HorizonGetFetchLike);
  const base = walletCheck.horizonUrl.replace(/\/+$/, '');

  const query = new URLSearchParams({ order: 'asc', limit: String(limit) });
  if (rawCursor) query.set('cursor', rawCursor);

  const [rootRes, paymentsRes] = await Promise.all([
    horizonGetJson(base, fetchFn),
    horizonGetJson(`${base}/accounts/${encodeURIComponent(walletCheck.publicKey)}/payments?${query.toString()}`, fetchFn),
  ]);

  if (rootRes.ok === false && 'error' in rootRes) {
    return { ok: false, status: 503, code: 'HORIZON_UNREACHABLE', error: rootRes.error };
  }
  if (paymentsRes.ok === false && 'error' in paymentsRes) {
    return { ok: false, status: 503, code: 'HORIZON_PAYMENTS_ERROR', error: paymentsRes.error };
  }

  const latestLedger = Number(rootRes.data?.history_latest_ledger) || 0;
  const records: any[] = Array.isArray(paymentsRes.data?._embedded?.records)
    ? paymentsRes.data._embedded.records
    : [];

  const outcomes: VerifiedPaymentOutcome[] = [];
  const txCache = new Map<string, HorizonTransactionData>();
  const nowIso = params.nowIso || new Date().toISOString();
  const minConfirmations = resolveMinConfirmations(params.env);
  let nextCursor: string | null = rawCursor || null;

  for (const rawOp of records) {
    if (typeof rawOp?.paging_token === 'string' && PAGING_CURSOR_REGEX.test(rawOp.paging_token)) {
      nextCursor = rawOp.paging_token;
    }
    const op = parseHorizonPaymentOperation(rawOp);
    if (!op || op.type !== 'payment') continue;

    let tx = txCache.get(op.transactionHash);
    if (!tx) {
      const txRes = await horizonGetJson(`${base}/transactions/${encodeURIComponent(op.transactionHash)}`, fetchFn);
      if (txRes.ok === false && 'error' in txRes) {
        return { ok: false, status: 503, code: 'HORIZON_TX_ERROR', error: txRes.error };
      }
      const parsedTx = parseHorizonTransaction(txRes.data);
      if (!parsedTx) continue;
      tx = parsedTx;
      txCache.set(op.transactionHash, tx);
    }

    const evaluated = await evaluateAndOptionallyPersistPayment({
      tx,
      payment: op,
      expectedDestination: walletCheck.publicKey,
      network: walletCheck.network,
      latestLedger,
      minConfirmations,
      env: params.env,
      persist: shouldPersist,
      adapters: params.adapters,
      nowIso,
    });

    if (evaluated.ok === false && 'error' in evaluated) {
      return { ok: false, status: evaluated.status, code: 'PERSISTENCE_FAILED', error: evaluated.error };
    }

    outcomes.push(evaluated.outcome);
  }

  return {
    ok: true,
    network: walletCheck.network,
    horizonUrl: walletCheck.horizonUrl,
    latestLedger,
    scannedCount: outcomes.length,
    nextCursor,
    persistedCount: outcomes.filter((o) => o.persisted).length,
    duplicateCount: outcomes.filter((o) => o.idempotentDuplicate || o.record.verificationStatus === 'DUPLICATE').length,
    confirmedCount: outcomes.filter((o) => o.record.verificationStatus === 'CONFIRMED').length,
    rejectedCount: outcomes.filter((o) => o.record.verificationStatus === 'REJECTED' || o.record.verificationStatus === 'INVALID_DESTINATION').length,
    unconfirmedCount: outcomes.filter((o) => o.record.verificationStatus === 'UNCONFIRMED').length,
    outcomes,
  };
}
