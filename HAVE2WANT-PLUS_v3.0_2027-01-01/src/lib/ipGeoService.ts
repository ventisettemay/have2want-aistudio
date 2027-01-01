import { buildApiUrl } from './apiConfig';
import { WORLD_COUNTRIES, isValidCoord } from './worldAtlas';

export interface IpGeoLocation {
  detected: boolean;
  countryCode: string | null;
  countryName: string | null;
  capital?: string;
  flag?: string;
  region?: string;
  city?: string;
  lat: number | null;
  lng: number | null;
  timezone: string;
  source: string;
  countryObj?: any | null;
}

const SESSION_CACHE_KEY = 'h2w_user_ip_geo_v1';

export async function detectUserIpGeo(): Promise<IpGeoLocation | null> {
  if (typeof sessionStorage !== 'undefined') {
    try {
      const cached = sessionStorage.getItem(SESSION_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as IpGeoLocation;
        if (parsed && typeof parsed.detected === 'boolean') return parsed;
      }
    } catch {
      // ignore storage errors
    }
  }

  try {
    const res = await fetch(buildApiUrl('/api/geo/ip'), {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const raw = await res.json();
    if (!raw || !raw.detected || !raw.countryCode) {
      return null;
    }

    const codeUpper = String(raw.countryCode).toUpperCase();
    const matched = WORLD_COUNTRIES.find(
      (c) => String(c.code || '').toUpperCase() === codeUpper || String((c as any).id || '').toUpperCase() === codeUpper
    ) || null;

    const lat = isValidCoord(raw.lat, raw.lng)
      ? Number(raw.lat)
      : matched && isValidCoord(matched.lat, matched.lng)
      ? matched.lat
      : null;
    const lng = isValidCoord(raw.lat, raw.lng)
      ? Number(raw.lng)
      : matched && isValidCoord(matched.lat, matched.lng)
      ? matched.lng
      : null;

    const enriched: IpGeoLocation = {
      detected: true,
      countryCode: codeUpper,
      countryName: matched?.name || raw.countryName || codeUpper,
      capital: matched?.capital || raw.city || '',
      flag: matched?.flag || '🌍',
      region: raw.region || '',
      city: raw.city || matched?.capital || '',
      lat,
      lng,
      timezone: raw.timezone && raw.timezone !== 'UTC' ? raw.timezone : matched?.timezone || 'UTC',
      source: raw.source || 'ip',
      countryObj: matched,
    };

    if (typeof sessionStorage !== 'undefined') {
      try {
        sessionStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(enriched));
      } catch {
        // ignore quota errors
      }
    }

    return enriched;
  } catch {
    return null;
  }
}
