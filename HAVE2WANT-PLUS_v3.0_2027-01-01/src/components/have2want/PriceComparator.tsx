import React, { useEffect, useMemo, useState } from 'react';
import { Scale, Search, AlertTriangle, Tag, Radar } from 'lucide-react';
import { subscribeToCloudKmZeroProducts } from '@/lib/firestoreService';
import { computeMerchantTransparency } from '@/lib/merchantPinClassifier';
import {
  compareOffers,
  type ComparatorChannel,
  type ComparatorOfferInput,
  type ComparedOfferResult,
  type ComparisonCriterion,
  type ProductMatchClassification,
} from '@/lib/universalComparator';
import { toSafeExternalUrl } from '@/lib/urlSafety';

interface PriceComparatorProps {
  listings?: Record<string, any>[];
  internalMerchants?: Record<string, any>[];
  externalResults?: Record<string, any>[];
  externalMarketsAvailable?: number;
  initialQuery?: string;
  embedded?: boolean;
  onOpenTrackTrick?: (query: string) => void;
}

const CHANNEL_LABEL: Record<ComparatorChannel, string> = {
  P2P: 'Annuncio P2P',
  KM0: 'Vetrina Km0',
  COMMERCIANTE: 'Commerciante interno',
  CATALOGO_PARTNER: 'Catalogo partner',
  FONTE_ESTERNA: 'Mercato esterno',
};

const CLASSIFICATION_LABEL: Record<ProductMatchClassification, string> = {
  IDENTICO_CONFORME: 'Identico',
  EQUIVALENTE: 'Equivalente',
  ALTERNATIVA_DIFFERENTE: 'Alternativa differente',
};

const CLASSIFICATION_CLASS: Record<ProductMatchClassification, string> = {
  IDENTICO_CONFORME: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  EQUIVALENTE: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
  ALTERNATIVA_DIFFERENTE: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
};

function parsePositiveNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(String(value).replace(',', '.'));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function mapRawToOfferInput(raw: Record<string, any>, channel: ComparatorChannel): ComparatorOfferInput {
  const shippingVal = parsePositiveNumber(raw?.shippingCost ?? raw?.shippingPi ?? raw?.extraCosts?.shipping);
  const specs: Record<string, string> = {};
  const rawSpecs = raw?.specs ?? raw?.attributes?.specs ?? raw?.specifications;
  if (rawSpecs && typeof rawSpecs === 'object') {
    for (const [k, v] of Object.entries(rawSpecs)) {
      if (v !== null && v !== undefined) specs[k] = String(v);
    }
  }
  const denomination = raw?.denomination ?? raw?.attributes?.denomination;
  if (denomination) specs.Denominazione = String(denomination);
  const origin = raw?.origin ?? raw?.attributes?.origin;
  if (origin) specs.Origine = String(origin);
  const method = raw?.productionMethod ?? raw?.attributes?.productionMethod;
  if (method) specs.Metodo = String(method);

  return {
    id: String(raw?.id ?? raw?.title ?? raw?.name ?? ''),
    title: String(raw?.title ?? raw?.name ?? ''),
    description: typeof raw?.description === 'string' ? raw.description : undefined,
    channel,
    sourceName: String(raw?.sourceName ?? raw?.source ?? CHANNEL_LABEL[channel]),
    sourceUrl: raw?.url ? String(raw.url) : raw?.sourceUrl ? String(raw.sourceUrl) : undefined,
    categoryLabel: raw?.categoryLabel ?? raw?.category,
    brand: raw?.brand ?? raw?.attributes?.brand,
    sku: raw?.sku ? String(raw.sku) : undefined,
    ean: raw?.ean ? String(raw.ean) : undefined,
    partNumber: raw?.partNumber ? String(raw.partNumber) : undefined,
    pricePi: parsePositiveNumber(raw?.pricePi ?? raw?.price),
    shippingPi: shippingVal,
    shippingKnown: shippingVal !== null,
    additionalFeesPi: parsePositiveNumber(raw?.otherCosts ?? raw?.extraCosts?.other) ?? 0,
    quantity: parsePositiveNumber(raw?.quantity ?? raw?.packageQuantity ?? raw?.weight) ?? undefined,
    unit: raw?.unit ?? raw?.unitOfMeasure ? String(raw?.unit ?? raw?.unitOfMeasure) : undefined,
    condition: raw?.condition ?? raw?.attributes?.condition,
    specifications: Object.keys(specs).length > 0 ? specs : undefined,
    originLocation: raw?.location ?? raw?.city ?? undefined,
    priceDetectedAt: typeof raw?.retrievedAt === 'string' ? raw.retrievedAt : undefined,
    isSponsored: Boolean(raw?.isSponsored ?? raw?.hasAd),
    isDemo: Boolean(raw?.isDemo),
  };
}

