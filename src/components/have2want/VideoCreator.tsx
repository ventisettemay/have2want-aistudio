// Video Creator AI — AI Testuale a sinistra (con consenso non-responsabilità al primo ingresso) + predisposizioni video in basso
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { toast } from 'sonner';
import {
  X,
  Play,
  Pause,
  Download,
  Save,
  Trash2,
  Film,
  Music,
  Sparkles,
  Plus,
  SlidersHorizontal,
  Loader2,
  Upload,
  ShieldCheck,
  Send,
} from 'lucide-react';
import { resolveApiUrl } from '@/lib/apiConfig';
import { getClientAuthHeaders } from '@/lib/clientAuthHeaders';
import { getCurrentPiAccessToken } from '@/lib/piSdkService';
import { publishDefiancePostToCloud } from '@/lib/firestoreService';
import { publishSyncMessage } from '@/lib/freeServicesConfig';
import { resolvePricingCountryCode } from '@/lib/priceLockClient';
import { CREATOR_DISCLAIMER_STORAGE_KEY } from './CreativeStudio';
import DisappearingAdBanner from './DisappearingAdBanner';

export type VideoFormat = '16:9' | '9:16' | '1:1' | '4:3' | 'custom';

const FORMAT_DIMENSIONS: Record<VideoFormat, { w: number; h: number }> = {
  '16:9': { w: 1280, h: 720 },
  '9:16': { w: 720, h: 1280 },
  '1:1': { w: 1080, h: 1080 },
  '4:3': { w: 1080, h: 810 },
  custom: { w: 1280, h: 720 },
};

const MUSIC_MOODS = [
  { id: 'none', label: 'Nessuna musica', freqs: [] as number[] },
  { id: 'ambient', label: 'Ambient Synth', freqs: [216, 270, 324] },
  { id: 'pulse', label: 'Pulse Elettronico', freqs: [261.63, 329.63, 392.0] },
  { id: 'lofi', label: 'Lo-Fi Chill', freqs: [196.0, 246.94, 293.66] },
];

const VIDEO_BOTTOM_PRESETS: Array<{
  id: string;
  kind: string;
  label: string;
  format: VideoFormat;
  duration: number;
  mood: string;
  title: string;
  subtitle: string;
  accent: string;
  previewImage: string;
}> = [
  {
    id: 'preset_reel_9_16',
    kind: 'Reel Verticale',
    label: 'Reel Defiance 9:16',
    format: '9:16',
    duration: 6,
    mood: 'pulse',
    title: 'Novità su DefiancePulse',
    subtitle: 'Scopri dal vivo · Pagamento in Pi',
    accent: '#00ff66',
    previewImage: '/templates/preset_reel_9_16.svg',
  },
  {
    id: 'preset_spot_16_9',
    kind: 'Pubblicità Video',
    label: 'Spot Promo 16:9',
    format: '16:9',
    duration: 8,
    mood: 'ambient',
    title: 'Promo Attività H2W',
    subtitle: 'Offerta attiva sul territorio',
    accent: '#38bdf8',
    previewImage: '/templates/preset_spot_16_9.svg',
  },
  {
    id: 'preset_locandina_animata',
    kind: 'Locandina Video',
    label: 'Locandina Animata 1:1',
    format: '1:1',
    duration: 5,
    mood: 'lofi',
    title: 'Evento & Scambio Km 0',
    subtitle: 'Incontro diretto senza intermediari',
    accent: '#facc15',
    previewImage: '/templates/preset_locandina_animata_1_1.svg',
  },
  {
    id: 'preset_flash_4_3',
    kind: 'Clip Rapida',
    label: 'Clip Flash 4:3',
    format: '4:3',
    duration: 5,
    mood: 'pulse',
    title: 'Offerta Lampo Pioneer',
    subtitle: 'Solo prodotti verificati',
    accent: '#fb7185',
    previewImage: '/templates/preset_flash_4_3.svg',
  },
];

interface Clip {
  id: string;
  type: 'video' | 'image' | 'text';
  url?: string;
  content?: string;
  startTime: number;
  duration: number;
  x: number;
  y: number;
  scale: number;
  rotate?: number;
  opacity: number;
}

interface TextOverlay {
  id: string;
  content: string;
  startTime: number;
  duration: number;
  x: number;
  y: number;
  fontSize: number;
  color: string;
  fontFamily: string;
}

interface AiVideoMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  meta?: string;
}

