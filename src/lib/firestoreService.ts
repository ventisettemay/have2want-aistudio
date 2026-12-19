import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  onSnapshot,
  query,
  limit,
  orderBy,
  where,
  serverTimestamp,
  deleteField,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { HaveWantListing } from '../types';

const LISTINGS_COLLECTION = 'listings';
const SHOPS_COLLECTION = 'shops';
const WALLETS_COLLECTION = 'wallets';
const GUIDES_COLLECTION = 'guides';
const ABUSE_REPORTS_COLLECTION = 'abuse_reports';
const ORDERS_COLLECTION = 'marketplace_orders';
const DEFIANCE_POSTS_COLLECTION = 'defiance_posts';
const TRACKTRICK_REPORTS_COLLECTION = 'tracktrick_reports';
const VERIFIED_REVIEWS_COLLECTION = 'verified_reviews';
const REVIEW_DISPUTES_COLLECTION = 'review_disputes';
const MODERATION_LOGS_COLLECTION = 'moderation_logs';
const PI_IDENTITIES_COLLECTION = 'pi_identities';
const USER_ENTITLEMENTS_COLLECTION = 'user_entitlements';
const PLAN_PURCHASES_COLLECTION = 'plan_purchases';

const knownExistingCloudWallets = new Set<string>();

// Helper per rimuovere campi undefined (Firestore non accetta valori undefined)
function cleanData(obj: any): any {
  if (obj === null || obj === undefined) return null;
  if (typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(cleanData);

  const cleaned: Record<string, any> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val !== undefined) {
      cleaned[key] = cleanData(val);
    }
  }
  return cleaned;
}

/**
 * Normalizza un ID utente/username per usarlo in sicurezza come ID documento Firestore
 */
export function normalizeWalletId(rawId?: string | null): string {
  const cleaned = (rawId || 'pioneer_default')
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 64);
  return cleaned || 'pioneer_default';
}

function generateFirestoreSuffix(len = 6): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') {
    return c.randomUUID().replace(/-/g, '').slice(0, len);
  }
  const bytes = new Uint8Array(Math.ceil(len / 2));
  c.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').slice(0, len);
}

/**
 * Ascolta in tempo reale tutti gli annunci pubblicati sul Cloud Firestore
 */
export function subscribeToCloudListings(
  onUpdate: (cloudListings: HaveWantListing[]) => void
): () => void {
  try {
    const q = query(collection(db, LISTINGS_COLLECTION), limit(150));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items: HaveWantListing[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          if (data && data.title) {
            const { handshake_pin: _strippedPin, ...safeData } = data as Record<string, any>;
            items.push({
              id: docSnap.id,
              ...safeData,
            } as HaveWantListing);
          }
        });
        onUpdate(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, LISTINGS_COLLECTION, {
          silentReturn: true,
        });
      }
    );
    return unsubscribe;
  } catch (err) {
    console.warn('Errore inizializzazione listener Firestore:', err);
    return () => {};
  }
}

/**
 * Salva e pubblica un annuncio sul Cloud Firebase Firestore in tempo reale.
 * Richiede autenticazione Firebase (`request.auth.uid`) lato firestore.rules.
 */
export async function publishListingToCloud(listing: HaveWantListing): Promise<boolean> {
  const authenticatedUid = auth.currentUser?.uid;
  const docId = listing.id || `h2w_${Date.now()}_${generateFirestoreSuffix(5)}`;
  const path = `${LISTINGS_COLLECTION}/${docId}`;

  if (!authenticatedUid) {
    console.warn('[Firestore] Utente non autenticato su Firebase Auth: annuncio salvato solo in locale.');
    return false;
  }

  try {
    const docRef = doc(db, LISTINGS_COLLECTION, docId);
    const isDiscrete = Boolean((listing as any).privacy_mode_active || (listing as any).is_discrete_mode);
    const sanitized: Record<string, any> = {
      ...listing,
      id: docId,
      ownerUid: authenticatedUid,
      cloudSynced: true,
      updatedAt: new Date().toISOString(),
      serverTimestamp: serverTimestamp(),
    };
    if (isDiscrete) {
      sanitized.lat = (listing as any).displayLat ?? listing.lat;
      sanitized.lng = (listing as any).displayLng ?? listing.lng;
      delete sanitized.exact_lat;
      delete sanitized.exact_lng;
    }

    const payload = cleanData(sanitized);
    if (isDiscrete) {
      payload.exact_lat = deleteField();
      payload.exact_lng = deleteField();
    }

    await setDoc(docRef, payload, { merge: true });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, { silentReturn: true });
    return false;
  }
}

/**
 * Aggiorna campi parziali di un annuncio su Firestore (es. handshake, visibilità, sospensione)
 */
