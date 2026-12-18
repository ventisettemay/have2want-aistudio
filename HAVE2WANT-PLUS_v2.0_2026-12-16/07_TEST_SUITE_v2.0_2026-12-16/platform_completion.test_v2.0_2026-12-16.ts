import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  submitVerifiedReview,
  computeSellerReputation,
  buildVerificationDimensionsFromOrder,
  reportReviewAbuse,
  resolveReviewDispute,
  applyProportionateAccountModeration,
  listModerationLogs,
} from '../src/lib/verifiedReviewsService';
import {
  checkAndRegisterPiIdentityClaim,
  buildDefaultPiIdentitySnapshot,
} from '../src/lib/piIdentityService';
import {
  COMMERCIAL_PLANS_CATALOG,
  getPlanCapabilities,
  canPurchasePlan,
  savePendingPlanPayment,
  getPendingPlanPayment,
} from '../src/lib/commercialPlansService';
import { runMerchantAi } from '../server/merchantAi';
import { runAiAssist } from '../server/aiAssist';
import { handleWorkerRequest } from '../worker';
import { compareOffers, normalizeComparatorOffer } from '../src/lib/universalComparator';
import type { Order } from '../src/types';

function makeOrder(overrides: Partial<Order> = {}): Order {
  const now = new Date().toISOString();
  return {
    id: overrides.id || `ord_${Math.random().toString(36).slice(2, 8)}`,
    itemTitle: 'Trapano brushless 18V',
    buyerUsername: 'mario_buyer',
    sellerUsername: 'bottega_rossi',
    itemPricePi: 25,
    shippingFeePi: 3,
    totalPi: 28,
    status: 'completato_ritirato',
    isKmZeroPickup: false,
    qrPickupCode: 'H2W-TEST-1234',
    qrPickupValidated: true,
    handshakeTxId: 'PI-TX-99887766',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('Modulo 1B — Recensioni verificate, antifrode e zero fallback statici', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('separa rigorosamente le 5 verifiche indipendenti senza implicazioni automatiche', () => {
    const orderPendingDelivery = makeOrder({
      status: 'pagato_in_preparazione',
      qrPickupValidated: false,
      handshakeTxId: 'PI-TX-REAL-111',
    });

    const dims = buildVerificationDimensionsFromOrder(orderPendingDelivery, {
      piIdentityVerified: false,
      comment: '',
      proofSummary: '',
      isDemo: false,
    });

    expect(dims.purchaseVerified.verified).toBe(true);
    expect(dims.paymentVerified.verified).toBe(true);
    expect(dims.deliveryVerified.verified).toBe(false);
    expect(dims.authorIdentityVerified.verified).toBe(false);
    expect(dims.experienceDocumented.verified).toBe(false);
  });

  it('consente 1 recensione per ordine consegnato e blocca pre-consegna, auto-recensioni e duplicati', () => {
    const undelivered = makeOrder({
      id: 'ord_not_delivered',
      status: 'spedito',
      qrPickupValidated: false,
    });
    const resUndelivered = submitVerifiedReview({
      order: undelivered,
      rating: 5,
      comment: 'Ottimo',
      buyerUid: 'uid_buyer',
      buyerUsername: 'mario_buyer',
    });
    expect(resUndelivered.ok).toBe(false);

    const selfOrder = makeOrder({
      id: 'ord_self',
      buyerUsername: 'bottega_rossi',
      sellerUsername: 'bottega_rossi',
    });
    const resSelf = submitVerifiedReview({
      order: selfOrder,
      rating: 5,
      buyerUid: 'uid_same',
      buyerUsername: 'bottega_rossi',
      sellerUid: 'uid_same',
    });
    expect(resSelf.ok).toBe(false);
    expect(resSelf.fraudFlags).toContain('SELF_REVIEW_ATTEMPT');

    const delivered = makeOrder({ id: 'ord_valid_1' });
    const first = submitVerifiedReview({
      order: delivered,
      rating: 4,
      comment: 'Consegna puntuale e imballo integro.',
      buyerUid: 'uid_buyer',
      buyerUsername: 'mario_buyer',
      piIdentityVerified: true,
    });
    expect(first.ok).toBe(true);
    expect(first.review?.rating).toBe(4);

    const duplicate = submitVerifiedReview({
      order: delivered,
      rating: 5,
      comment: 'Secondo tentativo sullo stesso ordine',
      buyerUid: 'uid_buyer',
      buyerUsername: 'mario_buyer',
    });
    expect(duplicate.ok).toBe(false);
    expect(duplicate.fraudFlags).toContain('DUPLICATE_ORDER_REVIEW');
  });

  it('esclude recensioni demo dal calcolo reale e restituisce averageStars = null se 0 recensioni', () => {
    const emptyRep = computeSellerReputation('venditore_nuovo');
    expect(emptyRep.totalReviews).toBe(0);
    expect(emptyRep.averageStars).toBeNull();

    const demoOrder = makeOrder({ id: 'ord_demo_99', sellerUsername: 'venditore_reale' });
    submitVerifiedReview({
      order: demoOrder,
      rating: 5,
      comment: 'Recensione dimostrativa isolata',
      buyerUid: 'uid_demo',
      buyerUsername: 'tester',
      isDemo: true,
    });
    const repAfterDemo = computeSellerReputation('venditore_reale');
    expect(repAfterDemo.totalReviews).toBe(0);
    expect(repAfterDemo.averageStars).toBeNull();

    const realOrder = makeOrder({ id: 'ord_real_100', sellerUsername: 'venditore_reale' });
    submitVerifiedReview({
      order: realOrder,
      rating: 3,
      comment: 'Qualità discreta conforme alla descrizione.',
      buyerUid: 'uid_real',
      buyerUsername: 'acquirente_vero',
      isDemo: false,
    });
    const repReal = computeSellerReputation('venditore_reale');
    expect(repReal.totalReviews).toBe(1);
    expect(repReal.averageStars).toBe(3);
    expect(repReal.distribution[3]).toBe(1);
  });

  it('blocca rimozioni per interesse commerciale (Art. 3) e sospensioni senza prove verificate', () => {
    const order = makeOrder({ id: 'ord_disp_1', sellerUsername: 'negozio_alpha' });
    const created = submitVerifiedReview({
      order,
      rating: 2,
      comment: 'Accessorio mancante nella confezione.',
      buyerUid: 'uid_b1',
      buyerUsername: 'cliente_reale',
    });
    expect(created.ok).toBe(true);

    const disputeRes = reportReviewAbuse({
      reviewId: created.review!.id,
      actorUid: 'uid_seller',
      actorUsername: 'negozio_alpha',
      type: 'seller_appeal',
      reason: 'Richiesta rimozione per sponsorizzazione attiva',
    });
    expect(disputeRes.ok).toBe(true);

    const commercialBlock = resolveReviewDispute({
      disputeId: disputeRes.dispute!.id,
      actorUid: 'mod_1',
      actorUsername: 'moderator',
      decision: 'sospendi_abuso',
      hasVerifiedAbuseProof: true,
      isCommercialRequest: true,
      resolutionNote: 'Tentativo di pressione commerciale',
    });
    expect(commercialBlock.ok).toBe(false);
    expect(listModerationLogs().some((l) => l.commercialPressureBlocked === true)).toBe(true);

    const modNoProof = applyProportionateAccountModeration({
      accountKey: 'cliente_reale',
      actorUid: 'mod_1',
      actorUsername: 'moderator',
      requestedStatus: 'sospeso_abuso_verificato',
      hasVerifiedViolation: false,
      justification: 'Segnalazione singola non verificata',
    });
    expect(modNoProof.ok).toBe(false);
    expect(modNoProof.status).toBe('attivo');
  });

  it('assenza totale di punteggi statici fallback 4.9 / 5.0 nei componenti marketplace/profilo', () => {
    const filesToCheck = [
      'src/components/have2want/ProfileWalletModal.tsx',
      'src/components/have2want/ListingDetailModal.tsx',
      'src/components/have2want/MerchantDetailModal.tsx',
      'src/lib/AuthContext.jsx',
      'src/App.jsx',
      'src/components/have2want/MapView3DContainer.jsx',
      'src/lib/geoPrivacy.js',
      'src/components/CreateListingModal.tsx',
      'src/components/have2want/BusinessSponsorModal.jsx',
    ];
    for (const rel of filesToCheck) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf-8');
      expect(content).not.toMatch(/\?\?\s*4\.9/);
      expect(content).not.toContain('trust_rating: 4.9');
      expect(content).not.toContain('reputation: 4.9');
      expect(content).not.toContain('reputation: 5.0');
    }
  });
});

