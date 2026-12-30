/**
 * Affiliate Manager (Fase 8 — Affiliate Engine isolato su `affiliate_links` & `affiliate_clicks`).
 *
 * GARANZIE:
 *  - Isolamento totale su flusso `AFFILIATE`: ZERO scritture su `external_orders`, `pi_transactions` o Core Pi SDK.
 *  - ZERO pagamenti diretti e ZERO reward (`directPaymentsAllowed: false`, `internalOrdersCreated: false`).
 *  - Anti open-redirect: `targetUrl` validato su `https:` + allowlist domini in creazione, modifica e al momento del redirect.
 *  - Privacy & Deduplica click: `affiliate_clicks` salva solo `dedupHash` (SHA-256 finestra 5 min) e `userAgentHash`
 *    senza mai salvare indirizzi IP, token utente o PII in chiaro.
 *  - Fail-closed `503` se Firestore Service Account non è configurato.
 */

import crypto from 'node:crypto';
import {
  findForbiddenSecretInPayload,
  hasForbiddenClientPaymentClaim,
  isValidFirestoreDocId,
} from './accessGuard';
import {
  resolveAllowedAffiliateDomains,
  validateAffiliateTargetUrl,
  type AffiliateEnv,
} from './affiliateEngineScaffold';
import {
  commitMarketplaceTransaction,
  createMarketplaceDocumentIfAbsent,
  getMarketplaceDocumentWithMeta,
  isMarketplaceFirestoreConfigured,
  queryMarketplaceDocumentsByField,
  type MarketplaceAtomicWriteOp,
} from './firestoreSchema';
import {
  MARKETPLACE_COLLECTIONS,
  type AffiliateClickRecord,
  type AffiliateLinkRecord,
} from './types';

export interface StoredAffiliateLinkWithMeta {
  link: AffiliateLinkRecord;
  updateTime: string;
}

export interface AffiliatePersistenceAdapters {
  getLinkWithMeta?: (
    linkId: string,
    env: AffiliateEnv
  ) => Promise<
    | { ok: true; record: StoredAffiliateLinkWithMeta | null }
    | { ok: false; status: number; error: string }
  >;
  listLinks?: (
    env: AffiliateEnv,
    limit?: number
  ) => Promise<
    | { ok: true; items: AffiliateLinkRecord[] }
    | { ok: false; status: number; error: string }
  >;
  listClicks?: (
    linkId: string | null,
    env: AffiliateEnv,
    limit?: number
  ) => Promise<
    | { ok: true; items: AffiliateClickRecord[] }
    | { ok: false; status: number; error: string }
  >;
  commitLinkAtomic?: (params: {
    write:
      | { type: 'createIfAbsent'; link: AffiliateLinkRecord }
      | { type: 'updateIfVersion'; link: AffiliateLinkRecord; expectedUpdateTime: string };
    env: AffiliateEnv;
  }) => Promise<{ ok: true } | { ok: false; status: number; conflict?: boolean; error: string }>;
  createClickIfAbsent?: (params: {
    click: AffiliateClickRecord;
    env: AffiliateEnv;
  }) => Promise<{ ok: boolean; status: number; alreadyExists?: boolean; error?: string }>;
}

const CLICK_DEDUP_WINDOW_MS = 5 * 60 * 1000;
const SAFE_COUNTRY_CODE_REGEX = /^[A-Z]{2}$/;
const SAFE_CURRENCY_CODE_REGEX = /^[A-Z]{3}$/;
const SAFE_TRACKING_PARAM_REGEX = /^[a-zA-Z0-9_.-]{1,40}=[a-zA-Z0-9_.:-]{1,80}$/;

function parseTrackingParam(raw: unknown): { ok: true; value?: string } | { ok: false; error: string } {
  if (raw === undefined || raw === null || raw === '') return { ok: true, value: undefined };
  if (typeof raw !== 'string') {
    return { ok: false, error: 'trackingParam non valido.' };
  }
  const clean = raw.trim();
  if (!clean) return { ok: true, value: undefined };
  if (!SAFE_TRACKING_PARAM_REGEX.test(clean)) {
    return {
      ok: false,
      error: 'trackingParam deve avere formato sicuro chiave=valore (soli caratteri alfanumerici, _, ., :, -).',
    };
  }
  return { ok: true, value: clean };
}