export async function updateListingInCloud(
  listingId: string,
  updates: Record<string, any>
): Promise<boolean> {
  if (!listingId) return false;
  if (!auth.currentUser?.uid) {
    return false;
  }
  const path = `${LISTINGS_COLLECTION}/${listingId}`;
  try {
    const docRef = doc(db, LISTINGS_COLLECTION, listingId);
    const payload = cleanData({
      ...updates,
      updatedAt: new Date().toISOString(),
      serverTimestamp: serverTimestamp(),
    });
    await setDoc(docRef, payload, { merge: true });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path, { silentReturn: true });
    return false;
  }
}

/**
 * Persiste e ascolta i negozi / attività sponsorizzate su Cloud Firestore
 */
export async function publishShopToCloud(shop: Record<string, any>): Promise<boolean> {
  if (!shop || !shop.name) return false;
  const authenticatedUid = auth.currentUser?.uid;
  if (!authenticatedUid) {
    console.warn('[Firestore] Utente non autenticato su Firebase Auth: negozio salvato solo in locale.');
    return false;
  }
  const shopId = shop.id || `biz_${Date.now()}_${generateFirestoreSuffix(4)}`;
  const path = `${SHOPS_COLLECTION}/${shopId}`;
  try {
    const docRef = doc(db, SHOPS_COLLECTION, shopId);
    await setDoc(
      docRef,
      cleanData({
        ...shop,
        id: shopId,
        ownerUid: authenticatedUid,
        updatedAt: new Date().toISOString(),
        serverTimestamp: serverTimestamp(),
      }),
      { merge: true }
    );
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, { silentReturn: true });
    return false;
  }
}

export function subscribeToCloudShops(
  onUpdate: (shops: any[]) => void
): () => void {
  try {
    const q = query(collection(db, SHOPS_COLLECTION), limit(100));
    return onSnapshot(
      q,
      (snapshot) => {
        const items: any[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          if (data && data.name) {
            items.push({ id: docSnap.id, ...data });
          }
        });
        onUpdate(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, SHOPS_COLLECTION, { silentReturn: true });
      }
    );
  } catch {
    return () => {};
  }
}

export async function saveVerifiedReviewToCloud(review: Record<string, any>): Promise<boolean> {
  const authenticatedUid = auth.currentUser?.uid;
  const reviewId = String(review?.id || '').trim();
  if (!authenticatedUid || !reviewId) return false;
  const path = `${VERIFIED_REVIEWS_COLLECTION}/${reviewId}`;
  try {
    await setDoc(
      doc(db, VERIFIED_REVIEWS_COLLECTION, reviewId),
      cleanData({
        ...review,
        id: reviewId,
        buyerUid: authenticatedUid,
        updatedAt: new Date().toISOString(),
        serverTimestamp: serverTimestamp(),
      }),
      { merge: true }
    );
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, { silentReturn: true });
    return false;
  }
}

export function subscribeToVerifiedReviews(
  onUpdate: (reviews: Record<string, any>[]) => void
): () => void {
  try {
    const q = query(
      collection(db, VERIFIED_REVIEWS_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(200)
    );
    return onSnapshot(
      q,
      (snap) => onUpdate(snap.docs.map((d) => ({ ...d.data(), id: d.id }))),
      (err) => {
        handleFirestoreError(err, OperationType.LIST, VERIFIED_REVIEWS_COLLECTION, {
          silentReturn: true,
        });
      }
    );
  } catch {
    return () => {};
  }
}

export async function saveReviewDisputeToCloud(dispute: Record<string, any>): Promise<boolean> {
  const authenticatedUid = auth.currentUser?.uid;
  const disputeId = String(dispute?.id || '').trim();
  if (!authenticatedUid || !disputeId) return false;
  const path = `${REVIEW_DISPUTES_COLLECTION}/${disputeId}`;
  try {
    await setDoc(
      doc(db, REVIEW_DISPUTES_COLLECTION, disputeId),
      cleanData({
        ...dispute,
        id: disputeId,
        openedByUid: dispute.openedByUid || authenticatedUid,
        updatedAt: new Date().toISOString(),
        serverTimestamp: serverTimestamp(),
      }),
      { merge: true }
    );
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, { silentReturn: true });
    return false;
  }
}

