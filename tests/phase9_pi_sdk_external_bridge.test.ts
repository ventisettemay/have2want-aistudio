import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import {
  confirmExternalOrderWithPiSdkPayment,
  createExternalOrder,
  listExternalOrdersForAdmin,
  type ExternalOrderPersistenceAdapters,
} from '../server/marketplace/externalOrderManager';
import {
  computeCatalogItemPiAmount,
  listPricedManagedCatalog,
} from '../server/marketplace/managedCatalog';
import {
  resolveAllowedAffiliateDomains,
  validateAffiliateTargetUrl,
} from '../server/marketplace/affiliateEngineScaffold';
import {
  createAffiliateLink,
  listAffiliateCatalogLinks,
  type AffiliatePersistenceAdapters,
} from '../server/marketplace/affiliateManager';
import { registerMarketplaceRoutes } from '../server/marketplace/routes';
import type {
  AffiliateLinkRecord,
  ExternalOrderRecord,
  OrderEventRecord,
} from '../server/marketplace/types';
import PrivateAdminHub from '../src/components/have2want/PrivateAdminHub';

const BASE_NOW_MS = Date.UTC(2026, 11, 30, 12, 0, 0);

function makeOrderHarness(initialOrders: ExternalOrderRecord[] = []) {
  const orders = new Map<string, { order: ExternalOrderRecord; updateTime: string }>();
  const events: OrderEventRecord[] = [];
  for (const o of initialOrders) {
    orders.set(o.id, { order: { ...o }, updateTime: 'v1' });
  }
  let vCounter = 2;

  const adapters: ExternalOrderPersistenceAdapters = {
    getOrderWithMeta: async (orderId) => {
      const rec = orders.get(orderId) || null;
      return {
        ok: true,
        record: rec ? { order: { ...rec.order }, updateTime: rec.updateTime } : null,
      };
    },
    listOrdersByUser: async (userUid) => ({
      ok: true,
      orders: Array.from(orders.values())
        .map((x) => x.order)
        .filter((o) => o.userUid === userUid),
    }),
    listAllOrders: async () => ({
      ok: true,
      orders: Array.from(orders.values()).map((x) => ({ ...x.order })),
    }),
    listEventsByOrder: async (orderId) => ({
      ok: true,
      events: events.filter((e) => e.orderId === orderId),
    }),
    createOrderAtomic: async (order, evts) => {
      if (orders.has(order.id)) {
        return { ok: false, status: 409, conflict: true, error: 'Already exists' };
      }
      const ut = `v${vCounter++}`;
      orders.set(order.id, { order: { ...order }, updateTime: ut });
      events.push(...evts);
      return { ok: true, updateTime: ut };
    },
    updateOrderAtomic: async (order, expectedUpdateTime, evt) => {
      const cur = orders.get(order.id);
      if (!cur || cur.updateTime !== expectedUpdateTime) {
        return { ok: false, status: 409, conflict: true, error: 'Conflict' };
      }
      const ut = `v${vCounter++}`;
      orders.set(order.id, { order: { ...order }, updateTime: ut });
      events.push(evt);
      return { ok: true, updateTime: ut };
    },
    updateOrderWithEventsAtomic: async (order, expectedUpdateTime, evts) => {
      const cur = orders.get(order.id);
      if (!cur || cur.updateTime !== expectedUpdateTime) {
        return { ok: false, status: 409, conflict: true, error: 'Conflict' };
      }
      const ut = `v${vCounter++}`;
      orders.set(order.id, { order: { ...order }, updateTime: ut });
      events.push(...evts);
      return { ok: true, updateTime: ut };
    },
  };

  return { adapters, orders, events };
}

