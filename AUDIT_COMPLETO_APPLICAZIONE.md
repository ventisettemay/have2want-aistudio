# AUDIT TECNICO INTEGRALE E CERTIFICAZIONE DELLO STATO REALE — HAVE2WANT PLUS

**Data audit:** 2026-12-23
**Modalità:** Sola lettura (nessun file applicativo modificato, nessuna eliminazione, nessun push/deploy, nessuna dipendenza installata).
**Regola di classificazione:** Nessuna percentuale di completamento inventata. Ogni elemento porta uno degli stati ufficiali richiesti con prova verificabile.

---

## Legenda stati obbligatori

- **VERIFICATO E FUNZIONANTE:** test reale eseguito con esito positivo documentato.
- **PRESENTE MA NON VERIFICATO:** codice presente ma funzionamento end-to-end non verificabile in questo ambiente.
- **PARZIALMENTE COMPLETATO:** alcune parti funzionano, altre risultano mancanti, incomplete o incoerenti.
- **NON FUNZIONANTE:** errore o guasto riprodotto e documentato.
- **ASSENTE:** funzionalità prevista ma non implementata nel codice esaminato.
- **BLOCCATO:** verifica impedita da mancanza di accessi, credenziali, repository Git o ambiente esterno.
- **NON APPLICABILE:** elemento non previsto dal perimetro del progetto.

---

## 1. Identificazione e perimetro

| Elemento | Stato | Prova / Dettaglio verificato |
| --- | --- | --- |
| Workspace locale (`package.json`) | VERIFICATO E FUNZIONANTE | `name: "have2want-plus"`, `version: "1.0.0"`, `type: "module"`, `dev: "tsx server.ts"`, `start: "node dist/server.cjs"`. `vite` (`^6.2.3`) duplicato in `dependencies` e `devDependencies`. |
| Repository Git (`ventisettemay/have2want-plus` vs `ventisettemay/have2want-aistudio`) | BLOCCATO | Cartella `.git` assente (`fatal: not a git repository`). Impossibile determinare branch, commit di riferimento, storia Git o differenze tra i due repository remoti. |
| Confronto versione pubblicata vs repository | BLOCCATO | L'URL `https://ais-pre-77usxts3xh2oetsnkh426l-523337524085.europe-west3.run.app` risponde HTTP 200 ma reindirizza al gate di autenticazione `/__cookie_check.html?return_url=...`. Impossibile ispezionare automaticamente il contenuto online autenticato. |
| Conteggio file workspace | VERIFICATO E FUNZIONANTE | `src + server + public` = **214 file** (`tests/` = **42 elementi**); archivio copia `HAVE2WANT-PLUS_v2.0_2026-12-16/` = **272 file**. |
| Allineamento sorgenti vs archivio `HAVE2WANT-PLUS_v2.0_2026-12-16/` | VERIFICATO E FUNZIONANTE | `diff -q` senza differenze sui moduli core verificati (`App.jsx`, `MapView3DContainer.jsx`, `InvertedTPages.tsx`, `Globo3D.jsx`, `Urbano3D.jsx`, `MeteoMapView.jsx`, `server.ts`, `worker.ts`). Manifest SHA-256 presente (271 voci). |
| File protetti root | PARZIALMENTE COMPLETATO | `flat_database.json` (810 byte, 2 record esempio BMW X5 / Audi Q5) presente; `HAVE2WANT_MASTER_SPECIFICATION_v1.0.md` (26.450 byte, 362 righe) presente; **`app.ls` ASSENTE** (`ls: cannot access 'app.ls': No such file or directory`). |
| Configurazione Firebase client (`firebase-applet-config.json`) | PRESENTE MA NON VERIFICATO | Campi letti senza stampare valori segreti: `projectId` e `firestoreDatabaseId` configurati, `authDomain` e chiave web presenti. Test scrittura/lettura autenticata non eseguibile senza login Firebase/Pi reale. |
| Configurazione Cloudflare Worker (`wrangler.toml`) | PARZIALMENTE COMPLETATO | Worker `urbano3d-api`, `main = "worker.ts"`, `VITE_PI_SANDBOX = "false"`, `ALLOWED_ORIGINS = ""`. **Blocco `[[d1_databases]]` commentato** (`DB` non collegato ⇒ `/api/pricing/lock` restituisce 503 fail-closed sul Worker). |