export function subscribeToReviewDisputes(
  onUpdate: (disputes: Record<string, any>[]) => void
): () => void {
  const authenticatedUid = auth.currentUser?.uid;
  if (!authenticatedUid) return () => {};
  try {
    const q = query(
      collection(db, REVIEW_DISPUTES_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    return onSnapshot(
      q,
      (snap) => onUpdate(snap.docs.map((d) => ({ ...d.data(), id: d.id }))),
      (err) => {
        handleFirestoreError(err, OperationType.LIST, REVIEW_DISPUTES_COLLECTION, {
          silentReturn: true,
        });
      }
    );
  } catch {
    return () => {};
  }
}

export async function saveModerationLogToCloud(entry: Record<string, any>): Promise<boolean> {
  const authenticatedUid = auth.currentUser?.uid;
  const logId = String(entry?.id || '').trim();
  if (!authenticatedUid || !logId) return false;
  const path = `${MODERATION_LOGS_COLLECTION}/${logId}`;
  try {
    await setDoc(
      doc(db, MODERATION_LOGS_COLLECTION, logId),
      cleanData({
        ...entry,
        id: logId,
        actorUid: entry.actorUid || authenticatedUid,
        serverTimestamp: serverTimestamp(),
      })
    );
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, { silentReturn: true });
    return false;
  }
}

export function subscribeToModerationLogs(
  onUpdate: (logs: Record<string, any>[]) => void
): () => void {
  const authenticatedUid = auth.currentUser?.uid;
  if (!authenticatedUid) return () => {};
  try {
    const q = query(
      collection(db, MODERATION_LOGS_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    return onSnapshot(
      q,
      (snap) => onUpdate(snap.docs.map((d) => ({ ...d.data(), id: d.id }))),
      (err) => {
        handleFirestoreError(err, OperationType.LIST, MODERATION_LOGS_COLLECTION, {
          silentReturn: true,
        });
      }
    );
  } catch {
    return () => {};
  }
}

export async function savePiIdentityToCloud(identity: Record<string, any>): Promise<boolean> {
  const authenticatedUid = auth.currentUser?.uid;
  if (!authenticatedUid) return false;
  const path = `${PI_IDENTITIES_COLLECTION}/${authenticatedUid}`;
  try {
    await setDoc(
      doc(db, PI_IDENTITIES_COLLECTION, authenticatedUid),
      cleanData({
        ...identity,
        id: authenticatedUid,
        ownerUid: authenticatedUid,
        updatedAt: new Date().toISOString(),
        serverTimestamp: serverTimestamp(),
      }),
      { merge: true }
    );
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, { silentReturn: true });
    return false;
  }
}

export async function saveUserEntitlementToCloud(entitlement: Record<string, any>): Promise<boolean> {
  const authenticatedUid = auth.currentUser?.uid;
  if (!authenticatedUid) return false;
  const path = `${USER_ENTITLEMENTS_COLLECTION}/${authenticatedUid}`;
  try {
    await setDoc(
      doc(db, USER_ENTITLEMENTS_COLLECTION, authenticatedUid),
      cleanData({
        ...entitlement,
        userUid: authenticatedUid,
        updatedAt: new Date().toISOString(),
        serverTimestamp: serverTimestamp(),
      }),
      { merge: true }
    );
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, { silentReturn: true });
    return false;
  }
}

export function subscribeToUserEntitlement(
  onUpdate: (entitlement: Record<string, any> | null) => void
): () => void {
  const authenticatedUid = auth.currentUser?.uid;
  if (!authenticatedUid) return () => {};
  const path = `${USER_ENTITLEMENTS_COLLECTION}/${authenticatedUid}`;
  try {
    return onSnapshot(
      doc(db, USER_ENTITLEMENTS_COLLECTION, authenticatedUid),
      (snap) => onUpdate(snap.exists() ? { id: snap.id, ...snap.data() } : null),
      (err) => {
        handleFirestoreError(err, OperationType.GET, path, { silentReturn: true });
      }
    );
  } catch {
    return () => {};
  }
}

export async function savePlanPurchaseToCloud(purchase: Record<string, any>): Promise<boolean> {
  const authenticatedUid = auth.currentUser?.uid;
  const purchaseId = String(purchase?.id || '').trim();
  if (!authenticatedUid || !purchaseId) return false;
  const path = `${PLAN_PURCHASES_COLLECTION}/${purchaseId}`;
  try {
    await setDoc(
      doc(db, PLAN_PURCHASES_COLLECTION, purchaseId),
      cleanData({
        ...purchase,
        id: purchaseId,
        userUid: authenticatedUid,
        updatedAt: new Date().toISOString(),
        serverTimestamp: serverTimestamp(),
      }),
      { merge: true }
    );
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, { silentReturn: true });
    return false;
  }
}

