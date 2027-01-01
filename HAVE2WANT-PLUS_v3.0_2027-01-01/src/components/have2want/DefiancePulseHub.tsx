import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  Music,
  Video,
  Play,
  Pause,
  SkipForward,
  Volume2,
  VolumeX,
  Plus,
  Upload,
  X,
  Heart,
  MessageCircle,
  Bookmark,
  Share2,
  ChevronUp,
  ChevronDown,
  Disc3,
  UserPlus,
  UserCheck,
  Send,
  ExternalLink,
} from 'lucide-react';
import { toast } from 'sonner';
import { resolveCreatorMediaSource, publishSyncMessage } from '@/lib/freeServicesConfig';
import {
  publishDefiancePostToCloud,
  subscribeToCloudDefiancePosts,
} from '@/lib/firestoreService';
import { uploadMediaToCloudinary } from '@/lib/cloudinaryUpload';
import {
  fetchPublicAffiliateLinks,
  resolveTrackedAffiliateGo,
  type AffiliateLinkClient,
} from '@/lib/marketplaceClient';
import { toSafeExternalUrl } from '@/lib/urlSafety';
import DisappearingAdBanner from './DisappearingAdBanner';
import ShowcaseAutoBar, { type ShowcaseAutoBarItem } from './ShowcaseAutoBar';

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
    lat?: number;
    lng?: number;
    city?: string;
  }>;
  onOpenVideoCreator?: () => void;
  onPublishCreatorPromo?: (promo: {
    id: string;
    title: string;
    mediaUrl: string;
    placement: CreatorPlacementTarget;
    lat?: number;
    lng?: number;
    city?: string;
  }) => void;
  currentLocation?: {
    lat?: number | null;
    lng?: number | null;
    city?: string;
  };
  embedded?: boolean;
  focusedVideoId?: string | null;
  focusedVideoTrigger?: number;
  onLocateVideoOnMap?: (video: any) => void;
  onVerifyVideoPrice?: (video: any) => void;
  onOpenCreatorChat?: (video: any) => void;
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
  countryCode?: string;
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
  baseLikes?: number;
  baseShares?: number;
  lat?: number;
  lng?: number;
  city?: string;
  countryCode?: string;
}

interface VideoCommentItem {
  id: string;
  author: string;
  text: string;
  createdAt: number;
}

const STORAGE_LIKES_KEY = 'h2w_defiance_likes_v1';
const STORAGE_SAVED_KEY = 'h2w_defiance_saved_v1';
const STORAGE_FOLLOWS_KEY = 'h2w_defiance_follows_v1';
const STORAGE_COMMENTS_KEY = 'h2w_defiance_comments_v1';
const STORAGE_SHARES_KEY = 'h2w_defiance_shares_v1';

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(key);
      if (raw) return JSON.parse(raw) as T;
    }
  } catch {
    // ignore storage errors
  }
  return fallback;
}

function writeJsonStorage(key: string, value: unknown): void {
  try {
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // ignore storage errors
  }
}

const INITIAL_MUSIC_TRACKS: MusicTrack[] = [
  {
    id: 'trk_it_1',
    title: 'Orbital Meridian 432',
    artist: 'Studio Pulse Milano',
    genre: 'Ambient Synth',
    baseFreq: 216,
    chordFreqs: [216, 270, 324],
    durationSec: 185,
    countryCode: 'IT',
  },
  {
    id: 'trk_it_2',
    title: 'Notte sul Naviglio',
    artist: 'Atelier Sonoro Torino',
    genre: 'Lo-Fi Beats',
    baseFreq: 196.0,
    chordFreqs: [196.0, 246.94, 293.66],
    durationSec: 164,
    countryCode: 'IT',
  },
  {
    id: 'trk_in_1',
    title: 'Mumbai Monsoon Synth',
    artist: 'Raga Pulse Collective',
    genre: 'Fusion Electronic',
    baseFreq: 261.63,
    chordFreqs: [261.63, 329.63, 392.0],
    durationSec: 210,
    countryCode: 'IN',
  },
  {
    id: 'trk_us_1',
    title: 'Brooklyn Midnight Drive',
    artist: 'East Coast Wave',
    genre: 'Synthwave',
    baseFreq: 246.94,
    chordFreqs: [246.94, 311.13, 369.99],
    durationSec: 192,
    countryCode: 'US',
  },
  {
    id: 'trk_jp_1',
    title: 'Shibuya Neon Echoes',
    artist: 'Kanto Frequency',
    genre: 'Future Chill',
    baseFreq: 293.66,
    chordFreqs: [293.66, 369.99, 440.0],
    durationSec: 178,
    countryCode: 'JP',
  },
  {
    id: 'trk_ng_1',
    title: 'Lagos Horizon Groove',
    artist: 'AfroPulse Studio',
    genre: 'Afrobeats',
    baseFreq: 220.0,
    chordFreqs: [220.0, 277.18, 329.63],
    durationSec: 204,
    countryCode: 'NG',
  },
  {
    id: 'trk_br_1',
    title: 'Ipanema Sunset Drift',
    artist: 'Rio Analog Duo',
    genre: 'Bossa Electronic',
    baseFreq: 174.61,
    chordFreqs: [174.61, 220.0, 261.63],
    durationSec: 188,
    countryCode: 'BR',
  },
];

