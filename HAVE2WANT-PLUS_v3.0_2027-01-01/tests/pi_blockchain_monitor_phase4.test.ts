import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { describe, expect, it, vi } from 'vitest';
import {
  classifyIncomingPayment,
  extractValidOrderMemo,
  getBlockchainMonitorStatus,
  parsePiAmountToStroops,
  resolveMinConfirmations,
  scanExternalWalletPaymentsOnHorizon,
  verifyTransactionOnHorizon,
  type HorizonGetFetchLike,
  type MonitorPersistenceAdapters,
} from '../server/marketplace/piBlockchainMonitor';
import { generateOrderPaymentMemoCode } from '../server/marketplace/externalWalletManager';
import { registerMarketplaceRoutes } from '../server/marketplace/routes';
import type { ExternalOrderRecord, PiTransactionRecord } from '../server/marketplace/types';

// Chiave pubblica Stellar/Pi valida generata solo per test (nessuna chiave privata reale)
const TEST_EXT_PUB = 'GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7';
const TEST_OTHER_PUB = 'GCFXHS4GXL6BVUCXBWXGTITROWLVYXQKQLF4YH5O5JT3YZXCYPAFBJZB';
const TEST_TX_HASH_1 = 'a'.repeat(64);
const TEST_TX_HASH_2 = 'b'.repeat(64);
const TEST_TX_HASH_3 = 'c'.repeat(64);
const TEST_ORDER_ID = 'ext_order_001';
const TEST_MEMO = generateOrderPaymentMemoCode(TEST_ORDER_ID);

function makeOrder(overrides: Partial<ExternalOrderRecord> = {}): ExternalOrderRecord {
  return {
    id: TEST_ORDER_ID,
    flow: 'EXTERNAL',
    userUid: 'user_123',
    productId: 'prod_giftcard_10',
    category: 'GIFT_CARD',
    status: 'AWAITING_PAYMENT',
    amountPiExpected: 12.3456789,
    amountStroopsExpected: '123456789',
    currencyRef: 'USD',
    amountFiatRef: 10,
    priceLockId: 'lock_001',
    paymentMemoCode: TEST_MEMO,
    idempotencyKey: 'idem_ext_order_001',
    createdAt: '2026-12-28T00:00:00.000Z',
    updatedAt: '2026-12-28T00:00:00.000Z',
    expiresAt: '2026-12-29T00:00:00.000Z',
    ...overrides,
  };
}

function makeInMemoryAdapters(orders: ExternalOrderRecord[]) {
  const txStore = new Map<string, PiTransactionRecord>();
  const eventStore = new Map<string, any>();

  const adapters: MonitorPersistenceAdapters = {
    findOrderByMemo: async (memoCode) => ({
      ok: true,
      order: orders.find((o) => o.paymentMemoCode === memoCode) || null,
    }),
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
        return { ok: false, status: 409, alreadyExists: true, error: 'already exists' };
      }
      txStore.set(record.id, record);
      return { ok: true, status: 201 };
    },
    saveOrderEventIfAbsent: async (evt) => {
      if (eventStore.has(evt.id)) {
        return { ok: false, status: 409, alreadyExists: true, error: 'already exists' };
      }
      eventStore.set(evt.id, evt);
      return { ok: true, status: 201 };
    },
  };

  return { txStore, eventStore, adapters };
}

function makeHorizonMock(routes: Record<string, { status?: number; body: any }>) {
  const calls: Array<{ url: string; method?: string; redirect?: RequestRedirect }> = [];
  const fetchImpl: HorizonGetFetchLike = async (url, init) => {
    calls.push({ url, method: init?.method, redirect: init?.redirect });
    const entry = routes[url];
    if (!entry) {
      return { ok: false, status: 404, json: async () => ({ status: 404 }) };
    }
    const status = entry.status ?? 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => entry.body,
    };
  };
  return { calls, fetchImpl };
}

