import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Video,
  Mic,
  Music,
  Upload,
  FileText,
  Palette,
  Play,
  Globe,
  ShieldCheck,
  X,
  ArrowLeft,
  CheckCircle2,
} from 'lucide-react';
import { toast } from 'sonner';
import ShowcaseAutoBar, { ShowcaseAutoBarItem } from './ShowcaseAutoBar';
import SpotPreviewModal, { SpotPublishSettings } from './SpotPreviewModal';
import CreativeStudio from './CreativeStudio';
import VideoCreator from './VideoCreator';
import VoiceAdCreatorModal from './VoiceAdCreatorModal';

type StudioTab = 'VIDEO_EVENTI' | 'AUDIO_VOCE';
type StudioOverlay = 'NONE' | 'CREATIVE' | 'VIDEO_CREATOR';

export interface SavedCommercialSpot {
  id: string;
  title: string;
  mediaUrl: string;
  videoUrl?: string;
  placement?: string;
  distributionMode?: 'INTERNO' | 'ESTERNO';
  mediaType?: 'video' | 'audio' | 'image' | 'none';
  audioTrackName?: string;
  eventText?: string;
  ctaText?: string;
  voiceVolume?: number;
  musicVolume?: number;
  playbackRate?: number;
}

interface UnifiedAIStudioProps {
  onClose?: () => void;
  onPublishSpot: (settings: SpotPublishSettings) => void;
  publishedSpots?: SavedCommercialSpot[];
  onRemoveSpot?: (id: string) => void;
  currentUserId?: string;
  currentCity?: string;
  defaultSellerName?: string;
}