---

## 2. Analisi completa dell'applicazione

### 2.1 Frontend (struttura, navigazione, componenti, UX mobile/desktop)

- **Shell principale e Home (`src/App.jsx`, `src/components/have2want/MapView3DContainer.jsx`)**:
  - `VERIFICATO E FUNZIONANTE` (rendering/build/test) per avvio shell SPA, header, switch livelli verticali e pagine orizzontali.
  - `PARZIALMENTE COMPLETATO`: `src/App.jsx:636` mantiene `#have2want-main-header` sempre visibile anche in `isPureHome`. `src/components/have2want/AutoRotatingBar.tsx:16` disabilitata (`return null`).
  - `NON FUNZIONANTE`: handler vuoti (no-op) trovati in `src/App.jsx:1058` (`onSelectListing={() => {}}`), `src/components/have2want/InvertedTPages.tsx:235` (`onClose={() => {}}`), `src/components/have2want/MapView3DContainer.jsx:1695–1696` (`() => {}`).
- **Swipe e contenitori scroll (`src/components/have2want/InvertedTPages.tsx`, `CreativeStudio.tsx`, `VideoCreator.tsx`, `MeteoMapView.jsx`)**:
  - `NON FUNZIONANTE`: `InvertedTPages.tsx:566` e `:595` contengono `(isInBottom20Percent(start.y) || true)`, che annulla completamente la restrizione dello swipe orizzontale al 20% inferiore dello schermo.
  - `NON FUNZIONANTE`: `InvertedTPages.tsx:77` (`PubblicitaPage`) usa `my-auto` dentro `overflow-y-auto`, tagliando la parte superiore del contenuto quando supera l'altezza viewport.
  - `NON FUNZIONANTE`: `CreativeStudio.tsx:588` e `VideoCreator.tsx:745` usano `md:overflow-y-auto`, disabilitando lo scroll verticale su mobile (`< md`).
  - `PARZIALMENTE COMPLETATO`: `MeteoMapView.jsx:1053` privo di `overscroll-y-contain touch-pan-y` sul bottom sheet scrollabile.
  - `src/index.css` imposta `html, body, #root { overflow: hidden; }` (coerente con SPA viewport-locked ma richiede scroll interno esplicito in ogni pagina/modale).
- **Marketplace e comparazione (`src/components/have2want/GlobalMarketplaceView.tsx`)**:
  - `NON FUNZIONANTE`: il tab `Baratto` (`GlobalMarketplaceView.tsx:295–301`) imposta `activeSection('ANNUNCI_P2P')`, ma la condizione di evidenziazione controlla `activeSection === 'BARATTO'` (stato mai attivo).
  - `PARZIALMENTE COMPLETATO`: doppio comparatore presente simultaneamente — `PriceComparator` legacy sempre visibile sopra i tab (`:263`) più `UniversalComparatorPanel` dentro il tab `COMPARATOR` (`:330`).
- **Fallback Paese/valuta cablati (violazione regola anti-hardcoding)**:
  - `NON FUNZIONANTE` (rispetto alla specifica): `BachecaLavoroP2P.tsx:48` (`'US'`), `PriceLockCheckout.tsx:49` (`'US'`), `MapView3DContainer.jsx:102` (`'IT'`), `LocalCurrencyModal.jsx:91` (`'IT'`).
- **Pubblicazione contenuti frammentata**:
  - `PARZIALMENTE COMPLETATO`: il pulsante header `Pubblica` apre solo `CreateListingModal` (P2P). Gli altri 5 flussi (`BusinessSponsorModal`, `CreativeStudio`, `DefiancePulseHub`/`VideoCreator`, `VetrinaKmZero`, `BachecaLavoroP2P`) sono separati con persistenza disomogenea (`h2wCommercialAds`, `defianceCreatorVideos`, `BachecaLavoroP2P` restano in stato locale / in-memory).
