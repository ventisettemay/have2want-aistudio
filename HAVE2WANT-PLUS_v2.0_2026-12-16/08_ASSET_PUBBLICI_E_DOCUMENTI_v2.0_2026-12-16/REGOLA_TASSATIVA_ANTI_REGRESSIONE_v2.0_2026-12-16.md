# REGOLA TASSATIVA ANTI-REGRESSIONE E INTEGRITÀ FUNZIONALE — HAVE2WANT PLUS

- **Progetto:** `HAVE2WANT PLUS`
- **Cartella Canonica Versionata:** `HAVE2WANT-PLUS_v2.0_2026-12-16/` (`01_` – `08_`)
- **Stato della Regola:** **OBBLIGATORIA E NON DEROGABILE IN NESSUNA FASE** (sviluppo, refactoring, pulizia errori TypeScript/ESLint/Vite, test, deploy).

---

## 1. Divieto Assoluto di Eliminare o Svuotare Funzioni per "Pulire Errori"

Durante qualsiasi intervento di correzione errori, build check (`tsc --noEmit`, `vite build`, `vitest`) o ottimizzazione:

1. **È SEVERAMENTE VIETATO cancellare, commentare, disattivare o rimpiazzare con placeholder funzioni, componenti, rotte API, modali o flussi di navigazione esistenti per far scomparire un errore o un avviso.**
2. **È SEVERAMENTE VIETATO mettere "pezze" superficiali** che nascondono il sintomo (es. sopprimere tipi con `any` ingiustificati, spegnere controlli, rimuovere componenti invece di allineare le props o i contratti).
3. Ogni anomalia deve essere **diagnosticata alla causa reale** e corretta ripristinando la piena coerenza tecnica tra chiamante, contratto TypeScript/API, stato runtime e UI.

---

## 2. Perimetro Funzionale Intoccabile (Zero Regressioni Ammesse)

Ogni aggiornamento deve mantenere **integralmente funzionanti** e sincronizzati almeno tutti i seguenti pilastri della piattaforma `HAVE2WANT PLUS`:

1. **Navigazione a T Rovesciata (`⊥`) — 4 Livelli Verticali × 13 Pagine Orizzontali**:
   - Livelli verticali HOME: `0: Globo 3D`, `1: Geopolitico`, `2: Mappa 3D (Urbano3D)`, `3: Meteo Live`.
   - 13 Pagine orizzontali: `0: Soccorso`, `1: Profilo & Wallet`, `2: Pubblicità`, `3: Vetrina PIN`, `4: DefiancePulse`, `5: Chat`, `6: HOME`, `7: Marketplace`, `8: Km0`, `9: Prodotti del Mondo`, `10: Market Esterni`, `11: Track & Trick`, `12: ActionFlow Hub`.
   - **Coerenza barra superiore & UI HOME**: niente barra rotante superiore né duplicazione dei bottoni Track & Trick; l'accesso a Track & Trick resta integrato nello swipe orizzontale (pagina `8`) e nel satellite `TRACKTRICK_SAT`.
2. **13 Satelliti Orbitali Ufficiali (`CONFIRMED_SATELLITES`)**:
   - Tutti e 13 i satelliti devono restare allineati 1-a-1 con le relative destinazioni dell'architettura (`MAP_SAT`, `METEO_SAT`, `KM0_SAT`, `GLOBAL_MARKET_SAT`, `WORLD_PRODUCTS_SAT`, `TRACKTRICK_SAT`, `PI_CHAT_SAT`, `SOCCORSO_SAT`, `DEFIANCE_PULSE_SAT`, `ACTIONFLOW_SAT`, `EXTERNAL_MARKET_SAT`, `CREATOR_ADS_SAT`, `PUBLISH_STORE_SAT`).
3. **Globo 3D, Meteo Live e Urbano3D — Separazione dei Layer**:
   - Sul **Globo 3D HOME neutro** (`activeChannel === null`) NON devono comparire né risultare cliccabili PIN commerciali di attività; i PIN commercianti (`3` livelli / `MerchantDetailModal`) restano attivi sui canali commerciali dedicati (`PUBLISH_STORE`, `CREATOR_ADS`, `BUSINESS_ADS`), in Vetrina PIN e in Urbano3D.
   - In **Meteo Live** (`verticalLevel === 3` / `MeteoMapView`) non devono apparire PIN di attività commerciali sponsorizzate né il dock satelliti sovrapposto alla mappa meteorologica.
   - Il **Tutor (`AppTutorModal`)** resta integro e accessibile su richiesta volontaria (Interruttori Rapidi / menu), mentre la pillola automatica `AutoTutorPill` resta disattiva di default (`false`) e non si sovrappone mai a Globo 3D e Meteo.
4. **Track & Trick, Comparatore Universale & Trasparenza Commercianti**:
   - Il modulo `TrackTrickPage` e `UniversalComparatorPanel` valutano i commercianti che rispettano i requisiti (canale `COMMERCIANTE`) in forma **informativa, neutrale e verificata in trasparenza** (mai sponsorizzazione forzata né penalizzazione arbitraria), collegati ai rispettivi PIN.
5. **Economia Pi (`π`), Testnet & Listini Pubblicitari Internazionali**:
   - Rigorosa separazione tra circuito interno **Pi Network (`π`)** e canali esterni; nessun prezzo demo non richiesto (come `0.2 π`) sui banner pubblicitari passivi (`DisappearingAdBanner`).
   - Quote pubblicitarie internazionali reali in valuta locale con conversione live CoinGecko/Frankfurter e sconto commerciale `-50%` coerente fra frontend (`countryAdvertisingPricing`, `piRealPriceService`) e backend (`server/pricing/*`, `/api/pricing/quote`, Price Lock).
6. **Sicurezza, Punto d'Incontro, Recensioni Verificate & Dati**:
   - Protezioni fail-closed su pagamenti, Price Lock, idempotenza A2U, header di sicurezza (`server/securityHeaders.ts`), URL safety (`src/lib/urlSafety.ts`), e regole Firestore.

---

## 3. Protocollo Operativo Obbligatorio ad Ogni Intervento

1. **Destinazione Unica & Sincronizzazione Archivio**: ogni modifica applicata ai sorgenti live (`src/`, `server/`, `tests/`, configurazioni) deve essere immediatamente rispecchiata dentro `HAVE2WANT-PLUS_v2.0_2026-12-16/` (`01_`–`08_`) con il suffisso `_v2.0_2026-12-16`, aggiornando indice (`00_INDICE_COMPLETO_E_ARCHITETTURA_v2.0_2026-12-16.md`) e impronte SHA-256 (`MANIFEST_v2.0_2026-12-16.sha256`).
2. **Protezione File di Sistema Root**: NON modificare né eliminare `/flat_database.json` e `/HAVE2WANT_MASTER_SPECIFICATION_v1.0.md`.
3. **Verifica Completa Obbligatoria Prima di Concludere**:
   - `npx tsc --noEmit` (lint TypeScript): **0 errori**.
   - `npx vitest run`: **100% suite e test superati senza regressioni**.
   - `npm run build`: **compilazione pulita completa**.
   - Riavvio / verifica server attivo su porta `3000` (Preview funzionante).
