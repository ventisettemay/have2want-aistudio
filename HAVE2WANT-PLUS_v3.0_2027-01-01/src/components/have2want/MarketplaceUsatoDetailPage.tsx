import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Handshake,
  LayoutGrid,
  MapPin,
  MessageCircle,
  Package,
  ShieldCheck,
  Store,
  Tag,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { toSafeExternalUrl } from '@/lib/urlSafety';
import { HaveWantListing } from '@/types';
import ShowcaseAutoBar, { type ShowcaseAutoBarItem } from './ShowcaseAutoBar';

import usatoTechVintageImg from '@/assets/images/usato_tech_vintage_1798276945995.jpg';
import usatoCasaArredoImg from '@/assets/images/usato_casa_arredo_1798276945411.jpg';
import usatoModaAccessoriImg from '@/assets/images/usato_moda_accessori_1798276945904.jpg';

export interface UsatoExternalLinkItem {
  id: string;
  label: string;
  storeName: string;
  url: string;
  description?: string;
}

export interface MarketplaceUsatoDetailPageProps {
  selectedListing?: HaveWantListing | any | null;
  allListings?: Array<HaveWantListing | any>;
  categoryLabel?: string;
  externalLinks?: UsatoExternalLinkItem[];
  onBack: () => void;
  onSelectSimilar?: (listing: HaveWantListing | any) => void;
  onContactSeller?: (listing: HaveWantListing | any) => void;
  onProposeTrade?: (listing: HaveWantListing | any) => void;
  onLocateOnMap?: (listing: HaveWantListing | any) => void;
}

type UsatoTypologyId = 'TECH_VINTAGE' | 'CASA_ARREDO' | 'MODA_ACCESSORI';
type UsatoViewMode = 'TIPOLOGIE' | 'ANNUNCI' | 'ESTERNI';
type ProximityFilter = 'VICINO' | 'VERIFICATI' | 'A_MANO';

interface UsatoTypologyTile {
  id: UsatoTypologyId;
  label: string;
  subtitle: string;
  imageUrl: string;
  staggerClass: string;
  keywords: string[];
}

const USATO_TYPOLOGY_TILES: UsatoTypologyTile[] = [
  {
    id: 'TECH_VINTAGE',
    label: 'Tech e Vintage',
    subtitle: 'Fotografia, audio e dispositivi',
    imageUrl: usatoTechVintageImg,
    staggerClass: 'mt-0',
    keywords: ['tech', 'tecnolog', 'foto', 'audio', 'vinil', 'console', 'laptop', 'telef', 'smart', 'vintage', 'elettr'],
  },
  {
    id: 'CASA_ARREDO',
    label: 'Casa e Arredo',
    subtitle: 'Lampade, mobili e attrezzi',
    imageUrl: usatoCasaArredoImg,
    staggerClass: 'mt-5 sm:mt-7',
    keywords: ['casa', 'arred', 'mobil', 'lampad', 'ceramic', 'legn', 'bricolag', 'attrezz', 'giardin'],
  },
  {
    id: 'MODA_ACCESSORI',
    label: 'Moda e Accessori',
    subtitle: 'Pelle, orologi e abbigliamento',
    imageUrl: usatoModaAccessoriImg,
    staggerClass: 'mt-1 sm:mt-2',
    keywords: ['moda', 'abbigl', 'bors', 'pell', 'orolog', 'scarp', 'accessor', 'giacc', 'bici', 'sport', 'mobilit'],
  },
];

function extractPhotos(item: any): string[] {
  const photos: string[] = [];
  if (Array.isArray(item?.images)) {
    item.images.forEach((u: any) => {
      if (typeof u === 'string' && u.trim()) photos.push(u.trim());
    });
  }
  const single = item?.imageUrl || item?.image;
  if (typeof single === 'string' && single.trim() && !photos.includes(single.trim())) {
    photos.unshift(single.trim());
  }
  return photos;
}

function getOptionalText(item: any, keys: string[]): string | null {
  for (const k of keys) {
    const val = item?.[k];
    if (typeof val === 'string' && val.trim()) return val.trim();
  }
  return null;
}

