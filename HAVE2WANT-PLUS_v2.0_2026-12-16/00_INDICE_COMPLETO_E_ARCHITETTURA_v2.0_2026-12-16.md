# HAVE2WANT PLUS — INDICE COMPLETO E ARCHITETTURA UFFICIALE

- **Nome Applicazione (fisso):** `HAVE2WANT PLUS`
- **Versione Ufficiale:** `Versione 2.0 (v2.0)`
- **Data Snapshot & Verifica:** `2026-12-16`
- **Totale File Archiviati in questa Cartella:** `213`
- **Stato Pulizia & Verifica:** Tutti i file morti/obsoleti e duplicati rimossi; build, TypeScript (`tsc --noEmit`) e tutti i `309` test Vitest (`32` file) superati prima del salvataggio.

## Identità e Principi Architetturali Non Negoziabili

1. **Identità Unica `HAVE2WANT PLUS`**: `TrackTrick`, `ActionFlow` e `Defiance` sono moduli/pagine interne della piattaforma, mai il brand principale.
2. **Zero Semplificazioni & Versionamento Esplicito**: Ogni singolo file in questa cartella porta il suffisso `_v2.0_2026-12-16` per identificazione univoca.
3. **Separazione Economica Rigorosa (Zero Fiat)**:
   - *Circuito Interno*: esclusivamente Pi Network (`π`) tramite `PI_INTERNAL_LEDGER` e `PLATFORM_AD_REVENUE`.
   - *Circuito Esterno*: solo wallet/crediti non-custodial e commissioni affiliate tracciate (`EXTERNAL_CRYPTO_SETTLEMENT`, `AFFILIATE_COMMISSION_LEDGER`).
   - *Utenti Standard*: guardano inserzioni Pi Ads per usare e pubblicare gratuitamente; i ricavi pubblicitari spettano esclusivamente alla piattaforma (`PLATFORM_AD_REVENUE`), senza compensi monetari agli utenti.
4. **Stack Gratuito & Connettori Attivi (Architettura 1-a-1 a Costo Zero)**: MapLibre GL JS (proiezione globo `type: globe`), OpenFreeMap (tiles planetari senza chiavi), TomTom Routing API (cap 18.000 req/mese al 90%), HERE Routing v8 + Real-Time Traffic (cap 4.500 transazioni/mese al 90%), MET Norway Locationforecast 2.0 & Oceanforecast 2.0 (CC BY 4.0, distinzione pioggia/neve al suolo < 1.5 °C), DWD Open Data Radar (Deutscher Wetterdienst timeline e nowcast), Panoramax & Mapillary (foto su strada), Windy Webcams v3, atlante offline 195 Paesi sovrani (193 ONU + Santa Sede + Palestina) con selezione microstati, layer PIN condiviso con clustering GeoJSON (`cluster: true`) ed esclusione totale PIN durante modalità satelliti HOME; connettori attivi per Firebase/Firestore, Turso, Upstash, Cloudinary e catena AI multi-provider gratuita.
5. **Navigazione a T Rovesciata (⊥)**: 4 livelli verticali da HOME (`0: Globo 3D`, `1: Geopolitico`, `2: Mappa 3D`, `3: Meteo Live`) + 11 pagine orizzontali (`0: Soccorso`, `1: Vetrina PIN`, `2: Pubblicità`, `3: Defiance`, `4: Chat`, `5: HOME`, `6: Marketplace`, `7: Market Esterni`, `8: Km0`, `9: ActionFlow`, `10: Profilo`).

## Riepilogo Cartelle Suddivise (Versione 2.0 · 2026-12-16)

- **`01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/`** (16 file): Entry point applicazione, App principale, contesto stato, motore navigazione T rovesciata (11 pagine x 4 livelli verticali), header, UI base e tipi TypeScript.
- **`02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/`** (26 file): Globo 3D interattivo (195 Paesi, esclusione PIN in modalità satelliti), Mappa Urbana 3D MapLibre (`type: globe` + OpenFreeMap + HERE real traffic + radar DWD pioggia/neve semitrasparente), Meteo Live & Radar DWD con MET Norway (Location & Ocean), tracciamento reale 11 satelliti orbitali.
- **`03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/`** (38 file): Moduli operativi e pagine verticali/orizzontali: TrackTrick AI, ActionFlow, Defiance Pulse, Creative Studio, Video Creator, Chat/Video/Voce P2P, Km0, Lavoro P2P, Carpool, Soccorso, Guide, Shield Legale e Certificato Paternità.
- **`04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/`** (36 file): Separazione netta economie: Pi Network (π) interno, Comparatore Universale, Recensioni verificate e antifrode, Piani BASE/VIP/PREMIUM, Identità Pi e KYC, Vetrina PIN commercianti, Market Esterni e prezzi pubblicitari locali.
- **`05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/`** (19 file): Backend Express (server.ts), moduli server (Commerciante AI, AI multi-provider gratuita, proxy meteo/geoloc, testnet Pi, DB flat), Cloudflare Worker (worker.ts) e contratto OpenAPI.
- **`06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/`** (24 file): Configurazione build/test/Firebase/Firestore, regole sicurezza firestore.rules, connettori Turso/Upstash/Cloudinary, variabili .env.example e script build asset.
- **`07_TEST_SUITE_v2.0_2026-12-16/`** (34 file): Suite completa Vitest (32 suite / 309 test superati) di verifica unità, integrazione API, sicurezza Firestore, navigazione ⊥, satelliti 3D, comparatore universale e completamento piattaforma.
- **`08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/`** (20 file): Asset pubblici statici (modelli GLB 3D, texture globo, validation-key Pi Network, note legali) e documentazione architetturale/paternità.