export function subscribeToPlanPurchases(
  onUpdate: (purchases: Record<string, any>[]) => void
): () => void {
  const authenticatedUid = auth.currentUser?.uid;
  if (!authenticatedUid) return () => {};
  try {
    const q = query(
      collection(db, PLAN_PURCHASES_COLLECTION),
      where('userUid', '==', authenticatedUid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    return onSnapshot(
      q,
      (snap) => onUpdate(snap.docs.map((d) => ({ ...d.data(), id: d.id }))),
      (err) => {
        handleFirestoreError(err, OperationType.LIST, PLAN_PURCHASES_COLLECTION, {
          silentReturn: true,
        });
      }
    );
  } catch {
    return () => {};
  }
}


export interface CloudWalletPayload {
  walletId: string;
  pointsBalance: number;
  totalPointsEarned: number;
  piBalance?: number;
  totalPiEarned?: number;
  merchantPiBalance?: number;
  pioneerUsername: string;
  pioneerWalletAddress?: string;
  adStreamEnabled?: boolean;
  adCompletedStreak?: number;
  history: any[];
  updatedAt: number;
}

/**
 * Sincronizza in sicurezza il profilo wallet dell'utente autenticato su Cloud Firestore.
 */
export async function saveWalletToCloud(
  walletId: string,
  walletData: CloudWalletPayload
): Promise<boolean> {
  const safeId = normalizeWalletId(walletId);
  const authenticatedUid = auth.currentUser?.uid;
  if (!authenticatedUid || authenticatedUid !== safeId) {
    return false;
  }

  const path = `${WALLETS_COLLECTION}/${safeId}`;
  try {
    const docRef = doc(db, WALLETS_COLLECTION, safeId);
    let existsRemotely = knownExistingCloudWallets.has(safeId);

    if (!existsRemotely) {
      const snap = await getDoc(docRef);
      existsRemotely = snap.exists();
      if (existsRemotely) knownExistingCloudWallets.add(safeId);
    }

    if (existsRemotely) {
      await updateDoc(
        docRef,
        cleanData({
          pioneerUsername: String(walletData.pioneerUsername || '@pioneer_user').slice(0, 120),
          pioneerWalletAddress: String(walletData.pioneerWalletAddress || '').slice(0, 128),
          adStreamEnabled: Boolean(walletData.adStreamEnabled ?? true),
          updatedAt: walletData.updatedAt || Date.now(),
          serverTimestamp: serverTimestamp(),
        })
      );
    } else {
      const initialPayload = cleanData({
        walletId: safeId,
        pointsBalance: 0,
        totalPointsEarned: 0,
        piBalance: Number(walletData.piBalance ?? 0.12),
        totalPiEarned: Number(walletData.totalPiEarned ?? 0.12),
        merchantPiBalance: 0,
        pioneerUsername: String(walletData.pioneerUsername || '@pioneer_user').slice(0, 120),
        pioneerWalletAddress: String(walletData.pioneerWalletAddress || '').slice(0, 128),
        adStreamEnabled: Boolean(walletData.adStreamEnabled ?? true),
        adCompletedStreak: 0,
        history: Array.isArray(walletData.history) ? walletData.history.slice(0, 5) : [],
        updatedAt: walletData.updatedAt || Date.now(),
        serverTimestamp: serverTimestamp(),
      });
      await setDoc(docRef, initialPayload);
      knownExistingCloudWallets.add(safeId);
    }
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, { silentReturn: true });
    return false;
  }
}

/**
 * Carica il saldo wallet dell'utente autenticato da Cloud Firestore
 */
export async function loadWalletFromCloud(
  walletId: string
): Promise<CloudWalletPayload | null> {
  const safeId = normalizeWalletId(walletId);
  if (!auth.currentUser?.uid || auth.currentUser.uid !== safeId) {
    return null;
  }
  const path = `${WALLETS_COLLECTION}/${safeId}`;
  try {
    const docRef = doc(db, WALLETS_COLLECTION, safeId);
    const snap = await getDoc(docRef);
    if (!snap.exists()) return null;
    knownExistingCloudWallets.add(safeId);
    const data = snap.data();
    return {
      walletId: safeId,
      pointsBalance: Number(data.pointsBalance ?? 0),
      totalPointsEarned: Number(data.totalPointsEarned ?? 0),
      piBalance: Number(data.piBalance ?? 0),
      totalPiEarned: Number(data.totalPiEarned ?? 0),
      merchantPiBalance: Number(data.merchantPiBalance ?? 0),
      pioneerUsername: data.pioneerUsername || '@pioneer_user',
      pioneerWalletAddress: data.pioneerWalletAddress || '',
      adStreamEnabled: data.adStreamEnabled ?? true,
      adCompletedStreak: Number(data.adCompletedStreak ?? 0),
      history: Array.isArray(data.history) ? data.history : [],
      updatedAt: Number(data.updatedAt ?? 0),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path, { silentReturn: true });
    return null;
  }
}

/**
 * Ascolta gli aggiornamenti remoti del wallet su Firestore per la sincronizzazione multi-dispositivo
 */
export function subscribeToWalletCloud(
  walletId: string,
  onUpdate: (wallet: CloudWalletPayload) => void
): () => void {
  const safeId = normalizeWalletId(walletId);
  if (!auth.currentUser?.uid || auth.currentUser.uid !== safeId) {
    return () => {};
  }
  const path = `${WALLETS_COLLECTION}/${safeId}`;
  try {
    const docRef = doc(db, WALLETS_COLLECTION, safeId);
    return onSnapshot(
      docRef,
      (snap) => {
        if (!snap.exists()) return;
        knownExistingCloudWallets.add(safeId);
        const data = snap.data();
        onUpdate({
          walletId: safeId,
          pointsBalance: Number(data.pointsBalance ?? 0),
          totalPointsEarned: Number(data.totalPointsEarned ?? 0),
          piBalance: Number(data.piBalance ?? 0),
          totalPiEarned: Number(data.totalPiEarned ?? 0),
          merchantPiBalance: Number(data.merchantPiBalance ?? 0),
          pioneerUsername: data.pioneerUsername || '@pioneer_user',
          pioneerWalletAddress: data.pioneerWalletAddress || '',
          adStreamEnabled: data.adStreamEnabled ?? true,
          adCompletedStreak: Number(data.adCompletedStreak ?? 0),
          history: Array.isArray(data.history) ? data.history : [],
          updatedAt: Number(data.updatedAt ?? 0),
        });
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, path, { silentReturn: true });
      }
    );
  } catch {
    return () => {};
  }
}

