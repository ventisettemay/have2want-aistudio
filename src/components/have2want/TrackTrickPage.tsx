import React, { useState, useEffect } from 'react';
import {
  Radar,
  Search,
  Sparkles,
  AlertTriangle,
  Eye,
  CheckCircle2,
  Coins,
  X,
  Loader2,
  Clock,
} from 'lucide-react';
import { toast } from 'sonner';
import { resolveApiUrl } from '@/lib/apiConfig';
import { getClientAuthHeaders } from '@/lib/clientAuthHeaders';
import {
  saveTrackTrickReportToCloud,
  subscribeToCloudKmZeroProducts,
  subscribeToCloudShops,
  subscribeToCloudTrackTrickReports,
} from '@/lib/firestoreService';
import { GLOBAL_PHYSICAL_PRODUCTS } from '@/lib/globalProductsCatalog';
import {
  collectUnifiedComparatorOffers,
  compareOffers,
} from '@/lib/universalComparator';
import {
  computeSellerReputation,
  listVerifiedReviews,
  subscribeToVerifiedReviews,
  VerifiedReviewRecord,
} from '@/lib/verifiedReviewsService';
import PageHeader from './PageHeader';
import DisappearingAdBanner from './DisappearingAdBanner';

interface TrackTrickSectionBlock {
  headline: string;
  points: string[];
}

export interface TrackTrickAnalysisData {
  id?: string;
  entityName: string;
  summary: string;
  riskScore: number;
  provider?: string;
  trueCost: TrackTrickSectionBlock;
  trick: TrackTrickSectionBlock;
  watch: TrackTrickSectionBlock;
  act: TrackTrickSectionBlock;
  track: TrackTrickSectionBlock;
  certified: TrackTrickSectionBlock;
}

interface TrackTrickPageProps {
  isOpen?: boolean;
  onClose?: () => void;
  embedded?: boolean;
  onOpenLocalMarket?: () => void;
  onOpenExternalMarket?: () => void;
  initialQuery?: string;
  initialQueryTrigger?: number;
  geoLabel?: string;
  listings?: any[];
  onLocateOfferOnMap?: (query: string) => void;
}

