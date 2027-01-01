import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { publishShopToCloud, saveKmZeroProductToCloud } from './firestoreService';

export type MerchantActivityType =
  | 'negozio'
  | 'ambulante'
  | 'artigiano'
  | 'trasportatore'
  | 'produttore';

export interface MerchantActivityOption {
  id: MerchantActivityType;
  label: string;
  hint: string;
}

export const MERCHANT_ACTIVITY_OPTIONS: MerchantActivityOption[] = [
  {
    id: 'negozio',
    label: 'Negozio Fisso',
    hint: 'Bottega, ristorante, locale o punto vendita fisso',
  },
  {
    id: 'ambulante',
    label: 'Ambulante / Banco Mobile',
    hint: 'Mercati rionali, food truck, vendita itinerante',
  },
  {
    id: 'artigiano',
    label: 'Artigiano / Muratore / Tecnico',
    hint: 'Lavori edili, riparazioni, impianti, servizi a domicilio',
  },
  {
    id: 'trasportatore',
    label: 'Trasportatore / Corriere',
    hint: 'Consegne locali, tratte e trasporti su richiesta',
  },
  {
    id: 'produttore',
    label: 'Produttore Agricolo / Ittico Km 0',
    hint: 'Raccolto diretto, pescato locale, azienda agricola',
  },
];

export const EXCLUSIVE_FOUNDER_CATEGORIES = [
  'artigianato',
  'ristorazione',
  'bio_agricoltura',
  'tecnologia',
  'ospitalita',
] as const;

export type ExclusiveFounderCategory = (typeof EXCLUSIVE_FOUNDER_CATEGORIES)[number];

export const EXCLUSIVE_CATEGORY_LABELS: Record<ExclusiveFounderCategory, string> = {
  artigianato: 'Artigianato & Riparazioni',
  ristorazione: 'Ristorazione & Bar',
  bio_agricoltura: 'Agricoltura & KM0',
  tecnologia: 'Informatica & Elettronica',
  ospitalita: 'Ospitalità & B&B',
};

export const EXCLUSIVE_TRIAL_DAYS = 30;
export const EXCLUSIVE_TRUST_DISCOUNT_PERCENT = 50;

export interface ExclusiveCategoryFounderRecord {
  category: ExclusiveFounderCategory;
  countryCode?: string;
  shopId: string;
  ownerUid: string;
  businessName?: string;
  activityType?: string;
  city?: string;
  extraDiscountPercent: number;
  trialDays: number;
  trialStartedAt: string;
  trialEndsAt: string;
  createdAt?: string;
}

export type ExclusiveFoundersMap = Partial<Record<ExclusiveFounderCategory, ExclusiveCategoryFounderRecord>>;

