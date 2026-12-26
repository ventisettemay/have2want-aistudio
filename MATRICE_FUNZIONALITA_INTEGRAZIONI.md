# MATRICE FUNZIONALITÀ ↔ INTEGRAZIONI — HAVE2WANT PLUS

**Data audit:** 2026-12-23
**Totale righe mappate:** 42 elementi (13 pagine orizzontali + 4 livelli verticali + 13 satelliti + flussi economici/pubblicitari/DB/API/test/deploy).
**Classificazione:** `VERIFICATO E FUNZIONANTE`, `PRESENTE MA NON VERIFICATO`, `PARZIALMENTE COMPLETATO`, `NON FUNZIONANTE`, `ASSENTE`, `BLOCCATO`, `NON APPLICABILE`.

---

## A. Struttura T Rovesciata (4 livelli verticali, 13 pagine, 13 satelliti)

| # | Elemento / Pagina / Livello | Satellite | Componente UI | Servizio frontend | Backend / Firestore / Esterno | Stato | Prova |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Vert. 0 · HOME / Orizz. 5 · HOME | Nessuno | `Globo3D.jsx` | `invertedTNavigation.ts` | CelesTrak `/api/satellites/omm` | PARZIALMENTE COMPLETATO | Globo fit responsivo verificato e OMM `200`; 20 pin statici (`isKeyHub`) e header fisso su `isPureHome` (`App.jsx:636`). |
| 2 | Vert. 1 · Geopolitico | Nessuno | `Globo3D.jsx` (layer) | `invertedTNavigation.ts` | Dataset locali `src/data/` | PRESENTE MA NON VERIFICATO | Routing presente (`invertedTNavigation.ts:155-157`); non verificato su dispositivo reale. |
| 3 | Vert. 2 · Mappa 3D | `MAP_SAT` (Landsat 9) | `Urbano3D.jsx`, `MapView3DContainer.jsx` | `globalMapServices.ts` | TomTom, Panoramax, KartaView, Transit, Overpass | PARZIALMENTE COMPLETATO | TomTom status `200`, Panoramax `200`, KartaView `200`, Transit intermittente (timeout 6s → `200`). |
| 4 | Vert. 3 · Meteo Live | `METEO_SAT` (GOES-18) | `MeteoMapView.jsx` | `weatherService.js` | MET Norway, RainViewer, DWD, MetAlerts | PARZIALMENTE COMPLETATO | Tutti i 4 feed live `200`; manca `overscroll-y-contain touch-pan-y` al bottom sheet (`:1053`). |
| 5 | Orizz. 0 · Soccorso | `SOCCORSO_SAT` (NOAA-20) | `WorldEmergencyModal.tsx` | `invertedTNavigation.ts` | Dataset numeri emergenza locali | PRESENTE MA NON VERIFICATO | Componente presente e mappato 1-a-1; non testato end-to-end per singolo paese. |
| 6 | Orizz. 1 · Vetrina PIN | `PUBLISH_STORE_SAT` (ICESAT-2) | `MerchantDetailModal.tsx`, `BusinessSponsorModal.jsx` | `firestoreService.ts` | Firestore `/shops`, `POST /api/campaigns` | PARZIALMENTE COMPLETATO | `publishShopToCloud` richiede Firebase Auth (`firebaseCustomAuthConfigured: false`); `GET /api/campaigns` è `404`. |
| 7 | Orizz. 2 · Pubblicità | `CREATOR_ADS_SAT` (TERRA) | `InvertedTPages.tsx` (`PubblicitaPage`), `CreativeStudio.tsx` | `apiConfig.ts` | `/api/ads/creative/projects`, `/api/ads/campaigns` | NON FUNZIONANTE | `my-auto` taglia cima (`InvertedTPages.tsx:77`); `CreativeStudio.tsx:588` non scorre su mobile; `ads` protetti (`401`). |
| 8 | Orizz. 3 · DefiancePulse | `DEFIANCE_PULSE_SAT` (ISS) | `DefiancePulseHub`, `VideoCreator.tsx` | Stato locale (`defianceCreatorVideos`) | `/api/ai/assist`, `/api/ads/creative/projects`, Firestore `defiance_posts` | NON FUNZIONANTE | `VideoCreator.tsx:745` usa `md:overflow-y-auto` (scroll mobile bloccato); persistenza non uniforme. |
| 9 | Orizz. 4 · Chat | `PI_CHAT_SAT` (TDRS-12) | `PiChatUnifiedHub.tsx`, `VoiceNoteChat.jsx` | `piSdkService.ts` | `/api/chats`, `/api/calls`, Firestore `chats`/`calls` | PRESENTE MA NON VERIFICATO | `/api/chats` restituisce `401` senza auth; `FIREBASE_SERVICE_ACCOUNT` assente blocca auth custom. |
| 10 | Orizz. 6 · Marketplace | `GLOBAL_MARKET_SAT` (TDRS-13) | `GlobalMarketplaceView.tsx` | `firestoreService.ts` | Firestore `/listings`, `/marketplace_orders` | NON FUNZIONANTE | Tab `Baratto` mai attivo (`:295-301`); doppio comparatore (`:263, :330`); nome duplicato con sat. 7. |
| 11 | Orizz. 7 · Prodotti del Mondo | `WORLD_PRODUCTS_SAT` (SENTINEL-2A) | `ProdottiMondoPage.tsx` | `commercialPlansService.ts`, `firestoreService.ts` | Firestore `/marketplace_orders`, `/api/pi/plans/verify` | PARZIALMENTE COMPLETATO | Nome duplicato con `GLOBAL_MARKET_SAT`; vulnerabilità Firestore su ordini e piani (`firestore.rules:568,812`). |
| 12 | Orizz. 8 · Track & Trick | `TRACKTRICK_SAT` (SENTINEL-2B) | `TrackTrickPage.tsx` | `firestoreService.ts` | `/api/ai/assist`, Firestore `tracktrick_reports` | PARZIALMENTE COMPLETATO | Collegamento e routing presenti; persistenza cloud soggetta a Firebase Auth (`503` bridge). |
| 13 | Orizz. 9 · Market Esterni | `EXTERNAL_MARKET_SAT` (AQUA) | `ExternalListings` | Stato / config locale | Link affiliati esterni | PRESENTE MA NON VERIFICATO | Separazione prevista presente; link esterni non testati uno a uno online. |
| 14 | Orizz. 10 · Km0 | `KM0_SAT` (SMAP) | `VetrinaKmZero.tsx` | `firestoreService.ts:985` | Firestore `/km0_products`, `/api/merchant/ai` | PARZIALMENTE COMPLETATO | `firestore.rules:608` usa `km0_products`, ma `firebase-blueprint.json:516` dichiara `km0_listings`. |
| 15 | Orizz. 11 · ActionFlow Hub | `ACTIONFLOW_SAT` (TDRS-11) | `ActionFlowHubModal.tsx` | `actionFlowAppsConfig.ts` (`localStorage`) | Slot URL esterni utente | PARZIALMENTE COMPLETATO | Solo salvataggio `localStorage` locale, nessuna sincronizzazione cloud. |
| 16 | Orizz. 12 · Profilo | Nessuno | `ProfileWalletModal.tsx` | `piIdentityService.ts`, `commercialPlansService.ts`, `verifiedReviewsService.ts` | Firestore `pi_identities`, `user_entitlements`, `plan_purchases`, `verified_reviews` | NON FUNZIONANTE | Criticità regole Firestore (auto-grant piani/KYC/moderazione) + fallback identità simulata fuori Pi Browser. |

