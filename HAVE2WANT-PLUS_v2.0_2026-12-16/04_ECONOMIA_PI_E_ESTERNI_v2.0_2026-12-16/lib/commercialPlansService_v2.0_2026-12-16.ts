import { resolveApiUrl } from './apiConfig';
import {
  checkIsPiBrowser,
  executePiSdkPayment,
  getCurrentPiAccessToken,
} from './piSdkService';
import { auth } from './firebase';
import {
  subscribeToUserEntitlement as subscribeToCloudUserEntitlement,
} from './firestoreService';

export type CommercialPlanTier = 'FREE' | 'BASE' | 'VIP' | 'PREMIUM';
export type PaidCommercialPlanTier = 'BASE' | 'VIP' | 'PREMIUM';

export interface CommercialPlanDefinition {
  id: PaidCommercialPlanTier;
  name: string;
  pricePi: number;
  billingType: 'una_tantum';
  rank: number;
  tagline: string;
  features: string[];
}

export const COMMERCIAL_PLANS_CATALOG: Record<
  PaidCommercialPlanTier,
  CommercialPlanDefinition
> = {
  BASE: {
    id: 'BASE',
    name: 'Piano BASE',
    pricePi: 5,
    billingType: 'una_tantum',
    rank: 1,
    tagline: 'Accesso completo a ricerca e consultazione trasparente delle offerte',
    features: [
      'Ricerca prodotti e servizi multi-canale',
      'Visualizzazione offerte reali e schede venditore',
      'Prezzi dichiarati (inclusi costi spedizione noti)',
      'Marchi e venditori verificabili',
      'Link diretti alle fonti commerciali',
      'Informazioni commerciali disponibili senza manipolazioni',
    ],
  },
  VIP: {
    id: 'VIP',
    name: 'Piano VIP',
    pricePi: 25,
    billingType: 'una_tantum',
    rank: 2,
    tagline: 'Tutto il piano BASE + comparazione tecnica, qualità/prezzo e risparmio',
    features: [
      'Tutte le funzioni del Piano BASE (5 π)',
      'Confronto diretto tra prodotti identici',
      'Confronto tra marche e prodotti senza marchio / generici',
      'Valutazione qualitativa oggettiva',
      'Calcolo automatico del prezzo unitario normalizzato',
      'Indice rapporto qualità/prezzo (Q/P)',
      'Individuazione prodotti equivalenti e alternative differenti',
      'Spiegazione esplicita delle differenze tecniche',
      'Calcolo del risparmio potenziale documentato',
    ],
  },
  PREMIUM: {
    id: 'PREMIUM',
    name: 'Piano PREMIUM',
    pricePi: 50,
    billingType: 'una_tantum',
    rank: 3,
    tagline: 'Tutto il piano VIP + audit completo di qualità, provenienza, garanzie e recensioni verificate',
    features: [
      'Tutte le funzioni dei piani BASE e VIP',
      'Analisi approfondita della qualità costruttiva e dei materiali',
      'Verifica dettagliata delle caratteristiche tecniche (EAN, SKU, Part Number)',
      'Controllo certificazioni disponibili e non dichiarate',
      'Provenienza documentata e verifica filiera',
      'Audit garanzie e assistenza post-vendita',
      'Indice di affidabilità commerciale del venditore',
      'Verifica completa dei costi accessori',
      'Integrazione diretta delle recensioni verificate sugli ordini reali',
      'Report completo strutturato con fonti e motivazioni esportabile',
    ],
  },
};

export interface PlanEntitlementCapabilities {
  activeTier: CommercialPlanTier;
  hasSearchAndView: boolean;
  hasBasicSearchAndSummaries: boolean;
  hasComparisonAndQP: boolean;
  hasDeepPremiumAudit: boolean;
}

export function getPlanLabel(tier: CommercialPlanTier): string {
  if (tier === 'BASE') return 'BASE (5 π)';
  if (tier === 'VIP') return 'VIP (25 π)';
  if (tier === 'PREMIUM') return 'PREMIUM (50 π)';
  return 'Gratuito (Anteprima)';
}

