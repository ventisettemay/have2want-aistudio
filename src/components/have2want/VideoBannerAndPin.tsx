import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Play, Pause, Volume2, VolumeX, Maximize2, Minimize2, Video, Music, ExternalLink } from 'lucide-react';
import {
  publishSyncMessage,
  subscribeSyncMessages,
  resolveCreatorMediaSource,
} from '@/lib/freeServicesConfig';

export interface VideoBannerAndPinProps {
  mode?: 'PIN' | 'BANNER';
  adId?: string;
  title: string;
  subtitle?: string;
  videoUrl?: string;
  posterUrl?: string;
  badgeText?: string;
  mediaKindHint?: 'VIDEO' | 'MUSIC_VIDEO' | 'AUDIO';
  onActivate?: () => void;
  onTimeUpdateSec?: (currentTimeSec: number, durationSec: number) => void;
  onPlayStateChange?: (playing: boolean) => void;
}

export default function VideoBannerAndPin({
  mode = 'BANNER',
  adId = 'h2w_video_ad',
  title,
  subtitle,
  videoUrl,
  posterUrl,
  badgeText = 'Spot Media',
  mediaKindHint,
  onActivate,
  onTimeUpdateSec,
  onPlayStateChange,
}: VideoBannerAndPinProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [pinPlayerOpen, setPinPlayerOpen] = useState(false);
  const [lastTriggeredAt, setLastTriggeredAt] = useState<number | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const resolvedMedia = resolveCreatorMediaSource(videoUrl);
  const isAudioStream =
    mediaKindHint === 'AUDIO' ||
    resolvedMedia?.kind === 'direct_audio' ||
    resolvedMedia?.mediaType === 'audio';

  useEffect(() => {
    const unsub = subscribeSyncMessages<{ adId?: string; title?: string; timestamp?: number }>((msg) => {
      if (msg.type === 'VIDEO_AD_TRIGGERED' && msg.payload?.adId === adId) {
        setLastTriggeredAt(msg.timestamp);
      }
    });
    return () => unsub();
  }, [adId]);

  const togglePlay = useCallback(() => {
    const el = isAudioStream ? audioRef.current : videoRef.current;
    if (el) {
      if (el.paused) {
        el.play().catch(() => {});
        setIsPlaying(true);
        onPlayStateChange?.(true);
      } else {
        el.pause();
        setIsPlaying(false);
        onPlayStateChange?.(false);
      }
    } else {
      setIsPlaying((prev) => {
        const next = !prev;
        onPlayStateChange?.(next);
        return next;
      });
    }

    if (mode === 'PIN') {
      setPinPlayerOpen((prev) => !prev);
    }

    publishSyncMessage('VIDEO_AD_TRIGGERED', {
      adId,
      title,
      mode,
    });
    if (onActivate) onActivate();
  }, [adId, isAudioStream, mode, onActivate, onPlayStateChange, title]);

  const toggleMute = useCallback(() => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (videoRef.current) videoRef.current.muted = nextMuted;
    if (audioRef.current) audioRef.current.muted = nextMuted;
  }, [isMuted]);

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!isExpanded && el && typeof el.requestFullscreen === 'function') {
      el.requestFullscreen().catch(() => {});
    } else if (
      isExpanded &&
      typeof document !== 'undefined' &&
      document.fullscreenElement &&
      typeof document.exitFullscreen === 'function'
    ) {
      document.exitFullscreen().catch(() => {});
    }
    setIsExpanded((prev) => !prev);
  }, [isExpanded]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const key = e.key.toLowerCase();
    if (e.code === 'Space' || key === ' ') {
      e.preventDefault();
      togglePlay();
    } else if (key === 'm') {
      e.preventDefault();
      toggleMute();
    } else if (key === 'f') {
      e.preventDefault();
      toggleFullscreen();
    } else if (e.key === 'Escape' && isExpanded) {
      e.preventDefault();
      setIsExpanded(false);
    }
  };

  if (mode === 'PIN') {
    return (
      <div
        ref={containerRef}
        className="w-full rounded-2xl bg-zinc-900 border border-amber-400/50 text-white overflow-hidden"
      >
        <div
          tabIndex={0}
          onKeyDown={handleKeyDown}
          onClick={togglePlay}
          role="button"
          aria-label={`Apri spillo media: ${title}`}
          className="w-full p-3 hover:bg-zinc-800/70 flex items-center justify-between gap-3 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center shrink-0 text-amber-300">
              {isAudioStream ? <Music className="w-5 h-5" /> : <Video className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-amber-300">
                {badgeText} · {isAudioStream ? 'Spillo Audio' : 'Spillo Video'}
              </div>
              <div className="text-sm font-black text-white break-words">{title}</div>
              {subtitle && <div className="text-xs text-zinc-400 truncate">{subtitle}</div>}
            </div>
          </div>
          <span className="px-3 py-2 rounded-xl bg-amber-400 text-black text-xs font-black shrink-0 flex items-center gap-1">
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isPlaying ? 'Pausa' : isAudioStream ? 'Ascolta' : 'Guarda'}</span>
          </span>
        </div>

        {pinPlayerOpen && resolvedMedia && (
          <div className="p-3 border-t border-zinc-800 bg-black/80">
            {isAudioStream ? (
              <audio
                ref={audioRef}
                src={resolvedMedia.url}
                controls
                autoPlay
                muted={isMuted}
                className="w-full"
                onPlay={() => {
                  setIsPlaying(true);
                  onPlayStateChange?.(true);
                }}
                onPause={() => {
                  setIsPlaying(false);
                  onPlayStateChange?.(false);
                }}
                onTimeUpdate={(e) => {
                  const a = e.currentTarget;
                  onTimeUpdateSec?.(a.currentTime || 0, a.duration || 0);
                }}
              />
            ) : resolvedMedia.isEmbed ? (
              <iframe
                src={resolvedMedia.url}
                title={title}
                className="w-full aspect-video rounded-xl border-0"
                allowFullScreen
              />
            ) : (
              <video
                ref={videoRef}
                src={resolvedMedia.url}
                poster={posterUrl}
                controls
                autoPlay
                playsInline
                muted={isMuted}
                className="w-full aspect-video rounded-xl object-contain bg-black"
                onPlay={() => {
                  setIsPlaying(true);
                  onPlayStateChange?.(true);
                }}
                onPause={() => {
                  setIsPlaying(false);
                  onPlayStateChange?.(false);
                }}
                onTimeUpdate={(e) => {
                  const v = e.currentTarget;
                  onTimeUpdateSec?.(v.currentTime || 0, v.duration || 0);
                }}
              />
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      aria-label={`Player media: ${title}`}
      className={`w-full rounded-2xl overflow-hidden border border-amber-400/45 bg-zinc-950 text-white transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
        isExpanded ? 'fixed inset-4 z-50 flex flex-col' : ''
      }`}
    >
      <div className="relative w-full bg-zinc-950 aspect-video flex items-center justify-center overflow-hidden">
        {resolvedMedia && resolvedMedia.isEmbed ? (
          <iframe
            src={resolvedMedia.url}
            title={title}
            className="w-full h-full border-0"
            allowFullScreen
          />
        ) : resolvedMedia && isAudioStream ? (
          <div className="w-full h-full bg-gradient-to-br from-emerald-950/70 via-zinc-900 to-cyan-950/70 flex flex-col items-center justify-center p-4 gap-3">
            {posterUrl ? (
              <img
                src={posterUrl}
                alt={title}
                referrerPolicy="no-referrer"
                className="w-24 h-24 rounded-2xl object-cover border border-emerald-400/40 shadow-lg"
              />
            ) : (
              <div className="w-20 h-20 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center">
                <Music className="w-9 h-9 text-emerald-300" />
              </div>
            )}
            <audio
              ref={audioRef}
              src={resolvedMedia.url}
              controls
              muted={isMuted}
              className="w-full max-w-md"
              onPlay={() => {
                setIsPlaying(true);
                onPlayStateChange?.(true);
              }}
              onPause={() => {
                setIsPlaying(false);
                onPlayStateChange?.(false);
              }}
              onTimeUpdate={(e) => {
                const a = e.currentTarget;
                onTimeUpdateSec?.(a.currentTime || 0, a.duration || 0);
              }}
            />
          </div>
        ) : resolvedMedia &&
          (resolvedMedia.kind === 'direct_video' ||
            resolvedMedia.kind === 'object_url' ||
            resolvedMedia.kind === 'external_url') ? (
          <video
            ref={videoRef}
            src={resolvedMedia.url}
            poster={posterUrl}
            muted={isMuted}
            playsInline
            controls
            className="w-full h-full object-contain bg-zinc-950"
            onPlay={() => {
              setIsPlaying(true);
              onPlayStateChange?.(true);
            }}
            onPause={() => {
              setIsPlaying(false);
              onPlayStateChange?.(false);
            }}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              onTimeUpdateSec?.(v.currentTime || 0, v.duration || 0);
            }}
          />
        ) : posterUrl ? (
          <img
            src={posterUrl}
            alt={title}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-zinc-900 via-amber-950/35 to-slate-900 flex flex-col items-center justify-center p-4 text-center gap-2">
            {isAudioStream ? (
              <Music className="w-8 h-8 text-emerald-400" />
            ) : (
              <Video className="w-8 h-8 text-amber-400" />
            )}
            <div className="text-sm font-black text-white">{title}</div>
            {subtitle && <div className="text-xs text-zinc-300">{subtitle}</div>}
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-3 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-amber-300">
              {badgeText} {lastTriggeredAt ? '· Sincronizzato' : ''}
            </div>
            <div className="text-xs sm:text-sm font-black text-white break-words">{title}</div>
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={togglePlay}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-black flex items-center gap-1 cursor-pointer"
              aria-label={isPlaying ? 'Metti in pausa' : 'Riproduci'}
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isPlaying ? 'Pausa' : 'Play'}</span>
            </button>
            <button
              type="button"
              onClick={toggleMute}
              className="min-h-[36px] min-w-[36px] p-2 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 text-white border border-zinc-700 cursor-pointer flex items-center justify-center"
              aria-label={isMuted ? 'Attiva audio' : 'Disattiva audio'}
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="min-h-[36px] min-w-[36px] p-2 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 text-white border border-zinc-700 cursor-pointer flex items-center justify-center"
              aria-label={isExpanded ? 'Riduci schermo' : 'Schermo intero'}
            >
              {isExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            {resolvedMedia && resolvedMedia.kind === 'external_url' && (
              <a
                href={resolvedMedia.url}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[36px] min-w-[36px] p-2 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 text-amber-300 border border-zinc-700 flex items-center justify-center"
                aria-label="Apri media esterno"
              >
                <ExternalLink className="w-4 h-4" />
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
