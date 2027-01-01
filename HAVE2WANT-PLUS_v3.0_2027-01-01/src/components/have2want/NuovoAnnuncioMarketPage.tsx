import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  Globe2,
  Layers,
  MapPin,
  Palette,
  Send,
  Sparkles,
  Sprout,
  Tag,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  HaveWantListing,
  InteractionIntent,
  PioneerUser,
  RealCategoryKey,
  RealSubcategoryKey,
} from '@/types';
import CreativeStudio from './CreativeStudio';
import ShowcaseAutoBar, { type ShowcaseAutoBarItem } from './ShowcaseAutoBar';

export type MarketShowcaseTarget = 'KM0' | 'MONDO' | 'USATO' | 'NUOVO';

interface NuovoAnnuncioMarketPageProps {
  currentUser?: PioneerUser;
  countryCode?: string;
  onAddWantListing?: (listing: HaveWantListing) => void;
  onBack?: () => void;
}

const SHOWCASE_TARGETS: Array<{
  id: MarketShowcaseTarget;
  label: string;
  subtitle: string;
  icon: React.ReactNode;
  activeClass: string;
  defaultCategory: RealCategoryKey;
  defaultSubcategory: RealSubcategoryKey;
}> = [
  {
    id: 'KM0',
    label: 'Filiera Km 0',
    subtitle: 'Prodotti locali e ritiro diretto',
    icon: <Sprout className="w-4 h-4 text-emerald-300 shrink-0" />,
    activeClass: 'bg-emerald-400/20 border-emerald-300/55 text-emerald-50',
    defaultCategory: 'alimentari_km0',
    defaultSubcategory: 'ortofrutta_fresca_stagione',
  },
  {
    id: 'MONDO',
    label: 'Specialità del Mondo',
    subtitle: 'Eccellenze tipiche e importatori',
    icon: <Globe2 className="w-4 h-4 text-sky-300 shrink-0" />,
    activeClass: 'bg-sky-400/20 border-sky-300/55 text-sky-50',
    defaultCategory: 'alimentari_km0',
    defaultSubcategory: 'olio_vino_conserve',
  },
  {
    id: 'USATO',
    label: 'Market Usato',
    subtitle: 'Vintage, seconda mano e scambio',
    icon: <Tag className="w-4 h-4 text-amber-300 shrink-0" />,
    activeClass: 'bg-amber-400/20 border-amber-300/55 text-amber-50',
    defaultCategory: 'elettronica_informatica',
    defaultSubcategory: 'telefonia_smartphone',
  },
  {
    id: 'NUOVO',
    label: 'Market Nuovo',
    subtitle: 'Articoli nuovi e store partner',
    icon: <Layers className="w-4 h-4 text-cyan-300 shrink-0" />,
    activeClass: 'bg-cyan-400/20 border-cyan-300/55 text-cyan-50',
    defaultCategory: 'elettronica_informatica',
    defaultSubcategory: 'hardware_computer',
  },
];

const CATEGORY_OPTIONS: Array<{
  category: RealCategoryKey;
  subcategory: RealSubcategoryKey;
  label: string;
}> = [
  { category: 'elettronica_informatica', subcategory: 'telefonia_smartphone', label: 'Tech e Telefonia' },
  { category: 'arredamento_casa', subcategory: 'arredamento_mobili', label: 'Casa e Arredo' },
  { category: 'abbigliamento_accessori', subcategory: 'accessori_moda', label: 'Moda e Accessori' },
  { category: 'attrezzi_lavoro', subcategory: 'elettroutensili_professionali', label: 'Attrezzi e Lavoro' },
  { category: 'auto_moto_veicoli', subcategory: 'veicoli_usati', label: 'Mobilità e Motori' },
  { category: 'alimentari_km0', subcategory: 'ortofrutta_fresca_stagione', label: 'Alimentari e Km 0' },
  { category: 'libri_scuola_cultura', subcategory: 'saggistica_narrativa', label: 'Libri e Cultura' },
];

