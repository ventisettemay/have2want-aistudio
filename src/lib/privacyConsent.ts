/**
 * privacyConsent.ts
 * Gestione reale e revocabile di Privacy, Consenso Geografico e Persistenza Locale.
 * Principio "Non devi memorizzare":
 * - Tutto parte in RAM con consensi disattivati (default false).
 * - Nessuna lettura/scrittura automatica su localStorage né GPS automatico all'avvio.
 * - L'utente può revocare qualsiasi permesso o cancellare ogni dato locale in qualsiasi momento.
 */

export interface PrivacyConsentState {
  locationSearchConsent: boolean;
  chatLocationConsent: boolean;
  globePresenceVisible: boolean;
  rememberPreferences: boolean;
  updatedAt: number;
}

const CONSENT_STORAGE_KEY = 'have2want_privacy_consent_v1';

export const H2W_LOCAL_STORAGE_KEYS = [
  CONSENT_STORAGE_KEY,
  'have2want_user_city',
  'h2w_user_country_coords',
  'h2w_share_location',
  'have2want_pioneer_user',
  'have2want_pioneer_rewards_v1',
  'have2want_active_wallet_id',
  'h2w_salvavatutto_upvotes_v1',
  'have2want_legal_accepted',
  'have2want_legal_timestamp',
  'have2want_legal_country',
  'h2w_actionflow_apps_v1',
  'h2w_marketplace_orders_v1',
  'h2w_marketplace_internal_orders_v1',
  'h2w_marketplace_noncustodial_wallet_v1',
  'pi_access_token',
] as const;

const DEFAULT_CONSENT_STATE: PrivacyConsentState = {
  locationSearchConsent: false,
  chatLocationConsent: false,
  globePresenceVisible: false,
  rememberPreferences: false,
  updatedAt: 0,
};

let memoryConsentState: PrivacyConsentState = { ...DEFAULT_CONSENT_STATE };
let memorySessionUserCity = '';
let memorySessionPioneerUsername: string | null = null;
let memoryShareLocation = false;

type ConsentListener = (state: PrivacyConsentState) => void;
const listeners = new Set<ConsentListener>();

function loadConsentOnlyIfOptedIn(): PrivacyConsentState {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(CONSENT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.rememberPreferences === true) {
          return {
            locationSearchConsent: Boolean(parsed.locationSearchConsent),
            chatLocationConsent: Boolean(parsed.chatLocationConsent),
            globePresenceVisible: Boolean(parsed.globePresenceVisible),
            rememberPreferences: true,
            updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
          };
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  return memoryConsentState;
}

memoryConsentState = loadConsentOnlyIfOptedIn();

function notifyListeners() {
  const snapshot = getPrivacyConsentState();
  listeners.forEach((fn) => {
    try {
      fn(snapshot);
    } catch {
      // ignore listener errors
    }
  });
}

export function getPrivacyConsentState(): PrivacyConsentState {
  return { ...memoryConsentState };
}

export function updatePrivacyConsentState(
  patch: Partial<Omit<PrivacyConsentState, 'updatedAt'>>
): PrivacyConsentState {
  const next: PrivacyConsentState = {
    ...memoryConsentState,
    ...patch,
    updatedAt: Date.now(),
  };
  memoryConsentState = next;

  try {
    if (typeof localStorage !== 'undefined') {
      if (next.rememberPreferences) {
        localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(next));
      } else {
        localStorage.removeItem(CONSENT_STORAGE_KEY);
      }
    }
  } catch {
    // ignore storage errors
  }

  notifyListeners();
  return getPrivacyConsentState();
}

export function subscribePrivacyConsent(listener: ConsentListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function hasLocationSearchConsent(): boolean {
  return Boolean(memoryConsentState.locationSearchConsent);
}

export function hasChatLocationConsent(): boolean {
  return Boolean(memoryConsentState.chatLocationConsent);
}

export function isGlobePresenceVisible(): boolean {
  return Boolean(memoryConsentState.globePresenceVisible);
}

export function shouldRememberPreferences(): boolean {
  return Boolean(memoryConsentState.rememberPreferences);
}

export function getSessionUserCity(): string {
  if (memoryConsentState.rememberPreferences) {
    try {
      if (typeof localStorage !== 'undefined') {
        const saved = localStorage.getItem('have2want_user_city');
        if (saved) memorySessionUserCity = saved;
      }
    } catch {
      // ignore
    }
  }
  return memorySessionUserCity;
}

export function setSessionUserCity(city: string): void {
  const cleaned = String(city || '').trim();
  memorySessionUserCity = cleaned;
  try {
    if (typeof localStorage !== 'undefined') {
      if (memoryConsentState.rememberPreferences && cleaned) {
        localStorage.setItem('have2want_user_city', cleaned);
      } else {
        localStorage.removeItem('have2want_user_city');
      }
    }
  } catch {
    // ignore
  }
}

export function getSessionPioneerUsername(): string | null {
  if (memoryConsentState.rememberPreferences) {
    try {
      if (typeof localStorage !== 'undefined') {
        const saved = localStorage.getItem('have2want_pioneer_user');
        if (saved) memorySessionPioneerUsername = saved;
      }
    } catch {
      // ignore
    }
  }
  return memorySessionPioneerUsername;
}

export function setSessionPioneerUsername(username: string | null): void {
  memorySessionPioneerUsername = username;
  try {
    if (typeof localStorage !== 'undefined') {
      if (memoryConsentState.rememberPreferences && username) {
        localStorage.setItem('have2want_pioneer_user', username);
      } else {
        localStorage.removeItem('have2want_pioneer_user');
      }
    }
  } catch {
    // ignore
  }
}

export function getSessionShareLocation(): boolean {
  if (memoryConsentState.rememberPreferences && memoryConsentState.locationSearchConsent) {
    try {
      if (typeof localStorage !== 'undefined') {
        return localStorage.getItem('h2w_share_location') === 'true';
      }
    } catch {
      // ignore
    }
  }
  return memoryShareLocation;
}

export function setSessionShareLocation(enabled: boolean): void {
  memoryShareLocation = Boolean(enabled);
  updatePrivacyConsentState({ locationSearchConsent: Boolean(enabled) });
  try {
    if (typeof localStorage !== 'undefined') {
      if (memoryConsentState.rememberPreferences && enabled) {
        localStorage.setItem('h2w_share_location', 'true');
      } else {
        localStorage.removeItem('h2w_share_location');
      }
    }
  } catch {
    // ignore
  }
}

export function clearAllLocalH2WStorage(): number {
  let clearedCount = 0;
  memoryConsentState = { ...DEFAULT_CONSENT_STATE, updatedAt: Date.now() };
  memorySessionUserCity = '';
  memorySessionPioneerUsername = null;
  memoryShareLocation = false;

  try {
    if (typeof localStorage !== 'undefined') {
      for (const key of H2W_LOCAL_STORAGE_KEYS) {
        if (localStorage.getItem(key) !== null) {
          clearedCount += 1;
        }
        localStorage.removeItem(key);
      }
    }
    if (typeof sessionStorage !== 'undefined') {
      if (sessionStorage.getItem('have2want_pi_access_token') !== null) {
        clearedCount += 1;
      }
      sessionStorage.removeItem('have2want_pi_access_token');
    }
  } catch {
    // ignore storage errors
  }

  notifyListeners();
  return clearedCount;
}

export function resetPrivacyConsentForTests(): void {
  memoryConsentState = { ...DEFAULT_CONSENT_STATE };
  memorySessionUserCity = '';
  memorySessionPioneerUsername = null;
  memoryShareLocation = false;
  notifyListeners();
}
