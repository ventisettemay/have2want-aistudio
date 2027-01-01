// SERVIZIO ORDINI MARKETPLACE NON-CUSTODIAL & P2P INTERNI – HAVE2WANT PLUS
// Modello prezzi 100% trasparente: supporta sia ordini Km Zero / non-custodial (Order)
// sia ordini marketplace P2P interni in Pi con calcolo eco-fee (MarketplaceOrder).

import { Order } from '@/types';
import { calculateEcoFee } from './solidarityEconomy';
import {
  saveMarketplaceOrderToCloud,
  updateMarketplaceOrderInCloud,
} from './firestoreService';

const STORAGE_ORDERS_KEY = 'h2w_marketplace_orders_v1';
const STORAGE_INTERNAL_ORDERS_KEY = 'h2w_marketplace_internal_orders_v1';
const STORAGE_ORDER_WALLET_KEY = 'h2w_marketplace_noncustodial_wallet_v1';

export interface CreateMarketplaceOrderInput {
  buyerUsername: string;
  sellerUsername: string;
  itemTitle: string;
  itemPricePi: number;
  isKmZeroPickup: boolean;
  shippingFeePi?: number;
  shippingAddress?: string;
  handshakeTxId?: string;
}

export type MarketplaceOrderStatus = 'pending_payment' | 'paid' | 'cancelled';

export interface MarketplaceOrderInput {
  listingId: string;
  listingTitle: string;
  sellerName: string;
  sellerUsername: string;
  pricePi: number;
  buyerUsername: string;
  recipientUsername?: string;
  giftMessage?: string;
  ecoFeePi?: number;
  netToSellerPi?: number;
  qrPickupCode?: string;
}

export interface MarketplaceOrder extends MarketplaceOrderInput {
  id: string;
  status: MarketplaceOrderStatus;
  createdAt: string;
  updatedAt: string;
  txId?: string;
  paymentError?: string;
  qrPickupValidated?: boolean;
  pickupConfirmedAt?: string;
  pickupConfirmedBy?: string;
}

export function listMarketplaceOrders(): Order[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(STORAGE_ORDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveOrdersList(orders: Order[]) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_ORDERS_KEY, JSON.stringify(orders.slice(0, 120)));
  } catch {
    // ignore storage errors
  }
}

function readInternalOrders(): MarketplaceOrder[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_INTERNAL_ORDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeInternalOrders(orders: MarketplaceOrder[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_INTERNAL_ORDERS_KEY, JSON.stringify(orders));
  } catch {
    // ignore storage errors
  }
}

function secureOrderSuffix(len = 6): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') {
    return c.randomUUID().replace(/-/g, '').slice(0, len).toUpperCase();
  }
  const bytes = new Uint8Array(Math.ceil(len / 2));
  c.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').slice(0, len).toUpperCase();
}

export function generateKmZeroPickupQrCode(orderId: string): string {
  const randomSuffix = secureOrderSuffix(5);
  return `H2W-QR-${orderId.slice(-5).toUpperCase()}-${randomSuffix}`;
}