- **Autenticazione e identità (`src/lib/piSdkService.ts`, `src/lib/AuthContext`)**:
  - `PARZIALMENTE COMPLETATO`: in Pi Browser esegue `window.Pi.authenticate(['username','payments'])` e tenta lo scambio token su `POST /api/auth/firebase-token`. **Sul server attuale `firebaseCustomAuthConfigured: false`** (`FIREBASE_SERVICE_ACCOUNT` assente), quindi il ponte Pi→Firebase Auth fallisce con errore HTTP 503 e gli utenti non risultano autenticati su Firebase.
  - **Rilevata identità simulata fuori Pi Browser**: `src/lib/piSdkService.ts:241–260` genera automaticamente un utente fittizio `@pioneer_XXXX` salvato in `localStorage` restituendo `success: true`.
  - **Disallineamento interfaccia TypeScript Pi Ads**: `src/lib/piSdkService.ts:7–19` dichiara `showRewardedVideo`, mentre `AdRewardHub.jsx:45–52` e `useRewardedAd.ts:43–48` chiamano `window.Pi.Ads.showAd('rewarded')` / `isAdReady` / `requestAd`.

### 2.2 Backend Express (`server.ts`) e parità Cloudflare Worker (`worker.ts`)

- **Dimensione:** `server.ts` contiene **5.331 righe** e **102 dichiarazioni route** (incluse 3 route statiche multi-path `/privacy`, `/terms`, `/specifiche` e catch-all `GET *`). `worker.ts` gestisce **56 condizioni `pathname` principali**.
- **Anomalie di routing verificate live su `http://localhost:3000`:**
  - `POST /execute` (`server.ts:4067`) esposto **senza prefisso `/api/ads/`** (risponde HTTP `401`).
  - `GET /api/ads/counter` risponde **HTTP `404` su `server.ts`**, pur essendo dichiarato implementato in `src/lib/apiConfig.ts:16` (esiste solo in `worker.ts:3076`).
  - `GET /api/campaigns` risponde **HTTP `404`** (su `server.ts:3667` esiste solo `POST /api/campaigns`; il `GET` è `/api/ads/campaigns` a riga `3693`).
  - Endpoint dichiarati in `src/lib/apiConfig.ts:21–29` e **NON implementati**: `/api/listings`, `/api/shops`, `/api/expiry`, `/api/sku-compare`, `/api/cache/feed`, `/api/media/upload`.
- **Gap di parità `worker.ts` rispetto a `server.ts`:**
  - Presenti su `server.ts` ma **assenti in `worker.ts`**: `/api/weather/metno`, `/api/weather/metno-ocean`, `/api/weather/dwd-radar`, `/api/weather/dwd-radar/tile`, `/api/weather/metalerts`, `/api/tomtom/status`, `/api/tomtom/traffic-flow/:z/:x/:y`, `/api/tomtom/traffic-incidents`, `/api/streetview/panoramax`, `/api/streetview/kartaview`, `/api/transit/global`, `/api/media/cloudinary-config`, `/api/ads/orders*`, `/api/ads/providers`, `/api/ads/provider/*`, `/api/ads/audit`, `/api/ads/creative/projects/:id/export`, `/api/docs`, `/api/openapi.yaml`, `POST /execute`.
  - Presente su `worker.ts` ma **assente su `server.ts`**: `GET/POST /api/ads/counter`, `POST /api/testnet/publish`, `POST /api/pi/orders`, `POST /api/pi/a2u/reconcile`, `POST /api/uploads`, `GET /api/media/:key`.

---

## 3. Verifica della struttura visiva e funzionale (T Rovesciata: 4 verticali, 13 pagine, 13 satelliti)

### 3.1 I 4 livelli verticali (`src/lib/invertedTNavigation.ts:59–64`)

| Livello | ID | Etichetta | Satellite associato | Stato | Prova |
| --- | --- | --- | --- | --- | --- |
| 0 | `HOME` | HOME · Globo 3D | Nessuno | VERIFICATO E FUNZIONANTE | `Globo3D.jsx`, fit responsivo orbite esterne verificato. Nota: 20 pin hub statici (`isKeyHub`, riga 1529) visibili anche con 0 annunci. |
| 1 | `GEOPOLITICO` | Geopolitico | Nessuno | PRESENTE MA NON VERIFICATO | Routing verticale presente in `invertedTNavigation.ts:155–157`. Non testato interattivamente in Pi Browser/dispositivo reale. |
| 2 | `MAPPA` | Mappa 3D | `MAP_SAT` (Landsat 9) | PARZIALMENTE COMPLETATO | `Urbano3D.jsx` + TomTom status `200`, Panoramax `200`, KartaView `200`, `transit/global` intermittente (timeout 6s poi `200`). |
| 3 | `METEO` | Meteo Live | `METEO_SAT` (GOES-18) | PARZIALMENTE COMPLETATO | MET Norway `200`, RainViewer `200`, DWD `200`, MetAlerts `200`. Bottom sheet (`MeteoMapView.jsx:1053`) privo di `overscroll-y-contain touch-pan-y`. |

