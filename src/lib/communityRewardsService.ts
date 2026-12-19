/**
 * communityRewardsService.ts
 * Fonte unica di verità (Single Source of Truth) per il Wallet interno in Pi Coin (π):
 * - Saldo interno unico espresso esclusivamente in Pi Coin (piBalance)
 * - Saldo Pi Esercenti/Abbonamenti (merchantPiBalance)
 * - Persistenza cross-device su Cloud Firebase Firestore + cache locale localStorage
 * - Prelievo non-custodial su Pi Network tramite backend (/api/pi/withdraw)
 * Zero punti comunitari, zero EUR, zero USDT.
 */

import {
  loadWalletFromCloud,
  normalizeWalletId,
  saveWalletToCloud,
  subscribeToWalletCloud,
} from './firestoreService';
import { buildApiUrl } from './apiConfig';
import { auth } from './firebase';
import { getCurrentPiAccessToken } from './piSdkService';

export interface RewardTransaction {
  id: string;
  type: 'EARN_REAL_LISTING' | 'EARN_AD_VIEW' | 'EARN_COMMUNITY_ENGAGE' | 'WITHDRAW_PI' | 'SPEND_PI';
  description: string;
  piDelta: number;
  timestamp: number;
  txHash?: string;
  status: 'completed' | 'pending' | 'rejected';
}

export interface PioneerRewardsState {
  walletId: string;
  piBalance: number;
  totalPiEarned: number;
  pioneerUsername: string;
  pioneerWalletAddress: string;
  merchantPiBalance: number;
  adStreamEnabled: boolean;
  adCompletedStreak: number;
  updatedAt: number;
  history: RewardTransaction[];
}

export const REWARDS_CONFIG = {
  MIN_WITHDRAWAL_PI: 0.50,
  BLOCKCHAIN_TRANSACTION_FEE_PI: 0.01,
  PI_REWARDS: {
    QUICK_SPONSOR_AD: 0.004,
    BANNER_CLICK: 0.002,
    COMMUNITY_SHARING: 0.005,
    REAL_LISTING_BASIC: 0.06,
    REAL_LISTING_VERIFIED: 0.12,
    REAL_EXCHANGE_CONCLUDED: 0.25,
  },
};

const STORAGE_KEY = 'have2want_pioneer_pi_wallet_v2';
const WALLET_USER_KEY = 'have2want_active_wallet_id';

type RewardsListener = (state: PioneerRewardsState) => void;
const listeners = new Set<RewardsListener>();
let cloudUnsubscribe: (() => void) | null = null;
let cloudSyncTimer: ReturnType<typeof setTimeout> | null = null;
let activeWalletIdCache: string | null = null;

function isTestEnvironment(): boolean {
  try {
    return Boolean(
      typeof process !== 'undefined' &&
        (process.env.VITEST || process.env.NODE_ENV === 'test')
    );
  } catch {
    return false;
  }
}

function getActiveWalletId(): string {
  if (activeWalletIdCache) return activeWalletIdCache;
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    const saved = localStorage.getItem(WALLET_USER_KEY);
    if (saved) {
      activeWalletIdCache = normalizeWalletId(saved);
      return activeWalletIdCache;
    }
  }
  return 'user_pioneer_001';
}

function roundPi(val: number): number {
  return Math.round((Number(val) || 0) * 1000000) / 1000000;
}

function getInitialRewardsState(walletId = getActiveWalletId()): PioneerRewardsState {
  return {
    walletId: normalizeWalletId(walletId),
    piBalance: 0.12,
    totalPiEarned: 0.12,
    pioneerUsername: '@pioniere_001',
    pioneerWalletAddress: '',
    merchantPiBalance: 0,
    adStreamEnabled: true,
    adCompletedStreak: 0,
    updatedAt: Date.now(),
    history: [
      {
        id: 'tx_init_welcome',
        type: 'EARN_COMMUNITY_ENGAGE',
        description: 'Saldo iniziale Pi Coin HAVE2WANT',
        piDelta: 0.12,
        timestamp: Date.now() - 3600000 * 24,
        status: 'completed',
      },
    ],
  };
}