## Mappa Completa File per File (Originale -> Snapshot v2.0)

### 01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16 (16 file)

_Entry point applicazione, App principale, contesto stato, motore navigazione T rovesciata (11 pagine x 4 livelli verticali), header, UI base e tipi TypeScript._

| # | File Originale nel Workspace | File Identificato in Versione 2.0 | Dimensione (byte) |
|---:|---|---|---:|
| 1 | `src/App.jsx` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/App_v2.0_2026-12-16.jsx` | 65653 |
| 2 | `src/components/have2want/InvertedTPages.tsx` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/InvertedTPages_v2.0_2026-12-16.tsx` | 20843 |
| 3 | `src/components/have2want/MapView3DContainer.jsx` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/MapView3DContainer_v2.0_2026-12-16.jsx` | 72694 |
| 4 | `src/components/have2want/PageHeader.tsx` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/PageHeader_v2.0_2026-12-16.tsx` | 687 |
| 5 | `src/index.css` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/index_v2.0_2026-12-16.css` | 2368 |
| 6 | `index.html` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/index_v2.0_2026-12-16.html` | 1406 |
| 7 | `src/lib/AuthContext.jsx` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/lib/AuthContext_v2.0_2026-12-16.jsx` | 3712 |
| 8 | `src/lib/h2wContext.tsx` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/lib/h2wContext_v2.0_2026-12-16.tsx` | 12050 |
| 9 | `src/lib/invertedTNavigation.ts` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/lib/invertedTNavigation_v2.0_2026-12-16.ts` | 9631 |
| 10 | `src/main.tsx` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/main_v2.0_2026-12-16.tsx` | 716 |
| 11 | `src/types/global.d.ts` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/types/global_v2.0_2026-12-16.d.ts` | 988 |
| 12 | `src/types/pi-ads.d.ts` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/types/pi-ads_v2.0_2026-12-16.d.ts` | 950 |
| 13 | `src/types.ts` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/types_v2.0_2026-12-16.ts` | 16824 |
| 14 | `src/components/ui/button.jsx` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/ui/button_v2.0_2026-12-16.jsx` | 477 |
| 15 | `src/components/ui/input.jsx` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/ui/input_v2.0_2026-12-16.jsx` | 469 |
| 16 | `src/components/ui/switch.jsx` | `01_CORE_E_NAVIGAZIONE_v2.0_2026-12-16/ui/switch_v2.0_2026-12-16.jsx` | 1009 |

### 02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16 (26 file)

_Globo 3D interattivo, Mappa Urbana 3D (OSM + Terrarium DEM + Three.js GLB), Meteo Live & Radar RainViewer, tracciamento reale 11 satelliti e modelli aerospaziali 3D._

| # | File Originale nel Workspace | File Identificato in Versione 2.0 | Dimensione (byte) |
|---:|---|---|---:|
| 1 | `src/components/have2want/Globo3D.jsx` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/Globo3D_v2.0_2026-12-16.jsx` | 144989 |
| 2 | `src/components/have2want/Google3DUrbanLayer.tsx` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/Google3DUrbanLayer_v2.0_2026-12-16.tsx` | 6281 |
| 3 | `src/components/have2want/LiveWeatherModal.jsx` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/LiveWeatherModal_v2.0_2026-12-16.jsx` | 24094 |
| 4 | `src/components/have2want/LiveWebcamsModal.tsx` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/LiveWebcamsModal_v2.0_2026-12-16.tsx` | 6868 |
| 5 | `src/components/have2want/MeteoMapView.jsx` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/MeteoMapView_v2.0_2026-12-16.jsx` | 29204 |
| 6 | `src/components/have2want/OrbitalSatellitesHub.tsx` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/OrbitalSatellitesHub_v2.0_2026-12-16.tsx` | 2644 |
| 7 | `src/components/have2want/SpacecraftInspectorModal.tsx` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/SpacecraftInspectorModal_v2.0_2026-12-16.tsx` | 19873 |
| 8 | `src/components/have2want/StreetView360Modal.tsx` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/StreetView360Modal_v2.0_2026-12-16.tsx` | 20387 |
| 9 | `src/components/have2want/Urbano3D.jsx` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/Urbano3D_v2.0_2026-12-16.jsx` | 126132 |
| 10 | `src/components/have2want/WeatherAtmosphereOverlay.jsx` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/WeatherAtmosphereOverlay_v2.0_2026-12-16.jsx` | 4811 |
| 11 | `src/components/have2want/WorldNavigatorModal.jsx` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/WorldNavigatorModal_v2.0_2026-12-16.jsx` | 45194 |
| 12 | `src/lib/confirmedSatellites.ts` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/confirmedSatellites_v2.0_2026-12-16.ts` | 6036 |
| 13 | `src/lib/geoPrivacy.js` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/geoPrivacy_v2.0_2026-12-16.js` | 14778 |
| 14 | `src/lib/ipGeoService.ts` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/ipGeoService_v2.0_2026-12-16.ts` | 2469 |
| 15 | `src/lib/modelAssetService.ts` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/modelAssetService_v2.0_2026-12-16.ts` | 8924 |
| 16 | `src/lib/osmBuildingEnhancer.ts` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/osmBuildingEnhancer_v2.0_2026-12-16.ts` | 6572 |
| 17 | `src/lib/politicalGlobeTexture.ts` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/politicalGlobeTexture_v2.0_2026-12-16.ts` | 5389 |
| 18 | `src/lib/rainViewerGlobeLayer.ts` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/rainViewerGlobeLayer_v2.0_2026-12-16.ts` | 9742 |
| 19 | `src/lib/routingService.ts` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/routingService_v2.0_2026-12-16.ts` | 11332 |
| 20 | `src/lib/satelliteModularEngine.ts` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/satelliteModularEngine_v2.0_2026-12-16.ts` | 13775 |
| 21 | `src/lib/territoryHierarchy.ts` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/territoryHierarchy_v2.0_2026-12-16.ts` | 45823 |
| 22 | `src/lib/urbanoThreeLayer.ts` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/urbanoThreeLayer_v2.0_2026-12-16.ts` | 9330 |
| 23 | `src/lib/weatherService.js` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/weatherService_v2.0_2026-12-16.js` | 22716 |
| 24 | `src/lib/webcamService.ts` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/webcamService_v2.0_2026-12-16.ts` | 1951 |
| 25 | `src/lib/worldAtlas.ts` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/lib/worldAtlas_v2.0_2026-12-16.ts` | 139528 |
| 26 | `src/components/have2want/spacecraft3D/SpacecraftModelsBuilder.ts` | `02_GLOBO_MAPPE_METEO_SATELLITI_v2.0_2026-12-16/spacecraft3D/SpacecraftModelsBuilder_v2.0_2026-12-16.ts` | 35159 |