---

## B. Integrazioni, backend API, economia e sicurezza

| # | Funzionalità / Endpoint | Chiamante frontend | Backend `server.ts` | Backend `worker.ts` | Servizio esterno / Store | Stato | Prova |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 17 | Health & diagnostica (`/api/health`) | — | Sì (`:644`) | Sì (`:627`) | Stato interno | VERIFICATO E FUNZIONANTE | HTTP `200`; segnala `firebaseCustomAuthConfigured: false`, `idempotencyScope: "local_file"`, `a2uHorizonSigningConfigured: false`. |
| 18 | Stato integrazioni (`/api/integrations/status`) | — | Sì (`:660`) | Sì (`:2726`) | Env vars | PARZIALMENTE COMPLETATO | HTTP `200`: 8/8 chiavi presenti tranne `CF_API_TOKEN` (`cloudflareAi: false`). |
| 19 | Catalogo 249 paesi (`/api/pricing/countries`) | `priceLockClient.ts:105` | Sì (`:666`) | Sì (`:2752`) | Dati prezzi server | VERIFICATO E FUNZIONANTE | HTTP `200`, `count: 249`, `B: 10 USD`, `launchCoefficient: 0.5`. |
| 20 | Tassi cambio (`/api/pricing/currencies`) | Pricing UI | Sì (`:693`) | Sì (`:2782`) | `frankfurter-v2` | VERIFICATO E FUNZIONANTE | HTTP `200`, 161 fiat + 35 crypto + 4 metalli. |
| 21 | Quotazione paese Pi (`/api/pricing/quote`) | `BachecaLavoroP2P.tsx`, `PriceLockCheckout.tsx` | Sì (`:706`) | Sì (`:2795`) | `coingecko:pi-network` | VERIFICATO E FUNZIONANTE | HTTP `200` (es. `DE`, sconto 50%). Nota: fallback `'US'` nei chiamanti UI. |
| 22 | Price Lock HMAC (`POST /api/pricing/lock`) | `priceLockClient.ts:116` | Sì (`:723`) | Sì (`:2819`) | HMAC secret + Cloudflare D1 | NON FUNZIONANTE | HTTP `503` (`secret-not-configured`); D1 commentato in `wrangler.toml`. |
| 23 | Previsioni MET Norway (`/api/weather/metno`) | `weatherService.js:486` | Sì (`:1001`) | Assente | MET Norway 2.0 | VERIFICATO E FUNZIONANTE | HTTP `200` su `server.ts` (manca su `worker.ts`). |
| 24 | Radar RainViewer (`/api/weather/rainviewer`) | `weatherService.js` | Sì (`:977`) | Sì (`:968`) | RainViewer 2.0 | VERIFICATO E FUNZIONANTE | HTTP `200`. |
| 25 | Radar DWD (`/api/weather/dwd-radar`) | `weatherService.js:286` | Sì (`:1172`) | Assente | DWD Open Data | VERIFICATO E FUNZIONANTE | HTTP `200` su `server.ts` (manca su `worker.ts`). |
| 26 | Allerte MetAlerts (`/api/weather/metalerts`) | `globalMapServices.ts:51` | Sì (`:1323`) | Assente | MET Norway MetAlerts 2.0 | VERIFICATO E FUNZIONANTE | HTTP `200` su `server.ts` (manca su `worker.ts`). |
| 27 | Orbite satelliti (`/api/satellites/omm`) | `Globo3D.jsx` | Sì (`:2071`) | Sì (`:1162`) | CelesTrak OMM | VERIFICATO E FUNZIONANTE | HTTP `200` (`noradId=25544` → `ISS (ZARYA)`). |
| 28 | Webcam live (`/api/webcams/nearby`) | Map UI | Sì (`:1967`) | Sì (`:1042`) | Windy Webcams v3 | VERIFICATO E FUNZIONANTE | HTTP `200`. |
| 29 | Street View Panoramax (`/api/streetview/panoramax`) | Map UI | Sì (`:1533`) | Assente | Panoramax | VERIFICATO E FUNZIONANTE | HTTP `200` su `server.ts` (manca su `worker.ts`). |
| 30 | Street View KartaView (`/api/streetview/kartaview`) | Map UI | Sì (`:1556`) | Assente | KartaView | VERIFICATO E FUNZIONANTE | HTTP `200` su `server.ts` (manca su `worker.ts`). |
| 31 | Trasporto pubblico (`/api/transit/global`) | `globalMapServices.ts:182` | Sì (`:1596`) | Assente | Transit upstream | PARZIALMENTE COMPLETATO | Prima prova timeout 6s (HTTP `000`), seconda prova HTTP `200`. |
| 32 | Geolocalizzazione IP (`/api/geo/ip`) | `ipGeoService.ts:35` | Sì (`:1864`) | Sì (`:2731`) | `ipwho.is_edge` | VERIFICATO E FUNZIONANTE | HTTP `200` (IP server). |
| 33 | Stato TomTom (`/api/tomtom/status`) | `globalMapServices.ts:81` | Sì (`:1411`) | Assente | TomTom API | VERIFICATO E FUNZIONANTE | HTTP `200` (`configured: true`); tile non testate con bbox reali. |
| 34 | Config Cloudinary (`/api/media/cloudinary-config`) | `cloudinaryUpload.ts:11` | Sì (`:1416`) | Assente | Cloudinary | VERIFICATO E FUNZIONANTE | HTTP `200` (`configured: true`); upload reale non eseguito. |
| 35 | Guide locali (`/api/guides`) | UI Guide | Sì (`:3287`) | Sì (`:2475`) | Firebase Admin Firestore | NON FUNZIONANTE | HTTP `503`: `FIREBASE_SERVICE_ACCOUNT non configurato`. |
| 36 | Campagne Ads (`GET /api/ads/campaigns`) | Ads UI | Sì (`:3693`) | Sì (`:3081`) | Store ads server | VERIFICATO E FUNZIONANTE | HTTP `200` (`count: 0`). Nota: `GET /api/campaigns` è `404`. |
| 37 | Contatore Ads (`/api/ads/counter`) | `apiConfig.ts:27` | Assente (`404`) | Sì (`:3076`) | Turso / Upstash / Store | NON FUNZIONANTE | HTTP `404` su `server.ts`, contraddice commento `apiConfig.ts:16`. |
| 38 | Rewarded Ads (`useRewardedAd` / `AdRewardHub`) | `AdRewardHub.jsx`, flussi pubblicazione | `/api/ads/session/verify` | Sì (`:3295`) | Pi Ads SDK 2.0 | NON FUNZIONANTE | `useRewardedAd.ts` usa fallback `setTimeout` sempre `completed: true` senza prova server; mismatch tipo `piSdkService.ts`. |
| 39 | Banner pubblicitari (`DisappearingAdBanner`) | Pagine T rovesciata | — | — | `DEFAULT_AD_PAIR` / `SPONSORED_BUSINESSES` | PARZIALMENTE COMPLETATO | Dati fallback statici presenti; 0 campagne reali in `/api/ads/campaigns`. |
| 40 | Build, Lint & Test | CI / Dev | `vite build`, `tsc --noEmit`, `vitest` | — | Local | VERIFICATO E FUNZIONANTE | `tsc --noEmit`: `TSC_OK` (0 errori); `npx vitest run`: **38/38 file, 350/350 test passati** (`26.80s`); build Vite verificata. |
| 41 | Repo GitHub (`ventisettemay/have2want-plus` vs `aistudio`) | — | — | — | GitHub | BLOCCATO | Cartella `.git` e `.github/` assenti nel workspace. |
| 42 | Versione online (`ais-pre-...run.app`) | — | — | — | AI Studio Cloud Run | BLOCCATO | Redirect `/__cookie_check.html` impedisce ispezione automatica senza sessione autenticata. |
| 43 | Tutor contestuale | — | `AutoTutorPill.jsx` | `contextualAiAgents.ts`, `localStorage` | Stato locale | VERIFICATO E FUNZIONANTE (UI/codice) | Persistenza toggle in `h2w_auto_tutor_enabled` (default `false`), suggerimenti contestuali per vista/filtro/paese. |
| 44 | Pi Browser & Pi SDK 2.0 | — | `index.html:17` | `piSdkService.ts` | `sdk.minepi.com/pi-sdk.js` | BLOCCATO | Richiede Pi Browser reale; fuori Pi Browser `authenticateWithPiPortal` simula `@pioneer_XXXX`, `executePiSdkPayment` blocca correttamente. |
| 45 | Pi Ads (rete esterna Pi Network) | — | `AdRewardHub.jsx` | `window.Pi.Ads` | Pi Browser Ads SDK | BLOCCATO | Usa `isAdReady`/`requestAd`/`showAd('rewarded')` solo in Pi Browser; mismatch TS `showRewardedVideo` in `piSdkService.ts:7–19`; disponibilità Testnet non verificabile qui. |
| 46 | H2V Ads sessioni & impressioni | — | `DisappearingAdBanner.tsx` | `server/adService.ts`, `adStore.ts`/`adsStore.ts` | `AD_SESSION_SECRET`, `.runtime-ads.json` / D1 | NON FUNZIONANTE | `AD_SESSION_SECRET` assente da `.env.example` e non monitorato; dual-store divergente (`adStore.ts` vs `adsStore.ts`); `POST /api/ads/session/token` → `401`. |
| 47 | Separazione Testnet vs Mainnet | — | `piSdkService.ts:99` | `server/piA2uService.ts:41–49` | `wrangler.toml:8`, Firestore unico | NON FUNZIONANTE | `wrangler.toml:8` e `/api/pi/config` hanno `sandbox: false` (Mainnet) mentre `.env.example` ha `"true"`; database/collezioni/D1 non separati. |
| 48 | Archivi sicurezza in `public/` | — | — | — | `public/have2want_security_files.*` | NON FUNZIONANTE | `tar.gz` e `.zip` rispondono **HTTP `200`** live esponendo sorgenti backend (`server.ts`, `worker.ts`, `server/*.ts`, `src/`). |
| 49 | Redirect statico `/specifiche` | — | `public/_redirects:3–4` | — | `public/specifiche_tecniche_progetto.html` | NON FUNZIONANTE | `/privacy.html` e `/terms.html` → `200`, ma `/specifiche_tecniche_progetto.html` → **HTTP `404`** (file assente in `public/`). |

---

## C. Contratti `MULTI_NODE_ENDPOINTS` non implementati (`src/lib/apiConfig.ts:21-29`)

| Path dichiarato | Stato | Prova |
| --- | --- | --- |
| `/api/listings` | ASSENTE | Dichiarato `// non implementato` in `apiConfig.ts:22`; assente in `server.ts`. |
| `/api/shops` | ASSENTE | Dichiarato `// non implementato` in `apiConfig.ts:23`; assente in `server.ts`. |
| `/api/expiry` | ASSENTE | Dichiarato `// non implementato` in `apiConfig.ts:24`; assente in `server.ts`. |
| `/api/sku-compare` | ASSENTE | Dichiarato `// non implementato` in `apiConfig.ts:25`; assente in `server.ts`. |
| `/api/cache/feed` | ASSENTE | Dichiarato `// non implementato` in `apiConfig.ts:26`; assente in `server.ts`. |
| `/api/media/upload` | ASSENTE | Dichiarato `// non implementato` in `apiConfig.ts:28`; assente in `server.ts`. |
