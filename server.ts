import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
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
  getA2uRecord,
  type A2uStoreEnv,
} from './server/a2uStore';
import {
  persistA2uOutcome,
  reconcileA2uWithdrawal,
  shouldRefundPoints,
} from './server/a2uReconciliation';
import {
  executeServerWalletPointsSync,
  refundWithdrawalPoints,
  reserveAndDebitWithdrawalPoints,
  recordPiPayment,
  type WalletSyncEnv,
} from './server/firestoreWalletSync';
import {
  A2U_COMMERCIAL_SUPPLIER_BLOCK_REASON,
  ZERO_REWARD_BLOCK_REASON,
  isCommercialSupplierA2uAttempt,
  isZeroRewardMode,
  type ZeroRewardEnv,
} from './server/zeroRewardPolicy';
import { registerMarketplaceRoutes } from './server/marketplace/routes';
import { authenticateRequest as adAuthenticateRequest } from './server/adSecurity';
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
  saveCampaign as adSaveCampaign,
} from './server/adStore';
import { registerAdsReadOnlyRoutes } from './server/adsReadOnlyRoutes';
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
import { FilePriceLockStore } from './server/pricing/priceLockNode';
import { getCurrencyCatalog } from './server/pricing/currencyCatalog';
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
import { securityHeadersMiddleware } from './server/securityHeaders';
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

const VALIDATION_KEY =
  '41d098c27068bf811f67caeefe5dc094a6304c413d84b17e9e0c5ae364e3af4ac4086bc073ce287d5bdc3f21cdf45a09ea1f1a842d5a6ccd784777aae7a286b7';
const PI_API_BASE = 'https://api.minepi.com/v2';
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

function createApiRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  scope: string;
}): express.RequestHandler {
  const buckets = new Map<string, { count: number; windowStart: number }>();
  return (req, res, next) => {
    const now = Date.now();
    const userId = (req as any).adAuth?.userId;
    const key = userId
      ? `user:${String(userId)}`
      : `ip:${req.ip || req.socket.remoteAddress || 'unknown'}`;
    let entry = buckets.get(key);
    if (!entry || now - entry.windowStart >= options.windowMs) {
      entry = { count: 1, windowStart: now };
      buckets.set(key, entry);
      if (buckets.size > 10000) {
        const oldest = buckets.keys().next().value;
        if (oldest !== undefined) buckets.delete(oldest);
      }
      return next();
    }
    if (entry.count >= options.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.windowStart + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        success: false,
        error: `Rate limit (${options.scope}) superato. Riprova tra ${retryAfterSec}s.`,
        retryAfter: retryAfterSec,
      });
    }
    entry.count++;
    return next();
  };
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

function getServerEnv(): FirebaseTokenEnv & PiA2uEnv & WalletSyncEnv & A2uStoreEnv & ZeroRewardEnv & {
  MARKETPLACE_ADMIN_UIDS?: string;
  MARKETPLACE_ADMIN_EMAILS?: string;
  PI_EXT_WALLET_PUBLIC_KEY?: string;
  PI_EXT_WALLET_NETWORK?: string;
  PI_EXT_MIN_CONFIRMATIONS?: string;
  DELIVERY_CODE_ENCRYPTION_KEY?: string;
  ADMIN_TELEGRAM_BOT_TOKEN?: string;
  ADMIN_TELEGRAM_CHAT_ID?: string;
  ADMIN_APP_URL?: string;
  CONNECTOR_ALLOWED_HOSTS?: string;
  EXCHANGE_CONNECTOR_PROVIDER?: string;
  EXCHANGE_CONNECTOR_API_URL?: string;
  EXCHANGE_CONNECTOR_AUTH_MODE?: string;
  EXCHANGE_CONNECTOR_API_KEY?: string;
  EXCHANGE_CONNECTOR_API_SECRET?: string;
  EXCHANGE_CONNECTOR_OAUTH_TOKEN_URL?: string;
  EXCHANGE_CONNECTOR_OAUTH_CLIENT_ID?: string;
  EXCHANGE_CONNECTOR_OAUTH_CLIENT_SECRET?: string;
  EXCHANGE_CONNECTOR_OAUTH_AUDIENCE?: string;
  EXCHANGE_CONNECTOR_OAUTH_SCOPE?: string;
  SUPPLIER_CONNECTOR_PROVIDER?: string;
  SUPPLIER_CONNECTOR_API_URL?: string;
  SUPPLIER_CONNECTOR_AUTH_MODE?: string;
  SUPPLIER_CONNECTOR_API_KEY?: string;
  SUPPLIER_CONNECTOR_API_SECRET?: string;
  SUPPLIER_CONNECTOR_OAUTH_TOKEN_URL?: string;
  SUPPLIER_CONNECTOR_OAUTH_CLIENT_ID?: string;
  SUPPLIER_CONNECTOR_OAUTH_CLIENT_SECRET?: string;
  SUPPLIER_CONNECTOR_OAUTH_AUDIENCE?: string;
  SUPPLIER_CONNECTOR_OAUTH_SCOPE?: string;
  USER_NOTIFICATION_WEBHOOK_URL?: string;
  USER_NOTIFICATION_AUTH_MODE?: string;
  USER_NOTIFICATION_API_KEY?: string;
  USER_NOTIFICATION_API_SECRET?: string;
  USER_NOTIFICATION_OAUTH_TOKEN_URL?: string;
  USER_NOTIFICATION_OAUTH_CLIENT_ID?: string;
  USER_NOTIFICATION_OAUTH_CLIENT_SECRET?: string;
  USER_NOTIFICATION_OAUTH_AUDIENCE?: string;
  USER_NOTIFICATION_OAUTH_SCOPE?: string;
  USER_NOTIFICATION_APP_URL?: string;
  AFFILIATE_ALLOWED_DOMAINS?: string;
} {
  return {
    PI_API_KEY: process.env.PI_API_KEY,
    PI_WALLET_SEED: process.env.PI_WALLET_SEED,
    PI_WALLET_PUBLIC_KEY: process.env.PI_WALLET_PUBLIC_KEY,
    PI_EXT_WALLET_PUBLIC_KEY: process.env.PI_EXT_WALLET_PUBLIC_KEY,
    PI_EXT_WALLET_NETWORK: process.env.PI_EXT_WALLET_NETWORK,
    PI_EXT_MIN_CONFIRMATIONS: process.env.PI_EXT_MIN_CONFIRMATIONS,
    DELIVERY_CODE_ENCRYPTION_KEY: process.env.DELIVERY_CODE_ENCRYPTION_KEY,
    ADMIN_TELEGRAM_BOT_TOKEN: process.env.ADMIN_TELEGRAM_BOT_TOKEN,
    ADMIN_TELEGRAM_CHAT_ID: process.env.ADMIN_TELEGRAM_CHAT_ID,
    ADMIN_APP_URL: process.env.ADMIN_APP_URL,
    CONNECTOR_ALLOWED_HOSTS: process.env.CONNECTOR_ALLOWED_HOSTS,
    EXCHANGE_CONNECTOR_PROVIDER: process.env.EXCHANGE_CONNECTOR_PROVIDER,
    EXCHANGE_CONNECTOR_API_URL: process.env.EXCHANGE_CONNECTOR_API_URL,
    EXCHANGE_CONNECTOR_AUTH_MODE: process.env.EXCHANGE_CONNECTOR_AUTH_MODE,
    EXCHANGE_CONNECTOR_API_KEY: process.env.EXCHANGE_CONNECTOR_API_KEY,
    EXCHANGE_CONNECTOR_API_SECRET: process.env.EXCHANGE_CONNECTOR_API_SECRET,
    EXCHANGE_CONNECTOR_OAUTH_TOKEN_URL: process.env.EXCHANGE_CONNECTOR_OAUTH_TOKEN_URL,
    EXCHANGE_CONNECTOR_OAUTH_CLIENT_ID: process.env.EXCHANGE_CONNECTOR_OAUTH_CLIENT_ID,
    EXCHANGE_CONNECTOR_OAUTH_CLIENT_SECRET: process.env.EXCHANGE_CONNECTOR_OAUTH_CLIENT_SECRET,
    EXCHANGE_CONNECTOR_OAUTH_AUDIENCE: process.env.EXCHANGE_CONNECTOR_OAUTH_AUDIENCE,
    EXCHANGE_CONNECTOR_OAUTH_SCOPE: process.env.EXCHANGE_CONNECTOR_OAUTH_SCOPE,
    SUPPLIER_CONNECTOR_PROVIDER: process.env.SUPPLIER_CONNECTOR_PROVIDER,
    SUPPLIER_CONNECTOR_API_URL: process.env.SUPPLIER_CONNECTOR_API_URL,
    SUPPLIER_CONNECTOR_AUTH_MODE: process.env.SUPPLIER_CONNECTOR_AUTH_MODE,
    SUPPLIER_CONNECTOR_API_KEY: process.env.SUPPLIER_CONNECTOR_API_KEY,
    SUPPLIER_CONNECTOR_API_SECRET: process.env.SUPPLIER_CONNECTOR_API_SECRET,
    SUPPLIER_CONNECTOR_OAUTH_TOKEN_URL: process.env.SUPPLIER_CONNECTOR_OAUTH_TOKEN_URL,
    SUPPLIER_CONNECTOR_OAUTH_CLIENT_ID: process.env.SUPPLIER_CONNECTOR_OAUTH_CLIENT_ID,
    SUPPLIER_CONNECTOR_OAUTH_CLIENT_SECRET: process.env.SUPPLIER_CONNECTOR_OAUTH_CLIENT_SECRET,
    SUPPLIER_CONNECTOR_OAUTH_AUDIENCE: process.env.SUPPLIER_CONNECTOR_OAUTH_AUDIENCE,
    SUPPLIER_CONNECTOR_OAUTH_SCOPE: process.env.SUPPLIER_CONNECTOR_OAUTH_SCOPE,
    USER_NOTIFICATION_WEBHOOK_URL: process.env.USER_NOTIFICATION_WEBHOOK_URL,
    USER_NOTIFICATION_AUTH_MODE: process.env.USER_NOTIFICATION_AUTH_MODE,
    USER_NOTIFICATION_API_KEY: process.env.USER_NOTIFICATION_API_KEY,
    USER_NOTIFICATION_API_SECRET: process.env.USER_NOTIFICATION_API_SECRET,
    USER_NOTIFICATION_OAUTH_TOKEN_URL: process.env.USER_NOTIFICATION_OAUTH_TOKEN_URL,
    USER_NOTIFICATION_OAUTH_CLIENT_ID: process.env.USER_NOTIFICATION_OAUTH_CLIENT_ID,
    USER_NOTIFICATION_OAUTH_CLIENT_SECRET: process.env.USER_NOTIFICATION_OAUTH_CLIENT_SECRET,
    USER_NOTIFICATION_OAUTH_AUDIENCE: process.env.USER_NOTIFICATION_OAUTH_AUDIENCE,
    USER_NOTIFICATION_OAUTH_SCOPE: process.env.USER_NOTIFICATION_OAUTH_SCOPE,
    USER_NOTIFICATION_APP_URL: process.env.USER_NOTIFICATION_APP_URL,
    AFFILIATE_ALLOWED_DOMAINS: process.env.AFFILIATE_ALLOWED_DOMAINS,
    VITE_PI_SANDBOX: process.env.VITE_PI_SANDBOX,
    ZERO_REWARD_MODE: process.env.ZERO_REWARD_MODE,
    MARKETPLACE_ADMIN_UIDS: process.env.MARKETPLACE_ADMIN_UIDS,
    MARKETPLACE_ADMIN_EMAILS: process.env.MARKETPLACE_ADMIN_EMAILS,
    FIREBASE_SERVICE_ACCOUNT_JSON: process.env.FIREBASE_SERVICE_ACCOUNT_JSON,
    FIREBASE_CLIENT_EMAIL: process.env.FIREBASE_CLIENT_EMAIL,
    FIREBASE_PRIVATE_KEY: process.env.FIREBASE_PRIVATE_KEY,
    FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID,
    FIREBASE_DATABASE_ID: process.env.FIREBASE_DATABASE_ID,
    FIREBASE_FIRESTORE_DATABASE_ID: process.env.FIREBASE_FIRESTORE_DATABASE_ID,
    FIREBASE_WEB_API_KEY: process.env.FIREBASE_WEB_API_KEY,
  };
}

