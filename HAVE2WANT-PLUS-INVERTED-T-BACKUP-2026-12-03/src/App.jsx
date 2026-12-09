import React, { useState, useEffect, useMemo, useRef } from 'react';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import { Toaster, toast } from 'sonner';
import MapView3DContainer from '@/components/have2want/MapView3DContainer';
import StrettaDiMano from '@/components/have2want/StrettaDiMano';
import { HomeFeedView } from '@/components/HomeFeedView';
import { ClassicEssentialView } from '@/components/have2want/ClassicEssentialView';
import { CreateListingModal } from '@/components/CreateListingModal';
import { CertifiedMeetingPointsModal } from '@/components/CertifiedMeetingPointsModal';
import { DiscreetAIAssistant } from '@/components/DiscreetAIAssistant';
import { SalvavatuttoArchive } from '@/components/SalvavatuttoArchive';
import { DriveExporter } from '@/components/DriveExporter';
import { LegalWelcomeShield } from '@/components/LegalWelcomeShield';
import { AuthorshipCertificateModal } from '@/components/AuthorshipCertificateModal';
import { PiVerificationModal } from '@/components/PiVerificationModal';
import WorldEmergencyModal from '@/components/have2want/WorldEmergencyModal';
import GlobalCarpoolModal from '@/components/have2want/GlobalCarpoolModal';
import AppTutorModal from '@/components/have2want/AppTutorModal';
import InterruttoriRapidiModal from '@/components/have2want/InterruttoriRapidiModal';
import AutoTutorPill from '@/components/have2want/AutoTutorPill';
import ProfileWalletModal from '@/components/have2want/ProfileWalletModal';
import {
  HOME_HORIZONTAL_INDEX,
  clampHorizontalIndex,
  clampVerticalLevel,
} from '@/lib/invertedTNavigation';
import { DedicatedCategoryPage } from '@/components/DedicatedCategoryPage';
import { CountrySelectorModal } from '@/components/CountrySelectorModal';
import { COUNTRIES, getCountryForListing } from '@/data/countries';
import {
  findCountryByNameOrCode,
  WORLD_COUNTRIES,
  isValidCoord,
  searchAnyWorldPlace,
} from '@/lib/worldAtlas';
import {
  calculateMunicipalityCentroid,
  applyGeoPrivacy,
  haversineDistanceKm,
  passesModerationFilter,
  isWithinProximityPreference,
  filterVisibleListings,
} from '@/lib/geoPrivacy';
import { INITIAL_LISTINGS, SALVAVATUTTO_GUIDES } from '@/data';
import { REAL_CATEGORIES_MATRIX } from '@/categories';
import { getMarketplaces } from '@/lib/externalMarketplaces';
import {
  subscribeToCloudListings,
  publishListingToCloud,
  subscribeToCloudGuides,
  saveGuideToCloud,
  upvoteGuideInCloud,
  submitAbuseReportToCloud,
} from '@/lib/firestoreService';

export {
  calculateMunicipalityCentroid,
  applyGeoPrivacy,
  haversineDistanceKm,
  passesModerationFilter,
  isWithinProximityPreference,
  filterVisibleListings,
};
import {
  Globe,
  LayoutGrid,
  Plus,
  Sparkles,
  ShieldCheck,
  CloudUpload,
  Scale,
  X,
  Lock,
  Eye,
  Compass,
  MapPin,
  SlidersHorizontal,
  ChevronDown,
  Award,
  Search,
  Car,
  Wrench,
  Zap,
  ExternalLink,
  Menu,
  GraduationCap,
} from 'lucide-react';

// Le funzioni geoPrivacy e Visibility Manager sono centralizzate e re-esportate da @/lib/geoPrivacy.

const MASTER_SPEC_DOCUMENT = `# HAVE2WANT PLUS — MANIFESTO & SPECIFICHE TECNICHE COMPLETE
Denominazione Ufficiale: HAVE2WANT PLUS
Ideatore e Paternità: brandoriginalword@gmail.com
Slogan Identitario: "Molto di più di una bacheca: L'Ecosistema P2P Territoriale & Pi Network"
Flusso Fondamentale: WHAT YOU HAVE → WHAT YOU WANT

## IL MANIFESTO: PERCHÉ PLUS? (I 5 PILASTRI FONDAMENTALI)
1. NON UNA BACHECA, MA IL TUO TERRITORIO 3D
   Non una lista fredda di annunci: vedi il tuo quartiere, la tua città e il mondo in 3D con ciò che accade realmente intorno a te (Globo astronomico, Urbano 3D, botteghe locali).

2. RECIPROCITÀ UMANA INTEGRALE (Cosa Ho ➔ Cosa Cerco)
   Non solo compravendita: scambio diretto di beni inutilizzati, attrezzi, libri, competenze artigiane, passaggi in auto (carpooling) e tempo condiviso.

3. ZERO BANCHE & ECONOMIA PI NETWORK (π)
   Libertà totale da commissioni parassitarie e costi di transazione tradizionali: scambi P2P diretti a costo zero o valorizzati tramite la criptovaluta sociale Pi Network.

4. ARCHIVIO SALVAVATUTTO & MEMORIA COLLETTIVA
   Rigenerare anziché gettare. Guide pratiche comunitarie di autoproduzione, riparazione, ecologia applicata e conservazione dei saperi artigiani locali.

5. SICUREZZA REALE & GEOPRIVACY ASSOLUTA
   Nessun indirizzo privato esposto (sfocatura centroide protetta ~2.5km). Punti d'incontro pubblici certificati, firma della Stretta di Mano e codice PIN a 4 cifre per la massima serenità.

---
Specifiche Moduli di Sicurezza e Privacy:
- geoPrivacy: Posizionamento su centroide comunale (~2.5km) in Modalità Discreta.
- Visibility Manager: Filtro moderazione integrato + preferenze di vicinanza (Near You / Community / Everywhere).
- Stretta di Mano: Accordo sicuro e riservato con protocollo crittografico, PIN e conferma dal vivo.`;

/* =========================================================================
   COMPONENTE PRINCIPALE DI APPLICAZIONE (HAVE2WANT PLUS)
   ========================================================================= */
