/**
 * Supplier Connector (Fase 6 — Opzione A: Adapter HTTPS configurabile + Registrazione Manuale Admin).
 *
 * VINCOLI DI SICUREZZA:
 *  - Isolato al solo flusso EXTERNAL (`a2uAllowed: false`, mai Pi SDK A2U verso fornitori commerciali).
 *  - Adapter generico configurabile via env con supporto Bearer / Basic (es. Bitrefill) / OAuth2 (es. Reloadly) e anti-SSRF.
 *  - Fail-closed (503) in modalità `api` se URL/allowlist/credenziali non sono configurati.
 *  - Rispetta la macchina a 10 stati senza saltare passaggi (`PAYMENT_CONFIRMED -> PROCESSING -> SUPPLIER_PAID -> DELIVERED`).
 *  - Se il fornitore restituisce un codice digitale, cifra subito con `encryptDeliveryCode` (AES-256-GCM) e non espone mai ciphertext.
 */

import crypto from 'node:crypto';
import {
  findForbiddenSecretInPayload,
  isValidFirestoreDocId,
  isValidIdempotencyKey,
} from './accessGuard';
import {
  normalizeConnectorAuthMode,
  postToConfiguredConnector,
  validateConnectorHttpConfig,
  type ConnectorAuthMode,
  type ConnectorFetchLike,
  type ConnectorHttpConfig,
} from './connectorHttp';
import { encryptDeliveryCode, DeliveryCipherError, type DeliveryCipherEnv } from './deliveryCipher';
import {
  buildAppendOnlyOrderEvent,
  commitMarketplaceTransaction,
  getMarketplaceDocumentWithMeta,
  queryMarketplaceDocumentsByField,
  type MarketplaceAtomicWriteOp,
  type MarketplaceDbEnv,
} from './firestoreSchema';
import {
  deriveDeliveryDocId,
} from './deliveryManager';
import {
  notifyOrderLifecycleHooks,
  type NotificationServiceEnv,
} from './notificationService';
import type { TelegramFetchLike } from './adminNotifier';
import {
  MARKETPLACE_COLLECTIONS,
  type DeliveryRecord,
  type ExternalOrderRecord,
  type ExternalOrderState,
  type ExternalRequestRecord,
  type OrderEventRecord,
  type SupplierTransactionRecord,
} from './types';

export interface SupplierConnectorEnv extends MarketplaceDbEnv, DeliveryCipherEnv, NotificationServiceEnv {
  SUPPLIER_CONNECTOR_PROVIDER?: string;
  SUPPLIER_CONNECTOR_API_URL?: string;
  SUPPLIER_CONNECTOR_AUTH_MODE?: string;
  SUPPLIER_CONNECTOR_API_KEY?: string;
  SUPPLIER_CONNECTOR_API_SECRET?: string;
  SUPPLIER_CONNECTOR_OAUTH_TOKEN_URL?: string;
  SUPPLIER_CONNECTOR_OAUTH_CLIENT_ID?: string;
  SUPPLIER_CONNECTOR_OAUTH_CLIENT_SECRET?: string;
  SUPPLIER_CONNECTOR_OAUTH_AUDIENCE?: string;
  SUPPLIER_CONNECTOR_OAUTH_SCOPE?: string;
  CONNECTOR_ALLOWED_HOSTS?: string;
}

export interface SupplierConnectorStatus {
  flow: 'EXTERNAL';
  configured: boolean;
  apiConfigured: boolean;
  manualAssistedSupported: true;
  provider: string;
  authMode: ConnectorAuthMode | 'invalid';
  failClosed: true;
  a2uAllowed: false;
  supportedAuthModes: readonly ConnectorAuthMode[];
}

