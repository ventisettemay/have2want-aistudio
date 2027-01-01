/**
 * Tipi condivisi, costanti delle collezioni Firestore e macchina a stati per i tre motori
 * HAVE2WANT PLUS (Fase 2 — solo infrastruttura e contratti, zero integrazioni esterne attive).
 *
 * Separazione rigorosa:
 *  - INTERNAL: Core Pi SDK (piani BASE/VIP/PREMIUM, Ads, zero pagamenti a fornitori)
 *  - EXTERNAL: External Engine (wallet Pi Mainnet indipendente, ordini esterni, fornitori, consegne)
 *  - AFFILIATE: Affiliate Engine (catalogo, link affiliati, click tracking, zero pagamenti diretti)
 */

export type MarketplaceFlow = 'INTERNAL' | 'EXTERNAL' | 'AFFILIATE';

export const MARKETPLACE_FLOWS: readonly MarketplaceFlow[] = [
  'INTERNAL',
  'EXTERNAL',
  'AFFILIATE',
] as const;

/**
 * Le 9 nuove collezioni Firestore predisposte nella Fase 2 (deny-by-default lato client).
 * Le collezioni del Core Interno (`pi_payments`, `pi_idempotency`, `plan_purchases`,
 * `user_entitlements`) restano separate e invariate.
 */
export const MARKETPLACE_COLLECTIONS = {
  externalOrders: 'external_orders',
  externalRequests: 'external_requests',
  piTransactions: 'pi_transactions',
  orderEvents: 'order_events',
  exchangeTransactions: 'exchange_transactions',
  supplierTransactions: 'supplier_transactions',
  deliveries: 'deliveries',
  affiliateLinks: 'affiliate_links',
  affiliateClicks: 'affiliate_clicks',
} as const;

export type MarketplaceCollectionName =
  (typeof MARKETPLACE_COLLECTIONS)[keyof typeof MARKETPLACE_COLLECTIONS];

export const INTERNAL_CORE_COLLECTIONS = [
  'pi_payments',
  'pi_idempotency',
  'plan_purchases',
  'user_entitlements',
] as const;

export type ExternalOrderState =
  | 'CREATED'
  | 'AWAITING_PAYMENT'
  | 'PAYMENT_DETECTED'
  | 'PAYMENT_CONFIRMED'
  | 'PROCESSING'
  | 'SUPPLIER_PAID'
  | 'DELIVERED'
  | 'FAILED'
  | 'REFUND_PENDING'
  | 'REFUNDED';

export const EXTERNAL_ORDER_STATES: readonly ExternalOrderState[] = [
  'CREATED',
  'AWAITING_PAYMENT',
  'PAYMENT_DETECTED',
  'PAYMENT_CONFIRMED',
  'PROCESSING',
  'SUPPLIER_PAID',
  'DELIVERED',
  'FAILED',
  'REFUND_PENDING',
  'REFUNDED',
] as const;

/**
 * Matrice rigorosa delle transizioni consentite (server-authoritative).
 * Nessuna scorciatoia da CREATED/AWAITING_PAYMENT a PAYMENT_CONFIRMED o DELIVERED.
 */
export const ALLOWED_EXTERNAL_ORDER_TRANSITIONS: Record<
  ExternalOrderState,
  readonly ExternalOrderState[]
> = {
  CREATED: ['AWAITING_PAYMENT', 'FAILED'],
  AWAITING_PAYMENT: ['PAYMENT_DETECTED', 'FAILED'],
  PAYMENT_DETECTED: ['PAYMENT_CONFIRMED', 'FAILED', 'REFUND_PENDING'],
  PAYMENT_CONFIRMED: ['PROCESSING', 'FAILED', 'REFUND_PENDING'],
  PROCESSING: ['SUPPLIER_PAID', 'FAILED', 'REFUND_PENDING'],
  SUPPLIER_PAID: ['DELIVERED', 'FAILED', 'REFUND_PENDING'],
  DELIVERED: ['REFUND_PENDING'],
  FAILED: ['REFUND_PENDING'],
  REFUND_PENDING: ['REFUNDED', 'FAILED'],
  REFUNDED: [],
};

export type ExternalProductCategory =
  | 'GIFT_CARD'
  | 'FUEL_VOUCHER'
  | 'MOBILE_TOPUP'
  | 'DIGITAL_VOUCHER'
  | 'DIGITAL_TOPUP'
  | 'PHYSICAL_PRODUCT'
  | 'DIGITAL_SERVICE'
  | 'OTHER';

export const EXTERNAL_PRODUCT_CATEGORIES: readonly ExternalProductCategory[] = [
  'GIFT_CARD',
  'FUEL_VOUCHER',
  'MOBILE_TOPUP',
  'DIGITAL_VOUCHER',
  'DIGITAL_TOPUP',
  'PHYSICAL_PRODUCT',
  'DIGITAL_SERVICE',
  'OTHER',
] as const;

export const INSTANT_DIGITAL_CATEGORIES: readonly ExternalProductCategory[] = [
  'GIFT_CARD',
  'FUEL_VOUCHER',
  'MOBILE_TOPUP',
  'DIGITAL_VOUCHER',
] as const;

export interface ExternalOrderCategoryMeta {
  targetRef?: string;
  providerCode?: string;
  denominationLabel?: string;
  regionCode?: string;
  currencyCode?: string;
}

export type ExternalPaymentChannel = 'PI_SDK_APP_WALLET' | 'EXTERNAL_WALLET_2';
export type ExternalAccountingWallet = 'WALLET_1_APP' | 'WALLET_2_EXTERNAL';