describe('Fase 4 — Pi Blockchain Monitor (read-only Horizon)', () => {
  it('converte importi Pi in stroops esatti via BigInt e rifiuta formati non validi', () => {
    expect(parsePiAmountToStroops('12.3456789')).toEqual({
      ok: true,
      stroops: 123456789n,
      stroopsString: '123456789',
      amountPi: 12.3456789,
    });
    expect(parsePiAmountToStroops('0.0000001')).toEqual({
      ok: true,
      stroops: 1n,
      stroopsString: '1',
      amountPi: 0.0000001,
    });
    expect(parsePiAmountToStroops('0').ok).toBe(false);
    expect(parsePiAmountToStroops('-5').ok).toBe(false);
    expect(parsePiAmountToStroops('1.12345678').ok).toBe(false);
    expect(parsePiAmountToStroops('1e5').ok).toBe(false);
    expect(parsePiAmountToStroops('abc').ok).toBe(false);
  });

  it('estrae solo memo MEMO_TEXT conformi a H2W-<20-hex>', () => {
    expect(extractValidOrderMemo('text', TEST_MEMO)).toBe(TEST_MEMO);
    expect(extractValidOrderMemo('text', TEST_MEMO.toLowerCase())).toBe(TEST_MEMO);
    expect(extractValidOrderMemo('id', TEST_MEMO)).toBeNull();
    expect(extractValidOrderMemo('hash', TEST_MEMO)).toBeNull();
    expect(extractValidOrderMemo('text', 'H2W-SHORT')).toBeNull();
    expect(extractValidOrderMemo('text', 'ALTRO-MEMO')).toBeNull();
  });

  it('classifica correttamente CONFIRMED, UNCONFIRMED, UNDERPAID, OVERPAID, INVALID_DESTINATION, DUPLICATE e REJECTED', () => {
    const order = makeOrder();
    const baseTx = {
      id: TEST_TX_HASH_1,
      successful: true,
      ledger: 1000,
      createdAt: '2026-12-28T01:00:00Z',
      memoType: 'text',
      memo: TEST_MEMO,
    };
    const basePay = {
      id: 'op_1',
      transactionHash: TEST_TX_HASH_1,
      type: 'payment',
      assetType: 'native',
      to: TEST_EXT_PUB,
      amount: '12.3456789',
      transactionSuccessful: true,
    };

    expect(
      classifyIncomingPayment({
        tx: baseTx,
        payment: basePay,
        expectedDestination: TEST_EXT_PUB,
        latestLedger: 1002,
        minConfirmations: 1,
        matchedOrder: order,
        existingConfirmedTxHashForOrder: null,
      })
    ).toMatchObject({
      verificationStatus: 'CONFIRMED',
      orderId: TEST_ORDER_ID,
      deltaStroops: '0',
      confirmations: 3,
    });

    expect(
      classifyIncomingPayment({
        tx: baseTx,
        payment: basePay,
        expectedDestination: TEST_EXT_PUB,
        latestLedger: 1001,
        minConfirmations: 5,
        matchedOrder: order,
        existingConfirmedTxHashForOrder: null,
      }).verificationStatus
    ).toBe('UNCONFIRMED');

    expect(
      classifyIncomingPayment({
        tx: baseTx,
        payment: { ...basePay, amount: '12.3456788' },
        expectedDestination: TEST_EXT_PUB,
        latestLedger: 1002,
        minConfirmations: 1,
        matchedOrder: order,
        existingConfirmedTxHashForOrder: null,
      })
    ).toMatchObject({ verificationStatus: 'UNDERPAID', deltaStroops: '-1' });

    expect(
      classifyIncomingPayment({
        tx: baseTx,
        payment: { ...basePay, amount: '12.3456799' },
        expectedDestination: TEST_EXT_PUB,
        latestLedger: 1002,
        minConfirmations: 1,
        matchedOrder: order,
        existingConfirmedTxHashForOrder: null,
      })
    ).toMatchObject({ verificationStatus: 'OVERPAID', deltaStroops: '10' });

    expect(
      classifyIncomingPayment({
        tx: baseTx,
        payment: { ...basePay, to: TEST_OTHER_PUB },
        expectedDestination: TEST_EXT_PUB,
        latestLedger: 1002,
        minConfirmations: 1,
        matchedOrder: order,
        existingConfirmedTxHashForOrder: null,
      }).verificationStatus
    ).toBe('INVALID_DESTINATION');

    expect(
      classifyIncomingPayment({
        tx: { ...baseTx, id: TEST_TX_HASH_2 },
        payment: { ...basePay, transactionHash: TEST_TX_HASH_2 },
        expectedDestination: TEST_EXT_PUB,
        latestLedger: 1002,
        minConfirmations: 1,
        matchedOrder: order,
        existingConfirmedTxHashForOrder: TEST_TX_HASH_1,
      }).verificationStatus
    ).toBe('DUPLICATE');

    expect(
      classifyIncomingPayment({
        tx: { ...baseTx, successful: false },
        payment: basePay,
        expectedDestination: TEST_EXT_PUB,
        latestLedger: 1002,
        minConfirmations: 1,
        matchedOrder: order,
        existingConfirmedTxHashForOrder: null,
      }).verificationStatus
    ).toBe('REJECTED');

    expect(
      classifyIncomingPayment({
        tx: baseTx,
        payment: { ...basePay, assetType: 'credit_alphanum4' },
        expectedDestination: TEST_EXT_PUB,
        latestLedger: 1002,
        minConfirmations: 1,
        matchedOrder: order,
        existingConfirmedTxHashForOrder: null,
      }).verificationStatus
    ).toBe('REJECTED');

    expect(
      classifyIncomingPayment({
        tx: { ...baseTx, memo: '' },
        payment: basePay,
        expectedDestination: TEST_EXT_PUB,
        latestLedger: 1002,
        minConfirmations: 1,
        matchedOrder: null,
        existingConfirmedTxHashForOrder: null,
      })
    ).toMatchObject({ verificationStatus: 'REJECTED', orderId: 'UNMATCHED' });
  });

  it('usa Testnet di default, Mainnet solo se esplicito, e fallisce closed senza Firestore Service Account', async () => {
    expect(resolveMinConfirmations({})).toBe(1);
    expect(resolveMinConfirmations({ PI_EXT_MIN_CONFIRMATIONS: '3' })).toBe(3);
    expect(resolveMinConfirmations({ PI_EXT_MIN_CONFIRMATIONS: '-1' })).toBe(1);

    const testnetStatus = getBlockchainMonitorStatus({ PI_EXT_WALLET_PUBLIC_KEY: TEST_EXT_PUB });
    expect(testnetStatus.network).toBe('testnet');
    expect(testnetStatus.horizonUrl).toBe('https://api.testnet.minepi.com');
    expect(testnetStatus.schedulerEnabled).toBe(false);
    expect(testnetStatus.horizonMethod).toBe('GET_ONLY');
    expect(testnetStatus.ready).toBe(false);
    expect(testnetStatus.orderStateTransitionsEnabled).toBe(false);

    const mainnetStatus = getBlockchainMonitorStatus({
      PI_EXT_WALLET_PUBLIC_KEY: TEST_EXT_PUB,
      PI_EXT_WALLET_NETWORK: 'mainnet',
    });
    expect(mainnetStatus.network).toBe('mainnet');
    expect(mainnetStatus.horizonUrl).toBe('https://api.mainnet.minepi.com');

    const failClosedRes = await verifyTransactionOnHorizon({
      txHash: TEST_TX_HASH_1,
      env: { PI_EXT_WALLET_PUBLIC_KEY: TEST_EXT_PUB },
      persist: true,
    });
    expect(failClosedRes.ok).toBe(false);
    if (failClosedRes.ok === false && 'code' in failClosedRes) {
      expect(failClosedRes.status).toBe(503);
      expect(failClosedRes.code).toBe('FIRESTORE_UNAVAILABLE');
    }
  });

  it('verifica una tx su Horizon usando solo GET con redirect:error e garantisce idempotenza sul doppio passaggio', async () => {
    const order = makeOrder();
    const { txStore, eventStore, adapters } = makeInMemoryAdapters([order]);
    const base = 'https://api.testnet.minepi.com';
    const { calls, fetchImpl } = makeHorizonMock({
      [base]: { body: { history_latest_ledger: 2005 } },
      [`${base}/transactions/${TEST_TX_HASH_1}`]: {
        body: {
          id: TEST_TX_HASH_1,
          successful: true,
          ledger: 2000,
          created_at: '2026-12-28T02:00:00Z',
          memo_type: 'text',
          memo: TEST_MEMO,
        },
      },
      [`${base}/transactions/${TEST_TX_HASH_1}/operations?limit=20`]: {
        body: {
          _embedded: {
            records: [
              {
                id: '101',
                transaction_hash: TEST_TX_HASH_1,
                type: 'payment',
                asset_type: 'native',
                to: TEST_EXT_PUB,
                amount: '12.3456789',
                transaction_successful: true,
              },
            ],
          },
        },
      },
    });

    const first = await verifyTransactionOnHorizon({
      txHash: TEST_TX_HASH_1,
      env: { PI_EXT_WALLET_PUBLIC_KEY: TEST_EXT_PUB },
      fetchImpl,
      adapters,
      persist: true,
      nowIso: '2026-12-28T02:01:00.000Z',
    });

    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.outcome.record.verificationStatus).toBe('CONFIRMED');
      expect(first.outcome.record.confirmations).toBe(6);
      expect(first.outcome.persisted).toBe(true);
      expect(first.outcome.idempotentDuplicate).toBe(false);
      expect(first.outcome.eventPersisted).toBe(true);
    }
    expect(txStore.size).toBe(1);
    expect(eventStore.size).toBe(1);
    for (const c of calls) {
      expect(c.method).toBe('GET');
      expect(c.redirect).toBe('error');
    }

    // Seconda verifica dello stesso txHash: idempotente, nessuna nuova scrittura né evento
    const second = await verifyTransactionOnHorizon({
      txHash: TEST_TX_HASH_1,
      env: { PI_EXT_WALLET_PUBLIC_KEY: TEST_EXT_PUB },
      fetchImpl,
      adapters,
      persist: true,
    });
    expect(second.ok).toBe(true);
    if (second.ok) {
      expect(second.outcome.persisted).toBe(false);
      expect(second.outcome.idempotentDuplicate).toBe(true);
      expect(second.outcome.eventPersisted).toBe(false);
    }
    expect(txStore.size).toBe(1);
    expect(eventStore.size).toBe(1);
  });

  it('scansiona in modo incrementale i pagamenti con cursor e rileva DUPLICATE sullo stesso ordine', async () => {
    const order = makeOrder();
    const { adapters } = makeInMemoryAdapters([order]);
    const base = 'https://api.testnet.minepi.com';
    const { fetchImpl, calls } = makeHorizonMock({
      [base]: { body: { history_latest_ledger: 3010 } },
      [`${base}/accounts/${TEST_EXT_PUB}/payments?order=asc&limit=10&cursor=100`]: {
        body: {
          _embedded: {
            records: [
              {
                id: 'op_1',
                paging_token: '101',
                transaction_hash: TEST_TX_HASH_1,
                type: 'payment',
                asset_type: 'native',
                to: TEST_EXT_PUB,
                amount: '12.3456789',
                transaction_successful: true,
              },
              {
                id: 'op_2',
                paging_token: '102',
                transaction_hash: TEST_TX_HASH_2,
                type: 'payment',
                asset_type: 'native',
                to: TEST_EXT_PUB,
                amount: '12.3456789',
                transaction_successful: true,
              },
              {
                id: 'op_3',
                paging_token: '103',
                transaction_hash: TEST_TX_HASH_3,
                type: 'payment',
                asset_type: 'native',
                to: TEST_EXT_PUB,
                amount: '5.0000000',
                transaction_successful: true,
              },
            ],
          },
        },
      },
      [`${base}/transactions/${TEST_TX_HASH_1}`]: {
        body: { id: TEST_TX_HASH_1, successful: true, ledger: 3005, memo_type: 'text', memo: TEST_MEMO },
      },
      [`${base}/transactions/${TEST_TX_HASH_2}`]: {
        body: { id: TEST_TX_HASH_2, successful: true, ledger: 3006, memo_type: 'text', memo: TEST_MEMO },
      },
      [`${base}/transactions/${TEST_TX_HASH_3}`]: {
        body: { id: TEST_TX_HASH_3, successful: true, ledger: 3007, memo_type: 'none', memo: '' },
      },
    });

    const scan = await scanExternalWalletPaymentsOnHorizon({
      cursor: '100',
      limit: 10,
      env: { PI_EXT_WALLET_PUBLIC_KEY: TEST_EXT_PUB },
      fetchImpl,
      adapters,
      persist: true,
    });

    expect(scan.ok).toBe(true);
    if (scan.ok) {
      expect(scan.scannedCount).toBe(3);
      expect(scan.nextCursor).toBe('103');
      expect(scan.confirmedCount).toBe(1);
      expect(scan.duplicateCount).toBe(1);
      expect(scan.rejectedCount).toBe(1);
      expect(scan.persistedCount).toBe(3);
    }
    expect(calls.every((c) => c.method === 'GET')).toBe(true);

    const badCursor = await scanExternalWalletPaymentsOnHorizon({
      cursor: '../etc/passwd',
      env: { PI_EXT_WALLET_PUBLIC_KEY: TEST_EXT_PUB },
      fetchImpl,
      adapters,
      persist: true,
    });
    expect(badCursor.ok).toBe(false);
    if (badCursor.ok === false && 'code' in badCursor) {
      expect(badCursor.status).toBe(400);
      expect(badCursor.code).toBe('INVALID_CURSOR');
    }
  });

  it('protegge le rotte admin (401/403), rifiuta claim manuali (400), fail-closed (503) e lascia /api/external/orders a 501', async () => {
    const app = express();
    app.use(express.json());
    const verifyRequestUser = vi.fn(async (req: any) => {
      if (req.headers.authorization === 'Bearer admin') {
        return { uid: 'admin_1', email: 'admin@example.com' };
      }
      if (req.headers.authorization === 'Bearer user') {
        return { uid: 'user_1', email: 'user@example.com' };
      }
      return null;
    });

    registerMarketplaceRoutes(app, {
      getEnv: () => ({
        PI_EXT_WALLET_PUBLIC_KEY: TEST_EXT_PUB,
        MARKETPLACE_ADMIN_UIDS: 'admin_1',
      }),
      verifyRequestUser,
    });

    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const unauth = await fetch(`${baseUrl}/api/admin/external/monitor/status`);
      expect(unauth.status).toBe(401);

      const nonAdmin = await fetch(`${baseUrl}/api/admin/external/monitor/scan`, {
        method: 'POST',
        headers: { Authorization: 'Bearer user', 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      expect(nonAdmin.status).toBe(403);

      const statusRes = await fetch(`${baseUrl}/api/admin/external/monitor/status`, {
        headers: { Authorization: 'Bearer admin' },
      });
      expect(statusRes.status).toBe(200);
      expect(await statusRes.json()).toMatchObject({
        success: true,
        horizonMethod: 'GET_ONLY',
        schedulerEnabled: false,
        network: 'testnet',
      });

      const forgedRes = await fetch(`${baseUrl}/api/admin/external/monitor/verify-tx`, {
        method: 'POST',
        headers: { Authorization: 'Bearer admin', 'Content-Type': 'application/json' },
        body: JSON.stringify({ txHash: TEST_TX_HASH_1, manualTxId: TEST_TX_HASH_1, verified: true }),
      });
      expect(forgedRes.status).toBe(400);

      const noDbScan = await fetch(`${baseUrl}/api/admin/external/monitor/scan`, {
        method: 'POST',
        headers: { Authorization: 'Bearer admin', 'Content-Type': 'application/json' },
        body: JSON.stringify({ limit: 5 }),
      });
      expect(noDbScan.status).toBe(503);

      const noDbVerify = await fetch(`${baseUrl}/api/admin/external/monitor/verify-tx`, {
        method: 'POST',
        headers: { Authorization: 'Bearer admin', 'Content-Type': 'application/json' },
        body: JSON.stringify({ txHash: TEST_TX_HASH_1 }),
      });
      expect(noDbVerify.status).toBe(503);

      // Fase 5 attiva: senza Firestore Service Account la creazione ordini fallisce closed (503)
      const orderRes = await fetch(`${baseUrl}/api/external/orders`, {
        method: 'POST',
        headers: { Authorization: 'Bearer user', 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: 'prod_1', idempotencyKey: 'idem_12345678' }),
      });
      expect(orderRes.status).toBe(503);
    } finally {
      server.close();
    }
  });

  it('audit statico: nessun POST verso Horizon, nessuna chiave/seed, nessuno scheduler automatico, nessun A2U', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'server/marketplace/piBlockchainMonitor.ts'),
      'utf8'
    );
    expect(src).not.toMatch(/method:\s*['"](POST|PUT|PATCH|DELETE)['"]/i);
    expect(src).not.toMatch(/Keypair\.random|PI_EXT_WALLET_SEED|PI_EXT_WALLET_PRIVATE_KEY|PI_WALLET_SEED/);
    expect(src).not.toMatch(/\bsetInterval\s*\(/);
    expect(src).not.toMatch(/submitA2u|\/payments\/a2u|createPayment/);
    expect(src).not.toMatch(/fromState:|toState:/);
  });
});
