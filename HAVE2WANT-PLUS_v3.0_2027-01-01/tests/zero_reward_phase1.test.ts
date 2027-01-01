/**
 * Test Fase 1 — Consolidamento Zero-Reward, rimozione placeholder wallet e controlli sicurezza.
 * Verifica che il flag Zero-Reward sia attivo di default (solo server-side),
 * che gli accrediti economici siano bloccati senza rompere il flusso advertising,
 * che A2U non paghi fornitori commerciali e che il Pi SDK interno resti invariato.
 */

import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  isZeroRewardMode,
  isCommercialSupplierA2uAttempt,
} from '../server/zeroRewardPolicy';
import {
  SERVER_EARN_ACTION_RATES,
  ECONOMIC_CONSTANTS,
} from '../server/firestoreWalletSync';
import {
  computeRewardPoints,
  creditUserReward,
} from '../server/adLedger';
import {
  createCampaign,
  addCreative,
  createSessionToken,
  certifyImpression,
} from '../server/adService';
import { resetForTests } from '../server/adStore';
import { resetMemoryIdempotencyForTests } from '../server/idempotencyStore';
import {
  getPartnerWalletConfig,
  buildMonetizedProductUrl,
  GLOBAL_PHYSICAL_PRODUCTS,
} from '../src/lib/globalProductsCatalog';
import { resolvePiSandboxMode } from '../src/lib/piSdkService';
import { buildIntegrationsStatus } from '../server/integrationsStatus';

describe('Fase 1 — Policy Zero-Reward attiva di default (solo server-side)', () => {
  const savedZeroReward = process.env.ZERO_REWARD_MODE;

  beforeEach(() => {
    delete process.env.ZERO_REWARD_MODE;
    resetMemoryIdempotencyForTests();
    resetForTests();
  });

  afterEach(() => {
    if (savedZeroReward === undefined) delete process.env.ZERO_REWARD_MODE;
    else process.env.ZERO_REWARD_MODE = savedZeroReward;
    resetMemoryIdempotencyForTests();
    resetForTests();
  });

  it('isZeroRewardMode è true di default e ignora valori non validi', () => {
    expect(isZeroRewardMode()).toBe(true);
    expect(isZeroRewardMode({})).toBe(true);
    expect(isZeroRewardMode({ ZERO_REWARD_MODE: '' })).toBe(true);
    expect(isZeroRewardMode({ ZERO_REWARD_MODE: 'true' })).toBe(true);
    expect(isZeroRewardMode({ ZERO_REWARD_MODE: '0' })).toBe(true);
    expect(isZeroRewardMode({ ZERO_REWARD_MODE: 'false' })).toBe(false);
  });

  it('SERVER_EARN_ACTION_RATES e WELCOME_BONUS_POINTS sono tutti a zero', () => {
    const entries = Object.entries(SERVER_EARN_ACTION_RATES);
    expect(entries.length).toBeGreaterThan(0);
    for (const [action, rate] of entries) {
      expect(rate, `rate ${action} deve essere 0`).toBe(0);
    }
    expect(ECONOMIC_CONSTANTS.WELCOME_BONUS_POINTS).toBe(0);
  });

  it('PI_PER_USDT, convertPiToUsdt e convertUsdtToPi non esistono più in firestoreWalletSync.ts', () => {
    const src = fs.readFileSync(path.resolve('server/firestoreWalletSync.ts'), 'utf8');
    expect(src).not.toContain('PI_PER_USDT');
    expect(src).not.toContain('convertPiToUsdt');
    expect(src).not.toContain('convertUsdtToPi');
  });

  it('computeRewardPoints restituisce 0 in modalità Zero-Reward di default', async () => {
    const { campaign } = await createCampaign({
      advertiserId: 'adv_zr_001',
      advertiserUsername: '@adv_zr',
      title: 'Campagna Zero-Reward',
      budgetTotal: 1000,
      costPerImpression: 10,
      rewardPercentToUser: 40,
      startDate: Date.now() - 1000,
      endDate: Date.now() + 86400000,
      targeting: { countryCode: 'IT' },
      dailyBudget: 100,
      maxImpressionsPerUserPerDay: 5,
      minVisibilityDurationMs: 2000,
      idempotencyKey: 'camp_zr_001',
    });

    expect(computeRewardPoints(campaign)).toBe(0);
  });

  it('creditUserReward forza points=0 in modalità Zero-Reward di default', () => {
    const result = creditUserReward({
      userId: 'user_zr_001',
      campaignId: 'camp_zr_001',
      impressionId: 'imp_zr_001',
      points: 25,
      type: 'promo_points',
      idempotencyKey: 'rew_zr_001',
      walletId: 'user_zr_001',
    });

    expect(result.reward.points).toBe(0);
    expect(result.entry?.amount).toBe(0);
    expect(result.duplicate).toBe(false);
  });

  it('certifyImpression mantiene attivo il flusso advertising con rewardPoints=0', async () => {
    const { campaign } = await createCampaign({
      advertiserId: 'adv_zr_002',
      advertiserUsername: '@adv_zr2',
      title: 'Campagna Ads Zero-Reward',
      budgetTotal: 1000,
      costPerImpression: 10,
      rewardPercentToUser: 30,
      startDate: Date.now() - 1000,
      endDate: Date.now() + 86400000,
      targeting: { countryCode: 'IT' },
      dailyBudget: 100,
      maxImpressionsPerUserPerDay: 5,
      minVisibilityDurationMs: 2000,
      idempotencyKey: 'camp_zr_002',
    });
    const creative = await addCreative(campaign.id, { type: 'banner' });
    const session = createSessionToken({ userId: 'user_zr_002', campaignId: campaign.id });

    const res = await certifyImpression({
      campaignId: campaign.id,
      creativeId: creative.id,
      userId: 'user_zr_002',
      sessionToken: session.token,
      sessionSignature: session.signature,
      nonce: session.nonce,
      idempotencyKey: 'imp_zr_002',
      visibilityDurationMs: 3000,
    });

    expect(res.error).toBeUndefined();
    expect(res.impression.status).toBe('certified');
    expect(res.impression.rewardPoints).toBe(0);
    expect(res.impression.promoPoints).toBe(0);
    expect(res.impression.monetaryValue).toBe(0);
    expect(res.reward?.points).toBe(0);
  });

  it('isCommercialSupplierA2uAttempt blocca qualsiasi tentativo di usare A2U per fornitori', () => {
    expect(isCommercialSupplierA2uAttempt({ memo: 'Pagamento fornitore Bitrefill' })).toBe(true);
    expect(isCommercialSupplierA2uAttempt({ purpose: 'gift_card_purchase' })).toBe(true);
    expect(isCommercialSupplierA2uAttempt({ metadata: { supplierId: 'sup_1' } })).toBe(true);
    expect(isCommercialSupplierA2uAttempt({ metadata: { externalOrderId: 'ord_1' } })).toBe(true);
    expect(isCommercialSupplierA2uAttempt({ metadata: { flow: 'EXTERNAL' } })).toBe(true);
    expect(isCommercialSupplierA2uAttempt({ memo: 'Standard test' })).toBe(false);
  });

  it('/api/pi/withdraw mantiene le guardie di compatibilità ma applica blocchi server-side Zero-Reward e anti-fornitore', () => {
    const serverSrc = fs.readFileSync(path.resolve('server.ts'), 'utf8');
    expect(serverSrc).toContain("app.post('/api/pi/withdraw'");
    expect(serverSrc).toContain('isCommercialSupplierA2uAttempt(req.body)');
    expect(serverSrc).toContain('isZeroRewardMode(env)');
    expect(serverSrc).toContain('A2U_COMMERCIAL_SUPPLIER_FORBIDDEN');
    expect(serverSrc).toContain("code: 'ZERO_REWARD_MODE'");
  });
});

