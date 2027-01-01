/**
 * Helper server-side per predisposizione Firestore delle 9 nuove collezioni (Fase 2).
 *
 * Caratteristiche:
 *  - Nessun dato fittizio né scrittura locale automatica per ordini commerciali.
 *  - Validazione rigorosa di ID, flusso, transizioni 10 stati e assenza segreti/seed.
 *  - Creazione atomica idempotente (`currentDocument.exists = false`) tramite Service Account REST.
 *  - Fail-closed (HTTP 503) quando `FIREBASE_SERVICE_ACCOUNT_JSON` non è configurato.
 */

import {
  getGoogleAccessToken,
  parseServiceAccount,
  type WalletSyncEnv,
} from '../firestoreWalletSync';
import {
  assertFlowIsolation,
  findForbiddenSecretInPayload,
  isValidFirestoreDocId,
  isValidIdempotencyKey,
} from './accessGuard';
import {
  ALLOWED_EXTERNAL_ORDER_TRANSITIONS,
  MARKETPLACE_COLLECTIONS,
  type ExternalOrderState,
  type MarketplaceCollectionName,
  type MarketplaceFlow,
  type OrderEventRecord,
} from './types';

const DEFAULT_FIRESTORE_DATABASE_ID = 'ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa';

export interface MarketplaceDbEnv extends WalletSyncEnv {
  MARKETPLACE_ADMIN_UIDS?: string;
  MARKETPLACE_ADMIN_EMAILS?: string;
}

export function isMarketplaceFirestoreConfigured(env: MarketplaceDbEnv): boolean {
  return parseServiceAccount(env as Record<string, any>) !== null;
}

export function canTransitionExternalOrderState(
  from: ExternalOrderState,
  to: ExternalOrderState
): boolean {
  const allowed = ALLOWED_EXTERNAL_ORDER_TRANSITIONS[from];
  return Array.isArray(allowed) && allowed.includes(to);
}

export function assertValidExternalOrderTransition(
  from: ExternalOrderState,
  to: ExternalOrderState
): { ok: true } | { ok: false; error: string } {
  if (canTransitionExternalOrderState(from, to)) {
    return { ok: true };
  }
  return {
    ok: false,
    error: `Transizione stato ordine esterno non consentita: ${from} -> ${to}`,
  };
}

/**
 * Costruisce un record immutabile (append-only) per `order_events`.
 */
export function buildAppendOnlyOrderEvent(input: {
  id: string;
  orderId: string;
  eventType: string;
  fromState?: ExternalOrderState;
  toState?: ExternalOrderState;
  actorType: OrderEventRecord['actorType'];
  actorUid?: string;
  reason?: string;
  correlationId: string;
  idempotencyKey: string;
  nowIso?: string;
}): { ok: true; record: OrderEventRecord } | { ok: false; error: string } {
  if (!isValidFirestoreDocId(input.id)) {
    return { ok: false, error: 'ID evento non valido.' };
  }
  if (!isValidFirestoreDocId(input.orderId)) {
    return { ok: false, error: 'orderId non valido.' };
  }
  if (!isValidIdempotencyKey(input.idempotencyKey)) {
    return { ok: false, error: 'idempotencyKey non valida.' };
  }
  if (input.fromState && input.toState) {
    const transitionCheck = assertValidExternalOrderTransition(input.fromState, input.toState);
    if (transitionCheck.ok === false && 'error' in transitionCheck) {
      return { ok: false, error: transitionCheck.error };
    }
  }

  const record: OrderEventRecord = {
    id: input.id,
    flow: 'EXTERNAL',
    orderId: input.orderId,
    eventType: String(input.eventType || '').trim().slice(0, 64),
    ...(input.fromState ? { fromState: input.fromState } : {}),
    ...(input.toState ? { toState: input.toState } : {}),
    actorType: input.actorType,
    ...(input.actorUid ? { actorUid: String(input.actorUid).trim().slice(0, 128) } : {}),
    ...(input.reason ? { reason: String(input.reason).trim().slice(0, 500) } : {}),
    correlationId: String(input.correlationId || '').trim().slice(0, 128),
    idempotencyKey: input.idempotencyKey.trim(),
    createdAt: input.nowIso || new Date().toISOString(),
  };

  const secretFinding = findForbiddenSecretInPayload(record);
  if (secretFinding) {
    return { ok: false, error: secretFinding };
  }

  return { ok: true, record };
}

