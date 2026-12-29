import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_ALLOWED_AFFILIATE_DOMAINS,
  getAffiliateEngineStatus,
  resolveAllowedAffiliateDomains,
  validateAffiliateTargetUrl,
} from '../server/marketplace/affiliateEngineScaffold';
import {
  createAffiliateLink,
  getAffiliateStatsForAdmin,
  listAffiliateCatalogLinks,
  resolveAndTrackAffiliateClick,
  updateAffiliateLink,
  type AffiliatePersistenceAdapters,
  type StoredAffiliateLinkWithMeta,
} from '../server/marketplace/affiliateManager';
import { assertFlowIsolation } from '../server/marketplace/accessGuard';
import { registerMarketplaceRoutes } from '../server/marketplace/routes';
import { resolvePiSandboxMode } from '../src/lib/piSdkService';
import type { AffiliateClickRecord, AffiliateLinkRecord } from '../server/marketplace/types';

const BASE_NOW_MS = Date.parse('2026-12-28T23:00:00.000Z');

function createInMemoryAffiliateHarness() {
  const links = new Map<string, StoredAffiliateLinkWithMeta>();
  const clicks = new Map<string, AffiliateClickRecord>();
  let verCounter = 1;

  const adapters: AffiliatePersistenceAdapters = {
    getLinkWithMeta: async (linkId) => ({ ok: true, record: links.get(linkId) || null }),
    listLinks: async () => ({
      ok: true,
      items: Array.from(links.values()).map((x) => x.link),
    }),
    listClicks: async (linkId) => ({
      ok: true,
      items: Array.from(clicks.values()).filter((c) => (!linkId ? true : c.linkId === linkId)),
    }),
    commitLinkAtomic: async (params) => {
      if (params.write.type === 'createIfAbsent') {
        if (links.has(params.write.link.id)) {
          return { ok: false, status: 409, conflict: true, error: 'Link affiliato già esistente.' };
        }
      } else {
        const cur = links.get(params.write.link.id);
        if (!cur || cur.updateTime !== params.write.expectedUpdateTime) {
          return { ok: false, status: 409, conflict: true, error: 'Conflitto versione link affiliato.' };
        }
      }
      const nextVer = `v${verCounter++}`;
      links.set(params.write.link.id, { link: params.write.link, updateTime: nextVer });
      return { ok: true };
    },
    createClickIfAbsent: async ({ click }) => {
      if (clicks.has(click.id)) {
        return { ok: false, status: 409, alreadyExists: true, error: 'Click già registrato nella finestra.' };
      }
      clicks.set(click.id, click);
      return { ok: true, status: 201 };
    },
  };

  return { links, clicks, adapters };
}

