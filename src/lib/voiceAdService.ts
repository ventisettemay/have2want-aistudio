/**
 * Voice Ad Studio Service – HAVE2WANT PLUS
 *
 * Motore di produzione audio vocale AI con identificazione della reale necessità,
 * toni vocali adattivi (calmo, energico, amichevole, professionale), basi musicali
 * di sottofondo 100% royalty-free procedurali con audio-ducking e programmazione
 * a listino ufficiale nella Radio Comunitaria H2W.
 */

import {
  AdDurationTier,
  WeeklyPricingResult,
  getCountryAdPricingByType,
} from './countryAdvertisingPricing';
import { resolveApiUrl } from './apiConfig';
import { getClientAuthHeaders } from './clientAuthHeaders';

export type VoiceAdTone = 'calmo' | 'energico' | 'amichevole' | 'professionale';
export type VoiceAdBackgroundMusic = 'ambient_soft' | 'beat_ritmato' | 'acustico_km0' | 'nessuna';
export type VoiceAdCategory = 'usato' | 'commercio_km0' | 'musica_creator' | 'artigianato' | 'servizi';

export interface VoiceAd {
  id: string;
  title: string;
  category: VoiceAdCategory;
  categoryLabel: string;
  tone: VoiceAdTone;
  bgMusic: VoiceAdBackgroundMusic;
  script: string;
  hookNeed: string;
  solution: string;
  cta: string;
  merchantOrSellerName: string;
  city?: string;
  shopId?: string;
  pricePi: number;
  durationTier: AdDurationTier;
  durationLabel: string;
  status: 'active' | 'draft' | 'expired';
  createdAt: string;
  expiresAt: string;
  paymentTxid?: string;
  isFounderTrial?: boolean;
}

export const VOICE_AD_TONES_META: Record<
  VoiceAdTone,
  {
    id: VoiceAdTone;
    label: string;
    description: string;
    speechRate: number;
    speechPitch: number;
    accentColor: string;
  }
> = {
  calmo: {
    id: 'calmo',
    label: 'Calmo & Rassicurante',
    description: 'Tono caldo, accogliente e rilassante per botteghe Km 0, biologico, artigianato e benessere.',
    speechRate: 0.94,
    speechPitch: 0.95,
    accentColor: '#10b981',
  },
  energico: {
    id: 'energico',
    label: 'Energico & Offerta Lampo',
    description: 'Ritmo incalzante e deciso per sconti a tempo, promozioni speciali e occasioni imperdibili.',
    speechRate: 1.12,
    speechPitch: 1.05,
    accentColor: '#f59e0b',
  },
  amichevole: {
    id: 'amichevole',
    label: 'Amichevole & Mercatino Usato',
    description: 'Tono spontaneo, diretto e autentico tra vicini di casa e appassionati di scambi.',
    speechRate: 1.02,
    speechPitch: 1.0,
    accentColor: '#00ff66',
  },
  professionale: {
    id: 'professionale',
    label: 'Chiaro & Professionale',
    description: 'Tono misurato, autorevole e trasparente per consulenze, tecnologia e servizi artigianali.',
    speechRate: 1.0,
    speechPitch: 0.98,
    accentColor: '#38bdf8',
  },
};

export const BACKGROUND_MUSIC_META: Record<
  VoiceAdBackgroundMusic,
  {
    id: VoiceAdBackgroundMusic;
    label: string;
    description: string;
    mood: string;
  }
> = {
  ambient_soft: {
    id: 'ambient_soft',
    label: 'Ambient Calmo (Royalty-free)',
    description: 'Sottofondo sintetico morbido ed elegante, ideale per botteghe e ascolto prolungato.',
    mood: 'chill',
  },
  beat_ritmato: {
    id: 'beat_ritmato',
    label: 'Beat Dinamico (Royalty-free)',
    description: 'Ritmo moderno e vivace per offerte lampo ed eventi promozionali.',
    mood: 'upbeat',
  },
  acustico_km0: {
    id: 'acustico_km0',
    label: 'Acustico Territoriale (Royalty-free)',
    description: 'Armonie calde e naturali in stile folk/acustico per mercatino ed eccellenze locali.',
    mood: 'acoustic',
  },
  nessuna: {
    id: 'nessuna',
    label: 'Solo Voce (Nessuna musica)',
    description: 'Massima chiarezza vocale pulita, senza traccia di sottofondo.',
    mood: 'clean',
  },
};

