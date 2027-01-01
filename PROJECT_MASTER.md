# PROJECT MASTER — HAVE2WANT PLUS v3.0

**Versione:** `3.0.0` (`2027-01-01`)
**Piattaforma:** React 19 + TypeScript + Vite + Express (`server.ts`) + MapLibre GL (`globe`) + Three.js + Firebase Firestore + Pi Network SDK

---

## 1. Principi Architetturali Non Alterabili

1. **Local-First per Stato / IP:** Ogni modulo filtra automaticamente per lo Stato rilevato da IP (`src/lib/ipGeoService.ts`) o scelto esplicitamente dall'utente (`selectedCountry` in `src/lib/h2wContext.tsx`). La vista "Mondo" è disponibile esclusivamente su azione esplicita.
2. **Economia Pi-Only:** Nessun sistema di punti o reward inflattivi lato utente; transazioni espresse e verificate in Pi (`π`) con calcolo server-side localizzato (`server/pricingInternational.ts`).
3. **Integrità e Protezione del Progetto:** Regole permanenti in `AGENTS.md`, `GEMINI.md` e `PROJECT_GUARDRAILS.md` (vietato cancellare file/funzioni/test esistenti, vietato ripristinare backup legacy come `HAVE2WANT-PLUS_v2.0_2026-12-16/`, vietato introdurre stub/placeholder).

---

## 2. Mappa Moduli Principali

| Dominio | File Chiave | Ruolo in v3.0 |
| --- | --- | --- |
| Core & Stato Globale | `src/App.jsx`, `src/main.tsx`, `src/lib/h2wContext.tsx`, `src/lib/AuthContext.jsx` | Shell principale, gestione stato Paese/IP, navigazione verticale/orizzontale ad arco, bootstrap DOM sicuro. |
| Home & Globo 3D | `src/components/have2want/Globo3D.jsx`, `HomePagesArcCarousel.tsx`, `MapView3DContainer.jsx` | Globo 3D proporzionato e identico fra Home e Geopolitico; arco inferiore con 15 schede fotografiche su 2 righe; 13 satelliti modulari. |
| Navigatore Urbano 3D | `src/components/have2want/Urbano3D.jsx`, `routingService.ts`, `webcamService.ts`, `weatherService.js` | Proiezione sferica `globe` + edifici 3D a schermo intero; ricerca luogo, selettore mezzo (Piedi/Bici/Auto/Mezzi) e attivazione automatica meteo/webcam/ostacoli sul percorso. |
| Meteo Live Sferico | `src/components/have2want/MeteoMapView.jsx`, `rainViewerGlobeLayer.ts`, `WeatherAtmosphereOverlay.jsx` | Globo 3D continuo con radar pioggia RainViewer/DWD, vento, onde marine e allerte CAP ufficiali; tasto pulito ritorno Home. |
| Marketplace & Vetrine | `GlobalMarketplaceView.tsx`, `VetrinaKmZero.tsx`, `ProductShowcase.tsx`, `MarketUsedView.tsx`, `MarketNewView.tsx` | Annunci, baratto, Filiera Km0 e Specialità del Mondo filtrati per Stato/IP. |
| Creator, Video & Spot Vocali | `DefiancePulseHub.tsx`, `VideoCreator.tsx`, `CreativeStudio.tsx`, `VoiceAdCreatorModal.tsx`, `UnifiedAIStudio.tsx`, `SpotPreviewModal.tsx` | Caricamento e composizione video 9:16 / 16:9 / 1:1, spot vocali geolocalizzati per Stato, audio & locandine. |
| Sponsorizzazioni & Prezzi Pi | `BusinessSponsorModal.jsx`, `PriceLockCheckout.tsx`, `CommercialPlansModal.tsx`, `DisappearingAdBanner.tsx`, `countryAdvertisingPricing.ts` | Esclusiva fondatore per Stato + categoria, pagamento Pi unificato, blocco prezzo HMAC 15 minuti, banner a scomparsa Local-First. |
| Negozi Pubblici PWA, QR & AI | `server/shopPublicPage.ts`, `server/shopQr.ts`, `server/aiAssist.ts`, `server/merchantAi.ts`, `MerchantDetailModal.tsx` | Generazione pagine pubbliche autonome `/negozio/:shopId` con Manifest PWA, Service Worker, JSON-LD `LocalBusiness` e QR SVG/PNG scaricabile. |
| Backend, Sicurezza & Pagamenti | `server.ts`, `server/piA2uService.ts`, `server/firestoreWalletSync.ts`, `server/idempotencyStore.ts`, `server/marketplace/*`, `firestore.rules` | API Express, idempotenza multi-livello, verifiche Pi/Horizon, isolate `fetch` protette da `try/catch`. |

---

## 3. Controlli Interni ed Esterni Inclusi

- **Interni:** `AGENTS.md`, `GEMINI.md`, `PROJECT_GUARDRAILS.md`, `eslint.config.mjs`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `tests/` (52 suite, 428 test).
- **Esterni / CI & Sicurezza:** `.github/workflows/guardrails.yml`, `scripts/guard-check.mjs`, `firestore.rules`, `firestore.indexes.json`, `firebase-blueprint.json`, `firebase-applet-config.json`, `.env.example`, `.gitignore`, `openapi.yaml`.

---

## 4. Comandi Standard di Verifica per Futuri Agenti

```bash
npx tsc --noEmit
npm run build
npx vitest run
npx eslint src/App.jsx src/components/have2want/MeteoMapView.jsx src/components/have2want/Urbano3D.jsx src/components/have2want/VoiceNoteChat.jsx
node scripts/guard-check.mjs
```
