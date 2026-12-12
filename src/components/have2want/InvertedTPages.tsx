// HAVE2WANT PLUS — T Rovesciata (Riorganizzazione Strutturale ⊥)
// Componenti di pagina compositi per l'asse orizzontale (Pubblicità, Defiance, Market Esterni)
// e overlay di navigazione spaziale ⊥ privo di barra pulsanti a scorrimento.

import React, { useState, useRef } from 'react';
import {
  Megaphone,
  Palette,
  Zap,
  Sparkles,
  Video,
  Globe,
  ExternalLink,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Compass,
} from 'lucide-react';
import { toast } from 'sonner';
import BusinessSponsorModal from './BusinessSponsorModal';
import CreativeStudio from './CreativeStudio';
import AdRewardHub from './AdRewardHub';
import DefiancePulseHub from './DefiancePulseHub';
import VideoCreator from './VideoCreator';
import { ExternalListings } from './ExternalListings';
import { getMarketplaces } from '@/lib/externalMarketplaces';
import { GLOBAL_PORTALS_RADAR } from '@/lib/countryPortalsRadar';
import { WORLD_COUNTRIES } from '@/lib/worldAtlas';
import {
  HORIZONTAL_PAGES,
  VERTICAL_GLOBE_LEVELS,
  HOME_HORIZONTAL_INDEX,
  VerticalGlobeLevel,
  getHorizontalPage,
  getVerticalLevelDef,
  clampHorizontalIndex,
  clampVerticalLevel,
  SWIPE_THRESHOLD_PX,
} from '@/lib/invertedTNavigation';