export const CATEGORIES_META: Record<
  VoiceAdCategory,
  { id: VoiceAdCategory; label: string; icon: string; defaultTone: VoiceAdTone }
> = {
  usato: {
    id: 'usato',
    label: 'Mercatino Usato & Second Hand',
    icon: 'Package',
    defaultTone: 'amichevole',
  },
  commercio_km0: {
    id: 'commercio_km0',
    label: 'Bottega & Prodotti Km 0',
    icon: 'Store',
    defaultTone: 'calmo',
  },
  musica_creator: {
    id: 'musica_creator',
    label: 'Musica & Lancio Brano Emergente',
    icon: 'Music',
    defaultTone: 'energico',
  },
  artigianato: {
    id: 'artigianato',
    label: 'Artigianato & Fatto a Mano',
    icon: 'Hammer',
    defaultTone: 'calmo',
  },
  servizi: {
    id: 'servizi',
    label: 'Servizi & Professionisti Locali',
    icon: 'Briefcase',
    defaultTone: 'professionale',
  },
};

const STORAGE_PLAYLIST_KEY = 'h2w_voice_ads_radio_playlist_v2';

/**
 * Genera o perfeziona il copione radiofonico dell'annuncio mettendo a fuoco
 * la reale necessità: Gancio (Problema/Bisogno) -> Soluzione -> Azione in Pi Coin.
 */
