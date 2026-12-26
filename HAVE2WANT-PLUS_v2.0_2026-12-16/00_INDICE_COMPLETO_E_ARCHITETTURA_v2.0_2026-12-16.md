# HAVE2WANT PLUS — INDICE COMPLETO E ARCHITETTURA UFFICIALE

- **Nome Applicazione (fisso):** `HAVE2WANT PLUS`
- **Versione Ufficiale:** `Versione 2.0 (v2.0)`
- **Data Snapshot & Verifica:** `2026-12-16` (sincronizzato con i sorgenti live verificati)
- **Totale File Archiviati in questa Cartella:** `271` (+ `00_INDICE...md` e `MANIFEST_v2.0_2026-12-16.sha256`)
- **Stato Pulizia & Verifica:** Errori TypeScript (`tsc --noEmit`), UI e regressioni risolti alla causa reale senza rimozione di funzioni; suite Vitest e build verificate prima del salvataggio.

## REGOLA TASSATIVA ANTI-REGRESSIONE & INTEGRITÀ FUNZIONALE (OBBLIGATORIA)

> **Vedi documento completo:** `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/REGOLA_TASSATIVA_ANTI_REGRESSIONE_v2.0_2026-12-16.md`

1. **ZERO ELIMINAZIONE DI FUNZIONI PER NASCONDERE ERRORI**: È severamente vietato cancellare, disabilitare o svuotare moduli, componenti, rotte, modali o flussi lavoranti per zittire un errore di compilazione o lint. Ogni anomalia va diagnosticata e corretta alla **causa reale** (props, contratti, tipi, scoping).
2. **ZERO PEZZE E ZERO REGRESSIONI**: Le correzioni approvate restano permanenti; è vietato far regredire la navigazione a T rovesciata (4 livelli × 13 pagine), i 13 satelliti orbitali, Track & Trick, Punto d'Incontro, Tutor su richiesta (`AppTutorModal`), PIN commercianti a 3 livelli o l'economia Pi Testnet / Live Quote.
3. **DESTINAZIONE E SINCRONIZZAZIONE OBBLIGATORIA**: Ogni modifica ai sorgenti live (`src/`, `server/`, `tests/`, config) deve essere riflessa 1-a-1 dentro `HAVE2WANT-PLUS_v2.0_2026-12-16/` (`01_`–`08_`, suffisso `_v2.0_2026-12-16`) insieme a `MANIFEST_v2.0_2026-12-16.sha256`.
4. **PROTEZIONE FILE ROOT**: Non modificare né eliminare `/flat_database.json` né `/HAVE2WANT_MASTER_SPECIFICATION_v1.0.md`.

## Identità e Principi Architetturali Non Negoziabili

1. **Identità Unica `HAVE2WANT PLUS`**: `TrackTrick`, `ActionFlow` e `Defiance` sono moduli/pagine interne della piattaforma, mai il brand principale.
2. **Zero Semplificazioni & Versionamento Esplicito**: Ogni singolo file in questa cartella porta il suffisso `_v2.0_2026-12-16` per identificazione univoca.
3. **Separazione Economica Rigorosa & Prezzi Live (-50% Pi/Locale)**:
   - *Circuito Interno*: esclusivamente Pi Network (`π`) tramite `PI_INTERNAL_LEDGER` e `PLATFORM_AD_REVENUE` (Testnet/Sandbox allineata).
   - *Circuito Esterno*: solo wallet/crediti non-custodial e commissioni affiliate tracciate (`EXTERNAL_CRYPTO_SETTLEMENT`, `AFFILIATE_COMMISSION_LEDGER`).
   - *Banner Passivi & Quote Pubblicitarie*: nessun prezzo arbitrario/demo (es. `0.2 π`) sui banner informativi (`DisappearingAdBanner`); le tariffe pubblicitarie usano quote reali in valuta locale + conversione live CoinGecko/Frankfurter con sconto commerciale `-50%` e Price Lock `server/pricing/*`.
4. **Stack Gratuito & Connettori Attivi**: MapLibre GL JS (proiezione globo `type: globe`), OpenFreeMap, TomTom Routing API, HERE Routing v8 + Real-Time Traffic, MET Norway Locationforecast 2.0 & Oceanforecast 2.0, DWD Open Data Radar, Panoramax & Mapillary, Windy Webcams v3, atlante offline 195 Paesi sovrani, Firebase/Firestore, Cloudflare Workers/D1 e proxy AI multi-provider.
5. **Navigazione a T Rovesciata (⊥) — 4 Livelli × 13 Pagine + 13 Satelliti**:
   - 4 livelli verticali HOME: `0: Globo 3D`, `1: Geopolitico`, `2: Mappa 3D (Urbano3D)`, `3: Meteo Live`.
   - 13 pagine orizzontali: `0: Soccorso`, `1: Profilo & Wallet`, `2: Pubblicità`, `3: Vetrina PIN`, `4: DefiancePulse`, `5: Chat`, `6: HOME`, `7: Marketplace`, `8: Km0`, `9: Prodotti del Mondo`, `10: Market Esterni`, `11: Track & Trick`, `12: ActionFlow Hub`.
   - 13 satelliti orbitali confermati (inclusi `WORLD_PRODUCTS_SAT` e `TRACKTRICK_SAT`) allineati 1-a-1 alle pagine.
   - Separazione rigorosa dei layer: nessuna barra rotante superiore, nessun duplicato bottone Track&Trick su header/HOME, nessun PIN commerciale né popup sul Globo 3D HOME neutro o in Meteo Live (`MeteoMapView`), `AutoTutorPill` disattivato di default e mai sovrapposto a Globo/Meteo.

## Riepilogo Cartelle Suddivise (Versione 2.0 · 2026-12-16)

