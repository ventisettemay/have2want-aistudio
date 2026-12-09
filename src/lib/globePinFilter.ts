// FILTRO RIGOROSO PIN SUL GLOBO 3D (195 PAESI)
// Sul Globo devono apparire ESCLUSIVAMENTE i PIN degli utenti interni autenticati tramite Pi SDK
// e dei paganti/sponsor approvati in H2W (zero segnaposti esterni o demo statici sul pianeta).

import { getListingOriginBadge } from './listingOrigin';
import { isSafeCoordinates } from './invertedTNavigation';
import { isGlobePresenceVisible } from './privacyConsent';

function extractLatLng(obj: any): { lat: number; lng: number } {
  const rawLat = obj?.lat ?? obj?.coords?.lat;
  const rawLng = obj?.lng ?? obj?.coords?.lng;
  return { lat: Number(rawLat), lng: Number(rawLng) };
}

export function isApprovedGlobeListingPin(listing: any): boolean {
  if (!listing) return false;
  const { lat, lng } = extractLatLng(listing);
  if (!isSafeCoordinates(lat, lng)) return false;

  const origin = getListingOriginBadge(listing);
  if (origin.isExternal || origin.isDemo) {
    return false;
  }

  return Boolean(
    listing.piAuthenticated === true ||
      listing.piUid ||
      listing.ownerUid ||
      listing.approvedH2W === true ||
      listing.author?.piUid ||
      listing.author?.isPioneerVerified === true
  );
}

export function isApprovedGlobeMerchantPin(biz: any): boolean {
  if (!biz) return false;
  const { lat, lng } = extractLatLng(biz);
  if (!isSafeCoordinates(lat, lng)) return false;
  if (biz.isExternal === true || biz.source_type === 'external' || biz.isDemo === true) {
    return false;
  }

  return Boolean(
    biz.approvedH2W === true ||
      biz.isApproved === true ||
      biz.piAuthenticated === true ||
      biz.piUid ||
      biz.ownerUid ||
      biz.createdInApp === true ||
      biz.paymentTxId
  );
}

export function isApprovedGlobeChatUserPin(user: any): boolean {
  if (!user) return false;
  if (!isGlobePresenceVisible()) return false;
  const { lat, lng } = extractLatLng(user);
  if (!isSafeCoordinates(lat, lng)) return false;
  if (user.isExternal === true || user.isDemo === true) return false;

  return Boolean(user.piUid || user.piAuthenticated === true || user.ownerUid);
}
