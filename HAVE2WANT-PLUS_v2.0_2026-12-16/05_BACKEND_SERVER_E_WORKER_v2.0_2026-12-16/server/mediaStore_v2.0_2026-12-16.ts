// Storage media su D1: i byte vengono salvati in base64 e serviti dal Worker.
// Se il binding DB non è configurato non esiste alcun fallback fittizio: si risponde 503.

import type { D1DatabaseLike } from './idempotencyStore';

export interface MediaStoreEnv {
  DB?: D1DatabaseLike;
}

interface LooseD1 {
  prepare: (query: string) => {
    bind: (...values: unknown[]) => {
      run: () => Promise<unknown>;
      first: <T = Record<string, unknown>>() => Promise<T | null>;
      all: <T = Record<string, unknown>>() => Promise<{ results?: T[] }>;
    };
  };
}

const TABLE = 'h2w_media';
export const MAX_MEDIA_BYTES = 1_000_000;
let tableReady = false;

export function resetMediaStoreForTests(): void {
  tableReady = false;
}

async function ensureTable(db: D1DatabaseLike): Promise<void> {
  if (tableReady) return;
  await (db as unknown as LooseD1)
    .prepare(
      `CREATE TABLE IF NOT EXISTS ${TABLE} (
        id TEXT PRIMARY KEY,
        content_type TEXT NOT NULL,
        size INTEGER NOT NULL,
        data TEXT NOT NULL,
        owner_id TEXT,
        created_at INTEGER NOT NULL
      )`
    )
    .bind()
    .run();
  tableReady = true;
}

export async function putMedia(
  env: MediaStoreEnv,
  params: { id: string; contentType: string; bytes: Uint8Array; ownerId?: string }
): Promise<{ ok: boolean; error?: string }> {
  const db = env?.DB;
  if (!db) return { ok: false, error: 'DB' };
  if (params.bytes.byteLength > MAX_MEDIA_BYTES) {
    return { ok: false, error: 'TOO_LARGE' };
  }
  try {
    await ensureTable(db);
    let binary = '';
    for (const byte of params.bytes) binary += String.fromCharCode(byte);
    const base64 = btoa(binary);
    await (db as unknown as LooseD1)
      .prepare(
        `INSERT INTO ${TABLE} (id, content_type, size, data, owner_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET content_type = excluded.content_type,
           size = excluded.size, data = excluded.data, owner_id = excluded.owner_id`
      )
      .bind(params.id, params.contentType, params.bytes.byteLength, base64, params.ownerId || null, Date.now())
      .run();
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'DB_ERROR' };
  }
}

export async function getMedia(
  env: MediaStoreEnv,
  id: string
): Promise<{ contentType: string; bytes: Uint8Array } | null> {
  const db = env?.DB;
  if (!db) return null;
  try {
    await ensureTable(db);
    const row = await (db as unknown as LooseD1)
      .prepare(`SELECT content_type, data FROM ${TABLE} WHERE id = ?`)
      .bind(id)
      .first<{ content_type: string; data: string }>();
    if (!row) return null;
    const binary = atob(row.data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return { contentType: row.content_type, bytes };
  } catch {
    return null;
  }
}