describe('Modulo 2 — Identità Pi Network, KYC onesto e isolamento demo', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('mantiene default di anteprima separato da identità e KYC verificati', () => {
    const def = buildDefaultPiIdentitySnapshot('@ospite');
    expect(def.piAccountAuthenticated).toBe(false);
    expect(def.kycAttestationStatus).toBe('non_verificato_preview');
    expect(def.isDemoSession).toBe(true);
  });

  it('rileva conflitti di duplicazione username su Pi UID differenti', () => {
    const first = checkAndRegisterPiIdentityClaim({
      piUid: 'pi_uid_alpha_111',
      username: '@PioneerMario',
      isDemoSession: false,
    });
    expect(first.duplicateDetected).toBe(false);

    const conflict = checkAndRegisterPiIdentityClaim({
      piUid: 'pi_uid_beta_222',
      username: 'pioneermario',
      isDemoSession: false,
    });
    expect(conflict.duplicateDetected).toBe(true);
  });

  it('POST /api/pi/identity su Worker richiede Bearer token Pi autentico (401 se assente)', async () => {
    const res = await handleWorkerRequest(
      new Request('https://test.example/api/pi/identity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }),
      {}
    );
    expect(res.status).toBe(401);
  });
});

describe('Modulo 4 — Piani commerciali BASE (5 π), VIP (25 π), PREMIUM (50 π)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('definisce esattamente i 3 piani BASE 5 π, VIP 25 π, PREMIUM 50 π e la matrice funzioni', () => {
    expect(COMMERCIAL_PLANS_CATALOG.BASE.pricePi).toBe(5);
    expect(COMMERCIAL_PLANS_CATALOG.VIP.pricePi).toBe(25);
    expect(COMMERCIAL_PLANS_CATALOG.PREMIUM.pricePi).toBe(50);

    expect(getPlanCapabilities('FREE').hasSearchAndView).toBe(false);
    expect(getPlanCapabilities('BASE').hasSearchAndView).toBe(true);
    expect(getPlanCapabilities('BASE').hasComparisonAndQP).toBe(false);
    expect(getPlanCapabilities('VIP').hasComparisonAndQP).toBe(true);
    expect(getPlanCapabilities('VIP').hasDeepPremiumAudit).toBe(false);
    expect(getPlanCapabilities('PREMIUM').hasDeepPremiumAudit).toBe(true);
  });

  it('blocca acquisti duplicati e downgrade', () => {
    expect(canPurchasePlan('VIP', 'VIP').allowed).toBe(false);
    expect(canPurchasePlan('VIP', 'BASE').allowed).toBe(false);
    expect(canPurchasePlan('VIP', 'PREMIUM').allowed).toBe(true);
  });

  it('salva e legge stato transazione interrotta per recupero', () => {
    savePendingPlanPayment({
      planId: 'VIP',
      amountPi: 25,
      paymentId: 'pay_interrupted_1',
      txid: 'tx_1',
      userUid: 'u1',
      username: 'pioneer1',
      createdAt: new Date().toISOString(),
    });
    const pending = getPendingPlanPayment();
    expect(pending?.planId).toBe('VIP');
    expect(pending?.paymentId).toBe('pay_interrupted_1');
  });

  it('POST /api/pi/plans/verify su Worker richiede auth (401), valida importo/piano (400) e fallisce closed senza PI_API_KEY (503)', async () => {
    const unauthRes = await handleWorkerRequest(
      new Request('https://test.example/api/pi/plans/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planId: 'VIP',
          expectedAmountPi: 5,
          paymentId: 'pay_fake_1234',
          txid: 'tx_fake_1234',
        }),
      }),
      { PI_API_KEY: 'configured_test_key' }
    );
    expect(unauthRes.status).toBe(401);

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.endsWith('/v2/me')) {
        return new Response(JSON.stringify({ uid: 'pi_uid_plan_test', username: 'pioneer1' }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });

    try {
      const mismatchRes = await handleWorkerRequest(
        new Request('https://test.example/api/pi/plans/verify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer valid_pi_token',
          },
          body: JSON.stringify({
            planId: 'VIP',
            expectedAmountPi: 5,
            paymentId: 'pay_fake_1234',
            txid: 'tx_fake_1234',
          }),
        }),
        { PI_API_KEY: 'configured_test_key' }
      );
      expect(mismatchRes.status).toBe(400);

      const noKeyRes = await handleWorkerRequest(
        new Request('https://test.example/api/pi/plans/verify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer valid_pi_token',
          },
          body: JSON.stringify({
            planId: 'VIP',
            expectedAmountPi: 25,
            paymentId: 'pay_123456',
            txid: 'tx_123456',
          }),
        }),
        {}
      );
      expect(noKeyRes.status).toBe(503);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});

