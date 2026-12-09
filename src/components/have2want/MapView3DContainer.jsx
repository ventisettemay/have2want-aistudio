// HAVE2WANT PLUS — T Rovesciata (Riorganizzazione Strutturale ⊥)
// Motore unico a 4 livelli verticali (0: HOME Globo, +1: Geopolitico, +2: Mappa 3D, +3: Meteo Live)
// e 11 pagine orizzontali con HOME al centro (indice 5), singola istanza persistente di Globo3D.

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Globo3D from './Globo3D';
import Urbano3D from './Urbano3D';
import PiChatUnifiedHub from './PiChatUnifiedHub';
import RadarProximityModal from './RadarProximityModal';
import PiNetworkHub from './PiNetworkHub';
import { PioneerRewardsHubModal } from './PioneerRewardsHubModal';
import ExternalPlaceDetailModal from './ExternalPlaceDetailModal';
import VetrinaKmZero from './VetrinaKmZero';
import { GlobalMarketplaceView } from './GlobalMarketplaceView';
import SupplyCompareHub from './SupplyCompareHub';
import LiveWeatherModal from './LiveWeatherModal';
import StreetView360Modal from './StreetView360Modal';
import SpacecraftInspectorModal from './SpacecraftInspectorModal';
import ActionFlowHubModal from './ActionFlowHubModal';
import WorldEmergencyModal from './WorldEmergencyModal';
import MerchantDetailModal from './MerchantDetailModal';
import {
  PubblicitaPage,
  DefiancePage,
  MarketEsterniPage,
  InvertedTNavigatorOverlay,
} from './InvertedTPages';
import ProfileWalletModal from './ProfileWalletModal';
import { SATELLITE_TO_CHANNEL, resolveSatelliteChannel } from '@/lib/satelliteModularEngine';
import { subscribeSyncMessages } from '@/lib/freeServicesConfig';
import { COUNTRIES } from '@/data/countries';
import { ITALIAN_REGIONS } from '@/data/regions';
import { isApprovedGlobeMerchantPin } from '@/lib/globePinFilter';
import {
  WORLD_COUNTRIES,
  WORLD_ATLAS_LOOKUP,
  findCountryByNameOrCode,
  searchAnyWorldPlace,
  handleCountrySelection as selectAtlasCountryTarget,
  isValidCoord,
} from '@/lib/worldAtlas';
import { getCachedPiRealPrice, PI_REAL_PRICE_EUR } from '@/lib/piRealPriceService';
import { filterVisibleListings, setDefaultTerritoryCoordinates } from '@/lib/geoPrivacy';
import { publishShopToCloud, subscribeToCloudShops } from '@/lib/firestoreService';
import {
  HOME_HORIZONTAL_INDEX,
  isHomeHorizontalPosition,
  normalizeHorizontalPosition,
  stepHorizontalPosition,
  clampVerticalLevel,
  resolveSatelliteToInvertedT,
  isSafeCoordinates,
  extractSafeCoords,
  resolveSafeGeoContext,
  detectBrowserCountry,
  resolveViewportSwipe,
  getHorizontalPage,
  getHorizontalPageOrNull,
  getVerticalLevelDef,
} from '@/lib/invertedTNavigation';
import { toast } from 'sonner';
import {
  X,
  Maximize2,
  Minimize2,
  CloudSun,
  Layers,
} from 'lucide-react';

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
      currency: 'EUR (€)',
      language: { code: 'it-IT', name: 'Italiano' },
      currencyData: {
        code: 'EUR',
        symbol: '€',
        name: 'Euro',
        piRate: getCachedPiRealPrice()?.priceEur || PI_REAL_PRICE_EUR,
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
      currency: `${worldMatch.currency?.code || 'EUR'} (${worldMatch.currency?.symbol || '€'})`,
      language: worldMatch.language,
      currencyData: worldMatch.currency,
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
      currency: countryMatch.currency || 'EUR (€)',
      language: { name: countryMatch.lang || 'Italiano' },
      currencyData: { code: countryMatch.currency || 'EUR', symbol: '€' },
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
  onOpenAdHub,
  filter = null,
  searchQuery = '',
  viewMode = 'GLOBO',
  onViewModeChange,
  onResetFilter,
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
  onProximityPreferenceChange,
  onTriggerHandshake,
  onAddListing,
  onOpenCreateListing,
  onOpenGuides,
  onOpenTutor,
  activeSatelliteChannel = null,
  onActiveSatelliteChannelChange = null,
  focusedSatelliteId: externalFocusedSatelliteId = null,
  focusSatelliteTrigger: externalFocusSatelliteTrigger = 0,
  horizontalIndex: controlledHorizontalIndex,
  onHorizontalIndexChange,
  verticalLevel: controlledVerticalLevel,
  onVerticalLevelChange,
  isClassicMode = false,
}) {
  // Stato canonico ⊥ (Opzione 1: HOME=null centrale verticale, 11 pagine laterali 0..10)
  const [internalHIndex, setInternalHIndex] = useState(HOME_HORIZONTAL_INDEX);
  const [internalVLevel, setInternalVLevel] = useState(
    viewMode === 'URBANO_3D' ? 2 : 0
  );

  const horizontalIndex =
    controlledHorizontalIndex === undefined
      ? internalHIndex
      : normalizeHorizontalPosition(controlledHorizontalIndex);

  const verticalLevel =
    typeof controlledVerticalLevel === 'number'
      ? clampVerticalLevel(controlledVerticalLevel)
      : internalVLevel;

  // Lazy persistence delle pagine laterali già visitate (HOME è sempre montata per preservare Globo3D)
  const [visitedPages, setVisitedPages] = useState(() => new Set());
  const [hasMountedUrbano, setHasMountedUrbano] = useState(verticalLevel === 2 || viewMode === 'URBANO_3D');
  const [meteoWeatherOverlayOpen, setMeteoWeatherOverlayOpen] = useState(false);
  const [weatherTapPlace, setWeatherTapPlace] = useState(null);
  const [weatherEffectsEnabled, setWeatherEffectsEnabled] = useState(true);

  useEffect(() => {
    if (isHomeHorizontalPosition(horizontalIndex)) return;
    setVisitedPages((prev) => {
      if (prev.has(horizontalIndex)) return prev;
      const next = new Set(prev);
      next.add(horizontalIndex);
      return next;
    });
  }, [horizontalIndex]);

  useEffect(() => {
    if (isHomeHorizontalPosition(horizontalIndex) && verticalLevel === 2) {
      setHasMountedUrbano(true);
    }
  }, [horizontalIndex, verticalLevel]);

  const setHorizontal = useCallback(
    (nextIdx) => {
      const normalized = normalizeHorizontalPosition(nextIdx);
      setInternalHIndex(normalized);
      if (onHorizontalIndexChange) onHorizontalIndexChange(normalized);
    },
    [onHorizontalIndexChange]
  );

  const setVertical = useCallback(
    (nextLvl) => {
      const clamped = clampVerticalLevel(nextLvl);
      setInternalVLevel(clamped);
      if (onVerticalLevelChange) onVerticalLevelChange(clamped);
      if (clamped === 2) {
        setHasMountedUrbano(true);
        if (onViewModeChange) onViewModeChange('URBANO_3D');
      } else if (onViewModeChange) {
        onViewModeChange('GLOBO');
      }
      setMeteoWeatherOverlayOpen(false);
    },
    [onVerticalLevelChange, onViewModeChange]
  );

  // Sincronizzazione quando viewMode esterno cambia (es. HomeFeedView -> 'URBANO_3D' o 'GLOBO')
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
  const [pubblicitaSubTab, setPubblicitaSubTab] = useState('SPONSOR');
  const [defianceSubTab, setDefianceSubTab] = useState('HUB');
  const [chatInitialTab, setChatInitialTab] = useState('CHAT');
  const [profileInitialTab, setProfileInitialTab] = useState('PROFILO');
  const [marketplaceInitialSection, setMarketplaceInitialSection] = useState('CATALOGO');

  const [internalResetTrigger, setInternalResetTrigger] = useState(0);
  const [zoomMode, setZoomMode] = useState('MACRO');

  // Modulo Geografico condiviso e protetto da coordinate nulle
  const [selectedCountry, setSelectedCountry] = useState(() => resolveCountryData(selectedCountryId));
  const [targetCoords, setTargetCoords] = useState(() => getInitialTargetCoords(resolveCountryData(selectedCountryId)));
  const [isBottomSheetOpen, setIsBottomSheetOpen] = useState(false);
  const [selectedListing, setSelectedListing] = useState(null);

  const [identifiedZone, setIdentifiedZone] = useState(null);
  const [isZoomingToZone, setIsZoomingToZone] = useState(false);

  // Inserzionisti approvati H2W, Modali accessori, Stato Satelliti (zero demo statici sul globo)
  const [sponsoredBusinesses, setSponsoredBusinesses] = useState([]);
  const [selectedMerchantModal, setSelectedMerchantModal] = useState(null);
  const [isPiHubOpen, setIsPiHubOpen] = useState(false);
  const [isRewardsHubOpen, setIsRewardsHubOpen] = useState(false);
  const [isStreetViewOpen, setIsStreetViewOpen] = useState(false);
  const [isRadarModalOpen, setIsRadarModalOpen] = useState(false);
  const [videoChatTarget, setVideoChatTarget] = useState({ roomId: 'h2w_p2p', name: 'Contatto Pioneer' });
  const [selectedExternalPlace, setSelectedExternalPlace] = useState(null);
  const [activeSatellite, setActiveSatellite] = useState(null);
  const [scientificSatellite, setScientificSatellite] = useState(null);
  const [inspectorTab, setInspectorTab] = useState('INSPECTOR');
  const [focusedSatelliteId, setFocusedSatelliteId] = useState(externalFocusedSatelliteId);
  const [focusSatelliteTrigger, setFocusSatelliteTrigger] = useState(externalFocusSatelliteTrigger);

  const [externalSearchQuery, setExternalSearchQuery] = useState('offerte');
  const [externalCountryCode, setExternalCountryCode] = useState(
    () => resolveCountryData(selectedCountryId)?.code || 'GLOBAL'
  );

  const [h2wCommercialAds, setH2wCommercialAds] = useState([]);
  const [defianceCreatorVideos, setDefianceCreatorVideos] = useState([]);
  const [zoneModalOverride, setZoneModalOverride] = useState(null);

  // Rilevamento automatico leggero del Paese dal fuso/lingua del browser (utile su Pi Browser senza GPS)
  const browserDetectedCountry = useMemo(
    () => detectBrowserCountry(WORLD_COUNTRIES),
    []
  );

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

  const effectiveMapCountry = selectedCountry || identifiedZone || browserDetectedCountry || null;
  const effectiveMapCoords = useMemo(() => {
    if (safeGeoContext.coords) return safeGeoContext.coords;
    if (browserDetectedCountry && isSafeCoordinates(browserDetectedCountry.lat, browserDetectedCountry.lng)) {
      return { lat: browserDetectedCountry.lat, lng: browserDetectedCountry.lng };
    }
    return null;
  }, [safeGeoContext.coords, browserDetectedCountry]);

  const safeWeatherPlace = useMemo(() => {
    const activeMeta = weatherTapPlace || selectedCountry || identifiedZone || browserDetectedCountry;
    const latVal = isSafeCoordinates(activeMeta?.lat, activeMeta?.lng)
      ? activeMeta.lat
      : effectiveMapCoords?.lat ?? null;
    const lngVal = isSafeCoordinates(activeMeta?.lat, activeMeta?.lng)
      ? activeMeta.lng
      : effectiveMapCoords?.lng ?? null;
    const placeName = activeMeta?.capital || activeMeta?.name || safeGeoContext.label;
    const countryTitle = activeMeta?.countryName || activeMeta?.name || 'Mondo';
    return {
      name: placeName,
      displayName:
        activeMeta?.capital && activeMeta?.name && activeMeta.capital !== activeMeta.name
          ? `${activeMeta.capital}, ${activeMeta.name}`
          : placeName,
      countryName: countryTitle,
      countryCode: (activeMeta?.code || safeGeoContext.countryCode || 'GLOBAL').toString().toUpperCase(),
      flag: activeMeta?.flag || '🌍',
      lat: latVal,
      lng: lngVal,
      timezone: activeMeta?.timezone || safeGeoContext.timezone || 'UTC',
    };
  }, [weatherTapPlace, selectedCountry, identifiedZone, browserDetectedCountry, effectiveMapCoords, safeGeoContext]);

  const navigateByInvertedTRoute = useCallback(
    (routeKey) => {
      const target = resolveSatelliteToInvertedT(routeKey);
      setHorizontal(target.horizontalIndex);
      if (typeof target.verticalLevel === 'number') {
        setVertical(target.verticalLevel);
      }
      if (target.horizontalIndex === 2 && target.subTab) {
        setPubblicitaSubTab(target.subTab === 'STUDIO' ? 'STUDIO' : 'SPONSOR');
      } else if (target.horizontalIndex === 3 && target.subTab) {
        setDefianceSubTab(target.subTab === 'VIDEO_CREATOR' ? 'VIDEO_CREATOR' : 'HUB');
      } else if (target.horizontalIndex === 4 && target.subTab) {
        setChatInitialTab(target.subTab === 'VIDEO' ? 'VIDEO' : 'CHAT');
      } else if (target.horizontalIndex === 5 && target.subTab) {
        setMarketplaceInitialSection(
          target.subTab === 'CATALOGO' ? 'VENDITE_P2P' : target.subTab
        );
      } else if (target.horizontalIndex === 10 && target.subTab) {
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
        setSponsoredBusinesses((prev) => {
          const merged = new Map();
          prev.filter(isApprovedGlobeMerchantPin).forEach((b) => merged.set(b.id, b));
          cloudShops.filter(isApprovedGlobeMerchantPin).forEach((b) => merged.set(b.id, b));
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
    setIsZoomingToZone(false);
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
      setIsZoomingToZone(false);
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
      setHorizontal(4);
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
      setHorizontal(3);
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
    setChatInitialTab('CHAT');
    setHorizontal(4);
  };

  const handleAddSponsoredBusiness = (newBiz) => {
    const approvedBiz = {
      ...newBiz,
      createdInApp: true,
      approvedH2W: true,
      isApproved: true,
    };
    setSponsoredBusinesses((prev) => [approvedBiz, ...prev]);
    publishShopToCloud(approvedBiz).catch(() => {});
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
    setIsZoomingToZone(false);
    setInternalResetTrigger((prev) => prev + 1);
    if (onResetToWorld) onResetToWorld();
  };

  const filteredListings = useMemo(() => {
    let result = filterVisibleListings({
      listings,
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
  }, [listings, filter, searchQuery, safeGeoContext.coords, proximityPreference, isDiscreetMode, activeSatellite]);

  const handleZoneIdentified = (countryData) => {
    if (!countryData) return;
    const matched = resolveCountryData(countryData);
    if (!matched) return;
    setIdentifiedZone(matched);
    setIsZoomingToZone(true);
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
    setIsZoomingToZone(false);
    setIdentifiedZone(null);
    setHorizontal(HOME_HORIZONTAL_INDEX);
    setVertical(2);
  };

  const handleBuildingSelect = (item) => {
    setSelectedListing(item);
    setIsBottomSheetOpen(true);
    if (onSelectListing) {
      onSelectListing(item);
    }
  };

  // Gestione Gesture Orizzontali/Verticali cooperativa con Globo 3D / MapLibre / input / scroller
  const viewportTouchStartRef = useRef(null);
  const viewportMouseStartRef = useRef(null);
  const lastTouchEndTimeRef = useRef(0);

  const hasBlockingOverlayModal =
    isPiHubOpen ||
    isRewardsHubOpen ||
    isStreetViewOpen ||
    isRadarModalOpen ||
    Boolean(selectedExternalPlace) ||
    Boolean(scientificSatellite);

  const isHorizontalScrollContainer = (target) => {
    let node = target;
    while (node && node !== document.body) {
      if (node.scrollWidth > node.clientWidth + 6) {
        const overflowX = window.getComputedStyle(node).overflowX;
        if (overflowX === 'auto' || overflowX === 'scroll') return true;
      }
      node = node.parentElement;
    }
    return false;
  };

  const shouldIgnoreGestureTarget = (target) => {
    if (!target || typeof target.closest !== 'function') return false;
    if (
      target.closest(
        'input, textarea, select, [contenteditable="true"], [data-no-swipe="true"], #inverted-t-hud, #inverted-t-edge-left, #inverted-t-edge-right'
      )
    ) {
      return true;
    }
    return false;
  };

  const getSurfaceGestureContext = (target, clientY) => {
    const globoLayer = target?.closest?.('#inverted-t-globo-persistent-layer');
    const urbanoLayer = target?.closest?.('#inverted-t-level-mappa');
    const canvasEl = target?.closest?.('canvas');
    const isGloboCanvas = Boolean(canvasEl && globoLayer);
    const isUrbanoCanvas = Boolean(canvasEl && urbanoLayer);
    const isOtherCanvas = Boolean(canvasEl && !isGloboCanvas && !isUrbanoCanvas);
    const globeHitFlag = globoLayer
      ?.querySelector('[data-globe-hit-earth]')
      ?.getAttribute('data-globe-hit-earth');
    const hitEarth = isGloboCanvas ? globeHitFlag !== '0' : false;
    const viewportH = window.innerHeight || 844;
    const inVerticalEdgeBand = clientY <= viewportH * 0.16 || clientY >= viewportH * 0.82;

    return {
      isGloboCanvas,
      isUrbanoCanvas,
      isOtherCanvas,
      hitEarth,
      inVerticalEdgeBand,
      isHorizontalScroller: isHorizontalScrollContainer(target),
    };
  };

  const applySwipeDecision = (decision) => {
    if (!decision || !decision.axis) return;
    if (decision.restoreGlobeCamera) {
      window.dispatchEvent(new CustomEvent('h2w-restore-globe-camera'));
    }
    if (decision.axis === 'VERTICAL' && typeof decision.nextVerticalLevel === 'number') {
      setVertical(decision.nextVerticalLevel);
    } else if (decision.axis === 'HORIZONTAL' && typeof decision.nextHorizontalIndex === 'number') {
      setHorizontal(decision.nextHorizontalIndex);
    }
  };

  const handleViewportTouchStart = (e) => {
    if (e.touches?.length !== 1) {
      if (viewportTouchStartRef.current) {
        viewportTouchStartRef.current.multiTouch = true;
      }
      return;
    }
    if (hasBlockingOverlayModal || shouldIgnoreGestureTarget(e.target)) {
      viewportTouchStartRef.current = null;
      return;
    }
    const t = e.touches[0];
    const surface = getSurfaceGestureContext(e.target, t.clientY);
    viewportTouchStartRef.current = {
      x: t.clientX,
      y: t.clientY,
      startTime: performance.now(),
      target: e.target,
      multiTouch: false,
      ...surface,
    };
  };

  const handleViewportTouchMove = (e) => {
    if (e.touches?.length > 1 && viewportTouchStartRef.current) {
      viewportTouchStartRef.current.multiTouch = true;
    }
  };

  const handleViewportTouchCancel = () => {
    viewportTouchStartRef.current = null;
  };

  const handleViewportTouchEnd = (e) => {
    lastTouchEndTimeRef.current = performance.now();
    const start = viewportTouchStartRef.current;
    if (!start) return;
    if (e.touches?.length > 0) {
      start.multiTouch = true;
      return;
    }
    viewportTouchStartRef.current = null;
    if (start.multiTouch) return;

    const t = e.changedTouches?.[0];
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const durationMs = performance.now() - start.startTime;
    const scrollable = start.target?.closest?.('.overflow-y-auto');
    const meteoScrollTop = scrollable ? scrollable.scrollTop : 0;

    const decision = resolveViewportSwipe({
      dx,
      dy,
      durationMs,
      horizontalIndex,
      verticalLevel,
      isGloboCanvas: start.isGloboCanvas,
      isUrbanoCanvas: start.isUrbanoCanvas,
      isOtherCanvas: start.isOtherCanvas,
      hitEarth: start.hitEarth,
      inVerticalEdgeBand: start.inVerticalEdgeBand,
      isHorizontalScroller: start.isHorizontalScroller,
      meteoOverlayOpen: meteoWeatherOverlayOpen,
      meteoScrollTop,
    });
    applySwipeDecision(decision);
  };

  const handleViewportMouseDown = (e) => {
    if (e.button !== 0 || performance.now() - lastTouchEndTimeRef.current < 700) {
      viewportMouseStartRef.current = null;
      return;
    }
    if (
      !isHomeHorizontalPosition(horizontalIndex) ||
      hasBlockingOverlayModal ||
      shouldIgnoreGestureTarget(e.target)
    ) {
      viewportMouseStartRef.current = null;
      return;
    }
    const surface = getSurfaceGestureContext(e.target, e.clientY);
    // Su desktop col mouse, lascia la rotazione libera sul globo e su MapLibre; consenti swipe verticale rapido solo nello spazio esterno al globo
    if (!surface.isGloboCanvas || surface.hitEarth) {
      viewportMouseStartRef.current = null;
      return;
    }
    viewportMouseStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      startTime: performance.now(),
      target: e.target,
      ...surface,
    };
  };

  const handleViewportMouseUp = (e) => {
    const start = viewportMouseStartRef.current;
    viewportMouseStartRef.current = null;
    if (!start || performance.now() - lastTouchEndTimeRef.current < 700) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const durationMs = performance.now() - start.startTime;
    if (durationMs > 550 || Math.abs(dy) < 140 || Math.abs(dy) < Math.abs(dx) * 1.6) {
      return;
    }
    const nextV = clampVerticalLevel(verticalLevel + (dy < 0 ? 1 : -1));
    if (nextV !== verticalLevel) {
      applySwipeDecision({
        axis: 'VERTICAL',
        nextVerticalLevel: nextV,
        restoreGlobeCamera: true,
      });
    }
  };

  // Navigazione da tastiera per accesibilità e desktop
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) {
        return;
      }
      if (isPiHubOpen || isRewardsHubOpen || isStreetViewOpen || isRadarModalOpen || selectedExternalPlace || scientificSatellite) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setHorizontal(stepHorizontalPosition(horizontalIndex, -1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setHorizontal(stepHorizontalPosition(horizontalIndex, 1));
      } else if (e.key === 'ArrowUp' && isHomeHorizontalPosition(horizontalIndex)) {
        e.preventDefault();
        setVertical(clampVerticalLevel(verticalLevel + 1));
      } else if (e.key === 'ArrowDown' && isHomeHorizontalPosition(horizontalIndex)) {
        e.preventDefault();
        setVertical(clampVerticalLevel(verticalLevel - 1));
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
    isRewardsHubOpen,
    isStreetViewOpen,
    isRadarModalOpen,
    selectedExternalPlace,
    scientificSatellite,
  ]);

  const isHomeActive = isHomeHorizontalPosition(horizontalIndex);
  const isGloboVisible = isHomeActive && (verticalLevel === 0 || verticalLevel === 1 || verticalLevel === 3);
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

  const currentPageDef = getHorizontalPageOrNull(horizontalIndex);
  const currentVertDef = getVerticalLevelDef(verticalLevel);

  return (
    <div
      data-horizontal-page={isHomeActive ? 'home' : (currentPageDef?.id || 'home')}
      data-horizontal-index={isHomeActive ? 'home' : horizontalIndex}
      data-vertical-level={isHomeActive ? currentVertDef.id : 'NONE'}
      data-vertical-index={isHomeActive ? verticalLevel : -1}
      onTouchStart={handleViewportTouchStart}
      onTouchMove={handleViewportTouchMove}
      onTouchEnd={handleViewportTouchEnd}
      onTouchCancel={handleViewportTouchCancel}
      onMouseDown={handleViewportMouseDown}
      onMouseUp={handleViewportMouseUp}
      className={
        isFullscreenMap
          ? 'fixed inset-0 z-50 w-screen h-screen bg-black overflow-hidden select-none flex flex-col text-white'
          : 'relative w-full h-full flex-1 min-h-0 bg-black overflow-hidden select-none flex flex-col text-white'
      }
    >
      {/* Area Principale ⊥ */}
      <div className="w-full flex-1 relative z-0 overflow-hidden min-h-0">

        {/* ================================================================
            CENTRO (INDICE 5): HOME — ASSE VERTICALE DEI 4 GLOBI (0, +1, +2, +3)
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
                ? 'absolute inset-0 z-10 visible opacity-100 pointer-events-auto'
                : 'absolute inset-0 z-0 invisible opacity-0 pointer-events-none'
            }
          >
            <Globo3D
              listings={filteredListings}
              allListings={listings}
              onSelectListing={handleBuildingSelect}
              sponsoredBusinesses={sponsoredBusinesses}
              onSelectSponsor={(biz) => {
                setSelectedMerchantModal(biz);
                setHorizontal(1);
                toast.success(`🏪 Vetrina PIN: ${biz.name}`);
              }}
              activeChannel={verticalLevel === 3 ? 'WEATHER' : activeSatellite}
              onSelectChatUser={(user) => {
                setVoiceChatRecipient({
                  name: user.name,
                  role: user.gender === 'woman' ? 'Pioneer Donna 👩' : 'Pioneer Uomo 👨',
                  intro: `Ciao! Sono ${user.name}. ${user.status || 'Disponibile per scambi locali e contatto P2P!'}`,
                });
                setChatInitialTab('CHAT');
                setHorizontal(4);
                toast.success(`💬 Chat Pioneer: ${user.name}`);
              }}
              onCountrySelect={(country) => {
                const matched = handleCountrySelection(country);
                if (matched && onSelectCountry) onSelectCountry(matched);
              }}
              onZoneIdentified={handleZoneIdentified}
              onZoneZoomArrived={handleZoneZoomArrived}
              onWeatherPlaceTap={(tappedPlace) => {
                if (!tappedPlace) return;
                setWeatherTapPlace(tappedPlace);
                if (isSafeCoordinates(tappedPlace.lat, tappedPlace.lng)) {
                  setTargetCoords({ lat: tappedPlace.lat, lng: tappedPlace.lng });
                }
                const matched = resolveCountryData(tappedPlace);
                if (matched) setSelectedCountry(matched);
                setMeteoWeatherOverlayOpen(true);
              }}
              selectedCountryId={selectedCountryId || selectedCountry?.id || identifiedZone?.id}
              resetWorldTrigger={resetWorldTrigger + internalResetTrigger}
              focusItalyTrigger={focusItalyTrigger}
              onZoomModeChange={setZoomMode}
              onEnterUrban3D={handleExploreUrban3D}
              isGeoMode={verticalLevel === 1}
              isPaused={!isGloboVisible}
              isFullscreen={isFullscreenMap}
              onToggleFullscreen={handleToggleFullscreen}
              focusedSatelliteId={focusedSatelliteId}
              focusSatelliteTrigger={focusSatelliteTrigger}
              onInspectSatellite={(satId) => {
                setInspectorTab('INSPECTOR');
                setScientificSatellite(satId);
              }}
              onOpenSatellite={(satIdentifier) => {
                if (satIdentifier === 'FLEET_CONTROLS') {
                  setInspectorTab('CONTROLS');
                  setScientificSatellite('METEO_SAT');
                  return;
                }
                const resolved = resolveSatelliteToInvertedT(satIdentifier);
                navigateByInvertedTRoute(satIdentifier);
                const label =
                  typeof resolved.verticalLevel === 'number' && isHomeHorizontalPosition(resolved.horizontalIndex)
                    ? getVerticalLevelDef(resolved.verticalLevel).label
                    : isHomeHorizontalPosition(resolved.horizontalIndex)
                    ? 'HOME · Globo 3D'
                    : getHorizontalPage(resolved.horizontalIndex).label;
                toast.success(`🛰️ Apertura diretta: ${label}`);
              }}
            />
          </div>

          {/* Pulsante Riduci quando il Globo è in Fullscreen */}
          {isFullscreenMap && (verticalLevel === 0 || verticalLevel === 1) && (
            <div className="absolute top-3.5 left-3.5 z-30 pointer-events-auto flex items-center gap-2 bg-black/90 backdrop-blur-md px-3 py-1.5 rounded-xl border border-zinc-700 shadow-2xl">
              <button
                id="btn-exit-fullscreen"
                onClick={handleToggleFullscreen}
                className="flex items-center gap-1.5 text-xs font-black text-white hover:text-[#00ff66] cursor-pointer"
              >
                <Minimize2 className="w-4 h-4 text-[#00ff66]" />
                <span>Riduci cartina</span>
              </button>
              <span className="text-zinc-600">|</span>
              <span className="text-[11px] font-mono text-zinc-300">
                {verticalLevel === 1 ? '🗺️ Globo Geopolitico' : '🌍 Globo 3D'}
              </span>
            </div>
          )}

          {/* Badge Filtro / Ricerca attiva sopra il Globo (Livelli 0 e +1) */}
          {(filter || searchQuery) && (verticalLevel === 0 || verticalLevel === 1) && (
            <div className="absolute top-3 left-3 sm:left-4 z-20 pointer-events-auto flex items-center gap-2">
              <div className="px-3 py-1.5 rounded-xl bg-black border border-zinc-800 text-xs font-black text-white flex items-center gap-2 shadow-xl">
                <span className="w-2 h-2 rounded-full bg-[#00ff66] shrink-0" />
                <span>
                  {filter === 'TRASFERTE'
                    ? 'TRASFERTE & PASSAGGI'
                    : filter || ''}
                  {filter && searchQuery ? ' • ' : ''}
                  {searchQuery ? `Cerca: "${searchQuery}"` : ''}
                </span>
                <span className="px-1.5 py-0.5 rounded-full bg-[#00ff66] text-black text-xs font-black">
                  {filteredListings.length}
                </span>
                {onResetFilter && (
                  <button
                    onClick={onResetFilter}
                    className="ml-1 p-0.5 rounded hover:bg-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
                    title="Pulisci e torna a mappa neutra"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Status discreto zoom territorio (Livelli 0 e +1) */}
          {(verticalLevel === 0 || verticalLevel === 1) && isZoomingToZone && identifiedZone && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 pointer-events-none animate-in fade-in zoom-in duration-300">
              <div className="px-4 py-2 rounded-xl bg-black border border-zinc-800 shadow-2xl flex items-center gap-2.5 text-white">
                <span className="text-xl">{identifiedZone.flag}</span>
                <div className="text-left">
                  <div className="text-xs font-black text-white flex items-center gap-1.5">
                    <span className="text-[#00ff66]">{identifiedZone.name}</span>
                    {identifiedZone.capital && (
                      <span className="text-xs text-zinc-400 font-normal">({identifiedZone.capital})</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* LIVELLO +2: MAPPA (Urbano3D - barra unificata stile Google Maps, edifici 3D, strade OSRM, POI) */}
          {hasMountedUrbano && (
            <div
              id="inverted-t-level-mappa"
              className={
                isUrbanoVisible
                  ? 'absolute inset-0 z-20 visible opacity-100 pointer-events-auto flex flex-col'
                  : 'absolute inset-0 z-0 invisible opacity-0 pointer-events-none flex flex-col'
              }
            >
              <Urbano3D
                centroLat={effectiveMapCoords?.lat ?? null}
                centroLng={effectiveMapCoords?.lng ?? null}
                lat={effectiveMapCoords?.lat ?? null}
                lng={effectiveMapCoords?.lng ?? null}
                onBazarSelect={handleBuildingSelect}
                countryName={effectiveMapCountry?.name || safeGeoContext.label}
                isFullscreen={isFullscreenMap}
                onToggleFullscreen={handleToggleFullscreen}
                activeChannel={activeSatellite}
                placeData={
                  effectiveMapCountry && effectiveMapCoords
                    ? {
                        name: effectiveMapCountry.capital || effectiveMapCountry.name,
                        displayName: effectiveMapCountry.capital
                          ? `${effectiveMapCountry.capital}, ${effectiveMapCountry.name}`
                          : effectiveMapCountry.name,
                        countryName: effectiveMapCountry.name,
                        countryCode: effectiveMapCountry.code || 'GLOBO',
                        flag: effectiveMapCountry.flag || '🌍',
                        language: effectiveMapCountry.language || { name: effectiveMapCountry.lang || 'Lingua Locale' },
                        currency: effectiveMapCountry.currencyData || effectiveMapCountry.currency || { code: 'EUR', symbol: '€' },
                        lat: effectiveMapCoords.lat,
                        lng: effectiveMapCoords.lng,
                        timezone: effectiveMapCountry.timezone || 'UTC',
                      }
                    : null
                }
                onLocationChange={(place) => {
                  const safe = extractSafeCoords(place);
                  if (safe) {
                    setTargetCoords(safe);
                  }
                  const resolved = resolveCountryData(place);
                  if (resolved) {
                    setSelectedCountry(resolved);
                  }
                }}
                filter={filter}
                filteredListings={filteredListings}
                onSelectListing={handleBuildingSelect}
                selectedListing={selectedListing}
                onBackToGlobe={() => setVertical(0)}
                sponsoredBusinesses={sponsoredBusinesses}
                onOpenVoiceChat={handleOpenVoiceChatForStore}
                onSelectExternalPlace={(place) => setSelectedExternalPlace(place)}
                onOpenZoneAnnouncements={() => {
                  setZoneModalOverride(null);
                  setIsRadarModalOpen(true);
                }}
                onOpenWeather={() => setVertical(3)}
                onSelectMerchant={(biz) => {
                  setSelectedMerchantModal(biz);
                  setHorizontal(1);
                  toast.success(`🏪 Vetrina PIN: ${biz.name}`);
                }}
              />
            </div>
          )}

          {/* LIVELLO +3: METEO (Globo Meteo 3D sempre visibile: nuvole, mari, venti, piogge sul pianeta) */}
          {isMeteoVisible && (
            <div
              id="inverted-t-level-meteo"
              className="absolute inset-0 z-20 pointer-events-none flex flex-col justify-between"
            >
              <div className="shrink-0 px-3 pt-2.5 pb-1 flex flex-wrap items-center justify-between gap-2 pointer-events-auto z-30">
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="px-3 py-1.5 rounded-xl bg-black/85 backdrop-blur-md border border-sky-400/40 text-xs font-bold text-sky-200 flex items-center gap-2 shadow-lg">
                    <CloudSun className="w-4 h-4 text-sky-400 shrink-0" />
                    <span>Globo Meteo 3D · {safeWeatherPlace.displayName}</span>
                  </div>

                  <select
                    aria-label="Paese per Globo Meteo"
                    value={selectedCountry?.code || 'IT'}
                    onChange={(e) => {
                      const c = WORLD_COUNTRIES.find((item) => item.code === e.target.value);
                      if (c) {
                        setSelectedCountry(c);
                        setTargetCoords({ lat: c.lat, lng: c.lng });
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-black/85 backdrop-blur-md border border-sky-500/35 text-xs font-bold text-white cursor-pointer shadow-lg"
                  >
                    {WORLD_COUNTRIES.map((c) => (
                      <option key={c.code} value={c.code} className="bg-zinc-950 text-white">
                        {c.flag} {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setWeatherEffectsEnabled((prev) => !prev)}
                    className="px-2.5 py-1.5 rounded-xl bg-black/85 hover:bg-zinc-900 border border-sky-500/30 text-xs font-bold text-white flex items-center gap-1.5 shadow-lg cursor-pointer"
                  >
                    <span>Effetti Globo</span>
                    {weatherEffectsEnabled ? (
                      <span className="text-[#00ff66]">● ON</span>
                    ) : (
                      <span className="text-zinc-500">○ OFF</span>
                    )}
                  </button>

                  <button
                    type="button"
                    id="btn-meteo-toggle-globe-view"
                    onClick={() => setMeteoWeatherOverlayOpen((prev) => !prev)}
                    className="px-3 py-1.5 rounded-xl bg-black/85 hover:bg-zinc-900 backdrop-blur-md border border-sky-400/50 text-xs font-bold text-white flex items-center gap-1.5 shadow-lg cursor-pointer whitespace-nowrap"
                  >
                    <Layers className="w-3.5 h-3.5 text-sky-400" />
                    <span>{meteoWeatherOverlayOpen ? 'Globo 3D' : 'Cartina Meteo'}</span>
                  </button>
                </div>
              </div>

              {/* Scheda Meteo / Cartina: si apre solo su tocco dell'utente senza coprire il Globo 3D permanente */}
              {meteoWeatherOverlayOpen && (
                <div className="pointer-events-auto p-3 max-w-2xl mx-auto w-full z-40 my-auto">
                  <LiveWeatherModal
                    isOpen={true}
                    embedded={false}
                    onClose={() => setMeteoWeatherOverlayOpen(false)}
                    weatherEffectsEnabled={weatherEffectsEnabled}
                    onToggleWeatherEffects={setWeatherEffectsEnabled}
                    onOpenOnMap={() => {
                      setMeteoWeatherOverlayOpen(false);
                      setVertical(2);
                    }}
                    place={safeWeatherPlace}
                    country={selectedCountry || browserDetectedCountry}
                    onOpenCountrySelector={onOpenCountrySelector}
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* ================================================================
            PAGINA 0: SOCCORSO
           ================================================================ */}
        {visitedPages.has(0) && (
          <div
            id="inverted-t-page-soccorso"
            className={horizontalIndex === 0 ? 'absolute inset-0 z-10 overflow-hidden pb-24 bg-zinc-950' : 'hidden'}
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
            PAGINA 1: VETRINA PIN
           ================================================================ */}
        {visitedPages.has(1) && (
          <div
            id="inverted-t-page-vetrina-pin"
            className={horizontalIndex === 1 ? 'absolute inset-0 z-10 overflow-hidden pb-24 bg-zinc-950' : 'hidden'}
          >
            <MerchantDetailModal
              isOpen={true}
              embedded={true}
              onClose={() => setSelectedMerchantModal(null)}
              businesses={sponsoredBusinesses}
              selectedBusiness={enrichedMerchantModal}
              onSelectBusiness={(biz) => setSelectedMerchantModal(biz)}
              onSaveBusiness={handleAddSponsoredBusiness}
              defaultCoords={safeGeoContext.coords}
              defaultCity={selectedCountry?.name || savedUserCity || ''}
              onOpenVoiceChat={(biz) => handleOpenVoiceChatForStore(biz)}
              onFlyToBusiness={(biz) => {
                const coords = extractSafeCoords(biz);
                if (coords) {
                  setTargetCoords(coords);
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
            className={horizontalIndex === 2 ? 'absolute inset-0 z-10 overflow-hidden pb-24 bg-zinc-950' : 'hidden'}
          >
            <PubblicitaPage
              initialSubTab={pubblicitaSubTab}
              onAddSponsoredBusiness={handleAddSponsoredBusiness}
              h2wCommercialAds={h2wCommercialAds}
              onAddCommercialAd={(ad) => setH2wCommercialAds((prev) => [ad, ...prev.slice(0, 11)])}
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
            PAGINA 3: DEFIANCE
           ================================================================ */}
        {visitedPages.has(3) && (
          <div
            id="inverted-t-page-defiance"
            className={horizontalIndex === 3 ? 'absolute inset-0 z-10 overflow-hidden pb-24 bg-zinc-950' : 'hidden'}
          >
            <DefiancePage
              initialSubTab={defianceSubTab}
              currentCountryCode={selectedCountry?.code || 'IT'}
              defianceCreatorVideos={defianceCreatorVideos}
              onAddCreatorVideo={(video) =>
                setDefianceCreatorVideos((prev) => [video, ...prev.slice(0, 11)])
              }
              currentUserId={currentProfile?.id || 'current_user'}
              username={currentProfile?.username || '@creator_defiance'}
            />
          </div>
        )}

        {/* ================================================================
            PAGINA 4: CHAT
           ================================================================ */}
        {visitedPages.has(4) && (
          <div
            id="inverted-t-page-chat"
            className={horizontalIndex === 4 ? 'absolute inset-0 z-10 overflow-hidden pb-24 bg-zinc-950' : 'hidden'}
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
            />
          </div>
        )}

        {/* ================================================================
            PAGINA 5: MARKETPLACE INTERNO
           ================================================================ */}
        {visitedPages.has(5) && (
          <div
            id="inverted-t-page-marketplace"
            className={horizontalIndex === 5 ? 'absolute inset-0 z-10 overflow-hidden pb-24 bg-black' : 'hidden'}
          >
            <GlobalMarketplaceView
              embedded={true}
              initialSection={marketplaceInitialSection}
              listings={filteredListings}
              onTriggerHandshake={onTriggerHandshake}
              onOpenSupplyCompare={() => setHorizontal(6)}
              onOpenExternalMarket={() => setHorizontal(7)}
              onBack={() => setHorizontal(HOME_HORIZONTAL_INDEX)}
              currentUser={currentProfile}
              onAddWantListing={(listing) => {
                if (onAddListing) onAddListing(listing);
                else if (onTriggerHandshake) onTriggerHandshake(listing);
                setHorizontal(HOME_HORIZONTAL_INDEX);
              }}
            />
          </div>
        )}

        {/* ================================================================
            PAGINA 6 (POSIZIONE 7): SUPPLY COMPARE
           ================================================================ */}
        {visitedPages.has(6) && (
          <div
            id="inverted-t-page-supply-compare"
            className={horizontalIndex === 6 ? 'absolute inset-0 z-10 overflow-hidden pb-24 bg-zinc-950' : 'hidden'}
          >
            <SupplyCompareHub
              selectedCountryCode={selectedCountry?.code || externalCountryCode}
              onOpenInternalMarketplace={() => setHorizontal(5)}
              onOpenExternalMarketplace={() => setHorizontal(7)}
              onOpenKmZero={() => setHorizontal(8)}
              onOpenVetrinaPin={() => setHorizontal(1)}
            />
          </div>
        )}

        {/* ================================================================
            PAGINA 7: MARKET ESTERNI
           ================================================================ */}
        {visitedPages.has(7) && (
          <div
            id="inverted-t-page-market-esterni"
            className={horizontalIndex === 7 ? 'absolute inset-0 z-10 overflow-hidden pb-24 bg-zinc-950' : 'hidden'}
          >
            <MarketEsterniPage
              externalSearchQuery={externalSearchQuery}
              onChangeSearchQuery={setExternalSearchQuery}
              externalCountryCode={externalCountryCode}
              onChangeCountryCode={setExternalCountryCode}
              onOpenSupplyCompare={() => setHorizontal(6)}
              onCreateWantFromExternal={(item) => {
                if (onAddListing) onAddListing(item);
                setHorizontal(5);
              }}
            />
          </div>
        )}

        {/* ================================================================
            PAGINA 8: KM0
           ================================================================ */}
        {visitedPages.has(8) && (
          <div
            id="inverted-t-page-km0"
            className={horizontalIndex === 8 ? 'absolute inset-0 z-10 overflow-hidden pb-24 bg-zinc-950' : 'hidden'}
          >
            <VetrinaKmZero
              isOpen={true}
              embedded={true}
              onClose={() => setHorizontal(HOME_HORIZONTAL_INDEX)}
              currentUser={currentProfile}
              onTriggerHandshake={onTriggerHandshake}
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
            PAGINA 9: ACTIONFLOW
           ================================================================ */}
        {visitedPages.has(9) && (
          <div
            id="inverted-t-page-actionflow"
            className={horizontalIndex === 9 ? 'absolute inset-0 z-10 overflow-hidden pb-24 bg-zinc-950' : 'hidden'}
          >
            <ActionFlowHubModal
              isOpen={true}
              embedded={true}
              onClose={() => setHorizontal(HOME_HORIZONTAL_INDEX)}
            />
          </div>
        )}

        {/* ================================================================
            PAGINA 10: PROFILO
           ================================================================ */}
        {visitedPages.has(10) && (
          <div
            id="inverted-t-page-profilo"
            className={horizontalIndex === 10 ? 'absolute inset-0 z-10 overflow-hidden pb-24 bg-zinc-950' : 'hidden'}
          >
            <ProfileWalletModal
              isOpen={true}
              embedded={true}
              onClose={() => setHorizontal(HOME_HORIZONTAL_INDEX)}
              savedCity={savedUserCity}
              onSaveCity={onSaveUserCity || (() => {})}
              onOpenPiVerification={onOpenPiVerification || (() => {})}
              onOpenZoneListings={() => {
                setZoneModalOverride(null);
                setIsRadarModalOpen(true);
              }}
              onOpenPiHub={() => setIsPiHubOpen(true)}
              onOpenAuthorship={onOpenAuthorship}
              initialTab={profileInitialTab}
            />
          </div>
        )}
      </div>

      {/* OVERLAY DI NAVIGAZIONE SPAZIALE ⊥ (Solo indicatori essenziali + maniglie swipe) */}
      <InvertedTNavigatorOverlay
        horizontalIndex={horizontalIndex}
        verticalLevel={verticalLevel}
        onHorizontalChange={setHorizontal}
        onVerticalChange={setVertical}
        geoLabel={safeGeoContext.label}
        isClassicMode={isClassicMode}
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
          setIsRewardsHubOpen(true);
        }}
      />

      <PioneerRewardsHubModal
        isOpen={isRewardsHubOpen}
        onClose={() => setIsRewardsHubOpen(false)}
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
            setHorizontal(HOME_HORIZONTAL_INDEX);
            setVertical(2);
            toast.success(`🧭 Calcolo itinerario interno OSRM per ${place.name}...`);
          } else {
            toast.error(`Coordinate non disponibili per ${place?.name || 'questo luogo'}`);
          }
        }}
      />

      <SpacecraftInspectorModal
        isOpen={Boolean(scientificSatellite)}
        selectedSatelliteId={scientificSatellite}
        initialTab={inspectorTab}
        onClose={() => setScientificSatellite(null)}
        onLaunchChannel={(satId) => {
          setScientificSatellite(null);
          navigateByInvertedTRoute(SATELLITE_TO_CHANNEL[satId] || resolveSatelliteChannel(satId) || satId);
        }}
        onSelectSatellite={(satId) => {
          setScientificSatellite(satId);
          setFocusedSatelliteId(satId);
        }}
        onFocusSatelliteOnGlobe={(satId) => {
          setHorizontal(HOME_HORIZONTAL_INDEX);
          if (verticalLevel === 2) setVertical(0);
          setFocusedSatelliteId(satId);
          setFocusSatelliteTrigger((prev) => prev + 1);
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
              setHorizontal(HOME_HORIZONTAL_INDEX);
              setVertical(2);
            } else {
              toast.error('Coordinate non valide per questa destinazione');
            }
          }}
        />
      )}
    </div>
  );
}
