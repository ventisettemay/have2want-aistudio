/**
 * External Order Manager (Fase 5 — Macchina a 10 stati server-authoritative).
 *
 * VINCOLI OBBLIGATORI:
 *  - Core Pi SDK intatto (nessun accesso a piSdkService, resolvePiSandboxMode o /api/pi/*).
 *  - Wallet esterno in sola ricezione (PI_EXT_WALLET_PUBLIC_KEY), nessuna chiave privata/firma/A2U.
 *  - Rete predefinita: testnet (Mainnet solo se PI_EXT_WALLET_NETWORK="mainnet" esplicito).
 *  - Verifica blockchain della Fase 4 come UNICA fonte attendibile per PAYMENT_DETECTED / PAYMENT_CONFIRMED.
 *  - Nessuna conferma manuale dei pagamenti (nemmeno da parte di un admin).
 *  - Transizioni validate lato server e salvate atomicamente insieme a order_events append-only.
 *  - Fasi 6–10 disattivate (nessuna chiamata automatica a fornitori o exchange).
 */

import crypto from 'node:crypto';
import {
  consumePriceLock,
  getPriceLock,
  PriceLockError,
  type PriceLockDeps,
} from '../pricing/priceLock';
import { isExpired, verifyPriceLockSignature } from '../pricing/core';
import {
  findForbiddenSecretInPayload,
  hasForbiddenClientPaymentClaim,
  isValidFirestoreDocId,
  isValidIdempotencyKey,
} from './accessGuard';
import {
  INTERNAL_PI_SDK_WALLET_ADDRESS,
  buildExternalPaymentInstructions,
  generateOrderPaymentMemoCode,
  resolveExternalWalletNetwork,
  validateExternalWalletPublicKey,
  type ExternalPaymentInstructions,
  type ExternalWalletEnv,
} from './externalWalletManager';
import { getPiPrice, type PiPriceQuote } from '../pricing/coingecko';
import { computeCatalogItemPiAmount, getManagedCatalogItem } from './managedCatalog';
import {
  buildAppendOnlyOrderEvent,
  canTransitionExternalOrderState,
  commitMarketplaceTransaction,
  getMarketplaceDocumentWithMeta,
  isMarketplaceFirestoreConfigured,
  queryMarketplaceDocumentsByField,
  type MarketplaceDbEnv,
} from './firestoreSchema';
import {
  parsePiAmountToStroops,
  verifyTransactionOnHorizon,
  type HorizonGetFetchLike,
  type MonitorPersistenceAdapters,
  type PiMonitorEnv,
  type VerifiedPaymentOutcome,
} from './piBlockchainMonitor';
import {
  decryptDeliveryCode,
  DeliveryCipherError,
  encryptDeliveryCode,
  type DeliveryCipherEnv,
} from './deliveryCipher';
import {
  notifyOrderLifecycleHooks,
  type NotificationServiceEnv,
} from './notificationService';
import type { TelegramFetchLike } from './adminNotifier';
import type { ConnectorFetchLike } from './connectorHttp';
import {
  EXTERNAL_ORDER_STATES,
  EXTERNAL_PRODUCT_CATEGORIES,
  MARKETPLACE_COLLECTIONS,
  type ExternalAccountingWallet,
  type ExternalOrderCategoryMeta,
  type ExternalOrderDeliverySummary,
  type ExternalOrderRecord,
  type ExternalOrderState,
  type ExternalPaymentChannel,
  type ExternalProductCategory,
  type OrderEventRecord,
} from './types';

export const DEFAULT_EXTERNAL_ORDER_TTL_MS = 30 * 60 * 1000; // 30 minuti
const MIN_PRICE_LOCK_SECRET_LEN = 16;

export type OrderManagerEnv = MarketplaceDbEnv &
  ExternalWalletEnv &
  PiMonitorEnv &
  DeliveryCipherEnv &
  NotificationServiceEnv & {
    PI_API_KEY?: string;
  };

export interface OrderActor {
  type: 'USER' | 'ADMIN' | 'SYSTEM' | 'BLOCKCHAIN_MONITOR';
  uid?: string;
  isAdmin?: boolean;
}

export type CustomerOrderSimpleStatus =
  | 'AWAITING_PAYMENT'
  | 'PAYMENT_VERIFYING'
  | 'PAYMENT_RECEIVED'
  | 'PREPARING'
  | 'DELIVERED'
  | 'CANCELLED'
  | 'REFUND_PENDING'
  | 'REFUNDED';

export interface CustomerOrderView {
  orderId: string;
  productId: string;
  category: ExternalProductCategory;
  status: CustomerOrderSimpleStatus;
  statusLabel: string;
  amountPi: number;
  memoCode: string;
  network: 'testnet' | 'mainnet';
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
  deliverySummary?: ExternalOrderDeliverySummary;
}

export interface StoredOrderWithMeta {
  order: ExternalOrderRecord;
  updateTime: string;
}

export interface ExternalOrderPersistenceAdapters {
  getOrderWithMeta?: (
    orderId: string,
    env: OrderManagerEnv
  ) => Promise<{ ok: true; record: StoredOrderWithMeta | null } | { ok: false; status: number; error: string }>;
  listOrdersByUser?: (
    userUid: string,
    limit: number,
    env: OrderManagerEnv
  ) => Promise<{ ok: true; orders: ExternalOrderRecord[] } | { ok: false; status: number; error: string }>;
  listAllOrders?: (
    limit: number,
    env: OrderManagerEnv
  ) => Promise<{ ok: true; orders: ExternalOrderRecord[] } | { ok: false; status: number; error: string }>;
  listEventsByOrder?: (
    orderId: string,
    limit: number,
    env: OrderManagerEnv
  ) => Promise<{ ok: true; events: OrderEventRecord[] } | { ok: false; status: number; error: string }>;
  createOrderAtomic?: (
    order: ExternalOrderRecord,
    events: OrderEventRecord[],
    env: OrderManagerEnv
  ) => Promise<{ ok: true; updateTime: string } | { ok: false; status: number; conflict?: boolean; error: string }>;
  updateOrderAtomic?: (
    order: ExternalOrderRecord,
    expectedUpdateTime: string,
    event: OrderEventRecord,
    env: OrderManagerEnv
  ) => Promise<{ ok: true; updateTime: string } | { ok: false; status: number; conflict?: boolean; error: string }>;
  updateOrderWithEventsAtomic?: (
    order: ExternalOrderRecord,
    expectedUpdateTime: string,
    events: OrderEventRecord[],
    env: OrderManagerEnv
  ) => Promise<{ ok: true; updateTime: string } | { ok: false; status: number; conflict?: boolean; error: string }>;
}

const FORBIDDEN_ORDER_META_KEYS = new Set([
  'code',
  'pin',
  'voucherCode',
  'redeemCode',
  'redeemUrl',
  'giftCardCode',
  'secret',
  'privateKey',
  'seed',
]);

/**
 * Mappa gli stati tecnici interni (10 stati) in etichette semplici per il cliente,
 * senza esporre dettagli di exchange, USDT/USDC o fornitori esterni.
 */
export function toCustomerOrderStatusView(order: ExternalOrderRecord, env: OrderManagerEnv = {}): CustomerOrderView {
  let status: CustomerOrderSimpleStatus = 'AWAITING_PAYMENT';
  let statusLabel = 'In attesa di pagamento';

  switch (order.status) {
    case 'CREATED':
    case 'AWAITING_PAYMENT':
      status = 'AWAITING_PAYMENT';
      statusLabel = 'In attesa di pagamento';
      break;
    case 'PAYMENT_DETECTED':
      status = 'PAYMENT_VERIFYING';
      statusLabel = 'Pagamento in verifica';
      break;
    case 'PAYMENT_CONFIRMED':
      status = 'PAYMENT_RECEIVED';
      statusLabel = 'Pagamento ricevuto';
      break;
    case 'PROCESSING':
    case 'SUPPLIER_PAID':
      status = 'PREPARING';
      statusLabel = 'In preparazione';
      break;
    case 'DELIVERED':
      status = 'DELIVERED';
      statusLabel = 'Consegnato';
      break;
    case 'FAILED':
      status = 'CANCELLED';
      statusLabel = 'Annullato';
      break;
    case 'REFUND_PENDING':
      status = 'REFUND_PENDING';
      statusLabel = 'Rimborso in corso';
      break;
    case 'REFUNDED':
      status = 'REFUNDED';
      statusLabel = 'Rimborsato';
      break;
  }

  return {
    orderId: order.id,
    productId: order.productId,
    category: order.category,
    status,
    statusLabel,
    amountPi: order.amountPiExpected,
    memoCode: order.paymentMemoCode,
    network: resolveExternalWalletNetwork(env),
    expiresAt: order.expiresAt,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    ...(order.deliverySummary ? { deliverySummary: order.deliverySummary } : {}),
  };
}

export function deriveDeterministicOrderId(userUid: string, idempotencyKey: string): string {
  const hash = crypto
    .createHash('sha256')
    .update(`h2w_ext_order_id:${userUid.trim()}:${idempotencyKey.trim()}`)
    .digest('hex')
    .slice(0, 24);
  return `extord_${hash}`;
}

function buildOrderEventId(orderId: string, tag: string): string {
  const cleanTag = tag.toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 40);
  const digest = crypto
    .createHash('sha256')
    .update(`${orderId}:${cleanTag}`)
    .digest('hex')
    .slice(0, 12);
  return `oe_${orderId.slice(-12)}_${cleanTag}_${digest}`;
}

function normalizeCategory(raw: unknown): ExternalProductCategory | null {
  const upper = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if ((EXTERNAL_PRODUCT_CATEGORIES as readonly string[]).includes(upper)) {
    return upper as ExternalProductCategory;
  }
  return null;
}

/**
 * Validazione rigorosa dei metadati opzionali di categoria (es. target ricarica mobile,
 * taglio/paese gift card o buono benzina). Rifiuta codici segreti o credenziali client.
 */