interface VideoCreatorProps {
  isOpen: boolean;
  onClose: () => void;
  onExport?: (result: {
    format: string;
    width: number;
    height: number;
    blobUrl: string;
    mimeType: string;
  }) => void;
  currentUserId?: string;
  countryCode?: string;
  embedded?: boolean;
}

function readDisclaimerAccepted(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(CREATOR_DISCLAIMER_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export const VideoCreator: React.FC<VideoCreatorProps> = ({
  isOpen,
  onClose,
  onExport,
  currentUserId,
  countryCode,
  embedded = false,
}) => {
  const activeCountryCode = resolvePricingCountryCode(countryCode) || 'GLOBAL';
  const { user } = useAuth();
  const [disclaimerAccepted, setDisclaimerAccepted] = useState<boolean>(() => readDisclaimerAccepted());
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [aiPrompt, setAiPrompt] = useState('');
  const [isAiBusy, setIsAiBusy] = useState(false);
  const [aiMessages, setAiMessages] = useState<AiVideoMessage[]>([
    {
      id: 'welcome_video_ai',
      role: 'assistant',
      text: 'Descrivi il video o lo spot pubblicitario che vuoi realizzare. Genererò scaletta, testi sullo schermo e scena pronta da pubblicare.',
    },
  ]);

  const [selectedMusicMood, setSelectedMusicMood] = useState<string>('none');
  const [musicFileName, setMusicFileName] = useState<string>('');

  const [format, setFormat] = useState<VideoFormat>('16:9');
  const [customWidth, setCustomWidth] = useState<number>(1280);
  const [customHeight, setCustomHeight] = useState<number>(720);
  const [clips, setClips] = useState<Clip[]>([]);
  const [texts, setTexts] = useState<TextOverlay[]>([]);
  const [projectName, setProjectName] = useState<string>('Video Defiance');
  const [isRendering, setIsRendering] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(5);
  const [renderedBlobUrl, setRenderedBlobUrl] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const imageCacheRef = useRef<Map<string, HTMLImageElement | null>>(new Map());
  const videoCacheRef = useRef<Map<string, HTMLVideoElement | null>>(new Map());

  const dimensions =
    format === 'custom' ? { w: customWidth, h: customHeight } : FORMAT_DIMENSIONS[format];

  useEffect(() => {
    if (isOpen || embedded) {
      setDisclaimerAccepted(readDisclaimerAccepted());
    }
  }, [isOpen, embedded]);

  const handleAcceptDisclaimer = () => {
    setDisclaimerAccepted(true);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(CREATOR_DISCLAIMER_STORAGE_KEY, 'true');
      }
    } catch {
      // safe fallback
    }
    toast.success('Informativa accettata: ora puoi scrivere nell’AI Testuale Video.');
  };

  const getAuthHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const u: any = user;
    const token =
      u?.accessToken ||
      u?.idToken ||
      u?.token ||
      getCurrentPiAccessToken() ||
      (typeof localStorage !== 'undefined'
        ? localStorage.getItem('access_token') || localStorage.getItem('pi_access_token')
        : null);
    if (token) headers.Authorization = `Bearer ${token}`;
    return headers;
  }, [user]);

  useEffect(() => {
    const maxEnd = Math.max(
      0,
      ...clips.map((c) => c.startTime + c.duration),
      ...texts.map((t) => t.startTime + t.duration)
    );
    setDuration(maxEnd || 5);
  }, [clips, texts]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const drawFrame = (t: number) => {
      canvas.width = dimensions.w;
      canvas.height = dimensions.h;
      ctx.fillStyle = '#07090f';
      ctx.fillRect(0, 0, dimensions.w, dimensions.h);

      const time = isPlaying ? currentTime : 0;

      for (const clip of clips) {
        if (time < clip.startTime || time > clip.startTime + clip.duration) continue;
        ctx.save();
        ctx.globalAlpha = clip.opacity ?? 1;
        if (clip.rotate) ctx.rotate((clip.rotate * Math.PI) / 180);
        const drawW = dimensions.w * (clip.scale ?? 1);
        const drawH = dimensions.h * (clip.scale ?? 1);
        const drawX = (dimensions.w - drawW) / 2 + clip.x * dimensions.w * 0.3;
        const drawY = (dimensions.h - drawH) / 2 + clip.y * dimensions.h * 0.3;
        if (clip.type === 'image' && clip.url) {
          let cached = imageCacheRef.current.get(clip.url);
          if (cached === undefined) {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            imageCacheRef.current.set(clip.url, img);
            img.onload = () => {
              if (img.complete && img.naturalWidth > 0) {
                try {
                  ctx.drawImage(img, drawX, drawY, drawW, drawH);
                } catch {
                  // ignore canvas decode error
                }
              }
            };
            img.onerror = () => {
              imageCacheRef.current.set(clip.url!, null);
            };
            img.src = clip.url;
            cached = img;
          }
          if (cached && cached.complete && cached.naturalWidth > 0 && cached.naturalHeight > 0) {
            try {
              ctx.drawImage(cached, drawX, drawY, drawW, drawH);
            } catch {
              // ignore canvas decode error
            }
          }
        } else if (clip.type === 'video' && clip.url) {
          let cachedVid = videoCacheRef.current.get(clip.url);
          if (cachedVid === undefined) {
            const vid = document.createElement('video');
            vid.src = clip.url;
            vid.muted = true;
            vid.playsInline = true;
            vid.crossOrigin = 'anonymous';
            vid.preload = 'auto';
            vid.onloadeddata = () => {
              if (!isPlaying) {
                try {
                  ctx.drawImage(vid, drawX, drawY, drawW, drawH);
                } catch {
                  // ignore frame draw error
                }
              }
            };
            vid.onerror = () => {
              videoCacheRef.current.set(clip.url!, null);
            };
            videoCacheRef.current.set(clip.url, vid);
            cachedVid = vid;
          }
          if (cachedVid && cachedVid.readyState >= 2) {
            if (isPlaying && cachedVid.paused) {
              cachedVid.play().catch(() => {});
            } else if (!isPlaying && !cachedVid.paused) {
              cachedVid.pause();
            }
            try {
              ctx.drawImage(cachedVid, drawX, drawY, drawW, drawH);
            } catch {
              // ignore frame draw error
            }
          } else {
            ctx.fillStyle = '#111827';
            ctx.fillRect(drawX, drawY, drawW, drawH);
            ctx.fillStyle = '#00ff66';
            ctx.font = 'bold 20px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(clip.content || 'Caricamento video...', drawX + drawW / 2, drawY + drawH / 2);
          }
        } else if (clip.type === 'video') {
          ctx.fillStyle = '#111827';
          ctx.fillRect(drawX, drawY, drawW, drawH);
          ctx.fillStyle = '#00ff66';
          ctx.font = 'bold 22px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(clip.content || projectName, drawX + drawW / 2, drawY + drawH / 2);
        } else if (clip.type === 'text' && clip.content) {
          ctx.fillStyle = '#ffffff';
          ctx.font = `bold ${Math.max(20, (clip.scale ?? 1) * 32)}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(clip.content, drawX + drawW / 2, drawY + drawH / 2);
        } else {
          ctx.fillStyle = '#18181b';
          ctx.fillRect(drawX, drawY, drawW, drawH);
          ctx.fillStyle = '#00ff66';
          ctx.font = 'bold 28px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(projectName, drawX + drawW / 2, drawY + drawH / 2);
        }
        ctx.restore();
      }

      for (const txt of texts) {
        if (time < txt.startTime || time > txt.startTime + txt.duration) continue;
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.fillStyle = txt.color ?? '#ffffff';
        ctx.font = `bold ${txt.fontSize}px ${txt.fontFamily}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(txt.content, txt.x * dimensions.w, txt.y * dimensions.h);
        ctx.restore();
      }

      if (isPlaying) {
        const elapsed = (t - startTimeRef.current) / 1000;
        if (elapsed >= duration) {
          setCurrentTime(0);
          setIsPlaying(false);
        } else {
          setCurrentTime(elapsed);
          rafRef.current = requestAnimationFrame(drawFrame);
        }
      }
    };

    if (isPlaying) {
      startTimeRef.current = performance.now() - currentTime * 1000;
      rafRef.current = requestAnimationFrame(drawFrame);
    } else {
      drawFrame(0);
    }

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [clips, texts, currentTime, isPlaying, duration, dimensions, projectName]);

  const handleAiPrepare = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!disclaimerAccepted) {
      toast.error('Accetta prima la nota di non responsabilità per scrivere.');
      return;
    }
    const promptText = aiPrompt.trim();
    if (!promptText || isAiBusy) return;

    setAiMessages((prev) => [...prev, { id: `vu_${Date.now()}`, role: 'user', text: promptText }]);
    setAiPrompt('');
    setIsAiBusy(true);

    try {
      const authHeaders = await getClientAuthHeaders();
      const res = await fetch(resolveApiUrl('/api/ai/assist'), {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          targetSection: 'VIDEO',
          textPrompt: promptText,
        }),
      });
      const data = await res.json();
      const s = data?.suggestion;
      if (s?.title) {
        setProjectName(s.title);
        setTexts([
          {
            id: `txt_${Date.now()}`,
            content: s.title,
            startTime: 0,
            duration: 5,
            x: 0.5,
            y: 0.44,
            fontSize: 40,
            color: '#00ff66',
            fontFamily: 'sans-serif',
          },
        ]);
        setClips((prev) =>
          prev.length > 0
            ? prev
            : [
                {
                  id: `clip_${Date.now()}`,
                  type: 'text',
                  content: s.subtitle || s.description || s.title,
                  startTime: 0,
                  duration: 5,
                  x: 0,
                  y: 0.14,
                  scale: 1,
                  opacity: 1,
                },
              ]
        );
        const scriptReply = [
          `Titolo scena: ${s.title}`,
          s.subtitle ? `Sottotitolo: ${s.subtitle}` : '',
          s.description ? `Copione / Descrizione: ${s.description}` : '',
          s.cta ? `Chiusura CTA: ${s.cta}` : '',
        ]
          .filter(Boolean)
          .join('\n');
        setAiMessages((prev) => [
          ...prev,
          {
            id: `va_${Date.now()}`,
            role: 'assistant',
            text: scriptReply,
            meta: data?.provider ? `AI (${data.provider}) · Applicato alla scena` : 'Applicato alla scena',
          },
        ]);
        toast.success('Testo e scena video preparati dall’AI');
      } else {
        setAiMessages((prev) => [
          ...prev,
          { id: `ve_${Date.now()}`, role: 'assistant', text: data?.error || 'Impossibile generare copione video.' },
        ]);
      }
    } catch {
      setAiMessages((prev) => [
        ...prev,
        { id: `ve_${Date.now()}`, role: 'assistant', text: 'Assistente AI non raggiungibile.' },
      ]);
      toast.error('Assistente AI non raggiungibile');
    } finally {
      setIsAiBusy(false);
    }
  };

  const applyBottomVideoPreset = (preset: (typeof VIDEO_BOTTOM_PRESETS)[number]) => {
    setFormat(preset.format);
    setSelectedMusicMood(preset.mood);
    setProjectName(preset.title);
    setTexts([]);
    setClips([
      {
        id: `clip_preset_${Date.now()}`,
        type: 'image',
        url: preset.previewImage,
        content: preset.label,
        startTime: 0,
        duration: preset.duration,
        x: 0,
        y: 0,
        scale: 1,
        opacity: 1,
      },
    ]);
    toast.success(`Modello "${preset.label}" caricato nell'anteprima`);
  };

  const handleMediaImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []) as File[];
    if (files.length === 0) return;
    files.forEach((file) => {
      const url = URL.createObjectURL(file);
      const isVideo = file.type.startsWith('video/');
      const clip: Clip = {
        id: `clip_${Date.now()}_${typeof globalThis.crypto?.randomUUID === 'function' ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 6) : Array.from(globalThis.crypto.getRandomValues(new Uint8Array(3)), (b) => b.toString(16).padStart(2, '0')).join('')}`,
        type: isVideo ? 'video' : 'image',
        url,
        content: file.name,
        startTime: clips.length === 0 ? 0 : duration,
        duration: isVideo ? 5 : 3,
        x: 0,
        y: 0,
        scale: 1,
        opacity: 1,
      };
      setClips((prev) => [...prev, clip]);
    });
  };

  const handleAudioUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMusicFileName(file.name);
    setSelectedMusicMood('custom');
  };

  const addTextOverlay = () => {
    setTexts((prev) => [
      ...prev,
      {
        id: `txt_${Date.now()}_${typeof globalThis.crypto?.randomUUID === 'function' ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 4) : Array.from(globalThis.crypto.getRandomValues(new Uint8Array(2)), (b) => b.toString(16).padStart(2, '0')).join('')}`,
        content: projectName || 'Testo Video',
        startTime: currentTime,
        duration: 3,
        x: 0.5,
        y: 0.5,
        fontSize: 36,
        color: '#ffffff',
        fontFamily: 'sans-serif',
      },
    ]);
  };

  const removeClip = (id: string) => setClips((prev) => prev.filter((c) => c.id !== id));
  const removeText = (id: string) => setTexts((prev) => prev.filter((t) => t.id !== id));

  const saveProjectToBackend = async (blobUrl: string, mimeType: string) => {
    try {
      await fetch(resolveApiUrl('/api/ads/creative/projects'), {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          name: projectName || 'Video Defiance',
          type: 'video',
          canvasState: { format, dimensions, clips, texts, duration, musicMood: selectedMusicMood },
          width: dimensions.w,
          height: dimensions.h,
          format: 'video',
          status: 'exported',
          exportedUrl: blobUrl,
          mimeType,
          userId: currentUserId,
        }),
      });
    } catch {
      // ignora errori di rete locali
    }
  };

  const handleSaveProject = async () => {
    try {
      const res = await fetch(resolveApiUrl('/api/ads/creative/projects'), {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          name: projectName || 'Video Defiance',
          type: 'video',
          canvasState: { format, dimensions, clips, texts, duration, musicMood: selectedMusicMood },
          width: dimensions.w,
          height: dimensions.h,
          format: 'video',
          status: 'draft',
          userId: currentUserId,
        }),
      });
      if (res.ok) toast.success('Bozza video salvata');
      else toast.info('Bozza pronta localmente');
    } catch {
      toast.info('Bozza salvata localmente');
    }
  };

  const handleRender = async () => {
    if (clips.length === 0 && texts.length === 0) {
      toast.error('Carica almeno una clip/foto, scegli una predisposizione o genera una scena con AI.');
      return;
    }
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    canvas.width = dimensions.w;
    canvas.height = dimensions.h;

    const fps = 24;
    const frameInterval = 1000 / fps;
    const totalFrames = Math.ceil(duration * fps);
    let frame = 0;

    if (typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      toast.error('Rendering video non supportato in questo browser');
      return;
    }

    const stream = canvas.captureStream(fps);
    const mediaRecorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
    const chunks: Blob[] = [];
    mediaRecorderRef.current = mediaRecorder;
    chunksRef.current = chunks;

    mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    mediaRecorder.onstop = async () => {
      const blob = new Blob(chunks, { type: 'video/webm' });
      const blobUrl = URL.createObjectURL(blob);
      setRenderedBlobUrl(blobUrl);
      setIsRendering(false);
      setIsPlaying(false);

      await publishDefiancePostToCloud({
        title: projectName || 'Video Defiance AI',
        tag: 'Video',
        kind: 'reel',
        description: aiPrompt.trim() || 'Creato con Video Creator AI',
      });

      publishSyncMessage('CREATOR_PROMO_PUBLISHED', {
        id: `vc_${Date.now()}`,
        title: projectName || 'Video Defiance AI',
        mediaUrl: blobUrl,
        placement: 'VIDEO_CREATOR',
        countryCode: activeCountryCode,
      });

      if (onExport) {
        onExport({ format, width: dimensions.w, height: dimensions.h, blobUrl, mimeType: 'video/webm' });
      }
      await saveProjectToBackend(blobUrl, 'video/webm');
      toast.success('Video pronto e salvato!');
    };

    setIsRendering(true);
    mediaRecorder.start(100);

    const renderLoop = () => {
      if (frame >= totalFrames || !mediaRecorderRef.current) {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
          mediaRecorderRef.current.stop();
        }
        return;
      }
      const t = frame / fps;
      ctx.fillStyle = '#07090f';
      ctx.fillRect(0, 0, dimensions.w, dimensions.h);
      for (const clip of clips) {
        if (t < clip.startTime || t > clip.startTime + clip.duration) continue;
        ctx.save();
        ctx.globalAlpha = clip.opacity ?? 1;
        const drawW = dimensions.w * (clip.scale ?? 1);
        const drawH = dimensions.h * (clip.scale ?? 1);
        const drawX = (dimensions.w - drawW) / 2;
        const drawY = (dimensions.h - drawH) / 2;
        if (clip.type === 'image' && clip.url) {
          const cached = imageCacheRef.current.get(clip.url);
          if (cached && cached.complete && cached.naturalWidth > 0 && cached.naturalHeight > 0) {
            try {
              ctx.drawImage(cached, drawX, drawY, drawW, drawH);
            } catch {
              // ignore canvas decode error
            }
          }
        } else if (clip.type === 'video' && clip.url) {
          const cachedVid = videoCacheRef.current.get(clip.url);
          if (cachedVid && cachedVid.readyState >= 2) {
            if (cachedVid.paused) {
              cachedVid.play().catch(() => {});
            }
            try {
              ctx.drawImage(cachedVid, drawX, drawY, drawW, drawH);
            } catch {
              // ignore frame draw error
            }
          }
        } else if (clip.type === 'video') {
          ctx.fillStyle = '#111827';
          ctx.fillRect(drawX, drawY, drawW, drawH);
          ctx.fillStyle = '#00ff66';
          ctx.font = 'bold 24px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(clip.content || projectName, drawX + drawW / 2, drawY + drawH / 2);
        } else if (clip.type === 'text' && clip.content) {
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 32px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(clip.content, drawX + drawW / 2, drawY + drawH / 2);
        }
        ctx.restore();
      }
      for (const txt of texts) {
        if (t < txt.startTime || t > txt.startTime + txt.duration) continue;
        ctx.save();
        ctx.fillStyle = txt.color ?? '#ffffff';
        ctx.font = `bold ${txt.fontSize}px ${txt.fontFamily}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(txt.content, txt.x * dimensions.w, txt.y * dimensions.h);
        ctx.restore();
      }
      frame++;
      setTimeout(renderLoop, frameInterval);
    };
    renderLoop();
  };

  const handleStopRender = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
    setIsRendering(false);
  };

  const timelineItems = [
    ...clips.map((c) => ({
      id: c.id,
      label: c.type === 'video' ? 'Clip Video' : c.type === 'image' ? 'Foto' : c.content || 'Testo',
      start: c.startTime,
      end: c.startTime + c.duration,
    })),
    ...texts.map((t) => ({
      id: t.id,
      label: t.content,
      start: t.startTime,
      end: t.startTime + t.duration,
    })),
  ].sort((a, b) => a.start - b.start);

  if (!isOpen && !embedded) return null;

  return (
    <div
      className={
        embedded
          ? 'w-full h-full flex flex-col bg-zinc-950 text-white overflow-y-auto overscroll-y-contain touch-pan-y'
          : 'w-full min-h-screen pt-14 flex flex-col bg-zinc-950 text-white overflow-y-auto overscroll-y-contain touch-pan-y'
      }
    >
      {/* Header essenziale */}
      <div className="px-4 py-2.5 bg-zinc-950 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <Film className="w-4 h-4 text-rose-400" />
          <h3 className="font-black text-white text-sm">Video Creator AI · AI Testuale</h3>
        </div>
        {!embedded && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi Video Creator"
            className="p-1.5 bg-transparent border-0 text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Area principale: a sinistra AI Testuale (+ testo non responsabilità), a destra anteprima video */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-y-auto md:overflow-visible overscroll-y-contain touch-pan-y">
        {/* Colonna Sinistra: AI Testuale + Nota di non responsabilità + Media/Pubblica */}
        <div className="w-full md:w-[420px] bg-zinc-900/35 p-4 shrink-0 flex flex-col gap-3 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y">
          <div className="p-3 bg-zinc-900/90 text-[11px] leading-relaxed text-zinc-300 space-y-2">
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-[#00ff66] shrink-0 mt-0.5" />
              <div>
                <strong className="text-white block">Informativa di non responsabilità Creator</strong>
                <span>
                  Dichiari di avere i diritti su clip, audio, testi e prompt caricati o generati e ne resti l&apos;unico
                  responsabile. Nessun controllo preventivo; i file locali restano nel browser (
                  <a href="/terms" target="_blank" rel="noopener noreferrer" className="text-sky-400 underline">
                    Termini
                  </a>
                  {' · '}
                  <a href="/privacy" target="_blank" rel="noopener noreferrer" className="text-sky-400 underline">
                    Privacy
                  </a>
                  ).
                </span>
              </div>
            </div>

            {!disclaimerAccepted && (
              <button
                type="button"
                id="btn-video-creator-accept-disclaimer"
                onClick={handleAcceptDisclaimer}
                className="w-full py-2 bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-xs cursor-pointer"
              >
                Accetto · Scrivi nell&apos;AI Testuale
              </button>
            )}
          </div>

          {/* Thread AI Testuale */}
          <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
            {aiMessages.map((msg) => (
              <div
                key={msg.id}
                className={
                  msg.role === 'user'
                    ? 'p-2.5 bg-zinc-800/80 text-white text-xs ml-4'
                    : 'p-2.5 bg-zinc-900/80 text-zinc-200 text-xs mr-2 whitespace-pre-line'
                }
              >
                <div className="text-[10px] font-black uppercase tracking-wider text-zinc-400 mb-0.5">
                  {msg.role === 'user' ? 'Tu' : 'AI Testuale Video'}
                </div>
                <div>{msg.text}</div>
                {msg.meta && <div className="text-[10px] text-[#00ff66] mt-1 font-semibold">{msg.meta}</div>}
              </div>
            ))}
          </div>

          <form onSubmit={handleAiPrepare} className="space-y-2">
            <label htmlFor="video-creator-ai-textarea" className="text-[11px] text-zinc-300 font-bold block">
              Scrivi l&apos;idea o il testo del video
            </label>
            <textarea
              id="video-creator-ai-textarea"
              rows={3}
              value={aiPrompt}
              disabled={!disclaimerAccepted}
              onChange={(e) => setAiPrompt(e.target.value)}
              placeholder={
                disclaimerAccepted
                  ? 'Es. Reel di 6 secondi per presentare prodotti Km 0 pagabili in Pi Coin...'
                  : 'Accetta sopra la nota di non responsabilità per abilitare la scrittura...'
              }
              className="w-full px-3 py-2 bg-black text-white text-xs placeholder-zinc-500 focus:outline-none disabled:opacity-45 disabled:cursor-not-allowed resize-none"
            />
            <button
              type="submit"
              disabled={!disclaimerAccepted || isAiBusy || !aiPrompt.trim()}
              className="w-full py-2 bg-[#00ff66] hover:bg-[#00e65c] text-black text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              {isAiBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span>{isAiBusy ? 'Preparazione AI...' : 'Genera testo & scena video'}</span>
            </button>
          </form>

          {/* Media & Audio diretti */}
          <div className="grid grid-cols-2 gap-2">
            <label className="py-2 px-2.5 bg-zinc-950 hover:bg-zinc-900 text-xs text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span className="truncate">Clip/Foto ({clips.length})</span>
              <input type="file" accept="video/*,image/*" multiple onChange={handleMediaImport} className="hidden" />
            </label>
            <label className="py-2 px-2.5 bg-zinc-950 hover:bg-zinc-900 text-xs text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer">
              <Music className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span className="truncate">{musicFileName || 'Audio'}</span>
              <input type="file" accept="audio/*" onChange={handleAudioUpload} className="hidden" />
            </label>
          </div>

          {/* Azioni render & salva */}
          <div className="space-y-2 pt-1">
            <button
              type="button"
              onClick={handleRender}
              disabled={isRendering}
              className="w-full py-2.5 bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-xs cursor-pointer disabled:opacity-50"
            >
              {isRendering ? 'Creazione video...' : 'Conferma e Pubblica Video'}
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleSaveProject}
                className="py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Salva bozza</span>
              </button>
              {renderedBlobUrl ? (
                <a
                  href={renderedBlobUrl}
                  download={`video_${format}_${Date.now()}.webm`}
                  className="py-2 bg-zinc-900 text-amber-300 font-bold text-xs flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Scarica WebM</span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowAdvanced((prev) => !prev)}
                  className="py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-rose-400" />
                  <span>{showAdvanced ? 'Nascondi' : 'Avanzate'}</span>
                </button>
              )}
            </div>
          </div>

          {showAdvanced && (
            <div className="space-y-2.5 p-2.5 bg-zinc-950/80">
              <div>
                <label className="text-[10px] text-zinc-400 uppercase font-bold mb-1 block">Nome progetto</label>
                <input
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-zinc-900 text-white text-xs focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[10px] text-zinc-400 uppercase font-bold mb-1 block">Musica di fondo</label>
                <div className="grid grid-cols-2 gap-1">
                  {MUSIC_MOODS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedMusicMood(m.id)}
                      className={`px-2 py-1 text-[10px] font-bold text-left cursor-pointer ${
                        selectedMusicMood === m.id ? 'bg-rose-500 text-white' : 'bg-zinc-900 text-zinc-400'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-[10px] text-zinc-400 uppercase font-bold mb-1 block">Formato</label>
                <div className="grid grid-cols-3 gap-1">
                  {(['16:9', '9:16', '1:1', '4:3', 'custom'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFormat(f)}
                      className={`px-2 py-1 text-[10px] font-bold cursor-pointer ${
                        format === f ? 'bg-rose-500 text-white' : 'bg-zinc-900 text-zinc-400'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
                {format === 'custom' && (
                  <div className="grid grid-cols-2 gap-1.5 mt-2">
                    <input
                      type="number"
                      value={customWidth}
                      onChange={(e) => setCustomWidth(Math.max(100, Number(e.target.value) || 100))}
                      className="px-2 py-1 bg-zinc-900 text-white text-xs"
                      placeholder="Larghezza"
                    />
                    <input
                      type="number"
                      value={customHeight}
                      onChange={(e) => setCustomHeight(Math.max(100, Number(e.target.value) || 100))}
                      className="px-2 py-1 bg-zinc-900 text-white text-xs"
                      placeholder="Altezza"
                    />
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={addTextOverlay}
                className="w-full py-1.5 bg-zinc-900 text-[11px] text-zinc-200 hover:text-white flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Aggiungi testo</span>
              </button>

              <div className="max-h-32 overflow-y-auto space-y-1">
                {timelineItems.map((item) => (
                  <div key={item.id} className="flex items-center justify-between px-2 py-1 bg-zinc-900 text-[11px]">
                    <span className="truncate text-zinc-200">{item.label}</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (item.id.startsWith('clip_')) removeClip(item.id);
                        else removeText(item.id);
                      }}
                      className="p-1 text-zinc-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>

              {isRendering && (
                <button
                  type="button"
                  onClick={handleStopRender}
                  className="w-full py-1.5 bg-red-600 text-white text-xs font-bold cursor-pointer"
                >
                  Stop render
                </button>
              )}
            </div>
          )}
        </div>

        {/* Colonna Destra: Anteprima canvas + controlli playback */}
        <div className="flex-1 flex flex-col bg-black min-w-0">
          <div className="flex-1 flex items-center justify-center p-4 relative overflow-auto min-h-[240px]">
            <div className="relative max-w-full">
              <canvas
                ref={canvasRef}
                width={dimensions.w}
                height={dimensions.h}
                data-allow-horizontal-swipe="true"
                className="block max-w-full max-h-[48vh] md:max-h-[54vh] object-contain shadow-2xl"
              />
              {clips.length === 0 && texts.length === 0 && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-zinc-500 p-4 text-center">
                  <Sparkles className="w-8 h-8 mb-2 opacity-35" />
                  <p className="text-xs">Scrivi nell&apos;AI Testuale o scegli una predisposizione qui sotto</p>
                </div>
              )}
            </div>
          </div>

          <div className="px-4 py-2 bg-zinc-950 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  if (clips.length === 0 && texts.length === 0) {
                    toast.info('Aggiungi una clip, scegli una predisposizione o genera una scena AI.');
                    return;
                  }
                  setIsPlaying((prev) => !prev);
                }}
                className="p-2 rounded-full bg-rose-500 text-white cursor-pointer"
                title={isPlaying ? 'Pausa' : 'Play'}
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </button>
              <span className="text-xs text-zinc-400 font-mono">
                {currentTime.toFixed(1)}s / {duration.toFixed(1)}s
              </span>
            </div>
            <span className="text-[10px] text-zinc-500 font-mono">
              {dimensions.w}×{dimensions.h}
            </span>
          </div>
        </div>
      </div>

      {/* In basso dove utile: Predisposizioni video e locandine animate */}
      <div className="p-4 bg-zinc-950 space-y-3 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-black uppercase tracking-wider text-zinc-400">
            Predisposizioni Video &amp; Locandine Animate
          </span>
          <span className="text-[10px] text-zinc-500">Tocca una predisposizione per caricarla subito</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {VIDEO_BOTTOM_PRESETS.map((preset) => {
            const isSelected = format === preset.format && projectName === preset.title;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyBottomVideoPreset(preset)}
                className={`text-left cursor-pointer bg-zinc-900/75 hover:bg-zinc-900 flex flex-col transition-colors ${
                  isSelected ? 'ring-1 ring-[#00ff66]' : ''
                }`}
              >
                <div className="w-full h-24 relative overflow-hidden bg-zinc-900 flex items-center justify-center p-1">
                  <img
                    src={preset.previewImage}
                    alt={preset.label}
                    className="w-full h-full object-contain transition-transform duration-200"
                    loading="lazy"
                  />
                  <div className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-black/80 text-[9px] font-black uppercase tracking-wider text-rose-400">
                    {preset.kind} · {preset.duration}s
                  </div>
                </div>
                <div className="px-2.5 py-1.5 bg-zinc-950">
                  <div className="text-[11px] font-bold text-white truncate">{preset.label}</div>
                  <div className="text-[10px] text-zinc-400 truncate">{preset.format}</div>
                </div>
              </button>
            );
          })}
        </div>

        <DisappearingAdBanner placement="video_creator" sizeMode="compact" countryCode={activeCountryCode} />
      </div>
    </div>
  );
};

export default VideoCreator;
