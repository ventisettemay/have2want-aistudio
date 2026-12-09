/**
 * Client centralizzato per il signaling WebRTC.
 * Riutilizza gli endpoint backend esistenti (/api/calls, /api/calls/:callId/signal).
 */
import { buildApiUrl } from './apiConfig';
import { getCurrentPiAccessToken, getH2WAuthHeaders } from './piSdkService';
import { getDynamicIceServers } from './turnService';

export type SignalType = 'offer' | 'answer' | 'ice-candidate';

export interface SignalPayload {
  type: 'offer' | 'answer' | 'ice-candidate';
  payload: RTCSessionDescriptionInit | RTCIceCandidateInit | any;
}

export interface CreateCallRequest {
  calleeUid: string;
  listingId?: string;
}

export interface CreateCallResponse {
  success: boolean;
  callId: string;
  error?: string;
}

export interface SignalRequest {
  callId: string;
  type: SignalType;
  payload: any;
}

export interface SignalResponse {
  success: boolean;
  signalId?: string;
  error?: string;
}

export interface GetSignalsResponse {
  success: boolean;
  signals: Array<{
    id: string;
    callId: string;
    senderUid: string;
    type: SignalType;
    payload: any;
    timestamp: string;
  }>;
  error?: string;
}

export interface UpdateCallStatusRequest {
  callId: string;
  status: 'ringing' | 'connected' | 'ended' | 'rejected' | 'missed';
  durationSec?: number;
}

export interface CallStatusResponse {
  success: boolean;
  error?: string;
}

/**
 * Crea una nuova chiamata WebRTC.
 */
export async function createCall(
  piAccessToken: string,
  calleeUid: string,
  listingId?: string
): Promise<CreateCallResponse> {
  const headers = await getH2WAuthHeaders(
    { 'Content-Type': 'application/json' },
    piAccessToken || undefined
  );
  const res = await fetch(buildApiUrl('/api/calls'), {
    method: 'POST',
    headers,
    body: JSON.stringify({ calleeUid, listingId }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { success: false, callId: '', error: data?.error || `HTTP ${res.status}` };
  }
  return data;
}

/**
 * Invia un segnale di signaling (offer, answer, ice-candidate).
 */
export async function sendSignal(
  piAccessToken: string,
  callId: string,
  type: 'offer' | 'answer' | 'ice-candidate',
  payload: any
): Promise<SignalResponse> {
  const headers = await getH2WAuthHeaders(
    { 'Content-Type': 'application/json' },
    piAccessToken || undefined
  );
  const res = await fetch(buildApiUrl(`/api/calls/${encodeURIComponent(callId)}/signal`), {
    method: 'POST',
    headers,
    body: JSON.stringify({ type, payload }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { success: false, error: data?.error || `HTTP ${res.status}` };
  }
  return { success: true, signalId: data.signalId };
}

/**
 * Recupera i messaggi di signaling per una chiamata (polling).
 */
export async function getSignals(
  piAccessToken: string,
  callId: string
): Promise<GetSignalsResponse> {
  const headers = await getH2WAuthHeaders({}, piAccessToken || undefined);
  const res = await fetch(buildApiUrl(`/api/calls/${encodeURIComponent(callId)}/signaling`), {
    method: 'GET',
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { success: false, signals: [], error: data?.error || `HTTP ${res.status}` };
  }
  return data;
}

/**
 * Aggiorna lo stato di una chiamata.
 */
export async function updateCallStatus(
  piAccessToken: string,
  callId: string,
  status: 'ringing' | 'connected' | 'ended' | 'rejected' | 'missed',
  durationSec?: number
): Promise<CallStatusResponse> {
  const headers = await getH2WAuthHeaders(
    { 'Content-Type': 'application/json' },
    piAccessToken || undefined
  );
  const res = await fetch(buildApiUrl(`/api/calls/${encodeURIComponent(callId)}`), {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ status, durationSec }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { success: false, error: data?.error || `HTTP ${res.status}` };
  }
  return { success: true };
}

/**
 * Helper unificato per ottenere il token Pi corrente (sessionStorage / Pi SDK).
 */
export function getPiAccessToken(): string | null {
  const current = getCurrentPiAccessToken();
  if (current) return current;
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return null;
  return localStorage.getItem('pi_access_token') || null;
}

/**
 * Salva il token Pi in sessionStorage (allineato a piSdkService).
 */
export function setPiAccessToken(token: string): void {
  if (typeof window !== 'undefined' && typeof sessionStorage !== 'undefined') {
    sessionStorage.setItem('have2want_pi_access_token', token);
  }
}

/**
 * Rimuove i token Pi salvati in sessionStorage e localStorage legacy.
 */
export function clearPiAccessToken(): void {
  if (typeof window !== 'undefined') {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem('have2want_pi_access_token');
      }
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem('pi_access_token');
      }
    } catch {
      // ignore
    }
  }
}

