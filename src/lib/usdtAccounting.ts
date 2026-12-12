// ============================================================================
// HAVE2WANT PLUS - PI COIN ACCOUNTING FOR EXTERNAL MARKETPLACE
// Tracciamento ordini e commissioni partner esclusivamente in Pi Coin (π)
// ============================================================================

export type CommissionStatus = "pending" | "confirmed" | "paid" | "cancelled";

export interface ExternalCommission {
  id: string;
  productId: string;
  productTitle: string;
  partnerName: string; // es. "eBay", "AliExpress"
  partnerTrackingId: string;
  commissionRate: number; // percentuale (es. 0.03 = 3%)
  saleAmountPi: number;
  commissionAmountPi: number;
  status: CommissionStatus;
  buyerUsername?: string;
  createdAt: string;
  confirmedAt?: string;
  paidAt?: string;
  payoutWalletAddress?: string;
  transactionHash?: string;
}

export interface PiAccountingState {
  totalSalesPi: number;
  totalCommissionPi: number;
  pendingCommissionPi: number;
  confirmedCommissionPi: number;
  paidCommissionPi: number;
  commissions: ExternalCommission[];
  payoutWalletAddress: string;
}

const STORAGE_KEY = "have2want_pi_accounting_v1";

export function getUsdtAccountingState(): PiAccountingState {
  if (typeof localStorage === "undefined") {
    return initPiAccountingState();
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return initPiAccountingState();
    }
    return { ...initPiAccountingState(), ...JSON.parse(raw) };
  } catch {
    return initPiAccountingState();
  }
}

function initPiAccountingState(): PiAccountingState {
  return {
    totalSalesPi: 0,
    totalCommissionPi: 0,
    pendingCommissionPi: 0,
    confirmedCommissionPi: 0,
    paidCommissionPi: 0,
    commissions: [],
    payoutWalletAddress: "",
  };
}

export function saveUsdtAccountingState(state: PiAccountingState): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

export function registerExternalCommission(
  productId: string,
  productTitle: string,
  partnerName: string,
  partnerTrackingId: string,
  commissionRate: number,
  saleAmountPi: number,
  buyerUsername?: string
): ExternalCommission {
  const state = getUsdtAccountingState();
  const safeSalePi = Number.isFinite(saleAmountPi) ? Math.max(0, saleAmountPi) : 0;
  const commissionAmountPi = Number((safeSalePi * commissionRate).toFixed(4));

  const commission: ExternalCommission = {
    id: `comm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    productId,
    productTitle,
    partnerName,
    partnerTrackingId,
    commissionRate,
    saleAmountPi: safeSalePi,
    commissionAmountPi,
    status: "pending",
    buyerUsername,
    createdAt: new Date().toISOString(),
  };

  state.commissions.unshift(commission);
  state.totalSalesPi = Number((state.totalSalesPi + safeSalePi).toFixed(2));
  state.totalCommissionPi = Number((state.totalCommissionPi + commissionAmountPi).toFixed(4));
  state.pendingCommissionPi = Number((state.pendingCommissionPi + commissionAmountPi).toFixed(4));

  saveUsdtAccountingState(state);
  return commission;
}

export function confirmCommission(commissionId: string): ExternalCommission | null {
  const state = getUsdtAccountingState();
  const commission = state.commissions.find((c) => c.id === commissionId);
  if (!commission || commission.status !== "pending") return null;

  commission.status = "confirmed";
  commission.confirmedAt = new Date().toISOString();
  state.pendingCommissionPi = Number(Math.max(0, state.pendingCommissionPi - commission.commissionAmountPi).toFixed(4));
  state.confirmedCommissionPi = Number((state.confirmedCommissionPi + commission.commissionAmountPi).toFixed(4));

  saveUsdtAccountingState(state);
  return commission;
}

export function payCommission(
  commissionId: string,
  payoutWalletAddress: string,
  transactionHash: string
): ExternalCommission | null {
  const state = getUsdtAccountingState();
  const commission = state.commissions.find((c) => c.id === commissionId);
  if (!commission || commission.status !== "confirmed") return null;

  commission.status = "paid";
  commission.paidAt = new Date().toISOString();
  commission.payoutWalletAddress = payoutWalletAddress;
  commission.transactionHash = transactionHash;
  state.paidCommissionPi = Number((state.paidCommissionPi + commission.commissionAmountPi).toFixed(4));
  state.payoutWalletAddress = payoutWalletAddress;

  saveUsdtAccountingState(state);
  return commission;
}

export function setPayoutWallet(address: string): PiAccountingState {
  const state = getUsdtAccountingState();
  state.payoutWalletAddress = address;
  saveUsdtAccountingState(state);
  return state;
}

export async function convertCommissionToPi(amountPi: number): Promise<number> {
  return Number.isFinite(amountPi) ? Number(amountPi.toFixed(4)) : 0;
}