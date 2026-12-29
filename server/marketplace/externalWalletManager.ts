/**
 * External Wallet Manager (Fase 3 — solo collegamento a wallet esistente).
 *
 * REQUISITI VINCOLANTI:
 *  - Nessuna creazione/generazione di wallet o coppie di chiavi nell'app.
 *  - Nessuna seed phrase o chiave privata nel frontend, in Firestore, nel DB o nei normali file .env.
 *  - Gestisce esclusivamente il collegamento in lettura/ricezione verso la chiave pubblica
 *    (`PI_EXT_WALLET_PUBLIC_KEY`, formato Stellar/Pi `G...` a 56 caratteri) gestita esternamente.
 *  - Verifica che l'indirizzo esterno sia distinto dal wallet interno del Pi SDK (`GC4QNJ...`)
 *    e dall'eventuale wallet A2U (`PI_WALLET_PUBLIC_KEY`).
 *  - Qualsiasi spesa o rimborso avviene fuori dall'app (manualmente o tramite servizio di firma
 *    esterno isolato e autorizzato). Mai tramite Pi A2U.
 */

import crypto from 'node:crypto';
import { decodeStellarStrKey, getPiHorizonUrl } from '../piA2uService';

export const INTERNAL_PI_SDK_WALLET_ADDRESS =
  'GC4QNJHVWYXOJ5ZO3SDCCAITO7IE6VM22CKPPGQJL737AOWUTVLJQE7X';

export const MAX_STELLAR_MEMO_TEXT_LENGTH = 28;
export const STROOPS_PER_PI = 10_000_000;

export type ExternalWalletNetwork = 'testnet' | 'mainnet';

export interface ExternalWalletEnv {
  PI_EXT_WALLET_PUBLIC_KEY?: string;
  PI_EXT_WALLET_NETWORK?: string;
  PI_WALLET_PUBLIC_KEY?: string;
  VITE_PI_SANDBOX?: string;
}

export type ExternalWalletValidationErrorCode =
  | 'NOT_CONFIGURED'
  | 'SECRET_KEY_FORBIDDEN'
  | 'INVALID_STRKEY'
  | 'SAME_AS_INTERNAL_SDK_WALLET'
  | 'SAME_AS_A2U_WALLET';

export type ExternalWalletValidationResult =
  | {
      ok: true;
      publicKey: string;
      maskedAddress: string;
      network: ExternalWalletNetwork;
      horizonUrl: string;
      separatedFromInternalSdk: true;
      separatedFromA2uWallet: true;
    }
  | {
      ok: false;
      code: ExternalWalletValidationErrorCode;
      error: string;
      network: ExternalWalletNetwork;
      horizonUrl: string;
      separatedFromInternalSdk: boolean;
      separatedFromA2uWallet: boolean;
    };

export interface ExternalWalletSummary {
  configured: boolean;
  valid: boolean;
  code: 'OK' | ExternalWalletValidationErrorCode;
  maskedAddress: string | null;
  network: ExternalWalletNetwork;
  horizonUrl: string;
  separatedFromInternalSdk: boolean;
  separatedFromA2uWallet: boolean;
  spendingControl: 'external_only_no_keys_stored';
  walletCreatedByApp: false;
  a2uAllowed: false;
  error?: string;
}

export interface ExternalPaymentInstructions {
  orderId: string;
  destinationAddress: string;
  amountPi: number;
  amountStroops: string;
  memoCode: string;
  network: ExternalWalletNetwork;
  horizonUrl: string;
  mode: 'receive_only';
  spendingControl: 'external_only_no_keys_stored';
  a2uAllowed: false;
  expiresAt?: string;
}

export interface HorizonReachabilityResult {
  configured: boolean;
  valid: boolean;
  reachable: boolean;
  accountExists: boolean;
  httpStatus: number | null;
  network: ExternalWalletNetwork;
  horizonUrl: string;
  maskedAddress: string | null;
  separatedFromInternalSdk: boolean;
  separatedFromA2uWallet: boolean;
  spendingControl: 'external_only_no_keys_stored';
  a2uAllowed: false;
  error?: string;
}