export function validateCategoryMetadata(
  category: ExternalProductCategory,
  rawMeta: unknown
): { ok: true; meta?: ExternalOrderCategoryMeta } | { ok: false; error: string } {
  if (rawMeta === undefined || rawMeta === null) {
    return { ok: true };
  }
  if (typeof rawMeta !== 'object' || Array.isArray(rawMeta)) {
    return { ok: false, error: 'categoryMeta deve essere un oggetto.' };
  }
  const rec = rawMeta as Record<string, unknown>;
  for (const key of Object.keys(rec)) {
    if (FORBIDDEN_ORDER_META_KEYS.has(key)) {
      return { ok: false, error: `Campo non ammesso in categoryMeta: ${key}` };
    }
  }
  const secretFinding = findForbiddenSecretInPayload(rec);
  if (secretFinding) {
    return { ok: false, error: secretFinding };
  }

  const out: ExternalOrderCategoryMeta = {};

  if (rec.targetRef !== undefined) {
    const target = String(rec.targetRef).trim();
    if (!/^[a-zA-Z0-9+@._-]{3,40}$/.test(target)) {
      return { ok: false, error: 'targetRef non valido (3..40 caratteri alfanumerici, +, ., _, - o @).' };
    }
    out.targetRef = target;
  }
  if (rec.providerCode !== undefined) {
    const prov = String(rec.providerCode).trim().toUpperCase();
    if (!/^[A-Z0-9_-]{2,32}$/.test(prov)) {
      return { ok: false, error: 'providerCode non valido (2..32 caratteri).' };
    }
    out.providerCode = prov;
  }
  if (rec.denominationLabel !== undefined) {
    const label = String(rec.denominationLabel).trim();
    if (label.length < 1 || label.length > 40) {
      return { ok: false, error: 'denominationLabel non valida (1..40 caratteri).' };
    }
    out.denominationLabel = label;
  }
  if (rec.regionCode !== undefined) {
    const region = String(rec.regionCode).trim().toUpperCase();
    if (!/^(GLOBAL|[A-Z]{2,3})$/.test(region)) {
      return { ok: false, error: 'regionCode non valido (es. PH, NG, IT, US, EU, GLOBAL).' };
    }
    out.regionCode = region;
  }
  if (rec.currencyCode !== undefined) {
    const cur = String(rec.currencyCode).trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(cur)) {
      return { ok: false, error: 'currencyCode non valida (codice ISO 3 lettere, es. PHP, NGN, EUR, USD).' };
    }
    out.currencyCode = cur;
  }

  if (
    (category === 'MOBILE_TOPUP' || category === 'DIGITAL_TOPUP') &&
    out.targetRef &&
    out.targetRef.length < 5
  ) {
    return { ok: false, error: 'Per ricariche mobile/digitali targetRef deve contenere almeno 5 caratteri.' };
  }

  return Object.keys(out).length > 0 ? { ok: true, meta: out } : { ok: true };
}

function defaultGetOrderWithMeta(
  orderId: string,
  env: OrderManagerEnv
): Promise<{ ok: true; record: StoredOrderWithMeta | null } | { ok: false; status: number; error: string }> {
  return getMarketplaceDocumentWithMeta({
    callerFlow: 'EXTERNAL',
    collection: MARKETPLACE_COLLECTIONS.externalOrders,
    docId: orderId,
    env,
  }).then((res) => {
    if (res.ok === false && 'error' in res) {
      return { ok: false, status: res.status, error: res.error };
    }
    if (!res.exists || !res.data) {
      return { ok: true, record: null };
    }
    return {
      ok: true,
      record: {
        order: res.data as unknown as ExternalOrderRecord,
        updateTime: res.updateTime || '',
      },
    };
  });
}

function defaultListOrdersByUser(
  userUid: string,
  limit: number,
  env: OrderManagerEnv
): Promise<{ ok: true; orders: ExternalOrderRecord[] } | { ok: false; status: number; error: string }> {
  return queryMarketplaceDocumentsByField({
    callerFlow: 'EXTERNAL',
    collection: MARKETPLACE_COLLECTIONS.externalOrders,
    fieldPath: 'userUid',
    value: userUid,
    limit: Math.max(1, Math.min(50, limit)),
    env,
  }).then((res) => {
    if (res.ok === false && 'error' in res) {
      return { ok: false, status: res.status, error: res.error };
    }
    const orders = (res.documents as unknown as ExternalOrderRecord[]).sort((a, b) =>
      String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    );
    return { ok: true, orders };
  });
}

function defaultListEventsByOrder(
  orderId: string,
  limit: number,
  env: OrderManagerEnv
): Promise<{ ok: true; events: OrderEventRecord[] } | { ok: false; status: number; error: string }> {
  return queryMarketplaceDocumentsByField({
    callerFlow: 'EXTERNAL',
    collection: MARKETPLACE_COLLECTIONS.orderEvents,
    fieldPath: 'orderId',
    value: orderId,
    limit: Math.max(1, Math.min(50, limit)),
    env,
  }).then((res) => {
    if (res.ok === false && 'error' in res) {
      return { ok: false, status: res.status, error: res.error };
    }
    const events = (res.documents as unknown as OrderEventRecord[]).sort((a, b) =>
      String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
    );
    return { ok: true, events };
  });
}

function defaultCreateOrderAtomic(
  order: ExternalOrderRecord,
  events: OrderEventRecord[],
  env: OrderManagerEnv
): Promise<{ ok: true; updateTime: string } | { ok: false; status: number; conflict?: boolean; error: string }> {
  return commitMarketplaceTransaction({
    env,
    writes: [
      {
        type: 'createIfAbsent',
        callerFlow: 'EXTERNAL',
        collection: MARKETPLACE_COLLECTIONS.externalOrders,
        docId: order.id,
        data: order as unknown as Record<string, unknown>,
      },
      ...events.map((evt) => ({
        type: 'createIfAbsent' as const,
        callerFlow: 'EXTERNAL' as const,
        collection: MARKETPLACE_COLLECTIONS.orderEvents,
        docId: evt.id,
        data: evt as unknown as Record<string, unknown>,
      })),
    ],
  }).then((res) => {
    if (res.ok === false && 'error' in res) {
      return res;
    }
    return { ok: true, updateTime: res.updateTimes[0] || order.updatedAt };
  });
}

function defaultUpdateOrderWithEventsAtomic(
  order: ExternalOrderRecord,
  expectedUpdateTime: string,
  events: OrderEventRecord[],
  env: OrderManagerEnv
): Promise<{ ok: true; updateTime: string } | { ok: false; status: number; conflict?: boolean; error: string }> {
  return commitMarketplaceTransaction({
    env,
    writes: [
      {
        type: 'updateIfVersion',
        callerFlow: 'EXTERNAL',
        collection: MARKETPLACE_COLLECTIONS.externalOrders,
        docId: order.id,
        data: order as unknown as Record<string, unknown>,
        expectedUpdateTime,
      },
      ...events.map((evt) => ({
        type: 'createIfAbsent' as const,
        callerFlow: 'EXTERNAL' as const,
        collection: MARKETPLACE_COLLECTIONS.orderEvents,
        docId: evt.id,
        data: evt as unknown as Record<string, unknown>,
      })),
    ],
  }).then((res) => {
    if (res.ok === false && 'error' in res) {
      return res;
    }
    return { ok: true, updateTime: res.updateTimes[0] || order.updatedAt };
  });
}

function defaultUpdateOrderAtomic(
  order: ExternalOrderRecord,
  expectedUpdateTime: string,
  event: OrderEventRecord,
  env: OrderManagerEnv
): Promise<{ ok: true; updateTime: string } | { ok: false; status: number; conflict?: boolean; error: string }> {
  return defaultUpdateOrderWithEventsAtomic(order, expectedUpdateTime, [event], env);
}

function stripEncryptedDeliveryFields(order: ExternalOrderRecord): ExternalOrderRecord {
  const { encryptedDeliveryCode: _hidden, ...safeOrder } = order;
  return safeOrder;
}

function buildSdkAppWalletInstructions(
  order: ExternalOrderRecord,
  env: OrderManagerEnv
): ExternalPaymentInstructions {
  const network = resolveExternalWalletNetwork(env);
  const destinationAddress =
    typeof env.PI_WALLET_PUBLIC_KEY === 'string' && /^G[A-Z2-7]{55}$/.test(env.PI_WALLET_PUBLIC_KEY.trim())
      ? env.PI_WALLET_PUBLIC_KEY.trim()
      : INTERNAL_PI_SDK_WALLET_ADDRESS;
  return {
    orderId: order.id,
    destinationAddress,
    amountPi: order.amountPiExpected,
    amountStroops: order.amountStroopsExpected,
    memoCode: order.paymentMemoCode,
    network,
    horizonUrl: network === 'mainnet' ? 'https://api.mainnet.minepi.com' : 'https://api.testnet.minepi.com',
    mode: 'receive_only',
    spendingControl: 'external_only_no_keys_stored',
    a2uAllowed: false,
    expiresAt: order.expiresAt,
  };
}

function buildReceiveInstructionsFromOrder(
  order: ExternalOrderRecord,
  env: OrderManagerEnv
): ExternalPaymentInstructions | null {
  if (order.paymentChannel === 'PI_SDK_APP_WALLET') {
    return buildSdkAppWalletInstructions(order, env);
  }
  const res = buildExternalPaymentInstructions({
    orderId: order.id,
    amountPi: order.amountPiExpected,
    env,
    expiresAt: order.expiresAt,
  });
  if (res.ok === false && 'error' in res) return null;
  return res.instructions;
}

/**
 * Crea un nuovo ordine esterno in modo idempotente (`CREATED -> AWAITING_PAYMENT`),
 * validando rigorosamente PRICE_LOCKED HMAC e wallet esterno in sola ricezione.
 */
export async function createExternalOrder(params: {
  userUid: string;
  body: unknown;
  env: OrderManagerEnv;
  priceLockDeps?: PriceLockDeps;
  adapters?: ExternalOrderPersistenceAdapters;
  getPiPriceImpl?: () => Promise<PiPriceQuote>;
  nowMs?: number;
}): Promise<
  | {
      ok: true;
      status: 200 | 201;
      idempotentReplay: boolean;
      order: ExternalOrderRecord;
      customerView: CustomerOrderView;
      paymentInstructions: ExternalPaymentInstructions;
    }
  | { ok: false; status: number; code: string; error: string }
