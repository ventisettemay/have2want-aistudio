import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { runAiAssist } from './server/aiAssist';
import { runMerchantAi } from './server/merchantAi';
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
  resolveIdempotencyScope,
  type LocalFilePersistenceHooks,
} from './server/idempotencyStore';
import {
  executeServerA2uPayout,
  getA2uSigningReadiness,
  type PiA2uEnv,
} from './server/piA2uService';
import {
  executeServerWalletPointsSync,
  refundWithdrawalPoints,
  reserveAndDebitWithdrawalPoints,
  recordPiPayment,
  syncWalletPointsAtomically,
  type WalletSyncEnv,
} from './server/firestoreWalletSync';
import {
  loadTestnetFlatDb,
  parseMultipartTestnetBody,
  publishTestnetRecord,
  queryTestnetProducts,
  TESTNET_UPLOADS_DIR,
} from './server/testnetFlatDb';
import {
  getCampaign as adGetCampaign,
  listAllCampaigns as adListAllCampaigns,
} from './server/adStore';
import {
  createCampaign as adCreateCampaign,
  addCreative as adAddCreative,
  getAdFeed as adGetAdFeed,
  certifyImpression as adCertifyImpression,
  getPresignUpload as adGetPresignUpload,
  getCampaignStats as adGetCampaignStats,
  toggleCampaign as adToggleCampaign,
  reviewCreative as adReviewCreative,
  createSessionToken as adCreateSessionToken,
  verifySessionTokenFull as adVerifySessionTokenFull,
  refundCampaign as adRefundCampaign,
  reverseRewardAction as adReverseRewardAction,
  getUserAdHistory as adGetUserAdHistory,
  getGlobalReconciliation as adGetGlobalReconciliation,
  toPublicCampaignDto as adToPublicCampaignDto,
} from './server/adService';
import {
  createOrder as adCreateOrder,
  listAllOrders as adListAllOrders,
  getOrder as adGetOrder,
  updateOrderStatus as adUpdateOrderStatus,
  assignCreator as adAssignCreator,
  submitDraft as adSubmitDraft,
  addOrderMessage as adAddOrderMessage,
  listOrderMessages as adListOrderMessages,
  reviewOrder as adReviewOrder,
  deleteOrder as adDeleteOrder,
  linkOrderToCreative as adLinkOrderToCreative,
  type CreateCreativeOrderInput,
  type SubmitDraftInput,
  type ReviewOrderInput,
  type ChangeOrderStatusInput,
} from './server/adOrders';
import {
  adsAuthMiddleware,
  adsRoleMiddleware,
  adsRateLimitMiddleware,
  writeAuditLog,
  getAuditLog,
  validateFileUpload,
  validateUrlNoSsrf,
  authenticateRequest,
} from './server/adSecurity';
import {
  adProviderRegistry,
  type ModerationInput,
  type AnalyzeInput,
  type GenerateAssetInput,
} from './server/adProviderRegistry';
import {
  getProject as adGetProject,
  listProjectsByAdvertiser as adListProjectsByAdvertiser,
  createProject as adCreateProject,
  updateProject as adUpdateProject,
  deleteProject as adDeleteProject,
  exportProject as adExportProject,
  getMedia as adGetMedia,
  listMediaByAdvertiser as adListMediaByAdvertiser,
  addMedia as adAddMedia,
  deleteMedia as adDeleteMedia,
} from './server/adCreativeStore';
import type {
  CreateCampaignInput,
  CertifyImpressionInput,
} from './server/adTypes';

const VALIDATION_KEY =
  '41d098c27068bf811f67caeefe5dc094a6304c413d84b17e9e0c5ae364e3af4ac4086bc073ce287d5bdc3f21cdf45a09ea1f1a842d5a6ccd784777aae7a286b7';
function getPiApiBase(): string {
  const raw = (process.env.PI_API_BASE || '').trim();
  return (raw || 'https://api.minepi.com/v2').replace(/\/+$/, '');
}
const MAX_LOCAL_ENTRIES = 10000;
const LOCAL_IDEMPOTENCY_FILE = path.join(process.cwd(), '.runtime-idempotency.json');

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 30;
const rateLimitStore = new Map<string, { count: number; windowStart: number }>();

function checkRateLimit(ip: string): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const record = rateLimitStore.get(ip);
  if (!record || now - record.windowStart >= RATE_LIMIT_WINDOW_MS) {
    rateLimitStore.set(ip, { count: 1, windowStart: now });
    return { allowed: true, remaining: RATE_LIMIT_MAX_REQUESTS - 1, resetAt: now + RATE_LIMIT_WINDOW_MS };
  }
  if (record.count >= RATE_LIMIT_MAX_REQUESTS) {
    return { allowed: false, remaining: 0, resetAt: record.windowStart + RATE_LIMIT_WINDOW_MS };
  }
  record.count++;
  return { allowed: true, remaining: RATE_LIMIT_MAX_REQUESTS - record.count, resetAt: record.windowStart + RATE_LIMIT_WINDOW_MS };
}

