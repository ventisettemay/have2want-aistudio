// Modulo sicurezza per il sistema pubblicitario HAVE2WANT PLUS (Punto 12).
// Implementa:
//  - Verifica autenticazione server-side (Pi Network Bearer token o Firebase ID token)
//  - Autorizzazione per ruolo (advertiser / creator / user / platform)
//  - Validazione estensioni e MIME type file
//  - Protezione SSRF su URL esterni
//  - Rate limiting per IP/utente
//  - Audit log su file JSON locale
//  - Retry controllati e gestione errori chiara
// Nessuna nuova dipendenza esterna.

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { initializeApp, cert, getApps, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { resolveFirebaseServiceAccount } from './firebaseAuthToken';
import { incrementRateLimit } from './adStore';
import type { Request, Response, NextFunction } from 'express';

const AUDIT_PATH = path.resolve(process.cwd(), '.runtime-audit.json');

// Ruoli riconosciuti
export type AdRole = 'advertiser' | 'creator' | 'user' | 'platform';

// Risultato di autenticazione
export interface AdAuthResult {
  authenticated: boolean;
  userId?: string;
  role?: AdRole;
  tokenType?: 'pi_bearer' | 'firebase_id' | 'api_key';
  error?: string;
}

// Configurazione rate limiting
const RATE_LIMIT_WINDOW_MS = 60_000; // 1 minuto
const RATE_LIMIT_MAX_REQUESTS = 60;  // 60 richieste al minuto per endpoint ads

// Estensioni e MIME consentiti per upload creativi (banner e video)
const ALLOWED_EXTENSIONS = new Set([
  '.jpg', '.jpeg', '.png', '.webp', '.gif',
  '.mp4', '.webm', '.mov',
]);

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB

// Pattern per rilevamento SSRF: indirizzi interni, localhost, link-local, metadata cloud
const SSRF_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/,
  /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/,
  /^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/,
  /^192\.168\.\d{1,3}\.\d{1,3}$/,
  /^169\.254\.\d{1,3}\.\d{1,3}$/, // link-local / AWS metadata
  /^0\.0\.0\.0$/,
  /^\[::1\]$/,
  /^\[fd[0-9a-f]{2}:[0-9a-f]{4}:[0-9a-f]{4}:/i, // IPv6 unique local
];

// ========== Audit Log ==========

interface AuditEntry {
  id: string;
  timestamp: number;
  action: string;
  userId?: string;
  role?: AdRole;
  ip?: string;
  path: string;
  method: string;
  status: number;
  success: boolean;
  error?: string;
  details?: Record<string, unknown>;
}

let _auditCache: AuditEntry[] | null = null;

function loadAuditEntries(): AuditEntry[] {
  if (_auditCache) return _auditCache;
  try {
    if (fs.existsSync(AUDIT_PATH)) {
      const raw = fs.readFileSync(AUDIT_PATH, 'utf8');
      _auditCache = JSON.parse(raw) as AuditEntry[];
    } else {
      _auditCache = [];
    }
  } catch {
    _auditCache = [];
  }
  return _auditCache;
}

function saveAuditEntries(entries: AuditEntry[]): void {
  try {
    fs.writeFileSync(AUDIT_PATH, JSON.stringify(entries, null, 2), 'utf8');
  } catch {
    // scrittura fallita: ignora, l'audit resta in memoria per il processo corrente
  }
}

export function writeAuditLog({
  action,
  userId,
  role,
  ip,
  path: reqPath,
  method,
  status,
  success,
  error,
  details,
}: {
  action: string;
  userId?: string;
  role?: AdRole;
  ip?: string;
  path: string;
  method: string;
  status: number;
  success: boolean;
  error?: string;
  details?: Record<string, unknown>;
}): void {
  const entries = loadAuditEntries();
  const entry: AuditEntry = {
    id: `${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`,
    timestamp: Date.now(),
    action,
    userId,
    role,
    ip,
    path: reqPath,
    method,
    status,
    success,
    error,
    details,
  };
  entries.push(entry);
  // Mantieni solo gli ultimi 10000 entry per evitare crescita illimitata
  if (entries.length > 10000) {
    entries.splice(0, entries.length - 10000);
  }
  saveAuditEntries(entries);
}

export function getAuditLog(limit = 100): AuditEntry[] {
  const entries = loadAuditEntries();
  return entries.slice(-limit);
}

// ========== Autenticazione ==========

function getFirebaseAdminAuth(): Auth | null {
  try {
    const appName = 'h2w-ad-security';
    let app: App | undefined = getApps().find((a) => a.name === appName);
    if (!app) {
      const sa = resolveFirebaseServiceAccount(process.env);
      if (sa) {
        app = initializeApp(
          {
            credential: cert({
              projectId: sa.project_id,
              clientEmail: sa.client_email,
              privateKey: sa.private_key,
            }),
            projectId: sa.project_id,
          },
          appName
        );
      } else {
        const projectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
        if (!projectId) return null;
        app = initializeApp({ projectId }, appName);
      }
    }
    return getAuth(app);
  } catch {
    return null;
  }
}

export async function authenticateRequest(req: Request): Promise<AdAuthResult> {
  try {
    // 1. Pi Network Bearer token (Authorization: Bearer <access_token>)
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      if (!token) {
        return { authenticated: false, error: 'Token Pi mancante' };
      }
      const piApiKey = (process.env.PI_API_KEY || '').trim();
      if (!piApiKey || piApiKey === 'MY_PI_API_KEY' || piApiKey === 'PLACEHOLDER') {
        return { authenticated: false, error: 'PI_API_KEY non configurata: autenticazione negata' };
      }
      const r = await fetch('https://api.minepi.com/v2/me', {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) {
        return { authenticated: false, error: 'Token Pi non valido o scaduto' };
      }
      const me = (await r.json().catch(() => null)) as { uid?: unknown } | null;
      if (!me || !me.uid) {
        return { authenticated: false, error: 'UID Pi assente nella risposta /v2/me' };
      }
      return {
        authenticated: true,
        userId: String(me.uid),
        role: 'user',
        tokenType: 'pi_bearer',
      };
    }

    // 2. Firebase ID token (X-Firebase-Token: <id_token>) verificato via Admin SDK o Auth REST lookup
    const firebaseToken = req.headers['x-firebase-token'];
    if (typeof firebaseToken === 'string' && firebaseToken.trim().length > 0) {
      const cleanToken = firebaseToken.trim();
      const adminAuth = getFirebaseAdminAuth();
      if (adminAuth) {
        const decoded = await adminAuth.verifyIdToken(cleanToken);
        if (!decoded?.uid) {
          return { authenticated: false, error: 'UID Firebase assente nel token verificato' };
        }
        return {
          authenticated: true,
          userId: String(decoded.uid),
          role: 'user',
          tokenType: 'firebase_id',
        };
      }

      // Verifica ID token tramite endpoint ufficiale Google Identity Toolkit (nessun privilegio IAM richiesto)
      let webApiKey = (process.env.FIREBASE_WEB_API_KEY || '').trim();
      if (!webApiKey) {
        try {
          const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
          if (fs.existsSync(cfgPath)) {
            const parsedCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
            if (typeof parsedCfg?.apiKey === 'string') {
              webApiKey = parsedCfg.apiKey.trim();
            }
          }
        } catch {
          webApiKey = '';
        }
      }
      if (!webApiKey) {
        return { authenticated: false, error: 'Firebase Admin non configurato: verifica negata' };
      }
      const lookupRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(webApiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: cleanToken }),
          redirect: 'error',
          signal: AbortSignal.timeout(8000),
        }
      );
      if (!lookupRes.ok) {
        return { authenticated: false, error: 'Firebase ID token non valido o scaduto' };
      }
      const lookupData = (await lookupRes.json().catch(() => null)) as { users?: Array<{ localId?: string }> } | null;
      const fbUser = Array.isArray(lookupData?.users) ? lookupData!.users[0] : null;
      if (!fbUser?.localId) {
        return { authenticated: false, error: 'Utente Firebase non trovato' };
      }
      return {
        authenticated: true,
        userId: String(fbUser.localId),
        role: 'user',
        tokenType: 'firebase_id',
      };
    }

    // 3. Server-to-server API key (PI_API_KEY header interno, confronto constant-time)
    const rawApiKey = req.headers['x-api-key'] ?? req.headers['pi-api-key'];
    const apiKey = Array.isArray(rawApiKey) ? rawApiKey[0] : rawApiKey;
    const expectedApiKey = process.env.PI_API_KEY;
    if (
      typeof apiKey === 'string' &&
      apiKey.length > 0 &&
      typeof expectedApiKey === 'string' &&
      expectedApiKey.length > 0
    ) {
      const providedBuf = Buffer.from(apiKey, 'utf8');
      const expectedBuf = Buffer.from(expectedApiKey, 'utf8');
      if (
        providedBuf.length === expectedBuf.length &&
        crypto.timingSafeEqual(providedBuf, expectedBuf)
      ) {
        return {
          authenticated: true,
          userId: 'system',
          role: 'platform',
          tokenType: 'api_key',
        };
      }
    }

    return { authenticated: false, error: 'Autenticazione richiesta (Pi Bearer, Firebase ID token o API key)' };
  } catch {
    return { authenticated: false, error: 'Verifica autenticazione fallita' };
  }
}

