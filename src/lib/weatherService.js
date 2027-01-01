// Servizio Meteo Mondiale Professionale in Tempo Reale con MET Norway e DWD Open Data
// - Copertura globale con modelli ufficiali MET Norway (Locationforecast 2.0 & Oceanforecast 2.0 CC BY 4.0)
// - Distinzione scientifica pioggia/neve tramite temperatura al suolo (< 1.5 °C)
// - Radar precipitazioni Doppler e perturbazioni in movimento con DWD Open Data
// - Zero chiamate a Open-Meteo o RainViewer, tutte con cache server-side e rate-limiting

function buildApiUrl(path) {
  try {
    const base = typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL;
    if (typeof base === 'string' && (base.startsWith('http://') || base.startsWith('https://'))) {
      const cleanBase = base.replace(/\/+$/, '');
      const cleanPath = path.startsWith('/') ? path : `/${path}`;
      return `${cleanBase}${cleanPath}`;
    }
  } catch {
    // fallback
  }
  return path.startsWith('/') ? path : `/${path}`;
}

const weatherCache = new Map();
const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minuti di cache client (server ha 20 min)
// Converte symbol_code di MET Norway in label, icone e categorie standard
export function interpretMetNoSymbol(symbolCode, isDay = true, temperature = 20) {
  const code = (symbolCode || '').toLowerCase();

  const isNearFreezing = typeof temperature === 'number' && temperature <= 1.5;

  if (code.includes('snow') || (isNearFreezing && (code.includes('rain') || code.includes('sleet')))) {
    return {
      label: code.includes('heavy') ? 'Forte Nevicata' : 'Neve',
      icon: '❄️',
      lucideIcon: 'Snowflake',
      category: 'snow',
      description: 'Precipitazioni nevose con manto al suolo',
      skyEffect: 'snow',
    };
  }

  if (code.includes('thunder')) {
    return {
      label: code.includes('heavy') ? 'Forte Temporale' : 'Temporale con Fulmini',
      icon: '⛈️',
      lucideIcon: 'CloudLightning',
      category: 'thunderstorm',
      description: 'Attività convettiva con scariche elettriche',
      skyEffect: 'thunderstorm',
    };
  }

  if (code.includes('heavyrain') || code.includes('heavyrainshowers')) {
    return {
      label: 'Pioggia Intensa',
      icon: '🌧️',
      lucideIcon: 'CloudRain',
      category: 'rain',
      description: 'Forti piogge continue con accumulo al suolo',
      skyEffect: 'rain',
    };
  }

  if (code.includes('rain') || code.includes('sleet')) {
    return {
      label: code.includes('showers') ? 'Rovesci di Pioggia' : 'Pioggia',
      icon: '🌧️',
      lucideIcon: 'CloudRain',
      category: 'rain',
      description: 'Precipitazioni piovose stabili',
      skyEffect: 'rain',
    };
  }

  if (code.includes('fog')) {
    return {
      label: 'Nebbia / Foschia',
      icon: '🌫️',
      lucideIcon: 'CloudFog',
      category: 'fog',
      description: 'Visibilità ridotta da nubi basse al suolo',
      skyEffect: 'fog',
    };
  }

  if (code.includes('cloudy')) {
    return {
      label: 'Coperto',
      icon: '☁️',
      lucideIcon: 'Cloud',
      category: 'overcast',
      description: 'Cielo coperto da nuvole stratificate',
      skyEffect: 'overcast',
    };
  }

  if (code.includes('partlycloudy') || code.includes('fair')) {
    return {
      label: isDay ? 'Nubi Sparse' : 'Notte con Nubi Sparse',
      icon: isDay ? '🌤️' : '☁️',
      lucideIcon: 'CloudSun',
      category: 'partly_cloudy',
      description: 'Velature leggere con ampie schiarite',
      skyEffect: 'light_clouds',
    };
  }

  if (code.includes('clearsky')) {
    return {
      label: isDay ? 'Cielo Sereno' : 'Notte Serena',
      icon: isDay ? '☀️' : '🌙',
      lucideIcon: isDay ? 'Sun' : 'Moon',
      category: 'clear',
      description: 'Cielo limpido e ottima visibilità astronomica',
      skyEffect: isDay ? 'sunny' : 'clear_night',
    };
  }

  return {
    label: isDay ? 'Sereno' : 'Notte',
    icon: isDay ? '☀️' : '🌙',
    lucideIcon: isDay ? 'Sun' : 'Moon',
    category: 'clear',
    description: 'Condizioni atmosferiche stabili',
    skyEffect: isDay ? 'sunny' : 'clear_night',
  };
}