export interface PlanPurchaseRecord {
  id: string;
  userUid: string;
  username: string;
  planId: PaidCommercialPlanTier;
  amountPi: number;
  paymentId: string;
  txid: string;
  status: 'completato' | 'in_sospeso_recupero' | 'errore';
  verificationMode: 'live_pi_api' | 'pending_server_check';
  createdAt: string;
  updatedAt: string;
}

export interface UserEntitlementState {
  userUid: string;
  username: string;
  activePlan: CommercialPlanTier;
  purchasedPlans: PaidCommercialPlanTier[];
  lastPaymentId?: string;
  lastTxId?: string;
  updatedAt: string;
}

const ENTITLEMENT_STORAGE_KEY = 'have2want_user_plan_entitlement_v1';
const PURCHASES_STORAGE_KEY = 'have2want_plan_purchases_v1';
const PENDING_PURCHASE_KEY = 'have2want_pending_plan_purchase_v1';
const entitlementListeners = new Set<(state: UserEntitlementState) => void>();

const PLAN_RANK: Record<CommercialPlanTier, number> = {
  FREE: 0,
  BASE: 1,
  VIP: 2,
  PREMIUM: 3,
};

export function getPlanCapabilities(tier: CommercialPlanTier): PlanEntitlementCapabilities {
  const rank = PLAN_RANK[tier] ?? 0;
  return {
    activeTier: tier,
    hasSearchAndView: rank >= 1,
    hasBasicSearchAndSummaries: rank >= 1,
    hasComparisonAndQP: rank >= 2,
    hasDeepPremiumAudit: rank >= 3,
  };
}

export function canPurchasePlan(
  currentPlan: CommercialPlanTier,
  targetPlan: PaidCommercialPlanTier
): { allowed: boolean; reason?: string } {
  const curRank = PLAN_RANK[currentPlan] ?? 0;
  const tgtRank = PLAN_RANK[targetPlan];
  if (curRank === tgtRank) {
    return {
      allowed: false,
      reason: `Hai già attivo il ${COMMERCIAL_PLANS_CATALOG[targetPlan].name}: acquisto duplicato bloccato.`,
    };
  }
  if (curRank > tgtRank) {
    return {
      allowed: false,
      reason: `Possiedi già un piano superiore (${currentPlan}) che include tutte le funzioni del piano ${targetPlan}.`,
    };
  }
  return { allowed: true };
}

export function getStoredUserEntitlement(userUid = 'guest', username = 'pioneer_me'): UserEntitlementState {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(ENTITLEMENT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.activePlan) {
          return parsed as UserEntitlementState;
        }
      }
    }
  } catch {
    // ignore
  }
  return {
    userUid,
    username,
    activePlan: 'FREE',
    purchasedPlans: [],
    updatedAt: new Date().toISOString(),
  };
}

export function saveStoredUserEntitlement(state: UserEntitlementState): UserEntitlementState {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(ENTITLEMENT_STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // ignore
  }
  entitlementListeners.forEach((cb) => cb(state));
  return state;
}

export function subscribeToUserEntitlement(
  userUid: string | undefined,
  callback: (state: UserEntitlementState) => void
): () => void {
  entitlementListeners.add(callback);
  callback(getStoredUserEntitlement(userUid));
  const unsubCloud = subscribeToCloudUserEntitlement((cloudData) => {
    const merged = mergeCloudEntitlement(cloudData);
    if (merged) callback(merged);
  });
  return () => {
    entitlementListeners.delete(callback);
    unsubCloud();
  };
}

export function listPlanPurchases(): PlanPurchaseRecord[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(PURCHASES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePlanPurchaseLocal(record: PlanPurchaseRecord): PlanPurchaseRecord[] {
  const current = listPlanPurchases().filter(
    (p) => p.id !== record.id && p.paymentId !== record.paymentId
  );
  const next = [record, ...current].slice(0, 100);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PURCHASES_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore
  }
  return next;
}

export interface PendingPlanPayment {
  planId: PaidCommercialPlanTier;
  amountPi: number;
  paymentId?: string;
  txid?: string;
  userUid: string;
  username: string;
  createdAt: string;
}

export function getPendingPlanPayment(): PendingPlanPayment | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(PENDING_PURCHASE_KEY);
    return raw ? (JSON.parse(raw) as PendingPlanPayment) : null;
  } catch {
    return null;
  }
}