// ========== Autorizzazione per ruolo ==========

export function authorizeRole(
  auth: AdAuthResult,
  allowedRoles: AdRole[]
): { allowed: boolean; error?: string } {
  if (!auth.authenticated) {
    return { allowed: false, error: 'Non autenticato' };
  }
  if (!auth.role || !allowedRoles.includes(auth.role)) {
    return {
      allowed: false,
      error: `Ruolo "${auth.role}" non autorizzato per questa azione (richiesto: ${allowedRoles.join(', ')})`,
    };
  }
  return { allowed: true };
}

// ========== Validazione file (estensioni e MIME) ==========

export function validateFileUpload({
  fileName,
  mimeType,
  sizeBytes,
}: {
  fileName: string;
  mimeType: string;
  sizeBytes?: number;
}): { valid: boolean; error?: string } {
  if (!fileName || typeof fileName !== 'string') {
    return { valid: false, error: 'Nome file mancante' };
  }

  const ext = path.extname(fileName).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      error: `Estensione non consentita: ${ext}. Ammesse: ${Array.from(ALLOWED_EXTENSIONS).join(', ')}`,
    };
  }

  if (!mimeType || typeof mimeType !== 'string') {
    return { valid: false, error: 'MIME type mancante' };
  }
  if (!ALLOWED_MIME_TYPES.has(mimeType.toLowerCase())) {
    return {
      valid: false,
      error: `MIME type non consentito: ${mimeType}. Ammessi: ${Array.from(ALLOWED_MIME_TYPES).join(', ')}`,
    };
  }

  if (sizeBytes !== undefined) {
    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
      return { valid: false, error: 'Dimensione file non valida' };
    }
    if (sizeBytes > MAX_FILE_SIZE_BYTES) {
      return {
        valid: false,
        error: `File troppo grande: ${Math.round(sizeBytes / 1024 / 1024)} MB (max 50 MB)`,
      };
    }
  }

  return { valid: true };
}

