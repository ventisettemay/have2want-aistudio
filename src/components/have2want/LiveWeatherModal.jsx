import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  Camera,
  CloudRain,
  Compass,
  ExternalLink,
  Globe,
  RefreshCw,
  Snowflake,
  ToggleLeft,
  ToggleRight,
  Waves,
  Wind,
  X,
} from 'lucide-react';
import { WORLD_COUNTRIES, isValidCoord } from '@/lib/worldAtlas';
import {
  getRainViewerRadarData,
  getRealtimeMarineWeather,
  getRealtimeWeather,
} from '@/lib/weatherService';
import { buildRainViewerMapLibreTileUrl } from '@/lib/rainViewerGlobeLayer';
import { fetchNearbyLiveWebcams } from '@/lib/webcamService';

const CARTO_VOYAGER_TILES = [
  'https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
  'https://b.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
  'https://c.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
];

export default function LiveWeatherModal({
  isOpen,
  onClose,
  place,
  country,
  weatherEffectsEnabled = true,
  onToggleWeatherEffects,
  embedded = false,
  onOpenCountrySelector = null,
  onOpenOnMap = null,
}) {
  const initialCountryCode = useMemo(() => {
    if (country?.code) return country.code;
    if (place?.countryCode) return place.countryCode;
    return 'IT';
  }, [country?.code, place?.countryCode]);

  const [selectedCountryCode, setSelectedCountryCode] = useState(initialCountryCode);
  const [selectedRegionName, setSelectedRegionName] = useState('');
  const [layers, setLayers] = useState({
    rain: true,
    snow: true,
    wind: true,
    sea: true,
    cams: true,
  });

  const [stationPoints, setStationPoints] = useState([]);
  const [marinePoints, setMarinePoints] = useState([]);
  const [radarTileUrl, setRadarTileUrl] = useState(null);
  const [webcams, setWebcams] = useState([]);
  const [webcamsConfigured, setWebcamsConfigured] = useState(true);
  const [webcamsMessage, setWebcamsMessage] = useState('');
  const [activeWebcam, setActiveWebcam] = useState(null);
  const [isLoading, setIsLoading] = useState(false);

  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const canvasRef = useRef(null);
  const animFrameRef = useRef(null);
  const camMarkersRef = useRef([]);
  const stationMarkersRef = useRef([]);

  useEffect(() => {
    if (country?.code && country.code !== selectedCountryCode) {
      setSelectedCountryCode(country.code);
      setSelectedRegionName('');
    }
  }, [country?.code]);

  const activeCountry = useMemo(
    () =>
      WORLD_COUNTRIES.find((c) => c.code === selectedCountryCode) ||
      WORLD_COUNTRIES.find((c) => c.code === 'IT') ||
      WORLD_COUNTRIES[0],
    [selectedCountryCode]
  );

  const availableRegions = useMemo(
    () => (Array.isArray(activeCountry?.regions) ? activeCountry.regions : []),
    [activeCountry]
  );

  const activeRegion = useMemo(
    () => availableRegions.find((r) => r.name === selectedRegionName) || null,
    [availableRegions, selectedRegionName]
  );

  const focusCoords = useMemo(() => {
    if (activeRegion && isValidCoord(activeRegion.lat, activeRegion.lng)) {
      return { lat: activeRegion.lat, lng: activeRegion.lng, zoom: 7.4, label: activeRegion.name };
    }
    if (activeCountry && isValidCoord(activeCountry.lat, activeCountry.lng)) {
      return { lat: activeCountry.lat, lng: activeCountry.lng, zoom: 5.1, label: activeCountry.name };
    }
    if (place && isValidCoord(place.lat, place.lng)) {
      return { lat: place.lat, lng: place.lng, zoom: 6.2, label: place.name || 'Zona' };
    }
    return { lat: 41.8902, lng: 12.4922, zoom: 5.2, label: 'Italia' };
  }, [activeCountry, activeRegion, place]);

  // Costruisci i punti campione reali sulla cartina (regioni del Paese o punti cardinali)
  const sampleCoordinates = useMemo(() => {
    if (activeRegion && isValidCoord(activeRegion.lat, activeRegion.lng)) {
      return [
        { name: activeRegion.capital || activeRegion.name, lat: activeRegion.lat, lng: activeRegion.lng },
        { name: `${activeRegion.name} N`, lat: activeRegion.lat + 0.45, lng: activeRegion.lng + 0.2 },
        { name: `${activeRegion.name} S`, lat: activeRegion.lat - 0.45, lng: activeRegion.lng - 0.2 },
        { name: `${activeRegion.name} E`, lat: activeRegion.lat + 0.1, lng: activeRegion.lng + 0.55 },
      ];
    }
    if (availableRegions.length > 0) {
      const step = Math.max(1, Math.floor(availableRegions.length / 6));
      return availableRegions
        .filter((_, idx) => idx % step === 0)
        .slice(0, 6)
        .map((r) => ({ name: r.name, lat: r.lat, lng: r.lng }));
    }
    return [
      { name: activeCountry?.capital || focusCoords.label, lat: focusCoords.lat, lng: focusCoords.lng },
      { name: 'Nord', lat: Math.min(82, focusCoords.lat + 2.1), lng: focusCoords.lng },
      { name: 'Sud', lat: Math.max(-82, focusCoords.lat - 2.1), lng: focusCoords.lng },
      { name: 'Est', lat: focusCoords.lat, lng: focusCoords.lng + 2.4 },
      { name: 'Ovest', lat: focusCoords.lat, lng: focusCoords.lng - 2.4 },
    ];
  }, [activeRegion, availableRegions, activeCountry, focusCoords]);

  const loadWeatherAndCams = async () => {
    setIsLoading(true);
    try {
      const [weatherResults, marineResults, radarPayload, camsRes] = await Promise.all([
        Promise.all(
          sampleCoordinates.map(async (pt) => {
            try {
              const w = await getRealtimeWeather(pt.lat, pt.lng);
              return w ? { ...pt, weather: w } : null;
            } catch {
              return null;
            }
          })
        ),
        Promise.all(
          sampleCoordinates.slice(0, 4).map(async (pt) => {
            try {
              const m = await getRealtimeMarineWeather(pt.lat, pt.lng);
              return m && m.isCoastal ? { ...pt, marine: m } : null;
            } catch {
              return null;
            }
          })
        ),
        getRainViewerRadarData().catch(() => null),
        fetchNearbyLiveWebcams(focusCoords.lat, focusCoords.lng, activeRegion ? 80 : 180).catch(() => ({
          configured: false,
          webcams: [],
          message: 'Servizio webcam non raggiungibile.',
        })),
      ]);

      setStationPoints(weatherResults.filter(Boolean));
      setMarinePoints(marineResults.filter(Boolean));

      if (radarPayload) {
        const latestRadar =
          radarPayload.pastFrames?.[radarPayload.pastFrames.length - 1] ||
          radarPayload.nowcastFrames?.[0];
        if (latestRadar) {
          setRadarTileUrl(buildRainViewerMapLibreTileUrl(radarPayload.host, latestRadar, false));
        }
      }

      setWebcamsConfigured(Boolean(camsRes?.configured));
      setWebcams(Array.isArray(camsRes?.webcams) ? camsRes.webcams : []);
      setWebcamsMessage(camsRes?.message || '');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen || embedded) {
      void loadWeatherAndCams();
    }
  }, [isOpen, embedded, selectedCountryCode, selectedRegionName]);

  // Inizializza cartina MapLibre
  useEffect(() => {
    if ((!isOpen && !embedded) || !mapContainerRef.current) return;

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: {
        version: 8,
        sources: {
          'weather-base': {
            type: 'raster',
            tiles: CARTO_VOYAGER_TILES,
            tileSize: 256,
            maxzoom: 18,
            attribution: '© OpenStreetMap © CARTO',
          },
        },
        layers: [
          {
            id: 'weather-base-layer',
            type: 'raster',
            source: 'weather-base',
            minzoom: 0,
            maxzoom: 18,
          },
        ],
      },
      center: [focusCoords.lng, focusCoords.lat],
      zoom: focusCoords.zoom,
      minZoom: 2,
      maxZoom: 13,
      attributionControl: false,
    });

    mapRef.current = map;

    return () => {
      camMarkersRef.current.forEach((m) => m.remove());
      camMarkersRef.current = [];
      stationMarkersRef.current.forEach((m) => m.remove());
      stationMarkersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, [isOpen, embedded]);

  // Centra cartina quando cambiano Paese o Regione
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.flyTo({
      center: [focusCoords.lng, focusCoords.lat],
      zoom: focusCoords.zoom,
      duration: 950,
    });
  }, [focusCoords.lat, focusCoords.lng, focusCoords.zoom]);

  // Applica strato Radar RainViewer su MapLibre
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !radarTileUrl) return;

    const applyRadar = () => {
      try {
        if (map.getLayer('rainviewer-radar-layer')) {
          map.removeLayer('rainviewer-radar-layer');
        }
        if (map.getSource('rainviewer-radar')) {
          map.removeSource('rainviewer-radar');
        }
        if (!layers.rain) return;
        map.addSource('rainviewer-radar', {
          type: 'raster',
          tiles: [radarTileUrl],
          tileSize: 256,
          maxzoom: 12,
        });
        map.addLayer({
          id: 'rainviewer-radar-layer',
          type: 'raster',
          source: 'rainviewer-radar',
          paint: { 'raster-opacity': 0.65 },
        });
      } catch {}
    };

    if (map.isStyleLoaded()) applyRadar();
    else map.once('load', applyRadar);
  }, [radarTileUrl, layers.rain]);

  // Marker Simboli Meteo (solo icona + nome zona, nessuna temperatura scritta) & Live Cam sulla cartina
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    stationMarkersRef.current.forEach((m) => m.remove());
    stationMarkersRef.current = [];

    stationPoints.forEach((pt) => {
      const cat = pt.weather?.condition?.category || 'clear';
      if (cat === 'snow' && !layers.snow) return;
      if ((cat === 'rain' || cat === 'drizzle' || cat === 'thunderstorm') && !layers.rain) return;

      const el = document.createElement('div');
      el.className = 'flex flex-col items-center pointer-events-none select-none';
      const iconBadge = document.createElement('div');
      iconBadge.className =
        'w-8 h-8 rounded-full bg-zinc-950/85 border border-sky-400/50 shadow-lg flex items-center justify-center text-lg';
      iconBadge.textContent = pt.weather?.condition?.icon || '🌤️';
      const label = document.createElement('span');
      label.className =
        'mt-0.5 px-1.5 py-0.5 rounded bg-black/80 text-[9px] font-bold text-white whitespace-nowrap';
      label.textContent = pt.name;
      el.appendChild(iconBadge);
      el.appendChild(label);

      const marker = new maplibregl.Marker({ element: el }).setLngLat([pt.lng, pt.lat]).addTo(map);
      stationMarkersRef.current.push(marker);
    });

    camMarkersRef.current.forEach((m) => m.remove());
    camMarkersRef.current = [];

    if (layers.cams) {
      webcams.forEach((cam) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className =
          'w-7 h-7 rounded-full bg-emerald-500 text-black border-2 border-white shadow-lg flex items-center justify-center cursor-pointer hover:scale-110 transition-transform';
        btn.title = cam.title || 'Cam Live';
        btn.textContent = '📷';
        btn.onclick = () => setActiveWebcam(cam);

        const marker = new maplibregl.Marker({ element: btn }).setLngLat([cam.lng, cam.lat]).addTo(map);
        camMarkersRef.current.push(marker);
      });
    }
  }, [stationPoints, webcams, layers.snow, layers.rain, layers.cams]);

  // Canvas animato sopra la cartina: neve, pioggia, flussi di vento e onde del mare in movimento
  useEffect(() => {
    if (!isOpen && !embedded) return;
    const canvas = canvasRef.current;
    const map = mapRef.current;
    if (!canvas || !map) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let running = true;
    const windParticles = Array.from({ length: 42 }, (_, i) => ({
      offsetX: ((i * 73) % 100) / 100,
      offsetY: ((i * 37) % 100) / 100,
      phase: (i * 0.4) % (Math.PI * 2),
      speed: 0.004 + (i % 5) * 0.0012,
    }));

    const precipDrops = Array.from({ length: 70 }, (_, i) => ({
      x: ((i * 61) % 100) / 100,
      y: ((i * 29) % 100) / 100,
      drift: ((i % 7) - 3) * 0.35,
      size: 1.5 + (i % 3) * 0.8,
    }));

    const renderFrame = (timeMs) => {
      if (!running) return;
      const rect = canvas.parentElement?.getBoundingClientRect();
      if (rect && (canvas.width !== Math.floor(rect.width) || canvas.height !== Math.floor(rect.height))) {
        canvas.width = Math.max(1, Math.floor(rect.width));
        canvas.height = Math.max(1, Math.floor(rect.height));
      }

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const t = timeMs * 0.001;
      const pointsToDraw =
        stationPoints.length > 0
          ? stationPoints
          : [{ lat: focusCoords.lat, lng: focusCoords.lng, weather: null }];

      // 1. Vento in movimento con frecce e scie direzionali sulle coordinate geografiche
      if (layers.wind) {
        ctx.save();
        pointsToDraw.forEach((pt, idx) => {
          const p = map.project([pt.lng, pt.lat]);
          const windSpeed = Number(pt.weather?.windSpeed || 14);
          const angleRad = (((pt.weather?.windDirectionDeg ?? 45) + 90) * Math.PI) / 180;
          const cos = Math.cos(angleRad);
          const sin = Math.sin(angleRad);

          for (let k = 0; k < 6; k++) {
            const part = windParticles[(idx * 6 + k) % windParticles.length];
            const prog = ((t * (0.45 + windSpeed / 45) + part.phase) % 1);
            const spreadX = (part.offsetX - 0.5) * 160;
            const spreadY = (part.offsetY - 0.5) * 140;
            const sx = p.x + spreadX + cos * (prog - 0.5) * 80;
            const sy = p.y + spreadY + sin * (prog - 0.5) * 80;
            const ex = sx + cos * 24;
            const ey = sy + sin * 24;

            ctx.strokeStyle = `rgba(56, 189, 248, ${Math.sin(prog * Math.PI) * 0.72})`;
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(ex, ey);
            ctx.stroke();
          }
        });
        ctx.restore();
      }

      // 2. Pioggia e Neve animate sopra le zone interessate
      pointsToDraw.forEach((pt, idx) => {
        const cat = pt.weather?.condition?.category;
        const hasSnow = layers.snow && cat === 'snow';
        const hasRain =
          layers.rain && (cat === 'rain' || cat === 'drizzle' || cat === 'thunderstorm');

        if (!hasRain && !hasSnow) return;
        const p = map.project([pt.lng, pt.lat]);
        const radius = 85;

        ctx.save();
        for (let d = 0; d < 18; d++) {
          const drop = precipDrops[(idx * 18 + d) % precipDrops.length];
          const progress = ((t * (hasSnow ? 0.25 : 0.95) + drop.y) % 1);
          const dx = p.x + (drop.x - 0.5) * radius * 2 + (hasSnow ? Math.sin(t * 2 + d) * 8 : progress * 10);
          const dy = p.y - radius * 0.7 + progress * radius * 1.4;

          if (hasSnow) {
            ctx.fillStyle = 'rgba(240, 249, 255, 0.9)';
            ctx.beginPath();
            ctx.arc(dx, dy, drop.size + 0.8, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.strokeStyle = 'rgba(96, 165, 250, 0.85)';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(dx, dy);
            ctx.lineTo(dx + 4, dy + 11);
            ctx.stroke();
          }
        }
        ctx.restore();
      });

      // 3. Onde del mare in movimento lungo le coste rilevate
      if (layers.sea && marinePoints.length > 0) {
        ctx.save();
        marinePoints.forEach((mp, idx) => {
          const p = map.project([mp.lng, mp.lat]);
          const amp = Math.min(7, 2.5 + Number(mp.marine?.waveHeight || 0.8) * 2);
          ctx.strokeStyle = 'rgba(34, 211, 238, 0.8)';
          ctx.lineWidth = 2;
          for (let row = 0; row < 2; row++) {
            const baseY = p.y + row * 9 - 4;
            ctx.beginPath();
            for (let x = -28; x <= 28; x += 4) {
              const waveY = baseY + Math.sin(x * 0.22 + t * 3.2 + idx + row) * amp;
              if (x === -28) ctx.moveTo(p.x + x, waveY);
              else ctx.lineTo(p.x + x, waveY);
            }
            ctx.stroke();
          }
        });
        ctx.restore();
      }

      animFrameRef.current = requestAnimationFrame(renderFrame);
    };

    animFrameRef.current = requestAnimationFrame(renderFrame);
    return () => {
      running = false;
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [isOpen, embedded, stationPoints, marinePoints, layers, focusCoords]);

  if (!isOpen && !embedded) return null;

  return (
    <div
      className={
        embedded
          ? 'w-full h-full flex items-start justify-center p-2 sm:p-4 bg-transparent overflow-y-auto'
          : 'fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md'
      }
    >
      <div
        className={
          embedded
            ? 'relative w-full max-w-4xl bg-zinc-950/95 backdrop-blur-xl border border-sky-500/35 rounded-3xl p-4 sm:p-5 shadow-2xl flex flex-col gap-3 text-white'
            : 'relative w-full max-w-4xl bg-zinc-950 border border-zinc-800 rounded-3xl p-4 sm:p-5 shadow-2xl flex flex-col gap-3 text-white max-h-[92vh] overflow-y-auto'
        }
      >
        {/* Header con selettore 195 Paesi e Regioni */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
          <div className="flex items-center gap-2 flex-wrap">
            <select
              aria-label="Paese Meteo"
              value={selectedCountryCode}
              onChange={(e) => {
                setSelectedCountryCode(e.target.value);
                setSelectedRegionName('');
                setActiveWebcam(null);
              }}
              className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-bold text-white cursor-pointer"
            >
              {WORLD_COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.flag} {c.name}
                </option>
              ))}
            </select>

            {availableRegions.length > 0 && (
              <select
                aria-label="Regione Meteo"
                value={selectedRegionName}
                onChange={(e) => {
                  setSelectedRegionName(e.target.value);
                  setActiveWebcam(null);
                }}
                className="px-3 py-2 rounded-xl bg-zinc-900 border border-sky-500/40 text-xs font-bold text-sky-200 cursor-pointer"
              >
                <option value="">Tutta {activeCountry?.name}</option>
                {availableRegions.map((r) => (
                  <option key={r.name} value={r.name}>
                    {r.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {onOpenCountrySelector && (
              <button
                type="button"
                onClick={onOpenCountrySelector}
                className="px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-bold text-sky-300 cursor-pointer flex items-center gap-1"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>195 Paesi</span>
              </button>
            )}
            {onOpenOnMap && (
              <button
                type="button"
                onClick={onOpenOnMap}
                className="px-2.5 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-xs font-bold text-emerald-300 cursor-pointer flex items-center gap-1"
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Mappa 3D</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadWeatherAndCams()}
              className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
              title="Aggiorna"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-sky-400' : ''}`} />
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Toggle Layer Animati: Pioggia, Neve, Vento, Mare, Cam Live */}
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { key: 'rain', label: 'Pioggia', icon: CloudRain, activeClass: 'bg-sky-500 text-black border-sky-400' },
            { key: 'snow', label: 'Neve', icon: Snowflake, activeClass: 'bg-indigo-400 text-black border-indigo-300' },
            { key: 'wind', label: 'Vento', icon: Wind, activeClass: 'bg-teal-400 text-black border-teal-300' },
            { key: 'sea', label: 'Mare', icon: Waves, activeClass: 'bg-cyan-400 text-black border-cyan-300' },
            { key: 'cams', label: 'Cam Live', icon: Camera, activeClass: 'bg-emerald-400 text-black border-emerald-300' },
          ].map((item) => {
            const Icon = item.icon;
            const active = layers[item.key];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setLayers((prev) => ({ ...prev, [item.key]: !prev[item.key] }))}
                className={`px-2.5 py-1.5 rounded-xl border text-xs font-black flex items-center gap-1.5 cursor-pointer transition-all ${
                  active ? item.activeClass : 'bg-zinc-900 text-zinc-400 border-zinc-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}

          {onToggleWeatherEffects && (
            <button
              type="button"
              onClick={() => onToggleWeatherEffects(!weatherEffectsEnabled)}
              className="ml-auto px-2.5 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-bold text-zinc-300 flex items-center gap-1 cursor-pointer"
            >
              <span>Effetti Globo</span>
              {weatherEffectsEnabled ? (
                <ToggleRight className="w-4 h-4 text-emerald-400" />
              ) : (
                <ToggleLeft className="w-4 h-4 text-zinc-500" />
              )}
            </button>
          )}
        </div>

        {/* Cartina Geografica + Canvas Simboli Animati (Pioggia/Neve/Vento/Mare) */}
        <div className="relative w-full h-[360px] sm:h-[420px] rounded-2xl overflow-hidden border border-zinc-800 bg-slate-950">
          <div ref={mapContainerRef} className="w-full h-full" />
          <canvas
            ref={canvasRef}
            className="absolute inset-0 w-full h-full pointer-events-none z-10"
          />

          <div className="absolute top-3 left-3 z-20 px-2.5 py-1 rounded-xl bg-black/80 border border-zinc-700 text-[11px] font-black text-white pointer-events-none">
            {activeCountry?.flag} {focusCoords.label}
          </div>

          {activeWebcam && (
            <div className="absolute inset-x-3 bottom-3 z-30 rounded-2xl bg-zinc-950/95 border border-emerald-500/50 p-3 flex items-center gap-3 shadow-2xl">
              <img
                src={activeWebcam.previewImageUrl}
                alt={activeWebcam.title}
                className="w-24 h-16 rounded-xl object-cover shrink-0 border border-zinc-700"
              />
              <div className="flex-1 min-w-0">
                <div className="text-xs font-black text-white truncate">{activeWebcam.title}</div>
                <div className="text-[10px] text-emerald-400 truncate">
                  {[activeWebcam.city, activeWebcam.region, activeWebcam.country].filter(Boolean).join(' · ')}
                </div>
                {(activeWebcam.playerUrl || activeWebcam.windyPageUrl) && (
                  <a
                    href={activeWebcam.playerUrl || activeWebcam.windyPageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 mt-1 text-[10px] font-black text-sky-400 hover:underline"
                  >
                    <span>Apri Cam in tempo reale</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <button
                type="button"
                onClick={() => setActiveWebcam(null)}
                className="p-1.5 rounded-lg bg-zinc-900 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {/* Barra Webcam dal Vivo trovate nella zona selezionata */}
        {layers.cams && (
          <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800 p-2.5">
            {webcams.length > 0 ? (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {webcams.map((cam) => (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => setActiveWebcam(cam)}
                    className="shrink-0 w-36 rounded-xl overflow-hidden bg-zinc-950 border border-zinc-800 hover:border-emerald-400 text-left cursor-pointer transition-all"
                  >
                    <img
                      src={cam.previewImageUrl}
                      alt={cam.title}
                      className="w-full h-20 object-cover"
                    />
                    <div className="px-2 py-1 text-[10px] font-bold text-white truncate">
                      📷 {cam.city || cam.title}
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="text-[11px] text-zinc-400 flex items-center gap-2 px-1">
                <Camera className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>Nessuna cam dal vivo disponibile per questo territorio al momento.</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
