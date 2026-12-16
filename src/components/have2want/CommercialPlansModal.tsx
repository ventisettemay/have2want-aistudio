import React, { useEffect, useState } from 'react';
import {
  X,
  CheckCircle2,
  Crown,
  ShieldCheck,
  AlertTriangle,
  RefreshCw,
  Receipt,
  Coins,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  COMMERCIAL_PLANS_CATALOG,
  CommercialPlanTier,
  PaidCommercialPlanTier,
  PlanPurchaseRecord,
  UserEntitlementState,
  canPurchasePlan,
  getPendingPlanPayment,
  getStoredUserEntitlement,
  listPlanPurchases,
  mergeCloudEntitlement,
  purchaseCommercialPlan,
  recoverPendingCommercialPlanPurchase,
} from '@/lib/commercialPlansService';
import { checkIsPiBrowser } from '@/lib/piSdkService';
import {
  subscribeToPlanPurchases,
  subscribeToUserEntitlement,
} from '@/lib/firestoreService';

interface CommercialPlansModalProps {
  isOpen: boolean;
  onClose: () => void;
  userUid?: string;
  username?: string;
  onEntitlementChanged?: (next: UserEntitlementState) => void;
}

export default function CommercialPlansModal({
  isOpen,
  onClose,
  userUid = 'guest',
  username = 'pioneer_me',
  onEntitlementChanged,
}: CommercialPlansModalProps) {
  const [entitlement, setEntitlement] = useState<UserEntitlementState>(() =>
    getStoredUserEntitlement(userUid, username)
  );
  const [purchases, setPurchases] = useState<PlanPurchaseRecord[]>(() =>
    listPlanPurchases()
  );
  const [pendingPayment, setPendingPayment] = useState(() => getPendingPlanPayment());
  const [busyPlan, setBusyPlan] = useState<PaidCommercialPlanTier | 'RECOVER' | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);

  const isPiBrowser = checkIsPiBrowser();

  useEffect(() => {
    if (!isOpen) return;
    setEntitlement(getStoredUserEntitlement(userUid, username));
    setPurchases(listPlanPurchases());
    setPendingPayment(getPendingPlanPayment());
    setLastError(null);

    const u1 = subscribeToUserEntitlement((cloud) => {
      const merged = mergeCloudEntitlement(cloud);
      if (merged) {
        setEntitlement(merged);
        if (onEntitlementChanged) onEntitlementChanged(merged);
      }
    });
    const u2 = subscribeToPlanPurchases((rows) => {
      if (rows.length > 0) {
        setPurchases((prev) => {
          const map = new Map<string, PlanPurchaseRecord>();
          prev.forEach((p) => map.set(p.id, p));
          rows.forEach((r) => {
            if (r?.id) map.set(String(r.id), r as PlanPurchaseRecord);
          });
          return Array.from(map.values());
        });
      }
    });

    return () => {
      u1();
      u2();
    };
  }, [isOpen, userUid, username, onEntitlementChanged]);

  if (!isOpen) return null;

  const handlePurchase = async (planId: PaidCommercialPlanTier) => {
    setLastError(null);
    setBusyPlan(planId);
    try {
      const res = await purchaseCommercialPlan({
        planId,
        userUid,
        username,
      });
      setPendingPayment(getPendingPlanPayment());
      if (!res.ok || !res.entitlement) {
        setLastError(res.error || 'Acquisto non completato.');
        toast.error(res.error || 'Acquisto non completato.');
        return;
      }
      setEntitlement(res.entitlement);
      setPurchases(listPlanPurchases());
      if (onEntitlementChanged) onEntitlementChanged(res.entitlement);
      toast.success(`${COMMERCIAL_PLANS_CATALOG[planId].name} attivato!`);
    } finally {
      setBusyPlan(null);
    }
  };

  const handleRecoverPending = async () => {
    setLastError(null);
    setBusyPlan('RECOVER');
    try {
      const res = await recoverPendingCommercialPlanPurchase({ userUid, username });
      setPendingPayment(getPendingPlanPayment());
      if (!res.recovered || !res.entitlement) {
        setLastError(res.error || 'Recupero non riuscito.');
        toast.error(res.error || 'Recupero non riuscito.');
        return;
      }
      setEntitlement(res.entitlement);
      setPurchases(listPlanPurchases());
      if (onEntitlementChanged) onEntitlementChanged(res.entitlement);
      toast.success(`Transazione recuperata e piano ${res.entitlement.activePlan} attivato!`);
    } finally {
      setBusyPlan(null);
    }
  };

  const plans = [
    COMMERCIAL_PLANS_CATALOG.BASE,
    COMMERCIAL_PLANS_CATALOG.VIP,
    COMMERCIAL_PLANS_CATALOG.PREMIUM,
  ];

  const tierLabel = (tier: CommercialPlanTier) => {
    if (tier === 'FREE') return 'Nessun piano commerciale attivo';
    return `${tier} attivo (${COMMERCIAL_PLANS_CATALOG[tier].pricePi} π una tantum)`;
  };

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md">
      <div className="w-full max-w-4xl max-h-[92vh] bg-zinc-950 border border-zinc-800 rounded-3xl shadow-2xl flex flex-col text-white overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Crown className="w-5 h-5 text-amber-400" />
            <div>
              <h3 className="text-sm sm:text-base font-black text-white">
                Piani Commerciali HAVE2WANT (Una Tantum in Pi)
              </h3>
              <p className="text-[11px] text-zinc-400">
                Stato attuale: <strong className="text-[#00ff66]">{tierLabel(entitlement.activePlan)}</strong> · Zero influenze su classifiche o giudizi
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {!isPiBrowser && (
            <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-500/40 text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <strong>Ambiente Web Preview rilevato:</strong> gli acquisti reali dei piani (5 π / 25 π / 50 π) richiedono Pi Browser nativo e <code className="font-mono">PI_API_KEY</code> configurata lato server. La piattaforma non simula alcun pagamento o sblocco fittizio.
              </div>
            </div>
          )}

          {pendingPayment && (
            <div className="p-3 rounded-xl bg-sky-950/40 border border-sky-500/40 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-sky-300">
                  Transazione interrotta rilevata: {pendingPayment.planId} ({pendingPayment.amountPi} π)
                </div>
                <div className="text-[11px] text-zinc-300 font-mono">
                  PaymentID: {pendingPayment.paymentId || 'in attesa conferma'}
                </div>
              </div>
              <button
                type="button"
                onClick={handleRecoverPending}
                disabled={busyPlan === 'RECOVER'}
                className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-black font-black flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busyPlan === 'RECOVER' ? 'animate-spin' : ''}`} />
                <span>Recupera Transazione</span>
              </button>
            </div>
          )}

          {lastError && (
            <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-200">
              {lastError}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {plans.map((plan) => {
              const guard = canPurchasePlan(entitlement.activePlan, plan.id);
              const isActive = entitlement.activePlan === plan.id;
              const isIncluded =
                !isActive && !guard.allowed && entitlement.activePlan !== 'FREE';

              return (
                <div
                  key={plan.id}
                  className={`rounded-2xl p-4 border flex flex-col justify-between space-y-4 ${
                    isActive
                      ? 'bg-emerald-950/30 border-[#00ff66]'
                      : plan.id === 'PREMIUM'
                      ? 'bg-amber-950/20 border-amber-500/40'
                      : 'bg-zinc-900/70 border-zinc-800'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-mono uppercase text-zinc-400">
                          {plan.id}
                        </span>
                        <h4 className="text-base font-black text-white">{plan.name}</h4>
                      </div>
                      <div className="text-right">
                        <div className="text-xl font-black font-mono text-[#00ff66]">
                          {plan.pricePi} π
                        </div>
                        <div className="text-[10px] text-zinc-400">una tantum</div>
                      </div>
                    </div>

                    <p className="text-[11px] text-zinc-300 leading-relaxed">{plan.tagline}</p>

                    <ul className="space-y-1.5 text-[11px] text-zinc-200">
                      {plan.features.map((feat, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#00ff66] shrink-0 mt-0.5" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    disabled={!guard.allowed || busyPlan !== null}
                    onClick={() => handlePurchase(plan.id)}
                    className={`w-full py-2.5 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                      isActive
                        ? 'bg-[#00ff66]/20 text-[#00ff66] border border-[#00ff66]/50 cursor-default'
                        : isIncluded
                        ? 'bg-zinc-800 text-zinc-400 cursor-default'
                        : 'bg-[#00ff66] hover:bg-[#00e65c] text-black disabled:opacity-50'
                    }`}
                  >
                    <Coins className="w-3.5 h-3.5" />
                    <span>
                      {isActive
                        ? 'Piano Attivo'
                        : isIncluded
                        ? `Incluso in ${entitlement.activePlan}`
                        : busyPlan === plan.id
                        ? 'Verifica su Pi Network...'
                        : `Attiva ${plan.name} (${plan.pricePi} π)`}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>

          <div className="pt-3 border-t border-zinc-800 space-y-2">
            <div className="font-bold text-zinc-300 flex items-center gap-1.5">
              <Receipt className="w-4 h-4 text-[#00ff66]" />
              <span>Storico Acquisti Piani ({purchases.length})</span>
            </div>
            {purchases.length === 0 ? (
              <p className="text-zinc-500">Nessun acquisto piano registrato.</p>
            ) : (
              <div className="space-y-1.5">
                {purchases.map((p) => (
                  <div
                    key={p.id}
                    className="p-2.5 rounded-xl bg-black border border-zinc-900 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                  >
                    <div>
                      <strong className="text-white">{p.planId}</strong> ·{' '}
                      <span className="font-mono text-[#00ff66]">{p.amountPi} π</span> ·{' '}
                      <span className="text-zinc-400">{p.status}</span>
                    </div>
                    <div className="font-mono text-zinc-500">
                      TX: {p.txid.slice(0, 12)}…
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