### 03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16 (38 file)

_Moduli operativi e pagine verticali/orizzontali: TrackTrick AI, ActionFlow, Defiance Pulse, Creative Studio, Video Creator, Chat/Video/Voce P2P, Km0, Lavoro P2P, Carpool, Soccorso, Guide, Shield Legale e Certificato Paternità._

| # | File Originale nel Workspace | File Identificato in Versione 2.0 | Dimensione (byte) |
|---:|---|---|---:|
| 1 | `.runtime-ads.json` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/.runtime-ads_v2.0_2026-12-16.json` | 866 |
| 2 | `.runtime-audit.json` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/.runtime-audit_v2.0_2026-12-16.json` | 4019 |
| 3 | `src/components/have2want/ActionFlowHubModal.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/ActionFlowHubModal_v2.0_2026-12-16.tsx` | 8369 |
| 4 | `src/components/have2want/AppTutorModal.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/AppTutorModal_v2.0_2026-12-16.tsx` | 21210 |
| 5 | `src/components/AuthorshipCertificateModal.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/AuthorshipCertificateModal_v2.0_2026-12-16.tsx` | 39252 |
| 6 | `src/components/have2want/AutoTutorPill.jsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/AutoTutorPill_v2.0_2026-12-16.jsx` | 8787 |
| 7 | `src/components/have2want/BachecaLavoroP2P.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/BachecaLavoroP2P_v2.0_2026-12-16.tsx` | 10007 |
| 8 | `src/components/CertifiedMeetingPointsModal.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/CertifiedMeetingPointsModal_v2.0_2026-12-16.tsx` | 20177 |
| 9 | `src/components/CountrySelectorModal.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/CountrySelectorModal_v2.0_2026-12-16.tsx` | 15751 |
| 10 | `src/components/CreateListingModal.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/CreateListingModal_v2.0_2026-12-16.tsx` | 28920 |
| 11 | `src/components/have2want/CreativeStudio.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/CreativeStudio_v2.0_2026-12-16.tsx` | 29271 |
| 12 | `src/components/have2want/DefiancePulseHub.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/DefiancePulseHub_v2.0_2026-12-16.tsx` | 30530 |
| 13 | `src/components/have2want/DisappearingAdBanner.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/DisappearingAdBanner_v2.0_2026-12-16.tsx` | 5065 |
| 14 | `src/components/DiscreetAIAssistant.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/DiscreetAIAssistant_v2.0_2026-12-16.tsx` | 22823 |
| 15 | `src/components/DriveExporter.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/DriveExporter_v2.0_2026-12-16.tsx` | 17683 |
| 16 | `src/components/ErrorBoundary.jsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/ErrorBoundary_v2.0_2026-12-16.jsx` | 2020 |
| 17 | `src/components/have2want/GlobalCarpoolModal.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/GlobalCarpoolModal_v2.0_2026-12-16.tsx` | 13858 |
| 18 | `src/components/have2want/InterruttoriRapidiModal.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/InterruttoriRapidiModal_v2.0_2026-12-16.tsx` | 14793 |
| 19 | `src/components/LegalWelcomeShield.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/LegalWelcomeShield_v2.0_2026-12-16.tsx` | 64670 |
| 20 | `src/components/have2want/ListingDetailModal.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/ListingDetailModal_v2.0_2026-12-16.tsx` | 16813 |
| 21 | `src/components/have2want/LocalCurrencyModal.jsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/LocalCurrencyModal_v2.0_2026-12-16.jsx` | 10369 |
| 22 | `src/components/have2want/PiChatUnifiedHub.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/PiChatUnifiedHub_v2.0_2026-12-16.tsx` | 4696 |
| 23 | `src/components/PiVerificationModal.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/PiVerificationModal_v2.0_2026-12-16.tsx` | 16364 |
| 24 | `src/components/have2want/RadarProximityModal.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/RadarProximityModal_v2.0_2026-12-16.tsx` | 6982 |
| 25 | `src/components/SalvavatuttoArchive.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/SalvavatuttoArchive_v2.0_2026-12-16.tsx` | 21740 |
| 26 | `src/components/have2want/StrettaDiMano.jsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/StrettaDiMano_v2.0_2026-12-16.jsx` | 11253 |
| 27 | `src/components/have2want/TerritorialAdBanner.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/TerritorialAdBanner_v2.0_2026-12-16.tsx` | 3788 |
| 28 | `src/components/have2want/TextTailsBackdrop.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/TextTailsBackdrop_v2.0_2026-12-16.tsx` | 1969 |
| 29 | `src/components/have2want/TrackTrickPage.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/TrackTrickPage_v2.0_2026-12-16.tsx` | 21920 |
| 30 | `src/components/have2want/VetrinaKmZero.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/VetrinaKmZero_v2.0_2026-12-16.tsx` | 22297 |
| 31 | `src/components/have2want/VideoBannerAndPin.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/VideoBannerAndPin_v2.0_2026-12-16.tsx` | 8849 |
| 32 | `src/components/have2want/VideoChatModal.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/VideoChatModal_v2.0_2026-12-16.tsx` | 17879 |
| 33 | `src/components/have2want/VideoCreator.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/VideoCreator_v2.0_2026-12-16.tsx` | 30704 |
| 34 | `src/components/have2want/VoiceNoteChat.jsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/VoiceNoteChat_v2.0_2026-12-16.jsx` | 24541 |
| 35 | `src/components/have2want/WorldEmergencyModal.tsx` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/WorldEmergencyModal_v2.0_2026-12-16.tsx` | 10465 |
| 36 | `src/categories.ts` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/categories_v2.0_2026-12-16.ts` | 16696 |
| 37 | `src/lib/satelliteTrackingService.ts` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/lib/satelliteTrackingService_v2.0_2026-12-16.ts` | 20592 |
| 38 | `src/vite-env.d.ts` | `03_MODULI_PAGINE_E_CREATIVE_v2.0_2026-12-16/vite-env_v2.0_2026-12-16.d.ts` | 355 |

### 04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16 (36 file)

_Separazione netta economie: Pi Network (π) interno, Comparatore Universale, Recensioni verificate e antifrode, Piani BASE/VIP/PREMIUM, Identità Pi e KYC, Vetrina PIN commercianti, Market Esterni e prezzi pubblicitari locali._

| # | File Originale nel Workspace | File Identificato in Versione 2.0 | Dimensione (byte) |
|---:|---|---|---:|
| 1 | `src/components/have2want/AdRewardHub.jsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/AdRewardHub_v2.0_2026-12-16.jsx` | 5712 |
| 2 | `src/components/have2want/BusinessSponsorModal.jsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/BusinessSponsorModal_v2.0_2026-12-16.jsx` | 23674 |
| 3 | `src/components/have2want/CommercialPlansModal.tsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/CommercialPlansModal_v2.0_2026-12-16.tsx` | 12337 |
| 4 | `src/components/have2want/ExternalListings.tsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/ExternalListings_v2.0_2026-12-16.tsx` | 3004 |
| 5 | `src/components/have2want/ExternalPlaceDetailModal.tsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/ExternalPlaceDetailModal_v2.0_2026-12-16.tsx` | 8266 |
| 6 | `src/components/have2want/GlobalMarketplaceView.tsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/GlobalMarketplaceView_v2.0_2026-12-16.tsx` | 33691 |
| 7 | `src/components/have2want/MarketplaceOrderModal.tsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/MarketplaceOrderModal_v2.0_2026-12-16.tsx` | 26449 |
| 8 | `src/components/have2want/MerchantDetailModal.tsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/MerchantDetailModal_v2.0_2026-12-16.tsx` | 22019 |
| 9 | `src/components/have2want/PiNetworkHub.jsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/PiNetworkHub_v2.0_2026-12-16.jsx` | 8317 |
| 10 | `src/components/have2want/PioneerRewardsHubModal.tsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/PioneerRewardsHubModal_v2.0_2026-12-16.tsx` | 23826 |
| 11 | `src/components/have2want/ProfileWalletModal.tsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/ProfileWalletModal_v2.0_2026-12-16.tsx` | 29459 |
| 12 | `src/components/have2want/UniversalComparatorPanel.tsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/UniversalComparatorPanel_v2.0_2026-12-16.tsx` | 33269 |
| 13 | `src/components/have2want/VerifiedReviewModal.tsx` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/VerifiedReviewModal_v2.0_2026-12-16.tsx` | 22268 |
| 14 | `src/data/carpoolTrips.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/data/carpoolTrips_v2.0_2026-12-16.ts` | 2239 |
| 15 | `src/data/chatUsers.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/data/chatUsers_v2.0_2026-12-16.ts` | 5202 |
| 16 | `src/data/commercialCharter.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/data/commercialCharter_v2.0_2026-12-16.ts` | 6149 |
| 17 | `src/data/countries.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/data/countries_v2.0_2026-12-16.ts` | 5746 |
| 18 | `src/data/internationalCompliance.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/data/internationalCompliance_v2.0_2026-12-16.ts` | 19678 |
| 19 | `src/data/regions.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/data/regions_v2.0_2026-12-16.ts` | 14523 |
| 20 | `src/data.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/data_v2.0_2026-12-16.ts` | 66087 |
| 21 | `src/lib/commercialPlansService.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/commercialPlansService_v2.0_2026-12-16.ts` | 15423 |
| 22 | `src/lib/communityRewardsService.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/communityRewardsService_v2.0_2026-12-16.ts` | 21220 |
| 23 | `src/lib/countryAdvertisingPricing.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/countryAdvertisingPricing_v2.0_2026-12-16.ts` | 9197 |
| 24 | `src/lib/externalGatewayServices.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/externalGatewayServices_v2.0_2026-12-16.ts` | 28022 |
| 25 | `src/lib/externalMarketplaces.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/externalMarketplaces_v2.0_2026-12-16.ts` | 16329 |
| 26 | `src/lib/forexService.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/forexService_v2.0_2026-12-16.ts` | 4050 |
| 27 | `src/lib/globalProductsCatalog.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/globalProductsCatalog_v2.0_2026-12-16.ts` | 15237 |
| 28 | `src/lib/marketplaceOrdersService.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/marketplaceOrdersService_v2.0_2026-12-16.ts` | 11115 |
| 29 | `src/lib/merchantPinClassifier.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/merchantPinClassifier_v2.0_2026-12-16.ts` | 3681 |
| 30 | `src/lib/piIdentityService.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/piIdentityService_v2.0_2026-12-16.ts` | 8540 |
| 31 | `src/lib/piRealPriceService.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/piRealPriceService_v2.0_2026-12-16.ts` | 6554 |
| 32 | `src/lib/piSdkService.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/piSdkService_v2.0_2026-12-16.ts` | 13421 |
| 33 | `src/lib/solidarityEconomy.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/solidarityEconomy_v2.0_2026-12-16.ts` | 6770 |
| 34 | `src/lib/universalComparator.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/universalComparator_v2.0_2026-12-16.ts` | 52206 |
| 35 | `src/lib/useRewardedAd.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/useRewardedAd_v2.0_2026-12-16.ts` | 2997 |
| 36 | `src/lib/verifiedReviewsService.ts` | `04_ECONOMIA_PI_E_ESTERNI_v2.0_2026-12-16/lib/verifiedReviewsService_v2.0_2026-12-16.ts` | 25351 |