const INITIAL_VIDEO_REELS: VideoReelItem[] = [
  {
    id: 'vid_it_1',
    title: 'Sessione Live Synth & Percussioni (Torino)',
    creator: '@defiance_italia',
    category: 'Live Clip',
    accentHex: '#f43f5e',
    durationSec: 60,
    description: 'Showcase indipendente dal territorio italiano con synth analogici.',
    placement: 'CREATOR_SPACE',
    baseLikes: 245,
    baseShares: 34,
    city: 'Torino',
    countryCode: 'IT',
  },
  {
    id: 'vid_it_2',
    title: 'Tour Botteghe Artigiane (Firenze)',
    creator: '@artigiani_it',
    category: 'Showcase',
    accentHex: '#38bdf8',
    durationSec: 38,
    description: 'Vetrine locali italiane e pagamenti diretti in Pi Coin.',
    placement: 'PIN',
    baseLikes: 94,
    baseShares: 12,
    city: 'Firenze',
    countryCode: 'IT',
  },
  {
    id: 'vid_in_1',
    title: 'Street Beats & Mercato Creativo (Mumbai)',
    creator: '@pulse_india',
    category: 'Live Clip',
    accentHex: '#f97316',
    durationSec: 45,
    description: 'Creator e musica dal vivo nella community indiana di Have2Want.',
    placement: 'CREATOR_SPACE',
    baseLikes: 312,
    baseShares: 48,
    city: 'Mumbai',
    countryCode: 'IN',
  },
  {
    id: 'vid_us_1',
    title: 'Analog Synth Session (Austin)',
    creator: '@pulse_usa',
    category: 'Live Clip',
    accentHex: '#0ea5e9',
    durationSec: 52,
    description: 'Soundcheck serale e showcase indipendente negli Stati Uniti.',
    placement: 'CREATOR_SPACE',
    baseLikes: 198,
    baseShares: 27,
    city: 'Austin',
    countryCode: 'US',
  },
  {
    id: 'vid_jp_1',
    title: 'Design & Sound Lab (Tokyo)',
    creator: '@tokyo_pulse',
    category: 'Showcase',
    accentHex: '#a855f7',
    durationSec: 40,
    description: 'Micro-laboratori creativi e audio sperimentale a Shibuya.',
    placement: 'CREATOR_SPACE',
    baseLikes: 284,
    baseShares: 41,
    city: 'Tokyo',
    countryCode: 'JP',
  },
  {
    id: 'vid_ng_1',
    title: 'Afro Rhythm Rooftop (Lagos)',
    creator: '@lagos_pulse',
    category: 'Live Clip',
    accentHex: '#10b981',
    durationSec: 50,
    description: 'Percussioni dal vivo e collettivo creator della scena locale.',
    placement: 'CREATOR_SPACE',
    baseLikes: 267,
    baseShares: 39,
    city: 'Lagos',
    countryCode: 'NG',
  },
  {
    id: 'vid_br_1',
    title: 'Bossa Nova Electro Live (Rio)',
    creator: '@rio_pulse',
    category: 'Live Clip',
    accentHex: '#eab308',
    durationSec: 47,
    description: 'Tramonto musicale e arte indipendente sul lungomare di Rio.',
    placement: 'CREATOR_SPACE',
    baseLikes: 229,
    baseShares: 31,
    city: 'Rio de Janeiro',
    countryCode: 'BR',
  },
];

function normalizeSection(raw?: string): PulseSection {
  return String(raw || '').toUpperCase() === 'MUSICA' ? 'MUSICA' : 'VIDEO';
}

