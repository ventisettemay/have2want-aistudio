import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  limit,
  orderBy,
  where,
  serverTimestamp,
  deleteField,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { buildApiUrl } from './apiConfig';
import { getCurrentPiAccessToken, getH2WAuthHeaders } from './piSdkService';
import { HaveWantListing } from '../types';

const LISTINGS_COLLECTION = 'listings';
const SHOPS_COLLECTION = 'shops';
const WALLETS_COLLECTION = 'wallets';
const GUIDES_COLLECTION = 'guides';
const ABUSE_REPORTS_COLLECTION = 'abuse_reports';
const ORDERS_COLLECTION = 'marketplace_orders';
const DEFIANCE_POSTS_COLLECTION = 'defiance_posts';
const DEFIANCE_COMMENTS_COLLECTION = 'defiance_comments';
const DEFIANCE_REACTIONS_COLLECTION = 'defiance_reactions';
const KM0_LISTINGS_COLLECTION = 'km0_listings';
const P2P_JOBS_COLLECTION = 'p2p_jobs';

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
            items.push({
              id: docSnap.id,
              ...data,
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
  const docId = listing.id || `h2w_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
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
  const shopId = shop.id || `biz_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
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

export interface CloudWalletPayload {
  walletId: string;
  pointsBalance: number;
  totalPointsEarned: number;
  merchantPiBalance?: number;
  pioneerUsername: string;
  pioneerWalletAddress?: string;
  adStreamEnabled?: boolean;
  adCompletedStreak?: number;
  history: any[];
  updatedAt: number;
}

/**
 * Sincronizza in sicurezza il profilo wallet dell'utente autenticato su Cloud Firestore:
 * - In creazione iniziale rispetta il bonus iniziale fisso (120 o 0) imposto dalle regole.
 * - In aggiornamento successivo aggiorna solo metadati di profilo (pioneerUsername, wallet address, adStreamEnabled)
 *   senza tentare modifiche arbitrarie ai saldi monetari dal client SDK.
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
      const initialPoints = Number(walletData.pointsBalance) === 0 ? 0 : 120;
      const initialPayload = cleanData({
        walletId: safeId,
        pointsBalance: initialPoints,
        totalPointsEarned: initialPoints,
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
  author?: string;
  authorName?: string;
  steps?: string[];
  tags?: string[];
  upvotes?: number;
  readTimeMin?: number;
  lastUpdated?: string;
  city?: string;
  country?: string;
}): Promise<boolean> {
  const authenticatedUid = auth.currentUser?.uid;
  const safeTitle = String(guide?.title || '').trim().slice(0, 200);
  if (!safeTitle) return false;
  const safeContent = String(guide.content || guide.body || guide.summary || safeTitle)
    .trim()
    .slice(0, 12000);
  if (!safeContent) return false;

  const docId = String(guide.id || `guide_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`)
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  const safeSteps = Array.isArray(guide.steps)
    ? guide.steps.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 50)
    : [];
  const safeTags = Array.isArray(guide.tags)
    ? guide.tags.map((t) => String(t || '').trim()).filter(Boolean).slice(0, 20)
    : [];

  if (!authenticatedUid) {
    const piToken = getCurrentPiAccessToken();
    if (!piToken || typeof fetch !== 'function') return false;
    try {
      const headers = await getH2WAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(buildApiUrl('/api/guides'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          id: docId,
          title: safeTitle,
          category: String(guide.category || 'Generale').slice(0, 100),
          summary: guide.summary ? String(guide.summary).slice(0, 500) : undefined,
          content: safeContent,
          steps: safeSteps.length > 0 ? safeSteps : [safeContent.slice(0, 200)],
          tags: safeTags,
          author: guide.author || guide.authorName,
          authorName: guide.authorName || guide.author,
          readTimeMin: guide.readTimeMin,
        }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  const path = `${GUIDES_COLLECTION}/${docId}`;
  try {
    const docRef = doc(db, GUIDES_COLLECTION, docId);
    const existingSnap = await getDoc(docRef);
    const nowIso = new Date().toISOString();

    const baseFields: Record<string, any> = {
      id: docId,
      authorUid: authenticatedUid,
      title: safeTitle,
      content: safeContent,
      category: String(guide.category || 'Generale').slice(0, 100),
      ...(guide.summary ? { summary: String(guide.summary).slice(0, 500) } : {}),
      ...(safeSteps.length > 0 ? { steps: safeSteps } : {}),
      ...(safeTags.length > 0 ? { tags: safeTags } : {}),
      ...(guide.author ? { author: String(guide.author).slice(0, 120) } : {}),
      ...(guide.authorName ? { authorName: String(guide.authorName).slice(0, 120) } : {}),
      ...(guide.city ? { city: String(guide.city).slice(0, 120) } : {}),
      ...(guide.country ? { country: String(guide.country).slice(0, 64) } : {}),
      ...(Number.isFinite(guide.readTimeMin)
        ? { readTimeMin: Math.min(60, Math.max(1, Math.round(Number(guide.readTimeMin)))) }
        : {}),
      lastUpdated: String(guide.lastUpdated || nowIso).slice(0, 64),
      updatedAt: nowIso,
      serverTimestamp: serverTimestamp(),
    };

    if (existingSnap.exists()) {
      const existingData = existingSnap.data();
      if (existingData?.authorUid !== authenticatedUid) {
        return false;
      }
      await updateDoc(docRef, cleanData(baseFields));
      return true;
    }

    await setDoc(
      docRef,
      cleanData({
        ...baseFields,
        upvotes: 1,
        createdAt: nowIso,
      })
    );
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, { silentReturn: true });
    return false;
  }
}

export function subscribeToCloudGuides(onUpdate: (guides: any[]) => void): () => void {
  try {
    const q = query(collection(db, GUIDES_COLLECTION), orderBy('lastUpdated', 'desc'), limit(80));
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

export async function upvoteGuideInCloud(guideId: string, _nextUpvotes?: number): Promise<boolean> {
  const authenticatedUid = auth.currentUser?.uid;
  const safeId = String(guideId || '').trim();
  if (!safeId) return false;

  if (!authenticatedUid) {
    const piToken = getCurrentPiAccessToken();
    if (!piToken || typeof fetch !== 'function') return false;
    try {
      const headers = await getH2WAuthHeaders();
      const res = await fetch(buildApiUrl(`/api/guides/${encodeURIComponent(safeId)}/upvote`), {
        method: 'POST',
        headers,
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  const path = `${GUIDES_COLLECTION}/${safeId}`;
  try {
    const docRef = doc(db, GUIDES_COLLECTION, safeId);
    const snap = await getDoc(docRef);
    if (!snap.exists()) return false;
    const data = snap.data();
    if (data?.authorUid === authenticatedUid) {
      return false;
    }
    const currentUpvotes = typeof data?.upvotes === 'number' && Number.isFinite(data.upvotes)
      ? Math.max(0, Math.round(data.upvotes))
      : 0;
    await updateDoc(docRef, {
      upvotes: currentUpvotes + 1,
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
    type: 'text' | 'voice' | 'system';
    text: string;
    durationText?: string | null;
    participant2Uid?: string;
    listingId?: string;
  }
): Promise<{ ok: boolean; reason?: string }> {
  const authenticatedUid = auth.currentUser?.uid;
  const safeRoomId = String(chatRoomId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
  const safeMsgId = String(message.id || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
  const safeContent = String(message.text || '').trim().slice(0, 4000);
  if (!safeRoomId || !safeMsgId || !safeContent) {
    return { ok: false, reason: 'invalid_message_params' };
  }

  if (!authenticatedUid) {
    const piToken = getCurrentPiAccessToken();
    if (!piToken || typeof fetch !== 'function') {
      return { ok: false, reason: 'auth_required' };
    }
    try {
      const headers = await getH2WAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(buildApiUrl(`/api/chats/${encodeURIComponent(safeRoomId)}/messages`), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          content: safeContent,
          type: message.type,
          senderName: String(message.senderName || 'Pioneer').slice(0, 80),
          durationText: message.durationText || undefined,
        }),
      });
      if (!res.ok) {
        return { ok: false, reason: `http_${res.status}` };
      }
      return { ok: true };
    } catch {
      return { ok: false, reason: 'network_error' };
    }
  }

  const chatPath = `chats/${safeRoomId}`;
  const msgPath = `${chatPath}/messages/${safeMsgId}`;
  try {
    const chatRef = doc(db, 'chats', safeRoomId);
    const chatSnap = await getDoc(chatRef);
    if (!chatSnap.exists()) {
      const p2 = String(message.participant2Uid || '').trim();
      if (!p2 || p2 === authenticatedUid) {
        return { ok: false, reason: 'chat_participant_required' };
      }
      await setDoc(
        chatRef,
        cleanData({
          id: safeRoomId,
          participant1Uid: authenticatedUid,
          participant2Uid: p2,
          createdAt: serverTimestamp(),
          lastMessageAt: serverTimestamp(),
          lastMessagePreview: safeContent.slice(0, 200),
          ...(message.listingId ? { listingId: String(message.listingId).slice(0, 128) } : {}),
        })
      );
    }

    await setDoc(
      doc(db, 'chats', safeRoomId, 'messages', safeMsgId),
      cleanData({
        id: safeMsgId,
        chatId: safeRoomId,
        senderUid: authenticatedUid,
        senderName: String(message.senderName || 'Pioneer').slice(0, 80),
        type: message.type,
        content: safeContent,
        timestamp: serverTimestamp(),
        ...(message.durationText ? { durationText: String(message.durationText).slice(0, 32) } : {}),
      })
    );

    void updateDoc(chatRef, {
      lastMessageAt: serverTimestamp(),
      lastMessagePreview: safeContent.slice(0, 200),
    }).catch(() => {});

    return { ok: true };
  } catch (error: any) {
    handleFirestoreError(error, OperationType.WRITE, msgPath, { silentReturn: true });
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
  if (!authenticatedUid || !safeRoomId) {
    if (onBlocked) onBlocked();
    return () => {};
  }
  try {
    const q = query(
      collection(db, 'chats', safeRoomId, 'messages'),
      orderBy('timestamp', 'asc'),
      limit(100)
    );
    return onSnapshot(
      q,
      (snapshot) => {
        const rows: any[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          if (data) {
            rows.push({
              id: d.id,
              ...data,
              text: data.content || data.text || '',
            });
          }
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
    if (onBlocked) onBlocked();
    return () => {};
  }
}

export async function ensureCallSessionInCloud(
  callId: string,
  calleeUid: string,
  listingId?: string
): Promise<boolean> {
  const authenticatedUid = auth.currentUser?.uid;
  const safeCallId = String(callId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
  const safeCalleeUid = String(calleeUid || '').trim();
  if (!authenticatedUid || !safeCallId || !safeCalleeUid || safeCalleeUid === authenticatedUid) {
    return false;
  }
  const path = `calls/${safeCallId}`;
  try {
    const callRef = doc(db, 'calls', safeCallId);
    const snap = await getDoc(callRef);
    if (snap.exists()) return true;
    await setDoc(
      callRef,
      cleanData({
        id: safeCallId,
        callerUid: authenticatedUid,
        calleeUid: safeCalleeUid,
        status: 'ringing',
        createdAt: serverTimestamp(),
        ...(listingId ? { listingId: String(listingId).slice(0, 128) } : {}),
      })
    );
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, { silentReturn: true });
    return false;
  }
}

export async function publishRtcSignalToCloud(
  callId: string,
  payload: Record<string, any>,
  options?: { calleeUid?: string; listingId?: string }
): Promise<{ ok: boolean; reason?: string }> {
  const authenticatedUid = auth.currentUser?.uid;
  const safeCallId = String(callId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
  if (!safeCallId || !payload) {
    return { ok: false, reason: 'invalid_signal_params' };
  }

  let signalType: 'offer' | 'answer' | 'ice-candidate' = 'ice-candidate';
  let signalMap: Record<string, any> = {};

  if (
    (payload.type === 'offer' || payload.type === 'answer' || payload.type === 'ice-candidate') &&
    payload.payload &&
    typeof payload.payload === 'object'
  ) {
    signalType = payload.type;
    signalMap = payload.payload;
  } else if (payload.offer && typeof payload.offer === 'object') {
    signalType = 'offer';
    signalMap = payload.offer;
  } else if (payload.answer && typeof payload.answer === 'object') {
    signalType = 'answer';
    signalMap = payload.answer;
  } else if (Array.isArray(payload.candidates) && payload.candidates.length > 0) {
    signalType = 'ice-candidate';
    const latest = payload.candidates[payload.candidates.length - 1];
    signalMap = latest && typeof latest === 'object' ? latest : { candidate: String(latest) };
  } else if (payload.candidate) {
    signalType = 'ice-candidate';
    signalMap = typeof payload.candidate === 'object' ? payload.candidate : { candidate: String(payload.candidate) };
  } else {
    signalMap = payload;
  }

  if (!authenticatedUid) {
    const piToken = getCurrentPiAccessToken();
    if (!piToken || typeof fetch !== 'function') {
      return { ok: false, reason: 'auth_required' };
    }
    try {
      const headers = await getH2WAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(buildApiUrl(`/api/calls/${encodeURIComponent(safeCallId)}/signal`), {
        method: 'POST',
        headers,
        body: JSON.stringify({ type: signalType, payload: cleanData(signalMap) }),
      });
      return res.ok ? { ok: true } : { ok: false, reason: `http_${res.status}` };
    } catch {
      return { ok: false, reason: 'network_error' };
    }
  }

  if (options?.calleeUid) {
    await ensureCallSessionInCloud(safeCallId, options.calleeUid, options.listingId);
  }

  const sigId = `sig_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `calls/${safeCallId}/signaling/${sigId}`;
  try {
    await setDoc(
      doc(db, 'calls', safeCallId, 'signaling', sigId),
      cleanData({
        id: sigId,
        callId: safeCallId,
        senderUid: authenticatedUid,
        type: signalType,
        payload: signalMap,
        timestamp: serverTimestamp(),
      })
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
  if (!authenticatedUid || !safeCallId) {
    if (onBlocked) onBlocked();
    return () => {};
  }
  const path = `calls/${safeCallId}/signaling`;
  try {
    const q = query(
      collection(db, 'calls', safeCallId, 'signaling'),
      orderBy('timestamp', 'asc'),
      limit(100)
    );
    return onSnapshot(
      q,
      (snapshot) => {
        snapshot.docChanges().forEach((change) => {
          if (change.type !== 'added') return;
          const d = change.doc.data();
          if (!d) return;
          onSignal({
            id: change.doc.id,
            senderUid: d.senderUid,
            type: d.type,
            payload: d.payload,
            offer: d.type === 'offer' ? d.payload : undefined,
            answer: d.type === 'answer' ? d.payload : undefined,
            candidates: d.type === 'ice-candidate' && d.payload ? [d.payload] : undefined,
          });
        });
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path, { silentReturn: true });
        if (onBlocked) onBlocked();
      }
    );
  } catch {
    if (onBlocked) onBlocked();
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
    const rawSellerUid = typeof order.sellerUid === 'string' ? order.sellerUid.trim() : '';
    const validSellerUid =
      rawSellerUid && rawSellerUid !== authenticatedUid && /^[a-zA-Z0-9_-]{1,128}$/.test(rawSellerUid)
        ? rawSellerUid
        : undefined;
    const payload: Record<string, any> = {
      ...order,
      id: orderId,
      buyerUid: authenticatedUid,
      buyerUsername: String(order.buyerUsername || '@pioneer').slice(0, 120),
      status: order.status || 'in_attesa_pagamento',
      updatedAt: new Date().toISOString(),
      serverTimestamp: serverTimestamp(),
    };
    if (validSellerUid) {
      payload.sellerUid = validSellerUid;
    } else {
      delete payload.sellerUid;
    }
    await setDoc(doc(db, ORDERS_COLLECTION, orderId), cleanData(payload));
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, { silentReturn: true });
    return false;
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
    const allowedUpdate: Record<string, any> = {
      updatedAt: new Date().toISOString(),
      serverTimestamp: serverTimestamp(),
    };
    const allowedKeys = [
      'status',
      'trackingNumber',
      'qrPickupValidated',
      'handshakeTxId',
      'txId',
      'paymentError',
      'pickupConfirmedAt',
      'pickupConfirmedBy',
    ];
    for (const k of allowedKeys) {
      if (updates[k] !== undefined) {
        allowedUpdate[k] = updates[k];
      }
    }
    await updateDoc(doc(db, ORDERS_COLLECTION, safeOrderId), cleanData(allowedUpdate));
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path, { silentReturn: true });
    return false;
  }
}

// ==================== DEFIANCE PULSE CLOUD SYNC ====================

export async function publishDefiancePostToCloud(post: {
  id?: string;
  title: string;
  kind: 'reel' | 'post' | 'track';
  authorHandle?: string;
  tag?: string;
  description?: string;
  mediaUrl?: string;
  placement?: 'PIN' | 'BANNER' | 'CREATOR_SPACE';
}): Promise<boolean> {
  const authenticatedUid = auth.currentUser?.uid;
  const safeTitle = String(post?.title || '').trim().slice(0, 200);
  if (!authenticatedUid || !safeTitle) return false;
  const docId = String(post.id || `dp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`)
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  const path = `${DEFIANCE_POSTS_COLLECTION}/${docId}`;
  try {
    const nowIso = new Date().toISOString();
    const cleanMedia =
      post.mediaUrl && !post.mediaUrl.startsWith('blob:') ? String(post.mediaUrl).slice(0, 1024) : undefined;
    await setDoc(
      doc(db, DEFIANCE_POSTS_COLLECTION, docId),
      cleanData({
        id: docId,
        authorUid: authenticatedUid,
        title: safeTitle,
        kind: post.kind,
        ...(post.authorHandle ? { authorHandle: String(post.authorHandle).slice(0, 100) } : {}),
        ...(post.tag ? { tag: String(post.tag).slice(0, 80) } : {}),
        ...(post.description ? { description: String(post.description).slice(0, 2000) } : {}),
        ...(cleanMedia ? { mediaUrl: cleanMedia } : {}),
        ...(post.placement ? { placement: post.placement } : {}),
        likesCount: 1,
        commentsCount: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
        serverTimestamp: serverTimestamp(),
      })
    );
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, { silentReturn: true });
    return false;
  }
}

export function subscribeToDefiancePosts(onUpdate: (posts: any[]) => void): () => void {
  try {
    const q = query(
      collection(db, DEFIANCE_POSTS_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(80)
    );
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
        handleFirestoreError(error, OperationType.LIST, DEFIANCE_POSTS_COLLECTION, { silentReturn: true });
      }
    );
  } catch {
    return () => {};
  }
}

export async function toggleDefianceReactionInCloud(postId: string): Promise<{ ok: boolean; liked?: boolean }> {
  const authenticatedUid = auth.currentUser?.uid;
  const safePostId = String(postId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  if (!authenticatedUid || !safePostId) return { ok: false };
  const reactionId = `${safePostId}_${authenticatedUid}`;
  const reactionPath = `${DEFIANCE_REACTIONS_COLLECTION}/${reactionId}`;
  try {
    const reactionRef = doc(db, DEFIANCE_REACTIONS_COLLECTION, reactionId);
    const postRef = doc(db, DEFIANCE_POSTS_COLLECTION, safePostId);
    const [reactionSnap, postSnap] = await Promise.all([getDoc(reactionRef), getDoc(postRef)]);

    if (reactionSnap.exists()) {
      await deleteDoc(reactionRef);
      if (postSnap.exists()) {
        const cur = Number(postSnap.data()?.likesCount || 0);
        await updateDoc(postRef, {
          likesCount: Math.max(0, cur - 1),
          updatedAt: new Date().toISOString(),
        }).catch(() => {});
      }
      return { ok: true, liked: false };
    }

    await setDoc(reactionRef, {
      id: reactionId,
      postId: safePostId,
      userUid: authenticatedUid,
      reactionType: 'like',
      createdAt: new Date().toISOString(),
      serverTimestamp: serverTimestamp(),
    });
    if (postSnap.exists()) {
      const cur = Number(postSnap.data()?.likesCount || 0);
      await updateDoc(postRef, {
        likesCount: cur + 1,
        updatedAt: new Date().toISOString(),
      }).catch(() => {});
    }
    return { ok: true, liked: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, reactionPath, { silentReturn: true });
    return { ok: false };
  }
}

export async function addDefianceCommentToCloud(
  postId: string,
  text: string,
  authorHandle = '@pioneer_viewer'
): Promise<boolean> {
  const authenticatedUid = auth.currentUser?.uid;
  const safePostId = String(postId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  const safeText = String(text || '').trim().slice(0, 1000);
  if (!authenticatedUid || !safePostId || !safeText) return false;
  const commentId = `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const path = `${DEFIANCE_COMMENTS_COLLECTION}/${commentId}`;
  try {
    await setDoc(
      doc(db, DEFIANCE_COMMENTS_COLLECTION, commentId),
      cleanData({
        id: commentId,
        postId: safePostId,
        authorUid: authenticatedUid,
        authorHandle: String(authorHandle).slice(0, 100),
        text: safeText,
        createdAt: new Date().toISOString(),
        serverTimestamp: serverTimestamp(),
      })
    );
    const postRef = doc(db, DEFIANCE_POSTS_COLLECTION, safePostId);
    const postSnap = await getDoc(postRef).catch(() => null);
    if (postSnap?.exists()) {
      const cur = Number(postSnap.data()?.commentsCount || 0);
      await updateDoc(postRef, {
        commentsCount: cur + 1,
        updatedAt: new Date().toISOString(),
      }).catch(() => {});
    }
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, { silentReturn: true });
    return false;
  }
}

export function subscribeToDefianceComments(
  postId: string,
  onUpdate: (comments: any[]) => void
): () => void {
  const safePostId = String(postId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  if (!safePostId) return () => {};
  try {
    const q = query(
      collection(db, DEFIANCE_COMMENTS_COLLECTION),
      where('postId', '==', safePostId),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    return onSnapshot(
      q,
      (snapshot) => {
        const items: any[] = [];
        snapshot.forEach((docSnap) => {
          const d = docSnap.data();
          if (d?.text) items.push({ id: docSnap.id, ...d });
        });
        onUpdate(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, DEFIANCE_COMMENTS_COLLECTION, { silentReturn: true });
      }
    );
  } catch {
    return () => {};
  }
}

// ==================== KM 0 & LAVORO P2P CLOUD SYNC ====================

export async function publishKm0ListingToCloud(item: {
  id?: string | number;
  name: string;
  description?: string;
  imageUrl?: string;
  category?: string;
  location: string;
  pricePi: number;
  acceptsPi?: boolean;
  merchantId?: string;
}): Promise<boolean> {
  const authenticatedUid = auth.currentUser?.uid;
  const safeName = String(item?.name || '').trim().slice(0, 200);
  const safeLocation = String(item?.location || '').trim().slice(0, 160);
  const safePrice = Number(item?.pricePi);
  if (!authenticatedUid || !safeName || !safeLocation || !Number.isFinite(safePrice) || safePrice <= 0) {
    return false;
  }
  const docId = String(item.id ? `km0_${item.id}` : `km0_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`)
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  const path = `${KM0_LISTINGS_COLLECTION}/${docId}`;
  try {
    const nowIso = new Date().toISOString();
    await setDoc(
      doc(db, KM0_LISTINGS_COLLECTION, docId),
      cleanData({
        id: docId,
        ownerUid: authenticatedUid,
        name: safeName,
        ...(item.description ? { description: String(item.description).slice(0, 2000) } : {}),
        ...(item.imageUrl && !item.imageUrl.startsWith('blob:') ? { imageUrl: String(item.imageUrl).slice(0, 1024) } : {}),
        ...(item.category ? { category: String(item.category).slice(0, 80) } : {}),
        location: safeLocation,
        pricePi: safePrice,
        acceptsPi: Boolean(item.acceptsPi ?? true),
        ...(item.merchantId ? { merchantId: String(item.merchantId).slice(0, 128) } : {}),
        status: 'active',
        createdAt: nowIso,
        updatedAt: nowIso,
        serverTimestamp: serverTimestamp(),
      })
    );
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, { silentReturn: true });
    return false;
  }
}

export function subscribeToKm0Listings(onUpdate: (items: any[]) => void): () => void {
  try {
    const q = query(collection(db, KM0_LISTINGS_COLLECTION), orderBy('createdAt', 'desc'), limit(80));
    return onSnapshot(
      q,
      (snapshot) => {
        const items: any[] = [];
        snapshot.forEach((docSnap) => {
          const d = docSnap.data();
          if (d?.name) items.push({ id: docSnap.id, ...d });
        });
        onUpdate(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, KM0_LISTINGS_COLLECTION, { silentReturn: true });
      }
    );
  } catch {
    return () => {};
  }
}

export async function publishP2PJobToCloud(job: {
  id?: string | number;
  titolo: string;
  azienda: string;
  descrizione?: string;
  tipo?: 'LAVORO_DIRETTO' | 'SCAMBIO_MERCE_LAVORO' | string;
  location: string;
  compenso: string;
  acceptsPi?: boolean;
  merchantId?: string;
}): Promise<boolean> {
  const authenticatedUid = auth.currentUser?.uid;
  const safeTitle = String(job?.titolo || '').trim().slice(0, 200);
  const safeAzienda = String(job?.azienda || '').trim().slice(0, 160);
  const safeLoc = String(job?.location || '').trim().slice(0, 160);
  const safeCompenso = String(job?.compenso || '').trim().slice(0, 160);
  if (!authenticatedUid || !safeTitle || !safeAzienda || !safeLoc || !safeCompenso) {
    return false;
  }
  const docId = String(job.id ? `job_${job.id}` : `job_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`)
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  const path = `${P2P_JOBS_COLLECTION}/${docId}`;
  try {
    const nowIso = new Date().toISOString();
    await setDoc(
      doc(db, P2P_JOBS_COLLECTION, docId),
      cleanData({
        id: docId,
        ownerUid: authenticatedUid,
        titolo: safeTitle,
        azienda: safeAzienda,
        ...(job.descrizione ? { descrizione: String(job.descrizione).slice(0, 3000) } : {}),
        tipo: job.tipo === 'SCAMBIO_MERCE_LAVORO' ? 'SCAMBIO_MERCE_LAVORO' : 'LAVORO_DIRETTO',
        location: safeLoc,
        compenso: safeCompenso,
        acceptsPi: Boolean(job.acceptsPi ?? false),
        ...(job.merchantId ? { merchantId: String(job.merchantId).slice(0, 128) } : {}),
        status: 'active',
        createdAt: nowIso,
        updatedAt: nowIso,
        serverTimestamp: serverTimestamp(),
      })
    );
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, { silentReturn: true });
    return false;
  }
}

export function subscribeToP2PJobs(onUpdate: (jobs: any[]) => void): () => void {
  try {
    const q = query(collection(db, P2P_JOBS_COLLECTION), orderBy('createdAt', 'desc'), limit(80));
    return onSnapshot(
      q,
      (snapshot) => {
        const items: any[] = [];
        snapshot.forEach((docSnap) => {
          const d = docSnap.data();
          if (d?.titolo) items.push({ id: docSnap.id, ...d });
        });
        onUpdate(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, P2P_JOBS_COLLECTION, { silentReturn: true });
      }
    );
  } catch {
    return () => {};
  }
}
