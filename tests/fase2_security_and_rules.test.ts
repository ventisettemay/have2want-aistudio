import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { authenticateRequest, authorizeRole } from '../server/adSecurity';
import {
  awardPoints,
  getPioneerRewardsState,
  savePioneerRewardsState,
} from '../src/lib/communityRewardsService';
import {
  clearAllLocalH2WStorage,
  H2W_LOCAL_STORAGE_KEYS,
  resetPrivacyConsentForTests,
} from '../src/lib/privacyConsent';

function readWorkspaceFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

describe('FASE 2 — Sicurezza, Token Unificati, Ads Roles, Firestore Rules, Stretta di Mano, Wallet & Privacy', () => {
  const originalAdAdminToken = process.env.AD_ADMIN_TOKEN;

  beforeEach(() => {
    resetPrivacyConsentForTests();
    if (typeof localStorage !== 'undefined') {
      localStorage.clear();
    }
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.clear();
    }
  });

  afterEach(() => {
    if (originalAdAdminToken === undefined) {
      delete process.env.AD_ADMIN_TOKEN;
    } else {
      process.env.AD_ADMIN_TOKEN = originalAdAdminToken;
    }
  });

  it('2.A Unifica i token Pi Bearer + X-Firebase-Token su client, signaling e Studio', () => {
    const piSdkSrc = readWorkspaceFile('src/lib/piSdkService.ts');
    expect(piSdkSrc).toContain('export async function getH2WAuthHeaders');
    expect(piSdkSrc).toContain("'X-Firebase-Token'");

    for (const file of [
      'src/lib/signalingService.ts',
      'src/components/have2want/CreativeStudio.tsx',
      'src/components/have2want/VideoCreator.tsx',
      'src/components/have2want/StrettaDiMano.jsx',
      'src/lib/communityRewardsService.ts',
    ]) {
      const src = readWorkspaceFile(file);
      expect(src).toContain('getH2WAuthHeaders');
    }
  });

  it('2.B Separa il ruolo self-service "user" da "platform" (AD_ADMIN_TOKEN) in server/adSecurity.ts e server.ts', () => {
    process.env.AD_ADMIN_TOKEN = 'test_super_secret_admin_token';

    const userReq = {
      headers: { authorization: 'Bearer pi_tok_1234567890' },
    } as any;
    const userAuth = authenticateRequest(userReq);
    expect(userAuth.authenticated).toBe(true);
    expect(userAuth.role).toBe('user');
    expect(authorizeRole(userAuth, ['advertiser', 'creator', 'platform', 'user']).allowed).toBe(true);
    expect(authorizeRole(userAuth, ['platform']).allowed).toBe(false);

    const fbReq = {
      headers: { 'x-firebase-token': 'firebase_tok_987654321' },
    } as any;
    const fbAuth = authenticateRequest(fbReq);
    expect(fbAuth.authenticated).toBe(true);
    expect(fbAuth.role).toBe('user');

    const adminReq = {
      headers: { 'x-ad-admin-token': 'test_super_secret_admin_token' },
    } as any;
    const adminAuth = authenticateRequest(adminReq);
    expect(adminAuth.authenticated).toBe(true);
    expect(adminAuth.role).toBe('platform');
    expect(authorizeRole(adminAuth, ['platform']).allowed).toBe(true);

    const serverSrc = readWorkspaceFile('server.ts');
    expect(serverSrc).toContain("adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user'])");
    expect(serverSrc).toContain("adsRoleMiddleware(['platform'])");
  });

  it('2.C Allinea firestore.rules e firebase-blueprint.json con default-deny, wallet lock e nuove collezioni', () => {
    const rulesSrc = readWorkspaceFile('firestore.rules');
    expect(rulesSrc).toContain('match /{document=**} {\n      allow read, write: if false;\n    }');
    expect(rulesSrc).toContain('match /wallets/{walletId}');
    expect(rulesSrc).toContain('allow list: if false;');
    expect(rulesSrc).toContain('incoming().pointsBalance == existing().pointsBalance');
    expect(rulesSrc).toContain('isHandshakeProposalAction()');
    expect(rulesSrc).toContain('isHandshakeCompletionAction()');
    expect(rulesSrc).toContain('parentListing().ownerUid != request.auth.uid');

    for (const collection of [
      'marketplace_orders',
      'defiance_posts',
      'defiance_comments',
      'defiance_reactions',
      'km0_listings',
      'p2p_jobs',
      'chats',
      'calls',
      'pi_idempotency',
      'pi_payments',
    ]) {
      expect(rulesSrc).toContain(`match /${collection}/`);
    }

    const blueprint = JSON.parse(readWorkspaceFile('firebase-blueprint.json'));
    const paths = Object.keys(blueprint.firestore || {});
    for (const expectedPath of [
      '/listings/{listingId}',
      '/wallets/{walletId}',
      '/marketplace_orders/{orderId}',
      '/defiance_posts/{postId}',
      '/defiance_comments/{commentId}',
      '/defiance_reactions/{reactionId}',
      '/km0_listings/{listingId}',
      '/p2p_jobs/{jobId}',
      '/chats/{chatId}',
      '/calls/{callId}',
    ]) {
      expect(paths).toContain(expectedPath);
    }
  });

  it('2.E Protegge Stretta di Mano con proposta a 0 punti e conferma bilaterale server-authoritative anti-duplicato', () => {
    const serverSrc = readWorkspaceFile('server.ts');
    expect(serverSrc).toContain("app.post('/api/handshakes/propose'");
    expect(serverSrc).toContain('pointsAwarded: 0');
    expect(serverSrc).toContain("app.post('/api/handshakes/confirm'");
    expect(serverSrc).toContain('handshake_confirm:${listingId}');
    expect(serverSrc).toContain('syncWalletPointsAtomically');

    const handshakeSrc = readWorkspaceFile('src/components/have2want/StrettaDiMano.jsx');
    expect(handshakeSrc).toContain('isSelfExchange');
    expect(handshakeSrc).toContain('isBilateralConfirmation');
    expect(handshakeSrc).toContain('isProposalPending');
    expect(handshakeSrc).toContain("'/api/handshakes/propose'");
    expect(handshakeSrc).toContain("'/api/handshakes/confirm'");
  });

  it('2.F Separa Saldo Verificato Server vs Anteprima Locale e non richiede mai seed phrase all utente', () => {
    const initial = getPioneerRewardsState();
    expect(initial.balanceMode).toBe('local_preview');
    expect(initial.confirmedPointsBalance).toBeNull();
    expect(initial.pendingSyncCount).toBe(0);

    awardPoints('COMMUNITY_SHARING', 'Test anteprima locale');
    const afterEarn = getPioneerRewardsState();
    expect(afterEarn.balanceMode).toBe('local_preview');
    expect(afterEarn.pendingSyncCount).toBeGreaterThanOrEqual(1);

    savePioneerRewardsState(
      {
        ...afterEarn,
        balanceMode: 'server_confirmed',
        confirmedPointsBalance: afterEarn.pointsBalance,
        pendingSyncCount: 0,
      },
      { skipCloudSync: true }
    );
    const confirmed = getPioneerRewardsState();
    expect(confirmed.balanceMode).toBe('server_confirmed');
    expect(confirmed.confirmedPointsBalance).toBe(afterEarn.pointsBalance);

    const profileModalSrc = readWorkspaceFile('src/components/have2want/ProfileWalletModal.tsx');
    expect(profileModalSrc).toContain('Saldo Verificato Server');
    expect(profileModalSrc).toContain('Anteprima Locale');
    expect(profileModalSrc).toContain('nessuna seed phrase');

    const rewardsModalSrc = readWorkspaceFile('src/components/have2want/PioneerRewardsHubModal.tsx');
    expect(rewardsModalSrc).toContain('Saldo Verificato Server');
    expect(rewardsModalSrc).toContain('Anteprima Locale');
    expect(rewardsModalSrc).toContain('non chiede mai seed phrase');
    expect(rewardsModalSrc).not.toContain('<span>Pi Network Sandbox / Testnet Connesso</span>');

    const piHubSrc = readWorkspaceFile('src/components/have2want/PiNetworkHub.jsx');
    expect(piHubSrc).toContain('nessuna passphrase o seed viene mai richiesta');

    const envExampleSrc = readWorkspaceFile('.env.example');
    expect(envExampleSrc).toContain('NEVER required for Pi Login or User-to-App Payments');
    expect(envExampleSrc).toContain('NEVER requested from end-users');
  });

  it('2.G Subordina GPS StreetView360 al consenso esplicito e azzera ordini/wallet/token Pi su wipe locale', () => {
    const streetViewSrc = readWorkspaceFile('src/components/have2want/StreetView360Modal.tsx');
    expect(streetViewSrc).toContain('hasLocationSearchConsent');
    expect(streetViewSrc).toContain('showGpsConsentPrompt');

    expect(H2W_LOCAL_STORAGE_KEYS).toContain('h2w_marketplace_orders_v1');
    expect(H2W_LOCAL_STORAGE_KEYS).toContain('h2w_marketplace_internal_orders_v1');
    expect(H2W_LOCAL_STORAGE_KEYS).toContain('h2w_marketplace_noncustodial_wallet_v1');
    expect(H2W_LOCAL_STORAGE_KEYS).toContain('pi_access_token');

    const sessionMap = new Map<string, string>();
    const hasNativeSessionStorage = typeof (globalThis as any).sessionStorage !== 'undefined';
    if (!hasNativeSessionStorage) {
      Object.defineProperty(globalThis, 'sessionStorage', {
        configurable: true,
        value: {
          getItem: (k: string) => (sessionMap.has(k) ? sessionMap.get(k)! : null),
          setItem: (k: string, v: string) => sessionMap.set(k, String(v)),
          removeItem: (k: string) => sessionMap.delete(k),
          clear: () => sessionMap.clear(),
        },
      });
    }

    localStorage.setItem('h2w_marketplace_orders_v1', '[]');
    localStorage.setItem('h2w_marketplace_noncustodial_wallet_v1', '{"addr":"G..."}');
    localStorage.setItem('pi_access_token', 'tok_secret_123');
    sessionStorage.setItem('have2want_pi_access_token', 'tok_session_123');

    clearAllLocalH2WStorage();

    expect(localStorage.getItem('h2w_marketplace_orders_v1')).toBeNull();
    expect(localStorage.getItem('h2w_marketplace_noncustodial_wallet_v1')).toBeNull();
    expect(localStorage.getItem('pi_access_token')).toBeNull();
    expect(sessionStorage.getItem('have2want_pi_access_token')).toBeNull();

    if (!hasNativeSessionStorage) {
      delete (globalThis as any).sessionStorage;
    }
  });
});
