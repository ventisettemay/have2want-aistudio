/**
 * Client API Fase 9 — HAVE2WANT PLUS
 * Collega le interfacce React agli endpoint reali /api/external/*, /api/affiliate/* e /api/admin/*.
 * Nessun fallback fittizio, nessun importo deciso lato client, nessuna simulazione di pagamento.
 */

import { buildApiUrl } from './apiConfig';
import { getClientAuthHeaders } from './clientAuthHeaders';

export interface ManagedCatalogItemClient {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  providerCode: string;
  regionCode: string;
  currencyCode: string;
  faceValueFiat: number;
  denominationLabel: string;
  priceUsd: number;
  deliveryType: 'CODE' | 'LINK' | 'CONFIRMATION' | 'SHIPMENT_TRACKING';
  requiresTargetRef?: boolean;
  targetRefHint?: string;
  isHighDemandEmerging?: boolean;
  amountPi: number;
  piPriceUsd: number;
  piPriceSource: string;
  piPriceIsStale: boolean;
  countryName?: string;
}

export interface ManagedCatalogResponse {
  piPriceUsd: number;
  piPriceSource: string;
  piPriceFetchedAt: string;
  piPriceIsStale: boolean;
  items: ManagedCatalogItemClient[];
}

export interface CustomerOrderViewClient {
  orderId: string;
  productId: string;
  category: string;
  status: string;
  statusLabel: string;
  amountPi: number;
  memoCode: string;
  network: 'testnet' | 'mainnet';
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
  deliverySummary?: {
    deliveryType: 'CODE' | 'LINK' | 'CONFIRMATION' | 'SHIPMENT_TRACKING';
    referenceNote?: string;
    trackingCode?: string;
    carrier?: string;
    deliveredAt: string;
  };
}

export interface ExternalPaymentInstructionsClient {
  orderId: string;
  destinationAddress: string;
  amountPi: number;
  amountStroops: string;
  memoCode: string;
  network: 'testnet' | 'mainnet';
  horizonUrl: string;
  mode: 'receive_only';
  spendingControl: 'external_only_no_keys_stored';
  a2uAllowed: false;
  expiresAt?: string;
}

export interface AdminExternalOrderItem {
  order: {
    id: string;
    userUid: string;
    productId: string;
    category: string;
    categoryMeta?: {
      targetRef?: string;
      providerCode?: string;
      denominationLabel?: string;
      regionCode?: string;
      currencyCode?: string;
    };
    status: string;
    paymentChannel?: 'PI_SDK_APP_WALLET' | 'EXTERNAL_WALLET_2';
    accountingWallet?: 'WALLET_1_APP' | 'WALLET_2_EXTERNAL';
    piSdkPaymentId?: string;
    paymentTxHash?: string;
    amountPiExpected: number;
    currencyRef: string;
    amountFiatRef: number;
    paymentMemoCode: string;
    supplierRef?: string;
    refundRef?: string;
    createdAt: string;
    updatedAt: string;
  };
  customerView: CustomerOrderViewClient;
}

export interface ExternalAccountingSummaryClient {
  totalOrders: number;
  wallet1AppCount: number;
  wallet1AppConfirmedPi: number;
  wallet2ExternalCount: number;
  wallet2ExternalConfirmedPi: number;
  awaitingPaymentCount: number;
  readyToFulfillCount: number;
  deliveredCount: number;
  refundPendingCount: number;
  pendingTransferWallet1ToWallet2Pi: number;
  fulfilledWallet1Pi: number;
}