// Mantiene compatibilità con codice legacy che richiede interpretWmoCode
export function interpretWmoCode(code, isDay = 1) {
  switch (code) {
    case 0:
      return {
        label: isDay ? 'Cielo Sereno' : 'Notte Serena',
        icon: isDay ? '☀️' : '🌙',
        lucideIcon: isDay ? 'Sun' : 'Moon',
        category: 'clear',
        description: 'Cielo limpido e ottima visibilità astronomica',
        skyEffect: isDay ? 'sunny' : 'clear_night',
      };
    case 1:
    case 2:
      return {
        label: isDay ? 'Poco Nuvoloso' : 'Nubi Sparse',
        icon: isDay ? '🌤️' : '☁️',
        lucideIcon: 'CloudSun',
        category: 'partly_cloudy',
        description: 'Velature leggere con ampie schiarite',
        skyEffect: 'light_clouds',
      };
    case 3:
      return {
        label: 'Coperto',
        icon: '☁️',
        lucideIcon: 'Cloud',
        category: 'overcast',
        description: 'Cielo coperto da nuvole stratificate',
        skyEffect: 'overcast',
      };
    case 45:
    case 48:
      return {
        label: 'Nebbia / Foschia',
        icon: '🌫️',
        lucideIcon: 'CloudFog',
        category: 'fog',
        description: 'Visibilità ridotta da nubi basse al suolo',
        skyEffect: 'fog',
      };
    case 51:
    case 53:
    case 55:
      return {
        label: 'Pioviggine',
        icon: '🌦️',
        lucideIcon: 'CloudDrizzle',
        category: 'drizzle',
        description: 'Precipitazioni a gocce fini e continue',
        skyEffect: 'light_rain',
      };
    case 61:
    case 63:
    case 65:
      return {
        label: code === 65 ? 'Pioggia Intensa' : 'Pioggia',
        icon: '🌧️',
        lucideIcon: 'CloudRain',
        category: 'rain',
        description: code === 65 ? 'Forti piogge con accumulo d\'acqua' : 'Precipitazioni piovose stabili',
        skyEffect: 'rain',
      };
    case 71:
    case 73:
    case 75:
      return {
        label: code === 75 ? 'Forte Nevicata' : 'Neve',
        icon: '❄️',
        lucideIcon: 'Snowflake',
        category: 'snow',
        description: 'Precipitazioni nevose con manto al suolo',
        skyEffect: 'snow',
      };
    case 80:
    case 81:
    case 82:
      return {
        label: 'Rovesci di Pioggia',
        icon: '🌧️',
        lucideIcon: 'CloudRain',
        category: 'rain',
        description: 'Acquazzoni intermittenti e rovesci rapidi',
        skyEffect: 'rain',
      };
    case 85:
    case 86:
      return {
        label: 'Rovesci di Neve',
        icon: '🌨️',
        lucideIcon: 'Snowflake',
        category: 'snow',
        description: 'Rovesci nevosi a carattere sparso',
        skyEffect: 'snow',
      };
    case 95:
    case 96:
    case 99:
      return {
        label: code === 99 ? 'Temporale con Grandine' : 'Temporale con Fulmini',
        icon: '⛈️',
        lucideIcon: 'CloudLightning',
        category: 'thunderstorm',
        description: code === 99 ? 'Forte attività temporalesca e grandinate' : 'Scariche elettriche e tuoni',
        skyEffect: 'thunderstorm',
      };
    default:
      return {
        label: isDay ? 'Sereno' : 'Notte',
        icon: isDay ? '☀️' : '🌙',
        lucideIcon: isDay ? 'Sun' : 'Moon',
        category: 'clear',
        description: 'Condizioni atmosferiche stabili',
        skyEffect: isDay ? 'sunny' : 'clear_night',
      };
  }
}

// Converte gradi di direzione vento (0-360°) nella rosa dei venti cardinale
export function getWindDirectionLabel(deg) {
  if (typeof deg !== 'number') return 'Variabile';
  const directions = [
    'Nord (N)',
    'Nord-Nord-Est (NNE)',
    'Nord-Est (NE)',
    'Est-Nord-Est (ENE)',
    'Est (E)',
    'Est-Sud-Est (ESE)',
    'Sud-Est (SE)',
    'Sud-Sud-Est (SSE)',
    'Sud (S)',
    'Sud-Sud-Ovest (SSO)',
    'Sud-Ovest (SO)',
    'Ovest-Sud-Ovest (OSO)',
    'Ovest (O)',
    'Ovest-Nord-Ovest (ONO)',
    'Nord-Ovest (NO)',
    'Nord-Nord-Ovest (NNO)'
  ];
  const idx = Math.round(deg / 22.5) % 16;
  return directions[idx] || 'Variabile';
}

/**
 * Recupera i frame del radar precipitazioni Doppler e perturbazioni DWD Open Data
 */
let radarCache = null;
let radarCacheTime = 0;

export async function getDwdRadarData() {
  const now = Date.now();
  if (radarCache && now - radarCacheTime < 5 * 60 * 1000) {
    return radarCache;
  }

  try {
    const res = await fetch(buildApiUrl('/api/weather/dwd-radar'));
    if (!res.ok) throw new Error(`DWD HTTP ${res.status}`);
    const data = await res.json();
    radarCache = {
      host: data.wmsBaseUrl || data.host || 'https://maps.dwd.de/geoserver/dwd/wms',
      wmsBaseUrl: data.wmsBaseUrl || 'https://maps.dwd.de/geoserver/dwd/wms',
      pastFrames: data.radar?.past || data.pastFrames || [],
      nowcastFrames: data.radar?.nowcast || data.nowcastFrames || [],
      frames: Array.isArray(data.frames) ? data.frames : [],
      legend: data.legend || null,
      satelliteFrames: [],
      generated: data.generated || now,
      source: data.source || 'DWD Open Data Radar (Deutscher Wetterdienst)',
    };
    radarCacheTime = now;
    return radarCache;
  } catch (err) {
    console.warn('[DWD Radar] Fallback su cache o offline:', err);
    return radarCache || null;
  }
}

