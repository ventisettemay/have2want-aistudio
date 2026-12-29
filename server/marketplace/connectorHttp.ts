/**
 * Helper HTTP sicuro e condiviso per connettori esterni (Fase 6).
 *
 * PROTEZIONI:
 *  - Solo schema `https:` obbligatorio.
 *  - Blocco credenziali embedded nell'URL e fragment.
 *  - Blocco loopback, reti private, link-local e host interni/metadata (anti-SSRF).
 *  - Allowlist esplicita tramite `CONNECTOR_ALLOWED_HOSTS` (fail-closed 503 se assente).
 *  - Supporto auth configurabile: `bearer`, `basic` (es. Bitrefill) e `oauth2` client_credentials (es. Reloadly).
 *  - Tutte le chiamate `fetch` usano `redirect: 'error'`, timeout 8s e `try/catch`.
 */

export type ConnectorAuthMode = 'bearer' | 'basic' | 'oauth2';

export interface ConnectorHttpConfig {
  providerName: string;
  apiUrl: string;
  authMode: ConnectorAuthMode;
  apiKey?: string;
  apiSecret?: string;
  oauthTokenUrl?: string;
  oauthClientId?: string;
  oauthClientSecret?: string;
  oauthAudience?: string;
  oauthScope?: string;
  allowedHostsCsv?: string;
}

export interface ConnectorFetchResponse {
  ok: boolean;
  status: number;
  text: () => Promise<string>;
  json: () => Promise<any>;
}

export type ConnectorFetchLike = (
  url: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    redirect?: RequestRedirect;
    signal?: AbortSignal;
  }
) => Promise<ConnectorFetchResponse>;

const CONNECTOR_TIMEOUT_MS = 8000;

interface CachedOAuthToken {
  accessToken: string;
  expiresAtMs: number;
}

const oauthTokenCache = new Map<string, CachedOAuthToken>();

export function clearConnectorOAuthCache(): void {
  oauthTokenCache.clear();
}

export function normalizeConnectorAuthMode(raw: unknown): ConnectorAuthMode | null {
  const clean = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!clean || clean === 'bearer') return 'bearer';
  if (clean === 'basic') return 'basic';
  if (clean === 'oauth2') return 'oauth2';
  return null;
}

export function parseAllowedHosts(csv: unknown): string[] {
  if (typeof csv !== 'string') return [];
  return csv
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

function isIpv4PrivateOrReserved(host: string): boolean {
  const parts = host.split('.');
  if (parts.length !== 4 || !parts.every((p) => /^\d{1,3}$/.test(p))) {
    return false;
  }
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => n < 0 || n > 255)) return true;
  const [a, b] = nums;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  return false;
}

function isDisallowedPrivateHostname(rawHostname: string): boolean {
  const host = rawHostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '::1' ||
    host === '0:0:0:0:0:0:0:1'
  ) {
    return true;
  }
  if (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80')) {
    return true;
  }
  if (host.includes(':') && (host.includes('127.0.0.1') || host.startsWith('::ffff:'))) {
    return true;
  }
  if (isIpv4PrivateOrReserved(host)) {
    return true;
  }
  return false;
}

export function isHostInAllowlist(hostname: string, allowlist: readonly string[]): boolean {
  const normalizedHost = hostname.trim().toLowerCase();
  return allowlist.some((pattern) => {
    if (pattern.startsWith('.')) {
      const bare = pattern.slice(1);
      return normalizedHost === bare || normalizedHost.endsWith(pattern);
    }
    return normalizedHost === pattern;
  });
}

