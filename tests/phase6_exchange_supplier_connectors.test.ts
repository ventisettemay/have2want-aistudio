/**
 * Test Fase 6 — Exchange Connector, Supplier Connector (Opzione A: API HTTPS + Manuale Admin,
 * Bearer / Basic / OAuth2) e Notifica Telegram su PAYMENT_CONFIRMED.
 */

import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  clearConnectorOAuthCache,
  postToConfiguredConnector,
  validateConnectorHttpsUrl,
} from '../server/marketplace/connectorHttp';
import {
  getAdminNotifierStatus,
  notifyAdminOrderConfirmed,
} from '../server/marketplace/adminNotifier';
import {
  executeExchangeStep,
  getExchangeConnectorStatus,
} from '../server/marketplace/exchangeConnector';
import {
  executeSupplierStep,
  getSupplierConnectorStatus,
} from '../server/marketplace/supplierConnector';
import {
  applyBlockchainVerificationToOrder,
  getExternalOrderForActor,
  toCustomerOrderStatusView,
  type ExternalOrderPersistenceAdapters,
  type StoredOrderWithMeta,
} from '../server/marketplace/externalOrderManager';
import { getExternalEngineStatus } from '../server/marketplace/externalEngineScaffold';
import { registerMarketplaceRoutes } from '../server/marketplace/routes';
import { resolvePiSandboxMode } from '../src/lib/piSdkService';
import type {
  ExchangeTransactionRecord,
  ExternalOrderRecord,
  OrderEventRecord,
  SupplierTransactionRecord,
} from '../server/marketplace/types';

const TEST_AES_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const TEST_EXT_PUB = 'GAW4Q5A7I5YQX3Y7K3G5Y6N2A6Q2K5A7YQX3Y7K3G5Y6N2A6Q2K5AAAA';
const TEST_BOT_TOKEN = '123456789:AABBCCDDEEFFGGHHIIJJKKLLMMNNOOPPQQRRS';
const TEST_TX_HASH = 'a'.repeat(64);

function makeConfirmedOrder(overrides: Partial<ExternalOrderRecord> = {}): ExternalOrderRecord {
  const nowIso = '2026-12-28T10:00:00.000Z';
  return {
    id: 'extord_phase6_001',
    flow: 'EXTERNAL',
    userUid: 'user_buyer_1',
    productId: 'giftcard_amazon_25',
    category: 'GIFT_CARD',
    status: 'PAYMENT_CONFIRMED',
    amountPiExpected: 10,
    amountStroopsExpected: '100000000',
    currencyRef: 'EUR',
    amountFiatRef: 25,
    priceLockId: 'plk_test_001',
    paymentMemoCode: 'H2W-ABCDEF1234567890ABCD',
    idempotencyKey: 'idem_order_phase6_001',
    paymentTxHash: TEST_TX_HASH,
    createdAt: nowIso,
    updatedAt: nowIso,
    expiresAt: '2026-12-28T10:30:00.000Z',
    ...overrides,
  };
}