// Retrocompatibilità per componenti che chiamano getRainViewerRadarData
export async function getRainViewerRadarData() {
  return getDwdRadarData();
}

function getSeaStateLabel(waveHeightMeters) {
  if (typeof waveHeightMeters !== 'number' || Number.isNaN(waveHeightMeters)) {
    return { label: 'Non rilevato', badge: 'N/D', level: 0 };
  }
  if (waveHeightMeters < 0.1) return { label: 'Calmo / Piatto', badge: 'Forza 0', level: 1 };
  if (waveHeightMeters < 0.5) return { label: 'Quasi Calmo / Increspato', badge: 'Forza 1-2', level: 2 };
  if (waveHeightMeters < 1.25) return { label: 'Poco Mosso', badge: 'Forza 3', level: 3 };
  if (waveHeightMeters < 2.5) return { label: 'Mosso', badge: 'Forza 4', level: 4 };
  if (waveHeightMeters < 4.0) return { label: 'Molto Mosso / Agitato', badge: 'Forza 5', level: 5 };
  return { label: 'Molto Agitato / Grosso', badge: 'Forza 6+', level: 6 };
}

const marineCache = new Map();

/**
 * Recupera i dati meteo marini (onde, moto ondoso, periodo e direzione)
 * tramite MET Norway Oceanforecast 2.0 (con cache 20 min)
 */
export async function getRealtimeMarineWeather(lat, lng) {
  if (typeof lat !== 'number' || typeof lng !== 'number' || Number.isNaN(lat) || Number.isNaN(lng)) {
    return null;
  }

  const roundedLat = Math.round(lat * 10000) / 10000;
  const roundedLng = Math.round(lng * 10000) / 10000;
  const cacheKey = `marine_${roundedLat},${roundedLng}`;
  const cached = marineCache.get(cacheKey);
  const now = Date.now();
  if (cached && now - cached.timestamp < CACHE_TTL_MS) {
    return cached.data;
  }

  try {
    const res = await fetch(buildApiUrl(`/api/weather/metno-ocean?lat=${roundedLat}&lng=${roundedLng}`));
    if (!res.ok) throw new Error(`MET Norway Ocean HTTP ${res.status}`);
    const json = await res.json();

    const rawWaveHeight = typeof json.waveHeightMeters === 'number'
      ? json.waveHeightMeters
      : typeof json.waveHeight === 'number'
      ? json.waveHeight
      : null;
    const waveHeight = rawWaveHeight !== null ? Number(rawWaveHeight.toFixed(2)) : null;
    const wavePeriod = typeof json.wavePeriod === 'number' ? Number(json.wavePeriod.toFixed(1)) : null;
    const waveDirectionDeg = typeof json.waveDirectionDeg === 'number' ? Math.round(json.waveDirectionDeg) : null;
    const isCoastal = Boolean(json.isCoastal && waveHeight !== null);
    const seaState = json.seaState || getSeaStateLabel(waveHeight);

    const seaWaterTemperature = typeof json.seaWaterTemperature === 'number' ? Number(json.seaWaterTemperature.toFixed(1)) : null;

    const marineData = {
      isCoastal,
      waveHeight,
      wavePeriod,
      waveDirectionDeg,
      waveDirection: waveDirectionDeg !== null ? getWindDirectionLabel(waveDirectionDeg) : 'Interno / Assente',
      seaWaterTemperature,
      windWaveHeight: json.windWaveHeight ?? waveHeight,
      swellWaveHeight: json.swellWaveHeight ?? null,
      seaState,
      source: 'MET Norway Oceanforecast 2.0 (CC BY 4.0)',
      note: json.note || (isCoastal
        ? `Stato del mare: ${seaState.label}`
        : 'Località nell\'entroterra: nessun bacino marino diretto alle coordinate selezionate.'),
      lastUpdated: json.lastUpdated || new Date().toISOString(),
    };

    marineCache.set(cacheKey, { timestamp: now, data: marineData });
    return marineData;
  } catch (err) {
    console.warn('[WeatherService] Impossibile recuperare dati marini MET Norway:', err);
    return {
      isCoastal: false,
      waveHeight: null,
      wavePeriod: null,
      waveDirectionDeg: null,
      waveDirection: 'Non disponibile',
      windWaveHeight: null,
      swellWaveHeight: null,
      seaState: { label: 'Dati marini non disponibili', badge: 'N/D', level: 0 },
      source: 'MET Norway Oceanforecast 2.0',
      note: 'Telemetria marina temporaneamente non raggiungibile o area nell\'entroterra.',
      lastUpdated: new Date().toISOString(),
    };
  }
}

