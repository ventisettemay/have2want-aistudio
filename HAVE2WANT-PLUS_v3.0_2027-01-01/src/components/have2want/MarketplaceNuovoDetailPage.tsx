import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Bookmark,
  CreditCard,
  ExternalLink,
  Layers,
  LayoutGrid,
  Package,
  Sparkles,
  Store,
  X,
} from 'lucide-react';
import { GlobalProduct } from '@/lib/globalProductsCatalog';
import { toSafeExternalUrl } from '@/lib/urlSafety';
import ShowcaseAutoBar, { type ShowcaseAutoBarItem } from './ShowcaseAutoBar';

import nuovoTechDeviceImg from '@/assets/images/nuovo_tech_device_1798276945895.jpg';
import nuovoAttrezziMobilitaImg from '@/assets/images/nuovo_attrezzi_mobilita_1798276947989.jpg';
import cardRicaricheDigitalImg from '@/assets/images/card_ricariche_digital_1798276947329.jpg';

export type NuovoDetailMode = 'NUOVO' | 'CARD_RICARICHE';

export interface NuovoExternalAffiliateLink {
  id: string;
  label: string;
  storeName: string;
  url: string;
  description?: string;
}

export interface MarketplaceNuovoDetailPageProps {
  mode?: NuovoDetailMode;
  selectedProduct?: GlobalProduct | any | null;
  allProducts?: Array<GlobalProduct | any>;
  externalLinks?: NuovoExternalAffiliateLink[];
  onBack: () => void;
  onSelectProduct?: (product: GlobalProduct | any) => void;
  onOpenOffer?: (product: GlobalProduct | any) => void;
  onBuildAffiliateUrl?: (product: GlobalProduct | any) => string;
}

type NuovoTypologyId = 'TECH_DEVICE' | 'ATTREZZI_MOBILITA' | 'CASA_MODA';
type CardTypologyId = 'CARD_PREPAGATE' | 'RICARICHE' | 'PASS_DIGITALI';
type NuovoViewMode = 'TIPOLOGIE' | 'PRODOTTI' | 'ESTERNI';

interface NuovoTypologyTile {
  id: NuovoTypologyId;
  label: string;
  subtitle: string;
  imageUrl?: string;
  staggerClass: string;
  keywords: string[];
}

const NUOVO_TYPOLOGY_TILES: NuovoTypologyTile[] = [
  {
    id: 'TECH_DEVICE',
    label: 'Tech e Device',
    subtitle: 'Audio, smart e informatica',
    imageUrl: nuovoTechDeviceImg,
    staggerClass: 'mt-0',
    keywords: ['tec', 'audio', 'smart', 'cuff', 'laptop', 'tablet', 'telef', 'elettr'],
  },
  {
    id: 'ATTREZZI_MOBILITA',
    label: 'Attrezzi e Mobilità',
    subtitle: 'Lavoro, bici e accessori',
    imageUrl: nuovoAttrezziMobilitaImg,
    staggerClass: 'mt-5 sm:mt-7',
    keywords: ['bricolag', 'attrezz', 'mobil', 'motor', 'bici', 'sport', 'casc'],
  },
  {
    id: 'CASA_MODA',
    label: 'Casa e Stile',
    subtitle: 'Oggetti nuovi e abbigliamento',
    staggerClass: 'mt-1 sm:mt-2',
    keywords: ['casa', 'moda', 'arred', 'accessor', 'cucin', 'design'],
  },
];

const CARD_TYPOLOGY_TILES: Array<{
  id: CardTypologyId;
  label: string;
  subtitle: string;
  staggerClass: string;
}> = [
  {
    id: 'CARD_PREPAGATE',
    label: 'Card Ricaricabili',
    subtitle: 'Carte digitali e gift card partner',
    staggerClass: 'mt-0',
  },
  {
    id: 'RICARICHE',
    label: 'Ricariche Partner',
    subtitle: 'Ricariche rapide e codici digitali',
    staggerClass: 'mt-5 sm:mt-7',
  },
  {
    id: 'PASS_DIGITALI',
    label: 'Pass e Servizi',
    subtitle: 'Abbonamenti e buoni digitali',
    staggerClass: 'mt-1 sm:mt-2',
  },
];

