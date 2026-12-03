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
import { SATELLITE_TO_CHANNEL, resolveSatelliteChannel } from '@/lib/satelliteModularEngine';
import { CONFIRMED_SATELLITES } from '@/lib/confirmedSatellites';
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
import { fetchExternal, getMarketplaces } from '@/lib/externalMarketplaces';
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
  Globe2,
  Building2,
  LayoutGrid,
  Plus,
  Sparkles,
  ShieldCheck,
  CloudUpload,
  Scale,
  X,
  Lock,
  Eye,
  EyeOff,
  Compass,
  CheckCircle2,
  MapPin,
  Handshake,
  SlidersHorizontal,
  ChevronDown,
  Award,
  Search,
  Car,
  Wrench,
  Zap,
  Play,
  Pause,
  ExternalLink,
  Wallet,
  Video,
  Palette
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

  // Barra superiore rotante automatica (scorrimento orizzontale fluido + controllo Auto/Fermo)
  const scrollBarRef = useRef(null);
  const [isAutoScrollActive, setIsAutoScrollActive] = useState(true);
  const [isBarHovered, setIsBarHovered] = useState(false);
  const scrollDirectionRef = useRef(1);
  const pauseTimeoutRef = useRef(null);
  const isPausedAtEdgeRef = useRef(false);

  useEffect(() => {
    if (viewMode === 'URBANO_3D' && !isClassicMode && !selectedDedicatedCategory) return;
    if (!isAutoScrollActive || isBarHovered) return;

    const intervalId = setInterval(() => {
      const el = scrollBarRef.current;
      if (!el || isPausedAtEdgeRef.current) return;
      const maxScroll = el.scrollWidth - el.clientWidth;
      if (maxScroll <= 4) return;

      el.scrollLeft += scrollDirectionRef.current * 0.85;

      if (el.scrollLeft >= maxScroll - 1 && scrollDirectionRef.current > 0) {
        isPausedAtEdgeRef.current = true;
        if (pauseTimeoutRef.current) clearTimeout(pauseTimeoutRef.current);
        pauseTimeoutRef.current = setTimeout(() => {
          scrollDirectionRef.current = -1;
          isPausedAtEdgeRef.current = false;
        }, 1200);
      } else if (el.scrollLeft <= 1 && scrollDirectionRef.current < 0) {
        isPausedAtEdgeRef.current = true;
        if (pauseTimeoutRef.current) clearTimeout(pauseTimeoutRef.current);
        pauseTimeoutRef.current = setTimeout(() => {
          scrollDirectionRef.current = 1;
          isPausedAtEdgeRef.current = false;
        }, 1200);
      }
    }, 24);

    return () => {
      clearInterval(intervalId);
      if (pauseTimeoutRef.current) {
        clearTimeout(pauseTimeoutRef.current);
        pauseTimeoutRef.current = null;
      }
      isPausedAtEdgeRef.current = false;
    };
  }, [isAutoScrollActive, isBarHovered, viewMode, isClassicMode, selectedDedicatedCategory]);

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
    if (viewMode !== 'GLOBO') setViewMode('GLOBO');
  };

  const handleOpenPiHub = () => {
    ensureGlobeMountedForAction();
    setOpenPiHubCount((prev) => prev + 1);
  };
  const handleOpenAdModal = () => {
    ensureGlobeMountedForAction();
    setOpenAdModalCount((prev) => prev + 1);
  };
  const handleOpenVoiceChat = () => {
    ensureGlobeMountedForAction();
    setOpenVoiceChatCount((prev) => prev + 1);
  };
  const handleOpenCreativeStudio = () => {
    ensureGlobeMountedForAction();
    setOpenCreativeStudioCount((prev) => prev + 1);
  };
  const handleOpenVideoCreator = () => {
    ensureGlobeMountedForAction();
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
    setProfileModalInitialTab('PI_ADS');
    setShowProfileWalletModal(true);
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
    selectedHandshakeListing
  );

  return (
    <div className="w-full h-full max-h-[100dvh] relative overflow-hidden bg-black text-white select-none flex flex-col font-sans">
      {/* =================================================================
          SEZIONE SUPERIORE: HEADER & BARRA AZIONI SCORREVOLE ORIZZONTALMENTE
          ================================================================= */}
      <header
        id="main-app-header"
        className="relative shrink-0 w-full z-30 flex flex-col gap-1 px-3 py-2 bg-black border-b border-zinc-900 shadow-none pointer-events-auto"
      >
        {/* RIGA 1: LOGO IDENTITY COMPATTO & AZIONI PRINCIPALI */}
        <div className="flex items-center justify-between gap-2">
          {/* Brand Wordmark & Tagline (Cliccabile per aprire la Home o tornare al Globo 3D) */}
          <div 
            onClick={() => {
              if (viewMode !== 'BACHECA') {
                setViewMode('BACHECA');
                toast.info('🏠 Apertura Home & Bacheca Annunci');
              } else {
                setViewMode('GLOBO');
                toast.info('🌍 Ritorno alla Vista Globo 3D');
              }
            }}
            className="flex items-center gap-2 min-w-0 cursor-pointer group"
            title="Clicca per aprire la Home & Bacheca Annunci (oppure tornare al Globo 3D)"
          >
            <div className="p-1.5 rounded-xl bg-zinc-900 group-hover:bg-zinc-800 flex items-center justify-center shrink-0 border border-zinc-800 transition-colors">
              <Globe className="w-4 h-4 text-[#00ff66] stroke-[2.5]" />
            </div>
            <div className="flex flex-col leading-tight min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs sm:text-sm font-black tracking-wider text-white group-hover:text-[#00ff66] transition-colors whitespace-nowrap">
                  HAVE2WANT <span className="text-[#00ff66]">PLUS</span>
                </span>
                <span className="hidden xs:inline-block px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-zinc-900 text-[#00ff66] border border-zinc-800 whitespace-nowrap">
                  BARATTO & PI
                </span>
              </div>
              <span className="text-[9px] sm:text-[10px] font-semibold text-zinc-300 hidden sm:inline">
                Mappa Solidale: <span className="text-white font-bold">Cosa Hai</span> <span className="text-[#00ff66] font-black">➔</span> <span className="text-white font-bold">Cosa Cerchi</span>
              </span>
            </div>
          </div>

          {/* Azioni Primarie a Destra: Dual Mode & + Pubblica (Tutor è dentro Impostazioni) */}
          <div className="flex items-center gap-1.5 shrink-0">

            {/* INTERRUTTORE DUAL MODE: Vista 3D vs Vista Classica */}
            <button
              id="btn-toggle-dual-mode"
              onClick={() => {
                const nextMode = !isClassicMode;
                setIsClassicMode(nextMode);
                toast.info(nextMode ? "👓 Modalità Classica Attiva: testi grandi e layout essenziale" : "🌐 Modalità 3D Immersiva Attiva");
              }}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold tracking-wide flex items-center gap-1.5 cursor-pointer transition-colors ${
                isClassicMode
                  ? 'bg-[#00ff66] text-black font-black'
                  : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300'
              }`}
              title={isClassicMode ? "Passa a Vista 3D Immersiva" : "Passa a Vista Classica (alta leggibilità)"}
            >
              <span>{isClassicMode ? '👓 Classica' : '🌐 3D'}</span>
            </button>

            {/* + Pubblica */}
            <button
              id="btn-create-listing"
              onClick={() => setShowCreateModal(true)}
              className="px-3 py-1.5 rounded-xl text-xs font-black bg-[#00ff66] hover:bg-[#00e65c] text-black flex items-center gap-1.5 cursor-pointer transition-colors active:scale-95 shadow-sm"
              title="Pubblica un nuovo annuncio (What you have → What you want)"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>Pubblica</span>
            </button>
          </div>
        </div>

        {/* RIGA 2: BARRA ROTANTE ORIZZONTALE CONTINUA CON AUTO/FERMO E ACCESSI DIRETTI */}
        {!(viewMode === 'URBANO_3D' && !isClassicMode && !selectedDedicatedCategory) && (
        <div className="relative w-full flex items-center gap-1.5 pt-1.5 pb-0.5 border-t border-zinc-900">
          <button
            type="button"
            id="btn-toggle-autoscroll"
            onClick={() => setIsAutoScrollActive((prev) => !prev)}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black flex items-center gap-1 cursor-pointer transition-colors shrink-0 border ${
              isAutoScrollActive
                ? 'bg-emerald-950/90 text-[#00ff66] border-emerald-500/50 hover:bg-emerald-900'
                : 'bg-zinc-900 text-zinc-300 border-zinc-700 hover:bg-zinc-800'
            }`}
            title={isAutoScrollActive ? 'Ferma lo scorrimento automatico della barra' : 'Avvia lo scorrimento automatico della barra'}
          >
            {isAutoScrollActive ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            <span>{isAutoScrollActive ? 'Auto' : 'Fermo'}</span>
          </button>

          <div
            ref={scrollBarRef}
            id="unified-horizontal-scroll-bar"
            onMouseEnter={() => setIsBarHovered(true)}
            onMouseLeave={() => setIsBarHovered(false)}
            onTouchStart={() => setIsBarHovered(true)}
            onTouchEnd={() => setIsBarHovered(false)}
            className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar flex-1 min-w-0"
          >
            {/* 🌍 1. SELETTORE NAZIONE & MONDO */}
            <button
              id="btn-open-country-selector"
              onClick={() => setShowCountrySelector(true)}
              className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer flex items-center gap-1.5 shrink-0 whitespace-nowrap border ${
                selectedCountry
                  ? 'bg-emerald-950/90 text-emerald-300 border-[#00ff66]/70'
                  : 'bg-zinc-900 hover:bg-zinc-800 text-white border-zinc-700 hover:border-[#00ff66]'
              }`}
              title="Scegli Stato / Territorio"
            >
              <span className="text-sm">{selectedCountry ? selectedCountry.flag : '🌍'}</span>
              <span className="font-mono font-bold">
                {selectedCountry ? selectedCountry.name.toUpperCase() : 'SCEGLI STATO'}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-[#00ff66]" />
            </button>

            <button
              id="btn-nav-world"
              onClick={handleResetToWorld}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer flex items-center gap-1 shrink-0 whitespace-nowrap ${
                !selectedCountry
                  ? 'bg-[#00ff66] text-black font-black'
                  : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-800'
              }`}
              title="Vista Macro Globale: Reset telecamera al Mondo intero"
            >
              <span>🌍</span>
              <span>MONDO</span>
            </button>

            {/* Car Sharing · Passaggi (LED Ciano) */}
            <button
              id="btn-scroll-carpooling"
              onClick={() => {
                setShowCarpoolModal(true);
                toast.info("🚗 Car Sharing · Passaggi: Viaggi e passaggi condivisi");
              }}
              className="px-3 py-1.5 rounded-xl text-xs font-black bg-zinc-950 hover:bg-cyan-950/60 border border-[#06b6d4] text-cyan-300 shadow-[0_0_12px_rgba(6,182,212,0.28)] flex items-center gap-1.5 cursor-pointer transition-all shrink-0 whitespace-nowrap active:scale-95"
              title="Car Sharing · Passaggi condivisi tra privati"
            >
              <Car className="w-3.5 h-3.5 text-[#06b6d4] shrink-0" />
              <span>Car Sharing · Passaggi</span>
            </button>

            {/* HOME / GLOBO 3D (LED Verde) */}
            <button
              id="btn-nav-bacheca"
              onClick={() => {
                if (viewMode === 'BACHECA') {
                  setViewMode('GLOBO');
                  toast.info('🌍 Vista Globo 3D Attiva');
                } else {
                  setViewMode('BACHECA');
                  toast.info('🏠 Home & Bacheca Annunci Aperta');
                }
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer transition-all shrink-0 whitespace-nowrap border ${
                viewMode === 'BACHECA'
                  ? 'bg-[#00ff66] text-black border-[#00ff66] shadow-[0_0_14px_rgba(0,255,102,0.45)]'
                  : 'bg-zinc-950 hover:bg-zinc-900 text-[#00ff66] border-[#00ff66]/65 shadow-[0_0_12px_rgba(0,255,102,0.22)]'
              }`}
              title="Apri la Home con tutti gli annunci, foto e categorie (o torna al Globo 3D)"
            >
              <LayoutGrid className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>{viewMode === 'BACHECA' ? 'GLOBO 3D' : 'HOME / TUTTI GLI ANNUNCI'}</span>
            </button>

            {/* MENU A TENDINA CATEGORIE + BARRA DI RICERCA COMPATTA AD ALTO CONTRASTO */}
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="relative">
                <button
                  type="button"
                  id="btn-category-dropdown-trigger"
                  onClick={() => setShowCategoryDropdown((prev) => !prev)}
                  className={`h-8 px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer border whitespace-nowrap ${
                    selectedCategory !== 'ALL'
                      ? 'bg-[#00ff66] text-black border-[#00ff66] shadow-[0_0_12px_rgba(0,255,102,0.35)]'
                      : 'bg-zinc-950 hover:bg-zinc-900 text-white border-emerald-500/45 shadow-[0_0_10px_rgba(16,185,129,0.18)]'
                  }`}
                  title="Scegli una categoria dal menu a tendina"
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
                    <div className="fixed left-3 top-24 w-72 max-h-80 overflow-y-auto bg-zinc-950 border-2 border-emerald-500/50 rounded-2xl p-1.5 z-50 shadow-2xl space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCategory('ALL');
                          setShowCategoryDropdown(false);
                          toast.info('Mostro tutte le categorie');
                        }}
                        className={`w-full px-3 py-2 rounded-xl text-xs font-bold text-left flex items-center gap-2 cursor-pointer transition-colors ${
                          selectedCategory === 'ALL'
                            ? 'bg-[#00ff66] text-black'
                            : 'text-zinc-200 hover:bg-zinc-900'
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
                            toast.success(`Categoria: ${cat.label}`);
                          }}
                          className={`w-full px-3 py-2 rounded-xl text-xs font-bold text-left flex items-center gap-2 cursor-pointer transition-colors ${
                            selectedCategory === cat.key
                              ? 'bg-[#00ff66] text-black'
                              : 'text-zinc-200 hover:bg-zinc-900'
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

              <div className="relative flex items-center w-44 sm:w-56">
                <Search className="w-3.5 h-3.5 text-[#00ff66] absolute left-2.5 pointer-events-none stroke-[2.5]" />
                <input
                  type="text"
                  id="input-user-need-search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cerca (bici, libro...)"
                  className="w-full h-8 pl-8 pr-7 rounded-xl text-xs font-medium bg-zinc-900 text-white placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#00ff66] focus:bg-zinc-950 transition-all border border-zinc-700 focus:border-[#00ff66]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 w-4 h-4 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white flex items-center justify-center text-[10px] cursor-pointer"
                    title="Cancella testo"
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
                    toast.info('🌍 Ricerca azzerata: mostro tutto');
                  }}
                  className="h-8 px-2.5 rounded-xl text-xs font-bold text-zinc-300 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 cursor-pointer transition-colors shrink-0 flex items-center gap-1 whitespace-nowrap"
                  title="Azzera filtri e ricerca"
                >
                  <span>✕</span>
                  <span className="hidden sm:inline">Pulisci</span>
                </button>
              )}
            </div>

            {/* TUTTI GLI 11 SATELLITI IN BARRA CON COLORI LED COORDINATI AI PIN SUL GLOBO (senza Lavoro, che è dentro Marketplace) */}
            {CONFIRMED_SATELLITES.map((sat) => {
              const targetChannel = SATELLITE_TO_CHANNEL[sat.id] || resolveSatelliteChannel(sat.id);
              const isActiveSat = activeSatelliteChannel === targetChannel;
              const shortLabelMap = {
                MAP_SAT: 'Mappa 3D',
                METEO_SAT: 'Meteo Live',
                KM0_SAT: 'Km 0',
                GLOBAL_MARKET_SAT: 'Marketplace',
                PI_CHAT_SAT: 'Chat & Video',
                SOCCORSO_SAT: 'Soccorso',
                DEFIANCE_PULSE_SAT: 'Defiance Pulse',
                ACTIONFLOW_SAT: 'ActionFlow',
                EXTERNAL_MARKET_SAT: 'Market Esterni',
                CREATOR_ADS_SAT: 'Pubblicità H2W',
                PUBLISH_STORE_SAT: 'Vetrine & Negozi',
              };
              const ledColor =
                sat.id === 'CREATOR_ADS_SAT'
                  ? '#ffd700'
                  : sat.id === 'PUBLISH_STORE_SAT'
                  ? '#8b5cf6'
                  : sat.color;
              const secondaryRing =
                sat.id === 'PUBLISH_STORE_SAT'
                  ? '0 0 12px rgba(139,92,246,0.35), inset 0 0 0 1px rgba(255,215,0,0.45)'
                  : `0 0 12px ${ledColor}40`;

              return (
                <button
                  key={sat.id}
                  type="button"
                  id={`btn-scroll-channel-${sat.id.toLowerCase()}`}
                  onClick={() => {
                    ensureGlobeMountedForAction();
                    setFocusedSatelliteId(sat.id);
                    setFocusSatelliteTrigger((c) => c + 1);
                    setActiveSatelliteChannel((prev) => (prev === targetChannel ? null : targetChannel));
                  }}
                  style={{
                    '--sat-led-color': ledColor,
                    borderColor: isActiveSat ? ledColor : `${ledColor}99`,
                    boxShadow: isActiveSat ? `0 0 18px ${ledColor}` : secondaryRing,
                    color: isActiveSat ? '#000000' : sat.id === 'CREATOR_ADS_SAT' ? '#ffd700' : '#ffffff',
                    backgroundColor: isActiveSat ? ledColor : '#09090b',
                    animationDelay: `${(CONFIRMED_SATELLITES.indexOf(sat) * 0.14).toFixed(2)}s`,
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer transition-all shrink-0 whitespace-nowrap border active:scale-95 ${
                    isActiveSat ? '' : 'h2w-sat-led-btn'
                  }`}
                  title={sat.shortDescription}
                >
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${isActiveSat ? '' : 'h2w-sat-led-dot'}`}
                    style={{
                      backgroundColor: isActiveSat ? '#000000' : ledColor,
                      boxShadow: isActiveSat ? 'none' : `0 0 10px ${ledColor}`,
                      animationDelay: `${(CONFIRMED_SATELLITES.indexOf(sat) * 0.14).toFixed(2)}s`,
                    }}
                  />
                  <span>{sat.icon}</span>
                  <span>{shortLabelMap[sat.id] || sat.name}</span>
                </button>
              );
            })}

            {/* CREAZIONE SEPARATA E VISIBILE: 1) PUBBLICITÀ H2W (Pin/Vetrine) · 2) VIDEO DEFIANCE (TikTok/Musica) */}
            <button
              type="button"
              id="btn-scroll-create-h2w-ad"
              onClick={handleOpenCreativeStudio}
              className="px-3 py-1.5 rounded-xl text-xs font-black bg-zinc-950 hover:bg-amber-950/50 text-amber-300 border border-[#ffd700] shadow-[0_0_12px_rgba(255,215,0,0.32)] flex items-center gap-1.5 cursor-pointer transition-all shrink-0 whitespace-nowrap active:scale-95"
              title="Crea banner, volantino o grafica pubblicitaria H2W per Pin e Vetrine Negozi"
            >
              <Palette className="w-3.5 h-3.5 text-[#ffd700]" />
              <span>Crea Pubblicità H2W</span>
            </button>

            <button
              type="button"
              id="btn-scroll-create-defiance-video"
              onClick={handleOpenVideoCreator}
              className="px-3 py-1.5 rounded-xl text-xs font-black bg-zinc-950 hover:bg-pink-950/50 text-pink-300 border border-pink-500 shadow-[0_0_12px_rgba(236,72,153,0.32)] flex items-center gap-1.5 cursor-pointer transition-all shrink-0 whitespace-nowrap active:scale-95"
              title="Crea video divertente, musicale o reel pubblicato in Defiance Pulse"
            >
              <Video className="w-3.5 h-3.5 text-pink-400" />
              <span>Crea Video Defiance</span>
            </button>

            {/* PUBBLICITÀ PI SDK AUTONOMA (Guadagna punti Pi Ads separato dalle promo H2W) */}
            <button
              type="button"
              id="btn-scroll-pi-ads"
              onClick={handleOpenAdHub}
              style={{ '--sat-led-color': '#00ff66' }}
              className="h2w-sat-led-btn px-3 py-1.5 rounded-xl text-xs font-black bg-zinc-950 hover:bg-emerald-950/60 text-[#00ff66] border border-[#00ff66] flex items-center gap-1.5 cursor-pointer transition-all shrink-0 whitespace-nowrap active:scale-95"
              title="Guarda inserzioni ufficiali Pi Network Ads SDK e accumula punti Pi sul tuo Wallet"
            >
              <span
                className="h2w-sat-led-dot w-2.5 h-2.5 rounded-full shrink-0 bg-[#00ff66]"
                style={{ boxShadow: '0 0 10px #00ff66' }}
              />
              <Zap className="w-3.5 h-3.5 text-[#00ff66]" />
              <span>Pubblicità Pi SDK</span>
            </button>

            {/* PROFILO UTENTE CON WALLET INTERNO & PI SDK ADS */}
            <button
              type="button"
              id="btn-scroll-profile-wallet"
              onClick={() => {
                setProfileModalInitialTab('PROFILO');
                setShowProfileWalletModal(true);
              }}
              className="px-3 py-1.5 rounded-xl text-xs font-black bg-zinc-950 hover:bg-purple-950/50 text-amber-200 border border-purple-500 shadow-[0_0_12px_rgba(139,92,246,0.35),inset_0_0_0_1px_rgba(255,215,0,0.35)] flex items-center gap-1.5 cursor-pointer transition-all shrink-0 whitespace-nowrap active:scale-95"
              title="Profilo Utente, Città salvata, Wallet interno Pi/USDT e Pi SDK Ads"
            >
              <Wallet className="w-3.5 h-3.5 text-amber-400" />
              <span>Profilo &amp; Wallet</span>
            </button>

            {/* ACCESSO DIRETTO NELLA BARRA ROTANTE A TUTTE LE SEZIONI E FUNZIONI (LED) */}
            <button
              type="button"
              id="btn-scroll-interruttori"
              onClick={() => setShowInterruttoriModal(true)}
              className="px-3 py-1.5 rounded-xl text-xs font-black bg-zinc-950 hover:bg-zinc-900 text-white border border-emerald-400/70 shadow-[0_0_10px_rgba(16,185,129,0.22)] flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 whitespace-nowrap"
              title="Impostazioni, Interruttori Rapidi & Tutor Ufficiale"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#00ff66]" />
              <span>IMPOSTAZIONI</span>
            </button>

            <button
              type="button"
              id="btn-scroll-discreet-mode"
              onClick={handleToggleDiscreetMode}
              className={`px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 whitespace-nowrap border ${
                isDiscreetMode
                  ? 'bg-zinc-950 text-[#00ff66] border-[#00ff66]/70 shadow-[0_0_10px_rgba(0,255,102,0.22)] hover:bg-emerald-950/60'
                  : 'bg-zinc-950 text-amber-300 border-amber-400/70 shadow-[0_0_10px_rgba(245,158,11,0.22)] hover:bg-zinc-900'
              }`}
              title="Attiva o disattiva Posizione Discreta (~2.5km)"
            >
              {isDiscreetMode ? <Lock className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{isDiscreetMode ? 'DISCRETA ON' : 'ESATTA'}</span>
            </button>

            <button
              type="button"
              id="btn-toggle-proximity-menu"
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
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-zinc-950 hover:bg-zinc-900 text-zinc-200 border border-sky-400/60 shadow-[0_0_10px_rgba(56,189,248,0.2)] flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 whitespace-nowrap"
              title="Cambia raggio di vicinanza ricerca (Mondo / ≤80km / ≤25km)"
            >
              <Compass className="w-3.5 h-3.5 text-[#00ff66]" />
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
              id="btn-pi-hub"
              onClick={handleOpenPiHub}
              className="px-3 py-1.5 rounded-xl text-xs font-black bg-zinc-950 hover:bg-zinc-900 text-white border border-amber-400/70 shadow-[0_0_10px_rgba(245,158,11,0.22)] flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 whitespace-nowrap"
              title="Apri Pi Studio Hub"
            >
              <span className="w-4 h-4 rounded-full bg-[#00ff66] text-black font-black flex items-center justify-center text-[10px]">π</span>
              <span>Pi Studio Hub</span>
            </button>

            <button
              type="button"
              id="btn-meeting-points"
              onClick={() => setShowMeetingPoints(true)}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-zinc-950 hover:bg-zinc-900 text-zinc-200 border border-emerald-500/60 shadow-[0_0_10px_rgba(16,185,129,0.18)] flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 whitespace-nowrap"
              title="Punti di Incontro Sicuri"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#00ff66]" />
              <span>Punti Sicuri</span>
            </button>

            <button
              type="button"
              id="btn-ai-assistant"
              onClick={() => setShowAIAssistant(true)}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-zinc-950 hover:bg-zinc-900 text-zinc-200 border border-cyan-400/60 shadow-[0_0_10px_rgba(6,182,212,0.18)] flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 whitespace-nowrap"
              title="Assistente AI Discreta"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#00ff66]" />
              <span>AI Discreta</span>
            </button>

            <button
              type="button"
              id="btn-guides"
              onClick={() => setShowGuides(true)}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-zinc-950 hover:bg-zinc-900 text-zinc-200 border border-emerald-400/60 shadow-[0_0_10px_rgba(16,185,129,0.18)] flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 whitespace-nowrap"
              title="Salvavatutto: Conoscenze & Guide"
            >
              <Wrench className="w-3.5 h-3.5 text-[#00ff66]" />
              <span>Conoscenze &amp; Guide</span>
            </button>

            <button
              type="button"
              id="btn-drive-export"
              onClick={() => setShowDriveExport(true)}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-zinc-950 hover:bg-zinc-900 text-zinc-200 border border-sky-400/60 shadow-[0_0_10px_rgba(56,189,248,0.18)] flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 whitespace-nowrap"
              title="Backup Accordi su Google Drive"
            >
              <CloudUpload className="w-3.5 h-3.5 text-[#00ff66]" />
              <span>Backup Accordi</span>
            </button>

            <button
              type="button"
              id="btn-legal-shield"
              onClick={() => setShowLegalShield(true)}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-zinc-950 hover:bg-zinc-900 text-emerald-300 border border-emerald-500/60 shadow-[0_0_10px_rgba(16,185,129,0.18)] flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 whitespace-nowrap"
              title="Regolamento & Privacy"
            >
              <Scale className="w-3.5 h-3.5 text-emerald-400" />
              <span>Regolamento &amp; Privacy</span>
            </button>

            <button
              type="button"
              id="btn-pi-verification"
              onClick={() => setShowPiVerification(true)}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-zinc-950 hover:bg-zinc-900 text-amber-300 border border-amber-400/60 shadow-[0_0_10px_rgba(245,158,11,0.2)] flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 whitespace-nowrap"
              title="Stato Connessione Pi"
            >
              <Zap className="w-3.5 h-3.5 text-amber-400" />
              <span>Stato Pi</span>
            </button>

            <button
              type="button"
              id="btn-authorship-seal-owner"
              onClick={() => setShowAuthorshipModal(true)}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-zinc-950 hover:bg-zinc-900 text-amber-300 border border-amber-400/60 shadow-[0_0_10px_rgba(245,158,11,0.2)] flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 whitespace-nowrap"
              title="Paternità & Crediti"
            >
              <Award className="w-3.5 h-3.5 text-amber-400" />
              <span>© Paternità &amp; Crediti</span>
            </button>
          </div>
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
                      setActiveFilter('ESTERNI');
                      setViewMode('BACHECA');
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
                setActiveSatelliteChannel('WEATHER');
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
                if (tab === 'citta-viva' || tab === 'map') setViewMode('URBANO_3D');
                else if (tab === 'universe') setViewMode('GLOBO');
                else if (tab === 'salvavatutto') setShowGuides(true);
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
              isDiscreetMode={isDiscreetMode}
              onToggleDiscreetMode={handleToggleDiscreetMode}
              proximityPreference={proximityPreference}
              onProximityPreferenceChange={setProximityPreference}
              onTriggerHandshake={handleTriggerHandshake}
              onAddListing={handleAddListing}
              onSelectListing={(item) => {
                // Selezione listing
              }}
              onOpenAdHub={handleOpenAdHub}
              onOpenTutor={() => setShowTutorModal(true)}
              activeSatelliteChannel={activeSatelliteChannel}
              onActiveSatelliteChannelChange={setActiveSatelliteChannel}
              focusedSatelliteId={focusedSatelliteId}
              focusSatelliteTrigger={focusSatelliteTrigger}
            />
          </div>
        )}
      </main>

      {/* 💡 TUTOR AUTOMATICO: Attivo nelle viste testuali e bacheca, nascosto sul Globo 3D per visuale 100% pulita */}
      {viewMode !== 'GLOBO' && (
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
                  setActiveSatelliteChannel('DEFIANCE_PULSE');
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