/**
 * Validazione preliminare comune prima di qualsiasi scrittura server-side su Firestore.
 */
export function validateMarketplaceWrite(
  callerFlow: MarketplaceFlow,
  collection: MarketplaceCollectionName,
  docId: string,
  payload: Record<string, unknown>
): { ok: true } | { ok: false; error: string } {
  const iso = assertFlowIsolation(callerFlow, collection);
  if (!iso.allowed) {
    return { ok: false, error: iso.reason || 'Accesso collezione negato.' };
  }
  if (!isValidFirestoreDocId(docId)) {
    return { ok: false, error: `ID documento non valido per ${collection}.` };
  }
  if (payload.id !== undefined && payload.id !== docId) {
    return { ok: false, error: 'Incoerenza tra docId e payload.id.' };
  }
  const secretFinding = findForbiddenSecretInPayload(payload);
  if (secretFinding) {
    return { ok: false, error: secretFinding };
  }
  return { ok: true };
}

function toFirestoreValue(val: unknown): Record<string, unknown> | null {
  if (val === undefined) return null;
  if (val === null) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { nullValue: null };
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    const values = val.map(toFirestoreValue).filter((v): v is Record<string, unknown> => v !== null);
    return { arrayValue: { values } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, Record<string, unknown>> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      const converted = toFirestoreValue(v);
      if (converted) fields[k] = converted;
    }
    return { mapValue: { fields } };
  }
  return null;
}

/**
 * Crea un documento Firestore in modo atomico e idempotente (`currentDocument.exists = false`).
 * Utilizzabile sia per nuovi ordini sia per eventi append-only (`order_events`, `affiliate_clicks`).
 * Fail-closed: non esegue scritture fittizie se il Service Account non è configurato.
 */
export async function createMarketplaceDocumentIfAbsent(params: {
  callerFlow: MarketplaceFlow;
  collection: MarketplaceCollectionName;
  docId: string;
  data: Record<string, unknown>;
  env: MarketplaceDbEnv;
}): Promise<{
  ok: boolean;
  status: number;
  alreadyExists?: boolean;
  error?: string;
}> {
  const check = validateMarketplaceWrite(
    params.callerFlow,
    params.collection,
    params.docId,
    params.data
  );
  if (check.ok === false && 'error' in check) {
    return { ok: false, status: 400, error: check.error };
  }

  const sa = parseServiceAccount(params.env as Record<string, any>);
  if (!sa) {
    return {
      ok: false,
      status: 503,
      error: 'Firestore Service Account non configurato sul server: scrittura persistente non disponibile.',
    };
  }

  const dbId =
    (typeof params.env.FIREBASE_DATABASE_ID === 'string' && params.env.FIREBASE_DATABASE_ID.trim()) ||
    (typeof params.env.FIREBASE_FIRESTORE_DATABASE_ID === 'string' &&
      params.env.FIREBASE_FIRESTORE_DATABASE_ID.trim()) ||
    DEFAULT_FIRESTORE_DATABASE_ID;

  const accessToken = await getGoogleAccessToken(sa);
  const fields: Record<string, Record<string, unknown>> = {};
  for (const [k, v] of Object.entries(params.data)) {
    const converted = toFirestoreValue(v);
    if (converted) fields[k] = converted;
  }

  const url =
    `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}` +
    `/databases/${encodeURIComponent(dbId)}/documents/${encodeURIComponent(params.collection)}` +
    `?documentId=${encodeURIComponent(params.docId)}`;

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fields }),
    });
  } catch (err: any) {
    return { ok: false, status: 503, error: err?.message || 'Errore di rete Firestore.' };
  }

  if (res.status === 409) {
    return { ok: false, status: 409, alreadyExists: true, error: 'Documento già esistente (idempotenza).' };
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    return { ok: false, status: res.status || 502, error: text || `Firestore HTTP ${res.status}` };
  }

  return { ok: true, status: 201 };
}

