// HAVE2WANT PLUS — T Rovesciata (Riorganizzazione Strutturale ⊥)
// Pagine orizzontali (Pubblicità, Defiance, Market Esterni), livello Meteo drill-down,
// e overlay navigatore ⊥ con menu verticale sinistro monospace e swipe confinato all'ultimo 20%.

import React, { useState, useRef } from 'react';
import {
  Megaphone,
  Palette,
  Sparkles,
  Video,
  Globe,
  ExternalLink,
  ArrowLeft,
} from 'lucide-react';
import { toast } from 'sonner';
import BusinessSponsorModal from './BusinessSponsorModal';
import CreativeStudio from './CreativeStudio';
import DefiancePulseHub from './DefiancePulseHub';
import VideoCreator from './VideoCreator';
import MeteoMapView from './MeteoMapView';
import PageHeader from './PageHeader';
import { ExternalListings } from './ExternalListings';
import { getMarketplaces } from '@/lib/externalMarketplaces';
import { WORLD_COUNTRIES } from '@/lib/worldAtlas';
import {
  HOME_HORIZONTAL_INDEX,
  VERTICAL_GLOBE_LEVELS,
  VerticalGlobeLevel,
  wrapHorizontalIndex,
  wrapVerticalLevel,
  SWIPE_THRESHOLD_PX,
} from '@/lib/invertedTNavigation';

/* ============================================================================
   PAGINA 2: PUBBLICITÀ (Schermata iniziale scura 2 scelte: Crea creatività | Promuovi attività)
   ============================================================================ */
