import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  createProject,
  updateProject,
  getProject,
  resetCreativeStoreForTests,
} from '../server/adCreativeStore';
import {
  createCampaign,
  addCreative,
  certifyImpression,
  createSessionToken,
  verifySessionTokenFull,
} from '../server/adService';
import { resetForTests as resetAdStore, getCampaign, getRateLimit } from '../server/adStore';
import { resetMemoryIdempotencyForTests } from '../server/idempotencyStore';
import {
  buildSecurityHeaders,
  isHttpsRequest,
  securityHeadersMiddleware,
} from '../server/securityHeaders';
import { toSafeExternalUrl } from '../src/lib/urlSafety';

describe('Security Alignment — Mass assignment, certifyImpression, headers, external URLs', () => {
  beforeEach(() => {
    resetCreativeStoreForTests();
    resetMemoryIdempotencyForTests();
    resetAdStore();
  });

  afterEach(() => {
    resetCreativeStoreForTests();
    resetAdStore();
  });

  describe('P1 updateProject mass assignment & field validation', () => {
    it('ignora campi non whitelisted (id, advertiserId, type, createdAt) senza sovrascriverli', () => {
      const proj = createProject({
        advertiserId: 'adv_legit',
        advertiserUsername: '@legit',
        name: 'Banner Originale',
        type: 'banner',
        canvasState: { title: 'Offerta' },
        width: 300,
        height: 250,
      });

      const updated = updateProject(proj.id, {
        name: 'Banner Sicuro',
        advertiserId: 'attacker_999',
        id: 'hijacked_id',
        type: 'video',
        createdAt: 1,
      } as any);

      expect(updated).not.toBeNull();
      expect(updated?.name).toBe('Banner Sicuro');
      expect(updated?.advertiserId).toBe('adv_legit');
      expect(updated?.id).toBe(proj.id);
      expect(updated?.type).toBe('banner');
      expect(updated?.createdAt).toBe(proj.createdAt);
      expect(getProject('hijacked_id')).toBeNull();
    });

    it('rifiuta valori non validi per status, width, exportedUrl e rimuove __proto__/constructor da canvasState', () => {
      const proj = createProject({
        advertiserId: 'adv_val',
        name: 'Validazione',
        type: 'banner',
        canvasState: {},
        width: 300,
        height: 250,
      });

      expect(() => updateProject(proj.id, { status: 'approved_by_hacker' as any })).toThrow();
      expect(() => updateProject(proj.id, { width: -10 })).toThrow();
      expect(() => updateProject(proj.id, { height: 999999 })).toThrow();
      expect(() => updateProject(proj.id, { exportedUrl: 'javascript:alert(1)' })).toThrow();
      expect(() => updateProject(proj.id, { canvasState: 'not-an-object' as any })).toThrow();

      const maliciousCanvas = JSON.parse(
        '{"__proto__":{"polluted":true},"constructor":{"bad":1},"nested":{"prototype":{"x":1},"ok":"safe"}}'
      );
      const updated = updateProject(proj.id, { canvasState: maliciousCanvas });
      expect(updated?.canvasState).toEqual({ nested: { ok: 'safe' } });
      expect(({} as any).polluted).toBeUndefined();
    });
  });

  describe('P0 certifyImpression verifica sessione firmata prima dello store', () => {
    it('rifiuta firma contraffatta, token scaduto, campagna errata, utente errato e nonce errato senza toccare budget o rate limit', async () => {
      const { campaign } = await createCampaign({
        advertiserId: 'adv_cert_sec',
        title: 'Campagna Sicura',
        budgetTotal: 100,
        costPerImpression: 10,
        rewardPercentToUser: 20,
        startDate: Date.now() - 1000,
        endDate: Date.now() + 86_400_000,
        idempotencyKey: 'camp_sec_cert_001',
      });
      const creative = await addCreative(campaign.id, { type: 'banner' });

      const validSession = createSessionToken({
        userId: 'user_sec_1',
        campaignId: campaign.id,
      });

      // 1. Firma contraffatta
      const badSig = await certifyImpression({
        campaignId: campaign.id,
        creativeId: creative.id,
        userId: 'user_sec_1',
        sessionToken: validSession.token,
        sessionSignature: '0'.repeat(64),
        nonce: validSession.nonce,
        idempotencyKey: 'imp_bad_sig',
        visibilityDurationMs: 3000,
      });
      expect(badSig.error).toContain('firma');

      // 2. Token scaduto
      const expiredSession = createSessionToken({
        userId: 'user_sec_1',
        campaignId: campaign.id,
        ttlMs: -5000,
      });
      const expiredRes = await certifyImpression({
        campaignId: campaign.id,
        creativeId: creative.id,
        userId: 'user_sec_1',
        sessionToken: expiredSession.token,
        sessionSignature: expiredSession.signature,
        nonce: expiredSession.nonce,
        idempotencyKey: 'imp_expired',
        visibilityDurationMs: 3000,
      });
      expect(expiredRes.error).toContain('scaduto');

      // 3. Campagna non corrispondente
      const wrongCampaign = await certifyImpression({
        campaignId: 'other_campaign',
        creativeId: creative.id,
        userId: 'user_sec_1',
        sessionToken: validSession.token,
        nonce: validSession.nonce,
        idempotencyKey: 'imp_wrong_camp',
        visibilityDurationMs: 3000,
      });
      expect(wrongCampaign.error).toContain('campagna');

      // 4. Utente non corrispondente
      const wrongUser = await certifyImpression({
        campaignId: campaign.id,
        creativeId: creative.id,
        userId: 'attacker_user',
        sessionToken: validSession.token,
        nonce: validSession.nonce,
        idempotencyKey: 'imp_wrong_user',
        visibilityDurationMs: 3000,
      });
      expect(wrongUser.error).toContain('utente');

      // 5. Nonce non corrispondente
      const wrongNonce = await certifyImpression({
        campaignId: campaign.id,
        creativeId: creative.id,
        userId: 'user_sec_1',
        sessionToken: validSession.token,
        nonce: 'forged_nonce',
        idempotencyKey: 'imp_wrong_nonce',
        visibilityDurationMs: 3000,
      });
      expect(wrongNonce.error).toContain('nonce');

      // Verifica che né budget campagna né rate limit utente siano stati toccati
      expect(getCampaign(campaign.id)?.budgetRemaining).toBe(100);
      expect(getRateLimit('certify:user:user_sec_1')).toBeNull();
      expect(getRateLimit('certify:user:attacker_user')).toBeNull();

      // Verifica token decodificato completo con verifySessionTokenFull
      const decoded = verifySessionTokenFull(validSession.token, validSession.signature);
      expect(decoded.valid).toBe(true);
      expect(decoded.payload?.userId).toBe('user_sec_1');
      expect(decoded.payload?.campaignId).toBe(campaign.id);
      expect(decoded.payload?.nonce).toBe(validSession.nonce);
    });
  });

  describe('Header di sicurezza HTTP', () => {
    it('imposta nosniff, Referrer-Policy, Permissions-Policy e abilita HSTS solo su HTTPS', () => {
      const httpHeaders = buildSecurityHeaders(false);
      expect(httpHeaders['X-Content-Type-Options']).toBe('nosniff');
      expect(httpHeaders['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
      expect(httpHeaders['Permissions-Policy']).toContain('camera=(self)');
      expect(httpHeaders['Strict-Transport-Security']).toBeUndefined();

      const httpsHeaders = buildSecurityHeaders(true);
      expect(httpsHeaders['Strict-Transport-Security']).toBe('max-age=31536000; includeSubDomains');

      expect(isHttpsRequest({ secure: false, protocol: 'http', headers: {} })).toBe(false);
      expect(
        isHttpsRequest({ secure: false, protocol: 'http', headers: { 'x-forwarded-proto': 'https, http' } })
      ).toBe(true);

      const captured: Record<string, string> = {};
      let calledNext = false;
      securityHeadersMiddleware(
        { secure: true, protocol: 'https', headers: {} } as any,
        {
          setHeader: (k: string, v: string) => {
            captured[k] = v;
          },
        } as any,
        () => {
          calledNext = true;
        }
      );
      expect(calledNext).toBe(true);
      expect(captured['X-Content-Type-Options']).toBe('nosniff');
      expect(captured['Strict-Transport-Security']).toBe('max-age=31536000; includeSubDomains');
    });
  });

  describe('toSafeExternalUrl()', () => {
    it('blocca javascript:, data:, vbscript:, file:, //host e credenziali URL; consente http/https puliti', () => {
      expect(toSafeExternalUrl('javascript:alert(1)')).toBeNull();
      expect(toSafeExternalUrl('  JaVaScRiPt:alert(1)')).toBeNull();
      expect(toSafeExternalUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
      expect(toSafeExternalUrl('vbscript:msgbox(1)')).toBeNull();
      expect(toSafeExternalUrl('file:///etc/passwd')).toBeNull();
      expect(toSafeExternalUrl('//evil.example.com/phish')).toBeNull();
      expect(toSafeExternalUrl('https://user:secret@example.com/login')).toBeNull();
      expect(toSafeExternalUrl('https://admin@example.com')).toBeNull();
      expect(toSafeExternalUrl('https://example.com\njavascript:alert(1)')).toBeNull();
      expect(toSafeExternalUrl('')).toBeNull();
      expect(toSafeExternalUrl(null)).toBeNull();

      expect(toSafeExternalUrl('https://www.amazon.it/s?k=bici')).toBe(
        'https://www.amazon.it/s?k=bici'
      );
      expect(toSafeExternalUrl('http://localhost:8080/test')).toBe('http://localhost:8080/test');
    });
  });
});
