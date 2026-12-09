// HAVE2WANT PLUS — T Rovesciata (Riorganizzazione Strutturale ⊥ — Opzione 1)
// 4 livelli verticali centrali (HOME: 0 Globo 3D, +1 Geopolitico, +2 Mappa 3D, +3 Meteo)
// e 11 pagine laterali specializzate (indici 0..10) con rotazione circolare modulo 11.
// HOME resta esclusivamente al centro verticale ed è esclusa dal carosello orizzontale.

import { isValidCoord } from './worldAtlas';

export type HorizontalPageId =
  | 'soccorso'
  | 'vetrina_pin'
  | 'pubblicita'
  | 'defiance'
  | 'chat'
  | 'marketplace'
  | 'supply_compare'
  | 'market_esterni'
  | 'km0'
  | 'actionflow'
  | 'profilo';

export type HorizontalPosition = number | null;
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

export const HOME_HORIZONTAL_INDEX: null = null;

export const HORIZONTAL_PAGES: readonly HorizontalPageDef[] = [
  { index: 0, id: 'soccorso', label: 'Soccorso', shortLabel: 'Soccorso', accentColor: '#ef4444', satelliteId: 'SOCCORSO_SAT' },
  { index: 1, id: 'vetrina_pin', label: 'Vetrina PIN', shortLabel: 'Vetrina PIN', accentColor: '#8b5cf6', satelliteId: 'PUBLISH_STORE_SAT' },
  { index: 2, id: 'pubblicita', label: 'Pubblicità', shortLabel: 'Pubblicità', accentColor: '#ffd700', satelliteId: 'CREATOR_ADS_SAT' },
  { index: 3, id: 'defiance', label: 'Pulse / Defiance', shortLabel: 'Pulse', accentColor: '#ec4899', satelliteId: 'DEFIANCE_PULSE_SAT' },
  { index: 4, id: 'chat', label: 'Chat & Videochat', shortLabel: 'Chat', accentColor: '#06b6d4', satelliteId: 'PI_CHAT_SAT' },
  { index: 5, id: 'marketplace', label: 'Marketplace Interno', shortLabel: 'Marketplace', accentColor: '#10b981', satelliteId: 'GLOBAL_MARKET_SAT' },
  { index: 6, id: 'supply_compare', label: 'Confronta & Risparmia', shortLabel: 'Confronta', accentColor: '#14b8a6' },
  { index: 7, id: 'market_esterni', label: 'Market Esterni', shortLabel: 'Esterni', accentColor: '#f97316', satelliteId: 'EXTERNAL_MARKET_SAT' },
  { index: 8, id: 'km0', label: 'Km0', shortLabel: 'Km0', accentColor: '#22c55e', satelliteId: 'KM0_SAT' },
  { index: 9, id: 'actionflow', label: 'ActionFlow', shortLabel: 'ActionFlow', accentColor: '#84cc16', satelliteId: 'ACTIONFLOW_SAT' },
  { index: 10, id: 'profilo', label: 'Profilo', shortLabel: 'Profilo', accentColor: '#a855f7' },
] as const;

// Disposizione verticale centrale dal basso (0) verso l'alto (+3)
export const VERTICAL_GLOBE_LEVELS: readonly VerticalLevelDef[] = [
  { level: 0, id: 'HOME', label: 'HOME · Globo 3D', shortLabel: 'Globo 3D', accentColor: '#00ff66' },
  { level: 1, id: 'GEOPOLITICO', label: 'Geopolitico', shortLabel: 'Geopolitico', accentColor: '#38bdf8' },
  { level: 2, id: 'MAPPA', label: 'Mappa 3D', shortLabel: 'Mappa 3D', accentColor: '#f59e0b' },
  { level: 3, id: 'METEO', label: 'Meteo Live', shortLabel: 'Meteo', accentColor: '#0ea5e9' },
] as const;

export interface InvertedTPosition {
  horizontalIndex: HorizontalPosition;
  verticalLevel: VerticalGlobeLevel;
}

