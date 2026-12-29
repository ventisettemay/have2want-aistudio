import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import { describe, expect, it, vi } from 'vitest';
import {
  executeOrderDelivery,
  getDeliveryManagerStatus,
  getOrderDeliveryForActor,
  type DeliveryPersistenceAdapters,
  type StoredDeliveryWithMeta,
} from '../server/marketplace/deliveryManager';
import {
  buildUserOrderStatusNotification,
  getNotificationServiceStatus,
  notifyOrderLifecycleHooks,
  notifyUserOrderStatus,
} from '../server/marketplace/notificationService';
import {
  executeSupplierStep,
  type SupplierConnectorPersistenceAdapters,
} from '../server/marketplace/supplierConnector';
import { getExternalEngineStatus } from '../server/marketplace/externalEngineScaffold';
import { registerMarketplaceRoutes } from '../server/marketplace/routes';
import { resolvePiSandboxMode } from '../src/lib/piSdkService';
import type {
  DeliveryRecord,
  ExternalOrderRecord,
  ExternalRequestRecord,
  OrderEventRecord,
  SupplierTransactionRecord,
} from '../server/marketplace/types';

const TEST_AES_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const TEST_EXT_PUB = 'GDU66D6Y6Q2W2L4X3Q4L3A2A7T4X6J7S7H6A5D4F3G2H1J2K3L4M5N6P';
const BASE_NOW_MS = Date.parse('2026-12-28T16:00:00.000Z');

function makeOrder(overrides: Partial<ExternalOrderRecord> = {}): ExternalOrderRecord {
  const iso = new Date(BASE_NOW_MS).toISOString();
  return {
    id: 'extord_phase7_test_1',
    flow: 'EXTERNAL',
    userUid: 'user_buyer_7',
    productId: 'prod_gift_card_50',
    category: 'GIFT_CARD',
    status: 'SUPPLIER_PAID',
    priceLockId: 'lock_phase7_1',
    amountPiExpected: 25.5,
    amountStroopsExpected: '255000000',
    currencyRef: 'EUR',
    amountFiatRef: 25,
    paymentMemoCode: 'H2W_P7_001',
    paymentTxHash: 'a'.repeat(64),
    supplierRef: 'SUPP_ORDER_7001',
    idempotencyKey: 'idem_order_phase7_1',
    expiresAt: new Date(BASE_NOW_MS + 900_000).toISOString(),
    createdAt: iso,
    updatedAt: iso,
    ...overrides,
  };
}

function createInMemoryDeliveryHarness(initialOrder: ExternalOrderRecord) {
  const orders = new Map<string, { order: ExternalOrderRecord; updateTime: string }>();
  orders.set(initialOrder.id, { order: initialOrder, updateTime: initialOrder.updatedAt });
  const deliveries = new Map<string, StoredDeliveryWithMeta>();
  const requests = new Map<string, ExternalRequestRecord>();
  const events: OrderEventRecord[] = [];
  let versionCounter = 1;

  const adapters: DeliveryPersistenceAdapters = {
    getOrderWithMeta: async (orderId) => ({ ok: true, record: orders.get(orderId) || null }),
    getDeliveryWithMeta: async (deliveryId) => ({ ok: true, record: deliveries.get(deliveryId) || null }),
    getDeliveryRequestWithMeta: async (reqId) => ({ ok: true, record: requests.get(reqId) || null }),
    commitDeliveryAtomic: async (params) => {
      if (params.deliveryWrite.type === 'createIfAbsent') {
        if (deliveries.has(params.deliveryWrite.delivery.id)) {
          return { ok: false, status: 409, conflict: true, error: 'Delivery già esistente.' };
        }
      } else {
        const cur = deliveries.get(params.deliveryWrite.delivery.id);
        if (!cur || cur.updateTime !== params.deliveryWrite.expectedUpdateTime) {
          return { ok: false, status: 409, conflict: true, error: 'Conflitto versione delivery.' };
        }
      }

      if (params.updatedOrder) {
        const curOrd = orders.get(params.updatedOrder.order.id);
        if (!curOrd || curOrd.updateTime !== params.updatedOrder.expectedUpdateTime) {
          return { ok: false, status: 409, conflict: true, error: 'Conflitto versione ordine.' };
        }
      }

      const nextVer = `2026-12-28T16:00:${String(versionCounter++).padStart(2, '0')}.000Z`;
      deliveries.set(params.deliveryWrite.delivery.id, {
        delivery: params.deliveryWrite.delivery,
        updateTime: nextVer,
      });
      requests.set(params.requestRecord.id, params.requestRecord);
      events.push(...params.events);
      if (params.updatedOrder) {
        orders.set(params.updatedOrder.order.id, {
          order: params.updatedOrder.order,
          updateTime: nextVer,
        });
      }
      return { ok: true };
    },
  };

  return { orders, deliveries, requests, events, adapters };
}

