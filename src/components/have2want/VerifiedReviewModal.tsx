import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  Star,
  ShieldCheck,
  AlertTriangle,
  Flag,
  CheckCircle2,
  XCircle,
  FileText,
  Scale,
} from 'lucide-react';
import { toast } from 'sonner';
import { Order } from '@/types';
import {
  VerifiedReview,
  ReviewDispute,
  ModerationLogEntry,
  listVerifiedReviews,
  listReviewDisputes,
  listModerationLogs,
  submitVerifiedReview,
  computeSellerReputation,
  reportReviewAbuse,
  resolveReviewDispute,
  mergeCloudVerifiedReviews,
  mergeCloudDisputes,
  mergeCloudModerationLogs,
} from '@/lib/verifiedReviewsService';
import {
  subscribeToVerifiedReviews,
  subscribeToReviewDisputes,
  subscribeToModerationLogs,
} from '@/lib/firestoreService';

interface VerifiedReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  order?: Order | null;
  sellerUsername?: string;
  currentUid?: string;
  currentUsername?: string;
  piIdentityVerified?: boolean;
  onReviewSubmitted?: (review: VerifiedReview) => void;
}

const VERIFICATION_LABELS: {
  key: keyof VerifiedReview['verifications'];
  title: string;
}[] = [
  { key: 'authorIdentityVerified', title: '1. Identità autore' },
  { key: 'purchaseVerified', title: '2. Acquisto' },
  { key: 'paymentVerified', title: '3. Pagamento' },
  { key: 'deliveryVerified', title: '4. Consegna' },
  { key: 'experienceDocumented', title: '5. Esperienza documentata' },
];

