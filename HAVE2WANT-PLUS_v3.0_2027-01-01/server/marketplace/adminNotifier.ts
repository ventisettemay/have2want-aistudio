/**
 * Admin Telegram Notifier (Fase 6).
 *
 * REQUISITI:
 *  - Notifica l'amministratore via Telegram Bot API quando un ordine passa a `PAYMENT_CONFIRMED`.
 *  - Variabili richieste: `ADMIN_TELEGRAM_BOT_TOKEN`, `ADMIN_TELEGRAM_CHAT_ID`, `ADMIN_APP_URL`.
 *  - Fail-closed (503) se una o più variabili mancano o non sono valide.
 *  - Mai esporre `ADMIN_TELEGRAM_BOT_TOKEN` nei log, negli errori o nelle risposte API.
 *  - Messaggio rivolto solo all'admin: prodotto, importo in Pi e link diretto all'ordine.
 */

import type { ExternalOrderRecord } from './types';

export interface AdminNotifierEnv {
  ADMIN_TELEGRAM_BOT_TOKEN?: string;
  ADMIN_TELEGRAM_CHAT_ID?: string;
  ADMIN_APP_URL?: string;
}

export interface AdminNotifierStatus {
  configured: boolean;
  channel: 'telegram';
  hasBotToken: boolean;
  hasChatId: boolean;
  hasAppUrl: boolean;
  failClosed: true;
}

export interface TelegramFetchResponse {
  ok: boolean;
  status: number;
  json: () => Promise<any>;
}

export type TelegramFetchLike = (
  url: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    redirect?: RequestRedirect;
    signal?: AbortSignal;
  }
) => Promise<TelegramFetchResponse>;

const TELEGRAM_BOT_TOKEN_REGEX = /^[0-9]{5,16}:[A-Za-z0-9_-]{16,120}$/;
const TELEGRAM_CHAT_ID_REGEX = /^(?:-?[0-9]{5,24}|@[a-zA-Z0-9_]{5,64})$/;
const TELEGRAM_TIMEOUT_MS = 8000;

function normalizeAdminAppUrl(raw: unknown): string | null {
  const clean = typeof raw === 'string' ? raw.trim() : '';
  if (!clean) return null;
  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password || parsed.hash) return null;
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return null;
  }
  return parsed.toString().replace(/\/+$/, '');
}

export function getAdminNotifierStatus(env: AdminNotifierEnv = {}): AdminNotifierStatus {
  const token = typeof env.ADMIN_TELEGRAM_BOT_TOKEN === 'string' ? env.ADMIN_TELEGRAM_BOT_TOKEN.trim() : '';
  const chatId = typeof env.ADMIN_TELEGRAM_CHAT_ID === 'string' ? env.ADMIN_TELEGRAM_CHAT_ID.trim() : '';
  const hasBotToken = TELEGRAM_BOT_TOKEN_REGEX.test(token);
  const hasChatId = TELEGRAM_CHAT_ID_REGEX.test(chatId);
  const hasAppUrl = normalizeAdminAppUrl(env.ADMIN_APP_URL) !== null;

  return {
    configured: hasBotToken && hasChatId && hasAppUrl,
    channel: 'telegram',
    hasBotToken,
    hasChatId,
    hasAppUrl,
    failClosed: true,
  };
}

export function buildAdminOrderUrl(appBaseUrl: string, orderId: string): string {
  const cleanBase = appBaseUrl.replace(/\/+$/, '');
  return `${cleanBase}/admin/external/orders/${encodeURIComponent(orderId)}`;
}

export function formatTelegramOrderConfirmedMessage(params: {
  order: ExternalOrderRecord;
  orderUrl: string;
}): string {
  const { order, orderUrl } = params;
  const lines = [
    '✅ ORDINE CONFERMATO ON-CHAIN (External Engine)',
    `Ordine: ${order.id}`,
    `Prodotto: ${order.productId} (${order.category})`,
    `Importo: ${order.amountPiExpected} π (${order.currencyRef} ${order.amountFiatRef})`,
    `Memo: ${order.paymentMemoCode}`,
    `Apri ordine: ${orderUrl}`,
  ];
  return lines.join('\n');
}

export async function notifyAdminOrderConfirmed(params: {
  order: ExternalOrderRecord;
  env: AdminNotifierEnv;
  fetchImpl?: TelegramFetchLike;
}): Promise<
  | { ok: true; messageId: number | null; orderUrl: string }
  | { ok: false; status: number; code: string; error: string }