describe('Fase 8 — Affiliate Engine (Link, Redirect sicuro, Click Deduplicati & Isolamento)', () => {
  it('applica allowlist domini sicura, blocca HTTP/credenziali/IP/open-redirect e mantiene isolamento flussi', () => {
    const domains = resolveAllowedAffiliateDomains({
      AFFILIATE_ALLOWED_DOMAINS: 'partner.shop.example, localhost, 127.0.0.1, evil.local, *.bad.com',
    });
    expect(domains).toContain('amazon.it');
    expect(domains).toContain('partner.shop.example');
    expect(domains).not.toContain('localhost');
    expect(domains).not.toContain('127.0.0.1');
    expect(domains).not.toContain('evil.local');

    expect(validateAffiliateTargetUrl('http://amazon.it/dp/B001', domains).ok).toBe(false);
    expect(validateAffiliateTargetUrl('https://user:pass@amazon.it/dp/B001', domains).ok).toBe(false);
    expect(validateAffiliateTargetUrl('https://evil-phishing.test/steal', domains).ok).toBe(false);
    expect(validateAffiliateTargetUrl('https://127.0.0.1/admin', domains).ok).toBe(false);

    const okUrl = validateAffiliateTargetUrl('https://www.amazon.it/dp/B001?ref=test', domains);
    expect(okUrl.ok).toBe(true);
    if (okUrl.ok) {
      expect(okUrl.domain).toBe('www.amazon.it');
    }

    // Stato iniziale senza Firestore mantiene redirectEnabled false e pagamenti diretti vietati
    const statusEmpty = getAffiliateEngineStatus({});
    expect(statusEmpty.phase).toBe('PHASE_8_AFFILIATE_ENGINE_READY');
    expect(statusEmpty.directPaymentsAllowed).toBe(false);
    expect(statusEmpty.internalOrdersCreated).toBe(false);
    expect(statusEmpty.redirectEnabled).toBe(false);
    expect(statusEmpty.allowedDomainCount).toBe(DEFAULT_ALLOWED_AFFILIATE_DOMAINS.length);

    // Isolamento rigoroso collezioni: AFFILIATE non può accedere a external_orders o pi_transactions
    expect(assertFlowIsolation('AFFILIATE', 'affiliate_links').allowed).toBe(true);
    expect(assertFlowIsolation('AFFILIATE', 'affiliate_clicks').allowed).toBe(true);
    expect(assertFlowIsolation('AFFILIATE', 'external_orders').allowed).toBe(false);
    expect(assertFlowIsolation('AFFILIATE', 'pi_transactions').allowed).toBe(false);
  });

  it('gestisce CRUD Admin link affiliati, blocco claim pagamento/segreti e fail-closed 503 senza Firestore', async () => {
    // 1. Fail-closed 503 senza Firestore né adapter
    const noDb = await createAffiliateLink({
      body: {
        productId: 'prod_aff_1',
        partnerNetwork: 'amazon_associates',
        category: 'TECH',
        targetUrl: 'https://www.amazon.it/dp/B0999',
      },
      adminUid: 'admin_1',
      env: {},
    });
    expect(noDb.ok).toBe(false);
    if (noDb.ok === false && 'code' in noDb) {
      expect(noDb.status).toBe(503);
      expect(noDb.code).toBe('AFFILIATE_DB_NOT_CONFIGURED');
    }

    const harness = createInMemoryAffiliateHarness();

    // 2. Rifiuta campi pagamento client o URL non allowlisted
    const badClaim = await createAffiliateLink({
      body: {
        productId: 'prod_aff_1',
        partnerNetwork: 'amazon_associates',
        category: 'TECH',
        targetUrl: 'https://www.amazon.it/dp/B0999',
        amountPi: 12,
      },
      adminUid: 'admin_1',
      env: {},
      adapters: harness.adapters,
      nowMs: BASE_NOW_MS,
    });
    expect(badClaim.ok).toBe(false);
    if (badClaim.ok === false && 'code' in badClaim) {
      expect(badClaim.status).toBe(400);
      expect(badClaim.code).toBe('FORBIDDEN_PAYMENT_CLAIM');
    }

    const badUrl = await createAffiliateLink({
      body: {
        productId: 'prod_aff_1',
        partnerNetwork: 'unknown_net',
        category: 'TECH',
        targetUrl: 'https://untrusted-redirect.example/login',
      },
      adminUid: 'admin_1',
      env: {},
      adapters: harness.adapters,
      nowMs: BASE_NOW_MS,
    });
    expect(badUrl.ok).toBe(false);
    if (badUrl.ok === false && 'code' in badUrl) {
      expect(badUrl.status).toBe(400);
      expect(badUrl.code).toBe('AFFILIATE_URL_REJECTED');
    }

    // 3. Creazione valida e aggiornamento con concorrenza ottimistica
    const created = await createAffiliateLink({
      body: {
        id: 'aff_link_amazon_1',
        productId: 'prod_ssd_1tb',
        partnerNetwork: 'amazon_associates',
        category: 'STORAGE',
        countryCode: 'it',
        targetUrl: 'https://www.amazon.it/dp/B08SSD1TB',
        trackingParam: 'tag=have2want-21',
        priceRef: 89.9,
        currencyRef: 'eur',
      },
      adminUid: 'admin_1',
      env: {},
      adapters: harness.adapters,
      nowMs: BASE_NOW_MS,
    });
    expect(created.ok).toBe(true);
    if (created.ok) {
      expect(created.status).toBe(201);
      expect(created.link.flow).toBe('AFFILIATE');
      expect(created.link.merchantDomain).toBe('www.amazon.it');
      expect(created.link.countryCode).toBe('IT');
      expect(created.link.currencyRef).toBe('EUR');
      expect(created.link.isActive).toBe(true);
    }

    // Update prezzo e trackingParam
    const updated = await updateAffiliateLink({
      linkId: 'aff_link_amazon_1',
      body: {
        priceRef: 79.5,
        isActive: false,
      },
      adminUid: 'admin_1',
      env: {},
      adapters: harness.adapters,
      nowMs: BASE_NOW_MS + 1000,
    });
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      expect(updated.link.priceRef).toBe(79.5);
      expect(updated.link.isActive).toBe(false);
    }
  });

  it('risolve redirect sicuro con trackingParam, deduplica click senza PII e blocca link disattivati o manomessi', async () => {
    const harness = createInMemoryAffiliateHarness();

    await createAffiliateLink({
      body: {
        id: 'aff_ebay_it_1',
        productId: 'prod_bike_1',
        partnerNetwork: 'ebay_partner',
        category: 'SPORT',
        countryCode: 'IT',
        targetUrl: 'https://www.ebay.it/itm/123456789',
        trackingParam: 'campid=5339001234',
      },
      adminUid: 'admin_1',
      env: {},
      adapters: harness.adapters,
      nowMs: BASE_NOW_MS,
    });

    await createAffiliateLink({
      body: {
        id: 'aff_disabled_1',
        productId: 'prod_old_1',
        partnerNetwork: 'amazon_associates',
        category: 'TECH',
        isActive: false,
        targetUrl: 'https://www.amazon.it/dp/B00OLD',
      },
      adminUid: 'admin_1',
      env: {},
      adapters: harness.adapters,
      nowMs: BASE_NOW_MS,
    });

    // Catalogo pubblico espone solo i link attivi
    const catalog = await listAffiliateCatalogLinks({
      activeOnly: true,
      env: {},
      adapters: harness.adapters,
    });
    expect(catalog.ok).toBe(true);
    if (catalog.ok) {
      expect(catalog.links.map((l) => l.id)).toEqual(['aff_ebay_it_1']);
    }

    // 1° click -> tracciato in affiliate_clicks senza PII e con dedupHash
    const click1 = await resolveAndTrackAffiliateClick({
      linkId: 'aff_ebay_it_1',
      countryCode: 'IT',
      referrerUrl: 'https://have2want.example/market?token=secret_query_ignored',
      userAgent: 'Mozilla/5.0 TestBrowser/1.0',
      env: {},
      adapters: harness.adapters,
      nowMs: BASE_NOW_MS,
    });
    expect(click1.ok).toBe(true);
    if (click1.ok) {
      expect(click1.tracked).toBe(true);
      expect(click1.deduplicated).toBe(false);
      expect(click1.targetUrl).toBe('https://www.ebay.it/itm/123456789?campid=5339001234');
      expect(harness.clicks.size).toBe(1);

      const savedClick = Array.from(harness.clicks.values())[0];
      expect(savedClick.flow).toBe('AFFILIATE');
      expect(savedClick.referrerDomain).toBe('have2want.example');
      expect(JSON.stringify(savedClick)).not.toContain('secret_query_ignored');
      expect(JSON.stringify(savedClick)).not.toContain('Mozilla/5.0');
      expect(savedClick.userAgentHash).toBeTruthy();
      expect(savedClick.dedupHash).toHaveLength(64);
    }

    // 2° click entro 5 minuti stesso UA -> deduplicato ma redirect comunque consentito
    const click2 = await resolveAndTrackAffiliateClick({
      linkId: 'aff_ebay_it_1',
      countryCode: 'IT',
      userAgent: 'Mozilla/5.0 TestBrowser/1.0',
      env: {},
      adapters: harness.adapters,
      nowMs: BASE_NOW_MS + 60_000,
    });
    expect(click2.ok).toBe(true);
    if (click2.ok) {
      expect(click2.tracked).toBe(false);
      expect(click2.deduplicated).toBe(true);
      expect(harness.clicks.size).toBe(1);
    }

    // 3° click dopo 5 minuti -> nuovo click registrato
    const click3 = await resolveAndTrackAffiliateClick({
      linkId: 'aff_ebay_it_1',
      countryCode: 'DE',
      userAgent: 'Mozilla/5.0 TestBrowser/1.0',
      env: {},
      adapters: harness.adapters,
      nowMs: BASE_NOW_MS + 6 * 60_000,
    });
    expect(click3.ok).toBe(true);
    if (click3.ok) {
      expect(click3.tracked).toBe(true);
      expect(harness.clicks.size).toBe(2);
    }

    // Link disattivato -> 410 Gone
    const inactiveRes = await resolveAndTrackAffiliateClick({
      linkId: 'aff_disabled_1',
      env: {},
      adapters: harness.adapters,
      nowMs: BASE_NOW_MS,
    });
    expect(inactiveRes.ok).toBe(false);
    if (inactiveRes.ok === false && 'code' in inactiveRes) {
      expect(inactiveRes.status).toBe(410);
      expect(inactiveRes.code).toBe('AFFILIATE_LINK_INACTIVE');
    }

    // Difesa in profondità: se un record DB fosse manomesso verso un dominio non allowlisted -> 403 bloccato
    const tampered: AffiliateLinkRecord = {
      ...harness.links.get('aff_ebay_it_1')!.link,
      targetUrl: 'https://malicious-open-redirect.test/phish',
    };
    harness.links.set('aff_ebay_it_1', { link: tampered, updateTime: 'v99' });
    const blockedTampered = await resolveAndTrackAffiliateClick({
      linkId: 'aff_ebay_it_1',
      env: {},
      adapters: harness.adapters,
      nowMs: BASE_NOW_MS,
    });
    expect(blockedTampered.ok).toBe(false);
    if (blockedTampered.ok === false && 'code' in blockedTampered) {
      expect(blockedTampered.status).toBe(403);
      expect(blockedTampered.code).toBe('AFFILIATE_URL_REJECTED');
    }

    // Statistiche admin aggregate
    const stats = await getAffiliateStatsForAdmin({ env: {}, adapters: harness.adapters });
    expect(stats.ok).toBe(true);
    if (stats.ok) {
      expect(stats.totalLinks).toBe(2);
      expect(stats.activeLinks).toBe(1);
      expect(stats.totalClicks).toBe(2);
      expect(stats.clicksByLink['aff_ebay_it_1']).toBe(2);
      expect(stats.clicksByCountry['IT']).toBe(1);
      expect(stats.clicksByCountry['DE']).toBe(1);
      expect(stats.clicksByNetwork['ebay_partner']).toBe(2);
    }
  });

  it('espone e protegge le rotte HTTP Fase 8 (401/403/400/503) mantenendo intatto Core Pi SDK', async () => {
    expect(resolvePiSandboxMode()).toBe(false);

    const app = express();
    app.use(express.json());
    registerMarketplaceRoutes(app, {
      getEnv: () => ({ MARKETPLACE_ADMIN_UIDS: 'admin_1', AFFILIATE_ALLOWED_DOMAINS: 'partner.example.org' }),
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
      const archRes = await fetch(`${baseUrl}/api/marketplace/architecture/status`);
      expect(archRes.status).toBe(200);
      const archBody = await archRes.json();
      expect(archBody.phase).toBe('PHASE_8_AFFILIATE_ENGINE_READY');
      expect(archBody.flows.affiliate.directPaymentsAllowed).toBe(false);
      expect(archBody.flows.affiliate.internalOrdersCreated).toBe(false);

      // validate-url usa anche AFFILIATE_ALLOWED_DOMAINS
      const customOk = await fetch(`${baseUrl}/api/affiliate/validate-url`, {
        method: 'POST',
        headers: { Authorization: 'Bearer user', 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'https://partner.example.org/offer/42' }),
      });
      expect(customOk.status).toBe(200);

      // Unauthenticated -> 401 su rotte admin affiliate
      expect((await fetch(`${baseUrl}/api/admin/affiliate/links`, { method: 'POST' })).status).toBe(401);
      expect((await fetch(`${baseUrl}/api/admin/affiliate/links/aff_1`, { method: 'PATCH' })).status).toBe(401);
      expect((await fetch(`${baseUrl}/api/admin/affiliate/stats`)).status).toBe(401);

      // Non-admin -> 403
      expect(
        (await fetch(`${baseUrl}/api/admin/affiliate/links`, {
          method: 'POST',
          headers: { Authorization: 'Bearer user', 'Content-Type': 'application/json' },
          body: JSON.stringify({ productId: 'p1', partnerNetwork: 'amazon', category: 'TECH', targetUrl: 'https://amazon.it/dp/1' }),
        })).status
      ).toBe(403);
      expect(
        (await fetch(`${baseUrl}/api/admin/affiliate/stats`, {
          headers: { Authorization: 'Bearer user' },
        })).status
      ).toBe(403);

      // Fail-closed 503 senza Firestore configurato
      expect((await fetch(`${baseUrl}/api/affiliate/links`)).status).toBe(503);
      expect((await fetch(`${baseUrl}/api/affiliate/go/aff_1`)).status).toBe(503);
      expect(
        (await fetch(`${baseUrl}/api/admin/affiliate/links`, {
          method: 'POST',
          headers: { Authorization: 'Bearer admin', 'Content-Type': 'application/json' },
          body: JSON.stringify({
            productId: 'prod_1',
            partnerNetwork: 'amazon_associates',
            category: 'TECH',
            targetUrl: 'https://amazon.it/dp/B001',
          }),
        })).status
      ).toBe(503);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    const content = fs.readFileSync(path.resolve('server/marketplace/affiliateManager.ts'), 'utf8');
    expect(content).not.toContain('BEGIN PRIVATE KEY');
    expect(content).not.toMatch(/AIza[0-9A-Za-z_-]{35}/);
  });
});
