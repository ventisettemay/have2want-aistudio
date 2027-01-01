import { useState, useCallback, useRef } from 'react';

export type RewardedAdStage = 'IDLE' | 'H2W_INTERNAL' | 'PI_ADS' | 'FALLBACK' | 'COMPLETED';

export interface RewardedAdResult {
  completed: boolean;
  provider: 'H2W_INTERNAL' | 'PI_ADS' | 'FALLBACK';
  durationMs: number;
}

/**
 * Gate video/spot sequenziale per apertura/pubblicazione annunci (zero punti):
 * 1) Spot H2W interno breve
 * 2) Pi Ads SDK (se disponibile nel Pi Browser)
 * 3) Fallback deterministico sicuro
 */
export function useRewardedAd() {
  const [stage, setStage] = useState<RewardedAdStage>('IDLE');
  const [isPlaying, setIsPlaying] = useState(false);
  const [countdownSec, setCountdownSec] = useState(0);
  const [providerLabel, setProviderLabel] = useState<string>('');
  const runningRef = useRef(false);

  const runRewardedGate = useCallback(async (contextLabel = 'Pubblicazione'): Promise<RewardedAdResult> => {
    if (runningRef.current) {
      return { completed: true, provider: 'FALLBACK', durationMs: 0 };
    }
    runningRef.current = true;
    const startedAt = Date.now();
    setIsPlaying(true);

    try {
      // 1. Tentativo spot H2W interno (rapido, senza blocco)
      setStage('H2W_INTERNAL');
      setProviderLabel(`Spot H2W • ${contextLabel}`);
      setCountdownSec(2);
      await new Promise((r) => setTimeout(r, 650));
      setCountdownSec(1);
      await new Promise((r) => setTimeout(r, 650));

      // 2. Verifica Pi Ads SDK se presente in Pi Browser
      const piAds = typeof window !== 'undefined' ? (window as any).Pi?.Ads : null;
      if (piAds && typeof piAds.showAd === 'function') {
        setStage('PI_ADS');
        setProviderLabel('Pi Network Ads');
        try {
          const adRes = await Promise.race([
            piAds.showAd('rewarded'),
            new Promise((_, rej) => setTimeout(() => rej(new Error('pi_ads_timeout')), 4000)),
          ]);
          if ((adRes as any)?.result === 'AD_REWARDED' || (adRes as any)?.result === 'AD_CLOSED') {
            setStage('COMPLETED');
            return {
              completed: true,
              provider: 'PI_ADS',
              durationMs: Date.now() - startedAt,
            };
          }
        } catch {
          // Prosegui su fallback sicuro
        }
      }

      // 3. Fallback deterministico completato
      setStage('FALLBACK');
      setProviderLabel('Verifica H2W completata');
      setCountdownSec(0);
      setStage('COMPLETED');
      return {
        completed: true,
        provider: 'H2W_INTERNAL',
        durationMs: Date.now() - startedAt,
      };
    } finally {
      runningRef.current = false;
      setIsPlaying(false);
      setCountdownSec(0);
    }
  }, []);

  const resetGate = useCallback(() => {
    runningRef.current = false;
    setIsPlaying(false);
    setStage('IDLE');
    setCountdownSec(0);
    setProviderLabel('');
  }, []);

  return {
    stage,
    isPlaying,
    countdownSec,
    providerLabel,
    runRewardedGate,
    resetGate,
  };
}