export default function UnifiedAIStudio({
  onClose,
  onPublishSpot,
  publishedSpots = [],
  onRemoveSpot,
  currentUserId = 'current_user',
  currentCity = '',
  defaultSellerName = '',
}: UnifiedAIStudioProps) {
  const [activeTab, setActiveTab] = useState<StudioTab>('VIDEO_EVENTI');
  const [distributionMode, setDistributionMode] = useState<'INTERNO' | 'ESTERNO'>('INTERNO');
  const [barVisible, setBarVisible] = useState(true);
  const [overlay, setOverlay] = useState<StudioOverlay>('NONE');
  const [isVoiceModalOpen, setIsVoiceModalOpen] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [showTextPanel, setShowTextPanel] = useState(false);

  const [spotTitle, setSpotTitle] = useState('');
  const [eventText, setEventText] = useState('');
  const [ctaText, setCtaText] = useState('');

  const [videoUrl, setVideoUrl] = useState('');
  const [videoName, setVideoName] = useState('');
  const [graphicUrl, setGraphicUrl] = useState('');
  const [audioUrl, setAudioUrl] = useState('');
  const [audioName, setAudioName] = useState('');
  const [savedVoiceVol, setSavedVoiceVol] = useState(85);
  const [savedMusicVol, setSavedMusicVol] = useState(55);
  const [savedRate, setSavedRate] = useState(1);

  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const lastScrollTopRef = useRef(0);
  const videoObjectUrlRef = useRef<string | null>(null);
  const audioObjectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (videoObjectUrlRef.current) URL.revokeObjectURL(videoObjectUrlRef.current);
      if (audioObjectUrlRef.current) URL.revokeObjectURL(audioObjectUrlRef.current);
    };
  }, []);

  const handleBodyScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const nextTop = e.currentTarget.scrollTop;
    const prevTop = lastScrollTopRef.current;
    if (nextTop > 40 && nextTop > prevTop + 6) {
      setBarVisible(false);
    } else if (nextTop < prevTop - 6 || nextTop <= 16) {
      setBarVisible(true);
    }
    lastScrollTopRef.current = nextTop;
  };

  const handleVideoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      toast.error('Seleziona un file video valido.');
      return;
    }
    if (videoObjectUrlRef.current) URL.revokeObjectURL(videoObjectUrlRef.current);
    const nextUrl = URL.createObjectURL(file);
    videoObjectUrlRef.current = nextUrl;
    setVideoUrl(nextUrl);
    setVideoName(file.name);
    if (!spotTitle.trim()) {
      setSpotTitle(file.name.replace(/\.[^.]+$/, ''));
    }
    setActiveTab('VIDEO_EVENTI');
    toast.success(
      file.size > 1_500_000
        ? 'Video pronto per anteprima e download in questa sessione.'
        : 'Video caricato nell’anteprima.'
    );
  };

  const handleAudioFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('audio/')) {
      toast.error('Seleziona un file audio valido.');
      return;
    }
    if (audioObjectUrlRef.current) {
      URL.revokeObjectURL(audioObjectUrlRef.current);
      audioObjectUrlRef.current = null;
    }
    if (file.size <= 1_500_000) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setAudioUrl(reader.result);
          setAudioName(file.name);
          setActiveTab('AUDIO_VOCE');
          toast.success('Brano salvato e pronto anche dopo il ricaricamento.');
        }
      };
      reader.onerror = () => {
        toast.error('Errore durante la lettura del file audio.');
      };
      reader.readAsDataURL(file);
      return;
    }
    const nextUrl = URL.createObjectURL(file);
    audioObjectUrlRef.current = nextUrl;
    setAudioUrl(nextUrl);
    setAudioName(file.name);
    setActiveTab('AUDIO_VOCE');
    toast.success('Brano caricato per questa sessione (oltre 1,5 MB).');
  };

  const previewMedia = useMemo<{
    url: string;
    type: 'video' | 'audio' | 'image' | 'none';
  }>(() => {
    if (videoUrl) return { url: videoUrl, type: 'video' };
    if (graphicUrl) return { url: graphicUrl, type: 'image' };
    if (audioUrl) return { url: audioUrl, type: 'audio' };
    return { url: '', type: 'none' };
  }, [videoUrl, graphicUrl, audioUrl]);

  const barItems = useMemo<ShowcaseAutoBarItem[]>(() => {
    const items: ShowcaseAutoBarItem[] = [
      {
        id: 'video_eventi',
        label: 'Video & Eventi',
        icon: <Video className="w-4 h-4 shrink-0" />,
        active: activeTab === 'VIDEO_EVENTI' && overlay === 'NONE',
        accent: 'emerald',
        onSelect: () => {
          setOverlay('NONE');
          setActiveTab('VIDEO_EVENTI');
        },
      },
      {
        id: 'audio_voce',
        label: 'Audio & Voce AI',
        icon: <Mic className="w-4 h-4 shrink-0" />,
        active: activeTab === 'AUDIO_VOCE' && overlay === 'NONE',
        accent: 'sky',
        onSelect: () => {
          setOverlay('NONE');
          setActiveTab('AUDIO_VOCE');
        },
      },
      {
        id: 'anteprima',
        label: 'Anteprima Spot',
        icon: <Play className="w-4 h-4 shrink-0" />,
        active: isPreviewOpen,
        accent: 'amber',
        onSelect: () => setIsPreviewOpen(true),
      },
    ];

    if (onClose) {
      items.push({
        id: 'chiudi',
        label: 'Chiudi',
        icon: <X className="w-4 h-4 shrink-0" />,
        accent: 'slate',
        onSelect: onClose,
      });
    }

    return items;
  }, [activeTab, overlay, isPreviewOpen, onClose]);

  if (overlay === 'CREATIVE') {
    return (
      <div className="w-full h-full flex flex-col bg-[#232A38] text-slate-100 overflow-hidden">
        <div className="shrink-0 flex items-center justify-between px-4 py-2.5 bg-[#161C27]/95 border-b border-white/12">
          <button
            type="button"
            onClick={() => setOverlay('NONE')}
            className="min-h-[38px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs sm:text-sm font-semibold text-slate-100 inline-flex items-center gap-1.5 border border-white/10 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Torna ad AI Studio</span>
          </button>
          <span className="text-xs font-semibold text-slate-300">Grafica Evento</span>
        </div>
        <div className="flex-1 min-h-0 overflow-hidden">
          <CreativeStudio
            isOpen={true}
            embedded={true}
            onClose={() => setOverlay('NONE')}
            currentUserId={currentUserId}
            currentCity={currentCity}
            onExport={(res) => {
              if (res?.dataUrl) {
                setGraphicUrl(res.dataUrl);
                setActiveTab('VIDEO_EVENTI');
                toast.success('Grafica allegata allo spot.');
                setOverlay('NONE');
              }
            }}
          />
        </div>
      </div>
    );
  }

  if (overlay === 'VIDEO_CREATOR') {
    return (
      <div className="w-full h-full flex flex-col bg-[#232A38] text-slate-100 overflow-hidden">
        <div className="shrink-0 flex items-center justify-between px-4 py-2.5 bg-[#161C27]/95 border-b border-white/12">
          <button
            type="button"
            onClick={() => setOverlay('NONE')}
            className="min-h-[38px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs sm:text-sm font-semibold text-slate-100 inline-flex items-center gap-1.5 border border-white/10 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Torna ad AI Studio</span>
          </button>
          <span className="text-xs font-semibold text-slate-300">Montaggio Video AI</span>
        </div>
        <div className="flex-1 min-h-0 overflow-hidden">
          <VideoCreator
            isOpen={true}
            embedded={true}
            onClose={() => setOverlay('NONE')}
            currentUserId={currentUserId}
            onExport={(res) => {
              if (res?.blobUrl) {
                setVideoUrl(res.blobUrl);
                setVideoName('Video generato AI');
                setActiveTab('VIDEO_EVENTI');
                toast.success('Video pronto in anteprima.');
                setOverlay('NONE');
              }
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full flex flex-col bg-[#232A38] text-slate-100 overflow-hidden">
      <ShowcaseAutoBar
        items={barItems}
        visible={barVisible}
        onReveal={() => setBarVisible(true)}
        onHide={() => setBarVisible(false)}
        ariaLabel="Sezioni AI Studio Unificato"
      />

      <input
        ref={videoInputRef}
        type="file"
        accept="video/*"
        onChange={handleVideoFileChange}
        className="hidden"
      />
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*"
        onChange={handleAudioFileChange}
        className="hidden"
      />

      <div
        onScroll={handleBodyScroll}
        className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y"
      >
        <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-5 pb-20 space-y-5">
          {/* Header minimal con scopo chiaro */}
          <header className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-white truncate">
                AI Studio Unificato
              </h1>
              <p className="text-xs text-slate-300 mt-0.5">
                Crea, regola in anteprima e pubblica lo spot nei banner dell&apos;app.
              </p>
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Chiudi AI Studio"
                className="min-h-[38px] min-w-[38px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </header>

          {/* Switch Interno / Esterno */}
          <section
            aria-label="Destinazione spot"
            className="rounded-2xl bg-white/[0.05] border border-white/12 backdrop-blur-xl p-1.5 grid grid-cols-2 gap-1.5"
          >
            <button
              type="button"
              onClick={() => setDistributionMode('INTERNO')}
              className={`min-h-[42px] rounded-xl px-3 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                distributionMode === 'INTERNO'
                  ? 'bg-emerald-400/20 text-emerald-100 border border-emerald-300/45'
                  : 'bg-transparent text-slate-300 hover:bg-white/[0.06] border border-transparent'
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Interno</span>
            </button>
            <button
              type="button"
              onClick={() => setDistributionMode('ESTERNO')}
              className={`min-h-[42px] rounded-xl px-3 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                distributionMode === 'ESTERNO'
                  ? 'bg-sky-400/20 text-sky-100 border border-sky-300/45'
                  : 'bg-transparent text-slate-300 hover:bg-white/[0.06] border border-transparent'
              }`}
            >
              <Globe className="w-4 h-4 shrink-0" />
              <span>Esterno</span>
            </button>
          </section>

          {/* Sezioni Video & Eventi / Audio & Voce AI */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setActiveTab('VIDEO_EVENTI')}
              className={`min-h-[48px] px-3.5 py-2.5 rounded-2xl border text-left transition-colors cursor-pointer ${
                activeTab === 'VIDEO_EVENTI'
                  ? 'bg-white/[0.12] border-emerald-300/45 text-white'
                  : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.08]'
              }`}
            >
              <div className="flex items-center gap-2 text-sm font-bold">
                <Video className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>Video &amp; Eventi</span>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('AUDIO_VOCE')}
              className={`min-h-[48px] px-3.5 py-2.5 rounded-2xl border text-left transition-colors cursor-pointer ${
                activeTab === 'AUDIO_VOCE'
                  ? 'bg-white/[0.12] border-sky-300/45 text-white'
                  : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.08]'
              }`}
            >
              <div className="flex items-center gap-2 text-sm font-bold">
                <Mic className="w-4 h-4 text-sky-300 shrink-0" />
                <span>Audio &amp; Voce AI</span>
              </div>
            </button>
          </div>

          {/* I 4 comandi principali */}
          <section
            aria-label="Strumenti di creazione"
            className="grid grid-cols-1 sm:grid-cols-2 gap-3"
          >
            <button
              type="button"
              onClick={() => videoInputRef.current?.click()}
              className="min-h-[76px] p-4 rounded-2xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/12 backdrop-blur-xl text-left flex items-center gap-3.5 cursor-pointer transition-colors"
            >
              <div className="w-11 h-11 rounded-xl bg-emerald-400/18 text-emerald-200 flex items-center justify-center shrink-0">
                <Upload className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-white">+ Carica Video</div>
                <div className="text-xs text-slate-300 truncate mt-0.5">
                  {videoName || 'Scegli una clip dal dispositivo'}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => audioInputRef.current?.click()}
              className="min-h-[76px] p-4 rounded-2xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/12 backdrop-blur-xl text-left flex items-center gap-3.5 cursor-pointer transition-colors"
            >
              <div className="w-11 h-11 rounded-xl bg-sky-400/18 text-sky-200 flex items-center justify-center shrink-0">
                <Music className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-white">Aggiungi Brano</div>
                <div className="text-xs text-slate-300 truncate mt-0.5">
                  {audioName || 'Allega musica o sottofondo audio'}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('AUDIO_VOCE');
                setIsVoiceModalOpen(true);
              }}
              className="min-h-[76px] p-4 rounded-2xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/12 backdrop-blur-xl text-left flex items-center gap-3.5 cursor-pointer transition-colors"
            >
              <div className="w-11 h-11 rounded-xl bg-amber-400/18 text-amber-200 flex items-center justify-center shrink-0">
                <Mic className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-white">Voce / Spot AI</div>
                <div className="text-xs text-slate-300 truncate mt-0.5">
                  Genera speakeraggio e spot vocale
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('VIDEO_EVENTI');
                setShowTextPanel((prev) => !prev);
              }}
              className={`min-h-[76px] p-4 rounded-2xl border backdrop-blur-xl text-left flex items-center gap-3.5 cursor-pointer transition-colors ${
                showTextPanel
                  ? 'bg-white/[0.13] border-emerald-300/45'
                  : 'bg-white/[0.06] hover:bg-white/[0.11] border-white/12'
              }`}
            >
              <div className="w-11 h-11 rounded-xl bg-violet-400/18 text-violet-200 flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-white">Testi &amp; Evento</div>
                <div className="text-xs text-slate-300 truncate mt-0.5">
                  Titolo, descrizione e grafica evento
                </div>
              </div>
            </button>
          </section>

          {/* Strumenti contestuali della tab attiva */}
          {activeTab === 'VIDEO_EVENTI' && (
            <section className="rounded-2xl bg-white/[0.05] border border-white/12 backdrop-blur-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setOverlay('VIDEO_CREATOR')}
                  className="min-h-[42px] px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-xs sm:text-sm font-semibold text-white inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <Video className="w-4 h-4 text-emerald-300" />
                  <span>Monta Video AI</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOverlay('CREATIVE')}
                  className="min-h-[42px] px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-xs sm:text-sm font-semibold text-white inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <Palette className="w-4 h-4 text-sky-300" />
                  <span>Crea Grafica Evento</span>
                </button>
              </div>

              {(showTextPanel || spotTitle || eventText || ctaText) && (
                <div className="space-y-3 pt-2 border-t border-white/10">
                  <input
                    type="text"
                    value={spotTitle}
                    onChange={(e) => setSpotTitle(e.target.value)}
                    placeholder="Titolo dello spot o evento"
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#161C27]/85 border border-white/12 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-emerald-300/60"
                  />
                  <textarea
                    value={eventText}
                    onChange={(e) => setEventText(e.target.value)}
                    rows={3}
                    placeholder="Testo dell’annuncio, data o dettagli dell’evento..."
                    className="w-full p-3.5 rounded-xl bg-[#161C27]/85 border border-white/12 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-emerald-300/60 resize-none"
                  />
                  <input
                    type="text"
                    value={ctaText}
                    onChange={(e) => setCtaText(e.target.value)}
                    placeholder="Call to action (es. Scopri in vetrina)"
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#161C27]/85 border border-white/12 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-emerald-300/60"
                  />
                </div>
              )}
            </section>
          )}

          {activeTab === 'AUDIO_VOCE' && (
            <section className="rounded-2xl bg-white/[0.05] border border-white/12 backdrop-blur-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-semibold text-white">Stato traccia audio</div>
                {audioUrl ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-emerald-300 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{audioName || 'Brano allegato'}</span>
                  </span>
                ) : (
                  <span className="text-xs text-slate-400">Nessun brano caricato</span>
                )}
              </div>
              {audioUrl && (
                <audio src={audioUrl} controls className="w-full h-10" />
              )}
              <button
                type="button"
                onClick={() => setIsVoiceModalOpen(true)}
                className="min-h-[42px] px-4 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-300/40 text-sky-100 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Mic className="w-4 h-4" />
                <span>Apri creatore Voce / Spot AI</span>
              </button>
            </section>
          )}

          {/* Riepilogo allegati + pulsante Anteprima Spot */}
          <section className="rounded-2xl bg-white/[0.05] border border-white/12 backdrop-blur-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs sm:text-sm text-slate-200 space-y-0.5 min-w-0">
              <div className="font-semibold text-white truncate">
                {spotTitle.trim() || 'Spot senza titolo'}
              </div>
              <div className="text-xs text-slate-300">
                Modalità: {distributionMode === 'INTERNO' ? 'Interno' : 'Esterno'}
                {videoUrl ? ' · Video pronto' : graphicUrl ? ' · Grafica pronta' : ''}
                {audioUrl ? ' · Audio pronto' : ''}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsPreviewOpen(true)}
              className="min-h-[44px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#09120D] text-sm font-bold inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer transition-colors"
            >
              <Play className="w-4 h-4" />
              <span>Anteprima Spot</span>
            </button>
          </section>
          {/* Spot pubblicati e salvati */}
          {publishedSpots.length > 0 && (
            <section className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 space-y-2.5">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Spot salvati ({publishedSpots.length})
              </div>
              <div className="space-y-2">
                {publishedSpots.slice(0, 6).map((spot) => (
                  <div
                    key={spot.id}
                    className="flex items-center justify-between gap-2.5 p-3 rounded-xl bg-[#161C27]/80 border border-white/10"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">{spot.title}</div>
                      <div className="text-[11px] text-slate-300 truncate">
                        {spot.distributionMode === 'ESTERNO' ? 'Esterno' : 'Banner Interno'}
                        {typeof spot.voiceVolume === 'number' ? ` · Voce ${spot.voiceVolume}%` : ''}
                        {typeof spot.musicVolume === 'number' ? ` · Musica ${spot.musicVolume}%` : ''}
                        {typeof spot.playbackRate === 'number' ? ` · ${spot.playbackRate.toFixed(2)}×` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setSpotTitle(spot.title || '');
                          setEventText(spot.eventText || '');
                          setCtaText(spot.ctaText || '');
                          setDistributionMode(spot.distributionMode === 'ESTERNO' ? 'ESTERNO' : 'INTERNO');
                          setSavedVoiceVol(typeof spot.voiceVolume === 'number' ? spot.voiceVolume : 85);
                          setSavedMusicVol(typeof spot.musicVolume === 'number' ? spot.musicVolume : 55);
                          setSavedRate(typeof spot.playbackRate === 'number' ? spot.playbackRate : 1);
                          if (spot.mediaType === 'video' && spot.mediaUrl) setVideoUrl(spot.mediaUrl);
                          else if (spot.mediaType === 'image' && spot.mediaUrl) setGraphicUrl(spot.mediaUrl);
                          else if (spot.mediaType === 'audio' && spot.mediaUrl) setAudioUrl(spot.mediaUrl);
                          setIsPreviewOpen(true);
                        }}
                        className="min-h-[34px] px-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white border border-white/12 cursor-pointer"
                      >
                        Apri
                      </button>
                      {onRemoveSpot && (
                        <button
                          type="button"
                          onClick={() => onRemoveSpot(spot.id)}
                          aria-label={`Rimuovi ${spot.title}`}
                          className="min-h-[34px] px-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-xs font-semibold text-rose-200 border border-rose-400/25 cursor-pointer"
                        >
                          Rimuovi
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>

      <VoiceAdCreatorModal
        isOpen={isVoiceModalOpen}
        onClose={() => setIsVoiceModalOpen(false)}
        defaultCity={currentCity}
        defaultSellerName={defaultSellerName}
      />

      <SpotPreviewModal
        isOpen={isPreviewOpen}
        onClose={() => setIsPreviewOpen(false)}
        title={spotTitle}
        mediaUrl={previewMedia.url}
        mediaType={previewMedia.type}
        distributionMode={distributionMode}
        audioTrackUrl={audioUrl}
        audioTrackName={audioName}
        eventText={eventText}
        ctaText={ctaText}
        initialVoiceVolume={savedVoiceVol}
        initialMusicVolume={savedMusicVol}
        initialPlaybackRate={savedRate}
        onPublish={onPublishSpot}
      />
    </div>
  );
}
