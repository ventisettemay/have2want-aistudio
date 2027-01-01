// Recensioni post-consegna: una sola recensione per ordine, salvata su Firestore.
// La validazione e i controlli di accesso sono funzioni pure, così sono verificabili.

import { collection, doc, getDoc, onSnapshot, orderBy, query, setDoc, where, limit, serverTimestamp } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

function cleanData(obj: any): any {
  if (obj === null || obj === undefined) return obj;
  if (Array.isArray(obj)) return obj.map(cleanData);
  if (typeof obj === 'object' && !(obj instanceof Date)) {
    return Object.fromEntries(
      Object.entries(obj)
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => [key, cleanData(value)])
    );
  }
  return obj;
}

export const REVIEWS_COLLECTION = 'order_reviews';
const ORDERS_COLLECTION = 'marketplace_orders';
const DELIVERED_STATUSES = ['completato_ritirato', 'delivered', 'completed', 'consegnato'];

export interface OrderReviewInput {
  orderId: string;
  rating: number;
  comment?: string;
  sellerUid?: string;
  identityVerified?: boolean;
}

export interface ReviewValidation {
  ok: boolean;
  error?: string;
  rating?: number;
  comment?: string;
}

export interface ReviewVerificationLevel {
  verified: boolean;
  evidence: string;
}

export interface ReviewVerification {
  identity: ReviewVerificationLevel;
  purchase: ReviewVerificationLevel;
  payment: ReviewVerificationLevel;
  delivery: ReviewVerificationLevel;
  experience: ReviewVerificationLevel;
}

export interface OrderReview {
  id: string;
  orderId: string;
  buyerUid: string;
  sellerUid: string;
  rating: number;
  comment: string;
  createdAt?: string;
  verification?: ReviewVerification;
  status?: 'published' | 'disputed' | 'suspended';
}

export interface ReviewDispute {
  id: string;
  reviewId: string;
  reporterUid: string;
  reason: string;
  detail?: string;
  status: 'open' | 'accepted' | 'rejected';
  createdAt: string;
}

export const REVIEW_DISPUTES_COLLECTION = 'review_disputes';
const PAYMENT_MARKERS = ['paymenttxid', 'pitxid', 'txid', 'paymentid'];
const PAID_STATUSES = ['paid', 'pagato', 'completato_ritirato', 'completed', 'delivered'];

export function validateReviewInput(input: Partial<OrderReviewInput>): ReviewValidation {
  const orderId = String(input?.orderId ?? '').trim();
  if (!orderId) return { ok: false, error: 'Ordine mancante.' };
  const rating = Number(input?.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return { ok: false, error: 'La valutazione deve essere un numero intero da 1 a 5.' };
  }
  const comment = String(input?.comment ?? '').trim().slice(0, 1000);
  return { ok: true, rating, comment };
}

export function buildReviewDocId(orderId: string): string {
  return String(orderId || '').trim();
}

export function isDeliveredStatus(status: unknown): boolean {
  return DELIVERED_STATUSES.includes(String(status ?? '').toLowerCase());
}

export function canReviewOrder(
  order: Record<string, any> | null | undefined,
  uid: string
): { ok: boolean; error?: string; sellerUid?: string } {
  if (!uid) return { ok: false, error: 'Devi essere autenticato per recensire.' };
  if (!order) return { ok: false, error: 'Ordine non trovato.' };
  const buyerUid = String(order.buyerUid || order.userId || '');
  if (buyerUid !== uid) return { ok: false, error: 'Solo chi ha effettuato l\'ordine può recensirlo.' };
  if (!isDeliveredStatus(order.status)) {
    return { ok: false, error: 'Puoi recensire solo dopo la consegna effettiva.' };
  }
  const sellerUid = String(order.sellerUid || order.ownerUid || order.merchantId || '');
  if (!sellerUid) return { ok: false, error: 'Venditore non identificabile su questo ordine.' };
  return { ok: true, sellerUid };
}

