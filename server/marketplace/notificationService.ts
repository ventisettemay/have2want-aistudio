/**
 * Notification Service (Fase 7 — Notifiche Utente + Audit Order Events + Delega Admin Telegram).
 *
 * VINCOLI DI SICUREZZA:
 *  - Isolato al flusso EXTERNAL (`toCustomerOrderStatusView`-style: zero dettagli exchange/USDT/fornitori).
 *  - MAI includere `deliveryCode` in chiaro, ciphertext AES-GCM, seed o API key nei payload esterni.
 *  - Canale webhook utente configurabile via env (`bearer` | `basic` | `oauth2`) protetto anti-SSRF
 *    (`https:` obbligatorio, `CONNECTOR_ALLOWED_HOSTS`, blocco loopback/rete privata, fail-closed 503).
 *  - Audit append-only su `order_events` per tracciare invii/esiti senza nuove collezioni Firestore.
 *  - Non-bloccante nei hook automatici: non annulla mai una transazione/consegna già confermata.
 */

import crypto from 'node:crypto';
import { findForbiddenSecretInPayload } from './accessGuard';
import {
  getAdminNotifierStatus,
  notifyAdminOrderAlert,
  notifyAdminOrderConfirmed,
  type AdminNotifierEnv,
  type TelegramFetchLike,
} from './adminNotifier';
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
  isMarketplaceFirestoreConfigured,
  type MarketplaceDbEnv,
} from './firestoreSchema';
import {
  MARKETPLACE_COLLECTIONS,
  type ExternalOrderRecord,
  type ExternalOrderState,
  type OrderEventRecord,
} from './types';

export type UserNotifiableOrderState =
  | 'PAYMENT_CONFIRMED'
  | 'DELIVERED'
  | 'FAILED'
  | 'REFUND_PENDING'
  | 'REFUNDED';

export const USER_NOTIFIABLE_STATES: readonly UserNotifiableOrderState[] = [
  'PAYMENT_CONFIRMED',
  'DELIVERED',
  'FAILED',
  'REFUND_PENDING',
  'REFUNDED',
] as const;

export interface NotificationServiceEnv extends AdminNotifierEnv, MarketplaceDbEnv {
  USER_NOTIFICATION_WEBHOOK_URL?: string;
  USER_NOTIFICATION_AUTH_MODE?: string;
  USER_NOTIFICATION_API_KEY?: string;
  USER_NOTIFICATION_API_SECRET?: string;
  USER_NOTIFICATION_OAUTH_TOKEN_URL?: string;
  USER_NOTIFICATION_OAUTH_CLIENT_ID?: string;
  USER_NOTIFICATION_OAUTH_CLIENT_SECRET?: string;
  USER_NOTIFICATION_OAUTH_AUDIENCE?: string;
  USER_NOTIFICATION_OAUTH_SCOPE?: string;
  USER_NOTIFICATION_APP_URL?: string;
  CONNECTOR_ALLOWED_HOSTS?: string;
}

export interface NotificationServiceStatus {
  flow: 'EXTERNAL';
  userWebhookConfigured: boolean;
  adminTelegramConfigured: boolean;
  authMode: ConnectorAuthMode | 'invalid';
  hasAppUrl: boolean;
  allowedUserEvents: readonly UserNotifiableOrderState[];
  exposesDeliveryCodeInNotifications: false;
  failClosed: true;
}

export interface UserNotificationPayload {
  notificationId: string;
  flow: 'EXTERNAL';
  eventType: `ORDER_${UserNotifiableOrderState}`;
  orderId: string;
  userUid: string;
  productId: string;
  category: ExternalOrderRecord['category'];
  status: string;
  statusLabel: string;
  amountPi: number;
  title: string;
  message: string;
  deliveryType?: 'CODE' | 'LINK' | 'CONFIRMATION' | 'SHIPMENT_TRACKING';
  trackingCode?: string;
  carrier?: string;
  orderUrl?: string;
  createdAt: string;
}

export interface NotificationAuditAdapters {
  commitAuditEvent?: (
    event: OrderEventRecord,
    env: NotificationServiceEnv
  ) => Promise<{ ok: true } | { ok: false; status: number; conflict?: boolean; error: string }>;
}

function normalizeUserAppUrl(raw: unknown): string | null {
  const clean = typeof raw === 'string' ? raw.trim() : '';
  if (!clean) return null;
  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password || parsed.hash) return null;
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return null;
  }
  return parsed.toString().replace(/\/+$/, '');
}

