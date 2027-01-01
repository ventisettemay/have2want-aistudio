import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Mic,
  Play,
  Square,
  Sparkles,
  Radio,
  Volume2,
  CheckCircle2,
  ShieldCheck,
  Package,
  Store,
  Music,
  Hammer,
  Briefcase,
  Sliders,
  Coins,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  VoiceAdCategory,
  VoiceAdTone,
  VoiceAdBackgroundMusic,
  VoiceAd,
  VOICE_AD_TONES_META,
  BACKGROUND_MUSIC_META,
  CATEGORIES_META,
  optimizeVoiceAdScript,
  calculateVoiceAdOfficialPricing,
  VoiceAdSynthesizer,
  saveVoiceAdToRadioPlaylist,
} from '@/lib/voiceAdService';
import { AdDurationTier } from '@/lib/countryAdvertisingPricing';
import { executePiSdkPayment } from '@/lib/piSdkService';
import { resolvePricingCountryCode } from '@/lib/priceLockClient';
import { publishSyncMessage } from '@/lib/freeServicesConfig';

interface VoiceAdCreatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultCategory?: VoiceAdCategory;
  defaultCity?: string;
  defaultSellerName?: string;
  countryCode?: string;
  isFounderTrial?: boolean;
}

export const VoiceAdCreatorModal: React.FC<VoiceAdCreatorModalProps> = ({
  isOpen,
  onClose,
  defaultCategory = 'usato',
  defaultCity = '',
  defaultSellerName = '',
  countryCode,
  isFounderTrial = false,
}) => {
  const [category, setCategory] = useState<VoiceAdCategory>(defaultCategory);
  const [tone, setTone] = useState<VoiceAdTone>(CATEGORIES_META[defaultCategory].defaultTone);
  const [bgMusic, setBgMusic] = useState<VoiceAdBackgroundMusic>('ambient_soft');
  const [title, setTitle] = useState('');
  const [sellerName, setSellerName] = useState(defaultSellerName);
  const [city, setCity] = useState(defaultCity);
  const [rawDescription, setRawDescription] = useState('');

  const [script, setScript] = useState('');
  const [hookNeed, setHookNeed] = useState('');
  const [solution, setSolution] = useState('');
  const [cta, setCta] = useState('');
  const [durationSec, setDurationSec] = useState(15);

  const [durationTier, setDurationTier] = useState<AdDurationTier>('DAILY');
  const [isAiGenerating, setIsAiGenerating] = useState(false);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);

  const synthesizerRef = useRef<VoiceAdSynthesizer | null>(null);
  const activeCountryCode = resolvePricingCountryCode(countryCode) || 'GLOBAL';

  useEffect(() => {
    synthesizerRef.current = new VoiceAdSynthesizer();
    return () => {
      if (synthesizerRef.current) {
        synthesizerRef.current.stop();
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen && synthesizerRef.current) {
      synthesizerRef.current.stop();
      setIsPlayingPreview(false);
    }
  }, [isOpen]);

  const pricing = calculateVoiceAdOfficialPricing(activeCountryCode, durationTier);

  const handleGenerateScript = async () => {
    if (!rawDescription.trim() && !title.trim()) {
      toast.info('Descrivi cosa offri per generare il copione.');
      return;
    }

    setIsAiGenerating(true);
    try {
      const result = await optimizeVoiceAdScript({
        rawText: rawDescription || title,
        category,
        tone,
        sellerOrShopName: sellerName || 'Pioneer Locale',
        city,
      });

      setScript(result.script);
      setHookNeed(result.hookNeed);
      setSolution(result.solution);
      setCta(result.cta);
      setDurationSec(result.estimatedDurationSec);
      if (!title.trim()) {
        setTitle(result.hookNeed.slice(0, 45));
      }
      toast.success('Copione pronto!');
    } catch {
      toast.error('Impossibile elaborare il copione AI.');
    } finally {
      setIsAiGenerating(false);
    }
  };

  const handleTogglePreview = async () => {
    if (!script.trim()) {
      toast.info('Genera o scrivi prima il testo del copione.');
      return;
    }

    if (isPlayingPreview) {
      if (synthesizerRef.current) synthesizerRef.current.stop();
      setIsPlayingPreview(false);
      return;
    }

    try {
      setIsPlayingPreview(true);
      if (!synthesizerRef.current) synthesizerRef.current = new VoiceAdSynthesizer();
      await synthesizerRef.current.speakPreview(script, tone, bgMusic, () => {
        setIsPlayingPreview(false);
      });
    } catch (err: unknown) {
      setIsPlayingPreview(false);
      const msg = err instanceof Error ? err.message : 'Errore anteprima vocale';
      toast.error(msg);
    }
  };

  const handlePublishAd = async () => {
    if (!script.trim()) {
      toast.error('Scrivi o genera il copione prima della messa in onda.');
      return;
    }

    setIsPublishing(true);
    try {
      let paymentTxid: string | undefined;

      // Se non coperto da Prova Founder, il pagamento Pi SDK deve completarsi realmente
      if (!isFounderTrial && pricing.currentPricePi > 0) {
        let paymentResult;
        try {
          paymentResult = await executePiSdkPayment({
            amount: pricing.currentPricePi,
            memo: `Spot Audio Radio H2W (${activeCountryCode}): ${title || 'Annuncio Vocale'} (${pricing.durationLabel})`,
            metadata: {
              type: 'AUDIO_SPOT',
              category,
              countryCode: activeCountryCode,
              durationTier,
              durationDays: pricing.durationDays,
              tone,
            },
          });
        } catch {
          toast.error('Pagamento Pi non riuscito o annullato: lo spot non è stato attivato.');
          return;
        }
        const verifiedTx = paymentResult?.txId || paymentResult?.paymentId;
        if (!paymentResult?.success || !verifiedTx) {
          toast.error(paymentResult?.error || 'Pagamento Pi non completato: lo spot non è stato attivato.');
          return;
        }
        paymentTxid = verifiedTx;
      }

      const days = pricing.durationDays;
      const adId = `vad_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const adTitle = title.trim() || 'Annuncio Vocale H2W';
      const newAd: VoiceAd = {
        id: adId,
        title: adTitle,
        category,
        categoryLabel: CATEGORIES_META[category].label,
        tone,
        bgMusic,
        script: script.trim(),
        hookNeed: hookNeed || 'Occasione sul territorio',
        solution: solution || title,
        cta: cta || 'Apri scheda e accordati in Pi',
        merchantOrSellerName: sellerName.trim() || 'Pioneer H2W',
        city: city.trim() || undefined,
        pricePi: isFounderTrial ? 0 : pricing.currentPricePi,
        durationTier,
        durationLabel: pricing.durationLabel,
        status: 'active',
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + days * 86400000).toISOString(),
        paymentTxid,
        isFounderTrial,
      };

      saveVoiceAdToRadioPlaylist(newAd);
      publishSyncMessage('CREATOR_PROMO_PUBLISHED', {
        id: adId,
        title: adTitle,
        placement: 'AUDIO_SPOT',
        countryCode: activeCountryCode,
      });
      toast.success('Spot Audio messo in onda su Radio H2W!');
      onClose();
    } catch {
      toast.error('Impossibile completare la programmazione dello spot.');
    } finally {
      setIsPublishing(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
      <div className="bg-zinc-950 border border-zinc-800 w-full max-w-xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden rounded-xl">
        {/* Header compatto */}
        <div className="px-4 py-3 bg-zinc-900/90 border-b border-zinc-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Radio className="w-4 h-4 text-[#00ff66] shrink-0" />
            <h3 className="font-black text-white text-sm truncate">Spot Vocale AI · {activeCountryCode}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body compatto */}
        <div className="flex-1 p-4 overflow-y-auto space-y-3.5 text-xs text-zinc-200">
          {/* 1. Categoria */}
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(CATEGORIES_META) as VoiceAdCategory[]).map((catKey) => {
              const cat = CATEGORIES_META[catKey];
              const isSelected = category === catKey;
              return (
                <button
                  key={catKey}
                  type="button"
                  onClick={() => {
                    setCategory(catKey);
                    setTone(cat.defaultTone);
                  }}
                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    isSelected
                      ? 'border-[#00ff66] bg-emerald-950/40 text-white'
                      : 'border-zinc-800 bg-zinc-900/60 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {catKey === 'usato' && <Package className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                  {catKey === 'commercio_km0' && <Store className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
                  {catKey === 'musica_creator' && <Music className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                  {catKey === 'artigianato' && <Hammer className="w-3.5 h-3.5 text-rose-400 shrink-0" />}
                  {catKey === 'servizi' && <Briefcase className="w-3.5 h-3.5 text-indigo-400 shrink-0" />}
                  <span>{cat.label.split('&')[0].trim()}</span>
                </button>
              );
            })}
          </div>

          {/* 2. Dati base */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Titolo / prodotto"
              className="sm:col-span-2 w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-[#00ff66]"
            />
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Città"
              className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-[#00ff66]"
            />
          </div>
          <input
            type="text"
            value={sellerName}
            onChange={(e) => setSellerName(e.target.value)}
            placeholder="Nome venditore / bottega / artista"
            className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-[#00ff66]"
          />

          {/* 3. Testo rapido + AI */}
          <div className="space-y-2">
            <textarea
              rows={2}
              value={rawDescription}
              onChange={(e) => setRawDescription(e.target.value)}
              placeholder="Descrivi cosa offri..."
              className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-[#00ff66] resize-none"
            />
            <button
              type="button"
              onClick={handleGenerateScript}
              disabled={isAiGenerating}
              className="w-full py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isAiGenerating ? 'Elaborazione...' : 'Genera Copione AI'}</span>
            </button>
          </div>

          {/* 4. Tono & Musica compatti */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase text-zinc-400 flex items-center gap-1">
                <Mic className="w-3 h-3 text-[#00ff66]" />
                <span>Tono</span>
              </label>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value as VoiceAdTone)}
                className="w-full px-2.5 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-white text-[11px] focus:outline-none focus:border-[#00ff66]"
              >
                {(Object.keys(VOICE_AD_TONES_META) as VoiceAdTone[]).map((tKey) => (
                  <option key={tKey} value={tKey}>
                    {VOICE_AD_TONES_META[tKey].label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase text-zinc-400 flex items-center gap-1">
                <Volume2 className="w-3 h-3 text-sky-400" />
                <span>Musica</span>
              </label>
              <select
                value={bgMusic}
                onChange={(e) => setBgMusic(e.target.value as VoiceAdBackgroundMusic)}
                className="w-full px-2.5 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-white text-[11px] focus:outline-none focus:border-sky-400"
              >
                {(Object.keys(BACKGROUND_MUSIC_META) as VoiceAdBackgroundMusic[]).map((mKey) => (
                  <option key={mKey} value={mKey}>
                    {BACKGROUND_MUSIC_META[mKey].label.replace(' (Royalty-free)', '')}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 5. Copione + Anteprima */}
          <div className="p-3 bg-zinc-900/90 border border-zinc-800 rounded-xl space-y-2">
            <div className="flex items-center justify-between text-[10px]">
              <span className="font-black uppercase text-[#00ff66]">Copione</span>
              <span className="text-zinc-400 font-mono">~{durationSec}s</span>
            </div>
            <textarea
              rows={3}
              value={script}
              onChange={(e) => setScript(e.target.value)}
              placeholder="Testo dello spot..."
              className="w-full px-2.5 py-2 bg-black border border-zinc-800 rounded-lg text-zinc-200 focus:outline-none focus:border-[#00ff66] text-xs leading-relaxed resize-none"
            />
            <button
              type="button"
              onClick={handleTogglePreview}
              className={`w-full py-2 rounded-lg font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer ${
                isPlayingPreview ? 'bg-rose-500 text-white' : 'bg-zinc-800 hover:bg-zinc-700 text-white'
              }`}
            >
              {isPlayingPreview ? (
                <>
                  <Square className="w-3.5 h-3.5" />
                  <span>Ferma Anteprima</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 text-[#00ff66]" />
                  <span>Ascolta Anteprima</span>
                </>
              )}
            </button>
          </div>

          {/* Durata & Tariffa per Stato */}
          <div className="grid grid-cols-3 gap-2">
            {(['DAILY', 'WEEKLY', 'MONTHLY'] as AdDurationTier[]).map((tier) => {
              const tierPricing = calculateVoiceAdOfficialPricing(activeCountryCode, tier);
              const isSel = durationTier === tier;
              return (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setDurationTier(tier)}
                  className={`p-2 rounded-lg border text-left cursor-pointer ${
                    isSel
                      ? 'border-[#00ff66] bg-emerald-950/30 text-white'
                      : 'border-zinc-800 bg-zinc-900/50 text-zinc-400 hover:bg-zinc-900'
                  }`}
                >
                  <div className="font-bold text-[11px]">{tierPricing.durationDays}gg</div>
                  <div className="text-[11px] font-mono text-[#00ff66] font-bold">
                    {isFounderTrial ? '0 π' : `${tierPricing.currentPricePi} π`}
                  </div>
                </button>
              );
            })}
          </div>

          {isFounderTrial && (
            <div className="px-2.5 py-1.5 rounded-lg bg-emerald-950/40 border border-emerald-500/40 text-emerald-300 text-[11px] flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-[#00ff66]" />
              <span>Founder: incluso nella prova gratuita.</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 bg-zinc-900 border-t border-zinc-800 flex items-center justify-between gap-2 shrink-0">
          <div className="text-xs font-mono font-black text-[#00ff66]">
            {isFounderTrial ? 'Gratis' : `${pricing.currentPricePi} π`}
            <span className="text-[10px] text-zinc-400 font-sans font-normal ml-1.5">({activeCountryCode})</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold text-xs cursor-pointer"
            >
              Annulla
            </button>
            <button
              type="button"
              onClick={handlePublishAd}
              disabled={isPublishing || !script.trim()}
              className="px-4 py-2 rounded-lg bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Radio className="w-3.5 h-3.5" />
              <span>{isPublishing ? 'Attivazione...' : 'Metti in Onda'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default VoiceAdCreatorModal;
