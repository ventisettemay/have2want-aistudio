import { describe, expect, it } from 'vitest';
import {
  canDisplayAsVerified,
  getKycStatus,
  resolveDataOrigin,
} from '../src/lib/dataOrigin';
import {
  canReviewOrder,
  countVerifiedLevels,
  deriveVerification,
  summarizeReviews,
  validateDispute,
  validateReviewInput,
  type OrderReview,
} from '../src/lib/reviewsService';
import {
  comparePrices,
  computeUnitPrice,
  normalizeUnit,
  parseQuantity,
} from '../src/lib/priceComparator';

describe('dataOrigin & KYC verification rules', () => {
  it('never marks demo records or undated flags as verified', () => {
    expect(resolveDataOrigin(undefined)).toBe('demo');
    expect(canDisplayAsVerified({ isKYCVerified: true })).toBe(false);
    expect(getKycStatus({ isDemo: true, kycVerifiedAt: '2026-12-10T00:00:00Z' }).verified).toBe(false);
    expect(getKycStatus({ dataOrigin: 'real', isKYCVerified: true }).verified).toBe(false);
    expect(getKycStatus({ dataOrigin: 'real', kycVerifiedAt: '2026-12-10T00:00:00Z' }).verified).toBe(true);
  });
});

describe('reviewsService pure validation & summary', () => {
  it('validates rating range and allows review only by buyer after delivery', () => {
    expect(validateReviewInput({ orderId: 'o1', rating: 0 }).ok).toBe(false);
    expect(validateReviewInput({ orderId: 'o1', rating: 5, comment: 'Ottimo' }).ok).toBe(true);

    expect(canReviewOrder({ buyerUid: 'b1', sellerUid: 's1', status: 'pending' }, 'b1').ok).toBe(false);
    expect(canReviewOrder({ buyerUid: 'b1', sellerUid: 's1', status: 'delivered' }, 'other').ok).toBe(false);
    expect(canReviewOrder({ buyerUid: 'b1', sellerUid: 's1', status: 'delivered' }, 'b1')).toEqual({
      ok: true,
      sellerUid: 's1',
    });
  });

  it('derives verification levels, validates disputes, and excludes suspended reviews from average', () => {
    const verification = deriveVerification(
      { buyerUid: 'b1', sellerUid: 's1', status: 'delivered', paymentTxId: 'tx_123' },
      { identityVerified: true }
    );
    expect(countVerifiedLevels(verification)).toBe(5);

    expect(validateDispute({ reviewId: 'r1', reporterUid: 'u1', reason: 'breve' }).ok).toBe(false);
    expect(validateDispute({ reviewId: 'r1', reporterUid: 'u1', reason: 'Recensione non attinente' }).ok).toBe(true);

    const reviews: OrderReview[] = [
      { id: '1', orderId: '1', buyerUid: 'b', sellerUid: 's', rating: 5, comment: '' },
      { id: '2', orderId: '2', buyerUid: 'b', sellerUid: 's', rating: 3, comment: '' },
      { id: '3', orderId: '3', buyerUid: 'b', sellerUid: 's', rating: 1, comment: '', status: 'suspended' },
    ];
    expect(summarizeReviews(reviews)).toEqual({
      count: 2,
      average: 4,
      distribution: { 1: 0, 2: 0, 3: 1, 4: 0, 5: 1 },
    });
  });
});

describe('priceComparator normalization & comparison', () => {
  it('normalizes units, parses quantities, and computes unit price', () => {
    expect(normalizeUnit('litri')).toBe('L');
    expect(normalizeUnit('grammi')).toBe('g');
    expect(parseQuantity('2,5 kg')).toEqual({ quantity: 2.5, unit: 'kg' });
    expect(computeUnitPrice(10, 4)).toBe(2.5);
    expect(computeUnitPrice(10, 0)).toBeNull();
  });

  it('identifies best offer and spread for homogeneous units and blocks mixed-unit ranking', () => {
    const homogeneous = comparePrices({
      query: 'Olio EVO',
      listings: [{ id: 'p1', title: 'Olio EVO 1L', price: 12, currency: 'EUR', quantity: '1 L' }],
      km0Products: [{ id: 'k1', name: 'Olio EVO 1L', price: 10, currency: 'EUR', quantity: '1 L' }],
    });
    expect(homogeneous.comparable).toBe(true);
    expect(homogeneous.offers).toHaveLength(2);
    expect(homogeneous.best?.source).toBe('KM0');
    expect(homogeneous.best?.unitPrice).toBe(10);
    expect(homogeneous.spreadPct).toBe(20);

    const mixedUnits = comparePrices({
      query: 'Olio EVO',
      listings: [{ id: 'p1', title: 'Olio EVO 1L', price: 12, currency: 'EUR', quantity: '1 L' }],
      km0Products: [{ id: 'k1', name: 'Olio EVO 1L', price: 10, currency: 'EUR', quantity: '1 L' }],
      externalResults: [{ id: 'e1', title: 'Olio EVO 1L', price: 14, currency: 'EUR' }],
    });
    expect(mixedUnits.offers).toHaveLength(3);
    expect(mixedUnits.comparable).toBe(false);
    expect(mixedUnits.best).toBeNull();
  });
});