export function normalizeExclusiveCountryCode(raw?: string | null): string {
  const norm = String(raw || '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(norm) ? norm : 'GLOBAL';
}

export function buildExclusiveFounderDocId(
  category: ExclusiveFounderCategory,
  countryCode?: string | null
): string {
  const cc = normalizeExclusiveCountryCode(countryCode);
  return cc !== 'GLOBAL' ? `${cc}__${category}` : category;
}

function parseFounderDoc(
  docId: string,
  data: Record<string, any>
): { category: ExclusiveFounderCategory; countryCode: string; record: ExclusiveCategoryFounderRecord } | null {
  if (!data?.shopId || !data?.ownerUid) return null;
  let parsedCountry = normalizeExclusiveCountryCode(data.countryCode);
  let parsedCategory: unknown = data.category || docId;
  if (docId.includes('__')) {
    const [prefix, suffix] = docId.split('__');
    if (/^[A-Z]{2}$/.test(prefix)) parsedCountry = prefix;
    if (isExclusiveFounderCategory(suffix)) parsedCategory = suffix;
  }
  if (!isExclusiveFounderCategory(parsedCategory)) return null;
  return {
    category: parsedCategory,
    countryCode: parsedCountry,
    record: {
      category: parsedCategory,
      countryCode: parsedCountry !== 'GLOBAL' ? parsedCountry : undefined,
      shopId: String(data.shopId),
      ownerUid: String(data.ownerUid),
      businessName: data.businessName ? String(data.businessName) : undefined,
      activityType: data.activityType ? String(data.activityType) : undefined,
      city: data.city ? String(data.city) : undefined,
      extraDiscountPercent: Number(data.extraDiscountPercent ?? EXCLUSIVE_TRUST_DISCOUNT_PERCENT),
      trialDays: Number(data.trialDays ?? EXCLUSIVE_TRIAL_DAYS),
      trialStartedAt: String(data.trialStartedAt || ''),
      trialEndsAt: String(data.trialEndsAt || ''),
      createdAt: data.createdAt ? String(data.createdAt) : undefined,
    },
  };
}

export function isExclusiveFounderCategory(value: unknown): value is ExclusiveFounderCategory {
  return (
    typeof value === 'string' &&
    (EXCLUSIVE_FOUNDER_CATEGORIES as readonly string[]).includes(value)
  );
}

function stripUndefined(obj: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

export function subscribeToExclusiveCategoryFounders(
  onUpdate: (founders: ExclusiveFoundersMap) => void,
  countryCode?: string | null
): () => void {
  const path = 'exclusive_category_founders';
  const targetCountry = normalizeExclusiveCountryCode(countryCode);
  try {
    const q = query(collection(db, path), limit(200));
    return onSnapshot(
      q,
      (snapshot) => {
        const next: ExclusiveFoundersMap = {};
        snapshot.forEach((snap) => {
          const parsed = parseFounderDoc(snap.id, snap.data() as Record<string, any>);
          if (!parsed) return;
          if (parsed.countryCode !== targetCountry) return;
          next[parsed.category] = parsed.record;
        });
        onUpdate(next);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path, { silentReturn: true });
      }
    );
  } catch {
    return () => {};
  }
}

export async function fetchExclusiveCategoryFounders(
  countryCode?: string | null
): Promise<ExclusiveFoundersMap> {
  const path = 'exclusive_category_founders';
  const targetCountry = normalizeExclusiveCountryCode(countryCode);
  try {
    const snap = await getDocs(query(collection(db, path), limit(200)));
    const next: ExclusiveFoundersMap = {};
    snap.forEach((docSnap) => {
      const parsed = parseFounderDoc(docSnap.id, docSnap.data() as Record<string, any>);
      if (!parsed) return;
      if (parsed.countryCode !== targetCountry) return;
      next[parsed.category] = parsed.record;
    });
    return next;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path, { silentReturn: true });
    return {};
  }
}

export async function claimExclusiveCategoryFounderSlot(params: {
  category: string;
  countryCode?: string | null;
  shop: Record<string, any>;
}): Promise<
  | { claimed: true; record: ExclusiveCategoryFounderRecord; shop: Record<string, any> }
  | { claimed: false; reason: 'invalid_category' | 'auth_required' | 'already_claimed' | 'transaction_failed'; existingFounder?: ExclusiveCategoryFounderRecord }
