// Riconciliazione A2U: quando la transazione è già on-chain si ritenta SOLO il complete.
// Non viene mai creato un secondo pagamento da questo modulo.

import { completeA2uPayment } from './piA2uService';
import {
  getA2uRecord,
  saveA2uRecord,
  type A2uStoreEnv,
  type A2uWithdrawalRecord,
  type A2uWithdrawalStatus,
} from './a2uStore';
import { httpRequest } from './httpClient';

const PI_API_BASE = 'https://api.minepi.com/v2';

export interface A2uPayoutResultLike {
  status: number;
  createdRemotePayment: boolean;
  body: Record<string, any>;
}

export function resolveA2uStatusFromPayout(payout: A2uPayoutResultLike): A2uWithdrawalStatus {
  const txid = typeof payout.body?.txHash === 'string' ? payout.body.txHash : '';
  if (payout.body?.completed === true && txid) return 'completed';
  if (txid) return 'reconciliation_required';
  if (payout.status >= 400) return 'failed';
  return 'pending';
}

/** I punti vanno rimborsati solo se NON esiste una transazione on-chain. */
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
  const txid = typeof payout.body?.txHash === 'string' ? payout.body.txHash : null;
  const record: A2uWithdrawalRecord = {
    paymentId: params.paymentId,
    uid: params.uid,
    txid,
    requestedPi: params.requestedPi,
    netPiSent: params.netPiSent,
    feeDeducted: params.feeDeducted,
    destinationAddress: params.destinationAddress,
    status,
    idempotencyKey: params.idempotencyKey,
    createdAt: params.createdAt || Date.now(),
    updatedAt: Date.now(),
    attempts: (params.previousAttempts || 0) + 1,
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
 * Ritenta esclusivamente il completamento Pi di un prelievo già inviato on-chain.
 * Nessuna chiamata a POST /v2/payments: non può generare un doppio pagamento.
 */
export async function reconcileA2uWithdrawal(params: {
  apiKey: string;
  paymentId: string;
  uid: string;
  env?: A2uStoreEnv;
}): Promise<ReconcileResult> {
  const { apiKey, paymentId, uid } = params;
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
        status: 'failed',
        code: 'A2U_NO_ONCHAIN_TX',
        paymentId,
        error: 'Nessuna transazione on-chain registrata: non c\'è nulla da completare.',
      },
    };
  }

  const completion = await completeA2uPayment(apiKey, paymentId, record.txid);
  const nextStatus: A2uWithdrawalStatus = completion.ok ? 'completed' : 'reconciliation_required';
  await saveA2uRecord(
    {
      ...record,
      status: nextStatus,
      attempts: record.attempts + 1,
      updatedAt: Date.now(),
      lastError: completion.ok ? null : completion.error || 'Errore completamento A2U',
    },
    env
  );

  return {
    status: completion.ok ? 200 : completion.status || 502,
    body: {
      success: completion.ok,
      status: nextStatus,
      paymentId,
      txid: record.txid,
      attempts: record.attempts + 1,
      error: completion.ok ? undefined : completion.error,
    },
  };
}

/**
 * Riallinea i prelievi rimasti pendenti su Pi per questo utente, usando i txid già registrati.
 * Serve a sbloccare i prelievi successivi quando un complete è fallito.
 */
export async function reconcilePendingA2uForUid(params: {
  apiKey: string;
  uid: string;
  env?: A2uStoreEnv;
}): Promise<{ reconciled: string[]; stillPending: string[] }> {
  const { apiKey, uid } = params;
  const env = params.env || {};
  const reconciled: string[] = [];
  const stillPending: string[] = [];

  let pendingIds: string[] = [];
  try {
    const res = await httpRequest(`${PI_API_BASE}/payments/incomplete_server_payments`, {
      method: 'GET',
      headers: { Authorization: `Key ${apiKey}` },
      redirect: 'manual',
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
    const result = await reconcileA2uWithdrawal({ apiKey, paymentId, uid, env });
    if (result.body?.status === 'completed') {
      reconciled.push(paymentId);
    } else {
      stillPending.push(paymentId);
    }
  }

  return { reconciled, stillPending };
}
