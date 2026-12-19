// Distinzione tra dati dimostrativi e dati reali.
// Regola: un flag booleano dichiarato nei dati seed non è una prova.
// Un'identità è verificata solo se esiste una prova reale datata (kycVerifiedAt)
// e il record è marcato come reale.

export type DataOrigin = 'demo' | 'real';

export const DEMO_LABEL = 'Dato dimostrativo';
export const KYC_UNVERIFIED_LABEL = 'Identità non verificata';
export const KYC_VERIFIED_LABEL = 'Identità verificata su Pi';

export function resolveDataOrigin(record: Record<string, any> | null | undefined): DataOrigin {
  if (!record) return 'demo';
  if (record.dataOrigin === 'real') return 'real';
  if (record.dataOrigin === 'demo') return 'demo';
  if (record.isDemo === true) return 'demo';
  if (record.originType === 'REAL_P2P') return 'real';
  return 'demo';
}

export function isDemoRecord(record: Record<string, any> | null | undefined): boolean {
  return resolveDataOrigin(record) === 'demo';
}

export interface KycStatus {
  verified: boolean;
  origin: DataOrigin;
  label: string;
  reason: string;
}

function hasRealProof(record: Record<string, any> | null | undefined): boolean {
  const raw = record?.kycVerifiedAt;
  if (typeof raw !== 'string' || !raw.trim()) return false;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) && parsed > 0;
}

export function getKycStatus(record: Record<string, any> | null | undefined): KycStatus {
  const origin = resolveDataOrigin(record);

  if (origin === 'demo') {
    return {
      verified: false,
      origin,
      label: DEMO_LABEL,
      reason: 'Record dimostrativo: la verifica KYC non è reale.',
    };
  }

  if (!hasRealProof(record)) {
    const declared = Boolean(record?.isKYCVerified || record?.verifiedKYC);
    return {
      verified: false,
      origin,
      label: KYC_UNVERIFIED_LABEL,
      reason: declared
        ? 'Verifica dichiarata nei dati ma priva di prova Pi registrata.'
        : 'Nessuna verifica Pi registrata per questo utente.',
    };
  }

  return {
    verified: true,
    origin,
    label: KYC_VERIFIED_LABEL,
    reason: `Verifica registrata il ${String(record?.kycVerifiedAt).slice(0, 10)}.`,
  };
}

export function canDisplayAsVerified(record: Record<string, any> | null | undefined): boolean {
  return getKycStatus(record).verified;
}