function normalizeState(raw: Partial<PioneerRewardsState> & Record<string, any>): PioneerRewardsState {
  const base = getInitialRewardsState(raw.walletId || getActiveWalletId());
  const rawPi = typeof raw.piBalance === 'number' && !Number.isNaN(raw.piBalance)
    ? Math.max(0, roundPi(raw.piBalance))
    : base.piBalance;
  const rawTotalPi = typeof raw.totalPiEarned === 'number' && !Number.isNaN(raw.totalPiEarned)
    ? Math.max(0, roundPi(raw.totalPiEarned))
    : Math.max(base.totalPiEarned, rawPi);
  return {
    walletId: normalizeWalletId(raw.walletId || base.walletId),
    piBalance: rawPi,
    totalPiEarned: rawTotalPi,
    pioneerUsername: raw.pioneerUsername || base.pioneerUsername,
    pioneerWalletAddress: raw.pioneerWalletAddress || '',
    merchantPiBalance:
      typeof raw.merchantPiBalance === 'number' && !Number.isNaN(raw.merchantPiBalance)
        ? Math.max(0, roundPi(raw.merchantPiBalance))
        : 0,
    adStreamEnabled: typeof raw.adStreamEnabled === 'boolean' ? raw.adStreamEnabled : true,
    adCompletedStreak: typeof raw.adCompletedStreak === 'number' ? raw.adCompletedStreak : 0,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
    history: Array.isArray(raw.history) ? raw.history : base.history,
  };
}

function notifyListeners(state: PioneerRewardsState) {
  listeners.forEach((fn) => {
    try {
      fn(state);
    } catch {
      // ignore subscriber render warnings
    }
  });
}

function scheduleCloudSync(state: PioneerRewardsState) {
  if (typeof window === 'undefined' || isTestEnvironment()) return;
  if (cloudSyncTimer) clearTimeout(cloudSyncTimer);
  cloudSyncTimer = setTimeout(() => {
    saveWalletToCloud(state.walletId, {
      walletId: state.walletId,
      pointsBalance: 0,
      totalPointsEarned: 0,
      piBalance: state.piBalance,
      totalPiEarned: state.totalPiEarned,
      merchantPiBalance: state.merchantPiBalance,
      pioneerUsername: state.pioneerUsername,
      pioneerWalletAddress: state.pioneerWalletAddress,
      adStreamEnabled: state.adStreamEnabled,
      adCompletedStreak: state.adCompletedStreak,
      history: state.history,
      updatedAt: state.updatedAt,
    }).catch(() => {});
  }, 250);
}

