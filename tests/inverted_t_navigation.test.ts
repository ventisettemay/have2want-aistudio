import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  HOME_HORIZONTAL_INDEX,
  HORIZONTAL_PAGES,
  VERTICAL_GLOBE_LEVELS,
  clampHorizontalIndex,
  clampVerticalLevel,
  wrapHorizontalIndex,
  wrapVerticalLevel,
  getHorizontalPage,
  getVerticalLevelDef,
  resolveSatelliteToInvertedT,
  isSafeCoordinates,
  extractSafeCoords,
  resolveSafeGeoContext,
  classifySwipeDirection,
  computeThreeGlobeCameraDistance,
  computeMapLibreGlobeZoom,
  getUnifiedGlobeDiameterPx,
  getUnifiedGlobeTopPaddingPx,
  computeThreeGlobeTargetOffsetY,
} from '../src/lib/invertedTNavigation';
import { CONFIRMED_SATELLITES } from '../src/lib/confirmedSatellites';

describe('HAVE2WANT PLUS — Inverted-T (⊥) Navigation Architecture', () => {
  it('defines exact 13 horizontal pages (0..12) with HOME at center index 6', () => {
    expect(HORIZONTAL_PAGES).toHaveLength(13);
    expect(HOME_HORIZONTAL_INDEX).toBe(6);
    expect(HORIZONTAL_PAGES[6].id).toBe('home');

    const expectedOrder = [
      'soccorso',
      'profilo',
      'pubblicita',
      'vetrina_pin',
      'defiance',
      'chat',
      'home',
      'marketplace',
      'km0',
      'prodotti_mondo',
      'market_esterni',
      'tracktrick',
      'actionflow',
    ];
    expect(HORIZONTAL_PAGES.map((p) => p.id)).toEqual(expectedOrder);
  });

  it('defines exact 4 vertical globe levels from bottom (0) to top (+3)', () => {
    expect(VERTICAL_GLOBE_LEVELS).toHaveLength(4);
    expect(VERTICAL_GLOBE_LEVELS.map((l) => [l.level, l.id])).toEqual([
      [0, 'HOME'],
      [1, 'GEOPOLITICO'],
      [2, 'MAPPA'],
      [3, 'METEO'],
    ]);
    expect(clampVerticalLevel(-3)).toBe(0);
    expect(clampVerticalLevel(9)).toBe(3);
    expect(clampHorizontalIndex(-2)).toBe(0);
    expect(clampHorizontalIndex(99)).toBe(12);
    expect(getHorizontalPage(6).id).toBe('home');
    expect(getVerticalLevelDef(3).id).toBe('METEO');
  });

  it('routes all 13 confirmed satellites and sub-channels to exact Inverted-T positions', () => {
    for (const sat of CONFIRMED_SATELLITES) {
      const route = resolveSatelliteToInvertedT(sat.id);
      expect(route.horizontalIndex).toBeGreaterThanOrEqual(0);
      expect(route.horizontalIndex).toBeLessThanOrEqual(12);
    }

    expect(resolveSatelliteToInvertedT('SOCCORSO_SAT').horizontalIndex).toBe(0);
    expect(resolveSatelliteToInvertedT('PUBLISH_STORE_SAT').horizontalIndex).toBe(3);
    expect(resolveSatelliteToInvertedT('CREATOR_ADS_SAT').horizontalIndex).toBe(2);
    expect(resolveSatelliteToInvertedT('CREATIVE_STUDIO')).toMatchObject({
      horizontalIndex: 2,
      subTab: 'STUDIO',
    });
    expect(resolveSatelliteToInvertedT('DEFIANCE_PULSE_SAT').horizontalIndex).toBe(4);
    expect(resolveSatelliteToInvertedT('VIDEO_CREATOR')).toMatchObject({
      horizontalIndex: 4,
      subTab: 'VIDEO_CREATOR',
    });
    expect(resolveSatelliteToInvertedT('PI_CHAT_SAT').horizontalIndex).toBe(5);
    expect(resolveSatelliteToInvertedT('MAP_SAT')).toMatchObject({
      horizontalIndex: 6,
      verticalLevel: 2,
    });
    expect(resolveSatelliteToInvertedT('METEO_SAT')).toMatchObject({
      horizontalIndex: 6,
      verticalLevel: 3,
    });
    expect(resolveSatelliteToInvertedT('GLOBAL_MARKET_SAT').horizontalIndex).toBe(7);
    expect(resolveSatelliteToInvertedT('WORLD_PRODUCTS_SAT').horizontalIndex).toBe(9);
    expect(resolveSatelliteToInvertedT('TRACKTRICK_SAT').horizontalIndex).toBe(11);
    expect(resolveSatelliteToInvertedT('EXTERNAL_MARKET_SAT').horizontalIndex).toBe(10);
    expect(resolveSatelliteToInvertedT('KM0_SAT').horizontalIndex).toBe(8);
    expect(resolveSatelliteToInvertedT('ACTIONFLOW_SAT').horizontalIndex).toBe(12);
    expect(resolveSatelliteToInvertedT('PROFILO').horizontalIndex).toBe(1);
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

  it('classifies swipe directions accurately without triggering on short or diagonal noise', () => {
    expect(classifySwipeDirection(-90, 12)).toBe('LEFT');
    expect(classifySwipeDirection(90, -10)).toBe('RIGHT');
    expect(classifySwipeDirection(8, -80)).toBe('UP');
    expect(classifySwipeDirection(-5, 80)).toBe('DOWN');
    expect(classifySwipeDirection(20, 10)).toBeNull();
    expect(classifySwipeDirection(60, 58)).toBeNull();
  });

  it('keeps a single persistent <Globo3D instance and renders all 15 structural containers without legacy footer/top scroll bar', () => {
    const mapSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/MapView3DContainer.jsx'),
      'utf8'
    );
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.jsx'), 'utf8');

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
      'inverted-t-page-prodotti-mondo',
      'inverted-t-page-tracktrick',
      'inverted-t-page-market-esterni',
      'inverted-t-page-km0',
      'inverted-t-page-actionflow',
      'inverted-t-page-profilo',
      'inverted-t-globo-persistent-layer',
    ];
    for (const id of expectedContainers) {
      expect(mapSrc).toContain(`id="${id}"`);
    }

    expect(mapSrc).not.toContain('id="main-app-footer"');
    expect(appSrc).not.toContain('id="unified-horizontal-scroll-bar"');
    expect(appSrc).not.toContain('id="btn-toggle-autoscroll"');
  });

  it('wraps horizontal pages (continuous pie 0..12) and vertical globe levels (continuous wheel 0..3)', () => {
    expect(wrapHorizontalIndex(-1)).toBe(12);
    expect(wrapHorizontalIndex(13)).toBe(0);
    expect(wrapHorizontalIndex(5)).toBe(5);
    expect(getHorizontalPage(-1).id).toBe('actionflow');
    expect(getHorizontalPage(13).id).toBe('soccorso');

    expect(wrapVerticalLevel(-1)).toBe(3);
    expect(wrapVerticalLevel(4)).toBe(0);
    expect(getVerticalLevelDef(4 as any).id).toBe('HOME');
  });

  it('keeps continuous ring overlay without dead-end disabled flags and unifies VENDO/SCAMBIO/CERCO inside GlobalMarketplaceView', () => {
    const pagesSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/InvertedTPages.tsx'),
      'utf8'
    );
    const mapSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/MapView3DContainer.jsx'),
      'utf8'
    );
    const marketSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/GlobalMarketplaceView.tsx'),
      'utf8'
    );
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.jsx'), 'utf8');

    expect(pagesSrc).toContain('wrapHorizontalIndex');
    expect(pagesSrc).toContain('wrapVerticalLevel');
    expect(pagesSrc).not.toContain('atStart = horizontalIndex <= 0');
    expect(pagesSrc).not.toContain('atEnd = horizontalIndex >= HORIZONTAL_PAGES.length - 1');

    expect(mapSrc).toContain('wrapHorizontalIndex');
    expect(mapSrc).toContain('wrapVerticalLevel');
    expect(mapSrc).toContain('setVertical(0)');

    expect(marketSrc).toContain('ANNUNCI_P2P');
    expect(marketSrc).toContain('ListingDetailModal');
    expect(marketSrc).toContain('DisappearingAdBanner');

    expect(pagesSrc).not.toContain('id="inverted-t-hud"');
    expect(pagesSrc).not.toContain('isClassicMode');
    expect(pagesSrc).not.toContain('id="inverted-t-vertical-rail"');
    expect(pagesSrc).toContain('HomePagesArcCarousel');

    expect(appSrc).toContain('HOME');
    expect(appSrc).not.toContain('HomeFeedView');
    expect(appSrc).not.toContain('ClassicEssentialView');
    expect(appSrc).not.toContain('DedicatedCategoryPage');
    expect(appSrc).toContain('SCEGLI STATO');
    expect(appSrc).toContain('w-full flex-1 min-h-0 relative overflow-hidden flex flex-col');
  });

  it('produces identical projected globe diameters (<1px variance) across all 4 vertical globes on mobile and desktop', () => {
    const tanHalfThreeFov = Math.tan(((45 * Math.PI) / 180) / 2);
    const mapLibreCamDistFactor = 0.5 / Math.tan(0.6435011087932844 / 2);

    [
      [360, 740],
      [390, 844],
      [412, 915],
      [1024, 768],
      [1280, 720],
      [1920, 1080],
    ].forEach(([w, h]) => {
      const targetDiam = getUnifiedGlobeDiameterPx(w, h);
      const distThree = computeThreeGlobeCameraDistance(w, h, 60, 45);
      const threeDiam = 2 * ((60 / Math.sqrt(distThree * distThree - 3600)) / tanHalfThreeFov) * (h / 2);

      const zoomMl = computeMapLibreGlobeZoom(w, h, 24);
      const worldSize = 512 * Math.pow(2, zoomMl);
      const globeR = worldSize / (2 * Math.PI) / Math.cos((24 * Math.PI) / 180);
      const camDist = mapLibreCamDistFactor * h;
      const mlDiam = 2 * (camDist * (globeR / Math.sqrt((camDist + globeR) ** 2 - globeR ** 2)));

      expect(Math.abs(threeDiam - targetDiam)).toBeLessThan(0.5);
      expect(Math.abs(mlDiam - targetDiam)).toBeLessThan(0.5);
      expect(Math.abs(threeDiam - mlDiam)).toBeLessThan(0.5);

      const topPad = getUnifiedGlobeTopPaddingPx(w, h);
      const offsetY = computeThreeGlobeTargetOffsetY(w, h, distThree, 45);
      expect(topPad).toBeGreaterThan(0);
      expect(offsetY).toBeGreaterThan(0);
    });
  });

  it('keeps identical pitch=0 vertical centering and active PIN layers across all 4 globes', () => {
    const globoSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/Globo3D.jsx'),
      'utf8'
    );
    const urbanoSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/Urbano3D.jsx'),
      'utf8'
    );
    const meteoSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/MeteoMapView.jsx'),
      'utf8'
    );

    expect(globoSrc).toContain('new THREE.Vector3(0, initialTargetY, initialFitDistance)');
    expect(globoSrc).toContain('nationalMarkersGroupRef.current.visible = !isWeatherOnly');
    expect(globoSrc).not.toContain('nationalMarkersGroup.visible = Boolean(selectedCountryIdRef.current) && !activeChannelRef.current');

    expect(urbanoSrc).toContain('getUnifiedGlobeTopPaddingPx');
    expect(urbanoSrc).toContain('map.setPadding');
    expect(urbanoSrc).toContain("id: 'h2w-unclustered-points'");

    expect(meteoSrc).toContain('const [pinsEnabled, setPinsEnabled] = useState(true)');
    expect(meteoSrc).toContain('getUnifiedGlobeTopPaddingPx');
    expect(meteoSrc).toContain('map.setPadding');
    expect(meteoSrc).toContain("id: unclusteredLayerId");
  });
});