> {
  if (!isExclusiveFounderCategory(params.category)) {
    return { claimed: false, reason: 'invalid_category' };
  }
  const authenticatedUid = auth.currentUser?.uid;
  if (!authenticatedUid) {
    return { claimed: false, reason: 'auth_required' };
  }

  const category = params.category;
  const targetCountry = normalizeExclusiveCountryCode(params.countryCode ?? params.shop?.countryCode);
  const founderDocId = buildExclusiveFounderDocId(category, targetCountry);
  const shopId = String(params.shop?.id || generateValidShopId('biz'));
  const founderPath = `exclusive_category_founders/${founderDocId}`;

  try {
    const result = await runTransaction(db, async (tx) => {
      const founderRef = doc(db, 'exclusive_category_founders', founderDocId);
      const shopRef = doc(db, 'shops', shopId);
      const existingSnap = await tx.get(founderRef);
      if (existingSnap.exists()) {
        const existingData = existingSnap.data() as Record<string, any>;
        return {
          claimed: false as const,
          reason: 'already_claimed' as const,
          existingFounder: {
            category,
            countryCode: targetCountry !== 'GLOBAL' ? targetCountry : undefined,
            shopId: String(existingData.shopId || ''),
            ownerUid: String(existingData.ownerUid || ''),
            businessName: existingData.businessName ? String(existingData.businessName) : undefined,
            activityType: existingData.activityType ? String(existingData.activityType) : undefined,
            city: existingData.city ? String(existingData.city) : undefined,
            extraDiscountPercent: Number(existingData.extraDiscountPercent ?? EXCLUSIVE_TRUST_DISCOUNT_PERCENT),
            trialDays: Number(existingData.trialDays ?? EXCLUSIVE_TRIAL_DAYS),
            trialStartedAt: String(existingData.trialStartedAt || ''),
            trialEndsAt: String(existingData.trialEndsAt || ''),
          },
        };
      }

      const nowMs = Date.now();
      const trialStartedAt = new Date(nowMs).toISOString();
      const trialEndsAt = new Date(
        nowMs + EXCLUSIVE_TRIAL_DAYS * 24 * 60 * 60 * 1000
      ).toISOString();

      const founderRecord: ExclusiveCategoryFounderRecord = {
        category,
        ...(targetCountry !== 'GLOBAL' ? { countryCode: targetCountry } : {}),
        shopId,
        ownerUid: authenticatedUid,
        businessName: String(params.shop?.name || '').trim().slice(0, 200) || 'Attività',
        activityType: String(params.shop?.activityType || 'negozio').slice(0, 64),
        city: String(params.shop?.city || '').trim().slice(0, 120),
        extraDiscountPercent: EXCLUSIVE_TRUST_DISCOUNT_PERCENT,
        trialDays: EXCLUSIVE_TRIAL_DAYS,
        trialStartedAt,
        trialEndsAt,
        createdAt: trialStartedAt,
      };

      const shopPayload = stripUndefined({
        ...params.shop,
        id: shopId,
        ownerUid: authenticatedUid,
        ...(targetCountry !== 'GLOBAL' ? { countryCode: targetCountry } : {}),
        exclusiveCategoryFounder: true,
        exclusiveCategory: category,
        exclusiveDiscountPercent: EXCLUSIVE_TRUST_DISCOUNT_PERCENT,
        trialDays: EXCLUSIVE_TRIAL_DAYS,
        trialStartedAt,
        trialEndsAt,
        publicPageDisabled: false,
        updatedAt: trialStartedAt,
        serverTimestamp: serverTimestamp(),
      });

      tx.set(shopRef, shopPayload, { merge: true });
      tx.set(
        founderRef,
        stripUndefined({
          ...founderRecord,
          serverTimestamp: serverTimestamp(),
        })
      );

      return {
        claimed: true as const,
        record: founderRecord,
        shop: shopPayload,
      };
    });

    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, founderPath, { silentReturn: true });
    return { claimed: false, reason: 'transaction_failed' };
  }
}

export function getShopTrialRemainingDays(trialEndsAt?: string | null): number | null {
  if (!trialEndsAt) return null;
  const endMs = Date.parse(String(trialEndsAt));
  if (!Number.isFinite(endMs)) return null;
  const diff = endMs - Date.now();
  if (diff <= 0) return 0;
  return Math.max(1, Math.ceil(diff / (24 * 60 * 60 * 1000)));
}

export function isShopExclusiveTrialActive(shop?: Record<string, any> | null): boolean {
  if (!shop || !shop.exclusiveCategoryFounder || shop.publicPageDisabled === true) {
    return false;
  }
  if (!shop.trialEndsAt) return true;
  const endMs = Date.parse(String(shop.trialEndsAt));
  return !Number.isFinite(endMs) || endMs > Date.now();
}

export function getShopPublicAccessState(shop?: Record<string, any> | null): {
  allowed: boolean;
  reason?: 'category_locked' | 'trial_expired';
  remainingDays: number | null;
} {
  if (!shop) {
    return { allowed: false, reason: 'category_locked', remainingDays: null };
  }
  if (shop.publicPageDisabled === true) {
    return { allowed: false, reason: 'category_locked', remainingDays: 0 };
  }
  const remainingDays = getShopTrialRemainingDays(shop.trialEndsAt);
  if (remainingDays === 0) {
    return { allowed: false, reason: 'trial_expired', remainingDays: 0 };
  }
  return { allowed: true, remainingDays };
}