### 3.2 Allineamento 1-a-1: 13 pagine orizzontali ↔ 13 satelliti

Verifica incrociata `src/lib/invertedTNavigation.ts:42–56` vs `src/lib/satelliteModularEngine.ts:54–315`:

- **Totale pagine orizzontali:** 13 (indici `0`–`12`, con `HOME` al centro indice `5`).
- **Totale satelliti ufficiali (`INITIAL_SATELLITES_CATALOG`):** 13.
- **Allineamento effettivo:**
  - **11 satelliti** mappano 1-a-1 sulle **11 pagine orizzontali** diverse da `HOME` e `PROFILO`:
    - `0` Soccorso ↔ `SOCCORSO_SAT` (NOAA-20)
    - `1` Vetrina PIN ↔ `PUBLISH_STORE_SAT` (ICESAT-2)
    - `2` Pubblicità ↔ `CREATOR_ADS_SAT` (TERRA)
    - `3` DefiancePulse ↔ `DEFIANCE_PULSE_SAT` (ISS / Zarya)
    - `4` Chat ↔ `PI_CHAT_SAT` (TDRS-12)
    - `6` Marketplace ↔ `GLOBAL_MARKET_SAT` (TDRS-13) — **anomalia nome duplicato**: definito `"PRODOTTI DEL MONDO — Marketplace Interno"`
    - `7` Prodotti del Mondo ↔ `WORLD_PRODUCTS_SAT` (SENTINEL-2A) — **anomalia nome duplicato**: definito `"PRODOTTI DEL MONDO — Catalogo Globale"`
    - `8` Track & Trick ↔ `TRACKTRICK_SAT` (SENTINEL-2B)
    - `9` Market Esterni ↔ `EXTERNAL_MARKET_SAT` (AQUA)
    - `10` Km0 ↔ `KM0_SAT` (SMAP)
    - `11` ActionFlow Hub ↔ `ACTIONFLOW_SAT` (TDRS-11)
  - **2 satelliti** mappano sui **livelli verticali** `2` e `3` (`MAP_SAT` → `MAPPA`, `METEO_SAT` → `METEO`).
  - **2 pagine orizzontali** (`5` HOME, `12` Profilo) **non hanno satellite dedicato** (scelta strutturale verificata nel codice).
- **Esito:** allineamento strutturale 11+2 = 13 satelliti **PARZIALMENTE COMPLETATO** a causa della collisione di nome `"PRODOTTI DEL MONDO"` tra `GLOBAL_MARKET_SAT` e `WORLD_PRODUCTS_SAT`, e dell'assenza di `overscroll`/scroll mobile coerente su alcune pagine collegate (`CreativeStudio`, `VideoCreator`, `PubblicitaPage`).

---

## 4. Verifica di tutte le integrazioni esterne (test live su `http://localhost:3000`)

