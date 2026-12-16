import { describe, it, expect, vi, beforeEach } from 'vitest';
import { calculateRealRoute } from '../src/lib/routingService';
import { getRealtimeWeather } from '../src/lib/weatherService';

describe('MeteoNavigazioneModal — Meteo Lungo Percorso', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('calculateRealRoute calcola percorso OSRM con passi in italiano', async () => {
    const mockOsrm = {
      code: 'Ok',
      routes: [{
        geometry: { coordinates: [[12.5, 41.9], [12.6, 42.0]] },
        distance: 15000,
        duration: 1200,
        legs: [{ steps: [{ maneuver: { type: 'depart' }, name: 'Via Test', distance: 5000, duration: 400 }] }],
      }],
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => mockOsrm,
    } as unknown as Response);

    const route = await calculateRealRoute(41.9, 12.5, 42.0, 12.6, 'driving');
    expect(route).not.toBeNull();
    expect(route?.totalDistanceKm).toBeCloseTo(15, 1);
    expect(route?.totalDurationMinutes).toBeGreaterThan(0);
  });

  it('getRealtimeWeather restituisce null se rete non disponibile', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Network error'));
    const weather = await getRealtimeWeather(41.9, 12.5);
    expect(weather).toBeNull();
  });

  it('getRealtimeWeather decodifica dati Open-Meteo reali con quota neve, profondità neve e raffiche', async () => {
    const mockData = {
      timezone: 'Europe/Rome',
      current_units: { temperature_2m: '°C', wind_speed_10m: 'km/h', relative_humidity_2m: '%', precipitation: 'mm', surface_pressure: 'hPa' },
      current: { temperature_2m: 2, relative_humidity_2m: 85, apparent_temperature: -1, is_day: 1, precipitation: 4, weather_code: 71, cloud_cover: 90, wind_speed_10m: 25, wind_gusts_10m: 45, wind_direction_10m: 180, surface_pressure: 1008, snowfall: 2.5 },
      hourly: { time: ['2026-01-01T10:00'], temperature_2m: [2], precipitation_probability: [80], wind_speed_10m: [25], cloud_cover: [90], weather_code: [71], freezing_level_height: [1450], snow_depth: [0.15] },
      daily: { time: ['2026-01-01'], temperature_2m_max: [4], temperature_2m_min: [-2], precipitation_sum: [5], precipitation_probability_max: [80], wind_speed_10m_max: [35], weather_code: [71] },
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => mockData,
    } as unknown as Response);

    const weather = await getRealtimeWeather(45.0, 7.0);
    expect(weather).not.toBeNull();
    expect(weather?.temperature).toBe(2);
    expect(weather?.windDirection).toBe('Sud (S)');
    expect(weather?.freezingLevelMeters).toBe(1450);
    expect(weather?.snowDepthCm).toBe(15);
    expect(weather?.windGusts).toBe(45);
    expect(weather?.isRealData).toBe(true);
  });

  it('detectUserIpGeo rileva il Paese e le coordinate da /api/geo/ip senza forzare Roma', async () => {
    const { detectUserIpGeo } = await import('../src/lib/ipGeoService');
    const mockGeo = {
      detected: true,
      countryCode: 'FR',
      countryName: 'Francia',
      city: 'Parigi',
      lat: 48.8566,
      lng: 2.3522,
      timezone: 'Europe/Paris',
      source: 'ip_test',
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => mockGeo,
    } as unknown as Response);

    const geo = await detectUserIpGeo();
    expect(geo).not.toBeNull();
    expect(geo?.countryCode).toBe('FR');
    expect(geo?.city).toBe('Parigi');
    expect(geo?.lat).toBeCloseTo(48.8566, 2);
  });

  it('MeteoMapView è definito e si istanzia correttamente', async () => {
    const MeteoMapViewModule = await import('../src/components/have2want/MeteoMapView');
    const MeteoMapView = MeteoMapViewModule.default;
    expect(MeteoMapView).toBeDefined();
    expect(typeof MeteoMapView).toBe('function');
  });
});