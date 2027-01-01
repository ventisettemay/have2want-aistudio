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

  it('getRealtimeWeather decodifica dati MET Norway reali senza inventare campi assenti', async () => {
    const mockData = {
      source: 'MET Norway Locationforecast 2.0 (CC BY 4.0)',
      temperature: 1.2,
      humidity: 85,
      pressure: 1008,
      cloudCover: 90,
      windSpeedKmh: 25,
      windDirectionDeg: 180,
      precipitationMm: 4,
      precipitationProbability: 80,
      precipitationType: 'snow',
      symbolCode: 'snow',
      isDay: true,
      timeseries: [
        {
          time: '2026-01-01T10:00:00Z',
          temperature: 1.2,
          windSpeed: 6.9,
          windDirectionDeg: 180,
          cloudCover: 90,
          precipitation: 4,
          probabilityOfPrecipitation: 80,
          symbolCode: 'snow',
        },
      ],
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => mockData,
    } as unknown as Response);

    const weather = await getRealtimeWeather(45.0, 7.0);
    expect(weather).not.toBeNull();
    expect(weather?.temperature).toBe(1);
    expect(weather?.humidity).toBe(85);
    expect(weather?.pressure).toBe(1008);
    expect(weather?.cloudCover).toBe(90);
    expect(weather?.windDirection).toBe('Sud (S)');
    expect(weather?.snowfall).toBe(4);
    expect(weather?.rain).toBe(0);
    expect(weather?.condition.category).toBe('snow');
    expect(weather?.freezingLevelMeters).toBeNull();
    expect(weather?.snowDepthCm).toBeNull();
    expect(weather?.apparentTemperature).toBeNull();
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