| Integrazione / Endpoint | Esito live | Stato | Prova |
| --- | --- | --- | --- |
| `GET /api/health` | HTTP `200` | PARZIALMENTE COMPLETATO | `validationKeyAvailable: true`, `piApiConfigured: true`, `piMode: "live_pi_api"`, **`firebaseCustomAuthConfigured: false`**, **`idempotencyScope: "local_file"`**, **`a2uHorizonSigningConfigured: false`**. |
| `GET /api/integrations/status` | HTTP `200` | PARZIALMENTE COMPLETATO | `windy`, `upstash`, `turso`, `posthog`, `tomtom`, `cloudinary`, `groq`, `CF_ACCOUNT_ID`: configurati (`true`). **`CF_API_TOKEN` / `cloudflareAi`: `false`**. `allConfigured: false`. |
| `GET /api/pricing/countries` | HTTP `200` | VERIFICATO E FUNZIONANTE | Restituisce i 249 paesi, base `B: 10 USD`, `launchCoefficient: 0.5`. |
| `GET /api/pricing/currencies` | HTTP `200` | VERIFICATO E FUNZIONANTE | Dati live `frankfurter-v2` (161 fiat, 35 crypto, 4 metalli). |
| `GET /api/pricing/quote?countryCode=DE&durationDays=7` | HTTP `200` | VERIFICATO E FUNZIONANTE | Quota live con `coingecko:pi-network`, sconto 50%. |
| `POST /api/pricing/lock` | HTTP `503` | NON FUNZIONANTE | `{"code":"secret-not-configured"}`: `PRICE_LOCK_HMAC_SECRET` assente o < 16 caratteri. Su Worker bloccato anche da D1 commentato. |
| `GET /api/weather/metno` | HTTP `200` | VERIFICATO E FUNZIONANTE | MET Norway Locationforecast 2.0 live. |
| `GET /api/weather/rainviewer` | HTTP `200` | VERIFICATO E FUNZIONANTE | RainViewer 2.0 live. |
| `GET /api/weather/dwd-radar` | HTTP `200` | VERIFICATO E FUNZIONANTE | DWD Open Data live. |
| `GET /api/weather/metalerts` | HTTP `200` | VERIFICATO E FUNZIONANTE | MET Norway MetAlerts 2.0 live. |
| `GET /api/satellites/omm?noradId=25544` | HTTP `200` | VERIFICATO E FUNZIONANTE | CelesTrak OMM live (`ISS (ZARYA)`). |
| `GET /api/webcams/nearby` | HTTP `200` | VERIFICATO E FUNZIONANTE | Windy Webcams API v3 live. |
| `GET /api/streetview/panoramax` | HTTP `200` | VERIFICATO E FUNZIONANTE | Panoramax live. |
| `GET /api/streetview/kartaview` | HTTP `200` | VERIFICATO E FUNZIONANTE | HTTP 200 (risposta valida, array foto vuoto per punto testato). |
| `GET /api/geo/ip` | HTTP `200` | VERIFICATO E FUNZIONANTE | Rilevamento IP server via `ipwho.is_edge`. |
| `GET /api/tomtom/status` | HTTP `200` | VERIFICATO E FUNZIONANTE | `{"configured":true}`. (Tile traffico/incidenti non testati con bbox reale esteso). |
| `GET /api/transit/global` | Timeout 6s → poi HTTP `200` | PARZIALMENTE COMPLETATO | Latenza upstream intermittente: timeout alla prima esecuzione, HTTP 200 alla seconda. |
| `GET /api/media/cloudinary-config` | HTTP `200` | VERIFICATO E FUNZIONANTE | Configurazione pubblica presente (upload reale non eseguito). |
| `GET /api/guides` | HTTP `503` | NON FUNZIONANTE | `FIREBASE_SERVICE_ACCOUNT non configurato` (blocca anche `/api/auth/firebase-token`, chat/chiamate server e idempotenza distribuita Firestore). |
| `GET /api/ads/campaigns` | HTTP `200` | VERIFICATO E FUNZIONANTE | `campaigns: [], count: 0`. |
| `GET /api/ads/counter` | HTTP `404` | NON FUNZIONANTE | Assente su `server.ts` (presente solo in `worker.ts:3076`), contraddice `src/lib/apiConfig.ts:16`. |
| `GET /api/campaigns` | HTTP `404` | NON FUNZIONANTE | Esiste solo `POST /api/campaigns`; il `GET` è `/api/ads/campaigns`. |
| `POST /execute` | HTTP `401` | PARZIALMENTE COMPLETATO | Gate auth attivo ma percorso privo di prefisso `/api/ads/` (`server.ts:4067`). |
| `GET /api/ads/providers`, `orders`, `audit`, `stats/:id`, `reconciliation`, `GET /api/chats` | HTTP `401` | PRESENTE MA NON VERIFICATO | Gate di autenticazione funzionante (401 senza token). Flussi autenticati non testabili senza credenziali/Firebase Admin. |
| `GET /api/pi/config`, `GET /api/docs`, `GET /validation-key.txt` | HTTP `200` | VERIFICATO E FUNZIONANTE | Risposte 200; `/api/pi/config` conferma `idempotencyScope: "local_file"` e `a2uHorizonSigningConfigured: false`. |
| Cloudflare AI (`CF_API_TOKEN`) | Non configurato | BLOCCATO | Flag `cloudflareAi: false` da `/api/integrations/status`. |
| Pagamenti reali Pi Mainnet / Sandbox | Non eseguibili | BLOCCATO | Richiedono Pi Browser nativo, sessione utente reale e `FIREBASE_SERVICE_ACCOUNT` / idempotenza distribuita. |

