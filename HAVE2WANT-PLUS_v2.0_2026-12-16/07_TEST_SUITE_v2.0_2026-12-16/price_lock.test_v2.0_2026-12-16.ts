import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  amountsMatch,
  computePiAmount,
  isExpired,
  signPriceLock,
  verifyPriceLockSignature,
  type PriceLockRecord,
} from '../server/pricing/core';
import {
  InMemoryPriceLockStore,
  PriceLockError,
  consumePriceLock,
  createPriceLock,
  getPriceLock,
} from '../server/pricing/priceLock';
import { D1PriceLockStore } from '../server/pricing/priceLockD1';
import { FilePriceLockStore } from '../server/pricing/priceLockNode';
import type { D1DatabaseLike } from '../server/idempotencyStore';

const TEST_SECRET = 'test-hmac-secret-at-least-16-chars';

const fixedPiPrice = async () => ({
  usd: 0.5,
  eur: 0.46,
  fetchedAt: '2026-12-19T10:00:00.000Z',
  source: 'coingecko:pi-network',
  isStale: false,
});

const fixedFx = async (currency: string) => ({
  ok: true as const,
  currency,
  rate: currency === 'EUR' ? 0.93 : 1,
  rateDate: '2026-12-19',
  source: 'frankfurter-v2',
  isStale: false,
});

describe('PRICE_LOCKED core math & HMAC signature', () => {
  it('computes Pi amount rounded up to cent with exact formula', () => {
    // (10 * 1.0 * 0.5 * 1.0) / 0.5 = 10.00
    expect(computePiAmount({ B: 10, I: 1.0, coefficient: 0.5, durationFactor: 1.0, piPriceUsd: 0.5 })).toBe(10);
    // (10 * 1.1 * 0.5 * 3.6) / 0.61 = 32.459016... -> 32.46
    expect(computePiAmount({ B: 10, I: 1.1, coefficient: 0.5, durationFactor: 3.6, piPriceUsd: 0.61 })).toBe(32.46);
    // (10 * 0.6 * 0.5 * 0.2) / 0.5 = 1.2
    expect(computePiAmount({ B: 10, I: 0.6, coefficient: 0.5, durationFactor: 0.2, piPriceUsd: 0.5 })).toBe(1.2);
  });

  it('rejects non-positive or non-finite inputs in computePiAmount', () => {
    expect(() =>
      computePiAmount({ B: 10, I: 1, coefficient: 0.5, durationFactor: 1, piPriceUsd: 0 })
    ).toThrow();
    expect(() =>
      computePiAmount({ B: 10, I: -1, coefficient: 0.5, durationFactor: 1, piPriceUsd: 0.5 })
    ).toThrow();
  });

  it('verifies valid HMAC signature and detects tampering', async () => {
    const store = new InMemoryPriceLockStore();
    const record = await createPriceLock(
      { countryCode: 'IT', durationDays: 7 },
      { store, secret: TEST_SECRET, getPiPrice: fixedPiPrice, getFx: fixedFx }
    );
    expect(await verifyPriceLockSignature(record, TEST_SECRET)).toBe(true);
    expect(await verifyPriceLockSignature({ ...record, amountPi: record.amountPi + 0.01 }, TEST_SECRET)).toBe(false);
    expect(await verifyPriceLockSignature(record, 'wrong-secret-value-123456')).toBe(false);
  });

  it('checks amount equality to the cent and expiration', () => {
    expect(amountsMatch(10.0, 10.001)).toBe(true);
    expect(amountsMatch(10.0, 10.01)).toBe(false);
    expect(isExpired({ expiresAt: '2026-12-19T10:00:00.000Z' } as PriceLockRecord, Date.parse('2026-12-19T10:00:01.000Z'))).toBe(true);
    expect(isExpired({ expiresAt: '2026-12-19T10:05:00.000Z' } as PriceLockRecord, Date.parse('2026-12-19T10:00:00.000Z'))).toBe(false);
  });
});

