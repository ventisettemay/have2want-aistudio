import React, { useEffect, useState, useCallback } from 'react';
import { Sparkles, X, Zap } from 'lucide-react';
import { creditPiReward, REWARDS_CONFIG } from '@/lib/communityRewardsService';
import { toast } from 'sonner';

export interface AdPairSlot {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  rewardPi: number;
}

const DEFAULT_AD_PAIR: [AdPairSlot, AdPairSlot] = [
  {
    id: 'ad_slot_primary',
    badge: '1 · SPOT LOCALE',
    title: 'Vetrina Territoriale Pi Coin (π)',
    subtitle: 'Scopri negozi locali e offerte Km 0 in π',
    rewardPi: REWARDS_CONFIG.PI_REWARDS.BANNER_CLICK,
  },
  {
    id: 'ad_slot_bonus',
    badge: '+1 · BONUS PARTNER',
    title: 'Promo Raddoppia Visibilità 1+1',
    subtitle: 'Attiva campagne commerciante con sconto 50% in π',
    rewardPi: REWARDS_CONFIG.PI_REWARDS.BANNER_CLICK,
  },
];

export function useCommandAdPair(disappearAfterMs = 12000) {
  const [visible, setVisible] = useState(true);
  const [pair] = useState<[AdPairSlot, AdPairSlot]>(DEFAULT_AD_PAIR);

  const dismissCommandAdPair = useCallback(() => {
    setVisible(false);
  }, []);

  const triggerCommandAdPair = useCallback(() => {
    setVisible(true);
  }, []);

  useEffect(() => {
    if (!visible || disappearAfterMs <= 0) return;
    const timer = setTimeout(() => {
      setVisible(false);
    }, disappearAfterMs);
    return () => clearTimeout(timer);
  }, [visible, disappearAfterMs]);

  return {
    visible,
    activePair: pair,
    triggerCommandAdPair,
    dismissCommandAdPair,
  };
}

interface DisappearingAdBannerProps {
  disappearAfterMs?: number;
  onOpenRewardsHub?: () => void;
  className?: string;
  placement?: string;
}

export const DisappearingAdBanner: React.FC<DisappearingAdBannerProps> = ({
  disappearAfterMs = 14000,
  onOpenRewardsHub,
  className = '',
}) => {
  const { visible, activePair, dismissCommandAdPair } = useCommandAdPair(disappearAfterMs);
  const [claimedIds, setClaimedIds] = useState<Record<string, boolean>>({});

  if (!visible) return null;

  const handleSlotClick = (slot: AdPairSlot) => {
    if (!claimedIds[slot.id]) {
      const res = creditPiReward('BANNER_CLICK', `${slot.badge}: ${slot.title}`);
      setClaimedIds((prev) => ({ ...prev, [slot.id]: true }));
      if (res.success) {
        toast.success(`+${res.piEarned.toFixed(3)} π accreditati sul Wallet Pi`);
      }
    }
    if (onOpenRewardsHub) {
      onOpenRewardsHub();
    }
  };

  return (
    <div
      className={`w-full rounded-2xl bg-zinc-950/90 p-2.5 sm:p-3 border-0 shadow-lg ${className}`}
      data-testid="disappearing-ad-banner-1plus1"
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-1.5 text-[10px] font-mono font-black uppercase tracking-wider text-[#00ff66]">
          <Zap className="w-3.5 h-3.5" />
          <span>Banner a Scomparsa · Schema 1+1</span>
        </div>
        <button
          type="button"
          onClick={dismissCommandAdPair}
          className="p-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white transition-colors cursor-pointer border-0"
          aria-label="Chiudi banner 1+1"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {activePair.map((slot, idx) => {
          const isClaimed = Boolean(claimedIds[slot.id]);
          return (
            <button
              key={slot.id}
              type="button"
              onClick={() => handleSlotClick(slot)}
              className={`text-left p-2.5 rounded-xl border-0 transition-all cursor-pointer flex items-center justify-between gap-2 ${
                idx === 0
                  ? 'bg-emerald-950/50 hover:bg-emerald-950/75'
                  : 'bg-amber-950/40 hover:bg-amber-950/65'
              }`}
            >
              <div className="min-w-0">
                <span
                  className={`text-[9px] font-mono font-black uppercase block ${
                    idx === 0 ? 'text-[#00ff66]' : 'text-amber-300'
                  }`}
                >
                  {slot.badge}
                </span>
                <div className="text-xs font-black text-white truncate">{slot.title}</div>
                <div className="text-[11px] text-zinc-400 truncate">{slot.subtitle}</div>
              </div>
              <span
                className={`px-2 py-1 rounded-lg text-[10px] font-black shrink-0 flex items-center gap-1 ${
                  isClaimed
                    ? 'bg-zinc-800 text-zinc-300'
                    : idx === 0
                      ? 'bg-[#00ff66] text-black'
                      : 'bg-amber-400 text-black'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                <span>{isClaimed ? 'Attivo' : `+${slot.rewardPi} π`}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default DisappearingAdBanner;