export function generateValidShopId(prefix = 'biz'): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '') || 'biz';
  let suffix = '';
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') {
    suffix = c.randomUUID().replace(/-/g, '').slice(0, 6);
  } else {
    suffix = Math.floor(100000 + (Date.now() % 900000)).toString(36);
  }
  return `${safePrefix}_${Date.now()}_${suffix}`;
}

export function buildMerchantPublicUrls(shopId: string, originOverride?: string): {
  publicPath: string;
  publicUrl: string;
  manifestPath: string;
  qrSvgPath: string;
} {
  const safeId = encodeURIComponent(String(shopId || '').trim());
  const publicPath = `/negozio/${safeId}`;
  const origin =
    originOverride?.replace(/\/+$/, '') ||
    (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '');
  return {
    publicPath,
    publicUrl: origin ? `${origin}${publicPath}` : publicPath,
    manifestPath: `${publicPath}/manifest.webmanifest`,
    qrSvgPath: `/api/shop/public/${safeId}/qr.svg`,
  };
}

export function getMerchantActivityLabel(activityType?: string | null): string {
  const key = String(activityType || '').trim().toLowerCase();
  const match = MERCHANT_ACTIVITY_OPTIONS.find((item) => item.id === key);
  return match ? match.label : 'Negozio Fisso';
}

export async function syncMerchantShopFromPhone(
  shop: Record<string, any>,
  updates: {
    city?: string;
    itineraryNote?: string;
    isAvailableToday?: boolean;
    hours?: string;
    description?: string;
    promo?: string;
    activityType?: MerchantActivityType;
  }
): Promise<boolean> {
  if (!shop?.id || !shop?.name) return false;
  if (!auth.currentUser?.uid) return false;

  const merged = {
    ...shop,
    ...updates,
    id: String(shop.id),
    name: String(shop.name),
    publicPath: `/negozio/${encodeURIComponent(String(shop.id))}`,
    updatedAt: new Date().toISOString(),
  };
  return publishShopToCloud(merged);
}

export async function syncMerchantProductFromPhone(
  product: Record<string, any>,
  updates: {
    name?: string;
    location?: string;
    description?: string;
    pricePi?: number;
  }
): Promise<boolean> {
  if (!product?.id || !auth.currentUser?.uid) return false;

  const allowedKeys = [
    'id',
    'ownerUid',
    'name',
    'description',
    'imageUrl',
    'category',
    'location',
    'lat',
    'lng',
    'pricePi',
    'merchantId',
    'sku',
    'ean',
    'partNumber',
    'isDemo',
    'createdAt',
    'updatedAt',
  ] as const;

  const payload: Record<string, any> = {};
  for (const key of allowedKeys) {
    if (product[key] !== undefined) {
      payload[key] = product[key];
    }
  }
  if (updates.name !== undefined) payload.name = updates.name;
  if (updates.location !== undefined) payload.location = updates.location;
  if (updates.description !== undefined) payload.description = updates.description;
  if (updates.pricePi !== undefined) payload.pricePi = updates.pricePi;
  payload.id = String(product.id);
  payload.updatedAt = new Date().toISOString();

  return saveKmZeroProductToCloud(payload);
}

export async function copyPublicShopLink(shopId: string): Promise<string | null> {
  const { publicUrl } = buildMerchantPublicUrls(shopId);
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(publicUrl);
      return publicUrl;
    }
  } catch {
    // ignore clipboard restrictions
  }
  return null;
}

export async function sharePublicShopPage(
  shopId: string,
  shopName: string
): Promise<'shared' | 'copied' | 'unavailable'> {
  const { publicUrl } = buildMerchantPublicUrls(shopId);
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      await navigator.share({
        title: shopName || 'Vetrina HAVE2WANT PLUS',
        url: publicUrl,
      });
      return 'shared';
    }
  } catch {
    // fallback to copy
  }
  const copied = await copyPublicShopLink(shopId);
  return copied ? 'copied' : 'unavailable';
}
