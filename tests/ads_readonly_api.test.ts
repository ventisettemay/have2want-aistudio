import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerAdsReadOnlyRoutes } from '../server/adsReadOnlyRoutes';
import {
  resetForTests,
  saveCampaign,
  saveCreative,
  saveImpression,
  sumLedgerByAccount,
} from '../server/adStore';
import { debitCampaignBudget, reconcileAll } from '../server/adLedger';
import type { AdCampaign, AdCreative, AdImpression } from '../server/adTypes';

const TEST_API_KEY = 'h2w_platform_test_key_intervento2';

async function safeFetch(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (err) {
    throw err;
  }
}

function makeCampaign(overrides: Partial<AdCampaign> = {}): AdCampaign {
  const now = Date.now();
  return {
    id: 'cmp_ro_1',
    advertiserId: 'adv_1',
    title: 'Campagna Test RO',
    budgetTotal: 100,
    budgetRemaining: 90,
    costPerImpression: 0.5,
    rewardPercentToUser: 20,
    startDate: now - 60_000,
    endDate: now + 3_600_000,
    status: 'active',
    targeting: { countryCode: 'IT' },
    creativeIds: ['crt_ro_1'],
    stats: {
      impressions: 12,
      certifiedImpressions: 8,
      spend: 10,
      rewards: 2,
    },
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeCreative(overrides: Partial<AdCreative> = {}): AdCreative {
  const now = Date.now();
  return {
    id: 'crt_ro_1',
    campaignId: 'cmp_ro_1',
    type: 'banner',
    title: 'Banner Test',
    status: 'approved',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeImpression(overrides: Partial<AdImpression> = {}): AdImpression {
  const now = Date.now();
  return {
    id: 'imp_ro_1',
    campaignId: 'cmp_ro_1',
    creativeId: 'crt_ro_1',
    userId: 'usr_1',
    sessionToken: 'tok_1',
    nonce: 'nonce_1',
    idempotencyKey: 'idem_imp_1',
    status: 'certified',
    amount: 0.5,
    rewardPoints: 10,
    verified: true,
    createdAt: now,
    ...overrides,
  } as AdImpression;
}

function snapshotLedger() {
  return {
    reconcile: reconcileAll(),
    campaignBudget: sumLedgerByAccount('campaign_budget'),
    platformCommission: sumLedgerByAccount('platform_commission'),
    userPromoPoints: sumLedgerByAccount('user_promo_points'),
    refund: sumLedgerByAccount('refund'),
  };
}

describe('Intervento 2 — API Ads read-only (/api/ads/counter & /api/ads/stats)', () => {
  let server: http.Server;
  let baseUrl: string;
  let originalPiApiKey: string | undefined;
  let originalFetch: typeof globalThis.fetch;

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    registerAdsReadOnlyRoutes(app);
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Impossibile ottenere porta effimera per test HTTP');
    }
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      );
    }
  });

  beforeEach(() => {
    originalPiApiKey = process.env.PI_API_KEY;
    originalFetch = globalThis.fetch;
    process.env.PI_API_KEY = TEST_API_KEY;
    resetForTests();
    saveCampaign(makeCampaign());
    saveCampaign(
      makeCampaign({
        id: 'cmp_ro_2',
        advertiserId: 'adv_2',
        creativeIds: [],
        stats: { impressions: 5, certifiedImpressions: 3, spend: 4, rewards: 0.8 },
      })
    );
    saveCreative(makeCreative());
    saveImpression(makeImpression());
    saveImpression(
      makeImpression({
        id: 'imp_ro_2',
        campaignId: 'cmp_ro_2',
        creativeId: 'crt_ro_2',
        nonce: 'nonce_2',
        idempotencyKey: 'idem_imp_2',
      })
    );
    debitCampaignBudget({
      campaignId: 'cmp_ro_1',
      amount: 10,
      idempotencyKey: 'ledger_ro_seed_1',
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalPiApiKey === undefined) {
      delete process.env.PI_API_KEY;
    } else {
      process.env.PI_API_KEY = originalPiApiKey;
    }
    vi.restoreAllMocks();
    resetForTests();
  });

  it('GET /api/ads/counter restituisce HTTP 200 (global e per campagna), rifiuta key non valida e non altera il ledger', async () => {
    const before = snapshotLedger();

    const globalRes = await safeFetch(`${baseUrl}/api/ads/counter`);
    expect(globalRes.status).toBe(200);
    expect(globalRes.headers.get('cache-control')).toBe('no-store');
    expect(await globalRes.json()).toEqual({
      success: true,
      key: 'global',
      counters: { impressions: 17, clicks: 0, certified: 11 },
    });

    const campRes = await safeFetch(`${baseUrl}/api/ads/counter?key=cmp_ro_1`);
    expect(campRes.status).toBe(200);
    expect(await campRes.json()).toEqual({
      success: true,
      key: 'cmp_ro_1',
      counters: { impressions: 12, clicks: 0, certified: 8 },
    });

    const unknownRes = await safeFetch(`${baseUrl}/api/ads/counter?key=cmp_missing`);
    expect(unknownRes.status).toBe(200);
    expect(await unknownRes.json()).toEqual({
      success: true,
      key: 'cmp_missing',
      counters: { impressions: 0, clicks: 0, certified: 0 },
    });

    const badRes = await safeFetch(`${baseUrl}/api/ads/counter?key=__proto__`);
    expect(badRes.status).toBe(400);
    const badJson = await badRes.json();
    expect(badJson.code).toBe('ADS_INVALID_COUNTER_KEY');

    expect(snapshotLedger()).toEqual(before);
  });

  it('GET /api/ads/stats restituisce HTTP 401 senza credenziali o con API key errata', async () => {
    const before = snapshotLedger();

    const unauthRes = await safeFetch(`${baseUrl}/api/ads/stats`);
    expect(unauthRes.status).toBe(401);
    const unauthBody = await unauthRes.json();
    expect(unauthBody.success).toBe(false);
    expect(unauthBody.code).toBe('UNAUTHENTICATED');

    const badKeyRes = await safeFetch(`${baseUrl}/api/ads/stats`, {
      headers: { 'x-api-key': 'wrong_key' },
    });
    expect(badKeyRes.status).toBe(401);
    const badKeyBody = await badKeyRes.json();
    expect(badKeyBody.code).toBe('UNAUTHENTICATED');

    expect(snapshotLedger()).toEqual(before);
  });

  it('GET /api/ads/stats restituisce HTTP 403 per utente autenticato non platform (Pi Bearer)', async () => {
    const before = snapshotLedger();
    const realFetch = globalThis.fetch;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === 'https://api.minepi.com/v2/me') {
        return new Response(JSON.stringify({ uid: 'uid_regular_pioneer' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return realFetch(input, init);
    }) as typeof globalThis.fetch;

    const forbiddenRes = await realFetch(`${baseUrl}/api/ads/stats`, {
      headers: { Authorization: 'Bearer valid_pioneer_token' },
    });
    expect(forbiddenRes.status).toBe(403);
    const body = await forbiddenRes.json();
    expect(body.success).toBe(false);
    expect(body.code).toBe('FORBIDDEN');

    expect(snapshotLedger()).toEqual(before);
  });

  it('GET /api/ads/stats restituisce HTTP 200 con ruolo platform senza alcuna modifica al ledger', async () => {
    const before = snapshotLedger();

    const okRes = await safeFetch(`${baseUrl}/api/ads/stats`, {
      headers: { 'x-api-key': TEST_API_KEY },
    });
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('cache-control')).toBe('no-store');
    expect(await okRes.json()).toEqual({
      success: true,
      campaigns: 2,
      creatives: 1,
      impressions: 2,
      counters: { impressions: 17, clicks: 0, certified: 11 },
    });

    expect(snapshotLedger()).toEqual(before);
  });

  it('server.ts monta registerAdsReadOnlyRoutes e il modulo non importa funzioni di scrittura ledger/ordini', () => {
    const serverSrc = fs.readFileSync(path.resolve('server.ts'), 'utf8');
    const routeSrc = fs
      .readFileSync(path.resolve('server/adsReadOnlyRoutes.ts'), 'utf8')
      .replace(/\/\/.*$/gm, '');

    expect(serverSrc).toContain('registerAdsReadOnlyRoutes(app)');
    expect(routeSrc).not.toMatch(/saveCampaign|saveCreative|saveImpression|saveLedgerEntry|debitCampaignBudget|creditUserReward|refundCampaign|reverseReward|adOrders/);
  });
});
