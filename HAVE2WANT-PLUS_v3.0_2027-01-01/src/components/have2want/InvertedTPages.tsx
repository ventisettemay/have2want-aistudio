// HAVE2WANT PLUS — T Rovesciata (Riorganizzazione Strutturale ⊥)
// Pagine orizzontali (Pubblicità, Defiance, Market Esterni), livello Meteo drill-down,
// e overlay navigatore ⊥ con menu verticale sinistro monospace e swipe confinato all'ultimo 20%.

import React, { useState, useRef, useMemo, useEffect } from 'react';
import {
  Megaphone,
  Palette,
  Video,
  ExternalLink,
  ArrowLeft,
  X,
  Sparkles,
  Search,
  Layers,
  Tag,
  CreditCard,
  Globe,
  Lock,
} from 'lucide-react';
import { toast } from 'sonner';
import BusinessSponsorModal from './BusinessSponsorModal';
import CreativeStudio from './CreativeStudio';
import UnifiedAIStudio from './UnifiedAIStudio';
import PageHeader from './PageHeader';
import ShowcaseAutoBar, { ShowcaseAutoBarItem } from './ShowcaseAutoBar';
import DefiancePulseHub from './DefiancePulseHub';
import VideoCreator from './VideoCreator';
import MeteoMapView from './MeteoMapView';
import DisappearingAdBanner from './DisappearingAdBanner';
import { ExternalListings } from './ExternalListings';
import PrivateAdminHub from './PrivateAdminHub';
import { checkAdminMarketplaceAccess } from '@/lib/marketplaceClient';
import { getMarketplaces } from '@/lib/externalMarketplaces';
import { toSafeExternalUrl } from '@/lib/urlSafety';
import { WORLD_COUNTRIES } from '@/lib/worldAtlas';
import usatoTechImg from '@/assets/images/usato_tech_vintage_1798276945995.jpg';
import usatoCasaImg from '@/assets/images/usato_casa_arredo_1798276945411.jpg';
import usatoModaImg from '@/assets/images/usato_moda_accessori_1798276945904.jpg';
import nuovoTechImg from '@/assets/images/nuovo_tech_device_1798276945895.jpg';
import nuovoMobilitaImg from '@/assets/images/nuovo_attrezzi_mobilita_1798276947989.jpg';
import cardRicaricheImg from '@/assets/images/card_ricariche_digital_1798276947329.jpg';
import HomePagesArcCarousel from './HomePagesArcCarousel';
import {
  HOME_HORIZONTAL_INDEX,
  HORIZONTAL_PAGES,
  VERTICAL_GLOBE_LEVELS,
  VerticalGlobeLevel,
  getHorizontalPage,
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
  onRemoveCommercialAd,
  currentLocation,
  currentUserId = 'current_user',
  initialSubTab = 'HOME',
}: {
  onAddSponsoredBusiness: (biz: any) => void;
  h2wCommercialAds?: Array<{
    id: string;
    title: string;
    mediaUrl: string;
    videoUrl?: string;
    placement?: string;
    distributionMode?: 'INTERNO' | 'ESTERNO';
    mediaType?: 'video' | 'audio' | 'image' | 'none';
    audioTrackName?: string;
    eventText?: string;
    ctaText?: string;
    voiceVolume?: number;
    musicVolume?: number;
    playbackRate?: number;
  }>;
  onAddCommercialAd: (ad: {
    id: string;
    title: string;
    mediaUrl: string;
    videoUrl?: string;
    placement?: string;
    distributionMode?: 'INTERNO' | 'ESTERNO';
    mediaType?: 'video' | 'audio' | 'image' | 'none';
    audioTrackName?: string;
    eventText?: string;
    ctaText?: string;
    voiceVolume?: number;
    musicVolume?: number;
    playbackRate?: number;
    lat?: number;
    lng?: number;
    city?: string;
  }) => void;
  onRemoveCommercialAd?: (id: string) => void;
  currentLocation?: { lat?: number | null; lng?: number | null; city?: string; region?: string; countryCode?: string };
  currentUserId?: string;
  initialSubTab?: 'HOME' | 'SPONSOR' | 'STUDIO' | 'AI_STUDIO';
}) {
  const [selectedFlow, setSelectedFlow] = useState<'HOME' | 'SPONSOR' | 'STUDIO' | 'AI_STUDIO'>(initialSubTab);
  const [barVisible, setBarVisible] = useState(true);
  const lastScrollTopRef = useRef(0);

  React.useEffect(() => {
    setSelectedFlow(initialSubTab);
  }, [initialSubTab]);

  const handleBodyScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const nextTop = e.currentTarget.scrollTop;
    const prevTop = lastScrollTopRef.current;
    if (nextTop > 40 && nextTop > prevTop + 6) {
      setBarVisible(false);
    } else if (nextTop < prevTop - 6 || nextTop <= 16) {
      setBarVisible(true);
    }
    lastScrollTopRef.current = nextTop;
  };

  const pubblicitaBarItems = useMemo<ShowcaseAutoBarItem[]>(
    () => [
      {
        id: 'pub_home',
        label: 'Panoramica',
        icon: <Megaphone className="w-4 h-4 shrink-0" />,
        active: selectedFlow === 'HOME',
        accent: 'amber',
        onSelect: () => setSelectedFlow('HOME'),
      },
      {
        id: 'pub_studio',
        label: 'Crea creatività',
        icon: <Palette className="w-4 h-4 shrink-0" />,
        active: selectedFlow === 'STUDIO',
        accent: 'emerald',
        onSelect: () => setSelectedFlow('STUDIO'),
      },
      {
        id: 'pub_sponsor',
        label: 'Promuovi attività',
        icon: <Megaphone className="w-4 h-4 shrink-0" />,
        active: selectedFlow === 'SPONSOR',
        accent: 'amber',
        onSelect: () => setSelectedFlow('SPONSOR'),
      },
      {
        id: 'pub_ai_studio',
        label: 'AI Studio Unificato',
        icon: <Sparkles className="w-4 h-4 shrink-0" />,
        active: selectedFlow === 'AI_STUDIO',
        accent: 'sky',
        onSelect: () => setSelectedFlow('AI_STUDIO'),
      },
    ],
    [selectedFlow]
  );

  return (
    <div className="w-full h-full flex flex-col bg-zinc-950 text-white overflow-hidden">
      <div className="px-4 py-2.5 border-b border-zinc-900 flex items-center justify-between gap-2 shrink-0 bg-zinc-950">
        <PageHeader icon={<Megaphone className="w-4 h-4" />} title="Pubblicità" className="p-0" />
        {selectedFlow !== 'HOME' && selectedFlow !== 'AI_STUDIO' && (
          <button
            type="button"
            onClick={() => setSelectedFlow('HOME')}
            className="bg-transparent border-0 p-0 text-xs font-bold text-zinc-300 hover:text-[#00ff66] flex items-center gap-1 cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Indietro</span>
          </button>
        )}
      </div>

      <ShowcaseAutoBar
        items={pubblicitaBarItems}
        visible={barVisible}
        onReveal={() => setBarVisible(true)}
        onHide={() => setBarVisible(false)}
        ariaLabel="Pubblicità"
        autoRotate={true}
        accentTheme="amber"
      />

      <div className="flex-1 min-h-0 overflow-hidden relative">
        {selectedFlow === 'HOME' && (
          <div
            onScroll={handleBodyScroll}
            className="w-full h-full overflow-y-auto overscroll-y-contain touch-pan-y flex flex-col items-center p-4 sm:p-5 bg-zinc-950"
          >
            <div className="w-full flex flex-col items-center space-y-4">
              <div className="w-full max-w-2xl">
                <DisappearingAdBanner placement="pubblicita_page" countryCode={currentLocation?.countryCode} />
              </div>
              <div className="w-full max-w-2xl grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <button
                  type="button"
                  id="btn-pubblicita-tab-studio"
                  onClick={() => setSelectedFlow('STUDIO')}
                  className="group relative w-full aspect-[4/3] sm:aspect-[3/4] rounded-2xl overflow-hidden text-left border border-emerald-400/25 p-0 bg-zinc-900 cursor-pointer transition-transform hover:-translate-y-0.5"
                >
                  <img
                    src={nuovoTechImg}
                    alt="Crea creatività"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/45 to-black/15" />
                  <div className="absolute inset-x-0 bottom-0 p-3.5 space-y-0.5">
                    <Palette className="w-4 h-4 text-[#00ff66] mb-1" />
                    <span className="text-base font-black text-white block leading-snug">Crea creatività</span>
                    <span className="text-xs text-zinc-200 block truncate">Locandine e grafiche</span>
                  </div>
                </button>

                <button
                  type="button"
                  id="btn-pubblicita-tab-sponsor"
                  onClick={() => setSelectedFlow('SPONSOR')}
                  className="group relative w-full aspect-[4/3] sm:aspect-[3/4] rounded-2xl overflow-hidden text-left border border-amber-300/25 p-0 bg-zinc-900 cursor-pointer transition-transform hover:-translate-y-0.5"
                >
                  <img
                    src={usatoCasaImg}
                    alt="Promuovi attività"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/45 to-black/15" />
                  <div className="absolute inset-x-0 bottom-0 p-3.5 space-y-0.5">
                    <Megaphone className="w-4 h-4 text-amber-300 mb-1" />
                    <span className="text-base font-black text-white block leading-snug">Promuovi attività</span>
                    <span className="text-xs text-zinc-200 block truncate">Banner e pagina web</span>
                  </div>
                </button>

                <button
                  type="button"
                  id="btn-pubblicita-tab-ai-studio"
                  onClick={() => setSelectedFlow('AI_STUDIO')}
                  className="group relative w-full aspect-[4/3] sm:aspect-[3/4] rounded-2xl overflow-hidden text-left border border-sky-300/25 p-0 bg-zinc-900 cursor-pointer transition-transform hover:-translate-y-0.5"
                >
                  <img
                    src={cardRicaricheImg}
                    alt="AI Studio Unificato"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/45 to-black/15" />
                  <div className="absolute inset-x-0 bottom-0 p-3.5 space-y-0.5">
                    <Sparkles className="w-4 h-4 text-sky-300 mb-1" />
                    <span className="text-base font-black text-white block leading-snug">AI Studio</span>
                    <span className="text-xs text-zinc-200 block truncate">Video, audio e spot</span>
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
            countryCode={currentLocation?.countryCode}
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
        {selectedFlow === 'AI_STUDIO' && (
          <UnifiedAIStudio
            onClose={() => setSelectedFlow('HOME')}
            currentUserId={currentUserId}
            currentCity={currentLocation?.city || ''}
            countryCode={currentLocation?.countryCode}
            publishedSpots={h2wCommercialAds}
            onRemoveSpot={onRemoveCommercialAd}
            onPublishSpot={(settings) => {
              const validLat =
                typeof currentLocation?.lat === 'number' && Number.isFinite(currentLocation.lat) && currentLocation.lat !== 0
                  ? currentLocation.lat
                  : undefined;
              const validLng =
                typeof currentLocation?.lng === 'number' && Number.isFinite(currentLocation.lng) && currentLocation.lng !== 0
                  ? currentLocation.lng
                  : undefined;
              onAddCommercialAd({
                id: 'spot_' + Date.now(),
                title: settings.title,
                mediaUrl: settings.mediaUrl,
                ...(settings.mediaType === 'video' && settings.mediaUrl ? { videoUrl: settings.mediaUrl } : {}),
                placement: settings.distributionMode === 'INTERNO' ? 'BANNER' : 'ESTERNO',
                distributionMode: settings.distributionMode,
                mediaType: settings.mediaType,
                audioTrackName: settings.audioTrackName,
                eventText: settings.eventText,
                ctaText: settings.ctaText,
                voiceVolume: settings.voiceVolume,
                musicVolume: settings.musicVolume,
                playbackRate: settings.playbackRate,
                ...(validLat !== undefined && validLng !== undefined ? { lat: validLat, lng: validLng } : {}),
                ...(currentLocation?.city ? { city: currentLocation.city } : {}),
              });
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
  onCloseToHome,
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
  onCloseToHome?: () => void;
}) {
  const [subTab, setSubTab] = useState<'HUB' | 'VIDEO_CREATOR'>(initialSubTab);

  React.useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  return (
    <div className="w-full h-full flex flex-col bg-black text-white overflow-hidden">
      {subTab === 'VIDEO_CREATOR' && (
        <div className="shrink-0 px-4 pt-3 pb-2 bg-zinc-950 border-b border-zinc-900 flex items-center justify-between gap-4">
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
            onClose={onCloseToHome || (() => setSubTab('HUB'))}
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
            countryCode={currentCountryCode}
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
  nuovoTechImg,
  usatoTechImg,
  usatoCasaImg,
  nuovoMobilitaImg,
  usatoModaImg,
  cardRicaricheImg,
];

/* ============================================================================
   PAGINA 9: MARKET ESTERNI (Barra auto-hiding + immagini locali)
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
  const [showSearchPanel, setShowSearchPanel] = useState(false);
  const [showAdminHub, setShowAdminHub] = useState(false);
  const [adminSession, setAdminSession] = useState<{ isAdmin: boolean; adminUid?: string }>({
    isAdmin: false,
  });
  const [barVisible, setBarVisible] = useState(true);
  const lastScrollTopRef = useRef(0);
  const [pendingExternalTarget, setPendingExternalTarget] = useState<{
    url: string;
    storeName: string;
  } | null>(null);
  const activeCountryKey = (externalCountryCode || 'GLOBAL').toUpperCase();

  useEffect(() => {
    let active = true;
    void checkAdminMarketplaceAccess().then((res) => {
      if (active) setAdminSession(res);
    });
    return () => {
      active = false;
    };
  }, []);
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

  const handleBodyScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const nextTop = e.currentTarget.scrollTop;
    const prevTop = lastScrollTopRef.current;
    if (nextTop > 40 && nextTop > prevTop + 6) {
      setBarVisible(false);
    } else if (nextTop < prevTop - 6 || nextTop <= 16) {
      setBarVisible(true);
    }
    lastScrollTopRef.current = nextTop;
  };

  const barItems = useMemo<ShowcaseAutoBarItem[]>(
    () => [
      {
        id: 'ext_all',
        label: 'Tutti',
        imageSrc: nuovoTechImg,
        active: externalCategoryMode === 'ALL',
        accent: 'emerald',
        onSelect: () => setExternalCategoryMode('ALL'),
      },
      {
        id: 'ext_usato',
        label: 'Usato',
        imageSrc: usatoTechImg,
        active: externalCategoryMode === 'USATO',
        accent: 'amber',
        onSelect: () => setExternalCategoryMode('USATO'),
      },
      {
        id: 'ext_nuovo',
        label: 'Nuovo',
        imageSrc: nuovoMobilitaImg,
        active: externalCategoryMode === 'NUOVO',
        accent: 'sky',
        onSelect: () => setExternalCategoryMode('NUOVO'),
      },
      {
        id: 'ext_card',
        label: 'Card e Ricariche',
        imageSrc: cardRicaricheImg,
        active: externalCategoryMode === 'CARD_RICARICHE',
        accent: 'rose',
        onSelect: () => setExternalCategoryMode('CARD_RICARICHE'),
      },
      {
        id: 'ext_search',
        label: 'Cerca e Paese',
        imageSrc: usatoCasaImg,
        active: showSearchPanel,
        accent: 'slate',
        onSelect: () => setShowSearchPanel((prev) => !prev),
      },
      ...(adminSession.isAdmin
        ? [
            {
              id: 'ext_private_admin',
              label: 'Area Admin',
              icon: <Lock className="w-4 h-4 shrink-0" />,
              active: showAdminHub,
              accent: 'amber' as const,
              onSelect: () => setShowAdminHub(true),
            },
          ]
        : []),
    ],
    [externalCategoryMode, showSearchPanel, showAdminHub, adminSession.isAdmin]
  );

  return (
    <div className="relative w-full h-full flex flex-col bg-[#232A38] text-white overflow-hidden">
      <div className="px-4 py-2.5 border-b border-white/10 shrink-0 bg-[#1B212E]">
        <PageHeader icon={<ExternalLink className="w-4 h-4" />} title="Market Esterni" className="p-0" />
      </div>

      <ShowcaseAutoBar
        items={barItems}
        visible={barVisible}
        onReveal={() => setBarVisible(true)}
        onHide={() => setBarVisible(false)}
        ariaLabel="Market Esterni"
        autoRotate={true}
        accentTheme="amber"
      />

      <div
        onScroll={handleBodyScroll}
        className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y p-4 sm:p-6"
      >
        <div className="max-w-4xl mx-auto space-y-5 pb-16">
          <DisappearingAdBanner placement="market_esterni" countryCode={externalCountryCode} />

          {showSearchPanel && (
            <div className="flex flex-col sm:flex-row gap-2.5 p-3 rounded-2xl bg-white/[0.06] border border-white/12 backdrop-blur-xl">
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
                className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-[#161C27]/85 border border-white/12 text-xs sm:text-sm text-white placeholder-slate-400 focus:outline-none focus:border-emerald-300/60"
              />
              <select
                value={externalCountryCode}
                onChange={(e) => onChangeCountryCode(e.target.value)}
                className="min-h-[42px] px-3.5 rounded-xl bg-[#161C27]/85 border border-white/12 text-xs font-bold text-white focus:outline-none sm:max-w-[200px]"
              >
                <option value="GLOBAL">Globale</option>
                {WORLD_COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.flag} {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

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

      {adminSession.isAdmin && (
        <PrivateAdminHub
          isOpen={showAdminHub}
          onClose={() => setShowAdminHub(false)}
          adminUid={adminSession.adminUid}
        />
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

  void handleVerticalBandTouchStart;
  void handleVerticalBandTouchEnd;
  void handleVerticalBandTouchCancel;
  void handleVerticalBandPointerDown;
  void handleVerticalBandPointerUp;
  void handleVerticalBandPointerCancel;

  void hideVerticalRail;
  void VERTICAL_GLOBE_LEVELS;

  return (
    <>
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

      {/* Arco scorrevole inferiore con tutte le 15 pagine incluso Geopolitico, Mappa 3D e Meteo Live (HOME e Geopolitico) */}
      {isHome && (verticalLevel === 0 || verticalLevel === 1) && (
        <HomePagesArcCarousel
          activeVerticalLevel={verticalLevel}
          onSelectPage={(idx) => onHorizontalChange(idx)}
          onSelectVerticalLevel={(lvl) => onVerticalChange(lvl)}
        />
      )}
    </>
  );
}
