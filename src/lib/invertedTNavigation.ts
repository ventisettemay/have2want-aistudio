// HAVE2WANT PLUS — T Rovesciata (Riorganizzazione Strutturale ⊥)
// Motore canonico di navigazione a 4 livelli verticali (Globi) e 13 pagine orizzontali con HOME al centro (indice 6).

import { isValidCoord } from './worldAtlas';

export type HorizontalPageId =
  | 'soccorso'
  | 'vetrina_pin'
  | 'pubblicita'
  | 'defiance'
  | 'chat'
  | 'home'
  | 'marketplace'
  | 'prodotti_mondo'
  | 'tracktrick'
  | 'market_esterni'
  | 'km0'
  | 'actionflow'
  | 'profilo';

export type VerticalGlobeLevel = 0 | 1 | 2 | 3;

export interface HorizontalPageDef {
  index: number;
  id: HorizontalPageId;
  label: string;
  shortLabel: string;
  accentColor: string;
  satelliteId?: string;
}

export interface VerticalLevelDef {
  level: VerticalGlobeLevel;
  id: 'HOME' | 'GEOPOLITICO' | 'MAPPA' | 'METEO';
  label: string;
  shortLabel: string;
  accentColor: string;
}

export const HOME_HORIZONTAL_INDEX = 6;
export const WORLD_PRODUCTS_HORIZONTAL_INDEX = 9;
export const TRACKTRICK_HORIZONTAL_INDEX = 11;

export const HORIZONTAL_PAGES: readonly HorizontalPageDef[] = [
  { index: 0, id: 'soccorso', label: 'Soccorso', shortLabel: 'Soccorso', accentColor: '#ef4444', satelliteId: 'SOCCORSO_SAT' },
  { index: 1, id: 'profilo', label: 'Profilo & Wallet', shortLabel: 'Profilo & Wallet', accentColor: '#a855f7' },
  { index: 2, id: 'pubblicita', label: 'Pubblicità', shortLabel: 'Pubblicità', accentColor: '#ffd700', satelliteId: 'CREATOR_ADS_SAT' },
  { index: 3, id: 'vetrina_pin', label: 'Vetrina Annunci', shortLabel: 'Vetrina Annunci', accentColor: '#8b5cf6', satelliteId: 'PUBLISH_STORE_SAT' },
  { index: 4, id: 'defiance', label: 'DefiancePulse', shortLabel: 'DefiancePulse', accentColor: '#ec4899', satelliteId: 'DEFIANCE_PULSE_SAT' },
  { index: 5, id: 'chat', label: 'Chat & Videochat', shortLabel: 'Chat & Videochat', accentColor: '#06b6d4', satelliteId: 'PI_CHAT_SAT' },
  { index: 6, id: 'home', label: 'HOME', shortLabel: 'HOME', accentColor: '#00ff66' },
  { index: 7, id: 'marketplace', label: 'Marketplace', shortLabel: 'Marketplace', accentColor: '#10b981', satelliteId: 'GLOBAL_MARKET_SAT' },
  { index: 8, id: 'km0', label: 'Km0', shortLabel: 'Km0', accentColor: '#22c55e', satelliteId: 'KM0_SAT' },
  { index: 9, id: 'prodotti_mondo', label: 'Prodotti del Mondo', shortLabel: 'Prodotti', accentColor: '#f59e0b', satelliteId: 'WORLD_PRODUCTS_SAT' },
  { index: 10, id: 'market_esterni', label: 'Market Esterni', shortLabel: 'Esterni', accentColor: '#f97316', satelliteId: 'EXTERNAL_MARKET_SAT' },
  { index: 11, id: 'tracktrick', label: 'Track & Trick', shortLabel: 'Track&Trick', accentColor: '#fbbf24', satelliteId: 'TRACKTRICK_SAT' },
  { index: 12, id: 'actionflow', label: 'ActionFlow Hub', shortLabel: 'ActionFlow Hub', accentColor: '#84cc16', satelliteId: 'ACTIONFLOW_SAT' },
] as const;

