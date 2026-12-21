import React, { useEffect, useMemo, useState } from 'react';
import { Scale, Search, AlertTriangle, Tag, Radar } from 'lucide-react';
import { subscribeToCloudKmZeroProducts } from '@/lib/firestoreService';
import { computeMerchantTransparency } from '@/lib/merchantPinClassifier';
import {
  buildUniversalComparison,
  type ClassifiedOffer,
  type ComparisonCriterion,
} from '@/lib/universalComparatorLegacy';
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

const SOURCE_LABEL: Record<string, string> = {
  P2P: 'Annuncio P2P',
  KM0: 'Vetrina Km0',
  EXTERNAL: 'Mercato esterno',
  INTERNO: 'Commerciante interno',
};

const CATEGORY_LABEL: Record<string, string> = {
  IDENTICO: 'Identico',
  EQUIVALENTE: 'Equivalente',
  ALTERNATIVO: 'Alternativa differente',
};

const CATEGORY_CLASS: Record<string, string> = {
  IDENTICO: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  EQUIVALENTE: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
  ALTERNATIVO: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
};

function matchesQuery(offer: Record<string, any>, query: string): boolean {
  const text = `${offer.title || offer.name || ''} ${offer.ean || ''} ${offer.sku || ''} ${offer.partNumber || ''}`.toLowerCase();
  const tokens = query.toLowerCase().split(' ').filter((t) => t.length > 2);
  if (!tokens.length) return text.includes(query.toLowerCase());
  return tokens.every((token) => text.includes(token));
}

function formatPrice(value: number, currency: string): string {
  return `${Number(value.toFixed(2))} ${currency}`;
}

function OfferRow({
  offer,
  best,
  merchantSource,
}: {
  offer: ClassifiedOffer;
  best: boolean;
  merchantSource?: Record<string, any>;
}) {
  const brandLabel = offer.attributes?.brand ? offer.attributes.brand : 'senza marchio';
  const transparency =
    offer.source === 'INTERNO' && merchantSource
      ? computeMerchantTransparency(merchantSource)
      : null;
  return (
    <div className={`p-2.5 rounded-xl border ${best ? 'border-[#00ff66]/60 bg-[#00ff66]/5' : 'border-zinc-800 bg-black/40'} space-y-1`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-bold text-white truncate">
            {toSafeExternalUrl(offer.url) ? (
              <a href={toSafeExternalUrl(offer.url) ?? undefined} target="_blank" rel="noopener noreferrer" className="underline">
                {offer.title}
              </a>
            ) : (
              offer.title
            )}
          </div>
          <div className="text-[10px] text-zinc-500">
            {SOURCE_LABEL[offer.source] || offer.source} · {brandLabel}
            {offer.retrievedAt ? ` · rilevato ${offer.retrievedAt}` : ' · data non indicata'}
          </div>
        </div>
        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${CATEGORY_CLASS[offer.category]}`}>
          {CATEGORY_LABEL[offer.category]}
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

      <div className="grid grid-cols-2 gap-1 text-[10px] text-zinc-300">
        <span>
          Prezzo: <strong>{formatPrice(offer.price, offer.currency)}</strong>
        </span>
        <span>
          Totale: <strong>{formatPrice(offer.totalPrice, offer.currency)}</strong>
          {offer.extraCosts.shipping > 0 ? ` (sped. ${offer.extraCosts.shipping})` : ''}
        </span>
        <span>
          Quantità: {offer.quantity} {offer.unit || 'n.d.'}
        </span>
        <span>
          Unitario:{' '}
          <strong>
            {offer.unitPrice !== null ? `${formatPrice(offer.unitPrice, offer.currency)}/${offer.unit || 'unità'}` : 'n.d.'}
          </strong>
        </span>
        <span>Qualità: {offer.qualityScore !== null ? `${offer.qualityScore}/100` : 'non misurabile'}</span>
        <span>
          Qualità/prezzo: {offer.qualityPriceRatio !== null ? offer.qualityPriceRatio.toFixed(2) : 'n.d.'}
        </span>
        <span className="col-span-2">
          Disponibilità: {offer.availability === 'sconosciuta' ? 'non dichiarata' : offer.availability}
        </span>
      </div>

      {offer.differences.length > 0 && (
        <ul className="text-[10px] text-amber-300 space-y-0.5">
          {offer.differences.map((difference, index) => (
            <li key={index}>• {difference}</li>
          ))}
        </ul>
      )}

      {offer.missingData.length > 0 && (
        <div className="text-[10px] text-zinc-500">Dati mancanti: {offer.missingData.join(', ')}.</div>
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
  const [criterion, setCriterion] = useState<ComparisonCriterion>('PREZZO');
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

  const offers = useMemo(
    () => [
      ...listings.map((item) => ({ ...item, source: 'P2P' })),
      ...km0Products.map((item) => ({ ...item, source: 'KM0', title: item.name || item.title })),
      ...internalMerchants
        .filter((item) => item && !item.isDemo)
        .map((item) => ({ ...item, source: 'INTERNO', title: item.name || item.title })),
      ...externalResults.map((item) => ({ ...item, source: 'EXTERNAL' })),
    ],
    [listings, km0Products, internalMerchants, externalResults]
  );

  const result = useMemo(() => {
    if (!query.trim()) return null;
    const matching = offers.filter((offer) => matchesQuery(offer, query));
    return buildUniversalComparison({ query, offers: matching, criterion });
  }, [query, offers, criterion]);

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
            <option value="PREZZO">Prezzo più conveniente</option>
            <option value="QUALITA">Migliore qualità</option>
            <option value="QUALITA_PREZZO">Rapporto qualità/prezzo</option>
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

      {result && (
        <div className="space-y-2">
          {result.offers.length === 0 ? (
            <div className="text-[11px] text-zinc-400 flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
              <span>Nessuna offerta trovata. Nessun prezzo viene stimato.</span>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 text-[10px] text-zinc-500">
                <Tag className="w-3 h-3" />
                <span>{result.note}</span>
              </div>
              {result.offers.map((offer) => (
                <OfferRow
                  key={`${offer.source}-${offer.id}-${offer.title}`}
                  offer={offer}
                  best={Boolean(result.best && result.best.id === offer.id && result.best.source === offer.source)}
                  merchantSource={merchantById.get(String(offer.id))}
                />
              ))}
              {result.missingData.length > 0 && (
                <div className="text-[10px] text-amber-300 flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{result.missingData.join(' ')}</span>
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