> {
  if (!params.userUid || !params.userUid.trim()) {
    return { ok: false, status: 401, code: 'AUTH_REQUIRED', error: 'Utente non autenticato.' };
  }
  if (!params.body || typeof params.body !== 'object') {
    return { ok: false, status: 400, code: 'INVALID_BODY', error: 'Payload ordine non valido.' };
  }
  if (hasForbiddenClientPaymentClaim(params.body)) {
    return {
      ok: false,
      status: 400,
      code: 'FORBIDDEN_CLIENT_CLAIM',
      error:
        'Campi non consentiti dal client (stato, importo, manualTxId, screenshot o conferma manuale sono vietati).',
    };
  }

  const raw = params.body as Record<string, unknown>;
  const catalogProductId = typeof raw.catalogProductId === 'string' ? raw.catalogProductId.trim() : '';
  const catalogItem = catalogProductId ? getManagedCatalogItem(catalogProductId) : null;
  if (catalogProductId && !catalogItem) {
    return { ok: false, status: 404, code: 'CATALOG_ITEM_NOT_FOUND', error: 'Articolo di catalogo gestito non trovato.' };
  }

  const rawChannel = typeof raw.paymentChannel === 'string' ? raw.paymentChannel.trim().toUpperCase() : '';
  if (rawChannel && rawChannel !== 'PI_SDK_APP_WALLET' && rawChannel !== 'EXTERNAL_WALLET_2') {
    return { ok: false, status: 400, code: 'INVALID_PAYMENT_CHANNEL', error: 'Canale pagamento non valido.' };
  }
  const paymentChannel: ExternalPaymentChannel =
    rawChannel === 'PI_SDK_APP_WALLET' || (!rawChannel && Boolean(catalogItem))
      ? 'PI_SDK_APP_WALLET'
      : 'EXTERNAL_WALLET_2';
  const accountingWallet: ExternalAccountingWallet =
    paymentChannel === 'PI_SDK_APP_WALLET' ? 'WALLET_1_APP' : 'WALLET_2_EXTERNAL';

  const productId = catalogItem ? catalogItem.id : typeof raw.productId === 'string' ? raw.productId.trim() : '';
  const idempotencyKey = typeof raw.idempotencyKey === 'string' ? raw.idempotencyKey.trim() : '';
  const priceLockId = typeof raw.priceLockId === 'string' ? raw.priceLockId.trim() : '';
  const category = catalogItem ? catalogItem.category : normalizeCategory(raw.category);

  if (!isValidFirestoreDocId(productId)) {
    return { ok: false, status: 400, code: 'INVALID_PRODUCT_ID', error: 'productId mancante o non valido.' };
  }
  if (!isValidIdempotencyKey(idempotencyKey)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_IDEMPOTENCY_KEY',
      error: 'idempotencyKey mancante o non valida (min 8 caratteri).',
    };
  }

  // Fail-closed se infrastruttura esterna / Firestore / Wallet o PriceLock non configurata
  const usingCustomAdapters = Boolean(params.adapters?.createOrderAtomic && params.adapters?.getOrderWithMeta);
  if (!usingCustomAdapters && !isMarketplaceFirestoreConfigured(params.env)) {
    return {
      ok: false,
      status: 503,
      code: 'FIRESTORE_UNAVAILABLE',
      error: 'Firestore Service Account non configurato: creazione ordine bloccata (fail-closed).',
    };
  }

  if (paymentChannel === 'EXTERNAL_WALLET_2') {
    const walletCheck = validateExternalWalletPublicKey(params.env.PI_EXT_WALLET_PUBLIC_KEY, params.env);
    if (walletCheck.ok === false && 'error' in walletCheck) {
      return {
        ok: false,
        status: 503,
        code: 'EXTERNAL_WALLET_NOT_READY',
        error: walletCheck.error,
      };
    }
  }

  if (!category) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_CATEGORY',
      error: `Categoria non valida. Ammesse: ${EXTERNAL_PRODUCT_CATEGORIES.join(', ')}.`,
    };
  }

  const metaCheck = validateCategoryMetadata(category, raw.categoryMeta);
  if (metaCheck.ok === false && 'error' in metaCheck) {
    return { ok: false, status: 400, code: 'INVALID_CATEGORY_META', error: metaCheck.error };
  }
  const mergedMeta: ExternalOrderCategoryMeta | undefined = catalogItem
    ? {
        ...(metaCheck.meta || {}),
        providerCode: catalogItem.providerCode,
        denominationLabel: catalogItem.denominationLabel,
        regionCode: catalogItem.regionCode,
        currencyCode: catalogItem.currencyCode,
      }
    : metaCheck.meta;

  if (catalogItem?.requiresTargetRef && !mergedMeta?.targetRef) {
    return {
      ok: false,
      status: 400,
      code: 'TARGET_REF_REQUIRED',
      error: `Inserire destinatario o riferimento valido (${catalogItem.targetRefHint || 'targetRef'}).`,
    };
  }

  if (!catalogItem) {
    if (!params.priceLockDeps || !params.priceLockDeps.secret || params.priceLockDeps.secret.trim().length < MIN_PRICE_LOCK_SECRET_LEN) {
      return {
        ok: false,
        status: 503,
        code: 'PRICE_LOCK_UNAVAILABLE',
        error: 'Servizio PRICE_LOCKED non configurato lato server: creazione ordine bloccata (fail-closed).',
      };
    }
    if (!priceLockId) {
      return {
        ok: false,
        status: 400,
        code: 'PRICE_LOCK_REQUIRED',
        error: 'priceLockId obbligatorio: l’importo dell’ordine è calcolato solo lato server.',
      };
    }
  }

  const orderId = deriveDeterministicOrderId(params.userUid, idempotencyKey);
  const getOrder = params.adapters?.getOrderWithMeta || defaultGetOrderWithMeta;
  const createOrder = params.adapters?.createOrderAtomic || defaultCreateOrderAtomic;

  // Controllo idempotenza prima del consumo del PriceLock / quotazione
  const existingRes = await getOrder(orderId, params.env);
  if (existingRes.ok === false && 'error' in existingRes) {
    return { ok: false, status: existingRes.status, code: 'FIRESTORE_READ_ERROR', error: existingRes.error };
  }
  if (existingRes.record) {
    const existing = existingRes.record.order;
    const samePayload =
      existing.userUid === params.userUid &&
      existing.productId === productId &&
      existing.category === category &&
      (catalogItem ? existing.priceLockId === `cat_quote_${orderId}` : existing.priceLockId === priceLockId);
    if (!samePayload) {
      return {
        ok: false,
        status: 409,
        code: 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD',
        error: 'idempotencyKey già utilizzata per un ordine con parametri differenti.',
      };
    }
    const instructions = buildReceiveInstructionsFromOrder(existing, params.env);
    if (!instructions) {
      return { ok: false, status: 503, code: 'EXTERNAL_WALLET_NOT_READY', error: 'Istruzioni pagamento non disponibili.' };
    }
    return {
      ok: true,
      status: 200,
      idempotentReplay: true,
      order: stripEncryptedDeliveryFields(existing),
      customerView: toCustomerOrderStatusView(existing, params.env),
      paymentInstructions: instructions,
    };
  }

  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  let amountPiNumber: number;
  let effectivePriceLockId: string;
  let currencyRef: string;
  let fiatRef: number;
  let expiresAt: string;

  if (catalogItem) {
    let piQuote: PiPriceQuote;
    try {
      piQuote = await (params.getPiPriceImpl ? params.getPiPriceImpl() : getPiPrice());
    } catch (err: any) {
      return {
        ok: false,
        status: 503,
        code: 'PI_PRICE_UNAVAILABLE',
        error: err?.message || 'Quotazione live Pi non disponibile per il calcolo server-side.',
      };
    }
    amountPiNumber = computeCatalogItemPiAmount(catalogItem.priceUsd, piQuote.usd);
    effectivePriceLockId = `cat_quote_${orderId}`;
    currencyRef = catalogItem.currencyCode;
    fiatRef = catalogItem.faceValueFiat;
    expiresAt = new Date(nowMs + DEFAULT_EXTERNAL_ORDER_TTL_MS).toISOString();
  } else {
    // Verifica rigorosa del PriceLock HMAC lato server
    let lockRecord;
    try {
      lockRecord = await getPriceLock(priceLockId, { ...params.priceLockDeps!, now: () => nowMs });
    } catch (err: any) {
      const status = err instanceof PriceLockError ? err.status : 400;
      const code = err instanceof PriceLockError ? err.code : 'INVALID_PRICE_LOCK';
      return { ok: false, status, code, error: err?.message || 'Blocco prezzo non valido.' };
    }

    const sigValid = await verifyPriceLockSignature(lockRecord, params.priceLockDeps!.secret);
    if (!sigValid) {
      return {
        ok: false,
        status: 409,
        code: 'PRICE_LOCK_SIGNATURE_INVALID',
        error: 'Firma HMAC del blocco prezzo non valida.',
      };
    }
    if (isExpired(lockRecord, nowMs)) {
      return {
        ok: false,
        status: 409,
        code: 'PRICE_LOCK_EXPIRED',
        error: 'Blocco prezzo scaduto: richiedere un nuovo prezzo.',
      };
    }
    if (lockRecord.status === 'CONSUMED') {
      return {
        ok: false,
        status: 409,
        code: 'PRICE_LOCK_ALREADY_CONSUMED',
        error: 'Blocco prezzo già utilizzato per un altro ordine.',
      };
    }

    // Consumo atomico del blocco prezzo prima del commit ordine per impedire riuso su 2 ordini
    try {
      await consumePriceLock(priceLockId, lockRecord.amountPi, orderId, {
        ...params.priceLockDeps!,
        now: () => nowMs,
      });
    } catch (err: any) {
      const status = err instanceof PriceLockError ? err.status : 409;
      const code = err instanceof PriceLockError ? err.code : 'PRICE_LOCK_CONSUME_FAILED';
      return { ok: false, status, code, error: err?.message || 'Impossibile impegnare il blocco prezzo.' };
    }

    amountPiNumber = lockRecord.amountPi;
    effectivePriceLockId = lockRecord.id;
    const lockExpMs = Date.parse(lockRecord.expiresAt);
    const defaultExpMs = nowMs + DEFAULT_EXTERNAL_ORDER_TTL_MS;
    const expiresAtMs = Number.isFinite(lockExpMs) ? Math.min(lockExpMs, defaultExpMs) : defaultExpMs;
    expiresAt = new Date(expiresAtMs).toISOString();
    fiatRef = Number(lockRecord.localEquivalent?.amount ?? lockRecord.B) || 0;
    currencyRef = String(lockRecord.localEquivalent?.currency ?? lockRecord.B_currency ?? 'USD').slice(0, 12);
  }

  const normalizedPiStr = Number(amountPiNumber).toFixed(7).replace(/\.?0+$/, '');
  const stroopsParsed = parsePiAmountToStroops(normalizedPiStr);
  if (stroopsParsed.ok === false && 'error' in stroopsParsed) {
    return { ok: false, status: 400, code: 'INVALID_LOCKED_AMOUNT', error: stroopsParsed.error };
  }

  const memoCode = generateOrderPaymentMemoCode(orderId);
  let instructions: ExternalPaymentInstructions;
  if (paymentChannel === 'PI_SDK_APP_WALLET') {
    const tempOrder = {
      id: orderId,
      amountPiExpected: stroopsParsed.amountPi,
      amountStroopsExpected: stroopsParsed.stroopsString,
      paymentMemoCode: memoCode,
      expiresAt,
    } as ExternalOrderRecord;
    instructions = buildSdkAppWalletInstructions(tempOrder, params.env);
  } else {
    const instructionsRes = buildExternalPaymentInstructions({
      orderId,
      amountPi: stroopsParsed.amountPi,
      env: params.env,
      expiresAt,
    });
    if (instructionsRes.ok === false && 'error' in instructionsRes) {
      return {
        ok: false,
        status: 503,
        code: instructionsRes.code,
        error: instructionsRes.error,
      };
    }
    instructions = instructionsRes.instructions;
  }

  const order: ExternalOrderRecord = {
    id: orderId,
    flow: 'EXTERNAL',
    userUid: params.userUid,
    productId,
    category,
    ...(mergedMeta ? { categoryMeta: mergedMeta } : {}),
    status: 'AWAITING_PAYMENT',
    ...(rawChannel || catalogItem ? { paymentChannel, accountingWallet } : {}),
    amountPiExpected: stroopsParsed.amountPi,
    amountStroopsExpected: stroopsParsed.stroopsString,
    currencyRef,
    amountFiatRef: fiatRef,
    priceLockId: effectivePriceLockId,
    paymentMemoCode: memoCode,
    idempotencyKey,
    createdAt: nowIso,
    updatedAt: nowIso,
    expiresAt,
  };

  const createdEvtRes = buildAppendOnlyOrderEvent({
    id: buildOrderEventId(orderId, 'created'),
    orderId,
    eventType: 'ORDER_CREATED',
    toState: 'CREATED',
    actorType: 'USER',
    actorUid: params.userUid,
    reason: `Ordine creato per categoria ${category} (${accountingWallet}).`,
    correlationId: orderId,
    idempotencyKey: `ord_evt:${orderId}:CREATED`,
    nowIso,
  });
  if (createdEvtRes.ok === false && 'error' in createdEvtRes) {
    return { ok: false, status: 400, code: 'EVENT_BUILD_FAILED', error: createdEvtRes.error };
  }

  const awaitingEvtRes = buildAppendOnlyOrderEvent({
    id: buildOrderEventId(orderId, 'awaiting_payment'),
    orderId,
    eventType: 'ORDER_AWAITING_PAYMENT',
    fromState: 'CREATED',
    toState: 'AWAITING_PAYMENT',
    actorType: 'SYSTEM',
    reason: 'Istruzioni di sola ricezione emesse su wallet esterno.',
    correlationId: memoCode,
    idempotencyKey: `ord_evt:${orderId}:AWAITING_PAYMENT`,
    nowIso,
  });
  if (awaitingEvtRes.ok === false && 'error' in awaitingEvtRes) {
    return { ok: false, status: 400, code: 'EVENT_BUILD_FAILED', error: awaitingEvtRes.error };
  }

  const commitRes = await createOrder(order, [createdEvtRes.record, awaitingEvtRes.record], params.env);
  if (commitRes.ok === false && 'error' in commitRes) {
    return {
      ok: false,
      status: commitRes.status,
      code: commitRes.conflict ? 'CONCURRENT_ORDER_CONFLICT' : 'FIRESTORE_COMMIT_FAILED',
      error: commitRes.error,
    };
  }

  return {
    ok: true,
    status: 201,
    idempotentReplay: false,
    order: stripEncryptedDeliveryFields(order),
    customerView: toCustomerOrderStatusView(order, params.env),
    paymentInstructions: instructions,
  };
}

