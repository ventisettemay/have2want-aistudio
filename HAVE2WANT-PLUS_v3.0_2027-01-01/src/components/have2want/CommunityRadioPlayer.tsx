import React, { useState, useEffect, useRef } from 'react';
import {
  Radio,
  Play,
  Pause,
  SkipForward,
  Volume2,
  VolumeX,
  ChevronDown,
  ChevronUp,
  PlusCircle,
  ExternalLink,
  Sparkles,
} from 'lucide-react';
import {
  VoiceAd,
  getCommunityRadioPlaylist,
  VoiceAdSynthesizer,
} from '@/lib/voiceAdService';
import VoiceAdCreatorModal from './VoiceAdCreatorModal';

export const SpotAudioPlayer: React.FC = () => {
  const [playlist, setPlaylist] = useState<VoiceAd[]>(() => getCommunityRadioPlaylist());
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(true);
  const [isVisible, setIsVisible] = useState(false);
  const [showCreatorModal, setShowCreatorModal] = useState(false);

  const synthesizerRef = useRef<VoiceAdSynthesizer | null>(null);

  useEffect(() => {
    synthesizerRef.current = new VoiceAdSynthesizer();
    setPlaylist(getCommunityRadioPlaylist());

    const handleOpenRadio = () => {
      setPlaylist(getCommunityRadioPlaylist());
      setIsVisible(true);
      setIsCollapsed(false);
    };
    const handleToggleRadio = () => {
      setPlaylist(getCommunityRadioPlaylist());
      setIsVisible((prev) => !prev);
    };
    window.addEventListener('h2w:open-radio', handleOpenRadio);
    window.addEventListener('h2w:toggle-radio', handleToggleRadio);

    return () => {
      window.removeEventListener('h2w:open-radio', handleOpenRadio);
      window.removeEventListener('h2w:toggle-radio', handleToggleRadio);
      if (synthesizerRef.current) {
        synthesizerRef.current.stop();
      }
    };
  }, []);

  const currentItem = playlist[currentIndex] || playlist[0];

  const playCurrentAd = async () => {
    if (!currentItem || isMuted) return;
    try {
      if (!synthesizerRef.current) synthesizerRef.current = new VoiceAdSynthesizer();
      setIsPlaying(true);
      await synthesizerRef.current.speakPreview(
        currentItem.script,
        currentItem.tone,
        currentItem.bgMusic,
        () => {
          // Passaggio automatico al prossimo spot audio con breve pausa
          setTimeout(() => {
            setCurrentIndex((prev) => (prev + 1) % playlist.length);
          }, 3500);
        }
      );
    } catch {
      setIsPlaying(false);
    }
  };

  const handleTogglePlay = () => {
    if (isPlaying) {
      if (synthesizerRef.current) synthesizerRef.current.stop();
      setIsPlaying(false);
    } else {
      playCurrentAd();
    }
  };

  const handleNext = () => {
    if (synthesizerRef.current) synthesizerRef.current.stop();
    setCurrentIndex((prev) => (prev + 1) % playlist.length);
  };

  const handleHide = () => {
    if (synthesizerRef.current) synthesizerRef.current.stop();
    setIsPlaying(false);
    setIsVisible(false);
  };

  // Quando cambia l'indice e stava suonando, riproduci il nuovo
  useEffect(() => {
    if (isPlaying && currentItem) {
      playCurrentAd();
    }
  }, [currentIndex]);

  if (!currentItem) return null;

  return (
    <>
      {isVisible && (
      <div className="fixed bottom-16 right-3 sm:right-6 z-40 max-w-sm w-[calc(100vw-24px)] sm:w-80 transition-all duration-300">
        {isCollapsed ? (
          // Pillola mini-player Spot Audio discreta e non invasiva
          <div className="bg-zinc-950/90 backdrop-blur-md border border-zinc-800 shadow-xl rounded-full px-3 py-2 flex items-center justify-between gap-2.5 text-xs text-white">
            <button
              type="button"
              onClick={() => setIsCollapsed(false)}
              className="flex items-center gap-2 text-left flex-1 min-w-0 cursor-pointer"
            >
              <div className="w-2.5 h-2.5 rounded-full bg-[#00ff66] animate-pulse shrink-0" />
              <div className="min-w-0">
                <div className="text-[10px] uppercase font-bold text-emerald-400 tracking-wider">Spot Audio</div>
                <div className="text-[11px] font-bold truncate text-zinc-200">{currentItem.title}</div>
              </div>
            </button>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleTogglePlay}
                aria-label={isPlaying ? 'Pausa Spot Audio' : 'Play Spot Audio'}
                className="w-7 h-7 rounded-full bg-[#00ff66] hover:bg-[#00e65c] text-black flex items-center justify-center transition-colors cursor-pointer"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={() => setIsCollapsed(false)}
                aria-label="Espandi Spot Audio"
                className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              >
                <ChevronUp className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleHide}
                aria-label="Chiudi Spot Audio"
                className="p-1 text-zinc-400 hover:text-rose-400 cursor-pointer text-xs font-bold leading-none"
              >
                ×
              </button>
            </div>
          </div>
        ) : (
          // Scheda Spot Audio espansa con dettagli e chiamata all'azione
          <div className="bg-zinc-950/95 backdrop-blur-lg border border-zinc-800 shadow-2xl rounded-2xl p-3.5 text-xs text-white space-y-2.5">
            {/* Top header Spot Audio */}
            <div className="flex items-center justify-between pb-1 border-b border-zinc-800/80">
              <div className="flex items-center gap-2">
                <Radio className="w-4 h-4 text-[#00ff66] animate-pulse" />
                <span className="text-[11px] font-black uppercase tracking-wider text-emerald-400">
                  Spot Audio · In Onda
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setIsCollapsed(true)}
                  aria-label="Riduci Spot Audio"
                  className="p-1 text-zinc-400 hover:text-white cursor-pointer"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleHide}
                  aria-label="Chiudi Spot Audio"
                  className="p-1 text-zinc-400 hover:text-rose-400 cursor-pointer text-xs font-bold leading-none"
                >
                  ×
                </button>
              </div>
            </div>

            {/* Dettagli elemento in onda */}
            <div className="p-2.5 bg-zinc-900/80 rounded-xl border border-zinc-800 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[9px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 font-bold uppercase">
                  {currentItem.categoryLabel}
                </span>
                <span className="text-[9px] text-zinc-400">
                  {currentItem.city ? `${currentItem.city} · ` : ''}
                  {currentItem.merchantOrSellerName}
                </span>
              </div>

              <div className="font-bold text-[12px] text-white line-clamp-1">{currentItem.title}</div>
              <p className="text-[11px] text-zinc-300 line-clamp-2 leading-relaxed italic">
                &ldquo;{currentItem.script}&rdquo;
              </p>
            </div>

            {/* Controlli playback */}
            <div className="flex items-center justify-between pt-0.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  className="px-3 py-1.5 rounded-lg bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{isPlaying ? 'Pausa' : 'Ascolta'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  aria-label="Prossimo Spot"
                  className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 cursor-pointer"
                  title="Prossimo spot"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setIsMuted((m) => !m)}
                  className="p-1.5 text-zinc-400 hover:text-white cursor-pointer"
                  title={isMuted ? 'Riattiva audio' : 'Muto'}
                >
                  {isMuted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreatorModal(true)}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-950/50 border border-emerald-500/40 text-emerald-300 hover:text-white font-bold text-[10px] flex items-center gap-1 cursor-pointer"
                >
                  <PlusCircle className="w-3 h-3 text-[#00ff66]" />
                  <span>Crea il tuo Spot</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      )}

      {showCreatorModal && (
        <VoiceAdCreatorModal
          isOpen={showCreatorModal}
          onClose={() => {
            setShowCreatorModal(false);
            setPlaylist(getCommunityRadioPlaylist());
          }}
        />
      )}
    </>
  );
};

export const CommunityRadioPlayer = SpotAudioPlayer;
export default SpotAudioPlayer;