export interface InvertedTRouteTarget {
  horizontalIndex: HorizontalPosition;
  verticalLevel?: VerticalGlobeLevel;
  satelliteChannel?: string | null;
  subTab?: string;
}

export function isHomeHorizontalPosition(index: number | null | undefined): index is null | undefined {
  return index === null || index === undefined;
}

export function wrapHorizontalIndex(index: number): number {
  const total = HORIZONTAL_PAGES.length; // 11
  if (!Number.isFinite(index)) return 0;
  return ((Math.round(index) % total) + total) % total;
}

export function normalizeHorizontalPosition(index: number | null | undefined): HorizontalPosition {
  if (isHomeHorizontalPosition(index)) return HOME_HORIZONTAL_INDEX;
  return wrapHorizontalIndex(index);
}

export function clampHorizontalIndex(index: number | null | undefined): HorizontalPosition {
  return normalizeHorizontalPosition(index);
}

export function stepHorizontalPosition(current: HorizontalPosition, step: 1 | -1): number {
  if (isHomeHorizontalPosition(current)) {
    // Da HOME: swipe LEFT (+1) entra in Marketplace Interno (5); swipe RIGHT (-1) entra in Chat & Videochat (4)
    return step > 0 ? 5 : 4;
  }
  return wrapHorizontalIndex(current + step);
}

export function clampVerticalLevel(level: number): VerticalGlobeLevel {
  if (!Number.isFinite(level)) return 0;
  const clamped = Math.max(0, Math.min(3, Math.round(level)));
  return clamped as VerticalGlobeLevel;
}

export function getHorizontalPage(index: number): HorizontalPageDef {
  return HORIZONTAL_PAGES[wrapHorizontalIndex(index)] || HORIZONTAL_PAGES[0];
}

export function getHorizontalPageOrNull(index: HorizontalPosition): HorizontalPageDef | null {
  if (isHomeHorizontalPosition(index)) return null;
  return getHorizontalPage(index);
}

export function getVerticalLevelDef(level: VerticalGlobeLevel): VerticalLevelDef {
  return VERTICAL_GLOBE_LEVELS[clampVerticalLevel(level)] || VERTICAL_GLOBE_LEVELS[0];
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
      return { horizontalIndex: 1, satelliteChannel: 'PUBLISH_STORE' };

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
    case 'PULSE':
    case 'VIDEO_CREATOR':
      return {
        horizontalIndex: 3,
        satelliteChannel: 'DEFIANCE_PULSE',
        subTab: key === 'VIDEO_CREATOR' ? 'VIDEO_CREATOR' : 'HUB',
      };

    case 'PI_CHAT_SAT':
    case 'CHAT':
    case 'VIDEO_CHAT':
      return {
        horizontalIndex: 4,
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
        horizontalIndex: 5,
        satelliteChannel: key === 'LAVORO' ? 'LAVORO' : 'SUPERMARKET',
        subTab: key === 'LAVORO' ? 'LAVORO' : key === 'BARATTO' ? 'BARATTO' : 'CATALOGO',
      };

    case 'SUPPLY_COMPARE_SAT':
    case 'SUPPLY_COMPARE':
    case 'COMPARE':
      return {
        horizontalIndex: 6,
        satelliteChannel: 'SUPPLY_COMPARE',
      };

    case 'EXTERNAL_MARKET_SAT':
    case 'EXTERNAL':
    case 'ESTERNI':
      return { horizontalIndex: 7, satelliteChannel: 'EXTERNAL' };

    case 'KM0_SAT':
    case 'KMZERO':
    case 'KM0':
      return { horizontalIndex: 8, satelliteChannel: 'KMZERO' };

    case 'ACTIONFLOW_SAT':
    case 'ACTIONFLOW':
      return { horizontalIndex: 9, satelliteChannel: 'ACTIONFLOW' };

    case 'PROFILO':
    case 'PROFILE':
    case 'WALLET':
    case 'PI_ADS':
    case 'PI_HUB':
      return {
        horizontalIndex: 10,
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

export function detectBrowserCountry<
  T extends { code?: string; timezone?: string }
>(countries: readonly T[]): T | null {
  if (!Array.isArray(countries) || countries.length === 0 || typeof window === 'undefined') {
    return null;
  }

  let tz = '';
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    tz = '';
  }

  if (tz) {
    const exactTz = countries.find(
      (c) => typeof c.timezone === 'string' && c.timezone.toLowerCase() === tz.toLowerCase()
    );
    if (exactTz) return exactTz;
  }

  const locales: string[] = [];
  if (typeof navigator !== 'undefined') {
    if (Array.isArray(navigator.languages)) locales.push(...navigator.languages);
    if (typeof navigator.language === 'string') locales.push(navigator.language);
  }

  for (const loc of locales) {
    const parts = String(loc || '').split(/[-_]/);
    if (parts.length >= 2) {
      const region = parts[parts.length - 1].toUpperCase();
      if (region.length === 2) {
        const byCode = countries.find((c) => (c.code || '').toUpperCase() === region);
        if (byCode) return byCode;
      }
    }
  }

  if (locales.some((l) => /^it\b/i.test(l))) {
    return countries.find((c) => (c.code || '').toUpperCase() === 'IT') || null;
  }

  return null;
}

export type SwipeAxisDirection = 'LEFT' | 'RIGHT' | 'UP' | 'DOWN' | null;

export function classifySwipeDirection(
  dx: number,
  dy: number,
  thresholdPx = 140
): SwipeAxisDirection {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX < thresholdPx && absY < thresholdPx) return null;

  if (absX >= absY * 1.25 && absX >= thresholdPx) {
    // dx < 0 = dito verso sinistra => pagina successiva
    return dx < 0 ? 'LEFT' : 'RIGHT';
  }
  if (absY >= absX * 1.25 && absY >= thresholdPx) {
    // dy < 0 = dito verso l'alto => sale livello verticale (0 -> 1 -> 2 -> 3)
    return dy < 0 ? 'UP' : 'DOWN';
  }
  return null;
}

