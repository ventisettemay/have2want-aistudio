import { describe, it, expect, beforeEach } from 'vitest';
import {
  getUsdToCurrency,
  resetFxCacheForTests,
  type FetchLike,
} from '../server/pricing/frankfurter';
import {
  getCachedPiMarketData,
  calculateRealPiEquivalent,
} from '../src/lib/piRealPriceService';
import {
  getDefaultTerritoryCoordinates,
  setDefaultTerritoryCoordinates,
  calculateMunicipalityCentroid,
  applyGeoPrivacy,
} from '../src/lib/geoPrivacy';

describe('Forex Central Bank Exchange & Pi Multi-Tier Pricing', () => {
  beforeEach(() => {
    localStorage.clear();
    resetFxCacheForTests();
  });

  it('dovrebbe caricare correttamente i tassi BCE reali da Frankfurter API v2 senza stimare valute non coperte', async () => {
    const mockFetch: FetchLike = async () => ({
      ok: true,
      status: 200,
      json: async () => [
        { quote: 'EUR', rate: 0.92, date: '2026-12-19' },
        { quote: 'GBP', rate: 0.79, date: '2026-12-19' },
        { quote: 'JPY', rate: 156.4, date: '2026-12-19' },
      ],
    });

    const eur = await getUsdToCurrency('EUR', mockFetch);
    expect(eur.ok).toBe(true);
    if (eur.ok) {
      expect(eur.rate).toBeCloseTo(0.92, 4);
      expect(eur.rateDate).toBe('2026-12-19');
      expect(eur.source).toBe('frankfurter-v2:BCE');
    }

    const jpy = await getUsdToCurrency('JPY', mockFetch);
    expect(jpy.ok).toBe(true);
    if (jpy.ok) {
      expect(jpy.rate).toBeGreaterThan(100);
    }

    const usd = await getUsdToCurrency('USD', mockFetch);
    expect(usd.ok).toBe(true);
    if (usd.ok) {
      expect(usd.rate).toBe(1);
    }

    const uncovered = await getUsdToCurrency('XYZ', mockFetch);
    expect(uncovered.ok).toBe(false);
  });

  it('dovrebbe segnalare errore esplicito se Frankfurter non è raggiungibile senza inventare tassi', async () => {
    const offlineFetch: FetchLike = async () => {
      throw new Error('offline');
    };
    const res = await getUsdToCurrency('EUR', offlineFetch);
    expect(res.ok).toBe(false);
    expect('reason' in res).toBe(true);
    if ('reason' in res) {
      expect(res.reason).toContain('frankfurter-unavailable');
    }
  });

  it('dovrebbe gestire la valutazione reale Pi Network basata su CoinMarketCap e CoinGecko', () => {
    const market = getCachedPiMarketData();
    expect(market.marketPrice.priceUsd).toBeCloseTo(0.0751, 3);
    expect(market.marketPrice.priceEur).toBeCloseTo(0.0674, 3);
    expect(market.externalMarketIOU.pair).toContain('PI / USDT');

    // Calcolo equivalente a tasso reale CoinMarketCap (10 EUR a ~0.0674 EUR/Pi = ~148 Pi)
    const cmcEq = calculateRealPiEquivalent(10, 'EUR');
    expect(cmcEq.piAmount).toBeGreaterThan(140);
    expect(cmcEq.piAmount).toBeLessThan(155);
    expect(cmcEq.modeLabel).toContain('CoinMarketCap');
  });

  it('dovrebbe risolvere le coordinate territoriali dinamiche senza vincoli forzati su una singola città', () => {
    const defaultCoords = getDefaultTerritoryCoordinates();
    expect(defaultCoords.lat).toBeDefined();
    expect(defaultCoords.lng).toBeDefined();

    // Impostazione di un territorio internazionale (es. Parigi)
    setDefaultTerritoryCoordinates(48.8566, 2.3522, 'Parigi (Francia)');
    const updated = getDefaultTerritoryCoordinates();
    expect(updated.lat).toBe(48.8566);
    expect(updated.lng).toBe(2.3522);

    // Calcolo centroide per città internazionale
    const centroid = calculateMunicipalityCentroid('Paris');
    expect(centroid.lat).toBeCloseTo(48.8566, 1);
    expect(centroid.lng).toBeCloseTo(2.3522, 1);
    expect(centroid.radiusKm).toBeGreaterThan(0);
  });

  it('dovrebbe applicare correttamente la modalità discreta con tutela della privacy geografica', () => {
    const listing = {
      id: 'item-international-1',
      title: 'Chitarra Acustica',
      city: 'Madrid',
      exact_lat: 40.4168,
      exact_lng: -3.7038,
      privacy_mode_active: true,
    };

    const displayCoords = applyGeoPrivacy(listing, true);
    expect(displayCoords.isMasked).toBe(true);
    expect(displayCoords.mode).toBe('DISCRETA');
    expect(displayCoords.radiusKm).toBeGreaterThan(0);
  });
});