export interface SupplierConnectorPersistenceAdapters {
  getOrderWithMeta?: (
    orderId: string,
    env: SupplierConnectorEnv
  ) => Promise<{ ok: true; record: { order: ExternalOrderRecord; updateTime: string } | null } | { ok: false; status: number; error: string }>;
  listSupplierTransactionsByOrder?: (
    orderId: string,
    env: SupplierConnectorEnv
  ) => Promise<{ ok: true; items: SupplierTransactionRecord[] } | { ok: false; status: number; error: string }>;
  commitSupplierAtomic?: (params: {
    supplierTx: SupplierTransactionRecord;
    requestRecord: ExternalRequestRecord;
    deliveryRecord?: DeliveryRecord;
    updatedOrder?: { order: ExternalOrderRecord; expectedUpdateTime: string };
    events: OrderEventRecord[];
    env: SupplierConnectorEnv;
  }) => Promise<{ ok: true } | { ok: false; status: number; conflict?: boolean; error: string }>;
}

const ALLOWED_SUPPLIER_EXECUTION_MODES = new Set(['api', 'manual']);
const ALLOWED_SUPPLIER_STATUSES = new Set<SupplierTransactionRecord['status']>([
  'PENDING',
  'SUBMITTED',
  'PAID',
  'CONFIRMED',
  'FAILED',
  'MANUAL_REQUIRED',
]);
const FORBIDDEN_A2U_PAYMENT_METHODS = ['pi_a2u', 'a2u', 'pi_sdk', 'app_to_user'];

function buildSupplierHttpConfig(env: SupplierConnectorEnv): {
  ok: true;
  config: ConnectorHttpConfig;
} | { ok: false; status: number; code: string; error: string } {
  const authMode = normalizeConnectorAuthMode(env.SUPPLIER_CONNECTOR_AUTH_MODE);
  if (!authMode) {
    return {
      ok: false,
      status: 503,
      code: 'SUPPLIER_AUTH_MODE_INVALID',
      error: 'SUPPLIER_CONNECTOR_AUTH_MODE non valido (attesi bearer, basic o oauth2).',
    };
  }
  const providerName = String(env.SUPPLIER_CONNECTOR_PROVIDER || 'generic_supplier').trim().slice(0, 48) || 'generic_supplier';
  return {
    ok: true,
    config: {
      providerName,
      apiUrl: String(env.SUPPLIER_CONNECTOR_API_URL || '').trim(),
      authMode,
      apiKey: env.SUPPLIER_CONNECTOR_API_KEY,
      apiSecret: env.SUPPLIER_CONNECTOR_API_SECRET,
      oauthTokenUrl: env.SUPPLIER_CONNECTOR_OAUTH_TOKEN_URL,
      oauthClientId: env.SUPPLIER_CONNECTOR_OAUTH_CLIENT_ID,
      oauthClientSecret: env.SUPPLIER_CONNECTOR_OAUTH_CLIENT_SECRET,
      oauthAudience: env.SUPPLIER_CONNECTOR_OAUTH_AUDIENCE,
      oauthScope: env.SUPPLIER_CONNECTOR_OAUTH_SCOPE,
      allowedHostsCsv: env.CONNECTOR_ALLOWED_HOSTS,
    },
  };
}

export function getSupplierConnectorStatus(env: SupplierConnectorEnv = {}): SupplierConnectorStatus {
  const authMode = normalizeConnectorAuthMode(env.SUPPLIER_CONNECTOR_AUTH_MODE) || 'invalid';
  const provider = String(env.SUPPLIER_CONNECTOR_PROVIDER || 'generic_supplier').trim().slice(0, 48) || 'generic_supplier';
  const built = buildSupplierHttpConfig(env);
  const apiConfigured = built.ok ? validateConnectorHttpConfig(built.config).ok : false;

  return {
    flow: 'EXTERNAL',
    configured: apiConfigured,
    apiConfigured,
    manualAssistedSupported: true,
    provider,
    authMode,
    failClosed: true,
    a2uAllowed: false,
    supportedAuthModes: ['bearer', 'basic', 'oauth2'],
  };
}