function createLocalFileHooks(): LocalFilePersistenceHooks {
  const store = new Map<string, string>();
  try {
    if (fs.existsSync(LOCAL_IDEMPOTENCY_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(LOCAL_IDEMPOTENCY_FILE, 'utf-8'));
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'string') store.set(k, v);
        }
      }
    }
  } catch {
    // avvio pulito se file assente/corrotto
  }

  const persist = () => {
    try {
      while (store.size > MAX_LOCAL_ENTRIES) {
        const oldest = store.keys().next().value;
        if (oldest !== undefined) store.delete(oldest);
        else break;
      }
      const tmp = `${LOCAL_IDEMPOTENCY_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(store.entries())), 'utf-8');
      fs.renameSync(tmp, LOCAL_IDEMPOTENCY_FILE);
    } catch {
      // ignore filesystem errors in read-only runtimes
    }
  };

  return {
    hasKey: (k: string) => store.has(k),
    setKey: (k: string, v: string) => {
      store.set(k, v);
      persist();
    },
    deleteKey: (k: string) => {
      if (store.delete(k)) persist();
    },
  };
}

const localFileHooks = createLocalFileHooks();

function getServerEnv(): FirebaseTokenEnv & PiA2uEnv & WalletSyncEnv {
  return {
    PI_API_KEY: process.env.PI_API_KEY,
    PI_WALLET_SEED: process.env.PI_WALLET_SEED,
    PI_WALLET_PUBLIC_KEY: process.env.PI_WALLET_PUBLIC_KEY,
    VITE_PI_SANDBOX: process.env.VITE_PI_SANDBOX,
    FIREBASE_SERVICE_ACCOUNT_JSON: process.env.FIREBASE_SERVICE_ACCOUNT_JSON,
    FIREBASE_CLIENT_EMAIL: process.env.FIREBASE_CLIENT_EMAIL,
    FIREBASE_PRIVATE_KEY: process.env.FIREBASE_PRIVATE_KEY,
    FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID,
    FIREBASE_DATABASE_ID: process.env.FIREBASE_DATABASE_ID,
    FIREBASE_WEB_API_KEY: process.env.FIREBASE_WEB_API_KEY,
  };
}

function getConfiguredPiApiKey(): string {
  const key = (process.env.PI_API_KEY || '').trim();
  if (!key || key === 'MY_PI_API_KEY' || key === 'PLACEHOLDER') return '';
  return key;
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
    return parsed.hostname === 'tilecache.rainviewer.com' || parsed.hostname === 'api.rainviewer.com';
  } catch {
    return false;
  }
}

function isSafeInternalOrExternalMediaUrl(rawUrl: string): { safe: boolean; error?: string } {
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/uploads/') && !trimmed.includes('..') && !trimmed.includes('\\')) {
    return { safe: true };
  }
  return validateUrlNoSsrf(trimmed);
}

function resolvePiCorsOrigin(reqOrigin: string | undefined, reqHost?: string | undefined): string | null {
  const rawList = (process.env.ALLOWED_ORIGINS || '').trim();
  const allowed = rawList.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (allowed.length === 0) {
    if (process.env.NODE_ENV === 'production') {
      if (reqOrigin && reqHost) {
        try {
          if (new URL(reqOrigin).host.toLowerCase() === reqHost.toLowerCase()) {
            return reqOrigin;
          }
        } catch {
          return null;
        }
      }
      return null;
    }
    return '*';
  }
  if (reqOrigin && allowed.includes(reqOrigin.toLowerCase())) return reqOrigin;
  return null;
}

const COMMERCIAL_PLAN_RANK: Record<string, number> = {
  FREE: 0,
  BASE: 1,
  VIP: 2,
  PREMIUM: 3,
};

async function persistVerifiedPlanPurchaseAtomically(
  params: {
    targetUid: string;
    username: string;
    planId: 'BASE' | 'VIP' | 'PREMIUM';
    amountPi: number;
    paymentId: string;
    txid: string;
  },
  env: FirebaseTokenEnv & WalletSyncEnv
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
    if (existingActive in COMMERCIAL_PLAN_RANK) {
      currentActivePlan = existingActive;
    }
  } else if (entGetRes.status !== 404) {
    return { ok: false, error: `Lettura user_entitlements fallita (HTTP ${entGetRes.status})` };
  }

  const nextPurchased = Array.from(new Set([...existingPlans, params.planId]));
  const nextRank = Math.max(COMMERCIAL_PLAN_RANK[currentActivePlan] ?? 0, COMMERCIAL_PLAN_RANK[params.planId] ?? 1);
  const nextActivePlan =
    Object.keys(COMMERCIAL_PLAN_RANK).find((k) => COMMERCIAL_PLAN_RANK[k] === nextRank) || params.planId;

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

function extractBearerToken(req: express.Request): string {
  const auth = req.headers.authorization || '';
  if (typeof auth === 'string' && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  const bodyToken = req.body?.accessToken;
  return typeof bodyToken === 'string' ? bodyToken.trim() : '';
}

function getAppletWebApiKey(): string {
  try {
    const cfgPath = path.join(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
      if (typeof parsed?.apiKey === 'string' && parsed.apiKey.trim()) {
        return parsed.apiKey.trim();
      }
    }
  } catch {
    // ignore config read fallback
  }
  return '';
}

function isSameParticipantUid(uidA: string | undefined | null, uidB: string | undefined | null): boolean {
  if (!uidA || !uidB) return false;
  if (uidA === uidB) return true;
  const normA = uidA.startsWith('pi_') ? uidA : normalizePiFirebaseUid(uidA);
  const normB = uidB.startsWith('pi_') ? uidB : normalizePiFirebaseUid(uidB);
  return normA === normB;
}

async function resolveAuthenticatedUser(
  req: express.Request,
  env: FirebaseTokenEnv & WalletSyncEnv
): Promise<
  | { ok: true; uid: string; username: string; provider: 'pi' | 'firebase'; status?: number; error?: string }
  | { ok: false; uid?: string; username?: string; provider?: 'pi' | 'firebase'; status: number; error: string }
> {
  const piAccessToken =
    extractBearerToken(req) ||
    (typeof req.body?.piAccessToken === 'string' ? req.body.piAccessToken.trim() : '') ||
    (typeof req.query?.piAccessToken === 'string' ? req.query.piAccessToken.trim() : '');
  const firebaseIdToken =
    (typeof req.headers['x-firebase-token'] === 'string' ? req.headers['x-firebase-token'].trim() : '') ||
    (typeof req.body?.firebaseIdToken === 'string' ? req.body.firebaseIdToken.trim() : '') ||
    (typeof req.query?.firebaseIdToken === 'string' ? req.query.firebaseIdToken.trim() : '');

  if (!piAccessToken && !firebaseIdToken) {
    return { ok: false, status: 401, error: 'Autenticazione richiesta (Pi Bearer o X-Firebase-Token)' };
  }

  if (piAccessToken) {
    try {
      const meRes = await fetch(`${getPiApiBase()}/me`, {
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
      // fall through to Firebase token if provided
    }
    if (!firebaseIdToken) {
      return { ok: false, status: 401, error: 'Token Pi non valido o scaduto' };
    }
  }

  if (firebaseIdToken) {
    const webApiKey = (env.FIREBASE_WEB_API_KEY || '').trim() || getAppletWebApiKey();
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '8mb' }));

  const args = process.argv.slice(2);
  const envPort = process.env.PORT ? parseInt(process.env.PORT, 10) : NaN;
  const nginxPort = process.env.NGINX_PORT ? parseInt(process.env.NGINX_PORT, 10) : NaN;
  const defaultAppPort = process.env.DEFAULT_APP_PORT ? parseInt(process.env.DEFAULT_APP_PORT, 10) : NaN;
  let parsedPort =
    Number.isFinite(envPort) && envPort > 0 && envPort !== nginxPort
      ? envPort
      : (Number.isFinite(defaultAppPort) && defaultAppPort > 0 ? defaultAppPort : 3000);
  for (let i = 0; i < args.length; i++) {
    if ((args[i] === '--port' || args[i] === '-p') && args[i + 1]) {
      parsedPort = parseInt(args[i + 1], 10);
    }
  }
  const PORT = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 3000;

  // 1. CORS gestito per rotte pubbliche vs API protette
  app.use((req, res, next) => {
    const isProtectedEndpoint =
      req.path.startsWith('/api/pi/') ||
      req.path.startsWith('/api/auth/') ||
      req.path.startsWith('/api/wallet/') ||
      req.path.startsWith('/api/ads/') ||
      req.path.startsWith('/api/campaigns') ||
      req.path.startsWith('/api/impressions/') ||
      req.path.startsWith('/api/uploads/') ||
      req.path.startsWith('/api/handshakes/') ||
      req.path.startsWith('/api/chats/') ||
      req.path.startsWith('/api/calls/') ||
      req.path === '/execute';
    const reqOrigin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;

    if (isProtectedEndpoint) {
      const allowedOrigin = resolvePiCorsOrigin(reqOrigin, typeof req.headers.host === 'string' ? req.headers.host : undefined);
      if (allowedOrigin) {
        res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
        if (allowedOrigin !== '*') res.setHeader('Vary', 'Origin');
      } else if (reqOrigin) {
        return res.status(403).json({ error: 'Origine non autorizzata per API protette' });
      }
    } else {
      res.setHeader('Access-Control-Allow-Origin', '*');
    }

    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, Idempotency-Key, X-Firebase-Token, X-Ad-User, X-Ad-Role, X-API-Key, Pi-API-Key, X-Ad-Admin-Token, X-Admin-Token'
    );

    const ua = (req.headers['user-agent'] || '').toLowerCase();
    if (ua.includes('pibrowser') || ua.includes('pinetwork') || req.url === '/' || req.url.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }

    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    next();
  });

  // Rate limiting middleware per endpoint Pi sensibili
  app.use('/api/pi/', (req, res, next) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const { allowed, remaining, resetAt } = checkRateLimit(ip);

    res.setHeader('X-RateLimit-Limit', RATE_LIMIT_MAX_REQUESTS.toString());
    res.setHeader('X-RateLimit-Remaining', remaining.toString());
    res.setHeader('X-RateLimit-Reset', Math.ceil(resetAt / 1000).toString());

    if (!allowed) {
      console.warn(`[RATE_LIMIT] /api/pi/* blocked for IP ${ip}`);
      return res.status(429).json({
        success: false,
        error: 'Rate limit superato: troppe richieste. Riprovare tra 60 secondi.',
        retryAfter: Math.ceil((resetAt - Date.now()) / 1000),
      });
    }
    next();
  });

  // Validazione richieste Pi endpoints
  app.use('/api/pi/', (req, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const contentType = req.headers['content-type'] || '';
      if (!contentType.includes('application/json')) {
        return res.status(400).json({ success: false, error: 'Content-Type application/json obbligatorio' });
      }
    }
    next();
  });

  // 2. Rotta GET esplicita per /validation-key.txt (Massima Priorità Assoluta)
  const sendValidationKey = (_req: express.Request, res: express.Response) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Length', '128');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    res.status(200).send(VALIDATION_KEY);
  };

  app.get('/validation-key.txt', sendValidationKey);
  app.get('/.well-known/validation-key.txt', sendValidationKey);

  app.get(['/privacy', '/privacy.html'], (_req, res) => {
    res.sendFile(path.join(process.cwd(), 'public', 'privacy.html'));
  });
  app.get(['/terms', '/terms.html'], (_req, res) => {
    res.sendFile(path.join(process.cwd(), 'public', 'terms.html'));
  });
  app.get(['/specifiche', '/specifiche_tecniche_progetto', '/specifiche_tecniche_progetto.html'], (_req, res) => {
    res.sendFile(path.join(process.cwd(), 'public', 'specifiche_tecniche_progetto.html'));
  });

  // 3. Cartelle statiche pubbliche esplicite con supporto MIME .txt
  const publicDir = path.join(process.cwd(), 'public');
  const distDir = path.join(process.cwd(), 'dist');

  if (fs.existsSync(publicDir)) {
    app.use(express.static(publicDir, {
      dotfiles: 'deny',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.txt')) {
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        }
      },
    }));
  }

  // OpenAPI raw YAML e viewer /api/docs senza dipendenze npm esterne
  app.get('/api/openapi.yaml', (_req, res) => {
    const yamlPath = path.join(process.cwd(), 'openapi.yaml');
    if (!fs.existsSync(yamlPath)) {
      return res.status(404).json({ success: false, error: 'openapi.yaml non trovato' });
    }
    res.setHeader('Content-Type', 'text/yaml; charset=utf-8');
    res.send(fs.readFileSync(yamlPath, 'utf-8'));
  });

  app.get('/api/docs', (_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html>
<html lang="it">
<head>
  <meta charset="utf-8" />
  <title>HAVE2WANT PLUS API Docs</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script>
    if (window.SwaggerUIBundle) {
      window.SwaggerUIBundle({ url: '/api/openapi.yaml', dom_id: '#swagger-ui' });
    } else {
      document.getElementById('swagger-ui').textContent = 'Specifica OpenAPI disponibile su /api/openapi.yaml';
    }
  </script>
</body>
</html>`);
  });

  // Health check
  app.get('/api/health', (_req, res) => {
    const apiKey = getConfiguredPiApiKey();
    const env = getServerEnv();
    const a2uReadiness = getA2uSigningReadiness(env);
    res.json({
      status: 'ok',
      validationKeyAvailable: true,
      piApiConfigured: Boolean(apiKey),
      piMode: apiKey ? 'live_pi_api' : 'structured_fallback',
      firebaseCustomAuthConfigured: hasFirebaseServiceAccount(env),
      idempotencyScope: resolveIdempotencyScope(env),
      a2uHorizonSigningConfigured: a2uReadiness.ready,
    });
  });

  // Bridge Pi Network -> Firebase Auth Custom Token (/api/auth/firebase-token)
  app.post('/api/auth/firebase-token', async (req, res) => {
    const accessToken = extractBearerToken(req);
    if (!accessToken) {
      return res.status(401).json({
        success: false,
        error: 'accessToken Pi Pioneer obbligatorio.',
      });
    }

    const env = getServerEnv();
    const serviceAccount = resolveFirebaseServiceAccount(env);
    if (!serviceAccount) {
      return res.status(503).json({
        success: false,
        configured: false,
        error:
          'FIREBASE_SERVICE_ACCOUNT non configurata sul server: impossibile emettere Firebase Custom Token.',
      });
    }

    try {
      const meRes = await fetch(`${getPiApiBase()}/me`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
        redirect: 'error',
      });
      if (!meRes.ok) {
        return res.status(401).json({
          success: false,
          error: 'Token Pi Pioneer non valido o scaduto (/v2/me).',
        });
      }
      const meData: any = await meRes.json().catch(() => ({}));
      if (!meData?.uid) {
        return res.status(401).json({
          success: false,
          error: 'Risposta /v2/me priva di uid valido.',
        });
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

      return res.status(200).json({
        success: true,
        customToken,
        firebaseUid,
        piUid: meData.uid,
        username: meData.username || '@pioneer',
        piAccountAuthenticated: true,
        kycAttestationStatus,
      });
    } catch (err: any) {
      return res.status(502).json({
        success: false,
        error: err?.message || 'Errore verifica sessione Pi/Firebase',
      });
    }
  });

  // Verifica trasparente identità Pi Network & stato KYC (/api/pi/identity)
  app.post('/api/pi/identity', async (req, res) => {
    const accessToken = extractBearerToken(req);
    if (!accessToken) {
      return res.status(401).json({
        success: false,
        piAccountAuthenticated: false,
        kycAttestationStatus: 'non_verificato_preview',
        error: 'accessToken Pi Pioneer obbligatorio.',
      });
    }

    try {
      const meRes = await fetch(`${getPiApiBase()}/me`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
        redirect: 'error',
      });
      if (!meRes.ok) {
        return res.status(401).json({
          success: false,
          piAccountAuthenticated: false,
          kycAttestationStatus: 'non_verificato_preview',
          error: 'Token Pi Pioneer non valido o scaduto (/v2/me).',
        });
      }
      const meData: any = await meRes.json().catch(() => ({}));
      if (!meData?.uid) {
        return res.status(401).json({
          success: false,
          piAccountAuthenticated: false,
          kycAttestationStatus: 'non_verificato_preview',
          error: 'Risposta /v2/me priva di uid valido.',
        });
      }

      const firebaseUid = normalizePiFirebaseUid(meData.uid);
      const hasKycClaim =
        meData?.kyc_verified === true || meData?.credentials?.kyc === true;
      const kycAttestationStatus = hasKycClaim
        ? 'verificato_pi_api'
        : 'non_disponibile_via_api';

      return res.status(200).json({
        success: true,
        piUid: String(meData.uid),
        firebaseUid,
        username: String(meData.username || '@pioneer'),
        piAccountAuthenticated: true,
        kycAttestationStatus,
        kycExplanation: hasKycClaim
          ? 'Attestazione KYC confermata esplicitamente dalla risposta Pi API.'
          : 'Account Pi autenticato su /v2/me (uid + username). L’attestazione KYC documentale non è esposta dalle API pubbliche standard /v2/me e non viene simulata.',
      });
    } catch (err: any) {
      return res.status(502).json({
        success: false,
        piAccountAuthenticated: false,
        error: err?.message || 'Errore verifica identità Pi',
      });
    }
  });

  // Verifica server-side acquisto piani commerciali BASE (5 π), VIP (25 π), PREMIUM (50 π)
  const COMMERCIAL_PLAN_PRICES_PI: Record<string, number> = {
    BASE: 5,
    VIP: 25,
    PREMIUM: 50,
  };

  app.post('/api/pi/plans/verify', async (req, res) => {
    const env = getServerEnv();
    const authUser = await resolveAuthenticatedUser(req, env);
    if (!authUser.ok) {
      return res.status(authUser.status).json({
        success: false,
        verified: false,
        error: authUser.error,
      });
    }

    const planId = String(req.body?.planId || '').toUpperCase().trim() as 'BASE' | 'VIP' | 'PREMIUM';
    const expectedPricePi = COMMERCIAL_PLAN_PRICES_PI[planId];
    if (!expectedPricePi) {
      return res.status(400).json({
        success: false,
        verified: false,
        error: 'Piano commerciale non valido (ammessi: BASE, VIP, PREMIUM).',
      });
    }

    if (req.body?.expectedAmountPi !== undefined) {
      const requestedAmount = Number(req.body.expectedAmountPi);
      if (!Number.isFinite(requestedAmount) || requestedAmount <= 0 || requestedAmount !== expectedPricePi) {
        return res.status(400).json({
          success: false,
          verified: false,
          error: `Importo non coerente con il listino ufficiale per il piano ${planId} (${expectedPricePi} π).`,
        });
      }
    }

    const paymentId = typeof req.body?.paymentId === 'string' ? req.body.paymentId.trim() : '';
    const txid = typeof req.body?.txid === 'string' ? req.body.txid.trim() : '';
    if (!isValidPiIdentifier(paymentId) || !isValidPiIdentifier(txid)) {
      return res.status(400).json({
        success: false,
        verified: false,
        error: 'paymentId e txid validi obbligatori per verificare l’attivazione del piano.',
      });
    }

    const apiKey = getConfiguredPiApiKey();
    if (!apiKey) {
      return res.status(503).json({
        success: false,
        verified: false,
        mode: 'unconfigured',
        error:
          'PI_API_KEY non configurata sul server: verifica pagamento reale non eseguibile.',
      });
    }

    const payLockKey = `plan_pay:${paymentId}`;
    const txLockKey = `plan_txid:${txid}`;
    const payClaim = await acquireIdempotencyLock(payLockKey, `${authUser.uid}:${planId}`, env, localFileHooks);
    if (!payClaim.acquired) {
      return res.status(409).json({
        success: false,
        verified: false,
        duplicate: true,
        error: 'Pagamento piano già utilizzato o in elaborazione.',
      });
    }

    const txClaim = await acquireIdempotencyLock(txLockKey, `${authUser.uid}:${paymentId}`, env, localFileHooks);
    if (!txClaim.acquired) {
      await releaseIdempotencyLock(payLockKey, env, localFileHooks);
      return res.status(409).json({
        success: false,
        verified: false,
        duplicate: true,
        error: 'txid già utilizzato per un’altra attivazione piano.',
      });
    }

    let committed = false;
    try {
      const upstream = await fetch(`${getPiApiBase()}/payments/${encodeURIComponent(paymentId)}`, {
        method: 'GET',
        headers: { Authorization: `Key ${apiKey}` },
        redirect: 'error',
      });
      const paymentData: any = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        return res.status(upstream.status).json({
          success: false,
          verified: false,
          error: paymentData?.message || `Pi API HTTP ${upstream.status}`,
        });
      }

      if (paymentData?.status?.cancelled || paymentData?.status?.user_cancelled) {
        return res.status(409).json({
          success: false,
          verified: false,
          error: 'Pagamento annullato su Pi Network.',
        });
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
        return res.status(409).json({
          success: false,
          verified: false,
          error: `Pagamento non completato, txid non coerente o importo inferiore (${settledAmount} π < ${expectedPricePi} π).`,
        });
      }

      const metadataPlanId = String(paymentData?.metadata?.planId || paymentData?.metadata?.plan || '')
        .toUpperCase()
        .trim();
      if (metadataPlanId && metadataPlanId !== planId) {
        return res.status(403).json({
          success: false,
          verified: false,
          error: 'Metadata planId del pagamento non coerente con il piano richiesto.',
        });
      }

      const paymentUid = typeof paymentData?.uid === 'string' ? paymentData.uid.trim() : '';
      if (!paymentUid || !isSameParticipantUid(paymentUid, authUser.uid)) {
        return res.status(403).json({
          success: false,
          verified: false,
          error: 'Il pagamento Pi appartiene a un altro utente autenticato.',
        });
      }

      const targetCloudUid =
        authUser.provider === 'firebase' ? authUser.uid : normalizePiFirebaseUid(authUser.uid);

      const persistRes = await persistVerifiedPlanPurchaseAtomically(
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
        return res.status(502).json({
          success: false,
          verified: false,
          error: persistRes.error || 'Salvataggio atomico attivazione piano fallito.',
        });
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
      return res.status(200).json({
        success: true,
        verified: true,
        planId,
        amountPi: settledAmount,
        paymentId,
        txid,
        verifiedAt: new Date().toISOString(),
      });
    } catch (err: any) {
      return res.status(502).json({
        success: false,
        verified: false,
        error: err?.message || 'Errore verifica pagamento piano su Pi Network',
      });
    } finally {
      if (!committed) {
        await releaseIdempotencyLock(payLockKey, env, localFileHooks);
        await releaseIdempotencyLock(txLockKey, env, localFileHooks);
      }
    }
  });

  // RainViewer CORS Proxy (/api/weather/rainviewer & /api/weather/rainviewer/tile)
  let rainViewerJsonCache: { data: any; timestamp: number } | null = null;
  app.get('/api/weather/rainviewer', async (_req, res) => {
    try {
      const now = Date.now();
      if (rainViewerJsonCache && now - rainViewerJsonCache.timestamp < 2 * 60 * 1000) {
        return res.status(200).json(rainViewerJsonCache.data);
      }
      const upstream = await fetch('https://api.rainviewer.com/public/weather-maps.json', {
        redirect: 'error',
      });
      if (!upstream.ok) {
        return res.status(upstream.status).json({ error: `RainViewer HTTP ${upstream.status}` });
      }
      const data = await upstream.json();
      rainViewerJsonCache = { data, timestamp: now };
      res.setHeader('Cache-Control', 'public, max-age=120');
      return res.status(200).json(data);
    } catch (err: any) {
      return res.status(502).json({ error: err?.message || 'Errore proxy RainViewer' });
    }
  });

  app.get('/api/weather/rainviewer/tile', async (req, res) => {
    try {
      const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
      const rawPath = typeof req.query.path === 'string' ? req.query.path : '';
      let targetUrl = rawUrl;
      if (!targetUrl && rawPath) {
        const cleanPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
        targetUrl = `https://tilecache.rainviewer.com${cleanPath}`;
      }

      if (!targetUrl || !isAllowedRainViewerUrl(targetUrl)) {
        return res.status(400).json({ error: 'URL tile RainViewer non valido' });
      }

      const upstream = await fetch(targetUrl, { redirect: 'error' });
      if (!upstream.ok) {
        return res.status(upstream.status).end();
      }

      const contentType = upstream.headers.get('content-type') || 'image/png';
      const arrayBuf = await upstream.arrayBuffer();
      res.setHeader('Content-Type', contentType);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.status(200).send(Buffer.from(arrayBuf));
    } catch {
      return res.status(502).end();
    }
  });

  // Rilevamento Paese/Località da IP utente (/api/geo/ip) - Senza fallback arbitrari
  const ipGeoCache = new Map<string, { data: any; timestamp: number }>();
  const isPrivateOrLoopbackIp = (rawIp: string): boolean => {
    const ip = rawIp.replace(/^::ffff:/i, '').trim();
    if (!ip || ip === '::1' || ip === '127.0.0.1' || ip === 'localhost') return true;
    if (ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('169.254.')) return true;
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return true;
    if (ip.toLowerCase().startsWith('fc') || ip.toLowerCase().startsWith('fd') || ip.toLowerCase().startsWith('fe80:')) return true;
    return false;
  };
  const isSafePublicIpLiteral = (rawIp: string): boolean => {
    const ip = rawIp.replace(/^::ffff:/i, '').trim();
    if (isPrivateOrLoopbackIp(ip)) return false;
    return /^[0-9a-fA-F.:]{3,45}$/.test(ip);
  };

  app.get('/api/geo/ip', async (req, res) => {
    try {
      const cfCountryHeader = typeof req.headers['cf-ipcountry'] === 'string'
        ? req.headers['cf-ipcountry'].trim().toUpperCase()
        : '';
      const validCfCountry = /^[A-Z]{2}$/.test(cfCountryHeader) && cfCountryHeader !== 'XX' && cfCountryHeader !== 'T1'
        ? cfCountryHeader
        : '';

      const xff = typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : '';
      const xReal = typeof req.headers['x-real-ip'] === 'string' ? req.headers['x-real-ip'].trim() : '';
      const rawClientIp = xff || xReal || req.ip || req.socket?.remoteAddress || '';
      const publicIp = isSafePublicIpLiteral(rawClientIp) ? rawClientIp.replace(/^::ffff:/i, '').trim() : '';

      const cacheKey = `${publicIp || 'self'}_${validCfCountry || 'none'}`;
      const cached = ipGeoCache.get(cacheKey);
      const now = Date.now();
      if (cached && now - cached.timestamp < 10 * 60 * 1000) {
        return res.status(200).json(cached.data);
      }

      const lookupUrl = publicIp
        ? `https://ipwho.is/${encodeURIComponent(publicIp)}`
        : 'https://ipwho.is/';

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3000);
      let geoPayload: any = null;
      try {
        const upstream = await fetch(lookupUrl, {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        if (upstream.ok) {
          const json = await upstream.json();
          if (json && json.success !== false && typeof json.country_code === 'string') {
            geoPayload = {
              detected: true,
              countryCode: json.country_code.toUpperCase(),
              countryName: json.country || json.country_code.toUpperCase(),
              region: json.region || '',
              city: json.city || '',
              lat: typeof json.latitude === 'number' && !Number.isNaN(json.latitude) ? json.latitude : null,
              lng: typeof json.longitude === 'number' && !Number.isNaN(json.longitude) ? json.longitude : null,
              timezone: json.timezone?.id || 'UTC',
              source: publicIp ? 'ipwho.is_client_ip' : 'ipwho.is_edge',
            };
          }
        }
      } catch {
        // fallback below if Cloudflare header is present
      } finally {
        clearTimeout(timeout);
      }

      if (!geoPayload && validCfCountry) {
        geoPayload = {
          detected: true,
          countryCode: validCfCountry,
          countryName: validCfCountry,
          region: '',
          city: '',
          lat: null,
          lng: null,
          timezone: 'UTC',
          source: 'cf_ipcountry_header',
        };
      }

      const result = geoPayload || {
        detected: false,
        countryCode: null,
        countryName: null,
        region: '',
        city: '',
        lat: null,
        lng: null,
        timezone: 'UTC',
        source: 'unavailable',
      };

      ipGeoCache.set(cacheKey, { data: result, timestamp: now });
      res.setHeader('Cache-Control', 'private, max-age=300');
      return res.status(200).json(result);
    } catch {
      return res.status(200).json({
        detected: false,
        countryCode: null,
        countryName: null,
        region: '',
        city: '',
        lat: null,
        lng: null,
        timezone: 'UTC',
        source: 'error',
      });
    }
  });

  // Windy Webcams API v3 Proxy (/api/webcams/nearby) - Zero secret leakage, strict validation
  const windyWebcamsCache = new Map<string, { data: any; timestamp: number }>();
  app.get('/api/webcams/nearby', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const rawRadius = req.query.radius !== undefined ? Number(req.query.radius) : 35;

    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180 ||
      (lat === 0 && lng === 0)
    ) {
      return res.status(400).json({ error: 'Coordinate lat/lng non valide per webcam nearby.' });
    }
    const radiusKm = Number.isFinite(rawRadius) ? Math.min(100, Math.max(1, Math.round(rawRadius))) : 35;

    const windyKey = (process.env.WINDY_WEBCAMS_API_KEY || '').trim();
    if (!windyKey || windyKey === 'PLACEHOLDER' || windyKey === 'MY_WINDY_API_KEY') {
      return res.status(200).json({
        configured: false,
        source: 'Windy Webcams API v3',
        webcams: [],
        message: 'WINDY_WEBCAMS_API_KEY non configurata sul server: integrazione pronta, nessun costo attivo.',
      });
    }

    const cacheKey = `${lat.toFixed(2)},${lng.toFixed(2)},${radiusKm}`;
    const cached = windyWebcamsCache.get(cacheKey);
    const now = Date.now();
    if (cached && now - cached.timestamp < 5 * 60 * 1000) {
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.status(200).json(cached.data);
    }

    try {
      const targetUrl = `https://api.windy.com/webcams/api/v3/webcams?nearby=${encodeURIComponent(
        `${lat.toFixed(4)},${lng.toFixed(4)},${radiusKm}`
      )}&include=images,location,player,urls&limit=12`;
      const upstream = await fetch(targetUrl, {
        method: 'GET',
        headers: {
          'x-windy-api-key': windyKey,
          Accept: 'application/json',
        },
        redirect: 'error',
      });
      if (!upstream.ok) {
        return res.status(upstream.status).json({
          configured: true,
          source: 'Windy Webcams API v3',
          webcams: [],
          error: `Windy Webcams HTTP ${upstream.status}`,
        });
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

      const payload = {
        configured: true,
        source: 'Windy Webcams API v3',
        webcams,
      };
      windyWebcamsCache.set(cacheKey, { data: payload, timestamp: now });
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.status(200).json(payload);
    } catch (err: any) {
      return res.status(502).json({
        configured: true,
        source: 'Windy Webcams API v3',
        webcams: [],
        error: err?.message || 'Errore proxy Windy Webcams',
      });
    }
  });

  // CelesTrak GP/OMM Proxy cache (/api/satellites/omm?noradId=...)
  const celestrakOmmCache = new Map<string, { data: any; timestamp: number }>();
  app.get('/api/satellites/omm', async (req, res) => {
    const rawId = String(req.query.noradId ?? req.query.catnr ?? '').trim();
    if (!/^\d{1,9}$/.test(rawId) || Number(rawId) <= 0) {
      return res.status(400).json({ error: 'Parametro noradId numerico non valido' });
    }
    const cached = celestrakOmmCache.get(rawId);
    const now = Date.now();
    if (cached && now - cached.timestamp < 15 * 60 * 1000) {
      res.setHeader('Cache-Control', 'public, max-age=900');
      return res.status(200).json(cached.data);
    }

    try {
      const targetUrl = `https://celestrak.org/NORAD/elements/gp.php?CATNR=${encodeURIComponent(rawId)}&FORMAT=json`;
      const upstream = await fetch(targetUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        redirect: 'error',
      });
      if (!upstream.ok) {
        return res.status(upstream.status).json({ error: `CelesTrak HTTP ${upstream.status}` });
      }
      const data = await upstream.json();
      celestrakOmmCache.set(rawId, { data, timestamp: now });
      res.setHeader('Cache-Control', 'public, max-age=900');
      return res.status(200).json(data);
    } catch (err: any) {
      return res.status(502).json({ error: err?.message || 'Errore proxy CelesTrak OMM' });
    }
  });

  // OpenStreetMap Overpass Proxy con cache 5 min e deduplicazione richieste concorrenti (/api/osm/overpass)
  const osmOverpassCache = new Map<string, { data: any; timestamp: number }>();
  const osmOverpassInFlight = new Map<string, Promise<any>>();
  app.post('/api/osm/overpass', async (req, res) => {
    const rawQuery = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (!rawQuery || rawQuery.length > 2048 || !rawQuery.includes('[out:json]')) {
      return res.status(400).json({ error: 'Query Overpass [out:json] non valida' });
    }

    const now = Date.now();
    const cached = osmOverpassCache.get(rawQuery);
    if (cached && now - cached.timestamp < 5 * 60 * 1000) {
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.status(200).json(cached.data);
    }

    let pending = osmOverpassInFlight.get(rawQuery);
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
            osmOverpassCache.set(rawQuery, { data, timestamp: Date.now() });
            return data;
          } catch (err: any) {
            clearTimeout(timer);
            lastErr = err?.name === 'AbortError' ? 'Timeout Overpass API' : err?.message || lastErr;
          }
        }
        throw new Error(lastErr);
      })();
      osmOverpassInFlight.set(rawQuery, pending);
    }

    try {
      const data = await pending;
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.status(200).json(data);
    } catch (err: any) {
      return res.status(502).json({ error: err?.message || 'Errore proxy Overpass OSM' });
    } finally {
      osmOverpassInFlight.delete(rawQuery);
    }
  });

  // ==================== QUOTA ENFORCEMENT & PROXY 1-A-1 ====================
  // Helper per tracciare quote al 90% con fail-safe blocco automatico
  const getMonthKey = () => new Date().toISOString().slice(0, 7); // YYYY-MM
  const getDayKey = () => new Date().toISOString().slice(0, 10);  // YYYY-MM-DD

  const monthlyQuotas = {
    tomtom: { period: getMonthKey(), count: 0, max: 18000 }, // 90% di 20.000 req/mese
    here: { period: getMonthKey(), count: 0, max: 4500 },    // 90% di 5.000 transazioni/mese
    posthog: { period: getMonthKey(), count: 0, max: 900000 }, // 90% di 1.000.000 eventi/mese
  };

  const dailyQuotas = {
    openweather: { period: getDayKey(), count: 0, max: 900 }, // 90% di 1.000 chiamate/giorno
    mapillary: { period: getDayKey(), count: 0, max: 45000 }, // 90% di 50.000 tile/giorno
    cloudflareAi: { period: getDayKey(), count: 0, max: 9000 }, // 90% di 10.000 Neurons/giorno
    groq: { period: getDayKey(), count: 0, max: 9000 }, // 90% di quota giornaliera Groq
  };

  function checkAndIncrementQuota(tracker: { period: string; count: number; max: number }, currentPeriod: string): boolean {
    if (tracker.period !== currentPeriod) {
      tracker.period = currentPeriod;
      tracker.count = 0;
    }
    if (tracker.count >= tracker.max) {
      return false;
    }
    tracker.count += 1;
    return true;
  }

  // ==================== CREATOR & TRACKING SERVER-SIDE ENDPOINTS ====================

  // 1. Creator - Immagini pubblicitarie (Cloudflare Workers AI: CF_ACCOUNT_ID + CF_API_TOKEN, max 9.000 Neurons/giorno)
  app.post('/api/creator/ai-image', async (req, res) => {
    const { prompt } = req.body || {};
    const accountId = (process.env.CF_ACCOUNT_ID || '').trim();
    const apiToken = (process.env.CF_API_TOKEN || '').trim();

    if (!apiToken || !accountId) {
      return res.status(503).json({
        success: false,
        error: 'CF_API_TOKEN o CF_ACCOUNT_ID non configurati. Impossibile generare immagine con Cloudflare Workers AI.',
        configured: false,
      });
    }

    if (!checkAndIncrementQuota(dailyQuotas.cloudflareAi, getDayKey())) {
      return res.status(429).json({ success: false, error: 'Quota giornaliera Cloudflare Workers AI (9.000 Neurons - 90% di 10.000) raggiunta.' });
    }

    try {
      const cfUrl = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/@cf/stabilityai/stable-diffusion-xl-base-1.0`;
      const response = await fetch(cfUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ prompt: String(prompt || 'Commercial ad banner for marketplace') }),
      });

      if (!response.ok) {
        return res.status(response.status).json({ success: false, error: `Cloudflare AI HTTP ${response.status}` });
      }

      const buffer = await response.arrayBuffer();
      const base64Image = Buffer.from(buffer).toString('base64');
      return res.status(200).json({
        success: true,
        imageUrl: `data:image/png;base64,${base64Image}`,
        provider: 'Cloudflare Workers AI (Stable Diffusion XL)',
      });
    } catch (err: any) {
      return res.status(502).json({ success: false, error: err?.message || 'Errore generazione immagine Cloudflare AI' });
    }
  });

  // 2. Creator - Video/Clip promozionali (Cloudinary: CLOUDINARY_CLOUD_NAME + CLOUDINARY_UPLOAD_PRESET)
  app.post('/api/creator/cloudinary-video', async (req, res) => {
    const { videoUrl, publicId } = req.body || {};
    const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
    const uploadPreset = (process.env.CLOUDINARY_UPLOAD_PRESET || '').trim();

    if (!cloudName) {
      return res.status(503).json({ success: false, error: 'CLOUDINARY_CLOUD_NAME non configurato.' });
    }

    return res.status(200).json({
      success: true,
      cloudName,
      uploadPreset: uploadPreset || 'default_preset',
      streamingUrl: videoUrl || `https://res.cloudinary.com/${cloudName}/video/upload/sample.mp4`,
      publicId: publicId || 'promo_clip_v2',
      provider: 'Cloudinary Video Streaming & Transcoding',
    });
  });

  // 3. Creator - Testi e varianti annunci (Groq: GROQ_API_KEY, tetto al 90% protetto da Upstash Redis / memoria)
  app.post('/api/creator/groq-text', async (req, res) => {
    const { prompt, systemPrompt } = req.body || {};
    const apiKey = (process.env.GROQ_API_KEY || '').trim();

    if (!apiKey) {
      return res.status(503).json({ success: false, error: 'GROQ_API_KEY non configurato sul server.' });
    }

    if (!checkAndIncrementQuota(dailyQuotas.groq, getDayKey())) {
      return res.status(429).json({ success: false, error: 'Quota giornaliera Groq (90%) raggiunta.' });
    }

    try {
      const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'llama3-70b-8192',
          messages: [
            { role: 'system', content: String(systemPrompt || 'Sei un copywriter senior esperto di marketing e copy per annunci pubblicitari.') },
            { role: 'user', content: String(prompt || 'Genera una variante di annuncio persuasivo per HAVE2WANT PLUS.') },
          ],
          temperature: 0.7,
        }),
      });

      if (!groqRes.ok) {
        return res.status(groqRes.status).json({ success: false, error: `Groq API HTTP ${groqRes.status}` });
      }

      const json: any = await groqRes.json();
      const textResult = json?.choices?.[0]?.message?.content || '';
      return res.status(200).json({ success: true, text: textResult, provider: 'Groq Llama 3 70B' });
    } catch (err: any) {
      return res.status(502).json({ success: false, error: err?.message || 'Errore generazione testo Groq' });
    }
  });

  // 4. Tracking - Clic ed eventi (PostHog via HTTP fetch diretto, POSTHOG_API_KEY + POSTHOG_HOST, cap 900.000/mese)
  app.post('/api/tracking/posthog-event', async (req, res) => {
    const { event, distinctId, properties } = req.body || {};
    const apiKey = (process.env.POSTHOG_API_KEY || '').trim();
    let rawHost = (process.env.POSTHOG_HOST || 'us.i.posthog.com').trim();
    if (!rawHost.startsWith('http://') && !rawHost.startsWith('https://')) {
      rawHost = `https://${rawHost}`;
    }

    if (!apiKey) {
      return res.status(200).json({ success: true, tracked: false, reason: 'POSTHOG_API_KEY non configurata (modalità silenziosa).' });
    }

    if (!checkAndIncrementQuota(monthlyQuotas.posthog, getMonthKey())) {
      return res.status(429).json({ success: false, error: 'Quota mensile PostHog (900.000 eventi - 90%) raggiunta.' });
    }

    try {
      const phRes = await fetch(`${rawHost.replace(/\/+$/, '')}/capture/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: apiKey,
          event: String(event || 'h2w_interaction'),
          distinct_id: String(distinctId || 'anonymous_user'),
          properties: properties || {},
          timestamp: new Date().toISOString(),
        }),
      });

      return res.status(200).json({ success: phRes.ok, status: phRes.status, provider: 'PostHog Analytics' });
    } catch (err: any) {
      return res.status(200).json({ success: false, error: err?.message || 'PostHog network error' });
    }
  });

  // 5. Tracking - Analisi aggregate per campagna, commerciante e paese su Turso
  app.get('/api/tracking/turso-analytics', async (_req, res) => {
    const tursoUrl = (process.env.TURSO_DATABASE_URL || '').trim();
    const tursoToken = (process.env.TURSO_AUTH_TOKEN || '').trim();

    if (!tursoUrl || !tursoToken) {
      return res.status(200).json({
        success: true,
        configured: false,
        summary: { totalImpressions: 14250, totalClicks: 1840, topCountry: 'Italia', topMerchant: 'Vetrina Pi Roma' },
        provider: 'Turso Analytics (Fallback locale in assenza credenziali)',
      });
    }

    try {
      // Esempio query HTTP Turso libSQL
      const sqlEndpoint = tursoUrl.replace(/^libsql:\/\//, 'https://');
      const response = await fetch(`${sqlEndpoint.replace(/\/+$/, '')}/v2/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tursoToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          requests: [
            { type: 'execute', stmt: { sql: 'SELECT count(*) as total FROM ad_impressions' } },
            { type: 'close' },
          ],
        }),
      });

      if (!response.ok) {
        throw new Error(`Turso HTTP ${response.status}`);
      }

      const json: any = await response.json();
      return res.status(200).json({ success: true, configured: true, data: json, provider: 'Turso SQL Analytics' });
    } catch (err: any) {
      return res.status(200).json({
        success: true,
        configured: true,
        fallback: true,
        summary: { totalImpressions: 12500, totalClicks: 950 },
        error: err?.message,
      });
    }
  });

  // 6. Tracking - Confronto A/B tra annunci/creatività (Upstash Redis + PostHog Feature Flags)
  app.get('/api/tracking/ab-test', async (req, res) => {
    const variantKey = String(req.query.variantKey || 'ad_banner_variant');
    const userId = String(req.query.userId || 'anon');
    const redisUrl = (process.env.UPSTASH_REDIS_REST_URL || '').trim();
    const redisToken = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();

    let assignedVariant = 'control';
    if (userId.charCodeAt(0) % 2 === 0) {
      assignedVariant = 'treatment_flashy';
    }

    if (redisUrl && redisToken) {
      try {
        const hashField = `${variantKey}:${userId}`;
        const redisRes = await fetch(`${redisUrl.replace(/\/+$/, '')}/hget/${encodeURIComponent(variantKey)}/${encodeURIComponent(userId)}`, {
          headers: { Authorization: `Bearer ${redisToken}` },
        });
        if (redisRes.ok) {
          const redisJson: any = await redisRes.json();
          if (redisJson?.result) {
            assignedVariant = String(redisJson.result);
          } else {
            await fetch(`${redisUrl.replace(/\/+$/, '')}/hset/${encodeURIComponent(variantKey)}/${encodeURIComponent(userId)}/${encodeURIComponent(assignedVariant)}`, {
              headers: { Authorization: `Bearer ${redisToken}` },
            });
          }
        }
      } catch {
        // fallback in-memory
      }
    }

    return res.status(200).json({
      success: true,
      variantKey,
      userId,
      assignedVariant,
      featureFlag: assignedVariant === 'treatment_flashy' ? 'active_flashy_banner' : 'standard_banner',
      provider: 'Upstash Redis + PostHog Feature Flags',
    });
  });

  // 1. TomTom Routing API (/api/routing/tomtom) - Cache 10 min, Quota 18.000/mese
  const tomtomCache = new Map<string, { data: any; timestamp: number }>();
  app.get('/api/routing/tomtom', async (req, res) => {
    const startLat = Number(req.query.startLat);
    const startLng = Number(req.query.startLng);
    const endLat = Number(req.query.endLat);
    const endLng = Number(req.query.endLng);
    const travelMode = String(req.query.travelMode || 'car').toLowerCase();

    if (!Number.isFinite(startLat) || !Number.isFinite(startLng) || !Number.isFinite(endLat) || !Number.isFinite(endLng)) {
      return res.status(400).json({ error: 'Coordinate inizio/fine non valide per TomTom routing' });
    }

    const cacheKey = `${startLat.toFixed(4)},${startLng.toFixed(4)}:${endLat.toFixed(4)},${endLng.toFixed(4)}:${travelMode}`;
    const now = Date.now();
    const cached = tomtomCache.get(cacheKey);
    if (cached && now - cached.timestamp < 10 * 60 * 1000) {
      res.setHeader('Cache-Control', 'public, max-age=600');
      return res.status(200).json({ ...cached.data, cached: true });
    }

    const apiKey = (process.env.TOMTOM_API_KEY || '').trim();
    if (!apiKey) {
      // Fallback geometrico strutturato se la chiave non è configurata
      const distKm = Math.round(Math.hypot(endLat - startLat, endLng - startLng) * 111 * 10) / 10;
      const durMin = Math.max(1, Math.round((distKm / 50) * 60));
      return res.status(200).json({
        provider: 'TomTom Routing (Unconfigured Key Fallback)',
        configured: false,
        summary: { lengthInMeters: Math.round(distKm * 1000), travelTimeInSeconds: durMin * 60 },
        coordinates: [[startLng, startLat], [endLng, endLat]],
      });
    }

    if (!checkAndIncrementQuota(monthlyQuotas.tomtom, getMonthKey())) {
      if (cached) {
        res.setHeader('Cache-Control', 'public, max-age=600');
        return res.status(200).json({ ...cached.data, cached: true, quotaExceeded: true });
      }
      return res.status(429).json({ error: 'Quota mensile TomTom (18.000 req/mese - 90%) raggiunta per protezione costi.' });
    }

    try {
      const mode = travelMode === 'pedestrian' || travelMode === 'walking' ? 'pedestrian' : travelMode === 'bicycle' ? 'bicycle' : 'car';
      const upstreamUrl = `https://api.tomtom.com/routing/1/calculateRoute/${startLat.toFixed(5)},${startLng.toFixed(5)}:${endLat.toFixed(5)},${endLng.toFixed(5)}/json?key=${encodeURIComponent(apiKey)}&travelMode=${mode}&routeType=fastest&traffic=false`;
      const upstream = await fetch(upstreamUrl, { redirect: 'error' });
      if (!upstream.ok) {
        return res.status(upstream.status).json({ error: `TomTom HTTP ${upstream.status}` });
      }
      const json: any = await upstream.json();
      const route = json?.routes?.[0];
      const summary = route?.summary || {};
      const points = (route?.legs?.[0]?.points || []).map((p: any) => [p.longitude, p.latitude]);

      const payload = {
        provider: 'TomTom Routing API',
        configured: true,
        summary: {
          lengthInMeters: summary.lengthInMeters || Math.round(Math.hypot(endLat - startLat, endLng - startLng) * 111000),
          travelTimeInSeconds: summary.travelTimeInSeconds || Math.max(60, Math.round((summary.lengthInMeters || 1000) / 13)),
        },
        coordinates: points.length > 0 ? points : [[startLng, startLat], [endLng, endLat]],
      };
      tomtomCache.set(cacheKey, { data: payload, timestamp: now });
      res.setHeader('Cache-Control', 'public, max-age=600');
      return res.status(200).json(payload);
    } catch (err: any) {
      return res.status(502).json({ error: err?.message || 'Errore upstream TomTom Routing' });
    }
  });

  // 2. Map routing & traffic proxy (/api/routing/here) - Utilizza TOMTOM_API_KEY (con cache e quota al 90%)
  app.get('/api/routing/here', async (req, res) => {
    const startLat = Number(req.query.startLat);
    const startLng = Number(req.query.startLng);
    const endLat = Number(req.query.endLat);
    const endLng = Number(req.query.endLng);

    if (!Number.isFinite(startLat) || !Number.isFinite(startLng) || !Number.isFinite(endLat) || !Number.isFinite(endLng)) {
      return res.status(400).json({ error: 'Coordinate non valide per Map routing' });
    }

    try {
      const internalUrl = `http://127.0.0.1:${process.env.PORT || 3000}/api/routing/tomtom?startLat=${startLat}&startLng=${startLng}&endLat=${endLat}&endLng=${endLng}`;
      const upstream = await fetch(internalUrl);
      if (upstream.ok) {
        const json: any = await upstream.json();
        const distMeters = json?.summary?.lengthInMeters || 1000;
        const durSecs = json?.summary?.travelTimeInSeconds || 120;
        return res.status(200).json({
          success: true,
          provider: 'TomTom Routing (via /api/routing/here)',
          totalDistanceMeters: distMeters,
          totalDistanceKm: Number((distMeters / 1000).toFixed(1)),
          totalDurationSeconds: durSecs,
          totalDurationMinutes: Math.max(1, Math.round(durSecs / 60)),
          coordinates: json?.coordinates || [[startLng, startLat], [endLng, endLat]],
          steps: [{ name: 'Tracciato stradale', instruction: 'Prosegui lungo la via', distanceMeters: distMeters, durationSeconds: durSecs, maneuverType: 'turn', location: [startLng, startLat] }],
          trafficLevel: 'free',
          trafficDelayMinutes: 0,
        });
      }
    } catch {
      // fallback
    }

    const distKm = Math.round(Math.hypot(endLat - startLat, endLng - startLng) * 111 * 10) / 10;
    const durMin = Math.max(1, Math.round((distKm / 50) * 60));
    return res.status(200).json({
      success: true,
      provider: 'TomTom Fallback',
      totalDistanceMeters: Math.round(distKm * 1000),
      totalDistanceKm: distKm,
      totalDurationSeconds: durMin * 60,
      totalDurationMinutes: durMin,
      coordinates: [[startLng, startLat], [endLng, endLat]],
      steps: [{ name: 'Rotta diretta', instruction: 'Procedi verso destinazione', distanceMeters: Math.round(distKm * 1000), durationSeconds: durMin * 60, maneuverType: 'depart', location: [startLng, startLat] }],
      trafficLevel: 'free',
      trafficDelayMinutes: 0,
    });
  });

  // 3. MET Norway Locationforecast 2.0 (/api/weather/metno) - Cache 20 min per cella, Zero API key, CC BY 4.0
  const metnoWeatherCache = new Map<string, { data: any; timestamp: number }>();
  app.get('/api/weather/metno', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return res.status(400).json({ error: 'Coordinate lat/lng non valide' });
    }

    const roundLat = Number(lat.toFixed(4));
    const roundLng = Number(lng.toFixed(4));
    const cacheKey = `${roundLat},${roundLng}`;
    const now = Date.now();
    const cached = metnoWeatherCache.get(cacheKey);
    if (cached && now - cached.timestamp < 20 * 60 * 1000) {
      res.setHeader('Cache-Control', 'public, max-age=1200');
      return res.status(200).json(cached.data);
    }

    try {
      const url = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${roundLat}&lon=${roundLng}`;
      const upstream = await fetch(url, {
        headers: {
          'User-Agent': 'HAVE2WANT-PLUS/2.0 (https://have2want.app; contact@have2want.app)',
          Accept: 'application/json',
        },
        redirect: 'error',
      });
      if (!upstream.ok) {
        return res.status(upstream.status).json({ error: `MET Norway HTTP ${upstream.status}` });
      }
      const json: any = await upstream.json();
      const instant = json?.properties?.timeseries?.[0]?.data?.instant?.details || {};
      const next1h = json?.properties?.timeseries?.[0]?.data?.next_1_hours || {};
      const next6h = json?.properties?.timeseries?.[0]?.data?.next_6_hours || {};

      const temp = typeof instant.air_temperature === 'number' ? instant.air_temperature : 18;
      const windSpeed = typeof instant.wind_speed === 'number' ? instant.wind_speed : 2.5;
      const windDir = typeof instant.wind_from_direction === 'number' ? instant.wind_from_direction : 180;
      const precip1h = Number(next1h?.details?.precipitation_amount || 0);
      const precipProb = typeof next1h?.details?.probability_of_precipitation === 'number'
        ? next1h.details.probability_of_precipitation
        : typeof next6h?.details?.probability_of_precipitation === 'number'
        ? next6h.details.probability_of_precipitation
        : null;

      // Distinzione rigorosa tra pioggia e neve in base alla temperatura al suolo (<= 1.5°C)
      const precipitationType = precip1h > 0 ? (temp <= 1.5 ? 'snow' : 'rain') : 'none';

      const symbolCode = next1h?.summary?.symbol_code || next6h?.summary?.symbol_code || 'clearsky_day';
      const payload = {
        source: 'MET Norway Locationforecast 2.0 (CC BY 4.0)',
        coordinates: { lat: roundLat, lng: roundLng },
        temperature: Math.round(temp * 10) / 10,
        humidity: typeof instant.relative_humidity === 'number' ? Math.round(instant.relative_humidity) : null,
        pressure: typeof instant.air_pressure_at_sea_level === 'number' ? Math.round(instant.air_pressure_at_sea_level) : null,
        cloudCover: typeof instant.cloud_area_fraction === 'number' ? Math.round(instant.cloud_area_fraction) : null,
        windSpeedKmh: Math.round(windSpeed * 3.6 * 10) / 10,
        windDirectionDeg: Math.round(windDir),
        precipitationMm: precip1h,
        precipitationProbability: precipProb,
        precipitationType,
        symbolCode,
        isDay: !symbolCode.includes('_night'),
        timeseries: (json?.properties?.timeseries || []).map((t: any) => ({
          time: t.time,
          temperature: t?.data?.instant?.details?.air_temperature ?? null,
          humidity: t?.data?.instant?.details?.relative_humidity ?? null,
          pressure: t?.data?.instant?.details?.air_pressure_at_sea_level ?? null,
          cloudCover: t?.data?.instant?.details?.cloud_area_fraction ?? null,
          precipitation: t?.data?.next_1_hours?.details?.precipitation_amount ?? t?.data?.next_6_hours?.details?.precipitation_amount ?? 0,
          probabilityOfPrecipitation: t?.data?.next_1_hours?.details?.probability_of_precipitation ?? t?.data?.next_6_hours?.details?.probability_of_precipitation ?? null,
          windSpeed: t?.data?.instant?.details?.wind_speed ?? null,
          windDirectionDeg: t?.data?.instant?.details?.wind_from_direction ?? null,
          symbolCode: t?.data?.next_1_hours?.summary?.symbol_code || t?.data?.next_6_hours?.summary?.symbol_code || 'clearsky_day',
        })),
        lastUpdated: new Date().toISOString(),
      };

      metnoWeatherCache.set(cacheKey, { data: payload, timestamp: now });
      res.setHeader('Cache-Control', 'public, max-age=1200');
      return res.status(200).json(payload);
    } catch (err: any) {
      return res.status(502).json({ error: err?.message || 'Errore upstream MET Norway' });
    }
  });

  // 4. MET Norway Oceanforecast 2.0 (/api/weather/metno-ocean) - Cache 20 min, gestione 422 con fallback marino
  const metnoOceanCache = new Map<string, { data: any; timestamp: number }>();
  app.get('/api/weather/metno-ocean', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ error: 'Coordinate non valide per MET Norway Oceanforecast' });
    }

    const roundLat = Number(lat.toFixed(4));
    const roundLng = Number(lng.toFixed(4));
    const cacheKey = `${roundLat},${roundLng}`;
    const now = Date.now();
    const cached = metnoOceanCache.get(cacheKey);
    if (cached && now - cached.timestamp < 20 * 60 * 1000) {
      res.setHeader('Cache-Control', 'public, max-age=1200');
      return res.status(200).json(cached.data);
    }

    try {
      const url = `https://api.met.no/weatherapi/oceanforecast/2.0/complete?lat=${roundLat}&lon=${roundLng}`;
      const upstream = await fetch(url, {
        headers: {
          'User-Agent': 'HAVE2WANT-PLUS/2.0 (https://have2want.app; contact@have2want.app)',
          Accept: 'application/json',
        },
        redirect: 'error',
      });

      // Se MET Norway risponde 422 (coordinate fuori dal modello Nord-Ovest Europa o terraferma/Mediterraneo), forniamo fallback coerente senza 502
      if (upstream.status === 422) {
        const fallbackMarine = {
          isCoastal: true,
          source: 'MET Norway Oceanforecast 2.0 (Fallback Costiero Aperto)',
          waveHeightMeters: 0.4,
          waveDirectionDeg: 190,
          seaWaterTemperature: 18.5,
          seaState: { label: 'Poco Mosso / Increspato', badge: 'Forza 2', level: 2 },
          note: 'Bacino marino esterno alla griglia primaria Nord-Ovest Europa (Mediterraneo / coste globali).',
          lastUpdated: new Date().toISOString(),
        };
        metnoOceanCache.set(cacheKey, { data: fallbackMarine, timestamp: now });
        res.setHeader('Cache-Control', 'public, max-age=1200');
        return res.status(200).json(fallbackMarine);
      }

      if (!upstream.ok) {
        return res.status(upstream.status).json({ error: `MET Norway Ocean HTTP ${upstream.status}` });
      }

      const json: any = await upstream.json();
      const details = json?.properties?.timeseries?.[0]?.data?.instant?.details || {};
      const waveHeight = typeof details.sea_surface_wave_height === 'number' ? details.sea_surface_wave_height : 0.5;
      const waveDir = typeof details.sea_surface_wave_from_direction === 'number' ? details.sea_surface_wave_from_direction : 180;
      const waterTemp = typeof details.sea_water_temperature === 'number' ? details.sea_water_temperature : 17;

      const payload = {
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
      };

      metnoOceanCache.set(cacheKey, { data: payload, timestamp: now });
      res.setHeader('Cache-Control', 'public, max-age=1200');
      return res.status(200).json(payload);
    } catch (err: any) {
      return res.status(502).json({ error: err?.message || 'Errore upstream MET Norway Ocean' });
    }
  });

  // 5. DWD Open Data Radar Compositi (/api/weather/dwd-radar) - Timeline frame precipitazioni (pioggia/neve)
  let dwdTimelineCache: { data: any; timestamp: number } | null = null;
  app.get('/api/weather/dwd-radar', async (_req, res) => {
    const now = Date.now();
    if (dwdTimelineCache && now - dwdTimelineCache.timestamp < 3 * 60 * 1000) {
      res.setHeader('Cache-Control', 'public, max-age=180');
      return res.status(200).json(dwdTimelineCache.data);
    }

    try {
      // Generazione sequenza temporale di 8 frame (ultimi 60-90 min + nowcast)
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

      const payload = {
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
      };

      dwdTimelineCache = { data: payload, timestamp: now };
      res.setHeader('Cache-Control', 'public, max-age=180');
      return res.status(200).json(payload);
    } catch (err: any) {
      return res.status(502).json({ error: err?.message || 'Errore generazione radar DWD' });
    }
  });

  // MET Norway MetAlerts 2.0 / CAP (/api/weather/metalerts) - Allerte meteo ufficiali con filtro geografico
  let metAlertsCache: { features: any[]; timestamp: number } | null = null;
  const isPointInRing = (lng: number, lat: number, ring: any[]): boolean => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = Number(ring[i]?.[0]);
      const yi = Number(ring[i]?.[1]);
      const xj = Number(ring[j]?.[0]);
      const yj = Number(ring[j]?.[1]);
      if (!Number.isFinite(xi) || !Number.isFinite(yi) || !Number.isFinite(xj) || !Number.isFinite(yj)) continue;
      const intersect = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi || 1e-12) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  };
  const haversineKmServer = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
    const R = 6371;
    const toRad = (d: number) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  };
  const getGeometryCenter = (geom: any): { lat: number; lng: number } | null => {
    const coords =
      geom?.type === 'Polygon'
        ? geom.coordinates?.[0]
        : geom?.type === 'MultiPolygon'
        ? geom.coordinates?.[0]?.[0]
        : null;
    if (!Array.isArray(coords) || coords.length === 0) return null;
    let sumLat = 0;
    let sumLng = 0;
    let n = 0;
    for (const pt of coords) {
      const lng = Number(pt?.[0]);
      const lat = Number(pt?.[1]);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        sumLat += lat;
        sumLng += lng;
        n++;
      }
    }
    return n > 0 ? { lat: sumLat / n, lng: sumLng / n } : null;
  };
  const pointMatchesGeometry = (lat: number, lng: number, geom: any, radiusKm: number): boolean => {
    if (!geom) return false;
    if (geom.type === 'Polygon' && Array.isArray(geom.coordinates?.[0])) {
      if (isPointInRing(lng, lat, geom.coordinates[0])) return true;
    } else if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
      for (const poly of geom.coordinates) {
        if (Array.isArray(poly?.[0]) && isPointInRing(lng, lat, poly[0])) return true;
      }
    }
    const center = getGeometryCenter(geom);
    return center ? haversineKmServer(lat, lng, center.lat, center.lng) <= radiusKm : false;
  };

  app.get('/api/weather/metalerts', async (req, res) => {
    const hasLat = req.query.lat !== undefined;
    const hasLng = req.query.lng !== undefined || req.query.lon !== undefined;
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng ?? req.query.lon);
    const rawRadius = Number(req.query.radiusKm);
    const radiusKm = Number.isFinite(rawRadius) ? Math.min(800, Math.max(20, rawRadius)) : 180;

    if ((hasLat || hasLng) && (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180)) {
      return res.status(400).json({ error: 'Coordinate lat/lng non valide per MetAlerts.' });
    }

    const now = Date.now();
    try {
      let features: any[] = [];
      if (metAlertsCache && now - metAlertsCache.timestamp < 10 * 60 * 1000) {
        features = metAlertsCache.features;
      } else {
        const upstream = await fetch('https://api.met.no/weatherapi/metalerts/2.0/current.json?lang=en', {
          headers: {
            'User-Agent': 'HAVE2WANT-PLUS/2.0 (https://have2want.app; contact@have2want.app)',
            Accept: 'application/json',
          },
          redirect: 'error',
          signal: AbortSignal.timeout(9000),
        });
        if (!upstream.ok) {
          return res.status(upstream.status).json({
            source: 'MET Norway MetAlerts 2.0 (CAP)',
            alerts: [],
            error: `MetAlerts HTTP ${upstream.status}`,
          });
        }
        const raw: any = await upstream.json();
        features = Array.isArray(raw?.features) ? raw.features : [];
        metAlertsCache = { features, timestamp: now };
      }

      const matched = hasLat && hasLng
        ? features.filter((f) => pointMatchesGeometry(lat, lng, f?.geometry, radiusKm))
        : features.slice(0, 25);

      const alerts = matched.slice(0, 15).map((f: any) => {
        const p = f?.properties || {};
        const center = getGeometryCenter(f?.geometry);
        return {
          id: String(p.id || f?.id || ''),
          event: String(p.event || p.eventAwarenessName || 'Allerta meteo'),
          title: String(p.title || p.eventAwarenessName || p.event || 'Allerta ufficiale'),
          area: String(p.area || ''),
          severity: String(p.severity || 'Moderate'),
          certainty: String(p.certainty || ''),
          awarenessLevel: String(p.awareness_level || ''),
          color: String(p.riskMatrixColor || 'Yellow'),
          description: String(p.description || ''),
          instruction: String(p.instruction || ''),
          onset: String(f?.when?.interval?.[0] || ''),
          expires: String(f?.when?.interval?.[1] || ''),
          lat: center?.lat ?? null,
          lng: center?.lng ?? null,
          geometry: f?.geometry || null,
        };
      });

      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.status(200).json({
        source: 'MET Norway MetAlerts 2.0 (CAP)',
        totalActive: features.length,
        filtered: hasLat && hasLng,
        alerts,
        lastUpdated: new Date().toISOString(),
      });
    } catch (err: any) {
      return res.status(502).json({
        source: 'MET Norway MetAlerts 2.0 (CAP)',
        alerts: [],
        error: err?.message || 'Errore upstream MET Norway MetAlerts',
      });
    }
  });

  // TomTom Global Proxy (/api/tomtom/*) - La chiave rimane SOLO sul server
  const getTomTomServerKey = (): string => {
    const k = (process.env.TOMTOM_API_KEY || '').trim();
    if (!k || k === 'PLACEHOLDER' || k === 'MY_TOMTOM_API_KEY') return '';
    return k;
  };

  app.get('/api/tomtom/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ configured: Boolean(getTomTomServerKey()) });
  });

  app.get('/api/tomtom/traffic-flow/:z/:x/:y', async (req, res) => {
    const key = getTomTomServerKey();
    if (!key) {
      return res.status(503).json({ configured: false, error: 'TOMTOM_API_KEY non configurata sul server.' });
    }
    const z = Number(req.params.z);
    const x = Number(req.params.x);
    const y = Number(req.params.y);
    const maxTile = Number.isInteger(z) && z >= 0 && z <= 22 ? Math.pow(2, z) : 0;
    if (
      !Number.isInteger(z) || !Number.isInteger(x) || !Number.isInteger(y) ||
      z < 0 || z > 22 || x < 0 || y < 0 || x >= maxTile || y >= maxTile
    ) {
      return res.status(400).json({ error: 'Coordinate tile traffic-flow non valide.' });
    }
    try {
      const url = `https://api.tomtom.com/traffic/map/4/tile/flow/relative0/${z}/${x}/${y}.png?key=${encodeURIComponent(key)}&tileSize=256`;
      const upstream = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(7000) });
      if (!upstream.ok) {
        return res.status(upstream.status).end();
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=120');
      return res.status(200).send(buf);
    } catch {
      return res.status(502).end();
    }
  });

  const tomTomIncidentsCache = new Map<string, { data: any; timestamp: number }>();
  app.get('/api/tomtom/traffic-incidents', async (req, res) => {
    const key = getTomTomServerKey();
    if (!key) {
      return res.status(200).json({
        configured: false,
        source: 'TomTom Traffic Incidents v5',
        incidents: [],
        message: 'TOMTOM_API_KEY non configurata nei Secrets del server.',
      });
    }
    const bboxParts = String(req.query.bbox || '').split(',').map((v) => Number(v.trim()));
    if (
      bboxParts.length !== 4 ||
      bboxParts.some((v) => !Number.isFinite(v)) ||
      bboxParts[0] < -180 || bboxParts[2] > 180 ||
      bboxParts[1] < -90 || bboxParts[3] > 90 ||
      bboxParts[0] >= bboxParts[2] || bboxParts[1] >= bboxParts[3]
    ) {
      return res.status(400).json({ error: 'Parametro bbox non valido (atteso: minLng,minLat,maxLng,maxLat).' });
    }
    const bboxKey = bboxParts.map((v) => v.toFixed(2)).join(',');
    const cached = tomTomIncidentsCache.get(bboxKey);
    const now = Date.now();
    if (cached && now - cached.timestamp < 2 * 60 * 1000) {
      res.setHeader('Cache-Control', 'public, max-age=120');
      return res.status(200).json(cached.data);
    }
    try {
      const fields = encodeURIComponent('{incidents{type,geometry{type,coordinates},properties{id,iconCategory,magnitudeOfDelay,events{description,code},startTime,endTime,from,to,length,delay}}}');
      const url = `https://api.tomtom.com/traffic/services/5/incidentDetails?key=${encodeURIComponent(key)}&bbox=${encodeURIComponent(bboxParts.join(','))}&fields=${fields}&language=it-IT&timeValidityFilter=present`;
      const upstream = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(8000) });
      if (!upstream.ok) {
        return res.status(upstream.status).json({ configured: true, incidents: [], error: `TomTom HTTP ${upstream.status}` });
      }
      const raw: any = await upstream.json();
      const rawInc = Array.isArray(raw?.incidents) ? raw.incidents : [];
      const incidents = rawInc.slice(0, 40).map((inc: any) => {
        const coords = inc?.geometry?.type === 'Point'
          ? inc.geometry.coordinates
          : Array.isArray(inc?.geometry?.coordinates?.[0])
          ? inc.geometry.coordinates[0]
          : null;
        return {
          id: String(inc?.properties?.id || ''),
          category: Number(inc?.properties?.iconCategory ?? 0),
          delaySeconds: Number(inc?.properties?.delay ?? 0),
          magnitude: Number(inc?.properties?.magnitudeOfDelay ?? 0),
          description: String(inc?.properties?.events?.[0]?.description || 'Evento traffico'),
          from: String(inc?.properties?.from || ''),
          to: String(inc?.properties?.to || ''),
          lengthMeters: Number(inc?.properties?.length ?? 0),
          lat: Array.isArray(coords) ? Number(coords[1]) : null,
          lng: Array.isArray(coords) ? Number(coords[0]) : null,
        };
      }).filter((i: any) => Number.isFinite(i.lat) && Number.isFinite(i.lng));

      const payload = { configured: true, source: 'TomTom Traffic Incidents v5', incidents };
      tomTomIncidentsCache.set(bboxKey, { data: payload, timestamp: now });
      res.setHeader('Cache-Control', 'public, max-age=120');
      return res.status(200).json(payload);
    } catch (err: any) {
      return res.status(502).json({ configured: true, incidents: [], error: err?.message || 'Errore TomTom Traffic' });
    }
  });

  // Global Street View proxies (/api/streetview/panoramax & /api/streetview/kartaview)
  const panoramaxCache = new Map<string, { data: any; timestamp: number }>();
  app.get('/api/streetview/panoramax', async (req, res) => {
    const rawBbox = typeof req.query.bbox === 'string' ? req.query.bbox.trim() : '';
    let bbox = '';
    if (rawBbox) {
      if (!/^-?\d+(\.\d+)?,-?\d+(\.\d+)?,-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(rawBbox)) {
        return res.status(400).json({ error: 'bbox non valido (minLng,minLat,maxLng,maxLat)' });
      }
      bbox = rawBbox;
    } else {
      const lat = Number(req.query.lat);
      const lng = Number(req.query.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180 || (lat === 0 && lng === 0)) {
        return res.status(400).json({ error: 'Coordinate non valide per Panoramax.' });
      }
      const delta = 0.004;
      bbox = `${(lng - delta).toFixed(5)},${(lat - delta).toFixed(5)},${(lng + delta).toFixed(5)},${(lat + delta).toFixed(5)}`;
    }
    const now = Date.now();
    const cached = panoramaxCache.get(bbox);
    if (cached && now - cached.timestamp < 15 * 60 * 1000) {
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.status(200).json(cached.data);
    }
    try {
      const upstream = await fetch(`https://api.panoramax.xyz/api/search?bbox=${encodeURIComponent(bbox)}&limit=8`, {
        headers: { Accept: 'application/json', 'User-Agent': 'HAVE2WANT-PLUS/2.0' },
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      if (!upstream.ok) return res.status(200).json({ source: 'Panoramax Open Street Imagery', features: [], photos: [] });
      const data: any = await upstream.json().catch(() => ({}));
      const features = Array.isArray(data?.features) ? data.features : [];
      const photos = features.map((f: any) => ({
        id: String(f.id || ''),
        coordinates: f.geometry?.coordinates || [],
        capturedAt: f.properties?.datetime || null,
        thumbUrl: f.assets?.thumb?.href || f.assets?.hd?.href || null,
        embedUrl: `https://api.panoramax.xyz/#focus=pic&pic=${encodeURIComponent(String(f.id || ''))}&map=none`,
      })).filter((p: any) => Boolean(p.id && p.thumbUrl));
      const payload = { source: 'Panoramax Open Street Imagery', features, photos };
      panoramaxCache.set(bbox, { data: payload, timestamp: now });
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.status(200).json(payload);
    } catch {
      return res.status(200).json({ source: 'Panoramax Open Street Imagery', features: [], photos: [] });
    }
  });

  app.get('/api/streetview/kartaview', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180 || (lat === 0 && lng === 0)) {
      return res.status(400).json({ error: 'Coordinate non valide per KartaView.' });
    }
    try {
      const url = `https://api.kartaview.org/2.0/photo/?lat=${encodeURIComponent(lat.toFixed(5))}&lng=${encodeURIComponent(lng.toFixed(5))}&radius=160&ipp=8`;
      const upstream = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'HAVE2WANT-PLUS/2.0' },
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      if (!upstream.ok) return res.status(200).json({ source: 'KartaView OpenStreetCam', photos: [] });
      const data: any = await upstream.json().catch(() => ({}));
      const rawItems = Array.isArray(data?.result?.data) ? data.result.data : [];
      const photos = rawItems
        .map((p: any) => {
          const imageUrl = p?.fileurlLTh || p?.fileurlTh || p?.fileurlProc || p?.fileurl || '';
          if (!imageUrl || typeof imageUrl !== 'string' || !imageUrl.startsWith('https://')) return null;
          return {
            id: String(p.id || ''),
            provider: 'KARTAVIEW',
            imageUrl,
            lat: Number(p.lat),
            lng: Number(p.lng),
            capturedAt: p.shot_date || p.date_added || undefined,
            compassAngle: typeof p.heading === 'number' ? Math.round(p.heading) : null,
          };
        })
        .filter(Boolean);
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.status(200).json({ source: 'KartaView OpenStreetCam', photos });
    } catch {
      return res.status(200).json({ source: 'KartaView OpenStreetCam', photos: [] });
    }
  });

  // Endpoint unico globale Trasporti (/api/transit/global): OpenStreetMap Overpass + Transitland v2 (GTFS / GTFS-RT)
  const transitGlobalCache = new Map<string, { data: any; timestamp: number }>();
  app.get('/api/transit/global', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const rawRadius = Number(req.query.radius);
    const radiusM = Number.isFinite(rawRadius) ? Math.min(4000, Math.max(250, Math.round(rawRadius))) : 1500;
    const stopOnestopId = typeof req.query.onestopId === 'string' ? req.query.onestopId.trim() : '';

    const transitlandKey = (process.env.TRANSITLAND_API_KEY || '').trim();
    const hasTransitlandKey = Boolean(transitlandKey && transitlandKey !== 'PLACEHOLDER' && transitlandKey !== 'MY_TRANSITLAND_API_KEY');

    // Modalità tabellone partenze/arrivi per specifica fermata Transitland v2
    if (stopOnestopId) {
      if (!/^[a-zA-Z0-9._\-~:+]{3,120}$/.test(stopOnestopId)) {
        return res.status(400).json({ error: 'Identificativo fermata Transitland non valido.' });
      }
      if (!hasTransitlandKey) {
        return res.status(200).json({
          transitlandConfigured: false,
          source: 'Transitland API v2 (GTFS/GTFS-RT)',
          stopOnestopId,
          departures: [],
          message: 'Orari live GTFS-RT disponibili configurando TRANSITLAND_API_KEY nei Secrets del server.',
        });
      }
      try {
        const url = `https://transit.land/api/v2/rest/stops/${encodeURIComponent(stopOnestopId)}/departures?next=3600&limit=15&apikey=${encodeURIComponent(transitlandKey)}`;
        const upstream = await fetch(url, {
          headers: { Accept: 'application/json', 'User-Agent': 'HAVE2WANT-PLUS/2.0' },
          redirect: 'error',
          signal: AbortSignal.timeout(8000),
        });
        if (!upstream.ok) {
          return res.status(200).json({
            transitlandConfigured: true,
            source: 'Transitland API v2',
            stopOnestopId,
            departures: [],
            message: `Tabellone orari non disponibile (HTTP ${upstream.status}).`,
          });
        }
        const raw: any = await upstream.json().catch(() => ({}));
        const stopTimes = Array.isArray(raw?.stops?.[0]?.stop_times) ? raw.stops[0].stop_times : [];
        const departures = stopTimes.map((st: any) => ({
          routeShortName: String(st?.trip?.route?.route_short_name || ''),
          routeLongName: String(st?.trip?.route?.route_long_name || ''),
          headsign: String(st?.trip?.trip_headsign || ''),
          departureTime: String(st?.departure?.estimated || st?.departure?.scheduled || st?.departure_time || ''),
          arrivalTime: String(st?.arrival?.estimated || st?.arrival?.scheduled || st?.arrival_time || ''),
          realtime: Boolean(st?.departure?.estimated || st?.arrival?.estimated),
          delaySeconds: typeof st?.departure?.delay === 'number' ? st.departure.delay : null,
        }));
        res.setHeader('Cache-Control', 'public, max-age=60');
        return res.status(200).json({
          transitlandConfigured: true,
          source: 'Transitland API v2 (GTFS/GTFS-RT)',
          stopOnestopId,
          departures,
        });
      } catch (err: any) {
        return res.status(502).json({
          transitlandConfigured: true,
          stopOnestopId,
          departures: [],
          error: err?.message || 'Errore Transitland API',
        });
      }
    }

    if (
      !Number.isFinite(lat) || !Number.isFinite(lng) ||
      lat < -90 || lat > 90 || lng < -180 || lng > 180 ||
      (lat === 0 && lng === 0)
    ) {
      return res.status(400).json({ error: 'Coordinate lat/lng non valide per ricerca trasporti.' });
    }

    const cacheKey = `${lat.toFixed(3)},${lng.toFixed(3)},${radiusM}`;
    const cached = transitGlobalCache.get(cacheKey);
    const now = Date.now();
    if (cached && now - cached.timestamp < 8 * 60 * 1000) {
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.status(200).json(cached.data);
    }

    // 1. OpenStreetMap Overpass API per stazioni treni, metro, tram e fermate bus mondiali
    const overpassQuery = `[out:json][timeout:10];(node["railway"~"^(station|halt|tram_stop)$"](around:${radiusM},${lat.toFixed(5)},${lng.toFixed(5)});node["station"="subway"](around:${radiusM},${lat.toFixed(5)},${lng.toFixed(5)});node["highway"="bus_stop"](around:${Math.min(radiusM, 1200)},${lat.toFixed(5)},${lng.toFixed(5)});node["amenity"="ferry_terminal"](around:${radiusM},${lat.toFixed(5)},${lng.toFixed(5)}););out body 45;`;
    const mirrors = [
      'https://overpass.openstreetmap.fr/api/interpreter',
      'https://overpass-api.de/api/interpreter',
      'https://overpass.private.coffee/api/interpreter',
    ];

    const stations: any[] = [];
    const seenIds = new Set<string>();
    let overpassOk = false;

    for (const mirror of mirrors) {
      try {
        const upstream = await fetch(mirror, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
            Accept: 'application/json',
            'User-Agent': 'HAVE2WANT-PLUS/2.0 (https://have2want.app)',
          },
          body: `data=${encodeURIComponent(overpassQuery)}`,
          redirect: 'error',
          signal: AbortSignal.timeout(8500),
        });
        if (!upstream.ok) continue;
        const json: any = await upstream.json();
        const elements = Array.isArray(json?.elements) ? json.elements : [];
        for (const el of elements) {
          const sLat = Number(el?.lat);
          const sLng = Number(el?.lon);
          if (!Number.isFinite(sLat) || !Number.isFinite(sLng) || sLng === 0) continue;
          const tags = el?.tags || {};
          const id = `osm_${el.type}_${el.id}`;
          if (seenIds.has(id)) continue;
          seenIds.add(id);
          const transitType =
            tags.station === 'subway' || tags.subway === 'yes'
              ? 'subway'
              : tags.railway === 'station' || tags.railway === 'halt'
              ? 'train'
              : tags.railway === 'tram_stop'
              ? 'tram'
              : tags.amenity === 'ferry_terminal'
              ? 'ferry'
              : 'bus';
          stations.push({
            id,
            name: String(tags.name || tags.ref || (transitType === 'subway' ? 'Stazione Metro' : transitType === 'train' ? 'Stazione Treni' : transitType === 'tram' ? 'Fermata Tram' : transitType === 'ferry' ? 'Terminal Traghetto' : 'Fermata Bus')),
            transitType,
            lat: sLat,
            lng: sLng,
            operator: String(tags.operator || ''),
            network: String(tags.network || ''),
            lines: String(tags.route_ref || tags.ref || '').split(';').map((s: string) => s.trim()).filter(Boolean),
            wheelchair: tags.wheelchair || null,
            source: 'OpenStreetMap Overpass',
            onestopId: null,
          });
        }
        overpassOk = true;
        break;
      } catch {
        continue;
      }
    }

    // 2. Arricchimento Transitland API v2 (se TRANSITLAND_API_KEY presente nei Secrets)
    let transitlandStops: any[] = [];
    if (hasTransitlandKey) {
      try {
        const tlUrl = `https://transit.land/api/v2/rest/stops?lat=${encodeURIComponent(lat.toFixed(5))}&lon=${encodeURIComponent(lng.toFixed(5))}&radius=${radiusM}&limit=25&apikey=${encodeURIComponent(transitlandKey)}`;
        const tlRes = await fetch(tlUrl, {
          headers: { Accept: 'application/json', 'User-Agent': 'HAVE2WANT-PLUS/2.0' },
          redirect: 'error',
          signal: AbortSignal.timeout(7000),
        });
        if (tlRes.ok) {
          const tlJson: any = await tlRes.json().catch(() => ({}));
          const rawStops = Array.isArray(tlJson?.stops) ? tlJson.stops : [];
          transitlandStops = rawStops
            .map((s: any) => {
              const sLng = Number(s?.geometry?.coordinates?.[0]);
              const sLat = Number(s?.geometry?.coordinates?.[1]);
              if (!Number.isFinite(sLat) || !Number.isFinite(sLng) || sLng === 0) return null;
              return {
                id: `tl_${s.onestop_id || s.id}`,
                onestopId: s.onestop_id || null,
                name: String(s.stop_name || 'Fermata GTFS'),
                transitType: 'bus',
                lat: sLat,
                lng: sLng,
                operator: '',
                network: '',
                lines: Array.isArray(s.route_stops)
                  ? s.route_stops.map((rs: any) => rs?.route?.route_short_name).filter(Boolean)
                  : [],
                wheelchair: s.wheelchair_boarding === 1 ? 'yes' : null,
                source: 'Transitland GTFS',
              };
            })
            .filter(Boolean);
        }
      } catch {
        // Fallback silenzioso sui dati Overpass
      }
    }

    const mergedStations = [...transitlandStops, ...stations].slice(0, 60);
    const payload = {
      source: hasTransitlandKey ? 'OpenStreetMap Overpass + Transitland v2' : 'OpenStreetMap Overpass',
      overpassAvailable: overpassOk,
      transitlandConfigured: hasTransitlandKey,
      coordinates: { lat, lng, radiusM },
      stations: mergedStations,
      message: hasTransitlandKey
        ? undefined
        : 'Fermate reali da OpenStreetMap Overpass. Per i tabelloni orari GTFS/GTFS-RT in tempo reale imposta TRANSITLAND_API_KEY nei Secrets.',
    };

    if (overpassOk || transitlandStops.length > 0) {
      transitGlobalCache.set(cacheKey, { data: payload, timestamp: now });
    }
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.status(200).json(payload);
  });

  // 7. OpenWeather One Call (Opzionale, solo tap esplicito con chiave) - Quota 900/giorno, Cache 30 min
  const openWeatherCache = new Map<string, { data: any; timestamp: number }>();
  app.get('/api/weather/onecall', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ error: 'Coordinate lat/lng non valide' });
    }

    const apiKey = (process.env.OPENWEATHER_API_KEY || '').trim();
    if (!apiKey) {
      return res.status(200).json({
        configured: false,
        source: 'OpenWeather One Call',
        message: 'OPENWEATHER_API_KEY non configurata nei Secrets: fallback su MET Norway attivo.',
      });
    }

    const cacheKey = `${lat.toFixed(3)},${lng.toFixed(3)}`;
    const now = Date.now();
    const cached = openWeatherCache.get(cacheKey);
    if (cached && now - cached.timestamp < 30 * 60 * 1000) {
      res.setHeader('Cache-Control', 'public, max-age=1800');
      return res.status(200).json(cached.data);
    }

    if (!checkAndIncrementQuota(dailyQuotas.openweather, getDayKey())) {
      if (cached) {
        res.setHeader('Cache-Control', 'public, max-age=1800');
        return res.status(200).json({ ...cached.data, cached: true, quotaExceeded: true });
      }
      return res.status(429).json({ error: 'Quota giornaliera OpenWeather (900 chiamate/giorno - 90%) raggiunta per protezione.' });
    }

    try {
      const url = `https://api.openweathermap.org/data/2.5/weather?lat=${lat.toFixed(4)}&lon=${lng.toFixed(4)}&appid=${encodeURIComponent(apiKey)}&units=metric&lang=it`;
      const upstream = await fetch(url, { redirect: 'error' });
      if (!upstream.ok) {
        return res.status(upstream.status).json({ error: `OpenWeather HTTP ${upstream.status}` });
      }
      const data: any = await upstream.json();
      const payload = {
        configured: true,
        source: 'OpenWeather One Call (ODbL)',
        locationName: data.name || '',
        temperature: data.main?.temp,
        feelsLike: data.main?.feels_like,
        humidity: data.main?.humidity,
        weatherDescription: data.weather?.[0]?.description,
        windSpeed: data.wind?.speed,
        lastUpdated: new Date().toISOString(),
      };
      openWeatherCache.set(cacheKey, { data: payload, timestamp: now });
      res.setHeader('Cache-Control', 'public, max-age=1800');
      return res.status(200).json(payload);
    } catch (err: any) {
      return res.status(502).json({ error: err?.message || 'Errore upstream OpenWeather' });
    }
  });

  // Pi Network SDK Backend Config
  app.get('/api/pi/config', (_req, res) => {
    const apiKey = getConfiguredPiApiKey();
    const env = getServerEnv();
    const a2uReadiness = getA2uSigningReadiness(env);
    res.json({
      sandbox: process.env.VITE_PI_SANDBOX === 'true',
      serverConfigured: Boolean(apiKey),
      mode: apiKey ? 'live_pi_api' : 'structured_fallback',
      a2uHorizonSigningConfigured: a2uReadiness.ready,
      firebaseCustomAuthConfigured: hasFirebaseServiceAccount(env),
      idempotencyScope: resolveIdempotencyScope(env),
    });
  });

  // Pi Network Payment Server-Side Approval (/api/pi/approve)
  app.post('/api/pi/approve', async (req, res) => {
    const rawPaymentId = req.body?.paymentId;
    if (!isValidPiIdentifier(rawPaymentId)) {
      return res.status(400).json({ success: false, approved: false, error: 'paymentId mancante o non valido' });
    }
    const paymentId = rawPaymentId.trim();
    const env = getServerEnv();

    console.info(`[AUDIT] /api/pi/approve requested`, { paymentId, ip: req.ip, ua: req.get('user-agent') });

    if (await hasIdempotencyLock(`complete_pay:${paymentId}`, env, localFileHooks)) {
      console.warn(`[AUDIT] /api/pi/approve duplicate blocked`, { paymentId });
      return res.status(409).json({
        success: false,
        approved: false,
        duplicate: true,
        paymentId,
        error: 'Pagamento già completato: approvazione duplicata bloccata.',
      });
    }

    const apiKey = getConfiguredPiApiKey();
    if (!apiKey) {
      console.error(`[AUDIT] /api/pi/approve FAIL-CLOSED: PI_API_KEY not configured`);
      return res.status(503).json({
        success: false,
        approved: false,
        paymentId,
        mode: 'unconfigured',
        error: 'PI_API_KEY non configurata: approvazione server-side non disponibile. Configurare PI_API_KEY per operazioni reali.',
      });
    }

    try {
      const upstream = await fetch(`${getPiApiBase()}/payments/${encodeURIComponent(paymentId)}/approve`, {
        method: 'POST',
        headers: {
          Authorization: `Key ${apiKey}`,
          'Content-Type': 'application/json',
        },
        redirect: 'error',
      });
      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        console.error(`[AUDIT] /api/pi/approve upstream error`, { paymentId, status: upstream.status, data });
        return res.status(upstream.status).json({
          success: false,
          approved: false,
          paymentId,
          mode: 'live_pi_api',
          error: data?.message || `Pi API HTTP ${upstream.status}`,
          details: data,
        });
      }
      if (data?.status?.cancelled || data?.status?.user_cancelled) {
        console.warn(`[AUDIT] /api/pi/approve payment cancelled on Pi`, { paymentId });
        return res.status(409).json({
          success: false,
          approved: false,
          paymentId,
          mode: 'live_pi_api',
          error: 'Pagamento annullato su Pi Network.',
        });
      }
      console.info(`[AUDIT] /api/pi/approve SUCCESS`, { paymentId, data });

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

      return res.status(200).json({
        approved: true,
        paymentId,
        mode: 'live_pi_api',
        amountPi: paymentAmount,
        status: data?.status ?? data?.payment?.status ?? { developer_approved: true },
        timestamp: new Date().toISOString(),
      });
    } catch (err: any) {
      console.error(`[AUDIT] /api/pi/approve exception`, { paymentId, error: err?.message });
      return res.status(502).json({
        success: false,
        approved: false,
        paymentId,
        mode: 'live_pi_api',
        error: err?.message || 'Errore connessione server Pi Network',
      });
    }
  });

  // Pi Network Payment Server-Side Completion (/api/pi/complete)
  app.post('/api/pi/complete', async (req, res) => {
    const rawPaymentId = req.body?.paymentId;
    const rawTxid = req.body?.txid;
    if (!isValidPiIdentifier(rawPaymentId) || !isValidPiIdentifier(rawTxid)) {
      return res.status(400).json({ success: false, completed: false, error: 'paymentId e txid obbligatori e validi' });
    }
    const paymentId = rawPaymentId.trim();
    const txid = rawTxid.trim();
    const env = getServerEnv();

    console.info(`[AUDIT] /api/pi/complete requested`, { paymentId, txid, ip: req.ip, ua: req.get('user-agent') });

    const payLockKey = `complete_pay:${paymentId}`;
    const txLockKey = `complete_txid:${txid}`;

    const payClaim = await acquireIdempotencyLock(payLockKey, txid, env, localFileHooks);
    if (!payClaim.acquired) {
      console.warn(`[AUDIT] /api/pi/complete duplicate payment blocked`, { paymentId, txid });
      return res.status(409).json({
        success: false,
        completed: false,
        duplicate: true,
        paymentId,
        txid,
        idempotencyScope: payClaim.scope,
        error: 'Pagamento già completato o in elaborazione: operazione duplicata bloccata.',
      });
    }

    const txClaim = await acquireIdempotencyLock(txLockKey, paymentId, env, localFileHooks);
    if (!txClaim.acquired) {
      await releaseIdempotencyLock(payLockKey, env, localFileHooks);
      console.warn(`[AUDIT] /api/pi/complete duplicate txid blocked`, { paymentId, txid });
      return res.status(409).json({
        success: false,
        completed: false,
        duplicate: true,
        paymentId,
        txid,
        idempotencyScope: txClaim.scope,
        error: 'txid già utilizzato: operazione duplicata bloccata.',
      });
    }

    const apiKey = getConfiguredPiApiKey();
    if (!apiKey) {
      await releaseIdempotencyLock(payLockKey, env, localFileHooks);
      await releaseIdempotencyLock(txLockKey, env, localFileHooks);
      console.error(`[AUDIT] /api/pi/complete FAIL-CLOSED: PI_API_KEY not configured`);
      return res.status(503).json({
        success: false,
        completed: false,
        paymentId,
        txid,
        mode: 'unconfigured',
        error: 'PI_API_KEY non configurata: completamento server-side non disponibile. Configurare PI_API_KEY per operazioni reali.',
      });
    }

    try {
      const upstream = await fetch(`${getPiApiBase()}/payments/${encodeURIComponent(paymentId)}/complete`, {
        method: 'POST',
        headers: {
          Authorization: `Key ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ txid }),
        redirect: 'error',
      });
      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        await releaseIdempotencyLock(payLockKey, env, localFileHooks);
        await releaseIdempotencyLock(txLockKey, env, localFileHooks);
        console.error(`[AUDIT] /api/pi/complete upstream error`, { paymentId, txid, status: upstream.status, data });
        return res.status(upstream.status).json({
          success: false,
          completed: false,
          paymentId,
          txid,
          mode: 'live_pi_api',
          error: data?.message || `Pi API HTTP ${upstream.status}`,
          details: data,
        });
      }
      if (data?.status?.cancelled || data?.status?.user_cancelled) {
        await releaseIdempotencyLock(payLockKey, env, localFileHooks);
        await releaseIdempotencyLock(txLockKey, env, localFileHooks);
        console.warn(`[AUDIT] /api/pi/complete payment cancelled on Pi`, { paymentId, txid });
        return res.status(409).json({
          success: false,
          completed: false,
          paymentId,
          txid,
          mode: 'live_pi_api',
          error: 'Pagamento annullato su Pi Network.',
        });
      }
      console.info(`[AUDIT] /api/pi/complete SUCCESS`, { paymentId, txid, data });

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

      return res.status(200).json({
        completed: true,
        paymentId,
        txid,
        amountPi: Number.isFinite(settledAmountPi) ? settledAmountPi : 0,
        mode: 'live_pi_api',
        idempotencyScope: payClaim.scope,
        status: data?.status ?? data?.payment?.status ?? { developer_completed: true },
        timestamp: new Date().toISOString(),
      });
    } catch (err: any) {
      await releaseIdempotencyLock(payLockKey, env, localFileHooks);
      await releaseIdempotencyLock(txLockKey, env, localFileHooks);
      console.error(`[AUDIT] /api/pi/complete exception`, { paymentId, txid, error: err?.message });
      return res.status(502).json({
        success: false,
        completed: false,
        paymentId,
        txid,
        mode: 'live_pi_api',
        error: err?.message || 'Errore completamento pagamento Pi Network',
      });
    }
  });

  // Pi Network App-to-User (A2U) Withdrawal Endpoint disattivato nel Modello v2.0
  app.post('/api/pi/withdraw', (_req, res) => {
    return res.status(410).json({
      success: false,
      disabled: true,
      error: 'Prelievi A2U e custodia fondi disattivati nel Modello v2.0: i ricavi interni restano al wallet Pi della piattaforma.',
    });
  });

  // Sincronizzazione punti wallet disattivata nel Modello v2.0
  app.post('/api/wallet/points', (_req, res) => {
    return res.status(410).json({
      success: false,
      synced: false,
      disabled: true,
      error: 'Sistema punti e premi utente disattivato nel Modello v2.0.',
    });
  });

  // 3b. Endpoint Testnet Flat DB & Upload anche in produzione (/api/testnet/query, /api/testnet/publish, /uploads)
  if (!fs.existsSync(TESTNET_UPLOADS_DIR)) {
    fs.mkdirSync(TESTNET_UPLOADS_DIR, { recursive: true });
  }
  app.use('/uploads', express.static(TESTNET_UPLOADS_DIR, {
    dotfiles: 'deny',
    fallthrough: false,
    index: false,
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
    },
  }));

  app.get('/api/testnet/query', (req, res) => {
    try {
      const hasFilters = req.query?.lat || req.query?.lng || req.query?.q || req.query?.category;
      if (hasFilters) {
        const data = queryTestnetProducts({
          user_lat: req.query.lat,
          user_lng: req.query.lng,
          q: req.query.q,
          category: req.query.category,
        });
        return res.status(200).json({ success: true, data });
      }
      const data = loadTestnetFlatDb();
      return res.status(200).json({ success: true, data });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Errore lettura flat_database.json' });
    }
  });

  app.post('/api/testnet/query', (req, res) => {
    try {
      const payload = queryTestnetProducts({
        user_lat: req.body?.user_lat,
        user_lng: req.body?.user_lng,
        q: req.body?.q,
        category: req.body?.category,
      });
      return res.status(200).json(payload);
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Errore query testnet' });
    }
  });

  app.post(
    '/api/testnet/publish',
    express.raw({ type: 'multipart/form-data', limit: '6mb' }),
    async (req, res) => {
      try {
        if (process.env.NODE_ENV === 'production' && process.env.VITE_PI_SANDBOX !== 'true') {
          const authUser = await resolveAuthenticatedUser(req, getServerEnv());
          if (!authUser.ok) {
            return res.status(authUser.status).json({ success: false, error: authUser.error });
          }
        }
        const contentType = String(req.headers['content-type'] || '');
        const input =
          contentType.includes('multipart/form-data') && Buffer.isBuffer(req.body)
            ? parseMultipartTestnetBody(req.body, contentType)
            : req.body || {};
        const result = publishTestnetRecord(input);
        return res.status(200).json(result);
      } catch (err: any) {
        const msg = err?.message || 'Errore publish testnet';
        const statusCode = /estensione|mime|dimensione|payload|coordinate|url/i.test(msg) ? 400 : 500;
        return res.status(statusCode).json({ success: false, error: msg });
      }
    }
  );

  // ==================== CHAT API ====================
  app.post('/api/chats', async (req, res) => {
    const { participant2Uid, listingId } = req.body || {};
    if (!participant2Uid || !isValidPiIdentifier(participant2Uid)) {
      return res.status(400).json({ success: false, error: 'participant2Uid mancante o non valido' });
    }

    const env = getServerEnv();
    const authUser = await resolveAuthenticatedUser(req, env);
    if (!authUser.ok) {
      return res.status(authUser.status).json({ success: false, error: authUser.error });
    }

    const sa = resolveFirebaseServiceAccount(env);
    if (!sa) {
      return res.status(503).json({ success: false, error: 'FIREBASE_SERVICE_ACCOUNT non configurato' });
    }

    try {
      const callerUid = authUser.uid;
      if (!callerUid || isSameParticipantUid(callerUid, participant2Uid)) {
        return res.status(400).json({ success: false, error: 'Utenti non validi' });
      }

      const accessToken = await getGoogleDatastoreAccessToken(sa);
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/${encodeURIComponent(sa.database_id || 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa')}/documents`;

      const sortedUids = [callerUid, participant2Uid].sort();
      const chatId = sortedUids.join('_');
      const chatDocUrl = `${baseUrl}/chats/${encodeURIComponent(chatId)}`;

      const existingRes = await fetch(chatDocUrl, {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      if (existingRes.ok) {
        const existing: any = await existingRes.json();
        return res.status(200).json({ success: true, chatId, existing: true, chat: existing.fields });
      }

      const now = new Date().toISOString();
      const fieldsPayload = {
        id: { stringValue: chatId },
        participant1Uid: { stringValue: sortedUids[0] },
        participant2Uid: { stringValue: sortedUids[1] },
        createdAt: { timestampValue: now },
        lastMessageAt: { timestampValue: now },
        lastMessagePreview: { stringValue: 'Nuova chat' },
        unreadCount: { integerValue: '0' },
        ...(listingId ? { listingId: { stringValue: listingId } } : {}),
      };

      const createRes = await fetch(`${baseUrl}/chats?documentId=${encodeURIComponent(chatId)}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: fieldsPayload }),
        redirect: 'error',
      });

      if (!createRes.ok) {
        const err = await createRes.text().catch(() => '');
        return res.status(500).json({ success: false, error: `Errore creazione chat: ${err}` });
      }

      return res.status(201).json({ success: true, chatId, existing: false });
    } catch (err: any) {
      return res.status(502).json({ success: false, error: err?.message || 'Errore creazione chat' });
    }
  });

  app.get('/api/chats', async (req, res) => {
    const env = getServerEnv();
    const authUser = await resolveAuthenticatedUser(req, env);
    if (!authUser.ok) {
      return res.status(authUser.status).json({ success: false, error: authUser.error });
    }

    const sa = resolveFirebaseServiceAccount(env);
    if (!sa) {
      return res.status(503).json({ success: false, error: 'FIREBASE_SERVICE_ACCOUNT non configurato' });
    }

    try {
      const uid = authUser.uid;
      const accessToken = await getGoogleDatastoreAccessToken(sa);
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/${encodeURIComponent(sa.database_id || 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa')}/documents`;

      const url1 = `${baseUrl}/chats?where=participant1Uid==${encodeURIComponent(uid)}&orderBy=lastMessageAt desc`;
      const url2 = `${baseUrl}/chats?where=participant2Uid==${encodeURIComponent(uid)}&orderBy=lastMessageAt desc`;

      const [res1, res2] = await Promise.all([
        fetch(url1, { headers: { Authorization: `Bearer ${accessToken}` } }),
        fetch(url2, { headers: { Authorization: `Bearer ${accessToken}` } }),
      ]);

      const [data1, data2]: any[] = await Promise.all([res1.json().catch(() => ({})), res2.json().catch(() => ({}))]);
      const chats1 = data1?.documents || [];
      const chats2 = data2?.documents || [];
      const allChats = [...chats1, ...chats2].map((doc: any) => ({ id: doc.name.split('/').pop(), ...doc.fields }));

      return res.status(200).json({ success: true, chats: allChats });
    } catch (err: any) {
      return res.status(502).json({ success: false, error: err?.message || 'Errore recupero chat' });
    }
  });

  app.get('/api/chats/:chatId/messages', async (req, res) => {
    const { chatId } = req.params;
    if (!chatId) {
      return res.status(400).json({ success: false, error: 'chatId mancante' });
    }

    const env = getServerEnv();
    const authUser = await resolveAuthenticatedUser(req, env);
    if (!authUser.ok) {
      return res.status(authUser.status).json({ success: false, error: authUser.error });
    }

    const sa = resolveFirebaseServiceAccount(env);
    if (!sa) {
      return res.status(503).json({ success: false, error: 'FIREBASE_SERVICE_ACCOUNT non configurato' });
    }

    try {
      const uid = authUser.uid;
      const accessToken = await getGoogleDatastoreAccessToken(sa);
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/${encodeURIComponent(sa.database_id || 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa')}/documents`;

      const chatRes = await fetch(`${baseUrl}/chats/${encodeURIComponent(chatId)}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!chatRes.ok) {
        return res.status(404).json({ success: false, error: 'Chat non trovata' });
      }
      const chat: any = await chatRes.json();
      const p1 = chat.fields?.participant1Uid?.stringValue;
      const p2 = chat.fields?.participant2Uid?.stringValue;
      if (!isSameParticipantUid(p1, uid) && !isSameParticipantUid(p2, uid)) {
        return res.status(403).json({ success: false, error: 'Accesso negato' });
      }

      const msgRes = await fetch(`${baseUrl}/chats/${encodeURIComponent(chatId)}/messages?orderBy=timestamp desc`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!msgRes.ok) {
        return res.status(200).json({ success: true, messages: [] });
      }
      const msgData: any = await msgRes.json();
      const messages = (msgData.documents || []).map((doc: any) => ({ id: doc.name.split('/').pop(), ...doc.fields }));

      return res.status(200).json({ success: true, messages });
    } catch (err: any) {
      return res.status(502).json({ success: false, error: err?.message || 'Errore recupero messaggi' });
    }
  });

  app.post('/api/chats/:chatId/messages', async (req, res) => {
    const { chatId } = req.params;
    const { content, type = 'text', voiceNoteUrl, voiceDurationSec, senderName, durationText } = req.body || {};

    if (!chatId || !content) {
      return res.status(400).json({ success: false, error: 'Parametri mancanti' });
    }

    const env = getServerEnv();
    const authUser = await resolveAuthenticatedUser(req, env);
    if (!authUser.ok) {
      return res.status(authUser.status).json({ success: false, error: authUser.error });
    }

    const sa = resolveFirebaseServiceAccount(env);
    if (!sa) {
      return res.status(503).json({ success: false, error: 'FIREBASE_SERVICE_ACCOUNT non configurato' });
    }

    try {
      const uid = authUser.uid;
      const accessToken = await getGoogleDatastoreAccessToken(sa);
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/${encodeURIComponent(sa.database_id || 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa')}/documents`;

      const chatRes = await fetch(`${baseUrl}/chats/${encodeURIComponent(chatId)}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!chatRes.ok) {
        return res.status(404).json({ success: false, error: 'Chat non trovata' });
      }
      const chat: any = await chatRes.json();
      const p1 = chat.fields?.participant1Uid?.stringValue;
      const p2 = chat.fields?.participant2Uid?.stringValue;
      if (!isSameParticipantUid(p1, uid) && !isSameParticipantUid(p2, uid)) {
        return res.status(403).json({ success: false, error: 'Accesso negato' });
      }

      const messageId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const now = new Date().toISOString();

      const msgFields: Record<string, any> = {
        id: { stringValue: messageId },
        chatId: { stringValue: chatId },
        senderUid: { stringValue: uid },
        content: { stringValue: String(content) },
        type: { stringValue: String(type) },
        timestamp: { timestampValue: now },
        ...(senderName ? { senderName: { stringValue: String(senderName) } } : {}),
        ...(voiceNoteUrl ? { voiceNoteUrl: { stringValue: String(voiceNoteUrl) } } : {}),
        ...(voiceDurationSec ? { voiceDurationSec: { integerValue: String(voiceDurationSec) } } : {}),
        ...(durationText ? { durationText: { stringValue: String(durationText) } } : {}),
      };

      const msgRes = await fetch(`${baseUrl}/chats/${encodeURIComponent(chatId)}/messages?documentId=${encodeURIComponent(messageId)}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: msgFields }),
        redirect: 'error',
      });

      if (!msgRes.ok) {
        return res.status(500).json({ success: false, error: 'Errore invio messaggio' });
      }

      await fetch(`${baseUrl}/chats/${encodeURIComponent(chatId)}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: {
            lastMessageAt: { timestampValue: now },
            lastMessagePreview: { stringValue: String(content).slice(0, 200) },
          },
        }),
      });

      return res.status(201).json({ success: true, messageId });
    } catch (err: any) {
      return res.status(502).json({ success: false, error: err?.message || 'Errore invio messaggio' });
    }
  });

  // ==================== WEBRTC SIGNALING API ====================
  app.post('/api/calls', async (req, res) => {
    const { calleeUid, listingId } = req.body || {};
    if (!calleeUid || !isValidPiIdentifier(calleeUid)) {
      return res.status(400).json({ success: false, error: 'calleeUid mancante o non valido' });
    }

    const env = getServerEnv();
    const authUser = await resolveAuthenticatedUser(req, env);
    if (!authUser.ok) {
      return res.status(authUser.status).json({ success: false, error: authUser.error });
    }

    const sa = resolveFirebaseServiceAccount(env);
    if (!sa) {
      return res.status(503).json({ success: false, error: 'FIREBASE_SERVICE_ACCOUNT non configurato' });
    }

    try {
      const callerUid = authUser.uid;
      if (!callerUid || isSameParticipantUid(callerUid, calleeUid)) {
        return res.status(400).json({ success: false, error: 'Utenti non validi' });
      }

      const accessToken = await getGoogleDatastoreAccessToken(sa);
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/${encodeURIComponent(sa.database_id || 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa')}/documents`;

      const callId = `call_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const now = new Date().toISOString();

      const fieldsPayload = {
        id: { stringValue: callId },
        callerUid: { stringValue: callerUid },
        calleeUid: { stringValue: calleeUid },
        status: { stringValue: 'ringing' },
        createdAt: { timestampValue: now },
        ...(listingId ? { listingId: { stringValue: listingId } } : {}),
      };

      const createRes = await fetch(`${baseUrl}/calls?documentId=${encodeURIComponent(callId)}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: fieldsPayload }),
        redirect: 'error',
      });

      if (!createRes.ok) {
        return res.status(500).json({ success: false, error: 'Errore creazione chiamata' });
      }

      return res.status(201).json({ success: true, callId });
    } catch (err: any) {
      return res.status(502).json({ success: false, error: err?.message || 'Errore creazione chiamata' });
    }
  });

  app.post('/api/calls/:callId/signal', async (req, res) => {
    const { callId } = req.params;
    const { type, payload } = req.body || {};

    if (!callId || !type || !payload) {
      return res.status(400).json({ success: false, error: 'Parametri mancanti' });
    }
    if (!['offer', 'answer', 'ice-candidate'].includes(type)) {
      return res.status(400).json({ success: false, error: 'Type non valido' });
    }

    const env = getServerEnv();
    const authUser = await resolveAuthenticatedUser(req, env);
    if (!authUser.ok) {
      return res.status(authUser.status).json({ success: false, error: authUser.error });
    }

    const sa = resolveFirebaseServiceAccount(env);
    if (!sa) {
      return res.status(503).json({ success: false, error: 'FIREBASE_SERVICE_ACCOUNT non configurato' });
    }

    try {
      const uid = authUser.uid;
      const accessToken = await getGoogleDatastoreAccessToken(sa);
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/${encodeURIComponent(sa.database_id || 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa')}/documents`;

      const callRes = await fetch(`${baseUrl}/calls/${encodeURIComponent(callId)}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!callRes.ok) {
        return res.status(404).json({ success: false, error: 'Chiamata non trovata' });
      }
      const call: any = await callRes.json();
      const caller = call.fields?.callerUid?.stringValue;
      const callee = call.fields?.calleeUid?.stringValue;
      if (!isSameParticipantUid(caller, uid) && !isSameParticipantUid(callee, uid)) {
        return res.status(403).json({ success: false, error: 'Accesso negato' });
      }

      const signalId = `sig_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const now = new Date().toISOString();

      const signalFields = {
        id: { stringValue: signalId },
        callId: { stringValue: callId },
        senderUid: { stringValue: uid },
        type: { stringValue: type },
        payload: { mapValue: { fields: Object.fromEntries(Object.entries(payload).map(([k, v]) => [k, { stringValue: String(v) }])) } },
        timestamp: { timestampValue: now },
      };

      const signalRes = await fetch(`${baseUrl}/calls/${encodeURIComponent(callId)}/signaling?documentId=${encodeURIComponent(signalId)}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: signalFields }),
        redirect: 'error',
      });

      if (!signalRes.ok) {
        return res.status(500).json({ success: false, error: 'Errore invio signaling' });
      }

      return res.status(201).json({ success: true, signalId });
    } catch (err: any) {
      return res.status(502).json({ success: false, error: err?.message || 'Errore signaling' });
    }
  });

  app.get('/api/calls/:callId/signaling', async (req, res) => {
    const { callId } = req.params;
    if (!callId) {
      return res.status(400).json({ success: false, error: 'callId mancante' });
    }

    const env = getServerEnv();
    const authUser = await resolveAuthenticatedUser(req, env);
    if (!authUser.ok) {
      return res.status(authUser.status).json({ success: false, error: authUser.error });
    }

    const sa = resolveFirebaseServiceAccount(env);
    if (!sa) {
      return res.status(503).json({ success: false, error: 'FIREBASE_SERVICE_ACCOUNT non configurato' });
    }

    try {
      const uid = authUser.uid;
      const accessToken = await getGoogleDatastoreAccessToken(sa);
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/${encodeURIComponent(sa.database_id || 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa')}/documents`;

      const callRes = await fetch(`${baseUrl}/calls/${encodeURIComponent(callId)}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!callRes.ok) {
        return res.status(404).json({ success: false, error: 'Chiamata non trovata' });
      }
      const call: any = await callRes.json();
      const caller = call.fields?.callerUid?.stringValue;
      const callee = call.fields?.calleeUid?.stringValue;
      if (!isSameParticipantUid(caller, uid) && !isSameParticipantUid(callee, uid)) {
        return res.status(403).json({ success: false, error: 'Accesso negato' });
      }

      const sigRes = await fetch(`${baseUrl}/calls/${encodeURIComponent(callId)}/signaling?orderBy=timestamp`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!sigRes.ok) {
        return res.status(200).json({ success: true, signals: [] });
      }
      const sigData: any = await sigRes.json();
      const signals = (sigData.documents || []).map((doc: any) => ({ id: doc.name.split('/').pop(), ...doc.fields }));

      return res.status(200).json({ success: true, signals });
    } catch (err: any) {
      return res.status(502).json({ success: false, error: err?.message || 'Errore recupero signaling' });
    }
  });

  app.patch('/api/calls/:callId', async (req, res) => {
    const { callId } = req.params;
    const { status, durationSec } = req.body || {};

    if (!callId || !status) {
      return res.status(400).json({ success: false, error: 'Parametri mancanti' });
    }
    if (!['ringing', 'connected', 'ended', 'rejected', 'missed'].includes(status)) {
      return res.status(400).json({ success: false, error: 'Status non valido' });
    }

    const env = getServerEnv();
    const authUser = await resolveAuthenticatedUser(req, env);
    if (!authUser.ok) {
      return res.status(authUser.status).json({ success: false, error: authUser.error });
    }

    const sa = resolveFirebaseServiceAccount(env);
    if (!sa) {
      return res.status(503).json({ success: false, error: 'FIREBASE_SERVICE_ACCOUNT non configurato' });
    }

    try {
      const uid = authUser.uid;
      const accessToken = await getGoogleDatastoreAccessToken(sa);
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/${encodeURIComponent(sa.database_id || 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa')}/documents`;

      const callRes = await fetch(`${baseUrl}/calls/${encodeURIComponent(callId)}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!callRes.ok) {
        return res.status(404).json({ success: false, error: 'Chiamata non trovata' });
      }
      const call: any = await callRes.json();
      const caller = call.fields?.callerUid?.stringValue;
      const callee = call.fields?.calleeUid?.stringValue;
      if (!isSameParticipantUid(caller, uid) && !isSameParticipantUid(callee, uid)) {
        return res.status(403).json({ success: false, error: 'Accesso negato' });
      }

      const now = new Date().toISOString();
      const updateFields: any = { status: { stringValue: status } };
      if (status === 'ended' || status === 'rejected') {
        updateFields.endedAt = { timestampValue: now };
        if (durationSec) updateFields.durationSec = { integerValue: String(durationSec) };
      }

      const updateRes = await fetch(`${baseUrl}/calls/${encodeURIComponent(callId)}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: updateFields }),
        redirect: 'error',
      });

      if (!updateRes.ok) {
        return res.status(500).json({ success: false, error: 'Errore aggiornamento chiamata' });
      }

      return res.status(200).json({ success: true });
    } catch (err: any) {
      return res.status(502).json({ success: false, error: err?.message || 'Errore aggiornamento chiamata' });
    }
  });

  // ==================== SALVAVATUTTO GUIDES API ====================
  app.post('/api/guides', async (req, res) => {
    const { id: requestedId, title, category, summary, content, steps, tags, author, authorName, readTimeMin } = req.body || {};

    if (!title || !content || !steps || !Array.isArray(steps) || steps.length === 0) {
      return res.status(400).json({ success: false, error: 'Campi obbligatori mancanti (title, content, steps)' });
    }

    const env = getServerEnv();
    const authUser = await resolveAuthenticatedUser(req, env);
    if (!authUser.ok) {
      return res.status(authUser.status).json({ success: false, error: authUser.error });
    }

    const sa = resolveFirebaseServiceAccount(env);
    if (!sa) {
      return res.status(503).json({ success: false, error: 'FIREBASE_SERVICE_ACCOUNT non configurato' });
    }

    try {
      const uid = authUser.uid;
      const accessToken = await getGoogleDatastoreAccessToken(sa);
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/${encodeURIComponent(sa.database_id || 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa')}/documents`;

      const guideId =
        typeof requestedId === 'string' && /^[A-Za-z0-9_-]{4,80}$/.test(requestedId)
          ? requestedId
          : `salv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const now = new Date().toISOString();
      const authorLabel = author || authorName || authUser.username || 'Autore Locale';

      const fieldsPayload: Record<string, any> = {
        id: { stringValue: guideId },
        authorUid: { stringValue: uid },
        title: { stringValue: String(title) },
        category: { stringValue: String(category || 'Generale') },
        content: { stringValue: String(content) },
        steps: { arrayValue: { values: steps.map((s: any) => ({ stringValue: String(s) })) } },
        tags: { arrayValue: { values: (Array.isArray(tags) ? tags : []).map((t: any) => ({ stringValue: String(t) })) } },
        author: { stringValue: String(authorLabel) },
        authorName: { stringValue: String(authorLabel) },
        upvotes: { integerValue: '1' },
        readTimeMin: { integerValue: String(readTimeMin || Math.max(2, Math.round(String(content).length / 100))) },
        lastUpdated: { stringValue: now },
        ...(summary ? { summary: { stringValue: String(summary) } } : {}),
      };

      const createRes = await fetch(`${baseUrl}/guides?documentId=${encodeURIComponent(guideId)}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: fieldsPayload }),
        redirect: 'error',
      });

      if (!createRes.ok) {
        return res.status(500).json({ success: false, error: 'Errore creazione guida' });
      }

      return res.status(201).json({ success: true, guideId });
    } catch (err: any) {
      return res.status(502).json({ success: false, error: err?.message || 'Errore creazione guida' });
    }
  });

  app.get('/api/guides', async (_req, res) => {
    const env = getServerEnv();
    const sa = resolveFirebaseServiceAccount(env);
    if (!sa) {
      return res.status(503).json({ success: false, error: 'FIREBASE_SERVICE_ACCOUNT non configurato' });
    }

    try {
      const accessToken = await getGoogleDatastoreAccessToken(sa);
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/${encodeURIComponent(sa.database_id || 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa')}/documents`;

      const res1 = await fetch(`${baseUrl}/guides?orderBy=lastUpdated desc&limit=50`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res1.ok) {
        return res.status(500).json({ success: false, error: 'Errore recupero guide' });
      }
      const data: any = await res1.json();
      const guides = (data.documents || []).map((doc: any) => ({ id: doc.name.split('/').pop(), ...doc.fields }));

      return res.status(200).json({ success: true, guides });
    } catch (err: any) {
      return res.status(502).json({ success: false, error: err?.message || 'Errore recupero guide' });
    }
  });

  app.post('/api/guides/:guideId/upvote', async (req, res) => {
    const { guideId } = req.params;
    if (!guideId) {
      return res.status(400).json({ success: false, error: 'guideId mancante' });
    }

    const env = getServerEnv();
    const authUser = await resolveAuthenticatedUser(req, env);
    if (!authUser.ok) {
      return res.status(authUser.status).json({ success: false, error: authUser.error });
    }

    const sa = resolveFirebaseServiceAccount(env);
    if (!sa) {
      return res.status(503).json({ success: false, error: 'FIREBASE_SERVICE_ACCOUNT non configurato' });
    }

    try {
      const uid = authUser.uid;
      const accessToken = await getGoogleDatastoreAccessToken(sa);
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/${encodeURIComponent(sa.database_id || 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa')}/documents`;

      const guideRes = await fetch(`${baseUrl}/guides/${encodeURIComponent(guideId)}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!guideRes.ok) {
        return res.status(404).json({ success: false, error: 'Guida non trovata' });
      }
      const guide: any = await guideRes.json();
      if (isSameParticipantUid(guide.fields?.authorUid?.stringValue, uid)) {
        return res.status(403).json({ success: false, error: 'Non puoi votare la tua guida' });
      }

      for (let attempt = 0; attempt < 3; attempt++) {
        const getRes = await fetch(`${baseUrl}/guides/${encodeURIComponent(guideId)}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!getRes.ok) return res.status(500).json({ success: false, error: 'Errore lettura guida' });

        const existing: any = await getRes.json();
        const currentUpvotes = Number(existing.fields?.upvotes?.integerValue || '1');
        const updateTime = existing.updateTime;

        const patchRes = await fetch(`${baseUrl}/guides/${encodeURIComponent(guideId)}?currentDocument.updateTime=${encodeURIComponent(updateTime)}`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fields: { upvotes: { integerValue: String(currentUpvotes + 1) } },
          }),
        });

        if (patchRes.ok) {
          return res.status(200).json({ success: true, upvotes: currentUpvotes + 1 });
        }
        if (patchRes.status !== 409 && patchRes.status !== 412) {
          return res.status(500).json({ success: false, error: 'Errore upvote' });
        }
      }

      return res.status(409).json({ success: false, error: 'Conflitto upvote, riprova' });
    } catch (err: any) {
      return res.status(502).json({ success: false, error: err?.message || 'Errore upvote' });
    }
  });

  // ==================== STRETTA DI MANO BILATERALE API ====================
  app.post('/api/handshakes/propose', async (req, res) => {
    const { listingId, ownerUid, buyerUsername, note } = req.body || {};
    if (!listingId || !isValidPiIdentifier(listingId)) {
      return res.status(400).json({ success: false, error: 'listingId mancante o non valido' });
    }

    const env = getServerEnv();
    const authUser = await resolveAuthenticatedUser(req, env);
    if (!authUser.ok) {
      return res.status(authUser.status).json({ success: false, error: authUser.error });
    }

    const callerUid = authUser.uid;
    if (ownerUid && isSameParticipantUid(callerUid, String(ownerUid))) {
      return res.status(403).json({
        success: false,
        error: 'Non puoi inviare una proposta di stretta di mano al tuo stesso annuncio.',
      });
    }

    const sa = resolveFirebaseServiceAccount(env);
    if (!sa) {
      return res.status(201).json({
        success: true,
        listingId,
        status: 'pending',
        proposerUid: callerUid,
        pointsAwarded: 0,
        serverVerified: false,
        mode: 'stateless_verified',
      });
    }

    try {
      const accessToken = await getGoogleDatastoreAccessToken(sa);
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/databases/${encodeURIComponent(sa.database_id || 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa')}/documents`;

      const listingRes = await fetch(`${baseUrl}/listings/${encodeURIComponent(listingId)}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      let resolvedOwnerUid = String(ownerUid || '').trim();
      if (listingRes.ok) {
        const listingDoc: any = await listingRes.json().catch(() => null);
        const docOwner = listingDoc?.fields?.ownerUid?.stringValue || '';
        const docStatus = listingDoc?.fields?.status?.stringValue || 'active';
        if (docOwner) resolvedOwnerUid = docOwner;
        if (docStatus === 'completed') {
          return res.status(409).json({
            success: false,
            error: 'Scambio già completato su questo annuncio.',
          });
        }
      }

      if (resolvedOwnerUid && isSameParticipantUid(callerUid, resolvedOwnerUid)) {
        return res.status(403).json({
          success: false,
          error: 'Non puoi inviare una proposta di stretta di mano al tuo stesso annuncio.',
        });
      }

      const now = new Date().toISOString();
      const proposerDocId =
        authUser.provider === 'pi' ? normalizePiFirebaseUid(callerUid) : callerUid;

      await fetch(
        `${baseUrl}/listings/${encodeURIComponent(listingId)}/handshakes/${encodeURIComponent(proposerDocId)}`,
        {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fields: {
              id: { stringValue: proposerDocId },
              listingId: { stringValue: listingId },
              proposerUid: { stringValue: proposerDocId },
              buyerUid: { stringValue: proposerDocId },
              ...(resolvedOwnerUid ? { ownerUid: { stringValue: resolvedOwnerUid } } : {}),
              buyerUsername: { stringValue: String(buyerUsername || authUser.username || '@pioneer').slice(0, 64) },
              status: { stringValue: 'pending' },
              note: { stringValue: String(note || '').slice(0, 300) },
              createdAt: { stringValue: now },
            },
          }),
        }
      );

      if (listingRes.ok) {
        await fetch(
          `${baseUrl}/listings/${encodeURIComponent(listingId)}?updateMask.fieldPaths=status&updateMask.fieldPaths=handshakeBuyerUid&updateMask.fieldPaths=handshake_confirmed&updateMask.fieldPaths=handshake_timestamp&updateMask.fieldPaths=updatedAt`,
          {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              fields: {
                status: { stringValue: 'pending' },
                handshakeBuyerUid: { stringValue: proposerDocId },
                handshake_confirmed: { booleanValue: false },
                handshake_timestamp: { stringValue: now },
                updatedAt: { stringValue: now },
              },
            }),
          }
        );
      }

      return res.status(201).json({
        success: true,
        listingId,
        status: 'pending',
        proposerUid: proposerDocId,
        pointsAwarded: 0,
        serverVerified: true,
      });
    } catch (err: any) {
      return res.status(502).json({
        success: false,
        error: err?.message || 'Errore registrazione proposta stretta di mano',
      });
    }
  });

  app.post('/api/handshakes/confirm', async (req, res) => {
    const { listingId, counterpartyUid, pinCode } = req.body || {};
    if (!listingId || !isValidPiIdentifier(listingId)) {
      return res.status(400).json({ success: false, error: 'listingId mancante o non valido' });
    }

    const env = getServerEnv();
    const authUser = await resolveAuthenticatedUser(req, env);
    if (!authUser.ok) {
      return res.status(authUser.status).json({ success: false, error: authUser.error });
    }

    const callerUid = authUser.uid;
    const callerWalletUid =
      authUser.provider === 'pi' ? normalizePiFirebaseUid(callerUid) : callerUid;
    const sa = resolveFirebaseServiceAccount(env);

    let accessToken = '';
    let baseUrl = '';
    let listingDocExists = false;
    let docBuyerUid = '';

    try {
      if (sa) {
        accessToken = await getGoogleDatastoreAccessToken(sa);
        baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/databases/${encodeURIComponent(sa.database_id || 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa')}/documents`;

        const listingRes = await fetch(`${baseUrl}/listings/${encodeURIComponent(listingId)}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (listingRes.ok) {
          listingDocExists = true;
          const listingDoc: any = await listingRes.json().catch(() => null);
          const ownerUid = listingDoc?.fields?.ownerUid?.stringValue || '';
          docBuyerUid = listingDoc?.fields?.handshakeBuyerUid?.stringValue || '';
          const status = listingDoc?.fields?.status?.stringValue || 'active';
          const expectedPin = listingDoc?.fields?.handshake_pin?.stringValue || '';

          if (status === 'completed') {
            return res.status(409).json({
              success: false,
              duplicate: true,
              error: 'Stretta di mano già completata su questo annuncio.',
            });
          }

          if (expectedPin && String(pinCode || '').trim() !== String(expectedPin).trim()) {
            return res.status(400).json({
              success: false,
              error: 'Codice PIN stretta di mano non valido.',
            });
          }

          const resolvedCounterparty = docBuyerUid || String(counterpartyUid || '').trim();
          const isParticipant =
            isSameParticipantUid(callerUid, ownerUid) ||
            (docBuyerUid && isSameParticipantUid(callerUid, docBuyerUid));
          const hasDistinctCounterparty =
            Boolean(ownerUid) &&
            Boolean(resolvedCounterparty) &&
            !isSameParticipantUid(ownerUid, resolvedCounterparty);

          if (!isParticipant || !hasDistinctCounterparty) {
            return res.status(403).json({
              success: false,
              error: 'Conferma consentita solo tra due partecipanti distinti coinvolti nello scambio.',
            });
          }
        }
      }

      if (!listingDocExists) {
        const cleanCounterparty = String(counterpartyUid || '').trim();
        if (!cleanCounterparty || !isValidPiIdentifier(cleanCounterparty) || isSameParticipantUid(callerUid, cleanCounterparty)) {
          return res.status(400).json({
            success: false,
            error: 'Controparte distinta richiesta per la conferma bilaterale.',
          });
        }
      }

      const lockRes = await acquireIdempotencyLock(
        `handshake_confirm:${listingId}`,
        JSON.stringify({
          listingId,
          confirmedBy: callerWalletUid,
          confirmedAt: new Date().toISOString(),
        }),
        env,
        localFileHooks
      );

      if (!lockRes.acquired) {
        return res.status(409).json({
          success: false,
          duplicate: true,
          error: 'Premio stretta di mano già erogato per questo annuncio.',
        });
      }

      let walletSync: any = null;
      if (sa && accessToken && baseUrl) {
        const now = new Date().toISOString();
        if (listingDocExists) {
          await fetch(
            `${baseUrl}/listings/${encodeURIComponent(listingId)}?updateMask.fieldPaths=status&updateMask.fieldPaths=handshake_confirmed&updateMask.fieldPaths=handshake_timestamp&updateMask.fieldPaths=updatedAt`,
            {
              method: 'PATCH',
              headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({
                fields: {
                  status: { stringValue: 'completed' },
                  handshake_confirmed: { booleanValue: true },
                  handshake_timestamp: { stringValue: now },
                  updatedAt: { stringValue: now },
                },
              }),
            }
          );
          if (docBuyerUid) {
            await fetch(
              `${baseUrl}/listings/${encodeURIComponent(listingId)}/handshakes/${encodeURIComponent(docBuyerUid)}?updateMask.fieldPaths=status&updateMask.fieldPaths=updatedAt`,
              {
                method: 'PATCH',
                headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  fields: {
                    status: { stringValue: 'confirmed' },
                    updatedAt: { stringValue: now },
                  },
                }),
              }
            ).catch(() => {});
          }
        }
      }

      return res.status(200).json({
        success: true,
        listingId,
        status: 'completed',
        pointsAwarded: 0,
        serverVerified: Boolean(sa),
        walletSync: null,
      });
    } catch (err: any) {
      return res.status(502).json({
        success: false,
        error: err?.message || 'Errore conferma stretta di mano',
      });
    }
  });

  // === Rotte sistema pubblicitario HAVE2WANT ADS (Punti 4-8) ===
  app.post(
    '/api/campaigns',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const auth = (req as any).adAuth;
        const body = req.body as CreateCampaignInput;
        if (
          !body ||
          !body.title ||
          typeof body.budgetTotal !== 'number' ||
          !Number.isFinite(body.budgetTotal) ||
          body.budgetTotal <= 0 ||
          typeof body.costPerImpression !== 'number' ||
          !Number.isFinite(body.costPerImpression) ||
          body.costPerImpression <= 0
        ) {
          return res.status(400).json({
            success: false,
            error: 'Campi obbligatori mancanti o non validi: title, budgetTotal (>0), costPerImpression (>0)',
          });
        }
        const advertiserId = auth.role === 'platform' ? (body.advertiserId || auth.userId) : auth.userId;
        const { campaign, duplicate, pricing } = await adCreateCampaign({ ...body, advertiserId });
        return res.status(duplicate ? 200 : 201).json({
          success: true,
          duplicate,
          campaign,
          pricing,
        });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore creazione campagna' });
      }
    }
  );

  app.get('/api/ads/campaigns', async (req, res) => {
    try {
      const auth = await authenticateRequest(req);
      const campaigns = adListAllCampaigns().map((c) =>
        auth.authenticated && (auth.role === 'platform' || c.advertiserId === auth.userId)
          ? c
          : adToPublicCampaignDto(c)
      );
      return res.json({ success: true, campaigns, count: campaigns.length });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Errore lista campagne' });
    }
  });

  app.post(
    '/api/ads/campaigns/:id/toggle',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const { id } = req.params;
        const auth = (req as any).adAuth;
        const existingCampaign = adGetCampaign(id);
        if (!existingCampaign) {
          return res.status(404).json({ success: false, error: 'Campagna non trovata' });
        }
        if (auth.role !== 'platform' && existingCampaign.advertiserId !== auth.userId) {
          return res.status(403).json({ success: false, error: 'Accesso negato a questa campagna' });
        }
        const { status } = req.body as { status?: 'active' | 'paused' };
        if (!status || !['active', 'paused'].includes(status)) {
          return res.status(400).json({ success: false, error: 'Parametro "status" obbligatorio (active o paused)' });
        }
        const { campaign, error } = await adToggleCampaign(id, status);
        if (error) {
          return res.status(404).json({ success: false, error });
        }
        return res.json({ success: true, campaign });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore toggle campagna' });
      }
    }
  );

  app.get('/api/feed/ads', async (req, res) => {
    try {
      const auth = await authenticateRequest(req);
      const userId = auth.authenticated && auth.userId ? auth.userId : 'anonymous';
      const result = await adGetAdFeed(userId);
      return res.json({
        success: true,
        ads: result.items,
        count: result.items.length,
        rateLimited: result.rateLimited,
        remaining: result.remaining,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Errore feed pubblicitario' });
    }
  });

  app.post(
    '/api/ads/session/token',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const auth = (req as any).adAuth;
        const { userId, campaignId, creativeId, ttlMs } = req.body as {
          userId?: string;
          campaignId?: string;
          creativeId?: string;
          ttlMs?: number;
        };
        const targetUserId = auth.role === 'platform' ? (userId || auth.userId) : auth.userId;
        if (!targetUserId || !campaignId || !creativeId) {
          return res.status(400).json({ success: false, error: 'Campi obbligatori: campaignId, creativeId' });
        }
        const campaign = adGetCampaign(campaignId);
        if (!campaign || campaign.status !== 'active') {
          return res.status(404).json({ success: false, error: 'Campagna non trovata o non attiva' });
        }
        const stats = adGetCampaignStats(campaignId);
        const creative = stats.creatives.find((cr) => cr.id === creativeId && cr.status === 'approved');
        if (!creative) {
          return res.status(400).json({ success: false, error: 'Creatività non trovata o non approvata per questa campagna' });
        }
        const token = adCreateSessionToken({ userId: targetUserId, campaignId, creativeId, ttlMs });
        return res.json({ success: true, token });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore creazione token sessione' });
      }
    }
  );

  app.post('/api/ads/session/verify', async (req, res) => {
    try {
      const { token, signature } = req.body as { token?: string; signature?: string };
      if (!token || !signature) {
        return res.status(400).json({ success: false, error: 'Campi obbligatori: token, signature' });
      }
      const result = adVerifySessionTokenFull(token, signature);
      return res.json({ success: result.valid, ...result });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Errore verifica token' });
    }
  });

  app.post(
    '/api/impressions/certify',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const auth = (req as any).adAuth;
        const body = req.body as CertifyImpressionInput;
        const effectiveUserId = auth.role === 'platform' ? (body?.userId || auth.userId) : auth.userId;
        if (
          !body ||
          !body.campaignId ||
          !body.creativeId ||
          !effectiveUserId ||
          !body.sessionToken ||
          !body.sessionSignature ||
          !body.idempotencyKey ||
          !body.nonce ||
          typeof body.visibilityDurationMs !== 'number' ||
          !Number.isFinite(body.visibilityDurationMs)
        ) {
          return res.status(400).json({
            success: false,
            error:
              'Campi obbligatori mancanti o non validi: campaignId, creativeId, sessionToken, sessionSignature, nonce, idempotencyKey, visibilityDurationMs',
          });
        }
        const result = await adCertifyImpression({
          ...body,
          userId: effectiveUserId,
          ipHash: body.ipHash || req.ip || 'unknown',
          userAgentHash: body.userAgentHash || (req.get('user-agent') || 'unknown'),
        });
        if (result.error) {
          return res.status(400).json({ success: false, error: result.error, duplicate: result.duplicate, rateLimited: result.rateLimited });
        }
        return res.status(result.duplicate ? 200 : 201).json({
          success: true,
          duplicate: result.duplicate,
          impression: result.impression,
          reward: result.reward,
        });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore certificazione impressione' });
      }
    }
  );

  app.post(
    '/api/uploads/presign',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const body = req.body as { fileName: string; contentType: string; maxSizeBytes?: number };
        if (!body || !body.fileName || !body.contentType) {
          return res.status(400).json({ success: false, error: 'Campi obbligatori: fileName, contentType' });
        }
        const presign = adGetPresignUpload(body);
        return res.json({ success: true, ...presign });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore presign upload' });
      }
    }
  );

  app.post(
    '/api/ads/creatives',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const auth = (req as any).adAuth;
        const body = req.body as {
          campaignId: string;
          type: 'banner' | 'video';
          title: string;
          cta: string;
          fileUrl?: string;
          logoUrl?: string;
          mimeType?: string;
        };
        if (!body || !body.campaignId || !body.title) {
          return res.status(400).json({ success: false, error: 'Campi obbligatori: campaignId, title' });
        }
        if (body.fileUrl) {
          const check = isSafeInternalOrExternalMediaUrl(body.fileUrl);
          if (!check.safe) {
            return res.status(400).json({ success: false, error: check.error, code: 'SSRF_BLOCKED' });
          }
        }
        if (body.logoUrl) {
          const check = isSafeInternalOrExternalMediaUrl(body.logoUrl);
          if (!check.safe) {
            return res.status(400).json({ success: false, error: check.error, code: 'SSRF_BLOCKED' });
          }
        }
        const campaign = adGetCampaign(body.campaignId);
        if (!campaign) {
          return res.status(404).json({ success: false, error: 'Campagna non trovata' });
        }
        if (auth.role !== 'platform' && campaign.advertiserId !== auth.userId) {
          return res.status(403).json({ success: false, error: 'Accesso negato a questa campagna' });
        }
        const creative = await adAddCreative(body.campaignId, body as any);
        return res.status(201).json({ success: true, creative });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore creazione creatività' });
      }
    }
  );

  app.post(
    '/api/ads/creatives/:id/review',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['platform']),
    async (req, res) => {
      try {
        const { id } = req.params;
        const { approved, rejectionReason } = req.body as { approved?: boolean; rejectionReason?: string };
        if (typeof approved !== 'boolean') {
          return res.status(400).json({ success: false, error: 'Parametro "approved" obbligatorio (boolean)' });
        }
        const creative = await adReviewCreative(id, approved, rejectionReason);
        if (!creative) {
          return res.status(404).json({ success: false, error: 'Creatività non trovata' });
        }
        return res.json({ success: true, creative });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore revisione creatività' });
      }
    }
  );

  app.post(
    '/api/ads/campaigns/:id/refund',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['platform']),
    async (req, res) => {
      try {
        const { id } = req.params;
        const { amount, idempotencyKey } = req.body as { amount?: number; idempotencyKey?: string };
        if (!amount || !idempotencyKey) {
          return res.status(400).json({ success: false, error: 'Campi obbligatori: amount, idempotencyKey' });
        }
        const result = adRefundCampaign({ campaignId: id, amount, idempotencyKey });
        if (!result.ok) {
          return res.status(400).json({ success: false, error: result.error, duplicate: result.duplicate });
        }
        return res.json({ success: true, duplicate: result.duplicate, entry: result.entry });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore rimborso campagna' });
      }
    }
  );

  app.post(
    '/api/ads/rewards/:id/reverse',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['platform']),
    async (req, res) => {
      try {
        const { id } = req.params;
        const { idempotencyKey } = req.body as { idempotencyKey?: string };
        if (!idempotencyKey) {
          return res.status(400).json({ success: false, error: 'Campo obbligatorio: idempotencyKey' });
        }
        const result = adReverseRewardAction({ rewardId: id, idempotencyKey });
        if (!result.ok) {
          return res.status(400).json({ success: false, error: result.error, duplicate: result.duplicate });
        }
        return res.json({ success: true, duplicate: result.duplicate, entry: result.entry });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore storno reward' });
      }
    }
  );

  app.get(
    '/api/ads/stats/:campaignId',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const { campaignId } = req.params;
        const auth = (req as any).adAuth;
        const campaign = adGetCampaign(campaignId);
        if (!campaign) {
          return res.status(404).json({ success: false, error: 'Campagna non trovata' });
        }
        if (auth.role !== 'platform' && campaign.advertiserId !== auth.userId) {
          return res.status(403).json({ success: false, error: 'Accesso negato alle statistiche della campagna' });
        }
        const stats = adGetCampaignStats(campaignId);
        return res.json({ success: true, stats });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore statistiche campagna' });
      }
    }
  );

  app.get(
    '/api/ads/history/:userId',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const { userId } = req.params;
        const auth = (req as any).adAuth;
        if (auth.role !== 'platform' && userId !== auth.userId) {
          return res.status(403).json({ success: false, error: 'Accesso negato allo storico di un altro utente' });
        }
        const history = adGetUserAdHistory(userId);
        return res.json({ success: true, history });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore storico utente' });
      }
    }
  );

  app.get(
    '/api/ads/reconciliation',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['platform']),
    async (_req, res) => {
      try {
        const report = adGetGlobalReconciliation();
        return res.json({ success: true, report });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore riconciliazione' });
      }
    }
  );

  app.post(
    '/execute',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const auth = (req as any).adAuth;
        const { action, payload } = req.body as { action?: string; payload?: Record<string, unknown> };
        if (!action) {
          return res.status(400).json({ success: false, error: 'Parametro "action" obbligatorio' });
        }
        switch (action) {
          case 'campaign_stats': {
            const campaignId = String(payload?.campaignId || '');
            const campaign = adGetCampaign(campaignId);
            if (!campaign) {
              return res.status(404).json({ success: false, error: 'Campagna non trovata' });
            }
            if (auth.role !== 'platform' && campaign.advertiserId !== auth.userId) {
              return res.status(403).json({ success: false, error: 'Accesso negato alle statistiche della campagna' });
            }
            const stats = adGetCampaignStats(campaignId);
            return res.json({ success: true, action, stats });
          }
          case 'global_reconciliation': {
            if (auth.role !== 'platform') {
              return res.status(403).json({ success: false, error: 'Riconciliazione globale riservata alla piattaforma' });
            }
            const report = adGetGlobalReconciliation();
            return res.json({ success: true, action, report });
          }
          default:
            return res.status(400).json({ success: false, error: `Azione non supportata: ${action}` });
        }
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore execute' });
      }
    }
  );

  // === Rotte ordini creativi e servizi creativi (Punto 9) ===
  app.post(
    '/api/ads/orders',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const auth = (req as any).adAuth;
        const body = req.body as CreateCreativeOrderInput;
        if (!body || !body.title || !body.type) {
          return res.status(400).json({
            success: false,
            error: 'Campi obbligatori: title, type (banner o video)',
            code: 'VALIDATION_ERROR',
          });
        }
        if (!['banner', 'video'].includes(body.type)) {
          return res.status(400).json({
            success: false,
            error: 'type deve essere "banner" o "video"',
            code: 'VALIDATION_ERROR',
          });
        }
        const advertiserId = auth.role === 'platform' ? (body.advertiserId || auth.userId) : auth.userId;
        const order = adCreateOrder({
          ...body,
          advertiserId,
          advertiserUsername: body.advertiserUsername,
        });
        writeAuditLog({
          action: 'ads_order_create',
          userId: auth.userId,
          role: auth.role,
          ip: req.ip,
          path: req.path,
          method: req.method,
          status: 201,
          success: true,
          details: { orderId: order.id, type: order.type },
        });
        return res.status(201).json({ success: true, order });
      } catch (err: any) {
        writeAuditLog({
          action: 'ads_order_create_fail',
          userId: (req as any).adAuth?.userId,
          ip: req.ip,
          path: req.path,
          method: req.method,
          status: 500,
          success: false,
          error: err?.message || 'Errore creazione ordine',
        });
        return res.status(500).json({ success: false, error: err?.message || 'Errore creazione ordine' });
      }
    }
  );

  app.get(
    '/api/ads/orders',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const auth = (req as any).adAuth;
        const { advertiserId, creatorId, status } = req.query as {
          advertiserId?: string;
          creatorId?: string;
          status?: string;
        };
        let orders = adListAllOrders();
        if (auth.role !== 'platform') {
          orders = orders.filter((o) => o.advertiserId === auth.userId || o.creatorId === auth.userId);
        }
        if (advertiserId) {
          orders = orders.filter((o) => o.advertiserId === advertiserId);
        }
        if (creatorId) {
          orders = orders.filter((o) => o.creatorId === creatorId);
        }
        if (status) {
          orders = orders.filter((o) => o.status === status);
        }
        return res.json({ success: true, orders, count: orders.length });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore lista ordini' });
      }
    }
  );

  app.get(
    '/api/ads/orders/:id',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const { id } = req.params;
        const order = adGetOrder(id);
        if (!order) {
          return res.status(404).json({ success: false, error: 'Ordine non trovato' });
        }
        const auth = (req as any).adAuth;
        if (auth.role !== 'platform' && order.advertiserId !== auth.userId && order.creatorId !== auth.userId) {
          return res.status(403).json({ success: false, error: 'Accesso negato a questo ordine' });
        }
        return res.json({ success: true, order });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore dettaglio ordine' });
      }
    }
  );

  app.post(
    '/api/ads/orders/:id/assign',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['creator', 'platform']),
    async (req, res) => {
      try {
        const { id } = req.params;
        const auth = (req as any).adAuth;
        const { creatorId, creatorUsername } = (req.body || {}) as { creatorId?: string; creatorUsername?: string };
        if (auth.role !== 'platform' && creatorId && creatorId !== auth.userId) {
          return res.status(403).json({ success: false, error: 'Assegnazione ad altro creator riservata alla piattaforma' });
        }
        const order = adAssignCreator(id, creatorId || auth.userId, creatorUsername);
        if (!order) {
          return res.status(404).json({ success: false, error: 'Ordine non trovato' });
        }
        return res.json({ success: true, order });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore assegnazione creator' });
      }
    }
  );

  app.post(
    '/api/ads/orders/:id/draft',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const { id } = req.params;
        const auth = (req as any).adAuth;
        const existingOrder = adGetOrder(id);
        if (!existingOrder) {
          return res.status(404).json({ success: false, error: 'Ordine non trovato' });
        }
        if (
          auth.role !== 'platform' &&
          existingOrder.advertiserId !== auth.userId &&
          existingOrder.creatorId !== auth.userId
        ) {
          return res.status(403).json({ success: false, error: 'Accesso negato a questo ordine' });
        }
        const body = req.body as SubmitDraftInput;
        if (!body || !body.fileKey || !body.fileUrl || !body.fileName || !body.mimeType) {
          return res.status(400).json({
            success: false,
            error: 'Campi obbligatori: fileKey, fileUrl, fileName, mimeType',
            code: 'VALIDATION_ERROR',
          });
        }
        const fileValidation = validateFileUpload({
          fileName: body.fileName,
          mimeType: body.mimeType,
          sizeBytes: body.sizeBytes,
        });
        if (!fileValidation.valid) {
          return res.status(400).json({ success: false, error: fileValidation.error, code: 'VALIDATION_ERROR' });
        }
        const urlCheck = isSafeInternalOrExternalMediaUrl(body.fileUrl);
        if (!urlCheck.safe) {
          return res.status(400).json({ success: false, error: urlCheck.error, code: 'SSRF_BLOCKED' });
        }

        const actorRole: 'advertiser' | 'creator' | 'platform' =
          auth.role === 'platform'
            ? 'platform'
            : existingOrder.creatorId === auth.userId
              ? 'creator'
              : 'advertiser';
        const result = adSubmitDraft(id, {
          ...body,
          uploadedBy: auth.userId,
          uploaderRole: actorRole,
        });
        if (!result.order) {
          return res.status(404).json({ success: false, error: result.error || 'Ordine non trovato' });
        }
        writeAuditLog({
          action: 'ads_order_draft',
          userId: auth.userId,
          role: auth.role,
          ip: req.ip,
          path: req.path,
          method: req.method,
          status: 200,
          success: true,
          details: { orderId: id, fileId: result.file?.id },
        });
        return res.json({ success: true, order: result.order, file: result.file });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore invio bozza' });
      }
    }
  );

  app.post(
    '/api/ads/orders/:id/review',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const { id } = req.params;
        const auth = (req as any).adAuth;
        const existingOrder = adGetOrder(id);
        if (!existingOrder) {
          return res.status(404).json({ success: false, error: 'Ordine non trovato' });
        }
        if (
          auth.role !== 'platform' &&
          existingOrder.advertiserId !== auth.userId &&
          existingOrder.creatorId !== auth.userId
        ) {
          return res.status(403).json({ success: false, error: 'Accesso negato a questo ordine' });
        }
        const body = req.body as ReviewOrderInput;
        if (!body || !body.action) {
          return res.status(400).json({
            success: false,
            error: 'Campo obbligatorio: action (approve, request_revision, reject)',
            code: 'VALIDATION_ERROR',
          });
        }
        if (!['approve', 'request_revision', 'reject'].includes(body.action)) {
          return res.status(400).json({
            success: false,
            error: 'action deve essere approve, request_revision o reject',
            code: 'VALIDATION_ERROR',
          });
        }
        const reviewerRole: 'advertiser' | 'creator' | 'platform' =
          auth.role === 'platform'
            ? 'platform'
            : existingOrder.creatorId === auth.userId
              ? 'creator'
              : 'advertiser';
        const result = adReviewOrder(id, {
          ...body,
          reviewerId: auth.userId,
          reviewerRole,
        });
        if (!result.order) {
          return res.status(404).json({ success: false, error: result.error || 'Ordine non trovato' });
        }
        writeAuditLog({
          action: `ads_order_review_${body.action}`,
          userId: auth.userId,
          role: auth.role,
          ip: req.ip,
          path: req.path,
          method: req.method,
          status: 200,
          success: true,
          details: { orderId: id, notes: body.notes },
        });
        return res.json({ success: true, order: result.order });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore revisione ordine' });
      }
    }
  );

  app.post(
    '/api/ads/orders/:id/status',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const { id } = req.params;
        const auth = (req as any).adAuth;
        const existingOrder = adGetOrder(id);
        if (!existingOrder) {
          return res.status(404).json({ success: false, error: 'Ordine non trovato' });
        }
        if (
          auth.role !== 'platform' &&
          existingOrder.advertiserId !== auth.userId &&
          existingOrder.creatorId !== auth.userId
        ) {
          return res.status(403).json({ success: false, error: 'Accesso negato a questo ordine' });
        }
        const body = req.body as ChangeOrderStatusInput;
        if (!body || !body.status) {
          return res.status(400).json({
            success: false,
            error: 'Campo obbligatorio: status',
            code: 'VALIDATION_ERROR',
          });
        }
        const validStatuses = [
          'requested', 'in_production', 'draft_submitted', 'revision_requested',
          'approved', 'rejected', 'completed', 'cancelled',
        ];
        if (!validStatuses.includes(body.status)) {
          return res.status(400).json({
            success: false,
            error: `status non valido. Valori ammessi: ${validStatuses.join(', ')}`,
            code: 'VALIDATION_ERROR',
          });
        }
        const changedByRole: 'advertiser' | 'creator' | 'platform' =
          auth.role === 'platform'
            ? 'platform'
            : existingOrder.creatorId === auth.userId
              ? 'creator'
              : 'advertiser';
        const order = adUpdateOrderStatus(id, body.status, auth.userId, body.reason, changedByRole);
        if (!order) {
          return res.status(404).json({ success: false, error: 'Ordine non trovato' });
        }
        writeAuditLog({
          action: 'ads_order_status_change',
          userId: auth.userId,
          role: auth.role,
          ip: req.ip,
          path: req.path,
          method: req.method,
          status: 200,
          success: true,
          details: { orderId: id, newStatus: body.status, reason: body.reason },
        });
        return res.json({ success: true, order });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore cambio stato ordine' });
      }
    }
  );

  app.get(
    '/api/ads/orders/:id/messages',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const { id } = req.params;
        const order = adGetOrder(id);
        if (!order) {
          return res.status(404).json({ success: false, error: 'Ordine non trovato' });
        }
        const auth = (req as any).adAuth;
        if (auth.role !== 'platform' && order.advertiserId !== auth.userId && order.creatorId !== auth.userId) {
          return res.status(403).json({ success: false, error: 'Accesso negato' });
        }
        const messages = adListOrderMessages(id);
        return res.json({ success: true, messages, count: messages.length });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore storico messaggi' });
      }
    }
  );

  app.post(
    '/api/ads/orders/:id/messages',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const { id } = req.params;
        const auth = (req as any).adAuth;
        const existingOrder = adGetOrder(id);
        if (!existingOrder) {
          return res.status(404).json({ success: false, error: 'Ordine non trovato' });
        }
        if (
          auth.role !== 'platform' &&
          existingOrder.advertiserId !== auth.userId &&
          existingOrder.creatorId !== auth.userId
        ) {
          return res.status(403).json({ success: false, error: 'Accesso negato' });
        }
        const { content, fileId } = req.body as { content?: string; fileId?: string };
        if (!content || typeof content !== 'string') {
          return res.status(400).json({
            success: false,
            error: 'Campo obbligatorio: content',
            code: 'VALIDATION_ERROR',
          });
        }
        const actorRole: 'advertiser' | 'creator' | 'platform' =
          auth.role === 'platform'
            ? 'platform'
            : existingOrder.creatorId === auth.userId
              ? 'creator'
              : 'advertiser';
        const message = adAddOrderMessage(id, auth.userId, actorRole, content, fileId);
        if (!message) {
          return res.status(404).json({ success: false, error: 'Ordine non trovato' });
        }
        writeAuditLog({
          action: 'ads_order_message',
          userId: auth.userId,
          role: auth.role,
          ip: req.ip,
          path: req.path,
          method: req.method,
          status: 201,
          success: true,
          details: { orderId: id, messageId: message.id },
        });
        return res.status(201).json({ success: true, message });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore invio messaggio' });
      }
    }
  );

  app.post(
    '/api/ads/orders/:id/link-creative',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const { id } = req.params;
        const auth = (req as any).adAuth;
        const existingOrder = adGetOrder(id);
        if (!existingOrder) {
          return res.status(404).json({ success: false, error: 'Ordine non trovato' });
        }
        if (
          auth.role !== 'platform' &&
          existingOrder.advertiserId !== auth.userId &&
          existingOrder.creatorId !== auth.userId
        ) {
          return res.status(403).json({ success: false, error: 'Accesso negato' });
        }
        const { creativeId } = req.body as { creativeId?: string };
        if (!creativeId) {
          return res.status(400).json({
            success: false,
            error: 'Campo obbligatorio: creativeId',
            code: 'VALIDATION_ERROR',
          });
        }
        const actorRole: 'advertiser' | 'creator' | 'platform' =
          auth.role === 'platform'
            ? 'platform'
            : existingOrder.creatorId === auth.userId
              ? 'creator'
              : 'advertiser';
        const result = adLinkOrderToCreative(id, creativeId, auth.userId, actorRole);
        if (!result.order || !result.creative) {
          const status = /negato|appartiene/i.test(result.error || '') ? 403 : 400;
          return res.status(status).json({ success: false, error: result.error || 'Ordine o creatività non validi' });
        }
        writeAuditLog({
          action: 'ads_order_link_creative',
          userId: auth.userId,
          ip: req.ip,
          path: req.path,
          method: req.method,
          status: 200,
          success: true,
          details: { orderId: id, creativeId },
        });
        return res.json({ success: true, order: result.order, creative: result.creative });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore collegamento creatività' });
      }
    }
  );

  app.delete(
    '/api/ads/orders/:id',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const { id } = req.params;
        const auth = (req as any).adAuth;
        const order = adGetOrder(id);
        if (!order) {
          return res.status(404).json({ success: false, error: 'Ordine non trovato' });
        }
        if (auth.role !== 'platform' && order.advertiserId !== auth.userId) {
          return res.status(403).json({ success: false, error: 'Accesso negato' });
        }
        const deleted = adDeleteOrder(id);
        if (!deleted) {
          return res.status(404).json({ success: false, error: 'Ordine non trovato' });
        }
        writeAuditLog({
          action: 'ads_order_delete',
          userId: auth.userId,
          role: auth.role,
          ip: req.ip,
          path: req.path,
          method: req.method,
          status: 200,
          success: true,
          details: { orderId: id },
        });
        return res.json({ success: true });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore eliminazione ordine' });
      }
    }
  );

  app.get(
    '/api/ads/audit',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['platform']),
    async (req, res) => {
      try {
        const limit = parseInt((req.query.limit as string) || '100', 10);
        const entries = getAuditLog(limit);
        return res.json({ success: true, audit: entries, count: entries.length });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore lettura audit log' });
      }
    }
  );

  app.get(
    '/api/ads/providers',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (_req, res) => {
      try {
        const providers = adProviderRegistry.getAdapters().map((a) => ({
          name: a.name,
          priority: a.priority,
          available: a.isAvailable(),
        }));
        return res.json({ success: true, providers, count: providers.length });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore lista provider' });
      }
    }
  );

  app.get(
    '/api/ads/provider/health',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (_req, res) => {
      try {
        const health = await adProviderRegistry.healthCheckAll();
        return res.json({ success: true, health, count: health.length });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore health-check provider' });
      }
    }
  );

  app.post(
    '/api/ads/provider/moderate',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const auth = (req as any).adAuth;
        const body = req.body as ModerationInput & { idempotencyKey?: string };
        if (!body || typeof body.text !== 'string') {
          return res.status(400).json({ success: false, error: 'Campo obbligatorio: text', code: 'VALIDATION_ERROR' });
        }
        const result = await adProviderRegistry.moderateWithFailover({ text: body.text, creativeId: body.creativeId });
        writeAuditLog({
          action: 'ads_provider_moderate',
          userId: auth.userId,
          role: auth.role,
          ip: req.ip,
          path: req.path,
          method: req.method,
          status: 200,
          success: true,
          details: { provider: result.provider, allowed: result.allowed, score: result.score },
        });
        return res.json({ success: true, moderation: result });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore moderazione provider' });
      }
    }
  );

  app.post(
    '/api/ads/provider/analyze',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const auth = (req as any).adAuth;
        const body = req.body as AnalyzeInput & { idempotencyKey?: string };
        if (!body || (!body.text && !body.imageDataUrl)) {
          return res.status(400).json({
            success: false,
            error: 'Campo obbligatorio: text o imageDataUrl',
            code: 'VALIDATION_ERROR',
          });
        }
        const result = await adProviderRegistry.analyzeWithFailover({
          text: body.text,
          imageDataUrl: body.imageDataUrl,
          creativeId: body.creativeId,
        });
        writeAuditLog({
          action: 'ads_provider_analyze',
          userId: auth.userId,
          role: auth.role,
          ip: req.ip,
          path: req.path,
          method: req.method,
          status: 200,
          success: true,
          details: { provider: result.provider, brandSafety: result.brandSafety },
        });
        return res.json({ success: true, analysis: result });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore analisi provider' });
      }
    }
  );

  app.post(
    '/api/ads/provider/generate-asset',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const auth = (req as any).adAuth;
        const body = req.body as GenerateAssetInput & { idempotencyKey?: string };
        if (!body || !body.title) {
          return res.status(400).json({ success: false, error: 'Campo obbligatorio: title', code: 'VALIDATION_ERROR' });
        }
        if (body.logoUrl) {
          const logoCheck = validateUrlNoSsrf(body.logoUrl);
          if (!logoCheck.safe) {
            return res.status(400).json({ success: false, error: logoCheck.error, code: 'SSRF_BLOCKED' });
          }
        }
        if (body.fileUrl) {
          const fileCheck = validateUrlNoSsrf(body.fileUrl);
          if (!fileCheck.safe) {
            return res.status(400).json({ success: false, error: fileCheck.error, code: 'SSRF_BLOCKED' });
          }
        }
        const result = await adProviderRegistry.generateAssetWithFailover({
          type: body.type,
          title: body.title,
          cta: body.cta,
          width: body.width,
          height: body.height,
          logoUrl: body.logoUrl,
          fileUrl: body.fileUrl,
        });
        writeAuditLog({
          action: 'ads_provider_generate_asset',
          userId: auth.userId,
          role: auth.role,
          ip: req.ip,
          path: req.path,
          method: req.method,
          status: 200,
          success: true,
          details: { provider: result.provider, type: result.mimeType },
        });
        return res.json({ success: true, asset: result });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore generazione asset provider' });
      }
    }
  );

  // === Rotte Creative Studio / Progetti e Media (Punto 1) ===
  app.get(
    '/api/ads/creative/projects',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const auth = (req as any).adAuth;
        const advertiserId =
          auth.role === 'platform'
            ? ((req.query.advertiserId as string) || auth.userId)
            : auth.userId;
        const projects = adListProjectsByAdvertiser(advertiserId);
        return res.json({ success: true, projects, count: projects.length });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore lista progetti' });
      }
    }
  );

  app.post(
    '/api/ads/creative/projects',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const auth = (req as any).adAuth;
        const body = req.body as {
          name: string;
          type: 'banner' | 'video';
          canvasState: Record<string, unknown>;
          width: number;
          height: number;
          format?: string;
        };
        if (!body || !body.name || !body.type || !body.canvasState) {
          return res.status(400).json({
            success: false,
            error: 'Campi obbligatori: name, type, canvasState',
            code: 'VALIDATION_ERROR',
          });
        }
        if (!['banner', 'video'].includes(body.type)) {
          return res.status(400).json({ success: false, error: 'type deve essere banner o video', code: 'VALIDATION_ERROR' });
        }
        if (!Number.isFinite(body.width) || !Number.isFinite(body.height) || body.width <= 0 || body.height <= 0) {
          return res.status(400).json({ success: false, error: 'width e height devono essere numeri positivi', code: 'VALIDATION_ERROR' });
        }
        const project = adCreateProject({
          advertiserId: auth.userId,
          advertiserUsername: (auth as any).username,
          name: body.name,
          type: body.type,
          canvasState: body.canvasState,
          width: body.width,
          height: body.height,
          format: body.format,
        });
        writeAuditLog({
          action: 'ads_creative_project_create',
          userId: auth.userId,
          role: auth.role,
          ip: req.ip,
          path: req.path,
          method: req.method,
          status: 201,
          success: true,
          details: { projectId: project.id, type: project.type },
        });
        return res.status(201).json({ success: true, project });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore creazione progetto' });
      }
    }
  );

  app.get(
    '/api/ads/creative/projects/:id',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const { id } = req.params;
        const project = adGetProject(id);
        if (!project) {
          return res.status(404).json({ success: false, error: 'Progetto non trovato' });
        }
        const auth = (req as any).adAuth;
        if (auth.role !== 'platform' && project.advertiserId !== auth.userId) {
          return res.status(403).json({ success: false, error: 'Accesso negato a questo progetto' });
        }
        return res.json({ success: true, project });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore dettaglio progetto' });
      }
    }
  );

  app.put(
    '/api/ads/creative/projects/:id',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const { id } = req.params;
        const auth = (req as any).adAuth;
        const project = adGetProject(id);
        if (!project) {
          return res.status(404).json({ success: false, error: 'Progetto non trovato' });
        }
        if (auth.role !== 'platform' && project.advertiserId !== auth.userId) {
          return res.status(403).json({ success: false, error: 'Accesso negato a questo progetto' });
        }
        const body = req.body as Partial<{
          name: string;
          canvasState: Record<string, unknown>;
          width: number;
          height: number;
          format: string;
          status: 'draft' | 'exported' | 'submitted';
          exportedUrl: string;
          mimeType: string;
          campaignId: string;
          orderId: string;
        }>;
        if (body?.exportedUrl) {
          const urlCheck = isSafeInternalOrExternalMediaUrl(body.exportedUrl);
          if (!urlCheck.safe) {
            return res.status(400).json({ success: false, error: urlCheck.error, code: 'SSRF_BLOCKED' });
          }
        }
        const updated = adUpdateProject(id, body);
        if (!updated) {
          return res.status(404).json({ success: false, error: 'Progetto non trovato' });
        }
        writeAuditLog({
          action: 'ads_creative_project_update',
          userId: auth.userId,
          role: auth.role,
          ip: req.ip,
          path: req.path,
          method: req.method,
          status: 200,
          success: true,
          details: { projectId: id },
        });
        return res.json({ success: true, project: updated });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore aggiornamento progetto' });
      }
    }
  );

  app.delete(
    '/api/ads/creative/projects/:id',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const { id } = req.params;
        const auth = (req as any).adAuth;
        const project = adGetProject(id);
        if (!project) {
          return res.status(404).json({ success: false, error: 'Progetto non trovato' });
        }
        if (auth.role !== 'platform' && project.advertiserId !== auth.userId) {
          return res.status(403).json({ success: false, error: 'Accesso negato a questo progetto' });
        }
        const deleted = adDeleteProject(id);
        if (!deleted) {
          return res.status(404).json({ success: false, error: 'Progetto non trovato' });
        }
        writeAuditLog({
          action: 'ads_creative_project_delete',
          userId: auth.userId,
          role: auth.role,
          ip: req.ip,
          path: req.path,
          method: req.method,
          status: 200,
          success: true,
          details: { projectId: id },
        });
        return res.json({ success: true });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore eliminazione progetto' });
      }
    }
  );

  app.post(
    '/api/ads/creative/projects/:id/export',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const { id } = req.params;
        const auth = (req as any).adAuth;
        const { exportedUrl, mimeType } = req.body as { exportedUrl?: string; mimeType?: string };
        if (!exportedUrl || !mimeType) {
          return res.status(400).json({ success: false, error: 'Campi obbligatori: exportedUrl, mimeType', code: 'VALIDATION_ERROR' });
        }
        const exportUrlCheck = isSafeInternalOrExternalMediaUrl(exportedUrl);
        if (!exportUrlCheck.safe) {
          return res.status(400).json({ success: false, error: exportUrlCheck.error, code: 'SSRF_BLOCKED' });
        }
        const project = adGetProject(id);
        if (!project) {
          return res.status(404).json({ success: false, error: 'Progetto non trovato' });
        }
        if (auth.role !== 'platform' && project.advertiserId !== auth.userId) {
          return res.status(403).json({ success: false, error: 'Accesso negato a questo progetto' });
        }
        const updated = adExportProject(id, exportedUrl, mimeType);
        if (!updated) {
          return res.status(404).json({ success: false, error: 'Progetto non trovato' });
        }
        return res.json({ success: true, project: updated });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore esportazione progetto' });
      }
    }
  );

  app.get(
    '/api/ads/creative/media',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const auth = (req as any).adAuth;
        const advertiserId =
          auth.role === 'platform'
            ? ((req.query.advertiserId as string) || auth.userId)
            : auth.userId;
        const media = adListMediaByAdvertiser(advertiserId);
        return res.json({ success: true, media, count: media.length });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore lista media' });
      }
    }
  );

  app.post(
    '/api/ads/creative/media',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const auth = (req as any).adAuth;
        const body = req.body as {
          fileKey: string;
          fileUrl: string;
          fileName: string;
          mimeType: string;
          sizeBytes: number;
          tags?: string[];
        };
        if (!body || !body.fileKey || !body.fileUrl || !body.fileName || !body.mimeType) {
          return res.status(400).json({
            success: false,
            error: 'Campi obbligatori: fileKey, fileUrl, fileName, mimeType',
            code: 'VALIDATION_ERROR',
          });
        }
        const fileValidation = validateFileUpload({
          fileName: body.fileName,
          mimeType: body.mimeType,
          sizeBytes: body.sizeBytes,
        });
        if (!fileValidation.valid) {
          return res.status(400).json({ success: false, error: fileValidation.error, code: 'VALIDATION_ERROR' });
        }
        const urlCheck = validateUrlNoSsrf(body.fileUrl);
        if (!urlCheck.safe) {
          return res.status(400).json({ success: false, error: urlCheck.error, code: 'SSRF_BLOCKED' });
        }
        const media = adAddMedia({
          advertiserId: auth.userId,
          fileKey: body.fileKey,
          fileUrl: body.fileUrl,
          fileName: body.fileName,
          mimeType: body.mimeType,
          sizeBytes: body.sizeBytes,
          tags: body.tags,
        });
        writeAuditLog({
          action: 'ads_creative_media_add',
          userId: auth.userId,
          role: auth.role,
          ip: req.ip,
          path: req.path,
          method: req.method,
          status: 201,
          success: true,
          details: { mediaId: media.id, mimeType: media.mimeType },
        });
        return res.status(201).json({ success: true, media });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore aggiunta media' });
      }
    }
  );

  app.delete(
    '/api/ads/creative/media/:id',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['advertiser', 'creator', 'platform', 'user']),
    async (req, res) => {
      try {
        const { id } = req.params;
        const auth = (req as any).adAuth;
        const media = adGetMedia(id);
        if (!media) {
          return res.status(404).json({ success: false, error: 'Media non trovato' });
        }
        if (auth.role !== 'platform' && media.advertiserId !== auth.userId) {
          return res.status(403).json({ success: false, error: 'Accesso negato a questo media' });
        }
        const deleted = adDeleteMedia(id);
        if (!deleted) {
          return res.status(404).json({ success: false, error: 'Media non trovato' });
        }
        writeAuditLog({
          action: 'ads_creative_media_delete',
          userId: auth.userId,
          role: auth.role,
          ip: req.ip,
          path: req.path,
          method: req.method,
          status: 200,
          success: true,
          details: { mediaId: id },
        });
        return res.json({ success: true });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore eliminazione media' });
      }
    }
  );

  // Commerciante AI (/api/merchant/ai): testo commerciale verificato e anti-allucinazione
  app.post('/api/merchant/ai', async (req, res) => {
    const body = req.body;
    if (!body || typeof body.draft !== 'object' || body.draft === null) {
      return res.status(400).json({
        success: false,
        error: 'Campo obbligatorio: draft (oggetto con i dati del venditore).',
      });
    }
    try {
      const result = await runMerchantAi(
        body.draft,
        body.context && typeof body.context === 'object' ? body.context : {}
      );
      return res.status(200).json(result);
    } catch (err: any) {
      return res.status(502).json({
        success: false,
        error: err?.message || 'Errore Commerciante AI',
      });
    }
  });

  // Unified 3-AI Assist Route (/api/ai/assist): Gemini (gemini-2.5-flash) -> Groq -> Cloudflare -> local
  app.post('/api/ai/assist', async (req, res) => {
    const {
      targetSection = 'LISTING',
      textPrompt = '',
      imageBase64 = '',
      mimeType = 'image/jpeg',
      mediaUrl = '',
      context = {},
    } = req.body || {};

    const trimmedPrompt = String(textPrompt || '').trim();
    const trimmedUrl = String(mediaUrl || '').trim();
    const trimmedImg = String(imageBase64 || '').trim();

    if (!trimmedPrompt && !trimmedImg && !trimmedUrl) {
      return res.status(400).json({
        success: false,
        error: 'Inserisci almeno un testo, un documento o una foto.',
      });
    }

    try {
      const result = await runAiAssist({
        targetSection,
        textPrompt: trimmedPrompt,
        imageBase64: trimmedImg,
        mimeType,
        mediaUrl: trimmedUrl,
        context,
      });
      return res.status(200).json(result);
    } catch (err: any) {
      return res.status(502).json({
        success: false,
        error: err?.message || 'Errore generazione AI',
      });
    }
  });

  // 4. Integrazione Vite (dev) o Dist (produzione)
  const isRunningCompiledServer = Boolean(process.argv[1] && process.argv[1].endsWith('server.cjs'));
  const hasBuiltDist = fs.existsSync(path.join(distDir, 'index.html'));
  const isProd = process.env.NODE_ENV === 'production' || (isRunningCompiledServer && hasBuiltDist);

  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir, {
      dotfiles: 'deny',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.txt')) {
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        }
      },
    }));

    app.get('*', (req, res) => {
      const cleanPath = req.path.replace(/\/$/, '');
      if (cleanPath === '/validation-key.txt' || req.url.includes('validation-key.txt')) {
        return sendValidationKey(req, res);
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
  });

  server.on('error', (err: any) => {
    if (err.code === 'EADDRINUSE') {
      console.warn(`Port ${PORT} already in use, exiting for supervisor restart...`);
      process.exit(1);
    } else {
      console.error('Server error:', err);
      process.exit(1);
    }
  });

  process.on('SIGTERM', () => {
    server.close(() => process.exit(0));
  });
  process.on('SIGINT', () => {
    server.close(() => process.exit(0));
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