const priceLockStore = new FilePriceLockStore();

function getPriceLockSecret(): string {
  return (process.env.PRICE_LOCK_HMAC_SECRET || '').trim();
}

function sendPriceLockError(res: any, err: any) {
  if (err instanceof PriceLockError) {
    return res.status(err.status).json({
      success: false,
      error: err.message,
      code: err.code,
      details: err.details ?? null,
    });
  }
  console.error('[PRICING] errore inatteso', err);
  return res.status(500).json({ success: false, error: err?.message || 'Errore interno prezzi' });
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
    if (parsed.port && parsed.port !== '443') return false;
    if (parsed.username || parsed.password) return false;
    return parsed.hostname === 'tilecache.rainviewer.com' || parsed.hostname === 'api.rainviewer.com';
  } catch {
    return false;
  }
}

const TRANSPARENT_1X1_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

function isValidRasterImageBuffer(buf: Buffer): boolean {
  if (!buf || buf.length < 8) return false;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return true;
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
  // GIF: GIF87a / GIF89a
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return true;
  // WebP: RIFF....WEBP
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return true;
  }
  return false;
}

function resolvePiCorsOrigin(reqOrigin: string | undefined): string | null {
  const rawList = (process.env.ALLOWED_ORIGINS || '').trim();
  if (!rawList) return '*';
  const allowed = rawList.split(',').map((s) => s.trim()).filter(Boolean);
  if (allowed.length === 0) return '*';
  if (reqOrigin && allowed.includes(reqOrigin)) return reqOrigin;
  return null;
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
      const meRes = await fetch(`${PI_API_BASE}/me`, {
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
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(securityHeadersMiddleware);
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

  // 1. CORS gestito per rotte pubbliche vs API /api/pi/*, /api/auth/* e /api/wallet/*
  app.use((req, res, next) => {
    const isProtectedEndpoint =
      req.path.startsWith('/api/pi/') ||
      req.path.startsWith('/api/auth/') ||
      req.path.startsWith('/api/wallet/');
    const reqOrigin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;

    if (isProtectedEndpoint) {
      const allowedOrigin = resolvePiCorsOrigin(reqOrigin);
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

  // Limiter globale (/api/*: 500 req / 15 min) e stretto (/api/ai, /api/merchant, /api/testnet, /api/pricing, /api/osm: 120 req / 15 min) prima di tutte le rotte
  const fifteenMinutesMs = 15 * 60 * 1000;
  const globalApiLimiter = createApiRateLimiter({
    windowMs: fifteenMinutesMs,
    maxRequests: 500,
    scope: 'api-global',
  });
  const strictApiLimiter = createApiRateLimiter({
    windowMs: fifteenMinutesMs,
    maxRequests: 120,
    scope: 'api-strict',
  });
  app.use(['/api/ai', '/api/merchant', '/api/testnet', '/api/pricing', '/api/osm'], strictApiLimiter);
  app.use('/api', globalApiLimiter);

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

  // Relay WebRTC: credenziali TURN solo dal server, mai nel bundle del browser.
  app.get('/api/rtc/ice', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const turnUrls = String(process.env.TURN_URL || '')
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
    const username = String(process.env.TURN_USERNAME || '').trim();
    const credential = String(process.env.TURN_CREDENTIAL || '').trim();
    const iceServers: Array<{ urls: string[]; username?: string; credential?: string }> = [
      {
        urls: [
          'stun:stun.l.google.com:19302',
          'stun:stun1.l.google.com:19302',
          'stun:stun2.l.google.com:19302',
        ],
      },
    ];
    const turnConfigured = turnUrls.length > 0 && Boolean(username) && Boolean(credential);
    if (turnConfigured) {
      iceServers.push({ urls: turnUrls, username, credential });
    }
    res.json({ success: true, turnConfigured, iceServers });
  });

  // Identità della build servita: risponde a "quale versione è online".
  app.get('/api/version', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    const versionFile = path.join(process.cwd(), 'dist', 'version.json');
    try {
      if (fs.existsSync(versionFile)) {
        const info = JSON.parse(fs.readFileSync(versionFile, 'utf8'));
        return res.status(200).json({ success: true, source: 'dist/version.json', ...info });
      }
    } catch (error) {
      return res.status(500).json({
        success: false,
        error: `version.json illeggibile: ${(error as Error)?.message || 'errore'}`,
      });
    }
    const git = (command: string) => {
      try {
        return execSync(`git ${command}`, {
          cwd: process.cwd(),
          stdio: ['ignore', 'pipe', 'ignore'],
        })
          .toString()
          .trim();
      } catch {
        return '';
      }
    };
    const commit = process.env.GIT_COMMIT || process.env.GITHUB_SHA || git('rev-parse HEAD') || 'unknown';
    return res.status(200).json({
      success: true,
      source: 'runtime-git',
      commit,
      shortCommit: commit.slice(0, 7),
      branch: process.env.GIT_BRANCH || process.env.GITHUB_REF_NAME || git('rev-parse --abbrev-ref HEAD') || 'unknown',
      builtAt: new Date().toISOString(),
      dirty: Boolean(git('status --porcelain')),
    });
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

  // Stato integrazioni esterne (solo booleani, nessun segreto esposto)
  app.get('/api/integrations/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    return res.status(200).json(buildIntegrationsStatus(process.env));
  });

  // Prezzi internazionali e blocco prezzo HMAC (PRICE_LOCKED)
  app.get('/api/pricing/countries', (_req, res) => {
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
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.status(200).json({
      success: true,
      schema: PRICE_LOCK_SCHEMA,
      count: countries.length,
      B: BASE_PRICE_USD,
      B_currency: 'USD',
      launchCoefficient: LAUNCH_COEFFICIENT,
      formula: 'Math.ceil((B * I * 0.5 * fattoreDurata / P) * 100) / 100',
      durations: SUPPORTED_DURATIONS.map((days) => ({ days, factor: DURATION_FACTORS[days] })),
      countries,
    });
  });

  app.get('/api/pricing/currencies', async (_req, res) => {
    try {
      const catalog = await getCurrencyCatalog();
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.status(200).json({ success: true, ...catalog });
    } catch (err: any) {
      return res.status(503).json({
        success: false,
        error: err?.message || 'Catalogo valute temporaneamente non disponibile',
      });
    }
  });

  app.get('/api/pricing/quote', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    try {
      const quote = await computePricingQuote({
        countryCode: (req.query?.countryCode as string) || 'IT',
        durationDays: req.query?.durationDays ? Number(req.query.durationDays) : 7,
      });
      return res.status(200).json({
        success: true,
        sandbox: process.env.VITE_PI_SANDBOX === 'true',
        ...quote,
      });
    } catch (err) {
      return sendPriceLockError(res, err);
    }
  });

  app.post('/api/pricing/lock', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    try {
      const lock = await createPriceLock(
        {
          countryCode: req.body?.countryCode,
          durationDays: req.body?.durationDays,
        },
        { store: priceLockStore, secret: getPriceLockSecret() }
      );
      return res.status(201).json({ success: true, lock });
    } catch (err) {
      return sendPriceLockError(res, err);
    }
  });

  app.get('/api/pricing/lock/:id', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    try {
      const lock = await getPriceLock(req.params.id, {
        store: priceLockStore,
        secret: getPriceLockSecret(),
      });
      return res.status(200).json({ success: true, lock });
    } catch (err) {
      return sendPriceLockError(res, err);
    }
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
      const meRes = await fetch(`${PI_API_BASE}/me`, {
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
      const meRes = await fetch(`${PI_API_BASE}/me`, {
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
    const planId = String(req.body?.planId || '').toUpperCase().trim();
    const expectedPricePi = COMMERCIAL_PLAN_PRICES_PI[planId];
    if (!expectedPricePi) {
      return res.status(400).json({
        success: false,
        verified: false,
        error: 'Piano commerciale non valido (ammessi: BASE, VIP, PREMIUM).',
      });
    }

    if (req.body?.expectedAmountPi !== undefined && Number(req.body.expectedAmountPi) !== expectedPricePi) {
      return res.status(400).json({
        success: false,
        verified: false,
        error: `Importo non coerente con il listino ufficiale per il piano ${planId} (${expectedPricePi} π).`,
      });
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

    try {
      const upstream = await fetch(`${PI_API_BASE}/payments/${encodeURIComponent(paymentId)}`, {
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

      const settledAmount = Number(paymentData?.amount ?? 0);
      const isCompleted = Boolean(paymentData?.status?.developer_completed || paymentData?.transaction?.txid);
      if (!isCompleted || settledAmount < expectedPricePi) {
        return res.status(409).json({
          success: false,
          verified: false,
          error: `Pagamento non completato o importo inferiore (${settledAmount} π < ${expectedPricePi} π).`,
        });
      }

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
        signal: AbortSignal.timeout(8000),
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

  // MET Norway Locationforecast 2.0 (/api/weather/metno) - Cache 20 min, CC BY 4.0
  const metnoWeatherCache = new Map<string, { data: any; timestamp: number }>();
  app.get('/api/weather/metno', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng ?? req.query.lon);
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
        signal: AbortSignal.timeout(9000),
      });
      if (!upstream.ok) {
        return res.status(upstream.status).json({ error: `MET Norway HTTP ${upstream.status}` });
      }
      const json: any = await upstream.json();
      const rawSeries = Array.isArray(json?.properties?.timeseries) ? json.properties.timeseries : [];
      const instant = rawSeries[0]?.data?.instant?.details || {};
      const next1h = rawSeries[0]?.data?.next_1_hours || {};
      const next6h = rawSeries[0]?.data?.next_6_hours || {};

      const temp = typeof instant.air_temperature === 'number' ? instant.air_temperature : null;
      const windSpeed = typeof instant.wind_speed === 'number' ? instant.wind_speed : null;
      const windDir = typeof instant.wind_from_direction === 'number' ? instant.wind_from_direction : null;
      const precip1h = typeof next1h?.details?.precipitation_amount === 'number' ? next1h.details.precipitation_amount : 0;
      const precipProb = typeof next1h?.details?.probability_of_precipitation === 'number'
        ? next1h.details.probability_of_precipitation
        : typeof next6h?.details?.probability_of_precipitation === 'number'
        ? next6h.details.probability_of_precipitation
        : null;
      const precipitationType = precip1h > 0 && temp !== null ? (temp <= 1.5 ? 'snow' : 'rain') : 'none';
      const symbolCode = next1h?.summary?.symbol_code || next6h?.summary?.symbol_code || 'clearsky_day';

      const payload = {
        source: 'MET Norway Locationforecast 2.0 (CC BY 4.0)',
        coordinates: { lat: roundLat, lng: roundLng },
        temperature: temp !== null ? Math.round(temp * 10) / 10 : null,
        humidity: typeof instant.relative_humidity === 'number' ? Math.round(instant.relative_humidity) : null,
        pressure: typeof instant.air_pressure_at_sea_level === 'number' ? Math.round(instant.air_pressure_at_sea_level) : null,
        cloudCover: typeof instant.cloud_area_fraction === 'number' ? Math.round(instant.cloud_area_fraction) : null,
        windSpeedKmh: windSpeed !== null ? Math.round(windSpeed * 3.6 * 10) / 10 : null,
        windDirectionDeg: windDir !== null ? Math.round(windDir) : null,
        precipitationMm: precip1h,
        precipitationProbability: precipProb,
        precipitationType,
        symbolCode,
        isDay: !symbolCode.includes('_night'),
        timeseries: rawSeries.map((t: any) => ({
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

  // Batch MET Norway (/api/weather/batch) - Ritorna temperature reali in parallelo per regioni/città visibili sulla cartina
  app.post('/api/weather/batch', async (req, res) => {
    const rawPoints = Array.isArray(req.body?.points) ? req.body.points : [];
    if (rawPoints.length === 0) {
      return res.status(200).json({ source: 'MET Norway Locationforecast 2.0 (CC BY 4.0)', items: [] });
    }

    const safePoints = rawPoints
      .slice(0, 16)
      .map((p: any, idx: number) => ({
        id: String(p?.id || `pt_${idx}`).slice(0, 64),
        label: String(p?.label || '').slice(0, 60),
        lat: Number(p?.lat),
        lng: Number(p?.lng ?? p?.lon),
      }))
      .filter((p: any) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.lat >= -90 && p.lat <= 90 && p.lng >= -180 && p.lng <= 180);

    if (safePoints.length === 0) {
      return res.status(400).json({ error: 'Nessuna coordinata valida per batch meteo' });
    }

    const now = Date.now();
    const items = await Promise.all(
      safePoints.map(async (pt: { id: string; label: string; lat: number; lng: number }) => {
        const roundLat = Number(pt.lat.toFixed(4));
        const roundLng = Number(pt.lng.toFixed(4));
        const cacheKey = `${roundLat},${roundLng}`;
        const cached = metnoWeatherCache.get(cacheKey);
        if (cached && now - cached.timestamp < 20 * 60 * 1000) {
          const d = cached.data;
          return {
            id: pt.id,
            label: pt.label,
            lat: roundLat,
            lng: roundLng,
            temperature: d.temperature,
            symbolCode: d.symbolCode,
            isDay: d.isDay,
            windSpeedKmh: d.windSpeedKmh,
            precipitationMm: d.precipitationMm,
            precipitationType: d.precipitationType,
            isRealData: true,
          };
        }

        try {
          const url = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${roundLat}&lon=${roundLng}`;
          const upstream = await fetch(url, {
            headers: {
              'User-Agent': 'HAVE2WANT-PLUS/2.0 (https://have2want.app; contact@have2want.app)',
              Accept: 'application/json',
            },
            redirect: 'error',
            signal: AbortSignal.timeout(7000),
          });
          if (!upstream.ok) return null;
          const json: any = await upstream.json();
          const rawSeries = Array.isArray(json?.properties?.timeseries) ? json.properties.timeseries : [];
          const instant = rawSeries[0]?.data?.instant?.details || {};
          const next1h = rawSeries[0]?.data?.next_1_hours || {};
          const next6h = rawSeries[0]?.data?.next_6_hours || {};
          const temp = typeof instant.air_temperature === 'number' ? instant.air_temperature : null;
          const windSpeed = typeof instant.wind_speed === 'number' ? instant.wind_speed : null;
          const windDir = typeof instant.wind_from_direction === 'number' ? instant.wind_from_direction : null;
          const precip1h = typeof next1h?.details?.precipitation_amount === 'number' ? next1h.details.precipitation_amount : 0;
          const precipProb = typeof next1h?.details?.probability_of_precipitation === 'number'
            ? next1h.details.probability_of_precipitation
            : typeof next6h?.details?.probability_of_precipitation === 'number'
            ? next6h.details.probability_of_precipitation
            : null;
          const precipitationType = precip1h > 0 && temp !== null ? (temp <= 1.5 ? 'snow' : 'rain') : 'none';
          const symbolCode = next1h?.summary?.symbol_code || next6h?.summary?.symbol_code || 'clearsky_day';

          const payload = {
            source: 'MET Norway Locationforecast 2.0 (CC BY 4.0)',
            coordinates: { lat: roundLat, lng: roundLng },
            temperature: temp !== null ? Math.round(temp * 10) / 10 : null,
            humidity: typeof instant.relative_humidity === 'number' ? Math.round(instant.relative_humidity) : null,
            pressure: typeof instant.air_pressure_at_sea_level === 'number' ? Math.round(instant.air_pressure_at_sea_level) : null,
            cloudCover: typeof instant.cloud_area_fraction === 'number' ? Math.round(instant.cloud_area_fraction) : null,
            windSpeedKmh: windSpeed !== null ? Math.round(windSpeed * 3.6 * 10) / 10 : null,
            windDirectionDeg: windDir !== null ? Math.round(windDir) : null,
            precipitationMm: precip1h,
            precipitationProbability: precipProb,
            precipitationType,
            symbolCode,
            isDay: !symbolCode.includes('_night'),
            timeseries: rawSeries.map((t: any) => ({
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

          return {
            id: pt.id,
            label: pt.label,
            lat: roundLat,
            lng: roundLng,
            temperature: payload.temperature,
            symbolCode: payload.symbolCode,
            isDay: payload.isDay,
            windSpeedKmh: payload.windSpeedKmh,
            precipitationMm: payload.precipitationMm,
            precipitationType: payload.precipitationType,
            isRealData: true,
          };
        } catch {
          return null;
        }
      })
    );

    res.setHeader('Cache-Control', 'public, max-age=600');
    return res.status(200).json({
      source: 'MET Norway Locationforecast 2.0 (CC BY 4.0)',
      items: items.filter(Boolean),
      lastUpdated: new Date().toISOString(),
    });
  });

  // MET Norway Oceanforecast 2.0 (/api/weather/metno-ocean) - Cache 20 min
  const metnoOceanCache = new Map<string, { data: any; timestamp: number }>();
  app.get('/api/weather/metno-ocean', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng ?? req.query.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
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
        signal: AbortSignal.timeout(9000),
      });

      if (upstream.status === 422) {
        const inlandOrUncovered = {
          isCoastal: false,
          source: 'MET Norway Oceanforecast 2.0 (CC BY 4.0)',
          waveHeightMeters: null,
          waveDirectionDeg: null,
          seaWaterTemperature: null,
          seaState: { label: 'Entroterra / Fuori griglia marina', badge: 'N/D', level: 0 },
          note: 'Località nell\'entroterra o fuori dalla griglia oceanica coperta da MET Norway.',
          lastUpdated: new Date().toISOString(),
        };
        metnoOceanCache.set(cacheKey, { data: inlandOrUncovered, timestamp: now });
        res.setHeader('Cache-Control', 'public, max-age=1200');
        return res.status(200).json(inlandOrUncovered);
      }

      if (!upstream.ok) {
        return res.status(upstream.status).json({ error: `MET Norway Ocean HTTP ${upstream.status}` });
      }

      const json: any = await upstream.json();
      const details = json?.properties?.timeseries?.[0]?.data?.instant?.details || {};
      const waveHeight = typeof details.sea_surface_wave_height === 'number' ? details.sea_surface_wave_height : null;
      const waveDir = typeof details.sea_surface_wave_from_direction === 'number' ? details.sea_surface_wave_from_direction : null;
      const waterTemp = typeof details.sea_water_temperature === 'number' ? details.sea_water_temperature : null;

      const payload = {
        isCoastal: waveHeight !== null || waterTemp !== null,
        source: 'MET Norway Oceanforecast 2.0 (CC BY 4.0)',
        waveHeightMeters: waveHeight !== null ? Math.round(waveHeight * 100) / 100 : null,
        waveDirectionDeg: waveDir !== null ? Math.round(waveDir) : null,
        seaWaterTemperature: waterTemp !== null ? Math.round(waterTemp * 10) / 10 : null,
        seaState: waveHeight === null
          ? { label: 'Non rilevato', badge: 'N/D', level: 0 }
          : waveHeight < 0.2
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

  // DWD Open Data Radar Compositi (/api/weather/dwd-radar) - Timeline frame precipitazioni (pioggia/neve)
  let dwdTimelineCache: { data: any; timestamp: number } | null = null;
  app.get('/api/weather/dwd-radar', async (_req, res) => {
    const now = Date.now();
    if (dwdTimelineCache && now - dwdTimelineCache.timestamp < 3 * 60 * 1000) {
      res.setHeader('Cache-Control', 'public, max-age=180');
      return res.status(200).json(dwdTimelineCache.data);
    }

    const frames = [];
    const baseTime = Math.floor(now / (10 * 60 * 1000)) * (10 * 60 * 1000);
    for (let i = 6; i >= 0; i--) {
      const timeMs = baseTime - i * 10 * 60 * 1000;
      frames.push({
        time: new Date(timeMs).toISOString(),
        timestamp: timeMs,
        isNowcast: false,
        label: i === 0 ? 'Adesso' : `${i * 10} min fa`,
        wmsLayer: 'dwd:Niederschlagsradar',
      });
    }
    frames.push({
      time: new Date(baseTime + 30 * 60 * 1000).toISOString(),
      timestamp: baseTime + 30 * 60 * 1000,
      isNowcast: true,
      label: '+30 min Nowcast',
      wmsLayer: 'dwd:RADOLAN-RY',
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
  });

  // Proxy sicuro tile DWD WMS: valida sempre i magic byte PNG/immagine evitando ServiceExceptionReport XML/HTML (InvalidStateError)
  app.get('/api/weather/dwd-radar/tile', async (req, res) => {
    const rawLayer = typeof req.query.layers === 'string' ? req.query.layers.trim() : 'dwd:Niederschlagsradar';
    const layerMap: Record<string, string> = {
      'dwd:Niederschlagsradar': 'dwd:Niederschlagsradar',
      'dwd:RADOLAN-RY': 'dwd:RADOLAN-RY',
      'dwd:Radarfilm_Aktuell': 'dwd:Niederschlagsradar',
      'dwd:FX-Produkt': 'dwd:Niederschlagsradar',
    };
    const safeLayer = layerMap[rawLayer] || 'dwd:Niederschlagsradar';

    const rawBbox = typeof req.query.bbox === 'string' ? req.query.bbox : '';
    const bboxParts = rawBbox.split(',').map((v) => Number(v.trim()));
    if (bboxParts.length !== 4 || bboxParts.some((n) => !Number.isFinite(n))) {
      return res.status(400).json({ error: 'Parametro bbox non valido per tile DWD.' });
    }

    const reqWidth = Math.min(512, Math.max(64, Number(req.query.width) || 256));
    const reqHeight = Math.min(512, Math.max(64, Number(req.query.height) || 256));

    try {
      const targetUrl = `https://maps.dwd.de/geoserver/dwd/wms?service=WMS&version=1.3.0&request=GetMap&layers=${encodeURIComponent(
        safeLayer
      )}&styles=&format=image/png&transparent=true&crs=EPSG:3857&width=${reqWidth}&height=${reqHeight}&bbox=${bboxParts.join(',')}`;
      const upstream = await fetch(targetUrl, {
        redirect: 'error',
        signal: AbortSignal.timeout(7000),
      });
      const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
      if (upstream.ok && contentType.startsWith('image/')) {
        const buf = Buffer.from(await upstream.arrayBuffer());
        if (isValidRasterImageBuffer(buf)) {
          res.setHeader('Content-Type', contentType);
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.setHeader('Cache-Control', 'public, max-age=180');
          return res.status(200).send(buf);
        }
      }
    } catch {
      // Fallback trasparente sicuro: impedisce InvalidStateError su createImageBitmap in MapLibre
    }

    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'public, max-age=60');
    return res.status(200).send(TRANSPARENT_1X1_PNG);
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

      const ISO_OID_TO_COUNTRY: Record<string, { code: string; name: string }> = {
        '578': { code: 'NO', name: 'Norvegia' },
        '380': { code: 'IT', name: 'Italia' },
        '250': { code: 'FR', name: 'Francia' },
        '276': { code: 'DE', name: 'Germania' },
        '724': { code: 'ES', name: 'Spagna' },
        '756': { code: 'CH', name: 'Svizzera' },
        '040': { code: 'AT', name: 'Austria' },
        '826': { code: 'GB', name: 'Regno Unito' },
        '752': { code: 'SE', name: 'Svezia' },
        '246': { code: 'FI', name: 'Finlandia' },
        '208': { code: 'DK', name: 'Danimarca' },
        '352': { code: 'IS', name: 'Islanda' },
      };
      const EVENT_LABEL_IT: Record<string, string> = {
        gale: 'Burrasca / Vento forte',
        wind: 'Vento forte',
        icing: 'Ghiaccio',
        snow: 'Neve',
        blowingSnow: 'Bufera di neve',
        rain: 'Pioggia intensa',
        thunderstorm: 'Temporale',
        lightning: 'Fulmini',
        flood: 'Alluvione',
        forestFire: 'Incendio boschivo',
        forestfire: 'Incendio boschivo',
        avalanches: 'Valanghe',
        polarLow: 'Depressione polare',
        stormSurge: 'Mareggiata',
        drivingConditions: 'Strade ghiacciate / Difficili',
      };
      const inferCountryFromAlert = (idStr: string) => {
        const oidMatch = idStr.match(/^2\.49\.0\.1\.(\d{3})\./);
        if (oidMatch && ISO_OID_TO_COUNTRY[oidMatch[1]]) {
          return ISO_OID_TO_COUNTRY[oidMatch[1]];
        }
        if (idStr.startsWith('2.49.0.1.578')) {
          return { code: 'NO', name: 'Norvegia' };
        }
        return null;
      };

      const alerts = matched.slice(0, 15).map((f: any) => {
        const p = f?.properties || {};
        const center = getGeometryCenter(f?.geometry);
        const rawId = String(p.id || f?.id || '');
        const rawEvent = String(p.event || p.eventAwarenessName || 'Allerta meteo');
        const inferredCountry = inferCountryFromAlert(rawId);
        const eventKey = rawEvent.trim();
        const eventLabel =
          EVENT_LABEL_IT[eventKey] ||
          EVENT_LABEL_IT[eventKey.toLowerCase()] ||
          String(p.eventAwarenessName || rawEvent);
        return {
          id: rawId,
          event: rawEvent,
          eventLabel,
          title: String(p.title || p.eventAwarenessName || rawEvent || 'Allerta ufficiale'),
          area: String(p.area || ''),
          countryCode: inferredCountry?.code || null,
          country: inferredCountry?.name || null,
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

  // Meteo Neve Globale & Alpi (/api/weather/snow) - Cache 15 min, solo dati reali MET Norway Locationforecast 2.0
  const SNOW_STATIONS: Array<{
    id: string;
    name: string;
    region: string;
    country: string;
    countryCode: string;
    lat: number;
    lng: number;
    elevationM: number;
  }> = [
    { id: 'livigno', name: 'Livigno', region: 'Lombardia', country: 'Italia', countryCode: 'IT', lat: 46.5386, lng: 10.1357, elevationM: 1816 },
    { id: 'cortina', name: "Cortina d'Ampezzo", region: 'Veneto', country: 'Italia', countryCode: 'IT', lat: 46.5405, lng: 12.1357, elevationM: 1224 },
    { id: 'cervinia', name: 'Breuil-Cervinia', region: "Valle d'Aosta", country: 'Italia', countryCode: 'IT', lat: 45.9347, lng: 7.6311, elevationM: 2050 },
    { id: 'courmayeur', name: 'Courmayeur', region: "Valle d'Aosta", country: 'Italia', countryCode: 'IT', lat: 45.7969, lng: 6.9689, elevationM: 1224 },
    { id: 'campiglio', name: 'Madonna di Campiglio', region: 'Trentino', country: 'Italia', countryCode: 'IT', lat: 46.2292, lng: 10.8266, elevationM: 1550 },
    { id: 'bormio', name: 'Bormio', region: 'Lombardia', country: 'Italia', countryCode: 'IT', lat: 46.4682, lng: 10.3709, elevationM: 1225 },
    { id: 'abetone', name: 'Abetone', region: 'Toscana', country: 'Italia', countryCode: 'IT', lat: 44.1456, lng: 10.6656, elevationM: 1388 },
    { id: 'roccaraso', name: 'Roccaraso', region: 'Abruzzo', country: 'Italia', countryCode: 'IT', lat: 41.8475, lng: 14.0792, elevationM: 1236 },
    { id: 'etna', name: 'Etna Nord (Piano Provenzana)', region: 'Sicilia', country: 'Italia', countryCode: 'IT', lat: 37.7955, lng: 15.0369, elevationM: 1810 },
    { id: 'zermatt', name: 'Zermatt', region: 'Vallese', country: 'Svizzera', countryCode: 'CH', lat: 46.0207, lng: 7.7491, elevationM: 1620 },
    { id: 'stmoritz', name: 'St. Moritz', region: 'Grigioni', country: 'Svizzera', countryCode: 'CH', lat: 46.4908, lng: 9.8355, elevationM: 1822 },
    { id: 'chamonix', name: 'Chamonix-Mont-Blanc', region: 'Alpi Francesi', country: 'Francia', countryCode: 'FR', lat: 45.9237, lng: 6.8694, elevationM: 1035 },
    { id: 'innsbruck', name: 'Innsbruck (Nordkette)', region: 'Tirolo', country: 'Austria', countryCode: 'AT', lat: 47.2692, lng: 11.4041, elevationM: 1905 },
    { id: 'tromso', name: 'Tromsø', region: 'Norvegia del Nord', country: 'Norvegia', countryCode: 'NO', lat: 69.6492, lng: 18.9553, elevationM: 50 },
    { id: 'reykjavik_snow', name: 'Akureyri', region: 'Islanda del Nord', country: 'Islanda', countryCode: 'IS', lat: 65.6835, lng: -18.1105, elevationM: 40 },
    { id: 'niseko', name: 'Niseko', region: 'Hokkaido', country: 'Giappone', countryCode: 'JP', lat: 42.862, lng: 140.6992, elevationM: 300 },
    { id: 'aspen', name: 'Aspen', region: 'Colorado', country: 'Stati Uniti', countryCode: 'US', lat: 39.1911, lng: -106.8175, elevationM: 2438 },
    { id: 'banff', name: 'Banff', region: 'Alberta', country: 'Canada', countryCode: 'CA', lat: 51.1784, lng: -115.5708, elevationM: 1383 },
  ];

  let snowOverviewCache: { data: any; timestamp: number } | null = null;
  app.get('/api/weather/snow', async (_req, res) => {
    const now = Date.now();
    if (snowOverviewCache && now - snowOverviewCache.timestamp < 15 * 60 * 1000) {
      res.setHeader('Cache-Control', 'public, max-age=900');
      return res.status(200).json(snowOverviewCache.data);
    }

    try {
      const results = await Promise.all(
        SNOW_STATIONS.map(async (st) => {
          try {
            const url = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${st.lat.toFixed(4)}&lon=${st.lng.toFixed(4)}`;
            const upstream = await fetch(url, {
              headers: {
                'User-Agent': 'HAVE2WANT-PLUS/2.0 (https://have2want.app; contact@have2want.app)',
                Accept: 'application/json',
              },
              redirect: 'error',
              signal: AbortSignal.timeout(8000),
            });
            if (!upstream.ok) return null;
            const json: any = await upstream.json();
            const rawSeries = Array.isArray(json?.properties?.timeseries) ? json.properties.timeseries : [];
            if (rawSeries.length === 0) return null;

            const instant = rawSeries[0]?.data?.instant?.details || {};
            const next1h = rawSeries[0]?.data?.next_1_hours || {};
            const next6h = rawSeries[0]?.data?.next_6_hours || {};
            const temp = typeof instant.air_temperature === 'number' ? instant.air_temperature : null;
            const windSpeedMs = typeof instant.wind_speed === 'number' ? instant.wind_speed : null;
            const cloudCover = typeof instant.cloud_area_fraction === 'number' ? Math.round(instant.cloud_area_fraction) : null;
            const humidity = typeof instant.relative_humidity === 'number' ? Math.round(instant.relative_humidity) : null;
            const precipNowMm = typeof next1h?.details?.precipitation_amount === 'number'
              ? next1h.details.precipitation_amount
              : typeof next6h?.details?.precipitation_amount === 'number'
              ? next6h.details.precipitation_amount / 6
              : 0;
            const symbolCode = String(next1h?.summary?.symbol_code || next6h?.summary?.symbol_code || 'cloudy');
            const isSnowSymbol = symbolCode.toLowerCase().includes('snow') || symbolCode.toLowerCase().includes('sleet');
            const isSnowingNow = isSnowSymbol || (precipNowMm > 0 && temp !== null && temp <= 1.5);
            const isBelowFreezing = temp !== null && temp <= 0;

            let snowNext24hMm = 0;
            let snowNext72hMm = 0;
            let minTemp24h: number | null = temp;
            const nowMs = Date.now();
            for (const entry of rawSeries) {
              const tMs = Date.parse(entry?.time || '');
              if (!Number.isFinite(tMs)) continue;
              const diffH = (tMs - nowMs) / 3600000;
              if (diffH < -1 || diffH > 72) continue;
              const dTemp = entry?.data?.instant?.details?.air_temperature;
              const dSym = String(entry?.data?.next_1_hours?.summary?.symbol_code || entry?.data?.next_6_hours?.summary?.symbol_code || '').toLowerCase();
              const dPrecip = entry?.data?.next_1_hours?.details?.precipitation_amount;
              if (diffH <= 24 && typeof dTemp === 'number') {
                if (minTemp24h === null || dTemp < minTemp24h) minTemp24h = dTemp;
              }
              const stepMm = typeof dPrecip === 'number' ? dPrecip : 0;
              if (stepMm > 0 && (dSym.includes('snow') || dSym.includes('sleet') || (typeof dTemp === 'number' && dTemp <= 1.5))) {
                snowNext72hMm += stepMm;
                if (diffH <= 24) snowNext24hMm += stepMm;
              }
            }

            return {
              ...st,
              temperature: temp !== null ? Math.round(temp * 10) / 10 : null,
              minTemp24h: minTemp24h !== null ? Math.round(minTemp24h * 10) / 10 : null,
              windSpeedKmh: windSpeedMs !== null ? Math.round(windSpeedMs * 3.6) : null,
              humidity,
              cloudCover,
              symbolCode,
              precipitationNowMm: Math.round(precipNowMm * 10) / 10,
              isSnowingNow,
              isBelowFreezing,
              snowNext24hMm: Math.round(snowNext24hMm * 10) / 10,
              snowNext72hMm: Math.round(snowNext72hMm * 10) / 10,
              hasSnowForecast24h: snowNext24hMm >= 0.2,
              source: 'MET Norway Locationforecast 2.0 (CC BY 4.0)',
            };
          } catch {
            return null;
          }
        })
      );

      const stations = results
        .filter((s): s is NonNullable<typeof s> => Boolean(s))
        .sort((a, b) => {
          if (a.isSnowingNow !== b.isSnowingNow) return a.isSnowingNow ? -1 : 1;
          if (b.snowNext24hMm !== a.snowNext24hMm) return b.snowNext24hMm - a.snowNext24hMm;
          return (a.temperature ?? 99) - (b.temperature ?? 99);
        });

      const payload = {
        source: 'MET Norway Locationforecast 2.0 (CC BY 4.0)',
        stations,
        summary: {
          total: stations.length,
          snowingNowCount: stations.filter((s) => s.isSnowingNow).length,
          belowFreezingCount: stations.filter((s) => s.isBelowFreezing).length,
          forecast24hCount: stations.filter((s) => s.hasSnowForecast24h).length,
        },
        note: 'Dati di temperatura, precipitazione e previsione neve in tempo reale. Altezza manto nevoso al suolo non fornita da MET Norway.',
        lastUpdated: new Date().toISOString(),
      };

      snowOverviewCache = { data: payload, timestamp: now };
      res.setHeader('Cache-Control', 'public, max-age=900');
      return res.status(200).json(payload);
    } catch (err: any) {
      return res.status(502).json({ source: 'MET Norway', stations: [], error: err?.message || 'Errore upstream neve' });
    }
  });

  // Stato dei Mari Globale & Mediterraneo (/api/weather/marine-overview) - Cache 20 min
  // Usa MET Norway Oceanforecast 2.0 sui mari coperti e Open-Meteo Marine (gratuito, senza chiave) per Mediterraneo e bacini mondiali
  const MARINE_BASINS: Array<{
    id: string;
    name: string;
    area: string;
    isItaly: boolean;
    lat: number;
    lng: number;
  }> = [
    { id: 'ligure', name: 'Mar Ligure', area: 'Genova · Liguria', isItaly: true, lat: 44.15, lng: 8.85 },
    { id: 'tirreno_nord', name: 'Mar Tirreno Settentrionale', area: 'Elba · Toscana', isItaly: true, lat: 42.65, lng: 10.65 },
    { id: 'tirreno_centro', name: 'Mar Tirreno Centrale', area: 'Roma · Napoli', isItaly: true, lat: 40.95, lng: 13.1 },
    { id: 'tirreno_sud', name: 'Mar Tirreno Meridionale', area: 'Palermo · Eolie', isItaly: true, lat: 38.65, lng: 14.3 },
    { id: 'adriatico_nord', name: 'Mar Adriatico Settentrionale', area: 'Venezia · Trieste', isItaly: true, lat: 45.2, lng: 13.0 },
    { id: 'adriatico_sud', name: 'Mar Adriatico Meridionale', area: 'Bari · Gargano', isItaly: true, lat: 41.35, lng: 17.25 },
    { id: 'ionio', name: 'Mar Ionio', area: 'Catania · Reggio Calabria', isItaly: true, lat: 37.55, lng: 16.0 },
    { id: 'sicilia', name: 'Canale di Sicilia', area: 'Trapani · Malta', isItaly: true, lat: 36.8, lng: 12.6 },
    { id: 'sardegna', name: 'Mar di Sardegna', area: 'Alghero · Costa Ovest', isItaly: true, lat: 40.3, lng: 7.9 },
    { id: 'med_occ', name: 'Mediterraneo Occidentale', area: 'Barcellona · Baleari', isItaly: false, lat: 40.2, lng: 2.5 },
    { id: 'egeo', name: 'Mar Egeo', area: 'Atene · Cicladi', isItaly: false, lat: 37.2, lng: 24.8 },
    { id: 'nord_sea', name: 'Mare del Nord', area: 'Bergen · Norvegia', isItaly: false, lat: 59.5, lng: 4.5 },
    { id: 'atlantico_pt', name: 'Oceano Atlantico', area: 'Lisbona · Portogallo', isItaly: false, lat: 38.6, lng: -9.8 },
    { id: 'atlantico_us', name: 'Oceano Atlantico Occidentale', area: 'Miami · Florida', isItaly: false, lat: 25.8, lng: -79.7 },
    { id: 'pacifico_jp', name: 'Oceano Pacifico', area: 'Tokyo · Giappone', isItaly: false, lat: 34.8, lng: 140.2 },
  ];

  const computeSeaStateServer = (waveHeight: number | null) => {
    if (waveHeight === null || !Number.isFinite(waveHeight)) {
      return { label: 'Non rilevato', badge: 'N/D', level: 0 };
    }
    if (waveHeight < 0.2) return { label: 'Calmo', badge: 'Forza 0', level: 0 };
    if (waveHeight < 0.6) return { label: 'Quasi calmo', badge: 'Forza 1-2', level: 1 };
    if (waveHeight < 1.25) return { label: 'Poco mosso', badge: 'Forza 3', level: 2 };
    if (waveHeight < 2.5) return { label: 'Mosso', badge: 'Forza 4', level: 3 };
    if (waveHeight < 4.0) return { label: 'Molto mosso', badge: 'Forza 5', level: 4 };
    return { label: 'Agitato / Grosso', badge: 'Forza 6+', level: 5 };
  };

  let marineOverviewCache: { data: any; timestamp: number } | null = null;
  app.get('/api/weather/marine-overview', async (_req, res) => {
    const now = Date.now();
    if (marineOverviewCache && now - marineOverviewCache.timestamp < 20 * 60 * 1000) {
      res.setHeader('Cache-Control', 'public, max-age=1200');
      return res.status(200).json(marineOverviewCache.data);
    }

    try {
      const results = await Promise.all(
        MARINE_BASINS.map(async (basin) => {
          // 1. Prova prima MET Norway Oceanforecast 2.0 (eccellente su Mare del Nord / Nord Atlantico)
          try {
            const metUrl = `https://api.met.no/weatherapi/oceanforecast/2.0/complete?lat=${basin.lat.toFixed(4)}&lon=${basin.lng.toFixed(4)}`;
            const metRes = await fetch(metUrl, {
              headers: {
                'User-Agent': 'HAVE2WANT-PLUS/2.0 (https://have2want.app; contact@have2want.app)',
                Accept: 'application/json',
              },
              redirect: 'error',
              signal: AbortSignal.timeout(7000),
            });
            if (metRes.ok) {
              const json: any = await metRes.json();
              const details = json?.properties?.timeseries?.[0]?.data?.instant?.details || {};
              const waveHeight = typeof details.sea_surface_wave_height === 'number' ? Math.round(details.sea_surface_wave_height * 100) / 100 : null;
              const waveDir = typeof details.sea_surface_wave_from_direction === 'number' ? Math.round(details.sea_surface_wave_from_direction) : null;
              const waterTemp = typeof details.sea_water_temperature === 'number' ? Math.round(details.sea_water_temperature * 10) / 10 : null;
              if (waveHeight !== null || waterTemp !== null) {
                return {
                  ...basin,
                  isCoastal: true,
                  waveHeightMeters: waveHeight,
                  waveDirectionDeg: waveDir,
                  wavePeriodSec: null,
                  seaWaterTemperature: waterTemp,
                  seaState: computeSeaStateServer(waveHeight),
                  source: 'MET Norway Oceanforecast 2.0',
                };
              }
            }
          } catch {
            // Prosegue con Open-Meteo Marine per bacini fuori griglia MET Norway (es. Mediterraneo)
          }

          // 2. Open-Meteo Marine API (reale, gratuita, copertura Mediterraneo e oceani globali)
          try {
            const omUrl = `https://marine-api.open-meteo.com/v1/marine?latitude=${basin.lat.toFixed(4)}&longitude=${basin.lng.toFixed(4)}&current=wave_height,wave_direction,wave_period,sea_surface_temperature`;
            const omRes = await fetch(omUrl, {
              redirect: 'error',
              signal: AbortSignal.timeout(7000),
            });
            if (omRes.ok) {
              const omJson: any = await omRes.json();
              const cur = omJson?.current || {};
              const waveHeight = typeof cur.wave_height === 'number' ? Math.round(cur.wave_height * 100) / 100 : null;
              const waveDir = typeof cur.wave_direction === 'number' ? Math.round(cur.wave_direction) : null;
              const wavePeriod = typeof cur.wave_period === 'number' ? Math.round(cur.wave_period * 10) / 10 : null;
              const waterTemp = typeof cur.sea_surface_temperature === 'number' ? Math.round(cur.sea_surface_temperature * 10) / 10 : null;
              if (waveHeight !== null || waterTemp !== null) {
                return {
                  ...basin,
                  isCoastal: true,
                  waveHeightMeters: waveHeight,
                  waveDirectionDeg: waveDir,
                  wavePeriodSec: wavePeriod,
                  seaWaterTemperature: waterTemp,
                  seaState: computeSeaStateServer(waveHeight),
                  source: 'Open-Meteo Marine',
                };
              }
            }
          } catch {
            // Ignora singolo bacino irraggiungibile
          }
          return null;
        })
      );

      const basins = results
        .filter((b): b is NonNullable<typeof b> => Boolean(b))
        .sort((a, b) => (b.waveHeightMeters ?? -1) - (a.waveHeightMeters ?? -1));

      const waveHeights = basins.map((b) => b.waveHeightMeters).filter((v): v is number => typeof v === 'number');
      const waterTemps = basins.map((b) => b.seaWaterTemperature).filter((v): v is number => typeof v === 'number');

      const payload = {
        source: 'MET Norway Oceanforecast 2.0 + Open-Meteo Marine',
        basins,
        summary: {
          total: basins.length,
          roughCount: basins.filter((b) => (b.waveHeightMeters ?? 0) >= 1.25).length,
          maxWaveMeters: waveHeights.length > 0 ? Math.max(...waveHeights) : null,
          avgWaterTemp: waterTemps.length > 0 ? Math.round((waterTemps.reduce((a, b) => a + b, 0) / waterTemps.length) * 10) / 10 : null,
        },
        lastUpdated: new Date().toISOString(),
      };

      marineOverviewCache = { data: payload, timestamp: now };
      res.setHeader('Cache-Control', 'public, max-age=1200');
      return res.status(200).json(payload);
    } catch (err: any) {
      return res.status(502).json({ source: 'Marine Overview', basins: [], error: err?.message || 'Errore upstream mari' });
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

  app.get('/api/media/cloudinary-config', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
    const uploadPreset = (process.env.CLOUDINARY_UPLOAD_PRESET || '').trim();
    const configured =
      Boolean(cloudName) &&
      Boolean(uploadPreset) &&
      cloudName !== 'PLACEHOLDER' &&
      uploadPreset !== 'PLACEHOLDER';
    return res.status(200).json({
      configured,
      cloudName: configured ? cloudName : '',
      uploadPreset: configured ? uploadPreset : '',
    });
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
      const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
      const buf = Buffer.from(await upstream.arrayBuffer());
      if (!contentType.startsWith('image/') || !isValidRasterImageBuffer(buf)) {
        return res.status(502).end();
      }
      res.setHeader('Content-Type', contentType);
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
  app.get('/api/streetview/panoramax', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180 || (lat === 0 && lng === 0)) {
      return res.status(400).json({ error: 'Coordinate non valide per Panoramax.' });
    }
    const delta = 0.004;
    const bbox = `${(lng - delta).toFixed(5)},${(lat - delta).toFixed(5)},${(lng + delta).toFixed(5)},${(lat + delta).toFixed(5)}`;
    try {
      const upstream = await fetch(`https://api.panoramax.xyz/api/search?bbox=${encodeURIComponent(bbox)}&limit=8`, {
        headers: { Accept: 'application/json', 'User-Agent': 'HAVE2WANT-PLUS/2.0' },
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      if (!upstream.ok) return res.status(200).json({ source: 'Panoramax', features: [] });
      const data: any = await upstream.json().catch(() => ({}));
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.status(200).json({ source: 'Panoramax', features: Array.isArray(data?.features) ? data.features : [] });
    } catch {
      return res.status(200).json({ source: 'Panoramax', features: [] });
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

      const parsedTarget = new URL(targetUrl);
      if (!/^\/v2\/radar\/[A-Za-z0-9/_.-]+\.png$/.test(parsedTarget.pathname)) {
        return res.status(400).json({ error: 'Path tile RainViewer non consentito' });
      }

      const upstream = await fetch(parsedTarget.toString(), {
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      if (!upstream.ok) {
        return res.status(upstream.status).end();
      }

      const contentType = (upstream.headers.get('content-type') || 'image/png').toLowerCase();
      const buf = Buffer.from(await upstream.arrayBuffer());
      if (!contentType.startsWith('image/') || !isValidRasterImageBuffer(buf)) {
        return res.status(502).end();
      }
      res.setHeader('Content-Type', contentType);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.status(200).send(buf);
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
      const upstream = await fetch(`${PI_API_BASE}/payments/${encodeURIComponent(paymentId)}/approve`, {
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
      // Il client puo' dichiarare qualsiasi importo: l'unica fonte di verita' e' il PRICE_LOCKED salvato.
      const rawPriceLockId =
        typeof (paymentMetadata as any)?.priceLockId === 'string'
          ? String((paymentMetadata as any).priceLockId).trim()
          : '';
      if (rawPriceLockId) {
        try {
          await consumePriceLock(rawPriceLockId, paymentAmount, `pi_payment:${paymentId}`, {
            store: priceLockStore,
            secret: getPriceLockSecret(),
          });
          console.info('[PRICING] blocco prezzo consumato', {
            priceLockId: rawPriceLockId,
            paymentId,
            amountPi: paymentAmount,
          });
        } catch (lockErr: any) {
          const status = lockErr instanceof PriceLockError ? lockErr.status : 409;
          console.error('[PRICING] pagamento rifiutato: blocco prezzo non valido', {
            priceLockId: rawPriceLockId,
            paymentId,
            amountPi: paymentAmount,
            code: lockErr?.code,
            error: lockErr?.message,
          });
          try {
            await fetch(`${PI_API_BASE}/payments/${encodeURIComponent(paymentId)}/cancel`, {
              method: 'POST',
              headers: { Authorization: `Key ${apiKey}`, 'Content-Type': 'application/json' },
              redirect: 'error',
            });
          } catch {
            // annullamento best effort: il pagamento resta approvato ma non completato
          }
          return res.status(status).json({
            success: false,
            approved: false,
            paymentId,
            mode: 'live_pi_api',
            code: lockErr?.code || 'price-lock-invalid',
            error: lockErr?.message || 'Blocco prezzo non valido: pagamento rifiutato',
            details: lockErr?.details ?? null,
          });
        }
      }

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
        payment: data,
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
      const upstream = await fetch(`${PI_API_BASE}/payments/${encodeURIComponent(paymentId)}/complete`, {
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

      await recordPiPayment({
        paymentId,
        txid,
        amountPi: Number(data?.payment?.amount ?? data?.amount ?? 0),
        status: 'completed',
        uid: data?.payment?.uid ?? data?.uid ?? '',
        walletAddress: data?.payment?.to_address ?? data?.to_address ?? '',
        metadata: { ...(data?.payment?.metadata ?? data?.metadata ?? {}), completedAt: new Date().toISOString() },
      }, env).catch(() => {});

      return res.status(200).json({
        completed: true,
        paymentId,
        txid,
        mode: 'live_pi_api',
        idempotencyScope: payClaim.scope,
        payment: data,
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

  // Pi Network App-to-User (A2U) Withdrawal Endpoint (/api/pi/withdraw)
  app.post('/api/pi/withdraw', async (req, res) => {
    const env = getServerEnv();
    if (isCommercialSupplierA2uAttempt(req.body)) {
      console.warn('[AUDIT] /api/pi/withdraw BLOCKED: commercial supplier A2U attempt');
      return res.status(403).json({
        success: false,
        blocked: true,
        code: 'A2U_COMMERCIAL_SUPPLIER_FORBIDDEN',
        error: A2U_COMMERCIAL_SUPPLIER_BLOCK_REASON,
      });
    }
    if (isZeroRewardMode(env)) {
      console.info('[AUDIT] /api/pi/withdraw BLOCKED: server-side Zero-Reward mode active');
      return res.status(403).json({
        success: false,
        blocked: true,
        code: 'ZERO_REWARD_MODE',
        error: ZERO_REWARD_BLOCK_REASON,
      });
    }

    const { requestedPi, walletAddress, pioneerUsername, uid } = req.body || {};
    const amountNum = Number(requestedPi);
    if (!Number.isFinite(amountNum) || amountNum < 0.5 || amountNum > 100) {
      return res.status(400).json({
        success: false,
        error: 'Importo non valido: consentito tra 0.50 π e 100.00 π per operazione.',
      });
    }
    if (!walletAddress || typeof walletAddress !== 'string' || walletAddress.trim().length < 6 || walletAddress.trim().length > 128) {
      return res.status(400).json({
        success: false,
        error: 'Indirizzo Pi Wallet o Username Pioneer non valido (minimo 6 caratteri).',
      });
    }

    const rawIdempotencyKey =
      (typeof req.headers['idempotency-key'] === 'string' && req.headers['idempotency-key']) ||
      (typeof req.body?.idempotencyKey === 'string' && req.body.idempotencyKey) ||
      '';
    const idempotencyKey = rawIdempotencyKey.trim();
    const feeDeducted = 0.01;
    const netPiSent = Number((amountNum - feeDeducted).toFixed(4));
    const apiKey = getConfiguredPiApiKey();

    if (apiKey) {
      if (!isValidPiIdentifier(uid)) {
        return res.status(401).json({
          success: false,
          mode: 'live_pi_api',
          error: 'uid e accessToken Pi Pioneer obbligatori quando PI_API_KEY è configurata.',
        });
      }
      const accessToken = extractBearerToken(req);
      if (!accessToken) {
        return res.status(401).json({
          success: false,
          mode: 'live_pi_api',
          error: 'accessToken Pi Pioneer obbligatorio per autorizzare prelievi A2U.',
        });
      }

      try {
        const meRes = await fetch(`${PI_API_BASE}/me`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${accessToken}` },
          redirect: 'error',
        });
        if (!meRes.ok) {
          return res.status(401).json({
            success: false,
            mode: 'live_pi_api',
            error: 'Sessione Pi Pioneer non valida o scaduta (/v2/me).',
          });
        }
        const meData: any = await meRes.json().catch(() => ({}));
        if (!meData?.uid || meData.uid !== uid) {
          return res.status(403).json({
            success: false,
            mode: 'live_pi_api',
            error: 'Corrispondenza uid Pi Pioneer non valida.',
          });
        }

        if (!idempotencyKey) {
          return res.status(400).json({
            success: false,
            mode: 'live_pi_api',
            error: 'Header Idempotency-Key obbligatorio per autorizzare prelievi A2U.',
          });
        }

        const lockKey = `withdraw:${idempotencyKey}`;
        const claim = await acquireIdempotencyLock(lockKey, walletAddress.trim(), env, localFileHooks);
        const acquiredScope = claim.scope;
        if (!claim.acquired) {
          return res.status(409).json({
            success: false,
            duplicate: true,
            idempotencyScope: claim.scope,
            error: 'Richiesta di prelievo duplicata (Idempotency-Key già processata).',
          });
        }

        const releaseLock = async () => {
          await releaseIdempotencyLock(lockKey, env, localFileHooks);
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
            return res.status(reserve.status || 400).json({
              success: false,
              mode: 'live_pi_api',
              error: reserve.reason || 'Saldo punti Firestore insufficiente per il prelievo.',
            });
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
          sandbox: process.env.VITE_PI_SANDBOX === 'true',
          env,
        });

        const a2uPaymentId =
          typeof payoutResult.body?.paymentId === 'string'
            ? payoutResult.body.paymentId.trim()
            : '';
        if (a2uPaymentId) {
          await persistA2uOutcome(
            {
              paymentId: a2uPaymentId,
              uid,
              requestedPi: amountNum,
              netPiSent,
              feeDeducted,
              destinationAddress: walletAddress.trim(),
              idempotencyKey,
            },
            payoutResult,
            env
          ).catch((err) => {
            console.error('[A2U] errore persistenza esito prelievo', err);
          });
        }

        if (
          shouldRefundPoints(payoutResult) &&
          !payoutResult.createdRemotePayment &&
          payoutResult.status >= 400
        ) {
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

        return res.status(payoutResult.status).json({
          ...payoutResult.body,
          idempotencyScope: acquiredScope,
        });
      } catch (err: any) {
        if (idempotencyKey) {
          await releaseIdempotencyLock(`withdraw:${idempotencyKey}`, env, localFileHooks);
        }
        return res.status(502).json({
          success: false,
          mode: 'live_pi_api',
          error: err?.message || 'Errore rete Pi Platform API durante prelievo A2U',
        });
      }
    }

    if (process.env.NODE_ENV === 'production') {
      console.error(`[AUDIT] /api/pi/withdraw FAIL-CLOSED production: PI_API_KEY not configured`);
      return res.status(503).json({
        success: false,
        mode: 'unconfigured',
        error: 'PI_API_KEY non configurata in produzione: prelievi A2U sospesi.',
      });
    }

    console.warn(`[AUDIT] /api/pi/withdraw REJECTED: PI_API_KEY not configured (dev mode)`);
    return res.status(501).json({
      success: false,
      mode: 'unconfigured',
      error: 'PI_API_KEY non configurata: prelievi A2U reali non disponibili. Configurare PI_API_KEY, PI_WALLET_SEED e PI_WALLET_PUBLIC_KEY per operazioni reali.',
    });
  });

  // Riconciliazione A2U sicura: verifica Bearer /v2/me, ritenta SOLO /complete (mai secondo pagamento).
  app.post('/api/pi/a2u/reconcile', async (req, res) => {
    const paymentId =
      typeof req.body?.paymentId === 'string' ? req.body.paymentId.trim() : '';
    if (!isValidPiIdentifier(paymentId)) {
      return res.status(400).json({
        success: false,
        code: 'A2U_INVALID_PAYMENT_ID',
        error: 'paymentId valido obbligatorio per la riconciliazione A2U.',
      });
    }

    const accessToken = extractBearerToken(req);
    if (!accessToken) {
      return res.status(401).json({
        success: false,
        code: 'A2U_AUTH_REQUIRED',
        error: 'Header Authorization Bearer (accessToken Pi Pioneer) obbligatorio.',
      });
    }

    const apiKey = getConfiguredPiApiKey();
    if (!apiKey) {
      if (process.env.NODE_ENV === 'production') {
        console.error('[AUDIT] /api/pi/a2u/reconcile FAIL-CLOSED production: PI_API_KEY not configured');
        return res.status(503).json({
          success: false,
          mode: 'unconfigured',
          error: 'PI_API_KEY non configurata in produzione: riconciliazione A2U sospesa.',
        });
      }
      console.warn('[AUDIT] /api/pi/a2u/reconcile REJECTED: PI_API_KEY not configured (dev mode)');
      return res.status(501).json({
        success: false,
        mode: 'unconfigured',
        error: 'PI_API_KEY non configurata: riconciliazione A2U reale non disponibile.',
      });
    }

    let verifiedUid = '';
    try {
      const meRes = await fetch(`${PI_API_BASE}/me`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
        redirect: 'error',
      });
      if (!meRes.ok) {
        return res.status(401).json({
          success: false,
          mode: 'live_pi_api',
          code: 'A2U_INVALID_SESSION',
          error: 'Sessione Pi Pioneer non valida o scaduta (/v2/me).',
        });
      }
      const meData: any = await meRes.json().catch(() => ({}));
      verifiedUid = typeof meData?.uid === 'string' ? meData.uid.trim() : '';
      if (!verifiedUid) {
        return res.status(401).json({
          success: false,
          mode: 'live_pi_api',
          code: 'A2U_INVALID_SESSION',
          error: 'Risposta /v2/me priva di uid valido.',
        });
      }
    } catch (err: any) {
      return res.status(502).json({
        success: false,
        mode: 'live_pi_api',
        error: err?.message || 'Errore verifica sessione Pi Pioneer (/v2/me).',
      });
    }

    const bodyUid = typeof req.body?.uid === 'string' ? req.body.uid.trim() : '';
    if (bodyUid && bodyUid !== verifiedUid) {
      return res.status(403).json({
        success: false,
        mode: 'live_pi_api',
        code: 'A2U_UID_MISMATCH',
        error: 'Corrispondenza uid Pi Pioneer non valida.',
      });
    }

    const env = getServerEnv();
    try {
      const result = await reconcileA2uWithdrawal({
        apiKey,
        paymentId,
        uid: verifiedUid,
        env,
        localHooks: localFileHooks,
      });

      if (
        result.body?.status === 'completed' &&
        !result.body?.idempotent &&
        typeof result.body?.txid === 'string' &&
        result.body.txid.trim()
      ) {
        const stored = await getA2uRecord(paymentId, env);
        await recordPiPayment(
          {
            paymentId: stored?.idempotencyKey ? `a2u_${stored.idempotencyKey}` : paymentId,
            txid: result.body.txid.trim(),
            amountPi: stored?.netPiSent ?? 0,
            status: 'completed',
            uid: verifiedUid,
            walletAddress: stored?.destinationAddress || '',
            metadata: {
              type: 'a2u_withdrawal',
              reconciled: true,
              piPaymentId: paymentId,
              requestedPi: stored?.requestedPi ?? 0,
              feeDeducted: stored?.feeDeducted ?? 0,
              idempotencyKey: stored?.idempotencyKey || '',
            },
          },
          env
        ).catch(() => {});
      }

      return res.status(result.status).json(result.body);
    } catch (err: any) {
      return res.status(502).json({
        success: false,
        mode: 'live_pi_api',
        error: err?.message || 'Errore rete Pi Platform API durante riconciliazione A2U.',
      });
    }
  });

  // Sincronizzazione server-side autenticata punti wallet su Cloud Firestore (/api/wallet/points)
  app.post('/api/wallet/points', async (req, res) => {
    try {
      const body = req.body || {};
      const firebaseIdToken =
        (typeof req.headers['x-firebase-token'] === 'string' && req.headers['x-firebase-token']) ||
        (typeof body.firebaseIdToken === 'string' ? body.firebaseIdToken : '');
      const piAccessToken = extractBearerToken(req) || (typeof body.piAccessToken === 'string' ? body.piAccessToken : '');

      const result = await executeServerWalletPointsSync({
        payload: {
          ...body,
          firebaseIdToken,
          piAccessToken,
        },
        env: getServerEnv(),
      });
      return res.status(result.status).json(result.body);
    } catch (err: any) {
      return res.status(502).json({
        success: false,
        synced: false,
        error: err?.message || 'Errore sincronizzazione punti wallet Firestore',
      });
    }
  });

  // 3b. Endpoint Testnet Flat DB & Upload anche in produzione (/api/testnet/query, /api/testnet/publish, /uploads)
  if (!fs.existsSync(TESTNET_UPLOADS_DIR)) {
    fs.mkdirSync(TESTNET_UPLOADS_DIR, { recursive: true });
  }
  app.use('/uploads', express.static(TESTNET_UPLOADS_DIR));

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
      const authUser = await resolveAuthenticatedUser(req, getServerEnv());
      if (!authUser.ok) {
        return res.status(authUser.status).json({ success: false, error: authUser.error });
      }
      try {
        const contentType = String(req.headers['content-type'] || '');
        const input =
          contentType.includes('multipart/form-data') && Buffer.isBuffer(req.body)
            ? parseMultipartTestnetBody(req.body, contentType)
            : req.body || {};
        const result = publishTestnetRecord(input);
        return res.status(200).json(result);
      } catch (err: any) {
        const msg = err?.message || 'Errore publish testnet';
        const statusCode = /estensione|mime|dimensione|payload|boundary|campo/i.test(msg) ? 400 : 500;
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

      const messageId = `msg_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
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

      const callId = `call_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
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

      const signalId = `sig_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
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
          : `salv-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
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

      const orderByParam = encodeURIComponent('lastUpdated desc');
      let res1 = await fetch(`${baseUrl}/guides?orderBy=${orderByParam}&pageSize=50`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res1.ok) {
        const firstStatus = res1.status;
        const firstErr = await res1.text().catch(() => '');
        console.error('[GET /api/guides] ordered fetch failed:', firstStatus, firstErr.slice(0, 300));
        res1 = await fetch(`${baseUrl}/guides?pageSize=50`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!res1.ok) {
          const fallbackStatus = res1.status;
          const fallbackErr = await res1.text().catch(() => '');
          console.error('[GET /api/guides] fallback fetch failed:', fallbackStatus, fallbackErr.slice(0, 300));
          return res.status(500).json({ success: false, error: 'Errore recupero guide' });
        }
      }
      const data: any = await res1.json();
      const guides = (data.documents || [])
        .map((doc: any) => ({ id: doc.name.split('/').pop(), ...doc.fields }))
        .sort((a: any, b: any) => {
          const aVal = a.lastUpdated?.stringValue || a.lastUpdated?.timestampValue || '';
          const bVal = b.lastUpdated?.stringValue || b.lastUpdated?.timestampValue || '';
          return bVal.localeCompare(aVal);
        });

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
        if (!body || !body.title || !body.budgetTotal || !body.costPerImpression) {
          return res.status(400).json({ success: false, error: 'Campi obbligatori mancanti: title, budgetTotal, costPerImpression' });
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

  registerAdsReadOnlyRoutes(app);

  app.get('/api/ads/campaigns', async (_req, res) => {
    try {
      const campaigns = adListAllCampaigns();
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

  // Modifica campi non economici di una campagna entro la finestra pagata
  app.patch(
    '/api/ads/campaigns/:id/adjust',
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
        const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
        const immutableFields = ['countryCode', 'durationDays', 'amountPi', 'pricing', 'budgetTotal', 'costPerImpression'];
        const blockedField = immutableFields.find(
          (field) =>
            Object.prototype.hasOwnProperty.call(body, field) ||
            (field === 'countryCode' &&
              body.targeting &&
              typeof body.targeting === 'object' &&
              Object.prototype.hasOwnProperty.call(body.targeting, 'countryCode') &&
              body.targeting.countryCode !== existingCampaign.targeting?.countryCode)
        );
        if (blockedField) {
          return res.status(400).json({
            success: false,
            code: 'immutable-field',
            error: `Il campo "${blockedField}" non è modificabile dopo la creazione/pagamento della campagna.`,
          });
        }
        const now = Date.now();
        if (
          existingCampaign.status === 'completed' ||
          existingCampaign.status === 'cancelled' ||
          (existingCampaign.endDate && now > existingCampaign.endDate)
        ) {
          return res.status(409).json({
            success: false,
            code: 'outside-paid-window',
            error: 'La campagna è fuori dalla finestra temporale pagata e non può essere modificata.',
          });
        }
        const updated = { ...existingCampaign, updatedAt: now };
        if (typeof body.title === 'string' && body.title.trim()) {
          updated.title = body.title.trim().slice(0, 140);
        }
        if (typeof body.description === 'string') {
          updated.description = body.description.trim().slice(0, 1000);
        }
        if (body.targeting && typeof body.targeting === 'object') {
          updated.targeting = {
            ...existingCampaign.targeting,
            ...body.targeting,
            countryCode: existingCampaign.targeting?.countryCode,
          };
        }
        if (body.status === 'active' || body.status === 'paused') {
          updated.status = body.status;
        }
        if (Array.isArray(body.creativeIds)) {
          updated.creativeIds = body.creativeIds.filter((cid: unknown) => typeof cid === 'string');
        }
        adSaveCampaign(updated);
        return res.status(200).json({ success: true, campaign: updated });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || 'Errore aggiornamento campagna' });
      }
    }
  );

  app.get('/api/feed/ads', async (req, res) => {
    try {
      const userId = (req.query.userId as string) || undefined;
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
        const { userId, campaignId, ttlMs } = req.body as {
          userId?: string;
          campaignId?: string;
          ttlMs?: number;
        };
        const targetUserId = auth.role === 'platform' ? (userId || auth.userId) : auth.userId;
        if (!targetUserId || !campaignId) {
          return res.status(400).json({ success: false, error: 'Campi obbligatori: campaignId' });
        }
        const token = adCreateSessionToken({ userId: targetUserId, campaignId, ttlMs });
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

  app.post('/api/impressions/certify', async (req, res) => {
    try {
      const body = req.body as CertifyImpressionInput;
      if (!body || !body.campaignId || !body.userId || !body.sessionToken || !body.idempotencyKey || !body.nonce) {
        return res.status(400).json({ success: false, error: 'Campi obbligatori mancanti: campaignId, userId, sessionToken, nonce, idempotencyKey' });
      }
      const result = await adCertifyImpression(body);
      if (result.error) {
        const isSessionAuthError =
          result.error.includes('sessionToken') ||
          result.error.includes('firma token') ||
          result.error.includes('token scaduto') ||
          result.error.includes('token mancante') ||
          result.error.includes('payload token') ||
          result.error.includes('signature mancante');
        const status = result.rateLimited ? 429 : isSessionAuthError ? 401 : 400;
        return res.status(status).json({ success: false, error: result.error, duplicate: result.duplicate, rateLimited: result.rateLimited });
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
  });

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
          mimeType?: string;
        };
        if (!body || !body.campaignId || !body.title) {
          return res.status(400).json({ success: false, error: 'Campi obbligatori: campaignId, title' });
        }
        const campaign = adGetCampaign(body.campaignId);
        if (campaign && auth.role !== 'platform' && campaign.advertiserId !== auth.userId) {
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
        if (campaign && auth.role !== 'platform' && campaign.advertiserId !== auth.userId) {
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
            if (campaign && auth.role !== 'platform' && campaign.advertiserId !== auth.userId) {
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
        const urlCheck = validateUrlNoSsrf(body.fileUrl);
        if (!urlCheck.safe) {
          return res.status(400).json({ success: false, error: urlCheck.error, code: 'SSRF_BLOCKED' });
        }

        const result = adSubmitDraft(id, {
          ...body,
          uploadedBy: auth.userId,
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
        const result = adReviewOrder(id, {
          ...body,
          reviewerId: auth.userId,
          reviewerRole: auth.role,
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
        const order = adUpdateOrderStatus(id, body.status, auth.userId, body.reason);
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
        const message = adAddOrderMessage(id, auth.userId, auth.role, content, fileId);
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
        const result = adLinkOrderToCreative(id, creativeId);
        if (!result.order) {
          return res.status(400).json({ success: false, error: result.error || 'Ordine non trovato' });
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
        const msg = err?.message || 'Errore aggiornamento progetto';
        const status = msg.startsWith('Campo ') || msg.startsWith('Patch ') || msg.startsWith('canvasState ') ? 400 : 500;
        return res.status(status).json({ success: false, error: msg });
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
        const msg = err?.message || 'Errore esportazione progetto';
        const status = msg.startsWith('Campo ') || msg.startsWith('Patch ') || msg.startsWith('canvasState ') ? 400 : 500;
        return res.status(status).json({ success: false, error: msg });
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
    const authUser = await resolveAuthenticatedUser(req, getServerEnv());
    if (!authUser.ok) {
      return res.status(authUser.status).json({ success: false, error: authUser.error });
    }
    const body = req.body;
    if (!body || typeof body.draft !== 'object' || body.draft === null) {
      return res.status(400).json({
        success: false,
        error: 'Campo obbligatorio: draft (oggetto con i dati del venditore).',
      });
    }
    const draftLen =
      String(body.draft.title || '').length +
      String(body.draft.description || '').length +
      String(body.draft.origin || '').length;
    if (draftLen > 4000) {
      return res.status(413).json({
        success: false,
        error: 'Testo bozza commerciante troppo lungo (max 4000 caratteri).',
      });
    }
    try {
      const result = await runMerchantAi(
        body.draft,
        body.context && typeof body.context === 'object' ? body.context : {}
      );
      return res.status(200).json(result);
    } catch (err: any) {
      return res.status(err?.status === 413 ? 413 : 502).json({
        success: false,
        error: err?.message || 'Errore Commerciante AI',
      });
    }
  });

  // Unified 3-AI Assist Route (/api/ai/assist): Gemini (gemini-2.5-flash) -> Groq -> Cloudflare -> local
  app.post('/api/ai/assist', async (req, res) => {
    const authUser = await resolveAuthenticatedUser(req, getServerEnv());
    if (!authUser.ok) {
      return res.status(authUser.status).json({ success: false, error: authUser.error });
    }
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

    if (trimmedPrompt.length > 4000) {
      return res.status(413).json({
        success: false,
        error: 'Prompt AI troppo lungo (max 4000 caratteri).',
      });
    }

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
      return res.status(err?.status === 413 ? 413 : 502).json({
        success: false,
        error: err?.message || 'Errore generazione AI',
      });
    }
  });

  const resolveServerOrigin = (req: express.Request): string => {
    const rawProto = Array.isArray(req.headers['x-forwarded-proto'])
      ? req.headers['x-forwarded-proto'][0]
      : req.headers['x-forwarded-proto'] || req.protocol || 'https';
    const proto = String(rawProto).split(',')[0].trim() || 'https';
    const rawHost = Array.isArray(req.headers['x-forwarded-host'])
      ? req.headers['x-forwarded-host'][0]
      : req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000';
    const host = String(rawHost).split(',')[0].trim();
    return normalizeOrigin(`${proto}://${host}`);
  };

  app.get('/api/shop/public/:shopId', async (req, res) => {
    const shopId = String(req.params.shopId || '').trim();
    if (!isValidPublicShopId(shopId)) {
      return res.status(400).json({ success: false, error: 'ID attività non valido.' });
    }
    const shop = await fetchPublicShopFromFirestore(shopId, getServerEnv());
    if (!shop) {
      return res.status(404).json({ success: false, error: 'Attività non trovata.' });
    }
    const origin = resolveServerOrigin(req);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    return res.status(200).json({
      success: true,
      publicUrl: buildPublicShopUrl(origin, shop.id),
      manifestUrl: `/negozio/${encodeURIComponent(shop.id)}/manifest.webmanifest`,
      qrUrl: `/api/shop/public/${encodeURIComponent(shop.id)}/qr.svg`,
      shop,
    });
  });

  app.get('/api/shop/public/:shopId/qr.svg', async (req, res) => {
    const shopId = String(req.params.shopId || '').trim();
    if (!isValidPublicShopId(shopId)) {
      return res.status(400).json({ success: false, error: 'ID attività non valido.' });
    }
    const shop = await fetchPublicShopFromFirestore(shopId, getServerEnv());
    if (!shop) {
      return res.status(404).json({ success: false, error: 'Attività non trovata.' });
    }
    const origin = resolveServerOrigin(req);
    const svg = generateShopQrSvg(buildPublicShopUrl(origin, shop.id), shop.name);
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    return res.status(200).send(svg);
  });

  app.get('/negozio/:shopId/manifest.webmanifest', async (req, res) => {
    const shopId = String(req.params.shopId || '').trim();
    if (!isValidPublicShopId(shopId)) {
      return res.status(404).json({ success: false, error: 'Attività non trovata.' });
    }
    const shop = await fetchPublicShopFromFirestore(shopId, getServerEnv());
    if (!shop) {
      return res.status(404).json({ success: false, error: 'Attività non trovata.' });
    }
    const origin = resolveServerOrigin(req);
    const manifest = buildShopPwaManifest(shop, origin);
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    return res.status(200).send(JSON.stringify(manifest, null, 2));
  });

  app.get('/negozio/:shopId/sw.js', (req, res) => {
    const shopId = String(req.params.shopId || '').trim();
    if (!isValidPublicShopId(shopId)) {
      return res.status(404).type('text/plain').send('Not found');
    }
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Service-Worker-Allowed', `/negozio/${encodeURIComponent(shopId)}`);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    return res.status(200).send(buildShopServiceWorkerJs(shopId));
  });

  app.get('/negozio/:shopId', async (req, res) => {
    const shopId = String(req.params.shopId || '').trim();
    if (!isValidPublicShopId(shopId)) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      return res.status(404).send(renderPublicShopNotFoundHtml(shopId));
    }
    const shop = await fetchPublicShopFromFirestore(shopId, getServerEnv());
    if (!shop) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      return res.status(404).send(renderPublicShopNotFoundHtml(shopId));
    }
    const origin = resolveServerOrigin(req);
    const qrSvg = generateShopQrSvg(buildPublicShopUrl(origin, shop.id), shop.name);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    return res.status(200).send(renderPublicShopHtml(shop, origin, qrSvg));
  });

  // Fasi 2–5: rotte isolate per Core Interno, External Engine (wallet, monitor, ordini) e Affiliate Engine
  registerMarketplaceRoutes(app, {
    getEnv: getServerEnv,
    getPriceLockDeps: () => ({
      store: priceLockStore,
      secret: getPriceLockSecret(),
    }),
    verifyRequestUser: async (req) => {
      const auth = await adAuthenticateRequest(req);
      if (!auth.authenticated || !auth.userId) return null;
      return { uid: auth.userId };
    },
  });

  // Catch-all JSON 404 per rotte /api/* inesistenti (impedisce fallback HTML SPA)
  app.use('/api', (_req, res) => {
    return res.status(404).json({ error: 'Not found' });
  });

  // 4. Integrazione Vite (dev) o Dist (produzione)
  const isRunningCompiledServer = Boolean(process.argv[1] && process.argv[1].endsWith('server.cjs'));
  const hasBuiltDist = fs.existsSync(path.join(distDir, 'index.html'));
  const isProd = process.env.NODE_ENV === 'production' || (isRunningCompiledServer && hasBuiltDist);

  if (!isProd) {
    if (!process.env.DISABLE_HMR) {
      process.env.DISABLE_HMR = 'true';
    }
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

    // Con watch: null (HMR disabilitato), invalida i moduli modificati su disco al refresh della preview
    const seenDevFileMtimes = new Map<string, number>();
    const syncDevFileMtime = (filePath: string): boolean => {
      if (!filePath || filePath.includes('node_modules')) return false;
      const cleanFile = filePath.split('?')[0];
      try {
        if (!fs.existsSync(cleanFile)) return false;
        const mtime = fs.statSync(cleanFile).mtimeMs;
        const prev = seenDevFileMtimes.get(cleanFile);
        seenDevFileMtimes.set(cleanFile, mtime);
        return prev !== undefined && mtime > prev;
      } catch {
        return false;
      }
    };

    app.use((req, res, next) => {
      if (req.method !== 'GET') return next();
      const reqPath = req.path || '/';
      const isHtmlNav =
        reqPath === '/' ||
        reqPath === '/index.html' ||
        (typeof req.headers.accept === 'string' &&
          req.headers.accept.includes('text/html') &&
          !reqPath.startsWith('/src/') &&
          !reqPath.startsWith('/@') &&
          !reqPath.startsWith('/node_modules/'));

      if (isHtmlNav) {
        delete req.headers['if-none-match'];
        delete req.headers['if-modified-since'];
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
        for (const mod of vite.moduleGraph.idToModuleMap.values()) {
          if (mod.file && syncDevFileMtime(mod.file)) {
            vite.moduleGraph.invalidateModule(mod);
          }
        }
        return next();
      }

      if (reqPath.startsWith('/src/') || reqPath.startsWith('/@fs/')) {
        const cleanReqPath = reqPath.startsWith('/@fs/')
          ? reqPath.slice(4).split('?')[0]
          : path.resolve(process.cwd(), reqPath.slice(1).split('?')[0]);
        const changed = syncDevFileMtime(cleanReqPath);
        const mods = vite.moduleGraph.getModulesByFile(cleanReqPath);
        let needsFreshResponse = changed;
        if (mods && mods.size > 0) {
          for (const mod of mods) {
            if (changed) {
              vite.moduleGraph.invalidateModule(mod);
            }
            if (!mod.transformResult) {
              needsFreshResponse = true;
            }
          }
        }
        if (needsFreshResponse) {
          delete req.headers['if-none-match'];
          delete req.headers['if-modified-since'];
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
        }
      }

      next();
    });

    if (process.env.DISABLE_HMR !== 'false') {
      app.get('/@vite/client', (_req, res) => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).send(`
export class ErrorOverlay extends HTMLElement {}
const sheetsMap = new Map();
export function updateStyle(id, content) {
  if (typeof document === 'undefined') return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(id) {
  return id;
}
`);
      });
    }

    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir, {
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
      if (isApiPath(cleanPath)) {
        return res.status(404).json({ error: 'Not found' });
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
