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
import GlobalCarpoolModal from './GlobalCarpoolModal';
import ExternalPlaceDetailModal from './ExternalPlaceDetailModal';
import VetrinaKmZero from './VetrinaKmZero';
import { GlobalMarketplaceView } from './GlobalMarketplaceView';
import LiveWeatherModal from './LiveWeatherModal';
import StreetView360Modal from './StreetView360Modal';
import ActionFlowHubModal from './ActionFlowHubModal';
import TrackTrickPage from './TrackTrickPage';
import OrbitalSatellitesHub from './OrbitalSatellitesHub';
import WorldEmergencyModal from './WorldEmergencyModal';
import MerchantDetailModal from './MerchantDetailModal';
import PuntoIncontro from './PuntoIncontro';
import {
  PubblicitaPage,
  DefiancePage,
  MarketEsterniPage,
  MeteoLevel,
  InvertedTNavigatorOverlay,
} from './InvertedTPages';
import ProfileWalletModal from './ProfileWalletModal';
import { SATELLITE_TO_CHANNEL, resolveSatelliteChannel } from '@/lib/satelliteModularEngine';
import { subscribeSyncMessages } from '@/lib/freeServicesConfig';
import { COUNTRIES } from '@/data/countries';
import { SPONSORED_BUSINESSES, ITALIAN_REGIONS } from '@/data/regions';
import {
  WORLD_COUNTRIES,
  WORLD_ATLAS_LOOKUP,
  findCountryByNameOrCode,
  searchAnyWorldPlace,
  handleCountrySelection as selectAtlasCountryTarget,
  isValidCoord,
} from '@/lib/worldAtlas';
import { filterVisibleListings, setDefaultTerritoryCoordinates } from '@/lib/geoPrivacy';
import { publishShopToCloud, subscribeToCloudShops } from '@/lib/firestoreService';
import {
  HOME_HORIZONTAL_INDEX,
  HORIZONTAL_PAGES,
  SWIPE_THRESHOLD_PX,
  clampHorizontalIndex,
  clampVerticalLevel,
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
import {
  Globe2,
  X,
  Compass,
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
  selectedCategory = 'ALL',
  openMarketIntentTrigger = 0,
  onReportAbuse,
  onOpenCarpool,
  onOpenMeetingPoints,
  onOpenDriveBackup,
  onOpenSettings,
  onOpenSearch,
  onCycleProximity,
  proximityLabel = 'Mondo',
}) {
  // Stato canonico ⊥ (anello orizzontale continuo con HOME=5, ruota verticale continua 0..3 solo da HOME)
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
  const [meteoWeatherOverlayOpen, setMeteoWeatherOverlayOpen] = useState(true);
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
      if (wrapped === 3) {
        setMeteoWeatherOverlayOpen(true);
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
      setHorizontal(6);
    }
  }, [openMarketIntentTrigger, setHorizontal]);

  const [internalResetTrigger, setInternalResetTrigger] = useState(0);
  const [zoomMode, setZoomMode] = useState('MACRO');

  // Modulo Geografico condiviso e protetto da coordinate nulle
  const [selectedCountry, setSelectedCountry] = useState(() => resolveCountryData(selectedCountryId));
  const [targetCoords, setTargetCoords] = useState(() => getInitialTargetCoords(resolveCountryData(selectedCountryId)));
  const [isBottomSheetOpen, setIsBottomSheetOpen] = useState(false);
  const [selectedListing, setSelectedListing] = useState(null);
  const [handshakeListing, setHandshakeListing] = useState(null);

  const [identifiedZone, setIdentifiedZone] = useState(null);
  const [isZoomingToZone, setIsZoomingToZone] = useState(false);

  // Inserzionisti, Modali accessori, Stato Satelliti
  const [sponsoredBusinesses, setSponsoredBusinesses] = useState(SPONSORED_BUSINESSES);
  const [selectedMerchantModal, setSelectedMerchantModal] = useState(null);
  const [isPiHubOpen, setIsPiHubOpen] = useState(false);
  const [isRewardsHubOpen, setIsRewardsHubOpen] = useState(false);
  const [isCarpoolModalOpen, setIsCarpoolModalOpen] = useState(false);
  const [isStreetViewOpen, setIsStreetViewOpen] = useState(false);
  const [isRadarModalOpen, setIsRadarModalOpen] = useState(false);
  const [videoChatTarget, setVideoChatTarget] = useState({ roomId: 'h2w_p2p', name: 'Contatto Pioneer' });
  const [selectedExternalPlace, setSelectedExternalPlace] = useState(null);
  const [activeSatellite, setActiveSatellite] = useState(null);
  const [pickupRouteTarget, setPickupRouteTarget] = useState(null);
  const [focusedSatelliteId, setFocusedSatelliteId] = useState(externalFocusedSatelliteId);
  const [focusSatelliteTrigger, setFocusSatelliteTrigger] = useState(externalFocusSatelliteTrigger);

  const [externalSearchQuery, setExternalSearchQuery] = useState('offerte');
  const [externalCountryCode, setExternalCountryCode] = useState(
    () => resolveCountryData(selectedCountryId)?.code || 'GLOBAL'
  );

  const [h2wCommercialAds, setH2wCommercialAds] = useState([]);
  const [defianceCreatorVideos, setDefianceCreatorVideos] = useState([]);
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
      } else if (target.horizontalIndex === 3 && target.subTab) {
        setDefianceSubTab(target.subTab === 'VIDEO_CREATOR' ? 'VIDEO_CREATOR' : 'HUB');
      } else if (target.horizontalIndex === 4 && target.subTab) {
        setChatInitialTab(target.subTab === 'VIDEO' ? 'VIDEO' : 'CHAT');
      } else if (target.horizontalIndex === 6 && target.subTab) {
        setMarketplaceInitialSection(target.subTab);
      } else if (target.horizontalIndex === 11 && target.subTab) {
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
      setHorizontal(HOME_HORIZONTAL_INDEX);
      setVertical(2);
      toast.success(`🧭 Percorso stradale OSRM verso ${product?.title || 'Ritiro Km 0'}`);
    },
    [safeGeoContext.coords, setHorizontal, setVertical]
  );

  // Regola Touch a 1 dito agganciata direttamente su window (soglia 48px):
  // - Centro sopra Globo 3D / Mappa: 1 dito ruota ed esplora il 3D
  // - Fascia in alto e fascia in basso: swipe verticale (UP/DOWN) cambia livello (0 <-> 3)
  // - Bordi laterali e pagine fuori dal 3D: swipe orizzontale (LEFT/RIGHT) cambia pagina (0 <-> 10)
  const viewportTouchStartRef = useRef(null);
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
        isRewardsHubOpen ||
        isCarpoolModalOpen ||
        isStreetViewOpen ||
        isRadarModalOpen ||
        selectedExternalPlace ||
        handshakeListing
    ),
  };

  useEffect(() => {
    const HARD_NO_SWIPE_SELECTOR =
      'input[type="range"], textarea, [contenteditable="true"], [data-no-swipe="true"]';

    const isActivelyFocusedInput = (target) => {
      if (!target || typeof target.closest !== 'function') return false;
      const input = target.closest('input, textarea, [contenteditable="true"]');
      return Boolean(input && document.activeElement === input);
    };

    const isHorizontalScrollableAncestor = (target) => {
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
      if (target.closest(`${HARD_NO_SWIPE_SELECTOR}, canvas`) || isActivelyFocusedInput(target)) {
        return true;
      }
      return isHorizontalScrollableAncestor(target);
    };

    const onWindowTouchStart = (e) => {
      if (swipeStateRef.current.hasModalOpen) {
        viewportTouchStartRef.current = null;
        return;
      }
      if (e.touches?.length !== 1) {
        viewportTouchStartRef.current = null;
        return;
      }
      const t = e.touches[0];
      const target = e.target;
      if (target?.closest?.(HARD_NO_SWIPE_SELECTOR) || isActivelyFocusedInput(target)) {
        viewportTouchStartRef.current = null;
        return;
      }

      const vh = window.innerHeight || 844;
      const inTopBand = t.clientY <= 76;
      const inBottomBand = vh - t.clientY <= 84;
      const inBottom20 = t.clientY > vh * 0.80;
      const inSwipeBand = inTopBand || inBottomBand || inBottom20;

      if (!inSwipeBand && shouldIgnoreGestureTarget(target)) {
        viewportTouchStartRef.current = null;
        return;
      }

      viewportTouchStartRef.current = {
        x: t.clientX,
        y: t.clientY,
        target,
        inTopBand,
        inBottomBand,
        inBottom20,
        isHorizontalScroller: isHorizontalScrollableAncestor(target),
      };
    };

    const onWindowTouchEnd = (e) => {
      const start = viewportTouchStartRef.current;
      viewportTouchStartRef.current = null;
      if (!start) return;
      const t = e.changedTouches?.[0];
      if (!t) return;
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      const dir = classifySwipeDirection(dx, dy, SWIPE_THRESHOLD_PX);
      if (!dir) return;

      const { horizontalIndex: hIdx, verticalLevel: vLvl } = swipeStateRef.current;

      // Swipe orizzontale (48px) confinato esclusivamente all'ultimo 20% inferiore dello schermo
      if (dir === 'LEFT' || dir === 'RIGHT') {
        if (start.isHorizontalScroller || !start.inBottom20) return;
        setHorizontal(wrapHorizontalIndex(hIdx + (dir === 'LEFT' ? 1 : -1)));
        return;
      }

      // Ruota verticale continua attiva SOLO partendo da HOME
      if (hIdx === HOME_HORIZONTAL_INDEX && (dir === 'UP' || dir === 'DOWN')) {
        if (start.inTopBand || start.inBottomBand) {
          setVertical(wrapVerticalLevel(vLvl + (dir === 'UP' ? 1 : -1)));
        } else if (vLvl === 3 && dir === 'DOWN') {
          const scrollable = start.target?.closest?.('.overflow-y-auto');
          if (!scrollable || scrollable.scrollTop <= 4) {
            setVertical(wrapVerticalLevel(vLvl - 1));
          }
        }
      }
    };

    window.addEventListener('touchstart', onWindowTouchStart, { passive: true });
    window.addEventListener('touchend', onWindowTouchEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onWindowTouchStart);
      window.removeEventListener('touchend', onWindowTouchEnd);
    };
  }, [setHorizontal, setVertical]);

  // Navigazione da tastiera per accessibilità e desktop (torta continua + ruota verticale da HOME)
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) {
        return;
      }
      if (isPiHubOpen || isRewardsHubOpen || isCarpoolModalOpen || isStreetViewOpen || isRadarModalOpen || selectedExternalPlace || handshakeListing) {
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
    isRewardsHubOpen,
    isCarpoolModalOpen,
    isStreetViewOpen,
    isRadarModalOpen,
    selectedExternalPlace,
    handshakeListing,
  ]);

  const isHomeActive = horizontalIndex === HOME_HORIZONTAL_INDEX;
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
              onOpenSatellite={(satIdentifier) => {
                if (satIdentifier === 'FLEET_CONTROLS') return;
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
                <span className="w-2 h-2 rounded-full bg-[#00ff66] animate-ping" />
                <span>
                  {filter === 'TRASFERTE'
                    ? '🚗 TRASFERTE & PASSAGGI'
                    : filter || ''}
                  {filter && searchQuery ? ' • ' : ''}
                  {searchQuery ? `Cerca: "${searchQuery}"` : ''}
                </span>
                <span className="px-1.5 py-0.5 rounded-full bg-[#00ff66] text-black text-[10px] font-black">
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
                <span className="text-xl animate-bounce">{identifiedZone.flag}</span>
                <div className="text-left">
                  <div className="text-xs font-black text-white flex items-center gap-1.5">
                    <span className="text-[#00ff66]">{identifiedZone.name}</span>
                    {identifiedZone.capital && (
                      <span className="text-[10px] text-zinc-400 font-normal">({identifiedZone.capital})</span>
                    )}
                  </div>
                  <div className="text-[9px] text-zinc-300 font-mono flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#00ff66] animate-ping" />
                    <span>Allineamento telecamera...</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* LIVELLO +2: MAPPA (Urbano3D - edifici 3D, strade OSRM, PIN, servizi territoriali) */}
          {hasMountedUrbano && (
            <div
              id="inverted-t-level-mappa"
              className={
                isUrbanoVisible
                  ? 'absolute inset-0 z-20 visible opacity-100 pointer-events-auto flex flex-col'
                  : 'absolute inset-0 z-0 invisible opacity-0 pointer-events-none flex flex-col'
              }
            >
              {/* Barra superiore compatta in Urbano 3D con regioni/territori, 360°, ritorno Globo */}
              <div className="absolute top-14 left-2.5 right-10 z-30 pointer-events-auto flex items-center gap-1.5 bg-black/85 backdrop-blur-md p-1 rounded-2xl border border-zinc-800 shadow-2xl">
                {isFullscreenMap && (
                  <button
                    id="btn-exit-fullscreen"
                    onClick={handleToggleFullscreen}
                    className="px-2.5 py-1.5 rounded-xl bg-[#00ff66] text-black text-xs font-black flex items-center gap-1 shadow-lg shrink-0 cursor-pointer"
                  >
                    <Minimize2 className="w-3.5 h-3.5" />
                    <span>Riduci</span>
                  </button>
                )}
                <button
                  onClick={() => setVertical(0)}
                  className="px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 hover:border-[#00ff66] text-white text-xs font-black flex items-center gap-1 shadow-lg shrink-0 cursor-pointer transition-all active:scale-95"
                  title="Torna al Globo 3D (Livello 0)"
                >
                  <Globe2 className="w-3.5 h-3.5 text-[#00ff66]" />
                  <span>Globo</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsStreetViewOpen(true)}
                  className="px-2.5 py-1.5 rounded-xl bg-sky-950/90 hover:bg-sky-900 border border-sky-500/50 text-sky-300 text-xs font-black flex items-center gap-1 shadow-lg shrink-0 cursor-pointer transition-all active:scale-95"
                  title="Apri Stradario 360° Panoramax dell'area"
                >
                  <Compass className="w-3.5 h-3.5 text-sky-400" />
                  <span>360°</span>
                </button>

                <div className="h-5 w-[1px] bg-zinc-800 shrink-0" />

                <div className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                  <span className="text-[11px] font-black uppercase text-zinc-400 shrink-0 px-1">
                    {!selectedCountry
                      ? 'Hub Globali:'
                      : selectedCountry.code === 'IT' || selectedCountry.name === 'Italia'
                      ? 'Scegli Regione:'
                      : `Territorio: ${selectedCountry.name}`}
                  </span>
                  {!selectedCountry
                    ? WORLD_COUNTRIES.slice(0, 12)
                        .filter((c) => isSafeCoordinates(c.lat, c.lng))
                        .map((c) => (
                          <button
                            key={c.code}
                            onClick={() => handleCountrySelection(c)}
                            className="px-2.5 py-1 rounded-lg bg-zinc-900/90 hover:bg-[#00ff66] hover:text-black border border-zinc-700 hover:border-[#00ff66] text-xs font-bold text-zinc-200 shrink-0 transition-all cursor-pointer"
                          >
                            {c.flag} {c.capital || c.name}
                          </button>
                        ))
                    : selectedCountry.code === 'IT' || selectedCountry.name === 'Italia'
                    ? ITALIAN_REGIONS.map((reg) => (
                        <button
                          key={reg.id}
                          onClick={() => {
                            if (isSafeCoordinates(reg.lat, reg.lng)) {
                              setTargetCoords({ lat: reg.lat, lng: reg.lng });
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-zinc-900/90 hover:bg-[#00ff66] hover:text-black border border-zinc-700 hover:border-[#00ff66] text-xs font-bold text-zinc-200 shrink-0 transition-all cursor-pointer"
                        >
                          {reg.name}
                        </button>
                      ))
                    : (selectedCountry.regions?.length
                        ? selectedCountry.regions
                        : isSafeCoordinates(selectedCountry.lat, selectedCountry.lng)
                        ? [{ name: selectedCountry.capital || selectedCountry.name, lat: selectedCountry.lat, lng: selectedCountry.lng }]
                        : []
                      ).map((reg, idx) => (
                        <button
                          key={reg.name || idx}
                          onClick={() => {
                            if (isSafeCoordinates(reg.lat, reg.lng)) {
                              setTargetCoords({ lat: reg.lat, lng: reg.lng });
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-zinc-900/90 hover:bg-[#00ff66] hover:text-black border border-zinc-700 hover:border-[#00ff66] text-xs font-bold text-zinc-200 shrink-0 transition-all cursor-pointer"
                        >
                          {reg.name}
                        </button>
                      ))}
                </div>
              </div>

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
                sponsoredBusinesses={sponsoredBusinesses}
                onOpenVoiceChat={handleOpenVoiceChatForStore}
                onSelectExternalPlace={(place) => setSelectedExternalPlace(place)}
                onOpenZoneAnnouncements={() => {
                  setZoneModalOverride(null);
                  setIsRadarModalOpen(true);
                }}
                onOpenWeather={() => setVertical(3)}
                externalPickupTarget={pickupRouteTarget}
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
                listings={listings}
                businesses={sponsoredBusinesses}
                weatherEffectsEnabled={weatherEffectsEnabled}
                onToggleWeatherEffects={(nextEnabled) => setWeatherEffectsEnabled(Boolean(nextEnabled))}
                onOpenCountrySelector={onOpenCountrySelector}
                onSelectListing={handleBuildingSelect}
                onSelectBusiness={(biz) => {
                  setSelectedMerchantModal(biz);
                  setHorizontal(1);
                  toast.success(`Vetrina PIN: ${biz.name}`);
                }}
                onBackToGlobe={() => setVertical(0)}
              />
              <OrbitalSatellitesHub
                onLaunchSatellite={(satId) => {
                  navigateByInvertedTRoute(satId);
                  const resolved = resolveSatelliteToInvertedT(satId);
                  const label =
                    typeof resolved.verticalLevel === 'number' &&
                    resolved.horizontalIndex === HOME_HORIZONTAL_INDEX
                      ? getVerticalLevelDef(resolved.verticalLevel).label
                      : getHorizontalPage(resolved.horizontalIndex).label;
                  toast.success(`🛰️ Canale aperto: ${label}`);
                }}
                onFocusSatelliteOnGlobe={(satId) => {
                  setFocusedSatelliteId(satId);
                  setFocusSatelliteTrigger((prev) => prev + 1);
                  setVertical(0);
                }}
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
            className={horizontalIndex === 0 ? 'absolute inset-0 z-10 overflow-hidden pt-16 pb-0 bg-zinc-950' : 'hidden'}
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
            className={horizontalIndex === 1 ? 'absolute inset-0 z-10 overflow-hidden pt-16 pb-0 bg-zinc-950' : 'hidden'}
          >
            <MerchantDetailModal
              isOpen={true}
              embedded={true}
              onClose={() => setSelectedMerchantModal(null)}
              businesses={sponsoredBusinesses}
              selectedBusiness={enrichedMerchantModal}
              onSelectBusiness={(biz) => setSelectedMerchantModal(biz)}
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
            className={horizontalIndex === 2 ? 'absolute inset-0 z-10 overflow-hidden pt-16 pb-0 bg-zinc-950' : 'hidden'}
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
            className={horizontalIndex === 3 ? 'absolute inset-0 z-10 overflow-hidden pt-0 pb-0 bg-black' : 'hidden'}
          >
            <DefiancePage
              initialSubTab={defianceSubTab}
              currentCountryCode={selectedCountry?.code || 'GLOBAL'}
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
            className={horizontalIndex === 4 ? 'absolute inset-0 z-10 overflow-hidden pt-16 pb-0 bg-zinc-950' : 'hidden'}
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
            PAGINA 6: MARKETPLACE / MARKET INTERNO UNIFICATO
           ================================================================ */}
        {visitedPages.has(6) && (
          <div
            id="inverted-t-page-marketplace"
            className={horizontalIndex === 6 ? 'absolute inset-0 z-10 overflow-hidden pt-16 pb-0 bg-black' : 'hidden'}
          >
            <GlobalMarketplaceView
              embedded={true}
              listings={listings}
              initialSection={marketplaceInitialSection}
              initialIntentFilter={filter}
              externalSearchQuery={searchQuery}
              externalCategory={selectedCategory}
              countryName={selectedCountry?.name || ''}
              countryCode={selectedCountry?.code || 'IT'}
              internalMerchants={sponsoredBusinesses}
              onSelectListingForTrade={(listing) => {
                if (onTriggerHandshake) onTriggerHandshake(listing);
              }}
              onReportAbuse={onReportAbuse}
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
            PAGINA 7: TRACK & TRICK — radar antifrode autonomo, tra Market interno e Market esterni
           ================================================================ */}
        {visitedPages.has(7) && (
          <div
            id="inverted-t-page-tracktrick"
            className={horizontalIndex === 7 ? 'absolute inset-0 z-10 overflow-hidden pt-16 pb-0 bg-[#0a0800]' : 'hidden'}
          >
            <TrackTrickPage
              embedded={true}
              isOpen={true}
              onOpenLocalMarket={() => setHorizontal(6)}
              onOpenExternalMarket={() => setHorizontal(8)}
            />
          </div>
        )}

        {/* ================================================================
            PAGINA 8: MARKET ESTERNI
           ================================================================ */}
        {visitedPages.has(8) && (
          <div
            id="inverted-t-page-market-esterni"
            className={horizontalIndex === 8 ? 'absolute inset-0 z-10 overflow-hidden pt-16 pb-0 bg-zinc-950' : 'hidden'}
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
            PAGINA 9: KM0
           ================================================================ */}
        {visitedPages.has(9) && (
          <div
            id="inverted-t-page-km0"
            className={horizontalIndex === 9 ? 'absolute inset-0 z-10 overflow-hidden pt-16 pb-0 bg-zinc-950' : 'hidden'}
          >
            <VetrinaKmZero
              isOpen={true}
              embedded={true}
              onClose={() => setHorizontal(HOME_HORIZONTAL_INDEX)}
              currentUser={currentProfile}
              onTriggerHandshake={onTriggerHandshake}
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
            PAGINA 10: ACTIONFLOW
           ================================================================ */}
        {visitedPages.has(10) && (
          <div
            id="inverted-t-page-actionflow"
            className={horizontalIndex === 10 ? 'absolute inset-0 z-10 overflow-hidden pt-16 pb-0 bg-zinc-950' : 'hidden'}
          >
            <ActionFlowHubModal
              isOpen={true}
              embedded={true}
              onClose={() => setHorizontal(HOME_HORIZONTAL_INDEX)}
              onOpenTrackTrickPage={() => setHorizontal(7)}
            />
          </div>
        )}

        {/* ================================================================
            PAGINA 11: PROFILO
           ================================================================ */}
        {visitedPages.has(11) && (
          <div
            id="inverted-t-page-profilo"
            className={horizontalIndex === 11 ? 'absolute inset-0 z-10 overflow-hidden pt-16 pb-0 bg-zinc-950' : 'hidden'}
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
              onOpenCarpool={onOpenCarpool || (() => setIsCarpoolModalOpen(true))}
              onOpenGuides={onOpenGuides}
              onOpenMeetingPoints={onOpenMeetingPoints}
              onOpenDriveBackup={onOpenDriveBackup}
              onOpenSettings={onOpenSettings}
              onOpenSearch={onOpenSearch}
              onResetWorld={handleResetToWorld}
              onToggleDiscreetMode={onToggleDiscreetMode}
              onCycleProximity={onCycleProximity}
              isDiscreetMode={isDiscreetMode}
              proximityLabel={proximityLabel}
              initialTab={profileInitialTab}
              onOpenTrackTrickPage={() => setHorizontal(7)}
            />
          </div>
        )}
      </div>

      {/* ACCESSO DIRETTO DA HOME / GLOBO 3D ALLA PAGINA TRACK & TRICK */}
      {horizontalIndex === HOME_HORIZONTAL_INDEX && verticalLevel === 0 && (
        <button
          type="button"
          id="btn-home-tracktrick"
          onClick={() => setHorizontal(7)}
          title="Apri Track & Trick — radar antifrode e svelamento costi nascosti"
          className="absolute bottom-24 right-3 z-30 flex items-center gap-2 px-3 py-2 rounded-2xl bg-black/80 backdrop-blur-md border border-amber-500/40 hover:border-amber-400 shadow-lg shadow-amber-500/10 cursor-pointer group"
        >
          <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0 text-amber-400" fill="none" aria-hidden="true">
            <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="2" opacity="0.6" />
            <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="2" />
            <path d="M12 12l6-5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
          <span className="text-[11px] font-black tracking-wide text-white group-hover:text-amber-300 whitespace-nowrap">
            Track <span className="text-amber-400">&amp;</span> Trick
          </span>
        </button>
      )}

      {/* OVERLAY DI NAVIGAZIONE SPAZIALE ⊥ (Torta continua + Ruota verticale da HOME) */}
      <InvertedTNavigatorOverlay
        horizontalIndex={horizontalIndex}
        verticalLevel={verticalLevel}
        onHorizontalChange={setHorizontal}
        onVerticalChange={setVertical}
        geoLabel={safeGeoContext.label}
      />

      {/* MODALI DI SERVIZIO PRESERVATE */}
      {handshakeListing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
          <div className="relative">
            <button
              onClick={() => setHandshakeListing(null)}
              className="absolute -top-3 -right-3 z-10 p-2 rounded-full bg-[#070b19] hover:bg-slate-800 text-slate-200 border border-slate-700 shadow-xl cursor-pointer"
            >
              ✕
            </button>
            <PuntoIncontro
              listing={handshakeListing}
              currentProfile={currentProfile || { id: 'pioneer_001', trust_rating: 0 }}
              onVerificationSuccess={() => {
                toast.success('Punto d\'incontro registrato con successo!');
                setHandshakeListing(null);
              }}
              onClose={() => setHandshakeListing(null)}
            />
          </div>
        </div>
      )}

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