---

## 5. Analisi economica e pubblicitaria

- **Pubblicità rewarded (`src/lib/useRewardedAd.ts`, `src/components/have2want/AdRewardHub.jsx`)**:
  - `AdRewardHub.jsx` chiama correttamente `window.Pi.Ads.showAd('rewarded')` solo dentro Pi Browser (`PRESENTE MA NON VERIFICATO` end-to-end su Pi Browser).
  - **`useRewardedAd.ts:33–73` è un gate locale con fallback automatico positivo**: fuori da Pi Browser o in caso di errore/timeout, attende `650ms × 2` (`setTimeout`) e restituisce sempre `{ completed: true, provider: 'H2W_INTERNAL' }`. Non costituisce verifica server di visione spot.
- **Piani commerciali Pi (`src/lib/commercialPlansService.ts`)**:
  - Catalogo: `BASE` (5 π), `VIP` (25 π), `PREMIUM` (50 π).
  - Lato client verifica `checkIsPiBrowser()` e chiama `POST /api/pi/plans/verify` (`VERIFICATO` nel codice).
  - **VULNERABILITÀ CRITICA**: persiste diritti (`user_entitlements`) e ricevute (`plan_purchases`) tramite SDK client Firestore, e `firestore.rules:812–863` permette a qualunque utente autenticato di auto-assegnarsi `VIP`/`PREMIUM` e ricevute `completato` con stringhe arbitrarie ≥ 3 caratteri.
- **Prezzi internazionali, FX e sconti**:
  - `VERIFICATO E FUNZIONANTE`: motore 249 paesi (`/api/pricing/countries`), valute live (`frankfurter-v2`), quotazione Pi live (`coingecko:pi-network`, sconto lancio 50%).
- **Price Lock (`POST /api/pricing/lock`)**:
  - `NON FUNZIONANTE` sia su `server.ts` (HTTP `503`, `PRICE_LOCK_HMAC_SECRET` mancante) sia su `worker.ts` (`[[d1_databases]]` commentato in `wrangler.toml`).
- **Banner pubblicitari (`src/components/have2want/DisappearingAdBanner.tsx`)**:
  - `PARZIALMENTE COMPLETATO`: inietta dati statici di fallback (`DEFAULT_AD_PAIR` + `SPONSORED_BUSINESSES`). Le campagne pubblicitarie su `/api/ads/campaigns` risultano vuote (`count: 0`).
- **Idempotenza e payout A2U Pi**:
  - `PARZIALMENTE COMPLETATO` / `BLOCCATO`: `idempotencyScope: "local_file"` (non distribuita tra istanze) e `a2uHorizonSigningConfigured: false` (firma transazioni Horizon non configurata).

---

## 6. Analisi di database e sicurezza

*(Nessuna chiave, token, seed o credenziale è stata letta in chiaro o riportata.)*

### 6.1 Vulnerabilità critiche e alte in `firestore.rules` (875 righe)

1. **CRITICO — Auto-attribuzione piani a pagamento (`firestore.rules:812–822`)**: `user_entitlements/{uid}` consente all'utente di scrivere `activePlan: 'VIP' | 'PREMIUM'` fornendo qualsiasi stringa da 3+ caratteri per `lastPaymentId`/`lastTxId`.
2. **CRITICO — Falsificazione ricevute (`firestore.rules:848–863`)**: `plan_purchases/{purchaseId}` consente al client di creare/aggiornare ricevute con `status: 'completato'` e `verificationMode: 'live_pi_api'`.
3. **CRITICO — Auto-attestazione KYC (`firestore.rules:780–790`)**: `pi_identities/{uid}` consente all'utente di scrivere `kycAttestationStatus: 'verificato_pi_api'` e `transactionsVerifiedCount` arbitrario.
4. **ALTO — Assenza RBAC sulla moderazione (`firestore.rules:669–677, 713–721, 751–754`)**: qualsiasi utente autenticato può modificare `moderationStatus` su qualsiasi `verified_reviews`, chiudere/risolvere qualsiasi `review_disputes`, o inserire record in `moderation_logs`.
5. **ALTO — Mutazione libera degli ordini (`firestore.rules:568–573`)**: acquirente e venditore possono alterare `totalPi`, `unitPricePi`, `shippingFeePi`, `qrPickupValidated`, `status` e `txId` senza vincoli di state machine.
6. **ALTO — Disallineamento Blueprint vs Rules**: `firebase-blueprint.json:516, 524` dichiara `/km0_listings/{listingId}` e `/p2p_jobs/{jobId}`, assenti in `firestore.rules` (bloccati per default-deny). L'app usa `km0_products` (`src/lib/firestoreService.ts:985`, presente in `firestore.rules:608`).
7. **MEDIO — Bonus iniziale controllato dal client (`firestore.rules:130`)**: permette creazione wallet con `pointsBalance == 120` direttamente dal client.

