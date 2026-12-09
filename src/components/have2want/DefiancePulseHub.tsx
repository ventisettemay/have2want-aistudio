import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  X,
  Sparkles,
  Music,
  Video,
  Megaphone,
  Plus,
  CheckCircle2,
  Upload,
  MapPin,
  Tv,
  Heart,
  MessageSquare,
  Share2,
  Globe2,
  ExternalLink,
} from 'lucide-react';
import pulseCoverVideo from '@/assets/images/pulse_cover_video_1796828456084.jpg';
import pulseCoverMusic from '@/assets/images/pulse_cover_music_1796828456345.jpg';
import pulseCoverAudio from '@/assets/images/pulse_cover_audio_1796828457140.jpg';
import { toast } from 'sonner';
import {
  getCountryAdPricingByType,
  getConfiguredLaunchCoefficient,
  setConfiguredLaunchCoefficient,
  AdDurationTier,
} from '@/lib/countryAdvertisingPricing';
import {
  resolveCreatorMediaSource,
  publishSyncMessage,
} from '@/lib/freeServicesConfig';
import {
  publishDefiancePostToCloud,
  subscribeToDefiancePosts,
  toggleDefianceReactionInCloud,
  addDefianceCommentToCloud,
} from '@/lib/firestoreService';
import { WORLD_COUNTRIES } from '@/lib/worldAtlas';
import {
  MediaLengthTier,
  DisappearingAdPayload,
  computeMediaBannerSchedule,
  buildRotatingAdPayload,
  triggerNativePiAdIfAvailable,
} from '@/lib/h2wAdSchema';
import { DisappearingAdBanner, useCommandAdPair } from './DisappearingAdBanner';
import VideoBannerAndPin from './VideoBannerAndPin';
import TextTailsBackdrop from './TextTailsBackdrop';

export type CreatorPlacementTarget = 'PIN' | 'BANNER' | 'CREATOR_SPACE';
export type PulseMediaKind = 'VIDEO' | 'MUSIC_VIDEO' | 'AUDIO';
export type PulseSourceOrigin = 'INTERNAL_USER' | 'EXTERNAL_ARTIST';