function formatDistanceLabel(item: any): string | null {
  if (typeof item?.distanceLabel === 'string' && item.distanceLabel.trim()) {
    return item.distanceLabel.trim();
  }
  if (typeof item?.distanceKm === 'number' && Number.isFinite(item.distanceKm)) {
    return item.distanceKm < 1
      ? `${Math.round(item.distanceKm * 1000)}m da te`
      : `${item.distanceKm.toFixed(1)}km da te`;
  }
  if (typeof item?.distanceMeters === 'number' && Number.isFinite(item.distanceMeters)) {
    return item.distanceMeters < 1000
      ? `${Math.round(item.distanceMeters)}m da te`
      : `${(item.distanceMeters / 1000).toFixed(1)}km da te`;
  }
  return null;
}

function getSellerKey(item: any): string {
  return String(item?.author?.username || item?.authorUsername || item?.author?.name || item?.authorName || 'venditore_locale').trim();
}

function getSellerDisplayName(item: any): string {
  return String(item?.author?.name || item?.authorName || item?.author?.username || item?.authorUsername || 'Venditore locale').trim();
}

function matchesTypology(item: any, typology: UsatoTypologyTile): boolean {
  const hay = `${item?.category || ''} ${item?.category_key || ''} ${item?.title || ''} ${item?.description || ''}`.toLowerCase();
  return typology.keywords.some((k) => hay.includes(k));
}

