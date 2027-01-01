// Riconciliazione A2U: quando la transazione è già on-chain si ritenta SOLO /complete.
// Non viene mai creato un secondo pagamento da questo modulo.
// Protetto da mutex in-flight e lock di idempotenza contro doppie riconciliazioni concorrenti.

import { completeA2uPayment } from './piA2uService';
import {
  acquireIdempotencyLock,
  releaseIdempotencyLock,
  type IdempotencyEnv,
  type LocalFilePersistenceHooks,
} from './idempotencyStore';
import {
  getA2uRecord,
  saveA2uRecord,
  type A2uStoreEnv,
  type A2uWithdrawalRecord,
  type A2uWithdrawalStatus,
} from './a2uStore';

const PI_API_BASE = 'https://api.minepi.com/v2';

// Mutex sincrono per bloccare richieste concorrenti sullo stesso paymentId nel medesimo processo.
const inFlightReconciliations = new Set<string>();

export interface A2uPayoutResultLike {
  status: number;
  createdRemotePayment: boolean;
  body: Record<string, any>;
}

export function resolveA2uStatusFromPayout(payout: A2uPayoutResultLike): A2uWithdrawalStatus {
  const txid = typeof payout.body?.txHash === 'string' ? payout.body.txHash.trim() : '';
  if (payout.body?.completed === true && txid) return 'completed';
  if (txid) return 'reconciliation_required';
  if (payout.createdRemotePayment) return 'reconciliation_required';
  if (payout.status >= 400) return 'failed';
  return 'pending';
}

/**
 * I punti vanno rimborsati SOLO se NON esiste una transazione on-chain (txHash assente).
 */
export function shouldRefundPoints(payout: A2uPayoutResultLike): boolean {
  const txid = typeof payout.body?.txHash === 'string' ? payout.body.txHash.trim() : '';
  return txid.length === 0;
}

export async function persistA2uOutcome(
  params: {
    paymentId: string;
    uid: string;
    requestedPi: number;
    netPiSent: number;
    feeDeducted: number;
    destinationAddress: string;
    idempotencyKey: string;
    createdAt?: number;
    previousAttempts?: number;
  },
  payout: A2uPayoutResultLike,
  env: A2uStoreEnv = {}
): Promise<A2uWithdrawalRecord> {
  const status = resolveA2uStatusFromPayout(payout);
  const txid =
    typeof payout.body?.txHash === 'string' && payout.body.txHash.trim()
      ? payout.body.txHash.trim()
      : null;
  const existing = await getA2uRecord(params.paymentId, env);
  const record: A2uWithdrawalRecord = {
    paymentId: params.paymentId,
    uid: params.uid,
    txid: txid || existing?.txid || null,
    requestedPi: params.requestedPi,
    netPiSent: params.netPiSent,
    feeDeducted: params.feeDeducted,
    destinationAddress: params.destinationAddress,
    status,
    idempotencyKey: params.idempotencyKey,
    createdAt: params.createdAt || existing?.createdAt || Date.now(),
    updatedAt: Date.now(),
    attempts: (params.previousAttempts ?? existing?.attempts ?? 0) + 1,
    lastError: status === 'completed' ? null : String(payout.body?.error || '') || null,
    stage: String(payout.body?.stage || '') || null,
  };
  await saveA2uRecord(record, env);
  return record;
}

export interface ReconcileResult {
  status: number;
  body: Record<string, any>;
}

/**
 * Ritenta esclusivamente il completamento Pi (/complete) di un prelievo già inviato on-chain.
 * Nessuna chiamata a POST /v2/payments: non può generare un doppio pagamento.
 */
