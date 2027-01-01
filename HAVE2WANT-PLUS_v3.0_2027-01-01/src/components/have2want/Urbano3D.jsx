import { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  X,
  Navigation,
  ChevronDown,
  ChevronUp,
  Search,
  Camera,
  AlertTriangle,
  Car,
  MessageCircle,
  Clock,
  ExternalLink,
  ArrowLeft,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  computeMapLibreGlobeZoom,
  getUnifiedGlobeTopPaddingPx,
} from '@/lib/invertedTNavigation';
import WorldNavigatorModal from './WorldNavigatorModal';
import LiveWebcamsModal from './LiveWebcamsModal';
import Google3DUrbanLayer, { getConfiguredGoogleMapsKey } from './Google3DUrbanLayer';
import WeatherAtmosphereOverlay from './WeatherAtmosphereOverlay';
import StreetView360Modal from './StreetView360Modal';
import MerchantDetailModal from './MerchantDetailModal';
import {
  getRealtimeWeather,
  getDwdRadarData,
  getGlobalRainViewerRadarData,
  getRouteWeatherForecast,
} from '@/lib/weatherService';
import {
  fetchRealExternalServicesForArea,
} from '@/lib/externalGatewayServices';
import { calculateRealRoutes, getTrafficForRoute } from '@/lib/routingService';
import {
  collectRainViewerTimelineFrames,
  buildRainViewerMapLibreTileUrl,
} from '@/lib/rainViewerGlobeLayer';
import { buildOsmBuildingLayers, TERRARIUM_DEM_SOURCE_CONFIG } from '@/lib/osmBuildingEnhancer';
import {
  isStrictGlobalCoord,
  fetchGlobalMetAlerts,
  fetchTomTomStatus,
  fetchTomTomIncidents,
  fetchGlobalTransitStations,
  fetchGlobalTransitDepartures,
  fetchKartaViewPhotos,
  getBrowserLanguageTag,
} from '@/lib/globalMapServices';
import { satelliteEngine } from '@/lib/satelliteModularEngine';
import { fetchNearbyLiveWebcams } from '@/lib/webcamService';
import { SPONSORED_BUSINESSES } from '@/data/regions';
import { subscribeToCloudShops } from '@/lib/firestoreService';
import {
  lookupLocationFromCoords,
  searchAnyWorldPlace,
  WORLD_COUNTRIES,
} from '@/lib/worldAtlas';
import { classifyMerchantPin, computeMerchantTransparency } from '@/lib/merchantPinClassifier';

export const INITIAL_PI_MERCHANTS = SPONSORED_BUSINESSES;

export function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function computeBearingDeg(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const toDeg = (rad) => (rad * 180) / Math.PI;
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLambda = toRad(lng2 - lng1);
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

export function distanceToSegmentMeters(lat, lng, lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const latRad = toRad(lat);
  const x = toRad(lng) * Math.cos(latRad) * R;
  const y = toRad(lat) * R;
  const x1 = toRad(lng1) * Math.cos(toRad(lat1)) * R;
  const y1 = toRad(lat1) * R;
  const x2 = toRad(lng2) * Math.cos(toRad(lat2)) * R;
  const y2 = toRad(lat2) * R;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(x - x1, y - y1);
  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / lenSq));
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
}

export function buildNextTurnBanner(route, curLat, curLng) {
  if (!route || !Array.isArray(route.steps) || route.steps.length === 0) {
    return { distanceMeters: 0, instruction: 'Procedi lungo il percorso', text: 'Tra 0 metri: Procedi lungo il percorso' };
  }
  const steps = route.steps;
  let chosenStep = steps.length > 1 ? steps[1] : steps[0];
  let bestDist = Infinity;

  if (typeof curLat === 'number' && typeof curLng === 'number') {
    for (let i = 0; i < steps.length; i++) {
      const st = steps[i];
      if (!Array.isArray(st.location) || st.location.length < 2) continue;
      const d = haversineMeters(curLat, curLng, st.location[1], st.location[0]);
      if (i === 0 && steps.length > 1 && d < 25) continue;
      if (d < bestDist) {
        bestDist = d;
        chosenStep = st;
      }
    }
  }

  const distMeters = Number.isFinite(bestDist)
    ? Math.max(0, Math.round(bestDist))
    : Math.max(0, Math.round(chosenStep.distanceMeters || route.totalDistanceMeters || 0));
  const instruction = chosenStep.instruction || 'Prosegui dritto';
  return {
    distanceMeters: distMeters,
    instruction,
    text: `Tra ${distMeters} metri: ${instruction}`,
  };
}

export function computeGpsCameraEaseOptions({
  uLat,
  uLng,
  heading = 0,
  userHasAdjustedZoom = false,
  userHasPanned = false,
}) {
  if (userHasPanned) return null;
  const options = {
    center: [uLng, uLat],
    bearing: heading,
    duration: 550,
  };
  if (!userHasAdjustedZoom) {
    options.pitch = 62;
  }
  return options;
}

const TRANSIT_ICONS = {
  train: '🚆',
  subway: '🚇',
  tram: '🚊',
  ferry: '⛴️',
  bus: '🚌',
};

const TRANSIT_MAP_LABELS = {
  train: 'Treno',
  subway: 'Metro',
  tram: 'Tram',
  ferry: 'Traghetto',
  bus: 'Bus',
};

const OPENFREEMAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

function localizeSymbolLabels(map) {
  try {
    const lang = getBrowserLanguageTag();
    const layers = map.getStyle()?.layers || [];
    for (const layer of layers) {
      if (layer.type !== 'symbol') continue;
      const textField = layer.layout?.['text-field'];
      if (!textField) continue;
      const serialized = JSON.stringify(textField);
      if (serialized.includes('name:en') || serialized.includes('"name"') || serialized.includes('name_')) {
        map.setLayoutProperty(layer.id, 'text-field', [
          'coalesce',
          ['get', `name:${lang}`],
          ['get', 'name:it'],
          ['get', 'name:en'],
          ['get', 'name'],
        ]);
      }
    }
  } catch {
    // Mantiene le etichette predefinite dello stile
  }
}

function buildStyleObject(mapStyleMode, showBuildings3D) {
  if (mapStyleMode === 'vector3d') {
    return OPENFREEMAP_STYLE_URL;
  }

  const isSatellite = mapStyleMode === 'satellite';
  const osmBuildingLayers = buildOsmBuildingLayers({ mode: mapStyleMode, showBuildings3D });
  const glyphsUrl = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';

  if (isSatellite) {
    return {
      version: 8,
      glyphs: glyphsUrl,
      sources: {
        'satellite-base': {
          type: 'raster',
          tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
          tileSize: 256,
          maxzoom: 18,
          attribution: '© Esri, Maxar, Earthstar Geographics',
        },
        'roads-transport': {
          type: 'raster',
          tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}'],
          tileSize: 256,
          maxzoom: 18,
          attribution: '© Esri Roads',
        },
        'places-boundaries': {
          type: 'raster',
          tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}'],
          tileSize: 256,
          maxzoom: 18,
          attribution: '© Esri Places',
        },
        openmaptiles: {
          type: 'vector',
          url: 'https://tiles.openfreemap.org/planet',
        },
        'terrain-dem': TERRARIUM_DEM_SOURCE_CONFIG,
      },
      layers: [
        {
          id: 'satellite-base-layer',
          type: 'raster',
          source: 'satellite-base',
          minzoom: 0,
          maxzoom: 20,
          paint: {
            'raster-saturation': 0.16,
            'raster-contrast': 0.12,
            'raster-brightness-min': 0.02,
          },
        },
        {
          id: 'roads-transport-layer',
          type: 'raster',
          source: 'roads-transport',
          minzoom: 4,
          maxzoom: 20,
          paint: {
            'raster-opacity': ['interpolate', ['linear'], ['zoom'], 4, 0.45, 7, 0.72, 11, 0.9, 14, 0.98],
          },
        },
        {
          id: 'places-boundaries-layer',
          type: 'raster',
          source: 'places-boundaries',
          minzoom: 2,
          maxzoom: 20,
          paint: {
            'raster-opacity': ['interpolate', ['linear'], ['zoom'], 2, 0.72, 6, 0.88, 12, 0.96],
          },
        },
        ...osmBuildingLayers,
      ],
    };
  }

  return {
    version: 8,
    glyphs: glyphsUrl,
    sources: {
      'night-base': {
        type: 'raster',
        tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}'],
        tileSize: 256,
        maxzoom: 16,
        attribution: '© Esri',
      },
      'roads-transport': {
        type: 'raster',
        tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}'],
        tileSize: 256,
        maxzoom: 18,
      },
      'night-labels': {
        type: 'raster',
        tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}'],
        tileSize: 256,
        maxzoom: 16,
      },
      openmaptiles: {
        type: 'vector',
        url: 'https://tiles.openfreemap.org/planet',
      },
      'terrain-dem': TERRARIUM_DEM_SOURCE_CONFIG,
    },
    layers: [
      { id: 'night-base-layer', type: 'raster', source: 'night-base', minzoom: 0, maxzoom: 20 },
      {
        id: 'roads-transport-layer',
        type: 'raster',
        source: 'roads-transport',
        minzoom: 5,
        maxzoom: 20,
        paint: {
          'raster-opacity': ['interpolate', ['linear'], ['zoom'], 5, 0.45, 10, 0.78, 14, 0.92],
        },
      },
      { id: 'night-labels-layer', type: 'raster', source: 'night-labels', minzoom: 2, maxzoom: 20 },
      ...osmBuildingLayers,
    ],
  };
}