// Disposizione dal basso (0) verso l'alto (3)
export const VERTICAL_GLOBE_LEVELS: readonly VerticalLevelDef[] = [
  { level: 0, id: 'HOME', label: 'HOME · Globo 3D', shortLabel: 'Globo 3D', accentColor: '#00ff66' },
  { level: 1, id: 'GEOPOLITICO', label: 'Geopolitico', shortLabel: 'Geopolitico', accentColor: '#38bdf8' },
  { level: 2, id: 'MAPPA', label: 'Mappa 3D', shortLabel: 'Mappa 3D', accentColor: '#f59e0b' },
  { level: 3, id: 'METEO', label: 'Meteo Live', shortLabel: 'Meteo', accentColor: '#0ea5e9' },
] as const;

export interface InvertedTPosition {
  horizontalIndex: number;
  verticalLevel: VerticalGlobeLevel;
}

export interface InvertedTRouteTarget {
  horizontalIndex: number;
  verticalLevel?: VerticalGlobeLevel;
  satelliteChannel?: string | null;
  subTab?: string;
}

export function clampHorizontalIndex(index: number): number {
  if (!Number.isFinite(index)) return HOME_HORIZONTAL_INDEX;
  return Math.max(0, Math.min(HORIZONTAL_PAGES.length - 1, Math.round(index)));
}

export function wrapHorizontalIndex(index: number): number {
  if (!Number.isFinite(index)) return HOME_HORIZONTAL_INDEX;
  const total = HORIZONTAL_PAGES.length;
  return ((Math.round(index) % total) + total) % total;
}

export function clampVerticalLevel(level: number): VerticalGlobeLevel {
  if (!Number.isFinite(level)) return 0;
  const clamped = Math.max(0, Math.min(3, Math.round(level)));
  return clamped as VerticalGlobeLevel;
}

export function wrapVerticalLevel(level: number): VerticalGlobeLevel {
  if (!Number.isFinite(level)) return 0;
  const total = VERTICAL_GLOBE_LEVELS.length;
  return (((Math.round(level) % total) + total) % total) as VerticalGlobeLevel;
}

export function getHorizontalPage(index: number): HorizontalPageDef {
  return HORIZONTAL_PAGES[wrapHorizontalIndex(index)] || HORIZONTAL_PAGES[HOME_HORIZONTAL_INDEX];
}

export function getVerticalLevelDef(level: VerticalGlobeLevel): VerticalLevelDef {
  return VERTICAL_GLOBE_LEVELS[wrapVerticalLevel(level)] || VERTICAL_GLOBE_LEVELS[0];
}

