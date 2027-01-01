// Persistenza dei prelievi A2U per server Express (zero Cloudflare D1, zero httpClient.ts).
// Ordine di preferenza: Firestore nominato del progetto -> file JSON locale atomico -> memoria.
// Serve alla riconciliazione: se la transazione è già on-chain, si ritenta solo /complete.

import fs from 'node:fs';
import path from 'node:path';
import {
  getGoogleDatastoreAccessToken,
  resolveFirebaseServiceAccount,
  type FirebaseTokenEnv,
} from './firebaseAuthToken';

const DEFAULT_FIRESTORE_DATABASE_ID = 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa';
const DEFAULT_A2U_STORE_PATH = path.resolve(process.cwd(), '.runtime-a2u-payments.json');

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
  FIREBASE_FIRESTORE_DATABASE_ID?: string;
  A2U_STORE_FILE_PATH?: string;
  /** Sovrascrive il path del file locale (utile per test isolati). */
  filePath?: string;
  /** Disabilita esplicitamente la persistenza su file locale. */
  disableLocalFile?: boolean;
}

const memoryRecords = new Map<string, A2uWithdrawalRecord>();

export function resetA2uStoreForTests(): void {
  memoryRecords.clear();
}

function resolveDatabaseId(env: A2uStoreEnv, saDatabaseId?: string): string {
  const fromEnv =
    (typeof env?.FIREBASE_FIRESTORE_DATABASE_ID === 'string' &&
      env.FIREBASE_FIRESTORE_DATABASE_ID.trim()) ||
    (typeof env?.FIREBASE_DATABASE_ID === 'string' && env.FIREBASE_DATABASE_ID.trim()) ||
    (typeof saDatabaseId === 'string' && saDatabaseId.trim()) ||
    '';
  return fromEnv || DEFAULT_FIRESTORE_DATABASE_ID;
}

function resolveLocalFilePath(env: A2uStoreEnv): string | null {
  if (env?.disableLocalFile) return null;
  if (typeof env?.filePath === 'string' && env.filePath.trim()) {
    return path.resolve(env.filePath.trim());
  }
  if (typeof env?.A2U_STORE_FILE_PATH === 'string' && env.A2U_STORE_FILE_PATH.trim()) {
    return path.resolve(env.A2U_STORE_FILE_PATH.trim());
  }
  if (process.env.NODE_ENV === 'test') {
    return null;
  }
  return DEFAULT_A2U_STORE_PATH;
}

function readLocalFileMap(filePath: string): Record<string, A2uWithdrawalRecord> {
  try {
    if (!fs.existsSync(filePath)) return {};
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, A2uWithdrawalRecord>;
  } catch {
    return {};
  }
}

function writeLocalFileMapAtomic(filePath: string, data: Record<string, A2uWithdrawalRecord>): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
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

function firestoreDocUrl(env: A2uStoreEnv, paymentId: string): string | null {
  const sa = resolveFirebaseServiceAccount(env);
  if (!sa) return null;
  const databaseId = resolveDatabaseId(env, sa.database_id);
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    sa.project_id
  )}/databases/${encodeURIComponent(databaseId)}/documents/a2u_payments/${encodeURIComponent(paymentId)}`;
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

  const localPath = resolveLocalFilePath(env);
  if (localPath) {
    try {
      const current = readLocalFileMap(localPath);
      current[normalized.paymentId] = normalized;
      writeLocalFileMapAtomic(localPath, current);
    } catch (err) {
      console.error('[A2U] salvataggio file locale fallito, resta in memoria', err);
    }
  }

  const sa = resolveFirebaseServiceAccount(env);
  const url = firestoreDocUrl(env, normalized.paymentId);
  if (sa && url) {
    try {
      const token = await getGoogleDatastoreAccessToken(sa);
      await fetch(url, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fields: {
            uid: { stringValue: normalized.uid },
            status: { stringValue: normalized.status },
            payload: { stringValue: serialize(normalized) },
            updatedAt: { integerValue: String(normalized.updatedAt) },
          },
        }),
        redirect: 'error',
      });
    } catch (err) {
      console.error('[A2U] salvataggio Firestore fallito, persistenza locale attiva', err);
    }
  }
}

export async function getA2uRecord(
  paymentId: string,
  env: A2uStoreEnv = {}
): Promise<A2uWithdrawalRecord | null> {
  if (!paymentId) return null;

  const cached = memoryRecords.get(paymentId);
  if (cached) return cached;

  const localPath = resolveLocalFilePath(env);
  if (localPath) {
    const fileMap = readLocalFileMap(localPath);
    const fromFile = fileMap[paymentId];
    if (fromFile?.paymentId && fromFile?.uid) {
      memoryRecords.set(fromFile.paymentId, fromFile);
      return fromFile;
    }
  }

  const sa = resolveFirebaseServiceAccount(env);
  const url = firestoreDocUrl(env, paymentId);
  if (sa && url) {
    try {
      const token = await getGoogleDatastoreAccessToken(sa);
      const res = await fetch(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
        redirect: 'error',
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
