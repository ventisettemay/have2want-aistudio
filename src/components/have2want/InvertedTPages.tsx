// HAVE2WANT PLUS — T Rovesciata (Riorganizzazione Strutturale ⊥)
// Componenti di pagina compositi per l'asse orizzontale (Pubblicità, Defiance, Market Esterni)
// e overlay di navigazione spaziale ⊥.

import React, { useState, useRef, useMemo } from 'react';
import {
  Megaphone,
  Palette,
  Sparkles,
  Video,
  Globe,
  ExternalLink,
  Compass,
  Wallet,
  Settings,
  ShoppingBag,
  Star,
  Truck,
  Repeat,
  Scale,
  X,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { toast } from 'sonner';
import BusinessSponsorModal from './BusinessSponsorModal';
import CreativeStudio from './CreativeStudio';
import DefiancePulseHub from './DefiancePulseHub';
import VideoCreator from './VideoCreator';
import { ExternalListings } from './ExternalListings';
import { getMarketplaces } from '@/lib/externalMarketplaces';
import { getCountryRadar } from '@/lib/countryPortalsRadar';
import { WORLD_COUNTRIES } from '@/lib/worldAtlas';
import {
  GlobalProduct,
  searchGlobalProducts,
  getPartnerWalletConfig,
  savePartnerWalletConfig,
  buildMonetizedProductUrl,
  PartnerWalletConfig,
} from '@/lib/globalProductsCatalog';
import { calculateRealPiEquivalent } from '@/lib/piRealPriceService';
import { RealCategoryKey, RealSubcategoryKey } from '@/types';
import {
  VERTICAL_GLOBE_LEVELS,
  HOME_HORIZONTAL_INDEX,
  HorizontalPosition,
  VerticalGlobeLevel,
  isHomeHorizontalPosition,
  getHorizontalPageOrNull,
  getVerticalLevelDef,
  stepHorizontalPosition,
  clampVerticalLevel,
} from '@/lib/invertedTNavigation';

/* ============================================================================
   PAGINA 2: PUBBLICITÀ (Sponsorizza Vetrina / Pin · Creative Studio H2W)
   ============================================================================ */
export function PubblicitaPage({
  onAddSponsoredBusiness,
  h2wCommercialAds = [],
  onAddCommercialAd,
  currentLocation,
  currentUserId = 'current_user',
  initialSubTab = 'SPONSOR',
}: {
  onAddSponsoredBusiness: (biz: any) => void;
  h2wCommercialAds?: Array<{ id: string; title: string; mediaUrl: string; placement?: string }>;
  onAddCommercialAd: (ad: { id: string; title: string; mediaUrl: string; placement?: string }) => void;
  currentLocation?: { lat?: number | null; lng?: number | null; city?: string; region?: string; countryCode?: string };
  currentUserId?: string;
  initialSubTab?: 'SPONSOR' | 'STUDIO';
}) {
  const [subTab, setSubTab] = useState<'SPONSOR' | 'STUDIO'>(
    initialSubTab === 'STUDIO' ? 'STUDIO' : 'SPONSOR'
  );

  React.useEffect(() => {
    setSubTab(initialSubTab === 'STUDIO' ? 'STUDIO' : 'SPONSOR');
  }, [initialSubTab]);

  return (
    <div className="w-full h-full flex flex-col bg-zinc-950 text-white overflow-hidden">
      {/* Barra unica Pagina Pubblicità */}
      <div className="shrink-0 px-4 sm:px-6 py-2.5 bg-black/90 border-b border-amber-500/30 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Megaphone className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="text-xs sm:text-sm font-black uppercase tracking-wide text-amber-400">
            Pubblicità &amp; Grafica
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            id="btn-pubblicita-tab-sponsor"
            onClick={() => setSubTab('SPONSOR')}
            className={`px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer transition-all border ${
              subTab === 'SPONSOR'
                ? 'bg-[#ffd700] text-black border-[#ffd700]'
                : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:text-white'
            }`}
          >
            <Megaphone className="w-3.5 h-3.5" />
            <span>Sponsorizza Pin/Vetrina</span>
          </button>

          <button
            type="button"
            id="btn-pubblicita-tab-studio"
            onClick={() => setSubTab('STUDIO')}
            className={`px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer transition-all border ${
              subTab === 'STUDIO'
                ? 'bg-cyan-400 text-black border-cyan-300'
                : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:text-white'
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
            <span>Creative Studio H2W</span>
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-hidden relative">
        {subTab === 'SPONSOR' && (
          <BusinessSponsorModal
            isOpen={true}
            embedded={true}
            onClose={() => {}}
            onAddSponsoredBusiness={onAddSponsoredBusiness as unknown as () => void}
            onOpenCreativeStudio={() => setSubTab('STUDIO')}
            attachedCommercialBanner={(h2wCommercialAds[0] || null) as any}
            currentLocation={{
              lat: typeof currentLocation?.lat === 'number' ? currentLocation.lat : Number.NaN,
              lng: typeof currentLocation?.lng === 'number' ? currentLocation.lng : Number.NaN,
              city: currentLocation?.city || '',
              region: currentLocation?.region || '',
              countryCode: currentLocation?.countryCode || '',
            }}
          />
        )}

        {subTab === 'STUDIO' && (
          <CreativeStudio
            isOpen={true}
            embedded={true}
            onClose={() => setSubTab('SPONSOR')}
            currentUserId={currentUserId}
            onExport={(res) => {
              if (res?.dataUrl) {
                onAddCommercialAd({
                  id: 'cs_' + Date.now(),
                  title: 'Banner Pubblicità H2W',
                  mediaUrl: res.dataUrl,
                  placement: 'BANNER',
                });
                toast.success('🎨 Grafica Pubblicitaria H2W pronta! Collegala ora al tuo Pin o Vetrina su Have2Want.');
                setSubTab('SPONSOR');
              }
            }}
          />
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   PAGINA 3: DEFIANCE (Defiance Pulse Hub · Video Creator Studio)
   ============================================================================ */
export function DefiancePage({
  currentCountryCode = 'IT',
  defianceCreatorVideos = [],
  onAddCreatorVideo,
  currentUserId = 'current_user',
  username = '@creator_defiance',
  initialSubTab = 'HUB',
}: {
  currentCountryCode?: string;
  defianceCreatorVideos?: Array<any>;
  onAddCreatorVideo: (video: any) => void;
  currentUserId?: string;
  username?: string;
  initialSubTab?: 'HUB' | 'VIDEO_CREATOR';
}) {
  const [subTab, setSubTab] = useState<'HUB' | 'VIDEO_CREATOR'>(initialSubTab);

  React.useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  return (
    <div className="w-full h-full flex flex-col bg-zinc-950 text-white overflow-hidden">
      <div className="shrink-0 px-4 sm:px-6 py-2 bg-black/90 border-b border-rose-500/30 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Video className="w-4 h-4 text-rose-400 shrink-0" />
          <span className="text-xs sm:text-sm font-black uppercase tracking-wide text-rose-400">
            Defiance Pulse
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            id="btn-defiance-tab-hub"
            onClick={() => setSubTab('HUB')}
            className={`px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer transition-all border ${
              subTab === 'HUB'
                ? 'bg-rose-500 text-white border-rose-400'
                : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Defiance Pulse</span>
          </button>

          <button
            type="button"
            id="btn-defiance-tab-video"
            onClick={() => setSubTab('VIDEO_CREATOR')}
            className={`px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer transition-all border ${
              subTab === 'VIDEO_CREATOR'
                ? 'bg-pink-500 text-white border-pink-400'
                : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:text-white'
            }`}
          >
            <Video className="w-3.5 h-3.5" />
            <span>Video Creator</span>
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-hidden relative">
        {subTab === 'HUB' ? (
          <DefiancePulseHub
            isOpen={true}
            embedded={true}
            onClose={() => {}}
            currentCountryCode={currentCountryCode}
            initialSection="VIDEO"
            externalCreatorVideos={defianceCreatorVideos}
            onOpenVideoCreator={() => setSubTab('VIDEO_CREATOR')}
            onPublishCreatorPromo={(promo: any) => {
              if (promo?.mediaUrl) {
                onAddCreatorVideo({
                  id: promo.id,
                  title: promo.title,
                  mediaUrl: promo.mediaUrl,
                  creator: username || '@creator_defiance',
                });
              }
            }}
          />
        ) : (
          <VideoCreator
            isOpen={true}
            embedded={true}
            onClose={() => setSubTab('HUB')}
            currentUserId={currentUserId}
            onExport={(res) => {
              if (res?.blobUrl) {
                onAddCreatorVideo({
                  id: 'vc_' + Date.now(),
                  title: 'Video Creator Defiance',
                  mediaUrl: res.blobUrl,
                  creator: username || '@creator_defiance',
                  category: 'Video Creator & Musica',
                });
                toast.success('🎬 Video pubblicato in Defiance Pulse!');
                setSubTab('HUB');
              }
            }}
          />
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   PAGINA 7: MARKET ESTERNI (Catalogo Globale, eBay, Amazon, Portali Locali)
   ============================================================================ */
export function MarketEsterniPage({
  externalSearchQuery,
  onChangeSearchQuery,
  externalCountryCode,
  onChangeCountryCode,
  onCreateWantFromExternal,
  onOpenSupplyCompare,
}: {
  externalSearchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  externalCountryCode: string;
  onChangeCountryCode: (code: string) => void;
  onCreateWantFromExternal?: (listing: any) => void;
  onOpenSupplyCompare?: () => void;
}) {
  const activeCountryKey = (externalCountryCode || 'GLOBAL').toUpperCase();
  const quickMarketplaces = getMarketplaces(activeCountryKey);
  const countryRadar = getCountryRadar(activeCountryKey === 'GLOBAL' ? 'IT' : activeCountryKey);

  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedProduct, setSelectedProduct] = useState<GlobalProduct | null>(null);
  const [walletConfig, setWalletConfig] = useState<PartnerWalletConfig>(() => getPartnerWalletConfig());
  const [showWalletModal, setShowWalletModal] = useState(false);
  const [tempWalletAddress, setTempWalletAddress] = useState(walletConfig.payoutWalletAddress);
  const [tempPartnerId, setTempPartnerId] = useState(walletConfig.partnerTrackingId);

  const catalogCategories = [
    { id: 'ALL', label: 'Tutti' },
    { id: 'tecnologia', label: 'Tech' },
    { id: 'bricolage', label: 'Bricolage' },
    { id: 'mobilita', label: 'Mobilità' },
    { id: 'motori', label: 'Motori' },
    { id: 'moda', label: 'Moda' },
    { id: 'casa', label: 'Casa' },
  ];

  const externalCatalogProducts = useMemo(
    () => searchGlobalProducts(externalSearchQuery, selectedCategory),
    [externalSearchQuery, selectedCategory]
  );

  const handleSaveWalletConfig = (e: React.FormEvent) => {
    e.preventDefault();
    const updated: PartnerWalletConfig = {
      ...walletConfig,
      payoutWalletAddress: tempWalletAddress.trim() || walletConfig.payoutWalletAddress,
      partnerTrackingId: tempPartnerId.trim() || walletConfig.partnerTrackingId,
    };
    savePartnerWalletConfig(updated);
    setWalletConfig(updated);
    setShowWalletModal(false);
    toast.success('Configurazione Partner e Wallet Payout salvata');
  };

  const handleCreateWantFromProduct = (product: GlobalProduct) => {
    let catKey: RealCategoryKey = 'elettronica_informatica';
    let subKey: RealSubcategoryKey = 'telefonia_smartphone';

    if (product.category === 'bricolage') {
      catKey = 'attrezzi_lavoro';
      subKey = 'elettroutensili_professionali';
    } else if (product.category === 'mobilita' || product.category === 'motori') {
      catKey = 'auto_moto_veicoli';
      subKey = 'componenti_meccanici_ricambi';
    } else if (product.category === 'moda') {
      catKey = 'abbigliamento_accessori';
      subKey = 'vestiario_abiti';
    } else if (product.category === 'casa') {
      catKey = 'arredamento_casa';
      subKey = 'illuminazione_complementi';
    }

    const wantItem = {
      id: `want_${Date.now()}`,
      title: `CERCO: ${product.title}`,
      description: `Cerco questo prodotto o equivalente per scambio in Pi Coin su Marketplace Interno. Riferimento: ${product.formattedPrice}.`,
      have_description: 'Proposta baratto o accordo in Pi Coin.',
      want_description: product.title,
      category: catKey,
      subcategory: subKey,
      intent: 'ACQUISTO_CERCO',
      action_type: 'acquisto_cerco',
      originType: 'REAL_P2P',
      isExternal: false,
      piPrice: calculateRealPiEquivalent(product.priceEur, 'EUR').piAmount,
      imageUrl: product.imageUrl,
      images: [product.imageUrl],
      created_at: new Date().toISOString(),
      city: activeCountryKey === 'GLOBAL' ? '' : activeCountryKey,
    };

    onCreateWantFromExternal?.(wantItem);
    toast.success(`Richiesta "CERCO" inviata al Marketplace Interno`);
  };

  return (
    <div className="w-full h-full overflow-y-auto bg-zinc-950 text-white p-4 sm:p-6">
      <div className="max-w-6xl mx-auto space-y-5 pb-28">
        {/* Header Market Esterni */}
        <div className="p-4 sm:p-5 rounded-3xl bg-black border border-orange-500/40 shadow-2xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-orange-500/20 border border-orange-400/50 flex items-center justify-center text-orange-300 shrink-0">
                <ShoppingBag className="w-5 h-5" />
              </div>
              <h2 className="text-base sm:text-lg font-black text-white">
                Market Esterni &amp; Portali Globali
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onOpenSupplyCompare && (
                <button
                  type="button"
                  onClick={onOpenSupplyCompare}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-teal-500/15 hover:bg-teal-500/25 border border-teal-500/40 text-teal-200 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Scale className="w-3.5 h-3.5" />
                  <span>Confronta offerte</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowWalletModal(true)}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-amber-300 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                title="Imposta Wallet Partner"
              >
                <Wallet className="w-3.5 h-3.5 text-amber-400" />
                <span className="font-mono">
                  {walletConfig.payoutWalletAddress
                    ? `${walletConfig.payoutWalletAddress.slice(0, 6)}...${walletConfig.payoutWalletAddress.slice(-4)}`
                    : 'Imposta Partner'}
                </span>
                <Settings className="w-3.5 h-3.5 text-zinc-400" />
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={externalSearchQuery}
              onChange={(e) => onChangeSearchQuery(e.target.value)}
              placeholder="Cerca su Amazon, eBay, AliExpress..."
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-sm text-white placeholder-zinc-400 focus:outline-none focus:border-orange-400"
            />
            <select
              value={externalCountryCode}
              onChange={(e) => onChangeCountryCode(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-bold text-white focus:outline-none focus:border-orange-400 sm:max-w-[220px]"
            >
              <option value="GLOBAL">Globale</option>
              {WORLD_COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.flag} {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Link diretti ai Marketplace del Paese selezionato */}
          {quickMarketplaces.length > 0 && (
            <div className="pt-1 flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold text-zinc-300 mr-1 flex items-center gap-1">
                <Globe className="w-3.5 h-3.5 text-orange-400" />
                <span>Portali ({activeCountryKey}):</span>
              </span>
              {quickMarketplaces.slice(0, 6).map((mp) => {
                const searchUrl = mp.url.replace(
                  '{query}',
                  encodeURIComponent((externalSearchQuery || 'offerte').trim())
                );
                return (
                  <a
                    key={mp.id}
                    href={searchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-200 hover:text-white border border-zinc-700 hover:border-orange-400 text-xs font-bold flex items-center gap-1 transition-all"
                  >
                    <span>{mp.flag || '🌐'}</span>
                    <span>{mp.name}</span>
                    <ExternalLink className="w-3 h-3 text-orange-400" />
                  </a>
                );
              })}
            </div>
          )}

          <ExternalListings
            country={externalCountryCode}
            query={externalSearchQuery || 'offerte'}
          />
        </div>

        {/* Catalogo Prodotti Esteri Partner con Foto (Stile Vinted) */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-black text-white">
              Catalogo Store Esteri ({externalCatalogProducts.length})
            </h3>
            <div className="flex flex-wrap items-center gap-1.5">
              {catalogCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer border transition-all ${
                    selectedCategory === cat.id
                      ? 'bg-orange-400 text-black border-orange-300'
                      : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:text-white'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
            {externalCatalogProducts.map((item) => {
              const piEquiv = calculateRealPiEquivalent(item.priceEur, 'EUR');

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedProduct(item)}
                  className="group text-left rounded-2xl overflow-hidden bg-black hover:opacity-95 transition-all cursor-pointer flex flex-col"
                >
                  <div className="relative aspect-[4/5] w-full rounded-2xl overflow-hidden bg-zinc-900">
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      loading="lazy"
                    />
                  </div>
                  <div className="px-1 pt-2 pb-1 flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-white truncate">{item.title}</span>
                    <span className="font-black font-mono text-orange-300 shrink-0">
                      {item.formattedPrice} · {piEquiv.formattedPi}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scheda Dettaglio Prodotto Esterno (solo cliccando la foto) */}
        {selectedProduct && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
            <div className="w-full max-w-lg rounded-3xl bg-zinc-950 border border-zinc-800 overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
              <div className="relative aspect-[4/3] w-full bg-zinc-900 shrink-0">
                <img
                  src={selectedProduct.imageUrl}
                  alt={selectedProduct.title}
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => setSelectedProduct(null)}
                  className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/80 text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-4 overflow-y-auto">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-black uppercase text-orange-400">
                      {selectedProduct.store}
                    </span>
                    <h4 className="text-lg font-black text-white">{selectedProduct.title}</h4>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-base font-black text-white">{selectedProduct.formattedPrice}</div>
                    <div className="text-xs font-mono text-amber-300">
                      ~ {calculateRealPiEquivalent(selectedProduct.priceEur, 'EUR').formattedPi}
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span className="flex items-center gap-1">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                    {selectedProduct.rating} ({selectedProduct.reviewsCount})
                  </span>
                  <span className="flex items-center gap-1">
                    <Truck className="w-3.5 h-3.5 text-emerald-400" />
                    {selectedProduct.shipping}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                  <a
                    href={buildMonetizedProductUrl(selectedProduct, walletConfig)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-2.5 px-3 rounded-xl bg-orange-400 hover:bg-orange-300 text-black font-black text-xs flex items-center justify-center gap-1.5"
                  >
                    <ShoppingBag className="w-3.5 h-3.5" />
                    <span>Apri su {selectedProduct.store}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  {onCreateWantFromExternal && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = selectedProduct;
                        setSelectedProduct(null);
                        handleCreateWantFromProduct(target);
                      }}
                      className="py-2.5 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-amber-300 border border-zinc-800 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Repeat className="w-3.5 h-3.5" />
                      <span>Cerco in Baratto H2W</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Radar Culturale Compatto */}
        {countryRadar && (
          <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-white">
              {countryRadar.flag} Portali Locali · {countryRadar.countryName}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {countryRadar.mainExchangePortals.map((portal) => (
                <span
                  key={portal.name}
                  className="px-2.5 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-[11px] font-bold text-orange-300"
                >
                  {portal.name}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {showWalletModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="w-full max-w-md bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden p-6 text-white space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-900 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-400/20 text-amber-400 flex items-center justify-center">
                  <Wallet className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-white">Configurazione Partner Esterni</h3>
                  <p className="text-[11px] text-zinc-400">Indirizzo payout e tracking affiliate</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowWalletModal(false)}
                className="p-1 rounded-lg text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveWalletConfig} className="space-y-4 text-xs">
              <div className="space-y-1.5">
                <label className="font-bold text-zinc-200 block text-[11px]">
                  Indirizzo Pubblico Pi Wallet (Non-custodial / Pi Network)
                </label>
                <input
                  type="text"
                  value={tempWalletAddress}
                  onChange={(e) => setTempWalletAddress(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-black border border-zinc-800 text-white font-mono text-xs focus:border-amber-400 focus:outline-none"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-zinc-200 block text-[11px]">
                  Codice Partner Affiliate / Tracking Tag
                </label>
                <input
                  type="text"
                  value={tempPartnerId}
                  onChange={(e) => setTempPartnerId(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-black border border-zinc-800 text-white font-mono text-xs focus:border-amber-400 focus:outline-none"
                  required
                />
              </div>

              <div className="pt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowWalletModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-bold cursor-pointer"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-black cursor-pointer"
                >
                  Salva Configurazione
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   OVERLAY & GESTURE NAVIGATORE ⊥ (OPZIONE 1: HOME CENTRALE + 11 LATERALI MOD 11)
   ============================================================================ */
export function InvertedTNavigatorOverlay({
  horizontalIndex,
  verticalLevel,
  onHorizontalChange,
  onVerticalChange,
  geoLabel = 'Mondo Intero',
  isClassicMode = false,
}: {
  horizontalIndex: HorizontalPosition;
  verticalLevel: VerticalGlobeLevel;
  onHorizontalChange: (nextIdx: HorizontalPosition) => void;
  onVerticalChange: (nextLvl: VerticalGlobeLevel) => void;
  geoLabel?: string;
  isClassicMode?: boolean;
}) {
  const isHome = isHomeHorizontalPosition(horizontalIndex);
  const currentPage = getHorizontalPageOrNull(horizontalIndex);
  const currentVert = getVerticalLevelDef(verticalLevel);

  const vTouchStartRef = useRef<{ x: number; y: number } | null>(null);

  const handleVerticalHandleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches?.[0];
    if (t) vTouchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const edgeTouchRef = useRef<{ x: number; y: number } | null>(null);
  const onEdgeTouchStart = (e: React.TouchEvent) => {
    const t = e.touches?.[0];
    if (t) edgeTouchRef.current = { x: t.clientX, y: t.clientY };
  };
  const onEdgeTouchEnd = (e: React.TouchEvent) => {
    const start = edgeTouchRef.current;
    edgeTouchRef.current = null;
    const t = e.changedTouches?.[0];
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    if (Math.abs(dx) >= 140) {
      const step: 1 | -1 = dx < 0 ? 1 : -1;
      onHorizontalChange(stepHorizontalPosition(horizontalIndex, step));
    }
  };

  return (
    <>
      {!isClassicMode && (
        <div
          id="inverted-t-edge-left"
          onTouchStart={onEdgeTouchStart}
          onTouchEnd={onEdgeTouchEnd}
          aria-hidden="true"
          className="absolute left-0 top-1/2 -translate-y-1/2 h-40 w-4 z-20 opacity-0 select-none"
        />
      )}

      {!isClassicMode && (
        <div
          id="inverted-t-edge-right"
          onTouchStart={onEdgeTouchStart}
          onTouchEnd={onEdgeTouchEnd}
          aria-hidden="true"
          className="absolute right-0 top-1/2 -translate-y-1/2 h-40 w-4 z-20 opacity-0 select-none"
        />
      )}

      <div
        id="inverted-t-hud"
        onTouchStart={handleVerticalHandleTouchStart}
        onTouchEnd={(e) => {
          const start = vTouchStartRef.current;
          vTouchStartRef.current = null;
          const t = e.changedTouches?.[0];
          if (!start || !t) return;
          const dy = t.clientY - start.y;
          const dx = t.clientX - start.x;
          if (isHome && Math.abs(dy) >= 140 && Math.abs(dy) >= Math.abs(dx)) {
            onVerticalChange(clampVerticalLevel(verticalLevel + (dy < 0 ? 1 : -1)));
          } else if (Math.abs(dx) >= 140 && Math.abs(dx) > Math.abs(dy)) {
            onHorizontalChange(stepHorizontalPosition(horizontalIndex, dx < 0 ? 1 : -1));
          }
        }}
        className="absolute bottom-2 left-1/2 -translate-x-1/2 z-30 pointer-events-auto flex items-center gap-1.5 px-2 py-1 rounded-full bg-black/90 backdrop-blur-md border border-zinc-700 shadow-2xl text-xs max-w-[calc(100vw-1rem)]"
      >
        <button
          type="button"
          id="btn-t-prev-sector"
          onClick={() => onHorizontalChange(stepHorizontalPosition(horizontalIndex, -1))}
          className="p-1.5 rounded-full bg-zinc-900 hover:bg-zinc-800 text-zinc-200 hover:text-white cursor-pointer transition-colors shrink-0"
          title="Sezione precedente"
          aria-label="Sezione precedente"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          id="btn-t-home-reset"
          onClick={() => {
            if (!isHome) {
              onHorizontalChange(HOME_HORIZONTAL_INDEX);
            } else if (verticalLevel !== 0) {
              onVerticalChange(0);
            }
          }}
          className="flex items-center gap-1.5 px-2 py-0.5 text-white font-bold cursor-pointer hover:text-[#00ff66] transition-colors whitespace-nowrap"
          title={isHome ? 'Globo 3D' : currentPage?.label || 'Torna al Globo'}
        >
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: isHome ? currentVert.accentColor : (currentPage?.accentColor || '#00ff66') }}
          />
          <span>
            {isHome ? currentVert.shortLabel : currentPage?.shortLabel || ''}
          </span>
        </button>

        {isHome && (
          <div className="flex items-center gap-1 pl-1.5 border-l border-zinc-800" aria-label="Livelli verticali Globo">
            {VERTICAL_GLOBE_LEVELS.map((lvl) => {
              const active = verticalLevel === lvl.level;
              return (
                <button
                  key={lvl.level}
                  type="button"
                  id={`btn-t-level-${lvl.level}`}
                  onClick={() => onVerticalChange(lvl.level)}
                  title={lvl.label}
                  className={`px-2 py-0.5 rounded-full text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                    active ? 'text-black' : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 hover:text-white'
                  }`}
                  style={active ? { backgroundColor: lvl.accentColor } : undefined}
                >
                  {lvl.shortLabel}
                </button>
              );
            })}
          </div>
        )}

        {isHome && geoLabel && geoLabel !== 'Territorio non selezionato' && (
          <span className="hidden lg:inline-flex items-center gap-1 text-xs text-zinc-300 pl-1.5 border-l border-zinc-800 max-w-[140px] truncate">
            <Compass className="w-3.5 h-3.5 text-[#00ff66] shrink-0" />
            <span className="truncate">{geoLabel}</span>
          </span>
        )}

        <button
          type="button"
          id="btn-t-next-sector"
          onClick={() => onHorizontalChange(stepHorizontalPosition(horizontalIndex, 1))}
          className="p-1.5 rounded-full bg-zinc-900 hover:bg-zinc-800 text-zinc-200 hover:text-white cursor-pointer transition-colors shrink-0"
          title="Sezione successiva"
          aria-label="Sezione successiva"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </>
  );
}
