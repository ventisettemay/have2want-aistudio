// Identità del negozio: un solo documento per esercente, per costruzione.
// L'id deriva dall'uid Firebase (a sua volta derivato dal Pi uid), quindi non
// cambia mai: il QR che ne deriva è stabile.

export const SHOP_ID_PREFIX = 'shop_';
const SHOP_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const UID_MAX = 64;

export function normalizeShopOwnerUid(rawUid: string): string {
  return String(rawUid || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, UID_MAX);
}

export function buildShopId(rawUid: string): string {
  const uid = normalizeShopOwnerUid(rawUid);
  if (!uid) return '';
  const id = `${SHOP_ID_PREFIX}${uid}`;
  return SHOP_ID_PATTERN.test(id) ? id : '';
}