function buildUserHttpConfig(env: NotificationServiceEnv):
  | { ok: true; config: ConnectorHttpConfig }
  | { ok: false; status: number; code: string; error: string } {
  const authMode = normalizeConnectorAuthMode(env.USER_NOTIFICATION_AUTH_MODE);
  if (!authMode) {
    return {
      ok: false,
      status: 503,
      code: 'USER_NOTIFIER_AUTH_MODE_INVALID',
      error: 'USER_NOTIFICATION_AUTH_MODE non valido (attesi bearer, basic o oauth2).',
    };
  }
  return {
    ok: true,
    config: {
      providerName: 'user_notification_webhook',
      apiUrl: String(env.USER_NOTIFICATION_WEBHOOK_URL || '').trim(),
      authMode,
      apiKey: env.USER_NOTIFICATION_API_KEY,
      apiSecret: env.USER_NOTIFICATION_API_SECRET,
      oauthTokenUrl: env.USER_NOTIFICATION_OAUTH_TOKEN_URL,
      oauthClientId: env.USER_NOTIFICATION_OAUTH_CLIENT_ID,
      oauthClientSecret: env.USER_NOTIFICATION_OAUTH_CLIENT_SECRET,
      oauthAudience: env.USER_NOTIFICATION_OAUTH_AUDIENCE,
      oauthScope: env.USER_NOTIFICATION_OAUTH_SCOPE,
      allowedHostsCsv: env.CONNECTOR_ALLOWED_HOSTS,
    },
  };
}

export function getNotificationServiceStatus(env: NotificationServiceEnv = {}): NotificationServiceStatus {
  const authMode = normalizeConnectorAuthMode(env.USER_NOTIFICATION_AUTH_MODE) || 'invalid';
  const built = buildUserHttpConfig(env);
  const userWebhookConfigured = built.ok ? validateConnectorHttpConfig(built.config).ok : false;
  const adminStatus = getAdminNotifierStatus(env);
  const hasAppUrl = normalizeUserAppUrl(env.USER_NOTIFICATION_APP_URL) !== null;

  return {
    flow: 'EXTERNAL',
    userWebhookConfigured,
    adminTelegramConfigured: adminStatus.configured,
    authMode,
    hasAppUrl,
    allowedUserEvents: USER_NOTIFIABLE_STATES,
    exposesDeliveryCodeInNotifications: false,
    failClosed: true,
  };
}

function mapSimpleCustomerStatus(state: ExternalOrderState): { status: string; statusLabel: string } {
  switch (state) {
    case 'PAYMENT_CONFIRMED':
      return { status: 'PAYMENT_RECEIVED', statusLabel: 'Pagamento ricevuto' };
    case 'DELIVERED':
      return { status: 'DELIVERED', statusLabel: 'Consegnato' };
    case 'FAILED':
      return { status: 'CANCELLED', statusLabel: 'Annullato' };
    case 'REFUND_PENDING':
      return { status: 'REFUND_PENDING', statusLabel: 'Rimborso in corso' };
    case 'REFUNDED':
      return { status: 'REFUNDED', statusLabel: 'Rimborsato' };
    case 'PROCESSING':
    case 'SUPPLIER_PAID':
      return { status: 'PREPARING', statusLabel: 'In preparazione' };
    case 'PAYMENT_DETECTED':
      return { status: 'PAYMENT_VERIFYING', statusLabel: 'Pagamento in verifica' };
    default:
      return { status: 'AWAITING_PAYMENT', statusLabel: 'In attesa di pagamento' };
  }
}

export function buildUserOrderUrl(appBaseUrl: string, orderId: string): string {
  return `${appBaseUrl.replace(/\/+$/, '')}/external/orders/${encodeURIComponent(orderId)}`;
}

function deriveNotificationId(orderId: string, state: string, idempotencyKey: string): string {
  const digest = crypto
    .createHash('sha256')
    .update(`${orderId}|notif|${state}|${idempotencyKey}`)
    .digest('hex')
    .slice(0, 20);
  return `ntf_${digest}`;
}

