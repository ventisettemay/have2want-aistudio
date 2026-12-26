import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildPublicShopUrl,
  generateShopQrSvg,
  isValidPublicShopId,
  normalizeOrigin,
} from '../server/shopQr';
import {
  buildShopPwaManifest,
  buildShopServiceWorkerJs,
  fetchPublicShopFromFirestore,
  renderPublicShopHtml,
  renderPublicShopNotFoundHtml,
  sanitizePublicHttpUrl,
} from '../server/shopPublicPage';
import { handleWorkerRequest } from '../worker';

describe('Public Shop Storefront, QR SVG & Per-Merchant Mini-App PWA', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates shopId strictly and rejects traversal, spaces, slashes, and overly long IDs', () => {
    expect(isValidPublicShopId('biz_123_abc')).toBe(true);
    expect(isValidPublicShopId('shop-roma-01')).toBe(true);
    expect(isValidPublicShopId('../etc/passwd')).toBe(false);
    expect(isValidPublicShopId('bad/id')).toBe(false);
    expect(isValidPublicShopId('bad id')).toBe(false);
    expect(isValidPublicShopId('bad!id')).toBe(false);
    expect(isValidPublicShopId('')).toBe(false);
    expect(isValidPublicShopId('a'.repeat(129))).toBe(false);
  });

  it('normalizes origin and builds safe public shop URLs', () => {
    expect(normalizeOrigin('https://have2want.app///')).toBe('https://have2want.app');
    expect(normalizeOrigin('javascript:alert(1)')).toBe('https://have2want.app');
    expect(buildPublicShopUrl('https://have2want.app', 'biz_42')).toBe(
      'https://have2want.app/negozio/biz_42'
    );
  });

  it('returns null from fetchPublicShopFromFirestore when shop is 404, demo, or missing name', async () => {
    const fetch404 = vi.fn(async () => new Response('Not found', { status: 404 }));
    expect(
      await fetchPublicShopFromFirestore('nonexistent_123', {}, fetch404 as unknown as typeof fetch)
    ).toBeNull();

    const fetchDemo = vi.fn(async () =>
      new Response(
        JSON.stringify({
          fields: {
            id: { stringValue: 'demo_1' },
            name: { stringValue: 'Demo Shop' },
            isDemo: { booleanValue: true },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    expect(
      await fetchPublicShopFromFirestore('demo_1', {}, fetchDemo as unknown as typeof fetch)
    ).toBeNull();
  });

  it('decodes Firestore shop and linked km0_products accurately', async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/documents/shops/')) {
        return new Response(
          JSON.stringify({
            fields: {
              id: { stringValue: 'biz_999' },
              ownerUid: { stringValue: 'uid_owner_999' },
              name: { stringValue: 'Fruttivendolo Mobile Marco' },
              activityType: { stringValue: 'ambulante' },
              itineraryNote: { stringValue: 'Piazza Vittorio 08:00 - 13:00' },
              isAvailableToday: { booleanValue: true },
              city: { stringValue: 'Roma' },
              region: { stringValue: 'Lazio' },
              countryCode: { stringValue: 'IT' },
              description: { stringValue: 'Frutta fresca di stagione Km 0' },
              piAccepted: { booleanValue: true },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes(':runQuery')) {
        return new Response(
          JSON.stringify([
            {
              document: {
                name: 'projects/p/databases/(default)/documents/km0_products/prod_1',
                fields: {
                  name: { stringValue: 'Pomodori San Marzano 2Kg' },
                  description: { stringValue: 'Raccolto di stamattina' },
                  location: { stringValue: 'Banco Piazza Vittorio' },
                  pricePi: { doubleValue: 4.5 },
                  imageUrl: { stringValue: 'https://cdn.example.com/pomodori.jpg' },
                },
              },
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('Not found', { status: 404 });
    });

    const shop = await fetchPublicShopFromFirestore(
      'biz_999',
      { FIREBASE_PROJECT_ID: 'proj-test', FIREBASE_DATABASE_ID: 'db-test' },
      mockFetch as unknown as typeof fetch
    );
    expect(shop).not.toBeNull();
    expect(shop?.name).toBe('Fruttivendolo Mobile Marco');
    expect(shop?.activityType).toBe('ambulante');
    expect(shop?.itineraryNote).toBe('Piazza Vittorio 08:00 - 13:00');
    expect(shop?.products).toHaveLength(1);
    expect(shop?.products[0]?.name).toBe('Pomodori San Marzano 2Kg');
    expect(shop?.products[0]?.pricePi).toBe(4.5);
  });

  it('generates valid QR SVG and escapes XSS payloads in HTML and URLs', () => {
    const svg = generateShopQrSvg('https://have2want.app/negozio/biz_xss', 'Bottega <script>alert(1)</script>');
    expect(svg).toContain('<svg ');
    expect(svg).not.toContain('<script>');

    expect(sanitizePublicHttpUrl('javascript:alert(1)')).toBe('');
    expect(sanitizePublicHttpUrl('data:text/html,<script>1</script>')).toBe('');
    expect(sanitizePublicHttpUrl('https://negozio.it/olio')).toBe('https://negozio.it/olio');

    const html = renderPublicShopHtml(
      {
        id: 'biz_xss',
        ownerUid: 'u1',
        name: 'Bottega <script>alert(1)</script>',
        category: 'Alimentari',
        categoryLabel: 'Alimentari',
        activityType: 'negozio',
        activityLabel: 'Negozio Fisso',
        itineraryNote: '<img src=x onerror=alert(2)>',
        isAvailableToday: true,
        city: 'Napoli',
        region: 'Campania',
        countryCode: 'IT',
        description: 'Pane fresco <script>bad()</script>',
        promo: '',
        hours: '08-20',
        phone: '+39 081 000000',
        website: 'javascript:alert(9)',
        flyerUrl: '',
        lat: 40.85,
        lng: 14.26,
        piAccepted: true,
        updatedAt: '2026-12-24T12:00:00Z',
        products: [],
      },
      'https://have2want.app',
      svg
    );

    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('<img src=x onerror=alert(2)>');
    expect(html).not.toContain('javascript:alert(9)');
    expect(html).toContain('/negozio/biz_xss/manifest.webmanifest');

    const notFoundHtml = renderPublicShopNotFoundHtml('bad_<script>');
    expect(notFoundHtml).not.toContain('<script>');
  });

  it('builds a compliant per-merchant PWA manifest and service worker script', () => {
    const manifest = buildShopPwaManifest(
      {
        id: 'biz_pwa_1',
        ownerUid: 'u1',
        name: 'Pizzeria Artigianale Da Luigi Napoli',
        category: 'Ristorazione',
        categoryLabel: 'Ristorazione',
        activityType: 'negozio',
        activityLabel: 'Negozio Fisso',
        itineraryNote: '',
        isAvailableToday: true,
        city: 'Napoli',
        region: 'Campania',
        countryCode: 'IT',
        description: 'Forno a legna',
        promo: '',
        hours: '',
        phone: '',
        website: '',
        flyerUrl: '',
        lat: null,
        lng: null,
        piAccepted: true,
        updatedAt: '',
        products: [],
      },
      'https://have2want.app'
    );

    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/negozio/biz_pwa_1');
    expect(manifest.scope).toBe('/negozio/biz_pwa_1');
    expect(manifest.short_name.length).toBeLessThanOrEqual(12);
    expect(manifest.icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sizes: '192x192', type: 'image/png', purpose: 'any' }),
        expect.objectContaining({ sizes: '512x512', type: 'image/png', purpose: 'any' }),
        expect.objectContaining({ sizes: '512x512', type: 'image/png', purpose: 'maskable' }),
      ])
    );

    const sw = buildShopServiceWorkerJs('biz_pwa_1');
    expect(sw).toContain('/negozio/biz_pwa_1');
    expect(sw).toContain('/api/shop/public/biz_pwa_1');
  });

  it('returns 400/404 in worker routes for invalid or nonexistent shops and 200 for existing shops', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/documents/shops/existing_biz')) {
        return new Response(
          JSON.stringify({
            fields: {
              id: { stringValue: 'existing_biz' },
              ownerUid: { stringValue: 'owner_1' },
              name: { stringValue: 'Muratore Esperto Paolo' },
              activityType: { stringValue: 'artigiano' },
              isAvailableToday: { booleanValue: true },
              city: { stringValue: 'Torino' },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes(':runQuery')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('Not found', { status: 404 });
    });

    const invalidApiRes = await handleWorkerRequest(
      new Request('https://have2want.app/api/shop/public/bad!id')
    );
    expect(invalidApiRes.status).toBe(400);

    const missingQrRes = await handleWorkerRequest(
      new Request('https://have2want.app/api/shop/public/nonexistent_id/qr.svg')
    );
    expect(missingQrRes.status).toBe(404);

    const missingPageRes = await handleWorkerRequest(
      new Request('https://have2want.app/negozio/nonexistent_id')
    );
    expect(missingPageRes.status).toBe(404);

    const missingManifestRes = await handleWorkerRequest(
      new Request('https://have2want.app/negozio/nonexistent_id/manifest.webmanifest')
    );
    expect(missingManifestRes.status).toBe(404);

    const okPageRes = await handleWorkerRequest(
      new Request('https://have2want.app/negozio/existing_biz')
    );
    expect(okPageRes.status).toBe(200);
    expect(okPageRes.headers.get('content-type')).toContain('text/html');
    const htmlBody = await okPageRes.text();
    expect(htmlBody).toContain('Muratore Esperto Paolo');

    const okQrRes = await handleWorkerRequest(
      new Request('https://have2want.app/api/shop/public/existing_biz/qr.svg')
    );
    expect(okQrRes.status).toBe(200);
    expect(okQrRes.headers.get('content-type')).toContain('image/svg+xml');
    expect(await okQrRes.text()).toContain('<svg ');

    const okManifestRes = await handleWorkerRequest(
      new Request('https://have2want.app/negozio/existing_biz/manifest.webmanifest')
    );
    expect(okManifestRes.status).toBe(200);
    const manifestJson = await okManifestRes.json();
    expect(manifestJson.short_name.length).toBeLessThanOrEqual(12);

    expect(fetchSpy).toHaveBeenCalled();
  });

  it('blocks public storefront when publicPageDisabled is true or 30-day trial is expired, and renders founder badge when active', async () => {
    const expiredIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const activeIso = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000).toISOString();

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/documents/shops/locked_standard_biz')) {
        return new Response(
          JSON.stringify({
            fields: {
              id: { stringValue: 'locked_standard_biz' },
              ownerUid: { stringValue: 'u_2' },
              name: { stringValue: 'Secondo Negozio Standard' },
              publicPageDisabled: { booleanValue: true },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/documents/shops/expired_founder_biz')) {
        return new Response(
          JSON.stringify({
            fields: {
              id: { stringValue: 'expired_founder_biz' },
              ownerUid: { stringValue: 'u_1' },
              name: { stringValue: 'Fondatore Scaduto' },
              exclusiveCategoryFounder: { booleanValue: true },
              trialEndsAt: { stringValue: expiredIso },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/documents/shops/active_founder_biz')) {
        return new Response(
          JSON.stringify({
            fields: {
              id: { stringValue: 'active_founder_biz' },
              ownerUid: { stringValue: 'u_1' },
              name: { stringValue: 'Bottega Esclusiva #1' },
              exclusiveCategoryFounder: { booleanValue: true },
              exclusiveCategory: { stringValue: 'artigianato' },
              exclusiveDiscountPercent: { integerValue: 50 },
              trialEndsAt: { stringValue: activeIso },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes(':runQuery')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('Not found', { status: 404 });
    });

    expect(
      await fetchPublicShopFromFirestore('locked_standard_biz', {}, mockFetch as unknown as typeof fetch)
    ).toBeNull();
    expect(
      await fetchPublicShopFromFirestore('expired_founder_biz', {}, mockFetch as unknown as typeof fetch)
    ).toBeNull();

    const activeFounder = await fetchPublicShopFromFirestore(
      'active_founder_biz',
      {},
      mockFetch as unknown as typeof fetch
    );
    expect(activeFounder).not.toBeNull();
    expect(activeFounder?.exclusiveCategoryFounder).toBe(true);
    expect(activeFounder?.exclusiveDiscountPercent).toBe(50);

    const html = renderPublicShopHtml(
      activeFounder!,
      'https://have2want.app',
      generateShopQrSvg('https://have2want.app/negozio/active_founder_biz', 'Bottega Esclusiva #1')
    );
    expect(html).toContain('Esclusiva #1');
    expect(html).toContain('-50% Fiducia');
    expect(html).toContain('Prova 30gg');
  });
});

