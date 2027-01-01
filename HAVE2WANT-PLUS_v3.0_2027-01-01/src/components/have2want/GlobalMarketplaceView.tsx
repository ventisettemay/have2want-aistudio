import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Search,
  ShoppingBag,
  Repeat,
  Wallet,
  X,
  Settings,
  Briefcase,
  Handshake,
  Flag,
  MapPin,
  ExternalLink,
  Scale,
  Tag,
  Layers,
  CreditCard,
  LayoutGrid,
} from 'lucide-react';
import { toast } from 'sonner';
import { COUNTRIES, getCountryForListing } from '@/data/countries';
import {
  GlobalProduct,
  searchGlobalProducts,
  getPartnerWalletConfig,
  savePartnerWalletConfig,
  buildMonetizedProductUrl,
  PartnerWalletConfig,
} from '@/lib/globalProductsCatalog';
import { toSafeExternalUrl } from '@/lib/urlSafety';
import { AbuseReportPayload, HaveWantListing, PioneerUser } from '@/types';
import { auth } from '@/lib/firebase';
import MarketplaceOrderModal, { MarketplaceOrderTarget } from './MarketplaceOrderModal';
import BachecaLavoroP2P from './BachecaLavoroP2P';
import DisappearingAdBanner from './DisappearingAdBanner';
import { ListingDetailModal, ListingDetailItem } from './ListingDetailModal';
import CommercialPlansModal from './CommercialPlansModal';
import ShowcaseAutoBar, { type ShowcaseAutoBarItem } from './ShowcaseAutoBar';
import { getMarketplaces } from '@/lib/externalMarketplaces';
import MarketplaceUsatoDetailPage, { UsatoExternalLinkItem } from './MarketplaceUsatoDetailPage';
import MarketplaceNuovoDetailPage, {
  NuovoDetailMode,
  NuovoExternalAffiliateLink,
} from './MarketplaceNuovoDetailPage';
import NuovoAnnuncioMarketPage from './NuovoAnnuncioMarketPage';

import usatoTechVintageImg from '@/assets/images/usato_tech_vintage_1798276945995.jpg';
import usatoCasaArredoImg from '@/assets/images/usato_casa_arredo_1798276945411.jpg';
import usatoModaAccessoriImg from '@/assets/images/usato_moda_accessori_1798276945904.jpg';
import nuovoTechDeviceImg from '@/assets/images/nuovo_tech_device_1798276945895.jpg';
import nuovoMobilitaImg from '@/assets/images/nuovo_attrezzi_mobilita_1798276947989.jpg';
import cardRicaricheDigitalImg from '@/assets/images/card_ricariche_digital_1798276947329.jpg';

export type GlobalMarketSection = 'ANNUNCI_P2P' | 'CATALOGO' | 'COMPARATOR' | 'BARATTO' | 'LAVORO' | 'NUOVO_ANNUNCIO';
export type MarketIntentFilter = 'ALL' | 'VENDO' | 'SCAMBIO' | 'CERCO';

function normalizeIntentFilter(raw?: string | null): MarketIntentFilter {
  const upper = String(raw || '').toUpperCase().trim();
  if (upper === 'VENDO') return 'VENDO';
  if (upper === 'SCAMBIO' || upper === 'BARATTO' || upper === 'BARATTO_SCAMBIO') return 'SCAMBIO';
  if (upper === 'CERCO' || upper === 'ACQUISTO_CERCO') return 'CERCO';
  return 'ALL';
}

interface GlobalMarketplaceViewProps {
  onBack?: () => void;
  onAddWantListing?: (listing: HaveWantListing) => void;
  listings?: HaveWantListing[];
  currentUser?: PioneerUser;
  initialSection?: GlobalMarketSection;
  initialIntentFilter?: string | null;
  externalSearchQuery?: string;
  externalCategory?: string;
  onSelectListingForTrade?: (listing: HaveWantListing) => void;
  onReportAbuse?: (payload: AbuseReportPayload) => void;
  countryName?: string;
  countryCode?: string;
  internalMerchants?: Record<string, any>[];
  embedded?: boolean;
  focusedListingId?: string | null;
  focusedListingTrigger?: number;
  onLocateListing?: (listing: HaveWantListing) => void;
  onVerifyListingPrice?: (listing: HaveWantListing) => void;
  onOpenChatWithSeller?: (listing: HaveWantListing) => void;
}

