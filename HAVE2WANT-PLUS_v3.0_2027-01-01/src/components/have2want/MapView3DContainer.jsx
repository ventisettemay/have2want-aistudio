// HAVE2WANT PLUS — T Rovesciata (Riorganizzazione Strutturale ⊥)
// Motore unico a 4 livelli verticali (0: HOME Globo, +1: Geopolitico, +2: Mappa 3D, +3: Meteo Live)
// e 13 pagine orizzontali con HOME al centro (indice 5), singola istanza persistente di Globo3D.

import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Globo3D from './Globo3D';
import Urbano3D from './Urbano3D';
import PiChatUnifiedHub from './PiChatUnifiedHub';
import RadarProximityModal from './RadarProximityModal';
import PiNetworkHub from './PiNetworkHub';
import GlobalCarpoolModal from './GlobalCarpoolModal';
import ExternalPlaceDetailModal from './ExternalPlaceDetailModal';
import VetrinaKmZero from './VetrinaKmZero';
import { GlobalMarketplaceView } from './GlobalMarketplaceView';
import ProdottiMondoPage from './ProdottiMondoPage';
import StreetView360Modal from './StreetView360Modal';
import ActionFlowHubModal from './ActionFlowHubModal';
import TrackTrickPage from './TrackTrickPage';
import OrbitalSatellitesHub from './OrbitalSatellitesHub';
import WorldEmergencyModal from './WorldEmergencyModal';
import MerchantDetailModal from './MerchantDetailModal';
import { ListingDetailModal } from './ListingDetailModal';
import {
  PubblicitaPage,
  DefiancePage,
  MarketEsterniPage,
  MeteoLevel,
  InvertedTNavigatorOverlay,
} from './InvertedTPages';
import ProfileWalletModal from './ProfileWalletModal';
import {
  satelliteEngine,
} from '@/lib/satelliteModularEngine';
import { subscribeSyncMessages } from '@/lib/freeServicesConfig';
import { COUNTRIES, getCountryForListing } from '@/data/countries';
import { SPONSORED_BUSINESSES, ITALIAN_REGIONS } from '@/data/regions';
import {
  WORLD_COUNTRIES,
  WORLD_ATLAS_LOOKUP,
  findCountryByNameOrCode,
  searchAnyWorldPlace,
  handleCountrySelection as selectAtlasCountryTarget,
} from '@/lib/worldAtlas';
import { filterVisibleListings, setDefaultTerritoryCoordinates } from '@/lib/geoPrivacy';
import { publishShopToCloud, subscribeToCloudShops } from '@/lib/firestoreService';
import {
  HOME_HORIZONTAL_INDEX,
  SWIPE_THRESHOLD_PX,
  wrapHorizontalIndex,
  wrapVerticalLevel,
  resolveSatelliteToInvertedT,
  isSafeCoordinates,
  extractSafeCoords,
  resolveSafeGeoContext,
  classifySwipeDirection,
  getHorizontalPage,
  getVerticalLevelDef,
} from '@/lib/invertedTNavigation';
import { toast } from 'sonner';

function getInitialTargetCoords(selectedCountry) {
  return extractSafeCoords(selectedCountry);
}

// Helper di risoluzione geografica ad altissima precisione (Atlante Mondiale + Regioni)
export function resolveCountryData(countryInput) {
  if (!countryInput) return null;

  const countryData =
    typeof countryInput === 'string'
      ? { id: countryInput, name: countryInput }
      : countryInput;

  const rawId = (countryData.id || countryData.code || '').toString().toLowerCase().trim();
  const rawName = (countryData.name || '').toString().toLowerCase().trim();
  const rawCountry = (countryData.countryName || countryData.country || '').toString().toLowerCase().trim();
  const rawCapital = (countryData.capital || '').toString().toLowerCase().trim();

  // 1. Verifica prima se è una delle 20 Regioni Italiane specifiche
  const regMatch = ITALIAN_REGIONS.find((r) => {
    const rId = (r.id || '').toLowerCase();
    const rName = (r.name || '').toLowerCase();
    const rCap = (r.capital || '').toLowerCase();
    return rId === rawId || rName === rawName || (rawCapital && rCap === rawCapital);
  });

  if (regMatch && rawName !== 'italia') {
    return {
      id: regMatch.id || 'it-reg',
      code: 'IT',
      name: regMatch.name,
      countryName: 'Italia',
      capital: regMatch.capital || 'Roma',
      flag: '🇮🇹',
      lat: regMatch.lat,
      lng: regMatch.lng,
      lang: 'Italiano',
      currency: 'Pi Coin (π)',
      language: { code: 'it-IT', name: 'Italiano' },
      currencyData: {
        code: 'PI',
        symbol: 'π',
        name: 'Pi Coin',
        piRate: 1,
      },
      timezone: 'Europe/Rome',
      regions: regMatch.regions || [],
      provinces: regMatch.provinces || [],
    };
  }

  // 2. Cerca in WORLD_COUNTRIES
  const worldMatch =
    findCountryByNameOrCode(rawId) ||
    findCountryByNameOrCode(rawName) ||
    WORLD_COUNTRIES.find((c) => {
      const cCode = c.code.toLowerCase();
      const cCode3 = (c.code3 || '').toLowerCase();
      const cName = c.name.toLowerCase();
      const cNative = (c.nativeName || '').toLowerCase();
      const cCapital = (c.capital || '').toLowerCase();

      return (
        cCode === rawId ||
        cCode3 === rawId ||
        cName === rawName ||
        cNative === rawName ||
        (rawCapital && cCapital === rawCapital) ||
        (rawName.length >= 3 && cName.includes(rawName)) ||
        (rawName.length >= 3 && rawName.includes(cName))
      );
    }) ||
    findCountryByNameOrCode(rawCountry);

  if (worldMatch && !(worldMatch.lat === 0 && worldMatch.lng === 0)) {
    return {
      ...worldMatch,
      id: worldMatch.code.toLowerCase(),
      code: worldMatch.code,
      name: worldMatch.name,
      countryName: worldMatch.name,
      capital: worldMatch.capital,
      flag: worldMatch.flag,
      lat: worldMatch.lat,
      lng: worldMatch.lng,
      lang: worldMatch.language?.name || 'Lingua Locale',
      currency: 'Pi Coin (π)',
      language: worldMatch.language,
      currencyData: { code: 'PI', symbol: 'π', name: 'Pi Coin' },
      timezone: worldMatch.timezone,
      regions: worldMatch.regions || [],
      provinces: worldMatch.provinces || [],
    };
  }

  // 3. Cerca in COUNTRIES (database storico)
  const countryMatch = COUNTRIES.find((c) => {
    const cId = (c.id || '').toLowerCase();
    const cName = (c.name || '').toLowerCase();
    return cId === rawId || cName === rawName;
  });

  if (countryMatch) {
    return {
      id: countryMatch.id,
      code: countryMatch.id.toUpperCase(),
      name: countryMatch.name,
      countryName: countryMatch.name,
      capital: countryMatch.capital,
      flag: countryMatch.flag,
      lat: countryMatch.lat,
      lng: countryMatch.lng,
      lang: countryMatch.lang || 'Lingua Locale',
      currency: 'Pi Coin (π)',
      language: { name: countryMatch.lang || 'Lingua Locale' },
      currencyData: { code: 'PI', symbol: 'π', name: 'Pi Coin' },
      timezone: 'UTC',
      regions: countryMatch.regions || [],
      provinces: countryMatch.provinces || [],
    };
  }

  // 4. Continenti Diretti
  if (rawId === 'africa' || rawName === 'africa') {
    return {
      id: 'africa',
      code: 'AF',
      name: 'Africa',
      countryName: 'Africa',
      capital: 'Continente Africano',
      flag: '🌍',
      lat: countryData.lat ?? 2.0,
      lng: countryData.lng ?? 21.0,
      lang: 'Lingue Africane',
      currency: 'Valute Locali (Pi Network)',
      language: { code: 'af', name: 'Lingue Africane', greeting: 'Benvenuto in Africa!' },
      currencyData: { code: 'AFR', symbol: 'π', name: 'Pi Coin & Valute Africane' },
      timezone: 'Africa/Cairo',
      regions: [
        { name: 'Egitto', capital: 'Il Cairo', lat: 30.0444, lng: 31.2357 },
        { name: 'Nigeria', capital: 'Abuja', lat: 9.0765, lng: 7.3986 },
        { name: 'Kenya', capital: 'Nairobi', lat: -1.2921, lng: 36.8219 },
        { name: 'Sudafrica', capital: 'Città del Capo', lat: -33.9249, lng: 18.4241 },
        { name: 'Marocco', capital: 'Rabat', lat: 34.0209, lng: -6.8416 },
      ],
      provinces: [],
    };
  }

  // 5. Nessun fallback silenzioso su Roma per territori sconosciuti o con coordinate (0,0)
  const hasExplicitValidCoords = isSafeCoordinates(countryData.lat, countryData.lng);

  if (!hasExplicitValidCoords) {
    try {
      const atlasHit = selectAtlasCountryTarget(
        countryData.name || countryData.countryName || rawId,
        WORLD_ATLAS_LOOKUP
      );
      if (atlasHit?.success && atlasHit.target) {
        return {
          id: rawId || atlasHit.target.name.toLowerCase(),
          code: (countryData.code || rawId || 'XX').toUpperCase(),
          name: atlasHit.target.name,
          countryName: atlasHit.target.name,
          capital: countryData.capital || '',
          flag: countryData.flag || '🌍',
          lat: atlasHit.target.lat,
          lng: atlasHit.target.lng,
          zoom: atlasHit.target.zoom,
          lang: countryData.lang || 'Lingua Locale',
          currency: countryData.currency || 'Valuta Locale',
          language: countryData.language || { name: countryData.lang || 'Lingua Locale' },
          currencyData: countryData.currencyData || { code: 'VAL', symbol: 'π' },
          timezone: countryData.timezone || 'UTC',
          regions: countryData.regions || [],
          provinces: countryData.provinces || [],
        };
      }
    } catch (err) {
      console.error('[ERRORE ATLANTE] Risoluzione bloccata senza fallback su Roma:', err?.message || err);
      return null;
    }
    return null;
  }

  return {
    id: countryData.id || rawId || 'unknown',
    code: countryData.code || rawId.toUpperCase() || 'XX',
    name: countryData.name || rawId || 'Territorio',
    countryName: countryData.countryName || countryData.name || rawId || 'Territorio',
    capital: countryData.capital || '',
    flag: countryData.flag || '🌍',
    lat: countryData.lat,
    lng: countryData.lng,
    lang: countryData.lang || 'Lingua Locale',
    currency: countryData.currency || 'Valuta Locale',
    language: countryData.language || { name: countryData.lang || 'Lingua Locale' },
    currencyData: countryData.currencyData || { code: 'VAL', symbol: 'π' },
    timezone: countryData.timezone || 'UTC',
    regions: countryData.regions || [],
    provinces: countryData.provinces || [],
  };
}

