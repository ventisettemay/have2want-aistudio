import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ExternalLink,
  Globe2,
  LayoutGrid,
  MapPin,
  Package,
  Search,
  ShieldCheck,
  ShoppingBag,
  Store,
  Tag,
  Users,
  X,
} from 'lucide-react';
import {
  GLOBAL_PHYSICAL_PRODUCTS,
  GlobalProduct,
  searchGlobalProducts,
  buildMonetizedProductUrl,
  getPartnerWalletConfig,
} from '@/lib/globalProductsCatalog';
import { toSafeExternalUrl } from '@/lib/urlSafety';
import DisappearingAdBanner from './DisappearingAdBanner';
import { TerritorialAdBanner } from './TerritorialAdBanner';
import MarketplaceOrderModal, { MarketplaceOrderTarget } from './MarketplaceOrderModal';
import ShowcaseAutoBar, { type ShowcaseAutoBarItem } from './ShowcaseAutoBar';
import { PioneerUser } from '@/types';

import mondoPromoBoxImg from '@/assets/images/mondo_promo_box_1798276255705.jpg';
import mondoPastaFarineImg from '@/assets/images/mondo_pasta_farine_1798276256730.jpg';
import mondoBiscottiDolciImg from '@/assets/images/mondo_biscotti_dolci_1798276257341.jpg';
import mondoTeCaffeSpezieImg from '@/assets/images/mondo_te_caffe_spezie_1798276257199.jpg';
import mondoOliFormaggiImg from '@/assets/images/mondo_oli_formaggi_1798276255677.jpg';
import mondoConserveSalseImg from '@/assets/images/mondo_conserve_salse_1798276257304.jpg';

interface ProdottiMondoPageProps {
  externalSearchQuery?: string;
  externalCategory?: string;
  currentUser?: PioneerUser | null;
  onVerifyProduct?: (product: GlobalProduct) => void;
  onOpenMarketplace?: () => void;
  onLocateOnMap?: () => void;
  internalMerchants?: Array<Record<string, any>>;
  onSelectMerchant?: (merchant: Record<string, any>) => void;
  onLocateMerchant?: (merchant: Record<string, any>) => void;
}

type WorldTypologyId =
  | 'PROMO'
  | 'PASTA_FARINE'
  | 'BISCOTTI_DOLCI'
  | 'TE_CAFFE_SPEZIE'
  | 'OLI_FORMAGGI'
  | 'CONSERVE_SALSE';

type WorldViewMode = 'TIPOLOGIE' | 'ESERCENTI' | 'CATALOGO_SKU';

interface WorldTypologyTile {
  id: WorldTypologyId;
  label: string;
  subtitle: string;
  imageUrl: string;
  isPromo?: boolean;
  staggerClass: string;
  matchKeywords: string[];
}

interface WorldSpecialtyProduct {
  id: string;
  typologyId: WorldTypologyId;
  origin: string;
  name: string;
  description: string;
  imageUrl: string;
  isPromo?: boolean;
  matchKeywords: string[];
}

const WORLD_TYPOLOGY_TILES: WorldTypologyTile[] = [
  {
    id: 'PROMO',
    label: 'Offerte del Mondo',
    subtitle: 'Selezioni e cofanetti',
    imageUrl: mondoPromoBoxImg,
    isPromo: true,
    staggerClass: 'mt-0',
    matchKeywords: ['promo', 'bundle', 'box', 'degustaz', 'selezione'],
  },
  {
    id: 'PASTA_FARINE',
    label: 'Pasta e Farine',
    subtitle: 'Grani antichi e trafilatura',
    imageUrl: mondoPastaFarineImg,
    staggerClass: 'mt-5 sm:mt-7',
    matchKeywords: ['past', 'farin', 'grano', 'semol', 'pastific', 'italian'],
  },
  {
    id: 'BISCOTTI_DOLCI',
    label: 'Biscotti e Dolci',
    subtitle: 'Cacao, forno e sciroppi',
    imageUrl: mondoBiscottiDolciImg,
    staggerClass: 'mt-1 sm:mt-2',
    matchKeywords: ['cacao', 'cioccolat', 'biscott', 'dolc', 'pasticcer', 'acero', 'forn'],
  },
  {
    id: 'TE_CAFFE_SPEZIE',
    label: 'Tè, Caffè e Spezie',
    subtitle: 'Infusi, tostature e aromi',
    imageUrl: mondoTeCaffeSpezieImg,
    staggerClass: 'mt-4 sm:mt-6',
    matchKeywords: ['matcha', 'tè', 'tea', 'caffè', 'caffe', 'coffee', 'spez', 'pepe', 'zafferan'],
  },
  {
    id: 'OLI_FORMAGGI',
    label: 'Oli e Formaggi',
    subtitle: 'Alpeggi e spremiture',
    imageUrl: mondoOliFormaggiImg,
    staggerClass: 'mt-0 sm:mt-1',
    matchKeywords: ['olio', 'argan', 'oliv', 'formagg', 'comt', 'caseif', 'salumer', 'gastronom'],
  },
  {
    id: 'CONSERVE_SALSE',
    label: 'Conserve e Salse',
    subtitle: 'Vasi artigianali e fermentati',
    imageUrl: mondoConserveSalseImg,
    staggerClass: 'mt-5 sm:mt-8',
    matchKeywords: ['conserv', 'sals', 'miso', 'marmellat', 'sott', 'dispens', 'gastronom'],
  },
];

