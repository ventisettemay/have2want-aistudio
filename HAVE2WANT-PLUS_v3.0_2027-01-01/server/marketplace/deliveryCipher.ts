/**
 * Cifratura / Decifratura AES-256-GCM per codici di consegna digitali (Fase 5).
 *
 * VINCOLI DI SICUREZZA:
 *  - Chiave letta ESCLUSIVAMENTE tramite `env` passato da `getServerEnv()` (fail-closed 503 se assente/invalida).
 *  - Nessuna chiave generata o salvata in chiaro su Firestore/DB/frontend.
 *  - IV casuale a 12 byte (24 caratteri hex) per ogni singolo codice e authTag a 16 byte (32 caratteri hex).
 */

import crypto from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const ENCRYPTION_KEY_HEX_REGEX = /^[0-9a-fA-F]{64}$/;
const IV_HEX_REGEX = /^[0-9a-fA-F]{24}$/; // 12 byte
const AUTH_TAG_HEX_REGEX = /^[0-9a-fA-F]{32}$/; // 16 byte
const CIPHERTEXT_HEX_REGEX = /^(?:[0-9a-fA-F]{2})+$/;

export interface DeliveryCipherEnv {
  DELIVERY_CODE_ENCRYPTION_KEY?: string;
}

export class DeliveryCipherError extends Error {
  status: number;
  code: string;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'DeliveryCipherError';
    this.code = code;
    this.status = status;
  }
}

export function isDeliveryCipherConfigured(env: DeliveryCipherEnv = {}): boolean {
  const hexKey = typeof env.DELIVERY_CODE_ENCRYPTION_KEY === 'string'
    ? env.DELIVERY_CODE_ENCRYPTION_KEY.trim()
    : '';
  return ENCRYPTION_KEY_HEX_REGEX.test(hexKey);
}

function getDeliveryEncryptionKey(env: DeliveryCipherEnv = {}): Buffer {
  const hexKey = typeof env.DELIVERY_CODE_ENCRYPTION_KEY === 'string'
    ? env.DELIVERY_CODE_ENCRYPTION_KEY.trim()
    : '';
  if (!ENCRYPTION_KEY_HEX_REGEX.test(hexKey)) {
    throw new DeliveryCipherError(
      'DELIVERY_CODE_ENCRYPTION_KEY mancante o non valida (richiesti 64 caratteri esadecimali / 32 byte).',
      'DELIVERY_ENCRYPTION_NOT_CONFIGURED',
      503
    );
  }
  return Buffer.from(hexKey, 'hex');
}

export function encryptDeliveryCode(plainCode: string, env: DeliveryCipherEnv = {}): string {
  const normalized = typeof plainCode === 'string' ? plainCode.trim() : '';
  if (!normalized || normalized.length > 512) {
    throw new DeliveryCipherError(
      'Codice consegna non valido (richiesti 1..512 caratteri).',
      'INVALID_DELIVERY_CODE',
      400
    );
  }

  const key = getDeliveryEncryptionKey(env);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(normalized, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptDeliveryCode(encryptedPayload: string, env: DeliveryCipherEnv = {}): string {
  const key = getDeliveryEncryptionKey(env);
  if (typeof encryptedPayload !== 'string' || !encryptedPayload.trim()) {
    throw new DeliveryCipherError(
      'Payload cifrato mancante.',
      'INVALID_ENCRYPTED_PAYLOAD',
      500
    );
  }

  const parts = encryptedPayload.trim().split(':');
  if (parts.length !== 3) {
    throw new DeliveryCipherError(
      'Formato payload cifrato non valido (attesi iv:authTag:ciphertext).',
      'INVALID_ENCRYPTED_PAYLOAD_FORMAT',
      500
    );
  }

  const [ivHex, tagHex, dataHex] = parts;
  if (!IV_HEX_REGEX.test(ivHex)) {
    throw new DeliveryCipherError(
      'IV non valido: attesi esattamente 12 byte (24 caratteri hex).',
      'INVALID_ENCRYPTED_IV',
      500
    );
  }
  if (!AUTH_TAG_HEX_REGEX.test(tagHex)) {
    throw new DeliveryCipherError(
      'authTag GCM non valido: attesi esattamente 16 byte (32 caratteri hex).',
      'INVALID_ENCRYPTED_AUTH_TAG',
      500
    );
  }
  if (!CIPHERTEXT_HEX_REGEX.test(dataHex)) {
    throw new DeliveryCipherError(
      'Ciphertext non valido.',
      'INVALID_ENCRYPTED_DATA',
      500
    );
  }

  try {
    const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    throw new DeliveryCipherError(
      'Decifratura codice consegna fallita: autenticazione GCM non valida.',
      'DECRYPTION_AUTH_FAILED',
      500
    );
  }
}
