import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  calculateRealRoute,
  calculateRealRoutes,
  distanceToRouteMeters,
  type RealRouteResult,
} from '../src/lib/routingService';
import {
  getRealtimeWeather,
  getDwdRadarData,
  getRainViewerRadarData,
  getWindDirectionLabel,
  getRouteWeatherForecast,
} from '../src/lib/weatherService';

describe('Servizio Routing Reale OSRM & Meteorologia Avanzata', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('Routing OSRM Reale A-B', () => {
    it('calcola correttamente una rotta con OSRM e formatta passi di manovra in italiano', async () => {
      const mockOsrmResponse = {
        code: 'Ok',
        routes: [
          {
            geometry: {
              coordinates: [
                [12.4922, 41.8902],
                [12.4930, 41.8910],
                [12.4940, 41.8920],
              ],
            },
            distance: 1450,
            duration: 180,
            legs: [
              {
                steps: [
                  {
                    maneuver: { type: 'depart', modifier: '' },
                    name: 'Via dei Fori Imperiali',
                    distance: 600,
                    duration: 60,
                  },
                  {
                    maneuver: { type: 'turn', modifier: 'right' },
                    name: 'Via Cavour',
                    distance: 850,
                    duration: 120,
                  },
                  {
                    maneuver: { type: 'arrive', modifier: '' },
                    name: '',
                    distance: 0,
                    duration: 0,
                  },
                ],
              },
            ],
          },
        ],
      };

      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => mockOsrmResponse,
      } as unknown as Response);

      const route: RealRouteResult | null = await calculateRealRoute(41.8902, 12.4922, 41.8920, 12.4940, 'driving');
      expect(route).not.toBeNull();
      if (!route) return;

      expect(route.totalDistanceKm).toBe(1.5);
      expect(route.totalDistanceMeters).toBe(1450);
      expect(route.totalDurationMinutes).toBe(3);
      expect(route.coordinates).toHaveLength(3);
      expect(route.steps.length).toBe(3);
      expect(route.steps[0].instruction).toContain('Parti');
      expect(route.steps[1].instruction).toContain('destra');
    });

    it('restituisce null se OSRM non risponde (nessuna linea retta spacciata per percorso)', async () => {
      vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Network offline'));

      const fallbackRoute = await calculateRealRoute(41.8902, 12.4922, 45.4642, 9.1900, 'driving');
      expect(fallbackRoute).toBeNull();
    });

    it('supporta rotte alternative OSRM e profilo bici (cycling)', async () => {
      const mockAlternativesResponse = {
        code: 'Ok',
        routes: [
          {
            geometry: {
              coordinates: [
                [7.6869, 45.0703],
                [7.6900, 45.0750],
              ],
            },
            distance: 900,
            duration: 210,
            legs: [{ steps: [{ maneuver: { type: 'depart' }, name: 'Corso Vittorio', distance: 900, duration: 210 }] }],
          },
          {
            geometry: {
              coordinates: [
                [7.6869, 45.0703],
                [7.6920, 45.0750],
              ],
            },
            distance: 1150,
            duration: 250,
            legs: [{ steps: [{ maneuver: { type: 'depart' }, name: 'Via Po', distance: 1150, duration: 250 }] }],
          },
        ],
      };

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => mockAlternativesResponse,
      } as unknown as Response);

      const routes = await calculateRealRoutes(45.0703, 7.6869, 45.0750, 7.6900, 'cycling', true);
      expect(fetchSpy).toHaveBeenCalledWith(expect.stringContaining('/route/v1/cycling/'), expect.anything());
      expect(routes).toHaveLength(2);
      expect(routes[0].totalDistanceMeters).toBe(900);
      expect(routes[1].totalDistanceMeters).toBe(1150);
    });

    it('calcola correttamente la distanza dalla rotta per il ricalcolo GPS off-route', () => {
      const polyline: [number, number][] = [
        [12.4922, 41.8902],
        [12.4940, 41.8902],
      ];
      expect(distanceToRouteMeters(41.8902, 12.4931, polyline)).toBeLessThan(10);
      expect(distanceToRouteMeters(41.8915, 12.4931, polyline)).toBeGreaterThan(55);
    });

    it('gestisce punti coincidenti con arrivo immediato a 0 metri', async () => {
      const route = await calculateRealRoute(41.8902, 12.4922, 41.8902, 12.4922, 'walking');
      expect(route).not.toBeNull();
      expect(route?.totalDistanceMeters).toBe(0);
      expect(route?.steps[0].instruction).toContain('punto di destinazione');
    });
  });

  describe('Dati Radar DWD Open Data & MET Norway', () => {
    it('getWindDirectionLabel calcola la corretta rosa dei venti in italiano', () => {
      expect(getWindDirectionLabel(0)).toBe('Nord (N)');
      expect(getWindDirectionLabel(90)).toBe('Est (E)');
      expect(getWindDirectionLabel(180)).toBe('Sud (S)');
      expect(getWindDirectionLabel(270)).toBe('Ovest (O)');
    });

    it('getDwdRadarData / getRainViewerRadarData recupera i frame radar DWD Open Data', async () => {
      const mockDwd = {
        source: 'DWD Open Data Radar (Deutscher Wetterdienst)',
        wmsBaseUrl: 'https://maps.dwd.de/geoserver/dwd/wms',
        generated: 1700000000000,
        frames: [
          { label: '-20 min', timestamp: 1699998800000, wmsLayer: 'dwd:Radarfilm_Aktuell', isNowcast: false },
          { label: 'Adesso', timestamp: 1700000000000, wmsLayer: 'dwd:Radarfilm_Aktuell', isNowcast: false },
          { label: '+30 min (Nowcast)', timestamp: 1700001800000, wmsLayer: 'dwd:FX-Produkt', isNowcast: true },
        ],
        radar: {
          past: [{ time: 1700000000, wmsLayer: 'dwd:Radarfilm_Aktuell' }],
          nowcast: [{ time: 1700001800, wmsLayer: 'dwd:FX-Produkt' }],
        },
      };

      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => mockDwd,
      } as unknown as Response);

      const radar = await getDwdRadarData();
      expect(radar).not.toBeNull();
      expect(radar?.wmsBaseUrl).toBe('https://maps.dwd.de/geoserver/dwd/wms');
      expect(radar?.frames).toHaveLength(3);
      expect(radar?.pastFrames).toHaveLength(1);
      expect(radar?.nowcastFrames).toHaveLength(1);

      const aliasRadar = await getRainViewerRadarData();
      expect(aliasRadar?.wmsBaseUrl).toBe('https://maps.dwd.de/geoserver/dwd/wms');
    });

    it('getRealtimeWeather restituisce null se MET Norway non risponde (zero dati meteo inventati)', async () => {
      vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('MET Norway unreachable'));

      const weather = await getRealtimeWeather(41.9028, 12.4964);
      expect(weather).toBeNull();
    });

    it('getRouteWeatherForecast interroga MET Norway lungo partenza, punto intermedio e arrivo', async () => {
      const mockMetNoPayload = (temp: number) => ({
        source: 'MET Norway Locationforecast 2.0 (CC BY 4.0)',
        temperature: temp,
        humidity: 60,
        pressure: 1015,
        cloudCover: 20,
        windSpeedKmh: 8,
        windDirectionDeg: 180,
        precipitationMm: 0,
        precipitationProbability: 10,
        precipitationType: 'none',
        symbolCode: 'fair_day',
        isDay: true,
        timeseries: [
          {
            time: '2026-01-01T10:00:00Z',
            temperature: temp,
            windSpeed: 2.2,
            windDirectionDeg: 180,
            cloudCover: 20,
            precipitation: 0,
            probabilityOfPrecipitation: 10,
            symbolCode: 'fair_day',
          },
        ],
      });

      vi.spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce({ ok: true, json: async () => mockMetNoPayload(14) } as unknown as Response)
        .mockResolvedValueOnce({ ok: true, json: async () => mockMetNoPayload(16) } as unknown as Response)
        .mockResolvedValueOnce({ ok: true, json: async () => mockMetNoPayload(18) } as unknown as Response);

      const routeForecast = await getRouteWeatherForecast([
        [7.68, 45.07],
        [9.19, 45.46],
        [12.49, 41.89],
      ]);

      expect(routeForecast.points).toHaveLength(3);
      expect(routeForecast.points[0].label).toBe('Partenza');
      expect(routeForecast.points[0].temp).toBe(14);
      expect(routeForecast.points[1].label).toBe('Metà percorso');
      expect(routeForecast.points[1].temp).toBe(16);
      expect(routeForecast.points[2].label).toBe('Arrivo');
      expect(routeForecast.points[2].temp).toBe(18);
    });
  });
});