### 6.2 Sicurezza codice, CORS e dipendenze

- **XSS sink (`src/main.tsx:28`)**: `root.innerHTML` interpola direttamente `${err?.message || err}`.
- **CORS aperto (`*`)**: `server.ts:506, 1250, 1260, 1840` e `worker.ts:201` emettono `Access-Control-Allow-Origin: *`. `ALLOWED_ORIGINS = ""` in `wrangler.toml`.
- **Scansione segreti hardcoded** (`AIza...`, `sk-...`, `ghp_...` in `src/`, `server.ts`, `worker.ts`, `server/`): **0 corrispondenze** (`VERIFICATO E FUNZIONANTE`).
- **Audit dipendenze (`bun audit`)**: **32 vulnerabilità** (**3 critiche, 12 alte, 10 moderate, 7 basse**), tra cui `vite@6.4.3` (critica RCE su dev server esposto, GHSA-p4f5-76q4-ffq7), `websocket-driver@0.7.5` (critica DoS/corruzione messaggi, GHSA-v36f-rjg3-3v46) e `source-map-js` (alta DoS).
- **Backup e ripristino**: backup archivio locale `HAVE2WANT-PLUS_v2.0_2026-12-16/` presente con checksum SHA-256 (`271` voci). Backup automatico database Firestore / Turso / D1 non verificato (`BLOCCATO`).

---

## 7. Test eseguiti (senza modifiche al codice)

| Controllo | Risultato | Note / Limiti |
| --- | --- | --- |
| Build Vite (`vite build`) | VERIFICATO E FUNZIONANTE | Eseguito sull'identico stato codice (nessuna modifica durante l'audit). |
| TypeScript (`npx tsc --noEmit`) | VERIFICATO E FUNZIONANTE | `TSC_OK` — **0 errori**. |
| Test automatici (`npx vitest run`) | VERIFICATO E FUNZIONANTE | **38/38 file passati, 350/350 test passati** (`26.80s`). |
| Test live HTTP endpoint & asset (`localhost:3000`) | VERIFICATO E FUNZIONANTE (misto) | 30+ verifiche live eseguite (inclusi `GET /api/pi/config`, `POST /api/ads/session/token`, `GET /have2want_security_files.*` → `200`, `GET /specifiche_tecniche_progetto.html` → `404`). |
| Scansione segreti + entropia seed di test | VERIFICATO E FUNZIONANTE | Nessun segreto privato reale esposto nel codice sorgente (vedi `RAPPORTO_SICUREZZA.md`). Cronologia Git bloccata (`.git` assente). |
| Audit sicurezza dipendenze (`bun audit`) | NON FUNZIONANTE (vulnerabilità trovate) | 32 vulnerabilità (**3 critiche, 12 alte, 10 moderate, 7 basse**). |
| Test E2E Pi Browser / Pi Ads / pagamenti Testnet reali | BLOCCATO | Richiede Pi Browser reale, `VITE_PI_SANDBOX="true"`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `AD_SESSION_SECRET`, `PRICE_LOCK_HMAC_SECRET`, wallet Testnet. |

---

## 8. Versione online vs codice locale

- **Esito:** `BLOCCATO` (dettagli completi in `STATO_PUBBLICAZIONE.md`).
- `https://ais-pre-77usxts3xh2oetsnkh426l-523337524085.europe-west3.run.app` risponde HTTP `200` con redirect verso `/__cookie_check.html?return_url=...` (gate cookie/auth della piattaforma).
- Senza sessione autenticata né accesso Git (`ventisettemay/have2want-plus` vs `ventisettemay/have2want-aistudio`) non è possibile certificare quali commit siano esposti online.

