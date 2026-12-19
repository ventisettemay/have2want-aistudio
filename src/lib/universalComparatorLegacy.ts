// Comparatore universale: identico, equivalente, alternativo.
// Non inventa qualità né prezzi: lavora solo su attributi verificabili presenti.

import { computeUnitPrice, normalizeUnit, parseQuantity } from './priceComparator';

export type ComparisonCategory = 'IDENTICO' | 'EQUIVALENTE' | 'ALTERNATIVO';
export type ComparisonCriterion = 'PREZZO' | 'QUALITA' | 'QUALITA_PREZZO';

export interface OfferAttributes {
  brand?: string;
  denomination?: string;
  origin?: string;
  material?: string;
  productionMethod?: string;
  condition?: 'nuovo' | 'usato' | 'ricondizionato';
  certifications?: string[];
  specs?: Record<string, string | number>;
}

export interface OfferExtraCosts {
  shipping?: number;
  other?: number;
}

export interface CommercialOffer {
  id: string;
  source: string;
  title: string;
  price: number;
  currency: string;
  quantity: number;
  unit: string;
  unitPrice: number | null;
  extraCosts: OfferExtraCosts;
  totalPrice: number;
  availability: 'disponibile' | 'non_disponibile' | 'sconosciuta';
  retrievedAt?: string;
  url?: string;
  ean?: string;
  sku?: string;
  partNumber?: string;
  attributes: OfferAttributes;
}

export interface ClassifiedOffer extends CommercialOffer {
  category: ComparisonCategory;
  qualityScore: number | null;
  qualityPriceRatio: number | null;
  differences: string[];
  missingData: string[];
}

export interface UniversalComparisonResult {
  query: string;
  criterion: ComparisonCriterion;
  reference: ClassifiedOffer | null;
  offers: ClassifiedOffer[];
  groups: { identici: ClassifiedOffer[]; equivalenti: ClassifiedOffer[]; alternativi: ClassifiedOffer[] };
  best: ClassifiedOffer | null;
  missingData: string[];
  note: string;
}

const DENOMINATIONS = [
  'docg', 'doc', 'igt', 'dop', 'igp', 'stg', 'bio', 'biologico',
  'franciacorta', 'prosecco', 'champagne', 'barolo', 'chianti',
];