export async function submitHandshakeProposalToCloud(
  listingId: string,
  proposal: {
    listingId: string;
    ownerUid?: string;
    buyerUsername: string;
    note?: string;
    status?: 'pending' | 'completed';
  }
): Promise<{ ok: boolean; error?: string }> {
  const authenticatedUid = auth.currentUser?.uid;
  if (!authenticatedUid) {
    return { ok: false, error: 'Autenticazione Pi / Firebase richiesta per registrare la stretta di mano.' };
  }
  const safeListingId = String(listingId || '').trim();
  if (!safeListingId) return { ok: false, error: 'ID annuncio mancante.' };

  const handshakePath = `${LISTINGS_COLLECTION}/${safeListingId}/handshakes/${authenticatedUid}`;
  try {
    let resolvedOwnerUid = String(proposal.ownerUid || '').trim();
    if (!resolvedOwnerUid) {
      const parentSnap = await getDoc(doc(db, LISTINGS_COLLECTION, safeListingId));
      if (parentSnap.exists()) {
        resolvedOwnerUid = String(parentSnap.data()?.ownerUid || '').trim();
      }
    }
    if (!resolvedOwnerUid) {
      return { ok: false, error: 'Proprietario annuncio non trovato su Firestore.' };
    }
    if (resolvedOwnerUid === authenticatedUid) {
      return { ok: false, error: 'Non puoi inviare una proposta di ritiro al tuo stesso annuncio.' };
    }

    await setDoc(
      doc(db, LISTINGS_COLLECTION, safeListingId, 'handshakes', authenticatedUid),
      cleanData({
        id: authenticatedUid,
        listingId: safeListingId,
        proposerUid: authenticatedUid,
        buyerUid: authenticatedUid,
        ownerUid: resolvedOwnerUid,
        buyerUsername: String(proposal.buyerUsername || '@pioneer').slice(0, 64),
        status: proposal.status || 'pending',
        note: String(proposal.note || '').slice(0, 300),
        createdAt: new Date().toISOString(),
        serverTimestamp: serverTimestamp(),
      }),
      { merge: true }
    );
    return { ok: true };
  } catch (error: any) {
    handleFirestoreError(error, OperationType.WRITE, handshakePath, { silentReturn: true });
    return { ok: false, error: error?.message || 'Errore scrittura handshake su Firestore.' };
  }
}

export async function saveGuideToCloud(guide: {
  id?: string;
  title: string;
  category: string;
  content?: string;
  summary?: string;
  body?: string;
  authorName?: string;
  city?: string;
  country?: string;
}): Promise<boolean> {
  const authenticatedUid = auth.currentUser?.uid;
  const safeTitle = String(guide?.title || '').trim().slice(0, 200);
  if (!authenticatedUid || !safeTitle) return false;
  const safeContent = String(guide.content || guide.body || guide.summary || safeTitle)
    .trim()
    .slice(0, 12000);
  if (!safeContent) return false;

  const docId = guide.id || `guide_${Date.now()}_${generateFirestoreSuffix(4)}`;
  const path = `${GUIDES_COLLECTION}/${docId}`;
  try {
    await setDoc(
      doc(db, GUIDES_COLLECTION, docId),
      cleanData({
        ...guide,
        id: docId,
        authorUid: authenticatedUid,
        title: safeTitle,
        content: safeContent,
        createdAt: new Date().toISOString(),
        serverTimestamp: serverTimestamp(),
      }),
      { merge: true }
    );
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, { silentReturn: true });
    return false;
  }
}

