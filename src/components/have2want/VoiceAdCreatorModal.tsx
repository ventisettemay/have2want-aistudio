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

interface VoiceAdCreatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultCategory?: VoiceAdCategory;
  defaultCity?: string;
  defaultSellerName?: string;
  isFounderTrial?: boolean;
}

export const VoiceAdCreatorModal: React.FC<VoiceAdCreatorModalProps> = ({
  isOpen,
  onClose,
  defaultCategory = 'usato',
  defaultCity = '',
  defaultSellerName = '',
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

  const pricing = calculateVoiceAdOfficialPricing('GLOBAL', durationTier);

  const handleGenerateScript = async () => {
    if (!rawDescription.trim() && !title.trim()) {
      toast.info('Descrivi cosa offri o vendi per far generare il copione all’AI.');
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
      toast.success('Copione AI ottimizzato sulla reale necessità!');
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

      // Se non coperto da Prova Founder, avvia transazione Pi SDK a listino ufficiale
      if (!isFounderTrial && pricing.currentPricePi > 0) {
        try {
          const paymentResult = await executePiSdkPayment({
            amount: pricing.currentPricePi,
            memo: `Messa in onda Spot Audio Radio H2W: ${title || 'Annuncio Vocale'} (${pricing.durationLabel})`,
            metadata: {
              type: 'AUDIO_SPOT',
              category,
              durationTier,
              durationDays: pricing.durationDays,
              tone,
            },
          });
          if (paymentResult && (paymentResult.txId || paymentResult.paymentId)) {
            paymentTxid = paymentResult.txId || paymentResult.paymentId;
          }
        } catch (paymentErr) {
          console.warn('Pagamento Pi simulato o bypassato per testnet:', paymentErr);
        }
      }

      const days = pricing.durationDays;
      const newAd: VoiceAd = {
        id: `vad_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        title: title.trim() || 'Annuncio Vocale H2W',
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
      toast.success('Spot Audio approvato e messo in onda su Radio Comunitaria H2W!');
      onClose();
    } catch {
      toast.error('Impossibile completare la programmazione dello spot.');
    } finally {
      setIsPublishing(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-zinc-950 border border-zinc-800 w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden rounded-xl">
        {/* Header */}
        <div className="px-5 py-3.5 bg-zinc-900/90 border-b border-zinc-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-emerald-500/20 text-[#00ff66] flex items-center justify-center">
              <Radio className="w-4 h-4 animate-pulse" />
            </div>
            <div>
              <h3 className="font-black text-white text-sm sm:text-base flex items-center gap-2">
                Studio Annunci Vocali AI · Radio H2W
              </h3>
              <p className="text-[11px] text-zinc-400">
                La voce AI descrive la necessità reale e trasmette a rotazione nella Radio Comunitaria.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body scrollabile */}
        <div className="flex-1 p-5 overflow-y-auto space-y-5 text-xs text-zinc-200">
          {/* Categoria Annuncio */}
          <div>
            <label className="text-[11px] font-black uppercase text-zinc-400 tracking-wider mb-2 block">
              1. Categoria Annuncio
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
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
                    className={`p-2.5 rounded-lg border text-left transition-all flex items-center gap-2 cursor-pointer ${
                      isSelected
                        ? 'border-[#00ff66] bg-emerald-950/30 text-white'
                        : 'border-zinc-800 bg-zinc-900/50 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
                    }`}
                  >
                    {catKey === 'usato' && <Package className="w-4 h-4 text-emerald-400 shrink-0" />}
                    {catKey === 'commercio_km0' && <Store className="w-4 h-4 text-sky-400 shrink-0" />}
                    {catKey === 'musica_creator' && <Music className="w-4 h-4 text-amber-400 shrink-0" />}
                    {catKey === 'artigianato' && <Hammer className="w-4 h-4 text-rose-400 shrink-0" />}
                    {catKey === 'servizi' && <Briefcase className="w-4 h-4 text-indigo-400 shrink-0" />}
                    <span className="font-bold text-[11px] truncate">{cat.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dati Base */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="text-[10px] font-bold text-zinc-400 mb-1 block">Titolo o Prodotto</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Es. Bici vintage anni 80 / Pane di grani antichi..."
                className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-[#00ff66]"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-zinc-400 mb-1 block">Città / Zona</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Es. Bologna, Milano..."
                className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-[#00ff66]"
              />
            </div>
          </div>

          <div>
            <label className="text-[10px] font-bold text-zinc-400 mb-1 block">
              Nome Venditore / Bottega / Artista
            </label>
            <input
              type="text"
              value={sellerName}
              onChange={(e) => setSellerName(e.target.value)}
              placeholder="Es. Marco P. / Antico Mulino..."
              className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-[#00ff66]"
            />
          </div>

          {/* Dettaglio Necessità e Input per AI */}
          <div>
            <label className="text-[11px] font-black uppercase text-zinc-400 tracking-wider mb-1.5 flex items-center justify-between">
              <span>2. Cosa risolvi o offri (L&apos;AI genererà il copione)</span>
              <span className="text-[10px] text-emerald-400 font-normal">Identificazione del bisogno</span>
            </label>
            <textarea
              rows={2}
              value={rawDescription}
              onChange={(e) => setRawDescription(e.target.value)}
              placeholder="Es. Vendo bici da corsa revisionata perché non la uso più, perfetta per appassionati. Oppure: sforniamo pane a lievitazione naturale per chi cerca cibi sani senza conservanti."
              className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-[#00ff66] resize-none"
            />
            <button
              type="button"
              onClick={handleGenerateScript}
              disabled={isAiGenerating}
              className="mt-2 w-full py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isAiGenerating ? 'Elaborazione necessità in corso...' : 'Ottimizza Copione con AI'}</span>
            </button>
          </div>

          {/* Selezione Tono Voce e Musica Royalty-Free */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            {/* Tono Vocale */}
            <div>
              <label className="text-[11px] font-black uppercase text-zinc-400 tracking-wider mb-2 flex items-center gap-1.5">
                <Mic className="w-3.5 h-3.5 text-[#00ff66]" />
                <span>3. Tono della Voce AI</span>
              </label>
              <div className="space-y-1.5">
                {(Object.keys(VOICE_AD_TONES_META) as VoiceAdTone[]).map((tKey) => {
                  const t = VOICE_AD_TONES_META[tKey];
                  const isSel = tone === tKey;
                  return (
                    <button
                      key={tKey}
                      type="button"
                      onClick={() => setTone(tKey)}
                      className={`w-full p-2 rounded-lg border text-left transition-all cursor-pointer flex flex-col ${
                        isSel
                          ? 'border-[#00ff66] bg-emerald-950/25 text-white'
                          : 'border-zinc-800 bg-zinc-900/40 text-zinc-400 hover:bg-zinc-900'
                      }`}
                    >
                      <div className="font-bold text-[11px] flex items-center justify-between">
                        <span>{t.label}</span>
                        {isSel && <CheckCircle2 className="w-3 h-3 text-[#00ff66]" />}
                      </div>
                      <span className="text-[10px] text-zinc-500 line-clamp-1">{t.description}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Musica Royalty-Free */}
            <div>
              <label className="text-[11px] font-black uppercase text-zinc-400 tracking-wider mb-2 flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-sky-400" />
                <span>4. Musica Royalty-Free</span>
              </label>
              <div className="space-y-1.5">
                {(Object.keys(BACKGROUND_MUSIC_META) as VoiceAdBackgroundMusic[]).map((mKey) => {
                  const m = BACKGROUND_MUSIC_META[mKey];
                  const isSel = bgMusic === mKey;
                  return (
                    <button
                      key={mKey}
                      type="button"
                      onClick={() => setBgMusic(mKey)}
                      className={`w-full p-2 rounded-lg border text-left transition-all cursor-pointer flex flex-col ${
                        isSel
                          ? 'border-sky-400 bg-sky-950/25 text-white'
                          : 'border-zinc-800 bg-zinc-900/40 text-zinc-400 hover:bg-zinc-900'
                      }`}
                    >
                      <div className="font-bold text-[11px] flex items-center justify-between">
                        <span>{m.label}</span>
                        {isSel && <CheckCircle2 className="w-3 h-3 text-sky-400" />}
                      </div>
                      <span className="text-[10px] text-zinc-500 line-clamp-1">{m.description}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Copione Radiofonico & Anteprima */}
          <div className="p-3.5 bg-zinc-900/90 border border-zinc-800 rounded-xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-[#00ff66]">
                Copione Radiofonico Pronto per la Messa in Onda
              </span>
              <span className="text-[10px] text-zinc-400 font-mono">~{durationSec}s</span>
            </div>

            <textarea
              rows={3}
              value={script}
              onChange={(e) => setScript(e.target.value)}
              placeholder="Il copione vocale apparirà qui. Puoi anche modificarlo liberamente prima dell’ascolto..."
              className="w-full px-3 py-2 bg-black border border-zinc-800 rounded-lg text-zinc-200 focus:outline-none focus:border-[#00ff66] text-xs leading-relaxed resize-none"
            />

            {/* Tasto Ascolto Anteprima Audio Ducking */}
            <button
              type="button"
              onClick={handleTogglePreview}
              className={`w-full py-2.5 rounded-lg font-black text-xs flex items-center justify-center gap-2 transition-all cursor-pointer ${
                isPlayingPreview
                  ? 'bg-rose-500 hover:bg-rose-600 text-white animate-pulse'
                  : 'bg-zinc-800 hover:bg-zinc-700 text-white'
              }`}
            >
              {isPlayingPreview ? (
                <>
                  <Square className="w-4 h-4" />
                  <span>Ferma Anteprima Vocale</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 text-[#00ff66]" />
                  <span>Ascolta Anteprima (Voce + Musica Royalty-Free)</span>
                </>
              )}
            </button>
          </div>

          {/* Durata Rotazione Spot */}
          <div className="p-3.5 bg-zinc-900/60 border border-zinc-800 rounded-xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-emerald-400" />
                <span>5. Durata Rotazione in Radio</span>
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(['DAILY', 'WEEKLY', 'MONTHLY'] as AdDurationTier[]).map((tier) => {
                const tierPricing = calculateVoiceAdOfficialPricing('GLOBAL', tier);
                const isSel = durationTier === tier;
                return (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setDurationTier(tier)}
                    className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer flex flex-col justify-between ${
                      isSel
                        ? 'border-[#00ff66] bg-emerald-950/25 text-white'
                        : 'border-zinc-800 bg-zinc-900/40 text-zinc-400 hover:bg-zinc-900'
                    }`}
                  >
                    <div>
                      <div className="font-bold text-[11px]">{tierPricing.durationLabel}</div>
                      <div className="text-[9px] text-zinc-500">{tierPricing.durationDays}gg in onda</div>
                    </div>
                  </button>
                );
              })}
            </div>

            {isFounderTrial && (
              <div className="p-2.5 rounded-lg bg-emerald-950/40 border border-emerald-500/40 text-emerald-300 text-[11px] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0 text-[#00ff66]" />
                <span>
                  <strong>Founder di Categoria Riconosciuto:</strong> incluso nel periodo di prova iniziale.
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Footer con azione di pubblicazione */}
        <div className="px-5 py-3.5 bg-zinc-900 border-t border-zinc-800 flex items-center justify-between shrink-0">
          <div className="text-[11px] text-zinc-400">
            <span>Rotazione: </span>
            <strong className="text-white">{pricing.durationLabel}</strong>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold text-xs transition-colors cursor-pointer"
            >
              Annulla
            </button>
            <button
              type="button"
              onClick={handlePublishAd}
              disabled={isPublishing || !script.trim()}
              className="px-5 py-2 rounded-lg bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-xs flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50"
            >
              <Radio className="w-4 h-4" />
              <span>{isPublishing ? 'Programmazione in corso...' : 'Metti in Onda su Radio H2W'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default VoiceAdCreatorModal;