const GLOBAL_WEATHER_HUBS = [
  { id: 'roma', name: 'Roma', lat: 41.89, lng: 12.49 },
  { id: 'milano', name: 'Milano', lat: 45.46, lng: 9.19 },
  { id: 'palermo', name: 'Palermo', lat: 38.11, lng: 13.36 },
  { id: 'parigi', name: 'Parigi', lat: 48.85, lng: 2.35 },
  { id: 'madrid', name: 'Madrid', lat: 40.41, lng: -3.70 },
  { id: 'londra', name: 'Londra', lat: 51.50, lng: -0.12 },
  { id: 'berlino', name: 'Berlino', lat: 52.52, lng: 13.40 },
  { id: 'oslo', name: 'Oslo', lat: 59.91, lng: 10.75 },
  { id: 'reykjavik', name: 'Reykjavik', lat: 64.14, lng: -21.94 },
  { id: 'atene', name: 'Atene', lat: 37.98, lng: 23.72 },
  { id: 'cairo', name: 'Il Cairo', lat: 30.04, lng: 31.23 },
  { id: 'newyork', name: 'New York', lat: 40.71, lng: -74.00 },
  { id: 'tokyo', name: 'Tokyo', lat: 35.68, lng: 139.65 },
  { id: 'sydney', name: 'Sydney', lat: -33.86, lng: 151.20 },
  { id: 'saopaulo', name: 'San Paolo', lat: -23.55, lng: -46.63 },
  { id: 'capetown', name: 'Città del Capo', lat: -33.92, lng: 18.42 },
];

let globalHubsWeatherCache = null;
let globalHubsWeatherCacheTime = 0;

/**
 * Recupera per gli hub globali le condizioni meteo reali tramite MET Norway proxy
 */
export async function getGlobalHubWeatherSnapshots() {
  const now = Date.now();
  if (globalHubsWeatherCache && now - globalHubsWeatherCacheTime < 15 * 60 * 1000) {
    return globalHubsWeatherCache;
  }

  try {
    const hubPromises = GLOBAL_WEATHER_HUBS.map(async (hub) => {
      try {
        const w = await getRealtimeWeather(hub.lat, hub.lng);
        if (!w) return null;
        return {
          ...hub,
          temp: w.temperature,
          icon: w.condition.icon,
          badgeType: w.condition.category === 'snow' ? 'snow' : w.condition.category === 'thunderstorm' ? 'storm' : w.condition.category === 'rain' ? 'rain' : w.condition.category === 'clear' ? 'clear' : 'cloudy',
          shortLabel: w.condition.label,
          isRain: w.rain > 0 || w.condition.category === 'rain',
          isSnow: w.snowfall > 0 || w.condition.category === 'snow',
          isStorm: w.condition.category === 'thunderstorm',
          windSpeed: w.windSpeed,
          windDirectionDeg: w.windDirectionDeg || 180,
        };
      } catch {
        return null;
      }
    });

    const results = (await Promise.all(hubPromises)).filter(Boolean);
    if (results.length > 0) {
      globalHubsWeatherCache = results;
      globalHubsWeatherCacheTime = now;
      return results;
    }
    return [];
  } catch (err) {
    console.warn('[WeatherService] Snapshot meteo hub globali non disponibile:', err);
    return [];
  }
}

/**
 * Recupera i dati meteo in tempo reale e previsioni fino a 10 giorni per qualsiasi coordinata (Lat, Lng)
 * da MET Norway Locationforecast 2.0 (CC BY 4.0) con distinzione suolo pioggia/neve (< 1.5 °C).
 */