export function createMarketplaceOrder(input: CreateMarketplaceOrderInput): Order;
export function createMarketplaceOrder(input: MarketplaceOrderInput): MarketplaceOrder;
export function createMarketplaceOrder(
  input: CreateMarketplaceOrderInput | MarketplaceOrderInput
): Order | MarketplaceOrder {
  if ('listingId' in input && 'pricePi' in input) {
    if (!input.listingId || !input.listingTitle.trim()) {
      throw new Error('Annuncio non valido.');
    }
    if (!Number.isFinite(input.pricePi) || input.pricePi <= 0) {
      throw new Error('Prezzo in Pi non valido per questo annuncio.');
    }
    if (!input.buyerUsername) {
      throw new Error('Utente acquirente mancante.');
    }
    if (input.recipientUsername && input.recipientUsername === input.buyerUsername) {
      throw new Error('Il destinatario del regalo deve essere un altro Pioneer.');
    }

    const now = new Date().toISOString();
    const ecoFeeCalc = calculateEcoFee(input.pricePi);
    const order: MarketplaceOrder = {
      ...input,
      listingTitle: input.listingTitle.trim(),
      sellerName: input.sellerName || 'Pioniere',
      sellerUsername: input.sellerUsername || '',
      id: `h2w_ord_${Date.now()}_${secureOrderSuffix(6).toLowerCase()}`,
      status: 'pending_payment',
      ecoFeePi: ecoFeeCalc.ecoFeePi,
      netToSellerPi: ecoFeeCalc.netToSellerPi,
      createdAt: now,
      updatedAt: now,
    };

    writeInternalOrders([order, ...readInternalOrders()]);
    return order;
  }

  const itemPricePi = Math.max(0, Math.round((Number(input.itemPricePi) || 0) * 100) / 100);
  const shippingFeePi = input.isKmZeroPickup
    ? 0
    : Math.max(0, Math.round((Number(input.shippingFeePi) || 0) * 100) / 100);
  const totalPi = Math.round((itemPricePi + shippingFeePi) * 100) / 100;

  const now = new Date().toISOString();
  const id = `ord_${Date.now()}_${secureOrderSuffix(4).toLowerCase()}`;
  const qrPickupCode = input.isKmZeroPickup ? generateKmZeroPickupQrCode(id) : undefined;
  const hasTx = Boolean(input.handshakeTxId && input.handshakeTxId.trim().length > 0);

  const order: Order = {
    id,
    buyerUsername: input.buyerUsername,
    sellerUsername: input.sellerUsername,
    itemTitle: input.itemTitle,
    itemPricePi,
    shippingFeePi,
    totalPi,
    isKmZeroPickup: input.isKmZeroPickup,
    shippingAddress: input.shippingAddress?.trim() || (input.isKmZeroPickup ? 'Ritiro Diretto Km 0' : ''),
    status: hasTx ? 'pagato_in_preparazione' : 'in_attesa_pagamento',
    qrPickupCode,
    qrPickupValidated: false,
    handshakeTxId: input.handshakeTxId?.trim() || undefined,
    createdAt: now,
    updatedAt: now,
  };

  const existing = listMarketplaceOrders();
  saveOrdersList([order, ...existing]);
  void saveMarketplaceOrderToCloud(order).catch(() => {});
  return order;
}

export function getMarketplaceOrders(buyerUsername?: string): MarketplaceOrder[] {
  const orders = readInternalOrders();
  if (!buyerUsername) return orders;
  return orders.filter((order) => order.buyerUsername === buyerUsername);
}

export function getMarketplaceOrdersForUser(username: string): MarketplaceOrder[] {
  if (!username) return readInternalOrders();
  return readInternalOrders().filter(
    (order) => order.buyerUsername === username || order.sellerUsername === username
  );
}

export function getMarketplaceOrder(orderId: string): MarketplaceOrder | null {
  return readInternalOrders().find((order) => order.id === orderId) || null;
}

export function confirmMarketplaceOrderPayment(
  orderId: string,
  txId: string
): MarketplaceOrder | null {
  const orders = readInternalOrders();
  const index = orders.findIndex((order) => order.id === orderId);
  if (index < 0) return null;

  const updated: MarketplaceOrder = {
    ...orders[index],
    status: 'paid',
    txId,
    paymentError: undefined,
    updatedAt: new Date().toISOString(),
  };
  orders[index] = updated;
  writeInternalOrders(orders);
  return updated;
}

export function failMarketplaceOrderPayment(
  orderId: string,
  error: string
): MarketplaceOrder | null {
  const orders = readInternalOrders();
  const index = orders.findIndex((order) => order.id === orderId);
  if (index < 0) return null;

  const updated: MarketplaceOrder = {
    ...orders[index],
    status: 'pending_payment',
    paymentError: error,
    updatedAt: new Date().toISOString(),
  };
  orders[index] = updated;
  writeInternalOrders(orders);
  return updated;
}

