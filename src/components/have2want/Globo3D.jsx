import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { COUNTRIES, getCountryForListing } from '@/data/countries';
import { ITALIAN_REGIONS } from '@/data/regions';
import { WORLD_COUNTRIES, findNearestCountry, findCountryByNameOrCode, isValidCoord } from '@/lib/worldAtlas';
import { createPoliticalGlobeTexture } from '@/lib/politicalGlobeTexture';
import { classifyMerchantPin } from '@/lib/merchantPinClassifier';
import { Globe, RefreshCw, Compass, ZoomIn, ZoomOut, Eye, Sparkles, MapPin, ArrowRight, Layers, Plus, Minus, Disc, X, Maximize2, Minimize2, CloudRain, CloudSun, Satellite, AlertTriangle, Radio, SlidersHorizontal } from 'lucide-react';
import { toast } from 'sonner';

import { INITIAL_SATELLITES_CATALOG, satelliteEngine } from '@/lib/satelliteModularEngine';
import { buildEngineeredSpacecraft, createSharedAerospaceMaterials } from '@/components/have2want/spacecraft3D/SpacecraftModelsBuilder';
import { collectRainViewerTimelineFrames, composeRainViewerFrameCanvas } from '@/lib/rainViewerGlobeLayer';
import { getGlobalHubWeatherSnapshots, getRainViewerRadarData } from '@/lib/weatherService';
import {
  satelliteTelemetryStore,
  computeInstantaneousOrbitTrack,
  altitudeKmToGlobeRadius,
  formatCoordLat,
  formatCoordLng,
} from '@/lib/satelliteTrackingService';
import { computeGlobeCameraPose } from '@/lib/globeFraming';
import { isGlobePresenceVisible, subscribePrivacyConsent } from '@/lib/privacyConsent';
import {
  isApprovedGlobeListingPin,
  isApprovedGlobeMerchantPin,
  isApprovedGlobeChatUserPin,
} from '@/lib/globePinFilter';

// Database unificato ad altissima copertura per il raycasting su qualsiasi territorio del pianeta
const ALL_COUNTRIES_DATA = (() => {
  const map = new Map();

  // 1. Inserisci tutti i paesi da WORLD_COUNTRIES
  WORLD_COUNTRIES.forEach((wc) => {
    const code = (wc.code || '').toLowerCase();
    map.set(code, {
      id: code,
      code: wc.code,
      name: wc.name,
      capital: wc.capital,
      flag: wc.flag,
      lat: wc.lat,
      lng: wc.lng,
      currency: `${wc.currency?.code || 'EUR'} (${wc.currency?.symbol || '€'})`,
      currencyData: wc.currency,
      lang: wc.language?.name || 'Locale',
      language: wc.language,
      timezone: wc.timezone,
      description: `${wc.name} • Capitale: ${wc.capital} • Lingua: ${wc.language?.name || 'Locale'}`,
    });
  });

  // 2. Unisci/integra con COUNTRIES
  COUNTRIES.forEach((c) => {
    const id = (c.id || '').toLowerCase();
    const existing = map.get(id);
    if (existing) {
      map.set(id, {
        ...existing,
        ...c,
        flag: c.flag || existing.flag,
        lat: c.lat ?? existing.lat,
        lng: c.lng ?? existing.lng,
      });
    } else {
      map.set(id, {
        ...c,
        flag: c.flag || '🌍',
        description: `${c.name} • Capitale: ${c.capital || ''}`,
      });
    }
  });

  return Array.from(map.values());
})();

export function resolveGlobeCountryById(countryId) {
  if (!countryId) return null;
  const idNorm = String(countryId).trim().toLowerCase();
  if (!idNorm || idNorm === 'all' || idNorm === 'globo') return null;

  const fromUnified = ALL_COUNTRIES_DATA.find(
    (c) =>
      (c.id || '').toLowerCase() === idNorm ||
      (c.code || '').toLowerCase() === idNorm ||
      (c.name || '').toLowerCase() === idNorm
  );
  if (fromUnified) return fromUnified;

  const fromRegion = ITALIAN_REGIONS.find(
    (r) => (r.id || '').toLowerCase() === idNorm || (r.name || '').toLowerCase() === idNorm
  );
  if (fromRegion) {
    return {
      ...fromRegion,
      countryName: 'Italia',
      flag: '🇮🇹',
    };
  }

  const fromAtlas = findCountryByNameOrCode(countryId);
  if (fromAtlas) {
    return {
      id: fromAtlas.code.toLowerCase(),
      code: fromAtlas.code,
      name: fromAtlas.name,
      countryName: fromAtlas.name,
      capital: fromAtlas.capital,
      flag: fromAtlas.flag,
      lat: fromAtlas.lat,
      lng: fromAtlas.lng,
      currency: `${fromAtlas.currency?.code || 'EUR'} (${fromAtlas.currency?.symbol || '€'})`,
      currencyData: fromAtlas.currency,
      lang: fromAtlas.language?.name || 'Locale',
      language: fromAtlas.language,
      timezone: fromAtlas.timezone,
      regions: fromAtlas.regions || [],
    };
  }

  return null;
}

export function resolveGlobeUrbanTarget({ activeZone, selectedCountryId, fallbackCoords = null }) {
  if (
    activeZone &&
    typeof activeZone.lat === 'number' &&
    !Number.isNaN(activeZone.lat) &&
    typeof activeZone.lng === 'number' &&
    !Number.isNaN(activeZone.lng) &&
    !(activeZone.lat === 0 && activeZone.lng === 0)
  ) {
    return activeZone;
  }

  const byId = resolveGlobeCountryById(selectedCountryId);
  if (byId && !(byId.lat === 0 && byId.lng === 0)) {
    return byId;
  }

  if (
    fallbackCoords &&
    typeof fallbackCoords.lat === 'number' &&
    !Number.isNaN(fallbackCoords.lat) &&
    typeof fallbackCoords.lng === 'number' &&
    !Number.isNaN(fallbackCoords.lng)
  ) {
    const nearest = findNearestCountry(fallbackCoords.lat, fallbackCoords.lng);
    if (nearest && !(nearest.lat === 0 && nearest.lng === 0)) {
      return {
        id: nearest.code.toLowerCase(),
        code: nearest.code,
        name: nearest.name,
        countryName: nearest.name,
        capital: nearest.capital,
        flag: nearest.flag,
        lat: nearest.lat,
        lng: nearest.lng,
      };
    }
  }

  return null;
}