export interface ViewportSwipeInput {
  dx: number;
  dy: number;
  durationMs: number;
  horizontalIndex: HorizontalPosition;
  verticalLevel: VerticalGlobeLevel;
  isGloboCanvas: boolean;
  isUrbanoCanvas: boolean;
  isOtherCanvas?: boolean;
  hitEarth: boolean;
  inVerticalEdgeBand: boolean;
  isHorizontalScroller: boolean;
  meteoOverlayOpen: boolean;
  meteoScrollTop: number;
}

export interface ViewportSwipeDecision {
  axis: 'HORIZONTAL' | 'VERTICAL' | null;
  nextHorizontalIndex?: HorizontalPosition;
  nextVerticalLevel?: VerticalGlobeLevel;
  restoreGlobeCamera?: boolean;
}

export function resolveViewportSwipe(input: ViewportSwipeInput): ViewportSwipeDecision {
  const {
    dx,
    dy,
    durationMs,
    horizontalIndex,
    verticalLevel,
    isGloboCanvas,
    isUrbanoCanvas,
    isOtherCanvas = false,
    hitEarth,
    inVerticalEdgeBand,
    isHorizontalScroller,
    meteoOverlayOpen,
    meteoScrollTop,
  } = input;

  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  const isHome = isHomeHorizontalPosition(horizontalIndex);

  if (isHome) {
    // Livello +2 (Mappa 3D MapLibre): preserva il pan libero al centro, consente cambio livello dai bordi o swipe verticale deciso (>= 140px)
    if (isUrbanoCanvas && verticalLevel === 2) {
      if (inVerticalEdgeBand) {
        const edgeDir = classifySwipeDirection(dx, dy, 140);
        if (edgeDir === 'UP' || edgeDir === 'DOWN') {
          const nextV = clampVerticalLevel(verticalLevel + (edgeDir === 'UP' ? 1 : -1));
          if (nextV !== verticalLevel) {
            return { axis: 'VERTICAL', nextVerticalLevel: nextV };
          }
        }
        return { axis: null };
      }
      const isQuickVerticalFlick = absY >= 140 && absY >= absX * 2.1 && durationMs <= 450;
      const isStrictFullVerticalSwipe = absY >= 220 && absY >= absX * 2.8;
      if (isQuickVerticalFlick || isStrictFullVerticalSwipe) {
        const nextV = clampVerticalLevel(verticalLevel + (dy < 0 ? 1 : -1));
        if (nextV !== verticalLevel) {
          return { axis: 'VERTICAL', nextVerticalLevel: nextV };
        }
      }
      return { axis: null };
    }

    // Livelli Globo 3D (0: HOME, +1: GEOPOLITICO, +3: METEO Radar 3D senza pannello)
    if (isGloboCanvas) {
      if (!hitEarth) {
        // Touch fuori dalla sfera terrestre (spazio aperto): swipe verticale e orizzontale diretti >= 140px
        const spaceDir = classifySwipeDirection(dx, dy, 140);
        if (spaceDir === 'UP' || spaceDir === 'DOWN') {
          const nextV = clampVerticalLevel(verticalLevel + (spaceDir === 'UP' ? 1 : -1));
          if (nextV !== verticalLevel) {
            return {
              axis: 'VERTICAL',
              nextVerticalLevel: nextV,
              restoreGlobeCamera: true,
            };
          }
          return { axis: null };
        }
        if ((spaceDir === 'LEFT' || spaceDir === 'RIGHT') && !isHorizontalScroller) {
          const nextH = stepHorizontalPosition(HOME_HORIZONTAL_INDEX, spaceDir === 'LEFT' ? 1 : -1);
          return {
            axis: 'HORIZONTAL',
            nextHorizontalIndex: nextH,
            restoreGlobeCamera: true,
          };
        }
        return { axis: null };
      }

      // Touch direttamente sulla sfera terrestre:
      // Drag orizzontali/diagonali ruotano il globo; swipe verticale deciso >= 140px cambia livello
      if (absY >= 140 && absY >= absX * 1.55) {
        const nextV = clampVerticalLevel(verticalLevel + (dy < 0 ? 1 : -1));
        if (nextV !== verticalLevel) {
          return {
            axis: 'VERTICAL',
            nextVerticalLevel: nextV,
            restoreGlobeCamera: true,
          };
        }
      }
      return { axis: null };
    }

    // Superfici HOME non-canvas (es. Pannello Meteo Live, barra superiore Urbano3D)
    const homeDir = classifySwipeDirection(dx, dy, 140);
    if (homeDir === 'UP' || homeDir === 'DOWN') {
      if (verticalLevel === 3 && meteoOverlayOpen && homeDir === 'DOWN' && meteoScrollTop > 4) {
        return { axis: null };
      }
      const nextV = clampVerticalLevel(verticalLevel + (homeDir === 'UP' ? 1 : -1));
      if (nextV !== verticalLevel) {
        return {
          axis: 'VERTICAL',
          nextVerticalLevel: nextV,
          restoreGlobeCamera: verticalLevel !== 2,
        };
      }
      return { axis: null };
    }
    if ((homeDir === 'LEFT' || homeDir === 'RIGHT') && !isHorizontalScroller && !isOtherCanvas) {
      const nextH = stepHorizontalPosition(HOME_HORIZONTAL_INDEX, homeDir === 'LEFT' ? 1 : -1);
      return { axis: 'HORIZONTAL', nextHorizontalIndex: nextH };
    }
    return { axis: null };
  }

  // Pagine orizzontali laterali (0..10): rotazione circolare modulo 11 (>= 140px)
  if (isGloboCanvas || isUrbanoCanvas || isOtherCanvas || isHorizontalScroller) {
    return { axis: null };
  }
  const wingDir = classifySwipeDirection(dx, dy, 140);
  if (wingDir === 'LEFT' || wingDir === 'RIGHT') {
    const nextH = stepHorizontalPosition(horizontalIndex, wingDir === 'LEFT' ? 1 : -1);
    if (nextH !== horizontalIndex) {
      return { axis: 'HORIZONTAL', nextHorizontalIndex: nextH };
    }
  }
  return { axis: null };
}

