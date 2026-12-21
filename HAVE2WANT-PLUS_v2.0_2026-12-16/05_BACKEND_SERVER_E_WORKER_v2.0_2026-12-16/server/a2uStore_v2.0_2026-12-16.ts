// Persistenza dei prelievi A2U: paymentId, txid, importo e stato.
// Ordine di preferenza: D1 (globale Cloudflare) -> Firestore (globale) -> memoria (singolo isolate).
// Serve alla riconciliazione: se la transazione è già on-chain, si ritenta solo il complete.

import {
  getGoogleDatastoreAccessToken,
  resolveFirebaseServiceAccount,
  type FirebaseTokenEnv,
} from './firebaseAuthToken';
import { httpRequest } from './httpClient';
import type { D1DatabaseLike } from './idempotencyStore';

export type A2uWithdrawalStatus =
  | 'pending'
  | 'submitted'
  | 'completed'
  | 'reconciliation_required'
  | 'failed';

export interface A2uWithdrawalRecord {
  paymentId: string;
  uid: string;
  txid: string | null;
  requestedPi: number;
  netPiSent: number;
  feeDeducted: number;
  destinationAddress: string;
  status: A2uWithdrawalStatus;
  idempotencyKey: string;
  createdAt: number;
  updatedAt: number;
  attempts: number;
  lastError?: string | null;
  stage?: string | null;
}

export interface A2uStoreEnv extends FirebaseTokenEnv {
  DB?: D1DatabaseLike;
}

const memoryRecords = new Map<string, A2uWithdrawalRecord>();
let d1TableReady = false;

export function resetA2uStoreForTests(): void {
  memoryRecords.clear();
  d1TableReady = false;
}

async function ensureD1Table(db: D1DatabaseLike): Promise<void> {
  if (d1TableReady) return;
  await db
    .prepare(
      'CREATE TABLE IF NOT EXISTS pi_a2u_payments (payment_id TEXT PRIMARY KEY, uid TEXT NOT NULL, status TEXT NOT NULL, payload TEXT NOT NULL, updated_at TEXT NOT NULL)'
    )
    .bind()
    .run();
  d1TableReady = true;
}

function serialize(record: A2uWithdrawalRecord): string {
  return JSON.stringify(record);
}

function deserialize(raw: unknown): A2uWithdrawalRecord | null {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const parsed = JSON.parse(raw) as A2uWithdrawalRecord;
    if (!parsed?.paymentId || !parsed?.uid) return null;
    return parsed;
  } catch {
    return null;
  }
}

function firestoreDocUrl(env: A2uStoreEnv, paymentId: string): { url: string; token: string } | null {
  const sa = resolveFirebaseServiceAccount(env);
  if (!sa) return null;
  const databaseId = (sa as any).database_id || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    sa.project_id
  )}/databases/${encodeURIComponent(databaseId)}/documents/a2u_payments/${encodeURIComponent(paymentId)}`;
  return { url, token: '' };
}

export async function saveA2uRecord(
  record: A2uWithdrawalRecord,
  env: A2uStoreEnv = {}
): Promise<void> {
  const normalized: A2uWithdrawalRecord = {
    ...record,
    updatedAt: record.updatedAt || Date.now(),
  };
  memoryRecords.set(normalized.paymentId, normalized);

  if (env?.DB) {
    try {
      await ensureD1Table(env.DB);
      await env.DB.prepare(
        'INSERT INTO pi_a2u_payments (payment_id, uid, status, payload, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(payment_id) DO UPDATE SET uid = excluded.uid, status = excluded.status, payload = excluded.payload, updated_at = excluded.updated_at'
      )
        .bind(
          normalized.paymentId,
          normalized.uid,
          normalized.status,
          serialize(normalized),
          new Date(normalized.updatedAt).toISOString()
        )
        .run();
      return;
    } catch (err) {
      console.error('[A2U] salvataggio D1 fallito, uso fallback', err);
    }
  }

  const sa = resolveFirebaseServiceAccount(env);
  const doc = firestoreDocUrl(env, normalized.paymentId);
  if (sa && doc) {
    try {
      const token = await getGoogleDatastoreAccessToken(sa);
      await httpRequest(doc.url, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: {
            uid: { stringValue: normalized.uid },
            status: { stringValue: normalized.status },
            payload: { stringValue: serialize(normalized) },
            updatedAt: { integerValue: String(normalized.updatedAt) },
          },
        }),
        redirect: 'manual',
      });
    } catch (err) {
      console.error('[A2U] salvataggio Firestore fallito, resta in memoria', err);
    }
  }
}

export async function getA2uRecord(
  paymentId: string,
  env: A2uStoreEnv = {}
): Promise<A2uWithdrawalRecord | null> {
  const cached = memoryRecords.get(paymentId);
  if (cached) return cached;

  if (env?.DB) {
    try {
      await ensureD1Table(env.DB);
      const row = await env.DB.prepare(
        'SELECT payload FROM pi_a2u_payments WHERE payment_id = ?'
      )
        .bind(paymentId)
        .first<{ payload: string }>();
      const parsed = deserialize(row?.payload);
      if (parsed) {
        memoryRecords.set(parsed.paymentId, parsed);
        return parsed;
      }
    } catch (err) {
      console.error('[A2U] lettura D1 fallita', err);
    }
  }

  const sa = resolveFirebaseServiceAccount(env);
  const doc = firestoreDocUrl(env, paymentId);
  if (sa && doc) {
    try {
      const token = await getGoogleDatastoreAccessToken(sa);
      const res = await httpRequest(doc.url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
        redirect: 'manual',
      });
      if (res.ok) {
        const body: any = await res.json().catch(() => null);
        const parsed = deserialize(body?.fields?.payload?.stringValue);
        if (parsed) {
          memoryRecords.set(parsed.paymentId, parsed);
          return parsed;
        }
      }
    } catch (err) {
      console.error('[A2U] lettura Firestore fallita', err);
    }
  }

  return null;
}
