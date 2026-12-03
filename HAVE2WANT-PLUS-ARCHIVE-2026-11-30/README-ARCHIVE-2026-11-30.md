# HAVE2WANT PLUS — Archivio Storico (2026-11-30)

## Scopo dell'archivio
Questa cartella (`HAVE2WANT-PLUS-ARCHIVE-2026-11-30/`) è la **fotografia storica completa del progetto HAVE2WANT PLUS al 30 novembre 2026**, preparata per il repository di archivio `have2want-archive`.

**Riferimento principale per il recupero delle pagine:**
La versione archiviata qui — caratterizzata dalla barra **HAVE2WANT PLUS**, dai **canali** e dal **Globo 3D** — è il riferimento ufficiale per recuperare pagine, componenti, asset, flussi e configurazioni originali.

---

## Contenuto dell'archivio
Tutti i file e le cartelle sono stati copiati mantenendo esattamente nomi, estensioni, struttura e contenuti originali senza alcuna riscrittura o modifica:

- **Frontend e sorgenti (`src/`):** componenti UI, Globo 3D, mappa, satelliti, contesti, servizi e stili
- **Backend (`server.ts`, `server/`, `worker.ts`):** server Express, servizi Pi/Firebase/Ads, Cloudflare Worker
- **Test (`tests/`):** suite Vitest completa
- **Configurazioni e database (`package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `wrangler.toml`, `metadata.json`, `firebase-blueprint.json`, `firestore.rules`, `firebase-applet-config.json`, `flat_database.json`)**
  - Nota: `firebase-applet-config.json` è stato incluso su esplicita conferma dell'autore in quanto configurazione client pubblica (senza chiavi private Service Account né `client_secret`).
- **Documentazione e specifiche (`HAVE2WANT_MASTER_SPECIFICATION_v1.0.md`, `CERTIFICATE_OF_AUTHORSHIP.md`, `openapi.yaml`, `specifiche_tecniche_progetto.md`, `specifiche_tecniche_progetto.pdf`)**
- **Asset e script (`public/`, `assets/`, `scripts/`, `uploads/`)**
- **File nascosti (`.aistudio/` completa con 57 file, `.env.example`, `.gitignore`, `.runtime-ads.json`, `.runtime-audit.json`, `assets/.aistudio/.gitignore`, `public/.well-known/validation-key.txt`)**

---

## File esclusi
Come richiesto, sono stati esclusi esclusivamente:
- `node_modules/` (directory presente nel progetto operativo, esclusa perché reinstallabile tramite `npm install`)
- `dist/` (directory di build esclusa; inoltre non era presente su disco al momento della creazione dell'archivio)

Non risultano file `.env` privati né chiavi segrete nel progetto operativo (è presente esclusivamente `.env.example` con placeholder vuoti).

---

## File di inventario e integrità aggiunti
- `README-ARCHIVE-2026-11-30.md` — Questo documento descrittivo dell'archivio storico
- `INVENTORY-2026-11-30.txt` — Elenco completo di tutti i 289 file originali copiati (con dimensione in byte e riepilogo)
- `MANIFEST-2026-11-30.sha256` — Checksum SHA-256 di tutti i file dell'archivio (289 file originali + `README-ARCHIVE-2026-11-30.md` + `INVENTORY-2026-11-30.txt` = 291 file verificabili)

### Verifica integrità SHA-256
Dalla root `HAVE2WANT-PLUS-ARCHIVE-2026-11-30/` eseguire:
```bash
sha256sum -c MANIFEST-2026-11-30.sha256
```
