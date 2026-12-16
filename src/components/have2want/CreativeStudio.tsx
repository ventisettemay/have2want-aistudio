import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { toast } from 'sonner';
import {
  X,
  Download,
  Save,
  Image as ImageIcon,
  Sparkles,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { resolveApiUrl } from '@/lib/apiConfig';

export type CreativeFormat = '300x250' | '728x90' | '320x50' | '1080x1080' | '1200x628' | 'custom';

const FORMAT_DIMENSIONS: Record<CreativeFormat, { w: number; h: number }> = {
  '300x250': { w: 300, h: 250 },
  '728x90': { w: 728, h: 90 },
  '320x50': { w: 320, h: 50 },
  '1080x1080': { w: 1080, h: 1080 },
  '1200x628': { w: 1200, h: 628 },
  custom: { w: 300, h: 250 },
};

const TEMPLATES = [
  { id: 'emerald_pulse', label: 'Pulse Verde', bg: '#052e16', color: '#ffffff', accent: '#00ff66' },
  { id: 'dark_minimal', label: 'Dark Minimal', bg: '#09090b', color: '#f4f4f5', accent: '#00ff66' },
  { id: 'gold_verified', label: 'Oro Pi', bg: '#1c1917', color: '#fef3c7', accent: '#facc15' },
  { id: 'neon_promo', label: 'Notte Slate', bg: '#0f172a', color: '#ffffff', accent: '#38bdf8' },
];

interface CreativeStudioProps {
  isOpen?: boolean;
  onClose?: () => void;
  onExport?: (result: { format: string; width: number; height: number; dataUrl: string; mimeType: string }) => void;
  currentUserId?: string;
  currentCity?: string;
  currentBusinessName?: string;
  embedded?: boolean;
}

export const CreativeStudio: React.FC<CreativeStudioProps> = ({
  isOpen = false,
  onClose = () => {},
  onExport,
  currentUserId,
  currentCity = '',
  currentBusinessName = '',
  embedded = false,
}) => {
  const { user } = useAuth();
  const [aiPrompt, setAiPrompt] = useState<string>('');
  const [isAiLoading, setIsAiLoading] = useState<boolean>(false);
  const [showAdvanced, setShowAdvanced] = useState<boolean>(false);

  const [format, setFormat] = useState<CreativeFormat>('300x250');
  const [customWidth, setCustomWidth] = useState<number>(300);
  const [customHeight, setCustomHeight] = useState<number>(250);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('emerald_pulse');

  const [title, setTitle] = useState<string>(() => currentBusinessName || 'Offerta Locale');
  const [subtitle, setSubtitle] = useState<string>(() => (currentCity ? `Attivo a ${currentCity}` : 'Pagamento in Pi Coin'));
  const [cta, setCta] = useState<string>('Scopri ora');

  const [bgColor, setBgColor] = useState<string>('#052e16');
  const [textColor, setTextColor] = useState<string>('#ffffff');
  const [accentColor, setAccentColor] = useState<string>('#00ff66');
  const [fontSizeTitle, setFontSizeTitle] = useState<number>(30);
  const [fontSizeSubtitle, setFontSizeSubtitle] = useState<number>(16);
  const [filterType, setFilterType] = useState<'none' | 'grayscale' | 'sepia' | 'invert' | 'blur' | 'brightness' | 'contrast'>('none');
  const [bgImage, setBgImage] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [mediaItems, setMediaItems] = useState<Array<{ id: string; fileUrl: string; fileName: string }>>([]);
  const [projectName, setProjectName] = useState<string>('Creatività H2W');

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const dimensions = format === 'custom' ? { w: customWidth, h: customHeight } : FORMAT_DIMENSIONS[format];

  // Auto-prefill da dati posizione / attività utente
  useEffect(() => {
    if (!isOpen && !embedded) return;
    const savedBiz = typeof localStorage !== 'undefined' ? localStorage.getItem('h2w_saved_business_name') || '' : '';
    const savedCity = typeof localStorage !== 'undefined' ? localStorage.getItem('h2w_saved_user_city') || '' : '';
    const resolvedBiz = currentBusinessName || savedBiz;
    const resolvedCity = currentCity || savedCity;
    if (resolvedBiz && title === 'Offerta Locale') {
      setTitle(resolvedBiz);
    }
    if (resolvedCity && subtitle === 'Pagamento in Pi Coin') {
      setSubtitle(`Disponibile a ${resolvedCity}`);
    }
  }, [isOpen, embedded, currentBusinessName, currentCity]);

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

  const applyTemplate = (tplId: string) => {
    const found = TEMPLATES.find((t) => t.id === tplId);
    if (!found) return;
    setSelectedTemplateId(found.id);
    setBgColor(found.bg);
    setTextColor(found.color);
    setAccentColor(found.accent);
  };

  const applyPixelFilter = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => {
    const id = ctx.getImageData(x, y, w, h);
    const data = id.data;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      if (filterType === 'brightness') {
        const f = 1.3;
        data[i] = Math.min(255, r * f);
        data[i + 1] = Math.min(255, g * f);
        data[i + 2] = Math.min(255, b * f);
      } else if (filterType === 'contrast') {
        const f = 1.4;
        const mid = 128;
        data[i] = Math.min(255, Math.max(0, mid + (r - mid) * f));
        data[i + 1] = Math.min(255, Math.max(0, mid + (g - mid) * f));
        data[i + 2] = Math.min(255, Math.max(0, mid + (b - mid) * f));
      }
    }
    ctx.putImageData(id, x, y);
  };

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.width = dimensions.w;
    canvas.height = dimensions.h;

    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, dimensions.w, dimensions.h);

    if (imgRef.current && bgImage) {
      ctx.save();
      ctx.filter = filterType === 'none' ? '' : filterType;
      ctx.drawImage(imgRef.current, 0, 0, dimensions.w, dimensions.h);
      if (filterType === 'brightness' || filterType === 'contrast') {
        applyPixelFilter(ctx, 0, 0, dimensions.w, dimensions.h);
      }
      ctx.restore();
    }

    ctx.strokeStyle = accentColor;
    ctx.lineWidth = Math.max(2, Math.round(dimensions.w * 0.008));
    ctx.strokeRect(4, 4, dimensions.w - 8, dimensions.h - 8);

    ctx.fillStyle = textColor;
    ctx.font = `bold ${fontSizeTitle}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title.slice(0, 36), dimensions.w / 2, dimensions.h * 0.36);

    ctx.font = `${fontSizeSubtitle}px sans-serif`;
    ctx.fillStyle = textColor;
    ctx.globalAlpha = 0.85;
    ctx.fillText(subtitle.slice(0, 46), dimensions.w / 2, dimensions.h * 0.54);
    ctx.globalAlpha = 1;

    const ctaW = Math.min(dimensions.w * 0.58, 210);
    const ctaH = Math.max(dimensions.h * 0.14, 32);
    const ctaX = (dimensions.w - ctaW) / 2;
    const ctaY = dimensions.h * 0.71;
    ctx.fillStyle = accentColor;
    ctx.fillRect(ctaX, ctaY, ctaW, ctaH);
    ctx.fillStyle = '#000000';
    ctx.font = `bold ${Math.max(13, Math.round(fontSizeSubtitle * 0.9))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cta.slice(0, 22), dimensions.w / 2, ctaY + ctaH / 2);
  }, [dimensions, bgColor, textColor, accentColor, title, subtitle, cta, fontSizeTitle, fontSizeSubtitle, filterType, bgImage]);

  useEffect(() => {
    draw();
  }, [draw]);

  const handleGenerateAi = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const promptText = aiPrompt.trim();
    if (!promptText || isAiLoading) return;

    setIsAiLoading(true);
    try {
      const res = await fetch(resolveApiUrl('/api/ai/assist'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetSection: 'CREATIVE',
          textPrompt: promptText,
          context: { city: currentCity, businessName: currentBusinessName },
        }),
      });
      const data = await res.json();
      if (data?.success && data.suggestion) {
        const s = data.suggestion;
        if (s.title) setTitle(s.title);
        if (s.subtitle || s.description) setSubtitle(s.subtitle || s.description);
        if (s.cta) setCta(s.cta);
        if (s.templateId) applyTemplate(s.templateId);
        toast.success('Proposta grafica pronta!');
      } else {
        toast.error(data?.error || 'Impossibile generare proposta');
      }
    } catch {
      toast.error('Errore connessione AI');
    } finally {
      setIsAiLoading(false);
    }
  };

  const handleBgImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const url = URL.createObjectURL(file);
    setBgImage(url);
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      draw();
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const saveProjectToBackend = async (dataUrl: string, mimeType: string) => {
    try {
      await fetch(resolveApiUrl('/api/ads/creative/projects'), {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          name: projectName || title || 'Creatività H2W',
          type: 'banner',
          canvasState: { format, dimensions, title, subtitle, cta, bgColor, textColor, accentColor },
          width: dimensions.w,
          height: dimensions.h,
          format,
          status: 'exported',
          exportedUrl: dataUrl,
          mimeType,
        }),
      });
    } catch {
      // ignore offline
    }
  };

  const handleExport = async (mimeType: 'image/png' | 'image/jpeg' | 'image/webp') => {
    if (!canvasRef.current) return;
    setIsExporting(true);
    try {
      const quality = mimeType === 'image/png' ? undefined : 0.92;
      const dataUrl = canvasRef.current.toDataURL(mimeType, quality);
      const link = document.createElement('a');
      link.download = `creative_${format}_${Date.now()}.${mimeType.split('/')[1]}`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      if (onExport) {
        onExport({ format, width: dimensions.w, height: dimensions.h, dataUrl, mimeType });
      }
      await saveProjectToBackend(dataUrl, mimeType);
      toast.success('Creatività pronta');
    } catch (err: any) {
      toast.error('Errore esportazione: ' + (err?.message || ''));
    } finally {
      setIsExporting(false);
    }
  };

  const handleSaveProject = async () => {
    setIsSaving(true);
    try {
      const res = await fetch(resolveApiUrl('/api/ads/creative/projects'), {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          name: projectName || title || 'Creatività H2W',
          type: 'banner',
          canvasState: { format, dimensions, title, subtitle, cta, bgColor, textColor, accentColor },
          width: dimensions.w,
          height: dimensions.h,
          format,
          status: 'draft',
        }),
      });
      if (res.ok) toast.success('Bozza salvata');
      else toast.info('Bozza pronta in locale');
    } catch {
      toast.info('Bozza pronta in locale');
    } finally {
      setIsSaving(false);
    }
  };

  const loadMedia = async () => {
    const uid = currentUserId || (user as any)?.id || 'local_user';
    try {
      const res = await fetch(resolveApiUrl(`/api/ads/creative/media?advertiserId=${uid}`), {
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        setMediaItems((data.media || []).map((m: any) => ({ id: m.id, fileUrl: m.fileUrl, fileName: m.fileName })));
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (isOpen || embedded) loadMedia();
  }, [isOpen, embedded, currentUserId, user]);

  const handleUseMedia = (item: { fileUrl: string; fileName: string }) => {
    setBgImage(item.fileUrl);
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      draw();
    };
    img.src = item.fileUrl;
    setMediaOpen(false);
  };

  if (!isOpen && !embedded) return null;

  return (
    <div
      className={
        embedded
          ? 'w-full h-full flex items-start justify-center p-2 sm:p-4 bg-zinc-950 overflow-y-auto'
          : 'fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-sm'
      }
    >
      <div
        className={
          embedded
            ? 'relative w-full max-w-5xl bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col text-sm text-white'
            : 'relative w-full max-w-5xl max-h-[95vh] bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col text-sm text-white'
        }
      >
        <div className="px-4 py-3 bg-zinc-900/90 border-b border-zinc-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-[#00ff66]" />
            <h3 className="font-black text-white text-sm tracking-tight">Creative Studio</h3>
          </div>
          {!embedded && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi Creative Studio"
              className="p-1.5 rounded-lg bg-zinc-950 text-zinc-400 hover:text-white border border-zinc-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto md:overflow-hidden flex flex-col md:flex-row">
          {/* Sidebar Controlli Essenziali */}
          <div className="w-full md:w-80 border-b md:border-b-0 md:border-r border-zinc-800 bg-zinc-900/50 md:overflow-y-auto p-4 shrink-0 space-y-4">
            {/* Prompt AI */}
            <form onSubmit={handleGenerateAi} className="space-y-2">
              <label className="text-[11px] text-zinc-300 font-bold block">
                Cosa vuoi pubblicizzare?
              </label>
              <div className="flex gap-1.5">
                <input
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="Es. Pizzeria -20% pagando in Pi..."
                  className="flex-1 px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-white text-xs focus:border-[#00ff66] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isAiLoading || !aiPrompt.trim()}
                  className="px-3 py-2 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] disabled:opacity-50 text-black font-black text-xs flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isAiLoading ? '...' : 'AI'}</span>
                </button>
              </div>
            </form>

            {/* Griglia anteprime grafiche pronte */}
            <div>
              <label className="text-[11px] text-zinc-400 font-bold mb-2 block">
                Anteprime grafiche pronte
              </label>
              <div className="grid grid-cols-2 gap-2">
                {TEMPLATES.map((tpl) => {
                  const isActive = selectedTemplateId === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => applyTemplate(tpl.id)}
                      style={{ backgroundColor: tpl.bg, color: tpl.color }}
                      className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all flex flex-col justify-between min-h-[70px] ${
                        isActive ? 'border-[#00ff66] ring-1 ring-[#00ff66]' : 'border-zinc-800 hover:border-zinc-600'
                      }`}
                    >
                      <span className="text-[10px] font-black truncate block">{title || tpl.label}</span>
                      <span
                        style={{ backgroundColor: tpl.accent }}
                        className="mt-2 inline-block self-start px-2 py-0.5 rounded text-[9px] font-black text-black truncate max-w-full"
                      >
                        {cta || 'Scopri'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Solo Formato, Titolo e CTA */}
            <div>
              <label className="text-[11px] text-zinc-400 font-bold mb-1.5 block">Formato</label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['300x250', '1080x1080', '728x90', '320x50', '1200x628', 'custom'] as CreativeFormat[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFormat(f)}
                    className={`px-2 py-1.5 rounded-lg text-[10px] font-bold cursor-pointer border ${
                      format === f
                        ? 'bg-[#00ff66]/15 text-[#00ff66] border-[#00ff66]/60'
                        : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-white'
                    }`}
                  >
                    {f === 'custom' ? 'Custom' : f}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <div>
                <label className="text-[11px] text-zinc-400 font-bold mb-1 block">Titolo</label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-white text-xs focus:border-[#00ff66] focus:outline-none"
                  placeholder="Titolo annuncio"
                />
              </div>
              <div>
                <label className="text-[11px] text-zinc-400 font-bold mb-1 block">CTA (Pulsante)</label>
                <input
                  value={cta}
                  onChange={(e) => setCta(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-white text-xs focus:border-[#00ff66] focus:outline-none"
                  placeholder="Es. Ordina ora"
                />
              </div>
            </div>

            {/* Strumenti manuali dentro Avanzate */}
            <div className="pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="w-full flex items-center justify-between py-1.5 text-xs font-bold text-zinc-300 hover:text-white cursor-pointer"
              >
                <span>Avanzate</span>
                {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>

              {showAdvanced && (
                <div className="mt-3 space-y-3 pt-2 border-t border-zinc-800/70">
                  <div>
                    <label className="text-[10px] text-zinc-400 font-bold mb-1 block">Sottotitolo</label>
                    <input
                      value={subtitle}
                      onChange={(e) => setSubtitle(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-white text-xs focus:border-[#00ff66] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-zinc-400 font-bold mb-1 block">Nome progetto</label>
                    <input
                      value={projectName}
                      onChange={(e) => setProjectName(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-white text-xs focus:border-[#00ff66] focus:outline-none"
                    />
                  </div>
                  {format === 'custom' && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="number"
                        value={customWidth}
                        onChange={(e) => setCustomWidth(Math.max(50, Number(e.target.value) || 50))}
                        className="px-2 py-1.5 rounded bg-zinc-950 border border-zinc-800 text-white text-xs"
                        placeholder="W"
                      />
                      <input
                        type="number"
                        value={customHeight}
                        onChange={(e) => setCustomHeight(Math.max(50, Number(e.target.value) || 50))}
                        className="px-2 py-1.5 rounded bg-zinc-950 border border-zinc-800 text-white text-xs"
                        placeholder="H"
                      />
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] text-zinc-400 block mb-1">Font Titolo ({fontSizeTitle}px)</label>
                      <input
                        type="range"
                        min={16}
                        max={64}
                        value={fontSizeTitle}
                        onChange={(e) => setFontSizeTitle(Number(e.target.value))}
                        className="w-full accent-[#00ff66]"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-zinc-400 block mb-1">Font Sottotitolo ({fontSizeSubtitle}px)</label>
                      <input
                        type="range"
                        min={10}
                        max={36}
                        value={fontSizeSubtitle}
                        onChange={(e) => setFontSizeSubtitle(Number(e.target.value))}
                        className="w-full accent-[#00ff66]"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <div>
                      <label className="text-[9px] text-zinc-500 block mb-1">Sfondo</label>
                      <input type="color" value={bgColor} onChange={(e) => setBgColor(e.target.value)} className="w-full h-7 bg-transparent cursor-pointer" />
                    </div>
                    <div>
                      <label className="text-[9px] text-zinc-500 block mb-1">Testo</label>
                      <input type="color" value={textColor} onChange={(e) => setTextColor(e.target.value)} className="w-full h-7 bg-transparent cursor-pointer" />
                    </div>
                    <div>
                      <label className="text-[9px] text-zinc-500 block mb-1">Accento</label>
                      <input type="color" value={accentColor} onChange={(e) => setAccentColor(e.target.value)} className="w-full h-7 bg-transparent cursor-pointer" />
                    </div>
                  </div>
                  <div>
                    <label className="text-[10px] text-zinc-400 font-bold mb-1 block">Sfondo / Media</label>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleBgImageChange}
                      className="w-full px-2 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-[11px] text-zinc-400"
                    />
                    <button
                      type="button"
                      onClick={() => setMediaOpen(true)}
                      className="mt-1.5 w-full py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-[11px] text-zinc-300 hover:text-white cursor-pointer"
                    >
                      Libreria media
                    </button>
                  </div>
                  <div>
                    <label className="text-[10px] text-zinc-400 font-bold mb-1 block">Filtro</label>
                    <div className="flex flex-wrap gap-1">
                      {(['none', 'grayscale', 'sepia', 'contrast', 'brightness', 'blur'] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setFilterType(f)}
                          className={`px-2 py-1 rounded text-[10px] font-bold border ${
                            filterType === f
                              ? 'bg-[#00ff66]/15 text-[#00ff66] border-[#00ff66]/60'
                              : 'bg-zinc-950 text-zinc-400 border-zinc-800'
                          }`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={handleSaveProject}
                      disabled={isSaving}
                      className="py-2 rounded-lg bg-zinc-950 border border-zinc-700 text-zinc-200 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Salva</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExport('image/webp')}
                      disabled={isExporting}
                      className="py-2 rounded-lg bg-zinc-950 border border-zinc-700 text-zinc-200 text-xs font-bold cursor-pointer"
                    >
                      WebP
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => handleExport('image/png')}
              disabled={isExporting}
              className="w-full py-2.5 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-xs flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{isExporting ? 'Esportazione...' : 'Usa Creatività (PNG)'}</span>
            </button>
          </div>

          {/* Canvas Anteprima */}
          <div className="flex-1 flex flex-col items-center justify-center bg-black p-4 min-h-[280px] relative overflow-auto">
            <div className="border border-zinc-800 rounded-xl shadow-2xl overflow-hidden bg-zinc-950">
              <canvas
                ref={canvasRef}
                width={dimensions.w}
                height={dimensions.h}
                className="block max-w-full max-h-[60vh] object-contain"
              />
            </div>
            <span className="mt-2 px-2.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400 text-[10px] font-mono">
              {dimensions.w} × {dimensions.h}
            </span>
          </div>
        </div>

        {mediaOpen && (
          <div className="absolute inset-0 z-10 bg-black/80 flex items-center justify-center p-4">
            <div className="bg-zinc-950 border border-zinc-800 rounded-2xl w-full max-w-md max-h-[75vh] flex flex-col overflow-hidden">
              <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
                <h4 className="font-bold text-white text-sm">Libreria media</h4>
                <button type="button" onClick={() => setMediaOpen(false)} className="p-1 text-zinc-400 hover:text-white">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-3 overflow-y-auto space-y-2">
                {mediaItems.length === 0 ? (
                  <div className="text-center py-6 text-zinc-500 text-xs">Nessun media salvato.</div>
                ) : (
                  mediaItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleUseMedia(item)}
                      className="w-full flex items-center gap-3 p-2 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-[#00ff66] cursor-pointer text-left"
                    >
                      <img src={item.fileUrl} alt="" className="w-10 h-10 rounded object-cover" />
                      <span className="text-xs text-zinc-200 truncate">{item.fileName}</span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default CreativeStudio;
