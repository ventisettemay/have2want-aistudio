import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach } from 'vitest';
import {
  getPrivacyConsentState,
  updatePrivacyConsentState,
  clearAllLocalH2WStorage,
  resetPrivacyConsentForTests,
  setSessionUserCity,
  getSessionUserCity,
  setSessionPioneerUsername,
  getSessionPioneerUsername,
  H2W_LOCAL_STORAGE_KEYS,
} from '../src/lib/privacyConsent';
import { computeGlobeCameraPose } from '../src/lib/globeFraming';
import { setDefaultTerritoryCoordinates } from '../src/lib/geoPrivacy';
import { CURRENT_PIONEER } from '../src/data';

describe('P0 — Real Privacy-by-Design, No Auto-Storage/GPS, Real KYC & Mobile Globe Framing', () => {
  beforeEach(() => {
    resetPrivacyConsentForTests();
    if (typeof localStorage !== 'undefined') {
      localStorage.clear();
    }
  });

  it('defaults all privacy consents to false and operates RAM-only unless explicitly opted in', () => {
    const initial = getPrivacyConsentState();
    expect(initial.locationSearchConsent).toBe(false);
    expect(initial.chatLocationConsent).toBe(false);
    expect(initial.globePresenceVisible).toBe(false);
    expect(initial.rememberPreferences).toBe(false);

    setSessionUserCity('Torino');
    setSessionPioneerUsername('@test_pioneer');
    setDefaultTerritoryCoordinates(45.07, 7.68, 'Torino');

    expect(getSessionUserCity()).toBe('Torino');
    expect(getSessionPioneerUsername()).toBe('@test_pioneer');

    // Non deve scrivere su localStorage finché rememberPreferences è false
    expect(localStorage.getItem('have2want_user_city')).toBeNull();
    expect(localStorage.getItem('have2want_pioneer_user')).toBeNull();
    expect(localStorage.getItem('h2w_user_country_coords')).toBeNull();
    expect(localStorage.getItem('have2want_privacy_consent_v1')).toBeNull();
  });

  it('persists only when rememberPreferences is opted in and wipes cleanly on clearAllLocalH2WStorage()', () => {
    updatePrivacyConsentState({
      rememberPreferences: true,
      locationSearchConsent: true,
      chatLocationConsent: true,
      globePresenceVisible: true,
    });
    setSessionUserCity('Milano');
    setDefaultTerritoryCoordinates(45.46, 9.19, 'Milano');

    expect(localStorage.getItem('have2want_user_city')).toBe('Milano');
    expect(localStorage.getItem('h2w_user_country_coords')).toContain('Milano');

    clearAllLocalH2WStorage();

    for (const k of H2W_LOCAL_STORAGE_KEYS) {
      expect(localStorage.getItem(k)).toBeNull();
    }
    const reset = getPrivacyConsentState();
    expect(reset.locationSearchConsent).toBe(false);
    expect(reset.chatLocationConsent).toBe(false);
    expect(reset.globePresenceVisible).toBe(false);
    expect(reset.rememberPreferences).toBe(false);
    expect(getSessionUserCity()).toBe('');
  });

  it('does not hardcode verifiedKYC: true in CURRENT_PIONEER or App.jsx', () => {
    expect(CURRENT_PIONEER.verifiedKYC).toBe(false);
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.jsx'), 'utf8');
    expect(appSrc).not.toContain('verifiedKYC: true');
    expect(appSrc).toContain('verifiedKYC: Boolean(user?.verified_pioneer)');
  });

  it('does not trigger navigator.geolocation automatically on mount in DiscreetAIAssistant or Urbano3D', () => {
    const aiSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/DiscreetAIAssistant.tsx'), 'utf8');
    expect(aiSrc).toContain('handleRequestExplicitGps');
    expect(aiSrc).toContain('if (hasLocationSearchConsent() && navigator.geolocation)');
    expect(aiSrc).toContain('Privacy-by-Design: nessun rilevamento GPS automatico');

    const urbanoSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/have2want/Urbano3D.jsx'), 'utf8');
    expect(urbanoSrc).toContain('if (!hasLocationSearchConsent()) return;');
  });

  it('frames the entire 3D Globe (r=60 + margin) inside portrait mobile screens (360x740, 390x844) without clipping', () => {
    const viewports = [
      { w: 360, h: 740 },
      { w: 390, h: 844 },
      { w: 412, h: 915 },
    ];
    const halfVertTan = Math.tan(((45 * Math.PI) / 180) / 2);

    for (const { w, h } of viewports) {
      const pose = computeGlobeCameraPose(w, h, 45, 60);
      const aspect = w / h;
      const visibleHalfWidth = pose.distance * halfVertTan * aspect;
      expect(pose.isPortrait).toBe(true);
      expect(visibleHalfWidth).toBeGreaterThanOrEqual(72); // raggio 60 + margine orbita/atmosfera
      expect(pose.maxDistance).toBeGreaterThan(pose.distance);
    }

    const desktop = computeGlobeCameraPose(1280, 800, 45, 60);
    expect(desktop.isPortrait).toBe(false);
    expect(desktop.distance).toBeGreaterThanOrEqual(165);
  });
});
