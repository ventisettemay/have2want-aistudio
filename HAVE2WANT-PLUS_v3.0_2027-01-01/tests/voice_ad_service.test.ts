import { describe, expect, it } from 'vitest';
import {
  optimizeVoiceAdScript,
  calculateVoiceAdOfficialPricing,
  getCommunityRadioPlaylist,
  saveVoiceAdToRadioPlaylist,
  VOICE_AD_TONES_META,
  BACKGROUND_MUSIC_META,
  CATEGORIES_META,
  VoiceAd,
} from '../src/lib/voiceAdService';
import { AD_PLACEMENT_CATALOG } from '../src/lib/countryAdvertisingPricing';

describe('Voice Ad Studio Service & Community Radio', () => {
  it('includes AUDIO_SPOT in official advertising placement catalog with 0.70 multiplier', () => {
    const audioMeta = AD_PLACEMENT_CATALOG.AUDIO_SPOT;
    expect(audioMeta).toBeDefined();
    expect(audioMeta.type).toBe('AUDIO_SPOT');
    expect(audioMeta.marketMultiplier).toBe(0.7);
    expect(audioMeta.shortLabel).toBe('Spot Radio H2W');
  });

  it('calculates official audio spot pricing consistently for Daily, Weekly, and Monthly tiers', () => {
    const daily = calculateVoiceAdOfficialPricing('GLOBAL', 'DAILY');
    const weekly = calculateVoiceAdOfficialPricing('GLOBAL', 'WEEKLY');
    const monthly = calculateVoiceAdOfficialPricing('GLOBAL', 'MONTHLY');

    expect(daily.durationDays).toBe(1);
    expect(weekly.durationDays).toBe(7);
    expect(monthly.durationDays).toBe(30);

    // List price calculation: 100 base * 0.70 multiplier * duration factor (0.2 for daily = 14)
    expect(daily.listPricePi).toBe(14);
    // Discounted with launch coefficient (0.50): 7 Pi
    expect(daily.currentPricePi).toBe(7);

    // Weekly: 100 * 0.70 * 1.0 = 70 Pi list price; 35 Pi current price
    expect(weekly.listPricePi).toBe(70);
    expect(weekly.currentPricePi).toBe(35);

    // Monthly: 100 * 0.70 * 3.6 = 252 Pi list price; 126 Pi current price
    expect(monthly.listPricePi).toBe(252);
    expect(monthly.currentPricePi).toBe(126);
  });

  it('generates a problem-solving voice script focused on client need and Pi Coin payment', async () => {
    const result = await optimizeVoiceAdScript({
      rawText: 'Bicicletta da corsa anni 80 con cambio originale Campagnolo',
      category: 'usato',
      tone: 'amichevole',
      sellerOrShopName: 'Marco P.',
      city: 'Milano',
    });

    expect(result.script).toContain('Marco P.');
    expect(result.script).toContain('Pi Coin');
    expect(result.script).toContain('Bicicletta da corsa');
    expect(result.hookNeed).toBeDefined();
    expect(result.solution).toBeDefined();
    expect(result.cta).toContain('Pi');
    expect(result.estimatedDurationSec).toBeGreaterThanOrEqual(10);
  });

  it('adapts script tone dynamically for energico and calmo modes', async () => {
    const energico = await optimizeVoiceAdScript({
      rawText: 'Sconto 30% sui formaggi di capra per sole 24 ore',
      category: 'commercio_km0',
      tone: 'energico',
      sellerOrShopName: 'Fattoria Verde',
      city: 'Bologna',
    });
    expect(energico.hookNeed).toContain('Attenzione!');

    const calmo = await optimizeVoiceAdScript({
      rawText: 'Miele di acacia biologico estratto a freddo',
      category: 'commercio_km0',
      tone: 'calmo',
      sellerOrShopName: 'Apicoltura Sole',
      city: 'Parma',
    });
    expect(calmo.hookNeed).toContain('Prenditi un minuto.');
  });

  it('provides complete tone, music, and category metadata', () => {
    expect(Object.keys(VOICE_AD_TONES_META)).toEqual(['calmo', 'energico', 'amichevole', 'professionale']);
    expect(Object.keys(BACKGROUND_MUSIC_META)).toEqual(['ambient_soft', 'beat_ritmato', 'acustico_km0', 'nessuna']);
    expect(Object.keys(CATEGORIES_META)).toEqual(['usato', 'commercio_km0', 'musica_creator', 'artigianato', 'servizi']);

    expect(VOICE_AD_TONES_META.calmo.speechRate).toBeLessThan(1.0);
    expect(VOICE_AD_TONES_META.energico.speechRate).toBeGreaterThan(1.0);
  });

  it('manages community radio playlist and supports saving new ads', () => {
    const playlist = getCommunityRadioPlaylist();
    expect(Array.isArray(playlist)).toBe(true);
    expect(playlist.length).toBeGreaterThan(0);

    const testAd: VoiceAd = {
      id: 'vad_test_custom_1',
      title: 'Test Spot Vocale Unit Test',
      category: 'artigianato',
      categoryLabel: 'Artigianato & Fatto a Mano',
      tone: 'calmo',
      bgMusic: 'ambient_soft',
      script: 'Copione di test per il player radiofonico comunitario.',
      hookNeed: 'Serve un lavoro fatto a mano?',
      solution: 'Test Solution',
      cta: 'Contatta in Pi',
      merchantOrSellerName: 'Maestro Artigiano',
      pricePi: 7,
      durationTier: 'DAILY',
      durationLabel: 'Giornaliera (24h)',
      status: 'active',
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
    };

    saveVoiceAdToRadioPlaylist(testAd);
    const updated = getCommunityRadioPlaylist();
    const found = updated.find((a) => a.id === 'vad_test_custom_1');
    expect(found).toBeDefined();
    expect(found?.title).toBe('Test Spot Vocale Unit Test');
  });
});
