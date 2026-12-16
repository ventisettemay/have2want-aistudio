import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Music,
  Video,
  Play,
  Pause,
  SkipForward,
  Volume2,
  Plus,
  Upload,
  Sparkles,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { resolveCreatorMediaSource, publishSyncMessage } from '@/lib/freeServicesConfig';
import {
  publishDefiancePostToCloud,
  subscribeToCloudDefiancePosts,
} from '@/lib/firestoreService';
import VideoBannerAndPin from './VideoBannerAndPin';
import DisappearingAdBanner from './DisappearingAdBanner';
import PageHeader from './PageHeader';

export type CreatorPlacementTarget = 'PIN' | 'BANNER' | 'CREATOR_SPACE';

type PulseSection = 'VIDEO' | 'MUSICA';

interface DefiancePulseHubProps {
  isOpen: boolean;
  onClose?: () => void;
  currentCountryCode?: string;
  initialSection?: PulseSection | string;
  externalCreatorVideos?: Array<{
    id: string;
    title: string;
    mediaUrl: string;
    creator?: string;
    category?: string;
  }>;
  onOpenVideoCreator?: () => void;
  onPublishCreatorPromo?: (promo: {
    id: string;
    title: string;
    mediaUrl: string;
    placement: CreatorPlacementTarget;
  }) => void;
  embedded?: boolean;
}

interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  genre: string;
  baseFreq: number;
  chordFreqs: number[];
  durationSec: number;
  audioUrl?: string;
}

interface VideoReelItem {
  id: string;
  title: string;
  creator: string;
  category: string;
  accentHex: string;
  durationSec: number;
  description: string;
  videoUrl?: string;
  placement?: CreatorPlacementTarget;
}

const INITIAL_MUSIC_TRACKS: MusicTrack[] = [
  {
    id: 'trk_1',
    title: 'Orbital Meridian 432',
    artist: 'Studio Pulse Collective',
    genre: 'Ambient Synth',
    baseFreq: 216,
    chordFreqs: [216, 270, 324],
    durationSec: 185,
  },
  {
    id: 'trk_2',
    title: 'Pioneer Horizon',
    artist: 'Territorio Wave',
    genre: 'Electronic Chill',
    baseFreq: 261.63,
    chordFreqs: [261.63, 329.63, 392.0],
    durationSec: 210,
  },
  {
    id: 'trk_3',
    title: 'Solstice Drift',
    artist: 'Atelier Sonoro',
    genre: 'Lo-Fi Beats',
    baseFreq: 196.0,
    chordFreqs: [196.0, 246.94, 293.66],
    durationSec: 164,
  },
];

const INITIAL_VIDEO_REELS: VideoReelItem[] = [
  {
    id: 'vid_1',
    title: 'Artigiani del Legno & Rigenerazione',
    creator: '@bottega_storica',
    category: 'Video',
    accentHex: '#00ff66',
    durationSec: 45,
    description: 'Mini-documentario sul restauro e lo scambio locale.',
    placement: 'CREATOR_SPACE',
  },
  {
    id: 'vid_2',
    title: 'Sessione Live Synth & Percussioni',
    creator: '@defiance_sound',
    category: 'Live Clip',
    accentHex: '#f43f5e',
    durationSec: 60,
    description: 'Showcase indipendente dal territorio.',
    placement: 'CREATOR_SPACE',
  },
  {
    id: 'vid_3',
    title: 'Tour Urbano 3D & Vetrine Locali',
    creator: '@urban_pulse',
    category: 'Showcase',
    accentHex: '#38bdf8',
    durationSec: 38,
    description: 'Presentazione interattiva di botteghe locali.',
    placement: 'PIN',
  },
];

function normalizeSection(raw?: string): PulseSection {
  return String(raw || '').toUpperCase() === 'MUSICA' ? 'MUSICA' : 'VIDEO';
}

