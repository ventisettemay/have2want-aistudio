import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import DefiancePulseHub from '../src/components/have2want/DefiancePulseHub';
import {
  buildRotatingAdPayload,
  computeMediaBannerSchedule,
  getMediaOverlayBannerCount,
  MEDIA_SHORT_THRESHOLD_SEC,
} from '../src/lib/h2wAdSchema';
import {
  isApprovedGlobeChatUserPin,
  isApprovedGlobeListingPin,
  isApprovedGlobeMerchantPin,
} from '../src/lib/globePinFilter';
import { getPartnerWalletConfig } from '../src/lib/globalProductsCatalog';
import { updatePrivacyConsentState } from '../src/lib/privacyConsent';

describe('H2W Unified Directives (Media Pulse, Pi+H2W Ad Schema, Globe PIN Filter & UI Cleanup)', () => {
  it('renders unified Defiance Pulse container with Video, Video Musicali and Musica across 195 countries without dark sine canvas or WebAudio oscillators', () => {
    const html = renderToStaticMarkup(React.createElement(DefiancePulseHub, { isOpen: true }));
    expect(html).toContain('DEFIANCE PULSE');
    expect(html).toContain('Video');
    expect(html).toContain('Video Musicali');
    expect(html).toContain('Musica');

    const pulseSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/DefiancePulseHub.tsx'),
      'utf8'
    );
    expect(pulseSrc).not.toContain('OscillatorNode');
    expect(pulseSrc).not.toContain('createOscillator');
    expect(pulseSrc).not.toContain('#06080f');
    expect(pulseSrc).toContain('WORLD_COUNTRIES');
    expect(pulseSrc).toContain('min-h-[62vh]');
  });

  it('keeps external wallet address empty by default in globalProductsCatalog without hardcoded seeds or addresses', () => {
    const cfg = getPartnerWalletConfig();
    expect(cfg.payoutWalletAddress).toBe('');
  });

  it('enforces disappearing Pi Ads + H2W ad schema (1x short <90s, 2x long >=90s, zero 3rd-party networks)', () => {
    expect(MEDIA_SHORT_THRESHOLD_SEC).toBe(90);
    expect(getMediaOverlayBannerCount(45)).toBe(1);
    expect(getMediaOverlayBannerCount(90)).toBe(2);
    expect(getMediaOverlayBannerCount(180)).toBe(2);

    const shortSchedule = computeMediaBannerSchedule(60);
    const longSchedule = computeMediaBannerSchedule(180);
    expect(shortSchedule).toHaveLength(1);
    expect(longSchedule).toHaveLength(2);
    expect(longSchedule[0].triggerAtSec).toBeLessThan(longSchedule[1].triggerAtSec);

    const first = buildRotatingAdPayload({ slotIndex: 0, actionName: 'pulse-short' });
    const second = buildRotatingAdPayload({ slotIndex: 1, actionName: 'pulse-long' });
    expect(['PI_ADS', 'H2W_INTERNAL']).toContain(first.network);
    expect(['PI_ADS', 'H2W_INTERNAL']).toContain(second.network);
    expect(first.network).not.toBe(second.network);
  });

  it('filters Globe PINs strictly to Pi-authenticated users and approved H2W payers/sponsors', () => {
    expect(
      isApprovedGlobeListingPin({
        isExternal: true,
        piAuthenticated: true,
        coords: { lat: 45, lng: 9 },
      })
    ).toBe(false);

    expect(
      isApprovedGlobeListingPin({
        isExternal: false,
        piAuthenticated: false,
        coords: { lat: 45, lng: 9 },
      })
    ).toBe(false);

    expect(
      isApprovedGlobeListingPin({
        isExternal: false,
        piAuthenticated: true,
        originType: 'REAL_P2P',
        coords: { lat: 45.4642, lng: 9.19 },
      })
    ).toBe(true);

    expect(
      isApprovedGlobeMerchantPin({
        isDemo: true,
        approvedH2W: true,
        coords: { lat: 41.9, lng: 12.5 },
      })
    ).toBe(false);

    expect(
      isApprovedGlobeMerchantPin({
        createdInApp: true,
        approvedH2W: true,
        coords: { lat: 41.9, lng: 12.5 },
      })
    ).toBe(true);

    // Without globePresenceVisible opt-in consent, chat user pins remain hidden
    expect(
      isApprovedGlobeChatUserPin({
        piAuthenticated: true,
        coords: { lat: 48.85, lng: 2.35 },
      })
    ).toBe(false);

    updatePrivacyConsentState({ globePresenceVisible: true });
    try {
      expect(
        isApprovedGlobeChatUserPin({
          piAuthenticated: true,
          coords: { lat: 48.85, lng: 2.35 },
        })
      ).toBe(true);

      expect(
        isApprovedGlobeChatUserPin({
          piAuthenticated: false,
          coords: { lat: 48.85, lng: 2.35 },
        })
      ).toBe(false);
    } finally {
      updatePrivacyConsentState({ globePresenceVisible: false });
    }
  });

  it('keeps AutoTutorPill minimized by default and removes Kilo notice from Chat', () => {
    const tutorSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/AutoTutorPill.jsx'),
      'utf8'
    );
    expect(tutorSrc).toContain('useState(true)');

    const voiceChatSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/VoiceNoteChat.jsx'),
      'utf8'
    );
    expect(voiceChatSrc).not.toContain('Kilo');
    expect(voiceChatSrc).toContain('pb-24');

    const homeFeedSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/HomeFeedView.tsx'),
      'utf8'
    );
    expect(homeFeedSrc).not.toContain('Kilo');
  });

  it('enforces clean headers without hamburger/HOME bar, 140px swipe, Vinted photo grids, tap-to-call emergency photos, Google Lens AI (+), and animated map weather', () => {
    const invertedTSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/InvertedTPages.tsx'),
      'utf8'
    );
    expect(invertedTSrc).not.toContain('btn-app-tools-menu');
    expect(invertedTSrc).toContain('isHome');
    expect(invertedTSrc).not.toContain('Modalità Classica Attiva');

    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.jsx'), 'utf8');
    expect(appSrc).toContain('isHomeRootView');
    expect(appSrc).not.toContain('btn-app-tools-menu');

    const mapViewSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/MapView3DContainer.jsx'),
      'utf8'
    );
    expect(mapViewSrc).toContain('Math.abs(dy) < 140');
    expect(mapViewSrc).toContain('const [weatherEffectsEnabled, setWeatherEffectsEnabled] = useState(true);');
    expect(invertedTSrc).toContain('Math.abs(dx) >= 140');

    const externalSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/ExternalListings.tsx'),
      'utf8'
    );
    expect(externalSrc).not.toContain('Solo Criptovalute');

    const emergencySrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/WorldEmergencyModal.tsx'),
      'utf8'
    );
    expect(emergencySrc).toContain('tel:');
    expect(emergencySrc).toContain('emergency_photo_112');

    const createSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/CreateListingModal.tsx'),
      'utf8'
    );
    expect(createSrc).toContain('/api/ai/assist');
    expect(createSrc).toContain('Annuncio / Scambio');
    expect(createSrc).toContain('Km0 / Vetrina');
    expect(createSrc).toContain('Video / Musica');
    expect(createSrc).toContain('Pubblicità H2W');

    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
    expect(serverSrc).toContain("app.post('/api/ai/assist'");
    expect(serverSrc).toContain('gemini-4-hydrogen');

    const weatherSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/LiveWeatherModal.jsx'),
      'utf8'
    );
    expect(weatherSrc).toContain('maplibregl.Map');
    expect(weatherSrc).toContain('WORLD_COUNTRIES');
    expect(weatherSrc).toContain('fetchNearbyLiveWebcams');
    expect(weatherSrc).not.toContain('°C');
  });
});