export async function optimizeVoiceAdScript(params: {
  rawText: string;
  category: VoiceAdCategory;
  tone: VoiceAdTone;
  sellerOrShopName: string;
  city?: string;
}): Promise<{
  script: string;
  hookNeed: string;
  solution: string;
  cta: string;
  estimatedDurationSec: number;
}> {
  const seller = params.sellerOrShopName.trim() || 'Un Pioneer di zona';
  const location = params.city ? ` a ${params.city}` : '';
  const cleanInput = params.rawText.trim();

  // Tentativo di chiamata a `/api/ai/assist` se disponibile
  try {
    const authHeaders = await getClientAuthHeaders();
    const res = await fetch(resolveApiUrl('/api/ai/assist'), {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        targetSection: 'VOICE_AD',
        textPrompt: `Crea uno spot radiofonico autentico e non invasivo per: "${cleanInput}". Categoria: ${params.category}, Tono: ${params.tone}, Nome: ${seller}, Città: ${params.city || 'Locale'}. Focus sulla reale necessità del cliente, soluzione e pagamento in Pi Coin su Have2Want.`,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      const s = data?.suggestion;
      if (s?.script || s?.description) {
        const full = s.script || `${s.description} ${s.cta || 'Cerca su Have2Want e accordati subito.'}`;
        const words = full.split(/\s+/).length;
        return {
          script: full,
          hookNeed: s.hook || s.title || `Hai bisogno di ${params.category}?`,
          solution: s.solution || s.subtitle || cleanInput,
          cta: s.cta || 'Apri la scheda in app e paga in Pi Coin.',
          estimatedDurationSec: Math.max(8, Math.min(30, Math.round(words / 2.4))),
        };
      }
    }
  } catch {
    // Fallback locale esperto di alta fedeltà
  }

  // Costruzione modulare esperta in base alla necessità reale e al tono
  let hookNeed = '';
  let solution = '';
  let cta = '';

  if (params.category === 'usato') {
    hookNeed = `Hai oggetti usati chiusi in soffitta o cerchi un vero affare${location}?`;
    solution = cleanInput
      ? `${seller} propone: ${cleanInput}. Oggetto verificato, pronto per una seconda vita.`
      : `${seller} ha un annuncio speciale sul mercatino dell'usato verified.`;
    cta = 'Ascolta, contatta il proprietario su Have2Want e scambia senza fiat in Pi Coin!';
  } else if (params.category === 'commercio_km0') {
    hookNeed = `Stanco di prodotti industriali senza sapore? C'è chi coltiva con amore${location}.`;
    solution = cleanInput
      ? `Da ${seller} trovi: ${cleanInput}. Qualità genuina direttamente dal produttore alla tua tavola.`
      : `Da ${seller} la genuinità è di casa: freschezza quotidiana e rispetto della terra.`;
    cta = 'Vieni a trovarci o prenota il tuo ritiro su Have2Want pagando in Pi Coin!';
  } else if (params.category === 'musica_creator') {
    hookNeed = `Cerchi suoni freschi e indipendenti fuori dai soliti algoritmi commerciali?`;
    solution = cleanInput
      ? `Ascolta il nuovo brano di ${seller}: ${cleanInput}. Musica pura creata per la comunità.`
      : `${seller} presenta la sua nuova produzione musicale su Defiance Pulse.`;
    cta = 'Supporta la musica indipendente con un tocco su Have2Want!';
  } else if (params.category === 'artigianato') {
    hookNeed = `Cerchi un pezzo unico fatto a mano con maestria e passione vera?`;
    solution = cleanInput
      ? `${seller} realizza artigianalmente: ${cleanInput}. Dettagli curati e valore che dura nel tempo.`
      : `${seller} crea manufatti artigianali unici, fatti come una volta.`;
    cta = 'Richiedi la tua personalizzazione su Have2Want e valorizza il vero artigianato.';
  } else {
    hookNeed = `Hai un problema pratico da risolvere e cerchi serietà e trasparenza${location}?`;
    solution = cleanInput
      ? `${seller} è a tua disposizione per: ${cleanInput}. Esperienza verificata sul campo.`
      : `${seller} offre servizi dedicati alla comunità con massima affidabilità.`;
    cta = 'Prenota una consulenza o richiedi informazioni direttamente su Have2Want.';
  }

  if (params.tone === 'energico') {
    hookNeed = `Attenzione! ${hookNeed}`;
    cta = `Non aspettare: ${cta}`;
  } else if (params.tone === 'calmo') {
    hookNeed = `Prenditi un minuto. ${hookNeed}`;
  }

  const script = `${hookNeed} ${solution} ${cta}`;
  const wordsCount = script.split(/\s+/).length;
  const estimatedDurationSec = Math.max(10, Math.min(35, Math.round(wordsCount / 2.3)));

  return {
    script,
    hookNeed,
    solution,
    cta,
    estimatedDurationSec,
  };
}

/**
 * Calcola la tariffa ufficiale di pubblicazione dello Spot Audio
 * agganciandosi direttamente al listino territoriale `countryAdvertisingPricing.ts`.
 */
export function calculateVoiceAdOfficialPricing(
  countryCode: string = 'GLOBAL',
  durationTier: AdDurationTier = 'DAILY'
): WeeklyPricingResult {
  return getCountryAdPricingByType(countryCode, 'AUDIO_SPOT', durationTier);
}

// ---------------------------------------------------------------------------
// MOTORE AUDIO PROCEDURALE ROYALTY-FREE (Web Audio API)
// Genera basi musicali di sottofondo 100% prive di copyright con audio ducking
// ---------------------------------------------------------------------------

let sharedAudioCtx: AudioContext | null = null;

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioContextClass();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export class ProceduralBackgroundMusicPlayer {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private oscillators: OscillatorNode[] = [];
  private isPlaying = false;
  private timer: number | null = null;

  start(musicType: VoiceAdBackgroundMusic) {
    this.stop();
    if (musicType === 'nessuna') return;

    this.ctx = getSharedAudioContext();
    if (!this.ctx) return;

    const ctx = this.ctx;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(0.35, ctx.currentTime + 1.2);
    master.connect(ctx.destination);
    this.masterGain = master;

    this.isPlaying = true;

    if (musicType === 'ambient_soft') {
      // Synth pad caldo in La minore / Do maggiore (La2, Do3, Mi3, Sol3)
      const freqs = [110, 164.81, 220, 261.63, 329.63, 392.0];
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();

        osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, ctx.currentTime);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(450 + idx * 80, ctx.currentTime);

        gain.gain.setValueAtTime(0.04 / (idx + 1), ctx.currentTime);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(master);
        osc.start();
        this.oscillators.push(osc);
      });
    } else if (musicType === 'beat_ritmato') {
      // Pattern ritmato moderno soft con accordi e impulso percussivo
      const baseFreqs = [130.81, 196.0, 261.63, 392.0];
      baseFreqs.forEach((freq) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, ctx.currentTime);
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(320, ctx.currentTime);

        gain.gain.setValueAtTime(0.025, ctx.currentTime);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(master);
        osc.start();
        this.oscillators.push(osc);
      });

      // Ritmo morbido periodico
      let step = 0;
      this.timer = window.setInterval(() => {
        if (!this.isPlaying || !this.ctx || this.ctx.state === 'closed') return;
        const now = this.ctx.currentTime;
        if (step % 2 === 0) {
          // Soft kick pulse
          const kickOsc = this.ctx.createOscillator();
          const kickGain = this.ctx.createGain();
          kickOsc.frequency.setValueAtTime(90, now);
          kickOsc.frequency.exponentialRampToValueAtTime(35, now + 0.12);
          kickGain.gain.setValueAtTime(0.08, now);
          kickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
          kickOsc.connect(kickGain);
          kickGain.connect(master);
          kickOsc.start(now);
          kickOsc.stop(now + 0.15);
        }
        step++;
      }, 400);
    } else if (musicType === 'acustico_km0') {
      // Armonie aperte in stile arpeggio naturale acustico
      const folkChords = [146.83, 220.0, 293.66, 369.99, 440.0];
      folkChords.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, ctx.currentTime);

        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(520, ctx.currentTime);
        filter.Q.setValueAtTime(1.5, ctx.currentTime);

        gain.gain.setValueAtTime(0.035, ctx.currentTime);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(master);
        osc.start();
        this.oscillators.push(osc);
      });
    }
  }

  /**
   * Audio Ducking: riduce il volume del sottofondo durante la voce e lo risolleva
   */
  duck(isSpeaking: boolean) {
    if (!this.masterGain || !this.ctx) return;
    const targetGain = isSpeaking ? 0.12 : 0.35;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.linearRampToValueAtTime(targetGain, now + 0.3);
  }

  stop() {
    this.isPlaying = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.oscillators.forEach((osc) => {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // ignore
      }
    });
    this.oscillators = [];
    if (this.masterGain) {
      try {
        this.masterGain.disconnect();
      } catch {
        // ignore
      }
      this.masterGain = null;
    }
  }
}