export function buildUserOrderStatusNotification(params: {
  order: ExternalOrderRecord;
  idempotencyKey?: string;
  env?: NotificationServiceEnv;
  nowIso?: string;
}):
  | { ok: true; payload: UserNotificationPayload }
  | { ok: false; status: number; code: string; error: string } {
  const { order } = params;
  if (!USER_NOTIFIABLE_STATES.includes(order.status as UserNotifiableOrderState)) {
    return {
      ok: false,
      status: 409,
      code: 'ORDER_STATE_NOT_NOTIFIABLE',
      error: `Notifica utente non prevista per stato ${order.status} (ammessi: ${USER_NOTIFIABLE_STATES.join(', ')}).`,
    };
  }

  const state = order.status as UserNotifiableOrderState;
  const simple = mapSimpleCustomerStatus(state);
  const appUrl = params.env ? normalizeUserAppUrl(params.env.USER_NOTIFICATION_APP_URL) : null;
  const orderUrl = appUrl ? buildUserOrderUrl(appUrl, order.id) : undefined;
  const nowIso = params.nowIso || new Date().toISOString();
  const idemKey = params.idempotencyKey || `${order.id}:${state}`;

  let title = `Aggiornamento ordine ${order.id}`;
  let message = `Il tuo ordine per ${order.productId} è ora in stato: ${simple.statusLabel}.`;

  if (state === 'DELIVERED') {
    const dt = order.deliverySummary?.deliveryType;
    if (dt === 'SHIPMENT_TRACKING') {
      const carrier = order.deliverySummary?.carrier ? ` (${order.deliverySummary.carrier})` : '';
      const tracking = order.deliverySummary?.trackingCode
        ? ` Tracking: ${order.deliverySummary.trackingCode}.`
        : '';
      title = 'Ordine spedito e tracciabile';
      message = `Il tuo ordine ${order.productId} è stato evaso${carrier}.${tracking} Apri l'ordine in app per i dettagli.`;
    } else if (dt === 'CONFIRMATION') {
      title = 'Ordine completato';
      message = `Il servizio/ricarica per ${order.productId} è stato completato. Apri l'ordine in app per la conferma.`;
    } else {
      title = 'Ordine consegnato — codice pronto in app';
      message = `Il tuo ordine ${order.productId} (${order.amountPiExpected} π) è stato consegnato. Apri la sezione ordini in app per visualizzare il contenuto protetto.`;
    }
  } else if (state === 'PAYMENT_CONFIRMED') {
    title = 'Pagamento confermato on-chain';
    message = `Pagamento di ${order.amountPiExpected} π confermato per ${order.productId}. Stiamo preparando la consegna.`;
  } else if (state === 'FAILED') {
    title = 'Ordine annullato';
    message = `L'ordine ${order.productId} non è stato completato ed è stato chiuso (${simple.statusLabel}).`;
  } else if (state === 'REFUND_PENDING') {
    title = 'Rimborso in corso';
    message = `Abbiamo avviato la procedura di rimborso per l'ordine ${order.productId}.`;
  } else if (state === 'REFUNDED') {
    title = 'Rimborso completato';
    message = `Il rimborso per l'ordine ${order.productId} è stato registrato.`;
  }

  const payload: UserNotificationPayload = {
    notificationId: deriveNotificationId(order.id, state, idemKey),
    flow: 'EXTERNAL',
    eventType: `ORDER_${state}`,
    orderId: order.id,
    userUid: order.userUid,
    productId: order.productId,
    category: order.category,
    status: simple.status,
    statusLabel: simple.statusLabel,
    amountPi: order.amountPiExpected,
    title,
    message,
    ...(order.deliverySummary?.deliveryType ? { deliveryType: order.deliverySummary.deliveryType } : {}),
    ...(order.deliverySummary?.trackingCode ? { trackingCode: order.deliverySummary.trackingCode } : {}),
    ...(order.deliverySummary?.carrier ? { carrier: order.deliverySummary.carrier } : {}),
    ...(orderUrl ? { orderUrl } : {}),
    createdAt: nowIso,
  };

  const secretFinding = findForbiddenSecretInPayload(payload);
  if (secretFinding) {
    return { ok: false, status: 400, code: 'FORBIDDEN_SECRET_IN_NOTIFICATION', error: secretFinding };
  }

  return { ok: true, payload };
}

async function defaultCommitAuditEvent(
  event: OrderEventRecord,
  env: NotificationServiceEnv
): Promise<{ ok: true } | { ok: false; status: number; conflict?: boolean; error: string }> {
  const res = await commitMarketplaceTransaction({
    writes: [
      {
        type: 'createIfAbsent',
        callerFlow: 'EXTERNAL',
        collection: MARKETPLACE_COLLECTIONS.orderEvents,
        docId: event.id,
        data: event as unknown as Record<string, unknown>,
      },
    ],
    env,
  });
  if (res.ok === false && 'error' in res) return res;
  return { ok: true };
}

export async function notifyUserOrderStatus(params: {
  order: ExternalOrderRecord;
  idempotencyKey?: string;
  env: NotificationServiceEnv;
  fetchImpl?: ConnectorFetchLike;
  adapters?: NotificationAuditAdapters;
  persistAuditEvent?: boolean;
  nowMs?: number;
}): Promise<
  | {
      ok: true;
      notificationId: string;
      status: number;
      payload: UserNotificationPayload;
      auditRecorded: boolean;
    }
  | { ok: false; status: number; code: string; error: string }