export async function syncWalletDeltaToCloud(params: {
  state: PioneerRewardsState;
  piDelta: number;
  merchantPiDelta?: number;
  actionType: string;
  description: string;
  txId: string;
  piPaymentId?: string;
  txHash?: string;
  adCompletedStreakDelta?: number;
}): Promise<{ synced: boolean; piBalance?: number; reason?: string }> {
  if (typeof window === 'undefined' || isTestEnvironment() || typeof fetch !== 'function') {
    return { synced: false, reason: 'skipped_non_browser' };
  }

  try {
    const firebaseIdToken = auth.currentUser
      ? await auth.currentUser.getIdToken().catch(() => '')
      : '';
    const piAccessToken = getCurrentPiAccessToken() || '';
    if (!firebaseIdToken && !piAccessToken) {
      return { synced: false, reason: 'unauthenticated' };
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (piAccessToken) {
      headers.Authorization = `Bearer ${piAccessToken}`;
    }
    if (firebaseIdToken) {
      headers['X-Firebase-Token'] = firebaseIdToken;
    }

    const res = await fetch(buildApiUrl('/api/wallet/points'), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        walletId: params.state.walletId,
        piDelta: params.piDelta,
        merchantPiDelta: params.merchantPiDelta ?? 0,
        actionType: params.actionType,
        description: params.description,
        txId: params.txId,
        piPaymentId: params.piPaymentId,
        txHash: params.txHash,
        piEquivalent: params.piDelta,
        pioneerUsername: params.state.pioneerUsername,
        pioneerWalletAddress: params.state.pioneerWalletAddress,
        adStreamEnabled: params.state.adStreamEnabled,
        adCompletedStreakDelta: params.adCompletedStreakDelta ?? 0,
      }),
    });

    const data: any = await res.json().catch(() => null);
    if (!res.ok || !data?.synced) {
      return { synced: false, reason: data?.error || `http_${res.status}` };
    }

    const latest = getPioneerRewardsState();
    if (latest.walletId === params.state.walletId) {
      savePioneerRewardsState(
        {
          ...latest,
          piBalance:
            typeof data.piBalance === 'number' ? data.piBalance : latest.piBalance,
          merchantPiBalance:
            typeof data.merchantPiBalance === 'number'
              ? data.merchantPiBalance
              : latest.merchantPiBalance,
          updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : Date.now(),
        },
        { skipCloudSync: true }
      );
    }

    return { synced: true, piBalance: data.piBalance ?? latest.piBalance };
  } catch {
    return { synced: false, reason: 'network_error' };
  }
}

export function subscribeRewardsState(listener: RewardsListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getPioneerRewardsState(): PioneerRewardsState {
  if (typeof window === 'undefined') {
    return getInitialRewardsState();
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return normalizeState(JSON.parse(raw));
    }
  } catch (err) {
    console.warn('Errore lettura wallet Pi state:', err);
  }

  const initial = getInitialRewardsState();
  savePioneerRewardsState(initial);
  return initial;
}

export function savePioneerRewardsState(
  state: PioneerRewardsState,
  options: { skipCloudSync?: boolean } = {}
): void {
  const normalized = normalizeState({
    ...state,
    updatedAt: options.skipCloudSync ? state.updatedAt : Date.now(),
  });

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    } catch (err) {
      console.error('Errore salvataggio wallet Pi state:', err);
    }
  }

  notifyListeners(normalized);

  if (!options.skipCloudSync) {
    scheduleCloudSync(normalized);
  }
}

/**
 * Collega il portafoglio locale all'utente attivo e sincronizza il saldo π con Cloud Firestore
 */
export async function setActiveWalletUser(
  userId?: string | null,
  username?: string | null
): Promise<PioneerRewardsState> {
  const walletId = normalizeWalletId(userId || username || getActiveWalletId());
  activeWalletIdCache = walletId;

  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    localStorage.setItem(WALLET_USER_KEY, walletId);
  }

  const currentLocal = getPioneerRewardsState();
  const updatedLocal = normalizeState({
    ...currentLocal,
    walletId,
    pioneerUsername: username || currentLocal.pioneerUsername,
  });
  savePioneerRewardsState(updatedLocal, { skipCloudSync: true });

  if (!isTestEnvironment() && typeof window !== 'undefined') {
    try {
      const cloud = await loadWalletFromCloud(walletId);
      if (cloud && cloud.updatedAt >= updatedLocal.updatedAt) {
        const merged = normalizeState({
          ...updatedLocal,
          ...cloud,
          walletId,
          piBalance: typeof (cloud as any).piBalance === 'number' ? (cloud as any).piBalance : updatedLocal.piBalance,
          pioneerUsername: username || cloud.pioneerUsername || updatedLocal.pioneerUsername,
        });
        savePioneerRewardsState(merged, { skipCloudSync: true });
      } else {
        await saveWalletToCloud(walletId, {
          ...updatedLocal,
          pointsBalance: 0,
          totalPointsEarned: 0,
        });
      }

      if (cloudUnsubscribe) {
        cloudUnsubscribe();
      }
      cloudUnsubscribe = subscribeToWalletCloud(walletId, (remoteWallet) => {
        const latestLocal = getPioneerRewardsState();
        if (remoteWallet.updatedAt > latestLocal.updatedAt) {
          const synced = normalizeState({
            ...latestLocal,
            ...remoteWallet,
            walletId,
            piBalance:
              typeof (remoteWallet as any).piBalance === 'number'
                ? (remoteWallet as any).piBalance
                : latestLocal.piBalance,
          });
          savePioneerRewardsState(synced, { skipCloudSync: true });
        }
      });
    } catch {
      // mantiene cache locale funzionante se Firestore non è raggiungibile
    }
  }

  return getPioneerRewardsState();
}