export async function reconcileA2uWithdrawal(params: {
  apiKey: string;
  paymentId: string;
  uid: string;
  env?: A2uStoreEnv & IdempotencyEnv;
  localHooks?: LocalFilePersistenceHooks;
}): Promise<ReconcileResult> {
  const { apiKey, paymentId, uid, localHooks } = params;
  const env = params.env || {};

  const record = await getA2uRecord(paymentId, env);
  if (!record) {
    return {
      status: 404,
      body: {
        success: false,
        code: 'A2U_RECORD_NOT_FOUND',
        paymentId,
        error: 'Nessun prelievo A2U registrato con questo paymentId.',
      },
    };
  }
  if (record.uid !== uid) {
    return {
      status: 403,
      body: {
        success: false,
        code: 'A2U_UID_MISMATCH',
        paymentId,
        error: 'Il prelievo appartiene a un altro utente.',
      },
    };
  }
  if (record.status === 'completed') {
    return {
      status: 200,
      body: {
        success: true,
        status: 'completed',
        paymentId,
        txid: record.txid,
        idempotent: true,
      },
    };
  }
  if (!record.txid) {
    return {
      status: 409,
      body: {
        success: false,
        status: record.status === 'reconciliation_required' ? 'reconciliation_required' : 'failed',
        code: 'A2U_NO_ONCHAIN_TX',
        paymentId,
        error: "Nessuna transazione on-chain registrata: non c'è nulla da completare.",
      },
    };
  }

  // Guardia sincrona anti-concorrenza sullo stesso paymentId nel medesimo processo.
  if (inFlightReconciliations.has(paymentId)) {
    return {
      status: 409,
      body: {
        success: false,
        duplicate: true,
        code: 'A2U_RECONCILE_IN_PROGRESS',
        paymentId,
        error: 'Riconciliazione già in corso per questo paymentId.',
      },
    };
  }
  inFlightReconciliations.add(paymentId);

  const lockKey = `a2u_reconcile:${paymentId}`;
  let lockAcquired = false;
  try {
    const claim = await acquireIdempotencyLock(lockKey, uid, env, localHooks);
    if (!claim.acquired) {
      return {
        status: 409,
        body: {
          success: false,
          duplicate: true,
          code: 'A2U_RECONCILE_IN_PROGRESS',
          paymentId,
          error: 'Riconciliazione già in corso per questo paymentId (lock attivo).',
        },
      };
    }
    lockAcquired = true;

    // Double-check dopo il lock: se una richiesta precedente ha già completato, esci idempotente.
    const freshRecord = await getA2uRecord(paymentId, env);
    if (!freshRecord) {
      return {
        status: 404,
        body: {
          success: false,
          code: 'A2U_RECORD_NOT_FOUND',
          paymentId,
          error: 'Nessun prelievo A2U registrato con questo paymentId.',
        },
      };
    }
    if (freshRecord.uid !== uid) {
      return {
        status: 403,
        body: {
          success: false,
          code: 'A2U_UID_MISMATCH',
          paymentId,
          error: 'Il prelievo appartiene a un altro utente.',
        },
      };
    }
    if (freshRecord.status === 'completed') {
      return {
        status: 200,
        body: {
          success: true,
          status: 'completed',
          paymentId,
          txid: freshRecord.txid,
          idempotent: true,
        },
      };
    }
    if (!freshRecord.txid) {
      return {
        status: 409,
        body: {
          success: false,
          status: freshRecord.status === 'reconciliation_required' ? 'reconciliation_required' : 'failed',
          code: 'A2U_NO_ONCHAIN_TX',
          paymentId,
          error: "Nessuna transazione on-chain registrata: non c'è nulla da completare.",
        },
      };
    }

    const completion = await completeA2uPayment(apiKey, paymentId, freshRecord.txid);
    const nextStatus: A2uWithdrawalStatus = completion.ok ? 'completed' : 'reconciliation_required';
    const nextAttempts = freshRecord.attempts + 1;
    await saveA2uRecord(
      {
        ...freshRecord,
        status: nextStatus,
        attempts: nextAttempts,
        updatedAt: Date.now(),
        lastError: completion.ok ? null : completion.error || 'Errore completamento A2U',
        stage: completion.ok ? 'a2u_reconciled_completed' : 'pi_payment_complete_failed',
      },
      env
    );

    return {
      status: completion.ok ? 200 : completion.status || 502,
      body: {
        success: completion.ok,
        status: nextStatus,
        paymentId,
        txid: freshRecord.txid,
        attempts: nextAttempts,
        error: completion.ok ? undefined : completion.error,
      },
    };
  } finally {
    inFlightReconciliations.delete(paymentId);
    if (lockAcquired) {
      await releaseIdempotencyLock(lockKey, env, localHooks);
    }
  }
}

/**
 * Riallinea i prelievi rimasti pendenti su Pi per questo utente, usando i txid già registrati.
 * Serve a sbloccare i prelievi successivi quando un /complete è fallito.
 */
export async function reconcilePendingA2uForUid(params: {
  apiKey: string;
  uid: string;
  env?: A2uStoreEnv & IdempotencyEnv;
  localHooks?: LocalFilePersistenceHooks;
}): Promise<{ reconciled: string[]; stillPending: string[] }> {
  const { apiKey, uid, localHooks } = params;
  const env = params.env || {};
  const reconciled: string[] = [];
  const stillPending: string[] = [];

  let pendingIds: string[] = [];
  try {
    const res = await fetch(`${PI_API_BASE}/payments/incomplete_server_payments`, {
      method: 'GET',
      headers: { Authorization: `Key ${apiKey}` },
      redirect: 'error',
    });
    if (!res.ok) return { reconciled, stillPending };
    const data: any = await res.json().catch(() => ({}));
    const list = Array.isArray(data?.incomplete_server_payments)
      ? data.incomplete_server_payments
      : [];
    pendingIds = list
      .map((entry: any) => String(entry?.identifier || entry?.paymentId || ''))
      .filter(Boolean);
  } catch {
    return { reconciled, stillPending };
  }

  for (const paymentId of pendingIds) {
    const record = await getA2uRecord(paymentId, env);
    if (!record || record.uid !== uid || !record.txid) {
      stillPending.push(paymentId);
      continue;
    }
    const result = await reconcileA2uWithdrawal({ apiKey, paymentId, uid, env, localHooks });
    if (result.body?.status === 'completed') {
      reconciled.push(paymentId);
    } else {
      stillPending.push(paymentId);
    }
  }

  return { reconciled, stillPending };
}