export default function MarketplaceUsatoDetailPage({
  selectedListing,
  allListings = [],
  categoryLabel = 'Usato e Vintage',
  externalLinks = [],
  onBack,
  onSelectSimilar,
  onContactSeller,
  onProposeTrade,
  onLocateOnMap,
}: MarketplaceUsatoDetailPageProps) {
  const [viewMode, setViewMode] = useState<UsatoViewMode>('TIPOLOGIE');
  const [selectedTypologyId, setSelectedTypologyId] = useState<UsatoTypologyId | null>(null);
  const [selectedSellerKey, setSelectedSellerKey] = useState<string | null>(null);
  const [localActiveListing, setLocalActiveListing] = useState<any | null>(selectedListing || null);
  const [proximityFilter, setProximityFilter] = useState<ProximityFilter>('VICINO');
  const [photoIndex, setPhotoIndex] = useState(0);
  const [isBarVisible, setIsBarVisible] = useState(true);
  const [pendingExternalTarget, setPendingExternalTarget] = useState<{
    url: string;
    storeName: string;
  } | null>(null);

  const lastScrollTopRef = useRef(0);

  React.useEffect(() => {
    setLocalActiveListing(selectedListing || null);
    setPhotoIndex(0);
  }, [selectedListing]);

  const activeItem = localActiveListing || null;
  const photos = useMemo(() => extractPhotos(activeItem), [activeItem]);
  const safePhotoIndex = photos.length > 0 ? photoIndex % photos.length : 0;
  const activePhoto = photos[safePhotoIndex] || null;

  const selectedTypology = useMemo(
    () => USATO_TYPOLOGY_TILES.find((t) => t.id === selectedTypologyId) || null,
    [selectedTypologyId]
  );

  const conditionText = getOptionalText(activeItem, ['condition', 'conditionLabel', 'status_label', 'grade']);
  const accessoriesText = getOptionalText(activeItem, ['accessories', 'includedAccessories', 'extras']);
  const pickupText = getOptionalText(activeItem, ['pickupMode', 'shippingInfo', 'deliveryNotes', 'meeting_mode']);
  const distanceLabel = formatDistanceLabel(activeItem);
  const isSellerVerified = Boolean(activeItem?.author?.verified || activeItem?.author?.verified_pioneer || activeItem?.verified);
  const locationLabel = activeItem?.city || activeItem?.location_name || activeItem?.region || null;
  const hasCoords = typeof activeItem?.lat === 'number' && typeof activeItem?.lng === 'number';

  const applyProximityFilter = (list: any[]) => {
    const filtered = list.filter((item: any) => {
      if (proximityFilter === 'VERIFICATI') {
        return Boolean(item?.author?.verified || item?.author?.verified_pioneer || item?.verified);
      }
      if (proximityFilter === 'A_MANO') {
        const mode = `${item?.pickupMode || ''} ${item?.meeting_mode || ''} ${item?.deliveryNotes || ''}`.toLowerCase();
        return mode.includes('mano') || mode.includes('pickup') || mode.includes('ritiro');
      }
      return true;
    });
    return filtered;
  };

  const listingsForView = useMemo(() => {
    const base = (allListings || []).filter(Boolean);
    const byProximity = applyProximityFilter(base);
    if (selectedTypology) {
      const matched = byProximity.filter((item) => matchesTypology(item, selectedTypology));
      return matched;
    }
    return byProximity;
  }, [allListings, proximityFilter, selectedTypology]);

  const sellerListings = useMemo(() => {
    if (!selectedSellerKey) return [];
    return (allListings || []).filter((item: any) => item && getSellerKey(item) === selectedSellerKey);
  }, [allListings, selectedSellerKey]);

  const sellerProfileSample = sellerListings[0] || null;
  const sellerProfileName = sellerProfileSample ? getSellerDisplayName(sellerProfileSample) : selectedSellerKey || 'Venditore';
  const sellerProfileLocation =
    sellerProfileSample?.city || sellerProfileSample?.location_name || sellerProfileSample?.region || null;
  const sellerProfileVerified = Boolean(
    sellerProfileSample?.author?.verified || sellerProfileSample?.author?.verified_pioneer || sellerProfileSample?.verified
  );
  const sellerHasCoords =
    typeof sellerProfileSample?.lat === 'number' && typeof sellerProfileSample?.lng === 'number';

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

  const handleOpenListing = (item: any) => {
    setSelectedSellerKey(null);
    setLocalActiveListing(item);
    setPhotoIndex(0);
    setIsBarVisible(true);
    onSelectSimilar?.(item);
  };

  const handleOpenSeller = (sellerKey: string) => {
    setLocalActiveListing(null);
    setSelectedSellerKey(sellerKey);
    setIsBarVisible(true);
  };

  const handleStepBack = () => {
    if (selectedSellerKey) {
      setSelectedSellerKey(null);
      return;
    }
    if (activeItem) {
      setLocalActiveListing(null);
      return;
    }
    if (selectedTypologyId) {
      setSelectedTypologyId(null);
      return;
    }
    if (viewMode !== 'TIPOLOGIE') {
      setViewMode('TIPOLOGIE');
      return;
    }
    onBack();
  };

  const autoBarItems: ShowcaseAutoBarItem[] = [
    {
      id: 'tipologie',
      label: 'Tipologie',
      icon: <LayoutGrid className="w-4 h-4 shrink-0" />,
      active: viewMode === 'TIPOLOGIE' && !selectedTypologyId && !activeItem && !selectedSellerKey,
      accent: 'amber',
      onSelect: () => {
        setSelectedSellerKey(null);
        setLocalActiveListing(null);
        setSelectedTypologyId(null);
        setViewMode('TIPOLOGIE');
      },
    },
    {
      id: 'vicino',
      label: 'Vicino a te',
      icon: <MapPin className="w-4 h-4 shrink-0" />,
      active: proximityFilter === 'VICINO' && viewMode === 'ANNUNCI',
      accent: 'amber',
      onSelect: () => {
        setProximityFilter('VICINO');
        setSelectedSellerKey(null);
        setLocalActiveListing(null);
        setSelectedTypologyId(null);
        setViewMode('ANNUNCI');
      },
    },
    {
      id: 'verificati',
      label: 'Verificati',
      icon: <ShieldCheck className="w-4 h-4 shrink-0" />,
      active: proximityFilter === 'VERIFICATI' && viewMode === 'ANNUNCI',
      accent: 'emerald',
      onSelect: () => {
        setProximityFilter('VERIFICATI');
        setSelectedSellerKey(null);
        setLocalActiveListing(null);
        setViewMode('ANNUNCI');
      },
    },
    {
      id: 'a_mano',
      label: 'Scambio a mano',
      icon: <Handshake className="w-4 h-4 shrink-0" />,
      active: proximityFilter === 'A_MANO' && viewMode === 'ANNUNCI',
      accent: 'amber',
      onSelect: () => {
        setProximityFilter('A_MANO');
        setSelectedSellerKey(null);
        setLocalActiveListing(null);
        setViewMode('ANNUNCI');
      },
    },
    {
      id: 'annunci',
      label: 'Tutti gli annunci',
      icon: <Users className="w-4 h-4 shrink-0" />,
      active: viewMode === 'ANNUNCI' && !selectedTypologyId && !activeItem && !selectedSellerKey && proximityFilter === 'VICINO',
      accent: 'slate',
      onSelect: () => {
        setProximityFilter('VICINO');
        setSelectedSellerKey(null);
        setLocalActiveListing(null);
        setSelectedTypologyId(null);
        setViewMode('ANNUNCI');
      },
    },
    ...(externalLinks.length > 0
      ? [
          {
            id: 'esterni',
            label: 'Canali esterni',
            icon: <ExternalLink className="w-4 h-4 shrink-0" />,
            active: viewMode === 'ESTERNI' && !activeItem && !selectedSellerKey,
            accent: 'rose' as const,
            onSelect: () => {
              setSelectedSellerKey(null);
              setLocalActiveListing(null);
              setSelectedTypologyId(null);
              setViewMode('ESTERNI');
            },
          },
        ]
      : []),
  ];

  const headerTitle = selectedSellerKey
    ? sellerProfileName
    : activeItem?.title
      ? activeItem.title
      : selectedTypology
        ? selectedTypology.label
        : viewMode === 'ESTERNI'
          ? 'Canali Esterni Usato'
          : viewMode === 'ANNUNCI'
            ? 'Annunci Usato'
            : categoryLabel;

  const renderListingCard = (item: any) => {
    const thumb = extractPhotos(item)[0] || null;
    const dist = formatDistanceLabel(item);
    const cond = getOptionalText(item, ['condition', 'conditionLabel', 'grade']);
    const sKey = getSellerKey(item);
    const sName = getSellerDisplayName(item);
    return (
      <article
        key={item.id || item.title}
        className="rounded-2xl bg-[#2A1812]/75 backdrop-blur-xl border border-amber-300/18 overflow-hidden flex flex-col justify-between"
      >
        <button
          type="button"
          onClick={() => handleOpenListing(item)}
          className="text-left block w-full bg-transparent border-0 p-0 cursor-pointer"
        >
          <div className="w-full h-44 bg-[#180E0B] flex items-center justify-center overflow-hidden">
            {thumb ? (
              <img
                src={thumb}
                alt={item.title || 'Usato'}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
                loading="lazy"
              />
            ) : (
              <Package className="w-8 h-8 text-amber-200/45" />
            )}
          </div>
          <div className="p-4 space-y-1">
            <div className="text-xs text-amber-200/85 flex items-center gap-1.5 flex-wrap">
              <span>{cond || 'Usato'}</span>
              {(dist || item.city || item.location_name) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{dist || item.city || item.location_name}</span>
                </>
              )}
            </div>
            <h3 className="text-base font-semibold text-amber-50 leading-snug line-clamp-1">
              {item.title || 'Oggetto Usato'}
            </h3>
            {(item.description || item.have_description) && (
              <p className="text-xs sm:text-sm text-amber-100/75 line-clamp-2 leading-relaxed">
                {item.description || item.have_description}
              </p>
            )}
          </div>
        </button>

        <div className="px-4 pb-3.5 pt-2 border-t border-amber-200/10 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => handleOpenSeller(sKey)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-200 hover:text-white bg-transparent border-0 p-1 cursor-pointer min-w-0"
          >
            <Store className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{sName}</span>
          </button>
          <button
            type="button"
            onClick={() => handleOpenListing(item)}
            className="text-xs font-semibold text-amber-100 hover:text-white bg-white/[0.08] hover:bg-white/[0.14] px-3 py-1.5 rounded-xl border-0 cursor-pointer shrink-0"
          >
            Apri
          </button>
        </div>
      </article>
    );
  };

  return (
    <div
      id="marketplace-usato-detail-page"
      className="fixed inset-0 z-50 bg-[#1B110E] bg-[radial-gradient(ellipse_at_top,_rgba(217,119,6,0.16),_transparent_55%),radial-gradient(ellipse_at_bottom_right,_rgba(180,83,9,0.12),_transparent_50%)] text-amber-50 flex flex-col overflow-hidden items-center"
    >
      <div className="relative w-full max-w-5xl flex-1 min-h-0 flex flex-col overflow-hidden">
        {/* Header minimale 1 riga */}
        <header className="px-4 sm:px-6 h-12 bg-[#1D120F]/90 backdrop-blur-xl border-b border-amber-300/15 shrink-0 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={handleStepBack}
              className="p-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] text-amber-100 border border-amber-200/20 cursor-pointer shrink-0 transition-colors"
              aria-label="Indietro"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <Tag className="w-4 h-4 text-amber-300 shrink-0" />
            <h2 className="text-sm sm:text-base font-semibold tracking-tight text-amber-50 truncate">
              {headerTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onBack}
            className="text-xs font-medium text-amber-200/85 hover:text-white bg-transparent border-0 p-1 cursor-pointer whitespace-nowrap shrink-0"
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
          ariaLabel="Comandi Vetrina Usato"
        />

        {/* Corpo scorrevole */}
        <div
          onScroll={handleBodyScroll}
          className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y px-4 sm:px-6 py-4 pb-16 space-y-5"
        >
          {/* LIVELLO 3: Pagina dedicata del Venditore */}
          {selectedSellerKey && (
            <section className="space-y-5">
              <div className="rounded-2xl bg-[#2A1812]/80 backdrop-blur-xl border border-amber-300/20 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-full bg-amber-500/20 border border-amber-300/40 text-amber-100 flex items-center justify-center font-semibold text-base shrink-0">
                    {sellerProfileName.slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-lg font-semibold text-amber-50 truncate">
                        {sellerProfileName}
                      </h3>
                      {sellerProfileVerified && (
                        <span className="text-xs text-emerald-200 font-medium inline-flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Verificato</span>
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-amber-200/80">
                      {sellerProfileLocation || 'Zona indicata al contatto'}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {sellerHasCoords && onLocateOnMap && sellerProfileSample && (
                    <button
                      type="button"
                      onClick={() => onLocateOnMap(sellerProfileSample)}
                      className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/40 text-amber-100 text-xs sm:text-sm font-semibold cursor-pointer"
                    >
                      <MapPin className="w-4 h-4" />
                      <span>Mappa 3D</span>
                    </button>
                  )}
                  {sellerProfileSample && onContactSeller && (
                    <button
                      type="button"
                      onClick={() => onContactSeller(sellerProfileSample)}
                      className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-amber-500/25 hover:bg-amber-500/35 border border-amber-300/50 text-amber-50 text-xs sm:text-sm font-semibold cursor-pointer"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>Contatta</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-3">
                <h4 className="text-xs font-semibold text-amber-200/85">
                  Annunci pubblicati da {sellerProfileName} ({sellerListings.length})
                </h4>
                {sellerListings.length === 0 ? (
                  <div className="rounded-2xl bg-[#2A1812]/60 border border-amber-300/15 p-6 text-center text-sm text-amber-100/80">
                    Nessun altro annuncio presente per questo venditore.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {sellerListings.map(renderListingCard)}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Scheda Annuncio selezionato (zero barra fissa in basso, zero prezzi) */}
          {!selectedSellerKey && activeItem && (
            <section className="space-y-4">
              <div className="rounded-2xl overflow-hidden bg-[#2A1812]/80 border border-amber-300/20">
                <div className="relative w-full aspect-[4/3] sm:aspect-[16/9] bg-[#140C09] flex items-center justify-center overflow-hidden">
                  {activePhoto ? (
                    <img
                      src={activePhoto}
                      alt={activeItem.title || 'Prodotto usato'}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-2 text-amber-200/70">
                      <Package className="w-10 h-10" />
                      <span className="text-xs font-medium">Nessuna foto caricata dal venditore</span>
                    </div>
                  )}

                  {photos.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() => setPhotoIndex((prev) => (prev - 1 + photos.length) % photos.length)}
                        aria-label="Foto precedente"
                        className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-xl bg-black/65 hover:bg-black/85 text-amber-100 border border-amber-300/30 cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPhotoIndex((prev) => (prev + 1) % photos.length)}
                        aria-label="Foto successiva"
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-xl bg-black/65 hover:bg-black/85 text-amber-100 border border-amber-300/30 cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>

                <div className="p-4 sm:p-5 space-y-3">
                  <div className="text-xs text-amber-200/85 flex items-center gap-1.5 flex-wrap">
                    <span>{conditionText || 'Condizioni dichiarate dal venditore'}</span>
                    {distanceLabel && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{distanceLabel}</span>
                      </>
                    )}
                    {photos.length > 1 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          Foto {safePhotoIndex + 1}/{photos.length}
                        </span>
                      </>
                    )}
                  </div>
                  <h1 className="text-lg sm:text-xl font-semibold text-amber-50 leading-snug">
                    {activeItem.title || 'Annuncio Usato'}
                  </h1>
                  {(activeItem.description || activeItem.have_description) && (
                    <p className="text-sm text-amber-100/85 leading-relaxed">
                      {activeItem.description || activeItem.have_description}
                    </p>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 text-xs">
                    <div className="p-3 rounded-xl bg-black/25 border border-amber-200/15 space-y-0.5">
                      <div className="text-amber-200/75 flex items-center gap-1.5">
                        <Wrench className="w-3.5 h-3.5" />
                        <span>Condizioni</span>
                      </div>
                      <div className="font-semibold text-amber-50">
                        {conditionText || 'Indicate dal venditore'}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-black/25 border border-amber-200/15 space-y-0.5">
                      <div className="text-amber-200/75 flex items-center gap-1.5">
                        <Tag className="w-3.5 h-3.5" />
                        <span>Accessori</span>
                      </div>
                      <div className="font-semibold text-amber-50">
                        {accessoriesText || 'A discrezione di chi pubblica'}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-black/25 border border-amber-200/15 space-y-0.5">
                      <div className="text-amber-200/75 flex items-center gap-1.5">
                        <Handshake className="w-3.5 h-3.5" />
                        <span>Ritiro / Consegna</span>
                      </div>
                      <div className="font-semibold text-amber-50">
                        {pickupText || 'Da concordare col venditore'}
                      </div>
                    </div>
                  </div>

                  {/* Link alla pagina del venditore */}
                  <div className="pt-3 border-t border-amber-200/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => handleOpenSeller(getSellerKey(activeItem))}
                      className="text-left bg-transparent border-0 p-0 cursor-pointer flex items-center gap-2.5 min-w-0 group"
                    >
                      <div className="w-10 h-10 rounded-full bg-amber-500/20 border border-amber-300/35 text-amber-100 flex items-center justify-center font-semibold text-sm shrink-0">
                        {getSellerDisplayName(activeItem).slice(0, 1).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-amber-50 group-hover:underline truncate flex items-center gap-1.5">
                          <span>{getSellerDisplayName(activeItem)}</span>
                          {isSellerVerified && <ShieldCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" />}
                        </div>
                        <div className="text-xs text-amber-200/80 truncate">
                          {locationLabel || 'Vedi tutti gli annunci del venditore'}
                        </div>
                      </div>
                    </button>

                    <div className="flex flex-wrap items-center gap-2">
                      {onLocateOnMap && hasCoords && (
                        <button
                          type="button"
                          onClick={() => onLocateOnMap(activeItem)}
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-amber-200/20 text-amber-100 text-xs font-semibold cursor-pointer"
                        >
                          <MapPin className="w-4 h-4" />
                          <span>Mappa 3D</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onContactSeller?.(activeItem)}
                        className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-amber-500/28 hover:bg-amber-500/38 border border-amber-300/50 text-amber-50 text-xs font-semibold cursor-pointer"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>Contatta</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onProposeTrade?.(activeItem)}
                        className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-white/[0.1] hover:bg-white/[0.18] border border-amber-200/25 text-amber-50 text-xs font-semibold cursor-pointer"
                      >
                        <Handshake className="w-4 h-4" />
                        <span>Scambia / Offri</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* LIVELLO 2: Annunci Usato della tipologia o filtro scelto */}
          {!selectedSellerKey && !activeItem && (selectedTypology || viewMode === 'ANNUNCI') && (
            <section className="space-y-4">
              {listingsForView.length === 0 ? (
                <div className="rounded-2xl bg-[#2A1812]/65 border border-amber-300/18 p-6 text-center text-sm text-amber-100/80">
                  Nessun annuncio usato pubblicato per questa selezione al momento.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {listingsForView.map(renderListingCard)}
                </div>
              )}
            </section>
          )}

          {/* Canali esterni (solo se aperti dalla barra a scomparsa) */}
          {!selectedSellerKey && !activeItem && viewMode === 'ESTERNI' && (
            <section className="space-y-3">
              {externalLinks.length === 0 ? (
                <div className="rounded-2xl bg-[#2A1812]/65 border border-amber-300/18 p-6 text-center text-sm text-amber-100/80">
                  Nessun canale esterno configurato per questo paese.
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
                          setPendingExternalTarget({ url: safeUrl, storeName: link.storeName });
                        }}
                        className="p-4 rounded-2xl bg-[#2A1812]/80 hover:bg-[#361F17] border border-amber-300/20 flex items-center justify-between gap-3 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-amber-50 truncate">{link.label}</div>
                          <div className="text-xs text-amber-200/75 truncate">
                            {link.description || `Apri ${link.storeName}`}
                          </div>
                        </div>
                        <ExternalLink className="w-4 h-4 text-amber-300 shrink-0" />
                      </a>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* LIVELLO 1: Solo mosaico sfalsato delle 3 tipologie Usato (zero duplicati sotto!) */}
          {!selectedSellerKey && !activeItem && !selectedTypology && viewMode === 'TIPOLOGIE' && (
            <section aria-label="Tipologie Usato" className="pb-6">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 items-start">
                {USATO_TYPOLOGY_TILES.map((tile) => (
                  <button
                    key={tile.id}
                    type="button"
                    onClick={() => {
                      setSelectedTypologyId(tile.id);
                      setViewMode('TIPOLOGIE');
                      setIsBarVisible(true);
                    }}
                    className={`group relative w-full aspect-[3/4] rounded-2xl overflow-hidden text-left border border-amber-300/25 shadow-[0_12px_28px_-14px_rgba(0,0,0,0.75)] cursor-pointer p-0 bg-[#231410] transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70 ${tile.staggerClass}`}
                  >
                    <img
                      src={tile.imageUrl}
                      alt={tile.label}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#160C09]/92 via-[#160C09]/30 to-transparent" />
                    <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-4 space-y-1">
                      <h3 className="text-sm sm:text-base font-semibold text-amber-50 leading-snug drop-shadow">
                        {tile.label}
                      </h3>
                      <p className="text-xs text-amber-100/85 leading-snug">
                        {tile.subtitle}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>

      {pendingExternalTarget && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-[#100907]/85 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#241510] border border-amber-300/30 p-5 text-amber-50 space-y-4 shadow-2xl">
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
                className="p-1 text-amber-200/80 hover:text-white bg-transparent border-0 cursor-pointer"
                aria-label="Chiudi conferma"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs sm:text-sm text-amber-100/85 leading-relaxed">
              Stai per aprire <strong className="text-white">{pendingExternalTarget.storeName}</strong> al di fuori
              di HAVE2WANT PLUS. Condizioni, disponibilità e consegna sono gestite esclusivamente dal sito esterno.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingExternalTarget(null)}
                className="min-h-[38px] px-4 py-2 rounded-xl bg-white/[0.08] text-amber-100 text-xs font-semibold cursor-pointer border-0"
              >
                Annulla
              </button>
              <a
                href={toSafeExternalUrl(pendingExternalTarget.url) ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setPendingExternalTarget(null)}
                className="min-h-[38px] px-4 py-2 rounded-xl bg-amber-500/30 border border-amber-300/50 text-amber-50 text-xs font-semibold inline-flex items-center gap-1.5"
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