export function subscribeToCloudGuides(onUpdate: (guides: any[]) => void): () => void {
  try {
    const q = query(collection(db, GUIDES_COLLECTION), orderBy('createdAt', 'desc'), limit(80));
    return onSnapshot(
      q,
      (snapshot) => {
        const items: any[] = [];
        snapshot.forEach((docSnap) => {
          const d = docSnap.data();
          if (d?.title) items.push({ id: docSnap.id, ...d });
        });
        onUpdate(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, GUIDES_COLLECTION, { silentReturn: true });
      }
    );
  } catch {
    return () => {};
  }
}

export async function submitAbuseReportToCloud(report: {
  targetId: string;
  listingId?: string;
  targetType: 'listing' | 'shop' | 'user';
  reason: string;
  details?: string;
}): Promise<boolean> {
  const authenticatedUid = auth.currentUser?.uid;
  const safeListingId = String(report?.listingId || report?.targetId || '').trim().slice(0, 128);
  const safeReason = String(report?.reason || '').trim().slice(0, 1000);
  if (!authenticatedUid || !safeListingId || safeReason.length < 3) return false;
  const docId = `rep_${Date.now()}_${authenticatedUid.slice(0, 8)}`;
  const path = `${ABUSE_REPORTS_COLLECTION}/${docId}`;
  try {
    await setDoc(
      doc(db, ABUSE_REPORTS_COLLECTION, docId),
      cleanData({
        ...report,
        id: docId,
        listingId: safeListingId,
        reason: safeReason,
        reporterUid: authenticatedUid,
        status: 'open',
        createdAt: new Date().toISOString(),
        serverTimestamp: serverTimestamp(),
      })
    );
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, { silentReturn: true });
    return false;
  }
}