function normalizeCountryCode(raw: unknown): { ok: true; value?: string } | { ok: false; error: string } {
  if (raw === undefined || raw === null || raw === '') return { ok: true, value: undefined };
  if (typeof raw !== 'string') return { ok: false, error: 'countryCode non valido.' };
  const clean = raw.trim().toUpperCase();
  if (!clean) return { ok: true, value: undefined };
  if (clean === 'GLOBAL') return { ok: true, value: 'GLOBAL' };
  if (!SAFE_COUNTRY_CODE_REGEX.test(clean)) {
    return { ok: false, error: 'countryCode deve essere GLOBAL o un codice ISO a 2 lettere (es. PH, NG, IT, US).' };
  }
  return { ok: true, value: clean };
}

function normalizeCurrencyRef(raw: unknown): { ok: true; value?: string } | { ok: false; error: string } {
  if (raw === undefined || raw === null || raw === '') return { ok: true, value: undefined };
  if (typeof raw !== 'string') return { ok: false, error: 'currencyRef non valida.' };
  const clean = raw.trim().toUpperCase();
  if (!clean) return { ok: true, value: undefined };
  if (!SAFE_CURRENCY_CODE_REGEX.test(clean)) {
    return { ok: false, error: 'currencyRef deve essere un codice ISO a 3 lettere (es. EUR, USD).' };
  }
  return { ok: true, value: clean };
}