export type ReadOnlyFetchLike = (
  url: string,
  init?: { method?: string; redirect?: RequestRedirect; signal?: AbortSignal }
) => Promise<{
  ok: boolean;
  status: number;
}>;

/**
 * Risoluzione conservativa della rete del wallet esterno:
 * attiva 'mainnet' SOLO quando PI_EXT_WALLET_NETWORK="mainnet" è impostato esplicitamente.
 * In tutti gli altri casi resta su 'testnet'.
 */
export function resolveExternalWalletNetwork(env: ExternalWalletEnv = {}): ExternalWalletNetwork {
  const explicit = typeof env.PI_EXT_WALLET_NETWORK === 'string'
    ? env.PI_EXT_WALLET_NETWORK.trim().toLowerCase()
    : '';
  if (explicit === 'mainnet') return 'mainnet';
  return 'testnet';
}

export function maskPublicWalletAddress(publicKey: string): string {
  const clean = publicKey.trim();
  if (clean.length < 12) return 'G***';
  return `${clean.slice(0, 6)}...${clean.slice(-4)}`;
}

/**
 * Valida la chiave pubblica del wallet esterno collegato (solo indirizzo G...).
 * Rifiuta immediatamente chiavi segrete S... senza mai riportarle nei messaggi di errore.
 */
export function validateExternalWalletPublicKey(
  rawPublicKey: unknown,
  env: ExternalWalletEnv = {}
): ExternalWalletValidationResult {
  const network = resolveExternalWalletNetwork(env);
  const horizonUrl = getPiHorizonUrl(network === 'testnet');
  const raw = typeof rawPublicKey === 'string' ? rawPublicKey.trim() : '';

  if (!raw) {
    return {
      ok: false,
      code: 'NOT_CONFIGURED',
      error: 'PI_EXT_WALLET_PUBLIC_KEY non configurata sul server.',
      network,
      horizonUrl,
      separatedFromInternalSdk: true,
      separatedFromA2uWallet: true,
    };
  }

  // Blocco esplicito di eventuali seed/chiavi private S... senza mai esporne il valore
  if (raw.toUpperCase().startsWith('S')) {
    return {
      ok: false,
      code: 'SECRET_KEY_FORBIDDEN',
      error:
        'Chiave segreta rifiutata: in PI_EXT_WALLET_PUBLIC_KEY è ammessa esclusivamente la chiave pubblica G... (nessuna seed o chiave privata consentita).',
      network,
      horizonUrl,
      separatedFromInternalSdk: false,
      separatedFromA2uWallet: false,
    };
  }

  try {
    decodeStellarStrKey(raw, 'public');
  } catch (err: any) {
    return {
      ok: false,
      code: 'INVALID_STRKEY',
      error: err?.message || 'Indirizzo pubblico Pi/Stellar G... non valido o checksum CRC16 errato.',
      network,
      horizonUrl,
      separatedFromInternalSdk: false,
      separatedFromA2uWallet: false,
    };
  }

  if (raw === INTERNAL_PI_SDK_WALLET_ADDRESS) {
    return {
      ok: false,
      code: 'SAME_AS_INTERNAL_SDK_WALLET',
      error:
        'Violazione separazione wallet: PI_EXT_WALLET_PUBLIC_KEY non può coincidere con il wallet interno del Pi SDK.',
      network,
      horizonUrl,
      separatedFromInternalSdk: false,
      separatedFromA2uWallet: true,
    };
  }

  const a2uPub = typeof env.PI_WALLET_PUBLIC_KEY === 'string' ? env.PI_WALLET_PUBLIC_KEY.trim() : '';
  if (a2uPub && raw === a2uPub) {
    return {
      ok: false,
      code: 'SAME_AS_A2U_WALLET',
      error:
        'Violazione separazione wallet: PI_EXT_WALLET_PUBLIC_KEY non può coincidere con il wallet A2U (PI_WALLET_PUBLIC_KEY).',
      network,
      horizonUrl,
      separatedFromInternalSdk: true,
      separatedFromA2uWallet: false,
    };
  }

  return {
    ok: true,
    publicKey: raw,
    maskedAddress: maskPublicWalletAddress(raw),
    network,
    horizonUrl,
    separatedFromInternalSdk: true,
    separatedFromA2uWallet: true,
  };
}