interface DefiancePulseHubProps {
  isOpen: boolean;
  onClose?: () => void;
  currentCountryCode?: string;
  initialSection?: PulseSection;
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

type PulseSection = 'VIDEO' | 'MUSICA' | 'CREATOR' | 'PROMOZIONE';

interface VideoCommentItem {
  id: string;
  author: string;
  text: string;
  timestampLabel: string;
}

interface UnifiedPulseMediaItem {
  id: string;
  title: string;
  creator: string;
  mediaKind: PulseMediaKind;
  category: string;
  countryCode: string;
  sourceOrigin: PulseSourceOrigin;
  durationTier: MediaLengthTier;
  durationSec: number;
  description: string;
  mediaUrl?: string;
  posterUrl?: string;
  placement?: CreatorPlacementTarget;
  featured?: boolean;
  likes: number;
  comments: VideoCommentItem[];
}

const PULSE_STORAGE_KEY = 'h2w_pulse_media_v1';

const getDefaultCoverForKind = (kind: PulseMediaKind): string => {
  if (kind === 'MUSIC_VIDEO') return pulseCoverMusic;
  if (kind === 'AUDIO') return pulseCoverAudio;
  return pulseCoverVideo;
};

const INITIAL_MEDIA_ITEMS: UnifiedPulseMediaItem[] = [
  {
    id: 'vid_1',
    title: 'Bottega & Scambio P2P',
    creator: '@bottega_storica',
    mediaKind: 'VIDEO',
    category: 'Video',
    countryCode: 'IT',
    sourceOrigin: 'INTERNAL_USER',
    durationTier: 'SHORT',
    durationSec: 45,
    description: 'Canale video creator e vetrine locali.',
    posterUrl: pulseCoverVideo,
    placement: 'CREATOR_SPACE',
    featured: true,
    likes: 42,
    comments: [
      { id: 'c_1', author: '@falegname_p2p', text: 'Ottima iniziativa locale.', timestampLabel: 'Oggi' },
    ],
  },
  {
    id: 'mv_1',
    title: 'Showcase Video Musicale Live',
    creator: '@defiance_sound',
    mediaKind: 'MUSIC_VIDEO',
    category: 'Video Musicale',
    countryCode: 'GLOBAL',
    sourceOrigin: 'EXTERNAL_ARTIST',
    durationTier: 'LONG',
    durationSec: 185,
    description: 'Sezione MP4 & video musicali indipendenti.',
    posterUrl: pulseCoverMusic,
    placement: 'BANNER',
    featured: true,
    likes: 31,
    comments: [],
  },
  {
    id: 'aud_1',
    title: 'Rotazione Audio & Podcast',
    creator: '@atelier_sonoro',
    mediaKind: 'AUDIO',
    category: 'Musica',
    countryCode: 'IT',
    sourceOrigin: 'INTERNAL_USER',
    durationTier: 'LONG',
    durationSec: 164,
    description: 'Inserisci un URL diretto o file audio per ascoltare.',
    posterUrl: pulseCoverAudio,
    placement: 'CREATOR_SPACE',
    featured: false,
    likes: 19,
    comments: [],
  },
];

function loadSavedMediaItems(): UnifiedPulseMediaItem[] {
  if (typeof localStorage === 'undefined') return INITIAL_MEDIA_ITEMS;
  try {
    const raw = localStorage.getItem(PULSE_STORAGE_KEY);
    if (!raw) return INITIAL_MEDIA_ITEMS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return INITIAL_MEDIA_ITEMS;
    const valid = parsed.filter(
      (item: any) => item && typeof item.id === 'string' && typeof item.title === 'string'
    );
    return valid.length > 0 ? valid : INITIAL_MEDIA_ITEMS;
  } catch {
    return INITIAL_MEDIA_ITEMS;
  }
}

export default function DefiancePulseHub({
  isOpen,
  onClose,
  currentCountryCode = 'IT',
  initialSection = 'VIDEO',
  externalCreatorVideos = [],
  onOpenVideoCreator,
  onPublishCreatorPromo,
  embedded = false,
}: DefiancePulseHubProps) {
  const [section, setSection] = useState<PulseSection>(initialSection);

  // Feed unificato Video, Video Musicali & Musica
  const [mediaItems, setMediaItems] = useState<UnifiedPulseMediaItem[]>(loadSavedMediaItems);
  const [activeMediaId, setActiveMediaId] = useState<string>(() => loadSavedMediaItems()[0]?.id || 'vid_1');
  const [mediaKindFilter, setMediaKindFilter] = useState<'ALL' | PulseMediaKind>('ALL');
  const [countryFilter, setCountryFilter] = useState<string>('ALL');
  const [selectedCreatorFilter, setSelectedCreatorFilter] = useState<string>('ALL');

  const [likedIds, setLikedIds] = useState<Record<string, boolean>>({});
  const [showCommentsDrawer, setShowCommentsDrawer] = useState(false);
  const [showCountryOverlaySelect, setShowCountryOverlaySelect] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');

  // Banner pubblicitario a scomparsa durante riproduzione media (1 breve / 2 lungo)
  const [playerOverlayAd, setPlayerOverlayAd] = useState<DisappearingAdPayload | null>(null);
  const firedMediaSlotsRef = useRef<Record<string, Set<number>>>({});

  // Schema 1+1 per comandi pubblicazione (LOAD al cambio/apertura form + PUBLISH su invio)
  const {
    activeAd: commandAd,
    triggerLoadAd,
    triggerPublishAd,
    clearAd: clearCommandAd,
  } = useCommandAdPair('Pubblicazione Media Pulse');

  // Form inserimento unificato (Video, Video Musicali, Musica — 195 paesi, URL o file locale)
  const [newTitle, setNewTitle] = useState('');
  const [newArtistHandle, setNewArtistHandle] = useState('');
  const [newMediaKind, setNewMediaKind] = useState<PulseMediaKind>('VIDEO');
  const [newCountryCode, setNewCountryCode] = useState<string>(currentCountryCode || 'GLOBAL');
  const [newSourceOrigin, setNewSourceOrigin] = useState<PulseSourceOrigin>('INTERNAL_USER');
  const [newDurationTier, setNewDurationTier] = useState<MediaLengthTier>('SHORT');
  const [remoteMediaUrl, setRemoteMediaUrl] = useState('');
  const [remotePosterUrl, setRemotePosterUrl] = useState('');
  const [localMediaFile, setLocalMediaFile] = useState<File | null>(null);
  const [placementTarget, setPlacementTarget] = useState<CreatorPlacementTarget>('CREATOR_SPACE');
  const createdObjectUrlsRef = useRef<string[]>([]);

  // Promozione Creator
  const [promoDuration, setPromoDuration] = useState<AdDurationTier>('WEEKLY');
  const [launchCoeff, setLaunchCoeff] = useState<number>(() => getConfiguredLaunchCoefficient());

  useEffect(() => {
    if (isOpen || embedded) {
      setSection(initialSection);
    }
  }, [isOpen, embedded, initialSection]);

  // Persistenza locale sicura (esclude ObjectURL blob temporanei)
  useEffect(() => {
    if (typeof localStorage === 'undefined') return;
    try {
      const serializable = mediaItems.map((item) => ({
        ...item,
        mediaUrl: item.mediaUrl?.startsWith('blob:') ? undefined : item.mediaUrl,
      }));
      localStorage.setItem(PULSE_STORAGE_KEY, JSON.stringify(serializable));
    } catch {
      // ignore storage quota errors
    }
  }, [mediaItems]);

  // Sync Firestore Defiance Posts
  useEffect(() => {
    if (!isOpen && !embedded) return;
    const unsub = subscribeToDefiancePosts((cloudPosts) => {
      if (!cloudPosts || cloudPosts.length === 0) return;
      setMediaItems((prev) => {
        const localOnly = prev.filter((item) => !cloudPosts.some((cp) => cp.id === item.id));
        const mapped: UnifiedPulseMediaItem[] = cloudPosts.map((cp) => {
          const tagLower = (cp.tag || '').toLowerCase();
          const kind: PulseMediaKind = tagLower.includes('audio') || tagLower.includes('musica')
            ? tagLower.includes('video')
              ? 'MUSIC_VIDEO'
              : 'AUDIO'
            : 'VIDEO';
          return {
            id: cp.id,
            title: cp.title,
            creator: cp.authorHandle || '@pioneer_creator',
            mediaKind: kind,
            category: cp.tag || 'Video',
            countryCode: 'GLOBAL',
            sourceOrigin: 'INTERNAL_USER',
            durationTier: 'SHORT',
            durationSec: 60,
            description: cp.description || 'Pubblicato su Defiance Pulse',
            mediaUrl: cp.mediaUrl || undefined,
            placement: cp.placement || 'CREATOR_SPACE',
            featured: true,
            likes: Number(cp.likesCount || 1),
            comments: [],
          };
        });
        return [...mapped, ...localOnly];
      });
    });
    return () => unsub();
  }, [isOpen, embedded]);

  // Video provenienti da VideoCreator esterno
  useEffect(() => {
    if (!externalCreatorVideos || externalCreatorVideos.length === 0) return;
    setMediaItems((prev) => {
      const existingIds = new Set(prev.map((v) => v.id));
      const additions: UnifiedPulseMediaItem[] = externalCreatorVideos
        .filter((v) => !existingIds.has(v.id))
        .map((v) => ({
          id: v.id,
          title: v.title || 'Nuovo Video Creator',
          creator: v.creator || '@creator_defiance',
          mediaKind: 'VIDEO',
          category: v.category || 'Video',
          countryCode: currentCountryCode || 'GLOBAL',
          sourceOrigin: 'INTERNAL_USER',
          durationTier: 'SHORT',
          durationSec: 30,
          description: 'Creato con Video Creator H2W',
          mediaUrl: v.mediaUrl,
          placement: 'CREATOR_SPACE',
          featured: true,
          likes: 1,
          comments: [],
        }));
      if (additions.length > 0) {
        setActiveMediaId(additions[0].id);
        return [...additions, ...prev];
      }
      return prev;
    });
  }, [externalCreatorVideos, currentCountryCode]);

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

  // Quando l'utente entra in CREATOR o apre il form musica: trigger fase 1 (LOAD) dello schema 1+1
  const handleSelectSection = useCallback(
    (next: PulseSection) => {
      setSection(next);
      if (next === 'CREATOR') {
        triggerLoadAd();
      }
      if (next === 'MUSICA') {
        setMediaKindFilter('AUDIO');
      } else if (next === 'VIDEO' && mediaKindFilter === 'AUDIO') {
        setMediaKindFilter('ALL');
      }
    },
    [mediaKindFilter, triggerLoadAd]
  );

  // Gestione trigger banner a scomparsa 1 (breve) o 2 (lungo) durante riproduzione media
  const handlePlayerTimeUpdate = useCallback(
    (item: UnifiedPulseMediaItem, currentSec: number, rawDurationSec: number) => {
      const effectiveDuration =
        Number.isFinite(rawDurationSec) && rawDurationSec > 5 ? rawDurationSec : item.durationSec;
      const schedule = computeMediaBannerSchedule(effectiveDuration, item.durationTier);
      if (!firedMediaSlotsRef.current[item.id]) {
        firedMediaSlotsRef.current[item.id] = new Set();
      }
      const fired = firedMediaSlotsRef.current[item.id];
      for (const slot of schedule) {
        if (currentSec >= slot.triggerAtSec && !fired.has(slot.slotIndex)) {
          fired.add(slot.slotIndex);
          const payload = buildRotatingAdPayload({ slotIndex: slot.slotIndex });
          setPlayerOverlayAd(payload);
          void triggerNativePiAdIfAvailable('interstitial');
          break;
        }
      }
    },
    []
  );

  const handlePlayerPlayStart = useCallback((item: UnifiedPulseMediaItem) => {
    if (!item.mediaUrl) return;
    const resolved = resolveCreatorMediaSource(item.mediaUrl);
    if (resolved?.isEmbed || resolved?.kind === 'external_url') {
      // Per iframe/embed senza timeupdate HTML5 attiva subito il primo banner a scomparsa
      if (!firedMediaSlotsRef.current[item.id]) {
        firedMediaSlotsRef.current[item.id] = new Set();
      }
      const fired = firedMediaSlotsRef.current[item.id];
      if (!fired.has(1)) {
        fired.add(1);
        setPlayerOverlayAd(buildRotatingAdPayload({ slotIndex: 1 }));
        void triggerNativePiAdIfAvailable('interstitial');
      }
    }
  }, []);

  if (!isOpen && !embedded) return null;

  const filteredMedia = mediaItems.filter((item) => {
    if (section === 'MUSICA' && item.mediaKind === 'VIDEO' && mediaKindFilter === 'ALL') {
      // Nella scheda Musica priorità a Musica e Video Musicali
      return true;
    }
    if (mediaKindFilter !== 'ALL' && item.mediaKind !== mediaKindFilter) return false;
    if (countryFilter !== 'ALL' && item.countryCode !== countryFilter) return false;
    if (selectedCreatorFilter === 'FEATURED' && !item.featured) return false;
    if (
      selectedCreatorFilter !== 'ALL' &&
      selectedCreatorFilter !== 'FEATURED' &&
      item.creator !== selectedCreatorFilter
    ) {
      return false;
    }
    return true;
  });

  const activeMedia =
    filteredMedia.find((m) => m.id === activeMediaId) ||
    filteredMedia[0] ||
    mediaItems[0];

  const featuredCreators = Array.from(new Set(mediaItems.map((m) => m.creator)));
  const activeCountryCodes = Array.from(new Set(mediaItems.map((m) => m.countryCode)));

  const handleToggleLike = (id: string) => {
    const alreadyLiked = Boolean(likedIds[id]);
    setLikedIds((prev) => ({ ...prev, [id]: !alreadyLiked }));
    setMediaItems((prev) =>
      prev.map((m) =>
        m.id === id ? { ...m, likes: Math.max(0, m.likes + (alreadyLiked ? -1 : 1)) } : m
      )
    );
    void toggleDefianceReactionInCloud(id).catch(() => {});
  };

  const handleAddComment = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = commentDraft.trim();
    if (!cleaned || !activeMedia) return;
    const newComment: VideoCommentItem = {
      id: `cmt_${Date.now()}`,
      author: '@pioneer_viewer',
      text: cleaned,
      timestampLabel: 'Ora',
    };
    setMediaItems((prev) =>
      prev.map((m) =>
        m.id === activeMedia.id ? { ...m, comments: [newComment, ...m.comments] } : m
      )
    );
    setCommentDraft('');
    void addDefianceCommentToCloud(activeMedia.id, cleaned, '@pioneer_viewer').catch(() => {});
    toast.success('Commento pubblicato');
  };

