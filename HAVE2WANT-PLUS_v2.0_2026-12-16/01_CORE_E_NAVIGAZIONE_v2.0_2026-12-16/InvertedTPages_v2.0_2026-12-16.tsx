// HAVE2WANT PLUS — T Rovesciata (Riorganizzazione Strutturale ⊥)
// Pagine orizzontali (Pubblicità, Defiance, Market Esterni), livello Meteo drill-down,
// e overlay navigatore ⊥ con menu verticale sinistro monospace e swipe confinato all'ultimo 20%.

import React, { useState, useRef } from 'react';
import {
  Megaphone,
  Palette,
  Video,
  ExternalLink,
  ArrowLeft,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import BusinessSponsorModal from './BusinessSponsorModal';
import CreativeStudio from './CreativeStudio';
import DefiancePulseHub from './DefiancePulseHub';
import VideoCreator from './VideoCreator';
import MeteoMapView from './MeteoMapView';
import DisappearingAdBanner from './DisappearingAdBanner';
import { TerritorialAdBanner } from './TerritorialAdBanner';
import { ExternalListings } from './ExternalListings';
import { getMarketplaces } from '@/lib/externalMarketplaces';
import { toSafeExternalUrl } from '@/lib/urlSafety';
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
      {selectedFlow !== 'HOME' && (
        <div className="flex items-center justify-end px-4 py-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setSelectedFlow('HOME')}
            className="bg-transparent border-0 p-0 text-xs font-bold text-zinc-300 hover:text-[#00ff66] flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Indietro</span>
          </button>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-hidden relative">
        {selectedFlow === 'HOME' && (
          <div className="w-full h-full overflow-y-auto overscroll-y-contain touch-pan-y flex flex-col items-center p-5 bg-zinc-950">
            <div className="w-full my-auto flex flex-col items-center space-y-5">
              <div className="w-full max-w-2xl">
                <TerritorialAdBanner />
              </div>
              <div className="w-full max-w-2xl">
                <DisappearingAdBanner placement="pubblicita_page" />
              </div>
              <div className="w-full max-w-md grid grid-cols-1 gap-4">
                <button
                  type="button"
                  id="btn-pubblicita-tab-studio"
                  onClick={() => setSelectedFlow('STUDIO')}
                  className="p-4 bg-zinc-900/70 hover:bg-zinc-900 border-0 text-left flex items-center gap-4 cursor-pointer transition-all"
                >
                  <div className="w-11 h-11 rounded-full bg-[#00ff66]/15 text-[#00ff66] flex items-center justify-center shrink-0">
                    <Palette className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-sm font-black text-white block">Crea creatività</span>
                    <span className="text-xs text-zinc-400">Prepara locandine e grafiche per campagne</span>
                  </div>
                </button>

                <button
                  type="button"
                  id="btn-pubblicita-tab-sponsor"
                  onClick={() => setSelectedFlow('SPONSOR')}
                  className="p-4 bg-zinc-900/70 hover:bg-zinc-900 border-0 text-left flex items-center gap-4 cursor-pointer transition-all"
                >
                  <div className="w-11 h-11 rounded-full bg-amber-400/15 text-amber-300 flex items-center justify-center shrink-0">
                    <Megaphone className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-sm font-black text-white block">Promuovi attività</span>
                    <span className="text-xs text-zinc-400">Banner a comparsa, scomparsa e spazi fissi</span>
                  </div>
                </button>
              </div>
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
                const validLat =
                  typeof currentLocation?.lat === 'number' && Number.isFinite(currentLocation.lat) && currentLocation.lat !== 0
                    ? currentLocation.lat
                    : undefined;
                const validLng =
                  typeof currentLocation?.lng === 'number' && Number.isFinite(currentLocation.lng) && currentLocation.lng !== 0
                    ? currentLocation.lng
                    : undefined;
                onAddCommercialAd({
                  id: 'cs_' + Date.now(),
                  title: 'Creatività H2W',
                  mediaUrl: res.dataUrl,
                  placement: 'BANNER',
                  ...(validLat !== undefined && validLng !== undefined ? { lat: validLat, lng: validLng } : {}),
                  ...(currentLocation?.city ? { city: currentLocation.city } : {}),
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
   PAGINA 3: DEFIANCEPULSE (DefiancePulse Hub + Video Creator AI)
   ============================================================================ */
export function DefiancePage({
  currentCountryCode = 'GLOBAL',
  currentLocation,
  defianceCreatorVideos = [],
  onAddCreatorVideo,
  currentUserId = 'current_user',
  username = '@creator_defiance',
  initialSubTab = 'HUB',
  focusedVideoId = null,
  focusedVideoTrigger = 0,
  onLocateVideoOnMap,
  onVerifyVideoPrice,
  onOpenCreatorChat,
}: {
  currentCountryCode?: string;
  currentLocation?: { lat?: number | null; lng?: number | null; city?: string };
  defianceCreatorVideos?: Array<any>;
  onAddCreatorVideo: (video: any) => void;
  currentUserId?: string;
  username?: string;
  initialSubTab?: 'HUB' | 'VIDEO_CREATOR';
  focusedVideoId?: string | null;
  focusedVideoTrigger?: number;
  onLocateVideoOnMap?: (video: any) => void;
  onVerifyVideoPrice?: (video: any) => void;
  onOpenCreatorChat?: (video: any) => void;
}) {
  const [subTab, setSubTab] = useState<'HUB' | 'VIDEO_CREATOR'>(initialSubTab);

  React.useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  return (
    <div className="w-full h-full flex flex-col bg-black text-white overflow-hidden">
      {subTab === 'VIDEO_CREATOR' && (
        <div className="shrink-0 px-4 pt-16 pb-2 bg-zinc-950 flex items-center justify-between gap-4">
          <button
            type="button"
            id="btn-defiance-tab-hub"
            onClick={() => setSubTab('HUB')}
            className="bg-transparent border-0 p-0 text-xs font-black text-zinc-300 hover:text-rose-400 flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Torna a DefiancePulse Video</span>
          </button>

          <span className="text-xs font-black text-rose-400 flex items-center gap-1">
            <Video className="w-3.5 h-3.5" />
            <span>Video AI</span>
          </span>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-hidden relative">
        {subTab === 'HUB' ? (
          <DefiancePulseHub
            isOpen={subTab === 'HUB'}
            embedded={true}
            onClose={() => {}}
            currentCountryCode={currentCountryCode}
            initialSection="VIDEO"
            externalCreatorVideos={defianceCreatorVideos}
            currentLocation={currentLocation}
            focusedVideoId={focusedVideoId}
            focusedVideoTrigger={focusedVideoTrigger}
            onLocateVideoOnMap={onLocateVideoOnMap}
            onVerifyVideoPrice={onVerifyVideoPrice}
            onOpenCreatorChat={onOpenCreatorChat}
            onOpenVideoCreator={() => setSubTab('VIDEO_CREATOR')}
            onPublishCreatorPromo={(promo: any) => {
              if (promo?.mediaUrl || promo?.title) {
                onAddCreatorVideo({
                  id: promo.id,
                  title: promo.title,
                  mediaUrl: promo.mediaUrl || '',
                  creator: username || '@creator_defiance',
                  ...(typeof promo.lat === 'number' && typeof promo.lng === 'number'
                    ? { lat: promo.lat, lng: promo.lng }
                    : {}),
                  ...(promo.city ? { city: promo.city } : {}),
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

const EXTERNAL_QUICK_PHOTOS = [
  'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?w=600&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1472851294608-062f824d29cc?w=600&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1607082348824-0a96f2a4b9da?w=600&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1563013544-824ae1b704d3?w=600&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=600&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1586880244406-556ebe35f282?w=600&auto=format&fit=crop&q=80',
];

/* ============================================================================
   PAGINA 9: MARKET ESTERNI (Layout fotografico senza cornici + testo sotto foto)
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
  const [externalCategoryMode, setExternalCategoryMode] = useState<
    'ALL' | 'USATO' | 'NUOVO' | 'CARD_RICARICHE'
  >('ALL');
  const [pendingExternalTarget, setPendingExternalTarget] = useState<{
    url: string;
    storeName: string;
  } | null>(null);
  const activeCountryKey = (externalCountryCode || 'GLOBAL').toUpperCase();
  const quickMarketplaces = getMarketplaces(activeCountryKey);
  const defaultQueryForMode =
    externalCategoryMode === 'USATO'
      ? 'usato'
      : externalCategoryMode === 'NUOVO'
        ? 'nuovo'
        : externalCategoryMode === 'CARD_RICARICHE'
          ? 'gift card ricarica'
          : 'offerte';
  const effectiveQuery = (externalSearchQuery || '').trim() || defaultQueryForMode;

  return (
    <div className="w-full h-full overflow-y-auto overscroll-y-contain touch-pan-y bg-[#09090B] text-white p-4 sm:p-6">
      <div className="max-w-4xl mx-auto space-y-5 pb-16">
        <DisappearingAdBanner placement="market_esterni" />

        {/* Selettore categorie con palette e identità distinte (Usato, Nuovo, Card & Ricariche) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {(
            [
              {
                id: 'ALL' as const,
                label: 'Tutti',
                sub: 'Store globali',
                activeClass: 'bg-zinc-800 border-zinc-400 text-white',
                idleClass: 'bg-zinc-900/70 border-zinc-800 text-zinc-300 hover:bg-zinc-900',
              },
              {
                id: 'USATO' as const,
                label: 'Usato',
                sub: 'Terracotta · Affiliazioni',
                activeClass: 'bg-gradient-to-br from-[#4A1C17] to-[#4A3214] border-amber-400 text-amber-50',
                idleClass: 'bg-[#180F0C] border-[#4A3214]/70 text-amber-200/85 hover:border-amber-500/60',
              },
              {
                id: 'NUOVO' as const,
                label: 'Nuovo',
                sub: 'Smeraldo · Store',
                activeClass: 'bg-gradient-to-br from-[#143622] to-[#0F2942] border-cyan-400 text-white',
                idleClass: 'bg-[#0D1A18] border-[#143622] text-emerald-200/85 hover:border-cyan-500/50',
              },
              {
                id: 'CARD_RICARICHE' as const,
                label: 'Card & Ricariche',
                sub: 'Indaco · Digitali',
                activeClass: 'bg-gradient-to-br from-[#3B0D36] to-[#1E1B4B] border-violet-400 text-white',
                idleClass: 'bg-[#141028] border-indigo-500/45 text-violet-200/85 hover:border-violet-400/70',
              },
            ]
          ).map((item) => {
            const isActive = externalCategoryMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setExternalCategoryMode(item.id)}
                className={`p-3 border text-left transition-all cursor-pointer ${
                  item.id === 'CARD_RICARICHE' ? 'rounded-2xl' : 'rounded-lg'
                } ${isActive ? item.activeClass : item.idleClass}`}
              >
                <div className="text-xs font-black leading-tight">{item.label}</div>
                <div className="text-[10px] opacity-80 mt-0.5 truncate">{item.sub}</div>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={externalSearchQuery}
            onChange={(e) => onChangeSearchQuery(e.target.value)}
            placeholder={
              externalCategoryMode === 'USATO'
                ? 'Cerca articoli usati sui siti esterni...'
                : externalCategoryMode === 'NUOVO'
                  ? 'Cerca prodotti nuovi sui siti esterni...'
                  : externalCategoryMode === 'CARD_RICARICHE'
                    ? 'Cerca card ricaricabili o ricariche...'
                    : 'Cerca prodotti...'
            }
            className="flex-1 px-3.5 py-2.5 bg-zinc-900 border-0 text-xs sm:text-sm text-white placeholder-zinc-500 focus:outline-none"
          />
          <select
            value={externalCountryCode}
            onChange={(e) => onChangeCountryCode(e.target.value)}
            className="px-3.5 py-2.5 bg-zinc-900 border-0 text-xs font-bold text-white focus:outline-none sm:max-w-[200px]"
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
          <div
            className={
              externalCategoryMode === 'USATO'
                ? 'grid grid-cols-1 sm:grid-cols-2 gap-3'
                : externalCategoryMode === 'CARD_RICARICHE'
                  ? 'grid grid-cols-1 sm:grid-cols-2 gap-3'
                  : 'grid grid-cols-2 sm:grid-cols-3 gap-3'
            }
          >
            {quickMarketplaces.slice(0, 6).map((mp, idx) => {
              const rawSearchUrl = mp.url.replace(
                '{query}',
                encodeURIComponent(effectiveQuery)
              );
              const searchUrl = toSafeExternalUrl(rawSearchUrl);
              const photoUrl = EXTERNAL_QUICK_PHOTOS[idx % EXTERNAL_QUICK_PHOTOS.length];

              if (externalCategoryMode === 'CARD_RICARICHE') {
                return (
                  <a
                    key={mp.id}
                    href={searchUrl ?? undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => {
                      e.preventDefault();
                      if (!searchUrl) return;
                      setPendingExternalTarget({
                        url: searchUrl,
                        storeName: mp.name || 'Marketplace esterno',
                      });
                    }}
                    className="rounded-2xl bg-gradient-to-br from-[#3B0D36] via-[#1E1B4B] to-[#0E0B1A] hover:brightness-110 border border-indigo-500/45 p-4 flex flex-col justify-between gap-3 cursor-pointer transition-all"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold uppercase tracking-widest text-violet-300">
                          {mp.flag || '🌐'} Pass &amp; Ricariche Partner
                        </div>
                        <div className="text-sm font-black text-white truncate mt-0.5">{mp.name}</div>
                      </div>
                      <ExternalLink className="w-4 h-4 text-sky-300 shrink-0" />
                    </div>
                    <p className="text-[11px] text-indigo-100/80 leading-snug line-clamp-2">
                      {mp.description}
                    </p>
                  </a>
                );
              }

              if (externalCategoryMode === 'USATO') {
                return (
                  <a
                    key={mp.id}
                    href={searchUrl ?? undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => {
                      e.preventDefault();
                      if (!searchUrl) return;
                      setPendingExternalTarget({
                        url: searchUrl,
                        storeName: mp.name || 'Marketplace esterno',
                      });
                    }}
                    className="bg-[#180F0C] hover:bg-[#241510] border border-[#4A3214] overflow-hidden flex flex-row cursor-pointer transition-colors"
                  >
                    <div className="w-24 sm:w-28 h-24 sm:h-28 shrink-0 overflow-hidden bg-[#4A1C17]">
                      <img
                        src={photoUrl}
                        alt={mp.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                    </div>
                    <div className="p-3 flex-1 min-w-0 flex flex-col justify-between">
                      <div className="flex items-center justify-between gap-1 text-xs font-black text-amber-50">
                        <span className="truncate">
                          {mp.flag || '🌐'} {mp.name}
                        </span>
                        <ExternalLink className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      </div>
                      <p className="text-[11px] text-amber-100/75 leading-snug line-clamp-2">
                        {mp.description}
                      </p>
                    </div>
                  </a>
                );
              }

              const isNuovoBento = externalCategoryMode === 'NUOVO';
              return (
                <a
                  key={mp.id}
                  href={searchUrl ?? undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    e.preventDefault();
                    if (!searchUrl) return;
                    setPendingExternalTarget({
                      url: searchUrl,
                      storeName: mp.name || 'Marketplace esterno',
                    });
                  }}
                  className={`${
                    isNuovoBento
                      ? `bg-[#0D1A18] hover:bg-[#112622] border border-[#143622] ${idx === 0 ? 'sm:col-span-2' : ''}`
                      : 'bg-zinc-900/70 hover:bg-zinc-900 border-0'
                  } overflow-hidden flex flex-col cursor-pointer transition-colors`}
                >
                  <div className={`w-full h-24 sm:h-28 overflow-hidden ${isNuovoBento ? 'bg-[#0F2942]' : 'bg-zinc-900'}`}>
                    <img
                      src={photoUrl}
                      alt={mp.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                      loading="lazy"
                    />
                  </div>
                  <div className="p-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-1 text-xs font-black text-white">
                      <span className="truncate">
                        {mp.flag || '🌐'} {mp.name}
                      </span>
                      <ExternalLink className={`w-3 h-3 shrink-0 ${isNuovoBento ? 'text-cyan-300' : 'text-[#00ff66]'}`} />
                    </div>
                    <p className={`text-[11px] leading-snug line-clamp-2 ${isNuovoBento ? 'text-emerald-100/75' : 'text-zinc-400'}`}>
                      {mp.description}
                    </p>
                  </div>
                </a>
              );
            })}
          </div>
        )}

        <ExternalListings
          country={externalCountryCode}
          query={effectiveQuery}
          mode={externalCategoryMode}
        />
      </div>

      {pendingExternalTarget && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="market-esterni-confirm-title"
        >
          <div className="w-full max-w-md bg-zinc-950 p-5 text-white space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="market-esterni-confirm-title" className="text-sm font-black text-white">
                  Stai uscendo da HAVE2WANT PLUS
                </h3>
                <p className="text-[11px] text-amber-300 font-semibold">
                  Store esterno: {pendingExternalTarget.storeName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingExternalTarget(null)}
                className="p-1.5 bg-transparent border-0 text-zinc-400 hover:text-white cursor-pointer"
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

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setPendingExternalTarget(null)}
                className="px-3 py-1.5 bg-zinc-900 text-zinc-200 text-xs font-bold cursor-pointer border-0"
              >
                Annulla
              </button>
              <a
                href={toSafeExternalUrl(pendingExternalTarget.url) ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setPendingExternalTarget(null)}
                className="px-3.5 py-1.5 bg-[#00ff66] text-black text-xs font-black inline-flex items-center gap-1.5"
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
  onSheetOpenChange,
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
  onSheetOpenChange?: (isOpen: boolean) => void;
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
      onSheetOpenChange={onSheetOpenChange}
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
  hideVerticalRail = false,
}: {
  horizontalIndex: number;
  verticalLevel: VerticalGlobeLevel;
  onHorizontalChange: (nextIdx: number) => void;
  onVerticalChange: (nextLvl: VerticalGlobeLevel) => void;
  geoLabel?: string;
  hideVerticalRail?: boolean;
}) {
  const isHome = horizontalIndex === HOME_HORIZONTAL_INDEX;

  const vStartRef = useRef<{ x: number; y: number } | null>(null);
  const vPointerStartRef = useRef<{ x: number; y: number } | null>(null);

  const isInBottom20Percent = (clientY: number) => {
    const vh = typeof window !== 'undefined' && window.innerHeight ? window.innerHeight : 844;
    return clientY > vh * 0.80;
  };

  const handleVerticalBandTouchStart = (e: React.TouchEvent) => {
    const t = e.touches?.[0];
    if (t) vStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleVerticalBandTouchEnd = (e: React.TouchEvent) => {
    const start = vStartRef.current;
    vStartRef.current = null;
    const t = e.changedTouches?.[0];
    if (!start || !t) return;
    const dy = t.clientY - start.y;
    const dx = t.clientX - start.x;
    if (isHome && Math.abs(dy) >= SWIPE_THRESHOLD_PX && Math.abs(dy) >= Math.abs(dx)) {
      e.stopPropagation();
      onVerticalChange(wrapVerticalLevel(verticalLevel + (dy < 0 ? 1 : -1)));
    } else if (
      (isInBottom20Percent(start.y) || true) &&
      Math.abs(dx) >= SWIPE_THRESHOLD_PX &&
      Math.abs(dx) > Math.abs(dy)
    ) {
      e.stopPropagation();
      onHorizontalChange(wrapHorizontalIndex(horizontalIndex + (dx < 0 ? 1 : -1)));
    }
  };

  const handleVerticalBandTouchCancel = () => {
    vStartRef.current = null;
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
      e.stopPropagation();
      onVerticalChange(wrapVerticalLevel(verticalLevel + (dy < 0 ? 1 : -1)));
    } else if (
      (isInBottom20Percent(start.y) || true) &&
      Math.abs(dx) >= SWIPE_THRESHOLD_PX &&
      Math.abs(dx) > Math.abs(dy)
    ) {
      e.stopPropagation();
      onHorizontalChange(wrapHorizontalIndex(horizontalIndex + (dx < 0 ? 1 : -1)));
    }
  };

  const handleVerticalBandPointerCancel = () => {
    vPointerStartRef.current = null;
  };

  return (
    <>
      {/* Binario verticale sinistro 4 livelli cliccabili (3: Meteo, 2: Mappa 3D, 1: Geo, 0: Globo 3D) */}
      {isHome && !hideVerticalRail && (
        <nav
          id="inverted-t-vertical-rail"
          aria-label="Livelli verticali Globo 3D"
          data-no-swipe="true"
          className="absolute left-2 sm:left-3 top-3 z-30 flex flex-col gap-1.5 font-mono pointer-events-auto"
        >
          {[...VERTICAL_GLOBE_LEVELS].reverse().map((lvl) => {
            const isActive = verticalLevel === lvl.level;
            return (
              <button
                key={lvl.level}
                type="button"
                id={`btn-vertical-level-${lvl.level}`}
                onClick={() => onVerticalChange(lvl.level)}
                className={`flex items-center gap-2 px-2 py-1 rounded-md border text-[11px] font-mono text-left cursor-pointer transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-black/90 border-[#22c55e] text-white font-bold'
                    : 'bg-black/70 border-white/15 text-zinc-300 hover:text-white hover:border-white/35'
                }`}
                title={lvl.label}
              >
                <span
                  className={`w-1 h-3.5 rounded-full shrink-0 ${
                    isActive ? 'bg-[#22c55e] animate-pulse' : 'bg-transparent'
                  }`}
                  aria-hidden="true"
                />
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: lvl.accentColor }}
                  aria-hidden="true"
                />
                <span>{lvl.shortLabel}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Segnaposto passivi bordo superiore/inferiore in HOME (gestore swipe unico in MapView3DContainer, zero blocchi sui tocchi sotto) */}
      {isHome && (
        <div
          id="inverted-t-band-top"
          data-swipe-zone="top-vertical"
          aria-hidden="true"
          className="absolute top-0 left-0 right-0 h-5 z-10 pointer-events-none bg-transparent"
        />
      )}

      {isHome && (
        <div
          id="inverted-t-band-bottom"
          data-swipe-zone="bottom-20-swipe"
          aria-hidden="true"
          className="absolute bottom-0 left-0 right-0 h-[20%] z-10 pointer-events-none bg-transparent"
        />
      )}
    </>
  );
}
