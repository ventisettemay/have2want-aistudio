import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { runAiAssist } from '../server/aiAssist';
import {
  MERCHANT_AI_IDENTITY,
  MERCHANT_AI_RULES,
  auditSuggestion,
  computeMissingFields,
  runMerchantAi,
} from '../server/merchantAi';
import { handleWorkerRequest } from '../worker';

describe('Blocco 1 — Vetrina Km0 persistenza Firestore e assenza demo', () => {
  it('VetrinaKmZero usa sottoscrizione e salvataggio cloud senza prodotti isDemo', () => {
    const km0Source = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/VetrinaKmZero.tsx'),
      'utf-8'
    );
    expect(km0Source).toContain('subscribeToCloudKmZeroProducts');
    expect(km0Source).toContain('saveKmZeroProductToCloud');
    expect(km0Source).not.toContain('isDemo: true');
    expect(km0Source).toContain('!item.isDemo');
    expect(km0Source).toContain('createdAt:');
  });

  it('firestore.rules e firebase-blueprint.json includono km0_products e campi Track/Certified', () => {
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    const blueprint = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf-8')
    );

    expect(rules).toContain('function isValidKm0Product');
    expect(rules).toContain('match /km0_products/{productId}');
    expect(rules).toContain("'trackHeadline'");
    expect(rules).toContain("'certifiedHeadline'");

    expect(blueprint.firestore).toHaveProperty('/km0_products/{productId}');
    expect(blueprint.entities.TrackTrickReport.properties).toHaveProperty('trackHeadline');
    expect(blueprint.entities.TrackTrickReport.properties).toHaveProperty('certifiedHeadline');
  });
});

describe('Blocco 2 — TrackTrick a 6 sezioni', () => {
  it('runAiAssist TRACKTRICK restituisce tutte e 6 le sezioni (trueCost, trick, watch, act, track, certified)', async () => {
    const res = await runAiAssist(
      {
        targetSection: 'TRACKTRICK',
        textPrompt: 'Abbonamento fibra con vincolo 24 mesi e penale recesso anticipato',
      },
      {}
    );

    expect(res.success).toBe(true);
    expect(res.provider).toBe('local');
    expect(res.analysis).toBeDefined();

    const analysis = res.analysis!;
    for (const key of ['trueCost', 'trick', 'watch', 'act', 'track', 'certified'] as const) {
      expect(analysis[key]).toBeDefined();
      expect(typeof analysis[key].headline).toBe('string');
      expect(analysis[key].headline.length).toBeGreaterThan(0);
      expect(Array.isArray(analysis[key].points)).toBe(true);
      expect(analysis[key].points.length).toBeGreaterThan(0);
    }
  });

  it('TrackTrickPage mostra Track & Certified e salva trackHeadline/certifiedHeadline', () => {
    const pageSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/TrackTrickPage.tsx'),
      'utf-8'
    );
    expect(pageSource).toContain('Track (Andamento Nel Tempo)');
    expect(pageSource).toContain('Certified (Verifiche Documentabili)');
    expect(pageSource).toContain('trackHeadline: enriched.track.headline');
    expect(pageSource).toContain('certifiedHeadline: enriched.certified.headline');
  });
});