function validateDeliverySummary(
  raw: unknown,
  nowIso: string
): { ok: true; summary?: ExternalOrderDeliverySummary } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true };
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'deliverySummary non valido.' };
  }
  const secretFinding = findForbiddenSecretInPayload(raw);
  if (secretFinding) return { ok: false, error: secretFinding };

  const rec = raw as Record<string, unknown>;
  const dt = String(rec.deliveryType || '').trim().toUpperCase();
  if (!['CODE', 'LINK', 'CONFIRMATION', 'SHIPMENT_TRACKING'].includes(dt)) {
    return { ok: false, error: 'deliveryType non valido.' };
  }
  const summary: ExternalOrderDeliverySummary = {
    deliveryType: dt as ExternalOrderDeliverySummary['deliveryType'],
    deliveredAt: nowIso,
  };
  if (rec.referenceNote !== undefined) {
    const note = String(rec.referenceNote).trim().slice(0, 200);
    if (note) summary.referenceNote = note;
  }
  return { ok: true, summary };
}

/**
 * Esegue una transizione di stato autoritativa server-side con commit atomico
 * (`updateTime` precondition + evento immutabile in `order_events`).
 */
export async function transitionExternalOrderState(params: {
  orderId: string;
  toState: ExternalOrderState;
  actor: OrderActor;
  reason?: string;
  paymentTxHash?: string;
  supplierId?: string;
  supplierRef?: string;
  refundRef?: string;
  deliverySummaryInput?: unknown;
  verifiedBlockchainOutcome?: VerifiedPaymentOutcome;
  idempotencyKey?: string;
  env: OrderManagerEnv;
  adapters?: ExternalOrderPersistenceAdapters;
  telegramFetchImpl?: TelegramFetchLike;
  userFetchImpl?: ConnectorFetchLike;
  nowMs?: number;
}): Promise<
  | { ok: true; order: ExternalOrderRecord; customerView: CustomerOrderView; event: OrderEventRecord }
  | { ok: false; status: number; code: string; error: string }
> {
  if (!isValidFirestoreDocId(params.orderId)) {
    return { ok: false, status: 400, code: 'INVALID_ORDER_ID', error: 'orderId non valido.' };
  }
  if (!EXTERNAL_ORDER_STATES.includes(params.toState)) {
    return { ok: false, status: 400, code: 'INVALID_TARGET_STATE', error: 'Stato destinazione non valido.' };
  }

  // Blocco inderogabile: nessuna conferma manuale di pagamento nemmeno da parte di un admin
  if (
    (params.toState === 'PAYMENT_DETECTED' || params.toState === 'PAYMENT_CONFIRMED') &&
    params.actor.type !== 'BLOCKCHAIN_MONITOR'
  ) {
    return {
      ok: false,
      status: 403,
      code: 'MANUAL_PAYMENT_CONFIRMATION_FORBIDDEN',
      error:
        'Solo la verifica on-chain della Fase 4 (BLOCKCHAIN_MONITOR) può impostare PAYMENT_DETECTED o PAYMENT_CONFIRMED.',
    };
  }

  const getOrder = params.adapters?.getOrderWithMeta || defaultGetOrderWithMeta;
  const updateOrder = params.adapters?.updateOrderAtomic || defaultUpdateOrderAtomic;

  const currentRes = await getOrder(params.orderId, params.env);
  if (currentRes.ok === false && 'error' in currentRes) {
    return { ok: false, status: currentRes.status, code: 'FIRESTORE_READ_ERROR', error: currentRes.error };
  }
  if (!currentRes.record) {
    return { ok: false, status: 404, code: 'ORDER_NOT_FOUND', error: 'Ordine esterno non trovato.' };
  }

  const { order: currentOrder, updateTime } = currentRes.record;
  if (!canTransitionExternalOrderState(currentOrder.status, params.toState)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_STATE_TRANSITION',
      error: `Transizione non consentita: ${currentOrder.status} -> ${params.toState}.`,
    };
  }

  const cleanReason = String(params.reason || '').trim().slice(0, 500);
  const nowIso = new Date(params.nowMs ?? Date.now()).toISOString();

  // Controlli per attore e stato destinazione
  if (params.toState === 'PAYMENT_DETECTED' || params.toState === 'PAYMENT_CONFIRMED') {
    const outcome = params.verifiedBlockchainOutcome;
    if (!outcome || outcome.record.orderId !== currentOrder.id) {
      return {
        ok: false,
        status: 403,
        code: 'BLOCKCHAIN_PROOF_REQUIRED',
        error: 'Esito verificato della Fase 4 mancante o non corrispondente all’ordine.',
      };
    }
    if (outcome.record.memoCode !== currentOrder.paymentMemoCode) {
      return {
        ok: false,
        status: 400,
        code: 'MEMO_MISMATCH',
        error: 'Il memo della transazione on-chain non coincide con quello dell’ordine.',
      };
    }
    if (params.toState === 'PAYMENT_CONFIRMED') {
      if (outcome.record.verificationStatus !== 'CONFIRMED') {
        return {
          ok: false,
          status: 409,
          code: 'PAYMENT_NOT_CONFIRMED_ONCHAIN',
          error: `Impossibile confermare l’ordine: stato verifica blockchain ${outcome.record.verificationStatus}.`,
        };
      }
      if (outcome.record.amountStroops !== currentOrder.amountStroopsExpected) {
        return {
          ok: false,
          status: 409,
          code: 'AMOUNT_STROOPS_MISMATCH',
          error: 'Importo in stroops on-chain diverso dall’importo bloccato dell’ordine.',
        };
      }
    }
  } else if (
    params.toState === 'PROCESSING' ||
    params.toState === 'SUPPLIER_PAID' ||
    params.toState === 'DELIVERED' ||
    params.toState === 'REFUNDED'
  ) {
    if (params.actor.type !== 'ADMIN' || !params.actor.isAdmin) {
      return {
        ok: false,
        status: 403,
        code: 'ADMIN_REQUIRED',
        error: `Solo un amministratore autorizzato può impostare lo stato ${params.toState}.`,
      };
    }
    if (params.toState === 'PROCESSING' && !currentOrder.paymentTxHash) {
      return {
        ok: false,
        status: 409,
        code: 'MISSING_CONFIRMED_TX',
        error: 'Impossibile avviare PROCESSING senza pagamento confermato on-chain.',
      };
    }
    if (params.toState === 'SUPPLIER_PAID' && !String(params.supplierRef || '').trim()) {
      return {
        ok: false,
        status: 400,
        code: 'SUPPLIER_REF_REQUIRED',
        error: 'supplierRef obbligatorio per passare a SUPPLIER_PAID (pagamento esterno tracciato).',
      };
    }
    if (params.toState === 'REFUNDED' && !String(params.refundRef || '').trim()) {
      return {
        ok: false,
        status: 400,
        code: 'REFUND_REF_REQUIRED',
        error: 'refundRef obbligatorio per attestare il rimborso manuale esterno (mai A2U).',
      };
    }
    if (params.toState === 'DELIVERED' && !cleanReason && !params.deliverySummaryInput) {
      return {
        ok: false,
        status: 400,
        code: 'DELIVERY_INFO_REQUIRED',
        error: 'Fornire deliverySummary o motivazione per completare DELIVERED.',
      };
    }
  } else if (params.toState === 'FAILED') {
    const allowedActor =
      (params.actor.type === 'ADMIN' && params.actor.isAdmin) || params.actor.type === 'SYSTEM';
    if (!allowedActor) {
      return { ok: false, status: 403, code: 'FORBIDDEN_ACTOR', error: 'Attore non autorizzato per FAILED.' };
    }
    if (!cleanReason) {
      return { ok: false, status: 400, code: 'REASON_REQUIRED', error: 'Motivazione obbligatoria per FAILED.' };
    }
  } else if (params.toState === 'REFUND_PENDING') {
    const allowedActor =
      (params.actor.type === 'ADMIN' && params.actor.isAdmin) ||
      params.actor.type === 'BLOCKCHAIN_MONITOR';
    if (!allowedActor) {
      return {
        ok: false,
        status: 403,
        code: 'FORBIDDEN_ACTOR',
        error: 'Attore non autorizzato per REFUND_PENDING.',
      };
    }
    if (!cleanReason) {
      return { ok: false, status: 400, code: 'REASON_REQUIRED', error: 'Motivazione obbligatoria per REFUND_PENDING.' };
    }
  }

  let deliverySummary = currentOrder.deliverySummary;
  if (params.toState === 'DELIVERED' && params.deliverySummaryInput !== undefined) {
    const dsRes = validateDeliverySummary(params.deliverySummaryInput, nowIso);
    if (dsRes.ok === false && 'error' in dsRes) {
      return { ok: false, status: 400, code: 'INVALID_DELIVERY_SUMMARY', error: dsRes.error };
    }
    if (dsRes.summary) deliverySummary = dsRes.summary;
  }

  const nextOrder: ExternalOrderRecord = {
    ...currentOrder,
    status: params.toState,
    updatedAt: nowIso,
    ...(params.paymentTxHash ? { paymentTxHash: params.paymentTxHash.toLowerCase() } : {}),
    ...(params.supplierId ? { supplierId: String(params.supplierId).trim().slice(0, 64) } : {}),
    ...(params.supplierRef ? { supplierRef: String(params.supplierRef).trim().slice(0, 128) } : {}),
    ...(params.refundRef ? { refundRef: String(params.refundRef).trim().slice(0, 128) } : {}),
    ...(params.toState === 'FAILED' ? { failureReason: cleanReason } : {}),
    ...(deliverySummary ? { deliverySummary } : {}),
  };

  const evtIdempotencyKey =
    params.idempotencyKey && isValidIdempotencyKey(params.idempotencyKey)
      ? params.idempotencyKey
      : `ord_tr:${currentOrder.id}:${currentOrder.status}:${params.toState}:${params.paymentTxHash?.slice(0, 16) || nowIso.replace(/[^0-9]/g, '')}`;

  const evtRes = buildAppendOnlyOrderEvent({
    id: buildOrderEventId(currentOrder.id, `${params.toState}_${evtIdempotencyKey.slice(-8)}`),
    orderId: currentOrder.id,
    eventType: `ORDER_STATE_${params.toState}`,
    fromState: currentOrder.status,
    toState: params.toState,
    actorType: params.actor.type,
    ...(params.actor.uid ? { actorUid: params.actor.uid } : {}),
    reason: cleanReason || `Transizione ${currentOrder.status} -> ${params.toState}`,
    correlationId: params.paymentTxHash || currentOrder.paymentMemoCode,
    idempotencyKey: evtIdempotencyKey,
    nowIso,
  });
  if (evtRes.ok === false && 'error' in evtRes) {
    return { ok: false, status: 400, code: 'EVENT_BUILD_FAILED', error: evtRes.error };
  }

  const commitRes = await updateOrder(nextOrder, updateTime, evtRes.record, params.env);
  if (commitRes.ok === false && 'error' in commitRes) {
    return {
      ok: false,
      status: commitRes.status,
      code: commitRes.conflict ? 'CONCURRENT_STATE_CONFLICT' : 'FIRESTORE_COMMIT_FAILED',
      error: commitRes.error,
    };
  }

  const safeNextOrder = stripEncryptedDeliveryFields(nextOrder);
  if (
    safeNextOrder.status === 'DELIVERED' ||
    safeNextOrder.status === 'FAILED' ||
    safeNextOrder.status === 'REFUND_PENDING' ||
    safeNextOrder.status === 'REFUNDED'
  ) {
    await notifyOrderLifecycleHooks({
      order: safeNextOrder,
      reason: cleanReason || undefined,
      idempotencyKey: `notif:${evtIdempotencyKey}`,
      env: params.env,
      telegramFetchImpl: params.telegramFetchImpl,
      userFetchImpl: params.userFetchImpl,
      nowMs: params.nowMs,
    });
  }

  return {
    ok: true,
    order: safeNextOrder,
    customerView: toCustomerOrderStatusView(safeNextOrder, params.env),
    event: evtRes.record,
  };
}