  const handleShareMedia = async (item: UnifiedPulseMediaItem) => {
    const shareText = `${item.title} (${item.creator}) su Have2Want Defiance Pulse`;
    try {
      if (typeof navigator !== 'undefined' && typeof (navigator as any).share === 'function') {
        await (navigator as any).share({
          title: item.title,
          text: shareText,
          url: item.mediaUrl || window.location.href,
        });
        toast.success('Contenuto condiviso');
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(item.mediaUrl || shareText);
        toast.success('Link copiato negli appunti');
        return;
      }
    } catch {
      // ignore cancel
    }
    toast.info(shareText);
  };

  const handlePublishUnifiedMedia = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    const resolved = resolveCreatorMediaSource(localMediaFile || remoteMediaUrl);
    if (!resolved) {
      toast.error('Inserisci un URL valido (http/https) o carica un file Video/Audio');
      return;
    }

    if (resolved.kind === 'object_url') {
      createdObjectUrlsRef.current.push(resolved.url);
    }

    const inferredKind: PulseMediaKind =
      resolved.mediaType === 'audio' ? 'AUDIO' : newMediaKind;
    const categoryLabel =
      inferredKind === 'AUDIO'
        ? 'Musica'
        : inferredKind === 'MUSIC_VIDEO'
        ? 'Video Musicale'
        : 'Video';
    const creatorHandle = newArtistHandle.trim()
      ? newArtistHandle.trim().startsWith('@')
        ? newArtistHandle.trim()
        : `@${newArtistHandle.trim()}`
      : '@pioneer_creator';

