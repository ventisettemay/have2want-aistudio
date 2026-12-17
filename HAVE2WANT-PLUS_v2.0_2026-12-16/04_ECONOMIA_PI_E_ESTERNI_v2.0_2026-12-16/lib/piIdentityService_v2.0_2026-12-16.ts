import { resolveApiUrl } from './apiConfig';
import { getCurrentPiAccessToken } from './piSdkService';
import { savePiIdentityToCloud } from './firestoreService';

export type PiKycAttestationStatus =
  | 'non_disponibile_via_api'
  | 'non_verificato_preview'
  | 'verificato_pi_api';

export interface PiIdentitySnapshot {
  piUid: string | null;
  firebaseUid: string | null;
  username: string;
  piAccountAuthenticated: boolean;
  kycAttestationStatus: PiKycAttestationStatus;
  kycAttestationLabel: string;
  kycExplanation: string;
  transactionsVerifiedCount: number;
  isDemoSession: boolean;
  antiDuplicateStatus: 'integra' | 'duplicato_rilevato' | 'non_verificabile';
  linkedAt?: string;
}

const IDENTITY_STORAGE_KEY = 'have2want_pi_identity_v1';
const IDENTITY_REGISTRY_KEY = 'have2want_pi_identity_registry_v1';
const identityListeners = new Set<(snap: PiIdentitySnapshot) => void>();

export function getKycAttestationLabel(status: PiKycAttestationStatus): string {
  if (status === 'verificato_pi_api') return 'Verificato da API ufficiale Pi';
  if (status === 'non_disponibile_via_api') return 'Non disponibile via API (/v2/me)';
  return 'Non verificato (anteprima locale)';
}

export function buildDefaultPiIdentitySnapshot(username = '@utente_locale'): PiIdentitySnapshot {
  return {
    piUid: null,
    firebaseUid: null,
    username,
    piAccountAuthenticated: false,
    kycAttestationStatus: 'non_verificato_preview',
    kycAttestationLabel: getKycAttestationLabel('non_verificato_preview'),
    kycExplanation:
      'La verifica KYC ufficiale Pi Network non è disponibile tramite API pubblica standard (/v2/me) né in anteprima locale: la piattaforma non simula mai la verifica KYC.',
    transactionsVerifiedCount: 0,
    isDemoSession: true,
    antiDuplicateStatus: 'non_verificabile',
  };
}

export function getPiIdentitySnapshot(): PiIdentitySnapshot {
  try {
    if (typeof localStorage === 'undefined') return buildDefaultPiIdentitySnapshot();
    const raw = localStorage.getItem(IDENTITY_STORAGE_KEY);
    if (!raw) return buildDefaultPiIdentitySnapshot();
    const parsed = JSON.parse(raw);
    const merged: PiIdentitySnapshot = {
      ...buildDefaultPiIdentitySnapshot(),
      ...parsed,
    };
    merged.kycAttestationLabel =
      parsed?.kycAttestationLabel || getKycAttestationLabel(merged.kycAttestationStatus);
    return merged;
  } catch {
    return buildDefaultPiIdentitySnapshot();
  }
}

export const getStoredPiIdentitySnapshot = getPiIdentitySnapshot;

export function savePiIdentitySnapshot(snapshot: PiIdentitySnapshot): PiIdentitySnapshot {
  const enriched: PiIdentitySnapshot = {
    ...snapshot,
    kycAttestationLabel:
      snapshot.kycAttestationLabel || getKycAttestationLabel(snapshot.kycAttestationStatus),
  };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(IDENTITY_STORAGE_KEY, JSON.stringify(enriched));
    }
  } catch {
    // ignore storage errors
  }
  identityListeners.forEach((cb) => cb(enriched));
  return enriched;
}

export function subscribePiIdentitySnapshot(
  callback: (snapshot: PiIdentitySnapshot) => void
): () => void {
  identityListeners.add(callback);
  callback(getPiIdentitySnapshot());
  return () => {
    identityListeners.delete(callback);
  };
}

/**
 * Controllo anti-duplicato account / manipolazione:
 * verifica che uno stesso username normalizzato non venga associato a piUid diversi
 * e che lo stesso piUid non risulti duplicato su sessioni confliggenti.
 */
