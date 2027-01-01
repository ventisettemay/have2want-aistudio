/**
 * Delivery Manager (Fase 7 — Collezione `deliveries`, 4 tipologie di consegna, commit atomico, retry/idempotenza).
 *
 * TIPOLOGIE SUPPORTATE:
 *  - `CODE`: voucher/gift card/PIN cifrato AES-256-GCM su `external_orders.encryptedDeliveryCode` (ref in `deliveries`).
 *  - `LINK`: link di riscatto protetto cifrato AES-256-GCM (mai esposto in chiaro su DB o notifiche).
 *  - `CONFIRMATION`: completamento servizio digitale / ricarica diretta senza PIN.
 *  - `SHIPMENT_TRACKING`: spedizione fisica con `trackingCode`, `carrier` e nota di consegna.
 *
 * GARANZIE:
 *  - Commit atomico su `deliveries` + `external_orders` + `external_requests` (`DELIVER_ITEM`) + `order_events`.
 *  - Non salta stati nella macchina a 10 stati (`PAYMENT_CONFIRMED -> PROCESSING -> SUPPLIER_PAID -> DELIVERED`).
 *  - Idempotenza su doppio invio e retry con incremento `attempts` se una consegna precedente era `FAILED`.
 *  - Fail-closed `503` se Firestore o `DELIVERY_CODE_ENCRYPTION_KEY` (per CODE/LINK) mancano.
 */

import crypto from 'node:crypto';
import {
  findForbiddenSecretInPayload,
  isValidFirestoreDocId,
  isValidIdempotencyKey,
} from './accessGuard';
import {
  decryptDeliveryCode,
  DeliveryCipherError,
  encryptDeliveryCode,
  isDeliveryCipherConfigured,
  type DeliveryCipherEnv,
} from './deliveryCipher';
import {
  buildAppendOnlyOrderEvent,
  canTransitionExternalOrderState,
  commitMarketplaceTransaction,
  getMarketplaceDocumentWithMeta,
  isMarketplaceFirestoreConfigured,
  type MarketplaceAtomicWriteOp,
  type MarketplaceDbEnv,
} from './firestoreSchema';
import {
  notifyOrderLifecycleHooks,
  type NotificationAuditAdapters,
  type NotificationServiceEnv,
} from './notificationService';
import type { ConnectorFetchLike } from './connectorHttp';
import type { TelegramFetchLike } from './adminNotifier';
import {
  MARKETPLACE_COLLECTIONS,
  type DeliveryRecord,
  type ExternalOrderDeliverySummary,
  type ExternalOrderRecord,
  type ExternalOrderState,
  type ExternalRequestRecord,
  type OrderEventRecord,
} from './types';

export type DeliveryType = DeliveryRecord['deliveryType'];

export const SUPPORTED_DELIVERY_TYPES: readonly DeliveryType[] = [
  'CODE',
  'LINK',
  'CONFIRMATION',
  'SHIPMENT_TRACKING',
] as const;

export type DeliveryManagerEnv = MarketplaceDbEnv & DeliveryCipherEnv & NotificationServiceEnv;

export interface DeliveryManagerStatus {
  flow: 'EXTERNAL';
  configured: boolean;
  firestoreConfigured: boolean;
  cipherConfigured: boolean;
  collection: 'deliveries';
  supportedDeliveryTypes: readonly DeliveryType[];
  failClosed: true;
}

export interface StoredDeliveryWithMeta {
  delivery: DeliveryRecord;
  updateTime: string;
}