describe('Fase 1 — Rimozione placeholder wallet, Pi SDK intatto e env documentato', () => {
  it('globalProductsCatalog.ts non contiene il wallet placeholder non valido', () => {
    const src = fs.readFileSync(path.resolve('src/lib/globalProductsCatalog.ts'), 'utf8');
    expect(src).not.toContain('GD4HAVE2WANTPIWALLETCOMMISSIONSOFFICIALKEY');

    const cfg = getPartnerWalletConfig();
    expect(cfg.payoutWalletAddress).toBe('');
    expect(cfg.piPublicWallet).toBe('');

    const ebayProduct = GLOBAL_PHYSICAL_PRODUCTS.find((p) => p.store === 'eBay Partner Network');
    if (ebayProduct) {
      const url = buildMonetizedProductUrl(ebayProduct, cfg);
      expect(url).not.toContain('customid=');
      expect(url).toContain('campid=');
    }
  });

  it('resolvePiSandboxMode mantiene invariato il comportamento originale del Pi SDK interno', () => {
    expect(resolvePiSandboxMode()).toBe(false);
    expect(resolvePiSandboxMode(true)).toBe(true);
    expect(resolvePiSandboxMode(false)).toBe(false);
  });

  it('.env.example documenta AD_SESSION_SECRET e ZERO_REWARD_MODE; integrationsStatus monitora AD_SESSION_SECRET', () => {
    const envExample = fs.readFileSync(path.resolve('.env.example'), 'utf8');
    expect(envExample).toContain('AD_SESSION_SECRET=');
    expect(envExample).toContain('ZERO_REWARD_MODE="true"');

    const status = buildIntegrationsStatus({ AD_SESSION_SECRET: 'test-only-placeholder' });
    expect(status.integrations.AD_SESSION_SECRET.configured).toBe(true);
    expect(status.groups.adSession).toBe(true);
  });
});