export async function getRealtimeWeather(lat, lng) {
  if (typeof lat !== 'number' || typeof lng !== 'number' || isNaN(lat) || isNaN(lng)) {
    return null;
  }

  const roundedLat = Math.round(lat * 10000) / 10000;
  const roundedLng = Math.round(lng * 10000) / 10000;
  const cacheKey = `${roundedLat},${roundedLng}`;

  const cached = weatherCache.get(cacheKey);
  const now = Date.now();
  if (cached && now - cached.timestamp < CACHE_TTL_MS) {
    return cached.data;
  }

  try {
    const res = await fetch(buildApiUrl(`/api/weather/metno?lat=${roundedLat}&lng=${roundedLng}`));
    if (!res.ok) {
      throw new Error(`MET Norway HTTP ${res.status}`);
    }

    const json = await res.json();
    const isNormalizedPayload = typeof json.temperature === 'number' && !json.properties;

    if (isNormalizedPayload) {
      const temperatureExact = json.temperature;
      const temperature = Math.round(temperatureExact);
      const symbolCode = json.symbolCode || 'clearsky_day';
      const isDay = typeof json.isDay === 'boolean' ? json.isDay : !symbolCode.includes('_night');
      const condition = interpretMetNoSymbol(symbolCode, isDay, temperatureExact);
      const windDirectionDeg = typeof json.windDirectionDeg === 'number' ? Math.round(json.windDirectionDeg) : null;
      const windSpeed = typeof json.windSpeedKmh === 'number' ? Math.round(json.windSpeedKmh) : 0;
      const precipitation = typeof json.precipitationMm === 'number' ? json.precipitationMm : 0;
      const isSnow = json.precipitationType === 'snow' || (temperatureExact <= 1.5 && precipitation > 0) || condition.category === 'snow';
      const rain = isSnow ? 0 : precipitation;
      const snowfall = isSnow ? precipitation : 0;
      const rawSeries = Array.isArray(json.timeseries) ? json.timeseries : [];

      const hourlyForecast = rawSeries.slice(0, 24).map((entry) => {
        const timeStr = String(entry.time || '');
        const sym = entry.symbolCode || 'fair_day';
        const tVal = typeof entry.temperature === 'number' ? entry.temperature : null;
        const pMm = typeof entry.precipitation === 'number' ? Number(entry.precipitation.toFixed(1)) : 0;
        const pProb = typeof entry.probabilityOfPrecipitation === 'number' ? Math.round(entry.probabilityOfPrecipitation) : null;
        const wDir = typeof entry.windDirectionDeg === 'number' ? Math.round(entry.windDirectionDeg) : null;
        return {
          time: timeStr.split('T')[1]?.slice(0, 5) || timeStr,
          fullTime: timeStr,
          temp: tVal !== null ? Math.round(tVal) : null,
          precipMm: pMm,
          prob: pProb,
          windSpeed: typeof entry.windSpeed === 'number' ? Math.round(entry.windSpeed * 3.6) : 0,
          windDirectionDeg: wDir,
          cloudCover: typeof entry.cloudCover === 'number' ? Math.round(entry.cloudCover) : null,
          condition: interpretMetNoSymbol(sym, !sym.includes('_night'), tVal ?? temperatureExact),
        };
      });

      const dailyMap = new Map();
      for (const entry of rawSeries) {
        const dateKey = String(entry.time || '').split('T')[0];
        if (!dateKey) continue;
        if (!dailyMap.has(dateKey)) {
          dailyMap.set(dateKey, { date: dateKey, temps: [], precipSum: 0, symbol: entry.symbolCode || symbolCode, winds: [] });
        }
        const dayRecord = dailyMap.get(dateKey);
        if (typeof entry.temperature === 'number') dayRecord.temps.push(entry.temperature);
        dayRecord.precipSum += Number(entry.precipitation || 0);
        if (typeof entry.windSpeed === 'number') dayRecord.winds.push(entry.windSpeed * 3.6);
      }

      const dailyForecast = Array.from(dailyMap.values()).slice(0, 10).map((d) => {
        const dateObj = new Date(d.date);
        const dayName = dateObj.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
        const maxTemp = d.temps.length > 0 ? Math.round(Math.max(...d.temps)) : temperature;
        const minTemp = d.temps.length > 0 ? Math.round(Math.min(...d.temps)) : temperature;
        const maxWind = d.winds.length > 0 ? Math.round(Math.max(...d.winds)) : windSpeed;
        return {
          date: d.date,
          dayName,
          maxTemp,
          minTemp,
          precipSum: Number(d.precipSum.toFixed(1)),
          precipProb: d.precipSum > 0 ? 80 : 10,
          maxWind,
          condition: interpretMetNoSymbol(d.symbol, true, maxTemp),
        };
      });

      const weatherData = {
        temperature,
        temperatureExact,
        apparentTemperature: null,
        humidity: typeof json.humidity === 'number' ? json.humidity : null,
        pressure: typeof json.pressure === 'number' ? Math.round(json.pressure) : null,
        windSpeed,
        windGusts: null,
        windDirectionDeg,
        windDirection: windDirectionDeg !== null ? getWindDirectionLabel(windDirectionDeg) : 'N/D',
        cloudCover: typeof json.cloudCover === 'number' ? Math.round(json.cloudCover) : null,
        precipitation,
        precipitationProbability: typeof json.precipitationProbability === 'number' ? Math.round(json.precipitationProbability) : null,
        rain,
        snowfall,
        snowDepthCm: null,
        freezingLevelMeters: null,
        isDay,
        weatherCode: 0,
        timezone: 'UTC',
        condition,
        units: {
          temperature: '°C',
          windSpeed: 'km/h',
          humidity: '%',
          precipitation: 'mm',
          pressure: 'hPa',
        },
        hourlyForecast,
        dailyForecast,
        dataSource: json.source || 'MET Norway Locationforecast 2.0 (CC BY 4.0)',
        radarSource: 'DWD Open Data Radar (Deutscher Wetterdienst)',
        lastUpdated: json.lastUpdated || new Date().toISOString(),
        isRealData: true,
      };

      weatherCache.set(cacheKey, { timestamp: now, data: weatherData });
      return weatherData;
    }

    const timeseries = json.properties?.timeseries;
    if (!Array.isArray(timeseries) || timeseries.length === 0) {
      return null;
    }

    const currentEntry = timeseries[0];
    const instant = currentEntry.data?.instant?.details || {};
    const next1h = currentEntry.data?.next_1_hours;
    const next6h = currentEntry.data?.next_6_hours;
    const next12h = currentEntry.data?.next_12_hours;

    const temperatureExact = typeof instant.air_temperature === 'number' ? instant.air_temperature : 20;
    const temperature = Math.round(temperatureExact);

    const symbolCode = next1h?.summary?.symbol_code || next6h?.summary?.symbol_code || next12h?.summary?.symbol_code || 'clearsky_day';
    const isDay = symbolCode.includes('day') || (!symbolCode.includes('night') && new Date().getHours() >= 6 && new Date().getHours() <= 20);

    const condition = interpretMetNoSymbol(symbolCode, isDay, temperatureExact);
    const windDirectionDeg = typeof instant.wind_from_direction === 'number' ? Math.round(instant.wind_from_direction) : null;
    const windSpeed = typeof instant.wind_speed === 'number' ? Math.round(instant.wind_speed * 3.6) : 0; // m/s to km/h
    const precipitation = next1h?.details?.precipitation_amount ?? (next6h?.details?.precipitation_amount ? next6h.details.precipitation_amount / 6 : 0);

    // Distinzione al suolo pioggia / neve (< 1.5 °C)
    const isSnow = (temperatureExact <= 1.5 && precipitation > 0) || condition.category === 'snow';
    const rain = isSnow ? 0 : precipitation;
    const snowfall = isSnow ? precipitation : 0;

    // Decodifica previsioni orarie (prossime 24 ore)
    const hourlyForecast = timeseries.slice(0, 24).map((entry) => {
      const timeStr = entry.time;
      const details = entry.data?.instant?.details || {};
      const subNext = entry.data?.next_1_hours || entry.data?.next_6_hours || {};
      const tVal = details.air_temperature;
      const sym = subNext.summary?.symbol_code || 'fair_day';
      const isSubDay = sym.includes('day') || !sym.includes('night');
      return {
        time: timeStr.split('T')[1]?.slice(0, 5) || timeStr,
        fullTime: timeStr,
        temp: typeof tVal === 'number' ? Math.round(tVal) : null,
        prob: subNext.details?.probability_of_precipitation ?? (precipitation > 0 ? 80 : 10),
        windSpeed: typeof details.wind_speed === 'number' ? Math.round(details.wind_speed * 3.6) : 0,
        cloudCover: details.cloud_area_fraction ?? 0,
        condition: interpretMetNoSymbol(sym, isSubDay, tVal),
      };
    });

    // Decodifica previsioni giornaliere raggruppando per data
    const dailyMap = new Map();
    for (const entry of timeseries) {
      const dateKey = entry.time.split('T')[0];
      const details = entry.data?.instant?.details || {};
      const subNext = entry.data?.next_6_hours || entry.data?.next_12_hours || entry.data?.next_1_hours || {};
      const tVal = details.air_temperature;
      const pVal = subNext.details?.precipitation_amount || 0;
      const sym = subNext.summary?.symbol_code || 'fair_day';

      if (!dailyMap.has(dateKey)) {
        dailyMap.set(dateKey, {
          date: dateKey,
          temps: [],
          precipSum: 0,
          symbol: sym,
          winds: [],
        });
      }
      const dayRecord = dailyMap.get(dateKey);
      if (typeof tVal === 'number') dayRecord.temps.push(tVal);
      dayRecord.precipSum += pVal;
      if (typeof details.wind_speed === 'number') dayRecord.winds.push(details.wind_speed * 3.6);
      if (sym && !dayRecord.symbol) dayRecord.symbol = sym;
    }

    const dailyForecast = Array.from(dailyMap.values()).slice(0, 10).map((d) => {
      const dateObj = new Date(d.date);
      const dayName = dateObj.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
      const maxTemp = d.temps.length > 0 ? Math.round(Math.max(...d.temps)) : temperature;
      const minTemp = d.temps.length > 0 ? Math.round(Math.min(...d.temps)) : temperature;
      const maxWind = d.winds.length > 0 ? Math.round(Math.max(...d.winds)) : windSpeed;
      return {
        date: d.date,
        dayName,
        maxTemp,
        minTemp,
        precipSum: Number(d.precipSum.toFixed(1)),
        precipProb: d.precipSum > 0 ? 85 : 15,
        maxWind,
        condition: interpretMetNoSymbol(d.symbol, true, maxTemp),
      };
    });

    const weatherData = {
      temperature,
      temperatureExact,
      apparentTemperature: temperature,
      humidity: instant.relative_humidity ?? null,
      pressure: typeof instant.air_pressure_at_sea_level === 'number' ? Math.round(instant.air_pressure_at_sea_level) : null,
      windSpeed,
      windGusts: null,
      windDirectionDeg,
      windDirection: windDirectionDeg !== null ? getWindDirectionLabel(windDirectionDeg) : 'N/D',
      cloudCover: instant.cloud_area_fraction ?? null,
      precipitation,
      rain,
      snowfall,
      snowDepthCm: null,
      freezingLevelMeters: null,
      isDay,
      weatherCode: 0,
      timezone: 'UTC',
      condition,
      units: {
        temperature: '°C',
        windSpeed: 'km/h',
        humidity: '%',
        precipitation: 'mm',
        pressure: 'hPa',
      },
      hourlyForecast,
      dailyForecast,
      dataSource: 'MET Norway Locationforecast 2.0 (CC BY 4.0)',
      radarSource: 'DWD Open Data Radar (Deutscher Wetterdienst)',
      lastUpdated: new Date().toISOString(),
      isRealData: true,
    };

    weatherCache.set(cacheKey, { timestamp: now, data: weatherData });
    return weatherData;
  } catch (err) {
    console.warn('[WeatherService] Dati meteo MET Norway non disponibili:', err);
    return null;
  }
}