function RouteWeatherSparkline({ points = [] }) {
  if (!Array.isArray(points) || points.length === 0) return null;
  const temps = points.map((p) => Number(p.temp ?? p.temperature ?? 15));
  const minT = Math.min(...temps);
  const maxT = Math.max(...temps);
  const rangeT = Math.max(1, maxT - minT);
  const svgW = 260;
  const svgH = 44;
  const padX = 16;
  const coords = points.map((pt, i) => {
    const x = points.length === 1 ? svgW / 2 : padX + (i / (points.length - 1)) * (svgW - padX * 2);
    const t = Number(pt.temp ?? pt.temperature ?? 15);
    const y = 30 - ((t - minT) / rangeT) * 18;
    const wind = Math.min(20, Math.max(3, Math.round((Number(pt.windSpeed ?? 8) / 45) * 18)));
    return { x, y, wind, pt, t };
  });
  const polylinePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');

  return (
    <div className="w-full rounded-xl bg-black/55 border border-sky-500/30 p-2 space-y-1">
      <div className="flex items-center justify-between text-[10px]">
        <span className="font-black text-sky-300 uppercase tracking-wider">Meteo tratta MET Norway</span>
        <span className="font-mono text-zinc-400">{minT.toFixed(0)}°C – {maxT.toFixed(0)}°C</span>
      </div>
      <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-11 overflow-visible">
        <polyline
          fill="none"
          stroke="#38bdf8"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polylinePoints}
        />
        {coords.map((c, idx) => (
          <g key={idx}>
            <rect x={c.x - 4} y={svgH - c.wind} width="8" height={c.wind} rx="2" fill="#00ff66" opacity="0.4" />
            <circle cx={c.x} cy={c.y} r="3.2" fill="#00ff66" stroke="#020617" strokeWidth="1" />
            <text x={c.x} y={Math.max(9, c.y - 6)} textAnchor="middle" fill="#e2e8f0" fontSize="8.5" fontWeight="bold">
              {Math.round(c.t)}°
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export default function Urbano3D({
  centroLat = null,
  centroLng = null,
  lat = null,
  lng = null,
  onBazarSelect = undefined,
  countryName = '',
  placeData = null,
  onLocationChange = undefined,
  filteredListings = [],
  onSelectListing = undefined,
  selectedListing = null,
  onBackToGlobe = undefined,
  sponsoredBusinesses = [],
  onOpenVoiceChat = undefined,
  onSelectExternalPlace = undefined,
  onOpenWeather = undefined,
  externalPickupTarget = null,
  onSheetOpenChange = undefined,
  defianceVideos = [],
  commercialAds = [],
  onOpenListingDetail = undefined,
  onOpenPulseVideo = undefined,
  onVerifyPrice = undefined,
  onOpenCreatorAds = undefined,
  onOpenActionFlow = undefined,
  externalFocusEntity = null,
}) {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const gpsWatchIdRef = useRef(null);
  const userMarkerRef = useRef(null);
  const routeMarkersRef = useRef([]);
  const handleCalculateRouteRef = useRef(null);
  const lastAutoDestRef = useRef(null);
  const dragStartYRef = useRef(null);
  const orbitIntervalRef = useRef(null);
  const pinsDataRef = useRef({ type: 'FeatureCollection', features: [] });
  const pinLookupRef = useRef(new Map());

  const effectiveLat = centroLat ?? lat ?? placeData?.lat ?? null;
  const effectiveLng = centroLng ?? lng ?? placeData?.lng ?? null;
  const hasValidCoords = isStrictGlobalCoord(effectiveLat, effectiveLng);

  const [cloudMerchants, setCloudMerchants] = useState([]);
  const [realExternalServices, setRealExternalServices] = useState([]);
  const [transitStations, setTransitStations] = useState([]);
  const [transitSource, setTransitSource] = useState('OpenStreetMap Overpass');
  const [transitlandConfigured, setTransitlandConfigured] = useState(false);
  const [transitEnabled, setTransitEnabled] = useState(true);
  const [loadingTransit, setLoadingTransit] = useState(false);

  const [tomtomConfigured, setTomtomConfigured] = useState(false);
  const [trafficEnabled, setTrafficEnabled] = useState(false);
  const [trafficIncidents, setTrafficIncidents] = useState([]);

  const [pitch, setPitch] = useState(hasValidCoords ? 60 : 0);
  const [bearing, setBearing] = useState(0);
  const [is3D, setIs3D] = useState(hasValidCoords);
  const [isOrbiting] = useState(false);
  // Satellite HD vivido di default con stradario reale e nomi luoghi in sovrimpressione quando ti avvicini
  const [mapStyleMode] = useState('satellite');
  const [showBuildings3D] = useState(true);
  const [showTerrain3D] = useState(true);
  const [useGooglePhotorealistic, setUseGooglePhotorealistic] = useState(false);

  const [selectedCity, setSelectedCity] = useState(placeData?.name || countryName || '');
  const [currentPlace, setCurrentPlace] = useState(() =>
    hasValidCoords && placeData ? placeData : null
  );

  // Stato banner unico inferiore: CHIUSO di default ('hidden') per lasciare il Globo/Mappa pulito
  const [sheetState, setSheetState] = useState('hidden'); // 'hidden' | 'compact' | 'expanded'
  const [bannerTab, setBannerTab] = useState('detail'); // 'detail' | 'transit' | 'cam' | 'route' | 'meteo'
  const [selectedFeature, setSelectedFeature] = useState(null); // { kind: 'merchant'|'listing'|'service'|'transit'|'incident'|'point', data }
  const [departuresData, setDeparturesData] = useState({ loading: false, list: [], message: '', source: '' });

  // Meteo reale + DWD Radar + MetAlerts CAP ufficiali
  const [weatherData, setWeatherData] = useState(null);
  const [metAlerts, setMetAlerts] = useState([]);
  const [weatherEffectsEnabled, setWeatherEffectsEnabled] = useState(true);
  const [radarOverlayEnabled, setRadarOverlayEnabled] = useState(false);
  const [radarHost, setRadarHost] = useState('https://maps.dwd.de/geoserver/dwd/wms');
  const [radarFrames, setRadarFrames] = useState([]);
  const [radarFrameIdx, setRadarFrameIdx] = useState(0);
  const [globalRadarHost, setGlobalRadarHost] = useState('https://tilecache.rainviewer.com');
  const [globalRadarFrames, setGlobalRadarFrames] = useState([]);
  const [globalRadarIdx, setGlobalRadarIdx] = useState(0);
  const [radarPlaying] = useState(false);

  // Modali & strumenti
  const [showWorldModal, setShowWorldModal] = useState(false);
  const [showWebcamsModal, setShowWebcamsModal] = useState(false);
  const [showStreetView, setShowStreetView] = useState(false);
  const [selectedMerchantModal, setSelectedMerchantModal] = useState(null);
  const [camPreview, setCamPreview] = useState({ loading: false, webcams: [], streetPhotos: [], note: '' });

  // Routing OSRM + navigazione automatica
  const [navProfile, setNavProfile] = useState('driving');
  const [activeRoute, setActiveRoute] = useState(null);
  const [routeWeather, setRouteWeather] = useState(null);
  const [routeAlerts, setRouteAlerts] = useState([]);
  const [routeWebcams, setRouteWebcams] = useState([]);
  const [routeIncidents, setRouteIncidents] = useState([]);
  const [routeTrafficLevel, setRouteTrafficLevel] = useState(null);
  const [routeTrafficDelay, setRouteTrafficDelay] = useState(0);
  const [isCalculatingRoute, setIsCalculatingRoute] = useState(false);
  const [, setIsNavigating] = useState(false);
  const [userLocation, setUserLocation] = useState(null);
  const [, setGpsStatus] = useState('idle'); // 'idle' | 'locating' | 'active' | 'denied' | 'unavailable'

  // Ricerca luoghi globale
  const [placeSearchQuery, setPlaceSearchQuery] = useState('');
  const [placeSearchResults, setPlaceSearchResults] = useState([]);
  const [isSearchingPlace, setIsSearchingPlace] = useState(false);

  // Notifica al container per nascondere rail verticale laterale quando il banner è aperto
  useEffect(() => {
    if (typeof onSheetOpenChange === 'function') {
      onSheetOpenChange(sheetState !== 'hidden');
    }
    return () => {
      if (typeof onSheetOpenChange === 'function') {
        onSheetOpenChange(false);
      }
    };
  }, [sheetState, onSheetOpenChange]);

  // Verifica disponibilità TomTom sul server (zero chiavi lato client)
  useEffect(() => {
    fetchTomTomStatus().then((configured) => {
      setTomtomConfigured(configured);
      if (configured) setTrafficEnabled(true);
    });
  }, []);

  // Stato in tempo reale della Flotta 13 Satelliti per accendere/spegnere i PIN corrispondenti
  const [satelliteState, setSatelliteState] = useState(() => {
    const initial = {};
    satelliteEngine.getAllSatellites().forEach((sat) => {
      initial[sat.id] = Boolean(sat.isActive);
    });
    return initial;
  });
  useEffect(() => {
    const unsubSat = satelliteEngine.subscribe((next) => {
      if (next && typeof next === 'object') setSatelliteState({ ...next });
    });
    return () => {
      if (typeof unsubSat === 'function') unsubSat();
    };
  }, []);

  // Subscription commercianti Firestore
  useEffect(() => {
    const unsub = subscribeToCloudShops((shops) => {
      if (Array.isArray(shops)) setCloudMerchants(shops);
    });
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  const allMerchants = useMemo(() => {
    const merged = new Map();
    INITIAL_PI_MERCHANTS.forEach((b) => b?.id && merged.set(b.id, b));
    (sponsoredBusinesses || []).forEach((b) => b?.id && merged.set(b.id, b));
    cloudMerchants.forEach((b) => b?.id && merged.set(b.id, b));
    return Array.from(merged.values()).filter((b) => isStrictGlobalCoord(b?.lat, b?.lng));
  }, [sponsoredBusinesses, cloudMerchants]);

  const validListings = useMemo(() => {
    if (!Array.isArray(filteredListings)) return [];
    return filteredListings.filter((item) => isStrictGlobalCoord(item?.lat, item?.lng));
  }, [filteredListings]);

  // Ricerca globale con risultati locali + Nominatim mondiale
  useEffect(() => {
    const clean = placeSearchQuery.trim();
    if (clean.length < 2) {
      setPlaceSearchResults([]);
      setIsSearchingPlace(false);
      return;
    }
    let active = true;
    setIsSearchingPlace(true);
    const timer = setTimeout(async () => {
      try {
        const lower = clean.toLowerCase();
        const localMerchants = allMerchants
          .filter((b) =>
            (b.name || '').toLowerCase().includes(lower) ||
            (b.city || '').toLowerCase().includes(lower) ||
            (b.address || '').toLowerCase().includes(lower)
          )
          .slice(0, 3)
          .map((b) => ({
            id: `biz_${b.id}`,
            name: b.name,
            displayName: `🏪 ${b.name} (${b.city || ''})`,
            lat: Number(b.lat),
            lng: Number(b.lng),
            countryName: b.country || 'Mondo',
            isMerchant: true,
            raw: b,
          }));

        const localCountries = WORLD_COUNTRIES
          .filter((c) => isStrictGlobalCoord(c.lat, c.lng) && (
            c.name.toLowerCase().includes(lower) || (c.capital || '').toLowerCase().includes(lower)
          ))
          .slice(0, 3)
          .map((c) => ({
            id: `c_${c.code}`,
            name: c.capital || c.name,
            displayName: `${c.flag} ${c.capital ? `${c.capital}, ` : ''}${c.name}`,
            lat: Number(c.lat),
            lng: Number(c.lng),
            countryName: c.name,
            defaultZoom: 12.5,
          }));

        const worldPlaces = await searchAnyWorldPlace(clean).catch(() => []);
        if (!active) return;
        const safeWorld = (worldPlaces || [])
          .filter((p) => isStrictGlobalCoord(p?.lat, p?.lng))
          .slice(0, 6);
        setPlaceSearchResults([...localMerchants, ...localCountries, ...safeWorld]);
      } finally {
        if (active) setIsSearchingPlace(false);
      }
    }, 280);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [placeSearchQuery, allMerchants]);

  // Fetch dati reali per le coordinate correnti (meteo, allerte CAP, servizi Overpass, trasporti)
  const loadAreaContext = useCallback(async (tLat, tLng, zoom = 14) => {
    if (!isStrictGlobalCoord(tLat, tLng)) return;
    getRealtimeWeather(tLat, tLng).then((w) => w && setWeatherData(w)).catch(() => {});
    fetchGlobalMetAlerts(tLat, tLng, 220).then((res) => setMetAlerts(res.alerts || [])).catch(() => {});
    if (zoom >= 11) {
      fetchRealExternalServicesForArea(tLat, tLng, selectedCity || '', currentPlace?.countryCode || '')
        .then((svcs) => {
          if (Array.isArray(svcs)) {
            setRealExternalServices(svcs.filter((s) => isStrictGlobalCoord(s?.lat, s?.lng)));
          }
        })
        .catch(() => {});
      setLoadingTransit(true);
      fetchGlobalTransitStations(tLat, tLng, 1600)
        .then((res) => {
          setTransitStations(res.stations || []);
          setTransitSource(res.source || 'OpenStreetMap Overpass');
          setTransitlandConfigured(Boolean(res.transitlandConfigured));
        })
        .finally(() => setLoadingTransit(false));
    }
    if (tomtomConfigured && mapRef.current && zoom >= 10) {
      const b = mapRef.current.getBounds();
      const spanLng = Math.abs(b.getEast() - b.getWest());
      const spanLat = Math.abs(b.getNorth() - b.getSouth());
      const minLng = spanLng <= 2 ? b.getWest() : Number(tLng) - 0.08;
      const maxLng = spanLng <= 2 ? b.getEast() : Number(tLng) + 0.08;
      const minLat = spanLat <= 2 ? b.getSouth() : Number(tLat) - 0.06;
      const maxLat = spanLat <= 2 ? b.getNorth() : Number(tLat) + 0.06;
      fetchTomTomIncidents(minLng, minLat, maxLng, maxLat)
        .then((res) => setTrafficIncidents(res.incidents || []))
        .catch(() => {});
    }
  }, [selectedCity, currentPlace?.countryCode, tomtomConfigured]);

  useEffect(() => {
    if (hasValidCoords) {
      setSelectedCity(placeData?.name || countryName || '');
      if (placeData) setCurrentPlace(placeData);
      loadAreaContext(effectiveLat, effectiveLng, placeData?.defaultZoom ?? 15.5);
    }
  }, [hasValidCoords, effectiveLat, effectiveLng, placeData?.name, countryName]);

  // Carica frame RainViewer globale + DWD Radar quando abilitato
  useEffect(() => {
    if (!radarOverlayEnabled) return;
    getGlobalRainViewerRadarData()
      .then((data) => {
        if (!data) return;
        const combined = [...(data.pastFrames || []), ...(data.nowcastFrames || [])];
        if (combined.length > 0) {
          setGlobalRadarHost(data.host || 'https://tilecache.rainviewer.com');
          setGlobalRadarFrames(combined);
          const lastPastIdx = combined.reduce((acc, f, idx) => (!f.isNowcast ? idx : acc), combined.length - 1);
          setGlobalRadarIdx(Math.max(0, lastPastIdx));
        }
      })
      .catch(() => {});
    getDwdRadarData()
      .then((data) => {
        if (!data) return;
        setRadarHost(data.wmsBaseUrl || 'https://maps.dwd.de/geoserver/dwd/wms');
        const frames = collectRainViewerTimelineFrames(data);
        setRadarFrames(frames);
        setRadarFrameIdx(Math.max(0, frames.length - 1));
      })
      .catch(() => {});
  }, [radarOverlayEnabled]);

  useEffect(() => {
    if (!radarPlaying || !radarOverlayEnabled || radarFrames.length < 2) return;
    const id = setInterval(() => {
      setRadarFrameIdx((prev) => (prev + 1) % radarFrames.length);
    }, 950);
    return () => clearInterval(id);
  }, [radarPlaying, radarOverlayEnabled, radarFrames.length]);

  // GeoJSON unificato con clustering nativo WebGL (ZERO marker DOM fuori posto, ZERO longitudine 0°)
  const unifiedGeoJson = useMemo(() => {
    const features = [];
    const lookup = new Map();

    const showMarket = satelliteState?.GLOBAL_MARKET_SAT !== false;
    const showKm0 = satelliteState?.KM0_SAT !== false;
    const showAds = satelliteState?.CREATOR_ADS_SAT !== false;
    const showStores = satelliteState?.PUBLISH_STORE_SAT !== false;
    const showPulse = satelliteState?.DEFIANCE_PULSE_SAT !== false;
    const showMapTransit = satelliteState?.MAP_SAT !== false;

    for (const biz of allMerchants) {
      if (!isStrictGlobalCoord(biz.lat, biz.lng)) continue;
      const pinInfo = classifyMerchantPin(biz);
      const isAdPin = Boolean(pinInfo.hasAd || biz.isAd);
      if (isAdPin && !showAds && !showStores) continue;
      if (!isAdPin && !showStores) continue;
      const id = `m_${biz.id}`;
      lookup.set(id, { kind: 'merchant', data: biz, pinInfo });
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [Number(biz.lng), Number(biz.lat)] },
        properties: {
          uid: id,
          kind: pinInfo.type === 'PI_ACCEPTED' ? 'pi' : pinInfo.type === 'DOUBLE_RING' ? 'double' : 'shop',
          label: biz.name || 'Attività',
          color: pinInfo.type === 'PI_ACCEPTED' ? '#a855f7' : pinInfo.type === 'DOUBLE_RING' ? '#00ff66' : '#f59e0b',
        },
      });
    }

    if (showAds && Array.isArray(commercialAds)) {
      for (const ad of commercialAds) {
        const aLat = Number(ad?.lat ?? ad?.location?.lat);
        const aLng = Number(ad?.lng ?? ad?.location?.lng);
        if (!isStrictGlobalCoord(aLat, aLng)) continue;
        const id = `ad_${ad.id || `${aLat}_${aLng}`}`;
        lookup.set(id, { kind: 'creator_ad', data: { ...ad, lat: aLat, lng: aLng } });
        features.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [aLng, aLat] },
          properties: {
            uid: id,
            kind: 'creator_ad',
            label: ad.title || ad.businessName || 'Creator Ad',
            color: '#ffd700',
          },
        });
      }
    }

    if (showPulse && Array.isArray(defianceVideos)) {
      for (const vid of defianceVideos) {
        const vLat = Number(vid?.lat);
        const vLng = Number(vid?.lng);
        if (!isStrictGlobalCoord(vLat, vLng)) continue;
        const id = `v_${vid.id || `${vLat}_${vLng}`}`;
        lookup.set(id, { kind: 'pulse_video', data: { ...vid, lat: vLat, lng: vLng } });
        features.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [vLng, vLat] },
          properties: {
            uid: id,
            kind: 'pulse_video',
            label: vid.title || 'Video Pulse',
            color: '#ec4899',
          },
        });
      }
    }

    for (const item of validListings) {
      const isKm0Item = String(item?.category || '').toLowerCase().includes('km') || Boolean(item?.isKmZero);
      if (isKm0Item ? !showKm0 : !showMarket) continue;
      const id = `l_${item.id || `${item.lat}_${item.lng}`}`;
      lookup.set(id, { kind: 'listing', data: item });
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [Number(item.lng), Number(item.lat)] },
        properties: {
          uid: id,
          kind: 'listing',
          label: item.title || 'Annuncio',
          color: isKm0Item ? '#22c55e' : '#10b981',
        },
      });
    }

    if (showMapTransit) {
      for (const svc of realExternalServices) {
        if (!isStrictGlobalCoord(svc.lat, svc.lng)) continue;
        const id = `s_${svc.id || svc.name}`;
        lookup.set(id, { kind: 'service', data: svc });
        features.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [Number(svc.lng), Number(svc.lat)] },
          properties: {
            uid: id,
            kind: 'service',
            label: svc.name || 'Servizio',
            color: '#38bdf8',
          },
        });
      }
    }

    if (transitEnabled && showMapTransit) {
      for (const st of transitStations) {
        if (!isStrictGlobalCoord(st.lat, st.lng)) continue;
        const id = `t_${st.id}`;
        lookup.set(id, { kind: 'transit', data: st });
        features.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [Number(st.lng), Number(st.lat)] },
          properties: {
            uid: id,
            kind: 'transit',
            label: `${TRANSIT_MAP_LABELS[st.transitType] || 'Fermata'} · ${st.name}`,
            color: st.transitType === 'subway' ? '#ef4444' : st.transitType === 'train' ? '#60a5fa' : '#facc15',
          },
        });
      }
    }

    if (trafficEnabled && showMapTransit) {
      for (const inc of trafficIncidents) {
        if (!isStrictGlobalCoord(inc.lat, inc.lng)) continue;
        const id = `i_${inc.id}`;
        lookup.set(id, { kind: 'incident', data: inc });
        features.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [Number(inc.lng), Number(inc.lat)] },
          properties: {
            uid: id,
            kind: 'incident',
            label: `Avviso · ${inc.description}`,
            color: '#f97316',
          },
        });
      }
    }

    pinLookupRef.current = lookup;
    const fc = { type: 'FeatureCollection', features };
    pinsDataRef.current = fc;
    return fc;
  }, [allMerchants, validListings, realExternalServices, transitStations, transitEnabled, trafficEnabled, trafficIncidents, satelliteState, commercialAds, defianceVideos]);

  const bringPinsToTop = useCallback((map) => {
    if (!map || typeof map.moveLayer !== 'function') return;
    [
      'h2w-clusters',
      'h2w-cluster-count',
      'h2w-unclustered-halo',
      'h2w-unclustered-points',
      'h2w-pin-labels',
    ].forEach((id) => {
      if (map.getLayer(id)) {
        try {
          map.moveLayer(id);
        } catch {
          // ignore transient layer order errors
        }
      }
    });
  }, []);

  // Monta i layer GeoJSON clusterizzati, traffico TomTom e radar DWD sulla mappa corrente
  const mountDynamicLayers = useCallback((map) => {
    try {
      if (!map.getSource('h2w-global-pins')) {
        map.addSource('h2w-global-pins', {
          type: 'geojson',
          data: pinsDataRef.current,
          cluster: false,
        });
      } else {
        map.getSource('h2w-global-pins').setData(pinsDataRef.current);
      }
    } catch {
      return;
    }

    try {
      if (!map.getLayer('h2w-unclustered-halo')) {
        map.addLayer({
          id: 'h2w-unclustered-halo',
          type: 'circle',
          source: 'h2w-global-pins',
          filter: ['!', ['has', 'point_count']],
          paint: {
            'circle-color': 'rgba(2, 6, 23, 0.85)',
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 8.5, 5, 11, 10, 13.5, 14, 15.5],
            'circle-blur': 0.25,
          },
        });
      }
    } catch {
      // ignore
    }

    try {
      if (!map.getLayer('h2w-unclustered-points')) {
        map.addLayer({
          id: 'h2w-unclustered-points',
          type: 'circle',
          source: 'h2w-global-pins',
          filter: ['!', ['has', 'point_count']],
          paint: {
            'circle-color': ['coalesce', ['get', 'color'], '#00ff66'],
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 6.2, 5, 8.2, 10, 10.5, 14, 12.5],
            'circle-stroke-width': 2.4,
            'circle-stroke-color': '#ffffff',
          },
        });
      }
    } catch {
      // ignore
    }

    try {
      if (!map.getLayer('h2w-clusters')) {
        map.addLayer({
          id: 'h2w-clusters',
          type: 'circle',
          source: 'h2w-global-pins',
          filter: ['has', 'point_count'],
          paint: {
            'circle-color': [
              'step', ['get', 'point_count'],
              '#00ff66', 10,
              '#38bdf8', 30,
              '#a855f7',
            ],
            'circle-radius': ['step', ['get', 'point_count'], 18, 10, 23, 30, 28],
            'circle-stroke-width': 2.5,
            'circle-stroke-color': '#05070e',
            'circle-opacity': 0.92,
          },
        });
      }
    } catch {
      // ignore
    }

    try {
      if (!map.getLayer('h2w-cluster-count')) {
        map.addLayer({
          id: 'h2w-cluster-count',
          type: 'symbol',
          source: 'h2w-global-pins',
          filter: ['has', 'point_count'],
          layout: {
            'text-field': ['get', 'point_count_abbreviated'],
            'text-size': 12,
            'text-font': ['Noto Sans Bold'],
          },
          paint: {
            'text-color': '#020617',
          },
        });
      }
    } catch {
      // ignore font errors
    }

    try {
      if (!map.getLayer('h2w-pin-labels')) {
        map.addLayer({
          id: 'h2w-pin-labels',
          type: 'symbol',
          source: 'h2w-global-pins',
          minzoom: 9.0,
          filter: ['!', ['has', 'point_count']],
          layout: {
            'text-field': ['get', 'label'],
            'text-size': 11,
            'text-font': ['Noto Sans Regular'],
            'text-offset': [0, 1.35],
            'text-anchor': 'top',
            'text-max-width': 10,
          },
          paint: {
            'text-color': '#ffffff',
            'text-halo-color': 'rgba(2, 6, 23, 0.94)',
            'text-halo-width': 1.8,
          },
        });
      }
    } catch {
      // ignore font errors
    }

    bringPinsToTop(map);
  }, [bringPinsToTop]);

  // Apre la scheda nel banner unico per un punto selezionato
  const openFeatureInBanner = useCallback(async (featureInfo) => {
    setSelectedFeature(featureInfo);
    if (featureInfo.kind === 'transit') {
      setBannerTab('transit');
      setSheetState('compact');
      const st = featureInfo.data;
      if (st?.onestopId) {
        setDeparturesData({ loading: true, list: [], message: '', source: 'Transitland API v2' });
        const dep = await fetchGlobalTransitDepartures(st.onestopId);
        setDeparturesData({
          loading: false,
          list: dep.departures || [],
          message: dep.message || '',
          source: dep.source || 'Transitland API v2',
        });
      } else {
        setDeparturesData({
          loading: false,
          list: [],
          message: transitlandConfigured
            ? 'Nessun ID GTFS diretto collegato a questa fermata OSM.'
            : 'Fermata reale da OpenStreetMap Overpass. Imposta TRANSITLAND_API_KEY nei Secrets per vedere gli orari in tempo reale.',
          source: 'OpenStreetMap Overpass',
        });
      }
    } else if (featureInfo.kind === 'merchant') {
      setBannerTab('detail');
      setSheetState('compact');
      const biz = featureInfo.data;
      if (isStrictGlobalCoord(biz.lat, biz.lng)) {
        loadAreaContext(Number(biz.lat), Number(biz.lng), 15);
      }
    } else if (featureInfo.kind === 'listing') {
      setBannerTab('detail');
      setSheetState('compact');
      if (onBazarSelect) onBazarSelect(featureInfo.data);
      if (onSelectListing) onSelectListing(featureInfo.data);
    } else if (featureInfo.kind === 'service') {
      setBannerTab('detail');
      setSheetState('compact');
      if (onSelectExternalPlace) onSelectExternalPlace(featureInfo.data);
    } else {
      setBannerTab('detail');
      setSheetState('compact');
    }
    const targetData = featureInfo?.data;
    const tLat = Number(targetData?.lat);
    const tLng = Number(targetData?.lng);
    if (featureInfo?.kind !== 'incident' && isStrictGlobalCoord(tLat, tLng)) {
      handleCalculateRouteRef.current?.(
        tLat,
        tLng,
        targetData?.name || targetData?.title || selectedCity || 'Destinazione'
      );
    }
  }, [transitlandConfigured, loadAreaContext, onBazarSelect, onSelectListing, onSelectExternalPlace, selectedCity]);

  // Centra automaticamente la mappa su un'entità selezionata e calcola subito la rotta
  useEffect(() => {
    if (!externalFocusEntity || !externalFocusEntity.trigger) return;
    const data = externalFocusEntity.data || externalFocusEntity;
    const fLat = Number(data?.lat);
    const fLng = Number(data?.lng);
    if (isStrictGlobalCoord(fLat, fLng)) {
      if (mapRef.current) {
        try {
          mapRef.current.flyTo({ center: [fLng, fLat], zoom: Math.max(mapRef.current.getZoom(), 14.5), pitch: is3D ? 60 : 0, duration: 900 });
        } catch {
          // ignore map not ready
        }
      }
      loadAreaContext(fLat, fLng, 15);
      handleCalculateRouteRef.current?.(fLat, fLng, data?.name || data?.title || 'Destinazione');
    }
    setSelectedFeature({
      kind: externalFocusEntity.kind || 'listing',
      data,
    });
    setBannerTab('route');
    setSheetState('compact');
  }, [externalFocusEntity]);

  // Inizializzazione Mappa Globale MapLibre GL in proiezione 3D globe
  useEffect(() => {
    if (!mapContainerRef.current) return;

    const containerW = mapContainerRef.current.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 390);
    const containerH = mapContainerRef.current.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 844);
    const responsiveGlobeZoom = computeMapLibreGlobeZoom(containerW, containerH, 24);
    const initialZoom = hasValidCoords ? (placeData?.defaultZoom ?? 15.5) : responsiveGlobeZoom;
    const initialPitch = hasValidCoords && initialZoom >= 12 ? 60 : 0;

    const responsiveGlobeTopPad = getUnifiedGlobeTopPaddingPx(containerW, containerH);

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      attributionControl: false,
      projection: { type: 'globe' },
      style: buildStyleObject(mapStyleMode, showBuildings3D),
      center: hasValidCoords ? [Number(effectiveLng), Number(effectiveLat)] : [12, 24],
      zoom: initialZoom,
      pitch: initialPitch,
      bearing: 0,
      minZoom: 0.2,
      maxZoom: 19.5,
      minPitch: 0,
      maxPitch: 85,
      antialias: true,
      ...(hasValidCoords ? {} : { padding: { top: responsiveGlobeTopPad, bottom: 0, left: 0, right: 0 } }),
    });

    if (!hasValidCoords && typeof map.setPadding === 'function') {
      map.setPadding({ top: responsiveGlobeTopPad, bottom: 0, left: 0, right: 0 });
    }

    mapRef.current = map;

    const onStyleLoad = () => {
      try {
        if (typeof map.setProjection === 'function') {
          map.setProjection({ type: 'globe' });
        }
        if (!hasValidCoords && typeof map.setPadding === 'function') {
          const w = mapContainerRef.current?.clientWidth || containerW;
          const h = mapContainerRef.current?.clientHeight || containerH;
          map.setPadding({ top: getUnifiedGlobeTopPaddingPx(w, h), bottom: 0, left: 0, right: 0 });
        }
        if (typeof map.setSky === 'function') {
          map.setSky({
            'sky-color': '#020617',
            'horizon-color': mapStyleMode === 'night3d' ? '#0f172a' : '#1e3a5f',
            'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.72, 4, 0.4, 7, 0],
          });
        }
        localizeSymbolLabels(map);
      } catch {
        // fallback silenzioso
      }
      try {
        const allowTerrainNow = showTerrain3D && map.getZoom() >= 7.5;
        if (allowTerrainNow) {
          if (!map.getSource('terrain-dem')) {
            map.addSource('terrain-dem', TERRARIUM_DEM_SOURCE_CONFIG);
          }
          map.setTerrain({ source: 'terrain-dem', exaggeration: 1.2 });
        } else if (map.getTerrain?.()) {
          map.setTerrain(null);
        }
      } catch {
        // Ignora errori terrain senza mai bloccare i PIN
      }
      mountDynamicLayers(map);
    };

    map.on('style.load', onStyleLoad);
    map.once('load', () => mountDynamicLayers(map));
    map.on('error', (evt) => {
      const msg = evt?.error?.message || '';
      if (msg) {
        console.warn('[Urbano3D] Tile/Style warning:', msg);
      }
    });
    map.on('pitch', () => {
      const p = Math.round(map.getPitch());
      setPitch(p);
      setIs3D(p > 10);
    });
    map.on('rotate', () => setBearing(Math.round(map.getBearing())));

    map.on('moveend', () => {
      const z = map.getZoom();
      try {
        const shouldUseTerrain = showTerrain3D && z >= 7.5;
        if (shouldUseTerrain) {
          if (!map.getSource('terrain-dem')) {
            map.addSource('terrain-dem', TERRARIUM_DEM_SOURCE_CONFIG);
          }
          if (!map.getTerrain?.()) {
            map.setTerrain({ source: 'terrain-dem', exaggeration: 1.35 });
          }
        } else if (map.getTerrain?.()) {
          map.setTerrain(null);
        }
      } catch {
        // ignore terrain toggle issues
      }
      if (z >= 11.5) {
        const c = map.getCenter();
        if (isStrictGlobalCoord(c.lat, c.lng)) {
          loadAreaContext(c.lat, c.lng, z);
        }
      }
    });

    // Click sui cluster -> zoom fluido verso i singoli punti
    map.on('click', 'h2w-clusters', async (e) => {
      const feat = e.features?.[0];
      if (!feat) return;
      const clusterId = feat.properties?.cluster_id;
      const src = map.getSource('h2w-global-pins');
      if (!src || clusterId === undefined) return;
      try {
        const zoom = await src.getClusterExpansionZoom(clusterId);
        map.easeTo({ center: feat.geometry.coordinates, zoom: Math.min(zoom, 17), duration: 550 });
      } catch {
        map.easeTo({ center: feat.geometry.coordinates, zoom: map.getZoom() + 2, duration: 450 });
      }
    });

    // Click su singolo PIN -> apre banner unico espandibile
    map.on('click', 'h2w-unclustered-points', (e) => {
      const feat = e.features?.[0];
      const uid = feat?.properties?.uid;
      if (!uid) return;
      const info = pinLookupRef.current.get(uid);
      if (info) {
        const coords = feat.geometry.coordinates;
        map.easeTo({ center: coords, zoom: Math.max(map.getZoom(), 15.8), duration: 500 });
        openFeatureInBanner(info);
      }
    });

    // Click su punto libero della mappa -> info meteo + fermate + allerta CAP nel banner unico
    map.on('click', (e) => {
      const hitCluster = map.queryRenderedFeatures(e.point, {
        layers: map.getLayer('h2w-clusters') ? ['h2w-clusters'] : [],
      });
      const hitPin = map.queryRenderedFeatures(e.point, {
        layers: map.getLayer('h2w-unclustered-points') ? ['h2w-unclustered-points'] : [],
      });
      if (hitCluster.length > 0 || hitPin.length > 0) return;

      const { lat: cLat, lng: cLng } = e.lngLat;
      if (!isStrictGlobalCoord(cLat, cLng)) return;
      const resolved = lookupLocationFromCoords(cLat, cLng);
      const label = resolved?.name || `${cLat.toFixed(3)}, ${cLng.toFixed(3)}`;
      setSelectedCity(label);
      setCurrentPlace({
        name: label,
        countryName: resolved?.countryName || 'Mondo',
        countryCode: resolved?.countryCode || 'GLOBAL',
        flag: resolved?.flag || '📍',
        lat: cLat,
        lng: cLng,
        timezone: resolved?.timezone || 'UTC',
      });
      openFeatureInBanner({
        kind: 'point',
        data: { name: label, lat: cLat, lng: cLng, countryName: resolved?.countryName || '' },
      });
      loadAreaContext(cLat, cLng, Math.max(map.getZoom(), 12));
    });

    let userInteractedOverview = false;
    const markUserInteraction = (evt) => {
      if (evt?.originalEvent) {
        userInteractedOverview = true;
      }
    };
    map.on('dragstart', markUserInteraction);
    map.on('zoomstart', markUserInteraction);
    // NON modificare il padding durante il gesto di zoom: lasciamo pinch e rotella liberi e fluidi

    const resizeObserver = new ResizeObserver(() => {
      if (!mapRef.current || !mapContainerRef.current) return;
      mapRef.current.resize();
      if (!hasValidCoords && !userInteractedOverview && mapRef.current.getZoom() < 2.5) {
        const w = mapContainerRef.current.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 390);
        const h = mapContainerRef.current.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 844);
        mapRef.current.jumpTo({
          center: [12, 24],
          zoom: computeMapLibreGlobeZoom(w, h, 24),
          padding: { top: getUnifiedGlobeTopPaddingPx(w, h), bottom: 0, left: 0, right: 0 },
        });
      }
    });
    resizeObserver.observe(mapContainerRef.current);

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, [mapStyleMode]);

  // Aggiorna dati GeoJSON clusterizzati quando cambiano PIN / stazioni / incidenti
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (map.getSource('h2w-global-pins')) {
      map.getSource('h2w-global-pins').setData(unifiedGeoJson);
      bringPinsToTop(map);
    } else if (map.isStyleLoaded()) {
      mountDynamicLayers(map);
    }
  }, [unifiedGeoJson, mountDynamicLayers, bringPinsToTop]);

  // Aggiorna layer TomTom Traffic Flow quando abilitato e chiave server presente
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    try {
      if (trafficEnabled && tomtomConfigured) {
        if (!map.getSource('tomtom-traffic-flow')) {
          map.addSource('tomtom-traffic-flow', {
            type: 'raster',
            tiles: ['/api/tomtom/traffic-flow/{z}/{x}/{y}'],
            tileSize: 256,
            maxzoom: 19,
          });
        }
        if (!map.getLayer('tomtom-traffic-flow-layer')) {
          map.addLayer({
            id: 'tomtom-traffic-flow-layer',
            type: 'raster',
            source: 'tomtom-traffic-flow',
            paint: { 'raster-opacity': 0.8 },
          });
        }
        bringPinsToTop(map);
      } else {
        if (map.getLayer('tomtom-traffic-flow-layer')) map.removeLayer('tomtom-traffic-flow-layer');
        if (map.getSource('tomtom-traffic-flow')) map.removeSource('tomtom-traffic-flow');
      }
    } catch {
      // ignore
    }
  }, [trafficEnabled, tomtomConfigured, mapStyleMode, bringPinsToTop]);

  // Aggiorna layer pioggia live RainViewer globale (fallback DWD Europa) quando attivo
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    const rvFrame = globalRadarFrames[globalRadarIdx] || null;
    const dwdFrame = radarFrames[radarFrameIdx] || null;
    try {
      if (radarOverlayEnabled && (rvFrame || dwdFrame)) {
        const tileUrl = rvFrame
          ? buildRainViewerMapLibreTileUrl(globalRadarHost || 'https://tilecache.rainviewer.com', rvFrame, false)
          : buildRainViewerMapLibreTileUrl(radarHost, dwdFrame, false);
        if (map.getLayer('urbano-dwd-radar-layer')) map.removeLayer('urbano-dwd-radar-layer');
        if (map.getSource('urbano-dwd-radar')) map.removeSource('urbano-dwd-radar');
        map.addSource('urbano-dwd-radar', { type: 'raster', tiles: [tileUrl], tileSize: 256 });
        map.addLayer({
          id: 'urbano-dwd-radar-layer',
          type: 'raster',
          source: 'urbano-dwd-radar',
          paint: { 'raster-opacity': 0.62 },
        });
        bringPinsToTop(map);
      } else {
        if (map.getLayer('urbano-dwd-radar-layer')) map.removeLayer('urbano-dwd-radar-layer');
        if (map.getSource('urbano-dwd-radar')) map.removeSource('urbano-dwd-radar');
      }
    } catch {
      // ignore
    }
  }, [radarOverlayEnabled, globalRadarFrames, globalRadarIdx, globalRadarHost, radarFrames, radarFrameIdx, radarHost, mapStyleMode, bringPinsToTop]);

  // Toggle rilievo DEM 3D (solo a zoom ravvicinato per evitare avvisi nebbia sul globo)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    try {
      if (showTerrain3D && map.getZoom() >= 7.5) {
        if (!map.getSource('terrain-dem')) map.addSource('terrain-dem', TERRARIUM_DEM_SOURCE_CONFIG);
        map.setTerrain({ source: 'terrain-dem', exaggeration: 1.35 });
      } else {
        map.setTerrain(null);
      }
    } catch {
      // ignore
    }
  }, [showTerrain3D]);

  // Volo fluido quando cambiano le coordinate dall'esterno (es. scelta paese/regione)
  useEffect(() => {
    if (!mapRef.current || !hasValidCoords) return;
    const targetZoom = placeData?.defaultZoom ?? 15.2;
    mapRef.current.flyTo({
      center: [Number(effectiveLng), Number(effectiveLat)],
      zoom: targetZoom,
      pitch: targetZoom >= 12 ? 60 : 20,
      duration: 1200,
      essential: true,
    });
  }, [hasValidCoords, effectiveLat, effectiveLng, placeData?.defaultZoom]);

  // Volo su annuncio selezionato + calcolo automatico percorso (eseguito via openFeatureInBanner)
  useEffect(() => {
    if (!selectedListing || !mapRef.current) return;
    if (!isStrictGlobalCoord(selectedListing.lat, selectedListing.lng)) return;
    mapRef.current.flyTo({
      center: [Number(selectedListing.lng), Number(selectedListing.lat)],
      zoom: 16.5,
      pitch: 60,
      duration: 900,
    });
    openFeatureInBanner({ kind: 'listing', data: selectedListing });
  }, [selectedListing]);

  // Pickup Km 0 / destinazione esterna -> calcolo automatico percorso
  useEffect(() => {
    if (!externalPickupTarget || !isStrictGlobalCoord(externalPickupTarget.lat, externalPickupTarget.lng)) return;
    handleCalculateRouteRef.current?.(externalPickupTarget.lat, externalPickupTarget.lng, externalPickupTarget.name || 'Ritiro Km 0');
  }, [externalPickupTarget?.trigger]);

  // Rotazione orbitale 360°
  useEffect(() => {
    if (isOrbiting) {
      orbitIntervalRef.current = setInterval(() => {
        if (mapRef.current) mapRef.current.setBearing((mapRef.current.getBearing() + 0.6) % 360);
      }, 40);
    } else if (orbitIntervalRef.current) {
      clearInterval(orbitIntervalRef.current);
      orbitIntervalRef.current = null;
    }
    return () => {
      if (orbitIntervalRef.current) clearInterval(orbitIntervalRef.current);
    };
  }, [isOrbiting]);

  // Disegna linea rotta OSRM sulla mappa
  const drawRouteLine = useCallback((routeObj) => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    try {
      const geojson = {
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates: routeObj?.coordinates || routeObj?.geometry?.coordinates || [],
        },
      };
      if (map.getSource('h2w-active-route')) {
        map.getSource('h2w-active-route').setData(geojson);
      } else {
        map.addSource('h2w-active-route', { type: 'geojson', data: geojson });
        map.addLayer({
          id: 'h2w-active-route-line',
          type: 'line',
          source: 'h2w-active-route',
          paint: {
            'line-color': '#00ff66',
            'line-width': 5,
            'line-opacity': 0.92,
          },
        });
      }
      bringPinsToTop(map);
    } catch {
      // ignore
    }
  }, [bringPinsToTop]);

  const clearRouteMarkers = useCallback(() => {
    if (Array.isArray(routeMarkersRef.current)) {
      routeMarkersRef.current.forEach((m) => {
        try { m.remove(); } catch { /* ignore */ }
      });
      routeMarkersRef.current = [];
    }
  }, []);

  const addRouteOverlayMarker = useCallback((lngVal, latVal, text, bgColor, borderColor, onClick) => {
    const map = mapRef.current;
    if (!map || !isStrictGlobalCoord(latVal, lngVal)) return;
    const el = document.createElement('button');
    el.type = 'button';
    el.style.cssText = `padding:3px 7px;border-radius:999px;background:${bgColor};border:1.5px solid ${borderColor};color:#fff;font-size:10px;font-weight:800;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,0.7);cursor:pointer;`;
    el.textContent = text;
    if (typeof onClick === 'function') {
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onClick();
      });
    }
    const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
      .setLngLat([Number(lngVal), Number(latVal)])
      .addTo(map);
    routeMarkersRef.current.push(marker);
  }, []);

  const clearRouteLine = () => {
    const map = mapRef.current;
    if (map) {
      try {
        if (map.getLayer('h2w-active-route-line')) map.removeLayer('h2w-active-route-line');
        if (map.getSource('h2w-active-route')) map.removeSource('h2w-active-route');
      } catch {
        // ignore
      }
    }
    clearRouteMarkers();
    lastAutoDestRef.current = null;
    setActiveRoute(null);
    setRouteWeather(null);
    setRouteAlerts([]);
    setRouteWebcams([]);
    setRouteIncidents([]);
    setRouteTrafficLevel(null);
    setRouteTrafficDelay(0);
    setIsNavigating(false);
    if (gpsWatchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      gpsWatchIdRef.current = null;
    }
  };

  const handleCalculateRoute = async (destLat, destLng, destName = 'Destinazione', profileOverride = null) => {
    if (!isStrictGlobalCoord(destLat, destLng)) {
      toast.error('Coordinate di destinazione non valide');
      return;
    }
    const activeProfile = profileOverride || navProfile;
    const osrmProfile = activeProfile === 'transit' ? 'driving' : activeProfile;
    if (activeProfile === 'transit') {
      setTransitEnabled(true);
    }

    const startLat = userLocation?.lat ?? (hasValidCoords ? Number(effectiveLat) : mapRef.current?.getCenter()?.lat);
    const startLng = userLocation?.lng ?? (hasValidCoords ? Number(effectiveLng) : mapRef.current?.getCenter()?.lng);
    if (!isStrictGlobalCoord(startLat, startLng)) {
      toast.error('Sposta la mappa su una città o consenti il GPS');
      return;
    }

    lastAutoDestRef.current = { lat: Number(destLat), lng: Number(destLng), name: destName };
    setIsCalculatingRoute(true);
    setRadarOverlayEnabled(true);
    clearRouteMarkers();

    try {
      const routes = await calculateRealRoutes(startLat, startLng, destLat, destLng, osrmProfile);
      const chosen = Array.isArray(routes) && routes[0] ? routes[0] : null;
      if (!chosen) {
        toast.error('Impossibile calcolare la rotta OSRM per questo punto');
        return;
      }
      const routePayload = {
        ...chosen,
        profile: activeProfile,
        destinationName: destName,
        destLat,
        destLng,
        alternatives: routes,
        selectedAlternativeIdx: 0,
      };
      setActiveRoute(routePayload);
      drawRouteLine(chosen);
      setBannerTab('route');
      setSheetState('compact');

      if (mapRef.current && Array.isArray(chosen.coordinates) && chosen.coordinates.length > 0) {
        const bounds = new maplibregl.LngLatBounds();
        chosen.coordinates.forEach((c) => bounds.extend(c));
        mapRef.current.fitBounds(bounds, { padding: { top: 112, bottom: 240, left: 36, right: 36 }, duration: 900 });

        const mid = chosen.coordinates[Math.floor(chosen.coordinates.length / 2)] || [destLng, destLat];
        if (activeProfile === 'transit') {
          fetchGlobalTransitStations(mid[1], mid[0], 2200)
            .then((res) => setTransitStations(res.stations || []))
            .catch(() => {});
        }

        // 1. Meteo live + pioggia/vento lungo la strada (weatherService)
        getRouteWeatherForecast(chosen.coordinates)
          .then((rw) => {
            setRouteWeather(rw);
            (rw?.points || []).forEach((pt) => {
              const rainTxt = pt.precipitation > 0 ? ` · ${pt.precipitation}mm` : '';
              const windTxt = typeof pt.windSpeed === 'number' ? ` · ${Math.round(pt.windSpeed)}km/h` : '';
              addRouteOverlayMarker(
                pt.lng,
                pt.lat,
                `${pt.icon || '🌤️'} ${Math.round(pt.temp)}°C${rainTxt}${windTxt}`,
                'rgba(8,47,73,0.92)',
                '#38bdf8',
                () => {
                  setBannerTab('route');
                  setSheetState('compact');
                }
              );
            });
          })
          .catch(() => {});

        // 2. Webcam stradali/meteo lungo la tratta (webcamService)
        Promise.all([
          fetchNearbyLiveWebcams(startLat, startLng, 25).catch(() => ({ webcams: [] })),
          fetchNearbyLiveWebcams(mid[1], mid[0], 25).catch(() => ({ webcams: [] })),
          fetchNearbyLiveWebcams(destLat, destLng, 25).catch(() => ({ webcams: [] })),
        ]).then((wcResults) => {
          const seenWc = new Set();
          const mergedWc = [];
          wcResults.forEach((r) => {
            (r?.webcams || []).forEach((w) => {
              if (w?.id && !seenWc.has(w.id)) {
                seenWc.add(w.id);
                mergedWc.push(w);
              }
            });
          });
          setRouteWebcams(mergedWc);
          if (mergedWc.length > 0) {
            setCamPreview((prev) => ({ ...prev, webcams: mergedWc, loading: false, note: '' }));
          }
          mergedWc.slice(0, 6).forEach((w) => {
            addRouteOverlayMarker(
              w.lng,
              w.lat,
              `📷 ${w.city || w.title || 'Webcam'}`.slice(0, 22),
              'rgba(24,24,27,0.92)',
              '#f59e0b',
              () => {
                setCamPreview({ loading: false, webcams: [w, ...mergedWc.filter((x) => x.id !== w.id)], streetPhotos: [], note: '' });
                setBannerTab('cam');
                setSheetState('compact');
              }
            );
          });
        }).catch(() => {});

        // 3. Ostacoli, lavori, rallentamenti (routingService + TomTom se attivo) e allerte meteo lungo la rotta
        const incidentTasks = [
          getTrafficForRoute(chosen.coordinates, osrmProfile),
        ];
        if (tomtomConfigured) {
          const bMinLng = Math.min(startLng, destLng, mid[0]) - 0.05;
          const bMaxLng = Math.max(startLng, destLng, mid[0]) + 0.05;
          const bMinLat = Math.min(startLat, destLat, mid[1]) - 0.05;
          const bMaxLat = Math.max(startLat, destLat, mid[1]) + 0.05;
          incidentTasks.push(
            fetchTomTomIncidents(bMinLng, bMinLat, bMaxLng, bMaxLat)
              .then((res) => ({
                trafficLevel: null,
                delayMinutes: 0,
                incidents: (res?.incidents || []).map((inc) => ({
                  type: 'roadwork',
                  severity: 'medium',
                  location: [Number(inc.lng), Number(inc.lat)],
                  description: inc.description || 'Rallentamento o lavori',
                  delayMinutes: 0,
                })),
              }))
              .catch(() => ({ trafficLevel: null, delayMinutes: 0, incidents: [] }))
          );
        }
        Promise.all(incidentTasks).then((tResults) => {
          const primary = tResults[0];
          setRouteTrafficLevel(primary?.trafficLevel || 'free');
          setRouteTrafficDelay(primary?.delayMinutes || 0);
          const mergedInc = tResults.flatMap((t) => Array.isArray(t?.incidents) ? t.incidents : []);
          setRouteIncidents(mergedInc);
          mergedInc.slice(0, 8).forEach((inc) => {
            if (!Array.isArray(inc.location) || inc.location.length < 2) return;
            addRouteOverlayMarker(
              inc.location[0],
              inc.location[1],
              `⚠️ ${inc.description}`.slice(0, 26),
              'rgba(124,45,18,0.92)',
              '#fb923c',
              () => {
                setBannerTab('route');
                setSheetState('compact');
              }
            );
          });
        }).catch(() => {});

        Promise.all([
          fetchGlobalMetAlerts(startLat, startLng, 150),
          fetchGlobalMetAlerts(mid[1], mid[0], 150),
          fetchGlobalMetAlerts(destLat, destLng, 150),
        ]).then((results) => {
          const seen = new Set();
          const merged = [];
          results.forEach((r) => (r.alerts || []).forEach((a) => {
            if (a.id && !seen.has(a.id)) {
              seen.add(a.id);
              merged.push(a);
            }
          }));
          setRouteAlerts(merged);
        }).catch(() => {});
      }
    } finally {
      setIsCalculatingRoute(false);
    }
  };

  handleCalculateRouteRef.current = handleCalculateRoute;

  const handleOpenCamOrStreet3D = async () => {
    const c = mapRef.current?.getCenter();
    const targetLat = hasValidCoords ? Number(effectiveLat) : c?.lat;
    const targetLng = hasValidCoords ? Number(effectiveLng) : c?.lng;
    if (!isStrictGlobalCoord(targetLat, targetLng)) {
      toast.info('Avvicinati a una città per aprire CAM o Vista Strada 3D');
      return;
    }

    setBannerTab('cam');
    setSheetState('compact');
    setCamPreview({ loading: true, webcams: [], streetPhotos: [], note: '' });

    const [windyRes, kvPhotos] = await Promise.all([
      fetchNearbyLiveWebcams(targetLat, targetLng, 30).catch(() => ({ webcams: [], configured: false })),
      fetchKartaViewPhotos(targetLat, targetLng).catch(() => []),
    ]);

    const webcams = windyRes?.webcams || [];
    if (webcams.length === 0 && kvPhotos.length === 0) {
      // Fallback automatico nella Vista Strada 3D rasoterra MapLibre (pitch: 82°)
      mapRef.current?.flyTo({
        center: [targetLng, targetLat],
        zoom: Math.max(mapRef.current.getZoom(), 17.8),
        pitch: 82,
        duration: 900,
      });
      setPitch(82);
      setIs3D(true);
      setCamPreview({
        loading: false,
        webcams: [],
        streetPhotos: [],
        note: 'Nessuna webcam o foto KartaView trovata qui: attivata Vista Strada 3D rasoterra (pitch 82°).',
      });
      toast.info('Vista Strada 3D rasoterra attivata (82°)');
      return;
    }

    setCamPreview({
      loading: false,
      webcams,
      streetPhotos: kvPhotos,
      note: '',
    });
  };

  const handleSelectWorldPlace = (place) => {
    if (!isStrictGlobalCoord(place?.lat, place?.lng)) {
      toast.error('Coordinate non valide per questa località');
      return;
    }
    const z = place.defaultZoom ?? (place.isMerchant ? 17 : 13.5);
    setSelectedCity(place.name || '');
    setCurrentPlace({
      name: place.name,
      countryName: place.countryName || 'Mondo',
      countryCode: place.countryCode || 'GLOBAL',
      flag: place.flag || '📍',
      lat: Number(place.lat),
      lng: Number(place.lng),
      timezone: place.timezone || 'UTC',
    });
    if (onLocationChange) onLocationChange(place);
    mapRef.current?.flyTo({
      center: [Number(place.lng), Number(place.lat)],
      zoom: z,
      pitch: z >= 12 ? 60 : 20,
      duration: 1100,
      essential: true,
    });
    loadAreaContext(Number(place.lat), Number(place.lng), z);
    if (place.isMerchant && place.raw) {
      openFeatureInBanner({ kind: 'merchant', data: place.raw, pinInfo: classifyMerchantPin(place.raw) });
    }
  };

  const applyUserGpsPosition = useCallback((pos, shouldFly = true) => {
    const uLat = pos.coords.latitude;
    const uLng = pos.coords.longitude;
    if (!isStrictGlobalCoord(uLat, uLng)) {
      setGpsStatus('unavailable');
      toast.error('Coordinate GPS non valide ricevute dal dispositivo.');
      return;
    }
    setUserLocation({ lat: uLat, lng: uLng, heading: pos.coords.heading || 0 });
    setGpsStatus('active');
    if (mapRef.current) {
      if (shouldFly) {
        mapRef.current.flyTo({ center: [uLng, uLat], zoom: 16.5, pitch: 60, duration: 1000 });
        setPitch(60);
        setIs3D(true);
      }
      loadAreaContext(uLat, uLng, 16.5);
      if (!userMarkerRef.current) {
        const dot = document.createElement('div');
        dot.style.cssText = 'width:16px;height:16px;border-radius:50%;background:#00ff66;border:3px solid #fff;box-shadow:0 0 12px #00ff66;';
        userMarkerRef.current = new maplibregl.Marker({ element: dot }).setLngLat([uLng, uLat]).addTo(mapRef.current);
      } else {
        userMarkerRef.current.setLngLat([uLng, uLat]);
      }
    }
  }, [loadAreaContext]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    if (typeof navigator.permissions?.query !== 'function') return;
    let active = true;
    navigator.permissions
      .query({ name: 'geolocation' })
      .then((perm) => {
        if (!active) return;
        if (perm.state === 'denied') {
          setGpsStatus('denied');
        } else if (perm.state === 'granted' && !hasValidCoords) {
          setGpsStatus('locating');
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              if (active) applyUserGpsPosition(pos, true);
            },
            () => {
              if (active) setGpsStatus('unavailable');
            },
            { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
          );
        }
      })
      .catch(() => {
        // Permissions API non disponibile su tutti i browser
      });
    return () => {
      active = false;
    };
  }, [hasValidCoords, applyUserGpsPosition]);

  const nextTurnBanner = useMemo(
    () => buildNextTurnBanner(activeRoute, userLocation?.lat ?? effectiveLat, userLocation?.lng ?? effectiveLng),
    [activeRoute, userLocation?.lat, userLocation?.lng, effectiveLat, effectiveLng]
  );

  const handleSheetTouchStart = (e) => {
    dragStartYRef.current = e.touches?.[0]?.clientY ?? null;
  };
  const handleSheetTouchEnd = (e) => {
    const startY = dragStartYRef.current;
    dragStartYRef.current = null;
    if (startY === null) return;
    const endY = e.changedTouches?.[0]?.clientY ?? startY;
    const dy = endY - startY;
    if (dy < -36) setSheetState('expanded');
    else if (dy > 48) setSheetState((prev) => (prev === 'expanded' ? 'compact' : 'hidden'));
  };

  return (
    <div className="relative w-full h-full flex-1 bg-black overflow-hidden select-none text-white">
      {/* 1. MAPPA GLOBALE MAPLIBRE GL (proiezione globe -> strade & edifici 3D HD) */}
      <div
        ref={mapContainerRef}
        className="absolute inset-0 w-full h-full z-0 bg-[#05070e]"
      />

      {useGooglePhotorealistic && Boolean(getConfiguredGoogleMapsKey()) && (
        <Google3DUrbanLayer
          lat={hasValidCoords ? Number(effectiveLat) : 41.89}
          lng={hasValidCoords ? Number(effectiveLng) : 12.49}
          pitch={pitch}
          bearing={bearing}
          cityName={selectedCity || 'Mondo'}
          onFallbackToOpenData={() => setUseGooglePhotorealistic(false)}
        />
      )}

      <WeatherAtmosphereOverlay weather={weatherData} enabled={weatherEffectsEnabled} />

      {/* 2. BARRA DI RICERCA E SCELTA MEZZO (Piedi, Bici, Auto, Mezzi) */}
      <div
        className="absolute left-2.5 right-2.5 z-30 pointer-events-auto flex flex-col gap-1.5 max-w-xl mx-auto"
        style={{ top: 'max(12px, env(safe-area-inset-top, 12px))' }}
      >
        <div className="flex items-center gap-1.5 bg-black/82 backdrop-blur-md border border-white/15 rounded-xl focus-within:ring-1 focus-within:ring-[#00ff66] px-2.5 py-2 shadow-xl">
          {onBackToGlobe && (
            <button
              type="button"
              id="btn-urbano-back-home"
              onClick={onBackToGlobe}
              className="p-1 text-zinc-200 hover:text-[#00ff66] cursor-pointer shrink-0"
              aria-label="Torna alla Home"
              title="Torna alla Home"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <Search className="w-4 h-4 text-[#00ff66] shrink-0" />
          <input
            id="input-urbano-search-place"
            type="text"
            value={placeSearchQuery}
            onChange={(e) => setPlaceSearchQuery(e.target.value)}
            placeholder="Cerca destinazione, città, via o negozio..."
            className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm text-white placeholder-zinc-400 outline-none font-medium"
          />
          {placeSearchQuery && (
            <button
              type="button"
              onClick={() => {
                setPlaceSearchQuery('');
                setPlaceSearchResults([]);
              }}
              className="p-0.5 text-zinc-400 hover:text-white cursor-pointer shrink-0"
              aria-label="Cancella ricerca"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Scelta rapida del mezzo: Piedi, Bici, Auto, Mezzi */}
        <div
          id="urbano-route-transport-bar"
          data-no-swipe="true"
          className="flex items-center gap-1 bg-black/82 backdrop-blur-md border border-white/15 rounded-xl p-1 shadow-lg w-fit max-w-full overflow-x-auto no-scrollbar"
        >
          {[
            { id: 'walking', label: 'Piedi' },
            { id: 'cycling', label: 'Bici' },
            { id: 'driving', label: 'Auto' },
            { id: 'transit', label: 'Mezzi' },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setNavProfile(m.id);
                if (m.id === 'transit') setTransitEnabled(true);
                const dest = lastAutoDestRef.current;
                if (dest && isStrictGlobalCoord(dest.lat, dest.lng)) {
                  handleCalculateRoute(dest.lat, dest.lng, dest.name, m.id);
                }
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-black cursor-pointer transition-colors whitespace-nowrap ${
                navProfile === m.id ? 'bg-[#00ff66] text-black' : 'text-zinc-200 hover:bg-white/10'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Risultati autocomplete ricerca globale -> calcola subito il percorso */}
        {(isSearchingPlace || placeSearchResults.length > 0) && (
          <div data-no-swipe="true" className="bg-black/95 backdrop-blur-xl border border-zinc-700 rounded-xl shadow-2xl overflow-hidden max-h-56 overflow-y-auto">
            {isSearchingPlace && placeSearchResults.length === 0 && (
              <div className="px-3 py-2 text-xs text-zinc-400">Ricerca globale in corso...</div>
            )}
            {placeSearchResults.map((resItem) => (
              <button
                key={resItem.id}
                type="button"
                onClick={() => {
                  handleSelectWorldPlace(resItem);
                  setPlaceSearchQuery('');
                  setPlaceSearchResults([]);
                  handleCalculateRoute(resItem.lat, resItem.lng, resItem.name);
                }}
                className="w-full px-3 py-2.5 border-b border-zinc-900 last:border-b-0 flex items-center justify-between gap-2 hover:bg-zinc-900/80 text-left cursor-pointer"
              >
                <span className="flex-1 text-xs font-bold text-white truncate">
                  {resItem.displayName || resItem.name}
                </span>
                <Navigation className="w-3.5 h-3.5 text-[#00ff66] shrink-0" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 4. BANNER UNICO ESPANDIBILE AL TOCCO (z-40 sopra tutti i PIN e sopra il rail laterale nascosto) */}
      {sheetState !== 'hidden' && (
        <div
          id="urbano-expandable-banner"
          data-no-swipe="true"
          className={`fixed left-0 right-0 bottom-0 z-40 pointer-events-auto transition-all duration-250 ease-out flex flex-col bg-zinc-950/96 backdrop-blur-xl border-t border-emerald-500/40 rounded-t-3xl shadow-[0_-12px_40px_rgba(0,0,0,0.88)] ${
            sheetState === 'expanded' ? 'h-[78vh] max-h-[780px]' : 'max-h-[38vh]'
          }`}
        >
          {/* Maniglia verticale */}
          <div
            onTouchStart={handleSheetTouchStart}
            onTouchEnd={handleSheetTouchEnd}
            onClick={() => setSheetState((p) => (p === 'expanded' ? 'compact' : 'expanded'))}
            className="w-full pt-2 pb-1 flex flex-col items-center cursor-pointer shrink-0"
          >
            <div className="w-12 h-1 rounded-full bg-zinc-600" />
          </div>

          {/* Intestazione banner + tab interni */}
          <div className="px-4 pb-2 flex items-center justify-between gap-2 border-b border-zinc-800/80 shrink-0">
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-black text-white truncate">
                {selectedFeature?.kind === 'transit'
                  ? `${TRANSIT_ICONS[selectedFeature.data.transitType] || '🚉'} ${selectedFeature.data.name}`
                  : selectedFeature?.data?.name || selectedFeature?.data?.title || selectedCity || 'Punto mappa'}
              </h3>
              <div className="text-[10px] text-zinc-400 truncate flex items-center gap-2">
                {weatherData && <span>{weatherData.condition?.icon} {weatherData.temperature}°C</span>}
                {metAlerts.length > 0 && (
                  <span className="text-amber-300 font-bold flex items-center gap-0.5">
                    <AlertTriangle className="w-3 h-3" /> {metAlerts.length} allerta
                  </span>
                )}
                {transitStations.length > 0 && <span>{transitStations.length} fermate</span>}
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setSheetState((p) => (p === 'expanded' ? 'compact' : 'expanded'))}
                className="p-2 rounded-xl bg-zinc-900 text-emerald-300 cursor-pointer"
                aria-label={sheetState === 'expanded' ? 'Riduci scheda' : 'Espandi scheda'}
              >
                {sheetState === 'expanded' ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setSheetState('hidden')}
                className="p-2 rounded-xl bg-zinc-900 text-zinc-300 hover:text-white cursor-pointer"
                aria-label="Chiudi scheda"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Selettore tab interni nel banner unico */}
          <div className="px-4 py-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-zinc-900 shrink-0 text-[11px]">
            {[
              { id: 'detail', label: 'Scheda' },
              { id: 'transit', label: `Trasporti (${transitStations.length})` },
              { id: 'cam', label: 'CAM / 360°' },
              { id: 'route', label: activeRoute ? 'Rotta attiva' : 'Rotta' },
              { id: 'meteo', label: 'Meteo & Allerte' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setBannerTab(t.id)}
                className={`px-2.5 py-1 rounded-lg font-bold shrink-0 cursor-pointer ${
                  bannerTab === t.id ? 'bg-[#00ff66] text-black' : 'bg-zinc-900 text-zinc-300'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Contenuto dinamico banner */}
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 text-xs">
            {/* TAB: SCHEDA */}
            {bannerTab === 'detail' && (
              <div className="space-y-3">
                {selectedFeature?.kind === 'merchant' && (() => {
                  const transparency = computeMerchantTransparency(selectedFeature.data || {});
                  return (
                  <div className="space-y-2">
                    <div className="text-amber-300 font-bold">{selectedFeature.pinInfo?.badgeText || 'Attività verificata'}</div>
                    <p className="text-zinc-300 leading-relaxed">{selectedFeature.data.description || selectedFeature.data.promo}</p>
                    <div className="p-2.5 rounded-xl bg-zinc-900/75 border border-zinc-800 space-y-0.5">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className={`font-black ${transparency.isComplete ? 'text-emerald-300' : 'text-zinc-200'}`}>
                          {transparency.badgeText}
                        </span>
                        <span className="font-mono text-[10px] text-zinc-400">
                          {transparency.criteriaMet}/{transparency.totalCriteria}
                        </span>
                      </div>
                      <div className="text-[10px] text-zinc-400">{transparency.disclaimer}</div>
                      {transparency.missingItems.length > 0 && (
                        <div className="text-[10px] text-zinc-500">
                          Non dichiarati: {transparency.missingItems.join(', ')}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {isStrictGlobalCoord(selectedFeature.data.lat, selectedFeature.data.lng) && (
                        <button
                          type="button"
                          onClick={() => handleCalculateRoute(selectedFeature.data.lat, selectedFeature.data.lng, selectedFeature.data.name)}
                          className="px-3 py-2 rounded-xl bg-[#00ff66] text-black font-black flex items-center gap-1.5 cursor-pointer"
                        >
                          <Navigation className="w-3.5 h-3.5" /> Calcola Rotta
                        </button>
                      )}
                      {onOpenVoiceChat && (
                        <button
                          type="button"
                          onClick={() => onOpenVoiceChat(selectedFeature.data)}
                          className="px-3 py-2 rounded-xl bg-sky-500 text-black font-black flex items-center gap-1.5 cursor-pointer"
                        >
                          <MessageCircle className="w-3.5 h-3.5" /> Contatta in Chat
                        </button>
                      )}
                      {onVerifyPrice && (
                        <button
                          type="button"
                          onClick={() => onVerifyPrice(selectedFeature.data.name || selectedCity)}
                          className="px-3 py-2 rounded-xl bg-amber-950 border border-amber-500/40 text-amber-300 font-bold cursor-pointer"
                        >
                          Verifica Prezzo
                        </button>
                      )}
                      {onOpenCreatorAds && (
                        <button
                          type="button"
                          onClick={() => onOpenCreatorAds()}
                          className="px-3 py-2 rounded-xl bg-zinc-800 text-yellow-300 font-bold cursor-pointer"
                        >
                          Spazi Ads
                        </button>
                      )}
                      {selectedFeature.pinInfo?.hasAd && (
                        <button
                          type="button"
                          onClick={() => setSelectedMerchantModal(selectedFeature.data)}
                          className="px-3 py-2 rounded-xl bg-zinc-800 text-white font-bold cursor-pointer"
                        >
                          Vetrina completa
                        </button>
                      )}
                    </div>
                  </div>
                  );
                })()}

                {selectedFeature?.kind === 'listing' && (
                  <div className="space-y-2">
                    <div className="text-emerald-300 font-black text-sm">{selectedFeature.data.title}</div>
                    <div className="text-zinc-300 text-[11px] line-clamp-2">
                      {selectedFeature.data.description || selectedFeature.data.want_description || ''}
                    </div>
                    <div className="text-amber-300 font-mono font-bold">
                      {selectedFeature.data.piPrice ? `${selectedFeature.data.piPrice} π` : selectedFeature.data.price ? `${selectedFeature.data.price} π` : 'Scambio / Baratto'}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {onOpenListingDetail && (
                        <button
                          type="button"
                          onClick={() => onOpenListingDetail(selectedFeature.data)}
                          className="px-3 py-2 rounded-xl bg-[#00ff66] text-black font-black cursor-pointer"
                        >
                          Apri Annuncio
                        </button>
                      )}
                      {onVerifyPrice && (
                        <button
                          type="button"
                          onClick={() => onVerifyPrice(selectedFeature.data.title || '')}
                          className="px-3 py-2 rounded-xl bg-amber-950 border border-amber-500/40 text-amber-300 font-bold cursor-pointer"
                        >
                          Verifica Prezzo
                        </button>
                      )}
                      {onOpenVoiceChat && (
                        <button
                          type="button"
                          onClick={() => onOpenVoiceChat({ name: selectedFeature.data.authorName || selectedFeature.data.title, badge: 'Scambio P2P' })}
                          className="px-3 py-2 rounded-xl bg-sky-500 text-black font-black inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <MessageCircle className="w-3.5 h-3.5" /> Contatta in Chat
                        </button>
                      )}
                      {isStrictGlobalCoord(selectedFeature.data.lat, selectedFeature.data.lng) && (
                        <button
                          type="button"
                          onClick={() => handleCalculateRoute(selectedFeature.data.lat, selectedFeature.data.lng, selectedFeature.data.title)}
                          className="px-3 py-2 rounded-xl bg-zinc-800 text-[#00ff66] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Navigation className="w-3.5 h-3.5" /> Calcola Rotta
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {selectedFeature?.kind === 'creator_ad' && (
                  <div className="space-y-2">
                    <div className="text-yellow-300 font-black text-sm">📢 {selectedFeature.data.title || selectedFeature.data.businessName || 'Spazio Creator Ads'}</div>
                    <p className="text-zinc-300 text-[11px]">{selectedFeature.data.description || 'Promozione geolocalizzata Creator Ads'}</p>
                    <div className="flex flex-wrap gap-2">
                      {onOpenCreatorAds && (
                        <button
                          type="button"
                          onClick={() => onOpenCreatorAds()}
                          className="px-3 py-2 rounded-xl bg-yellow-400 text-black font-black cursor-pointer"
                        >
                          Apri Creator Ads
                        </button>
                      )}
                      {onVerifyPrice && (
                        <button
                          type="button"
                          onClick={() => onVerifyPrice(selectedFeature.data.title || selectedFeature.data.businessName || '')}
                          className="px-3 py-2 rounded-xl bg-amber-950 border border-amber-500/40 text-amber-300 font-bold cursor-pointer"
                        >
                          Verifica Prezzo
                        </button>
                      )}
                      {onOpenVoiceChat && (
                        <button
                          type="button"
                          onClick={() => onOpenVoiceChat({ name: selectedFeature.data.businessName || selectedFeature.data.title || 'Inserzionista' })}
                          className="px-3 py-2 rounded-xl bg-sky-500 text-black font-black inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <MessageCircle className="w-3.5 h-3.5" /> Contatta in Chat
                        </button>
                      )}
                      {isStrictGlobalCoord(selectedFeature.data.lat, selectedFeature.data.lng) && (
                        <button
                          type="button"
                          onClick={() => handleCalculateRoute(selectedFeature.data.lat, selectedFeature.data.lng, selectedFeature.data.title || 'Offerta')}
                          className="px-3 py-2 rounded-xl bg-[#00ff66] text-black font-black inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Navigation className="w-3.5 h-3.5" /> Calcola Rotta
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {selectedFeature?.kind === 'pulse_video' && (
                  <div className="space-y-2">
                    <div className="text-pink-300 font-black text-sm">⚡ {selectedFeature.data.title || 'Video DefiancePulse'}</div>
                    <div className="text-zinc-400 text-[11px]">{selectedFeature.data.creator || '@creator_defiance'} · {selectedFeature.data.city || selectedCity}</div>
                    <div className="flex flex-wrap gap-2">
                      {onOpenPulseVideo && (
                        <button
                          type="button"
                          onClick={() => onOpenPulseVideo(selectedFeature.data)}
                          className="px-3 py-2 rounded-xl bg-pink-500 text-white font-black cursor-pointer"
                        >
                          Guarda Video Pulse
                        </button>
                      )}
                      {onOpenVoiceChat && (
                        <button
                          type="button"
                          onClick={() => onOpenVoiceChat({ name: selectedFeature.data.creator || 'Creator DefiancePulse' })}
                          className="px-3 py-2 rounded-xl bg-sky-500 text-black font-black inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <MessageCircle className="w-3.5 h-3.5" /> Contatta in Chat
                        </button>
                      )}
                      {onVerifyPrice && (
                        <button
                          type="button"
                          onClick={() => onVerifyPrice(selectedFeature.data.title || '')}
                          className="px-3 py-2 rounded-xl bg-amber-950 border border-amber-500/40 text-amber-300 font-bold cursor-pointer"
                        >
                          Verifica Prezzo
                        </button>
                      )}
                      {isStrictGlobalCoord(selectedFeature.data.lat, selectedFeature.data.lng) && (
                        <button
                          type="button"
                          onClick={() => handleCalculateRoute(selectedFeature.data.lat, selectedFeature.data.lng, selectedFeature.data.title || 'Video')}
                          className="px-3 py-2 rounded-xl bg-[#00ff66] text-black font-black inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Navigation className="w-3.5 h-3.5" /> Calcola Rotta
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {selectedFeature?.kind !== 'merchant' && selectedFeature?.kind !== 'listing' && selectedFeature?.kind !== 'creator_ad' && selectedFeature?.kind !== 'pulse_video' && onOpenActionFlow && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenActionFlow()}
                      className="px-3 py-1.5 rounded-lg bg-lime-950/60 border border-lime-500/40 text-lime-300 text-[11px] font-bold cursor-pointer"
                    >
                      ⚡ Apri ActionFlow zona
                    </button>
                  </div>
                )}

                {selectedFeature?.kind === 'incident' && (
                  <div className="p-3 rounded-2xl bg-orange-950/50 border border-orange-500/40 space-y-1">
                    <div className="font-black text-orange-300">⚠️ Segnalazione Traffico TomTom</div>
                    <div>{selectedFeature.data.description}</div>
                    {selectedFeature.data.from && (
                      <div className="text-zinc-400 text-[11px]">Da: {selectedFeature.data.from} → {selectedFeature.data.to}</div>
                    )}
                  </div>
                )}

                {(!selectedFeature || selectedFeature.kind === 'point' || selectedFeature.kind === 'service') && (
                  <div className="space-y-2">
                    {isStrictGlobalCoord(selectedFeature?.data?.lat, selectedFeature?.data?.lng) && (
                      <div className="text-zinc-400 font-mono text-[11px]">
                        Coordinate: {Number(selectedFeature.data.lat).toFixed(4)}, {Number(selectedFeature.data.lng).toFixed(4)}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {isStrictGlobalCoord(selectedFeature?.data?.lat, selectedFeature?.data?.lng) && (
                        <button
                          type="button"
                          onClick={() => handleCalculateRoute(selectedFeature.data.lat, selectedFeature.data.lng, selectedFeature.data.name || selectedCity)}
                          className="px-3 py-2 rounded-xl bg-[#00ff66] text-black font-black inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Navigation className="w-3.5 h-3.5" /> ROTTA qui
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleOpenCamOrStreet3D}
                        className="px-3 py-2 rounded-xl bg-amber-500 text-black font-black inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" /> CAM / 360°
                      </button>
                    </div>
                  </div>
                )}

                {/* Stato traffico globale */}
                <div className="p-2.5 rounded-xl bg-zinc-900/90 border border-zinc-800 text-[11px] flex items-center justify-between">
                  <span className="text-zinc-300 font-bold flex items-center gap-1.5">
                    <Car className="w-3.5 h-3.5 text-orange-400" /> Traffico TomTom
                  </span>
                  <span className={tomtomConfigured ? 'text-emerald-400 font-bold' : 'text-zinc-400'}>
                    {tomtomConfigured ? `Attivo (${trafficIncidents.length} eventi)` : 'Chiave TOMTOM_API_KEY non configurata'}
                  </span>
                </div>
              </div>
            )}

            {/* TAB: TRASPORTI GLOBALI (Overpass + Transitland v2) */}
            {bannerTab === 'transit' && (
              <div className="space-y-3">
                {selectedFeature?.kind === 'transit' && (
                  <div className="p-3 rounded-2xl bg-blue-950/40 border border-blue-500/40 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-black text-blue-200">
                        {TRANSIT_ICONS[selectedFeature.data.transitType] || '🚉'} {selectedFeature.data.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCalculateRoute(selectedFeature.data.lat, selectedFeature.data.lng, selectedFeature.data.name)}
                        className="px-2.5 py-1 rounded-lg bg-[#00ff66] text-black font-black text-[10px] cursor-pointer"
                      >
                        ROTTA
                      </button>
                    </div>
                    {(selectedFeature.data.operator || selectedFeature.data.network) && (
                      <div className="text-[11px] text-zinc-300">
                        {selectedFeature.data.operator} {selectedFeature.data.network ? `• ${selectedFeature.data.network}` : ''}
                      </div>
                    )}
                    {selectedFeature.data.lines?.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {selectedFeature.data.lines.map((line, i) => (
                          <span key={i} className="px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-200 font-mono text-[10px] font-bold">
                            {line}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Tabellone Partenze / Arrivi */}
                    <div className="pt-2 border-t border-blue-500/25 space-y-1.5">
                      <div className="text-[10px] font-black uppercase text-blue-300 flex items-center gap-1">
                        <Clock className="w-3 h-3" /> Tabellone Orari ({departuresData.source || transitSource})
                      </div>
                      {departuresData.loading ? (
                        <div className="text-zinc-400">Caricamento partenze GTFS...</div>
                      ) : departuresData.list.length > 0 ? (
                        departuresData.list.map((d, i) => (
                          <div key={i} className="flex items-center justify-between gap-2 bg-black/50 px-2.5 py-1.5 rounded-lg">
                            <div className="min-w-0 truncate">
                              <span className="font-black text-amber-300 mr-1.5">{d.routeShortName || d.routeLongName}</span>
                              <span className="text-zinc-200">{d.headsign}</span>
                            </div>
                            <span className={`font-mono font-bold shrink-0 ${d.realtime ? 'text-[#00ff66]' : 'text-zinc-300'}`}>
                              {d.departureTime || d.arrivalTime}
                            </span>
                          </div>
                        ))
                      ) : (
                        <div className="text-zinc-400 text-[11px]">{departuresData.message}</div>
                      )}
                    </div>
                  </div>
                )}

                {loadingTransit && <div className="text-zinc-400">Ricerca stazioni treni, metro e bus...</div>}
                {!loadingTransit && transitStations.length === 0 && (
                  <div className="text-zinc-400">Avvicinati a una città per elencare stazioni ferroviarie, metro e fermate bus reali.</div>
                )}
                <div className="space-y-1.5">
                  {transitStations.slice(0, 20).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => openFeatureInBanner({ kind: 'transit', data: st })}
                      className="w-full p-2.5 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 flex items-center justify-between gap-2 text-left cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">
                          {TRANSIT_ICONS[st.transitType] || '🚉'} {st.name}
                        </div>
                        <div className="text-[10px] text-zinc-400 truncate">
                          {st.source}{st.operator ? ` • ${st.operator}` : ''}
                        </div>
                      </div>
                      <span className="text-[10px] font-black text-sky-300 shrink-0">Orari →</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* TAB: CAM / 360° (Windy + KartaView + Panoramax + fallback 3D 82°) */}
            {bannerTab === 'cam' && (
              <div className="space-y-3">
                {camPreview.loading && <div className="text-zinc-400">Ricerca webcam live e foto stradali...</div>}
                {camPreview.note && (
                  <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 text-amber-200 text-[11px]">
                    {camPreview.note}
                  </div>
                )}
                {camPreview.webcams.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {camPreview.webcams.map((w) => (
                      <div key={w.id} className="rounded-xl overflow-hidden bg-zinc-900 border border-zinc-800">
                        <img src={w.previewImageUrl} alt={w.title} className="w-full h-32 object-cover" />
                        <div className="p-2 text-[11px] font-bold text-white truncate">{w.title}</div>
                      </div>
                    ))}
                  </div>
                )}
                {camPreview.streetPhotos.length > 0 && (
                  <div className="grid grid-cols-2 gap-2">
                    {camPreview.streetPhotos.map((p) => (
                      <div key={p.id} className="rounded-xl overflow-hidden bg-zinc-900 border border-zinc-800">
                        <img src={p.imageUrl} alt="Foto stradale KartaView" className="w-full h-28 object-cover" />
                        <div className="p-1.5 text-[10px] text-zinc-400">KartaView OpenStreetCam</div>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setShowStreetView(true)}
                    className="px-3 py-2 rounded-xl bg-amber-500 text-black font-black inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Apri Panoramax / 360°
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowWebcamsModal(true)}
                    className="px-3 py-2 rounded-xl bg-zinc-800 text-sky-300 font-bold cursor-pointer"
                  >
                    Tutte le webcam Windy
                  </button>
                </div>
              </div>
            )}

            {/* TAB: ROTTA OSRM + Webcam, Meteo live & Ostacoli lungo la strada */}
            {bannerTab === 'route' && (
              <div className="space-y-3">
                {activeRoute ? (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-black text-emerald-300">Verso: {activeRoute.destinationName}</div>
                        <div className="text-[11px] text-zinc-300">
                          {activeRoute.totalDistanceKm} km • {activeRoute.totalDurationMinutes} min
                          {routeTrafficLevel ? ` • Traffico: ${routeTrafficLevel === 'free' ? 'Scorrevole' : routeTrafficLevel === 'moderate' ? 'Moderato' : 'Intenso'}` : ''}
                          {routeTrafficDelay > 0 ? ` (+${routeTrafficDelay} min)` : ''}
                        </div>
                        <div className="text-[11px] text-sky-300 font-bold">{nextTurnBanner.text}</div>
                      </div>
                      <button
                        type="button"
                        onClick={clearRouteLine}
                        className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white font-black text-[10px] cursor-pointer"
                      >
                        Termina
                      </button>
                    </div>
                    {routeWeather?.points?.length > 0 && <RouteWeatherSparkline points={routeWeather.points} />}
                    {routeWebcams.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[10px] font-black uppercase text-amber-300">Webcam stradali lungo il percorso ({routeWebcams.length})</div>
                        <div className="grid grid-cols-2 gap-2">
                          {routeWebcams.slice(0, 4).map((w) => (
                            <div key={w.id} className="rounded-xl overflow-hidden bg-zinc-900 border border-zinc-800">
                              <img src={w.previewImageUrl} alt={w.title} className="w-full h-20 object-cover" />
                              <div className="p-1.5 text-[10px] font-bold text-white truncate">{w.city || w.title}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {routeIncidents.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[10px] font-black uppercase text-orange-300">Ostacoli, lavori e rallentamenti</div>
                        {routeIncidents.map((inc, idx) => (
                          <div key={idx} className="p-2 rounded-xl bg-orange-950/40 border border-orange-500/40 text-[11px] text-orange-100">
                            {inc.description}{inc.delayMinutes > 0 ? ` (+${inc.delayMinutes} min)` : ''}
                          </div>
                        ))}
                      </div>
                    )}
                    {routeAlerts.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[10px] font-black uppercase text-amber-300">Allerte Meteo ufficiali lungo la rotta</div>
                        {routeAlerts.map((a) => (
                          <div key={a.id} className="p-2 rounded-xl bg-amber-950/40 border border-amber-500/40 text-[11px]">
                            <div className="font-bold text-amber-200">{a.title} ({a.severity})</div>
                            <div className="text-zinc-300">{a.description}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-zinc-400">
                    {isCalculatingRoute
                      ? 'Calcolo automatico del percorso, webcam e meteo stradale...'
                      : 'Cerca una destinazione o tocca un punto sulla mappa per avviare subito il percorso.'}
                  </div>
                )}
              </div>
            )}

            {/* TAB: METEO & ALLERTE UFFICIALI (MET Norway + MetAlerts CAP) */}
            {bannerTab === 'meteo' && (
              <div className="space-y-3">
                {weatherData ? (
                  <div className="p-3 rounded-2xl bg-zinc-900/90 border border-zinc-800 flex items-center justify-between">
                    <div>
                      <div className="text-lg font-black text-white">
                        {weatherData.condition?.icon} {weatherData.temperature}°C
                      </div>
                      <div className="text-sky-300 font-bold">{weatherData.condition?.label}</div>
                      <div className="text-[10px] text-zinc-400">
                        Vento {weatherData.windSpeed} km/h • Umidità {weatherData.humidity ?? 'N/D'}% • {weatherData.dataSource}
                      </div>
                    </div>
                    {onOpenWeather && (
                      <button
                        type="button"
                        onClick={onOpenWeather}
                        className="px-3 py-1.5 rounded-xl bg-sky-500 text-black font-black text-[11px] cursor-pointer"
                      >
                        Globo Meteo
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="text-zinc-400">Seleziona un punto per caricare i dati MET Norway reali.</div>
                )}

                <div className="space-y-1.5">
                  <div className="text-[10px] font-black uppercase text-amber-300 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" /> Allerte Meteo Ufficiali (MET Norway MetAlerts / CAP)
                  </div>
                  {metAlerts.length > 0 ? (
                    metAlerts.map((a) => (
                      <div key={a.id} className="p-2.5 rounded-xl bg-amber-950/40 border border-amber-500/40 space-y-0.5">
                        <div className="font-bold text-amber-200">{a.title} • {a.severity}</div>
                        <div className="text-[11px] text-zinc-300">{a.description || a.area}</div>
                      </div>
                    ))
                  ) : (
                    <div className="text-zinc-400 text-[11px]">Nessuna allerta ufficiale attiva per questa area nel feed MET Norway MetAlerts.</div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRadarOverlayEnabled((p) => !p)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-black cursor-pointer ${
                      radarOverlayEnabled ? 'bg-sky-500 text-black' : 'bg-zinc-800 text-sky-300'
                    }`}
                  >
                    {radarOverlayEnabled ? 'Disattiva Radar DWD' : 'Attiva Radar DWD'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setWeatherEffectsEnabled((p) => !p)}
                    className="px-3 py-1.5 rounded-xl bg-zinc-800 text-zinc-200 text-[11px] font-bold cursor-pointer"
                  >
                    Effetti: {weatherEffectsEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODALI */}
      {showWorldModal && (
        <WorldNavigatorModal
          isOpen={showWorldModal}
          onClose={() => setShowWorldModal(false)}
          onSelectLocation={handleSelectWorldPlace}
          currentCountry={currentPlace?.countryName || ''}
          currentCity={selectedCity}
        />
      )}

      <MerchantDetailModal
        isOpen={Boolean(selectedMerchantModal)}
        onClose={() => setSelectedMerchantModal(null)}
        businesses={allMerchants}
        selectedBusiness={selectedMerchantModal}
        onSelectBusiness={(biz) => setSelectedMerchantModal(biz)}
        onOpenVoiceChat={(biz) => onOpenVoiceChat && onOpenVoiceChat(biz)}
        onFlyToBusiness={(biz) => {
          if (mapRef.current && isStrictGlobalCoord(biz.lat, biz.lng)) {
            mapRef.current.flyTo({ center: [Number(biz.lng), Number(biz.lat)], zoom: 17.5, pitch: 60, duration: 900 });
          }
        }}
        onNavigateToBusiness={(biz) => handleCalculateRoute(biz.lat, biz.lng, biz.name)}
      />

      <LiveWebcamsModal
        isOpen={showWebcamsModal}
        onClose={() => setShowWebcamsModal(false)}
        lat={hasValidCoords ? Number(effectiveLat) : null}
        lng={hasValidCoords ? Number(effectiveLng) : null}
        cityName={selectedCity || 'Mondo'}
      />

      <StreetView360Modal
        isOpen={showStreetView}
        onClose={() => setShowStreetView(false)}
        lat={hasValidCoords ? Number(effectiveLat) : mapRef.current?.getCenter()?.lat ?? null}
        lng={hasValidCoords ? Number(effectiveLng) : mapRef.current?.getCenter()?.lng ?? null}
        cityName={selectedCity || 'Mondo'}
        streetName={selectedFeature?.data?.address || selectedCity || 'Strada'}
      />
    </div>
  );
}