- **`01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/`** (20 file): Entry point applicazione, App principale, contesto stato, motore navigazione T rovesciata (13 pagine x 4 livelli verticali), header, UI base e tipi TypeScript.
- **`02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/`** (27 file): Globo 3D interattivo (195 Paesi, zero PIN commerciali su HOME neutro), Mappa Urbana 3D MapLibre/Urbano3D, Meteo Live & Radar DWD/MET Norway (solo meteo senza PIN commerciali o dock), tracciamento reale 13 satelliti orbitali.
- **`03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/`** (40 file): Moduli operativi e pagine verticali/orizzontali: TrackTrick AI, ActionFlow, DefiancePulse, Creative Studio, Video Creator, Chat/Video/Voce P2P, PuntoIncontro, Km0, Lavoro P2P, Carpool, Soccorso, AppTutorModal/AutoTutorPill (off di default), Shield Legale, urlSafety e Certificato Paternità.
- **`04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/`** (47 file): Separazione netta economie: Pi Network (π) interno e Testnet, Prodotti del Mondo, PriceLockCheckout, Comparatore Universale & PriceComparator (trasparenza neutrale commercianti), Recensioni verificate/OrderReviewModal, Piani commerciali, Vetrina PIN, Market Esterni e quote pubblicitarie locali (-50% su Pi/Fiat live).
- **`05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/`** (36 file): Backend Express (server.ts), moduli server (pricing live CoinGecko/Frankfurter + Price Lock D1/Node, A2U reconciliation/store, adsStore, handshakeService, mediaStore, securityHeaders, AI multi-provider gratuita, testnet Pi, DB flat), Cloudflare Worker (worker.ts), wrangler.toml e contratto OpenAPI.
- **`06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/`** (24 file): Configurazione build/test/Firebase/Firestore, regole sicurezza firestore.rules, connettori API, variabili .env.example e script build asset.
- **`07_TEST_SUITE_v2.0_2026-12-16/`** (42 file): Suite completa Vitest di verifica unità, integrazione API, pricing internazionale & Price Lock, sicurezza Firestore/headers, navigazione ⊥, 13 satelliti 3D, comparatore universale e completamento piattaforma.
- **`08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/`** (37 file): Asset pubblici statici (modelli GLB 3D, texture globo, validation-key Pi Network, note legali) e documentazione architetturale, paternità e Regola Tassativa Anti-Regressione.

## Mappa Completa File per File (Originale -> Snapshot v2.0)

### 01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16 (20 file)

_Entry point applicazione, App principale, contesto stato, motore navigazione T rovesciata (13 pagine x 4 livelli verticali), header, UI base e tipi TypeScript._

| # | File Originale nel Workspace | File Identificato in Versione 2.0 | Dimensione (byte) |
|---:|---|---|---:|

| 1 | `src/App.jsx` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/App_v2.0_2026-12-16.jsx` | 65419 |
| 2 | `src/index.css` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/index_v2.0_2026-12-16.css` | 2368 |
| 3 | `index.html` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/index_v2.0_2026-12-16.html` | 1406 |
| 4 | `src/components/have2want/InvertedTPages.tsx` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/InvertedTPages_v2.0_2026-12-16.tsx` | 34163 |
| 5 | `src/lib/AuthContext.jsx` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/lib/AuthContext_v2.0_2026-12-16.jsx` | 3712 |
| 6 | `src/lib/clientAuthHeaders.ts` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/lib/clientAuthHeaders_v2.0_2026-12-16.ts` | 1034 |
| 7 | `src/lib/cloudinaryUpload.ts` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/lib/cloudinaryUpload_v2.0_2026-12-16.ts` | 1797 |
| 8 | `src/lib/contextualAiAgents.ts` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/lib/contextualAiAgents_v2.0_2026-12-16.ts` | 3227 |
| 9 | `src/lib/h2wContext.tsx` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/lib/h2wContext_v2.0_2026-12-16.tsx` | 10354 |
| 10 | `src/lib/invertedTNavigation.ts` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/lib/invertedTNavigation_v2.0_2026-12-16.ts` | 10284 |
| 11 | `src/main.tsx` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/main_v2.0_2026-12-16.tsx` | 1088 |
| 12 | `src/components/have2want/MapView3DContainer.jsx` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/MapView3DContainer_v2.0_2026-12-16.jsx` | 78182 |
| 13 | `src/components/have2want/PageHeader.tsx` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/PageHeader_v2.0_2026-12-16.tsx` | 876 |
| 14 | `src/types.ts` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/types_v2.0_2026-12-16.ts` | 16892 |
| 15 | `src/types/global.d.ts` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/types/global_v2.0_2026-12-16.d.ts` | 988 |
| 16 | `src/types/pi-ads.d.ts` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/types/pi-ads_v2.0_2026-12-16.d.ts` | 950 |
| 17 | `src/components/ui/button.jsx` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/ui/button_v2.0_2026-12-16.jsx` | 477 |
| 18 | `src/components/ui/input.jsx` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/ui/input_v2.0_2026-12-16.jsx` | 469 |
| 19 | `src/components/ui/switch.jsx` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/ui/switch_v2.0_2026-12-16.jsx` | 1009 |
| 20 | `src/components/have2want/AutoRotatingBar.tsx` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/AutoRotatingBar_v2.0_2026-12-16.tsx` | 687 |

### 02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16 (27 file)

_Globo 3D interattivo (195 Paesi, zero PIN commerciali su HOME neutro), Mappa Urbana 3D MapLibre/Urbano3D, Meteo Live & Radar DWD/MET Norway (solo meteo senza PIN commerciali o dock), tracciamento reale 13 satelliti orbitali._

| # | File Originale nel Workspace | File Identificato in Versione 2.0 | Dimensione (byte) |
|---:|---|---|---:|