export function validateConnectorHttpsUrl(
  rawUrl: unknown,
  allowedHostsCsv: unknown
): { ok: true; normalizedUrl: string; hostname: string } | { ok: false; status: number; code: string; error: string } {
  const cleanUrl = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!cleanUrl) {
    return { ok: false, status: 503, code: 'CONNECTOR_URL_MISSING', error: 'URL endpoint connettore non configurato.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(cleanUrl);
  } catch {
    return { ok: false, status: 503, code: 'CONNECTOR_URL_INVALID', error: 'URL endpoint connettore non valido.' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, status: 503, code: 'CONNECTOR_HTTPS_REQUIRED', error: 'Solo URL HTTPS sono consentiti per i connettori.' };
  }
  if (parsed.username || parsed.password || parsed.hash) {
    return { ok: false, status: 503, code: 'CONNECTOR_URL_UNSAFE', error: 'Credenziali embedded o fragment non consentiti nell’URL.' };
  }
  if (isDisallowedPrivateHostname(parsed.hostname)) {
    return { ok: false, status: 503, code: 'CONNECTOR_SSRF_BLOCKED', error: 'Host privato/loopback/riservato bloccato (anti-SSRF).' };
  }

  const allowlist = parseAllowedHosts(allowedHostsCsv);
  if (allowlist.length === 0) {
    return {
      ok: false,
      status: 503,
      code: 'CONNECTOR_ALLOWLIST_MISSING',
      error: 'CONNECTOR_ALLOWED_HOSTS non configurato: chiamate esterne bloccate (fail-closed).',
    };
  }
  if (!isHostInAllowlist(parsed.hostname, allowlist)) {
    return {
      ok: false,
      status: 503,
      code: 'CONNECTOR_HOST_NOT_ALLOWED',
      error: `Host ${parsed.hostname} non presente in CONNECTOR_ALLOWED_HOSTS.`,
    };
  }

  return {
    ok: true,
    normalizedUrl: parsed.toString(),
    hostname: parsed.hostname.toLowerCase(),
  };
}

export function validateConnectorHttpConfig(config: ConnectorHttpConfig):
  | {
      ok: true;
      apiUrl: string;
      authMode: ConnectorAuthMode;
      oauthTokenUrl?: string;
    }
  | { ok: false; status: number; code: string; error: string } {
  const urlCheck = validateConnectorHttpsUrl(config.apiUrl, config.allowedHostsCsv);
  if (urlCheck.ok === false && 'error' in urlCheck) {
    return urlCheck;
  }

  if (config.authMode === 'bearer') {
    if (!String(config.apiKey || '').trim()) {
      return {
        ok: false,
        status: 503,
        code: 'CONNECTOR_CREDENTIALS_MISSING',
        error: 'API Key Bearer non configurata per il connettore.',
      };
    }
    return { ok: true, apiUrl: urlCheck.normalizedUrl, authMode: 'bearer' };
  }

  if (config.authMode === 'basic') {
    if (!String(config.apiKey || '').trim()) {
      return {
        ok: false,
        status: 503,
        code: 'CONNECTOR_CREDENTIALS_MISSING',
        error: 'Credenziale Basic Auth mancante per il connettore.',
      };
    }
    return { ok: true, apiUrl: urlCheck.normalizedUrl, authMode: 'basic' };
  }

  // oauth2 client_credentials (es. Reloadly)
  const tokenUrlCheck = validateConnectorHttpsUrl(config.oauthTokenUrl, config.allowedHostsCsv);
  if (tokenUrlCheck.ok === false && 'error' in tokenUrlCheck) {
    return {
      ok: false,
      status: 503,
      code: 'CONNECTOR_OAUTH_TOKEN_URL_INVALID',
      error: tokenUrlCheck.error,
    };
  }
  if (!String(config.oauthClientId || '').trim() || !String(config.oauthClientSecret || '').trim()) {
    return {
      ok: false,
      status: 503,
      code: 'CONNECTOR_OAUTH_CREDENTIALS_MISSING',
      error: 'Credenziali OAuth2 (clientId / clientSecret) non configurate.',
    };
  }

  return {
    ok: true,
    apiUrl: urlCheck.normalizedUrl,
    authMode: 'oauth2',
    oauthTokenUrl: tokenUrlCheck.normalizedUrl,
  };
}