    const newItemId = `pulse_${Date.now()}`;
    const newItem: UnifiedPulseMediaItem = {
      id: newItemId,
      title: newTitle.trim(),
      creator: creatorHandle,
      mediaKind: inferredKind,
      category: categoryLabel,
      countryCode: newCountryCode || 'GLOBAL',
      sourceOrigin: newSourceOrigin,
      durationTier: newDurationTier,
      durationSec: newDurationTier === 'LONG' ? 180 : 45,
      description: `${newCountryCode} · ${placementTarget}`,
      mediaUrl: resolved.url,
      posterUrl: remotePosterUrl.trim() || undefined,
      placement: placementTarget,
      featured: true,
      likes: 1,
      comments: [],
    };

    setMediaItems((prev) => [newItem, ...prev]);
    setActiveMediaId(newItemId);
    setMediaKindFilter('ALL');

    // Schema 1+1: fase 2 (PUBLISH) banner a scomparsa
    triggerPublishAd();

    void publishDefiancePostToCloud({
      id: newItemId,
      title: newItem.title,
      kind: 'reel',
      authorHandle: creatorHandle,
      tag: categoryLabel,
      description: newItem.description,
      mediaUrl: resolved.url.startsWith('blob:') ? '' : resolved.url,
      placement: placementTarget,
    }).catch(() => {});