export default function Globo3D({
  listings = [],
  allListings = [],
  onSelectListing,
  onCountrySelect,
  onZoneIdentified,
  onZoneZoomArrived,
  selectedCountryId,
  resetWorldTrigger = 0,
  focusItalyTrigger = 0,
  onZoomModeChange,
  onEnterUrban3D,
  isGeoMode = false,
  isFullscreen = false,
  onToggleFullscreen = null,
  onOpenSatellite = null,
  onInspectSatellite = null,
  onSelectSatellite = null,
  focusedSatelliteId = null,
  focusSatelliteTrigger = 0,
  sponsoredBusinesses = [],
  onSelectSponsor = null,
  activeChannel = null,
  activeChatUsers = [],
  onSelectChatUser = null,
  onWeatherPlaceTap = null,
  isPaused = false,
}) {
  const containerRef = useRef(null);
  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;
  const resumeLoopRef = useRef(null);
  const onSelectSponsorRef = useRef(onSelectSponsor);
  onSelectSponsorRef.current = onSelectSponsor;
  const onSelectChatUserRef = useRef(onSelectChatUser);
  onSelectChatUserRef.current = onSelectChatUser;
  const onWeatherPlaceTapRef = useRef(onWeatherPlaceTap);
  onWeatherPlaceTapRef.current = onWeatherPlaceTap;
  const activeChannelRef = useRef(activeChannel);
  activeChannelRef.current = activeChannel;
  const sponsoredBusinessesRef = useRef(sponsoredBusinesses);
  sponsoredBusinessesRef.current = sponsoredBusinesses;
  const activeChatUsersRef = useRef(activeChatUsers);
  activeChatUsersRef.current = activeChatUsers;
  // Di default la Terra ruota dolcemente e naturalmente sul suo asse inclinato astronomico (23.44°) come nella realtà
  const [isRotating, setIsRotating] = useState(true);
  const isRotatingRef = useRef(true);
  isRotatingRef.current = isRotating;

  // Controlli secondari globo nascosti di default dietro pulsante compatto
  const [isGlobeToolsOpen, setIsGlobeToolsOpen] = useState(false);

  // Modalità filtro territori nella barra: 'ITALIA' o 'MONDO'
  const [territoryTab, setTerritoryTab] = useState('ITALIA');
  const flyToSatelliteRef = useRef(null);

  // Zoom status state: true = Macro (national markers visible), false = Urban/close (national markers hidden)
  const [isMacroZoom, setIsMacroZoom] = useState(true);
  const isMacroRef = useRef(true);

  // Active identified zone state for floating UI (con ref sincronizzato contro stale closures in Three.js)
  const [activeZone, setActiveZone] = useState(null);
  const activeZoneRef = useRef(null);
  activeZoneRef.current = activeZone;
  const selectedCountryIdRef = useRef(selectedCountryId);
  selectedCountryIdRef.current = selectedCountryId;
  const setActiveZoneSynced = (zone) => {
    activeZoneRef.current = zone;
    setActiveZone(zone);
  };
  const [isZoomingIn, setIsZoomingIn] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  // Callback refs to always access latest callbacks inside Three.js loop without re-running useEffect
  const listingsRef = useRef(listings);
  listingsRef.current = listings.length > 0 ? listings : allListings;
  const onSelectListingRef = useRef(onSelectListing);
  onSelectListingRef.current = onSelectListing;
  const onCountrySelectRef = useRef(onCountrySelect);
  onCountrySelectRef.current = onCountrySelect;
  const onZoneIdentifiedRef = useRef(onZoneIdentified);
  onZoneIdentifiedRef.current = onZoneIdentified;
  const onZoneZoomArrivedRef = useRef(onZoneZoomArrived);
  onZoneZoomArrivedRef.current = onZoneZoomArrived;
  const onZoomModeChangeRef = useRef(onZoomModeChange);
  onZoomModeChangeRef.current = onZoomModeChange;
  const onEnterUrban3DRef = useRef(onEnterUrban3D);
  onEnterUrban3DRef.current = onEnterUrban3D;
  const onOpenSatelliteRef = useRef(onOpenSatellite);
  onOpenSatelliteRef.current = onOpenSatellite;
  const onInspectSatelliteRef = useRef(onInspectSatellite);
  onInspectSatelliteRef.current = onInspectSatellite;
  const onSelectSatelliteRef = useRef(onSelectSatellite);
  onSelectSatelliteRef.current = onSelectSatellite;

  // Stato selezione e telemetria reale dei satelliti CelesTrak GP/OMM
  const [selectedSatelliteId, setSelectedSatelliteId] = useState(null);
  const selectedSatelliteIdRef = useRef(null);
  const setSelectedSatelliteSynced = (satId) => {
    selectedSatelliteIdRef.current = satId;
    setSelectedSatelliteId(satId);
    if (onSelectSatelliteRef.current) {
      onSelectSatelliteRef.current(satId);
    }
  };
  const [satelliteTelemetryMap, setSatelliteTelemetryMap] = useState(() =>
    satelliteTelemetryStore.getSnapshot(new Date())
  );
  const [isRefreshingSatellites, setIsRefreshingSatellites] = useState(false);

  // Ref to hold the fly-to reset function to be called from triggers or buttons
  const flyToResetRef = useRef(null);
  const flyToCountryRef = useRef(null);
  const positionReticleRef = useRef(null);
  const zoomInRef = useRef(null);
  const zoomOutRef = useRef(null);
  const togglePoliticalRevealRef = useRef(null);
  const toggleWeatherRef = useRef(null);
  const [isPoliticalRevealed, setIsPoliticalRevealed] = useState(false);
  const [isWeatherActive, setIsWeatherActive] = useState(true);
  const [radarMeta, setRadarMeta] = useState({
    status: 'loading',
    source: 'RainViewer • Open-Meteo',
    updatedAt: null,
    frames: [],
    frameIdx: 0,
    isPlaying: false,
  });
  const radarStepRef = useRef(null);
  const globeListingEntriesRef = useRef([]);
  const globeMerchantGroupsRef = useRef([]);
  const globeChatGroupsRef = useRef([]);

  // Helper per creare badge compatto per la bandiera e il nome nazione (con indicatore annunci presenti)
  const createCountrySprite = (country, isSelected, listingsCount = 0) => {
    const canvas = document.createElement('canvas');
    canvas.width = 210;
    canvas.height = 56;
    const ctx = canvas.getContext('2d');

    // Sfondo del badge con angoli arrotondati (Nero Puro #000000, Bordo Neon #00ff66 solo se selezionato)
    ctx.fillStyle = '#000000';
    ctx.strokeStyle = isSelected ? '#00ff66' : '#ffffff';
    ctx.lineWidth = 2.5;

    const x = 3, y = 3, w = 204, h = 50, r = 10;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Emoji bandiera
    ctx.font = '24px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(country.flag || '🌍', 10, 28);

    // Nome paese (Bianco puro su Nero)
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 15px system-ui, -apple-system, sans-serif';
    const maxLen = listingsCount > 0 ? 8 : 11;
    const displayName = country.name.length > maxLen ? country.name.slice(0, maxLen - 1) + '…' : country.name;
    ctx.fillText(displayName, 46, 28);

    // Badge con conteggio annunci presenti nel territorio (Nero su Verde Neon)
    if (listingsCount > 0) {
      const bx = 180, by = 28, br = 13;
      ctx.fillStyle = '#00ff66';
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#000000';
      ctx.font = '900 12px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(listingsCount), bx, by);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    const spriteMat = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      opacity: 0.95,
    });
    const sprite = new THREE.Sprite(spriteMat);
    // Scala compatta ed elegante (non copre interi continenti)
    sprite.scale.set(2.8, 0.78, 1);
    sprite.userData = { ...country, isNationalMarker: true, listingsCount, baseOpacity: 0.95 };
    return { sprite, texture, material: spriteMat };
  };

  // Helper per creare badge 3D dell'annuncio (Listing)
  const createListingSprite = (listing) => {
    const canvas = document.createElement('canvas');
    canvas.width = 210;
    canvas.height = 54;
    const ctx = canvas.getContext('2d');

    const isCarpool = listing.subcategory === 'trasferte_passaggi_carpool' || 
      (listing.tags && listing.tags.some(t => /trasfert|carpool|passagg/i.test(t))) ||
      /trasfert|carpool|passagg/i.test(listing.title || '');
    const isSell = (listing.intent === 'VENDO' || listing.action_type === 'vendo') && !isCarpool;
    const isCerco = (listing.intent === 'ACQUISTO_CERCO' || listing.intent === 'CERCO' || listing.action_type === 'acquisto_cerco') && !isCarpool;
    const isSwap = (listing.intent === 'BARATTO_SCAMBIO' || listing.action_type === 'baratto' || listing.action_type === 'baratto_scambio') && !isCarpool;
    const isBook = listing.category === 'libri_scuola_cultura' && !isCarpool;
    const isService = (listing.intent === 'OFFRO_SERVIZIO' || listing.category === 'servizi_lavoro_buoni') && !isCarpool;

    // Tema rigoroso Bianco/Nero e Verde Neon: Sfondo nero puro, bordo neon o bianco
    ctx.fillStyle = '#000000';
    ctx.strokeStyle = '#00ff66';
    ctx.lineWidth = 2.0;

    const x = 3, y = 3, w = 204, h = 48, r = 8;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Icona del tipo annuncio distinto
    const icon = isCarpool ? '🚗' : isSell ? '📦' : isCerco ? '🔍' : isSwap ? '🔄' : isBook ? '📚' : isService ? '🛠️' : '✨';
    ctx.font = '20px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(icon, 10, 27);

    // Titolo e città annuncio
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
    const city = listing.author?.city || listing.city || '';
    const rawTitle = listing.title || '';
    const titleText = rawTitle.length > 11 ? rawTitle.slice(0, 10) + '…' : rawTitle;
    const label = city ? `${city} • ${titleText}` : titleText;
    ctx.fillText(label, 38, 27);

    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    const spriteMat = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      opacity: 0.95,
    });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.scale.set(2.7, 0.72, 1);
    sprite.userData = { isListingMarker: true, listing, baseOpacity: 0.95 };
    return { sprite, texture, material: spriteMat };
  };

  // Helper per creare badge 3D dell'attività commerciale / sponsor sul globo
  const createMerchantSprite = (biz, pinVisual) => {
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 56;
    const ctx = canvas.getContext('2d');

    const isDouble = pinVisual.type === 'DOUBLE_RING';
    const isPi = pinVisual.type === 'PI_ACCEPTED';

    ctx.fillStyle = isPi ? '#1e1b4b' : '#05070f';
    ctx.strokeStyle = pinVisual.primaryColor;
    ctx.lineWidth = isDouble ? 3.0 : 2.5;

    const x = 3, y = 3, w = 234, h = 50, r = 10;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (isDouble) {
      ctx.strokeStyle = '#8b5cf6';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 4, y + 4, w - 8, h - 8);
    }

    ctx.font = '22px "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(pinVisual.icon, 10, 27);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13px system-ui, -apple-system, sans-serif';
    const rawName = biz.name || 'Attività';
    const nameText = rawName.length > 13 ? rawName.slice(0, 12) + '…' : rawName;
    ctx.fillText(nameText, 44, 20);

    ctx.fillStyle = pinVisual.secondaryColor;
    ctx.font = 'bold 10px system-ui, -apple-system, sans-serif';
    const sub = isDouble ? 'Doppio Anello: Pi + Volantino' : isPi ? 'Accetta Pagamenti Pi Coin' : 'Volantino & Pubblicità';
    ctx.fillText(sub, 44, 38);

    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    const spriteMat = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      opacity: 0.98,
    });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.scale.set(3.1, 0.82, 1);
    sprite.userData = { isMerchantPin: true, biz, pinVisual, name: biz.name, lat: biz.lat, lng: biz.lng };
    return { sprite, texture, material: spriteMat };
  };

  // Helper per creare badge 3D dell'utente attivo nella Chat (👨 Uomo o 👩 Donna)
  const createChatUserSprite = (user) => {
    const canvas = document.createElement('canvas');
    canvas.width = 200;
    canvas.height = 50;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = user.gender === 'woman' ? '#ec4899' : '#38bdf8';
    ctx.lineWidth = 2.0;

    const x = 3, y = 3, w = 194, h = 44, r = 10;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.font = '22px "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(user.avatarSymbol || (user.gender === 'woman' ? '👩' : '👨'), 10, 25);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12px system-ui, -apple-system, sans-serif';
    ctx.fillText(user.displayName, 42, 18);

    ctx.fillStyle = '#22c55e';
    ctx.font = 'bold 10px system-ui, -apple-system, sans-serif';
    ctx.fillText(`• ${user.city}`, 42, 34);

    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    const spriteMat = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      opacity: 0.95,
    });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.scale.set(2.9, 0.80, 1);
    sprite.userData = { isChatUserPin: true, user, name: user.displayName, lat: user.lat, lng: user.lng };
    return { sprite, texture, material: spriteMat };
  };

  // Helper per creare badge meteo live leggibile sul globo (Sole, Nubi, Pioggia, Neve, Temporale)
  const createWeatherHubSprite = (snap) => {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 72;
    const ctx = canvas.getContext('2d');

    const borderColor =
      snap.badgeType === 'storm'
        ? '#a855f7'
        : snap.badgeType === 'snow'
          ? '#e0f2fe'
          : snap.badgeType === 'rain'
            ? '#38bdf8'
            : snap.badgeType === 'cloudy'
              ? '#94a3b8'
              : '#f59e0b';

    ctx.fillStyle = 'rgba(6, 11, 20, 0.94)';
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 3.2;

    const x = 4, y = 4, w = 312, h = 64, r = 14;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.font = '30px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(snap.icon || '🌤️', 14, 36);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 18px system-ui, -apple-system, sans-serif';
    const cityName = (snap.name || '').length > 11 ? snap.name.slice(0, 10) + '…' : (snap.name || '');
    ctx.fillText(cityName, 58, 25);

    ctx.fillStyle = borderColor;
    ctx.font = '900 20px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'right';
    const tempDisplay = typeof snap.temp === 'number' && !Number.isNaN(snap.temp) ? `${snap.temp}°` : '--°';
    ctx.fillText(tempDisplay, 302, 25);

    ctx.textAlign = 'left';
    ctx.fillStyle = borderColor;
    ctx.font = 'bold 15px system-ui, -apple-system, sans-serif';
    ctx.fillText(snap.shortLabel || 'Meteo', 58, 50);

    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    const spriteMat = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      opacity: 0.96,
    });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.scale.set(6.4, 1.6, 1);
    sprite.userData = {
      isWeatherMarker: true,
      weather: snap,
      name: snap.name,
      lat: snap.lat,
      lng: snap.lng,
    };
    return { sprite, texture, material: spriteMat };
  };

  useEffect(() => {
    if (!containerRef.current) return;

    let isAlive = true;
    const container = containerRef.current;
    let width = container.clientWidth || window.innerWidth;
    let height = container.clientHeight || window.innerHeight;

    // 1. SCENA SPAZIALE DARK MODE (#000000 - Nero Assoluto e Alto Contrasto)
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);

    // 2. TELECAMERA ORBITALE (Calcolo geometrico adattivo: su mobile portrait il globo rientra interamente nella cornice)
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 2000);
    const initialPose = computeGlobeCameraPose(width, height, 45, 60);
    const defaultCameraPos = new THREE.Vector3(initialPose.x, initialPose.y, initialPose.z);
    const defaultCameraTarget = new THREE.Vector3(
      initialPose.targetX,
      initialPose.targetY,
      initialPose.targetZ
    );
    camera.position.copy(defaultCameraPos);

    // 3. RENDERER WEBGL (con fallback automatico per browser/VM senza accelerazione GPU)
    let renderer = null;
    const rendererConfigs = [
      { antialias: true, alpha: true, powerPreference: 'high-performance' },
      { antialias: true, alpha: true },
      { antialias: false, alpha: true },
    ];
    for (const cfg of rendererConfigs) {
      try {
        renderer = new THREE.WebGLRenderer(cfg);
        break;
      } catch {
        renderer = null;
      }
    }
    if (!renderer) {
      setWebglUnavailable(true);
      return;
    }
    setWebglUnavailable(false);
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.32;
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const onWebGlContextLost = (e) => {
      e.preventDefault();
      toast.warning('Contesto WebGL Globo 3D sospeso temporaneamente.');
    };
    const onWebGlContextRestored = () => {
      toast.success('Contesto WebGL Globo 3D ripristinato.');
    };
    renderer.domElement.addEventListener('webglcontextlost', onWebGlContextLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', onWebGlContextRestored, false);

    // 4. CONTROLLI ORBITALI TOUCH E MOUSE STABILI E FLUIDI (NON BALLERINI)
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(defaultCameraTarget);
    camera.lookAt(defaultCameraTarget);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05; // Frena dolcemente, previene scivolamenti o oscillazioni eccessive
    controls.rotateSpeed = 0.35; // Risposta controllata, fluida e precisa senza scatti repentini
    controls.minDistance = 82; // Mantiene sempre la Terra nitida evitando texture sfocate su zoom ravvicinato
    controls.maxDistance = initialPose.maxDistance; // Vista panoramica macro adattata al viewport (portrait & desktop)
    controls.zoomSpeed = 1.25; // Zoom touch/pinch e rotella reattivo ed immediato
    controls.enablePan = false;
    controls.update();

    let isUserInteracting = false;
    let hasUserMovedCamera = false;
    let interactionTimeout = null;

    controls.addEventListener('start', () => {
      isUserInteracting = true;
      hasUserMovedCamera = true;
      if (interactionTimeout) clearTimeout(interactionTimeout);
    });

    controls.addEventListener('end', () => {
      // Breve pausa di 3.5 secondi prima di riprendere la dolce rotazione naturale
      if (interactionTimeout) clearTimeout(interactionTimeout);
      interactionTimeout = setTimeout(() => {
        isUserInteracting = false;
      }, 3500);
    });

    // 5. ILLUMINAZIONE CALIBRATA, LUMINOSA E AD ALTO CONTRASTO (Chiara, visibile, zero buio)
    const sunLight = new THREE.DirectionalLight(0xffffff, 1.55); // Luce solare nitida
    sunLight.position.set(130, 80, 130);
    scene.add(sunLight);

    const cyanRimLight = new THREE.DirectionalLight(0x7dd3fc, 0.55); // Luce d'atmosfera azzurra
    cyanRimLight.position.set(-130, -30, -100);
    scene.add(cyanRimLight);

    const spaceAmbient = new THREE.AmbientLight(0xffffff, 1.15); // Luce ambiente chiara e diffusa
    scene.add(spaceAmbient);

    // 6. CAMPO STELLARE CON PARTICELLE BLU E VERDI
    const starsCount = 950;
    const starsGeo = new THREE.BufferGeometry();
    const starPos = new Float32Array(starsCount * 3);
    const starColors = new Float32Array(starsCount * 3);

    for (let i = 0; i < starsCount; i++) {
      const radius = 550 + Math.random() * 350;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 2 - 1);
      starPos[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      starPos[i * 3 + 2] = radius * Math.cos(phi);

      const rand = Math.random();
      if (rand > 0.6) {
        starColors[i * 3] = 0.2; starColors[i * 3 + 1] = 0.8; starColors[i * 3 + 2] = 1.0;
      } else if (rand > 0.3) {
        starColors[i * 3] = 0.1; starColors[i * 3 + 1] = 0.95; starColors[i * 3 + 2] = 0.6;
      } else {
        starColors[i * 3] = 0.8; starColors[i * 3 + 1] = 0.9; starColors[i * 3 + 2] = 0.95;
      }
    }
    starsGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starsGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
    const starsMat = new THREE.PointsMaterial({
      size: 1.5,
      vertexColors: true,
      transparent: true,
      opacity: 0.75,
    });
    scene.add(new THREE.Points(starsGeo, starsMat));

    // 7. GLOBO 3D INTERATTIVO CON INCLINAZIONE REALE ASSE TERRESTRE (23.44° astronomici)
    const globeGroup = new THREE.Group();
    // Obliquità dell'eclittica: inclinazione esatta di 23.44° rispetto alla perpendicolare
    const EARTH_AXIAL_TILT = (23.44 * Math.PI) / 180;
    globeGroup.rotation.z = EARTH_AXIAL_TILT;
    scene.add(globeGroup);

    const raggioGlobo = 60;
    const textureLoader = new THREE.TextureLoader();

    // Sfera base con texture terrestre ad alta definizione
    const globoGeo = new THREE.SphereGeometry(raggioGlobo, 64, 64);
    const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy?.() || 1);
    const earthTexture = textureLoader.load('/textures/earth_atmos_2048.jpg');
    earthTexture.colorSpace = THREE.SRGBColorSpace;
    earthTexture.anisotropy = maxAnisotropy;
    const earthNight = textureLoader.load('/textures/earth_night.jpg');
    earthNight.colorSpace = THREE.SRGBColorSpace;
    earthNight.anisotropy = maxAnisotropy;
    const earthNormal = textureLoader.load('/textures/earth_normal_2048.jpg');
    earthNormal.anisotropy = maxAnisotropy;
    const earthSpecular = textureLoader.load('/textures/earth_specular_2048.jpg');
    earthSpecular.anisotropy = maxAnisotropy;

    const sunNormalizedDir = sunLight.position.clone().normalize();

    // Shader PBR fotorealistico Terra Giorno/Notte con riflettanza oceanica orbitale naturale (zero griglie sintetiche)
    const initialGeo = Boolean(isGeoMode);
    const earthShaderDef = {
      uniforms: {
        uDayTexture: { value: earthTexture },
        uNightTexture: { value: earthNight },
        uNormalMap: { value: earthNormal },
        uSpecularMap: { value: earthSpecular },
        uSunDirection: { value: sunNormalizedDir },
        uCameraWorldPos: { value: camera.position.clone() },
        uOpacity: { value: initialGeo ? 0.0 : 1.0 },
        uTime: { value: 0.0 },
        uWeatherActive: { value: initialGeo ? 0.0 : 1.0 },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPosition;
        varying vec3 vLocalPos;

        void main() {
          vUv = uv;
          vLocalPos = normalize(position);
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldPosition = worldPos.xyz;
          vWorldNormal = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        precision highp float;

        uniform sampler2D uDayTexture;
        uniform sampler2D uNightTexture;
        uniform sampler2D uNormalMap;
        uniform sampler2D uSpecularMap;
        uniform vec3 uSunDirection;
        uniform vec3 uCameraWorldPos;
        uniform float uOpacity;
        uniform float uTime;
        uniform float uWeatherActive;

        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPosition;
        varying vec3 vLocalPos;

        void main() {
          vec3 worldNormal = normalize(vWorldNormal);
          vec3 viewDir = normalize(uCameraWorldPos - vWorldPosition);

          // Calcolo perturbazione normale orografica sicura (solo rilievi terrestri, mari lisci)
          vec3 bump = texture2D(uNormalMap, vUv).rgb * 2.0 - 1.0;
          float specMask = texture2D(uSpecularMap, vUv).r;
          float oceanMask = smoothstep(0.22, 0.65, specMask);
          float landBumpScale = mix(0.20, 0.02, oceanMask);
          vec3 perturbedNormal = normalize(worldNormal + bump * landBumpScale);
          if (length(perturbedNormal) < 0.05) {
            perturbedNormal = worldNormal;
          }

          // Campionamento texture giorno e notte con fallback base anti-schermo nero
          vec4 daySample = texture2D(uDayTexture, vUv);
          vec3 dayColor = daySample.rgb;
          if (length(dayColor) < 0.04) {
            dayColor = vec3(0.04, 0.16, 0.34);
          }

          vec4 nightSample = texture2D(uNightTexture, vUv);
          vec3 cityLights = nightSample.rgb * vec3(1.6, 1.35, 0.90) * 3.2 * (1.0 - oceanMask * 0.85);

          // Moto ondoso e correnti marine sugli oceani (onde e creste animate visibili su uWeatherActive)
          vec3 p = normalize(vLocalPos);
          float s1 = sin(dot(p, vec3(73.1, 41.7, -59.3)) + uTime * 1.35);
          float s2 = sin(dot(p, vec3(-53.4, 89.2, 37.6)) - uTime * 1.12);
          float s3 = cos(dot(p, vec3(31.9, -67.8, 94.1)) + uTime * 0.92);
          float s4 = cos(dot(p, vec3(112.7, 29.3, 64.9)) - uTime * 1.65);
          float organicSwell = (s1 + s2 + s3 + s4) * 0.25;
          float waveCrests = smoothstep(0.28, 0.72, organicSwell) * oceanMask * uWeatherActive;
          float roughSeaZone = smoothstep(0.15, 0.65, sin(dot(p, vec3(5.2, -3.7, 4.4)) + uTime * 0.15)) * oceanMask * uWeatherActive;

          vec3 oceanTilt = normalize(
            perturbedNormal +
            vec3(organicSwell * 0.045, -organicSwell * 0.038, organicSwell * 0.032) * oceanMask * uWeatherActive
          );
          vec3 surfaceNormal = mix(perturbedNormal, oceanTilt, oceanMask);

          float sunDot = dot(surfaceNormal, uSunDirection);
          float fresnelOcean = pow(1.0 - max(dot(viewDir, surfaceNormal), 0.0), 3.4);

          // Riflesso solare realistico sugli oceani (Orbital Sunglint + Fresnel marino naturale)
          vec3 halfDir = normalize(uSunDirection + viewDir);
          float specAngle = max(dot(surfaceNormal, halfDir), 0.0);
          float glintMod = mix(1.0, 0.80 + 0.22 * organicSwell, uWeatherActive);
          float broadSheen = pow(specAngle, 26.0) * 0.14;
          float sharpGlint = pow(specAngle, 128.0) * 0.42;
          float totalSpec = (broadSheen + sharpGlint) * oceanMask * glintMod * smoothstep(0.02, 0.35, sunDot);
          vec3 specularColor = vec3(0.95, 0.97, 1.0) * totalSpec;
          vec3 oceanFresnelScatter = vec3(0.04, 0.18, 0.38) * fresnelOcean * oceanMask * smoothstep(-0.15, 0.48, sunDot) * 0.42;
          vec3 marineSwellColor = vec3(0.22, 0.56, 0.88) * waveCrests * (0.14 + 0.16 * roughSeaZone);

          // Transizione fluida giorno/notte
          float dayFactor = smoothstep(-0.20, 0.22, sunDot);

          // Bagliore dorato atmosferico discreto lungo il terminatore (Alba e Tramonto)
          float twilight = clamp(1.0 - abs(sunDot) / 0.22, 0.0, 1.0);
          vec3 sunsetGlow = vec3(1.0, 0.56, 0.22) * pow(twilight, 3.0) * 0.18;

          // Fondo oceanico notturno chiaro e visibile con riflessi marini
          vec3 deepNight = dayColor * vec3(0.52, 0.64, 0.86) + vec3(0.06, 0.10, 0.18) + marineSwellColor * 0.45;

          // Superficie diurna nitida, brillante e contrastata
          vec3 sunlitDay = dayColor * (1.28 + 0.35 * max(sunDot, 0.0)) + oceanFresnelScatter + marineSwellColor;

          vec3 finalColor = mix(deepNight + cityLights, sunlitDay + specularColor + sunsetGlow, dayFactor);

          gl_FragColor = vec4(finalColor, uOpacity);
        }
      `,
      transparent: true,
      depthWrite: true,
    };
    const globoMat = new THREE.ShaderMaterial(earthShaderDef);
    globoMat.opacity = initialGeo ? 0.0 : 1.0;
    const globoMesh = new THREE.Mesh(globoGeo, globoMat);
    globeGroup.add(globoMesh);

    // 8. ALONE ATMOSFERICO FRESNEL (Bagliore zaffiro a dispersione Rayleigh a 61.25 di raggio)
    const atmosGeo = new THREE.SphereGeometry(raggioGlobo + 1.25, 64, 64);
    const atmosShaderDef = {
      uniforms: {
        uSunDirection: { value: sunNormalizedDir },
        uCameraWorldPos: { value: camera.position.clone() },
        uOpacity: { value: initialGeo ? 0.0 : 1.0 },
      },
      vertexShader: `
        varying vec3 vWorldNormal;
        varying vec3 vWorldPosition;

        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldPosition = worldPos.xyz;
          vWorldNormal = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        precision highp float;

        uniform vec3 uSunDirection;
        uniform vec3 uCameraWorldPos;
        uniform float uOpacity;

        varying vec3 vWorldNormal;
        varying vec3 vWorldPosition;

        void main() {
          vec3 viewDir = normalize(uCameraWorldPos - vWorldPosition);
          vec3 worldNormal = normalize(vWorldNormal);

          // Effetto Fresnel periferico per l'atmosfera terrestre
          float fresnel = pow(1.0 - max(dot(viewDir, worldNormal), 0.0), 2.8);

          // Modulazione illuminazione solare dell'atmosfera
          float sunDot = dot(worldNormal, uSunDirection);
          float sunFactor = smoothstep(-0.30, 0.35, sunDot);

          // Bagliore zaffiro brillante con riflesso azzurro spaziale
          vec3 atmosColor = mix(vec3(0.08, 0.42, 0.98), vec3(0.42, 0.82, 1.0), fresnel);
          // Accento dorato crepuscolare
          float twilight = clamp(1.0 - abs(sunDot) / 0.28, 0.0, 1.0);
          vec3 rimGlow = mix(atmosColor, vec3(1.0, 0.58, 0.24), pow(twilight, 2.8) * 0.42);

          // Alone visibile a 360° con intensificazione solare (0.35 baseline halo garantisce silhouette perfetta)
          float alpha = fresnel * 0.95 * (0.35 + 0.65 * sunFactor) * uOpacity;

          gl_FragColor = vec4(rimGlow, alpha);
        }
      `,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    };
    const atmosMat = new THREE.ShaderMaterial(atmosShaderDef);
    atmosMat.opacity = initialGeo ? 0.0 : 1.0;
    const atmosMesh = new THREE.Mesh(atmosGeo, atmosMat);
    if (initialGeo) {
      atmosMesh.visible = false;
    }
    globeGroup.add(atmosMesh);

    // 9. RADAR METEOROLOGICO REALE RAINVIEWER (DOPPLER + SATELLITE IR, ZERO NUVOLE STATICHE FITTIZIE)
    const radarCanvas = document.createElement('canvas');
    radarCanvas.width = 1024;
    radarCanvas.height = 512;
    const radarTexture = new THREE.CanvasTexture(radarCanvas);
    radarTexture.colorSpace = THREE.SRGBColorSpace;
    radarTexture.minFilter = THREE.LinearFilter;
    radarTexture.magFilter = THREE.LinearFilter;

    let hasRadarTiles = false;
    let latestRadarPayload = null;
    let latestSatelliteFrame = null;
    let timelineFramesCache = [];

    // Strato nuvoloso atmosferico morbido e privo di artefatti/quadratini (5-tap blur + soglia smoothstep)
    const staticCloudsTexture = textureLoader.load('/textures/earth_clouds_1024.png');
    staticCloudsTexture.colorSpace = THREE.SRGBColorSpace;
    staticCloudsTexture.minFilter = THREE.LinearFilter;
    staticCloudsTexture.magFilter = THREE.LinearFilter;
    staticCloudsTexture.anisotropy = maxAnisotropy;
    const staticCloudsGeo = new THREE.SphereGeometry(raggioGlobo + 0.48, 64, 48);
    const staticCloudsMat = new THREE.ShaderMaterial({
      uniforms: {
        uCloudTexture: { value: staticCloudsTexture },
        uSunDirection: { value: sunNormalizedDir },
        uOpacity: { value: initialGeo ? 0.0 : 0.46 },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        void main() {
          vUv = uv;
          vWorldNormal = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform sampler2D uCloudTexture;
        uniform vec3 uSunDirection;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec3 vWorldNormal;

        void main() {
          vec2 texel = vec2(1.0 / 1024.0, 1.0 / 512.0) * 2.4;
          float c0 = texture2D(uCloudTexture, vUv).r;
          float c1 = texture2D(uCloudTexture, vUv + vec2(texel.x, 0.0)).r;
          float c2 = texture2D(uCloudTexture, vUv - vec2(texel.x, 0.0)).r;
          float c3 = texture2D(uCloudTexture, vUv + vec2(0.0, texel.y)).r;
          float c4 = texture2D(uCloudTexture, vUv - vec2(0.0, texel.y)).r;
          float c5 = texture2D(uCloudTexture, vUv + vec2(texel.x, texel.y)).r;
          float c6 = texture2D(uCloudTexture, vUv + vec2(-texel.x, texel.y)).r;
          float c7 = texture2D(uCloudTexture, vUv + vec2(texel.x, -texel.y)).r;
          float c8 = texture2D(uCloudTexture, vUv + vec2(-texel.x, -texel.y)).r;
          float avgCloud = (c0 * 4.0 + (c1 + c2 + c3 + c4) * 2.0 + (c5 + c6 + c7 + c8)) / 16.0;

          // Elimina al 100% ogni quadratino/artefatto di compressione della texture (< 0.42 -> trasparente)
          float cloudAlpha = smoothstep(0.42, 0.92, avgCloud);
          if (cloudAlpha < 0.01) discard;

          float sunDot = dot(normalize(vWorldNormal), uSunDirection);
          float dayLight = mix(0.30, 1.0, smoothstep(-0.22, 0.30, sunDot));
          vec3 cloudColor = mix(vec3(0.55, 0.68, 0.88), vec3(0.97, 0.99, 1.0), dayLight);

          gl_FragColor = vec4(cloudColor, cloudAlpha * uOpacity);
        }
      `,
      transparent: true,
      depthWrite: false,
    });
    const staticCloudsMesh = new THREE.Mesh(staticCloudsGeo, staticCloudsMat);
    staticCloudsMesh.visible = !initialGeo;
    globeGroup.add(staticCloudsMesh);

    const cloudsGeo = new THREE.SphereGeometry(raggioGlobo + 0.65, 64, 48);
    const cloudsMat = new THREE.MeshStandardMaterial({
      map: radarTexture,
      transparent: true,
      opacity: 0.72,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    const cloudsMesh = new THREE.Mesh(cloudsGeo, cloudsMat);
    cloudsMesh.visible = false;
    globeGroup.add(cloudsMesh);

    const renderRadarFrameAtIndex = async (idx, payloadOverride = null) => {
      const payload = payloadOverride || latestRadarPayload;
      if (!payload || !isAlive) return;
      const frames = collectRainViewerTimelineFrames(payload).slice(-6);
      timelineFramesCache = frames;
      if (frames.length === 0) {
        hasRadarTiles = false;
        cloudsMesh.visible = false;
        setRadarMeta((prev) => ({
          ...prev,
          status: 'unavailable',
          frames: [],
          isPlaying: false,
        }));
        return;
      }
      const safeIdx = ((idx % frames.length) + frames.length) % frames.length;
      const frame = frames[safeIdx];
      try {
        const result = await composeRainViewerFrameCanvas(radarCanvas, payload, frame, latestSatelliteFrame);
        if (!isAlive) return;
        if (result && result.tilesLoaded > 0) {
          hasRadarTiles = true;
          cloudsMat.map = radarTexture;
          cloudsMat.opacity = 0.72;
          cloudsMesh.visible = weatherEnabled && !isPoliticalActiveRef.current;
          radarTexture.needsUpdate = true;
          cloudsMat.needsUpdate = true;
          setRadarMeta((prev) => ({
            ...prev,
            status: 'live',
            source: result.source || 'RainViewer Doppler Radar + Open-Meteo',
            updatedAt: result.radarTimestamp || result.satelliteTimestamp || frame.time || null,
            frames,
            frameIdx: safeIdx,
          }));
        } else {
          hasRadarTiles = false;
          cloudsMesh.visible = false;
          setRadarMeta((prev) => ({ ...prev, status: 'unavailable', isPlaying: false }));
        }
      } catch {
        hasRadarTiles = false;
        cloudsMesh.visible = false;
        setRadarMeta((prev) => ({ ...prev, status: 'unavailable', isPlaying: false }));
      }
    };

    radarStepRef.current = renderRadarFrameAtIndex;

    const refreshRealRadarOverlay = async () => {
      try {
        const payload = await getRainViewerRadarData();
        if (!isAlive) return;
        if (!payload) {
          hasRadarTiles = false;
          cloudsMesh.visible = false;
          setRadarMeta((prev) => ({ ...prev, status: 'unavailable', frames: [], isPlaying: false }));
          return;
        }
        latestRadarPayload = payload;
        latestSatelliteFrame =
          payload.satelliteFrames && payload.satelliteFrames.length > 0
            ? payload.satelliteFrames[payload.satelliteFrames.length - 1]
            : null;
        const frames = collectRainViewerTimelineFrames(payload).slice(-6);
        timelineFramesCache = frames;
        await renderRadarFrameAtIndex(Math.max(0, frames.length - 1), payload);
      } catch {
        if (!isAlive) return;
        hasRadarTiles = false;
        cloudsMesh.visible = false;
        setRadarMeta((prev) => ({ ...prev, status: 'unavailable', frames: [], isPlaying: false }));
      }
    };
    const radarInitTimeout = setTimeout(refreshRealRadarOverlay, 600);
    const radarRefreshInterval = setInterval(refreshRealRadarOverlay, 5 * 60 * 1000);

    // Gruppo badge meteo live (☀️ Sole, ☁️ Nubi, 🌧️ Pioggia, ❄️ Neve, ⛈️ Temporale) + flussi vento e particelle 3D
    const weatherMarkersGroup = new THREE.Group();
    const windStreamGroup = new THREE.Group();
    const precipParticlesGroup = new THREE.Group();
    if (initialGeo) {
      weatherMarkersGroup.visible = false;
      windStreamGroup.visible = false;
      precipParticlesGroup.visible = false;
    }
    globeGroup.add(weatherMarkersGroup);
    globeGroup.add(windStreamGroup);
    globeGroup.add(precipParticlesGroup);

    // Weather state reference inside Three.js
    let weatherEnabled = true;
    toggleWeatherRef.current = (forceValue) => {
      const next = typeof forceValue === 'boolean' ? forceValue : !weatherEnabled;
      weatherEnabled = next;
      setIsWeatherActive(next);
      if (!isPoliticalActiveRef.current) {
        staticCloudsMesh.visible = next;
        cloudsMesh.visible = next && hasRadarTiles;
        weatherMarkersGroup.visible = next;
        windStreamGroup.visible = next;
        precipParticlesGroup.visible = next;
        if (globoMat.uniforms?.uWeatherActive) {
          globoMat.uniforms.uWeatherActive.value = next ? 1.0 : 0.0;
        }
      }
      return next;
    };

    // 7B. DISSOLVENZA STANDARD ↔ GEOPOLITICO (2 MESH SEPARATI, RAGGIO 60 vs 60.02 ANTI Z-FIGHTING)
    const politicalTexture = createPoliticalGlobeTexture();

    // Mesh Geopolitico dedicato con raggio 60.02 per evitare z-fighting
    const globoPoliticoGeo = new THREE.SphereGeometry(raggioGlobo + 0.02, 64, 64);
    const globoPoliticoMat = new THREE.MeshStandardMaterial({
      map: politicalTexture,
      roughness: 0.55,
      metalness: 0.05,
      emissive: new THREE.Color(0x1a3d66),
      emissiveIntensity: 0.22,
      transparent: true,
      opacity: initialGeo ? 1.0 : 0.0,
      depthWrite: true,
    });
    const globoPoliticoMesh = new THREE.Mesh(globoPoliticoGeo, globoPoliticoMat);
    globoPoliticoMesh.visible = initialGeo;
    globeGroup.add(globoPoliticoMesh);

    if (initialGeo) {
      staticCloudsMesh.visible = false;
      cloudsMesh.visible = false;
      weatherMarkersGroup.visible = false;
      windStreamGroup.visible = false;
      precipParticlesGroup.visible = false;
      atmosMesh.visible = false;
      sunLight.intensity = 0.95;
      spaceAmbient.intensity = 0.85;
      cyanRimLight.intensity = 0.15;
      setIsPoliticalRevealed(true);
    }
    const isPoliticalActiveRef = { current: initialGeo };

    // Crossfade fluido a 600ms ease-in-out cubic tra i due mesh
    let crossfadeAnimationId = null;
    togglePoliticalRevealRef.current = (forceValue) => {
      const nextActive = typeof forceValue === 'boolean' 
        ? forceValue 
        : !isPoliticalActiveRef.current;
      isPoliticalActiveRef.current = nextActive;
      setIsPoliticalRevealed(nextActive);

      if (crossfadeAnimationId) {
        cancelAnimationFrame(crossfadeAnimationId);
      }

      globoPoliticoMesh.visible = true;
      globoMesh.visible = true;
      atmosMesh.visible = true;

      const startPhotoOpacity = globoMat.opacity;
      const startPolOpacity = globoPoliticoMat.opacity;
      const targetPhotoOpacity = nextActive ? 0.0 : 1.0;
      const targetPolOpacity = nextActive ? 1.0 : 0.0;
      const startTime = performance.now();
      const duration = 600; // 600ms da specifica

      const stepCrossfade = (now) => {
        const elapsed = now - startTime;
        const progress = Math.min(elapsed / duration, 1.0);
        // Easing cubico ease-in-out: 4*t^3 oppure 1 - (-2t+2)^3 / 2
        const ease = progress < 0.5
          ? 4 * progress * progress * progress
          : 1 - Math.pow(-2 * progress + 2, 3) / 2;

        const currentPhotoOpacity = startPhotoOpacity + (targetPhotoOpacity - startPhotoOpacity) * ease;
        globoMat.opacity = currentPhotoOpacity;
        if (globoMat.uniforms && globoMat.uniforms.uOpacity) {
          globoMat.uniforms.uOpacity.value = currentPhotoOpacity;
        }
        if (atmosMat.uniforms && atmosMat.uniforms.uOpacity) {
          atmosMat.uniforms.uOpacity.value = currentPhotoOpacity;
        }
        atmosMat.opacity = currentPhotoOpacity;

        globoPoliticoMat.opacity = startPolOpacity + (targetPolOpacity - startPolOpacity) * ease;
        globoMat.needsUpdate = true;
        atmosMat.needsUpdate = true;
        globoPoliticoMat.needsUpdate = true;

        if (progress < 1.0) {
          crossfadeAnimationId = requestAnimationFrame(stepCrossfade);
        } else {
          crossfadeAnimationId = null;
          globoPoliticoMesh.visible = nextActive;
          globoMesh.visible = !nextActive;
          atmosMesh.visible = !nextActive;
          if (nextActive) {
            staticCloudsMesh.visible = false;
            cloudsMesh.visible = false;
            weatherMarkersGroup.visible = false;
            windStreamGroup.visible = false;
            precipParticlesGroup.visible = false;
            if (globoMat.uniforms?.uWeatherActive) globoMat.uniforms.uWeatherActive.value = 0.0;
            atmosMesh.visible = false;
            sunLight.intensity = 0.95;
            spaceAmbient.intensity = 0.85;
            cyanRimLight.intensity = 0.15;
          } else {
            staticCloudsMesh.visible = weatherEnabled;
            cloudsMesh.visible = weatherEnabled && hasRadarTiles;
            weatherMarkersGroup.visible = weatherEnabled;
            windStreamGroup.visible = weatherEnabled;
            precipParticlesGroup.visible = weatherEnabled;
            if (globoMat.uniforms?.uWeatherActive) globoMat.uniforms.uWeatherActive.value = weatherEnabled ? 1.0 : 0.0;
            atmosMesh.visible = true;
            sunLight.intensity = 1.25;
            spaceAmbient.intensity = 0.75;
          }
        }
      };

      crossfadeAnimationId = requestAnimationFrame(stepCrossfade);
      return nextActive;
    };

    // 10A. RIFERIMENTI E CONTROLLO TERRESTRE REALE SFERICO
    // Nessun modello o animazione fittizia: solo Terra sferica geospaziale reale.

    // Conversione Coordinate Geografiche (Lat, Lng) in Coordinate Cartesiane 3D
    // Matematica esatta per texture equirettangolare su Three.js SphereGeometry:
    function convertiCoordinate(lat, lng, raggio) {
      const theta = (90 - lat) * (Math.PI / 180);
      const phi = (lng + 180) * (Math.PI / 180);
      return new THREE.Vector3(
        -raggio * Math.cos(phi) * Math.sin(theta),
        raggio * Math.cos(theta),
        raggio * Math.sin(phi) * Math.sin(theta)
      );
    }

    // 11. GRUPPO PUNTI GEOGRAFICI & ANNUNCI (PRECISIONE MILLIMETRICA SUL GLOBO)
    // Punti fissati rigidamente alle coordinate reali: Spagna in Spagna, Cina in Cina, Italia in Italia.
    const nationalMarkersGroup = new THREE.Group();
    globeGroup.add(nationalMarkersGroup);

    const clickableNodes = [];
    const pulsingRings = [];
    const piBlinkingMaterials = [];
    const adPulsePins = [];
    const windStreamEntries = [];
    const precipParticleEntries = [];
    const createdResources = [];
    // 🛰️ COSTRUZIONE DELLA FLOTTA SPAZIALE INGEGNERISTICA (10 SATELLITI AUTONOMI 3D)
    // Ciascun veicolo spaziale possiede geometrie PBR dedicate (MLI oro/argento, celle solari blu, pannelli radar SAR, specchi Cassegrain, antenne a tromba)
    const sharedAerospaceMaterials = createSharedAerospaceMaterials();
    Object.values(sharedAerospaceMaterials).forEach((mat) => {
      createdResources.push({ mat });
    });

    const computeRelayOrbitPos = (satEntry, angle) => {
      const r = satEntry.orbitRadius || raggioGlobo * (satEntry.orbitMultiplier || 1.24);
      const inc = satEntry.inclination || 0.4;
      const yaw = satEntry.startAngle || 0;
      const p = new THREE.Vector3(Math.cos(angle) * r, 0, Math.sin(angle) * r);
      p.applyAxisAngle(new THREE.Vector3(1, 0, 0), inc);
      p.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      return p;
    };

    const ensureCircularRelayOrbitGeometry = (satEntry) => {
      if (!satEntry || !satEntry.orbitLine || satEntry.orbitMode === 'circular') return;
      const pts = [];
      const segments = 96;
      for (let i = 0; i < segments; i++) {
        pts.push(computeRelayOrbitPos(satEntry, (i / segments) * Math.PI * 2));
      }
      if (satEntry.orbitLine.geometry) satEntry.orbitLine.geometry.dispose();
      satEntry.orbitLine.geometry = new THREE.BufferGeometry().setFromPoints(pts);
      satEntry.orbitMode = 'circular';
    };

    const activeSatellites = [];
    const satellitesData = INITIAL_SATELLITES_CATALOG.map((sat) => ({
      ...sat,
      orbitRadius: raggioGlobo * sat.orbitMultiplier,
      angle: sat.startAngle || 0,
    }));

    const rebuildSatelliteOrbitGeometry = (satEntry, nowDate) => {
      if (!satEntry || !satEntry.orbitLine) return;
      const omm = satelliteTelemetryStore.getOmmRecord(satEntry.id);
      if (!omm) {
        return;
      }
      const trackPoints = computeInstantaneousOrbitTrack(omm, nowDate, 96);
      if (!trackPoints || trackPoints.length < 3) {
        return;
      }
      const vectors = trackPoints.map((pt) =>
        convertiCoordinate(pt.lat, pt.lng, altitudeKmToGlobeRadius(pt.altitudeKm, raggioGlobo))
      );
      if (satEntry.orbitLine.geometry) {
        satEntry.orbitLine.geometry.dispose();
      }
      satEntry.orbitLine.geometry = new THREE.BufferGeometry().setFromPoints(vectors);
      satEntry.orbitMode = 'live';
      satEntry.lastOrbitSyncMs = nowDate.getTime();
    };

    satellitesData.forEach((sat) => {
      // 1. Traiettoria orbitale (reale da CelesTrak OMM per NORAD live o orbita relay calibrata per nodi logici)
      const orbitGeo = new THREE.BufferGeometry();
      const orbitMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(sat.color),
        transparent: true,
        opacity: 0.04,
      });
      const orbitLine = new THREE.LineLoop(orbitGeo, orbitMat);
      orbitLine.visible = false;
      globeGroup.add(orbitLine);
      createdResources.push({ mat: orbitMat });

      // 2. Collegamento visivo Nadir (raggio verticale dal satellite alla sua proiezione sulla Terra)
      const nadirGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 1, 0),
      ]);
      const nadirMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(sat.color),
        transparent: true,
        opacity: 0.45,
      });
      const nadirLine = new THREE.Line(nadirGeo, nadirMat);
      nadirLine.visible = false;
      globeGroup.add(nadirLine);
      createdResources.push({ geo: nadirGeo, mat: nadirMat });

      const footprintGeo = new THREE.RingGeometry(0.9, 1.8, 28);
      const footprintMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(sat.color),
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const nadirFootprint = new THREE.Mesh(footprintGeo, footprintMat);
      nadirFootprint.visible = false;
      globeGroup.add(nadirFootprint);
      createdResources.push({ geo: footprintGeo, mat: footprintMat });

      // 3. Modello ingegneristico 3D del veicolo spaziale
      const { craftGroup, clickables, strobeBeacons, radarPulse, badgeSprite, wingSolarMat, lightMode } = buildEngineeredSpacecraft(
        sat,
        sharedAerospaceMaterials,
        textureLoader
      );
      craftGroup.visible = false;
      globeGroup.add(craftGroup);

      clickables.forEach((mesh) => {
        clickableNodes.push(mesh);
      });

      activeSatellites.push({
        ...sat,
        craftGroup,
        orbitLine,
        nadirLine,
        nadirFootprint,
        strobeBeacons: strobeBeacons || [],
        radarPulse,
        badgeSprite,
        wingSolarMat,
        lightMode,
        orbitMode: 'none',
        lastOrbitSyncMs: 0,
      });
    });

    const syncSatellitesRealState = () => {
      const nowDate = new Date();
      const snap = satelliteTelemetryStore.getSnapshot(nowDate);
      setSatelliteTelemetryMap(snap);

      activeSatellites.forEach((sat) => {
        const engineActive = satelliteEngine.isSatelliteActive(sat.id);
        const telemetry = snap[sat.id];
        if (!engineActive) {
          sat.craftGroup.visible = false;
          sat.orbitLine.visible = false;
          sat.nadirLine.visible = false;
          sat.nadirFootprint.visible = false;
          return;
        }

        const hasRealTrack =
          telemetry &&
          telemetry.status === 'live' &&
          typeof telemetry.lat === 'number' &&
          typeof telemetry.lng === 'number' &&
          typeof telemetry.altitudeKm === 'number';

        if (hasRealTrack) {
          rebuildSatelliteOrbitGeometry(sat, nowDate);
          const orbitR = altitudeKmToGlobeRadius(telemetry.altitudeKm, raggioGlobo);
          const pos = convertiCoordinate(telemetry.lat, telemetry.lng, orbitR);
          sat.craftGroup.position.copy(pos);
        } else {
          ensureCircularRelayOrbitGeometry(sat);
          const pos = computeRelayOrbitPos(sat, sat.angle || 0);
          sat.craftGroup.position.copy(pos);
        }

        sat.craftGroup.visible = true;
        sat.orbitLine.visible = true;
        const isSelected = selectedSatelliteIdRef.current === sat.id;
        sat.orbitLine.material.opacity = isSelected ? 0.72 : 0.22;
      });
    };

    const unsubscribeEngine = satelliteEngine.subscribe(() => {
      syncSatellitesRealState();
    });
    const unsubscribeTelemetry = satelliteTelemetryStore.subscribe((snap) => {
      if (!isAlive) return;
      setSatelliteTelemetryMap(snap);
      syncSatellitesRealState();
    });
    satelliteTelemetryStore.refreshAll().catch(() => {});
    const telemetryOmmRefreshInterval = setInterval(() => {
      satelliteTelemetryStore.refreshAll(true).catch(() => {});
    }, 15 * 60 * 1000);
    const telemetryHudTicker = setInterval(() => {
      if (isAlive) {
        setSatelliteTelemetryMap(satelliteTelemetryStore.getSnapshot(new Date()));
      }
    }, 1000);

    // A) BANDIERE E INDICATORI DEI PAESI (Solo paesi con PIN interni/approvati attivi o paese selezionato)
    const rawSourceListings = (allListings && allListings.length > 0) ? allListings : (listings || []);
    const sourceListings = rawSourceListings.filter(isApprovedGlobeListingPin);
    const countryListingsMap = new Map();
    sourceListings.forEach((item) => {
      const c = getCountryForListing(item, COUNTRIES);
      if (c && c.id) {
        if (!countryListingsMap.has(c.id)) {
          countryListingsMap.set(c.id, []);
        }
        countryListingsMap.get(c.id).push(item);
      }
    });

    COUNTRIES.forEach((country) => {
      if (!isValidCoord(country.lat, country.lng)) return;
      const countryItems = countryListingsMap.get(country.id) || [];
      const listingsCount = countryItems.length;

      const isSelected = selectedCountryId === country.id;
      // Mostra sul Globo esclusivamente i paesi con PIN interni/approvati o selezione attiva
      if (listingsCount === 0 && !isSelected) return;

      const pos = convertiCoordinate(country.lat, country.lng, raggioGlobo);
      const normal = pos.clone().normalize();
      // Bianco e Verde Neon ad alto contrasto (#00ff66 quando selezionato)
      const pinColor = isSelected ? 0x00ff66 : 0xffffff;

      // 1. Perno verticale 3D ancorato alla superficie terrestre
      const stemHeight = 2.8;
      const stemGeo = new THREE.CylinderGeometry(0.12, 0.12, stemHeight, 8);
      const stemMat = new THREE.MeshBasicMaterial({ color: pinColor, opacity: 0.85, transparent: true });
      const stemMesh = new THREE.Mesh(stemGeo, stemMat);
      const stemPos = pos.clone().add(normal.clone().multiplyScalar(stemHeight * 0.5));
      stemMesh.position.copy(stemPos);
      stemMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
      stemMesh.userData = { ...country, isNationalMarker: true, listingsCount };
      nationalMarkersGroup.add(stemMesh);
      clickableNodes.push(stemMesh);
      createdResources.push({ geo: stemGeo, mat: stemMat });

      // 2. Nucleo luminoso sferico in cima al perno
      const pinHeadGeo = new THREE.SphereGeometry(0.75, 14, 14);
      const pinHeadMat = new THREE.MeshBasicMaterial({ color: pinColor });
      const pinHeadMesh = new THREE.Mesh(pinHeadGeo, pinHeadMat);
      pinHeadMesh.position.copy(pos.clone().add(normal.clone().multiplyScalar(stemHeight)));
      pinHeadMesh.userData = { ...country, isNationalMarker: true, listingsCount };
      nationalMarkersGroup.add(pinHeadMesh);
      clickableNodes.push(pinHeadMesh);
      createdResources.push({ geo: pinHeadGeo, mat: pinHeadMat });

      // 3. Mini-anello radar alla base
      const baseRingGeo = new THREE.RingGeometry(0.4, 1.4, 16);
      const baseRingMat = new THREE.MeshBasicMaterial({
        color: pinColor,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const baseRing = new THREE.Mesh(baseRingGeo, baseRingMat);
      baseRing.position.copy(pos.clone().add(normal.clone().multiplyScalar(0.2)));
      baseRing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
      nationalMarkersGroup.add(baseRing);
      pulsingRings.push({ ring: baseRing, baseScale: 1.0 });
      createdResources.push({ geo: baseRingGeo, mat: baseRingMat });

      // Mostra l'etichetta solo se il paese ha annunci attivi o è attualmente selezionato, per evitare sovrapposizioni illeggibili
      if (isSelected || listingsCount > 0) {
        const { sprite, texture, material } = createCountrySprite(country, isSelected, listingsCount);
        sprite.position.copy(pos.clone().add(normal.clone().multiplyScalar(stemHeight + 1.8)));
        nationalMarkersGroup.add(sprite);
        clickableNodes.push(sprite);
        createdResources.push({ texture, mat: material });
      }
    });

    // B) MARKER PUNTUALI PER GLI ANNUNCI (solo utenti autenticati Pi SDK / approvati H2W)
    const activeListingsList = ((allListings && allListings.length > 0)
      ? allListings
      : (listings && Array.isArray(listings) ? listings : [])
    ).filter(isApprovedGlobeListingPin);
    globeListingEntriesRef.current = [];
    globeMerchantGroupsRef.current = [];
    globeChatGroupsRef.current = [];

    activeListingsList.forEach((listing, lIdx) => {
      if (!isValidCoord(listing.lat, listing.lng)) return;

      const pos = convertiCoordinate(listing.lat, listing.lng, raggioGlobo);
      const normal = pos.clone().normalize();
      const listingGroup = new THREE.Group();
      nationalMarkersGroup.add(listingGroup);

      const isCarpool = listing.subcategory === 'trasferte_passaggi_carpool' || 
        (listing.tags && listing.tags.some(t => /trasfert|carpool|passagg/i.test(t))) ||
        /trasfert|carpool|passagg/i.test(listing.title || '');
      const isSell = (listing.intent === 'VENDO' || listing.action_type === 'vendo') && !isCarpool;
      const isService = (listing.intent === 'OFFRO_SERVIZIO' || listing.category === 'servizi_lavoro_buoni') && !isCarpool;

      // Palette rigorosa Bianco e Verde Neon (#00ff66) per gli annunci
      const pinColor = (isSell || isCarpool || isService) ? 0x00ff66 : 0xffffff;

      // 1. Sottile perno verticale 3D ancorato alla superficie
      const stemHeight = 2.4;
      const stemGeo = new THREE.CylinderGeometry(0.12, 0.12, stemHeight, 8);
      const stemMat = new THREE.MeshBasicMaterial({ color: pinColor, opacity: 0.85, transparent: true });
      const stemMesh = new THREE.Mesh(stemGeo, stemMat);
      // Posiziona il perno lungo la normale
      const stemPos = pos.clone().add(normal.clone().multiplyScalar(stemHeight * 0.5));
      stemMesh.position.copy(stemPos);
      stemMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
      stemMesh.userData = { isListingMarker: true, listing, name: listing.title, lat: listing.lat, lng: listing.lng };
      listingGroup.add(stemMesh);
      clickableNodes.push(stemMesh);
      createdResources.push({ geo: stemGeo, mat: stemMat });

      // 2. Nucleo luminoso sferico in cima al perno
      const pinHeadGeo = new THREE.SphereGeometry(0.85, 14, 14);
      const pinHeadMat = new THREE.MeshBasicMaterial({ color: pinColor });
      const pinHeadMesh = new THREE.Mesh(pinHeadGeo, pinHeadMat);
      pinHeadMesh.position.copy(pos.clone().add(normal.clone().multiplyScalar(stemHeight)));
      pinHeadMesh.userData = { isListingMarker: true, listing, name: listing.title, lat: listing.lat, lng: listing.lng };
      listingGroup.add(pinHeadMesh);
      clickableNodes.push(pinHeadMesh);
      createdResources.push({ geo: pinHeadGeo, mat: pinHeadMat });

      // 3. Mini-anello radar alla base dell'annuncio
      const baseRingGeo = new THREE.RingGeometry(0.3, 1.2, 16);
      const baseRingMat = new THREE.MeshBasicMaterial({
        color: pinColor,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const baseRing = new THREE.Mesh(baseRingGeo, baseRingMat);
      baseRing.position.copy(pos.clone().add(normal.clone().multiplyScalar(0.2)));
      baseRing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
      listingGroup.add(baseRing);
      pulsingRings.push({ ring: baseRing, baseScale: 1.0 });
      createdResources.push({ geo: baseRingGeo, mat: baseRingMat });

      // 4. Badge compatto descrittivo dell'annuncio (Billboard 3D)
      const { sprite, texture, material } = createListingSprite(listing);
      sprite.position.copy(pos.clone().add(normal.clone().multiplyScalar(stemHeight + 1.6)));
      listingGroup.add(sprite);
      clickableNodes.push(sprite);
      createdResources.push({ texture, mat: material });

      globeListingEntriesRef.current.push({
        id: listing.id ?? `listing_${lIdx}`,
        group: listingGroup,
        sprite,
      });
    });

    // C) SISTEMA PIN COMMERCIANTI & PUBBLICITÀ (solo paganti/sponsor approvati in H2W)
    const currentBizList = (sponsoredBusinessesRef.current || []).filter(isApprovedGlobeMerchantPin);
    currentBizList.forEach((biz) => {
      if (!isValidCoord(biz.lat, biz.lng)) return;
      const pinVisual = classifyMerchantPin(biz);

      const merchantGroup = new THREE.Group();
      nationalMarkersGroup.add(merchantGroup);

      const pos = convertiCoordinate(biz.lat, biz.lng, raggioGlobo);
      const normal = pos.clone().normalize();

      const isDouble = pinVisual.type === 'DOUBLE_RING';
      const isPiOnly = pinVisual.type === 'PI_ACCEPTED';
      const stemColor = pinVisual.threeColorHex;

      // 1. Perno 3D dorato o viola
      const stemHeight = isDouble ? 3.2 : 2.8;
      const stemGeo = new THREE.CylinderGeometry(0.14, 0.14, stemHeight, 8);
      const stemMat = new THREE.MeshBasicMaterial({
        color: stemColor,
        transparent: true,
        opacity: 0.92,
      });
      const stemMesh = new THREE.Mesh(stemGeo, stemMat);
      const stemPos = pos.clone().add(normal.clone().multiplyScalar(stemHeight * 0.5));
      stemMesh.position.copy(stemPos);
      stemMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
      stemMesh.userData = { isMerchantPin: true, biz, pinVisual, name: biz.name, lat: biz.lat, lng: biz.lng };
      merchantGroup.add(stemMesh);
      clickableNodes.push(stemMesh);
      createdResources.push({ geo: stemGeo, mat: stemMat });

      // 2. Testa sferica del PIN
      const pinHeadGeo = new THREE.SphereGeometry(isDouble ? 0.95 : 0.85, 16, 16);
      const pinHeadMat = new THREE.MeshBasicMaterial({ color: stemColor });
      const pinHeadMesh = new THREE.Mesh(pinHeadGeo, pinHeadMat);
      pinHeadMesh.position.copy(pos.clone().add(normal.clone().multiplyScalar(stemHeight)));
      pinHeadMesh.userData = { isMerchantPin: true, biz, pinVisual, name: biz.name, lat: biz.lat, lng: biz.lng };
      merchantGroup.add(pinHeadMesh);
      clickableNodes.push(pinHeadMesh);
      createdResources.push({ geo: pinHeadGeo, mat: pinHeadMat });

      // 3. Sistema Anelli alla base
      if (isDouble) {
        // DOPPIO ANELLO CONCENTRICO: Oro esterno (24k) + Viola interno (Pi Network)
        const outerRingGeo = new THREE.RingGeometry(0.7, 1.8, 24);
        const outerRingMat = new THREE.MeshBasicMaterial({
          color: 0xffd700,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
        outerRing.position.copy(pos.clone().add(normal.clone().multiplyScalar(0.25)));
        outerRing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
        merchantGroup.add(outerRing);
        pulsingRings.push({ ring: outerRing, baseScale: 1.1 });
        createdResources.push({ geo: outerRingGeo, mat: outerRingMat });

        const innerRingGeo = new THREE.RingGeometry(0.25, 0.65, 20);
        const innerRingMat = new THREE.MeshBasicMaterial({
          color: 0x8b5cf6,
          transparent: true,
          opacity: 0.95,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
        innerRing.position.copy(pos.clone().add(normal.clone().multiplyScalar(0.28)));
        innerRing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
        merchantGroup.add(innerRing);
        pulsingRings.push({ ring: innerRing, baseScale: 0.9 });
        createdResources.push({ geo: innerRingGeo, mat: innerRingMat });
      } else {
        // Anello singolo pulsante: Viola/Oro lampeggiante se accetta Pi; Oro puro fisso se pubblicità
        const baseRingGeo = new THREE.RingGeometry(0.4, 1.4, 20);
        const baseRingMat = new THREE.MeshBasicMaterial({
          color: pinVisual.threeRingHex,
          transparent: true,
          opacity: 0.8,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const baseRing = new THREE.Mesh(baseRingGeo, baseRingMat);
        baseRing.position.copy(pos.clone().add(normal.clone().multiplyScalar(0.22)));
        baseRing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
        merchantGroup.add(baseRing);
        pulsingRings.push({ ring: baseRing, baseScale: 1.0 });
        createdResources.push({ geo: baseRingGeo, mat: baseRingMat });
        if (isPiOnly) {
          piBlinkingMaterials.push({ headMat: pinHeadMat, ringMat: baseRingMat, stemMat });
        }
      }

      // 4. Cartello 3D descrittivo dell'attività (Billboard Sprite) - nascosto nella vista neutra per evitare mucchi
      const { sprite, texture, material } = createMerchantSprite(biz, pinVisual);
      sprite.position.copy(pos.clone().add(normal.clone().multiplyScalar(stemHeight + 1.8)));
      sprite.visible =
        activeChannelRef.current === 'PUBLISH_STORE' ||
        activeChannelRef.current === 'CREATOR_ADS' ||
        activeChannelRef.current === 'BUSINESS_ADS';
      merchantGroup.add(sprite);
      clickableNodes.push(sprite);
      createdResources.push({ texture, mat: material });
      globeMerchantGroupsRef.current.push({ group: merchantGroup, sprite });

      // Animazione periodica di ingrandimento temporaneo e ritorno normale per inserzionisti paganti
      if (pinVisual.hasAd) {
        adPulsePins.push({
          stemMesh,
          pinHeadMesh,
          sprite,
          basePos: pos.clone(),
          normal: normal.clone(),
          stemHeight,
          phase: adPulsePins.length * 0.9,
        });
      }
    });

    // D) CANALE CHAT: UTENTI ATTIVI PIONEER CON SIMBOLI 👨 E 👩 (solo utenti interni autenticati)
    const chatUsersList = (activeChatUsersRef.current || []).filter(isApprovedGlobeChatUserPin);
    chatUsersList.forEach((user) => {
      if (!isValidCoord(user.lat, user.lng)) return;

      const chatGroup = new THREE.Group();
      nationalMarkersGroup.add(chatGroup);

      const pos = convertiCoordinate(user.lat, user.lng, raggioGlobo);
      const normal = pos.clone().normalize();
      const userColor = user.gender === 'woman' ? 0xec4899 : 0x38bdf8;

      // Perno snello per l'utente
      const stemHeight = 2.6;
      const stemGeo = new THREE.CylinderGeometry(0.12, 0.12, stemHeight, 8);
      const stemMat = new THREE.MeshBasicMaterial({ color: userColor, transparent: true, opacity: 0.85 });
      const stemMesh = new THREE.Mesh(stemGeo, stemMat);
      const stemPos = pos.clone().add(normal.clone().multiplyScalar(stemHeight * 0.5));
      stemMesh.position.copy(stemPos);
      stemMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
      stemMesh.userData = { isChatUserPin: true, user, name: user.displayName, lat: user.lat, lng: user.lng };
      chatGroup.add(stemMesh);
      clickableNodes.push(stemMesh);
      createdResources.push({ geo: stemGeo, mat: stemMat });

      // Anello pulsante dell'utente attivo
      const userRingGeo = new THREE.RingGeometry(0.3, 1.2, 16);
      const userRingMat = new THREE.MeshBasicMaterial({
        color: userColor,
        transparent: true,
        opacity: 0.70,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const userRing = new THREE.Mesh(userRingGeo, userRingMat);
      userRing.position.copy(pos.clone().add(normal.clone().multiplyScalar(0.2)));
      userRing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
      chatGroup.add(userRing);
      pulsingRings.push({ ring: userRing, baseScale: 1.0 });
      createdResources.push({ geo: userRingGeo, mat: userRingMat });

      // Badge con simbolo 👨 Uomo o 👩 Donna - nascosto finché la presenza non è autorizzata dall'utente
      const { sprite, texture, material } = createChatUserSprite(user);
      const presenceAllowed = isGlobePresenceVisible();
      chatGroup.visible = presenceAllowed;
      sprite.visible = presenceAllowed && activeChannelRef.current === 'CHAT';
      sprite.position.copy(pos.clone().add(normal.clone().multiplyScalar(stemHeight + 1.6)));
      chatGroup.add(sprite);
      clickableNodes.push(sprite);
      createdResources.push({ texture, mat: material });
      globeChatGroupsRef.current.push({ group: chatGroup, sprite });
    });

    // E) BADGE METEO LIVE + FLUSSI VENTI & PRECIPITAZIONI 3D (☀️, ☁️, 🌧️, ❄️, ⛈️)
    getGlobalHubWeatherSnapshots().then((snapshots) => {
      if (!isAlive || !Array.isArray(snapshots)) return;
      snapshots.forEach((snap, sIdx) => {
        if (!isValidCoord(snap.lat, snap.lng)) return;
        const pos = convertiCoordinate(snap.lat, snap.lng, raggioGlobo);
        const normal = pos.clone().normalize();
        const { sprite, texture, material } = createWeatherHubSprite(snap);
        sprite.position.copy(pos.clone().add(normal.clone().multiplyScalar(2.4)));
        weatherMarkersGroup.add(sprite);
        clickableNodes.push(sprite);
        createdResources.push({ texture, mat: material });

        // Flusso vento 3D direzionale lungo l'arco locale
        const windDirRad = ((snap.windDirectionDeg ?? (sIdx * 45)) * Math.PI) / 180;
        const eastVec = new THREE.Vector3(0, 1, 0).cross(normal).normalize();
        const northVec = normal.clone().cross(eastVec).normalize();
        const flowDir = eastVec
          .clone()
          .multiplyScalar(Math.sin(windDirRad))
          .add(northVec.clone().multiplyScalar(Math.cos(windDirRad)))
          .normalize();
        const windArcPts = [];
        for (let step = 0; step <= 8; step++) {
          const t = (step / 8 - 0.5) * 6.5;
          const arcPt = pos
            .clone()
            .add(flowDir.clone().multiplyScalar(t))
            .normalize()
            .multiplyScalar(raggioGlobo + 1.35 + Math.sin((step / 8) * Math.PI) * 0.45);
          windArcPts.push(arcPt);
        }
        const windGeo = new THREE.BufferGeometry().setFromPoints(windArcPts);
        const windSpeedNorm = Math.min(1, Math.max(0.25, (snap.windSpeed || 14) / 45));
        const windMat = new THREE.LineBasicMaterial({
          color: snap.isStorm ? 0xa855f7 : 0x38bdf8,
          transparent: true,
          opacity: 0.42 + windSpeedNorm * 0.35,
        });
        const windLine = new THREE.Line(windGeo, windMat);
        windStreamGroup.add(windLine);
        windStreamEntries.push({
          mat: windMat,
          phase: sIdx * 0.7,
          speed: 1.5 + windSpeedNorm * 2.5,
          baseOpacity: 0.35 + windSpeedNorm * 0.35,
        });
        createdResources.push({ geo: windGeo, mat: windMat });

        // Particelle 3D di pioggia / temporale / neve sopra gli hub perturbati
        if (snap.isRain || snap.isStorm || snap.isSnow) {
          const particleCount = 18;
          const pPositions = new Float32Array(particleCount * 3);
          const pOffsets = [];
          for (let p = 0; p < particleCount; p++) {
            const offE = ((p % 5) - 2) * 0.7;
            const offN = (Math.floor(p / 5) - 1.5) * 0.7;
            const alt = 0.9 + ((p * 0.37) % 2.8);
            pOffsets.push({ offE, offN, alt });
            const worldPt = pos
              .clone()
              .add(eastVec.clone().multiplyScalar(offE))
              .add(northVec.clone().multiplyScalar(offN))
              .normalize()
              .multiplyScalar(raggioGlobo + alt);
            pPositions[p * 3] = worldPt.x;
            pPositions[p * 3 + 1] = worldPt.y;
            pPositions[p * 3 + 2] = worldPt.z;
          }
          const pGeo = new THREE.BufferGeometry();
          pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
          const pMat = new THREE.PointsMaterial({
            color: snap.isSnow ? 0xe0f2fe : snap.isStorm ? 0xc084fc : 0x38bdf8,
            size: snap.isSnow ? 0.55 : 0.45,
            transparent: true,
            opacity: 0.88,
            depthWrite: false,
          });
          const pPoints = new THREE.Points(pGeo, pMat);
          precipParticlesGroup.add(pPoints);
          precipParticleEntries.push({
            geo: pGeo,
            mat: pMat,
            basePos: pos.clone(),
            eastVec: eastVec.clone(),
            northVec: northVec.clone(),
            offsets: pOffsets,
            fallSpeed: snap.isSnow ? 0.015 : 0.045,
            isStorm: Boolean(snap.isStorm),
          });
          createdResources.push({ geo: pGeo, mat: pMat });
        }
      });
    }).catch(() => {});

    // 11B. RETICOLO VISIVO 3D DI INDIVIDUAZIONE ZONA (Target Reticle)
    const zoneReticleGroup = new THREE.Group();
    zoneReticleGroup.visible = false;
    globeGroup.add(zoneReticleGroup);

    const reticleInnerRingGeo = new THREE.RingGeometry(2.2, 2.9, 36);
    const reticleInnerRingMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const reticleInnerRing = new THREE.Mesh(reticleInnerRingGeo, reticleInnerRingMat);
    zoneReticleGroup.add(reticleInnerRing);

    const reticleOuterRingGeo = new THREE.RingGeometry(4.0, 4.6, 36);
    const reticleOuterRingMat = new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const reticleOuterRing = new THREE.Mesh(reticleOuterRingGeo, reticleOuterRingMat);
    zoneReticleGroup.add(reticleOuterRing);

    // Punto faro centrale brillante
    const reticleCenterGeo = new THREE.SphereGeometry(1.2, 16, 16);
    const reticleCenterMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
    });
    const reticleCenter = new THREE.Mesh(reticleCenterGeo, reticleCenterMat);
    zoneReticleGroup.add(reticleCenter);

    createdResources.push(
      { geo: reticleInnerRingGeo, mat: reticleInnerRingMat },
      { geo: reticleOuterRingGeo, mat: reticleOuterRingMat },
      { geo: reticleCenterGeo, mat: reticleCenterMat }
    );

    const positionZoneReticle = (country) => {
      if (!country || !isValidCoord(country.lat, country.lng)) {
        zoneReticleGroup.visible = false;
        return;
      }
      const pos = convertiCoordinate(country.lat, country.lng, raggioGlobo + 0.65);
      const normal = pos.clone().normalize();
      zoneReticleGroup.position.copy(pos);
      zoneReticleGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
      zoneReticleGroup.visible = true;
    };
    positionReticleRef.current = positionZoneReticle;

    // 12. LOGICA FLY-TO E ANIMAZIONI TELECAMERA
    let flyAnimationId = null;
    let isFlying = false;

    function flyTo(targetPosition, targetLookAt, duration = 1000, onComplete = null) {
      isFlying = true;
      const startPos = camera.position.clone();
      const startTarget = controls.target.clone();
      const startTime = performance.now();

      // Disattiva comandi utente durante il volo controllato
      controls.enabled = false;

      function step(now) {
        const elapsed = now - startTime;
        const progress = Math.min(elapsed / duration, 1.0);
        // Easing cubico fluido: 1 - (1 - progress)^3
        const ease = 1 - Math.pow(1 - progress, 3);

        camera.position.lerpVectors(startPos, targetPosition, ease);
        controls.target.lerpVectors(startTarget, targetLookAt, ease);
        controls.update();

        if (progress < 1.0) {
          flyAnimationId = requestAnimationFrame(step);
        } else {
          flyAnimationId = null;
          isFlying = false;
          controls.enabled = true;
          if (onComplete) onComplete();
        }
      }

      if (flyAnimationId) cancelAnimationFrame(flyAnimationId);
      flyAnimationId = requestAnimationFrame(step);
    }

    // Funzione Reset "Mondo": riporta la telecamera alla vista macro globale intera
    const flyToGlobalView = (showToast = true) => {
      zoneReticleGroup.visible = false;
      setActiveZoneSynced(null);
      setIsZoomingIn(false);

      flyTo(defaultCameraPos, defaultCameraTarget, 950, () => {
        // Garantisce che il gruppo marker torni visibile in macro view
        nationalMarkersGroup.visible = true;
        setIsMacroZoom(true);
        isMacroRef.current = true;
        if (onZoomModeChange) onZoomModeChange('MACRO');
        if (showToast) {
          toast.success("🌍 Vista Globale ripristinata", {
            description: "Telecamera centrata sulla panoramica macro del Mondo",
            duration: 2500,
          });
        }
      });
    };
    flyToResetRef.current = flyToGlobalView;

    // Funzione Fly-To su un paese o annuncio specifico con ingrandimento concreto
    const flyToCountry = (country, onArrivedCallback = null, triggerZoneArrival = true) => {
      if (!country || !isValidCoord(country.lat, country.lng)) return;
      positionZoneReticle(country);
      setActiveZoneSynced(country);
      setIsZoomingIn(true);

      const countryPos = convertiCoordinate(country.lat, country.lng, raggioGlobo);
      // Trasforma le coordinate locali rispetto alla rotazione e inclinazione reale della sfera
      globeGroup.updateMatrixWorld(true);
      const worldPos = globeGroup.localToWorld(countryPos.clone());
      const direction = worldPos.clone().normalize();

      // INGRANDIMENTO NITIDO: distanza 86 (vs raggio 60) per vedere chiaramente continente/nazione senza sgranare la texture
      const targetPos = direction.multiplyScalar(86);
      const targetLookAt = new THREE.Vector3(0, 0, 0);

      flyTo(targetPos, targetLookAt, 1050, () => {
        setIsZoomingIn(false);
        if (onArrivedCallback) {
          onArrivedCallback(country);
        }
        if (triggerZoneArrival && onZoneZoomArrivedRef.current) {
          onZoneZoomArrivedRef.current(country);
        }
      });
    };
    flyToCountryRef.current = flyToCountry;

    // Funzione Fly-To su un satellite specifico nello spazio (live CelesTrak o nodo orbitale logico)
    const flyToSatellite = (satIdOrType, launchChannelOnArrive = false) => {
      const sat = activeSatellites.find((s) => s.id === satIdOrType || s.type === satIdOrType || s.legacyType === satIdOrType);
      if (!sat || !sat.craftGroup) return;

      setSelectedSatelliteSynced(sat.id);
      if (!satelliteEngine.isSatelliteActive(sat.id)) {
        satelliteEngine.setSatelliteActive(sat.id, true);
      }
      syncSatellitesRealState();

      const telemetry = satelliteTelemetryStore.getSatelliteTelemetry(sat.id, new Date());
      zoneReticleGroup.visible = false;
      setActiveZoneSynced(null);

      globeGroup.updateMatrixWorld(true);
      let localSatPos;
      if (telemetry.status === 'live' && typeof telemetry.lat === 'number' && typeof telemetry.lng === 'number') {
        const orbitR = altitudeKmToGlobeRadius(telemetry.altitudeKm, raggioGlobo);
        localSatPos = convertiCoordinate(telemetry.lat, telemetry.lng, orbitR);
      } else {
        localSatPos = computeRelayOrbitPos(sat, sat.angle || 0);
      }
      sat.craftGroup.position.copy(localSatPos);
      const satWorldPos = globeGroup.localToWorld(localSatPos.clone());
      const dir = satWorldPos.clone().normalize();
      const camPos = satWorldPos.clone().add(dir.clone().multiplyScalar(28)).add(new THREE.Vector3(0, 8, 12));

      flyTo(camPos, satWorldPos, 420, () => {
        if (telemetry.status === 'live') {
          toast.info(`🛰️ ${sat.codeName} • ${formatCoordLat(telemetry.lat)}, ${formatCoordLng(telemetry.lng)}`, {
            description: `Quota reale ${telemetry.altitudeKm?.toFixed(1)} km • ${telemetry.source}`,
            duration: 3000,
          });
        } else {
          toast.info(`🛰️ ${sat.name} (${sat.codeName})`, {
            description: telemetry.unavailableReason || 'Canale logico HAVE2WANT in orbita sul Globo 3D.',
            duration: 3000,
          });
        }
        if (launchChannelOnArrive && onOpenSatelliteRef.current) {
          onOpenSatelliteRef.current(sat.id || sat.type);
        }
      });
    };
    flyToSatelliteRef.current = flyToSatellite;

    // Zoom manuale incrementale controllato (avvicina/allontana senza MAI resettare o applicare fallback su Roma)
    const zoomInManual = () => {
      if (!camera || !controls) return;
      const dir = camera.position.clone().sub(controls.target).normalize();
      const currentDist = camera.position.distanceTo(controls.target);

      // Se siamo già vicini al globo, ingrandisci passando alla cartina con edifici 3D sul territorio attivo o centrato
      if (currentDist <= 88 && onEnterUrban3DRef.current) {
        globeGroup.updateMatrixWorld(true);
        const camLocal = globeGroup.worldToLocal(camera.position.clone()).normalize();
        const centerLat = 90 - Math.acos(Math.max(-1, Math.min(1, camLocal.y))) * (180 / Math.PI);
        const centerLng = ((Math.atan2(camLocal.z, -camLocal.x) * (180 / Math.PI)) - 180 + 540) % 360 - 180;
        const target = resolveGlobeUrbanTarget({
          activeZone: activeZoneRef.current,
          selectedCountryId: selectedCountryIdRef.current,
          fallbackCoords: { lat: centerLat, lng: centerLng },
        });
        if (!target) {
          toast.info('🌍 Seleziona prima un Paese o tocca un punto sul globo per aprire gli edifici 3D');
          return;
        }
        toast.info(`🏙️ Ingrandimento Edifici 3D: Apertura vista urbana su ${target.name}...`);
        onEnterUrban3DRef.current(target);
        return;
      }

      const newDist = Math.max(controls.minDistance + 1, currentDist - 28);
      camera.position.copy(controls.target.clone().add(dir.multiplyScalar(newDist)));
      controls.update();
    };
    zoomInRef.current = zoomInManual;

    const zoomOutManual = () => {
      if (!camera || !controls) return;
      const dir = camera.position.clone().sub(controls.target).normalize();
      const currentDist = camera.position.distanceTo(controls.target);
      const newDist = Math.min(controls.maxDistance - 5, currentDist + 28);
      camera.position.copy(controls.target.clone().add(dir.multiplyScalar(newDist)));
      controls.update();
    };
    zoomOutRef.current = zoomOutManual;

    // 13. GESTIONE GESTI, TAP E INDIVIDUAZIONE ZONA (ROBUSTA ED ANTI-SCATTO)
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    let pointerDownX = 0;
    let pointerDownY = 0;
    let pointerDownTime = 0;
    let isDragging = false;
    let isMultiTouchActive = false;
    let multiTouchEndTime = 0;
    let lastTapTime = 0;
    let lastTapX = 0;
    let lastTapY = 0;

    const handlePointerDown = (clientX, clientY) => {
      pointerDownX = clientX;
      pointerDownY = clientY;
      pointerDownTime = performance.now();
      isDragging = false;
    };

    const handlePointerMove = (clientX, clientY) => {
      const moveDist = Math.hypot(clientX - pointerDownX, clientY - pointerDownY);
      if (moveDist > 14) {
        isDragging = true;
      }
    };

    const handlePointerUp = (clientX, clientY) => {
      // Se l'utente era in pinch-to-zoom o ha appena finito un gesto multi-touch,
      // blocca rigorosamente il tap per evitare qualsiasi ripristino involontario
      if (isMultiTouchActive || (performance.now() - multiTouchEndTime < 450)) {
        return;
      }

      const elapsed = performance.now() - pointerDownTime;
      const moveDist = Math.hypot(clientX - pointerDownX, clientY - pointerDownY);

      // FILTRO ANTI-TOCCHI ACCIDENTALI:
      // Tolleranza naturale per smartphone e dita: fino a 700ms e 14px di spostamento
      if (isDragging || elapsed > 700 || moveDist > 14) return;

      // Riconoscimento Double-Tap / Doppio tocco rapido per ingrandire
      const now = performance.now();
      const isDoubleTap = (now - lastTapTime < 360) && (Math.hypot(clientX - lastTapX, clientY - lastTapY) < 28);
      lastTapTime = now;
      lastTapX = clientX;
      lastTapY = clientY;

      if (isDoubleTap) {
        const currentZone = resolveGlobeUrbanTarget({
          activeZone: activeZoneRef.current,
          selectedCountryId: selectedCountryIdRef.current,
        });
        if (currentZone && onEnterUrban3DRef.current) {
          toast.info(`🏙️ Ingrandimento su ${currentZone.name}: Apertura mappa dettagliata...`);
          onEnterUrban3DRef.current(currentZone);
          return;
        } else {
          zoomInManual();
          return;
        }
      }

      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(mouse, camera);

      // Controllo occlusione sferica: interseca il globo terrestre e i nodi marker
      const earthHits = raycaster.intersectObjects([globoMesh], false);
      const nodeHits = raycaster.intersectObjects(clickableNodes, false);

      let targetCountryData = null;

      // 1. Priorità assoluta: se l'utente ha toccato direttamente uno dei 10 satelliti (o il suo badge/hitbox), apri subito il canale
      if (nodeHits.length > 0) {
        const satHit = nodeHits.find(
          (h) =>
            h.object?.userData?.isSatellite &&
            !(earthHits.length > 0 && earthHits[0].distance < h.distance - 0.5)
        );
        if (satHit) {
          const satMeta = satHit.object.userData;
          const satId = satMeta.satelliteId || satMeta.satelliteType;
          flyToSatellite(satId, true);
          return;
        }

        const hit = nodeHits[0];

        // Se la superficie terrestre è intersecata a distanza inferiore rispetto al marker,
        // significa che il marker si trova sul retro o dietro la curva del globo: scarta l'interazione!
        if (!(earthHits.length > 0 && earthHits[0].distance < hit.distance - 0.5)) {
          const markerObj = hit.object;

          // Se è un marker di un annuncio reale (Listing)
          if (markerObj.userData && markerObj.userData.isListingMarker && markerObj.userData.listing) {
            const item = markerObj.userData.listing;
            if (onSelectListingRef.current) {
              onSelectListingRef.current(item);
            }
            toast.info(`📍 Annuncio selezionato: ${item.title}`, {
              description: `${item.author?.city || item.city || ''} • Clicca sulla scheda in basso per entrare nei dettagli`,
            });
            flyToCountry({
              lat: item.lat,
              lng: item.lng,
              name: item.title,
              flag: '📍',
              description: `${item.author?.city || item.city || ''} • ${item.intent || 'ANNUNCIO'}`,
            });
            return;
          }

          // Se è un marker di un'attività commerciale / sponsor (Filtro: apre scheda interna SOLO per inserzionisti paganti)
          if (markerObj.userData && markerObj.userData.isMerchantPin && markerObj.userData.biz) {
            const biz = markerObj.userData.biz;
            const pinVisual = markerObj.userData.pinVisual;
            if (pinVisual.hasAd) {
              toast.success(`${pinVisual.icon} ${biz.name}`, {
                description: `${pinVisual.badgeLabel} • ${biz.city}`,
              });
              if (onSelectSponsorRef.current) {
                onSelectSponsorRef.current(biz);
              }
            } else {
              toast.info(`📍 ${biz.name}`, {
                description: `Posizione geografica: ${biz.city} (${biz.lat.toFixed(2)}, ${biz.lng.toFixed(2)}) • Accetta Pi`,
              });
            }
            flyToCountry({
              lat: biz.lat,
              lng: biz.lng,
              name: biz.name,
              flag: pinVisual.icon,
              description: `${biz.city} • ${pinVisual.hasAd ? pinVisual.badgeLabel : 'Solo posizione geografica'}`,
            });
            return;
          }

          // Se è un utente attivo della Chat (👨 Uomo o 👩 Donna)
          if (markerObj.userData && markerObj.userData.isChatUserPin && markerObj.userData.user) {
            const user = markerObj.userData.user;
            toast.info(`${user.avatarSymbol} ${user.displayName}`, {
              description: `${user.username} • ${user.city} • ${user.statusText}`,
            });
            if (onSelectChatUserRef.current) {
              onSelectChatUserRef.current(user);
            }
            flyToCountry({
              lat: user.lat,
              lng: user.lng,
              name: user.displayName,
              flag: user.avatarSymbol,
              description: `${user.city} • Utente Attivo`,
            });
            return;
          }

          // Se è un badge meteo live sul globo
          if (markerObj.userData && markerObj.userData.isWeatherMarker && markerObj.userData.weather) {
            const snap = markerObj.userData.weather;
            const nearest = findNearestCountry(snap.lat, snap.lng);
            const weatherTarget = {
              id: nearest?.code?.toLowerCase() || 'weather_spot',
              code: nearest?.code || 'WX',
              name: snap.name,
              countryName: nearest?.name || snap.name,
              capital: snap.name,
              flag: snap.icon || nearest?.flag || '🌦️',
              lat: snap.lat,
              lng: snap.lng,
              timezone: nearest?.timezone || 'UTC',
              description: `Meteo Live: ${snap.shortLabel} • ${snap.temp}°C`,
            };
            positionZoneReticle(weatherTarget);
            setActiveZoneSynced(weatherTarget);
            flyToCountry(weatherTarget, null, false);
            if (activeChannelRef.current === 'WEATHER' && onWeatherPlaceTapRef.current) {
              onWeatherPlaceTapRef.current(weatherTarget);
            } else {
              toast.info(`${snap.icon} ${snap.name}: ${snap.shortLabel} (${snap.temp}°C)`, {
                description: 'Condizioni meteo reali rilevate in diretta da Open-Meteo',
              });
            }
            return;
          }

          const countryData = markerObj.userData;
          if (countryData && countryData.name) {
            const markerWorldPos = new THREE.Vector3();
            markerObj.getWorldPosition(markerWorldPos);
            const camDir = camera.position.clone().sub(markerWorldPos).normalize();
            const normal = markerWorldPos.clone().normalize();
            if (normal.dot(camDir) >= 0.05) {
              // Trova i dettagli completi per assicurare la bandiera e i dati corretti
              const matchedCountry = ALL_COUNTRIES_DATA.find(
                (c) => c.id === countryData.id || c.name.toLowerCase() === countryData.name.toLowerCase()
              );
              targetCountryData = matchedCountry || countryData;
            }
          }
        }
      }

      // 2. Se l'utente ha toccato la superficie del globo terrestre:
      // Rispetta l'intento dell'utente: NON mostrare luoghi o stati predefiniti casuali.
      // Cerca se esiste un annuncio attivo tra quelli cercati/filtrati vicino al punto cliccato.
      if (!targetCountryData && earthHits.length > 0) {
        const hitPoint = earthHits[0].point;
        const localHit = globeGroup.worldToLocal(hitPoint.clone());

        // Controlla se c'è un annuncio attivo vicino al punto toccato
        let nearestListing = null;
        let minListingDist = Infinity;
        if (activeListingsList && activeListingsList.length > 0) {
          for (const item of activeListingsList) {
            if (typeof item.lat === 'number' && typeof item.lng === 'number') {
              const pos = convertiCoordinate(item.lat, item.lng, raggioGlobo);
              const dist = localHit.distanceTo(pos);
              if (dist < minListingDist) {
                minListingDist = dist;
                nearestListing = item;
              }
            }
          }
        }

        if (nearestListing && minListingDist < 7.5 && activeChannelRef.current !== 'WEATHER') {
          if (onSelectListingRef.current) {
            onSelectListingRef.current(nearestListing);
          }
          flyToCountry({
            lat: nearestListing.lat,
            lng: nearestListing.lng,
            name: nearestListing.title,
            flag: '📍',
            description: `${nearestListing.author?.city || nearestListing.city || ''}`,
          }, null, false);
          return;
        }

        // Quando l'utente tocca un punto sulla superficie del globo con il dito:
        // Identifica con precisione astronomica il Paese o Territorio cliccato
        const normLocal = localHit.clone().normalize();
        const latClicked = 90 - Math.acos(Math.max(-1, Math.min(1, normLocal.y))) * (180 / Math.PI);
        const lngClicked = ((Math.atan2(normLocal.z, -normLocal.x) * (180 / Math.PI)) - 180 + 540) % 360 - 180;

        const nearest = findNearestCountry(latClicked, lngClicked);
        const isWeatherSurfaceTap = activeChannelRef.current === 'WEATHER';
        const resolvedCountry = nearest ? {
          id: nearest.code.toLowerCase(),
          code: nearest.code,
          name: nearest.name,
          countryName: nearest.name,
          capital: isWeatherSurfaceTap ? `${nearest.name} (${latClicked.toFixed(1)}°, ${lngClicked.toFixed(1)}°)` : nearest.capital,
          flag: nearest.flag,
          lat: isWeatherSurfaceTap ? latClicked : nearest.lat,
          lng: isWeatherSurfaceTap ? lngClicked : nearest.lng,
          currency: `${nearest.currency?.code || 'EUR'} (${nearest.currency?.symbol || '€'})`,
          currencyData: nearest.currency,
          lang: nearest.language?.name || 'Locale',
          language: nearest.language,
          timezone: nearest.timezone,
          continent: nearest.continent,
          description: `${nearest.name} (${nearest.continent}) • Capitale: ${nearest.capital}`,
        } : {
          lat: latClicked,
          lng: lngClicked,
          name: isWeatherSurfaceTap ? `Punto ${latClicked.toFixed(1)}°, ${lngClicked.toFixed(1)}°` : 'Territorio',
          flag: '🌍',
        };

        if (isWeatherSurfaceTap) {
          positionZoneReticle(resolvedCountry);
          setActiveZoneSynced(resolvedCountry);
          flyToCountry(resolvedCountry, null, false);
          if (onWeatherPlaceTapRef.current) {
            onWeatherPlaceTapRef.current(resolvedCountry);
          }
          return;
        }

        if (togglePoliticalRevealRef.current) {
          togglePoliticalRevealRef.current(true);
        }
        positionZoneReticle(resolvedCountry);
        setActiveZoneSynced(resolvedCountry);
        flyToCountry(resolvedCountry, (c) => {
          if (onCountrySelectRef.current) {
            onCountrySelectRef.current(c);
          }
        }, true);
        if (onZoneIdentifiedRef.current) {
          onZoneIdentifiedRef.current(resolvedCountry);
        }
        return;
      }

      // Se abbiamo individuato una regione o stato tramite tocco del marker, attiva lo strato politico e sincronizza
      if (targetCountryData) {
        if (togglePoliticalRevealRef.current) {
          togglePoliticalRevealRef.current(true);
        }
        positionZoneReticle(targetCountryData);
        setActiveZoneSynced(targetCountryData);
        flyToCountry(targetCountryData, (c) => {
          if (onCountrySelectRef.current) {
            onCountrySelectRef.current(c);
          }
        }, true);
        if (onZoneIdentifiedRef.current) {
          onZoneIdentifiedRef.current(targetCountryData);
        }
      }
    };

    let preDragCameraPos = null;
    let preDragCameraTarget = null;
    let preDragGlobeRotY = globeGroup.rotation.y;
    let swipeRotateLocked = false;

    const testPointHitsEarth = (clientX, clientY) => {
      if (!renderer?.domElement || !camera || !globoMesh) return true;
      const rect = renderer.domElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return true;
      mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);
      const targets = globoPoliticoMesh ? [globoMesh, globoPoliticoMesh] : [globoMesh];
      return raycaster.intersectObjects(targets, false).length > 0;
    };

    const restorePreDragCamera = () => {
      if (!preDragCameraPos || !preDragCameraTarget || !controls || !camera) return;
      const prevDamping = controls.enableDamping;
      controls.enableDamping = false;
      camera.position.copy(preDragCameraPos);
      controls.target.copy(preDragCameraTarget);
      globeGroup.rotation.y = preDragGlobeRotY;
      controls.update();
      controls.enableDamping = prevDamping;
      isUserInteracting = false;
      if (interactionTimeout) {
        clearTimeout(interactionTimeout);
        interactionTimeout = null;
      }
    };

    const onPointerDownCapture = (e) => {
      if (e.isPrimary === false) {
        if (swipeRotateLocked) {
          controls.enableRotate = true;
          swipeRotateLocked = false;
        }
        return;
      }
      preDragCameraPos = camera.position.clone();
      preDragCameraTarget = controls.target.clone();
      preDragGlobeRotY = globeGroup.rotation.y;
      const hitEarth = testPointHitsEarth(e.clientX, e.clientY);
      container.dataset.globeHitEarth = hitEarth ? '1' : '0';
      if (e.pointerType === 'touch' && !hitEarth) {
        controls.enableRotate = false;
        swipeRotateLocked = true;
      } else if (swipeRotateLocked) {
        controls.enableRotate = true;
        swipeRotateLocked = false;
      }
    };

    const onPointerReleaseUnlock = () => {
      if (swipeRotateLocked) {
        controls.enableRotate = true;
        swipeRotateLocked = false;
      }
    };

    const onMouseDown = (e) => handlePointerDown(e.clientX, e.clientY);
    const onMouseMove = (e) => handlePointerMove(e.clientX, e.clientY);
    const onMouseUp = (e) => handlePointerUp(e.clientX, e.clientY);

    const onTouchStart = (e) => {
      if (e.touches.length > 1) {
        isMultiTouchActive = true;
        if (swipeRotateLocked) {
          controls.enableRotate = true;
          swipeRotateLocked = false;
        }
      } else if (e.touches.length === 1) {
        isMultiTouchActive = false;
        if (!preDragCameraPos) {
          preDragCameraPos = camera.position.clone();
          preDragCameraTarget = controls.target.clone();
          preDragGlobeRotY = globeGroup.rotation.y;
        }
        const hitEarth = testPointHitsEarth(e.touches[0].clientX, e.touches[0].clientY);
        container.dataset.globeHitEarth = hitEarth ? '1' : '0';
        if (!hitEarth) {
          controls.enableRotate = false;
          swipeRotateLocked = true;
        }
        handlePointerDown(e.touches[0].clientX, e.touches[0].clientY);
      }
    };
    const onTouchMove = (e) => {
      if (e.touches.length > 1) {
        isMultiTouchActive = true;
        if (swipeRotateLocked) {
          controls.enableRotate = true;
          swipeRotateLocked = false;
        }
      } else if (e.touches.length === 1 && !isMultiTouchActive) {
        handlePointerMove(e.touches[0].clientX, e.touches[0].clientY);
      }
    };
    const onTouchEnd = (e) => {
      if (e.touches.length === 0 && swipeRotateLocked) {
        controls.enableRotate = true;
        swipeRotateLocked = false;
      }
      if (isMultiTouchActive || e.touches.length > 0) {
        multiTouchEndTime = performance.now();
        if (e.touches.length === 0) {
          setTimeout(() => {
            isMultiTouchActive = false;
          }, 350);
        }
        return; // Non innescare mai tap durante o al termine di gesti pinch zoom
      }
      if (e.changedTouches.length === 1) {
        handlePointerUp(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
      }
    };
    const onTouchCancel = () => {
      if (swipeRotateLocked) {
        controls.enableRotate = true;
        swipeRotateLocked = false;
      }
    };

    const domEl = renderer.domElement;
    domEl.addEventListener('pointerdown', onPointerDownCapture, { capture: true });
    window.addEventListener('pointerup', onPointerReleaseUnlock);
    window.addEventListener('pointercancel', onPointerReleaseUnlock);
    window.addEventListener('h2w-restore-globe-camera', restorePreDragCamera);
    domEl.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    domEl.addEventListener('touchstart', onTouchStart, { passive: true });
    domEl.addEventListener('touchmove', onTouchMove, { passive: true });
    domEl.addEventListener('touchend', onTouchEnd, { passive: true });
    domEl.addEventListener('touchcancel', onTouchCancel, { passive: true });

    // 14. ANIMATION LOOP & ROTAZIONE FLUIDA
    let animationId = 0;
    let isLoopSuspended = false;
    const MACRO_ZOOM_THRESHOLD = 118; // Soglia tra vista macro globale e ingrandimento

    const animate = () => {
      if (!isAlive) return;
      if (isPausedRef.current) {
        isLoopSuspended = true;
        animationId = 0;
        return;
      }
      isLoopSuspended = false;
      animationId = requestAnimationFrame(animate);

      const currentCameraDist = camera.position.distanceTo(controls.target);
      const isMacro = currentCameraDist > MACRO_ZOOM_THRESHOLD;

      // I MARKER E LE REGIONI RESTANO SEMPRE VISIBILI: MAI NASCONDERLI QUANDO SI INGRANDISCE!
      nationalMarkersGroup.visible = true;

      if (isMacro !== isMacroRef.current) {
        isMacroRef.current = isMacro;
        setIsMacroZoom(isMacro);
        if (onZoomModeChange) {
          onZoomModeChange(isMacro ? 'MACRO' : 'URBANO');
        }
      }

      // Calcolo astronomico della posizione reale del Sole basata sull'ora UTC corrente e declinazione solare
      const nowUtc = new Date();
      const utcHours = nowUtc.getUTCHours() + nowUtc.getUTCMinutes() / 60 + nowUtc.getUTCSeconds() / 3600;
      const solarLng = -((utcHours - 12.0) / 24.0) * Math.PI * 2.0;
      const startOfYear = new Date(Date.UTC(nowUtc.getUTCFullYear(), 0, 1));
      const dayOfYear = Math.floor((nowUtc.getTime() - startOfYear.getTime()) / (24 * 3600 * 1000)) + 1;
      const declinationRad = (23.44 * Math.PI / 180) * Math.sin((2 * Math.PI / 365) * (dayOfYear - 81));

      const celestialDist = 350;
      sunLight.position.set(
        celestialDist * Math.cos(declinationRad) * Math.cos(solarLng),
        celestialDist * Math.sin(declinationRad),
        celestialDist * Math.cos(declinationRad) * Math.sin(solarLng)
      );
      const liveSunDir = sunLight.position.clone().normalize();

      if (globoMat.uniforms.uSunDirection) {
        globoMat.uniforms.uSunDirection.value.copy(liveSunDir);
      }
      if (globoMat.uniforms.uCameraWorldPos) {
        globoMat.uniforms.uCameraWorldPos.value.copy(camera.position);
      }
      if (atmosMat.uniforms.uSunDirection) {
        atmosMat.uniforms.uSunDirection.value.copy(liveSunDir);
      }
      if (atmosMat.uniforms.uCameraWorldPos) {
        atmosMat.uniforms.uCameraWorldPos.value.copy(camera.position);
      }

      const canAutoRotate = !isUserInteracting && !isFlying;
      if (canAutoRotate) {
        globeGroup.rotation.y += 0.0007; // Rotazione cinematografica lenta e morbida
      }

      // Dissolvenza morbida del radar allo zoom ravvicinato per evitare blocchi pixelati giganti
      const radarZoomFade = THREE.MathUtils.clamp((currentCameraDist - 85) / 35, 0.14, 1.0);
      if (weatherEnabled && !isPoliticalActiveRef.current) {
        staticCloudsMesh.rotation.y += 0.00018;
        if (staticCloudsMat.uniforms?.uSunDirection) {
          staticCloudsMat.uniforms.uSunDirection.value.copy(liveSunDir);
        }
        if (staticCloudsMat.uniforms?.uOpacity) {
          staticCloudsMat.uniforms.uOpacity.value = 0.48 * (0.45 + 0.55 * radarZoomFade);
        }
        if (hasRadarTiles) {
          cloudsMat.opacity = 0.72 * radarZoomFade;
        }
      }

      // Lo strato radar reale RainViewer resta ancorato alle coordinate geografiche di globeGroup

      // Animazione pulsazione del reticolo di individuazione zona
      if (zoneReticleGroup.visible) {
        const timeNow = Date.now() * 0.004;
        const s1 = 1.0 + Math.sin(timeNow) * 0.16;
        reticleInnerRing.scale.set(s1, s1, 1);
        reticleOuterRing.scale.set(1.15 - Math.sin(timeNow) * 0.12, 1.15 - Math.sin(timeNow) * 0.12, 1);
        reticleOuterRing.rotation.z += 0.015;
      }

      // Lampeggio distintivo Viola (#8b5cf6) <-> Oro (#f59e0b) per i PIN che accettano Pi
      if (piBlinkingMaterials.length > 0) {
        const useGold = Math.sin(Date.now() * 0.0065) > 0;
        const headHex = useGold ? 0xf59e0b : 0x8b5cf6;
        const ringHex = useGold ? 0x8b5cf6 : 0xffd700;
        for (let i = 0; i < piBlinkingMaterials.length; i++) {
          const pair = piBlinkingMaterials[i];
          pair.headMat.color.setHex(headHex);
          pair.ringMat.color.setHex(ringHex);
          if (pair.stemMat) pair.stemMat.color.setHex(headHex);
        }
      }

      // Pulsazione anelli radar marker
      if (isMacro) {
        const time = Date.now() * 0.003;
        const ringScale = 1.0 + Math.sin(time) * 0.22;
        const ringAlpha = 0.45 + Math.sin(time) * 0.35;
        for (let i = 0; i < pulsingRings.length; i++) {
          const item = pulsingRings[i];
          item.ring.scale.set(ringScale * item.baseScale, ringScale * item.baseScale, 1);
          item.ring.material.opacity = ringAlpha;
        }
      }

      // Aggiorna shader marino e layer meteo 3D in tempo reale
      const elapsedSec = Date.now() * 0.001;
      if (globoMat.uniforms.uTime) {
        globoMat.uniforms.uTime.value = elapsedSec % 1000.0;
      }

      if (weatherEnabled && !isPoliticalActiveRef.current) {
        for (let wIdx = 0; wIdx < windStreamEntries.length; wIdx++) {
          const w = windStreamEntries[wIdx];
          w.mat.opacity = Math.max(0.18, w.baseOpacity + Math.sin(elapsedSec * w.speed + w.phase) * 0.25);
        }
        for (let pIdx = 0; pIdx < precipParticleEntries.length; pIdx++) {
          const pe = precipParticleEntries[pIdx];
          const posAttr = pe.geo.getAttribute('position');
          if (posAttr) {
            for (let j = 0; j < pe.offsets.length; j++) {
              const off = pe.offsets[j];
              off.alt -= pe.fallSpeed;
              if (off.alt < 0.7) off.alt = 3.6;
              const worldPt = pe.basePos
                .clone()
                .add(pe.eastVec.clone().multiplyScalar(off.offE))
                .add(pe.northVec.clone().multiplyScalar(off.offN))
                .normalize()
                .multiplyScalar(raggioGlobo + off.alt);
              posAttr.setXYZ(j, worldPt.x, worldPt.y, worldPt.z);
            }
            posAttr.needsUpdate = true;
          }
          if (pe.isStorm) {
            pe.mat.opacity = Math.sin(elapsedSec * 9.0) > 0.85 ? 1.0 : 0.72;
          }
        }
      }

      // Animazione periodica di ingrandimento temporaneo e ritorno normale per pin inserzionisti paganti
      if (adPulsePins.length > 0) {
        for (let i = 0; i < adPulsePins.length; i++) {
          const item = adPulsePins[i];
          const wave = Math.pow(Math.max(0, Math.sin(elapsedSec * 1.45 + item.phase)), 8);
          const s = 1.0 + 0.42 * wave;
          item.pinHeadMesh.scale.setScalar(s);
          item.pinHeadMesh.position.copy(
            item.basePos.clone().add(item.normal.clone().multiplyScalar(item.stemHeight * s))
          );
          item.stemMesh.scale.set(1.0 + 0.2 * wave, s, 1.0 + 0.2 * wave);
          item.stemMesh.position.copy(
            item.basePos.clone().add(item.normal.clone().multiplyScalar(item.stemHeight * 0.5 * s))
          );
        }
      }

      // Movimento orbitale dei 10 satelliti (telemetria reale CelesTrak + orbite calibrate per canali logici)
      const strobeTime = Date.now() * 0.007;
      const strobeOn = Math.sin(strobeTime) > 0;
      const nowDate = new Date();
      const lookAheadDate = new Date(nowDate.getTime() + 10000);
      const zUpVec = new THREE.Vector3(0, 0, 1);

      activeSatellites.forEach((sat, satIdx) => {
        const engineActive = satelliteEngine.isSatelliteActive(sat.id);
        if (!sat.craftGroup) return;

        if (!engineActive) {
          sat.craftGroup.visible = false;
          if (sat.orbitLine) sat.orbitLine.visible = false;
          if (sat.nadirLine) sat.nadirLine.visible = false;
          if (sat.nadirFootprint) sat.nadirFootprint.visible = false;
          return;
        }

        const telemetry = satelliteTelemetryStore.getSatelliteTelemetry(sat.id, nowDate);
        const isLive =
          telemetry.status === 'live' &&
          typeof telemetry.lat === 'number' &&
          typeof telemetry.lng === 'number' &&
          typeof telemetry.altitudeKm === 'number';

        sat.craftGroup.visible = true;
        if (sat.orbitLine) {
          sat.orbitLine.visible = true;
          sat.orbitLine.material.opacity = selectedSatelliteIdRef.current === sat.id ? 0.65 : 0.04;
          if (isLive && nowDate.getTime() - (sat.lastOrbitSyncMs || 0) > 60000) {
            rebuildSatelliteOrbitGeometry(sat, nowDate);
          } else if (!isLive) {
            ensureCircularRelayOrbitGeometry(sat);
          }
        }

        let pos;
        let nextPosForVelocity = null;
        if (isLive) {
          const orbitR = altitudeKmToGlobeRadius(telemetry.altitudeKm, raggioGlobo);
          pos = convertiCoordinate(telemetry.lat, telemetry.lng, orbitR);
          const nextTelemetry = satelliteTelemetryStore.getSatelliteTelemetry(sat.id, lookAheadDate);
          if (
            nextTelemetry.status === 'live' &&
            typeof nextTelemetry.lat === 'number' &&
            typeof nextTelemetry.lng === 'number' &&
            typeof nextTelemetry.altitudeKm === 'number'
          ) {
            nextPosForVelocity = convertiCoordinate(
              nextTelemetry.lat,
              nextTelemetry.lng,
              altitudeKmToGlobeRadius(nextTelemetry.altitudeKm, raggioGlobo)
            );
          }
        } else {
          sat.angle = (sat.angle || sat.startAngle || 0) + (sat.speed || 0.0022);
          pos = computeRelayOrbitPos(sat, sat.angle);
          nextPosForVelocity = computeRelayOrbitPos(sat, sat.angle + 0.05);
        }

        sat.craftGroup.position.copy(pos);

        // Collegamento visivo Nadir al suolo per il satellite selezionato
        const isSelectedSat = selectedSatelliteIdRef.current === sat.id;
        if (sat.nadirLine && sat.nadirFootprint) {
          if (isSelectedSat) {
            const groundPos = isLive
              ? convertiCoordinate(telemetry.lat, telemetry.lng, raggioGlobo + 0.35)
              : pos.clone().normalize().multiplyScalar(raggioGlobo + 0.35);
            const groundNormal = groundPos.clone().normalize();
            const posAttr = sat.nadirLine.geometry.getAttribute('position');
            if (posAttr) {
              posAttr.setXYZ(0, groundPos.x, groundPos.y, groundPos.z);
              posAttr.setXYZ(1, pos.x, pos.y, pos.z);
              posAttr.needsUpdate = true;
            }
            sat.nadirLine.visible = true;
            sat.nadirFootprint.position.copy(groundPos);
            sat.nadirFootprint.quaternion.setFromUnitVectors(zUpVec, groundNormal);
            const pulseFp = 1.0 + Math.sin(strobeTime * 0.8) * 0.18;
            sat.nadirFootprint.scale.set(pulseFp, pulseFp, 1);
            sat.nadirFootprint.visible = true;
          } else {
            sat.nadirLine.visible = false;
            sat.nadirFootprint.visible = false;
          }
        }

        const up = pos.clone().normalize();
        let forward;
        if (nextPosForVelocity) {
          const diff = nextPosForVelocity.sub(pos);
          forward = diff.lengthSq() > 1e-6 ? diff.normalize() : new THREE.Vector3(0, 1, 0).cross(up).normalize();
        } else {
          forward = new THREE.Vector3(0, 1, 0).cross(up).normalize();
        }
        if (forward.lengthSq() < 1e-6) {
          forward = new THREE.Vector3(1, 0, 0);
        }
        const matrix = new THREE.Matrix4().lookAt(new THREE.Vector3(0, 0, 0), forward, up);
        sat.craftGroup.quaternion.setFromRotationMatrix(matrix);

        if (sat.radarPulse) {
          sat.pulsePhase = (sat.pulsePhase || 0) + (sat.lightMode === 'BRIGHT' ? 0.045 : 0.035);
          const s = 1.0 + (Math.sin(sat.pulsePhase) + 1) * (sat.lightMode === 'BRIGHT' ? 0.2 : 0.14);
          sat.radarPulse.scale.set(s, s, s);
          if (sat.radarPulse.material) {
            sat.radarPulse.material.opacity =
              sat.lightMode === 'NORMAL'
                ? 0.08
                : Math.max(0.08, (sat.lightMode === 'BRIGHT' ? 0.62 : 0.45) - (s - 1.0) * 1.3);
          }
        }
        if (sat.strobeBeacons && sat.strobeBeacons.length > 0) {
          const shouldBlink = sat.lightMode === 'BLINKING';
          sat.strobeBeacons.forEach((b) => {
            b.visible = shouldBlink ? strobeOn : true;
          });
        }
        if (sat.wingSolarMat) {
          if (sat.lightMode === 'BLINKING') {
            sat.wingSolarMat.emissiveIntensity = strobeOn ? 1.55 : 0.14;
          } else {
            const ledWave = (Math.sin(strobeTime * 0.85 + satIdx * 0.72) + 1) * 0.5;
            sat.wingSolarMat.emissiveIntensity = 0.22 + ledWave * 1.25;
          }
        }
      });

      // Separazione dinamica delle targhette satellitari sullo schermo (zero sovrapposizione badge)
      const projectedBadges = [];
      const tmpSatWorld = new THREE.Vector3();
      activeSatellites.forEach((sat) => {
        if (!sat.craftGroup?.visible || !sat.badgeSprite) return;
        sat.craftGroup.getWorldPosition(tmpSatWorld);
        const ndc = tmpSatWorld.clone().project(camera);
        if (ndc.z < 1) {
          projectedBadges.push({ sat, nx: ndc.x, ny: ndc.y });
        }
      });
      projectedBadges.sort((a, b) => a.ny - b.ny);
      const placedBadgeCoords = [];
      projectedBadges.forEach((item) => {
        let tier = 0;
        let xShift = 0;
        let candX = item.nx;
        let candY = item.ny;
        for (let attempt = 0; attempt < 4; attempt++) {
          const collides = placedBadgeCoords.some(
            (p) => Math.abs(p.x - candX) < 0.28 && Math.abs(p.y - candY) < 0.15
          );
          if (!collides) break;
          tier += 1;
          xShift = tier % 2 === 1 ? 6.6 : -6.6;
          candX = item.nx + xShift * 0.016;
          candY = item.ny + tier * 0.13;
        }
        placedBadgeCoords.push({ x: candX, y: candY });
        const baseY = item.sat.badgeSprite.userData?.baseLocalY ?? 13.8;
        item.sat.badgeSprite.position.set(xShift, baseY + tier * 5.6, 0);
      });

      controls.update();
      renderer.render(scene, camera);
    };
    resumeLoopRef.current = () => {
      if (!isAlive || isPausedRef.current) return;
      if (isLoopSuspended || animationId === 0) {
        isLoopSuspended = false;
        animationId = requestAnimationFrame(animate);
      }
    };
    animate();

    // 15. RESIZE HANDLER ROBUSTO CON RESIZEOBSERVER
    const handleResize = () => {
      if (!container || !isAlive) return;
      width = container.clientWidth || window.innerWidth;
      height = container.clientHeight || window.innerHeight;
      if (width === 0 || height === 0) return;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

      // Aggiorna la vista globale proporzionale su orientamento o ridimensionamento
      const nextPose = computeGlobeCameraPose(width, height, 45, 60);
      defaultCameraPos.set(nextPose.x, nextPose.y, nextPose.z);
      defaultCameraTarget.set(nextPose.targetX, nextPose.targetY, nextPose.targetZ);
      controls.maxDistance = nextPose.maxDistance;
      if (!hasUserMovedCamera && !isFlying) {
        camera.position.copy(defaultCameraPos);
        controls.target.copy(defaultCameraTarget);
        controls.update();
      }
    };

    window.addEventListener('resize', handleResize);
    const resizeObserver = new ResizeObserver(() => handleResize());
    resizeObserver.observe(container);
    // Doppio resize su frame successivo per garantire il calcolo corretto dopo il layout CSS
    requestAnimationFrame(handleResize);
    setTimeout(handleResize, 150);

    // 16. CLEANUP UNMOUNT
    return () => {
      isAlive = false;
      clearTimeout(radarInitTimeout);
      clearInterval(radarRefreshInterval);
      clearInterval(telemetryOmmRefreshInterval);
      clearInterval(telemetryHudTicker);
      cancelAnimationFrame(animationId);
      if (flyAnimationId) cancelAnimationFrame(flyAnimationId);
      if (crossfadeAnimationId) cancelAnimationFrame(crossfadeAnimationId);

      unsubscribeEngine();
      unsubscribeTelemetry();
      resizeObserver.disconnect();
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('pointerup', onPointerReleaseUnlock);
      window.removeEventListener('pointercancel', onPointerReleaseUnlock);
      window.removeEventListener('h2w-restore-globe-camera', restorePreDragCamera);

      domEl.removeEventListener('pointerdown', onPointerDownCapture, { capture: true });
      domEl.removeEventListener('mousedown', onMouseDown);
      domEl.removeEventListener('touchstart', onTouchStart);
      domEl.removeEventListener('touchmove', onTouchMove);
      domEl.removeEventListener('touchend', onTouchEnd);
      domEl.removeEventListener('touchcancel', onTouchCancel);
      domEl.removeEventListener('webglcontextlost', onWebGlContextLost, false);
      domEl.removeEventListener('webglcontextrestored', onWebGlContextRestored, false);

      controls.dispose();
      renderer.dispose();
      globoGeo.dispose();
      globoMat.dispose();
      atmosGeo.dispose();
      atmosMat.dispose();
      globoPoliticoGeo.dispose();
      globoPoliticoMat.dispose();
      politicalTexture.dispose();
      staticCloudsGeo.dispose();
      staticCloudsMat.dispose();
      staticCloudsTexture.dispose();
      cloudsGeo.dispose();
      cloudsMat.dispose();
      radarTexture.dispose();
      starsGeo.dispose();
      starsMat.dispose();

      activeSatellites.forEach((sat) => {
        if (sat.orbitLine?.geometry) sat.orbitLine.geometry.dispose();
        if (sat.badgeSprite?.material) {
          sat.badgeSprite.material.map?.dispose();
          sat.badgeSprite.material.dispose();
        }
      });

      createdResources.forEach((res) => {
        if (res.geo) res.geo.dispose();
        if (res.mat) res.mat.dispose();
        if (res.texture) res.texture.dispose();
      });

      if (container && domEl && container.contains(domEl)) {
        container.removeChild(domEl);
      }
    };
  }, []); // Dipendenze vuote: la scena Three.js e OrbitControls restano stabili senza MAI resettare la vista durante lo zoom

  // Sincronizzazione reattiva dei marker e dei cartellini flottanti sul globo 3D
  useEffect(() => {
    const allowedIds = new Set((listings || []).map((item) => item.id));
    const isChatOnly = activeChannel === 'CHAT';
    const isBusinessOnly =
      activeChannel === 'PUBLISH_STORE' ||
      activeChannel === 'CREATOR_ADS' ||
      activeChannel === 'BUSINESS_ADS';
    const hasChannelFilter = Boolean(activeChannel);

    globeListingEntriesRef.current.forEach(({ id, group, sprite }) => {
      if (!group) return;
      if (isChatOnly || isBusinessOnly) {
        group.visible = false;
      } else if (hasChannelFilter) {
        group.visible = allowedIds.has(id);
        if (sprite) sprite.visible = true;
      } else {
        group.visible = true;
        if (sprite) sprite.visible = allowedIds.size <= 6;
      }
    });

    globeMerchantGroupsRef.current.forEach(({ group, sprite }) => {
      if (!group) return;
      group.visible = !hasChannelFilter || isBusinessOnly;
      if (sprite) sprite.visible = isBusinessOnly;
    });

    const applyPresencePrivacy = () => {
      const presenceAllowed = isGlobePresenceVisible();
      globeChatGroupsRef.current.forEach(({ group, sprite }) => {
        if (!group) return;
        group.visible = presenceAllowed && (!hasChannelFilter || isChatOnly);
        if (sprite) sprite.visible = presenceAllowed && isChatOnly;
      });
    };

    applyPresencePrivacy();
    const unsubPrivacy = subscribePrivacyConsent(() => {
      applyPresencePrivacy();
    });
    return () => unsubPrivacy();
  }, [listings, activeChannel]);

  // Ascolta trigger esterno di reset al Mondo
  useEffect(() => {
    if (resetWorldTrigger > 0 && flyToResetRef.current) {
      flyToResetRef.current(true);
    }
  }, [resetWorldTrigger]);

  // Ascolta trigger esterno di centratura rapida sull'Italia
  useEffect(() => {
    if (focusItalyTrigger > 0 && flyToCountryRef.current) {
      const italy = COUNTRIES.find((c) => c.id === 'it');
      if (italy) {
        flyToCountryRef.current(italy);
      }
    }
  }, [focusItalyTrigger]);

  // Sincronizza la modalità Geopolitica / Fotografica e garantisce layer meteo vivo in WEATHER
  useEffect(() => {
    if (togglePoliticalRevealRef.current) {
      togglePoliticalRevealRef.current(isGeoMode);
    }
    if (!isGeoMode && activeChannel === 'WEATHER' && toggleWeatherRef.current) {
      toggleWeatherRef.current(true);
    }
  }, [isGeoMode, activeChannel]);

  // Riprende istantaneamente il loop Three.js quando il Globo torna visibile nella T rovesciata
  useEffect(() => {
    if (!isPaused && resumeLoopRef.current) {
      resumeLoopRef.current();
    }
  }, [isPaused]);

  // Se il paese o regione selezionata cambia e flyToCountryRef è pronto, orienta la sfera (supporta TUTTI i 190+ Paesi inclusi Congo CG/CD)
  useEffect(() => {
    if (selectedCountryId && flyToCountryRef.current) {
      const match = resolveGlobeCountryById(selectedCountryId);
      if (match) {
        flyToCountryRef.current(match);
      }
    }
  }, [selectedCountryId]);

  // Collegamento esterno da SpacecraftInspectorModal -> Globo 3D su satellite selezionato
  useEffect(() => {
    if (focusedSatelliteId && flyToSatelliteRef.current) {
      flyToSatelliteRef.current(focusedSatelliteId, false);
    }
  }, [focusedSatelliteId, focusSatelliteTrigger]);

  // Animazione temporale dei frame reali RainViewer sul globo 3D
  useEffect(() => {
    if (!radarMeta.isPlaying || !isWeatherActive || isPoliticalRevealed || radarMeta.frames.length <= 1) {
      return;
    }
    const timer = setInterval(() => {
      if (radarStepRef.current) {
        radarStepRef.current(radarMeta.frameIdx + 1);
      }
    }, 1800);
    return () => clearInterval(timer);
  }, [radarMeta.isPlaying, radarMeta.frameIdx, radarMeta.frames.length, isWeatherActive, isPoliticalRevealed]);

  return (
    <div className="w-full h-full relative overflow-hidden bg-black select-none">
      {/* 3D Canvas Contenitore Sfera Wireframe Blu/Verde */}
      <div
        ref={containerRef}
        className="w-full h-full absolute inset-0 overflow-hidden cursor-grab active:cursor-grabbing"
        style={{
          width: '100%',
          height: '100%',
          position: 'absolute',
          top: 0,
          left: 0,
          touchAction: 'none',
        }}
      />
      {webglUnavailable && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center p-6 text-center bg-zinc-950/90">
          <Globe className="w-12 h-12 text-[#00ff66] mb-3" />
          <p className="text-sm font-bold text-white mb-1">Globo 3D non disponibile su questo dispositivo</p>
          <p className="text-xs text-zinc-400">Usa la Vista Classica 2D o il menu in alto per navigare nei settori.</p>
        </div>
      )}



      {/* DOCK VERTICALE ESSENZIALE (IN ALTO A DESTRA, NERO/BIANCO/NEON SENZA CORNICI APPESANTITE) */}
      <div className="absolute top-4 right-3 sm:right-4 z-20 pointer-events-auto flex flex-col items-center gap-1.5 bg-black/90 p-1.5 rounded-xl border border-zinc-900 shadow-xl">
        {/* Toggle Espandi Schermo Intero / Allarga Cartina */}
        {onToggleFullscreen && (
          <button
            id="btn-globe-toggle-fullscreen"
            onClick={onToggleFullscreen}
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer active:scale-95 border ${
              isFullscreen
                ? 'bg-[#00ff66] text-black font-black border-[#00ff66]'
                : 'bg-zinc-950 text-[#00ff66] hover:bg-zinc-900 border-zinc-800'
            }`}
            title={isFullscreen ? 'Riduci cartina alla vista standard' : 'Allarga cartina a schermo intero (100% display)'}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        )}

        {/* Vista Urbana 3D Edifici & Verifica Sponsor sul Posto */}
        <button
          id="btn-globe-to-urban-3d"
          onClick={() => {
            if (onEnterUrban3DRef.current) {
              const target = resolveGlobeUrbanTarget({
                activeZone: activeZone || activeZoneRef.current,
                selectedCountryId: selectedCountryId || selectedCountryIdRef.current,
              });
              if (!target) {
                toast.info('🌍 Seleziona prima un Paese o tocca un punto sul globo per aprire gli edifici 3D');
                return;
              }
              toast.info(`🏙️ Apertura Vista Edifici 3D su ${target.name}...`);
              onEnterUrban3DRef.current(target);
            }
          }}
          className="w-8 h-8 rounded-lg bg-zinc-950 hover:bg-amber-400/20 text-amber-400 hover:text-amber-300 border border-zinc-800 hover:border-amber-400 flex items-center justify-center text-sm transition-colors cursor-pointer active:scale-95 shadow-md shadow-amber-500/10"
          title="Vista Edifici 3D: guarda i palazzi volumetrici a livello strada e verifica gli sponsor sul luogo"
        >
          <span>🏙️</span>
        </button>

        {/* Pulsante compatto Strumenti (espande/nasconde i controlli extra del globo) */}
        <button
          id="btn-globe-toggle-tools"
          type="button"
          onClick={() => setIsGlobeToolsOpen((prev) => !prev)}
          className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer active:scale-95 border ${
            isGlobeToolsOpen
              ? 'bg-[#00ff66] text-black border-[#00ff66]'
              : 'bg-zinc-950 text-zinc-300 hover:text-white border-zinc-800'
          }`}
          title={isGlobeToolsOpen ? 'Chiudi strumenti secondari' : 'Apri strumenti mappa (Italia, Mondo, Geopolitica, Meteo, Rotazione)'}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
        </button>

        {isGlobeToolsOpen && (
          <>
            {/* Centra Italia */}
            <button
              id="btn-globe-flyto-italy"
              onClick={() => {
                const italy = COUNTRIES.find((c) => c.id === 'it');
                if (italy && flyToCountryRef.current) {
                  flyToCountryRef.current(italy);
                }
              }}
              className="w-8 h-8 rounded-lg bg-zinc-950 hover:bg-[#00ff66]/20 text-white flex items-center justify-center text-sm transition-colors cursor-pointer active:scale-95"
              title="Centra istantaneamente sull'Italia e le sue 20 Regioni"
            >
              <span>🇮🇹</span>
            </button>

            {/* Vista Macro Mondo */}
            <button
              id="btn-globe-flyto-world"
              onClick={() => {
                if (flyToResetRef.current) {
                  flyToResetRef.current(true);
                }
              }}
              className="w-8 h-8 rounded-lg bg-zinc-950 hover:bg-zinc-800 text-white flex items-center justify-center text-sm transition-colors cursor-pointer active:scale-95"
              title="Reset telecamera: Torna alla vista macro globale intera"
            >
              <span>🌍</span>
            </button>

            {/* Pulsante Selettore Mappa: Fotografica vs Geopolitica (Sulla stessa identica sfera) */}
            <button
              id="btn-globe-toggle-political-layer"
              onClick={() => {
                if (togglePoliticalRevealRef.current) {
                  const active = togglePoliticalRevealRef.current();
                  if (active) {
                    toast.success("🗺️ Mappa Geopolitica attivata", {
                      description: "Confini degli Stati e territori mondiali",
                      duration: 2000,
                    });
                  } else {
                    toast.info("🌍 Mappa Fotografica 3D ripristinata", {
                      description: "Superficie fotorealistica attiva",
                      duration: 2000,
                    });
                  }
                }
              }}
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer active:scale-95 border ${
                isPoliticalRevealed
                  ? 'bg-[#00ff66] text-black font-black border-[#00ff66]'
                  : 'bg-zinc-950 text-zinc-300 hover:text-white border-zinc-800'
              }`}
              title={isPoliticalRevealed ? 'Torna a Mappa Fotografica 3D' : 'Attiva Mappa Geopolitica (Stati e territori)'}
            >
              <Layers className="w-4 h-4" />
            </button>

            {/* Toggle Meteo Dinamico: Nuvole & Pioggia 3D (Satellite 1) */}
            <button
              id="btn-globe-toggle-weather"
              onClick={() => {
                if (toggleWeatherRef.current) {
                  const active = toggleWeatherRef.current();
                  if (active) {
                    toast.success("⛅ Meteo Dinamico Attivato", {
                      description: "Nuvole troposferiche e precipitazioni 3D attive",
                      duration: 2500,
                    });
                  } else {
                    toast.info("☀️ Meteo Disabilitato", {
                      description: "Cielo limpido e superficie visibile al 100%",
                      duration: 2000,
                    });
                  }
                }
              }}
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer active:scale-95 border ${
                isWeatherActive
                  ? 'bg-sky-500 text-white font-black border-sky-400'
                  : 'bg-zinc-950 text-zinc-400 hover:text-white border-zinc-800'
              }`}
              title={isWeatherActive ? "Disabilita Nuvole & Pioggia Dinamica" : "Attiva Nuvole & Pioggia Dinamica"}
            >
              {isWeatherActive ? <CloudRain className="w-4 h-4" /> : <CloudSun className="w-4 h-4" />}
            </button>

            {/* Pausa / Attiva Rotazione Asse Terrestre Reale (Inclinazione 23.44°) */}
            <button
              id="btn-globe-toggle-rotation"
              onClick={() => {
                const next = !isRotating;
                setIsRotating(next);
                if (next) {
                  toast.success("🌍 Rotazione Asse Terrestre Attiva", {
                    description: "Inclinazione astronomica reale di 23.44°",
                    duration: 2500,
                  });
                } else {
                  toast.info("⏸️ Rotazione Terrestre in Pausa", {
                    description: "Visuale fissa per esplorazione statica",
                    duration: 2000,
                  });
                }
              }}
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer active:scale-95 ${
                isRotating
                  ? 'bg-[#00ff66] text-black font-black'
                  : 'bg-zinc-950 text-zinc-400 hover:text-white'
              }`}
              title={isRotating ? 'Pausa rotazione asse terrestre (23.44°)' : 'Attiva rotazione naturale asse terrestre (23.44°)'}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRotating ? 'animate-spin' : ''}`} style={{ animationDuration: '8s' }} />
            </button>
          </>
        )}
      </div>

      {/* Scheda Telemetria Orbitale Reale del Satellite Selezionato */}
      {selectedSatelliteId && (() => {
        const satCfg = INITIAL_SATELLITES_CATALOG.find((s) => s.id === selectedSatelliteId);
        const telemetry = satelliteTelemetryMap[selectedSatelliteId];
        if (!satCfg || !telemetry) return null;
        return (
          <div className="absolute bottom-3 left-3 right-3 sm:left-4 sm:right-auto sm:max-w-md z-30 pointer-events-auto animate-in fade-in slide-in-from-bottom-3 duration-200">
            <div
              className="rounded-2xl bg-black/92 backdrop-blur-md border p-3.5 text-white shadow-2xl space-y-2.5"
              style={{ borderColor: `${satCfg.color}65` }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-xl shrink-0">{satCfg.icon}</span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-black text-white truncate">{satCfg.name}</span>
                      <span
                        className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800"
                        style={{ color: satCfg.color }}
                      >
                        {satCfg.codeName}
                      </span>
                      {telemetry.noradId && (
                        <span className="text-[9px] font-mono text-zinc-400">NORAD {telemetry.noradId}</span>
                      )}
                    </div>
                    <div className="text-[10px] text-zinc-400 truncate">
                      {telemetry.objectName || satCfg.officialDesignation}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedSatelliteSynced(null)}
                  className="p-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white cursor-pointer shrink-0"
                  title="Chiudi telemetria satellite"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {telemetry.status === 'live' ? (
                <div className="grid grid-cols-3 gap-2 text-[10px] font-mono bg-zinc-950/90 border border-zinc-800 rounded-xl p-2.5">
                  <div>
                    <div className="text-zinc-500 uppercase">Lat / Lng Reali</div>
                    <div className="text-[#00ff66] font-black mt-0.5">
                      {formatCoordLat(telemetry.lat)}
                    </div>
                    <div className="text-[#00ff66] font-black">
                      {formatCoordLng(telemetry.lng)}
                    </div>
                  </div>
                  <div>
                    <div className="text-zinc-500 uppercase">Quota & Vel.</div>
                    <div className="text-sky-300 font-black mt-0.5">
                      {telemetry.altitudeKm !== null ? `${telemetry.altitudeKm.toFixed(1)} km` : 'N/D'}
                    </div>
                    <div className="text-white font-bold">
                      {telemetry.velocityKms !== null ? `${telemetry.velocityKms.toFixed(2)} km/s` : 'N/D'}
                    </div>
                  </div>
                  <div>
                    <div className="text-zinc-500 uppercase">Fonte & Propagatore</div>
                    <div className="text-emerald-300 font-bold mt-0.5 truncate">
                      {telemetry.propagationModel || 'SGP4/SDP4'}
                    </div>
                    <div className="text-zinc-400">
                      CelesTrak GP •{' '}
                      {telemetry.computedAtIso
                        ? new Date(telemetry.computedAtIso).toLocaleTimeString('it-IT')
                        : 'Live'}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-2.5 rounded-xl bg-zinc-950 border border-zinc-800 flex items-start gap-2 text-[11px] text-zinc-300">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-white">
                      {telemetry.status === 'logical_channel'
                        ? 'Canale Logico (Nessun Satellite Fisico)'
                        : telemetry.status === 'loading'
                          ? 'Caricamento CelesTrak GP/OMM...'
                          : 'Dati orbitali reali non disponibili'}
                    </div>
                    <p className="text-[10px] text-zinc-400 mt-0.5">{telemetry.unavailableReason}</p>
                    {telemetry.status === 'unavailable' && (
                      <button
                        type="button"
                        disabled={isRefreshingSatellites}
                        onClick={async () => {
                          setIsRefreshingSatellites(true);
                          try {
                            await satelliteTelemetryStore.refreshAll(true);
                          } finally {
                            setIsRefreshingSatellites(false);
                          }
                        }}
                        className="mt-1.5 px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[10px] font-bold text-white inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className={`w-3 h-3 ${isRefreshingSatellites ? 'animate-spin' : ''}`} />
                        <span>Riprova CelesTrak</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2">
                {telemetry.status === 'live' && (
                  <button
                    type="button"
                    onClick={() => {
                      if (flyToSatelliteRef.current) flyToSatelliteRef.current(satCfg.id, false);
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-bold text-white flex items-center gap-1 cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5 text-[#00ff66]" />
                    <span>Centra</span>
                  </button>
                )}
                {onInspectSatelliteRef.current && (
                  <button
                    type="button"
                    onClick={() => onInspectSatelliteRef.current(satCfg.id)}
                    className="px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-bold text-zinc-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Satellite className="w-3.5 h-3.5 text-sky-400" />
                    <span>Ispezione & Flotta</span>
                  </button>
                )}
                {onOpenSatelliteRef.current && (
                  <button
                    type="button"
                    onClick={() => onOpenSatelliteRef.current(satCfg.id)}
                    className="flex-1 px-3 py-1.5 rounded-xl text-[11px] font-black text-black flex items-center justify-center gap-1 cursor-pointer"
                    style={{ backgroundColor: satCfg.color }}
                  >
                    <span>Apri Canale</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Scheda Territoriale Fluttuante con Ingresso Diretto (Spostata in alto per liberare totalmente il fondo) */}
      {activeZone && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-30 pointer-events-auto animate-in fade-in slide-in-from-top-3 duration-300">
          <div className="px-4 py-2.5 rounded-xl bg-black border border-zinc-800 shadow-2xl flex flex-col sm:flex-row items-center gap-3 text-white">
            <div className="flex items-center gap-2.5">
              <span className="text-xl">{activeZone.flag || '🌍'}</span>
              <div>
                <div className="text-xs font-black text-white flex items-center gap-1.5">
                  <span className="text-[#00ff66]">{activeZone.name}</span>
                  {activeZone.capital && (
                    <span className="text-[11px] text-zinc-400">({activeZone.capital})</span>
                  )}
                </div>
                <div className="text-[10px] text-zinc-400">
                  {activeZone.description || `Lat: ${activeZone.lat?.toFixed(2)} • Lng: ${activeZone.lng?.toFixed(2)}`}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                id="btn-globe-enter-urban"
                onClick={() => {
                  if (onEnterUrban3DRef.current) {
                    onEnterUrban3DRef.current(activeZone);
                  } else if (onZoneZoomArrivedRef.current) {
                    onZoneZoomArrivedRef.current(activeZone);
                  }
                }}
                className="px-3.5 py-1.5 rounded-lg bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-xs flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all shadow-lg shadow-[#00ff66]/20"
                title={`Ingrandisci la cartina di ${activeZone.name} con strade, luoghi ed edifici 3D`}
              >
                <span>🔍 Ingrandisci Cartina Dettagliata ({activeZone.name})</span>
                <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
              </button>

              <button
                onClick={() => {
                  setActiveZoneSynced(null);
                  if (positionReticleRef.current) {
                    positionReticleRef.current(null);
                  }
                }}
                className="p-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white cursor-pointer transition-colors"
                title="Chiudi avviso"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