describe('Fase 6 — Anti-SSRF & Auth (Bearer / Basic / OAuth2)', () => {
  beforeEach(() => {
    clearConnectorOAuthCache();
  });

  it('blocca HTTP non sicuro, credenziali nell URL, host privati/loopback e host fuori allowlist (503)', () => {
    expect(validateConnectorHttpsUrl('http://api.example.com/orders', 'api.example.com').ok).toBe(false);
    expect(validateConnectorHttpsUrl('https://user:pass@api.example.com/orders', 'api.example.com').ok).toBe(false);
    expect(validateConnectorHttpsUrl('https://127.0.0.1/orders', '127.0.0.1').ok).toBe(false);
    expect(validateConnectorHttpsUrl('https://localhost/orders', 'localhost').ok).toBe(false);
    expect(validateConnectorHttpsUrl('https://169.254.169.254/latest', '169.254.169.254').ok).toBe(false);
    expect(validateConnectorHttpsUrl('https://10.0.0.5/orders', '10.0.0.5').ok).toBe(false);

    // Fail-closed se allowlist assente o host non autorizzato
    const noAllowlist = validateConnectorHttpsUrl('https://partner.example.com/v1/orders', '');
    expect(noAllowlist.ok).toBe(false);
    if (noAllowlist.ok === false && 'status' in noAllowlist) expect(noAllowlist.status).toBe(503);

    const unlisted = validateConnectorHttpsUrl('https://evil.example.org/v1', 'partner.example.com');
    expect(unlisted.ok).toBe(false);
    if (unlisted.ok === false && 'status' in unlisted) expect(unlisted.status).toBe(503);

    const valid = validateConnectorHttpsUrl('https://partner.example.com/v1/orders', 'partner.example.com');
    expect(valid.ok).toBe(true);
  });

  it('supporta autenticazione Basic (stile Bitrefill) e OAuth2 client_credentials con cache token (stile Reloadly)', async () => {
    const basicFetch = vi.fn(async (_url: string, init: any) => {
      expect(init.redirect).toBe('error');
      const expected = 'Basic ' + Buffer.from('bitrefill_key:bitrefill_secret', 'utf8').toString('base64');
      expect(init.headers.Authorization).toBe(expected);
      return {
        ok: true,
        status: 200,
        text: async () => '{}',
        json: async () => ({ id: 'br_123', status: 'PAID' }),
      };
    });

    const basicRes = await postToConfiguredConnector({
      config: {
        providerName: 'generic_basic',
        apiUrl: 'https://api.partner-basic.example/orders',
        authMode: 'basic',
        apiKey: 'bitrefill_key',
        apiSecret: 'bitrefill_secret',
        allowedHostsCsv: 'api.partner-basic.example',
      },
      body: { orderId: 'extord_1' },
      idempotencyKey: 'idem_basic_001',
      fetchImpl: basicFetch,
    });
    expect(basicRes.ok).toBe(true);

    let tokenCalls = 0;
    const oauthFetch = vi.fn(async (url: string, init: any) => {
      expect(init.redirect).toBe('error');
      if (url.includes('/oauth/token')) {
        tokenCalls++;
        return {
          ok: true,
          status: 200,
          text: async () => '{}',
          json: async () => ({ access_token: 'tok_oauth_xyz', expires_in: 3600 }),
        };
      }
      expect(init.headers.Authorization).toBe('Bearer tok_oauth_xyz');
      return {
        ok: true,
        status: 200,
        text: async () => '{}',
        json: async () => ({ supplierOrderRef: 'rel_777', status: 'CONFIRMED' }),
      };
    });

    const oauthCfg = {
      providerName: 'generic_oauth2',
      apiUrl: 'https://topups.partner-oauth.example/orders',
      authMode: 'oauth2' as const,
      oauthTokenUrl: 'https://auth.partner-oauth.example/oauth/token',
      oauthClientId: 'cid_1',
      oauthClientSecret: 'csec_1',
      oauthAudience: 'https://topups.partner-oauth.example',
      allowedHostsCsv: 'topups.partner-oauth.example,auth.partner-oauth.example',
    };

    const r1 = await postToConfiguredConnector({
      config: oauthCfg,
      body: { orderId: 'ord_1' },
      idempotencyKey: 'idem_oauth_1',
      fetchImpl: oauthFetch,
      nowMs: 1_000_000,
    });
    const r2 = await postToConfiguredConnector({
      config: oauthCfg,
      body: { orderId: 'ord_2' },
      idempotencyKey: 'idem_oauth_2',
      fetchImpl: oauthFetch,
      nowMs: 1_005_000,
    });
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    expect(tokenCalls).toBe(1); // token OAuth2 riutilizzato dalla cache in memoria
  });
});

