import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  CloudRain,
  CloudSun,
  Compass,
  Eye,
  EyeOff,
  Globe,
  MapPin,
  Mountain,
  Pause,
  Play,
  Radar,
  RefreshCw,
  Snowflake,
  Waves,
  Wind,
  Calendar,
  ChevronDown,
  ChevronUp,
  ChevronRight,
} from 'lucide-react';
import WeatherAtmosphereOverlay from './WeatherAtmosphereOverlay';
import PageHeader from './PageHeader';
import {
  getRealtimeWeather,
  getRealtimeMarineWeather,
  getRainViewerRadarData,
} from '@/lib/weatherService';
import {
  collectRainViewerTimelineFrames,
  buildRainViewerMapLibreTileUrl,
} from '@/lib/rainViewerGlobeLayer';
import { isValidCoord, WORLD_COUNTRIES } from '@/lib/worldAtlas';
import { SPONSORED_BUSINESSES, ITALIAN_REGIONS } from '@/data/regions';

export default function MeteoMapView({
  place = null,
  country = null,
  listings = [],
  businesses = [],
  chatUsers = [],
  weatherEffectsEnabled: controlledEffectsEnabled,
  onToggleWeatherEffects,
  onOpenCountrySelector = null,
  onSelectListing = null,
  onSelectBusiness = null,
  onSelectChatUser = null,
  onBackToGlobe = null,
}) {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const pinMarkersRef = useRef([]);
  const focusMarkerRef = useRef(null);

  // Drill-down gerarchico su cartina radar: mondo -> paese -> stato/regione -> città
  const [drillCountry, setDrillCountry] = useState(country || null);
  const [drillState, setDrillState] = useState(null);
  const [drillCity, setDrillCity] = useState(null);

  useEffect(() => {
    setDrillCountry(country || null);
    setDrillState(null);
    setDrillCity(null);
  }, [country?.code, country?.name]);

  const initialLat =
    typeof drillCity?.lat === 'number' && !Number.isNaN(drillCity.lat)
      ? drillCity.lat
      : typeof drillState?.lat === 'number' && !Number.isNaN(drillState.lat)
      ? drillState.lat
      : typeof place?.lat === 'number' && !Number.isNaN(place.lat)
      ? place.lat
      : typeof drillCountry?.lat === 'number' && !Number.isNaN(drillCountry.lat)
      ? drillCountry.lat
      : null;

  const initialLng =
    typeof drillCity?.lng === 'number' && !Number.isNaN(drillCity.lng)
      ? drillCity.lng
      : typeof drillState?.lng === 'number' && !Number.isNaN(drillState.lng)
      ? drillState.lng
      : typeof place?.lng === 'number' && !Number.isNaN(place.lng)
      ? place.lng
      : typeof drillCountry?.lng === 'number' && !Number.isNaN(drillCountry.lng)
      ? drillCountry.lng
      : null;

  const [clickedCoords, setClickedCoords] = useState(null);
  const activeLat = clickedCoords?.lat ?? initialLat;
  const activeLng = clickedCoords?.lng ?? initialLng;
  const hasCoords = isValidCoord(activeLat, activeLng);

  const [weather, setWeather] = useState(null);
  const [marine, setMarine] = useState(null);
  const [isLoadingWeather, setIsLoadingWeather] = useState(false);
  const [radarHost, setRadarHost] = useState('');
  const [radarFrames, setRadarFrames] = useState([]);
  const [radarFrameIdx, setRadarFrameIdx] = useState(0);
  const [radarPlaying, setRadarPlaying] = useState(true);
  const [radarEnabled, setRadarEnabled] = useState(true);
  const [pinsEnabled, setPinsEnabled] = useState(true);
  const [localEffectsEnabled, setLocalEffectsEnabled] = useState(true);
  const [bottomSheetExpanded, setBottomSheetExpanded] = useState(false);
  const [showForecast14, setShowForecast14] = useState(false);

  const effectsEnabled =
    typeof controlledEffectsEnabled === 'boolean'
      ? controlledEffectsEnabled
      : localEffectsEnabled;

  const handleToggleEffects = () => {
    const nextVal = !effectsEnabled;
    if (typeof onToggleWeatherEffects === 'function') {
      onToggleWeatherEffects(nextVal);
    } else {
      setLocalEffectsEnabled(nextVal);
    }
  };

  useEffect(() => {
    setClickedCoords(null);
  }, [initialLat, initialLng]);

  useEffect(() => {
    if (!hasCoords) {
      setWeather(null);
      setMarine(null);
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
  }, [hasCoords, activeLat, activeLng]);

  useEffect(() => {
    let cancelled = false;
    getRainViewerRadarData()
      .then((data) => {
        if (cancelled || !data) return;
        const timeline = collectRainViewerTimelineFrames(data);
        if (timeline.frames.length > 0) {
          setRadarHost(timeline.host);
          setRadarFrames(timeline.frames);
          setRadarFrameIdx(Math.max(0, timeline.frames.length - 1));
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
    }, 1400);
    return () => clearInterval(timer);
  }, [radarPlaying, radarEnabled, radarFrames.length]);

  const allPins = useMemo(() => {
    const out = [];
    if (Array.isArray(listings)) {
      listings.slice(0, 60).forEach((item, idx) => {
        if (!isValidCoord(item?.lat, item?.lng)) return;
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
    const bizSource =
      Array.isArray(businesses) && businesses.length > 0 ? businesses : SPONSORED_BUSINESSES;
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

    const usersSource = Array.isArray(chatUsers) ? chatUsers : [];
    usersSource
      .filter((u) => u && u.isOnline && u.hasGeoConsent !== false)
      .forEach((u, idx) => {
        if (!isValidCoord(u?.lat, u?.lng)) return;
        out.push({
          kind: 'user',
          id: u.id || `m_u_${idx}`,
          title: u.displayName || u.name || 'Pioneer',
          subtitle: `${u.city || ''} • Online`,
          lat: Number(u.lat),
          lng: Number(u.lng),
          color: u.gender === 'woman' ? '#ec4899' : '#38bdf8',
          emoji: u.gender === 'woman' ? '👩' : '👨',
          raw: u,
        });
      });

    return out;
  }, [listings, businesses, chatUsers]);

  useEffect(() => {
    if (!mapContainerRef.current) return;

    const startZoom = hasCoords ? (drillCity ? 10.5 : drillState ? 7.2 : 5.4) : 2.1;
    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      attributionControl: false,
      style: {
        version: 8,
        sources: {
          'meteo-osm-dark': {
            type: 'raster',
            tiles: [
              'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
            ],
            tileSize: 256,
            maxzoom: 16,
            attribution: '© Esri, Maxar, Earthstar Geographics',
          },
          'meteo-dark-labels': {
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
            id: 'meteo-base-layer',
            type: 'raster',
            source: 'meteo-osm-dark',
            minzoom: 0,
            maxzoom: 20,
          },
          {
            id: 'meteo-labels-layer',
            type: 'raster',
            source: 'meteo-dark-labels',
            minzoom: 0,
            maxzoom: 20,
            paint: { 'raster-opacity': 0.85 },
          },
        ],
      },
      center: hasCoords ? [activeLng, activeLat] : [10, 24],
      zoom: startZoom,
      pitch: 0,
      bearing: 0,
      minZoom: 1.5,
      maxZoom: 18,
      antialias: true,
    });

    mapRef.current = map;

    map.on('click', (e) => {
      const { lng, lat } = e.lngLat || {};
      if (isValidCoord(lat, lng)) {
        setClickedCoords({ lat, lng });
        setDrillCity({
          name: `${lat.toFixed(2)}, ${lng.toFixed(2)}`,
          lat,
          lng,
        });
        setBottomSheetExpanded(true);
      }
    });

    const resizeObserver = new ResizeObserver(() => {
      if (mapRef.current) mapRef.current.resize();
    });
    resizeObserver.observe(mapContainerRef.current);

    return () => {
      resizeObserver.disconnect();
      pinMarkersRef.current.forEach((m) => m.remove());
      pinMarkersRef.current = [];
      if (focusMarkerRef.current) {
        focusMarkerRef.current.remove();
        focusMarkerRef.current = null;
      }
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current) return;
    if (!isValidCoord(initialLat, initialLng)) {
      mapRef.current.flyTo({ center: [10, 24], zoom: 2.1, duration: 800, essential: true });
      return;
    }
    const targetZoom = drillCity ? 10.5 : drillState ? 7.2 : 5.4;
    mapRef.current.flyTo({
      center: [initialLng, initialLat],
      zoom: targetZoom,
      duration: 900,
      essential: true,
    });
  }, [initialLat, initialLng, drillCity, drillState]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const applyRadarTile = () => {
      try {
        if (typeof map.isStyleLoaded === 'function' && !map.isStyleLoaded()) return;
        const sourceId = 'meteo-rainviewer-radar';
        const layerId = 'meteo-rainviewer-radar-layer';

        if (!radarEnabled || radarFrames.length === 0) {
          if (map.getLayer(layerId)) map.removeLayer(layerId);
          if (map.getSource(sourceId)) map.removeSource(sourceId);
          return;
        }

        const frame = radarFrames[radarFrameIdx] || radarFrames[radarFrames.length - 1];
        const tileUrl = buildRainViewerMapLibreTileUrl(radarHost, frame);
        if (!tileUrl) return;

        if (map.getLayer(layerId)) map.removeLayer(layerId);
        if (map.getSource(sourceId)) map.removeSource(sourceId);

        map.addSource(sourceId, {
          type: 'raster',
          tiles: [tileUrl],
          tileSize: 256,
          maxzoom: 12,
        });
        map.addLayer({
          id: layerId,
          type: 'raster',
          source: sourceId,
          paint: { 'raster-opacity': 0.72 },
        });
      } catch {
        // ignore transient style reload errors
      }
    };

    if (typeof map.isStyleLoaded === 'function' && !map.isStyleLoaded()) {
      map.once('load', applyRadarTile);
      return () => map.off('load', applyRadarTile);
    }
    applyRadarTile();
  }, [radarEnabled, radarHost, radarFrames, radarFrameIdx]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (focusMarkerRef.current) {
      focusMarkerRef.current.remove();
      focusMarkerRef.current = null;
    }
    if (!hasCoords) return;

    const el = document.createElement('div');
    el.className = 'pointer-events-none select-none flex flex-col items-center';
    el.innerHTML = `
      <div style="padding:3px 8px;border-radius:999px;background:rgba(2,6,23,0.9);border:1.5px solid #38bdf8;color:#fff;font-size:11px;font-weight:900;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.6);">
        ${weather?.condition?.icon || '🌦️'} ${typeof weather?.temperature === 'number' ? `${weather.temperature}°C` : '...'}
      </div>
      <div style="width:10px;height:10px;border-radius:999px;background:#38bdf8;border:2px solid #fff;margin-top:2px;"></div>
    `;

    focusMarkerRef.current = new maplibregl.Marker({ element: el, anchor: 'bottom' })
      .setLngLat([activeLng, activeLat])
      .addTo(map);
  }, [hasCoords, activeLat, activeLng, weather?.temperature, weather?.condition?.icon]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    pinMarkersRef.current.forEach((m) => m.remove());
    pinMarkersRef.current = [];

    if (!pinsEnabled) return;

    allPins.forEach((pin) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.title = `${pin.title} · ${pin.subtitle}`;
      el.className =
        'cursor-pointer select-none flex items-center justify-center rounded-full shadow-lg transition-transform hover:scale-110';
      el.style.width = '26px';
      el.style.height = '26px';
      el.style.background = pin.kind === 'business' ? '#09090b' : '#022c22';
      el.style.border = `2px solid ${pin.color}`;
      el.style.fontSize = '13px';
      el.textContent = pin.emoji;
      el.onclick = (e) => {
        e.stopPropagation();
        if (pin.kind === 'business' && onSelectBusiness) {
          onSelectBusiness(pin.raw);
        } else if (pin.kind === 'listing' && onSelectListing) {
          onSelectListing(pin.raw);
        } else if (pin.kind === 'user' && onSelectChatUser) {
          onSelectChatUser(pin.raw);
        }
      };

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([pin.lng, pin.lat])
        .addTo(map);
      pinMarkersRef.current.push(marker);
    });
  }, [allPins, pinsEnabled, onSelectBusiness, onSelectListing, onSelectChatUser]);

  // Opzioni drill-down sulla mappa (mondo -> paese -> stato -> città)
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

  const currentFrame = radarFrames[radarFrameIdx];
  const windDeg = weather?.windDirectionDeg ?? 0;

  return (
    <div className="relative w-full h-full bg-slate-950 overflow-hidden select-none text-white">
      {/* Cartina radar MapLibre */}
      <div ref={mapContainerRef} className="absolute inset-0 w-full h-full z-0" />

      {/* Effetti atmosferici reali sulla mappa (controllati da weatherEffectsEnabled) */}
      <WeatherAtmosphereOverlay weather={weather} enabled={effectsEnabled} />

      {/* Header + Breadcrumb drill-down (mondo -> paese -> stato -> città) */}
      <div className="absolute top-14 left-2.5 right-3 z-25 pointer-events-auto flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-black/85 backdrop-blur-md text-[11px] font-bold overflow-x-auto no-scrollbar max-w-full">
            <PageHeader icon={<CloudSun className="w-4 h-4" />} title="Meteo" className="p-0 pr-1" />
            <button
              type="button"
              onClick={() => {
                setDrillCountry(null);
                setDrillState(null);
                setDrillCity(null);
                setClickedCoords(null);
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

          {/* Controlli radar ed effetti sulla mappa */}
          <div className="flex items-center gap-1 bg-black/85 backdrop-blur-md p-1 rounded-xl">
            <button
              type="button"
              id="btn-meteo-toggle-radar"
              onClick={() => setRadarEnabled((prev) => !prev)}
              className={`px-2 py-1 rounded-lg text-[10px] font-black flex items-center gap-1 cursor-pointer ${
                radarEnabled ? 'bg-sky-500 text-black' : 'text-zinc-300'
              }`}
            >
              <Radar className="w-3 h-3" />
              <span>Radar</span>
            </button>

            {radarEnabled && radarFrames.length > 1 && (
              <button
                type="button"
                onClick={() => setRadarPlaying((prev) => !prev)}
                className="px-2 py-1 rounded-lg bg-zinc-900 text-sky-300 text-[10px] font-black flex items-center gap-1 cursor-pointer"
              >
                {radarPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                <span>
                  {currentFrame?.time
                    ? new Date(currentFrame.time * 1000).toLocaleTimeString(undefined, {
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : `${radarFrameIdx + 1}/${radarFrames.length}`}
                </span>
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
              title="Accendi / spegni effetti pioggia, neve e perturbazioni"
            >
              {effectsEnabled ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
            </button>

            {onBackToGlobe && (
              <button
                type="button"
                onClick={onBackToGlobe}
                className="px-2 py-1 rounded-lg bg-zinc-900 text-[#00ff66] text-[10px] font-black cursor-pointer"
                title="Torna al Globo 3D"
              >
                <Globe className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {/* Barra rapida drill-down sulla cartina */}
        {drillChildren.length > 0 && (
          <div
            data-no-swipe="true"
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
          >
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
                }}
                className="px-2.5 py-1 rounded-lg bg-black/80 hover:bg-sky-500 hover:text-black text-[11px] font-bold text-zinc-200 shrink-0 cursor-pointer transition-colors"
              >
                {child.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Sheet Meteo */}
      <div className="absolute bottom-2.5 left-2.5 right-2.5 sm:left-auto sm:right-3 sm:w-[360px] z-25 pointer-events-auto">
        <div className="rounded-2xl bg-black/90 backdrop-blur-xl border border-sky-500/30 shadow-2xl overflow-hidden">
          <div className="px-3 py-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-lg shrink-0">{weather?.condition?.icon || '🌦️'}</span>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-black text-white">
                    {typeof weather?.temperature === 'number'
                      ? `${weather.temperature}°C`
                      : hasCoords
                      ? '...'
                      : 'Tocca cartina'}
                  </span>
                  <span className="text-[11px] font-bold text-sky-300 truncate">
                    {weather?.condition?.label || (isLoadingWeather ? 'Rilevamento...' : 'Radar Meteo')}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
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
                  className="p-1.5 rounded-lg bg-zinc-900 text-zinc-300 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingWeather ? 'animate-spin text-sky-400' : ''}`} />
                </button>
              )}
              <button
                type="button"
                onClick={() => setBottomSheetExpanded((prev) => !prev)}
                className="p-1.5 rounded-lg bg-zinc-900 text-zinc-300 cursor-pointer"
                aria-label="Espandi scheda meteo"
              >
                {bottomSheetExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronUp className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {bottomSheetExpanded && (
            <div className="p-2.5 pt-1 border-t border-zinc-800/80 space-y-2 text-[11px]">
              {!hasCoords ? (
                <div className="text-xs text-zinc-300">
                  Tocca un punto qualsiasi sulla cartina o scegli un Paese sopra.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="p-2 rounded-xl bg-zinc-950/90 flex items-start gap-2">
                      <CloudRain className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="text-[9px] uppercase text-zinc-400">Pioggia</div>
                        <div className="font-black text-white">
                          {weather?.rain ?? 0} mm · {weather?.cloudCover ?? 0}%
                        </div>
                      </div>
                    </div>

                    <div className="p-2 rounded-xl bg-zinc-950/90 flex items-start gap-2">
                      <Snowflake className="w-4 h-4 text-cyan-300 shrink-0 mt-0.5" />
                      <div>
                        <div className="text-[9px] uppercase text-zinc-400">Neve</div>
                        <div className="font-black text-white">
                          {weather?.snowfall ?? 0} cm
                          {typeof weather?.freezingLevelMeters === 'number'
                            ? ` · ${weather.freezingLevelMeters}m`
                            : ''}
                        </div>
                      </div>
                    </div>

                    <div className="p-2 rounded-xl bg-zinc-950/90 flex items-start gap-2">
                      <Wind className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="text-[9px] uppercase text-zinc-400">Vento</div>
                        <div className="font-black text-white flex items-center gap-1">
                          <span>{weather?.windSpeed ?? 0} km/h</span>
                          <Compass
                            className="w-3 h-3 text-emerald-400"
                            style={{ transform: `rotate(${windDeg}deg)` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="p-2 rounded-xl bg-zinc-950/90 flex items-start gap-2">
                      <Waves className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="text-[9px] uppercase text-zinc-400">Mare</div>
                        <div className="font-black text-white truncate">
                          {marine?.isCoastal && typeof marine.waveHeight === 'number'
                            ? `${marine.waveHeight} m`
                            : 'Entroterra'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {Array.isArray(weather?.dailyForecast) && weather.dailyForecast.length > 0 && (
                    <div>
                      <button
                        type="button"
                        onClick={() => setShowForecast14((prev) => !prev)}
                        className="w-full py-1 px-2 rounded-lg bg-zinc-900 text-[10px] font-black text-sky-300 flex items-center justify-between cursor-pointer"
                      >
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          <span>14 Giorni</span>
                        </span>
                        <span>{showForecast14 ? 'Nascondi' : 'Mostra'}</span>
                      </button>

                      {showForecast14 && (
                        <div className="mt-1.5 flex items-center gap-1.5 overflow-x-auto pb-1">
                          {weather.dailyForecast.map((day) => (
                            <div
                              key={day.date}
                              className="shrink-0 w-16 p-1.5 rounded-xl bg-zinc-950 text-center space-y-0.5"
                            >
                              <div className="text-[9px] font-bold text-zinc-400 truncate">
                                {day.dayName}
                              </div>
                              <div className="text-sm">{day.condition?.icon || '🌤️'}</div>
                              <div className="text-[10px] font-black text-white">
                                {day.maxTemp}°/{day.minTemp}°
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
