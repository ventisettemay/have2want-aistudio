import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Sparkles, X } from 'lucide-react';
import {
  DisappearingAdPayload,
  buildRotatingAdPayload,
  triggerNativePiAdIfAvailable,
} from '@/lib/h2wAdSchema';

export interface DisappearingAdBannerProps {
  ad: DisappearingAdPayload | null;
  onDismiss: () => void;
  variant?: 'overlay' | 'inline';
  className?: string;
}

export function DisappearingAdBanner({
  ad,
  onDismiss,
  variant = 'overlay',
  className = '',
}: DisappearingAdBannerProps) {
  useEffect(() => {
    if (!ad) return;
    const ms = Math.max(1500, ad.durationMs || 4000);
    const timer = window.setTimeout(() => {
      onDismiss();
    }, ms);
    return () => window.clearTimeout(timer);
  }, [ad, onDismiss]);

  if (!ad) return null;

  const isPiAd = ad.network === 'PI_ADS';
  const positionClasses =
    variant === 'overlay'
      ? 'absolute inset-x-3 top-3 z-30 shadow-2xl pointer-events-auto'
      : 'relative w-full my-2 shadow-lg';

  return (
    <div
      role="region"
      aria-label={isPiAd ? 'Banner Pi Ads' : 'Banner Spazio H2W'}
      data-ad-network={ad.network}
      data-ad-phase={ad.phase || 'MEDIA'}
      className={`${positionClasses} rounded-2xl border px-3.5 py-2.5 backdrop-blur-md transition-all ${
        isPiAd
          ? 'bg-amber-950/92 border-amber-400/60 text-amber-50'
          : 'bg-zinc-900/94 border-cyan-400/50 text-white'
      } ${className}`}
    >
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          {ad.mediaUrl ? (
            <img
              src={ad.mediaUrl}
              alt=""
              className="w-10 h-10 rounded-xl object-cover border border-white/15 shrink-0"
            />
          ) : (
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                isPiAd
                  ? 'bg-amber-500/20 border-amber-400/40 text-amber-300'
                  : 'bg-cyan-500/20 border-cyan-400/40 text-cyan-300'
              }`}
            >
              <Sparkles className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span
                className={`text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded ${
                  isPiAd ? 'bg-amber-400 text-black' : 'bg-cyan-400 text-black'
                }`}
              >
                {isPiAd ? 'Pi Ads' : 'H2W Spot'}
              </span>
              {ad.phase && (
                <span className="text-[10px] font-bold text-zinc-300">
                  {ad.phase === 'LOAD' ? '1/2 Avvio' : '2/2 Pubblicazione'}
                </span>
              )}
            </div>
            <div className="text-xs font-black text-white truncate mt-0.5">{ad.title}</div>
            <div className="text-[11px] text-zinc-300 truncate">{ad.subtitle}</div>
          </div>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Chiudi banner"
          className="p-1.5 rounded-lg bg-black/40 hover:bg-black/70 text-zinc-300 hover:text-white shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

/**
 * Hook per lo schema pubblicitario 1 + 1 su Comandi e Azioni:
 * 1 banner a scomparsa all'apertura/caricamento + 1 alla pubblicazione/invio.
 */
export function useCommandAdPair(actionName: string) {
  const [activeAd, setActiveAd] = useState<DisappearingAdPayload | null>(null);
  const slotCounterRef = useRef(1);

  const triggerLoadAd = useCallback(() => {
    const slot = slotCounterRef.current++;
    const payload = buildRotatingAdPayload({
      slotIndex: slot,
      phase: 'LOAD',
      actionName,
    });
    setActiveAd(payload);
    void triggerNativePiAdIfAvailable('interstitial');
  }, [actionName]);

  const triggerPublishAd = useCallback(() => {
    const slot = slotCounterRef.current++;
    const payload = buildRotatingAdPayload({
      slotIndex: slot,
      phase: 'PUBLISH',
      actionName,
    });
    setActiveAd(payload);
    void triggerNativePiAdIfAvailable('interstitial');
  }, [actionName]);

  const clearAd = useCallback(() => {
    setActiveAd(null);
  }, []);

  return {
    activeAd,
    triggerLoadAd,
    triggerPublishAd,
    clearAd,
  };
}

export default DisappearingAdBanner;
