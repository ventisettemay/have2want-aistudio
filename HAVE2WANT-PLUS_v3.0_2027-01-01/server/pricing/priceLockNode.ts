/**
 * Store persistente dei blocchi prezzo per il server Node.
 *
 * Scrittura sincrona su file temporaneo + rename atomico: il consumo del blocco
 * sopravvive al riavvio del processo e non puo' essere riutilizzato.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { dirname } from 'path';
import type { PriceLockRecord } from './core';
import type { PriceLockStore } from './priceLock';

const RETENTION_MS = 24 * 60 * 60 * 1000;

interface StoreFile {
  version: 1;
  locks: Record<string, PriceLockRecord>;
}

export class FilePriceLockStore implements PriceLockStore {
  private readonly filePath: string;
  private locks: Map<string, PriceLockRecord> | null = null;

  constructor(filePath = process.env.PRICE_LOCK_STORE_PATH || '.runtime-price-locks.json') {
    this.filePath = filePath;
  }

  private load(): Map<string, PriceLockRecord> {
    if (this.locks) return this.locks;
    const map = new Map<string, PriceLockRecord>();
    try {
      if (existsSync(this.filePath)) {
        const parsed = JSON.parse(readFileSync(this.filePath, 'utf8')) as StoreFile;
        const cutoff = Date.now() - RETENTION_MS;
        for (const [id, record] of Object.entries(parsed?.locks || {})) {
          const created = new Date(record?.createdAt || 0).getTime();
          if (Number.isFinite(created) && created >= cutoff) {
            map.set(id, record);
          }
        }
      }
    } catch {
      // file corrotto o illeggibile: si riparte da uno store vuoto senza inventare dati
      map.clear();
    }
    this.locks = map;
    return map;
  }

  private persist(): void {
    const map = this.load();
    const payload: StoreFile = { version: 1, locks: Object.fromEntries(map) };
    const dir = dirname(this.filePath);
    if (dir && dir !== '.' && !existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    const tmp = `${this.filePath}.tmp`;
    writeFileSync(tmp, JSON.stringify(payload), 'utf8');
    renameSync(tmp, this.filePath);
  }

  async save(record: PriceLockRecord): Promise<void> {
    this.load().set(record.id, { ...record });
    this.persist();
  }

  async get(id: string): Promise<PriceLockRecord | null> {
    const found = this.load().get(id);
    return found ? { ...found } : null;
  }

  async consume(
    id: string,
    consumedBy: string,
    consumedAt: string
  ): Promise<{ ok: boolean; reason?: string; record?: PriceLockRecord }> {
    const map = this.load();
    const found = map.get(id);
    if (!found) return { ok: false, reason: 'not-found' };
    if (found.status === 'CONSUMED') return { ok: false, reason: 'already-consumed' };
    const updated: PriceLockRecord = { ...found, status: 'CONSUMED', consumedAt, consumedBy };
    map.set(id, updated);
    this.persist();
    return { ok: true, record: { ...updated } };
  }
}