export default function TrackTrickPage({
  isOpen = true,
  onClose,
  embedded = false,
  onOpenLocalMarket,
  onOpenExternalMarket,
  initialQuery = '',
  initialQueryTrigger = 0,
  geoLabel = '',
  listings = [],
  onLocateOfferOnMap,
}: TrackTrickPageProps) {
  const [queryText, setQueryText] = useState(initialQuery || '');

  useEffect(() => {
    if (initialQuery && initialQuery.trim().length > 0) {
      setQueryText(initialQuery.trim());
    }
  }, [initialQuery, initialQueryTrigger]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<TrackTrickAnalysisData | null>(null);
  const [savedReports, setSavedReports] = useState<any[]>([]);
  const [cloudKmZero, setCloudKmZero] = useState<Record<string, any>[]>([]);
  const [cloudShops, setCloudShops] = useState<Record<string, any>[]>([]);
  const [verifiedReviews, setVerifiedReviews] = useState<VerifiedReviewRecord[]>(() =>
    listVerifiedReviews()
  );
  const [realPlatformEvidence, setRealPlatformEvidence] = useState<{
    matchedOffersCount: number;
    lowestTotalPi: number | null;
    missingDataCount: number;
    verifiedReviewTotal: number;
    verifiedReviewAverage: number | null;
    topMatches: { title: string; channelLabel: string; sourceName: string; totalPi: number | null }[];
  } | null>(null);

  useEffect(() => {
    if (!isOpen && !embedded) return;
    const unsubReports = subscribeToCloudTrackTrickReports((reports) => {
      setSavedReports(reports);
    });
    const unsubKm0 = subscribeToCloudKmZeroProducts((items) => {
      setCloudKmZero(items.filter((i) => i && !i.isDemo));
    });
    const unsubShops = subscribeToCloudShops((items) => {
      setCloudShops(items.filter((i) => i && !i.isDemo));
    });
    const unsubReviews = subscribeToVerifiedReviews((items) => {
      setVerifiedReviews(items);
    });
    return () => {
      unsubReports();
      unsubKm0();
      unsubShops();
      unsubReviews();
    };
  }, [isOpen, embedded]);

  if (!isOpen && !embedded) return null;

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = queryText.trim();
    if (!cleaned) return;

    setIsAnalyzing(true);
    try {
      const unified = collectUnifiedComparatorOffers({
        listings: Array.isArray(listings) ? listings : [],
        kmZeroProducts: cloudKmZero,
        internalMerchants: cloudShops,
        globalProducts: GLOBAL_PHYSICAL_PRODUCTS,
      });
      const cmp = compareOffers({
        offers: unified,
        query: cleaned,
        sector: 'ALL',
        criterion: 'miglior_rapporto_qp',
      });

      const matchedResults = cmp.results;
      const priced = matchedResults
        .map((r) => r.offer.totalEstimatedPi)
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      const lowestTotalPi = priced.length > 0 ? Math.min(...priced) : null;
      const missingDataCount = matchedResults.filter((r) => r.offer.datiMancanti.length > 0).length;

      const matchedSellers = Array.from(
        new Set(matchedResults.map((r) => r.offer.sourceName).filter(Boolean))
      );
      let verifiedReviewTotal = 0;
      let weightedSum = 0;
      for (const seller of matchedSellers) {
        const rep = computeSellerReputation(seller, verifiedReviews);
        if (rep.totalReviews > 0 && rep.averageStars !== null) {
          verifiedReviewTotal += rep.totalReviews;
          weightedSum += rep.averageStars * rep.totalReviews;
        }
      }
      const verifiedReviewAverage =
        verifiedReviewTotal > 0 ? Math.round((weightedSum / verifiedReviewTotal) * 10) / 10 : null;

      const evidenceSummary = {
        matchedOffersCount: matchedResults.length,
        lowestTotalPi,
        missingDataCount,
        verifiedReviewTotal,
        verifiedReviewAverage,
        topMatches: matchedResults.slice(0, 4).map((r) => ({
          title: r.offer.title,
          channelLabel: r.offer.channelLabel,
          sourceName: r.offer.sourceName,
          totalPi: r.offer.totalEstimatedPi,
        })),
      };
      setRealPlatformEvidence(evidenceSummary);

      const authHeaders = await getClientAuthHeaders();
      const res = await fetch(resolveApiUrl('/api/ai/assist'), {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          targetSection: 'TRACKTRICK',
          textPrompt: cleaned,
          context: evidenceSummary,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.analysis) {
        toast.error(
          res.status === 401
            ? 'Accedi con il tuo account per avviare l’analisi Track&Trick AI.'
            : data?.error || 'Analisi TrackTrick non disponibile.'
        );
        return;
      }
      const parsed: TrackTrickAnalysisData = data.analysis;

      const enriched: TrackTrickAnalysisData = {
        ...parsed,
        provider: data?.provider || 'local',
      };
      setAnalysis(enriched);

      await saveTrackTrickReportToCloud({
        entityName: enriched.entityName,
        queryText: cleaned,
        summary: enriched.summary,
        riskScore: enriched.riskScore,
        trueCostHeadline: enriched.trueCost.headline,
        trickHeadline: enriched.trick.headline,
        watchHeadline: enriched.watch.headline,
        actHeadline: enriched.act.headline,
        trackHeadline: enriched.track.headline,
        certifiedHeadline: enriched.certified.headline,
        provider: enriched.provider,
      });
    } catch {
      toast.error('Errore connessione TrackTrick AI');
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div
      className={
        embedded
          ? 'w-full h-full bg-[#0a0800] text-white flex flex-col overflow-y-auto'
          : 'fixed inset-0 z-50 pt-16 bg-zinc-950/95 backdrop-blur-md text-white flex flex-col overflow-y-auto'
      }
    >
      {embedded && (
        <div
          data-page="tracktrick"
          className="relative w-full border-b border-amber-500/25 bg-gradient-to-b from-amber-500/10 via-[#0a0800] to-[#0a0800] px-4 pt-4 pb-3"
        >
          <div className="max-w-3xl w-full mx-auto flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[10px] font-mono uppercase tracking-[0.25em] text-amber-400/80">
                Pagina 8 · Radar antifrode &amp; Trasparenza
              </div>
              <div className="text-sm sm:text-base font-black tracking-wide text-white truncate">
                Track <span className="text-amber-400">&amp;</span> Trick
              </div>
              <div className="text-[10px] font-mono text-zinc-400 truncate">
                Tra Prodotti del Mondo e Market esterni · track, trick, act
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {onLocateOfferOnMap && (
                <button
                  type="button"
                  onClick={() => onLocateOfferOnMap(queryText || geoLabel || '')}
                  className="px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-[10px] font-black text-[#00ff66] hover:border-[#00ff66] cursor-pointer"
                >
                  📍 Mappa
                </button>
              )}
              {onOpenLocalMarket && (
                <button
                  type="button"
                  onClick={onOpenLocalMarket}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[10px] font-black text-emerald-300 hover:border-emerald-400 cursor-pointer"
                >
                  ← Market interno
                </button>
              )}
              {onOpenExternalMarket && (
                <button
                  type="button"
                  onClick={onOpenExternalMarket}
                  className="px-2.5 py-1.5 rounded-lg bg-orange-500/10 border border-orange-500/30 text-[10px] font-black text-orange-300 hover:border-orange-400 cursor-pointer"
                >
                  Market esterni →
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="max-w-3xl w-full mx-auto px-4 pt-4 pb-10 space-y-4">
        {!embedded && (
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <svg
                viewBox="0 0 24 24"
                className="w-6 h-6 shrink-0 text-[#fbbf24]"
                fill="none"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="2" opacity="0.65" />
                <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="2" />
                <path d="M12 12l6-5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-base sm:text-lg font-black tracking-wider text-white">
                    Track<span className="text-[#fbbf24]">Trick</span>
                  </h1>
                  <span className="text-[10px] font-mono font-bold text-[#fbbf24]">
                    RADAR ANTIFRODE
                  </span>
                </div>
                <p className="text-[11px] font-mono tracking-widest text-zinc-400">
                  TRACK. TRICK. ACT. · Trasparenza e svelamento costi nascosti
                </p>
              </div>
            </div>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Chiudi TrackTrick AI"
                className="p-2 bg-transparent border-0 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        <DisappearingAdBanner placement="tracktrick" />

        {/* Input ricerca / entità o documento */}
        <form onSubmit={handleAnalyze} className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#fbbf24] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Inserisci prodotto, contratto, bolletta, marchio o tariffa da verificare..."
              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-black border border-zinc-800 text-xs sm:text-sm text-white placeholder-zinc-500 focus:border-[#fbbf24] focus:outline-none"
              required
            />
          </div>
          <button
            type="submit"
            disabled={isAnalyzing || !queryText.trim()}
            className="px-5 py-2.5 rounded-xl bg-[#fbbf24] hover:bg-[#00e65c] text-black text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 shrink-0 shadow-lg shadow-[#fbbf24]/20"
          >
            {isAnalyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>{isAnalyzing ? 'Scansione in corso...' : 'Scansiona Trucco'}</span>
          </button>
        </form>

        {/* Canali di Soluzione Diretti: Offerte Locali Pi Coin vs Cataloghi Esteri Affiliati */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => {
              if (onOpenLocalMarket) onOpenLocalMarket();
              else if (onClose) onClose();
            }}
            className="p-3 rounded-2xl bg-gradient-to-r from-emerald-950/60 to-zinc-900 border border-emerald-500/30 hover:border-[#fbbf24] flex items-center justify-between text-left group transition-all cursor-pointer"
          >
            <div className="space-y-0.5">
              <span className="text-[10px] font-mono text-[#fbbf24] uppercase font-bold block">
                Circuito Interno Pi Network
              </span>
              <span className="text-xs font-black text-white group-hover:text-[#fbbf24] transition-colors">
                Negozi Locali &amp; Annunci P2P (π)
              </span>
              <p className="text-[10px] text-zinc-400">Prezzi trasparenti in Pi Coin sul Globo e Km0</p>
            </div>
            <span className="text-xs font-bold text-[#fbbf24] group-hover:translate-x-1 transition-transform">
              →
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (onOpenExternalMarket) onOpenExternalMarket();
              else if (onClose) onClose();
            }}
            className="p-3 rounded-2xl bg-gradient-to-r from-purple-950/40 to-zinc-900 border border-purple-500/30 hover:border-purple-400 flex items-center justify-between text-left group transition-all cursor-pointer"
          >
            <div className="space-y-0.5">
              <span className="text-[10px] font-mono text-purple-300 uppercase font-bold block">
                Canale Esterno Tracciato
              </span>
              <span className="text-xs font-black text-white group-hover:text-purple-300 transition-colors">
                Cataloghi Affiliati Mondiali
              </span>
              <p className="text-[10px] text-zinc-400">Verifica offerta sui marketplace internazionali</p>
            </div>
            <span className="text-xs font-bold text-purple-300 group-hover:translate-x-1 transition-transform">
              →
            </span>
          </button>
        </div>

        {/* Scheda Analisi 6 Pilastri */}
        {analysis && (
          <div className="space-y-3 pt-2">
            <div className="p-4 rounded-2xl bg-zinc-900/80 border border-zinc-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest block">
                  Entità scansionata
                </span>
                <h3 className="text-sm sm:text-base font-black text-white truncate">{analysis.entityName}</h3>
                <p className="text-xs text-zinc-400 line-clamp-2 mt-0.5">{analysis.summary}</p>
              </div>
                <div className="text-right shrink-0">
                  <div
                    className={`text-base font-mono font-black ${
                      (realPlatformEvidence?.matchedOffersCount || 0) > 0
                        ? 'text-emerald-300'
                        : analysis.riskScore >= 65
                        ? 'text-red-400'
                        : analysis.riskScore >= 40
                        ? 'text-amber-300'
                        : 'text-[#fbbf24]'
                    }`}
                  >
                    {(realPlatformEvidence?.matchedOffersCount || 0) > 0
                      ? 'Confronto Neutrale'
                      : `Indice Attenzione ${analysis.riskScore}%`}
                  </div>
                  <div className="text-[10px] font-mono text-zinc-500 uppercase">
                    Motore: {analysis.provider || 'AI Radar'}
                  </div>
                </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* TrueCost */}
              <div className="p-3.5 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-black text-[#fbbf24]">
                  <Coins className="w-3.5 h-3.5" />
                  <span>TrueCost (Confronto Costi Dichiarati)</span>
                </div>
                <div className="text-xs font-bold text-white">{analysis.trueCost.headline}</div>
                <ul className="space-y-1 text-[11px] text-zinc-300">
                  {analysis.trueCost.points.map((pt, i) => (
                    <li key={i}>• {pt}</li>
                  ))}
                </ul>
              </div>

              {/* Trick */}
              <div className="p-3.5 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-1.5">
                <div
                  className={`flex items-center gap-1.5 text-xs font-black ${
                    (realPlatformEvidence?.matchedOffersCount || 0) > 0 ? 'text-sky-300' : 'text-red-400'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>
                    {(realPlatformEvidence?.matchedOffersCount || 0) > 0
                      ? 'Confronto & Parere Su Richiesta'
                      : 'Clausole & Costi Esterni da Verificare'}
                  </span>
                </div>
                <div className="text-xs font-bold text-white">{analysis.trick.headline}</div>
                <ul className="space-y-1 text-[11px] text-zinc-300">
                  {analysis.trick.points.map((pt, i) => (
                    <li key={i}>• {pt}</li>
                  ))}
                </ul>
              </div>

              {/* Watch */}
              <div className="p-3.5 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-black text-amber-300">
                  <Eye className="w-3.5 h-3.5" />
                  <span>Watch (Cosa Tenere d'Occhio)</span>
                </div>
                <div className="text-xs font-bold text-white">{analysis.watch.headline}</div>
                <ul className="space-y-1 text-[11px] text-zinc-300">
                  {analysis.watch.points.map((pt, i) => (
                    <li key={i}>• {pt}</li>
                  ))}
                </ul>
              </div>

              {/* Act */}
              <div className="p-3.5 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-black text-sky-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Act (Azione Consigliata per Risparmiare)</span>
                </div>
                <div className="text-xs font-bold text-white">{analysis.act.headline}</div>
                <ul className="space-y-1 text-[11px] text-zinc-300">
                  {analysis.act.points.map((pt, i) => (
                    <li key={i}>• {pt}</li>
                  ))}
                </ul>
              </div>

              {/* Track */}
              <div className="p-3.5 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-black text-violet-300">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Track (Andamento Nel Tempo)</span>
                </div>
                <div className="text-xs font-bold text-white">{analysis.track.headline}</div>
                <ul className="space-y-1 text-[11px] text-zinc-300">
                  {analysis.track.points.map((pt, i) => (
                    <li key={i}>• {pt}</li>
                  ))}
                </ul>
              </div>

              {/* Certified */}
              <div className="p-3.5 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-black text-emerald-300">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Certified (Verifiche Documentabili)</span>
                </div>
                <div className="text-xs font-bold text-white">{analysis.certified.headline}</div>
                <ul className="space-y-1 text-[11px] text-zinc-300">
                  {analysis.certified.points.map((pt, i) => (
                    <li key={i}>• {pt}</li>
                  ))}
                </ul>
              </div>
            </div>

            {realPlatformEvidence && (
              <div className="p-3.5 rounded-2xl bg-black border border-zinc-800 space-y-2 text-xs">
                <div className="font-black text-[#fbbf24]">
                  Riscontri Reali Piattaforma HAVE2WANT (Comparatore &amp; Recensioni Verificate)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                  <div className="p-2 rounded-lg bg-zinc-950 border border-zinc-900">
                    <div className="text-zinc-500">Offerte collegate</div>
                    <div className="font-mono font-bold text-white">
                      {realPlatformEvidence.matchedOffersCount}
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-zinc-950 border border-zinc-900">
                    <div className="text-zinc-500">Minimo totale rilevato</div>
                    <div className="font-mono font-bold text-[#fbbf24]">
                      {realPlatformEvidence.lowestTotalPi !== null
                        ? `${realPlatformEvidence.lowestTotalPi.toFixed(2)} π`
                        : 'Non rilevato'}
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-zinc-950 border border-zinc-900">
                    <div className="text-zinc-500">Dati mancanti</div>
                    <div className="font-mono font-bold text-amber-300">
                      {realPlatformEvidence.missingDataCount} offerte
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-zinc-950 border border-zinc-900">
                    <div className="text-zinc-500">Recensioni verificate</div>
                    <div className="font-mono font-bold text-white">
                      {realPlatformEvidence.verifiedReviewAverage !== null
                        ? `${realPlatformEvidence.verifiedReviewAverage.toFixed(1)} (${realPlatformEvidence.verifiedReviewTotal})`
                        : '0 recensioni'}
                    </div>
                  </div>
                </div>
                {realPlatformEvidence.topMatches.length > 0 && (
                  <div className="space-y-1 text-[11px] text-zinc-300">
                    {realPlatformEvidence.topMatches.map((m, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-2 border-t border-zinc-900 pt-1">
                        <span className="truncate">
                          {m.title} · <span className="text-zinc-500">{m.channelLabel} · {m.sourceName}</span>
                        </span>
                        <span className="font-mono text-[#fbbf24] shrink-0">
                          {m.totalPi !== null ? `${m.totalPi.toFixed(2)} π` : 'N/D'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Archivio privato utente su Firestore */}
        {savedReports.length > 0 && (
          <div className="space-y-2 pt-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-zinc-400">
              <Clock className="w-3.5 h-3.5 text-[#fbbf24]" />
              <span>Verifiche salvate ({savedReports.length})</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {savedReports.slice(0, 6).map((rep) => (
                <div
                  key={rep.id}
                  className="p-3 rounded-xl bg-zinc-900/50 border border-zinc-800 text-xs flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate">{rep.entityName}</div>
                    <div className="text-[11px] text-zinc-400 truncate">{rep.summary}</div>
                  </div>
                  <span className="text-[11px] font-mono font-black text-amber-300 shrink-0">
                    {rep.riskScore}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