export default function NuovoAnnuncioMarketPage({
  currentUser,
  countryCode,
  onAddWantListing,
  onBack,
}: NuovoAnnuncioMarketPageProps) {
  const [selectedShowcase, setSelectedShowcase] = useState<MarketShowcaseTarget>('USATO');
  const [intent, setIntent] = useState<InteractionIntent>('VENDO');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [city, setCity] = useState(currentUser?.city || '');
  const [piPriceInput, setPiPriceInput] = useState('');
  const [sku, setSku] = useState('');
  const [expiryDays, setExpiryDays] = useState<15 | 30>(30);
  const [categoryIdx, setCategoryIdx] = useState(0);
  const [photos, setPhotos] = useState<string[]>([]);
  const [showCreativeStudio, setShowCreativeStudio] = useState(false);
  const [isBarVisible, setIsBarVisible] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastScrollTopRef = useRef(0);

  const activeShowcaseConfig = useMemo(
    () => SHOWCASE_TARGETS.find((t) => t.id === selectedShowcase) || SHOWCASE_TARGETS[2],
    [selectedShowcase]
  );

  const handleBodyScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const current = e.currentTarget.scrollTop;
    const prev = lastScrollTopRef.current;
    if (current <= 12) {
      setIsBarVisible(true);
    } else if (current > prev + 10) {
      setIsBarVisible(false);
    } else if (current < prev - 8) {
      setIsBarVisible(true);
    }
    lastScrollTopRef.current = current;
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const remainingSlots = Math.max(0, 6 - photos.length);
    if (remainingSlots === 0) {
      toast.info('Puoi allegare al massimo 6 immagini per annuncio.');
      return;
    }

    const accepted = files.slice(0, remainingSlots);
    accepted.forEach((file) => {
      if (!file.type.startsWith('image/')) {
        toast.error(`Formato non valido: ${file.name}`);
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        toast.error(`File troppo grande (max 5 MB): ${file.name}`);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setPhotos((prev) => (prev.length >= 6 ? prev : [...prev, reader.result as string]));
        }
      };
      reader.readAsDataURL(file);
    });

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleRemovePhoto = (index: number) => {
    setPhotos((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleCreativeExport = (result: { dataUrl: string }) => {
    if (!result?.dataUrl) return;
    setPhotos((prev) => {
      const next = [result.dataUrl, ...prev.filter((p) => p !== result.dataUrl)];
      return next.slice(0, 6);
    });
    setShowCreativeStudio(false);
    toast.success('Grafica AI allegata al tuo annuncio!');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    const cleanDescription = description.trim();
    if (!cleanTitle) {
      toast.error('Inserisci un titolo per il tuo annuncio.');
      return;
    }
    if (!cleanDescription) {
      toast.error('Aggiungi una breve descrizione.');
      return;
    }

    setIsSubmitting(true);
    try {
      const parsedPi = Number.parseFloat(piPriceInput.replace(',', '.'));
      const validPiPrice = Number.isFinite(parsedPi) && parsedPi > 0 ? parsedPi : undefined;

      const selectedCat =
        selectedShowcase === 'KM0' || selectedShowcase === 'MONDO'
          ? {
              category: activeShowcaseConfig.defaultCategory,
              subcategory: activeShowcaseConfig.defaultSubcategory,
            }
          : CATEGORY_OPTIONS[categoryIdx] || CATEGORY_OPTIONS[0];

      const normalizedCountry = String(countryCode || '').trim().toUpperCase();
      const safeCountry = /^[A-Z]{2}$/.test(normalizedCountry) ? normalizedCountry : undefined;

      const now = Date.now();
      const expiresAt = new Date(now + expiryDays * 24 * 60 * 60 * 1000).toISOString();
      const cleanCity = city.trim() || currentUser?.city || 'Zona locale';

      const newListing: HaveWantListing = {
        id: `ann_${now}_${Math.random().toString(36).slice(2, 7)}`,
        intent,
        interactionForm:
          selectedShowcase === 'KM0'
            ? 'km0_filiera_corta'
            : intent === 'BARATTO_SCAMBIO'
              ? 'baratto_puro'
              : intent === 'ACQUISTO_CERCO'
                ? 'ricerca_bisogno'
                : 'cessione_pi',
        title: cleanTitle,
        description: cleanDescription,
        category: selectedCat.category,
        subcategory: selectedCat.subcategory,
        ...(validPiPrice !== undefined ? { piPrice: validPiPrice } : {}),
        author: {
          name: currentUser?.name || currentUser?.username || 'Pioneer',
          username: currentUser?.username || 'pioneer',
          avatar: currentUser?.avatar || '',
          reputation: 5,
          isPioneerVerified: Boolean(currentUser?.verifiedKYC),
          city: cleanCity,
        },
        ...(safeCountry ? { countryCode: safeCountry } : {}),
        city: cleanCity,
        locationArea: cleanCity,
        createdAt: new Date(now).toISOString(),
        expiresAt,
        expiryDays,
        ...(photos[0] ? { imageUrl: photos[0] } : {}),
        ...(photos.length > 0 ? { images: photos } : {}),
        ...(sku.trim() ? { sku: sku.trim() } : {}),
        tags: [
          selectedShowcase.toLowerCase(),
          intent.toLowerCase(),
          selectedCat.category,
        ],
        status: 'active',
        originType: 'REAL_P2P',
        isDemo: false,
      };

      if (onAddWantListing) {
        onAddWantListing(newListing);
      }
      toast.success(`Annuncio pubblicato in ${activeShowcaseConfig.label}!`);
      setTitle('');
      setDescription('');
      setPiPriceInput('');
      setSku('');
      setPhotos([]);
      setShowPreview(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const autoBarItems: ShowcaseAutoBarItem[] = [
    {
      id: 'modulo',
      label: 'Modulo',
      icon: <Upload className="w-4 h-4 shrink-0" />,
      active: !showPreview && !showCreativeStudio,
      accent: 'emerald',
      onSelect: () => {
        setShowCreativeStudio(false);
        setShowPreview(false);
      },
    },
    {
      id: 'grafica_ai',
      label: 'Crea Grafica AI',
      icon: <Sparkles className="w-4 h-4 shrink-0" />,
      active: showCreativeStudio,
      accent: 'sky',
      onSelect: () => setShowCreativeStudio(true),
    },
    {
      id: 'anteprima',
      label: 'Anteprima',
      icon: <Check className="w-4 h-4 shrink-0" />,
      active: showPreview && !showCreativeStudio,
      accent: 'amber',
      onSelect: () => {
        setShowCreativeStudio(false);
        setShowPreview((prev) => !prev);
      },
    },
    ...(onBack
      ? [
          {
            id: 'torna_market',
            label: 'Torna al Market',
            icon: <ArrowLeft className="w-4 h-4 shrink-0" />,
            accent: 'slate' as const,
            onSelect: onBack,
          },
        ]
      : []),
  ];

  if (showCreativeStudio) {
    return (
      <div className="fixed inset-0 z-[70] bg-[#161C27] flex flex-col overflow-hidden">
        <div className="px-4 h-12 bg-[#161C27]/95 border-b border-white/15 shrink-0 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setShowCreativeStudio(false)}
              className="p-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] text-white border border-white/15 cursor-pointer shrink-0"
              aria-label="Torna al modulo annuncio"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <Palette className="w-4 h-4 text-sky-300 shrink-0" />
            <h2 className="text-sm sm:text-base font-semibold text-white truncate">
              Crea Grafica AI per l&apos;annuncio
            </h2>
          </div>
        </div>
        <div className="flex-1 min-h-0 overflow-hidden">
          <CreativeStudio
            isOpen={true}
            embedded={true}
            onClose={() => setShowCreativeStudio(false)}
            onExport={handleCreativeExport}
            currentCity={city}
            currentBusinessName={title || currentUser?.name || ''}
            currentUserId={currentUser?.username}
            countryCode={countryCode}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      id="nuovo-annuncio-market-page"
      className="relative w-full h-full min-h-0 flex flex-col bg-[#232A38] bg-[radial-gradient(ellipse_at_top,_rgba(125,211,252,0.09),_transparent_55%),radial-gradient(ellipse_at_bottom_right,_rgba(110,231,183,0.07),_transparent_50%)] text-slate-50 overflow-hidden items-center"
    >
      <div className="relative w-full max-w-4xl flex-1 min-h-0 flex flex-col overflow-hidden">
        <header className="px-4 sm:px-6 h-12 bg-[#232A38]/85 backdrop-blur-xl border-b border-white/10 shrink-0 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="p-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] text-slate-100 border border-white/12 cursor-pointer shrink-0"
                aria-label="Indietro"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <h2 className="text-sm sm:text-base font-semibold tracking-tight text-white truncate">
              Nuovo Annuncio · Bacheca Market
            </h2>
          </div>
        </header>

        <ShowcaseAutoBar
          items={autoBarItems}
          visible={isBarVisible}
          onReveal={() => setIsBarVisible(true)}
          onHide={() => setIsBarVisible(false)}
          ariaLabel="Comandi Nuovo Annuncio"
        />

        <div
          onScroll={handleBodyScroll}
          className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y px-4 sm:px-6 py-4 pb-20 space-y-5"
        >
          {showPreview ? (
            <section className="max-w-lg mx-auto rounded-2xl bg-white/[0.06] backdrop-blur-xl border border-white/14 overflow-hidden space-y-0">
              <div className="h-56 bg-[#18202D] flex items-center justify-center overflow-hidden">
                {photos[0] ? (
                  <img
                    src={photos[0]}
                    alt={title || 'Anteprima annuncio'}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Camera className="w-10 h-10 text-slate-400/60" />
                )}
              </div>
              <div className="p-5 space-y-2">
                <div className="text-xs text-slate-300 flex items-center gap-1.5 flex-wrap">
                  <span>{activeShowcaseConfig.label}</span>
                  <span aria-hidden="true">·</span>
                  <span>{intent === 'VENDO' ? 'Vendo' : intent === 'BARATTO_SCAMBIO' ? 'Scambio' : 'Cerco'}</span>
                  {city.trim() && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{city.trim()}</span>
                    </>
                  )}
                </div>
                <h3 className="text-lg font-semibold text-white">
                  {title.trim() || 'Titolo del tuo annuncio'}
                </h3>
                <p className="text-sm text-slate-200/85 leading-relaxed">
                  {description.trim() || 'Qui apparirà la descrizione del tuo annuncio.'}
                </p>
                {piPriceInput.trim() && (
                  <div className="pt-2 text-xs font-mono text-emerald-200">
                    Valore indicativo: {piPriceInput.trim()} π (visibile solo nel dettaglio trattativa)
                  </div>
                )}
              </div>
            </section>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* 1. Scelta Vetrina */}
              <section className="space-y-2.5">
                <h3 className="text-xs font-semibold text-slate-300">
                  1. Scegli la vetrina di destinazione
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {SHOWCASE_TARGETS.map((target) => {
                    const active = selectedShowcase === target.id;
                    return (
                      <button
                        key={target.id}
                        type="button"
                        onClick={() => setSelectedShowcase(target.id)}
                        className={`text-left p-3.5 rounded-2xl border transition-colors cursor-pointer space-y-1.5 ${
                          active
                            ? target.activeClass
                            : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/12 text-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          {target.icon}
                          {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </div>
                        <div className="text-sm font-semibold leading-snug">{target.label}</div>
                        <div className="text-xs opacity-80 leading-snug">{target.subtitle}</div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* 2. Foto reali + tasto Crea Grafica AI */}
              <section className="rounded-2xl bg-white/[0.06] backdrop-blur-xl border border-white/12 p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-white">2. Foto o grafica dell&apos;annuncio</h3>
                    <p className="text-xs text-slate-300">
                      Carica fino a 6 foto reali oppure crea una locandina pronta con la grafica AI.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handleFileChange}
                      className="hidden"
                      id="nuovo-annuncio-photo-input"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-white/[0.1] hover:bg-white/[0.18] border border-white/18 text-white text-xs sm:text-sm font-semibold cursor-pointer"
                    >
                      <Camera className="w-4 h-4" />
                      <span>Carica foto</span>
                    </button>
                    <button
                      type="button"
                      id="btn-nuovo-annuncio-crea-grafica-ai"
                      onClick={() => setShowCreativeStudio(true)}
                      className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-sky-400/25 hover:bg-sky-400/35 border border-sky-300/50 text-sky-50 text-xs sm:text-sm font-semibold cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Crea Grafica AI</span>
                    </button>
                  </div>
                </div>

                {photos.length > 0 && (
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                    {photos.map((src, idx) => (
                      <div
                        key={`photo_${idx}`}
                        className="relative aspect-square rounded-xl overflow-hidden bg-[#171E2B] border border-white/15"
                      >
                        <img src={src} alt={`Allegato ${idx + 1}`} className="w-full h-full object-cover" />
                        <button
                          type="button"
                          onClick={() => handleRemovePhoto(idx)}
                          aria-label={`Rimuovi foto ${idx + 1}`}
                          className="absolute top-1 right-1 p-1 rounded-lg bg-black/70 hover:bg-rose-600 text-white border-0 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* 3. Dettagli essenziali */}
              <section className="rounded-2xl bg-white/[0.06] backdrop-blur-xl border border-white/12 p-4 sm:p-5 space-y-4">
                <h3 className="text-sm font-semibold text-white">3. Dettagli annuncio</h3>

                <div className="flex flex-wrap items-center gap-2">
                  {([
                    { id: 'VENDO', label: 'Vendo' },
                    { id: 'BARATTO_SCAMBIO', label: 'Scambio' },
                    { id: 'ACQUISTO_CERCO', label: 'Cerco' },
                  ] as const).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setIntent(item.id)}
                      className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs sm:text-sm font-semibold border cursor-pointer transition-colors ${
                        intent === item.id
                          ? 'bg-emerald-400/22 border-emerald-300/50 text-emerald-50'
                          : 'bg-white/[0.05] border-white/12 text-slate-200 hover:bg-white/[0.12]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1 sm:col-span-2">
                    <label htmlFor="annuncio-title" className="text-xs text-slate-300 block">
                      Titolo
                    </label>
                    <input
                      id="annuncio-title"
                      type="text"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Es. Fotocamera analogica, Olio nuovo, Cuffie wireless..."
                      className="w-full min-h-[42px] px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/15 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-sky-300/60"
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <label htmlFor="annuncio-desc" className="text-xs text-slate-300 block">
                      Descrizione
                    </label>
                    <textarea
                      id="annuncio-desc"
                      required
                      rows={3}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Condizioni, accessori inclusi, disponibilità ritiro o cosa cerchi in cambio..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/15 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-sky-300/60"
                    />
                  </div>

                  {(selectedShowcase === 'USATO' || selectedShowcase === 'NUOVO') && (
                    <div className="space-y-1">
                      <label htmlFor="annuncio-category" className="text-xs text-slate-300 block">
                        Tipologia
                      </label>
                      <select
                        id="annuncio-category"
                        value={categoryIdx}
                        onChange={(e) => setCategoryIdx(Number(e.target.value))}
                        className="w-full min-h-[42px] px-3 py-2.5 rounded-xl bg-[#161C27] border border-white/15 text-sm text-white focus:outline-none focus:border-sky-300/60"
                      >
                        {CATEGORY_OPTIONS.map((opt, idx) => (
                          <option key={opt.label} value={idx}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="space-y-1">
                    <label htmlFor="annuncio-city" className="text-xs text-slate-300 block">
                      Città o zona
                    </label>
                    <div className="relative">
                      <MapPin className="w-4 h-4 text-emerald-300/85 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="annuncio-city"
                        type="text"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="Località per ritiro o zona"
                        className="w-full min-h-[42px] pl-9 pr-3.5 py-2.5 rounded-xl bg-black/30 border border-white/15 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-sky-300/60"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="annuncio-pi" className="text-xs text-slate-300 block">
                      Valore in π (facoltativo, non mostrato in vetrina)
                    </label>
                    <input
                      id="annuncio-pi"
                      type="text"
                      inputMode="decimal"
                      value={piPriceInput}
                      onChange={(e) => setPiPriceInput(e.target.value)}
                      placeholder="Es. 12.5"
                      className="w-full min-h-[42px] px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/15 text-sm font-mono text-white placeholder-slate-400 focus:outline-none focus:border-sky-300/60"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="annuncio-sku" className="text-xs text-slate-300 block">
                      SKU / Codice (facoltativo)
                    </label>
                    <input
                      id="annuncio-sku"
                      type="text"
                      value={sku}
                      onChange={(e) => setSku(e.target.value)}
                      placeholder="Utile per verifica codice"
                      className="w-full min-h-[42px] px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/15 text-sm font-mono text-white placeholder-slate-400 focus:outline-none focus:border-sky-300/60"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="annuncio-expiry" className="text-xs text-slate-300 block">
                      Durata pubblicazione
                    </label>
                    <select
                      id="annuncio-expiry"
                      value={expiryDays}
                      onChange={(e) => setExpiryDays(Number(e.target.value) === 15 ? 15 : 30)}
                      className="w-full min-h-[42px] px-3 py-2.5 rounded-xl bg-[#161C27] border border-white/15 text-sm text-white focus:outline-none focus:border-sky-300/60"
                    >
                      <option value={15}>15 giorni</option>
                      <option value={30}>30 giorni</option>
                    </select>
                  </div>
                </div>
              </section>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[46px] py-3 px-5 rounded-2xl bg-emerald-400/28 hover:bg-emerald-400/38 disabled:opacity-50 border border-emerald-300/55 text-emerald-50 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Send className="w-4 h-4" />
                <span>Pubblica in {activeShowcaseConfig.label}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