async function resolveConnectorAuthorizationHeader(params: {
  config: ConnectorHttpConfig;
  validated: { apiUrl: string; authMode: ConnectorAuthMode; oauthTokenUrl?: string };
  fetchImpl: ConnectorFetchLike;
  nowMs: number;
}): Promise<{ ok: true; authorization: string } | { ok: false; status: number; code: string; error: string }> {
  const { config, validated, fetchImpl, nowMs } = params;

  if (validated.authMode === 'bearer') {
    return { ok: true, authorization: `Bearer ${String(config.apiKey || '').trim()}` };
  }

  if (validated.authMode === 'basic') {
    const user = String(config.apiKey || '').trim();
    const pass = String(config.apiSecret || '').trim();
    const encoded = Buffer.from(`${user}:${pass}`, 'utf8').toString('base64');
    return { ok: true, authorization: `Basic ${encoded}` };
  }

  const tokenUrl = validated.oauthTokenUrl!;
  const clientId = String(config.oauthClientId || '').trim();
  const clientSecret = String(config.oauthClientSecret || '').trim();
  const cacheKey = `${tokenUrl}::${clientId}::${String(config.oauthAudience || '').trim()}`;
  const cached = oauthTokenCache.get(cacheKey);
  if (cached && cached.expiresAtMs > nowMs + 30_000) {
    return { ok: true, authorization: `Bearer ${cached.accessToken}` };
  }

  const payload: Record<string, string> = {
    grant_type: 'client_credentials',
    client_id: clientId,
    client_secret: clientSecret,
  };
  if (config.oauthAudience && config.oauthAudience.trim()) {
    payload.audience = config.oauthAudience.trim();
  }
  if (config.oauthScope && config.oauthScope.trim()) {
    payload.scope = config.oauthScope.trim();
  }

  try {
    const tokenRes = await fetchImpl(tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(CONNECTOR_TIMEOUT_MS),
      body: JSON.stringify(payload),
    });

    if (!tokenRes.ok) {
      return {
        ok: false,
        status: 502,
        code: 'CONNECTOR_OAUTH_TOKEN_FAILED',
        error: `OAuth2 token endpoint HTTP ${tokenRes.status}.`,
      };
    }

    const body = await tokenRes.json().catch(() => null);
    const accessToken = typeof body?.access_token === 'string' ? body.access_token.trim() : '';
    if (!accessToken) {
      return {
        ok: false,
        status: 502,
        code: 'CONNECTOR_OAUTH_TOKEN_INVALID',
        error: 'Risposta OAuth2 priva di access_token.',
      };
    }

    const expiresInSec = Number(body?.expires_in);
    const ttlMs = Number.isFinite(expiresInSec) && expiresInSec > 60 ? expiresInSec * 1000 : 300_000;
    oauthTokenCache.set(cacheKey, {
      accessToken,
      expiresAtMs: nowMs + ttlMs,
    });

    return { ok: true, authorization: `Bearer ${accessToken}` };
  } catch (err: any) {
    return {
      ok: false,
      status: 502,
      code: 'CONNECTOR_OAUTH_NETWORK_ERROR',
      error: err?.message || 'Errore di rete durante acquisizione token OAuth2.',
    };
  }
}

export async function postToConfiguredConnector(params: {
  config: ConnectorHttpConfig;
  body: Record<string, unknown>;
  idempotencyKey: string;
  fetchImpl?: ConnectorFetchLike;
  nowMs?: number;
}): Promise<
  | { ok: true; status: number; data: Record<string, unknown> }
  | { ok: false; status: number; code: string; error: string }
> {
  const validation = validateConnectorHttpConfig(params.config);
  if (validation.ok === false && 'error' in validation) {
    return validation;
  }

  const fetchImpl: ConnectorFetchLike = params.fetchImpl || (fetch as unknown as ConnectorFetchLike);
  const nowMs = params.nowMs ?? Date.now();
  const authRes = await resolveConnectorAuthorizationHeader({
    config: params.config,
    validated: validation,
    fetchImpl,
    nowMs,
  });
  if (authRes.ok === false && 'error' in authRes) {
    return authRes;
  }

  try {
    const res = await fetchImpl(validation.apiUrl, {
      method: 'POST',
      headers: {
        Authorization: authRes.authorization,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'Idempotency-Key': params.idempotencyKey,
      },
      redirect: 'error',
      signal: AbortSignal.timeout(CONNECTOR_TIMEOUT_MS),
      body: JSON.stringify(params.body),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg =
        typeof data?.error === 'string'
          ? data.error.slice(0, 200)
          : typeof data?.message === 'string'
          ? data.message.slice(0, 200)
          : `Provider HTTP ${res.status}`;
      return {
        ok: false,
        status: res.status >= 500 ? 502 : res.status || 502,
        code: 'CONNECTOR_PROVIDER_ERROR',
        error: msg,
      };
    }

    return {
      ok: true,
      status: res.status,
      data: data && typeof data === 'object' ? (data as Record<string, unknown>) : {},
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 502,
      code: 'CONNECTOR_NETWORK_ERROR',
      error: err?.message || 'Errore di comunicazione con il provider esterno.',
    };
  }
}