export interface AffiliateLinkClient {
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

export interface AffiliateAdminStatsClient {
  totalLinks: number;
  activeLinks: number;
  totalClicks: number;
  clicksByLink: Record<string, number>;
  clicksByCountry: Record<string, number>;
  clicksByNetwork: Record<string, number>;
}

export type ApiCallResult<T> =
  | { ok: true; data: T; status: number; code?: undefined; error?: undefined }
  | { ok: false; status: number; code?: string; error: string; data?: undefined };

async function requestMarketplaceJson<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH';
    body?: unknown;
    requireAuth?: boolean;
  } = {}
): Promise<ApiCallResult<T>> {
  if (typeof fetch !== 'function') {
    return { ok: false, status: 503, error: 'Fetch API non disponibile nel contesto corrente.' };
  }

  try {
    const headers = options.requireAuth
      ? await getClientAuthHeaders()
      : { 'Content-Type': 'application/json' };

    const response = await fetch(buildApiUrl(path), {
      method: options.method || 'GET',
      headers,
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    });

    const payload = await response.json().catch(() => null);
    if (!response.ok || (payload && payload.success === false)) {
      return {
        ok: false,
        status: response.status,
        code: payload?.code,
        error: payload?.error || `Errore server HTTP ${response.status}`,
      };
    }

    return { ok: true, status: response.status, data: payload as T };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      error: err?.message || 'Errore di rete verso il backend marketplace.',
    };
  }
}

export function fetchManagedCatalog(countryCode?: string): Promise<ApiCallResult<ManagedCatalogResponse>> {
  const qs = countryCode ? `?countryCode=${encodeURIComponent(countryCode)}` : '';
  return requestMarketplaceJson<ManagedCatalogResponse>(`/api/external/catalog${qs}`);
}

export function createManagedPiOrder(params: {
  catalogProductId: string;
  idempotencyKey: string;
  targetRef?: string;
}): Promise<
  ApiCallResult<{
    idempotentReplay: boolean;
    order: CustomerOrderViewClient;
    paymentInstructions: ExternalPaymentInstructionsClient;
  }>
> {
  return requestMarketplaceJson('/api/external/orders', {
    method: 'POST',
    requireAuth: true,
    body: {
      catalogProductId: params.catalogProductId,
      paymentChannel: 'PI_SDK_APP_WALLET',
      idempotencyKey: params.idempotencyKey,
      ...(params.targetRef && params.targetRef.trim()
        ? { categoryMeta: { targetRef: params.targetRef.trim() } }
        : {}),
    },
  });
}

export function confirmOrderWithPiSdkServer(
  orderId: string,
  paymentId: string
): Promise<
  ApiCallResult<{
    order: CustomerOrderViewClient;
    alreadyProcessed: boolean;
    advanced: boolean;
    adminNotified: boolean;
    piSdkPaymentId: string;
    txId: string;
  }>
> {
  return requestMarketplaceJson(`/api/external/orders/${encodeURIComponent(orderId)}/confirm-pi-sdk`, {
    method: 'POST',
    requireAuth: true,
    body: { paymentId },
  });
}

export function fetchMyExternalOrders(limit = 20): Promise<
  ApiCallResult<{
    orders: CustomerOrderViewClient[];
  }>
> {
  return requestMarketplaceJson(`/api/external/orders?limit=${Math.max(1, Math.min(50, limit))}`, {
    requireAuth: true,
  });
}

export function fetchExternalOrderDetail(orderId: string): Promise<
  ApiCallResult<{
    order: CustomerOrderViewClient;
    deliveryCode: string | null;
    paymentInstructions: ExternalPaymentInstructionsClient | null;
  }>
> {
  return requestMarketplaceJson(`/api/external/orders/${encodeURIComponent(orderId)}`, {
    requireAuth: true,
  });
}

export function fetchPublicAffiliateLinks(params: {
  countryCode?: string;
  category?: string;
  limit?: number;
} = {}): Promise<
  ApiCallResult<{
    links: AffiliateLinkClient[];
  }>
> {
  const query = new URLSearchParams();
  if (params.countryCode) query.set('countryCode', params.countryCode);
  if (params.category) query.set('category', params.category);
  if (params.limit) query.set('limit', String(params.limit));
  const qs = query.toString();
  return requestMarketplaceJson(`/api/affiliate/links${qs ? `?${qs}` : ''}`);
}

export function resolveTrackedAffiliateGo(
  linkId: string,
  countryCode?: string
): Promise<
  ApiCallResult<{
    linkId: string;
    targetUrl: string;
    merchantDomain: string;
    partnerNetwork: string;
    clickId: string;
    tracked: boolean;
    deduplicated: boolean;
  }>
