import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getA2uRecord,
  resetA2uStoreForTests,
  saveA2uRecord,
  type A2uStoreEnv,
  type A2uWithdrawalRecord,
} from '../server/a2uStore';
import {
  persistA2uOutcome,
  reconcileA2uWithdrawal,
  reconcilePendingA2uForUid,
  resolveA2uStatusFromPayout,
  shouldRefundPoints,
} from '../server/a2uReconciliation';

const EXPECTED_DB_ID = 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa';

function makeRecord(overrides: Partial<A2uWithdrawalRecord> = {}): A2uWithdrawalRecord {
  const now = Date.now();
  return {
    paymentId: 'pi_pay_123456',
    uid: 'uid_pioneer_alpha',
    txid: 'tx_onchain_abcdef',
    requestedPi: 2,
    netPiSent: 1.99,
    feeDeducted: 0.01,
    destinationAddress: 'GABC1234567890DESTINATION',
    status: 'reconciliation_required',
    idempotencyKey: 'idem_001',
    createdAt: now,
    updatedAt: now,
    attempts: 1,
    lastError: 'timeout on /complete',
    stage: 'pi_payment_complete_failed',
    ...overrides,
  };
}

function makeMemoryLocalHooks() {
  const locks = new Map<string, string>();
  return {
    hasKey: (compositeKey: string) => locks.has(compositeKey),
    setKey: (compositeKey: string, value: string) => {
      locks.set(compositeKey, value);
    },
    deleteKey: (compositeKey: string) => {
      locks.delete(compositeKey);
    },
  };
}

