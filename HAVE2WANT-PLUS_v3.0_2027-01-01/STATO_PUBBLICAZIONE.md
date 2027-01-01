# STATO DEL SISTEMA DI PUBBLICAZIONE — HAVE2WANT PLUS v3.0

**Data aggiornamento:** 2027-01-01
**Versione:** v3.0 (Architettura Local-First per Stato/IP, Pi-Only, Home Globo 3D + Arco 15 pagine, Urbano3D automatico, Negozi PWA + QR SVG)
**Modalità:** Cartella snapshot v3.0 generata in root (`HAVE2WANT-PLUS_v3.0_2027-01-01/`), nessuno zip, tutti i controlli interni ed esterni preservati intatti.

---

## 1. Repository, Pipeline e Verifiche Locali

| Elemento | Stato Reale (2027-01-01) | Prova / Dettaglio |
| --- | --- | --- |
| Build client & server (`npm run build` / `compile_applet`) | VERIFICATO E FUNZIONANTE | `"build": "vite build && esbuild server.ts --bundle --platform=node --format=cjs --packages=external --sourcemap --outfile=dist/server.cjs"`, `"start": "node dist/server.cjs"`. |
| TypeScript check (`npx tsc --noEmit`) | VERIFICATO (`0` errori) | Nessun errore di tipo su tutto il codebase client, server e test. |
| Suite Test (`npx vitest run`) | VERIFICATO (`52/52` suite, `428/428` test) | Tutte le 52 suite passano al 100%, inclusi i test `inverted_t_navigation`, `satellite_and_marine_updates`, `marketplace_phase2_infra`, `ads_readonly_api`, `shop_qr`. |
| ESLint JS/JSX (46 file `.js/.jsx`) | VERIFICATO (`0` errori) | Azzerati tutti i 26 errori `no-unused-vars` (`App.jsx`, `MeteoMapView.jsx`, `Urbano3D.jsx`, `VoiceNoteChat.jsx`). |
| Guardiano codice (`scripts/guard-check.mjs`) | CODICE ATTIVO PULITO (0 bug codice) | Azzerate tutte le vulnerabilità/errori nel codice attivo (`src/main.tsx`, `marketplace_phase2_infra.test.ts`, 35 `fetch` con `try/catch`). Restano non eseguibili in questo container i soli controlli dipendenti dall'ambiente Git/CI/devDeps (`.git/`, `.githooks/pre-push`, `typescript-eslint`, `playwright`, `wiring_package_build`). |
| Pipeline GitHub CI (`.github/workflows/guardrails.yml`) | PRESENTE E PRESERVATA | Inclusa integralmente anche nello snapshot `HAVE2WANT-PLUS_v3.0_2027-01-01/`. |
| Regole Firestore (`firestore.rules`) | PRESENTE E DISTRIBUITA | Configurata per il progetto Firebase collegato; preservata intatta nello snapshot. |
| Directory `.git/` locale | ASSENTE IN CONTAINER | Il container di sviluppo non espone `.git/`; la verifica hook locali (`git config core.hooksPath .githooks`) e diff remoti va eseguita dopo `git init` / `git clone` sul repo GitHub. |
| Directory `.security/` | ASSENTE NEL PROGETTO | Non presente nel workspace corrente (nessun file omesso; documentato con trasparenza). |
| Archivio storico `HAVE2WANT-PLUS_v2.0_2026-12-16/` | PRESERVATO INTATTO IN ROOT | Non modificato nel workspace e volutamente escluso dal nuovo snapshot `v3.0`. |
| Pacchetto di rilascio `HAVE2WANT-PLUS_v3.0_2027-01-01/` | GENERATO E VERIFICATO | Cartella completa (nessuno zip) con codice sorgente, `MANIFEST_v3.0_2027-01-01.sha256`, documenti aggiornati e tutti i controlli di sicurezza e test. |

---

## 2. Configurazione Runtime & Sicurezza

| File / Modulo | Stato | Note |
| --- | --- | --- |
| `metadata.json` & `index.html` | ALLINEATI | Nome, descrizione e metadati OG coerenti. |
| `firebase-applet-config.json` & `firebase-blueprint.json` | PRESENTI | Schema Firestore e configurazione Applet inclusi nello snapshot. |
| `server/shopPublicPage.ts` & `server/shopQr.ts` | ATTIVI E TESTATI | Pagine pubbliche `/negozio/:shopId` con Manifest PWA, Service Worker autonomo, Schema.org `LocalBusiness` JSON-LD e generazione QR SVG/PNG scaricabile. |
| `.env.example` | PRESENTE | Nessun segreto hardcoded; tutte le variabili documentate per configurazione server-side. |

---

## 3. Checklist Post-Import su GitHub

- [ ] Dopo `git clone` / `git init` del pacchetto `HAVE2WANT-PLUS_v3.0_2027-01-01/`, attivare `.githooks/pre-push` e `git config core.hooksPath .githooks` nel repository.
- [ ] Valutare in ambiente CI/dev locale l'installazione delle devDependencies `typescript-eslint` e `playwright` per portare `node scripts/guard-check.mjs` all'esecuzione 100% end-to-end.
- [ ] Configurare i Secrets server (`PRICE_LOCK_HMAC_SECRET`, `PI_API_KEY`, `FIREBASE_SERVICE_ACCOUNT`, `AD_SESSION_SECRET`, `GROQ_API_KEY` / `GEMINI_API_KEY`) esclusivamente nell'ambiente protetto di produzione/staging.
