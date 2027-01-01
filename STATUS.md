# STATUS — HAVE2WANT PLUS v3.0

**Data rilascio:** 2027-01-01
**Versione:** `3.0.0`
**Stato generale:** Operativo, compilazione e test unitari/integrazione al 100% verdi; cartella snapshot autonoma completa generata in `HAVE2WANT-PLUS_v3.0_2027-01-01/` (nessuno zip).

---

## 1. Stato dei Moduli Principali (v3.0)

- **Architettura Local-First (IP / Stato attivo):** Tutte le viste filtrano automaticamente per `selectedCountry` / rilevamento IP (`src/lib/ipGeoService.ts`). La vista globale "Mondo" si attiva solo su scelta esplicita dell'utente. Regola vincolante inserita in `AGENTS.md` e `PROJECT_GUARDRAILS.md`.
- **Economia Pi-Only (zero punti):** Pagamenti diretti in Pi (`π`) con calcolo tariffe internazionali lato server (`server/pricingInternational.ts`, `src/lib/priceLockClient.ts`) e blocco prezzo firmato HMAC (15 minuti) mostrato in forma pulita su `PriceLockCheckout.tsx` con formule tecniche espandibili solo su richiesta.
- **Home & Arco 15 Pagine (`src/App.jsx`, `Globo3D.jsx`, `HomePagesArcCarousel.tsx`):**
  - Rimossi i 4 bottoni verticali laterali a sinistra.
  - Globo 3D centrato e proporzionato (identica dimensione e posizione in Home e Geopolitico).
  - Arco fotografico inferiore con tutte e 15 le schede (inclusi Geopolitico, Mappa 3D e Meteo Live), titoli nitidi su 2 righe senza troncamenti né pillole duplicate.
- **Mappa 3D Navigatore Automatico (`Urbano3D.jsx`):**
  - Proiezione sferica Globo 3D (`projection: 'globe'`) fino allo stradario mondiale 3D a schermo intero.
  - Solo barra di ricerca e selettore mezzo (Piedi, Bici, Auto, Mezzi) senza pulsanti manuali laterali superflui; attivazione automatica lungo il percorso (`routingService.ts`) di webcam, meteo stradale e ostacoli/traffico.
- **Meteo Live Sferico (`MeteoMapView.jsx`):**
  - Proiezione sferica `globe` con radar pioggia live, vento, temperature, onde marine e allerte meteo ufficiali, senza barra rotante superiore doppia e con pulsante pulito di ritorno alla Home.
- **Negozi PWA Pubblici, QR Code & Esclusiva (`server/shopPublicPage.ts`, `server/shopQr.ts`, `BusinessSponsorModal.jsx`, `MerchantDetailModal.tsx`):**
  - Pagine web pubbliche autonome su `/negozio/:shopId` dotate di Manifest PWA, Service Worker dedicato e microdati Schema.org JSON-LD (`LocalBusiness`).
  - Generazione e download diretto QR SVG/PNG (`Scarica QR`), condivisione e copia link.
  - Esclusiva fondatore di categoria agganciata a `countryCode` + categoria; flusso di pagamento unificato.

---

## 2. Stato Verifiche Reali al 2027-01-01

| Controllo | Esito Reale | Dettaglio |
| --- | --- | --- |
| `compile_applet` (`npm run build`) | PASS | Bundle Vite client + `dist/server.cjs` compilati senza errori. |
| `npx tsc --noEmit` | PASS | 0 errori TypeScript. |
| `npx vitest run` | PASS | **52/52 suite**, **428/428 test** verdi. |
| ESLint JS/JSX (46 file `.js/.jsx`) | PASS | **0 errori, 0 warning** dopo la pulizia dei 26 `no-unused-vars`. |
| `node scripts/guard-check.mjs` | PARZIALE / FAIL AMBIENTALE (`EXIT 1`) | **0 errori di codice attivo** (azzerati XSS `main.tsx`, PEM statico test e tutti i 35 `fetch` senza `try/catch`). Restano i soli blocchi dovuti all'ambiente locale senza `.git/`, `.githooks/pre-push`, `typescript-eslint`, `playwright` e `wiring_package_build`. |
| `firestore.rules` | ATTIVO | Regole Firestore sincronizzate e preservate intatte. |