/**
 * Riepilogo sincrono e sicuro dello stato di collegamento (nessuna chiamata di rete, nessuna chiave privata).
 */
export function getExternalWalletSummary(env: ExternalWalletEnv = {}): ExternalWalletSummary {
  const result = validateExternalWalletPublicKey(env.PI_EXT_WALLET_PUBLIC_KEY, env);
  if (result.ok === false && 'error' in result) {
    return {
      configured: result.code !== 'NOT_CONFIGURED',
      valid: false,
      code: result.code,
      maskedAddress: null,
      network: result.network,
      horizonUrl: result.horizonUrl,
      separatedFromInternalSdk: result.separatedFromInternalSdk,
      separatedFromA2uWallet: result.separatedFromA2uWallet,
      spendingControl: 'external_only_no_keys_stored',
      walletCreatedByApp: false,
      a2uAllowed: false,
      error: result.error,
    };
  }

  return {
    configured: true,
    valid: true,
    code: 'OK',
    maskedAddress: result.maskedAddress,
    network: result.network,
    horizonUrl: result.horizonUrl,
    separatedFromInternalSdk: true,
    separatedFromA2uWallet: true,
    spendingControl: 'external_only_no_keys_stored',
    walletCreatedByApp: false,
    a2uAllowed: false,
  };
}

/**
 * Genera un codice memo ASCII univoco e deterministico per ordine (max 28 byte per Stellar/Pi MEMO_TEXT).
 */
export function generateOrderPaymentMemoCode(orderId: string): string {
  const cleanOrderId = String(orderId || '').trim();
  if (!cleanOrderId) {
    throw new Error('orderId obbligatorio per generare il memo di pagamento.');
  }
  const digest = crypto
    .createHash('sha256')
    .update(`h2w_ext_order:${cleanOrderId}`)
    .digest('hex')
    .slice(0, 20)
    .toUpperCase();
  const memo = `H2W-${digest}`;
  return memo.slice(0, MAX_STELLAR_MEMO_TEXT_LENGTH);
}

/**
 * Genera le istruzioni di sola ricezione verso il wallet esterno collegato.
 * Fail-closed se l'indirizzo pubblico esterno non è configurato o non supera i controlli StrKey/separazione.
 */
export function buildExternalPaymentInstructions(params: {
  orderId: string;
  amountPi: number;
  env: ExternalWalletEnv;
  expiresAt?: string;
}): { ok: true; instructions: ExternalPaymentInstructions } | { ok: false; code: string; error: string } {
  const walletCheck = validateExternalWalletPublicKey(
    params.env.PI_EXT_WALLET_PUBLIC_KEY,
    params.env
  );
  if (walletCheck.ok === false && 'error' in walletCheck) {
    return { ok: false, code: walletCheck.code, error: walletCheck.error };
  }

  const amountNum = Number(params.amountPi);
  if (!Number.isFinite(amountNum) || amountNum <= 0) {
    return {
      ok: false,
      code: 'INVALID_AMOUNT',
      error: 'Importo in Pi non valido: deve essere un numero positivo finito.',
    };
  }

  const stroops = Math.round(amountNum * STROOPS_PER_PI);
  if (!Number.isSafeInteger(stroops) || stroops <= 0) {
    return {
      ok: false,
      code: 'INVALID_STROOPS',
      error: 'Importo in stroops fuori dai limiti numerici sicuri.',
    };
  }

  const normalizedAmountPi = Number((stroops / STROOPS_PER_PI).toFixed(7));
  const memoCode = generateOrderPaymentMemoCode(params.orderId);

  return {
    ok: true,
    instructions: {
      orderId: params.orderId.trim(),
      destinationAddress: walletCheck.publicKey,
      amountPi: normalizedAmountPi,
      amountStroops: String(stroops),
      memoCode,
      network: walletCheck.network,
      horizonUrl: walletCheck.horizonUrl,
      mode: 'receive_only',
      spendingControl: 'external_only_no_keys_stored',
      a2uAllowed: false,
      ...(params.expiresAt ? { expiresAt: params.expiresAt } : {}),
    },
  };
}

