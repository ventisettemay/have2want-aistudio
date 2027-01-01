REGOLA ASSOLUTA DI ESECUZIONE, VERITÀ E INTEGRITÀ:
1. ESEGUI SUBITO: Applica concretamente nei file reali ogni richiesta approvata dall'utente, senza chiacchiere, scuse o giri di parole.
2. ZERO BUGIE O FINTE CONFERME: È vietato dichiarare "fatto", "creato" o "verificato" se il file non è stato realmente scritto o se un test fallisce. Riporta sempre e solo la realtà esatta dei file e degli errori.
3. PROTEZIONE TOTALE DEL PROGETTO: Vietato cancellare, sovrascrivere, nascondere o disattivare file, funzioni, componenti, listini o test esistenti senza autorizzazione esplicita. Non toccare mai la cartella di archivio/backup.
4. VERIFICA OBBLIGATORIA: Prima di chiudere qualsiasi intervento, verifica realmente che `npx tsc --noEmit` e `npx vitest run` passino con zero errori e mostra i file reali modificati.

REGOLA OBBLIGATORIA E ASSOLUTA: Prima di qualsiasi azione devi leggere e rispettare rigorosamente PROJECT_GUARDRAILS.md. Non toccare mai la cartella HAVE2WANT-PLUS_v2.0_2026-12-16/. Non cancellare file, componenti, funzioni, ID o test senza autorizzazione esplicita.

# Regole Permanenti di Sviluppo — HAVE2WANT PLUS

- Vietato smontare, nascondere o cancellare componenti o test già funzionanti. Ogni file nuovo va montato nel parent (zero file orfani).
- Lavora su **UN SOLO punto alla volta** di `TODO_STATO_LAVORI.md`. Vietato usare `// TODO` o codice incompleto.
- Prima di dichiarare chiuso un punto, verifica che `npx tsc --noEmit` e `npx vitest run` passino senza errori.
- Chiudi ogni risposta mostrando: file modificato, dove è montato, esito test e checklist aggiornata.

## ARCHITETTURA GLOBALE LOCAL-FIRST (VINCOLO PERMANENTE E NON ALTERABILE)

- Ogni sezione dell'applicazione ragiona per Stato / zona rilevata dall'IP (`ipGeoService.ts`) o selezionata dall'utente (`selectedCountry`).
- È vietato mescolare contenuti, video, musica, annunci, negozi, pubblicità o portali di Stati/continenti diversi nella vista predefinita dell'utente (Italia → solo Italia, India → solo India, USA → solo USA; la vista "Mondo" si attiva solo su scelta esplicita dell'utente).
- La regola è applicata centralmente da `App.jsx` / `MapView3DContainer.jsx` su Globo 3D, Marketplace, Filiera Km0, Vetrina Annunci, DefiancePulse, Pubblicità e Tariffe, Market Esterni, Track & Trick, Chat locale e Soccorso.
- Ogni correzione va verificata nel suo comportamento reale completo (tipi, build e test automatici) prima di dichiararla chiusa.


## ARCHITETTURA GLOBALE LOCAL-FIRST (VINCOLO PERMANENTE E NON ALTERABILE)

- Ogni sezione dell'applicazione ragiona per Stato / zona rilevata dall'IP (`ipGeoService.ts`) o selezionata dall'utente (`selectedCountry`).
- È vietato mescolare contenuti, video, musica, annunci, negozi, pubblicità o portali di Stati/continenti diversi nella vista predefinita dell'utente (Italia → solo Italia, India → solo India, USA → solo USA; la vista "Mondo" si attiva solo su scelta esplicita dell'utente).
- La regola è applicata centralmente da `App.jsx` / `MapView3DContainer.jsx` su Globo 3D, Marketplace, Filiera Km0, Vetrina Annunci, DefiancePulse, Pubblicità e Tariffe, Market Esterni, Track & Trick, Chat locale e Soccorso.
- Ogni correzione va verificata nel suo comportamento reale completo (tipi, build e test automatici) prima di dichiararla chiusa.

