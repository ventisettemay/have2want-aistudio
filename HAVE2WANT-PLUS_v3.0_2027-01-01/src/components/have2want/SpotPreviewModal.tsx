import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Download,
  Send,
  Volume2,
  Music,
  Gauge,
  Globe,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';

export interface SpotPublishSettings {
  title: string;
  distributionMode: 'INTERNO' | 'ESTERNO';
  mediaUrl: string;
  mediaType: 'video' | 'audio' | 'image' | 'none';
  audioTrackName?: string;
  eventText?: string;
  ctaText?: string;
  voiceVolume: number;
  musicVolume: number;
  playbackRate: number;
}

interface SpotPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  mediaUrl?: string;
  mediaType: 'video' | 'audio' | 'image' | 'none';
  distributionMode: 'INTERNO' | 'ESTERNO';
  audioTrackUrl?: string;
  audioTrackName?: string;
  eventText?: string;
  ctaText?: string;
  initialVoiceVolume?: number;
  initialMusicVolume?: number;
  initialPlaybackRate?: number;
  onPublish: (settings: SpotPublishSettings) => void;
}

function safeDownloadFilename(raw: string, ext: string): string {
  const cleaned = (raw || 'spot_h2w')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return `${cleaned || 'spot_h2w'}.${ext}`;
}

function renderSpotCardPngDataUrl(params: {
  title: string;
  distributionMode: 'INTERNO' | 'ESTERNO';
  eventText: string;
  ctaText: string;
  audioTrackName: string;
}): string | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1080;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const grad = ctx.createLinearGradient(0, 0, 1080, 1080);
    grad.addColorStop(0, '#232A38');
    grad.addColorStop(0.55, '#19202D');
    grad.addColorStop(1, '#0F1520');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1080, 1080);

    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 4;
    ctx.strokeRect(56, 56, 968, 968);

    ctx.fillStyle = params.distributionMode === 'INTERNO' ? '#6EE7B7' : '#7DD3FC';
    ctx.font = '700 28px sans-serif';
    ctx.fillText(
      params.distributionMode === 'INTERNO' ? 'CIRCUITO INTERNO' : 'DIFFUSIONE ESTERNA',
      104,
      146
    );

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 64px sans-serif';
    const titleWords = (params.title || 'Spot AI Studio').split(/\s+/);
    let line = '';
    let y = 260;
    for (const word of titleWords) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > 872 && line) {
        ctx.fillText(line, 104, y);
        line = word;
        y += 78;
      } else {
        line = test;
      }
    }
    if (line) {
      ctx.fillText(line, 104, y);
      y += 96;
    }

    if (params.eventText.trim()) {
      ctx.fillStyle = '#CBD5E1';
      ctx.font = '400 38px sans-serif';
      const bodyWords = params.eventText.trim().split(/\s+/);
      let bodyLine = '';
      for (const word of bodyWords) {
        const test = bodyLine ? `${bodyLine} ${word}` : word;
        if (ctx.measureText(test).width > 872 && bodyLine) {
          if (y > 760) break;
          ctx.fillText(bodyLine, 104, y);
          bodyLine = word;
          y += 54;
        } else {
          bodyLine = test;
        }
      }
      if (bodyLine && y <= 760) {
        ctx.fillText(bodyLine, 104, y);
      }
    }

    if (params.ctaText.trim()) {
      ctx.fillStyle = '#10B981';
      ctx.fillRect(104, 836, 560, 88);
      ctx.fillStyle = '#07110C';
      ctx.font = '700 34px sans-serif';
      ctx.fillText(params.ctaText.trim().slice(0, 32), 140, 892);
    }

    if (params.audioTrackName) {
      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 26px sans-serif';
      ctx.fillText(`Audio: ${params.audioTrackName.slice(0, 44)}`, 104, 972);
    }

    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

