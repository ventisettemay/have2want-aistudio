# Regole Permanenti di Sviluppo — HAVE2WANT PLUS

- Vietato smontare, nascondere o cancellare componenti o test già funzionanti. Ogni file nuovo va montato nel parent (zero file orfani).
- Lavora su **UN SOLO punto alla volta** di `TODO_STATO_LAVORI.md`. Vietato usare `// TODO` o codice incompleto.
- Prima di dichiarare chiuso un punto, verifica che `npx tsc --noEmit` e `npx vitest run` passino senza errori.
- Chiudi ogni risposta mostrando: file modificato, dove è montato, esito test e checklist aggiornata.