export function GlobalMarketplaceView({
  onBack,
  onAddWantListing,
  listings = [],
  currentUser,
  initialSection = 'CATALOGO',
  initialIntentFilter = 'ALL',
  externalSearchQuery = '',
  externalCategory = 'ALL',
  onSelectListingForTrade,
  onReportAbuse,
  countryCode = 'GLOBAL',
  internalMerchants = [],
  embedded = false,
  focusedListingId = null,
  focusedListingTrigger = 0,
  onLocateListing,
  onVerifyListingPrice,
  onOpenChatWithSeller,
}: GlobalMarketplaceViewProps) {
  const [activeSection, setActiveSection] = useState<GlobalMarketSection>(initialSection);
  const [intentFilter, setIntentFilter] = useState<MarketIntentFilter>(() =>
    normalizeIntentFilter(initialIntentFilter)
  );
  const [searchQuery, setSearchQuery] = useState(externalSearchQuery || '');
  const [selectedCategory, setSelectedCategory] = useState<string>(externalCategory || 'ALL');
  const [walletConfig, setWalletConfig] = useState<PartnerWalletConfig>(getPartnerWalletConfig());
  const [showWalletModal, setShowWalletModal] = useState(false);
  const [showSearchPanel, setShowSearchPanel] = useState(false);
  const [isBarVisible, setIsBarVisible] = useState(true);
  const [tempWalletAddress, setTempWalletAddress] = useState(walletConfig.payoutWalletAddress);
  const [tempPartnerId, setTempPartnerId] = useState(walletConfig.partnerTrackingId);
  const [orderTarget, setOrderTarget] = useState<MarketplaceOrderTarget | null>(null);
  const [showOrdersModal, setShowOrdersModal] = useState(false);
  const [selectedListingDetail, setSelectedListingDetail] = useState<HaveWantListing | null>(null);

  const lastScrollTopRef = useRef(0);

  useEffect(() => {
    if (!focusedListingId) return;
    const hit = (listings || []).find((l: any) => l?.id === focusedListingId);
    if (hit) {
      setActiveSection('ANNUNCI_P2P');
      setSelectedListingDetail(hit);
    }
  }, [focusedListingId, focusedListingTrigger, listings]);

  const [selectedProductDetail, setSelectedProductDetail] = useState<GlobalProduct | null>(null);
  const [categoryShowcaseView, setCategoryShowcaseView] = useState<null | 'USATO' | 'NUOVO' | 'CARD_RICARICHE'>(null);
  const [usatoDetailItem, setUsatoDetailItem] = useState<HaveWantListing | null>(null);
  const [nuovoDetailItem, setNuovoDetailItem] = useState<GlobalProduct | null>(null);
  const [reportTargetListing, setReportTargetListing] = useState<HaveWantListing | null>(null);
  const [reportReason, setReportReason] = useState<AbuseReportPayload['reason']>('categoria_illegale_proibita');
  const [reportDetails, setReportDetails] = useState('');
  const [showPlansModal, setShowPlansModal] = useState(false);
  const [pendingExternalTarget, setPendingExternalTarget] = useState<{
    url: string;
    storeName: string;
  } | null>(null);

  React.useEffect(() => {
    setActiveSection(initialSection);
  }, [initialSection]);

  React.useEffect(() => {
    setIntentFilter(normalizeIntentFilter(initialIntentFilter));
  }, [initialIntentFilter]);

  React.useEffect(() => {
    if (typeof externalSearchQuery === 'string') setSearchQuery(externalSearchQuery);
  }, [externalSearchQuery]);

  React.useEffect(() => {
    if (typeof externalCategory === 'string') setSelectedCategory(externalCategory || 'ALL');
  }, [externalCategory]);

  const products = useMemo(() => {
    return searchGlobalProducts(searchQuery, selectedCategory);
  }, [searchQuery, selectedCategory]);

  const activeMarketplaces = useMemo(
    () => getMarketplaces((countryCode || 'GLOBAL').toUpperCase()),
    [countryCode]
  );

  const usatoExternalLinks: UsatoExternalLinkItem[] = useMemo(() => {
    const queryTerm = (usatoDetailItem?.title || searchQuery || 'usato').trim();
    return activeMarketplaces.slice(0, 4).map((mp) => ({
      id: `usato_${mp.id}`,
      label: `${mp.flag || ''} Cerca usato`.trim(),
      storeName: mp.name,
      url: mp.url.replace('{query}', encodeURIComponent(queryTerm)),
      description: mp.description,
    }));
  }, [activeMarketplaces, usatoDetailItem?.title, searchQuery]);

  const nuovoExternalLinks: NuovoExternalAffiliateLink[] = useMemo(() => {
    const queryTerm = (nuovoDetailItem?.title || searchQuery || 'nuovo').trim();
    return activeMarketplaces.slice(0, 4).map((mp) => ({
      id: `nuovo_${mp.id}`,
      label: `${mp.flag || ''} Vedi su store`.trim(),
      storeName: mp.name,
      url: mp.url.replace('{query}', encodeURIComponent(queryTerm)),
      description: mp.description,
    }));
  }, [activeMarketplaces, nuovoDetailItem?.title, searchQuery]);

  const cardExternalLinks: NuovoExternalAffiliateLink[] = useMemo(() => {
    const queryTerm = (searchQuery || 'gift card ricarica').trim();
    return activeMarketplaces.slice(0, 4).map((mp) => ({
      id: `card_${mp.id}`,
      label: `${mp.flag || ''} Card & Ricariche`.trim(),
      storeName: mp.name,
      url: mp.url.replace('{query}', encodeURIComponent(queryTerm)),
      description: mp.description,
    }));
  }, [activeMarketplaces, searchQuery]);

  const filteredP2PListings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const normCode = String(countryCode || '').trim().toUpperCase();
    const isCountryScoped = Boolean(normCode && normCode !== 'GLOBAL' && normCode !== 'ALL' && normCode !== 'GLOBO');
    return listings.filter((item: any) => {
      if (isCountryScoped) {
        const itemIso = String(item.countryCode || item.country_code || '').trim().toUpperCase();
        if (itemIso) {
          if (itemIso !== normCode) return false;
        } else {
          const detected = getCountryForListing(item, COUNTRIES);
          const detCode = String(detected?.id || '').trim().toUpperCase();
          if (detCode && detCode !== normCode) return false;
        }
      }
      if (selectedCategory && selectedCategory !== 'ALL') {
        const cat = item.category_key || item.category || '';
        if (cat !== selectedCategory && !String(cat).toLowerCase().includes(selectedCategory.toLowerCase())) {
          return false;
        }
      }
      if (intentFilter === 'VENDO') {
        if (!(item.action_type === 'vendo' || item.intent === 'VENDO')) return false;
      } else if (intentFilter === 'SCAMBIO') {
        const isSwap =
          item.action_type === 'baratto_scambio' ||
          item.intent === 'BARATTO_SCAMBIO' ||
          item.action_type === 'scambio' ||
          item.action_type === 'baratto';
        if (!isSwap) return false;
      } else if (intentFilter === 'CERCO') {
        const isCerco =
          item.action_type === 'cerco' ||
          item.action_type === 'acquisto_cerco' ||
          item.intent === 'ACQUISTO_CERCO' ||
          item.intent === 'CERCO';
        if (!isCerco) return false;
      }
      if (q) {
        const hay = `${item.title || ''} ${item.description || ''} ${item.city || ''} ${item.category || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [listings, countryCode, selectedCategory, intentFilter, searchQuery]);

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

  const handleSaveWalletConfig = (e: React.FormEvent) => {
    e.preventDefault();
    const updated: PartnerWalletConfig = {
      ...walletConfig,
      payoutWalletAddress: tempWalletAddress.trim() || walletConfig.payoutWalletAddress,
      partnerTrackingId: tempPartnerId.trim() || walletConfig.partnerTrackingId,
      piPublicWallet: tempWalletAddress.trim() || walletConfig.piPublicWallet,
      network: 'PI_WALLET_NONCUSTODIAL',
    };
    savePartnerWalletConfig(updated);
    setWalletConfig(updated);
    setShowWalletModal(false);
    toast.success('Indirizzo Pi Wallet salvato');
  };

  const mapListingToDetail = (item: any): ListingDetailItem => ({
    id: item.id,
    title: item.title || 'Annuncio P2P',
    description: item.description || item.have_description || '',
    category: item.category || 'varie',
    images: item.images,
    imageUrl: item.imageUrl || item.image,
    city: item.city || item.location_name || '',
    region: item.region,
    country: item.country || item.countryCode,
    createdAt: item.created_at || item.createdAt,
    authorName: item.author?.name || item.authorName || 'Pioneer',
    authorUsername: item.author?.username || item.authorUsername,
    authorRating: item.author?.reputation || item.author?.trustRating,
    originType: item.isExternal ? 'EXTERNAL' : 'REAL_P2P',
    wantsInExchange: item.want_description,
    acceptsPi: Boolean(item.piPrice || item.price),
    piPrice: typeof item.piPrice === 'number' ? item.piPrice : typeof item.price === 'number' ? item.price : undefined,
  });

  const autoBarItems: ShowcaseAutoBarItem[] = [
    {
      id: 'vetrine',
      label: 'Vetrine',
      imageSrc: nuovoTechDeviceImg,
      active: activeSection === 'CATALOGO',
      accent: 'emerald',
      onSelect: () => setActiveSection('CATALOGO'),
    },
    {
      id: 'annunci',
      label: `Annunci (${filteredP2PListings.length})`,
      imageSrc: usatoTechVintageImg,
      active: activeSection === 'ANNUNCI_P2P' && intentFilter !== 'SCAMBIO',
      accent: 'amber',
      onSelect: () => {
        setIntentFilter('ALL');
        setActiveSection('ANNUNCI_P2P');
      },
    },
    {
      id: 'baratto',
      label: 'Baratto',
      imageSrc: usatoCasaArredoImg,
      active: activeSection === 'ANNUNCI_P2P' && intentFilter === 'SCAMBIO',
      accent: 'amber',
      onSelect: () => {
        setIntentFilter('SCAMBIO');
        setActiveSection('ANNUNCI_P2P');
      },
    },
    {
      id: 'pubblica',
      label: 'Pubblica',
      imageSrc: usatoModaAccessoriImg,
      active: activeSection === 'NUOVO_ANNUNCIO',
      accent: 'emerald',
      onSelect: () => setActiveSection('NUOVO_ANNUNCIO'),
    },
    {
      id: 'comparatore',
      label: 'Track & Trick',
      imageSrc: nuovoMobilitaImg,
      active: false,
      accent: 'sky',
      onSelect: () => {
        onVerifyListingPrice?.({ title: searchQuery.trim() } as HaveWantListing);
      },
    },
    {
      id: 'lavoro',
      label: 'Lavoro',
      imageSrc: cardRicaricheDigitalImg,
      active: activeSection === 'LAVORO',
      accent: 'slate',
      onSelect: () => setActiveSection('LAVORO'),
    },
    {
      id: 'cerca',
      label: 'Cerca',
      icon: <Search className="w-4 h-4 shrink-0" />,
      active: showSearchPanel || searchQuery.trim().length > 0,
      accent: 'slate',
      onSelect: () => setShowSearchPanel((prev) => !prev),
    },
    {
      id: 'piani',
      label: 'Piani',
      icon: <Tag className="w-4 h-4 shrink-0" />,
      active: showPlansModal,
      accent: 'amber',
      onSelect: () => setShowPlansModal(true),
    },
    {
      id: 'ordini',
      label: 'Ordini',
      icon: <ShoppingBag className="w-4 h-4 shrink-0" />,
      active: showOrdersModal,
      accent: 'emerald',
      onSelect: () => {
        setOrderTarget(null);
        setShowOrdersModal(true);
      },
    },
    {
      id: 'wallet',
      label: 'Wallet',
      icon: <Settings className="w-4 h-4 shrink-0" />,
      active: showWalletModal,
      accent: 'slate',
      onSelect: () => setShowWalletModal(true),
    },
  ];

  const headerTitle =
    activeSection === 'ANNUNCI_P2P'
      ? intentFilter === 'SCAMBIO'
        ? 'Baratto e Scambi'
        : 'Annunci P2P'
      : activeSection === 'COMPARATOR'
        ? 'Comparatore Prezzi'
        : activeSection === 'LAVORO'
          ? 'Bacheca Lavoro'
          : activeSection === 'NUOVO_ANNUNCIO'
            ? 'Nuovo Annuncio'
            : 'Market';

  return (
    <div
      className={`relative w-full ${embedded ? 'h-full min-h-0' : 'min-h-screen'} bg-[#19202B] bg-[radial-gradient(ellipse_at_top,_rgba(125,211,252,0.08),_transparent_55%),radial-gradient(ellipse_at_bottom_right,_rgba(245,158,11,0.06),_transparent_50%)] text-slate-50 flex flex-col overflow-hidden items-center`}
    >
      <div className="relative w-full max-w-5xl flex-1 min-h-0 flex flex-col overflow-hidden">
        {/* Header essenziale 1 riga */}
        <header className="px-4 sm:px-6 h-12 bg-[#1A212D]/85 backdrop-blur-xl border-b border-white/10 shrink-0 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShoppingBag className="w-4 h-4 text-emerald-300 shrink-0" />
            <h2 className="text-sm sm:text-base font-semibold tracking-tight text-white truncate">
              {headerTitle}
            </h2>
          </div>
        </header>

        {/* Unica barra interna a scomparsa, leggibile da cellulare */}
        <ShowcaseAutoBar
          items={autoBarItems}
          visible={isBarVisible}
          onReveal={() => setIsBarVisible(true)}
          onHide={() => setIsBarVisible(false)}
          ariaLabel="Market"
          autoRotate={true}
          accentTheme="emerald"
        />

        {/* Corpo scorrevole */}
        <div
          onScroll={handleBodyScroll}
          className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y px-4 sm:px-6 py-4 pb-20 space-y-5"
        >
          {showSearchPanel && (
            <div className="rounded-2xl bg-white/[0.07] backdrop-blur-xl border border-white/14 p-3 flex items-center gap-2.5">
              <Search className="w-4 h-4 text-emerald-300 shrink-0" />
              <input
                type="text"
                placeholder="Cerca annunci, prodotti o città..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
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

          {activeSection === 'NUOVO_ANNUNCIO' ? (
            <div className="fixed inset-0 z-[55]">
              <NuovoAnnuncioMarketPage
                currentUser={currentUser}
                countryCode={countryCode}
                onAddWantListing={(newListing) => {
                  onAddWantListing?.(newListing);
                  setActiveSection('ANNUNCI_P2P');
                }}
                onBack={() => setActiveSection('CATALOGO')}
              />
            </div>
          ) : activeSection === 'COMPARATOR' ? (
            <div className="rounded-2xl p-6 text-center bg-white/[0.06] border border-white/12 space-y-3">
              <Scale className="w-7 h-7 text-sky-300 mx-auto" />
              <h3 className="text-base font-semibold text-white">
                Comparatore unico in Track &amp; Trick
              </h3>
              <p className="text-sm text-slate-300 max-w-md mx-auto">
                Il confronto prezzi è centralizzato unicamente nella sezione Track &amp; Trick.
              </p>
              <button
                type="button"
                id="btn-open-tracktrick-comparator"
                onClick={() =>
                  onVerifyListingPrice?.({ title: searchQuery.trim() } as HaveWantListing)
                }
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-sm font-semibold cursor-pointer transition-colors"
              >
                Apri Track &amp; Trick
              </button>
            </div>
          ) : activeSection === 'ANNUNCI_P2P' ? (
            <div className="space-y-4">
              <DisappearingAdBanner placement="market_p2p" countryCode={countryCode} onOpenRewardsHub={() => setShowOrdersModal(true)} />

              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1" data-no-swipe="true">
                {([
                  { id: 'ALL', label: 'Tutti' },
                  { id: 'VENDO', label: 'Vendo' },
                  { id: 'SCAMBIO', label: 'Scambio' },
                  { id: 'CERCO', label: 'Cerco' },
                ] as const).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    id={`btn-market-intent-${pill.id.toLowerCase()}`}
                    onClick={() => setIntentFilter(pill.id)}
                    className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer shrink-0 transition-colors ${
                      intentFilter === pill.id
                        ? 'bg-amber-400/22 border-amber-300/45 text-amber-100'
                        : 'bg-white/[0.05] border-white/10 text-slate-200 hover:bg-white/[0.12]'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>

              {filteredP2PListings.length === 0 ? (
                <div className="rounded-2xl p-8 text-center bg-white/[0.05] border border-white/12 text-sm text-slate-300">
                  Nessun annuncio trovato. Usa Pubblica per inserire un annuncio.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {filteredP2PListings.map((item: any) => (
                    <article
                      key={item.id}
                      onClick={() => setSelectedListingDetail(item)}
                      className="rounded-2xl bg-white/[0.06] hover:bg-white/[0.09] backdrop-blur-xl border border-white/12 overflow-hidden flex flex-col justify-between cursor-pointer transition-colors"
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedListingDetail(item);
                        }}
                        className="h-44 w-full bg-[#151B26] overflow-hidden cursor-pointer border-0 p-0 text-left block"
                      >
                        {item.imageUrl || item.image ? (
                          <img
                            src={item.imageUrl || item.image}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-500">
                            <ShoppingBag className="w-8 h-8" />
                          </div>
                        )}
                      </button>

                      <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                        <div className="space-y-1">
                          <h4 className="text-sm font-semibold text-white line-clamp-1">{item.title}</h4>
                          <p className="text-xs text-slate-300/85 leading-relaxed line-clamp-2">
                            {item.description || item.have_description || item.want_description || `Annuncio nella categoria ${item.category || 'P2P'}.`}
                          </p>
                        </div>

                        <div className="pt-2 border-t border-white/8 flex items-center justify-between gap-2">
                          {onLocateListing ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onLocateListing(item);
                              }}
                              className="text-xs text-emerald-200 hover:text-white flex items-center gap-1 truncate bg-transparent border-0 p-0 cursor-pointer"
                            >
                              <MapPin className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{item.city || 'Locale'}</span>
                            </button>
                          ) : (
                            <span className="text-xs text-slate-300 flex items-center gap-1 truncate">
                              <MapPin className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{item.city || 'Locale'}</span>
                            </span>
                          )}
                          {onReportAbuse && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setReportTargetListing(item);
                              }}
                              className="p-1.5 bg-transparent border-0 text-slate-400 hover:text-rose-300 cursor-pointer shrink-0"
                              aria-label="Segnala"
                            >
                              <Flag className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          ) : activeSection === 'LAVORO' ? (
            <BachecaLavoroP2P isOpen={true} currentUser={currentUser} countryCode={countryCode || 'GLOBAL'} />
          ) : (
            /* LIVELLO 1: Solo mosaico sfalsato delle 3 vetrine Market (zero duplicati, zero prezzi!) */
            <div className="space-y-5">
              <DisappearingAdBanner placement="market_catalogo" countryCode={countryCode} onOpenRewardsHub={() => setShowOrdersModal(true)} />

              <section aria-label="Vetrine Market" className="pb-6">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 items-start">
                  <button
                    type="button"
                    onClick={() => {
                      setUsatoDetailItem(null);
                      setCategoryShowcaseView('USATO');
                    }}
                    className="group relative w-full aspect-[3/4] mt-0 rounded-2xl overflow-hidden text-left border border-amber-300/30 shadow-[0_12px_28px_-14px_rgba(0,0,0,0.75)] cursor-pointer p-0 bg-[#231410] transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70"
                  >
                    <img
                      src={usatoTechVintageImg}
                      alt="Market Usato"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#190D09]/92 via-[#190D09]/30 to-transparent" />
                    <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-4 space-y-1">
                      <Tag className="w-4 h-4 text-amber-300 mb-1" />
                      <h3 className="text-base sm:text-lg font-semibold text-amber-50 leading-snug">
                        Usato
                      </h3>
                      <p className="text-xs text-amber-100/85 leading-snug">
                        Oggetti reali da utenti e vintage
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setNuovoDetailItem(null);
                      setCategoryShowcaseView('NUOVO');
                    }}
                    className="group relative w-full aspect-[3/4] mt-5 sm:mt-7 rounded-2xl overflow-hidden text-left border border-cyan-300/28 shadow-[0_12px_28px_-14px_rgba(0,0,0,0.75)] cursor-pointer p-0 bg-[#0F2224] transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70"
                  >
                    <img
                      src={nuovoTechDeviceImg}
                      alt="Market Nuovo"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#081314]/92 via-[#081314]/30 to-transparent" />
                    <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-4 space-y-1">
                      <Layers className="w-4 h-4 text-cyan-300 mb-1" />
                      <h3 className="text-base sm:text-lg font-semibold text-white leading-snug">
                        Nuovo
                      </h3>
                      <p className="text-xs text-cyan-100/85 leading-snug">
                        Prodotti nuovi e store partner
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setNuovoDetailItem(null);
                      setCategoryShowcaseView('CARD_RICARICHE');
                    }}
                    className="group relative w-full aspect-[3/4] mt-1 sm:mt-2 rounded-2xl overflow-hidden text-left border border-violet-300/30 shadow-[0_12px_28px_-14px_rgba(0,0,0,0.75)] cursor-pointer p-0 bg-[#1B1438] transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/70"
                  >
                    <img
                      src={cardRicaricheDigitalImg}
                      alt="Card e Ricariche"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0D0A1C]/92 via-[#0D0A1C]/30 to-transparent" />
                    <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-4 space-y-1">
                      <CreditCard className="w-4 h-4 text-sky-300 mb-1" />
                      <h3 className="text-base sm:text-lg font-semibold text-white leading-snug">
                        Card e Ricariche
                      </h3>
                      <p className="text-xs text-violet-100/85 leading-snug">
                        Pass digitali e ricariche partner
                      </p>
                    </div>
                  </button>
                </div>
              </section>
            </div>
          )}
        </div>
      </div>

      {/* Pagine interne dedicate: Usato (toni caldi) e Nuovo / Card & Ricariche (toni tech / indaco) */}
      {categoryShowcaseView === 'USATO' && (
        <MarketplaceUsatoDetailPage
          selectedListing={usatoDetailItem}
          allListings={filteredP2PListings.length > 0 ? filteredP2PListings : listings}
          categoryLabel="Usato e Vintage"
          externalLinks={usatoExternalLinks}
          onBack={() => {
            setCategoryShowcaseView(null);
            setUsatoDetailItem(null);
          }}
          onSelectSimilar={(listing) => setUsatoDetailItem(listing)}
          onContactSeller={(listing) => {
            setCategoryShowcaseView(null);
            if (onOpenChatWithSeller) onOpenChatWithSeller(listing);
            else if (onSelectListingForTrade) onSelectListingForTrade(listing);
          }}
          onProposeTrade={(listing) => {
            setCategoryShowcaseView(null);
            if (onSelectListingForTrade) onSelectListingForTrade(listing);
          }}
          onLocateOnMap={
            onLocateListing
              ? (listing) => {
                  setCategoryShowcaseView(null);
                  onLocateListing(listing);
                }
              : undefined
          }
        />
      )}

      {(categoryShowcaseView === 'NUOVO' || categoryShowcaseView === 'CARD_RICARICHE') && (
        <MarketplaceNuovoDetailPage
          mode={categoryShowcaseView as NuovoDetailMode}
          selectedProduct={categoryShowcaseView === 'NUOVO' ? nuovoDetailItem : null}
          allProducts={categoryShowcaseView === 'NUOVO' ? products : []}
          externalLinks={categoryShowcaseView === 'CARD_RICARICHE' ? cardExternalLinks : nuovoExternalLinks}
          onBack={() => {
            setCategoryShowcaseView(null);
            setNuovoDetailItem(null);
          }}
          onSelectProduct={(product) => setNuovoDetailItem(product)}
          onOpenOffer={(product) => {
            setShowOrdersModal(false);
            setOrderTarget({
              itemTitle: product?.title || 'Prodotto',
              sellerUsername: product?.store || 'global_partner',
              itemPricePi: typeof product?.pricePi === 'number' ? product.pricePi : 0,
              defaultKmZeroPickup: false,
              defaultShippingFeePi: 0,
            });
          }}
          onBuildAffiliateUrl={(product) => buildMonetizedProductUrl(product, walletConfig)}
        />
      )}

      {/* Dettaglio prodotto opzionale */}
      {selectedProductDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="w-full max-w-sm bg-[#1D2432] border border-white/15 rounded-2xl p-4 space-y-3 text-white">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold truncate">{selectedProductDetail.title}</h3>
              <button
                type="button"
                onClick={() => setSelectedProductDetail(null)}
                className="p-1 text-slate-300 hover:text-white bg-transparent border-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={selectedProductDetail.imageUrl}
              alt={selectedProductDetail.title}
              referrerPolicy="no-referrer"
              className="w-full h-40 object-cover rounded-xl"
            />
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300">{selectedProductDetail.store}</span>
              <span className="font-mono font-semibold text-emerald-200">{selectedProductDetail.formattedPrice}</span>
            </div>
            <div className="text-[11px] font-mono text-slate-400 space-y-0.5">
              <div>SKU: {selectedProductDetail.sku}</div>
              <div>EAN: {selectedProductDetail.ean}</div>
            </div>
            <button
              type="button"
              onClick={() => {
                const p = selectedProductDetail;
                setSelectedProductDetail(null);
                setOrderTarget({
                  itemTitle: p.title,
                  sellerUsername: p.store || 'global_partner',
                  itemPricePi: p.pricePi,
                  defaultKmZeroPickup: false,
                  defaultShippingFeePi: 3.0,
                });
              }}
              className="w-full min-h-[42px] py-2.5 rounded-xl bg-emerald-400/25 border border-emerald-300/45 text-emerald-50 font-semibold text-xs cursor-pointer"
            >
              Ordina in Pi ({selectedProductDetail.formattedPrice})
            </button>
            {onVerifyListingPrice && (
              <button
                type="button"
                onClick={() => {
                  const p = selectedProductDetail;
                  setSelectedProductDetail(null);
                  onVerifyListingPrice({ title: p.title } as HaveWantListing);
                }}
                className="w-full min-h-[40px] py-2 rounded-xl bg-amber-400/18 border border-amber-300/40 text-amber-100 font-semibold text-xs cursor-pointer"
              >
                Verifica su Track &amp; Trick
              </button>
            )}
          </div>
        </div>
      )}

      {/* Configurazione Pi Wallet */}
      {showWalletModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="w-full max-w-md bg-[#1D2432] border border-white/15 rounded-2xl p-5 text-white space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-emerald-300" />
                <h3 className="text-sm font-semibold">Pi Wallet Non-Custodial</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowWalletModal(false)}
                className="p-1 text-slate-300 hover:text-white bg-transparent border-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveWalletConfig} className="space-y-3 text-xs">
              <input
                type="text"
                value={tempWalletAddress}
                onChange={(e) => setTempWalletAddress(e.target.value)}
                placeholder="Indirizzo Pi Wallet"
                className="w-full p-2.5 rounded-xl bg-black/40 border border-white/15 text-white font-mono text-xs"
                required
              />
              <input
                type="text"
                value={tempPartnerId}
                onChange={(e) => setTempPartnerId(e.target.value)}
                placeholder="Tag Partner"
                className="w-full p-2.5 rounded-xl bg-black/40 border border-white/15 text-white font-mono text-xs"
                required
              />
              <button
                type="submit"
                className="w-full min-h-[42px] py-2.5 rounded-xl bg-emerald-400/25 border border-emerald-300/45 text-emerald-50 font-semibold cursor-pointer"
              >
                Salva
              </button>
            </form>
          </div>
        </div>
      )}

      <MarketplaceOrderModal
        isOpen={Boolean(orderTarget) || showOrdersModal}
        targetItem={orderTarget}
        currentUsername={currentUser?.username || 'pioneer_me'}
        onClose={() => {
          setOrderTarget(null);
          setShowOrdersModal(false);
        }}
      />

      <ListingDetailModal
        isOpen={Boolean(selectedListingDetail)}
        listing={selectedListingDetail ? mapListingToDetail(selectedListingDetail) : null}
        onClose={() => setSelectedListingDetail(null)}
        onContactSeller={() => {
          const target = selectedListingDetail;
          setSelectedListingDetail(null);
          if (target && onOpenChatWithSeller) onOpenChatWithSeller(target);
        }}
        onProposeBarter={() => {
          const target = selectedListingDetail;
          setSelectedListingDetail(null);
          if (target && onOpenChatWithSeller) onOpenChatWithSeller(target);
        }}
        onLocateOnMap={
          onLocateListing
            ? () => {
                const target = selectedListingDetail;
                setSelectedListingDetail(null);
                if (target) onLocateListing(target);
              }
            : undefined
        }
        onVerifyPrice={
          onVerifyListingPrice
            ? () => {
                const target = selectedListingDetail;
                setSelectedListingDetail(null);
                if (target) onVerifyListingPrice(target);
              }
            : undefined
        }
        onReport={
          onReportAbuse
            ? () => {
                const target = selectedListingDetail;
                setSelectedListingDetail(null);
                if (target) setReportTargetListing(target);
              }
            : undefined
        }
      />

      {reportTargetListing && onReportAbuse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="w-full max-w-md bg-[#1D2432] border border-white/15 rounded-2xl p-5 space-y-4 text-white">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-rose-300 flex items-center gap-2">
                <Flag className="w-4 h-4" />
                <span>Segnala Annuncio</span>
              </h3>
              <button
                type="button"
                onClick={() => setReportTargetListing(null)}
                className="p-1 text-slate-300 hover:text-white bg-transparent border-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-200 line-clamp-2">{reportTargetListing.title}</p>
            <select
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value as AbuseReportPayload['reason'])}
              className="w-full p-2.5 rounded-xl bg-black/40 border border-white/15 text-xs text-white"
            >
              <option value="categoria_illegale_proibita">Prodotto illecito o vietato</option>
              <option value="merce_contraffatta_non_conforme">Merce non conforme</option>
              <option value="molestie_comportamento_inappropriato">Contenuto inadeguato</option>
              <option value="richiesta_valuta_fiat_euro">Richiesta valuta fiat</option>
            </select>
            <textarea
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              rows={2}
              placeholder="Dettagli..."
              className="w-full p-2.5 rounded-xl bg-black/40 border border-white/15 text-xs text-white"
            />
            <button
              type="button"
              onClick={() => {
                onReportAbuse({
                  id: `rep_${Date.now()}`,
                  reporterUsername: currentUser?.username || 'utente',
                  targetUsername: reportTargetListing.author?.username || 'pioneer',
                  targetType: 'listing',
                  targetId: reportTargetListing.id,
                  targetTitle: reportTargetListing.title,
                  reason: reportReason,
                  reasonLabel: reportReason,
                  details: reportDetails.trim() || '',
                  timestamp: new Date().toISOString(),
                  status: 'inviata',
                });
                setReportTargetListing(null);
                setReportDetails('');
              }}
              className="w-full min-h-[42px] py-2.5 rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer border-0"
            >
              Invia Segnalazione
            </button>
          </div>
        </div>
      )}

      <CommercialPlansModal
        isOpen={showPlansModal}
        onClose={() => setShowPlansModal(false)}
        userUid={auth?.currentUser?.uid || currentUser?.username || 'guest'}
        username={currentUser?.username}
      />

      {pendingExternalTarget && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="global-market-external-confirm-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#1D2432] border border-white/15 p-5 text-white space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-400/18 border border-amber-300/35 text-amber-200 flex items-center justify-center shrink-0">
                  <ExternalLink className="w-4 h-4" />
                </div>
                <div>
                  <h3 id="global-market-external-confirm-title" className="text-sm font-semibold text-white">
                    Stai uscendo da HAVE2WANT PLUS
                  </h3>
                  <p className="text-xs text-amber-200 font-medium">
                    Store esterno: {pendingExternalTarget.storeName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingExternalTarget(null)}
                className="p-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-slate-300 hover:text-white cursor-pointer border-0"
                aria-label="Chiudi conferma"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-slate-200/85 leading-relaxed">
              Stai per aprire <strong className="text-white">{pendingExternalTarget.storeName}</strong> al di fuori di{' '}
              <strong className="text-white">HAVE2WANT PLUS</strong>. L&apos;eventuale acquisto avviene fuori
              dall&apos;app, direttamente sul sito terzo e alle condizioni del sito terzo.
            </p>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingExternalTarget(null)}
                className="min-h-[38px] px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-slate-100 text-xs font-semibold cursor-pointer border-0"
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

export default GlobalMarketplaceView;
