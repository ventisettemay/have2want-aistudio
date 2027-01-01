import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { describe, expect, it, vi } from 'vitest';
import {
  checkOrderPaymentOnHorizon,
  createExternalOrder,
  expireStaleAwaitingPaymentOrder,
  fulfillConfirmedOrderWithCode,
  getExternalOrderForActor,
  toCustomerOrderStatusView,
  transitionExternalOrderState,
  validateCategoryMetadata,
  type ExternalOrderPersistenceAdapters,
  type StoredOrderWithMeta,
} from '../server/marketplace/externalOrderManager';
import {
  decryptDeliveryCode,
  DeliveryCipherError,
  encryptDeliveryCode,
} from '../server/marketplace/deliveryCipher';
import { generateOrderPaymentMemoCode } from '../server/marketplace/externalWalletManager';
import type { HorizonGetFetchLike, MonitorPersistenceAdapters } from '../server/marketplace/piBlockchainMonitor';
import { registerMarketplaceRoutes } from '../server/marketplace/routes';
import { getExternalEngineStatus } from '../server/marketplace/externalEngineScaffold';
import {
  INSTANT_DIGITAL_CATEGORIES,
  type ExternalOrderRecord,
  type ExternalProductCategory,
  type OrderEventRecord,
  type PiTransactionRecord,
} from '../server/marketplace/types';
import { newPriceLockId, PRICE_LOCK_SCHEMA, signPriceLock, type PriceLockRecord } from '../server/pricing/core';
import type { PriceLockDeps, PriceLockStore } from '../server/pricing/priceLock';

const TEST_EXT_PUB = 'GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7';
const TEST_OTHER_PUB = 'GCFXHS4GXL6BVUCXBWXGTITROWLVYXQKQLF4YH5O5JT3YZXCYPAFBJZB';
const TEST_HMAC_SECRET = 'test_secret_hmac_key_at_least_32_chars_long';
const TEST_DELIVERY_KEY_HEX = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const TEST_TX_HASH_1 = '1'.repeat(64);
const TEST_TX_HASH_2 = '2'.repeat(64);
const BASE_NOW_MS = Date.parse('2026-12-28T10:00:00.000Z');

function makeMemoryPriceLockStore(): PriceLockStore {
  const map = new Map<string, PriceLockRecord>();
  return {
    async save(record) {
      map.set(record.id, { ...record });
    },
    async get(id) {
      const rec = map.get(id);
      return rec ? { ...rec } : null;
    },
    async consume(id, consumedBy, consumedAt) {
      const rec = map.get(id);
      if (!rec) return { ok: false, reason: 'not-found' };
      if (rec.status === 'CONSUMED') return { ok: false, reason: 'already-consumed' };
      const updated: PriceLockRecord = { ...rec, status: 'CONSUMED', consumedBy, consumedAt };
      map.set(id, updated);
      return { ok: true, record: { ...updated } };
    },
  };
}

async function createSignedTestLock(
  store: PriceLockStore,
  overrides: Partial<PriceLockRecord> = {}
): Promise<PriceLockRecord> {
  const base: PriceLockRecord = {
    schema: PRICE_LOCK_SCHEMA,
    id: newPriceLockId(),
    status: 'PRICE_LOCKED',
    countryCode: 'IT',
    countryName: 'Italy',
    isSovereign: true,
    currencyCode: 'EUR',
    currencyType: 'currency',
    currencyFallback: false,
    durationDays: 14,
    durationFactor: 1,
    B: 25,
    B_currency: 'USD',
    I: 1,
    I_source: 'test',
    launchCoefficient: 1,
    piPriceUsd: 2,
    piPriceEur: 1.85,
    piPriceSource: 'test',
    piPriceFetchedAt: new Date(BASE_NOW_MS).toISOString(),
    piPriceIsStale: false,
    amountPi: 12.5,
    localEquivalent: {
      currency: 'EUR',
      amount: 23.13,
      rate: 0.925,
      rateDate: '2026-12-28',
      source: 'test',
      isFallback: false,
    },
    createdAt: new Date(BASE_NOW_MS).toISOString(),
    expiresAt: new Date(BASE_NOW_MS + 15 * 60 * 1000).toISOString(),
    signature: '',
    ...overrides,
  };
  const signature = await signPriceLock(base, TEST_HMAC_SECRET);
  const signed = { ...base, signature };
  await store.save(signed);
  return signed;
}

