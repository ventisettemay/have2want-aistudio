import React, { useEffect, useMemo, useState } from 'react';
import {
  ShieldAlert,
  Clock,
  Tag,
  Info,
  Scale,
  Search,
  X,
  AlertTriangle,
  ExternalLink,
  CheckCircle2,
  GitCompare,
  Lock,
  Award,
  Sparkles,
  Radar,
} from 'lucide-react';
import { HaveWantListing } from '@/types';
import { toSafeExternalUrl } from '@/lib/urlSafety';
import { computeMerchantTransparency } from '@/lib/merchantPinClassifier';
import { GLOBAL_PHYSICAL_PRODUCTS } from '@/lib/globalProductsCatalog';
import {
  subscribeToCloudKmZeroProducts,
  subscribeToCloudShops,
} from '@/lib/firestoreService';
import {
  collectUnifiedComparatorOffers,
  compareOffers,
  ComparatorSector,
  ComparisonCriterion,
  ComparedOfferResult,
  ProductMatchClassification,
} from '@/lib/universalComparator';
import {
  computeSellerReputation,
  listVerifiedReviews,
  subscribeToVerifiedReviews,
  VerifiedReviewRecord,
} from '@/lib/verifiedReviewsService';
import {
  getPlanCapabilities,
  getPlanLabel,
  getStoredUserEntitlement,
  subscribeToUserEntitlement,
  UserEntitlementState,
} from '@/lib/commercialPlansService';
import { MarketplaceOrderTarget } from './MarketplaceOrderModal';
import CommercialPlansModal from './CommercialPlansModal';
import VerifiedReviewModal from './VerifiedReviewModal';
import DisappearingAdBanner from './DisappearingAdBanner';
import { pickPhoto } from '@/lib/categoryPhotos';

const COMPARATOR_EXT_PHOTOS = [
  'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?w=500&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1472851294608-062f824d29cc?w=500&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1607082348824-0a96f2a4b9da?w=500&auto=format&fit=crop&q=80',
];

interface UniversalComparatorPanelProps {
  listings?: HaveWantListing[];
  internalMerchants?: Record<string, any>[];
  initialQuery?: string;
  countryCode?: string;
  userUid?: string;
  username?: string;
  onSelectOrderTarget?: (target: MarketplaceOrderTarget) => void;
  onOpenListing?: (listing: HaveWantListing) => void;
  onOpenTrackTrick?: (query: string) => void;
}

const SECTORS: { id: ComparatorSector; label: string }[] = [
  { id: 'ALL', label: 'Tutti i settori' },
  { id: 'alimentari_bevande', label: 'Alimentari & Bevande' },
  { id: 'elettronica', label: 'Elettronica & Tech' },
  { id: 'industria_bricolage', label: 'Industria & Attrezzi' },
  { id: 'auto_mobilita', label: 'Auto & Mobilità' },
  { id: 'moda', label: 'Moda & Outdoor' },
  { id: 'casa_edilizia', label: 'Casa & Edilizia' },
  { id: 'energia_viaggi_servizi', label: 'Energia, Viaggi & Servizi' },
];

const CRITERIA: { id: ComparisonCriterion; label: string }[] = [
  { id: 'miglior_rapporto_qp', label: 'Miglior rapporto qualità/prezzo' },
  { id: 'prezzo_piu_conveniente', label: 'Prezzo reale più conveniente' },
  { id: 'migliore_qualita', label: 'Migliore qualità verificabile' },
  { id: 'solo_equivalenti', label: 'Solo identici / equivalenti' },
  { id: 'risparmio_documentato', label: 'Risparmio documentato' },
  { id: 'includi_alternative', label: 'Includi alternative differenti' },
];

function getClassificationMeta(classification: ProductMatchClassification) {
  if (classification === 'IDENTICO_CONFORME') {
    return {
      label: 'Prodotto identico',
      borderClass: 'border-0 bg-emerald-950/30',
      textClass: 'text-emerald-300',
    };
  }
  if (classification === 'EQUIVALENTE') {
    return {
      label: 'Prodotto equivalente',
      borderClass: 'border-0 bg-sky-950/30',
      textClass: 'text-sky-300',
    };
  }
  return {
    label: 'Alternativa differente',
    borderClass: 'border-0 bg-amber-950/30',
    textClass: 'text-amber-300',
  };
}

