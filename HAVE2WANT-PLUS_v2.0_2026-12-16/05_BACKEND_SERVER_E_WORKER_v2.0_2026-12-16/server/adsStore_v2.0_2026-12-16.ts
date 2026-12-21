// Persistenza delle entità pubblicitarie: D1 (globale) con fallback in memoria.
// Stesso principio di a2uStore: se il binding DB non è configurato il Worker
// continua a funzionare, ma i dati non sopravvivono al riavvio dell'isolate.

import type { D1DatabaseLike } from './idempotencyStore';

// D1DatabaseLike espone solo bind().run()/first(): per le liste serve `all()`.
interface LooseD1 {
  prepare: (query: string) => {
    bind: (...values: unknown[]) => {
      run: () => Promise<unknown>;
      all: <T = Record<string, unknown>>() => Promise<{ results?: T[] }>;
    };
  };
}

export interface AdsStoreEnv {
  DB?: D1DatabaseLike;
}

export type AdsKind =
  | 'campaign'
  | 'creative'
  | 'impression'
  | 'counter'
  | 'project'
  | 'media';

export interface AdsSnapshot {
  campaigns: Array<[string, any]>;
  creatives: Array<[string, any]>;
  impressions: Array<[string, any]>;
  counters: Array<[string, any]>;
  projects: Array<[string, any]>;
  media: Array<[string, any]>;
}

const TABLE = 'h2w_ads_kv';
let tableReady = false;

async function ensureTable(db: D1DatabaseLike): Promise<void> {
  const loose = db as unknown as LooseD1;
  if (tableReady) return;
  await loose
    .prepare(
      `CREATE TABLE IF NOT EXISTS ${TABLE} (
        kind TEXT NOT NULL,
        id TEXT NOT NULL,
        payload TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (kind, id)
      )`
    )
    .bind()
    .run();
  tableReady = true;
}

export function resetAdsStoreForTests(): void {
  tableReady = false;
}

export async function loadAdsSnapshot(env: AdsStoreEnv): Promise<AdsSnapshot | null> {
  const db = env?.DB;
  if (!db) return null;
  try {
    await ensureTable(db);
    const loose = db as unknown as LooseD1;
    const rows = await loose.prepare(`SELECT kind, id, payload FROM ${TABLE}`).bind().all<{
      kind: string;
      id: string;
      payload: string;
    }>();
    const snapshot: AdsSnapshot = {
      campaigns: [],
      creatives: [],
      impressions: [],
      counters: [],
      projects: [],
      media: [],
    };
    for (const row of (rows?.results || []) as Array<{ kind: string; id: string; payload: string }>) {
      let value: any;
      try {
        value = JSON.parse(row.payload);
      } catch {
        continue;
      }
      if (row.kind === 'campaign') snapshot.campaigns.push([row.id, value]);
      else if (row.kind === 'creative') snapshot.creatives.push([row.id, value]);
      else if (row.kind === 'impression') snapshot.impressions.push([row.id, value]);
      else if (row.kind === 'counter') snapshot.counters.push([row.id, value]);
      else if (row.kind === 'project') snapshot.projects.push([row.id, value]);
      else if (row.kind === 'media') snapshot.media.push([row.id, value]);
    }
    return snapshot;
  } catch {
    return null;
  }
}

export async function saveAdsRow(
  env: AdsStoreEnv,
  kind: AdsKind,
  id: string,
  value: unknown
): Promise<boolean> {
  const db = env?.DB;
  if (!db) return false;
  try {
    await ensureTable(db);
    await (db as unknown as LooseD1)
      .prepare(
        `INSERT INTO ${TABLE} (kind, id, payload, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(kind, id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at`
      )
      .bind(kind, id, JSON.stringify(value), Date.now())
      .run();
    return true;
  } catch {
    return false;
  }
}

export async function deleteAdsRow(env: AdsStoreEnv, kind: AdsKind, id: string): Promise<boolean> {
  const db = env?.DB;
  if (!db) return false;
  try {
    await ensureTable(db);
    await (db as unknown as LooseD1)
      .prepare(`DELETE FROM ${TABLE} WHERE kind = ? AND id = ?`)
      .bind(kind, id)
      .run();
    return true;
  } catch {
    return false;
  }
}