export interface ExternalOrderDeliverySummary {
  deliveryType: 'CODE' | 'LINK' | 'CONFIRMATION' | 'SHIPMENT_TRACKING';
  referenceNote?: string;
  trackingCode?: string;
  carrier?: string;
  deliveredAt: string;
}

export interface ExternalOrderRecord {
  id: string;
  flow: 'EXTERNAL';
  userUid: string;
  productId: string;
  category: ExternalProductCategory;
  categoryMeta?: ExternalOrderCategoryMeta;
  status: ExternalOrderState;
  paymentChannel?: ExternalPaymentChannel;
  accountingWallet?: ExternalAccountingWallet;
  piSdkPaymentId?: string;
  amountPiExpected: number;
  amountStroopsExpected: string;
  currencyRef: string;
  amountFiatRef: number;
  priceLockId: string;
  paymentMemoCode: string;
  idempotencyKey: string;
  paymentTxHash?: string;
  supplierId?: string;
  supplierRef?: string;
  refundRef?: string;
  deliverySummary?: ExternalOrderDeliverySummary;
  encryptedDeliveryCode?: string;
  deliveredAt?: string;
  deliveredByAdminUid?: string;
  failureReason?: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export type ExternalRequestStatus =
  | 'PENDING'
  | 'IN_PROGRESS'
  | 'SUCCEEDED'
  | 'RETRY_SCHEDULED'
  | 'FAILED'
  | 'CANCELLED';

export interface ExternalRequestRecord {
  id: string;
  flow: 'EXTERNAL';
  orderId: string;
  requestType: 'VERIFY_PAYMENT' | 'EXCHANGE_CONVERT' | 'SUPPLIER_ORDER' | 'DELIVER_ITEM' | 'REFUND_REVIEW';
  status: ExternalRequestStatus;
  idempotencyKey: string;
  attempts: number;
  maxAttempts: number;
  lastError?: string;
  nextAttemptAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type PiTxVerificationStatus =
  | 'DETECTED'
  | 'CONFIRMED'
  | 'UNDERPAID'
  | 'OVERPAID'
  | 'INVALID_DESTINATION'
  | 'DUPLICATE'
  | 'UNCONFIRMED'
  | 'REJECTED';

export interface PiTransactionRecord {
  id: string;
  flow: 'EXTERNAL';
  txHash: string;
  orderId: string;
  destinationAddress: string;
  memoCode: string;
  amountPi: number;
  amountStroops: string;
  ledger?: number;
  confirmations: number;
  verificationStatus: PiTxVerificationStatus;
  detectedAt: string;
  confirmedAt?: string;
  createdAt: string;
}

export interface OrderEventRecord {
  id: string;
  flow: 'EXTERNAL';
  orderId: string;
  eventType: string;
  fromState?: ExternalOrderState;
  toState?: ExternalOrderState;
  actorType: 'SYSTEM' | 'USER' | 'ADMIN' | 'BLOCKCHAIN_MONITOR' | 'SUPPLIER' | 'EXCHANGE';
  actorUid?: string;
  reason?: string;
  correlationId: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface ExchangeTransactionRecord {
  id: string;
  flow: 'EXTERNAL';
  orderId: string;
  provider: string;
  pair: string;
  side: 'SELL' | 'BUY';
  amountIn: number;
  amountOut?: number;
  status: 'PENDING' | 'SUBMITTED' | 'FILLED' | 'FAILED' | 'MANUAL_REQUIRED';
  externalRef?: string;
  idempotencyKey: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierTransactionRecord {
  id: string;
  flow: 'EXTERNAL';
  orderId: string;
  supplierId: string;
  paymentMethod: string;
  amountRef: number;
  currencyRef: string;
  status: 'PENDING' | 'SUBMITTED' | 'PAID' | 'CONFIRMED' | 'FAILED' | 'MANUAL_REQUIRED';
  supplierOrderRef?: string;
  idempotencyKey: string;
  createdAt: string;
  updatedAt: string;
}

export interface DeliveryRecord {
  id: string;
  flow: 'EXTERNAL';
  orderId: string;
  ownerUid: string;
  deliveryType: 'CODE' | 'LINK' | 'CONFIRMATION' | 'SHIPMENT_TRACKING';
  status: 'PENDING' | 'READY' | 'DELIVERED' | 'FAILED';
  encryptedPayloadRef?: string;
  trackingCode?: string;
  carrier?: string;
  referenceNote?: string;
  failureReason?: string;
  attempts: number;
  idempotencyKey: string;
  deliveredAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AffiliateLinkRecord {
  id: string;
  flow: 'AFFILIATE';
  productId: string;
  partnerNetwork: string;
  merchantDomain: string;
  targetUrl: string;
  trackingParam?: string;
  category: string;
  countryCode?: string;
  isActive: boolean;
  priceRef?: number;
  currencyRef?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AffiliateClickRecord {
  id: string;
  flow: 'AFFILIATE';
  linkId: string;
  countryCode?: string;
  referrerDomain?: string;
  userAgentHash?: string;
  dedupHash: string;
  clickedAt: string;
}

export const PHASE_2_CAPABILITY_FLAGS = {
  externalWalletEnabled: false,
  blockchainMonitorEnabled: false,
  exchangeConnectorEnabled: false,
  supplierConnectorEnabled: false,
  automaticDeliveryEnabled: false,
  affiliateRedirectEnabled: false,
  adminDashboardEnabled: false,
} as const;