export function savePendingPlanPayment(pending: PendingPlanPayment | null): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (!pending) {
      localStorage.removeItem(PENDING_PURCHASE_KEY);
    } else {
      localStorage.setItem(PENDING_PURCHASE_KEY, JSON.stringify(pending));
    }
  } catch {
    // ignore
  }
}

export function mergeCloudEntitlement(cloudData: Record<string, any> | null): UserEntitlementState | null {
  if (!cloudData || !cloudData.activePlan) return null;
  const current = getStoredUserEntitlement(cloudData.userUid, cloudData.username);
  const cloudRank = PLAN_RANK[cloudData.activePlan as CommercialPlanTier] ?? 0;
  const localRank = PLAN_RANK[current.activePlan] ?? 0;
  const highestPlan =
    cloudRank >= localRank
      ? (cloudData.activePlan as CommercialPlanTier)
      : current.activePlan;

  const mergedPlans = Array.from(
    new Set([
      ...(Array.isArray(current.purchasedPlans) ? current.purchasedPlans : []),
      ...(Array.isArray(cloudData.purchasedPlans) ? cloudData.purchasedPlans : []),
    ])
  ) as PaidCommercialPlanTier[];

  const merged: UserEntitlementState = {
    userUid: String(cloudData.userUid || current.userUid),
    username: String(cloudData.username || current.username),
    activePlan: highestPlan,
    purchasedPlans: mergedPlans,
    lastPaymentId: cloudData.lastPaymentId || current.lastPaymentId,
    lastTxId: cloudData.lastTxId || current.lastTxId,
    updatedAt: String(cloudData.updatedAt || new Date().toISOString()),
  };
  return saveStoredUserEntitlement(merged);
}

/**
 * Attiva un piano SOLO dopo verifica del pagamento su /api/pi/plans/verify e persistenza ordine/diritto.
 * Nessun pagamento simulato in ambiente web senza Pi Browser o PI_API_KEY.
 */
export async function purchaseCommercialPlan(params: {
  planId: PaidCommercialPlanTier;
  userUid: string;
  username: string;
}): Promise<{
  ok: boolean;
  entitlement?: UserEntitlementState;
  purchase?: PlanPurchaseRecord;
  pendingRecoverySaved?: boolean;
  error?: string;
}> {
  const plan = COMMERCIAL_PLANS_CATALOG[params.planId];
  if (!plan) {
    return { ok: false, error: 'Piano commerciale non riconosciuto.' };
  }

  const current = getStoredUserEntitlement(params.userUid, params.username);
  const guard = canPurchasePlan(current.activePlan, params.planId);
  if (!guard.allowed) {
    return { ok: false, error: guard.reason };
  }

  if (!checkIsPiBrowser()) {
    return {
      ok: false,
      error:
        'Pagamento Pi non disponibile fuori dal Pi Browser (o PI_API_KEY mancante sul server). Apri HAVE2WANT PLUS in Pi Browser per acquistare i piani BASE, VIP o PREMIUM.',
    };
  }

  savePendingPlanPayment({
    planId: params.planId,
    amountPi: plan.pricePi,
    userUid: params.userUid,
    username: params.username,
    createdAt: new Date().toISOString(),
  });

  const payRes = await executePiSdkPayment({
    amount: plan.pricePi,
    memo: `HAVE2WANT PLUS ${plan.name} (${plan.pricePi} π una tantum)`,
    metadata: {
      kind: 'COMMERCIAL_PLAN',
      planId: plan.id,
      pricePi: plan.pricePi,
      userUid: params.userUid,
    },
    requireLivePiBrowser: true,
  });

  if (!payRes.success || !payRes.paymentId || !payRes.txId) {
    if (payRes.paymentId) {
      savePendingPlanPayment({
        planId: params.planId,
        amountPi: plan.pricePi,
        paymentId: payRes.paymentId,
        txid: payRes.txId,
        userUid: params.userUid,
        username: params.username,
        createdAt: new Date().toISOString(),
      });
      return {
        ok: false,
        pendingRecoverySaved: true,
        error:
          payRes.error ||
          'Transazione interrotta: stato salvato per il recupero automatico.',
      };
    }
    savePendingPlanPayment(null);
    return {
      ok: false,
      error: payRes.error || 'Pagamento Pi annullato o non completato.',
    };
  }

  return finalizeVerifiedPlanPurchase({
    planId: params.planId,
    paymentId: payRes.paymentId,
    txid: payRes.txId,
    userUid: params.userUid,
    username: params.username,
  });
}