function Have2WantPlusMain() {
  const { user, updateUser } = useAuth();

  // 1. STATO CATEGORIE & ESIGENZE UTENTE (Filtri distinti per richiesta: VENDO, SCAMBIO, CERCO, TRASFERTE, SERVIZI, LIBRI)
  const [activeFilter, setActiveFilter] = useState(null); // null = "La bacheca e la mappa sono pulite"
  const [searchQuery, setSearchQuery] = useState(''); // Ricerca per esigenza o città

  // 2. MODULO PRIVACY GEOGRAFICA: Modalità Discreta attiva di default
  const [isDiscreetMode, setIsDiscreetMode] = useState(true);

  // 3. PREFERENZE DI VICINANZA: 'NEAR_YOU' | 'COMMUNITY' | 'EVERYWHERE'
  const [proximityPreference, setProximityPreference] = useState('EVERYWHERE');
  const [showFilterMenu, setShowFilterMenu] = useState(false);

  // 4. SELETTORE VISTA: 'GLOBO' | 'URBANO_3D' | 'BACHECA'
  const [viewMode, setViewMode] = useState(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const v = (params.get('view') || params.get('tab') || '').toLowerCase();
      if (v === 'bacheca' || v === 'home' || window.location.hash === '#home' || window.location.hash === '#bacheca') {
        return 'BACHECA';
      }
    }
    return 'GLOBO';
  });
  const [resetWorldCount, setResetWorldCount] = useState(0);

  // CATEGORIA SELEZIONATA DAL MENU A TENDINA & PAGINA DEDICATA
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [showCategoryDropdown, setShowCategoryDropdown] = useState(false);
  const [selectedDedicatedCategory, setSelectedDedicatedCategory] = useState(null);

  // INTERFACE DUAL MODE: "Vista 3D" (Cinematografica, Globo e Volumi) vs "Vista Classica" (Testi grandi, alto contrasto, semplificata)
  const [isClassicMode, setIsClassicMode] = useState(false);

  // Dataset Annunci e Guide
  const [listings, setListings] = useState(INITIAL_LISTINGS);
  const [guides, setGuides] = useState(() => {
    try {
      const savedMap = typeof localStorage !== 'undefined'
        ? JSON.parse(localStorage.getItem('h2w_salvavatutto_upvotes_v1') || '{}')
        : {};
      return SALVAVATUTTO_GUIDES.map((g) =>
        typeof savedMap[g.id] === 'number' && savedMap[g.id] > (g.upvotes || 0)
          ? { ...g, upvotes: savedMap[g.id] }
          : g
      );
    } catch {
      return SALVAVATUTTO_GUIDES;
    }
  });

  // Sincronizzazione in tempo reale con Firebase Firestore Cloud Database
  useEffect(() => {
    const unsubscribeListings = subscribeToCloudListings((cloudListings) => {
      if (cloudListings && cloudListings.length > 0) {
        setListings((prev) => {
          const cloudIds = new Set(cloudListings.map((c) => c.id));
          const localRemaining = prev.filter((p) => !cloudIds.has(p.id));
          return [...cloudListings, ...localRemaining];
        });
      }
    });
    const unsubscribeGuides = subscribeToCloudGuides((cloudGuides) => {
      if (cloudGuides && cloudGuides.length > 0) {
        const normalizedCloud = cloudGuides.map((g) => ({
          id: g.id,
          title: g.title || 'Guida Comunitaria',
          category: g.category || 'Autonomia & Alimentazione',
          summary: g.summary || g.content || '',
          steps: Array.isArray(g.steps) && g.steps.length > 0 ? g.steps : [g.content || g.summary || ''],
          author: g.author || g.authorName || 'Autore Comunità',
          upvotes: typeof g.upvotes === 'number' ? g.upvotes : 1,
          readTimeMin: typeof g.readTimeMin === 'number' ? g.readTimeMin : 3,
          lastUpdated: g.lastUpdated || 'Cloud Sync',
          tags: Array.isArray(g.tags) ? g.tags : [],
          isEssential: Boolean(g.isEssential),
        }));
        setGuides((prev) => {
          const cloudIds = new Set(normalizedCloud.map((c) => c.id));
          const localRemaining = prev.filter((p) => !cloudIds.has(p.id));
          return [...normalizedCloud, ...localRemaining];
        });
      }
    });
    return () => {
      unsubscribeListings();
      unsubscribeGuides();
    };
  }, []);

  // Conteggio annunci per ogni categoria (per la Barra Rotante)
  const listingsCountsByCategory = useMemo(() => {
    const counts = {};
    listings.forEach((item) => {
      const cat = item.category || item.category_key;
      if (cat) counts[cat] = (counts[cat] || 0) + 1;
    });
    return counts;
  }, [listings]);

  // 5. 3. LOGICA "STRETTA DI MANO" (Transaction Flow Modal)
  const [selectedHandshakeListing, setSelectedHandshakeListing] = useState(null);

  // Modali secondarie
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showAIAssistant, setShowAIAssistant] = useState(false);
  const [showMeetingPoints, setShowMeetingPoints] = useState(false);
  const [showGuides, setShowGuides] = useState(false);
  const [showDriveExport, setShowDriveExport] = useState(false);
  const [showLegalShield, setShowLegalShield] = useState(false);
  const [showProfileWalletModal, setShowProfileWalletModal] = useState(false);
  const [profileModalInitialTab, setProfileModalInitialTab] = useState('PROFILO');
  const [savedUserCity, setSavedUserCity] = useState(() => {
    try {
      return localStorage.getItem('have2want_user_city') || '';
    } catch {
      return '';
    }
  });
  const [showAuthorshipModal, setShowAuthorshipModal] = useState(false);
  const [showEmergencyModal, setShowEmergencyModal] = useState(false);
  const [showCarpoolModal, setShowCarpoolModal] = useState(false);
  const [activeSatelliteChannel, setActiveSatelliteChannel] = useState(null);
  const [focusedSatelliteId, setFocusedSatelliteId] = useState(null);
  const [focusSatelliteTrigger, setFocusSatelliteTrigger] = useState(0);
  const [showPiVerification, setShowPiVerification] = useState(false);

  // HAVE2WANT PLUS — Stato navigazione T rovesciata (11 pagine orizzontali con HOME=5, 4 livelli verticali 0..3)
  const [horizontalIndex, setHorizontalIndex] = useState(HOME_HORIZONTAL_INDEX);
  const [verticalLevel, setVerticalLevel] = useState(0);
  const [showSearchBarPanel, setShowSearchBarPanel] = useState(false);
  const [showToolsMenu, setShowToolsMenu] = useState(false);

  const handleHorizontalIndexChange = (nextIdx) => {
    setHorizontalIndex(clampHorizontalIndex(nextIdx));
  };

  const handleVerticalLevelChange = (nextLvl) => {
    setVerticalLevel(clampVerticalLevel(nextLvl));
  };

  const pioneerUser = {
    name: user?.name || "Utente Have2Want",
    username: user?.username || "@utente_locale",
    avatar: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80",
    piBalance: typeof user?.credit_balance === 'number' ? user.credit_balance : 12.5,
    reputation: typeof user?.trust_rating === 'number' ? user.trust_rating : 4.9,
    city: user?.city || "Territorio Globale",
    verifiedKYC: true,
  };

  // Gestione toggle filtri ed esigenze utente (VENDO, SCAMBIO, CERCO, TRASFERTE, SERVIZI, LIBRI)
  const handleFilterClick = (filterName) => {
    if (activeFilter === filterName) {
      setActiveFilter(null);
      toast.info('🌍 Filtro rimosso: Mostro tutti gli annunci');
    } else {
      setActiveFilter(filterName);
      if (filterName === 'VENDO') toast.success('🟢 Filtro attivo: Annunci e oggetti disponibili');
      else if (filterName === 'SCAMBIO' || filterName === 'BARATTO') toast.success('🟡 Filtro attivo: Baratto e scambi diretti');
      else if (filterName === 'CERCO') toast.success('🔵 Filtro attivo: Richieste di cose cercate');
      else if (filterName === 'TRASFERTE') toast.success('🚗 Filtro attivo: Passaggi auto e viaggi condivisi');
      else if (filterName === 'SERVIZI') toast.success('🛠️ Filtro attivo: Servizi, manodopera e riparazioni');
      else if (filterName === 'LIBRI') toast.success('🎓 Filtro attivo: Libri e testi scolastici');
    }
  };

  // 3 SCHEDE CHIAVE (VENDO, SCAMBIO, CERCO) basate sulla ricerca e sulla categoria
  const { matchedListings, vendoCount, scambioCount, cercoCount } = useMemo(() => {
    let pool = listings;

    // Filtro per categoria se selezionata
    if (selectedCategory && selectedCategory !== 'ALL') {
      pool = pool.filter((item) => {
        const catKey = item.category_key || item.category || '';
        return catKey === selectedCategory;
      });
    }

    // Filtro per ricerca testuale se inserita
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      pool = pool.filter((item) => {
        const title = (item.title || '').toLowerCase();
        const desc = (item.description || '').toLowerCase();
        const city = (item.city || item.location_name || '').toLowerCase();
        const category = (item.category || item.category_label || '').toLowerCase();
        const tags = Array.isArray(item.tags) ? item.tags.join(' ').toLowerCase() : '';
        return title.includes(q) || desc.includes(q) || city.includes(q) || category.includes(q) || tags.includes(q);
      });
    }

    const vendo = pool.filter((item) => item.action_type === 'vendo' || item.intent === 'VENDO');
    const scambio = pool.filter((item) =>
      item.action_type === 'baratto_scambio' ||
      item.intent === 'BARATTO_SCAMBIO' ||
      item.action_type === 'scambio' ||
      item.action_type === 'baratto'
    );
    const cerco = pool.filter((item) => item.action_type === 'cerco' || item.intent === 'ACQUISTO_CERCO' || item.intent === 'CERCO');

    return {
      matchedListings: pool,
      vendoCount: vendo.length,
      scambioCount: scambio.length,
      cercoCount: cerco.length,
    };
  }, [listings, selectedCategory, searchQuery]);

  // Integrazione pubblicazione trasferte da utente: crea l'annuncio sulla bacheca/mappa (risoluzione globale senza fallback a Roma o 0,0)
  const handlePublishTripToListing = async (trip) => {
    const originRaw = (trip.originCity || '').trim();
    const originLower = originRaw.toLowerCase();
    let resolvedLat;
    let resolvedLng;
    let resolvedCountryCode;

    // 1. Cerca prima tra stati, capitali e regioni in WORLD_COUNTRIES
    const directCountry = originRaw ? findCountryByNameOrCode(originRaw) : null;
    if (directCountry) {
      resolvedCountryCode = directCountry.code;
      if (isValidCoord(directCountry.lat, directCountry.lng)) {
        resolvedLat = directCountry.lat;
        resolvedLng = directCountry.lng;
      }
    }

    if (originLower) {
      for (const c of WORLD_COUNTRIES) {
        if (c.capital && c.capital.toLowerCase() === originLower && isValidCoord(c.lat, c.lng)) {
          resolvedLat = c.lat;
          resolvedLng = c.lng;
          resolvedCountryCode = c.code;
          break;
        }
        const reg = c.regions?.find(
          (r) =>
            r.name.toLowerCase() === originLower ||
            (r.capital && r.capital.toLowerCase() === originLower)
        );
        if (reg && isValidCoord(reg.lat, reg.lng)) {
          resolvedLat = reg.lat;
          resolvedLng = reg.lng;
          resolvedCountryCode = c.code;
          break;
        }
      }
    }

    // 2. Geocodifica mondiale per città specifiche (qualsiasi città del mondo)
    if (!isValidCoord(resolvedLat, resolvedLng) && originRaw.length >= 2) {
      try {
        const hits = await searchAnyWorldPlace(originRaw);
        const validHit = hits.find((h) => isValidCoord(h.lat, h.lng));
        if (validHit) {
          resolvedLat = validHit.lat;
          resolvedLng = validHit.lng;
          resolvedCountryCode = resolvedCountryCode || validHit.countryCode;
        }
      } catch {
        // Ignora errore rete geocodifica
      }
    }

    // 3. Eventuale fallback sul Paese esplicitamente selezionato dall'utente (se valido)
    if (!isValidCoord(resolvedLat, resolvedLng) && isValidCoord(selectedCountry?.lat, selectedCountry?.lng)) {
      resolvedLat = selectedCountry.lat;
      resolvedLng = selectedCountry.lng;
      resolvedCountryCode = resolvedCountryCode || selectedCountry.id?.toUpperCase();
    }

    const newListing = {
      id: `carpool-${Date.now()}`,
      title: `Trasferta ${trip.originCity} ➔ ${trip.destinationCity}`,
      description: `${trip.notes} • Partenza: ${trip.departureDate} ore ${trip.departureTime} • Posti liberi: ${trip.availableSeats} • Accordo: ${trip.suggestedPiContribution}`,
      category: 'auto_moto_veicoli',
      subcategory: 'trasferte_passaggi_carpool',
      intent: 'OFFRO_SERVIZIO',
      action_type: 'vendo',
      ...(isValidCoord(resolvedLat, resolvedLng) ? { lat: resolvedLat, lng: resolvedLng } : {}),
      ...(resolvedCountryCode ? { countryCode: resolvedCountryCode } : {}),
      city: trip.originCity,
      locationArea: `${trip.originCity} ➔ ${trip.destinationCity}`,
      price: 0,
      tags: ['trasferte', 'carpool', 'passaggi', trip.originCity.toLowerCase(), trip.destinationCity.toLowerCase()],
      author: {
        id: 'usr-pioneer',
        name: trip.driverName || 'Pioniere Conducente',
        trustRating: trip.driverRating || 5.0,
        city: trip.originCity,
      },
      created_at: new Date().toISOString(),
    };

    setListings((prev) => [newListing, ...prev]);
    try {
      await publishListingToCloud(newListing);
    } catch (err) {
      console.warn('Carpool cloud sync warning:', err);
    }
    setActiveFilter('TRASFERTE');
    toast.success(`🚗 Nuova trasferta ${trip.originCity} ➔ ${trip.destinationCity} pubblicata con successo!`);
  };

  // Selettore Territoriale / Nazione: impostato a null di default (Mondo intero pulito all'avvio)
  const [selectedCountry, setSelectedCountry] = useState(null);
  const [showCountrySelector, setShowCountrySelector] = useState(false);
  const [countrySelectCount, setCountrySelectCount] = useState(0);

  const handleSelectCountry = (country) => {
    setSelectedCountry(country);
    setCountrySelectCount((prev) => prev + 1);
    if (viewMode !== 'GLOBO') setViewMode('GLOBO');
    if (country) {
      toast.success(`${country.flag} Destinazione selezionata: ${country.name}`);
    } else {
      setResetWorldCount((prev) => prev + 1);
      toast.info('🌍 Vista globale: Tutto il Mondo');
    }
  };

  const listingsCountsByCountry = useMemo(() => {
    const counts = {};
    listings.forEach((item) => {
      const country = getCountryForListing(item, COUNTRIES);
      if (country && country.id) {
        const id = country.id.toLowerCase();
        counts[id] = (counts[id] || 0) + 1;
      }
    });
    return counts;
  }, [listings]);

  // Reset telecamera al Mondo intero ("🌍 MONDO")
  const handleResetToWorld = () => {
    setSelectedCountry(null);
    setCountrySelectCount((prev) => prev + 1);
    if (viewMode !== 'GLOBO') setViewMode('GLOBO');
    setResetWorldCount((prev) => prev + 1);
    toast.info('🌍 Vista Macro Globale (Tutto il Mondo)');
  };

  // Centratura istantanea su Italia e le sue 20 Regioni ("🇮🇹 ITALIA")
  const [focusItalyCount, setFocusItalyCount] = useState(0);
  const handleFocusItaly = () => {
    const italy = COUNTRIES.find((c) => c.id === 'it');
    setSelectedCountry(italy || null);
    setCountrySelectCount((prev) => prev + 1);
    if (viewMode !== 'GLOBO') setViewMode('GLOBO');
    setFocusItalyCount((prev) => prev + 1);
    toast.success('🇮🇹 Centratura istantanea su Italia e 20 Regioni');
  };

  // Triggers modali integrate nella mappa 3D (Pi Hub, Pubblicizza Negozio, Note Vocali, Creazioni, Zona)
  const [openPiHubCount, setOpenPiHubCount] = useState(0);
  const [openAdModalCount, setOpenAdModalCount] = useState(0);
  const [openVoiceChatCount, setOpenVoiceChatCount] = useState(0);
  const [openCreativeStudioCount, setOpenCreativeStudioCount] = useState(0);
  const [openVideoCreatorCount, setOpenVideoCreatorCount] = useState(0);
  const [openZoneListingsCount, setOpenZoneListingsCount] = useState(0);

  // Modali Tutor Ufficiale & Pannello Interruttori
  const [showTutorModal, setShowTutorModal] = useState(false);
  const [showInterruttoriModal, setShowInterruttoriModal] = useState(false);
  const [isAutoTutorActive, setIsAutoTutorActive] = useState(true);

  const ensureGlobeMountedForAction = () => {
    setIsClassicMode(false);
    setSelectedDedicatedCategory(null);
    if (viewMode === 'BACHECA') setViewMode('GLOBO');
  };

  const handleOpenPiHub = () => {
    ensureGlobeMountedForAction();
    setOpenPiHubCount((prev) => prev + 1);
  };
  const handleOpenAdModal = () => {
    ensureGlobeMountedForAction();
    setHorizontalIndex(2);
    setOpenAdModalCount((prev) => prev + 1);
  };
  const handleOpenVoiceChat = () => {
    ensureGlobeMountedForAction();
    setHorizontalIndex(4);
    setOpenVoiceChatCount((prev) => prev + 1);
  };
  const handleOpenCreativeStudio = () => {
    ensureGlobeMountedForAction();
    setHorizontalIndex(2);
    setOpenCreativeStudioCount((prev) => prev + 1);
  };
  const handleOpenVideoCreator = () => {
    ensureGlobeMountedForAction();
    setHorizontalIndex(3);
    setOpenVideoCreatorCount((prev) => prev + 1);
  };
  const handleOpenZoneListings = () => {
    ensureGlobeMountedForAction();
    setOpenZoneListingsCount((prev) => prev + 1);
  };
  const handleSaveUserCity = (cityName) => {
    setSavedUserCity(cityName);
    try {
      if (cityName) localStorage.setItem('have2want_user_city', cityName);
      else localStorage.removeItem('have2want_user_city');
    } catch {
      // ignore storage errors
    }
    if (updateUser) {
      updateUser({ city: cityName || 'Territorio Globale' });
    }
  };

  // Toggle Modalità Discreta (geoPrivacy)
  const handleToggleDiscreetMode = () => {
    const nextState = !isDiscreetMode;
    setIsDiscreetMode(nextState);
    if (nextState) {
      toast.success('🔒 Modalità Discreta Attiva', {
        description: 'Gli annunci sono posizionati sul centroide del comune con raggio approssimato (~2.5km) per tutelare la privacy.',
      });
    } else {
      toast.warning('📍 Modalità Esatta Attiva', {
        description: 'La mappa visualizza le coordinate specifiche ove fornite.',
      });
    }
  };

  // Attivazione flusso protetto "Consegna a Mano" da popup o scheda
  const handleTriggerHandshake = (listing) => {
    setSelectedHandshakeListing(listing);
    toast.info('🤝 Inizializzazione Consegna a Mano Protetta', {
      description: `Accordo sicuro di persona con ${listing?.author?.name || 'l\'offerente'}.`,
    });
  };

  const handleAddListing = async (newListing) => {
    setListings((prev) => [newListing, ...prev]);
    try {
      await publishListingToCloud(newListing);
      toast.success('☁️ Annuncio sincronizzato in tempo reale sul Cloud mondiale!');
    } catch (err) {
      console.warn("Sync cloud warning:", err);
    }
  };

  const handleOpenAdHub = () => {
    ensureGlobeMountedForAction();
    setHorizontalIndex(10);
    setActiveSatelliteChannel('PI_ADS');
  };

  const hasActiveModal = Boolean(
    showCreateModal ||
    showCarpoolModal ||
    showEmergencyModal ||
    showProfileWalletModal ||
    showAIAssistant ||
    showMeetingPoints ||
    showGuides ||
    showDriveExport ||
    showLegalShield ||
    showAuthorshipModal ||
    showCountrySelector ||
    showInterruttoriModal ||
    showTutorModal ||
    showToolsMenu ||
    selectedHandshakeListing
  );

  return (
    <div className="w-full h-full max-h-[100dvh] relative overflow-hidden bg-black text-white select-none flex flex-col font-sans">
      {/* =================================================================
          SEZIONE SUPERIORE: HEADER COMPATTO MONORIGA (SENZA BARRA PULSANTI SATELLITI)
          ================================================================= */}
      <header
        id="main-app-header"
        className="relative shrink-0 w-full z-40 flex flex-col bg-black border-b border-zinc-900 pointer-events-auto"
      >
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          {/* Brand Wordmark: riporta sempre al centro HOME (indice 5, livello 0 Globo 3D) */}
          <button
            type="button"
            onClick={() => {
              ensureGlobeMountedForAction();
              setHorizontalIndex(HOME_HORIZONTAL_INDEX);
              setVerticalLevel(0);
              setViewMode('GLOBO');
            }}
            className="flex items-center gap-2 min-w-0 cursor-pointer group text-left"
            title="Torna al centro HOME · Globo 3D"
          >
            <div className="p-1.5 rounded-xl bg-zinc-900 group-hover:bg-zinc-800 flex items-center justify-center shrink-0 border border-zinc-800 transition-colors">
              <Globe className="w-4 h-4 text-[#00ff66] stroke-[2.5]" />
            </div>
            <div className="flex flex-col leading-tight min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-xs sm:text-sm font-black tracking-wider text-white group-hover:text-[#00ff66] transition-colors whitespace-nowrap">
                  HAVE2WANT <span className="text-[#00ff66]">PLUS</span>
                </span>
                <span className="hidden md:inline-block px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-zinc-900 text-[#00ff66] border border-zinc-800 whitespace-nowrap">
                  BARATTO &amp; PI
                </span>
              </div>
              <span className="text-[9px] font-semibold text-zinc-400 hidden sm:inline">
                Cosa Hai <span className="text-[#00ff66] font-black">➔</span> Cosa Cerchi
              </span>
            </div>
          </button>

          {/* Controlli Compatti a Destra */}
          <div className="flex items-center gap-1.5 shrink-0">
            {/* Selettore Territorio */}
            <button
              type="button"
              id="btn-open-country-selector"
              onClick={() => setShowCountrySelector(true)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black uppercase flex items-center gap-1 cursor-pointer transition-colors border ${
                selectedCountry
                  ? 'bg-emerald-950/90 text-emerald-300 border-[#00ff66]/70'
                  : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border-zinc-800'
              }`}
              title="Scegli Stato / Territorio"
            >
              <span>{selectedCountry ? selectedCountry.flag : '🌍'}</span>
              <span className="hidden sm:inline font-mono">
                {selectedCountry ? (selectedCountry.code || selectedCountry.name).toString().toUpperCase().slice(0, 8) : 'STATO'}
              </span>
              <ChevronDown className="w-3 h-3 text-[#00ff66]" />
            </button>

            {/* Cerca & Categorie */}
            <button
              type="button"
              id="btn-toggle-search-panel"
              onClick={() => setShowSearchBarPanel((prev) => !prev)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors border ${
                showSearchBarPanel || searchQuery.trim() || selectedCategory !== 'ALL' || activeFilter
                  ? 'bg-emerald-950/80 text-[#00ff66] border-[#00ff66]/60'
                  : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border-zinc-800'
              }`}
              title="Cerca annunci, categorie e marketplace"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Cerca</span>
            </button>

            {/* Dual Mode 3D / Classica */}
            <button
              type="button"
              id="btn-toggle-dual-mode"
              onClick={() => {
                const nextMode = !isClassicMode;
                setIsClassicMode(nextMode);
                toast.info(nextMode ? '👓 Modalità Classica Attiva: testi grandi e layout essenziale' : '🌐 Modalità 3D Immersiva Attiva');
              }}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                isClassicMode
                  ? 'bg-[#00ff66] text-black font-black'
                  : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300'
              }`}
              title={isClassicMode ? 'Passa a Vista 3D Immersiva' : 'Passa a Vista Classica (alta leggibilità)'}
            >
              <span>{isClassicMode ? '👓 Classica' : '🌐 3D'}</span>
            </button>

            {/* + Pubblica */}
            <button
              type="button"
              id="btn-create-listing"
              onClick={() => setShowCreateModal(true)}
              className="px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-black bg-[#00ff66] hover:bg-[#00e65c] text-black flex items-center gap-1 cursor-pointer transition-colors active:scale-95 shadow-sm"
              title="Pubblica un nuovo annuncio (What you have → What you want)"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>Pubblica</span>
            </button>

            {/* Menu Strumenti & Servizi */}
            <div className="relative">
              <button
                type="button"
                id="btn-app-tools-menu"
                onClick={() => setShowToolsMenu((prev) => !prev)}
                className={`p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors border ${
                  showToolsMenu
                    ? 'bg-[#00ff66] text-black border-[#00ff66]'
                    : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border-zinc-800'
                }`}
                title="Strumenti, Bacheca, Car Sharing, Guide, Sicurezza e Impostazioni"
              >
                <Menu className="w-4 h-4" />
                <span className="hidden lg:inline">Menu</span>
              </button>

              {showToolsMenu && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setShowToolsMenu(false)}
                  />
                  <div
                    id="app-tools-dropdown"
                    className="fixed right-3 top-14 w-72 max-h-[80dvh] overflow-y-auto bg-zinc-950 border border-zinc-800 rounded-2xl p-2 z-50 shadow-2xl space-y-1 text-xs"
                  >
                    <button
                      type="button"
                      id="btn-nav-bacheca"
                      onClick={() => {
                        setShowToolsMenu(false);
                        setViewMode((prev) => (prev === 'BACHECA' ? 'GLOBO' : 'BACHECA'));
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-emerald-950/50 hover:bg-emerald-900/70 text-[#00ff66] font-black flex items-center justify-between cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <LayoutGrid className="w-4 h-4" />
                        <span>{viewMode === 'BACHECA' ? 'Torna ai Globi 3D' : 'Home & Bacheca Annunci'}</span>
                      </span>
                    </button>

                    <button
                      type="button"
                      id="btn-menu-carpooling"
                      onClick={() => {
                        setShowToolsMenu(false);
                        setShowCarpoolModal(true);
                      }}
                      className="w-full px-3 py-2 rounded-xl hover:bg-zinc-900 text-cyan-300 font-bold flex items-center gap-2 cursor-pointer text-left"
                    >
                      <Car className="w-4 h-4 text-cyan-400" />
                      <span>Car Sharing · Passaggi</span>
                    </button>

                    <button
                      type="button"
                      id="btn-nav-world"
                      onClick={() => {
                        setShowToolsMenu(false);
                        handleResetToWorld();
                        setHorizontalIndex(HOME_HORIZONTAL_INDEX);
                        setVerticalLevel(0);
                      }}
                      className="w-full px-3 py-2 rounded-xl hover:bg-zinc-900 text-zinc-200 font-bold flex items-center gap-2 cursor-pointer text-left"
                    >
                      <span>🌍</span>
                      <span>Reset Vista Mondo Intero</span>
                    </button>

                    <div className="border-t border-zinc-900 my-1" />

                    <button
                      type="button"
                      onClick={() => {
                        handleToggleDiscreetMode();
                        setShowToolsMenu(false);
                      }}
                      className="w-full px-3 py-2 rounded-xl hover:bg-zinc-900 text-zinc-200 font-bold flex items-center justify-between cursor-pointer text-left"
                    >
                      <span className="flex items-center gap-2">
                        {isDiscreetMode ? <Lock className="w-4 h-4 text-[#00ff66]" /> : <Eye className="w-4 h-4 text-amber-400" />}
                        <span>{isDiscreetMode ? 'Posizione Discreta ON' : 'Posizione Esatta'}</span>
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const next =
                          proximityPreference === 'EVERYWHERE'
                            ? 'COMMUNITY'
                            : proximityPreference === 'COMMUNITY'
                            ? 'NEAR_YOU'
                            : 'EVERYWHERE';
                        setProximityPreference(next);
                        toast.info(
                          next === 'NEAR_YOU'
                            ? '📍 Vicinanza: Near You (entro 25 km)'
                            : next === 'COMMUNITY'
                            ? '🏘️ Vicinanza: Community (entro 80 km)'
                            : '🌍 Vicinanza: Everywhere (Mondo)'
                        );
                      }}
                      className="w-full px-3 py-2 rounded-xl hover:bg-zinc-900 text-zinc-200 font-bold flex items-center gap-2 cursor-pointer text-left"
                    >
                      <Compass className="w-4 h-4 text-sky-400" />
                      <span>
                        {proximityPreference === 'NEAR_YOU'
                          ? 'Vicinanza: ≤25km'
                          : proximityPreference === 'COMMUNITY'
                          ? 'Vicinanza: ≤80km'
                          : 'Vicinanza: Mondo'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowToolsMenu(false);
                        setShowInterruttoriModal(true);
                      }}
                      className="w-full px-3 py-2 rounded-xl hover:bg-zinc-900 text-zinc-200 font-bold flex items-center gap-2 cursor-pointer text-left"
                    >
                      <SlidersHorizontal className="w-4 h-4 text-[#00ff66]" />
                      <span>Impostazioni &amp; Interruttori</span>
                    </button>

                    <div className="border-t border-zinc-900 my-1" />

                    <button
                      type="button"
                      onClick={() => {
                        setShowToolsMenu(false);
                        handleOpenPiHub();
                      }}
                      className="w-full px-3 py-2 rounded-xl hover:bg-zinc-900 text-amber-300 font-bold flex items-center gap-2 cursor-pointer text-left"
                    >
                      <span className="w-4 h-4 rounded-full bg-[#00ff66] text-black font-black flex items-center justify-center text-[10px]">π</span>
                      <span>Pi Studio Hub</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowToolsMenu(false);
                        setShowPiVerification(true);
                      }}
                      className="w-full px-3 py-2 rounded-xl hover:bg-zinc-900 text-zinc-200 font-bold flex items-center gap-2 cursor-pointer text-left"
                    >
                      <Zap className="w-4 h-4 text-amber-400" />
                      <span>Stato Connessione Pi</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowToolsMenu(false);
                        setShowMeetingPoints(true);
                      }}
                      className="w-full px-3 py-2 rounded-xl hover:bg-zinc-900 text-zinc-200 font-bold flex items-center gap-2 cursor-pointer text-left"
                    >
                      <ShieldCheck className="w-4 h-4 text-emerald-400" />
                      <span>Punti Sicuri d&apos;Incontro</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowToolsMenu(false);
                        setShowAIAssistant(true);
                      }}
                      className="w-full px-3 py-2 rounded-xl hover:bg-zinc-900 text-zinc-200 font-bold flex items-center gap-2 cursor-pointer text-left"
                    >
                      <Sparkles className="w-4 h-4 text-cyan-400" />
                      <span>AI Discreta</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowToolsMenu(false);
                        setShowGuides(true);
                      }}
                      className="w-full px-3 py-2 rounded-xl hover:bg-zinc-900 text-zinc-200 font-bold flex items-center gap-2 cursor-pointer text-left"
                    >
                      <Wrench className="w-4 h-4 text-amber-400" />
                      <span>Conoscenze &amp; Guide (Salvavatutto)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowToolsMenu(false);
                        setShowDriveExport(true);
                      }}
                      className="w-full px-3 py-2 rounded-xl hover:bg-zinc-900 text-zinc-200 font-bold flex items-center gap-2 cursor-pointer text-left"
                    >
                      <CloudUpload className="w-4 h-4 text-sky-400" />
                      <span>Backup Accordi (Google Drive)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowToolsMenu(false);
                        setShowLegalShield(true);
                      }}
                      className="w-full px-3 py-2 rounded-xl hover:bg-zinc-900 text-emerald-300 font-bold flex items-center gap-2 cursor-pointer text-left"
                    >
                      <Scale className="w-4 h-4 text-emerald-400" />
                      <span>Regolamento &amp; Privacy</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowToolsMenu(false);
                        setShowTutorModal(true);
                      }}
                      className="w-full px-3 py-2 rounded-xl hover:bg-zinc-900 text-zinc-200 font-bold flex items-center gap-2 cursor-pointer text-left"
                    >
                      <GraduationCap className="w-4 h-4 text-[#00ff66]" />
                      <span>Tutor &amp; Guida App</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowToolsMenu(false);
                        setShowAuthorshipModal(true);
                      }}
                      className="w-full px-3 py-2 rounded-xl hover:bg-zinc-900 text-amber-300 font-bold flex items-center gap-2 cursor-pointer text-left"
                    >
                      <Award className="w-4 h-4 text-amber-400" />
                      <span>© Paternità &amp; Crediti</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* PANNELLO RICERCA & CATEGORIE ESPANDIBILE ON-DEMAND */}
        {showSearchBarPanel && (
          <div className="px-3 pb-2.5 pt-1.5 border-t border-zinc-900 bg-zinc-950/95 flex flex-wrap items-center gap-2">
            <div className="relative">
              <button
                type="button"
                id="btn-category-dropdown-trigger"
                onClick={() => setShowCategoryDropdown((prev) => !prev)}
                className={`h-8 px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer border whitespace-nowrap ${
                  selectedCategory !== 'ALL'
                    ? 'bg-[#00ff66] text-black border-[#00ff66]'
                    : 'bg-zinc-900 hover:bg-zinc-800 text-white border-zinc-700'
                }`}
              >
                <span>📂</span>
                <span>
                  {selectedCategory === 'ALL'
                    ? 'Tutte le Categorie'
                    : REAL_CATEGORIES_MATRIX.find((c) => c.key === selectedCategory)?.label || selectedCategory}
                </span>
                <ChevronDown className="w-3.5 h-3.5 opacity-70" />
              </button>

              {showCategoryDropdown && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setShowCategoryDropdown(false)}
                  />
                  <div className="fixed left-3 top-28 w-72 max-h-80 overflow-y-auto bg-zinc-950 border-2 border-emerald-500/50 rounded-2xl p-1.5 z-50 shadow-2xl space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCategory('ALL');
                        setShowCategoryDropdown(false);
                      }}
                      className={`w-full px-3 py-2 rounded-xl text-xs font-bold text-left flex items-center gap-2 cursor-pointer ${
                        selectedCategory === 'ALL' ? 'bg-[#00ff66] text-black' : 'text-zinc-200 hover:bg-zinc-900'
                      }`}
                    >
                      <span>🌍</span>
                      <span>Tutte le Categorie</span>
                    </button>
                    {REAL_CATEGORIES_MATRIX.map((cat) => (
                      <button
                        key={cat.key}
                        type="button"
                        onClick={() => {
                          setSelectedCategory(cat.key);
                          setShowCategoryDropdown(false);
                        }}
                        className={`w-full px-3 py-2 rounded-xl text-xs font-bold text-left flex items-center gap-2 cursor-pointer ${
                          selectedCategory === cat.key ? 'bg-[#00ff66] text-black' : 'text-zinc-200 hover:bg-zinc-900'
                        }`}
                      >
                        <span className="text-sm shrink-0">📌</span>
                        <span className="break-words">{cat.label}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-[#00ff66] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                id="input-user-need-search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cerca (bici, libro, servizio...)"
                className="w-full h-8 pl-8 pr-7 rounded-xl text-xs font-medium bg-zinc-900 text-white placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#00ff66] border border-zinc-700"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-zinc-800 text-zinc-300 flex items-center justify-center text-[10px] cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>

            {(selectedCategory !== 'ALL' || searchQuery || activeFilter) && (
              <button
                type="button"
                id="btn-reset-filter"
                onClick={() => {
                  setSelectedCategory('ALL');
                  setSearchQuery('');
                  setActiveFilter(null);
                }}
                className="h-8 px-2.5 rounded-xl text-xs font-bold text-zinc-300 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 cursor-pointer"
              >
                ✕ Pulisci
              </button>
            )}
          </div>
        )}
      </header>


      {/* =================================================================
          PANNELLO RISULTATI A 3 SCHEDE CHIAVE: VENDO • SCAMBIO • CERCO
          Compare quando l'utente cerca nella barra o seleziona una categoria
          ================================================================= */}
      {(searchQuery.trim() || selectedCategory !== 'ALL' || activeFilter) && (
        <div className="bg-zinc-950/95 border-b-2 border-emerald-500/40 px-3 sm:px-6 py-3 z-30 shrink-0 backdrop-blur-md shadow-2xl">
          <div className="max-w-5xl mx-auto space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#00ff66] animate-ping" />
                <span className="text-xs sm:text-sm font-black text-white">
                  Risultati per:{' '}
                  <span className="text-[#00ff66]">
                    {searchQuery ? `"${searchQuery}"` : ''}
                    {searchQuery && selectedCategory !== 'ALL' ? ' in ' : ''}
                    {selectedCategory !== 'ALL'
                      ? REAL_CATEGORIES_MATRIX.find((c) => c.key === selectedCategory)?.label || selectedCategory
                      : ''}
                    {!searchQuery && selectedCategory === 'ALL' && activeFilter ? activeFilter : ''}
                  </span>
                </span>
              </div>
              <div className="flex items-center gap-2">
                {(selectedCountry || savedUserCity || searchQuery.trim()) && (
                  <button
                    type="button"
                    id="btn-search-zone-listings"
                    onClick={handleOpenZoneListings}
                    className="text-[11px] font-black text-sky-300 hover:text-black hover:bg-sky-400 px-2.5 py-1 rounded-lg bg-sky-950/60 border border-sky-400/60 transition-colors cursor-pointer flex items-center gap-1"
                  >
                    <MapPin className="w-3 h-3" />
                    <span>Annunci in questa zona</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveFilter(null);
                    setSearchQuery('');
                    setSelectedCategory('ALL');
                    toast.info('🌍 Ricerca azzerata: mostro tutto');
                  }}
                  className="text-[11px] font-bold text-zinc-400 hover:text-white px-2 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  ✕ Chiudi ricerca
                </button>
              </div>
            </div>

            {/* LE 3 GRANDI SCHEDE SOLUZIONE */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {/* SCHEDA 1: VENDO */}
              <button
                type="button"
                onClick={() => {
                  setActiveFilter('VENDO');
                  setViewMode('BACHECA');
                  toast.success(`🟢 Entro in VENDO: ${vendoCount} annunci trovati`);
                }}
                className={`p-3 rounded-2xl text-left transition-all cursor-pointer border-2 flex items-center justify-between group ${
                  activeFilter === 'VENDO'
                    ? 'bg-emerald-950/90 border-[#00ff66] ring-2 ring-[#00ff66]/30'
                    : 'bg-zinc-900/90 hover:bg-zinc-850 border-emerald-500/30 hover:border-[#00ff66]'
                }`}
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-[#00ff66]" />
                    <span className="text-sm font-black text-white group-hover:text-[#00ff66] transition-colors">
                      VENDO
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400">Chi offre questo bene</p>
                </div>
                <div className="text-right">
                  <span className="text-base font-mono font-black text-[#00ff66] block">
                    {vendoCount}
                  </span>
                  <span className="text-[10px] font-bold text-zinc-300 group-hover:underline">
                    Vedi →
                  </span>
                </div>
              </button>

              {/* SCHEDA 2: SCAMBIO */}
              <button
                type="button"
                onClick={() => {
                  setActiveFilter('SCAMBIO');
                  setViewMode('BACHECA');
                  toast.success(`🟡 Entro in SCAMBIO: ${scambioCount} annunci trovati`);
                }}
                className={`p-3 rounded-2xl text-left transition-all cursor-pointer border-2 flex items-center justify-between group ${
                  activeFilter === 'SCAMBIO' || activeFilter === 'BARATTO'
                    ? 'bg-amber-950/90 border-amber-400 ring-2 ring-amber-400/30'
                    : 'bg-zinc-900/90 hover:bg-zinc-850 border-amber-500/30 hover:border-amber-400'
                }`}
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-amber-400" />
                    <span className="text-sm font-black text-white group-hover:text-amber-400 transition-colors">
                      SCAMBIO
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400">Chi vuole scambiare</p>
                </div>
                <div className="text-right">
                  <span className="text-base font-mono font-black text-amber-400 block">
                    {scambioCount}
                  </span>
                  <span className="text-[10px] font-bold text-zinc-300 group-hover:underline">
                    Vedi →
                  </span>
                </div>
              </button>

              {/* SCHEDA 3: CERCO */}
              <button
                type="button"
                onClick={() => {
                  setActiveFilter('CERCO');
                  setViewMode('BACHECA');
                  toast.success(`🔵 Entro in CERCO: ${cercoCount} annunci trovati`);
                }}
                className={`p-3 rounded-2xl text-left transition-all cursor-pointer border-2 flex items-center justify-between group ${
                  activeFilter === 'CERCO'
                    ? 'bg-blue-950/90 border-blue-400 ring-2 ring-blue-400/30'
                    : 'bg-zinc-900/90 hover:bg-zinc-850 border-blue-500/30 hover:border-blue-400'
                }`}
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-blue-400" />
                    <span className="text-sm font-black text-white group-hover:text-blue-400 transition-colors">
                      CERCO
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400">Chi lo sta cercando</p>
                </div>
                <div className="text-right">
                  <span className="text-base font-mono font-black text-blue-400 block">
                    {cercoCount}
                  </span>
                  <span className="text-[10px] font-bold text-zinc-300 group-hover:underline">
                    Vedi →
                  </span>
                </div>
              </button>
            </div>

            {/* 🌍 MARKETPLACE MONDIALI COLLEGATI (EBAY & LEADER GLOBALI) */}
            {searchQuery.trim() && (
              <div className="pt-2.5 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-2 animate-in fade-in duration-200">
                <div className="flex items-center gap-1.5 text-xs text-zinc-300 font-bold">
                  <span className="text-base">🌐</span>
                  <span>Cerca <strong>"{searchQuery}"</strong> sui Marketplace del Mondo:</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      ensureGlobeMountedForAction();
                      setHorizontalIndex(6);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-emerald-950 hover:bg-emerald-900 text-[#00ff66] border border-emerald-500/50 text-[11px] font-black flex items-center gap-1.5 transition-all shadow-sm active:scale-95 cursor-pointer"
                  >
                    <span>📦</span>
                    <span>Catalogo Fisico & Wallet USDT</span>
                  </button>
                  {getMarketplaces(selectedCountry?.id || 'GLOBAL').slice(0, 6).map((mp) => {
                    const searchUrl = mp.url.replace('{query}', encodeURIComponent(searchQuery.trim()));
                    return (
                      <a
                        key={mp.id}
                        href={searchUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-200 hover:text-white border border-zinc-700 hover:border-[#00ff66] text-[11px] font-black flex items-center gap-1.5 transition-all shadow-sm active:scale-95"
                        title={`Apri ricerca in tempo reale su ${mp.name}`}
                      >
                        <span>{mp.flag || '🌐'}</span>
                        <span>{mp.name}</span>
                        <ExternalLink className="w-3 h-3 text-[#00ff66]" />
                      </a>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================
          AREA CENTRALE: MAPPA & STATO VUOTO (O VISTA CLASSICA ACCESSIBILE)
          ================================================================= */}
      <main className="w-full flex-1 min-h-0 relative overflow-hidden">
        {isClassicMode ? (
          <ClassicEssentialView
            listings={listings}
            currentUser={pioneerUser}
            onSelectListing={(item) => handleTriggerHandshake(item)}
            onTriggerHandshake={(item) => handleTriggerHandshake(item)}
            onBackTo3D={() => setIsClassicMode(false)}
            onOpenEmergency={() => setShowEmergencyModal(true)}
            onOpenCarpool={() => setShowCarpoolModal(true)}
            onOpenMemory={() => setShowGuides(true)}
            onOpenLegalShield={() => setShowLegalShield(true)}
          />
        ) : selectedDedicatedCategory ? (
          <div className="fixed inset-0 z-50 bg-black overflow-y-auto w-full h-full">
            <DedicatedCategoryPage
              categoryKey={selectedDedicatedCategory}
              listings={listings}
              currentUser={pioneerUser}
              onBack={() => setSelectedDedicatedCategory(null)}
              onSelectCategory={(key) => setSelectedDedicatedCategory(key)}
              onTriggerHandshake={(item) => handleTriggerHandshake(item)}
              onOpenCreateListing={(catKey) => {
                if (catKey) setSelectedCategory(catKey);
                setShowCreateModal(true);
              }}
              onOpenWeather={() => {
                setSelectedDedicatedCategory(null);
                setViewMode('GLOBO');
                setHorizontalIndex(HOME_HORIZONTAL_INDEX);
                setVerticalLevel(3);
              }}
              onOpenCraftKnowledge={() => {
                setSelectedDedicatedCategory(null);
                setShowGuides(true);
              }}
            />
          </div>
        ) : viewMode === 'BACHECA' ? (
          <div className="fixed inset-0 z-50 bg-black overflow-y-auto w-full h-full">
            <HomeFeedView
              listings={listings}
              currentUser={pioneerUser}
              onAddListing={handleAddListing}
              onSelectListingForTrade={(item) => handleTriggerHandshake(item)}
              onNavigate={(tab) => {
                if (tab === 'citta-viva' || tab === 'map') {
                  setViewMode('URBANO_3D');
                  setHorizontalIndex(HOME_HORIZONTAL_INDEX);
                  setVerticalLevel(2);
                } else if (tab === 'universe') {
                  setViewMode('GLOBO');
                  setHorizontalIndex(HOME_HORIZONTAL_INDEX);
                  setVerticalLevel(0);
                } else if (tab === 'salvavatutto') setShowGuides(true);
              }}
              onReportAbuse={async (payload) => {
                const ok = await submitAbuseReportToCloud({
                  targetId: payload?.targetId || '',
                  listingId: payload?.targetId || '',
                  targetType: payload?.targetType || 'listing',
                  reason: payload?.reasonLabel || payload?.reason || 'Segnalazione utente',
                  details: payload?.details || '',
                });
                if (ok) {
                  toast.success("Segnalazione registrata su Cloud Firestore per il Comitato di Moderazione.");
                } else {
                  toast.info("Segnalazione registrata localmente (accedi con Firebase/Pi per inviarla al Cloud).");
                }
              }}
              initialFilter={activeFilter}
              onSectionSelect={(sec) => setActiveFilter(sec)}
              onOpenCarpoolModal={() => setShowCarpoolModal(true)}
              onBackToMap={() => setViewMode('GLOBO')}
              selectedCountry={selectedCountry}
              onSelectCountry={handleSelectCountry}
              onOpenCountrySelector={() => setShowCountrySelector(true)}
            />
          </div>
        ) : (
          <div className="w-full h-full relative">
            <MapView3DContainer
              listings={listings}
              currentProfile={user}
              filter={activeFilter}
              searchQuery={searchQuery}
              viewMode={viewMode}
              onViewModeChange={setViewMode}
              onResetFilter={() => {
                setActiveFilter(null);
                setSearchQuery('');
              }}
              resetWorldTrigger={resetWorldCount}
              onResetToWorld={handleResetToWorld}
              focusItalyTrigger={focusItalyCount}
              selectedCountryId={selectedCountry?.id || null}
              countrySelectTrigger={countrySelectCount}
              onSelectCountry={setSelectedCountry}
              openPiHubTrigger={openPiHubCount}
              openAdModalTrigger={openAdModalCount}
              openVoiceChatTrigger={openVoiceChatCount}
              openCreativeStudioTrigger={openCreativeStudioCount}
              openVideoCreatorTrigger={openVideoCreatorCount}
              openZoneListingsTrigger={openZoneListingsCount}
              savedUserCity={savedUserCity}
              onSaveUserCity={handleSaveUserCity}
              onOpenPiVerification={() => setShowPiVerification(true)}
              onOpenAuthorship={() => setShowAuthorshipModal(true)}
              onOpenCountrySelector={() => setShowCountrySelector(true)}
              isDiscreetMode={isDiscreetMode}
              onToggleDiscreetMode={handleToggleDiscreetMode}
              proximityPreference={proximityPreference}
              onProximityPreferenceChange={setProximityPreference}
              onTriggerHandshake={handleTriggerHandshake}
              onAddListing={handleAddListing}
              onSelectListing={() => {}}
              onOpenAdHub={handleOpenAdHub}
              onOpenTutor={() => setShowTutorModal(true)}
              activeSatelliteChannel={activeSatelliteChannel}
              onActiveSatelliteChannelChange={setActiveSatelliteChannel}
              focusedSatelliteId={focusedSatelliteId}
              focusSatelliteTrigger={focusSatelliteTrigger}
              horizontalIndex={horizontalIndex}
              onHorizontalIndexChange={handleHorizontalIndexChange}
              verticalLevel={verticalLevel}
              onVerticalLevelChange={handleVerticalLevelChange}
              isClassicMode={isClassicMode}
            />
          </div>
        )}
      </main>

      {/* 💡 TUTOR AUTOMATICO: Attivo nelle viste testuali e bacheca, nascosto sul Globo 3D */}
      {!(viewMode === 'GLOBO' && horizontalIndex === HOME_HORIZONTAL_INDEX && verticalLevel <= 1) && (
        <AutoTutorPill
          currentView={viewMode}
          isClassicMode={isClassicMode}
          isDiscreetMode={isDiscreetMode}
          activeFilter={activeFilter}
          selectedCountry={selectedCountry}
          hasActiveModal={hasActiveModal}
          isEnabled={isAutoTutorActive}
          onToggleEnabled={() => setIsAutoTutorActive((prev) => !prev)}
          onOpenInterruttori={() => setShowInterruttoriModal(true)}
          onOpenTutor={() => setShowTutorModal(true)}
        />
      )}

      {/* =================================================================
          3. LOGICA "STRETTA DI MANO" (Transaction Flow Modal)
          Accordo sicuro e anonimo tra chi offre e chi cerca con messaggio
          di conferma a schermo.
          ================================================================= */}
      {selectedHandshakeListing && (
        <div
          id="handshake-flow-overlay"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200"
        >
          <div className="relative w-full max-w-md">
            <button
              onClick={() => setSelectedHandshakeListing(null)}
              className="absolute -top-3 -right-3 z-20 p-2 rounded-full bg-[#070b19] hover:bg-slate-800 text-slate-200 border border-slate-700 shadow-xl cursor-pointer"
              title="Chiudi accordo"
            >
              ✕
            </button>
            <StrettaDiMano
              listing={selectedHandshakeListing}
              currentProfile={pioneerUser}
              onVerificationSuccess={() => {
                // Aggiornamento locale dello stato dell'annuncio
                setListings((prev) =>
                  prev.map((l) =>
                    l.id === selectedHandshakeListing.id ? { ...l, handshake_confirmed: true, status: 'completed' } : l
                  )
                );
              }}
              onClose={() => setSelectedHandshakeListing(null)}
            />
          </div>
        </div>
      )}

      {/* CREATE LISTING MODAL */}
      <CreateListingModal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onAddListing={handleAddListing}
        currentUser={pioneerUser}
        defaultIntent={activeFilter === 'VENDO' ? 'VENDO' : activeFilter === 'CERCO' ? 'ACQUISTO_CERCO' : 'BARATTO_SCAMBIO'}
        defaultCategory={activeFilter === 'LIBRI' ? 'libri_scuola_cultura' : 'casa_fai_da_te'}
      />

      {/* ASSISTENTE AI DISCRETO */}
      {showAIAssistant && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
          <div className="relative w-full max-w-2xl bg-[#070b19] border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-2xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">Assistente AI Discreto</h3>
                  <p className="text-xs text-slate-400">Simply Discreet • Zero tracciamento • Risponde a comando</p>
                </div>
              </div>
              <button
                onClick={() => setShowAIAssistant(false)}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto pt-3">
              <DiscreetAIAssistant
                listings={listings}
                guides={guides}
                onNavigateToSection={(section) => {
                  if (section === 'bacheca') setViewMode('BACHECA');
                  else if (section === 'salvavatutto') setShowGuides(true);
                  else if (section === 'pi-hub') {
                    setIsClassicMode(false);
                    setSelectedDedicatedCategory(null);
                    setViewMode('GLOBO');
                    handleOpenPiHub();
                  }
                  setShowAIAssistant(false);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* PUNTI D'INCONTRO CERTIFICATI */}
      {showMeetingPoints && (
        <CertifiedMeetingPointsModal
          city={selectedHandshakeListing?.city || user?.city || selectedCountry?.name || "Territorio"}
          country={selectedHandshakeListing?.country || selectedCountry?.name || ''}
          lat={selectedHandshakeListing?.lat ?? selectedCountry?.lat}
          lng={selectedHandshakeListing?.lng ?? selectedCountry?.lng}
          onSelectMeetingPoint={(point) => {
            toast.success(`Punto Certificato selezionato: ${point.name} (${point.address})`);
            setShowMeetingPoints(false);
          }}
          onClose={() => setShowMeetingPoints(false)}
        />
      )}

      {/* ARCHIVIO SALVAVATUTTO GUIDES */}
      {showGuides && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
          <div className="relative w-full max-w-4xl bg-[#070b19] border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-2xl max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
                  <Wrench className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">Guide Pratiche &amp; Riparazioni</h3>
                  <p className="text-xs text-slate-400">Manuali fai-da-te, consigli di riuso e autoproduzione per la comunità</p>
                </div>
              </div>
              <button
                onClick={() => setShowGuides(false)}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto pt-3">
              <SalvavatuttoArchive
                guides={guides}
                onRedirectToDefiancePulse={() => {
                  setShowGuides(false);
                  ensureGlobeMountedForAction();
                  setHorizontalIndex(3);
                }}
                onAddGuide={async (newGuide) => {
                  setGuides((prev) => [newGuide, ...prev]);
                  const ok = await saveGuideToCloud({
                    id: newGuide.id,
                    title: newGuide.title,
                    category: newGuide.category,
                    summary: newGuide.summary,
                    content: newGuide.steps?.join('\n') || newGuide.summary,
                    authorName: newGuide.author,
                    steps: newGuide.steps,
                    tags: newGuide.tags,
                    upvotes: newGuide.upvotes,
                    readTimeMin: newGuide.readTimeMin,
                    lastUpdated: newGuide.lastUpdated,
                  });
                  toast.success(ok ? "Guida salvata su Cloud Salvavatutto!" : "Guida aggiunta in locale a Salvavatutto!");
                }}
                onUpvoteGuide={async (guideId) => {
                  const target = guides.find((g) => g.id === guideId);
                  const nextUpvotes = (target?.upvotes || 0) + 1;
                  setGuides((prev) =>
                    prev.map((g) => (g.id === guideId ? { ...g, upvotes: nextUpvotes } : g))
                  );
                  try {
                    if (typeof localStorage !== 'undefined') {
                      const prevMap = JSON.parse(localStorage.getItem('h2w_salvavatutto_upvotes_v1') || '{}');
                      prevMap[guideId] = nextUpvotes;
                      localStorage.setItem('h2w_salvavatutto_upvotes_v1', JSON.stringify(prevMap));
                    }
                  } catch {
                    // ignore storage quota errors
                  }
                  const synced = await upvoteGuideInCloud(guideId, nextUpvotes);
                  toast.success(
                    synced
                      ? "Apprezzamento salvato su Cloud Salvavatutto!"
                      : "Apprezzamento salvato in locale (sync Cloud disponibile per l'autore su Firestore)."
                  );
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* GOOGLE DRIVE EXPORT */}
      {showDriveExport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
          <div className="relative w-full max-w-xl bg-[#070b19] border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-2xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-sky-500/20 text-sky-400 border border-sky-500/30">
                  <CloudUpload className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">Google Drive Export</h3>
                  <p className="text-xs text-slate-400">Archiviazione documentale crittografata</p>
                </div>
              </div>
              <button
                onClick={() => setShowDriveExport(false)}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto pt-3">
              <DriveExporter
                documentTitle="HAVE2WANT_SPECIFICHE_TECNICHE"
                markdownContent={MASTER_SPEC_DOCUMENT}
              />
            </div>
          </div>
        </div>
      )}

      {/* PROFILO UTENTE CON WALLET INTERNO & PI SDK ADS */}
      <ProfileWalletModal
        isOpen={showProfileWalletModal}
        onClose={() => setShowProfileWalletModal(false)}
        savedCity={savedUserCity}
        onSaveCity={handleSaveUserCity}
        onOpenPiVerification={() => setShowPiVerification(true)}
        onOpenZoneListings={handleOpenZoneListings}
        initialTab={profileModalInitialTab}
      />

      {/* LEGAL SHIELD */}
      {showLegalShield && (
        <LegalWelcomeShield onAcceptTerms={() => setShowLegalShield(false)} />
      )}

      {/* AUTHORSHIP & COPYRIGHT CERTIFICATE MODAL */}
      <AuthorshipCertificateModal
        isOpen={showAuthorshipModal}
        onClose={() => setShowAuthorshipModal(false)}
      />

      {/* PI NETWORK VERIFICATION & DIAGNOSTICS MODAL */}
      <PiVerificationModal
        isOpen={showPiVerification}
        onClose={() => setShowPiVerification(false)}
      />

      {/* MODALI EMERGENZE, TRASFERTE E MEMORIA STORICA (Trigger da Vista Classica) */}
      <WorldEmergencyModal
        isOpen={showEmergencyModal}
        onClose={() => setShowEmergencyModal(false)}
        defaultCountryCode={selectedCountry?.code || selectedCountry?.id || 'GLOBAL'}
      />

      <GlobalCarpoolModal
        isOpen={showCarpoolModal}
        onClose={() => setShowCarpoolModal(false)}
        onPublishTripToListing={handlePublishTripToListing}
      />

      {/* SELETTORE TERRITORIALE DINAMICO GLOBALE */}
      <CountrySelectorModal
        isOpen={showCountrySelector}
        onClose={() => setShowCountrySelector(false)}
        selectedCountry={selectedCountry}
        onSelectCountry={handleSelectCountry}
        listingsCountsByCountry={listingsCountsByCountry}
      />

      {/* 🎓 TUTOR UFFICIALE APP (GUIDA PASSO-PASSO) */}
      <AppTutorModal
        isOpen={showTutorModal}
        onClose={() => setShowTutorModal(false)}
        onActionTrigger={(action) => {
          if (action === 'open_create') {
            setShowTutorModal(false);
            setShowCreateModal(true);
          } else if (action === 'open_voice') {
            setShowTutorModal(false);
            handleOpenVoiceChat();
          } else if (action === 'open_carpool') {
            setShowTutorModal(false);
            setShowCarpoolModal(true);
          } else if (action === 'open_meeting') {
            setShowTutorModal(false);
            setShowMeetingPoints(true);
          } else if (action === 'open_legal') {
            setShowTutorModal(false);
            setShowLegalShield(true);
          } else if (action === 'reset_world') {
            setShowTutorModal(false);
            handleResetToWorld();
          }
        }}
      />

      {/* 🎛️ PANNELLO INTERRUTTORI RAPIDI */}
      <InterruttoriRapidiModal
        isOpen={showInterruttoriModal}
        onClose={() => setShowInterruttoriModal(false)}
        isClassicMode={isClassicMode}
        onToggleClassicMode={() => {
          setIsClassicMode((prev) => !prev);
          toast.info(!isClassicMode ? "👓 Modalità Classica Attiva" : "🌐 Modalità 3D Attiva");
        }}
        isDiscreetMode={isDiscreetMode}
        onToggleDiscreetMode={handleToggleDiscreetMode}
        isAutoTutorActive={isAutoTutorActive}
        onToggleAutoTutor={() => {
          setIsAutoTutorActive((prev) => !prev);
          toast.info(!isAutoTutorActive ? "💡 Aiuto Automatico Contestuale Attivato" : "Aiuto Automatico Disattivato");
        }}
        onOpenCreateModal={() => setShowCreateModal(true)}
        onOpenVoiceChat={handleOpenVoiceChat}
        onOpenCarpool={() => setShowCarpoolModal(true)}
        onOpenShops={handleOpenAdModal}
        onOpenTutor={() => setShowTutorModal(true)}
        onOpenLegalShield={() => setShowLegalShield(true)}
        onOpenSafePoints={() => setShowMeetingPoints(true)}
        onResetWorld={handleResetToWorld}
      />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <div className="w-full h-[100dvh] overflow-hidden bg-black text-white relative selection:bg-[#00ff66]/30 selection:text-[#00ff66] font-sans antialiased">
        <Have2WantPlusMain />
        <Toaster 
          position="top-right" 
          richColors 
          closeButton 
          theme="dark" 
          duration={5000}
          toastOptions={{
            className: '!text-sm sm:!text-[15px] !font-bold !py-3.5 !px-4 !bg-[#070b14] !border-2 !border-[#00ff66]/70 !shadow-[0_10px_30px_rgba(0,0,0,0.9)] !text-white',
            descriptionClassName: '!text-xs !text-zinc-300',
          }}
        />
      </div>
    </AuthProvider>
  );
}
