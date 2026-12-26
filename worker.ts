// Cloudflare Worker autonomo per Urbano3D / HAVE2WANT PLUS
// Gestisce le API /api/* senza esporre secret al frontend e mantenendo i contratti identici a server.ts

import {
  hasFirebaseServiceAccount,
  mintFirebaseCustomToken,
  normalizePiFirebaseUid,
  resolveFirebaseServiceAccount,
  getGoogleDatastoreAccessToken,
  type FirebaseTokenEnv,
} from './server/firebaseAuthToken';
import {
  acquireIdempotencyLock,
  hasIdempotencyLock,
  releaseIdempotencyLock,
  resetMemoryIdempotencyForTests,
  resolveIdempotencyScope,
  type D1DatabaseLike,
  type IdempotencyEnv,
} from './server/idempotencyStore';
import {
  executeServerA2uPayout,
  getA2uSigningReadiness,
  type HorizonSignerFn,
  type PiA2uEnv,
} from './server/piA2uService';
import {
  executeServerWalletPointsSync,
  refundWithdrawalPoints,
  reserveAndDebitWithdrawalPoints,
  recordPiPayment,
  type WalletSyncEnv,
} from './server/firestoreWalletSync';
import { runAiAssist, type AiAssistEnv } from './server/aiAssist';
import { runMerchantAi } from './server/merchantAi';
import {
  buildIntegrationsStatus,
  isApiPath,
} from './server/integrationsStatus';
import {
  BASE_PRICE_USD,
  DURATION_FACTORS,
  LAUNCH_COEFFICIENT,
  PRICE_LOCK_SCHEMA,
  SUPPORTED_DURATIONS,
  listCountries,
} from './server/pricing/core';
import {
  PriceLockError,
  computePricingQuote,
  consumePriceLock,
  createPriceLock,
  getPriceLock,
} from './server/pricing/priceLock';
import { D1PriceLockStore } from './server/pricing/priceLockD1';
import { getCurrencyCatalog } from './server/pricing/currencyCatalog';
import {
  deleteAdsRow,
  loadAdsSnapshot,
  saveAdsRow,
} from './server/adsStore';
import { reconcileA2uWithdrawal } from './server/a2uReconciliation';
import {
  confirmHandshake,
  createHandshake,
  resolveUserIdFromHeaders,
} from './server/handshakeService';
import {
  MAX_MEDIA_BYTES,
  getMedia,
  putMedia,
} from './server/mediaStore';
import {
  buildPublicShopUrl,
  generateShopQrSvg,
  isValidPublicShopId,
  normalizeOrigin,
} from './server/shopQr';
import {
  buildShopPwaManifest,
  buildShopServiceWorkerJs,
  fetchPublicShopFromFirestore,
  renderPublicShopHtml,
  renderPublicShopNotFoundHtml,
} from './server/shopPublicPage';

export interface WorkerEnv
  extends FirebaseTokenEnv,
    IdempotencyEnv,
    PiA2uEnv,
    WalletSyncEnv,
    AiAssistEnv {
  PI_API_KEY?: string;
  VITE_PI_SANDBOX?: string;
  ALLOWED_ORIGINS?: string;
  WINDY_WEBCAMS_API_KEY?: string;
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
  TURSO_DATABASE_URL?: string;
  TURSO_AUTH_TOKEN?: string;
  POSTHOG_API_KEY?: string;
  POSTHOG_HOST?: string;
  TOMTOM_API_KEY?: string;
  CF_ACCOUNT_ID?: string;
  CF_API_TOKEN?: string;
  CLOUDINARY_CLOUD_NAME?: string;
  CLOUDINARY_UPLOAD_PRESET?: string;
  GROQ_API_KEY?: string;
  DB?: D1DatabaseLike;
  PRICE_LOCK_HMAC_SECRET?: string;
  AD_SESSION_SECRET?: string;
}

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 30;
const workerRateLimitStore = new Map<string, { count: number; windowStart: number }>();

export interface WorkerExecutionContext {
  waitUntil?: (promise: Promise<unknown>) => void;
}

export interface WorkerRequestHooks {
  horizonSigner?: HorizonSignerFn;
}

interface PiOrderPayload {
  v: 1;
  uid: string;
  amountPi: number;
  metadata: Record<string, unknown>;
  iat: number;
  exp: number;
  nonce: string;
}

const PI_ORDER_TTL_MS = 30 * 60 * 1000;

const VALIDATION_KEY =
  '41d098c27068bf811f67caeefe5dc094a6304c413d84b17e9e0c5ae364e3af4ac4086bc073ce287d5bdc3f21cdf45a09ea1f1a842d5a6ccd784777aae7a286b7';
const PI_API_BASE = 'https://api.minepi.com/v2';
const RAINVIEWER_MAPS_URL = 'https://api.rainviewer.com/public/weather-maps.json';
const OVERPASS_CACHE_TTL_MS = 5 * 60 * 1000;
const workerOverpassCache = new Map<string, { data: any; timestamp: number }>();
const workerOverpassInFlight = new Map<string, Promise<any>>();

const WORKER_ALLOWED_UPLOAD_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);
const WORKER_FORBIDDEN_UPLOAD_MIME = [/html/i, /svg/i, /javascript/i, /ecmascript/i, /xml/i, /php/i, /x-sh/i];
const WORKER_MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export function resetWorkerDeduplicationStateForTests() {
  resetMemoryIdempotencyForTests();
  workerOverpassCache.clear();
  workerOverpassInFlight.clear();
  workerRateLimitStore.clear();
}

async function checkWorkerRateLimit(
  request: Request
): Promise<{ allowed: boolean; remaining: number; resetAt: number }> {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const cache = getDefaultCache();
  const cacheKey = `ratelimit:${ip}`;

  if (cache) {
    try {
      const cached = await cache.match(new Request(`https://ratelimit.internal/${cacheKey}`));
      if (cached) {
        const data: any = await cached.json();
        const now = Date.now();
        if (now - data.windowStart < RATE_LIMIT_WINDOW_MS) {
          if (data.count >= RATE_LIMIT_MAX_REQUESTS) {
            return { allowed: false, remaining: 0, resetAt: data.windowStart + RATE_LIMIT_WINDOW_MS };
          }
          data.count++;
          const response = new Response(JSON.stringify(data), {
            headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60' },
          });
          await cache.put(new Request(`https://ratelimit.internal/${cacheKey}`), response);
          return {
            allowed: true,
            remaining: RATE_LIMIT_MAX_REQUESTS - data.count,
            resetAt: data.windowStart + RATE_LIMIT_WINDOW_MS,
          };
        }
      }
      const now = Date.now();
      const freshData = { count: 1, windowStart: now };
      await cache.put(
        new Request(`https://ratelimit.internal/${cacheKey}`),
        new Response(JSON.stringify(freshData), {
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60' },
        })
      );
      return { allowed: true, remaining: RATE_LIMIT_MAX_REQUESTS - 1, resetAt: now + RATE_LIMIT_WINDOW_MS };
    } catch {
      // fallback a store in-memory
    }
  }

  const now = Date.now();
  const rec = workerRateLimitStore.get(cacheKey);
  if (!rec || now - rec.windowStart >= RATE_LIMIT_WINDOW_MS) {
    workerRateLimitStore.set(cacheKey, { count: 1, windowStart: now });
    return { allowed: true, remaining: RATE_LIMIT_MAX_REQUESTS - 1, resetAt: now + RATE_LIMIT_WINDOW_MS };
  }
  if (rec.count >= RATE_LIMIT_MAX_REQUESTS) {
    return { allowed: false, remaining: 0, resetAt: rec.windowStart + RATE_LIMIT_WINDOW_MS };
  }
  rec.count++;
  return { allowed: true, remaining: RATE_LIMIT_MAX_REQUESTS - rec.count, resetAt: rec.windowStart + RATE_LIMIT_WINDOW_MS };
}

const PUBLIC_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Idempotency-Key, X-Firebase-Token, X-User-Id, X-Pi-Token, X-Ad-Session',
};

const NO_CACHE_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  Pragma: 'no-cache',
};

// Stato pubblicitario in memoria (idratato da D1 quando env.DB è configurato)
const workerCreativeProjects = new Map<string, any>();
const workerCreativeMedia = new Map<string, any>();
const workerAdCampaigns = new Map<string, any>();
const workerAdCreatives = new Map<string, any>();
const workerAdCounters = new Map<string, any>();
const workerAdImpressions = new Map<string, any>();
const workerAdsHydratedDbs = new WeakSet<D1DatabaseLike>();

async function ensureWorkerAdsHydrated(env: WorkerEnv): Promise<void> {
  if (!env.DB || workerAdsHydratedDbs.has(env.DB)) return;
  const snapshot = await loadAdsSnapshot(env);
  if (snapshot) {
    for (const [k, v] of snapshot.campaigns) workerAdCampaigns.set(k, v);
    for (const [k, v] of snapshot.creatives) workerAdCreatives.set(k, v);
    for (const [k, v] of snapshot.impressions) workerAdImpressions.set(k, v);
    for (const [k, v] of snapshot.counters) workerAdCounters.set(k, v);
    for (const [k, v] of snapshot.projects) workerCreativeProjects.set(k, v);
    for (const [k, v] of snapshot.media) workerCreativeMedia.set(k, v);
    workerAdsHydratedDbs.add(env.DB);
  }
}

function readAdCounters(key = 'global'): { impressions: number; clicks: number; certified: number } {
  return workerAdCounters.get(key) || { impressions: 0, clicks: 0, certified: 0 };
}

async function incrementAdCounters(
  env: WorkerEnv,
  key: string,
  delta: { impressions?: number; clicks?: number; certified?: number }
): Promise<{ impressions: number; clicks: number; certified: number }> {
  const current = readAdCounters(key);
  const next = {
    impressions: current.impressions + (delta.impressions || 0),
    clicks: current.clicks + (delta.clicks || 0),
    certified: current.certified + (delta.certified || 0),
  };
  workerAdCounters.set(key, next);
  await saveAdsRow(env, 'counter', key, next);
  return next;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(input.length / 4) * 4, '=');
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

async function hmacSha256Base64Url(secret: string, message: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return base64UrlEncode(new Uint8Array(sig));
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function signAdSessionToken(
  payload: Record<string, unknown>,
  secret: string
): Promise<string> {
  const body = base64UrlEncode(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await hmacSha256Base64Url(secret, body);
  return `${body}.${sig}`;
}

async function verifyAdSessionToken(
  token: string,
  secret: string
): Promise<{ valid: boolean; payload?: Record<string, any>; error?: string }> {
  const parts = String(token || '').split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, error: 'Formato token non valido' };
  }
  const expected = await hmacSha256Base64Url(secret, parts[0]);
  if (!timingSafeEqual(expected, parts[1])) {
    return { valid: false, error: 'Firma token non valida' };
  }
  try {
    const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[0])));
    if (typeof payload?.expiresAt === 'number' && Date.now() > payload.expiresAt) {
      return { valid: false, error: 'Token scaduto' };
    }
    return { valid: true, payload };
  } catch {
    return { valid: false, error: 'Payload token non valido' };
  }
}

function workerPriceLockError(err: unknown, corsHeaders: Record<string, string>): Response {
  if (err instanceof PriceLockError) {
    return jsonResponse(
      {
        success: false,
        code: err.code,
        error: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
      err.status,
      NO_CACHE_HEADERS,
      corsHeaders
    );
  }
  return jsonResponse(
    {
      success: false,
      code: 'pricing-error',
      error: (err as Error)?.message || 'Errore servizio prezzi',
    },
    502,
    NO_CACHE_HEADERS,
    corsHeaders
  );
}

function getConfiguredPiApiKey(env: WorkerEnv): string {
  const key = typeof env?.PI_API_KEY === 'string' ? env.PI_API_KEY.trim() : '';
  if (!key || key === 'MY_PI_API_KEY' || key === 'PLACEHOLDER') return '';
  return key;
}

function isSandboxMode(env: WorkerEnv): boolean {
  return String(env?.VITE_PI_SANDBOX || '').toLowerCase() === 'true';
}

function resolvePiCorsHeaders(
  request: Request,
  env: WorkerEnv
): { headers: Record<string, string>; blocked: boolean } {
  const rawList = typeof env?.ALLOWED_ORIGINS === 'string' ? env.ALLOWED_ORIGINS.trim() : '';
  if (!rawList) {
    return { headers: PUBLIC_CORS_HEADERS, blocked: false };
  }
  const allowed = rawList.split(',').map((s) => s.trim()).filter(Boolean);
  if (allowed.length === 0) {
    return { headers: PUBLIC_CORS_HEADERS, blocked: false };
  }
  const reqOrigin = request.headers.get('Origin');
  if (reqOrigin && allowed.includes(reqOrigin)) {
    return {
      headers: {
        'Access-Control-Allow-Origin': reqOrigin,
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers':
          'Content-Type, Authorization, Idempotency-Key, X-Firebase-Token',
        Vary: 'Origin',
      },
      blocked: false,
    };
  }
  return {
    headers: {
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers':
        'Content-Type, Authorization, Idempotency-Key, X-Firebase-Token',
    },
    blocked: Boolean(reqOrigin),
  };
}

function jsonResponse(
  payload: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
  corsHeaders: Record<string, string> = PUBLIC_CORS_HEADERS
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=(self), payment=(self)',
      ...corsHeaders,
      ...extraHeaders,
    },
  });
}

function isValidPiIdentifier(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return trimmed.length >= 3 && trimmed.length <= 128 && /^[A-Za-z0-9_.:-]+$/.test(trimmed);
}

function isAllowedRainViewerUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    return (
      parsed.hostname === 'tilecache.rainviewer.com' ||
      parsed.hostname === 'api.rainviewer.com'
    );
  } catch {
    return false;
  }
}

async function parseJsonBody(request: Request): Promise<Record<string, any> | null> {
  try {
    const text = await request.text();
    if (!text) return {};
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return null;
  }
}

function getDefaultCache(): Cache | null {
  try {
    if (typeof caches !== 'undefined' && (caches as any)?.default) {
      return (caches as any).default as Cache;
    }
  } catch {
    // non disponibile fuori dal runtime Cloudflare Worker
  }
  return null;
}

function extractBearerToken(request: Request, body: Record<string, any>): string {
  const auth = request.headers.get('Authorization') || '';
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return typeof body?.accessToken === 'string' ? body.accessToken.trim() : '';
}

async function createPiOrderToken(
  secret: string,
  uid: string,
  amountPi: number,
  metadata: Record<string, unknown> = {}
): Promise<{ orderId: string; payload: PiOrderPayload }> {
  const now = Date.now();
  const payload: PiOrderPayload = {
    v: 1,
    uid,
    amountPi,
    metadata,
    iat: now,
    exp: now + PI_ORDER_TTL_MS,
    nonce: base64UrlEncode(crypto.getRandomValues(new Uint8Array(9))),
  };
  const encoded = base64UrlEncode(new TextEncoder().encode(JSON.stringify(payload)));
  const signature = await hmacSha256Base64Url(secret, encoded);
  return { orderId: `ord_${encoded}.${signature}`, payload };
}

async function verifyPiOrderToken(
  secret: string,
  token: unknown
): Promise<{ ok: boolean; payload?: PiOrderPayload; error?: string }> {
  if (typeof token !== 'string' || !token.startsWith('ord_')) {
    return { ok: false, error: 'Ordine di pagamento assente o non valido.' };
  }
  const [encoded, signature] = token.slice(4).split('.');
  if (!encoded || !signature) return { ok: false, error: 'Ordine di pagamento malformato.' };

  const expected = await hmacSha256Base64Url(secret, encoded);
  if (!timingSafeEqual(expected, signature)) {
    return { ok: false, error: "Firma dell'ordine non valida." };
  }

  let payload: PiOrderPayload;
  try {
    payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(encoded)));
  } catch {
    return { ok: false, error: 'Ordine di pagamento illeggibile.' };
  }
  if (payload?.v !== 1 || typeof payload.uid !== 'string' || !Number.isFinite(payload.amountPi)) {
    return { ok: false, error: "Contenuto dell'ordine non valido." };
  }
  if (typeof payload.exp !== 'number' || payload.exp < Date.now()) {
    return { ok: false, error: 'Ordine di pagamento scaduto.' };
  }
  return { ok: true, payload };
}

async function verifyPiCaller(
  request: Request,
  body: Record<string, any>
): Promise<{ ok: boolean; uid?: string; status?: number; error?: string }> {
  const accessToken = extractBearerToken(request, body);
  if (!accessToken) {
    return { ok: false, status: 401, error: 'accessToken Pi Pioneer obbligatorio.' };
  }
  try {
    const meRes = await fetch(`${PI_API_BASE}/me`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
      redirect: 'error',
    });
    if (!meRes.ok) {
      return { ok: false, status: 401, error: 'Sessione Pi Pioneer non valida o scaduta (/v2/me).' };
    }
    const meData: any = await meRes.json().catch(() => ({}));
    const uid = String(meData?.uid || '');
    if (!uid) return { ok: false, status: 401, error: 'Identità Pi priva di uid.' };
    return { ok: true, uid };
  } catch (err: any) {
    return { ok: false, status: 502, error: err?.message || 'Errore verifica identità Pi' };
  }
}