function formatPi(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'n.d.';
  return `${Number(value.toFixed(2))} π`;
}

function OfferRow({
  result,
  best,
  merchantSource,
}: {
  result: ComparedOfferResult;
  best: boolean;
  merchantSource?: Record<string, any>;
}) {
  const { offer } = result;
  const brandLabel = offer.brand ? offer.brand : 'senza marchio';
  const transparency =
    offer.channel === 'COMMERCIANTE' && merchantSource
      ? computeMerchantTransparency(merchantSource)
      : null;
  const safeUrl = toSafeExternalUrl(offer.sourceUrl);

  return (
    <div
      className={`p-2.5 rounded-xl border ${
        best ? 'border-[#00ff66]/60 bg-[#00ff66]/5' : 'border-zinc-800 bg-black/40'
      } space-y-1`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-bold text-white truncate">
            {safeUrl ? (
              <a href={safeUrl} target="_blank" rel="noopener noreferrer" className="underline">
                {offer.title}
              </a>
            ) : (
              offer.title
            )}
          </div>
          <div className="text-[10px] text-zinc-500">
            {CHANNEL_LABEL[offer.channel] || offer.channelLabel} · {brandLabel}
            {offer.priceDetectedAt ? ` · rilevato ${offer.priceDetectedAt}` : ' · data non indicata'}
          </div>
        </div>
        <span
          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
            CLASSIFICATION_CLASS[result.classification]
          }`}
        >
          {CLASSIFICATION_LABEL[result.classification]}
        </span>
      </div>

      {transparency && (
        <div className="text-[10px] px-2 py-1 rounded-lg bg-zinc-900/80 text-zinc-300 flex flex-wrap items-center justify-between gap-1">
          <span className={transparency.isComplete ? 'text-emerald-300 font-bold' : 'text-zinc-200 font-bold'}>
            {transparency.badgeText} ({transparency.criteriaMet}/{transparency.totalCriteria})
          </span>
          <span className="text-zinc-400">Informativa neutrale, non sponsorizzata</span>
        </div>
      )}

      {offer.sponsorNotice && (
        <div className="text-[10px] text-zinc-400">{offer.sponsorNotice}</div>
      )}

      <div className="grid grid-cols-2 gap-1 text-[10px] text-zinc-300">
        <span>
          Prezzo: <strong>{formatPi(offer.basePricePi)}</strong>
        </span>
        <span>
          Totale: <strong>{formatPi(offer.totalEstimatedPi)}</strong>
          {offer.shippingPi !== null && offer.shippingPi > 0 ? ` (sped. ${offer.shippingPi})` : ''}
        </span>
        <span>
          Quantità: {offer.unitInfo ? `${offer.unitInfo.normalizedQuantity} ${offer.unitInfo.baseUnit}` : 'n.d.'}
        </span>
        <span>
          Unitario: <strong>{offer.unitPriceLabel || 'n.d.'}</strong>
        </span>
        <span>Qualità: {offer.qualityScore}/100</span>
        <span>Qualità/prezzo: {result.valueForMoneyScore}/100</span>
        <span className="col-span-2">Condizione: {offer.condition}</span>
      </div>

      {result.differencesExplanation.length > 0 && (
        <ul className="text-[10px] text-amber-300 space-y-0.5">
          {result.differencesExplanation.map((difference, index) => (
            <li key={index}>• {difference}</li>
          ))}
        </ul>
      )}

      {offer.datiMancanti.length > 0 && (
        <div className="text-[10px] text-zinc-500">Dati mancanti: {offer.datiMancanti.join(', ')}.</div>
      )}
    </div>
  );
}

export default function PriceComparator({
  listings = [],
  internalMerchants = [],
  externalResults = [],
  externalMarketsAvailable = 0,
  initialQuery = '',
  embedded = false,
  onOpenTrackTrick,
}: PriceComparatorProps) {
  const [query, setQuery] = useState(initialQuery);
  const [criterion, setCriterion] = useState<ComparisonCriterion>('prezzo_piu_conveniente');
  const [km0Products, setKm0Products] = useState<Record<string, any>[]>([]);

  useEffect(() => {
    const unsubscribe = subscribeToCloudKmZeroProducts((products) => setKm0Products(products));
    return unsubscribe;
  }, []);

  const merchantById = useMemo(() => {
    const map = new Map<string, Record<string, any>>();
    for (const m of internalMerchants) {
      if (m?.id && !m.isDemo) map.set(String(m.id), m);
    }
    return map;
  }, [internalMerchants]);

  const offerInputs = useMemo<ComparatorOfferInput[]>(
    () => [
      ...listings.map((item) => mapRawToOfferInput(item, 'P2P')),
      ...km0Products.map((item) => mapRawToOfferInput(item, 'KM0')),
      ...internalMerchants
        .filter((item) => item && !item.isDemo)
        .map((item) => mapRawToOfferInput(item, 'COMMERCIANTE')),
      ...externalResults.map((item) => mapRawToOfferInput(item, 'FONTE_ESTERNA')),
    ],
    [listings, km0Products, internalMerchants, externalResults]
  );

  const report = useMemo(() => {
    if (!query.trim()) return null;
    return compareOffers({ offers: offerInputs, query, criterion });
  }, [query, offerInputs, criterion]);

  const unavailableExternal = Math.max(0, externalMarketsAvailable - externalResults.length);

  return (
    <div className={`${embedded ? '' : 'm-4'} p-3.5 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-black text-[#00ff66]">
          <Scale className="w-3.5 h-3.5" />
          <span>Comparatore universale · Track &amp; Trick</span>
        </div>
        <div className="flex items-center gap-2">
          {onOpenTrackTrick && (
            <button
              type="button"
              onClick={() => onOpenTrackTrick(query.trim() || 'Verifica offerte')}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-500/15 border border-amber-500/35 text-[10px] font-black text-amber-300 hover:bg-amber-500/25 cursor-pointer"
            >
              <Radar className="w-3 h-3" />
              <span>Track &amp; Trick</span>
            </button>
          )}
          <select
            value={criterion}
            onChange={(e) => setCriterion(e.target.value as ComparisonCriterion)}
            className="bg-black border border-zinc-800 rounded-lg text-[10px] text-zinc-300 px-2 py-1 outline-none"
            aria-label="Criterio di confronto"
          >
            <option value="prezzo_piu_conveniente">Prezzo più conveniente</option>
            <option value="migliore_qualita">Migliore qualità</option>
            <option value="miglior_rapporto_qp">Rapporto qualità/prezzo</option>
          </select>
        </div>
      </div>

      <p className="text-[10px] text-zinc-400 leading-snug">
        Confronto imparziale allineato a Track &amp; Trick: nessuna sponsorizzazione altera l&apos;ordine, eventuali dati mancanti sono sempre dichiarati.
      </p>

      <div className="relative">
        <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Prodotto, EAN, SKU o Part Number"
          className="w-full pl-9 pr-3 py-2 rounded-xl bg-black border border-zinc-800 text-xs text-white placeholder:text-zinc-600 outline-none focus:border-[#00ff66]"
        />
      </div>

      {report && (
        <div className="space-y-2">
          {report.results.length === 0 ? (
            <div className="text-[11px] text-zinc-400 flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
              <span>Nessuna offerta trovata. Nessun prezzo viene stimato.</span>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 text-[10px] text-zinc-500">
                <Tag className="w-3 h-3" />
                <span>
                  {report.counts.identical} identici, {report.counts.equivalent} equivalenti,{' '}
                  {report.counts.differentAlternatives} alternative differenti.
                </span>
              </div>
              {report.results.map((entry, idx) => (
                <OfferRow
                  key={`${entry.offer.channel}-${entry.offer.id}-${entry.offer.title}`}
                  result={entry}
                  best={idx === 0 && entry.offer.basePricePi !== null}
                  merchantSource={merchantById.get(String(entry.offer.id))}
                />
              ))}
              {report.globalWarnings.length > 0 && (
                <div className="text-[10px] text-amber-300 flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{report.globalWarnings.join(' ')}</span>
                </div>
              )}
            </>
          )}
          {unavailableExternal > 0 && (
            <div className="text-[10px] text-zinc-500">
              {unavailableExternal} mercati esterni senza prezzo verificabile: esclusi dal confronto.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