export default function VerifiedReviewModal({
  isOpen,
  onClose,
  order,
  sellerUsername,
  currentUid = 'local_user',
  currentUsername = 'pioneer_me',
  piIdentityVerified = false,
  onReviewSubmitted,
}: VerifiedReviewModalProps) {
  const [activeTab, setActiveTab] = useState<'SCRIVI' | 'STORICO' | 'CONTENZIOSO'>(
    order ? 'SCRIVI' : 'STORICO'
  );
  const [rating, setRating] = useState<number>(5);
  const [comment, setComment] = useState('');
  const [proofSummary, setProofSummary] = useState('');
  const [reviews, setReviews] = useState<VerifiedReview[]>(() => listVerifiedReviews());
  const [disputes, setDisputes] = useState<ReviewDispute[]>(() => listReviewDisputes());
  const [modLogs, setModLogs] = useState<ModerationLogEntry[]>(() => listModerationLogs());
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [reportType, setReportType] = useState<'report_abuse' | 'request_proof' | 'seller_appeal'>(
    'report_abuse'
  );

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(order ? 'SCRIVI' : 'STORICO');
    setReviews(listVerifiedReviews());
    setDisputes(listReviewDisputes());
    setModLogs(listModerationLogs());

    const u1 = subscribeToVerifiedReviews((rows) => setReviews(mergeCloudVerifiedReviews(rows)));
    const u2 = subscribeToReviewDisputes((rows) => setDisputes(mergeCloudDisputes(rows)));
    const u3 = subscribeToModerationLogs((rows) => setModLogs(mergeCloudModerationLogs(rows)));
    return () => {
      u1();
      u2();
      u3();
    };
  }, [isOpen, order]);

  const targetSeller = sellerUsername || order?.sellerUsername || '';
  const summary = useMemo(
    () => (targetSeller ? computeSellerReputation(targetSeller, reviews) : null),
    [targetSeller, reviews]
  );

  const visibleReviews = useMemo(() => {
    if (!targetSeller) return reviews;
    const norm = targetSeller.replace(/^@+/, '').toLowerCase();
    return reviews.filter(
      (r) => r.sellerUsername.replace(/^@+/, '').toLowerCase() === norm
    );
  }, [reviews, targetSeller]);

  if (!isOpen) return null;

  const handleSubmitReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!order) return;

    const res = submitVerifiedReview({
      order,
      rating,
      comment,
      proofSummary,
      buyerUid: currentUid,
      buyerUsername: currentUsername,
      piIdentityVerified,
      isDemo: String(order.handshakeTxId || '').startsWith('DEMO-'),
    });

    if (!res.ok || !res.review) {
      toast.error(res.error || 'Impossibile inviare recensione');
      return;
    }

    setReviews(listVerifiedReviews());
    setComment('');
    setProofSummary('');
    setActiveTab('STORICO');
    toast.success(
      res.review.moderationStatus === 'richiesta_prove'
        ? 'Recensione salvata in stato "Richiesta prove" per controllo antifrode.'
        : 'Recensione verificata pubblicata e salvata su Firestore!'
    );
    if (onReviewSubmitted) onReviewSubmitted(res.review);
  };

  const handleOpenReport = (reviewId: string) => {
    const res = reportReviewAbuse({
      reviewId,
      actorUid: currentUid,
      actorUsername: currentUsername,
      type: reportType,
      reason: reportReason,
    });
    if (!res.ok) {
      toast.error(res.error || 'Errore invio segnalazione');
      return;
    }
    setReviews(listVerifiedReviews());
    setDisputes(listReviewDisputes());
    setModLogs(listModerationLogs());
    setReportingId(null);
    setReportReason('');
    toast.success('Segnalazione/richiesta prove registrata nel registro di moderazione.');
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md">
      <div className="w-full max-w-2xl max-h-[92vh] bg-zinc-950 border border-zinc-800 rounded-3xl shadow-2xl flex flex-col text-white overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#00ff66]" />
            <div>
              <h3 className="text-sm sm:text-base font-black text-white">
                Recensioni Verificate &amp; Antifrode
              </h3>
              <p className="text-[11px] text-zinc-400">
                1 recensione per ordine · 5 verifiche indipendenti · nessun voto predefinito
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex gap-2 px-5 pt-3 pb-2 border-b border-zinc-900">
          {order && (
            <button
              type="button"
              onClick={() => setActiveTab('SCRIVI')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer ${
                activeTab === 'SCRIVI'
                  ? 'bg-[#00ff66] text-black'
                  : 'bg-zinc-900 text-zinc-300'
              }`}
            >
              Valuta Ordine
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('STORICO')}
            className={`px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer ${
              activeTab === 'STORICO'
                ? 'bg-[#00ff66] text-black'
                : 'bg-zinc-900 text-zinc-300'
            }`}
          >
            Storico &amp; Media ({visibleReviews.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('CONTENZIOSO')}
            className={`px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer ${
              activeTab === 'CONTENZIOSO'
                ? 'bg-[#00ff66] text-black'
                : 'bg-zinc-900 text-zinc-300'
            }`}
          >
            Dispute &amp; Log ({disputes.length})
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {summary && (
            <div className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="text-[10px] uppercase font-bold text-zinc-400">
                  Venditore: {targetSeller}
                </div>
                <div className="text-xl font-black text-amber-300 mt-1">
                  {summary.averageStars !== null
                    ? `${summary.averageStars.toFixed(2)} ★ (${summary.totalReviews})`
                    : 'Nessuna recensione verificata (0)'}
                </div>
                <div className="text-[11px] text-zinc-400 mt-1">
                  Consegne verificate: {summary.verifiedDeliveredCount} · 5/5 verifiche:{' '}
                  {summary.fullyVerifiedCount}
                </div>
              </div>
              <div className="space-y-1">
                {([5, 4, 3, 2, 1] as const).map((star) => {
                  const cnt = summary.distribution[star] || 0;
                  const pct = summary.totalReviews > 0 ? Math.round((cnt / summary.totalReviews) * 100) : 0;
                  return (
                    <div key={star} className="flex items-center gap-2 text-[11px]">
                      <span className="w-7 font-mono text-zinc-300">{star}★</span>
                      <div className="flex-1 h-2 rounded bg-zinc-800 overflow-hidden">
                        <div className="h-full bg-amber-400" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="w-6 text-right font-mono text-zinc-400">{cnt}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'SCRIVI' && order && (
            <form onSubmit={handleSubmitReview} className="space-y-4">
              <div className="p-3.5 rounded-xl bg-black border border-zinc-800 space-y-1">
                <div className="font-bold text-white">{order.itemTitle}</div>
                <div className="text-[11px] text-zinc-400">
                  Ordine #{order.id} · Venditore: {order.sellerUsername}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-zinc-200 block">Valutazione (1–5 stelle)</label>
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setRating(n)}
                      className={`px-3 py-2 rounded-xl border font-black flex items-center gap-1 cursor-pointer ${
                        rating >= n
                          ? 'bg-amber-400/20 border-amber-400 text-amber-300'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-500'
                      }`}
                    >
                      <Star className="w-3.5 h-3.5" />
                      <span>{n}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-zinc-200 block">Commento facoltativo</label>
                <textarea
                  rows={3}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Descrivi stato reale dell'articolo, puntualità e trasparenza..."
                  className="w-full p-2.5 rounded-xl bg-black border border-zinc-800 text-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-zinc-200 block">
                  Prova / dettaglio esperienza (facoltativo)
                </label>
                <input
                  type="text"
                  value={proofSummary}
                  onChange={(e) => setProofSummary(e.target.value)}
                  placeholder="Es. Numero ricevuta ritiro, confezione integra, prova d'uso..."
                  className="w-full p-2.5 rounded-xl bg-black border border-zinc-800 text-white"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] text-black font-black cursor-pointer"
              >
                Pubblica Recensione Verificata
              </button>
            </form>
          )}

          {activeTab === 'STORICO' && (
            <div className="space-y-3">
              {visibleReviews.length === 0 ? (
                <div className="p-6 text-center rounded-2xl bg-zinc-900/50 border border-zinc-800 text-zinc-400">
                  Nessuna recensione verificata registrata. I profili senza recensioni non ricevono punteggi stimati.
                </div>
              ) : (
                visibleReviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-black text-amber-300">{rev.rating} ★</span>
                          <span className="font-bold text-white">{rev.buyerUsername}</span>
                          <span className="text-[10px] font-mono text-zinc-400">
                            Ordine {rev.orderId}
                          </span>
                          {rev.isDemo && (
                            <span className="px-2 py-0.5 rounded bg-sky-900/50 text-sky-300 text-[10px] font-bold">
                              Demo (esclusa da media reale)
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 text-[10px] font-mono">
                            {rev.moderationStatus}
                          </span>
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-0.5">{rev.targetName}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setReportingId(reportingId === rev.id ? null : rev.id)}
                        className="px-2.5 py-1 rounded-lg bg-zinc-950 hover:bg-red-950/50 text-zinc-400 hover:text-red-300 text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        <Flag className="w-3 h-3" />
                        <span>Segnala / Prove</span>
                      </button>
                    </div>

                    {rev.comment && <p className="text-zinc-200 leading-relaxed">{rev.comment}</p>}

                    {/* 5 verifiche rigorosamente indipendenti */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                      {VERIFICATION_LABELS.map((dim) => {
                        const info = rev.verifications[dim.key];
                        return (
                          <div
                            key={dim.key}
                            className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center gap-1.5 ${
                              info?.verified
                                ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-300'
                                : 'bg-black/60 border-zinc-800 text-zinc-400'
                            }`}
                          >
                            {info?.verified ? (
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5 shrink-0 text-zinc-500" />
                            )}
                            <span className="truncate">
                              <strong>{dim.title}:</strong> {info?.evidenceLabel}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {reportingId === rev.id && (
                      <div className="p-3 rounded-xl bg-black border border-zinc-800 space-y-2">
                        <select
                          value={reportType}
                          onChange={(e) => setReportType(e.target.value as any)}
                          className="w-full p-2 rounded-lg bg-zinc-900 border border-zinc-800 text-xs"
                        >
                          <option value="report_abuse">Segnala abuso o manipolazione</option>
                          <option value="request_proof">Richiedi prove documentali</option>
                          <option value="seller_appeal">Procedura di riesame venditore</option>
                        </select>
                        <input
                          type="text"
                          value={reportReason}
                          onChange={(e) => setReportReason(e.target.value)}
                          placeholder="Motivo circostanziato..."
                          className="w-full p-2 rounded-lg bg-zinc-900 border border-zinc-800 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => handleOpenReport(rev.id)}
                          className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-bold text-xs cursor-pointer"
                        >
                          Invia nel registro moderazione
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'CONTENZIOSO' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="font-bold text-zinc-300 flex items-center gap-1.5">
                  <Scale className="w-4 h-4 text-amber-400" />
                  <span>Contestazioni &amp; Richieste Prove ({disputes.length})</span>
                </div>
                {disputes.length === 0 ? (
                  <p className="text-zinc-500">Nessuna contestazione aperta.</p>
                ) : (
                  disputes.map((d) => (
                    <div
                      key={d.id}
                      className="p-3 rounded-xl bg-zinc-900/70 border border-zinc-800 space-y-2"
                    >
                      <div className="flex justify-between">
                        <span className="font-bold text-white">
                          {d.type} · Recensione {d.reviewId}
                        </span>
                        <span className="font-mono text-amber-300">{d.status}</span>
                      </div>
                      <p className="text-zinc-300">{d.reason}</p>
                      {(d.status === 'aperta' || d.status === 'richiesta_prove') && (
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              resolveReviewDispute({
                                disputeId: d.id,
                                actorUid: currentUid,
                                actorUsername: currentUsername,
                                decision: 'conferma_recensione',
                                hasVerifiedAbuseProof: false,
                                resolutionNote: 'Recensione documentata confermata dopo riesame.',
                              });
                              setReviews(listVerifiedReviews());
                              setDisputes(listReviewDisputes());
                              setModLogs(listModerationLogs());
                            }}
                            className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Conferma recensione
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const r = resolveReviewDispute({
                                disputeId: d.id,
                                actorUid: currentUid,
                                actorUsername: currentUsername,
                                decision: 'sospendi_abuso',
                                hasVerifiedAbuseProof: Boolean(d.proofNote),
                                resolutionNote: 'Abuso verificato tramite prova documentale.',
                              });
                              if (!r.ok) toast.error(r.error);
                              setReviews(listVerifiedReviews());
                              setDisputes(listReviewDisputes());
                              setModLogs(listModerationLogs());
                            }}
                            className="px-2.5 py-1 rounded-lg bg-rose-700 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Sospendi solo con prova verificata
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              <div className="space-y-2 pt-2 border-t border-zinc-800">
                <div className="font-bold text-zinc-300 flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-[#00ff66]" />
                  <span>Registro Audit Moderazione ({modLogs.length})</span>
                </div>
                {modLogs.slice(0, 12).map((log) => (
                  <div
                    key={log.id}
                    className="p-2.5 rounded-xl bg-black border border-zinc-900 text-[11px] space-y-0.5"
                  >
                    <div className="flex justify-between font-bold text-zinc-200">
                      <span>{log.action}</span>
                      <span className="font-mono text-zinc-400">{log.basis}</span>
                    </div>
                    <div className="text-zinc-400">{log.justification}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
