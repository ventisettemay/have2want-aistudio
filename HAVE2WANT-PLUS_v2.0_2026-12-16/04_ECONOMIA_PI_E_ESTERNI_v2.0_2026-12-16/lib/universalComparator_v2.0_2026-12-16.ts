// ============================================================================
// HAVE2WANT PLUS - MOTORE DI COMPARAZIONE UNIVERSALE (MODULO 1)
// ============================================================================
// Principi vincolanti:
// 1. Indipendenza assoluta: nessuna sponsorizzazione o pagamento influenza il
//    giudizio, il punteggio qualità/prezzo o l'ordine del comparatore.
// 2. Zero dati inventati: prezzi, spedizioni, certificazioni o risparmi non
//    documentabili vengono segnalati come "dati mancanti / non verificabili".
// 3. Tutela qualitativa: un prodotto inferiore o di diversa denominazione/fascia
//    (es. Franciacorta vs Prosecco) non viene mai classificato come equivalente.
// ============================================================================

import { HaveWantListing } from '@/types';
import { GlobalProduct, GLOBAL_PHYSICAL_PRODUCTS } from './globalProductsCatalog';
import { ExternalMarketplace, getMarketplaces } from './externalMarketplaces';
import { getCachedPiRealPrice } from './piRealPriceService';

export type ComparatorChannel =
  | 'P2P'
  | 'KM0'
  | 'COMMERCIANTE'
  | 'CATALOGO_PARTNER'
  | 'FONTE_ESTERNA';

export type ComparatorSector =
  | 'ALL'
  | 'alimentari_bevande'
  | 'elettronica'
  | 'industria_bricolage'
  | 'auto_mobilita'
  | 'moda'
  | 'casa_edilizia'
  | 'energia_viaggi_servizi';

export type ProductCondition =
  | 'Nuovo'
  | 'Ricondizionato Garantito'
  | 'Usato - Ottimo'
  | 'Usato'
  | 'Fresco / Artigianale Km0'
  | 'Servizio'
  | 'Non specificata';

export type ProductMatchClassification =
  | 'IDENTICO_CONFORME'
  | 'EQUIVALENTE'
  | 'ALTERNATIVA_DIFFERENTE';

export type ComparisonCriterion =
  | 'miglior_rapporto_qp'
  | 'prezzo_piu_conveniente'
  | 'migliore_qualita'
  | 'solo_equivalenti'
  | 'risparmio_documentato'
  | 'includi_alternative';

export interface NormalizedUnitInfo {
  baseUnit: 'kg' | 'l' | 'pz' | 'm' | 'kwh' | 'gb' | 'ora';
  normalizedQuantity: number;
  rawLabel: string;
}

export interface ComparatorOfferInput {
  id: string;
  title: string;
  description?: string;
  channel: ComparatorChannel;
  sourceName: string;
  sourceUrl?: string;
  sector?: Exclude<ComparatorSector, 'ALL'>;
  categoryLabel?: string;
  brand?: string;
  isUnbranded?: boolean;
  sku?: string;
  ean?: string;
  partNumber?: string;
  pricePi?: number | null;
  shippingPi?: number | null;
  shippingKnown?: boolean;
  shippingLabel?: string;
  additionalFeesPi?: number | null;
  commercialTerms?: string;
  warranty?: string;
  condition?: ProductCondition | string;
  quantity?: number;
  unit?: string;
  specifications?: Record<string, string>;
  denominationOrGrade?: string;
  originLocation?: string;
  priceDetectedAt?: string;
  isSponsored?: boolean;
  isDemo?: boolean;
  sellerVerified?: boolean;
  ratingNote?: string;
  imageUrl?: string;
  rawPayload?: any;
}

export interface NormalizedComparatorOffer {
  id: string;
  title: string;
  description: string;
  channel: ComparatorChannel;
  channelLabel: string;
  sourceName: string;
  sourceUrl?: string;
  sector: Exclude<ComparatorSector, 'ALL'>;
  categoryLabel: string;
  brand: string | null;
  brandStatus: 'MARCA_NOTA' | 'SENZA_MARCHIO' | 'NON_DICHIARATO';
  sku?: string;
  ean?: string;
  partNumber?: string;
  basePricePi: number | null;
  shippingPi: number | null;
  shippingKnown: boolean;
  shippingLabel: string;
  additionalFeesPi: number;
  totalEstimatedPi: number | null;
  indicativeEurEquivalent: number | null;
  unitInfo: NormalizedUnitInfo | null;
  unitPricePi: number | null;
  unitPriceLabel: string | null;
  condition: ProductCondition;
  commercialTerms: string;
  warranty: string;
  specifications: Record<string, string>;
  denominations: string[];
  qualityGradeTier: number; // 1 (base/non specificato) -> 5 (certificato/top spec)
  qualityScore: number; // 0..100
  qualityAnalysis: string[];
  originLocation?: string;
  priceDetectedAt: string;
  datiMancanti: string[];
  isSponsored: boolean;
  sponsorNotice: string | null;
  isDemo: boolean;
  ratingNote: string;
  imageUrl?: string;
  rawPayload?: any;
}

export interface ComparedOfferResult {
  offer: NormalizedComparatorOffer;
  classification: ProductMatchClassification;
  classificationLabel: string;
  matchReasons: string[];
  differencesExplanation: string[];
  valueForMoneyScore: number; // 0..100 (zero influenza sponsor)
  valueForMoneyLabel: string;
  documentedSavingsPi: number | null;
  documentedSavingsUnitLabel: string | null;
  attributeDiffs: {
    attribute: string;
    referenceValue: string;
    candidateValue: string;
    status: 'uguale' | 'diverso' | 'mancante';
  }[];
  rankScore: number;
}

export interface ExternalSearchReference {
  id: string;
  marketplaceName: string;
  country: string;
  flag: string;
  title: string;
  url: string;
  hasReliableQuote: false;
  statusLabel: string;
  description: string;
}

export interface UniversalComparisonReport {
  query: string;
  sector: ComparatorSector;
  criterion: ComparisonCriterion;
  referenceOffer: NormalizedComparatorOffer | null;
  results: ComparedOfferResult[];
  counts: {
    totalConsidered: number;
    identical: number;
    equivalent: number;
    differentAlternatives: number;
    excludedNoPriceOrUnmatched: number;
  };
  externalSearchReferences: ExternalSearchReference[];
  globalWarnings: string[];
  generatedAt: string;
}

const CHANNEL_LABELS: Record<ComparatorChannel, string> = {
  P2P: 'Marketplace P2P',
  KM0: 'Filiera Agricola Km0',
  COMMERCIANTE: 'Commerciante Interno',
  CATALOGO_PARTNER: 'Catalogo Partner Fisico',
  FONTE_ESTERNA: 'Fonte Commerciale Esterna',
};

const KNOWN_BRANDS = [
  'apple',
  'samsung',
  'sony',
  'bosch',
  'makita',
  'dewalt',
  'shimano',
  'xiaomi',
  'lg',
  'philips',
  'dyson',
  'karcher',
  'ferrari',
  'berlucchi',
  'bellavista',
  'ca del bosco',
  "ca' del bosco",
  'valdobbiadene',
  'barilla',
  'de cecco',
  'lavazza',
  'illy',
  'nike',
  'adidas',
  'patagonia',
  'the north face',
  'brembo',
  'pirelli',
  'michelin',
];