function extractReferrerDomain(rawReferrer: unknown): string | undefined {
  if (typeof rawReferrer !== 'string' || !rawReferrer.trim()) return undefined;
  try {
    const parsed = new URL(rawReferrer.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;
    const host = parsed.hostname.toLowerCase();
    return host && host.length <= 128 ? host : undefined;
  } catch {
    return undefined;
  }
}

function hashUserAgent(rawUa: unknown): string | undefined {
  if (typeof rawUa !== 'string' || !rawUa.trim()) return undefined;
  return crypto.createHash('sha256').update(rawUa.trim().slice(0, 256)).digest('hex').slice(0, 24);
}

function appendSafeTrackingParam(
  normalizedUrl: string,
  trackingParam: string | undefined,
  allowlist: readonly string[]
): { ok: true; url: string } | { ok: false; error: string } {
  const recheck = validateAffiliateTargetUrl(normalizedUrl, allowlist);
  if (recheck.ok === false && 'error' in recheck) {
    return recheck;
  }
  if (!trackingParam) {
    return { ok: true, url: recheck.normalizedUrl };
  }
  const eqIdx = trackingParam.indexOf('=');
  if (eqIdx <= 0) {
    return { ok: false, error: 'trackingParam non valido.' };
  }
  const key = trackingParam.slice(0, eqIdx);
  const val = trackingParam.slice(eqIdx + 1);
  try {
    const parsed = new URL(recheck.normalizedUrl);
    parsed.searchParams.set(key, val);
    const finalUrl = parsed.toString();
    const finalCheck = validateAffiliateTargetUrl(finalUrl, allowlist);
    if (finalCheck.ok === false && 'error' in finalCheck) {
      return finalCheck;
    }
    return { ok: true, url: finalCheck.normalizedUrl };
  } catch {
    return { ok: false, error: 'Impossibile comporre URL affiliato sicuro.' };
  }
}

async function defaultGetLinkWithMeta(
  linkId: string,
  env: AffiliateEnv
): Promise<
  | { ok: true; record: StoredAffiliateLinkWithMeta | null }
  | { ok: false; status: number; error: string }
> {
  const res = await getMarketplaceDocumentWithMeta({
    callerFlow: 'AFFILIATE',
    collection: MARKETPLACE_COLLECTIONS.affiliateLinks,
    docId: linkId,
    env,
  });
  if (res.ok === false && 'error' in res) return res;
  if (!res.exists || !res.data || !res.updateTime) return { ok: true, record: null };
  return {
    ok: true,
    record: {
      link: res.data as unknown as AffiliateLinkRecord,
      updateTime: res.updateTime,
    },
  };
}

async function defaultListLinks(
  env: AffiliateEnv,
  limit = 50
): Promise<{ ok: true; items: AffiliateLinkRecord[] } | { ok: false; status: number; error: string }> {
  const res = await queryMarketplaceDocumentsByField({
    callerFlow: 'AFFILIATE',
    collection: MARKETPLACE_COLLECTIONS.affiliateLinks,
    fieldPath: 'flow',
    value: 'AFFILIATE',
    limit,
    env,
  });
  if (res.ok === false && 'error' in res) return res;
  return { ok: true, items: res.documents as unknown as AffiliateLinkRecord[] };
}

async function defaultListClicks(
  linkId: string | null,
  env: AffiliateEnv,
  limit = 50
): Promise<{ ok: true; items: AffiliateClickRecord[] } | { ok: false; status: number; error: string }> {
  const res = await queryMarketplaceDocumentsByField({
    callerFlow: 'AFFILIATE',
    collection: MARKETPLACE_COLLECTIONS.affiliateClicks,
    fieldPath: linkId ? 'linkId' : 'flow',
    value: linkId || 'AFFILIATE',
    limit,
    env,
  });
  if (res.ok === false && 'error' in res) return res;
  return { ok: true, items: res.documents as unknown as AffiliateClickRecord[] };
}

async function defaultCommitLinkAtomic(params: {
  write:
    | { type: 'createIfAbsent'; link: AffiliateLinkRecord }
    | { type: 'updateIfVersion'; link: AffiliateLinkRecord; expectedUpdateTime: string };
  env: AffiliateEnv;
}): Promise<{ ok: true } | { ok: false; status: number; conflict?: boolean; error: string }> {
  const op: MarketplaceAtomicWriteOp =
    params.write.type === 'createIfAbsent'
      ? {
          type: 'createIfAbsent',
          callerFlow: 'AFFILIATE',
          collection: MARKETPLACE_COLLECTIONS.affiliateLinks,
          docId: params.write.link.id,
          data: params.write.link as unknown as Record<string, unknown>,
        }
      : {
          type: 'updateIfVersion',
          callerFlow: 'AFFILIATE',
          collection: MARKETPLACE_COLLECTIONS.affiliateLinks,
          docId: params.write.link.id,
          data: params.write.link as unknown as Record<string, unknown>,
          expectedUpdateTime: params.write.expectedUpdateTime,
        };
  const res = await commitMarketplaceTransaction({ writes: [op], env: params.env });
  if (res.ok === false && 'error' in res) return res;
  return { ok: true };
}

async function defaultCreateClickIfAbsent(params: {
  click: AffiliateClickRecord;
  env: AffiliateEnv;
}): Promise<{ ok: boolean; status: number; alreadyExists?: boolean; error?: string }> {
  return createMarketplaceDocumentIfAbsent({
    callerFlow: 'AFFILIATE',
    collection: MARKETPLACE_COLLECTIONS.affiliateClicks,
    docId: params.click.id,
    data: params.click as unknown as Record<string, unknown>,
    env: params.env,
  });
}

export async function createAffiliateLink(params: {
  body: Record<string, unknown>;
  adminUid: string;
  env: AffiliateEnv;
  adapters?: AffiliatePersistenceAdapters;
  nowMs?: number;
}): Promise<
  | { ok: true; status: number; link: AffiliateLinkRecord }
  | { ok: false; status: number; code: string; error: string }
> {
  if (!String(params.adminUid || '').trim()) {
    return { ok: false, status: 403, code: 'ADMIN_REQUIRED', error: 'Identità amministratore richiesta.' };
  }
  if (!params.body || typeof params.body !== 'object') {
    return { ok: false, status: 400, code: 'INVALID_BODY', error: 'Payload link affiliato non valido.' };
  }
  if (hasForbiddenClientPaymentClaim(params.body)) {
    return {
      ok: false,
      status: 400,
      code: 'FORBIDDEN_PAYMENT_CLAIM',
      error: 'I link affiliati non supportano campi di pagamento o stato ordine.',
    };
  }
  const secretFinding = findForbiddenSecretInPayload(params.body);
  if (secretFinding) {
    return { ok: false, status: 400, code: 'FORBIDDEN_SECRET_CONTENT', error: secretFinding };
  }

  const hasPersistence = Boolean(params.adapters?.commitLinkAtomic) || isMarketplaceFirestoreConfigured(params.env);
  if (!hasPersistence) {
    return {
      ok: false,
      status: 503,
      code: 'AFFILIATE_DB_NOT_CONFIGURED',
      error: 'Firestore Service Account non configurato: impossibile salvare link affiliati.',
    };
  }

  const productId = typeof params.body.productId === 'string' ? params.body.productId.trim() : '';
  if (!isValidFirestoreDocId(productId)) {
    return { ok: false, status: 400, code: 'INVALID_PRODUCT_ID', error: 'productId mancante o non valido.' };
  }

  const partnerNetwork = typeof params.body.partnerNetwork === 'string' ? params.body.partnerNetwork.trim() : '';
  if (!partnerNetwork || partnerNetwork.length > 64) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_PARTNER_NETWORK',
      error: 'partnerNetwork obbligatorio (1..64 caratteri).',
    };
  }

  const category = typeof params.body.category === 'string' ? params.body.category.trim() : '';
  if (!category || category.length > 64) {
    return { ok: false, status: 400, code: 'INVALID_CATEGORY', error: 'category obbligatoria (1..64 caratteri).' };
  }

  const allowlist = resolveAllowedAffiliateDomains(params.env);
  const urlCheck = validateAffiliateTargetUrl(params.body.targetUrl, allowlist);
  if (urlCheck.ok === false && 'error' in urlCheck) {
    return { ok: false, status: 400, code: 'AFFILIATE_URL_REJECTED', error: urlCheck.error };
  }

  const trackingCheck = parseTrackingParam(params.body.trackingParam);
  if (trackingCheck.ok === false && 'error' in trackingCheck) {
    return { ok: false, status: 400, code: 'INVALID_TRACKING_PARAM', error: trackingCheck.error };
  }

  const countryCheck = normalizeCountryCode(params.body.countryCode);
  if (countryCheck.ok === false && 'error' in countryCheck) {
    return { ok: false, status: 400, code: 'INVALID_COUNTRY_CODE', error: countryCheck.error };
  }

  const currencyCheck = normalizeCurrencyRef(params.body.currencyRef);
  if (currencyCheck.ok === false && 'error' in currencyCheck) {
    return { ok: false, status: 400, code: 'INVALID_CURRENCY_REF', error: currencyCheck.error };
  }

  let priceRef: number | undefined;
  if (params.body.priceRef !== undefined && params.body.priceRef !== null && params.body.priceRef !== '') {
    const parsedPrice = Number(params.body.priceRef);
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0 || parsedPrice > 10_000_000) {
      return { ok: false, status: 400, code: 'INVALID_PRICE_REF', error: 'priceRef deve essere un numero positivo.' };
    }
    priceRef = Math.round(parsedPrice * 100) / 100;
  }

  const requestedId = typeof params.body.id === 'string' ? params.body.id.trim() : '';
  const linkId = requestedId || `aff_${crypto.randomBytes(10).toString('hex')}`;
  if (!isValidFirestoreDocId(linkId)) {
    return { ok: false, status: 400, code: 'INVALID_LINK_ID', error: 'ID link affiliato non valido.' };
  }

  const nowIso = new Date(params.nowMs ?? Date.now()).toISOString();
  const isActive = params.body.isActive === undefined ? true : Boolean(params.body.isActive);

  const link: AffiliateLinkRecord = {
    id: linkId,
    flow: 'AFFILIATE',
    productId,
    partnerNetwork,
    merchantDomain: urlCheck.domain,
    targetUrl: urlCheck.normalizedUrl,
    ...(trackingCheck.value ? { trackingParam: trackingCheck.value } : {}),
    category,
    ...(countryCheck.value ? { countryCode: countryCheck.value } : {}),
    isActive,
    ...(priceRef !== undefined ? { priceRef } : {}),
    ...(currencyCheck.value ? { currencyRef: currencyCheck.value } : {}),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const commitFn = params.adapters?.commitLinkAtomic || defaultCommitLinkAtomic;
  const commitRes = await commitFn({
    write: { type: 'createIfAbsent', link },
    env: params.env,
  });
  if (commitRes.ok === false && 'error' in commitRes) {
    return {
      ok: false,
      status: commitRes.status,
      code: commitRes.conflict ? 'LINK_ALREADY_EXISTS' : 'FIRESTORE_COMMIT_FAILED',
      error: commitRes.error,
    };
  }

  return { ok: true, status: 201, link };
}