/**
 * Applica esclusivamente un esito verificato dalla Fase 4 (`piBlockchainMonitor.ts`)
 * alla macchina a 10 stati dell'ordine. Non accetta dati dichiarati dal client.
 */
export async function applyBlockchainVerificationToOrder(params: {
  orderId: string;
  outcome: VerifiedPaymentOutcome;
  env: OrderManagerEnv;
  adapters?: ExternalOrderPersistenceAdapters;
  telegramFetchImpl?: TelegramFetchLike;
  nowMs?: number;
}): Promise<
  | {
      ok: true;
      order: ExternalOrderRecord;
      customerView: CustomerOrderView;
      advanced: boolean;
      alreadyProcessed: boolean;
      verificationStatus: VerifiedPaymentOutcome['record']['verificationStatus'];
      adminNotified: boolean;
    }
  | { ok: false; status: number; code: string; error: string }
> {
  const { outcome } = params;
  if (outcome.record.orderId !== params.orderId) {
    return {
      ok: false,
      status: 400,
      code: 'ORDER_TX_MISMATCH',
      error: 'La transazione verificata su Horizon non appartiene a questo ordine.',
    };
  }

  const getOrder = params.adapters?.getOrderWithMeta || defaultGetOrderWithMeta;
  const currentRes = await getOrder(params.orderId, params.env);
  if (currentRes.ok === false && 'error' in currentRes) {
    return { ok: false, status: currentRes.status, code: 'FIRESTORE_READ_ERROR', error: currentRes.error };
  }
  if (!currentRes.record) {
    return { ok: false, status: 404, code: 'ORDER_NOT_FOUND', error: 'Ordine esterno non trovato.' };
  }

  let order = currentRes.record.order;
  const vStatus = outcome.record.verificationStatus;

  // Transazioni respinte / destinazione errata / duplicate non avanzano lo stato
  if (vStatus === 'REJECTED' || vStatus === 'INVALID_DESTINATION' || vStatus === 'DUPLICATE') {
    return {
      ok: true,
      order,
      customerView: toCustomerOrderStatusView(order, params.env),
      advanced: false,
      alreadyProcessed: outcome.idempotentDuplicate,
      verificationStatus: vStatus,
      adminNotified: false,
    };
  }

  // Se l'ordine è già confermato o in lavorazione, no-op idempotente
  if (
    order.status === 'PAYMENT_CONFIRMED' ||
    order.status === 'PROCESSING' ||
    order.status === 'SUPPLIER_PAID' ||
    order.status === 'DELIVERED' ||
    order.status === 'REFUND_PENDING' ||
    order.status === 'REFUNDED' ||
    order.status === 'FAILED'
  ) {
    return {
      ok: true,
      order,
      customerView: toCustomerOrderStatusView(order, params.env),
      advanced: false,
      alreadyProcessed: true,
      verificationStatus: vStatus,
      adminNotified: false,
    };
  }

  let advanced = false;

  if (order.status === 'AWAITING_PAYMENT') {
    const detectedRes = await transitionExternalOrderState({
      orderId: order.id,
      toState: 'PAYMENT_DETECTED',
      actor: { type: 'BLOCKCHAIN_MONITOR' },
      reason: `Pagamento rilevato su Horizon (${vStatus}).`,
      paymentTxHash: outcome.txHash,
      verifiedBlockchainOutcome: outcome,
      idempotencyKey: `bm_det:${order.id}:${outcome.txHash.slice(0, 24)}`,
      env: params.env,
      adapters: params.adapters,
      nowMs: params.nowMs,
    });
    if (detectedRes.ok === false && 'error' in detectedRes) {
      return detectedRes;
    }
    order = detectedRes.order;
    advanced = true;
  }

  let enteredConfirmed = false;
  if (order.status === 'PAYMENT_DETECTED' && vStatus === 'CONFIRMED') {
    const confirmedRes = await transitionExternalOrderState({
      orderId: order.id,
      toState: 'PAYMENT_CONFIRMED',
      actor: { type: 'BLOCKCHAIN_MONITOR' },
      reason: 'Pagamento confermato on-chain (destinatario, memo, importo esatto e conferme validi).',
      paymentTxHash: outcome.txHash,
      verifiedBlockchainOutcome: outcome,
      idempotencyKey: `bm_cnf:${order.id}:${outcome.txHash.slice(0, 24)}`,
      env: params.env,
      adapters: params.adapters,
      nowMs: params.nowMs,
    });
    if (confirmedRes.ok === false && 'error' in confirmedRes) {
      return confirmedRes;
    }
    order = confirmedRes.order;
    advanced = true;
    enteredConfirmed = true;
  }

  let adminNotified = false;
  if (enteredConfirmed && order.status === 'PAYMENT_CONFIRMED') {
    const hooks = await notifyOrderLifecycleHooks({
      order,
      idempotencyKey: `notif:${order.id}:PAYMENT_CONFIRMED`,
      env: params.env,
      telegramFetchImpl: params.telegramFetchImpl,
      nowMs: params.nowMs,
    });
    adminNotified = hooks.adminNotified;
  }

  return {
    ok: true,
    order,
    customerView: toCustomerOrderStatusView(order, params.env),
    advanced,
    alreadyProcessed: !advanced && outcome.idempotentDuplicate,
    verificationStatus: vStatus,
    adminNotified,
  };
}

/**
 * Trigger utente/admin read-only su Horizon per controllare un txHash contro l'ordine.
 * Verifica la proprietà dell'ordine e usa ESCLUSIVAMENTE i dati restituiti da Fase 4.
 */
export async function checkOrderPaymentOnHorizon(params: {
  orderId: string;
  txHash: unknown;
  actor: OrderActor;
  env: OrderManagerEnv;
  fetchImpl?: HorizonGetFetchLike;
  telegramFetchImpl?: TelegramFetchLike;
  monitorAdapters?: MonitorPersistenceAdapters;
  orderAdapters?: ExternalOrderPersistenceAdapters;
  persistMonitor?: boolean;
  nowMs?: number;
}): Promise<
  | {
      ok: true;
      order: ExternalOrderRecord;
      customerView: CustomerOrderView;
      advanced: boolean;
      alreadyProcessed: boolean;
      verificationStatus: VerifiedPaymentOutcome['record']['verificationStatus'];
      adminNotified: boolean;
      reason: string;
    }
  | { ok: false; status: number; code: string; error: string }
> {
  if (!isValidFirestoreDocId(params.orderId)) {
    return { ok: false, status: 400, code: 'INVALID_ORDER_ID', error: 'orderId non valido.' };
  }
  const getOrder = params.orderAdapters?.getOrderWithMeta || defaultGetOrderWithMeta;
  const orderRes = await getOrder(params.orderId, params.env);
  if (orderRes.ok === false && 'error' in orderRes) {
    return { ok: false, status: orderRes.status, code: 'FIRESTORE_READ_ERROR', error: orderRes.error };
  }
  if (!orderRes.record) {
    return { ok: false, status: 404, code: 'ORDER_NOT_FOUND', error: 'Ordine esterno non trovato.' };
  }

  const order = orderRes.record.order;
  if (!params.actor.isAdmin && order.userUid !== params.actor.uid) {
    return { ok: false, status: 403, code: 'ORDER_ACCESS_DENIED', error: 'Non hai accesso a questo ordine.' };
  }

  const verifyRes = await verifyTransactionOnHorizon({
    txHash: params.txHash,
    env: params.env,
    fetchImpl: params.fetchImpl,
    adapters: params.monitorAdapters,
    persist: params.persistMonitor !== false,
    nowIso: new Date(params.nowMs ?? Date.now()).toISOString(),
  });
  if (verifyRes.ok === false && 'error' in verifyRes) {
    return verifyRes;
  }

  const applied = await applyBlockchainVerificationToOrder({
    orderId: order.id,
    outcome: verifyRes.outcome,
    env: params.env,
    adapters: params.orderAdapters,
    telegramFetchImpl: params.telegramFetchImpl,
    nowMs: params.nowMs,
  });
  if (applied.ok === false && 'error' in applied) {
    return applied;
  }

  return {
    ok: true,
    ...applied,
    reason: verifyRes.outcome.reason,
  };
}

