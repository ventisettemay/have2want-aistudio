# RAPPORTO DI SICUREZZA — HAVE2WANT PLUS

**Data audit:** 2026-12-23
**Modalità:** Sola lettura (nessuna correzione automatica, nessun valore segreto stampato o trasmesso).

---

## 1. Esito scansione segreti e credenziali

Eseguita scansione automatizzata su tutto il workspace (`src/`, `server/`, `server.ts`, `worker.ts`, `tests/`, `scripts/`, `public/`, `HAVE2WANT-PLUS_v2.0_2026-12-16/`), escludendo `node_modules/`, `dist/`, `.aistudio/`, file binari e lockfile.

- **File `.env` nella root:** ASSENTE (presente solo `.env.example` con placeholder; `.gitignore` esclude `.env*` e preserva `!.env.example`).
- **Cronologia Git:** BLOCCATA (cartella `.git` assente: impossibile verificare segreti committati in commit storici).
- **Esito corrispondenze regex (20 occorrenze = 10 file originali + 10 copie speculari in `HAVE2WANT-PLUS_v2.0_2026-12-16/`):**
  - `firebase-applet-config.json`: configurazione web pubblica client Firebase (prevista per SDK browser, non è una chiave privata Admin).
  - `server/firebaseAuthToken.ts:40` e `server/firestoreWalletSync.ts:83`: espressioni `.replace(...)` sul testo dell'header PEM (nessuna chiave privata reale).
  - `tests/api_contracts.test.ts:11,15`, `tests/cloudflare_worker.test.ts:390,487`, `tests/price_lock.test.ts:24`, `tests/pricing_worker_routes.test.ts:75`, `tests/a2u_xdr_and_wallet_sync.test.ts:150`: fixture sintetiche di test (controllo entropia sui pattern seed: lunghezza 56, `unique_chars=3`, caratteri ripetuti 5+ volte → finti seed di test, **NON credenziali reali**).
- **Conclusione segreti nel codice sorgente:** **Nessun segreto privato reale esposto rilevato nel codice sorgente corrente.** (Rimane non verificata la cronologia Git per assenza di `.git`.)

### Variabili d'ambiente / credenziali mancanti o disallineate

| Variabile | Stato rilevato | Impatto |
| --- | --- | --- |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Mancante (`firebaseCustomAuthConfigured: false`) | Blocca `/api/auth/firebase-token`, `/api/guides` (`503`), idempotenza distribuita Firestore. |
| `PRICE_LOCK_HMAC_SECRET` | Mancante o < 16 caratteri (`503 secret-not-configured`) | Blocca `POST /api/pricing/lock`. |
| `AD_SESSION_SECRET` | **Non elencata in `.env.example` né in `/api/integrations/status`** | Richiesta a runtime da `server/adService.ts:63–69` e `worker.ts:3273–3329` per firmare sessioni H2V Ads. |
| `CF_API_TOKEN` | Non configurata (`cloudflareAi: false`) | Disabilita Cloudflare AI. |
| `PI_WALLET_SEED` / `PI_WALLET_PUBLIC_KEY` | Non configurate (`a2uHorizonSigningConfigured: false`) | Blocca firma e invio transazioni A2U Horizon. |
| `DB` (Cloudflare D1 binding) | Commentato in `wrangler.toml` | Blocca persistenza atomica Price Lock, idempotenza globale e store H2V Ads su Worker. |

---

## 2. Esposizione critica di archivi sorgente in `public/`

- **BLOCCO PUBBLICAZIONE — `PROB-038` (ALTO / CRITICO per divulgazione sorgente):**
  - `public/have2want_security_files.tar.gz` (381.521 byte) → risponde **HTTP `200`** live!
  - `public/have2want_security_files.zip` (415.152 byte) → risponde **HTTP `200`** live!
  - Contenuto verificato (soli nomi file): copie di **`server.ts`, `worker.ts`, `server/*.ts`, `public/_headers`, `src/lib/*.ts`, `src/components/**/*.ts(x)`**.
  - **Conseguenza:** qualsiasi visitatore può scaricare liberamente il codice sorgente completo del backend e delle regole di sicurezza interne. Da rimuovere dalla cartella pubblica `public/` (non appena autorizzato) e verificare dopo build che non finisca in `dist/`.

---

## 3. Vulnerabilità Firestore Security Rules (`firestore.rules`, 875 righe)