export async function recoverPendingCommercialPlanPurchase(params: {
  userUid: string;
  username: string;
}): Promise<{ recovered: boolean; error?: string; entitlement?: UserEntitlementState }> {
  const pending = getPendingPlanPayment();
  if (!pending || !pending.paymentId || !pending.txid) {
    return { recovered: false, error: 'Nessun pagamento in sospeso recuperabile.' };
  }
  const res = await finalizeVerifiedPlanPurchase({
    planId: pending.planId,
    paymentId: pending.paymentId,
    txid: pending.txid,
    userUid: params.userUid,
    username: params.username,
  });
  return {
    recovered: res.ok,
    error: res.error,
    entitlement: res.entitlement,
  };
}

async function finalizeVerifiedPlanPurchase(params: {
  planId: PaidCommercialPlanTier;
  paymentId: string;
  txid: string;
  userUid: string;
  username: string;
}): Promise<{
  ok: boolean;
  entitlement?: UserEntitlementState;
  purchase?: PlanPurchaseRecord;
  error?: string;
}> {
  const plan = COMMERCIAL_PLANS_CATALOG[params.planId];
  const token = getCurrentPiAccessToken();
  const firebaseIdToken = await auth.currentUser?.getIdToken().catch(() => null);
  const authToken = token || firebaseIdToken;

  try {
    const verifyRes = await fetch(resolveApiUrl('/api/pi/plans/verify'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...(firebaseIdToken ? { 'X-Firebase-Token': firebaseIdToken } : {}),
      },
      body: JSON.stringify({
        planId: params.planId,
        expectedAmountPi: plan.pricePi,
        paymentId: params.paymentId,
        txid: params.txid,
        userUid: params.userUid,
      }),
    });

    const payload: any = await verifyRes.json().catch(() => null);
    if (!verifyRes.ok || !payload?.verified) {
      return {
        ok: false,
        error:
          payload?.error ||
          `Verifica server piano non riuscita (HTTP ${verifyRes.status}).`,
      };
    }

    const nowIso = new Date().toISOString();
    const current = getStoredUserEntitlement(params.userUid, params.username);
    const nextPurchased = Array.from(
      new Set([...current.purchasedPlans, params.planId])
    ) as PaidCommercialPlanTier[];
    const nextRank = Math.max(PLAN_RANK[current.activePlan], PLAN_RANK[params.planId]);
    const nextTier =
      (Object.keys(PLAN_RANK).find((k) => PLAN_RANK[k as CommercialPlanTier] === nextRank) as CommercialPlanTier) ||
      params.planId;

    const entitlement: UserEntitlementState = {
      userUid: params.userUid,
      username: params.username,
      activePlan: nextTier,
      purchasedPlans: nextPurchased,
      lastPaymentId: params.paymentId,
      lastTxId: params.txid,
      updatedAt: nowIso,
    };

    const purchase: PlanPurchaseRecord = {
      id: `plan_${params.paymentId.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
      userUid: params.userUid,
      username: params.username,
      planId: params.planId,
      amountPi: plan.pricePi,
      paymentId: params.paymentId,
      txid: params.txid,
      status: 'completato',
      verificationMode: 'live_pi_api',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    saveStoredUserEntitlement(entitlement);
    savePlanPurchaseLocal(purchase);
    savePendingPlanPayment(null);

    return { ok: true, entitlement, purchase };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Errore verifica piano lato server.',
    };
  }
}