/**
 * Verifica in sola lettura la raggiungibilità su Horizon dell'account pubblico collegato.
 * Non esegue alcuna operazione di firma, pagamento o creazione wallet.
 */
export async function verifyExternalWalletOnHorizon(params: {
  env: ExternalWalletEnv;
  fetchImpl?: ReadOnlyFetchLike;
}): Promise<HorizonReachabilityResult> {
  const walletCheck = validateExternalWalletPublicKey(
    params.env.PI_EXT_WALLET_PUBLIC_KEY,
    params.env
  );
  if (walletCheck.ok === false && 'error' in walletCheck) {
    return {
      configured: walletCheck.code !== 'NOT_CONFIGURED',
      valid: false,
      reachable: false,
      accountExists: false,
      httpStatus: null,
      network: walletCheck.network,
      horizonUrl: walletCheck.horizonUrl,
      maskedAddress: null,
      separatedFromInternalSdk: walletCheck.separatedFromInternalSdk,
      separatedFromA2uWallet: walletCheck.separatedFromA2uWallet,
      spendingControl: 'external_only_no_keys_stored',
      a2uAllowed: false,
      error: walletCheck.error,
    };
  }

  const fetchFn: ReadOnlyFetchLike =
    params.fetchImpl || (globalThis.fetch as unknown as ReadOnlyFetchLike);
  const url = `${walletCheck.horizonUrl.replace(/\/+$/, '')}/accounts/${encodeURIComponent(walletCheck.publicKey)}`;

  try {
    const res = await fetchFn(url, {
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });

    if (res.status === 404) {
      return {
        configured: true,
        valid: true,
        reachable: true,
        accountExists: false,
        httpStatus: 404,
        network: walletCheck.network,
        horizonUrl: walletCheck.horizonUrl,
        maskedAddress: walletCheck.maskedAddress,
        separatedFromInternalSdk: true,
        separatedFromA2uWallet: true,
        spendingControl: 'external_only_no_keys_stored',
        a2uAllowed: false,
        error: 'Nodo Horizon raggiungibile, ma l’account pubblico non risulta ancora attivato on-chain.',
      };
    }

    if (!res.ok) {
      return {
        configured: true,
        valid: true,
        reachable: false,
        accountExists: false,
        httpStatus: res.status,
        network: walletCheck.network,
        horizonUrl: walletCheck.horizonUrl,
        maskedAddress: walletCheck.maskedAddress,
        separatedFromInternalSdk: true,
        separatedFromA2uWallet: true,
        spendingControl: 'external_only_no_keys_stored',
        a2uAllowed: false,
        error: `Risposta Horizon non valida (HTTP ${res.status}).`,
      };
    }

    return {
      configured: true,
      valid: true,
      reachable: true,
      accountExists: true,
      httpStatus: res.status,
      network: walletCheck.network,
      horizonUrl: walletCheck.horizonUrl,
      maskedAddress: walletCheck.maskedAddress,
      separatedFromInternalSdk: true,
      separatedFromA2uWallet: true,
      spendingControl: 'external_only_no_keys_stored',
      a2uAllowed: false,
    };
  } catch (err: any) {
    return {
      configured: true,
      valid: true,
      reachable: false,
      accountExists: false,
      httpStatus: null,
      network: walletCheck.network,
      horizonUrl: walletCheck.horizonUrl,
      maskedAddress: walletCheck.maskedAddress,
      separatedFromInternalSdk: true,
      separatedFromA2uWallet: true,
      spendingControl: 'external_only_no_keys_stored',
      a2uAllowed: false,
      error: err?.message || 'Errore di rete durante la verifica read-only su Horizon.',
    };
  }
}
