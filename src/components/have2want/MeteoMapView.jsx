import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useState, useEffect, useRef, useMemo } from 'react';
import {
  AlertTriangle,
  CloudRain,
  Compass,
  Globe,
  Minus,
  Mountain,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Snowflake,
  Waves,
  Wind,
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  X,
  ArrowLeft,
} from 'lucide-react';
import WeatherAtmosphereOverlay from './WeatherAtmosphereOverlay';
import {
  computeMapLibreGlobeZoom,
  getUnifiedGlobeTopPaddingPx,
} from '@/lib/invertedTNavigation';
import {
  getRealtimeWeather,
  getRealtimeMarineWeather,
  getDwdRadarData,
  getGlobalRainViewerRadarData,
  getGlobalHubWeatherSnapshots,
  getBatchRealtimeWeather,
  getSnowOverview,
  getMarineOverview,
  getWindDirectionLabel,
} from '@/lib/weatherService';
import { fetchGlobalMetAlerts } from '@/lib/globalMapServices';
import {
  collectRainViewerTimelineFrames,
  buildRainViewerMapLibreTileUrl,
} from '@/lib/rainViewerGlobeLayer';
import { isValidCoord, WORLD_COUNTRIES } from '@/lib/worldAtlas';
import { ITALIAN_REGIONS } from '@/data/regions';
import { satelliteEngine } from '@/lib/satelliteModularEngine';

/**
 * @param {Object} props
 * @param {any} [props.place]
 * @param {any} [props.country]
 * @param {any[]} [props.listings]
 * @param {any[]} [props.businesses]
 * @param {any[]} [props.chatUsers]
 * @param {boolean} [props.weatherEffectsEnabled]
 * @param {(next: boolean) => void} [props.onToggleWeatherEffects]
 * @param {() => void} [props.onOpenCountrySelector]
 * @param {(item: any) => void} [props.onSelectListing]
 * @param {(biz: any) => void} [props.onSelectBusiness]
 * @param {(user: any) => void} [props.onSelectChatUser]
 * @param {() => void} [props.onBackToGlobe]
 * @param {(isOpen: boolean) => void} [props.onSheetOpenChange]
 */