export default function UniversalComparatorPanel({
  listings = [],
  internalMerchants = [],
  initialQuery = '',
  countryCode = 'GLOBAL',
  userUid,
  username,
  onSelectOrderTarget,
  onOpenListing,
  onOpenTrackTrick,
}: UniversalComparatorPanelProps) {
  const [query, setQuery] = useState(initialQuery);
  const [sector, setSector] = useState<ComparatorSector>('ALL');
  const [criterion, setCriterion] = useState<ComparisonCriterion>('miglior_rapporto_qp');
  const [referenceOfferId, setReferenceOfferId] = useState<string | undefined>(undefined);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showPlansModal, setShowPlansModal] = useState(false);
  const [reviewSellerTarget, setReviewSellerTarget] = useState<string | null>(null);
  const [pendingExternalTarget, setPendingExternalTarget] = useState<{
    url: string;
    storeName: string;
  } | null>(null);

  const [cloudKmZero, setCloudKmZero] = useState<Record<string, any>[]>([]);
  const [cloudShops, setCloudShops] = useState<Record<string, any>[]>([]);
  const [verifiedReviews, setVerifiedReviews] = useState<VerifiedReviewRecord[]>(() =>
    listVerifiedReviews()
  );
  const [entitlement, setEntitlement] = useState<UserEntitlementState>(() =>
    getStoredUserEntitlement(userUid)
  );

  const caps = getPlanCapabilities(entitlement.activePlan);

  useEffect(() => {
    setQuery(initialQuery || '');
  }, [initialQuery]);

  useEffect(() => {
    setEntitlement(getStoredUserEntitlement(userUid));
    const unsubEntitlement = subscribeToUserEntitlement(userUid, (next) => setEntitlement(next));
    const unsubReviews = subscribeToVerifiedReviews((items) => setVerifiedReviews(items));
    const unsubKm0 = subscribeToCloudKmZeroProducts((items) => {
      setCloudKmZero(items.filter((i) => i && !i.isDemo));
    });
    const unsubShops = subscribeToCloudShops((items) => {
      setCloudShops(items.filter((i) => i && !i.isDemo));
    });
    return () => {
      unsubEntitlement();
      unsubReviews();
      unsubKm0();
      unsubShops();
    };
  }, [userUid]);

  const mergedMerchants = useMemo(() => {
    const map = new Map<string, Record<string, any>>();
    for (const m of internalMerchants) {
      if (m?.id && !m.isDemo) map.set(String(m.id), m);
    }
    for (const m of cloudShops) {
      if (m?.id && !m.isDemo) map.set(String(m.id), m);
    }
    return Array.from(map.values());
  }, [internalMerchants, cloudShops]);

  const unifiedOffers = useMemo(() => {
    return collectUnifiedComparatorOffers({
      listings,
      kmZeroProducts: cloudKmZero,
      internalMerchants: mergedMerchants,
      globalProducts: GLOBAL_PHYSICAL_PRODUCTS,
    });
  }, [listings, cloudKmZero, mergedMerchants]);

  const report = useMemo(() => {
    return compareOffers({
      offers: unifiedOffers,
      query,
      sector,
      criterion,
      referenceOfferId,
      countryCode: countryCode || 'GLOBAL',
    });
  }, [unifiedOffers, query, sector, criterion, referenceOfferId, countryCode]);

  const formatDate = (iso: string) => {
    try {
      return new Date(iso).toLocaleString('it-IT', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  const renderAction = (res: ComparedOfferResult) => {
    const { offer } = res;
    if (offer.channel === 'P2P' && offer.rawPayload && onOpenListing) {
      return (
        <button
          type="button"
          onClick={() => onOpenListing(offer.rawPayload as HaveWantListing)}
          className="px-3 py-1.5 rounded-lg bg-[#00ff66] hover:bg-[#00e65c] text-black font-bold text-xs cursor-pointer"
        >
          Apri annuncio P2P
        </button>
      );
    }
    if (
      (offer.channel === 'CATALOGO_PARTNER' || offer.channel === 'KM0') &&
      offer.basePricePi !== null &&
      onSelectOrderTarget
    ) {
      return (
        <button
          type="button"
          onClick={() =>
            onSelectOrderTarget({
              itemTitle: offer.title,
              sellerUsername: offer.sourceName || 'partner',
              itemPricePi: offer.basePricePi || 1,
              defaultKmZeroPickup: offer.channel === 'KM0',
              defaultShippingFeePi: offer.shippingPi ?? 3.0,
            })
          }
          className="px-3 py-1.5 rounded-lg bg-[#00ff66] hover:bg-[#00e65c] text-black font-bold text-xs cursor-pointer"
        >
          Ordina in Pi ({offer.basePricePi.toFixed(2)} π)
        </button>
      );
    }
    const safeSourceUrl = toSafeExternalUrl(offer.sourceUrl);
    if (safeSourceUrl) {
      return (
        <a
          href={safeSourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            e.preventDefault();
            setPendingExternalTarget({
              url: safeSourceUrl,
              storeName: offer.sourceName || 'Fonte esterna',
            });
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-semibold text-xs"
        >
          <span>Fonte esterna</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      );
    }
    return null;
  };

  return (
    <div className="px-4 py-3 max-w-7xl mx-auto w-full space-y-4">
      <DisappearingAdBanner placement="comparator" />

      {/* Intestazione indipendenza comparatore */}
      <div className="bg-zinc-950/80 border-0 p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[#00ff66] font-black text-sm">
              <Scale className="w-4 h-4" />
              <h2>Comparatore Universale Indipendente HAVE2WANT</h2>
            </div>
            <p className="text-xs text-zinc-400 mt-1">
              Confronto tecnico ed economico unificato tra P2P, Km0, commercianti interni e catalogo partner.
              Nessun pagamento o sponsorizzazione influenza l&apos;ordine o il giudizio.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="text-[11px] font-mono text-zinc-400 bg-black border-0 px-3 py-1.5">
              Fonti attive: {unifiedOffers.length} · Rilevato: {formatDate(report.generatedAt)}
            </div>
            {onOpenTrackTrick && (
              <button
                type="button"
                onClick={() => onOpenTrackTrick(query.trim() || report.referenceOffer?.title || 'Verifica offerte')}
                className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/35 text-xs font-black text-amber-300 hover:bg-amber-500/25 flex items-center gap-1.5 cursor-pointer"
              >
                <Radar className="w-3.5 h-3.5" />
                <span>Verifica su Track &amp; Trick</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowPlansModal(true)}
              className="bg-transparent border-0 p-0 text-xs font-bold text-[#00ff66] hover:text-white flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Piano: {getPlanLabel(entitlement.activePlan)}</span>
            </button>
          </div>
        </div>

        {/* Barra stato piani commerciali trasparenti */}
        <div className="bg-black/80 border-0 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="text-zinc-400">
            Livello attivo: <strong className="text-white">{getPlanLabel(entitlement.activePlan)}</strong> ·{' '}
            {caps.hasDeepPremiumAudit
              ? 'Audit qualitativo PREMIUM e matrice caratteristiche attivi.'
              : caps.hasComparisonAndQP
              ? 'Confronto Q/P VIP attivo. PREMIUM sblocca audit qualità/codici/certificazioni.'
              : caps.hasBasicSearchAndSummaries
              ? 'Livello BASE attivo: ricerca e schede sintetiche attive. Passa a VIP (25 π) per confronto Q/P.'
              : 'Anteprima gratuita: attiva BASE (5 π), VIP (25 π) o PREMIUM (50 π) per sbloccare gli strumenti di analisi.'}
          </div>
          <button
            type="button"
            onClick={() => setShowPlansModal(true)}
            className="text-xs font-bold text-amber-300 hover:text-amber-200 underline cursor-pointer bg-transparent border-0"
          >
            Confronta Piani (5 π · 25 π · 50 π)
          </button>
        </div>

        {/* Barra ricerca EAN / SKU / Prodotto + Criterio + Settore */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <div className="md:col-span-5 relative bg-zinc-900/70 border-0">
            <Search className="w-4 h-4 text-[#00ff66] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setReferenceOfferId(undefined);
              }}
              placeholder="Cerca prodotto, marca, EAN, SKU o Part Number..."
              aria-label="Cerca nel comparatore universale"
              className="w-full pl-9 pr-8 py-2.5 bg-transparent border-0 text-white text-xs focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setReferenceOfferId(undefined);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 bg-transparent border-0 text-zinc-400 hover:text-white cursor-pointer"
                aria-label="Svuota ricerca"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="md:col-span-3">
            <select
              value={sector}
              onChange={(e) => {
                setSector(e.target.value as ComparatorSector);
                setReferenceOfferId(undefined);
              }}
              aria-label="Settore merceologico"
              className="w-full px-3 py-2.5 bg-zinc-900/70 border-0 text-xs text-zinc-100 focus:outline-none"
            >
              {SECTORS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4">
            <select
              value={criterion}
              onChange={(e) => setCriterion(e.target.value as ComparisonCriterion)}
              aria-label="Criterio di valutazione"
              className="w-full px-3 py-2.5 bg-zinc-900/70 border-0 text-xs text-zinc-100 focus:outline-none"
            >
              {CRITERIA.map((c) => (
                <option key={c.id} value={c.id}>
                  Criterio: {c.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Riepilogo numerico */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-xs">
          <div className="bg-black/70 border-0 px-3 py-2">
            <div className="text-zinc-500 text-[11px]">Offerte analizzate</div>
            <div className="font-mono font-bold text-white">{report.counts.totalConsidered}</div>
          </div>
          <div className="bg-black/70 border-0 px-3 py-2">
            <div className="text-zinc-500 text-[11px]">Identici al riferimento</div>
            <div className="font-mono font-bold text-emerald-400">{report.counts.identical}</div>
          </div>
          <div className="bg-black/70 border-0 px-3 py-2">
            <div className="text-zinc-500 text-[11px]">Equivalenti</div>
            <div className="font-mono font-bold text-sky-400">{report.counts.equivalent}</div>
          </div>
          <div className="bg-black/70 border-0 px-3 py-2">
            <div className="text-zinc-500 text-[11px]">Alternative differenti</div>
            <div className="font-mono font-bold text-amber-400">{report.counts.differentAlternatives}</div>
          </div>
        </div>
      </div>

      {/* Avvisi globali trasparenza e dati mancanti */}
      {report.globalWarnings.length > 0 && (
        <div className="bg-amber-950/20 border-0 px-4 py-3 space-y-1">
          {report.globalWarnings.map((warn, idx) => (
            <div key={idx} className="flex items-start gap-2 text-xs text-amber-200">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              <span>{warn}</span>
            </div>
          ))}
        </div>
      )}

      {/* Offerta di riferimento attuale */}
      {report.referenceOffer && (
        <div className="bg-zinc-900/50 border-0 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <GitCompare className="w-4 h-4 text-[#00ff66] shrink-0" />
            <span className="text-zinc-400 shrink-0">Riferimento confronto:</span>
            <span className="font-bold text-white truncate">{report.referenceOffer.title}</span>
            <span className="text-zinc-500 font-mono shrink-0">
              ({report.referenceOffer.channelLabel})
            </span>
          </div>
          {report.referenceOffer.totalEstimatedPi !== null && (
            <span className="font-mono font-bold text-[#00ff66]">
              Totale ref: {report.referenceOffer.totalEstimatedPi.toFixed(2)} π
              {report.referenceOffer.unitPriceLabel ? ` · ${report.referenceOffer.unitPriceLabel}` : ''}
            </span>
          )}
        </div>
      )}

      {/* Risultati comparazione */}
      {report.results.length === 0 ? (
        <div className="bg-zinc-900/40 border-0 p-8 text-center text-xs text-zinc-400">
          Nessuna offerta interna corrisponde ai criteri selezionati. Prova a cambiare settore, criterio o parola chiave.
        </div>
      ) : (
        <div className="space-y-3">
          {report.results.map((res) => {
            const { offer } = res;
            const meta = getClassificationMeta(res.classification);
            const isExpanded = expandedId === offer.id;
            const sellerRep = computeSellerReputation(offer.sourceName || '', verifiedReviews);

            return (
              <article
                key={offer.id}
                className="bg-zinc-900/55 border-0 p-4 space-y-3"
              >
                {/* Riga superiore: titolo, provenienza, classificazione e prezzo */}
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className={`px-2 py-0.5 font-bold ${meta.borderClass} ${meta.textClass}`}>
                        {res.classificationLabel}
                      </span>
                      <span className="px-2 py-0.5 bg-zinc-900 border-0 text-zinc-300 font-medium">
                        {offer.channelLabel} · {offer.sourceName}
                      </span>
                      <span className="px-2 py-0.5 bg-zinc-900 border-0 text-zinc-400">
                        {offer.condition}
                      </span>
                      {offer.brandStatus === 'SENZA_MARCHIO' && (
                        <span className="px-2 py-0.5 bg-zinc-900 border-0 text-zinc-300">
                          Senza marchio / generico
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setReviewSellerTarget(offer.sourceName || 'venditore')}
                        className="px-2 py-0.5 bg-zinc-900 hover:bg-zinc-800 border-0 text-[#00ff66] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Award className="w-3 h-3" />
                        <span>
                          {sellerRep.averageStars !== null
                            ? `${sellerRep.averageStars.toFixed(1)} (${sellerRep.totalReviews} rec. verif.)`
                            : 'Nessuna recensione verificata'}
                        </span>
                      </button>
                    </div>

                    <h3 className="text-sm font-black text-white">{offer.title}</h3>

                    {offer.sponsorNotice && (
                      <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 bg-zinc-900/70 border-0 rounded px-2.5 py-1">
                        <Info className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                        <span>{offer.sponsorNotice}</span>
                      </div>
                    )}

                    {offer.channel === 'COMMERCIANTE' && (() => {
                      const rawMerchant =
                        (offer.rawPayload as Record<string, any> | undefined) ||
                        mergedMerchants.find((m) => String(m.name || '') === String(offer.sourceName || ''));
                      const transparency = computeMerchantTransparency(
                        rawMerchant || { name: offer.sourceName || offer.title }
                      );
                      return (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-zinc-900/70 border-0 rounded px-2.5 py-1.5">
                          <span className={transparency.isComplete ? 'text-emerald-300 font-bold' : 'text-zinc-200 font-bold'}>
                            {transparency.badgeText} ({transparency.criteriaMet}/{transparency.totalCriteria} requisiti)
                          </span>
                          <span className="text-zinc-400">{transparency.disclaimer}</span>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Blocco prezzi e Q/P */}
                  <div className="md:text-right shrink-0 space-y-1 border-t md:border-t-0 pt-2 md:pt-0 border-zinc-900">
                    {offer.basePricePi !== null ? (
                      <>
                        <div className="font-mono text-base font-black text-[#00ff66]">
                          {offer.totalEstimatedPi?.toFixed(2)} π{' '}
                          <span className="text-[11px] font-normal text-zinc-400">
                            ({offer.basePricePi.toFixed(2)} +{' '}
                            {offer.shippingKnown && offer.shippingPi !== null
                              ? `${offer.shippingPi.toFixed(2)} sped.`
                              : 'sped. non nota'}
                            )
                          </span>
                        </div>
                        {caps.hasComparisonAndQP && offer.unitPriceLabel && (
                          <div className="font-mono text-xs text-emerald-300 font-bold">
                            Unitario: {offer.unitPriceLabel}
                          </div>
                        )}
                        {offer.indicativeEurEquivalent !== null && (
                          <div className="text-[11px] text-zinc-500">
                            Rif. indicativo mercato: ~€ {offer.indicativeEurEquivalent.toFixed(2)}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="text-xs font-semibold text-amber-400">
                        Prezzo non verificato / su trattativa
                      </div>
                    )}

                    {caps.hasComparisonAndQP ? (
                      <>
                        <div className="text-xs text-zinc-200 font-semibold">
                          Q/P: {res.valueForMoneyScore}/100 · Qualità: {offer.qualityScore}/100
                        </div>
                        {res.documentedSavingsUnitLabel && (
                          <div className="text-[11px] font-bold text-emerald-400">
                            {res.documentedSavingsUnitLabel}
                          </div>
                        )}
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowPlansModal(true)}
                        className="text-[11px] text-amber-300 hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Lock className="w-3 h-3" />
                        <span>Q/P, prezzo unitario e risparmio: VIP (25 π)</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Motivazione confronto e differenze (VIP+) */}
                {caps.hasComparisonAndQP ? (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs bg-black/70 border-0 rounded-lg p-3">
                    <div className="space-y-1">
                      <div className="font-bold text-zinc-200 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#00ff66]" />
                        <span>Analisi qualità e rapporto qualità/prezzo</span>
                      </div>
                      <div className="text-zinc-400">{res.valueForMoneyLabel}</div>
                      <ul className="list-disc pl-4 space-y-0.5 text-zinc-300">
                        {offer.qualityAnalysis.map((line, i) => (
                          <li key={i}>{line}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-1">
                      <div className="font-bold text-zinc-200 flex items-center gap-1.5">
                        <Tag className="w-3.5 h-3.5 text-sky-400" />
                        <span>Condizioni, differenze e provenienza</span>
                      </div>
                      <div className="text-zinc-300">{offer.shippingLabel}</div>
                      <div className="text-zinc-400">{offer.commercialTerms}</div>
                      {res.differencesExplanation.length > 0 && (
                        <ul className="list-disc pl-4 space-y-0.5 text-amber-200 pt-1">
                          {res.differencesExplanation.map((diff, i) => (
                            <li key={i}>{diff}</li>
                          ))}
                        </ul>
                      )}
                      <div className="flex items-center gap-1 text-[11px] text-zinc-500 pt-1">
                        <Clock className="w-3 h-3" />
                        <span>Prezzo rilevato: {formatDate(offer.priceDetectedAt)}</span>
                        <span>· {offer.ratingNote}</span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg bg-black/70 border-0 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div className="space-y-0.5">
                      <div className="font-bold text-zinc-200 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-amber-300" />
                        <span>Analisi comparativa VIP (25 π)</span>
                      </div>
                      <div className="text-zinc-400 text-[11px]">
                        Sblocca confronto fianco a fianco, equivalenze marchio/generico, rapporto qualità/prezzo e risparmio unitario.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowPlansModal(true)}
                      className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-black font-black text-xs cursor-pointer shrink-0"
                    >
                      Attiva VIP (25 π)
                    </button>
                  </div>
                )}

                {/* Dati mancanti o non verificabili */}
                {offer.datiMancanti.length > 0 && (
                  <div className="rounded-lg bg-zinc-900/60 border-0 px-3 py-2 text-[11px] text-zinc-300 flex items-start gap-2">
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-amber-300">Dati mancanti / da verificare: </span>
                      {offer.datiMancanti.join(' · ')}
                    </div>
                  </div>
                )}

                {/* Azioni e scheda tecnica espandibile */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {offer.id !== report.referenceOffer?.id && (
                      <button
                        type="button"
                        onClick={() => setReferenceOfferId(offer.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border-0 text-zinc-300 text-xs font-semibold cursor-pointer"
                      >
                        Imposta come riferimento
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : offer.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border-0 text-zinc-300 text-xs font-semibold cursor-pointer"
                    >
                      {isExpanded ? 'Nascondi specifiche e codici' : 'Confronta caratteristiche tecniche'}
                    </button>
                  </div>

                  {renderAction(res)}
                </div>

                {isExpanded && (
                  caps.hasDeepPremiumAudit ? (
                    <div className="rounded-lg bg-black border-0 p-3 space-y-2 text-xs">
                      <div className="font-mono text-[11px] text-zinc-400 flex flex-wrap gap-4">
                        <span>SKU: {offer.sku || 'Non dichiarato'}</span>
                        <span>EAN: {offer.ean || 'Non dichiarato'}</span>
                        <span>Part Number: {offer.partNumber || 'Non dichiarato'}</span>
                        <span>Garanzia: {offer.warranty}</span>
                      </div>

                      {res.attributeDiffs.length > 0 && (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-[11px] border-collapse">
                            <thead>
                              <tr className="border-b border-zinc-900 text-zinc-400">
                                <th className="py-1.5 pr-3">Caratteristica</th>
                                <th className="py-1.5 pr-3">Riferimento</th>
                                <th className="py-1.5 pr-3">Questa offerta</th>
                                <th className="py-1.5">Esito</th>
                              </tr>
                            </thead>
                            <tbody>
                              {res.attributeDiffs.map((row, idx) => (
                                <tr key={idx} className="border-b border-zinc-900/60">
                                  <td className="py-1.5 pr-3 font-semibold text-zinc-300">{row.attribute}</td>
                                  <td className="py-1.5 pr-3 text-zinc-400">{row.referenceValue}</td>
                                  <td className="py-1.5 pr-3 text-zinc-200">{row.candidateValue}</td>
                                  <td className="py-1.5 font-mono">
                                    {row.status === 'uguale' ? (
                                      <span className="text-emerald-400">uguale</span>
                                    ) : row.status === 'diverso' ? (
                                      <span className="text-amber-400">diverso</span>
                                    ) : (
                                      <span className="text-zinc-500">mancante</span>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-lg bg-black border-0 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <div className="text-zinc-300 text-[11px]">
                        <strong className="text-[#00ff66]">Audit Completo PREMIUM (50 π):</strong>{' '}
                        verifica codici SKU/EAN/Part Number, certificazioni, garanzia e tabella differenze complete.
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowPlansModal(true)}
                        className="px-3 py-1.5 rounded-lg bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-xs cursor-pointer shrink-0"
                      >
                        Sblocca PREMIUM (50 π)
                      </button>
                    </div>
                  )
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Fonti esterne fotografiche: immagine sopra e dettagli/spiegazione sotto, zero cornici */}
      {report.externalSearchReferences.length > 0 && (
        <div className="bg-zinc-950/70 border-0 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-black text-zinc-200 uppercase tracking-wider">
              Fonti commerciali esterne (solo ricerca diretta)
            </h3>
            <span className="text-[11px] text-amber-300 font-semibold">
              Nessuna quotazione effettiva rilevata automaticamente
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {report.externalSearchReferences.map((ext, idx) => {
              const safeExtUrl = toSafeExternalUrl(ext.url);
              return (
              <a
                key={ext.id}
                href={safeExtUrl ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  e.preventDefault();
                  if (!safeExtUrl) return;
                  setPendingExternalTarget({
                    url: safeExtUrl,
                    storeName: ext.marketplaceName || 'Marketplace esterno',
                  });
                }}
                className="bg-zinc-900/60 hover:bg-zinc-900 border-0 overflow-hidden flex flex-col text-xs transition-colors"
              >
                <div className="w-full h-24 bg-zinc-900 overflow-hidden">
                  <img
                    src={pickPhoto(ext.id || ext.marketplaceName || 'ext', COMPARATOR_EXT_PHOTOS)}
                    alt={ext.marketplaceName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                </div>
                <div className="p-3 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate">
                      {ext.flag} {ext.marketplaceName}
                    </div>
                    <div className="text-[11px] text-zinc-400 truncate">{ext.title}</div>
                    <div className="text-[10px] text-amber-400 mt-1">{ext.statusLabel}</div>
                  </div>
                  <ExternalLink className="w-3.5 h-3.5 text-zinc-400 shrink-0 mt-0.5" />
                </div>
              </a>
              );
            })}
          </div>
        </div>
      )}
      <CommercialPlansModal
        isOpen={showPlansModal}
        onClose={() => setShowPlansModal(false)}
        userUid={userUid}
        username={username}
      />

      {reviewSellerTarget && (
        <VerifiedReviewModal
          isOpen={true}
          onClose={() => setReviewSellerTarget(null)}
          sellerUsername={reviewSellerTarget}
          currentUsername={username || 'pioneer_me'}
          currentUid={userUid}
        />
      )}

      {pendingExternalTarget && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="comparator-external-confirm-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-zinc-950 border border-zinc-800 p-5 text-white space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 flex items-center justify-center shrink-0">
                  <ExternalLink className="w-4 h-4" />
                </div>
                <div>
                  <h3 id="comparator-external-confirm-title" className="text-sm font-black text-white">
                    Stai uscendo da HAVE2WANT PLUS
                  </h3>
                  <p className="text-[11px] text-amber-300 font-semibold">
                    Store esterno: {pendingExternalTarget.storeName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingExternalTarget(null)}
                className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
                aria-label="Chiudi conferma"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed">
              Stai per aprire <strong className="text-white">{pendingExternalTarget.storeName}</strong> al di fuori di{' '}
              <strong className="text-white">HAVE2WANT PLUS</strong>. L&apos;eventuale acquisto avviene fuori
              dall&apos;app, direttamente sul sito terzo e alle condizioni del sito terzo.
            </p>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingExternalTarget(null)}
                className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-xs font-bold cursor-pointer"
              >
                Annulla
              </button>
              <a
                href={toSafeExternalUrl(pendingExternalTarget.url) ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setPendingExternalTarget(null)}
                className="px-4 py-2 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] text-black text-xs font-black inline-flex items-center gap-1.5"
              >
                <span>Apri sito esterno</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