export function cancelMarketplaceOrder(orderId: string): MarketplaceOrder | null {
  const orders = readInternalOrders();
  const index = orders.findIndex((order) => order.id === orderId);
  if (index < 0) return null;
  if (orders[index].status !== 'pending_payment') return orders[index];

  const updated: MarketplaceOrder = {
    ...orders[index],
    status: 'cancelled',
    updatedAt: new Date().toISOString(),
  };
  orders[index] = updated;
  writeInternalOrders(orders);
  return updated;
}

export function updateMarketplaceOrderStatus(
  orderId: string,
  status: Order['status'],
  extra?: Partial<Pick<Order, 'trackingNumber' | 'qrPickupValidated' | 'handshakeTxId'>>
): Order | null;
export function updateMarketplaceOrderStatus(
  orderId: string,
  status: MarketplaceOrderStatus
): MarketplaceOrder | null;
export function updateMarketplaceOrderStatus(
  orderId: string,
  status: Order['status'] | MarketplaceOrderStatus,
  extra?: Partial<Pick<Order, 'trackingNumber' | 'qrPickupValidated' | 'handshakeTxId'>>
): Order | MarketplaceOrder | null {
  const orders = listMarketplaceOrders();
  const idx = orders.findIndex((o) => o.id === orderId);
  if (idx !== -1) {
    const now = new Date().toISOString();
    const updated: Order = {
      ...orders[idx],
      ...extra,
      status: status as Order['status'],
      updatedAt: now,
    };
    orders[idx] = updated;
    saveOrdersList(orders);
    void updateMarketplaceOrderInCloud(orderId, {
      ...extra,
      status,
      updatedAt: now,
    }).catch(() => {});
    return updated;
  }

  const internalOrders = readInternalOrders();
  const internalIdx = internalOrders.findIndex((o) => o.id === orderId);
  if (internalIdx !== -1) {
    const updated: MarketplaceOrder = {
      ...internalOrders[internalIdx],
      status: status as MarketplaceOrderStatus,
      updatedAt: new Date().toISOString(),
    };
    internalOrders[internalIdx] = updated;
    writeInternalOrders(internalOrders);
    return updated;
  }

  return null;
}

export function confirmOrderPickupWithQr(
  orderId: string,
  enteredCode: string
): { ok: boolean; order?: Order; error?: string } {
  const orders = listMarketplaceOrders();
  const idx = orders.findIndex((o) => o.id === orderId);
  if (idx === -1) return { ok: false, error: 'Ordine non trovato' };

  const target = orders[idx];
  const expected = String(target.qrPickupCode || '').trim().toUpperCase();
  const received = String(enteredCode || '').trim().toUpperCase();

  if (!expected || expected !== received) {
    return { ok: false, error: 'Codice QR non valido o non corrispondente' };
  }

  const now = new Date().toISOString();
  const updated: Order = {
    ...target,
    qrPickupValidated: true,
    status: 'completato_ritirato',
    updatedAt: now,
  };
  orders[idx] = updated;
  saveOrdersList(orders);
  void updateMarketplaceOrderInCloud(orderId, {
    qrPickupValidated: true,
    status: 'completato_ritirato',
    updatedAt: now,
  }).catch(() => {});
  return { ok: true, order: updated };
}

export function getNonCustodialOrderWalletSummary(): { payoutWalletAddress: string } {
  try {
    if (typeof localStorage === 'undefined') return { payoutWalletAddress: '' };
    return { payoutWalletAddress: localStorage.getItem(STORAGE_ORDER_WALLET_KEY) || '' };
  } catch {
    return { payoutWalletAddress: '' };
  }
}

export function saveNonCustodialOrderWallet(address: string): { payoutWalletAddress: string } {
  const clean = String(address || '').trim();
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_ORDER_WALLET_KEY, clean);
    }
  } catch {
    // ignore storage errors
  }
  return { payoutWalletAddress: clean };
}
