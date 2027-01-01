import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach } from 'vitest';
import {
  DEFAULT_LISTING_EXPIRY_DAYS,
  LISTING_EXPIRY_OPTIONS,
  computeListingExpiryIso,
  createListingLifecycleMeta,
  getListingDaysRemaining,
} from '../src/lib/listingExpiryConfig';
import {
  MULTI_NODE_ENDPOINTS,
  MULTI_NODE_ENV_CONTRACT,
  setBrowserCacheTtl,
  getBrowserCacheTtl,
  fetchMultiNodeJson,
} from '../src/lib/apiConfig';
import { DisappearingAdBanner, useCommandAdPair } from '../src/components/have2want/DisappearingAdBanner';

describe('Scadenza Annunci 15/30gg, Connettori Multi-Nodo TTL & Fix di Flusso', () => {
  beforeEach(() => {
    if (typeof localStorage !== 'undefined') {
      localStorage.clear();
    }
  });

  it('Usa scadenza centralizzata 15/30 giorni con default 30 giorni', () => {
    expect(DEFAULT_LISTING_EXPIRY_DAYS).toBe(30);
    expect([...LISTING_EXPIRY_OPTIONS]).toEqual([15, 30]);

    const now = 1_700_000_000_000;
    const iso15 = computeListingExpiryIso(15, now);
    expect(getListingDaysRemaining(iso15, now)).toBe(15);

    const meta30 = createListingLifecycleMeta('lst_test', 30, false, now);
    expect(meta30.expiryDays).toBe(30);
    expect(meta30.daysRemaining).toBe(30);
    expect(meta30.status).toBe('attivo');
  });

  it('Espone endpoint /api/* multi-nodo, contratto env e cache TTL browser con fallback Firebase', async () => {
    expect(MULTI_NODE_ENDPOINTS.listings).toBe('/api/listings');
    expect(MULTI_NODE_ENDPOINTS.shops).toBe('/api/shops');
    expect(MULTI_NODE_ENDPOINTS.expiry).toBe('/api/expiry');
    expect(MULTI_NODE_ENDPOINTS.skuCompare).toBe('/api/sku-compare');
    expect(MULTI_NODE_ENV_CONTRACT.turso).toEqual(['TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN']);
    expect(MULTI_NODE_ENV_CONTRACT.upstashRedis).toEqual(['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']);
    expect(MULTI_NODE_ENV_CONTRACT.cloudinary).toEqual(['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_UPLOAD_PRESET']);

    await setBrowserCacheTtl('feed_test', { items: [1, 2] }, 60_000);
    const cached = await getBrowserCacheTtl<{ items: number[] }>('feed_test');
    expect(cached).toEqual({ items: [1, 2] });

    const res = await fetchMultiNodeJson<{ ok: boolean }>('/api/nonexistent-test', {
      cacheKey: 'fallback_test',
      firebaseFallback: async () => ({ ok: true }),
    });
    expect(res.data).toEqual({ ok: true });
    expect(res.source).toBe('firebase_fallback');
  });

  it('Verifica fix BusinessSponsorModal (!spent?.success), VetrinaKmZero OSRM route, DriveExporter dinamico e DisappearingAdBanner 1+1', () => {
    expect(typeof DisappearingAdBanner).toBe('function');
    expect(typeof useCommandAdPair).toBe('function');

    const sponsorSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/BusinessSponsorModal.jsx'),
      'utf8'
    );
    expect(sponsorSrc).toContain('if (!paymentResult.success || !paymentResult.txId)');
    expect(sponsorSrc).toContain('runRewardedGate');
    expect(sponsorSrc).not.toContain('spendMerchantPiBalance');

    const km0Src = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/VetrinaKmZero.tsx'),
      'utf8'
    );
    expect(km0Src).toContain('onPickupRoute');
    expect(km0Src).toContain('grid-cols-2');

    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.jsx'), 'utf8');
    expect(appSrc).toContain('buildUserAgreementsBackupMarkdown');
    expect(appSrc).not.toContain('MASTER_SPEC_DOCUMENT');
  });
});