function makeAffiliateHarness() {
  const links = new Map<string, { link: AffiliateLinkRecord; updateTime: string }>();
  let vCounter = 1;
  const adapters: AffiliatePersistenceAdapters = {
    getLinkWithMeta: async (id) => ({
      ok: true,
      record: links.get(id) || null,
    }),
    listLinks: async () => ({
      ok: true,
      items: Array.from(links.values()).map((x) => ({ ...x.link })),
    }),
    commitLinkAtomic: async ({ write }) => {
      if (write.type === 'createIfAbsent') {
        if (links.has(write.link.id)) {
          return { ok: false, status: 409, conflict: true, error: 'Conflict' };
        }
        links.set(write.link.id, { link: { ...write.link }, updateTime: `v${vCounter++}` });
        return { ok: true };
      }
      const cur = links.get(write.link.id);
      if (!cur || cur.updateTime !== write.expectedUpdateTime) {
        return { ok: false, status: 409, conflict: true, error: 'Conflict' };
      }
      links.set(write.link.id, { link: { ...write.link }, updateTime: `v${vCounter++}` });
      return { ok: true };
    },
  };
  return { adapters, links };
}

async function runExpressRoute(
  app: express.Express,
  method: 'GET' | 'POST',
  routePath: string,
  opts: { headers?: Record<string, string>; body?: unknown; query?: Record<string, string> } = {}
) {
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const addr = server.address() as import('node:net').AddressInfo;
    const qs = opts.query ? `?${new URLSearchParams(opts.query).toString()}` : '';
    const res = await fetch(`http://127.0.0.1:${addr.port}${routePath}${qs}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(opts.headers || {}),
      },
      ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
    });
    const json = await res.json().catch(() => null);
    return { status: res.status, json };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe('Fase 9 — Pi.createPayment Wallet 1 Bridge, Global Affiliates & Admin Accounting', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('calcola prezzi dinamici server-side anche sotto 1 Pi ed evidenzia mercati emergenti + regione/valuta Gift Card', async () => {
    expect(computeCatalogItemPiAmount(0.72, 1.5)).toBe(0.48);

    const phCatalog = await listPricedManagedCatalog({
      countryCode: 'PH',
      getPiPriceImpl: async () => ({
        usd: 1.5,
        eur: 1.38,
        source: 'coingecko',
        fetchedAt: new Date(BASE_NOW_MS).toISOString(),
        isStale: false,
      }),
    });

    expect(phCatalog.ok).toBe(true);
    if (phCatalog.ok) {
      expect(phCatalog.items[0].regionCode).toBe('PH');
      expect(phCatalog.items[0].currencyCode).toBe('PHP');
      const ngTopup = phCatalog.items.find((i) => i.id === 'topup_ng_mtn_1000');
      expect(ngTopup?.amountPi).toBe(0.48);
      expect(ngTopup?.currencyCode).toBe('NGN');
      const itGift = phCatalog.items.find((i) => i.id === 'gift_it_amazon_15');
      expect(itGift?.regionCode).toBe('IT');
      expect(itGift?.currencyCode).toBe('EUR');
    }

    const failClosed = await listPricedManagedCatalog({
      getPiPriceImpl: async () => {
        throw new Error('CoinGecko offline');
      },
    });
    expect(failClosed.ok).toBe(false);
    if (!failClosed.ok && 'code' in failClosed) {
      expect(failClosed.status).toBe(503);
      expect(failClosed.code).toBe('PI_PRICE_UNAVAILABLE');
    }
  });

  it('crea ordine gestito PI_SDK_APP_WALLET senza richiedere PI_EXT_WALLET_PUBLIC_KEY e conferma solo con verifica api.minepi.com', async () => {
    const { adapters, events } = makeOrderHarness();
    const fakePiQuote = async () => ({
      usd: 1.5,
      eur: 1.38,
      source: 'coingecko',
      fetchedAt: new Date(BASE_NOW_MS).toISOString(),
      isStale: false,
    });

    // 1. Rifiuta spoofed amountPi dal client
    const spoofed = await createExternalOrder({
      userUid: 'user_ph_1',
      body: {
        catalogProductId: 'topup_ph_globe_50',
        idempotencyKey: 'idem_ph_spoof_01',
        amountPi: 0.01,
      },
      env: {},
      adapters,
      getPiPriceImpl: fakePiQuote,
      nowMs: BASE_NOW_MS,
    });
    expect(spoofed.ok).toBe(false);
    if (!spoofed.ok && 'code' in spoofed) expect(spoofed.code).toBe('FORBIDDEN_CLIENT_CLAIM');

    // 2. Rifiuta ricarica mobile senza numero destinatario
    const missingRef = await createExternalOrder({
      userUid: 'user_ph_1',
      body: {
        catalogProductId: 'topup_ph_globe_50',
        idempotencyKey: 'idem_ph_noref_01',
      },
      env: {},
      adapters,
      getPiPriceImpl: fakePiQuote,
      nowMs: BASE_NOW_MS,
    });
    expect(missingRef.ok).toBe(false);
    if (!missingRef.ok && 'code' in missingRef) expect(missingRef.code).toBe('TARGET_REF_REQUIRED');

    // 3. Creazione valida per Filippine 50 PHP (0.95 USD / 1.50 = 0.64 Pi < 1 Pi!)
    const created = await createExternalOrder({
      userUid: 'user_ph_1',
      body: {
        catalogProductId: 'topup_ph_globe_50',
        idempotencyKey: 'idem_ph_valid_001',
        categoryMeta: { targetRef: '+639171234567' },
      },
      env: { PI_EXT_WALLET_NETWORK: 'mainnet' },
      adapters,
      getPiPriceImpl: fakePiQuote,
      nowMs: BASE_NOW_MS,
    });

    expect(created.ok).toBe(true);
    if (!created.ok || !('order' in created)) return;
    expect(created.order.amountPiExpected).toBe(0.64);
    expect(created.order.paymentChannel).toBe('PI_SDK_APP_WALLET');
    expect(created.order.accountingWallet).toBe('WALLET_1_APP');
    expect(created.order.categoryMeta?.regionCode).toBe('PH');
    expect(created.order.categoryMeta?.currencyCode).toBe('PHP');

    // 4. Rifiuta conferma se PI_API_KEY assente
    const noKeyRes = await confirmExternalOrderWithPiSdkPayment({
      orderId: created.order.id,
      paymentId: 'pi_pay_123456',
      actor: { type: 'USER', uid: 'user_ph_1' },
      env: {},
      adapters,
    });
    expect(noKeyRes.ok).toBe(false);
    if (!noKeyRes.ok && 'code' in noKeyRes) expect(noKeyRes.code).toBe('PI_API_KEY_NOT_CONFIGURED');

    // 5. Rifiuta pagamento di importo inferiore restituito da api.minepi.com
    const underpaidRes = await confirmExternalOrderWithPiSdkPayment({
      orderId: created.order.id,
      paymentId: 'pi_pay_underpaid',
      actor: { type: 'USER', uid: 'user_ph_1' },
      env: { PI_API_KEY: 'live_pi_key_test' },
      adapters,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          identifier: 'pi_pay_underpaid',
          amount: 0.5,
          memo: created.order.paymentMemoCode,
          metadata: { externalOrderId: created.order.id },
          status: { transaction_verified: true, developer_completed: true },
          transaction: { txid: 'a'.repeat(64), verified: true },
        }),
      }),
      nowMs: BASE_NOW_MS + 5000,
    });
    expect(underpaidRes.ok).toBe(false);
    if (!underpaidRes.ok && 'code' in underpaidRes) expect(underpaidRes.code).toBe('AMOUNT_STROOPS_MISMATCH');

    // 6. Rifiuta replay cross-order (metadata.externalOrderId diverso e memo diverso)
    const wrongOrderRes = await confirmExternalOrderWithPiSdkPayment({
      orderId: created.order.id,
      paymentId: 'pi_pay_other_order',
      actor: { type: 'USER', uid: 'user_ph_1' },
      env: { PI_API_KEY: 'live_pi_key_test' },
      adapters,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          identifier: 'pi_pay_other_order',
          amount: 0.64,
          memo: 'OTHER_MEMO',
          metadata: { externalOrderId: 'extord_someone_else' },
          status: { transaction_verified: true, developer_completed: true },
          transaction: { txid: 'b'.repeat(64), verified: true },
        }),
      }),
      nowMs: BASE_NOW_MS + 6000,
    });
    expect(wrongOrderRes.ok).toBe(false);
    if (!wrongOrderRes.ok && 'code' in wrongOrderRes) expect(wrongOrderRes.code).toBe('PI_PAYMENT_ORDER_MISMATCH');

    // 7. Conferma reale con risposta valida da api.minepi.com
    const validRes = await confirmExternalOrderWithPiSdkPayment({
      orderId: created.order.id,
      paymentId: 'pi_pay_valid_999',
      actor: { type: 'USER', uid: 'user_ph_1' },
      env: { PI_API_KEY: 'live_pi_key_test' },
      adapters,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          identifier: 'pi_pay_valid_999',
          amount: 0.64,
          memo: created.order.paymentMemoCode,
          metadata: { externalOrderId: created.order.id },
          status: { transaction_verified: true, developer_completed: true },
          transaction: { txid: 'c'.repeat(64), verified: true },
        }),
      }),
      nowMs: BASE_NOW_MS + 7000,
    });

    expect(validRes.ok).toBe(true);
    if (validRes.ok) {
      expect(validRes.order.status).toBe('PAYMENT_CONFIRMED');
      expect(validRes.order.accountingWallet).toBe('WALLET_1_APP');
      expect(validRes.order.piSdkPaymentId).toBe('pi_pay_valid_999');
      expect(validRes.txId).toBe('c'.repeat(64));
      expect(events.some((e) => e.toState === 'PAYMENT_CONFIRMED')).toBe(true);
    }

    // 8. Replay idempotente dello stesso paymentId confermato
    const replayRes = await confirmExternalOrderWithPiSdkPayment({
      orderId: created.order.id,
      paymentId: 'pi_pay_valid_999',
      actor: { type: 'USER', uid: 'user_ph_1' },
      env: { PI_API_KEY: 'live_pi_key_test' },
      adapters,
      nowMs: BASE_NOW_MS + 8000,
    });
    expect(replayRes.ok).toBe(true);
    if (replayRes.ok) {
      expect(replayRes.alreadyProcessed).toBe(true);
      expect(replayRes.advanced).toBe(false);
    }
  });

  it('calcola correttamente la contabilità separata Wallet 1 App vs Wallet 2 Esterno per Admin senza esporre codici cifrati', async () => {
    const sampleOrders: ExternalOrderRecord[] = [
      {
        id: 'extord_w1_pending',
        flow: 'EXTERNAL',
        userUid: 'u1',
        productId: 'topup_ph_globe_50',
        category: 'MOBILE_TOPUP',
        status: 'PAYMENT_CONFIRMED',
        paymentChannel: 'PI_SDK_APP_WALLET',
        accountingWallet: 'WALLET_1_APP',
        amountPiExpected: 1.25,
        amountStroopsExpected: '12500000',
        currencyRef: 'PHP',
        amountFiatRef: 50,
        priceLockId: 'cat_quote_1',
        paymentMemoCode: 'H2W1',
        idempotencyKey: 'idem_w1_1',
        createdAt: new Date(BASE_NOW_MS).toISOString(),
        updatedAt: new Date(BASE_NOW_MS).toISOString(),
        expiresAt: new Date(BASE_NOW_MS + 600000).toISOString(),
      },
      {
        id: 'extord_w1_delivered',
        flow: 'EXTERNAL',
        userUid: 'u2',
        productId: 'gift_ph_shopee_100',
        category: 'GIFT_CARD',
        status: 'DELIVERED',
        paymentChannel: 'PI_SDK_APP_WALLET',
        accountingWallet: 'WALLET_1_APP',
        encryptedDeliveryCode: 'SECRET_CIPHERTEXT_MUST_NOT_LEAK',
        amountPiExpected: 2.5,
        amountStroopsExpected: '25000000',
        currencyRef: 'PHP',
        amountFiatRef: 100,
        priceLockId: 'cat_quote_2',
        paymentMemoCode: 'H2W2',
        idempotencyKey: 'idem_w1_2',
        createdAt: new Date(BASE_NOW_MS + 1000).toISOString(),
        updatedAt: new Date(BASE_NOW_MS + 2000).toISOString(),
        expiresAt: new Date(BASE_NOW_MS + 600000).toISOString(),
      },
      {
        id: 'extord_w2_direct',
        flow: 'EXTERNAL',
        userUid: 'u3',
        productId: 'hw_wallet_cold_global',
        category: 'PHYSICAL_PRODUCT',
        status: 'PAYMENT_CONFIRMED',
        paymentChannel: 'EXTERNAL_WALLET_2',
        accountingWallet: 'WALLET_2_EXTERNAL',
        amountPiExpected: 50,
        amountStroopsExpected: '500000000',
        currencyRef: 'USD',
        amountFiatRef: 79,
        priceLockId: 'pl_mock',
        paymentMemoCode: 'H2W3',
        idempotencyKey: 'idem_w2_1',
        createdAt: new Date(BASE_NOW_MS + 3000).toISOString(),
        updatedAt: new Date(BASE_NOW_MS + 3000).toISOString(),
        expiresAt: new Date(BASE_NOW_MS + 600000).toISOString(),
      },
    ];

    const { adapters } = makeOrderHarness(sampleOrders);
    const adminList = await listExternalOrdersForAdmin({ env: {}, adapters });

    expect(adminList.ok).toBe(true);
    if (adminList.ok) {
      expect(adminList.accountingSummary.wallet1AppCount).toBe(2);
      expect(adminList.accountingSummary.wallet1AppConfirmedPi).toBe(3.75);
      expect(adminList.accountingSummary.pendingTransferWallet1ToWallet2Pi).toBe(1.25);
      expect(adminList.accountingSummary.fulfilledWallet1Pi).toBe(2.5);
      expect(adminList.accountingSummary.wallet2ExternalConfirmedPi).toBe(50);
      expect(JSON.stringify(adminList.orders)).not.toContain('SECRET_CIPHERTEXT_MUST_NOT_LEAK');
    }
  });

  it('supporta allowlist affiliata globale + mercati emergenti + Hardware Wallet + KYB Exchange e filtra GLOBAL insieme al paese utente', async () => {
    const domains = resolveAllowedAffiliateDomains();
    expect(validateAffiliateTargetUrl('https://shopee.ph/product/123', domains).ok).toBe(true);
    expect(validateAffiliateTargetUrl('https://www.jumia.com.ng/item', domains).ok).toBe(true);
    expect(validateAffiliateTargetUrl('https://shop.ledger.com/pages/ledger-nano', domains).ok).toBe(true);
    expect(validateAffiliateTargetUrl('https://www.okx.com/join/123', domains).ok).toBe(true);
    expect(validateAffiliateTargetUrl('https://evil.example.com/phish', domains).ok).toBe(false);

    const { adapters } = makeAffiliateHarness();
    await createAffiliateLink({
      body: {
        id: 'aff_ph_shopee',
        productId: 'shopee_ph_deal',
        partnerNetwork: 'shopee_aff',
        category: 'NUOVO',
        countryCode: 'PH',
        targetUrl: 'https://shopee.ph/item/1',
      },
      adminUid: 'admin_1',
      env: {},
      adapters,
      nowMs: BASE_NOW_MS,
    });
    await createAffiliateLink({
      body: {
        id: 'aff_global_ledger',
        productId: 'ledger_nano_global',
        partnerNetwork: 'ledger_aff',
        category: 'HARDWARE_WALLET',
        countryCode: 'GLOBAL',
        targetUrl: 'https://shop.ledger.com/pages/ledger-nano-s-plus',
      },
      adminUid: 'admin_1',
      env: {},
      adapters,
      nowMs: BASE_NOW_MS + 100,
    });
    await createAffiliateLink({
      body: {
        id: 'aff_it_amazon',
        productId: 'amazon_it_ssd',
        partnerNetwork: 'amazon_associates',
        category: 'TECH',
        countryCode: 'IT',
        targetUrl: 'https://www.amazon.it/dp/B08TEST',
      },
      adminUid: 'admin_1',
      env: {},
      adapters,
      nowMs: BASE_NOW_MS + 200,
    });

    const phCatalog = await listAffiliateCatalogLinks({
      countryCode: 'PH',
      env: {},
      adapters,
    });
    expect(phCatalog.ok).toBe(true);
    if (phCatalog.ok) {
      // Deve includere PH + GLOBAL (con PH prima), ed escludere IT!
      expect(phCatalog.links.map((l) => l.id)).toEqual(['aff_ph_shopee', 'aff_global_ledger']);
    }
  });

  it('blocca rotte Admin Fase 9 per anonimi (401) e utenti standard (403) e valida confirm-pi-sdk anti-spoofing', async () => {
    const app = express();
    app.use(express.json());
    registerMarketplaceRoutes(app, {
      getEnv: () => ({ MARKETPLACE_ADMIN_UIDS: 'admin_uid_1' }),
      verifyRequestUser: async (req) => {
        const uid = req.headers['x-test-uid'];
        return typeof uid === 'string' && uid.trim() ? { uid: uid.trim() } : null;
      },
    });

    const anonOrders = await runExpressRoute(app, 'GET', '/api/admin/external/orders');
    expect(anonOrders.status).toBe(401);

    const userOrders = await runExpressRoute(app, 'GET', '/api/admin/external/orders', {
      headers: { 'x-test-uid': 'regular_user' },
    });
    expect(userOrders.status).toBe(403);

    const userAffLinks = await runExpressRoute(app, 'GET', '/api/admin/affiliate/links', {
      headers: { 'x-test-uid': 'regular_user' },
    });
    expect(userAffLinks.status).toBe(403);

    const spoofSdkConfirm = await runExpressRoute(
      app,
      'POST',
      '/api/external/orders/extord_123/confirm-pi-sdk',
      {
        headers: { 'x-test-uid': 'regular_user' },
        body: { paymentId: 'pi_pay_123', amountPi: 0.01, verified: true },
      }
    );
    expect(spoofSdkConfirm.status).toBe(400);
    expect(spoofSdkConfirm.json?.code).toBe('FORBIDDEN_CLIENT_CLAIM');
  });

  it('renderizza PrivateAdminHub e verifica rimozione ExternalPurchaseModal da InvertedTPages', () => {
    const adminHtml = renderToStaticMarkup(
      React.createElement(PrivateAdminHub, {
        isOpen: true,
        onClose: () => {},
        adminUid: 'admin_test_uid',
      })
    );
    expect(adminHtml).toContain('Pagina Privata Operativa');
    expect(adminHtml).toContain('Wallet 1');
    expect(adminHtml).toContain('Link &amp; Video Affiliati');

    const invertedSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/InvertedTPages.tsx'),
      'utf8'
    );
    expect(invertedSrc).not.toContain('ExternalPurchaseModal');
    expect(invertedSrc).toContain('PrivateAdminHub');
    expect(invertedSrc).toContain('checkAdminMarketplaceAccess');
  });
});