export function deriveVerification(
  order: Record<string, any> | null | undefined,
  options: { identityVerified?: boolean; identityEvidence?: string } = {}
): ReviewVerification {
  const buyerUid = String(order?.buyerUid || order?.userId || '');
  const hasPayment = Object.entries(order || {}).some(([key, value]) => {
    if (!PAYMENT_MARKERS.includes(key.toLowerCase())) return false;
    return typeof value === 'string' && value.trim().length > 0;
  });
  const paidStatus = PAID_STATUSES.includes(String(order?.status ?? '').toLowerCase());
  const delivered = isDeliveredStatus(order?.status);

  return {
    identity: {
      verified: Boolean(options.identityVerified),
      evidence: options.identityVerified
        ? options.identityEvidence || 'Identità Pi verificata con prova registrata.'
        : 'Identità non verificata: la recensione non è attribuibile a un\'identità Pi.',
    },
    purchase: {
      verified: Boolean(buyerUid),
      evidence: buyerUid
        ? 'Acquisto collegato all\'ordine e all\'acquirente.'
        : 'Nessun collegamento tra ordine e acquirente.',
    },
    payment: {
      verified: hasPayment && paidStatus,
      evidence: hasPayment && paidStatus
        ? 'Pagamento registrato sull\'ordine.'
        : 'Nessun pagamento verificato: la recensione vale come esperienza, non come acquisto pagato.',
    },
    delivery: {
      verified: delivered,
      evidence: delivered
        ? 'Consegna o ritiro risultano completati.'
        : 'Consegna non risultante: la recensione non è ancora definitiva.',
    },
    experience: {
      verified: delivered && Boolean(String(order?.buyerUid || '').trim()),
      evidence: delivered
        ? 'Esperienza dichiarata dopo la consegna.'
        : 'Esperienza dichiarata prima della consegna.',
    },
  };
}

export function countVerifiedLevels(verification?: ReviewVerification | null): number {
  if (!verification) return 0;
  return Object.values(verification).filter((level) => level?.verified).length;
}

export function validateDispute(input: {
  reviewId?: string;
  reporterUid?: string;
  reason?: string;
  detail?: string;
}): { ok: boolean; error?: string; reviewId?: string; reason?: string; detail?: string } {
  const reviewId = String(input?.reviewId ?? '').trim();
  if (!reviewId) return { ok: false, error: 'Recensione non indicata.' };
  if (!String(input?.reporterUid ?? '').trim()) return { ok: false, error: 'Segnalante non identificato.' };
  const reason = String(input?.reason ?? '').trim();
  if (reason.length < 10) return { ok: false, error: 'La motivazione deve avere almeno 10 caratteri.' };
  return {
    ok: true,
    reviewId,
    reason: reason.slice(0, 500),
    detail: String(input?.detail ?? '').trim().slice(0, 1000),
  };
}

export function summarizeReviews(reviews: OrderReview[]): {
  count: number;
  average: number | null;
  distribution: Record<number, number>;
} {
  const valid = (reviews || []).filter(
    (r) => Number.isInteger(r?.rating) && r.rating >= 1 && r.rating <= 5 && r.status !== 'suspended'
  );
  const distribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const review of valid) distribution[review.rating] += 1;
  if (!valid.length) return { count: 0, average: null, distribution };
  const total = valid.reduce((sum, r) => sum + r.rating, 0);
  return { count: valid.length, average: Number((total / valid.length).toFixed(2)), distribution };
}

