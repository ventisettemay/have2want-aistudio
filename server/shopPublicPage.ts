import firebaseConfig from '../firebase-applet-config.json';
import { buildPublicShopUrl, isValidPublicShopId } from './shopQr';

export interface PublicShopProduct {
  id: string;
  name: string;
  description: string;
  category: string;
  location: string;
  pricePi: number | null;
  imageUrl: string;
  updatedAt: string;
}

export interface PublicShopData {
  id: string;
  ownerUid: string;
  name: string;
  category: string;
  categoryLabel: string;
  activityType: string;
  activityLabel: string;
  itineraryNote: string;
  isAvailableToday: boolean;
  city: string;
  region: string;
  countryCode: string;
  description: string;
  promo: string;
  hours: string;
  phone: string;
  website: string;
  flyerUrl: string;
  lat: number | null;
  lng: number | null;
  piAccepted: boolean;
  exclusiveCategoryFounder?: boolean;
  exclusiveCategory?: string;
  exclusiveDiscountPercent?: number | null;
  trialStartedAt?: string;
  trialEndsAt?: string;
  updatedAt: string;
  products: PublicShopProduct[];
}

export interface FirestoreShopEnv {
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_DATABASE_ID?: string;
  FIREBASE_FIRESTORE_DATABASE_ID?: string;
}

const ACTIVITY_LABELS: Record<string, string> = {
  negozio: 'Negozio Fisso',
  ambulante: 'Ambulante & Banco Mobile',
  artigiano: 'Artigiano & Muratore',
  trasportatore: 'Trasportatore & Corriere',
  produttore: 'Produttore Km 0',
};

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\//g, '\\u002f');
}