const WORLD_SPECIALTY_PRODUCTS: WorldSpecialtyProduct[] = [
  {
    id: 'promo_degustazione',
    typologyId: 'PROMO',
    origin: 'Mondo',
    name: 'Selezione Degustazione Mondo',
    description: 'Raccolta tematica di specialità artigianali da più continenti proposta dagli esercenti aderenti.',
    imageUrl: mondoPromoBoxImg,
    isPromo: true,
    matchKeywords: ['promo', 'bundle', 'box', 'degustaz', 'selezione'],
  },
  {
    id: 'promo_spezie_te',
    typologyId: 'PROMO',
    origin: 'Edizione limitata',
    name: 'Box Spezie e Tè Rari',
    description: 'Abbinamento di tè in foglia e spezie selezionate dagli importatori iscritti alla vetrina globale.',
    imageUrl: mondoTeCaffeSpezieImg,
    isPromo: true,
    matchKeywords: ['spezie', 'tè', 'tea', 'matcha', 'box', 'zafferan'],
  },
  {
    id: 'pasta_gragnano_italia',
    typologyId: 'PASTA_FARINE',
    origin: 'Italia',
    name: 'Pasta Trafilata al Bronzo',
    description: 'Pasta artigianale di semola di grano duro essiccata lentamente e distribuita da pastifici e botteghe.',
    imageUrl: mondoPastaFarineImg,
    matchKeywords: ['past', 'farin', 'grano', 'semol', 'pastific', 'italian'],
  },
  {
    id: 'farine_grani_antichi',
    typologyId: 'PASTA_FARINE',
    origin: 'Mediterraneo',
    name: 'Farine di Grani Antichi',
    description: 'Macinazione lenta a pietra di frumenti locali selezionati per panificazione e pasta fresca.',
    imageUrl: mondoPastaFarineImg,
    matchKeywords: ['farin', 'grano', 'semol', 'molin', 'forn'],
  },
  {
    id: 'cacao_peru',
    typologyId: 'BISCOTTI_DOLCI',
    origin: 'Perù',
    name: 'Cacao Criollo Puro',
    description: 'Varietà pregiata di cacao peruviano per pasticceria artigianale, biscotti e bevande calde.',
    imageUrl: mondoBiscottiDolciImg,
    matchKeywords: ['cacao', 'cioccolat', 'biscott', 'dolc', 'peru', 'criollo'],
  },
  {
    id: 'acero_canada',
    typologyId: 'BISCOTTI_DOLCI',
    origin: 'Canada',
    name: 'Sciroppo d’Acero Ambrato',
    description: 'Dolcificante naturale estratto dalla linfa d’acero, ideale per colazioni e frolle artigianali.',
    imageUrl: mondoBiscottiDolciImg,
    matchKeywords: ['acero', 'sciropp', 'biscott', 'dolc', 'canad', 'maple'],
  },
  {
    id: 'biscotti_art_francia',
    typologyId: 'BISCOTTI_DOLCI',
    origin: 'Francia',
    name: 'Biscotti e Sablé Artigianali',
    description: 'Pasticceria secca da forno tradizionale realizzata da laboratori indipendenti raggiungibili ovunque.',
    imageUrl: mondoBiscottiDolciImg,
    matchKeywords: ['biscott', 'cookie', 'dolc', 'pasticcer', 'forn', 'franc'],
  },
  {
    id: 'matcha_giappone',
    typologyId: 'TE_CAFFE_SPEZIE',
    origin: 'Giappone',
    name: 'Matcha Cerimoniale',
    description: 'Tè verde giapponese macinato a pietra, disponibile presso botteghe specializzate e importatori globali.',
    imageUrl: mondoTeCaffeSpezieImg,
    matchKeywords: ['matcha', 'tè', 'tea', 'giappon', 'japan'],
  },
  {
    id: 'sichuan_cina',
    typologyId: 'TE_CAFFE_SPEZIE',
    origin: 'Cina',
    name: 'Pepe di Sichuan',
    description: 'Spezia aromatica agrumata tipica della cucina del Sichuan, ricercabile globalmente senza limiti geografici.',
    imageUrl: mondoTeCaffeSpezieImg,
    matchKeywords: ['pepe', 'sichuan', 'spez', 'cina'],
  },
  {
    id: 'zafferano_iran',
    typologyId: 'TE_CAFFE_SPEZIE',
    origin: 'Iran',
    name: 'Zafferano Persiano',
    description: 'Pistilli rossi selezionati distribuiti dai rivenditori e botteghe presenti nel network.',
    imageUrl: mondoTeCaffeSpezieImg,
    matchKeywords: ['zafferan', 'saffron', 'spez', 'iran', 'persian'],
  },
  {
    id: 'caffe_colombia',
    typologyId: 'TE_CAFFE_SPEZIE',
    origin: 'Colombia',
    name: 'Caffè Geisha d’Altura',
    description: 'Selezione di caffè specialty colombiano coltivato ad alta quota, aperto a torrefattori di tutto il mondo.',
    imageUrl: mondoTeCaffeSpezieImg,
    matchKeywords: ['caffè', 'caffe', 'coffee', 'geisha', 'colomb', 'torref'],
  },
  {
    id: 'comte_francia',
    typologyId: 'OLI_FORMAGGI',
    origin: 'Francia',
    name: 'Formaggio Comté Stagionato',
    description: 'Formaggio d’alpeggio stagionato proposto da salumerie, gastronomie e importatori registrati.',
    imageUrl: mondoOliFormaggiImg,
    matchKeywords: ['formagg', 'comt', 'caseif', 'salumer', 'gastronom'],
  },
  {
    id: 'argan_marocco',
    typologyId: 'OLI_FORMAGGI',
    origin: 'Marocco',
    name: 'Olio d’Argan Alimentare',
    description: 'Olio tradizionale marocchino tostato a freddo, disponibile tramite cooperative e negozi specializzati.',
    imageUrl: mondoOliFormaggiImg,
    matchKeywords: ['olio', 'argan', 'marocc', 'oil', 'oliv'],
  },
  {
    id: 'pomodori_erbe',
    typologyId: 'CONSERVE_SALSE',
    origin: 'Mediterraneo',
    name: 'Pomodori Essiccati in Olio',
    description: 'Conserve artigianali in vetro con erbe aromatiche locali e spremiture selezionate.',
    imageUrl: mondoConserveSalseImg,
    matchKeywords: ['conserv', 'pomodor', 'sott', 'olio', 'dispens'],
  },
  {
    id: 'miso_fermentato',
    typologyId: 'CONSERVE_SALSE',
    origin: 'Asia Orientale',
    name: 'Miso e Salse Fermentate',
    description: 'Preparazioni a lunga fermentazione naturale per brodi, marinature e cucina d’autore.',
    imageUrl: mondoConserveSalseImg,
    matchKeywords: ['miso', 'sals', 'ferment', 'spez', 'gastronom'],
  },
];

