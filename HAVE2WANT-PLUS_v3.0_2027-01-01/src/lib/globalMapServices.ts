// Servizio unificato globale per Livello 2 Mappa (Map)
// - Validazione geografica stretta (esclude longitudine 0° non valida e coordinate nulle)
// - MET Norway MetAlerts 2.0 / CAP ufficiali
// - TomTom Traffic Flow & Incidents (solo proxy server-side)
// - OpenStreetMap Overpass + Transitland v2 (stazioni treni/metro/bus e tabelloni orari)
// - KartaView & Panoramax open-source Street View

import { buildApiUrl } from './apiConfig';

export function isStrictGlobalCoord(lat: unknown, lng: unknown): lat is number {
  const nLat = typeof lat === 'number' ? lat : typeof lat === 'string' && lat.trim() !== '' ? Number(lat) : NaN;
  const nLng = typeof lng === 'number' ? lng : typeof lng === 'string' && lng.trim() !== '' ? Number(lng) : NaN;
  if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) return false;
  if (nLat < -90 || nLat > 90 || nLng < -180 || nLng > 180) return false;
  if (nLat === 0 && nLng === 0) return false;
  // Esclude longitudine 0° non valida (evita colonna verticale di PIN lungo il meridiano 0°)
  if (Math.abs(nLng) < 0.0001) return false;
  return true;
}

export interface GlobalMetAlert {
  id: string;
  event: string;
  title: string;
  area: string;
  severity: string;
  certainty: string;
  awarenessLevel: string;
  color: string;
  description: string;
  instruction: string;
  onset: string;
  expires: string;
  lat: number | null;
  lng: number | null;
}

export async function fetchGlobalMetAlerts(
  lat?: number | null,
  lng?: number | null,
  radiusKm = 180
): Promise<{ source: string; totalActive: number; alerts: GlobalMetAlert[]; error?: string }> {
  try {
    const params = new URLSearchParams();
    if (typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng)) {
      params.set('lat', lat.toFixed(4));
      params.set('lng', lng.toFixed(4));
      params.set('radiusKm', String(radiusKm));
    }
    const qs = params.toString();
    const res = await fetch(buildApiUrl(`/api/weather/metalerts${qs ? `?${qs}` : ''}`));
    if (!res.ok) {
      return { source: 'MET Norway MetAlerts 2.0 (CAP)', totalActive: 0, alerts: [], error: `HTTP ${res.status}` };
    }
    const data = await res.json();
    return {
      source: data.source || 'MET Norway MetAlerts 2.0 (CAP)',
      totalActive: Number(data.totalActive || 0),
      alerts: Array.isArray(data.alerts) ? data.alerts : [],
    };
  } catch (err: any) {
    return { source: 'MET Norway MetAlerts 2.0 (CAP)', totalActive: 0, alerts: [], error: err?.message };
  }
}

export interface GlobalTrafficIncident {
  id: string;
  category: number;
  delaySeconds: number;
  magnitude: number;
  description: string;
  from: string;
  to: string;
  lengthMeters: number;
  lat: number;
  lng: number;
}

export async function fetchTomTomStatus(): Promise<boolean> {
  try {
    const res = await fetch(buildApiUrl('/api/tomtom/status'));
    if (!res.ok) return false;
    const data = await res.json();
    return Boolean(data?.configured);
  } catch {
    return false;
  }
}

export async function fetchTomTomIncidents(
  minLng: number,
  minLat: number,
  maxLng: number,
  maxLat: number
): Promise<{ configured: boolean; incidents: GlobalTrafficIncident[]; message?: string }> {
  try {
    if (
      !Number.isFinite(minLng) ||
      !Number.isFinite(minLat) ||
      !Number.isFinite(maxLng) ||
      !Number.isFinite(maxLat) ||
      minLng >= maxLng ||
      minLat >= maxLat ||
      maxLng - minLng > 2.5 ||
      maxLat - minLat > 2.5
    ) {
      return { configured: false, incidents: [] };
    }
    const bbox = `${minLng.toFixed(4)},${minLat.toFixed(4)},${maxLng.toFixed(4)},${maxLat.toFixed(4)}`;
    const res = await fetch(buildApiUrl(`/api/tomtom/traffic-incidents?bbox=${encodeURIComponent(bbox)}`));
    if (!res.ok) return { configured: false, incidents: [] };
    const data = await res.json();
    return {
      configured: Boolean(data?.configured),
      incidents: Array.isArray(data?.incidents) ? data.incidents : [],
      message: data?.message,
    };
  } catch {
    return { configured: false, incidents: [] };
  }
}