// ---------------------------------------------------------------------------
// GESTIONE RIPRODUZIONE VOCALE AI (Speech Synthesis nativo Web)
// ---------------------------------------------------------------------------

export class VoiceAdSynthesizer {
  private bgPlayer = new ProceduralBackgroundMusicPlayer();
  private currentUtterance: SpeechSynthesisUtterance | null = null;

  async speakPreview(
    script: string,
    tone: VoiceAdTone,
    bgMusic: VoiceAdBackgroundMusic,
    onEnd?: () => void
  ): Promise<void> {
    this.stop();

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      throw new Error('Sintesi vocale non supportata in questo browser');
    }

    const meta = VOICE_AD_TONES_META[tone];
    const utterance = new SpeechSynthesisUtterance(script);

    // Selezione lingua italiana o locale
    utterance.lang = 'it-IT';
    utterance.rate = meta.speechRate;
    utterance.pitch = meta.speechPitch;

    // Seleziona la voce italiana migliore disponibile se presente
    const voices = window.speechSynthesis.getVoices();
    const italianVoice = voices.find(
      (v) => v.lang.startsWith('it') && (v.name.includes('Natural') || v.name.includes('Google') || v.name.includes('Premium'))
    ) || voices.find((v) => v.lang.startsWith('it'));

    if (italianVoice) {
      utterance.voice = italianVoice;
    }

    // Avvia musica di sottofondo
    this.bgPlayer.start(bgMusic);
    this.bgPlayer.duck(true);

    utterance.onend = () => {
      this.bgPlayer.duck(false);
      setTimeout(() => {
        this.bgPlayer.stop();
        if (onEnd) onEnd();
      }, 1200);
    };

    utterance.onerror = () => {
      this.bgPlayer.stop();
      if (onEnd) onEnd();
    };

    this.currentUtterance = utterance;
    window.speechSynthesis.speak(utterance);
  }

  stop() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.currentUtterance = null;
    this.bgPlayer.stop();
  }
}