/**
 * Chiude atomicamente un ordine scaduto rimasto in AWAITING_PAYMENT senza pagamento confermato.
 */
export async function expireStaleAwaitingPaymentOrder(params: {
  orderId: string;
  actor: OrderActor;
  env: OrderManagerEnv;
  adapters?: ExternalOrderPersistenceAdapters;
  nowMs?: number;
}): Promise<
  | { ok: true; order: ExternalOrderRecord; customerView: CustomerOrderView; event: OrderEventRecord }
  | { ok: false; status: number; code: string; error: string }
> {
  const getOrder = params.adapters?.getOrderWithMeta || defaultGetOrderWithMeta;
  const orderRes = await getOrder(params.orderId, params.env);
  if (orderRes.ok === false && 'error' in orderRes) {
    return { ok: false, status: orderRes.status, code: 'FIRESTORE_READ_ERROR', error: orderRes.error };
  }
  if (!orderRes.record) {
    return { ok: false, status: 404, code: 'ORDER_NOT_FOUND', error: 'Ordine esterno non trovato.' };
  }
  const order = orderRes.record.order;
  if (order.status !== 'AWAITING_PAYMENT') {
    return {
      ok: false,
      status: 409,
      code: 'ORDER_NOT_EXPIRABLE',
      error: `L’ordine in stato ${order.status} non può essere marcato come scaduto.`,
    };
  }
  const nowMs = params.nowMs ?? Date.now();
  const expiresMs = Date.parse(order.expiresAt);
  if (Number.isFinite(expiresMs) && nowMs < expiresMs) {
    return {
      ok: false,
      status: 409,
      code: 'ORDER_NOT_EXPIRED_YET',
      error: 'L’ordine non è ancora scaduto.',
    };
  }

  return transitionExternalOrderState({
    orderId: order.id,
    toState: 'FAILED',
    actor: params.actor,
    reason: 'Ordine scaduto senza pagamento confermato on-chain.',
    idempotencyKey: `ord_exp:${order.id}`,
    env: params.env,
    adapters: params.adapters,
    nowMs,
  });
}

/**
 * Evasione atomica di un ordine già confermato on-chain (`PAYMENT_CONFIRMED`, `PROCESSING` o `SUPPLIER_PAID`)
 * con cifra AES-256-GCM del codice digitale, `supplierRef` tracciabile e registrazione completa
 * delle transizioni consentite (`PAYMENT_CONFIRMED -> PROCESSING -> SUPPLIER_PAID -> DELIVERED`)
 * in un unico commit atomico Firestore. Non salta mai alcuno stato della macchina a 10 stati.
 */
export async function fulfillConfirmedOrderWithCode(params: {
  orderId: string;
  deliveryCode: unknown;
  supplierRef?: unknown;
  supplierId?: unknown;
  deliveryType?: 'CODE' | 'LINK' | 'CONFIRMATION';
  referenceNote?: unknown;
  adminUid: string;
  idempotencyKey?: string;
  env: OrderManagerEnv;
  adapters?: ExternalOrderPersistenceAdapters;
  nowMs?: number;
}): Promise<
  | {
      ok: true;
      orderId: string;
      status: 'DELIVERED';
      deliveredAt: string;
      supplierRef: string;
      order: ExternalOrderRecord;
      customerView: CustomerOrderView;
      events: OrderEventRecord[];
    }
  | { ok: false; status: number; code: string; error: string }
> {
  if (!isValidFirestoreDocId(params.orderId)) {
    return { ok: false, status: 400, code: 'INVALID_ORDER_ID', error: 'orderId non valido.' };
  }
  const cleanAdminUid = String(params.adminUid || '').trim();
  if (!cleanAdminUid) {
    return { ok: false, status: 403, code: 'ADMIN_REQUIRED', error: 'Identità amministratore mancante.' };
  }

  const cleanCode = typeof params.deliveryCode === 'string' ? params.deliveryCode.trim() : '';
  if (!cleanCode || cleanCode.length > 512) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_DELIVERY_CODE',
      error: 'deliveryCode obbligatorio (1..512 caratteri).',
    };
  }
  const secretFinding = findForbiddenSecretInPayload({ deliveryCode: cleanCode });
  if (secretFinding) {
    return { ok: false, status: 400, code: 'FORBIDDEN_SECRET_CONTENT', error: secretFinding };
  }

  const deliveryType = String(params.deliveryType || 'CODE').trim().toUpperCase();
  if (!['CODE', 'LINK', 'CONFIRMATION'].includes(deliveryType)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_DELIVERY_TYPE',
      error: 'deliveryType non valido per consegna digitale (CODE, LINK o CONFIRMATION).',
    };
  }

  const getOrder = params.adapters?.getOrderWithMeta || defaultGetOrderWithMeta;
  const currentRes = await getOrder(params.orderId, params.env);
  if (currentRes.ok === false && 'error' in currentRes) {
    return { ok: false, status: currentRes.status, code: 'FIRESTORE_READ_ERROR', error: currentRes.error };
  }
  if (!currentRes.record) {
    return { ok: false, status: 404, code: 'ORDER_NOT_FOUND', error: 'Ordine esterno non trovato.' };
  }

  const { order: currentOrder, updateTime } = currentRes.record;
  if (
    currentOrder.status !== 'PAYMENT_CONFIRMED' &&
    currentOrder.status !== 'PROCESSING' &&
    currentOrder.status !== 'SUPPLIER_PAID'
  ) {
    return {
      ok: false,
      status: 409,
      code: 'INVALID_ORDER_STATE',
      error: `Impossibile consegnare un codice da stato ${currentOrder.status} (richiesto PAYMENT_CONFIRMED, PROCESSING o SUPPLIER_PAID).`,
    };
  }

  if (!currentOrder.paymentTxHash) {
    return {
      ok: false,
      status: 409,
      code: 'MISSING_CONFIRMED_TX',
      error: 'Impossibile evadere l’ordine senza pagamento confermato on-chain.',
    };
  }

  const inputSupplierRef = typeof params.supplierRef === 'string' ? params.supplierRef.trim() : '';
  const effectiveSupplierRef = inputSupplierRef || String(currentOrder.supplierRef || '').trim();
  if (!effectiveSupplierRef || effectiveSupplierRef.length > 128) {
    return {
      ok: false,
      status: 400,
      code: 'SUPPLIER_REF_REQUIRED',
      error: 'supplierRef tracciabile obbligatorio per completare SUPPLIER_PAID -> DELIVERED.',
    };
  }

  let encryptedCode: string;
  try {
    encryptedCode = encryptDeliveryCode(cleanCode, params.env);
  } catch (err: any) {
    if (err instanceof DeliveryCipherError) {
      return { ok: false, status: err.status, code: err.code, error: err.message };
    }
    return {
      ok: false,
      status: 503,
      code: 'DELIVERY_ENCRYPTION_FAILED',
      error: err?.message || 'Errore di cifratura codice consegna.',
    };
  }

  const transitionPath: Array<[ExternalOrderState, ExternalOrderState]> =
    currentOrder.status === 'PAYMENT_CONFIRMED'
      ? [
          ['PAYMENT_CONFIRMED', 'PROCESSING'],
          ['PROCESSING', 'SUPPLIER_PAID'],
          ['SUPPLIER_PAID', 'DELIVERED'],
        ]
      : currentOrder.status === 'PROCESSING'
        ? [
            ['PROCESSING', 'SUPPLIER_PAID'],
            ['SUPPLIER_PAID', 'DELIVERED'],
          ]
        : [['SUPPLIER_PAID', 'DELIVERED']];

  const nowIso = new Date(params.nowMs ?? Date.now()).toISOString();
  const baseKey =
    params.idempotencyKey && isValidIdempotencyKey(params.idempotencyKey)
      ? params.idempotencyKey
      : `fulfill:${currentOrder.id}:${nowIso.replace(/[^0-9]/g, '')}`;

  const events: OrderEventRecord[] = [];
  for (const [fromState, toState] of transitionPath) {
    if (!canTransitionExternalOrderState(fromState, toState)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_STATE_TRANSITION',
        error: `Transizione non consentita: ${fromState} -> ${toState}.`,
      };
    }
    const stepReason =
      toState === 'PROCESSING'
        ? 'Presa in carico ordine confermato per evasione esterna.'
        : toState === 'SUPPLIER_PAID'
          ? `Acquisto esterno registrato con riferimento ${effectiveSupplierRef}.`
          : 'Codice digitale cifrato AES-256-GCM consegnato al cliente.';

    const evtRes = buildAppendOnlyOrderEvent({
      id: buildOrderEventId(currentOrder.id, `fulfill_${toState}_${baseKey.slice(-8)}`),
      orderId: currentOrder.id,
      eventType: `ORDER_STATE_${toState}`,
      fromState,
      toState,
      actorType: 'ADMIN',
      actorUid: cleanAdminUid,
      reason: stepReason,
      correlationId: effectiveSupplierRef,
      idempotencyKey: `${baseKey}:${toState}`,
      nowIso,
    });
    if (evtRes.ok === false && 'error' in evtRes) {
      return { ok: false, status: 400, code: 'EVENT_BUILD_FAILED', error: evtRes.error };
    }
    events.push(evtRes.record);
  }

  const refNote =
    typeof params.referenceNote === 'string' && params.referenceNote.trim()
      ? params.referenceNote.trim().slice(0, 200)
      : 'Codice digitale disponibile in area ordini.';

  const cleanSupplierId =
    typeof params.supplierId === 'string' && params.supplierId.trim()
      ? params.supplierId.trim().slice(0, 64)
      : currentOrder.supplierId;

  const nextOrder: ExternalOrderRecord = {
    ...currentOrder,
    status: 'DELIVERED',
    ...(cleanSupplierId ? { supplierId: cleanSupplierId } : {}),
    supplierRef: effectiveSupplierRef.slice(0, 128),
    encryptedDeliveryCode: encryptedCode,
    deliveredAt: nowIso,
    deliveredByAdminUid: cleanAdminUid.slice(0, 128),
    deliverySummary: {
      deliveryType: deliveryType as ExternalOrderDeliverySummary['deliveryType'],
      referenceNote: refNote,
      deliveredAt: nowIso,
    },
    updatedAt: nowIso,
  };

  const commitFn = params.adapters?.updateOrderWithEventsAtomic || defaultUpdateOrderWithEventsAtomic;
  const commitRes = await commitFn(nextOrder, updateTime, events, params.env);
  if (commitRes.ok === false && 'error' in commitRes) {
    return {
      ok: false,
      status: commitRes.status,
      code: commitRes.conflict ? 'CONCURRENT_STATE_CONFLICT' : 'FIRESTORE_COMMIT_FAILED',
      error: commitRes.error,
    };
  }

  const safeOrder = stripEncryptedDeliveryFields(nextOrder);
  await notifyOrderLifecycleHooks({
    order: safeOrder,
    idempotencyKey: `notif:${baseKey}`,
    env: params.env,
    nowMs: params.nowMs,
  });

  return {
    ok: true,
    orderId: nextOrder.id,
    status: 'DELIVERED',
    deliveredAt: nowIso,
    supplierRef: nextOrder.supplierRef!,
    order: safeOrder,
    customerView: toCustomerOrderStatusView(safeOrder, params.env),
    events,
  };
}

