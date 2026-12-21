/**
 * communityRewardsService.ts
 * Modello v2.0 Zero-Wallet & Pi-Only:
 * - Nessun wallet interno utente custodito dalla piattaforma (piBalance = 0, merchantPiBalance = 0)
 * - Nessun accredito monetario per visione spot o azioni (tutti i valori REWARDS_CONFIG = 0)
 * - Nessun prelievo A2U gestito da saldo interno
 * - Pagamenti commerciali e vetrina avvengono esclusivamente via Pi Network SDK verso il wallet della piattaforma
 */

import {
  loadWalletFromCloud,
  normalizeWalletId,
  saveWalletToCloud,
  subscribeToWalletCloud,
} from './firestoreService';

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
  return {
    walletId: normalizeWalletId(raw.walletId || base.walletId),
    piBalance: 0,
    totalPiEarned: 0,
    pioneerUsername: raw.pioneerUsername || base.pioneerUsername,
    pioneerWalletAddress: raw.pioneerWalletAddress || '',
    merchantPiBalance: 0,
    adStreamEnabled: typeof raw.adStreamEnabled === 'boolean' ? raw.adStreamEnabled : true,
    adCompletedStreak: typeof raw.adCompletedStreak === 'number' ? raw.adCompletedStreak : 0,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
    history: Array.isArray(raw.history) ? raw.history : [],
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
      piBalance: 0,
      totalPiEarned: 0,
      merchantPiBalance: 0,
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
    console.warn('Errore lettura stato v2 Pi:', err);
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
      console.error('Errore salvataggio stato v2 Pi:', err);
    }
  }

  notifyListeners(normalized);

  if (!options.skipCloudSync) {
    scheduleCloudSync(normalized);
  }
}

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

export function creditPiReward(
  _actionType: keyof typeof REWARDS_CONFIG.PI_REWARDS,
  _customDescription?: string
): { success: boolean; newBalancePi: number; piEarned: number } {
  return { success: false, newBalancePi: 0, piEarned: 0 };
}

export function spendPiBalance(
  _amountPi: number,
  _description: string
): { success: boolean; newBalancePi: number; piSpent: number } {
  return { success: false, newBalancePi: 0, piSpent: 0 };
}

export function setAdStreamEnabledPreference(enabled: boolean): PioneerRewardsState {
  const state = getPioneerRewardsState();
  state.adStreamEnabled = Boolean(enabled);
  savePioneerRewardsState(state);
  return getPioneerRewardsState();
}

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
