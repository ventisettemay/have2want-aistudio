import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
} from 'react';
import { useAuth } from '@/lib/AuthContext';
import { toast } from 'sonner';
import {
  X,
  Play,
  Pause,
  Square,
  Download,
  Save,
  Trash2,
  Film,
  Plus,
} from 'lucide-react';
import { resolveApiUrl } from '@/lib/apiConfig';
import { getCurrentPiAccessToken, getH2WAuthHeaders } from '@/lib/piSdkService';
import { DisappearingAdBanner, useCommandAdPair } from './DisappearingAdBanner';

export type VideoFormat = '16:9' | '9:16' | '1:1' | '4:3' | 'custom';

const FORMAT_DIMENSIONS: Record<VideoFormat, { w: number; h: number }> = {
  '16:9': { w: 1280, h: 720 },
  '9:16': { w: 720, h: 1280 },
  '1:1': { w: 1080, h: 1080 },
  '4:3': { w: 1080, h: 810 },
  custom: { w: 1280, h: 720 },
};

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

interface VideoCreatorProps {
  isOpen: boolean;
  onClose: () => void;
  onExport?: (result: { format: string; width: number; height: number; blobUrl: string; mimeType: string }) => void;
  currentUserId?: string;
  embedded?: boolean;
}

type CachedMedia =
  | { kind: 'image'; el: HTMLImageElement; ready: boolean }
  | { kind: 'video'; el: HTMLVideoElement; ready: boolean };

