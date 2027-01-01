import { describe, expect, it, afterEach } from 'vitest';
import { listCountries, getCountryPricing } from '../server/pricing/core';
import {
  TON_DENYLIST,
  getCurrencyCatalog,
  resetCurrencyCatalogCacheForTests,
} from '../server/pricing/currencyCatalog';
import {
  PiPriceUnavailableError,
  getPiPrice,
  resetPiPriceCacheForTests,
  setPiPriceCacheForTests,
} from '../server/pricing/coingecko';
import {
  computePricingQuote,
  createPriceLock,
  InMemoryPriceLockStore,
  PriceLockError,
} from '../server/pricing/priceLock';
import { WORLD_COUNTRIES } from '../src/lib/worldAtlas';

afterEach(() => {
  resetCurrencyCatalogCacheForTests();
  resetPiPriceCacheForTests();
});

describe('International pricing catalog (249 ISO 3166-1)', () => {
  it('contains exactly 249 unique ISO 3166-1 alpha-2 entries', () => {
    const countries = listCountries();
    expect(countries).toHaveLength(249);
    const codes = new Set(countries.map((c) => c.alpha2));
    expect(codes.size).toBe(249);
  });

  it('preserves exact non-default I overrides and AQ fallback', () => {
    expect(getCountryPricing('BR')?.I).toBe(0.6);
    expect(getCountryPricing('DE')?.I).toBe(1.1);
    expect(getCountryPricing('ES')?.I).toBe(0.95);
    expect(getCountryPricing('GB')?.I).toBe(1.05);
    expect(getCountryPricing('IN')?.I).toBe(0.5);
    expect(getCountryPricing('JP')?.I).toBe(1.05);
    expect(getCountryPricing('IT')?.I).toBe(1.0);
    expect(getCountryPricing('AQ')?.currency).toBeNull();
    expect(getCountryPricing('AQ')?.currencyNote).toMatch(/fallback USD/i);
  });

  it('excludes TON / TONCOIN from currency catalog and groups by type', async () => {
    const mockFetch = async () => ({
      ok: true,
      status: 200,
      json: async () => [
        { iso_code: 'EUR', name: 'Euro', symbol: '€', type: 'currency' },
        { iso_code: 'BTC', name: 'Bitcoin', symbol: '₿', type: 'crypto' },
        { iso_code: 'XAU', name: 'Gold', symbol: 'XAU', type: 'metal' },
        { iso_code: 'TON', name: 'Toncoin', symbol: 'TON', type: 'crypto' },
        { iso_code: 'TONCOIN', name: 'Toncoin', symbol: 'TON', type: 'crypto' },
      ],
    });
    const catalog = await getCurrencyCatalog(mockFetch);
    expect(catalog.counts).toEqual({ currency: 1, crypto: 1, metal: 1 });
    expect(catalog.excluded.sort()).toEqual(['TON', 'TONCOIN']);
    for (const denied of TON_DENYLIST) {
      expect(catalog.currencies.crypto.some((c) => c.code === denied)).toBe(false);
    }
  });

  it('coingecko client serves fresh/stale cache and fails closed past stale window', async () => {
    const failingFetch = async () => {
      throw new Error('network down');
    };
    await expect(getPiPrice(failingFetch)).rejects.toBeInstanceOf(PiPriceUnavailableError);

    setPiPriceCacheForTests(0.75, 0.7, 2 * 60 * 1000);
    const staleQuote = await getPiPrice(failingFetch);
    expect(staleQuote.usd).toBe(0.75);
    expect(staleQuote.isStale).toBe(true);

    setPiPriceCacheForTests(0.75, 0.7, 11 * 60 * 1000);
    await expect(getPiPrice(failingFetch)).rejects.toBeInstanceOf(PiPriceUnavailableError);
  });

  it('worldAtlas contains 53 unique dependent territories including AQ and SJ', () => {
    const territories = WORLD_COUNTRIES.filter((c) => c.territory === true);
    expect(territories).toHaveLength(53);
    const allCodes = WORLD_COUNTRIES.map((c) => c.code);
    expect(new Set(allCodes).size).toBe(allCodes.length);
    expect(WORLD_COUNTRIES.find((c) => c.code === 'AQ')?.continent).toBe('Antartide');
    expect(WORLD_COUNTRIES.find((c) => c.code === 'SJ')?.timezone).toBe('Arctic/Longyearbyen');
  });

  it('computePricingQuote computes -50% discounted Pi and local FX equivalent, while createPriceLock remains fail-closed without HMAC secret', async () => {
    const quote = await computePricingQuote(
      { countryCode: 'IT', durationDays: 7 },
      {
        getPiPrice: async () => ({
          usd: 0.5,
          eur: 0.46,
          source: 'coingecko-test',
          fetchedAt: '2026-12-20T00:00:00.000Z',
          isStale: false,
        }),
        getFx: async (currency) => ({
          ok: true,
          currency,
          rate: 0.92,
          rateDate: '2026-12-20',
          source: 'frankfurter-test',
          isStale: false,
        }),
      }
    );

    expect(quote.countryCode).toBe('IT');
    expect(quote.discountPercent).toBe(50);
    expect(quote.launchCoefficient).toBe(0.5);
    expect(quote.fullAmountPi).toBeGreaterThan(quote.discountedAmountPi);
    expect(quote.discountedAmountPi).toBeCloseTo(quote.fullAmountPi * 0.5, 4);
    expect(quote.localEquivalent?.currency).toBe('EUR');
    expect(quote.localEquivalent?.amount).toBeGreaterThan(0);

    await expect(
      createPriceLock(
        { countryCode: 'IT', durationDays: 7 },
        {
          secret: '',
          store: new InMemoryPriceLockStore(),
          getPiPrice: async () => ({
            usd: 0.5,
            eur: 0.46,
            source: 'coingecko-test',
            fetchedAt: '2026-12-20T00:00:00.000Z',
            isStale: false,
          }),
        }
      )
    ).rejects.toMatchObject({ status: 503, code: 'secret-not-configured' } satisfies Partial<PriceLockError>);
  });
});
