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
  ShieldCheck,
  Send,
  Palette,
  Radio,
} from 'lucide-react';
import { resolveApiUrl } from '@/lib/apiConfig';
import { getClientAuthHeaders } from '@/lib/clientAuthHeaders';
import { getCurrentPiAccessToken } from '@/lib/piSdkService';
import { FREE_STOCK_PRESETS, generateClientSidePattern } from '@/lib/creativeImageGenerator';
import { publishSyncMessage } from '@/lib/freeServicesConfig';
import { resolvePricingCountryCode } from '@/lib/priceLockClient';
import DisappearingAdBanner from './DisappearingAdBanner';
import VoiceAdCreatorModal from './VoiceAdCreatorModal';

export type CreativeFormat = '300x250' | '728x90' | '320x50' | '1080x1080' | '1200x628' | 'custom';

export const CREATOR_DISCLAIMER_STORAGE_KEY = 'h2w_creator_disclaimer_accepted_v1';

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

const BOTTOM_VISUAL_PRESETS: Array<{
  id: string;
  kind: 'Pubblicità' | 'Locandina';
  label: string;
  format: CreativeFormat;
  templateId: string;
  title: string;
  subtitle: string;
  cta: string;
  previewImage: string;
}> = [
  {
    id: 'preset_locandina_km0',
    kind: 'Locandina',
    label: 'Locandina Quadrata',
    format: '1080x1080',
    templateId: 'emerald_pulse',
    title: 'Evento & Offerta Km 0',
    subtitle: 'Scambio diretto e pagamento in Pi Coin',
    cta: 'Scopri in zona',
    previewImage: '/templates/preset_locandina_1080x1080.svg',
  },
  {
    id: 'preset_ad_box',
    kind: 'Pubblicità',
    label: 'Banner Pubblicità 300×250',
    format: '300x250',
    templateId: 'dark_minimal',
    title: 'Promo Attività Locale',
    subtitle: 'Solo prodotti verificati · Zero fiat',
    cta: 'Apri vetrina',
    previewImage: '/templates/preset_ad_300x250.svg',
  },
  {
    id: 'preset_locandina_oro',
    kind: 'Locandina',
    label: 'Locandina Oro Pi',
    format: '1200x628',
    templateId: 'gold_verified',
    title: 'Speciale Pioneer π',
    subtitle: 'Vantaggi dedicati nella tua città',
    cta: 'Usa Pi Coin',
    previewImage: '/templates/preset_locandina_1200x628.svg',
  },
  {
    id: 'preset_ad_strip',
    kind: 'Pubblicità',
    label: 'Striscia Alta 728×90',
    format: '728x90',
    templateId: 'neon_promo',
    title: 'Offerta Lampo H2W',
    subtitle: 'Confronta e ordina in app senza commissioni',
    cta: 'Vedi ora',
    previewImage: '/templates/preset_strip_728x90.svg',
  },
  {
    id: 'preset_ad_mobile',
    kind: 'Pubblicità',
    label: 'Mobile Entra/Esci 320×50',
    format: '320x50',
    templateId: 'emerald_pulse',
    title: 'Bottega Aperta',
    subtitle: 'Ritiro Km 0 in giornata',
    cta: 'Vai',
    previewImage: '/templates/preset_mobile_320x50.svg',
  },
];

interface AiTextMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  meta?: string;
}