describe('Fase 6 — Notifica Telegram Admin su PAYMENT_CONFIRMED', () => {
  it('fallisce closed (503) se manca una delle 3 variabili Telegram e rifiuta stati diversi da PAYMENT_CONFIRMED', async () => {
    expect(getAdminNotifierStatus({}).configured).toBe(false);
    expect(
      getAdminNotifierStatus({
        ADMIN_TELEGRAM_BOT_TOKEN: TEST_BOT_TOKEN,
        ADMIN_TELEGRAM_CHAT_ID: '99887766',
      }).configured
    ).toBe(false);

    const confirmedOrder = makeConfirmedOrder();
    const missingRes = await notifyAdminOrderConfirmed({
      order: confirmedOrder,
      env: { ADMIN_TELEGRAM_BOT_TOKEN: TEST_BOT_TOKEN },
    });
    expect(missingRes.ok).toBe(false);
    if (missingRes.ok === false && 'status' in missingRes && 'code' in missingRes) {
      expect(missingRes.status).toBe(503);
      expect(missingRes.code).toBe('TELEGRAM_NOT_CONFIGURED');
    }

    const wrongStateRes = await notifyAdminOrderConfirmed({
      order: makeConfirmedOrder({ status: 'AWAITING_PAYMENT' }),
      env: {
        ADMIN_TELEGRAM_BOT_TOKEN: TEST_BOT_TOKEN,
        ADMIN_TELEGRAM_CHAT_ID: '99887766',
        ADMIN_APP_URL: 'https://have2want.example.com',
      },
    });
    expect(wrongStateRes.ok).toBe(false);
    if (wrongStateRes.ok === false && 'status' in wrongStateRes) {
      expect(wrongStateRes.status).toBe(409);
    }
  });

  it('invia notifica Telegram con prodotto, importo e link ordine e si attiva al passaggio PAYMENT_CONFIRMED', async () => {
    const sentPayloads: any[] = [];
    const tgFetch = vi.fn(async (url: string, init: any) => {
      expect(url).toBe(`https://api.telegram.org/bot${TEST_BOT_TOKEN}/sendMessage`);
      expect(init.redirect).toBe('error');
      sentPayloads.push(JSON.parse(init.body));
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true, result: { message_id: 42 } }),
      };
    });

    const orders = new Map<string, StoredOrderWithMeta>();
    const awaiting = makeConfirmedOrder({ status: 'AWAITING_PAYMENT', paymentTxHash: undefined });
    orders.set(awaiting.id, { order: awaiting, updateTime: 'v1' });

    const adapters: ExternalOrderPersistenceAdapters = {
      getOrderWithMeta: async (id) => ({ ok: true, record: orders.get(id) || null }),
      updateOrderAtomic: async (order, expectedUpdateTime) => {
        const cur = orders.get(order.id);
        if (!cur || cur.updateTime !== expectedUpdateTime) {
          return { ok: false, status: 409, conflict: true, error: 'conflict' };
        }
        orders.set(order.id, { order, updateTime: `v_${Date.now()}_${Math.random()}` });
        return { ok: true, updateTime: orders.get(order.id)!.updateTime };
      },
    };

    const res = await applyBlockchainVerificationToOrder({
      orderId: awaiting.id,
      outcome: {
        txHash: TEST_TX_HASH,
        network: 'testnet',
        record: {
          id: TEST_TX_HASH,
          flow: 'EXTERNAL',
          txHash: TEST_TX_HASH,
          orderId: awaiting.id,
          destinationAddress: TEST_EXT_PUB,
          memoCode: awaiting.paymentMemoCode,
          amountPi: 10,
          amountStroops: '100000000',
          ledger: 1200,
          confirmations: 2,
          verificationStatus: 'CONFIRMED',
          detectedAt: '2026-12-28T10:05:00.000Z',
          confirmedAt: '2026-12-28T10:05:00.000Z',
          createdAt: '2026-12-28T10:05:00.000Z',
        },
        expectedStroops: '100000000',
        deltaStroops: '0',
        reason: 'ok',
        persisted: true,
        idempotentDuplicate: false,
        eventPersisted: true,
        orderMatched: true,
      },
      env: {
        PI_EXT_WALLET_PUBLIC_KEY: TEST_EXT_PUB,
        ADMIN_TELEGRAM_BOT_TOKEN: TEST_BOT_TOKEN,
        ADMIN_TELEGRAM_CHAT_ID: '-100123456789',
        ADMIN_APP_URL: 'https://app.have2want.example',
      },
      adapters,
      telegramFetchImpl: tgFetch,
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.order.status).toBe('PAYMENT_CONFIRMED');
      expect(res.adminNotified).toBe(true);
    }
    expect(sentPayloads.length).toBe(1);
    expect(sentPayloads[0].chat_id).toBe('-100123456789');
    expect(sentPayloads[0].text).toContain('giftcard_amazon_25');
    expect(sentPayloads[0].text).toContain('10 π');
    expect(sentPayloads[0].text).toContain('https://app.have2want.example/admin/external/orders/extord_phase6_001');
  });
});

