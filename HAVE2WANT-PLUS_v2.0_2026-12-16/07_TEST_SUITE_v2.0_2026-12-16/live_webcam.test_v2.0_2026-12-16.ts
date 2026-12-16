import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import { fetchNearbyLiveWebcams } from '../src/lib/webcamService';

describe('LiveWebcamsModal & webcamService — Windy Webcams API v3', () => {
  it('Rifiuta coordinate non valide (0,0 o NaN) senza chiamare il proxy', async () => {
    const fetchSpy = vi.fn();
    const resZero = await fetchNearbyLiveWebcams(0, 0, 35, fetchSpy as any);
    expect(resZero.configured).toBe(false);
    expect(resZero.webcams).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();

    const resNaN = await fetchNearbyLiveWebcams(Number.NaN, 12.5, 35, fetchSpy as any);
    expect(resNaN.configured).toBe(false);
    expect(resNaN.webcams).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('Analizza correttamente le webcam live valide restituite dal proxy /api/webcams/nearby', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        configured: true,
        source: 'Windy Webcams API v3',
        webcams: [
          {
            id: 'cam_1',
            title: 'Harbor Cam',
            status: 'active',
            lat: 48.8566,
            lng: 2.3522,
            city: 'Paris',
            region: 'Ile-de-France',
            country: 'France',
            previewImageUrl: 'https://images.windy.com/cam1.jpg',
            playerUrl: null,
            windyPageUrl: 'https://www.windy.com/webcams/1',
            lastUpdatedIso: '2026-12-14T10:00:00Z',
          },
          {
            id: 'cam_invalid',
            title: 'No Preview Cam',
            status: 'active',
            lat: 0,
            lng: 0,
            previewImageUrl: '',
          },
        ],
      }),
    });

    const result = await fetchNearbyLiveWebcams(48.8566, 2.3522, 40, mockFetch as any);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(result.configured).toBe(true);
    expect(result.webcams).toHaveLength(1);
    expect(result.webcams[0].id).toBe('cam_1');
  });

  it('LiveWebcamsModal usa LiveWebcams service senza locale it-IT forzato', () => {
    const modalSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/LiveWebcamsModal.tsx'),
      'utf8'
    );
    expect(modalSrc).toContain('fetchNearbyLiveWebcams');
    expect(modalSrc).not.toContain("'it-IT'");
  });
});