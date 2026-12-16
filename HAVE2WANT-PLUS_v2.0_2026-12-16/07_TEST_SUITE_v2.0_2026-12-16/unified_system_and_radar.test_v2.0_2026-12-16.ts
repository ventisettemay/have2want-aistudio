import { describe, it, expect } from 'vitest';
import {
  getPioneerRewardsState,
  savePioneerRewardsState,
  addMerchantPiCredit,
  spendMerchantPiBalance,
  creditPiReward,
} from '../src/lib/communityRewardsService';
import { processChatInteractionBilling } from '../src/lib/geoPrivacy';
import { resolvePiSandboxMode, initPiSdk } from '../src/lib/piSdkService';
import {
  latLngToMercatorTileFrac,
  equirectangularYToMercatorY,
  composeRainViewerGlobeCanvas,
} from '../src/lib/rainViewerGlobeLayer';
import { classifyMerchantPin } from '../src/lib/merchantPinClassifier';

describe('Sistema Unificato Saldi Pi Coin, Sandbox Pi, Radar RainViewer & Pin Esercenti', () => {
  it('Sincronizza in modo sincrono addebiti esercente e Quota X 0.25 π in Pi Coin', async () => {
    const state = getPioneerRewardsState();
    state.piBalance = 0.4;
    state.merchantPiBalance = 0;
    savePioneerRewardsState(state);

    const updatedMerchant = addMerchantPiCredit(50);
    expect(updatedMerchant).toBe(50);

    const ok = spendMerchantPiBalance(20, 'Test Abbonamento Giornaliero');
    expect(ok.success).toBe(true);
    expect(ok.newMerchantBalance).toBe(30);

    const fail = spendMerchantPiBalance(100, 'Test Abbonamento Mensile');
    expect(fail.success).toBe(false);
    expect(fail.newMerchantBalance).toBe(30);

    const chatRes = await processChatInteractionBilling('user_pioneer_001');
    expect(chatRes.success).toBe(true);
    expect(chatRes.newBalance).toBeCloseTo(0.15, 5);

    const chatFail = await processChatInteractionBilling('user_pioneer_001');
    expect(chatFail.success).toBe(false);
    expect(chatFail.piRemaining).toBeCloseTo(0.15, 5);

    const adj = creditPiReward('REAL_LISTING_BASIC', 'Bonus test Pi');
    expect(adj.success).toBe(true);
    expect(adj.newBalancePi).toBeCloseTo(0.21, 5);
  });

  it('Rimuove il blocco sandbox: true fisso e risolve sandbox dinamicamente', () => {
    expect(resolvePiSandboxMode()).toBe(false);
    expect(resolvePiSandboxMode(true)).toBe(true);
    expect(resolvePiSandboxMode(false)).toBe(false);

    const capturedInitOpts: Array<{ version: string; sandbox?: boolean }> = [];
    (window as any).Pi = {
      init: (opts: { version: string; sandbox?: boolean }) => {
        capturedInitOpts.push(opts);
      },
    };
    const defaultInit = initPiSdk();
    expect(defaultInit).toBe(true);
    expect(capturedInitOpts[0]?.sandbox).toBe(false);

    const explicitSandboxInit = initPiSdk(true);
    expect(explicitSandboxInit).toBe(true);
    expect(capturedInitOpts[1]?.sandbox).toBe(true);
    delete (window as any).Pi;
  });

  it('Proietta correttamente coordinate lat/lng su griglia Web Mercator per RainViewer', async () => {
    const center = latLngToMercatorTileFrac(0, 0, 2);
    expect(center.x).toBeCloseTo(2, 4);
    expect(center.y).toBeCloseTo(2, 4);

    const midY = equirectangularYToMercatorY(256, 512, 2);
    expect(midY).toBeCloseTo(2, 4);

    const fakeCanvas = document.createElement('canvas');
    fakeCanvas.width = 1024;
    fakeCanvas.height = 512;
    const composed = await composeRainViewerGlobeCanvas(fakeCanvas, {
      host: 'https://tilecache.rainviewer.com',
      pastFrames: [],
      nowcastFrames: [],
      satelliteFrames: [],
      source: 'RainViewer Test',
    });
    expect(composed.source).toBe('RainViewer Test');
    expect(composed.tilesLoaded).toBe(0);
  });

  it('Distingue nettamente i 3 stati Pin: PI_ACCEPTED, AD_ONLY, DOUBLE_RING', () => {
    const piOnly = classifyMerchantPin({ piAccepted: true, hasAd: false, promo: '' });
    expect(piOnly.type).toBe('PI_ACCEPTED');
    expect(piOnly.primaryColor).toBe('#8b5cf6');

    const adOnly = classifyMerchantPin({ piAccepted: false, hasAd: true, promo: 'Volantino offerta' });
    expect(adOnly.type).toBe('AD_ONLY');
    expect(adOnly.primaryColor).toBe('#ffd700');

    const doubleRing = classifyMerchantPin({ piAccepted: true, hasAd: true, promo: 'Sconto Pi' });
    expect(doubleRing.type).toBe('DOUBLE_RING');
    expect(doubleRing.outerRingColor).toBe('#ffd700');
    expect(doubleRing.innerRingColor).toBe('#8b5cf6');
  });
});