export async function updateAffiliateLink(params: {
  linkId: string;
  body: Record<string, unknown>;
  adminUid: string;
  env: AffiliateEnv;
  adapters?: AffiliatePersistenceAdapters;
  nowMs?: number;
}): Promise<
  | { ok: true; link: AffiliateLinkRecord }
  | { ok: false; status: number; code: string; error: string }
> {
  if (!String(params.adminUid || '').trim()) {
    return { ok: false, status: 403, code: 'ADMIN_REQUIRED', error: 'Identità amministratore richiesta.' };
  }
  if (!isValidFirestoreDocId(params.linkId)) {
    return { ok: false, status: 400, code: 'INVALID_LINK_ID', error: 'linkId non valido.' };
  }
  if (!params.body || typeof params.body !== 'object') {
    return { ok: false, status: 400, code: 'INVALID_BODY', error: 'Payload aggiornamento non valido.' };
  }
  if (hasForbiddenClientPaymentClaim(params.body)) {
    return {
      ok: false,
      status: 400,
      code: 'FORBIDDEN_PAYMENT_CLAIM',
      error: 'Campi di pagamento non consentiti per link affiliati.',
    };
  }
  const secretFinding = findForbiddenSecretInPayload(params.body);
  if (secretFinding) {
    return { ok: false, status: 400, code: 'FORBIDDEN_SECRET_CONTENT', error: secretFinding };
  }

  const getLink = params.adapters?.getLinkWithMeta || defaultGetLinkWithMeta;
  const existingRes = await getLink(params.linkId, params.env);
  if (existingRes.ok === false && 'error' in existingRes) {
    return { ok: false, status: existingRes.status, code: 'FIRESTORE_READ_ERROR', error: existingRes.error };
  }
  if (!existingRes.record) {
    return { ok: false, status: 404, code: 'AFFILIATE_LINK_NOT_FOUND', error: 'Link affiliato non trovato.' };
  }

  const current = existingRes.record.link;
  const allowlist = resolveAllowedAffiliateDomains(params.env);

  let nextTargetUrl = current.targetUrl;
  let nextMerchantDomain = current.merchantDomain;
  if (params.body.targetUrl !== undefined) {
    const urlCheck = validateAffiliateTargetUrl(params.body.targetUrl, allowlist);
    if (urlCheck.ok === false && 'error' in urlCheck) {
      return { ok: false, status: 400, code: 'AFFILIATE_URL_REJECTED', error: urlCheck.error };
    }
    nextTargetUrl = urlCheck.normalizedUrl;
    nextMerchantDomain = urlCheck.domain;
  }

  let nextTrackingParam = current.trackingParam;
  if (params.body.trackingParam !== undefined) {
    const trackingCheck = parseTrackingParam(params.body.trackingParam);
    if (trackingCheck.ok === false && 'error' in trackingCheck) {
      return { ok: false, status: 400, code: 'INVALID_TRACKING_PARAM', error: trackingCheck.error };
    }
    nextTrackingParam = trackingCheck.value;
  }

  let nextCountryCode = current.countryCode;
  if (params.body.countryCode !== undefined) {
    const countryCheck = normalizeCountryCode(params.body.countryCode);
    if (countryCheck.ok === false && 'error' in countryCheck) {
      return { ok: false, status: 400, code: 'INVALID_COUNTRY_CODE', error: countryCheck.error };
    }
    nextCountryCode = countryCheck.value;
  }

  let nextCurrencyRef = current.currencyRef;
  if (params.body.currencyRef !== undefined) {
    const currencyCheck = normalizeCurrencyRef(params.body.currencyRef);
    if (currencyCheck.ok === false && 'error' in currencyCheck) {
      return { ok: false, status: 400, code: 'INVALID_CURRENCY_REF', error: currencyCheck.error };
    }
    nextCurrencyRef = currencyCheck.value;
  }

  let nextPriceRef = current.priceRef;
  if (params.body.priceRef !== undefined) {
    if (params.body.priceRef === null || params.body.priceRef === '') {
      nextPriceRef = undefined;
    } else {
      const parsed = Number(params.body.priceRef);
      if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 10_000_000) {
        return { ok: false, status: 400, code: 'INVALID_PRICE_REF', error: 'priceRef deve essere un numero positivo.' };
      }
      nextPriceRef = Math.round(parsed * 100) / 100;
    }
  }

  const nextCategory =
    typeof params.body.category === 'string' && params.body.category.trim()
      ? params.body.category.trim().slice(0, 64)
      : current.category;
  const nextPartner =
    typeof params.body.partnerNetwork === 'string' && params.body.partnerNetwork.trim()
      ? params.body.partnerNetwork.trim().slice(0, 64)
      : current.partnerNetwork;
  const nextIsActive =
    params.body.isActive !== undefined ? Boolean(params.body.isActive) : current.isActive;

  const updated: AffiliateLinkRecord = {
    id: current.id,
    flow: 'AFFILIATE',
    productId: current.productId,
    partnerNetwork: nextPartner,
    merchantDomain: nextMerchantDomain,
    targetUrl: nextTargetUrl,
    ...(nextTrackingParam ? { trackingParam: nextTrackingParam } : {}),
    category: nextCategory,
    ...(nextCountryCode ? { countryCode: nextCountryCode } : {}),
    isActive: nextIsActive,
    ...(nextPriceRef !== undefined ? { priceRef: nextPriceRef } : {}),
    ...(nextCurrencyRef ? { currencyRef: nextCurrencyRef } : {}),
    createdAt: current.createdAt,
    updatedAt: new Date(params.nowMs ?? Date.now()).toISOString(),
  };

  const commitFn = params.adapters?.commitLinkAtomic || defaultCommitLinkAtomic;
  const commitRes = await commitFn({
    write: {
      type: 'updateIfVersion',
      link: updated,
      expectedUpdateTime: existingRes.record.updateTime,
    },
    env: params.env,
  });
  if (commitRes.ok === false && 'error' in commitRes) {
    return {
      ok: false,
      status: commitRes.status,
      code: commitRes.conflict ? 'CONCURRENT_STATE_CONFLICT' : 'FIRESTORE_COMMIT_FAILED',
      error: commitRes.error,
    };
  }

  return { ok: true, link: updated };
}