interface CreativeStudioProps {
  isOpen?: boolean;
  onClose?: () => void;
  onExport?: (result: { format: string; width: number; height: number; dataUrl: string; mimeType: string }) => void;
  currentUserId?: string;
  currentCity?: string;
  currentBusinessName?: string;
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

export const CreativeStudio: React.FC<CreativeStudioProps> = ({
  isOpen = false,
  onClose = () => {},
  onExport,
  currentUserId,
  currentCity = '',
  currentBusinessName = '',
  countryCode,
  embedded = false,
}) => {
  const activeCountryCode = resolvePricingCountryCode(countryCode) || 'GLOBAL';
  const { user } = useAuth();
  const [disclaimerAccepted, setDisclaimerAccepted] = useState<boolean>(() => readDisclaimerAccepted());
  const [aiPrompt, setAiPrompt] = useState<string>('');
  const [isAiLoading, setIsAiLoading] = useState<boolean>(false);
  const [aiMessages, setAiMessages] = useState<AiTextMessage[]>([
    {
      id: 'welcome_ai',
      role: 'assistant',
      text: 'Scrivi cosa vuoi comunicare (pubblicità, locandina o promo attività). Preparerò testo, titolo e chiamata all’azione e li applicherò alla grafica.',
    },
  ]);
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
  const [isFreePresetsOpen, setIsFreePresetsOpen] = useState(false);
  const [voiceAdModalOpen, setVoiceAdModalOpen] = useState(false);

  const applyPresetStockPhoto = (preset: (typeof FREE_STOCK_PRESETS)[0]) => {
    const targetUrl = preset.fullUrl || preset.url;
    setBgImage(targetUrl);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (img.complete && img.naturalWidth > 0) {
        imgRef.current = img;
        draw();
        toast.success(`Foto stock "${preset.title}" applicata`);
      }
    };
    img.onerror = () => {
      toast.error('Impossibile caricare la foto stock.');
    };
    img.src = targetUrl;
    setIsFreePresetsOpen(false);
  };

  const applyGeneratedPattern = (style: 'emerald_mesh' | 'gold_cyber' | 'dark_radial' | 'purple_stream' | 'grid' | 'dots' | 'waves' | 'mesh' | 'stripes') => {
    const dataUrl = generateClientSidePattern(style, dimensions.w || 1200, dimensions.h || 630);
    setBgImage(dataUrl);
    const img = new Image();
    img.onload = () => {
      if (img.complete && img.naturalWidth > 0) {
        imgRef.current = img;
        draw();
        toast.success(`Pattern "${style}" generato sul dispositivo a zero costi`);
      }
    };
    img.src = dataUrl;
    setIsFreePresetsOpen(false);
  };

  const removeBgImage = () => {
    setBgImage(null);
    imgRef.current = null;
    draw();
    toast.info('Sfondo rimosso.');
  };

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const dimensions = format === 'custom' ? { w: customWidth, h: customHeight } : FORMAT_DIMENSIONS[format];