// ========== Protezione SSRF ==========

export function validateUrlNoSsrf(url: string): { safe: boolean; error?: string } {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();

    for (const pattern of SSRF_HOST_PATTERNS) {
      if (pattern.test(host)) {
        return {
          safe: false,
          error: `URL blocco per protezione SSRF: host interno rilevato (${host})`,
        };
      }
    }

    const protocol = parsed.protocol.toLowerCase();
    if (protocol !== 'http:' && protocol !== 'https:') {
      return { safe: false, error: `Protocollo non consentito: ${protocol}` };
    }

    return { safe: true };
  } catch {
    return { safe: false, error: 'URL non valido' };
  }
}

// ========== Rate Limiting ==========

export function checkRateLimit(
  identifier: string,
  { windowMs = RATE_LIMIT_WINDOW_MS, maxRequests = RATE_LIMIT_MAX_REQUESTS }: {
    windowMs?: number;
    maxRequests?: number;
  } = {}
): { allowed: boolean; remaining: number; resetAt: number } {
  return incrementRateLimit(identifier, windowMs, maxRequests);
}

// ========== Middleware Express ==========

/**
 * Middleware di autenticazione per rotte ads.
 * Aggiunge req.adAuth con il risultato dell'autenticazione.
 */
export async function adsAuthMiddleware(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const auth = await authenticateRequest(req);
    (req as any).adAuth = auth;

    if (!auth.authenticated) {
      writeAuditLog({
        action: 'ads_auth_fail',
        ip: req.ip,
        path: req.path,
        method: req.method,
        status: 401,
        success: false,
        error: auth.error,
      });
      res.status(401).json({ success: false, error: auth.error, code: 'UNAUTHENTICATED' });
      return;
    }

    writeAuditLog({
      action: 'ads_auth_ok',
      userId: auth.userId,
      role: auth.role,
      ip: req.ip,
      path: req.path,
      method: req.method,
      status: 200,
      success: true,
    });
    next();
  } catch {
    res.status(401).json({ success: false, error: 'Verifica autenticazione fallita', code: 'UNAUTHENTICATED' });
  }
}