export default function DefiancePulseHub({
  isOpen,
  onClose,
  currentCountryCode = 'GLOBAL',
  initialSection = 'VIDEO',
  externalCreatorVideos = [],
  onOpenVideoCreator,
  onPublishCreatorPromo,
  currentLocation,
  embedded = false,
  focusedVideoId = null,
  focusedVideoTrigger = 0,
  onLocateVideoOnMap,
  onVerifyVideoPrice,
  onOpenCreatorChat,
}: DefiancePulseHubProps) {
  const [section, setSection] = useState<PulseSection>(() => normalizeSection(initialSection));
  const [showPublishComposer, setShowPublishComposer] = useState(false);
  const [pulseBarVisible, setPulseBarVisible] = useState(true);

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

  // Full-Page TikTok Video State
  const [localVideos, setLocalVideos] = useState<VideoReelItem[]>(INITIAL_VIDEO_REELS);
  const [activeVideoIdx, setActiveVideoIdx] = useState(0);
  const [isPlayingVideo, setIsPlayingVideo] = useState(true);
  const [isMutedVideo, setIsMutedVideo] = useState(true);
  const [videoProgressPct, setVideoProgressPct] = useState(0);
  const [isDescriptionExpanded, setIsDescriptionExpanded] = useState(false);
  const [heartBurst, setHeartBurst] = useState(false);

  // Interazioni TikTok persistenti (Like, Commenti, Salva, Segui, Condivisioni)
  const [likedIds, setLikedIds] = useState<Record<string, boolean>>(() =>
    readJsonStorage(STORAGE_LIKES_KEY, {})
  );
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>(() =>
    readJsonStorage(STORAGE_SAVED_KEY, {})
  );
  const [followedCreators, setFollowedCreators] = useState<Record<string, boolean>>(() =>
    readJsonStorage(STORAGE_FOLLOWS_KEY, {})
  );
  const [commentsByVideo, setCommentsByVideo] = useState<Record<string, VideoCommentItem[]>>(() =>
    readJsonStorage(STORAGE_COMMENTS_KEY, {})
  );
  const [shareBonusByVideo, setShareBonusByVideo] = useState<Record<string, number>>(() =>
    readJsonStorage(STORAGE_SHARES_KEY, {})
  );
  const [isCommentsDrawerOpen, setIsCommentsDrawerOpen] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');
  const [pulseAffiliateLinks, setPulseAffiliateLinks] = useState<AffiliateLinkClient[]>([]);
  const [pendingPulseAffiliate, setPendingPulseAffiliate] = useState<{
    url: string;
    domain: string;
    productId: string;
  } | null>(null);

  const videoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const touchLastYRef = useRef<number | null>(null);
  const touchLastXRef = useRef<number | null>(null);
  const didStageSwipeRef = useRef<boolean>(false);
  const lastWheelAtRef = useRef<number>(0);
  const lastTapAtRef = useRef<number>(0);

  useEffect(() => {
    if (!isOpen && !embedded) return;
    let active = true;
    const countryParam =
      currentCountryCode && currentCountryCode !== 'ALL' ? currentCountryCode : 'GLOBAL';
    void fetchPublicAffiliateLinks({
      countryCode: countryParam,
      limit: 6,
    }).then((res) => {
      if (!active) return;
      if (res.ok) {
        setPulseAffiliateLinks(res.data.links);
      }
    });
    return () => {
      active = false;
    };
  }, [isOpen, embedded, currentCountryCode]);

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
          lat: v.lat,
          lng: v.lng,
          city: v.city,
        }));
      return newOnes.length > 0 ? [...newOnes, ...prev] : prev;
    });
  }, [externalCreatorVideos]);

  const activeCountryNorm = useMemo(() => {
    const raw = String(currentCountryCode || '').trim().toUpperCase();
    return raw && raw !== 'GLOBAL' && raw !== 'ALL' && raw !== 'GLOBO' ? raw : null;
  }, [currentCountryCode]);

  const videoReels = useMemo(() => {
    const map = new Map<string, VideoReelItem>();
    [...cloudVideos, ...localVideos].forEach((v) => {
      if (activeCountryNorm) {
        const vCode = String(v.countryCode || '').trim().toUpperCase();
        if (vCode && vCode !== activeCountryNorm) return;
      }
      if (!map.has(v.id)) map.set(v.id, v);
    });
    return Array.from(map.values());
  }, [cloudVideos, localVideos, activeCountryNorm]);

  useEffect(() => {
    setActiveVideoIdx(0);
    setActiveTrackIdx(0);
  }, [activeCountryNorm]);

  useEffect(() => {
    if (!focusedVideoId) return;
    const idx = videoReels.findIndex((v) => v.id === focusedVideoId);
    if (idx >= 0) {
      setSection('VIDEO');
      setActiveVideoIdx(idx);
    }
  }, [focusedVideoId, focusedVideoTrigger, videoReels]);

  const tracks = useMemo(() => {
    const map = new Map<string, MusicTrack>();
    [...cloudTracks, ...localTracks].forEach((t) => {
      if (activeCountryNorm) {
        const tCode = String(t.countryCode || '').trim().toUpperCase();
        if (tCode && tCode !== activeCountryNorm) return;
      }
      if (!map.has(t.id)) map.set(t.id, t);
    });
    return Array.from(map.values());
  }, [cloudTracks, localTracks, activeCountryNorm]);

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

  const currentTrack = tracks[activeTrackIdx] || tracks[0];
  const currentVideo = videoReels[activeVideoIdx] || videoReels[0];
  const resolvedVideoMedia = useMemo(
    () => (currentVideo?.videoUrl ? resolveCreatorMediaSource(currentVideo.videoUrl) : null),
    [currentVideo?.videoUrl]
  );

  // Sync HTML5 video play/pause & mute
  useEffect(() => {
    const vid = videoElRef.current;
    if (!vid || section !== 'VIDEO') return;
    vid.muted = isMutedVideo;
    if (isPlayingVideo) {
      vid.play().catch(() => {});
    } else {
      vid.pause();
    }
  }, [isPlayingVideo, isMutedVideo, activeVideoIdx, section, resolvedVideoMedia?.url]);

  // Procedural full-page animated canvas when current video has no direct MP4/embed
  useEffect(() => {
    if ((!isOpen && !embedded) || section !== 'VIDEO') return;
    if (resolvedVideoMedia) return;
    const canvas = videoCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;
    const activeReel = currentVideo;
    if (!activeReel) return;

    const drawFrame = () => {
      if (isPlayingVideo) {
        phase += 0.032;
      }
      const w = canvas.width;
      const h = canvas.height;
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#04060d');
      grad.addColorStop(0.5, '#0b1020');
      grad.addColorStop(1, '#020307');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < 20; i++) {
        const yBase = h * 0.28 + i * (h * 0.024);
        ctx.beginPath();
        ctx.strokeStyle = activeReel.accentHex;
        ctx.globalAlpha = 0.16 + (i % 4) * 0.08;
        ctx.lineWidth = 2.2;
        for (let x = 0; x <= w; x += 16) {
          const amp = isPlayingVideo ? 26 : 8;
          const y = yBase + Math.sin(x * 0.014 + phase + i * 0.38) * amp;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      rafId = requestAnimationFrame(drawFrame);
    };

    drawFrame();
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, embedded, section, isPlayingVideo, currentVideo, resolvedVideoMedia]);

  // Simulated progress ticker for canvas reels
  useEffect(() => {
    if ((!isOpen && !embedded) || section !== 'VIDEO' || resolvedVideoMedia || !isPlayingVideo) return;
    const timer = setInterval(() => {
      setVideoProgressPct((prev) => (prev >= 100 ? 0 : Math.min(100, prev + 2.5)));
    }, 500);
    return () => clearInterval(timer);
  }, [isOpen, embedded, section, resolvedVideoMedia, isPlayingVideo]);

  const goToVideoIndex = useCallback(
    (delta: number) => {
      if (videoReels.length === 0) return;
      setActiveVideoIdx((prev) => (prev + delta + videoReels.length) % videoReels.length);
      setVideoProgressPct(0);
      setIsPlayingVideo(true);
      setIsCommentsDrawerOpen(false);
      setIsDescriptionExpanded(false);
    },
    [videoReels.length]
  );

  const toggleLikeVideo = useCallback((videoId: string) => {
    setLikedIds((prev) => {
      const next = { ...prev, [videoId]: !prev[videoId] };
      writeJsonStorage(STORAGE_LIKES_KEY, next);
      return next;
    });
  }, []);

  const toggleSaveVideo = useCallback((videoId: string) => {
    setSavedIds((prev) => {
      const nextVal = !prev[videoId];
      const next = { ...prev, [videoId]: nextVal };
      writeJsonStorage(STORAGE_SAVED_KEY, next);
      toast.success(nextVal ? 'Video salvato nei preferiti' : 'Video rimosso dai preferiti');
      return next;
    });
  }, []);

  const toggleFollowCreator = useCallback((creatorHandle: string) => {
    setFollowedCreators((prev) => {
      const nextVal = !prev[creatorHandle];
      const next = { ...prev, [creatorHandle]: nextVal };
      writeJsonStorage(STORAGE_FOLLOWS_KEY, next);
      toast.success(nextVal ? `Ora segui ${creatorHandle}` : `Hai smesso di seguire ${creatorHandle}`);
      return next;
    });
  }, []);

  const handleShareVideo = async (video: VideoReelItem) => {
    setShareBonusByVideo((prev) => {
      const next = { ...prev, [video.id]: (prev[video.id] || 0) + 1 };
      writeJsonStorage(STORAGE_SHARES_KEY, next);
      return next;
    });

    const shareUrl = typeof window !== 'undefined' ? window.location.href : '';
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: `${video.title} · DefiancePulse`,
          text: `${video.creator}: ${video.description}`,
          url: shareUrl,
        });
      } else if (typeof navigator !== 'undefined' && navigator.clipboard && shareUrl) {
        await navigator.clipboard.writeText(shareUrl);
        toast.success('Link DefiancePulse copiato negli appunti');
      } else {
        toast.success(`Condivisione "${video.title}" registrata`);
      }
    } catch {
      toast.success(`Condivisione "${video.title}" registrata`);
    }
  };

  const handleSubmitComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentVideo || !commentDraft.trim()) return;
    const newComment: VideoCommentItem = {
      id: `cmt_${Date.now()}`,
      author: '@tu_pioneer',
      text: commentDraft.trim(),
      createdAt: Date.now(),
    };
    setCommentsByVideo((prev) => {
      const existing = prev[currentVideo.id] || [];
      const next = { ...prev, [currentVideo.id]: [newComment, ...existing] };
      writeJsonStorage(STORAGE_COMMENTS_KEY, next);
      return next;
    });
    setCommentDraft('');
    toast.success('Commento pubblicato');
  };

  const handleStageClick = () => {
    if (!currentVideo) return;
    if (didStageSwipeRef.current) {
      didStageSwipeRef.current = false;
      return;
    }
    const now = Date.now();
    if (now - lastTapAtRef.current < 280) {
      if (!likedIds[currentVideo.id]) {
        toggleLikeVideo(currentVideo.id);
      }
      setHeartBurst(true);
      setTimeout(() => setHeartBurst(false), 650);
      lastTapAtRef.current = 0;
      return;
    }
    lastTapAtRef.current = now;
    setIsPlayingVideo((prev) => !prev);
  };

  const handleStageTouchStart = (e: React.TouchEvent) => {
    if (isCommentsDrawerOpen || showPublishComposer) return;
    const t = e.touches[0];
    if (!t) return;
    touchStartYRef.current = t.clientY;
    touchStartXRef.current = t.clientX;
    touchLastYRef.current = t.clientY;
    touchLastXRef.current = t.clientX;
    didStageSwipeRef.current = false;
  };

  const handleStageTouchMove = (e: React.TouchEvent) => {
    if (touchStartYRef.current === null || isCommentsDrawerOpen || showPublishComposer) return;
    const t = e.touches[0];
    if (!t) return;
    touchLastYRef.current = t.clientY;
    touchLastXRef.current = t.clientX;
    const dy = Math.abs(t.clientY - touchStartYRef.current);
    const dx = Math.abs(t.clientX - (touchStartXRef.current ?? t.clientX));
    if (dy > 16 || dx > 16) {
      didStageSwipeRef.current = true;
    }
  };

  const finalizeStageTouch = (endX: number, endY: number) => {
    if (touchStartYRef.current === null || isCommentsDrawerOpen || showPublishComposer) return;
    const deltaY = endY - touchStartYRef.current;
    const deltaX = endX - (touchStartXRef.current ?? endX);
    touchStartYRef.current = null;
    touchStartXRef.current = null;
    touchLastYRef.current = null;
    touchLastXRef.current = null;
    if (Math.abs(deltaY) > 55 && Math.abs(deltaY) > Math.abs(deltaX) * 1.35) {
      didStageSwipeRef.current = true;
      goToVideoIndex(deltaY < 0 ? 1 : -1);
    }
  };

  const handleStageTouchEnd = (e: React.TouchEvent) => {
    if (touchStartYRef.current === null) return;
    const endY = e.changedTouches[0]?.clientY ?? touchLastYRef.current ?? touchStartYRef.current;
    const endX = e.changedTouches[0]?.clientX ?? touchLastXRef.current ?? (touchStartXRef.current ?? 0);
    finalizeStageTouch(endX, endY);
  };

  const handleStageTouchCancel = () => {
    if (touchStartYRef.current === null) return;
    const endY = touchLastYRef.current ?? touchStartYRef.current;
    const endX = touchLastXRef.current ?? (touchStartXRef.current ?? 0);
    finalizeStageTouch(endX, endY);
  };

  const handleStageWheel = (e: React.WheelEvent) => {
    if (isCommentsDrawerOpen || showPublishComposer) return;
    const now = Date.now();
    if (now - lastWheelAtRef.current < 450) return;
    if (Math.abs(e.deltaY) > 35) {
      lastWheelAtRef.current = now;
      goToVideoIndex(e.deltaY > 0 ? 1 : -1);
    }
  };


  if (!isOpen && !embedded) return null;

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
    let mediaUrl = resolved?.url || '';
    let persistedMediaUrl = resolved?.kind === 'object_url' ? '' : mediaUrl;

    if (localMediaFile) {
      const uploaded = await uploadMediaToCloudinary(localMediaFile).catch(() => null);
      if (uploaded?.url) {
        mediaUrl = uploaded.url;
        persistedMediaUrl = uploaded.url;
      } else if (resolved?.kind === 'object_url' && mediaUrl) {
        createdObjectUrlsRef.current.push(mediaUrl);
      }
    } else if (resolved?.kind === 'object_url' && mediaUrl) {
      createdObjectUrlsRef.current.push(mediaUrl);
    }

    const validLat =
      typeof currentLocation?.lat === 'number' && Number.isFinite(currentLocation.lat) && currentLocation.lat !== 0
        ? currentLocation.lat
        : undefined;
    const validLng =
      typeof currentLocation?.lng === 'number' && Number.isFinite(currentLocation.lng) && currentLocation.lng !== 0
        ? currentLocation.lng
        : undefined;
    const safeCity = currentLocation?.city ? String(currentLocation.city).trim() : undefined;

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
      baseLikes: 1,
      baseShares: 0,
      ...(activeCountryNorm ? { countryCode: activeCountryNorm } : {}),
      ...(validLat !== undefined && validLng !== undefined ? { lat: validLat, lng: validLng } : {}),
      ...(safeCity ? { city: safeCity } : {}),
    };

    setLocalVideos((prev) => [newItem, ...prev]);
    setActiveVideoIdx(0);
    setIsPlayingVideo(true);

    await publishDefiancePostToCloud({
      id: postId,
      authorHandle: '@pioneer_creator',
      title: newVideoTitle.trim(),
      tag: 'Video',
      kind: 'reel',
      description: 'Pubblicato su Defiance Pulse',
      mediaUrl: persistedMediaUrl,
      placement: placementTarget,
    });

    publishSyncMessage('CREATOR_PROMO_PUBLISHED', {
      id: postId,
      title: newVideoTitle.trim(),
      mediaUrl: persistedMediaUrl || mediaUrl,
      placement: placementTarget,
      ...(activeCountryNorm ? { countryCode: activeCountryNorm } : {}),
    });

    if (onPublishCreatorPromo) {
      onPublishCreatorPromo({
        id: postId,
        title: newVideoTitle.trim(),
        mediaUrl: persistedMediaUrl || mediaUrl,
        placement: placementTarget,
        ...(validLat !== undefined && validLng !== undefined ? { lat: validLat, lng: validLng } : {}),
        ...(safeCity ? { city: safeCity } : {}),
      });
    }

    setNewVideoTitle('');
    setRemoteMediaUrl('');
    setLocalMediaFile(null);
    setShowPublishComposer(false);
    toast.success(
      persistedMediaUrl && localMediaFile
        ? 'Video caricato su Cloudinary e pubblicato in Defiance Pulse!'
        : 'Video pubblicato in Defiance Pulse'
    );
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
      ...(activeCountryNorm ? { countryCode: activeCountryNorm } : {}),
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

  const isLiked = currentVideo ? Boolean(likedIds[currentVideo.id]) : false;
  const likeCount = (currentVideo?.baseLikes ?? 42) + (isLiked ? 1 : 0);
  const isSaved = currentVideo ? Boolean(savedIds[currentVideo.id]) : false;
  const currentComments = currentVideo ? commentsByVideo[currentVideo.id] || [] : [];
  const shareCount =
    (currentVideo?.baseShares ?? 7) + (currentVideo ? shareBonusByVideo[currentVideo.id] || 0 : 0);
  const isCreatorFollowed = currentVideo ? Boolean(followedCreators[currentVideo.creator]) : false;

  const pulseBarItems: ShowcaseAutoBarItem[] = [
    {
      id: 'pulse_video',
      domId: 'btn-pulse-tab-video',
      label: `Video (${videoReels.length})`,
      icon: <Video className="w-4 h-4 shrink-0" />,
      active: section === 'VIDEO',
      accent: 'rose',
      onSelect: () => setSection('VIDEO'),
    },
    {
      id: 'pulse_musica',
      domId: 'btn-pulse-tab-musica',
      label: `Musica (${tracks.length})`,
      icon: <Music className="w-4 h-4 shrink-0" />,
      active: section === 'MUSICA',
      accent: 'rose',
      onSelect: () => setSection('MUSICA'),
    },
    ...(section === 'VIDEO'
      ? [
          {
            id: 'pulse_upload',
            label: showPublishComposer ? 'Chiudi caricamento' : 'Carica video',
            icon: <Plus className="w-4 h-4 shrink-0" />,
            active: showPublishComposer,
            accent: 'slate' as const,
            onSelect: () => setShowPublishComposer((prev) => !prev),
          },
        ]
      : []),
    {
      id: 'pulse_creator_studio',
      label: 'Creator Studio',
      ariaLabel: 'Crea Video Defiance',
      icon: <Video className="w-4 h-4 shrink-0" />,
      accent: 'amber',
      onSelect: () => {
        if (onOpenVideoCreator) {
          onOpenVideoCreator();
        } else {
          setSection('VIDEO');
          setShowPublishComposer((prev) => !prev);
        }
      },
    },
  ];

  return (
    <div
      className={
        embedded
          ? 'relative w-full h-full flex flex-col bg-black text-white overflow-hidden select-none'
          : 'fixed inset-0 z-50 w-full h-screen flex flex-col bg-black text-white overflow-hidden select-none'
      }
    >
      <span className="sr-only">DEFIANCE PULSE HUB</span>

      {/* Marchio riconoscibile DefiancePulse (nome pagina sempre visibile) */}
      <header className="relative z-20 shrink-0 px-4 pt-3 pb-2.5 bg-gradient-to-r from-[#230914] via-[#130912] to-[#07070c] border-b border-rose-500/25 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-rose-500/18 border border-rose-400/45 flex items-center justify-center shrink-0">
            <svg viewBox="0 0 24 24" className="w-5 h-5 text-rose-400" fill="none" aria-hidden="true">
              <path
                d="M3 12h3l2.5-6 3.5 12 3-8 2 2H21"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-white leading-tight truncate">
              Defiance<span className="text-rose-400">Pulse</span>
            </h1>
            <p className="text-xs text-zinc-300 truncate">
              {section === 'VIDEO' ? 'Video e creazioni dal territorio' : 'Musica e ascolto'}
            </p>
          </div>
        </div>

        {!embedded && onClose && (
          <button
            type="button"
            onClick={() => {
              stopAudioEngine();
              setIsPlayingVideo(false);
              onClose();
            }}
            aria-label="Chiudi Defiance Pulse"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-transparent border-0 text-zinc-300 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </header>

      {/* Unica barra categorie a scomparsa con rotazione automatica */}
      <ShowcaseAutoBar
        items={pulseBarItems}
        visible={pulseBarVisible}
        onReveal={() => setPulseBarVisible(true)}
        onHide={() => setPulseBarVisible(false)}
        ariaLabel="Categorie DefiancePulse"
        autoRotate={true}
        accentTheme="rose"
      />

      {/* ====================================================================
          SEZIONE 1: VIDEO A INTERA PAGINA (TIKTOK-STYLE)
         ==================================================================== */}
      {section === 'VIDEO' && currentVideo && (
        <div
          className="relative flex-1 min-h-0 w-full h-full bg-black overflow-hidden touch-none overscroll-none"
          onTouchStart={handleStageTouchStart}
          onTouchMove={handleStageTouchMove}
          onTouchEnd={handleStageTouchEnd}
          onTouchCancel={handleStageTouchCancel}
          onWheel={handleStageWheel}
        >
          {/* Video a tutto schermo (HTML5 / Embed / Canvas Full-Bleed) — controllo Play/Pausa confinato al pulsante centrale */}
          <div
            className="absolute inset-0 w-full h-full bg-black flex items-center justify-center touch-none"
          >
            {resolvedVideoMedia && resolvedVideoMedia.isEmbed ? (
              <>
                <iframe
                  src={resolvedVideoMedia.url}
                  title={currentVideo.title}
                  className="w-full h-full border-0"
                  allowFullScreen
                />
                {/* Fasce laterali trasparenti per permettere sempre lo scorrimento verso le altre pagine anche sopra un video incorporato */}
                <div className="absolute inset-y-0 left-0 w-6 z-10 touch-none bg-transparent" aria-hidden="true" />
                <div className="absolute inset-y-0 right-0 w-6 z-10 touch-none bg-transparent" aria-hidden="true" />
              </>
            ) : resolvedVideoMedia ? (
              <video
                ref={videoElRef}
                src={resolvedVideoMedia.url}
                muted={isMutedVideo}
                playsInline
                autoPlay
                loop
                className="w-full h-full object-cover touch-none"
                onTimeUpdate={(e) => {
                  const v = e.currentTarget;
                  if (v.duration > 0) {
                    setVideoProgressPct((v.currentTime / v.duration) * 100);
                  }
                }}
                onPlay={() => setIsPlayingVideo(true)}
                onPause={() => setIsPlayingVideo(false)}
              />
            ) : (
              <canvas
                ref={videoCanvasRef}
                width={900}
                height={1400}
                data-allow-horizontal-swipe="true"
                className="w-full h-full object-cover block touch-none"
              />
            )}

            {/* Gradiente leggibilità inferiore */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />

            {/* Pulsante fisso centrale Play / Pausa (consente comunque lo scorrimento se trascinato) */}
            {!resolvedVideoMedia?.isEmbed && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-10">
                <button
                  type="button"
                  onClick={handleStageClick}
                  aria-label={isPlayingVideo ? 'Metti in pausa video' : 'Avvia video'}
                  className={`pointer-events-auto w-16 h-16 rounded-full flex items-center justify-center text-white cursor-pointer transition-opacity touch-none ${
                    isPlayingVideo
                      ? 'bg-black/25 hover:bg-black/60 opacity-30 hover:opacity-100'
                      : 'bg-black/60 backdrop-blur-sm opacity-100'
                  }`}
                >
                  {isPlayingVideo ? (
                    <Pause className="w-7 h-7 fill-white" />
                  ) : (
                    <Play className="w-8 h-8 fill-white ml-1" />
                  )}
                </button>
              </div>
            )}

            {heartBurst && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center animate-ping">
                <Heart className="w-20 h-20 text-rose-500 fill-rose-500" />
              </div>
            )}
          </div>

          {/* Rail Azioni TikTok a destra dentro al video */}
          <div className="absolute right-2.5 sm:right-4 top-3 bottom-20 z-20 flex flex-col items-center justify-end gap-2.5 overflow-y-auto no-scrollbar text-white">
            {/* Avatar + Segui Creator */}
            <div className="relative flex flex-col items-center">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleFollowCreator(currentVideo.creator);
                }}
                aria-label={`Segui ${currentVideo.creator}`}
                className="w-11 h-11 rounded-full bg-zinc-900/90 flex items-center justify-center font-black text-xs text-white border-2 border-white cursor-pointer"
              >
                {currentVideo.creator.replace('@', '').slice(0, 2).toUpperCase()}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleFollowCreator(currentVideo.creator);
                }}
                className={`-mt-2.5 w-5 h-5 rounded-full flex items-center justify-center text-white cursor-pointer ${
                  isCreatorFollowed ? 'bg-[#00ff66] text-black' : 'bg-rose-500'
                }`}
                aria-label={isCreatorFollowed ? 'Creator seguito' : 'Segui creator'}
              >
                {isCreatorFollowed ? <UserCheck className="w-3 h-3" /> : <UserPlus className="w-3 h-3" />}
              </button>
            </div>

            {/* Like */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleLikeVideo(currentVideo.id);
              }}
              aria-label="Metti mi piace"
              className="w-10 flex flex-col items-center justify-center gap-1 bg-transparent border-0 p-0 cursor-pointer"
            >
              <Heart
                strokeWidth={2.2}
                className={`w-7 h-7 block mx-auto drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)] transition-transform active:scale-125 ${
                  isLiked ? 'text-rose-500 fill-rose-500' : 'text-white'
                }`}
              />
              <span className="text-[11px] leading-none font-extrabold tabular-nums text-center drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                {likeCount}
              </span>
            </button>

            {/* Commenti */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsCommentsDrawerOpen((prev) => !prev);
              }}
              aria-label="Apri commenti"
              className="flex flex-col items-center gap-0.5 bg-transparent border-0 p-0 cursor-pointer"
            >
              <MessageCircle className="w-7 h-7 text-white drop-shadow" />
              <span className="text-[11px] font-bold drop-shadow">{currentComments.length}</span>
            </button>

            {/* Salva */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleSaveVideo(currentVideo.id);
              }}
              aria-label="Salva video"
              className="flex flex-col items-center gap-0.5 bg-transparent border-0 p-0 cursor-pointer"
            >
              <Bookmark
                className={`w-7 h-7 drop-shadow ${
                  isSaved ? 'text-amber-400 fill-amber-400' : 'text-white'
                }`}
              />
              <span className="text-[11px] font-bold drop-shadow">{isSaved ? 'Salvato' : 'Salva'}</span>
            </button>

            {/* Condividi */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void handleShareVideo(currentVideo);
              }}
              aria-label="Condividi video"
              className="flex flex-col items-center gap-0.5 bg-transparent border-0 p-0 cursor-pointer"
            >
              <Share2 className="w-7 h-7 text-white drop-shadow" />
              <span className="text-[11px] font-bold drop-shadow">{shareCount}</span>
            </button>

            {onLocateVideoOnMap && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onLocateVideoOnMap(currentVideo);
                }}
                aria-label="Mostra video su Mappa"
                title="Centra sulla Mappa 3D"
                className="flex flex-col items-center gap-0.5 bg-transparent border-0 p-0 cursor-pointer text-[#00ff66]"
              >
                <span className="w-8 h-8 rounded-full bg-black/70 border border-[#00ff66]/50 flex items-center justify-center text-sm">📍</span>
                <span className="text-[10px] font-bold drop-shadow">Mappa</span>
              </button>
            )}

            {onOpenCreatorChat && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenCreatorChat(currentVideo);
                }}
                aria-label="Contatta creator in Chat"
                title="Contatta creator in Chat"
                className="flex flex-col items-center gap-0.5 bg-transparent border-0 p-0 cursor-pointer text-sky-300"
              >
                <span className="w-8 h-8 rounded-full bg-black/70 border border-sky-400/50 flex items-center justify-center text-sm">💬</span>
                <span className="text-[10px] font-bold drop-shadow">Chat</span>
              </button>
            )}

            {onVerifyVideoPrice && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onVerifyVideoPrice(currentVideo);
                }}
                aria-label="Verifica prezzo su Track&Trick"
                title="Verifica offerta su Track&Trick"
                className="flex flex-col items-center gap-0.5 bg-transparent border-0 p-0 cursor-pointer text-amber-300"
              >
                <span className="w-8 h-8 rounded-full bg-black/70 border border-amber-400/50 flex items-center justify-center text-sm">🛡️</span>
                <span className="text-[10px] font-bold drop-shadow">Prezzo</span>
              </button>
            )}

            {/* Mute / Audio Video */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsMutedVideo((prev) => !prev);
              }}
              aria-label={isMutedVideo ? 'Attiva audio video' : 'Disattiva audio video'}
              className="flex flex-col items-center gap-0.5 bg-transparent border-0 p-0 cursor-pointer text-white"
            >
              {isMutedVideo ? <VolumeX className="w-6 h-6" /> : <Volume2 className="w-6 h-6 text-[#00ff66]" />}
            </button>

            {/* Disco Musica */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setSection('MUSICA');
              }}
              aria-label="Apri musica DefiancePulse"
              className="w-9 h-9 rounded-full bg-zinc-900/90 flex items-center justify-center text-rose-400 cursor-pointer animate-spin"
              style={{ animationDuration: '6s' }}
              title="Audio & Musica DefiancePulse"
            >
              <Disc3 className="w-5 h-5" />
            </button>

            {/* Scorrimento rapido Su / Giù */}
            {videoReels.length > 1 && (
              <div className="flex flex-col items-center gap-1 pt-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    goToVideoIndex(-1);
                  }}
                  aria-label="Video precedente"
                  className="p-1 bg-black/50 hover:bg-black/80 text-white rounded-full cursor-pointer border-0"
                >
                  <ChevronUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    goToVideoIndex(1);
                  }}
                  aria-label="Video successivo"
                  className="p-1 bg-black/50 hover:bg-black/80 text-white rounded-full cursor-pointer border-0"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {/* Info in basso a sinistra dentro al video (stile TikTok) */}
          <div className="absolute left-3 sm:left-5 right-20 bottom-4 z-20 space-y-1.5 text-white">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => toggleFollowCreator(currentVideo.creator)}
                className="bg-transparent border-0 p-0 text-sm font-black text-white hover:text-[#00ff66] cursor-pointer drop-shadow"
              >
                {currentVideo.creator}
              </button>
              <span className="text-[11px] font-bold text-rose-300">· {currentVideo.category}</span>
              <span className="text-[10px] font-mono text-zinc-300">
                ({activeVideoIdx + 1}/{videoReels.length})
              </span>
            </div>

            <div className="text-sm sm:text-base font-black leading-snug drop-shadow">
              {currentVideo.title}
            </div>

            <button
              type="button"
              onClick={() => setIsDescriptionExpanded((prev) => !prev)}
              className={`text-left bg-transparent border-0 p-0 text-xs text-zinc-200 leading-relaxed cursor-pointer drop-shadow ${
                isDescriptionExpanded ? '' : 'line-clamp-2'
              }`}
            >
              {currentVideo.description}
            </button>

            <button
              type="button"
              onClick={() => setSection('MUSICA')}
              className="flex items-center gap-1.5 bg-transparent border-0 p-0 text-[11px] font-semibold text-zinc-200 hover:text-rose-300 cursor-pointer"
            >
              <Music className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span className="truncate">
                Audio originale · {currentVideo.creator} · Tocca per Musica
              </span>
            </button>

            {pulseAffiliateLinks.length > 0 && (() => {
              const activeAff = pulseAffiliateLinks[activeVideoIdx % pulseAffiliateLinks.length];
              return (
                <button
                  type="button"
                  onClick={async (e) => {
                    e.stopPropagation();
                    const tracked = await resolveTrackedAffiliateGo(activeAff.id, currentCountryCode);
                    const safeUrl = toSafeExternalUrl(tracked.ok ? tracked.data.targetUrl : activeAff.targetUrl);
                    if (!safeUrl) return;
                    setPendingPulseAffiliate({
                      url: safeUrl,
                      domain: activeAff.merchantDomain,
                      productId: activeAff.productId,
                    });
                  }}
                  className="flex items-center gap-1.5 bg-black/65 hover:bg-black/85 border border-white/15 px-2.5 py-1 text-[11px] font-bold text-amber-200 cursor-pointer max-w-full"
                >
                  <ExternalLink className="w-3 h-3 text-[#00ff66] shrink-0" />
                  <span className="truncate">
                    Prodotto esterno non gestito · {activeAff.merchantDomain}
                  </span>
                </button>
              );
            })()}
          </div>

          {pendingPulseAffiliate && (
            <div
              className="absolute inset-0 z-40 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md"
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-full max-w-sm bg-zinc-950 border border-white/15 p-4 text-white space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-white">Stai uscendo da HAVE2WANT PLUS</span>
                  <button
                    type="button"
                    onClick={() => setPendingPulseAffiliate(null)}
                    className="p-1 bg-transparent border-0 text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Offerta <strong className="text-white">{pendingPulseAffiliate.productId}</strong> su{' '}
                  <strong className="text-amber-300">{pendingPulseAffiliate.domain}</strong>. Prodotto esterno non
                  gestito da HAVE2WANT PLUS.
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingPulseAffiliate(null)}
                    className="px-3 py-1.5 bg-zinc-800 text-xs font-bold text-zinc-200 border-0 cursor-pointer"
                  >
                    Annulla
                  </button>
                  <a
                    href={toSafeExternalUrl(pendingPulseAffiliate.url) ?? undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setPendingPulseAffiliate(null)}
                    className="px-3 py-1.5 bg-[#00ff66] text-black text-xs font-black inline-flex items-center gap-1"
                  >
                    <span>Apri sito esterno</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            </div>
          )}

          {/* Barra avanzamento video sul fondo */}
          <div className="absolute inset-x-0 bottom-0 h-1 bg-white/15 z-20">
            <div
              className="h-full bg-rose-500 transition-all duration-200"
              style={{ width: `${Math.min(100, Math.max(0, videoProgressPct))}%` }}
            />
          </div>

          {/* Drawer Commenti dentro al video */}
          {isCommentsDrawerOpen && (
            <div
              className="absolute inset-x-0 bottom-0 z-30 max-h-[62%] bg-zinc-950/95 backdrop-blur-md p-4 flex flex-col gap-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-white">
                  Commenti ({currentComments.length})
                </span>
                <button
                  type="button"
                  onClick={() => setIsCommentsDrawerOpen(false)}
                  className="p-1 bg-transparent border-0 text-zinc-400 hover:text-white cursor-pointer"
                  aria-label="Chiudi commenti"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y space-y-2.5 pr-1">
                {currentComments.length === 0 ? (
                  <p className="text-xs text-zinc-400">
                    Nessun commento ancora. Scrivi il primo commento qui sotto.
                  </p>
                ) : (
                  currentComments.map((c) => (
                    <div key={c.id} className="text-xs space-y-0.5">
                      <span className="font-black text-rose-300">{c.author}</span>
                      <p className="text-zinc-200 break-words">{c.text}</p>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleSubmitComment} className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={commentDraft}
                  onChange={(e) => setCommentDraft(e.target.value)}
                  placeholder="Aggiungi un commento..."
                  className="flex-1 px-3 py-2 bg-zinc-900 border-0 text-xs text-white focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-3 py-2 bg-rose-500 hover:bg-rose-400 border-0 text-white text-xs font-black flex items-center gap-1 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Invia</span>
                </button>
              </form>
            </div>
          )}

          {/* Composer Pubblica Video sovrapposto quando richiesto */}
          {showPublishComposer && (
            <div
              className="absolute inset-x-3 top-3 z-30 max-w-2xl mx-auto max-h-[calc(100%-1.5rem)] overflow-y-auto overscroll-y-contain touch-pan-y bg-zinc-950/95 backdrop-blur-md p-4 rounded-2xl border border-rose-500/25"
              onClick={(e) => e.stopPropagation()}
            >
              <form onSubmit={handlePublishVideo} className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-white">Carica Video su DefiancePulse</span>
                  <button
                    type="button"
                    onClick={() => setShowPublishComposer(false)}
                    className="p-1 bg-transparent border-0 text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={newVideoTitle}
                    onChange={(e) => setNewVideoTitle(e.target.value)}
                    placeholder="Titolo video..."
                    className="flex-1 px-3 py-2 bg-zinc-900 border-0 text-xs text-white focus:outline-none"
                    required
                  />
                  <select
                    value={placementTarget}
                    onChange={(e) => setPlacementTarget(e.target.value as CreatorPlacementTarget)}
                    className="px-3 py-2 bg-zinc-900 border-0 text-xs text-white"
                  >
                    <option value="CREATOR_SPACE">Spazio Video</option>
                    <option value="PIN">Pin Mappa</option>
                    <option value="BANNER">Banner Spot</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="flex items-center gap-2 px-3 py-2 bg-zinc-900 text-xs text-zinc-300 cursor-pointer">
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
                    placeholder="Oppure link video diretto (.mp4 / archive.org)"
                    className="px-3 py-2 bg-zinc-900 border-0 text-xs text-white focus:outline-none"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="px-4 py-2 bg-rose-500 hover:bg-rose-400 border-0 text-white text-xs font-black cursor-pointer"
                  >
                    Pubblica Video
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          SEZIONE 2: MUSICA
         ==================================================================== */}
      {section === 'MUSICA' && currentTrack && (
        <div className="p-4 sm:p-5 overflow-y-auto overscroll-y-contain touch-pan-y space-y-4 flex-1 min-h-0 bg-zinc-950">
          <DisappearingAdBanner disappearAfterMs={9000} placement="defiance_music" countryCode={currentCountryCode} />

          {/* Player Audio Web Audio API */}
          <div className="p-4 bg-zinc-900/60 border-0 space-y-3">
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
                  className="px-4 py-2 bg-rose-500 hover:bg-rose-400 border-0 text-white font-black text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  {isPlayingAudio ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span>{isPlayingAudio ? 'Pausa' : 'Ascolta'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleNextTrack}
                  className="p-2 bg-zinc-900 hover:bg-zinc-800 border-0 text-zinc-200 cursor-pointer"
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
            className="p-3.5 bg-zinc-900/50 border-0 flex flex-col sm:flex-row gap-2"
          >
            <input
              type="text"
              value={newTrackTitle}
              onChange={(e) => setNewTrackTitle(e.target.value)}
              placeholder="Titolo brano..."
              className="flex-1 px-3 py-2 bg-black border-0 text-xs text-white focus:outline-none"
              required
            />
            <input
              type="text"
              value={newTrackArtist}
              onChange={(e) => setNewTrackArtist(e.target.value)}
              placeholder="Artista"
              className="sm:w-44 px-3 py-2 bg-black border-0 text-xs text-white focus:outline-none"
            />
            <button
              type="submit"
              className="px-3.5 py-2 bg-[#00ff66] border-0 text-black text-xs font-black cursor-pointer"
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
                className={`w-full p-3 border-0 text-left flex items-center justify-between cursor-pointer transition-colors ${
                  idx === activeTrackIdx
                    ? 'bg-rose-950/40'
                    : 'bg-zinc-900/45 hover:bg-zinc-900'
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
  );
}