export const VideoCreator: React.FC<VideoCreatorProps> = ({
  isOpen,
  onClose,
  onExport,
  currentUserId,
  embedded = false,
}) => {
  const { user } = useAuth();
  const [format, setFormat] = useState<VideoFormat>('16:9');
  const [customWidth, setCustomWidth] = useState<number>(1280);
  const [customHeight, setCustomHeight] = useState<number>(720);
  const [clips, setClips] = useState<Clip[]>([]);
  const [texts, setTexts] = useState<TextOverlay[]>([]);
  const [projectName, setProjectName] = useState<string>('Progetto video');
  const [isRendering, setIsRendering] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(5);
  const [mediaRevision, setMediaRevision] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const currentTimeRef = useRef<number>(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const renderTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mediaCacheRef = useRef<Map<string, CachedMedia>>(new Map());
  const objectUrlsRef = useRef<string[]>([]);
  const [renderedBlobUrl, setRenderedBlobUrl] = useState<string | null>(null);

  const dimensions = format === 'custom' ? { w: customWidth, h: customHeight } : FORMAT_DIMENSIONS[format];

  const {
    activeAd: commandAd,
    triggerLoadAd,
    triggerPublishAd,
    clearAd,
  } = useCommandAdPair('Video Creator H2W');

  useEffect(() => {
    if (isOpen || embedded) {
      triggerLoadAd();
    }
  }, [isOpen, embedded, triggerLoadAd]);

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const u: any = user;
    const token =
      u?.accessToken ||
      u?.idToken ||
      u?.token ||
      getCurrentPiAccessToken() ||
      null;
    return getH2WAuthHeaders({ 'Content-Type': 'application/json' }, token);
  }, [user]);

  useEffect(() => {
    const maxEnd = Math.max(
      0,
      ...clips.map((c) => c.startTime + c.duration),
      ...texts.map((t) => t.startTime + t.duration)
    );
    setDuration(maxEnd || 5);
  }, [clips, texts]);

  // Pre-carica immagini e video in cache per rendering sincrono su Canvas
  useEffect(() => {
    const activeClipIds = new Set(clips.map((c) => c.id));
    for (const [id, cached] of mediaCacheRef.current.entries()) {
      if (!activeClipIds.has(id)) {
        if (cached.kind === 'video') {
          cached.el.pause();
          cached.el.removeAttribute('src');
        }
        mediaCacheRef.current.delete(id);
      }
    }

    for (const clip of clips) {
      if (!clip.url || mediaCacheRef.current.has(clip.id)) continue;
      if (clip.type === 'image') {
        const img = new Image();
        const entry: CachedMedia = { kind: 'image', el: img, ready: false };
        mediaCacheRef.current.set(clip.id, entry);
        img.onload = () => {
          entry.ready = true;
          setMediaRevision((r) => r + 1);
        };
        img.src = clip.url;
      } else if (clip.type === 'video') {
        const vid = document.createElement('video');
        vid.muted = true;
        vid.playsInline = true;
        vid.preload = 'auto';
        const entry: CachedMedia = { kind: 'video', el: vid, ready: false };
        mediaCacheRef.current.set(clip.id, entry);
        const markReady = () => {
          entry.ready = vid.readyState >= 2;
          setMediaRevision((r) => r + 1);
        };
        vid.onloadeddata = markReady;
        vid.oncanplay = markReady;
        vid.src = clip.url;
      }
    }
  }, [clips]);

  // Pulizia object URLs alla chiusura del componente
  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (renderTimerRef.current) clearTimeout(renderTimerRef.current);
      objectUrlsRef.current.forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore
        }
      });
      objectUrlsRef.current = [];
    };
  }, []);

  const drawFrameAt = useCallback(
    (ctx: CanvasRenderingContext2D, time: number) => {
      ctx.fillStyle = '#09090b';
      ctx.fillRect(0, 0, dimensions.w, dimensions.h);

      for (const clip of clips) {
        if (time < clip.startTime || time > clip.startTime + clip.duration) continue;
        ctx.save();
        ctx.globalAlpha = clip.opacity ?? 1;
        if (clip.rotate) ctx.rotate((clip.rotate * Math.PI) / 180);
        const drawW = dimensions.w * (clip.scale ?? 1);
        const drawH = dimensions.h * (clip.scale ?? 1);
        const drawX = (dimensions.w - drawW) / 2 + clip.x * dimensions.w * 0.3;
        const drawY = (dimensions.h - drawH) / 2 + clip.y * dimensions.h * 0.3;

        if (clip.type === 'video' || clip.type === 'image') {
          const cached = mediaCacheRef.current.get(clip.id);
          if (cached && cached.kind === 'image' && cached.ready && cached.el.naturalWidth > 0) {
            ctx.drawImage(cached.el, drawX, drawY, drawW, drawH);
          } else if (cached && cached.kind === 'video' && cached.el.readyState >= 2) {
            const localOffset = Math.max(0, time - clip.startTime);
            const targetTime =
              Number.isFinite(cached.el.duration) && cached.el.duration > 0
                ? localOffset % cached.el.duration
                : localOffset;
            if (Math.abs(cached.el.currentTime - targetTime) > 0.15) {
              try {
                cached.el.currentTime = targetTime;
              } catch {
                // ignore seek errors before metadata
              }
            }
            ctx.drawImage(cached.el, drawX, drawY, drawW, drawH);
          } else {
            ctx.fillStyle = '#18181b';
            ctx.fillRect(drawX, drawY, drawW, drawH);
            ctx.fillStyle = '#a1a1aa';
            ctx.font = 'bold 20px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(
              clip.type === 'video' ? 'Caricamento clip video...' : 'Caricamento immagine...',
              drawX + drawW / 2,
              drawY + drawH / 2
            );
          }
        } else if (clip.type === 'text' && clip.content) {
          ctx.fillStyle = '#ffffff';
          ctx.font = `bold ${Math.max(18, (clip.scale ?? 1) * 28)}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(clip.content, drawX + drawW / 2, drawY + drawH / 2);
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
    },
    [clips, texts, dimensions]
  );

  // Loop di anteprima senza riavvii continui su currentTime
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    canvas.width = dimensions.w;
    canvas.height = dimensions.h;

    if (!isPlaying) {
      drawFrameAt(ctx, currentTimeRef.current);
      return;
    }

    startTimeRef.current = performance.now() - currentTimeRef.current * 1000;

    const tick = (now: number) => {
      const elapsed = (now - startTimeRef.current) / 1000;
      if (elapsed >= duration) {
        currentTimeRef.current = 0;
        setCurrentTime(0);
        setIsPlaying(false);
        drawFrameAt(ctx, 0);
        return;
      }
      currentTimeRef.current = elapsed;
      setCurrentTime(elapsed);
      drawFrameAt(ctx, elapsed);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, duration, dimensions, drawFrameAt, mediaRevision]);

  const togglePlay = () => {
    if (clips.length === 0 && texts.length === 0) {
      toast.info('Aggiungi una foto, un video o un testo per iniziare.');
      return;
    }
    setIsPlaying((prev) => !prev);
  };

  const stopPlay = () => {
    setIsPlaying(false);
    currentTimeRef.current = 0;
    setCurrentTime(0);
  };

  const handleMediaImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []) as File[];
    if (files.length === 0) return;
    let cursor = clips.reduce((acc, c) => Math.max(acc, c.startTime + c.duration), 0);
    const newClips: Clip[] = files.map((file) => {
      const url = URL.createObjectURL(file);
      objectUrlsRef.current.push(url);
      const isVideo = file.type.startsWith('video/');
      const clipDuration = isVideo ? 5 : 3;
      const clip: Clip = {
        id: `clip_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        type: isVideo ? 'video' : 'image',
        url,
        startTime: cursor,
        duration: clipDuration,
        x: 0,
        y: 0,
        scale: 1,
        opacity: 1,
      };
      cursor += clipDuration;
      return clip;
    });
    setClips((prev) => [...prev, ...newClips]);
    e.target.value = '';
  };

  const addTextOverlay = () => {
    const txt: TextOverlay = {
      id: `txt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      content: 'Titolo video',
      startTime: currentTimeRef.current,
      duration: 3,
      x: 0.5,
      y: 0.5,
      fontSize: 42,
      color: '#ffffff',
      fontFamily: 'sans-serif',
    };
    setTexts((prev) => [...prev, txt]);
  };

  const removeClip = (id: string) => {
    setClips((prev) => {
      const target = prev.find((c) => c.id === id);
      if (target?.url) {
        try {
          URL.revokeObjectURL(target.url);
        } catch {
          // ignore
        }
      }
      return prev.filter((c) => c.id !== id);
    });
  };

  const removeText = (id: string) => setTexts((prev) => prev.filter((t) => t.id !== id));

  const saveProjectToBackend = async (blobUrl: string, mimeType: string) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(resolveApiUrl('/api/ads/creative/projects'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: projectName || 'Progetto video',
          type: 'video',
          canvasState: {
            format,
            dimensions,
            clips,
            texts,
            duration,
          },
          width: dimensions.w,
          height: dimensions.h,
          format: 'video',
          status: 'exported',
          exportedUrl: blobUrl,
          mimeType,
        }),
      });
      if (!res.ok) {
        if (res.status === 401) {
          toast.info('Video pronto (accedi per salvarlo nel cloud)');
        } else {
          toast.info('Video pronto sul dispositivo');
        }
      }
    } catch {
      // ignora errori di rete
    }
  };

  const handleRender = async () => {
    if (clips.length === 0 && texts.length === 0) {
      toast.error('Aggiungi almeno un elemento prima di esportare.');
      return;
    }
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    setIsPlaying(false);
    canvas.width = dimensions.w;
    canvas.height = dimensions.h;

    const fps = 24;
    const frameInterval = 1000 / fps;
    const totalFrames = Math.max(1, Math.ceil(duration * fps));
    let frame = 0;

    const stream = canvas.captureStream(fps);
    const preferredMime =
      typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
        ? 'video/webm;codecs=vp8'
        : 'video/webm';
    const mediaRecorder = new MediaRecorder(stream, { mimeType: preferredMime });
    const chunks: Blob[] = [];
    mediaRecorderRef.current = mediaRecorder;

    mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    mediaRecorder.onstop = async () => {
      if (renderTimerRef.current) {
        clearTimeout(renderTimerRef.current);
        renderTimerRef.current = null;
      }
      const blob = new Blob(chunks, { type: 'video/webm' });
      const blobUrl = URL.createObjectURL(blob);
      objectUrlsRef.current.push(blobUrl);
      setRenderedBlobUrl(blobUrl);
      setIsRendering(false);

      if (onExport) {
        onExport({ format, width: dimensions.w, height: dimensions.h, blobUrl, mimeType: 'video/webm' });
      }

      await saveProjectToBackend(blobUrl, 'video/webm');
      triggerPublishAd();
      toast.success('Video creato e pronto');
    };

    setIsRendering(true);
    mediaRecorder.start(100);

    const renderLoop = () => {
      if (frame >= totalFrames || !mediaRecorderRef.current || mediaRecorderRef.current.state === 'inactive') {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
        return;
      }
      const t = frame / fps;
      drawFrameAt(ctx, t);
      frame++;
      renderTimerRef.current = setTimeout(renderLoop, frameInterval);
    };
    renderLoop();
  };

  const handleStopRender = () => {
    if (renderTimerRef.current) {
      clearTimeout(renderTimerRef.current);
      renderTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRendering(false);
  };

  const handleSaveProject = async () => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(resolveApiUrl('/api/ads/creative/projects'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: projectName || 'Progetto video',
          type: 'video',
          canvasState: { format, dimensions, clips, texts, duration },
          width: dimensions.w,
          height: dimensions.h,
          format: 'video',
          status: 'draft',
        }),
      });
      if (res.ok) {
        triggerPublishAd();
        toast.success('Progetto video salvato');
      } else if (res.status === 401) {
        toast.info('Accedi per salvare la bozza nel cloud');
      } else {
        toast.error('Salvataggio non riuscito');
      }
    } catch {
      toast.error('Errore durante il salvataggio');
    }
  };

  const showCustom = format === 'custom';

  const timelineItems = [
    ...clips.map((c) => ({
      id: c.id,
      label: c.type === 'video' ? 'Video' : 'Immagine',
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
          ? 'w-full h-full flex flex-col bg-zinc-950 overflow-hidden'
          : 'fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/80 backdrop-blur-sm'
      }
    >
      <div
        className={
          embedded
            ? 'w-full h-full bg-zinc-950 overflow-hidden flex flex-col text-sm'
            : 'relative w-full max-w-[1400px] max-h-[95vh] bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col text-sm'
        }
      >
        {!embedded && (
          <div className="px-4 py-3 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <Film className="w-5 h-5 text-pink-400" />
              <h3 className="font-black text-white text-sm uppercase tracking-wider">Video Creator</h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-zinc-950 text-zinc-400 hover:text-white border border-zinc-800 cursor-pointer"
              aria-label="Chiudi"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-hidden flex flex-col md:flex-row">
          {/* Controlli rapidi */}
          <div className="w-full md:w-72 lg:w-80 max-h-[42vh] md:max-h-none border-b md:border-b-0 md:border-r border-zinc-800 bg-zinc-900/60 overflow-y-auto p-3.5 sm:p-4 shrink-0">
            <div className="space-y-4">
              <div>
                <label className="text-xs text-zinc-300 font-bold mb-1.5 block">Titolo</label>
                <input
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-white text-xs focus:border-pink-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs text-zinc-300 font-bold mb-1.5 block">Formato</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {['16:9', '9:16', '1:1', '4:3'].map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFormat(f as VideoFormat)}
                      className={`px-2 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                        format === f
                          ? 'bg-pink-500/20 text-pink-300 border border-pink-400/60'
                          : 'bg-zinc-950 text-zinc-300 border border-zinc-800 hover:border-zinc-600'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setFormat('custom')}
                    className={`px-2 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                      format === 'custom'
                        ? 'bg-pink-500/20 text-pink-300 border border-pink-400/60'
                        : 'bg-zinc-950 text-zinc-300 border border-zinc-800 hover:border-zinc-600'
                    }`}
                  >
                    Su misura
                  </button>
                </div>
                {showCustom && (
                  <div className="grid grid-cols-2 gap-1.5 mt-2">
                    <input
                      type="number"
                      value={customWidth}
                      onChange={(e) => setCustomWidth(Math.max(100, Number(e.target.value) || 100))}
                      className="px-2.5 py-1.5 rounded-xl bg-zinc-950 border border-zinc-700 text-white text-xs focus:border-pink-400 focus:outline-none"
                      placeholder="Larghezza"
                    />
                    <input
                      type="number"
                      value={customHeight}
                      onChange={(e) => setCustomHeight(Math.max(100, Number(e.target.value) || 100))}
                      className="px-2.5 py-1.5 rounded-xl bg-zinc-950 border border-zinc-700 text-white text-xs focus:border-pink-400 focus:outline-none"
                      placeholder="Altezza"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="text-xs text-zinc-300 font-bold mb-1.5 block">Foto e video</label>
                <input
                  type="file"
                  accept="video/*,image/*"
                  multiple
                  onChange={handleMediaImport}
                  className="w-full px-2.5 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-zinc-300 cursor-pointer focus:border-pink-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={addTextOverlay}
                  className="w-full mt-2 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-xs font-bold text-zinc-200 hover:border-zinc-500 cursor-pointer transition-colors flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5 text-pink-400" />
                  <span>Aggiungi testo</span>
                </button>
              </div>

              <div>
                <label className="text-xs text-zinc-300 font-bold mb-1.5 block">Scaletta</label>
                <div className="max-h-40 overflow-y-auto space-y-1.5">
                  {timelineItems.length === 0 ? (
                    <div className="text-center py-3 text-zinc-400 text-xs">Nessun elemento</div>
                  ) : (
                    timelineItems.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs"
                      >
                        <div className="flex items-center gap-1.5 shrink-0 font-mono text-zinc-300">
                          <span>{item.start.toFixed(0)}s</span>
                          <span className="text-zinc-500">-</span>
                          <span className="text-emerald-400">{item.end.toFixed(0)}s</span>
                        </div>
                        <span className="truncate text-zinc-200 flex-1">{item.label}</span>
                        <button
                          type="button"
                          onClick={() => {
                            if (item.id.startsWith('clip_')) removeClip(item.id);
                            else removeText(item.id);
                          }}
                          className="p-1 rounded text-zinc-400 hover:text-rose-400 cursor-pointer shrink-0"
                          aria-label="Rimuovi"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            <div className="mt-4 pt-4 border-t border-zinc-800 space-y-2">
              <button
                type="button"
                onClick={handleSaveProject}
                className="w-full py-2.5 rounded-xl font-bold text-xs bg-zinc-950 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-950/50 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>Salva bozza</span>
              </button>
              <button
                type="button"
                onClick={isRendering ? handleStopRender : handleRender}
                className={`w-full py-2.5 rounded-xl font-black text-xs transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  isRendering
                    ? 'bg-rose-500 text-white'
                    : 'bg-pink-500 hover:bg-pink-400 text-white'
                }`}
              >
                {isRendering ? <Square className="w-4 h-4" /> : <Film className="w-4 h-4" />}
                <span>{isRendering ? 'Ferma creazione' : 'Crea e Pubblica Video'}</span>
              </button>
              {renderedBlobUrl && (
                <a
                  href={renderedBlobUrl}
                  download={`video_${format}_${Date.now()}.webm`}
                  className="w-full py-2.5 rounded-xl font-bold text-xs bg-amber-400/15 text-amber-300 border border-amber-400/40 hover:bg-amber-400/25 transition-colors flex items-center justify-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  <span>Scarica Video</span>
                </a>
              )}
            </div>
          </div>

          {/* Anteprima + Controlli impilati verticalmente */}
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-zinc-950">
            {commandAd && (
              <div className="px-3 pt-2">
                <DisappearingAdBanner ad={commandAd} onDismiss={clearAd} variant="inline" />
              </div>
            )}
            <div className="flex-1 min-h-0 flex items-center justify-center p-3 sm:p-5 relative overflow-auto">
              <div className="bg-black border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden relative max-w-full max-h-full">
                <canvas
                  ref={canvasRef}
                  width={dimensions.w}
                  height={dimensions.h}
                  className="block max-w-full max-h-[55vh] md:max-h-[68vh] object-contain"
                />
                {clips.length === 0 && texts.length === 0 && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-zinc-400 p-4 text-center">
                    <Film className="w-10 h-10 mb-2 text-zinc-600" />
                    <p className="text-xs font-semibold">Scegli foto, video o testo</p>
                  </div>
                )}
              </div>
            </div>

            <div className="shrink-0 px-4 py-2.5 bg-zinc-900 border-t border-zinc-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={stopPlay}
                  className="p-2 rounded-xl bg-zinc-800 text-zinc-200 hover:bg-zinc-700 transition-colors cursor-pointer"
                  title="Torna all'inizio"
                >
                  <Square className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={togglePlay}
                  className="px-3.5 py-2 rounded-xl bg-pink-500 hover:bg-pink-400 text-white font-black text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span>{isPlaying ? 'Pausa' : 'Anteprima'}</span>
                </button>
                <span className="text-xs text-zinc-300 font-mono tabular-nums">
                  {currentTime.toFixed(1)}s / {duration.toFixed(1)}s
                </span>
              </div>
              <span className="text-xs text-zinc-400 font-mono">
                {dimensions.w}×{dimensions.h}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default VideoCreator;