function fromFirestoreValue(val: any): unknown {
  if (!val || typeof val !== 'object') return null;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return String(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('stringValue' in val) return String(val.stringValue);
  if ('timestampValue' in val) return String(val.timestampValue);
  if ('arrayValue' in val) {
    const arr = Array.isArray(val.arrayValue?.values) ? val.arrayValue.values : [];
    return arr.map(fromFirestoreValue);
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return null;
}

function decodeFirestoreDocument(doc: any): Record<string, unknown> | null {
  if (!doc || typeof doc !== 'object' || !doc.fields || typeof doc.fields !== 'object') {
    return null;
  }
  const decoded: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc.fields)) {
    decoded[k] = fromFirestoreValue(v);
  }
  if (typeof doc.name === 'string' && decoded.id === undefined) {
    const segments = doc.name.split('/');
    decoded.id = segments[segments.length - 1];
  }
  return decoded;
}

function resolveMarketplaceDbId(env: MarketplaceDbEnv): string {
  return (
    (typeof env.FIREBASE_DATABASE_ID === 'string' && env.FIREBASE_DATABASE_ID.trim()) ||
    (typeof env.FIREBASE_FIRESTORE_DATABASE_ID === 'string' &&
      env.FIREBASE_FIRESTORE_DATABASE_ID.trim()) ||
    DEFAULT_FIRESTORE_DATABASE_ID
  );
}

/**
 * Lettura server-side read-only di un singolo documento Firestore isolato per flusso.
 * Fail-closed (HTTP 503) quando il Service Account non è configurato.
 */
export async function getMarketplaceDocumentById(params: {
  callerFlow: MarketplaceFlow;
  collection: MarketplaceCollectionName;
  docId: string;
  env: MarketplaceDbEnv;
}): Promise<{ ok: true; exists: boolean; data: Record<string, unknown> | null } | { ok: false; status: number; error: string }> {
  const iso = assertFlowIsolation(params.callerFlow, params.collection);
  if (!iso.allowed) {
    return { ok: false, status: 403, error: iso.reason || 'Accesso collezione negato.' };
  }
  if (!isValidFirestoreDocId(params.docId)) {
    return { ok: false, status: 400, error: `ID documento non valido per ${params.collection}.` };
  }
  const sa = parseServiceAccount(params.env as Record<string, any>);
  if (!sa) {
    return {
      ok: false,
      status: 503,
      error: 'Firestore Service Account non configurato sul server: lettura persistente non disponibile.',
    };
  }

  try {
    const dbId = resolveMarketplaceDbId(params.env);
    const accessToken = await getGoogleAccessToken(sa);
    const url =
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}` +
      `/databases/${encodeURIComponent(dbId)}/documents/${encodeURIComponent(params.collection)}` +
      `/${encodeURIComponent(params.docId)}`;

    const res = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });

    if (res.status === 404) {
      return { ok: true, exists: false, data: null };
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      return { ok: false, status: res.status || 502, error: text || `Firestore HTTP ${res.status}` };
    }
    const body = await res.json();
    return { ok: true, exists: true, data: decodeFirestoreDocument(body) };
  } catch (err: any) {
    return { ok: false, status: 503, error: err?.message || 'Errore di lettura Firestore.' };
  }
}

const SAFE_FIELD_NAME_REGEX = /^[a-zA-Z][a-zA-Z0-9_]{0,63}$/;

/**
 * Query server-side limitata (equality filter su singolo campo) per lookup interni
 * come `external_orders.paymentMemoCode` o `pi_transactions.orderId`.
 * Fail-closed (HTTP 503) quando il Service Account non è configurato.
 */
export async function queryMarketplaceDocumentsByField(params: {
  callerFlow: MarketplaceFlow;
  collection: MarketplaceCollectionName;
  fieldPath: string;
  value: string;
  limit?: number;
  env: MarketplaceDbEnv;
}): Promise<{ ok: true; documents: Record<string, unknown>[] } | { ok: false; status: number; error: string }> {
  const iso = assertFlowIsolation(params.callerFlow, params.collection);
  if (!iso.allowed) {
    return { ok: false, status: 403, error: iso.reason || 'Accesso collezione negato.' };
  }
  if (!SAFE_FIELD_NAME_REGEX.test(params.fieldPath)) {
    return { ok: false, status: 400, error: 'Nome campo query non valido.' };
  }
  const cleanValue = String(params.value ?? '').trim();
  if (!cleanValue || cleanValue.length > 128) {
    return { ok: false, status: 400, error: 'Valore filtro query non valido.' };
  }
  const boundedLimit = Math.max(1, Math.min(50, Math.floor(Number(params.limit) || 10)));

  const sa = parseServiceAccount(params.env as Record<string, any>);
  if (!sa) {
    return {
      ok: false,
      status: 503,
      error: 'Firestore Service Account non configurato sul server: query persistente non disponibile.',
    };
  }

  try {
    const dbId = resolveMarketplaceDbId(params.env);
    const accessToken = await getGoogleAccessToken(sa);
    const url =
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}` +
      `/databases/${encodeURIComponent(dbId)}/documents:runQuery`;

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: params.collection }],
          where: {
            fieldFilter: {
              field: { fieldPath: params.fieldPath },
              op: 'EQUAL',
              value: { stringValue: cleanValue },
            },
          },
          limit: boundedLimit,
        },
      }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      return { ok: false, status: res.status || 502, error: text || `Firestore HTTP ${res.status}` };
    }

    const rows = (await res.json()) as Array<{ document?: any }>;
    const documents = (Array.isArray(rows) ? rows : [])
      .map((row) => decodeFirestoreDocument(row?.document))
      .filter((doc): doc is Record<string, unknown> => doc !== null);

    return { ok: true, documents };
  } catch (err: any) {
    return { ok: false, status: 503, error: err?.message || 'Errore query Firestore.' };
  }
}