function deriveSupplierTxDocId(orderId: string, idempotencyKey: string): string {
  const digest = crypto.createHash('sha256').update(`${orderId}|supplier|${idempotencyKey}`).digest('hex').slice(0, 24);
  return `supp_${digest}`;
}

function deriveSupplierReqDocId(orderId: string, idempotencyKey: string): string {
  const digest = crypto.createHash('sha256').update(`${orderId}|req_supp|${idempotencyKey}`).digest('hex').slice(0, 24);
  return `req_${digest}`;
}

function deriveSupplierEventDocId(orderId: string, stepKey: string, idempotencyKey: string): string {
  const digest = crypto.createHash('sha256').update(`${orderId}|${stepKey}|${idempotencyKey}`).digest('hex').slice(0, 20);
  return `evt_${digest}`;
}

function stripOrderCiphertext(order: ExternalOrderRecord): ExternalOrderRecord {
  const { encryptedDeliveryCode: _hidden, ...safe } = order;
  return safe;
}

async function defaultGetOrderWithMeta(
  orderId: string,
  env: SupplierConnectorEnv
): Promise<{ ok: true; record: { order: ExternalOrderRecord; updateTime: string } | null } | { ok: false; status: number; error: string }> {
  const res = await getMarketplaceDocumentWithMeta({
    callerFlow: 'EXTERNAL',
    collection: MARKETPLACE_COLLECTIONS.externalOrders,
    docId: orderId,
    env,
  });
  if (res.ok === false && 'error' in res) return res;
  if (!res.exists || !res.data || !res.updateTime) return { ok: true, record: null };
  return {
    ok: true,
    record: {
      order: res.data as unknown as ExternalOrderRecord,
      updateTime: res.updateTime,
    },
  };
}

async function defaultListSupplierTransactionsByOrder(
  orderId: string,
  env: SupplierConnectorEnv
): Promise<{ ok: true; items: SupplierTransactionRecord[] } | { ok: false; status: number; error: string }> {
  const res = await queryMarketplaceDocumentsByField({
    callerFlow: 'EXTERNAL',
    collection: MARKETPLACE_COLLECTIONS.supplierTransactions,
    fieldPath: 'orderId',
    value: orderId,
    limit: 20,
    env,
  });
  if (res.ok === false && 'error' in res) return res;
  return { ok: true, items: res.documents as unknown as SupplierTransactionRecord[] };
}

async function defaultCommitSupplierAtomic(params: {
  supplierTx: SupplierTransactionRecord;
  requestRecord: ExternalRequestRecord;
  deliveryRecord?: DeliveryRecord;
  updatedOrder?: { order: ExternalOrderRecord; expectedUpdateTime: string };
  events: OrderEventRecord[];
  env: SupplierConnectorEnv;
}): Promise<{ ok: true } | { ok: false; status: number; conflict?: boolean; error: string }> {
  const writes: MarketplaceAtomicWriteOp[] = [
    {
      type: 'createIfAbsent',
      callerFlow: 'EXTERNAL',
      collection: MARKETPLACE_COLLECTIONS.supplierTransactions,
      docId: params.supplierTx.id,
      data: params.supplierTx as unknown as Record<string, unknown>,
    },
    {
      type: 'createIfAbsent',
      callerFlow: 'EXTERNAL',
      collection: MARKETPLACE_COLLECTIONS.externalRequests,
      docId: params.requestRecord.id,
      data: params.requestRecord as unknown as Record<string, unknown>,
    },
    ...params.events.map((evt) => ({
      type: 'createIfAbsent' as const,
      callerFlow: 'EXTERNAL' as const,
      collection: MARKETPLACE_COLLECTIONS.orderEvents,
      docId: evt.id,
      data: evt as unknown as Record<string, unknown>,
    })),
  ];

  if (params.deliveryRecord) {
    writes.push({
      type: 'createIfAbsent',
      callerFlow: 'EXTERNAL',
      collection: MARKETPLACE_COLLECTIONS.deliveries,
      docId: params.deliveryRecord.id,
      data: params.deliveryRecord as unknown as Record<string, unknown>,
    });
  }

  if (params.updatedOrder) {
    writes.push({
      type: 'updateIfVersion',
      callerFlow: 'EXTERNAL',
      collection: MARKETPLACE_COLLECTIONS.externalOrders,
      docId: params.updatedOrder.order.id,
      data: params.updatedOrder.order as unknown as Record<string, unknown>,
      expectedUpdateTime: params.updatedOrder.expectedUpdateTime,
    });
  }

  const res = await commitMarketplaceTransaction({ writes, env: params.env });
  if (res.ok === false && 'error' in res) return res;
  return { ok: true };
}