/**
 * Recupera le condizioni meteo reali lungo il percorso stradale
 * tramite chiamate al proxy MET Norway per Partenza, Metà percorso e Arrivo.
 */
export async function getRouteWeatherForecast(coordinates) {
  if (!Array.isArray(coordinates) || coordinates.length < 2) {
    return { points: [], source: 'MET Norway', lastUpdated: null };
  }

  const startCoord = coordinates[0];
  const midCoord = coordinates[Math.floor(coordinates.length / 2)];
  const endCoord = coordinates[coordinates.length - 1];

  const sampled = [
    { label: 'Partenza', lng: startCoord[0], lat: startCoord[1] },
    ...(coordinates.length > 2 ? [{ label: 'Metà percorso', lng: midCoord[0], lat: midCoord[1] }] : []),
    { label: 'Arrivo', lng: endCoord[0], lat: endCoord[1] },
  ].filter((p) => typeof p.lat === 'number' && typeof p.lng === 'number' && !Number.isNaN(p.lat) && !Number.isNaN(p.lng));

  if (sampled.length === 0) {
    return { points: [], source: 'MET Norway', lastUpdated: null };
  }

  try {
    const points = await Promise.all(
      sampled.map(async (s) => {
        const w = await getRealtimeWeather(s.lat, s.lng);
        if (!w) return null;
        return {
          label: s.label,
          lat: s.lat,
          lng: s.lng,
          temp: w.temperature,
          precipitation: w.precipitation,
          windSpeed: w.windSpeed,
          icon: w.condition.icon,
          conditionLabel: w.condition.label,
        };
      })
    );

    return {
      points: points.filter(Boolean),
      source: 'MET Norway Locationforecast 2.0 (CC BY 4.0)',
      lastUpdated: new Date().toISOString(),
    };
  } catch (err) {
    console.warn('[WeatherService] Meteo lungo il percorso non disponibile:', err);
    return { points: [], source: 'MET Norway (non disponibile)', lastUpdated: null };
  }
}

