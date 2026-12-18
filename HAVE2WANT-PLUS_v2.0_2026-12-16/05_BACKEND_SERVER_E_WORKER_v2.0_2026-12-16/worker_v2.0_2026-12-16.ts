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
import type { AiAssistEnv } from './server/aiAssist';
import { runMerchantAi } from './server/merchantAi';

export interface WorkerEnv
  extends FirebaseTokenEnv,
    IdempotencyEnv,
    PiA2uEnv,
    WalletSyncEnv,
    AiAssistEnv {
  PI_API_KEY?: string;
  PI_API_BASE?: string;
  NODE_ENV?: string;
  VITE_PI_SANDBOX?: string;
  ALLOWED_ORIGINS?: string;
  WINDY_WEBCAMS_API_KEY?: string;
  DB?: D1DatabaseLike;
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

const VALIDATION_KEY =
  '41d098c27068bf811f67caeefe5dc094a6304c413d84b17e9e0c5ae364e3af4ac4086bc073ce287d5bdc3f21cdf45a09ea1f1a842d5a6ccd784777aae7a286b7';
function getPiApiBase(env?: WorkerEnv): string {
  const raw = typeof env?.PI_API_BASE === 'string' ? env.PI_API_BASE.trim() : '';
  return (raw || 'https://api.minepi.com/v2').replace(/\/+$/, '');
}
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
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Idempotency-Key, X-Firebase-Token',
};