export async function getExternalOrderForActor(params: {
  orderId: string;
  actor: OrderActor;
  env: OrderManagerEnv;
  adapters?: ExternalOrderPersistenceAdapters;
}): Promise<
  | {
      ok: true;
      order: ExternalOrderRecord;
      customerView: CustomerOrderView;
      deliveryCode: string | null;
      events: OrderEventRecord[];
      paymentInstructions: ExternalPaymentInstructions | null;
    }
  | { ok: false; status: number; code: string; error: string }
> {
  if (!isValidFirestoreDocId(params.orderId)) {
    return { ok: false, status: 400, code: 'INVALID_ORDER_ID', error: 'orderId non valido.' };
  }
  const getOrder = params.adapters?.getOrderWithMeta || defaultGetOrderWithMeta;
  const listEvents = params.adapters?.listEventsByOrder || defaultListEventsByOrder;

  const orderRes = await getOrder(params.orderId, params.env);
  if (orderRes.ok === false && 'error' in orderRes) {
    return { ok: false, status: orderRes.status, code: 'FIRESTORE_READ_ERROR', error: orderRes.error };
  }
  if (!orderRes.record) {
    return { ok: false, status: 404, code: 'ORDER_NOT_FOUND', error: 'Ordine esterno non trovato.' };
  }

  const rawOrder = orderRes.record.order;
  if (!params.actor.isAdmin && rawOrder.userUid !== params.actor.uid) {
    return { ok: false, status: 403, code: 'ORDER_ACCESS_DENIED', error: 'Non hai accesso a questo ordine.' };
  }

  let deliveryCode: string | null = null;
  if (
    rawOrder.status === 'DELIVERED' &&
    typeof rawOrder.encryptedDeliveryCode === 'string' &&
    rawOrder.encryptedDeliveryCode.trim().length > 0
  ) {
    try {
      deliveryCode = decryptDeliveryCode(rawOrder.encryptedDeliveryCode, params.env);
    } catch (err: any) {
      if (err instanceof DeliveryCipherError) {
        return { ok: false, status: err.status, code: err.code, error: err.message };
      }
      return {
        ok: false,
        status: 500,
        code: 'DELIVERY_DECRYPTION_FAILED',
        error: 'Impossibile decifrare il codice di consegna.',
      };
    }
  }

  const eventsRes = await listEvents(rawOrder.id, 50, params.env);
  if (eventsRes.ok === false && 'error' in eventsRes) {
    return { ok: false, status: eventsRes.status, code: 'FIRESTORE_READ_ERROR', error: eventsRes.error };
  }

  const safeOrder = stripEncryptedDeliveryFields(rawOrder);
  return {
    ok: true,
    order: safeOrder,
    customerView: toCustomerOrderStatusView(safeOrder, params.env),
    deliveryCode,
    events: eventsRes.events,
    paymentInstructions:
      safeOrder.status === 'AWAITING_PAYMENT' ? buildReceiveInstructionsFromOrder(safeOrder, params.env) : null,
  };
}

export async function listExternalOrdersForUser(params: {
  userUid: string;
  limit?: number;
  env: OrderManagerEnv;
  adapters?: ExternalOrderPersistenceAdapters;
}): Promise<
  | { ok: true; orders: CustomerOrderView[] }
  | { ok: false; status: number; code: string; error: string }
> {
  if (!params.userUid || !params.userUid.trim()) {
    return { ok: false, status: 401, code: 'AUTH_REQUIRED', error: 'Autenticazione richiesta.' };
  }
  const listFn = params.adapters?.listOrdersByUser || defaultListOrdersByUser;
  const boundedLimit = Math.max(1, Math.min(50, Math.floor(Number(params.limit) || 20)));
  const res = await listFn(params.userUid, boundedLimit, params.env);
  if (res.ok === false && 'error' in res) {
    return { ok: false, status: res.status, code: 'FIRESTORE_READ_ERROR', error: res.error };
  }
  return {
    ok: true,
    orders: res.orders.map((o) => toCustomerOrderStatusView(o, params.env)),
  };
}

export type PiPlatformFetchLike = (
  url: string,
  init?: { method?: string; headers?: Record<string, string> }
) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}>;

/**
 * Ponte server-authoritative tra `Pi.createPayment` (Wallet 1 dell'App) e `external_orders`.
 * Interroga direttamente `https://api.minepi.com/v2/payments/:paymentId` con `PI_API_KEY`,
 * verifica importo esatto, completamento on-chain e binding con `orderId`, poi registra
 * atomicamente `PAYMENT_CONFIRMED` e notifica l'Admin (Telegram + audit).
 */
export async function confirmExternalOrderWithPiSdkPayment(params: {
  orderId: string;
  paymentId: unknown;
  actor: OrderActor;
  env: OrderManagerEnv;
  fetchImpl?: PiPlatformFetchLike;
  adapters?: ExternalOrderPersistenceAdapters;
  telegramFetchImpl?: TelegramFetchLike;
  nowMs?: number;
}): Promise<
  | {
      ok: true;
      order: ExternalOrderRecord;
      customerView: CustomerOrderView;
      alreadyProcessed: boolean;
      advanced: boolean;
      adminNotified: boolean;
      piSdkPaymentId: string;
      txId: string;
    }
  | { ok: false; status: number; code: string; error: string }
