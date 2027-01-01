/**
 * Helper centrale per la risoluzione degli endpoint backend API (/api/*),
 * connettori multi-nodo (Turso, Upstash Redis, Cloudinary + fallback Firebase)
 * e cache browser locale TTL (localStorage + IndexedDB).
 */

export const MULTI_NODE_ENV_CONTRACT = {
  turso: ['TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN'] as const,
  upstashRedis: ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN'] as const,
  cloudinary: ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_UPLOAD_PRESET'] as const,
};

/**
 * Contratti endpoint multi-nodo.
 *
 * Implementato dal backend: solo `adCounters` (`GET|POST /api/ads/counter`).
 * Non implementati: `listings`, `shops`, `expiry`, `skuCompare`, `feedCache`,
 * `mediaUpload`. Restano dichiarati come contratto futuro e oggi nessun codice
 * li chiama; se venissero chiamati, il backend risponde `404 { error: 'Not found' }`.
 */
export const MULTI_NODE_ENDPOINTS = {
  listings: '/api/listings', // non implementato
  shops: '/api/shops', // non implementato
  expiry: '/api/expiry', // non implementato
  skuCompare: '/api/sku-compare', // non implementato
  feedCache: '/api/cache/feed', // non implementato
  adCounters: '/api/ads/counter',
  mediaUpload: '/api/media/upload', // non implementato
} as const;

export const DEFAULT_BROWSER_CACHE_TTL_MS = 5 * 60 * 1000;
const TTL_LS_PREFIX = 'h2w_ttl_cache_';
const TTL_IDB_NAME = 'h2w_multi_node_cache';
const TTL_IDB_STORE = 'kv_ttl';

interface TtlEnvelope<T> {
  value: T;
  expiresAt: number;
  updatedAt: number;
}

export function getApiBaseUrl(overrideBase?: string): string {
  const candidate =
    typeof overrideBase === 'string'
      ? overrideBase
      : (() => {
          try {
            return (import.meta as any)?.env?.VITE_API_BASE_URL;
          } catch {
            return '';
          }
        })();

  if (typeof candidate === 'string') {
    const trimmed = candidate.trim().replace(/\/+$/, '');
    if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
      return trimmed;
    }
  }
  return '';
}

export function resolveApiUrl(path: string, overrideBase?: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const base = getApiBaseUrl(overrideBase);
  return base ? `${base}${normalizedPath}` : normalizedPath;
}

export function buildApiUrl(path: string, overrideBase?: string): string {
  return resolveApiUrl(path, overrideBase);
}

function openTtlDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(TTL_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(TTL_IDB_STORE)) {
          db.createObjectStore(TTL_IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(key: string): Promise<TtlEnvelope<T> | null> {
  const db = await openTtlDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(TTL_IDB_STORE, 'readonly');
      const store = tx.objectStore(TTL_IDB_STORE);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as TtlEnvelope<T>) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet<T>(key: string, envelope: TtlEnvelope<T>): Promise<void> {
  const db = await openTtlDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(TTL_IDB_STORE, 'readwrite');
      const store = tx.objectStore(TTL_IDB_STORE);
      store.put(envelope, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbDelete(key: string): Promise<void> {
  const db = await openTtlDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(TTL_IDB_STORE, 'readwrite');
      tx.objectStore(TTL_IDB_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function setBrowserCacheTtl<T>(
  key: string,
  value: T,
  ttlMs: number = DEFAULT_BROWSER_CACHE_TTL_MS
): Promise<void> {
  const now = Date.now();
  const envelope: TtlEnvelope<T> = {
    value,
    updatedAt: now,
    expiresAt: now + Math.max(1000, ttlMs),
  };

  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(`${TTL_LS_PREFIX}${key}`, JSON.stringify(envelope));
    } catch {
      // ignore quota limits in localStorage, IndexedDB stores larger payloads
    }
  }

  await idbSet(key, envelope);
}

export async function getBrowserCacheTtl<T>(key: string): Promise<T | null> {
  const now = Date.now();

  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(`${TTL_LS_PREFIX}${key}`);
      if (raw) {
        const parsed = JSON.parse(raw) as TtlEnvelope<T>;
        if (parsed && typeof parsed.expiresAt === 'number' && parsed.expiresAt > now) {
          return parsed.value;
        }
        localStorage.removeItem(`${TTL_LS_PREFIX}${key}`);
      }
    } catch {
      // fallback to IndexedDB
    }
  }

  const idbRecord = await idbGet<T>(key);
  if (idbRecord && idbRecord.expiresAt > now) {
    return idbRecord.value;
  }
  if (idbRecord) {
    await idbDelete(key);
  }
  return null;
}

export async function clearBrowserCacheKey(key: string): Promise<void> {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(`${TTL_LS_PREFIX}${key}`);
    } catch {
      // ignore
    }
  }
  await idbDelete(key);
}

export interface MultiNodeRequestOptions<T> {
  cacheKey?: string;
  ttlMs?: number;
  fetchOptions?: RequestInit;
  firebaseFallback?: () => Promise<T>;
}

/**
 * Esegue una chiamata al ponte /api/* (Turso / Upstash Redis / Cloudinary)
 * usando cache browser TTL (localStorage + IndexedDB) e fallback automatico su Firebase.
 */
export async function fetchMultiNodeJson<T>(
  path: string,
  options: MultiNodeRequestOptions<T> = {}
): Promise<{ data: T; source: 'cache' | 'worker_api' | 'firebase_fallback' }> {
  const { cacheKey, ttlMs = DEFAULT_BROWSER_CACHE_TTL_MS, fetchOptions, firebaseFallback } = options;

  if (cacheKey) {
    const cached = await getBrowserCacheTtl<T>(cacheKey);
    if (cached !== null) {
      return { data: cached, source: 'cache' };
    }
  }

  if (typeof fetch === 'function') {
    try {
      const response = await fetch(buildApiUrl(path), {
        headers: {
          'Content-Type': 'application/json',
          ...(fetchOptions?.headers || {}),
        },
        ...fetchOptions,
      });
      if (response.ok) {
        const data = (await response.json()) as T;
        if (cacheKey) {
          await setBrowserCacheTtl(cacheKey, data, ttlMs);
        }
        return { data, source: 'worker_api' };
      }
    } catch {
      // fallback su Firebase sotto
    }
  }

  if (firebaseFallback) {
    const data = await firebaseFallback();
    if (cacheKey) {
      await setBrowserCacheTtl(cacheKey, data, ttlMs);
    }
    return { data, source: 'firebase_fallback' };
  }

  throw new Error(`Endpoint multi-nodo non disponibile: ${path}`);
}