export interface DeliveryPersistenceAdapters {
  getOrderWithMeta?: (
    orderId: string,
    env: DeliveryManagerEnv
  ) => Promise<
    | { ok: true; record: { order: ExternalOrderRecord; updateTime: string } | null }
    | { ok: false; status: number; error: string }
  >;
  getDeliveryWithMeta?: (
    deliveryId: string,
    env: DeliveryManagerEnv
  ) => Promise<
    | { ok: true; record: StoredDeliveryWithMeta | null }
    | { ok: false; status: number; error: string }
  >;
  getDeliveryRequestWithMeta?: (
    requestId: string,
    env: DeliveryManagerEnv
  ) => Promise<
    | { ok: true; record: ExternalRequestRecord | null }
    | { ok: false; status: number; error: string }
  >;
  commitDeliveryAtomic?: (params: {
    deliveryWrite:
      | { type: 'createIfAbsent'; delivery: DeliveryRecord }
      | { type: 'updateIfVersion'; delivery: DeliveryRecord; expectedUpdateTime: string };
    requestRecord: ExternalRequestRecord;
    updatedOrder?: { order: ExternalOrderRecord; expectedUpdateTime: string };
    events: OrderEventRecord[];
    env: DeliveryManagerEnv;
  }) => Promise<{ ok: true } | { ok: false; status: number; conflict?: boolean; error: string }>;
}

export function getDeliveryManagerStatus(env: DeliveryManagerEnv = {}): DeliveryManagerStatus {
  const firestoreConfigured = isMarketplaceFirestoreConfigured(env);
  const cipherConfigured = isDeliveryCipherConfigured(env);
  return {
    flow: 'EXTERNAL',
    configured: firestoreConfigured && cipherConfigured,
    firestoreConfigured,
    cipherConfigured,
    collection: MARKETPLACE_COLLECTIONS.deliveries,
    supportedDeliveryTypes: SUPPORTED_DELIVERY_TYPES,
    failClosed: true,
  };
}

export function deriveDeliveryDocId(orderId: string): string {
  const digest = crypto.createHash('sha256').update(`h2w_del:${orderId.trim()}`).digest('hex').slice(0, 24);
  return `del_${digest}`;
}

export function deriveDeliveryRequestDocId(orderId: string, idempotencyKey: string): string {
  const digest = crypto
    .createHash('sha256')
    .update(`${orderId.trim()}|req_del|${idempotencyKey.trim()}`)
    .digest('hex')
    .slice(0, 24);
  return `req_${digest}`;
}

function deriveDeliveryEventDocId(orderId: string, tag: string, idempotencyKey: string): string {
  const digest = crypto
    .createHash('sha256')
    .update(`${orderId.trim()}|${tag}|${idempotencyKey.trim()}`)
    .digest('hex')
    .slice(0, 20);
  return `evt_${digest}`;
}

function stripEncryptedOrderFields(order: ExternalOrderRecord): ExternalOrderRecord {
  const { encryptedDeliveryCode: _hidden, ...safe } = order;
  return safe;
}

async function defaultGetOrderWithMeta(
  orderId: string,
  env: DeliveryManagerEnv
): Promise<
  | { ok: true; record: { order: ExternalOrderRecord; updateTime: string } | null }
  | { ok: false; status: number; error: string }
