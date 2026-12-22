// Comparatore prezzi: annunci P2P, prodotti Km0 e risultati di mercati esterni.
// Non stima e non inventa nulla: se un'offerta non ha un prezzo numerico o una
// unità confrontabile, viene esclusa e segnalata come dato non disponibile.

export type OfferSource = 'P2P' | 'KM0' | 'EXTERNAL';

export interface PriceOffer {
  id: string;
  source: OfferSource;
  title: string;
  price: number;
  currency: string;
  quantity: number;
  unit: string;
  unitPrice: number | null;
  sku?: string;
  ean?: string;
  partNumber?: string;
  url?: string;
}

export type MatchKind = 'EAN' | 'SKU' | 'PartNumber' | 'nome' | 'nessuno';

export interface ComparisonResult {
  query: string;
  matchedBy: MatchKind;
  offers: PriceOffer[];
  best: PriceOffer | null;
  spreadPct: number | null;
  comparable: boolean;
  unavailableExternal: number;
  note: string;
}

const UNIT_ALIASES: Record<string, string> = {
  kg: 'kg', chili: 'kg', chilogrammi: 'kg', kilogrammi: 'kg',
  g: 'g', gr: 'g', grammi: 'g',
  l: 'L', lt: 'L', litri: 'L', litro: 'L',
  ml: 'ml', cl: 'cl',
  pz: 'pz', pezzi: 'pz', pezzo: 'pz', unita: 'pz', confezione: 'pz',
  m: 'm', metri: 'm', mq: 'mq', mc: 'mc',
};

function normalizeText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeUnit(value: unknown): string {
  const key = normalizeText(value).replace(/\.$/, '');
  return UNIT_ALIASES[key] || key || '';
}

export function parseQuantity(value: unknown): { quantity: number; unit: string } {
  const raw = String(value ?? '').trim();
  const match = raw.match(/(\d+(?:[.,]\d+)?)\s*([a-zA-Z]{1,6})?/);
  if (!match) return { quantity: 1, unit: '' };
  const quantity = Number(match[1].replace(',', '.'));
  return {
    quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 1,
    unit: normalizeUnit(match[2] || ''),
  };
}

export function computeUnitPrice(price: number, quantity: number): number | null {
  if (!Number.isFinite(price) || price <= 0) return null;
  if (!Number.isFinite(quantity) || quantity <= 0) return null;
  return Number((price / quantity).toFixed(4));
}