describe('Intervento 1 — Ripristino Riconciliazione A2U', () => {
  let tmpDir: string;
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    resetA2uStoreForTests();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'h2w-a2u-test-'));
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
    resetA2uStoreForTests();
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('usa il database Firestore nominato del progetto e non contiene D1 né httpClient', () => {
    const storeSource = fs.readFileSync(path.resolve('server/a2uStore.ts'), 'utf8');
    const reconSource = fs.readFileSync(path.resolve('server/a2uReconciliation.ts'), 'utf8');

    expect(storeSource).toContain(EXPECTED_DB_ID);
    expect(storeSource).not.toMatch(/from\s+['"][^'"]*httpClient/i);
    expect(storeSource).not.toMatch(/env\.DB|D1Database|prepare\(/);
    expect(reconSource).not.toMatch(/from\s+['"][^'"]*httpClient/i);
    expect(reconSource).not.toMatch(/env\.DB|D1Database|prepare\(/);
  });

  it('salva e recupera il record A2U su file JSON locale atomico senza perdere campi', async () => {
    const filePath = path.join(tmpDir, 'a2u-store.json');
    const env: A2uStoreEnv = { filePath };
    const rec = makeRecord({ paymentId: 'pi_pay_atomic_1' });

    await saveA2uRecord(rec, env);
    expect(fs.existsSync(filePath)).toBe(true);

    // Simula riavvio processo svuotando la cache in memoria.
    resetA2uStoreForTests();
    const reloaded = await getA2uRecord('pi_pay_atomic_1', env);
    expect(reloaded).toEqual(expect.objectContaining({
      paymentId: 'pi_pay_atomic_1',
      uid: rec.uid,
      txid: rec.txid,
      status: 'reconciliation_required',
      attempts: 1,
    }));
  });

  it('resolveA2uStatusFromPayout e shouldRefundPoints impediscono rimborsi se esiste txHash', () => {
    // Completato con txHash
    const completed = { status: 200, createdRemotePayment: true, body: { completed: true, txHash: 'tx_1' } };
    expect(resolveA2uStatusFromPayout(completed)).toBe('completed');
    expect(shouldRefundPoints(completed)).toBe(false);

    // txHash presente ma /complete fallito -> reconciliation_required e NESSUN rimborso
    const txNoComplete = { status: 502, createdRemotePayment: true, body: { completed: false, txHash: 'tx_2' } };
    expect(resolveA2uStatusFromPayout(txNoComplete)).toBe('reconciliation_required');
    expect(shouldRefundPoints(txNoComplete)).toBe(false);

    // Pagamento remoto creato senza txHash -> reconciliation_required; shouldRefundPoints verifica solo assenza txHash,
    // mentre server.ts blocca comunque il rimborso finché createdRemotePayment è true.
    const remoteNoTx = { status: 502, createdRemotePayment: true, body: { completed: false } };
    expect(resolveA2uStatusFromPayout(remoteNoTx)).toBe('reconciliation_required');
    expect(shouldRefundPoints(remoteNoTx)).toBe(true);
    expect(shouldRefundPoints(remoteNoTx) && !remoteNoTx.createdRemotePayment && remoteNoTx.status >= 400).toBe(false);

    // Verifica sorgente server.ts: entrambe le guardie presenti sul rimborso in /api/pi/withdraw
    const serverSource = fs.readFileSync(path.resolve('server.ts'), 'utf8');
    expect(serverSource).toMatch(/shouldRefundPoints\(payoutResult\)\s*&&\s*!payoutResult\.createdRemotePayment/);

    // Errore reale prima di qualsiasi txHash e senza pagamento remoto -> failed e rimborso consentito
    const cleanFailure = { status: 400, createdRemotePayment: false, body: { completed: false, error: 'bad addr' } };
    expect(resolveA2uStatusFromPayout(cleanFailure)).toBe('failed');
    expect(shouldRefundPoints(cleanFailure)).toBe(true);
  });

  it('persistA2uOutcome conserva il txid esistente e incrementa attempts', async () => {
    const env: A2uStoreEnv = { disableLocalFile: true };
    const first = await persistA2uOutcome(
      {
        paymentId: 'pi_pay_persist',
        uid: 'uid_a',
        requestedPi: 5,
        netPiSent: 4.99,
        feeDeducted: 0.01,
        destinationAddress: 'GDEST',
        idempotencyKey: 'idem_p1',
      },
      {
        status: 502,
        createdRemotePayment: true,
        body: { completed: false, txHash: 'tx_persist_01', error: 'complete failed', stage: 'pi_payment_complete_failed' },
      },
      env
    );
    expect(first.status).toBe('reconciliation_required');
    expect(first.txid).toBe('tx_persist_01');
    expect(first.attempts).toBe(1);

    const second = await persistA2uOutcome(
      {
        paymentId: 'pi_pay_persist',
        uid: 'uid_a',
        requestedPi: 5,
        netPiSent: 4.99,
        feeDeducted: 0.01,
        destinationAddress: 'GDEST',
        idempotencyKey: 'idem_p1',
      },
      {
        status: 200,
        createdRemotePayment: true,
        body: { completed: true },
      },
      env
    );
    expect(second.txid).toBe('tx_persist_01');
    expect(second.attempts).toBe(2);
    expect(second.status).toBe('reconciliation_required');
  });

  it('recupera reconciliation_required -> completed ritentando SOLO /complete (mai POST /v2/payments)', async () => {
    const env: A2uStoreEnv = { disableLocalFile: true };
    const hooks = makeMemoryLocalHooks();
    await saveA2uRecord(makeRecord({ paymentId: 'pi_pay_recover', txid: 'tx_recover_99', attempts: 1 }), env);

    const fetchCalls: Array<{ url: string; method: string; body?: string }> = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      fetchCalls.push({ url, method: String(init?.method || 'GET'), body: String(init?.body || '') });
      return new Response(JSON.stringify({ identifier: 'pi_pay_recover', status: { developer_completed: true } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof globalThis.fetch;

    const result = await reconcileA2uWithdrawal({
      apiKey: 'test_pi_key',
      paymentId: 'pi_pay_recover',
      uid: 'uid_pioneer_alpha',
      env,
      localHooks: hooks,
    });

    expect(result.status).toBe(200);
    expect(result.body).toEqual(expect.objectContaining({
      success: true,
      status: 'completed',
      paymentId: 'pi_pay_recover',
      txid: 'tx_recover_99',
      attempts: 2,
    }));
    expect(fetchCalls).toHaveLength(1);
    expect(fetchCalls[0].method).toBe('POST');
    expect(fetchCalls[0].url).toBe('https://api.minepi.com/v2/payments/pi_pay_recover/complete');
    expect(fetchCalls[0].url).not.toMatch(/\/v2\/payments$/);

    // Retry sequenziale idempotente: ZERO chiamate extra a Pi API.
    const second = await reconcileA2uWithdrawal({
      apiKey: 'test_pi_key',
      paymentId: 'pi_pay_recover',
      uid: 'uid_pioneer_alpha',
      env,
      localHooks: hooks,
    });
    expect(second.status).toBe(200);
    expect(second.body).toEqual(expect.objectContaining({
      success: true,
      status: 'completed',
      idempotent: true,
      txid: 'tx_recover_99',
    }));
    expect(fetchCalls).toHaveLength(1);
  });

  it('mantiene reconciliation_required e incrementa attempts quando /complete fallisce', async () => {
    const env: A2uStoreEnv = { disableLocalFile: true };
    const hooks = makeMemoryLocalHooks();
    await saveA2uRecord(makeRecord({ paymentId: 'pi_pay_fail_complete', attempts: 1 }), env);

    globalThis.fetch = vi.fn(async () => {
      return new Response(JSON.stringify({ error: 'Pi upstream unavailable' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof globalThis.fetch;

    const result = await reconcileA2uWithdrawal({
      apiKey: 'test_pi_key',
      paymentId: 'pi_pay_fail_complete',
      uid: 'uid_pioneer_alpha',
      env,
      localHooks: hooks,
    });

    expect(result.status).toBe(503);
    expect(result.body.success).toBe(false);
    expect(result.body.status).toBe('reconciliation_required');
    expect(result.body.attempts).toBe(2);

    const saved = await getA2uRecord('pi_pay_fail_complete', env);
    expect(saved?.status).toBe('reconciliation_required');
    expect(saved?.attempts).toBe(2);
    expect(saved?.txid).toBe('tx_onchain_abcdef');
  });

  it('blocca riconciliazioni concorrenti sullo stesso paymentId con una sola chiamata /complete', async () => {
    const env: A2uStoreEnv = { disableLocalFile: true };
    const hooks = makeMemoryLocalHooks();
    await saveA2uRecord(makeRecord({ paymentId: 'pi_pay_concurrent', attempts: 1 }), env);

    let completeCalls = 0;
    let releaseFetch!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseFetch = resolve;
    });

    globalThis.fetch = vi.fn(async () => {
      completeCalls += 1;
      await gate;
      return new Response(JSON.stringify({ identifier: 'pi_pay_concurrent', status: { developer_completed: true } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof globalThis.fetch;

    const p1 = reconcileA2uWithdrawal({
      apiKey: 'test_pi_key',
      paymentId: 'pi_pay_concurrent',
      uid: 'uid_pioneer_alpha',
      env,
      localHooks: hooks,
    });
    const p2 = reconcileA2uWithdrawal({
      apiKey: 'test_pi_key',
      paymentId: 'pi_pay_concurrent',
      uid: 'uid_pioneer_alpha',
      env,
      localHooks: hooks,
    });

    // Rilascia la prima chiamata dopo un microtask per far scattare davvero la concorrenza.
    await Promise.resolve();
    releaseFetch();

    const [r1, r2] = await Promise.all([p1, p2]);
    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const blocked = r1.status === 409 ? r1 : r2;
    expect(blocked.body.code).toBe('A2U_RECONCILE_IN_PROGRESS');
    expect(completeCalls).toBe(1);
  });

  it('protegge da UID errato (403), txid assente (409) e record inesistente (404) senza chiamare Pi API', async () => {
    const env: A2uStoreEnv = { disableLocalFile: true };
    const hooks = makeMemoryLocalHooks();
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as typeof globalThis.fetch;

    // 404
    const missing = await reconcileA2uWithdrawal({
      apiKey: 'test_pi_key',
      paymentId: 'pi_pay_unknown',
      uid: 'uid_pioneer_alpha',
      env,
      localHooks: hooks,
    });
    expect(missing.status).toBe(404);
    expect(missing.body.code).toBe('A2U_RECORD_NOT_FOUND');

    // 403 UID mismatch
    await saveA2uRecord(makeRecord({ paymentId: 'pi_pay_uid_guard', uid: 'uid_owner' }), env);
    const mismatch = await reconcileA2uWithdrawal({
      apiKey: 'test_pi_key',
      paymentId: 'pi_pay_uid_guard',
      uid: 'uid_attacker',
      env,
      localHooks: hooks,
    });
    expect(mismatch.status).toBe(403);
    expect(mismatch.body.code).toBe('A2U_UID_MISMATCH');

    // 409 txid assente
    await saveA2uRecord(makeRecord({ paymentId: 'pi_pay_no_tx', txid: null, uid: 'uid_owner' }), env);
    const noTx = await reconcileA2uWithdrawal({
      apiKey: 'test_pi_key',
      paymentId: 'pi_pay_no_tx',
      uid: 'uid_owner',
      env,
      localHooks: hooks,
    });
    expect(noTx.status).toBe(409);
    expect(noTx.body.code).toBe('A2U_NO_ONCHAIN_TX');

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('reconcilePendingA2uForUid riconcilia solo i prelievi del medesimo uid con txid presente', async () => {
    const env: A2uStoreEnv = { disableLocalFile: true };
    const hooks = makeMemoryLocalHooks();
    await saveA2uRecord(makeRecord({ paymentId: 'pi_ok', uid: 'uid_me', txid: 'tx_ok' }), env);
    await saveA2uRecord(makeRecord({ paymentId: 'pi_other_uid', uid: 'uid_other', txid: 'tx_other' }), env);
    await saveA2uRecord(makeRecord({ paymentId: 'pi_no_tx', uid: 'uid_me', txid: null }), env);

    const completedUrls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/incomplete_server_payments')) {
        return new Response(
          JSON.stringify({
            incomplete_server_payments: [
              { identifier: 'pi_ok' },
              { identifier: 'pi_other_uid' },
              { identifier: 'pi_no_tx' },
              { identifier: 'pi_missing' },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      completedUrls.push(url);
      return new Response(JSON.stringify({ status: { developer_completed: true } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof globalThis.fetch;

    const summary = await reconcilePendingA2uForUid({
      apiKey: 'test_pi_key',
      uid: 'uid_me',
      env,
      localHooks: hooks,
    });

    expect(summary.reconciled).toEqual(['pi_ok']);
    expect(summary.stillPending).toEqual(['pi_other_uid', 'pi_no_tx', 'pi_missing']);
    expect(completedUrls).toEqual(['https://api.minepi.com/v2/payments/pi_ok/complete']);
  });
});
