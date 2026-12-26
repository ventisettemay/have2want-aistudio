# MATRICE TESTNET / MAINNET — HAVE2WANT PLUS

**Data audit:** 2026-12-23
**Principio vincolante:** Nessuna transazione reale effettuata, nessun passaggio a Mainnet autorizzato. L'intero sistema Pi (Pi Browser, Pi SDK, Pi Ads, H2V Ads) deve essere verificato integralmente in Testnet prima di qualsiasi valutazione Mainnet.

---

## 1. Stato attuale della configurazione ambiente (`sandbox` vs `mainnet`)

| Sorgente di configurazione | Valore rilevato | Effetto reale | Stato |
| --- | --- | --- | --- |
| `.env.example:18` | `VITE_PI_SANDBOX="true"` | Template locale imposta Testnet. | VERIFICATO E FUNZIONANTE |
| `wrangler.toml:8` | `VITE_PI_SANDBOX = "false"` | Configurazione Worker imposta **Mainnet** nonostante Testnet non certificato. | NON FUNZIONANTE |
| Server attivo `GET /api/pi/config` | `"sandbox": false` | Runtime corrente su `localhost:3000` gira in modalità **non-sandbox**. | NON FUNZIONANTE |
| `src/lib/piSdkService.ts:99` | Fallback `return false` | Senza `VITE_PI_SANDBOX` né host `sandbox.minepi.com` né `?sandbox=true`, client inizializza Pi SDK con `sandbox: false`. | NON FUNZIONANTE |
| `server/piA2uService.ts:41-49` | Dinamico (`sandbox ? testnet : mainnet`) | Seleziona `https://api.testnet.minepi.com` (`'Pi Testnet'`) oppure `https://api.mainnet.minepi.com` (`'Pi Network'`). | VERIFICATO E FUNZIONANTE |
| `PI_SANDBOX_APP_URL` (`piSdkService.ts:67`) | `https://sandbox.minepi.com/app/have2want-plus-zc2j` | URL app Testnet presente nel codice; non verificabile live senza Pi Browser. | PRESENTE MA NON VERIFICATO |

---

## 2. Separazione dati e infrastruttura Testnet vs Mainnet

| Risorsa | Separazione Testnet / Mainnet presente? | Prova / File | Stato |
| --- | --- | --- | --- |
| Database Firestore (`ai-studio-have2want-09f05358-8731-443d-8237-790b65e889fa`) | **NO** — database unico | `firebase-applet-config.json` (un solo `firestoreDatabaseId`, nessun prefisso env). | NON FUNZIONANTE |
| Collezioni Firestore (`listings`, `marketplace_orders`, `plan_purchases`, `user_entitlements`, `pi_idempotency`) | **NO** — nomi identici | `src/lib/firestoreService.ts`, `firestore.rules`. | NON FUNZIONANTE |
| Store idempotenza Express | **NO** — file locale unico | `.runtime-idempotency.json` (`idempotencyScope: "local_file"`). | PARZIALMENTE COMPLETATO |
| Store Price Lock Express / Worker | **NO** — file locale / D1 commentato | `.runtime-price-locks.json` (`priceLockNode.ts:23`); `wrangler.toml` `[[d1_databases]]` commentato. | NON FUNZIONANTE |
| Store H2V Ads | **NO** — store unici per runtime | `.runtime-ads.json` (`server/adStore.ts:18`) su Express vs D1 `h2w_ads_kv` (`server/adsStore.ts:38`) su Worker. | PARZIALMENTE COMPLETATO |
| Store audit log sicurezza | **NO** — file locale unico | `.runtime-audit.json` (`server/adSecurity.ts:21`). | PARZIALMENTE COMPLETATO |
| Chiavi / segreti Pi (`PI_API_KEY`, `PI_WALLET_SEED`, `PI_WALLET_PUBLIC_KEY`) | **NO** — singole variabili env | `.env.example`, `server.ts`, `worker.ts` (nessuna coppia separata `TESTNET_*` vs `MAINNET_*`). | PARZIALMENTE COMPLETATO |

---

## 3. Matrice verifica funzionale: Pi Browser, Pi SDK, Pi Ads, H2V Ads e A2U