// ---------------------------------------------------------------------------
// PLAYLIST RADIO COMUNITARIA H2W (Programmazione a rotazione)
// ---------------------------------------------------------------------------

const DEFAULT_COMMUNITY_RADIO_ITEMS: VoiceAd[] = [
  {
    id: 'ad_default_1',
    title: 'Farine & Pane di Grano Antico a Km 0',
    category: 'commercio_km0',
    categoryLabel: 'Bottega & Prodotti Km 0',
    tone: 'calmo',
    bgMusic: 'ambient_soft',
    script:
      'Stanco di prodotti industriali senza sapore? All’Antico Mulino trovi pane e farine da grani antichi macinati a pietra. Genuinità certificata della nostra terra: vieni a trovarci o prenota su Have2Want pagando in Pi Coin!',
    hookNeed: 'Cerchi pane e farine genuine senza chimica?',
    solution: 'Pane da grani antichi macinati a pietra a Km 0.',
    cta: 'Ordina su Have2Want con Pi Coin',
    merchantOrSellerName: 'Antico Mulino Km 0',
    city: 'Bologna',
    pricePi: 7,
    durationTier: 'DAILY',
    durationLabel: 'Giornaliera (24h)',
    status: 'active',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 86400000 * 7).toISOString(),
    isFounderTrial: true,
  },
  {
    id: 'ad_default_2',
    title: 'Bicicletta da Corsa Vintage Anni 80',
    category: 'usato',
    categoryLabel: 'Mercatino Usato & Second Hand',
    tone: 'amichevole',
    bgMusic: 'acustico_km0',
    script:
      'Hai voglia di pedalare con stile o cerchi un pezzo da collezione? Vendo bicicletta da corsa anni 80 completamente restaurata, con cambio originale e copertoni nuovi. Scambio diretto tra Pioneer in Pi Coin su Have2Want!',
    hookNeed: 'Cerchi una vera bici vintage pronta all’uso?',
    solution: 'Bici da corsa anni 80 revisionata da privato.',
    cta: 'Scrivi al venditore e scambia in Pi',
    merchantOrSellerName: 'Marco P.',
    city: 'Milano',
    pricePi: 7,
    durationTier: 'DAILY',
    durationLabel: 'Giornaliera (24h)',
    status: 'active',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 86400000 * 5).toISOString(),
  },
  {
    id: 'ad_default_3',
    title: 'Musica: "Pioneer Horizon" di Alex Synth',
    category: 'musica_creator',
    categoryLabel: 'Musica & Lancio Brano Emergente',
    tone: 'energico',
    bgMusic: 'beat_ritmato',
    script:
      'Cerchi nuova musica libera e indipendente? Ascolta "Pioneer Horizon", il nuovo brano synthwave di Alex Synth prodotto per la comunità di Have2Want. Musica pura senza intermediari: scoprilo ora su Defiance Pulse!',
    hookNeed: 'Scopri nuova musica indipendente fuori dal mainstream',
    solution: 'Nuovo brano synthwave "Pioneer Horizon".',
    cta: 'Ascolta su Defiance Pulse',
    merchantOrSellerName: 'Alex Synth',
    city: 'Torino',
    pricePi: 7,
    durationTier: 'DAILY',
    durationLabel: 'Giornaliera (24h)',
    status: 'active',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 86400000 * 10).toISOString(),
  },
];

export function getCommunityRadioPlaylist(): VoiceAd[] {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_COMMUNITY_RADIO_ITEMS;
    const raw = localStorage.getItem(STORAGE_PLAYLIST_KEY);
    if (!raw) return DEFAULT_COMMUNITY_RADIO_ITEMS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return [...parsed, ...DEFAULT_COMMUNITY_RADIO_ITEMS.slice(parsed.length >= 3 ? 0 : 0)];
    }
    return DEFAULT_COMMUNITY_RADIO_ITEMS;
  } catch {
    return DEFAULT_COMMUNITY_RADIO_ITEMS;
  }
}

export function saveVoiceAdToRadioPlaylist(ad: VoiceAd): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const current = getCommunityRadioPlaylist().filter((x) => x.id !== ad.id);
    const updated = [ad, ...current].slice(0, 50);
    localStorage.setItem(STORAGE_PLAYLIST_KEY, JSON.stringify(updated));
  } catch {
    // ignore
  }
}