describe('Blocco 3 — Commerciante AI anti-allucinazione & route /api/merchant/ai', () => {
  it('espone identità e esattamente 10 regole', () => {
    expect(MERCHANT_AI_IDENTITY).toContain('Commerciante AI');
    expect(MERCHANT_AI_RULES).toHaveLength(10);
  });

  it('computeMissingFields individua con precisione i campi assenti nella bozza', () => {
    const emptyMissing = computeMissingFields({});
    expect(emptyMissing).toEqual(
      expect.arrayContaining([
        'title',
        'description',
        'price',
        'category',
        'availability',
        'deliveryMode',
        'location',
      ])
    );

    const completeMissing = computeMissingFields({
      title: 'Cassetta ortaggi misti di stagione',
      description: 'Raccolta mattutina di pomodori, zucchine e melanzane locali.',
      priceEur: 14.5,
      category: 'alimentari_km0',
      stockCount: 12,
      deliveryMode: 'Ritiro in azienda',
      location: 'Lucca',
    });
    expect(completeMissing).toEqual([]);
  });

  it('auditSuggestion blocca prezzi inventati, confronti non verificati, scorte finte, garanzie e certificazioni non dichiarate', () => {
    const result = auditSuggestion(
      {
        title: 'Olio extravergine biologico a soli 12€',
        subtitle: 'Meno caro rispetto alla concorrenza, ultimi 3 pezzi disponibili',
        description:
          'Olio DOP con garanzia totale soddisfatti o rimborsati al prezzo di mercato imbattibile.',
        cta: 'Acquista ora',
        highlights: ['Certificato ISO 9001', 'Solo 2 disponibili'],
      },
      {
        title: 'Olio extravergine artigianale',
        description: 'Bottiglia da 750ml spremuta a freddo nel nostro frantoio.',
      },
      {}
    );

    expect(result.passed).toBe(false);
    const codes = new Set(result.flags.map((f) => f.code));
    expect(codes.has('INVENTED_PRICE')).toBe(true);
    expect(codes.has('UNGROUNDED_MARKET_COMPARISON')).toBe(true);
    expect(codes.has('INVENTED_STOCK')).toBe(true);
    expect(codes.has('GUARANTEED_CLAIM')).toBe(true);
    expect(codes.has('UNDECLARED_CERTIFICATION')).toBe(true);
    expect(result.sanitizedSuggestion.title).not.toContain('12€');
  });

  it('auditSuggestion consente prezzi reali e confronti supportati da context.verifiedComparables', () => {
    const result = auditSuggestion(
      {
        title: 'Mele locali 4.5 EUR/kg',
        subtitle: 'Allineato rispetto alla concorrenza verificata',
        description: 'Raccolta settimanale con disponibilità confermata.',
        cta: 'Prenota cassetta',
        highlights: ['Prezzo 4.5 EUR'],
      },
      {
        title: 'Mele locali',
        description: 'Mele fresche di collina.',
        priceEur: 4.5,
        availability: 'Disponibile in cassetta da 3 kg',
      },
      {
        verifiedComparables: [{ title: 'Mercato locale', priceEur: 5.0, source: 'listino' }],
      }
    );

    expect(result.passed).toBe(true);
    expect(result.flags).toHaveLength(0);
  });

  it('runMerchantAi restituisce fallback deterministico verificato senza chiavi AI esterne', async () => {
    const res = await runMerchantAi(
      {
        title: 'Miele millefiori artigianale 500g',
        description: 'Produzione propria di montagna non pastorizzata.',
        priceEur: 9,
        location: 'Trento',
      },
      { channel: 'KM0' },
      {}
    );

    expect(res.success).toBe(true);
    expect(res.provider).toBe('local');
    expect(res.rulesCount).toBe(10);
    expect(res.missingFields).toContain('availability');
    expect(res.missingFields).toContain('deliveryMode');
    expect(res.audit.passed).toBe(true);
    expect(res.suggestion.title).toContain('Miele millefiori');
  });

  it('POST /api/merchant/ai su Worker valida draft obbligatorio e risponde 200', async () => {
    const badReq = new Request('https://test.example/api/merchant/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const badRes = await handleWorkerRequest(badReq, {});
    expect(badRes.status).toBe(400);

    const goodReq = new Request('https://test.example/api/merchant/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        draft: {
          title: 'Pane casereccio a lievitazione naturale',
          description: 'Cottura a legna con farine locali macinate a pietra.',
          priceEur: 4.2,
          category: 'alimentari_km0',
          availability: 'Sfornato ogni mattina',
          deliveryMode: 'Ritiro in forno',
          location: 'Bologna',
        },
        context: { channel: 'KM0' },
      }),
    });
    const goodRes = await handleWorkerRequest(goodReq, {});
    expect(goodRes.status).toBe(200);
    const payload: any = await goodRes.json();
    expect(payload.success).toBe(true);
    expect(payload.missingFields).toEqual([]);
    expect(payload.audit.passed).toBe(true);
  });
});