function makeInMemoryOrderAdapters() {
  const orders = new Map<string, StoredOrderWithMeta>();
  const events: OrderEventRecord[] = [];
  let versionCounter = 1;

  const adapters: ExternalOrderPersistenceAdapters = {
    getOrderWithMeta: async (orderId) => ({
      ok: true,
      record: orders.has(orderId) ? { ...orders.get(orderId)!, order: { ...orders.get(orderId)!.order } } : null,
    }),
    listOrdersByUser: async (userUid, limit) => ({
      ok: true,
      orders: [...orders.values()]
        .filter((s) => s.order.userUid === userUid)
        .map((s) => ({ ...s.order }))
        .slice(0, limit),
    }),
    listEventsByOrder: async (orderId, limit) => ({
      ok: true,
      events: events.filter((e) => e.orderId === orderId).slice(0, limit),
    }),
    createOrderAtomic: async (order, newEvents) => {
      if (orders.has(order.id)) {
        return { ok: false, status: 409, conflict: true, error: 'order already exists' };
      }
      const updateTime = `2026-12-28T10:00:0${versionCounter++}.000Z`;
      orders.set(order.id, { order: { ...order }, updateTime });
      events.push(...newEvents);
      return { ok: true, updateTime };
    },
    updateOrderAtomic: async (order, expectedUpdateTime, evt) => {
      const current = orders.get(order.id);
      if (!current) {
        return { ok: false, status: 404, error: 'not found' };
      }
      if (current.updateTime !== expectedUpdateTime) {
        return { ok: false, status: 409, conflict: true, error: 'updateTime mismatch' };
      }
      if (events.some((e) => e.id === evt.id)) {
        return { ok: false, status: 409, conflict: true, error: 'duplicate event' };
      }
      const updateTime = `2026-12-28T10:00:${String(versionCounter++).padStart(2, '0')}.000Z`;
      orders.set(order.id, { order: { ...order }, updateTime });
      events.push(evt);
      return { ok: true, updateTime };
    },
    updateOrderWithEventsAtomic: async (order, expectedUpdateTime, newEvents) => {
      const current = orders.get(order.id);
      if (!current) {
        return { ok: false, status: 404, error: 'not found' };
      }
      if (current.updateTime !== expectedUpdateTime) {
        return { ok: false, status: 409, conflict: true, error: 'updateTime mismatch' };
      }
      for (const evt of newEvents) {
        if (events.some((e) => e.id === evt.id)) {
          return { ok: false, status: 409, conflict: true, error: 'duplicate event' };
        }
      }
      const updateTime = `2026-12-28T10:00:${String(versionCounter++).padStart(2, '0')}.000Z`;
      orders.set(order.id, { order: { ...order }, updateTime });
      events.push(...newEvents);
      return { ok: true, updateTime };
    },
  };

  const makeMonitorAdapters = (): {
    txStore: Map<string, PiTransactionRecord>;
    monitorAdapters: MonitorPersistenceAdapters;
  } => {
    const txStore = new Map<string, PiTransactionRecord>();
    const monitorAdapters: MonitorPersistenceAdapters = {
      findOrderByMemo: async (memoCode) => {
        for (const s of orders.values()) {
          if (s.order.paymentMemoCode === memoCode) return { ok: true, order: { ...s.order } };
        }
        return { ok: true, order: null };
      },
      findConfirmedTxHashForOrder: async (orderId) => {
        for (const tx of txStore.values()) {
          if (tx.orderId === orderId && tx.verificationStatus === 'CONFIRMED') {
            return { ok: true, txHash: tx.txHash };
          }
        }
        return { ok: true, txHash: null };
      },
      savePiTransactionIfAbsent: async (record) => {
        if (txStore.has(record.id)) {
          return { ok: false, status: 409, alreadyExists: true, error: 'duplicate tx' };
        }
        txStore.set(record.id, { ...record });
        return { ok: true, status: 201 };
      },
      saveOrderEventIfAbsent: async (evt) => {
        if (events.some((e) => e.id === evt.id)) {
          return { ok: false, status: 409, alreadyExists: true, error: 'duplicate evt' };
        }
        events.push({
          id: evt.id,
          flow: 'EXTERNAL',
          orderId: evt.orderId,
          eventType: evt.eventType,
          actorType: evt.actorType,
          correlationId: evt.correlationId,
          idempotencyKey: evt.idempotencyKey,
          createdAt: evt.nowIso || new Date(BASE_NOW_MS).toISOString(),
        });
        return { ok: true, status: 201 };
      },
    };
    return { txStore, monitorAdapters };
  };

  return { orders, events, adapters, makeMonitorAdapters };
}

function makeHorizonMock(params: {
  txHash: string;
  to: string;
  memo: string;
  amount: string;
  ledger?: number;
  latestLedger?: number;
  successful?: boolean;
}): HorizonGetFetchLike {
  const base = 'https://api.testnet.minepi.com';
  return async (url) => {
    if (url === base) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ history_latest_ledger: params.latestLedger ?? 5005 }),
      };
    }
    if (url === `${base}/transactions/${params.txHash}`) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          id: params.txHash,
          successful: params.successful ?? true,
          ledger: params.ledger ?? 5000,
          created_at: new Date(BASE_NOW_MS).toISOString(),
          memo_type: 'text',
          memo: params.memo,
        }),
      };
    }
    if (url === `${base}/transactions/${params.txHash}/operations?limit=20`) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          _embedded: {
            records: [
              {
                id: 'op_1',
                transaction_hash: params.txHash,
                type: 'payment',
                asset_type: 'native',
                to: params.to,
                amount: params.amount,
                transaction_successful: params.successful ?? true,
              },
            ],
          },
        }),
      };
    }
    return { ok: false, status: 404, json: async () => ({ status: 404 }) };
  };
}