export default function SpotPreviewModal({
  isOpen,
  onClose,
  title,
  mediaUrl = '',
  mediaType,
  distributionMode,
  audioTrackUrl = '',
  audioTrackName = '',
  eventText = '',
  ctaText = '',
  initialVoiceVolume = 85,
  initialMusicVolume = 55,
  initialPlaybackRate = 1,
  onPublish,
}: SpotPreviewModalProps) {
  const [voiceVolume, setVoiceVolume] = useState(initialVoiceVolume);
  const [musicVolume, setMusicVolume] = useState(initialMusicVolume);
  const [playbackRate, setPlaybackRate] = useState(initialPlaybackRate);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setVoiceVolume(initialVoiceVolume);
    setMusicVolume(initialMusicVolume);
    setPlaybackRate(initialPlaybackRate);
  }, [isOpen, initialVoiceVolume, initialMusicVolume, initialPlaybackRate]);

  useEffect(() => {
    if (!isOpen) return;
    if (videoRef.current) {
      videoRef.current.volume = Math.max(0, Math.min(1, voiceVolume / 100));
      videoRef.current.playbackRate = playbackRate;
    }
    if (audioRef.current) {
      audioRef.current.volume = Math.max(0, Math.min(1, musicVolume / 100));
      audioRef.current.playbackRate = playbackRate;
    }
  }, [isOpen, voiceVolume, musicVolume, playbackRate, mediaUrl, audioTrackUrl]);

  if (!isOpen) return null;

  const effectiveTitle = title.trim() || 'Spot AI Studio';
  const effectiveAudioUrl = mediaType === 'audio' ? audioTrackUrl || mediaUrl : audioTrackUrl;

  const handlePublish = () => {
    onPublish({
      title: effectiveTitle,
      distributionMode,
      mediaUrl: mediaUrl || effectiveAudioUrl || '',
      mediaType,
      audioTrackName: audioTrackName || undefined,
      eventText: eventText.trim() || undefined,
      ctaText: ctaText.trim() || undefined,
      voiceVolume,
      musicVolume,
      playbackRate,
    });
    toast.success(
      distributionMode === 'INTERNO'
        ? 'Spot pubblicato e collegato ai banner interni.'
        : 'Spot salvato e pronto per diffusione esterna.'
    );
    onClose();
  };

  const handleDownload = () => {
    const downloadableUrl = mediaUrl || effectiveAudioUrl;
    if (downloadableUrl) {
      const ext =
        mediaType === 'video'
          ? 'mp4'
          : mediaType === 'image'
            ? 'png'
            : 'mp3';
      const anchor = document.createElement('a');
      anchor.href = downloadableUrl;
      anchor.download = safeDownloadFilename(effectiveTitle, ext);
      anchor.rel = 'noopener noreferrer';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      toast.success('Download avviato.');
      return;
    }

    const cardPng = renderSpotCardPngDataUrl({
      title: effectiveTitle,
      distributionMode,
      eventText,
      ctaText,
      audioTrackName,
    });
    if (cardPng) {
      const anchor = document.createElement('a');
      anchor.href = cardPng;
      anchor.download = safeDownloadFilename(effectiveTitle, 'png');
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      toast.success('Grafica spot PNG scaricata.');
      return;
    }

    toast.error('Impossibile generare il file spot.');
  };

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="spot-preview-modal-title"
      data-no-swipe="true"
    >
      <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto overscroll-y-contain rounded-3xl bg-[#1D2432]/95 border border-white/15 backdrop-blur-xl text-slate-100 shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-4 py-3 bg-[#1D2432]/95 backdrop-blur-xl border-b border-white/10">
          <div className="min-w-0">
            <h2
              id="spot-preview-modal-title"
              className="text-sm sm:text-base font-bold text-white truncate"
            >
              Anteprima Spot
            </h2>
            <p className="text-xs text-slate-300 flex items-center gap-1.5 mt-0.5 truncate">
              {distributionMode === 'INTERNO' ? (
                <>
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  <span>Circuito Interno</span>
                </>
              ) : (
                <>
                  <Globe className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                  <span>Diffusione Esterna</span>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi anteprima spot"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-white/5 hover:bg-white/12 border border-white/10 text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-5">
          {/* Anteprima media */}
          <div className="rounded-2xl overflow-hidden bg-[#151B26] border border-white/12">
            {mediaType === 'video' && mediaUrl ? (
              <video
                ref={videoRef}
                src={mediaUrl}
                controls
                playsInline
                className="w-full max-h-64 bg-black object-contain"
              />
            ) : mediaType === 'image' && mediaUrl ? (
              <div className="relative">
                <img
                  src={mediaUrl}
                  alt={effectiveTitle}
                  className="w-full max-h-64 object-cover"
                />
                {(eventText.trim() || ctaText.trim()) && (
                  <div className="p-3.5 bg-gradient-to-t from-[#151B26] via-[#151B26]/90 to-transparent">
                    <div className="text-sm font-bold text-white">{effectiveTitle}</div>
                    {eventText.trim() && (
                      <p className="text-xs text-slate-200 mt-1 leading-relaxed">{eventText.trim()}</p>
                    )}
                    {ctaText.trim() && (
                      <p className="text-xs font-semibold text-emerald-300 mt-1.5">{ctaText.trim()}</p>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="p-5 sm:p-6 bg-gradient-to-br from-[#232A38] via-[#1D2432] to-[#141923] space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-sky-400/15 border border-sky-300/25 text-sky-200 flex items-center justify-center">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div className="text-base font-bold text-white">{effectiveTitle}</div>
                {eventText.trim() ? (
                  <p className="text-xs sm:text-sm text-slate-200 leading-relaxed whitespace-pre-line">
                    {eventText.trim()}
                  </p>
                ) : (
                  <p className="text-xs text-slate-400">
                    Aggiungi un video, una grafica o un testo evento per completare lo spot.
                  </p>
                )}
                {ctaText.trim() && (
                  <div className="pt-1 text-xs font-semibold text-emerald-300">{ctaText.trim()}</div>
                )}
              </div>
            )}

            {effectiveAudioUrl && (
              <div className="p-3 border-t border-white/10 bg-white/[0.03] space-y-1.5">
                <div className="flex items-center gap-2 text-xs text-slate-200">
                  <Music className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                  <span className="truncate font-medium">
                    {audioTrackName || 'Traccia audio allegata'}
                  </span>
                </div>
                <audio
                  ref={audioRef}
                  src={effectiveAudioUrl}
                  controls
                  className="w-full h-9"
                />
              </div>
            )}
          </div>

          {/* 3 slider reali */}
          <div className="space-y-4 rounded-2xl bg-white/[0.04] border border-white/10 p-4">
            <label className="block space-y-1.5">
              <div className="flex items-center justify-between text-xs sm:text-sm">
                <span className="inline-flex items-center gap-2 font-medium text-slate-100">
                  <Volume2 className="w-4 h-4 text-emerald-300" />
                  <span>Volume Voce</span>
                </span>
                <span className="font-mono text-xs text-emerald-200">{voiceVolume}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={voiceVolume}
                onChange={(e) => setVoiceVolume(Number(e.target.value))}
                className="w-full accent-emerald-400 cursor-pointer"
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex items-center justify-between text-xs sm:text-sm">
                <span className="inline-flex items-center gap-2 font-medium text-slate-100">
                  <Music className="w-4 h-4 text-sky-300" />
                  <span>Volume Musica</span>
                </span>
                <span className="font-mono text-xs text-sky-200">{musicVolume}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={musicVolume}
                onChange={(e) => setMusicVolume(Number(e.target.value))}
                className="w-full accent-sky-400 cursor-pointer"
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex items-center justify-between text-xs sm:text-sm">
                <span className="inline-flex items-center gap-2 font-medium text-slate-100">
                  <Gauge className="w-4 h-4 text-amber-300" />
                  <span>Velocità / Ritmo</span>
                </span>
                <span className="font-mono text-xs text-amber-200">
                  {playbackRate.toFixed(2)}×
                </span>
              </div>
              <input
                type="range"
                min={0.75}
                max={1.5}
                step={0.05}
                value={playbackRate}
                onChange={(e) => setPlaybackRate(Number(e.target.value))}
                className="w-full accent-amber-400 cursor-pointer"
              />
            </label>
          </div>

          {/* Azioni Pubblica / Scarica */}
          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleDownload}
              className="min-h-[42px] px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-slate-100 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>Scarica</span>
            </button>
            <button
              type="button"
              onClick={handlePublish}
              className="min-h-[42px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#09120D] text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Send className="w-4 h-4" />
              <span>Pubblica</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
