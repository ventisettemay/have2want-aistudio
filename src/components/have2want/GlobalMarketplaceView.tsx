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
  ChevronLeft,
  ChevronRight,
  Flag,
  MapPin,
  ExternalLink,
  Scale,
} from 'lucide-react';
import { toast } from 'sonner';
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
import { TerritorialAdBanner } from './TerritorialAdBanner';
import { ListingDetailModal, ListingDetailItem } from './ListingDetailModal';
import PageHeader from './PageHeader';
import UniversalComparatorPanel from './UniversalComparatorPanel';
import PriceComparator from './PriceComparator';
import CommercialPlansModal from './CommercialPlansModal';

export type GlobalMarketSection = 'ANNUNCI_P2P' | 'CATALOGO' | 'COMPARATOR' | 'BARATTO' | 'LAVORO';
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
  listings = [],
  currentUser,
  initialSection = 'CATALOGO',
  initialIntentFilter = 'ALL',
  externalSearchQuery = '',
  externalCategory = 'ALL',
  onSelectListingForTrade,
  onReportAbuse,
  countryCode = 'IT',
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
  const [tempWalletAddress, setTempWalletAddress] = useState(walletConfig.payoutWalletAddress);
  const [tempPartnerId, setTempPartnerId] = useState(walletConfig.partnerTrackingId);
  const [orderTarget, setOrderTarget] = useState<MarketplaceOrderTarget | null>(null);
  const [showOrdersModal, setShowOrdersModal] = useState(false);
  const [selectedListingDetail, setSelectedListingDetail] = useState<HaveWantListing | null>(null);
  useEffect(() => {
    if (!focusedListingId) return;
    const hit = (listings || []).find((l: any) => l?.id === focusedListingId);
    if (hit) {
      setActiveSection('CATALOGO');
      setSelectedListingDetail(hit);
    }
  }, [focusedListingId, focusedListingTrigger, listings]);

  const [selectedProductDetail, setSelectedProductDetail] = useState<GlobalProduct | null>(null);
  const [reportTargetListing, setReportTargetListing] = useState<HaveWantListing | null>(null);
  const [reportReason, setReportReason] = useState<AbuseReportPayload['reason']>('categoria_illegale_proibita');
  const [reportDetails, setReportDetails] = useState('');
  const [showPlansModal, setShowPlansModal] = useState(false);
  const [pendingExternalTarget, setPendingExternalTarget] = useState<{
    url: string;
    storeName: string;
  } | null>(null);

  const catalogCarouselRef = useRef<HTMLDivElement>(null);
  const p2pCarouselRef = useRef<HTMLDivElement>(null);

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

  const categories = [
    { id: 'ALL', label: 'Tutti' },
    { id: 'tecnologia', label: 'Tech' },
    { id: 'bricolage', label: 'Attrezzi' },
    { id: 'mobilita', label: 'Mobilità' },
    { id: 'motori', label: 'Motori' },
    { id: 'moda', label: 'Moda' },
    { id: 'casa', label: 'Casa' },
  ];

  const products = useMemo(() => {
    return searchGlobalProducts(searchQuery, selectedCategory);
  }, [searchQuery, selectedCategory]);

  const filteredP2PListings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return listings.filter((item: any) => {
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
  }, [listings, selectedCategory, intentFilter, searchQuery]);

  const rotateCarousel = (ref: React.RefObject<HTMLDivElement | null>, dir: -1 | 1) => {
    if (!ref.current) return;
    ref.current.scrollBy({ left: dir * 280, behavior: 'smooth' });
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

  return (
    <div
      className={`w-full ${embedded ? 'h-full overflow-y-auto' : 'min-h-screen pt-14'} bg-black text-white flex flex-col`}
    >
      {/* Controlli superiori senza cornici né bottoni ingombranti */}
      <div className="flex items-center justify-between px-4 pt-2 pb-1">
        {!embedded ? (
          <PageHeader icon={<ShoppingBag className="w-4 h-4" />} title="Mercato Globale" className="p-0" />
        ) : (
          <span className="text-xs font-bold text-zinc-400">Market interno P2P &amp; Catalogo</span>
        )}
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={() => setShowPlansModal(true)}
            className="bg-transparent border-0 p-0 text-amber-300 hover:text-white font-bold text-xs cursor-pointer"
          >
            Piani
          </button>
          <button
            type="button"
            onClick={() => {
              setOrderTarget(null);
              setShowOrdersModal(true);
            }}
            className="bg-transparent border-0 p-0 text-[#00ff66] hover:text-white font-bold text-xs cursor-pointer"
          >
            Ordini
          </button>
          <button
            type="button"
            onClick={() => setShowWalletModal(true)}
            className="p-1 bg-transparent border-0 text-zinc-300 hover:text-white cursor-pointer"
            aria-label="Impostazioni Wallet"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>

      <PriceComparator
        listings={listings}
        internalMerchants={internalMerchants}
        embedded={embedded}
        onOpenTrackTrick={(q) => onVerifyListingPrice?.({ title: q } as HaveWantListing)}
      />

      {/* Barra sezioni senza bottoni né cornici (solo testo e underline attivo) */}
      <div className="px-4 py-1.5 flex items-center gap-5 overflow-x-auto no-scrollbar shrink-0">
        <button
          type="button"
          id="btn-market-tab-annunci"
          onClick={() => setActiveSection('ANNUNCI_P2P')}
          className={`bg-transparent border-0 p-0 pb-1 text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer border-b-2 ${
            activeSection === 'ANNUNCI_P2P' ? 'text-[#00ff66] border-[#00ff66]' : 'text-zinc-400 hover:text-white border-transparent'
          }`}
        >
          <Repeat className="w-3.5 h-3.5" />
          <span>Annunci ({filteredP2PListings.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('CATALOGO')}
          className={`bg-transparent border-0 p-0 pb-1 text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer border-b-2 ${
            activeSection === 'CATALOGO' ? 'text-[#00ff66] border-[#00ff66]' : 'text-zinc-400 hover:text-white border-transparent'
          }`}
        >
          <ShoppingBag className="w-3.5 h-3.5" />
          <span>Catalogo</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveSection('ANNUNCI_P2P');
            setIntentFilter('SCAMBIO');
          }}
          className={`bg-transparent border-0 p-0 pb-1 text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer border-b-2 ${
            activeSection === 'BARATTO' ? 'text-[#00ff66] border-[#00ff66]' : 'text-zinc-400 hover:text-white border-transparent'
          }`}
        >
          <Handshake className="w-3.5 h-3.5" />
          <span>Baratto</span>
        </button>
        <button
          type="button"
          id="btn-market-tab-comparator"
          onClick={() => setActiveSection('COMPARATOR')}
          className={`bg-transparent border-0 p-0 pb-1 text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer border-b-2 ${
            activeSection === 'COMPARATOR' ? 'text-[#00ff66] border-[#00ff66]' : 'text-zinc-400 hover:text-white border-transparent'
          }`}
        >
          <Scale className="w-3.5 h-3.5" />
          <span>Comparatore</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('LAVORO')}
          className={`bg-transparent border-0 p-0 pb-1 text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer border-b-2 ${
            activeSection === 'LAVORO' ? 'text-[#00ff66] border-[#00ff66]' : 'text-zinc-400 hover:text-white border-transparent'
          }`}
        >
          <Briefcase className="w-3.5 h-3.5" />
          <span>Lavoro</span>
        </button>
      </div>

      {activeSection === 'COMPARATOR' ? (
        <UniversalComparatorPanel
          listings={listings}
          internalMerchants={internalMerchants}
          initialQuery={searchQuery}
          countryCode={countryCode || 'IT'}
          userUid={auth?.currentUser?.uid || currentUser?.username || 'guest'}
          username={currentUser?.username}
          onSelectOrderTarget={(target) => {
            setShowOrdersModal(false);
            setOrderTarget(target);
          }}
          onOpenListing={(item) => setSelectedListingDetail(item)}
          onOpenTrackTrick={(q) => onVerifyListingPrice?.({ title: q } as HaveWantListing)}
        />
      ) : activeSection === 'ANNUNCI_P2P' ? (
        <div className="px-4 py-3 max-w-7xl mx-auto w-full space-y-3">
          <DisappearingAdBanner placement="market_p2p" onOpenRewardsHub={() => setShowOrdersModal(true)} />
          <TerritorialAdBanner
            onOpenRewardsHub={() => {
              if (onBack) onBack();
            }}
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-4 overflow-x-auto no-scrollbar">
              {([
                { id: 'ALL', label: 'Tutti' },
                { id: 'VENDO', label: 'VENDO' },
                { id: 'SCAMBIO', label: 'SCAMBIO' },
                { id: 'CERCO', label: 'CERCO' },
              ] as const).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  id={`btn-market-intent-${pill.id.toLowerCase()}`}
                  onClick={() => setIntentFilter(pill.id)}
                  className={`bg-transparent border-0 p-0 pb-0.5 text-xs font-black cursor-pointer border-b-2 ${
                    intentFilter === pill.id ? 'text-[#00ff66] border-[#00ff66]' : 'text-zinc-400 hover:text-white border-transparent'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => rotateCarousel(p2pCarouselRef, -1)}
                aria-label="Schede precedenti"
                className="p-1.5 bg-transparent border-0 text-zinc-300 hover:text-[#00ff66] cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => rotateCarousel(p2pCarouselRef, 1)}
                aria-label="Schede successive"
                className="p-1.5 bg-transparent border-0 text-zinc-300 hover:text-[#00ff66] cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="relative w-full bg-zinc-900/70 border-0">
            <Search className="w-4 h-4 text-[#00ff66] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Cerca annunci o città..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-8 py-2.5 bg-transparent border-0 text-white text-xs focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 bg-transparent border-0 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Layout fotografico P2P senza cornici: foto pura sopra, testo e spiegazione sotto */}
          {filteredP2PListings.length === 0 ? (
            <div className="p-8 text-center bg-zinc-900/40 text-xs text-zinc-400">
              Nessun annuncio trovato. Usa Pubblica per inserire un annuncio.
            </div>
          ) : (
            <div
              ref={p2pCarouselRef}
              data-no-swipe="true"
              className="flex gap-3.5 overflow-x-auto snap-x snap-mandatory pb-2 no-scrollbar"
            >
              {filteredP2PListings.map((item: any) => (
                <div
                  key={item.id}
                  className="w-60 sm:w-64 shrink-0 snap-start bg-zinc-900/55 border-0 overflow-hidden flex flex-col justify-between"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedListingDetail(item)}
                    className="h-40 w-full bg-zinc-900 overflow-hidden cursor-pointer border-0 p-0 text-left block"
                  >
                    {item.imageUrl || item.image ? (
                      <img
                        src={item.imageUrl || item.image}
                        alt={item.title}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-zinc-600">
                        <ShoppingBag className="w-8 h-8" />
                      </div>
                    )}
                  </button>

                  <div className="p-3 space-y-1.5 flex-1 flex flex-col justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-xs font-black text-white line-clamp-1">{item.title}</h4>
                        {(item.piPrice || item.price) ? (
                          <span className="font-mono font-black text-xs text-[#00ff66] shrink-0">
                            {item.piPrice ?? item.price} π
                          </span>
                        ) : null}
                      </div>
                      <p className="text-[11px] text-zinc-300 leading-snug line-clamp-2">
                        {item.description || item.have_description || item.want_description || `Annuncio diretto nella categoria ${item.category || 'P2P'}.`}
                      </p>
                    </div>

                    <div className="pt-1.5 flex items-center justify-between gap-2">
                      {onLocateListing ? (
                        <button
                          type="button"
                          onClick={() => onLocateListing(item)}
                          className="text-[11px] text-emerald-300 hover:text-[#00ff66] flex items-center gap-1 truncate bg-transparent border-0 p-0 cursor-pointer"
                          title="Mostra questo annuncio sulla Mappa 3D"
                        >
                          <MapPin className="w-3 h-3 text-[#00ff66] shrink-0" />
                          <span className="truncate">{item.city || 'Locale'}</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-zinc-400 flex items-center gap-1 truncate">
                          <MapPin className="w-3 h-3 text-[#00ff66] shrink-0" />
                          <span className="truncate">{item.city || 'Locale'}</span>
                        </span>
                      )}
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setSelectedListingDetail(item)}
                          className="px-2.5 py-1 bg-[#00ff66] hover:bg-[#00e65c] border-0 text-black text-[11px] font-black cursor-pointer"
                        >
                          Apri
                        </button>
                        {onReportAbuse && (
                          <button
                            type="button"
                            onClick={() => setReportTargetListing(item)}
                            className="p-1 bg-transparent border-0 text-zinc-400 hover:text-red-400 cursor-pointer"
                            aria-label="Segnala"
                          >
                            <Flag className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : activeSection === 'LAVORO' ? (
        <div className="px-2 sm:px-6 py-3 max-w-6xl mx-auto w-full">
          <BachecaLavoroP2P isOpen={true} currentUser={currentUser} />
        </div>
      ) : (
        <div className="px-4 py-3 max-w-7xl mx-auto w-full space-y-3">
          <DisappearingAdBanner placement="market_catalogo" onOpenRewardsHub={() => setShowOrdersModal(true)} />

          <div className="relative w-full bg-zinc-900/70 border-0">
            <Search className="w-4 h-4 text-[#00ff66] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Cerca prodotti..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-8 py-2.5 bg-transparent border-0 text-white text-xs focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 bg-transparent border-0 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-4 overflow-x-auto no-scrollbar">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`bg-transparent border-0 p-0 pb-0.5 text-xs font-bold shrink-0 cursor-pointer border-b-2 ${
                    selectedCategory === cat.id ? 'text-[#00ff66] border-[#00ff66]' : 'text-zinc-400 hover:text-white border-transparent'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => rotateCarousel(catalogCarouselRef, -1)}
                aria-label="Ruota indietro"
                className="p-1.5 bg-transparent border-0 text-zinc-300 hover:text-[#00ff66] cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => rotateCarousel(catalogCarouselRef, 1)}
                aria-label="Ruota avanti"
                className="p-1.5 bg-transparent border-0 text-zinc-300 hover:text-[#00ff66] cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Layout fotografico Catalogo senza cornici: foto pura sopra e testo + spiegazione sotto */}
          {products.length === 0 ? (
            <div className="p-8 text-center bg-zinc-900/40 text-xs text-zinc-400">
              Nessun prodotto trovato
            </div>
          ) : (
            <div
              ref={catalogCarouselRef}
              data-no-swipe="true"
              className="flex gap-3.5 overflow-x-auto snap-x snap-mandatory pb-2 no-scrollbar"
            >
              {products.map((item) => (
                <div
                  key={item.id}
                  className="w-56 sm:w-60 shrink-0 snap-start bg-zinc-900/55 border-0 overflow-hidden flex flex-col justify-between"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedProductDetail(item)}
                    className="h-40 w-full bg-zinc-900 overflow-hidden cursor-pointer border-0 p-0 text-left block"
                  >
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                      loading="lazy"
                    />
                  </button>

                  <div className="p-3 space-y-2 flex-1 flex flex-col justify-between">
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-black text-white line-clamp-1">{item.title}</span>
                        <span className="text-xs font-mono font-black text-[#00ff66] shrink-0">
                          {item.formattedPrice}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 leading-snug line-clamp-2">
                        {item.store || 'Partner catalogo'} · {item.category} · SKU {item.sku} · Ordine diretto in Pi nell&apos;app
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setShowOrdersModal(false);
                          setOrderTarget({
                            itemTitle: item.title,
                            sellerUsername: item.store || 'global_partner',
                            itemPricePi: item.pricePi,
                            defaultKmZeroPickup: false,
                            defaultShippingFeePi: 3.0,
                          });
                        }}
                        className="flex-1 py-1.5 bg-[#00ff66] hover:bg-[#00e65c] border-0 text-black font-black text-[11px] cursor-pointer"
                      >
                        Ordina
                      </button>
                      <a
                        href={toSafeExternalUrl(buildMonetizedProductUrl(item, walletConfig)) ?? undefined}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => {
                          e.preventDefault();
                          const safePartnerUrl = toSafeExternalUrl(buildMonetizedProductUrl(item, walletConfig));
                          if (!safePartnerUrl) return;
                          setPendingExternalTarget({
                            url: safePartnerUrl,
                            storeName: item.store || 'Store esterno',
                          });
                        }}
                        className="p-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white"
                        aria-label="Apri partner"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Dettaglio prodotto al tap sulla foto */}
      {selectedProductDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="w-full max-w-sm bg-zinc-950 border border-zinc-800 rounded-2xl p-4 space-y-3 text-white">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black truncate">{selectedProductDetail.title}</h3>
              <button
                type="button"
                onClick={() => setSelectedProductDetail(null)}
                className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={selectedProductDetail.imageUrl}
              alt={selectedProductDetail.title}
              className="w-full h-40 object-cover rounded-xl"
            />
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400">{selectedProductDetail.store}</span>
              <span className="font-mono font-black text-[#00ff66]">{selectedProductDetail.formattedPrice}</span>
            </div>
            <div className="text-[11px] font-mono text-zinc-400 space-y-0.5">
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
              className="w-full py-2.5 rounded-xl bg-[#00ff66] text-black font-black text-xs cursor-pointer"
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
                className="w-full py-2 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-300 font-black text-xs cursor-pointer"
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
          <div className="w-full max-w-md bg-zinc-950 border border-zinc-800 rounded-2xl p-5 text-white space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-[#00ff66]" />
                <h3 className="text-sm font-black">Pi Wallet Non-Custodial</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowWalletModal(false)}
                className="p-1 text-zinc-400 hover:text-white cursor-pointer"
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
                className="w-full p-2.5 rounded-xl bg-black border border-zinc-800 text-white font-mono text-xs"
                required
              />
              <input
                type="text"
                value={tempPartnerId}
                onChange={(e) => setTempPartnerId(e.target.value)}
                placeholder="Tag Partner"
                className="w-full p-2.5 rounded-xl bg-black border border-zinc-800 text-white font-mono text-xs"
                required
              />
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[#00ff66] text-black font-black cursor-pointer"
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
        onProposeBarter={() => {
          const target = selectedListingDetail;
          setSelectedListingDetail(null);
          if (target && onSelectListingForTrade) onSelectListingForTrade(target);
        }}
        onContactSeller={() => {
          const target = selectedListingDetail;
          setSelectedListingDetail(null);
          if (target && onOpenChatWithSeller) onOpenChatWithSeller(target);
          else if (target && onSelectListingForTrade) onSelectListingForTrade(target);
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
          <div className="w-full max-w-md bg-zinc-950 border border-zinc-800 rounded-2xl p-5 space-y-4 text-white">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-red-400 flex items-center gap-2">
                <Flag className="w-4 h-4" />
                <span>Segnala Annuncio</span>
              </h3>
              <button
                type="button"
                onClick={() => setReportTargetListing(null)}
                className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-300 line-clamp-2">{reportTargetListing.title}</p>
            <select
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value as AbuseReportPayload['reason'])}
              className="w-full p-2.5 rounded-xl bg-black border border-zinc-800 text-xs text-white"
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
              className="w-full p-2.5 rounded-xl bg-black border border-zinc-800 text-xs text-white"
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
              className="w-full py-2.5 rounded-xl bg-red-600 text-white text-xs font-black cursor-pointer"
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
          <div className="w-full max-w-md rounded-2xl bg-zinc-950 border border-zinc-800 p-5 text-white space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 flex items-center justify-center shrink-0">
                  <ExternalLink className="w-4 h-4" />
                </div>
                <div>
                  <h3 id="global-market-external-confirm-title" className="text-sm font-black text-white">
                    Stai uscendo da HAVE2WANT PLUS
                  </h3>
                  <p className="text-[11px] text-amber-300 font-semibold">
                    Store esterno: {pendingExternalTarget.storeName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingExternalTarget(null)}
                className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
                aria-label="Chiudi conferma"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed">
              Stai per aprire <strong className="text-white">{pendingExternalTarget.storeName}</strong> al di fuori di{' '}
              <strong className="text-white">HAVE2WANT PLUS</strong>. L&apos;eventuale acquisto avviene fuori
              dall&apos;app, direttamente sul sito terzo e alle condizioni del sito terzo.
            </p>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingExternalTarget(null)}
                className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-xs font-bold cursor-pointer"
              >
                Annulla
              </button>
              <a
                href={toSafeExternalUrl(pendingExternalTarget.url) ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setPendingExternalTarget(null)}
                className="px-4 py-2 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] text-black text-xs font-black inline-flex items-center gap-1.5"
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