/**
 * Accredita Pi Coin (π) direttamente sul wallet interno per interazioni verificate (zero punti)
 */
export function creditPiReward(
  actionType: keyof typeof REWARDS_CONFIG.PI_REWARDS,
  customDescription?: string
): { success: boolean; newBalancePi: number; piEarned: number } {
  const piAmount = REWARDS_CONFIG.PI_REWARDS[actionType] || 0;
  if (piAmount <= 0) {
    return { success: false, newBalancePi: getPioneerRewardsState().piBalance, piEarned: 0 };
  }

  const state = getPioneerRewardsState();
  state.piBalance = roundPi(state.piBalance + piAmount);
  state.totalPiEarned = roundPi(state.totalPiEarned + piAmount);
  if (actionType === 'QUICK_SPONSOR_AD') {
    state.adCompletedStreak = (state.adCompletedStreak || 0) + 1;
  }

  const descMap: Record<string, string> = {
    QUICK_SPONSOR_AD: 'Spot Pi Ads completato',
    BANNER_CLICK: 'Interazione banner 1+1',
    COMMUNITY_SHARING: 'Condivisione locale',
    REAL_LISTING_BASIC: 'Pubblicazione annuncio P2P',
    REAL_LISTING_VERIFIED: 'Pubblicazione annuncio verificato',
    REAL_EXCHANGE_CONCLUDED: 'Accordo concluso',
  };

  const secureIdSuffix = (len = 8): string => {
    const c = globalThis.crypto;
    if (c && typeof c.randomUUID === 'function') {
      return c.randomUUID().replace(/-/g, '').slice(0, len);
    }
    const buf = new Uint8Array(Math.ceil(len / 2));
    c.getRandomValues(buf);
    return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('').slice(0, len);
  };

  const newTx: RewardTransaction = {
    id: `pi_${secureIdSuffix(8)}`,
    type: actionType.startsWith('REAL_LISTING')
      ? 'EARN_REAL_LISTING'
      : actionType === 'QUICK_SPONSOR_AD'
      ? 'EARN_AD_VIEW'
      : 'EARN_COMMUNITY_ENGAGE',
    description: customDescription || descMap[actionType] || 'Accredito Pi Coin',
    piDelta: piAmount,
    timestamp: Date.now(),
    status: 'completed',
  };

  state.history.unshift(newTx);
  savePioneerRewardsState(state, { skipCloudSync: true });
  void syncWalletDeltaToCloud({
    state,
    piDelta: piAmount,
    actionType,
    description: newTx.description,
    txId: newTx.id,
    adCompletedStreakDelta: actionType === 'QUICK_SPONSOR_AD' ? 1 : 0,
  });

  return {
    success: true,
    newBalancePi: state.piBalance,
    piEarned: piAmount,
  };
}

function generateCryptoTxSuffix(len = 8): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') {
    return c.randomUUID().replace(/-/g, '').slice(0, len);
  }
  const buf = new Uint8Array(Math.ceil(len / 2));
  c.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('').slice(0, len);
}

/**
 * Scala un importo in Pi Coin (π) dal wallet interno
 */