describe('Fase 6 — Exchange Connector & Supplier Connector (Opzione A + cifratura AES-256-GCM)', () => {
  beforeEach(() => {
    clearConnectorOAuthCache();
  });

  it('Exchange Connector: fail-closed 503 se api non configurato; Opzione A manuale e API con idempotenza e zero leak verso cliente', async () => {
    const orders = new Map<string, StoredOrderWithMeta>();
    const exchTxs: ExchangeTransactionRecord[] = [];
    const events: OrderEventRecord[] = [];
    const baseOrder = makeConfirmedOrder();
    orders.set(baseOrder.id, { order: baseOrder, updateTime: 'v1' });

    const exchAdapters = {
      getOrderWithMeta: async (id: string) => ({ ok: true as const, record: orders.get(id) || null }),
      listExchangeTransactionsByOrder: async (id: string) => ({
        ok: true as const,
        items: exchTxs.filter((x) => x.orderId === id),
      }),
      commitExchangeAtomic: async ({ exchangeTx, updatedOrder, events: evts }: any) => {
        exchTxs.push(exchangeTx);
        events.push(...evts);
        if (updatedOrder) {
          orders.set(updatedOrder.order.id, { order: updatedOrder.order, updateTime: 'v2' });
        }
        return { ok: true as const };
      },
    };

    // 1. Fail-closed 503 in modalità api senza env configurato
    const failApi = await executeExchangeStep({
      orderId: baseOrder.id,
      executionMode: 'api',
      pair: 'PI/USDT',
      idempotencyKey: 'idem_exch_fail_1',
      adminUid: 'admin_1',
      env: {},
      adapters: exchAdapters,
    });
    expect(failApi.ok).toBe(false);
    if (failApi.ok === false && 'status' in failApi && 'code' in failApi) {
      expect(failApi.status).toBe(503);
      expect(failApi.code).toBe('EXCHANGE_CONNECTOR_NOT_CONFIGURED');
    }

    // 2. Opzione A — registrazione manuale tracciabile da PAYMENT_CONFIRMED -> PROCESSING
    const manualRes = await executeExchangeStep({
      orderId: baseOrder.id,
      executionMode: 'manual',
      pair: 'PI/USDT',
      amountOut: 26.5,
      externalRef: 'KRAKEN_ORD_9981',
      manualStatus: 'FILLED',
      idempotencyKey: 'idem_exch_man_1',
      adminUid: 'admin_1',
      env: {},
      adapters: exchAdapters,
    });
    expect(manualRes.ok).toBe(true);
    if (manualRes.ok) {
      expect(manualRes.idempotentReplay).toBe(false);
      expect(manualRes.exchangeTx.externalRef).toBe('KRAKEN_ORD_9981');
      expect(manualRes.order.status).toBe('PROCESSING');
      expect(events.map((e) => `${e.fromState}->${e.toState}`)).toEqual(['PAYMENT_CONFIRMED->PROCESSING']);

      // Vista cliente resta semplice e priva di USDT/Exchange
      const customerView = toCustomerOrderStatusView(manualRes.order);
      expect(customerView.status).toBe('PREPARING');
      expect(customerView.statusLabel).toBe('In preparazione');
      expect(JSON.stringify(customerView)).not.toContain('USDT');
      expect(JSON.stringify(customerView)).not.toContain('KRAKEN');
    }

    // 3. Replay idempotente
    const replayRes = await executeExchangeStep({
      orderId: baseOrder.id,
      executionMode: 'manual',
      pair: 'PI/USDT',
      externalRef: 'KRAKEN_ORD_9981',
      idempotencyKey: 'idem_exch_man_1',
      adminUid: 'admin_1',
      env: {},
      adapters: exchAdapters,
    });
    expect(replayRes.ok).toBe(true);
    if (replayRes.ok) {
      expect(replayRes.idempotentReplay).toBe(true);
      expect(exchTxs.length).toBe(1);
    }
  });

  it('Supplier Connector: blocca A2U, cifra il codice ricevuto via API OAuth2/Basic (AES-256-GCM) e rispetta i passaggi 10 stati', async () => {
    const orders = new Map<string, StoredOrderWithMeta>();
    const suppTxs: SupplierTransactionRecord[] = [];
    const events: OrderEventRecord[] = [];
    const baseOrder = makeConfirmedOrder();
    orders.set(baseOrder.id, { order: baseOrder, updateTime: 'v1' });

    const suppAdapters = {
      getOrderWithMeta: async (id: string) => ({ ok: true as const, record: orders.get(id) || null }),
      listSupplierTransactionsByOrder: async (id: string) => ({
        ok: true as const,
        items: suppTxs.filter((x) => x.orderId === id),
      }),
      commitSupplierAtomic: async ({ supplierTx, updatedOrder, events: evts }: any) => {
        suppTxs.push(supplierTx);
        events.push(...evts);
        if (updatedOrder) {
          orders.set(updatedOrder.order.id, { order: updatedOrder.order, updateTime: 'v2' });
        }
        return { ok: true as const };
      },
    };

    // 1. Blocco assoluto A2U per fornitori
    const a2uBlocked = await executeSupplierStep({
      orderId: baseOrder.id,
      executionMode: 'manual',
      supplierOrderRef: 'SUP_1',
      paymentMethod: 'pi_a2u_payout',
      idempotencyKey: 'idem_supp_a2u',
      adminUid: 'admin_1',
      env: {},
      adapters: suppAdapters,
    });
    expect(a2uBlocked.ok).toBe(false);
    if (a2uBlocked.ok === false && 'status' in a2uBlocked && 'code' in a2uBlocked) {
      expect(a2uBlocked.status).toBe(403);
      expect(a2uBlocked.code).toBe('A2U_SUPPLIER_PAYOUT_FORBIDDEN');
    }

    // 2. Fail-closed 503 se manca configurazione API
    const unconfigured = await executeSupplierStep({
      orderId: baseOrder.id,
      executionMode: 'api',
      idempotencyKey: 'idem_supp_unconf',
      adminUid: 'admin_1',
      env: {},
      adapters: suppAdapters,
    });
    expect(unconfigured.ok).toBe(false);
    if (unconfigured.ok === false && 'status' in unconfigured && 'code' in unconfigured) {
      expect(unconfigured.status).toBe(503);
      expect(unconfigured.code).toBe('SUPPLIER_CONNECTOR_NOT_CONFIGURED');
    }

    // 3. Evasione via API OAuth2 con codice digitale restituito dal fornitore -> cifratura AES-256-GCM + 3 transizioni senza salti
    const apiEnv = {
      SUPPLIER_CONNECTOR_PROVIDER: 'generic_oauth2_supplier',
      SUPPLIER_CONNECTOR_API_URL: 'https://api.supplier-demo.example/v1/orders',
      SUPPLIER_CONNECTOR_AUTH_MODE: 'oauth2',
      SUPPLIER_CONNECTOR_OAUTH_TOKEN_URL: 'https://auth.supplier-demo.example/oauth/token',
      SUPPLIER_CONNECTOR_OAUTH_CLIENT_ID: 'supp_cid',
      SUPPLIER_CONNECTOR_OAUTH_CLIENT_SECRET: 'supp_csec',
      CONNECTOR_ALLOWED_HOSTS: 'api.supplier-demo.example,auth.supplier-demo.example',
      DELIVERY_CODE_ENCRYPTION_KEY: TEST_AES_KEY,
    };

    const mockFetch = vi.fn(async (url: string) => {
      if (url.includes('/oauth/token')) {
        return {
          ok: true,
          status: 200,
          text: async () => '{}',
          json: async () => ({ access_token: 'supp_tok_123', expires_in: 1800 }),
        };
      }
      return {
        ok: true,
        status: 200,
        text: async () => '{}',
        json: async () => ({
          supplierOrderRef: 'SUPP_REF_8821',
          status: 'CONFIRMED',
          deliveryCode: 'AMZN-9999-XXXX-1111',
        }),
      };
    });

    const apiRes = await executeSupplierStep({
      orderId: baseOrder.id,
      executionMode: 'api',
      idempotencyKey: 'idem_supp_api_1',
      adminUid: 'admin_1',
      env: apiEnv,
      fetchImpl: mockFetch,
      adapters: suppAdapters,
    });

    expect(apiRes.ok).toBe(true);
    if (apiRes.ok) {
      expect(apiRes.deliveredWithEncryptedCode).toBe(true);
      expect(apiRes.order.status).toBe('DELIVERED');
      expect(apiRes.order.supplierRef).toBe('SUPP_REF_8821');
      expect((apiRes.order as any).encryptedDeliveryCode).toBeUndefined();
      expect(events.map((e) => `${e.fromState}->${e.toState}`)).toEqual([
        'PAYMENT_CONFIRMED->PROCESSING',
        'PROCESSING->SUPPLIER_PAID',
        'SUPPLIER_PAID->DELIVERED',
      ]);

      // Su Firestore è salvato cifrato e il proprietario lo decifra tramite getExternalOrderForActor
      const storedOrder = orders.get(baseOrder.id)!.order;
      expect(storedOrder.encryptedDeliveryCode).toBeTruthy();
      expect(storedOrder.encryptedDeliveryCode).not.toContain('AMZN-9999-XXXX-1111');

      const buyerView = await getExternalOrderForActor({
        orderId: baseOrder.id,
        actor: { type: 'USER', uid: 'user_buyer_1', isAdmin: false },
        env: { DELIVERY_CODE_ENCRYPTION_KEY: TEST_AES_KEY },
        adapters: {
          getOrderWithMeta: async (id) => ({ ok: true, record: orders.get(id) || null }),
          listEventsByOrder: async () => ({ ok: true, events }),
        },
      });
      expect(buyerView.ok).toBe(true);
      if (buyerView.ok) {
        expect(buyerView.deliveryCode).toBe('AMZN-9999-XXXX-1111');
        expect((buyerView.order as any).encryptedDeliveryCode).toBeUndefined();
      }
    }
  });

  it('espone stato sicuro e protegge tutte le rotte HTTP Fase 6 (401/403/400/503) senza toccare Core Pi SDK', async () => {
    expect(getExchangeConnectorStatus({}).configured).toBe(false);
    expect(getSupplierConnectorStatus({}).configured).toBe(false);
    expect(getExternalEngineStatus({}).phase).toBe('PHASE_7_DELIVERY_NOTIFICATIONS_READY');
    expect(resolvePiSandboxMode()).toBe(false);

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
      expect((await fetch(`${baseUrl}/api/admin/external/connectors/status`)).status).toBe(401);
      expect((await fetch(`${baseUrl}/api/admin/external/orders/extord_1/connectors`)).status).toBe(401);
      expect((await fetch(`${baseUrl}/api/admin/external/orders/extord_1/exchange`, { method: 'POST' })).status).toBe(401);
      expect((await fetch(`${baseUrl}/api/admin/external/orders/extord_1/supplier`, { method: 'POST' })).status).toBe(401);
      expect((await fetch(`${baseUrl}/api/admin/external/orders/extord_1/notify-telegram`, { method: 'POST' })).status).toBe(401);

      // Non-admin -> 403
      expect(
        (await fetch(`${baseUrl}/api/admin/external/connectors/status`, {
          headers: { Authorization: 'Bearer user' },
        })).status
      ).toBe(403);
      expect(
        (await fetch(`${baseUrl}/api/admin/external/orders/extord_1/exchange`, {
          method: 'POST',
          headers: { Authorization: 'Bearer user', 'Content-Type': 'application/json' },
          body: JSON.stringify({ executionMode: 'manual', externalRef: 'REF_1', idempotencyKey: 'idem_12345678' }),
        })).status
      ).toBe(403);

      // Admin status -> 200 (zero secrets)
      const stRes = await fetch(`${baseUrl}/api/admin/external/connectors/status`, {
        headers: { Authorization: 'Bearer admin' },
      });
      expect(stRes.status).toBe(200);
      const stBody = await stRes.json();
      expect(stBody.exchange.configured).toBe(false);
      expect(stBody.supplier.configured).toBe(false);
      expect(stBody.notifier.configured).toBe(false);
      expect(JSON.stringify(stBody)).not.toContain('SECRET');

      // Admin spoofed status/payment claim -> 400
      const spoofRes = await fetch(`${baseUrl}/api/admin/external/orders/extord_1/supplier`, {
        method: 'POST',
        headers: { Authorization: 'Bearer admin', 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'DELIVERED', idempotencyKey: 'idem_12345678' }),
      });
      expect(spoofRes.status).toBe(400);

      // Admin without Firestore configured -> 503 fail-closed
      const noDbRes = await fetch(`${baseUrl}/api/admin/external/orders/extord_1/notify-telegram`, {
        method: 'POST',
        headers: { Authorization: 'Bearer admin' },
      });
      expect(noDbRes.status).toBe(503);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    // Verifica statica assenza chiavi hardcoded
    for (const file of [
      'server/marketplace/connectorHttp.ts',
      'server/marketplace/adminNotifier.ts',
      'server/marketplace/exchangeConnector.ts',
      'server/marketplace/supplierConnector.ts',
    ]) {
      const content = fs.readFileSync(path.resolve(file), 'utf8');
      expect(content).not.toContain('BEGIN PRIVATE KEY');
      expect(content).not.toMatch(/AIza[0-9A-Za-z_-]{35}/);
    }
  });
});