export default function MapView3DContainer({
  listings = [],
  currentProfile,
  onSelectListing,
  filter = null,
  searchQuery = '',
  viewMode = 'GLOBO',
  onViewModeChange,
  resetWorldTrigger = 0,
  focusItalyTrigger = 0,
  selectedCountryId = null,
  countrySelectTrigger = 0,
  onSelectCountry,
  openPiHubTrigger = 0,
  openAdModalTrigger = 0,
  openVoiceChatTrigger = 0,
  openCreativeStudioTrigger = 0,
  openVideoCreatorTrigger = 0,
  openZoneListingsTrigger = 0,
  savedUserCity = '',
  onSaveUserCity,
  onOpenPiVerification,
  onOpenAuthorship,
  onOpenCountrySelector,
  onResetToWorld,
  isDiscreetMode = false,
  onToggleDiscreetMode,
  proximityPreference = 'EVERYWHERE',
  onAddListing,
  onOpenGuides,
  activeSatelliteChannel = null,
  onActiveSatelliteChannelChange = null,
  focusedSatelliteId: externalFocusedSatelliteId = null,
  focusSatelliteTrigger: externalFocusSatelliteTrigger = 0,
  horizontalIndex: controlledHorizontalIndex,
  onHorizontalIndexChange,
  verticalLevel: controlledVerticalLevel,
  onVerticalLevelChange,
  selectedCategory = 'ALL',
  openMarketIntentTrigger = 0,
  onReportAbuse,
  onOpenCarpool,
  onOpenDriveBackup,
  onOpenSettings,
  onOpenSearch,
  onCycleProximity,
  proximityLabel = 'Mondo',
}) {
  // Stato canonico ⊥ (anello orizzontale continuo con HOME=6, ruota verticale continua 0..3 solo da HOME)
  const [internalHIndex, setInternalHIndex] = useState(HOME_HORIZONTAL_INDEX);
  const [internalVLevel, setInternalVLevel] = useState(
    viewMode === 'URBANO_3D' ? 2 : 0
  );

  const horizontalIndex =
    typeof controlledHorizontalIndex === 'number'
      ? wrapHorizontalIndex(controlledHorizontalIndex)
      : internalHIndex;

  const verticalLevel =
    typeof controlledVerticalLevel === 'number'
      ? wrapVerticalLevel(controlledVerticalLevel)
      : internalVLevel;

  // Lazy persistence delle pagine già visitate per non perdere stato durante lo swipe
  const [visitedPages, setVisitedPages] = useState(() => new Set([HOME_HORIZONTAL_INDEX]));
  const [hasMountedUrbano, setHasMountedUrbano] = useState(verticalLevel === 2 || viewMode === 'URBANO_3D');
  const [meteoSheetOpen, setMeteoSheetOpen] = useState(false);
  const [urbanoSheetOpen, setUrbanoSheetOpen] = useState(false);
  const [weatherEffectsEnabled, setWeatherEffectsEnabled] = useState(true);

  useEffect(() => {
    setVisitedPages((prev) => {
      if (prev.has(horizontalIndex)) return prev;
      const next = new Set(prev);
      next.add(horizontalIndex);
      return next;
    });
  }, [horizontalIndex]);

  useEffect(() => {
    if (horizontalIndex === HOME_HORIZONTAL_INDEX && verticalLevel === 2) {
      setHasMountedUrbano(true);
    }
  }, [horizontalIndex, verticalLevel]);

  const setHorizontal = useCallback(
    (nextIdx) => {
      const wrapped = wrapHorizontalIndex(nextIdx);
      setInternalHIndex(wrapped);
      if (onHorizontalIndexChange) onHorizontalIndexChange(wrapped);
      if (wrapped !== HOME_HORIZONTAL_INDEX) {
        setInternalVLevel(0);
        if (onVerticalLevelChange) onVerticalLevelChange(0);
      }
    },
    [onHorizontalIndexChange, onVerticalLevelChange]
  );

  const setVertical = useCallback(
    (nextLvl) => {
      const wrapped = wrapVerticalLevel(nextLvl);
      setInternalVLevel(wrapped);
      if (onVerticalLevelChange) onVerticalLevelChange(wrapped);
      if (wrapped === 2) {
        setHasMountedUrbano(true);
        if (onViewModeChange) onViewModeChange('URBANO_3D');
      } else if (onViewModeChange) {
        onViewModeChange('GLOBO');
      }
    },
    [onVerticalLevelChange, onViewModeChange]
  );

  // Sincronizzazione quando viewMode esterno cambia (es. URBANO_3D <-> GLOBO)
  useEffect(() => {
    if (viewMode === 'URBANO_3D' && verticalLevel !== 2) {
      setInternalVLevel(2);
      setHasMountedUrbano(true);
      if (onVerticalLevelChange) onVerticalLevelChange(2);
    } else if (viewMode === 'GLOBO' && verticalLevel === 2) {
      setInternalVLevel(0);
      if (onVerticalLevelChange) onVerticalLevelChange(0);
    }
  }, [viewMode]);

  // Sotto-tab specifici per le pagine multi-modulo
  const [pubblicitaSubTab, setPubblicitaSubTab] = useState('HOME');
  const [defianceSubTab, setDefianceSubTab] = useState('HUB');
  const [chatInitialTab, setChatInitialTab] = useState('CHAT');
  const [profileInitialTab, setProfileInitialTab] = useState('PROFILO');
  const [marketplaceInitialSection, setMarketplaceInitialSection] = useState('CATALOGO');

  useEffect(() => {
    if (openMarketIntentTrigger > 0) {
      setMarketplaceInitialSection('ANNUNCI_P2P');
      setHorizontal(7);
    }
  }, [openMarketIntentTrigger, setHorizontal]);

  const [internalResetTrigger, setInternalResetTrigger] = useState(0);

  // Modulo Geografico condiviso e protetto da coordinate nulle
  const [selectedCountry, setSelectedCountry] = useState(() => resolveCountryData(selectedCountryId));
  const [targetCoords, setTargetCoords] = useState(() => getInitialTargetCoords(resolveCountryData(selectedCountryId)));
  const [isBottomSheetOpen, setIsBottomSheetOpen] = useState(false);
  const [selectedListing, setSelectedListing] = useState(null);
  const [linkedChatListing, setLinkedChatListing] = useState(null);

  const [identifiedZone, setIdentifiedZone] = useState(null);

  // Inserzionisti, Modali accessori, Stato Satelliti
  const [sponsoredBusinesses, setSponsoredBusinesses] = useState(SPONSORED_BUSINESSES);
  const [selectedMerchantModal, setSelectedMerchantModal] = useState(null);
  const [isPiHubOpen, setIsPiHubOpen] = useState(false);
  const [isCarpoolModalOpen, setIsCarpoolModalOpen] = useState(false);
  const [isStreetViewOpen, setIsStreetViewOpen] = useState(false);
  const [isRadarModalOpen, setIsRadarModalOpen] = useState(false);
  const [videoChatTarget] = useState({ roomId: 'h2w_p2p', name: 'Contatto Pioneer' });
  const [selectedExternalPlace, setSelectedExternalPlace] = useState(null);
  const [activeSatellite, setActiveSatellite] = useState(null);
  const [pickupRouteTarget, setPickupRouteTarget] = useState(null);
  const [focusedSatelliteId, setFocusedSatelliteId] = useState(externalFocusedSatelliteId);
  const [focusSatelliteTrigger, setFocusSatelliteTrigger] = useState(externalFocusSatelliteTrigger);
  const [isolatedSatelliteId, setIsolatedSatelliteId] = useState(null);
  const [isOrbitalHubOpen, setIsOrbitalHubOpen] = useState(false);
  const [orbitalHubSatId, setOrbitalHubSatId] = useState(null);
  const [focusedListingState, setFocusedListingState] = useState({ id: null, trigger: 0 });
  const [focusedPulseState, setFocusedPulseState] = useState({ id: null, trigger: 0 });
  const [trackTrickQueryState, setTrackTrickQueryState] = useState({ query: '', trigger: 0 });
  const [externalFocusEntity, setExternalFocusEntity] = useState(null);

  const [externalSearchQuery, setExternalSearchQuery] = useState('offerte');
  const [externalCountryCode, setExternalCountryCode] = useState(
    () => resolveCountryData(selectedCountryId)?.code || 'GLOBAL'
  );

  const [h2wCommercialAds, setH2wCommercialAds] = useState(() => {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('h2w_commercial_ads_v1') : null;
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [defianceCreatorVideos, setDefianceCreatorVideos] = useState(() => {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('h2w_creator_videos_v1') : null;
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('h2w_commercial_ads_v1', JSON.stringify(h2wCommercialAds.slice(0, 12)));
    } catch {
      // storage quota safe
    }
  }, [h2wCommercialAds]);
  useEffect(() => {
    try {
      localStorage.setItem('h2w_creator_videos_v1', JSON.stringify(defianceCreatorVideos.slice(0, 12)));
    } catch {
      // storage quota safe
    }
  }, [defianceCreatorVideos]);
  const [zoneModalOverride, setZoneModalOverride] = useState(null);

  // Contesto geografico sicuro unificato (utilizzato su tutti i 4 livelli verticali + modali)
  const safeGeoContext = useMemo(
    () =>
      resolveSafeGeoContext({
        targetCoords,
        selectedCountry,
        identifiedZone,
      }),
    [targetCoords, selectedCountry, identifiedZone]
  );

  const handleLocateEntityOnMap = useCallback((kind, data) => {
    if (!data) return;
    const coords = extractSafeCoords(data);
    if (coords) {
      setTargetCoords(coords);
    }
    setExternalFocusEntity({ kind, data, trigger: Date.now() });
    setHasMountedUrbano(true);
    setHorizontal(HOME_HORIZONTAL_INDEX);
    setVertical(2);
    if (!coords) {
      toast.info(`Mappa aperta su ${safeGeoContext.label}: coordinate esatte non presenti per questa scheda.`);
    }
  }, [setHorizontal, setVertical, safeGeoContext?.label]);

  const handleOpenTrackTrickWithQuery = useCallback((query) => {
    setTrackTrickQueryState({ query: String(query || '').trim(), trigger: Date.now() });
    setHorizontal(11);
  }, [setHorizontal]);

  const safeWeatherPlace = useMemo(() => {
    const activeMeta = selectedCountry || identifiedZone;
    return {
      name: activeMeta?.capital || activeMeta?.name || safeGeoContext.label,
      displayName: activeMeta?.capital
        ? `${activeMeta.capital}, ${activeMeta.name}`
        : safeGeoContext.label,
      countryName: activeMeta?.countryName || activeMeta?.name || 'Mondo',
      countryCode: safeGeoContext.countryCode,
      flag: activeMeta?.flag || '🌍',
      lat: safeGeoContext.coords?.lat ?? null,
      lng: safeGeoContext.coords?.lng ?? null,
      timezone: safeGeoContext.timezone,
    };
  }, [selectedCountry, identifiedZone, safeGeoContext]);

  const navigateByInvertedTRoute = useCallback(
    (routeKey) => {
      const target = resolveSatelliteToInvertedT(routeKey);
      setHorizontal(target.horizontalIndex);
      if (typeof target.verticalLevel === 'number') {
        setVertical(target.verticalLevel);
      }
      if (target.horizontalIndex === 2 && target.subTab) {
        setPubblicitaSubTab(target.subTab === 'STUDIO' ? 'STUDIO' : target.subTab === 'SPONSOR' ? 'SPONSOR' : 'HOME');
      } else if (target.horizontalIndex === 4 && target.subTab) {
        setDefianceSubTab(target.subTab === 'VIDEO_CREATOR' ? 'VIDEO_CREATOR' : 'HUB');
      } else if (target.horizontalIndex === 5 && target.subTab) {
        setChatInitialTab(target.subTab === 'VIDEO' ? 'VIDEO' : 'CHAT');
      } else if (target.horizontalIndex === 7 && target.subTab) {
        setMarketplaceInitialSection(target.subTab);
      } else if (target.horizontalIndex === 1 && target.subTab) {
        setProfileInitialTab(target.subTab);
      }
      if (target.satelliteChannel !== undefined) {
        setActiveSatellite(target.satelliteChannel || null);
        if (onActiveSatelliteChannelChange) {
          onActiveSatelliteChannelChange(target.satelliteChannel || null);
        }
      }
    },
    [setHorizontal, setVertical, onActiveSatelliteChannelChange]
  );

  const handleIsolateSatelliteOnGlobe = useCallback(
    (satId) => {
      if (!satId) return;
      setIsolatedSatelliteId(satId);
      setFocusedSatelliteId(satId);
      setFocusSatelliteTrigger((prev) => prev + 1);
      setOrbitalHubSatId(satId);
      const resolved = resolveSatelliteToInvertedT(satId);
      const nextChannel = resolved.satelliteChannel || null;
      setActiveSatellite(nextChannel);
      if (onActiveSatelliteChannelChange) {
        onActiveSatelliteChannelChange(nextChannel);
      }
    },
    [onActiveSatelliteChannelChange]
  );

  const handleClearSatelliteIsolation = useCallback(() => {
    setIsolatedSatelliteId(null);
    setFocusedSatelliteId(null);
    satelliteEngine.applyPreset('RIPRISTINA_TUTTI');
    setActiveSatellite(null);
    if (onActiveSatelliteChannelChange) {
      onActiveSatelliteChannelChange(null);
    }
  }, [onActiveSatelliteChannelChange]);

  useEffect(() => {
    if (externalFocusedSatelliteId) {
      setHorizontal(HOME_HORIZONTAL_INDEX);
      setFocusedSatelliteId(externalFocusedSatelliteId);
      setFocusSatelliteTrigger((prev) => prev + 1);
    }
  }, [externalFocusedSatelliteId, externalFocusSatelliteTrigger, setHorizontal]);

  useEffect(() => {
    const unsubSync = subscribeSyncMessages('CREATOR_PROMO_PUBLISHED', (payload) => {
      if (payload && payload.mediaUrl) {
        setDefianceCreatorVideos((prev) => [payload, ...prev.slice(0, 11)]);
      }
    });
    const unsubscribe = subscribeToCloudShops((cloudShops) => {
      if (cloudShops && cloudShops.length > 0) {
        setSponsoredBusinesses(() => {
          const merged = new Map();
          SPONSORED_BUSINESSES.forEach((b) => merged.set(b.id, b));
          cloudShops.forEach((b) => merged.set(b.id, b));
          return Array.from(merged.values());
        });
      }
    });
    return () => {
      unsubSync();
      unsubscribe();
    };
  }, []);

  const handleCountrySelection = (selectedIdOrObj) => {
    const countryData = resolveCountryData(selectedIdOrObj);
    if (!countryData || !isSafeCoordinates(countryData.lat, countryData.lng)) {
      const label =
        typeof selectedIdOrObj === 'string'
          ? selectedIdOrObj
          : selectedIdOrObj?.name || selectedIdOrObj?.id || 'sconosciuto';
      console.error(`[ERRORE ATLANTE] Selezione bloccata per "${label}": coordinate assenti o (0,0).`);
      toast.error(`Coordinate non trovate per il territorio: ${label}`);
      return null;
    }

    let resolvedCoords = { lat: countryData.lat, lng: countryData.lng };
    try {
      const atlasMatch = selectAtlasCountryTarget(
        countryData.name || countryData.countryName || countryData.code,
        WORLD_ATLAS_LOOKUP
      );
      if (atlasMatch?.success && atlasMatch.target && isSafeCoordinates(atlasMatch.target.lat, atlasMatch.target.lng)) {
        resolvedCoords = { lat: atlasMatch.target.lat, lng: atlasMatch.target.lng };
      }
    } catch {
      // Mantiene le coordinate valide già risolte
    }

    setTargetCoords(resolvedCoords);
    setSelectedCountry(countryData);
    setDefaultTerritoryCoordinates(resolvedCoords.lat, resolvedCoords.lng, countryData.name);
    setIdentifiedZone(null);
    if (countryData.code && countryData.code !== 'ALL' && countryData.code !== 'GLOBO') {
      setExternalCountryCode(countryData.code.toUpperCase());
    }
    return countryData;
  };

  useEffect(() => {
    if (selectedCountryId) {
      handleCountrySelection(selectedCountryId);
    } else if (selectedCountryId === null && resetWorldTrigger > 0) {
      setSelectedCountry(null);
      setTargetCoords(null);
      setIdentifiedZone(null);
      setExternalCountryCode('GLOBAL');
    }
  }, [selectedCountryId, countrySelectTrigger, resetWorldTrigger]);

  // Triggers da App.jsx instradati nella struttura a T rovesciata
  useEffect(() => {
    if (openPiHubTrigger > 0) setIsPiHubOpen(true);
  }, [openPiHubTrigger]);

  useEffect(() => {
    if (openAdModalTrigger > 0) {
      setPubblicitaSubTab('SPONSOR');
      setHorizontal(2);
    }
  }, [openAdModalTrigger, setHorizontal]);

  useEffect(() => {
    if (openVoiceChatTrigger > 0) {
      setChatInitialTab('CHAT');
      setHorizontal(5);
    }
  }, [openVoiceChatTrigger, setHorizontal]);

  useEffect(() => {
    if (openCreativeStudioTrigger > 0) {
      setPubblicitaSubTab('STUDIO');
      setHorizontal(2);
    }
  }, [openCreativeStudioTrigger, setHorizontal]);

  useEffect(() => {
    if (openVideoCreatorTrigger > 0) {
      setDefianceSubTab('VIDEO_CREATOR');
      setHorizontal(4);
    }
  }, [openVideoCreatorTrigger, setHorizontal]);

  useEffect(() => {
    if (openZoneListingsTrigger <= 0) return;
    const openForResolvedZone = async () => {
      if (isSafeCoordinates(targetCoords?.lat, targetCoords?.lng)) {
        setZoneModalOverride({
          lat: targetCoords.lat,
          lng: targetCoords.lng,
          label: selectedCountry?.name || savedUserCity || 'Zona Selezionata',
        });
        setIsRadarModalOpen(true);
        return;
      }
      if (selectedCountry && isSafeCoordinates(selectedCountry.lat, selectedCountry.lng)) {
        setZoneModalOverride({
          lat: selectedCountry.lat,
          lng: selectedCountry.lng,
          label: selectedCountry.name,
        });
        setIsRadarModalOpen(true);
        return;
      }
      if (savedUserCity && savedUserCity.trim().length >= 2) {
        const directMatch = findCountryByNameOrCode(savedUserCity.trim());
        if (directMatch && isSafeCoordinates(directMatch.lat, directMatch.lng)) {
          setZoneModalOverride({
            lat: directMatch.lat,
            lng: directMatch.lng,
            label: savedUserCity.trim(),
          });
          setIsRadarModalOpen(true);
          return;
        }
        try {
          const hits = await searchAnyWorldPlace(savedUserCity.trim());
          const firstHit = hits.find((h) => isSafeCoordinates(h.lat, h.lng));
          if (firstHit) {
            setZoneModalOverride({
              lat: firstHit.lat,
              lng: firstHit.lng,
              label: firstHit.name || savedUserCity.trim(),
            });
            setIsRadarModalOpen(true);
            return;
          }
        } catch {
          // ignore lookup failure
        }
      }
      setZoneModalOverride(null);
      setIsRadarModalOpen(true);
    };
    openForResolvedZone();
  }, [openZoneListingsTrigger, targetCoords, selectedCountry, savedUserCity]);

  const prevSatelliteChannelRef = useRef(activeSatelliteChannel);
  useEffect(() => {
    const prevChannel = prevSatelliteChannelRef.current;
    prevSatelliteChannelRef.current = activeSatelliteChannel;
    if (activeSatelliteChannel) {
      navigateByInvertedTRoute(activeSatelliteChannel);
    } else if (prevChannel && !activeSatelliteChannel) {
      setActiveSatellite(null);
    }
  }, [activeSatelliteChannel, navigateByInvertedTRoute]);

  const [voiceChatRecipient, setVoiceChatRecipient] = useState({
    name: 'Inserzionista / Negozio Pi',
    role: 'Pi Merchant Gold',
    intro: 'Ciao! Benvenuto su Have2Want Plus. Lascia una nota vocale per chiedere informazioni su prodotti, sconti Pi Coin o concordare uno scambio!',
  });

  const handleOpenVoiceChatForStore = (store) => {
    setVoiceChatRecipient({
      name: store?.name || 'Inserzionista Pi',
      role: store?.badge || 'Negozio Verificato',
      intro: store?.voiceIntro || `Ciao! Benvenuti da ${store?.name || 'la nostra attività'}. Come possiamo aiutarti? Lasciaci una nota vocale!`,
    });
    setLinkedChatListing(null);
    setChatInitialTab('CHAT');
    setHorizontal(5);
  };

  const handleAddSponsoredBusiness = (newBiz) => {
    setSponsoredBusinesses((prev) => [newBiz, ...prev]);
    publishShopToCloud(newBiz).catch(() => {});
  };

  // Fullscreen cartina 3D
  const [isFullscreenMap, setIsFullscreenMap] = useState(false);

  const handleToggleFullscreen = () => {
    setIsFullscreenMap((prev) => {
      const next = !prev;
      setTimeout(() => window.dispatchEvent(new Event('resize')), 80);
      setTimeout(() => window.dispatchEvent(new Event('resize')), 250);
      if (next) {
        toast.success('⛶ Cartina allargata a tutto schermo!');
      } else {
        toast.info('↙ Vista cartina ridotta alla schermata standard');
      }
      return next;
    });
  };

  const handleResetToWorld = () => {
    setHorizontal(HOME_HORIZONTAL_INDEX);
    setVertical(0);
    setSelectedCountry(null);
    setIdentifiedZone(null);
    setTargetCoords(null);
    setInternalResetTrigger((prev) => prev + 1);
    if (onResetToWorld) onResetToWorld();
  };

  const activeCountryIso = useMemo(() => {
    const raw = String(selectedCountry?.code || safeGeoContext.countryCode || '').trim().toUpperCase();
    return raw && raw !== 'GLOBAL' && raw !== 'ALL' && raw !== 'GLOBO' ? raw : null;
  }, [selectedCountry?.code, safeGeoContext.countryCode]);

  const activeCountryNameLower = useMemo(
    () => String(selectedCountry?.name || '').trim().toLowerCase(),
    [selectedCountry?.name]
  );

  const matchesActiveCountry = useCallback(
    (item) => {
      if (!activeCountryIso) return true;
      if (!item) return false;
      const itemIso = String(item.countryCode || item.country_code || item.iso2 || '').trim().toUpperCase();
      if (itemIso) return itemIso === activeCountryIso;
      const itemCountry = String(item.country || item.countryName || '').trim().toLowerCase();
      if (itemCountry && activeCountryNameLower) {
        return (
          itemCountry === activeCountryNameLower ||
          itemCountry.includes(activeCountryNameLower) ||
          activeCountryNameLower.includes(itemCountry)
        );
      }
      const matched = getCountryForListing(item, COUNTRIES);
      if (matched?.code || matched?.id) {
        return String(matched.code || matched.id).trim().toUpperCase() === activeCountryIso;
      }
      return false;
    },
    [activeCountryIso, activeCountryNameLower]
  );

  const countryScopedListings = useMemo(
    () => (activeCountryIso ? listings.filter(matchesActiveCountry) : listings),
    [listings, activeCountryIso, matchesActiveCountry]
  );

  const countryScopedBusinesses = useMemo(
    () => (activeCountryIso ? sponsoredBusinesses.filter(matchesActiveCountry) : sponsoredBusinesses),
    [sponsoredBusinesses, activeCountryIso, matchesActiveCountry]
  );

  const countryScopedCommercialAds = useMemo(
    () => (activeCountryIso ? h2wCommercialAds.filter(matchesActiveCountry) : h2wCommercialAds),
    [h2wCommercialAds, activeCountryIso, matchesActiveCountry]
  );

  const countryScopedCreatorVideos = useMemo(
    () => (activeCountryIso ? defianceCreatorVideos.filter(matchesActiveCountry) : defianceCreatorVideos),
    [defianceCreatorVideos, activeCountryIso, matchesActiveCountry]
  );

  const filteredListings = useMemo(() => {
    let result = filterVisibleListings({
      listings: countryScopedListings,
      activeFilter: filter,
      searchQuery,
      userLocation: safeGeoContext.coords,
      proximityPreference,
      isDiscreetMode,
    });

    if (activeSatellite === 'KMZERO') {
      result = result.filter((item) => {
        const cat = ((item.category || item.subcategory || '') + ' ' + (item.title || '')).toLowerCase();
        return cat.includes('km0') || cat.includes('agricol') || cat.includes('cibo') || cat.includes('fresco') || cat.includes('terra') || item.isKm0;
      });
    } else if (activeSatellite === 'WEATHER' || activeSatellite === 'METEO') {
      result = result.filter((item) => {
        const txt = ((item.category || '') + ' ' + (item.title || '') + ' ' + (item.have_description || '')).toLowerCase();
        return txt.includes('mare') || txt.includes('meteo') || txt.includes('barc') || txt.includes('agricol') || txt.includes('km0') || txt.includes('sport') || txt.includes('trasfert') || txt.includes('bici');
      });
    } else if (activeSatellite === 'MAP') {
      result = result.filter((item) => {
        const txt = ((item.category || '') + ' ' + (item.subcategory || '') + ' ' + (item.title || '')).toLowerCase();
        return txt.includes('mobilit') || txt.includes('bici') || txt.includes('auto') || txt.includes('strad') || txt.includes('trasfert') || txt.includes('carpool') || txt.includes('serviz');
      });
    } else if (activeSatellite === 'SUPERMARKET') {
      result = result.filter((item) => {
        const intent = (item.intent || '').toUpperCase();
        const cat = ((item.category || '') + ' ' + (item.title || '')).toLowerCase();
        return intent === 'VENDO' || item.action_type === 'vendo' || cat.includes('tecnolog') || cat.includes('casa') || cat.includes('moda') || cat.includes('bricolage') || Boolean(item.piPrice);
      });
    } else if (activeSatellite === 'EXTERNAL') {
      result = result.filter((item) => {
        const txt = ((item.source || '') + ' ' + (item.category || '') + ' ' + (item.title || '')).toLowerCase();
        return Boolean(item.isExternal) || txt.includes('external') || txt.includes('ebay') || txt.includes('amazon') || txt.includes('tecnolog') || txt.includes('elettronic');
      });
    } else if (activeSatellite === 'EMERGENCY') {
      result = result.filter((item) => {
        const txt = ((item.category || '') + ' ' + (item.subcategory || '') + ' ' + (item.title || '')).toLowerCase();
        return txt.includes('emergenz') || txt.includes('soccors') || txt.includes('aiuto') || txt.includes('protezion');
      });
    } else if (activeSatellite === 'LAVORO') {
      result = result.filter((item) => {
        const cat = ((item.category || item.subcategory || '') + ' ' + (item.title || '')).toLowerCase();
        return cat.includes('lavor') || cat.includes('serviz') || cat.includes('artigian') || cat.includes('riparaz') || cat.includes('competenze');
      });
    } else if (activeSatellite === 'CHAT') {
      result = [];
    } else if (
      activeSatellite === 'PUBLISH_STORE' ||
      activeSatellite === 'CREATOR_ADS' ||
      activeSatellite === 'BUSINESS_ADS'
    ) {
      result = [];
    }

    return result;
  }, [countryScopedListings, filter, searchQuery, safeGeoContext.coords, proximityPreference, isDiscreetMode, activeSatellite]);

  const handleZoneIdentified = (countryData) => {
    if (!countryData) return;
    const matched = resolveCountryData(countryData);
    if (!matched) return;
    setIdentifiedZone(matched);
    setSelectedCountry(matched);
    const nextSafeCoords = extractSafeCoords(matched);
    if (nextSafeCoords) setTargetCoords(nextSafeCoords);
    if (onSelectCountry) onSelectCountry(matched);
  };

  const handleZoneZoomArrived = (countryData) => {
    if (!countryData) return;
    const matched = handleCountrySelection(countryData);
    if (matched && onSelectCountry) onSelectCountry(matched);
  };

  const handleExploreUrban3D = (country) => {
    const matched = resolveCountryData(country) || selectedCountry || identifiedZone;
    const nextCoords = extractSafeCoords(matched) || safeGeoContext.coords;
    if (matched && nextCoords) {
      setTargetCoords(nextCoords);
      setSelectedCountry(matched);
      setDefaultTerritoryCoordinates(nextCoords.lat, nextCoords.lng, matched.name);
      if (onSelectCountry) onSelectCountry(matched);
    }
    setIdentifiedZone(null);
    setHasMountedUrbano(true);
    setHorizontal(HOME_HORIZONTAL_INDEX);
    setVertical(2);
  };

  const handleBuildingSelect = (item) => {
    setSelectedListing(item);
    const safe = extractSafeCoords(item);
    if (safe) {
      setTargetCoords(safe);
    }
    setIsBottomSheetOpen(true);
    if (onSelectListing) {
      onSelectListing(item);
    }
  };

  const handleKmZeroPickupRoute = useCallback(
    async (product) => {
      let resolved = extractSafeCoords(product);
      if (!resolved && product?.city) {
        const directCountry = findCountryByNameOrCode(product.city);
        if (directCountry && isSafeCoordinates(directCountry.lat, directCountry.lng)) {
          resolved = { lat: directCountry.lat, lng: directCountry.lng };
        }
        if (!resolved) {
          try {
            const hits = await searchAnyWorldPlace(product.city);
            const hit = hits.find((h) => isSafeCoordinates(h.lat, h.lng));
            if (hit) resolved = { lat: hit.lat, lng: hit.lng };
          } catch {
            // fallback below
          }
        }
      }
      if (!resolved) {
        resolved = safeGeoContext.coords;
      }

      if (!resolved || !isSafeCoordinates(resolved.lat, resolved.lng)) {
        toast.error('Seleziona prima una città o un territorio sulla mappa per calcolare il percorso Ritiro Km 0');
        return;
      }

      setTargetCoords(resolved);
      setPickupRouteTarget({
        lat: resolved.lat,
        lng: resolved.lng,
        name: product?.title || product?.producerName || 'Punto Ritiro Km 0',
        trigger: Date.now(),
      });
      setHasMountedUrbano(true);
      setHorizontal(HOME_HORIZONTAL_INDEX);
      setVertical(2);
      toast.success(`🧭 Percorso stradale OSRM verso ${product?.title || 'Ritiro Km 0'}`);
    },
    [safeGeoContext.coords, setHorizontal, setVertical]
  );

  // Regola Swipe & Drag a 1 dito / pointer agganciata direttamente su window (soglia 48px):
  // - In HOME (3D): centro libero per ruotare Globo/Mappa; bande alta/bassa per livello verticale; 20% inferiore per swipe orizzontale
  // - Fuori HOME (12 pagine): swipe orizzontale attivo su tutta la pagina (esclusi input, canvas, scroller orizzontali e header)
  const viewportTouchStartRef = useRef(null);
  const lastSwipeNavAtRef = useRef(0);
  const swipeStateRef = useRef({
    horizontalIndex,
    verticalLevel,
    hasModalOpen: false,
  });
  swipeStateRef.current = {
    horizontalIndex,
    verticalLevel,
    hasModalOpen: Boolean(
      isPiHubOpen ||
        isOrbitalHubOpen ||
        isCarpoolModalOpen ||
        isStreetViewOpen ||
        isRadarModalOpen ||
        selectedExternalPlace
    ),
  };

  useEffect(() => {
    const HARD_NO_SWIPE_SELECTOR =
      'input[type="range"], textarea, select, [contenteditable="true"], [data-no-swipe="true"], #have2want-main-header, [role="dialog"], [aria-modal="true"]';

    const isActivelyFocusedInput = (target) => {
      if (!target || typeof target.closest !== 'function') return false;
      const input = target.closest('input, textarea, select, [contenteditable="true"]');
      return Boolean(input && document.activeElement === input);
    };

    const findHorizontalScrollableAncestor = (target) => {
      let node = target;
      while (node && node !== document.body) {
        if (node.scrollWidth > node.clientWidth + 6) {
          const overflowX = window.getComputedStyle(node).overflowX;
          if (overflowX === 'auto' || overflowX === 'scroll') return node;
        }
        node = node.parentElement;
      }
      return null;
    };

    const canScrollerMoveInDirection = (scroller, dir) => {
      if (!scroller) return false;
      if (dir === 'LEFT') {
        return scroller.scrollLeft < scroller.scrollWidth - scroller.clientWidth - 4;
      }
      if (dir === 'RIGHT') {
        return scroller.scrollLeft > 4;
      }
      return false;
    };

    const isCanvasTarget = (target) => {
      if (!target || typeof target.closest !== 'function') return false;
      const canvas = target.closest('canvas');
      if (!canvas) return false;
      if (canvas.getAttribute('data-allow-horizontal-swipe') === 'true') return false;
      return true;
    };

    const shouldIgnoreHomeCenterTarget = (target) => {
      if (!target || typeof target.closest !== 'function') return false;
      if (target.closest(`${HARD_NO_SWIPE_SELECTOR}, canvas`) || isActivelyFocusedInput(target)) {
        return true;
      }
      return Boolean(findHorizontalScrollableAncestor(target));
    };

    const beginGesture = (x, y, target, isTouch, event) => {
      if (event?.defaultPrevented) {
        viewportTouchStartRef.current = null;
        return;
      }
      if (swipeStateRef.current.hasModalOpen) {
        viewportTouchStartRef.current = null;
        return;
      }
      if (target?.closest?.(HARD_NO_SWIPE_SELECTOR) || isActivelyFocusedInput(target)) {
        viewportTouchStartRef.current = null;
        return;
      }

      const vh = window.innerHeight || 844;
      const inTopBand = y <= 76 && !target?.closest?.('#have2want-main-header');
      const inBottomBand = vh - y <= 84;
      const inBottom20 = y > vh * 0.80;
      const isHome = swipeStateRef.current.horizontalIndex === HOME_HORIZONTAL_INDEX;
      const isCanvas = isCanvasTarget(target);
      const horizontalScroller = findHorizontalScrollableAncestor(target);
      const isInteractiveControl = Boolean(
        target?.closest?.('button, a, input, select, textarea, [data-no-swipe="true"]')
      );

      if (isHome) {
        const inSwipeBand = inTopBand || inBottomBand || inBottom20;
        if (!inSwipeBand && shouldIgnoreHomeCenterTarget(target)) {
          viewportTouchStartRef.current = null;
          return;
        }
        if (inSwipeBand && (horizontalScroller || isInteractiveControl)) {
          viewportTouchStartRef.current = null;
          return;
        }
      }

      viewportTouchStartRef.current = {
        x,
        y,
        lastX: x,
        lastY: y,
        target,
        isTouch,
        inTopBand,
        inBottomBand,
        inBottom20,
        isCanvas,
        horizontalScroller,
      };
    };

    const finishGesture = (x, y, isTouch, event) => {
      const start = viewportTouchStartRef.current;
      viewportTouchStartRef.current = null;
      if (!start || start.isTouch !== isTouch || event?.defaultPrevented) return;

      const now = Date.now();
      if (now - lastSwipeNavAtRef.current < 260) return;

      const dx = x - start.x;
      const dy = y - start.y;
      const dir = classifySwipeDirection(dx, dy, SWIPE_THRESHOLD_PX);
      if (!dir) return;

      if (!isTouch) {
        const selectedText = window.getSelection?.()?.toString?.() || '';
        if (selectedText.trim().length > 0) return;
      }

      const { horizontalIndex: hIdx, verticalLevel: vLvl } = swipeStateRef.current;

      if (dir === 'LEFT' || dir === 'RIGHT') {
        if (start.horizontalScroller && canScrollerMoveInDirection(start.horizontalScroller, dir)) {
          return;
        }
        if (hIdx === HOME_HORIZONTAL_INDEX && start.isCanvas && !start.inBottom20 && !start.inBottomBand) {
          return;
        }
        lastSwipeNavAtRef.current = now;
        setHorizontal(wrapHorizontalIndex(hIdx + (dir === 'LEFT' ? 1 : -1)));
        return;
      }

      // Ruota verticale continua attiva SOLO partendo da HOME
      if (hIdx === HOME_HORIZONTAL_INDEX && (dir === 'UP' || dir === 'DOWN')) {
        if (start.inTopBand || start.inBottomBand) {
          lastSwipeNavAtRef.current = now;
          setVertical(wrapVerticalLevel(vLvl + (dir === 'UP' ? 1 : -1)));
        } else if (vLvl === 3 && dir === 'DOWN') {
          const scrollable = start.target?.closest?.('.overflow-y-auto');
          if (!scrollable || scrollable.scrollTop <= 4) {
            lastSwipeNavAtRef.current = now;
            setVertical(wrapVerticalLevel(vLvl - 1));
          }
        }
      }
    };

    const clearGesture = () => {
      viewportTouchStartRef.current = null;
    };

    const onWindowTouchStart = (e) => {
      if (e.touches?.length !== 1) {
        clearGesture();
        return;
      }
      const t = e.touches[0];
      beginGesture(t.clientX, t.clientY, e.target, true, e);
    };

    const onWindowTouchMove = (e) => {
      const start = viewportTouchStartRef.current;
      if (!start || !start.isTouch || e.touches?.length !== 1) return;
      const t = e.touches[0];
      start.lastX = t.clientX;
      start.lastY = t.clientY;
    };

    const onWindowTouchEnd = (e) => {
      const t = e.changedTouches?.[0];
      if (!t) {
        clearGesture();
        return;
      }
      finishGesture(t.clientX, t.clientY, true, e);
    };

    const onWindowTouchCancel = (e) => {
      const start = viewportTouchStartRef.current;
      if (start && start.isTouch && Number.isFinite(start.lastX) && Number.isFinite(start.lastY)) {
        finishGesture(start.lastX, start.lastY, true, e);
      } else {
        clearGesture();
      }
    };

    const onWindowPointerDown = (e) => {
      if (e.pointerType === 'touch' || e.button !== 0) return;
      beginGesture(e.clientX, e.clientY, e.target, false, e);
    };

    const onWindowPointerUp = (e) => {
      if (e.pointerType === 'touch') return;
      finishGesture(e.clientX, e.clientY, false, e);
    };

    window.addEventListener('touchstart', onWindowTouchStart, { passive: true, capture: true });
    window.addEventListener('touchmove', onWindowTouchMove, { passive: true, capture: true });
    window.addEventListener('touchend', onWindowTouchEnd, { passive: true, capture: true });
    window.addEventListener('touchcancel', onWindowTouchCancel, { passive: true, capture: true });
    window.addEventListener('pointerdown', onWindowPointerDown, { passive: true, capture: true });
    window.addEventListener('pointerup', onWindowPointerUp, { passive: true, capture: true });
    window.addEventListener('pointercancel', clearGesture, { passive: true, capture: true });
    return () => {
      window.removeEventListener('touchstart', onWindowTouchStart, { capture: true });
      window.removeEventListener('touchmove', onWindowTouchMove, { capture: true });
      window.removeEventListener('touchend', onWindowTouchEnd, { capture: true });
      window.removeEventListener('touchcancel', onWindowTouchCancel, { capture: true });
      window.removeEventListener('pointerdown', onWindowPointerDown, { capture: true });
      window.removeEventListener('pointerup', onWindowPointerUp, { capture: true });
      window.removeEventListener('pointercancel', clearGesture, { capture: true });
    };
  }, [setHorizontal, setVertical]);

  // Navigazione da tastiera per accessibilità e desktop (torta continua + ruota verticale da HOME)
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) {
        return;
      }
      if (isPiHubOpen || isCarpoolModalOpen || isStreetViewOpen || isRadarModalOpen || selectedExternalPlace) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setHorizontal(wrapHorizontalIndex(horizontalIndex - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setHorizontal(wrapHorizontalIndex(horizontalIndex + 1));
      } else if (e.key === 'ArrowUp' && horizontalIndex === HOME_HORIZONTAL_INDEX) {
        e.preventDefault();
        setVertical(wrapVerticalLevel(verticalLevel + 1));
      } else if (e.key === 'ArrowDown' && horizontalIndex === HOME_HORIZONTAL_INDEX) {
        e.preventDefault();
        setVertical(wrapVerticalLevel(verticalLevel - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    horizontalIndex,
    verticalLevel,
    setHorizontal,
    setVertical,
    isPiHubOpen,
    isCarpoolModalOpen,
    isStreetViewOpen,
    isRadarModalOpen,
    selectedExternalPlace,
  ]);

  const isHomeActive = horizontalIndex === HOME_HORIZONTAL_INDEX;
  const isGloboVisible = isHomeActive && (verticalLevel === 0 || verticalLevel === 1);
  const isUrbanoVisible = isHomeActive && verticalLevel === 2;
  const isMeteoVisible = isHomeActive && verticalLevel === 3;

  const enrichedMerchantModal = useMemo(() => {
    if (!selectedMerchantModal) return null;
    return {
      ...selectedMerchantModal,
      flyerUrl:
        selectedMerchantModal.flyerUrl ||
        (selectedMerchantModal.hasAd || selectedMerchantModal.isAd
          ? h2wCommercialAds.find((ad) => ad.merchantId === selectedMerchantModal.id || ad.placement === 'BANNER')?.mediaUrl
          : h2wCommercialAds.find((ad) => ad.merchantId === selectedMerchantModal.id)?.mediaUrl),
      videoAdUrl:
        selectedMerchantModal.videoAdUrl ||
        h2wCommercialAds.find((ad) => ad.merchantId === selectedMerchantModal.id && ad.videoUrl)?.videoUrl,
    };
  }, [selectedMerchantModal, h2wCommercialAds]);

  const currentPageDef = getHorizontalPage(horizontalIndex);
  const currentVertDef = getVerticalLevelDef(verticalLevel);

  return (
    <div
      data-horizontal-page={currentPageDef.id}
      data-horizontal-index={horizontalIndex}
      data-vertical-level={isHomeActive ? currentVertDef.id : 'NONE'}
      data-vertical-index={isHomeActive ? verticalLevel : -1}
      className={
        isFullscreenMap
          ? 'fixed inset-0 z-50 w-screen h-screen bg-black overflow-hidden select-none flex flex-col text-white'
          : 'relative w-full h-full flex-1 min-h-0 bg-black overflow-hidden select-none flex flex-col text-white'
      }
    >
      {/* Area Principale ⊥ */}
      <div className="w-full flex-1 relative z-0 overflow-hidden min-h-0 flex flex-col">

        {/* ================================================================
            CENTRO (INDICE 6): HOME — ASSE VERTICALE DEI 4 GLOBI (0, +1, +2, +3)
            SINGOLA ISTANZA PERSISTENTE DI <Globo3D /> MAI SMONTATA!
           ================================================================ */}
        <div
          id="inverted-t-page-home"
          className={isHomeActive ? 'absolute inset-0 z-10 visible' : 'absolute inset-0 z-0 invisible pointer-events-none'}
        >
          {/* Istanza Unica Persistente Globo3D (Livello 0 Fotografico, +1 Geopolitico, +3 Meteo Radar/Nubi) */}
          <div
            id="inverted-t-globo-persistent-layer"
            className={
              isGloboVisible
                ? 'absolute inset-0 z-10 visible pointer-events-auto'
                : 'absolute inset-0 z-0 invisible pointer-events-none'
            }
          >
            <Globo3D
              listings={filteredListings}
              allListings={countryScopedListings}
              onSelectListing={handleBuildingSelect}
              sponsoredBusinesses={countryScopedBusinesses}
              onSelectSponsor={(biz) => {
                setSelectedMerchantModal(biz);
                setHorizontal(3);
                toast.success(`🏪 Vetrina Annunci: ${biz.name}`);
              }}
              activeChannel={verticalLevel === 3 ? 'WEATHER' : activeSatellite}
              onSelectChatUser={(user) => {
                setVoiceChatRecipient({
                  name: user.name,
                  role: user.gender === 'woman' ? 'Pioneer Donna 👩' : 'Pioneer Uomo 👨',
                  intro: `Ciao! Sono ${user.name}. ${user.status || 'Disponibile per scambi locali e contatto P2P!'}`,
                });
                setLinkedChatListing(null);
                setChatInitialTab('CHAT');
                setHorizontal(5);
                toast.success(`💬 Chat Pioneer: ${user.name}`);
              }}
              onCountrySelect={(country) => {
                const matched = handleCountrySelection(country);
                if (matched && onSelectCountry) onSelectCountry(matched);
              }}
              onZoneIdentified={handleZoneIdentified}
              onZoneZoomArrived={handleZoneZoomArrived}
              selectedCountryId={selectedCountryId || selectedCountry?.id || identifiedZone?.id}
              resetWorldTrigger={resetWorldTrigger + internalResetTrigger}
              focusItalyTrigger={focusItalyTrigger}
              onEnterUrban3D={handleExploreUrban3D}
              isGeoMode={verticalLevel === 1}
              isPaused={!isGloboVisible}
              isFullscreen={isFullscreenMap}
              onToggleFullscreen={handleToggleFullscreen}
              focusedSatelliteId={focusedSatelliteId}
              focusSatelliteTrigger={focusSatelliteTrigger}
              isolatedSatelliteId={isolatedSatelliteId}
              onIsolateSatellite={handleIsolateSatelliteOnGlobe}
              onClearSatelliteIsolation={handleClearSatelliteIsolation}
              onOpenSatellite={(satIdentifier) => {
                if (satIdentifier === 'FLEET_CONTROLS') {
                  setIsOrbitalHubOpen(true);
                  return;
                }
                const resolved = resolveSatelliteToInvertedT(satIdentifier);
                navigateByInvertedTRoute(satIdentifier);
                const label =
                  typeof resolved.verticalLevel === 'number' && resolved.horizontalIndex === HOME_HORIZONTAL_INDEX
                    ? getVerticalLevelDef(resolved.verticalLevel).label
                    : getHorizontalPage(resolved.horizontalIndex).label;
                toast.success(`🛰️ Apertura diretta: ${label}`);
              }}
            />
          </div>

          <OrbitalSatellitesHub
            showFloatingDock={false}
            isOpen={isOrbitalHubOpen}
            onOpenChange={setIsOrbitalHubOpen}
            selectedSatelliteId={orbitalHubSatId}
            isolatedSatelliteId={isolatedSatelliteId}
            onLaunchSatellite={(satId) => {
              navigateByInvertedTRoute(satId);
            }}
            onFocusSatelliteOnGlobe={(satId) => {
              setFocusedSatelliteId(satId);
              setFocusSatelliteTrigger((prev) => prev + 1);
            }}
            onIsolateSatellite={handleIsolateSatelliteOnGlobe}
            onShowAllSatellites={handleClearSatelliteIsolation}
          />



          {/* LIVELLO +2: MAPPA (Globo 3D -> Mappa Stradale HD Globale, barra unica gestita da Urbano3D) */}
          {hasMountedUrbano && (
            <div
              id="inverted-t-level-mappa"
              className={
                isUrbanoVisible
                  ? 'absolute inset-0 z-20 visible pointer-events-auto flex flex-col'
                  : 'absolute inset-0 z-0 invisible pointer-events-none flex flex-col'
              }
            >
              <Urbano3D
                centroLat={safeGeoContext.coords?.lat ?? null}
                centroLng={safeGeoContext.coords?.lng ?? null}
                lat={safeGeoContext.coords?.lat ?? null}
                lng={safeGeoContext.coords?.lng ?? null}
                onBazarSelect={handleBuildingSelect}
                countryName={selectedCountry?.name || safeGeoContext.label}
                isFullscreen={isFullscreenMap}
                onToggleFullscreen={handleToggleFullscreen}
                activeChannel={activeSatellite}
                placeData={
                  selectedCountry && isSafeCoordinates(safeGeoContext.coords?.lat, safeGeoContext.coords?.lng)
                    ? {
                        name: selectedCountry.capital || selectedCountry.name,
                        displayName: selectedCountry.capital
                          ? `${selectedCountry.capital}, ${selectedCountry.name}`
                          : selectedCountry.name,
                        countryName: selectedCountry.name,
                        countryCode: selectedCountry.code || 'GLOBO',
                        flag: selectedCountry.flag,
                        language: selectedCountry.language || { name: selectedCountry.lang || 'Lingua Locale' },
                        currency: selectedCountry.currencyData || { code: 'PI', symbol: 'π', name: 'Pi Coin' },
                        lat: safeGeoContext.coords.lat,
                        lng: safeGeoContext.coords.lng,
                        timezone: selectedCountry.timezone,
                      }
                    : null
                }
                onLocationChange={(place) => {
                  const safe = extractSafeCoords(place);
                  if (safe) {
                    setTargetCoords(safe);
                  }
                }}
                filter={filter}
                filteredListings={filteredListings}
                onSelectListing={handleBuildingSelect}
                selectedListing={selectedListing}
                onBackToGlobe={() => setVertical(0)}
                sponsoredBusinesses={countryScopedBusinesses}
                onOpenVoiceChat={handleOpenVoiceChatForStore}
                onSelectExternalPlace={(place) => setSelectedExternalPlace(place)}
                onOpenZoneAnnouncements={() => {
                  setZoneModalOverride(null);
                  setIsRadarModalOpen(true);
                }}
                onOpenWeather={() => setVertical(3)}
                externalPickupTarget={pickupRouteTarget}
                onSheetOpenChange={setUrbanoSheetOpen}
                defianceVideos={countryScopedCreatorVideos}
                commercialAds={countryScopedCommercialAds}
                externalFocusEntity={externalFocusEntity}
                onOpenListingDetail={(item) => {
                  if (!item?.id) return;
                  setFocusedListingState({ id: item.id, trigger: Date.now() });
                  setMarketplaceInitialSection('CATALOGO');
                  setHorizontal(7);
                }}
                onOpenPulseVideo={(vid) => {
                  setFocusedPulseState({ id: vid?.id || null, trigger: Date.now() });
                  setDefianceSubTab('HUB');
                  setHorizontal(4);
                }}
                onVerifyPrice={(q) => handleOpenTrackTrickWithQuery(q)}
                onOpenCreatorAds={() => {
                  setPubblicitaSubTab('STUDIO');
                  setHorizontal(2);
                }}
                onOpenActionFlow={() => setHorizontal(12)}
              />
            </div>
          )}

          {/* LIVELLO +3: METEO (Cartina Meteo Reale Paese, Radar Doppler, Vento, Mare, Neve & Effetti) */}
          {isMeteoVisible && (
            <div
              id="inverted-t-level-meteo"
              className="absolute inset-0 z-20 pointer-events-auto flex flex-col"
            >
              <MeteoLevel
                place={safeWeatherPlace}
                country={selectedCountry}
                listings={countryScopedListings}
                businesses={countryScopedBusinesses}
                weatherEffectsEnabled={weatherEffectsEnabled}
                onToggleWeatherEffects={(nextEnabled) => setWeatherEffectsEnabled(Boolean(nextEnabled))}
                onOpenCountrySelector={onOpenCountrySelector}
                onSelectListing={handleBuildingSelect}
                onBackToGlobe={() => setVertical(0)}
                onSheetOpenChange={setMeteoSheetOpen}
              />
            </div>
          )}
        </div>

        {/* ================================================================
            PAGINA 0: SOCCORSO
           ================================================================ */}
        {visitedPages.has(0) && (
          <div
            id="inverted-t-page-soccorso"
            className={horizontalIndex === 0 ? 'absolute inset-0 z-10 flex flex-col min-h-0 overflow-hidden pt-0 pb-0 bg-zinc-950' : 'hidden'}
          >
            <WorldEmergencyModal
              isOpen={true}
              embedded={true}
              onClose={() => setHorizontal(HOME_HORIZONTAL_INDEX)}
              defaultCountryCode={safeGeoContext.countryCode}
            />
          </div>
        )}

        {/* ================================================================
            PAGINA 3: VETRINA PIN
           ================================================================ */}
        {visitedPages.has(3) && (
          <div
            id="inverted-t-page-vetrina-pin"
            className={horizontalIndex === 3 ? 'absolute inset-0 z-10 flex flex-col min-h-0 overflow-hidden pt-0 pb-0 bg-zinc-950' : 'hidden'}
          >
            <MerchantDetailModal
              isOpen={true}
              embedded={true}
              onClose={() => setSelectedMerchantModal(null)}
              businesses={countryScopedBusinesses}
              countryCode={selectedCountry?.code || safeGeoContext.countryCode || 'GLOBAL'}
              selectedBusiness={enrichedMerchantModal}
              onSelectBusiness={(biz) => setSelectedMerchantModal(biz)}
              onOpenVoiceChat={(biz) => handleOpenVoiceChatForStore(biz)}
              onFlyToBusiness={(biz) => {
                const coords = extractSafeCoords(biz);
                if (coords) {
                  setTargetCoords(coords);
                  setHasMountedUrbano(true);
                  setHorizontal(HOME_HORIZONTAL_INDEX);
                  setVertical(2);
                } else {
                  toast.error(`Coordinate non disponibili per ${biz?.name || 'questa attività'}`);
                }
              }}
              onOpenPromoteModal={() => {
                setPubblicitaSubTab('SPONSOR');
                setHorizontal(2);
              }}
            />
          </div>
        )}

        {/* ================================================================
            PAGINA 2: PUBBLICITÀ
           ================================================================ */}
        {visitedPages.has(2) && (
          <div
            id="inverted-t-page-pubblicita"
            className={horizontalIndex === 2 ? 'absolute inset-0 z-10 flex flex-col min-h-0 overflow-hidden pt-0 pb-0 bg-zinc-950' : 'hidden'}
          >
            <PubblicitaPage
              initialSubTab={pubblicitaSubTab}
              onAddSponsoredBusiness={handleAddSponsoredBusiness}
              h2wCommercialAds={h2wCommercialAds}
              onAddCommercialAd={(ad) =>
                setH2wCommercialAds((prev) => [
                  { ...ad, ...(ad?.countryCode ? {} : activeCountryIso ? { countryCode: activeCountryIso } : {}) },
                  ...prev.slice(0, 11),
                ])
              }
              onRemoveCommercialAd={(adId) => setH2wCommercialAds((prev) => prev.filter((item) => item.id !== adId))}
              currentLocation={{
                lat: safeGeoContext.coords?.lat ?? null,
                lng: safeGeoContext.coords?.lng ?? null,
                city: selectedCountry?.name || savedUserCity || '',
                region: selectedCountry?.name || '',
                countryCode: selectedCountry?.code || '',
              }}
              currentUserId={currentProfile?.id || 'current_user'}
            />
          </div>
        )}

        {/* ================================================================
            PAGINA 4: DEFIANCE
           ================================================================ */}
        {visitedPages.has(4) && (
          <div
            id="inverted-t-page-defiance"
            className={horizontalIndex === 4 ? 'absolute inset-0 z-10 flex flex-col min-h-0 overflow-hidden pt-0 pb-0 bg-black' : 'hidden'}
          >
            <DefiancePage
              initialSubTab={defianceSubTab}
              currentCountryCode={selectedCountry?.code || 'GLOBAL'}
              currentLocation={{
                lat: safeGeoContext.coords?.lat ?? null,
                lng: safeGeoContext.coords?.lng ?? null,
                city: selectedCountry?.name || savedUserCity || '',
              }}
              defianceCreatorVideos={defianceCreatorVideos}
              focusedVideoId={focusedPulseState.id}
              focusedVideoTrigger={focusedPulseState.trigger}
              onLocateVideoOnMap={(vid) => handleLocateEntityOnMap('pulse_video', vid)}
              onVerifyVideoPrice={(vid) => handleOpenTrackTrickWithQuery(vid?.title || '')}
              onOpenCreatorChat={(vid) => {
                setVoiceChatRecipient({
                  name: vid?.creator || 'Creator DefiancePulse',
                  role: 'Creator DefiancePulse ⚡',
                  intro: `Ciao! Ti contatto per il video "${vid?.title || 'DefiancePulse'}".`,
                });
                setLinkedChatListing(null);
                setChatInitialTab('CHAT');
                setHorizontal(5);
              }}
              onAddCreatorVideo={(video) =>
                setDefianceCreatorVideos((prev) => [
                  { ...video, ...(video?.countryCode ? {} : activeCountryIso ? { countryCode: activeCountryIso } : {}) },
                  ...prev.slice(0, 11),
                ])
              }
              currentUserId={currentProfile?.id || 'current_user'}
              username={currentProfile?.username || '@creator_defiance'}
              onCloseToHome={() => setHorizontal(HOME_HORIZONTAL_INDEX)}
            />
          </div>
        )}

        {/* ================================================================
            PAGINA 5: CHAT
           ================================================================ */}
        {visitedPages.has(5) && (
          <div
            id="inverted-t-page-chat"
            className={horizontalIndex === 5 ? 'absolute inset-0 z-10 flex flex-col min-h-0 overflow-hidden pt-0 pb-0 bg-zinc-950' : 'hidden'}
          >
            <PiChatUnifiedHub
              isOpen={true}
              embedded={true}
              onClose={() => setHorizontal(HOME_HORIZONTAL_INDEX)}
              initialTab={chatInitialTab}
              chatRoomId={videoChatTarget.roomId || 'h2w_p2p'}
              recipientName={chatInitialTab === 'VIDEO' ? videoChatTarget.name : voiceChatRecipient.name}
              recipientRole={voiceChatRecipient.role}
              initialVoiceIntro={voiceChatRecipient.intro}
              currentUserId={currentProfile?.id || 'pioneer_local'}
              linkedListing={linkedChatListing}
            />
          </div>
        )}

        {/* ================================================================
            PAGINA 7: MARKETPLACE / MARKET INTERNO UNIFICATO
           ================================================================ */}
        {visitedPages.has(7) && (
          <div
            id="inverted-t-page-marketplace"
            className={horizontalIndex === 7 ? 'absolute inset-0 z-10 flex flex-col min-h-0 overflow-hidden pt-0 pb-0 bg-black' : 'hidden'}
          >
            <GlobalMarketplaceView
              embedded={true}
              listings={countryScopedListings}
              initialSection={marketplaceInitialSection}
              initialIntentFilter={filter}
              externalSearchQuery={searchQuery}
              externalCategory={selectedCategory}
              internalMerchants={countryScopedBusinesses}
              countryCode={selectedCountry?.code || safeGeoContext.countryCode || 'GLOBAL'}
              countryName={selectedCountry?.name || ''}
              focusedListingId={focusedListingState.id}
              focusedListingTrigger={focusedListingState.trigger}
              onLocateListing={(item) => handleLocateEntityOnMap('listing', item)}
              onVerifyListingPrice={(item) => handleOpenTrackTrickWithQuery(item?.title || '')}
              onOpenChatWithSeller={(item) => {
                setLinkedChatListing(
                  item
                    ? {
                        id: String(item.id || ''),
                        title: item.title || '',
                        authorName: item.authorName || item.author?.username || item.authorUsername || '',
                        priceLabel:
                          typeof item.piPrice === 'number' && item.piPrice > 0
                            ? `${item.piPrice} π`
                            : undefined,
                      }
                    : null
                );
                setVoiceChatRecipient({
                  name: item?.authorName || item?.author?.username || item?.title || 'Venditore P2P',
                  role: 'Pioneer Marketplace 🛍️',
                  intro: `Ciao! Sono interessato a "${item?.title || 'questo annuncio'}".`,
                });
                setChatInitialTab('CHAT');
                setHorizontal(5);
              }}
              onSelectListingForTrade={(listing) => {
                setLinkedChatListing(
                  listing
                    ? {
                        id: String(listing.id || ''),
                        title: listing.title || '',
                        authorName: listing.authorName || listing.author?.username || listing.authorUsername || '',
                        priceLabel:
                          typeof listing.piPrice === 'number' && listing.piPrice > 0
                            ? `${listing.piPrice} π`
                            : undefined,
                      }
                    : null
                );
                setVoiceChatRecipient({
                  name: listing?.authorName || listing?.author?.username || listing?.title || 'Venditore P2P',
                  role: 'Pioneer Marketplace 🛍️',
                  intro: `Ciao! Sono interessato a "${listing?.title || 'questo annuncio'}".`,
                });
                setChatInitialTab('CHAT');
                setHorizontal(5);
              }}
              onReportAbuse={onReportAbuse}
              onBack={() => setHorizontal(HOME_HORIZONTAL_INDEX)}
              currentUser={currentProfile}
              onAddWantListing={(listing) => {
                if (onAddListing) onAddListing(listing);
                setHorizontal(HOME_HORIZONTAL_INDEX);
              }}
            />
          </div>
        )}

        {/* ================================================================
            PAGINA 9: PRODOTTI DEL MONDO (Catalogo Fisico Globale in Pi Coin)
           ================================================================ */}
        {visitedPages.has(9) && (
          <div
            id="inverted-t-page-prodotti-mondo"
            className={horizontalIndex === 9 ? 'absolute inset-0 z-10 flex flex-col min-h-0 overflow-hidden pt-0 pb-0 bg-zinc-950' : 'hidden'}
          >
            <ProdottiMondoPage
              externalSearchQuery={searchQuery}
              externalCategory={selectedCategory === 'ALL' ? 'ALL' : selectedCategory}
              currentUser={currentProfile}
              internalMerchants={countryScopedBusinesses}
              countryCode={selectedCountry?.code || safeGeoContext.countryCode || 'GLOBAL'}
              countryName={selectedCountry?.name || ''}
              onSelectMerchant={(biz) => {
                setSelectedMerchantModal(biz);
                setHorizontal(3);
              }}
              onLocateMerchant={(biz) => {
                const coords = extractSafeCoords(biz);
                if (coords) {
                  setTargetCoords(coords);
                  setHasMountedUrbano(true);
                  setHorizontal(HOME_HORIZONTAL_INDEX);
                  setVertical(2);
                } else {
                  toast.error(`Coordinate non disponibili per ${biz?.name || 'questa attività'}`);
                }
              }}
              onVerifyProduct={(prod) => handleOpenTrackTrickWithQuery(prod?.title || prod?.sku || '')}
              onOpenMarketplace={() => setHorizontal(7)}
              onLocateOnMap={() => {
                setHasMountedUrbano(true);
                setHorizontal(HOME_HORIZONTAL_INDEX);
                setVertical(2);
              }}
            />
          </div>
        )}

        {/* ================================================================
            PAGINA 11: TRACK & TRICK — radar antifrode autonomo, tra Market Esterni e ActionFlow Hub
           ================================================================ */}
        {visitedPages.has(11) && (
          <div
            id="inverted-t-page-tracktrick"
            className={horizontalIndex === 11 ? 'absolute inset-0 z-10 flex flex-col min-h-0 overflow-hidden pt-0 pb-0 bg-[#0a0800]' : 'hidden'}
          >
            <TrackTrickPage
              embedded={true}
              isOpen={true}
              listings={countryScopedListings}
              initialQuery={trackTrickQueryState.query}
              initialQueryTrigger={trackTrickQueryState.trigger}
              geoLabel={safeGeoContext.label}
              countryCode={selectedCountry?.code || safeGeoContext.countryCode}
              onLocateOfferOnMap={(q) => {
                setHasMountedUrbano(true);
                setHorizontal(HOME_HORIZONTAL_INDEX);
                setVertical(2);
                if (q) toast.info(`Mappa aperta per "${q}"`);
              }}
              onOpenLocalMarket={() => setHorizontal(7)}
              onOpenExternalMarket={() => setHorizontal(10)}
            />
          </div>
        )}

        {/* ================================================================
            PAGINA 10: MARKET ESTERNI
           ================================================================ */}
        {visitedPages.has(10) && (
          <div
            id="inverted-t-page-market-esterni"
            className={horizontalIndex === 10 ? 'absolute inset-0 z-10 flex flex-col min-h-0 overflow-hidden pt-0 pb-0 bg-zinc-950' : 'hidden'}
          >
            <MarketEsterniPage
              externalSearchQuery={externalSearchQuery}
              onChangeSearchQuery={setExternalSearchQuery}
              externalCountryCode={externalCountryCode}
              onChangeCountryCode={setExternalCountryCode}
            />
          </div>
        )}

        {/* ================================================================
            PAGINA 8: KM0
           ================================================================ */}
        {visitedPages.has(8) && (
          <div
            id="inverted-t-page-km0"
            className={horizontalIndex === 8 ? 'absolute inset-0 z-10 flex flex-col min-h-0 overflow-hidden pt-0 pb-0 bg-zinc-950' : 'hidden'}
          >
            <VetrinaKmZero
              isOpen={true}
              embedded={true}
              onClose={() => setHorizontal(HOME_HORIZONTAL_INDEX)}
              currentUser={currentProfile}
              countryCode={selectedCountry?.code || 'GLOBAL'}
              userLocationLabel={safeGeoContext.label}
              userCoords={safeGeoContext.coords}
              internalMerchants={countryScopedBusinesses}
              onSelectMerchant={(biz) => {
                setSelectedMerchantModal(biz);
                setHorizontal(3);
              }}
              onLocateMerchant={(biz) => {
                const coords = extractSafeCoords(biz);
                if (coords) {
                  setTargetCoords(coords);
                  setHasMountedUrbano(true);
                  setHorizontal(HOME_HORIZONTAL_INDEX);
                  setVertical(2);
                } else {
                  toast.error(`Coordinate non disponibili per ${biz?.name || 'questa attività'}`);
                }
              }}
              onPickupRoute={handleKmZeroPickupRoute}
              onOpenChat={(merchantId) =>
                handleOpenVoiceChatForStore({
                  name: `Produttore Km Zero (${merchantId})`,
                  badge: 'Filiera Km 0 Verificata',
                })
              }
            />
          </div>
        )}

        {/* ================================================================
            PAGINA 12: ACTIONFLOW
           ================================================================ */}
        {visitedPages.has(12) && (
          <div
            id="inverted-t-page-actionflow"
            className={horizontalIndex === 12 ? 'absolute inset-0 z-10 flex flex-col min-h-0 overflow-hidden pt-0 pb-0 bg-zinc-950' : 'hidden'}
          >
            <ActionFlowHubModal
              isOpen={true}
              embedded={true}
              geoLabel={safeGeoContext.label}
              countryCode={safeGeoContext.countryCode}
              onClose={() => setHorizontal(HOME_HORIZONTAL_INDEX)}
              onOpenTrackTrickPage={() => setHorizontal(11)}
              onLocateOnMap={() => {
                setHasMountedUrbano(true);
                setHorizontal(HOME_HORIZONTAL_INDEX);
                setVertical(2);
              }}
              onOpenMarketplace={() => setHorizontal(7)}
            />
          </div>
        )}

        {/* ================================================================
            PAGINA 1: PROFILO
           ================================================================ */}
        {visitedPages.has(1) && (
          <div
            id="inverted-t-page-profilo"
            className={horizontalIndex === 1 ? 'absolute inset-0 z-10 flex flex-col min-h-0 overflow-hidden pt-0 pb-0 bg-zinc-950' : 'hidden'}
          >
            <ProfileWalletModal
              isOpen={true}
              embedded={true}
              onClose={() => setHorizontal(HOME_HORIZONTAL_INDEX)}
              savedCity={savedUserCity}
              onSaveCity={
                onSaveUserCity ||
                ((city) => {
                  try {
                    if (city) localStorage.setItem('h2w_saved_city', String(city));
                  } catch {
                    // storage safe
                  }
                  toast.success(`Città salvata: ${city || 'non impostata'}`);
                })
              }
              onOpenPiVerification={
                onOpenPiVerification ||
                (() => {
                  setIsPiHubOpen(true);
                })
              }
              onOpenZoneListings={() => {
                setZoneModalOverride(null);
                setIsRadarModalOpen(true);
              }}
              onOpenPiHub={() => setIsPiHubOpen(true)}
              onOpenAuthorship={onOpenAuthorship}
              onOpenCarpool={onOpenCarpool || (() => setIsCarpoolModalOpen(true))}
              onOpenGuides={onOpenGuides}
              onOpenDriveBackup={onOpenDriveBackup}
              onOpenSettings={onOpenSettings}
              onOpenSearch={onOpenSearch}
              onResetWorld={handleResetToWorld}
              onToggleDiscreetMode={onToggleDiscreetMode}
              onCycleProximity={onCycleProximity}
              isDiscreetMode={isDiscreetMode}
              proximityLabel={proximityLabel}
              initialTab={profileInitialTab}
              onOpenTrackTrickPage={() => setHorizontal(11)}
            />
          </div>
        )}
      </div>

      {/* OVERLAY DI NAVIGAZIONE SPAZIALE ⊥ (Torta continua + Ruota verticale da HOME) */}
      <InvertedTNavigatorOverlay
        horizontalIndex={horizontalIndex}
        verticalLevel={verticalLevel}
        onHorizontalChange={setHorizontal}
        onVerticalChange={setVertical}
        geoLabel={safeGeoContext.label}
        hideVerticalRail={(isMeteoVisible && meteoSheetOpen) || (isUrbanoVisible && urbanoSheetOpen)}
      />

      {/* MODALI DI SERVIZIO PRESERVATE */}

      <PiNetworkHub
        isOpen={isPiHubOpen}
        onClose={() => setIsPiHubOpen(false)}
        onOpenAdModal={() => {
          setIsPiHubOpen(false);
          setPubblicitaSubTab('SPONSOR');
          setHorizontal(2);
        }}
        onOpenRewardsHub={() => {
          setIsPiHubOpen(false);
          setProfileInitialTab('PI_ADS');
          setHorizontal(1);
        }}
      />

      <GlobalCarpoolModal
        isOpen={isCarpoolModalOpen}
        onClose={() => setIsCarpoolModalOpen(false)}
      />

      <ExternalPlaceDetailModal
        place={selectedExternalPlace}
        isOpen={Boolean(selectedExternalPlace)}
        onClose={() => setSelectedExternalPlace(null)}
        onNavigateInApp={(place) => {
          setSelectedExternalPlace(null);
          const safe = extractSafeCoords(place);
          if (safe) {
            setTargetCoords(safe);
            setHasMountedUrbano(true);
            setHorizontal(HOME_HORIZONTAL_INDEX);
            setVertical(2);
            toast.success(`🧭 Calcolo itinerario interno OSRM per ${place.name}...`);
          } else {
            toast.error(`Coordinate non disponibili per ${place?.name || 'questo luogo'}`);
          }
        }}
      />

      {isStreetViewOpen && (
        <StreetView360Modal
          isOpen={true}
          onClose={() => setIsStreetViewOpen(false)}
          lat={safeGeoContext.coords?.lat ?? null}
          lng={safeGeoContext.coords?.lng ?? null}
          cityName={selectedCountry?.name || safeGeoContext.label || 'Mondo'}
        />
      )}

      {isRadarModalOpen && (
        <RadarProximityModal
          isOpen={true}
          onClose={() => {
            setIsRadarModalOpen(false);
            setZoneModalOverride(null);
          }}
          listings={listings}
          businesses={sponsoredBusinesses}
          centerLat={zoneModalOverride?.lat ?? safeGeoContext.coords?.lat ?? null}
          centerLng={zoneModalOverride?.lng ?? safeGeoContext.coords?.lng ?? null}
          territoryLabel={zoneModalOverride?.label || selectedCountry?.name || savedUserCity || 'Area Selezionata'}
          onSelectListing={(item) => {
            setIsRadarModalOpen(false);
            handleBuildingSelect(item);
          }}
          onFlyToCoords={(lat, lng) => {
            setIsRadarModalOpen(false);
            if (isSafeCoordinates(lat, lng)) {
              setTargetCoords({ lat, lng });
              setHasMountedUrbano(true);
              setHorizontal(HOME_HORIZONTAL_INDEX);
              setVertical(2);
            } else {
              toast.error('Coordinate non valide per questa destinazione');
            }
          }}
        />
      )}

      {isBottomSheetOpen && selectedListing && (
        <ListingDetailModal
          isOpen={true}
          listing={selectedListing}
          onClose={() => setIsBottomSheetOpen(false)}
          onContactSeller={(item) => {
            setIsBottomSheetOpen(false);
            setLinkedChatListing(
              item
                ? {
                    id: String(item.id || ''),
                    title: item.title || '',
                    authorName: item.authorName || item.authorUsername || '',
                    priceLabel:
                      typeof item.piPrice === 'number' && item.piPrice > 0
                        ? `${item.piPrice} π`
                        : undefined,
                  }
                : null
            );
            setVoiceChatRecipient({
              name: item?.authorName || item?.authorUsername || item?.title || 'Venditore P2P',
              role: 'Pioneer Marketplace',
              intro: `Ciao! Sono interessato a "${item?.title || 'questo annuncio'}".`,
            });
            setChatInitialTab('CHAT');
            setHorizontal(5);
          }}
          onProposeBarter={(item) => {
            setIsBottomSheetOpen(false);
            setLinkedChatListing(
              item
                ? {
                    id: String(item.id || ''),
                    title: item.title || '',
                    authorName: item.authorName || item.authorUsername || '',
                    priceLabel:
                      typeof item.piPrice === 'number' && item.piPrice > 0
                        ? `${item.piPrice} π`
                        : undefined,
                  }
                : null
            );
            setVoiceChatRecipient({
              name: item?.authorName || item?.authorUsername || item?.title || 'Venditore P2P',
              role: 'Pioneer Marketplace',
              intro: `Ciao! Vorrei proporti un baratto P2P per "${item?.title || 'questo annuncio'}". Cosa ne pensi?`,
            });
            setChatInitialTab('CHAT');
            setHorizontal(5);
          }}
          onReport={(item) => {
            if (onReportAbuse) {
              onReportAbuse({
                targetId: item?.id || '',
                targetType: 'listing',
                reasonLabel: 'Segnalazione da scheda annuncio',
                details: item?.title || '',
              });
            }
          }}
          onLocateOnMap={(item) => {
            setIsBottomSheetOpen(false);
            handleLocateEntityOnMap('listing', item);
          }}
          onVerifyPrice={(item) => {
            setIsBottomSheetOpen(false);
            handleOpenTrackTrickWithQuery(item?.title || item?.sku || '');
          }}
        />
      )}
    </div>
  );
}
