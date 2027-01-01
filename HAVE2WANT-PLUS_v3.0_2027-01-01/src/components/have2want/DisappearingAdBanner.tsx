import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { Sparkles, X, Zap, Video, Play, Pause, Tv } from 'lucide-react';
import { checkIsPiBrowser } from '@/lib/piSdkService';
import { subscribeSyncMessages, publishSyncMessage, resolveCreatorMediaSource } from '@/lib/freeServicesConfig';
import { toast } from 'sonner';

export type AdaptiveAdSizeMode = 'auto' | 'mini' | 'compact' | 'video_tile' | 'card';

export interface AdPairSlot {
  id: string;
  source?: 'H2W_ADS' | 'PI_ADS';
  badge: string;
  title: string;
  subtitle: string;
  rewardPi: number;
  videoUrl?: string;
  posterUrl?: string;
  city?: string;
  countryCode?: string;
}

const DEFAULT_AD_PAIR: [AdPairSlot, AdPairSlot] = [
  {
    id: 'ad_slot_h2w_primary',
    source: 'H2W_ADS',
    badge: 'H2W ADS · SPOT LOCALE',
    title: 'Vetrina Territoriale Pi Coin (π)',
    subtitle: 'Offerte locali, botteghe e Km 0 in π',
    rewardPi: 0,
  },
  {
    id: 'ad_slot_pi_ads',
    source: 'PI_ADS',
    badge: 'PI ADS · NETWORK',
    title: 'Pi Network Ads · Supporto App',
    subtitle: 'Spot Pi Browser per funzioni gratuite',
    rewardPi: 0,
  },
];

function collectDynamicH2wSlots(activeCountryCode?: string): AdPairSlot[] {
  const results: AdPairSlot[] = [];
  const normActive = String(activeCountryCode || '').trim().toUpperCase();
  const isStrictCountry = Boolean(normActive && normActive !== 'GLOBAL' && normActive !== 'ALL' && normActive !== 'GLOBO');

  try {
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem('h2w_commercial_ads_v1');
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) {
        parsed.forEach((item: any, idx: number) => {
          if (item?.title) {
            const itemCountry = String(item.countryCode || item.country_code || '').trim().toUpperCase();
            if (isStrictCountry && itemCountry && itemCountry !== normActive) {
              return;
            }
            results.push({
              id: String(item.id || `h2w_local_${idx}`),
              source: 'H2W_ADS',
              badge: 'H2W ADS · VIDEO/BANNER',
              title: String(item.title),
              subtitle: item.city ? `${item.city} · Campagna H2W` : 'Campagna commerciale H2W',
              rewardPi: 0,
              videoUrl: item.videoUrl || undefined,
              posterUrl: item.mediaUrl || item.flyerUrl || undefined,
              city: item.city || undefined,
              countryCode: itemCountry || undefined,
            });
          }
        });
      }
    }
  } catch {
    // ignore storage errors
  }

  return results;
}