const UNBRANDED_MARKERS = [
  'senza marchio',
  'senza marca',
  'no brand',
  'no-brand',
  'generico',
  'generica',
  'unbranded',
  'sfuso',
  'sfusa',
  'non marcato',
  'sottomarca',
  'private label',
  'oem',
];

// Denominazioni e metodi produttivi NON intercambiabili (regola Franciacorta vs Prosecco, DOP vs generico, ecc.)
const DISTINCT_DENOMINATION_GROUPS: {
  id: string;
  label: string;
  tier: number;
  patterns: RegExp[];
  group: 'sparkling_wine' | 'still_wine' | 'olive_oil' | 'dairy_cheese' | 'coffee' | 'motor_fuel';
}[] = [
  {
    id: 'franciacorta',
    label: 'Franciacorta DOCG (Metodo Classico)',
    tier: 5,
    patterns: [/\bfranciacorta\b/i],
    group: 'sparkling_wine',
  },
  {
    id: 'champagne',
    label: 'Champagne AOC (Metodo Champenoise)',
    tier: 5,
    patterns: [/\bchampagne\b/i],
    group: 'sparkling_wine',
  },
  {
    id: 'trentodoc',
    label: 'Trento DOC (Metodo Classico)',
    tier: 5,
    patterns: [/\btrento\s*doc\b/i, /\btrentodoc\b/i],
    group: 'sparkling_wine',
  },
  {
    id: 'prosecco',
    label: 'Prosecco (Metodo Charmat/Martinotti)',
    tier: 3,
    patterns: [/\bprosecco\b/i, /\bvaldobbiadene\b/i],
    group: 'sparkling_wine',
  },
  {
    id: 'spumante_generico',
    label: 'Spumante generico / Charmat base',
    tier: 2,
    patterns: [/\bspumante\b/i, /\bbrut\s+generico\b/i],
    group: 'sparkling_wine',
  },
  {
    id: 'olio_evo_dop',
    label: 'Olio Extravergine DOP/IGP',
    tier: 5,
    patterns: [/\bextravergine\b.*\b(?:dop|igp|bio)\b/i, /\bevo\b.*\b(?:dop|igp)\b/i],
    group: 'olive_oil',
  },
  {
    id: 'olio_evo',
    label: 'Olio Extravergine di Oliva',
    tier: 4,
    patterns: [/\bextravergine\b/i, /\bolio\s+evo\b/i],
    group: 'olive_oil',
  },
  {
    id: 'olio_semi_o_oliva_raffinato',
    label: 'Olio di semi / Olio di oliva miscelato',
    tier: 2,
    patterns: [/\bolio\s+di\s+semi\b/i, /\bolio\s+di\s+sansa\b/i, /\bolio\s+vari\b/i],
    group: 'olive_oil',
  },
];

function cleanText(raw?: string | null): string {
  return String(raw || '').trim();
}

function normalizeCode(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function tokenizeComparableText(text: string): string[] {
  const stopWords = new Set([
    'di',
    'da',
    'per',
    'con',
    'su',
    'in',
    'il',
    'lo',
    'la',
    'i',
    'gli',
    'le',
    'un',
    'una',
    'uno',
    'e',
    'ed',
    'a',
    'ad',
    'al',
    'del',
    'della',
    'dei',
    'delle',
    'nuovo',
    'usato',
    'offerta',
    'prezzo',
    'prodotto',
    'articolo',
    'senza',
    'marchio',
    'marca',
  ]);
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !stopWords.has(w));
}

export function inferSector(rawCategory?: string, text?: string): Exclude<ComparatorSector, 'ALL'> {
  const hay = `${rawCategory || ''} ${text || ''}`.toLowerCase();
  if (
    /aliment|km0|ortofrutta|olio|vino|prosecco|franciacorta|champagne|formagg|pane|farina|miele|pasta|caffe|caffè|bevande/.test(
      hay
    )
  ) {
    return 'alimentari_bevande';
  }
  if (
    /tecnologia|elettronica|informatica|iphone|samsung|sony|tablet|smartphone|pc|laptop|cuffie|robot|telefonia/.test(
      hay
    )
  ) {
    return 'elettronica';
  }
  if (/bricolage|attrezz|trapano|smerigliatrice|officina|industri|utensil|ferramenta/.test(hay)) {
    return 'industria_bricolage';
  }
  if (/motori|auto|moto|mobilita|mobilità|bici|mountain bike|monopattino|pneumatic|obd2|carpool|ricambi/.test(hay)) {
    return 'auto_mobilita';
  }
  if (/moda|abbigliamento|giacca|scarpe|zaino|vestiario|calzature/.test(hay)) {
    return 'moda';
  }
  if (/casa|arredamento|mobili|edilizia|giardino|idropulitrice|cantiere|tavoli|armadi/.test(hay)) {
    return 'casa_edilizia';
  }
  if (/energia|viagg|serviz|riparazion|manodopera|ripetizioni|consulenza|lavoro|kwh|fotovoltaic/.test(hay)) {
    return 'energia_viaggi_servizi';
  }
  return 'casa_edilizia';
}

export function normalizeCondition(raw?: string): ProductCondition {
  const v = String(raw || '').toLowerCase().trim();
  if (!v) return 'Non specificata';
  if (/ricondizionat|refurbished/.test(v)) return 'Ricondizionato Garantito';
  if (/fresco|artigianale|km\s*0|giornata/.test(v)) return 'Fresco / Artigianale Km0';
  if (/nuov|sigillat|new/.test(v)) return 'Nuovo';
  if (/ottimo|like new|pari al nuovo/.test(v)) return 'Usato - Ottimo';
  if (/usat|second|revisionare/.test(v)) return 'Usato';
  if (/servizi|consulenz|manodopera|ore/.test(v)) return 'Servizio';
  return 'Non specificata';
}

/**
 * Normalizza quantità e unità di misura verso unità canoniche (kg, l, pz, m, kwh, gb, ora)
 */