> {
  if (!isValidFirestoreDocId(params.orderId)) {
    return { ok: false, status: 400, code: 'INVALID_ORDER_ID', error: 'orderId non valido.' };
  }
  const cleanPaymentId = typeof params.paymentId === 'string' ? params.paymentId.trim() : '';
  if (!/^[a-zA-Z0-9_-]{6,128}$/.test(cleanPaymentId)) {
    return { ok: false, status: 400, code: 'INVALID_PI_PAYMENT_ID', error: 'paymentId Pi SDK non valido.' };
  }

  const piApiKey = typeof params.env.PI_API_KEY === 'string' ? params.env.PI_API_KEY.trim() : '';
  if (!piApiKey || piApiKey === 'MY_PI_API_KEY' || piApiKey === 'PLACEHOLDER') {
    return {
      ok: false,
      status: 503,
      code: 'PI_API_KEY_NOT_CONFIGURED',
      error: 'PI_API_KEY non configurata lato server: verifica pagamento Pi SDK bloccata (fail-closed).',
    };
  }

  const getOrder = params.adapters?.getOrderWithMeta || defaultGetOrderWithMeta;
  const orderRes = await getOrder(params.orderId, params.env);
  if (orderRes.ok === false && 'error' in orderRes) {
    return { ok: false, status: orderRes.status, code: 'FIRESTORE_READ_ERROR', error: orderRes.error };
  }
  if (!orderRes.record) {
    return { ok: false, status: 404, code: 'ORDER_NOT_FOUND', error: 'Ordine esterno non trovato.' };
  }

  const { order: currentOrder, updateTime } = orderRes.record;
  if (!params.actor.isAdmin && currentOrder.userUid !== params.actor.uid) {
    return { ok: false, status: 403, code: 'ORDER_ACCESS_DENIED', error: 'Non hai accesso a questo ordine.' };
  }

  if (
    currentOrder.status !== 'AWAITING_PAYMENT' &&
    currentOrder.piSdkPaymentId === cleanPaymentId
  ) {
    return {
      ok: true,
      order: stripEncryptedDeliveryFields(currentOrder),
      customerView: toCustomerOrderStatusView(currentOrder, params.env),
      alreadyProcessed: true,
      advanced: false,
      adminNotified: false,
      piSdkPaymentId: cleanPaymentId,
      txId: currentOrder.paymentTxHash || '',
    };
  }

  if (currentOrder.status !== 'AWAITING_PAYMENT') {
    return {
      ok: false,
      status: 409,
      code: 'INVALID_ORDER_STATE',
      error: `Ordine in stato ${currentOrder.status}: conferma Pi SDK non applicabile.`,
    };
  }

  const nowMs = params.nowMs ?? Date.now();
  const expiresMs = Date.parse(currentOrder.expiresAt);
  if (Number.isFinite(expiresMs) && nowMs > expiresMs) {
    return {
      ok: false,
      status: 409,
      code: 'ORDER_EXPIRED',
      error: 'Ordine scaduto: crea un nuovo ordine aggiornato.',
    };
  }

  const fetchFn: PiPlatformFetchLike =
    params.fetchImpl ||
    (async (url, init) => {
      try {
        return (await fetch(url, {
          ...init,
          redirect: 'error',
          signal: AbortSignal.timeout(10_000),
        })) as { ok: boolean; status: number; json: () => Promise<unknown> };
      } catch (err) {
        throw err instanceof Error ? err : new Error(String(err));
      }
    });

  let upstreamRes: { ok: boolean; status: number; json: () => Promise<unknown> };
  try {
    upstreamRes = await fetchFn(
      `https://api.minepi.com/v2/payments/${encodeURIComponent(cleanPaymentId)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Key ${piApiKey}`,
        },
      }
    );
  } catch (err: any) {
    return {
      ok: false,
      status: 502,
      code: 'PI_API_UNREACHABLE',
      error: err?.message || 'Impossibile contattare api.minepi.com per verificare il pagamento.',
    };
  }

  if (!upstreamRes.ok) {
    return {
      ok: false,
      status: upstreamRes.status === 404 ? 404 : 502,
      code: 'PI_PAYMENT_VERIFICATION_FAILED',
      error: `Verifica pagamento Pi rifiutata da api.minepi.com (HTTP ${upstreamRes.status}).`,
    };
  }

  const piPayment = (await upstreamRes.json().catch(() => null)) as {
    identifier?: string;
    amount?: number | string;
    memo?: string;
    metadata?: Record<string, unknown>;
    status?: {
      developer_approved?: boolean;
      transaction_verified?: boolean;
      developer_completed?: boolean;
      cancelled?: boolean;
      user_cancelled?: boolean;
    };
    transaction?: {
      txid?: string;
      verified?: boolean;
    } | null;
  } | null;

  if (!piPayment || String(piPayment.identifier || '').trim() !== cleanPaymentId) {
    return {
      ok: false,
      status: 502,
      code: 'PI_PAYMENT_PAYLOAD_INVALID',
      error: 'Risposta api.minepi.com non coerente con il paymentId richiesto.',
    };
  }

  if (piPayment.status?.cancelled || piPayment.status?.user_cancelled) {
    return {
      ok: false,
      status: 409,
      code: 'PI_PAYMENT_CANCELLED',
      error: 'Il pagamento Pi risultava annullato.',
    };
  }

  if (
    piPayment.status?.transaction_verified !== true ||
    piPayment.status?.developer_completed !== true
  ) {
    return {
      ok: false,
      status: 409,
      code: 'PI_PAYMENT_NOT_COMPLETED',
      error: 'Pagamento Pi non ancora completato e verificato su api.minepi.com.',
    };
  }

  const rawTxid = typeof piPayment.transaction?.txid === 'string' ? piPayment.transaction.txid.trim() : '';
  if (!/^[a-zA-Z0-9_-]{12,128}$/.test(rawTxid)) {
    return {
      ok: false,
      status: 409,
      code: 'PI_PAYMENT_MISSING_TXID',
      error: 'txid Pi non ancora presente nella transazione verificata.',
    };
  }

  // Verifica vincolo ordine-pagamento per prevenire replay tra ordini diversi
  const metaOrderId =
    piPayment.metadata && typeof piPayment.metadata.externalOrderId === 'string'
      ? piPayment.metadata.externalOrderId.trim()
      : '';
  const memoMatchesOrder =
    typeof piPayment.memo === 'string' && piPayment.memo.includes(currentOrder.paymentMemoCode);
  if (metaOrderId !== currentOrder.id && !memoMatchesOrder) {
    return {
      ok: false,
      status: 409,
      code: 'PI_PAYMENT_ORDER_MISMATCH',
      error: 'Il pagamento Pi verificato non corrisponde a questo ordine (metadata/memo mismatch).',
    };
  }

  const paidNum = Number(piPayment.amount);
  const normalizedPaid = Number.isFinite(paidNum) ? paidNum.toFixed(7).replace(/\.?0+$/, '') : '';
  const paidStroops = parsePiAmountToStroops(normalizedPaid);
  if (paidStroops.ok === false && 'error' in paidStroops) {
    return {
      ok: false,
      status: 409,
      code: 'PI_PAYMENT_INVALID_AMOUNT',
      error: 'Importo restituito da api.minepi.com non valido.',
    };
  }

  if (paidStroops.stroopsString !== currentOrder.amountStroopsExpected) {
    return {
      ok: false,
      status: 409,
      code: 'AMOUNT_STROOPS_MISMATCH',
      error: `Importo pagato (${paidStroops.amountPi} Pi) diverso dall'importo atteso (${currentOrder.amountPiExpected} Pi).`,
    };
  }

  const nowIso = new Date(nowMs).toISOString();
  const normalizedTxId = rawTxid.toLowerCase();

  const nextOrder: ExternalOrderRecord = {
    ...currentOrder,
    status: 'PAYMENT_CONFIRMED',
    paymentChannel: 'PI_SDK_APP_WALLET',
    accountingWallet: 'WALLET_1_APP',
    piSdkPaymentId: cleanPaymentId,
    paymentTxHash: normalizedTxId,
    updatedAt: nowIso,
  };

  const detectedEvtRes = buildAppendOnlyOrderEvent({
    id: buildOrderEventId(currentOrder.id, `pisdk_det_${cleanPaymentId.slice(-8)}`),
    orderId: currentOrder.id,
    eventType: 'ORDER_STATE_PAYMENT_DETECTED',
    fromState: 'AWAITING_PAYMENT',
    toState: 'PAYMENT_DETECTED',
    actorType: 'SYSTEM',
    reason: 'Pagamento Pi SDK rilevato su api.minepi.com (App Wallet 1).',
    correlationId: cleanPaymentId,
    idempotencyKey: `pisdk_det:${currentOrder.id}:${cleanPaymentId}`,
    nowIso,
  });
  if (detectedEvtRes.ok === false && 'error' in detectedEvtRes) {
    return { ok: false, status: 400, code: 'EVENT_BUILD_FAILED', error: detectedEvtRes.error };
  }

  const confirmedEvtRes = buildAppendOnlyOrderEvent({
    id: buildOrderEventId(currentOrder.id, `pisdk_cnf_${cleanPaymentId.slice(-8)}`),
    orderId: currentOrder.id,
    eventType: 'ORDER_STATE_PAYMENT_CONFIRMED',
    fromState: 'PAYMENT_DETECTED',
    toState: 'PAYMENT_CONFIRMED',
    actorType: 'SYSTEM',
    reason: 'Pagamento Pi SDK verificato con transaction_verified + developer_completed (App Wallet 1).',
    correlationId: normalizedTxId,
    idempotencyKey: `pisdk_cnf:${currentOrder.id}:${cleanPaymentId}`,
    nowIso,
  });
  if (confirmedEvtRes.ok === false && 'error' in confirmedEvtRes) {
    return { ok: false, status: 400, code: 'EVENT_BUILD_FAILED', error: confirmedEvtRes.error };
  }

  const commitFn = params.adapters?.updateOrderWithEventsAtomic || defaultUpdateOrderWithEventsAtomic;
  const commitRes = await commitFn(
    nextOrder,
    updateTime,
    [detectedEvtRes.record, confirmedEvtRes.record],
    params.env
  );
  if (commitRes.ok === false && 'error' in commitRes) {
    return {
      ok: false,
      status: commitRes.status,
      code: commitRes.conflict ? 'CONCURRENT_STATE_CONFLICT' : 'FIRESTORE_COMMIT_FAILED',
      error: commitRes.error,
    };
  }

  const safeOrder = stripEncryptedDeliveryFields(nextOrder);
  const hooks = await notifyOrderLifecycleHooks({
    order: safeOrder,
    idempotencyKey: `notif:${safeOrder.id}:PAYMENT_CONFIRMED`,
    env: params.env,
    telegramFetchImpl: params.telegramFetchImpl,
    nowMs,
  });

  return {
    ok: true,
    order: safeOrder,
    customerView: toCustomerOrderStatusView(safeOrder, params.env),
    alreadyProcessed: false,
    advanced: true,
    adminNotified: hooks.adminNotified,
    piSdkPaymentId: cleanPaymentId,
    txId: normalizedTxId,
  };
}

export interface ExternalAccountingSummary {
  totalOrders: number;
  wallet1AppCount: number;
  wallet1AppConfirmedPi: number;
  wallet2ExternalCount: number;
  wallet2ExternalConfirmedPi: number;
  awaitingPaymentCount: number;
  readyToFulfillCount: number;
  deliveredCount: number;
  refundPendingCount: number;
  pendingTransferWallet1ToWallet2Pi: number;
  fulfilledWallet1Pi: number;
}

export interface AdminExternalOrderEntry {
  order: ExternalOrderRecord;
  customerView: CustomerOrderView;
}

function defaultListAllOrders(
  limit: number,
  env: OrderManagerEnv
): Promise<{ ok: true; orders: ExternalOrderRecord[] } | { ok: false; status: number; error: string }> {
  return queryMarketplaceDocumentsByField({
    callerFlow: 'EXTERNAL',
    collection: MARKETPLACE_COLLECTIONS.externalOrders,
    fieldPath: 'flow',
    value: 'EXTERNAL',
    limit: Math.max(1, Math.min(100, limit)),
    env,
  }).then((res) => {
    if (res.ok === false && 'error' in res) {
      return { ok: false, status: res.status, error: res.error };
    }
    const orders = (res.documents as unknown as ExternalOrderRecord[]).sort((a, b) =>
      String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    );
    return { ok: true, orders };
  });
}

function roundPiAccounting(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export async function listExternalOrdersForAdmin(params: {
  limit?: number;
  env: OrderManagerEnv;
  adapters?: ExternalOrderPersistenceAdapters;
}): Promise<
  | {
      ok: true;
      orders: AdminExternalOrderEntry[];
      accountingSummary: ExternalAccountingSummary;
    }
  | { ok: false; status: number; code: string; error: string }
> {
  const listFn = params.adapters?.listAllOrders || defaultListAllOrders;
  const boundedLimit = Math.max(1, Math.min(100, Math.floor(Number(params.limit) || 50)));
  const res = await listFn(boundedLimit, params.env);
  if (res.ok === false && 'error' in res) {
    return { ok: false, status: res.status, code: 'FIRESTORE_READ_ERROR', error: res.error };
  }

  let wallet1AppCount = 0;
  let wallet1AppConfirmedPi = 0;
  let wallet2ExternalCount = 0;
  let wallet2ExternalConfirmedPi = 0;
  let awaitingPaymentCount = 0;
  let readyToFulfillCount = 0;
  let deliveredCount = 0;
  let refundPendingCount = 0;
  let pendingTransferWallet1ToWallet2Pi = 0;
  let fulfilledWallet1Pi = 0;

  const entries: AdminExternalOrderEntry[] = res.orders.map((raw) => {
    const safe = stripEncryptedDeliveryFields(raw);
    const wallet: ExternalAccountingWallet =
      safe.accountingWallet ||
      (safe.paymentChannel === 'PI_SDK_APP_WALLET' ? 'WALLET_1_APP' : 'WALLET_2_EXTERNAL');
    const isConfirmedPaid =
      safe.status === 'PAYMENT_CONFIRMED' ||
      safe.status === 'PROCESSING' ||
      safe.status === 'SUPPLIER_PAID' ||
      safe.status === 'DELIVERED';

    if (wallet === 'WALLET_1_APP') {
      wallet1AppCount++;
      if (isConfirmedPaid) {
        wallet1AppConfirmedPi += Number(safe.amountPiExpected) || 0;
        if (safe.status === 'PAYMENT_CONFIRMED' || safe.status === 'PROCESSING') {
          pendingTransferWallet1ToWallet2Pi += Number(safe.amountPiExpected) || 0;
        } else if (safe.status === 'SUPPLIER_PAID' || safe.status === 'DELIVERED') {
          fulfilledWallet1Pi += Number(safe.amountPiExpected) || 0;
        }
      }
    } else {
      wallet2ExternalCount++;
      if (isConfirmedPaid) {
        wallet2ExternalConfirmedPi += Number(safe.amountPiExpected) || 0;
      }
    }

    if (safe.status === 'AWAITING_PAYMENT' || safe.status === 'CREATED') {
      awaitingPaymentCount++;
    } else if (
      safe.status === 'PAYMENT_CONFIRMED' ||
      safe.status === 'PROCESSING' ||
      safe.status === 'SUPPLIER_PAID'
    ) {
      readyToFulfillCount++;
    } else if (safe.status === 'DELIVERED') {
      deliveredCount++;
    } else if (safe.status === 'REFUND_PENDING') {
      refundPendingCount++;
    }

    return {
      order: safe,
      customerView: toCustomerOrderStatusView(safe, params.env),
    };
  });

  return {
    ok: true,
    orders: entries,
    accountingSummary: {
      totalOrders: entries.length,
      wallet1AppCount,
      wallet1AppConfirmedPi: roundPiAccounting(wallet1AppConfirmedPi),
      wallet2ExternalCount,
      wallet2ExternalConfirmedPi: roundPiAccounting(wallet2ExternalConfirmedPi),
      awaitingPaymentCount,
      readyToFulfillCount,
      deliveredCount,
      refundPendingCount,
      pendingTransferWallet1ToWallet2Pi: roundPiAccounting(pendingTransferWallet1ToWallet2Pi),
      fulfilledWallet1Pi: roundPiAccounting(fulfilledWallet1Pi),
    },
  };
}