  useEffect(() => {
    if (!isOpen && !embedded) return;
    setDisclaimerAccepted(readDisclaimerAccepted());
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

  const handleAcceptDisclaimer = () => {
    setDisclaimerAccepted(true);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(CREATOR_DISCLAIMER_STORAGE_KEY, 'true');
      }
    } catch {
      // safe fallback
    }
    toast.success('Informativa accettata: ora puoi scrivere nell’AI Testuale.');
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

  const applyTemplate = (tplId: string) => {
    const found = TEMPLATES.find((t) => t.id === tplId);
    if (!found) return;
    setSelectedTemplateId(found.id);
    setBgColor(found.bg);
    setTextColor(found.color);
    setAccentColor(found.accent);
  };

  const applyBottomPreset = (preset: (typeof BOTTOM_VISUAL_PRESETS)[number]) => {
    setFormat(preset.format);
    applyTemplate(preset.templateId);
    setTitle(preset.title);
    setSubtitle(currentCity ? `${preset.subtitle} · ${currentCity}` : preset.subtitle);
    setCta(preset.cta);
    setBgImage(preset.previewImage);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (img.complete && img.naturalWidth > 0) {
        imgRef.current = img;
        draw();
      }
    };
    img.onerror = () => {
      imgRef.current = null;
      draw();
    };
    img.src = preset.previewImage;
    toast.success(`${preset.label} caricata nel canvas`);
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

    if (imgRef.current && bgImage && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      ctx.save();
      ctx.filter = filterType === 'none' ? '' : filterType;
      try {
        ctx.drawImage(imgRef.current, 0, 0, dimensions.w, dimensions.h);
        if (filterType === 'brightness' || filterType === 'contrast') {
          applyPixelFilter(ctx, 0, 0, dimensions.w, dimensions.h);
        }
      } catch {
        // Ignora errore di decodifica immagine su canvas
      }
      ctx.restore();
    }

    const isSvgTemplateActive = Boolean(bgImage && bgImage.startsWith('/templates/'));
    if (isSvgTemplateActive && imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      return;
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
    if (!disclaimerAccepted) {
      toast.error('Accetta prima la nota di non responsabilità per scrivere.');
      return;
    }
    const promptText = aiPrompt.trim();
    if (!promptText || isAiLoading) return;

    const userMsg: AiTextMessage = { id: `u_${Date.now()}`, role: 'user', text: promptText };
    setAiMessages((prev) => [...prev, userMsg]);
    setAiPrompt('');
    setIsAiLoading(true);

    try {
      const authHeaders = await getClientAuthHeaders();
      const res = await fetch(resolveApiUrl('/api/ai/assist'), {
        method: 'POST',
        headers: authHeaders,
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
        const replyText = [
          `Titolo: ${s.title || title}`,
          s.description ? `Testo: ${s.description}` : s.subtitle ? `Sottotitolo: ${s.subtitle}` : '',
          s.cta ? `Pulsante CTA: ${s.cta}` : '',
        ]
          .filter(Boolean)
          .join('\n');
        setAiMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now()}`,
            role: 'assistant',
            text: replyText,
            meta: data?.provider ? `AI (${data.provider}) · Applicato alla grafica` : 'Applicato alla grafica',
          },
        ]);
        toast.success('Testo AI e proposta grafica pronti!');
      } else {
        setAiMessages((prev) => [
          ...prev,
          { id: `e_${Date.now()}`, role: 'assistant', text: data?.error || 'Impossibile elaborare la richiesta.' },
        ]);
        toast.error(data?.error || 'Impossibile generare proposta');
      }
    } catch {
      setAiMessages((prev) => [
        ...prev,
        { id: `e_${Date.now()}`, role: 'assistant', text: 'Connessione AI non disponibile al momento.' },
      ]);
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
      if (img.complete && img.naturalWidth > 0) {
        imgRef.current = img;
        draw();
      }
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      toast.error('Immagine non valida o non decodificabile.');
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

      publishSyncMessage('CREATOR_PROMO_PUBLISHED', {
        id: `cs_${Date.now()}`,
        title: title || currentBusinessName || 'Creatività H2W',
        mediaUrl: dataUrl,
        placement: 'BANNER',
        countryCode: activeCountryCode,
      });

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
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (img.complete && img.naturalWidth > 0) {
        imgRef.current = img;
        draw();
      }
    };
    img.onerror = () => {
      toast.error('Immagine media non disponibile o non decodificabile.');
    };
    img.src = item.fileUrl;
    setMediaOpen(false);
  };

  if (!isOpen && !embedded) return null;

  return (
    <div
      className={
        embedded
          ? 'w-full h-full flex flex-col bg-zinc-950 text-white overflow-y-auto overscroll-y-contain touch-pan-y'
          : 'fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-sm'
      }
    >
      <div
        className={
          embedded
            ? 'relative w-full max-w-6xl mx-auto flex-1 min-h-0 flex flex-col text-sm text-white overflow-y-auto overscroll-y-contain touch-pan-y'
            : 'relative w-full max-w-6xl max-h-[95vh] bg-zinc-950 shadow-2xl overflow-y-auto overscroll-y-contain touch-pan-y flex flex-col text-sm text-white'
        }
      >
        {!embedded && (
          <div className="px-4 pt-3 pb-1 bg-zinc-950 flex items-center justify-end shrink-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi Creative Studio"
              className="p-1.5 bg-transparent border-0 text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Area Principale: A sinistra AI Testuale (+ testo breve non responsabilità), a destra anteprima */}
        <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-y-auto md:overflow-visible overscroll-y-contain touch-pan-y">
          {/* Colonna Sinistra: AI Testuale & Controlli */}
          <div className="w-full md:w-[420px] bg-zinc-900/35 p-4 shrink-0 flex flex-col gap-3 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y">
            <div className="flex items-center justify-between pb-1 border-b border-white/10">
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4 text-[#00ff66] shrink-0" />
                <h2 className="text-sm font-black tracking-tight text-white">Creative Studio</h2>
              </div>
              <button
                type="button"
                onClick={() => setVoiceAdModalOpen(true)}
                className="px-2.5 py-1 rounded bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 hover:text-white font-bold text-[10px] flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Radio className="w-3.5 h-3.5 text-[#00ff66] animate-pulse" />
                <span>Spot Audio Radio H2W</span>
              </button>
            </div>
            {/* Testo breve di non responsabilità dentro il pannello testuale sinistro */}
            <div className="p-3 bg-zinc-900/90 text-[11px] leading-relaxed text-zinc-300 space-y-2">
              <div className="flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-[#00ff66] shrink-0 mt-0.5" />
                <div>
                  <strong className="text-white block">Informativa di non responsabilità Creator</strong>
                  <span>
                    Dichiari di avere i diritti su testi, prompt, immagini e grafiche inseriti e ne resti l&apos;unico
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
                  id="btn-creator-accept-disclaimer"
                  onClick={handleAcceptDisclaimer}
                  className="w-full py-2 bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-xs cursor-pointer"
                >
                  Accetto · Scrivi nell&apos;AI Testuale
                </button>
              )}
            </div>

            {/* Thread AI Testuale */}
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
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
                    {msg.role === 'user' ? 'Tu' : 'AI Testuale'}
                  </div>
                  <div>{msg.text}</div>
                  {msg.meta && <div className="text-[10px] text-[#00ff66] mt-1 font-semibold">{msg.meta}</div>}
                </div>
              ))}
            </div>

            {/* Form Prompt AI Testuale (bloccato finché non accetta al primo ingresso) */}
            <form onSubmit={handleGenerateAi} className="space-y-2">
              <label htmlFor="creator-ai-textarea" className="text-[11px] text-zinc-300 font-bold block">
                Scrivi cosa vuoi pubblicizzare o creare
              </label>
              <textarea
                id="creator-ai-textarea"
                rows={3}
                value={aiPrompt}
                disabled={!disclaimerAccepted}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder={
                  disclaimerAccepted
                    ? 'Es. Locandina Pizzeria da Marco -20% pagando in Pi Coin questa settimana...'
                    : 'Accetta sopra la nota di non responsabilità per abilitare la scrittura...'
                }
                className="w-full px-3 py-2 bg-black text-white text-xs placeholder-zinc-500 focus:outline-none disabled:opacity-45 disabled:cursor-not-allowed resize-none"
              />
              <button
                type="submit"
                disabled={!disclaimerAccepted || isAiLoading || !aiPrompt.trim()}
                className="w-full py-2 bg-[#00ff66] hover:bg-[#00e65c] disabled:opacity-40 text-black font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {isAiLoading ? <Sparkles className="w-3.5 h-3.5 animate-pulse" /> : <Send className="w-3.5 h-3.5" />}
                <span>{isAiLoading ? 'Generazione testo...' : 'Genera testo & applica alla grafica'}</span>
              </button>
            </form>

            {/* Campi rapidi Titolo e CTA */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div>
                <label className="text-[10px] text-zinc-400 font-bold mb-1 block">Titolo</label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-zinc-950 text-white text-xs focus:outline-none"
                  placeholder="Titolo annuncio"
                />
              </div>
              <div>
                <label className="text-[10px] text-zinc-400 font-bold mb-1 block">CTA (Pulsante)</label>
                <input
                  value={cta}
                  onChange={(e) => setCta(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-zinc-950 text-white text-xs focus:outline-none"
                  placeholder="Es. Ordina ora"
                />
              </div>
            </div>

            {/* Avanzate */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="w-full flex items-center justify-between py-1.5 text-xs font-bold text-zinc-300 hover:text-white bg-transparent border-0 cursor-pointer"
              >
                <span>Avanzate</span>
                {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>

              {showAdvanced && (
                <div className="mt-2 space-y-2.5 pt-2 bg-zinc-950/60 p-2.5">
                  <div>
                    <label className="text-[10px] text-zinc-400 font-bold mb-1 block">Sottotitolo</label>
                    <input
                      value={subtitle}
                      onChange={(e) => setSubtitle(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-zinc-950 text-white text-xs focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-zinc-400 font-bold mb-1 block">Formato</label>
                    <div className="grid grid-cols-3 gap-1">
                      {(['300x250', '1080x1080', '728x90', '320x50', '1200x628', 'custom'] as CreativeFormat[]).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setFormat(f)}
                          className={`px-2 py-1 text-[10px] font-bold cursor-pointer ${
                            format === f ? 'bg-[#00ff66] text-black' : 'bg-zinc-900 text-zinc-400 hover:text-white'
                          }`}
                        >
                          {f === 'custom' ? 'Custom' : f}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="text-[10px] text-zinc-400 font-bold mb-1 block">Nome progetto</label>
                    <input
                      value={projectName}
                      onChange={(e) => setProjectName(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-zinc-950 text-white text-xs focus:outline-none"
                    />
                  </div>
                  {format === 'custom' && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="number"
                        value={customWidth}
                        onChange={(e) => setCustomWidth(Math.max(50, Number(e.target.value) || 50))}
                        className="px-2 py-1.5 bg-zinc-950 text-white text-xs"
                        placeholder="W"
                      />
                      <input
                        type="number"
                        value={customHeight}
                        onChange={(e) => setCustomHeight(Math.max(50, Number(e.target.value) || 50))}
                        className="px-2 py-1.5 bg-zinc-950 text-white text-xs"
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
                    <label className="text-[10px] text-zinc-400 font-bold mb-1 block">Sfondo / Foto locale</label>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleBgImageChange}
                      className="w-full px-2 py-1 bg-zinc-950 text-[11px] text-zinc-400"
                    />
                    <div className="grid grid-cols-2 gap-1.5 mt-1.5">
                      <button
                        type="button"
                        onClick={() => setMediaOpen(true)}
                        className="py-1.5 bg-zinc-900 text-[11px] text-zinc-300 hover:text-white cursor-pointer"
                      >
                        Libreria media
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsFreePresetsOpen((p) => !p)}
                        className="py-1.5 bg-amber-500/20 border border-amber-500/40 text-[11px] text-amber-300 font-bold hover:bg-amber-500/30 cursor-pointer flex items-center justify-center gap-1"
                      >
                        <Palette className="w-3.5 h-3.5" />
                        <span>Sfondi &amp; Pattern</span>
                      </button>
                    </div>

                    {bgImage && (
                      <button
                        type="button"
                        onClick={removeBgImage}
                        className="mt-1 w-full py-1 text-[10px] text-red-400 hover:text-red-300 cursor-pointer text-left"
                      >
                        ✕ Rimuovi immagine di sfondo
                      </button>
                    )}

                    {isFreePresetsOpen && (
                      <div className="mt-2 p-2.5 rounded-xl bg-zinc-900/90 border border-amber-500/40 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-black uppercase text-amber-400">
                            Pattern Geometrici Istantanei (Zero Rete)
                          </span>
                          <button
                            type="button"
                            onClick={() => setIsFreePresetsOpen(false)}
                            className="text-zinc-500 hover:text-white text-xs cursor-pointer"
                          >
                            ×
                          </button>
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          {(['waves', 'mesh', 'grid', 'dots', 'stripes'] as const).map((style) => (
                            <button
                              key={style}
                              type="button"
                              onClick={() => applyGeneratedPattern(style)}
                              className="px-2 py-1 rounded bg-zinc-950 border border-zinc-800 text-[10px] font-mono text-zinc-300 hover:text-[#00ff66] hover:border-[#00ff66] capitalize cursor-pointer"
                            >
                              {style}
                            </button>
                          ))}
                        </div>

                        <div className="pt-1 border-t border-zinc-800">
                          <div className="text-[10px] font-black uppercase text-amber-400 mb-1">
                            Foto Stock Gratuite (Food, Km0, Commerce, Tech)
                          </div>
                          <div className="grid grid-cols-3 gap-1.5 max-h-36 overflow-y-auto pr-1">
                            {FREE_STOCK_PRESETS.map((preset) => (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => applyPresetStockPhoto(preset)}
                                className="group relative rounded overflow-hidden border border-zinc-800 hover:border-amber-400 transition-all text-left cursor-pointer"
                              >
                                <img
                                  src={preset.thumbnail || preset.url}
                                  alt={preset.title}
                                  className="w-full h-12 object-cover"
                                  loading="lazy"
                                />
                                <div className="p-0.5 bg-black/80 text-[8px] text-zinc-300 truncate">
                                  {preset.title}
                                </div>
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="text-[10px] text-zinc-400 font-bold mb-1 block">Filtro</label>
                    <div className="flex flex-wrap gap-1">
                      {(['none', 'grayscale', 'sepia', 'contrast', 'brightness', 'blur'] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setFilterType(f)}
                          className={`px-2 py-1 text-[10px] font-bold cursor-pointer ${
                            filterType === f ? 'bg-[#00ff66] text-black' : 'bg-zinc-900 text-zinc-400'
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
                      className="py-2 bg-zinc-900 text-zinc-200 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Salva</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExport('image/webp')}
                      disabled={isExporting}
                      className="py-2 bg-zinc-900 text-zinc-200 text-xs font-bold cursor-pointer"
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
              className="w-full py-2.5 bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-xs flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{isExporting ? 'Esportazione...' : 'Usa Creatività (PNG)'}</span>
            </button>
          </div>

          {/* Colonna Destra: Anteprima Canvas */}
          <div className="flex-1 flex flex-col items-center justify-center bg-black p-4 min-h-[240px] relative overflow-auto">
            <canvas
              ref={canvasRef}
              width={dimensions.w}
              height={dimensions.h}
              data-allow-horizontal-swipe="true"
              className="block max-w-full max-h-[52vh] object-contain shadow-2xl"
            />
            <span className="mt-2 px-2 py-0.5 bg-zinc-900 text-zinc-400 text-[10px] font-mono">
              {dimensions.w} × {dimensions.h}
            </span>
          </div>
        </div>

        {/* In basso dove utile: Grafiche predefinite di pubblicità e locandine */}
        <div className="p-4 bg-zinc-950 space-y-3 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-black uppercase tracking-wider text-zinc-400">
              Grafiche predefinite · Pubblicità e Locandine
            </span>
            <span className="text-[10px] text-zinc-500">Clicca un modello per applicarlo subito</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
            {BOTTOM_VISUAL_PRESETS.map((preset) => {
              const tpl = TEMPLATES.find((t) => t.id === preset.templateId) || TEMPLATES[0];
              const isSelected = selectedTemplateId === preset.templateId && format === preset.format;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyBottomPreset(preset)}
                  className={`text-left cursor-pointer transition-opacity hover:opacity-95 flex flex-col bg-zinc-900/70 ${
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
                    <div className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-black/80 text-[9px] font-black uppercase tracking-wider text-emerald-400">
                      {preset.kind}
                    </div>
                  </div>
                  <div className="px-2.5 py-2 bg-zinc-950">
                    <div className="text-[11px] font-bold text-white truncate">{preset.label}</div>
                    <div className="text-[10px] text-zinc-400 truncate flex items-center justify-between mt-0.5">
                      <span>{preset.format}</span>
                      <span className="text-[9px] text-[#00ff66] font-semibold">{preset.cta}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <DisappearingAdBanner placement="creative_studio" sizeMode="compact" countryCode={activeCountryCode} />
        </div>

        {mediaOpen && (
          <div className="absolute inset-0 z-10 bg-black/85 flex items-center justify-center p-4">
            <div className="bg-zinc-950 w-full max-w-md max-h-[75vh] flex flex-col overflow-hidden shadow-2xl">
              <div className="px-4 py-3 flex items-center justify-between">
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
                      className="w-full flex items-center gap-3 p-2 bg-zinc-900 hover:bg-zinc-800 cursor-pointer text-left"
                    >
                      <img src={item.fileUrl} alt="" className="w-10 h-10 object-cover" />
                      <span className="text-xs text-zinc-200 truncate">{item.fileName}</span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
        {voiceAdModalOpen && (
          <VoiceAdCreatorModal
            isOpen={voiceAdModalOpen}
            onClose={() => setVoiceAdModalOpen(false)}
            defaultCity={currentCity}
            defaultSellerName={currentBusinessName}
            countryCode={activeCountryCode}
          />
        )}
      </div>
    </div>
  );
};

export default CreativeStudio;
