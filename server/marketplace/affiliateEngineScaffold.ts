/**
 * Infrastruttura e validazione URL Affiliate Engine (Fasi 2–8).
 * Gestisce allowlist domini anti open-redirect, confini collezioni affiliate (`affiliate_links`, `affiliate_clicks`)
 * e separazione assoluta dai pagamenti (zero ordini interni, zero pagamenti diretti, zero reward).
 */

import net from 'node:net';
import { isMarketplaceFirestoreConfigured, type MarketplaceDbEnv } from './firestoreSchema';
import { MARKETPLACE_COLLECTIONS } from './types';

export const DEFAULT_ALLOWED_AFFILIATE_DOMAINS: readonly string[] = [
  // Marketplace globali & EU/Americhe/APAC
  'ebay.com',
  'ebay.it',
  'ebay.co.uk',
  'ebay.de',
  'ebay.fr',
  'ebay.es',
  'ebay.ca',
  'ebay.com.au',
  'ebay.nl',
  'amazon.com',
  'amzn.to',
  'amazon.it',
  'amazon.de',
  'amazon.fr',
  'amazon.es',
  'amazon.co.uk',
  'amazon.co.jp',
  'amazon.ca',
  'amazon.com.au',
  'amazon.com.br',
  'amazon.com.mx',
  'amazon.in',
  'amazon.ae',
  'aliexpress.com',
  's.click.aliexpress.com',
  'walmart.com',
  'target.com',
  'bestbuy.com',
  'apple.com',
  'zalando.it',
  'zalando.de',
  'zalando.fr',
  'zalando.es',
  'zalando.nl',
  'zalando.pl',
  'zalando.co.uk',
  'otto.de',
  'bol.com',
  'allegro.pl',
  'cdiscount.com',
  'subito.it',
  'wallapop.com',
  'vinted.it',
  'vinted.fr',
  'vinted.co.uk',
  'rakuten.co.jp',
  'mercari.com',
  // Mercati emergenti ad alta domanda Pi (Asia, LatAm, Africa, MENA)
  'shopee.sg',
  'shopee.ph',
  'shopee.vn',
  'shopee.co.id',
  'shopee.com.my',
  'shopee.co.th',
  'shopee.com.br',
  'lazada.sg',
  'lazada.com.ph',
  'lazada.vn',
  'lazada.co.id',
  'lazada.com.my',
  'tokopedia.com',
  'flipkart.com',
  'mercadolibre.com',
  'mercadolibre.com.mx',
  'mercadolibre.com.ar',
  'mercadolibre.com.co',
  'mercadolivre.com.br',
  'jumia.com.ng',
  'jumia.co.ke',
  'takealot.com',
  'noon.com',
  // Partner Gift Card, Ricariche & Reti Affiliazione
  'uquid.com',
  'bitrefill.com',
  'cryptorefills.com',
  'reloadly.com',
  'awin1.com',
  'dpbolvw.net',
  'tkqlhce.com',
  'anrdoezrs.net',
  'click.linksynergy.com',
  // Hardware Wallet & Exchange KYB ufficiali (solo referral informativi esterni)
  'ledger.com',
  'trezor.io',
  'safepal.com',
  'tangem.com',
  'okx.com',
  'bitget.com',
  'mexc.com',
  'gate.io',
  'kraken.com',
  'pionex.com',
] as const;

export interface AffiliateEnv extends MarketplaceDbEnv {
  AFFILIATE_ALLOWED_DOMAINS?: string;
}

export interface AffiliateEngineStatus {
  flow: 'AFFILIATE';
  phase: 'PHASE_8_AFFILIATE_ENGINE_READY';
  firestoreConfigured: boolean;
  collections: readonly string[];
  directPaymentsAllowed: false;
  internalOrdersCreated: false;
  redirectEnabled: boolean;
  allowedDomainCount: number;
}

const VALID_HOSTNAME_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

function isSafeAffiliateDomainEntry(raw: string): string | null {
  const clean = raw.trim().toLowerCase().replace(/^\*\./, '');
  if (!clean || clean.length > 128) return null;
  if (clean === 'localhost' || clean.endsWith('.local') || clean.endsWith('.internal')) {
    return null;
  }
  if (net.isIP(clean) !== 0) return null;
  if (!VALID_HOSTNAME_REGEX.test(clean)) return null;
  return clean;
}

/**
 * Combina i domini partner predefiniti con eventuali domini HTTPS sicuri configurati
 * via `AFFILIATE_ALLOWED_DOMAINS` (separati da virgola), filtrando IP e host locali.
 */
export function resolveAllowedAffiliateDomains(env: AffiliateEnv = {}): string[] {
  const merged = new Set<string>(DEFAULT_ALLOWED_AFFILIATE_DOMAINS);
  const rawExtra = typeof env.AFFILIATE_ALLOWED_DOMAINS === 'string' ? env.AFFILIATE_ALLOWED_DOMAINS : '';
  if (rawExtra.trim()) {
    for (const part of rawExtra.split(',')) {
      const safe = isSafeAffiliateDomainEntry(part);
      if (safe) merged.add(safe);
    }
  }
  return Array.from(merged);
}

export function getAffiliateEngineStatus(env: AffiliateEnv = {}): AffiliateEngineStatus {
  const allowedDomains = resolveAllowedAffiliateDomains(env);
  return {
    flow: 'AFFILIATE',
    phase: 'PHASE_8_AFFILIATE_ENGINE_READY',
    firestoreConfigured: isMarketplaceFirestoreConfigured(env),
    collections: [
      MARKETPLACE_COLLECTIONS.affiliateLinks,
      MARKETPLACE_COLLECTIONS.affiliateClicks,
    ],
    directPaymentsAllowed: false,
    internalOrdersCreated: false,
    redirectEnabled: isMarketplaceFirestoreConfigured(env),
    allowedDomainCount: allowedDomains.length,
  };
}

/**
 * Valida che un URL affiliato sia esclusivamente `https:`, privo di credenziali embedded,
 * non rivolto a IP/rete locale e appartenente alla allowlist esplicita di domini partner
 * (anti open-redirect / SSRF).
 */
export function validateAffiliateTargetUrl(
  rawUrl: unknown,
  allowlist: readonly string[] = DEFAULT_ALLOWED_AFFILIATE_DOMAINS
): { ok: true; normalizedUrl: string; domain: string } | { ok: false; error: string } {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0 || rawUrl.length > 2048) {
    return { ok: false, error: 'URL affiliato mancante o troppo lungo.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: 'URL affiliato sintatticamente non valido.' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Solo URL HTTPS sono consentiti per i link affiliati.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Credenziali incorporate nell’URL non consentite.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal') || net.isIP(host) !== 0) {
    return { ok: false, error: 'Host locale o indirizzo IP non consentito per link affiliati.' };
  }

  const isAllowed = allowlist.some((domain) => {
    const clean = domain.toLowerCase().trim();
    if (!clean) return false;
    return host === clean || host.endsWith(`.${clean}`);
  });

  if (!isAllowed) {
    return { ok: false, error: `Dominio non presente nella allowlist affiliati: ${host}` };
  }

  return { ok: true, normalizedUrl: parsed.toString(), domain: host };
}
