import type { ListingLifecycleRecord } from '@/types';

export const DEFAULT_LISTING_EXPIRY_DAYS = 30 as const;
export const LISTING_EXPIRY_OPTIONS = [15, 30] as const;
export type ListingExpiryDays = (typeof LISTING_EXPIRY_OPTIONS)[number];

export const LISTING_LIFECYCLES_STORAGE_KEY = 'h2w_listing_lifecycles';
const DAY_MS = 24 * 60 * 60 * 1000;

export function normalizeListingExpiryDays(days?: number): ListingExpiryDays {
  return days === 15 ? 15 : DEFAULT_LISTING_EXPIRY_DAYS;
}

export function computeListingExpiryIso(
  days: number = DEFAULT_LISTING_EXPIRY_DAYS,
  fromDateMs: number = Date.now()
): string {
  const safeDays = normalizeListingExpiryDays(days);
  return new Date(fromDateMs + safeDays * DAY_MS).toISOString();
}

export function getListingDaysRemaining(
  expiresAt?: string,
  nowMs: number = Date.now()
): number {
  if (!expiresAt) return DEFAULT_LISTING_EXPIRY_DAYS;
  const parsed = Date.parse(expiresAt);
  if (!Number.isFinite(parsed)) return DEFAULT_LISTING_EXPIRY_DAYS;
  return Math.max(0, Math.ceil((parsed - nowMs) / DAY_MS));
}

export function createListingLifecycleMeta(
  listingId: string,
  days: number = DEFAULT_LISTING_EXPIRY_DAYS,
  autoRenewEnabled: boolean = false,
  nowMs: number = Date.now()
): ListingLifecycleRecord {
  const expiryDays = normalizeListingExpiryDays(days);
  const publishedAt = new Date(nowMs).toISOString();
  const expiresAt = computeListingExpiryIso(expiryDays, nowMs);
  const daysRemaining = getListingDaysRemaining(expiresAt, nowMs);
  return {
    listingId,
    publishedAt,
    expiresAt,
    expiryDays,
    autoRenewEnabled,
    notificationSent5DaysBefore: false,
    daysRemaining,
    status: daysRemaining <= 0 ? 'scaduto_disattivato' : daysRemaining <= 5 ? 'in_scadenza' : 'attivo',
  };
}

export function loadSavedLifecycles(): Record<string, ListingLifecycleRecord> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(LISTING_LIFECYCLES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveLifecyclesMap(map: Record<string, ListingLifecycleRecord>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(LISTING_LIFECYCLES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function saveListingLifecycleRecord(record: ListingLifecycleRecord): void {
  const current = loadSavedLifecycles();
  current[record.listingId] = record;
  saveLifecyclesMap(current);
}
