import React from 'react';
import { Megaphone, PlayCircle, Sparkles } from 'lucide-react';
import { creditPiReward, REWARDS_CONFIG } from '@/lib/communityRewardsService';
import { toast } from 'sonner';

interface TerritorialAdBannerProps {
  onOpenRewardsHub?: () => void;
  variant?: 'feed_inline' | 'top_strip' | 'compact';
}

export const TerritorialAdBanner: React.FC<TerritorialAdBannerProps> = ({
  onOpenRewardsHub,
  variant = 'feed_inline',
}) => {
  const handleClaimBannerReward = (e: React.MouseEvent) => {
    e.stopPropagation();
    const result = creditPiReward('BANNER_CLICK');
    if (result.success) {
      toast.success('🎁 Pi Coin accreditati!', {
        description: `+${result.piEarned.toFixed(3)} π aggiunti al tuo Wallet Pi.`,
      });
    }
  };

  if (variant === 'top_strip') {
    return (
      <div className="w-full bg-zinc-950/80 border-0 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
        <div className="flex items-center gap-2 min-w-0">
          <span className="px-1.5 py-0.5 bg-amber-500/15 text-amber-300 font-mono text-[9px] font-bold uppercase shrink-0">
            Sponsor 1+1
          </span>
          <span className="text-[11px] break-words">
            Promo territoriali in <strong>π</strong> (soglia prelievo 0.50 π).
          </span>
        </div>
        <button
          onClick={onOpenRewardsHub}
          className="px-2.5 py-1 bg-transparent hover:bg-amber-400/15 border-0 text-amber-300 font-bold text-[10px] shrink-0 cursor-pointer transition-all flex items-center gap-1"
        >
          <span>Wallet Pi</span>
          <Sparkles className="w-3 h-3 text-amber-400" />
        </button>
      </div>
    );
  }

  return (
    <div className="p-3.5 bg-zinc-900/60 border-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 my-2">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-9 h-9 bg-amber-500/15 border-0 flex items-center justify-center shrink-0">
          <Megaphone className="w-4 h-4 text-amber-400" />
        </div>
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-black text-white">Spazio Sponsor Territoriale</span>
            <span className="px-2 py-0.5 bg-amber-500/15 text-amber-300 font-mono text-[10px] font-black uppercase">
              0.50 π min · Fee -0.01 π
            </span>
          </div>
          <p className="text-xs text-zinc-300 break-words">
            Promozioni locali con pagamento diretto in Pi Coin (π).
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 flex-wrap">
        <button
          onClick={handleClaimBannerReward}
          className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 border-0 text-zinc-200 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5"
          title="Sostieni lo spazio sponsor"
        >
          <PlayCircle className="w-3.5 h-3.5 text-amber-400" />
          <span>+{REWARDS_CONFIG.PI_REWARDS.BANNER_CLICK} π</span>
        </button>

        <button
          onClick={onOpenRewardsHub}
          className="px-3.5 py-1.5 bg-amber-400 hover:bg-amber-300 border-0 text-zinc-950 font-black text-xs transition-all cursor-pointer flex items-center gap-1.5"
        >
          <span>Preleva π</span>
        </button>
      </div>
    </div>
  );
};
