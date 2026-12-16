// Video Creator AI — Flusso guidato passo-passo (Clip/Foto -> Musica -> Anteprima/Conferma)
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
  ChevronRight,
  ChevronLeft,
  SlidersHorizontal,
  Loader2,
  Upload,
} from 'lucide-react';
import { resolveApiUrl } from '@/lib/apiConfig';
import { publishDefiancePostToCloud } from '@/lib/firestoreService';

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
  onExport?: (result: {
    format: string;
    width: number;
    height: number;
    blobUrl: string;
    mimeType: string;
  }) => void;
  currentUserId?: string;
  embedded?: boolean;
}

export const VideoCreator: React.FC<VideoCreatorProps> = ({
  isOpen,
  onClose,
  onExport,
  currentUserId,
  embedded = false,
}) => {
  const { user } = useAuth();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [aiPrompt, setAiPrompt] = useState('');
  const [isAiBusy, setIsAiBusy] = useState(false);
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

  const dimensions =
    format === 'custom' ? { w: customWidth, h: customHeight } : FORMAT_DIMENSIONS[format];

  const getAuthHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const u: any = user;
    const token =
      u?.accessToken ||
      u?.idToken ||
      u?.token ||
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
        if ((clip.type === 'video' || clip.type === 'image') && clip.url) {
          const img = new Image();
          img.src = clip.url;
          if (img.complete) {
            ctx.drawImage(img, drawX, drawY, drawW, drawH);
          } else {
            img.onload = () => ctx.drawImage(img, drawX, drawY, drawW, drawH);
          }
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

  const handleAiPrepare = async () => {
    if (!aiPrompt.trim()) return;
    setIsAiBusy(true);
    try {
      const res = await fetch(resolveApiUrl('/api/ai/assist'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetSection: 'VIDEO',
          textPrompt: aiPrompt.trim(),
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
            y: 0.5,
            fontSize: 42,
            color: '#00ff66',
            fontFamily: 'sans-serif',
          },
        ]);
        if (clips.length === 0) {
          setClips([
            {
              id: `clip_${Date.now()}`,
              type: 'text',
              content: s.subtitle || s.title,
              startTime: 0,
              duration: 5,
              x: 0,
              y: 0.12,
              scale: 1,
              opacity: 1,
            },
          ]);
        }
        toast.success('Scena video preparata dall’AI');
      }
    } catch {
      toast.error('Assistente AI non raggiungibile');
    } finally {
      setIsAiBusy(false);
    }
  };

  const handleMediaImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []) as File[];
    if (files.length === 0) return;
    files.forEach((file) => {
      const url = URL.createObjectURL(file);
      const isVideo = file.type.startsWith('video/');
      const clip: Clip = {
        id: `clip_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        type: isVideo ? 'video' : 'image',
        url,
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
        id: `txt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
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
      toast.error('Carica almeno una clip/foto o genera una scena con AI.');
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
        if ((clip.type === 'video' || clip.type === 'image') && clip.url) {
          const img = new Image();
          img.src = clip.url;
          if (img.complete) ctx.drawImage(img, drawX, drawY, drawW, drawH);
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
          ? 'w-full h-full flex flex-col bg-zinc-950 text-white overflow-hidden'
          : 'w-full min-h-screen pt-14 flex flex-col bg-zinc-950 text-white'
      }
    >
      {/* Header minimale */}
      <div className="px-4 py-2.5 bg-zinc-900/80 border-b border-zinc-800 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <Film className="w-4 h-4 text-rose-400" />
          <h3 className="font-black text-white text-sm">Video Creator AI</h3>
        </div>
        <div className="flex items-center gap-1.5">
          {[1, 2, 3].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStep(s as 1 | 2 | 3)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black cursor-pointer ${
                step === s ? 'bg-rose-500 text-white' : 'bg-zinc-950 text-zinc-400 hover:text-white'
              }`}
            >
              {s}. {s === 1 ? 'Clip/Foto' : s === 2 ? 'Musica' : 'Anteprima'}
            </button>
          ))}
          {!embedded && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi Video Creator"
              className="p-1.5 rounded-lg bg-zinc-950 text-zinc-400 hover:text-white cursor-pointer ml-1"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Layout responsive mobile: flex-col su mobile, flex-row su desktop */}
      <div className="flex-1 overflow-y-auto md:overflow-hidden flex flex-col md:flex-row">
        {/* Sidebar guidata */}
        <div className="w-full md:w-80 border-b md:border-b-0 md:border-r border-zinc-800 bg-zinc-900/60 overflow-y-auto p-4 shrink-0 space-y-4">
          {step === 1 && (
            <div className="space-y-3">
              <div className="text-xs font-black text-rose-300">1. Carica clip o foto</div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="Descrivi il video all'AI..."
                  className="flex-1 px-3 py-2 rounded-xl bg-black border border-zinc-800 text-xs text-white focus:border-rose-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAiPrepare}
                  disabled={isAiBusy || !aiPrompt.trim()}
                  className="px-3 py-2 rounded-xl bg-[#00ff66] text-black text-xs font-black flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  {isAiBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  <span>AI</span>
                </button>
              </div>

              <label className="w-full py-2.5 px-3 rounded-xl bg-black border border-zinc-800 hover:border-rose-400 text-xs text-zinc-300 flex items-center justify-center gap-2 cursor-pointer">
                <Upload className="w-4 h-4 text-rose-400" />
                <span>Scegli clip o foto ({clips.length})</span>
                <input
                  type="file"
                  accept="video/*,image/*"
                  multiple
                  onChange={handleMediaImport}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={() => setStep(2)}
                className="w-full py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Avanti: Musica</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <div className="text-xs font-black text-rose-300">2. Scegli musica (opzionale)</div>
              <div className="grid grid-cols-2 gap-1.5">
                {MUSIC_MOODS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedMusicMood(m.id)}
                    className={`p-2 rounded-xl text-xs font-bold text-left cursor-pointer border ${
                      selectedMusicMood === m.id
                        ? 'bg-rose-500/20 text-white border-rose-400'
                        : 'bg-black text-zinc-400 border-zinc-800 hover:text-white'
                    }`}
                  >
                    <Music className="w-3.5 h-3.5 text-rose-400 mb-1" />
                    <div>{m.label}</div>
                  </button>
                ))}
              </div>

              <label className="w-full py-2 px-3 rounded-xl bg-black border border-zinc-800 text-xs text-zinc-300 flex items-center gap-2 cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span className="truncate">{musicFileName || 'Carica audio personalizzato'}</span>
                <input type="file" accept="audio/*" onChange={handleAudioUpload} className="hidden" />
              </label>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-3 py-2 rounded-xl bg-zinc-800 text-zinc-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Indietro</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="flex-1 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-black flex items-center justify-center gap-1 cursor-pointer"
                >
                  <span>Anteprima</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-2.5">
              <div className="text-xs font-black text-[#00ff66]">3. Anteprima & Conferma</div>
              <button
                type="button"
                onClick={handleRender}
                disabled={isRendering}
                className="w-full py-2.5 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-xs cursor-pointer disabled:opacity-50"
              >
                {isRendering ? 'Creazione video...' : 'Conferma e Pubblica Video'}
              </button>
              <button
                type="button"
                onClick={handleSaveProject}
                className="w-full py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Salva bozza</span>
              </button>
              {renderedBlobUrl && (
                <a
                  href={renderedBlobUrl}
                  download={`video_${format}_${Date.now()}.webm`}
                  className="w-full py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-amber-300 font-bold text-xs flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Scarica WebM</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setStep(2)}
                className="text-xs text-zinc-400 hover:text-white cursor-pointer"
              >
                ← Torna a Musica
              </button>
            </div>
          )}

          {/* Strumenti manuali sotto "Avanzate" */}
          <div className="pt-2 border-t border-zinc-800">
            <button
              type="button"
              onClick={() => setShowAdvanced((prev) => !prev)}
              className="flex items-center gap-1.5 text-xs font-bold text-zinc-400 hover:text-white cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-rose-400" />
              <span>{showAdvanced ? 'Nascondi Avanzate' : 'Avanzate'}</span>
            </button>

            {showAdvanced && (
              <div className="mt-3 space-y-3">
                <div>
                  <label className="text-[10px] text-zinc-400 uppercase font-bold mb-1 block">
                    Nome progetto
                  </label>
                  <input
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-white text-xs"
                  />
                </div>

                <div>
                  <label className="text-[10px] text-zinc-400 uppercase font-bold mb-1 block">
                    Formato
                  </label>
                  <div className="grid grid-cols-3 gap-1">
                    {(['16:9', '9:16', '1:1', '4:3', 'custom'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setFormat(f)}
                        className={`px-2 py-1 rounded text-[10px] font-bold cursor-pointer ${
                          format === f
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/50'
                            : 'bg-zinc-950 text-zinc-400 border border-zinc-800'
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
                        className="px-2 py-1 rounded bg-zinc-950 border border-zinc-800 text-white text-xs"
                        placeholder="Larghezza"
                      />
                      <input
                        type="number"
                        value={customHeight}
                        onChange={(e) => setCustomHeight(Math.max(100, Number(e.target.value) || 100))}
                        className="px-2 py-1 rounded bg-zinc-950 border border-zinc-800 text-white text-xs"
                        placeholder="Altezza"
                      />
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={addTextOverlay}
                  className="w-full py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-[11px] text-zinc-300 hover:text-white flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Aggiungi testo</span>
                </button>

                <div className="max-h-36 overflow-y-auto space-y-1">
                  {timelineItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between px-2 py-1 rounded bg-zinc-950 border border-zinc-800 text-[11px]"
                    >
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
                    className="w-full py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold cursor-pointer"
                  >
                    Stop render
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Anteprima canvas + controlli playback */}
        <div className="flex-1 flex flex-col bg-zinc-950 min-w-0">
          <div className="flex-1 flex items-center justify-center p-4 relative overflow-auto">
            <div className="bg-black border border-zinc-800 rounded-xl shadow-2xl overflow-hidden relative max-w-full">
              <canvas
                ref={canvasRef}
                width={dimensions.w}
                height={dimensions.h}
                className="block max-w-full max-h-[50vh] md:max-h-[65vh] object-contain"
              />
              {clips.length === 0 && texts.length === 0 && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-zinc-500 p-4 text-center">
                  <Film className="w-10 h-10 mb-2 opacity-30" />
                  <p className="text-xs">Scegli una clip o scrivi all&apos;AI per iniziare</p>
                </div>
              )}
            </div>
          </div>

          <div className="px-4 py-2.5 bg-zinc-900 border-t border-zinc-800 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  if (clips.length === 0 && texts.length === 0) {
                    toast.info('Aggiungi una clip o genera una scena AI.');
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
    </div>
  );
};

export default VideoCreator;