> {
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

async function defaultGetDeliveryWithMeta(
  deliveryId: string,
  env: DeliveryManagerEnv
): Promise<
  | { ok: true; record: StoredDeliveryWithMeta | null }
  | { ok: false; status: number; error: string }
> {
  const res = await getMarketplaceDocumentWithMeta({
    callerFlow: 'EXTERNAL',
    collection: MARKETPLACE_COLLECTIONS.deliveries,
    docId: deliveryId,
    env,
  });
  if (res.ok === false && 'error' in res) return res;
  if (!res.exists || !res.data || !res.updateTime) return { ok: true, record: null };
  return {
    ok: true,
    record: {
      delivery: res.data as unknown as DeliveryRecord,
      updateTime: res.updateTime,
    },
  };
}

async function defaultGetDeliveryRequestWithMeta(
  requestId: string,
  env: DeliveryManagerEnv
): Promise<
  | { ok: true; record: ExternalRequestRecord | null }
  | { ok: false; status: number; error: string }
> {
  const res = await getMarketplaceDocumentWithMeta({
    callerFlow: 'EXTERNAL',
    collection: MARKETPLACE_COLLECTIONS.externalRequests,
    docId: requestId,
    env,
  });
  if (res.ok === false && 'error' in res) return res;
  if (!res.exists || !res.data) return { ok: true, record: null };
  return { ok: true, record: res.data as unknown as ExternalRequestRecord };
}

async function defaultCommitDeliveryAtomic(params: {
  deliveryWrite:
    | { type: 'createIfAbsent'; delivery: DeliveryRecord }
    | { type: 'updateIfVersion'; delivery: DeliveryRecord; expectedUpdateTime: string };
  requestRecord: ExternalRequestRecord;
  updatedOrder?: { order: ExternalOrderRecord; expectedUpdateTime: string };
  events: OrderEventRecord[];
  env: DeliveryManagerEnv;
}): Promise<{ ok: true } | { ok: false; status: number; conflict?: boolean; error: string }> {
  const writes: MarketplaceAtomicWriteOp[] = [
    params.deliveryWrite.type === 'createIfAbsent'
      ? {
          type: 'createIfAbsent',
          callerFlow: 'EXTERNAL',
          collection: MARKETPLACE_COLLECTIONS.deliveries,
          docId: params.deliveryWrite.delivery.id,
          data: params.deliveryWrite.delivery as unknown as Record<string, unknown>,
        }
      : {
          type: 'updateIfVersion',
          callerFlow: 'EXTERNAL',
          collection: MARKETPLACE_COLLECTIONS.deliveries,
          docId: params.deliveryWrite.delivery.id,
          data: params.deliveryWrite.delivery as unknown as Record<string, unknown>,
          expectedUpdateTime: params.deliveryWrite.expectedUpdateTime,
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

export async function executeOrderDelivery(params: {
  orderId: string;
  deliveryType: unknown;
  outcomeStatus?: unknown; // 'DELIVERED' | 'FAILED'
  deliveryCode?: unknown;
  trackingCode?: unknown;
  carrier?: unknown;
  referenceNote?: unknown;
  failureReason?: unknown;
  markOrderFailed?: unknown;
  supplierRef?: unknown;
  supplierId?: unknown;
  idempotencyKey: unknown;
  adminUid: string;
  env: DeliveryManagerEnv;
  adapters?: DeliveryPersistenceAdapters;
  telegramFetchImpl?: TelegramFetchLike;
  userFetchImpl?: ConnectorFetchLike;
  auditAdapters?: NotificationAuditAdapters;
  nowMs?: number;
}): Promise<
  | {
      ok: true;
      idempotentReplay: boolean;
      delivery: DeliveryRecord;
      order: ExternalOrderRecord;
      events: OrderEventRecord[];
      userNotified: boolean;
      adminNotified: boolean;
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
    return {
      ok: false,
      status: 400,
      code: 'INVALID_IDEMPOTENCY_KEY',
      error: 'idempotencyKey non valida (min 8 caratteri).',
    };
  }
  const idempotencyKey = String(params.idempotencyKey).trim();

  const deliveryTypeRaw = String(params.deliveryType || '').trim().toUpperCase();
  if (!(SUPPORTED_DELIVERY_TYPES as readonly string[]).includes(deliveryTypeRaw)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_DELIVERY_TYPE',
      error: `deliveryType non valido. Ammessi: ${SUPPORTED_DELIVERY_TYPES.join(', ')}.`,
    };
  }
  const deliveryType = deliveryTypeRaw as DeliveryType;

  const outcomeRaw = String(params.outcomeStatus || 'DELIVERED').trim().toUpperCase();
  if (outcomeRaw !== 'DELIVERED' && outcomeRaw !== 'FAILED') {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_DELIVERY_OUTCOME',
      error: 'outcomeStatus deve essere DELIVERED o FAILED.',
    };
  }
  const outcomeStatus = outcomeRaw as 'DELIVERED' | 'FAILED';

  const secretFinding = findForbiddenSecretInPayload({
    deliveryCode: params.deliveryCode,
    trackingCode: params.trackingCode,
    carrier: params.carrier,
    referenceNote: params.referenceNote,
    failureReason: params.failureReason,
    supplierRef: params.supplierRef,
    supplierId: params.supplierId,
  });
  if (secretFinding) {
    return { ok: false, status: 400, code: 'FORBIDDEN_SECRET_CONTENT', error: secretFinding };
  }

  const getOrder = params.adapters?.getOrderWithMeta || defaultGetOrderWithMeta;
  const getDelivery = params.adapters?.getDeliveryWithMeta || defaultGetDeliveryWithMeta;
  const getDeliveryReq = params.adapters?.getDeliveryRequestWithMeta || defaultGetDeliveryRequestWithMeta;
  const commitAtomic = params.adapters?.commitDeliveryAtomic || defaultCommitDeliveryAtomic;

  const deliveryId = deriveDeliveryDocId(params.orderId);
  const reqId = deriveDeliveryRequestDocId(params.orderId, idempotencyKey);

  const [orderRes, existingDelRes, existingReqRes] = await Promise.all([
    getOrder(params.orderId, params.env),
    getDelivery(deliveryId, params.env),
    getDeliveryReq(reqId, params.env),
  ]);

  if (orderRes.ok === false && 'error' in orderRes) {
    return { ok: false, status: orderRes.status, code: 'FIRESTORE_READ_ERROR', error: orderRes.error };
  }
  if (!orderRes.record) {
    return { ok: false, status: 404, code: 'ORDER_NOT_FOUND', error: 'Ordine esterno non trovato.' };
  }
  if (existingDelRes.ok === false && 'error' in existingDelRes) {
    return { ok: false, status: existingDelRes.status, code: 'FIRESTORE_READ_ERROR', error: existingDelRes.error };
  }
  if (existingReqRes.ok === false && 'error' in existingReqRes) {
    return { ok: false, status: existingReqRes.status, code: 'FIRESTORE_READ_ERROR', error: existingReqRes.error };
  }

  const { order: currentOrder, updateTime: orderUpdateTime } = orderRes.record;
  const existingDeliveryMeta = existingDelRes.record;

  // Idempotenza prima di qualsiasi cifratura/scrittura
  if (
    existingDeliveryMeta &&
    (existingDeliveryMeta.delivery.idempotencyKey === idempotencyKey || existingReqRes.record !== null)
  ) {
    return {
      ok: true,
      idempotentReplay: true,
      delivery: existingDeliveryMeta.delivery,
      order: stripEncryptedOrderFields(currentOrder),
      events: [],
      userNotified: false,
      adminNotified: false,
    };
  }

  if (existingDeliveryMeta?.delivery.status === 'DELIVERED' || currentOrder.status === 'DELIVERED') {
    return {
      ok: false,
      status: 409,
      code: 'ORDER_ALREADY_DELIVERED',
      error: 'L’ordine risulta già consegnato (DELIVERED).',
    };
  }

  if (
    currentOrder.status !== 'PAYMENT_CONFIRMED' &&
    currentOrder.status !== 'PROCESSING' &&
    currentOrder.status !== 'SUPPLIER_PAID'
  ) {
    return {
      ok: false,
      status: 409,
      code: 'INVALID_ORDER_STATE',
      error: `Consegna non ammessa dallo stato ${currentOrder.status} (richiesto PAYMENT_CONFIRMED, PROCESSING o SUPPLIER_PAID).`,
    };
  }

  if (!currentOrder.paymentTxHash) {
    return {
      ok: false,
      status: 409,
      code: 'MISSING_CONFIRMED_TX',
      error: 'Impossibile consegnare un ordine privo di pagamento confermato on-chain.',
    };
  }

  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const nextAttempts = (existingDeliveryMeta?.delivery.attempts || 0) + 1;

  // Ramo tentativo consegna fallito (tracciabile e ritentabile)
  if (outcomeStatus === 'FAILED') {
    const cleanFailure = typeof params.failureReason === 'string' ? params.failureReason.trim().slice(0, 300) : '';
    if (!cleanFailure) {
      return {
        ok: false,
        status: 400,
        code: 'FAILURE_REASON_REQUIRED',
        error: 'failureReason obbligatoria quando outcomeStatus è FAILED.',
      };
    }

    const deliveryRecord: DeliveryRecord = {
      id: deliveryId,
      flow: 'EXTERNAL',
      orderId: currentOrder.id,
      ownerUid: currentOrder.userUid,
      deliveryType,
      status: 'FAILED',
      failureReason: cleanFailure,
      attempts: nextAttempts,
      idempotencyKey,
      createdAt: existingDeliveryMeta?.delivery.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const requestRecord: ExternalRequestRecord = {
      id: reqId,
      flow: 'EXTERNAL',
      orderId: currentOrder.id,
      requestType: 'DELIVER_ITEM',
      status: 'FAILED',
      idempotencyKey: `req_${idempotencyKey}`,
      attempts: nextAttempts,
      maxAttempts: 5,
      lastError: cleanFailure,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const shouldFailOrder = params.markOrderFailed === true;
    let updatedOrderPayload: { order: ExternalOrderRecord; expectedUpdateTime: string } | undefined;
    let nextOrder = currentOrder;

    const events: OrderEventRecord[] = [];
    if (shouldFailOrder) {
      if (!canTransitionExternalOrderState(currentOrder.status, 'FAILED')) {
        return {
          ok: false,
          status: 409,
          code: 'INVALID_STATE_TRANSITION',
          error: `Transizione a FAILED non consentita da ${currentOrder.status}.`,
        };
      }
      const failEvt = buildAppendOnlyOrderEvent({
        id: deriveDeliveryEventDocId(currentOrder.id, 'order_failed', idempotencyKey),
        orderId: currentOrder.id,
        eventType: 'ORDER_STATE_FAILED',
        fromState: currentOrder.status,
        toState: 'FAILED',
        actorType: 'ADMIN',
        actorUid: cleanAdminUid,
        reason: `Consegna fallita (#${nextAttempts}): ${cleanFailure}`,
        correlationId: deliveryId,
        idempotencyKey: `evt_del_fail:${idempotencyKey}`,
        nowIso,
      });
      if (failEvt.ok === false && 'error' in failEvt) {
        return { ok: false, status: 400, code: 'EVENT_BUILD_FAILED', error: failEvt.error };
      }
      events.push(failEvt.record);
      nextOrder = {
        ...currentOrder,
        status: 'FAILED',
        failureReason: cleanFailure,
        updatedAt: nowIso,
      };
      updatedOrderPayload = { order: nextOrder, expectedUpdateTime: orderUpdateTime };
    } else {
      const attemptEvt = buildAppendOnlyOrderEvent({
        id: deriveDeliveryEventDocId(currentOrder.id, `attempt_failed_${nextAttempts}`, idempotencyKey),
        orderId: currentOrder.id,
        eventType: 'DELIVERY_ATTEMPT_FAILED',
        actorType: 'ADMIN',
        actorUid: cleanAdminUid,
        reason: `Tentativo consegna #${nextAttempts} fallito: ${cleanFailure}`,
        correlationId: deliveryId,
        idempotencyKey: `evt_del_try:${idempotencyKey}`,
        nowIso,
      });
      if (attemptEvt.ok === false && 'error' in attemptEvt) {
        return { ok: false, status: 400, code: 'EVENT_BUILD_FAILED', error: attemptEvt.error };
      }
      events.push(attemptEvt.record);
    }

    const commitRes = await commitAtomic({
      deliveryWrite: existingDeliveryMeta
        ? {
            type: 'updateIfVersion',
            delivery: deliveryRecord,
            expectedUpdateTime: existingDeliveryMeta.updateTime,
          }
        : { type: 'createIfAbsent', delivery: deliveryRecord },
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

    const safeOrder = stripEncryptedOrderFields(nextOrder);
    let hooks = { adminNotified: false, userNotified: false };
    if (safeOrder.status === 'FAILED') {
      hooks = await notifyOrderLifecycleHooks({
        order: safeOrder,
        reason: cleanFailure,
        idempotencyKey: `notif:${idempotencyKey}`,
        env: params.env,
        telegramFetchImpl: params.telegramFetchImpl,
        userFetchImpl: params.userFetchImpl,
        auditAdapters: params.auditAdapters,
        nowMs,
      });
    }

    return {
      ok: true,
      idempotentReplay: false,
      delivery: deliveryRecord,
      order: safeOrder,
      events,
      userNotified: hooks.userNotified,
      adminNotified: hooks.adminNotified,
    };
  }

  // Ramo consegna completata (`DELIVERED`)
  const inputSupplierRef = typeof params.supplierRef === 'string' ? params.supplierRef.trim() : '';
  const effectiveSupplierRef = inputSupplierRef || String(currentOrder.supplierRef || '').trim();
  if (!effectiveSupplierRef || effectiveSupplierRef.length > 128) {
    return {
      ok: false,
      status: 400,
      code: 'SUPPLIER_REF_REQUIRED',
      error: 'supplierRef tracciabile obbligatorio per completare la consegna (SUPPLIER_PAID -> DELIVERED).',
    };
  }

  const cleanNote =
    typeof params.referenceNote === 'string' && params.referenceNote.trim()
      ? params.referenceNote.trim().slice(0, 200)
      : undefined;
  const cleanCode = typeof params.deliveryCode === 'string' ? params.deliveryCode.trim() : '';
  const cleanTracking = typeof params.trackingCode === 'string' ? params.trackingCode.trim() : '';
  const cleanCarrier = typeof params.carrier === 'string' ? params.carrier.trim().slice(0, 64) : undefined;

  let encryptedDeliveryCode = currentOrder.encryptedDeliveryCode;
  let encryptedPayloadRef: string | undefined;

  if (deliveryType === 'CODE' || deliveryType === 'LINK') {
    if (!cleanCode || cleanCode.length > 512) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_DELIVERY_CODE',
        error: `deliveryCode obbligatorio per consegna di tipo ${deliveryType} (1..512 caratteri).`,
      };
    }
    try {
      encryptedDeliveryCode = encryptDeliveryCode(cleanCode, params.env);
      encryptedPayloadRef = `${MARKETPLACE_COLLECTIONS.externalOrders}/${currentOrder.id}#encryptedDeliveryCode`;
    } catch (err: any) {
      if (err instanceof DeliveryCipherError) {
        return { ok: false, status: err.status, code: err.code, error: err.message };
      }
      return {
        ok: false,
        status: 503,
        code: 'DELIVERY_ENCRYPTION_FAILED',
        error: err?.message || 'Errore di cifratura payload consegna.',
      };
    }
  } else if (deliveryType === 'SHIPMENT_TRACKING') {
    if (!cleanTracking || cleanTracking.length < 3 || cleanTracking.length > 128) {
      return {
        ok: false,
        status: 400,
        code: 'TRACKING_CODE_REQUIRED',
        error: 'trackingCode obbligatorio per spedizione fisica (3..128 caratteri).',
      };
    }
  } else if (deliveryType === 'CONFIRMATION' && cleanCode) {
    // Opzionale: se l'admin allega comunque un riferimento codice su CONFIRMATION, lo cifriamo
    try {
      encryptedDeliveryCode = encryptDeliveryCode(cleanCode, params.env);
      encryptedPayloadRef = `${MARKETPLACE_COLLECTIONS.externalOrders}/${currentOrder.id}#encryptedDeliveryCode`;
    } catch (err: any) {
      if (err instanceof DeliveryCipherError) {
        return { ok: false, status: err.status, code: err.code, error: err.message };
      }
      return {
        ok: false,
        status: 503,
        code: 'DELIVERY_ENCRYPTION_FAILED',
        error: err?.message || 'Errore cifratura conferma.',
      };
    }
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
        ? 'Presa in carico ordine confermato per consegna.'
        : toState === 'SUPPLIER_PAID'
          ? `Acquisto esterno registrato con riferimento ${effectiveSupplierRef}.`
          : deliveryType === 'SHIPMENT_TRACKING'
            ? `Spedizione registrata con tracking ${cleanTracking}${cleanCarrier ? ` (${cleanCarrier})` : ''}.`
            : deliveryType === 'CONFIRMATION'
              ? 'Consegna/ricarica confermata senza PIN.'
              : `Consegna digitale (${deliveryType}) cifrata AES-256-GCM completata.`;

    const evtRes = buildAppendOnlyOrderEvent({
      id: deriveDeliveryEventDocId(currentOrder.id, `del_${toState}`, idempotencyKey),
      orderId: currentOrder.id,
      eventType: `ORDER_STATE_${toState}`,
      fromState,
      toState,
      actorType: 'ADMIN',
      actorUid: cleanAdminUid,
      reason: stepReason,
      correlationId: effectiveSupplierRef,
      idempotencyKey: `evt_del:${idempotencyKey}:${toState}`,
      nowIso,
    });
    if (evtRes.ok === false && 'error' in evtRes) {
      return { ok: false, status: 400, code: 'EVENT_BUILD_FAILED', error: evtRes.error };
    }
    events.push(evtRes.record);
  }

  const cleanSupplierId =
    typeof params.supplierId === 'string' && params.supplierId.trim()
      ? params.supplierId.trim().slice(0, 64)
      : currentOrder.supplierId;

  const summaryNote =
    cleanNote ||
    (deliveryType === 'SHIPMENT_TRACKING'
      ? `Spedizione tracciabile${cleanCarrier ? ` tramite ${cleanCarrier}` : ''}.`
      : deliveryType === 'CONFIRMATION'
        ? 'Servizio completato e confermato.'
        : 'Contenuto digitale disponibile in area ordini.');

  const deliverySummary: ExternalOrderDeliverySummary = {
    deliveryType,
    referenceNote: summaryNote,
    ...(deliveryType === 'SHIPMENT_TRACKING' ? { trackingCode: cleanTracking } : {}),
    ...(deliveryType === 'SHIPMENT_TRACKING' && cleanCarrier ? { carrier: cleanCarrier } : {}),
    deliveredAt: nowIso,
  };

  const deliveryRecord: DeliveryRecord = {
    id: deliveryId,
    flow: 'EXTERNAL',
    orderId: currentOrder.id,
    ownerUid: currentOrder.userUid,
    deliveryType,
    status: 'DELIVERED',
    ...(encryptedPayloadRef ? { encryptedPayloadRef } : {}),
    ...(deliveryType === 'SHIPMENT_TRACKING' ? { trackingCode: cleanTracking } : {}),
    ...(deliveryType === 'SHIPMENT_TRACKING' && cleanCarrier ? { carrier: cleanCarrier } : {}),
    referenceNote: summaryNote,
    attempts: nextAttempts,
    idempotencyKey,
    deliveredAt: nowIso,
    createdAt: existingDeliveryMeta?.delivery.createdAt || nowIso,
    updatedAt: nowIso,
  };

  const requestRecord: ExternalRequestRecord = {
    id: reqId,
    flow: 'EXTERNAL',
    orderId: currentOrder.id,
    requestType: 'DELIVER_ITEM',
    status: 'SUCCEEDED',
    idempotencyKey: `req_${idempotencyKey}`,
    attempts: nextAttempts,
    maxAttempts: 5,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const nextOrder: ExternalOrderRecord = {
    ...currentOrder,
    status: 'DELIVERED',
    ...(cleanSupplierId ? { supplierId: cleanSupplierId } : {}),
    supplierRef: effectiveSupplierRef.slice(0, 128),
    ...(encryptedDeliveryCode ? { encryptedDeliveryCode } : {}),
    deliveredAt: nowIso,
    deliveredByAdminUid: cleanAdminUid.slice(0, 128),
    deliverySummary,
    updatedAt: nowIso,
  };

  const commitRes = await commitAtomic({
    deliveryWrite: existingDeliveryMeta
      ? {
          type: 'updateIfVersion',
          delivery: deliveryRecord,
          expectedUpdateTime: existingDeliveryMeta.updateTime,
        }
      : { type: 'createIfAbsent', delivery: deliveryRecord },
    requestRecord,
    updatedOrder: { order: nextOrder, expectedUpdateTime: orderUpdateTime },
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

  const safeOrder = stripEncryptedOrderFields(nextOrder);
  const hooks = await notifyOrderLifecycleHooks({
    order: safeOrder,
    idempotencyKey: `notif:${idempotencyKey}`,
    env: params.env,
    telegramFetchImpl: params.telegramFetchImpl,
    userFetchImpl: params.userFetchImpl,
    auditAdapters: params.auditAdapters,
    nowMs,
  });

  return {
    ok: true,
    idempotentReplay: false,
    delivery: deliveryRecord,
    order: safeOrder,
    events,
    userNotified: hooks.userNotified,
    adminNotified: hooks.adminNotified,
  };
}

export async function getOrderDeliveryForActor(params: {
  orderId: string;
  actor: { type: 'USER' | 'ADMIN'; uid?: string; isAdmin?: boolean };
  env: DeliveryManagerEnv;
  adapters?: DeliveryPersistenceAdapters;
}): Promise<
  | {
      ok: true;
      orderId: string;
      orderStatus: ExternalOrderState;
      delivery: DeliveryRecord | null;
      deliverySummary: ExternalOrderDeliverySummary | null;
      deliveryCode: string | null;
    }
  | { ok: false; status: number; code: string; error: string }
> {
  if (!isValidFirestoreDocId(params.orderId)) {
    return { ok: false, status: 400, code: 'INVALID_ORDER_ID', error: 'orderId non valido.' };
  }

  const getOrder = params.adapters?.getOrderWithMeta || defaultGetOrderWithMeta;
  const getDelivery = params.adapters?.getDeliveryWithMeta || defaultGetDeliveryWithMeta;

  const orderRes = await getOrder(params.orderId, params.env);
  if (orderRes.ok === false && 'error' in orderRes) {
    return { ok: false, status: orderRes.status, code: 'FIRESTORE_READ_ERROR', error: orderRes.error };
  }
  if (!orderRes.record) {
    return { ok: false, status: 404, code: 'ORDER_NOT_FOUND', error: 'Ordine esterno non trovato.' };
  }

  const order = orderRes.record.order;
  if (!params.actor.isAdmin && order.userUid !== params.actor.uid) {
    return { ok: false, status: 403, code: 'ORDER_ACCESS_DENIED', error: 'Non hai accesso a questa consegna.' };
  }

  const deliveryRes = await getDelivery(deriveDeliveryDocId(order.id), params.env);
  if (deliveryRes.ok === false && 'error' in deliveryRes) {
    return { ok: false, status: deliveryRes.status, code: 'FIRESTORE_READ_ERROR', error: deliveryRes.error };
  }

  let deliveryCode: string | null = null;
  if (
    order.status === 'DELIVERED' &&
    typeof order.encryptedDeliveryCode === 'string' &&
    order.encryptedDeliveryCode.trim().length > 0
  ) {
    try {
      deliveryCode = decryptDeliveryCode(order.encryptedDeliveryCode, params.env);
    } catch (err: any) {
      if (err instanceof DeliveryCipherError) {
        return { ok: false, status: err.status, code: err.code, error: err.message };
      }
      return {
        ok: false,
        status: 500,
        code: 'DELIVERY_DECRYPTION_FAILED',
        error: 'Impossibile decifrare il contenuto della consegna.',
      };
    }
  }

  return {
    ok: true,
    orderId: order.id,
    orderStatus: order.status,
    delivery: deliveryRes.record ? deliveryRes.record.delivery : null,
    deliverySummary: order.deliverySummary || null,
    deliveryCode,
  };
}
