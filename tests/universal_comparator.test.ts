import { describe, it, expect } from 'vitest';
import {
  normalizeComparatorOffer,
  classifyOfferPair,
  compareOffers,
  buildExternalSearchReferences,
  parseQuantityAndUnit,
  collectUnifiedComparatorOffers,
  ComparatorOfferInput,
} from '../src/lib/universalComparator';
import { GlobalProduct } from '../src/lib/globalProductsCatalog';
import { HaveWantListing } from '../src/types';

describe('Comparatore Universale HAVE2WANT PLUS', () => {
  it('normalizza unità di misura diverse (g/kg, ml/l, pezzi) e calcola il prezzo unitario reale', () => {
    const unitWeight = parseQuantityAndUnit(undefined, undefined, 'Farina macinata a pietra 500 g');
    expect(unitWeight).toEqual({
      baseUnit: 'kg',
      normalizedQuantity: 0.5,
      rawLabel: '500 g',
    });

    const unitVol = parseQuantityAndUnit(undefined, undefined, 'Olio extravergine 750ml bottiglia');
    expect(unitVol).toEqual({
      baseUnit: 'l',
      normalizedQuantity: 0.75,
      rawLabel: '750 ml',
    });

    const km0 = normalizeComparatorOffer({
      id: 'o_500g',
      title: 'Farina Bio Tipo 1 500 g',
      channel: 'KM0',
      sourceName: 'Mulino Locale',
      pricePi: 4,
      shippingPi: 0,
      condition: 'Fresco / Artigianale Km0',
      specifications: { Macinazione: 'A pietra', Tipo: 'Tipo 1' },
    });
    expect(km0.unitPricePi).toBeCloseTo(8, 2);
    expect(km0.unitPriceLabel).toBe('8.00 π / kg');

    const pack1kg = normalizeComparatorOffer({
      id: 'o_1kg',
      title: 'Farina Bio Tipo 1 1 kg',
      channel: 'COMMERCIANTE',
      sourceName: 'Bottega Centro',
      pricePi: 6,
      shippingPi: 1,
      shippingKnown: true,
      condition: 'Nuovo',
      specifications: { Macinazione: 'A pietra', Tipo: 'Tipo 1' },
    });
    expect(pack1kg.totalEstimatedPi).toBe(7);
    expect(pack1kg.unitPricePi).toBeCloseTo(7, 2);
    expect(pack1kg.unitPriceLabel).toBe('7.00 π / kg');
  });

  it('riconosce prodotti identici tramite EAN/SKU/Part Number a parità di stato', () => {
    const ref = normalizeComparatorOffer({
      id: 'ref_1',
      title: 'Trapano Percussione Brushless 18V',
      channel: 'CATALOGO_PARTNER',
      sourceName: 'eBay Partner Network',
      ean: '3165140982108',
      sku: 'H2W-BRC-DRL-18V',
      pricePi: 18,
      shippingPi: 3,
      condition: 'Nuovo',
      specifications: { Motore: 'Brushless', Coppia: '65 Nm' },
    });

    const cand = normalizeComparatorOffer({
      id: 'cand_1',
      title: 'Trapano 18V Brushless Hub Europa',
      channel: 'COMMERCIANTE',
      sourceName: 'Ferramenta Pi',
      ean: '3165140982108',
      pricePi: 16,
      shippingPi: 2,
      shippingKnown: true,
      condition: 'Nuovo',
      specifications: { Motore: 'Brushless', Coppia: '65 Nm' },
    });

    const pair = classifyOfferPair(ref, cand);
    expect(pair.classification).toBe('IDENTICO_CONFORME');
    expect(pair.matchReasons.some((r) => r.includes('EAN identico'))).toBe(true);
  });

  it('NON classifica mai Franciacorta e Prosecco come equivalenti, spiegando le differenze', () => {
    const franciacorta = normalizeComparatorOffer({
      id: 'vino_fc',
      title: 'Franciacorta DOCG Brut 750ml',
      channel: 'COMMERCIANTE',
      sourceName: 'Enoteca Valcalepio',
      sector: 'alimentari_bevande',
      pricePi: 28,
      shippingPi: 0,
      condition: 'Nuovo',
      specifications: { Denominazione: 'DOCG', Metodo: 'Classico', Formato: '750ml' },
    });

    const prosecco = normalizeComparatorOffer({
      id: 'vino_pr',
      title: 'Prosecco DOC Extra Dry 750ml',
      channel: 'COMMERCIANTE',
      sourceName: 'Enoteca Veneta',
      sector: 'alimentari_bevande',
      pricePi: 11,
      shippingPi: 0,
      condition: 'Nuovo',
      specifications: { Denominazione: 'DOC', Metodo: 'Charmat', Formato: '750ml' },
    });

    const pair = classifyOfferPair(franciacorta, prosecco);
    expect(pair.classification).toBe('ALTERNATIVA_DIFFERENTE');
    expect(
      pair.differencesExplanation.some((d) => /Franciacorta/i.test(d) && /Prosecco/i.test(d))
    ).toBe(true);

    const report = compareOffers({
      offers: [
        {
          id: 'vino_fc',
          title: 'Franciacorta DOCG Brut 750ml',
          channel: 'COMMERCIANTE',
          sourceName: 'Enoteca A',
          sector: 'alimentari_bevande',
          pricePi: 28,
          shippingPi: 0,
          condition: 'Nuovo',
          specifications: { Metodo: 'Classico' },
        },
        {
          id: 'vino_pr',
          title: 'Prosecco DOC Extra Dry 750ml',
          channel: 'COMMERCIANTE',
          sourceName: 'Enoteca B',
          sector: 'alimentari_bevande',
          pricePi: 11,
          shippingPi: 0,
          condition: 'Nuovo',
          specifications: { Metodo: 'Charmat' },
        },
      ],
      referenceOfferId: 'vino_fc',
      criterion: 'risparmio_documentato',
    });

    const proseccoRes = report.results.find((r) => r.offer.id === 'vino_pr');
    expect(proseccoRes?.classification).toBe('ALTERNATIVA_DIFFERENTE');
    // Nessun "risparmio documentato" fasullo tra prodotti non equivalenti
    expect(proseccoRes?.documentedSavingsPi).toBeNull();
  });

  it('blocca un prodotto di qualità inferiore dall essere classificato equivalente', () => {
    const proBrushless = normalizeComparatorOffer({
      id: 'tool_pro',
      title: 'Bosch Trapano Professionale Brushless 18V 65Nm',
      channel: 'COMMERCIANTE',
      sourceName: 'Ferramenta Pro',
      pricePi: 22,
      shippingPi: 2,
      condition: 'Nuovo',
      warranty: '24 mesi',
      specifications: { Motore: 'Brushless', Coppia: '65 Nm', Batteria: '2x Litio' },
    });

    const lowQualityUnverified = normalizeComparatorOffer({
      id: 'tool_low',
      title: 'Trapano a spazzole usato senza marchio',
      channel: 'P2P',
      sourceName: 'Privato',
      pricePi: 8,
      condition: 'Usato',
    });

    const pair = classifyOfferPair(proBrushless, lowQualityUnverified);
    expect(pair.classification).toBe('ALTERNATIVA_DIFFERENTE');
    expect(pair.differencesExplanation.length).toBeGreaterThan(0);
    expect(lowQualityUnverified.datiMancanti.length).toBeGreaterThan(0);
  });

  it('supporta confronto tra prodotto di marca e senza marchio equivalente a parità di specifiche', () => {
    const branded: ComparatorOfferInput = {
      id: 'brand_item',
      title: 'Bosch Cavo Ricarica USB-C Intrecciato 2m 100W',
      brand: 'Bosch',
      channel: 'CATALOGO_PARTNER',
      sourceName: 'Partner Store',
      sector: 'elettronica',
      pricePi: 12,
      shippingPi: 2,
      condition: 'Nuovo',
      specifications: { Potenza: '100W', Lunghezza: '2m', Rivestimento: 'Nylon' },
    };

    const unbranded: ComparatorOfferInput = {
      id: 'unbranded_item',
      title: 'Cavo Ricarica USB-C Intrecciato 2m 100W senza marchio',
      isUnbranded: true,
      channel: 'COMMERCIANTE',
      sourceName: 'Mercatino Elettronica',
      sector: 'elettronica',
      pricePi: 7,
      shippingPi: 2,
      condition: 'Nuovo',
      specifications: { Potenza: '100W', Lunghezza: '2m', Rivestimento: 'Nylon' },
    };

    const report = compareOffers({
      offers: [branded, unbranded],
      referenceOfferId: 'brand_item',
      criterion: 'risparmio_documentato',
    });

    const unbrandedRes = report.results.find((r) => r.offer.id === 'unbranded_item');
    expect(unbrandedRes?.offer.brandStatus).toBe('SENZA_MARCHIO');
    expect(unbrandedRes?.classification).toBe('EQUIVALENTE');
    expect(unbrandedRes?.documentedSavingsPi).toBeCloseTo(2.5, 2);
    expect(unbrandedRes?.documentedSavingsUnitLabel).toContain('π / m');
  });

  it('garantisce che le inserzioni sponsorizzate non ottengano alcun vantaggio nei punteggi o nell ordine', () => {
    const organicBetter: ComparatorOfferInput = {
      id: 'organic_best',
      title: 'Olio Extravergine DOP 1L',
      channel: 'KM0',
      sourceName: 'Frantoio Sociale',
      sector: 'alimentari_bevande',
      pricePi: 14,
      shippingPi: 0,
      condition: 'Fresco / Artigianale Km0',
      specifications: { Origine: 'DOP', Acidita: '0.2%' },
      isSponsored: false,
    };

    const sponsoredWorse: ComparatorOfferInput = {
      id: 'sponsored_worse',
      title: 'Olio Extravergine DOP 1L',
      channel: 'COMMERCIANTE',
      sourceName: 'Sponsor Shop',
      sector: 'alimentari_bevande',
      pricePi: 22,
      shippingPi: 3,
      condition: 'Nuovo',
      specifications: { Origine: 'DOP', Acidita: '0.2%' },
      isSponsored: true,
    };

    const report = compareOffers({
      offers: [sponsoredWorse, organicBetter],
      criterion: 'miglior_rapporto_qp',
    });

    expect(report.results[0].offer.id).toBe('organic_best');
    expect(report.results[1].offer.id).toBe('sponsored_worse');
    expect(report.results[1].offer.sponsorNotice).toContain('nessun vantaggio');
  });

  it('segnala dati mancanti e non inventa mai quotazioni per le fonti esterne', () => {
    const refs = buildExternalSearchReferences('iPhone 13', 'IT');
    expect(refs.length).toBeGreaterThan(0);
    for (const r of refs) {
      expect(r.hasReliableQuote).toBe(false);
      expect(r.statusLabel).toContain('nessuna quotazione effettiva');
      expect(r.url).toContain('iPhone%2013');
    }

    const report = compareOffers({
      offers: [
        {
          id: 'missing_all',
          title: 'Generatore senza prezzo',
          channel: 'P2P',
          sourceName: 'Utente Test',
        },
      ],
      query: 'Generatore',
      countryCode: 'IT',
    });

    expect(report.results[0].offer.basePricePi).toBeNull();
    expect(report.results[0].offer.datiMancanti.length).toBeGreaterThanOrEqual(3);
    expect(report.globalWarnings.some((w) => w.includes('solo collegamenti di ricerca'))).toBe(true);
  });

  it('unifica correttamente annunci P2P, Km0, commercianti interni e catalogo partner', () => {
    const listings: HaveWantListing[] = [
      {
        id: 'l1',
        intent: 'VENDO',
        title: 'Zaino Tattico 45L usato',
        description: 'Zaino ottimo stato',
        category: 'abbigliamento_accessori',
        subcategory: 'accessori_moda',
        piPrice: 5.5,
        author: {
          name: 'Marco',
          username: 'marco',
          avatar: '',
          reputation: 0,
          isPioneerVerified: true,
          city: 'Milano',
        },
        locationArea: 'Milano',
        createdAt: '2026-12-15T10:00:00Z',
        tags: [],
        status: 'active',
      },
    ];
    const kmZeroProducts = [
      { id: 'k1', name: 'Miele di Acacia Km0 500g', pricePi: 6, location: 'Bergamo', isDemo: false },
      { id: 'k_demo', name: 'Prodotto Demo Scartato', pricePi: 1, isDemo: true },
    ];
    const merchants = [
      { id: 'm1', name: 'Bottega Alpina', category: 'alimentari', pricePi: 9, city: 'Brescia' },
    ];
    const globalCatalog: GlobalProduct[] = [
      {
        id: 'g1',
        title: 'Zaino Tattico Modulare 45L MOLLE',
        category: 'moda',
        categoryLabel: 'Zaini & Viaggio',
        pricePi: 8.4,
        formattedPrice: '8.40 π',
        imageUrl: '',
        condition: 'Nuovo',
        shipping: 'Express',
        store: 'eBay Partner Network',
        countryCode: 'GLOBAL',
        rating: 4.9,
        reviewsCount: 100,
        rawUrl: 'https://example.com',
        sku: 'SKU-45L',
        ean: '4046872310454',
        partNumber: 'TAC-45',
        specifications: { Capienza: '45 Litri' },
        isPhysicalProduct: true,
      },
    ];

    const unified = collectUnifiedComparatorOffers({
      listings,
      kmZeroProducts,
      internalMerchants: merchants,
      globalProducts: globalCatalog,
    });

    expect(unified.map((u) => u.channel)).toEqual(['P2P', 'KM0', 'COMMERCIANTE', 'CATALOGO_PARTNER']);
    expect(unified.some((u) => u.id === 'km0_k_demo')).toBe(false);
  });
});
