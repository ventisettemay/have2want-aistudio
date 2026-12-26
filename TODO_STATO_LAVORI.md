# TODO — Stato Lavori HAVE2WANT PLUS

Lavora su **UN SOLO punto alla volta**. Prima di segnare un punto come completato (`[x]`), verificare `npx tsc --noEmit` e `npx vitest run`.

- [x] 1. Chiudere i 13 satelliti (`TRACKTRICK_SAT` logico `noradId: null` + `WORLD_PRODUCTS_SAT`, allineamento numero 13 ovunque).
- [x] 2. Rimontare `OrbitalSatellitesHub` in `MapView3DContainer`.
- [x] 3. Togliere i nomi reali dei satelliti dall'ispettore e dai servizi UI (solo metadato interno CelerTrak).
- [x] 4. Ripristinare i 3 test UI del comparatore su `TrackTrickPage` ed eliminare `universalComparatorLegacy.ts`.
- [x] 5. Allineare `urlSafety.ts`, archivio v2.0, `MANIFEST` e indice.
- [x] 6. Aggiornare `VetrinaKmZero` (ardesia `#232A38`, vetro satinato, mosaico asimmetrico "su e giù", macro-categorie Agricolo & Ittico + Promo + Profili Produttori, zero prezzi).
- [x] 7. Aggiornare `ProductShowcase` — Specialità del Mondo (stesso design ardesia, prodotti tipici dal mondo + Promo, zero prezzi).
- [x] 8. Creare vetrine asimmetriche e pagine interne per Market Usato (toni caldi) e Market Nuovo (toni tech), zero prezzi in vetrina.
- [x] 9. Creare pagina Nuovo Annuncio // Bacheca Market (caricamento foto + tasto Crea Grafica AI + scelta vetrina).
- [x] 10. Creare AI Studio Unificato (`Video & Eventi` + `Audio & Voce AI` con 4 comandi: `+ Carica Video`, `Aggiungi Brano`, `Voce / Spot AI`, `Testi & Evento` + switch Interno/Esterno) e `SpotPreviewModal` (3 slider + Pubblica/Scarica).
- [x] 11. Corrette orbite e satelliti in `Globo3D.jsx`: inquadratura iniziale calibrata sul raggio massimo delle 13 orbite (`1.88x`), stelle spostate oltre la camera, linee orbitali chiuse con `THREE.Line` + `frustumCulled = false` + `NormalBlending` + protezione da errori/NaN per singolo satellite, `autoRotate` legato a `isRotatingRef`.
- [x] 12. Rimosso il bug critico in `MapView3DContainer.jsx` (`handleIsolateSatelliteOnGlobe` spegneva in modo permanente gli altri 12 satelliti in `localStorage`) e aggiornata chiave `STORAGE_KEY` a `v5` in `satelliteModularEngine.ts` per ripristinare subito tutti i 13 satelliti sui browser già colpiti.
- [x] 13. Correzioni visive dagli screenshot mobile: tolto il riflesso solare bianco centrale sul Globo 3D, schiariti lato notturno e globo Geopolitico (`emissiveMap`), ingranditi i badge satellitari, spostato `inverted-t-vertical-rail` sotto la barra città in `Mappa 3D`, ridotti i marker a zoom globale in `Urbano3D`, spostato `<Toaster>` compatto in basso sopra la barra navigazione.
- [x] 14. Uniformate le dimensioni del globo tra Home, Geopolitico, Mappa 3D e Meteo (`orbitMultiplier` 1.19–1.56, `altitudeKmToGlobeRadius` calibrato, centro `[12, 24]` e zoom `minDim/242` in `Urbano3D`/`MeteoMapView`), spostato `inverted-t-vertical-rail` a `top-24` anche in Meteo + riga top unica anti-sovrapposizione, schiariti Globo 3D (oceani/terre + fill lato notturno) e Geopolitico (`MeshBasicMaterial` + oceano blu zaffiro luminoso).
