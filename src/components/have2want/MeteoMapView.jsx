import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useState, useEffect, useRef, useMemo } from 'react';
import {
  CloudRain,
  Compass,
  Eye,
  EyeOff,
  MapPin,
  Mountain,
  Pause,
  Play,
  Radar,
  RefreshCw,
  Search,
  Snowflake,
  Waves,
  Wind,
  Calendar,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Clock,
  X,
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
} from '@/lib/weatherService';
import {
  collectRainViewerTimelineFrames,
  buildRainViewerMapLibreTileUrl,
} from '@/lib/rainViewerGlobeLayer';
import { isValidCoord, WORLD_COUNTRIES } from '@/lib/worldAtlas';
import { ITALIAN_REGIONS } from '@/data/regions';
import { satelliteEngine } from '@/lib/satelliteModularEngine';

export default function MeteoMapView({
  place = null,
  country = null,
  listings = [],
  businesses = [],
  chatUsers = [],
  weatherEffectsEnabled: controlledEffectsEnabled = undefined,
  onToggleWeatherEffects = undefined,
  onOpenCountrySelector = undefined,
  onSelectListing = undefined,
  onSelectBusiness = undefined,
  onSelectChatUser = undefined,
  onBackToGlobe = undefined,
  onSheetOpenChange = undefined,
}) {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const focusMarkerRef = useRef(null);
  const dragStartYRef = useRef(null);

  const [drillCountry, setDrillCountry] = useState(country || null);
  const [drillState, setDrillState] = useState(null);
  const [drillCity, setDrillCity] = useState(null);
  const [clickedCoords, setClickedCoords] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);

  // Stato barra inferiore: di default NASCOSTA ('hidden') per lasciare solo il Globo 3D HD visibile
  const [sheetState, setSheetState] = useState('hidden'); // 'hidden' | 'compact' | 'expanded'
  const [localEffectsEnabled, setLocalEffectsEnabled] = useState(true);
  const effectsEnabled =
    typeof controlledEffectsEnabled === 'boolean'
      ? controlledEffectsEnabled
      : localEffectsEnabled;

  const [radarEnabled, setRadarEnabled] = useState(true);
  const [radarPlaying, setRadarPlaying] = useState(false);
  const [radarHost, setRadarHost] = useState('https://maps.dwd.de/geoserver/dwd/wms');
  const [radarFrames, setRadarFrames] = useState([]);
  const [radarFrameIdx, setRadarFrameIdx] = useState(0);
  // PIN sempre visibili anche sul globo Meteo (disattivabili dal tasto dedicato)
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
      const anyPinSatActive = Boolean(
        next?.GLOBAL_MARKET_SAT ||
          next?.KM0_SAT ||
          next?.PUBLISH_STORE_SAT ||
          next?.CREATOR_ADS_SAT ||
          next?.PI_CHAT_SAT
      );
      if (!anyPinSatActive) {
        setPinsEnabled(false);
      }
    });
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  const [weather, setWeather] = useState(null);
  const [marine, setMarine] = useState(null);
  const [isLoadingWeather, setIsLoadingWeather] = useState(false);

  // Sincronizza solo il contesto paese/luogo senza aprire automaticamente la barra al primo ingresso
  useEffect(() => {
    setDrillCountry(country || null);
    setDrillState(null);
    setDrillCity(null);
    setClickedCoords(null);
  }, [country?.code, country?.name]);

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

  const initialLat = place?.lat ?? country?.lat ?? null;
  const initialLng = place?.lng ?? country?.lng ?? null;

  const activeLat = clickedCoords?.lat ?? drillCity?.lat ?? drillState?.lat ?? drillCountry?.lat ?? initialLat;
  const activeLng = clickedCoords?.lng ?? drillCity?.lng ?? drillState?.lng ?? drillCountry?.lng ?? initialLng;
  const hasCoords = isValidCoord(activeLat, activeLng);

  const activeLabel =
    drillCity?.name ||
    (clickedCoords
      ? `${clickedCoords.lat.toFixed(2)}, ${clickedCoords.lng.toFixed(2)}`
      : drillState?.name || drillCountry?.name || place?.name || 'Punto selezionato');

  const handleToggleEffects = () => {
    const next = !effectsEnabled;
    if (typeof onToggleWeatherEffects === 'function') {
      onToggleWeatherEffects(next);
    } else {
      setLocalEffectsEnabled(next);
    }
  };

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

  // Fetch timeline frame reali DWD Open Data Radar
  useEffect(() => {
    let cancelled = false;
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
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!radarPlaying || !radarEnabled || radarFrames.length <= 1) return;
    const timer = setInterval(() => {
      setRadarFrameIdx((prev) => (prev + 1) % radarFrames.length);
    }, 1500);
    return () => clearInterval(timer);
  }, [radarPlaying, radarEnabled, radarFrames.length]);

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
    if (mapRef.current) {
      mapRef.current.flyTo({
        center: [resItem.lng, resItem.lat],
        zoom: resItem.kind === 'country' ? 5.2 : 9.8,
        duration: 900,
        essential: true,
      });
    }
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
            paint: { 'raster-opacity': 0.85 },
          },
        ],
      },
      center: hasCoords ? [activeLng, activeLat] : [12, 24],
      zoom: (() => {
        const w = mapContainerRef.current?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 390);
        const h = mapContainerRef.current?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 844);
        return computeMapLibreGlobeZoom(w, h, 24);
      })(),
      pitch: 0,
      bearing: 0,
      minZoom: 0.2,
      maxZoom: 18,
      antialias: true,
      ...(hasCoords
        ? {}
        : {
            padding: {
              top: getUnifiedGlobeTopPaddingPx(
                mapContainerRef.current?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 390),
                mapContainerRef.current?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 844)
              ),
              bottom: 0,
              left: 0,
              right: 0,
            },
          }),
    });

    map.on('style.load', () => {
      try {
        if (typeof map.setProjection === 'function') {
          map.setProjection({ type: 'globe' });
        }
        if (!hasCoords && typeof map.setPadding === 'function') {
          const w = mapContainerRef.current?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 390);
          const h = mapContainerRef.current?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 844);
          map.setPadding({ top: getUnifiedGlobeTopPaddingPx(w, h), bottom: 0, left: 0, right: 0 });
        }
        if (typeof map.setSky === 'function') {
          map.setSky({
            'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 1, 7, 0],
          });
        }
      } catch {
        // Fallback silenzioso su browser/versioni WebGL limitate
      }
    });

    if (!hasCoords && typeof map.setPadding === 'function') {
      const w = mapContainerRef.current?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 390);
      const h = mapContainerRef.current?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 844);
      map.setPadding({ top: getUnifiedGlobeTopPaddingPx(w, h), bottom: 0, left: 0, right: 0 });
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
      // Non aprire la scheda meteo se l'utente ha toccato un cluster
      const clusterHits = map.getLayer('meteo-pins-clusters')
        ? map.queryRenderedFeatures(e.point, { layers: ['meteo-pins-clusters'] })
        : [];
      if (clusterHits && clusterHits.length > 0) return;

      const pinHits = map.getLayer('meteo-pins-unclustered')
        ? map.queryRenderedFeatures(e.point, { layers: ['meteo-pins-unclustered'] })
        : [];
      if (pinHits && pinHits.length > 0) return;

      setClickedCoords({ lat, lng });
      setDrillCity({
        name: `${lat.toFixed(2)}, ${lng.toFixed(2)}`,
        lat,
        lng,
      });
      setSheetState('compact');
    });

    let userInteractedOverview = false;
    const markUserInteraction = (evt) => {
      if (evt?.originalEvent) {
        userInteractedOverview = true;
      }
    };
    map.on('dragstart', markUserInteraction);
    map.on('zoomstart', markUserInteraction);
    map.on('zoom', () => {
      if (mapRef.current && typeof mapRef.current.setPadding === 'function' && mapRef.current.getZoom() >= 2.5) {
        mapRef.current.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
      }
    });

    const resizeObserver = new ResizeObserver(() => {
      if (!mapRef.current || !mapContainerRef.current) return;
      mapRef.current.resize();
      if (!hasCoords && !userInteractedOverview && mapRef.current.getZoom() < 2.5) {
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
      if (focusMarkerRef.current) {
        focusMarkerRef.current.remove();
        focusMarkerRef.current = null;
      }
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // FlyTo dolce quando cambiano le coordinate selezionate (mantenendo lo schermo continuo)
  useEffect(() => {
    if (!mapRef.current) return;
    if (sheetState === 'hidden' && !hasCoords) {
      const el = mapRef.current.getContainer?.();
      const w = el?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 390);
      const h = el?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 844);
      const resetZoom = computeMapLibreGlobeZoom(w, h, 24);
      mapRef.current.flyTo({
        center: [12, 24],
        zoom: resetZoom,
        padding: { top: getUnifiedGlobeTopPaddingPx(w, h), bottom: 0, left: 0, right: 0 },
        duration: 800,
        essential: true,
      });
      return;
    }
    if (!hasCoords) return;
    const targetZoom = clickedCoords ? Math.max(mapRef.current.getZoom(), 6.5) : drillCity ? 10.5 : drillState ? 7.2 : 5.0;
    mapRef.current.flyTo({
      center: [activeLng, activeLat],
      zoom: targetZoom,
      padding: { top: 0, bottom: 0, left: 0, right: 0 },
      duration: 850,
      essential: true,
    });
  }, [activeLat, activeLng, drillCity?.name, drillState?.name, drillCountry?.code]);

  // Overlay Radar DWD Open Data WMS semitrasparente sopra il globo satellitare HD
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const applyRadarTile = () => {
      try {
        if (typeof map.isStyleLoaded === 'function' && !map.isStyleLoaded()) return;
        const sourceId = 'meteo-dwd-radar';
        const layerId = 'meteo-dwd-radar-layer';

        if (!radarEnabled || radarFrames.length === 0) {
          if (map.getLayer(layerId)) map.removeLayer(layerId);
          if (map.getSource(sourceId)) map.removeSource(sourceId);
          return;
        }

        const frame = radarFrames[radarFrameIdx] || radarFrames[radarFrames.length - 1];
        const tileUrl = buildRainViewerMapLibreTileUrl(
          radarHost || 'https://maps.dwd.de/geoserver/dwd/wms',
          frame
        );
        if (!tileUrl) return;

        if (map.getLayer(layerId)) map.removeLayer(layerId);
        if (map.getSource(sourceId)) map.removeSource(sourceId);

        map.addSource(sourceId, {
          type: 'raster',
          tiles: [tileUrl],
          tileSize: 256,
          maxzoom: 12,
          attribution: '© DWD Deutscher Wetterdienst Open Data',
        });
        const beforeLayerId = map.getLayer('meteo-pins-clusters')
          ? 'meteo-pins-clusters'
          : map.getLayer('meteo-pins-unclustered')
            ? 'meteo-pins-unclustered'
            : undefined;
        map.addLayer(
          {
            id: layerId,
            type: 'raster',
            source: sourceId,
            paint: { 'raster-opacity': 0.62 },
          },
          beforeLayerId
        );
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
  }, [radarEnabled, radarHost, radarFrames, radarFrameIdx]);

  // Segnaposto punto toccato sul globo (visibile solo quando il banner è aperto)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (focusMarkerRef.current) {
      focusMarkerRef.current.remove();
      focusMarkerRef.current = null;
    }
    if (!hasCoords || sheetState === 'hidden') return;

    const el = document.createElement('div');
    el.className = 'pointer-events-none select-none flex flex-col items-center';
    const badge = document.createElement('div');
    badge.style.cssText =
      'padding:3px 8px;border-radius:999px;background:rgba(2,6,23,0.92);border:1.5px solid #38bdf8;color:#fff;font-size:11px;font-weight:900;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.65);';
    badge.textContent = `${weather?.condition?.icon || '📍'} ${
      typeof weather?.temperature === 'number' ? `${weather.temperature}°C` : '...'
    }`;
    const dot = document.createElement('div');
    dot.style.cssText =
      'width:10px;height:10px;border-radius:999px;background:#38bdf8;border:2px solid #fff;margin-top:2px;';
    el.appendChild(badge);
    el.appendChild(dot);

    focusMarkerRef.current = new maplibregl.Marker({ element: el, anchor: 'bottom' })
      .setLngLat([activeLng, activeLat])
      .addTo(map);
  }, [hasCoords, sheetState, activeLat, activeLng, weather?.temperature, weather?.condition?.icon]);

  // Layer PIN GeoJSON clusterizzato unificato (cluster: true)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const sourceId = 'meteo-pins-clustered';
    const clusterLayerId = 'meteo-pins-clusters';
    const countLayerId = 'meteo-pins-cluster-count';
    const unclusteredLayerId = 'meteo-pins-unclustered';

    const cleanupClusterLayers = () => {
      try {
        [countLayerId, clusterLayerId, unclusteredLayerId].forEach((id) => {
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
            'circle-radius': ['step', ['get', 'point_count'], 15, 10, 19, 30, 23],
            'circle-stroke-width': 2,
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
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 4.5, 6, 6.0, 12, 8.5],
            'circle-stroke-width': 2.0,
            'circle-stroke-color': '#ffffff',
          },
        });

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

  const currentFrame = radarFrames[radarFrameIdx] || null;
  const windDeg = typeof weather?.windDirectionDeg === 'number' ? weather.windDirectionDeg : 0;
  const waveDeg = typeof marine?.waveDirectionDeg === 'number' ? marine.waveDirectionDeg : 0;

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

      {/* Effetti atmosferici reali sul globo (solo se attivi e con dati meteo caricati) */}
      <WeatherAtmosphereOverlay weather={sheetState !== 'hidden' ? weather : null} enabled={effectsEnabled} />

      {/* Controlli essenziali fluttuanti senza testata duplicata */}
      <div className="absolute top-3 left-2.5 right-2.5 z-30 pointer-events-auto flex flex-col gap-1.5">
        <div className="flex flex-nowrap items-center justify-between gap-1.5 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] font-bold overflow-x-auto no-scrollbar shrink-0 bg-black/55 backdrop-blur-sm">
            {onBackToGlobe && (
              <button
                type="button"
                id="btn-meteo-back-to-globe"
                onClick={onBackToGlobe}
                className="px-2 py-0.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[10px] font-black cursor-pointer shrink-0"
                title="Torna al Globo 3D"
              >
                Globo
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setDrillCountry(null);
                setDrillState(null);
                setDrillCity(null);
                setClickedCoords(null);
                setSheetState('hidden');
              }}
              className="text-sky-300 hover:text-white cursor-pointer shrink-0"
            >
              Mondo
            </button>
            {drillCountry && (
              <>
                <ChevronRight className="w-3 h-3 text-zinc-500 shrink-0" />
                <button
                  type="button"
                  onClick={() => {
                    setDrillState(null);
                    setDrillCity(null);
                    setClickedCoords(null);
                    setSheetState('compact');
                  }}
                  className="text-white hover:text-[#00ff66] cursor-pointer shrink-0"
                >
                  {drillCountry.flag || '🌍'} {drillCountry.name}
                </button>
              </>
            )}
            {drillState && (
              <>
                <ChevronRight className="w-3 h-3 text-zinc-500 shrink-0" />
                <button
                  type="button"
                  onClick={() => {
                    setDrillCity(null);
                    setClickedCoords(null);
                    setSheetState('compact');
                  }}
                  className="text-sky-300 hover:text-white cursor-pointer shrink-0"
                >
                  {drillState.name}
                </button>
              </>
            )}
            {drillCity && (
              <>
                <ChevronRight className="w-3 h-3 text-zinc-500 shrink-0" />
                <span className="text-[#00ff66] shrink-0">{drillCity.name}</span>
              </>
            )}
            {onOpenCountrySelector && (
              <button
                type="button"
                id="btn-meteo-change-country"
                onClick={onOpenCountrySelector}
                className="ml-1 px-2 py-0.5 rounded-lg bg-sky-500/20 text-sky-300 text-[10px] font-black cursor-pointer shrink-0"
              >
                Paese
              </button>
            )}
          </div>

          {/* Controlli radar DWD e PIN */}
          <div className="flex items-center gap-1 bg-black/55 backdrop-blur-sm p-1">
            <button
              type="button"
              id="btn-meteo-toggle-radar"
              onClick={() => setRadarEnabled((prev) => !prev)}
              className={`px-2 py-1 rounded-lg text-[10px] font-black flex items-center gap-1 cursor-pointer ${
                radarEnabled ? 'bg-sky-500 text-black' : 'text-zinc-300'
              }`}
              title="Attiva / disattiva Radar DWD Open Data"
            >
              <Radar className="w-3 h-3" />
              <span>DWD</span>
            </button>

            {radarEnabled && radarFrames.length > 1 && (
              <button
                type="button"
                onClick={() => setRadarPlaying((prev) => !prev)}
                className="px-2 py-1 rounded-lg bg-zinc-900 text-sky-300 text-[10px] font-black flex items-center gap-1 cursor-pointer"
                title="Avvia / ferma animazione radar DWD"
              >
                {radarPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                <span>{currentFrame?.label || `${radarFrameIdx + 1}/${radarFrames.length}`}</span>
              </button>
            )}

            <button
              type="button"
              id="btn-meteo-toggle-pins"
              onClick={() => setPinsEnabled((prev) => !prev)}
              className={`px-2 py-1 rounded-lg text-[10px] font-black flex items-center gap-1 cursor-pointer ${
                pinsEnabled ? 'bg-[#00ff66] text-black' : 'text-zinc-300'
              }`}
            >
              <MapPin className="w-3 h-3" />
              <span>{allPins.length}</span>
            </button>

            <button
              type="button"
              id="btn-meteo-toggle-effects"
              onClick={handleToggleEffects}
              className={`px-2 py-1 rounded-lg text-[10px] font-black flex items-center gap-1 cursor-pointer ${
                effectsEnabled ? 'bg-cyan-500/25 text-cyan-300' : 'text-zinc-400'
              }`}
              title="Effetti atmosferici"
            >
              {effectsEnabled ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
            </button>

          </div>
        </div>

        {/* Barra rapida paesi/regioni + ricerca luogo (sempre sopra il selettore laterale) */}
        <div data-no-swipe="true" className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <form onSubmit={handleSearch} className="relative flex items-center shrink-0">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cerca luogo..."
              aria-label="Cerca località meteo"
              className="w-32 sm:w-44 pl-7 pr-2 py-1 rounded-lg bg-black/85 border border-zinc-700/80 text-[11px] text-white placeholder:text-zinc-400 focus:outline-none focus:border-sky-400"
            />
            <Search className="w-3 h-3 text-zinc-400 absolute left-2 pointer-events-none" />
          </form>

          {drillChildren.map((child, idx) => (
            <button
              key={`${child.level}_${idx}`}
              type="button"
              onClick={() => {
                setClickedCoords(null);
                if (child.level === 'country') {
                  setDrillCountry(child.raw);
                  setDrillState(null);
                  setDrillCity(null);
                } else if (child.level === 'state') {
                  setDrillState(child.raw);
                  setDrillCity(null);
                } else {
                  setDrillCity(child.raw);
                }
                setSheetState('compact');
              }}
              className="px-2.5 py-1 rounded-lg bg-black/80 hover:bg-sky-500 hover:text-black text-[11px] font-bold text-zinc-200 shrink-0 cursor-pointer transition-colors"
            >
              {child.label}
            </button>
          ))}
        </div>

        {searchResults.length > 0 && (
          <div
            data-no-swipe="true"
            className="max-w-xs rounded-xl bg-black/95 border border-sky-500/40 shadow-2xl overflow-hidden"
          >
            {searchResults.map((item, idx) => (
              <button
                key={`${item.label}_${idx}`}
                type="button"
                onClick={() => selectSearchResult(item)}
                className="w-full px-3 py-1.5 text-left text-[11px] font-semibold text-zinc-100 hover:bg-sky-500/20 border-b border-zinc-800/80 last:border-b-0 cursor-pointer truncate"
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
        {isSearching && (
          <div className="text-[10px] text-sky-300 px-2">Ricerca località...</div>
        )}
      </div>

      {/* UNICO BANNER INFERIORE A TUTTA LARGHEZZA: chiuso di default, appare al tocco/ricerca, allungabile in verticale */}
      {sheetState !== 'hidden' && (
        <div
          id="meteo-expandable-banner"
          data-no-swipe="true"
          className={`fixed left-0 right-0 bottom-0 z-40 pointer-events-auto transition-all duration-250 ease-out flex flex-col bg-zinc-950/95 backdrop-blur-xl border-t border-sky-500/40 rounded-t-3xl shadow-[0_-12px_40px_rgba(0,0,0,0.85)] ${
            sheetState === 'expanded' ? 'h-[78vh] max-h-[760px]' : 'max-h-[34vh]'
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

            {/* Controllo rapido timeline radar DWD anche dentro la scheda */}
            {radarFrames.length > 1 && (
              <div className="p-2.5 rounded-2xl bg-zinc-900/80 border border-zinc-800 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setRadarEnabled(true);
                    setRadarPlaying((prev) => !prev);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-sky-500 text-black text-[10px] font-black flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {radarPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  <span>Radar DWD</span>
                </button>
                <input
                  type="range"
                  min={0}
                  max={radarFrames.length - 1}
                  value={radarFrameIdx}
                  onChange={(e) => {
                    setRadarEnabled(true);
                    setRadarPlaying(false);
                    setRadarFrameIdx(Number(e.target.value));
                  }}
                  className="flex-1 accent-sky-400 cursor-pointer"
                  aria-label="Timeline radar DWD"
                />
                <span className="text-[10px] font-bold text-sky-300 shrink-0 w-24 text-right truncate">
                  {currentFrame?.label || `${radarFrameIdx + 1}/${radarFrames.length}`}
                </span>
              </div>
            )}

            <div className="text-[10px] text-zinc-500 text-center pb-2">
              Fonti reali: Esri World Imagery HD · DWD Open Data Radar · MET Norway (CC BY 4.0)
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