export async function listAffiliateCatalogLinks(params: {
  productId?: string;
  category?: string;
  countryCode?: string;
  partnerNetwork?: string;
  activeOnly?: boolean;
  limit?: number;
  env: AffiliateEnv;
  adapters?: AffiliatePersistenceAdapters;
}): Promise<
  | { ok: true; links: AffiliateLinkRecord[] }
  | { ok: false; status: number; code: string; error: string }
> {
  const listFn = params.adapters?.listLinks || defaultListLinks;
  const boundedLimit = Math.max(1, Math.min(50, Math.floor(Number(params.limit) || 50)));
  const res = await listFn(params.env, boundedLimit);
  if (res.ok === false && 'error' in res) {
    return { ok: false, status: res.status, code: 'FIRESTORE_READ_ERROR', error: res.error };
  }

  const activeOnly = params.activeOnly !== false;
  const filterProduct = typeof params.productId === 'string' ? params.productId.trim() : '';
  const filterCategory = typeof params.category === 'string' ? params.category.trim().toLowerCase() : '';
  const filterCountry = typeof params.countryCode === 'string' ? params.countryCode.trim().toUpperCase() : '';
  const filterPartner = typeof params.partnerNetwork === 'string' ? params.partnerNetwork.trim().toLowerCase() : '';

  const filtered = res.items.filter((item) => {
    if (activeOnly && item.isActive !== true) return false;
    if (filterProduct && item.productId !== filterProduct) return false;
    if (filterCategory && String(item.category || '').toLowerCase() !== filterCategory) return false;
    if (filterCountry && filterCountry !== 'ALL' && filterCountry !== 'GLOBAL') {
      const itemCountry = String(item.countryCode || '').toUpperCase();
      if (itemCountry !== filterCountry && itemCountry !== 'GLOBAL' && itemCountry !== '') {
        return false;
      }
    }
    if (filterPartner && String(item.partnerNetwork || '').toLowerCase() !== filterPartner) return false;
    return true;
  });

  if (filterCountry && filterCountry !== 'ALL' && filterCountry !== 'GLOBAL') {
    filtered.sort((a, b) => {
      const aExact = String(a.countryCode || '').toUpperCase() === filterCountry ? 0 : 1;
      const bExact = String(b.countryCode || '').toUpperCase() === filterCountry ? 0 : 1;
      return aExact - bExact;
    });
  }

  return { ok: true, links: filtered };
}