export function sanitizePublicHttpUrl(rawUrl: unknown): string {
  const raw = String(rawUrl ?? '').trim();
  if (!raw) return '';
  const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw);
  if (hasExplicitScheme && !/^https?:\/\//i.test(raw)) {
    return '';
  }
  try {
    const parsed = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname.includes('.')) {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function sanitizePhoneHref(rawPhone: unknown): string {
  const cleaned = String(rawPhone ?? '').replace(/[^0-9+]/g, '');
  return cleaned.length >= 4 ? `tel:${cleaned}` : '';
}

function decodeFirestoreValue(val: any): any {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return String(val.stringValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('timestampValue' in val) return String(val.timestampValue);
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    const list = Array.isArray(val.arrayValue?.values) ? val.arrayValue.values : [];
    return list.map(decodeFirestoreValue);
  }
  if ('mapValue' in val) {
    return decodeFirestoreFields(val.mapValue?.fields || {});
  }
  return undefined;
}

export function decodeFirestoreFields(fields: Record<string, any> | undefined | null): Record<string, any> {
  const out: Record<string, any> = {};
  if (!fields || typeof fields !== 'object') return out;
  for (const [key, value] of Object.entries(fields)) {
    const decoded = decodeFirestoreValue(value);
    if (decoded !== undefined) {
      out[key] = decoded;
    }
  }
  return out;
}

function resolveActivityLabel(rawType: string, rawCategory: string): string {
  const key = rawType.trim().toLowerCase();
  if (key && ACTIVITY_LABELS[key]) return ACTIVITY_LABELS[key];
  const cat = rawCategory.trim().toLowerCase();
  if (cat.includes('agricol') || cat.includes('km0') || cat.includes('bio')) {
    return ACTIVITY_LABELS.produttore;
  }
  return ACTIVITY_LABELS.negozio;
}

export function mapFirestoreShopDocument(
  shopId: string,
  rawFields: Record<string, any>,
  rawProducts: Record<string, any>[] = []
): PublicShopData | null {
  const name = String(rawFields?.name || '').trim();
  if (!name || rawFields?.isDemo === true || rawFields?.publicPageDisabled === true) {
    return null;
  }

  const trialEndsAt = String(rawFields?.trialEndsAt || '').trim();
  if (trialEndsAt) {
    const endsMs = Date.parse(trialEndsAt);
    if (Number.isFinite(endsMs) && endsMs <= Date.now()) {
      return null;
    }
  }

  const category = String(rawFields.category || '').trim();
  const activityType = String(rawFields.activityType || '').trim().toLowerCase() || 'negozio';
  const latNum = Number(rawFields.lat);
  const lngNum = Number(rawFields.lng);

  const products: PublicShopProduct[] = rawProducts
    .filter((item) => item && !item.isDemo && String(item.name || '').trim().length > 0)
    .slice(0, 24)
    .map((item) => {
      const priceNum = Number(item.pricePi);
      return {
        id: String(item.id || ''),
        name: String(item.name || '').trim(),
        description: String(item.description || '').trim(),
        category: String(item.category || '').trim(),
        location: String(item.location || '').trim(),
        pricePi: Number.isFinite(priceNum) && priceNum >= 0 ? priceNum : null,
        imageUrl: sanitizePublicHttpUrl(item.imageUrl),
        updatedAt: String(item.updatedAt || item.createdAt || ''),
      };
    });

  return {
    id: shopId,
    ownerUid: String(rawFields.ownerUid || '').trim(),
    name,
    category,
    categoryLabel: String(rawFields.categoryLabel || category || 'Attività Locale').trim(),
    activityType,
    activityLabel: resolveActivityLabel(activityType, category),
    itineraryNote: String(rawFields.itineraryNote || '').trim(),
    isAvailableToday: rawFields.isAvailableToday !== false,
    city: String(rawFields.city || '').trim(),
    region: String(rawFields.region || '').trim(),
    countryCode: String(rawFields.countryCode || '').trim(),
    description: String(rawFields.description || '').trim(),
    promo: String(rawFields.adHeadline || rawFields.promo || '').trim(),
    hours: String(rawFields.hours || '').trim(),
    phone: String(rawFields.phone || '').trim(),
    website: sanitizePublicHttpUrl(rawFields.website),
    flyerUrl: sanitizePublicHttpUrl(rawFields.flyerUrl),
    lat: Number.isFinite(latNum) && latNum >= -90 && latNum <= 90 ? latNum : null,
    lng: Number.isFinite(lngNum) && lngNum >= -180 && lngNum <= 180 ? lngNum : null,
    piAccepted: rawFields.piAccepted !== false,
    exclusiveCategoryFounder: rawFields.exclusiveCategoryFounder === true,
    exclusiveCategory: String(rawFields.exclusiveCategory || '').trim(),
    exclusiveDiscountPercent: Number.isFinite(Number(rawFields.exclusiveDiscountPercent))
      ? Number(rawFields.exclusiveDiscountPercent)
      : null,
    trialStartedAt: String(rawFields.trialStartedAt || '').trim(),
    trialEndsAt,
    updatedAt: String(rawFields.updatedAt || ''),
    products,
  };
}

export async function fetchPublicShopFromFirestore(
  shopId: string,
  env: FirestoreShopEnv = {},
  fetchFn: typeof fetch = fetch
): Promise<PublicShopData | null> {
  if (!isValidPublicShopId(shopId)) {
    return null;
  }

  const projectId = String(env.FIREBASE_PROJECT_ID || firebaseConfig.projectId || '').trim();
  const databaseId = String(
    env.FIREBASE_DATABASE_ID ||
      env.FIREBASE_FIRESTORE_DATABASE_ID ||
      firebaseConfig.firestoreDatabaseId ||
      '(default)'
  ).trim();

  if (!projectId || !databaseId) {
    return null;
  }

  const baseDocsUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(databaseId)}/documents`;

  const shopUrl = `${baseDocsUrl}/shops/${encodeURIComponent(shopId)}`;
  const shopRes = await fetchFn(shopUrl, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  if (shopRes.status === 404 || !shopRes.ok) {
    return null;
  }

  const shopJson = (await shopRes.json().catch(() => null)) as { fields?: Record<string, any> } | null;
  if (!shopJson?.fields) {
    return null;
  }

  const decodedShop = decodeFirestoreFields(shopJson.fields);
  const ownerUid = String(decodedShop.ownerUid || '').trim();

  let rawProducts: Record<string, any>[] = [];
  try {
    const queryRes = await fetchFn(`${baseDocsUrl}:runQuery`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'km0_products' }],
          where: ownerUid
            ? {
                fieldFilter: {
                  field: { fieldPath: 'ownerUid' },
                  op: 'EQUAL',
                  value: { stringValue: ownerUid },
                },
              }
            : {
                fieldFilter: {
                  field: { fieldPath: 'merchantId' },
                  op: 'EQUAL',
                  value: { stringValue: shopId },
                },
              },
          limit: 24,
        },
      }),
    });
    if (queryRes.ok) {
      const rows = (await queryRes.json().catch(() => [])) as Array<{ document?: { name?: string; fields?: Record<string, any> } }>;
      if (Array.isArray(rows)) {
        rawProducts = rows
          .filter((r) => r?.document?.fields)
          .map((r) => {
            const docName = String(r.document?.name || '');
            const docId = docName.split('/').pop() || '';
            const fields = decodeFirestoreFields(r.document!.fields);
            return { id: docId, ...fields };
          });
      }
    }
  } catch {
    rawProducts = [];
  }

  return mapFirestoreShopDocument(shopId, decodedShop, rawProducts);
}

export function buildShopPwaManifest(shop: PublicShopData, origin: string) {
  const safePath = `/negozio/${encodeURIComponent(shop.id)}`;
  const cleanShortName =
    shop.name
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 12)
      .trim() || 'Negozio';

  return {
    id: safePath,
    name: shop.name.slice(0, 48),
    short_name: cleanShortName,
    description: (shop.description || `${shop.activityLabel} su HAVE2WANT PLUS`).slice(0, 180),
    start_url: safePath,
    scope: safePath,
    display: 'standalone',
    theme_color: '#09090b',
    background_color: '#09090b',
    lang: 'it',
    categories: ['shopping', 'business', 'local'],
    icons: [
      {
        src: `${origin.replace(/\/+$/, '')}/pwa-192x192.png`,
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: `${origin.replace(/\/+$/, '')}/pwa-512x512.png`,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: `${origin.replace(/\/+$/, '')}/pwa-maskable-512x512.png`,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}

export function buildShopServiceWorkerJs(shopId: string): string {
  const safeId = encodeURIComponent(shopId);
  const cacheName = `h2w-shop-pwa-${safeId}-v1`;
  const pageUrl = `/negozio/${safeId}`;
  const dataUrl = `/api/shop/public/${safeId}`;

  return `const CACHE_NAME = ${JSON.stringify(cacheName)};
const SHELL_URLS = [${JSON.stringify(pageUrl)}, ${JSON.stringify(dataUrl)}, "/pwa-192x192.png", "/pwa-512x512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_URLS)).catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone)).catch(() => undefined);
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
`;
}

export function renderPublicShopNotFoundHtml(shopId: string): string {
  const escapedId = escapeHtml(shopId);
  return `<!doctype html>
<html lang="it">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Attività non trovata — HAVE2WANT PLUS</title>
  <style>
    body { margin:0; font-family: system-ui,-apple-system,sans-serif; background:#09090b; color:#f4f4f5; min-height:100vh; display:flex; align-items:center; justify-content:center; padding:24px; }
    .box { max-width:440px; width:100%; background:#111114; border:1px solid #27272a; border-radius:16px; padding:24px; text-align:center; }
    h1 { margin:0 0 8px; font-size:20px; color:#fff; }
    p { margin:0 0 18px; font-size:14px; color:#a1a1aa; line-height:1.5; }
    a { display:inline-block; padding:10px 16px; border-radius:10px; background:#00ff66; color:#09090b; font-weight:800; text-decoration:none; font-size:13px; }
  </style>
</head>
<body>
  <div class="box">
    <h1>Scheda non trovata</h1>
    <p>L'attività richiesta (<code>${escapedId}</code>) non risulta registrata o attiva su HAVE2WANT PLUS.</p>
    <a href="/">Torna su HAVE2WANT PLUS</a>
  </div>
</body>
</html>`;
}

export function renderPublicShopHtml(shop: PublicShopData, origin: string, qrSvg: string): string {
  const publicUrl = buildPublicShopUrl(origin, shop.id);
  const encodedId = encodeURIComponent(shop.id);
  const phoneHref = sanitizePhoneHref(shop.phone);
  const safeWebsite = sanitizePublicHttpUrl(shop.website);
  const safeFlyerUrl = sanitizePublicHttpUrl(shop.flyerUrl);
  const mapsUrl =
    shop.lat !== null && shop.lng !== null
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${shop.lat},${shop.lng}`)}`
      : '';
  const territoryLabel = [shop.city, shop.region, shop.countryCode].filter(Boolean).join(' · ') || 'Territorio locale';

  const productsHtml =
    shop.products.length > 0
      ? `<section class="card">
          <div class="section-head">
            <h2>Prodotti e Servizi live</h2>
            <span class="muted">${shop.products.length} attivi</span>
          </div>
          <div id="products-list" class="products-grid">
            ${shop.products
              .map(
                (p) => {
                  const safeImg = sanitizePublicHttpUrl(p.imageUrl);
                  return `<article class="product-item">
                  ${safeImg ? `<img src="${escapeHtml(safeImg)}" alt="${escapeHtml(p.name)}" class="product-img" loading="lazy" />` : ''}
                  <div class="product-body">
                    <div class="product-top">
                      <strong>${escapeHtml(p.name)}</strong>
                      ${p.pricePi !== null ? `<span class="pi-tag">${escapeHtml(p.pricePi)} π</span>` : ''}
                    </div>
                    ${p.description ? `<p class="product-desc">${escapeHtml(p.description)}</p>` : ''}
                    ${p.location ? `<div class="muted small">${escapeHtml(p.location)}</div>` : ''}
                  </div>
                </article>`;
                }
              )
              .join('')}
          </div>
        </section>`
      : `<section class="card">
          <div class="section-head">
            <h2>Vetrina Live</h2>
          </div>
          <p id="products-empty" class="muted">Nessun articolo aggiuntivo pubblicato al momento. Quando l'esercente aggiorna dal cellulare, i prodotti compaiono qui automaticamente.</p>
          <div id="products-list" class="products-grid"></div>
        </section>`;

  return `<!doctype html>
<html lang="it">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>${escapeHtml(shop.name)} — Vetrina & Mini-App</title>
  <meta name="description" content="${escapeHtml(shop.description || `${shop.name} · ${territoryLabel}`)}" />
  <meta property="og:title" content="${escapeHtml(shop.name)}" />
  <meta property="og:description" content="${escapeHtml(shop.description || `${shop.activityLabel} · ${territoryLabel}`)}" />
  <meta property="og:type" content="website" />
  <meta name="theme-color" content="#09090b" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <meta name="apple-mobile-web-app-title" content="${escapeHtml(shop.name.slice(0, 12))}" />
  <link rel="icon" type="image/svg+xml" href="/icon.svg" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
  <link rel="manifest" href="/negozio/${encodedId}/manifest.webmanifest" />
  <script type="application/ld+json">${safeJsonForScript({
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    name: shop.name,
    description: shop.description || `${shop.activityLabel} · ${territoryLabel}`,
    url: `${origin}/negozio/${encodedId}`,
    ...(sanitizePublicHttpUrl(shop.flyerUrl) ? { image: sanitizePublicHttpUrl(shop.flyerUrl) } : {}),
    ...(shop.phone ? { telephone: shop.phone } : {}),
    ...(shop.city || shop.region || shop.countryCode
      ? {
          address: {
            '@type': 'PostalAddress',
            ...(shop.city ? { addressLocality: shop.city } : {}),
            ...(shop.region ? { addressRegion: shop.region } : {}),
            ...(shop.countryCode ? { addressCountry: shop.countryCode } : {}),
          },
        }
      : {}),
    ...(typeof shop.lat === 'number' && typeof shop.lng === 'number' && Number.isFinite(shop.lat) && Number.isFinite(shop.lng)
      ? {
          geo: {
            '@type': 'GeoCoordinates',
            latitude: shop.lat,
            longitude: shop.lng,
          },
        }
      : {}),
    ...(shop.hours ? { openingHours: shop.hours } : {}),
    ...(shop.piAccepted ? { paymentAccepted: 'Pi Coin' } : {}),
  })}</script>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body { margin:0; font-family: system-ui,-apple-system,Segoe UI,Roboto,sans-serif; background:#09090b; color:#f4f4f5; line-height:1.45; }
    .wrap { max-width:720px; margin:0 auto; padding:16px 16px 48px; display:flex; flex-direction:column; gap:14px; }
    .topbar { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; }
    .brand { font-size:11px; font-weight:800; letter-spacing:0.08em; text-transform:uppercase; color:#00ff66; text-decoration:none; }
    .offline-pill { display:none; padding:5px 10px; border-radius:999px; background:#92400e; color:#fef3c7; font-size:11px; font-weight:700; }
    .card { background:#111115; border:1px solid #27272a; border-radius:16px; padding:16px; }
    .hero-head { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; flex-wrap:wrap; }
    .badge { display:inline-block; padding:4px 9px; border-radius:8px; background:#052e16; color:#4ade80; border:1px solid #14532d; font-size:11px; font-weight:800; text-transform:uppercase; letter-spacing:0.04em; }
    .status-badge { display:inline-block; padding:4px 9px; border-radius:8px; font-size:11px; font-weight:700; margin-left:6px; }
    .status-on { background:#022c22; color:#34d399; border:1px solid #065f46; }
    .status-off { background:#27272a; color:#d4d4d8; border:1px solid #3f3f46; }
    h1 { margin:8px 0 4px; font-size:24px; line-height:1.15; color:#fff; }
    h2 { margin:0; font-size:14px; text-transform:uppercase; letter-spacing:0.05em; color:#e4e4e7; }
    .muted { color:#a1a1aa; font-size:13px; }
    .small { font-size:12px; }
    .itinerary { margin-top:10px; padding:10px 12px; border-radius:10px; background:#0c1813; border:1px solid #14532d; color:#d1fae5; font-size:13px; }
    .promo { margin-top:10px; padding:10px 12px; border-radius:10px; background:#1c1917; border:1px solid #78350f; color:#fde68a; font-size:13px; font-weight:700; }
    .actions { display:flex; flex-wrap:wrap; gap:8px; margin-top:14px; }
    .btn { appearance:none; border:1px solid #27272a; background:#18181b; color:#fff; padding:10px 14px; border-radius:10px; font-size:13px; font-weight:700; cursor:pointer; text-decoration:none; display:inline-flex; align-items:center; gap:6px; }
    .btn-primary { background:#00ff66; color:#09090b; border-color:#00ff66; font-weight:800; }
    .btn-pi { background:#3b0764; color:#f3e8ff; border-color:#6b21a8; }
    .meta-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); gap:10px; margin-top:12px; }
    .meta-box { background:#09090b; border:1px solid #1f1f24; border-radius:10px; padding:10px 12px; }
    .meta-label { font-size:10px; text-transform:uppercase; letter-spacing:0.06em; color:#71717a; font-weight:700; display:block; margin-bottom:2px; }
    .flyer-img { width:100%; max-height:280px; object-fit:cover; border-radius:12px; margin-top:12px; border:1px solid #27272a; }
    .section-head { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:10px; }
    .products-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:10px; }
    .product-item { background:#09090b; border:1px solid #27272a; border-radius:12px; overflow:hidden; display:flex; flex-direction:column; }
    .product-img { width:100%; height:140px; object-fit:cover; background:#18181b; }
    .product-body { padding:10px 12px; display:flex; flex-direction:column; gap:6px; }
    .product-top { display:flex; align-items:flex-start; justify-content:space-between; gap:8px; }
    .pi-tag { font-family:ui-monospace,monospace; font-weight:800; color:#00ff66; font-size:13px; white-space:nowrap; }
    .product-desc { margin:0; font-size:12px; color:#d4d4d8; }
    .qr-wrap { display:flex; align-items:center; gap:14px; flex-wrap:wrap; }
    .qr-box { width:116px; height:116px; background:#fff; padding:6px; border-radius:10px; flex-shrink:0; }
    .qr-box svg { width:100%; height:100%; display:block; }
    .modal-backdrop { display:none; position:fixed; inset:0; background:rgba(0,0,0,0.78); align-items:center; justify-content:center; padding:16px; z-index:50; }
    .modal-backdrop.open { display:flex; }
    .modal-panel { max-width:360px; width:100%; background:#18181b; border:1px solid #3f3f46; border-radius:16px; padding:18px; }
    .toast { position:fixed; bottom:18px; left:50%; transform:translateX(-50%); background:#00ff66; color:#09090b; padding:8px 14px; border-radius:999px; font-weight:800; font-size:12px; display:none; z-index:60; }
  </style>
</head>
<body>
  <main class="wrap">
    <div class="topbar">
      <a class="brand" href="/">HAVE2WANT PLUS · Vetrina Pubblica</a>
      <div style="display:flex;align-items:center;gap:8px;">
        <span id="offline-pill" class="offline-pill">Modalità offline · Dati salvati</span>
        <button id="refresh-btn" type="button" class="btn" style="padding:6px 10px;font-size:11px;">Aggiorna ora</button>
      </div>
    </div>

    <section class="card">
      <div class="hero-head">
        <div>
          <span id="shop-activity" class="badge">${escapeHtml(shop.activityLabel)}</span>
          <span id="shop-availability" class="status-badge ${shop.isAvailableToday ? 'status-on' : 'status-off'}">
            ${shop.isAvailableToday ? 'Disponibile oggi' : 'Non operativo oggi'}
          </span>
          ${shop.exclusiveCategoryFounder ? `<span class="status-badge" style="background:#422006;color:#fde047;border:1px solid #a16207;">Esclusiva #1 · -${escapeHtml(shop.exclusiveDiscountPercent || 50)}% Fiducia · Prova 30gg</span>` : ''}
          <h1 id="shop-name">${escapeHtml(shop.name)}</h1>
          <div id="shop-territory" class="muted">${escapeHtml(shop.categoryLabel)} · ${escapeHtml(territoryLabel)}</div>
        </div>
      </div>

      ${safeFlyerUrl ? `<img src="${escapeHtml(safeFlyerUrl)}" alt="${escapeHtml(shop.name)}" class="flyer-img" />` : ''}

      <p id="shop-description" style="margin:12px 0 0;color:#e4e4e7;font-size:14px;">
        ${escapeHtml(shop.description || 'Attività locale collegata a HAVE2WANT PLUS.')}
      </p>

      ${shop.itineraryNote ? `<div id="shop-itinerary" class="itinerary"><strong>Zona / Itinerario attuale:</strong> ${escapeHtml(shop.itineraryNote)}</div>` : `<div id="shop-itinerary" class="itinerary" style="display:none;"></div>`}
      ${shop.promo ? `<div id="shop-promo" class="promo">${escapeHtml(shop.promo)}</div>` : `<div id="shop-promo" class="promo" style="display:none;"></div>`}

      <div class="meta-grid">
        ${shop.hours ? `<div class="meta-box"><span class="meta-label">Orari</span><span>${escapeHtml(shop.hours)}</span></div>` : ''}
        ${shop.phone ? `<div class="meta-box"><span class="meta-label">Telefono</span><a href="${escapeHtml(phoneHref)}" style="color:#4ade80;text-decoration:none;font-weight:700;">${escapeHtml(shop.phone)}</a></div>` : ''}
        ${safeWebsite ? `<div class="meta-box"><span class="meta-label">Sito esterno</span><a href="${escapeHtml(safeWebsite)}" target="_blank" rel="noopener noreferrer" style="color:#93c5fd;word-break:break-all;">${escapeHtml(safeWebsite)}</a></div>` : ''}
        <div class="meta-box"><span class="meta-label">Pagamenti Pi</span><span>${shop.piAccepted ? 'Accetta Pi Coin (π)' : 'Contatto diretto in sede'}</span></div>
      </div>

      <div class="actions">
        <button id="pwa-install-btn" type="button" class="btn btn-primary" style="display:none;">Installa Mini-App sul Telefono</button>
        <button id="ios-install-btn" type="button" class="btn btn-primary" style="display:none;">Installa su iPhone / iPad</button>
        <button id="share-btn" type="button" class="btn">Condividi Link</button>
        ${mapsUrl ? `<a class="btn" href="${escapeHtml(mapsUrl)}" target="_blank" rel="noopener noreferrer">Apri Mappa</a>` : ''}
        <a class="btn btn-pi" href="/">Apri in HAVE2WANT PLUS</a>
      </div>
    </section>

    ${productsHtml}

    <section class="card">
      <div class="qr-wrap">
        <div class="qr-box">${qrSvg}</div>
        <div style="flex:1;min-width:200px;">
          <h2 style="margin-bottom:4px;">QR & Link Mini-App</h2>
          <p class="muted" style="margin:0 0 8px;">Condividi o inquadra questo QR Code per aprire e installare la Mini-App aggiornata in tempo reale di ${escapeHtml(shop.name)}.</p>
          <code style="font-size:11px;color:#4ade80;word-break:break-all;">${escapeHtml(publicUrl)}</code>
        </div>
      </div>
    </section>
  </main>

  <div id="ios-modal" class="modal-backdrop" role="dialog" aria-modal="true" aria-label="Installa su iPhone">
    <div class="modal-panel">
      <h2 style="margin-bottom:8px;">Installa su iPhone / iPad</h2>
      <p class="muted" style="margin:0 0 12px;">
        1. Tocca l'icona <strong>Condividi</strong> nella barra di Safari.<br/>
        2. Scorri e tocca <strong>Aggiungi alla schermata Home</strong>.
      </p>
      <button id="ios-close-btn" type="button" class="btn btn-primary" style="width:100%;justify-content:center;">Chiudi</button>
    </div>
  </div>

  <div id="toast" class="toast">Link copiato!</div>

  <script>
    (function () {
      var shopId = ${safeJsonForScript(shop.id)};
      var shareUrl = ${safeJsonForScript(publicUrl)};
      var shareTitle = ${safeJsonForScript(shop.name)};

      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('/negozio/' + encodeURIComponent(shopId) + '/sw.js', {
          scope: '/negozio/' + encodeURIComponent(shopId)
        }).catch(function () {});
      }

      var offlinePill = document.getElementById('offline-pill');
      function updateOnlineBadge() {
        if (!offlinePill) return;
        offlinePill.style.display = navigator.onLine ? 'none' : 'inline-block';
      }
      window.addEventListener('online', updateOnlineBadge);
      window.addEventListener('offline', updateOnlineBadge);
      updateOnlineBadge();

      var installBtn = document.getElementById('pwa-install-btn');
      var iosBtn = document.getElementById('ios-install-btn');
      var iosModal = document.getElementById('ios-modal');
      var iosCloseBtn = document.getElementById('ios-close-btn');
      var deferredPrompt = null;
      var isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
      var isIos = /iphone|ipad|ipod/i.test(window.navigator.userAgent || '');

      if (!isStandalone && isIos && iosBtn) {
        iosBtn.style.display = 'inline-flex';
      }

      window.addEventListener('beforeinstallprompt', function (e) {
        e.preventDefault();
        deferredPrompt = e;
        if (!isStandalone && installBtn) {
          installBtn.style.display = 'inline-flex';
        }
      });

      window.addEventListener('appinstalled', function () {
        deferredPrompt = null;
        if (installBtn) installBtn.style.display = 'none';
      });

      if (installBtn) {
        installBtn.addEventListener('click', function () {
          if (!deferredPrompt) return;
          deferredPrompt.prompt();
          deferredPrompt.userChoice.finally(function () {
            deferredPrompt = null;
            installBtn.style.display = 'none';
          });
        });
      }

      if (iosBtn && iosModal) {
        iosBtn.addEventListener('click', function () { iosModal.classList.add('open'); });
      }
      if (iosCloseBtn && iosModal) {
        iosCloseBtn.addEventListener('click', function () { iosModal.classList.remove('open'); });
      }

      function showToast(msg) {
        var el = document.getElementById('toast');
        if (!el) return;
        el.textContent = msg;
        el.style.display = 'block';
        setTimeout(function () { el.style.display = 'none'; }, 2400);
      }

      var shareBtn = document.getElementById('share-btn');
      if (shareBtn) {
        shareBtn.addEventListener('click', function () {
          if (navigator.share) {
            navigator.share({ title: shareTitle, url: shareUrl }).catch(function () {});
            return;
          }
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(shareUrl).then(function () {
              showToast('Link copiato!');
            }).catch(function () {});
          }
        });
      }

      function escapeNodeText(text) {
        return String(text == null ? '' : text);
      }

      function syncLiveShop() {
        return fetch('/api/shop/public/' + encodeURIComponent(shopId), { cache: 'no-store' })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (payload) {
            if (!payload || !payload.success || !payload.shop) return;
            var s = payload.shop;
            var nameEl = document.getElementById('shop-name');
            var descEl = document.getElementById('shop-description');
            var availEl = document.getElementById('shop-availability');
            var actEl = document.getElementById('shop-activity');
            var itinEl = document.getElementById('shop-itinerary');
            var promoEl = document.getElementById('shop-promo');
            if (nameEl && s.name) nameEl.textContent = escapeNodeText(s.name);
            if (descEl && s.description) descEl.textContent = escapeNodeText(s.description);
            if (actEl && s.activityLabel) actEl.textContent = escapeNodeText(s.activityLabel);
            if (availEl) {
              availEl.textContent = s.isAvailableToday ? 'Disponibile oggi' : 'Non operativo oggi';
              availEl.className = 'status-badge ' + (s.isAvailableToday ? 'status-on' : 'status-off');
            }
            if (itinEl) {
              if (s.itineraryNote) {
                itinEl.style.display = 'block';
                itinEl.textContent = 'Zona / Itinerario attuale: ' + escapeNodeText(s.itineraryNote);
              } else {
                itinEl.style.display = 'none';
              }
            }
            if (promoEl) {
              if (s.promo) {
                promoEl.style.display = 'block';
                promoEl.textContent = escapeNodeText(s.promo);
              } else {
                promoEl.style.display = 'none';
              }
            }
            var listEl = document.getElementById('products-list');
            var emptyEl = document.getElementById('products-empty');
            if (listEl && Array.isArray(s.products)) {
              while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
              if (emptyEl) emptyEl.style.display = s.products.length ? 'none' : 'block';
              s.products.forEach(function (p) {
                var art = document.createElement('article');
                art.className = 'product-item';
                var imgUrl = String(p.imageUrl || '').trim();
                var lowerImgUrl = imgUrl.toLowerCase();
                if (imgUrl && (lowerImgUrl.indexOf('https://') === 0 || lowerImgUrl.indexOf('http://') === 0)) {
                  var img = document.createElement('img');
                  img.className = 'product-img';
                  img.src = imgUrl;
                  img.alt = escapeNodeText(p.name);
                  art.appendChild(img);
                }
                var body = document.createElement('div');
                body.className = 'product-body';
                var top = document.createElement('div');
                top.className = 'product-top';
                var strong = document.createElement('strong');
                strong.textContent = escapeNodeText(p.name);
                top.appendChild(strong);
                if (typeof p.pricePi === 'number') {
                  var tag = document.createElement('span');
                  tag.className = 'pi-tag';
                  tag.textContent = p.pricePi + ' π';
                  top.appendChild(tag);
                }
                body.appendChild(top);
                if (p.description) {
                  var pd = document.createElement('p');
                  pd.className = 'product-desc';
                  pd.textContent = escapeNodeText(p.description);
                  body.appendChild(pd);
                }
                art.appendChild(body);
                listEl.appendChild(art);
              });
            }
          })
          .catch(function () {});
      }

      var refreshBtn = document.getElementById('refresh-btn');
      if (refreshBtn) {
        refreshBtn.addEventListener('click', function () {
          syncLiveShop().then(function () { showToast('Dati aggiornati!'); });
        });
      }
      if (isStandalone) {
        syncLiveShop();
      }
    })();
  </script>
</body>
</html>`;
}