export function useCommandAdPair(disappearAfterMs = 12000, reappearAfterMs = 9000, countryCode?: string) {
  const [visible, setVisible] = useState(true);
  const [isLeaving, setIsLeaving] = useState(false);
  const [manuallyDismissed, setManuallyDismissed] = useState(false);
  const [cycleIndex, setCycleIndex] = useState(0);
  const [liveCreatorSlots, setLiveCreatorSlots] = useState<AdPairSlot[]>([]);

  useEffect(() => {
    const unsub = subscribeSyncMessages<{ id?: string; title?: string; mediaUrl?: string; placement?: string; countryCode?: string }>((msg) => {
      if (msg.type === 'CREATOR_PROMO_PUBLISHED' && msg.payload?.title) {
        const media = msg.payload.mediaUrl || '';
        const resolved = resolveCreatorMediaSource(media);
        const isVideo = resolved?.kind === 'direct_video' || resolved?.kind === 'object_url';
        const msgCountry = String(msg.payload?.countryCode || '').trim().toUpperCase();
        setLiveCreatorSlots((prev) => [
          {
            id: String(msg.payload?.id || `sync_ad_${Date.now()}`),
            source: 'H2W_ADS',
            badge: 'H2W ADS · LIVE',
            title: String(msg.payload?.title || 'Spot Creator H2W'),
            subtitle: 'Nuovo spot pubblicato su HAVE2WANT PLUS',
            rewardPi: 0,
            videoUrl: isVideo ? media : undefined,
            posterUrl: !isVideo && media ? media : undefined,
            countryCode: msgCountry && msgCountry !== 'GLOBAL' ? msgCountry : undefined,
          },
          ...prev.slice(0, 7),
        ]);
      }
    });
    return () => unsub();
  }, []);

  const h2wPool = useMemo(() => {
    const base = collectDynamicH2wSlots(countryCode);
    const normActive = String(countryCode || '').trim().toUpperCase();
    const isStrictCountry = Boolean(normActive && normActive !== 'GLOBAL' && normActive !== 'ALL' && normActive !== 'GLOBO');
    const filteredLive = isStrictCountry
      ? liveCreatorSlots.filter((s) => Boolean(s.countryCode) && s.countryCode === normActive)
      : liveCreatorSlots;
    return [...filteredLive, ...base];
  }, [liveCreatorSlots, countryCode]);

  const hasRealAds = h2wPool.length > 0;

  const activePair = useMemo<[AdPairSlot, AdPairSlot]>(() => {
    const h2wItem = h2wPool[cycleIndex % Math.max(1, h2wPool.length)] || DEFAULT_AD_PAIR[0];
    return [h2wItem, DEFAULT_AD_PAIR[1]];
  }, [h2wPool, cycleIndex]);

  const dismissCommandAdPair = useCallback(() => {
    setIsLeaving(true);
    setManuallyDismissed(true);
    setVisible(false);
  }, []);

  const triggerCommandAdPair = useCallback(() => {
    setManuallyDismissed(false);
    setIsLeaving(false);
    setVisible(true);
  }, []);

  useEffect(() => {
    if (manuallyDismissed || !hasRealAds) return;
    if (visible && disappearAfterMs > 0) {
      const fadeAt = Math.max(0, disappearAfterMs - 450);
      const fadeTimer = setTimeout(() => {
        setIsLeaving(true);
      }, fadeAt);
      const hideTimer = setTimeout(() => {
        setVisible(false);
        setIsLeaving(false);
      }, disappearAfterMs);
      return () => {
        clearTimeout(fadeTimer);
        clearTimeout(hideTimer);
      };
    }
    if (!visible && reappearAfterMs > 0) {
      const timer = setTimeout(() => {
        setCycleIndex((prev) => prev + 1);
        setIsLeaving(false);
        setVisible(true);
      }, reappearAfterMs);
      return () => clearTimeout(timer);
    }
  }, [visible, manuallyDismissed, hasRealAds, disappearAfterMs, reappearAfterMs]);

  return {
    visible,
    isLeaving,
    hasRealAds,
    activePair,
    cycleIndex,
    triggerCommandAdPair,
    dismissCommandAdPair,
  };
}

interface DisappearingAdBannerProps {
  disappearAfterMs?: number;
  reappearAfterMs?: number;
  onOpenRewardsHub?: () => void;
  className?: string;
  placement?: string;
  sizeMode?: AdaptiveAdSizeMode;
  countryCode?: string;
}