> {
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const idemKey =
    typeof params.idempotencyKey === 'string' && params.idempotencyKey.trim().length >= 8
      ? params.idempotencyKey.trim()
      : `notif_user:${params.order.id}:${params.order.status}`;

  const builtPayload = buildUserOrderStatusNotification({
    order: params.order,
    idempotencyKey: idemKey,
    env: params.env,
    nowIso,
  });
  if (builtPayload.ok === false && 'error' in builtPayload) {
    return builtPayload;
  }

  const httpCfg = buildUserHttpConfig(params.env);
  if (httpCfg.ok === false && 'error' in httpCfg) {
    return httpCfg;
  }
  const validation = validateConnectorHttpConfig(httpCfg.config);
  if (validation.ok === false && 'error' in validation) {
    return {
      ok: false,
      status: 503,
      code: 'USER_NOTIFIER_NOT_CONFIGURED',
      error: validation.error,
    };
  }

  const postRes = await postToConfiguredConnector({
    config: httpCfg.config,
    body: builtPayload.payload as unknown as Record<string, unknown>,
    idempotencyKey: idemKey,
    fetchImpl: params.fetchImpl,
    nowMs,
  });

  const shouldAudit =
    params.persistAuditEvent !== false &&
    (Boolean(params.adapters?.commitAuditEvent) || isMarketplaceFirestoreConfigured(params.env));

  let auditRecorded = false;
  if (shouldAudit) {
    const evtRes = buildAppendOnlyOrderEvent({
      id: `evt_${builtPayload.payload.notificationId}`,
      orderId: params.order.id,
      eventType: postRes.ok ? 'USER_NOTIFICATION_SENT' : 'USER_NOTIFICATION_FAILED',
      actorType: 'SYSTEM',
      reason: postRes.ok
        ? `Notifica utente inviata per stato ${params.order.status} (${builtPayload.payload.statusLabel}).`
        : `Invio notifica utente fallito per stato ${params.order.status}: ${postRes.ok === false && 'code' in postRes ? postRes.code : 'ERROR'}.`,
      correlationId: builtPayload.payload.notificationId,
      idempotencyKey: `audit:${idemKey}`,
      nowIso,
    });
    if (evtRes.ok) {
      try {
        const commitFn = params.adapters?.commitAuditEvent || defaultCommitAuditEvent;
        const auditRes = await commitFn(evtRes.record, params.env);
        auditRecorded = auditRes.ok;
      } catch {
        auditRecorded = false;
      }
    }
  }

  if (postRes.ok === false && 'error' in postRes) {
    return postRes;
  }

  return {
    ok: true,
    notificationId: builtPayload.payload.notificationId,
    status: postRes.status,
    payload: builtPayload.payload,
    auditRecorded,
  };
}

export interface OrderLifecycleNotificationOutcome {
  adminNotified: boolean;
  userNotified: boolean;
}

/**
 * Hook unificato e non-bloccante per notifiche Admin (Telegram) e Utente (Webhook HTTPS)
 * al completamento delle transizioni di stato o della consegna.
 */
export async function notifyOrderLifecycleHooks(params: {
  order: ExternalOrderRecord;
  reason?: string;
  idempotencyKey?: string;
  env: NotificationServiceEnv;
  telegramFetchImpl?: TelegramFetchLike;
  userFetchImpl?: ConnectorFetchLike;
  auditAdapters?: NotificationAuditAdapters;
  nowMs?: number;
}): Promise<OrderLifecycleNotificationOutcome> {
  let adminNotified = false;
  let userNotified = false;

  const state = params.order.status;

  if (state === 'PAYMENT_CONFIRMED') {
    try {
      const adminRes = await notifyAdminOrderConfirmed({
        order: params.order,
        env: params.env,
        fetchImpl: params.telegramFetchImpl,
      });
      adminNotified = adminRes.ok;
    } catch {
      adminNotified = false;
    }
  } else if (state === 'FAILED' || state === 'REFUND_PENDING') {
    try {
      const adminRes = await notifyAdminOrderAlert({
        order: params.order,
        headline:
          state === 'REFUND_PENDING'
            ? '🔄 RIMBORSO RICHIESTO / IN CORSO (External Engine)'
            : '⚠️ ORDINE FALLITO / ANNULLATO (External Engine)',
        reason: params.reason || params.order.failureReason,
        env: params.env,
        fetchImpl: params.telegramFetchImpl,
      });
      adminNotified = adminRes.ok;
    } catch {
      adminNotified = false;
    }
  }

  if (USER_NOTIFIABLE_STATES.includes(state as UserNotifiableOrderState)) {
    try {
      const userRes = await notifyUserOrderStatus({
        order: params.order,
        idempotencyKey: params.idempotencyKey,
        env: params.env,
        fetchImpl: params.userFetchImpl,
        adapters: params.auditAdapters,
        nowMs: params.nowMs,
      });
      userNotified = userRes.ok;
    } catch {
      userNotified = false;
    }
  }

  return { adminNotified, userNotified };
}
