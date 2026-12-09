// SCHEMA PUBBLICITARIO FISSO H2W — ZERO ADS ESTERNI DI TERZE PARTI
// Utilizza esclusivamente Pi Ads (Pi Browser SDK) e gli spazi pubblicitari interni H2W.
// - Media (Video / Video Musicali / Musica): 1 banner a scomparsa per contenuti brevi, 2 per contenuti lunghi.
// - Comandi e Azioni: Schema 1 + 1 (1 banner a scomparsa al caricamento + 1 alla pubblicazione = 2 totali).

import { checkIsPiBrowser } from './piSdkService';

export type InternalAdNetwork = 'PI_ADS' | 'H2W_INTERNAL';
export type MediaLengthTier = 'SHORT' | 'LONG';
export type CommandAdPhase = 'LOAD' | 'PUBLISH';

export interface DisappearingAdPayload {
  id: string;
  network: InternalAdNetwork;
  phase?: CommandAdPhase;
  actionName?: string;
  title: string;
  subtitle: string;
  ctaLabel?: string;
  mediaUrl?: string;
  durationMs: number;
}

export const MEDIA_SHORT_THRESHOLD_SEC = 90;
export const DEFAULT_OVERLAY_AD_DURATION_MS = 4500;
export const DEFAULT_COMMAND_AD_DURATION_MS = 3500;

export const INTERNAL_H2W_HOUSE_ADS: Array<{
  id: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
}> = [
  {
    id: 'h2w_house_marketplace',
    title: 'Marketplace Interno H2W',
    subtitle: 'Scambi diretti P2P, baratto e servizi in Pi Coin',
    ctaLabel: 'Esplora',
  },
  {
    id: 'h2w_house_pin',
    title: 'Vetrina PIN & Promozione H2W',
    subtitle: 'Attiva la visibilità territoriale della tua attività sui 195 paesi',
    ctaLabel: 'Scopri',
  },
  {
    id: 'h2w_house_pulse',
    title: 'Spazio Creator Defiance Pulse',
    subtitle: 'Pubblica video, video musicali e brani audio direttamente in app',
    ctaLabel: 'Apri',
  },
];

export function isPiAdsAvailableInBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    checkIsPiBrowser() &&
      window.Pi?.Ads &&
      (typeof (window.Pi.Ads as any).showAd === 'function' ||
        typeof window.Pi.Ads.showInterstitial === 'function')
  );
}

/**
 * Restituisce il numero di banner a scomparsa da mostrare durante la riproduzione media:
 * - Contenuto breve (< 90s): 1 banner a scomparsa
 * - Contenuto lungo (>= 90s): 2 banner a scomparsa
 */
export function getMediaOverlayBannerCount(durationSec?: number, explicitTier?: MediaLengthTier): 1 | 2 {
  if (explicitTier === 'LONG') return 2;
  if (explicitTier === 'SHORT') return 1;
  return typeof durationSec === 'number' && durationSec >= MEDIA_SHORT_THRESHOLD_SEC ? 2 : 1;
}

/**
 * Calcola gli istanti (in secondi di riproduzione) in cui mostrare i banner a scomparsa
 * ruotando tra Pi Ads e spazi interni H2W.
 */
export function computeMediaBannerSchedule(
  durationSec = 45,
  explicitTier?: MediaLengthTier
): Array<{ triggerAtSec: number; slotIndex: 1 | 2; network: InternalAdNetwork }> {
  const count = getMediaOverlayBannerCount(durationSec, explicitTier);
  const safeDuration = Math.max(15, durationSec || 45);
  const firstAt = Math.min(4, Math.max(2, Math.floor(safeDuration * 0.12)));

  if (count === 1) {
    return [{ triggerAtSec: firstAt, slotIndex: 1, network: 'PI_ADS' }];
  }

  const secondAt = Math.max(firstAt + 12, Math.floor(safeDuration * 0.55));
  return [
    { triggerAtSec: firstAt, slotIndex: 1, network: 'PI_ADS' },
    { triggerAtSec: secondAt, slotIndex: 2, network: 'H2W_INTERNAL' },
  ];
}

/**
 * Costruisce il banner a scomparsa ruotando esclusivamente tra Pi Ads e spazi interni H2W.
 */
export function buildRotatingAdPayload(options: {
  slotIndex: number;
  phase?: CommandAdPhase;
  actionName?: string;
  commercialAds?: Array<{ id?: string; title?: string; mediaUrl?: string }>;
  durationMs?: number;
}): DisappearingAdPayload {
  const {
    slotIndex,
    phase,
    actionName,
    commercialAds = [],
    durationMs = phase ? DEFAULT_COMMAND_AD_DURATION_MS : DEFAULT_OVERLAY_AD_DURATION_MS,
  } = options;

  const usePiNetworkSlot = slotIndex % 2 === 1;
  const piSdkLive = isPiAdsAvailableInBrowser();
  const internalSpot = commercialAds[slotIndex % Math.max(1, commercialAds.length)];
  const houseSpot = INTERNAL_H2W_HOUSE_ADS[slotIndex % INTERNAL_H2W_HOUSE_ADS.length];

  if (usePiNetworkSlot) {
    return {
      id: `pi_ad_${slotIndex}_${Date.now()}`,
      network: 'PI_ADS',
      phase,
      actionName,
      title: piSdkLive ? 'Pi Network Ads' : 'Spazio Pi Ads',
      subtitle: phase
        ? `${actionName || 'Azione H2W'} · Circuito Pi Network`
        : 'Inserzione ufficiale circuito Pi Network',
      mediaUrl: internalSpot?.mediaUrl,
      durationMs,
    };
  }

  return {
    id: internalSpot?.id || `${houseSpot.id}_${Date.now()}`,
    network: 'H2W_INTERNAL',
    phase,
    actionName,
    title: internalSpot?.title || houseSpot.title,
    subtitle: phase
      ? `${actionName || 'Azione H2W'} · Spazio interno H2W`
      : houseSpot.subtitle,
    ctaLabel: houseSpot.ctaLabel,
    mediaUrl: internalSpot?.mediaUrl,
    durationMs,
  };
}

/**
 * Tenta la visualizzazione nativa non bloccante tramite Pi Ads SDK quando l'app gira in Pi Browser.
 */
export async function triggerNativePiAdIfAvailable(kind: 'interstitial' | 'rewarded' = 'interstitial'): Promise<boolean> {
  if (!isPiAdsAvailableInBrowser() || typeof window === 'undefined' || !window.Pi?.Ads) {
    return false;
  }
  try {
    const piAds = window.Pi.Ads as any;
    if (typeof piAds.isAdReady === 'function' && typeof piAds.requestAd === 'function') {
      const ready = await piAds.isAdReady(kind);
      if (!ready?.ready) {
        await piAds.requestAd(kind);
      }
    }
    if (typeof piAds.showAd === 'function') {
      await piAds.showAd(kind);
      return true;
    }
    if (kind === 'interstitial' && typeof piAds.showInterstitial === 'function') {
      await piAds.showInterstitial({ onClose: () => {}, onError: () => {} });
      return true;
    }
  } catch {
    return false;
  }
  return false;
}