> {
  const query = new URLSearchParams({ mode: 'json' });
  if (countryCode && countryCode !== 'ALL') {
    query.set('countryCode', countryCode);
  }
  return requestMarketplaceJson(
    `/api/affiliate/go/${encodeURIComponent(linkId)}?${query.toString()}`
  );
}

export async function checkAdminMarketplaceAccess(): Promise<{
  isAdmin: boolean;
  adminUid?: string;
}> {
  const res = await requestMarketplaceJson<{ success: boolean; adminUid?: string }>(
    '/api/admin/external/status',
    { requireAuth: true }
  );
  if (!res.ok) return { isAdmin: false };
  return { isAdmin: true, adminUid: res.data.adminUid };
}

export function fetchAdminExternalOrders(limit = 50): Promise<
  ApiCallResult<{
    orders: AdminExternalOrderItem[];
    accountingSummary: ExternalAccountingSummaryClient;
  }>
> {
  return requestMarketplaceJson(`/api/admin/external/orders?limit=${limit}`, {
    requireAuth: true,
  });
}

export function executeAdminOrderDeliver(
  orderId: string,
  payload: {
    deliveryType: 'CODE' | 'LINK' | 'CONFIRMATION' | 'SHIPMENT_TRACKING';
    outcomeStatus?: 'READY' | 'DELIVERED';
    deliveryCode?: string;
    trackingCode?: string;
    carrier?: string;
    referenceNote?: string;
    supplierRef?: string;
    supplierId?: string;
  }
): Promise<ApiCallResult<{ order: AdminExternalOrderItem['order']; userNotified: boolean }>> {
  return requestMarketplaceJson(`/api/admin/external/orders/${encodeURIComponent(orderId)}/deliver`, {
    method: 'POST',
    requireAuth: true,
    body: payload,
  });
}

export function transitionAdminExternalOrder(
  orderId: string,
  payload: {
    toState: 'PROCESSING' | 'SUPPLIER_PAID' | 'REFUND_PENDING' | 'REFUNDED' | 'FAILED';
    reason?: string;
    supplierRef?: string;
    refundRef?: string;
  }
): Promise<ApiCallResult<{ order: AdminExternalOrderItem['order']; customerView: CustomerOrderViewClient }>> {
  return requestMarketplaceJson(`/api/admin/external/orders/${encodeURIComponent(orderId)}/transition`, {
    method: 'POST',
    requireAuth: true,
    body: payload,
  });
}

export function fetchAdminAffiliateLinks(limit = 50): Promise<
  ApiCallResult<{
    links: AffiliateLinkClient[];
  }>
> {
  return requestMarketplaceJson(`/api/admin/affiliate/links?limit=${limit}`, {
    requireAuth: true,
  });
}

export function createAdminAffiliateLink(payload: {
  productId: string;
  partnerNetwork: string;
  category: string;
  targetUrl: string;
  trackingParam?: string;
  countryCode?: string;
  priceRef?: number;
  currencyRef?: string;
}): Promise<ApiCallResult<{ link: AffiliateLinkClient }>> {
  return requestMarketplaceJson('/api/admin/affiliate/links', {
    method: 'POST',
    requireAuth: true,
    body: payload,
  });
}

export function updateAdminAffiliateLink(
  linkId: string,
  payload: {
    isActive?: boolean;
    countryCode?: string;
    targetUrl?: string;
    trackingParam?: string;
    priceRef?: number | null;
    currencyRef?: string;
  }
): Promise<ApiCallResult<{ link: AffiliateLinkClient }>> {
  return requestMarketplaceJson(`/api/admin/affiliate/links/${encodeURIComponent(linkId)}`, {
    method: 'POST',
    requireAuth: true,
    body: payload,
  });
}

export function fetchAdminAffiliateStats(): Promise<ApiCallResult<AffiliateAdminStatsClient>> {
  return requestMarketplaceJson('/api/admin/affiliate/stats', {
    requireAuth: true,
  });
}