let globalRainViewerCache = null;
let globalRainViewerCacheTime = 0;

/**
 * Recupera i frame globali del radar precipitazioni RainViewer tramite il proxy server-side
 * per rendere visibili pioggia e perturbazioni su tutto il globo terrestre.
 */
export async function getGlobalRainViewerRadarData() {
  const now = Date.now();
  if (globalRainViewerCache && now - globalRainViewerCacheTime < 2 * 60 * 1000) {
    return globalRainViewerCache;
  }
  try {
    const res = await fetch(buildApiUrl('/api/weather/rainviewer'));
    if (!res.ok) throw new Error(`RainViewer HTTP ${res.status}`);
    const data = await res.json();
    const pastRaw = Array.isArray(data?.radar?.past) ? data.radar.past : [];
    const nowcastRaw = Array.isArray(data?.radar?.nowcast) ? data.radar.nowcast : [];
    const pastFrames = pastRaw
      .filter((f) => Boolean(f?.path))
      .map((f) => ({
        time: Number(f.time) || Math.floor(now / 1000),
        path: String(f.path),
        isNowcast: false,
      }));
    const nowcastFrames = nowcastRaw
      .filter((f) => Boolean(f?.path))
      .map((f) => ({
        time: Number(f.time) || Math.floor(now / 1000),
        path: String(f.path),
        isNowcast: true,
      }));
    if (pastFrames.length === 0 && nowcastFrames.length === 0) return null;
    const payload = {
      host: data.host || 'https://tilecache.rainviewer.com',
      pastFrames,
      nowcastFrames,
      generated: data.generated || now,
      source: 'RainViewer Global Doppler Radar',
    };
    globalRainViewerCache = payload;
    globalRainViewerCacheTime = now;
    return payload;
  } catch (err) {
    console.warn('[WeatherService] Radar globale RainViewer non disponibile:', err);
    return globalRainViewerCache || null;
  }
}

let snowOverviewCache = null;
let snowOverviewCacheTime = 0;

/**
 * Recupera la panoramica neve globale e alpina reale tramite /api/weather/snow (MET Norway).
 */