export function resolveSatelliteToInvertedT(rawIdOrChannel: string | null | undefined): InvertedTRouteTarget {
  const key = String(rawIdOrChannel || '').trim().toUpperCase();
  switch (key) {
    case 'SOCCORSO_SAT':
    case 'EMERGENCY':
      return { horizontalIndex: 0, satelliteChannel: 'EMERGENCY' };

    case 'PUBLISH_STORE_SAT':
    case 'PUBLISH_STORE':
    case 'BUSINESS_ADS':
    case 'VETRINA_PIN':
      return { horizontalIndex: 3, satelliteChannel: 'PUBLISH_STORE' };

    case 'CREATOR_ADS_SAT':
    case 'CREATOR_ADS':
    case 'PUBBLICITA':
    case 'CREATIVE_STUDIO':
      return {
        horizontalIndex: 2,
        satelliteChannel: 'CREATOR_ADS',
        subTab: key === 'CREATIVE_STUDIO' ? 'STUDIO' : 'SPONSOR',
      };

    case 'DEFIANCE_PULSE_SAT':
    case 'DEFIANCE_PULSE':
    case 'DEFIANCE':
    case 'VIDEO_CREATOR':
      return {
        horizontalIndex: 4,
        satelliteChannel: 'DEFIANCE_PULSE',
        subTab: key === 'VIDEO_CREATOR' ? 'VIDEO_CREATOR' : 'HUB',
      };

    case 'PI_CHAT_SAT':
    case 'CHAT':
    case 'VIDEO_CHAT':
      return {
        horizontalIndex: 5,
        satelliteChannel: 'CHAT',
        subTab: key === 'VIDEO_CHAT' ? 'VIDEO' : 'CHAT',
      };

    case 'HOME':
    case 'GLOBO':
      return { horizontalIndex: HOME_HORIZONTAL_INDEX, verticalLevel: 0, satelliteChannel: null };

    case 'GEOPOLITICO':
    case 'GEO':
      return { horizontalIndex: HOME_HORIZONTAL_INDEX, verticalLevel: 1, satelliteChannel: null };

    case 'MAP_SAT':
    case 'MAP':
    case 'URBANO':
    case 'URBANO_3D':
      return { horizontalIndex: HOME_HORIZONTAL_INDEX, verticalLevel: 2, satelliteChannel: 'MAP' };

    case 'METEO_SAT':
    case 'METEO':
    case 'WEATHER':
      return { horizontalIndex: HOME_HORIZONTAL_INDEX, verticalLevel: 3, satelliteChannel: 'WEATHER' };

    case 'GLOBAL_MARKET_SAT':
    case 'SUPERMARKET':
    case 'MARKETPLACE':
    case 'LAVORO':
    case 'BARATTO':
      return {
        horizontalIndex: 7,
        satelliteChannel: key === 'LAVORO' ? 'LAVORO' : 'SUPERMARKET',
        subTab: key === 'LAVORO' ? 'LAVORO' : key === 'BARATTO' ? 'BARATTO' : 'CATALOGO',
      };

    case 'WORLD_PRODUCTS_SAT':
    case 'WORLD_PRODUCTS':
    case 'PRODOTTI_MONDO':
    case 'PRODOTTI':
      return { horizontalIndex: 9, satelliteChannel: 'WORLD_PRODUCTS' };

    case 'TRACKTRICK_SAT':
    case 'TRACKTRICK':
    case 'TRACK_TRICK':
      return { horizontalIndex: 11, satelliteChannel: 'TRACKTRICK' };

    case 'EXTERNAL_MARKET_SAT':
    case 'EXTERNAL':
    case 'ESTERNI':
      return { horizontalIndex: 10, satelliteChannel: 'EXTERNAL' };

    case 'KM0_SAT':
    case 'KMZERO':
    case 'KM0':
      return { horizontalIndex: 8, satelliteChannel: 'KMZERO' };

    case 'ACTIONFLOW_SAT':
    case 'ACTIONFLOW':
      return { horizontalIndex: 12, satelliteChannel: 'ACTIONFLOW' };

    case 'PROFILO':
    case 'PROFILE':
    case 'WALLET':
    case 'PI_ADS':
    case 'PI_HUB':
      return {
        horizontalIndex: 1,
        satelliteChannel: null,
        subTab: key === 'PI_ADS' ? 'PI_ADS' : key === 'WALLET' ? 'WALLET' : key === 'PI_HUB' ? 'PI_HUB' : 'PROFILO',
      };

    default:
      return { horizontalIndex: HOME_HORIZONTAL_INDEX, verticalLevel: 0, satelliteChannel: null };
  }
}

export interface SafeCoords {
  lat: number;
  lng: number;
}

export function isSafeCoordinates(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    isValidCoord(lat, lng)
  );
}

export function extractSafeCoords(source: any): SafeCoords | null {
  if (!source || typeof source !== 'object') return null;
  const lat = typeof source.lat === 'number' ? source.lat : Number(source.lat);
  const lng = typeof source.lng === 'number' ? source.lng : Number(source.lng);
  if (isSafeCoordinates(lat, lng)) {
    return { lat, lng };
  }
  return null;
}

export function resolveSafeGeoContext({
  targetCoords,
  selectedCountry,
  identifiedZone,
}: {
  targetCoords?: any;
  selectedCountry?: any;
  identifiedZone?: any;
}): {
  coords: SafeCoords | null;
  label: string;
  countryCode: string;
  timezone: string;
} {
  const safeTarget = extractSafeCoords(targetCoords);
  const safeCountry = extractSafeCoords(selectedCountry);
  const safeZone = extractSafeCoords(identifiedZone);

  const coords = safeTarget || safeCountry || safeZone || null;
  const activeMeta = selectedCountry || identifiedZone || null;

  return {
    coords,
    label:
      activeMeta?.capital ||
      activeMeta?.name ||
      activeMeta?.countryName ||
      'Territorio non selezionato',
    countryCode:
      (activeMeta?.code || activeMeta?.countryCode || activeMeta?.id || 'GLOBAL')
        .toString()
        .toUpperCase(),
    timezone: activeMeta?.timezone || 'UTC',
  };
}

export const SWIPE_THRESHOLD_PX = 48;