    publishSyncMessage('CREATOR_PROMO_PUBLISHED', {
      id: newItemId,
      title: newItem.title,
      mediaUrl: resolved.url,
      placement: placementTarget,
    });

    if (onPublishCreatorPromo) {
      onPublishCreatorPromo({
        id: newItemId,
        title: newItem.title,
        mediaUrl: resolved.url,
        placement: placementTarget,
      });
    }

    setNewTitle('');
    setNewArtistHandle('');
    setRemoteMediaUrl('');
    setRemotePosterUrl('');
    setLocalMediaFile(null);
    setSection(inferredKind === 'AUDIO' ? 'MUSICA' : 'VIDEO');
    toast.success(`"${newItem.title}" pubblicato in Defiance Pulse`);
  };

  const promoPricing = getCountryAdPricingByType(
    currentCountryCode || 'IT',
    'CREATOR_PROMO',
    promoDuration,
    launchCoeff
  );

  const isPlayerSection = section === 'VIDEO' || section === 'MUSICA';

  return (
    <div
      className={
        embedded
          ? 'w-full h-full flex flex-col bg-black text-white overflow-hidden relative'
          : 'fixed inset-0 z-50 flex flex-col bg-black text-white overflow-hidden animate-in fade-in duration-200'
      }
    >
      <div className="relative w-full h-full bg-black flex flex-col overflow-hidden text-white">
        <TextTailsBackdrop showLogo={false} className="absolute inset-0 opacity-10 pointer-events-none" />

        {/* Barra superiore compatta semi-trasparente: DEFIANCE PULSE + Selettore + Controlli */}
        <div className="relative z-30 px-3 sm:px-5 py-2.5 bg-black/90 backdrop-blur-md border-b border-zinc-900 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 shrink-0">
            <div className="w-8 h-8 rounded-xl bg-rose-500/20 border border-rose-400/50 flex items-center justify-center text-rose-300">
              <Video className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs sm:text-sm font-black uppercase tracking-wider text-white">
                DEFIANCE PULSE
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'ALL', label: 'Tutti' },
                { id: 'VIDEO', label: 'Video' },
                { id: 'MUSIC_VIDEO', label: 'Video Musicali' },
                { id: 'AUDIO', label: 'Musica' },
              ] as const
            ).map((f) => {
              const active = isPlayerSection && mediaKindFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setMediaKindFilter(f.id);
                    handleSelectSection(f.id === 'AUDIO' ? 'MUSICA' : 'VIDEO');
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black whitespace-nowrap cursor-pointer border transition-colors ${
                    active
                      ? 'bg-[#00ff66] text-black border-[#00ff66]'
                      : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenVideoCreator && (
              <button
                type="button"
                onClick={onOpenVideoCreator}
                className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-800 cursor-pointer hidden sm:inline-flex items-center gap-1"
                title="Crea Video Defiance"
              >
                <Sparkles className="w-3.5 h-3.5 text-rose-400" />
                <span>Creator Studio</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => handleSelectSection(section === 'CREATOR' ? 'VIDEO' : 'CREATOR')}
              className={`w-9 h-9 rounded-xl font-black flex items-center justify-center cursor-pointer border transition-colors ${
                section === 'CREATOR'
                  ? 'bg-rose-500 text-white border-rose-400'
                  : 'bg-[#00ff66] hover:bg-[#00e65c] text-black border-[#00ff66]'
              }`}
              title={section === 'CREATOR' ? 'Torna al Player' : 'Carica Video Utente o Link Esterno'}
              aria-label="Creator Studio"
            >
              {section === 'CREATOR' ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4 stroke-[3]" />}
            </button>
            {!embedded && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="w-9 h-9 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white border border-zinc-800 flex items-center justify-center cursor-pointer transition-colors"
                title="Chiudi Defiance Pulse"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Body con margine inferiore pb-24 sopra la barra HUD */}
        <div className="relative z-10 p-3 sm:p-4 overflow-y-auto space-y-4 flex-1 pb-24">
          {commandAd && (
            <DisappearingAdBanner
              ad={commandAd}
              onDismiss={clearCommandAd}
              variant="inline"
            />
          )}

          {isPlayerSection && activeMedia && (
            <div className="space-y-4">
              {/* PLAYER STILE TIKTOK A SCHERMO INTERO PULITO */}
              <div className="relative rounded-3xl overflow-hidden bg-black border border-zinc-800 min-h-[62vh] sm:min-h-[74vh] w-full flex items-center justify-center shadow-2xl">
                {/* Banner Pi Ads / H2W a scomparsa (1 breve / 2 lungo) */}
                <DisappearingAdBanner
                  ad={playerOverlayAd}
                  onDismiss={() => setPlayerOverlayAd(null)}
                  variant="overlay"
                />

                {activeMedia.mediaUrl ? (
                  <div className="w-full h-full">
                    <VideoBannerAndPin
                      mode={activeMedia.placement === 'PIN' ? 'PIN' : 'BANNER'}
                      adId={activeMedia.id}
                      title={activeMedia.title}
                      subtitle={activeMedia.creator}
                      videoUrl={activeMedia.mediaUrl}
                      posterUrl={activeMedia.posterUrl || getDefaultCoverForKind(activeMedia.mediaKind)}
                      badgeText={activeMedia.category}
                      mediaKindHint={activeMedia.mediaKind}
                      onPlayStateChange={(playing) => {
                        if (playing) handlePlayerPlayStart(activeMedia);
                      }}
                      onTimeUpdateSec={(curr, dur) => handlePlayerTimeUpdate(activeMedia, curr, dur)}
                    />
                  </div>
                ) : (
                  <div
                    onClick={() => handleSelectSection('CREATOR')}
                    className="relative w-full h-full cursor-pointer group"
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') handleSelectSection('CREATOR');
                    }}
                  >
                    <img
                      src={activeMedia.posterUrl || getDefaultCoverForKind(activeMedia.mediaKind)}
                      alt={activeMedia.title}
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/30" />
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="px-3.5 py-2 rounded-full bg-black/75 backdrop-blur-md border border-[#00ff66]/60 text-xs font-black text-white flex items-center gap-1.5 shadow-xl">
                        <Plus className="w-3.5 h-3.5 text-[#00ff66]" />
                        <span>Carica Video / URL</span>
                      </span>
                    </div>
                  </div>
                )}

                {/* Comandi interni sul lato destro sopra al video: Mi piace, Condividi, Link Artista, Filtro 195 Paesi */}
                <div className="absolute right-2.5 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleLike(activeMedia.id);
                    }}
                    className={`w-10 h-10 rounded-full backdrop-blur-md border flex flex-col items-center justify-center cursor-pointer transition-colors ${
                      likedIds[activeMedia.id]
                        ? 'bg-rose-500/80 border-rose-300 text-white'
                        : 'bg-black/65 border-white/20 text-white hover:border-rose-400'
                    }`}
                    title="Mi piace"
                    aria-label="Mi piace"
                  >
                    <Heart className={`w-4 h-4 ${likedIds[activeMedia.id] ? 'fill-white' : ''}`} />
                    <span className="text-[9px] font-bold leading-none mt-0.5 tabular-nums">{activeMedia.likes}</span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleShareMedia(activeMedia);
                    }}
                    className="w-10 h-10 rounded-full bg-black/65 backdrop-blur-md border border-white/20 text-white hover:border-[#00ff66] flex items-center justify-center cursor-pointer transition-colors"
                    title="Condividi"
                    aria-label="Condividi"
                  >
                    <Share2 className="w-4 h-4 text-[#00ff66]" />
                    <span className="sr-only">Condividi</span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowCommentsDrawer((prev) => !prev);
                    }}
                    className="w-10 h-10 rounded-full bg-black/65 backdrop-blur-md border border-white/20 text-white hover:border-sky-400 flex items-center justify-center cursor-pointer transition-colors"
                    title="Link Artista / Commenti"
                    aria-label="Link Artista"
                  >
                    {activeMedia.mediaUrl && !activeMedia.mediaUrl.startsWith('blob:') ? (
                      <ExternalLink className="w-4 h-4 text-sky-300" />
                    ) : (
                      <MessageSquare className="w-4 h-4 text-sky-300" />
                    )}
                    <span className="sr-only">Commenti</span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowCountryOverlaySelect((prev) => !prev);
                    }}
                    className={`w-10 h-10 rounded-full backdrop-blur-md border flex flex-col items-center justify-center cursor-pointer transition-colors ${
                      countryFilter !== 'ALL'
                        ? 'bg-[#00ff66]/85 border-[#00ff66] text-black'
                        : 'bg-black/65 border-white/20 text-white hover:border-[#00ff66]'
                    }`}
                    title="Filtro 195 Paesi"
                    aria-label="Filtro 195 Paesi"
                  >
                    <Globe2 className="w-4 h-4" />
                    <span className="text-[8px] font-mono leading-none mt-0.5">
                      {countryFilter === 'ALL' ? '195' : countryFilter}
                    </span>
                  </button>
                </div>

                {/* Menu rapido Filtro 195 Paesi in overlay */}
                {showCountryOverlaySelect && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-14 bottom-12 z-30 bg-black/95 border border-zinc-700 rounded-xl p-2 shadow-2xl"
                  >
                    <select
                      aria-label="Filtra per paese"
                      value={countryFilter}
                      onChange={(e) => {
                        setCountryFilter(e.target.value);
                        setShowCountryOverlaySelect(false);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs font-bold text-white"
                    >
                      <option value="ALL">195 Paesi (Tutti)</option>
                      {WORLD_COUNTRIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.name} ({c.code})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* In basso a sinistra sopra al video: SOLO 1 riga autore e titolo */}
                <div className="absolute bottom-2.5 left-3 right-14 z-10 pointer-events-none">
                  <div className="inline-block max-w-full px-2.5 py-1 rounded-lg bg-black/65 backdrop-blur-sm text-xs font-bold text-white truncate">
                    {activeMedia.creator} · {activeMedia.title}
                  </div>
                </div>
              </div>

              {showCommentsDrawer && (
                <div className="p-3 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-zinc-200">
                      Commenti ({activeMedia.comments.length})
                    </span>
                    {activeMedia.mediaUrl && !activeMedia.mediaUrl.startsWith('blob:') && (
                      <a
                        href={activeMedia.mediaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sky-300 font-bold flex items-center gap-1 hover:underline"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Apri Link Artista</span>
                      </a>
                    )}
                  </div>
                  <form onSubmit={handleAddComment} className="flex gap-2">
                    <input
                      type="text"
                      value={commentDraft}
                      onChange={(e) => setCommentDraft(e.target.value)}
                      placeholder="Scrivi un commento..."
                      className="flex-1 px-3 py-1.5 rounded-xl bg-black border border-zinc-700 text-xs text-white placeholder-zinc-500 focus:border-[#00ff66] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-xl bg-[#00ff66] text-black text-xs font-black cursor-pointer"
                    >
                      Invia
                    </button>
                  </form>
                  {activeMedia.comments.slice(0, 4).map((c) => (
                    <div key={c.id} className="px-2.5 py-1.5 rounded-lg bg-black border border-zinc-800 text-xs flex justify-between gap-2">
                      <span className="text-zinc-200 truncate">
                        <strong className="text-[#00ff66] mr-1.5">{c.author}</strong>
                        {c.text}
                      </span>
                      <span className="text-[11px] text-zinc-500 shrink-0">{c.timestampLabel}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* SUBITO SOTTO IL PLAYER: Griglia pulita (anteprima immagine grande + titolo su 1 riga) */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {filteredMedia.map((m) => {
                  const isActive = m.id === activeMedia.id;
                  const thumb = m.posterUrl || getDefaultCoverForKind(m.mediaKind);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setActiveMediaId(m.id)}
                      className={`group rounded-2xl overflow-hidden border text-left cursor-pointer transition-all bg-zinc-900/50 ${
                        isActive
                          ? 'border-[#00ff66] ring-1 ring-[#00ff66]/50'
                          : 'border-zinc-800/80 hover:border-zinc-600'
                      }`}
                    >
                      <div className="aspect-video w-full overflow-hidden bg-black">
                        <img
                          src={thumb}
                          alt={m.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </div>
                      <div className="px-2.5 py-2 text-xs font-bold text-white truncate">
                        {m.title}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {section === 'CREATOR' && (
            <div className="space-y-4">
              <form
                onSubmit={handlePublishUnifiedMedia}
                className="p-4 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-[#00ff66] uppercase">
                    Video Utenti &amp; Link Esterni (195 Paesi)
                  </span>
                  <span className="text-[11px] text-zinc-400">Pi Ads / H2W (1+1)</span>
                </div>

                {/* Carica File Utente O Incolla Link Esterno sullo stesso schermo */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="flex items-center justify-center gap-2 px-3 py-3 rounded-xl bg-[#00ff66]/10 border border-[#00ff66]/50 text-xs font-black text-[#00ff66] cursor-pointer hover:bg-[#00ff66]/20">
                    <Upload className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      {localMediaFile ? localMediaFile.name : 'Carica Video / Audio (Utente)'}
                    </span>
                    <input
                      type="file"
                      accept="video/*,audio/*"
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        setLocalMediaFile(f);
                        setNewSourceOrigin('INTERNAL_USER');
                        if (f && !newTitle.trim()) {
                          setNewTitle(f.name.replace(/\.[^/.]+$/, ''));
                        }
                      }}
                      className="hidden"
                    />
                  </label>

                  <input
                    type="url"
                    value={remoteMediaUrl}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRemoteMediaUrl(val);
                      if (val.trim()) setNewSourceOrigin('EXTERNAL_ARTIST');
                    }}
                    placeholder="Incolla Link Esterno (URL MP4 / Audio)"
                    className="px-3 py-3 rounded-xl bg-black border border-zinc-700 text-xs text-white placeholder-zinc-400 focus:border-[#00ff66] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Titolo (1 riga)..."
                    className="px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white placeholder-zinc-500 focus:border-[#00ff66] focus:outline-none"
                    required
                  />
                  <input
                    type="text"
                    value={newArtistHandle}
                    onChange={(e) => setNewArtistHandle(e.target.value)}
                    placeholder="@autore o artista"
                    className="px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white placeholder-zinc-500 focus:border-[#00ff66] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={newMediaKind}
                    onChange={(e) => setNewMediaKind(e.target.value as PulseMediaKind)}
                    className="px-2.5 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white"
                  >
                    <option value="VIDEO">Video</option>
                    <option value="MUSIC_VIDEO">Video Musicale</option>
                    <option value="AUDIO">Musica</option>
                  </select>

                  <select
                    value={newCountryCode}
                    onChange={(e) => setNewCountryCode(e.target.value)}
                    className="px-2.5 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white"
                  >
                    <option value="GLOBAL">195 Paesi</option>
                    {WORLD_COUNTRIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.name} ({c.code})
                      </option>
                    ))}
                  </select>

                  <select
                    value={newDurationTier}
                    onChange={(e) => setNewDurationTier(e.target.value as MediaLengthTier)}
                    className="px-2.5 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white"
                  >
                    <option value="SHORT">Breve (1 spot)</option>
                    <option value="LONG">Lungo (2 spot)</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setSection('PROMOZIONE')}
                    className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-[11px] font-bold text-amber-300 cursor-pointer"
                  >
                    Promozione
                  </button>

                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] text-black text-xs font-black flex items-center gap-1.5 cursor-pointer ml-auto"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Pubblica in Pulse</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {section === 'PROMOZIONE' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-zinc-900/75 border border-amber-500/40 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-black uppercase tracking-widest text-amber-400">
                      SPINTA CONTENUTI CREATOR &amp; MUSICA
                    </div>
                    <h3 className="text-sm font-black text-white">
                      {promoPricing.countryName} ({promoPricing.countryCode}) · {promoPricing.trafficTierLabel}
                    </h3>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {(['DAILY', 'WEEKLY', 'MONTHLY'] as const).map((tier) => (
                      <button
                        key={tier}
                        type="button"
                        onClick={() => setPromoDuration(tier)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-black cursor-pointer border ${
                          promoDuration === tier
                            ? 'bg-amber-400 text-black border-amber-300'
                            : 'bg-black text-zinc-300 border-zinc-700'
                        }`}
                      >
                        {tier === 'DAILY' ? 'Giorno' : tier === 'WEEKLY' ? 'Settimana' : 'Mese'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-black/70 border border-zinc-800 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-300 font-bold">Coefficiente Lancio Pioneer</span>
                    <span className="font-mono font-black text-[#00ff66] tabular-nums">{launchCoeff.toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={1.0}
                    step={0.05}
                    value={launchCoeff}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setLaunchCoeff(val);
                      setConfiguredLaunchCoefficient(val);
                    }}
                    className="w-full accent-[#00ff66]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3 tabular-nums">
                  <div className="p-3 rounded-xl bg-black border border-zinc-800">
                    <div className="text-[10px] text-zinc-400 uppercase">Quota Netta in Pi</div>
                    <div className="text-xl font-black font-mono text-[#00ff66]">
                      {promoPricing.currentPricePi} π
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-black border border-zinc-800">
                    <div className="text-[10px] text-zinc-400 uppercase">Circuito di Pagamento</div>
                    <div className="text-sm font-black text-amber-300 mt-1 flex items-center gap-1">
                      <span>Solo Pi Coin (π)</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 text-[11px] text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Spinta organica per Video, Video Musicali e Brani Audio su 195 paesi.</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
