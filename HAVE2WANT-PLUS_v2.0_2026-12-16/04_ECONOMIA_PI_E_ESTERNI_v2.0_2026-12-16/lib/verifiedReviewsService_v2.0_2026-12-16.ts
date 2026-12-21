import { Order } from '@/types';
import {
  saveVerifiedReviewToCloud,
  saveReviewDisputeToCloud,
  saveModerationLogToCloud,
  subscribeToVerifiedReviews as subscribeToCloudVerifiedReviews,
} from './firestoreService';

export type ReviewVerificationDimensionKey =
  | 'authorIdentityVerified'
  | 'purchaseVerified'
  | 'paymentVerified'
  | 'deliveryVerified'
  | 'experienceDocumented';

export interface ReviewVerificationDimension {
  verified: boolean;
  evidenceLabel: string;
  verifiedAt?: string;
}

export type ReviewVerificationDimensions = Record<
  ReviewVerificationDimensionKey,
  ReviewVerificationDimension
>;

export type ReviewModerationStatus =
  | 'pubblicata'
  | 'richiesta_prove'
  | 'sospesa_abuso'
  | 'respinta_duplicato';

export interface VerifiedReview {
  id: string;
  orderId: string;
  listingId?: string;
  targetType: 'seller' | 'listing' | 'merchant';
  targetName: string;
  buyerUid: string;
  buyerUsername: string;
  sellerUid?: string;
  sellerUsername: string;
  rating: 1 | 2 | 3 | 4 | 5;
  comment: string;
  proofSummary?: string;
  verifications: ReviewVerificationDimensions;
  antiFraudFlags: string[];
  moderationStatus: ReviewModerationStatus;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export type VerifiedReviewRecord = VerifiedReview;

export type DisputeType = 'report_abuse' | 'request_proof' | 'seller_appeal';
export type DisputeStatus =
  | 'aperta'
  | 'richiesta_prove'
  | 'risolta_confermata'
  | 'risolta_sospesa';

export interface ReviewDispute {
  id: string;
  reviewId: string;
  orderId: string;
  openedByUid: string;
  openedByUsername: string;
  type: DisputeType;
  reason: string;
  proofNote?: string;
  status: DisputeStatus;
  resolutionNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ModerationLogEntry {
  id: string;
  targetType: 'review' | 'account' | 'dispute';
  targetId: string;
  actorUid: string;
  actorUsername: string;
  action: string;
  previousStatus?: string;
  nextStatus: string;
  basis:
    | 'violazione_verificata'
    | 'richiesta_prove'
    | 'nessuna_violazione'
    | 'procedura_riesame';
  justification: string;
  commercialPressureBlocked?: boolean;
  createdAt: string;
}

export type AccountModerationStatus =
  | 'attivo'
  | 'richiesta_prove'
  | 'limitato_temporaneamente'
  | 'sospeso_abuso_verificato';

export interface SellerReputationSummary {
  sellerKey: string;
  averageStars: number | null;
  totalReviews: number;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
  fullyVerifiedCount: number;
  verifiedDeliveredCount: number;
}

const REVIEWS_STORAGE_KEY = 'have2want_verified_reviews_v1';
const DISPUTES_STORAGE_KEY = 'have2want_review_disputes_v1';
const MODERATION_LOGS_KEY = 'have2want_moderation_logs_v1';
const ACCOUNT_MODERATION_KEY = 'have2want_account_moderation_v1';

export function normalizeSellerKey(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase();
}

function readJsonArray<T>(key: string): T[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const reviewListeners = new Set<(reviews: VerifiedReview[]) => void>();

function writeJsonArray<T>(key: string, rows: T[]) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(rows.slice(0, 500)));
  } catch {
    // ignore storage quota
  }
  if (key === REVIEWS_STORAGE_KEY) {
    const latest = listVerifiedReviews();
    reviewListeners.forEach((cb) => cb(latest));
  }
}

