// SERVIZIO TURN/STUN DINAMICO A COSTO ZERO — HAVE2WANT PLUS
// Chiede i relay al server (/api/rtc/ice) e ripiega su STUN pubblici: nessuna chiave nel client.

import {
  GOOGLE_PUBLIC_STUN_SERVERS,
  PUBLIC_FALLBACK_STUN_SERVERS,
  IceServerEntry,
} from './freeServicesConfig';
import { resolveApiUrl } from './apiConfig';

let cachedIceServers: IceServerEntry[] | null = null;
let cachedAt = 0;
const CACHE_TTL_MS = 10 * 60 * 1000;

export function getStaticFreeIceServers(): IceServerEntry[] {
  return [...GOOGLE_PUBLIC_STUN_SERVERS, ...PUBLIC_FALLBACK_STUN_SERVERS];
}

export async function getDynamicIceServers(timeoutMs = 2500): Promise<IceServerEntry[]> {
  const now = Date.now();
  if (cachedIceServers && now - cachedAt < CACHE_TTL_MS) {
    return cachedIceServers;
  }

  const base = [...GOOGLE_PUBLIC_STUN_SERVERS];

  if (typeof fetch !== 'function') {
    return [...base, ...PUBLIC_FALLBACK_STUN_SERVERS];
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const res = await fetch(resolveApiUrl('/api/rtc/ice'), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (timer) clearTimeout(timer);

    if (!res.ok) {
      return [...base, ...PUBLIC_FALLBACK_STUN_SERVERS];
    }

    const data = await res.json();
    const validEntries: IceServerEntry[] = Array.isArray(data?.iceServers)
      ? data.iceServers.filter(
          (item: IceServerEntry) => item && (typeof item.urls === 'string' || Array.isArray(item.urls))
        )
      : [];
    if (validEntries.length > 0) {
      cachedIceServers = [...base, ...validEntries];
      cachedAt = now;
      return cachedIceServers;
    }
  } catch {
    if (timer) clearTimeout(timer);
  }

  return [...base, ...PUBLIC_FALLBACK_STUN_SERVERS];
}

export function clearTurnCache(): void {
  cachedIceServers = null;
  cachedAt = 0;
}