---

## 9. Sintesi conteggi per stato (senza percentuali inventate)

*(Conteggio esatto sulle **49 righe numerate** di `MATRICE_FUNZIONALITA_INTEGRAZIONI.md`, più gli elementi `ASSENTE` censiti nella Sezione C e nella root.)*

- **VERIFICATO E FUNZIONANTE:** **18** righe nella matrice (`health`, `pricing/countries`, `pricing/currencies`, `pricing/quote`, `metno`, `rainviewer`, `dwd-radar`, `metalerts`, `satellites/omm`, `webcams/nearby`, `panoramax`, `kartaview`, `geo/ip`, `tomtom/status`, `cloudinary-config`, `ads/campaigns`, build/tsc/`vitest 350/350`, `AutoTutorPill.jsx`).
- **PARZIALMENTE COMPLETATO:** **11** righe (`HOME`, `Mappa 3D`, `Meteo Live`, `Vetrina PIN`, `Prodotti del Mondo`, `Track & Trick`, `Km0`, `ActionFlow Hub`, `integrations/status`, `transit/global`, `DisappearingAdBanner`).
- **NON FUNZIONANTE:** **12** righe (`Pubblicità`, `DefiancePulse`, `Marketplace`, `Profilo`, `POST /api/pricing/lock`, `GET /api/guides`, `GET /api/ads/counter` su `server.ts`, `useRewardedAd` gate, H2V Ads sessioni/`AD_SESSION_SECRET`, separazione Testnet/Mainnet, archivi sorgente in `public/`, redirect `/specifiche`). Tutti i 44 problemi sono tracciati in `REGISTRO_PROBLEMI.md` (`PROB-001`–`PROB-044`).
- **PRESENTE MA NON VERIFICATO:** **4** righe (`Geopolitico`, `Soccorso`, `Chat`, `Market Esterni`).
- **BLOCCATO:** **4** righe (confronto repo GitHub `ventisettemay/*`, versione online autenticata, Pi Browser/Pi SDK 2.0, Pi Ads).
- **ASSENTE (fuori dalle 49 righe):** **7** elementi (`app.ls` in root + 6 endpoint `MULTI_NODE_ENDPOINTS` non implementati in `src/lib/apiConfig.ts`).

---

## 10. Priorità degli interventi (rimandati ad approvazione esplicita)

1. **Priorità 1 — Sicurezza e blocco divulgazione (`RAPPORTO_SICUREZZA.md`):** rimuovere `public/have2want_security_files.tar.gz` e `.zip`, blindare `firestore.rules` (piani, ricevute, KYC, moderazione, ordini), configurare `FIREBASE_SERVICE_ACCOUNT_JSON`.
2. **Priorità 2 — Isolamento e collaudo Testnet (`MATRICE_TESTNET_MAINNET.md`):** impostare `VITE_PI_SANDBOX="true"` in `wrangler.toml` e fallback client, separare DB/collezioni/credenziali Testnet vs Mainnet, configurare `PRICE_LOCK_HMAC_SECRET`, `AD_SESSION_SECRET`, D1 `DB`, wallet solo Testnet, sostituire il fallback automatico `setTimeout` di `useRewardedAd.ts` e chiarire policy punti `adLedger.ts` vs UI.
3. **Priorità 3 — Dipendenze, XSS e header:** aggiornare dipendenze critiche/alte (`bun audit`), sanificare `src/main.tsx:28` (`innerHTML`), configurare `ALLOWED_ORIGINS` e header `Content-Security-Policy`.
4. **Priorità 4 — Bug funzionali, routing e pubblicazione (`STATO_PUBBLICAZIONE.md`):** correggere `/specifiche_tecniche_progetto.html` (404), `GET /api/ads/counter`, `POST /execute`, parità `worker.ts` ↔ `server.ts`, swipe `|| true`, `my-auto` `PubblicitaPage`, scroll mobile `CreativeStudio`/`VideoCreator`, tab `Baratto`, fallback `'IT'`/`'US'` e nome duplicato satelliti.
5. **Documenti collegati:** `REGISTRO_PROBLEMI.md`, `MATRICE_FUNZIONALITA_INTEGRAZIONI.md`, `MATRICE_TESTNET_MAINNET.md`, `RAPPORTO_SICUREZZA.md`, `STATO_PUBBLICAZIONE.md`.
