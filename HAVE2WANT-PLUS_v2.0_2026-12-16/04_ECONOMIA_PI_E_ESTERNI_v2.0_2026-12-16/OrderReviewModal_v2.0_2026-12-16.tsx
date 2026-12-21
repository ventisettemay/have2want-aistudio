import React, { useEffect, useState } from 'react';
import { Star, X, Loader2, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { getKycStatus } from '@/lib/dataOrigin';
import {
  submitOrderReview,
  subscribeToOrderReview,
  subscribeToSellerReviews,
  summarizeReviews,
  deriveVerification,
  countVerifiedLevels,
  reportReviewDispute,
  type OrderReview,
  type ReviewVerification,
} from '@/lib/reviewsService';

const LEVEL_LABEL: Record<string, string> = {
  identity: 'Identità',
  purchase: 'Acquisto',
  payment: 'Pagamento',
  delivery: 'Consegna',
  experience: 'Esperienza',
};

function VerificationPanel({ verification }: { verification: ReviewVerification }) {
  const total = countVerifiedLevels(verification);
  return (
    <div className="rounded-xl border border-zinc-800 bg-black/40 p-2.5 space-y-1">
      <div className="text-[10px] font-bold text-zinc-400">
        Livelli verificati: {total} di 5
      </div>
      {Object.entries(verification).map(([key, level]) => (
        <div key={key} className="flex items-start gap-1.5 text-[10px]">
          <span className={level.verified ? 'text-emerald-400' : 'text-zinc-600'}>
            {level.verified ? '✔' : '✕'}
          </span>
          <span className="text-zinc-300 font-bold w-20 shrink-0">{LEVEL_LABEL[key] || key}</span>
          <span className="text-zinc-500">{level.evidence}</span>
        </div>
      ))}
    </div>
  );
}

function DisputeButton({ reviewId }: { reviewId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-[10px] text-zinc-500 underline cursor-pointer"
      >
        Segnala
      </button>
    );
  }

  return (
    <div className="mt-1 space-y-1">
      <textarea
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        rows={2}
        maxLength={500}
        placeholder="Motivo della segnalazione (almeno 10 caratteri)"
        className="w-full px-2 py-1 rounded-lg bg-black border border-zinc-800 text-[10px] text-white placeholder:text-zinc-600 outline-none"
      />
      <button
        type="button"
        disabled={sending}
        onClick={async () => {
          setSending(true);
          try {
            const result = await reportReviewDispute({ reviewId, reason });
            toast[result.ok ? 'success' : 'error'](result.ok ? 'Segnalazione inviata.' : result.error || 'Errore.');
            if (result.ok) setOpen(false);
          } finally {
            setSending(false);
          }
        }}
        className="px-2 py-1 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-bold cursor-pointer"
      >
        {sending ? 'Invio...' : 'Invia segnalazione'}
      </button>
    </div>
  );
}

interface OrderReviewModalProps {
  isOpen: boolean;
  order: Record<string, any> | null;
  onClose: () => void;
  onSubmitted?: () => void;
}