describe('Modulo 3 & 5 & 6 — Commerciante AI bilanciato, TrackTrick reale & Neutralità sponsor', () => {
  it('Commerciante AI include drawbacksOrRisks e transparencyNotices senza favorire il commerciante', async () => {
    const res = await runMerchantAi(
      {
        title: 'Olio artigianale',
        description: 'Olio extra vergine di oliva.',
      },
      { channel: 'KM0' },
      {}
    );
    expect(res.drawbacksOrRisks.length).toBeGreaterThan(0);
    expect(res.transparencyNotices.length).toBeGreaterThan(0);
    expect(res.transparencyNotices.join(' ')).toContain('non privilegia il venditore nel comparatore');
  });

  it('TrackTrick integra offerte comparatore, dati mancanti e recensioni verificate reali dal contesto', async () => {
    const res = await runAiAssist(
      {
        targetSection: 'TRACKTRICK',
        textPrompt: 'Trapano elettrico 18V',
        context: {
          matchedOffersCount: 3,
          lowestTotalPi: 19.5,
          missingDataCount: 2,
          verifiedReviewTotal: 4,
          verifiedReviewAverage: 4.25,
        },
      },
      {}
    );
    expect(res.success).toBe(true);
    expect(res.analysis?.trueCost.points.join(' ')).toContain('19.50');
    expect(res.analysis?.trick.points.join(' ')).toContain('2');
    expect(res.analysis?.certified.points.join(' ')).toContain('4.3');
  });

  it('la pubblicità/sponsorizzazione non altera mai ordine né punteggi del Comparatore Universale', () => {
    const sponsored = normalizeComparatorOffer({
      id: 'off_sponsored',
      title: 'Caffè macinato 250g',
      channel: 'CATALOGO_PARTNER',
      sourceName: 'Partner A',
      condition: 'Nuovo',
      pricePi: 8,
      shippingPi: 2,
      shippingKnown: true,
      warranty: 'Garanzia legale',
      commercialTerms: 'Standard',
      isSponsored: true,
      specifications: { Tostatura: 'Media' },
    });
    const organicBetter = normalizeComparatorOffer({
      id: 'off_organic',
      title: 'Caffè macinato 250g',
      channel: 'KM0',
      sourceName: 'Bottega Km0',
      condition: 'Nuovo',
      pricePi: 5,
      shippingPi: 0,
      shippingKnown: true,
      warranty: 'Garanzia legale 24 mesi',
      commercialTerms: 'Ritiro o spedizione tracciata',
      isSponsored: false,
      specifications: { Tostatura: 'Media', Certificazioni: 'Torrefazione locale' },
    });

    const cmp = compareOffers({
      offers: [sponsored, organicBetter],
      query: '',
      criterion: 'miglior_rapporto_qp',
    });
    expect(cmp.results.length).toBeGreaterThanOrEqual(2);
    expect(cmp.results[0].offer.id).toBe('off_organic');
  });
});

describe('Modulo 7 — Security Rules e Blueprint allineati', () => {
  it('include tutte le 6 nuove collezioni in firestore.rules e firebase-blueprint.json', () => {
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    const blueprint = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf-8')
    );

    for (const col of [
      'verified_reviews',
      'review_disputes',
      'moderation_logs',
      'pi_identities',
      'user_entitlements',
      'plan_purchases',
    ]) {
      expect(rules).toContain(`match /${col}/`);
    }

    for (const bpPath of [
      '/verified_reviews/{reviewId}',
      '/review_disputes/{disputeId}',
      '/moderation_logs/{logId}',
      '/pi_identities/{uid}',
      '/user_entitlements/{uid}',
      '/plan_purchases/{purchaseId}',
    ]) {
      expect(blueprint.firestore).toHaveProperty(bpPath);
    }
  });
});