export function parseQuantityAndUnit(
  explicitQty?: number,
  explicitUnit?: string,
  textFallback?: string
): NormalizedUnitInfo | null {
  const convert = (qty: number, unitRaw: string, label: string): NormalizedUnitInfo | null => {
    if (!Number.isFinite(qty) || qty <= 0) return null;
    const u = unitRaw.toLowerCase().trim();
    if (/^(kg|kilogramm|chilogramm)/.test(u)) {
      return { baseUnit: 'kg', normalizedQuantity: Number(qty.toFixed(4)), rawLabel: label };
    }
    if (/^(g|gr|gramm)$/.test(u)) {
      return { baseUnit: 'kg', normalizedQuantity: Number((qty / 1000).toFixed(4)), rawLabel: label };
    }
    if (/^(hg|ett|etto|etti)$/.test(u)) {
      return { baseUnit: 'kg', normalizedQuantity: Number((qty / 10).toFixed(4)), rawLabel: label };
    }
    if (/^(l|lt|litr|litri)$/.test(u)) {
      return { baseUnit: 'l', normalizedQuantity: Number(qty.toFixed(4)), rawLabel: label };
    }
    if (/^(ml|millilitr)/.test(u)) {
      return { baseUnit: 'l', normalizedQuantity: Number((qty / 1000).toFixed(4)), rawLabel: label };
    }
    if (/^(cl|centilitr)/.test(u)) {
      return { baseUnit: 'l', normalizedQuantity: Number((qty / 100).toFixed(4)), rawLabel: label };
    }
    if (/^(pz|pezz|bottigli|conf|confezion|unit|set|rotoli|capsule)/.test(u)) {
      return { baseUnit: 'pz', normalizedQuantity: Number(qty.toFixed(4)), rawLabel: label };
    }
    if (/^(m|mt|metr)/.test(u)) {
      return { baseUnit: 'm', normalizedQuantity: Number(qty.toFixed(4)), rawLabel: label };
    }
    if (/^(cm|centimetr)/.test(u)) {
      return { baseUnit: 'm', normalizedQuantity: Number((qty / 100).toFixed(4)), rawLabel: label };
    }
    if (/^(kwh)$/.test(u)) {
      return { baseUnit: 'kwh', normalizedQuantity: Number(qty.toFixed(4)), rawLabel: label };
    }
    if (/^(gb)$/.test(u)) {
      return { baseUnit: 'gb', normalizedQuantity: Number(qty.toFixed(4)), rawLabel: label };
    }
    if (/^(tb)$/.test(u)) {
      return { baseUnit: 'gb', normalizedQuantity: Number((qty * 1000).toFixed(4)), rawLabel: label };
    }
    if (/^(ora|ore|h|ore_lavoro)$/.test(u)) {
      return { baseUnit: 'ora', normalizedQuantity: Number(qty.toFixed(4)), rawLabel: label };
    }
    return null;
  };

  if (explicitQty && explicitQty > 0 && explicitUnit) {
    const direct = convert(explicitQty, explicitUnit, `${explicitQty} ${explicitUnit}`);
    if (direct) return direct;
  }

  const hay = String(textFallback || '');
  if (!hay) return null;

  // Es. "6 x 750ml" o "6x0.75l"
  const packMatch = hay.match(
    /(\d+)\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*(kg|gr|g|hg|ml|cl|lt|l|litri|pezzi|pz|gb|tb|kwh)\b/i
  );
  if (packMatch) {
    const count = Number(packMatch[1]);
    const single = Number(packMatch[2].replace(',', '.'));
    const unit = packMatch[3];
    return convert(count * single, unit, `${count}x${single} ${unit}`);
  }

  const regex =
    /\b(\d+(?:[.,]\d+)?)\s*(kg|kilogrammi|grammi|gr|g|hg|etti|etto|ml|cl|lt|litri|l|pezzi|pz|confezioni|conf|bottiglie|metri|mt|m|cm|kwh|gb|tb|ore)\b/i;
  const match = hay.match(regex);
  if (match) {
    const qty = Number(match[1].replace(',', '.'));
    const unit = match[2];
    return convert(qty, unit, `${qty} ${unit}`);
  }

  return null;
}