### 05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16 (19 file)

_Backend Express (server.ts), moduli server (Commerciante AI, AI multi-provider gratuita, proxy meteo/geoloc, testnet Pi, DB flat), Cloudflare Worker (worker.ts) e contratto OpenAPI._

| # | File Originale nel Workspace | File Identificato in Versione 2.0 | Dimensione (byte) |
|---:|---|---|---:|
| 1 | `openapi.yaml` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/openapi_v2.0_2026-12-16.yaml` | 28603 |
| 2 | `server/adCreativeStore.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/adCreativeStore_v2.0_2026-12-16.ts` | 6522 |
| 3 | `server/adLedger.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/adLedger_v2.0_2026-12-16.ts` | 13761 |
| 4 | `server/adOrders.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/adOrders_v2.0_2026-12-16.ts` | 11001 |
| 5 | `server/adProviderRegistry.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/adProviderRegistry_v2.0_2026-12-16.ts` | 15626 |
| 6 | `server/adSecurity.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/adSecurity_v2.0_2026-12-16.ts` | 12667 |
| 7 | `server/adService.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/adService_v2.0_2026-12-16.ts` | 21629 |
| 8 | `server/adStore.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/adStore_v2.0_2026-12-16.ts` | 11715 |
| 9 | `server/adTypes.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/adTypes_v2.0_2026-12-16.ts` | 5227 |
| 10 | `server/aiAssist.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/aiAssist_v2.0_2026-12-16.ts` | 19451 |
| 11 | `server/firebaseAuthToken.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/firebaseAuthToken_v2.0_2026-12-16.ts` | 7227 |
| 12 | `server/firestoreWalletSync.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/firestoreWalletSync_v2.0_2026-12-16.ts` | 38850 |
| 13 | `server/idempotencyStore.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/idempotencyStore_v2.0_2026-12-16.ts` | 9879 |
| 14 | `server/merchantAi.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/merchantAi_v2.0_2026-12-16.ts` | 19125 |
| 15 | `server/piA2uService.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/piA2uService_v2.0_2026-12-16.ts` | 19151 |
| 16 | `server/testnetFlatDb.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server/testnetFlatDb_v2.0_2026-12-16.ts` | 9703 |
| 17 | `server.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/server_v2.0_2026-12-16.ts` | 153069 |
| 18 | `worker.ts` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/worker_v2.0_2026-12-16.ts` | 90028 |
| 19 | `wrangler.toml` | `05_BACKEND_SERVER_E_WORKER_v2.0_2026-12-16/wrangler_v2.0_2026-12-16.toml` | 879 |