export function spendPiBalance(
  amountPi: number,
  description: string
): { success: boolean; newBalancePi: number; piSpent: number } {
  const safeCost = roundPi(amountPi);
  if (!safeCost || safeCost <= 0) {
    return { success: false, newBalancePi: getPioneerRewardsState().piBalance, piSpent: 0 };
  }
  const state = getPioneerRewardsState();
  if (state.piBalance < safeCost) {
    return { success: false, newBalancePi: state.piBalance, piSpent: 0 };
  }
  state.piBalance = roundPi(state.piBalance - safeCost);
  const tx: RewardTransaction = {
    id: `tx_spend_pi_${Date.now()}_${generateCryptoTxSuffix(6)}`,
    type: 'SPEND_PI',
    description,
    piDelta: -safeCost,
    timestamp: Date.now(),
    status: 'completed',
  };
  state.history.unshift(tx);
  savePioneerRewardsState(state, { skipCloudSync: true });
  void syncWalletDeltaToCloud({
    state,
    piDelta: -safeCost,
    actionType: 'SPEND_PI_FEATURE',
    description,
    txId: tx.id,
  });
  return { success: true, newBalancePi: state.piBalance, piSpent: safeCost };
}

/**
 * Aggiorna la preferenza di stream Pi Ads
 */
export function setAdStreamEnabledPreference(enabled: boolean): PioneerRewardsState {
  const state = getPioneerRewardsState();
  state.adStreamEnabled = Boolean(enabled);
  savePioneerRewardsState(state);
  return getPioneerRewardsState();
}

/**
 * Ricarica o scala il saldo Pi Esercente in modo sincrono e persistente
 */
export function addMerchantPiCredit(amount: number, piPaymentId?: string): number {
  if (!Number.isFinite(amount) || amount <= 0) {
    return getPioneerRewardsState().merchantPiBalance;
  }
  const state = getPioneerRewardsState();
  state.merchantPiBalance = roundPi(state.merchantPiBalance + amount);
  savePioneerRewardsState(state, { skipCloudSync: true });
  void syncWalletDeltaToCloud({
    state,
    piDelta: 0,
    merchantPiDelta: amount,
    actionType: 'MERCHANT_REWARD_DEPOSIT',
    description: `Ricarica saldo vetrina (+${amount} π)`,
    txId: `tx_merch_in_${Date.now()}_${generateCryptoTxSuffix(6)}`,
    piPaymentId,
  });
  return state.merchantPiBalance;
}

export function spendMerchantPiBalance(
  costPi: number,
  description = 'Abbonamento vetrina commerciante'
): { success: boolean; newMerchantBalance: number } {
  const state = getPioneerRewardsState();
  if (!Number.isFinite(costPi) || costPi <= 0 || state.merchantPiBalance < costPi) {
    return { success: false, newMerchantBalance: state.merchantPiBalance };
  }
  state.merchantPiBalance = roundPi(state.merchantPiBalance - costPi);
  const merchTx: RewardTransaction = {
    id: `tx_merch_${Date.now()}_${generateCryptoTxSuffix(6)}`,
    type: 'WITHDRAW_PI',
    description: `${description} (-${costPi} π)`,
    piDelta: -costPi,
    timestamp: Date.now(),
    status: 'completed',
  };
  state.history.unshift(merchTx);
  savePioneerRewardsState(state, { skipCloudSync: true });
  void syncWalletDeltaToCloud({
    state,
    piDelta: 0,
    merchantPiDelta: -costPi,
    actionType: 'MERCHANT_PI_ADJUST',
    description: merchTx.description,
    txId: merchTx.id,
  });
  return { success: true, newMerchantBalance: state.merchantPiBalance };
}

/**
 * Calcola i dettagli del prelievo in Pi Coin (π) rispettando la soglia minima di 0.50 π e la fee di 0.01 π
 */