1. **CRITICO — Auto-attribuzione piani a pagamento (`firestore.rules:812–822`):** `user_entitlements/{uid}` consente all'utente di scrivere `activePlan: 'VIP' | 'PREMIUM'` con qualsiasi stringa ≥ 3 caratteri in `lastPaymentId` / `lastTxId`.
2. **CRITICO — Falsificazione ricevute (`firestore.rules:848–863`):** `plan_purchases/{purchaseId}` consente al client di creare/aggiornare ricevute con `status: 'completato'` e `verificationMode: 'live_pi_api'`.
3. **CRITICO — Auto-attestazione KYC (`firestore.rules:780–790`):** `pi_identities/{uid}` consente all'utente di scrivere `kycAttestationStatus: 'verificato_pi_api'` e `transactionsVerifiedCount` arbitrario.
4. **ALTO — Assenza RBAC sulla moderazione (`firestore.rules:669–677, 713–721, 751–754`):** qualunque utente autenticato può alterare `moderationStatus` su `verified_reviews`, risolvere `review_disputes` o aggiungere `moderation_logs`.
5. **ALTO — Mutazione libera degli ordini (`firestore.rules:568–573`):** acquirente/venditore può alterare importi (`totalPi`, `unitPricePi`, `shippingFeePi`), `qrPickupValidated`, `status` e `txId` senza state machine.
6. **ALTO — Disallineamento Blueprint vs Rules (`firebase-blueprint.json:516, 524` vs `firestore.rules:608`):** `/km0_listings` e `/p2p_jobs` dichiarati nel blueprint ma assenti nelle regole (default-deny); l'app usa `km0_products`.
7. **MEDIO — Bonus wallet iniziale controllato dal client (`firestore.rules:130`):** permette creazione con `pointsBalance == 120`.

---

## 4. Sicurezza applicativa, header, CORS e dipendenze

- **XSS (`src/main.tsx:28`):** `root.innerHTML` interpola `${err?.message || err}` senza escaping.
- **CORS (`server.ts:506,1250,1260,1840`, `worker.ts:201`, `wrangler.toml`):** emesso `Access-Control-Allow-Origin: *` e `ALLOWED_ORIGINS = ""`.
- **Header di sicurezza (`server/securityHeaders.ts`, `public/_headers`):** presenti `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `HSTS` (su HTTPS Express). **Assente `Content-Security-Policy` (CSP).**
- **Fail-closed verificato positivamente:**
  - `/api/pi/approve` (`server.ts:2187–2235`): fail-closed `503` se `PI_API_KEY` manca, controllo duplicato `409`, `redirect: 'error'`.
  - `/api/pricing/lock`: fail-closed `503` senza `PRICE_LOCK_HMAC_SECRET`.
  - `/api/guides`: fail-closed `503` senza `FIREBASE_SERVICE_ACCOUNT`.
  - Route protette ads/chat (`GET /api/ads/providers`, `orders`, `audit`, `stats/:id`, `reconciliation`, `provider/health`, `POST /api/ads/session/token`, `POST /execute`, `GET /api/chats`): rispondono `401` senza autenticazione.
  - `server/adSecurity.ts`: implementa allowlist estensioni/MIME, limite 50 MB, pattern anti-SSRF su IP privati/localhost/link-local, rate limiting (60 req/min). **Limite:** audit log salvato su file locale `.runtime-audit.json` (non centralizzato).
- **Dipendenze (`bun audit`):** **32 vulnerabilità note (3 critiche, 12 alte, 10 moderate, 7 basse)**, tra cui `vite@6.4.3` (RCE dev server, GHSA-p4f5-76q4-ffq7), `websocket-driver@0.7.5` (DoS/corruzione, GHSA-v36f-rjg3-3v46) e `source-map-js` (DoS).

---

## 5. Verdetto di sicurezza per la pubblicazione

**NON IDONEO ALLA PUBBLICAZIONE IN PRODUZIONE / MAINNET** fino alla risoluzione di:
1. Rimozione immediata di `public/have2want_security_files.tar.gz` e `.zip`.
2. Chiusura delle 3 vulnerabilità critiche e 3 alte in `firestore.rules`.
3. Aggiornamento delle dipendenze critiche/alte segnalate da `bun audit`.
4. Configurazione dei segreti mancanti (`FIREBASE_SERVICE_ACCOUNT_JSON`, `PRICE_LOCK_HMAC_SECRET`, `AD_SESSION_SECRET`), D1, CORS restrittivo e idempotenza distribuita.
5. Correzione `src/main.tsx:28` (`innerHTML`) e verifica header CSP.