export interface GlobalTransitStation {
  id: string;
  name: string;
  transitType: 'train' | 'subway' | 'tram' | 'ferry' | 'bus';
  lat: number;
  lng: number;
  operator: string;
  network: string;
  lines: string[];
  wheelchair: string | null;
  source: string;
  onestopId: string | null;
}

export interface GlobalTransitDeparture {
  routeShortName: string;
  routeLongName: string;
  headsign: string;
  departureTime: string;
  arrivalTime: string;
  realtime: boolean;
  delaySeconds: number | null;
}

export async function fetchGlobalTransitStations(
  lat: number,
  lng: number,
  radiusM = 1500
): Promise<{
  source: string;
  overpassAvailable: boolean;
  transitlandConfigured: boolean;
  stations: GlobalTransitStation[];
  message?: string;
}> {
  if (!isStrictGlobalCoord(lat, lng)) {
    return { source: 'OpenStreetMap Overpass', overpassAvailable: false, transitlandConfigured: false, stations: [] };
  }
  try {
    const res = await fetch(
      buildApiUrl(`/api/transit/global?lat=${lat.toFixed(5)}&lng=${lng.toFixed(5)}&radius=${Math.round(radiusM)}`)
    );
    if (!res.ok) {
      return { source: 'OpenStreetMap Overpass', overpassAvailable: false, transitlandConfigured: false, stations: [] };
    }
    const data = await res.json();
    const stations: GlobalTransitStation[] = Array.isArray(data?.stations)
      ? data.stations.filter((s: any) => s && isStrictGlobalCoord(s.lat, s.lng))
      : [];
    return {
      source: data.source || 'OpenStreetMap Overpass',
      overpassAvailable: Boolean(data.overpassAvailable),
      transitlandConfigured: Boolean(data.transitlandConfigured),
      stations,
      message: data.message,
    };
  } catch {
    return { source: 'OpenStreetMap Overpass', overpassAvailable: false, transitlandConfigured: false, stations: [] };
  }
}

export async function fetchGlobalTransitDepartures(onestopId: string): Promise<{
  transitlandConfigured: boolean;
  source: string;
  departures: GlobalTransitDeparture[];
  message?: string;
}> {
  if (!onestopId) {
    return { transitlandConfigured: false, source: 'Transitland API v2', departures: [] };
  }
  try {
    const res = await fetch(buildApiUrl(`/api/transit/global?onestopId=${encodeURIComponent(onestopId)}`));
    if (!res.ok) return { transitlandConfigured: false, source: 'Transitland API v2', departures: [] };
    const data = await res.json();
    return {
      transitlandConfigured: Boolean(data?.transitlandConfigured),
      source: data?.source || 'Transitland API v2',
      departures: Array.isArray(data?.departures) ? data.departures : [],
      message: data?.message,
    };
  } catch {
    return { transitlandConfigured: false, source: 'Transitland API v2', departures: [] };
  }
}

export interface KartaViewPhoto {
  id: string;
  provider: 'KARTAVIEW';
  imageUrl: string;
  lat: number;
  lng: number;
  capturedAt?: string;
  compassAngle?: number | null;
}

export async function fetchKartaViewPhotos(lat: number, lng: number): Promise<KartaViewPhoto[]> {
  if (!isStrictGlobalCoord(lat, lng)) return [];
  try {
    const res = await fetch(
      buildApiUrl(`/api/streetview/kartaview?lat=${lat.toFixed(5)}&lng=${lng.toFixed(5)}`)
    );
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.photos) ? data.photos : [];
  } catch {
    return [];
  }
}

export function getBrowserLanguageTag(): string {
  try {
    const raw = (typeof navigator !== 'undefined' && navigator.language) || 'it-IT';
    return raw.split('-')[0].toLowerCase() || 'it';
  } catch {
    return 'it';
  }
}