describe('PRICE_LOCKED lifecycle & anti-replay', () => {
  it('fails closed when HMAC secret is missing or too short', async () => {
    const store = new InMemoryPriceLockStore();
    await expect(
      createPriceLock(
        { countryCode: 'IT', durationDays: 7 },
        { store, secret: 'short', getPiPrice: fixedPiPrice, getFx: fixedFx }
      )
    ).rejects.toMatchObject({ code: 'secret-not-configured', status: 503 });
  });

  it('rejects invalid country and unsupported duration', async () => {
    const store = new InMemoryPriceLockStore();
    await expect(
      createPriceLock(
        { countryCode: 'ZZ', durationDays: 7 },
        { store, secret: TEST_SECRET, getPiPrice: fixedPiPrice, getFx: fixedFx }
      )
    ).rejects.toMatchObject({ code: 'invalid-country', status: 400 });
    await expect(
      createPriceLock(
        { countryCode: 'IT', durationDays: 10 },
        { store, secret: TEST_SECRET, getPiPrice: fixedPiPrice, getFx: fixedFx }
      )
    ).rejects.toMatchObject({ code: 'invalid-duration', status: 400 });
  });

  it('consumes once and blocks double consumption, mismatch, expiry, and tampering', async () => {
    const baseNow = Date.parse('2026-12-19T10:00:00.000Z');
    const store = new InMemoryPriceLockStore();
    const lock = await createPriceLock(
      { countryCode: 'DE', durationDays: 7 },
      { store, secret: TEST_SECRET, now: () => baseNow, getPiPrice: fixedPiPrice, getFx: fixedFx }
    );
    expect(lock.amountPi).toBe(11); // 10 * 1.1 * 0.5 * 1.0 / 0.5

    // Wrong amount
    await expect(
      consumePriceLock(lock.id, 10.99, 'pay_wrong', { store, secret: TEST_SECRET, now: () => baseNow + 1000 })
    ).rejects.toMatchObject({ code: 'amount-mismatch', status: 409 });

    // Expired
    await expect(
      consumePriceLock(lock.id, 11, 'pay_late', { store, secret: TEST_SECRET, now: () => baseNow + 16 * 60 * 1000 })
    ).rejects.toMatchObject({ code: 'lock-expired', status: 409 });

    // Valid consume
    const consumed = await consumePriceLock(lock.id, 11, 'pay_ok', {
      store,
      secret: TEST_SECRET,
      now: () => baseNow + 2000,
    });
    expect(consumed.record.status).toBe('CONSUMED');
    expect(consumed.record.consumedBy).toBe('pay_ok');

    // Second consume blocked
    await expect(
      consumePriceLock(lock.id, 11, 'pay_replay', { store, secret: TEST_SECRET, now: () => baseNow + 3000 })
    ).rejects.toMatchObject({ code: 'lock-already-consumed', status: 409 });

    // Tampered record in store rejected
    const tampered = { ...lock, id: 'pl_0123456789abcdef0123456789abcdef', amountPi: 0.01 };
    tampered.signature = await signPriceLock(lock, TEST_SECRET);
    await store.save(tampered);
    await expect(
      consumePriceLock(tampered.id, 0.01, 'pay_tamper', { store, secret: TEST_SECRET, now: () => baseNow + 4000 })
    ).rejects.toMatchObject({ code: 'lock-signature-invalid', status: 409 });
  });

  it('returns 400 for malformed id and 404 for missing lock', async () => {
    const store = new InMemoryPriceLockStore();
    await expect(getPriceLock('bad', { store, secret: TEST_SECRET })).rejects.toBeInstanceOf(PriceLockError);
    await expect(
      getPriceLock('pl_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', { store, secret: TEST_SECRET })
    ).rejects.toMatchObject({ code: 'lock-not-found', status: 404 });
  });

  it('persists consumed state across FilePriceLockStore instances', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'h2w-price-lock-'));
    const filePath = path.join(tmpDir, 'locks.json');
    try {
      const store1 = new FilePriceLockStore(filePath);
      const lock = await createPriceLock(
        { countryCode: 'FR', durationDays: 14 },
        { store: store1, secret: TEST_SECRET, getPiPrice: fixedPiPrice, getFx: fixedFx }
      );
      await consumePriceLock(lock.id, lock.amountPi, 'pay_file_1', { store: store1, secret: TEST_SECRET });

      const store2 = new FilePriceLockStore(filePath);
      const reloaded = await store2.get(lock.id);
      expect(reloaded?.status).toBe('CONSUMED');
      const second = await store2.consume(lock.id, 'pay_file_2', new Date().toISOString());
      expect(second.ok).toBe(false);
      expect(second.reason).toBe('already-consumed');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('enforces atomic single-consume in D1PriceLockStore', async () => {
    const rows = new Map<string, { status: string; payload: string }>();
    const fakeD1: D1DatabaseLike = {
      prepare(query: string) {
        return {
          bind(...values: unknown[]) {
            return {
              async run() {
                if (query.startsWith('CREATE TABLE')) return { success: true, meta: { changes: 0 } };
                if (query.startsWith('INSERT INTO price_locks')) {
                  rows.set(String(values[0]), { status: String(values[1]), payload: String(values[2]) });
                  return { success: true, meta: { changes: 1 } };
                }
                if (query.startsWith('UPDATE price_locks')) {
                  const id = String(values[3]);
                  const existing = rows.get(id);
                  if (!existing || existing.status !== 'PRICE_LOCKED') {
                    return { success: true, meta: { changes: 0 } };
                  }
                  rows.set(id, { status: 'CONSUMED', payload: String(values[2]) });
                  return { success: true, meta: { changes: 1 } };
                }
                return { success: true, meta: { changes: 0 } };
              },
              async first<T>() {
                if (query.startsWith('SELECT payload FROM price_locks')) {
                  const row = rows.get(String(values[0]));
                  return (row ? { payload: row.payload } : null) as T | null;
                }
                return null;
              },
            };
          },
        };
      },
    };

    const store = new D1PriceLockStore(fakeD1);
    const lock = await createPriceLock(
      { countryCode: 'IT', durationDays: 7 },
      { store, secret: TEST_SECRET, getPiPrice: fixedPiPrice, getFx: fixedFx }
    );
    const [r1, r2] = await Promise.all([
      store.consume(lock.id, 'pay_1', '2026-12-19T10:00:01.000Z'),
      store.consume(lock.id, 'pay_2', '2026-12-19T10:00:01.000Z'),
    ]);
    expect([r1.ok, r2.ok].filter(Boolean)).toHaveLength(1);
  });
});