/* ============================================================================
   PAGINA 2: PUBBLICITÀ (Sponsorizza Vetrina / Pin · Creative Studio · Pi Ads)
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
  initialSubTab?: 'SPONSOR' | 'STUDIO' | 'PI_ADS';
}) {
  const [subTab, setSubTab] = useState<'SPONSOR' | 'STUDIO' | 'PI_ADS'>(initialSubTab);

  React.useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  return (
    <div className="w-full h-full flex flex-col bg-zinc-950 text-white overflow-hidden">
      {/* Selettore interno alla Pagina Pubblicità */}
      <div className="shrink-0 px-4 sm:px-6 py-2.5 bg-black/90 border-b border-amber-500/30 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-lg">📣</span>
          <div>
            <div className="text-[10px] font-black uppercase tracking-widest text-amber-400">
              CANALE PUBBLICITÀ &amp; CREATIVITÀ H2W
            </div>
            <div className="text-xs font-bold text-zinc-300">
              Sponsorizza Negozi, Crea Banner o Guadagna Crediti Pi Ads
            </div>
          </div>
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

          <button
            type="button"
            id="btn-pubblicita-tab-piads"
            onClick={() => setSubTab('PI_ADS')}
            className={`px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer transition-all border ${
              subTab === 'PI_ADS'
                ? 'bg-[#00ff66] text-black border-[#00ff66]'
                : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:text-white'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Pi Ads SDK</span>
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

        {subTab === 'PI_ADS' && (
          <div className="w-full h-full overflow-y-auto p-4 sm:p-8 flex items-start justify-center bg-zinc-950">
            <div className="w-full max-w-lg space-y-4">
              <AdRewardHub />
            </div>
          </div>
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
          <span className="text-lg">🎵</span>
          <span className="text-xs font-black uppercase tracking-wider text-rose-400">
            DEFIANCE PULSE NETWORK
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
            initialSection={defianceCreatorVideos.length > 0 ? 'VIDEO' : 'CREATOR'}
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
   PAGINA 7: MARKET ESTERNI (eBay, Amazon, Portali Locali & Radar Globale)
   ============================================================================ */
export function MarketEsterniPage({
  externalSearchQuery,
  onChangeSearchQuery,
  externalCountryCode,
  onChangeCountryCode,
}: {
  externalSearchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  externalCountryCode: string;
  onChangeCountryCode: (code: string) => void;
}) {
  const activeCountryKey = (externalCountryCode || 'GLOBAL').toUpperCase();
  const quickMarketplaces = getMarketplaces(activeCountryKey);
  const countryRadar = GLOBAL_PORTALS_RADAR[activeCountryKey] || GLOBAL_PORTALS_RADAR.IT;

  return (
    <div className="w-full h-full overflow-y-auto bg-zinc-950 text-white p-4 sm:p-6">
      <div className="max-w-4xl mx-auto space-y-5 pb-16">
        {/* Header Market Esterni */}
        <div className="p-4 sm:p-5 rounded-3xl bg-black border border-orange-500/40 shadow-2xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-orange-500/20 border border-orange-400/50 flex items-center justify-center text-2xl">
                🛒
              </div>
              <div>
                <div className="text-[10px] font-black uppercase tracking-widest text-orange-400">
                  GATEWAY-RELAIS · MARKETPLACE ESTERNI
                </div>
                <h2 className="text-base sm:text-lg font-black text-white">
                  Ricerca su eBay, Amazon &amp; Store Esteri
                </h2>
              </div>
            </div>

            <span className="text-[10px] font-black px-2.5 py-1 rounded-full bg-emerald-950/80 text-[#00ff66] border border-emerald-500/40 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Solo Pi Coin (π · Zero Fiat)</span>
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={externalSearchQuery}
              onChange={(e) => onChangeSearchQuery(e.target.value)}
              placeholder="Cerca prodotti esteri su Amazon, eBay..."
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-orange-400"
            />
            <select
              value={externalCountryCode}
              onChange={(e) => onChangeCountryCode(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-bold text-white focus:outline-none focus:border-orange-400 sm:max-w-[220px]"
            >
              <option value="GLOBAL">🌐 Globale</option>
              {WORLD_COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.flag} {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Link diretti ai Marketplace del Paese selezionato */}
          {quickMarketplaces.length > 0 && (
            <div className="pt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-zinc-400 mr-1 flex items-center gap-1">
                <Globe className="w-3.5 h-3.5 text-orange-400" />
                <span>Portali diretti ({activeCountryKey}):</span>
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
                    className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-200 hover:text-white border border-zinc-700 hover:border-orange-400 text-[11px] font-bold flex items-center gap-1 transition-all"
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

        {/* Radar Culturale Portali Locali */}
        {countryRadar && (
          <div className="p-4 sm:p-5 rounded-3xl bg-zinc-900/70 border border-zinc-800 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="text-xl">{countryRadar.flag}</span>
                <div>
                  <div className="text-xs font-black text-white">
                    Radar Scambi Locali · {countryRadar.countryName} ({countryRadar.nativeName})
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    Keyword tipica: <span className="text-orange-300 font-mono">{countryRadar.dominantSearchKeyword}</span>
                  </div>
                </div>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-zinc-400">
                Piattaforme di scambio del territorio
              </span>
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed">
              {countryRadar.culturalTradingHabit}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {countryRadar.mainExchangePortals.map((portal) => (
                <div
                  key={portal.name}
                  className="p-3 rounded-xl bg-zinc-950/90 border border-zinc-800 flex flex-col gap-1"
                >
                  <div className="text-xs font-black text-orange-300">{portal.name}</div>
                  <div className="text-[11px] text-zinc-400">{portal.description}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   OVERLAY & GESTURE NAVIGATORE ⊥ (ZERO BARRA SATELLITI — SOLO SWIPE & BUSSOLA ⊥)
   ============================================================================ */
export function InvertedTNavigatorOverlay({
  horizontalIndex,
  verticalLevel,
  onHorizontalChange,
  onVerticalChange,
  geoLabel = 'Mondo Intero',
  isClassicMode = false,
}: {
  horizontalIndex: number;
  verticalLevel: VerticalGlobeLevel;
  onHorizontalChange: (nextIdx: number) => void;
  onVerticalChange: (nextLvl: VerticalGlobeLevel) => void;
  geoLabel?: string;
  isClassicMode?: boolean;
}) {
  const currentPage = getHorizontalPage(horizontalIndex);
  const currentVert = getVerticalLevelDef(verticalLevel);
  const isHome = horizontalIndex === HOME_HORIZONTAL_INDEX;

  // Vertical swipe tracking dedicated to top/bottom bands & HUD strip (safe over 3D/MapLibre)
  const vTouchStartRef = useRef<{ x: number; y: number } | null>(null);

  const handleVerticalHandleTouchStart = (e: React.TouchEvent) => {
    e.stopPropagation();
    const t = e.touches?.[0];
    if (t) vTouchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleVerticalBandTouchEnd = (e: React.TouchEvent) => {
    e.stopPropagation();
    const start = vTouchStartRef.current;
    vTouchStartRef.current = null;
    const t = e.changedTouches?.[0];
    if (!start || !t) return;
    const dy = t.clientY - start.y;
    const dx = t.clientX - start.x;
    if (isHome && Math.abs(dy) >= SWIPE_THRESHOLD_PX && Math.abs(dy) >= Math.abs(dx)) {
      onVerticalChange(clampVerticalLevel(verticalLevel + (dy < 0 ? 1 : -1)));
    } else if (Math.abs(dx) >= SWIPE_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy)) {
      onHorizontalChange(clampHorizontalIndex(horizontalIndex + (dx < 0 ? 1 : -1)));
    }
  };

  // Horizontal edge swipe strips (work smoothly even over WebGL / MapLibre canvases without blocking sphere orbit)
  const edgeTouchRef = useRef<{ x: number; y: number } | null>(null);
  const onEdgeTouchStart = (e: React.TouchEvent) => {
    e.stopPropagation();
    const t = e.touches?.[0];
    if (t) edgeTouchRef.current = { x: t.clientX, y: t.clientY };
  };
  const onEdgeTouchEnd = (e: React.TouchEvent) => {
    e.stopPropagation();
    const start = edgeTouchRef.current;
    edgeTouchRef.current = null;
    const t = e.changedTouches?.[0];
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) >= SWIPE_THRESHOLD_PX && Math.abs(dx) >= Math.abs(dy)) {
      const step = dx < 0 ? 1 : -1;
      onHorizontalChange(clampHorizontalIndex(horizontalIndex + step));
    }
  };

  const prevPage = horizontalIndex > 0 ? getHorizontalPage(horizontalIndex - 1) : null;
  const nextPage = horizontalIndex < HORIZONTAL_PAGES.length - 1 ? getHorizontalPage(horizontalIndex + 1) : null;

  return (
    <>
      {/* Fascia superiore trasparente in HOME: swipe verticale 1 dito (UP/DOWN) tra L+0, L+1, L+2, L+3 senza ruotare il 3D */}
      {!isClassicMode && isHome && (
        <div
          id="inverted-t-band-top"
          data-swipe-zone="top-vertical"
          onTouchStart={handleVerticalHandleTouchStart}
          onTouchEnd={handleVerticalBandTouchEnd}
          className={
            verticalLevel <= 1
              ? 'absolute top-0 left-9 right-16 h-14 z-15 pointer-events-auto touch-none'
              : 'absolute top-12 left-9 right-16 h-7 z-15 pointer-events-auto touch-none'
          }
          title="Fascia superiore: scorri su o giù con 1 dito per cambiare livello 3D"
        />
      )}

      {/* Fascia inferiore trasparente in HOME: swipe verticale 1 dito (UP/DOWN) intorno alla barra HUD senza ruotare il 3D */}
      {!isClassicMode && isHome && (
        <div
          id="inverted-t-band-bottom"
          data-swipe-zone="bottom-vertical"
          onTouchStart={handleVerticalHandleTouchStart}
          onTouchEnd={handleVerticalBandTouchEnd}
          className="absolute bottom-0 left-9 right-9 h-14 z-20 pointer-events-auto touch-none"
          title="Fascia inferiore: scorri su o giù con 1 dito per cambiare livello 3D"
        />
      )}

      {/* Bordo sinistro: swipe orizzontale 1 dito (0 <-> 10) sopra i canvas 3D e le pagine */}
      {!isClassicMode && (
        <div
          id="inverted-t-edge-left"
          data-swipe-zone="left-horizontal"
          onTouchStart={onEdgeTouchStart}
          onTouchEnd={onEdgeTouchEnd}
          onClick={() => prevPage && onHorizontalChange(horizontalIndex - 1)}
          title={prevPage ? `Scorri a sinistra: ${prevPage.label}` : 'Bordo sinistro'}
          className={`absolute left-0 top-14 bottom-16 w-8 z-20 flex items-center justify-start transition-opacity select-none touch-none ${
            prevPage ? 'opacity-45 hover:opacity-95 cursor-pointer' : 'opacity-0 pointer-events-auto'
          }`}
        >
          {prevPage && (
            <div className="w-6 h-12 rounded-r-xl bg-black/80 border border-l-0 border-zinc-700/80 flex items-center justify-center text-zinc-200 hover:text-[#00ff66] shadow-lg">
              <ChevronLeft className="w-4 h-4" />
            </div>
          )}
        </div>
      )}

      {/* Bordo destro: swipe orizzontale 1 dito (0 <-> 10) sopra i canvas 3D e le pagine */}
      {!isClassicMode && (
        <div
          id="inverted-t-edge-right"
          data-swipe-zone="right-horizontal"
          onTouchStart={onEdgeTouchStart}
          onTouchEnd={onEdgeTouchEnd}
          onClick={() => nextPage && onHorizontalChange(horizontalIndex + 1)}
          title={nextPage ? `Scorri a destra: ${nextPage.label}` : 'Bordo destro'}
          className={`absolute right-0 top-36 bottom-16 w-8 z-20 flex items-center justify-end transition-opacity select-none touch-none ${
            nextPage ? 'opacity-45 hover:opacity-95 cursor-pointer' : 'opacity-0 pointer-events-auto'
          }`}
        >
          {nextPage && (
            <div className="w-6 h-12 rounded-l-xl bg-black/80 border border-r-0 border-zinc-700/80 flex items-center justify-center text-zinc-200 hover:text-[#00ff66] shadow-lg">
              <ChevronRight className="w-4 h-4" />
            </div>
          )}
        </div>
      )}

      {/* Indicatore Spaziale Compatto ⊥ + Maniglie Swipe Verticale (solo stato e bussola, zero barra pulsanti) */}
      <div
        id="inverted-t-hud"
        onTouchStart={handleVerticalHandleTouchStart}
        onTouchEnd={handleVerticalBandTouchEnd}
        className="absolute bottom-1.5 left-1/2 -translate-x-1/2 z-30 pointer-events-auto touch-none flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-black/85 backdrop-blur-md border border-zinc-800/90 shadow-2xl text-[11px]"
      >
        {/* Freccia pagina sinistra */}
        <button
          type="button"
          id="btn-t-prev-page"
          disabled={!prevPage}
          onClick={() => prevPage && onHorizontalChange(prevPage.index)}
          className="p-1 rounded-full text-zinc-400 hover:text-white disabled:opacity-25 cursor-pointer disabled:cursor-default"
          title={prevPage ? `← ${prevPage.label}` : 'Inizio (Soccorso)'}
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>

        {/* Pillola posizione corrente */}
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
          className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-zinc-900/90 border border-zinc-700/80 text-white font-black cursor-pointer hover:border-[#00ff66]/70 transition-colors"
          title={isHome ? 'HOME · Tocca per Livello 0 (Globo 3D)' : 'Torna al centro (HOME · Indice 5)'}
        >
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: isHome ? currentVert.accentColor : currentPage.accentColor }}
          />
          <span className="whitespace-nowrap">
            {isHome ? currentVert.shortLabel : currentPage.label}
          </span>
          <span className="text-[9px] font-mono text-zinc-400">
            {isHome ? `L+${verticalLevel}` : `${horizontalIndex}/10`}
          </span>
        </button>

        {/* Indicatori Verticali (solo in HOME o indicazione rapida 4 livelli Globo) */}
        {isHome && (
          <div className="flex items-center gap-1 pl-1 border-l border-zinc-800">
            <button
              type="button"
              id="btn-t-vert-down"
              disabled={verticalLevel <= 0}
              onClick={() => onVerticalChange(clampVerticalLevel(verticalLevel - 1))}
              className="p-0.5 rounded text-zinc-400 hover:text-[#00ff66] disabled:opacity-25 cursor-pointer disabled:cursor-default"
              title="Livello inferiore"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            <div className="flex items-center gap-1" aria-label="Livelli verticali Globo">
              {VERTICAL_GLOBE_LEVELS.map((lvl) => {
                const active = verticalLevel === lvl.level;
                return (
                  <button
                    key={lvl.level}
                    type="button"
                    id={`btn-t-level-${lvl.level}`}
                    onClick={() => onVerticalChange(lvl.level)}
                    title={`Livello +${lvl.level}: ${lvl.label}`}
                    className={`rounded-full transition-all cursor-pointer ${
                      active ? 'w-3.5 h-2' : 'w-2 h-2 bg-zinc-700 hover:bg-zinc-500'
                    }`}
                    style={active ? { backgroundColor: lvl.accentColor } : undefined}
                  />
                );
              })}
            </div>

            <button
              type="button"
              id="btn-t-vert-up"
              disabled={verticalLevel >= 3}
              onClick={() => onVerticalChange(clampVerticalLevel(verticalLevel + 1))}
              className="p-0.5 rounded text-zinc-400 hover:text-[#00ff66] disabled:opacity-25 cursor-pointer disabled:cursor-default"
              title="Livello superiore"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Contesto geografico sintetico */}
        {isHome && geoLabel && geoLabel !== 'Territorio non selezionato' && (
          <span className="hidden md:inline-flex items-center gap-1 text-[10px] text-zinc-400 pl-1 border-l border-zinc-800 max-w-[120px] truncate">
            <Compass className="w-3 h-3 text-[#00ff66] shrink-0" />
            <span className="truncate">{geoLabel}</span>
          </span>
        )}

        {/* Freccia pagina destra */}
        <button
          type="button"
          id="btn-t-next-page"
          disabled={!nextPage}
          onClick={() => nextPage && onHorizontalChange(nextPage.index)}
          className="p-1 rounded-full text-zinc-400 hover:text-white disabled:opacity-25 cursor-pointer disabled:cursor-default"
          title={nextPage ? `${nextPage.label} →` : 'Fine (Profilo)'}
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </>
  );
}
