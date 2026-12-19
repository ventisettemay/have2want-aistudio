/**
 * Store PRICE_LOCKED su Cloudflare D1.
 *
 * Il consumo e' un UPDATE condizionato (WHERE status = 'PRICE_LOCKED'): e' atomico
 * a livello di database, quindi due pagamenti simultanei non possono consumare
 * lo stesso blocco. Senza binding D1 il chiamante deve rispondere 503: nessun
 * blocco prezzo viene emesso se non e' persistibile.
 */
import type { D1DatabaseLike } from '../idempotencyStore';
import type { PriceLockRecord } from './core';
import type { PriceLockStore } from './priceLock';

const CREATE_TABLE = `CREATE TABLE IF NOT EXISTS price_locks (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  consumed_by TEXT
)`;

const initialized = new WeakSet<D1DatabaseLike>();

export class D1PriceLockStore implements PriceLockStore {
  private readonly db: D1DatabaseLike;

  constructor(db: D1DatabaseLike) {
    this.db = db;
  }

  private async ensureTable(): Promise<void> {
    if (initialized.has(this.db)) return;
    await this.db.prepare(CREATE_TABLE).bind().run();
    initialized.add(this.db);
  }

  async save(record: PriceLockRecord): Promise<void> {
    await this.ensureTable();
    await this.db
      .prepare(
        `INSERT INTO price_locks (id, status, payload, created_at, expires_at, consumed_at, consumed_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           status = excluded.status,
           payload = excluded.payload,
           consumed_at = excluded.consumed_at,
           consumed_by = excluded.consumed_by`
      )
      .bind(
        record.id,
        record.status,
        JSON.stringify(record),
        record.createdAt,
        record.expiresAt,
        record.consumedAt ?? null,
        record.consumedBy ?? null
      )
      .run();
  }

  async get(id: string): Promise<PriceLockRecord | null> {
    await this.ensureTable();
    const row = await this.db
      .prepare('SELECT payload FROM price_locks WHERE id = ?')
      .bind(id)
      .first<{ payload: string }>();
    if (!row?.payload) return null;
    try {
      return JSON.parse(row.payload) as PriceLockRecord;
    } catch {
      return null;
    }
  }

  async consume(
    id: string,
    consumedBy: string,
    consumedAt: string
  ): Promise<{ ok: boolean; reason?: string; record?: PriceLockRecord }> {
    await this.ensureTable();
    const current = await this.get(id);
    if (!current) return { ok: false, reason: 'not-found' };
    const updated: PriceLockRecord = { ...current, status: 'CONSUMED', consumedAt, consumedBy };
    const result = await this.db
      .prepare(
        `UPDATE price_locks
            SET status = 'CONSUMED', consumed_at = ?, consumed_by = ?, payload = ?
          WHERE id = ? AND status = 'PRICE_LOCKED'`
      )
      .bind(consumedAt, consumedBy, JSON.stringify(updated), id)
      .run();
    const changes = Number(result?.meta?.changes ?? 0);
    if (changes !== 1) {
      return { ok: false, reason: 'already-consumed' };
    }
    return { ok: true, record: updated };
  }
}