export async function listOrderSupplierTransactions(params: {
  orderId: string;
  env: SupplierConnectorEnv;
  adapters?: SupplierConnectorPersistenceAdapters;
}): Promise<{ ok: true; items: SupplierTransactionRecord[] } | { ok: false; status: number; code: string; error: string }> {
  if (!isValidFirestoreDocId(params.orderId)) {
    return { ok: false, status: 400, code: 'INVALID_ORDER_ID', error: 'orderId non valido.' };
  }
  const fn = params.adapters?.listSupplierTransactionsByOrder || defaultListSupplierTransactionsByOrder;
  const res = await fn(params.orderId, params.env);
  if (res.ok === false && 'error' in res) {
    return { ok: false, status: res.status, code: 'FIRESTORE_READ_ERROR', error: res.error };
  }
  return { ok: true, items: res.items };
}

export async function executeSupplierStep(params: {
  orderId: string;
  executionMode: unknown;
  supplierId?: unknown;
  supplierOrderRef?: unknown;
  paymentMethod?: unknown;
  amountRef?: unknown;
  currencyRef?: unknown;
  manualStatus?: unknown;
  deliveryCode?: unknown;
  deliveryType?: 'CODE' | 'LINK' | 'CONFIRMATION';
  referenceNote?: unknown;
  idempotencyKey: unknown;
  adminUid: string;
  env: SupplierConnectorEnv;
  fetchImpl?: ConnectorFetchLike;
  userFetchImpl?: ConnectorFetchLike;
  telegramFetchImpl?: TelegramFetchLike;
  adapters?: SupplierConnectorPersistenceAdapters;
  nowMs?: number;
}): Promise<
  | {
      ok: true;
      idempotentReplay: boolean;
      supplierTx: SupplierTransactionRecord;
      delivery?: DeliveryRecord;
      order: ExternalOrderRecord;
      events: OrderEventRecord[];
      deliveredWithEncryptedCode: boolean;
      userNotified: boolean;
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
  if (!isValidIdempotencyKey(params.idempotencyKey)) {
    return { ok: false, status: 400, code: 'INVALID_IDEMPOTENCY_KEY', error: 'idempotencyKey non valida.' };
  }
  const idempotencyKey = String(params.idempotencyKey).trim();

  const executionMode = String(params.executionMode || 'api').trim().toLowerCase();
  if (!ALLOWED_SUPPLIER_EXECUTION_MODES.has(executionMode)) {
    return { ok: false, status: 400, code: 'INVALID_EXECUTION_MODE', error: 'executionMode deve essere api o manual.' };
  }

  const paymentMethodRaw = String(params.paymentMethod || 'external_settlement').trim();
  const paymentMethodLower = paymentMethodRaw.toLowerCase();
  if (FORBIDDEN_A2U_PAYMENT_METHODS.some((kw) => paymentMethodLower.includes(kw))) {
    return {
      ok: false,
      status: 403,
      code: 'A2U_SUPPLIER_PAYOUT_FORBIDDEN',
      error: 'I pagamenti verso fornitori commerciali tramite Pi SDK / A2U sono vietati.',
    };
  }

  const secretFinding = findForbiddenSecretInPayload({
    supplierId: params.supplierId,
    supplierOrderRef: params.supplierOrderRef,
    paymentMethod: paymentMethodRaw,
    deliveryCode: params.deliveryCode,
    referenceNote: params.referenceNote,
  });
  if (secretFinding) {
    return { ok: false, status: 400, code: 'FORBIDDEN_SECRET_CONTENT', error: secretFinding };
  }

  const getOrder = params.adapters?.getOrderWithMeta || defaultGetOrderWithMeta;
  const listSupp = params.adapters?.listSupplierTransactionsByOrder || defaultListSupplierTransactionsByOrder;
  const commitAtomic = params.adapters?.commitSupplierAtomic || defaultCommitSupplierAtomic;

  const orderRes = await getOrder(params.orderId, params.env);
  if (orderRes.ok === false && 'error' in orderRes) {
    return { ok: false, status: orderRes.status, code: 'FIRESTORE_READ_ERROR', error: orderRes.error };
  }
  if (!orderRes.record) {
    return { ok: false, status: 404, code: 'ORDER_NOT_FOUND', error: 'Ordine esterno non trovato.' };
  }

  const currentOrder = orderRes.record.order;
  const txId = deriveSupplierTxDocId(currentOrder.id, idempotencyKey);

  // Controllo idempotenza prima di chiamate esterne
  const existingRes = await listSupp(currentOrder.id, params.env);
  if (existingRes.ok === false && 'error' in existingRes) {
    return { ok: false, status: existingRes.status, code: 'FIRESTORE_READ_ERROR', error: existingRes.error };
  }
  const existingTx = existingRes.items.find(
    (item) => item.id === txId || item.idempotencyKey === idempotencyKey
  );
  if (existingTx) {
    return {
      ok: true,
      idempotentReplay: true,
      supplierTx: existingTx,
      order: stripOrderCiphertext(currentOrder),
      events: [],
      deliveredWithEncryptedCode: currentOrder.status === 'DELIVERED',
      userNotified: false,
    };
  }

  if (
    currentOrder.status !== 'PAYMENT_CONFIRMED' &&
    currentOrder.status !== 'PROCESSING'
  ) {
    return {
      ok: false,
      status: 409,
      code: 'INVALID_ORDER_STATE',
      error: `Supplier Connector consentito solo da PAYMENT_CONFIRMED o PROCESSING (stato attuale: ${currentOrder.status}).`,
    };
  }
  if (!currentOrder.paymentTxHash) {
    return {
      ok: false,
      status: 409,
      code: 'MISSING_CONFIRMED_TX',
      error: 'Impossibile ordinare al fornitore senza pagamento confermato on-chain.',
    };
  }

  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  let supplierId = String(
    params.supplierId || params.env.SUPPLIER_CONNECTOR_PROVIDER || 'generic_supplier'
  )
    .trim()
    .slice(0, 64);
  let supplierOrderRef: string | undefined;
  let txStatus: SupplierTransactionRecord['status'] = 'SUBMITTED';
  let resolvedDeliveryCode = typeof params.deliveryCode === 'string' ? params.deliveryCode.trim() : '';

  const amountRef =
    params.amountRef !== undefined && params.amountRef !== null
      ? Number(params.amountRef)
      : currentOrder.amountFiatRef;
  if (!Number.isFinite(amountRef) || amountRef < 0) {
    return { ok: false, status: 400, code: 'INVALID_AMOUNT_REF', error: 'amountRef non valido.' };
  }
  const currencyRef = String(params.currencyRef || currentOrder.currencyRef || 'USD')
    .trim()
    .toUpperCase()
    .slice(0, 12);

  if (executionMode === 'api') {
    const httpCfgRes = buildSupplierHttpConfig(params.env);
    if (httpCfgRes.ok === false && 'error' in httpCfgRes) {
      return httpCfgRes;
    }
    const validation = validateConnectorHttpConfig(httpCfgRes.config);
    if (validation.ok === false && 'error' in validation) {
      return {
        ok: false,
        status: 503,
        code: 'SUPPLIER_CONNECTOR_NOT_CONFIGURED',
        error: validation.error,
      };
    }
    if (!params.supplierId) {
      supplierId = httpCfgRes.config.providerName;
    }

    const apiRes = await postToConfiguredConnector({
      config: httpCfgRes.config,
      idempotencyKey,
      fetchImpl: params.fetchImpl,
      nowMs,
      body: {
        orderId: currentOrder.id,
        productId: currentOrder.productId,
        category: currentOrder.category,
        ...(currentOrder.categoryMeta ? { categoryMeta: currentOrder.categoryMeta } : {}),
        amountRef,
        currencyRef,
      },
    });
    if (apiRes.ok === false && 'error' in apiRes) {
      return apiRes;
    }

    const rawRef = apiRes.data.supplierOrderRef ?? apiRes.data.orderRef ?? apiRes.data.id;
    if (typeof rawRef === 'string' && rawRef.trim()) {
      supplierOrderRef = rawRef.trim().slice(0, 128);
    }
    const rawStatus = String(apiRes.data.status || 'SUBMITTED').trim().toUpperCase();
    txStatus = ALLOWED_SUPPLIER_STATUSES.has(rawStatus as SupplierTransactionRecord['status'])
      ? (rawStatus as SupplierTransactionRecord['status'])
      : 'SUBMITTED';

    if (!resolvedDeliveryCode && typeof apiRes.data.deliveryCode === 'string' && apiRes.data.deliveryCode.trim()) {
      resolvedDeliveryCode = apiRes.data.deliveryCode.trim();
    }
  } else {
    // Registrazione manuale assistita Admin (Opzione A)
    const cleanRef = typeof params.supplierOrderRef === 'string' ? params.supplierOrderRef.trim() : '';
    if (!cleanRef || cleanRef.length < 4 || cleanRef.length > 128) {
      return {
        ok: false,
        status: 400,
        code: 'SUPPLIER_REF_REQUIRED',
        error: 'supplierOrderRef tracciabile obbligatorio in modalità manual (4..128 caratteri).',
      };
    }
    supplierOrderRef = cleanRef;

    const manualStatusRaw = String(params.manualStatus || 'PAID').trim().toUpperCase();
    if (!ALLOWED_SUPPLIER_STATUSES.has(manualStatusRaw as SupplierTransactionRecord['status'])) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_SUPPLIER_STATUS',
        error: 'manualStatus non valido (PENDING, SUBMITTED, PAID, CONFIRMED, FAILED, MANUAL_REQUIRED).',
      };
    }
    txStatus = manualStatusRaw as SupplierTransactionRecord['status'];
  }

  // Se il fornitore ha consegnato un codice digitale, dobbiamo cifrarlo (fail-closed 503 se manca la chiave AES)
  let encryptedDeliveryCode: string | undefined;
  if (resolvedDeliveryCode) {
    if (!supplierOrderRef) {
      return {
        ok: false,
        status: 400,
        code: 'SUPPLIER_REF_REQUIRED',
        error: 'supplierOrderRef obbligatorio per completare la consegna cifrata.',
      };
    }
    try {
      encryptedDeliveryCode = encryptDeliveryCode(resolvedDeliveryCode, params.env);
    } catch (err: any) {
      if (err instanceof DeliveryCipherError) {
        return { ok: false, status: err.status, code: err.code, error: err.message };
      }
      return { ok: false, status: 500, code: 'DELIVERY_ENCRYPTION_FAILED', error: 'Errore cifratura codice.' };
    }
    if (txStatus !== 'CONFIRMED' && txStatus !== 'PAID') {
      txStatus = 'CONFIRMED';
    }
  }

  if ((txStatus === 'PAID' || txStatus === 'CONFIRMED') && !supplierOrderRef) {
    return {
      ok: false,
      status: 502,
      code: 'SUPPLIER_REF_MISSING_FROM_PROVIDER',
      error: 'Il fornitore ha dichiarato PAID/CONFIRMED ma senza riferimento tracciabile (supplierOrderRef).',
    };
  }

  const supplierTx: SupplierTransactionRecord = {
    id: txId,
    flow: 'EXTERNAL',
    orderId: currentOrder.id,
    supplierId: supplierId || 'generic_supplier',
    paymentMethod: paymentMethodRaw.slice(0, 64),
    amountRef,
    currencyRef,
    status: txStatus,
    ...(supplierOrderRef ? { supplierOrderRef } : {}),
    idempotencyKey,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const requestRecord: ExternalRequestRecord = {
    id: deriveSupplierReqDocId(currentOrder.id, idempotencyKey),
    flow: 'EXTERNAL',
    orderId: currentOrder.id,
    requestType: 'SUPPLIER_ORDER',
    status:
      txStatus === 'CONFIRMED' || txStatus === 'PAID'
        ? 'SUCCEEDED'
        : txStatus === 'FAILED'
        ? 'FAILED'
        : 'IN_PROGRESS',
    idempotencyKey: `req_${idempotencyKey}`,
    attempts: 1,
    maxAttempts: 3,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  // Calcola il percorso esatto nella macchina a 10 stati senza saltare stati
  const stepPairs: Array<[ExternalOrderState, ExternalOrderState]> = [];
  if (txStatus !== 'FAILED') {
    const wantsDelivered = Boolean(encryptedDeliveryCode);
    const wantsSupplierPaid = wantsDelivered || txStatus === 'PAID' || txStatus === 'CONFIRMED';

    if (currentOrder.status === 'PAYMENT_CONFIRMED') {
      stepPairs.push(['PAYMENT_CONFIRMED', 'PROCESSING']);
      if (wantsSupplierPaid) {
        stepPairs.push(['PROCESSING', 'SUPPLIER_PAID']);
        if (wantsDelivered) {
          stepPairs.push(['SUPPLIER_PAID', 'DELIVERED']);
        }
      }
    } else if (currentOrder.status === 'PROCESSING') {
      if (wantsSupplierPaid) {
        stepPairs.push(['PROCESSING', 'SUPPLIER_PAID']);
        if (wantsDelivered) {
          stepPairs.push(['SUPPLIER_PAID', 'DELIVERED']);
        }
      }
    }
  }

  const events: OrderEventRecord[] = [];
  if (stepPairs.length > 0) {
    for (const [fromState, toState] of stepPairs) {
      const evtRes = buildAppendOnlyOrderEvent({
        id: deriveSupplierEventDocId(currentOrder.id, `${fromState}_${toState}`, idempotencyKey),
        orderId: currentOrder.id,
        eventType: `ORDER_STATE_${toState}`,
        fromState,
        toState,
        actorType: 'SUPPLIER',
        actorUid: cleanAdminUid,
        reason:
          toState === 'DELIVERED'
            ? `Codice digitale cifrato AES-256-GCM consegnato via Supplier (${supplierId}).`
            : `Supplier step (${executionMode}): ${supplierId} [${txStatus}]`,
        correlationId: supplierOrderRef || txId,
        idempotencyKey: `evt_${toState}_${idempotencyKey}`,
        nowIso,
      });
      if (evtRes.ok === false && 'error' in evtRes) {
        return { ok: false, status: 400, code: 'EVENT_BUILD_FAILED', error: evtRes.error };
      }
      events.push(evtRes.record);
    }
  } else {
    const logEvt = buildAppendOnlyOrderEvent({
      id: deriveSupplierEventDocId(currentOrder.id, `supp_${txStatus}`, idempotencyKey),
      orderId: currentOrder.id,
      eventType: `SUPPLIER_${txStatus}`,
      actorType: 'SUPPLIER',
      actorUid: cleanAdminUid,
      reason: `Supplier step (${executionMode}): ${supplierId} [${txStatus}]`,
      correlationId: supplierOrderRef || txId,
      idempotencyKey: `evt_supp_${idempotencyKey}`,
      nowIso,
    });
    if (logEvt.ok === false && 'error' in logEvt) {
      return { ok: false, status: 400, code: 'EVENT_BUILD_FAILED', error: logEvt.error };
    }
    events.push(logEvt.record);
  }

  let nextOrder = currentOrder;
  let updatedOrderPayload: { order: ExternalOrderRecord; expectedUpdateTime: string } | undefined;

  if (stepPairs.length > 0) {
    const finalStatus = stepPairs[stepPairs.length - 1][1];
    const cleanNote = typeof params.referenceNote === 'string' ? params.referenceNote.trim().slice(0, 200) : '';
    nextOrder = {
      ...currentOrder,
      status: finalStatus,
      supplierId,
      ...(supplierOrderRef ? { supplierRef: supplierOrderRef } : {}),
      ...(encryptedDeliveryCode
        ? {
            encryptedDeliveryCode,
            deliveredAt: nowIso,
            deliveredByAdminUid: cleanAdminUid,
            deliverySummary: {
              deliveryType: params.deliveryType || 'CODE',
              deliveredAt: nowIso,
              ...(cleanNote ? { referenceNote: cleanNote } : {}),
            },
          }
        : {}),
      updatedAt: nowIso,
    };
    updatedOrderPayload = {
      order: nextOrder,
      expectedUpdateTime: orderRes.record.updateTime,
    };
  }

  let deliveryRecord: DeliveryRecord | undefined;
  if (stepPairs.length > 0 && nextOrder.status === 'DELIVERED') {
    const cleanNote = typeof params.referenceNote === 'string' ? params.referenceNote.trim().slice(0, 200) : '';
    deliveryRecord = {
      id: deriveDeliveryDocId(currentOrder.id),
      flow: 'EXTERNAL',
      orderId: currentOrder.id,
      ownerUid: currentOrder.userUid,
      deliveryType: params.deliveryType || 'CODE',
      status: 'DELIVERED',
      ...(encryptedDeliveryCode
        ? { encryptedPayloadRef: `${MARKETPLACE_COLLECTIONS.externalOrders}/${currentOrder.id}#encryptedDeliveryCode` }
        : {}),
      ...(cleanNote ? { referenceNote: cleanNote } : {}),
      attempts: 1,
      idempotencyKey: `del_supp:${idempotencyKey}`,
      deliveredAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }

  const commitRes = await commitAtomic({
    supplierTx,
    requestRecord,
    ...(deliveryRecord ? { deliveryRecord } : {}),
    updatedOrder: updatedOrderPayload,
    events,
    env: params.env,
  });
  if (commitRes.ok === false && 'error' in commitRes) {
    return {
      ok: false,
      status: commitRes.status,
      code: commitRes.conflict ? 'CONCURRENT_STATE_CONFLICT' : 'FIRESTORE_COMMIT_FAILED',
      error: commitRes.error,
    };
  }

  const safeOrder = stripOrderCiphertext(nextOrder);
  let userNotified = false;
  if (safeOrder.status === 'DELIVERED') {
    const hooks = await notifyOrderLifecycleHooks({
      order: safeOrder,
      idempotencyKey: `notif:${idempotencyKey}`,
      env: params.env,
      telegramFetchImpl: params.telegramFetchImpl,
      userFetchImpl: params.userFetchImpl,
      nowMs,
    });
    userNotified = hooks.userNotified;
  }

  return {
    ok: true,
    idempotentReplay: false,
    supplierTx,
    ...(deliveryRecord ? { delivery: deliveryRecord } : {}),
    order: safeOrder,
    events,
    deliveredWithEncryptedCode: Boolean(encryptedDeliveryCode),
    userNotified,
  };
}