export const DisappearingAdBanner: React.FC<DisappearingAdBannerProps> = ({
  disappearAfterMs = 14000,
  reappearAfterMs = 9000,
  onOpenRewardsHub,
  className = '',
  placement = 'general',
  sizeMode = 'auto',
  countryCode,
}) => {
  const { visible, isLeaving, hasRealAds, activePair, cycleIndex, dismissCommandAdPair } = useCommandAdPair(
    disappearAfterMs,
    reappearAfterMs,
    countryCode
  );
  const [claimedIds, setClaimedIds] = useState<Record<string, boolean>>({});
  const [measuredWidth, setMeasuredWidth] = useState<number>(640);
  const [isVideoPreviewPlaying, setIsVideoPreviewPlaying] = useState(true);
  const [isRunningPiAd, setIsRunningPiAd] = useState(false);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const miniVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const node = hostRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const updateWidth = () => {
      const w = node.getBoundingClientRect().width;
      if (w > 0) setMeasuredWidth(w);
    };
    updateWidth();
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          setMeasuredWidth(entry.contentRect.width);
        }
      }
    });
    ro.observe(node);
    return () => ro.disconnect();
  }, [visible]);

  const effectiveSize: Exclude<AdaptiveAdSizeMode, 'auto'> = useMemo(() => {
    if (sizeMode !== 'auto') return sizeMode;
    if (measuredWidth < 340) return 'mini';
    if (measuredWidth < 540) return 'compact';
    return 'card';
  }, [sizeMode, measuredWidth]);

  const primaryH2wSlot = activePair[0];
  const piAdsSlot = activePair[1];
  const activeMiniSlot = cycleIndex % 2 === 0 ? primaryH2wSlot : piAdsSlot;

  const triggerPiAdsFlow = async () => {
    const hasPiAdsSdk =
      typeof window !== 'undefined' &&
      checkIsPiBrowser() &&
      Boolean((window as any).Pi?.Ads?.showAd);

    if (!hasPiAdsSdk) {
      toast.info('Pi Ads attivo dentro Pi Browser', {
        description: 'Spot Pi Network collegato: apri HAVE2WANT PLUS in Pi Browser per la riproduzione live.',
      });
      if (onOpenRewardsHub) onOpenRewardsHub();
      return;
    }

    setIsRunningPiAd(true);
    try {
      const piAds = (window as any).Pi.Ads;
      if (typeof piAds.isAdReady === 'function' && typeof piAds.requestAd === 'function') {
        const readyRes = await piAds.isAdReady('rewarded');
        if (!readyRes?.ready) {
          await piAds.requestAd('rewarded');
        }
      }
      const showRes = await piAds.showAd('rewarded');
      if (showRes?.result === 'AD_REWARDED' || showRes?.result === 'AD_CLOSED') {
        toast.success('Spot Pi Ads completato!', {
          description: 'Supporto gratuito HAVE2WANT PLUS registrato su Pi Network Ads.',
        });
      }
    } catch {
      toast.error('Pi Ads momentaneamente non disponibile.');
    } finally {
      setIsRunningPiAd(false);
    }
  };

  const handleSlotClick = async (slot: AdPairSlot) => {
    if (slot.source === 'PI_ADS') {
      await triggerPiAdsFlow();
      return;
    }

    publishSyncMessage('VIDEO_AD_TRIGGERED', {
      adId: slot.id,
      title: slot.title,
      placement,
    });

    if (!claimedIds[slot.id]) {
      setClaimedIds((prev) => ({ ...prev, [slot.id]: true }));
      toast.info(`Sponsor locale: ${slot.title}`);
    } else if (onOpenRewardsHub) {
      onOpenRewardsHub();
    }
  };

  const toggleMiniVideoPlay = (e: React.MouseEvent) => {
    e.stopPropagation();
    const vid = miniVideoRef.current;
    if (vid) {
      if (vid.paused) {
        vid.play().catch(() => {});
        setIsVideoPreviewPlaying(true);
      } else {
        vid.pause();
        setIsVideoPreviewPlaying(false);
      }
    } else {
      setIsVideoPreviewPlaying((prev) => !prev);
    }
  };

  if (!visible || !hasRealAds) {
    return (
      <div
        ref={hostRef}
        className={`w-full h-0 overflow-hidden ${className}`}
        data-testid="disappearing-ad-banner-1plus1"
        data-ad-empty={!hasRealAds ? 'true' : undefined}
        aria-hidden="true"
      />
    );
  }

  const transitionCls = `transition-all duration-500 ease-out ${
    isLeaving ? 'opacity-0 translate-y-2 scale-[0.98]' : 'opacity-100 translate-y-0 scale-100'
  }`;

  if (effectiveSize === 'mini' || effectiveSize === 'compact' || effectiveSize === 'video_tile') {
    const isVideoAd = Boolean(activeMiniSlot.videoUrl);
    return (
      <div ref={hostRef} className={`w-full ${className}`}>
        <div
          className={`w-full bg-black/80 backdrop-blur-md p-2 border-0 flex items-center justify-between gap-2.5 ${transitionCls}`}
          data-testid="disappearing-ad-banner-1plus1"
          data-ad-size={effectiveSize}
        >
          <button
            type="button"
            onClick={() => void handleSlotClick(activeMiniSlot)}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left bg-transparent border-0 p-0 cursor-pointer"
          >
            {isVideoAd ? (
              <div className="relative w-14 h-10 bg-zinc-900 overflow-hidden shrink-0">
                <video
                  ref={miniVideoRef}
                  src={activeMiniSlot.videoUrl}
                  poster={activeMiniSlot.posterUrl}
                  muted
                  playsInline
                  autoPlay={isVideoPreviewPlaying}
                  loop
                  className="w-full h-full object-cover"
                />
                <span
                  onClick={toggleMiniVideoPlay}
                  className="absolute bottom-0.5 right-0.5 p-0.5 bg-black/75 text-white"
                >
                  {isVideoPreviewPlaying ? <Pause className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}
                </span>
              </div>
            ) : activeMiniSlot.posterUrl ? (
              <img
                src={activeMiniSlot.posterUrl}
                alt={activeMiniSlot.title}
                referrerPolicy="no-referrer"
                className="w-12 h-9 object-cover shrink-0 bg-zinc-900"
              />
            ) : (
              <div className="w-9 h-9 bg-zinc-900 flex items-center justify-center shrink-0 text-[#00ff66]">
                {activeMiniSlot.source === 'PI_ADS' ? <Tv className="w-4 h-4 text-amber-300" /> : <Video className="w-4 h-4" />}
              </div>
            )}

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[9px] font-mono font-black uppercase tracking-wider">
                <span className={activeMiniSlot.source === 'PI_ADS' ? 'text-amber-300' : 'text-[#00ff66]'}>
                  {activeMiniSlot.badge}
                </span>
              </div>
              <div className="text-xs font-black text-white truncate">{activeMiniSlot.title}</div>
              {effectiveSize !== 'mini' && (
                <div className="text-[10px] text-zinc-400 truncate">{activeMiniSlot.subtitle}</div>
              )}
            </div>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={isRunningPiAd}
              onClick={() => void handleSlotClick(activeMiniSlot)}
              className={`px-2 py-1 text-[10px] font-black cursor-pointer border-0 flex items-center gap-1 ${
                activeMiniSlot.source === 'PI_ADS'
                  ? 'bg-amber-400 text-black'
                  : claimedIds[activeMiniSlot.id]
                    ? 'bg-zinc-800 text-zinc-200'
                    : 'bg-[#00ff66] text-black'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              <span>
                {activeMiniSlot.source === 'PI_ADS'
                  ? isRunningPiAd
                    ? '...'
                    : 'Pi Ads'
                  : claimedIds[activeMiniSlot.id]
                    ? 'Visto'
                    : 'Scopri'}
              </span>
            </button>
            <button
              type="button"
              onClick={dismissCommandAdPair}
              className="p-1 bg-transparent hover:bg-zinc-900 text-zinc-400 hover:text-white cursor-pointer border-0"
              aria-label="Chiudi banner 1+1"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={hostRef} className={`w-full ${className}`}>
      <div
        className={`w-full bg-zinc-950/90 p-2.5 sm:p-3 border-0 ${transitionCls}`}
        data-testid="disappearing-ad-banner-1plus1"
        data-ad-size={effectiveSize}
      >
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-1.5 text-[10px] font-mono font-black uppercase tracking-wider text-[#00ff66]">
            <Zap className="w-3.5 h-3.5" />
            <span>Banner a Scomparsa · H2W Ads + Pi Ads (1+1)</span>
          </div>
          <button
            type="button"
            onClick={dismissCommandAdPair}
            className="p-1 bg-transparent hover:bg-zinc-900 text-zinc-400 hover:text-white transition-colors cursor-pointer border-0"
            aria-label="Chiudi banner 1+1"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {activePair.map((slot, idx) => {
            const isClaimed = Boolean(claimedIds[slot.id]);
            const hasVideo = Boolean(slot.videoUrl);
            return (
              <button
                key={slot.id}
                type="button"
                disabled={slot.source === 'PI_ADS' && isRunningPiAd}
                onClick={() => void handleSlotClick(slot)}
                className={`text-left p-2.5 border-0 transition-all cursor-pointer flex items-center justify-between gap-2.5 ${
                  idx === 0
                    ? 'bg-emerald-950/35 hover:bg-emerald-950/55'
                    : 'bg-amber-950/30 hover:bg-amber-950/50'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {hasVideo ? (
                    <div className="w-14 h-10 bg-black overflow-hidden shrink-0">
                      <video
                        src={slot.videoUrl}
                        poster={slot.posterUrl}
                        muted
                        playsInline
                        autoPlay
                        loop
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ) : slot.posterUrl ? (
                    <img
                      src={slot.posterUrl}
                      alt={slot.title}
                      referrerPolicy="no-referrer"
                      className="w-12 h-10 object-cover shrink-0 bg-zinc-900"
                    />
                  ) : null}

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
                </div>

                <span
                  className={`px-2 py-1 text-[10px] font-black shrink-0 flex items-center gap-1 ${
                    slot.source === 'PI_ADS'
                      ? 'bg-amber-400 text-black'
                      : isClaimed
                        ? 'bg-zinc-800 text-zinc-300'
                        : 'bg-[#00ff66] text-black'
                  }`}
                >
                  <Sparkles className="w-3 h-3" />
                  <span>
                    {slot.source === 'PI_ADS'
                      ? isRunningPiAd
                        ? 'Carico...'
                        : 'Pi Ads'
                      : isClaimed
                        ? 'Visto'
                        : 'Scopri'}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default DisappearingAdBanner;
