-- HAVE2WANT PLUS - PRICE_LOCKED persistente (Cloudflare D1)
-- Il consumo e' atomico: UPDATE ... WHERE status = 'PRICE_LOCKED'.
CREATE TABLE IF NOT EXISTS price_locks (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  consumed_by TEXT
);

CREATE INDEX IF NOT EXISTS idx_price_locks_status ON price_locks (status);
CREATE INDEX IF NOT EXISTS idx_price_locks_expires_at ON price_locks (expires_at);