export default function MeteoMapView(props) {
  const {
    place = null,
    country = null,
    listings = [],
    businesses = [],
    chatUsers = [],
    weatherEffectsEnabled: controlledEffectsEnabled = undefined,
    onSelectListing = undefined,
    onSelectBusiness = undefined,
    onSelectChatUser = undefined,
    onBackToGlobe = undefined,
    onSheetOpenChange = undefined,
  } = props;
  const handleBackToGlobe = () => {
    if (typeof onBackToGlobe === 'function') {
      onBackToGlobe();
    }
  };
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const focusMarkerRef = useRef(null);
  const overlayMarkersRef = useRef([]);
  const dragStartYRef = useRef(null);

  const [drillCountry, setDrillCountry] = useState(country || null);
  const [drillState, setDrillState] = useState(null);
  const [drillCity, setDrillCity] = useState(null);
  const [clickedCoords, setClickedCoords] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);

  // Sezione attiva dentro Meteo: 'globe' | 'snow' | 'sea' | 'alerts'
  const [activeSection, setActiveSection] = useState('globe');
  const [searchOpen, setSearchOpen] = useState(false);

  // Stato barra inferiore: di default NASCOSTA ('hidden') su globo libero, apribile al tocco o cambiando sezione
  const [sheetState, setSheetState] = useState('hidden'); // 'hidden' | 'compact' | 'expanded'
  const [localEffectsEnabled] = useState(true);
  const effectsEnabled =
    typeof controlledEffectsEnabled === 'boolean'
      ? controlledEffectsEnabled
      : localEffectsEnabled;

  // Radar globale (RainViewer) attivo di default su TUTTO il globo, con opzione DWD alta risoluzione Europa
  const [radarMode, setRadarMode] = useState('global'); // 'global' | 'dwd' | 'off'
  const radarEnabled = radarMode !== 'off';
  const [radarPlaying, setRadarPlaying] = useState(false);
  const [radarHost, setRadarHost] = useState('https://maps.dwd.de/geoserver/dwd/wms');
  const [radarFrames, setRadarFrames] = useState([]);
  const [radarFrameIdx, setRadarFrameIdx] = useState(0);
  const [globalRadarHost, setGlobalRadarHost] = useState('https://tilecache.rainviewer.com');
  const [globalRadarFrames, setGlobalRadarFrames] = useState([]);
  const [globalRadarIdx, setGlobalRadarIdx] = useState(0);

  // Dati reali in diretta per tutto il globo: 16 città, Neve, Mari e Allerte ufficiali
  const [globalHubs, setGlobalHubs] = useState([]);
  const [snowData, setSnowData] = useState(null);
  const [isLoadingSnow, setIsLoadingSnow] = useState(false);
  const [snowError, setSnowError] = useState('');
  const [snowFilter, setSnowFilter] = useState('all'); // 'all' | 'now' | 'next24' | 'italy'
  const [marineData, setMarineData] = useState(null);
  const [isLoadingMarine, setIsLoadingMarine] = useState(false);
  const [marineError, setMarineError] = useState('');
  const [marineFilter, setMarineFilter] = useState('all'); // 'all' | 'italy' | 'rough'
  const [metAlertsData, setMetAlertsData] = useState({ source: 'MET Norway MetAlerts 2.0', totalActive: 0, alerts: [] });
  const [isLoadingAlerts, setIsLoadingAlerts] = useState(false);
  const [alertsError, setAlertsError] = useState('');

  // Livello di vista e temperature reali sul luogo inquadrato (Globo -> Paese -> Città)
  const [viewportInfo, setViewportInfo] = useState({
    zoom: 1.5,
    centerLat: 24,
    centerLng: 12,
    north: 75,
    south: -45,
    east: 65,
    west: -45,
  });
  const [localTempPoints, setLocalTempPoints] = useState([]);
  const [isLoadingLocalTemps, setIsLoadingLocalTemps] = useState(false);
  const [localTempsError, setLocalTempsError] = useState('');
  const [scaleMetric, setScaleMetric] = useState({ label: '1000 km', widthPx: 76 });
  const [ignoreInitialPlace, setIgnoreInitialPlace] = useState(false);
  const moveDebounceRef = useRef(null);
  const lastLocalKeyRef = useRef('');
  const prevCountryKeyRef = useRef(`${country?.code || ''}|${country?.name || ''}`);
  const userInteractedOverviewRef = useRef(false);

  // PIN sempre visibili anche sul globo Meteo e dentro ogni Paese/Città
  const [pinsEnabled, setPinsEnabled] = useState(true);
  const [satelliteState, setSatelliteState] = useState(() => {
    const init = {};
    satelliteEngine.getAllSatellites().forEach((s) => {
      init[s.id] = s.isActive;
    });
    return init;
  });

  useEffect(() => {
    const unsub = satelliteEngine.subscribe((next) => {
      setSatelliteState(next);
    });
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  const [weather, setWeather] = useState(null);
  const [marine, setMarine] = useState(null);
  const [isLoadingWeather, setIsLoadingWeather] = useState(false);

  const bringPinsToTop = (map) => {
    if (!map || typeof map.moveLayer !== 'function') return;
    [
      'meteo-pins-clusters',
      'meteo-pins-cluster-count',
      'meteo-pins-unclustered',
      'meteo-pins-labels',
    ].forEach((id) => {
      if (map.getLayer(id)) {
        try {
          map.moveLayer(id);
        } catch {
          // ignore transient layer order errors
        }
      }
    });
  };

  const getGlobeFitParams = (mapInstance) => {
    const el = mapInstance?.getContainer?.() || mapContainerRef.current;
    const w = el?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 390);
    const h = el?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 844);
    const globeZoom = computeMapLibreGlobeZoom(w, h, 24);
    return {
      center: hasCoords ? [Number(activeLng), Number(activeLat)] : [12, 24],
      zoom: globeZoom,
      padding: { top: Math.min(24, getUnifiedGlobeTopPaddingPx(w, h)), bottom: 0, left: 0, right: 0 },
    };
  };

  const flyToTarget = ({ lng, lat, zoom, bottomPad = 0, duration = 800 }) => {
    const map = mapRef.current;
    if (!map || !isValidCoord(lat, lng)) return;
    try {
      map.stop();
      userInteractedOverviewRef.current = true;
      map.flyTo({
        center: [lng, lat],
        zoom,
        padding: { top: 48, bottom: bottomPad, left: 0, right: 0 },
        duration,
        essential: true,
      });
    } catch {
      // ignore transient camera errors
    }
  };

  const flyToGlobe = () => {
    setIgnoreInitialPlace(true);
    setDrillCountry(null);
    setDrillState(null);
    setDrillCity(null);
    setClickedCoords(null);
    setSearchOpen(false);
    setActiveSection('globe');
    setPinsEnabled(true);
    setSheetState('hidden');
    setLocalTempPoints([]);
    setLocalTempsError('');
    lastLocalKeyRef.current = '';
    const map = mapRef.current;
    if (!map) return;
    try {
      map.stop();
      const fit = getGlobeFitParams(map);
      if (typeof map.setPadding === 'function') {
        map.setPadding(fit.padding);
      }
      map.flyTo({
        center: fit.center,
        zoom: fit.zoom,
        padding: fit.padding,
        duration: 750,
        essential: true,
      });
    } catch {
      // ignore transient camera errors
    }
  };

  // Sincronizza il contesto paese/luogo solo quando cambia davvero il paese selezionato dall'esterno
  useEffect(() => {
    const nextKey = `${country?.code || ''}|${country?.name || ''}`;
    if (nextKey === prevCountryKeyRef.current) return;
    prevCountryKeyRef.current = nextKey;
    setIgnoreInitialPlace(false);
    setDrillCountry(country || null);
    setDrillState(null);
    setDrillCity(null);
    setClickedCoords(null);
    if (country && isValidCoord(country.lat, country.lng) && mapRef.current) {
      flyToTarget({ lng: Number(country.lng), lat: Number(country.lat), zoom: 5.5, bottomPad: 0, duration: 800 });
    }
  }, [country?.code, country?.name, country?.lat, country?.lng]);

  // Notifica al contenitore superiore quando il banner inferiore è aperto (per gestione pulita z-index rail laterale)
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

  const initialLat = ignoreInitialPlace ? null : (place?.lat ?? country?.lat ?? null);
  const initialLng = ignoreInitialPlace ? null : (place?.lng ?? country?.lng ?? null);

  const activeLat = clickedCoords?.lat ?? drillCity?.lat ?? drillState?.lat ?? drillCountry?.lat ?? initialLat;
  const activeLng = clickedCoords?.lng ?? drillCity?.lng ?? drillState?.lng ?? drillCountry?.lng ?? initialLng;
  const hasCoords = isValidCoord(activeLat, activeLng);

  const activeLabel =
    drillCity?.name ||
    (clickedCoords
      ? `${clickedCoords.lat.toFixed(2)}, ${clickedCoords.lng.toFixed(2)}`
      : drillState?.capital || drillState?.name || drillCountry?.name || (ignoreInitialPlace ? '' : place?.name) || 'Punto selezionato');

  // Catalogo completo città/regioni reali da WORLD_COUNTRIES + ITALIAN_REGIONS per temperature sulla cartina del Paese
  const allCatalogPlaces = useMemo(() => {
    const list = [];
    const seen = new Set();
    const pushUnique = (id, name, lat, lng, countryCode) => {
      if (!isValidCoord(lat, lng) || !name) return;
      const key = `${Math.round(lat * 20)},${Math.round(lng * 20)}`;
      if (seen.has(key)) return;
      seen.add(key);
      list.push({ id, name: String(name), lat: Number(lat), lng: Number(lng), countryCode: countryCode || '' });
    };
    ITALIAN_REGIONS.forEach((r) => {
      pushUnique(`it_${r.id}`, r.capital || r.name, r.lat, r.lng, 'IT');
    });
    WORLD_COUNTRIES.forEach((c) => {
      if (Array.isArray(c.regions)) {
        c.regions.forEach((r, idx) => {
          pushUnique(`${c.code}_r_${idx}`, r.capital || r.name, r.lat, r.lng, c.code);
        });
      }
      if (c.capital) {
        pushUnique(`${c.code}_cap`, c.capital, c.lat, c.lng, c.code);
      }
    });
    return list;
  }, []);

  const viewScale = viewportInfo.zoom < 3.6 ? 'globe' : viewportInfo.zoom < 7.6 ? 'country' : 'city';

  // Fetch meteo & mare REALI da MET Norway Locationforecast + Oceanforecast quando l'utente seleziona un punto
  useEffect(() => {
    if (!hasCoords || sheetState === 'hidden') {
      return;
    }
    let cancelled = false;
    setIsLoadingWeather(true);
    Promise.all([
      getRealtimeWeather(activeLat, activeLng),
      getRealtimeMarineWeather(activeLat, activeLng),
    ])
      .then(([wData, mData]) => {
        if (cancelled) return;
        setWeather(wData);
        setMarine(mData);
      })
      .catch(() => {
        if (!cancelled) {
          setWeather(null);
          setMarine(null);
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingWeather(false);
      });
    return () => {
      cancelled = true;
    };
  }, [hasCoords, activeLat, activeLng, sheetState]);

  // Carica all'ingresso: Radar Globale (RainViewer), DWD Europa, 16 città reali nel mondo e Allerte ufficiali
  useEffect(() => {
    let cancelled = false;
    getGlobalRainViewerRadarData()
      .then((data) => {
        if (cancelled || !data) return;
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
        if (cancelled || !data) return;
        const frames = collectRainViewerTimelineFrames(data);
        if (frames.length > 0) {
          setRadarHost(data.wmsBaseUrl || data.host || 'https://maps.dwd.de/geoserver/dwd/wms');
          setRadarFrames(frames);
          const lastPastIdx = frames.reduce((acc, f, idx) => (!f.isNowcast ? idx : acc), frames.length - 1);
          setRadarFrameIdx(Math.max(0, lastPastIdx));
        }
      })
      .catch(() => {});

    getGlobalHubWeatherSnapshots()
      .then((rows) => {
        if (!cancelled && Array.isArray(rows)) setGlobalHubs(rows);
      })
      .catch(() => {});

    setIsLoadingAlerts(true);
    setAlertsError('');
    fetchGlobalMetAlerts()
      .then((res) => {
        if (cancelled) return;
        if (res?.error) {
          setAlertsError('Servizio allerte momentaneamente non raggiungibile.');
        }
        if (res) setMetAlertsData(res);
      })
      .catch(() => {
        if (!cancelled) setAlertsError('Servizio allerte momentaneamente non raggiungibile.');
      })
      .finally(() => {
        if (!cancelled) setIsLoadingAlerts(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Carica i dati Neve una volta all'ingresso (aggiornamento manuale dal bottone nella scheda Neve)
  useEffect(() => {
    if (snowData) return;
    let cancelled = false;
    setIsLoadingSnow(true);
    setSnowError('');
    getSnowOverview(false)
      .then((data) => {
        if (cancelled) return;
        if (data) setSnowData(data);
        else setSnowError('Dati neve non disponibili al momento.');
      })
      .catch(() => {
        if (!cancelled) setSnowError('Dati neve non disponibili al momento.');
      })
      .finally(() => {
        if (!cancelled) setIsLoadingSnow(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Carica i dati Mari una volta all'ingresso (aggiornamento manuale dal bottone nella scheda Mari)
  useEffect(() => {
    if (marineData) return;
    let cancelled = false;
    setIsLoadingMarine(true);
    setMarineError('');
    getMarineOverview(false)
      .then((data) => {
        if (cancelled) return;
        if (data) setMarineData(data);
        else setMarineError('Dati mare non disponibili al momento.');
      })
      .catch(() => {
        if (!cancelled) setMarineError('Dati mare non disponibili al momento.');
      })
      .finally(() => {
        if (!cancelled) setIsLoadingMarine(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const activeRadarFrames = radarMode === 'global' ? globalRadarFrames : radarFrames;
  const activeRadarIdx = radarMode === 'global' ? globalRadarIdx : radarFrameIdx;

  useEffect(() => {
    if (!radarPlaying || !radarEnabled || activeRadarFrames.length <= 1) return;
    const timer = setInterval(() => {
      if (radarMode === 'global') {
        setGlobalRadarIdx((prev) => (prev + 1) % activeRadarFrames.length);
      } else if (radarMode === 'dwd') {
        setRadarFrameIdx((prev) => (prev + 1) % activeRadarFrames.length);
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [radarPlaying, radarEnabled, radarMode, activeRadarFrames.length]);

  // Ricerca locale (195 Paesi + Regioni italiane) + geocoding Nominatim su richiesta
  const handleSearch = async (e) => {
    e?.preventDefault?.();
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      return;
    }
    const lower = q.toLowerCase();
    const localMatches = [
      ...WORLD_COUNTRIES.filter(
        (c) =>
          isValidCoord(c.lat, c.lng) &&
          (String(c.name || '').toLowerCase().includes(lower) ||
            String(c.code || '').toLowerCase() === lower)
      )
        .slice(0, 4)
        .map((c) => ({
          label: `${c.flag || '🌍'} ${c.name}`,
          lat: Number(c.lat),
          lng: Number(c.lng),
          kind: 'country',
          raw: c,
        })),
      ...ITALIAN_REGIONS.filter(
        (r) =>
          isValidCoord(r.lat, r.lng) &&
          (String(r.name || '').toLowerCase().includes(lower) ||
            String(r.capital || '').toLowerCase().includes(lower))
      )
        .slice(0, 4)
        .map((r) => ({
          label: `📍 ${r.capital ? `${r.capital} (${r.name})` : r.name}`,
          lat: Number(r.lat),
          lng: Number(r.lng),
          kind: 'state',
          raw: r,
        })),
    ];

    if (localMatches.length > 0) {
      setSearchResults(localMatches);
      return;
    }

    setIsSearching(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(q)}`,
        { headers: { Accept: 'application/json' } }
      );
      if (res.ok) {
        const rows = await res.json();
        const remote = (Array.isArray(rows) ? rows : [])
          .filter((r) => isValidCoord(Number(r.lat), Number(r.lon)))
          .map((r) => ({
            label: String(r.display_name || q).split(',').slice(0, 2).join(', '),
            lat: Number(r.lat),
            lng: Number(r.lon),
            kind: 'place',
            raw: { name: String(r.display_name || q).split(',')[0], lat: Number(r.lat), lng: Number(r.lon) },
          }));
        setSearchResults(remote);
      }
    } catch {
      setSearchResults([]);
    } finally {
      setIsSearching(false);
    }
  };

  const selectSearchResult = (resItem) => {
    setSearchResults([]);
    setSearchQuery('');
    setSearchOpen(false);
    setIgnoreInitialPlace(false);
    setActiveSection('globe');
    setClickedCoords({ lat: resItem.lat, lng: resItem.lng });
    if (resItem.kind === 'country') {
      setDrillCountry(resItem.raw);
      setDrillState(null);
      setDrillCity(null);
    } else if (resItem.kind === 'state') {
      setDrillState(resItem.raw);
      setDrillCity({ name: resItem.raw.capital || resItem.raw.name, lat: resItem.lat, lng: resItem.lng });
    } else {
      setDrillCity({ name: resItem.raw.name, lat: resItem.lat, lng: resItem.lng });
    }
    setSheetState('compact');
    flyToTarget({
      lng: resItem.lng,
      lat: resItem.lat,
      zoom: resItem.kind === 'country' ? 5.5 : resItem.kind === 'state' ? 7.8 : 9.6,
      bottomPad: 130,
      duration: 850,
    });
  };

  const allPins = useMemo(() => {
    const out = [];
    const showMarket = satelliteState?.GLOBAL_MARKET_SAT !== false;
    const showKm0 = satelliteState?.KM0_SAT !== false;
    const showBiz = satelliteState?.PUBLISH_STORE_SAT !== false || satelliteState?.CREATOR_ADS_SAT !== false;
    const showChat = satelliteState?.PI_CHAT_SAT !== false;

    if (Array.isArray(listings)) {
      listings.slice(0, 60).forEach((item, idx) => {
        if (!isValidCoord(item?.lat, item?.lng)) return;
        const isKm0 = String(item?.category || '').toLowerCase().includes('km') || Boolean(item?.isKmZero);
        if (isKm0 ? !showKm0 : !showMarket) return;
        out.push({
          kind: 'listing',
          id: item.id || `m_l_${idx}`,
          title: item.title || item.have_description || 'Annuncio',
          subtitle: item.piPrice ? `${item.piPrice} π` : 'Scambio P2P',
          lat: Number(item.lat),
          lng: Number(item.lng),
          color: '#00ff66',
          emoji: '📍',
          raw: item,
        });
      });
    }
    const bizSource = showBiz && Array.isArray(businesses) ? businesses : [];
    bizSource.slice(0, 60).forEach((biz, idx) => {
      if (!isValidCoord(biz?.lat, biz?.lng)) return;
      out.push({
        kind: 'business',
        id: biz.id || `m_b_${idx}`,
        title: biz.name || 'Attività Pi',
        subtitle: biz.category || biz.city || 'Vetrina PIN',
        lat: Number(biz.lat),
        lng: Number(biz.lng),
        color: '#ffd700',
        emoji: '🏪',
        raw: biz,
      });
    });
    if (showChat && Array.isArray(chatUsers)) {
      chatUsers.forEach((u, idx) => {
        if (!u?.isOnline || u?.hasGeoConsent !== true || !isValidCoord(u?.lat, u?.lng)) return;
        out.push({
          kind: 'user',
          id: u.id || `m_u_${idx}`,
          title: u.displayName || 'Pioneer',
          subtitle: 'Online',
          lat: Number(u.lat),
          lng: Number(u.lng),
          color: '#38bdf8',
          emoji: '👤',
          raw: u,
        });
      });
    }
    return out;
  }, [listings, businesses, chatUsers, satelliteState]);

  // Inizializzazione singola del Globo 3D HD continuo (MapLibre GL projection: 'globe' + Esri World Imagery HD)
  useEffect(() => {
    if (!mapContainerRef.current) return;

    const cW = mapContainerRef.current?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 390);
    const cH = mapContainerRef.current?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 844);
    const initialCenter = hasCoords ? [Number(activeLng), Number(activeLat)] : [12, 24];
    const initialZoom = computeMapLibreGlobeZoom(cW, cH, 24);
    const topPad = Math.min(24, getUnifiedGlobeTopPaddingPx(cW, cH));

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      attributionControl: false,
      projection: { type: 'globe' },
      style: {
        version: 8,
        sources: {
          'esri-world-imagery': {
            type: 'raster',
            tiles: [
              'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
            ],
            tileSize: 256,
            maxzoom: 18,
            attribution: '© Esri, Maxar, Earthstar Geographics',
          },
          'esri-reference-labels': {
            type: 'raster',
            tiles: [
              'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
            ],
            tileSize: 256,
            maxzoom: 16,
          },
        },
        layers: [
          {
            id: 'meteo-satellite-hd-layer',
            type: 'raster',
            source: 'esri-world-imagery',
            minzoom: 0,
            maxzoom: 19,
          },
          {
            id: 'meteo-labels-layer',
            type: 'raster',
            source: 'esri-reference-labels',
            minzoom: 0,
            maxzoom: 19,
            paint: { 'raster-opacity': 0.92 },
          },
        ],
      },
      center: initialCenter,
      zoom: initialZoom,
      pitch: 0,
      bearing: 0,
      minZoom: 1.2,
      maxZoom: 18,
      doubleClickZoom: true,
      scrollZoom: true,
      touchZoomRotate: true,
      dragPan: true,
      antialias: true,
      padding: { top: topPad, bottom: 0, left: 0, right: 0 },
    });

    map.on('style.load', () => {
      try {
        if (typeof map.setProjection === 'function') {
          map.setProjection({ type: 'globe' });
        }
        if (typeof map.setSky === 'function') {
          map.setSky({
            'sky-color': '#020617',
            'horizon-color': '#0f2942',
            'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.85, 4, 0.45, 7, 0],
          });
        }
        if (typeof map.setPadding === 'function') {
          const w = mapContainerRef.current?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 390);
          const h = mapContainerRef.current?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 844);
          map.setPadding({ top: Math.min(24, getUnifiedGlobeTopPaddingPx(w, h)), bottom: 0, left: 0, right: 0 });
        }
      } catch {
        // Fallback silenzioso su browser/versioni WebGL limitate
      }
    });

    if (typeof map.setPadding === 'function') {
      map.setPadding({ top: topPad, bottom: 0, left: 0, right: 0 });
    }

    mapRef.current = map;

    map.on('error', (evt) => {
      const msg = evt?.error?.message || '';
      if (msg) {
        console.warn('[MeteoMapView] Tile/Style warning:', msg);
      }
    });

    map.on('click', (e) => {
      const { lng, lat } = e.lngLat || {};
      if (!isValidCoord(lat, lng)) return;
      // Non aprire la scheda meteo se l'utente ha toccato un cluster o un PIN
      const clusterHits = map.getLayer('meteo-pins-clusters')
        ? map.queryRenderedFeatures(e.point, { layers: ['meteo-pins-clusters'] })
        : [];
      if (clusterHits && clusterHits.length > 0) return;

      const pinHits = map.getLayer('meteo-pins-unclustered')
        ? map.queryRenderedFeatures(e.point, { layers: ['meteo-pins-unclustered'] })
        : [];
      if (pinHits && pinHits.length > 0) return;

      setIgnoreInitialPlace(false);
      setActiveSection('globe');
      setClickedCoords({ lat, lng });
      setDrillCity({
        name: `${lat.toFixed(2)}, ${lng.toFixed(2)}`,
        lat,
        lng,
      });
      setSheetState('compact');
      // Avvicina solo se l'utente è molto lontano sul globo; se è già vicino mantiene il suo livello così resta libero di allontanarsi
      if (map.getZoom() < 3.4) {
        flyToTarget({ lng, lat, zoom: 5.5, bottomPad: 120, duration: 700 });
      }
    });

    const markUserInteraction = (evt) => {
      if (evt?.originalEvent) {
        userInteractedOverviewRef.current = true;
      }
    };

    const updateMetricScale = () => {
      const m = mapRef.current;
      const el = mapContainerRef.current;
      if (!m || !el) return;
      try {
        const cx = el.clientWidth / 2;
        const cy = el.clientHeight / 2;
        const samplePx = 80;
        const p1 = m.unproject([cx - samplePx / 2, cy]);
        const p2 = m.unproject([cx + samplePx / 2, cy]);
        if (!p1 || !p2) return;
        const R = 6371000;
        const toRad = (d) => (d * Math.PI) / 180;
        const dLat = toRad(p2.lat - p1.lat);
        const dLng = toRad(p2.lng - p1.lng);
        const a =
          Math.sin(dLat / 2) ** 2 +
          Math.cos(toRad(p1.lat)) * Math.cos(toRad(p2.lat)) * Math.sin(dLng / 2) ** 2;
        const rawMeters = 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
        if (!Number.isFinite(rawMeters) || rawMeters <= 0) return;
        const steps = [
          20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000,
          1000000, 2000000, 5000000,
        ];
        const targetMeters = steps.find((s) => (s / rawMeters) * samplePx >= 48) || steps[steps.length - 1];
        const widthPx = Math.round(Math.min(120, Math.max(40, (targetMeters / rawMeters) * samplePx)));
        const label = targetMeters >= 1000 ? `${targetMeters / 1000} km` : `${targetMeters} m`;
        setScaleMetric((prev) => (prev.label === label && Math.abs(prev.widthPx - widthPx) < 2 ? prev : { label, widthPx }));
      } catch {
        // ignore transient projection updates
      }
    };

    const syncViewportInfo = () => {
      const m = mapRef.current;
      if (!m) return;
      try {
        const b = m.getBounds();
        const c = m.getCenter();
        if (!b || !c) return;
        setViewportInfo({
          zoom: Number(m.getZoom().toFixed(2)),
          centerLat: Number(c.lat.toFixed(4)),
          centerLng: Number(c.lng.toFixed(4)),
          north: Number(b.getNorth().toFixed(3)),
          south: Number(b.getSouth().toFixed(3)),
          east: Number(b.getEast().toFixed(3)),
          west: Number(b.getWest().toFixed(3)),
        });
      } catch {
        // ignore
      }
    };

    const scheduleViewportSync = () => {
      updateMetricScale();
      if (moveDebounceRef.current) clearTimeout(moveDebounceRef.current);
      moveDebounceRef.current = setTimeout(syncViewportInfo, 320);
    };

    map.on('dragstart', markUserInteraction);
    map.on('zoomstart', markUserInteraction);
    // NON modificare il padding durante il gesto di zoom: lasciamo pinch/rotella liberi e fluidi al 100%
    map.on('zoom', updateMetricScale);
    map.on('moveend', scheduleViewportSync);
    map.once('load', () => {
      updateMetricScale();
      syncViewportInfo();
    });

    const resizeObserver = new ResizeObserver(() => {
      if (!mapRef.current || !mapContainerRef.current) return;
      mapRef.current.resize();
      updateMetricScale();
      if (!hasCoords && !userInteractedOverviewRef.current && mapRef.current.getZoom() < 2.2) {
        const w = mapContainerRef.current.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 390);
        const h = mapContainerRef.current.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 844);
        mapRef.current.jumpTo({
          center: [12, 24],
          zoom: computeMapLibreGlobeZoom(w, h, 24),
          padding: { top: Math.min(24, getUnifiedGlobeTopPaddingPx(w, h)), bottom: 0, left: 0, right: 0 },
        });
      }
    });
    resizeObserver.observe(mapContainerRef.current);

    return () => {
      if (moveDebounceRef.current) clearTimeout(moveDebounceRef.current);
      resizeObserver.disconnect();
      if (focusMarkerRef.current) {
        focusMarkerRef.current.remove();
        focusMarkerRef.current = null;
      }
      if (Array.isArray(overlayMarkersRef.current)) {
        overlayMarkersRef.current.forEach((m) => m.remove());
        overlayMarkersRef.current = [];
      }
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Calcola e carica automaticamente le temperature REALI del luogo visibile sulla cartina (Paese -> Regioni/Città, Città -> Area locale)
  useEffect(() => {
    if (activeSection !== 'globe') return;
    if (viewScale === 'globe') {
      setLocalTempPoints([]);
      setLocalTempsError('');
      lastLocalKeyRef.current = '';
      return;
    }

    const { zoom, north, south, east, west, centerLat, centerLng } = viewportInfo;
    const padLat = Math.max(0.05, (north - south) * 0.08);
    const padLng = Math.max(0.05, Math.abs(east - west) * 0.08);
    const inBounds = (lat, lng) => {
      if (lat > north + padLat || lat < south - padLat) return false;
      if (west <= east) {
        return lng >= west - padLng && lng <= east + padLng;
      }
      // Gestione passaggio sul meridiano ±180° (Pacifico)
      return lng >= west - padLng || lng <= east + padLng;
    };

    const haversineKm = (lat1, lng1, lat2, lng2) => {
      const R = 6371;
      const toRad = (d) => (d * Math.PI) / 180;
      const dLat = toRad(lat2 - lat1);
      const dLng = toRad(lng2 - lng1);
      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
      return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
    };

    let targets = [];
    if (viewScale === 'country') {
      const minSpacingDeg = zoom >= 6.2 ? 0.55 : zoom >= 5.0 ? 0.9 : 1.5;
      const candidates = allCatalogPlaces
        .filter((p) => inBounds(p.lat, p.lng))
        .sort((a, b) => {
          const aMatch = drillCountry?.code && a.countryCode === drillCountry.code ? -1 : 0;
          const bMatch = drillCountry?.code && b.countryCode === drillCountry.code ? -1 : 0;
          if (aMatch !== bMatch) return aMatch - bMatch;
          return haversineKm(centerLat, centerLng, a.lat, a.lng) - haversineKm(centerLat, centerLng, b.lat, b.lng);
        });
      for (const c of candidates) {
        if (targets.length >= 12) break;
        const tooClose = targets.some((t) => haversineKm(t.lat, t.lng, c.lat, c.lng) < minSpacingDeg * 85);
        if (!tooClose) targets.push({ id: c.id, label: c.name, lat: c.lat, lng: c.lng, countryCode: c.countryCode });
      }
      // Se inquadriamo un'area senza capoluoghi nel catalogo, usa 5 punti reali dell'inquadratura
      if (targets.length === 0 && isValidCoord(centerLat, centerLng)) {
        const dLat = Math.max(0.4, (north - south) * 0.24);
        const dLng = Math.max(0.4, Math.abs(east - west) * 0.24);
        targets = [
          { id: 'c_mid', label: 'Centro', lat: centerLat, lng: centerLng },
          { id: 'c_n', label: 'Nord', lat: Math.min(84, centerLat + dLat), lng: centerLng },
          { id: 'c_s', label: 'Sud', lat: Math.max(-84, centerLat - dLat), lng: centerLng },
          { id: 'c_e', label: 'Est', lat: centerLat, lng: centerLng + dLng },
          { id: 'c_w', label: 'Ovest', lat: centerLat, lng: centerLng - dLng },
        ];
      }
    } else {
      // Livello Città / Luogo: centro esatto + punti reali locali visibili nella cartina
      const localLabel = drillCity?.name || drillState?.capital || `${centerLat.toFixed(2)}, ${centerLng.toFixed(2)}`;
      const cLat = isValidCoord(activeLat, activeLng) && inBounds(activeLat, activeLng) ? activeLat : centerLat;
      const cLng = isValidCoord(activeLat, activeLng) && inBounds(activeLat, activeLng) ? activeLng : centerLng;
      targets.push({ id: 'loc_center', label: localLabel, lat: cLat, lng: cLng });

      const nearbyCities = allCatalogPlaces
        .filter((p) => inBounds(p.lat, p.lng) && haversineKm(cLat, cLng, p.lat, p.lng) >= 4)
        .slice(0, 4);
      nearbyCities.forEach((p) => {
        targets.push({ id: p.id, label: p.name, lat: p.lat, lng: p.lng, countryCode: p.countryCode });
      });

      if (targets.length < 3) {
        const spanLat = Math.max(0.03, (north - south) * 0.22);
        const spanLng = Math.max(0.03, Math.abs(east - west) * 0.22);
        const dirs = [
          { id: 'loc_n', dir: 'N', lat: cLat + spanLat, lng: cLng },
          { id: 'loc_s', dir: 'S', lat: cLat - spanLat, lng: cLng },
          { id: 'loc_e', dir: 'E', lat: cLat, lng: cLng + spanLng },
          { id: 'loc_w', dir: 'O', lat: cLat, lng: cLng - spanLng },
        ];
        dirs.forEach((d) => {
          const distKm = haversineKm(cLat, cLng, d.lat, d.lng);
          const distTxt = distKm >= 1 ? `${Math.round(distKm)} km` : `${Math.round(distKm * 1000)} m`;
          targets.push({ id: d.id, label: `${d.dir} · ${distTxt}`, lat: d.lat, lng: d.lng });
        });
      }
    }

    const requestKey = `${viewScale}:${targets
      .map((t) => `${t.id}_${t.lat.toFixed(2)}_${t.lng.toFixed(2)}`)
      .join('|')}`;
    if (requestKey === lastLocalKeyRef.current) return;
    lastLocalKeyRef.current = requestKey;

    const countryLookup = new Map(targets.map((t) => [t.id, t.countryCode || '']));
    let cancelled = false;
    setIsLoadingLocalTemps(true);
    setLocalTempsError('');
    getBatchRealtimeWeather(targets)
      .then((items) => {
        if (cancelled) return;
        if (Array.isArray(items) && items.length > 0) {
          setLocalTempPoints(
            items.map((it) => ({ ...it, countryCode: countryLookup.get(it.id) || '' }))
          );
        } else {
          setLocalTempsError('Temperature locali non disponibili.');
        }
      })
      .catch(() => {
        if (!cancelled) setLocalTempsError('Temperature locali non disponibili.');
      })
      .finally(() => {
        if (!cancelled) setIsLoadingLocalTemps(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeSection, viewScale, viewportInfo, activeLat, activeLng, drillCountry?.code, drillCity?.name, drillState?.capital, allCatalogPlaces]);

  // Nome del Paese realmente visibile nella cartina (evita di scrivere "Italia" se l'utente si è spostato altrove)
  const visibleCountryName = useMemo(() => {
    if (viewScale !== 'country') return '';
    const counts = new Map();
    localTempPoints.forEach((pt) => {
      if (!pt.countryCode) return;
      counts.set(pt.countryCode, (counts.get(pt.countryCode) || 0) + 1);
    });
    let bestCode = '';
    let bestCount = 0;
    counts.forEach((cnt, code) => {
      if (cnt > bestCount) {
        bestCount = cnt;
        bestCode = code;
      }
    });
    if (bestCode) {
      const found = WORLD_COUNTRIES.find((c) => c.code === bestCode);
      if (found) return `${found.flag ? `${found.flag} ` : ''}${found.name}`;
    }
    return drillCountry?.name || '';
  }, [viewScale, localTempPoints, drillCountry?.name]);

  // Overlay Radar Globale (RainViewer) + DWD Open Data WMS sopra il globo satellitare HD
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const applyRadarTile = () => {
      try {
        if (typeof map.isStyleLoaded === 'function' && !map.isStyleLoaded()) return;
        const sourceId = 'meteo-dwd-radar';
        const layerId = 'meteo-dwd-radar-layer';

        const removeExisting = () => {
          if (map.getLayer(layerId)) map.removeLayer(layerId);
          if (map.getSource(sourceId)) map.removeSource(sourceId);
        };

        if (radarMode === 'off') {
          removeExisting();
          return;
        }

        let tileUrl = '';
        let attribution = '';
        let opacity = 0.72;
        let maxzoom = 12;

        if (radarMode === 'global') {
          if (globalRadarFrames.length === 0) {
            removeExisting();
            return;
          }
          const frame = globalRadarFrames[globalRadarIdx] || globalRadarFrames[globalRadarFrames.length - 1];
          tileUrl = buildRainViewerMapLibreTileUrl(
            globalRadarHost || 'https://tilecache.rainviewer.com',
            frame,
            false
          );
          attribution = '© RainViewer Global Radar';
          opacity = 0.78;
          maxzoom = 10;
        } else if (radarMode === 'dwd') {
          if (radarFrames.length === 0) {
            removeExisting();
            return;
          }
          const frame = radarFrames[radarFrameIdx] || radarFrames[radarFrames.length - 1];
          tileUrl = buildRainViewerMapLibreTileUrl(
            radarHost || 'https://maps.dwd.de/geoserver/dwd/wms',
            frame
          );
          attribution = '© DWD Deutscher Wetterdienst Open Data';
          opacity = 0.68;
          maxzoom = 12;
        }

        if (!tileUrl) return;
        removeExisting();

        map.addSource(sourceId, {
          type: 'raster',
          tiles: [tileUrl],
          tileSize: 256,
          maxzoom,
          attribution,
        });
        const beforeLayerId = map.getLayer('meteo-alerts-fill')
          ? 'meteo-alerts-fill'
          : map.getLayer('meteo-pins-clusters')
            ? 'meteo-pins-clusters'
            : map.getLayer('meteo-pins-unclustered')
              ? 'meteo-pins-unclustered'
              : undefined;
        map.addLayer(
          {
            id: layerId,
            type: 'raster',
            source: sourceId,
            paint: { 'raster-opacity': opacity, 'raster-fade-duration': 150 },
          },
          beforeLayerId
        );
        bringPinsToTop(map);
      } catch {
        // ignore transient style reload errors
      }
    };

    if (typeof map.isStyleLoaded === 'function' && !map.isStyleLoaded()) {
      map.once('style.load', applyRadarTile);
      map.once('load', applyRadarTile);
      return () => {
        map.off('style.load', applyRadarTile);
        map.off('load', applyRadarTile);
      };
    }
    applyRadarTile();
  }, [radarMode, radarHost, radarFrames, radarFrameIdx, globalRadarHost, globalRadarFrames, globalRadarIdx]);

  // Poligoni delle allerte meteo ufficiali (MET Norway MetAlerts CAP) - discreti sul globo, nitidi nella pagina Allerte
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const sourceId = 'meteo-alerts-source';
    const fillLayerId = 'meteo-alerts-fill';
    const lineLayerId = 'meteo-alerts-outline';

    const applyAlertsGeoJson = () => {
      try {
        if (typeof map.isStyleLoaded === 'function' && !map.isStyleLoaded()) return;
        if (map.getLayer(lineLayerId)) map.removeLayer(lineLayerId);
        if (map.getLayer(fillLayerId)) map.removeLayer(fillLayerId);
        if (map.getSource(sourceId)) map.removeSource(sourceId);

        const showPolygons = activeSection === 'alerts' || (activeSection === 'globe' && viewScale !== 'globe');
        const alertsList = Array.isArray(metAlertsData?.alerts) ? metAlertsData.alerts : [];
        const features = showPolygons
          ? alertsList
              .filter((a) => a?.geometry && (a.geometry.type === 'Polygon' || a.geometry.type === 'MultiPolygon'))
              .map((a) => {
                const rawColor = String(a.color || '').toLowerCase();
                const hex = rawColor.includes('red') ? '#ef4444' : rawColor.includes('orange') ? '#f97316' : '#eab308';
                return {
                  type: 'Feature',
                  geometry: a.geometry,
                  properties: {
                    id: String(a.id || ''),
                    title: String(a.title || a.eventLabel || a.event || 'Allerta'),
                    hex,
                  },
                };
              })
          : [];

        if (features.length === 0) return;

        map.addSource(sourceId, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features },
        });
        const beforeLayerId = map.getLayer('meteo-pins-clusters')
          ? 'meteo-pins-clusters'
          : map.getLayer('meteo-pins-unclustered')
            ? 'meteo-pins-unclustered'
            : undefined;
        map.addLayer(
          {
            id: fillLayerId,
            type: 'fill',
            source: sourceId,
            paint: {
              'fill-color': ['get', 'hex'],
              'fill-opacity': activeSection === 'alerts' ? 0.34 : 0.14,
            },
          },
          beforeLayerId
        );
        map.addLayer(
          {
            id: lineLayerId,
            type: 'line',
            source: sourceId,
            paint: {
              'line-color': ['get', 'hex'],
              'line-width': activeSection === 'alerts' ? 2.2 : 1.1,
            },
          },
          beforeLayerId
        );
        bringPinsToTop(map);
      } catch {
        // ignore transient style reload errors
      }
    };

    if (typeof map.isStyleLoaded === 'function' && !map.isStyleLoaded()) {
      map.once('style.load', applyAlertsGeoJson);
      map.once('load', applyAlertsGeoJson);
      return () => {
        map.off('style.load', applyAlertsGeoJson);
        map.off('load', applyAlertsGeoJson);
      };
    }
    applyAlertsGeoJson();
  }, [activeSection, viewScale, metAlertsData]);

  // Raggruppa le allerte per STATO con icona meteo specifica (zero triangoli sparsi sul globo!)
  const getAlertEventIcon = (eventStr) => {
    const e = String(eventStr || '').toLowerCase();
    if (e.includes('snow') || e.includes('neve') || e.includes('avalanch')) return '❄️';
    if (e.includes('icing') || e.includes('ghiacc')) return '🧊';
    if (e.includes('gale') || e.includes('wind') || e.includes('vent') || e.includes('burrasc')) return '💨';
    if (e.includes('thunder') || e.includes('lightning') || e.includes('tempor')) return '⛈️';
    if (e.includes('rain') || e.includes('piogg')) return '🌧️';
    if (e.includes('flood') || e.includes('surge') || e.includes('alluv') || e.includes('maregg')) return '🌊';
    if (e.includes('fire') || e.includes('incend')) return '🔥';
    return '⚡';
  };

  const getAlertEventLabelIt = (al) => {
    if (al?.eventLabel) return al.eventLabel;
    const e = String(al?.event || '').toLowerCase();
    if (e.includes('gale')) return 'Burrasca / Vento forte';
    if (e.includes('wind')) return 'Vento forte';
    if (e.includes('icing')) return 'Ghiaccio';
    if (e.includes('snow')) return 'Neve';
    if (e.includes('rain')) return 'Pioggia intensa';
    if (e.includes('thunder')) return 'Temporale';
    if (e.includes('flood')) return 'Alluvione';
    if (e.includes('fire')) return 'Incendio';
    if (e.includes('avalanch')) return 'Valanghe';
    return al?.event || 'Allerta meteo';
  };

  const alertsByCountry = useMemo(() => {
    const alertsList = Array.isArray(metAlertsData?.alerts) ? metAlertsData.alerts : [];
    const groups = new Map();
    const severityRank = (c) => {
      const s = String(c || '').toLowerCase();
      if (s.includes('red')) return 3;
      if (s.includes('orange')) return 2;
      return 1;
    };

    alertsList.forEach((al) => {
      if (!isValidCoord(al?.lat, al?.lng)) return;
      const idStr = String(al.id || '');
      let code = al.countryCode || '';
      let countryName = al.country || '';
      if (!code && idStr.startsWith('2.49.0.1.578')) {
        code = 'NO';
        countryName = 'Norvegia';
      }
      if (!code) {
        code = 'OTHER';
        countryName = al.area ? String(al.area).split(',')[0].slice(0, 18) : 'Zona allerta';
      }
      const countryMeta = WORLD_COUNTRIES.find((c) => c.code === code) || null;
      const key = code;
      if (!groups.has(key)) {
        groups.set(key, {
          code,
          name: countryName || countryMeta?.name || code,
          flag: countryMeta?.flag || '🌐',
          countryRaw: countryMeta,
          maxSeverity: 0,
          latSum: 0,
          lngSum: 0,
          count: 0,
          events: new Map(),
          alerts: [],
        });
      }
      const g = groups.get(key);
      g.maxSeverity = Math.max(g.maxSeverity, severityRank(al.color));
      g.latSum += Number(al.lat);
      g.lngSum += Number(al.lng);
      g.count += 1;
      const evLabel = getAlertEventLabelIt(al);
      g.events.set(evLabel, (g.events.get(evLabel) || 0) + 1);
      g.alerts.push(al);
    });

    return Array.from(groups.values()).map((g) => {
      const sortedEvents = Array.from(g.events.entries()).sort((a, b) => b[1] - a[1]);
      const topEvent = sortedEvents[0]?.[0] || 'Allerta';
      const anchorLat =
        g.countryRaw && isValidCoord(g.countryRaw.lat, g.countryRaw.lng)
          ? Number(g.countryRaw.lat)
          : g.latSum / Math.max(1, g.count);
      const anchorLng =
        g.countryRaw && isValidCoord(g.countryRaw.lat, g.countryRaw.lng)
          ? Number(g.countryRaw.lng)
          : g.lngSum / Math.max(1, g.count);
      return {
        ...g,
        lat: anchorLat,
        lng: anchorLng,
        borderColor: g.maxSeverity === 3 ? '#ef4444' : g.maxSeverity === 2 ? '#f97316' : '#facc15',
        topIcon: getAlertEventIcon(topEvent),
        topEvent,
        eventSummary: sortedEvents.map(([label]) => label).slice(0, 3).join(' · '),
      };
    });
  }, [metAlertsData]);

  // Marker reali sempre visibili sul globo/mappa:
  // - Globo: Paesi/hub mondiali
  // - Paese: regioni e città REALI visibili nell'inquadratura
  // - Città: punto esatto del luogo + punti reali vicini
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (Array.isArray(overlayMarkersRef.current)) {
      overlayMarkersRef.current.forEach((m) => m.remove());
      overlayMarkersRef.current = [];
    }

    const trackedMarkers = [];

    const createBadgeMarker = (lng, lat, label, tempTxt, borderColor, bgColor, onClick) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.style.cssText = `padding:3px 7px;border-radius:12px;background:${bgColor};border:1.5px solid ${borderColor};color:#f8fafc;font-size:11px;font-weight:800;line-height:1.15;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,0.72);cursor:pointer;display:inline-flex;align-items:center;gap:4px;transition:opacity 120ms ease;`;
      if (label) {
        const nameSpan = document.createElement('span');
        nameSpan.textContent = label;
        nameSpan.style.cssText = 'max-width:92px;overflow:hidden;text-overflow:ellipsis;color:#e2e8f0;font-weight:700;font-size:10px;';
        el.appendChild(nameSpan);
      }
      const valSpan = document.createElement('span');
      valSpan.textContent = tempTxt;
      valSpan.style.cssText = 'color:#ffffff;font-weight:900;font-size:11px;';
      el.appendChild(valSpan);
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onClick();
      });
      const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([lng, lat])
        .addTo(map);
      overlayMarkersRef.current.push(marker);
      trackedMarkers.push({ el, lng, lat });
    };

    const borderForBadge = (badgeType) =>
      badgeType === 'snow'
        ? '#67e8f9'
        : badgeType === 'storm'
          ? '#c084fc'
          : badgeType === 'rain'
            ? '#38bdf8'
            : badgeType === 'clear'
              ? '#fbbf24'
              : '#94a3b8';

    const GLOBE_HIDDEN_DUPLICATE_IDS = new Set(['milano', 'palermo']);

    if (activeSection === 'globe') {
      if (viewScale === 'globe') {
        globalHubs.forEach((hub) => {
          if (!isValidCoord(hub.lat, hub.lng)) return;
          if (GLOBE_HIDDEN_DUPLICATE_IDS.has(String(hub.id || '').toLowerCase())) return;
          createBadgeMarker(
            hub.lng,
            hub.lat,
            hub.name,
            `${hub.icon || '🌤️'} ${typeof hub.temp === 'number' ? `${hub.temp}°` : ''}`,
            borderForBadge(hub.badgeType),
            'rgba(6,12,24,0.9)',
            () => {
              setIgnoreInitialPlace(false);
              setClickedCoords(null);
              setDrillCountry(null);
              setDrillState(null);
              setDrillCity({ name: hub.name, lat: hub.lat, lng: hub.lng });
              setSheetState('compact');
              flyToTarget({ lng: hub.lng, lat: hub.lat, zoom: 6.2, bottomPad: 120, duration: 850 });
            }
          );
        });
      } else {
        // Paese o Città: mostra SOLO temperature REALI sulla cartina del luogo inquadrato!
        localTempPoints.forEach((pt) => {
          if (!isValidCoord(pt.lat, pt.lng)) return;
          createBadgeMarker(
            pt.lng,
            pt.lat,
            pt.label,
            `${pt.icon || '🌤️'} ${typeof pt.temp === 'number' ? `${pt.temp}°` : ''}`,
            borderForBadge(pt.badgeType),
            'rgba(5,12,24,0.92)',
            () => {
              setIgnoreInitialPlace(false);
              setClickedCoords({ lat: pt.lat, lng: pt.lng });
              setDrillCity({ name: pt.label, lat: pt.lat, lng: pt.lng });
              setSheetState('compact');
            }
          );
        });
      }
    } else if (activeSection === 'snow') {
      const stations = Array.isArray(snowData?.stations) ? snowData.stations : [];
      stations.forEach((st) => {
        if (!isValidCoord(st.lat, st.lng)) return;
        const border = st.isSnowingNow ? '#22d3ee' : st.isBelowFreezing ? '#93c5fd' : '#64748b';
        const bg = st.isSnowingNow ? 'rgba(8,51,68,0.94)' : 'rgba(15,23,42,0.88)';
        const icon = st.isSnowingNow ? '❄️' : st.isBelowFreezing ? '🥶' : '⛰️';
        createBadgeMarker(
          st.lng,
          st.lat,
          st.name,
          `${icon} ${typeof st.temperature === 'number' ? `${st.temperature}°` : ''}`,
          border,
          bg,
          () => {
            flyToTarget({ lng: st.lng, lat: st.lat, zoom: 8.5, bottomPad: 160, duration: 800 });
          }
        );
      });
    } else if (activeSection === 'sea') {
      const basins = Array.isArray(marineData?.basins) ? marineData.basins : [];
      basins.forEach((b) => {
        if (!isValidCoord(b.lat, b.lng)) return;
        const h = b.waveHeightMeters ?? 0;
        const border = h >= 2.5 ? '#ef4444' : h >= 1.25 ? '#f59e0b' : '#38bdf8';
        createBadgeMarker(
          b.lng,
          b.lat,
          b.name.replace(/^Mar /, ''),
          `🌊 ${typeof b.waveHeightMeters === 'number' ? `${b.waveHeightMeters}m` : 'N/D'}`,
          border,
          'rgba(6,24,44,0.92)',
          () => {
            flyToTarget({ lng: b.lng, lat: b.lat, zoom: 6.5, bottomPad: 160, duration: 800 });
          }
        );
      });
    }

    // Allerte meteo: SUL GLOBO mostra SOLO UNA icona di stato per ciascun Paese interessato (zero triangoli ovunque!).
    // Solo entrando nella sezione Allerte e avvicinando il paese mostra icone specifiche ben distanziate per zona.
    if (activeSection === 'globe' || (activeSection === 'alerts' && viewScale === 'globe')) {
      alertsByCountry.forEach((st) => {
        if (!isValidCoord(st.lat, st.lng)) return;
        createBadgeMarker(
          st.lng,
          st.lat,
          `${st.flag} ${st.name}`,
          `${st.topIcon} ${st.count}`,
          st.borderColor,
          'rgba(24,18,6,0.94)',
          () => {
            setIgnoreInitialPlace(false);
            if (st.countryRaw) setDrillCountry(st.countryRaw);
            setActiveSection('alerts');
            setSheetState('compact');
            flyToTarget({ lng: st.lng, lat: st.lat, zoom: 4.8, bottomPad: 160, duration: 800 });
          }
        );
      });
    } else if (activeSection === 'alerts' && viewScale !== 'globe') {
      const placed = [];
      const minDistDeg = viewScale === 'city' ? 0.6 : 2.6;
      const alertsList = Array.isArray(metAlertsData?.alerts) ? metAlertsData.alerts : [];
      alertsList.forEach((al) => {
        if (!isValidCoord(al.lat, al.lng)) return;
        const tooClose = placed.some((p) => Math.hypot(p.lat - al.lat, p.lng - al.lng) < minDistDeg);
        if (tooClose) return;
        placed.push({ lat: al.lat, lng: al.lng });
        const c = String(al.color || '').toLowerCase();
        const border = c.includes('red') ? '#ef4444' : c.includes('orange') ? '#f97316' : '#facc15';
        const icon = getAlertEventIcon(al.eventLabel || al.event);
        const areaShort = String(al.area || '').split(',')[0].slice(0, 18);
        createBadgeMarker(
          al.lng,
          al.lat,
          areaShort,
          icon,
          border,
          'rgba(24,18,6,0.94)',
          () => {
            setSheetState('compact');
            flyToTarget({ lng: al.lng, lat: al.lat, zoom: 6.2, bottomPad: 160, duration: 800 });
          }
        );
      });
    }

    // Nasconde i badge meteo sul lato nascosto della sfera Globo 3D
    const toUnitVec = (latDeg, lngDeg) => {
      const latR = (latDeg * Math.PI) / 180;
      const lngR = (lngDeg * Math.PI) / 180;
      const cosLat = Math.cos(latR);
      return [cosLat * Math.cos(lngR), cosLat * Math.sin(lngR), Math.sin(latR)];
    };
    const updateMarkerBackfaceVisibility = () => {
      const zoomNow = typeof map.getZoom === 'function' ? map.getZoom() : 2;
      if (zoomNow >= 5.2) {
        for (const item of trackedMarkers) {
          item.el.style.visibility = 'visible';
          item.el.style.opacity = '1';
          item.el.style.pointerEvents = 'auto';
        }
        return;
      }
      const c = typeof map.getCenter === 'function' ? map.getCenter() : null;
      if (!c) return;
      const [cx, cy, cz] = toUnitVec(c.lat, c.lng);
      for (const item of trackedMarkers) {
        const [mx, my, mz] = toUnitVec(item.lat, item.lng);
        const dot = cx * mx + cy * my + cz * mz;
        const visible = dot > 0.08;
        item.el.style.visibility = visible ? 'visible' : 'hidden';
        item.el.style.opacity = visible ? '1' : '0';
        item.el.style.pointerEvents = visible ? 'auto' : 'none';
      }
    };

    updateMarkerBackfaceVisibility();
    map.on('move', updateMarkerBackfaceVisibility);
    return () => {
      map.off('move', updateMarkerBackfaceVisibility);
    };
  }, [activeSection, viewScale, globalHubs, localTempPoints, snowData, marineData, alertsByCountry, metAlertsData]);

  // Segnaposto punto toccato sul globo (evita di sovrapporre un secondo cartello sopra la temperatura locale già visibile!)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (focusMarkerRef.current) {
      focusMarkerRef.current.remove();
      focusMarkerRef.current = null;
    }
    if (!hasCoords || sheetState === 'hidden' || activeSection !== 'globe') return;

    const hasNearbyLocalBadge =
      viewScale !== 'globe' &&
      localTempPoints.some(
        (pt) => isValidCoord(pt.lat, pt.lng) && Math.hypot(pt.lat - activeLat, pt.lng - activeLng) < 0.08
      );

    const el = document.createElement('div');
    el.className = 'pointer-events-none select-none flex flex-col items-center';
    if (!hasNearbyLocalBadge) {
      const badge = document.createElement('div');
      badge.style.cssText =
        'padding:3px 8px;border-radius:999px;background:rgba(2,6,23,0.92);border:1.5px solid #38bdf8;color:#fff;font-size:11px;font-weight:900;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.65);';
      badge.textContent = `${weather?.condition?.icon || '📍'} ${
        typeof weather?.temperature === 'number' ? `${weather.temperature}°C` : '...'
      }`;
      el.appendChild(badge);
    }
    const dot = document.createElement('div');
    dot.style.cssText =
      'width:11px;height:11px;border-radius:999px;background:#38bdf8;border:2.5px solid #fff;margin-top:2px;box-shadow:0 0 10px rgba(56,189,248,0.85);';
    el.appendChild(dot);

    focusMarkerRef.current = new maplibregl.Marker({ element: el, anchor: hasNearbyLocalBadge ? 'center' : 'bottom' })
      .setLngLat([activeLng, activeLat])
      .addTo(map);
  }, [hasCoords, sheetState, activeSection, viewScale, localTempPoints, activeLat, activeLng, weather?.temperature, weather?.condition?.icon]);

  // Layer PIN GeoJSON clusterizzato unificato (cluster: true)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const sourceId = 'meteo-pins-clustered';
    const clusterLayerId = 'meteo-pins-clusters';
    const countLayerId = 'meteo-pins-cluster-count';
    const unclusteredLayerId = 'meteo-pins-unclustered';
    const labelLayerId = 'meteo-pins-labels';

    const cleanupClusterLayers = () => {
      try {
        [labelLayerId, countLayerId, clusterLayerId, unclusteredLayerId].forEach((id) => {
          if (map.getLayer(id)) map.removeLayer(id);
        });
        if (map.getSource(sourceId)) map.removeSource(sourceId);
      } catch {
        // ignore transient style reload errors
      }
    };

    const pinsGeoJson = {
      type: 'FeatureCollection',
      features: pinsEnabled
        ? allPins.map((pin, idx) => ({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [pin.lng, pin.lat] },
            properties: {
              pinIndex: idx,
              id: String(pin.id),
              kind: pin.kind,
              title: String(pin.title || ''),
              subtitle: String(pin.subtitle || ''),
              color: pin.color || '#00ff66',
              emoji: pin.emoji || '📍',
            },
          }))
        : [],
    };

    const handleClusterClick = (e) => {
      const features = map.queryRenderedFeatures(e.point, { layers: [clusterLayerId] });
      const clusterId = features?.[0]?.properties?.cluster_id;
      const src = map.getSource(sourceId);
      if (clusterId == null || !src || typeof src.getClusterExpansionZoom !== 'function') return;
      src
        .getClusterExpansionZoom(clusterId)
        .then((zoom) => {
          const coords = features[0]?.geometry?.coordinates;
          if (Array.isArray(coords)) {
            map.easeTo({ center: coords, zoom, duration: 450 });
          }
        })
        .catch(() => {});
    };

    const handlePinClick = (e) => {
      const feature = e.features?.[0];
      const pinIndex = Number(feature?.properties?.pinIndex);
      const pin = Number.isFinite(pinIndex) ? allPins[pinIndex] : null;
      if (!pin) return;
      if (pin.kind === 'business' && onSelectBusiness) {
        onSelectBusiness(pin.raw);
      } else if (pin.kind === 'listing' && onSelectListing) {
        onSelectListing(pin.raw);
      } else if (pin.kind === 'user' && onSelectChatUser) {
        onSelectChatUser(pin.raw);
      }
    };

    const applyClusteredPins = () => {
      try {
        if (typeof map.isStyleLoaded === 'function' && !map.isStyleLoaded()) return;
        cleanupClusterLayers();
        if (!pinsEnabled || allPins.length === 0) return;

        map.addSource(sourceId, {
          type: 'geojson',
          data: pinsGeoJson,
          cluster: false,
        });

        map.addLayer({
          id: clusterLayerId,
          type: 'circle',
          source: sourceId,
          filter: ['has', 'point_count'],
          paint: {
            'circle-color': ['step', ['get', 'point_count'], '#0ea5e9', 10, '#22c55e', 30, '#f59e0b'],
            'circle-radius': ['step', ['get', 'point_count'], 16, 10, 20, 30, 24],
            'circle-stroke-width': 2.5,
            'circle-stroke-color': '#ffffff',
          },
        });

        map.addLayer({
          id: countLayerId,
          type: 'symbol',
          source: sourceId,
          filter: ['has', 'point_count'],
          layout: {
            'text-field': ['get', 'point_count_abbreviated'],
            'text-size': 11,
          },
          paint: {
            'text-color': '#020617',
          },
        });

        map.addLayer({
          id: unclusteredLayerId,
          type: 'circle',
          source: sourceId,
          filter: ['!', ['has', 'point_count']],
          paint: {
            'circle-color': ['coalesce', ['get', 'color'], '#00ff66'],
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 6, 5, 8, 9, 10.5, 13, 12.5],
            'circle-stroke-width': 2.5,
            'circle-stroke-color': '#ffffff',
          },
        });

        map.addLayer({
          id: labelLayerId,
          type: 'symbol',
          source: sourceId,
          minzoom: 6.5,
          filter: ['!', ['has', 'point_count']],
          layout: {
            'text-field': ['get', 'title'],
            'text-size': 11,
            'text-offset': [0, 1.3],
            'text-anchor': 'top',
            'text-max-width': 10,
          },
          paint: {
            'text-color': '#ffffff',
            'text-halo-color': 'rgba(2,6,23,0.92)',
            'text-halo-width': 1.5,
          },
        });

        // Assicura che i PIN restino sempre SOPRA radar e zone allerta
        bringPinsToTop(map);

        map.off('click', clusterLayerId, handleClusterClick);
        map.off('click', unclusteredLayerId, handlePinClick);
        map.on('click', clusterLayerId, handleClusterClick);
        map.on('click', unclusteredLayerId, handlePinClick);
      } catch {
        // ignore transient style reload errors
      }
    };

    if (typeof map.isStyleLoaded === 'function' && !map.isStyleLoaded()) {
      map.once('style.load', applyClusteredPins);
      map.once('load', applyClusteredPins);
      return () => {
        map.off('style.load', applyClusteredPins);
        map.off('load', applyClusteredPins);
        map.off('click', clusterLayerId, handleClusterClick);
        map.off('click', unclusteredLayerId, handlePinClick);
      };
    }

    applyClusteredPins();
    return () => {
      map.off('click', clusterLayerId, handleClusterClick);
      map.off('click', unclusteredLayerId, handlePinClick);
    };
  }, [allPins, pinsEnabled, onSelectBusiness, onSelectListing, onSelectChatUser]);

  // Opzioni drill-down rapido sulla parte superiore del globo
  const drillChildren = useMemo(() => {
    if (!drillCountry) {
      return WORLD_COUNTRIES.slice(0, 12)
        .filter((c) => isValidCoord(c.lat, c.lng))
        .map((c) => ({ level: 'country', label: `${c.flag} ${c.name}`, raw: c }));
    }
    if (!drillState) {
      const regions =
        drillCountry.code === 'IT' || drillCountry.name === 'Italia'
          ? ITALIAN_REGIONS
          : drillCountry.regions || [];
      return regions
        .filter((r) => isValidCoord(r.lat, r.lng))
        .slice(0, 14)
        .map((r) => ({ level: 'state', label: r.name, raw: r }));
    }
    if (drillState.capital && isValidCoord(drillState.lat, drillState.lng)) {
      return [{ level: 'city', label: drillState.capital, raw: { ...drillState, name: drillState.capital } }];
    }
    return [];
  }, [drillCountry, drillState]);

  const currentFrame =
    radarMode === 'global'
      ? globalRadarFrames[globalRadarIdx] || null
      : radarFrames[radarFrameIdx] || null;
  const currentRadarTimeLabel = (() => {
    if (!currentFrame) return 'Adesso';
    if (currentFrame.label) return currentFrame.label;
    if (typeof currentFrame.time === 'number') {
      const d = new Date(currentFrame.time * 1000);
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
    return 'Live';
  })();

  const windDeg = typeof weather?.windDirectionDeg === 'number' ? weather.windDirectionDeg : 0;
  const waveDeg = typeof marine?.waveDirectionDeg === 'number' ? marine.waveDirectionDeg : 0;

  // Filtra stazioni neve
  const filteredSnowStations = useMemo(() => {
    const list = Array.isArray(snowData?.stations) ? snowData.stations : [];
    if (snowFilter === 'now') return list.filter((s) => s.isSnowingNow);
    if (snowFilter === 'next24') return list.filter((s) => s.hasSnowForecast24h || s.isSnowingNow);
    if (snowFilter === 'italy') return list.filter((s) => s.countryCode === 'IT');
    return list;
  }, [snowData, snowFilter]);

  // Filtra bacini marini
  const filteredMarineBasins = useMemo(() => {
    const list = Array.isArray(marineData?.basins) ? marineData.basins : [];
    if (marineFilter === 'italy') return list.filter((b) => b.isItaly);
    if (marineFilter === 'rough') return list.filter((b) => (b.waveHeightMeters ?? 0) >= 1.25);
    return list;
  }, [marineData, marineFilter]);

  // Avvisi operativi in diretta calcolati dai dati meteo reali (città globali + neve + mari)
  const liveTelemetryAdvisories = useMemo(() => {
    const out = [];
    globalHubs.forEach((h) => {
      if (h.isStorm) {
        out.push({
          id: `adv_storm_${h.id}`,
          severity: 'high',
          icon: '⛈️',
          title: `Temporale in corso a ${h.name}`,
          detail: `${h.shortLabel}${typeof h.temp === 'number' ? ` · ${h.temp}°C` : ''}`,
          lat: h.lat,
          lng: h.lng,
        });
      } else if (typeof h.windSpeed === 'number' && h.windSpeed >= 40) {
        out.push({
          id: `adv_wind_${h.id}`,
          severity: 'medium',
          icon: '💨',
          title: `Vento forte a ${h.name} (${h.windSpeed} km/h)`,
          detail: `${h.shortLabel}`,
          lat: h.lat,
          lng: h.lng,
        });
      }
    });
    (snowData?.stations || []).forEach((s) => {
      if (s.isSnowingNow) {
        out.push({
          id: `adv_snow_${s.id}`,
          severity: 'medium',
          icon: '❄️',
          title: `Nevicata attiva a ${s.name} (${s.country})`,
          detail: `${typeof s.temperature === 'number' ? `${s.temperature}°C` : ''}${s.snowNext24hMm > 0 ? ` · ${s.snowNext24hMm} mm previsti 24h` : ''}`,
          lat: s.lat,
          lng: s.lng,
        });
      }
    });
    (marineData?.basins || []).forEach((b) => {
      if ((b.waveHeightMeters ?? 0) >= 2.0) {
        out.push({
          id: `adv_sea_${b.id}`,
          severity: (b.waveHeightMeters ?? 0) >= 3.0 ? 'high' : 'medium',
          icon: '🌊',
          title: `${b.name}: onde ${b.waveHeightMeters} m (${b.seaState?.label || 'Mosso'})`,
          detail: b.area,
          lat: b.lat,
          lng: b.lng,
        });
      }
    });
    return out;
  }, [globalHubs, snowData, marineData]);

  const officialAlertsCount = Array.isArray(metAlertsData?.alerts) ? metAlertsData.alerts.length : 0;

  const handleZoomIn = () => {
    const map = mapRef.current;
    if (!map) return;
    try {
      map.stop();
      userInteractedOverviewRef.current = true;
      map.zoomTo(Math.min(18, map.getZoom() + 1.3), { duration: 350 });
    } catch {
      // ignore
    }
  };

  const handleZoomOut = () => {
    const map = mapRef.current;
    if (!map) return;
    try {
      map.stop();
      userInteractedOverviewRef.current = true;
      const fit = getGlobeFitParams(map);
      const nextZoom = map.getZoom() - 1.4;
      if (nextZoom <= fit.zoom + 0.65) {
        flyToGlobe();
      } else {
        map.zoomTo(nextZoom, { duration: 350 });
      }
    } catch {
      // ignore
    }
  };

  const handleSheetTouchStart = (e) => {
    dragStartYRef.current = e.touches?.[0]?.clientY ?? null;
  };
  const handleSheetTouchEnd = (e) => {
    const startY = dragStartYRef.current;
    dragStartYRef.current = null;
    const endY = e.changedTouches?.[0]?.clientY;
    if (startY == null || endY == null) return;
    const dy = endY - startY;
    if (dy < -40) setSheetState('expanded');
    else if (dy > 55) setSheetState((prev) => (prev === 'expanded' ? 'compact' : 'hidden'));
  };

  return (
    <div className="relative w-full h-full bg-black overflow-hidden select-none text-white">
      {/* Unico Globo 3D HD continuo (MapLibre GL projection: 'globe' + Esri World Imagery HD) */}
      <div ref={mapContainerRef} className="absolute inset-0 w-full h-full z-0" />

      {/* Effetti atmosferici reali sulla cartina meteo */}
      <WeatherAtmosphereOverlay weather={sheetState !== 'hidden' ? weather : null} enabled={effectsEnabled} />

      {/* Unico tasto pulito per tornare alla Home (rimossa barra rotante superiore) */}
      <div
        className="absolute left-3 z-30 pointer-events-auto"
        style={{ top: 'max(12px, env(safe-area-inset-top, 12px))' }}
      >
        {typeof onBackToGlobe === 'function' && (
          <button
            type="button"
            id="btn-meteo-back-to-globe"
            onClick={handleBackToGlobe}
            aria-label="Torna alla Home"
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-black/82 hover:bg-zinc-900 border border-white/20 text-white text-xs font-black flex items-center gap-1.5 backdrop-blur-md shadow-xl cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-4 h-4 text-[#00ff66]" aria-hidden="true" />
            <span>Home</span>
          </button>
        )}

        {/* Pannello a comparsa per Cerca luogo e scelta rapida Paesi / Regioni (aperto solo quando si preme Cerca) */}
        {searchOpen && (
          <div
            data-no-swipe="true"
            className="mx-2.5 mt-2 p-3 rounded-2xl bg-[#0b1220]/96 border border-sky-400/45 shadow-2xl space-y-2.5"
          >
            <div className="flex items-center gap-2">
              <form onSubmit={handleSearch} className="relative flex-1 flex items-center">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Scrivi città, regione o Paese..."
                  aria-label="Cerca località meteo"
                  autoFocus
                  className="w-full h-11 pl-9 pr-3 rounded-xl bg-black/85 border border-zinc-600/80 text-sm text-white placeholder:text-zinc-400 focus:outline-none focus:border-sky-400"
                />
                <Search className="w-4 h-4 text-zinc-400 absolute left-3 pointer-events-none" />
              </form>
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                aria-label="Chiudi ricerca"
                className="h-11 w-11 rounded-xl bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {searchResults.length > 0 && (
              <div className="rounded-xl bg-black/90 border border-sky-500/40 overflow-hidden max-h-44 overflow-y-auto">
                {searchResults.map((item, idx) => (
                  <button
                    key={`${item.label}_${idx}`}
                    type="button"
                    onClick={() => selectSearchResult(item)}
                    className="w-full px-3.5 py-2.5 text-left text-sm font-semibold text-zinc-100 hover:bg-sky-500/20 border-b border-zinc-800/80 last:border-b-0 cursor-pointer truncate"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
            {isSearching && (
              <div className="text-xs text-sky-300 px-1">Ricerca località in corso...</div>
            )}

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {drillChildren.map((child, idx) => (
                <button
                  key={`${child.level}_${idx}`}
                  type="button"
                  onClick={() => {
                    setIgnoreInitialPlace(false);
                    setClickedCoords(null);
                    setActiveSection('globe');
                    setSearchOpen(false);
                    if (child.level === 'country') {
                      setDrillCountry(child.raw);
                      setDrillState(null);
                      setDrillCity(null);
                      flyToTarget({ lng: Number(child.raw.lng), lat: Number(child.raw.lat), zoom: 5.5, bottomPad: 120 });
                    } else if (child.level === 'state') {
                      setDrillState(child.raw);
                      setDrillCity(null);
                      flyToTarget({ lng: Number(child.raw.lng), lat: Number(child.raw.lat), zoom: 7.8, bottomPad: 120 });
                    } else {
                      setDrillCity(child.raw);
                      flyToTarget({ lng: Number(child.raw.lng), lat: Number(child.raw.lat), zoom: 9.6, bottomPad: 120 });
                    }
                    setSheetState('compact');
                  }}
                  className="px-3 py-2 rounded-xl bg-white/10 hover:bg-sky-500 hover:text-black text-xs font-bold text-zinc-100 shrink-0 cursor-pointer transition-colors"
                >
                  {child.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Controlli rapidi sempre raggiungibili: Ingrandisci (+), Rimpicciolisci (−) e Torna al Globo */}
      {sheetState !== 'expanded' && (
        <div
          data-no-swipe="true"
          className={`absolute right-2.5 z-20 pointer-events-auto flex flex-col gap-1.5 transition-all duration-200 ${
            sheetState === 'hidden'
              ? 'bottom-20'
              : activeSection === 'globe'
                ? 'bottom-[calc(28vh+10px)]'
                : 'bottom-[calc(42vh+10px)]'
          }`}
        >
          {(viewScale !== 'globe' || activeSection !== 'globe' || viewportInfo.zoom > 2.4) && (
            <button
              type="button"
              id="btn-meteo-reset-globe"
              onClick={flyToGlobe}
              aria-label="Torna alla vista del globo intero"
              title="Torna al globo"
              className="h-10 px-2.5 rounded-xl bg-sky-500 text-black font-black text-xs shadow-lg inline-flex items-center justify-center gap-1 cursor-pointer hover:bg-sky-400"
            >
              <Globe className="w-4 h-4" />
              <span>Globo</span>
            </button>
          )}
          <div className="flex flex-col rounded-xl bg-black/80 border border-white/25 backdrop-blur-md overflow-hidden shadow-lg self-end">
            <button
              type="button"
              id="btn-meteo-zoom-in"
              onClick={handleZoomIn}
              aria-label="Ingrandisci mappa meteo"
              className="w-10 h-10 inline-flex items-center justify-center text-white hover:bg-white/15 border-b border-white/15 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              id="btn-meteo-zoom-out"
              onClick={handleZoomOut}
              aria-label="Rimpicciolisci mappa meteo"
              className="w-10 h-10 inline-flex items-center justify-center text-white hover:bg-white/15 cursor-pointer"
            >
              <Minus className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Scala metrica reale ("il metro") + luogo inquadrato SEMPRE visibili sulla cartina */}
      <div
        data-no-swipe="true"
        className={`absolute left-2.5 z-20 pointer-events-none flex flex-col items-start gap-1.5 transition-all duration-200 ${
          sheetState === 'hidden'
            ? 'bottom-3'
            : sheetState === 'expanded'
              ? 'hidden'
              : activeSection === 'globe'
                ? 'bottom-[calc(28vh+10px)]'
                : 'bottom-[calc(42vh+10px)]'
        }`}
      >
        <div className="px-2.5 py-1 rounded-xl bg-black/80 border border-white/20 backdrop-blur-md text-[11px] font-bold text-white shadow-lg max-w-[68vw] truncate">
          {viewScale === 'globe'
            ? 'Globo · Temperature nel mondo'
            : viewScale === 'country'
              ? `${visibleCountryName ? `${visibleCountryName} · ` : ''}${
                  isLoadingLocalTemps
                    ? 'Caricamento...'
                    : localTempsError
                      ? 'Dati non disponibili'
                      : `${localTempPoints.length} città`
                }`
              : `${drillCity?.name || activeLabel} · ${
                  isLoadingLocalTemps ? 'Caricamento...' : localTempsError ? 'Non disponibile' : 'Area locale'
                }`}
        </div>
        <div
          id="meteo-metric-scale"
          className="px-2 py-1 rounded-lg bg-black/80 border border-white/25 backdrop-blur-md flex flex-col items-start shadow-lg"
        >
          <span className="text-[10px] font-black text-white leading-none mb-1">{scaleMetric.label}</span>
          <div
            className="h-1.5 border-x-2 border-b-2 border-white"
            style={{ width: `${scaleMetric.widthPx}px` }}
          />
        </div>
      </div>

      {/* Piccolo riepilogo live in basso a destra quando nessun pannello è aperto */}
      {sheetState === 'hidden' && (
        <div
          data-no-swipe="true"
          className="absolute right-2.5 bottom-3 z-20 pointer-events-auto flex flex-col items-end gap-1.5"
        >
          <div className="px-3 py-1.5 rounded-xl bg-black/75 border border-sky-400/35 backdrop-blur-md text-[11px] font-semibold text-sky-100 flex items-center gap-2 shadow-lg">
            <span className="w-2 h-2 rounded-full bg-sky-400" />
            <span>
              {radarMode === 'global'
                ? `Piogge live · ${currentRadarTimeLabel}`
                : radarMode === 'dwd'
                  ? `Radar Europa (DWD) · ${currentRadarTimeLabel}`
                  : 'Radar spento'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[10px] font-semibold text-zinc-200 bg-black/70 border border-white/15 rounded-xl px-2.5 py-1 backdrop-blur-md">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#00ff66]" /> PIN ({allPins.length})
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-sky-400" /> Pioggia
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-amber-400" /> Sereno
            </span>
            {alertsByCountry.length > 0 && (
              <span className="inline-flex items-center gap-1 text-yellow-300">
                {alertsByCountry.length === 1
                  ? `${alertsByCountry[0].flag} ${alertsByCountry[0].count}`
                  : `Allerte: ${alertsByCountry.length} Stati`}
              </span>
            )}
          </div>
        </div>
      )}

      {/* UNICO PANNELLO INFERIORE A TUTTA LARGHEZZA: resta compatto su località per mantenere oltre il 70% della cartina visibile */}
      {sheetState !== 'hidden' && (
        <div
          id="meteo-expandable-banner"
          data-no-swipe="true"
          className={`fixed left-0 right-0 bottom-0 z-40 pointer-events-auto transition-all duration-250 ease-out flex flex-col bg-zinc-950/95 backdrop-blur-xl border-t border-sky-500/40 rounded-t-3xl shadow-[0_-12px_40px_rgba(0,0,0,0.85)] ${
            sheetState === 'expanded'
              ? 'h-[78vh] max-h-[760px]'
              : activeSection === 'globe'
                ? 'max-h-[28vh]'
                : 'max-h-[42vh]'
          }`}
        >
          {/* Maniglia verticale (tap o drag per espandere/ridurre) */}
          <div
            onTouchStart={handleSheetTouchStart}
            onTouchEnd={handleSheetTouchEnd}
            onClick={() => setSheetState((prev) => (prev === 'expanded' ? 'compact' : 'expanded'))}
            className="w-full pt-2 pb-1 flex flex-col items-center cursor-pointer shrink-0"
          >
            <div className="w-12 h-1 rounded-full bg-zinc-600" />
          </div>

          {activeSection === 'snow' && (
            <>
              <div className="px-4 pb-2 flex items-center justify-between gap-2 shrink-0 border-b border-zinc-800/80">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Snowflake className="w-6 h-6 text-cyan-300 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-base font-black text-white leading-tight">Neve &amp; Montagna</div>
                    <div className="text-xs text-cyan-200/90 truncate">
                      {isLoadingSnow
                        ? 'Aggiornamento località...'
                        : `${snowData?.summary?.snowingNowCount || 0} con neve ora · ${snowData?.summary?.belowFreezingCount || 0} sottozero`}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setIsLoadingSnow(true);
                      setSnowError('');
                      getSnowOverview(true)
                        .then((d) => {
                          if (d) setSnowData(d);
                          else setSnowError('Dati neve non disponibili al momento.');
                        })
                        .catch(() => setSnowError('Dati neve non disponibili al momento.'))
                        .finally(() => setIsLoadingSnow(false));
                    }}
                    className="p-2 rounded-xl bg-zinc-900 text-zinc-200 hover:text-white cursor-pointer"
                    aria-label="Aggiorna dati neve"
                  >
                    <RefreshCw className={`w-4 h-4 ${isLoadingSnow ? 'animate-spin text-cyan-300' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSheetState((prev) => (prev === 'expanded' ? 'compact' : 'expanded'))}
                    className="p-2 rounded-xl bg-zinc-900 text-sky-300 hover:text-white cursor-pointer"
                    aria-label="Espandi o riduci neve"
                  >
                    {sheetState === 'expanded' ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSheetState('hidden')}
                    className="p-2 rounded-xl bg-zinc-900 text-zinc-300 hover:text-white cursor-pointer"
                    aria-label="Chiudi scheda neve"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                  {[
                    { id: 'all', label: 'Tutte' },
                    { id: 'now', label: `Nevica ora (${snowData?.summary?.snowingNowCount || 0})` },
                    { id: 'next24', label: `In arrivo 24h (${snowData?.summary?.forecast24hCount || 0})` },
                    { id: 'italy', label: 'Italia' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setSnowFilter(f.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 cursor-pointer border ${
                        snowFilter === f.id
                          ? 'bg-cyan-400/20 border-cyan-300 text-cyan-100'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-300'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {filteredSnowStations.length === 0 ? (
                  <div className="p-4 rounded-2xl bg-zinc-900/80 border border-zinc-800 text-sm text-zinc-300 text-center">
                    {isLoadingSnow
                      ? 'Caricamento stazioni di montagna...'
                      : snowError || 'Nessuna località corrispondente al filtro scelto.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {filteredSnowStations.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          flyToTarget({ lng: st.lng, lat: st.lat, zoom: 8.8, bottomPad: 160, duration: 800 });
                          setSheetState('compact');
                        }}
                        className={`p-3 rounded-2xl text-left border cursor-pointer transition-colors ${
                          st.isSnowingNow
                            ? 'bg-cyan-950/60 border-cyan-400/60 hover:bg-cyan-900/60'
                            : 'bg-zinc-900/90 border-zinc-800 hover:border-cyan-500/40'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-black text-white truncate">{st.name}</div>
                            <div className="text-xs text-zinc-400 truncate">
                              {st.region} · {st.country} ({st.elevationM} m)
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-base font-black text-white">
                              {typeof st.temperature === 'number' ? `${st.temperature}°C` : 'N/D'}
                            </div>
                            <div className={`text-[11px] font-bold ${st.isSnowingNow ? 'text-cyan-300' : 'text-zinc-400'}`}>
                              {st.isSnowingNow ? '❄️ Nevica ora' : st.isBelowFreezing ? '🥶 Sottozero' : 'Stabile'}
                            </div>
                          </div>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-300">
                          <span>Ora: {st.precipitationNowMm} mm</span>
                          <span className="text-cyan-200 font-semibold">24h: {st.snowNext24hMm} mm</span>
                          <span>72h: {st.snowNext72hMm} mm</span>
                          {typeof st.windSpeedKmh === 'number' && <span>Vento: {st.windSpeedKmh} km/h</span>}
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                <div className="text-[11px] text-zinc-400 text-center pb-2">
                  Dati reali in diretta (MET Norway). L&apos;altezza del manto al suolo non è fornita da questa fonte.
                </div>
              </div>
            </>
          )}

          {activeSection === 'sea' && (
            <>
              <div className="px-4 pb-2 flex items-center justify-between gap-2 shrink-0 border-b border-zinc-800/80">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Waves className="w-6 h-6 text-sky-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-base font-black text-white leading-tight">Mari &amp; Onde</div>
                    <div className="text-xs text-sky-200/90 truncate">
                      {isLoadingMarine
                        ? 'Aggiornamento mari...'
                        : `${marineData?.summary?.roughCount || 0} mossi/agitati · onda max ${marineData?.summary?.maxWaveMeters ?? 'N/D'} m`}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setIsLoadingMarine(true);
                      setMarineError('');
                      getMarineOverview(true)
                        .then((d) => {
                          if (d) setMarineData(d);
                          else setMarineError('Dati mare non disponibili al momento.');
                        })
                        .catch(() => setMarineError('Dati mare non disponibili al momento.'))
                        .finally(() => setIsLoadingMarine(false));
                    }}
                    className="p-2 rounded-xl bg-zinc-900 text-zinc-200 hover:text-white cursor-pointer"
                    aria-label="Aggiorna dati mari"
                  >
                    <RefreshCw className={`w-4 h-4 ${isLoadingMarine ? 'animate-spin text-sky-400' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSheetState((prev) => (prev === 'expanded' ? 'compact' : 'expanded'))}
                    className="p-2 rounded-xl bg-zinc-900 text-sky-300 hover:text-white cursor-pointer"
                    aria-label="Espandi o riduci mari"
                  >
                    {sheetState === 'expanded' ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSheetState('hidden')}
                    className="p-2 rounded-xl bg-zinc-900 text-zinc-300 hover:text-white cursor-pointer"
                    aria-label="Chiudi scheda mari"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                  {[
                    { id: 'all', label: 'Tutti i mari' },
                    { id: 'italy', label: 'Mari italiani' },
                    { id: 'rough', label: `Mossi/Agitati (${marineData?.summary?.roughCount || 0})` },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setMarineFilter(f.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 cursor-pointer border ${
                        marineFilter === f.id
                          ? 'bg-sky-500/20 border-sky-400 text-sky-100'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-300'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {filteredMarineBasins.length === 0 ? (
                  <div className="p-4 rounded-2xl bg-zinc-900/80 border border-zinc-800 text-sm text-zinc-300 text-center">
                    {isLoadingMarine
                      ? 'Caricamento bollettino mari...'
                      : marineError || 'Nessun mare corrispondente al filtro scelto.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {filteredMarineBasins.map((b) => {
                      const h = b.waveHeightMeters ?? 0;
                      const badgeStyle =
                        h >= 2.5
                          ? 'bg-red-500/20 border-red-400/60 text-red-200'
                          : h >= 1.25
                            ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                            : 'bg-sky-500/20 border-sky-400/50 text-sky-200';
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => {
                            flyToTarget({ lng: b.lng, lat: b.lat, zoom: 6.6, bottomPad: 160, duration: 800 });
                            setSheetState('compact');
                          }}
                          className="p-3 rounded-2xl text-left bg-zinc-900/90 border border-zinc-800 hover:border-sky-400/50 cursor-pointer transition-colors"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-sm font-black text-white truncate">{b.name}</div>
                              <div className="text-xs text-zinc-400 truncate">{b.area}</div>
                            </div>
                            <span className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold shrink-0 ${badgeStyle}`}>
                              {b.seaState?.label || 'N/D'}
                            </span>
                          </div>
                          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-200">
                            <span className="font-black text-white">
                              Onde: {typeof b.waveHeightMeters === 'number' ? `${b.waveHeightMeters} m` : 'N/D'}
                            </span>
                            {typeof b.seaWaterTemperature === 'number' && (
                              <span className="text-sky-300 font-semibold">Acqua: {b.seaWaterTemperature}°C</span>
                            )}
                            {typeof b.wavePeriodSec === 'number' && <span>Periodo: {b.wavePeriodSec} s</span>}
                            {typeof b.waveDirectionDeg === 'number' && (
                              <span>Da: {getWindDirectionLabel(b.waveDirectionDeg)}</span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="text-[11px] text-zinc-400 text-center pb-2">
                  Dati reali in diretta: MET Norway Oceanforecast e Open-Meteo Marine.
                </div>
              </div>
            </>
          )}

          {activeSection === 'alerts' && (
            <>
              <div className="px-4 pb-2 flex items-center justify-between gap-2 shrink-0 border-b border-zinc-800/80">
                <div className="flex items-center gap-2.5 min-w-0">
                  <AlertTriangle className="w-6 h-6 text-amber-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-base font-black text-white leading-tight">Allerte Meteo</div>
                    <div className="text-xs text-amber-200/90 truncate">
                      {isLoadingAlerts
                        ? 'Controllo allerte ufficiali...'
                        : `${officialAlertsCount} ufficiali attive · ${liveTelemetryAdvisories.length} avvisi in diretta`}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setIsLoadingAlerts(true);
                      setAlertsError('');
                      fetchGlobalMetAlerts()
                        .then((r) => {
                          if (r?.error) setAlertsError('Servizio allerte momentaneamente non raggiungibile.');
                          if (r) setMetAlertsData(r);
                        })
                        .catch(() => setAlertsError('Servizio allerte momentaneamente non raggiungibile.'))
                        .finally(() => setIsLoadingAlerts(false));
                    }}
                    className="p-2 rounded-xl bg-zinc-900 text-zinc-200 hover:text-white cursor-pointer"
                    aria-label="Aggiorna allerte meteo"
                  >
                    <RefreshCw className={`w-4 h-4 ${isLoadingAlerts ? 'animate-spin text-amber-400' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSheetState((prev) => (prev === 'expanded' ? 'compact' : 'expanded'))}
                    className="p-2 rounded-xl bg-zinc-900 text-sky-300 hover:text-white cursor-pointer"
                    aria-label="Espandi o riduci allerte"
                  >
                    {sheetState === 'expanded' ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSheetState('hidden')}
                    className="p-2 rounded-xl bg-zinc-900 text-zinc-300 hover:text-white cursor-pointer"
                    aria-label="Chiudi scheda allerte"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
                {alertsByCountry.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-black text-amber-300 uppercase">Stati con allerte attive</div>
                    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                      {alertsByCountry.map((st) => (
                        <button
                          key={st.code}
                          type="button"
                          onClick={() => {
                            if (st.countryRaw) setDrillCountry(st.countryRaw);
                            flyToTarget({ lng: st.lng, lat: st.lat, zoom: 4.8, bottomPad: 160, duration: 800 });
                          }}
                          style={{ borderColor: st.borderColor }}
                          className="px-3 py-1.5 rounded-xl bg-zinc-900 border text-xs font-bold text-white shrink-0 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <span>{st.flag}</span>
                          <span>{st.name}</span>
                          <span className="text-amber-300">{st.topIcon} {st.count}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-xs font-black text-amber-300 uppercase">Allerte ufficiali (MET Norway MetAlerts)</div>
                  {officialAlertsCount === 0 ? (
                    <div className="p-3 rounded-2xl bg-zinc-900/80 border border-zinc-800 text-xs text-zinc-300">
                      {isLoadingAlerts
                        ? 'Controllo in corso...'
                        : alertsError || 'Nessuna allerta ufficiale attiva al momento.'}
                    </div>
                  ) : (
                    metAlertsData.alerts.map((al) => {
                      const c = String(al.color || '').toLowerCase();
                      const cardStyle = c.includes('red')
                        ? 'bg-red-950/55 border-red-400/70'
                        : c.includes('orange')
                          ? 'bg-orange-950/55 border-orange-400/70'
                          : 'bg-yellow-950/45 border-yellow-400/60';
                      const lvlLabel = c.includes('red') ? 'Rossa' : c.includes('orange') ? 'Arancione' : 'Gialla';
                      const evIcon = getAlertEventIcon(al.eventLabel || al.event);
                      const evLabel = getAlertEventLabelIt(al);
                      return (
                        <button
                          key={al.id || al.title}
                          type="button"
                          onClick={() => {
                            if (isValidCoord(al.lat, al.lng)) {
                              flyToTarget({ lng: al.lng, lat: al.lat, zoom: 6.2, bottomPad: 160, duration: 800 });
                            }
                          }}
                          className={`w-full p-3 rounded-2xl text-left border cursor-pointer space-y-1 ${cardStyle}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="text-sm font-black text-white">
                              {evIcon} {al.country ? `${al.country} · ` : ''}{evLabel}
                            </div>
                            <span className="px-2 py-0.5 rounded-lg bg-black/50 text-[11px] font-black text-white shrink-0">
                              {lvlLabel}
                            </span>
                          </div>
                          {al.area && <div className="text-xs font-bold text-amber-200">{al.area}</div>}
                          {al.description && (
                            <div className="text-xs text-zinc-200 leading-snug">{al.description}</div>
                          )}
                          {al.instruction && (
                            <div className="text-[11px] text-amber-100/90 leading-snug">Consiglio: {al.instruction}</div>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-black text-sky-300 uppercase">Avvisi dai dati meteo in diretta</div>
                  {liveTelemetryAdvisories.length === 0 ? (
                    <div className="p-3 rounded-2xl bg-zinc-900/80 border border-zinc-800 text-xs text-zinc-300">
                      Nessun fenomeno intenso rilevato in questo momento nelle località monitorate.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {liveTelemetryAdvisories.map((adv) => (
                        <button
                          key={adv.id}
                          type="button"
                          onClick={() => {
                            if (isValidCoord(adv.lat, adv.lng)) {
                              flyToTarget({ lng: adv.lng, lat: adv.lat, zoom: 6.8, bottomPad: 160, duration: 800 });
                            }
                          }}
                          className={`p-3 rounded-2xl text-left border cursor-pointer ${
                            adv.severity === 'high'
                              ? 'bg-red-950/45 border-red-400/50'
                              : 'bg-zinc-900/90 border-amber-400/40'
                          }`}
                        >
                          <div className="text-sm font-black text-white">
                            {adv.icon} {adv.title}
                          </div>
                          <div className="text-xs text-zinc-300 mt-0.5">{adv.detail}</div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {activeSection === 'globe' && (
            <>
          {/* Intestazione meteo reale */}
          <div className="px-4 pb-2 flex items-center justify-between gap-3 shrink-0 border-b border-zinc-800/80">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-2xl shrink-0">{weather?.condition?.icon || '🌍'}</span>
              <div className="min-w-0">
                <div className="flex items-baseline gap-2">
                  <span className="text-lg font-black text-white leading-none">
                    {typeof weather?.temperature === 'number'
                      ? `${weather.temperature}°C`
                      : isLoadingWeather
                      ? '...'
                      : 'N/D'}
                  </span>
                  <span className="text-xs font-bold text-sky-300 truncate">
                    {weather?.condition?.label || (isLoadingWeather ? 'Caricamento MET Norway...' : 'Dati non disponibili')}
                  </span>
                </div>
                <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                  {activeLabel}
                  {hasCoords ? ` · ${activeLat.toFixed(2)}, ${activeLng.toFixed(2)}` : ''}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {hasCoords && (
                <button
                  type="button"
                  onClick={() => {
                    setIsLoadingWeather(true);
                    Promise.all([
                      getRealtimeWeather(activeLat, activeLng),
                      getRealtimeMarineWeather(activeLat, activeLng),
                    ])
                      .then(([w, m]) => {
                        setWeather(w);
                        setMarine(m);
                      })
                      .finally(() => setIsLoadingWeather(false));
                  }}
                  className="p-2 rounded-xl bg-zinc-900 text-zinc-200 hover:text-white cursor-pointer"
                  aria-label="Aggiorna meteo"
                >
                  <RefreshCw className={`w-4 h-4 ${isLoadingWeather ? 'animate-spin text-sky-400' : ''}`} />
                </button>
              )}
              <button
                type="button"
                onClick={() => setSheetState((prev) => (prev === 'expanded' ? 'compact' : 'expanded'))}
                className="p-2 rounded-xl bg-zinc-900 text-sky-300 hover:text-white cursor-pointer"
                aria-label={sheetState === 'expanded' ? 'Riduci scheda meteo' : 'Espandi scheda meteo'}
              >
                {sheetState === 'expanded' ? (
                  <ChevronDown className="w-4 h-4" />
                ) : (
                  <ChevronUp className="w-4 h-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setSheetState('hidden')}
                className="p-2 rounded-xl bg-zinc-900 text-zinc-300 hover:text-white cursor-pointer"
                aria-label="Chiudi scheda meteo e torna al globo"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Contenuto scrollabile completo: breve termine orario, mare, montagna/neve, previsioni estese */}
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 text-xs">
            {/* 4 schede principali immediate */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              <div className="p-2.5 rounded-2xl bg-zinc-900/90 border border-zinc-800 space-y-1">
                <div className="flex items-center gap-1.5 text-[10px] uppercase font-bold text-sky-300">
                  <CloudRain className="w-3.5 h-3.5" />
                  <span>Pioggia</span>
                </div>
                <div className="text-sm font-black text-white">
                  {typeof weather?.rain === 'number' ? `${weather.rain} mm` : '0 mm'}
                  {typeof weather?.precipitationProbability === 'number'
                    ? ` · ${weather.precipitationProbability}%`
                    : ''}
                </div>
                <div className="text-[10px] text-zinc-400">
                  Umidità: {typeof weather?.humidity === 'number' ? `${weather.humidity}%` : 'N/D'}
                  {typeof weather?.cloudCover === 'number' ? ` · Nubi ${weather.cloudCover}%` : ''}
                </div>
              </div>

              <div className="p-2.5 rounded-2xl bg-zinc-900/90 border border-zinc-800 space-y-1">
                <div className="flex items-center gap-1.5 text-[10px] uppercase font-bold text-emerald-300">
                  <Wind className="w-3.5 h-3.5" />
                  <span>Vento</span>
                </div>
                <div className="text-sm font-black text-white flex items-center gap-1.5">
                  <span>{typeof weather?.windSpeed === 'number' ? `${weather.windSpeed} km/h` : 'N/D'}</span>
                  <Compass
                    className="w-3.5 h-3.5 text-emerald-400"
                    style={{ transform: `rotate(${windDeg}deg)` }}
                  />
                </div>
                <div className="text-[10px] text-zinc-400">
                  {weather?.windDirection || 'N/D'}
                  {typeof weather?.pressure === 'number' ? ` · ${weather.pressure} hPa` : ''}
                </div>
              </div>

              <div className="p-2.5 rounded-2xl bg-zinc-900/90 border border-zinc-800 space-y-1">
                <div className="flex items-center gap-1.5 text-[10px] uppercase font-bold text-blue-300">
                  <Waves className="w-3.5 h-3.5" />
                  <span>Mare</span>
                </div>
                <div className="text-sm font-black text-white flex items-center gap-1.5">
                  <span>
                    {marine?.isCoastal && typeof marine.waveHeight === 'number'
                      ? `${marine.waveHeight} m`
                      : 'Entroterra'}
                  </span>
                  {marine?.isCoastal && typeof marine.waveDirectionDeg === 'number' && (
                    <Compass
                      className="w-3.5 h-3.5 text-blue-400"
                      style={{ transform: `rotate(${waveDeg}deg)` }}
                    />
                  )}
                </div>
                <div className="text-[10px] text-zinc-400">
                  {marine?.isCoastal
                    ? `${marine?.seaState?.label || ''}${
                        typeof marine?.seaWaterTemperature === 'number'
                          ? ` · Acqua ${marine.seaWaterTemperature}°C`
                          : ''
                      }`
                    : 'Fuori griglia marina MET Norway'}
                </div>
              </div>

              <div className="p-2.5 rounded-2xl bg-zinc-900/90 border border-zinc-800 space-y-1">
                <div className="flex items-center gap-1.5 text-[10px] uppercase font-bold text-cyan-200">
                  <Snowflake className="w-3.5 h-3.5" />
                  <span>Montagna &amp; Neve</span>
                </div>
                <div className="text-sm font-black text-white flex items-center gap-1">
                  <Mountain className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                  <span>
                    {typeof weather?.snowfall === 'number' && weather.snowfall > 0
                      ? `${weather.snowfall} mm neve`
                      : typeof weather?.temperatureExact === 'number' && weather.temperatureExact <= 1.5
                      ? 'Soglia neve ≤1.5°C'
                      : 'Nessuna neve'}
                  </span>
                </div>
                <div className="text-[10px] text-zinc-400">
                  Zero termico:{' '}
                  {typeof weather?.freezingLevelMeters === 'number'
                    ? `${weather.freezingLevelMeters} m`
                    : 'N/D da MET Norway'}
                </div>
              </div>
            </div>

            {/* Breve termine ora per ora (prossime 24h) */}
            {Array.isArray(weather?.hourlyForecast) && weather.hourlyForecast.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-black text-sky-300">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Breve termine — Ora per ora (24h)</span>
                </div>
                <div className="flex items-stretch gap-2 overflow-x-auto pb-1">
                  {weather.hourlyForecast.slice(0, 24).map((h, i) => (
                    <div
                      key={`${h.fullTime || h.time}_${i}`}
                      className="shrink-0 w-20 p-2 rounded-xl bg-zinc-900/90 border border-zinc-800 text-center space-y-0.5"
                    >
                      <div className="text-[10px] font-bold text-zinc-400">{h.time}</div>
                      <div className="text-base">{h.condition?.icon || '🌤️'}</div>
                      <div className="text-xs font-black text-white">
                        {typeof h.temp === 'number' ? `${h.temp}°` : 'N/D'}
                      </div>
                      <div className="text-[9px] text-sky-300">
                        {typeof h.precipMm === 'number' ? `${h.precipMm}mm` : '0mm'}
                        {typeof h.prob === 'number' ? ` · ${h.prob}%` : ''}
                      </div>
                      <div className="text-[9px] text-emerald-300">
                        {typeof h.windSpeed === 'number' ? `${h.windSpeed} km/h` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Previsioni estese (fino a 10 giorni da MET Norway) */}
            {Array.isArray(weather?.dailyForecast) && weather.dailyForecast.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-black text-sky-300">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Previsioni estese ({weather.dailyForecast.length} giorni · MET Norway)</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                  {weather.dailyForecast.map((day) => (
                    <div
                      key={day.date}
                      className="p-2 rounded-xl bg-zinc-900/90 border border-zinc-800 text-center space-y-0.5"
                    >
                      <div className="text-[10px] font-bold text-zinc-400 truncate">{day.dayName}</div>
                      <div className="text-base">{day.condition?.icon || '🌤️'}</div>
                      <div className="text-xs font-black text-white">
                        {day.maxTemp}° / {day.minTemp}°
                      </div>
                      <div className="text-[9px] text-sky-300">
                        {day.precipSum} mm · {day.maxWind} km/h
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Controllo rapido timeline radar (Globale o DWD) anche dentro la scheda */}
            {activeRadarFrames.length > 1 && (
              <div className="p-2.5 rounded-2xl bg-zinc-900/80 border border-zinc-800 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    if (radarMode === 'off') setRadarMode('global');
                    setRadarPlaying((prev) => !prev);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-sky-500 text-black text-[10px] font-black flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {radarPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  <span>{radarMode === 'dwd' ? 'DWD EU' : 'Radar live'}</span>
                </button>
                <input
                  type="range"
                  min={0}
                  max={activeRadarFrames.length - 1}
                  value={Math.min(activeRadarIdx, activeRadarFrames.length - 1)}
                  onChange={(e) => {
                    if (radarMode === 'off') setRadarMode('global');
                    setRadarPlaying(false);
                    if (radarMode === 'dwd') setRadarFrameIdx(Number(e.target.value));
                    else setGlobalRadarIdx(Number(e.target.value));
                  }}
                  className="flex-1 accent-sky-400 cursor-pointer"
                  aria-label="Timeline radar meteo"
                />
                <span className="text-[10px] font-bold text-sky-300 shrink-0 w-24 text-right truncate">
                  {currentRadarTimeLabel}
                </span>
              </div>
            )}

            <div className="text-[10px] text-zinc-500 text-center pb-2">
              Fonti reali: Esri World Imagery HD · RainViewer · DWD Europa · MET Norway (CC BY 4.0) · Open-Meteo Marine
            </div>
          </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