/**
 * Lettura server-side read-only con metadato `updateTime` per concorrenza ottimistica.
 */
export async function getMarketplaceDocumentWithMeta(params: {
  callerFlow: MarketplaceFlow;
  collection: MarketplaceCollectionName;
  docId: string;
  env: MarketplaceDbEnv;
}): Promise<
  | { ok: true; exists: boolean; data: Record<string, unknown> | null; updateTime: string | null }
  | { ok: false; status: number; error: string }
> {
  const iso = assertFlowIsolation(params.callerFlow, params.collection);
  if (!iso.allowed) {
    return { ok: false, status: 403, error: iso.reason || 'Accesso collezione negato.' };
  }
  if (!isValidFirestoreDocId(params.docId)) {
    return { ok: false, status: 400, error: `ID documento non valido per ${params.collection}.` };
  }
  const sa = parseServiceAccount(params.env as Record<string, any>);
  if (!sa) {
    return {
      ok: false,
      status: 503,
      error: 'Firestore Service Account non configurato sul server: lettura persistente non disponibile.',
    };
  }

  try {
    const dbId = resolveMarketplaceDbId(params.env);
    const accessToken = await getGoogleAccessToken(sa);
    const url =
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}` +
      `/databases/${encodeURIComponent(dbId)}/documents/${encodeURIComponent(params.collection)}` +
      `/${encodeURIComponent(params.docId)}`;

    const res = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });

    if (res.status === 404) {
      return { ok: true, exists: false, data: null, updateTime: null };
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      return { ok: false, status: res.status || 502, error: text || `Firestore HTTP ${res.status}` };
    }
    const body = await res.json();
    return {
      ok: true,
      exists: true,
      data: decodeFirestoreDocument(body),
      updateTime: typeof body?.updateTime === 'string' ? body.updateTime : null,
    };
  } catch (err: any) {
    return { ok: false, status: 503, error: err?.message || 'Errore di lettura Firestore.' };
  }
}

export type MarketplaceAtomicWriteOp =
  | {
      type: 'createIfAbsent';
      callerFlow: MarketplaceFlow;
      collection: MarketplaceCollectionName;
      docId: string;
      data: Record<string, unknown>;
    }
  | {
      type: 'updateIfVersion';
      callerFlow: MarketplaceFlow;
      collection: MarketplaceCollectionName;
      docId: string;
      data: Record<string, unknown>;
      expectedUpdateTime: string;
    };

/**
 * Commit atomico Firestore REST (`:commit`) con precondition `exists: false` / `updateTime`.
 * Se una sola precondition fallisce, l'intero commit viene rifiutato (409) senza scritture parziali.
 * Fail-closed (503) se il Service Account non è configurato.
 */
export async function commitMarketplaceTransaction(params: {
  writes: readonly MarketplaceAtomicWriteOp[];
  env: MarketplaceDbEnv;
}): Promise<
  | { ok: true; updateTimes: Array<string | null> }
  | { ok: false; status: number; conflict?: boolean; error: string }
> {
  if (!Array.isArray(params.writes) || params.writes.length === 0 || params.writes.length > 20) {
    return { ok: false, status: 400, error: 'Numero operazioni atomiche non valido (1..20).' };
  }

  for (const op of params.writes) {
    const check = validateMarketplaceWrite(op.callerFlow, op.collection, op.docId, op.data);
    if (check.ok === false && 'error' in check) {
      return { ok: false, status: 400, error: check.error };
    }
    if (op.type === 'updateIfVersion' && !String(op.expectedUpdateTime || '').trim()) {
      return { ok: false, status: 400, error: 'expectedUpdateTime obbligatorio per aggiornamento atomico.' };
    }
  }

  const sa = parseServiceAccount(params.env as Record<string, any>);
  if (!sa) {
    return {
      ok: false,
      status: 503,
      error: 'Firestore Service Account non configurato sul server: commit atomico non disponibile.',
    };
  }

  try {
    const dbId = resolveMarketplaceDbId(params.env);
    const accessToken = await getGoogleAccessToken(sa);
    const docBase =
      `projects/${sa.project_id}/databases/${dbId}/documents`;

    const writes = params.writes.map((op) => {
      const fields: Record<string, Record<string, unknown>> = {};
      for (const [k, v] of Object.entries(op.data)) {
        const converted = toFirestoreValue(v);
        if (converted) fields[k] = converted;
      }
      return {
        update: {
          name: `${docBase}/${op.collection}/${op.docId}`,
          fields,
        },
        currentDocument:
          op.type === 'createIfAbsent'
            ? { exists: false }
            : { updateTime: op.expectedUpdateTime },
      };
    });

    const url =
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}` +
      `/databases/${encodeURIComponent(dbId)}/documents:commit`;

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ writes }),
    });

    if (res.status === 409) {
      return {
        ok: false,
        status: 409,
        conflict: true,
        error: 'Conflitto atomico Firestore: documento già esistente o modificato da una richiesta concorrente.',
      };
    }

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      const isPreconditionConflict =
        res.status === 400 &&
        /FAILED_PRECONDITION|ALREADY_EXISTS|ABORTED|updateTime|already exists/i.test(text);
      if (isPreconditionConflict) {
        return {
          ok: false,
          status: 409,
          conflict: true,
          error: 'Conflitto di versione o idempotenza durante il commit atomico Firestore.',
        };
      }
      return { ok: false, status: res.status || 502, error: text || `Firestore HTTP ${res.status}` };
    }

    const body = await res.json().catch(() => ({}));
    const results: any[] = Array.isArray(body?.writeResults) ? body.writeResults : [];
    const updateTimes = results.map((r) => (typeof r?.updateTime === 'string' ? r.updateTime : null));
    return { ok: true, updateTimes };
  } catch (err: any) {
    return { ok: false, status: 503, error: err?.message || 'Errore durante il commit atomico Firestore.' };
  }
}

/**
 * Ritorna l'elenco delle collezioni append-only che non ammettono update/delete lato client né overwrites.
 */
export const APPEND_ONLY_COLLECTIONS: readonly MarketplaceCollectionName[] = [
  MARKETPLACE_COLLECTIONS.orderEvents,
  MARKETPLACE_COLLECTIONS.affiliateClicks,
] as const;
