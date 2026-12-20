import React, { useState, useEffect, useMemo, useRef } from 'react';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import { Toaster, toast } from 'sonner';
import MapView3DContainer from '@/components/have2want/MapView3DContainer';
import PuntoIncontro from '@/components/have2want/PuntoIncontro';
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
  HORIZONTAL_PAGES,
  getHorizontalPage,
  getVerticalLevelDef,
  wrapHorizontalIndex,
  wrapVerticalLevel,
} from '@/lib/invertedTNavigation';
import { detectUserIpGeo } from '@/lib/ipGeoService';
import { toSafeExternalUrl } from '@/lib/urlSafety';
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
import { listMarketplaceOrders } from '@/lib/marketplaceOrdersService';
import {
  Globe,
  Plus,
  Sparkles,
  CloudUpload,
  X,
  MapPin,
  Wrench,
  ExternalLink,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Radar,
} from 'lucide-react';

// Le funzioni geoPrivacy e Visibility Manager sono centralizzate e re-esportate da @/lib/geoPrivacy.

function buildUserAgreementsBackupMarkdown({ listings = [], user }) {
  const nowIso = new Date().toISOString();
  let handshakes = [];
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem('h2w_digital_handshakes');
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) handshakes = parsed;
    }
  } catch {
    handshakes = [];
  }
  const orders = listMarketplaceOrders();

  const handshakeSection =
    handshakes.length > 0
      ? handshakes
          .map(
            (h, idx) =>
              `${idx + 1}. **${h.listingTitle || h.title || 'Accordo P2P'}** (${h.intent || 'SCAMBIO'}) · Stato: \`${h.status || 'attivo'}\` · Importo: **${h.piAmount ?? 0} π** · Codice: \`${h.handshakeCode || h.id || '-'}\``
          )
          .join('\n')
      : "_Nessun Punto d'Incontro digitale registrato localmente al momento._";

  const listingSection =
    listings.length > 0
      ? listings
          .slice(0, 40)
          .map(
            (l, idx) =>
              `${idx + 1}. **${l.title || 'Annuncio'}** · [${l.intent || l.action_type || 'SCAMBIO'}] · **${l.piPrice ?? l.price ?? 0} π** · Scadenza: ${l.expiryDays || 30}gg · Codici: ${[l.sku ? `SKU:${l.sku}` : '', l.ean ? `EAN:${l.ean}` : '', l.partNumber ? `P/N:${l.partNumber}` : ''].filter(Boolean).join(' ') || 'N/D'}`
          )
          .join('\n')
      : '_Nessun annuncio pubblicato in questa sessione._';

  const ordersSection =
    orders.length > 0
      ? orders
          .map(
            (o, idx) =>
              `${idx + 1}. Ordine \`${o.id}\` · **${o.itemTitle || 'Articolo'}** · **${o.totalPi ?? 0} π** · Stato: \`${o.status || 'in_corso'}\` · QR: \`${o.qrPickupCode || '-'}\``
          )
          .join('\n')
      : '_Nessun ordine marketplace registrato localmente al momento._';

  return `# HAVE2WANT PLUS — BACKUP ACCORDI, ANNUNCI & ORDINI (PI COIN π)
Esportato il: ${nowIso}
Account: ${user?.name || 'Utente Have2Want'} (${user?.username || '@utente_locale'})

## 1. Strette di Mano & Accordi P2P (${handshakes.length})
${handshakeSection}

## 2. Annunci Pubblicati & Scadenze (${listings.length})
${listingSection}

## 3. Ordini Marketplace & Ritiro Km 0 (${orders.length})
${ordersSection}
`;
}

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

  // 4. SELETTORE VISTA: 'GLOBO' | 'URBANO_3D'
  const [viewMode, setViewMode] = useState('GLOBO');
  const [resetWorldCount, setResetWorldCount] = useState(0);

  // CATEGORIA SELEZIONATA DAL MENU A TENDINA
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [showCategoryDropdown, setShowCategoryDropdown] = useState(false);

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

  // 5. 3. LOGICA "PUNTO D'INCONTRO" (Transaction Flow Modal)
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

  // HAVE2WANT PLUS — Navigazione T rovesciata (Torta orizzontale continua + Ruota verticale da HOME)
  const [horizontalIndex, setHorizontalIndex] = useState(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const v = (params.get('view') || params.get('tab') || '').toLowerCase();
      if (v === 'bacheca' || v === 'market' || window.location.hash === '#bacheca') {
        return 6;
      }
    }
    return HOME_HORIZONTAL_INDEX;
  });
  const [verticalLevel, setVerticalLevel] = useState(0);
  const [showSearchBarPanel, setShowSearchBarPanel] = useState(false);
  const [openMarketIntentCount, setOpenMarketIntentCount] = useState(0);
  const rotaryBarRef = useRef(null);
  const [isVideoHeaderVisible, setIsVideoHeaderVisible] = useState(true);

  useEffect(() => {
    const activeBtn = rotaryBarRef.current?.querySelector(`[data-rotary-index="${horizontalIndex}"]`);
    if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
      activeBtn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [horizontalIndex]);

  useEffect(() => {
    if (horizontalIndex !== 3) {
      setIsVideoHeaderVisible(true);
      return;
    }
    setIsVideoHeaderVisible(true);
  }, [horizontalIndex]);

  useEffect(() => {
    if (horizontalIndex !== 3 || !isVideoHeaderVisible || showSearchBarPanel || showCategoryDropdown) {
      return;
    }
    const timer = setTimeout(() => {
      setIsVideoHeaderVisible(false);
    }, 4200);
    return () => clearTimeout(timer);
  }, [horizontalIndex, isVideoHeaderVisible, showSearchBarPanel, showCategoryDropdown]);

  useEffect(() => {
    const onReveal = () => {
      setIsVideoHeaderVisible((prev) => !prev);
    };
    window.addEventListener('h2w:reveal-video-header', onReveal);
    return () => window.removeEventListener('h2w:reveal-video-header', onReveal);
  }, []);

  const handleHorizontalIndexChange = (nextIdx) => {
    const wrapped = wrapHorizontalIndex(nextIdx);
    setHorizontalIndex(wrapped);
    if (wrapped !== HOME_HORIZONTAL_INDEX) {
      setVerticalLevel(0);
    }
  };

  const handleVerticalLevelChange = (nextLvl) => {
    setVerticalLevel(wrapVerticalLevel(nextLvl));
  };

  const pioneerUser = {
    name: user?.name || "Utente Have2Want",
    username: user?.username || "@utente_locale",
    avatar: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80",
    piBalance: typeof user?.credit_balance === 'number' ? user.credit_balance : 12.5,
    reputation: typeof user?.trust_rating === 'number' ? user.trust_rating : null,
    city: user?.city || "Territorio Globale",
    verifiedKYC: Boolean(user?.verified_kyc),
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
        trustRating: typeof trip.driverRating === 'number' ? trip.driverRating : null,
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

  // Selettore Territoriale / Nazione: impostato a null di default o rilevato da IP utente
  const [selectedCountry, setSelectedCountry] = useState(null);
  const [showCountrySelector, setShowCountrySelector] = useState(false);
  const [countrySelectCount, setCountrySelectCount] = useState(0);

  // Rilevamento automatico Paese/Località da IP utente (zero forzature, rispetta selezione manuale)
  useEffect(() => {
    let cancelled = false;
    detectUserIpGeo()
      .then((geo) => {
        if (cancelled || !geo?.detected) return;
        setSelectedCountry((prev) => {
          if (!prev && geo.countryObj) {
            return geo.countryObj;
          }
          return prev;
        });
        if (geo.city) {
          setSavedUserCity((prevCity) => {
            if (!prevCity) {
              try {
                localStorage.setItem('have2want_user_city', geo.city);
              } catch {}
              return geo.city;
            }
            return prevCity;
          });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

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

  // Modali Tutor Ufficiale & Pannello Interruttori
  const [showTutorModal, setShowTutorModal] = useState(false);
  const [showInterruttoriModal, setShowInterruttoriModal] = useState(false);
  const [isAutoTutorActive, setIsAutoTutorActive] = useState(true);
  const [openPiHubCount, setOpenPiHubCount] = useState(0);
  const [openAdModalCount, setOpenAdModalCount] = useState(0);
  const [openVoiceChatCount, setOpenVoiceChatCount] = useState(0);
  const [openCreativeStudioCount, setOpenCreativeStudioCount] = useState(0);
  const [openVideoCreatorCount, setOpenVideoCreatorCount] = useState(0);
  const [openZoneListingsCount, setOpenZoneListingsCount] = useState(0);

  const ensureGlobeMountedForAction = () => {
    if (viewMode !== 'GLOBO' && viewMode !== 'URBANO_3D') {
      setViewMode('GLOBO');
    }
  };

  const handleOpenPiHub = () => {
    ensureGlobeMountedForAction();
    setOpenPiHubCount((prev) => prev + 1);
  };
  const handleOpenAdModal = () => {
    ensureGlobeMountedForAction();
    handleHorizontalIndexChange(2);
    setOpenAdModalCount((prev) => prev + 1);
  };
  const handleOpenVoiceChat = () => {
    ensureGlobeMountedForAction();
    handleHorizontalIndexChange(4);
    setOpenVoiceChatCount((prev) => prev + 1);
  };
  const handleOpenCreativeStudio = () => {
    ensureGlobeMountedForAction();
    handleHorizontalIndexChange(2);
    setOpenCreativeStudioCount((prev) => prev + 1);
  };
  const handleOpenVideoCreator = () => {
    ensureGlobeMountedForAction();
    handleHorizontalIndexChange(3);
    setOpenVideoCreatorCount((prev) => prev + 1);
  };
  const handleOpenZoneListings = () => {
    setViewMode('URBANO_3D');
    setHorizontalIndex(HOME_HORIZONTAL_INDEX);
    setVerticalLevel(2);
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
    handleHorizontalIndexChange(11);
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
    selectedHandshakeListing
  );

  return (
    <div className="w-full flex-1 min-h-0 relative overflow-hidden bg-black text-white select-none flex flex-col font-sans">
      {/* =================================================================
          SEZIONE SUPERIORE: TESTATA PULITA SENZA CORNICI + BARRA ROTANTE PAGINE
          - Logo HAVE2WANT PLUS visibile SOLO in HOME, Wallet (11) e Soccorso (0)
          - DefiancePulse, Track & Trick e ActionFlow Hub con logo dedicato senza bottoni/cornici
          - Tutte le altre pagine mostrano il nome della pagina al posto del logo
          ================================================================= */}
      {horizontalIndex === 3 && !isVideoHeaderVisible && !hasActiveModal && (
        <button
          type="button"
          aria-label="Mostra barra rotante pagine"
          onClick={() => setIsVideoHeaderVisible(true)}
          onMouseEnter={() => setIsVideoHeaderVisible(true)}
          className="fixed top-0 left-0 right-0 h-5 z-40 flex items-start justify-center pt-1 bg-transparent border-0 cursor-pointer focus:outline-none"
        >
          <span className="w-12 h-1 rounded-full bg-white/45" />
        </button>
      )}
      <header
        id="main-app-header"
        onMouseEnter={() => {
          if (horizontalIndex === 3) setIsVideoHeaderVisible(true);
        }}
        className={`fixed top-0 left-0 right-0 z-40 flex flex-col transition-all duration-300 ease-out ${
          horizontalIndex === 3
            ? 'bg-gradient-to-b from-black/85 via-black/55 to-transparent backdrop-blur-sm'
            : 'bg-black/75 backdrop-blur-md'
        } ${
          horizontalIndex === 3 && !isVideoHeaderVisible && !showSearchBarPanel
            ? '-translate-y-full opacity-0 pointer-events-none'
            : 'translate-y-0 opacity-100 pointer-events-none'
        }`}
      >
        <div className="flex items-center justify-between gap-2 px-3 pt-1.5 pb-1">
          {/* Slot sinistra: Logo HAVE2WANT PLUS solo su HOME / Wallet / Soccorso; altrove nome pagina o logo dedicato */}
          <button
            type="button"
            id="btn-brand-home"
            onClick={() => {
              ensureGlobeMountedForAction();
              handleHorizontalIndexChange(HOME_HORIZONTAL_INDEX);
              setVerticalLevel(0);
              setViewMode('GLOBO');
            }}
            className="pointer-events-auto flex items-center gap-2 min-w-0 max-w-[56vw] sm:max-w-md cursor-pointer group text-left bg-transparent border-0 p-0 focus:outline-none"
            title="Torna al centro HOME · Globo 3D"
          >
            {(horizontalIndex === HOME_HORIZONTAL_INDEX && verticalLevel === 0) ||
            horizontalIndex === 0 ||
            horizontalIndex === 11 ? (
              <>
                <Globe className="w-4 h-4 text-[#00ff66] stroke-[2.5] shrink-0" />
                <span className="text-xs sm:text-sm font-black tracking-wider text-white group-hover:text-[#00ff66] transition-colors whitespace-nowrap shrink-0">
                  HAVE2WANT <span className="text-[#00ff66]">PLUS</span>
                </span>
                {horizontalIndex !== HOME_HORIZONTAL_INDEX && (
                  <span className="text-[11px] font-bold text-zinc-400 truncate">
                    · {getHorizontalPage(horizontalIndex).label}
                  </span>
                )}
              </>
            ) : horizontalIndex === 7 ? (
              <span className="flex items-center gap-1.5 min-w-0">
                <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0 text-amber-400" fill="none" aria-hidden="true">
                  <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="2" opacity="0.6" />
                  <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="2" />
                  <path d="M12 12l6-5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                </svg>
                <span className="text-xs sm:text-sm font-black tracking-wide bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-400 bg-clip-text text-transparent truncate">
                  Track <span className="text-amber-500">&</span> Trick
                </span>
              </span>
            ) : horizontalIndex === 3 ? (
              <span className="flex items-center gap-1.5 min-w-0">
                <svg
                  viewBox="0 0 24 24"
                  className="w-4 h-4 shrink-0 text-pink-400"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M3 13h4l2.2-6 3.6 10 2.5-6.5L17 13h4"
                    stroke="currentColor"
                    strokeWidth="2.3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="text-xs sm:text-sm font-black tracking-wide bg-gradient-to-r from-pink-400 via-rose-300 to-amber-300 bg-clip-text text-transparent truncate">
                  DefiancePulse
                </span>
              </span>
            ) : horizontalIndex === 10 ? (
              <span className="flex items-center gap-1.5 min-w-0">
                <svg
                  viewBox="0 0 24 24"
                  className="w-4 h-4 shrink-0 text-lime-400"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M12 3L4 7.5 12 12l8-4.5L12 3z"
                    stroke="currentColor"
                    strokeWidth="2.1"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M4 12l8 4.5 8-4.5M4 16.5L12 21l8-4.5"
                    stroke="currentColor"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="text-xs sm:text-sm font-black tracking-wide text-lime-300 truncate">
                  ActionFlow <span className="text-white">Hub</span>
                </span>
              </span>
            ) : (
              <span className="text-xs sm:text-sm font-black tracking-wide text-white group-hover:text-[#00ff66] transition-colors truncate">
                {horizontalIndex === HOME_HORIZONTAL_INDEX
                  ? getVerticalLevelDef(verticalLevel).label
                  : getHorizontalPage(horizontalIndex).label}
              </span>
            )}
          </button>

          {/* Controlli essenziali a destra senza cornici/bottoni: Logo TrackTrick + Stato + Pubblica */}
          <div className="pointer-events-auto flex items-center gap-3 shrink-0">
            <button
              type="button"
              id="btn-header-tracktrick"
              onClick={() => {
                ensureGlobeMountedForAction();
                handleHorizontalIndexChange(7);
              }}
              className="flex items-center gap-1.5 bg-transparent border-0 p-0 text-xs font-black cursor-pointer group focus:outline-none"
              title="Track & Trick — Radar antifrode, svelamento trucchi e costi nascosti"
            >
              <svg
                viewBox="0 0 24 24"
                className="w-4 h-4 shrink-0 text-amber-400"
                fill="none"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="2" opacity="0.65" />
                <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="2" />
                <path d="M12 12l6-5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
              <span className="font-mono tracking-tight font-black text-white group-hover:text-amber-300 hidden xs:inline">
                Track<span className="text-amber-400">&amp;Trick</span>
              </span>
            </button>

            <button
              type="button"
              id="btn-open-country-selector"
              onClick={() => setShowCountrySelector(true)}
              className="flex items-center gap-1 bg-transparent border-0 p-0 text-[11px] font-black uppercase text-zinc-200 hover:text-[#00ff66] cursor-pointer focus:outline-none"
              title="Scegli Stato / Territorio"
            >
              <span>{selectedCountry ? selectedCountry.flag : '🌍'}</span>
              <span className="hidden sm:inline font-mono">
                {selectedCountry ? (selectedCountry.code || selectedCountry.name).toString().toUpperCase().slice(0, 8) : 'SCEGLI STATO'}
              </span>
              <ChevronDown className="w-3 h-3 text-[#00ff66]" />
            </button>

            <button
              type="button"
              id="btn-create-listing"
              onClick={() => setShowCreateModal(true)}
              className="flex items-center gap-1 bg-transparent border-0 p-0 text-xs font-black text-[#00ff66] hover:text-white cursor-pointer focus:outline-none"
              title="Pubblica un nuovo annuncio (Privato · Commerciante · Creator)"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>Pubblica</span>
            </button>
          </div>
        </div>

        {/* Barra superiore rotante senza cornici né bottoni: tutte le pagine scorrono in alto */}
        <nav
          id="top-pages-rotary-bar"
          aria-label="Barra pagine rotante"
          className="pointer-events-auto flex items-center gap-1 px-2 pb-1.5"
        >
          <button
            type="button"
            onClick={() => {
              ensureGlobeMountedForAction();
              handleHorizontalIndexChange(wrapHorizontalIndex(horizontalIndex - 1));
            }}
            aria-label="Ruota pagina precedente"
            className="p-0.5 text-zinc-400 hover:text-[#00ff66] bg-transparent border-0 cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          <div
            ref={rotaryBarRef}
            className="flex-1 flex items-center gap-4 overflow-x-auto no-scrollbar snap-x snap-mandatory px-1"
          >
            {HORIZONTAL_PAGES.map((page) => {
              const isActive = horizontalIndex === page.index;
              return (
                <button
                  key={page.id}
                  type="button"
                  data-rotary-index={page.index}
                  onClick={() => {
                    ensureGlobeMountedForAction();
                    handleHorizontalIndexChange(page.index);
                    if (page.index === HOME_HORIZONTAL_INDEX) {
                      setViewMode('GLOBO');
                    }
                  }}
                  className={`snap-center shrink-0 bg-transparent border-0 p-0 pb-0.5 text-[11px] tracking-wide whitespace-nowrap cursor-pointer transition-colors border-b-2 ${
                    isActive
                      ? 'font-black text-white'
                      : 'font-semibold text-zinc-400 hover:text-zinc-200 border-transparent'
                  }`}
                  style={isActive ? { borderBottomColor: page.accentColor, color: page.accentColor } : undefined}
                >
                  {page.shortLabel}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              ensureGlobeMountedForAction();
              handleHorizontalIndexChange(wrapHorizontalIndex(horizontalIndex + 1));
            }}
            aria-label="Ruota pagina successiva"
            className="p-0.5 text-zinc-400 hover:text-[#00ff66] bg-transparent border-0 cursor-pointer shrink-0"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </nav>

        {/* PANNELLO RICERCA & CATEGORIE ESPANDIBILE ON-DEMAND (Aperto dal Profilo -> Strumenti) */}
        {showSearchBarPanel && (
          <div className="pointer-events-auto px-3 pb-2.5 pt-1.5 border-b border-zinc-900 bg-zinc-950/95 flex flex-wrap items-center gap-2">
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
              <input
                type="text"
                id="input-user-need-search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cerca (bici, libro, servizio...)"
                className="w-full h-8 pl-3 pr-7 rounded-xl text-xs font-medium bg-zinc-900 text-white placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#00ff66] border border-zinc-700"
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
        <div className="pt-14 bg-zinc-950/95 border-b-2 border-emerald-500/40 px-3 sm:px-6 pb-3 z-30 shrink-0 backdrop-blur-md shadow-2xl">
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

            {/* LE 3 GRANDI SCHEDE SOLUZIONE -> APRONO IL MARKET INTERNO UNIFICATO */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {/* SCHEDA 1: VENDO */}
              <button
                type="button"
                onClick={() => {
                  setActiveFilter('VENDO');
                  handleHorizontalIndexChange(6);
                  setOpenMarketIntentCount((prev) => prev + 1);
                  toast.success(`🟢 Market Interno · VENDO: ${vendoCount} annunci`);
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
                    Apri Market →
                  </span>
                </div>
              </button>

              {/* SCHEDA 2: SCAMBIO */}
              <button
                type="button"
                onClick={() => {
                  setActiveFilter('SCAMBIO');
                  handleHorizontalIndexChange(6);
                  setOpenMarketIntentCount((prev) => prev + 1);
                  toast.success(`🟡 Market Interno · SCAMBIO: ${scambioCount} annunci`);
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
                    Apri Market →
                  </span>
                </div>
              </button>

              {/* SCHEDA 3: CERCO */}
              <button
                type="button"
                onClick={() => {
                  setActiveFilter('CERCO');
                  handleHorizontalIndexChange(6);
                  setOpenMarketIntentCount((prev) => prev + 1);
                  toast.success(`🔵 Market Interno · CERCO: ${cercoCount} annunci`);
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
                      handleHorizontalIndexChange(6);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-emerald-950 hover:bg-emerald-900 text-[#00ff66] border border-emerald-500/50 text-[11px] font-black flex items-center gap-1.5 transition-all shadow-sm active:scale-95 cursor-pointer"
                  >
                    <span>📦</span>
                    <span>Catalogo Fisico &amp; Wallet Pi (π)</span>
                  </button>
                  {getMarketplaces(selectedCountry?.id || 'GLOBAL').slice(0, 6).map((mp) => {
                    const searchUrl = toSafeExternalUrl(mp.url.replace('{query}', encodeURIComponent(searchQuery.trim())));
                    if (!searchUrl) return null;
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
          AREA CENTRALE UNIFICATA: T ROVESCIATA (GLOBO · PIN · SATELLITI · MARKET)
          ================================================================= */}
      <main className="w-full flex-1 min-h-0 relative overflow-hidden flex flex-col">
        <div className="w-full flex-1 min-h-0 relative flex flex-col">
          <MapView3DContainer
            listings={listings}
            currentProfile={user}
            filter={activeFilter}
            searchQuery={searchQuery}
            selectedCategory={selectedCategory}
            openMarketIntentTrigger={openMarketIntentCount}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            onResetFilter={() => {
              setActiveFilter(null);
              setSearchQuery('');
            }}
            resetWorldTrigger={resetWorldCount}
            onResetToWorld={handleResetToWorld}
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
            onReportAbuse={async (payload) => {
              const ok = await submitAbuseReportToCloud({
                targetId: payload?.targetId || '',
                listingId: payload?.targetId || '',
                targetType: payload?.targetType || 'listing',
                reason: payload?.reasonLabel || payload?.reason || 'Segnalazione utente',
                details: payload?.details || '',
              });
              if (ok) {
                toast.success('Segnalazione registrata su Cloud Firestore per il Comitato di Moderazione.');
              } else {
                toast.info('Segnalazione registrata localmente (accedi con Firebase/Pi per inviarla al Cloud).');
              }
            }}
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
            onOpenCarpool={() => setShowCarpoolModal(true)}
            onOpenGuides={() => setShowGuides(true)}
            onOpenMeetingPoints={() => setShowMeetingPoints(true)}
            onOpenDriveBackup={() => setShowDriveExport(true)}
            onOpenSettings={() => setShowInterruttoriModal(true)}
            onOpenSearch={() => setShowSearchBarPanel((prev) => !prev)}
            onCycleProximity={() => {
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
            proximityLabel={
              proximityPreference === 'NEAR_YOU'
                ? '≤25km'
                : proximityPreference === 'COMMUNITY'
                ? '≤80km'
                : 'Mondo'
            }
          />
        </div>
      </main>

      {/* 💡 TUTOR AUTOMATICO: Nascosto sul Globo 3D pulito, disponibile nelle viste operative */}
      {!(horizontalIndex === HOME_HORIZONTAL_INDEX && verticalLevel <= 1) && (
        <AutoTutorPill
          currentView={viewMode}
          isDiscreetMode={isDiscreetMode}
          activeFilter={activeFilter}
          selectedCountry={selectedCountry}
          hasActiveModal={hasActiveModal}
          isEnabled={isAutoTutorActive}
          onToggleEnabled={() => setIsAutoTutorActive((prev) => !prev)}
          onOpenInterruttori={() => setShowInterruttoriModal(true)}
          onOpenTutor={() => setShowTutorModal(true)}
          activeListingCount={listings.length}
          onTriggerAgent={(code) => {
            if (code === 'agent_search_trade') {
              handleHorizontalIndexChange(6);
              toast.success('🔍 Agente Ricerca & Scambio: Marketplace aperto');
            } else if (code === 'agent_creator_ads') {
              handleHorizontalIndexChange(2);
              toast.success('📢 Agente Creator & Ads: Studio & Spazi Ads aperto');
            } else if (code === 'agent_tracktrick') {
              handleHorizontalIndexChange(7);
              toast.success('🛡️ Agente Anti-Furbi: Track & Trick aperto');
            } else if (code === 'agent_actionflow') {
              handleHorizontalIndexChange(10);
              toast.success('⚡ Agente Guadagni: ActionFlow Hub aperto');
            }
          }}
        />
      )}

      {/* =================================================================
          3. LOGICA "PUNTO D'INCONTRO" (Transaction Flow Modal)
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
            <PuntoIncontro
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
        userListings={listings}
        onOpenDefianceCreator={() => {
          setShowCreateModal(false);
          ensureGlobeMountedForAction();
          setHorizontalIndex(3);
          setVerticalLevel(0);
        }}
        onShopRegistered={() => {
          setShowCreateModal(false);
          ensureGlobeMountedForAction();
          setHorizontalIndex(1);
          setVerticalLevel(0);
        }}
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
                  if (section === 'bacheca') {
                    setHorizontalIndex(6);
                    setOpenMarketIntentCount((prev) => prev + 1);
                  } else if (section === 'salvavatutto') setShowGuides(true);
                  else if (section === 'pi-hub') {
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
                documentTitle={`HAVE2WANT_BACKUP_ACCORDI_${new Date().toISOString().slice(0, 10)}`}
                markdownContent={buildUserAgreementsBackupMarkdown({ listings, user: pioneerUser })}
              />
            </div>
          </div>
        </div>
      )}

      {/* PROFILO UTENTE CON WALLET INTERNO & PI SDK ADS */}
      <ProfileWalletModal
        isOpen={showProfileWalletModal}
        onClose={() => setShowProfileWalletModal(false)}
        onOpenTrackTrickPage={() => {
          setShowProfileWalletModal(false);
          ensureGlobeMountedForAction();
          handleHorizontalIndexChange(7);
        }}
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
          } else if (action === 'agent_search_trade') {
            setShowTutorModal(false);
            handleHorizontalIndexChange(6);
            toast.success('🔍 Agente Ricerca & Scambio: Marketplace aperto');
          } else if (action === 'agent_creator_ads') {
            setShowTutorModal(false);
            handleHorizontalIndexChange(2);
            toast.success('📢 Agente Creator & Ads: Studio & Spazi Ads aperto');
          } else if (action === 'agent_tracktrick') {
            setShowTutorModal(false);
            handleHorizontalIndexChange(7);
            toast.success('🛡️ Agente Anti-Furbi: Track & Trick aperto');
          } else if (action === 'agent_actionflow') {
            setShowTutorModal(false);
            handleHorizontalIndexChange(10);
            toast.success('⚡ Agente Guadagni: ActionFlow Hub aperto');
          }
        }}
      />

      {/* 🎛️ PANNELLO INTERRUTTORI RAPIDI */}
      <InterruttoriRapidiModal
        isOpen={showInterruttoriModal}
        onClose={() => setShowInterruttoriModal(false)}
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
      <div className="w-full h-full min-h-0 flex flex-col overflow-hidden bg-black text-white relative selection:bg-[#00ff66]/30 selection:text-[#00ff66] font-sans antialiased">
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