function extractBrandInfo(input: ComparatorOfferInput): {
  brand: string | null;
  brandStatus: 'MARCA_NOTA' | 'SENZA_MARCHIO' | 'NON_DICHIARATO';
} {
  if (input.isUnbranded) {
    return { brand: null, brandStatus: 'SENZA_MARCHIO' };
  }
  const explicit = cleanText(input.brand);
  const hay = `${input.title} ${input.description || ''} ${explicit}`.toLowerCase();

  if (UNBRANDED_MARKERS.some((marker) => hay.includes(marker))) {
    return { brand: null, brandStatus: 'SENZA_MARCHIO' };
  }

  if (explicit) {
    return { brand: explicit, brandStatus: 'MARCA_NOTA' };
  }

  const found = KNOWN_BRANDS.find((b) => new RegExp(`\\b${b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(hay));
  if (found) {
    const formatted = found.replace(/\b\w/g, (c) => c.toUpperCase());
    return { brand: formatted, brandStatus: 'MARCA_NOTA' };
  }

  return { brand: null, brandStatus: 'NON_DICHIARATO' };
}

function analyzeDenominationsAndQuality(
  input: ComparatorOfferInput,
  condition: ProductCondition,
  brandStatus: 'MARCA_NOTA' | 'SENZA_MARCHIO' | 'NON_DICHIARATO',
  specs: Record<string, string>
): {
  denominations: { id: string; label: string; tier: number; group: string }[];
  qualityGradeTier: number;
  qualityScore: number;
  qualityAnalysis: string[];
  hasUnverifiedQuality: boolean;
} {
  const hay = `${input.title} ${input.description || ''} ${input.denominationOrGrade || ''} ${Object.entries(specs)
    .map(([k, v]) => `${k} ${v}`)
    .join(' ')}`;

  const matchedDenominations: { id: string; label: string; tier: number; group: string }[] = [];
  for (const denom of DISTINCT_DENOMINATION_GROUPS) {
    if (denom.patterns.some((rx) => rx.test(hay))) {
      // Per olio: non aggiungere olio_evo generico se è già olio_evo_dop
      if (denom.id === 'olio_evo' && matchedDenominations.some((d) => d.id === 'olio_evo_dop')) {
        continue;
      }
      if (denom.id === 'spumante_generico' && matchedDenominations.some((d) => d.group === 'sparkling_wine')) {
        continue;
      }
      matchedDenominations.push({
        id: denom.id,
        label: denom.label,
        tier: denom.tier,
        group: denom.group,
      });
    }
  }

  const qualityAnalysis: string[] = [];
  let score = 45; // Base neutra
  let tier = 3;

  // Condizione dichiarata
  if (condition === 'Nuovo' || condition === 'Fresco / Artigianale Km0') {
    score += 18;
    qualityAnalysis.push(`Stato dichiarato: ${condition}`);
  } else if (condition === 'Ricondizionato Garantito') {
    score += 14;
    qualityAnalysis.push('Ricondizionato con garanzia dichiarata');
  } else if (condition === 'Usato - Ottimo') {
    score += 8;
    qualityAnalysis.push('Usato in ottimo stato dichiarato');
  } else if (condition === 'Usato') {
    score += 2;
    qualityAnalysis.push('Articolo usato: verificare usura e copertura garanzia');
  } else if (condition === 'Servizio') {
    score += 10;
    qualityAnalysis.push('Servizio/prestazione: valutare ambito e tempi inclusi');
  } else {
    score -= 8;
    qualityAnalysis.push('Condizione non specificata dal venditore');
  }

  // Denominazione / qualità certificata
  if (matchedDenominations.length > 0) {
    const top = matchedDenominations.reduce((a, b) => (b.tier > a.tier ? b : a));
    tier = top.tier;
    score += (top.tier - 2) * 7;
    qualityAnalysis.push(`Denominazione / profilo: ${top.label}`);
  }

  // Certificazioni extra (DOP, IGP, BIO, IP68, Brushless, Cr-V, Garanzia)
  if (/\b(dop|igp|docg|bio|biologico|biologica)\b/i.test(hay)) {
    score += 8;
    tier = Math.max(tier, 4);
    qualityAnalysis.push('Certificazione di origine o filiera biologica dichiarata');
  }
  if (/\bbrushless\b/i.test(hay)) {
    score += 6;
    qualityAnalysis.push('Motore Brushless ad alta efficienza dichiarato');
  } else if (/\ba spazzole\b/i.test(hay)) {
    score -= 4;
    tier = Math.min(tier, 2);
    qualityAnalysis.push('Motore a spazzole (tecnologia di fascia base)');
  }
  if (input.warranty) {
    score += 6;
    qualityAnalysis.push(`Garanzia: ${input.warranty}`);
  }

  // Brand / Unbranded trasparenza
  if (brandStatus === 'SENZA_MARCHIO') {
    qualityAnalysis.push('Prodotto senza marchio (private label / generico / sfuso)');
  } else if (brandStatus === 'MARCA_NOTA') {
    score += 4;
  }

  // Completezza specifiche tecniche
  const specCount = Object.keys(specs).length;
  let hasUnverifiedQuality = false;
  if (specCount >= 3) {
    score += 8;
    qualityAnalysis.push(`${specCount} caratteristiche tecniche verificate in scheda`);
  } else if (specCount === 0 && matchedDenominations.length === 0) {
    score -= 10;
    hasUnverifiedQuality = true;
    qualityAnalysis.push('Specifiche tecniche assenti: analisi qualitativa parziale');
  }

  if (input.channel === 'KM0') {
    score += 5;
    qualityAnalysis.push('Filiera corta Km0: ritiro diretto o tracciabilità locale');
  }

  const clampedScore = Math.max(10, Math.min(98, Math.round(score)));
  return {
    denominations: matchedDenominations,
    qualityGradeTier: tier,
    qualityScore: clampedScore,
    qualityAnalysis,
    hasUnverifiedQuality,
  };
}

export function normalizeComparatorOffer(input: ComparatorOfferInput): NormalizedComparatorOffer {
  const title = cleanText(input.title) || 'Prodotto / Servizio senza titolo';
  const description = cleanText(input.description);
  const sector = input.sector || inferSector(input.categoryLabel, `${title} ${description}`);
  const condition = normalizeCondition(input.condition);
  const specs = input.specifications ? { ...input.specifications } : {};
  const { brand, brandStatus } = extractBrandInfo(input);
  const unitInfo = parseQuantityAndUnit(
    input.quantity,
    input.unit,
    `${title} ${description} ${Object.entries(specs)
      .map(([k, v]) => `${k}: ${v}`)
      .join(' ')}`
  );

  const basePricePi =
    typeof input.pricePi === 'number' && Number.isFinite(input.pricePi) && input.pricePi > 0
      ? Number(input.pricePi.toFixed(4))
      : null;

  let shippingKnown = Boolean(input.shippingKnown);
  let shippingPi: number | null =
    typeof input.shippingPi === 'number' && Number.isFinite(input.shippingPi) && input.shippingPi >= 0
      ? Number(input.shippingPi.toFixed(4))
      : null;

  if (input.channel === 'KM0' && shippingPi === null) {
    shippingPi = 0;
    shippingKnown = true;
  }
  if (shippingPi !== null) {
    shippingKnown = true;
  }

  const additionalFeesPi =
    typeof input.additionalFeesPi === 'number' && Number.isFinite(input.additionalFeesPi) && input.additionalFeesPi > 0
      ? Number(input.additionalFeesPi.toFixed(4))
      : 0;

  const totalEstimatedPi =
    basePricePi !== null
      ? Number((basePricePi + (shippingPi ?? 0) + additionalFeesPi).toFixed(4))
      : null;

  const unitPricePi =
    totalEstimatedPi !== null && unitInfo && unitInfo.normalizedQuantity > 0
      ? Number((totalEstimatedPi / unitInfo.normalizedQuantity).toFixed(4))
      : null;

  const unitPriceLabel =
    unitPricePi !== null && unitInfo ? `${unitPricePi.toFixed(2)} π / ${unitInfo.baseUnit}` : null;

  const piMarket = getCachedPiRealPrice();
  const indicativeEurEquivalent =
    totalEstimatedPi !== null && piMarket.priceEur > 0
      ? Number((totalEstimatedPi * piMarket.priceEur).toFixed(2))
      : null;

  const { denominations, qualityGradeTier, qualityScore, qualityAnalysis, hasUnverifiedQuality } =
    analyzeDenominationsAndQuality(input, condition, brandStatus, specs);

  const datiMancanti: string[] = [];
  if (basePricePi === null) {
    datiMancanti.push('Prezzo verificato non disponibile o solo su richiesta');
  }
  if (!shippingKnown && input.channel !== 'KM0') {
    datiMancanti.push('Costo esatto di spedizione non dichiarato (totale parziale)');
  }
  if (!unitInfo && (sector === 'alimentari_bevande' || sector === 'industria_bricolage' || sector === 'energia_viaggi_servizi')) {
    datiMancanti.push('Quantità o unità di misura non dichiarata (prezzo unitario non calcolabile)');
  }
  if (condition === 'Non specificata') {
    datiMancanti.push("Stato d'uso / condizione non specificata");
  }
  if (hasUnverifiedQuality) {
    datiMancanti.push('Scheda tecnica insufficiente per verifica completa qualità');
  }
  if (!input.sku && !input.ean && !input.partNumber && input.channel !== 'KM0') {
    datiMancanti.push('Codici univoci EAN / SKU / Part Number non dichiarati');
  }
  if (input.isDemo) {
    datiMancanti.push('Elemento dimostrativo: non utilizzabile come quotazione commerciale reale');
  }

  return {
    id: input.id,
    title,
    description,
    channel: input.channel,
    channelLabel: CHANNEL_LABELS[input.channel],
    sourceName: cleanText(input.sourceName) || CHANNEL_LABELS[input.channel],
    sourceUrl: input.sourceUrl,
    sector,
    categoryLabel: cleanText(input.categoryLabel) || sector,
    brand,
    brandStatus,
    sku: cleanText(input.sku) || undefined,
    ean: cleanText(input.ean) || undefined,
    partNumber: cleanText(input.partNumber) || undefined,
    basePricePi,
    shippingPi,
    shippingKnown,
    shippingLabel:
      cleanText(input.shippingLabel) ||
      (shippingPi === 0
        ? 'Ritiro diretto / spedizione gratuita (0 π)'
        : shippingPi !== null
          ? `Spedizione dichiarata: ${shippingPi.toFixed(2)} π`
          : 'Spedizione non quantificata'),
    additionalFeesPi,
    totalEstimatedPi,
    indicativeEurEquivalent,
    unitInfo,
    unitPricePi,
    unitPriceLabel,
    condition,
    commercialTerms:
      cleanText(input.commercialTerms) ||
      (input.channel === 'KM0'
        ? 'Filiera corta: consegna in sede produttore o punto concordato'
        : 'Condizioni standard P2P / venditore'),
    warranty: cleanText(input.warranty) || (condition === 'Nuovo' ? 'Garanzia legale se fatturato da commerciante' : 'Non dichiarata'),
    specifications: specs,
    denominations: denominations.map((d) => d.label),
    qualityGradeTier,
    qualityScore,
    qualityAnalysis,
    originLocation: cleanText(input.originLocation) || undefined,
    priceDetectedAt: input.priceDetectedAt || new Date().toISOString(),
    datiMancanti,
    isSponsored: Boolean(input.isSponsored),
    sponsorNotice: input.isSponsored
      ? 'Inserzione sponsorizzata — nessun vantaggio o alterazione nel giudizio del comparatore'
      : null,
    isDemo: Boolean(input.isDemo),
    ratingNote:
      cleanText(input.ratingNote) ||
      (input.channel === 'CATALOGO_PARTNER'
        ? 'Metadati catalogo partner (non recensione verificata HAVE2WANT)'
        : 'Nessuna recensione ordine verificata collegata'),
    imageUrl: input.imageUrl,
    rawPayload: input.rawPayload,
  };
}

/**
 * Classifica due offerte secondo le 3 categorie del Comparatore Universale:
 * IDENTICO_CONFORME, EQUIVALENTE, ALTERNATIVA_DIFFERENTE.
 */
export function classifyOfferPair(
  reference: NormalizedComparatorOffer,
  candidate: NormalizedComparatorOffer
): {
  classification: ProductMatchClassification;
  classificationLabel: string;
  matchReasons: string[];
  differencesExplanation: string[];
  attributeDiffs: ComparedOfferResult['attributeDiffs'];
} {
  const matchReasons: string[] = [];
  const differencesExplanation: string[] = [];

  const eanMatch = Boolean(reference.ean && candidate.ean && normalizeCode(reference.ean) === normalizeCode(candidate.ean));
  const skuMatch = Boolean(reference.sku && candidate.sku && normalizeCode(reference.sku) === normalizeCode(candidate.sku));
  const pnMatch = Boolean(
    reference.partNumber &&
      candidate.partNumber &&
      normalizeCode(reference.partNumber) === normalizeCode(candidate.partNumber)
  );
  const codeMatched = eanMatch || skuMatch || pnMatch;

  // Controllo conflitto denominazioni (es. Franciacorta vs Prosecco -> SEMPRE Alternativa Differente)
  const refDenoms = DISTINCT_DENOMINATION_GROUPS.filter((d) =>
    reference.denominations.includes(d.label)
  );
  const candDenoms = DISTINCT_DENOMINATION_GROUPS.filter((d) =>
    candidate.denominations.includes(d.label)
  );

  let denominationConflict = false;
  for (const r of refDenoms) {
    for (const c of candDenoms) {
      if (r.group === c.group && r.id !== c.id) {
        denominationConflict = true;
        differencesExplanation.push(
          `Denominazione / metodo qualitativo diverso: "${r.label}" vs "${c.label}" — prodotti non equivalenti.`
        );
      }
    }
  }

  // Costruzione matrice confronto attributi tecnici & commerciali
  const attributeDiffs: ComparedOfferResult['attributeDiffs'] = [];
  const pushAttrDiff = (attribute: string, rVal?: string | null, cVal?: string | null) => {
    const rv = cleanText(rVal);
    const cv = cleanText(cVal);
    if (!rv && !cv) return;
    attributeDiffs.push({
      attribute,
      referenceValue: rv || 'Non dichiarato',
      candidateValue: cv || 'Non dichiarato',
      status: !rv || !cv ? 'mancante' : rv.toLowerCase() === cv.toLowerCase() ? 'uguale' : 'diverso',
    });
  };

  pushAttrDiff(
    'Marca',
    reference.brand || (reference.brandStatus === 'SENZA_MARCHIO' ? 'Senza marchio' : null),
    candidate.brand || (candidate.brandStatus === 'SENZA_MARCHIO' ? 'Senza marchio' : null)
  );
  pushAttrDiff('Condizione', reference.condition, candidate.condition);
  pushAttrDiff('Spedizione', reference.shippingLabel, candidate.shippingLabel);
  pushAttrDiff('Garanzia', reference.warranty, candidate.warranty);
  pushAttrDiff('Formato / Unità', reference.unitInfo?.rawLabel, candidate.unitInfo?.rawLabel);

  const allSpecKeys = new Set([
    ...Object.keys(reference.specifications),
    ...Object.keys(candidate.specifications),
  ]);
  for (const key of allSpecKeys) {
    pushAttrDiff(key, reference.specifications[key], candidate.specifications[key]);
  }

  // Controllo degrado qualità o fascia inferiore (non deve mai essere classificato Equivalente)
  const qualityDowngrade =
    candidate.qualityGradeTier < reference.qualityGradeTier ||
    reference.qualityScore - candidate.qualityScore >= 18;

  if (qualityDowngrade) {
    differencesExplanation.push(
      `Fascia qualitativa inferiore o dati tecnici meno completi (${candidate.qualityScore}/100 rispetto a ${reference.qualityScore}/100 del riferimento).`
    );
  }

  if (reference.condition !== candidate.condition) {
    differencesExplanation.push(
      `Differenza stato: riferimento "${reference.condition}", offerta "${candidate.condition}".`
    );
  }

  if (reference.brandStatus !== candidate.brandStatus || (reference.brand && candidate.brand && reference.brand.toLowerCase() !== candidate.brand.toLowerCase())) {
    const refBrandLabel = reference.brand || (reference.brandStatus === 'SENZA_MARCHIO' ? 'Senza marchio' : 'Marca non dichiarata');
    const candBrandLabel = candidate.brand || (candidate.brandStatus === 'SENZA_MARCHIO' ? 'Senza marchio' : 'Marca non dichiarata');
    if (refBrandLabel !== candBrandLabel) {
      differencesExplanation.push(`Confronto marca: ${refBrandLabel} vs ${candBrandLabel}.`);
    }
  }

  if (
    reference.unitInfo &&
    candidate.unitInfo &&
    reference.unitInfo.baseUnit === candidate.unitInfo.baseUnit &&
    Math.abs(reference.unitInfo.normalizedQuantity - candidate.unitInfo.normalizedQuantity) > 0.001
  ) {
    differencesExplanation.push(
      `Formato diverso (${reference.unitInfo.rawLabel} vs ${candidate.unitInfo.rawLabel}), normalizzato al prezzo per ${reference.unitInfo.baseUnit}.`
    );
  }

  // Conflitto codice univoco esplicito (due EAN o Part Number chiaramente diversi)
  const explicitCodeMismatch =
    (reference.ean && candidate.ean && normalizeCode(reference.ean) !== normalizeCode(candidate.ean)) ||
    (reference.partNumber &&
      candidate.partNumber &&
      normalizeCode(reference.partNumber) !== normalizeCode(candidate.partNumber));

  // Regola 1: IDENTICO_CONFORME
  const refTokens = tokenizeComparableText(reference.title);
  const candTokens = tokenizeComparableText(candidate.title);
  const overlapCount = refTokens.filter((t) => candTokens.includes(t)).length;
  const tokenSimilarity =
    refTokens.length > 0 && candTokens.length > 0
      ? overlapCount / Math.max(refTokens.length, candTokens.length)
      : 0;

  if (
    !denominationConflict &&
    ((codeMatched && reference.condition === candidate.condition) ||
      (!explicitCodeMismatch &&
        tokenSimilarity >= 0.85 &&
        reference.condition === candidate.condition &&
        reference.brandStatus === candidate.brandStatus &&
        (!reference.brand || !candidate.brand || reference.brand.toLowerCase() === candidate.brand.toLowerCase())))
  ) {
    if (eanMatch) matchReasons.push(`EAN identico (${reference.ean})`);
    if (skuMatch) matchReasons.push(`SKU identico (${reference.sku})`);
    if (pnMatch) matchReasons.push(`Part Number identico (${reference.partNumber})`);
    if (!codeMatched) matchReasons.push('Corrispondenza esatta modello, marca e stato dichiarato');
    return {
      classification: 'IDENTICO_CONFORME',
      classificationLabel: 'Prodotto identico',
      matchReasons,
      differencesExplanation,
      attributeDiffs,
    };
  }

  // Se codice univoco coincide ma cambia la condizione (es. Nuovo vs Ricondizionato/Usato), è Equivalente se non c'è degrado grave, oppure Alternativa Differente se usato generico vs nuovo
  if (codeMatched && !denominationConflict) {
    matchReasons.push('Stesso codice identificativo di modello');
    if (candidate.condition === 'Ricondizionato Garantito' && reference.condition === 'Nuovo') {
      return {
        classification: 'EQUIVALENTE',
        classificationLabel: 'Prodotto equivalente (stesso modello ricondizionato garantito)',
        matchReasons,
        differencesExplanation,
        attributeDiffs,
      };
    }
    return {
      classification: 'ALTERNATIVA_DIFFERENTE',
      classificationLabel: 'Alternativa differente (stato o condizioni diversi)',
      matchReasons,
      differencesExplanation,
      attributeDiffs,
    };
  }

  // Conflitto denominazione, settore diverso o qualità inferiore => SEMPRE ALTERNATIVA_DIFFERENTE
  if (denominationConflict || reference.sector !== candidate.sector || qualityDowngrade) {
    if (reference.sector === candidate.sector) {
      matchReasons.push(`Stesso settore (${reference.sector}) ma non equivalente`);
    } else {
      differencesExplanation.push(`Settore differente (${reference.sector} vs ${candidate.sector})`);
    }
    return {
      classification: 'ALTERNATIVA_DIFFERENTE',
      classificationLabel: 'Alternativa differente',
      matchReasons,
      differencesExplanation,
      attributeDiffs,
    };
  }

  // Regola 2: EQUIVALENTE (stessa denominazione/funzione, qualità comparabile, nessuna degradazione)
  const sameDenomOrClean =
    (refDenoms.length === 0 && candDenoms.length === 0) ||
    refDenoms.some((r) => candDenoms.some((c) => r.id === c.id));

  const sharedSpecsCount = attributeDiffs.filter((d) => d.status === 'uguale').length;
  const specDifferences = attributeDiffs.filter(
    (d) =>
      d.status === 'diverso' &&
      !['Marca', 'Spedizione', 'Formato / Unità', 'Garanzia'].includes(d.attribute)
  );

  if (
    sameDenomOrClean &&
    reference.sector === candidate.sector &&
    candidate.qualityScore >= reference.qualityScore - 10 &&
    specDifferences.length === 0 &&
    (tokenSimilarity >= 0.4 || sharedSpecsCount >= 2)
  ) {
    matchReasons.push('Funzione equivalente e livello qualitativo verificabile compatibile');
    if (candidate.brandStatus === 'SENZA_MARCHIO' && reference.brandStatus === 'MARCA_NOTA') {
      matchReasons.push('Confronto marca vs senza marchio a parità di caratteristiche dichiarate');
    }
    return {
      classification: 'EQUIVALENTE',
      classificationLabel: 'Prodotto equivalente',
      matchReasons,
      differencesExplanation,
      attributeDiffs,
    };
  }

  // Fallback onesto: ALTERNATIVA_DIFFERENTE
  if (specDifferences.length > 0) {
    differencesExplanation.push(
      `Differenze tecniche su: ${specDifferences.map((d) => d.attribute).join(', ')}.`
    );
  }
  matchReasons.push('Prodotto affine con differenze tecniche, di marca o commerciali');
  return {
    classification: 'ALTERNATIVA_DIFFERENTE',
    classificationLabel: 'Alternativa differente',
    matchReasons,
    differencesExplanation,
    attributeDiffs,
  };
}

/**
 * Restituisce un elenco trasparente di collegamenti esterni di ricerca.
 * NON inventa mai prezzi: marca ogni voce come "Solo collegamento di ricerca — nessuna quotazione effettiva".
 */
export function buildExternalSearchReferences(
  query: string,
  countryCode = 'GLOBAL'
): ExternalSearchReference[] {
  const safeQuery = cleanText(query);
  if (!safeQuery) return [];
  const marketplaces: ExternalMarketplace[] = getMarketplaces(countryCode);
  return marketplaces.map((mp) => ({
    id: `ext_ref_${mp.id}_${encodeURIComponent(safeQuery)}`,
    marketplaceName: mp.name,
    country: mp.countryName || mp.country,
    flag: mp.flag || '🌐',
    title: `Cerca "${safeQuery}" su ${mp.name}`,
    url: mp.url.replace('{query}', encodeURIComponent(safeQuery)),
    hasReliableQuote: false,
    statusLabel: 'Solo collegamento di ricerca — nessuna quotazione effettiva',
    description: mp.description,
  }));
}

function getEffectiveComparisonCost(
  offer: NormalizedComparatorOffer,
  reference: NormalizedComparatorOffer
): { cost: number | null; basis: 'unit' | 'total' | 'none'; unitLabel: string | null } {
  if (
    offer.unitPricePi !== null &&
    reference.unitPricePi !== null &&
    offer.unitInfo &&
    reference.unitInfo &&
    offer.unitInfo.baseUnit === reference.unitInfo.baseUnit
  ) {
    return {
      cost: offer.unitPricePi,
      basis: 'unit',
      unitLabel: `π / ${offer.unitInfo.baseUnit}`,
    };
  }
  if (offer.totalEstimatedPi !== null) {
    return {
      cost: offer.totalEstimatedPi,
      basis: 'total',
      unitLabel: 'π totali stimati',
    };
  }
  return { cost: null, basis: 'none', unitLabel: null };
}

/**
 * Esegue il confronto universale tra un insieme di offerte eterogenee.
 * Garantisce che `isSponsored` non alteri in alcun modo punteggi o posizioni.
 */
export function compareOffers(params: {
  offers: ComparatorOfferInput[];
  query?: string;
  sector?: ComparatorSector;
  criterion?: ComparisonCriterion;
  referenceOfferId?: string;
  countryCode?: string;
}): UniversalComparisonReport {
  const query = cleanText(params.query);
  const sector = params.sector || 'ALL';
  const criterion = params.criterion || 'miglior_rapporto_qp';

  const normalizedAll = params.offers.map(normalizeComparatorOffer);

  // Filtro per settore e query testuale/EAN/SKU/PartNumber
  const qLower = query.toLowerCase();
  const qCode = normalizeCode(query);

  const filtered = normalizedAll.filter((item) => {
    if (sector !== 'ALL' && item.sector !== sector) {
      return false;
    }
    if (!qLower) return true;
    const hay = `${item.title} ${item.description} ${item.brand || ''} ${item.categoryLabel} ${Object.values(
      item.specifications
    ).join(' ')} ${item.denominations.join(' ')}`.toLowerCase();
    const matchesText = hay.includes(qLower) || tokenizeComparableText(qLower).every((tok) => hay.includes(tok));
    const matchesCode =
      qCode.length >= 3 &&
      (normalizeCode(item.ean).includes(qCode) ||
        normalizeCode(item.sku).includes(qCode) ||
        normalizeCode(item.partNumber).includes(qCode));
    return matchesText || matchesCode;
  });

  // Seleziona il riferimento (o quello indicato dall'utente, o l'offerta più completa con prezzo valido)
  let referenceOffer: NormalizedComparatorOffer | null = null;
  if (params.referenceOfferId) {
    referenceOffer = filtered.find((o) => o.id === params.referenceOfferId) || null;
  }
  if (!referenceOffer && filtered.length > 0) {
    const sortedForRef = [...filtered].sort((a, b) => {
      const aHasPrice = a.totalEstimatedPi !== null ? 1 : 0;
      const bHasPrice = b.totalEstimatedPi !== null ? 1 : 0;
      if (bHasPrice !== aHasPrice) return bHasPrice - aHasPrice;
      const aHasCode = a.ean || a.sku || a.partNumber ? 1 : 0;
      const bHasCode = b.ean || b.sku || b.partNumber ? 1 : 0;
      if (bHasCode !== aHasCode) return bHasCode - aHasCode;
      return b.qualityScore - a.qualityScore;
    });
    referenceOffer = sortedForRef[0];
  }

  const refCostInfo = referenceOffer ? getEffectiveComparisonCost(referenceOffer, referenceOffer) : null;

  const evaluated: ComparedOfferResult[] = [];
  let identicalCount = 0;
  let equivalentCount = 0;
  let alternativeCount = 0;
  let excludedNoPriceOrUnmatched = 0;

  // Calcola medie costo per normalizzare rapporto qualità/prezzo su base oggettiva
  const validCosts = filtered
    .map((o) => (referenceOffer ? getEffectiveComparisonCost(o, referenceOffer).cost : o.totalEstimatedPi))
    .filter((c): c is number => typeof c === 'number' && c > 0);
  const avgCost =
    validCosts.length > 0 ? validCosts.reduce((sum, v) => sum + v, 0) / validCosts.length : null;

  for (const offer of filtered) {
    if (!referenceOffer) continue;

    // Esclusione offerte prive di prezzi attendibili nei confronti economici (se criterio richiede risparmio o solo prezzo)
    if (offer.basePricePi === null) {
      excludedNoPriceOrUnmatched++;
    }

    const pair =
      offer.id === referenceOffer.id
        ? {
            classification: 'IDENTICO_CONFORME' as ProductMatchClassification,
            classificationLabel: 'Offerta di riferimento',
            matchReasons: ['Offerta base selezionata per il confronto'],
            differencesExplanation: [],
            attributeDiffs: [],
          }
        : classifyOfferPair(referenceOffer, offer);

    if (pair.classification === 'IDENTICO_CONFORME') identicalCount++;
    else if (pair.classification === 'EQUIVALENTE') equivalentCount++;
    else alternativeCount++;

    if (criterion === 'solo_equivalenti' && pair.classification === 'ALTERNATIVA_DIFFERENTE') {
      excludedNoPriceOrUnmatched++;
      continue;
    }

    // Calcolo rapporto qualità/prezzo strettamente oggettivo (ZERO dipendenza da isSponsored)
    const offerCostInfo = getEffectiveComparisonCost(offer, referenceOffer);
    let valueForMoneyScore = offer.qualityScore * 0.6;
    if (offerCostInfo.cost !== null && avgCost !== null && avgCost > 0) {
      const priceAdvantageRatio = Math.max(0.25, Math.min(2.0, avgCost / offerCostInfo.cost));
      valueForMoneyScore = Math.round(Math.min(99, Math.max(10, offer.qualityScore * 0.55 + priceAdvantageRatio * 24)));
    } else {
      valueForMoneyScore = Math.round(Math.max(5, offer.qualityScore * 0.45));
    }

    // Penalità neutra se mancano dati essenziali (prezzo o spedizione non verificati)
    if (offer.basePricePi === null) {
      valueForMoneyScore = Math.min(valueForMoneyScore, 35);
    }

    const valueForMoneyLabel =
      offer.basePricePi === null
        ? 'Non calcolabile (prezzo assente)'
        : valueForMoneyScore >= 80
          ? 'Ottimo rapporto qualità/prezzo'
          : valueForMoneyScore >= 62
            ? 'Buon rapporto qualità/prezzo'
            : 'Rapporto qualità/prezzo migliorabile';

    // Risparmio documentato SOLO se identico o equivalente, prezzi validi e stessa base (unitaria o totale)
    let documentedSavingsPi: number | null = null;
    let documentedSavingsUnitLabel: string | null = null;
    if (
      offer.id !== referenceOffer.id &&
      (pair.classification === 'IDENTICO_CONFORME' || pair.classification === 'EQUIVALENTE') &&
      refCostInfo &&
      refCostInfo.cost !== null &&
      offerCostInfo.cost !== null &&
      refCostInfo.basis === offerCostInfo.basis &&
      refCostInfo.basis !== 'none'
    ) {
      const diff = Number((refCostInfo.cost - offerCostInfo.cost).toFixed(2));
      if (diff > 0) {
        documentedSavingsPi = diff;
        documentedSavingsUnitLabel =
          offerCostInfo.basis === 'unit'
            ? `Risparmio documentato: ${diff.toFixed(2)} ${offerCostInfo.unitLabel}`
            : `Risparmio documentato su totale: ${diff.toFixed(2)} π`;
      }
    }

    // Score di ordinamento deterministico in base al criterio utente (MAI influenzato da isSponsored)
    let rankScore = valueForMoneyScore;
    if (criterion === 'prezzo_piu_conveniente') {
      rankScore = offerCostInfo.cost !== null ? 10000 - offerCostInfo.cost * 10 : -1000;
    } else if (criterion === 'migliore_qualita') {
      rankScore = offer.qualityScore * 100 - offer.datiMancanti.length * 5;
    } else if (criterion === 'risparmio_documentato') {
      rankScore = (documentedSavingsPi ?? -1) * 100 + valueForMoneyScore;
    }

    evaluated.push({
      offer,
      classification: pair.classification,
      classificationLabel: pair.classificationLabel,
      matchReasons: pair.matchReasons,
      differencesExplanation: pair.differencesExplanation,
      valueForMoneyScore,
      valueForMoneyLabel,
      documentedSavingsPi,
      documentedSavingsUnitLabel,
      attributeDiffs: pair.attributeDiffs,
      rankScore,
    });
  }

  evaluated.sort((a, b) => {
    if (b.rankScore !== a.rankScore) return b.rankScore - a.rankScore;
    // Tie-breaker deterministico indipendente da qualsiasi sponsorizzazione
    return a.offer.id.localeCompare(b.offer.id);
  });

  const globalWarnings: string[] = [];
  if (filtered.some((o) => o.isDemo)) {
    globalWarnings.push(
      'Alcune voci sono contrassegnate come dimostrative e non costituiscono offerte reali.'
    );
  }
  if (filtered.some((o) => !o.shippingKnown && o.channel !== 'KM0')) {
    globalWarnings.push(
      'Per alcune offerte il costo di spedizione non è dichiarato: il totale effettivo potrebbe variare.'
    );
  }
  const externalSearchReferences = buildExternalSearchReferences(query, params.countryCode || 'GLOBAL');
  if (externalSearchReferences.length > 0) {
    globalWarnings.push(
      'Le fonti commerciali esterne generano solo collegamenti di ricerca: non forniscono quotazioni effettive utilizzabili come prezzi garantiti.'
    );
  }

  return {
    query,
    sector,
    criterion,
    referenceOffer,
    results: evaluated,
    counts: {
      totalConsidered: filtered.length,
      identical: identicalCount,
      equivalent: equivalentCount,
      differentAlternatives: alternativeCount,
      excludedNoPriceOrUnmatched,
    },
    externalSearchReferences,
    globalWarnings,
    generatedAt: new Date().toISOString(),
  };
}

// ============================================================================
// ADATTATORI DAI CANALI REALI DELLA PIATTAFORMA
// ============================================================================

export function adaptP2PListingToComparatorOffer(listing: HaveWantListing): ComparatorOfferInput {
  const specs: Record<string, string> = {};
  if (listing.concreteExchange?.offer?.item) {
    specs['Oggetto offerto'] = listing.concreteExchange.offer.item;
  }
  if (listing.concreteExchange?.wanted?.item) {
    specs['Richiesto in cambio'] = listing.concreteExchange.wanted.item;
  }
  if (listing.intent) {
    specs['Modalità'] = listing.intent;
  }

  return {
    id: `p2p_${listing.id}`,
    title: listing.title,
    description: listing.description,
    channel: listing.isExternal ? 'FONTE_ESTERNA' : 'P2P',
    sourceName: listing.externalPortal || listing.author?.name || 'Annuncio P2P',
    sourceUrl: listing.externalUrl,
    sector: inferSector(listing.category, `${listing.title} ${listing.description}`),
    categoryLabel: listing.subcategory || listing.category || 'P2P',
    sku: listing.sku,
    ean: listing.ean,
    partNumber: listing.partNumber,
    pricePi: typeof listing.piPrice === 'number' && listing.piPrice > 0 ? listing.piPrice : null,
    shippingKnown: false,
    shippingLabel: 'Da concordare con il venditore P2P',
    condition: normalizeCondition(listing.concreteExchange?.offer?.condition),
    quantity: listing.concreteExchange?.offer?.quantity,
    unit: listing.concreteExchange?.offer?.unit,
    specifications: specs,
    originLocation: listing.city || listing.locationArea,
    priceDetectedAt: listing.createdAt || new Date().toISOString(),
    isSponsored: false,
    isDemo: Boolean(listing.isDemo),
    sellerVerified: Boolean(listing.author?.isPioneerVerified),
    ratingNote: 'Valutazioni verificate per ordine P2P in fase di completamento',
    imageUrl: listing.imageUrl,
    rawPayload: listing,
  };
}

export function adaptKmZeroProductToComparatorOffer(product: Record<string, any>): ComparatorOfferInput {
  const specs: Record<string, string> = {
    Filiera: 'Agricoltura / Artigianato Locale Km0',
  };
  if (product.location) specs['Provenienza'] = String(product.location);

  return {
    id: `km0_${product.id}`,
    title: cleanText(product.name || product.title) || 'Prodotto Km0',
    description: cleanText(product.description),
    channel: 'KM0',
    sourceName: cleanText(product.producerName) || 'Produttore Filiera Km0',
    sector: inferSector(product.category || 'alimentari_km0', `${product.name || ''} ${product.description || ''}`),
    categoryLabel: cleanText(product.category) || 'Km0',
    isUnbranded: !product.brand,
    brand: product.brand,
    sku: product.sku,
    ean: product.ean,
    partNumber: product.partNumber,
    pricePi: typeof product.pricePi === 'number' ? product.pricePi : parseFloat(product.pricePi) || null,
    shippingPi: 0,
    shippingKnown: true,
    shippingLabel: 'Ritiro diretto in azienda / Km0 (0 π spedizione)',
    commercialTerms: 'Ritiro diretto in azienda agricola o consegna di prossimità',
    condition: 'Fresco / Artigianale Km0',
    specifications: specs,
    originLocation: cleanText(product.location),
    priceDetectedAt: product.updatedAt || product.createdAt || new Date().toISOString(),
    isSponsored: false,
    isDemo: Boolean(product.isDemo),
    imageUrl: product.imageUrl,
    rawPayload: product,
  };
}

export function adaptInternalMerchantToComparatorOffer(merchant: Record<string, any>): ComparatorOfferInput {
  const priceRaw = merchant.pricePi ?? merchant.averagePricePi ?? merchant.promoPricePi;
  const parsedPrice = typeof priceRaw === 'number' ? priceRaw : parseFloat(String(priceRaw || ''));

  const specs: Record<string, string> = {};
  if (merchant.promo) specs['Promozione'] = String(merchant.promo);
  if (merchant.hours) specs['Orari'] = String(merchant.hours);
  if (merchant.city) specs['Città'] = String(merchant.city);

  return {
    id: `merchant_${merchant.id}`,
    title: cleanText(merchant.productTitle || merchant.name) || 'Attività Commerciale Interna',
    description: `${cleanText(merchant.description)} ${cleanText(merchant.promo)}`.trim(),
    channel: 'COMMERCIANTE',
    sourceName: cleanText(merchant.name) || 'Commerciante HAVE2WANT',
    sourceUrl: cleanText(merchant.website) || undefined,
    sector: inferSector(merchant.category, `${merchant.name || ''} ${merchant.description || ''}`),
    categoryLabel: cleanText(merchant.category) || 'Commerciante',
    brand: merchant.brand,
    sku: merchant.sku,
    ean: merchant.ean,
    partNumber: merchant.partNumber,
    pricePi: Number.isFinite(parsedPrice) && parsedPrice > 0 ? parsedPrice : null,
    shippingKnown: Boolean(merchant.shippingKnown),
    shippingPi: typeof merchant.shippingPi === 'number' ? merchant.shippingPi : null,
    shippingLabel: cleanText(merchant.shippingLabel) || 'Ritiro in negozio o condizioni del commerciante',
    commercialTerms: cleanText(merchant.hours) ? `Orari: ${merchant.hours}` : 'Vendita diretta commerciante',
    condition: normalizeCondition(merchant.condition || 'Nuovo'),
    specifications: specs,
    originLocation: cleanText(merchant.city),
    priceDetectedAt: merchant.updatedAt || merchant.createdAt || new Date().toISOString(),
    isSponsored: Boolean(merchant.isSponsored || merchant.adType),
    isDemo: Boolean(merchant.isDemo),
    imageUrl: merchant.flyerUrl || merchant.imageUrl,
    rawPayload: merchant,
  };
}

export function adaptGlobalProductToComparatorOffer(product: GlobalProduct): ComparatorOfferInput {
  return {
    id: `cat_${product.id}`,
    title: product.title,
    description: product.categoryLabel,
    channel: 'CATALOGO_PARTNER',
    sourceName: product.store,
    sourceUrl: product.rawUrl,
    sector: inferSector(product.category, product.title),
    categoryLabel: product.categoryLabel,
    sku: product.sku,
    ean: product.ean,
    partNumber: product.partNumber,
    pricePi: product.pricePi,
    shippingPi: 3.0, // Costo spedizione standard dichiarato in GlobalMarketplaceView per ordini catalogo
    shippingKnown: true,
    shippingLabel: `${product.shipping} (+3.00 π stimati)`,
    condition: product.condition,
    warranty: product.specifications?.Garanzia || undefined,
    specifications: product.specifications,
    priceDetectedAt: new Date().toISOString(),
    isSponsored: false,
    isDemo: false,
    ratingNote: 'Valutazione indicativa del catalogo partner (non recensione verificata HAVE2WANT)',
    imageUrl: product.imageUrl,
    rawPayload: product,
  };
}

export function collectUnifiedComparatorOffers(params: {
  listings?: HaveWantListing[];
  kmZeroProducts?: Record<string, any>[];
  internalMerchants?: Record<string, any>[];
  globalProducts?: GlobalProduct[];
}): ComparatorOfferInput[] {
  const offers: ComparatorOfferInput[] = [];
  for (const l of params.listings || []) {
    if (l && l.title) offers.push(adaptP2PListingToComparatorOffer(l));
  }
  for (const km0 of params.kmZeroProducts || []) {
    if (km0 && (km0.name || km0.title) && !km0.isDemo) {
      offers.push(adaptKmZeroProductToComparatorOffer(km0));
    }
  }
  for (const m of params.internalMerchants || []) {
    if (m && m.name && !m.isDemo) {
      offers.push(adaptInternalMerchantToComparatorOffer(m));
    }
  }
  for (const gp of params.globalProducts || GLOBAL_PHYSICAL_PRODUCTS) {
    offers.push(adaptGlobalProductToComparatorOffer(gp));
  }
  return offers;
}