function normalize(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function asNumber(value: unknown): number | null {
  const parsed = Number(String(value ?? '').replace(',', '.'));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function normalizeOffer(raw: Record<string, any>, source = 'INTERNO'): CommercialOffer | null {
  const price = asNumber(raw?.price ?? raw?.pricePi);
  if (price === null) return null;
  const quantity = parseQuantity(raw?.quantity ?? raw?.packageQuantity ?? raw?.weight);
  const shipping = asNumber(raw?.shippingCost ?? raw?.extraCosts?.shipping) || 0;
  const other = asNumber(raw?.otherCosts ?? raw?.extraCosts?.other) || 0;
  return {
    id: String(raw?.id ?? raw?.title ?? ''),
    source: String(raw?.source || source),
    title: String(raw?.title ?? raw?.name ?? ''),
    price,
    currency: String(raw?.currency || 'PI'),
    quantity: quantity.quantity,
    unit: normalizeUnit(raw?.unit ?? raw?.unitOfMeasure) || quantity.unit,
    unitPrice: computeUnitPrice(price, quantity.quantity),
    extraCosts: { shipping, other },
    totalPrice: Number((price + shipping + other).toFixed(4)),
    availability: raw?.availability === 'disponibile' || raw?.availability === 'non_disponibile'
      ? raw.availability
      : 'sconosciuta',
    retrievedAt: typeof raw?.retrievedAt === 'string' ? raw.retrievedAt : undefined,
    url: raw?.url ? String(raw.url) : undefined,
    ean: raw?.ean ? String(raw.ean).toLowerCase() : undefined,
    sku: raw?.sku ? String(raw.sku).toLowerCase() : undefined,
    partNumber: raw?.partNumber ? String(raw.partNumber).toLowerCase() : undefined,
    attributes: {
      brand: raw?.brand ?? raw?.attributes?.brand,
      denomination: raw?.denomination ?? raw?.attributes?.denomination,
      origin: raw?.origin ?? raw?.attributes?.origin,
      material: raw?.material ?? raw?.attributes?.material,
      productionMethod: raw?.productionMethod ?? raw?.attributes?.productionMethod,
      condition: raw?.condition ?? raw?.attributes?.condition,
      certifications: Array.isArray(raw?.certifications)
        ? raw.certifications
        : Array.isArray(raw?.attributes?.certifications)
          ? raw.attributes.certifications
          : undefined,
      specs: raw?.specs ?? raw?.attributes?.specs,
    },
  };
}

export function detectDenominations(text: unknown): string[] {
  const tokens = new Set(normalize(text).split(' '));
  return DENOMINATIONS.filter((token) => tokens.has(token));
}

export function scoreQuality(offer: CommercialOffer): number | null {
  const attrs = offer.attributes || {};
  let points = 0;
  let evaluated = 0;

  const certifications = (attrs.certifications || []).filter(Boolean);
  if (certifications.length) {
    points += Math.min(40, certifications.length * 20);
    evaluated += 1;
  }
  if (attrs.denomination) {
    points += 20;
    evaluated += 1;
  }
  if (attrs.origin) {
    points += 15;
    evaluated += 1;
  }
  if (attrs.productionMethod) {
    points += 10;
    evaluated += 1;
  }
  if (attrs.condition === 'nuovo') {
    points += 15;
    evaluated += 1;
  } else if (attrs.condition === 'ricondizionato') {
    points += 8;
    evaluated += 1;
  } else if (attrs.condition === 'usato') {
    points += 4;
    evaluated += 1;
  }

  if (!evaluated) return null;
  return Math.min(100, Math.round((points / 75) * 100));
}

function sameIdentifier(a: CommercialOffer, b: CommercialOffer): boolean {
  if (a.ean && b.ean && a.ean === b.ean) return true;
  if (a.sku && b.sku && a.sku === b.sku) return true;
  if (a.partNumber && b.partNumber && a.partNumber === b.partNumber) return true;
  return false;
}

function materialDifferences(a: CommercialOffer, b: CommercialOffer): string[] {
  const diffs: string[] = [];
  const attrsA = a.attributes || {};
  const attrsB = b.attributes || {};

  const denomA = normalize(attrsA.denomination);
  const denomB = normalize(attrsB.denomination);
  if (denomA && denomB && denomA !== denomB) {
    diffs.push(`Denominazione diversa: ${attrsA.denomination} contro ${attrsB.denomination}.`);
  }
  const originA = normalize(attrsA.origin);
  const originB = normalize(attrsB.origin);
  if (originA && originB && originA !== originB) {
    diffs.push(`Provenienza diversa: ${attrsA.origin} contro ${attrsB.origin}.`);
  }
  const methodA = normalize(attrsA.productionMethod);
  const methodB = normalize(attrsB.productionMethod);
  if (methodA && methodB && methodA !== methodB) {
    diffs.push(`Metodo di produzione diverso: ${attrsA.productionMethod} contro ${attrsB.productionMethod}.`);
  }
  if (attrsA.condition && attrsB.condition && attrsA.condition !== attrsB.condition) {
    diffs.push(`Condizione diversa: ${attrsA.condition} contro ${attrsB.condition}.`);
  }
  if (a.unit && b.unit && a.unit !== b.unit) {
    diffs.push(`Unità non confrontabili: ${a.unit} contro ${b.unit}.`);
  }
  return diffs;
}

export function classifyOffer(
  offer: CommercialOffer,
  reference: CommercialOffer
): { category: ComparisonCategory; differences: string[] } {
  if (offer.id === reference.id && offer.source === reference.source) {
    return { category: 'IDENTICO', differences: [] };
  }
  if (sameIdentifier(offer, reference)) {
    return { category: 'IDENTICO', differences: [] };
  }

  const differences = materialDifferences(offer, reference);
  const qualityA = scoreQuality(reference);
  const qualityB = scoreQuality(offer);
  const qualityGap = qualityA !== null && qualityB !== null ? qualityA - qualityB : 0;

  const sameUnit = !offer.unit || !reference.unit || offer.unit === reference.unit;
  const sameFamily = normalize(offer.title).split(' ').some((token) =>
    token.length > 3 && normalize(reference.title).includes(token)
  );

  const equivalent = differences.length === 0 && sameUnit && sameFamily && qualityGap <= 20;
  if (equivalent) {
    return { category: 'EQUIVALENTE', differences: [] };
  }

  if (qualityGap > 20) {
    differences.push(
      `Qualità non allineata: ${qualityA} contro ${qualityB}. Non è presentabile come equivalente.`
    );
  }
  if (!differences.length) {
    differences.push('Caratteristiche non sufficienti per dichiarare equivalenza.');
  }
  return { category: 'ALTERNATIVO', differences };
}

function sortByCriterion(offers: ClassifiedOffer[], criterion: ComparisonCriterion): ClassifiedOffer[] {
  const sorted = [...offers];
  if (criterion === 'QUALITA') {
    sorted.sort((a, b) => (b.qualityScore ?? -1) - (a.qualityScore ?? -1) || a.totalPrice - b.totalPrice);
  } else if (criterion === 'QUALITA_PREZZO') {
    sorted.sort((a, b) => (b.qualityPriceRatio ?? -1) - (a.qualityPriceRatio ?? -1));
  } else {
    sorted.sort((a, b) => {
      const aValue = a.unitPrice ?? a.totalPrice;
      const bValue = b.unitPrice ?? b.totalPrice;
      return aValue - bValue;
    });
  }
  return sorted;
}

export function buildUniversalComparison(input: {
  query: string;
  offers?: Record<string, any>[];
  referenceId?: string;
  criterion?: ComparisonCriterion;
}): UniversalComparisonResult {
  const criterion = input.criterion || 'PREZZO';
  const normalized = (input.offers || [])
    .map((raw) => normalizeOffer(raw))
    .filter((offer): offer is CommercialOffer => Boolean(offer));

  const empty: UniversalComparisonResult = {
    query: String(input.query || ''),
    criterion,
    reference: null,
    offers: [],
    groups: { identici: [], equivalenti: [], alternativi: [] },
    best: null,
    missingData: [],
    note: 'Nessuna offerta disponibile: nessun confronto viene stimato.',
  };
  if (!normalized.length) return empty;

  const reference =
    normalized.find((offer) => offer.id === input.referenceId) ||
    [...normalized].sort((a, b) => (a.unitPrice ?? a.totalPrice) - (b.unitPrice ?? b.totalPrice))[0];

  const classified: ClassifiedOffer[] = normalized.map((offer) => {
    const { category, differences } = classifyOffer(offer, reference);
    const qualityScore = scoreQuality(offer);
    const qualityPriceRatio =
      qualityScore !== null && offer.unitPrice ? Number((qualityScore / offer.unitPrice).toFixed(3)) : null;
    const missingData: string[] = [];
    if (!offer.retrievedAt) missingData.push('data di rilevazione assente');
    if (offer.availability === 'sconosciuta') missingData.push('disponibilità non dichiarata');
    if (qualityScore === null) missingData.push('attributi di qualità assenti');
    if (offer.extraCosts.shipping === 0 && offer.extraCosts.other === 0) missingData.push('costi accessori non indicati');
    return { ...offer, category, qualityScore, qualityPriceRatio, differences, missingData };
  });

  const sorted = sortByCriterion(classified, criterion);
  const groups = {
    identici: sorted.filter((o) => o.category === 'IDENTICO'),
    equivalenti: sorted.filter((o) => o.category === 'EQUIVALENTE'),
    alternativi: sorted.filter((o) => o.category === 'ALTERNATIVO'),
  };

  const comparable = sorted.filter((o) => o.unitPrice !== null);
  const best = criterion === 'QUALITA'
    ? comparable.find((o) => o.qualityScore !== null) || null
    : comparable[0] || null;

  const globalMissing: string[] = [];
  if (sorted.some((o) => !o.retrievedAt)) globalMissing.push('Alcune offerte non indicano la data di rilevazione.');
  if (sorted.some((o) => o.qualityScore === null)) globalMissing.push('Per alcune offerte mancano attributi verificabili di qualità.');
  if (sorted.some((o) => o.availability === 'sconosciuta')) globalMissing.push('La disponibilità non è dichiarata per tutte le offerte.');

  const label =
    criterion === 'QUALITA' ? 'qualità' : criterion === 'QUALITA_PREZZO' ? 'rapporto qualità/prezzo' : 'prezzo unitario';

  return {
    query: String(input.query || ''),
    criterion,
    reference: classified.find((o) => o.id === reference.id) || null,
    offers: sorted,
    groups,
    best,
    missingData: globalMissing,
    note: `Ordinamento per ${label}. ${groups.identici.length} identici, ${groups.equivalenti.length} equivalenti, ${groups.alternativi.length} alternativi.`,
  };
}