export async function submitOrderReview(
  input: OrderReviewInput
): Promise<{ ok: boolean; error?: string; review?: OrderReview }> {
  const validation = validateReviewInput(input);
  if (!validation.ok) return { ok: false, error: validation.error };

  const uid = auth.currentUser?.uid;
  if (!uid) return { ok: false, error: 'Devi essere autenticato per recensire.' };

  const orderId = buildReviewDocId(input.orderId);
  try {
    const orderSnap = await getDoc(doc(db, ORDERS_COLLECTION, orderId));
    const order = orderSnap.exists() ? (orderSnap.data() as Record<string, any>) : null;
    const allowed = canReviewOrder(order, uid);
    if (!allowed.ok) return { ok: false, error: allowed.error };

    const reviewRef = doc(db, REVIEWS_COLLECTION, orderId);
    const existing = await getDoc(reviewRef);
    if (existing.exists()) {
      return { ok: false, error: 'Questo ordine è già stato recensito.' };
    }

    const verification = deriveVerification(order, {
      identityVerified: Boolean(input.identityVerified),
    });

    const review: OrderReview = {
      id: orderId,
      orderId,
      buyerUid: uid,
      sellerUid: input.sellerUid || allowed.sellerUid || '',
      rating: validation.rating as number,
      comment: validation.comment || '',
      createdAt: new Date().toISOString(),
      verification,
      status: 'published',
    };
    await setDoc(
      reviewRef,
      cleanData({ ...review, serverTimestamp: serverTimestamp() }),
      { merge: false }
    );
    return { ok: true, review };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${REVIEWS_COLLECTION}/${orderId}`, {
      silentReturn: true,
    });
    return { ok: false, error: 'Salvataggio della recensione non riuscito.' };
  }
}

export function subscribeToSellerReviews(
  sellerUid: string,
  callback: (reviews: OrderReview[]) => void
): () => void {
  if (!sellerUid) {
    callback([]);
    return () => {};
  }
  try {
    return onSnapshot(
      query(
        collection(db, REVIEWS_COLLECTION),
        where('sellerUid', '==', sellerUid),
        orderBy('createdAt', 'desc'),
        limit(100)
      ),
      (snapshot) =>
        callback(
          snapshot.docs
            .map((d) => ({ ...(d.data() as Record<string, any>), id: d.id }))
            .filter((review: Record<string, any>) => review.status !== 'suspended') as OrderReview[]
        ),
      () => callback([])
    );
  } catch {
    callback([]);
    return () => {};
  }
}

export function subscribeToOrderReview(
  orderId: string,
  callback: (review: OrderReview | null) => void
): () => void {
  if (!orderId) {
    callback(null);
    return () => {};
  }
  try {
    return onSnapshot(
      doc(db, REVIEWS_COLLECTION, orderId),
      (snap) => callback(snap.exists() ? ({ ...(snap.data() as Record<string, any>), id: snap.id } as OrderReview) : null),
      () => callback(null)
    );
  } catch {
    callback(null);
    return () => {};
  }
}

export async function reportReviewDispute(input: {
  reviewId: string;
  reporterUid?: string;
  reason: string;
  detail?: string;
}): Promise<{ ok: boolean; error?: string; id?: string }> {
  const reporterUid = input?.reporterUid || auth.currentUser?.uid || '';
  const validation = validateDispute({ ...input, reporterUid });
  if (!validation.ok) return { ok: false, error: validation.error };

  const disputeId = `${String(validation.reviewId).replace(/[\/#?[\]]/g, '_')}-${reporterUid}`;
  try {
    const disputeRef = doc(db, REVIEW_DISPUTES_COLLECTION, disputeId);
    const existing = await getDoc(disputeRef);
    if (existing.exists()) {
      return { ok: false, error: 'Hai già segnalato questa recensione.' };
    }
    const dispute: ReviewDispute = {
      id: disputeId,
      reviewId: String(validation.reviewId),
      reporterUid,
      reason: validation.reason as string,
      detail: validation.detail,
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    await setDoc(disputeRef, cleanData({ ...dispute, serverTimestamp: serverTimestamp() }), { merge: false });
    return { ok: true, id: disputeId };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${REVIEW_DISPUTES_COLLECTION}/${disputeId}`, {
      silentReturn: true,
    });
    return { ok: false, error: 'Segnalazione non registrata.' };
  }
}

export function subscribeToReviewDisputes(
  reviewId: string,
  callback: (disputes: ReviewDispute[]) => void
): () => void {
  if (!reviewId) {
    callback([]);
    return () => {};
  }
  try {
    return onSnapshot(
      query(collection(db, REVIEW_DISPUTES_COLLECTION), where('reviewId', '==', reviewId), limit(20)),
      (snapshot) =>
        callback(snapshot.docs.map((d) => ({ ...(d.data() as Record<string, any>), id: d.id })) as ReviewDispute[]),
      () => callback([])
    );
  } catch {
    callback([]);
    return () => {};
  }
}
