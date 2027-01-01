/**
 * Stato delle integrazioni esterne, letto dai binding di runtime.
 *
 * Espone esclusivamente booleani: nessun valore, nessun prefisso di chiave,
 * nessuna lunghezza. Le chiavi vengono lette da `process.env` su Node e
 * dall'oggetto `env` del Worker su Cloudflare, con gli stessi nomi.
 */

export const INTEGRATION_KEYS = [
  'WINDY_WEBCAMS_API_KEY',
  'UPSTASH_REDIS_REST_URL',
  'UPSTASH_REDIS_REST_TOKEN',
  'TURSO_DATABASE_URL',
  'TURSO_AUTH_TOKEN',
  'POSTHOG_API_KEY',
  'POSTHOG_HOST',
  'TOMTOM_API_KEY',
  'CF_ACCOUNT_ID',
  'CF_API_TOKEN',
  'CLOUDINARY_CLOUD_NAME',
  'CLOUDINARY_UPLOAD_PRESET',
  'GROQ_API_KEY',
  'AD_SESSION_SECRET',
  'PI_EXT_WALLET_PUBLIC_KEY',
] as const;

export type IntegrationKey = (typeof INTEGRATION_KEYS)[number];

export type IntegrationsEnv = { [K in IntegrationKey]?: unknown };

export type IntegrationGroup =
  | 'upstash'
  | 'turso'
  | 'cloudinary'
  | 'cloudflareAi'
  | 'posthog'
  | 'tomtom'
  | 'windy'
  | 'groq'
  | 'adSession'
  | 'externalWallet';

export interface IntegrationsStatusResponse {
  success: true;
  integrations: Record<IntegrationKey, { configured: boolean }>;
  groups: Record<IntegrationGroup, boolean>;
  allConfigured: boolean;
}

// Il trim copre i valori incollati da dashboard con a capo o spazi finali.
function hasValue(env: IntegrationsEnv, key: IntegrationKey): boolean {
  const raw = env?.[key];
  return typeof raw === 'string' && raw.trim().length > 0;
}

export function buildIntegrationsStatus(env: IntegrationsEnv = {}): IntegrationsStatusResponse {
  const integrations = {} as Record<IntegrationKey, { configured: boolean }>;
  for (const key of INTEGRATION_KEYS) {
    integrations[key] = { configured: hasValue(env, key) };
  }

  const ok = (key: IntegrationKey) => integrations[key].configured;
  const groups: Record<IntegrationGroup, boolean> = {
    upstash: ok('UPSTASH_REDIS_REST_URL') && ok('UPSTASH_REDIS_REST_TOKEN'),
    turso: ok('TURSO_DATABASE_URL') && ok('TURSO_AUTH_TOKEN'),
    cloudinary: ok('CLOUDINARY_CLOUD_NAME') && ok('CLOUDINARY_UPLOAD_PRESET'),
    cloudflareAi: ok('CF_ACCOUNT_ID') && ok('CF_API_TOKEN'),
    posthog: ok('POSTHOG_API_KEY') && ok('POSTHOG_HOST'),
    tomtom: ok('TOMTOM_API_KEY'),
    windy: ok('WINDY_WEBCAMS_API_KEY'),
    groq: ok('GROQ_API_KEY'),
    adSession: ok('AD_SESSION_SECRET'),
    externalWallet: ok('PI_EXT_WALLET_PUBLIC_KEY'),
  };

  return {
    success: true,
    integrations,
    groups,
    allConfigured: Object.values(groups).every(Boolean),
  };
}

/** Riconosce `/api` e `/api/...`: le rotte API mancanti non devono servire l'app. */
export function isApiPath(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, '');
  return clean === '/api' || clean.startsWith('/api/');
}