export async function resolveAndTrackAffiliateClick(params: {
  linkId: string;
  countryCode?: unknown;
  referrerUrl?: unknown;
  userAgent?: unknown;
  env: AffiliateEnv;
  adapters?: AffiliatePersistenceAdapters;
  nowMs?: number;
}): Promise<
  | {
      ok: true;
      linkId: string;
      targetUrl: string;
      merchantDomain: string;
      partnerNetwork: string;
      clickId: string;
      tracked: boolean;
      deduplicated: boolean;
    }
  | { ok: false; status: number; code: string; error: string }
> {
  if (!isValidFirestoreDocId(params.linkId)) {
    return { ok: false, status: 400, code: 'INVALID_LINK_ID', error: 'linkId non valido.' };
  }

  const getLink = params.adapters?.getLinkWithMeta || defaultGetLinkWithMeta;
  const linkRes = await getLink(params.linkId, params.env);
  if (linkRes.ok === false && 'error' in linkRes) {
    return { ok: false, status: linkRes.status, code: 'FIRESTORE_READ_ERROR', error: linkRes.error };
  }
  if (!linkRes.record) {
    return { ok: false, status: 404, code: 'AFFILIATE_LINK_NOT_FOUND', error: 'Link affiliato non trovato.' };
  }

  const link = linkRes.record.link;
  if (link.isActive !== true) {
    return { ok: false, status: 410, code: 'AFFILIATE_LINK_INACTIVE', error: 'Link affiliato disattivato.' };
  }

  const allowlist = resolveAllowedAffiliateDomains(params.env);
  const composed = appendSafeTrackingParam(link.targetUrl, link.trackingParam, allowlist);
  if (composed.ok === false && 'error' in composed) {
    return {
      ok: false,
      status: 403,
      code: 'AFFILIATE_URL_REJECTED',
      error: composed.error,
    };
  }

  const nowMs = params.nowMs ?? Date.now();
  const windowBucket = Math.floor(nowMs / CLICK_DEDUP_WINDOW_MS);
  const uaHash = hashUserAgent(params.userAgent);
  const dedupHash = crypto
    .createHash('sha256')
    .update(`${link.id}|${uaHash || 'anonymous'}|${windowBucket}`)
    .digest('hex');
  const clickId = `clk_${dedupHash.slice(0, 24)}`;

  const countryCheck = normalizeCountryCode(params.countryCode);
  const safeCountry = countryCheck.ok ? countryCheck.value : undefined;
  const referrerDomain = extractReferrerDomain(params.referrerUrl);

  const clickRecord: AffiliateClickRecord = {
    id: clickId,
    flow: 'AFFILIATE',
    linkId: link.id,
    ...(safeCountry ? { countryCode: safeCountry } : {}),
    ...(referrerDomain ? { referrerDomain } : {}),
    ...(uaHash ? { userAgentHash: uaHash } : {}),
    dedupHash,
    clickedAt: new Date(nowMs).toISOString(),
  };

  const createClick = params.adapters?.createClickIfAbsent || defaultCreateClickIfAbsent;
  const writeRes = await createClick({ click: clickRecord, env: params.env });

  if (!writeRes.ok && writeRes.status === 503) {
    return {
      ok: false,
      status: 503,
      code: 'AFFILIATE_DB_NOT_CONFIGURED',
      error: writeRes.error || 'Firestore non configurato per il tracking affiliato.',
    };
  }

  const deduplicated = Boolean(writeRes.alreadyExists || writeRes.status === 409);
  if (!writeRes.ok && !deduplicated) {
    return {
      ok: false,
      status: writeRes.status || 502,
      code: 'AFFILIATE_CLICK_WRITE_FAILED',
      error: writeRes.error || 'Impossibile registrare il click affiliato.',
    };
  }

  return {
    ok: true,
    linkId: link.id,
    targetUrl: composed.url,
    merchantDomain: link.merchantDomain,
    partnerNetwork: link.partnerNetwork,
    clickId,
    tracked: writeRes.ok,
    deduplicated,
  };
}