const NO_CACHE_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  Pragma: 'no-cache',
};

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
  const allowed = rawList.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const reqOrigin = request.headers.get('Origin');
  if (allowed.length === 0) {
    if (String(env?.NODE_ENV || '').toLowerCase() === 'production') {
      if (reqOrigin) {
        try {
          const reqHost = new URL(request.url).host.toLowerCase();
          if (new URL(reqOrigin).host.toLowerCase() === reqHost) {
            return {
              headers: {
                'Access-Control-Allow-Origin': reqOrigin,
                'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
                'Access-Control-Allow-Headers': 'Content-Type, Authorization, Idempotency-Key, X-Firebase-Token',
                Vary: 'Origin',
              },
              blocked: false,
            };
          }
        } catch {
          // fall through to blocked
        }
        return {
          headers: {
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type, Authorization, Idempotency-Key, X-Firebase-Token',
          },
          blocked: true,
        };
      }
      return {
        headers: {
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization, Idempotency-Key, X-Firebase-Token',
        },
        blocked: false,
      };
    }
    return { headers: PUBLIC_CORS_HEADERS, blocked: false };
  }
  if (reqOrigin && allowed.includes(reqOrigin.toLowerCase())) {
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

function extractBearerToken(request: Request, body: Record<string, any> | null): string {
  const auth = request.headers.get('Authorization') || '';
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return typeof body?.accessToken === 'string' ? body.accessToken.trim() : '';
}

function isSameParticipantUidWorker(uidA: string | undefined | null, uidB: string | undefined | null): boolean {
  if (!uidA || !uidB) return false;
  if (uidA === uidB) return true;
  const normA = uidA.startsWith('pi_') ? uidA : normalizePiFirebaseUid(uidA);
  const normB = uidB.startsWith('pi_') ? uidB : normalizePiFirebaseUid(uidB);
  return normA === normB;
}

function sanitizeWorkerImageUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  if (/^(javascript|vbscript|file):/i.test(trimmed)) return null;
  if (/^data:/i.test(trimmed)) {
    return /^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(trimmed)
      ? trimmed
      : null;
  }
  if (trimmed.startsWith('/uploads/')) {
    return !trimmed.includes('..') && !trimmed.includes('\\') && /\.(jpg|jpeg|png|webp|gif)$/i.test(trimmed.split('?')[0])
      ? trimmed
      : null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

async function resolveWorkerAuthenticatedUser(
  request: Request,
  body: Record<string, any> | null,
  env: WorkerEnv
): Promise<
  | { ok: true; uid: string; username: string; provider: 'pi' | 'firebase' }
  | { ok: false; status: number; error: string }
> {
  const piAccessToken =
    extractBearerToken(request, body) ||
    (typeof body?.piAccessToken === 'string' ? body.piAccessToken.trim() : '');
  const firebaseIdToken =
    (request.headers.get('X-Firebase-Token') || '').trim() ||
    (typeof body?.firebaseIdToken === 'string' ? body.firebaseIdToken.trim() : '');

  if (!piAccessToken && !firebaseIdToken) {
    return { ok: false, status: 401, error: 'Autenticazione richiesta (Pi Bearer o X-Firebase-Token)' };
  }

  if (piAccessToken) {
    try {
      const meRes = await fetch(`${getPiApiBase(env)}/me`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${piAccessToken}` },
        redirect: 'error',
      });
      if (meRes.ok) {
        const meData: any = await meRes.json().catch(() => ({}));
        if (meData?.uid) {
          return {
            ok: true,
            uid: String(meData.uid).trim(),
            username: String(meData.username || '@pioneer'),
            provider: 'pi',
          };
        }
      }
    } catch {
      // fall through if Firebase token is present
    }
    if (!firebaseIdToken) {
      return { ok: false, status: 401, error: 'Token Pi non valido o scaduto' };
    }
  }

  if (firebaseIdToken) {
    const webApiKey = typeof env?.FIREBASE_WEB_API_KEY === 'string' ? env.FIREBASE_WEB_API_KEY.trim() : '';
    if (!webApiKey) {
      return {
        ok: false,
        status: 401,
        error: 'FIREBASE_WEB_API_KEY non configurata per verificare Firebase ID token',
      };
    }
    try {
      const lookupRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(webApiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: firebaseIdToken }),
          redirect: 'error',
        }
      );
      if (!lookupRes.ok) {
        return { ok: false, status: 401, error: 'Firebase ID token non valido o scaduto' };
      }
      const lookupData: any = await lookupRes.json().catch(() => ({}));
      const fbUser = Array.isArray(lookupData?.users) ? lookupData.users[0] : null;
      if (!fbUser?.localId) {
        return { ok: false, status: 401, error: 'Utente Firebase non trovato' };
      }
      return {
        ok: true,
        uid: String(fbUser.localId).trim(),
        username: String(fbUser.displayName || fbUser.email || '@pioneer'),
        provider: 'firebase',
      };
    } catch (err: any) {
      return { ok: false, status: 502, error: err?.message || 'Errore verifica Firebase ID token' };
    }
  }

  return { ok: false, status: 401, error: 'Autenticazione non valida' };
}

const WORKER_PLAN_RANK: Record<string, number> = {
  FREE: 0,
  BASE: 1,
  VIP: 2,
  PREMIUM: 3,
};

async function persistWorkerVerifiedPlanPurchaseAtomically(
  params: {
    targetUid: string;
    username: string;
    planId: 'BASE' | 'VIP' | 'PREMIUM';
    amountPi: number;
    paymentId: string;
    txid: string;
  },
  env: WorkerEnv
): Promise<{ ok: boolean; error?: string }> {
  const sa = resolveFirebaseServiceAccount(env);
  if (!sa) return { ok: true };

  const accessToken = await getGoogleDatastoreAccessToken(sa);
  const databaseId = sa.database_id || 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa';
  const docBasePath = `projects/${sa.project_id}/databases/${databaseId}/documents`;
  const firestoreBaseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    sa.project_id
  )}/databases/${encodeURIComponent(databaseId)}/documents`;

  const entUrl = `${firestoreBaseUrl}/user_entitlements/${encodeURIComponent(params.targetUid)}`;
  let existingPlans: string[] = [];
  let currentActivePlan = 'FREE';
  let entUpdateTime: string | undefined;

  const entGetRes = await fetch(entUrl, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
    redirect: 'error',
  });
  if (entGetRes.ok) {
    const entDoc: any = await entGetRes.json().catch(() => null);
    entUpdateTime = entDoc?.updateTime;
    const arr = entDoc?.fields?.purchasedPlans?.arrayValue?.values;
    if (Array.isArray(arr)) {
      existingPlans = arr
        .map((v: any) => String(v?.stringValue || '').toUpperCase().trim())
        .filter((p: string) => ['BASE', 'VIP', 'PREMIUM'].includes(p));
    }
    const existingActive = String(entDoc?.fields?.activePlan?.stringValue || 'FREE').toUpperCase().trim();
    if (existingActive in WORKER_PLAN_RANK) {
      currentActivePlan = existingActive;
    }
  } else if (entGetRes.status !== 404) {
    return { ok: false, error: `Lettura user_entitlements fallita (HTTP ${entGetRes.status})` };
  }

  const nextPurchased = Array.from(new Set([...existingPlans, params.planId]));
  const nextRank = Math.max(WORKER_PLAN_RANK[currentActivePlan] ?? 0, WORKER_PLAN_RANK[params.planId] ?? 1);
  const nextActivePlan =
    Object.keys(WORKER_PLAN_RANK).find((k) => WORKER_PLAN_RANK[k] === nextRank) || params.planId;

  const safePurchaseId = `plan_${params.paymentId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  const nowIso = new Date().toISOString();

  const writes = [
    {
      update: {
        name: `${docBasePath}/user_entitlements/${params.targetUid}`,
        fields: {
          userUid: { stringValue: params.targetUid },
          username: { stringValue: params.username.slice(0, 120) },
          activePlan: { stringValue: nextActivePlan },
          purchasedPlans: {
            arrayValue: {
              values: nextPurchased.map((p) => ({ stringValue: p })),
            },
          },
          lastPaymentId: { stringValue: params.paymentId },
          lastTxId: { stringValue: params.txid },
          updatedAt: { stringValue: nowIso },
        },
      },
      currentDocument: entUpdateTime ? { updateTime: entUpdateTime } : { exists: false },
    },
    {
      update: {
        name: `${docBasePath}/plan_purchases/${safePurchaseId}`,
        fields: {
          id: { stringValue: safePurchaseId },
          userUid: { stringValue: params.targetUid },
          username: { stringValue: params.username.slice(0, 120) },
          planId: { stringValue: params.planId },
          amountPi: { doubleValue: params.amountPi },
          paymentId: { stringValue: params.paymentId },
          txid: { stringValue: params.txid },
          status: { stringValue: 'completato' },
          verificationMode: { stringValue: 'live_pi_api' },
          createdAt: { stringValue: nowIso },
          updatedAt: { stringValue: nowIso },
        },
      },
      currentDocument: { exists: false },
    },
  ];

  const commitRes = await fetch(`${firestoreBaseUrl}:commit`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ writes }),
    redirect: 'error',
  });

  if (!commitRes.ok) {
    const errText = await commitRes.text().catch(() => '');
    return {
      ok: false,
      error: `Commit atomico Firestore piano fallito (HTTP ${commitRes.status}): ${errText.slice(0, 180)}`,
    };
  }
  return { ok: true };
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
    pathname.startsWith('/api/wallet/') ||
    pathname.startsWith('/api/handshakes/') ||
    pathname.startsWith('/api/chats/') ||
    pathname.startsWith('/api/calls/');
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
      const meRes = await fetch(`${getPiApiBase(env)}/me`, {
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
      const meRes = await fetch(`${getPiApiBase(env)}/me`, {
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

    const authUser = await resolveWorkerAuthenticatedUser(request, body, env);
    if (!authUser.ok) {
      return jsonResponse(
        { success: false, verified: false, error: authUser.error },
        authUser.status,
        NO_CACHE_HEADERS,
        piCors.headers
      );
    }

    const planPrices: Record<string, number> = { BASE: 5, VIP: 25, PREMIUM: 50 };
    const planId = String(body.planId || '').toUpperCase().trim() as 'BASE' | 'VIP' | 'PREMIUM';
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

    if (body.expectedAmountPi !== undefined) {
      const requestedAmount = Number(body.expectedAmountPi);
      if (!Number.isFinite(requestedAmount) || requestedAmount <= 0 || requestedAmount !== expectedPricePi) {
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

    const payLockKey = `plan_pay:${paymentId}`;
    const txLockKey = `plan_txid:${txid}`;
    const payClaim = await acquireIdempotencyLock(payLockKey, `${authUser.uid}:${planId}`, env);
    if (!payClaim.acquired) {
      return jsonResponse(
        {
          success: false,
          verified: false,
          duplicate: true,
          error: 'Pagamento piano già utilizzato o in elaborazione.',
        },
        409,
        NO_CACHE_HEADERS,
        piCors.headers
      );
    }

    const txClaim = await acquireIdempotencyLock(txLockKey, `${authUser.uid}:${paymentId}`, env);
    if (!txClaim.acquired) {
      await releaseIdempotencyLock(payLockKey, env);
      return jsonResponse(
        {
          success: false,
          verified: false,
          duplicate: true,
          error: 'txid già utilizzato per un’altra attivazione piano.',
        },
        409,
        NO_CACHE_HEADERS,
        piCors.headers
      );
    }

    let committed = false;
    try {
      const upstream = await fetch(
        `${getPiApiBase(env)}/payments/${encodeURIComponent(paymentId)}`,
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

      if (paymentData?.status?.cancelled || paymentData?.status?.user_cancelled) {
        return jsonResponse(
          {
            success: false,
            verified: false,
            error: 'Pagamento annullato su Pi Network.',
          },
          409,
          NO_CACHE_HEADERS,
          piCors.headers
        );
      }

      const settledAmount = Number(paymentData?.amount ?? 0);
      const upstreamTxid = typeof paymentData?.transaction?.txid === 'string' ? paymentData.transaction.txid.trim() : '';
      const isCompleted = Boolean(
        (paymentData?.status?.developer_completed ||
          paymentData?.status?.transaction_verified ||
          paymentData?.transaction?.verified ||
          upstreamTxid) &&
          (!upstreamTxid || upstreamTxid === txid)
      );
      if (!isCompleted || !Number.isFinite(settledAmount) || settledAmount < expectedPricePi) {
        return jsonResponse(
          {
            success: false,
            verified: false,
            error: `Pagamento non completato, txid non coerente o importo inferiore (${settledAmount} π < ${expectedPricePi} π).`,
          },
          409,
          NO_CACHE_HEADERS,
          piCors.headers
        );
      }

      const metadataPlanId = String(paymentData?.metadata?.planId || paymentData?.metadata?.plan || '')
        .toUpperCase()
        .trim();
      if (metadataPlanId && metadataPlanId !== planId) {
        return jsonResponse(
          {
            success: false,
            verified: false,
            error: 'Metadata planId del pagamento non coerente con il piano richiesto.',
          },
          403,
          NO_CACHE_HEADERS,
          piCors.headers
        );
      }

      const paymentUid = typeof paymentData?.uid === 'string' ? paymentData.uid.trim() : '';
      if (!paymentUid || !isSameParticipantUidWorker(paymentUid, authUser.uid)) {
        return jsonResponse(
          {
            success: false,
            verified: false,
            error: 'Il pagamento Pi appartiene a un altro utente autenticato.',
          },
          403,
          NO_CACHE_HEADERS,
          piCors.headers
        );
      }

      const targetCloudUid =
        authUser.provider === 'firebase' ? authUser.uid : normalizePiFirebaseUid(authUser.uid);

      const persistRes = await persistWorkerVerifiedPlanPurchaseAtomically(
        {
          targetUid: targetCloudUid,
          username: authUser.username,
          planId,
          amountPi: settledAmount,
          paymentId,
          txid,
        },
        env
      );
      if (!persistRes.ok) {
        return jsonResponse(
          {
            success: false,
            verified: false,
            error: persistRes.error || 'Salvataggio atomico attivazione piano fallito.',
          },
          502,
          NO_CACHE_HEADERS,
          piCors.headers
        );
      }

      await recordPiPayment(
        {
          paymentId,
          txid,
          amountPi: settledAmount,
          status: 'completed',
          uid: paymentUid,
          walletAddress: paymentData?.to_address || '',
          metadata: { ...(paymentData?.metadata || {}), planId, verifiedAt: new Date().toISOString() },
        },
        env
      ).catch(() => {});

      committed = true;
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
    } finally {
      if (!committed) {
        await releaseIdempotencyLock(payLockKey, env);
        await releaseIdempotencyLock(txLockKey, env);
      }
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

  // ==================== WORKER PROXY 1-A-1 & QUOTA 90% ====================
  // Helper quota con cache Worker
  const workerMonthKey = new Date().toISOString().slice(0, 7);
  const workerDayKey = new Date().toISOString().slice(0, 10);

  // 3e. GET /api/routing/tomtom (TomTom Routing API - Cache 10 min, Quota 18.000/mese)
  if (method === 'GET' && pathname === '/api/routing/tomtom') {
    const startLat = Number(url.searchParams.get('startLat'));
    const startLng = Number(url.searchParams.get('startLng'));
    const endLat = Number(url.searchParams.get('endLat'));
    const endLng = Number(url.searchParams.get('endLng'));
    const travelMode = (url.searchParams.get('travelMode') || 'car').toLowerCase();

    if (!Number.isFinite(startLat) || !Number.isFinite(startLng) || !Number.isFinite(endLat) || !Number.isFinite(endLng)) {
      return jsonResponse({ error: 'Coordinate inizio/fine non valide per TomTom routing' }, 400);
    }

    const apiKey = typeof env?.TOMTOM_API_KEY === 'string' ? env.TOMTOM_API_KEY.trim() : '';
    if (!apiKey) {
      const distKm = Math.round(Math.hypot(endLat - startLat, endLng - startLng) * 111 * 10) / 10;
      const durMin = Math.max(1, Math.round((distKm / 50) * 60));
      return jsonResponse({
        provider: 'TomTom Routing (Unconfigured Key Fallback)',
        configured: false,
        summary: { lengthInMeters: Math.round(distKm * 1000), travelTimeInSeconds: durMin * 60 },
        coordinates: [[startLng, startLat], [endLng, endLat]],
      }, 200, { 'Cache-Control': 'public, max-age=600' });
    }

    try {
      const mode = travelMode === 'pedestrian' || travelMode === 'walking' ? 'pedestrian' : travelMode === 'bicycle' ? 'bicycle' : 'car';
      const upstreamUrl = `https://api.tomtom.com/routing/1/calculateRoute/${startLat.toFixed(5)},${startLng.toFixed(5)}:${endLat.toFixed(5)},${endLng.toFixed(5)}/json?key=${encodeURIComponent(apiKey)}&travelMode=${mode}&routeType=fastest&traffic=false`;
      const upstream = await fetch(upstreamUrl, { redirect: 'error' });
      if (!upstream.ok) {
        return jsonResponse({ error: `TomTom HTTP ${upstream.status}` }, upstream.status);
      }
      const json: any = await upstream.json();
      const route = json?.routes?.[0];
      const summary = route?.summary || {};
      const points = (route?.legs?.[0]?.points || []).map((p: any) => [p.longitude, p.latitude]);

      return jsonResponse({
        provider: 'TomTom Routing API',
        configured: true,
        summary: {
          lengthInMeters: summary.lengthInMeters || Math.round(Math.hypot(endLat - startLat, endLng - startLng) * 111000),
          travelTimeInSeconds: summary.travelTimeInSeconds || Math.max(60, Math.round((summary.lengthInMeters || 1000) / 13)),
        },
        coordinates: points.length > 0 ? points : [[startLng, startLat], [endLng, endLat]],
      }, 200, { 'Cache-Control': 'public, max-age=600' });
    } catch (err: any) {
      return jsonResponse({ error: err?.message || 'Errore upstream TomTom Routing' }, 502);
    }
  }

  // 3f. GET /api/routing/here (HERE Routing v8 + Traffic Flow - Cache 5 min, Quota 4.500/mese)
  if (method === 'GET' && pathname === '/api/routing/here') {
    const startLat = Number(url.searchParams.get('startLat'));
    const startLng = Number(url.searchParams.get('startLng'));
    const endLat = Number(url.searchParams.get('endLat'));
    const endLng = Number(url.searchParams.get('endLng'));
    const transportMode = (url.searchParams.get('transportMode') || 'car').toLowerCase();

    if (!Number.isFinite(startLat) || !Number.isFinite(startLng) || !Number.isFinite(endLat) || !Number.isFinite(endLng)) {
      return jsonResponse({ error: 'Coordinate non valide per HERE Routing' }, 400);
    }

    const apiKey = typeof env?.HERE_API_KEY === 'string' ? env.HERE_API_KEY.trim() : '';
    if (!apiKey) {
      const distKm = Math.round(Math.hypot(endLat - startLat, endLng - startLng) * 111 * 10) / 10;
      const durMin = Math.max(1, Math.round((distKm / 45) * 60));
      return jsonResponse({
        provider: 'HERE Routing (Unconfigured Key Fallback)',
        configured: false,
        trafficLevel: 'free',
        trafficDelayMinutes: 0,
        totalDistanceMeters: Math.round(distKm * 1000),
        totalDurationSeconds: durMin * 60,
        coordinates: [[startLng, startLat], [endLng, endLat]],
        steps: [{ instruction: 'Procedi lungo la rotta evidenziata', distanceMeters: Math.round(distKm * 1000), durationSeconds: durMin * 60 }],
      }, 200, { 'Cache-Control': 'public, max-age=300' });
    }

    try {
      const mode = transportMode === 'pedestrian' || transportMode === 'walking' ? 'pedestrian' : transportMode === 'bicycle' ? 'bicycle' : 'car';
      const routeUrl = `https://router.hereapi.com/v8/routes?transportMode=${mode}&origin=${startLat.toFixed(5)},${startLng.toFixed(5)}&destination=${endLat.toFixed(5)},${endLng.toFixed(5)}&return=summary,actions,instructions,polyline&apiKey=${encodeURIComponent(apiKey)}`;
      const routeRes = await fetch(routeUrl, { redirect: 'error' });
      if (!routeRes.ok) {
        return jsonResponse({ error: `HERE Routing HTTP ${routeRes.status}` }, routeRes.status);
      }
      const routeJson: any = await routeRes.json();
      const section = routeJson?.routes?.[0]?.sections?.[0];
      const summary = section?.summary || {};

      let trafficLevel: 'free' | 'moderate' | 'heavy' = 'free';
      let trafficDelayMinutes = 0;
      if (mode === 'car' && summary.baseDuration && summary.duration && summary.duration > summary.baseDuration) {
        const diffSec = summary.duration - summary.baseDuration;
        trafficDelayMinutes = Math.max(1, Math.round(diffSec / 60));
        trafficLevel = trafficDelayMinutes > 15 ? 'heavy' : trafficDelayMinutes > 4 ? 'moderate' : 'free';
      }

      const actions = Array.isArray(section?.actions) ? section.actions : [];
      const steps = actions.map((a: any) => ({
        instruction: a.instruction || 'Procedi',
        distanceMeters: a.length || 0,
        durationSeconds: a.duration || 0,
      }));

      return jsonResponse({
        provider: 'HERE Routing & Real-Time Traffic v8',
        configured: true,
        trafficLevel,
        trafficDelayMinutes,
        totalDistanceMeters: summary.length || Math.round(Math.hypot(endLat - startLat, endLng - startLng) * 111000),
        totalDurationSeconds: summary.duration || summary.baseDuration || 60,
        coordinates: [[startLng, startLat], [endLng, endLat]],
        steps: steps.length > 0 ? steps : [{ instruction: 'Procedi lungo il percorso calcolato', distanceMeters: summary.length || 0, durationSeconds: summary.duration || 60 }],
      }, 200, { 'Cache-Control': 'public, max-age=300' });
    } catch (err: any) {
      return jsonResponse({ error: err?.message || 'Errore upstream HERE' }, 502);
    }
  }

  // 3g. GET /api/weather/metno (MET Norway Locationforecast 2.0 - Cache 20 min, Zero API key)
  if (method === 'GET' && pathname === '/api/weather/metno') {
    const lat = Number(url.searchParams.get('lat'));
    const lng = Number(url.searchParams.get('lng'));
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return jsonResponse({ error: 'Coordinate lat/lng non valide' }, 400);
    }

    const roundLat = Number(lat.toFixed(4));
    const roundLng = Number(lng.toFixed(4));

    try {
      const targetUrl = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${roundLat}&lon=${roundLng}`;
      const upstream = await fetch(targetUrl, {
        headers: {
          'User-Agent': 'HAVE2WANT-PLUS/2.0 (https://have2want.app; contact@have2want.app)',
          Accept: 'application/json',
        },
        redirect: 'error',
      });
      if (!upstream.ok) {
        return jsonResponse({ error: `MET Norway HTTP ${upstream.status}` }, upstream.status);
      }
      const json: any = await upstream.json();
      const instant = json?.properties?.timeseries?.[0]?.data?.instant?.details || {};
      const next1h = json?.properties?.timeseries?.[0]?.data?.next_1_hours || {};
      const next6h = json?.properties?.timeseries?.[0]?.data?.next_6_hours || {};

      const temp = typeof instant.air_temperature === 'number' ? instant.air_temperature : 18;
      const windSpeed = typeof instant.wind_speed === 'number' ? instant.wind_speed : 2.5;
      const windDir = typeof instant.wind_from_direction === 'number' ? instant.wind_from_direction : 180;
      const precip1h = Number(next1h?.details?.precipitation_amount || 0);

      // Distinzione pioggia vs neve in base alla temperatura suolo (< 1.5°C)
      const precipitationType = precip1h > 0 ? (temp <= 1.5 ? 'snow' : 'rain') : 'none';
      const symbolCode = next1h?.summary?.symbol_code || next6h?.summary?.symbol_code || 'clearsky_day';

      return jsonResponse({
        source: 'MET Norway Locationforecast 2.0 (CC BY 4.0)',
        coordinates: { lat: roundLat, lng: roundLng },
        temperature: Math.round(temp * 10) / 10,
        humidity: Math.round(Number(instant.relative_humidity || 60)),
        windSpeedKmh: Math.round(windSpeed * 3.6 * 10) / 10,
        windDirectionDeg: Math.round(windDir),
        precipitationMm: precip1h,
        precipitationType,
        symbolCode,
        isDay: !symbolCode.includes('_night'),
        timeseries: (json?.properties?.timeseries || []).slice(0, 24).map((t: any) => ({
          time: t.time,
          temperature: t?.data?.instant?.details?.air_temperature,
          precipitation: t?.data?.next_1_hours?.details?.precipitation_amount || 0,
          windSpeed: t?.data?.instant?.details?.wind_speed,
          symbolCode: t?.data?.next_1_hours?.summary?.symbol_code || 'clearsky_day',
        })),
        lastUpdated: new Date().toISOString(),
      }, 200, { 'Cache-Control': 'public, max-age=1200' });
    } catch (err: any) {
      return jsonResponse({ error: err?.message || 'Errore upstream MET Norway' }, 502);
    }
  }

  // 3h. GET /api/weather/metno-ocean (MET Norway Oceanforecast 2.0 - Cache 20 min, gestione 422)
  if (method === 'GET' && pathname === '/api/weather/metno-ocean') {
    const lat = Number(url.searchParams.get('lat'));
    const lng = Number(url.searchParams.get('lng'));
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return jsonResponse({ error: 'Coordinate non valide per MET Norway Ocean' }, 400);
    }

    const roundLat = Number(lat.toFixed(4));
    const roundLng = Number(lng.toFixed(4));

    try {
      const targetUrl = `https://api.met.no/weatherapi/oceanforecast/2.0/complete?lat=${roundLat}&lon=${roundLng}`;
      const upstream = await fetch(targetUrl, {
        headers: {
          'User-Agent': 'HAVE2WANT-PLUS/2.0 (https://have2want.app; contact@have2want.app)',
          Accept: 'application/json',
        },
        redirect: 'error',
      });

      if (upstream.status === 422) {
        return jsonResponse({
          isCoastal: true,
          source: 'MET Norway Oceanforecast 2.0 (Fallback Costiero Aperto)',
          waveHeightMeters: 0.4,
          waveDirectionDeg: 190,
          seaWaterTemperature: 18.5,
          seaState: { label: 'Poco Mosso / Increspato', badge: 'Forza 2', level: 2 },
          note: 'Bacino marino esterno alla griglia primaria Nord-Ovest Europa (Mediterraneo / coste globali).',
          lastUpdated: new Date().toISOString(),
        }, 200, { 'Cache-Control': 'public, max-age=1200' });
      }

      if (!upstream.ok) {
        return jsonResponse({ error: `MET Norway Ocean HTTP ${upstream.status}` }, upstream.status);
      }

      const json: any = await upstream.json();
      const details = json?.properties?.timeseries?.[0]?.data?.instant?.details || {};
      const waveHeight = typeof details.sea_surface_wave_height === 'number' ? details.sea_surface_wave_height : 0.5;
      const waveDir = typeof details.sea_surface_wave_from_direction === 'number' ? details.sea_surface_wave_from_direction : 180;
      const waterTemp = typeof details.sea_water_temperature === 'number' ? details.sea_water_temperature : 17;

      return jsonResponse({
        isCoastal: true,
        source: 'MET Norway Oceanforecast 2.0 (CC BY 4.0)',
        waveHeightMeters: Math.round(waveHeight * 100) / 100,
        waveDirectionDeg: Math.round(waveDir),
        seaWaterTemperature: Math.round(waterTemp * 10) / 10,
        seaState: waveHeight < 0.2
          ? { label: 'Calmo / Piatto', badge: 'Forza 0', level: 0 }
          : waveHeight < 0.6
          ? { label: 'Quasi Calmo / Increspato', badge: 'Forza 1-2', level: 1 }
          : waveHeight < 1.25
          ? { label: 'Poco Mosso', badge: 'Forza 3', level: 2 }
          : waveHeight < 2.5
          ? { label: 'Mosso', badge: 'Forza 4', level: 3 }
          : { label: 'Molto Mosso / Agitato', badge: 'Forza 5+', level: 4 },
        lastUpdated: new Date().toISOString(),
      }, 200, { 'Cache-Control': 'public, max-age=1200' });
    } catch (err: any) {
      return jsonResponse({ error: err?.message || 'Errore upstream MET Norway Ocean' }, 502);
    }
  }

  // 3i. GET /api/weather/dwd-radar (DWD Open Data Radar Compositi Timeline)
  if (method === 'GET' && pathname === '/api/weather/dwd-radar') {
    const now = Date.now();
    const frames = [];
    const baseTime = Math.floor(now / (10 * 60 * 1000)) * (10 * 60 * 1000);
    for (let i = 6; i >= 0; i--) {
      const timeMs = baseTime - i * 10 * 60 * 1000;
      frames.push({
        time: new Date(timeMs).toISOString(),
        timestamp: timeMs,
        isNowcast: false,
        label: `${i * 10} min fa`,
        wmsLayer: 'dwd:Radarfilm_Aktuell',
      });
    }
    frames.push({
      time: new Date(baseTime + 30 * 60 * 1000).toISOString(),
      timestamp: baseTime + 30 * 60 * 1000,
      isNowcast: true,
      label: '+30 min Nowcast',
      wmsLayer: 'dwd:FX-Produkt',
    });

    return jsonResponse({
      source: 'DWD Deutscher Wetterdienst Open Data',
      generated: new Date().toISOString(),
      wmsBaseUrl: 'https://maps.dwd.de/geoserver/dwd/wms',
      frames,
      legend: {
        rainColor: '#00c3ff',
        heavyRainColor: '#ff0055',
        snowColor: '#b366ff',
        opacity: 0.65,
      },
    }, 200, { 'Cache-Control': 'public, max-age=180' });
  }

  // 3j. GET /api/streetview/panoramax (Panoramax Street View 360° Proxy)
  if (method === 'GET' && pathname === '/api/streetview/panoramax') {
    const bbox = (url.searchParams.get('bbox') || '').trim();
    if (!bbox || !/^-?\d+(\.\d+)?,-?\d+(\.\d+)?,-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(bbox)) {
      return jsonResponse({ error: 'bbox non valido' }, 400);
    }
    try {
      const upstream = await fetch(`https://api.panoramax.xyz/api/search?bbox=${encodeURIComponent(bbox)}&limit=8`, {
        headers: { Accept: 'application/json' },
        redirect: 'error',
      });
      if (!upstream.ok) {
        return jsonResponse({ error: `Panoramax HTTP ${upstream.status}` }, upstream.status);
      }
      const data: any = await upstream.json();
      const features = Array.isArray(data?.features) ? data.features : [];
      const photos = features.map((f: any) => ({
        id: String(f.id || ''),
        coordinates: f.geometry?.coordinates || [],
        capturedAt: f.properties?.datetime || null,
        thumbUrl: f.assets?.thumb?.href || f.assets?.hd?.href || null,
        embedUrl: `https://api.panoramax.xyz/#focus=pic&pic=${encodeURIComponent(String(f.id || ''))}&map=none`,
      })).filter((p: any) => Boolean(p.id && p.thumbUrl));

      return jsonResponse({ source: 'Panoramax Open Street Imagery', photos }, 200, { 'Cache-Control': 'public, max-age=900' });
    } catch (err: any) {
      return jsonResponse({ error: err?.message || 'Errore upstream Panoramax' }, 502);
    }
  }

  // 3k. GET /api/weather/onecall (OpenWeather One Call opzionale - tap esplicito)
  if (method === 'GET' && pathname === '/api/weather/onecall') {
    const lat = Number(url.searchParams.get('lat'));
    const lng = Number(url.searchParams.get('lng'));
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return jsonResponse({ error: 'Coordinate non valide' }, 400);
    }
    const apiKey = typeof env?.OPENWEATHER_API_KEY === 'string' ? env.OPENWEATHER_API_KEY.trim() : '';
    if (!apiKey) {
      return jsonResponse({
        configured: false,
        source: 'OpenWeather One Call',
        message: 'OPENWEATHER_API_KEY non configurata nei Secrets.',
      }, 200);
    }
    try {
      const targetUrl = `https://api.openweathermap.org/data/2.5/weather?lat=${lat.toFixed(4)}&lon=${lng.toFixed(4)}&appid=${encodeURIComponent(apiKey)}&units=metric&lang=it`;
      const upstream = await fetch(targetUrl, { redirect: 'error' });
      if (!upstream.ok) {
        return jsonResponse({ error: `OpenWeather HTTP ${upstream.status}` }, upstream.status);
      }
      const data: any = await upstream.json();
      return jsonResponse({
        configured: true,
        source: 'OpenWeather One Call (ODbL)',
        locationName: data.name || '',
        temperature: data.main?.temp,
        feelsLike: data.main?.feels_like,
        humidity: data.main?.humidity,
        weatherDescription: data.weather?.[0]?.description,
        windSpeed: data.wind?.speed,
        lastUpdated: new Date().toISOString(),
      }, 200, { 'Cache-Control': 'public, max-age=1800' });
    } catch (err: any) {
      return jsonResponse({ error: err?.message || 'Errore upstream OpenWeather' }, 502);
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
        `${getPiApiBase(env)}/payments/${encodeURIComponent(paymentId)}/approve`,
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

      await recordPiPayment({
        paymentId,
        amountPi: paymentAmount,
        status: 'approved',
        uid: paymentUid,
        walletAddress: paymentWalletAddress,
        metadata: paymentMetadata,
      }, env).catch(() => {});

      return jsonResponse(
        {
          approved: true,
          paymentId,
          mode: 'live_pi_api',
          amountPi: paymentAmount,
          status: data?.status ?? data?.payment?.status ?? { developer_approved: true },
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
        `${getPiApiBase(env)}/payments/${encodeURIComponent(paymentId)}/complete`,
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

      const settledAmountPi = Number(data?.payment?.amount ?? data?.amount ?? 0);
      await recordPiPayment({
        paymentId,
        txid,
        amountPi: Number.isFinite(settledAmountPi) ? settledAmountPi : 0,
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
          amountPi: Number.isFinite(settledAmountPi) ? settledAmountPi : 0,
          mode: 'live_pi_api',
          idempotencyScope: payClaim.scope,
          status: data?.status ?? data?.payment?.status ?? { developer_completed: true },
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

  // 7. POST /api/pi/withdraw disattivato nel Modello v2.0
  if (method === 'POST' && pathname === '/api/pi/withdraw') {
    return jsonResponse(
      {
        success: false,
        disabled: true,
        error: 'Prelievi A2U e custodia fondi disattivati nel Modello v2.0: i ricavi interni restano al wallet Pi della piattaforma.',
      },
      410,
      NO_CACHE_HEADERS,
      piCors.headers
    );
  }

  // 8. POST /api/wallet/points disattivato nel Modello v2.0
  if (method === 'POST' && pathname === '/api/wallet/points') {
    return jsonResponse(
      {
        success: false,
        synced: false,
        disabled: true,
        error: 'Sistema punti e premi utente disattivato nel Modello v2.0.',
      },
      410,
      NO_CACHE_HEADERS,
      piCors.headers
    );
  }

  // 9. GET / POST /api/testnet/query (parità edge senza FS locale)
  if ((method === 'GET' || method === 'POST') && pathname === '/api/testnet/query') {
    return jsonResponse({ success: true, data: [], runtime: 'cloudflare-worker' }, 200, NO_CACHE_HEADERS);
  }

  // 9b. POST /api/testnet/publish (parità edge con validazione multipart/JSON, senza FS locale)
  if (method === 'POST' && pathname === '/api/testnet/publish') {
    try {
      if (String(env?.NODE_ENV || '').toLowerCase() === 'production' && !isSandboxMode(env)) {
        const authUser = await resolveWorkerAuthenticatedUser(request, null, env);
        if (!authUser.ok) {
          return jsonResponse({ success: false, error: authUser.error }, authUser.status, NO_CACHE_HEADERS, piCors.headers);
        }
      }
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

      if (!imageUrl && input.image_url !== undefined) {
        imageUrl = sanitizeWorkerImageUrl(input.image_url);
      }

      const productName = String(
        input.product_name || input.title || input.name || 'Nuovo Articolo'
      ).trim().slice(0, 200);
      const specsAnno = String(input.specs_anno || input.year || '2024').trim().slice(0, 40);
      const rawLat = parseFloat(String(input.user_lat ?? input.lat ?? 0));
      const rawLng = parseFloat(String(input.user_lng ?? input.lng ?? 0));
      const userLat = Number.isFinite(rawLat) && rawLat >= -90 && rawLat <= 90 ? rawLat : 0;
      const userLng = Number.isFinite(rawLng) && rawLng >= -180 && rawLng <= 180 ? rawLng : 0;
      const is18Plus =
        input.is_18_plus === true || String(input.is_18_plus).toLowerCase() === 'true';
      const productId = `TXT-${crypto.randomUUID().slice(0, 8)}`;

      const stored = {
        product_id: productId,
        product_name: productName || 'Nuovo Articolo',
        current_category: String(input.current_category || input.category || 'Varie').slice(0, 80),
        is_18_plus: is18Plus,
        technical_specs: { anno: specsAnno || '2024' },
        location: { latitude: userLat, longitude: userLng },
        image_url: imageUrl,
        ...(input.type ? { type: String(input.type).slice(0, 40) } : {}),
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
      const meRes = await fetch(`${getPiApiBase(env)}/me`, { method: 'GET', headers: { Authorization: `Bearer ${piAccessToken}` }, redirect: 'error' });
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
      const meRes = await fetch(`${getPiApiBase(env)}/me`, { method: 'GET', headers: { Authorization: `Bearer ${piAccessToken}` }, redirect: 'error' });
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
      const meRes = await fetch(`${getPiApiBase(env)}/me`, { method: 'GET', headers: { Authorization: `Bearer ${piAccessToken}` }, redirect: 'error' });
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
      const meRes = await fetch(`${getPiApiBase(env)}/me`, { method: 'GET', headers: { Authorization: `Bearer ${piAccessToken}` }, redirect: 'error' });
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

      const messageId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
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
      const meRes = await fetch(`${getPiApiBase(env)}/me`, { method: 'GET', headers: { Authorization: `Bearer ${piAccessToken}` }, redirect: 'error' });
      if (!meRes.ok) return jsonResponse({ success: false, error: 'Token Pi non valido' }, 401, {}, piCors.headers);
      const meData: any = await meRes.json().catch(() => ({}));
      const callerUid = meData?.uid;
      if (!callerUid || callerUid === calleeUid) return jsonResponse({ success: false, error: 'Utenti non validi' }, 400, {}, piCors.headers);

      const accessToken = await getGoogleDatastoreAccessToken(sa);
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/${encodeURIComponent(sa.database_id || 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa')}/documents`;

      const callId = `call_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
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
      const meRes = await fetch(`${getPiApiBase(env)}/me`, { method: 'GET', headers: { Authorization: `Bearer ${piAccessToken}` }, redirect: 'error' });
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

      const signalId = `sig_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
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
      const meRes = await fetch(`${getPiApiBase(env)}/me`, { method: 'GET', headers: { Authorization: `Bearer ${piAccessToken}` }, redirect: 'error' });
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
      const meRes = await fetch(`${getPiApiBase(env)}/me`, { method: 'GET', headers: { Authorization: `Bearer ${piAccessToken}` }, redirect: 'error' });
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
      const meRes = await fetch(`${getPiApiBase(env)}/me`, { method: 'GET', headers: { Authorization: `Bearer ${piAccessToken}` }, redirect: 'error' });
      if (!meRes.ok) return jsonResponse({ success: false, error: 'Token Pi non valido' }, 401, {}, piCors.headers);
      const meData: any = await meRes.json().catch(() => ({}));
      const uid = meData?.uid;
      if (!uid) return jsonResponse({ success: false, error: 'UID non valido' }, 401, {}, piCors.headers);

      const accessToken = await getGoogleDatastoreAccessToken(sa);
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/${encodeURIComponent(sa.database_id || 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa')}/documents`;

      const guideId = `salv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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
      const meRes = await fetch(`${getPiApiBase(env)}/me`, { method: 'GET', headers: { Authorization: `Bearer ${piAccessToken}` }, redirect: 'error' });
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
