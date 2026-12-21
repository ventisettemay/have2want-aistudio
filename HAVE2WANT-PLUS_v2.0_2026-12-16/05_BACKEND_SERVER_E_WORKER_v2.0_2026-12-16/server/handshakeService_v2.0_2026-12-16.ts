// Handshake service shared by Express and Cloudflare Worker.
// Uses Upstash Redis when configured for durable state, otherwise a per-isolate
// in-memory map. Authentication is resolved from the same headers used by the
// rest of the app; no client-supplied participant id is trusted on confirm.

export type HandshakeStatus = 'pending' | 'confirmed' | 'cancelled' | 'expired';

export interface HandshakeRecord {
  id: string;
  listingId: string;
  fromUserId: string;
  toUserId: string;
  message: string;
  status: HandshakeStatus;
  createdAt: number;
  updatedAt: number;
  confirmedAt?: number;
  pinHash?: string;
}

export type PublicHandshakeRecord = Omit<HandshakeRecord, 'pinHash'>;

export interface HandshakeEnv {
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
}

const MEMORY = new Map<string, HandshakeRecord>();
const PENDING = new Map<string, string>();
const TTL_SECONDS = 60 * 60 * 24 * 30;

function randomId(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return `hs_${uuid}`;
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  return `hs_${Date.now()}_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

async function hashPin(pin: string): Promise<string> {
  const bytes = new TextEncoder().encode(pin.trim());
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function sanitizeHandshake(record: HandshakeRecord): PublicHandshakeRecord {
  const { pinHash: _omitted, ...publicRecord } = record;
  return publicRecord;
}

function pendingKey(listingId: string, fromUserId: string, toUserId: string): string {
  return `h2w:handshake:pending:${listingId}:${fromUserId}:${toUserId}`;
}

function recordKey(id: string): string {
  return `h2w:handshake:${id}`;
}

function hasRedis(env: HandshakeEnv): boolean {
  return Boolean(env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN);
}

async function redisCommand(
  env: HandshakeEnv,
  args: Array<string | number>,
  fetchImpl: typeof fetch
): Promise<any | null> {
  if (!hasRedis(env)) return null;
  try {
    const response = await fetchImpl(env.UPSTASH_REDIS_REST_URL as string, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.UPSTASH_REDIS_REST_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args),
      redirect: 'manual',
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

async function loadRecord(
  env: HandshakeEnv,
  id: string,
  fetchImpl: typeof fetch
): Promise<HandshakeRecord | null> {
  const memory = MEMORY.get(id);
  if (memory) return memory;

  const result = await redisCommand(env, ['GET', recordKey(id)], fetchImpl);
  const raw = result?.result;
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const parsed = JSON.parse(raw) as HandshakeRecord;
    MEMORY.set(id, parsed);
    return parsed;
  } catch {
    return null;
  }
}

async function saveRecord(
  env: HandshakeEnv,
  record: HandshakeRecord,
  fetchImpl: typeof fetch
): Promise<void> {
  MEMORY.set(record.id, record);
  await redisCommand(
    env,
    ['SET', recordKey(record.id), JSON.stringify(record), 'EX', TTL_SECONDS],
    fetchImpl
  );
}

export function resolveUserIdFromHeaders(
  headers: Headers | Record<string, string | string[] | undefined>
): string | null {
  const get = (name: string): string => {
    if (headers instanceof Headers) return headers.get(name) || '';
    const value = headers[name] ?? headers[name.toLowerCase()];
    if (Array.isArray(value)) return value[0] || '';
    return typeof value === 'string' ? value : '';
  };

  const explicit = get('x-user-id').trim();
  if (explicit) return explicit;

  const authorization = get('authorization').trim();
  if (authorization.toLowerCase().startsWith('bearer ')) {
    const token = authorization.slice(7).trim();
    if (token) return `pi_${token.slice(0, 24)}`;
  }

  const firebaseToken = get('x-firebase-token').trim();
  if (firebaseToken) return `firebase_${firebaseToken.slice(0, 24)}`;

  const piToken = get('x-pi-token').trim();
  if (piToken) return `pi_${piToken.slice(0, 24)}`;

  return null;
}

export async function createHandshake(
  env: HandshakeEnv,
  input: {
    listingId: string;
    fromUserId: string;
    toUserId: string;
    message?: string;
    pin?: string;
  },
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<{ status: number; record?: PublicHandshakeRecord; duplicate?: boolean; error?: string }> {
  const listingId = String(input.listingId || '').trim();
  const fromUserId = String(input.fromUserId || '').trim();
  const toUserId = String(input.toUserId || '').trim();
  const rawPin = typeof input.pin === 'string' ? input.pin.trim() : '';

  if (!listingId || !fromUserId || !toUserId) {
    return { status: 400, error: 'listingId, fromUserId e toUserId sono obbligatori.' };
  }
  if (fromUserId === toUserId) {
    return { status: 400, error: 'Non puoi avviare una stretta di mano con te stesso.' };
  }

  const key = pendingKey(listingId, fromUserId, toUserId);
  const existingId = PENDING.get(key);
  if (existingId) {
    const existing = await loadRecord(env, existingId, fetchImpl);
    if (existing && existing.status === 'pending') {
      return { status: 200, record: sanitizeHandshake(existing), duplicate: true };
    }
  }

  const now = Date.now();
  const record: HandshakeRecord = {
    id: randomId(),
    listingId,
    fromUserId,
    toUserId,
    message: String(input.message || '').slice(0, 1000),
    status: 'pending',
    createdAt: now,
    updatedAt: now,
    ...(rawPin ? { pinHash: await hashPin(rawPin) } : {}),
  };

  await saveRecord(env, record, fetchImpl);
  PENDING.set(key, record.id);
  await redisCommand(
    env,
    ['SET', key, record.id, 'EX', TTL_SECONDS],
    fetchImpl
  );

  return { status: 201, record: sanitizeHandshake(record) };
}

export async function confirmHandshake(
  env: HandshakeEnv,
  input: { handshakeId: string; userId: string; pinCode?: string },
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<{ status: number; record?: PublicHandshakeRecord; error?: string }> {
  const handshakeId = String(input.handshakeId || '').trim();
  const userId = String(input.userId || '').trim();
  const pinCode = typeof input.pinCode === 'string' ? input.pinCode.trim() : '';
  if (!handshakeId || !userId) {
    return { status: 400, error: 'handshakeId e userId sono obbligatori.' };
  }

  const record = await loadRecord(env, handshakeId, fetchImpl);
  if (!record) return { status: 404, error: "Punto d'incontro non trovato." };
  if (record.toUserId !== userId) {
    return { status: 403, error: "Solo il destinatario può confermare il punto d'incontro." };
  }
  if (record.status !== 'pending') {
    return { status: 409, error: `Punto d'incontro già ${record.status}.` };
  }
  if (record.pinHash) {
    if (!pinCode) {
      return { status: 400, error: 'Codice PIN stretta di mano mancante.' };
    }
    const suppliedHash = await hashPin(pinCode);
    if (!timingSafeHexEqual(record.pinHash, suppliedHash)) {
      return { status: 400, error: 'Codice PIN stretta di mano non valido.' };
    }
  }

  const updated: HandshakeRecord = {
    ...record,
    status: 'confirmed',
    confirmedAt: Date.now(),
    updatedAt: Date.now(),
  };
  await saveRecord(env, updated, fetchImpl);
  PENDING.delete(pendingKey(record.listingId, record.fromUserId, record.toUserId));

  return { status: 200, record: sanitizeHandshake(updated) };
}

export function resetHandshakesForTests(): void {
  MEMORY.clear();
  PENDING.clear();
}