export function checkAndRegisterPiIdentityClaim(claim: {
  piUid: string;
  firebaseUid?: string | null;
  username: string;
  isDemoSession: boolean;
}): { duplicateDetected: boolean; reason?: string } {
  if (claim.isDemoSession || !claim.piUid) {
    return { duplicateDetected: false };
  }
  const normUser = claim.username.trim().replace(/^@+/, '').toLowerCase();
  const cleanUid = claim.piUid.trim();
  try {
    if (typeof localStorage === 'undefined') return { duplicateDetected: false };
    const raw = localStorage.getItem(IDENTITY_REGISTRY_KEY);
    const registry: Record<string, string> = raw ? JSON.parse(raw) : {};
    const existingUidForUser = registry[normUser];
    if (existingUidForUser && existingUidForUser !== cleanUid) {
      return {
        duplicateDetected: true,
        reason: `Conflitto identità rilevato: lo username @${normUser} risulta già associato ad un altro Pi UID (${existingUidForUser.slice(0, 8)}…).`,
      };
    }
    registry[normUser] = cleanUid;
    localStorage.setItem(IDENTITY_REGISTRY_KEY, JSON.stringify(registry));
  } catch {
    // ignore storage errors
  }
  return { duplicateDetected: false };
}

/**
 * Sincronizza l'identità Pi reale dal server (`/api/pi/identity`) ispezionando /v2/me.
 * Separa nettamente Identità / KYC ufficiale vs Transazioni verificate.
 */
export async function syncPiIdentityWithServer(params: {
  accessToken?: string | null;
  verifiedTransactionsCount?: number;
  fallbackUsername?: string;
}): Promise<PiIdentitySnapshot> {
  const token = params.accessToken || getCurrentPiAccessToken();
  const txCount = Math.max(0, Math.round(Number(params.verifiedTransactionsCount || 0)));

  if (!token || typeof fetch !== 'function') {
    const prev = getPiIdentitySnapshot();
    const demoSnapshot: PiIdentitySnapshot = {
      ...prev,
      username: params.fallbackUsername || prev.username,
      piAccountAuthenticated: false,
      kycAttestationStatus: 'non_verificato_preview',
      kycExplanation:
        'Sessione web/preview senza token Pi SDK verificato su /v2/me: identità e KYC non dichiarati come verificati.',
      transactionsVerifiedCount: txCount,
      isDemoSession: true,
      antiDuplicateStatus: 'non_verificabile',
    };
    return savePiIdentitySnapshot(demoSnapshot);
  }

  try {
    const res = await fetch(resolveApiUrl('/api/pi/identity'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ accessToken: token }),
    });
    const payload: any = await res.json().catch(() => null);
    if (!res.ok || !payload?.success || !payload?.piUid) {
      const failed: PiIdentitySnapshot = {
        ...buildDefaultPiIdentitySnapshot(params.fallbackUsername),
        transactionsVerifiedCount: txCount,
        isDemoSession: true,
        kycExplanation:
          payload?.error || 'Token Pi non verificato dal server (/v2/me).',
      };
      return savePiIdentitySnapshot(failed);
    }

    const dupCheck = checkAndRegisterPiIdentityClaim({
      piUid: String(payload.piUid),
      firebaseUid: payload.firebaseUid || null,
      username: String(payload.username || params.fallbackUsername || '@pioneer'),
      isDemoSession: false,
    });

    const kycStatus: PiKycAttestationStatus =
      payload.kycAttestationStatus === 'verificato_pi_api'
        ? 'verificato_pi_api'
        : 'non_disponibile_via_api';

    const snapshot: PiIdentitySnapshot = {
      piUid: String(payload.piUid),
      firebaseUid: payload.firebaseUid ? String(payload.firebaseUid) : null,
      username: String(payload.username || params.fallbackUsername || '@pioneer'),
      piAccountAuthenticated: true,
      kycAttestationStatus: kycStatus,
      kycAttestationLabel: getKycAttestationLabel(kycStatus),
      kycExplanation:
        payload.kycExplanation ||
        'Account Pi autenticato su /v2/me (username + uid). L’attestazione KYC documentale non è esposta dagli endpoint standard /v2/me e non viene simulata.',
      transactionsVerifiedCount: txCount,
      isDemoSession: false,
      antiDuplicateStatus: dupCheck.duplicateDetected ? 'duplicato_rilevato' : 'integra',
      linkedAt: new Date().toISOString(),
    };

    savePiIdentitySnapshot(snapshot);
    void savePiIdentityToCloud({
      id: snapshot.firebaseUid || snapshot.piUid || 'pi_user',
      piUid: snapshot.piUid,
      username: snapshot.username,
      piAccountAuthenticated: snapshot.piAccountAuthenticated,
      kycAttestationStatus: snapshot.kycAttestationStatus,
      transactionsVerifiedCount: snapshot.transactionsVerifiedCount,
      antiDuplicateStatus: snapshot.antiDuplicateStatus,
      isDemoSession: false,
    });
    return snapshot;
  } catch (err: any) {
    const prev = getPiIdentitySnapshot();
    return savePiIdentitySnapshot({
      ...prev,
      transactionsVerifiedCount: txCount,
      kycExplanation: err?.message || 'Errore verifica identità Pi sul server.',
    });
  }
}