export function PubblicitaPage({
  onAddSponsoredBusiness,
  h2wCommercialAds = [],
  onAddCommercialAd,
  currentLocation,
  currentUserId = 'current_user',
  initialSubTab = 'HOME',
}: {
  onAddSponsoredBusiness: (biz: any) => void;
  h2wCommercialAds?: Array<{ id: string; title: string; mediaUrl: string; placement?: string }>;
  onAddCommercialAd: (ad: { id: string; title: string; mediaUrl: string; placement?: string }) => void;
  currentLocation?: { lat?: number | null; lng?: number | null; city?: string; region?: string; countryCode?: string };
  currentUserId?: string;
  initialSubTab?: 'HOME' | 'SPONSOR' | 'STUDIO';
}) {
  const [selectedFlow, setSelectedFlow] = useState<'HOME' | 'SPONSOR' | 'STUDIO'>(initialSubTab);

  React.useEffect(() => {
    setSelectedFlow(initialSubTab);
  }, [initialSubTab]);

  return (
    <div className="w-full h-full flex flex-col bg-zinc-950 text-white overflow-hidden">
      <div className="flex items-center justify-between pr-4 border-b border-zinc-900 shrink-0">
        <PageHeader icon={<Megaphone className="w-4 h-4" />} title="Pubblicità" />
        {selectedFlow !== 'HOME' && (
          <button
            type="button"
            onClick={() => setSelectedFlow('HOME')}
            className="px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-xs font-bold text-zinc-300 flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Indietro</span>
          </button>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-hidden relative">
        {selectedFlow === 'HOME' && (
          <div className="w-full h-full flex items-center justify-center p-6 bg-zinc-950">
            <div className="w-full max-w-md grid grid-cols-1 gap-3">
              <button
                type="button"
                id="btn-pubblicita-tab-studio"
                onClick={() => setSelectedFlow('STUDIO')}
                className="p-5 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-[#00ff66] text-left flex items-center gap-4 cursor-pointer transition-all"
              >
                <div className="w-11 h-11 rounded-2xl bg-[#00ff66]/15 text-[#00ff66] flex items-center justify-center shrink-0">
                  <Palette className="w-5 h-5" />
                </div>
                <span className="text-sm font-black text-white">Crea creatività</span>
              </button>

              <button
                type="button"
                id="btn-pubblicita-tab-sponsor"
                onClick={() => setSelectedFlow('SPONSOR')}
                className="p-5 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-[#00ff66] text-left flex items-center gap-4 cursor-pointer transition-all"
              >
                <div className="w-11 h-11 rounded-2xl bg-amber-400/15 text-amber-300 flex items-center justify-center shrink-0">
                  <Megaphone className="w-5 h-5" />
                </div>
                <span className="text-sm font-black text-white">Promuovi attività</span>
              </button>
            </div>
          </div>
        )}

        {selectedFlow === 'SPONSOR' && (
          <BusinessSponsorModal
            isOpen={selectedFlow === 'SPONSOR'}
            embedded={true}
            onClose={() => setSelectedFlow('HOME')}
            onAddSponsoredBusiness={onAddSponsoredBusiness as unknown as () => void}
            onOpenCreativeStudio={() => setSelectedFlow('STUDIO')}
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

        {selectedFlow === 'STUDIO' && (
          <CreativeStudio
            isOpen={selectedFlow === 'STUDIO'}
            embedded={true}
            onClose={() => setSelectedFlow('HOME')}
            currentUserId={currentUserId}
            currentCity={currentLocation?.city || ''}
            onExport={(res) => {
              if (res?.dataUrl) {
                onAddCommercialAd({
                  id: 'cs_' + Date.now(),
                  title: 'Creatività H2W',
                  mediaUrl: res.dataUrl,
                  placement: 'BANNER',
                });
                toast.success('Creatività pronta!');
                setSelectedFlow('SPONSOR');
              }
            }}
          />
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   PAGINA 3: DEFIANCE (Defiance Pulse Hub + Video Creator AI)
   ============================================================================ */
export function DefiancePage({
  currentCountryCode = 'GLOBAL',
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
      <div className="shrink-0 px-4 py-2 bg-zinc-950 border-b border-zinc-900 flex items-center justify-between gap-2">
        <PageHeader icon={<Sparkles className="w-4 h-4" />} title="Defiance" className="p-0" />

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            id="btn-defiance-tab-hub"
            onClick={() => setSubTab('HUB')}
            className={`px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer ${
              subTab === 'HUB' ? 'bg-rose-500 text-white' : 'bg-zinc-900 text-zinc-300'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Pulse</span>
          </button>

          <button
            type="button"
            id="btn-defiance-tab-video"
            onClick={() => setSubTab('VIDEO_CREATOR')}
            className={`px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer ${
              subTab === 'VIDEO_CREATOR' ? 'bg-rose-500 text-white' : 'bg-zinc-900 text-zinc-300'
            }`}
          >
            <Video className="w-3.5 h-3.5" />
            <span>Video AI</span>
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-hidden relative">
        {subTab === 'HUB' ? (
          <DefiancePulseHub
            isOpen={subTab === 'HUB'}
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
            isOpen={subTab === 'VIDEO_CREATOR'}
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
                  category: 'Video',
                });
                toast.success('Video pubblicato in Defiance Pulse!');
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
   PAGINA 7: MARKET ESTERNI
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

  return (
    <div className="w-full h-full overflow-y-auto bg-zinc-950 text-white p-4 sm:p-6">
      <div className="max-w-4xl mx-auto space-y-4 pb-16">
        <PageHeader icon={<Globe className="w-4 h-4" />} title="Market Esterni" className="px-0" />

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={externalSearchQuery}
            onChange={(e) => onChangeSearchQuery(e.target.value)}
            placeholder="Cerca prodotti..."
            className="flex-1 px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs sm:text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-[#00ff66]"
          />
          <select
            value={externalCountryCode}
            onChange={(e) => onChangeCountryCode(e.target.value)}
            className="px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-bold text-white focus:outline-none focus:border-[#00ff66] sm:max-w-[200px]"
          >
            <option value="GLOBAL">Globale</option>
            {WORLD_COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.flag} {c.name}
              </option>
            ))}
          </select>
        </div>

        {quickMarketplaces.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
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
                  className="px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[11px] font-bold flex items-center gap-1 shrink-0"
                >
                  <span>{mp.flag || '🌐'}</span>
                  <span>{mp.name}</span>
                  <ExternalLink className="w-3 h-3 text-[#00ff66]" />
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
    </div>
  );
}

/* ============================================================================
   LIVELLO +3: METEO (Stato reale weatherEffectsEnabled + onToggleWeatherEffects)
   ============================================================================ */
export function MeteoLevel({
  place,
  country,
  listings = [],
  businesses = [],
  weatherEffectsEnabled: controlledEffectsEnabled,
  onToggleWeatherEffects: controlledToggleEffects,
  onOpenCountrySelector,
  onSelectListing,
  onSelectBusiness,
  onBackToGlobe,
}: {
  place?: any;
  country?: any;
  listings?: any[];
  businesses?: any[];
  weatherEffectsEnabled?: boolean;
  onToggleWeatherEffects?: (nextEnabled: boolean) => void;
  onOpenCountrySelector?: () => void;
  onSelectListing?: (item: any) => void;
  onSelectBusiness?: (biz: any) => void;
  onBackToGlobe?: () => void;
}) {
  const [internalEffectsEnabled, setInternalEffectsEnabled] = useState(true);
  const weatherEffectsEnabled =
    typeof controlledEffectsEnabled === 'boolean'
      ? controlledEffectsEnabled
      : internalEffectsEnabled;

  const handleToggleWeatherEffects = (nextVal?: boolean) => {
    const resolved = typeof nextVal === 'boolean' ? nextVal : !weatherEffectsEnabled;
    if (typeof controlledToggleEffects === 'function') {
      controlledToggleEffects(resolved);
    } else {
      setInternalEffectsEnabled(resolved);
    }
  };

  return (
    <MeteoMapView
      place={place}
      country={country}
      listings={listings}
      businesses={businesses}
      weatherEffectsEnabled={weatherEffectsEnabled}
      onToggleWeatherEffects={handleToggleWeatherEffects}
      onOpenCountrySelector={onOpenCountrySelector}
      onSelectListing={onSelectListing}
      onSelectBusiness={onSelectBusiness}
      onBackToGlobe={onBackToGlobe}
    />
  );
}

/* ============================================================================
   OVERLAY & GESTURE NAVIGATORE ⊥
   - Menu verticale sinistro cliccabile (font monospace, pallini colorati, barra verde #22c55e lampeggiante)
   - Rimosse strip invisibili laterali w-8
   - Swipe orizzontale (48px) confinato all'ultimo 20% inferiore (clientY > window.innerHeight * 0.80)
   ============================================================================ */
export function InvertedTNavigatorOverlay({
  horizontalIndex,
  verticalLevel,
  onHorizontalChange,
  onVerticalChange,
}: {
  horizontalIndex: number;
  verticalLevel: VerticalGlobeLevel;
  onHorizontalChange: (nextIdx: number) => void;
  onVerticalChange: (nextLvl: VerticalGlobeLevel) => void;
  geoLabel?: string;
}) {
  const isHome = horizontalIndex === HOME_HORIZONTAL_INDEX;

  const vStartRef = useRef<{ x: number; y: number } | null>(null);
  const vPointerStartRef = useRef<{ x: number; y: number } | null>(null);

  const isInBottom20Percent = (clientY: number) => {
    const vh = typeof window !== 'undefined' && window.innerHeight ? window.innerHeight : 844;
    return clientY > vh * 0.80;
  };

  const handleVerticalBandTouchStart = (e: React.TouchEvent) => {
    e.stopPropagation();
    const t = e.touches?.[0];
    if (t) vStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleVerticalBandTouchEnd = (e: React.TouchEvent) => {
    e.stopPropagation();
    const start = vStartRef.current;
    vStartRef.current = null;
    const t = e.changedTouches?.[0];
    if (!start || !t) return;
    const dy = t.clientY - start.y;
    const dx = t.clientX - start.x;
    if (isHome && Math.abs(dy) >= SWIPE_THRESHOLD_PX && Math.abs(dy) >= Math.abs(dx)) {
      onVerticalChange(wrapVerticalLevel(verticalLevel + (dy < 0 ? 1 : -1)));
    } else if (
      isInBottom20Percent(start.y) &&
      Math.abs(dx) >= SWIPE_THRESHOLD_PX &&
      Math.abs(dx) > Math.abs(dy)
    ) {
      onHorizontalChange(wrapHorizontalIndex(horizontalIndex + (dx < 0 ? 1 : -1)));
    }
  };

  const handleVerticalBandPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') return;
    vPointerStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleVerticalBandPointerUp = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') return;
    const start = vPointerStartRef.current;
    vPointerStartRef.current = null;
    if (!start) return;
    const dy = e.clientY - start.y;
    const dx = e.clientX - start.x;
    if (isHome && Math.abs(dy) >= SWIPE_THRESHOLD_PX && Math.abs(dy) >= Math.abs(dx)) {
      onVerticalChange(wrapVerticalLevel(verticalLevel + (dy < 0 ? 1 : -1)));
    } else if (
      isInBottom20Percent(start.y) &&
      Math.abs(dx) >= SWIPE_THRESHOLD_PX &&
      Math.abs(dx) > Math.abs(dy)
    ) {
      onHorizontalChange(wrapHorizontalIndex(horizontalIndex + (dx < 0 ? 1 : -1)));
    }
  };

  return (
    <>
      {/* Fascia superiore in HOME: swipe verticale 1 dito (UP/DOWN) */}
      {isHome && (
        <div
          id="inverted-t-band-top"
          data-swipe-zone="top-vertical"
          onTouchStart={handleVerticalBandTouchStart}
          onTouchEnd={handleVerticalBandTouchEnd}
          onPointerDown={handleVerticalBandPointerDown}
          onPointerUp={handleVerticalBandPointerUp}
          className={
            verticalLevel <= 1
              ? 'absolute top-0 left-9 right-16 h-14 z-15 pointer-events-auto touch-none'
              : 'absolute top-12 left-9 right-16 h-7 z-15 pointer-events-auto touch-none'
          }
          title="Scorri su o giù per cambiare livello 3D"
        />
      )}

      {/* Fascia inferiore in HOME: swipe verticale (UP/DOWN) e orizzontale nell'ultimo 20% */}
      {isHome && (
        <div
          id="inverted-t-band-bottom"
          data-swipe-zone="bottom-20-swipe"
          onTouchStart={handleVerticalBandTouchStart}
          onTouchEnd={handleVerticalBandTouchEnd}
          onPointerDown={handleVerticalBandPointerDown}
          onPointerUp={handleVerticalBandPointerUp}
          className="absolute bottom-0 left-10 right-10 h-10 z-20 pointer-events-auto touch-none"
          title="Scorri orizzontalmente per le pagine o su/giù per i livelli 3D"
        />
      )}

      {/* Menu verticale cliccabile lato sinistro (font monospace compatto, pallini colorati, barra verde #22c55e lampeggiante) */}
      {isHome && (
        <nav
          id="inverted-t-vertical-rail"
          aria-label="Livelli verticali da HOME"
          className="absolute left-2 top-28 z-25 pointer-events-auto flex flex-col items-start gap-1.5 select-none font-mono"
        >
          {[...VERTICAL_GLOBE_LEVELS].reverse().map((lvl) => {
            const active = verticalLevel === lvl.level;
            const shortText =
              lvl.level === 3
                ? 'Meteo'
                : lvl.level === 2
                ? 'Map'
                : lvl.level === 1
                ? 'Geo'
                : 'Globo';
            return (
              <button
                key={lvl.level}
                type="button"
                id={`btn-left-vert-${lvl.level}`}
                onClick={() => onVerticalChange(lvl.level)}
                title={`${lvl.label} (Livello +${lvl.level})`}
                className="group flex items-center gap-1.5 px-1.5 py-0.5 rounded bg-black/45 hover:bg-black/75 text-left cursor-pointer transition-colors"
              >
                <span
                  className={`w-1 h-3.5 rounded-full shrink-0 ${
                    active ? 'bg-[#22c55e] animate-pulse' : 'bg-transparent'
                  }`}
                />
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: lvl.accentColor }}
                />
                <span
                  className={`text-[11px] font-mono leading-none tracking-tight ${
                    active ? 'text-white font-bold' : 'text-zinc-300/80'
                  }`}
                >
                  {shortText}
                </span>
              </button>
            );
          })}
        </nav>
      )}
    </>
  );
}