const CATEGORIES = [
  { id: 'ALL', label: 'Tutti' },
  { id: 'tecnologia', label: 'Tech' },
  { id: 'bricolage', label: 'Attrezzi' },
  { id: 'mobilita', label: 'Mobilità' },
  { id: 'motori', label: 'Motori' },
  { id: 'moda', label: 'Moda' },
  { id: 'casa', label: 'Casa' },
];

export default function ProdottiMondoPage({
  externalSearchQuery = '',
  externalCategory = 'ALL',
  currentUser,
  onVerifyProduct,
  onOpenMarketplace,
  onLocateOnMap,
  internalMerchants = [],
  onSelectMerchant,
  onLocateMerchant,
}: ProdottiMondoPageProps) {
  const [searchQuery, setSearchQuery] = useState(externalSearchQuery);
  const [selectedCategory, setSelectedCategory] = useState(externalCategory || 'ALL');
  const [viewMode, setViewMode] = useState<WorldViewMode>('TIPOLOGIE');
  const [selectedTypologyId, setSelectedTypologyId] = useState<WorldTypologyId | null>(null);
  const [selectedMerchant, setSelectedMerchant] = useState<Record<string, any> | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<GlobalProduct | null>(null);
  const [orderTarget, setOrderTarget] = useState<MarketplaceOrderTarget | null>(null);
  const [showSearchPanel, setShowSearchPanel] = useState(false);
  const [isBarVisible, setIsBarVisible] = useState(true);
  const [pendingExternalTarget, setPendingExternalTarget] = useState<{
    url: string;
    storeName: string;
  } | null>(null);

  const lastScrollTopRef = useRef(0);

  React.useEffect(() => {
    if (typeof externalSearchQuery === 'string' && externalSearchQuery) {
      setSearchQuery(externalSearchQuery);
    }
  }, [externalSearchQuery]);

  React.useEffect(() => {
    if (typeof externalCategory === 'string' && externalCategory) {
      setSelectedCategory(externalCategory);
    }
  }, [externalCategory]);

  const walletConfig = useMemo(() => getPartnerWalletConfig(), []);

  const allRealMerchants = useMemo(
    () => (internalMerchants || []).filter((m) => m && !m.isDemo),
    [internalMerchants]
  );

  const selectedTypology = useMemo(
    () => WORLD_TYPOLOGY_TILES.find((t) => t.id === selectedTypologyId) || null,
    [selectedTypologyId]
  );

  const products = useMemo(() => {
    return searchGlobalProducts(searchQuery, selectedCategory);
  }, [searchQuery, selectedCategory]);

  const specialtiesForTypology = useMemo(() => {
    if (!selectedTypologyId) return [];
    const q = searchQuery.trim().toLowerCase();
    return WORLD_SPECIALTY_PRODUCTS.filter((item) => {
      if (item.typologyId !== selectedTypologyId) return false;
      if (q) {
        const hay = `${item.name} ${item.origin} ${item.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [selectedTypologyId, searchQuery]);

  const getMatchingMerchants = (keywords: string[]) => {
    return allRealMerchants.filter((m) => {
      const hay = `${m.name || ''} ${m.category || ''} ${m.description || ''} ${m.badge || ''}`.toLowerCase();
      return keywords.some((k) => hay.includes(k));
    });
  };

  const specialtiesForMerchant = useMemo(() => {
    if (!selectedMerchant) return [];
    const hay = `${selectedMerchant.name || ''} ${selectedMerchant.category || ''} ${selectedMerchant.description || ''} ${selectedMerchant.badge || ''}`.toLowerCase();
    const matched = WORLD_SPECIALTY_PRODUCTS.filter((item) =>
      item.matchKeywords.some((k) => hay.includes(k))
    );
    return matched.length > 0 ? matched : WORLD_SPECIALTY_PRODUCTS.slice(0, 4);
  }, [selectedMerchant]);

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

  const handleOpenTypology = (id: WorldTypologyId) => {
    setSelectedMerchant(null);
    setSelectedTypologyId(id);
    setViewMode('TIPOLOGIE');
    setIsBarVisible(true);
  };

  const handleBack = () => {
    if (selectedMerchant) {
      setSelectedMerchant(null);
      return;
    }
    if (selectedTypologyId) {
      setSelectedTypologyId(null);
      return;
    }
    if (viewMode !== 'TIPOLOGIE') {
      setViewMode('TIPOLOGIE');
    }
  };

  const autoBarItems: ShowcaseAutoBarItem[] = [
    {
      id: 'tipologie',
      label: 'Tipologie',
      icon: <LayoutGrid className="w-4 h-4 shrink-0" />,
      active: viewMode === 'TIPOLOGIE' && !selectedTypologyId && !selectedMerchant,
      accent: 'emerald',
      onSelect: () => {
        setSelectedMerchant(null);
        setSelectedTypologyId(null);
        setViewMode('TIPOLOGIE');
      },
    },
    {
      id: 'promo',
      label: 'Promo',
      icon: <Tag className="w-4 h-4 shrink-0" />,
      active: selectedTypologyId === 'PROMO' && !selectedMerchant,
      accent: 'rose',
      onSelect: () => handleOpenTypology('PROMO'),
    },
    {
      id: 'esercenti',
      label: 'Esercenti',
      icon: <Users className="w-4 h-4 shrink-0" />,
      active: viewMode === 'ESERCENTI' && !selectedMerchant,
      accent: 'amber',
      onSelect: () => {
        setSelectedMerchant(null);
        setSelectedTypologyId(null);
        setViewMode('ESERCENTI');
      },
    },
    {
      id: 'catalogo_sku',
      label: 'Catalogo SKU',
      icon: <Package className="w-4 h-4 shrink-0" />,
      active: viewMode === 'CATALOGO_SKU',
      accent: 'sky',
      onSelect: () => {
        setSelectedMerchant(null);
        setSelectedTypologyId(null);
        setViewMode('CATALOGO_SKU');
      },
    },
    {
      id: 'cerca',
      label: 'Cerca',
      icon: <Search className="w-4 h-4 shrink-0" />,
      active: showSearchPanel || searchQuery.trim().length > 0,
      accent: 'slate',
      onSelect: () => setShowSearchPanel((prev) => !prev),
    },
    ...(onOpenMarketplace
      ? [
          {
            id: 'marketplace',
            label: 'Marketplace',
            icon: <ShoppingBag className="w-4 h-4 shrink-0" />,
            accent: 'amber' as const,
            onSelect: onOpenMarketplace,
          },
        ]
      : []),
    ...(onLocateOnMap
      ? [
          {
            id: 'mappa',
            label: 'Mappa 3D',
            icon: <MapPin className="w-4 h-4 shrink-0" />,
            accent: 'emerald' as const,
            onSelect: onLocateOnMap,
          },
        ]
      : []),
  ];

  const isInnerLevel = Boolean(selectedMerchant || selectedTypology || viewMode !== 'TIPOLOGIE');
  const headerTitle = selectedMerchant
    ? selectedMerchant.name || 'Esercente'
    : selectedTypology
      ? selectedTypology.label
      : viewMode === 'ESERCENTI'
        ? 'Esercenti e Importatori'
        : viewMode === 'CATALOGO_SKU'
          ? 'Catalogo SKU Globale'
          : 'Specialità del Mondo';

  const merchantCoordsAvailable =
    selectedMerchant &&
    typeof selectedMerchant.lat === 'number' &&
    typeof selectedMerchant.lng === 'number';

  return (
    <div className="relative w-full h-full min-h-0 flex flex-col bg-[#232A38] bg-[radial-gradient(ellipse_at_top,_rgba(125,211,252,0.09),_transparent_55%),radial-gradient(ellipse_at_bottom_right,_rgba(110,231,183,0.07),_transparent_50%)] text-slate-50 overflow-hidden items-center">
      <div className="relative w-full max-w-5xl flex-1 min-h-0 flex flex-col overflow-hidden">
        {/* Header essenziale: solo titolo e freccia indietro quando serve */}
        <header className="px-4 sm:px-6 h-12 bg-[#232A38]/85 backdrop-blur-xl border-b border-white/10 shrink-0 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {isInnerLevel && (
              <button
                type="button"
                onClick={handleBack}
                className="p-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] text-slate-100 border border-white/12 cursor-pointer shrink-0 transition-colors"
                aria-label="Indietro"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <Globe2 className="w-4 h-4 text-sky-300/90 shrink-0" />
            <h2 className="text-sm sm:text-base font-semibold tracking-tight text-slate-50 truncate">
              {headerTitle}
            </h2>
          </div>
          {!isInnerLevel && (
            <span className="hidden sm:inline text-xs text-slate-300/80 whitespace-nowrap shrink-0">
              Accesso globale
            </span>
          )}
        </header>

        {/* Unica barra interna a scomparsa, leggibile da cellulare, automatica e girabile col dito */}
        <ShowcaseAutoBar
          items={autoBarItems}
          visible={isBarVisible}
          onReveal={() => setIsBarVisible(true)}
          onHide={() => setIsBarVisible(false)}
          ariaLabel="Comandi Specialità del Mondo"
        />

        {/* Corpo scrollabile */}
        <div
          onScroll={handleBodyScroll}
          className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y px-4 sm:px-6 py-4 pb-20 space-y-5"
        >
          <TerritorialAdBanner />
          <DisappearingAdBanner placement="prodotti_mondo" />

          {/* Barra di ricerca solo su richiesta dalla ShowcaseAutoBar */}
          {showSearchPanel && (
            <div className="rounded-2xl bg-white/[0.07] backdrop-blur-xl border border-white/14 p-3 flex items-center gap-2.5">
              <Search className="w-4 h-4 text-sky-300 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cerca specialità, origine, SKU o EAN..."
                className="flex-1 bg-transparent border-0 text-sm text-white placeholder-slate-400 focus:outline-none min-w-0"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="p-1 text-slate-300 hover:text-white bg-transparent border-0 cursor-pointer"
                  aria-label="Pulisci ricerca"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowSearchPanel(false)}
                className="px-2.5 py-1 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-slate-100 border-0 cursor-pointer shrink-0"
              >
                Chiudi
              </button>
            </div>
          )}

          {/* LIVELLO 3: Pagina dedicata dell'Esercente / Importatore con tutti i suoi prodotti */}
          {selectedMerchant && (
            <section className="space-y-5">
              <div className="rounded-2xl bg-white/[0.06] backdrop-blur-xl border border-white/12 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="text-xs text-slate-300/90 flex items-center gap-1.5 flex-wrap">
                    <span>{selectedMerchant.category || 'Attività del network'}</span>
                    {(selectedMerchant.city || selectedMerchant.country) && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{selectedMerchant.city || selectedMerchant.country}</span>
                      </>
                    )}
                  </div>
                  <h3 className="text-lg font-semibold text-white truncate">
                    {selectedMerchant.name || 'Esercente'}
                  </h3>
                  {selectedMerchant.description && (
                    <p className="text-sm text-slate-200/85 leading-relaxed">
                      {selectedMerchant.description}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {merchantCoordsAvailable && onLocateMerchant && (
                    <button
                      type="button"
                      onClick={() => onLocateMerchant(selectedMerchant)}
                      className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-emerald-400/20 hover:bg-emerald-400/30 border border-emerald-300/40 text-emerald-100 text-xs sm:text-sm font-semibold cursor-pointer transition-colors"
                    >
                      <MapPin className="w-4 h-4" />
                      <span>Mappa 3D</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (onSelectMerchant) onSelectMerchant(selectedMerchant);
                      else if (onOpenMarketplace) onOpenMarketplace();
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-white/[0.12] hover:bg-white/[0.2] border border-white/20 text-white text-xs sm:text-sm font-semibold cursor-pointer transition-colors"
                  >
                    <Store className="w-4 h-4" />
                    <span>Scheda PIN</span>
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                <h4 className="text-xs font-semibold tracking-wide text-slate-300">
                  Specialità collegate ({specialtiesForMerchant.length})
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {specialtiesForMerchant.map((item) => (
                    <article
                      key={item.id}
                      className="rounded-2xl bg-white/[0.06] backdrop-blur-xl border border-white/12 overflow-hidden flex flex-col"
                    >
                      <div className="relative h-44 w-full bg-[#1A2130]">
                        <img
                          src={item.imageUrl}
                          alt={item.name}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#161C27]/85 via-transparent to-transparent" />
                      </div>
                      <div className="p-4 space-y-1.5">
                        <div className="text-xs text-slate-300/90 flex items-center gap-1.5">
                          <span>{item.origin}</span>
                          {item.isPromo && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-rose-200 font-semibold">Promo</span>
                            </>
                          )}
                        </div>
                        <h5 className="text-sm sm:text-base font-semibold text-white">
                          {item.name}
                        </h5>
                        <p className="text-xs sm:text-sm text-slate-200/80 leading-relaxed">
                          {item.description}
                        </p>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* Elenco Esercenti e Importatori (solo se aperto dalla barra) */}
          {!selectedMerchant && !selectedTypology && viewMode === 'ESERCENTI' && (
            <section className="space-y-3">
              {allRealMerchants.length === 0 ? (
                <div className="rounded-2xl bg-white/[0.06] backdrop-blur-xl border border-white/12 p-6 text-center space-y-3">
                  <p className="text-sm text-slate-200/85">
                    Nessun esercente o importatore registrato al momento. Appena le attività si iscrivono appariranno qui e sulla mappa.
                  </p>
                  {onLocateOnMap && (
                    <button
                      type="button"
                      onClick={onLocateOnMap}
                      className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-emerald-400/20 hover:bg-emerald-400/30 border border-emerald-300/40 text-emerald-100 text-sm font-semibold cursor-pointer"
                    >
                      <MapPin className="w-4 h-4" />
                      <span>Esplora Mappa 3D</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {allRealMerchants.map((merchant, idx) => (
                    <button
                      key={merchant.id || `wm_dir_${idx}`}
                      type="button"
                      onClick={() => setSelectedMerchant(merchant)}
                      className="text-left rounded-2xl bg-white/[0.06] hover:bg-white/[0.11] backdrop-blur-xl border border-white/12 p-4 flex items-center justify-between gap-3 cursor-pointer transition-colors"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-sm font-semibold text-white truncate">
                          {merchant.name || 'Esercente'}
                        </div>
                        <div className="text-xs text-slate-300/85 truncate">
                          {merchant.city || merchant.country || merchant.category || 'Attività verificata'}
                        </div>
                      </div>
                      <Store className="w-4 h-4 text-amber-200/85 shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* LIVELLO 2: Solo i prodotti/specialità della tipologia scelta (zero prezzi) */}
          {!selectedMerchant && selectedTypology && viewMode === 'TIPOLOGIE' && (
            <section className="space-y-4">
              {specialtiesForTypology.length === 0 ? (
                <div className="rounded-2xl bg-white/[0.06] backdrop-blur-xl border border-white/12 p-6 text-center text-sm text-slate-200/85">
                  Nessuna specialità trovata per questa ricerca in {selectedTypology.label}.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {specialtiesForTypology.map((item) => {
                    const matchedMerchants = getMatchingMerchants(item.matchKeywords);
                    return (
                      <article
                        key={item.id}
                        className="rounded-2xl bg-white/[0.06] backdrop-blur-xl border border-white/12 overflow-hidden flex flex-col justify-between"
                      >
                        <div>
                          <div className="relative h-48 w-full bg-[#1A2130]">
                            <img
                              src={item.imageUrl}
                              alt={item.name}
                              referrerPolicy="no-referrer"
                              loading="lazy"
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-[#161C27]/85 via-black/15 to-transparent" />
                          </div>
                          <div className="p-4 space-y-1.5">
                            <div className="text-xs text-slate-300 flex items-center gap-1.5">
                              <span>{item.origin}</span>
                              {item.isPromo && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-rose-200 font-semibold">Promo</span>
                                </>
                              )}
                            </div>
                            <h3 className="text-base font-semibold text-white leading-snug">
                              {item.name}
                            </h3>
                            <p className="text-xs sm:text-sm text-slate-200/80 leading-relaxed">
                              {item.description}
                            </p>
                          </div>
                        </div>

                        <div className="px-4 pb-4 pt-1 border-t border-white/8 space-y-2">
                          {matchedMerchants.length > 0 ? (
                            <div className="space-y-1.5">
                              <div className="text-xs text-slate-300/80">
                                Disponibile presso:
                              </div>
                              <div className="flex flex-wrap gap-2">
                                {matchedMerchants.slice(0, 3).map((merchant, idx) => (
                                  <button
                                    key={merchant.id || `mm_${idx}`}
                                    type="button"
                                    onClick={() => setSelectedMerchant(merchant)}
                                    className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 text-xs font-semibold text-sky-100 cursor-pointer transition-colors"
                                  >
                                    <Store className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                                    <span className="truncate max-w-[180px]">
                                      {merchant.name || 'Esercente'}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2 text-xs text-slate-300/85">
                              <span>Nessun esercente abbinato ancora</span>
                              {onLocateOnMap && (
                                <button
                                  type="button"
                                  onClick={onLocateOnMap}
                                  className="inline-flex items-center gap-1 text-emerald-200 hover:text-white font-semibold bg-transparent border-0 p-1 cursor-pointer whitespace-nowrap"
                                >
                                  <MapPin className="w-3.5 h-3.5" />
                                  <span>Mappa 3D</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* LIVELLO 1: Solo mosaico sfalsato delle 6 tipologie (ZERO duplicati sotto!) */}
          {!selectedMerchant && !selectedTypology && viewMode === 'TIPOLOGIE' && (
            <section aria-label="Tipologie Specialità del Mondo" className="pb-6">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 items-start">
                {WORLD_TYPOLOGY_TILES.map((tile) => (
                  <button
                    key={tile.id}
                    type="button"
                    onClick={() => handleOpenTypology(tile.id)}
                    className={`group relative w-full aspect-[3/4] rounded-2xl overflow-hidden text-left border cursor-pointer p-0 bg-[#1B222E] transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/70 ${tile.staggerClass} ${
                      tile.isPromo
                        ? 'border-rose-300/40 shadow-[0_10px_28px_-12px_rgba(244,63,94,0.45)]'
                        : 'border-white/14 shadow-[0_10px_26px_-14px_rgba(0,0,0,0.65)]'
                    }`}
                  >
                    <img
                      src={tile.imageUrl}
                      alt={tile.label}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#121722]/92 via-[#121722]/32 to-transparent" />
                    <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-4 space-y-1">
                      {tile.isPromo && (
                        <span className="text-[11px] font-semibold text-rose-200 block">
                          Selezione Promo
                        </span>
                      )}
                      <h3 className="text-sm sm:text-base font-semibold text-white leading-snug drop-shadow">
                        {tile.label}
                      </h3>
                      <p className="text-xs text-slate-200/85 leading-snug">
                        {tile.subtitle}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Catalogo fisico globale (richiamabile solo dalla ShowcaseAutoBar, mai duplicato sotto al mosaico) */}
          {!selectedMerchant && viewMode === 'CATALOGO_SKU' && (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="text-xs text-slate-300">
                  Referenze verificabili: {products.length} · SKU / EAN / Part Number
                </div>
              </div>

              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1" data-no-swipe="true">
                {CATEGORIES.map((cat) => {
                  const active = selectedCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategory(cat.id)}
                      className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-semibold shrink-0 cursor-pointer border transition-colors ${
                        active
                          ? 'bg-sky-400/25 text-sky-100 border-sky-300/50'
                          : 'bg-white/[0.05] text-slate-200 border-white/10 hover:bg-white/[0.12]'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              {products.length === 0 ? (
                <div className="p-8 rounded-2xl bg-white/[0.05] border border-white/12 text-center text-sm text-slate-300">
                  Nessun prodotto trovato su {GLOBAL_PHYSICAL_PRODUCTS.length} referenze globali.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {products.map((prod) => {
                    const partnerUrl = toSafeExternalUrl(buildMonetizedProductUrl(prod, walletConfig));
                    return (
                      <article
                        key={prod.id}
                        className="rounded-2xl bg-white/[0.06] backdrop-blur-xl border border-white/12 overflow-hidden flex flex-col justify-between"
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedProduct(prod)}
                          className="h-44 w-full bg-[#1A2130] overflow-hidden text-left block cursor-pointer border-0 p-0"
                        >
                          <img
                            src={prod.imageUrl}
                            alt={prod.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                            loading="lazy"
                          />
                        </button>

                        <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                          <div className="space-y-1">
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="text-sm font-semibold text-white line-clamp-1">
                                {prod.title}
                              </h3>
                              <span className="font-mono tabular-nums font-semibold text-xs text-emerald-200 shrink-0">
                                {prod.formattedPrice}
                              </span>
                            </div>
                            <p className="text-xs text-slate-300/85">
                              {prod.store} · {prod.condition}
                            </p>
                            <div className="text-[11px] font-mono text-slate-400 flex flex-wrap gap-x-2 gap-y-0.5">
                              <span>SKU: {prod.sku}</span>
                              <span>EAN: {prod.ean}</span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                setOrderTarget({
                                  itemTitle: prod.title,
                                  sellerUsername: prod.store,
                                  itemPricePi: prod.pricePi,
                                  defaultKmZeroPickup: false,
                                  defaultShippingFeePi: 3.0,
                                })
                              }
                              className="flex-1 min-h-[38px] py-1.5 px-3 rounded-xl bg-emerald-400/22 hover:bg-emerald-400/32 border border-emerald-300/45 text-emerald-100 font-semibold text-xs cursor-pointer"
                            >
                              Ordina in π
                            </button>

                            {onVerifyProduct && (
                              <button
                                type="button"
                                onClick={() => onVerifyProduct(prod)}
                                className="min-h-[38px] py-1.5 px-3 rounded-xl bg-amber-400/18 hover:bg-amber-400/28 border border-amber-300/40 text-amber-100 font-semibold text-xs flex items-center gap-1 cursor-pointer"
                                title="Verifica codice e confronta prezzi su Track & Trick"
                              >
                                <ShieldCheck className="w-3.5 h-3.5" />
                                <span>Track&amp;Trick</span>
                              </button>
                            )}

                            {partnerUrl && (
                              <a
                                href={partnerUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => {
                                  e.preventDefault();
                                  setPendingExternalTarget({
                                    url: partnerUrl,
                                    storeName: prod.store,
                                  });
                                }}
                                className="min-h-[38px] px-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] text-slate-200 flex items-center justify-center"
                                aria-label={`Apri ${prod.store}`}
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      </div>

      {/* Dettaglio prodotto del Catalogo SKU */}
      {selectedProduct && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-[#0D111A]/85 backdrop-blur-md">
          <div className="w-full max-w-lg rounded-2xl bg-[#1D2432] border border-white/15 p-5 space-y-4 text-slate-50 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-white">{selectedProduct.title}</h3>
                <p className="text-xs text-sky-200">{selectedProduct.categoryLabel}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                className="p-1.5 rounded-xl bg-white/[0.08] text-slate-200 hover:text-white cursor-pointer border-0"
                aria-label="Chiudi scheda prodotto"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <img
              src={selectedProduct.imageUrl}
              alt={selectedProduct.title}
              referrerPolicy="no-referrer"
              className="w-full h-48 object-cover rounded-xl bg-[#141A24]"
            />

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-white/[0.05] border border-white/10">
                <span className="text-slate-400 block text-[11px]">Prezzo Pi</span>
                <strong className="text-emerald-200 font-mono tabular-nums">{selectedProduct.formattedPrice}</strong>
              </div>
              <div className="p-3 rounded-xl bg-white/[0.05] border border-white/10">
                <span className="text-slate-400 block text-[11px]">Canale</span>
                <strong>{selectedProduct.store}</strong>
              </div>
              <div className="p-3 rounded-xl bg-white/[0.05] border border-white/10">
                <span className="text-slate-400 block text-[11px]">SKU / Part Number</span>
                <strong className="font-mono text-[11px]">{selectedProduct.sku} · {selectedProduct.partNumber}</strong>
              </div>
              <div className="p-3 rounded-xl bg-white/[0.05] border border-white/10">
                <span className="text-slate-400 block text-[11px]">EAN</span>
                <strong className="font-mono text-[11px]">{selectedProduct.ean}</strong>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 text-xs text-slate-200">
              {Object.entries(selectedProduct.specifications || {}).map(([k, v], idx, arr) => (
                <span key={k}>
                  <span className="text-slate-400">{k}: </span>
                  <strong className="text-white">{v}</strong>
                  {idx < arr.length - 1 && <span className="text-slate-500 ml-2">·</span>}
                </span>
              ))}
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  const target = selectedProduct;
                  setSelectedProduct(null);
                  setOrderTarget({
                    itemTitle: target.title,
                    sellerUsername: target.store,
                    itemPricePi: target.pricePi,
                    defaultKmZeroPickup: false,
                    defaultShippingFeePi: 3.0,
                  });
                }}
                className="flex-1 min-h-[42px] py-2.5 rounded-xl bg-emerald-400/25 hover:bg-emerald-400/35 border border-emerald-300/50 text-emerald-50 font-semibold text-xs sm:text-sm cursor-pointer"
              >
                Ordina con Pi Network (π)
              </button>
              {onVerifyProduct && (
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedProduct;
                    setSelectedProduct(null);
                    onVerifyProduct(target);
                  }}
                  className="min-h-[42px] py-2.5 px-3.5 rounded-xl bg-amber-400/20 border border-amber-300/45 text-amber-100 font-semibold text-xs sm:text-sm cursor-pointer"
                >
                  Verifica Track&amp;Trick
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {orderTarget && (
        <MarketplaceOrderModal
          isOpen={true}
          targetItem={orderTarget}
          currentUsername={currentUser?.username || 'pioneer_guest'}
          onClose={() => setOrderTarget(null)}
        />
      )}

      {pendingExternalTarget && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-[#0D111A]/85 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#1D2432] border border-white/15 p-5 text-slate-50 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-white">Stai uscendo da HAVE2WANT PLUS</h3>
                <p className="text-xs text-amber-200 font-medium">
                  Partner esterno: {pendingExternalTarget.storeName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingExternalTarget(null)}
                className="p-1.5 text-slate-300 hover:text-white bg-transparent border-0 cursor-pointer"
                aria-label="Chiudi conferma"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs sm:text-sm text-slate-200/85 leading-relaxed">
              Stai per aprire <strong className="text-white">{pendingExternalTarget.storeName}</strong> al di fuori
              dell&apos;app. L&apos;eventuale acquisto avviene alle condizioni dello store terzo.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingExternalTarget(null)}
                className="min-h-[38px] px-3.5 py-2 rounded-xl bg-white/[0.08] text-slate-100 text-xs font-semibold cursor-pointer border-0"
              >
                Annulla
              </button>
              <a
                href={toSafeExternalUrl(pendingExternalTarget.url) ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setPendingExternalTarget(null)}
                className="min-h-[38px] px-4 py-2 rounded-xl bg-emerald-400/25 border border-emerald-300/50 text-emerald-50 text-xs font-semibold inline-flex items-center gap-1.5"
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