function parsePrice(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null;
  const raw = String(value ?? '').replace(/[^\d.,]/g, '').replace(',', '.');
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function pickIdentifier(value: unknown): string | undefined {
  const text = String(value ?? '').trim();
  return text ? text.toLowerCase() : undefined;
}

function buildOffer(
  raw: Record<string, any>,
  source: OfferSource,
  title: string,
  priceValue: unknown,
  quantityValue: unknown,
  unitValue: unknown,
  currency: string,
  identifiers: { sku?: unknown; ean?: unknown; partNumber?: unknown },
  url?: string
): PriceOffer | null {
  const price = parsePrice(priceValue);
  if (price === null) return null;
  const parsedQuantity = parseQuantity(quantityValue);
  const unit = normalizeUnit(unitValue) || parsedQuantity.unit;
  return {
    id: String(raw?.id ?? ''),
    source,
    title,
    price,
    currency,
    quantity: parsedQuantity.quantity,
    unit,
    unitPrice: computeUnitPrice(price, parsedQuantity.quantity),
    sku: pickIdentifier(identifiers.sku),
    ean: pickIdentifier(identifiers.ean),
    partNumber: pickIdentifier(identifiers.partNumber),
    url,
  };
}

export function toP2pOffer(listing: Record<string, any>): PriceOffer | null {
  const price = listing?.price ?? listing?.pricePi ?? listing?.declaredPrice;
  return buildOffer(
    listing,
    'P2P',
    String(listing?.title ?? listing?.name ?? 'Annuncio'),
    price,
    listing?.quantity ?? listing?.packageQuantity ?? listing?.weight,
    listing?.unit ?? listing?.unitOfMeasure,
    String(listing?.currency || 'PI'),
    { sku: listing?.sku, ean: listing?.ean, partNumber: listing?.partNumber },
    listing?.url
  );
}

export function toKmZeroOffer(product: Record<string, any>): PriceOffer | null {
  const price = product?.pricePi ?? product?.price;
  return buildOffer(
    product,
    'KM0',
    String(product?.name ?? product?.title ?? 'Prodotto Km0'),
    price,
    product?.quantity ?? product?.packageQuantity ?? product?.weight,
    product?.unit ?? product?.unitOfMeasure,
    String(product?.currency || 'PI'),
    { sku: product?.sku, ean: product?.ean, partNumber: product?.partNumber },
    product?.url
  );
}

export function toExternalOffer(item: Record<string, any>): PriceOffer | null {
  // Un risultato esterno senza prezzo numerico non entra nel confronto.
  const price = parsePrice(item?.price);
  if (price === null) return null;
  const title = String(item?.title ?? '');
  if (!title) return null;
  return {
    id: String(item?.id ?? title),
    source: 'EXTERNAL',
    title,
    price,
    currency: item?.currency ? String(item.currency) : '',
    quantity: 1,
    unit: '',
    unitPrice: price,
    url: item?.url ? String(item.url) : undefined,
  };
}

function matchesQuery(offer: PriceOffer, query: string): boolean {
  if (!query) return false;
  if (offer.ean && offer.ean === query) return true;
  if (offer.sku && offer.sku === query) return true;
  if (offer.partNumber && offer.partNumber === query) return true;
  const title = normalizeText(offer.title);
  const tokens = normalizeText(query).split(' ').filter((t) => t.length > 2);
  if (!tokens.length) return false;
  return tokens.every((token) => title.includes(token));
}

export function comparePrices(input: {
  query: string;
  listings?: Record<string, any>[];
  km0Products?: Record<string, any>[];
  externalResults?: Record<string, any>[];
  externalMarketsAvailable?: number;
}): ComparisonResult {
  const query = normalizeText(input.query);
  const empty: ComparisonResult = {
    query: String(input.query || ''),
    matchedBy: 'nessuno',
    offers: [],
    best: null,
    spreadPct: null,
    comparable: false,
    unavailableExternal: 0,
    note: 'Inserisci un prodotto, un EAN o un codice per confrontare le offerte.',
  };
  if (!query) return empty;

  const pool: PriceOffer[] = [
    ...(input.listings || []).map(toP2pOffer),
    ...(input.km0Products || []).map(toKmZeroOffer),
    ...(input.externalResults || []).map(toExternalOffer),
  ].filter((offer): offer is PriceOffer => Boolean(offer));

  const offers = pool.filter((offer) => matchesQuery(offer, query));

  let matchedBy: MatchKind = 'nessuno';
  if (offers.some((o) => o.ean === query)) matchedBy = 'EAN';
  else if (offers.some((o) => o.sku === query)) matchedBy = 'SKU';
  else if (offers.some((o) => o.partNumber === query)) matchedBy = 'PartNumber';
  else if (offers.length) matchedBy = 'nome';

  const unavailableExternal = Math.max(
    0,
    (input.externalMarketsAvailable || 0) - (input.externalResults || []).filter((i) => toExternalOffer(i)).length
  );

  if (!offers.length) {
    return {
      ...empty,
      query: String(input.query || ''),
      matchedBy: 'nessuno',
      unavailableExternal,
      note:
        unavailableExternal > 0
          ? 'Nessun dato attendibile per il confronto: i mercati esterni non espongono prezzi verificabili e nessun annuncio interno corrisponde.'
          : 'Nessuna offerta trovata per questo prodotto. Nessun prezzo viene stimato.',
    };
  }

  const withUnit = offers.filter((o) => o.unitPrice !== null);
  const sameCurrency = new Set(withUnit.map((o) => o.currency)).size === 1;
  const sameUnit = new Set(withUnit.map((o) => o.unit || 'nd')).size === 1;
  const comparableOffers = withUnit.filter((o) => o.unitPrice !== null);
  const comparable = comparableOffers.length >= 2 && sameCurrency && sameUnit;

  let best: PriceOffer | null = null;
  let spreadPct: number | null = null;
  if (comparable) {
    const sorted = [...comparableOffers].sort((a, b) => (a.unitPrice as number) - (b.unitPrice as number));
    best = sorted[0];
    const min = sorted[0].unitPrice as number;
    const max = sorted[sorted.length - 1].unitPrice as number;
    spreadPct = min > 0 ? Number((((max - min) / min) * 100).toFixed(1)) : null;
  }

  let note: string;
  if (comparable) {
    note = `Confronto su prezzo unitario in ${comparableOffers[0].currency}/${comparableOffers[0].unit || 'unità'}.`;
  } else if (comparableOffers.length < 2) {
    note = 'Una sola offerta con prezzo e quantità validi: il confronto non è possibile.';
  } else if (!sameCurrency) {
    note = 'Offerte in valute diverse: serve una conversione per confrontarle, quindi non viene indicato un migliore.';
  } else {
    note = 'Unità di misura non omogenee: il prezzo unitario non è confrontabile.';
  }
  if (unavailableExternal > 0) {
    note += ` ${unavailableExternal} mercati esterni senza prezzo verificabile, esclusi dal confronto.`;
  }

  return {
    query: String(input.query || ''),
    matchedBy,
    offers,
    best,
    spreadPct,
    comparable,
    unavailableExternal,
    note,
  };
}
