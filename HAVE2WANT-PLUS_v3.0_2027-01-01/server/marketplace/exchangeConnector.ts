/**
 * Exchange Connector (Fase 6 — Opzione A: Adapter HTTPS configurabile + Registrazione Manuale Admin).
 *
 * VINCOLI DI SICUREZZA:
 *  - Isolato al solo flusso EXTERNAL e invisibile al cliente (`toCustomerOrderStatusView` non espone mai USDT/USDC/Exchange).
 *  - Nessuna chiave privata Pi/Stellar nell'app (`a2uAllowed: false`).
 *  - Adapter generico configurabile via env con supporto Bearer / Basic / OAuth2 client_credentials e anti-SSRF.
 *  - Fail-closed (503) in modalità `api` se URL/allowlist/credenziali non sono configurati.
 *  - Idempotenza atomica tramite `commitMarketplaceTransaction` (`exchange_transactions`, `external_requests`, `external_orders`, `order_events`).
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
import {
  buildAppendOnlyOrderEvent,
  commitMarketplaceTransaction,
  getMarketplaceDocumentWithMeta,
  queryMarketplaceDocumentsByField,
  type MarketplaceAtomicWriteOp,
  type MarketplaceDbEnv,
} from './firestoreSchema';
import {
  MARKETPLACE_COLLECTIONS,
  type ExchangeTransactionRecord,
  type ExternalOrderRecord,
  type ExternalRequestRecord,
  type OrderEventRecord,
} from './types';

export interface ExchangeConnectorEnv extends MarketplaceDbEnv {
  EXCHANGE_CONNECTOR_PROVIDER?: string;
  EXCHANGE_CONNECTOR_API_URL?: string;
  EXCHANGE_CONNECTOR_AUTH_MODE?: string;
  EXCHANGE_CONNECTOR_API_KEY?: string;
  EXCHANGE_CONNECTOR_API_SECRET?: string;
  EXCHANGE_CONNECTOR_OAUTH_TOKEN_URL?: string;
  EXCHANGE_CONNECTOR_OAUTH_CLIENT_ID?: string;
  EXCHANGE_CONNECTOR_OAUTH_CLIENT_SECRET?: string;
  EXCHANGE_CONNECTOR_OAUTH_AUDIENCE?: string;
  EXCHANGE_CONNECTOR_OAUTH_SCOPE?: string;
  CONNECTOR_ALLOWED_HOSTS?: string;
}

export interface ExchangeConnectorStatus {
  flow: 'EXTERNAL';
  configured: boolean;
  apiConfigured: boolean;
  manualAssistedSupported: true;
  provider: string;
  authMode: ConnectorAuthMode | 'invalid';
  failClosed: true;
  a2uAllowed: false;
  exposedToCustomer: false;
}

export interface ExchangeConnectorPersistenceAdapters {
  getOrderWithMeta?: (
    orderId: string,
    env: ExchangeConnectorEnv
  ) => Promise<{ ok: true; record: { order: ExternalOrderRecord; updateTime: string } | null } | { ok: false; status: number; error: string }>;
  listExchangeTransactionsByOrder?: (
    orderId: string,
    env: ExchangeConnectorEnv
  ) => Promise<{ ok: true; items: ExchangeTransactionRecord[] } | { ok: false; status: number; error: string }>;
  commitExchangeAtomic?: (params: {
    exchangeTx: ExchangeTransactionRecord;
    requestRecord: ExternalRequestRecord;
    updatedOrder?: { order: ExternalOrderRecord; expectedUpdateTime: string };
    events: OrderEventRecord[];
    env: ExchangeConnectorEnv;
  }) => Promise<{ ok: true } | { ok: false; status: number; conflict?: boolean; error: string }>;
}

const SAFE_PAIR_REGEX = /^[A-Z0-9]{2,10}\/[A-Z0-9]{2,10}$/;
const ALLOWED_EXCHANGE_EXECUTION_MODES = new Set(['api', 'manual']);
const ALLOWED_MANUAL_EXCHANGE_STATUSES = new Set<ExchangeTransactionRecord['status']>([
  'SUBMITTED',
  'FILLED',
  'FAILED',
  'MANUAL_REQUIRED',
]);

function buildExchangeHttpConfig(env: ExchangeConnectorEnv): {
  ok: true;
  config: ConnectorHttpConfig;
} | { ok: false; status: number; code: string; error: string } {
  const authMode = normalizeConnectorAuthMode(env.EXCHANGE_CONNECTOR_AUTH_MODE);
  if (!authMode) {
    return {
      ok: false,
      status: 503,
      code: 'EXCHANGE_AUTH_MODE_INVALID',
      error: 'EXCHANGE_CONNECTOR_AUTH_MODE non valido (attesi bearer, basic o oauth2).',
    };
  }
  const providerName = String(env.EXCHANGE_CONNECTOR_PROVIDER || 'generic_exchange').trim().slice(0, 48) || 'generic_exchange';
  return {
    ok: true,
    config: {
      providerName,
      apiUrl: String(env.EXCHANGE_CONNECTOR_API_URL || '').trim(),
      authMode,
      apiKey: env.EXCHANGE_CONNECTOR_API_KEY,
      apiSecret: env.EXCHANGE_CONNECTOR_API_SECRET,
      oauthTokenUrl: env.EXCHANGE_CONNECTOR_OAUTH_TOKEN_URL,
      oauthClientId: env.EXCHANGE_CONNECTOR_OAUTH_CLIENT_ID,
      oauthClientSecret: env.EXCHANGE_CONNECTOR_OAUTH_CLIENT_SECRET,
      oauthAudience: env.EXCHANGE_CONNECTOR_OAUTH_AUDIENCE,
      oauthScope: env.EXCHANGE_CONNECTOR_OAUTH_SCOPE,
      allowedHostsCsv: env.CONNECTOR_ALLOWED_HOSTS,
    },
  };
}

export function getExchangeConnectorStatus(env: ExchangeConnectorEnv = {}): ExchangeConnectorStatus {
  const authMode = normalizeConnectorAuthMode(env.EXCHANGE_CONNECTOR_AUTH_MODE) || 'invalid';
  const provider = String(env.EXCHANGE_CONNECTOR_PROVIDER || 'generic_exchange').trim().slice(0, 48) || 'generic_exchange';
  const built = buildExchangeHttpConfig(env);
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
    exposedToCustomer: false,
  };
}

function deriveExchangeTxDocId(orderId: string, idempotencyKey: string): string {
  const digest = crypto.createHash('sha256').update(`${orderId}|exchange|${idempotencyKey}`).digest('hex').slice(0, 24);
  return `exch_${digest}`;
}

function deriveExchangeReqDocId(orderId: string, idempotencyKey: string): string {
  const digest = crypto.createHash('sha256').update(`${orderId}|req_exch|${idempotencyKey}`).digest('hex').slice(0, 24);
  return `req_${digest}`;
}

function deriveExchangeEventDocId(orderId: string, suffix: string, idempotencyKey: string): string {
  const digest = crypto.createHash('sha256').update(`${orderId}|${suffix}|${idempotencyKey}`).digest('hex').slice(0, 20);
  return `evt_${digest}`;
}

function stripOrderCiphertext(order: ExternalOrderRecord): ExternalOrderRecord {
  const { encryptedDeliveryCode: _hidden, ...safe } = order;
  return safe;
}

async function defaultGetOrderWithMeta(
  orderId: string,
  env: ExchangeConnectorEnv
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

async function defaultListExchangeTransactionsByOrder(
  orderId: string,
  env: ExchangeConnectorEnv
): Promise<{ ok: true; items: ExchangeTransactionRecord[] } | { ok: false; status: number; error: string }> {
  const res = await queryMarketplaceDocumentsByField({
    callerFlow: 'EXTERNAL',
    collection: MARKETPLACE_COLLECTIONS.exchangeTransactions,
    fieldPath: 'orderId',
    value: orderId,
    limit: 20,
    env,
  });
  if (res.ok === false && 'error' in res) return res;
  return { ok: true, items: res.documents as unknown as ExchangeTransactionRecord[] };
}

async function defaultCommitExchangeAtomic(params: {
  exchangeTx: ExchangeTransactionRecord;
  requestRecord: ExternalRequestRecord;
  updatedOrder?: { order: ExternalOrderRecord; expectedUpdateTime: string };
  events: OrderEventRecord[];
  env: ExchangeConnectorEnv;
}): Promise<{ ok: true } | { ok: false; status: number; conflict?: boolean; error: string }> {
  const writes: MarketplaceAtomicWriteOp[] = [
    {
      type: 'createIfAbsent',
      callerFlow: 'EXTERNAL',
      collection: MARKETPLACE_COLLECTIONS.exchangeTransactions,
      docId: params.exchangeTx.id,
      data: params.exchangeTx as unknown as Record<string, unknown>,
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

export async function listOrderExchangeTransactions(params: {
  orderId: string;
  env: ExchangeConnectorEnv;
  adapters?: ExchangeConnectorPersistenceAdapters;
}): Promise<{ ok: true; items: ExchangeTransactionRecord[] } | { ok: false; status: number; code: string; error: string }> {
  if (!isValidFirestoreDocId(params.orderId)) {
    return { ok: false, status: 400, code: 'INVALID_ORDER_ID', error: 'orderId non valido.' };
  }
  const fn = params.adapters?.listExchangeTransactionsByOrder || defaultListExchangeTransactionsByOrder;
  const res = await fn(params.orderId, params.env);
  if (res.ok === false && 'error' in res) {
    return { ok: false, status: res.status, code: 'FIRESTORE_READ_ERROR', error: res.error };
  }
  return { ok: true, items: res.items };
}

export async function executeExchangeStep(params: {
  orderId: string;
  executionMode: unknown;
  pair?: unknown;
  side?: unknown;
  amountIn?: unknown;
  amountOut?: unknown;
  externalRef?: unknown;
  manualStatus?: unknown;
  providerLabel?: unknown;
  idempotencyKey: unknown;
  adminUid: string;
  env: ExchangeConnectorEnv;
  fetchImpl?: ConnectorFetchLike;
  adapters?: ExchangeConnectorPersistenceAdapters;
  nowMs?: number;
}): Promise<
  | {
      ok: true;
      idempotentReplay: boolean;
      exchangeTx: ExchangeTransactionRecord;
      order: ExternalOrderRecord;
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
  if (!isValidIdempotencyKey(params.idempotencyKey)) {
    return { ok: false, status: 400, code: 'INVALID_IDEMPOTENCY_KEY', error: 'idempotencyKey non valida.' };
  }
  const idempotencyKey = String(params.idempotencyKey).trim();

  const executionMode = String(params.executionMode || 'api').trim().toLowerCase();
  if (!ALLOWED_EXCHANGE_EXECUTION_MODES.has(executionMode)) {
    return { ok: false, status: 400, code: 'INVALID_EXECUTION_MODE', error: 'executionMode deve essere api o manual.' };
  }

  const secretCheck = findForbiddenSecretInPayload({
    pair: params.pair,
    externalRef: params.externalRef,
    providerLabel: params.providerLabel,
  });
  if (secretCheck) {
    return { ok: false, status: 400, code: 'FORBIDDEN_SECRET_CONTENT', error: secretCheck };
  }

  const pair = String(params.pair || 'PI/USDT').trim().toUpperCase();
  if (!SAFE_PAIR_REGEX.test(pair)) {
    return { ok: false, status: 400, code: 'INVALID_PAIR', error: 'Coppia conversione non valida (es. PI/USDT o PI/EUR).' };
  }
  const sideRaw = String(params.side || 'SELL').trim().toUpperCase();
  if (sideRaw !== 'SELL' && sideRaw !== 'BUY') {
    return { ok: false, status: 400, code: 'INVALID_SIDE', error: 'side deve essere SELL o BUY.' };
  }

  const getOrder = params.adapters?.getOrderWithMeta || defaultGetOrderWithMeta;
  const listExch = params.adapters?.listExchangeTransactionsByOrder || defaultListExchangeTransactionsByOrder;
  const commitAtomic = params.adapters?.commitExchangeAtomic || defaultCommitExchangeAtomic;

  const orderRes = await getOrder(params.orderId, params.env);
  if (orderRes.ok === false && 'error' in orderRes) {
    return { ok: false, status: orderRes.status, code: 'FIRESTORE_READ_ERROR', error: orderRes.error };
  }
  if (!orderRes.record) {
    return { ok: false, status: 404, code: 'ORDER_NOT_FOUND', error: 'Ordine esterno non trovato.' };
  }

  const currentOrder = orderRes.record.order;
  const txId = deriveExchangeTxDocId(currentOrder.id, idempotencyKey);

  // Controllo idempotenza prima di qualsiasi chiamata HTTP esterna
  const existingRes = await listExch(currentOrder.id, params.env);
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
      exchangeTx: existingTx,
      order: stripOrderCiphertext(currentOrder),
      events: [],
    };
  }

  if (currentOrder.status !== 'PAYMENT_CONFIRMED' && currentOrder.status !== 'PROCESSING') {
    return {
      ok: false,
      status: 409,
      code: 'INVALID_ORDER_STATE',
      error: `Exchange Connector consentito solo da PAYMENT_CONFIRMED o PROCESSING (stato attuale: ${currentOrder.status}).`,
    };
  }
  if (!currentOrder.paymentTxHash) {
    return {
      ok: false,
      status: 409,
      code: 'MISSING_CONFIRMED_TX',
      error: 'Impossibile eseguire conversione senza pagamento confermato on-chain.',
    };
  }

  const amountIn =
    params.amountIn !== undefined && params.amountIn !== null
      ? Number(params.amountIn)
      : currentOrder.amountPiExpected;
  if (!Number.isFinite(amountIn) || amountIn <= 0) {
    return { ok: false, status: 400, code: 'INVALID_AMOUNT_IN', error: 'amountIn deve essere > 0.' };
  }

  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  let txStatus: ExchangeTransactionRecord['status'] = 'MANUAL_REQUIRED';
  let amountOut: number | undefined;
  let externalRef: string | undefined;
  let providerName = String(params.providerLabel || params.env.EXCHANGE_CONNECTOR_PROVIDER || 'manual_exchange')
    .trim()
    .slice(0, 64);

  if (executionMode === 'api') {
    const httpCfgRes = buildExchangeHttpConfig(params.env);
    if (httpCfgRes.ok === false && 'error' in httpCfgRes) {
      return httpCfgRes;
    }
    const validation = validateConnectorHttpConfig(httpCfgRes.config);
    if (validation.ok === false && 'error' in validation) {
      return {
        ok: false,
        status: 503,
        code: 'EXCHANGE_CONNECTOR_NOT_CONFIGURED',
        error: validation.error,
      };
    }
    providerName = httpCfgRes.config.providerName;

    const apiRes = await postToConfiguredConnector({
      config: httpCfgRes.config,
      idempotencyKey,
      fetchImpl: params.fetchImpl,
      nowMs,
      body: {
        orderId: currentOrder.id,
        pair,
        side: sideRaw,
        amountIn,
        currencyRef: currentOrder.currencyRef,
        targetAmountRef: currentOrder.amountFiatRef,
      },
    });
    if (apiRes.ok === false && 'error' in apiRes) {
      return apiRes;
    }

    const rawApiStatus = String(apiRes.data.status || 'SUBMITTED').trim().toUpperCase();
    txStatus = ALLOWED_MANUAL_EXCHANGE_STATUSES.has(rawApiStatus as ExchangeTransactionRecord['status']) ||
      rawApiStatus === 'PENDING'
      ? (rawApiStatus as ExchangeTransactionRecord['status'])
      : 'SUBMITTED';

    const parsedOut = Number(apiRes.data.amountOut);
    if (Number.isFinite(parsedOut) && parsedOut > 0) amountOut = parsedOut;
    const rawRef = apiRes.data.externalRef ?? apiRes.data.orderId ?? apiRes.data.id;
    if (typeof rawRef === 'string' && rawRef.trim()) {
      externalRef = rawRef.trim().slice(0, 128);
    }
  } else {
    // Modalità manuale assistita Admin (Opzione A)
    const cleanRef = typeof params.externalRef === 'string' ? params.externalRef.trim() : '';
    if (!cleanRef || cleanRef.length < 4 || cleanRef.length > 128) {
      return {
        ok: false,
        status: 400,
        code: 'EXCHANGE_REF_REQUIRED',
        error: 'externalRef tracciabile obbligatorio in modalità manual (4..128 caratteri).',
      };
    }
    externalRef = cleanRef;

    const manualStatusRaw = String(params.manualStatus || 'FILLED').trim().toUpperCase();
    if (!ALLOWED_MANUAL_EXCHANGE_STATUSES.has(manualStatusRaw as ExchangeTransactionRecord['status'])) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_EXCHANGE_STATUS',
        error: 'manualStatus non valido (SUBMITTED, FILLED, FAILED, MANUAL_REQUIRED).',
      };
    }
    txStatus = manualStatusRaw as ExchangeTransactionRecord['status'];

    if (params.amountOut !== undefined && params.amountOut !== null && params.amountOut !== '') {
      const parsedOut = Number(params.amountOut);
      if (!Number.isFinite(parsedOut) || parsedOut <= 0) {
        return { ok: false, status: 400, code: 'INVALID_AMOUNT_OUT', error: 'amountOut deve essere > 0.' };
      }
      amountOut = parsedOut;
    }
  }

  const exchangeTx: ExchangeTransactionRecord = {
    id: txId,
    flow: 'EXTERNAL',
    orderId: currentOrder.id,
    provider: providerName || 'generic_exchange',
    pair,
    side: sideRaw as 'SELL' | 'BUY',
    amountIn,
    ...(amountOut !== undefined ? { amountOut } : {}),
    status: txStatus,
    ...(externalRef ? { externalRef } : {}),
    idempotencyKey,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const requestRecord: ExternalRequestRecord = {
    id: deriveExchangeReqDocId(currentOrder.id, idempotencyKey),
    flow: 'EXTERNAL',
    orderId: currentOrder.id,
    requestType: 'EXCHANGE_CONVERT',
    status:
      txStatus === 'FILLED'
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

  const events: OrderEventRecord[] = [];
  let nextOrder = currentOrder;
  let updatedOrderPayload: { order: ExternalOrderRecord; expectedUpdateTime: string } | undefined;

  if (currentOrder.status === 'PAYMENT_CONFIRMED' && txStatus !== 'FAILED') {
    const procEvt = buildAppendOnlyOrderEvent({
      id: deriveExchangeEventDocId(currentOrder.id, 'processing_exch', idempotencyKey),
      orderId: currentOrder.id,
      eventType: 'ORDER_STATE_PROCESSING',
      fromState: 'PAYMENT_CONFIRMED',
      toState: 'PROCESSING',
      actorType: 'EXCHANGE',
      actorUid: cleanAdminUid,
      reason: `Exchange step (${executionMode}): ${providerName} [${txStatus}]`,
      correlationId: externalRef || txId,
      idempotencyKey: `evt_proc_${idempotencyKey}`,
      nowIso,
    });
    if (procEvt.ok === false && 'error' in procEvt) {
      return { ok: false, status: 400, code: 'EVENT_BUILD_FAILED', error: procEvt.error };
    }
    events.push(procEvt.record);
    nextOrder = {
      ...currentOrder,
      status: 'PROCESSING',
      updatedAt: nowIso,
    };
    updatedOrderPayload = {
      order: nextOrder,
      expectedUpdateTime: orderRes.record.updateTime,
    };
  } else {
    const logEvt = buildAppendOnlyOrderEvent({
      id: deriveExchangeEventDocId(currentOrder.id, 'exch_step', idempotencyKey),
      orderId: currentOrder.id,
      eventType: `EXCHANGE_${txStatus}`,
      actorType: 'EXCHANGE',
      actorUid: cleanAdminUid,
      reason: `Exchange step (${executionMode}): ${providerName} [${txStatus}]`,
      correlationId: externalRef || txId,
      idempotencyKey: `evt_exch_${idempotencyKey}`,
      nowIso,
    });
    if (logEvt.ok === false && 'error' in logEvt) {
      return { ok: false, status: 400, code: 'EVENT_BUILD_FAILED', error: logEvt.error };
    }
    events.push(logEvt.record);
  }

  const commitRes = await commitAtomic({
    exchangeTx,
    requestRecord,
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

  return {
    ok: true,
    idempotentReplay: false,
    exchangeTx,
    order: stripOrderCiphertext(nextOrder),
    events,
  };
}
