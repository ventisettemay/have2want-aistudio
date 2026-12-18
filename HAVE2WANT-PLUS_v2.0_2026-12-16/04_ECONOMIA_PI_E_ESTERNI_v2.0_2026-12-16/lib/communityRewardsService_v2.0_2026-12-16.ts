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
  MIN_WITHDRAWAL_PI: 0,
  BLOCKCHAIN_TRANSACTION_FEE_PI: 0,
  PI_REWARDS: {
    QUICK_SPONSOR_AD: 0,
    BANNER_CLICK: 0,
    COMMUNITY_SHARING: 0,
    REAL_LISTING_BASIC: 0,
    REAL_LISTING_VERIFIED: 0,
    REAL_EXCHANGE_CONCLUDED: 0,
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
    piBalance: 0,
    totalPiEarned: 0,
    pioneerUsername: '@pioniere_001',
    pioneerWalletAddress: '',
    merchantPiBalance: 0,
    adStreamEnabled: true,
    adCompletedStreak: 0,
    updatedAt: Date.now(),
    history: [],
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

export async function syncWalletDeltaToCloud(_params: {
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
  return { synced: false, piBalance: 0, reason: 'disabled_v2_no_user_wallet' };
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
  _actionType: keyof typeof REWARDS_CONFIG.PI_REWARDS,
  _customDescription?: string
): { success: boolean; newBalancePi: number; piEarned: number } {
  return { success: false, newBalancePi: 0, piEarned: 0 };
}

/**
 * Modello v2.0: nessun saldo interno utente da scalare
 */
export function spendPiBalance(
  _amountPi: number,
  _description: string
): { success: boolean; newBalancePi: number; piSpent: number } {
  return { success: false, newBalancePi: 0, piSpent: 0 };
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
 * Modello v2.0: nessun saldo interno esercente in custodia
 */
export function addMerchantPiCredit(_amount: number, _piPaymentId?: string): number {
  return 0;
}

export function spendMerchantPiBalance(
  _costPi: number,
  _description = 'Abbonamento vetrina commerciante'
): { success: boolean; newMerchantBalance: number } {
  return { success: false, newMerchantBalance: 0 };
}

export function calculateWithdrawalBreakdown(requestedPi: number) {
  return {
    requestedPi,
    feePi: 0,
    netReceivedPi: 0,
    minPi: 0,
    isValidAmount: false,
  };
}

/**
 * Modello v2.0: i prelievi A2U e i saldi utente sono disattivati
 */
export async function executePiWithdrawal(
  _requestedPi: number,
  _walletAddress: string,
  _pioneerUsername?: string,
  _uid?: string
): Promise<{
  success: boolean;
  netPiSent?: number;
  feeDeducted?: number;
  txHash?: string;
  mode?: string;
  newPiBalance?: number;
  error?: string;
}> {
  return {
    success: false,
    error: 'Prelievi disattivati nel Modello v2.0: nessun saldo utente custodito dalla piattaforma.',
  };
}
