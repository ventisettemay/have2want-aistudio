/**
 * Policy server-side Zero-Reward (Fase 1 — Consolidamento sicurezza).
 *
 * Controllata ESCLUSIVAMENTE lato server (mai modificabile da body, query o header client).
 * Attiva di default (true): impedisce accrediti economici agli utenti, payout reward A2U
 * e qualsiasi uso di A2U per pagare fornitori commerciali.
 */

export const ZERO_REWARD_DEFAULT = true;

export const ZERO_REWARD_BLOCK_REASON =
  'Modalità Zero-Reward attiva lato server: accrediti economici e payout reward sono disabilitati.';

export const A2U_COMMERCIAL_SUPPLIER_BLOCK_REASON =
  'Operazione vietata: il flusso Pi A2U non può essere utilizzato per pagare fornitori commerciali.';

export interface ZeroRewardEnv {
  ZERO_REWARD_MODE?: string;
}

/**
 * Ritorna true (blocco attivo) di default.
 * Solo un operatore server che imposta esplicitamente ZERO_REWARD_MODE="false" nell'ambiente
 * server (es. test unitari legacy isolati) può disattivare temporaneamente il blocco.
 */
export function isZeroRewardMode(env: ZeroRewardEnv | undefined = typeof process !== 'undefined' ? process.env : undefined): boolean {
  const raw = env && typeof env === 'object' ? env.ZERO_REWARD_MODE : undefined;
  if (typeof raw !== 'string') return ZERO_REWARD_DEFAULT;
  return raw.trim().toLowerCase() !== 'false';
}

const COMMERCIAL_SUPPLIER_KEYWORDS = [
  'supplier',
  'fornitor',
  'vendor',
  'wholesale',
  'gift_card',
  'giftcard',
  'reloadly',
  'bitrefill',
  'uquid',
  'external_order',
  'ordine_esterno',
  'commercial_payout',
];

/**
 * Rileva tentativi espliciti di utilizzare il canale A2U per pagamenti commerciali a fornitori.
 * Restituisce true se il payload va bloccato indipendentemente dal flag Zero-Reward.
 */
export function isCommercialSupplierA2uAttempt(payload: unknown): boolean {
  if (!payload || typeof payload !== 'object') return false;
  const record = payload as Record<string, unknown>;
  const purposeFields = [
    record['purpose'],
    record['type'],
    record['flow'],
    record['category'],
    record['memo'],
    record['recipientType'],
    record['description'],
  ];
  const combined = purposeFields
    .filter((v): v is string => typeof v === 'string')
    .join(' ')
    .toLowerCase();

  if (COMMERCIAL_SUPPLIER_KEYWORDS.some((kw) => combined.includes(kw))) {
    return true;
  }

  const metadata = record['metadata'];
  if (metadata && typeof metadata === 'object') {
    const metaRec = metadata as Record<string, unknown>;
    if (metaRec['supplierId'] || metaRec['externalOrderId'] || metaRec['flow'] === 'EXTERNAL') {
      return true;
    }
  }

  return false;
}