export async function handleWorkerRequest(
  request: Request,
  env: WorkerEnv = {},
  ctx?: WorkerExecutionContext,
  hooks?: WorkerRequestHooks
): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();
  const isProtectedRoute =
    pathname.startsWith('/api/pi/') ||
    pathname.startsWith('/api/auth/') ||
    pathname.startsWith('/api/wallet/');
  const corsResult = isProtectedRoute
    ? resolvePiCorsHeaders(request, env)
    : { headers: PUBLIC_CORS_HEADERS, blocked: false };
  const piCors = {
    headers: { ...corsResult.headers },
    blocked: corsResult.blocked,
  };

  // CORS Preflight
  if (method === 'OPTIONS') {
    if (isProtectedRoute && piCors.blocked) {
      return jsonResponse({ error: 'Origine non autorizzata' }, 403, {}, piCors.headers);
    }
    return new Response(null, {
      status: 204,
      headers: piCors.headers,
    });
  }

  if (isProtectedRoute && piCors.blocked) {
    return jsonResponse(
      { error: 'Origine non autorizzata per API protette' },
      403,
      {},
      piCors.headers
    );
  }

  // Rate limiting per endpoint /api/pi/*
  if (pathname.startsWith('/api/pi/')) {
    const { allowed, remaining, resetAt } = await checkWorkerRateLimit(request);
    const rateLimitHeaders = {
      'X-RateLimit-Limit': RATE_LIMIT_MAX_REQUESTS.toString(),
      'X-RateLimit-Remaining': remaining.toString(),
      'X-RateLimit-Reset': Math.ceil(resetAt / 1000).toString(),
    };

    if (!allowed) {
      console.warn(`[RATE_LIMIT] Worker /api/pi/* blocked for IP ${request.headers.get('CF-Connecting-IP') || 'unknown'}`);
      return jsonResponse(
        {
          success: false,
          error: 'Rate limit superato: troppe richieste. Riprovare tra 60 secondi.',
          retryAfter: Math.ceil((resetAt - Date.now()) / 1000),
        },
        429,
        rateLimitHeaders,
        piCors.headers
      );
    }
    Object.assign(piCors.headers, rateLimitHeaders);
  }

  // Validazione richieste Pi endpoints (solo mutanti)
  if (pathname.startsWith('/api/pi/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const contentType = request.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return jsonResponse({ success: false, error: 'Content-Type application/json obbligatorio' }, 400, {}, piCors.headers);
    }
  }

  // Verifica dominio Pi Network (/.well-known/validation-key.txt & /validation-key.txt)
  if (
    method === 'GET' &&
    (pathname === '/validation-key.txt' || pathname === '/.well-known/validation-key.txt')
  ) {
    return new Response(VALIDATION_KEY, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        ...PUBLIC_CORS_HEADERS,
        ...NO_CACHE_HEADERS,
      },
    });
  }

  // 0. Public Store Web Page, QR SVG & Installable PWA routes (Firestore shops/{shopId})
  if (method === 'GET' && pathname.startsWith('/api/shop/public/')) {
    const subPath = pathname.slice('/api/shop/public/'.length);
    const isQr = subPath.endsWith('/qr.svg');
    const rawId = isQr ? subPath.slice(0, -'/qr.svg'.length) : subPath;
    const shopId = decodeURIComponent(rawId || '').trim();
    if (!shopId || shopId.includes('/') || !isValidPublicShopId(shopId)) {
      return jsonResponse({ success: false, error: 'ID attività non valido.' }, 400, NO_CACHE_HEADERS);
    }
    const shop = await fetchPublicShopFromFirestore(shopId, env);
    if (!shop) {
      return jsonResponse({ success: false, error: 'Attività non trovata.' }, 404, NO_CACHE_HEADERS);
    }
    const origin = normalizeOrigin(url.origin);
    if (isQr) {
      const svg = generateShopQrSvg(buildPublicShopUrl(origin, shop.id), shop.name);
      return new Response(svg, {
        status: 200,
        headers: {
          'Content-Type': 'image/svg+xml; charset=utf-8',
          ...PUBLIC_CORS_HEADERS,
          ...NO_CACHE_HEADERS,
        },
      });
    }
    return jsonResponse(
      {
        success: true,
        publicUrl: buildPublicShopUrl(origin, shop.id),
        manifestUrl: `/negozio/${encodeURIComponent(shop.id)}/manifest.webmanifest`,
        qrUrl: `/api/shop/public/${encodeURIComponent(shop.id)}/qr.svg`,
        shop,
      },
      200,
      NO_CACHE_HEADERS
    );
  }

  if (method === 'GET' && pathname.startsWith('/negozio/')) {
    const rest = pathname.slice('/negozio/'.length);
    if (rest.endsWith('/manifest.webmanifest')) {
      const shopId = decodeURIComponent(rest.slice(0, -'/manifest.webmanifest'.length)).trim();
      if (!shopId || shopId.includes('/') || !isValidPublicShopId(shopId)) {
        return jsonResponse({ success: false, error: 'Attività non trovata.' }, 404, NO_CACHE_HEADERS);
      }
      const shop = await fetchPublicShopFromFirestore(shopId, env);
      if (!shop) {
        return jsonResponse({ success: false, error: 'Attività non trovata.' }, 404, NO_CACHE_HEADERS);
      }
      const origin = normalizeOrigin(url.origin);
      return new Response(JSON.stringify(buildShopPwaManifest(shop, origin), null, 2), {
        status: 200,
        headers: {
          'Content-Type': 'application/manifest+json; charset=utf-8',
          ...PUBLIC_CORS_HEADERS,
          ...NO_CACHE_HEADERS,
        },
      });
    }
    if (rest.endsWith('/sw.js')) {
      const shopId = decodeURIComponent(rest.slice(0, -'/sw.js'.length)).trim();
      if (!shopId || shopId.includes('/') || !isValidPublicShopId(shopId)) {
        return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain', ...NO_CACHE_HEADERS } });
      }
      return new Response(buildShopServiceWorkerJs(shopId), {
        status: 200,
        headers: {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Service-Worker-Allowed': `/negozio/${encodeURIComponent(shopId)}`,
          ...NO_CACHE_HEADERS,
        },
      });
    }
    if (rest && !rest.includes('/')) {
      const shopId = decodeURIComponent(rest).trim();
      if (!isValidPublicShopId(shopId)) {
        return new Response(renderPublicShopNotFoundHtml(shopId), {
          status: 404,
          headers: { 'Content-Type': 'text/html; charset=utf-8', ...NO_CACHE_HEADERS },
        });
      }
      const shop = await fetchPublicShopFromFirestore(shopId, env);
      if (!shop) {
        return new Response(renderPublicShopNotFoundHtml(shopId), {
          status: 404,
          headers: { 'Content-Type': 'text/html; charset=utf-8', ...NO_CACHE_HEADERS },
        });
      }
      const origin = normalizeOrigin(url.origin);
      const qrSvg = generateShopQrSvg(buildPublicShopUrl(origin, shop.id), shop.name);
      return new Response(renderPublicShopHtml(shop, origin, qrSvg), {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          ...PUBLIC_CORS_HEADERS,
          ...NO_CACHE_HEADERS,
        },
      });
    }
  }

  // 1. GET /api/health
  if (method === 'GET' && pathname === '/api/health') {
    const apiKey = getConfiguredPiApiKey(env);
    const a2uReadiness = getA2uSigningReadiness(env);
    return jsonResponse(
      {
        status: 'ok',
        runtime: 'cloudflare-worker',
        validationKeyAvailable: true,
        piApiConfigured: Boolean(apiKey),
        piMode: apiKey ? 'live_pi_api' : 'structured_fallback',
        sandbox: isSandboxMode(env),
        firebaseCustomAuthConfigured: hasFirebaseServiceAccount(env),
        idempotencyScope: resolveIdempotencyScope(env),
        a2uHorizonSigningConfigured: a2uReadiness.ready,
      },
      200,
      NO_CACHE_HEADERS
    );
  }

  // Bridge Pi Network -> Firebase Auth Custom Token (POST /api/auth/firebase-token)
  if (method === 'POST' && pathname === '/api/auth/firebase-token') {
    const body = await parseJsonBody(request);
    if (!body) {
      return jsonResponse({ success: false, error: 'Body JSON non valido' }, 400, {}, piCors.headers);
    }
    const accessToken = extractBearerToken(request, body);
    if (!accessToken) {
      return jsonResponse(
        { success: false, error: 'accessToken Pi Pioneer obbligatorio.' },
        401,
        {},
        piCors.headers
      );
    }

    const serviceAccount = resolveFirebaseServiceAccount(env);
    if (!serviceAccount) {
      return jsonResponse(
        {
          success: false,
          configured: false,
          error:
            'FIREBASE_SERVICE_ACCOUNT non configurata sul server: impossibile emettere Firebase Custom Token.',
        },
        503,
        {},
        piCors.headers
      );
    }

    try {
      const meRes = await fetch(`${PI_API_BASE}/me`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
        redirect: 'error',
      });
      if (!meRes.ok) {
        return jsonResponse(
          { success: false, error: 'Token Pi Pioneer non valido o scaduto (/v2/me).' },
          401,
          {},
          piCors.headers
        );
      }
      const meData: any = await meRes.json().catch(() => ({}));
      if (!meData?.uid) {
        return jsonResponse(
          { success: false, error: 'Risposta /v2/me priva di uid valido.' },
          401,
          {},
          piCors.headers
        );
      }

      const firebaseUid = normalizePiFirebaseUid(meData.uid);
      const hasKycClaim =
        meData?.kyc_verified === true || meData?.credentials?.kyc === true;
      const kycAttestationStatus = hasKycClaim
        ? 'verificato_pi_api'
        : 'non_disponibile_via_api';
      const customToken = await mintFirebaseCustomToken(serviceAccount, firebaseUid, {
        piUid: String(meData.uid),
        piUsername: String(meData.username || '@pioneer'),
        provider: 'pi_network',
      });

      return jsonResponse(
        {
          success: true,
          customToken,
          firebaseUid,
          piUid: meData.uid,
          username: meData.username || '@pioneer',
          piAccountAuthenticated: true,
          kycAttestationStatus,
        },
        200,
        NO_CACHE_HEADERS,
        piCors.headers
      );
    } catch (err: any) {
      return jsonResponse(
        { success: false, error: err?.message || 'Errore verifica sessione Pi/Firebase' },
        502,
        {},
        piCors.headers
      );
    }
  }

  // 1c. POST /api/pi/identity
  if (method === 'POST' && pathname === '/api/pi/identity') {
    const body = await parseJsonBody(request);
    const accessToken = extractBearerToken(request, body);
    if (!accessToken) {
      return jsonResponse(
        {
          success: false,
          piAccountAuthenticated: false,
          kycAttestationStatus: 'non_verificato_preview',
          error: 'accessToken Pi Pioneer obbligatorio.',
        },
        401,
        NO_CACHE_HEADERS,
        piCors.headers
      );
    }

    try {
      const meRes = await fetch(`${PI_API_BASE}/me`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
        redirect: 'error',
      });
      if (!meRes.ok) {
        return jsonResponse(
          {
            success: false,
            piAccountAuthenticated: false,
            kycAttestationStatus: 'non_verificato_preview',
            error: 'Token Pi Pioneer non valido o scaduto (/v2/me).',
          },
          401,
          NO_CACHE_HEADERS,
          piCors.headers
        );
      }
      const meData: any = await meRes.json().catch(() => ({}));
      if (!meData?.uid) {
        return jsonResponse(
          {
            success: false,
            piAccountAuthenticated: false,
            kycAttestationStatus: 'non_verificato_preview',
            error: 'Risposta /v2/me priva di uid valido.',
          },
          401,
          NO_CACHE_HEADERS,
          piCors.headers
        );
      }

      const firebaseUid = normalizePiFirebaseUid(meData.uid);
      const hasKycClaim =
        meData?.kyc_verified === true || meData?.credentials?.kyc === true;
      const kycAttestationStatus = hasKycClaim
        ? 'verificato_pi_api'
        : 'non_disponibile_via_api';

      return jsonResponse(
        {
          success: true,
          piUid: String(meData.uid),
          firebaseUid,
          username: String(meData.username || '@pioneer'),
          piAccountAuthenticated: true,
          kycAttestationStatus,
          kycExplanation: hasKycClaim
            ? 'Attestazione KYC confermata esplicitamente dalla risposta Pi API.'
            : 'Account Pi autenticato su /v2/me (uid + username). L’attestazione KYC documentale non è esposta dalle API pubbliche standard /v2/me e non viene simulata.',
        },
        200,
        NO_CACHE_HEADERS,
        piCors.headers
      );
    } catch (err: any) {
      return jsonResponse(
        {
          success: false,
          piAccountAuthenticated: false,
          error: err?.message || 'Errore verifica identità Pi',
        },
        502,
        NO_CACHE_HEADERS,
        piCors.headers
      );
    }
  }

  // 1d. POST /api/pi/plans/verify
  if (method === 'POST' && pathname === '/api/pi/plans/verify') {
    const body = await parseJsonBody(request);
    if (!body) {
      return jsonResponse(
        { success: false, verified: false, error: 'Body JSON non valido' },
        400,
        NO_CACHE_HEADERS,
        piCors.headers
      );
    }

    const planPrices: Record<string, number> = { BASE: 5, VIP: 25, PREMIUM: 50 };
    const planId = String(body.planId || '').toUpperCase().trim();
    const expectedPricePi = planPrices[planId];
    if (!expectedPricePi) {
      return jsonResponse(
        {
          success: false,
          verified: false,
          error: 'Piano commerciale non valido (ammessi: BASE, VIP, PREMIUM).',
        },
        400,
        NO_CACHE_HEADERS,
        piCors.headers
      );
    }

    if (body.expectedAmountPi !== undefined && Number(body.expectedAmountPi) !== expectedPricePi) {
      return jsonResponse(
        {
          success: false,
          verified: false,
          error: `Importo non coerente con il listino ufficiale per il piano ${planId} (${expectedPricePi} π).`,
        },
        400,
        NO_CACHE_HEADERS,
        piCors.headers
      );
    }

    const paymentId = typeof body.paymentId === 'string' ? body.paymentId.trim() : '';
    const txid = typeof body.txid === 'string' ? body.txid.trim() : '';
    if (!isValidPiIdentifier(paymentId) || !isValidPiIdentifier(txid)) {
      return jsonResponse(
        {
          success: false,
          verified: false,
          error: 'paymentId e txid validi obbligatori per verificare l’attivazione del piano.',
        },
        400,
        NO_CACHE_HEADERS,
        piCors.headers
      );
    }

    const apiKey = getConfiguredPiApiKey(env);
    if (!apiKey) {
      return jsonResponse(
        {
          success: false,
          verified: false,
          mode: 'unconfigured',
          error:
            'PI_API_KEY non configurata sul server: verifica pagamento reale non eseguibile.',
        },
        503,
        NO_CACHE_HEADERS,
        piCors.headers
      );
    }

    try {
      const upstream = await fetch(
        `${PI_API_BASE}/payments/${encodeURIComponent(paymentId)}`,
        {
          method: 'GET',
          headers: { Authorization: `Key ${apiKey}` },
          redirect: 'error',
        }
      );
      const paymentData: any = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        return jsonResponse(
          {
            success: false,
            verified: false,
            error: paymentData?.message || `Pi API HTTP ${upstream.status}`,
          },
          upstream.status,
          NO_CACHE_HEADERS,
          piCors.headers
        );
      }

      const settledAmount = Number(paymentData?.amount ?? 0);
      const isCompleted = Boolean(
        paymentData?.status?.developer_completed || paymentData?.transaction?.txid
      );
      if (!isCompleted || settledAmount < expectedPricePi) {
        return jsonResponse(
          {
            success: false,
            verified: false,
            error: `Pagamento non completato o importo inferiore (${settledAmount} π < ${expectedPricePi} π).`,
          },
          409,
          NO_CACHE_HEADERS,
          piCors.headers
        );
      }

      return jsonResponse(
        {
          success: true,
          verified: true,
          planId,
          amountPi: settledAmount,
          paymentId,
          txid,
          verifiedAt: new Date().toISOString(),
        },
        200,
        NO_CACHE_HEADERS,
        piCors.headers
      );
    } catch (err: any) {
      return jsonResponse(
        {
          success: false,
          verified: false,
          error: err?.message || 'Errore verifica pagamento piano su Pi Network',
        },
        502,
        NO_CACHE_HEADERS,
        piCors.headers
      );
    }
  }

  // 2. GET /api/weather/rainviewer
  if (method === 'GET' && pathname === '/api/weather/rainviewer') {
    const cache = getDefaultCache();
    const cacheKey = new Request(RAINVIEWER_MAPS_URL, { method: 'GET' });

    if (cache) {
      const cached = await cache.match(cacheKey);
      if (cached) {
        const clonedHeaders = new Headers(cached.headers);
        Object.entries(PUBLIC_CORS_HEADERS).forEach(([k, v]) => clonedHeaders.set(k, v));
        return new Response(cached.body, {
          status: cached.status,
          headers: clonedHeaders,
        });
      }
    }

    try {
      const upstream = await fetch(RAINVIEWER_MAPS_URL, { redirect: 'error' });
      if (!upstream.ok) {
        return jsonResponse({ error: `RainViewer HTTP ${upstream.status}` }, upstream.status);
      }
      const data = await upstream.json();
      const response = jsonResponse(data, 200, {
        'Cache-Control': 'public, max-age=120',
      });
      if (cache) {
        const putPromise = cache.put(cacheKey, response.clone());
        if (ctx?.waitUntil) {
          ctx.waitUntil(putPromise);
        } else {
          await putPromise;
        }
      }
      return response;
    } catch (err: any) {
      return jsonResponse({ error: err?.message || 'Errore proxy RainViewer' }, 502);
    }
  }

  // 3. GET /api/weather/rainviewer/tile
  if (method === 'GET' && pathname === '/api/weather/rainviewer/tile') {
    const rawUrl = url.searchParams.get('url') || '';
    const rawPath = url.searchParams.get('path') || '';
    let targetUrl = rawUrl;
    if (!targetUrl && rawPath) {
      const cleanPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
      targetUrl = `https://tilecache.rainviewer.com${cleanPath}`;
    }

    if (!targetUrl || !isAllowedRainViewerUrl(targetUrl)) {
      return jsonResponse({ error: 'URL tile RainViewer non valido' }, 400);
    }

    try {
      const upstream = await fetch(targetUrl, { redirect: 'error' });
      if (!upstream.ok) {
        return new Response(null, { status: upstream.status, headers: PUBLIC_CORS_HEADERS });
      }
      const contentType = upstream.headers.get('content-type') || 'image/png';
      const buffer = await upstream.arrayBuffer();
      return new Response(buffer, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Cache-Control': 'public, max-age=300',
          ...PUBLIC_CORS_HEADERS,
        },
      });
    } catch {
      return new Response(null, { status: 502, headers: PUBLIC_CORS_HEADERS });
    }
  }

  // 3b. GET /api/webcams/nearby (Windy Webcams API v3 proxy)
  if (method === 'GET' && pathname === '/api/webcams/nearby') {
    const lat = Number(url.searchParams.get('lat'));
    const lng = Number(url.searchParams.get('lng'));
    const radiusParam = url.searchParams.get('radius');
    const rawRadius = radiusParam !== null ? Number(radiusParam) : 35;

    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180 ||
      (lat === 0 && lng === 0)
    ) {
      return jsonResponse({ error: 'Coordinate lat/lng non valide per webcam nearby.' }, 400);
    }
    const radiusKm = Number.isFinite(rawRadius) ? Math.min(100, Math.max(1, Math.round(rawRadius))) : 35;

    const windyKey = typeof env?.WINDY_WEBCAMS_API_KEY === 'string' ? env.WINDY_WEBCAMS_API_KEY.trim() : '';
    if (!windyKey || windyKey === 'PLACEHOLDER' || windyKey === 'MY_WINDY_API_KEY') {
      return jsonResponse(
        {
          configured: false,
          source: 'Windy Webcams API v3',
          webcams: [],
          message: 'WINDY_WEBCAMS_API_KEY non configurata sul server: integrazione pronta, nessun costo attivo.',
        },
        200
      );
    }

    const windyUrl = `https://api.windy.com/webcams/api/v3/webcams?nearby=${encodeURIComponent(
      `${lat.toFixed(4)},${lng.toFixed(4)},${radiusKm}`
    )}&include=images,location,player,urls&limit=12`;

    const cache = getDefaultCache();
    const cacheKey = new Request(windyUrl, { method: 'GET' });
    if (cache) {
      const cached = await cache.match(cacheKey);
      if (cached) {
        const clonedHeaders = new Headers(cached.headers);
        Object.entries(PUBLIC_CORS_HEADERS).forEach(([k, v]) => clonedHeaders.set(k, v));
        return new Response(cached.body, { status: cached.status, headers: clonedHeaders });
      }
    }

    try {
      const upstream = await fetch(windyUrl, {
        method: 'GET',
        headers: {
          'x-windy-api-key': windyKey,
          Accept: 'application/json',
        },
        redirect: 'error',
      });
      if (!upstream.ok) {
        return jsonResponse(
          {
            configured: true,
            source: 'Windy Webcams API v3',
            webcams: [],
            error: `Windy Webcams HTTP ${upstream.status}`,
          },
          upstream.status
        );
      }
      const rawJson: any = await upstream.json().catch(() => ({}));
      const rawList = Array.isArray(rawJson?.webcams) ? rawJson.webcams : [];
      const webcams = rawList
        .map((w: any) => {
          const wLat = Number(w?.location?.latitude);
          const wLng = Number(w?.location?.longitude);
          const previewImageUrl =
            w?.images?.current?.preview || w?.images?.daylight?.preview || w?.images?.current?.thumbnail || '';
          if (!previewImageUrl || !Number.isFinite(wLat) || !Number.isFinite(wLng) || (wLat === 0 && wLng === 0)) {
            return null;
          }
          return {
            id: String(w.webcamId ?? w.id ?? ''),
            title: String(w.title || 'Webcam Live'),
            status: String(w.status || 'active'),
            lat: wLat,
            lng: wLng,
            city: String(w?.location?.city || ''),
            region: String(w?.location?.region || ''),
            country: String(w?.location?.country || ''),
            previewImageUrl: String(previewImageUrl),
            playerUrl: typeof w?.player?.day === 'string' ? w.player.day : typeof w?.player?.live === 'string' ? w.player.live : null,
            windyPageUrl: String(w?.urls?.detail || `https://www.windy.com/webcams/${encodeURIComponent(String(w.webcamId ?? ''))}`),
            lastUpdatedIso: w?.lastUpdatedOn ? String(w.lastUpdatedOn) : null,
          };
        })
        .filter(Boolean);

      const response = jsonResponse(
        { configured: true, source: 'Windy Webcams API v3', webcams },
        200,
        { 'Cache-Control': 'public, max-age=300' }
      );
      if (cache) {
        const putPromise = cache.put(cacheKey, response.clone());
        if (ctx?.waitUntil) ctx.waitUntil(putPromise);
        else await putPromise;
      }
      return response;
    } catch (err: any) {
      return jsonResponse(
        {
          configured: true,
          source: 'Windy Webcams API v3',
          webcams: [],
          error: err?.message || 'Errore proxy Windy Webcams',
        },
        502
      );
    }
  }

  // 3c. GET /api/satellites/omm (CelesTrak GP/OMM proxy)
  if (method === 'GET' && pathname === '/api/satellites/omm') {
    const rawId = (url.searchParams.get('noradId') || url.searchParams.get('catnr') || '').trim();
    if (!/^\d{1,9}$/.test(rawId) || Number(rawId) <= 0) {
      return jsonResponse({ error: 'Parametro noradId numerico non valido' }, 400);
    }

    const celestrakUrl = `https://celestrak.org/NORAD/elements/gp.php?CATNR=${encodeURIComponent(rawId)}&FORMAT=json`;
    const cache = getDefaultCache();
    const cacheKey = new Request(celestrakUrl, { method: 'GET' });
    if (cache) {
      const cached = await cache.match(cacheKey);
      if (cached) {
        const clonedHeaders = new Headers(cached.headers);
        Object.entries(PUBLIC_CORS_HEADERS).forEach(([k, v]) => clonedHeaders.set(k, v));
        return new Response(cached.body, { status: cached.status, headers: clonedHeaders });
      }
    }

    try {
      const upstream = await fetch(celestrakUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        redirect: 'error',
      });
      if (!upstream.ok) {
        return jsonResponse({ error: `CelesTrak HTTP ${upstream.status}` }, upstream.status);
      }
      const data = await upstream.json();
      const response = jsonResponse(data, 200, { 'Cache-Control': 'public, max-age=900' });
      if (cache) {
        const putPromise = cache.put(cacheKey, response.clone());
        if (ctx?.waitUntil) ctx.waitUntil(putPromise);
        else await putPromise;
      }
      return response;
    } catch (err: any) {
      return jsonResponse({ error: err?.message || 'Errore proxy CelesTrak OMM' }, 502);
    }
  }

  // 3d. POST /api/osm/overpass (OpenStreetMap Overpass Proxy con cache 5 min e deduplicazione)
  if (method === 'POST' && pathname === '/api/osm/overpass') {
    const body = await parseJsonBody(request);
    if (!body) {
      return jsonResponse({ error: 'Body JSON non valido' }, 400);
    }
    const rawQuery = typeof body.query === 'string' ? body.query.trim() : '';
    if (!rawQuery || rawQuery.length > 2048 || !rawQuery.includes('[out:json]')) {
      return jsonResponse({ error: 'Query Overpass [out:json] non valida' }, 400);
    }

    const now = Date.now();
    const cached = workerOverpassCache.get(rawQuery);
    if (cached && now - cached.timestamp < OVERPASS_CACHE_TTL_MS) {
      return jsonResponse(cached.data, 200, { 'Cache-Control': 'public, max-age=300' });
    }

    let pending = workerOverpassInFlight.get(rawQuery);
    if (!pending) {
      pending = (async () => {
        const mirrors = [
          'https://overpass.openstreetmap.fr/api/interpreter',
          'https://overpass-api.de/api/interpreter',
          'https://overpass.private.coffee/api/interpreter',
        ];
        let lastErr = 'Overpass mirror non raggiungibile';
        for (const mirror of mirrors) {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 9000);
          try {
            const upstream = await fetch(mirror, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                Accept: 'application/json',
                'User-Agent': 'HAVE2WANT-PLUS/1.0 (https://have2want.app)',
              },
              body: `data=${encodeURIComponent(rawQuery)}`,
              signal: controller.signal,
              redirect: 'error',
            });
            clearTimeout(timer);
            if (!upstream.ok) {
              lastErr = `Overpass HTTP ${upstream.status}`;
              continue;
            }
            const data = await upstream.json();
            workerOverpassCache.set(rawQuery, { data, timestamp: Date.now() });
            return data;
          } catch (err: any) {
            clearTimeout(timer);
            lastErr = err?.name === 'AbortError' ? 'Timeout Overpass API' : err?.message || lastErr;
          }
        }
        throw new Error(lastErr);
      })();
      workerOverpassInFlight.set(rawQuery, pending);
    }

    try {
      const data = await pending;
      return jsonResponse(data, 200, { 'Cache-Control': 'public, max-age=300' });
    } catch (err: any) {
      return jsonResponse({ error: err?.message || 'Errore proxy Overpass OSM' }, 502);
    } finally {
      workerOverpassInFlight.delete(rawQuery);
    }
  }

  // 4. GET /api/pi/config
  if (method === 'GET' && pathname === '/api/pi/config') {
    const apiKey = getConfiguredPiApiKey(env);
    const a2uReadiness = getA2uSigningReadiness(env);
    return jsonResponse(
      {
        sandbox: isSandboxMode(env),
        serverConfigured: Boolean(apiKey),
        mode: apiKey ? 'live_pi_api' : 'structured_fallback',
        firebaseCustomAuthConfigured: hasFirebaseServiceAccount(env),
        idempotencyScope: resolveIdempotencyScope(env),
        a2uHorizonSigningConfigured: a2uReadiness.ready && Boolean(hooks?.horizonSigner),
      },
      200,
      NO_CACHE_HEADERS,
      piCors.headers
    );
  }

  // 5. POST /api/pi/approve
  if (method === 'POST' && pathname === '/api/pi/approve') {
    const body = await parseJsonBody(request);
    if (!body) {
      return jsonResponse({ success: false, approved: false, error: 'Body JSON non valido' }, 400, {}, piCors.headers);
    }
    const rawPaymentId = body.paymentId;
    if (!isValidPiIdentifier(rawPaymentId)) {
      return jsonResponse(
        { success: false, approved: false, error: 'paymentId mancante o non valido' },
        400,
        {},
        piCors.headers
      );
    }
    const paymentId = rawPaymentId.trim();

    console.info(`[AUDIT] Worker /api/pi/approve requested`, { paymentId, ip: request.headers.get('CF-Connecting-IP') });

    if (await hasIdempotencyLock(`complete_pay:${paymentId}`, env)) {
      console.warn(`[AUDIT] Worker /api/pi/approve duplicate blocked`, { paymentId });
      return jsonResponse(
        {
          success: false,
          approved: false,
          duplicate: true,
          paymentId,
          error: 'Pagamento già completato: approvazione duplicata bloccata.',
        },
        409,
        {},
        piCors.headers
      );
    }

    const apiKey = getConfiguredPiApiKey(env);
    if (!apiKey) {
      console.error(`[AUDIT] Worker /api/pi/approve FAIL-CLOSED: PI_API_KEY not configured`);
      return jsonResponse(
        {
          success: false,
          approved: false,
          paymentId,
          mode: 'unconfigured',
          error: 'PI_API_KEY non configurata: approvazione server-side non disponibile. Configurare PI_API_KEY per operazioni reali.',
        },
        503,
        {},
        piCors.headers
      );
    }

    try {
      const upstream = await fetch(
        `${PI_API_BASE}/payments/${encodeURIComponent(paymentId)}/approve`,
        {
          method: 'POST',
          headers: {
            Authorization: `Key ${apiKey}`,
            'Content-Type': 'application/json',
          },
          redirect: 'error',
        }
      );
      const data: any = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        console.error(`[AUDIT] Worker /api/pi/approve upstream error`, { paymentId, status: upstream.status, data });
        return jsonResponse(
          {
            success: false,
            approved: false,
            paymentId,
            mode: 'live_pi_api',
            error: data?.message || `Pi API HTTP ${upstream.status}`,
            details: data,
          },
          upstream.status,
          {},
          piCors.headers
        );
      }
      if (data?.status?.cancelled || data?.status?.user_cancelled) {
        console.warn(`[AUDIT] Worker /api/pi/approve payment cancelled on Pi`, { paymentId });
        return jsonResponse(
          {
            success: false,
            approved: false,
            paymentId,
            mode: 'live_pi_api',
            error: 'Pagamento annullato su Pi Network.',
          },
          409,
          {},
          piCors.headers
        );
      }
      console.info(`[AUDIT] Worker /api/pi/approve SUCCESS`, { paymentId, data });

      const paymentAmount = Number(data?.payment?.amount ?? data?.amount ?? 0);
      const paymentUid = data?.payment?.uid ?? data?.uid ?? '';
      const paymentWalletAddress = data?.payment?.to_address ?? data?.to_address ?? '';
      const paymentMetadata = data?.payment?.metadata ?? data?.metadata ?? {};
      const priceLockId = String(paymentMetadata?.priceLockId || body?.priceLockId || '').trim();
      let consumedPriceLock: any = null;

      if (priceLockId) {
        if (!env.DB) {
          await fetch(`${PI_API_BASE}/payments/${encodeURIComponent(paymentId)}/cancel`, {
            method: 'POST',
            headers: {
              Authorization: `Key ${apiKey}`,
              'Content-Type': 'application/json',
            },
            redirect: 'error',
          }).catch(() => {});
          return jsonResponse(
            {
              success: false,
              code: 'store-unavailable',
              error: 'Database D1 non configurato: impossibile verificare il blocco prezzo PRICE_LOCKED.',
            },
            503,
            NO_CACHE_HEADERS,
            piCors.headers
          );
        }
        try {
          const consumed = await consumePriceLock(priceLockId, paymentAmount, paymentId, {
            store: new D1PriceLockStore(env.DB),
            secret: String(env.PRICE_LOCK_HMAC_SECRET || '').trim(),
          });
          consumedPriceLock = {
            id: consumed.record.id,
            amountPi: consumed.amountPi,
            countryCode: consumed.countryCode,
            durationDays: consumed.durationDays,
            consumedAt: consumed.record.consumedAt,
          };
        } catch (lockErr) {
          await fetch(`${PI_API_BASE}/payments/${encodeURIComponent(paymentId)}/cancel`, {
            method: 'POST',
            headers: {
              Authorization: `Key ${apiKey}`,
              'Content-Type': 'application/json',
            },
            redirect: 'error',
          }).catch(() => {});
          return workerPriceLockError(lockErr, piCors.headers);
        }
      }

      await recordPiPayment({
        paymentId,
        amountPi: paymentAmount,
        status: 'approved',
        uid: paymentUid,
        walletAddress: paymentWalletAddress,
        metadata: consumedPriceLock
          ? { ...paymentMetadata, priceLock: consumedPriceLock }
          : paymentMetadata,
      }, env).catch(() => {});

      return jsonResponse(
        {
          approved: true,
          paymentId,
          mode: 'live_pi_api',
          payment: data,
          ...(consumedPriceLock ? { priceLock: consumedPriceLock } : {}),
          timestamp: new Date().toISOString(),
        },
        200,
        {},
        piCors.headers
      );
    } catch (err: any) {
      console.error(`[AUDIT] Worker /api/pi/approve exception`, { paymentId, error: err?.message });
      return jsonResponse(
        {
          success: false,
          approved: false,
          paymentId,
          mode: 'live_pi_api',
          error: err?.message || 'Errore connessione server Pi Network',
        },
        502,
        {},
        piCors.headers
      );
    }
  }

  // 6. POST /api/pi/complete
  if (method === 'POST' && pathname === '/api/pi/complete') {
    const body = await parseJsonBody(request);
    if (!body) {
      return jsonResponse({ success: false, completed: false, error: 'Body JSON non valido' }, 400, {}, piCors.headers);
    }
    const rawPaymentId = body.paymentId;
    const rawTxid = body.txid;
    if (!isValidPiIdentifier(rawPaymentId) || !isValidPiIdentifier(rawTxid)) {
      return jsonResponse(
        { success: false, completed: false, error: 'paymentId e txid obbligatori e validi' },
        400,
        {},
        piCors.headers
      );
    }
    const paymentId = rawPaymentId.trim();
    const txid = rawTxid.trim();

    console.info(`[AUDIT] Worker /api/pi/complete requested`, { paymentId, txid, ip: request.headers.get('CF-Connecting-IP') });

    const payLockKey = `complete_pay:${paymentId}`;
    const txLockKey = `complete_txid:${txid}`;

    const payClaim = await acquireIdempotencyLock(payLockKey, txid, env);
    if (!payClaim.acquired) {
      console.warn(`[AUDIT] Worker /api/pi/complete duplicate payment blocked`, { paymentId, txid });
      return jsonResponse(
        {
          success: false,
          completed: false,
          duplicate: true,
          paymentId,
          txid,
          idempotencyScope: payClaim.scope,
          error: 'Pagamento già completato o in elaborazione: operazione duplicata bloccata.',
        },
        409,
        {},
        piCors.headers
      );
    }

    const txClaim = await acquireIdempotencyLock(txLockKey, paymentId, env);
    if (!txClaim.acquired) {
      await releaseIdempotencyLock(payLockKey, env);
      console.warn(`[AUDIT] Worker /api/pi/complete duplicate txid blocked`, { paymentId, txid });
      return jsonResponse(
        {
          success: false,
          completed: false,
          duplicate: true,
          paymentId,
          txid,
          idempotencyScope: txClaim.scope,
          error: 'txid già utilizzato: operazione duplicata bloccata.',
        },
        409,
        {},
        piCors.headers
      );
    }

    const apiKey = getConfiguredPiApiKey(env);
    if (!apiKey) {
      await releaseIdempotencyLock(payLockKey, env);
      await releaseIdempotencyLock(txLockKey, env);
      console.error(`[AUDIT] Worker /api/pi/complete FAIL-CLOSED: PI_API_KEY not configured`);
      return jsonResponse(
        {
          success: false,
          completed: false,
          paymentId,
          txid,
          mode: 'unconfigured',
          error: 'PI_API_KEY non configurata: completamento server-side non disponibile. Configurare PI_API_KEY per operazioni reali.',
        },
        503,
        {},
        piCors.headers
      );
    }

    try {
      const upstream = await fetch(
        `${PI_API_BASE}/payments/${encodeURIComponent(paymentId)}/complete`,
        {
          method: 'POST',
          headers: {
            Authorization: `Key ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ txid }),
          redirect: 'error',
        }
      );
      const data: any = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        await releaseIdempotencyLock(payLockKey, env);
        await releaseIdempotencyLock(txLockKey, env);
        console.error(`[AUDIT] Worker /api/pi/complete upstream error`, { paymentId, txid, status: upstream.status, data });
        return jsonResponse(
          {
            success: false,
            completed: false,
            paymentId,
            txid,
            mode: 'live_pi_api',
            error: data?.message || `Pi API HTTP ${upstream.status}`,
            details: data,
          },
          upstream.status,
          {},
          piCors.headers
        );
      }
      if (data?.status?.cancelled || data?.status?.user_cancelled) {
        await releaseIdempotencyLock(payLockKey, env);
        await releaseIdempotencyLock(txLockKey, env);
        console.warn(`[AUDIT] Worker /api/pi/complete payment cancelled on Pi`, { paymentId, txid });
        return jsonResponse(
          {
            success: false,
            completed: false,
            paymentId,
            txid,
            mode: 'live_pi_api',
            error: 'Pagamento annullato su Pi Network.',
          },
          409,
          {},
          piCors.headers
        );
      }
      console.info(`[AUDIT] Worker /api/pi/complete SUCCESS`, { paymentId, txid, data });

      await recordPiPayment({
        paymentId,
        txid,
        amountPi: Number(data?.payment?.amount ?? data?.amount ?? 0),
        status: 'completed',
        uid: data?.payment?.uid ?? data?.uid ?? '',
        walletAddress: data?.payment?.to_address ?? data?.to_address ?? '',
        metadata: { ...(data?.payment?.metadata ?? data?.metadata ?? {}), completedAt: new Date().toISOString() },
      }, env).catch(() => {});

      return jsonResponse(
        {
          completed: true,
          paymentId,
          txid,
          mode: 'live_pi_api',
          idempotencyScope: payClaim.scope,
          payment: data,
          timestamp: new Date().toISOString(),
        },
        200,
        {},
        piCors.headers
      );
    } catch (err: any) {
      await releaseIdempotencyLock(payLockKey, env);
      await releaseIdempotencyLock(txLockKey, env);
      console.error(`[AUDIT] Worker /api/pi/complete exception`, { paymentId, txid, error: err?.message });
      return jsonResponse(
        {
          success: false,
          completed: false,
          paymentId,
          txid,
          mode: 'live_pi_api',
          error: err?.message || 'Errore completamento pagamento Pi Network',
        },
        502,
        {},
        piCors.headers
      );
    }
  }

  // 7. POST /api/pi/withdraw
  if (method === 'POST' && pathname === '/api/pi/withdraw') {
    const body = await parseJsonBody(request);
    if (!body) {
      return jsonResponse({ success: false, error: 'Body JSON non valido' }, 400, {}, piCors.headers);
    }
    const { requestedPi, walletAddress, pioneerUsername, uid } = body;
    const amountNum = Number(requestedPi);
    if (!Number.isFinite(amountNum) || amountNum < 0.5 || amountNum > 100) {
      return jsonResponse(
        {
          success: false,
          error: 'Importo non valido: consentito tra 0.50 π e 100.00 π per operazione.',
        },
        400,
        {},
        piCors.headers
      );
    }
    if (
      !walletAddress ||
      typeof walletAddress !== 'string' ||
      walletAddress.trim().length < 6 ||
      walletAddress.trim().length > 128
    ) {
      return jsonResponse(
        {
          success: false,
          error: 'Indirizzo Pi Wallet o Username Pioneer non valido (minimo 6 caratteri).',
        },
        400,
        {},
        piCors.headers
      );
    }

    const rawIdempotencyKey =
      request.headers.get('Idempotency-Key') ||
      (typeof body.idempotencyKey === 'string' ? body.idempotencyKey : '');
    const idempotencyKey = rawIdempotencyKey.trim();

    const feeDeducted = 0.01;
    const netPiSent = Number((amountNum - feeDeducted).toFixed(4));
    const apiKey = getConfiguredPiApiKey(env);

    if (apiKey) {
      if (!isValidPiIdentifier(uid)) {
        return jsonResponse(
          {
            success: false,
            mode: 'live_pi_api',
            error: 'uid e accessToken Pi Pioneer obbligatori quando PI_API_KEY è configurata.',
          },
          401,
          {},
          piCors.headers
        );
      }
      const accessToken = extractBearerToken(request, body);
      if (!accessToken) {
        return jsonResponse(
          {
            success: false,
            mode: 'live_pi_api',
            error: 'accessToken Pi Pioneer obbligatorio per autorizzare prelievi A2U.',
          },
          401,
          {},
          piCors.headers
        );
      }

      try {
        const meRes = await fetch(`${PI_API_BASE}/me`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${accessToken}` },
          redirect: 'error',
        });
        if (!meRes.ok) {
          return jsonResponse(
            {
              success: false,
              mode: 'live_pi_api',
              error: 'Sessione Pi Pioneer non valida o scaduta (/v2/me).',
            },
            401,
            {},
            piCors.headers
          );
        }
        const meData: any = await meRes.json().catch(() => ({}));
        if (!meData?.uid || meData.uid !== uid) {
          return jsonResponse(
            {
              success: false,
              mode: 'live_pi_api',
              error: 'Corrispondenza uid Pi Pioneer non valida.',
            },
            403,
            {},
            piCors.headers
          );
        }

        if (!idempotencyKey) {
          return jsonResponse(
            {
              success: false,
              mode: 'live_pi_api',
              error: 'Header Idempotency-Key obbligatorio per autorizzare prelievi A2U.',
            },
            400,
            {},
            piCors.headers
          );
        }

        const lockKey = `withdraw:${idempotencyKey}`;
        const claim = await acquireIdempotencyLock(lockKey, walletAddress.trim(), env);
        const acquiredScope = claim.scope;
        if (!claim.acquired) {
          return jsonResponse(
            {
              success: false,
              duplicate: true,
              idempotencyScope: claim.scope,
              error: 'Richiesta di prelievo duplicata (Idempotency-Key già processata).',
            },
            409,
            {},
            piCors.headers
          );
        }

        const releaseLock = async () => {
          await releaseIdempotencyLock(lockKey, env);
        };

        let debitedPoints = 0;
        if (hasFirebaseServiceAccount(env)) {
          const reserve = await reserveAndDebitWithdrawalPoints(
            {
              walletId: uid,
              requestedPi: amountNum,
              targetWalletAddress: walletAddress.trim(),
              pioneerUsername,
              txId: `wth_${idempotencyKey}`,
            },
            env
          );
          if (!reserve.ok) {
            await releaseLock();
            return jsonResponse(
              {
                success: false,
                mode: 'live_pi_api',
                error: reserve.reason || 'Saldo punti Firestore insufficiente per il prelievo.',
              },
              reserve.status || 400,
              {},
              piCors.headers
            );
          }
          debitedPoints = reserve.pointsDebited || 0;
        }

        const payoutResult = await executeServerA2uPayout({
          apiKey,
          uid,
          walletAddress: walletAddress.trim(),
          netPiSent,
          requestedPi: amountNum,
          feeDeducted,
          pioneerUsername,
          sandbox: isSandboxMode(env),
          env,
          horizonSigner: hooks?.horizonSigner,
        });

        if (!payoutResult.createdRemotePayment && payoutResult.status >= 400) {
          if (debitedPoints > 0) {
            await refundWithdrawalPoints(
              {
                walletId: uid,
                pointsToRefund: debitedPoints,
                refundTxId: `refund_wth_${idempotencyKey}`,
                reason: String(payoutResult.body?.error || 'Errore prelievo A2U'),
              },
              env
            );
          }
          await releaseLock();
        }

        if (payoutResult.body?.completed && typeof payoutResult.body?.txHash === 'string') {
          await recordPiPayment({
            paymentId: `a2u_${idempotencyKey}`,
            txid: payoutResult.body.txHash,
            amountPi: netPiSent,
            status: 'completed',
            uid,
            walletAddress: walletAddress.trim(),
            metadata: {
              type: 'a2u_withdrawal',
              requestedPi: amountNum,
              feeDeducted,
              pioneerUsername,
              idempotencyKey,
            },
          }, env).catch(() => {});
        }

        return jsonResponse(
          {
            ...payoutResult.body,
            idempotencyScope: acquiredScope,
          },
          payoutResult.status,
          {},
          piCors.headers
        );
      } catch (err: any) {
        if (idempotencyKey) {
          await releaseIdempotencyLock(`withdraw:${idempotencyKey}`, env);
        }
        return jsonResponse(
          {
            success: false,
            mode: 'live_pi_api',
            error: err?.message || 'Errore rete Pi Platform API durante prelievo A2U',
          },
          502,
          {},
          piCors.headers
        );
      }
    }

    if (!idempotencyKey) {
      return jsonResponse(
        {
          success: false,
          mode: 'unconfigured',
          error: 'Header Idempotency-Key obbligatorio. Configurare PI_API_KEY per prelievi reali.',
        },
        400,
        {},
        piCors.headers
      );
    }

    console.warn(`[AUDIT] Worker /api/pi/withdraw REJECTED: PI_API_KEY not configured`);
    return jsonResponse(
      {
        success: false,
        mode: 'unconfigured',
        error: 'PI_API_KEY non configurata: prelievi A2U reali non disponibili. Configurare PI_API_KEY, PI_WALLET_SEED e PI_WALLET_PUBLIC_KEY per operazioni reali.',
      },
      501,
      {},
      piCors.headers
    );
  }

  // 8. POST /api/wallet/points (Sincronizzazione punti autenticata su Cloud Firestore)
  if (method === 'POST' && pathname === '/api/wallet/points') {
    const body = await parseJsonBody(request);
    if (!body) {
      return jsonResponse({ success: false, synced: false, error: 'Body JSON non valido' }, 400, {}, piCors.headers);
    }
    try {
      const firebaseIdToken =
        request.headers.get('X-Firebase-Token') ||
        (typeof body.firebaseIdToken === 'string' ? body.firebaseIdToken : '');
      const piAccessToken =
        extractBearerToken(request, body) ||
        (typeof body.piAccessToken === 'string' ? body.piAccessToken : '');

      const result = await executeServerWalletPointsSync({
        payload: {
          walletId: body.walletId,
          pointsDelta: Number(body.pointsDelta ?? 0),
          merchantPiDelta: Number(body.merchantPiDelta ?? 0),
          actionType: body.actionType,
          description: body.description,
          txId: body.txId,
          txHash: body.txHash,
          piEquivalent: body.piEquivalent,
          pioneerUsername: body.pioneerUsername,
          pioneerWalletAddress: body.pioneerWalletAddress,
          adStreamEnabled: body.adStreamEnabled,
          adCompletedStreakDelta: body.adCompletedStreakDelta,
          firebaseIdToken,
          piAccessToken,
        },
        env,
      });

      return jsonResponse(result.body, result.status, NO_CACHE_HEADERS, piCors.headers);
    } catch (err: any) {
      return jsonResponse(
        {
          success: false,
          synced: false,
          error: err?.message || 'Errore sincronizzazione punti wallet Firestore',
        },
        502,
        {},
        piCors.headers
      );
    }
  }

  // 9. GET / POST /api/testnet/query (parità edge senza FS locale)
  if ((method === 'GET' || method === 'POST') && pathname === '/api/testnet/query') {
    return jsonResponse({ success: true, data: [], runtime: 'cloudflare-worker' }, 200, NO_CACHE_HEADERS);
  }

  // 9b. POST /api/testnet/publish (parità edge con validazione multipart/JSON, senza FS locale)
  if (method === 'POST' && pathname === '/api/testnet/publish') {
    try {
      const contentType = String(request.headers.get('Content-Type') || '').toLowerCase();
      let input: Record<string, any> = {};
      let imageUrl: string | null = null;

      if (contentType.includes('multipart/form-data')) {
        const form = await request.formData();
        for (const [key, value] of form.entries()) {
          if (typeof value === 'string') {
            input[key] = value.trim();
          } else if (value && typeof value === 'object' && typeof (value as File).name === 'string') {
            const file = value as File;
            const fileName = file.name.trim();
            if (!fileName) continue;
            const dotIdx = fileName.lastIndexOf('.');
            const ext = dotIdx >= 0 ? fileName.slice(dotIdx).toLowerCase() : '';
            if (!WORKER_ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
              return jsonResponse(
                {
                  success: false,
                  error: `Estensione file non consentita (${ext || 'sconosciuta'}). Ammesse solo: .jpg, .jpeg, .png, .webp, .gif`,
                },
                400,
                NO_CACHE_HEADERS
              );
            }
            const mime = String(file.type || '').toLowerCase();
            if (
              mime &&
              (!mime.startsWith('image/') ||
                WORKER_FORBIDDEN_UPLOAD_MIME.some((rx) => rx.test(mime)))
            ) {
              return jsonResponse(
                { success: false, error: `MIME type non consentito per upload immagine: ${mime}` },
                400,
                NO_CACHE_HEADERS
              );
            }
            if (file.size <= 0 || file.size > WORKER_MAX_UPLOAD_BYTES) {
              return jsonResponse(
                {
                  success: false,
                  error: 'Dimensione file immagine non valida (consentito 1 B – 5 MB).',
                },
                400,
                NO_CACHE_HEADERS
              );
            }
            const safeName = fileName.replace(/[^a-zA-Z0-9_.-]/g, '_');
            imageUrl = `/uploads/${Date.now()}_${safeName}`;
          }
        }
      } else {
        const parsed = await parseJsonBody(request);
        if (!parsed) {
          return jsonResponse({ success: false, error: 'Payload JSON non valido' }, 400, NO_CACHE_HEADERS);
        }
        input = parsed;
      }

      if (!imageUrl && typeof input.image_url === 'string' && input.image_url.trim()) {
        imageUrl = input.image_url.trim();
      }

      const productName = String(
        input.product_name || input.title || input.name || 'Nuovo Articolo'
      ).trim();
      const specsAnno = String(input.specs_anno || input.year || '2024').trim();
      const userLat = parseFloat(String(input.user_lat ?? input.lat ?? 0)) || 0;
      const userLng = parseFloat(String(input.user_lng ?? input.lng ?? 0)) || 0;
      const is18Plus =
        input.is_18_plus === true || String(input.is_18_plus).toLowerCase() === 'true';
      const productId = `TXT-${Date.now().toString().slice(-6)}`;

      const stored = {
        product_id: productId,
        product_name: productName,
        current_category: String(input.current_category || input.category || 'Varie'),
        is_18_plus: is18Plus,
        technical_specs: { anno: specsAnno },
        location: { latitude: userLat, longitude: userLng },
        image_url: imageUrl,
        ...(input.type ? { type: String(input.type) } : {}),
      };

      return jsonResponse(
        {
          status: 'success',
          success: true,
          product_id: productId,
          image_url: imageUrl,
          stored,
          runtime: 'cloudflare-worker',
        },
        200,
        NO_CACHE_HEADERS
      );
    } catch (err: any) {
      return jsonResponse(
        { success: false, error: err?.message || 'Errore publish testnet' },
        500,
        NO_CACHE_HEADERS
      );
    }
  }

  // ==================== CHAT API (Worker) ====================
  if (method === 'POST' && pathname === '/api/chats') {
    const body = await parseJsonBody(request);
    if (!body) return jsonResponse({ success: false, error: 'Body JSON non valido' }, 400, {}, piCors.headers);
    const { participant2Uid, listingId } = body || {};
    const piAccessToken = extractBearerToken(request, body);
    if (!piAccessToken) return jsonResponse({ success: false, error: 'Token Pi Pioneer obbligatorio' }, 401, {}, piCors.headers);
    if (!participant2Uid || !isValidPiIdentifier(participant2Uid)) return jsonResponse({ success: false, error: 'participant2Uid mancante o non valido' }, 400, {}, piCors.headers);

    const sa = resolveFirebaseServiceAccount(env);
    if (!sa) return jsonResponse({ success: false, error: 'FIREBASE_SERVICE_ACCOUNT non configurato' }, 503, {}, piCors.headers);

    try {
      const meRes = await fetch(`${PI_API_BASE}/me`, { method: 'GET', headers: { Authorization: `Bearer ${piAccessToken}` }, redirect: 'error' });
      if (!meRes.ok) return jsonResponse({ success: false, error: 'Token Pi non valido' }, 401, {}, piCors.headers);
      const meData: any = await meRes.json().catch(() => ({}));
      const callerUid = meData?.uid;
      if (!callerUid || callerUid === participant2Uid) return jsonResponse({ success: false, error: 'Utenti non validi' }, 400, {}, piCors.headers);

      const accessToken = await getGoogleDatastoreAccessToken(sa);
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/${encodeURIComponent(sa.database_id || 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa')}/documents`;

      const chatId = [callerUid, participant2Uid].sort().join('_');
      const existingRes = await fetch(`${baseUrl}/chats/${encodeURIComponent(chatId)}`, { method: 'GET', headers: { Authorization: `Bearer ${accessToken}` }, redirect: 'error' });
      if (existingRes.ok) {
        const existing: any = await existingRes.json();
        return jsonResponse({ success: true, chatId, existing: true, chat: existing.fields }, 200, {}, piCors.headers);
      }

      const now = new Date().toISOString();
      const fieldsPayload = {
        id: { stringValue: chatId },
        participant1Uid: { stringValue: [callerUid, participant2Uid].sort()[0] },
        participant2Uid: { stringValue: [callerUid, participant2Uid].sort()[1] },
        createdAt: { timestampValue: now },
        lastMessageAt: { timestampValue: now },
        lastMessagePreview: { stringValue: 'Nuova chat' },
        unreadCount: { integerValue: '0' },
        ...(listingId ? { listingId: { stringValue: listingId } } : {}),
      };

      const createRes = await fetch(`${baseUrl}/chats?documentId=${encodeURIComponent(chatId)}`, {
        method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: fieldsPayload }), redirect: 'error',
      });
      if (!createRes.ok) return jsonResponse({ success: false, error: 'Errore creazione chat' }, 500, {}, piCors.headers);
      return jsonResponse({ success: true, chatId, existing: false }, 201, {}, piCors.headers);
    } catch (err: any) {
      return jsonResponse({ success: false, error: err?.message || 'Errore creazione chat' }, 502, {}, piCors.headers);
    }
  }

  if (method === 'GET' && pathname === '/api/chats') {
    const piAccessToken = extractBearerToken(request, {}) || url.searchParams.get('piAccessToken') || '';
    if (!piAccessToken) return jsonResponse({ success: false, error: 'Token Pi Pioneer obbligatorio' }, 401, {}, piCors.headers);

    const sa = resolveFirebaseServiceAccount(env);
    if (!sa) return jsonResponse({ success: false, error: 'FIREBASE_SERVICE_ACCOUNT non configurato' }, 503, {}, piCors.headers);

    try {
      const meRes = await fetch(`${PI_API_BASE}/me`, { method: 'GET', headers: { Authorization: `Bearer ${piAccessToken}` }, redirect: 'error' });
      if (!meRes.ok) return jsonResponse({ success: false, error: 'Token Pi non valido' }, 401, {}, piCors.headers);
      const meData: any = await meRes.json().catch(() => ({}));
      const uid = meData?.uid;
      if (!uid) return jsonResponse({ success: false, error: 'UID non valido' }, 401, {}, piCors.headers);

      const accessToken = await getGoogleDatastoreAccessToken(sa);
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/${encodeURIComponent(sa.database_id || 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa')}/documents`;

      const [res1, res2] = await Promise.all([
        fetch(`${baseUrl}/chats?where=participant1Uid==${encodeURIComponent(uid)}&orderBy=lastMessageAt desc`, { headers: { Authorization: `Bearer ${accessToken}` }, redirect: 'error' }),
        fetch(`${baseUrl}/chats?where=participant2Uid==${encodeURIComponent(uid)}&orderBy=lastMessageAt desc`, { headers: { Authorization: `Bearer ${accessToken}` }, redirect: 'error' }),
      ]);
      const [data1, data2]: any[] = await Promise.all([res1.json().catch(() => ({})), res2.json().catch(() => ({}))]);
      const allChats = [...(data1?.documents || []), ...(data2?.documents || [])].map((doc: any) => ({ id: doc.name.split('/').pop(), ...doc.fields }));
      return jsonResponse({ success: true, chats: allChats }, 200, {}, piCors.headers);
    } catch (err: any) {
      return jsonResponse({ success: false, error: err?.message || 'Errore recupero chat' }, 502, {}, piCors.headers);
    }
  }

  if (method === 'GET' && pathname.startsWith('/api/chats/') && pathname.endsWith('/messages')) {
    const chatId = pathname.split('/')[3];
    const piAccessToken = extractBearerToken(request, {}) || url.searchParams.get('piAccessToken') || '';
    if (!piAccessToken || !chatId) return jsonResponse({ success: false, error: 'Parametri mancanti' }, 400, {}, piCors.headers);

    const sa = resolveFirebaseServiceAccount(env);
    if (!sa) return jsonResponse({ success: false, error: 'FIREBASE_SERVICE_ACCOUNT non configurato' }, 503, {}, piCors.headers);

    try {
      const meRes = await fetch(`${PI_API_BASE}/me`, { method: 'GET', headers: { Authorization: `Bearer ${piAccessToken}` }, redirect: 'error' });
      if (!meRes.ok) return jsonResponse({ success: false, error: 'Token Pi non valido' }, 401, {}, piCors.headers);
      const meData: any = await meRes.json().catch(() => ({}));
      const uid = meData?.uid;
      if (!uid) return jsonResponse({ success: false, error: 'UID non valido' }, 401, {}, piCors.headers);

      const accessToken = await getGoogleDatastoreAccessToken(sa);
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/${encodeURIComponent(sa.database_id || 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa')}/documents`;

      const chatRes = await fetch(`${baseUrl}/chats/${encodeURIComponent(chatId)}`, { headers: { Authorization: `Bearer ${accessToken}` }, redirect: 'error' });
      if (!chatRes.ok) return jsonResponse({ success: false, error: 'Chat non trovata' }, 404, {}, piCors.headers);
      const chat: any = await chatRes.json();
      const p1 = chat.fields?.participant1Uid?.stringValue;
      const p2 = chat.fields?.participant2Uid?.stringValue;
      if (p1 !== uid && p2 !== uid) return jsonResponse({ success: false, error: 'Accesso negato' }, 403, {}, piCors.headers);

      const msgRes = await fetch(`${baseUrl}/chats/${encodeURIComponent(chatId)}/messages?orderBy=timestamp desc`, { headers: { Authorization: `Bearer ${accessToken}` }, redirect: 'error' });
      if (!msgRes.ok) return jsonResponse({ success: true, messages: [] }, 200, {}, piCors.headers);
      const msgData: any = await msgRes.json();
      const messages = (msgData.documents || []).map((doc: any) => ({ id: doc.name.split('/').pop(), ...doc.fields }));
      return jsonResponse({ success: true, messages }, 200, {}, piCors.headers);
    } catch (err: any) {
      return jsonResponse({ success: false, error: err?.message || 'Errore recupero messaggi' }, 502, {}, piCors.headers);
    }
  }

  if (method === 'POST' && pathname.startsWith('/api/chats/') && pathname.endsWith('/messages')) {
    const chatId = pathname.split('/')[3];
    const body = await parseJsonBody(request);
    if (!body) return jsonResponse({ success: false, error: 'Body JSON non valido' }, 400, {}, piCors.headers);
    const { content, type = 'text', voiceNoteUrl, voiceDurationSec } = body || {};
    const piAccessToken = extractBearerToken(request, body);
    if (!piAccessToken || !chatId || !content) return jsonResponse({ success: false, error: 'Parametri mancanti' }, 400, {}, piCors.headers);

    const sa = resolveFirebaseServiceAccount(env);
    if (!sa) return jsonResponse({ success: false, error: 'FIREBASE_SERVICE_ACCOUNT non configurato' }, 503, {}, piCors.headers);

    try {
      const meRes = await fetch(`${PI_API_BASE}/me`, { method: 'GET', headers: { Authorization: `Bearer ${piAccessToken}` }, redirect: 'error' });
      if (!meRes.ok) return jsonResponse({ success: false, error: 'Token Pi non valido' }, 401, {}, piCors.headers);
      const meData: any = await meRes.json().catch(() => ({}));
      const uid = meData?.uid;
      if (!uid) return jsonResponse({ success: false, error: 'UID non valido' }, 401, {}, piCors.headers);

      const accessToken = await getGoogleDatastoreAccessToken(sa);
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/${encodeURIComponent(sa.database_id || 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa')}/documents`;

      const chatRes = await fetch(`${baseUrl}/chats/${encodeURIComponent(chatId)}`, { headers: { Authorization: `Bearer ${accessToken}` }, redirect: 'error' });
      if (!chatRes.ok) return jsonResponse({ success: false, error: 'Chat non trovata' }, 404, {}, piCors.headers);
      const chat: any = await chatRes.json();
      const p1 = chat.fields?.participant1Uid?.stringValue;
      const p2 = chat.fields?.participant2Uid?.stringValue;
      if (p1 !== uid && p2 !== uid) return jsonResponse({ success: false, error: 'Accesso negato' }, 403, {}, piCors.headers);

      const messageId = `msg_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
      const now = new Date().toISOString();
      const msgFields = {
        id: { stringValue: messageId }, chatId: { stringValue: chatId }, senderUid: { stringValue: uid },
        content: { stringValue: content }, type: { stringValue: type }, timestamp: { timestampValue: now },
        ...(voiceNoteUrl ? { voiceNoteUrl: { stringValue: voiceNoteUrl } } : {}),
        ...(voiceDurationSec ? { voiceDurationSec: { integerValue: String(voiceDurationSec) } } : {}),
      };

      const msgRes = await fetch(`${baseUrl}/chats/${encodeURIComponent(chatId)}/messages?documentId=${encodeURIComponent(messageId)}`, {
        method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: msgFields }), redirect: 'error',
      });
      if (!msgRes.ok) return jsonResponse({ success: false, error: 'Errore invio messaggio' }, 500, {}, piCors.headers);

      await fetch(`${baseUrl}/chats/${encodeURIComponent(chatId)}`, {
        method: 'PATCH', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: { lastMessageAt: { timestampValue: now }, lastMessagePreview: { stringValue: String(content).slice(0, 200) } } }), redirect: 'error',
      });

      return jsonResponse({ success: true, messageId }, 201, {}, piCors.headers);
    } catch (err: any) {
      return jsonResponse({ success: false, error: err?.message || 'Errore invio messaggio' }, 502, {}, piCors.headers);
    }
  }

  // ==================== WEBRTC SIGNALING (Worker) ====================
  if (method === 'POST' && pathname === '/api/calls') {
    const body = await parseJsonBody(request);
    if (!body) return jsonResponse({ success: false, error: 'Body JSON non valido' }, 400, {}, piCors.headers);
    const { calleeUid, listingId } = body || {};
    const piAccessToken = extractBearerToken(request, body);
    if (!piAccessToken) return jsonResponse({ success: false, error: 'Token Pi Pioneer obbligatorio' }, 401, {}, piCors.headers);
    if (!calleeUid || !isValidPiIdentifier(calleeUid)) return jsonResponse({ success: false, error: 'calleeUid mancante o non valido' }, 400, {}, piCors.headers);

    const sa = resolveFirebaseServiceAccount(env);
    if (!sa) return jsonResponse({ success: false, error: 'FIREBASE_SERVICE_ACCOUNT non configurato' }, 503, {}, piCors.headers);

    try {
      const meRes = await fetch(`${PI_API_BASE}/me`, { method: 'GET', headers: { Authorization: `Bearer ${piAccessToken}` }, redirect: 'error' });
      if (!meRes.ok) return jsonResponse({ success: false, error: 'Token Pi non valido' }, 401, {}, piCors.headers);
      const meData: any = await meRes.json().catch(() => ({}));
      const callerUid = meData?.uid;
      if (!callerUid || callerUid === calleeUid) return jsonResponse({ success: false, error: 'Utenti non validi' }, 400, {}, piCors.headers);

      const accessToken = await getGoogleDatastoreAccessToken(sa);
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/${encodeURIComponent(sa.database_id || 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa')}/documents`;

      const callId = `call_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
      const now = new Date().toISOString();
      const fieldsPayload = {
        id: { stringValue: callId }, callerUid: { stringValue: callerUid }, calleeUid: { stringValue: calleeUid },
        status: { stringValue: 'ringing' }, createdAt: { timestampValue: now },
        ...(listingId ? { listingId: { stringValue: listingId } } : {}),
      };

      const createRes = await fetch(`${baseUrl}/calls?documentId=${encodeURIComponent(callId)}`, {
        method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: fieldsPayload }), redirect: 'error',
      });
      if (!createRes.ok) return jsonResponse({ success: false, error: 'Errore creazione chiamata' }, 500, {}, piCors.headers);
      return jsonResponse({ success: true, callId }, 201, {}, piCors.headers);
    } catch (err: any) {
      return jsonResponse({ success: false, error: err?.message || 'Errore creazione chiamata' }, 502, {}, piCors.headers);
    }
  }

  if (method === 'POST' && pathname.startsWith('/api/calls/') && pathname.endsWith('/signal')) {
    const callId = pathname.split('/')[3];
    const body = await parseJsonBody(request);
    if (!body) return jsonResponse({ success: false, error: 'Body JSON non valido' }, 400, {}, piCors.headers);
    const { type, payload } = body || {};
    const piAccessToken = extractBearerToken(request, body);
    if (!piAccessToken || !callId || !type || !payload) return jsonResponse({ success: false, error: 'Parametri mancanti' }, 400, {}, piCors.headers);
    if (!['offer', 'answer', 'ice-candidate'].includes(type)) return jsonResponse({ success: false, error: 'Type non valido' }, 400, {}, piCors.headers);

    const sa = resolveFirebaseServiceAccount(env);
    if (!sa) return jsonResponse({ success: false, error: 'FIREBASE_SERVICE_ACCOUNT non configurato' }, 503, {}, piCors.headers);

    try {
      const meRes = await fetch(`${PI_API_BASE}/me`, { method: 'GET', headers: { Authorization: `Bearer ${piAccessToken}` }, redirect: 'error' });
      if (!meRes.ok) return jsonResponse({ success: false, error: 'Token Pi non valido' }, 401, {}, piCors.headers);
      const meData: any = await meRes.json().catch(() => ({}));
      const uid = meData?.uid;
      if (!uid) return jsonResponse({ success: false, error: 'UID non valido' }, 401, {}, piCors.headers);

      const accessToken = await getGoogleDatastoreAccessToken(sa);
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/${encodeURIComponent(sa.database_id || 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa')}/documents`;

      const callRes = await fetch(`${baseUrl}/calls/${encodeURIComponent(callId)}`, { headers: { Authorization: `Bearer ${accessToken}` }, redirect: 'error' });
      if (!callRes.ok) return jsonResponse({ success: false, error: 'Chiamata non trovata' }, 404, {}, piCors.headers);
      const call: any = await callRes.json();
      const caller = call.fields?.callerUid?.stringValue;
      const callee = call.fields?.calleeUid?.stringValue;
      if (caller !== uid && callee !== uid) return jsonResponse({ success: false, error: 'Accesso negato' }, 403, {}, piCors.headers);

      const signalId = `sig_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
      const now = new Date().toISOString();
      const signalFields = {
        id: { stringValue: signalId }, callId: { stringValue: callId }, senderUid: { stringValue: uid },
        type: { stringValue: type },
        payload: { mapValue: { fields: Object.fromEntries(Object.entries(payload).map(([k, v]) => [k, { stringValue: String(v) }])) } },
        timestamp: { timestampValue: now },
      };

      const signalRes = await fetch(`${baseUrl}/calls/${encodeURIComponent(callId)}/signaling?documentId=${encodeURIComponent(signalId)}`, {
        method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: signalFields }), redirect: 'error',
      });
      if (!signalRes.ok) return jsonResponse({ success: false, error: 'Errore invio signaling' }, 500, {}, piCors.headers);
      return jsonResponse({ success: true, signalId }, 201, {}, piCors.headers);
    } catch (err: any) {
      return jsonResponse({ success: false, error: err?.message || 'Errore signaling' }, 502, {}, piCors.headers);
    }
  }

  if (method === 'GET' && pathname.startsWith('/api/calls/') && pathname.endsWith('/signaling')) {
    const callId = pathname.split('/')[3];
    const piAccessToken = extractBearerToken(request, {}) || url.searchParams.get('piAccessToken') || '';
    if (!piAccessToken || !callId) return jsonResponse({ success: false, error: 'Parametri mancanti' }, 400, {}, piCors.headers);

    const sa = resolveFirebaseServiceAccount(env);
    if (!sa) return jsonResponse({ success: false, error: 'FIREBASE_SERVICE_ACCOUNT non configurato' }, 503, {}, piCors.headers);

    try {
      const meRes = await fetch(`${PI_API_BASE}/me`, { method: 'GET', headers: { Authorization: `Bearer ${piAccessToken}` }, redirect: 'error' });
      if (!meRes.ok) return jsonResponse({ success: false, error: 'Token Pi non valido' }, 401, {}, piCors.headers);
      const meData: any = await meRes.json().catch(() => ({}));
      const uid = meData?.uid;
      if (!uid) return jsonResponse({ success: false, error: 'UID non valido' }, 401, {}, piCors.headers);

      const accessToken = await getGoogleDatastoreAccessToken(sa);
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/${encodeURIComponent(sa.database_id || 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa')}/documents`;

      const callRes = await fetch(`${baseUrl}/calls/${encodeURIComponent(callId)}`, { headers: { Authorization: `Bearer ${accessToken}` }, redirect: 'error' });
      if (!callRes.ok) return jsonResponse({ success: false, error: 'Chiamata non trovata' }, 404, {}, piCors.headers);
      const call: any = await callRes.json();
      const caller = call.fields?.callerUid?.stringValue;
      const callee = call.fields?.calleeUid?.stringValue;
      if (caller !== uid && callee !== uid) return jsonResponse({ success: false, error: 'Accesso negato' }, 403, {}, piCors.headers);

      const sigRes = await fetch(`${baseUrl}/calls/${encodeURIComponent(callId)}/signaling?orderBy=timestamp`, { headers: { Authorization: `Bearer ${accessToken}` }, redirect: 'error' });
      if (!sigRes.ok) return jsonResponse({ success: true, signals: [] }, 200, {}, piCors.headers);
      const sigData: any = await sigRes.json();
      const signals = (sigData.documents || []).map((doc: any) => ({ id: doc.name.split('/').pop(), ...doc.fields }));
      return jsonResponse({ success: true, signals }, 200, {}, piCors.headers);
    } catch (err: any) {
      return jsonResponse({ success: false, error: err?.message || 'Errore recupero signaling' }, 502, {}, piCors.headers);
    }
  }

  if (method === 'PATCH' && pathname.startsWith('/api/calls/')) {
    const callId = pathname.split('/')[3];
    const body = await parseJsonBody(request);
    if (!body) return jsonResponse({ success: false, error: 'Body JSON non valido' }, 400, {}, piCors.headers);
    const { status, durationSec } = body || {};
    const piAccessToken = extractBearerToken(request, body);
    if (!piAccessToken || !callId || !status) return jsonResponse({ success: false, error: 'Parametri mancanti' }, 400, {}, piCors.headers);
    if (!['ringing', 'connected', 'ended', 'rejected', 'missed'].includes(status)) return jsonResponse({ success: false, error: 'Status non valido' }, 400, {}, piCors.headers);

    const sa = resolveFirebaseServiceAccount(env);
    if (!sa) return jsonResponse({ success: false, error: 'FIREBASE_SERVICE_ACCOUNT non configurato' }, 503, {}, piCors.headers);

    try {
      const meRes = await fetch(`${PI_API_BASE}/me`, { method: 'GET', headers: { Authorization: `Bearer ${piAccessToken}` }, redirect: 'error' });
      if (!meRes.ok) return jsonResponse({ success: false, error: 'Token Pi non valido' }, 401, {}, piCors.headers);
      const meData: any = await meRes.json().catch(() => ({}));
      const uid = meData?.uid;
      if (!uid) return jsonResponse({ success: false, error: 'UID non valido' }, 401, {}, piCors.headers);

      const accessToken = await getGoogleDatastoreAccessToken(sa);
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/${encodeURIComponent(sa.database_id || 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa')}/documents`;

      const callRes = await fetch(`${baseUrl}/calls/${encodeURIComponent(callId)}`, { headers: { Authorization: `Bearer ${accessToken}` }, redirect: 'error' });
      if (!callRes.ok) return jsonResponse({ success: false, error: 'Chiamata non trovata' }, 404, {}, piCors.headers);
      const call: any = await callRes.json();
      const caller = call.fields?.callerUid?.stringValue;
      const callee = call.fields?.calleeUid?.stringValue;
      if (caller !== uid && callee !== uid) return jsonResponse({ success: false, error: 'Accesso negato' }, 403, {}, piCors.headers);

      const now = new Date().toISOString();
      const updateFields: any = { status: { stringValue: status } };
      if (status === 'ended' || status === 'rejected') {
        updateFields.endedAt = { timestampValue: now };
        if (durationSec) updateFields.durationSec = { integerValue: String(durationSec) };
      }

      const updateRes = await fetch(`${baseUrl}/calls/${encodeURIComponent(callId)}`, {
        method: 'PATCH', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: updateFields }), redirect: 'error',
      });
      if (!updateRes.ok) return jsonResponse({ success: false, error: 'Errore aggiornamento chiamata' }, 500, {}, piCors.headers);
      return jsonResponse({ success: true }, 200, {}, piCors.headers);
    } catch (err: any) {
      return jsonResponse({ success: false, error: err?.message || 'Errore aggiornamento chiamata' }, 502, {}, piCors.headers);
    }
  }

  // ==================== SALVAVATUTTO GUIDES (Worker) ====================
  if (method === 'POST' && pathname === '/api/guides') {
    const body = await parseJsonBody(request);
    if (!body) return jsonResponse({ success: false, error: 'Body JSON non valido' }, 400, {}, piCors.headers);
    const { title, category, content, steps, tags, author, readTimeMin } = body || {};
    const piAccessToken = extractBearerToken(request, body);
    if (!piAccessToken) return jsonResponse({ success: false, error: 'Token Pi Pioneer obbligatorio' }, 401, {}, piCors.headers);
    if (!title || !content || !steps || !Array.isArray(steps) || steps.length === 0) return jsonResponse({ success: false, error: 'Campi obbligatori mancanti' }, 400, {}, piCors.headers);

    const sa = resolveFirebaseServiceAccount(env);
    if (!sa) return jsonResponse({ success: false, error: 'FIREBASE_SERVICE_ACCOUNT non configurato' }, 503, {}, piCors.headers);

    try {
      const meRes = await fetch(`${PI_API_BASE}/me`, { method: 'GET', headers: { Authorization: `Bearer ${piAccessToken}` }, redirect: 'error' });
      if (!meRes.ok) return jsonResponse({ success: false, error: 'Token Pi non valido' }, 401, {}, piCors.headers);
      const meData: any = await meRes.json().catch(() => ({}));
      const uid = meData?.uid;
      if (!uid) return jsonResponse({ success: false, error: 'UID non valido' }, 401, {}, piCors.headers);

      const accessToken = await getGoogleDatastoreAccessToken(sa);
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/${encodeURIComponent(sa.database_id || 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa')}/documents`;

      const guideId = `salv-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
      const now = new Date().toISOString();
      const fieldsPayload = {
        id: { stringValue: guideId }, authorUid: { stringValue: uid }, title: { stringValue: title },
        category: { stringValue: category || 'Generale' }, content: { stringValue: content },
        steps: { arrayValue: { values: steps.map((s: any) => ({ stringValue: String(s) })) } },
        tags: { arrayValue: { values: (tags || []).map((t: any) => ({ stringValue: String(t) })) } },
        author: { stringValue: author || meData?.username || 'Autore Locale' }, upvotes: { integerValue: '1' },
        readTimeMin: { integerValue: String(readTimeMin || Math.max(2, Math.round(String(content).length / 100))) },
        lastUpdated: { stringValue: now },
      };

      const createRes = await fetch(`${baseUrl}/guides?documentId=${encodeURIComponent(guideId)}`, {
        method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: fieldsPayload }), redirect: 'error',
      });
      if (!createRes.ok) return jsonResponse({ success: false, error: 'Errore creazione guida' }, 500, {}, piCors.headers);
      return jsonResponse({ success: true, guideId }, 201, {}, piCors.headers);
    } catch (err: any) {
      return jsonResponse({ success: false, error: err?.message || 'Errore creazione guida' }, 502, {}, piCors.headers);
    }
  }

  if (method === 'GET' && pathname === '/api/guides') {
    const sa = resolveFirebaseServiceAccount(env);
    if (!sa) return jsonResponse({ success: false, error: 'FIREBASE_SERVICE_ACCOUNT non configurato' }, 503, {}, piCors.headers);

    try {
      const accessToken = await getGoogleDatastoreAccessToken(sa);
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/${encodeURIComponent(sa.database_id || 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa')}/documents`;

      const res1 = await fetch(`${baseUrl}/guides?orderBy=lastUpdated desc&limit=50`, { headers: { Authorization: `Bearer ${accessToken}` }, redirect: 'error' });
      if (!res1.ok) return jsonResponse({ success: false, error: 'Errore recupero guide' }, 500, {}, piCors.headers);
      const data: any = await res1.json();
      const guides = (data.documents || []).map((doc: any) => ({ id: doc.name.split('/').pop(), ...doc.fields }));
      return jsonResponse({ success: true, guides }, 200, {}, piCors.headers);
    } catch (err: any) {
      return jsonResponse({ success: false, error: err?.message || 'Errore recupero guide' }, 502, {}, piCors.headers);
    }
  }

  if (method === 'POST' && pathname.startsWith('/api/guides/') && pathname.endsWith('/upvote')) {
    const guideId = pathname.split('/')[3];
    const body = await parseJsonBody(request);
    if (!body) return jsonResponse({ success: false, error: 'Body JSON non valido' }, 400, {}, piCors.headers);
    const piAccessToken = extractBearerToken(request, body);
    if (!piAccessToken || !guideId) return jsonResponse({ success: false, error: 'Parametri mancanti' }, 400, {}, piCors.headers);

    const sa = resolveFirebaseServiceAccount(env);
    if (!sa) return jsonResponse({ success: false, error: 'FIREBASE_SERVICE_ACCOUNT non configurato' }, 503, {}, piCors.headers);

    try {
      const meRes = await fetch(`${PI_API_BASE}/me`, { method: 'GET', headers: { Authorization: `Bearer ${piAccessToken}` }, redirect: 'error' });
      if (!meRes.ok) return jsonResponse({ success: false, error: 'Token Pi non valido' }, 401, {}, piCors.headers);
      const meData: any = await meRes.json().catch(() => ({}));
      const uid = meData?.uid;
      if (!uid) return jsonResponse({ success: false, error: 'UID non valido' }, 401, {}, piCors.headers);

      const accessToken = await getGoogleDatastoreAccessToken(sa);
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/${encodeURIComponent(sa.database_id || 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa')}/documents`;

      const guideRes = await fetch(`${baseUrl}/guides/${encodeURIComponent(guideId)}`, { headers: { Authorization: `Bearer ${accessToken}` }, redirect: 'error' });
      if (!guideRes.ok) return jsonResponse({ success: false, error: 'Guida non trovata' }, 404, {}, piCors.headers);
      const guide: any = await guideRes.json();
      if (guide.fields?.authorUid?.stringValue === uid) return jsonResponse({ success: false, error: 'Non puoi votare la tua guida' }, 403, {}, piCors.headers);

      for (let attempt = 0; attempt < 3; attempt++) {
        const getRes = await fetch(`${baseUrl}/guides/${encodeURIComponent(guideId)}`, { headers: { Authorization: `Bearer ${accessToken}` }, redirect: 'error' });
        if (!getRes.ok) return jsonResponse({ success: false, error: 'Errore lettura guida' }, 500, {}, piCors.headers);
        const existing: any = await getRes.json();
        const currentUpvotes = Number(existing.fields?.upvotes?.integerValue || '1');
        const updateTime = existing.updateTime;
        const patchRes = await fetch(`${baseUrl}/guides/${encodeURIComponent(guideId)}?currentDocument.updateTime=${encodeURIComponent(updateTime)}`, {
          method: 'PATCH', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ fields: { upvotes: { integerValue: String(currentUpvotes + 1) } } }), redirect: 'error',
        });
        if (patchRes.ok) return jsonResponse({ success: true, upvotes: currentUpvotes + 1 }, 200, {}, piCors.headers);
        if (patchRes.status !== 409 && patchRes.status !== 412) return jsonResponse({ success: false, error: 'Errore upvote' }, 500, {}, piCors.headers);
      }

      return jsonResponse({ success: false, error: 'Conflitto upvote, riprova' }, 409, {}, piCors.headers);
    } catch (err: any) {
      return jsonResponse({ success: false, error: err?.message || 'Errore upvote' }, 502, {}, piCors.headers);
    }
  }

  if (method === 'POST' && pathname === '/api/merchant/ai') {
    const body = await parseJsonBody(request);
    if (!body || typeof body.draft !== 'object' || body.draft === null) {
      return jsonResponse(
        { success: false, error: 'Campo obbligatorio: draft (oggetto con i dati del venditore).' },
        400,
        NO_CACHE_HEADERS
      );
    }
    const result = await runMerchantAi(
      body.draft,
      body.context && typeof body.context === 'object' ? body.context : {},
      env
    );
    return jsonResponse(result, 200, NO_CACHE_HEADERS);
  }

  if (method === 'POST' && pathname === '/api/ai/assist') {
    const body = await parseJsonBody(request);
    if (!body) {
      return jsonResponse({ success: false, error: 'Body JSON non valido' }, 400, NO_CACHE_HEADERS);
    }
    const textPrompt = String(body.textPrompt || body.prompt || '').trim();
    const imageBase64 = String(body.imageBase64 || '').trim();
    if (!textPrompt && !imageBase64 && !body.mediaUrl) {
      return jsonResponse(
        { success: false, configured: true, error: 'prompt obbligatorio.' },
        400,
        NO_CACHE_HEADERS
      );
    }
    const result = await runAiAssist(
      {
        targetSection: body.targetSection,
        textPrompt,
        imageBase64,
        mimeType: body.mimeType,
        mediaUrl: body.mediaUrl,
        context: body.context,
      },
      env
    );
    return jsonResponse(result, 200, NO_CACHE_HEADERS);
  }

  // Creative Studio — progetti creativi (contratto invariato: /api/ads/creative/projects)
  if (pathname === '/api/ads/creative/projects') {
    if (method === 'GET') {
      const advertiserId = url.searchParams.get('advertiserId') || '';
      const projects = Array.from(workerCreativeProjects.values()).filter(
        (item) => !advertiserId || item.advertiserId === advertiserId
      );
      return jsonResponse(
        { success: true, projects, count: projects.length },
        200,
        NO_CACHE_HEADERS
      );
    }
    if (method === 'POST') {
      const body = await parseJsonBody(request);
      if (!body?.name || !body?.type || !body?.width || !body?.height) {
        return jsonResponse(
          { success: false, error: 'Campi obbligatori: name, type, width, height' },
          400,
          NO_CACHE_HEADERS
        );
      }
      const id = String(body.id || `prj_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`);
      const now = new Date().toISOString();
      const project: Record<string, any> = {
        id,
        advertiserId: String(body.advertiserId || request.headers.get('x-user-id') || ''),
        name: String(body.name),
        type: body.type,
        canvasState: body.canvasState && typeof body.canvasState === 'object' ? body.canvasState : {},
        width: Number(body.width),
        height: Number(body.height),
        format: body.format ?? null,
        status: body.status || 'draft',
        exportedUrl: body.exportedUrl ?? null,
        mimeType: body.mimeType ?? null,
        createdAt: now,
        updatedAt: now,
      };
      workerCreativeProjects.set(id, project);
    await saveAdsRow(env, 'project', id, project);
      return jsonResponse({ success: true, project }, 201, NO_CACHE_HEADERS);
    }
  }

  if (pathname.startsWith('/api/ads/creative/projects/')) {
    const segments = pathname.split('/');
    const id = segments[5] || '';
    const action = segments[6] || '';
    const existing = id ? workerCreativeProjects.get(id) : undefined;

    if (method === 'GET' && !action) {
      if (!existing) {
        return jsonResponse({ success: false, error: 'Progetto non trovato' }, 404, NO_CACHE_HEADERS);
      }
      return jsonResponse({ success: true, project: existing }, 200, NO_CACHE_HEADERS);
    }

    if ((method === 'PUT' || method === 'PATCH') && !action) {
      if (!existing) {
        return jsonResponse({ success: false, error: 'Progetto non trovato' }, 404, NO_CACHE_HEADERS);
      }
      const body = (await parseJsonBody(request)) || {};
      const project = { ...existing, ...body, id, updatedAt: new Date().toISOString() };
      workerCreativeProjects.set(id, project);
    await saveAdsRow(env, 'project', id, project);
      return jsonResponse({ success: true, project }, 200, NO_CACHE_HEADERS);
    }

    if (method === 'DELETE' && !action) {
      await deleteAdsRow(env, 'project', id);
      if (!workerCreativeProjects.delete(id)) {
        return jsonResponse({ success: false, error: 'Progetto non trovato' }, 404, NO_CACHE_HEADERS);
      }
      return jsonResponse({ success: true }, 200, NO_CACHE_HEADERS);
    }

    if (method === 'POST' && action === 'export') {
      if (!existing) {
        return jsonResponse({ success: false, error: 'Progetto non trovato' }, 404, NO_CACHE_HEADERS);
      }
      const body = (await parseJsonBody(request)) || {};
      const now = new Date().toISOString();
      const project = {
        ...existing,
        exportedUrl: body.exportedUrl || null,
        exportedMimeType: body.mimeType || null,
        exportedAt: now,
        status: 'exported',
        updatedAt: now,
      };
      workerCreativeProjects.set(id, project);
    await saveAdsRow(env, 'project', id, project);
      return jsonResponse({ success: true, project }, 200, NO_CACHE_HEADERS);
    }
  }

  // Creative Studio — libreria media (contratto invariato: /api/ads/creative/media)
  if (pathname === '/api/ads/creative/media') {
    if (method === 'GET') {
      const advertiserId = url.searchParams.get('advertiserId') || '';
      const media = Array.from(workerCreativeMedia.values()).filter(
        (item) => !advertiserId || item.advertiserId === advertiserId
      );
      return jsonResponse({ success: true, media, count: media.length }, 200, NO_CACHE_HEADERS);
    }
    if (method === 'POST') {
      const body = await parseJsonBody(request);
      if (!body?.fileKey || !body?.fileUrl || !body?.fileName || !body?.mimeType) {
        return jsonResponse(
          { success: false, error: 'Campi obbligatori: fileKey, fileUrl, fileName, mimeType' },
          400,
          NO_CACHE_HEADERS
        );
      }
      const id = String(body.id || `med_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`);
      const item: Record<string, any> = {
        id,
        advertiserId: String(body.advertiserId || request.headers.get('x-user-id') || ''),
        fileKey: String(body.fileKey),
        fileUrl: String(body.fileUrl),
        fileName: String(body.fileName),
        mimeType: String(body.mimeType),
        sizeBytes: Number(body.sizeBytes || 0),
        tags: Array.isArray(body.tags) ? body.tags : [],
        createdAt: new Date().toISOString(),
      };
      workerCreativeMedia.set(id, item);
    await saveAdsRow(env, 'media', id, item);
      return jsonResponse({ success: true, media: item }, 201, NO_CACHE_HEADERS);
    }
  }

  if (method === 'DELETE' && pathname.startsWith('/api/ads/creative/media/')) {
    const id = pathname.split('/')[5] || '';
    await deleteAdsRow(env, 'media', id);
    if (!workerCreativeMedia.delete(id)) {
      return jsonResponse({ success: false, error: 'Media non trovato' }, 404, NO_CACHE_HEADERS);
    }
    return jsonResponse({ success: true }, 200, NO_CACHE_HEADERS);
  }

  // ==================== INTEGRATIONS STATUS ====================
  if (method === 'GET' && pathname === '/api/integrations/status') {
    return jsonResponse(buildIntegrationsStatus(env), 200, NO_CACHE_HEADERS);
  }

  // ==================== GEO / IP ====================
  if (method === 'GET' && pathname === '/api/geo/ip') {
    const cf = (request as Request & { cf?: Record<string, any> }).cf;
    const countryCode = String(request.headers.get('CF-IPCountry') || cf?.country || '')
      .trim()
      .toUpperCase();
    const validCode = /^[A-Z]{2}$/.test(countryCode) && countryCode !== 'XX' && countryCode !== 'T1' ? countryCode : null;
    return jsonResponse(
      {
        success: Boolean(validCode),
        countryCode: validCode,
        city: typeof cf?.city === 'string' ? cf.city : null,
        region: typeof cf?.region === 'string' ? cf.region : null,
        timezone: typeof cf?.timezone === 'string' ? cf.timezone : null,
        source: validCode ? 'cloudflare-edge' : 'unavailable',
      },
      200,
      NO_CACHE_HEADERS
    );
  }

  // ==================== PRICING / PRICE_LOCKED ====================
  if (method === 'GET' && pathname === '/api/pricing/countries') {
    const countries = listCountries().map((c) => ({
      alpha2: c.alpha2,
      alpha3: c.alpha3,
      nameIt: c.nameIt,
      nameEn: c.nameEn,
      isSovereign: c.isSovereign,
      currency: c.currency
        ? { code: c.currency.code, type: c.currency.type, symbol: c.currency.symbol }
        : null,
      I: c.I,
      I_source: c.I_source,
    }));
    return jsonResponse(
      {
        success: true,
        schema: PRICE_LOCK_SCHEMA,
        count: countries.length,
        B: BASE_PRICE_USD,
        B_currency: 'USD',
        launchCoefficient: LAUNCH_COEFFICIENT,
        formula: 'Math.ceil((B * I * 0.5 * fattoreDurata / P) * 100) / 100',
        durations: SUPPORTED_DURATIONS.map((days) => ({ days, factor: DURATION_FACTORS[days] })),
        countries,
      },
      200,
      { 'Cache-Control': 'public, max-age=300' }
    );
  }

  if (method === 'GET' && pathname === '/api/pricing/currencies') {
    try {
      const catalog = await getCurrencyCatalog();
      return jsonResponse({ success: true, ...catalog }, 200, { 'Cache-Control': 'public, max-age=3600' });
    } catch (err: any) {
      return jsonResponse(
        { success: false, error: err?.message || 'Catalogo valute temporaneamente non disponibile' },
        503,
        NO_CACHE_HEADERS
      );
    }
  }

  if (method === 'GET' && pathname === '/api/pricing/quote') {
    const url = new URL(request.url);
    try {
      const quote = await computePricingQuote({
        countryCode: url.searchParams.get('countryCode') || 'IT',
        durationDays: url.searchParams.get('durationDays')
          ? Number(url.searchParams.get('durationDays'))
          : 7,
      });
      return jsonResponse(
        {
          success: true,
          sandbox: isSandboxMode(env),
          ...quote,
        },
        200,
        NO_CACHE_HEADERS,
        PUBLIC_CORS_HEADERS
      );
    } catch (err) {
      return workerPriceLockError(err, PUBLIC_CORS_HEADERS);
    }
  }

  if (method === 'POST' && pathname === '/api/pricing/lock') {
    if (!env.DB) {
      return jsonResponse(
        {
          success: false,
          code: 'store-unavailable',
          error: 'Database D1 non configurato: impossibile emettere blocchi prezzo persistenti.',
        },
        503,
        NO_CACHE_HEADERS
      );
    }
    const body = await parseJsonBody(request);
    if (!body) {
      return jsonResponse({ success: false, error: 'Body JSON non valido' }, 400, NO_CACHE_HEADERS);
    }
    try {
      const lock = await createPriceLock(
        { countryCode: body.countryCode, durationDays: body.durationDays },
        { store: new D1PriceLockStore(env.DB), secret: String(env.PRICE_LOCK_HMAC_SECRET || '').trim() }
      );
      return jsonResponse({ success: true, lock }, 201, NO_CACHE_HEADERS);
    } catch (err) {
      return workerPriceLockError(err, PUBLIC_CORS_HEADERS);
    }
  }

  if (method === 'GET' && pathname.startsWith('/api/pricing/lock/')) {
    if (!env.DB) {
      return jsonResponse(
        {
          success: false,
          code: 'store-unavailable',
          error: 'Database D1 non configurato: impossibile leggere blocchi prezzo.',
        },
        503,
        NO_CACHE_HEADERS
      );
    }
    const id = decodeURIComponent(pathname.slice('/api/pricing/lock/'.length));
    try {
      const lock = await getPriceLock(id, {
        store: new D1PriceLockStore(env.DB),
        secret: String(env.PRICE_LOCK_HMAC_SECRET || '').trim(),
      });
      return jsonResponse({ success: true, lock }, 200, NO_CACHE_HEADERS);
    } catch (err) {
      return workerPriceLockError(err, PUBLIC_CORS_HEADERS);
    }
  }

  if (method === 'POST' && pathname === '/api/pi/orders') {
    const body = await parseJsonBody(request);
    if (!body) {
      return jsonResponse({ success: false, error: 'Body JSON non valido' }, 400, NO_CACHE_HEADERS);
    }
    const apiKey = getConfiguredPiApiKey(env);
    if (!apiKey) {
      return jsonResponse(
        {
          success: false,
          mode: 'unconfigured',
          error: 'PI_API_KEY non configurata: impossibile creare ordini di pagamento reali.',
        },
        503,
        NO_CACHE_HEADERS
      );
    }
    const caller = await verifyPiCaller(request, body);
    if (!caller.ok || !caller.uid) {
      return jsonResponse(
        { success: false, error: caller.error || 'Identità Pi non verificata' },
        caller.status || 401,
        NO_CACHE_HEADERS
      );
    }
    const amountPi = Number(body.amountPi);
    if (!Number.isFinite(amountPi) || amountPi <= 0 || amountPi > 1000) {
      return jsonResponse(
        { success: false, error: 'Importo ordine non valido (0 < amountPi <= 1000).' },
        400,
        NO_CACHE_HEADERS
      );
    }
    const metadata =
      body.metadata && typeof body.metadata === 'object' && !Array.isArray(body.metadata)
        ? (body.metadata as Record<string, unknown>)
        : {};
    const { orderId, payload } = await createPiOrderToken(apiKey, caller.uid, amountPi, metadata);
    return jsonResponse(
      {
        success: true,
        order: {
          orderId,
          userId: caller.uid,
          amountPi,
          metadata,
          expiresAt: payload.exp,
        },
        duplicate: false,
      },
      201,
      NO_CACHE_HEADERS
    );
  }

  // ==================== A2U RECONCILIATION ====================
  if (method === 'POST' && pathname === '/api/pi/a2u/reconcile') {
    const apiKey = getConfiguredPiApiKey(env);
    if (!apiKey) {
      return jsonResponse(
        { success: false, error: 'PI_API_KEY non configurata' },
        503,
        NO_CACHE_HEADERS,
        piCors.headers
      );
    }
    const body = await parseJsonBody(request);
    if (!body) {
      return jsonResponse({ success: false, error: 'Body JSON non valido' }, 400, NO_CACHE_HEADERS, piCors.headers);
    }
    const paymentId = String(body.paymentId || '').trim();
    const uid = String(body.uid || resolveUserIdFromHeaders(request.headers) || '').trim();
    if (!isValidPiIdentifier(paymentId) || !uid) {
      return jsonResponse(
        { success: false, error: 'paymentId e uid obbligatori' },
        400,
        NO_CACHE_HEADERS,
        piCors.headers
      );
    }
    const result = await reconcileA2uWithdrawal({ apiKey, paymentId, uid, env });
    return jsonResponse(result.body, result.status, NO_CACHE_HEADERS, piCors.headers);
  }

  // ==================== HANDSHAKES / PUNTO INCONTRO ====================
  if (method === 'POST' && (pathname === '/api/punto-incontro/propose' || pathname === '/api/handshakes/propose')) {
    const body = await parseJsonBody(request);
    if (!body) return jsonResponse({ success: false, error: 'Body JSON non valido' }, 400, NO_CACHE_HEADERS);
    const fromUserId = resolveUserIdFromHeaders(request.headers) || String(body.fromUserId || '').trim();
    if (!fromUserId) return jsonResponse({ success: false, error: 'Utente non autenticato' }, 401, NO_CACHE_HEADERS);
    const result = await createHandshake(env, {
      listingId: String(body.listingId || ''),
      fromUserId,
      toUserId: String(body.toUserId || body.sellerId || ''),
      message: typeof body.message === 'string' ? body.message : undefined,
      pin: typeof body.pin === 'string' ? body.pin : undefined,
    });
    if (result.error) return jsonResponse({ success: false, error: result.error }, result.status, NO_CACHE_HEADERS);
    return jsonResponse(
      { success: true, duplicate: Boolean(result.duplicate), handshake: result.record },
      result.status,
      NO_CACHE_HEADERS
    );
  }

  if (method === 'POST' && (pathname === '/api/punto-incontro/confirm' || pathname === '/api/handshakes/confirm')) {
    const body = await parseJsonBody(request);
    if (!body) return jsonResponse({ success: false, error: 'Body JSON non valido' }, 400, NO_CACHE_HEADERS);
    const userId = resolveUserIdFromHeaders(request.headers);
    if (!userId) return jsonResponse({ success: false, error: 'Utente non autenticato' }, 401, NO_CACHE_HEADERS);
    const result = await confirmHandshake(env, {
      handshakeId: String(body.handshakeId || body.id || ''),
      userId,
      pinCode: typeof body.pinCode === 'string' ? body.pinCode : undefined,
    });
    if (result.error) return jsonResponse({ success: false, error: result.error }, result.status, NO_CACHE_HEADERS);
    return jsonResponse({ success: true, handshake: result.record }, result.status, NO_CACHE_HEADERS);
  }

  // ==================== MEDIA / UPLOADS (D1) ====================
  if (method === 'POST' && pathname === '/api/uploads') {
    if (!env.DB) {
      return jsonResponse({ success: false, error: 'Storage media D1 non configurato' }, 503, NO_CACHE_HEADERS);
    }
    try {
      const contentType = String(request.headers.get('Content-Type') || '').toLowerCase();
      let bytes: Uint8Array;
      let mime = 'application/octet-stream';
      if (contentType.includes('multipart/form-data')) {
        const form = await request.formData();
        const fileEntry = form.get('file');
        if (!(fileEntry instanceof File)) {
          return jsonResponse({ success: false, error: 'Campo "file" mancante' }, 400, NO_CACHE_HEADERS);
        }
        mime = String(fileEntry.type || '').toLowerCase();
        bytes = new Uint8Array(await fileEntry.arrayBuffer());
      } else {
        mime = contentType.split(';')[0].trim() || mime;
        bytes = new Uint8Array(await request.arrayBuffer());
      }
      if (!mime.startsWith('image/') || WORKER_FORBIDDEN_UPLOAD_MIME.some((rx) => rx.test(mime))) {
        return jsonResponse({ success: false, error: `MIME type non consentito: ${mime}` }, 400, NO_CACHE_HEADERS);
      }
      if (bytes.byteLength <= 0 || bytes.byteLength > MAX_MEDIA_BYTES) {
        return jsonResponse(
          { success: false, error: `Dimensione file non valida (max ${MAX_MEDIA_BYTES} byte)` },
          400,
          NO_CACHE_HEADERS
        );
      }
      const id = `med_${crypto.randomUUID().replace(/-/g, '')}`;
      const ownerId = resolveUserIdFromHeaders(request.headers) || undefined;
      const stored = await putMedia(env, { id, contentType: mime, bytes, ownerId });
      if (!stored.ok) {
        return jsonResponse({ success: false, error: stored.error || 'Errore salvataggio media' }, stored.error === 'DB' ? 503 : 500, NO_CACHE_HEADERS);
      }
      return jsonResponse({ success: true, id, url: `/api/media/${id}`, size: bytes.byteLength, contentType: mime }, 201, NO_CACHE_HEADERS);
    } catch (err: any) {
      return jsonResponse({ success: false, error: err?.message || 'Errore upload media' }, 500, NO_CACHE_HEADERS);
    }
  }

  if (method === 'GET' && pathname.startsWith('/api/media/')) {
    const id = decodeURIComponent(pathname.slice('/api/media/'.length));
    if (!id || !/^[A-Za-z0-9_-]{3,128}$/.test(id)) {
      return jsonResponse({ success: false, error: 'ID media non valido' }, 400, NO_CACHE_HEADERS);
    }
    const found = await getMedia(env, id);
    if (!found) {
      return jsonResponse({ success: false, error: 'Media non trovato' }, 404, NO_CACHE_HEADERS);
    }
    return new Response(found.bytes as unknown as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': found.contentType,
        'Cache-Control': 'public, max-age=86400',
        ...PUBLIC_CORS_HEADERS,
      },
    });
  }

  if (method === 'POST' && pathname === '/api/uploads/presign') {
    const body = await parseJsonBody(request);
    if (!body) return jsonResponse({ success: false, error: 'Body JSON non valido' }, 400, NO_CACHE_HEADERS);
    const mime = String(body.contentType || body.mimeType || '').toLowerCase();
    if (!mime.startsWith('image/') || WORKER_FORBIDDEN_UPLOAD_MIME.some((rx) => rx.test(mime))) {
      return jsonResponse({ success: false, error: 'MIME type non consentito per presign' }, 400, NO_CACHE_HEADERS);
    }
    const id = `med_${crypto.randomUUID().replace(/-/g, '')}`;
    return jsonResponse(
      {
        success: true,
        fileKey: id,
        uploadUrl: '/api/uploads',
        publicUrl: `/api/media/${id}`,
        maxBytes: MAX_MEDIA_BYTES,
      },
      200,
      NO_CACHE_HEADERS
    );
  }

  // ==================== ADS SYSTEM (D1 + memory fallback) ====================
  if (pathname.startsWith('/api/ads/') || pathname === '/api/feed/ads' || pathname === '/api/impressions/certify') {
    await ensureWorkerAdsHydrated(env);

    if (method === 'GET' && pathname === '/api/ads/counter') {
      const key = String(url.searchParams.get('key') || 'global');
      return jsonResponse({ success: true, key, counters: readAdCounters(key) }, 200, NO_CACHE_HEADERS);
    }

    if (method === 'GET' && pathname === '/api/ads/campaigns') {
      const campaigns = [...workerAdCampaigns.values()];
      return jsonResponse({ success: true, campaigns, count: campaigns.length }, 200, NO_CACHE_HEADERS);
    }

    if (method === 'POST' && pathname === '/api/ads/campaigns') {
      const body = await parseJsonBody(request);
      if (!body || !body.title || !body.budgetTotal || !body.costPerImpression) {
        return jsonResponse(
          { success: false, error: 'Campi obbligatori mancanti: title, budgetTotal, costPerImpression' },
          400,
          NO_CACHE_HEADERS
        );
      }
      const now = Date.now();
      const id = String(body.id || `cmp_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`);
      const advertiserId = resolveUserIdFromHeaders(request.headers) || String(body.advertiserId || 'anonymous');
      const campaign = {
        ...body,
        id,
        advertiserId,
        budgetRemaining: typeof body.budgetRemaining === 'number' ? body.budgetRemaining : Number(body.budgetTotal),
        status: body.status || 'active',
        creativeIds: Array.isArray(body.creativeIds) ? body.creativeIds : [],
        stats: body.stats || { impressions: 0, certifiedImpressions: 0, spend: 0, rewards: 0 },
        createdAt: now,
        updatedAt: now,
      };
      workerAdCampaigns.set(id, campaign);
      await saveAdsRow(env, 'campaign', id, campaign);
      return jsonResponse({ success: true, campaign }, 201, NO_CACHE_HEADERS);
    }

    if (method === 'PATCH' && pathname.startsWith('/api/ads/campaigns/') && pathname.endsWith('/adjust')) {
      const id = decodeURIComponent(pathname.slice('/api/ads/campaigns/'.length, -'/adjust'.length));
      const existing = workerAdCampaigns.get(id);
      if (!existing) return jsonResponse({ success: false, error: 'Campagna non trovata' }, 404, NO_CACHE_HEADERS);
      const body = await parseJsonBody(request);
      if (!body) return jsonResponse({ success: false, error: 'Body JSON non valido' }, 400, NO_CACHE_HEADERS);
      const immutableFields = ['countryCode', 'durationDays', 'amountPi', 'pricing', 'budgetTotal', 'costPerImpression'];
      const blocked = immutableFields.find(
        (field) =>
          Object.prototype.hasOwnProperty.call(body, field) ||
          (field === 'countryCode' &&
            body.targeting &&
            typeof body.targeting === 'object' &&
            Object.prototype.hasOwnProperty.call(body.targeting, 'countryCode') &&
            body.targeting.countryCode !== existing.targeting?.countryCode)
      );
      if (blocked) {
        return jsonResponse(
          { success: false, code: 'immutable-field', error: `Il campo "${blocked}" non è modificabile.` },
          400,
          NO_CACHE_HEADERS
        );
      }
      const now = Date.now();
      if (existing.status === 'completed' || existing.status === 'cancelled' || (existing.endDate && now > existing.endDate)) {
        return jsonResponse(
          { success: false, code: 'outside-paid-window', error: 'Campagna fuori dalla finestra pagata.' },
          409,
          NO_CACHE_HEADERS
        );
      }
      const updated = { ...existing, updatedAt: now };
      if (typeof body.title === 'string' && body.title.trim()) updated.title = body.title.trim().slice(0, 140);
      if (typeof body.description === 'string') updated.description = body.description.trim().slice(0, 1000);
      if (body.targeting && typeof body.targeting === 'object') {
        updated.targeting = { ...existing.targeting, ...body.targeting, countryCode: existing.targeting?.countryCode };
      }
      if (body.status === 'active' || body.status === 'paused') updated.status = body.status;
      if (Array.isArray(body.creativeIds)) updated.creativeIds = body.creativeIds.filter((c: unknown) => typeof c === 'string');
      workerAdCampaigns.set(id, updated);
      await saveAdsRow(env, 'campaign', id, updated);
      return jsonResponse({ success: true, campaign: updated }, 200, NO_CACHE_HEADERS);
    }

    if (method === 'POST' && pathname.startsWith('/api/ads/campaigns/') && pathname.endsWith('/toggle')) {
      const id = decodeURIComponent(pathname.slice('/api/ads/campaigns/'.length, -'/toggle'.length));
      const existing = workerAdCampaigns.get(id);
      if (!existing) return jsonResponse({ success: false, error: 'Campagna non trovata' }, 404, NO_CACHE_HEADERS);
      const body = await parseJsonBody(request);
      if (!body || !['active', 'paused'].includes(String(body.status))) {
        return jsonResponse({ success: false, error: 'Parametro "status" obbligatorio (active o paused)' }, 400, NO_CACHE_HEADERS);
      }
      const updated = { ...existing, status: body.status, updatedAt: Date.now() };
      workerAdCampaigns.set(id, updated);
      await saveAdsRow(env, 'campaign', id, updated);
      return jsonResponse({ success: true, campaign: updated }, 200, NO_CACHE_HEADERS);
    }

    if (method === 'GET' && pathname.startsWith('/api/ads/campaigns/')) {
      const id = decodeURIComponent(pathname.slice('/api/ads/campaigns/'.length));
      const existing = workerAdCampaigns.get(id);
      if (!existing) return jsonResponse({ success: false, error: 'Campagna non trovata' }, 404, NO_CACHE_HEADERS);
      return jsonResponse({ success: true, campaign: existing }, 200, NO_CACHE_HEADERS);
    }

    if (method === 'GET' && pathname === '/api/ads/creatives') {
      const campaignId = url.searchParams.get('campaignId');
      const creatives = [...workerAdCreatives.values()].filter((c) => !campaignId || c.campaignId === campaignId);
      return jsonResponse({ success: true, creatives, count: creatives.length }, 200, NO_CACHE_HEADERS);
    }

    if (method === 'POST' && pathname === '/api/ads/creatives') {
      const body = await parseJsonBody(request);
      if (!body || !body.campaignId) {
        return jsonResponse({ success: false, error: 'campaignId obbligatorio' }, 400, NO_CACHE_HEADERS);
      }
      const now = Date.now();
      const id = String(body.id || `crv_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`);
      const creative = { ...body, id, status: body.status || 'pending', createdAt: now, updatedAt: now };
      workerAdCreatives.set(id, creative);
      await saveAdsRow(env, 'creative', id, creative);
      return jsonResponse({ success: true, creative }, 201, NO_CACHE_HEADERS);
    }

    if (method === 'POST' && pathname.startsWith('/api/ads/creatives/') && pathname.endsWith('/review')) {
      const id = decodeURIComponent(pathname.slice('/api/ads/creatives/'.length, -'/review'.length));
      const existing = workerAdCreatives.get(id);
      if (!existing) return jsonResponse({ success: false, error: 'Creatività non trovata' }, 404, NO_CACHE_HEADERS);
      const body = await parseJsonBody(request);
      if (!body || !['approved', 'rejected', 'pending'].includes(String(body.status))) {
        return jsonResponse({ success: false, error: 'status non valido' }, 400, NO_CACHE_HEADERS);
      }
      const updated = {
        ...existing,
        status: body.status,
        rejectionReason: body.rejectionReason || undefined,
        updatedAt: Date.now(),
      };
      workerAdCreatives.set(id, updated);
      await saveAdsRow(env, 'creative', id, updated);
      return jsonResponse({ success: true, creative: updated }, 200, NO_CACHE_HEADERS);
    }

    if (method === 'GET' && pathname.startsWith('/api/ads/creatives/')) {
      const id = decodeURIComponent(pathname.slice('/api/ads/creatives/'.length));
      const existing = workerAdCreatives.get(id);
      if (!existing) return jsonResponse({ success: false, error: 'Creatività non trovata' }, 404, NO_CACHE_HEADERS);
      return jsonResponse({ success: true, creative: existing }, 200, NO_CACHE_HEADERS);
    }

    if (method === 'GET' && pathname === '/api/ads/stats') {
      return jsonResponse(
        {
          success: true,
          campaigns: workerAdCampaigns.size,
          creatives: workerAdCreatives.size,
          impressions: workerAdImpressions.size,
          counters: readAdCounters('global'),
        },
        200,
        NO_CACHE_HEADERS
      );
    }

    if (method === 'GET' && pathname.startsWith('/api/ads/stats/')) {
      const campaignId = decodeURIComponent(pathname.slice('/api/ads/stats/'.length));
      const campaign = workerAdCampaigns.get(campaignId);
      if (!campaign) return jsonResponse({ success: false, error: 'Campagna non trovata' }, 404, NO_CACHE_HEADERS);
      const impressions = [...workerAdImpressions.values()].filter((i) => i.campaignId === campaignId);
      return jsonResponse(
        { success: true, campaignId, stats: campaign.stats, impressionsCount: impressions.length },
        200,
        NO_CACHE_HEADERS
      );
    }

    if (method === 'GET' && pathname === '/api/ads/reconciliation') {
      const totalSpend = [...workerAdCampaigns.values()].reduce((acc, c) => acc + Number(c?.stats?.spend || 0), 0);
      const totalRewards = [...workerAdCampaigns.values()].reduce((acc, c) => acc + Number(c?.stats?.rewards || 0), 0);
      return jsonResponse(
        {
          success: true,
          campaigns: workerAdCampaigns.size,
          totalSpend,
          totalRewards,
          counters: readAdCounters('global'),
        },
        200,
        NO_CACHE_HEADERS
      );
    }

    if (method === 'GET' && pathname.startsWith('/api/ads/history/')) {
      const userId = decodeURIComponent(pathname.slice('/api/ads/history/'.length));
      const history = [...workerAdImpressions.values()].filter((i) => i.userId === userId);
      return jsonResponse({ success: true, userId, history, count: history.length }, 200, NO_CACHE_HEADERS);
    }

    if (method === 'POST' && pathname === '/api/ads/session/token') {
      const secret = String(env.AD_SESSION_SECRET || '').trim();
      if (secret.length < 16) {
        return jsonResponse(
          { success: false, error: 'AD_SESSION_SECRET non configurato (minimo 16 caratteri)' },
          503,
          NO_CACHE_HEADERS
        );
      }
      const body = await parseJsonBody(request);
      if (!body || !body.campaignId) {
        return jsonResponse({ success: false, error: 'campaignId obbligatorio' }, 400, NO_CACHE_HEADERS);
      }
      const userId = String(body.userId || resolveUserIdFromHeaders(request.headers) || '').trim();
      if (!userId) return jsonResponse({ success: false, error: 'userId obbligatorio' }, 400, NO_CACHE_HEADERS);
      const ttlMs = Math.min(Math.max(Number(body.ttlMs || 300_000), 10_000), 3_600_000);
      const now = Date.now();
      const nonce = crypto.randomUUID();
      const payload = { userId, campaignId: String(body.campaignId), nonce, issuedAt: now, expiresAt: now + ttlMs };
      const token = await signAdSessionToken(payload, secret);
      return jsonResponse({ success: true, token, ...payload }, 200, NO_CACHE_HEADERS);
    }

    if (method === 'POST' && pathname === '/api/ads/session/verify') {
      const secret = String(env.AD_SESSION_SECRET || '').trim();
      if (secret.length < 16) {
        return jsonResponse(
          { success: false, error: 'AD_SESSION_SECRET non configurato (minimo 16 caratteri)' },
          503,
          NO_CACHE_HEADERS
        );
      }
      const body = await parseJsonBody(request);
      const token = String(body?.token || request.headers.get('X-Ad-Session') || '');
      const result = await verifyAdSessionToken(token, secret);
      if (!result.valid) {
        return jsonResponse({ success: false, valid: false, error: result.error }, 401, NO_CACHE_HEADERS);
      }
      return jsonResponse({ success: true, valid: true, session: result.payload }, 200, NO_CACHE_HEADERS);
    }

    if (method === 'GET' && pathname === '/api/feed/ads') {
      const now = Date.now();
      const ads = [...workerAdCampaigns.values()].filter(
        (c) =>
          c.status === 'active' &&
          (!c.startDate || c.startDate <= now) &&
          (!c.endDate || c.endDate >= now) &&
          Number(c.budgetRemaining || 0) > 0
      );
      return jsonResponse({ success: true, ads, count: ads.length }, 200, NO_CACHE_HEADERS);
    }

    if (method === 'POST' && pathname === '/api/impressions/certify') {
      const secret = String(env.AD_SESSION_SECRET || '').trim();
      if (secret.length < 16) {
        return jsonResponse(
          { success: false, error: 'AD_SESSION_SECRET non configurato (minimo 16 caratteri)' },
          503,
          NO_CACHE_HEADERS
        );
      }
      const body = await parseJsonBody(request);
      if (!body || !body.sessionToken || !body.campaignId) {
        return jsonResponse({ success: false, error: 'sessionToken e campaignId obbligatori' }, 400, NO_CACHE_HEADERS);
      }
      const verified = await verifyAdSessionToken(String(body.sessionToken), secret);
      if (!verified.valid || verified.payload?.campaignId !== String(body.campaignId)) {
        return jsonResponse({ success: false, error: verified.error || 'Sessione non valida' }, 401, NO_CACHE_HEADERS);
      }
      const id = String(body.idempotencyKey || `imp_${verified.payload.nonce}`);
      if (workerAdImpressions.has(id)) {
        return jsonResponse(
          { success: true, duplicate: true, impression: workerAdImpressions.get(id) },
          200,
          NO_CACHE_HEADERS
        );
      }
      const campaign = workerAdCampaigns.get(String(body.campaignId));
      const impression = {
        id,
        campaignId: String(body.campaignId),
        creativeId: String(body.creativeId || ''),
        userId: verified.payload.userId,
        nonce: verified.payload.nonce,
        status: 'certified',
        createdAt: Date.now(),
      };
      workerAdImpressions.set(id, impression);
      await saveAdsRow(env, 'impression', id, impression);
      if (campaign) {
        const cpi = Number(campaign.costPerImpression || 0);
        const updatedCampaign = {
          ...campaign,
          budgetRemaining: Math.max(0, Number(campaign.budgetRemaining || 0) - cpi),
          stats: {
            ...(campaign.stats || { impressions: 0, certifiedImpressions: 0, spend: 0, rewards: 0 }),
            impressions: Number(campaign.stats?.impressions || 0) + 1,
            certifiedImpressions: Number(campaign.stats?.certifiedImpressions || 0) + 1,
            spend: Number(campaign.stats?.spend || 0) + cpi,
          },
          updatedAt: Date.now(),
        };
        workerAdCampaigns.set(campaign.id, updatedCampaign);
        await saveAdsRow(env, 'campaign', campaign.id, updatedCampaign);
      }
      const counters = await incrementAdCounters(env, 'global', { impressions: 1, certified: 1 });
      return jsonResponse({ success: true, duplicate: false, impression, counters }, 200, NO_CACHE_HEADERS);
    }

    if (method === 'DELETE' && pathname.startsWith('/api/ads/campaigns/')) {
      const id = decodeURIComponent(pathname.slice('/api/ads/campaigns/'.length));
      workerAdCampaigns.delete(id);
      await deleteAdsRow(env, 'campaign', id);
      return jsonResponse({ success: true, id }, 200, NO_CACHE_HEADERS);
    }
  }

  if (isApiPath(pathname)) {
    return jsonResponse({ error: 'Not found' }, 404, NO_CACHE_HEADERS);
  }

  return jsonResponse({ error: 'Not Found' }, 404);
}

export default {
  async fetch(
    request: Request,
    env: WorkerEnv,
    ctx: WorkerExecutionContext
  ): Promise<Response> {
    return handleWorkerRequest(request, env, ctx);
  },
};