describe('Fase 7 — Delivery Manager & Notification Service', () => {
  it('supporta CODE e LINK con cifratura AES-256-GCM, record in deliveries, zero esposizione in chiaro e fail-closed senza chiave', async () => {
    // 1) Fail-closed 503 se manca DELIVERY_CODE_ENCRYPTION_KEY per CODE/LINK
    const harnessNoKey = createInMemoryDeliveryHarness(makeOrder({ id: 'extord_nokey_1' }));
    const noKeyRes = await executeOrderDelivery({
      orderId: 'extord_nokey_1',
      deliveryType: 'CODE',
      deliveryCode: 'SECRET-PIN-1234',
      idempotencyKey: 'idem_del_nokey_1',
      adminUid: 'admin_1',
      env: {},
      adapters: harnessNoKey.adapters,
      nowMs: BASE_NOW_MS,
    });
    expect(noKeyRes.ok).toBe(false);
    if (noKeyRes.ok === false && 'code' in noKeyRes) {
      expect(noKeyRes.status).toBe(503);
      expect(noKeyRes.code).toBe('DELIVERY_ENCRYPTION_NOT_CONFIGURED');
    }
    expect(harnessNoKey.deliveries.size).toBe(0);

    // 2) CODE da PAYMENT_CONFIRMED -> attraversa PROCESSING -> SUPPLIER_PAID -> DELIVERED senza saltare stati
    const harnessCode = createInMemoryDeliveryHarness(
      makeOrder({
        id: 'extord_code_1',
        status: 'PAYMENT_CONFIRMED',
      })
    );
    const userWebhookFetch = vi.fn(async () => ({
      ok: true,
      status: 202,
      json: async () => ({ accepted: true }),
      text: async () => JSON.stringify({ accepted: true }),
    }));
    const envWithAll = {
      DELIVERY_CODE_ENCRYPTION_KEY: TEST_AES_KEY,
      CONNECTOR_ALLOWED_HOSTS: 'notify.example.com',
      USER_NOTIFICATION_WEBHOOK_URL: 'https://notify.example.com/webhooks/orders',
      USER_NOTIFICATION_AUTH_MODE: 'bearer',
      USER_NOTIFICATION_API_KEY: 'webhook_token_123456',
      USER_NOTIFICATION_APP_URL: 'https://shop.example.com',
    };

    const codeRes = await executeOrderDelivery({
      orderId: 'extord_code_1',
      deliveryType: 'CODE',
      deliveryCode: 'GIFT-XXXX-9999',
      supplierRef: 'SUPP_GIFT_42',
      referenceNote: 'Buono pronto',
      idempotencyKey: 'idem_del_code_1',
      adminUid: 'admin_1',
      env: envWithAll,
      adapters: harnessCode.adapters,
      userFetchImpl: userWebhookFetch,
      auditAdapters: {
        commitAuditEvent: async (evt) => {
          harnessCode.events.push(evt);
          return { ok: true };
        },
      },
      nowMs: BASE_NOW_MS,
    });

    expect(codeRes.ok).toBe(true);
    if (codeRes.ok) {
      expect(codeRes.delivery.deliveryType).toBe('CODE');
      expect(codeRes.delivery.status).toBe('DELIVERED');
      expect(codeRes.delivery.attempts).toBe(1);
      expect(codeRes.delivery.encryptedPayloadRef).toBe('external_orders/extord_code_1#encryptedDeliveryCode');
      expect(codeRes.order.status).toBe('DELIVERED');
      expect((codeRes.order as any).encryptedDeliveryCode).toBeUndefined();
      expect(codeRes.userNotified).toBe(true);

      // Verifica transizioni complete e audit notifica
      expect(harnessCode.events.slice(0, 3).map((e) => `${e.fromState}->${e.toState}`)).toEqual([
        'PAYMENT_CONFIRMED->PROCESSING',
        'PROCESSING->SUPPLIER_PAID',
        'SUPPLIER_PAID->DELIVERED',
      ]);
      expect(harnessCode.events.some((e) => e.eventType === 'USER_NOTIFICATION_SENT')).toBe(true);
      expect(harnessCode.requests.size).toBe(1);
      const reqSaved = Array.from(harnessCode.requests.values())[0];
      expect(reqSaved.requestType).toBe('DELIVER_ITEM');
      expect(reqSaved.status).toBe('SUCCEEDED');

      // Il webhook utente NON contiene MAI il deliveryCode in chiaro né il ciphertext
      expect(userWebhookFetch).toHaveBeenCalledTimes(1);
      const webhookBody = String((userWebhookFetch.mock.calls[0] as any)[1].body);
      expect(webhookBody).not.toContain('GIFT-XXXX-9999');
      expect(webhookBody).toContain('Ordine consegnato');
      expect(webhookBody).toContain('Consegnato');
    }

    // 3) Lettura consegna autorizzata (owner decifra CODE, altro utente 403)
    const otherRes = await getOrderDeliveryForActor({
      orderId: 'extord_code_1',
      actor: { type: 'USER', uid: 'user_intruder', isAdmin: false },
      env: envWithAll,
      adapters: harnessCode.adapters,
    });
    expect(otherRes.ok).toBe(false);
    if (otherRes.ok === false && 'code' in otherRes) {
      expect(otherRes.status).toBe(403);
    }

    const ownerRes = await getOrderDeliveryForActor({
      orderId: 'extord_code_1',
      actor: { type: 'USER', uid: 'user_buyer_7', isAdmin: false },
      env: envWithAll,
      adapters: harnessCode.adapters,
    });
    expect(ownerRes.ok).toBe(true);
    if (ownerRes.ok) {
      expect(ownerRes.deliveryCode).toBe('GIFT-XXXX-9999');
      expect(ownerRes.delivery?.deliveryType).toBe('CODE');
    }

    // 4) LINK cifrato
    const harnessLink = createInMemoryDeliveryHarness(
      makeOrder({ id: 'extord_link_1', productId: 'prod_voucher_link' })
    );
    const linkRes = await executeOrderDelivery({
      orderId: 'extord_link_1',
      deliveryType: 'LINK',
      deliveryCode: 'https://redeem.partner.test/claim?t=abc123',
      idempotencyKey: 'idem_del_link_1',
      adminUid: 'admin_1',
      env: { DELIVERY_CODE_ENCRYPTION_KEY: TEST_AES_KEY },
      adapters: harnessLink.adapters,
      nowMs: BASE_NOW_MS,
    });
    expect(linkRes.ok).toBe(true);
    if (linkRes.ok) {
      expect(linkRes.delivery.deliveryType).toBe('LINK');
      expect(JSON.stringify(linkRes.delivery)).not.toContain('redeem.partner.test');
      const storedOrder = harnessLink.orders.get('extord_link_1')!.order;
      expect(storedOrder.encryptedDeliveryCode).toBeTruthy();
      expect(storedOrder.encryptedDeliveryCode).not.toContain('redeem.partner.test');
    }
  });

  it('supporta CONFIRMATION e SHIPMENT_TRACKING (senza richiedere cifratura PIN) e rifiuta tracking mancante', async () => {
    // CONFIRMATION (es. MOBILE_TOPUP)
    const harnessConf = createInMemoryDeliveryHarness(
      makeOrder({ id: 'extord_conf_1', category: 'MOBILE_TOPUP', productId: 'prod_topup_20' })
    );
    const confRes = await executeOrderDelivery({
      orderId: 'extord_conf_1',
      deliveryType: 'CONFIRMATION',
      referenceNote: 'Ricarica accreditata sul numero indicato.',
      idempotencyKey: 'idem_del_conf_1',
      adminUid: 'admin_1',
      env: {},
      adapters: harnessConf.adapters,
      nowMs: BASE_NOW_MS,
    });
    expect(confRes.ok).toBe(true);
    if (confRes.ok) {
      expect(confRes.delivery.deliveryType).toBe('CONFIRMATION');
      expect(confRes.delivery.status).toBe('DELIVERED');
      expect(confRes.order.deliverySummary?.deliveryType).toBe('CONFIRMATION');
    }

    // SHIPMENT_TRACKING — mancante trackingCode -> 400
    const harnessShip = createInMemoryDeliveryHarness(
      makeOrder({ id: 'extord_ship_1', category: 'PHYSICAL_PRODUCT', productId: 'prod_hw_wallet' })
    );
    const badShip = await executeOrderDelivery({
      orderId: 'extord_ship_1',
      deliveryType: 'SHIPMENT_TRACKING',
      carrier: 'DHL',
      idempotencyKey: 'idem_del_ship_bad',
      adminUid: 'admin_1',
      env: {},
      adapters: harnessShip.adapters,
      nowMs: BASE_NOW_MS,
    });
    expect(badShip.ok).toBe(false);
    if (badShip.ok === false && 'code' in badShip) {
      expect(badShip.status).toBe(400);
      expect(badShip.code).toBe('TRACKING_CODE_REQUIRED');
    }

    // SHIPMENT_TRACKING valido -> DELIVERED con trackingCode e carrier
    const shipRes = await executeOrderDelivery({
      orderId: 'extord_ship_1',
      deliveryType: 'SHIPMENT_TRACKING',
      trackingCode: 'DHL-IT-99887766',
      carrier: 'DHL Express',
      idempotencyKey: 'idem_del_ship_ok',
      adminUid: 'admin_1',
      env: {},
      adapters: harnessShip.adapters,
      nowMs: BASE_NOW_MS,
    });
    expect(shipRes.ok).toBe(true);
    if (shipRes.ok) {
      expect(shipRes.delivery.deliveryType).toBe('SHIPMENT_TRACKING');
      expect(shipRes.delivery.trackingCode).toBe('DHL-IT-99887766');
      expect(shipRes.delivery.carrier).toBe('DHL Express');
      expect(shipRes.order.deliverySummary?.trackingCode).toBe('DHL-IT-99887766');
      expect(shipRes.order.deliverySummary?.carrier).toBe('DHL Express');
    }
  });

  it('gestisce fallimento consegna, retry con incremento attempts, idempotenza e blocco ordine già consegnato', async () => {
    const harness = createInMemoryDeliveryHarness(makeOrder({ id: 'extord_retry_1' }));

    // Tentativo 1: FAILED (ordine resta SUPPLIER_PAID per consentire retry)
    const try1 = await executeOrderDelivery({
      orderId: 'extord_retry_1',
      deliveryType: 'CODE',
      outcomeStatus: 'FAILED',
      failureReason: 'Stock fornitore temporaneamente esaurito',
      idempotencyKey: 'idem_try_1',
      adminUid: 'admin_1',
      env: { DELIVERY_CODE_ENCRYPTION_KEY: TEST_AES_KEY },
      adapters: harness.adapters,
      nowMs: BASE_NOW_MS,
    });
    expect(try1.ok).toBe(true);
    if (try1.ok) {
      expect(try1.delivery.status).toBe('FAILED');
      expect(try1.delivery.attempts).toBe(1);
      expect(try1.delivery.failureReason).toContain('Stock fornitore');
      expect(try1.order.status).toBe('SUPPLIER_PAID');
    }

    // Retry (Tentativo 2) con successo -> attempts passa a 2
    const try2 = await executeOrderDelivery({
      orderId: 'extord_retry_1',
      deliveryType: 'CODE',
      deliveryCode: 'RETRY-PIN-2026',
      idempotencyKey: 'idem_try_2',
      adminUid: 'admin_1',
      env: { DELIVERY_CODE_ENCRYPTION_KEY: TEST_AES_KEY },
      adapters: harness.adapters,
      nowMs: BASE_NOW_MS + 5000,
    });
    expect(try2.ok).toBe(true);
    if (try2.ok) {
      expect(try2.idempotentReplay).toBe(false);
      expect(try2.delivery.status).toBe('DELIVERED');
      expect(try2.delivery.attempts).toBe(2);
      expect(try2.order.status).toBe('DELIVERED');
    }

    // Idempotenza: stesso idempotencyKey -> replay senza duplicare notifiche o scritture
    const replay = await executeOrderDelivery({
      orderId: 'extord_retry_1',
      deliveryType: 'CODE',
      deliveryCode: 'RETRY-PIN-2026',
      idempotencyKey: 'idem_try_2',
      adminUid: 'admin_1',
      env: { DELIVERY_CODE_ENCRYPTION_KEY: TEST_AES_KEY },
      adapters: harness.adapters,
      nowMs: BASE_NOW_MS + 6000,
    });
    expect(replay.ok).toBe(true);
    if (replay.ok) {
      expect(replay.idempotentReplay).toBe(true);
      expect(replay.userNotified).toBe(false);
      expect(replay.delivery.attempts).toBe(2);
    }

    // Nuovo idempotencyKey su ordine già DELIVERED -> 409 ORDER_ALREADY_DELIVERED
    const dup = await executeOrderDelivery({
      orderId: 'extord_retry_1',
      deliveryType: 'CODE',
      deliveryCode: 'ANOTHER-PIN',
      idempotencyKey: 'idem_try_3',
      adminUid: 'admin_1',
      env: { DELIVERY_CODE_ENCRYPTION_KEY: TEST_AES_KEY },
      adapters: harness.adapters,
      nowMs: BASE_NOW_MS + 7000,
    });
    expect(dup.ok).toBe(false);
    if (dup.ok === false && 'code' in dup) {
      expect(dup.status).toBe(409);
      expect(dup.code).toBe('ORDER_ALREADY_DELIVERED');
    }
  });

  it('Notification Service: fail-closed 503, anti-SSRF, etichette semplici, zero codici/segreti e hook Telegram+Utente', async () => {
    expect(getNotificationServiceStatus({}).userWebhookConfigured).toBe(false);

    // 1) Fail-closed 503 se webhook utente non configurato
    const unconfRes = await notifyUserOrderStatus({
      order: makeOrder({ status: 'DELIVERED' }),
      env: {},
    });
    expect(unconfRes.ok).toBe(false);
    if (unconfRes.ok === false && 'status' in unconfRes) {
      expect(unconfRes.status).toBe(503);
    }

    // 2) Blocco anti-SSRF su HTTP / localhost / host non in CONNECTOR_ALLOWED_HOSTS
    const ssrfRes = await notifyUserOrderStatus({
      order: makeOrder({ status: 'REFUNDED' }),
      env: {
        CONNECTOR_ALLOWED_HOSTS: 'notify.example.com',
        USER_NOTIFICATION_WEBHOOK_URL: 'http://127.0.0.1:8080/hook',
        USER_NOTIFICATION_AUTH_MODE: 'bearer',
        USER_NOTIFICATION_API_KEY: 'tok_123456',
      },
    });
    expect(ssrfRes.ok).toBe(false);
    if (ssrfRes.ok === false && 'status' in ssrfRes) {
      expect(ssrfRes.status).toBe(503);
    }

    // 3) Stato non notificabile -> 409 ORDER_STATE_NOT_NOTIFIABLE
    const nonNotif = buildUserOrderStatusNotification({
      order: makeOrder({ status: 'PROCESSING' }),
    });
    expect(nonNotif.ok).toBe(false);
    if (nonNotif.ok === false && 'code' in nonNotif) {
      expect(nonNotif.status).toBe(409);
      expect(nonNotif.code).toBe('ORDER_STATE_NOT_NOTIFIABLE');
    }

    // 4) Notifica REFUND_PENDING attiva sia Telegram Admin che Webhook Utente (non bloccante)
    const telegramFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, result: { message_id: 901 } }),
      text: async () => JSON.stringify({ ok: true, result: { message_id: 901 } }),
    }));
    const userFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
      text: async () => JSON.stringify({ ok: true }),
    }));
    const auditEvents: OrderEventRecord[] = [];

    const hooksRes = await notifyOrderLifecycleHooks({
      order: makeOrder({
        status: 'REFUND_PENDING',
        encryptedDeliveryCode: 'aes256gcm:v1:iv:tag:cipher',
        failureReason: 'Rimborso richiesto dall’utente',
      }),
      reason: 'Rimborso richiesto dall’utente',
      idempotencyKey: 'idem_hook_refund_1',
      env: {
        ADMIN_TELEGRAM_BOT_TOKEN: '123456:TEST_BOT_TOKEN_123456',
        ADMIN_TELEGRAM_CHAT_ID: '-100999888',
        ADMIN_APP_URL: 'https://admin.example.com',
        CONNECTOR_ALLOWED_HOSTS: 'notify.example.com',
        USER_NOTIFICATION_WEBHOOK_URL: 'https://notify.example.com/user-events',
        USER_NOTIFICATION_AUTH_MODE: 'bearer',
        USER_NOTIFICATION_API_KEY: 'user_hook_secret_key',
      },
      telegramFetchImpl: telegramFetch,
      userFetchImpl: userFetch,
      auditAdapters: {
        commitAuditEvent: async (evt) => {
          auditEvents.push(evt);
          return { ok: true };
        },
      },
      nowMs: BASE_NOW_MS,
    });

    expect(hooksRes.adminNotified).toBe(true);
    expect(hooksRes.userNotified).toBe(true);
    expect(telegramFetch).toHaveBeenCalledTimes(1);
    expect(userFetch).toHaveBeenCalledTimes(1);
    const userSentBody = String((userFetch.mock.calls[0] as any)[1].body);
    expect(userSentBody).toContain('Rimborso in corso');
    expect(userSentBody).not.toContain('encryptedDeliveryCode');
    expect(userSentBody).not.toContain('aes256gcm');
    expect(userSentBody).not.toContain('SUPPLIER');
    expect(auditEvents).toHaveLength(1);
    expect(auditEvents[0].eventType).toBe('USER_NOTIFICATION_SENT');
  });

  it('integra Supplier Connector -> creazione record deliveries + hook notifica utente', async () => {
    const order = makeOrder({
      id: 'extord_supp_del_1',
      status: 'PAYMENT_CONFIRMED',
      supplierRef: undefined,
    });
    const orders = new Map<string, { order: ExternalOrderRecord; updateTime: string }>([
      [order.id, { order, updateTime: order.updatedAt }],
    ]);
    const txs = new Map<string, SupplierTransactionRecord>();
    const deliveries: DeliveryRecord[] = [];
    const requests: ExternalRequestRecord[] = [];
    const events: OrderEventRecord[] = [];

    const suppAdapters: SupplierConnectorPersistenceAdapters = {
      getOrderWithMeta: async (id) => ({ ok: true, record: orders.get(id) || null }),
      listSupplierTransactionsByOrder: async () => ({ ok: true, items: Array.from(txs.values()) }),
      commitSupplierAtomic: async (p) => {
        txs.set(p.supplierTx.id, p.supplierTx);
        requests.push(p.requestRecord);
        if (p.deliveryRecord) deliveries.push(p.deliveryRecord);
        if (p.updatedOrder) {
          orders.set(p.updatedOrder.order.id, {
            order: p.updatedOrder.order,
            updateTime: new Date(BASE_NOW_MS + 1000).toISOString(),
          });
        }
        events.push(...p.events);
        return { ok: true };
      },
    };

    const userFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ sent: true }),
      text: async () => JSON.stringify({ sent: true }),
    }));

    const res = await executeSupplierStep({
      orderId: order.id,
      executionMode: 'manual',
      supplierId: 'bitrefill',
      supplierOrderRef: 'BR-2026-881',
      paymentMethod: 'USDC',
      amountRef: 20,
      currencyRef: 'USD',
      manualStatus: 'CONFIRMED',
      deliveryCode: 'BR-CARD-776655',
      deliveryType: 'CODE',
      idempotencyKey: 'idem_supp_del_1',
      adminUid: 'admin_1',
      env: {
        DELIVERY_CODE_ENCRYPTION_KEY: TEST_AES_KEY,
        CONNECTOR_ALLOWED_HOSTS: 'notify.example.com',
        USER_NOTIFICATION_WEBHOOK_URL: 'https://notify.example.com/hook',
        USER_NOTIFICATION_AUTH_MODE: 'bearer',
        USER_NOTIFICATION_API_KEY: 'webhook_key_999',
      },
      userFetchImpl: userFetch,
      adapters: suppAdapters,
      nowMs: BASE_NOW_MS,
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.deliveredWithEncryptedCode).toBe(true);
      expect(res.userNotified).toBe(true);
      expect(res.delivery?.deliveryType).toBe('CODE');
      expect(res.delivery?.status).toBe('DELIVERED');
      expect(deliveries).toHaveLength(1);
      expect(userFetch).toHaveBeenCalledTimes(1);
    }
  });

  it('espone rotte HTTP Fase 7 protette (401/403/400/503) e mantiene intatto Core Pi SDK', async () => {
    const extStatus = getExternalEngineStatus({ PI_EXT_WALLET_PUBLIC_KEY: TEST_EXT_PUB });
    expect(extStatus.phase).toBe('PHASE_7_DELIVERY_NOTIFICATIONS_READY');
    expect(extStatus.deliveryManager.configured).toBe(false);
    expect(extStatus.notificationService.userWebhookConfigured).toBe(false);
    expect(extStatus.capabilities.automaticDeliveryActive).toBe(false);
    expect(resolvePiSandboxMode()).toBe(false);

    const dmActive = getDeliveryManagerStatus({
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({
        client_email: 'svc@test.iam.gserviceaccount.com',
        private_key: `-----BEGIN ${'PRIVATE'} KEY-----\n${crypto.randomBytes(16).toString('base64')}\n-----END ${'PRIVATE'} KEY-----\n`,
        project_id: 'proj-test',
      }),
      DELIVERY_CODE_ENCRYPTION_KEY: TEST_AES_KEY,
    });
    expect(dmActive.configured).toBe(true);

    const app = express();
    app.use(express.json());
    registerMarketplaceRoutes(app, {
      getEnv: () => ({ MARKETPLACE_ADMIN_UIDS: 'admin_1', PI_EXT_WALLET_PUBLIC_KEY: TEST_EXT_PUB }),
      verifyRequestUser: vi.fn(async (req: any) => {
        if (req.headers.authorization === 'Bearer admin') return { uid: 'admin_1' };
        if (req.headers.authorization === 'Bearer user') return { uid: 'user_1' };
        return null;
      }),
    });

    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      // Unauthenticated -> 401
      expect((await fetch(`${baseUrl}/api/external/orders/extord_1/delivery`)).status).toBe(401);
      expect((await fetch(`${baseUrl}/api/admin/external/orders/extord_1/deliver`, { method: 'POST' })).status).toBe(401);
      expect((await fetch(`${baseUrl}/api/admin/external/orders/extord_1/notify-user`, { method: 'POST' })).status).toBe(401);

      // Non-admin -> 403 su rotte admin
      expect(
        (await fetch(`${baseUrl}/api/admin/external/orders/extord_1/deliver`, {
          method: 'POST',
          headers: { Authorization: 'Bearer user', 'Content-Type': 'application/json' },
          body: JSON.stringify({ deliveryType: 'CONFIRMATION', idempotencyKey: 'idem_12345678' }),
        })).status
      ).toBe(403);
      expect(
        (await fetch(`${baseUrl}/api/admin/external/orders/extord_1/notify-user`, {
          method: 'POST',
          headers: { Authorization: 'Bearer user' },
        })).status
      ).toBe(403);

      // Admin spoofed claim -> 400
      expect(
        (await fetch(`${baseUrl}/api/admin/external/orders/extord_1/deliver`, {
          method: 'POST',
          headers: { Authorization: 'Bearer admin', 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'DELIVERED', deliveryType: 'CONFIRMATION', idempotencyKey: 'idem_12345678' }),
        })).status
      ).toBe(400);

      // Admin con Firestore assente -> 503 fail-closed
      expect(
        (await fetch(`${baseUrl}/api/admin/external/orders/extord_1/notify-user`, {
          method: 'POST',
          headers: { Authorization: 'Bearer admin' },
        })).status
      ).toBe(503);

      // Admin connectors status include deliveryManager & notificationService senza segreti
      const connRes = await fetch(`${baseUrl}/api/admin/external/connectors/status`, {
        headers: { Authorization: 'Bearer admin' },
      });
      expect(connRes.status).toBe(200);
      const connJson = await connRes.json();
      expect(connJson.deliveryManager.collection).toBe('deliveries');
      expect(connJson.notificationService.exposesDeliveryCodeInNotifications).toBe(false);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    // Assenza chiavi hardcoded nei file Fase 7
    for (const file of [
      'server/marketplace/deliveryManager.ts',
      'server/marketplace/notificationService.ts',
    ]) {
      const content = fs.readFileSync(path.resolve(file), 'utf8');
      expect(content).not.toContain('BEGIN PRIVATE KEY');
      expect(content).not.toMatch(/AIza[0-9A-Za-z_-]{35}/);
    }
  });
});