export type SwipeAxisDirection = 'LEFT' | 'RIGHT' | 'UP' | 'DOWN' | null;

export function classifySwipeDirection(
  dx: number,
  dy: number,
  thresholdPx = SWIPE_THRESHOLD_PX
): SwipeAxisDirection {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX < thresholdPx && absY < thresholdPx) return null;

  if (absX >= absY * 1.25 && absX >= thresholdPx) {
    // dx < 0 = dito verso sinistra => pagina successiva (destra)
    return dx < 0 ? 'LEFT' : 'RIGHT';
  }
  if (absY >= absX * 1.25 && absY >= thresholdPx) {
    // dy < 0 = dito verso l'alto => sale livello verticale (0 -> 1 -> 2 -> 3)
    return dy < 0 ? 'UP' : 'DOWN';
  }
  return null;
}

export const UNIFIED_GLOBE_DIAMETER_RATIO = 0.78;
const UNIFIED_GLOBE_LANDSCAPE_RATIO = 0.60;
const MAPLIBRE_DEFAULT_FOV_RAD = 0.6435011087932844; // 2 * atan(1/3)
const MAPLIBRE_CAM_DIST_FACTOR = 0.5 / Math.tan(MAPLIBRE_DEFAULT_FOV_RAD / 2); // 1.5

export function getUnifiedGlobeDiameterPx(width: number, height: number): number {
  const safeW = Math.max(Number.isFinite(width) && width > 0 ? width : 390, 180);
  const safeH = Math.max(Number.isFinite(height) && height > 0 ? height : 844, 180);
  const ratio = safeW < safeH ? UNIFIED_GLOBE_DIAMETER_RATIO : UNIFIED_GLOBE_LANDSCAPE_RATIO;
  return Math.max(120, Math.min(safeW, safeH) * ratio);
}

export function computeThreeGlobeCameraDistance(
  width: number,
  height: number,
  earthRadius = 60,
  fovDeg = 45
): number {
  const safeH = Math.max(Number.isFinite(height) && height > 0 ? height : 844, 180);
  const p = getUnifiedGlobeDiameterPx(width, safeH) / 2;
  const tanHalfVFov = Math.tan(((fovDeg * Math.PI) / 180) / 2);
  const k = (safeH / 2) / (p * tanHalfVFov);
  return Math.max(earthRadius * 1.65, earthRadius * Math.sqrt(1 + k * k));
}

export function computeMapLibreGlobeZoom(
  width: number,
  height: number,
  centerLatDeg = 24
): number {
  const safeH = Math.max(Number.isFinite(height) && height > 0 ? height : 844, 180);
  const p = getUnifiedGlobeDiameterPx(width, safeH) / 2;
  const camDist = MAPLIBRE_CAM_DIST_FACTOR * safeH;
  const globeRadiusPx = (p * p + p * Math.sqrt(p * p + camDist * camDist)) / camDist;
  const clampedLat = Math.max(-60, Math.min(60, Number.isFinite(centerLatDeg) ? centerLatDeg : 24));
  const worldSize = globeRadiusPx * 2 * Math.PI * Math.cos((clampedLat * Math.PI) / 180);
  return Math.max(0.05, Math.min(2.4, Math.log2(worldSize / 512)));
}

export function getUnifiedGlobeTopPaddingPx(width: number, height: number): number {
  const safeW = Math.max(Number.isFinite(width) && width > 0 ? width : 390, 180);
  const safeH = Math.max(Number.isFinite(height) && height > 0 ? height : 844, 180);
  if (safeW < safeH) {
    return Math.round(Math.min(92, Math.max(64, safeH * 0.11)));
  }
  return Math.round(Math.min(44, Math.max(18, safeH * 0.04)));
}

export function computeThreeGlobeTargetOffsetY(
  width: number,
  height: number,
  cameraDistance: number,
  fovDeg = 45
): number {
  const safeH = Math.max(Number.isFinite(height) && height > 0 ? height : 844, 180);
  const shiftPx = getUnifiedGlobeTopPaddingPx(width, safeH) / 2;
  const tanHalfVFov = Math.tan(((fovDeg * Math.PI) / 180) / 2);
  const worldHalfH = Math.max(cameraDistance, 100) * tanHalfVFov;
  return (shiftPx / (safeH / 2)) * worldHalfH;
}