/**
 * Middleware di autorizzazione per ruolo.
 * Esempio: adsRoleMiddleware(['advertiser', 'creator'])
 */
export function adsRoleMiddleware(allowedRoles: AdRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const auth = (req as any).adAuth;
    if (!auth || !auth.authenticated) {
      res.status(401).json({ success: false, error: 'Non autenticato', code: 'UNAUTHENTICATED' });
      return;
    }
    const result = authorizeRole(auth, allowedRoles);
    if (!result.allowed) {
      writeAuditLog({
        action: 'ads_authz_fail',
        userId: auth.userId,
        role: auth.role,
        ip: req.ip,
        path: req.path,
        method: req.method,
        status: 403,
        success: false,
        error: result.error,
      });
      res.status(403).json({ success: false, error: result.error, code: 'FORBIDDEN' });
      return;
    }
    next();
  };
}

/**
 * Middleware di rate limiting per rotte ads.
 */
export function adsRateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
  const auth = (req as any).adAuth;
  const identifier = auth?.authenticated ? `ads:user:${auth.userId}` : `ads:ip:${req.ip}`;
  const result = checkRateLimit(identifier);

  res.setHeader('X-RateLimit-Limit', String(RATE_LIMIT_MAX_REQUESTS));
  res.setHeader('X-RateLimit-Remaining', String(result.remaining));
  res.setHeader('X-RateLimit-Reset', String(Math.ceil(result.resetAt / 1000)));

  if (!result.allowed) {
    writeAuditLog({
      action: 'ads_rate_limit',
      userId: auth?.userId,
      ip: req.ip,
      path: req.path,
      method: req.method,
      status: 429,
      success: false,
      error: 'Rate limit superato',
    });
    res.status(429).json({
      success: false,
      error: 'Rate limit superato. Riprova più tardi.',
      code: 'RATE_LIMITED',
      resetAt: result.resetAt,
    });
    return;
  }
  next();
}

/**
 * Wrapper per gestire errori in modo coerente su rotte ads asynche.
 * Esegue retry controllati (massimo 3 tentativi con backoff esponenziale) se la funzione
 * restituisce un errore transitorio (codice 503 o messaggio contenente 'transient').
 */
export function withAdsErrorHandler<T extends any[]>(
  fn: (...args: T) => Promise<any>
) {
  return async (...args: T): Promise<any> => {
    let lastError: Error | null = null;
    const maxRetries = 3;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        return await fn(...args);
      } catch (err: any) {
        lastError = err;
        const isTransient =
          err?.code === 503 ||
          /transient|temporary|unavailable|timeout/i.test(err?.message || '');
        if (!isTransient || attempt === maxRetries) {
          break;
        }
        // Backoff esponenziale: 100ms, 200ms, 400ms
        await new Promise((resolve) => setTimeout(resolve, 100 * 2 ** (attempt - 1)));
      }
    }
    throw lastError;
  };
}

/**
 * Ottiene l'IP del client considerando proxy (X-Forwarded-For).
 */
export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) {
    const ips = Array.isArray(forwarded) ? forwarded : [forwarded];
    return ips[0].split(',')[0].trim();
  }
  return req.ip ?? req.socket?.remoteAddress ?? 'unknown';
}