describe('Fase 5 — External Order Manager (macchina a 10 stati + categorie digitali istantanee)', () => {
  it('supporta tutte le 4 categorie digitali istantanee (GIFT_CARD, FUEL_VOUCHER, MOBILE_TOPUP, DIGITAL_VOUCHER) e valida metadata', async () => {
    const store = makeMemoryPriceLockStore();
    const priceLockDeps: PriceLockDeps = { store, secret: TEST_HMAC_SECRET };
    const { adapters } = makeInMemoryOrderAdapters();
    const env = { PI_EXT_WALLET_PUBLIC_KEY: TEST_EXT_PUB, PI_EXT_WALLET_NETWORK: 'testnet' };

    const cases: Array<{ category: ExternalProductCategory; meta: Record<string, string> }> = [
      { category: 'GIFT_CARD', meta: { denominationLabel: '25 EUR', regionCode: 'IT' } },
      { category: 'FUEL_VOUCHER', meta: { denominationLabel: '50 EUR', regionCode: 'IT', providerCode: 'Q8' } },
      { category: 'MOBILE_TOPUP', meta: { targetRef: '+393401234567', providerCode: 'TIM' } },
      { category: 'DIGITAL_VOUCHER', meta: { denominationLabel: '10 EUR', regionCode: 'EU' } },
    ];

    expect([...INSTANT_DIGITAL_CATEGORIES]).toEqual([
      'GIFT_CARD',
      'FUEL_VOUCHER',
      'MOBILE_TOPUP',
      'DIGITAL_VOUCHER',
    ]);

    for (let i = 0; i < cases.length; i++) {
      const lock = await createSignedTestLock(store, { amountPi: 10 + i });
      const res = await createExternalOrder({
        userUid: 'user_abc',
        body: {
          productId: `prod_digital_${i}`,
          category: cases[i].category,
          priceLockId: lock.id,
          idempotencyKey: `idem_digital_cat_${i}`,
          categoryMeta: cases[i].meta,
        },
        env,
        priceLockDeps,
        adapters,
        nowMs: BASE_NOW_MS,
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.status).toBe(201);
        expect(res.order.status).toBe('AWAITING_PAYMENT');
        expect(res.order.category).toBe(cases[i].category);
        expect(res.order.categoryMeta).toEqual(cases[i].meta);
        expect(res.order.paymentMemoCode).toBe(generateOrderPaymentMemoCode(res.order.id));
        expect(res.paymentInstructions.mode).toBe('receive_only');
        expect(res.paymentInstructions.a2uAllowed).toBe(false);
        expect(res.paymentInstructions.network).toBe('testnet');
        expect(res.customerView.status).toBe('AWAITING_PAYMENT');
        expect(res.customerView.statusLabel).toBe('In attesa di pagamento');
      }
    }

    // Rifiuto codici segreti/voucher dal client in categoryMeta
    expect(validateCategoryMetadata('GIFT_CARD', { code: 'SECRET-123' }).ok).toBe(false);
    expect(validateCategoryMetadata('MOBILE_TOPUP', { targetRef: '12' }).ok).toBe(false);
  });

  it('garantisce idempotenza creazione, rifiuto payload diverso (409), firma HMAC errata e claim client vietati', async () => {
    const store = makeMemoryPriceLockStore();
    const priceLockDeps: PriceLockDeps = { store, secret: TEST_HMAC_SECRET };
    const { adapters, orders, events } = makeInMemoryOrderAdapters();
    const env = { PI_EXT_WALLET_PUBLIC_KEY: TEST_EXT_PUB };
    const lock = await createSignedTestLock(store, { amountPi: 12.5 });

    // Claim manuali bloccati
    const spoofed = await createExternalOrder({
      userUid: 'user_1',
      body: {
        productId: 'prod_1',
        category: 'GIFT_CARD',
        priceLockId: lock.id,
        idempotencyKey: 'idem_order_0001',
        amountPi: 0.01,
        manualTxId: 'fake',
      },
      env,
      priceLockDeps,
      adapters,
      nowMs: BASE_NOW_MS,
    });
    expect(spoofed.ok).toBe(false);
    if (spoofed.ok === false && 'code' in spoofed) expect(spoofed.status).toBe(400);

    // Creazione reale
    const first = await createExternalOrder({
      userUid: 'user_1',
      body: {
        productId: 'prod_1',
        category: 'GIFT_CARD',
        priceLockId: lock.id,
        idempotencyKey: 'idem_order_0001',
      },
      env,
      priceLockDeps,
      adapters,
      nowMs: BASE_NOW_MS,
    });
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.status).toBe(201);
      expect(first.order.amountStroopsExpected).toBe('125000000');
    }
    expect(orders.size).toBe(1);
    expect(events.length).toBe(2); // CREATED + AWAITING_PAYMENT

    // Replay identico -> 200 senza duplicati
    const replay = await createExternalOrder({
      userUid: 'user_1',
      body: {
        productId: 'prod_1',
        category: 'GIFT_CARD',
        priceLockId: lock.id,
        idempotencyKey: 'idem_order_0001',
      },
      env,
      priceLockDeps,
      adapters,
      nowMs: BASE_NOW_MS,
    });
    expect(replay.ok).toBe(true);
    if (replay.ok) {
      expect(replay.status).toBe(200);
      expect(replay.idempotentReplay).toBe(true);
    }
    expect(orders.size).toBe(1);

    // Stessa idempotencyKey con productId diverso -> 409
    const conflict = await createExternalOrder({
      userUid: 'user_1',
      body: {
        productId: 'prod_DIFF',
        category: 'GIFT_CARD',
        priceLockId: lock.id,
        idempotencyKey: 'idem_order_0001',
      },
      env,
      priceLockDeps,
      adapters,
      nowMs: BASE_NOW_MS,
    });
    expect(conflict.ok).toBe(false);
    if (conflict.ok === false && 'code' in conflict) {
      expect(conflict.status).toBe(409);
      expect(conflict.code).toBe('IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD');
    }

    // Lock con firma alterata -> 409
    const badLock = await createSignedTestLock(store, { amountPi: 5 });
    await store.save({ ...badLock, amountPi: 1 });
    const badSigRes = await createExternalOrder({
      userUid: 'user_1',
      body: {
        productId: 'prod_2',
        category: 'FUEL_VOUCHER',
        priceLockId: badLock.id,
        idempotencyKey: 'idem_order_bad_sig',
      },
      env,
      priceLockDeps,
      adapters,
      nowMs: BASE_NOW_MS,
    });
    expect(badSigRes.ok).toBe(false);
    if (badSigRes.ok === false && 'code' in badSigRes) {
      expect(badSigRes.status).toBe(409);
      expect(badSigRes.code).toBe('PRICE_LOCK_SIGNATURE_INVALID');
    }

    // Lock già consumato -> 409
    const reuseLock = await createExternalOrder({
      userUid: 'user_2',
      body: {
        productId: 'prod_1',
        category: 'GIFT_CARD',
        priceLockId: lock.id,
        idempotencyKey: 'idem_order_user2',
      },
      env,
      priceLockDeps,
      adapters,
      nowMs: BASE_NOW_MS,
    });
    expect(reuseLock.ok).toBe(false);
    if (reuseLock.ok === false && 'code' in reuseLock) {
      expect(reuseLock.status).toBe(409);
      expect(reuseLock.code).toBe('PRICE_LOCK_ALREADY_CONSUMED');
    }
  });

  it('integra Fase 4 -> Fase 5: UNDERPAID non conferma, CONFIRMED avanza, blocca conferma manuale admin e completa 10 stati', async () => {
    const store = makeMemoryPriceLockStore();
    const priceLockDeps: PriceLockDeps = { store, secret: TEST_HMAC_SECRET };
    const { adapters, makeMonitorAdapters, orders } = makeInMemoryOrderAdapters();
    const { monitorAdapters } = makeMonitorAdapters();
    const env = { PI_EXT_WALLET_PUBLIC_KEY: TEST_EXT_PUB, PI_EXT_WALLET_NETWORK: 'testnet' };
    const lock = await createSignedTestLock(store, { amountPi: 12.5 });

    const created = await createExternalOrder({
      userUid: 'buyer_1',
      body: {
        productId: 'prod_fuel_50',
        category: 'FUEL_VOUCHER',
        priceLockId: lock.id,
        idempotencyKey: 'idem_flow_10states',
      },
      env,
      priceLockDeps,
      adapters,
      nowMs: BASE_NOW_MS,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const orderId = created.order.id;
    const memo = created.order.paymentMemoCode;

    // Cross-user accesso bloccato (403)
    const crossRead = await getExternalOrderForActor({
      orderId,
      actor: { type: 'USER', uid: 'other_user', isAdmin: false },
      env,
      adapters,
    });
    expect(crossRead.ok).toBe(false);
    if (crossRead.ok === false && 'code' in crossRead) expect(crossRead.status).toBe(403);

    // Tentativo admin di forzare PAYMENT_CONFIRMED manualmente -> 403
    const manualAdmin = await transitionExternalOrderState({
      orderId,
      toState: 'PAYMENT_CONFIRMED',
      actor: { type: 'ADMIN', uid: 'admin_1', isAdmin: true },
      reason: 'manual bypass',
      env,
      adapters,
      nowMs: BASE_NOW_MS,
    });
    expect(manualAdmin.ok).toBe(false);
    if (manualAdmin.ok === false && 'code' in manualAdmin) {
      expect(manualAdmin.status).toBe(403);
      expect(manualAdmin.code).toBe('MANUAL_PAYMENT_CONFIRMATION_FORBIDDEN');
    }

    // Scorciatoia non consentita (AWAITING_PAYMENT -> DELIVERED) -> 400
    const shortcut = await transitionExternalOrderState({
      orderId,
      toState: 'DELIVERED',
      actor: { type: 'ADMIN', uid: 'admin_1', isAdmin: true },
      reason: 'skip',
      env,
      adapters,
      nowMs: BASE_NOW_MS,
    });
    expect(shortcut.ok).toBe(false);
    if (shortcut.ok === false && 'code' in shortcut) {
      expect(shortcut.status).toBe(400);
      expect(shortcut.code).toBe('INVALID_STATE_TRANSITION');
    }

    // Pagamento insufficiente (UNDERPAID) -> solo PAYMENT_DETECTED, MAI PAYMENT_CONFIRMED
    const underpaidFetch = makeHorizonMock({
      txHash: TEST_TX_HASH_1,
      to: TEST_EXT_PUB,
      memo,
      amount: '12.4000000',
    });
    const underpaidRes = await checkOrderPaymentOnHorizon({
      orderId,
      txHash: TEST_TX_HASH_1,
      actor: { type: 'USER', uid: 'buyer_1', isAdmin: false },
      env,
      fetchImpl: underpaidFetch,
      monitorAdapters,
      orderAdapters: adapters,
      nowMs: BASE_NOW_MS + 1000,
    });
    expect(underpaidRes.ok).toBe(true);
    if (underpaidRes.ok) {
      expect(underpaidRes.verificationStatus).toBe('UNDERPAID');
      expect(underpaidRes.order.status).toBe('PAYMENT_DETECTED');
      expect(underpaidRes.customerView.status).toBe('PAYMENT_VERIFYING');
    }

    // Destinazione errata -> non avanza
    const wrongDestFetch = makeHorizonMock({
      txHash: TEST_TX_HASH_2,
      to: TEST_OTHER_PUB,
      memo,
      amount: '12.5000000',
    });
    const wrongDestRes = await checkOrderPaymentOnHorizon({
      orderId,
      txHash: TEST_TX_HASH_2,
      actor: { type: 'USER', uid: 'buyer_1', isAdmin: false },
      env,
      fetchImpl: wrongDestFetch,
      monitorAdapters,
      orderAdapters: adapters,
      nowMs: BASE_NOW_MS + 2000,
    });
    expect(wrongDestRes.ok).toBe(true);
    if (wrongDestRes.ok) {
      expect(wrongDestRes.verificationStatus).toBe('INVALID_DESTINATION');
      expect(wrongDestRes.order.status).toBe('PAYMENT_DETECTED');
    }

    // Transazione esatta confermata on-chain -> PAYMENT_CONFIRMED
    const confirmedHash = '3'.repeat(64);
    const confirmedFetch = makeHorizonMock({
      txHash: confirmedHash,
      to: TEST_EXT_PUB,
      memo,
      amount: '12.5000000',
    });
    const confirmedRes = await checkOrderPaymentOnHorizon({
      orderId,
      txHash: confirmedHash,
      actor: { type: 'USER', uid: 'buyer_1', isAdmin: false },
      env,
      fetchImpl: confirmedFetch,
      monitorAdapters,
      orderAdapters: adapters,
      nowMs: BASE_NOW_MS + 3000,
    });
    expect(confirmedRes.ok).toBe(true);
    if (confirmedRes.ok) {
      expect(confirmedRes.verificationStatus).toBe('CONFIRMED');
      expect(confirmedRes.order.status).toBe('PAYMENT_CONFIRMED');
      expect(confirmedRes.customerView.statusLabel).toBe('Pagamento ricevuto');
    }

    // Admin prosegue ciclo controllato: PROCESSING -> SUPPLIER_PAID -> DELIVERED -> REFUND_PENDING -> REFUNDED
    const admin = { type: 'ADMIN' as const, uid: 'admin_1', isAdmin: true };
    const p1 = await transitionExternalOrderState({ orderId, toState: 'PROCESSING', actor: admin, reason: 'In carico', env, adapters, nowMs: BASE_NOW_MS + 4000 });
    expect(p1.ok && p1.order.status === 'PROCESSING' && p1.customerView.statusLabel === 'In preparazione').toBe(true);

    const p2 = await transitionExternalOrderState({
      orderId,
      toState: 'SUPPLIER_PAID',
      actor: admin,
      supplierId: 'sup_fuel',
      supplierRef: 'SUP-REF-991',
      reason: 'Acquistato da riserva fornitore',
      env,
      adapters,
      nowMs: BASE_NOW_MS + 5000,
    });
    expect(p2.ok && p2.order.status === 'SUPPLIER_PAID').toBe(true);

    const p3 = await transitionExternalOrderState({
      orderId,
      toState: 'DELIVERED',
      actor: admin,
      reason: 'Buono carburante consegnato',
      deliverySummaryInput: { deliveryType: 'CODE', referenceNote: 'Voucher disponibile in area ordini' },
      env,
      adapters,
      nowMs: BASE_NOW_MS + 6000,
    });
    expect(p3.ok && p3.order.status === 'DELIVERED' && p3.customerView.statusLabel === 'Consegnato').toBe(true);

    const p4 = await transitionExternalOrderState({
      orderId,
      toState: 'REFUND_PENDING',
      actor: admin,
      reason: 'Richiesta rimborso approvata',
      env,
      adapters,
      nowMs: BASE_NOW_MS + 7000,
    });
    expect(p4.ok && p4.order.status === 'REFUND_PENDING').toBe(true);

    const p5 = await transitionExternalOrderState({
      orderId,
      toState: 'REFUNDED',
      actor: admin,
      refundRef: 'EXT-MANUAL-REF-42',
      reason: 'Rimborso esterno completato',
      env,
      adapters,
      nowMs: BASE_NOW_MS + 8000,
    });
    expect(p5.ok && p5.order.status === 'REFUNDED' && p5.customerView.statusLabel === 'Rimborsato').toBe(true);

    // REFUNDED è terminale: nessuna transizione successiva consentita
    const afterTerminal = await transitionExternalOrderState({
      orderId,
      toState: 'FAILED',
      actor: admin,
      reason: 'invalid',
      env,
      adapters,
      nowMs: BASE_NOW_MS + 9000,
    });
    expect(afterTerminal.ok).toBe(false);

    // Nessun riferimento tecnico exchange/USDT nella vista cliente
    const customerJson = JSON.stringify(toCustomerOrderStatusView(orders.get(orderId)!.order, env));
    expect(customerJson).not.toMatch(/USDT|USDC|supplierRef|exchange|stroops/i);
  });

  it('gestisce conflitto di concorrenza ottimistica (updateTime) e scadenza ordini', async () => {
    const store = makeMemoryPriceLockStore();
    const priceLockDeps: PriceLockDeps = { store, secret: TEST_HMAC_SECRET };
    const { adapters, orders } = makeInMemoryOrderAdapters();
    const env = { PI_EXT_WALLET_PUBLIC_KEY: TEST_EXT_PUB };
    const lock = await createSignedTestLock(store, { amountPi: 5 });

    const created = await createExternalOrder({
      userUid: 'user_exp',
      body: {
        productId: 'prod_exp',
        category: 'MOBILE_TOPUP',
        priceLockId: lock.id,
        idempotencyKey: 'idem_exp_test_1',
      },
      env,
      priceLockDeps,
      adapters,
      nowMs: BASE_NOW_MS,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    // Non ancora scaduto -> 409
    const earlyExpire = await expireStaleAwaitingPaymentOrder({
      orderId: created.order.id,
      actor: { type: 'ADMIN', uid: 'admin_1', isAdmin: true },
      env,
      adapters,
      nowMs: BASE_NOW_MS + 1000,
    });
    expect(earlyExpire.ok).toBe(false);
    if (earlyExpire.ok === false && 'code' in earlyExpire) expect(earlyExpire.code).toBe('ORDER_NOT_EXPIRED_YET');

    // Conflitto updateTime simulato -> 409 CONCURRENT_STATE_CONFLICT
    const staleAdapters: ExternalOrderPersistenceAdapters = {
      ...adapters,
      updateOrderAtomic: async (order, _expected, evt) =>
        adapters.updateOrderAtomic!(order, 'stale-version-time', evt, env),
    };
    const conflictRes = await transitionExternalOrderState({
      orderId: created.order.id,
      toState: 'FAILED',
      actor: { type: 'SYSTEM' },
      reason: 'test conflict',
      env,
      adapters: staleAdapters,
      nowMs: BASE_NOW_MS,
    });
    expect(conflictRes.ok).toBe(false);
    if (conflictRes.ok === false && 'code' in conflictRes) {
      expect(conflictRes.status).toBe(409);
      expect(conflictRes.code).toBe('CONCURRENT_STATE_CONFLICT');
    }

    // Scaduto -> FAILED
    const expMs = Date.parse(orders.get(created.order.id)!.order.expiresAt) + 1000;
    const expired = await expireStaleAwaitingPaymentOrder({
      orderId: created.order.id,
      actor: { type: 'ADMIN', uid: 'admin_1', isAdmin: true },
      env,
      adapters,
      nowMs: expMs,
    });
    expect(expired.ok).toBe(true);
    if (expired.ok) {
      expect(expired.order.status).toBe('FAILED');
      expect(expired.customerView.statusLabel).toBe('Annullato');
    }
  });

  it('protegge le rotte API Fase 5 (401/403/400/503) e mantiene Fasi 7–10 disattivate', async () => {
    const extStatus = getExternalEngineStatus({ PI_EXT_WALLET_PUBLIC_KEY: TEST_EXT_PUB });
    expect(extStatus.phase).toBe('PHASE_7_DELIVERY_NOTIFICATIONS_READY');
    expect(extStatus.capabilities.exchangeConnectorActive).toBe(false);
    expect(extStatus.capabilities.supplierConnectorActive).toBe(false);
    expect(extStatus.capabilities.automaticDeliveryActive).toBe(false);

    const app = express();
    app.use(express.json());
    registerMarketplaceRoutes(app, {
      getEnv: () => ({ PI_EXT_WALLET_PUBLIC_KEY: TEST_EXT_PUB, MARKETPLACE_ADMIN_UIDS: 'admin_1' }),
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
      expect((await fetch(`${baseUrl}/api/external/orders`)).status).toBe(401);
      expect((await fetch(`${baseUrl}/api/external/orders/extord_abc`)).status).toBe(401);
      expect(
        (
          await fetch(`${baseUrl}/api/external/orders/extord_abc/check-payment`, {
            method: 'POST',
            headers: { Authorization: 'Bearer user', 'Content-Type': 'application/json' },
            body: JSON.stringify({ txHash: TEST_TX_HASH_1, manualTxId: TEST_TX_HASH_1 }),
          })
        ).status
      ).toBe(400);
      expect(
        (
          await fetch(`${baseUrl}/api/admin/external/orders/extord_abc/transition`, {
            method: 'POST',
            headers: { Authorization: 'Bearer user', 'Content-Type': 'application/json' },
            body: JSON.stringify({ toState: 'PROCESSING' }),
          })
        ).status
      ).toBe(403);
      expect(
        (
          await fetch(`${baseUrl}/api/admin/external/orders/extord_abc/transition`, {
            method: 'POST',
            headers: { Authorization: 'Bearer admin', 'Content-Type': 'application/json' },
            body: JSON.stringify({ toState: 'PAYMENT_CONFIRMED' }),
          })
        ).status
      ).toBe(403);
      expect(
        (
          await fetch(`${baseUrl}/api/admin/external/orders/extord_abc/expire`, {
            method: 'POST',
            headers: { Authorization: 'Bearer admin' },
          })
        ).status
      ).toBe(503);
      expect(
        (
          await fetch(`${baseUrl}/api/admin/external/orders/extord_abc/fulfill`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ deliveryCode: 'ABC-123', supplierRef: 'SUP-1' }),
          })
        ).status
      ).toBe(401);
      expect(
        (
          await fetch(`${baseUrl}/api/admin/external/orders/extord_abc/fulfill`, {
            method: 'POST',
            headers: { Authorization: 'Bearer user', 'Content-Type': 'application/json' },
            body: JSON.stringify({ deliveryCode: 'ABC-123', supplierRef: 'SUP-1' }),
          })
        ).status
      ).toBe(403);
      expect(
        (
          await fetch(`${baseUrl}/api/admin/external/orders/extord_abc/fulfill`, {
            method: 'POST',
            headers: { Authorization: 'Bearer admin', 'Content-Type': 'application/json' },
            body: JSON.stringify({ deliveryCode: 'ABC-123', supplierRef: 'SUP-1', status: 'DELIVERED' }),
          })
        ).status
      ).toBe(400);
      expect(
        (
          await fetch(`${baseUrl}/api/admin/external/orders/extord_abc/fulfill`, {
            method: 'POST',
            headers: { Authorization: 'Bearer admin', 'Content-Type': 'application/json' },
            body: JSON.stringify({ deliveryCode: 'ABC-123', supplierRef: 'SUP-1' }),
          })
        ).status
      ).toBe(503);
    } finally {
      server.close();
    }
  });

  it('cifra e decifra codici consegna con AES-256-GCM (IV 12 byte, authTag 16 byte, fail-closed 503)', () => {
    expect(() => encryptDeliveryCode('GIFT-9999-XXXX', {})).toThrowError(DeliveryCipherError);
    try {
      encryptDeliveryCode('GIFT-9999-XXXX', {});
    } catch (err: any) {
      expect(err.status).toBe(503);
      expect(err.code).toBe('DELIVERY_ENCRYPTION_NOT_CONFIGURED');
    }

    const env = { DELIVERY_CODE_ENCRYPTION_KEY: TEST_DELIVERY_KEY_HEX };
    const enc1 = encryptDeliveryCode('GIFT-9999-XXXX', env);
    const enc2 = encryptDeliveryCode('GIFT-9999-XXXX', env);
    expect(enc1).not.toBe(enc2); // IV casuale diverso per ogni cifratura

    const [ivHex, tagHex, dataHex] = enc1.split(':');
    expect(ivHex).toHaveLength(24);
    expect(tagHex).toHaveLength(32);
    expect(dataHex.length).toBeGreaterThan(0);

    expect(decryptDeliveryCode(enc1, env)).toBe('GIFT-9999-XXXX');
    expect(decryptDeliveryCode(enc2, env)).toBe('GIFT-9999-XXXX');

    // Validazione lunghezza IV / authTag / tamper
    expect(() => decryptDeliveryCode(`abcd:${tagHex}:${dataHex}`, env)).toThrowError(/IV non valido/);
    expect(() => decryptDeliveryCode(`${ivHex}:abcd:${dataHex}`, env)).toThrowError(/authTag GCM non valido/);
    const tamperedTag = `${tagHex.slice(0, 30)}${tagHex.slice(30) === 'aa' ? 'bb' : 'aa'}`;
    expect(() => decryptDeliveryCode(`${ivHex}:${tamperedTag}:${dataHex}`, env)).toThrowError(/autenticazione GCM/);
  });

  it('fulfillConfirmedOrderWithCode rispetta tutti gli stati (PAYMENT_CONFIRMED -> PROCESSING -> SUPPLIER_PAID -> DELIVERED), cifra su Firestore e decifra solo per owner/admin', async () => {
    const store = makeMemoryPriceLockStore();
    const priceLockDeps: PriceLockDeps = { store, secret: TEST_HMAC_SECRET };
    const { adapters, makeMonitorAdapters, orders } = makeInMemoryOrderAdapters();
    const { monitorAdapters } = makeMonitorAdapters();
    const env = {
      PI_EXT_WALLET_PUBLIC_KEY: TEST_EXT_PUB,
      PI_EXT_WALLET_NETWORK: 'testnet',
      DELIVERY_CODE_ENCRYPTION_KEY: TEST_DELIVERY_KEY_HEX,
    };
    const lock = await createSignedTestLock(store, { amountPi: 15 });

    const created = await createExternalOrder({
      userUid: 'owner_user_1',
      body: {
        productId: 'prod_amz_25',
        category: 'GIFT_CARD',
        priceLockId: lock.id,
        idempotencyKey: 'idem_fulfill_001',
      },
      env,
      priceLockDeps,
      adapters,
      nowMs: BASE_NOW_MS,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const orderId = created.order.id;

    // Bloccato prima di PAYMENT_CONFIRMED (409)
    const beforeConfirm = await fulfillConfirmedOrderWithCode({
      orderId,
      deliveryCode: 'AMZ-SECRET-1234',
      supplierRef: 'BITREFILL-INV-1',
      adminUid: 'admin_1',
      env,
      adapters,
    });
    expect(beforeConfirm.ok).toBe(false);
    if (beforeConfirm.ok === false && 'code' in beforeConfirm) {
      expect(beforeConfirm.status).toBe(409);
      expect(beforeConfirm.code).toBe('INVALID_ORDER_STATE');
    }

    // Conferma on-chain tramite Fase 4
    const confirmedHash = '9'.repeat(64);
    const horizonFetch = makeHorizonMock({
      txHash: confirmedHash,
      to: TEST_EXT_PUB,
      memo: created.order.paymentMemoCode,
      amount: '15.0000000',
    });
    const payCheck = await checkOrderPaymentOnHorizon({
      orderId,
      txHash: confirmedHash,
      actor: { type: 'USER', uid: 'owner_user_1', isAdmin: false },
      env,
      fetchImpl: horizonFetch,
      monitorAdapters,
      orderAdapters: adapters,
      nowMs: BASE_NOW_MS + 1000,
    });
    expect(payCheck.ok && payCheck.order.status === 'PAYMENT_CONFIRMED').toBe(true);

    // Senza supplierRef tracciabile viene rifiutato (400)
    const missingRef = await fulfillConfirmedOrderWithCode({
      orderId,
      deliveryCode: 'AMZ-SECRET-1234',
      supplierRef: '   ',
      adminUid: 'admin_1',
      env,
      adapters,
    });
    expect(missingRef.ok).toBe(false);
    if (missingRef.ok === false && 'code' in missingRef) {
      expect(missingRef.status).toBe(400);
      expect(missingRef.code).toBe('SUPPLIER_REF_REQUIRED');
    }

    // Senza chiave AES viene bloccato fail-closed (503) senza cambiare stato ordine
    const noKeyRes = await fulfillConfirmedOrderWithCode({
      orderId,
      deliveryCode: 'AMZ-SECRET-1234',
      supplierRef: 'BITREFILL-INV-1',
      adminUid: 'admin_1',
      env: { PI_EXT_WALLET_PUBLIC_KEY: TEST_EXT_PUB },
      adapters,
    });
    expect(noKeyRes.ok).toBe(false);
    if (noKeyRes.ok === false && 'code' in noKeyRes) {
      expect(noKeyRes.status).toBe(503);
      expect(noKeyRes.code).toBe('DELIVERY_ENCRYPTION_NOT_CONFIGURED');
    }
    expect(orders.get(orderId)!.order.status).toBe('PAYMENT_CONFIRMED');

    // Evasione atomica valida: percorre tutti gli stati e salva solo ciphertext su Firestore
    const fulfilled = await fulfillConfirmedOrderWithCode({
      orderId,
      deliveryCode: 'AMZ-SECRET-1234',
      supplierRef: 'BITREFILL-INV-1',
      supplierId: 'bitrefill',
      adminUid: 'admin_1',
      env,
      adapters,
      nowMs: BASE_NOW_MS + 2000,
    });
    expect(fulfilled.ok).toBe(true);
    if (!fulfilled.ok) return;

    expect(fulfilled.status).toBe('DELIVERED');
    expect(fulfilled.supplierRef).toBe('BITREFILL-INV-1');
    expect(fulfilled.order.encryptedDeliveryCode).toBeUndefined();
    expect(fulfilled.events.map((e) => `${e.fromState}->${e.toState}`)).toEqual([
      'PAYMENT_CONFIRMED->PROCESSING',
      'PROCESSING->SUPPLIER_PAID',
      'SUPPLIER_PAID->DELIVERED',
    ]);

    const storedCipher = orders.get(orderId)!.order.encryptedDeliveryCode;
    expect(typeof storedCipher).toBe('string');
    expect(storedCipher).not.toContain('AMZ-SECRET-1234');
    expect(decryptDeliveryCode(storedCipher!, env)).toBe('AMZ-SECRET-1234');

    // Lettura da parte del proprietario: riceve deliveryCode in chiaro e MAI encryptedDeliveryCode
    const ownerRead = await getExternalOrderForActor({
      orderId,
      actor: { type: 'USER', uid: 'owner_user_1', isAdmin: false },
      env,
      adapters,
    });
    expect(ownerRead.ok).toBe(true);
    if (ownerRead.ok) {
      expect(ownerRead.deliveryCode).toBe('AMZ-SECRET-1234');
      expect(ownerRead.order.encryptedDeliveryCode).toBeUndefined();
      expect(ownerRead.customerView.statusLabel).toBe('Consegnato');
    }

    // Cross-user bloccato (403)
    const intruderRead = await getExternalOrderForActor({
      orderId,
      actor: { type: 'USER', uid: 'other_user_99', isAdmin: false },
      env,
      adapters,
    });
    expect(intruderRead.ok).toBe(false);
    if (intruderRead.ok === false && 'code' in intruderRead) {
      expect(intruderRead.status).toBe(403);
    }
  });

  it('audit statico: nessuna chiave privata, seed, A2U, scheduler automatico o chiamata fornitore/exchange', () => {
    const rawOrderMgr = fs.readFileSync(
      path.resolve(process.cwd(), 'server/marketplace/externalOrderManager.ts'),
      'utf8'
    );
    const src = rawOrderMgr.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    expect(src).not.toMatch(/Keypair\.random|PI_EXT_WALLET_SEED|PI_EXT_WALLET_PRIVATE_KEY|PI_WALLET_SEED/);
    expect(src).not.toMatch(/submitA2u|\/payments\/a2u|createPayment/);
    expect(src).not.toMatch(/\bsetInterval\s*\(/);
    expect(src).not.toMatch(/piSdkService|resolvePiSandboxMode/);
    expect(src).not.toMatch(/binance|okx|mexc|reloadly|bitrefill/i);

    const rawCipher = fs.readFileSync(
      path.resolve(process.cwd(), 'server/marketplace/deliveryCipher.ts'),
      'utf8'
    );
    const cipherSrc = rawCipher.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    expect(cipherSrc).toContain("'aes-256-gcm'");
    expect(cipherSrc).toContain('crypto.randomBytes(12)');
    expect(cipherSrc).not.toMatch(/process\.env/);
  });
});