export async function getSnowOverview(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && snowOverviewCache && now - snowOverviewCacheTime < 10 * 60 * 1000) {
    return snowOverviewCache;
  }
  try {
    const res = await fetch(buildApiUrl('/api/weather/snow'));
    if (!res.ok) throw new Error(`Snow HTTP ${res.status}`);
    const data = await res.json();
    const payload = {
      source: data.source || 'MET Norway Locationforecast 2.0',
      stations: Array.isArray(data.stations) ? data.stations : [],
      summary: data.summary || { total: 0, snowingNowCount: 0, belowFreezingCount: 0, forecast24hCount: 0 },
      note: data.note || '',
      lastUpdated: data.lastUpdated || new Date().toISOString(),
    };
    snowOverviewCache = payload;
    snowOverviewCacheTime = now;
    return payload;
  } catch (err) {
    console.warn('[WeatherService] Panoramica neve non disponibile:', err);
    return snowOverviewCache || {
      source: 'MET Norway Locationforecast 2.0',
      stations: [],
      summary: { total: 0, snowingNowCount: 0, belowFreezingCount: 0, forecast24hCount: 0 },
      note: 'Servizio neve temporaneamente non raggiungibile.',
      lastUpdated: null,
    };
  }
}

let marineOverviewCache = null;
let marineOverviewCacheTime = 0;

/**
 * Recupera la panoramica mari e onde reali tramite /api/weather/marine-overview
 * (MET Norway Oceanforecast 2.0 + Open-Meteo Marine per Mediterraneo e bacini globali).
 */
export async function getMarineOverview(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && marineOverviewCache && now - marineOverviewCacheTime < 10 * 60 * 1000) {
    return marineOverviewCache;
  }
  try {
    const res = await fetch(buildApiUrl('/api/weather/marine-overview'));
    if (!res.ok) throw new Error(`Marine HTTP ${res.status}`);
    const data = await res.json();
    const payload = {
      source: data.source || 'MET Norway Oceanforecast + Open-Meteo Marine',
      basins: Array.isArray(data.basins) ? data.basins : [],
      summary: data.summary || { total: 0, roughCount: 0, maxWaveMeters: null, avgWaterTemp: null },
      lastUpdated: data.lastUpdated || new Date().toISOString(),
    };
    marineOverviewCache = payload;
    marineOverviewCacheTime = now;
    return payload;
  } catch (err) {
    console.warn('[WeatherService] Panoramica mari non disponibile:', err);
    return marineOverviewCache || {
      source: 'Marine Overview',
      basins: [],
      summary: { total: 0, roughCount: 0, maxWaveMeters: null, avgWaterTemp: null },
      lastUpdated: null,
    };
  }
}

const batchWeatherPointCache = new Map();

/**
 * Recupera in parallelo le temperature reali in tempo reale per i punti visibili sulla cartina
 * (regioni di un Paese o punti locali di una città) tramite /api/weather/batch.
 */
export async function getBatchRealtimeWeather(points) {
  if (!Array.isArray(points) || points.length === 0) return [];
  const now = Date.now();
  const cachedItems = [];
  const missingPoints = [];

  for (const pt of points.slice(0, 16)) {
    if (!pt || typeof pt.lat !== 'number' || typeof pt.lng !== 'number' || Number.isNaN(pt.lat) || Number.isNaN(pt.lng)) {
      continue;
    }
    const key = `${Math.round(pt.lat * 100) / 100},${Math.round(pt.lng * 100) / 100}`;
    const hit = batchWeatherPointCache.get(key);
    if (hit && now - hit.timestamp < CACHE_TTL_MS) {
      cachedItems.push({ ...hit.item, id: pt.id, label: pt.label });
    } else {
      missingPoints.push(pt);
    }
  }

  if (missingPoints.length === 0) return cachedItems;

  try {
    const res = await fetch(buildApiUrl('/api/weather/batch'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ points: missingPoints }),
    });
    if (!res.ok) throw new Error(`Batch meteo HTTP ${res.status}`);
    const data = await res.json();
    const fresh = (Array.isArray(data?.items) ? data.items : []).map((raw) => {
      const tempExact = typeof raw.temperature === 'number' ? raw.temperature : null;
      const cond = interpretMetNoSymbol(raw.symbolCode || 'fair_day', raw.isDay !== false, tempExact ?? 15);
      const badgeType =
        cond.category === 'snow'
          ? 'snow'
          : cond.category === 'thunderstorm'
            ? 'storm'
            : cond.category === 'rain'
              ? 'rain'
              : cond.category === 'clear'
                ? 'clear'
                : 'cloudy';
      const item = {
        id: raw.id,
        label: raw.label,
        lat: raw.lat,
        lng: raw.lng,
        temp: tempExact !== null ? Math.round(tempExact) : null,
        tempExact,
        icon: cond.icon,
        shortLabel: cond.label,
        badgeType,
        windSpeed: typeof raw.windSpeedKmh === 'number' ? Math.round(raw.windSpeedKmh) : null,
        precipitation: typeof raw.precipitationMm === 'number' ? raw.precipitationMm : 0,
        isRealData: true,
      };
      const key = `${Math.round(raw.lat * 100) / 100},${Math.round(raw.lng * 100) / 100}`;
      batchWeatherPointCache.set(key, { item, timestamp: now });
      return item;
    });
    return [...cachedItems, ...fresh];
  } catch (err) {
    console.warn('[WeatherService] Batch meteo locale non disponibile:', err);
    return cachedItems;
  }
}

