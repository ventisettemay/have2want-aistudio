# STATO DEL SISTEMA DI PUBBLICAZIONE — HAVE2WANT PLUS

**Data audit:** 2026-12-23
**Modalità:** Sola lettura (nessun push, merge, deploy o modifica pipeline effettuati).

---

## 1. Repository e versione pubblicata

| Elemento | Stato | Prova / Dettaglio |
| --- | --- | --- |
| Identificazione repository originale (`ventisettemay/have2want-plus`) vs copia (`ventisettemay/have2want-aistudio`) | BLOCCATO | Cartella `.git` assente nel workspace (`fatal: not a git repository`). Impossibile determinare da locale quale repository sia collegato, branch ufficiali, commit di riferimento e differenze tra i due repository remoti. |
| Pipeline GitHub / CI (`.github/workflows`) | ASSENTE / BLOCCATO | Cartella `.github/` non presente nel workspace. Impossibile verificare trigger automatici, branch di produzione o protezioni contro deploy non autorizzati. |
| Collegamento Cloudflare Workers Builds | BLOCCATO | Non verificabile dall'interno del container (richiede accesso dashboard Cloudflare / GitHub). |
| Versione effettivamente online (`ais-pre-77usxts3xh2oetsnkh426l-523337524085.europe-west3.run.app`) | BLOCCATO | Restituisce HTTP `200` ma reindirizza al gate di autenticazione `/__cookie_check.html?return_url=...`. Impossibile confrontare il commit online con i file locali. |
| Configurazione build locale (`package.json`) | VERIFICATO E FUNZIONANTE | `"build": "vite build && esbuild server.ts --bundle --platform=node --format=cjs --packages=external --sourcemap --outfile=dist/server.cjs"`, `"build:pages": "vite build"`, `"start": "node dist/server.cjs"`. |
| Archivio locale di backup/copia (`HAVE2WANT-PLUS_v2.0_2026-12-16/`) | VERIFICATO E FUNZIONANTE | 272 file, manifest SHA-256 presente (`MANIFEST_v2.0_2026-12-16.sha256`). Core verificato allineato (`diff -q` senza differenze). |

---

## 2. Configurazione Cloudflare Workers / Pages (`wrangler.toml`, `public/_headers`, `public/_redirects`)

| File / Impostazione | Stato | Osservazione verificata |
| --- | --- | --- |
| `wrangler.toml` (`name = "urbano3d-api"`, `main = "worker.ts"`) | PARZIALMENTE COMPLETATO | **`VITE_PI_SANDBOX = "false"`** (Mainnet attivo di default invece che Testnet `"true"`). **`ALLOWED_ORIGINS = ""`** (CORS non ristretto). **`[[d1_databases]]` commentato** (`DB` non associato ⇒ Price Lock `503` fail-closed e store ads non persistenti sul Worker). |
| `public/_headers` | PARZIALMENTE COMPLETATO | Configura `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `no-store` su `index.html`, CORS `*` su `validation-key.txt` e cache immutabile su `/assets/*`. **Assente `Content-Security-Policy`**. |
| `public/_redirects` | NON FUNZIONANTE | Mappa `/privacy` → `/privacy.html` (`200`), `/terms` → `/terms.html` (`200`), ma **`/specifiche` e `/specifiche_tecniche_progetto` → `/specifiche_tecniche_progetto.html` danno HTTP `404`** (il file non esiste in `public/`). |
| `public/validation-key.txt` e `.well-known/` | VERIFICATO E FUNZIONANTE | `GET /validation-key.txt` risponde HTTP `200`. |
| `public/have2want_security_files.tar.gz` e `.zip` | NON FUNZIONANTE (Rischio sicurezza) | **Entrambi esposti con HTTP `200`** nel web root pubblico: verranno pubblicati in `dist/` ad ogni deploy di Pages/Vite. |
| Parità backend `server.ts` vs `worker.ts` | NON FUNZIONANTE | Oltre 20 route presenti su `server.ts` mancano su `worker.ts` (`metno`, `dwd-radar`, `metalerts`, TomTom, StreetView, Transit, Cloudinary config, orders/providers/audit/export, docs/OpenAPI, `/execute`). Inoltre `GET /api/ads/counter` esiste su `worker.ts` ma manca (`404`) su `server.ts`. |

---

## 3. Controllo deploy accidentali e possibilità di ripristino

- **Controllo push/deploy senza autorizzazione:** `BLOCCATO` (non essendo presenti `.git/` né `.github/` né accesso dashboard Cloudflare, non è possibile certificare se un push sui branch GitHub scateni un deploy automatico).
- **Possibilità di ripristino (rollback):**
  - Locale: `VERIFICATO E FUNZIONANTE` tramite copia `HAVE2WANT-PLUS_v2.0_2026-12-16/` e `MANIFEST_v2.0_2026-12-16.sha256` (solo file locali; backup automatico Firestore/D1/Turso **NON VERIFICATO**).
  - Online (Cloudflare/AI Studio): `BLOCCATO` (richiede accesso console provider).
- **File protetti root:** `flat_database.json` presente, `HAVE2WANT_MASTER_SPECIFICATION_v1.0.md` presente, **`app.ls` ASSENTE**.

---

## 4. Checklist obbligatoria pre-deploy

- [ ] Rimozione `public/have2want_security_files.tar.gz` e `.zip` dal web root pubblico.
- [ ] Riallineamento `VITE_PI_SANDBOX = "true"` in `wrangler.toml` finché Testnet non sarà superata integralmente.
- [ ] Creazione e collegamento file `public/specifiche_tecniche_progetto.html` o correzione di `public/_redirects`.
- [ ] Abilitazione `[[d1_databases]]` (`DB`) + `ALLOWED_ORIGINS` + `AD_SESSION_SECRET` + `PRICE_LOCK_HMAC_SECRET` + `FIREBASE_SERVICE_ACCOUNT_JSON`.
- [ ] Allineamento parità route `worker.ts` ↔ `server.ts`.
- [ ] Verifica manuale su GitHub e dashboard Cloudflare che i deploy automatici siano disabilitati o protetti da approvazione esplicita.