export function calculateWithdrawalBreakdown(requestedPi: number) {
  const minPi = REWARDS_CONFIG.MIN_WITHDRAWAL_PI;
  const feePi = REWARDS_CONFIG.BLOCKCHAIN_TRANSACTION_FEE_PI;

  const isValidAmount = requestedPi >= minPi;
  const netReceivedPi = isValidAmount ? Number((requestedPi - feePi).toFixed(4)) : 0;

  return {
    requestedPi,
    feePi,
    netReceivedPi,
    minPi,
    isValidAmount,
  };
}

/**
 * Esegue la richiesta di prelievo verso il Pi Wallet non-custodial tramite backend (/api/pi/withdraw)
 */
export async function executePiWithdrawal(
  requestedPi: number,
  walletAddress: string,
  pioneerUsername?: string,
  uid?: string
): Promise<{
  success: boolean;
  netPiSent?: number;
  feeDeducted?: number;
  txHash?: string;
  mode?: string;
  newPiBalance?: number;
  error?: string;
}> {
  const breakdown = calculateWithdrawalBreakdown(requestedPi);

  if (!breakdown.isValidAmount) {
    return {
      success: false,
      error: `La soglia minima di prelievo è di ${REWARDS_CONFIG.MIN_WITHDRAWAL_PI} π.`,
    };
  }

  const state = getPioneerRewardsState();
  if (state.piBalance < requestedPi) {
    return {
      success: false,
      error: `Saldo Pi insufficiente. Hai ${state.piBalance} π, richiesti ${requestedPi} π.`,
    };
  }

  if (!walletAddress || walletAddress.trim().length < 6) {
    return {
      success: false,
      error: 'Inserisci un indirizzo Pi Wallet o Username Pioneer valido.',
    };
  }

  if (typeof fetch !== 'function') {
    throw new Error('Conferma di rete mancante: fetch non disponibile per autorizzare il prelievo Pi.');
  }

  let txHash = '';
  let mode = '';
  let netPiSent = breakdown.netReceivedPi;
  let feeDeducted = breakdown.feePi;

  const accessToken = getCurrentPiAccessToken();
  const idempotencyKey = `wth_${state.walletId}_${Date.now()}_${generateCryptoTxSuffix(6)}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Idempotency-Key': idempotencyKey,
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  const response = await fetch(buildApiUrl('/api/pi/withdraw'), {
    method: 'POST',
    headers,
    body: JSON.stringify({
      requestedPi,
      walletAddress: walletAddress.trim(),
      pioneerUsername: pioneerUsername || state.pioneerUsername,
      uid,
      idempotencyKey,
    }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.success === false) {
    return {
      success: false,
      error: payload?.error || `Errore server prelievo Pi (HTTP ${response.status})`,
    };
  }
  if (!payload?.txHash || typeof payload.txHash !== 'string') {
    throw new Error('Conferma di rete mancante: txHash non restituito dal server Pi.');
  }
  txHash = payload.txHash;
  mode = payload.mode || 'live_pi_api';
  netPiSent = typeof payload.netPiSent === 'number' ? payload.netPiSent : netPiSent;
  feeDeducted = typeof payload.feeDeducted === 'number' ? payload.feeDeducted : feeDeducted;

  state.piBalance = roundPi(Math.max(0, state.piBalance - requestedPi));
  if (pioneerUsername) state.pioneerUsername = pioneerUsername;
  state.pioneerWalletAddress = walletAddress;

  const withdrawTx: RewardTransaction = {
    id: `wth_${generateCryptoTxSuffix(8)}`,
    type: 'WITHDRAW_PI',
    description: `Prelievo su Pi Wallet (${walletAddress.substring(0, 10)}...)`,
    piDelta: -requestedPi,
    timestamp: Date.now(),
    txHash,
    status: 'completed',
  };

  state.history.unshift(withdrawTx);
  savePioneerRewardsState(state, { skipCloudSync: true });

  return {
    success: true,
    netPiSent,
    feeDeducted,
    txHash,
    mode,
    newPiBalance: state.piBalance,
  };
}
