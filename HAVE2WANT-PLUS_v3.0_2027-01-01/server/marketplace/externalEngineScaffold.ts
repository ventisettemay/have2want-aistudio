/**
 * Infrastruttura e stato External Engine (Fasi 2–7).
 * NON genera wallet fittizi, NON firma transazioni Mainnet.
 * Ogni integrazione reale è fail-closed se le variabili env richieste mancano.
 */

import { hasForbiddenClientPaymentClaim, isValidFirestoreDocId, isValidIdempotencyKey } from './accessGuard';
import {
  getExternalWalletSummary,
  type ExternalWalletEnv,
  type ExternalWalletSummary,
} from './externalWalletManager';
import {
  getBlockchainMonitorStatus,
  type BlockchainMonitorStatus,
  type PiMonitorEnv,
} from './piBlockchainMonitor';
import {
  getExchangeConnectorStatus,
  type ExchangeConnectorEnv,
  type ExchangeConnectorStatus,
} from './exchangeConnector';
import {
  getSupplierConnectorStatus,
  type SupplierConnectorEnv,
  type SupplierConnectorStatus,
} from './supplierConnector';
import {
  getAdminNotifierStatus,
  type AdminNotifierEnv,
  type AdminNotifierStatus,
} from './adminNotifier';
import {
  getDeliveryManagerStatus,
  type DeliveryManagerEnv,
  type DeliveryManagerStatus,
} from './deliveryManager';
import {
  getNotificationServiceStatus,
  type NotificationServiceEnv,
  type NotificationServiceStatus,
} from './notificationService';
import { isMarketplaceFirestoreConfigured, type MarketplaceDbEnv } from './firestoreSchema';
import {
  EXTERNAL_ORDER_STATES,
  EXTERNAL_PRODUCT_CATEGORIES,
  INSTANT_DIGITAL_CATEGORIES,
  MARKETPLACE_COLLECTIONS,
} from './types';

export interface ExternalEngineStatus {
  flow: 'EXTERNAL';
  phase: 'PHASE_7_DELIVERY_NOTIFICATIONS_READY';
  firestoreConfigured: boolean;
  collections: readonly string[];
  orderStates: readonly string[];
  supportedCategories: readonly string[];
  instantDigitalCategories: readonly string[];
  walletLink: ExternalWalletSummary;
  blockchainMonitor: BlockchainMonitorStatus;
  exchangeConnector: ExchangeConnectorStatus;
  supplierConnector: SupplierConnectorStatus;
  adminNotifier: AdminNotifierStatus;
  deliveryManager: DeliveryManagerStatus;
  notificationService: NotificationServiceStatus;
  capabilities: {
    externalWalletConfigured: boolean;
    blockchainMonitorActive: boolean;
    orderManagerReady: boolean;
    exchangeConnectorActive: boolean;
    supplierConnectorActive: boolean;
    automaticDeliveryActive: boolean;
  };
  a2uAllowedForSuppliers: false;
  manualTxIdConfirmationAllowed: false;
}

export function getExternalEngineStatus(
  env: MarketplaceDbEnv &
    ExternalWalletEnv &
    PiMonitorEnv &
    ExchangeConnectorEnv &
    SupplierConnectorEnv &
    AdminNotifierEnv &
    DeliveryManagerEnv &
    NotificationServiceEnv
): ExternalEngineStatus {
  const walletLink = getExternalWalletSummary(env);
  const blockchainMonitor = getBlockchainMonitorStatus(env);
  const exchangeConnector = getExchangeConnectorStatus(env);
  const supplierConnector = getSupplierConnectorStatus(env);
  const adminNotifier = getAdminNotifierStatus(env);
  const deliveryManager = getDeliveryManagerStatus(env);
  const notificationService = getNotificationServiceStatus(env);
  return {
    flow: 'EXTERNAL',
    phase: 'PHASE_7_DELIVERY_NOTIFICATIONS_READY',
    firestoreConfigured: isMarketplaceFirestoreConfigured(env),
    collections: [
      MARKETPLACE_COLLECTIONS.externalOrders,
      MARKETPLACE_COLLECTIONS.externalRequests,
      MARKETPLACE_COLLECTIONS.piTransactions,
      MARKETPLACE_COLLECTIONS.orderEvents,
      MARKETPLACE_COLLECTIONS.exchangeTransactions,
      MARKETPLACE_COLLECTIONS.supplierTransactions,
      MARKETPLACE_COLLECTIONS.deliveries,
    ],
    orderStates: EXTERNAL_ORDER_STATES,
    supportedCategories: EXTERNAL_PRODUCT_CATEGORIES,
    instantDigitalCategories: INSTANT_DIGITAL_CATEGORIES,
    walletLink,
    blockchainMonitor,
    exchangeConnector,
    supplierConnector,
    adminNotifier,
    deliveryManager,
    notificationService,
    capabilities: {
      externalWalletConfigured: walletLink.valid,
      blockchainMonitorActive: blockchainMonitor.ready,
      orderManagerReady: walletLink.valid && isMarketplaceFirestoreConfigured(env),
      exchangeConnectorActive: exchangeConnector.apiConfigured,
      supplierConnectorActive: supplierConnector.apiConfigured,
      automaticDeliveryActive: deliveryManager.configured,
    },
    a2uAllowedForSuppliers: false,
    manualTxIdConfirmationAllowed: false,
  };
}

/**
 * Validazione preliminare del contratto di creazione ordine esterno (usata da Phase 5).
 * Rifiuta categoricamente qualsiasi tentativo del client di imporre `status`, `amountPi`,
 * `manualTxId`, `screenshot` o `verified`.
 */
export function validateExternalOrderIntentPayload(payload: unknown):
  | { ok: true; productId: string; idempotencyKey: string }
  | { ok: false; status: number; error: string } {
  if (!payload || typeof payload !== 'object') {
    return { ok: false, status: 400, error: 'Payload ordine non valido.' };
  }
  if (hasForbiddenClientPaymentClaim(payload)) {
    return {
      ok: false,
      status: 400,
      error:
        'Campi non consentiti dal client (stato, importo, manualTxId, screenshot o conferma manuale sono vietati).',
    };
  }
  const rec = payload as Record<string, unknown>;
  const productId = typeof rec.productId === 'string' ? rec.productId.trim() : '';
  const idempotencyKey = typeof rec.idempotencyKey === 'string' ? rec.idempotencyKey.trim() : '';

  if (!isValidFirestoreDocId(productId)) {
    return { ok: false, status: 400, error: 'productId mancante o non valido.' };
  }
  if (!isValidIdempotencyKey(idempotencyKey)) {
    return { ok: false, status: 400, error: 'idempotencyKey mancante o non valida (min 8 caratteri).' };
  }

  return { ok: true, productId, idempotencyKey };
}