| Funzionalità | Testnet (Sandbox) | Mainnet (Produzione) | Stato reale & Prova |
| --- | --- | --- | --- |
| Apertura in Pi Browser | BLOCCATO | BLOCCATO | Richiede Pi Browser reale; fuori da Pi Browser `window.Pi` è assente. |
| Pi SDK script (`index.html:17`) | PRESENTE MA NON VERIFICATO | PRESENTE MA NON VERIFICATO | Caricato async da `https://sdk.minepi.com/pi-sdk.js`. |
| Autenticazione `window.Pi.authenticate` | BLOCCATO | BLOCCATO | Codice presente (`piSdkService.ts:209–239`). Fuori Pi Browser attiva fallback simulato `@pioneer_XXXX` (`:241–264`). |
| Scambio token Pi → Firebase Auth (`/api/auth/firebase-token`) | NON FUNZIONANTE | NON FUNZIONANTE | `firebaseCustomAuthConfigured: false` su server attivo (`FIREBASE_SERVICE_ACCOUNT_JSON` assente). |
| Pagamento U2A `createPayment` (client) | BLOCCATO | BLOCCATO | Fuori Pi Browser blocca correttamente (nessun pagamento simulato, `piSdkService.ts:415–421`). |
| Approvazione server `/api/pi/approve` | PARZIALMENTE COMPLETATO | BLOCCATO | Fail-closed `503` se `PI_API_KEY` assente, controllo duplicato `409`, `redirect: 'error'` (`server.ts:2187–2235`). Non testato con `paymentId` Testnet reale. |
| Completamento server `/api/pi/complete` | PARZIALMENTE COMPLETATO | BLOCCATO | Codice presente; idempotenza attuale `local_file` (non distribuita). Non testato con `txid` Testnet reale. |
| Pagamenti A2U Horizon (5 fasi Ed25519/XDR) | BLOCCATO | BLOCCATO | Signer implementato in `server/piA2uService.ts`, ma `a2uHorizonSigningConfigured: false` (`PI_WALLET_SEED` / `PI_WALLET_PUBLIC_KEY` assenti sul server attivo). |
| Verifica piani commerciali (`/api/pi/plans/verify`) | BLOCCATO | BLOCCATO | Client chiama il server, ma `firestore.rules:812–863` permette auto-attribuzione client di `VIP`/`PREMIUM` e ricevute `completato`. |
| **Pi Ads (SDK esterno Pi Network)** | BLOCCATO | BLOCCATO | `AdRewardHub.jsx` chiama `isAdReady`/`requestAd`/`showAd('rewarded')` solo in Pi Browser. **Nota:** la disponibilità reale di Pi Ads in Testnet/Sandbox dipende dall'approvazione e dal supporto ufficiale Pi Network nel Pi Developer Portal (non verificabile da questo ambiente). Mismatch TS in `piSdkService.ts:7–19` (`showRewardedVideo`). |
| **H2V Ads (sistema proprietario)** — API campagne | PARZIALMENTE COMPLETATO | BLOCCATO | `GET /api/ads/campaigns` → `200` (`count: 0`). `GET /api/ads/counter` → `404` su `server.ts`. `GET /api/campaigns` → `404`. `POST /execute` senza prefisso `/api/ads/`. |
| **H2V Ads** — Sessioni & certificazione impressioni | NON FUNZIONANTE | BLOCCATO | Richiede `AD_SESSION_SECRET` (≥16 char, `server/adService.ts:63–69`, `worker.ts:3273–3329`), **assente da `.env.example` e non monitorato in `/api/integrations/status`**. |
| **H2V Ads** — Rewarded gate client (`useRewardedAd.ts`) | NON FUNZIONANTE | NON FUNZIONANTE | Esegue `setTimeout` 1.3s e restituisce sempre `{ completed: true, provider: 'H2W_INTERNAL' }` anche senza Pi Browser né verifica server. |
| **H2V Ads** — Separazione concettuale da Pi Ads | PARZIALMENTE COMPLETATO | PARZIALMENTE COMPLETATO | Codice e moduli distinti (`AdRewardHub.jsx` = Pi Ads zero punti / `PLATFORM_AD_REVENUE`; `server/adService.ts` + `adLedger.ts` + `DisappearingAdBanner.tsx` = H2V Ads proprietario). **Incoerenza da chiarire:** `server/adLedger.ts:413` accredita punti reward (`computeRewardPoints`), mentre la UI pubblica dichiara zero punti. |
| Price Lock internazionale (`POST /api/pricing/lock`) | NON FUNZIONANTE | NON FUNZIONANTE | HTTP `503` (`secret-not-configured`) su Express e `[[d1_databases]]` commentato in `wrangler.toml`. |
| Flat DB locale Testnet (`server/testnetFlatDb.ts`) | VERIFICATO E FUNZIONANTE (locale) | NON APPLICABILE | `flat_database.json` presente con 2 record di esempio (BMW X5, Audi Q5). Non usare in produzione. |

---

## 4. Criteri minimi bloccanti prima di considerare il passaggio a Mainnet

1. Impostare `VITE_PI_SANDBOX="true"` ovunque (inclusi `wrangler.toml` e fallback client) fino al completamento di tutti i test Testnet.
2. Separare fisicamente database/collezioni/D1 e credenziali tra ambiente Testnet e Mainnet.
3. Configurare in Testnet: `FIREBASE_SERVICE_ACCOUNT_JSON`, `PRICE_LOCK_HMAC_SECRET`, `AD_SESSION_SECRET`, binding D1 `DB`, e (per test A2U) wallet **solo Testnet**.
4. Eseguire test end-to-end reali in **Pi Browser Testnet** (login, scambio Firebase, pagamento U2A, approvazione, completamento, idempotenza doppia chiamata, Pi Ads reale o verifica limitazione ufficiale Sandbox, H2V Ads campagna → banner → sessione → impressione → rendicontazione).
5. Chiudere tutte le vulnerabilità critiche e alte in `RAPPORTO_SICUREZZA.md` prima di qualunque valutazione Mainnet.
