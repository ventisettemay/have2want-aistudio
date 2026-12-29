/**
 * Guardie di accesso, isolamento domini, validazione idempotenza e prevenzione
 * scrittura segreti/seed in Firestore per server/marketplace/ (Fase 2).
 */

import {
  INTERNAL_CORE_COLLECTIONS,
  MARKETPLACE_COLLECTIONS,
  type MarketplaceCollectionName,
  type MarketplaceFlow,
} from './types';

export const SAFE_DOC_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
export const SAFE_IDEMPOTENCY_KEY_REGEX = /^[a-zA-Z0-9:._-]{8,128}$/;
export const STELLAR_SECRET_SEED_REGEX = /\bS[A-Z2-7]{55}\b/;

/**
 * Chiavi vietate in qualsiasi documento destinato a Firestore (mai salvare seed, chiavi private
 * o credenziali in chiaro nel database applicativo).
 */
export const FORBIDDEN_SECRET_FIELD_NAMES = new Set([
  'seed',
  'seedphrase',
  'walletseed',
  'piwalletseed',
  'privatekey',
  'secretkey',
  'mnemonic',
  'passphrase',
  'apikey',
  'apisecret',
  'encryptionsalt',
]);

/**
 * Associazione rigorosa collezione -> flusso consentito.
 */
export const COLLECTION_FLOW_OWNER: Record<MarketplaceCollectionName, MarketplaceFlow> = {
  [MARKETPLACE_COLLECTIONS.externalOrders]: 'EXTERNAL',
  [MARKETPLACE_COLLECTIONS.externalRequests]: 'EXTERNAL',
  [MARKETPLACE_COLLECTIONS.piTransactions]: 'EXTERNAL',
  [MARKETPLACE_COLLECTIONS.orderEvents]: 'EXTERNAL',
  [MARKETPLACE_COLLECTIONS.exchangeTransactions]: 'EXTERNAL',
  [MARKETPLACE_COLLECTIONS.supplierTransactions]: 'EXTERNAL',
  [MARKETPLACE_COLLECTIONS.deliveries]: 'EXTERNAL',
  [MARKETPLACE_COLLECTIONS.affiliateLinks]: 'AFFILIATE',
  [MARKETPLACE_COLLECTIONS.affiliateClicks]: 'AFFILIATE',
};

const INTERNAL_COLLECTION_SET = new Set<string>(INTERNAL_CORE_COLLECTIONS);

export function isValidFirestoreDocId(id: unknown): id is string {
  return typeof id === 'string' && SAFE_DOC_ID_REGEX.test(id);
}

export function isValidIdempotencyKey(key: unknown): key is string {
  return typeof key === 'string' && SAFE_IDEMPOTENCY_KEY_REGEX.test(key.trim());
}

/**
 * Verifica isolamento rigoroso tra Core Interno, External Engine e Affiliate Engine.
 */
export function assertFlowIsolation(
  callerFlow: MarketplaceFlow,
  targetCollection: string
): { allowed: boolean; reason?: string } {
  if (callerFlow !== 'INTERNAL' && INTERNAL_COLLECTION_SET.has(targetCollection)) {
    return {
      allowed: false,
      reason: `Violazione isolamento: il flusso ${callerFlow} non può accedere alla collezione interna ${targetCollection}.`,
    };
  }

  const owner = COLLECTION_FLOW_OWNER[targetCollection as MarketplaceCollectionName];
  if (!owner) {
    return {
      allowed: false,
      reason: `Collezione non autorizzata per il flusso ${callerFlow}: ${targetCollection}.`,
    };
  }

  if (owner !== callerFlow) {
    return {
      allowed: false,
      reason: `Violazione isolamento: il flusso ${callerFlow} non può accedere a ${targetCollection} (riservata a ${owner}).`,
    };
  }

  return { allowed: true };
}

/**
 * Scansiona ricorsivamente un payload per impedire il salvataggio accidentale o malevolo
 * di seed phrase, chiavi private Stellar/Pi (`S...` 56 caratteri) o API secret in Firestore.
 */
export function findForbiddenSecretInPayload(
  value: unknown,
  pathPrefix = ''
): string | null {
  if (typeof value === 'string') {
    if (STELLAR_SECRET_SEED_REGEX.test(value)) {
      return `Rilevata possibile chiave segreta Stellar/Pi (S...) in ${pathPrefix || 'root'}`;
    }
    if (value.includes('BEGIN PRIVATE KEY')) {
      return `Rilevata chiave privata PEM in ${pathPrefix || 'root'}`;
    }
    return null;
  }

  if (!value || typeof value !== 'object') {
    return null;
  }

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const found = findForbiddenSecretInPayload(value[i], `${pathPrefix}[${i}]`);
      if (found) return found;
    }
    return null;
  }

  for (const [rawKey, nested] of Object.entries(value as Record<string, unknown>)) {
    const normalized = rawKey.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (FORBIDDEN_SECRET_FIELD_NAMES.has(normalized)) {
      return `Campo segreto vietato in Firestore: ${pathPrefix ? `${pathPrefix}.` : ''}${rawKey}`;
    }
    const found = findForbiddenSecretInPayload(
      nested,
      pathPrefix ? `${pathPrefix}.${rawKey}` : rawKey
    );
    if (found) return found;
  }

  return null;
}

/**
 * Riconosce e rifiuta campi di conferma pagamento dichiarati dal client (anti-spoofing).
 */
export function hasForbiddenClientPaymentClaim(payload: unknown): boolean {
  if (!payload || typeof payload !== 'object') return false;
  const rec = payload as Record<string, unknown>;
  const forbiddenClaims = [
    'manualTxId',
    'screenshot',
    'receiptImage',
    'status',
    'verified',
    'paymentConfirmed',
    'amountPi',
    'amountStroops',
    'role',
    'isAdmin',
  ];
  return forbiddenClaims.some((key) => Object.prototype.hasOwnProperty.call(rec, key));
}

/**
 * Verifica privilegi admin esclusivamente da claim server-side (mai da body o header custom non verificati).
 */
export function hasVerifiedAdminClaim(
  env: { MARKETPLACE_ADMIN_UIDS?: string; MARKETPLACE_ADMIN_EMAILS?: string } | undefined,
  identity: { uid?: string; email?: string; isAdminClaim?: boolean } | null | undefined
): boolean {
  if (!identity || typeof identity.uid !== 'string' || !identity.uid.trim()) {
    return false;
  }
  if (identity.isAdminClaim === true) {
    return true;
  }
  const allowUids = String(env?.MARKETPLACE_ADMIN_UIDS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (allowUids.includes(identity.uid.trim())) {
    return true;
  }
  const allowEmails = String(env?.MARKETPLACE_ADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (identity.email && allowEmails.includes(identity.email.trim().toLowerCase())) {
    return true;
  }
  return false;
}
