import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, it, expect } from 'vitest';
import {
  buildEngineeredSpacecraft,
  createSharedAerospaceMaterials,
  getSatelliteLightMode,
} from '../src/components/have2want/spacecraft3D/SpacecraftModelsBuilder';
import { INITIAL_SATELLITES_CATALOG } from '../src/lib/satelliteModularEngine';

describe('Satellite Light Modes, Scale 0.50 & Specs – 13 Satelliti Definitivi', () => {
  it('Differenzia correttamente le luci dei 13 satelliti (BLINKING, NORMAL, BRIGHT)', () => {
    expect(getSatelliteLightMode('METEO_SAT')).toBe('BLINKING');
    expect(getSatelliteLightMode('MAP_SAT')).toBe('BLINKING');
    expect(getSatelliteLightMode('EXTERNAL_MARKET_SAT')).toBe('NORMAL');
    expect(getSatelliteLightMode('KM0_SAT')).toBe('BRIGHT');
    expect(getSatelliteLightMode('GLOBAL_MARKET_SAT')).toBe('BRIGHT');
    expect(getSatelliteLightMode('WORLD_PRODUCTS_SAT')).toBe('BRIGHT');
    expect(getSatelliteLightMode('TRACKTRICK_SAT')).toBe('BRIGHT');
    expect(getSatelliteLightMode('CREATOR_ADS_SAT')).toBe('BRIGHT');
    expect(getSatelliteLightMode('PUBLISH_STORE_SAT')).toBe('BRIGHT');
    expect(getSatelliteLightMode('PI_CHAT_SAT')).toBe('BRIGHT');
    expect(getSatelliteLightMode('SOCCORSO_SAT')).toBe('BRIGHT');
    expect(getSatelliteLightMode('ACTIONFLOW_SAT')).toBe('BRIGHT');
    expect(getSatelliteLightMode('DEFIANCE_PULSE_SAT')).toBe('BRIGHT');
  });

  it('Costruisce tutti i 13 satelliti con scala 0.50, billboard Sprite badge, hitbox ampliata e strobeBeacons solo per BLINKING', () => {
    expect(INITIAL_SATELLITES_CATALOG).toHaveLength(13);
    const mats = createSharedAerospaceMaterials();
    for (const sat of INITIAL_SATELLITES_CATALOG) {
      const built = buildEngineeredSpacecraft(sat, mats);
      expect(built.craftGroup.scale.x).toBeCloseTo(0.5, 4);
      expect(built.craftGroup.scale.y).toBeCloseTo(0.5, 4);
      expect(built.craftGroup.scale.z).toBeCloseTo(0.5, 4);

      expect(built.badgeSprite).toBeInstanceOf(THREE.Sprite);
      expect(built.badgeSprite!.position.y).toBeGreaterThan(8);
      expect(built.badgeSprite!.userData.isSatellite).toBe(true);
      expect(built.badgeSprite!.userData.satelliteId).toBe(sat.id);

      const innerGroup = built.craftGroup.children[0];
      expect(innerGroup.scale.x).toBeGreaterThanOrEqual(4.0);

      const wingMeshes = innerGroup.children.filter(
        (obj): obj is THREE.Mesh =>
          obj instanceof THREE.Mesh &&
          obj.geometry instanceof THREE.BoxGeometry &&
          (obj.geometry.parameters?.width ?? 0) >= 4.0 &&
          (obj.geometry.parameters?.depth ?? 1) <= 0.3
      );
      expect(wingMeshes.length).toBeGreaterThanOrEqual(1);
      const expectedColor = new THREE.Color(sat.color);
      const hasMatchingColoredWing = wingMeshes.some((w) => {
        const mat = w.material as THREE.MeshStandardMaterial;
        return (
          Math.abs(mat.color.r - expectedColor.r) < 0.02 &&
          Math.abs(mat.color.g - expectedColor.g) < 0.02 &&
          Math.abs(mat.color.b - expectedColor.b) < 0.02
        );
      });
      expect(hasMatchingColoredWing).toBe(true);

      const hitSpheres = built.clickables.filter(
        (obj) =>
          obj instanceof THREE.Mesh &&
          obj.geometry instanceof THREE.SphereGeometry &&
          (obj.geometry.parameters?.radius ?? 0) >= 20
      );
      expect(hitSpheres.length).toBeGreaterThanOrEqual(1);

      if (sat.id === 'METEO_SAT' || sat.id === 'MAP_SAT') {
        expect(built.lightMode).toBe('BLINKING');
        expect(built.strobeBeacons?.length).toBe(2);
      } else if (sat.id === 'EXTERNAL_MARKET_SAT') {
        expect(built.lightMode).toBe('NORMAL');
        expect(built.strobeBeacons?.length).toBe(0);
      } else {
        expect(built.lightMode).toBe('BRIGHT');
        expect(built.strobeBeacons?.length).toBe(0);
      }
    }
  });

  it('Globo3D apre i satelliti al tocco diretto senza legenda meteo e rimuove SATELLITES_CONFIG; App.jsx nasconde la barra rotante in URBANO_3D', () => {
    const globoSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/Globo3D.jsx'),
      'utf8'
    );
    expect(globoSrc).not.toContain('showWeatherLegend');
    expect(globoSrc).not.toContain('SATELLITES_CONFIG');
    expect(globoSrc).toContain('flyToSatellite(satId, true)');

    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.jsx'), 'utf8');
    expect(appSrc).toContain("setViewMode('URBANO_3D')");
    expect(appSrc).toContain('setVerticalLevel(2)');
    const removedScrollBarIds = [
      'unified-horizontal-scroll-bar',
      'btn-toggle-autoscroll',
      'btn-scroll-channel-km0',
      'btn-scroll-channel-meteo',
      'btn-scroll-channel-map',
      'btn-scroll-channel-marketplace',
      'btn-scroll-channel-lavoro',
      'btn-scroll-channel-emergency',
      'btn-scroll-botteghe',
      'btn-scroll-channel-actionflow',
      'btn-scroll-channel-defiance-pulse',
      'btn-scroll-create-h2w-ad',
      'btn-scroll-create-defiance-video',
      'btn-scroll-profile-wallet',
      'btn-scroll-tutor',
      'btn-nav-global-market',
      'btn-open-ad-modal',
      'btn-open-voice-chat',
      'btn-scroll-radar',
    ];
    for (const id of removedScrollBarIds) {
      expect(appSrc).not.toContain(`id="${id}"`);
    }

    expect(appSrc).not.toContain('CONFIRMED_SATELLITES.map');
    expect(appSrc).toContain('horizontalIndex');
    expect(appSrc).toContain('verticalLevel');
    expect(appSrc).toContain('btn-brand-home');
    expect(appSrc).toContain('btn-open-country-selector');
    expect(appSrc).toContain('btn-create-listing');
    expect(appSrc).not.toContain('btn-app-tools-menu');
    expect(appSrc).not.toContain('btn-toggle-search-panel');
    expect(appSrc).not.toContain('RotatingCategoryBar');
    expect(appSrc).not.toContain('id="btn-header-tutor"');
    expect(appSrc).not.toContain('OrbitalSatellitesHub');
    expect(appSrc).not.toContain('AdRewardHub');
    expect(globoSrc).not.toContain('btn-globe-satellites-fleet');
    expect(globoSrc).not.toContain('<SpacecraftInspectorModal');
    const containerSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/MapView3DContainer.jsx'),
      'utf8'
    );
    expect(containerSrc).not.toContain('SpacecraftInspectorModal');

    const urbanoSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/Urbano3D.jsx'),
      'utf8'
    );
    expect(urbanoSrc).not.toContain('showRoutePlanner');
    expect(urbanoSrc).not.toContain('isUrbanToolsOpen');
    expect(urbanoSrc).not.toContain('btn-urbano-zone-listings');
    expect(urbanoSrc).toContain('urbano-route-transport-bar');
    expect(urbanoSrc).toContain('input-urbano-search-place');

    const inspectorSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/SpacecraftInspectorModal.tsx'),
      'utf8'
    );
    expect(inspectorSrc).not.toContain('Preset & ON/OFF');

    const defianceSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/DefiancePulseHub.tsx'),
      'utf8'
    );
    expect(defianceSrc).not.toContain('Attiva Spazio Pubblicitario Crypto');
    expect(defianceSrc).toContain('Crea Video Defiance');

    const hubSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/OrbitalSatellitesHub.tsx'),
      'utf8'
    );
    expect(hubSrc).not.toContain('VetrinaKmZero');
    expect(hubSrc).not.toContain('GlobalMarketplaceView');

    const typesSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/types.ts'), 'utf8');
    expect(typesSrc).not.toContain('SATELLITE_ORBIT_CONFIG');
    expect(typesSrc).not.toContain('SatelliteType');
  });

  it('Satelliti rimossi non sono più nel catalogo', () => {
    const removedIds = [
      'LAVORO_SAT',
      'STREET_360_SAT',
      'CONOSCENZE_MESTIERI_SAT',
      'WEBCAM',
      'METEO_ROUTE',
      'RADAR_SAT',
    ];
    for (const id of removedIds) {
      expect(INITIAL_SATELLITES_CATALOG.find((s) => s.id === id)).toBeUndefined();
    }
  });
});