export async function getAffiliateStatsForAdmin(params: {
  linkId?: string;
  env: AffiliateEnv;
  adapters?: AffiliatePersistenceAdapters;
}): Promise<
  | {
      ok: true;
      totalLinks: number;
      activeLinks: number;
      totalClicks: number;
      clicksByLink: Record<string, number>;
      clicksByCountry: Record<string, number>;
      clicksByNetwork: Record<string, number>;
    }
  | { ok: false; status: number; code: string; error: string }
> {
  if (params.linkId && !isValidFirestoreDocId(params.linkId)) {
    return { ok: false, status: 400, code: 'INVALID_LINK_ID', error: 'linkId non valido.' };
  }

  const listLinksFn = params.adapters?.listLinks || defaultListLinks;
  const listClicksFn = params.adapters?.listClicks || defaultListClicks;

  const [linksRes, clicksRes] = await Promise.all([
    listLinksFn(params.env, 50),
    listClicksFn(params.linkId || null, params.env, 50),
  ]);

  if (linksRes.ok === false && 'error' in linksRes) {
    return { ok: false, status: linksRes.status, code: 'FIRESTORE_READ_ERROR', error: linksRes.error };
  }
  if (clicksRes.ok === false && 'error' in clicksRes) {
    return { ok: false, status: clicksRes.status, code: 'FIRESTORE_READ_ERROR', error: clicksRes.error };
  }

  const networkByLinkId = new Map<string, string>();
  let activeLinks = 0;
  for (const l of linksRes.items) {
    networkByLinkId.set(l.id, l.partnerNetwork);
    if (l.isActive) activeLinks++;
  }

  const clicksByLink: Record<string, number> = {};
  const clicksByCountry: Record<string, number> = {};
  const clicksByNetwork: Record<string, number> = {};

  for (const c of clicksRes.items) {
    clicksByLink[c.linkId] = (clicksByLink[c.linkId] || 0) + 1;
    if (c.countryCode) {
      clicksByCountry[c.countryCode] = (clicksByCountry[c.countryCode] || 0) + 1;
    }
    const netName = networkByLinkId.get(c.linkId) || 'unknown';
    clicksByNetwork[netName] = (clicksByNetwork[netName] || 0) + 1;
  }

  return {
    ok: true,
    totalLinks: linksRes.items.length,
    activeLinks,
    totalClicks: clicksRes.items.length,
    clicksByLink,
    clicksByCountry,
    clicksByNetwork,
  };
}