| 1 | `src/components/have2want/Globo3D.jsx` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/Globo3D_v2.0_2026-12-16.jsx` | 131578 |
| 2 | `src/components/have2want/Google3DUrbanLayer.tsx` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/Google3DUrbanLayer_v2.0_2026-12-16.tsx` | 6281 |
| 3 | `src/lib/confirmedSatellites.ts` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/confirmedSatellites_v2.0_2026-12-16.ts` | 6965 |
| 4 | `src/lib/geoPrivacy.js` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/geoPrivacy_v2.0_2026-12-16.js` | 14224 |
| 5 | `src/lib/globalMapServices.ts` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/globalMapServices_v2.0_2026-12-16.ts` | 7390 |
| 6 | `src/lib/ipGeoService.ts` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/ipGeoService_v2.0_2026-12-16.ts` | 2469 |
| 7 | `src/lib/modelAssetService.ts` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/modelAssetService_v2.0_2026-12-16.ts` | 8924 |
| 8 | `src/lib/osmBuildingEnhancer.ts` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/osmBuildingEnhancer_v2.0_2026-12-16.ts` | 6572 |
| 9 | `src/lib/politicalGlobeTexture.ts` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/politicalGlobeTexture_v2.0_2026-12-16.ts` | 5445 |
| 10 | `src/lib/rainViewerGlobeLayer.ts` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/rainViewerGlobeLayer_v2.0_2026-12-16.ts` | 13096 |
| 11 | `src/lib/routingService.ts` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/routingService_v2.0_2026-12-16.ts` | 11332 |
| 12 | `src/lib/satelliteModularEngine.ts` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/satelliteModularEngine_v2.0_2026-12-16.ts` | 15429 |
| 13 | `src/lib/territoryHierarchy.ts` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/territoryHierarchy_v2.0_2026-12-16.ts` | 45823 |
| 14 | `src/lib/urbanoThreeLayer.ts` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/urbanoThreeLayer_v2.0_2026-12-16.ts` | 9330 |
| 15 | `src/lib/weatherService.js` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/weatherService_v2.0_2026-12-16.js` | 29641 |
| 16 | `src/lib/webcamService.ts` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/webcamService_v2.0_2026-12-16.ts` | 1951 |
| 17 | `src/lib/worldAtlas.ts` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/worldAtlas_v2.0_2026-12-16.ts` | 163479 |
| 18 | `src/components/have2want/LiveWeatherModal.jsx` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/LiveWeatherModal_v2.0_2026-12-16.jsx` | 24094 |
| 19 | `src/components/have2want/LiveWebcamsModal.tsx` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/LiveWebcamsModal_v2.0_2026-12-16.tsx` | 7060 |
| 20 | `src/components/have2want/MeteoMapView.jsx` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/MeteoMapView_v2.0_2026-12-16.jsx` | 48714 |
| 21 | `src/components/have2want/OrbitalSatellitesHub.tsx` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/OrbitalSatellitesHub_v2.0_2026-12-16.tsx` | 3775 |
| 22 | `src/components/have2want/spacecraft3D/SpacecraftModelsBuilder.ts` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/spacecraft3D/SpacecraftModelsBuilder_v2.0_2026-12-16.ts` | 37856 |
| 23 | `src/components/have2want/SpacecraftInspectorModal.tsx` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/SpacecraftInspectorModal_v2.0_2026-12-16.tsx` | 20218 |
| 24 | `src/components/have2want/StreetView360Modal.tsx` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/StreetView360Modal_v2.0_2026-12-16.tsx` | 21482 |
| 25 | `src/components/have2want/Urbano3D.jsx` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/Urbano3D_v2.0_2026-12-16.jsx` | 104499 |
| 26 | `src/components/have2want/WeatherAtmosphereOverlay.jsx` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/WeatherAtmosphereOverlay_v2.0_2026-12-16.jsx` | 5053 |
| 27 | `src/components/have2want/WorldNavigatorModal.jsx` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/WorldNavigatorModal_v2.0_2026-12-16.jsx` | 45194 |

### 03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16 (40 file)

_Moduli operativi e pagine verticali/orizzontali: TrackTrick AI, ActionFlow, DefiancePulse, Creative Studio, Video Creator, Chat/Video/Voce P2P, PuntoIncontro, Km0, Lavoro P2P, Carpool, Soccorso, AppTutorModal/AutoTutorPill (off di default), Shield Legale, urlSafety e Certificato Paternità._

| # | File Originale nel Workspace | File Identificato in Versione 2.0 | Dimensione (byte) |
|---:|---|---|---:|

| 1 | `.runtime-audit.json` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/.runtime-audit_v2.0_2026-12-16.json` | 620 |
| 2 | `src/components/have2want/ActionFlowHubModal.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/ActionFlowHubModal_v2.0_2026-12-16.tsx` | 11357 |
| 3 | `src/components/have2want/AppTutorModal.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/AppTutorModal_v2.0_2026-12-16.tsx` | 22455 |
| 4 | `src/components/AuthorshipCertificateModal.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/AuthorshipCertificateModal_v2.0_2026-12-16.tsx` | 39256 |
| 5 | `src/components/have2want/AutoTutorPill.jsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/AutoTutorPill_v2.0_2026-12-16.jsx` | 9238 |
| 6 | `src/components/have2want/BachecaLavoroP2P.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/BachecaLavoroP2P_v2.0_2026-12-16.tsx` | 14672 |
| 7 | `src/categories.ts` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/categories_v2.0_2026-12-16.ts` | 16696 |
| 8 | `src/components/CertifiedMeetingPointsModal.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/CertifiedMeetingPointsModal_v2.0_2026-12-16.tsx` | 20177 |
| 9 | `src/components/CountrySelectorModal.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/CountrySelectorModal_v2.0_2026-12-16.tsx` | 15751 |
| 10 | `src/components/CreateListingModal.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/CreateListingModal_v2.0_2026-12-16.tsx` | 29084 |
| 11 | `src/components/have2want/CreativeStudio.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/CreativeStudio_v2.0_2026-12-16.tsx` | 45127 |
| 12 | `src/components/have2want/DefiancePulseHub.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/DefiancePulseHub_v2.0_2026-12-16.tsx` | 56015 |
| 13 | `src/components/have2want/DisappearingAdBanner.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/DisappearingAdBanner_v2.0_2026-12-16.tsx` | 18702 |
| 14 | `src/components/DiscreetAIAssistant.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/DiscreetAIAssistant_v2.0_2026-12-16.tsx` | 22823 |
| 15 | `src/components/DriveExporter.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/DriveExporter_v2.0_2026-12-16.tsx` | 17797 |
| 16 | `src/components/ErrorBoundary.jsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/ErrorBoundary_v2.0_2026-12-16.jsx` | 2020 |
| 17 | `src/components/have2want/GlobalCarpoolModal.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/GlobalCarpoolModal_v2.0_2026-12-16.tsx` | 13858 |
| 18 | `src/components/have2want/InterruttoriRapidiModal.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/InterruttoriRapidiModal_v2.0_2026-12-16.tsx` | 14793 |
| 19 | `src/components/LegalWelcomeShield.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/LegalWelcomeShield_v2.0_2026-12-16.tsx` | 64677 |
| 20 | `src/lib/dataOrigin.ts` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/lib/dataOrigin_v2.0_2026-12-16.ts` | 2309 |
| 21 | `src/lib/satelliteTrackingService.ts` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/lib/satelliteTrackingService_v2.0_2026-12-16.ts` | 21234 |
| 22 | `src/lib/urlSafety.ts` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/lib/urlSafety_v2.0_2026-12-16.ts` | 1374 |
| 23 | `src/components/have2want/ListingDetailModal.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/ListingDetailModal_v2.0_2026-12-16.tsx` | 18354 |
| 24 | `src/components/have2want/LocalCurrencyModal.jsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/LocalCurrencyModal_v2.0_2026-12-16.jsx` | 10369 |
| 25 | `src/components/have2want/PiChatUnifiedHub.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/PiChatUnifiedHub_v2.0_2026-12-16.tsx` | 4883 |
| 26 | `src/components/PiVerificationModal.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/PiVerificationModal_v2.0_2026-12-16.tsx` | 16364 |
| 27 | `src/components/have2want/PuntoIncontro.jsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/PuntoIncontro_v2.0_2026-12-16.jsx` | 15372 |
| 28 | `src/components/have2want/RadarProximityModal.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/RadarProximityModal_v2.0_2026-12-16.tsx` | 6982 |
| 29 | `src/components/SalvavatuttoArchive.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/SalvavatuttoArchive_v2.0_2026-12-16.tsx` | 21740 |
| 30 | `src/components/have2want/TerritorialAdBanner.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/TerritorialAdBanner_v2.0_2026-12-16.tsx` | 2744 |
| 31 | `src/components/have2want/TextTailsBackdrop.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/TextTailsBackdrop_v2.0_2026-12-16.tsx` | 1969 |
| 32 | `src/components/have2want/TrackTrickPage.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/TrackTrickPage_v2.0_2026-12-16.tsx` | 69668 |
| 33 | `src/components/have2want/VetrinaKmZero.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/VetrinaKmZero_v2.0_2026-12-16.tsx` | 74168 |
| 34 | `src/components/have2want/VideoBannerAndPin.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/VideoBannerAndPin_v2.0_2026-12-16.tsx` | 8581 |
| 35 | `src/components/have2want/VideoChatModal.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/VideoChatModal_v2.0_2026-12-16.tsx` | 17944 |
| 36 | `src/components/have2want/VideoCreator.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/VideoCreator_v2.0_2026-12-16.tsx` | 41982 |
| 37 | `src/vite-env.d.ts` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/vite-env_v2.0_2026-12-16.d.ts` | 355 |
| 38 | `src/components/have2want/VoiceNoteChat.jsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/VoiceNoteChat_v2.0_2026-12-16.jsx` | 24607 |
| 39 | `src/components/have2want/WorldEmergencyModal.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/WorldEmergencyModal_v2.0_2026-12-16.tsx` | 10499 |
| 40 | `src/components/have2want/TrackTrickCollageBackdrop.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/TrackTrickCollageBackdrop_v2.0_2026-12-16.tsx` | 11450 |

### 04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16 (47 file)

_Separazione netta economie: Pi Network (π) interno e Testnet, Prodotti del Mondo, PriceLockCheckout, Comparatore Universale & PriceComparator (trasparenza neutrale commercianti), Recensioni verificate/OrderReviewModal, Piani commerciali, Vetrina PIN, Market Esterni e quote pubblicitarie locali (-50% su Pi/Fiat live)._

| # | File Originale nel Workspace | File Identificato in Versione 2.0 | Dimensione (byte) |
|---:|---|---|---:|

| 1 | `src/components/have2want/AdRewardHub.jsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/AdRewardHub_v2.0_2026-12-16.jsx` | 5331 |
| 2 | `src/components/have2want/BusinessSponsorModal.jsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/BusinessSponsorModal_v2.0_2026-12-16.jsx` | 39705 |
| 3 | `src/components/have2want/CommercialPlansModal.tsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/CommercialPlansModal_v2.0_2026-12-16.tsx` | 12337 |
| 4 | `src/data.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/data_v2.0_2026-12-16.ts` | 66083 |
| 5 | `src/data/carpoolTrips.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/data/carpoolTrips_v2.0_2026-12-16.ts` | 2239 |
| 6 | `src/data/chatUsers.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/data/chatUsers_v2.0_2026-12-16.ts` | 5202 |
| 7 | `src/data/commercialCharter.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/data/commercialCharter_v2.0_2026-12-16.ts` | 6149 |
| 8 | `src/data/countries.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/data/countries_v2.0_2026-12-16.ts` | 5774 |
| 9 | `src/data/internationalCompliance.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/data/internationalCompliance_v2.0_2026-12-16.ts` | 19678 |
| 10 | `src/data/regions.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/data/regions_v2.0_2026-12-16.ts` | 14539 |
| 11 | `src/components/have2want/ExternalListings.tsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/ExternalListings_v2.0_2026-12-16.tsx` | 14500 |
| 12 | `src/components/have2want/ExternalPlaceDetailModal.tsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/ExternalPlaceDetailModal_v2.0_2026-12-16.tsx` | 12249 |
| 13 | `src/components/have2want/GlobalMarketplaceView.tsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/GlobalMarketplaceView_v2.0_2026-12-16.tsx` | 50347 |
| 14 | `src/lib/commercialPlansService.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/commercialPlansService_v2.0_2026-12-16.ts` | 15423 |
| 15 | `src/lib/communityRewardsService.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/communityRewardsService_v2.0_2026-12-16.ts` | 9607 |
| 16 | `src/lib/countryAdvertisingPricing.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/countryAdvertisingPricing_v2.0_2026-12-16.ts` | 9498 |
| 17 | `src/lib/externalGatewayServices.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/externalGatewayServices_v2.0_2026-12-16.ts` | 28022 |
| 18 | `src/lib/externalMarketplaces.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/externalMarketplaces_v2.0_2026-12-16.ts` | 16329 |
| 19 | `src/lib/forexService.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/forexService_v2.0_2026-12-16.ts` | 4050 |
| 20 | `src/lib/globalProductsCatalog.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/globalProductsCatalog_v2.0_2026-12-16.ts` | 15250 |
| 21 | `src/lib/marketplaceOrdersService.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/marketplaceOrdersService_v2.0_2026-12-16.ts` | 11462 |
| 22 | `src/lib/merchantPinClassifier.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/merchantPinClassifier_v2.0_2026-12-16.ts` | 6235 |
| 23 | `src/lib/piIdentityService.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/piIdentityService_v2.0_2026-12-16.ts` | 8540 |
| 24 | `src/lib/piRealPriceService.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/piRealPriceService_v2.0_2026-12-16.ts` | 6554 |
| 25 | `src/lib/piSdkService.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/piSdkService_v2.0_2026-12-16.ts` | 13839 |
| 26 | `src/lib/priceComparator.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/priceComparator_v2.0_2026-12-16.ts` | 9101 |
| 27 | `src/lib/priceLockClient.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/priceLockClient_v2.0_2026-12-16.ts` | 10117 |
| 28 | `src/lib/reviewsService.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/reviewsService_v2.0_2026-12-16.ts` | 12164 |
| 29 | `src/lib/solidarityEconomy.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/solidarityEconomy_v2.0_2026-12-16.ts` | 7087 |
| 30 | `src/lib/universalComparator.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/universalComparator_v2.0_2026-12-16.ts` | 52206 |
| 31 | `src/lib/useRewardedAd.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/useRewardedAd_v2.0_2026-12-16.ts` | 2997 |
| 32 | `src/lib/verifiedReviewsService.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/verifiedReviewsService_v2.0_2026-12-16.ts` | 25831 |
| 33 | `src/components/have2want/MarketplaceOrderModal.tsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/MarketplaceOrderModal_v2.0_2026-12-16.tsx` | 27511 |
| 34 | `src/components/have2want/MerchantDetailModal.tsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/MerchantDetailModal_v2.0_2026-12-16.tsx` | 33429 |
| 35 | `src/components/have2want/OrderReviewModal.tsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/OrderReviewModal_v2.0_2026-12-16.tsx` | 9547 |
| 36 | `src/components/have2want/PiNetworkHub.jsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/PiNetworkHub_v2.0_2026-12-16.jsx` | 6986 |
| 37 | `src/components/have2want/PioneerRewardsHubModal.tsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/PioneerRewardsHubModal_v2.0_2026-12-16.tsx` | 23826 |
| 38 | `src/components/have2want/PiWalletPanel.tsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/PiWalletPanel_v2.0_2026-12-16.tsx` | 2814 |
| 39 | `src/components/have2want/PriceComparator.tsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/PriceComparator_v2.0_2026-12-16.tsx` | 13473 |
| 40 | `src/components/have2want/PriceLockCheckout.tsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/PriceLockCheckout_v2.0_2026-12-16.tsx` | 10984 |
| 41 | `src/components/have2want/ProdottiMondoPage.tsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/ProdottiMondoPage_v2.0_2026-12-16.tsx` | 38336 |
| 42 | `src/components/have2want/ProfileWalletModal.tsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/ProfileWalletModal_v2.0_2026-12-16.tsx` | 27370 |
| 43 | `src/components/have2want/UniversalComparatorPanel.tsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/UniversalComparatorPanel_v2.0_2026-12-16.tsx` | 39340 |
| 44 | `src/components/have2want/VerifiedReviewModal.tsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/VerifiedReviewModal_v2.0_2026-12-16.tsx` | 22268 |
| 45 | `src/lib/barcodeProductService.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/barcodeProductService_v2.0_2026-12-16.ts` | 3964 |
| 46 | `src/lib/creativeImageGenerator.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/creativeImageGenerator_v2.0_2026-12-16.ts` | 8086 |
| 47 | `src/lib/globalIntelligenceNetwork.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/globalIntelligenceNetwork_v2.0_2026-12-16.ts` | 104737 |

### 05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16 (36 file)

_Backend Express (server.ts), moduli server (pricing live CoinGecko/Frankfurter + Price Lock D1/Node, A2U reconciliation/store, adsStore, handshakeService, mediaStore, securityHeaders, AI multi-provider gratuita, testnet Pi, DB flat), Cloudflare Worker (worker.ts), wrangler.toml e contratto OpenAPI._

| # | File Originale nel Workspace | File Identificato in Versione 2.0 | Dimensione (byte) |
|---:|---|---|---:|

| 1 | `openapi.yaml` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/openapi_v2.0_2026-12-16.yaml` | 28603 |
| 2 | `server.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server_v2.0_2026-12-16.ts` | 213749 |
| 3 | `server/a2uReconciliation.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/a2uReconciliation_v2.0_2026-12-16.ts` | 6213 |
| 4 | `server/a2uStore.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/a2uStore_v2.0_2026-12-16.ts` | 5665 |
| 5 | `server/adCreativeStore.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/adCreativeStore_v2.0_2026-12-16.ts` | 13710 |
| 6 | `server/adLedger.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/adLedger_v2.0_2026-12-16.ts` | 14146 |
| 7 | `server/adOrders.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/adOrders_v2.0_2026-12-16.ts` | 11860 |
| 8 | `server/adProviderRegistry.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/adProviderRegistry_v2.0_2026-12-16.ts` | 15626 |
| 9 | `server/adSecurity.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/adSecurity_v2.0_2026-12-16.ts` | 17199 |
| 10 | `server/adService.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/adService_v2.0_2026-12-16.ts` | 26216 |
| 11 | `server/adsStore.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/adsStore_v2.0_2026-12-16.ts` | 3805 |
| 12 | `server/adStore.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/adStore_v2.0_2026-12-16.ts` | 13271 |
| 13 | `server/adTypes.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/adTypes_v2.0_2026-12-16.ts` | 5256 |
| 14 | `server/aiAssist.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/aiAssist_v2.0_2026-12-16.ts` | 24984 |
| 15 | `server/data/iso3166-countries.json` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/data/iso3166-countries_v2.0_2026-12-16.json` | 73655 |
| 16 | `server/firebaseAuthToken.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/firebaseAuthToken_v2.0_2026-12-16.ts` | 7227 |
| 17 | `server/firestoreWalletSync.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/firestoreWalletSync_v2.0_2026-12-16.ts` | 38875 |
| 18 | `server/handshakeService.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/handshakeService_v2.0_2026-12-16.ts` | 8028 |
| 19 | `server/httpClient.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/httpClient_v2.0_2026-12-16.ts` | 185 |
| 20 | `server/idempotencyStore.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/idempotencyStore_v2.0_2026-12-16.ts` | 9879 |
| 21 | `server/integrationsStatus.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/integrationsStatus_v2.0_2026-12-16.ts` | 2583 |
| 22 | `server/mediaStore.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/mediaStore_v2.0_2026-12-16.ts` | 2951 |
| 23 | `server/merchantAi.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/merchantAi_v2.0_2026-12-16.ts` | 19942 |
| 24 | `server/migrations/0001_price_locks.sql` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/migrations/0001_price_locks_v2.0_2026-12-16.sql` | 499 |
| 25 | `server/piA2uService.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/piA2uService_v2.0_2026-12-16.ts` | 20255 |
| 26 | `server/pricing/coingecko.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/pricing/coingecko_v2.0_2026-12-16.ts` | 3586 |
| 27 | `server/pricing/core.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/pricing/core_v2.0_2026-12-16.ts` | 7228 |
| 28 | `server/pricing/currencyCatalog.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/pricing/currencyCatalog_v2.0_2026-12-16.ts` | 3912 |
| 29 | `server/pricing/frankfurter.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/pricing/frankfurter_v2.0_2026-12-16.ts` | 4691 |
| 30 | `server/pricing/priceLock.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/pricing/priceLock_v2.0_2026-12-16.ts` | 12921 |
| 31 | `server/pricing/priceLockD1.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/pricing/priceLockD1_v2.0_2026-12-16.ts` | 3097 |
| 32 | `server/pricing/priceLockNode.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/pricing/priceLockNode_v2.0_2026-12-16.ts` | 2854 |
| 33 | `server/securityHeaders.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/securityHeaders_v2.0_2026-12-16.ts` | 1424 |
| 34 | `server/testnetFlatDb.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/testnetFlatDb_v2.0_2026-12-16.ts` | 10195 |
| 35 | `worker.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/worker_v2.0_2026-12-16.ts` | 141624 |
| 36 | `wrangler.toml` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/wrangler_v2.0_2026-12-16.toml` | 1252 |

### 06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16 (24 file)

_Configurazione build/test/Firebase/Firestore, regole sicurezza firestore.rules, connettori API, variabili .env.example e script build asset._

| # | File Originale nel Workspace | File Identificato in Versione 2.0 | Dimensione (byte) |
|---:|---|---|---:|

| 1 | `.env.example` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/.env_v2.0_2026-12-16.example` | 2943 |
| 2 | `.gitignore` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/.gitignore_v2.0_2026-12-16` | 142 |
| 3 | `bun.lock` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/bun_v2.0_2026-12-16.lock` | 168085 |
| 4 | `firebase-applet-config.json` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/firebase-applet-config_v2.0_2026-12-16.json` | 557 |
| 5 | `firebase-blueprint.json` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/firebase-blueprint_v2.0_2026-12-16.json` | 32489 |
| 6 | `firestore.rules` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/firestore_v2.0_2026-12-16.rules` | 49698 |
| 7 | `flat_database.json` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/flat_database_v2.0_2026-12-16.json` | 810 |
| 8 | `src/lib/actionFlowAppsConfig.ts` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/lib/actionFlowAppsConfig_v2.0_2026-12-16.ts` | 3007 |
| 9 | `src/lib/apiConfig.ts` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/lib/apiConfig_v2.0_2026-12-16.ts` | 7416 |
| 10 | `src/lib/drive.ts` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/lib/drive_v2.0_2026-12-16.ts` | 1950 |
| 11 | `src/lib/firebase.ts` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/lib/firebase_v2.0_2026-12-16.ts` | 4760 |
| 12 | `src/lib/firestoreService.ts` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/lib/firestoreService_v2.0_2026-12-16.ts` | 38280 |
| 13 | `src/lib/freeServicesConfig.ts` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/lib/freeServicesConfig_v2.0_2026-12-16.ts` | 6422 |
| 14 | `src/lib/listingExpiryConfig.ts` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/lib/listingExpiryConfig_v2.0_2026-12-16.ts` | 2622 |
| 15 | `src/lib/listingOrigin.ts` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/lib/listingOrigin_v2.0_2026-12-16.ts` | 6273 |
| 16 | `src/lib/testnetEngine.ts` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/lib/testnetEngine_v2.0_2026-12-16.ts` | 11111 |
| 17 | `src/lib/turnService.ts` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/lib/turnService_v2.0_2026-12-16.ts` | 2063 |
| 18 | `metadata.json` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/metadata_v2.0_2026-12-16.json` | 355 |
| 19 | `package.json` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/package_v2.0_2026-12-16.json` | 1600 |
| 20 | `scripts/buildArchitecturalGlbs.mjs` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/scripts/buildArchitecturalGlbs_v2.0_2026-12-16.mjs` | 14582 |
| 21 | `scripts/generate_political_svg.cjs` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/scripts/generate_political_svg_v2.0_2026-12-16.cjs` | 6869 |
| 22 | `tsconfig.json` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/tsconfig_v2.0_2026-12-16.json` | 684 |
| 23 | `vite.config.ts` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/vite.config_v2.0_2026-12-16.ts` | 9926 |
| 24 | `vitest.config.ts` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/vitest.config_v2.0_2026-12-16.ts` | 842 |

### 07_TEST_SUITE_v2.0_2026-12-16 (42 file)

_Suite completa Vitest di verifica unità, integrazione API, pricing internazionale & Price Lock, sicurezza Firestore/headers, navigazione ⊥, 13 satelliti 3D, comparatore universale e completamento piattaforma._

| # | File Originale nel Workspace | File Identificato in Versione 2.0 | Dimensione (byte) |
|---:|---|---|---:|

| 1 | `tests/a2u_xdr_and_wallet_sync.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/a2u_xdr_and_wallet_sync.test_v2.0_2026-12-16.ts` | 10295 |
| 2 | `tests/advertising_engine.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/advertising_engine.test_v2.0_2026-12-16.ts` | 27266 |
| 3 | `tests/advertising_orders_security.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/advertising_orders_security.test_v2.0_2026-12-16.ts` | 22028 |
| 4 | `tests/advertising_points_1_2_3_11_14.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/advertising_points_1_2_3_11_14.test_v2.0_2026-12-16.ts` | 10547 |
| 5 | `tests/api_contracts.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/api_contracts.test_v2.0_2026-12-16.ts` | 11400 |
| 6 | `tests/app_render.test.tsx` | `07_TEST_SUITE_v2.0_2026-12-16/app_render.test_v2.0_2026-12-16.tsx` | 4282 |
| 7 | `tests/categories_and_testnet_api.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/categories_and_testnet_api.test_v2.0_2026-12-16.ts` | 3043 |
| 8 | `tests/chat_security.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/chat_security.test_v2.0_2026-12-16.ts` | 3685 |
| 9 | `tests/cloudflare_worker.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/cloudflare_worker.test_v2.0_2026-12-16.ts` | 23289 |
| 10 | `tests/commercial_charter.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/commercial_charter.test_v2.0_2026-12-16.ts` | 3142 |
| 11 | `tests/data_origin_and_reviews.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/data_origin_and_reviews.test_v2.0_2026-12-16.ts` | 4287 |
| 12 | `tests/expiry_and_multinode.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/expiry_and_multinode.test_v2.0_2026-12-16.ts` | 3539 |
| 13 | `tests/firestore_security.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/firestore_security.test_v2.0_2026-12-16.ts` | 17102 |
| 14 | `tests/forex_and_pi_pricing.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/forex_and_pi_pricing.test_v2.0_2026-12-16.ts` | 3383 |
| 15 | `tests/globo3d_political.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/globo3d_political.test_v2.0_2026-12-16.ts` | 13990 |
| 16 | `tests/inverted_t_navigation.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/inverted_t_navigation.test_v2.0_2026-12-16.ts` | 8894 |
| 17 | `tests/km0_tracktrick_merchant_ai.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/km0_tracktrick_merchant_ai.test_v2.0_2026-12-16.ts` | 8211 |
| 18 | `tests/live_webcam.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/live_webcam.test_v2.0_2026-12-16.ts` | 2398 |
| 19 | `tests/marketplace_orders.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/marketplace_orders.test_v2.0_2026-12-16.ts` | 3575 |
| 20 | `tests/merchant_pins_and_channels.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/merchant_pins_and_channels.test_v2.0_2026-12-16.ts` | 5286 |
| 21 | `tests/meteo_navigazione.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/meteo_navigazione.test_v2.0_2026-12-16.ts` | 3962 |
| 22 | `src/components/have2want/__tests__/newModules.test.tsx` | `07_TEST_SUITE_v2.0_2026-12-16/newModules.test_v2.0_2026-12-16.tsx` | 11814 |
| 23 | `tests/pi_sdk_auth_payments.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/pi_sdk_auth_payments.test_v2.0_2026-12-16.ts` | 6094 |
| 24 | `tests/platform_completion.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/platform_completion.test_v2.0_2026-12-16.ts` | 15270 |
| 25 | `tests/price_lock.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/price_lock.test_v2.0_2026-12-16.ts` | 9487 |
| 26 | `tests/pricing_international.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/pricing_international.test_v2.0_2026-12-16.ts` | 5236 |
| 27 | `tests/pricing_worker_routes.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/pricing_worker_routes.test_v2.0_2026-12-16.ts` | 6977 |
| 28 | `tests/rewards_and_listings.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/rewards_and_listings.test_v2.0_2026-12-16.ts` | 3235 |
| 29 | `tests/routing_and_weather.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/routing_and_weather.test_v2.0_2026-12-16.ts` | 8931 |
| 30 | `tests/satellite_and_marine_updates.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/satellite_and_marine_updates.test_v2.0_2026-12-16.ts` | 8061 |
| 31 | `tests/satellite_modular_fleet.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/satellite_modular_fleet.test_v2.0_2026-12-16.ts` | 7436 |
| 32 | `tests/satellite_real_tracking.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/satellite_real_tracking.test_v2.0_2026-12-16.ts` | 9981 |
| 33 | `tests/security_alignment.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/security_alignment.test_v2.0_2026-12-16.ts` | 9448 |
| 34 | `tests/setup.ts` | `07_TEST_SUITE_v2.0_2026-12-16/setup_v2.0_2026-12-16.ts` | 3358 |
| 35 | `tests/unified_phase_refinements.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/unified_phase_refinements.test_v2.0_2026-12-16.ts` | 7028 |
| 36 | `tests/unified_system_and_radar.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/unified_system_and_radar.test_v2.0_2026-12-16.ts` | 3833 |
| 37 | `tests/universal_comparator.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/universal_comparator.test_v2.0_2026-12-16.ts` | 11888 |
| 38 | `tests/urbano3d_architecture_assets.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/urbano3d_architecture_assets.test_v2.0_2026-12-16.ts` | 5109 |
| 39 | `tests/urbano3d_merchants_nav.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/urbano3d_merchants_nav.test_v2.0_2026-12-16.ts` | 3157 |
| 40 | `tests/global_intelligence_network.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/global_intelligence_network.test_v2.0_2026-12-16.ts` | 10859 |
| 41 | `src/__tests__/guardiaNonRompere.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/guardiaNonRompere.test_v2.0_2026-12-16.ts` | 2862 |
| 42 | `tests/tracktrick_comparator_ui.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/tracktrick_comparator_ui.test_v2.0_2026-12-16.ts` | 3001 |

### 08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16 (37 file)

_Asset pubblici statici (modelli GLB 3D, texture globo, validation-key Pi Network, note legali) e documentazione architetturale, paternità e Regola Tassativa Anti-Regressione._

| # | File Originale nel Workspace | File Identificato in Versione 2.0 | Dimensione (byte) |
|---:|---|---|---:|
| 1 | `CERTIFICATE_OF_AUTHORSHIP.md` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/CERTIFICATE_OF_AUTHORSHIP_v2.0_2026-12-16.md` | 5234 |
| 2 | `HAVE2WANT_MASTER_SPECIFICATION_v1.0.md` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/HAVE2WANT_MASTER_SPECIFICATION_v1.0_v2.0_2026-12-16.md` | 26450 |
| 3 | `public/_headers` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/_headers_v2.0_2026-12-16` | 783 |
| 4 | `public/_redirects` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/_redirects_v2.0_2026-12-16` | 170 |
| 5 | `public/data/world_countries.json` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/data/world_countries_v2.0_2026-12-16.json` | 838726 |
| 6 | `public/models/civic_landmark.glb` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/models/civic_landmark_v2.0_2026-12-16.glb` | 46836 |
| 7 | `public/models/commercial_hub.glb` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/models/commercial_hub_v2.0_2026-12-16.glb` | 27128 |
| 8 | `public/models/merchant_pavilion.glb` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/models/merchant_pavilion_v2.0_2026-12-16.glb` | 24872 |
| 9 | `public/models/nav_vehicle.glb` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/models/nav_vehicle_v2.0_2026-12-16.glb` | 28388 |
| 10 | `public/models/urban_tree.glb` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/models/urban_tree_v2.0_2026-12-16.glb` | 50236 |
| 11 | `public/privacy.html` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/privacy_v2.0_2026-12-16.html` | 4602 |
| 12 | `public/terms.html` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/terms_v2.0_2026-12-16.html` | 9976 |
| 13 | `public/textures/earth_atmos_2048.jpg` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/textures/earth_atmos_2048_v2.0_2026-12-16.jpg` | 512606 |
| 14 | `public/textures/earth_clouds_1024.png` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/textures/earth_clouds_1024_v2.0_2026-12-16.png` | 260222 |
| 15 | `public/textures/earth_night.jpg` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/textures/earth_night_v2.0_2026-12-16.jpg` | 715000 |
| 16 | `public/textures/earth_normal_2048.jpg` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/textures/earth_normal_2048_v2.0_2026-12-16.jpg` | 336774 |
| 17 | `public/textures/earth_political.svg` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/textures/earth_political_v2.0_2026-12-16.svg` | 203849 |
| 18 | `public/textures/earth_specular_2048.jpg` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/textures/earth_specular_2048_v2.0_2026-12-16.jpg` | 223421 |
| 19 | `public/.well-known/validation-key.txt` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/.well-known/validation-key_v2.0_2026-12-16.txt` | 128 |
| 20 | `public/validation-key.txt` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/validation-key_v2.0_2026-12-16.txt` | 128 |
| 21 | `HAVE2WANT-PLUS_v2.0_2026-12-16/08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/REGOLA_TASSATIVA_ANTI_REGRESSIONE_v2.0_2026-12-16.md` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/REGOLA_TASSATIVA_ANTI_REGRESSIONE_v2.0_2026-12-16.md` | 5375 |
| 22 | `public/track-trick/alimentari.jpg` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/alimentari.jpg` | 79159 |
| 23 | `public/track-trick/animali.jpg` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/animali.jpg` | 182814 |
| 24 | `public/track-trick/arredo.jpg` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/arredo.jpg` | 27318 |
| 25 | `public/track-trick/assicurazioni.jpg` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/assicurazioni.jpg` | 29480 |
| 26 | `public/track-trick/attrezzi.jpg` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/attrezzi.jpg` | 60634 |
| 27 | `public/track-trick/auto.jpg` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/auto.jpg` | 48355 |
| 28 | `public/track-trick/avvocati.jpg` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/avvocati.jpg` | 55302 |
| 29 | `public/track-trick/energia.jpg` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/energia.jpg` | 51521 |
| 30 | `public/track-trick/geometri.jpg` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/geometri.jpg` | 407391 |
| 31 | `public/track-trick/immobili.jpg` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/immobili.jpg` | 388194 |
| 32 | `public/track-trick/libri.jpg` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/libri.jpg` | 28689 |
| 33 | `public/track-trick/moda.jpg` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/moda.jpg` | 32585 |
| 34 | `public/track-trick/salute.jpg` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/salute.jpg` | 35352 |
| 35 | `public/track-trick/servizi.jpg` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/servizi.jpg` | 39621 |
| 36 | `public/track-trick/tech.jpg` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/tech.jpg` | 36670 |
| 37 | `public/track-trick/voli.jpg` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/voli.jpg` | 116292 |
