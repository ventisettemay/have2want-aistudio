/**
 * Confine architetturale del Core Interno (Pi SDK) — Fase 2.
 * Non modifica né riscrive alcuna logica di `/api/pi/*`, `resolvePiSandboxMode()` o `piSdkService.ts`.
 * Espone solo descrittori di stato e vincoli di separazione finanziaria.
 */

import { isZeroRewardMode } from '../zeroRewardPolicy';
import { INTERNAL_CORE_COLLECTIONS } from './types';

export interface InternalCoreStatus {
  flow: 'INTERNAL';
  engine: 'PI_SDK_CORE';
  zeroRewardMode: boolean;
  commercialSupplierPayoutAllowed: false;
  collections: readonly string[];
  serverPiApiConfigured: boolean;
}

export function getInternalCoreStatus(env: {
  PI_API_KEY?: string;
  ZERO_REWARD_MODE?: string;
}): InternalCoreStatus {
  return {
    flow: 'INTERNAL',
    engine: 'PI_SDK_CORE',
    zeroRewardMode: isZeroRewardMode(env),
    commercialSupplierPayoutAllowed: false,
    collections: INTERNAL_CORE_COLLECTIONS,
    serverPiApiConfigured: Boolean(env.PI_API_KEY && env.PI_API_KEY.trim().length > 0),
  };
}