export default function DefiancePulseHub({
  isOpen,
  onClose,
  initialSection = 'VIDEO',
  externalCreatorVideos = [],
  onOpenVideoCreator,
  onPublishCreatorPromo,
  embedded = false,
}: DefiancePulseHubProps) {
  const [section, setSection] = useState<PulseSection>(() => normalizeSection(initialSection));
  const [showPublishComposer, setShowPublishComposer] = useState(false);

  // Cloud Firestore posts (split strictly by kind: Video vs Musica)
  const [cloudVideos, setCloudVideos] = useState<VideoReelItem[]>([]);
  const [cloudTracks, setCloudTracks] = useState<MusicTrack[]>([]);

  // Composer state (Video)
  const [newVideoTitle, setNewVideoTitle] = useState('');
  const [remoteMediaUrl, setRemoteMediaUrl] = useState('');
  const [localMediaFile, setLocalMediaFile] = useState<File | null>(null);
  const [placementTarget, setPlacementTarget] = useState<CreatorPlacementTarget>('CREATOR_SPACE');
  const createdObjectUrlsRef = useRef<string[]>([]);

  // Musica state
  const [localTracks, setLocalTracks] = useState<MusicTrack[]>(INITIAL_MUSIC_TRACKS);
  const [activeTrackIdx, setActiveTrackIdx] = useState(0);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [audioProgressSec, setAudioProgressSec] = useState(0);
  const [volume, setVolume] = useState(0.35);
  const [newTrackTitle, setNewTrackTitle] = useState('');
  const [newTrackArtist, setNewTrackArtist] = useState('');

  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const oscNodesRef = useRef<OscillatorNode[]>([]);

  // Video state
  const [localVideos, setLocalVideos] = useState<VideoReelItem[]>(INITIAL_VIDEO_REELS);
  const [activeVideoIdx, setActiveVideoIdx] = useState(0);
  const [isPlayingVideo, setIsPlayingVideo] = useState(false);
  const videoCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setSection(normalizeSection(initialSection));
  }, [initialSection]);

  useEffect(() => {
    if (!isOpen && !embedded) return;
    const unsub = subscribeToCloudDefiancePosts((posts) => {
      const vids: VideoReelItem[] = [];
      const trks: MusicTrack[] = [];
      posts.forEach((p: any) => {
        if (p.kind === 'track') {
          trks.push({
            id: p.id,
            title: p.title,
            artist: p.authorHandle || 'Artista Pulse',
            genre: p.tag || 'Pulse Music',
            baseFreq: 246.94,
            chordFreqs: [246.94, 311.13, 369.99],
            durationSec: 180,
            audioUrl: p.mediaUrl || undefined,
          });
        } else {
          vids.push({
            id: p.id,
            title: p.title,
            creator: p.authorHandle || '@pioneer_creator',
            category: p.tag || 'Video',
            accentHex: '#ec4899',
            durationSec: 45,
            description: p.description || 'Pubblicato su Defiance Pulse',
            videoUrl: p.mediaUrl || undefined,
            placement: p.placement || 'CREATOR_SPACE',
          });
        }
      });
      setCloudVideos(vids);
      setCloudTracks(trks);
    });
    return () => unsub();
  }, [isOpen, embedded]);

  useEffect(() => {
    if (!externalCreatorVideos || externalCreatorVideos.length === 0) return;
    setLocalVideos((prev) => {
      const existingIds = new Set(prev.map((v) => v.id));
      const newOnes: VideoReelItem[] = externalCreatorVideos
        .filter((v) => !existingIds.has(v.id))
        .map((v) => ({
          id: v.id,
          title: v.title || 'Nuovo Video',
          creator: v.creator || '@creator_defiance',
          category: v.category || 'Video',
          accentHex: '#ec4899',
          durationSec: 30,
          description: 'Creato con Video Creator AI',
          videoUrl: v.mediaUrl,
          placement: 'CREATOR_SPACE',
        }));
      return newOnes.length > 0 ? [...newOnes, ...prev] : prev;
    });
  }, [externalCreatorVideos]);

  const videoReels = useMemo(() => {
    const map = new Map<string, VideoReelItem>();
    [...cloudVideos, ...localVideos].forEach((v) => {
      if (!map.has(v.id)) map.set(v.id, v);
    });
    return Array.from(map.values());
  }, [cloudVideos, localVideos]);

  const tracks = useMemo(() => {
    const map = new Map<string, MusicTrack>();
    [...cloudTracks, ...localTracks].forEach((t) => {
      if (!map.has(t.id)) map.set(t.id, t);
    });
    return Array.from(map.values());
  }, [cloudTracks, localTracks]);

  const stopAudioEngine = () => {
    oscNodesRef.current.forEach((osc) => {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // ignore already stopped
      }
    });
    oscNodesRef.current = [];
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      audioCtxRef.current.close().catch(() => {});
    }
    audioCtxRef.current = null;
    gainNodeRef.current = null;
    setIsPlayingAudio(false);
  };

  useEffect(() => {
    if (!isOpen && !embedded) {
      stopAudioEngine();
      setIsPlayingVideo(false);
    }
    return () => {
      stopAudioEngine();
    };
  }, [isOpen, embedded]);

  useEffect(() => {
    return () => {
      createdObjectUrlsRef.current.forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore
        }
      });
      createdObjectUrlsRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (gainNodeRef.current) {
      gainNodeRef.current.gain.value = volume * 0.12;
    }
  }, [volume]);

  useEffect(() => {
    if (!isPlayingAudio) return;
    const timer = setInterval(() => {
      setAudioProgressSec((prev) => {
        const limit = tracks[activeTrackIdx]?.durationSec || 180;
        if (prev + 1 >= limit) return 0;
        return prev + 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [isPlayingAudio, activeTrackIdx, tracks]);

  useEffect(() => {
    if ((!isOpen && !embedded) || section !== 'VIDEO') return;
    const canvas = videoCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;
    const activeReel = videoReels[activeVideoIdx] || videoReels[0];
    if (!activeReel) return;

    const drawFrame = () => {
      if (isPlayingVideo) phase += 0.035;
      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = '#06080f';
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < 16; i++) {
        const yBase = h * 0.35 + i * 10;
        ctx.beginPath();
        ctx.strokeStyle = activeReel.accentHex;
        ctx.globalAlpha = 0.2 + (i % 3) * 0.1;
        ctx.lineWidth = 2;
        for (let x = 0; x <= w; x += 14) {
          const amp = isPlayingVideo ? 18 : 6;
          const y = yBase + Math.sin(x * 0.018 + phase + i * 0.4) * amp;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(16, h - 70, w - 32, 54);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText(activeReel.title, 28, h - 44);
      ctx.fillStyle = activeReel.accentHex;
      ctx.font = '12px monospace';
      ctx.fillText(
        `${activeReel.creator} • ${isPlayingVideo ? 'IN RIPRODUZIONE' : 'PAUSA'}`,
        28,
        h - 24
      );

      rafId = requestAnimationFrame(drawFrame);
    };

    drawFrame();
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, embedded, section, isPlayingVideo, activeVideoIdx, videoReels]);

  if (!isOpen && !embedded) return null;

  const currentTrack = tracks[activeTrackIdx] || tracks[0];
  const currentVideo = videoReels[activeVideoIdx] || videoReels[0];

  const startTrackPlayback = (track: MusicTrack) => {
    stopAudioEngine();
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      toast.error('Web Audio API non supportata su questo browser');
      return;
    }
    try {
      const ctx = new AudioCtx();
      const masterGain = ctx.createGain();
      masterGain.gain.value = volume * 0.12;
      masterGain.connect(ctx.destination);

      const createdOscs: OscillatorNode[] = [];
      track.chordFreqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        osc.type = idx === 0 ? 'sine' : idx === 1 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime);
        osc.connect(masterGain);
        osc.start();
        createdOscs.push(osc);
      });

      audioCtxRef.current = ctx;
      gainNodeRef.current = masterGain;
      oscNodesRef.current = createdOscs;
      setAudioProgressSec(0);
      setIsPlayingAudio(true);
    } catch {
      toast.error('Impossibile avviare la riproduzione audio');
    }
  };

  const handleToggleAudio = () => {
    if (isPlayingAudio) {
      stopAudioEngine();
    } else if (currentTrack) {
      startTrackPlayback(currentTrack);
    }
  };

  const handleNextTrack = () => {
    if (tracks.length === 0) return;
    const nextIdx = (activeTrackIdx + 1) % tracks.length;
    setActiveTrackIdx(nextIdx);
    if (isPlayingAudio) {
      startTrackPlayback(tracks[nextIdx]);
    } else {
      setAudioProgressSec(0);
    }
  };

  const handlePublishVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVideoTitle.trim()) return;

    const resolved = resolveCreatorMediaSource(localMediaFile || remoteMediaUrl);
    const mediaUrl = resolved?.url || '';
    if (resolved?.kind === 'object_url' && mediaUrl) {
      createdObjectUrlsRef.current.push(mediaUrl);
    }

    const postId = `vid_${Date.now()}`;
    const newItem: VideoReelItem = {
      id: postId,
      title: newVideoTitle.trim(),
      creator: '@pioneer_creator',
      category: 'Video',
      accentHex: '#ec4899',
      durationSec: 45,
      description: 'Pubblicato in sezione Video',
      videoUrl: mediaUrl || undefined,
      placement: placementTarget,
    };

    setLocalVideos((prev) => [newItem, ...prev]);
    setActiveVideoIdx(0);

    await publishDefiancePostToCloud({
      id: postId,
      authorHandle: '@pioneer_creator',
      title: newVideoTitle.trim(),
      tag: 'Video',
      kind: 'reel',
      description: 'Pubblicato su Defiance Pulse',
      mediaUrl: resolved?.kind === 'object_url' ? '' : mediaUrl,
      placement: placementTarget,
    });

    publishSyncMessage('CREATOR_PROMO_PUBLISHED', {
      id: postId,
      title: newVideoTitle.trim(),
      mediaUrl,
      placement: placementTarget,
    });

    if (onPublishCreatorPromo) {
      onPublishCreatorPromo({
        id: postId,
        title: newVideoTitle.trim(),
        mediaUrl,
        placement: placementTarget,
      });
    }

    setNewVideoTitle('');
    setRemoteMediaUrl('');
    setLocalMediaFile(null);
    setShowPublishComposer(false);
    toast.success('Video pubblicato in Defiance Pulse');
  };

  const handleAddTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTrackTitle.trim()) return;
    const trackId = `trk_${Date.now()}`;
    const added: MusicTrack = {
      id: trackId,
      title: newTrackTitle.trim(),
      artist: newTrackArtist.trim() || 'Artista Indipendente',
      genre: 'Pulse Music',
      baseFreq: 246.94,
      chordFreqs: [246.94, 311.13, 369.99],
      durationSec: 180,
    };
    setLocalTracks((prev) => [added, ...prev]);
    setActiveTrackIdx(0);
    setNewTrackTitle('');
    setNewTrackArtist('');

    await publishDefiancePostToCloud({
      id: trackId,
      authorHandle: added.artist,
      title: added.title,
      tag: added.genre,
      kind: 'track',
      description: `${added.artist} • ${added.genre}`,
    });

    toast.success(`Brano "${added.title}" aggiunto a Musica`);
  };

  return (
    <div
      className={
        embedded
          ? 'w-full h-full flex flex-col bg-zinc-950 text-white overflow-hidden'
          : 'w-full min-h-screen pt-14 flex flex-col bg-zinc-950 text-white'
      }
    >
      {/* Header pulito sotto header app (mai fixed inset-0, mai velo opaco TextTailsBackdrop) */}
      <div className="flex items-center justify-between pr-4 border-b border-zinc-900">
        <div className="min-w-0">
          <PageHeader icon={<Sparkles className="w-4 h-4" />} title="Defiance Pulse" />
          <div className="px-4 pb-2 text-[10px] font-mono uppercase tracking-widest text-zinc-500">
            DEFIANCE PULSE HUB
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            aria-label="Crea Video Defiance"
            title="Crea Video Defiance"
            onClick={() => {
              if (onOpenVideoCreator) {
                onOpenVideoCreator();
              } else {
                setSection('VIDEO');
                setShowPublishComposer((prev) => !prev);
              }
            }}
            className="px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer bg-rose-500 hover:bg-rose-400 text-white"
          >
            <Video className="w-3.5 h-3.5" />
            <span>Creator Studio</span>
          </button>

          {!embedded && onClose && (
            <button
              type="button"
              onClick={() => {
                stopAudioEngine();
                setIsPlayingVideo(false);
                onClose();
              }}
              aria-label="Chiudi Defiance Pulse"
              className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Solo 2 sezioni distinte nella stessa pagina: Video e Musica */}
      <div className="px-4 py-2.5 border-b border-zinc-900 bg-zinc-950 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <button
            type="button"
            id="btn-pulse-tab-video"
            onClick={() => setSection('VIDEO')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer transition-colors ${
              section === 'VIDEO'
                ? 'bg-rose-500 text-white'
                : 'bg-zinc-900 text-zinc-300 hover:text-white'
            }`}
          >
            <Video className="w-3.5 h-3.5" />
            <span>Video ({videoReels.length})</span>
          </button>

          <button
            type="button"
            id="btn-pulse-tab-musica"
            onClick={() => setSection('MUSICA')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer transition-colors ${
              section === 'MUSICA'
                ? 'bg-rose-500 text-white'
                : 'bg-zinc-900 text-zinc-300 hover:text-white'
            }`}
          >
            <Music className="w-3.5 h-3.5" />
            <span>Musica ({tracks.length})</span>
          </button>
        </div>

        {section === 'VIDEO' && (
          <button
            type="button"
            onClick={() => setShowPublishComposer((prev) => !prev)}
            className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-rose-400" />
            <span>{showPublishComposer ? 'Chiudi' : 'Carica Video'}</span>
          </button>
        )}
      </div>

      {/* Corpo */}
      <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
        {section === 'VIDEO' && (
          <div className="space-y-4">
            {/* Composer inline opzionale (senza feed misti) */}
            {showPublishComposer && (
              <form
                onSubmit={handlePublishVideo}
                className="p-4 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3"
              >
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={newVideoTitle}
                    onChange={(e) => setNewVideoTitle(e.target.value)}
                    placeholder="Titolo video..."
                    className="flex-1 px-3 py-2 rounded-xl bg-black border border-zinc-800 text-xs text-white focus:border-rose-400 focus:outline-none"
                    required
                  />
                  <select
                    value={placementTarget}
                    onChange={(e) => setPlacementTarget(e.target.value as CreatorPlacementTarget)}
                    className="px-3 py-2 rounded-xl bg-black border border-zinc-800 text-xs text-white"
                  >
                    <option value="CREATOR_SPACE">Spazio Video</option>
                    <option value="PIN">Pin Mappa</option>
                    <option value="BANNER">Banner Spot</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-black border border-zinc-800 text-xs text-zinc-300 cursor-pointer hover:border-rose-400">
                    <Upload className="w-4 h-4 text-rose-400 shrink-0" />
                    <span className="truncate">
                      {localMediaFile ? localMediaFile.name : 'Scegli file video dal dispositivo'}
                    </span>
                    <input
                      type="file"
                      accept="video/*"
                      onChange={(e) => setLocalMediaFile(e.target.files?.[0] || null)}
                      className="hidden"
                    />
                  </label>
                  <input
                    type="url"
                    value={remoteMediaUrl}
                    onChange={(e) => setRemoteMediaUrl(e.target.value)}
                    placeholder="Oppure link video diretto (es. .mp4 / archive.org)"
                    className="px-3 py-2 rounded-xl bg-black border border-zinc-800 text-xs text-white focus:border-rose-400 focus:outline-none"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-black cursor-pointer"
                  >
                    Pubblica Video
                  </button>
                </div>
              </form>
            )}

            {/* Player Video principale */}
            {currentVideo && (
              currentVideo.videoUrl ? (
                <VideoBannerAndPin
                  mode={currentVideo.placement === 'PIN' ? 'PIN' : 'BANNER'}
                  adId={currentVideo.id}
                  title={currentVideo.title}
                  subtitle={`${currentVideo.creator} · ${currentVideo.description}`}
                  videoUrl={currentVideo.videoUrl}
                  badgeText={currentVideo.category}
                />
              ) : (
                <div className="rounded-2xl overflow-hidden border border-zinc-800 bg-black">
                  <canvas
                    ref={videoCanvasRef}
                    width={680}
                    height={240}
                    className="w-full h-52 object-cover block"
                  />
                  <div className="p-3 bg-zinc-900/80 border-t border-zinc-800 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-black text-white truncate">{currentVideo.title}</div>
                      <div className="text-[11px] text-zinc-400 truncate">{currentVideo.creator}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsPlayingVideo((prev) => !prev)}
                      className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      {isPlayingVideo ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      <span>{isPlayingVideo ? 'Pausa' : 'Riproduci'}</span>
                    </button>
                  </div>
                </div>
              )
            )}

            {/* Solo banner a scomparsa/temporizzati (nessun banner fisso sopra il video) */}
            <DisappearingAdBanner disappearAfterMs={9000} placement="defiance_video" />

            {/* Elenco Video */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {videoReels.map((v, idx) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    setActiveVideoIdx(idx);
                    setIsPlayingVideo(true);
                  }}
                  className={`p-3 rounded-xl border text-left cursor-pointer transition-all ${
                    idx === activeVideoIdx
                      ? 'bg-rose-950/40 border-rose-400/60'
                      : 'bg-zinc-900/60 border-zinc-800 hover:bg-zinc-900'
                  }`}
                >
                  <div className="text-[10px] font-bold" style={{ color: v.accentHex }}>
                    {v.category}
                  </div>
                  <div className="text-xs font-black text-white mt-0.5 line-clamp-1">{v.title}</div>
                  <div className="text-[10px] text-zinc-400 mt-1">
                    {v.creator} · {v.durationSec}s
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {section === 'MUSICA' && currentTrack && (
          <div className="space-y-4">
            {/* Player Audio Web Audio API */}
            <div className="p-4 rounded-2xl bg-gradient-to-br from-zinc-900 to-rose-950/30 border border-rose-500/40 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[10px] font-mono uppercase text-rose-400">{currentTrack.genre}</div>
                  <h3 className="text-base font-black text-white">{currentTrack.title}</h3>
                  <p className="text-xs text-zinc-400">{currentTrack.artist}</p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleAudio}
                    className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-black text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    {isPlayingAudio ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    <span>{isPlayingAudio ? 'Pausa' : 'Ascolta'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleNextTrack}
                    className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 cursor-pointer"
                    title="Brano successivo"
                  >
                    <SkipForward className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-3 text-xs font-mono text-zinc-400">
                <span>
                  {Math.floor(audioProgressSec / 60)}:{(audioProgressSec % 60).toString().padStart(2, '0')}
                </span>
                <div className="flex-1 h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-rose-500 transition-all"
                    style={{
                      width: `${Math.min(100, (audioProgressSec / Math.max(1, currentTrack.durationSec)) * 100)}%`,
                    }}
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-rose-300" />
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={volume}
                    onChange={(e) => setVolume(Number(e.target.value))}
                    className="w-16 accent-rose-500"
                  />
                </div>
              </div>
            </div>

            {/* Inserisci brano nella sezione Musica */}
            <form
              onSubmit={handleAddTrack}
              className="p-3.5 rounded-2xl bg-zinc-900/60 border border-zinc-800 flex flex-col sm:flex-row gap-2"
            >
              <input
                type="text"
                value={newTrackTitle}
                onChange={(e) => setNewTrackTitle(e.target.value)}
                placeholder="Titolo brano..."
                className="flex-1 px-3 py-2 rounded-xl bg-black border border-zinc-800 text-xs text-white"
                required
              />
              <input
                type="text"
                value={newTrackArtist}
                onChange={(e) => setNewTrackArtist(e.target.value)}
                placeholder="Artista"
                className="sm:w-44 px-3 py-2 rounded-xl bg-black border border-zinc-800 text-xs text-white"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-[#00ff66] text-black text-xs font-black cursor-pointer"
              >
                + Aggiungi Brano
              </button>
            </form>

            {/* Lista Brani Musica */}
            <div className="space-y-2">
              {tracks.map((t, idx) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setActiveTrackIdx(idx);
                    startTrackPlayback(t);
                  }}
                  className={`w-full p-3 rounded-xl border text-left flex items-center justify-between cursor-pointer transition-colors ${
                    idx === activeTrackIdx
                      ? 'bg-rose-950/40 border-rose-400/60'
                      : 'bg-zinc-900/50 border-zinc-800 hover:bg-zinc-900'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-black text-white truncate">{t.title}</div>
                    <div className="text-[10px] text-zinc-400 truncate">
                      {t.artist} • {t.genre}
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-rose-300 shrink-0 ml-2">
                    {idx === activeTrackIdx && isPlayingAudio ? '▶ Attivo' : 'Ascolta'}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