export function listVerifiedReviews(): VerifiedReview[] {
  return readJsonArray<VerifiedReview>(REVIEWS_STORAGE_KEY);
}

export function subscribeToVerifiedReviews(
  callback: (reviews: VerifiedReview[]) => void
): () => void {
  reviewListeners.add(callback);
  callback(listVerifiedReviews());
  const unsubCloud = subscribeToCloudVerifiedReviews((cloudRows) => {
    const merged = mergeCloudVerifiedReviews(cloudRows);
    callback(merged);
  });
  return () => {
    reviewListeners.delete(callback);
    unsubCloud();
  };
}

export function listReviewDisputes(): ReviewDispute[] {
  return readJsonArray<ReviewDispute>(DISPUTES_STORAGE_KEY);
}

export function listModerationLogs(): ModerationLogEntry[] {
  return readJsonArray<ModerationLogEntry>(MODERATION_LOGS_KEY);
}

export function mergeCloudVerifiedReviews(cloudRows: Record<string, any>[]): VerifiedReview[] {
  const local = listVerifiedReviews();
  const map = new Map<string, VerifiedReview>();
  for (const r of local) {
    if (r?.id) map.set(r.id, r);
  }
  for (const row of cloudRows) {
    if (row?.id && row?.orderId) {
      map.set(String(row.id), row as VerifiedReview);
    }
  }
  const merged = Array.from(map.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  writeJsonArray(REVIEWS_STORAGE_KEY, merged);
  return merged;
}

export function mergeCloudDisputes(cloudRows: Record<string, any>[]): ReviewDispute[] {
  const local = listReviewDisputes();
  const map = new Map<string, ReviewDispute>();
  for (const d of local) {
    if (d?.id) map.set(d.id, d);
  }
  for (const row of cloudRows) {
    if (row?.id && row?.reviewId) {
      map.set(String(row.id), row as ReviewDispute);
    }
  }
  const merged = Array.from(map.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  writeJsonArray(DISPUTES_STORAGE_KEY, merged);
  return merged;
}

export function mergeCloudModerationLogs(cloudRows: Record<string, any>[]): ModerationLogEntry[] {
  const local = listModerationLogs();
  const map = new Map<string, ModerationLogEntry>();
  for (const l of local) {
    if (l?.id) map.set(l.id, l);
  }
  for (const row of cloudRows) {
    if (row?.id && row?.action) {
      map.set(String(row.id), row as ModerationLogEntry);
    }
  }
  const merged = Array.from(map.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  writeJsonArray(MODERATION_LOGS_KEY, merged);
  return merged;
}

/**
 * Costruisce le 5 verifiche rigorosamente indipendenti.
 * Una verifica NON dimostra automaticamente nessuna delle altre quattro.
 */
export function buildVerificationDimensionsFromOrder(
  order: Partial<Order> | null | undefined,
  opts: {
    piIdentityVerified?: boolean;
    comment?: string;
    proofSummary?: string;
    isDemo?: boolean;
  } = {}
): ReviewVerificationDimensions {
  const nowIso = new Date().toISOString();

  // 1. Identità dell'autore (solo se autenticazione reale Pi SDK non simulata confermata)
  const authorIdentityVerified = Boolean(opts.piIdentityVerified && !opts.isDemo);

  // 2. Acquisto (esistenza ordine reale collegato)
  const purchaseVerified = Boolean(order?.id && order?.buyerUsername && order?.sellerUsername);

  // 3. Pagamento (richiede txId / ricevuta reale diversa da test/vuoto e stato post-pagamento)
  const tx = String(order?.handshakeTxId || '').trim();
  const hasRealTx =
    tx.length >= 4 && !/^sim[-_]/i.test(tx) && !/^demo[-_]/i.test(tx);
  const paymentVerified = Boolean(
    hasRealTx &&
      order?.status !== 'in_attesa_pagamento' &&
      !opts.isDemo
  );

  // 4. Consegna effettiva (solo QR validato o stato completato/ritirato)
  const deliveryVerified = Boolean(
    order?.status === 'completato_ritirato' || order?.qrPickupValidated === true
  );

  // 5. Esperienza documentata (commento significativo o prova d'uso allegata)
  const hasText = String(opts.comment || '').trim().length >= 8;
  const hasProof = String(opts.proofSummary || '').trim().length >= 6;
  const experienceDocumented = Boolean(hasText || hasProof);

  return {
    authorIdentityVerified: {
      verified: authorIdentityVerified,
      evidenceLabel: authorIdentityVerified
        ? 'Identità Pi verificata tramite /v2/me'
        : 'Identità autore non verificata via Pi Network',
      ...(authorIdentityVerified ? { verifiedAt: nowIso } : {}),
    },
    purchaseVerified: {
      verified: purchaseVerified,
      evidenceLabel: purchaseVerified
        ? `Ordine registrato (${order?.id})`
        : 'Ordine di acquisto non collegato',
      ...(purchaseVerified ? { verifiedAt: order?.createdAt || nowIso } : {}),
    },
    paymentVerified: {
      verified: paymentVerified,
      evidenceLabel: paymentVerified
        ? `Pagamento tracciato (${tx.slice(0, 14)}…)`
        : 'Pagamento on-chain/Pi non ancora verificato',
      ...(paymentVerified ? { verifiedAt: order?.updatedAt || nowIso } : {}),
    },
    deliveryVerified: {
      verified: deliveryVerified,
      evidenceLabel: deliveryVerified
        ? order?.qrPickupValidated
          ? 'Consegna / Ritiro QR confermato'
          : 'Consegna confermata su ordine'
        : 'Consegna non ancora confermata',
      ...(deliveryVerified ? { verifiedAt: order?.updatedAt || nowIso } : {}),
    },
    experienceDocumented: {
      verified: experienceDocumented,
      evidenceLabel: hasProof
        ? `Esperienza documentata: ${String(opts.proofSummary).trim().slice(0, 60)}`
        : hasText
        ? 'Commento diretto dell’esperienza inserito'
        : 'Nessuna documentazione aggiuntiva dell’esperienza',
      ...(experienceDocumented ? { verifiedAt: nowIso } : {}),
    },
  };
}

export function detectReviewFraudSignals(
  candidate: {
    orderId: string;
    buyerUid: string;
    buyerUsername: string;
    sellerUid?: string;
    sellerUsername: string;
    comment: string;
    createdAt?: string;
  },
  existingReviews: VerifiedReview[]
): string[] {
  const flags: string[] = [];
  const normOrderId = String(candidate.orderId || '').trim();
  const normBuyer = normalizeSellerKey(candidate.buyerUsername);
  const normSeller = normalizeSellerKey(candidate.sellerUsername);

  if (
    (candidate.buyerUid && candidate.sellerUid && candidate.buyerUid === candidate.sellerUid) ||
    (normBuyer && normSeller && normBuyer === normSeller)
  ) {
    flags.push('SELF_REVIEW_ATTEMPT');
  }

  if (existingReviews.some((r) => r.orderId === normOrderId && r.moderationStatus !== 'respinta_duplicato')) {
    flags.push('DUPLICATE_ORDER_REVIEW');
  }

  const normalizedComment = String(candidate.comment || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  if (normalizedComment.length >= 16) {
    const duplicateCopy = existingReviews.some(
      (r) =>
        normalizeSellerKey(r.sellerUsername) === normSeller &&
        r.comment.trim().toLowerCase().replace(/\s+/g, ' ') === normalizedComment
    );
    if (duplicateCopy) {
      flags.push('IDENTICAL_COMMENT_PATTERN');
    }
  }

  const nowMs = candidate.createdAt ? new Date(candidate.createdAt).getTime() : Date.now();
  const recentSamePair = existingReviews.filter((r) => {
    if (
      normalizeSellerKey(r.buyerUsername) !== normBuyer ||
      normalizeSellerKey(r.sellerUsername) !== normSeller
    ) {
      return false;
    }
    const diffMs = Math.abs(nowMs - new Date(r.createdAt).getTime());
    return diffMs < 60 * 60 * 1000;
  });
  if (recentSamePair.length >= 2) {
    flags.push('HIGH_VELOCITY_SAME_PAIR');
  }

  return flags;
}

export function submitVerifiedReview(params: {
  order: Order;
  rating: number;
  comment?: string;
  proofSummary?: string;
  buyerUid: string;
  buyerUsername: string;
  sellerUid?: string;
  listingId?: string;
  targetType?: 'seller' | 'listing' | 'merchant';
  piIdentityVerified?: boolean;
  isDemo?: boolean;
}): { ok: boolean; review?: VerifiedReview; error?: string; fraudFlags?: string[] } {
  const { order, rating } = params;
  if (!order?.id) {
    return { ok: false, error: 'Ordine mancante: impossibile associare la recensione.' };
  }

  const isDelivered =
    order.status === 'completato_ritirato' || order.qrPickupValidated === true;
  if (!isDelivered) {
    return {
      ok: false,
      error:
        'La recensione è consentita solo dopo la verifica effettiva di consegna o ritiro QR completato.',
    };
  }

  const roundedStars = Math.round(Number(rating));
  if (!Number.isFinite(roundedStars) || roundedStars < 1 || roundedStars > 5) {
    return { ok: false, error: 'Seleziona una valutazione valida da 1 a 5 stelle.' };
  }

  const existing = listVerifiedReviews();
  const trimmedComment = String(params.comment || '').trim().slice(0, 1000);
  const fraudFlags = detectReviewFraudSignals(
    {
      orderId: order.id,
      buyerUid: params.buyerUid,
      buyerUsername: params.buyerUsername || order.buyerUsername,
      sellerUid: params.sellerUid,
      sellerUsername: order.sellerUsername,
      comment: trimmedComment,
    },
    existing
  );

  if (fraudFlags.includes('SELF_REVIEW_ATTEMPT')) {
    return {
      ok: false,
      fraudFlags,
      error: 'Auto-recensione bloccata: acquirente e venditore coincidono.',
    };
  }

  if (fraudFlags.includes('DUPLICATE_ORDER_REVIEW')) {
    return {
      ok: false,
      fraudFlags,
      error: 'Esiste già una recensione registrata per questo ordine (massimo 1 recensione per ordine).',
    };
  }

  const nowIso = new Date().toISOString();
  const isDemo = Boolean(params.isDemo || String(order.handshakeTxId || '').startsWith('DEMO-'));
  const verifications = buildVerificationDimensionsFromOrder(order, {
    piIdentityVerified: params.piIdentityVerified,
    comment: trimmedComment,
    proofSummary: params.proofSummary,
    isDemo,
  });

  const needsProofReview =
    fraudFlags.includes('IDENTICAL_COMMENT_PATTERN') ||
    fraudFlags.includes('HIGH_VELOCITY_SAME_PAIR');

  const review: VerifiedReview = {
    id: `rev_${order.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
    orderId: order.id,
    listingId: params.listingId,
    targetType: params.targetType || 'seller',
    targetName: order.itemTitle,
    buyerUid: params.buyerUid,
    buyerUsername: params.buyerUsername || order.buyerUsername,
    sellerUid: params.sellerUid,
    sellerUsername: order.sellerUsername,
    rating: roundedStars as 1 | 2 | 3 | 4 | 5,
    comment: trimmedComment,
    proofSummary: String(params.proofSummary || '').trim().slice(0, 300) || undefined,
    verifications,
    antiFraudFlags: fraudFlags,
    moderationStatus: needsProofReview ? 'richiesta_prove' : 'pubblicata',
    isDemo,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const nextList = [review, ...existing];
  writeJsonArray(REVIEWS_STORAGE_KEY, nextList);
  void saveVerifiedReviewToCloud(review);

  if (needsProofReview) {
    appendModerationLog({
      targetType: 'review',
      targetId: review.id,
      actorUid: 'antifraud_engine',
      actorUsername: 'Sistema Antifrode HAVE2WANT',
      action: 'Segnalazione preventiva con richiesta prove',
      previousStatus: 'in_valutazione',
      nextStatus: 'richiesta_prove',
      basis: 'richiesta_prove',
      justification: `Pattern rilevati (${fraudFlags.join(', ')}): recensione trattenuta in attesa di prove documentali senza sospensione punitiva automatica.`,
    });
  }

  return { ok: true, review, fraudFlags };
}

export function computeSellerReputation(
  sellerKey: string,
  reviews: VerifiedReview[] = listVerifiedReviews()
): SellerReputationSummary {
  const norm = normalizeSellerKey(sellerKey);
  const matching = reviews.filter(
    (r) =>
      !r.isDemo &&
      r.moderationStatus === 'pubblicata' &&
      (normalizeSellerKey(r.sellerUsername) === norm ||
        normalizeSellerKey(r.sellerUid) === norm ||
        normalizeSellerKey(r.listingId) === norm)
  );

  const distribution: Record<1 | 2 | 3 | 4 | 5, number> = {
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
  };

  let sum = 0;
  let fullyVerifiedCount = 0;
  let verifiedDeliveredCount = 0;

  for (const r of matching) {
    const stars = Math.min(5, Math.max(1, Math.round(r.rating))) as 1 | 2 | 3 | 4 | 5;
    distribution[stars] += 1;
    sum += stars;

    const v = r.verifications;
    if (v?.deliveryVerified?.verified) verifiedDeliveredCount += 1;
    if (
      v?.authorIdentityVerified?.verified &&
      v?.purchaseVerified?.verified &&
      v?.paymentVerified?.verified &&
      v?.deliveryVerified?.verified &&
      v?.experienceDocumented?.verified
    ) {
      fullyVerifiedCount += 1;
    }
  }

  const totalReviews = matching.length;
  const averageStars =
    totalReviews > 0 ? Math.round((sum / totalReviews) * 100) / 100 : null;

  return {
    sellerKey,
    averageStars,
    totalReviews,
    distribution,
    fullyVerifiedCount,
    verifiedDeliveredCount,
  };
}

export function appendModerationLog(
  entry: Omit<ModerationLogEntry, 'id' | 'createdAt'>
): ModerationLogEntry {
  const modSuffix =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 6)
      : Array.from(globalThis.crypto.getRandomValues(new Uint8Array(3)), (b) => b.toString(16).padStart(2, '0')).join('');
  const full: ModerationLogEntry = {
    ...entry,
    id: `mod_${Date.now()}_${modSuffix}`,
    createdAt: new Date().toISOString(),
  };
  const current = listModerationLogs();
  writeJsonArray(MODERATION_LOGS_KEY, [full, ...current]);
  void saveModerationLogToCloud(full);
  return full;
}

export function reportReviewAbuse(params: {
  reviewId: string;
  actorUid: string;
  actorUsername: string;
  type: DisputeType;
  reason: string;
  proofNote?: string;
}): { ok: boolean; dispute?: ReviewDispute; error?: string } {
  const reviews = listVerifiedReviews();
  const idx = reviews.findIndex((r) => r.id === params.reviewId);
  if (idx < 0) {
    return { ok: false, error: 'Recensione non trovata.' };
  }
  const cleanReason = String(params.reason || '').trim();
  if (cleanReason.length < 5) {
    return { ok: false, error: 'Specifica una motivazione verificabile (minimo 5 caratteri).' };
  }

  const nowIso = new Date().toISOString();
  const dispSuffix =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 6)
      : Array.from(globalThis.crypto.getRandomValues(new Uint8Array(3)), (b) => b.toString(16).padStart(2, '0')).join('');
  const dispute: ReviewDispute = {
    id: `disp_${Date.now()}_${dispSuffix}`,
    reviewId: params.reviewId,
    orderId: reviews[idx].orderId,
    openedByUid: params.actorUid,
    openedByUsername: params.actorUsername,
    type: params.type,
    reason: cleanReason.slice(0, 500),
    proofNote: String(params.proofNote || '').trim().slice(0, 500) || undefined,
    status: params.type === 'request_proof' ? 'richiesta_prove' : 'aperta',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const disputes = listReviewDisputes();
  writeJsonArray(DISPUTES_STORAGE_KEY, [dispute, ...disputes]);
  void saveReviewDisputeToCloud(dispute);

  if (params.type === 'request_proof' && reviews[idx].moderationStatus === 'pubblicata') {
    reviews[idx] = {
      ...reviews[idx],
      moderationStatus: 'richiesta_prove',
      updatedAt: nowIso,
    };
    writeJsonArray(REVIEWS_STORAGE_KEY, reviews);
    void saveVerifiedReviewToCloud(reviews[idx]);
  }

  appendModerationLog({
    targetType: 'dispute',
    targetId: dispute.id,
    actorUid: params.actorUid,
    actorUsername: params.actorUsername,
    action:
      params.type === 'request_proof'
        ? 'Richiesta prove documentali su recensione'
        : params.type === 'seller_appeal'
        ? 'Apertura riesame / contestazione venditore'
        : 'Segnalazione abuso su recensione',
    previousStatus: reviews[idx].moderationStatus,
    nextStatus: dispute.status,
    basis: params.type === 'seller_appeal' ? 'procedura_riesame' : 'richiesta_prove',
    justification: cleanReason,
  });

  return { ok: true, dispute };
}

/**
 * Art. 3 & 4 Principi Fondanti:
 * Nessuna recensione documentata può essere rimossa o nascosta per interesse commerciale.
 */
export function resolveReviewDispute(params: {
  disputeId: string;
  actorUid: string;
  actorUsername: string;
  decision: 'conferma_recensione' | 'sospendi_abuso' | 'richiedi_prove';
  hasVerifiedAbuseProof: boolean;
  isCommercialRequest?: boolean;
  resolutionNote: string;
}): { ok: boolean; error?: string } {
  const disputes = listReviewDisputes();
  const dIdx = disputes.findIndex((d) => d.id === params.disputeId);
  if (dIdx < 0) return { ok: false, error: 'Contestazione non trovata.' };
  const dispute = disputes[dIdx];

  const reviews = listVerifiedReviews();
  const rIdx = reviews.findIndex((r) => r.id === dispute.reviewId);
  if (rIdx < 0) return { ok: false, error: 'Recensione collegata non trovata.' };
  const review = reviews[rIdx];

  if (params.isCommercialRequest && params.decision === 'sospendi_abuso') {
    appendModerationLog({
      targetType: 'review',
      targetId: review.id,
      actorUid: params.actorUid,
      actorUsername: params.actorUsername,
      action: 'Rimozione commerciale BLOCCATA',
      previousStatus: review.moderationStatus,
      nextStatus: review.moderationStatus,
      basis: 'nessuna_violazione',
      justification:
        'Rifiuto automatico per Principi Fondanti Art. 3: nessuna recensione documentata può essere nascosta o eliminata per interessi commerciali o sponsor.',
      commercialPressureBlocked: true,
    });
    return {
      ok: false,
      error:
        'Operazione vietata dal Regolamento Commerciale: nessuna recensione documentata può essere eliminata per motivazioni commerciali.',
    };
  }

  if (params.decision === 'sospendi_abuso' && !params.hasVerifiedAbuseProof) {
    return {
      ok: false,
      error:
        'Impossibile sospendere sulla base di un solo sospetto: verifica prima le prove o utilizza "Richiedi prove".',
    };
  }

  const nowIso = new Date().toISOString();
  const nextReviewStatus: ReviewModerationStatus =
    params.decision === 'sospendi_abuso'
      ? 'sospesa_abuso'
      : params.decision === 'richiedi_prove'
      ? 'richiesta_prove'
      : 'pubblicata';

  const nextDisputeStatus: DisputeStatus =
    params.decision === 'sospendi_abuso'
      ? 'risolta_sospesa'
      : params.decision === 'richiedi_prove'
      ? 'richiesta_prove'
      : 'risolta_confermata';

  disputes[dIdx] = {
    ...dispute,
    status: nextDisputeStatus,
    resolutionNote: params.resolutionNote,
    updatedAt: nowIso,
  };
  writeJsonArray(DISPUTES_STORAGE_KEY, disputes);
  void saveReviewDisputeToCloud(disputes[dIdx]);

  reviews[rIdx] = {
    ...review,
    moderationStatus: nextReviewStatus,
    updatedAt: nowIso,
  };
  writeJsonArray(REVIEWS_STORAGE_KEY, reviews);
  void saveVerifiedReviewToCloud(reviews[rIdx]);

  appendModerationLog({
    targetType: 'review',
    targetId: review.id,
    actorUid: params.actorUid,
    actorUsername: params.actorUsername,
    action: `Risoluzione contestazione: ${params.decision}`,
    previousStatus: review.moderationStatus,
    nextStatus: nextReviewStatus,
    basis:
      params.decision === 'sospendi_abuso'
        ? 'violazione_verificata'
        : params.decision === 'richiedi_prove'
        ? 'richiesta_prove'
        : 'nessuna_violazione',
    justification: params.resolutionNote,
  });

  return { ok: true };
}

export function getAccountModerationState(accountKey: string): AccountModerationStatus {
  try {
    if (typeof localStorage === 'undefined') return 'attivo';
    const raw = localStorage.getItem(ACCOUNT_MODERATION_KEY);
    if (!raw) return 'attivo';
    const parsed = JSON.parse(raw);
    return parsed?.[normalizeSellerKey(accountKey)] || 'attivo';
  } catch {
    return 'attivo';
  }
}

/**
 * Sospensioni proporzionate: nessuna sospensione in assenza di violazione verificata.
 */
export function applyProportionateAccountModeration(params: {
  accountKey: string;
  actorUid: string;
  actorUsername: string;
  requestedStatus: AccountModerationStatus;
  hasVerifiedViolation: boolean;
  justification: string;
}): { ok: boolean; status: AccountModerationStatus; error?: string } {
  const current = getAccountModerationState(params.accountKey);
  if (
    (params.requestedStatus === 'sospeso_abuso_verificato' ||
      params.requestedStatus === 'limitato_temporaneamente') &&
    !params.hasVerifiedViolation
  ) {
    appendModerationLog({
      targetType: 'account',
      targetId: params.accountKey,
      actorUid: params.actorUid,
      actorUsername: params.actorUsername,
      action: 'Sospensione senza prove BLOCCATA -> convertita in richiesta prove',
      previousStatus: current,
      nextStatus: 'richiesta_prove',
      basis: 'richiesta_prove',
      justification: `Sospetto non verificato su ${params.accountKey}: ${params.justification}`,
    });
    return {
      ok: false,
      status: current,
      error:
        'Nessuna sospensione o limitazione consentita sulla base di sospetti non verificati: inviare prima richiesta prove.',
    };
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(ACCOUNT_MODERATION_KEY);
      const map = raw ? JSON.parse(raw) : {};
      map[normalizeSellerKey(params.accountKey)] = params.requestedStatus;
      localStorage.setItem(ACCOUNT_MODERATION_KEY, JSON.stringify(map));
    }
  } catch {
    // ignore
  }

  appendModerationLog({
    targetType: 'account',
    targetId: params.accountKey,
    actorUid: params.actorUid,
    actorUsername: params.actorUsername,
    action: `Aggiornamento stato account -> ${params.requestedStatus}`,
    previousStatus: current,
    nextStatus: params.requestedStatus,
    basis: params.hasVerifiedViolation ? 'violazione_verificata' : 'richiesta_prove',
    justification: params.justification,
  });

  return { ok: true, status: params.requestedStatus };
}