export async function upvoteGuideInCloud(guideId: string, nextUpvotes: number): Promise<boolean> {
  const authenticatedUid = auth.currentUser?.uid;
  const safeId = String(guideId || '').trim();
  if (!authenticatedUid || !safeId || !Number.isFinite(nextUpvotes)) return false;
  const path = `${GUIDES_COLLECTION}/${safeId}`;
  try {
    await updateDoc(doc(db, GUIDES_COLLECTION, safeId), {
      upvotes: Math.max(1, Math.round(nextUpvotes)),
      updatedAt: new Date().toISOString(),
      serverTimestamp: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path, { silentReturn: true });
    return false;
  }
}

export async function sendChatMessageToCloud(
  chatRoomId: string,
  message: {
    id: string;
    senderName: string;
    type: 'text' | 'voice';
    text: string;
    durationText?: string | null;
  }
): Promise<{ ok: boolean; reason?: string }> {
  const authenticatedUid = auth.currentUser?.uid;
  const safeRoomId = String(chatRoomId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
  const safeMsgId = String(message.id || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
  if (!authenticatedUid || !safeRoomId || !safeMsgId) {
    return { ok: false, reason: 'auth_required' };
  }
  const path = `chats/${safeRoomId}/messages/${safeMsgId}`;
  try {
    await setDoc(
      doc(db, 'chats', safeRoomId, 'messages', safeMsgId),
      cleanData({
        id: safeMsgId,
        chatRoomId: safeRoomId,
        senderUid: authenticatedUid,
        senderName: String(message.senderName || 'Pioneer').slice(0, 80),
        type: message.type,
        text: String(message.text || '').slice(0, 2000),
        durationText: message.durationText || null,
        createdAt: new Date().toISOString(),
        serverTimestamp: serverTimestamp(),
      })
    );
    return { ok: true };
  } catch (error: any) {
    handleFirestoreError(error, OperationType.WRITE, path, { silentReturn: true });
    return { ok: false, reason: error?.code || 'rules_or_network_blocked' };
  }
}

export function subscribeToChatMessages(
  chatRoomId: string,
  onUpdate: (messages: any[]) => void,
  onBlocked?: () => void
): () => void {
  const authenticatedUid = auth.currentUser?.uid;
  const safeRoomId = String(chatRoomId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
  if (!authenticatedUid || !safeRoomId) return () => {};
  try {
    const q = query(
      collection(db, 'chats', safeRoomId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(100)
    );
    return onSnapshot(
      q,
      (snapshot) => {
        const rows: any[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          if (data) rows.push({ id: d.id, ...data });
        });
        onUpdate(rows);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `chats/${safeRoomId}/messages`, {
          silentReturn: true,
        });
        if (onBlocked) onBlocked();
      }
    );
  } catch {
    return () => {};
  }
}

export async function publishRtcSignalToCloud(
  callId: string,
  payload: Record<string, any>
): Promise<{ ok: boolean; reason?: string }> {
  const authenticatedUid = auth.currentUser?.uid;
  const safeCallId = String(callId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
  if (!authenticatedUid || !safeCallId) {
    return { ok: false, reason: 'auth_required' };
  }
  const path = `calls/${safeCallId}`;
  try {
    await setDoc(
      doc(db, 'calls', safeCallId),
      cleanData({
        ...payload,
        callId: safeCallId,
        senderUid: authenticatedUid,
        updatedAt: new Date().toISOString(),
        serverTimestamp: serverTimestamp(),
      }),
      { merge: true }
    );
    return { ok: true };
  } catch (error: any) {
    handleFirestoreError(error, OperationType.WRITE, path, { silentReturn: true });
    return { ok: false, reason: error?.code || 'rules_or_network_blocked' };
  }
}

export function subscribeRtcSignals(
  callId: string,
  onSignal: (data: any) => void,
  onBlocked?: () => void
): () => void {
  const authenticatedUid = auth.currentUser?.uid;
  const safeCallId = String(callId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
  if (!authenticatedUid || !safeCallId) return () => {};
  const path = `calls/${safeCallId}`;
  try {
    return onSnapshot(
      doc(db, 'calls', safeCallId),
      (snap) => {
        if (snap.exists()) {
          onSignal(snap.data());
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, path, { silentReturn: true });
        if (onBlocked) onBlocked();
      }
    );
  } catch {
    return () => {};
  }
}

export async function saveMarketplaceOrderToCloud(order: Record<string, any>): Promise<boolean> {
  const authenticatedUid = auth.currentUser?.uid;
  const orderId = String(order?.id || '').trim();
  if (!authenticatedUid || !orderId) {
    return false;
  }
  const path = `${ORDERS_COLLECTION}/${orderId}`;
  try {
    await setDoc(
      doc(db, ORDERS_COLLECTION, orderId),
      cleanData({
        ...order,
        id: orderId,
        buyerUid: authenticatedUid,
        updatedAt: new Date().toISOString(),
        serverTimestamp: serverTimestamp(),
      }),
      { merge: true }
    );
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, { silentReturn: true });
    return false;
  }
}

const KM0_PRODUCTS_COLLECTION = 'km0_products';

export async function saveKmZeroProductToCloud(product: Record<string, any>): Promise<boolean> {
  const authenticatedUid = auth.currentUser?.uid;
  const productId = String(product?.id || '').trim();
  if (!authenticatedUid || !productId) return false;
  try {
    await setDoc(
      doc(db, KM0_PRODUCTS_COLLECTION, productId),
      cleanData({
        ...product,
        id: productId,
        ownerUid: authenticatedUid,
        createdAt: product?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        serverTimestamp: serverTimestamp(),
      }),
      { merge: true }
    );
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${KM0_PRODUCTS_COLLECTION}/${productId}`, {
      silentReturn: true,
    });
    return false;
  }
}

export function subscribeToCloudKmZeroProducts(
  callback: (products: Record<string, any>[]) => void
): () => void {
  try {
    return onSnapshot(
      query(collection(db, KM0_PRODUCTS_COLLECTION), orderBy('createdAt', 'desc'), limit(200)),
      (snapshot) => callback(snapshot.docs.map((d) => ({ ...d.data(), id: d.id }))),
      () => callback([])
    );
  } catch {
    return () => {};
  }
}

export async function updateMarketplaceOrderInCloud(
  orderId: string,
  updates: Record<string, any>
): Promise<boolean> {
  const authenticatedUid = auth.currentUser?.uid;
  const safeOrderId = String(orderId || '').trim();
  if (!authenticatedUid || !safeOrderId) {
    return false;
  }
  const path = `${ORDERS_COLLECTION}/${safeOrderId}`;
  try {
    await setDoc(
      doc(db, ORDERS_COLLECTION, safeOrderId),
      cleanData({
        ...updates,
        id: safeOrderId,
        updatedAt: new Date().toISOString(),
        serverTimestamp: serverTimestamp(),
      }),
      { merge: true }
    );
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path, { silentReturn: true });
    return false;
  }
}

export async function publishDefiancePostToCloud(post: {
  id?: string;
  authorHandle?: string;
  title: string;
  tag?: string;
  kind: 'reel' | 'post' | 'track';
  description?: string;
  mediaUrl?: string;
  placement?: 'PIN' | 'BANNER' | 'CREATOR_SPACE';
}): Promise<{ ok: boolean; id: string }> {
  const authenticatedUid = auth.currentUser?.uid;
  const safeTitle = String(post?.title || '').trim().slice(0, 200);
  if (!safeTitle) return { ok: false, id: '' };

  const safeId = (post.id || `def_${Date.now()}_${generateFirestoreSuffix(5)}`)
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);

  if (!authenticatedUid) {
    return { ok: false, id: safeId };
  }

  const path = `${DEFIANCE_POSTS_COLLECTION}/${safeId}`;
  try {
    await setDoc(
      doc(db, DEFIANCE_POSTS_COLLECTION, safeId),
      cleanData({
        id: safeId,
        authorUid: authenticatedUid,
        authorHandle: String(post.authorHandle || '@pioneer_creator').slice(0, 100),
        title: safeTitle,
        tag: String(post.tag || 'Video').slice(0, 80),
        kind: post.kind,
        description: String(post.description || '').slice(0, 2000),
        mediaUrl: String(post.mediaUrl || '').slice(0, 1024),
        placement: post.placement || 'CREATOR_SPACE',
        likesCount: 0,
        commentsCount: 0,
        createdAt: new Date().toISOString(),
        serverTimestamp: serverTimestamp(),
      })
    );
    return { ok: true, id: safeId };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, { silentReturn: true });
    return { ok: false, id: safeId };
  }
}

export function subscribeToCloudDefiancePosts(onUpdate: (posts: any[]) => void): () => void {
  try {
    const q = query(
      collection(db, DEFIANCE_POSTS_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(60)
    );
    return onSnapshot(
      q,
      (snapshot) => {
        const items: any[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          if (data?.title) {
            items.push({ id: docSnap.id, ...data });
          }
        });
        onUpdate(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, DEFIANCE_POSTS_COLLECTION, {
          silentReturn: true,
        });
      }
    );
  } catch {
    return () => {};
  }
}

export async function saveTrackTrickReportToCloud(report: {
  id?: string;
  entityName: string;
  queryText?: string;
  summary: string;
  riskScore: number;
  trueCostHeadline?: string;
  trickHeadline?: string;
  watchHeadline?: string;
  actHeadline?: string;
  trackHeadline?: string;
  certifiedHeadline?: string;
  provider?: string;
}): Promise<{ ok: boolean; id: string }> {
  const authenticatedUid = auth.currentUser?.uid;
  const safeEntity = String(report?.entityName || '').trim().slice(0, 200);
  const safeSummary = String(report?.summary || '').trim().slice(0, 1000);
  const safeId = (report.id || `tt_${Date.now()}_${generateFirestoreSuffix(5)}`)
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);

  if (!authenticatedUid || !safeEntity || !safeSummary) {
    return { ok: false, id: safeId };
  }

  const path = `${TRACKTRICK_REPORTS_COLLECTION}/${safeId}`;
  try {
    await setDoc(
      doc(db, TRACKTRICK_REPORTS_COLLECTION, safeId),
      cleanData({
        id: safeId,
        ownerUid: authenticatedUid,
        entityName: safeEntity,
        queryText: String(report.queryText || '').slice(0, 2000),
        summary: safeSummary,
        riskScore: Math.max(0, Math.min(100, Math.round(Number(report.riskScore || 0)))),
        trueCostHeadline: String(report.trueCostHeadline || '').slice(0, 200),
        trickHeadline: String(report.trickHeadline || '').slice(0, 200),
        watchHeadline: String(report.watchHeadline || '').slice(0, 200),
        actHeadline: String(report.actHeadline || '').slice(0, 200),
        trackHeadline: String(report.trackHeadline || '').slice(0, 200),
        certifiedHeadline: String(report.certifiedHeadline || '').slice(0, 200),
        provider: String(report.provider || 'local').slice(0, 40),
        createdAt: new Date().toISOString(),
        serverTimestamp: serverTimestamp(),
      })
    );
    return { ok: true, id: safeId };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, { silentReturn: true });
    return { ok: false, id: safeId };
  }
}

export function subscribeToCloudTrackTrickReports(onUpdate: (reports: any[]) => void): () => void {
  const authenticatedUid = auth.currentUser?.uid;
  if (!authenticatedUid) return () => {};
  try {
    const q = query(
      collection(db, TRACKTRICK_REPORTS_COLLECTION),
      where('ownerUid', '==', authenticatedUid),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    return onSnapshot(
      q,
      (snapshot) => {
        const items: any[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          if (data?.entityName) {
            items.push({ id: docSnap.id, ...data });
          }
        });
        onUpdate(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, TRACKTRICK_REPORTS_COLLECTION, {
          silentReturn: true,
        });
      }
    );
  } catch {
    return () => {};
  }
}