### 06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16 (24 file)

_Configurazione build/test/Firebase/Firestore, regole sicurezza firestore.rules, connettori Turso/Upstash/Cloudinary, variabili .env.example e script build asset._

| # | File Originale nel Workspace | File Identificato in Versione 2.0 | Dimensione (byte) |
|---:|---|---|---:|
| 1 | `.env.example` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/.env_v2.0_2026-12-16.example` | 2329 |
| 2 | `.gitignore` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/.gitignore_v2.0_2026-12-16` | 114 |
| 3 | `bun.lock` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/bun_v2.0_2026-12-16.lock` | 151752 |
| 4 | `firebase-applet-config.json` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/firebase-applet-config_v2.0_2026-12-16.json` | 557 |
| 5 | `firebase-blueprint.json` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/firebase-blueprint_v2.0_2026-12-16.json` | 30264 |
| 6 | `firestore.rules` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/firestore_v2.0_2026-12-16.rules` | 43880 |
| 7 | `flat_database.json` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/flat_database_v2.0_2026-12-16.json` | 810 |
| 8 | `src/lib/actionFlowAppsConfig.ts` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/lib/actionFlowAppsConfig_v2.0_2026-12-16.ts` | 3143 |
| 9 | `src/lib/apiConfig.ts` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/lib/apiConfig_v2.0_2026-12-16.ts` | 6927 |
| 10 | `src/lib/drive.ts` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/lib/drive_v2.0_2026-12-16.ts` | 1950 |
| 11 | `src/lib/firebase.ts` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/lib/firebase_v2.0_2026-12-16.ts` | 4760 |
| 12 | `src/lib/firestoreService.ts` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/lib/firestoreService_v2.0_2026-12-16.ts` | 37891 |
| 13 | `src/lib/freeServicesConfig.ts` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/lib/freeServicesConfig_v2.0_2026-12-16.ts` | 5678 |
| 14 | `src/lib/listingExpiryConfig.ts` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/lib/listingExpiryConfig_v2.0_2026-12-16.ts` | 2622 |
| 15 | `src/lib/listingOrigin.ts` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/lib/listingOrigin_v2.0_2026-12-16.ts` | 6273 |
| 16 | `src/lib/testnetEngine.ts` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/lib/testnetEngine_v2.0_2026-12-16.ts` | 11111 |
| 17 | `src/lib/turnService.ts` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/lib/turnService_v2.0_2026-12-16.ts` | 2063 |
| 18 | `metadata.json` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/metadata_v2.0_2026-12-16.json` | 355 |
| 19 | `package.json` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/package_v2.0_2026-12-16.json` | 1533 |
| 20 | `scripts/buildArchitecturalGlbs.mjs` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/scripts/buildArchitecturalGlbs_v2.0_2026-12-16.mjs` | 14582 |
| 21 | `scripts/generate_political_svg.cjs` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/scripts/generate_political_svg_v2.0_2026-12-16.cjs` | 6869 |
| 22 | `tsconfig.json` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/tsconfig_v2.0_2026-12-16.json` | 653 |
| 23 | `vite.config.ts` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/vite.config_v2.0_2026-12-16.ts` | 9926 |
| 24 | `vitest.config.ts` | `06_CONFIG_DATABASE_E_REGOLE_v2.0_2026-12-16/vitest.config_v2.0_2026-12-16.ts` | 773 |

### 07_TEST_SUITE_v2.0_2026-12-16 (34 file)

_Suite completa Vitest (32 suite / 309 test superati) di verifica unità, integrazione API, sicurezza Firestore, navigazione ⊥, satelliti 3D, comparatore universale e completamento piattaforma._

| # | File Originale nel Workspace | File Identificato in Versione 2.0 | Dimensione (byte) |
|---:|---|---|---:|
| 1 | `tests/a2u_xdr_and_wallet_sync.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/a2u_xdr_and_wallet_sync.test_v2.0_2026-12-16.ts` | 10295 |
| 2 | `tests/advertising_engine.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/advertising_engine.test_v2.0_2026-12-16.ts` | 25644 |
| 3 | `tests/advertising_orders_security.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/advertising_orders_security.test_v2.0_2026-12-16.ts` | 21049 |
| 4 | `tests/advertising_points_1_2_3_11_14.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/advertising_points_1_2_3_11_14.test_v2.0_2026-12-16.ts` | 10547 |
| 5 | `tests/api_contracts.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/api_contracts.test_v2.0_2026-12-16.ts` | 11400 |
| 6 | `tests/app_render.test.tsx` | `07_TEST_SUITE_v2.0_2026-12-16/app_render.test_v2.0_2026-12-16.tsx` | 2252 |
| 7 | `tests/categories_and_testnet_api.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/categories_and_testnet_api.test_v2.0_2026-12-16.ts` | 3043 |
| 8 | `tests/chat_security.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/chat_security.test_v2.0_2026-12-16.ts` | 3685 |
| 9 | `tests/cloudflare_worker.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/cloudflare_worker.test_v2.0_2026-12-16.ts` | 23289 |
| 10 | `tests/commercial_charter.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/commercial_charter.test_v2.0_2026-12-16.ts` | 3142 |
| 11 | `tests/expiry_and_multinode.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/expiry_and_multinode.test_v2.0_2026-12-16.ts` | 3392 |
| 12 | `tests/firestore_security.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/firestore_security.test_v2.0_2026-12-16.ts` | 10935 |
| 13 | `tests/forex_and_pi_pricing.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/forex_and_pi_pricing.test_v2.0_2026-12-16.ts` | 3383 |
| 14 | `tests/globo3d_political.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/globo3d_political.test_v2.0_2026-12-16.ts` | 13974 |
| 15 | `tests/inverted_t_navigation.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/inverted_t_navigation.test_v2.0_2026-12-16.ts` | 8623 |
| 16 | `tests/km0_tracktrick_merchant_ai.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/km0_tracktrick_merchant_ai.test_v2.0_2026-12-16.ts` | 8211 |
| 17 | `tests/live_webcam.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/live_webcam.test_v2.0_2026-12-16.ts` | 2398 |
| 18 | `tests/marketplace_orders.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/marketplace_orders.test_v2.0_2026-12-16.ts` | 3575 |
| 19 | `tests/merchant_pins_and_channels.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/merchant_pins_and_channels.test_v2.0_2026-12-16.ts` | 3976 |
| 20 | `tests/meteo_navigazione.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/meteo_navigazione.test_v2.0_2026-12-16.ts` | 3908 |
| 21 | `src/components/have2want/__tests__/newModules.test.tsx` | `07_TEST_SUITE_v2.0_2026-12-16/newModules.test_v2.0_2026-12-16.tsx` | 11397 |
| 22 | `tests/pi_sdk_auth_payments.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/pi_sdk_auth_payments.test_v2.0_2026-12-16.ts` | 6094 |
| 23 | `tests/platform_completion.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/platform_completion.test_v2.0_2026-12-16.ts` | 15270 |
| 24 | `tests/rewards_and_listings.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/rewards_and_listings.test_v2.0_2026-12-16.ts` | 5701 |
| 25 | `tests/routing_and_weather.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/routing_and_weather.test_v2.0_2026-12-16.ts` | 8441 |
| 26 | `tests/satellite_and_marine_updates.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/satellite_and_marine_updates.test_v2.0_2026-12-16.ts` | 7925 |
| 27 | `tests/satellite_modular_fleet.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/satellite_modular_fleet.test_v2.0_2026-12-16.ts` | 7358 |
| 28 | `tests/satellite_real_tracking.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/satellite_real_tracking.test_v2.0_2026-12-16.ts` | 9004 |
| 29 | `tests/setup.ts` | `07_TEST_SUITE_v2.0_2026-12-16/setup_v2.0_2026-12-16.ts` | 2843 |
| 30 | `tests/unified_phase_refinements.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/unified_phase_refinements.test_v2.0_2026-12-16.ts` | 7030 |
| 31 | `tests/unified_system_and_radar.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/unified_system_and_radar.test_v2.0_2026-12-16.ts` | 4128 |
| 32 | `tests/universal_comparator.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/universal_comparator.test_v2.0_2026-12-16.ts` | 11888 |
| 33 | `tests/urbano3d_architecture_assets.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/urbano3d_architecture_assets.test_v2.0_2026-12-16.ts` | 5109 |
| 34 | `tests/urbano3d_merchants_nav.test.ts` | `07_TEST_SUITE_v2.0_2026-12-16/urbano3d_merchants_nav.test_v2.0_2026-12-16.ts` | 3157 |

### 08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16 (20 file)

_Asset pubblici statici (modelli GLB 3D, texture globo, validation-key Pi Network, note legali) e documentazione architetturale/paternità._

| # | File Originale nel Workspace | File Identificato in Versione 2.0 | Dimensione (byte) |
|---:|---|---|---:|
| 1 | `CERTIFICATE_OF_AUTHORSHIP.md` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/CERTIFICATE_OF_AUTHORSHIP_v2.0_2026-12-16.md` | 5234 |
| 2 | `HAVE2WANT_MASTER_SPECIFICATION_v1.0.md` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/HAVE2WANT_MASTER_SPECIFICATION_v1.0_v2.0_2026-12-16.md` | 26450 |
| 3 | `public/.well-known/validation-key.txt` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/.well-known/validation-key_v2.0_2026-12-16.txt` | 128 |
| 4 | `public/_headers` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/_headers_v2.0_2026-12-16` | 692 |
| 5 | `public/_redirects` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/_redirects_v2.0_2026-12-16` | 170 |
| 6 | `public/data/world_countries.json` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/data/world_countries_v2.0_2026-12-16.json` | 838726 |
| 7 | `public/models/civic_landmark.glb` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/models/civic_landmark_v2.0_2026-12-16.glb` | 46836 |
| 8 | `public/models/commercial_hub.glb` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/models/commercial_hub_v2.0_2026-12-16.glb` | 27128 |
| 9 | `public/models/merchant_pavilion.glb` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/models/merchant_pavilion_v2.0_2026-12-16.glb` | 24872 |
| 10 | `public/models/nav_vehicle.glb` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/models/nav_vehicle_v2.0_2026-12-16.glb` | 28388 |
| 11 | `public/models/urban_tree.glb` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/models/urban_tree_v2.0_2026-12-16.glb` | 50236 |
| 12 | `public/privacy.html` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/privacy_v2.0_2026-12-16.html` | 4602 |
| 13 | `public/terms.html` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/terms_v2.0_2026-12-16.html` | 9976 |
| 14 | `public/textures/earth_atmos_2048.jpg` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/textures/earth_atmos_2048_v2.0_2026-12-16.jpg` | 512606 |
| 15 | `public/textures/earth_clouds_1024.png` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/textures/earth_clouds_1024_v2.0_2026-12-16.png` | 260222 |
| 16 | `public/textures/earth_night.jpg` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/textures/earth_night_v2.0_2026-12-16.jpg` | 715000 |
| 17 | `public/textures/earth_normal_2048.jpg` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/textures/earth_normal_2048_v2.0_2026-12-16.jpg` | 336774 |
| 18 | `public/textures/earth_political.svg` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/textures/earth_political_v2.0_2026-12-16.svg` | 203849 |
| 19 | `public/textures/earth_specular_2048.jpg` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/textures/earth_specular_2048_v2.0_2026-12-16.jpg` | 223421 |
| 20 | `public/validation-key.txt` | `08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/validation-key_v2.0_2026-12-16.txt` | 128 |