export default function OrderReviewModal({ isOpen, order, onClose, onSubmitted }: OrderReviewModalProps) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);
  const [existing, setExisting] = useState<OrderReview | null>(null);

  const orderId = String(order?.id ?? '');

  useEffect(() => {
    if (!isOpen || !orderId) {
      setExisting(null);
      return;
    }
    const unsubscribe = subscribeToOrderReview(orderId, setExisting);
    return unsubscribe;
  }, [isOpen, orderId]);

  useEffect(() => {
    if (isOpen) {
      setRating(0);
      setComment('');
    }
  }, [isOpen, orderId]);

  if (!isOpen || !order) return null;

  const handleSubmit = async () => {
    if (rating < 1) {
      toast.error('Seleziona da 1 a 5 stelle.');
      return;
    }
    setSaving(true);
    try {
      const identity = getKycStatus(
        order?.buyerKycVerifiedAt ? { dataOrigin: 'real', kycVerifiedAt: order.buyerKycVerifiedAt } : null
      );
      const result = await submitOrderReview({
        orderId,
        rating,
        comment,
        sellerUid: order.sellerUid || order.ownerUid || order.merchantId,
        identityVerified: identity.verified,
      });
      if (!result.ok) {
        toast.error(result.error || 'Recensione non salvata.');
        return;
      }
      toast.success('Recensione salvata.');
      if (onSubmitted) onSubmitted();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] bg-black/80 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-zinc-950 border border-zinc-800 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="text-sm font-black text-white">Recensione ordine</div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg bg-zinc-900 text-zinc-400 cursor-pointer" aria-label="Chiudi">
            <X className="w-4 h-4" />
          </button>
        </div>

        {existing ? (
          <div className="space-y-2">
            <div className="flex items-center gap-1 text-amber-400">
              {[1, 2, 3, 4, 5].map((n) => (
                <Star key={n} className={`w-4 h-4 ${n <= existing.rating ? 'fill-amber-400' : 'text-zinc-700'}`} />
              ))}
            </div>
            {existing.comment && <p className="text-xs text-zinc-300">{existing.comment}</p>}
            <div className="text-[11px] text-emerald-400 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Ordine già recensito.</span>
            </div>
          </div>
        ) : (
          <>
            <div className="text-[11px] text-zinc-400">
              {String(order.title || order.listingTitle || 'Ordine')} — la recensione è possibile solo dopo la consegna.
            </div>
            <VerificationPanel
              verification={deriveVerification(order, {
                identityVerified: getKycStatus(
                  order?.buyerKycVerifiedAt
                    ? { dataOrigin: 'real', kycVerifiedAt: order.buyerKycVerifiedAt }
                    : null
                ).verified,
                identityEvidence: getKycStatus(
                  order?.buyerKycVerifiedAt
                    ? { dataOrigin: 'real', kycVerifiedAt: order.buyerKycVerifiedAt }
                    : null
                ).reason,
              })}
            />
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setRating(n)}
                  className="cursor-pointer"
                  aria-label={`${n} stelle`}
                >
                  <Star className={`w-6 h-6 ${n <= rating ? 'fill-amber-400 text-amber-400' : 'text-zinc-700'}`} />
                </button>
              ))}
            </div>
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              maxLength={1000}
              rows={3}
              placeholder="Commento facoltativo"
              className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-800 text-xs text-white placeholder:text-zinc-600 outline-none focus:border-[#00ff66]"
            />
            <button
              type="button"
              onClick={handleSubmit}
              disabled={saving}
              className="w-full py-2 rounded-xl bg-[#00ff66] text-black text-xs font-black cursor-pointer disabled:opacity-60 flex items-center justify-center gap-1.5"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Star className="w-4 h-4" />}
              <span>{saving ? 'Salvataggio...' : 'Pubblica recensione'}</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export function SellerRating({ sellerUid, compact = false }: { sellerUid: string; compact?: boolean }) {
  const [reviews, setReviews] = useState<OrderReview[]>([]);

  useEffect(() => {
    const unsubscribe = subscribeToSellerReviews(sellerUid, setReviews);
    return unsubscribe;
  }, [sellerUid]);

  const summary = summarizeReviews(reviews);

  if (!sellerUid || summary.count === 0) {
    return <span className="text-[11px] text-zinc-500">Nessuna recensione verificata</span>;
  }

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1 text-[11px] text-amber-400 font-bold">
        <Star className="w-3.5 h-3.5 fill-amber-400" />
        <span>{summary.average} / 5</span>
        <span className="text-zinc-500 font-normal">({summary.count} recensioni)</span>
      </div>
      {!compact && (
        <ul className="space-y-1">
          {reviews.slice(0, 3).map((review) => (
            <li key={review.id} className="text-[11px] text-zinc-400">
              {review.rating}/5{review.comment ? ` — ${review.comment}` : ''}
              {review.verification ? (
                <span className="text-zinc-600"> · {countVerifiedLevels(review.verification)}/5 livelli verificati</span>
              ) : null}
              <div>
                <DisputeButton reviewId={review.id} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