> {
  if (params.order.status !== 'PAYMENT_CONFIRMED') {
    return {
      ok: false,
      status: 409,
      code: 'ORDER_NOT_PAYMENT_CONFIRMED',
      error: `Notifica ammessa solo in stato PAYMENT_CONFIRMED (stato attuale: ${params.order.status}).`,
    };
  }

  const token = typeof params.env.ADMIN_TELEGRAM_BOT_TOKEN === 'string'
    ? params.env.ADMIN_TELEGRAM_BOT_TOKEN.trim()
    : '';
  const chatId = typeof params.env.ADMIN_TELEGRAM_CHAT_ID === 'string'
    ? params.env.ADMIN_TELEGRAM_CHAT_ID.trim()
    : '';
  const appUrl = normalizeAdminAppUrl(params.env.ADMIN_APP_URL);

  if (!TELEGRAM_BOT_TOKEN_REGEX.test(token) || !TELEGRAM_CHAT_ID_REGEX.test(chatId) || !appUrl) {
    return {
      ok: false,
      status: 503,
      code: 'TELEGRAM_NOT_CONFIGURED',
      error:
        'Notifica Telegram non configurata (richiesti ADMIN_TELEGRAM_BOT_TOKEN, ADMIN_TELEGRAM_CHAT_ID e ADMIN_APP_URL HTTPS validi).',
    };
  }

  const orderUrl = buildAdminOrderUrl(appUrl, params.order.id);
  const text = formatTelegramOrderConfirmedMessage({
    order: params.order,
    orderUrl,
  });

  const endpoint = `https://api.telegram.org/bot${token}/sendMessage`;
  const fetchImpl: TelegramFetchLike = params.fetchImpl || (fetch as unknown as TelegramFetchLike);

  try {
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(TELEGRAM_TIMEOUT_MS),
      body: JSON.stringify({
        chat_id: chatId,
        text,
        disable_web_page_preview: true,
      }),
    });

    const data = await res.json().catch(() => null);
    if (!res.ok || data?.ok === false) {
      return {
        ok: false,
        status: 502,
        code: 'TELEGRAM_DELIVERY_FAILED',
        error: `Invio notifica Telegram fallito (HTTP ${res.status}).`,
      };
    }

    const messageId =
      typeof data?.result?.message_id === 'number' ? data.result.message_id : null;

    return {
      ok: true,
      messageId,
      orderUrl,
    };
  } catch {
    return {
      ok: false,
      status: 502,
      code: 'TELEGRAM_NETWORK_ERROR',
      error: 'Errore di rete durante invio notifica Telegram.',
    };
  }
}

export async function notifyAdminOrderAlert(params: {
  order: ExternalOrderRecord;
  headline: string;
  reason?: string;
  env: AdminNotifierEnv;
  fetchImpl?: TelegramFetchLike;
}): Promise<
  | { ok: true; messageId: number | null; orderUrl: string }
  | { ok: false; status: number; code: string; error: string }
> {
  const token = typeof params.env.ADMIN_TELEGRAM_BOT_TOKEN === 'string'
    ? params.env.ADMIN_TELEGRAM_BOT_TOKEN.trim()
    : '';
  const chatId = typeof params.env.ADMIN_TELEGRAM_CHAT_ID === 'string'
    ? params.env.ADMIN_TELEGRAM_CHAT_ID.trim()
    : '';
  const appUrl = normalizeAdminAppUrl(params.env.ADMIN_APP_URL);

  if (!TELEGRAM_BOT_TOKEN_REGEX.test(token) || !TELEGRAM_CHAT_ID_REGEX.test(chatId) || !appUrl) {
    return {
      ok: false,
      status: 503,
      code: 'TELEGRAM_NOT_CONFIGURED',
      error:
        'Notifica Telegram non configurata (richiesti ADMIN_TELEGRAM_BOT_TOKEN, ADMIN_TELEGRAM_CHAT_ID e ADMIN_APP_URL HTTPS validi).',
    };
  }

  const orderUrl = buildAdminOrderUrl(appUrl, params.order.id);
  const cleanHeadline = String(params.headline || '⚠️ AGGIORNAMENTO ORDINE').trim().slice(0, 140);
  const cleanReason = typeof params.reason === 'string' ? params.reason.trim().slice(0, 240) : '';
  const lines = [
    cleanHeadline,
    `Ordine: ${params.order.id}`,
    `Stato: ${params.order.status}`,
    `Prodotto: ${params.order.productId} (${params.order.category})`,
    ...(cleanReason ? [`Dettaglio: ${cleanReason}`] : []),
    `Apri ordine: ${orderUrl}`,
  ];

  const endpoint = `https://api.telegram.org/bot${token}/sendMessage`;
  const fetchImpl: TelegramFetchLike = params.fetchImpl || (fetch as unknown as TelegramFetchLike);

  try {
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(TELEGRAM_TIMEOUT_MS),
      body: JSON.stringify({
        chat_id: chatId,
        text: lines.join('\n'),
        disable_web_page_preview: true,
      }),
    });

    const data = await res.json().catch(() => null);
    if (!res.ok || data?.ok === false) {
      return {
        ok: false,
        status: 502,
        code: 'TELEGRAM_DELIVERY_FAILED',
        error: `Invio notifica Telegram fallito (HTTP ${res.status}).`,
      };
    }

    const messageId =
      typeof data?.result?.message_id === 'number' ? data.result.message_id : null;

    return {
      ok: true,
      messageId,
      orderUrl,
    };
  } catch {
    return {
      ok: false,
      status: 502,
      code: 'TELEGRAM_NETWORK_ERROR',
      error: 'Errore di rete durante invio notifica Telegram.',
    };
  }
}
