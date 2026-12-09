import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  HOME_HORIZONTAL_INDEX,
  HORIZONTAL_PAGES,
  VERTICAL_GLOBE_LEVELS,
  isHomeHorizontalPosition,
  wrapHorizontalIndex,
  clampHorizontalIndex,
  stepHorizontalPosition,
  clampVerticalLevel,
  getHorizontalPage,
  getHorizontalPageOrNull,
  getVerticalLevelDef,
  resolveSatelliteToInvertedT,
  isSafeCoordinates,
  extractSafeCoords,
  resolveSafeGeoContext,
  detectBrowserCountry,
  classifySwipeDirection,
  resolveViewportSwipe,
} from '../src/lib/invertedTNavigation';
import { CONFIRMED_SATELLITES } from '../src/lib/confirmedSatellites';

describe('HAVE2WANT PLUS — Inverted-T (⊥) Option 1 Navigation Architecture', () => {
  it('excludes HOME from HORIZONTAL_PAGES and defines exact 11 circular lateral pages (0..10) with supply_compare at index 6 (position 7)', () => {
    expect(HORIZONTAL_PAGES).toHaveLength(11);
    expect(HOME_HORIZONTAL_INDEX).toBeNull();
    expect(isHomeHorizontalPosition(HOME_HORIZONTAL_INDEX)).toBe(true);
    expect(getHorizontalPageOrNull(HOME_HORIZONTAL_INDEX)).toBeNull();

    const expectedOrder = [
      'soccorso',
      'vetrina_pin',
      'pubblicita',
      'defiance',
      'chat',
      'marketplace',
      'supply_compare',
      'market_esterni',
      'km0',
      'actionflow',
      'profilo',
    ];
    expect(HORIZONTAL_PAGES.map((p) => p.id)).toEqual(expectedOrder);
    expect(HORIZONTAL_PAGES[5].id).toBe('marketplace');
    expect(HORIZONTAL_PAGES[6].id).toBe('supply_compare');
    expect(HORIZONTAL_PAGES[7].id).toBe('market_esterni');
  });

  it('rotates circularly modulo 11 across lateral pages (0 <-> 10) and preserves 4 vertical globe levels', () => {
    expect(VERTICAL_GLOBE_LEVELS).toHaveLength(4);
    expect(VERTICAL_GLOBE_LEVELS.map((l) => [l.level, l.id])).toEqual([
      [0, 'HOME'],
      [1, 'GEOPOLITICO'],
      [2, 'MAPPA'],
      [3, 'METEO'],
    ]);
    expect(clampVerticalLevel(-3)).toBe(0);
    expect(clampVerticalLevel(9)).toBe(3);
    expect(wrapHorizontalIndex(-1)).toBe(10);
    expect(wrapHorizontalIndex(11)).toBe(0);
    expect(wrapHorizontalIndex(12)).toBe(1);
    expect(clampHorizontalIndex(null)).toBeNull();
    expect(clampHorizontalIndex(-1)).toBe(10);
    expect(clampHorizontalIndex(11)).toBe(0);
    expect(stepHorizontalPosition(10, 1)).toBe(0);
    expect(stepHorizontalPosition(0, -1)).toBe(10);
    expect(stepHorizontalPosition(HOME_HORIZONTAL_INDEX, 1)).toBe(5);
    expect(stepHorizontalPosition(HOME_HORIZONTAL_INDEX, -1)).toBe(4);
    expect(getHorizontalPage(6).id).toBe('supply_compare');
    expect(getVerticalLevelDef(3).id).toBe('METEO');
  });

  it('routes all 11 confirmed satellites, Supply Compare, and sub-channels to exact Option 1 Inverted-T positions', () => {
    for (const sat of CONFIRMED_SATELLITES) {
      const route = resolveSatelliteToInvertedT(sat.id);
      if (route.horizontalIndex !== null) {
        expect(route.horizontalIndex).toBeGreaterThanOrEqual(0);
        expect(route.horizontalIndex).toBeLessThanOrEqual(10);
      }
    }

    expect(resolveSatelliteToInvertedT('SOCCORSO_SAT').horizontalIndex).toBe(0);
    expect(resolveSatelliteToInvertedT('PUBLISH_STORE_SAT').horizontalIndex).toBe(1);
    expect(resolveSatelliteToInvertedT('CREATOR_ADS_SAT').horizontalIndex).toBe(2);
    expect(resolveSatelliteToInvertedT('CREATIVE_STUDIO')).toMatchObject({
      horizontalIndex: 2,
      subTab: 'STUDIO',
    });
    expect(resolveSatelliteToInvertedT('DEFIANCE_PULSE_SAT').horizontalIndex).toBe(3);
    expect(resolveSatelliteToInvertedT('VIDEO_CREATOR')).toMatchObject({
      horizontalIndex: 3,
      subTab: 'VIDEO_CREATOR',
    });
    expect(resolveSatelliteToInvertedT('PI_CHAT_SAT').horizontalIndex).toBe(4);
    expect(resolveSatelliteToInvertedT('MAP_SAT')).toMatchObject({
      horizontalIndex: null,
      verticalLevel: 2,
    });
    expect(resolveSatelliteToInvertedT('METEO_SAT')).toMatchObject({
      horizontalIndex: null,
      verticalLevel: 3,
    });
    expect(resolveSatelliteToInvertedT('GLOBAL_MARKET_SAT').horizontalIndex).toBe(5);
    expect(resolveSatelliteToInvertedT('SUPPLY_COMPARE').horizontalIndex).toBe(6);
    expect(resolveSatelliteToInvertedT('EXTERNAL_MARKET_SAT').horizontalIndex).toBe(7);
    expect(resolveSatelliteToInvertedT('KM0_SAT').horizontalIndex).toBe(8);
    expect(resolveSatelliteToInvertedT('ACTIONFLOW_SAT').horizontalIndex).toBe(9);
    expect(resolveSatelliteToInvertedT('PROFILO').horizontalIndex).toBe(10);
  });

  it('guards targetCoords against null, NaN, (0,0), and preserves valid coordinates without Roma fallback', () => {
    expect(isSafeCoordinates(null, undefined)).toBe(false);
    expect(isSafeCoordinates(0, 0)).toBe(false);
    expect(isSafeCoordinates(Number.NaN, 12.4)).toBe(false);
    expect(isSafeCoordinates(45.4642, 9.19)).toBe(true);

    expect(extractSafeCoords({ lat: 0, lng: 0 })).toBeNull();
    expect(extractSafeCoords({ lat: 48.8566, lng: 2.3522 })).toEqual({
      lat: 48.8566,
      lng: 2.3522,
    });

    const emptyCtx = resolveSafeGeoContext({
      targetCoords: null,
      selectedCountry: null,
      identifiedZone: null,
    });
    expect(emptyCtx.coords).toBeNull();
    expect(emptyCtx.label).toBe('Territorio non selezionato');

    const validCtx = resolveSafeGeoContext({
      targetCoords: { lat: 35.6762, lng: 139.6503 },
      selectedCountry: { code: 'JP', name: 'Giappone', capital: 'Tokyo', timezone: 'Asia/Tokyo' },
    });
    expect(validCtx.coords).toEqual({ lat: 35.6762, lng: 139.6503 });
    expect(validCtx.countryCode).toBe('JP');
    expect(validCtx.timezone).toBe('Asia/Tokyo');
  });

  it('classifies swipe directions accurately without triggering on short (<140px) or diagonal noise', () => {
    expect(classifySwipeDirection(-90, 12)).toBeNull();
    expect(classifySwipeDirection(8, -80)).toBeNull();
    expect(classifySwipeDirection(-150, 12)).toBe('LEFT');
    expect(classifySwipeDirection(150, -10)).toBe('RIGHT');
    expect(classifySwipeDirection(8, -150)).toBe('UP');
    expect(classifySwipeDirection(-5, 150)).toBe('DOWN');
    expect(classifySwipeDirection(20, 10)).toBeNull();
    expect(classifySwipeDirection(60, 58)).toBeNull();
  });

  it('navigates vertical levels 0->1->2->3->2->1->0 via swipes >=140px and enters/rotates lateral pages modulo 11', () => {
    const baseInput = {
      dx: 6,
      dy: -150,
      durationMs: 240,
      horizontalIndex: HOME_HORIZONTAL_INDEX,
      verticalLevel: 0 as const,
      isGloboCanvas: true,
      isUrbanoCanvas: false,
      isOtherCanvas: false,
      hitEarth: true,
      inVerticalEdgeBand: false,
      isHorizontalScroller: false,
      meteoOverlayOpen: true,
      meteoScrollTop: 0,
    };

    // Short swipes (<140px) do NOT trigger accidental navigation
    expect(resolveViewportSwipe({ ...baseInput, verticalLevel: 0, dy: -95 })).toEqual({ axis: null });
    expect(resolveViewportSwipe({ ...baseInput, verticalLevel: 1, dy: 120 })).toEqual({ axis: null });
    expect(
      resolveViewportSwipe({ ...baseInput, verticalLevel: 0, dx: -120, dy: 8, hitEarth: false })
    ).toEqual({ axis: null });

    // Vertical swipe up on Earth sphere (Level 0 -> 1)
    expect(resolveViewportSwipe({ ...baseInput, verticalLevel: 0, dy: -150, durationMs: 2800 })).toEqual({
      axis: 'VERTICAL',
      nextVerticalLevel: 1,
      restoreGlobeCamera: true,
    });

    // Horizontal or diagonal drag on Earth sphere does NOT leave HOME
    expect(
      resolveViewportSwipe({ ...baseInput, verticalLevel: 0, dx: -150, dy: 8, hitEarth: true })
    ).toEqual({ axis: null });
    expect(
      resolveViewportSwipe({ ...baseInput, verticalLevel: 0, dx: 105, dy: -125, hitEarth: true })
    ).toEqual({ axis: null });

    // Horizontal swipe in open space outside Earth enters lateral carousel (LEFT -> Marketplace index 5, RIGHT -> Chat index 4)
    expect(
      resolveViewportSwipe({ ...baseInput, verticalLevel: 0, dx: -150, dy: 8, hitEarth: false })
    ).toEqual({
      axis: 'HORIZONTAL',
      nextHorizontalIndex: 5,
      restoreGlobeCamera: true,
    });

    // Lateral wing circular wrap modulo 11 (10 -> 0 and 0 -> 10)
    expect(
      resolveViewportSwipe({
        ...baseInput,
        horizontalIndex: 10,
        isGloboCanvas: false,
        hitEarth: false,
        dx: -150,
        dy: 5,
      })
    ).toEqual({
      axis: 'HORIZONTAL',
      nextHorizontalIndex: 0,
    });
    expect(
      resolveViewportSwipe({
        ...baseInput,
        horizontalIndex: 0,
        isGloboCanvas: false,
        hitEarth: false,
        dx: 150,
        dy: 5,
      })
    ).toEqual({
      axis: 'HORIZONTAL',
      nextHorizontalIndex: 10,
    });

    // Level 1 -> 2 and 1 -> 0
    expect(resolveViewportSwipe({ ...baseInput, verticalLevel: 1, dy: -150 })).toEqual({
      axis: 'VERTICAL',
      nextVerticalLevel: 2,
      restoreGlobeCamera: true,
    });
    expect(resolveViewportSwipe({ ...baseInput, verticalLevel: 1, dy: 150 })).toEqual({
      axis: 'VERTICAL',
      nextVerticalLevel: 0,
      restoreGlobeCamera: true,
    });

    // Level 2 Urbano3D
    expect(
      resolveViewportSwipe({
        ...baseInput,
        verticalLevel: 2,
        isGloboCanvas: false,
        isUrbanoCanvas: true,
        dy: -150,
        durationMs: 620,
        inVerticalEdgeBand: false,
      })
    ).toEqual({ axis: null });
    expect(
      resolveViewportSwipe({
        ...baseInput,
        verticalLevel: 2,
        isGloboCanvas: false,
        isUrbanoCanvas: true,
        dy: -150,
        durationMs: 220,
        inVerticalEdgeBand: false,
      })
    ).toEqual({ axis: 'VERTICAL', nextVerticalLevel: 3 });
    expect(
      resolveViewportSwipe({
        ...baseInput,
        verticalLevel: 2,
        isGloboCanvas: false,
        isUrbanoCanvas: true,
        dy: 150,
        durationMs: 400,
        inVerticalEdgeBand: true,
      })
    ).toEqual({ axis: 'VERTICAL', nextVerticalLevel: 1 });

    // Level 3 Meteo
    expect(
      resolveViewportSwipe({
        ...baseInput,
        verticalLevel: 3,
        isGloboCanvas: false,
        dy: 150,
        meteoOverlayOpen: true,
        meteoScrollTop: 120,
      })
    ).toEqual({ axis: null });
    expect(
      resolveViewportSwipe({
        ...baseInput,
        verticalLevel: 3,
        isGloboCanvas: false,
        dy: 150,
        meteoOverlayOpen: true,
        meteoScrollTop: 0,
      })
    ).toEqual({ axis: 'VERTICAL', nextVerticalLevel: 2, restoreGlobeCamera: true });
    expect(
      resolveViewportSwipe({
        ...baseInput,
        verticalLevel: 3,
        isGloboCanvas: true,
        hitEarth: true,
        dy: 150,
        meteoOverlayOpen: false,
        meteoScrollTop: 0,
      })
    ).toEqual({ axis: 'VERTICAL', nextVerticalLevel: 2, restoreGlobeCamera: true });
  });

  it('detects browser country via timezone/locale fallback cleanly when window is available and returns null in SSR', () => {
    const sampleCountries = [
      { code: 'FR', timezone: 'Europe/Paris', name: 'Francia' },
      { code: 'IT', timezone: 'Europe/Rome', name: 'Italia' },
      { code: 'JP', timezone: 'Asia/Tokyo', name: 'Giappone' },
    ];

    expect(detectBrowserCountry(sampleCountries)).toBeNull();

    const origWindow = globalThis.window;
    const origNavigator = globalThis.navigator;
    const origDateTimeFormat = Intl.DateTimeFormat;
    try {
      Object.defineProperty(globalThis, 'window', { value: {}, configurable: true });
      Object.defineProperty(Intl, 'DateTimeFormat', {
        value: () => ({ resolvedOptions: () => ({ timeZone: 'Europe/Rome' }) }),
        configurable: true,
      });
      expect(detectBrowserCountry(sampleCountries)?.code).toBe('IT');

      Object.defineProperty(Intl, 'DateTimeFormat', {
        value: () => ({ resolvedOptions: () => ({ timeZone: 'Unknown/Zone' }) }),
        configurable: true,
      });
      Object.defineProperty(globalThis, 'navigator', {
        value: { languages: ['fr-FR', 'en-US'], language: 'fr-FR' },
        configurable: true,
      });
      expect(detectBrowserCountry(sampleCountries)?.code).toBe('FR');
    } finally {
      Object.defineProperty(globalThis, 'window', { value: origWindow, configurable: true });
      Object.defineProperty(globalThis, 'navigator', { value: origNavigator, configurable: true });
      Object.defineProperty(Intl, 'DateTimeFormat', { value: origDateTimeFormat, configurable: true });
    }
  });

  it('keeps a single persistent <Globo3D instance and renders all Option 1 structural containers without duplicate modals', () => {
    const mapSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/MapView3DContainer.jsx'),
      'utf8'
    );
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.jsx'), 'utf8');
    const urbanoSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/Urbano3D.jsx'),
      'utf8'
    );

    const globoMounts = mapSrc.match(/<Globo3D\s+listings=/g) || [];
    expect(globoMounts).toHaveLength(1);

    const expectedContainers = [
      'inverted-t-page-soccorso',
      'inverted-t-page-vetrina-pin',
      'inverted-t-page-pubblicita',
      'inverted-t-page-defiance',
      'inverted-t-page-chat',
      'inverted-t-page-home',
      'inverted-t-level-mappa',
      'inverted-t-level-meteo',
      'inverted-t-page-marketplace',
      'inverted-t-page-supply-compare',
      'inverted-t-page-market-esterni',
      'inverted-t-page-km0',
      'inverted-t-page-actionflow',
      'inverted-t-page-profilo',
      'inverted-t-globo-persistent-layer',
    ];
    for (const id of expectedContainers) {
      expect(mapSrc).toContain(`id="${id}"`);
    }

    // Deduplicated modal invariants
    expect(mapSrc).not.toContain('<GlobalCarpoolModal');
    expect(mapSrc).not.toContain('<StrettaDiMano');
    expect(appSrc).not.toContain('<WorldEmergencyModal');
    expect(appSrc).not.toContain('<ProfileWalletModal');
    expect(urbanoSrc).not.toContain('<MerchantDetailModal');
    expect(appSrc).toContain('onOpenShops={handleOpenShopsVetrina}');

    expect(mapSrc).not.toContain('id="main-app-footer"');
    expect(appSrc).not.toContain('id="unified-horizontal-scroll-bar"');
    expect(appSrc).not.toContain('id="btn-toggle-autoscroll"');
  });
});