function matchesNuovoTypology(product: any, tile: NuovoTypologyTile): boolean {
  const hay = `${product?.category || ''} ${product?.categoryLabel || ''} ${product?.title || ''} ${product?.description || ''}`.toLowerCase();
  return tile.keywords.some((k) => hay.includes(k));
}

export default function MarketplaceNuovoDetailPage({
  mode = 'NUOVO',
  selectedProduct,
  allProducts = [],
  externalLinks = [],
  onBack,
  onSelectProduct,
  onOpenOffer,
  onBuildAffiliateUrl,
}: MarketplaceNuovoDetailPageProps) {
  const isCardMode = mode === 'CARD_RICARICHE';
  const [viewMode, setViewMode] = useState<NuovoViewMode>('TIPOLOGIE');
  const [selectedTypologyId, setSelectedTypologyId] = useState<NuovoTypologyId | null>(null);
  const [selectedCardTypologyId, setSelectedCardTypologyId] = useState<CardTypologyId | null>(null);
  const [selectedStoreName, setSelectedStoreName] = useState<string | null>(null);
  const [localActiveProduct, setLocalActiveProduct] = useState<any | null>(selectedProduct || null);
  const [selectedVariantIdx, setSelectedVariantIdx] = useState(0);
  const [isFavorite, setIsFavorite] = useState(false);
  const [isBarVisible, setIsBarVisible] = useState(true);
  const [pendingExternalTarget, setPendingExternalTarget] = useState<{
    url: string;
    storeName: string;
  } | null>(null);

  const lastScrollTopRef = useRef(0);

  React.useEffect(() => {
    setLocalActiveProduct(selectedProduct || null);
    setSelectedVariantIdx(0);
  }, [selectedProduct]);

  const activeItem = localActiveProduct || null;

  const selectedTypology = useMemo(
    () => NUOVO_TYPOLOGY_TILES.find((t) => t.id === selectedTypologyId) || null,
    [selectedTypologyId]
  );

  const selectedCardTypology = useMemo(
    () => CARD_TYPOLOGY_TILES.find((t) => t.id === selectedCardTypologyId) || null,
    [selectedCardTypologyId]
  );

  const variants: Array<{ label: string; colorHex?: string }> = useMemo(() => {
    if (Array.isArray(activeItem?.variants) && activeItem.variants.length > 0) {
      return activeItem.variants;
    }
    return [];
  }, [activeItem]);

  const realSpecs: Array<{ label: string; value: string }> = useMemo(() => {
    if (!activeItem) return [];
    const list: Array<{ label: string; value: string }> = [];
    if (activeItem.category) list.push({ label: 'Categoria', value: String(activeItem.category) });
    if (activeItem.sku) list.push({ label: 'SKU', value: String(activeItem.sku) });
    if (activeItem.ean) list.push({ label: 'EAN', value: String(activeItem.ean) });
    if (activeItem.partNumber) list.push({ label: 'Part Number', value: String(activeItem.partNumber) });
    if (activeItem.brand) list.push({ label: 'Brand', value: String(activeItem.brand) });
    if (typeof activeItem.availability === 'string' && activeItem.availability.trim()) {
      list.push({ label: 'Disponibilità', value: activeItem.availability.trim() });
    }
    return list.slice(0, 4);
  }, [activeItem]);

  const productsForView = useMemo(() => {
    const base = (allProducts || []).filter(Boolean);
    if (selectedTypology) {
      return base.filter((p) => matchesNuovoTypology(p, selectedTypology));
    }
    return base;
  }, [allProducts, selectedTypology]);

  const productsForStore = useMemo(() => {
    if (!selectedStoreName) return [];
    return (allProducts || []).filter(
      (p: any) => p && String(p.store || 'Store partner').trim() === selectedStoreName
    );
  }, [allProducts, selectedStoreName]);

  const handleOpenExternal = (url: string, storeName: string) => {
    const safeUrl = toSafeExternalUrl(url);
    if (!safeUrl) return;
    setPendingExternalTarget({ url: safeUrl, storeName });
  };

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

  const handleOpenProduct = (product: any) => {
    setSelectedStoreName(null);
    setLocalActiveProduct(product);
    setIsBarVisible(true);
    onSelectProduct?.(product);
  };

  const handleOpenStore = (storeName: string) => {
    setLocalActiveProduct(null);
    setSelectedStoreName(storeName);
    setIsBarVisible(true);
  };

  const handleStepBack = () => {
    if (selectedStoreName) {
      setSelectedStoreName(null);
      return;
    }
    if (activeItem) {
      setLocalActiveProduct(null);
      return;
    }
    if (selectedTypologyId) {
      setSelectedTypologyId(null);
      return;
    }
    if (selectedCardTypologyId) {
      setSelectedCardTypologyId(null);
      return;
    }
    if (viewMode !== 'TIPOLOGIE') {
      setViewMode('TIPOLOGIE');
      return;
    }
    onBack();
  };

  const theme = isCardMode
    ? {
        bg: 'bg-[#120E24] bg-[radial-gradient(ellipse_at_top,_rgba(124,58,237,0.18),_transparent_55%),radial-gradient(ellipse_at_bottom_right,_rgba(14,165,233,0.12),_transparent_50%)]',
        headerBg: 'bg-[#141028]/90 border-violet-300/18',
        textPrimary: 'text-violet-50',
        textMuted: 'text-violet-200/80',
        cardBg: 'bg-[#1D173A]/75 border-violet-300/20',
        accentText: 'text-sky-200',
        accentIcon: 'text-sky-300',
        ctaBtn: 'bg-violet-500/28 hover:bg-violet-500/40 border-violet-300/50 text-white',
        modalBg: 'bg-[#1A1533] border-violet-300/30',
        accentKey: 'sky' as const,
      }
    : {
        bg: 'bg-[#0C191A] bg-[radial-gradient(ellipse_at_top,_rgba(16,185,129,0.14),_transparent_55%),radial-gradient(ellipse_at_bottom_right,_rgba(14,165,233,0.13),_transparent_50%)]',
        headerBg: 'bg-[#0E1E20]/90 border-emerald-300/15',
        textPrimary: 'text-emerald-50',
        textMuted: 'text-cyan-100/75',
        cardBg: 'bg-[#122629]/75 border-cyan-300/18',
        accentText: 'text-cyan-200',
        accentIcon: 'text-cyan-300',
        ctaBtn: 'bg-emerald-400/25 hover:bg-emerald-400/35 border-emerald-300/50 text-emerald-50',
        modalBg: 'bg-[#112427] border-cyan-300/28',
        accentKey: 'emerald' as const,
      };

  const autoBarItems: ShowcaseAutoBarItem[] = isCardMode
    ? [
        {
          id: 'tipologie',
          label: 'Tipologie',
          icon: <LayoutGrid className="w-4 h-4 shrink-0" />,
          active: viewMode === 'TIPOLOGIE' && !selectedCardTypologyId,
          accent: 'sky',
          onSelect: () => {
            setSelectedCardTypologyId(null);
            setViewMode('TIPOLOGIE');
          },
        },
        ...CARD_TYPOLOGY_TILES.map((t) => ({
          id: t.id,
          label: t.label,
          icon: <CreditCard className="w-4 h-4 shrink-0" />,
          active: selectedCardTypologyId === t.id,
          accent: 'sky' as const,
          onSelect: () => {
            setSelectedCardTypologyId(t.id);
            setViewMode('TIPOLOGIE');
          },
        })),
      ]
    : [
        {
          id: 'tipologie',
          label: 'Tipologie',
          icon: <LayoutGrid className="w-4 h-4 shrink-0" />,
          active: viewMode === 'TIPOLOGIE' && !selectedTypologyId && !activeItem && !selectedStoreName,
          accent: 'emerald',
          onSelect: () => {
            setSelectedStoreName(null);
            setLocalActiveProduct(null);
            setSelectedTypologyId(null);
            setViewMode('TIPOLOGIE');
          },
        },
        {
          id: 'prodotti',
          label: 'Tutti i prodotti',
          icon: <Layers className="w-4 h-4 shrink-0" />,
          active: viewMode === 'PRODOTTI' && !selectedTypologyId && !activeItem && !selectedStoreName,
          accent: 'sky',
          onSelect: () => {
            setSelectedStoreName(null);
            setLocalActiveProduct(null);
            setSelectedTypologyId(null);
            setViewMode('PRODOTTI');
          },
        },
        ...(externalLinks.length > 0
          ? [
              {
                id: 'esterni',
                label: 'Store partner',
                icon: <ExternalLink className="w-4 h-4 shrink-0" />,
                active: viewMode === 'ESTERNI' && !activeItem && !selectedStoreName,
                accent: 'amber' as const,
                onSelect: () => {
                  setSelectedStoreName(null);
                  setLocalActiveProduct(null);
                  setSelectedTypologyId(null);
                  setViewMode('ESTERNI');
                },
              },
            ]
          : []),
      ];

  const headerTitle = selectedStoreName
    ? selectedStoreName
    : activeItem?.title
      ? activeItem.title
      : selectedTypology
        ? selectedTypology.label
        : selectedCardTypology
          ? selectedCardTypology.label
          : viewMode === 'ESTERNI'
            ? 'Store Partner Esterni'
            : viewMode === 'PRODOTTI'
              ? 'Prodotti Nuovi'
              : isCardMode
                ? 'Card e Ricariche'
                : 'Market Nuovo';

  const renderProductCard = (item: any) => {
    const storeName = String(item.store || 'Store partner').trim();
    return (
      <article
        key={item.id || item.title}
        className={`rounded-2xl backdrop-blur-xl border overflow-hidden flex flex-col justify-between ${theme.cardBg}`}
      >
        <button
          type="button"
          onClick={() => handleOpenProduct(item)}
          className="text-left block w-full bg-transparent border-0 p-0 cursor-pointer"
        >
          <div className="w-full h-44 bg-black/30 flex items-center justify-center overflow-hidden">
            {item.imageUrl ? (
              <img
                src={item.imageUrl}
                alt={item.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
                loading="lazy"
              />
            ) : (
              <Package className={`w-8 h-8 opacity-50 ${theme.accentIcon}`} />
            )}
          </div>
          <div className="p-4 space-y-1">
            <div className={`text-xs ${theme.textMuted}`}>
              {item.categoryLabel || item.category || 'Nuovo'}
            </div>
            <h3 className="text-base font-semibold text-white leading-snug line-clamp-1">
              {item.title}
            </h3>
            {item.sku && (
              <div className="text-[11px] font-mono text-slate-300/75">
                SKU: {item.sku}
              </div>
            )}
          </div>
        </button>

        <div className="px-4 pb-3.5 pt-2 border-t border-white/10 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => handleOpenStore(storeName)}
            className={`inline-flex items-center gap-1.5 text-xs font-semibold hover:text-white bg-transparent border-0 p-1 cursor-pointer min-w-0 ${theme.accentText}`}
          >
            <Store className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{storeName}</span>
          </button>
          <button
            type="button"
            onClick={() => handleOpenProduct(item)}
            className="text-xs font-semibold text-white bg-white/[0.1] hover:bg-white/[0.18] px-3 py-1.5 rounded-xl border-0 cursor-pointer shrink-0"
          >
            Apri
          </button>
        </div>
      </article>
    );
  };

  return (
    <div
      id={isCardMode ? 'marketplace-card-ricariche-page' : 'marketplace-nuovo-detail-page'}
      className={`fixed inset-0 z-50 ${theme.bg} ${theme.textPrimary} flex flex-col overflow-hidden items-center`}
    >
      <div className="relative w-full max-w-5xl flex-1 min-h-0 flex flex-col overflow-hidden">
        {/* Header essenziale 1 riga */}
        <header className={`px-4 sm:px-6 h-12 backdrop-blur-xl border-b shrink-0 flex items-center justify-between gap-3 ${theme.headerBg}`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={handleStepBack}
              className="p-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] text-white border border-white/15 cursor-pointer shrink-0 transition-colors"
              aria-label="Indietro"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            {isCardMode ? (
              <CreditCard className={`w-4 h-4 shrink-0 ${theme.accentIcon}`} />
            ) : (
              <Sparkles className={`w-4 h-4 shrink-0 ${theme.accentIcon}`} />
            )}
            <h2 className="text-sm sm:text-base font-semibold tracking-tight text-white truncate">
              {headerTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onBack}
            className={`text-xs font-medium hover:text-white bg-transparent border-0 p-1 cursor-pointer whitespace-nowrap shrink-0 ${theme.textMuted}`}
          >
            Esci
          </button>
        </header>

        {/* Unica barra interna a scomparsa, leggibile da cellulare */}
        <ShowcaseAutoBar
          items={autoBarItems}
          visible={isBarVisible}
          onReveal={() => setIsBarVisible(true)}
          onHide={() => setIsBarVisible(false)}
          ariaLabel={isCardMode ? 'Comandi Card e Ricariche' : 'Comandi Market Nuovo'}
        />

        {/* Corpo scorrevole */}
        <div
          onScroll={handleBodyScroll}
          className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y px-4 sm:px-6 py-4 pb-16 space-y-5"
        >
          {/* MODALITÀ CARD & RICARICHE */}
          {isCardMode && (
            <>
              {!selectedCardTypology ? (
                <section aria-label="Tipologie Card e Ricariche" className="pb-6">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 items-start">
                    {CARD_TYPOLOGY_TILES.map((tile, idx) => (
                      <button
                        key={tile.id}
                        type="button"
                        onClick={() => setSelectedCardTypologyId(tile.id)}
                        className={`group relative w-full aspect-[3/4] rounded-2xl overflow-hidden text-left border border-violet-300/28 shadow-[0_12px_28px_-14px_rgba(0,0,0,0.7)] cursor-pointer p-0 bg-[#1B1438] transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/70 ${tile.staggerClass}`}
                      >
                        {idx === 0 ? (
                          <img
                            src={cardRicaricheDigitalImg}
                            alt={tile.label}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        ) : (
                          <div
                            className={`w-full h-full flex items-center justify-center ${
                              idx === 1
                                ? 'bg-gradient-to-br from-[#2E1065] via-[#1E1B4B] to-[#0C4A6E]'
                                : 'bg-gradient-to-br from-[#3B0764] via-[#172554] to-[#0F172A]'
                            }`}
                          >
                            <CreditCard className="w-12 h-12 text-sky-200/45" />
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-[#0D0A1C]/92 via-[#0D0A1C]/30 to-transparent" />
                        <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-4 space-y-1">
                          <h3 className="text-sm sm:text-base font-semibold text-white leading-snug drop-shadow">
                            {tile.label}
                          </h3>
                          <p className="text-xs text-violet-100/85 leading-snug">
                            {tile.subtitle}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              ) : (
                <section className="space-y-4">
                  {externalLinks.length === 0 ? (
                    <div className={`rounded-2xl border p-6 text-center text-sm ${theme.cardBg} ${theme.textMuted}`}>
                      Nessun partner digitale configurato per questa selezione.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {externalLinks.map((link) => {
                        const safeUrl = toSafeExternalUrl(link.url);
                        if (!safeUrl) return null;
                        return (
                          <a
                            key={link.id}
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => {
                              e.preventDefault();
                              handleOpenExternal(safeUrl, link.storeName);
                            }}
                            className="p-5 aspect-[16/9] rounded-2xl bg-gradient-to-br from-[#3B0D36] via-[#1E1B4B] to-[#0F172A] border border-violet-300/35 hover:border-sky-300/65 flex flex-col justify-between transition-colors"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-xs font-medium text-sky-200">
                                Partner esterno
                              </span>
                              <CreditCard className="w-5 h-5 text-violet-200" />
                            </div>
                            <div className="space-y-1">
                              <div className="text-base font-semibold text-white">{link.label}</div>
                              <div className="flex items-center justify-between gap-2 text-xs text-violet-100/80">
                                <span className="truncate">{link.description || link.storeName}</span>
                                <ExternalLink className="w-4 h-4 shrink-0" />
                              </div>
                            </div>
                          </a>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}
            </>
          )}

          {/* MODALITÀ NUOVO */}
          {!isCardMode && (
            <>
              {/* LIVELLO 3: Pagina Store / Brand */}
              {selectedStoreName && (
                <section className="space-y-5">
                  <div className={`rounded-2xl border p-4 sm:p-5 flex items-center justify-between gap-3 ${theme.cardBg}`}>
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-xl bg-cyan-400/18 border border-cyan-300/35 text-cyan-100 flex items-center justify-center shrink-0">
                        <Store className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h3 className="text-lg font-semibold text-white truncate">{selectedStoreName}</h3>
                          <BadgeCheck className={`w-4 h-4 shrink-0 ${theme.accentIcon}`} />
                        </div>
                        <p className={`text-xs ${theme.textMuted}`}>
                          Disponibilità e condizioni definite dallo store partner.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <h4 className={`text-xs font-semibold ${theme.textMuted}`}>
                      Prodotti di {selectedStoreName} ({productsForStore.length})
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                      {productsForStore.map(renderProductCard)}
                    </div>
                  </div>
                </section>
              )}

              {/* Scheda Prodotto (senza barra fissa in basso, zero prezzi in vetrina) */}
              {!selectedStoreName && activeItem && (
                <section className={`rounded-2xl overflow-hidden border ${theme.cardBg}`}>
                  <div className="relative w-full aspect-[4/3] sm:aspect-[16/9] bg-black/30 flex items-center justify-center overflow-hidden">
                    {activeItem.imageUrl ? (
                      <img
                        src={activeItem.imageUrl}
                        alt={activeItem.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <Package className={`w-12 h-12 opacity-50 ${theme.accentIcon}`} />
                    )}
                  </div>

                  <div className="p-4 sm:p-5 space-y-4">
                    <div className="space-y-1">
                      <div className={`text-xs ${theme.textMuted}`}>
                        {activeItem.categoryLabel || activeItem.category || 'Nuovo'}
                      </div>
                      <h1 className="text-lg sm:text-xl font-semibold text-white leading-snug">
                        {activeItem.title}
                      </h1>
                      <p className="text-sm text-slate-200/85 leading-relaxed">
                        {activeItem.description ||
                          'Condizioni di vendita, disponibilità ed eventuale consegna sono definite direttamente dal venditore o store esterno.'}
                      </p>
                    </div>

                    {variants.length > 0 && (
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs text-slate-300">Varianti:</span>
                        {variants.map((v, idx) => (
                          <button
                            key={v.label}
                            type="button"
                            onClick={() => setSelectedVariantIdx(idx)}
                            className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 rounded-xl text-xs font-semibold border cursor-pointer ${
                              selectedVariantIdx === idx
                                ? 'border-cyan-300 bg-white/15 text-white'
                                : 'border-white/15 bg-black/30 text-slate-200'
                            }`}
                          >
                            {v.colorHex && (
                              <span
                                className="w-2.5 h-2.5 rounded-full border border-white/40"
                                style={{ backgroundColor: v.colorHex }}
                              />
                            )}
                            <span>{v.label}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {realSpecs.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {realSpecs.map((spec) => (
                          <div key={spec.label} className="p-3 rounded-xl bg-black/25 border border-white/10">
                            <div className="text-[11px] text-slate-300/75">{spec.label}</div>
                            <div className="text-xs font-mono font-semibold text-white truncate" title={spec.value}>
                              {spec.value}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="pt-3 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => handleOpenStore(String(activeItem.store || 'Store partner').trim())}
                        className="inline-flex items-center gap-2 text-left bg-transparent border-0 p-0 cursor-pointer group min-w-0"
                      >
                        <Store className={`w-4 h-4 shrink-0 ${theme.accentIcon}`} />
                        <span className="text-sm font-semibold text-white group-hover:underline truncate">
                          {activeItem.store || 'Store partner'}
                        </span>
                      </button>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (onBuildAffiliateUrl) {
                              const built = onBuildAffiliateUrl(activeItem);
                              handleOpenExternal(built, activeItem.store || 'Store esterno');
                            } else {
                              onOpenOffer?.(activeItem);
                            }
                          }}
                          className={`inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl border text-xs sm:text-sm font-semibold cursor-pointer ${theme.ctaBtn}`}
                        >
                          <span>{onBuildAffiliateUrl ? "Vai all'offerta" : 'Apri / Ordina'}</span>
                          {onBuildAffiliateUrl && <ExternalLink className="w-4 h-4" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsFavorite((prev) => !prev)}
                          aria-label="Salva nei preferiti"
                          className={`min-h-[40px] px-3 rounded-xl border cursor-pointer inline-flex items-center justify-center ${
                            isFavorite
                              ? 'bg-amber-400/20 border-amber-300/45 text-amber-200'
                              : 'bg-white/[0.08] border-white/15 text-slate-200 hover:text-white'
                          }`}
                        >
                          <Bookmark className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`} />
                        </button>
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {/* LIVELLO 2: Solo prodotti della tipologia scelta o elenco prodotti */}
              {!selectedStoreName && !activeItem && (selectedTypology || viewMode === 'PRODOTTI') && (
                <section className="space-y-4">
                  {productsForView.length === 0 ? (
                    <div className={`rounded-2xl border p-6 text-center text-sm ${theme.cardBg} ${theme.textMuted}`}>
                      Nessun prodotto presente per questa tipologia al momento.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                      {productsForView.map(renderProductCard)}
                    </div>
                  )}
                </section>
              )}

              {/* Store partner esterni (solo se richiamati dalla barra a scomparsa) */}
              {!selectedStoreName && !activeItem && viewMode === 'ESTERNI' && (
                <section className="space-y-3">
                  {externalLinks.length === 0 ? (
                    <div className={`rounded-2xl border p-6 text-center text-sm ${theme.cardBg} ${theme.textMuted}`}>
                      Nessuno store partner configurato per questo paese.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {externalLinks.map((link) => {
                        const safeUrl = toSafeExternalUrl(link.url);
                        if (!safeUrl) return null;
                        return (
                          <a
                            key={link.id}
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => {
                              e.preventDefault();
                              handleOpenExternal(safeUrl, link.storeName);
                            }}
                            className={`p-4 rounded-2xl border flex items-center justify-between gap-3 transition-colors hover:brightness-110 ${theme.cardBg}`}
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-white truncate">{link.label}</div>
                              <div className={`text-xs truncate ${theme.textMuted}`}>
                                {link.description || `Apri ${link.storeName}`}
                              </div>
                            </div>
                            <ExternalLink className={`w-4 h-4 shrink-0 ${theme.accentIcon}`} />
                          </a>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {/* LIVELLO 1: Solo mosaico sfalsato delle 3 tipologie Nuovo (zero duplicati sotto!) */}
              {!selectedStoreName && !activeItem && !selectedTypology && viewMode === 'TIPOLOGIE' && (
                <section aria-label="Tipologie Market Nuovo" className="pb-6">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 items-start">
                    {NUOVO_TYPOLOGY_TILES.map((tile) => (
                      <button
                        key={tile.id}
                        type="button"
                        onClick={() => {
                          setSelectedTypologyId(tile.id);
                          setViewMode('TIPOLOGIE');
                          setIsBarVisible(true);
                        }}
                        className={`group relative w-full aspect-[3/4] rounded-2xl overflow-hidden text-left border border-cyan-300/24 shadow-[0_12px_28px_-14px_rgba(0,0,0,0.75)] cursor-pointer p-0 bg-[#102224] transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70 ${tile.staggerClass}`}
                      >
                        {tile.imageUrl ? (
                          <img
                            src={tile.imageUrl}
                            alt={tile.label}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        ) : (
                          <div className="w-full h-full bg-gradient-to-br from-[#0F2942] via-[#143622] to-[#0D1F22] flex items-center justify-center">
                            <Layers className="w-12 h-12 text-cyan-200/45" />
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-[#081314]/92 via-[#081314]/32 to-transparent" />
                        <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-4 space-y-1">
                          <h3 className="text-sm sm:text-base font-semibold text-white leading-snug drop-shadow">
                            {tile.label}
                          </h3>
                          <p className="text-xs text-cyan-100/85 leading-snug">
                            {tile.subtitle}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>

      {pendingExternalTarget && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-[#070E10]/85 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
        >
          <div className={`w-full max-w-md rounded-2xl border p-5 text-white space-y-4 shadow-2xl ${theme.modalBg}`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-white">Stai uscendo da HAVE2WANT PLUS</h3>
                <p className="text-xs text-amber-200 font-medium">
                  Store esterno: {pendingExternalTarget.storeName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingExternalTarget(null)}
                className="p-1 text-slate-300 hover:text-white bg-transparent border-0 cursor-pointer"
                aria-label="Chiudi conferma"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs sm:text-sm text-slate-200/85 leading-relaxed">
              Stai per aprire <strong className="text-white">{pendingExternalTarget.storeName}</strong> al di fuori
              di HAVE2WANT PLUS. Prezzi, disponibilità e consegna sono definiti esclusivamente dal sito esterno.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingExternalTarget(null)}
                className="min-h-[38px] px-4 py-2 rounded-xl bg-white/[0.08] text-slate-100 text-xs font-semibold cursor-pointer border-0"
              >
                Annulla
              </button>
              <a
                href={toSafeExternalUrl(pendingExternalTarget.url) ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setPendingExternalTarget(null)}
                className={`min-h-[38px] px-4 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${theme.ctaBtn}`}
              >
                <span>Apri sito esterno</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
