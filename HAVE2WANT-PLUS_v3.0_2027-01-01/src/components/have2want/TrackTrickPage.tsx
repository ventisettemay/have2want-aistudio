import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Search,
  Sparkles,
  AlertTriangle,
  Eye,
  CheckCircle2,
  Coins,
  X,
  Loader2,
  Clock,
  ChevronDown,
  ChevronUp,
  Database,
  Globe2,
  ShieldAlert,
  Bot,
  Layers,
  Mic,
  MicOff,
  Camera,
  Barcode,
  MapPin,
  Scale,
  HelpCircle,
  ExternalLink,
} from 'lucide-react';
import { toast } from 'sonner';
import { lookupBarcodeProduct, type BarcodeProductInfo } from '@/lib/barcodeProductService';
import { resolveApiUrl } from '@/lib/apiConfig';
import { getClientAuthHeaders } from '@/lib/clientAuthHeaders';
import {
  saveTrackTrickReportToCloud,
  subscribeToCloudKmZeroProducts,
  subscribeToCloudShops,
  subscribeToCloudTrackTrickReports,
} from '@/lib/firestoreService';
import { GLOBAL_PHYSICAL_PRODUCTS } from '@/lib/globalProductsCatalog';
import {
  collectUnifiedComparatorOffers,
  compareOffers,
} from '@/lib/universalComparator';
import {
  computeSellerReputation,
  listVerifiedReviews,
  subscribeToVerifiedReviews,
  VerifiedReviewRecord,
} from '@/lib/verifiedReviewsService';
import {
  GLOBAL_ECONOMIC_CATEGORIES,
  GLOBAL_INTELLIGENCE_SOURCES,
  OVERSIGHT_AI_ROLES,
  SEARCH_DISCOVERY_ENGINES,
  SOURCE_FAMILIES,
  SPECIALIZED_RESEARCH_AGENTS,
  TRACK_TRICK_VERIFICATION_PERIMETER,
  auditMarketplaceChannels,
  detectDuplicateSources,
  getSourceRole,
  resolveIntelligenceForQuery,
  type MandatorySourceCard,
  type ResolvedIntelligencePlan,
  type SourceFamilyId,
  type VerificationStatus,
} from '@/lib/globalIntelligenceNetwork';
import {
  resolvePricingCountryCode,
  fetchPricingQuote,
  type PricingQuote,
} from '@/lib/priceLockClient';
import { toSafeExternalUrl } from '@/lib/urlSafety';
import DisappearingAdBanner from './DisappearingAdBanner';
import ShowcaseAutoBar, { type ShowcaseAutoBarItem } from './ShowcaseAutoBar';
import TrackTrickCollageBackdrop from './TrackTrickCollageBackdrop';

interface TrackTrickSectionBlock {
  headline: string;
  points: string[];
}

export interface TrackTrickAnalysisData {
  id?: string;
  entityName: string;
  summary: string;
  riskScore: number;
  provider?: string;
  trueCost: TrackTrickSectionBlock;
  trick: TrackTrickSectionBlock;
  watch: TrackTrickSectionBlock;
  act: TrackTrickSectionBlock;
  track: TrackTrickSectionBlock;
  certified: TrackTrickSectionBlock;
  multiModelArbitrage?: {
    activeModels: string[];
    consensus: string[];
    challenges: string[];
    unverified: string[];
  };
}

interface WebComparisonItem {
  id: string;
  title: string;
  keyInfo: string;
  sourceName: string;
  imageUrl: string | null;
  externalUrl: string | null;
  pricePi: number | null;
}

interface TrackTrickPageProps {
  isOpen?: boolean;
  onClose?: () => void;
  embedded?: boolean;
  onOpenLocalMarket?: () => void;
  onOpenExternalMarket?: () => void;
  initialQuery?: string;
  initialQueryTrigger?: number;
  geoLabel?: string;
  countryCode?: string | null;
  listings?: any[];
  onLocateOfferOnMap?: (query: string) => void;
}

function formatOfferPrice(
  pricePi: number | null,
  quote: PricingQuote | null
): { piText: string; localText: string | null } {
  if (typeof pricePi !== 'number' || !Number.isFinite(pricePi) || pricePi <= 0) {
    return { piText: 'Prezzo non dichiarato', localText: null };
  }
  const piText = `${pricePi.toFixed(2)} π`;
  if (
    quote &&
    quote.localEquivalent &&
    quote.localEquivalent.currency &&
    typeof quote.localEquivalent.amount === 'number' &&
    typeof quote.amountPi === 'number' &&
    quote.amountPi > 0
  ) {
    const localPerPi = quote.localEquivalent.amount / quote.amountPi;
    const localVal = pricePi * localPerPi;
    if (Number.isFinite(localVal) && localVal > 0) {
      return {
        piText,
        localText: `≈ ${localVal.toFixed(2)} ${quote.localEquivalent.currency}`,
      };
    }
  }
  return { piText, localText: null };
}

async function fetchDynamicWebComparisons(
  query: string
): Promise<WebComparisonItem[]> {
  const results: WebComparisonItem[] = [];
  const cleanQuery = query.trim();
  if (!cleanQuery) return results;

  const offPromise = fetch(
    `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(
      cleanQuery
    )}&search_simple=1&action=process&json=1&page_size=4`,
    { headers: { Accept: 'application/json' } }
  )
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);

  const wikiPromise = fetch(
    `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
      cleanQuery
    )}&gsrlimit=4&prop=pageimages|extracts|info&inprop=url&exintro=1&explaintext=1&exsentences=2&pithumbsize=420&format=json&origin=*`,
    { headers: { Accept: 'application/json' } }
  )
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);

  const [offData, wikiData] = await Promise.all([offPromise, wikiPromise]);

  const offProducts = Array.isArray(offData?.products) ? offData.products : [];
  for (const prod of offProducts) {
    const safeImg = toSafeExternalUrl(
      prod?.image_front_small_url || prod?.image_url || prod?.image_small_url
    );
    const title = String(prod?.product_name || prod?.generic_name || '').trim();
    if (!title || !safeImg) continue;
    const brand = prod?.brands ? String(prod.brands).trim() : '';
    const origins = prod?.origins ? String(prod.origins).trim() : '';
    const nutri = prod?.nutriscore_grade
      ? `Nutri-Score ${String(prod.nutriscore_grade).toUpperCase()}`
      : '';
    const keyInfo = [brand, origins, nutri].filter(Boolean).join(' · ') || 'Scheda aperta prodotto web';
    results.push({
      id: `off-${prod?.code || results.length}`,
      title,
      keyInfo,
      sourceName: 'Open Food Facts (Web)',
      imageUrl: safeImg,
      externalUrl: prod?.url ? toSafeExternalUrl(prod.url) : null,
      pricePi: null,
    });
  }

  const wikiPages = Object.values(wikiData?.query?.pages || {}) as Array<any>;
  for (const page of wikiPages) {
    const safeImg = toSafeExternalUrl(page?.thumbnail?.source);
    const title = String(page?.title || '').trim();
    if (!title || !safeImg) continue;
    const extract = String(page?.extract || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120);
    results.push({
      id: `wiki-${page?.pageid || results.length}`,
      title,
      keyInfo: extract || 'Riferimento documentale web',
      sourceName: 'Wikipedia Commons (Web)',
      imageUrl: safeImg,
      externalUrl: toSafeExternalUrl(page?.fullurl),
      pricePi: null,
    });
  }

  return results.slice(0, 6);
}

export default function TrackTrickPage({
  isOpen = true,
  onClose,
  embedded = false,
  onOpenLocalMarket,
  onOpenExternalMarket,
  initialQuery = '',
  initialQueryTrigger = 0,
  geoLabel = '',
  countryCode = null,
  listings = [],
  onLocateOfferOnMap,
}: TrackTrickPageProps) {
  const [queryText, setQueryText] = useState(initialQuery || '');

  useEffect(() => {
    if (initialQuery && initialQuery.trim().length > 0) {
      setQueryText(initialQuery.trim());
    }
  }, [initialQuery, initialQueryTrigger]);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<TrackTrickAnalysisData | null>(null);
  const [savedReports, setSavedReports] = useState<any[]>([]);
  const [cloudKmZero, setCloudKmZero] = useState<Record<string, any>[]>([]);
  const [cloudShops, setCloudShops] = useState<Record<string, any>[]>([]);
  const [verifiedReviews, setVerifiedReviews] = useState<VerifiedReviewRecord[]>(() =>
    listVerifiedReviews()
  );
  const [realPlatformEvidence, setRealPlatformEvidence] = useState<{
    matchedOffersCount: number;
    lowestTotalPi: number | null;
    missingDataCount: number;
    verifiedReviewTotal: number;
    verifiedReviewAverage: number | null;
    topMatches: { title: string; channelLabel: string; sourceName: string; totalPi: number | null }[];
  } | null>(null);

  const [webComparisons, setWebComparisons] = useState<WebComparisonItem[]>([]);
  const [pricingQuote, setPricingQuote] = useState<PricingQuote | null>(null);

  const [intelligencePlan, setIntelligencePlan] = useState<ResolvedIntelligencePlan | null>(null);
  const [isIntelPanelOpen, setIsIntelPanelOpen] = useState(false);
  const [intelTab, setIntelTab] = useState<'rilevate' | 'categorie' | 'fonti' | 'agenti' | 'copertura'>('rilevate');
  const [intelBarVisible, setIntelBarVisible] = useState(true);
  const lastScrollTopRef = useRef(0);
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [onlyUncoveredCats, setOnlyUncoveredCats] = useState(false);
  const [sourceFamilyFilter, setSourceFamilyFilter] = useState<'ALL' | SourceFamilyId>('ALL');
  const [sourceSearch, setSourceSearch] = useState('');

  // Risoluzione reale del Paese/Valuta (selectedCountry -> browser locale -> solo π)
  useEffect(() => {
    const resolvedIso2 = resolvePricingCountryCode(countryCode);
    if (!resolvedIso2) {
      setPricingQuote(null);
      return;
    }
    const controller = new AbortController();
    fetchPricingQuote(resolvedIso2, 7, controller.signal)
      .then((quote) => setPricingQuote(quote))
      .catch(() => setPricingQuote(null));
    return () => controller.abort();
  }, [countryCode]);

  // === INGRESSI MULTIMODALI DIRETTI SUL DISPOSITIVO UTENTE ===
  const [isListening, setIsListening] = useState(false);
  const speechRecognitionRef = useRef<any>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [attachedImage, setAttachedImage] = useState<{ name: string; dataUrl: string } | null>(null);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const scannerVideoRef = useRef<HTMLVideoElement>(null);
  const scannerStreamRef = useRef<MediaStream | null>(null);
  const scannerAnimFrameRef = useRef<number | null>(null);
  const [gpsLocation, setGpsLocation] = useState<{ lat: number; lng: number; label: string } | null>(null);
  const [isLocatingGps, setIsLocatingGps] = useState(false);
  const [barcodeProduct, setBarcodeProduct] = useState<BarcodeProductInfo | null>(null);
  const [isLoadingBarcode, setIsLoadingBarcode] = useState(false);

  const triggerBarcodeLookup = async (code: string) => {
    const cleanCode = code.replace(/\D/g, '');
    if (!cleanCode || cleanCode.length < 8) return;
    setIsLoadingBarcode(true);
    try {
      const res = await lookupBarcodeProduct(cleanCode);
      if (res && res.productName) {
        setBarcodeProduct(res);
        toast.success(`Riscontro Open Facts: ${res.productName} (${res.brands || 'Marchio'})`);
        if (!queryText.trim()) {
          setQueryText(`${res.productName} ${res.brands || ''}`.trim());
        }
      } else {
        setBarcodeProduct(null);
        toast.info(`Codice a barre ${cleanCode}: non presente nei database aperti.`);
      }
    } catch {
      toast.error('Errore durante la ricerca del codice a barre.');
    } finally {
      setIsLoadingBarcode(false);
    }
  };

  const toggleSpeechRecognition = () => {
    const SpeechRecognitionClass =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognitionClass) {
      toast.error('Riconoscimento vocale non supportato da questo browser.');
      return;
    }
    if (isListening) {
      speechRecognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    try {
      const rec = new SpeechRecognitionClass();
      speechRecognitionRef.current = rec;
      rec.continuous = false;
      rec.interimResults = false;
      rec.lang = navigator.language || 'en-US';
      rec.onstart = () => {
        setIsListening(true);
        toast.info('In ascolto...');
      };
      rec.onresult = (evt: any) => {
        const text = evt.results?.[0]?.[0]?.transcript || '';
        if (text.trim()) {
          setQueryText((prev) => (prev ? `${prev} ${text.trim()}` : text.trim()));
          toast.success(`Trascritto: "${text.trim()}"`);
        }
      };
      rec.onerror = (err: any) => {
        setIsListening(false);
        if (err.error === 'not-allowed') {
          toast.error('Permesso microfono negato dal browser.');
        } else {
          toast.error('Riconoscimento vocale interrotto o non disponibile.');
        }
      };
      rec.onend = () => setIsListening(false);
      rec.start();
    } catch {
      setIsListening(false);
      toast.error('Impossibile avviare il microfono.');
    }
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      const dataUrl = evt.target?.result as string;
      setAttachedImage({ name: file.name, dataUrl });
      toast.success(`Foto acquisita: ${file.name}`);
      if (!queryText.trim()) {
        const cleanedName = file.name
          .replace(/\.[^/.]+$/, '')
          .replace(/[-_]/g, ' ')
          .trim();
        setQueryText(cleanedName);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const playBeep = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.12);
    } catch {
      // feedback opzionale
    }
  };

  const closeScanner = () => {
    if (scannerAnimFrameRef.current) {
      cancelAnimationFrame(scannerAnimFrameRef.current);
      scannerAnimFrameRef.current = null;
    }
    if (scannerStreamRef.current) {
      scannerStreamRef.current.getTracks().forEach((t) => t.stop());
      scannerStreamRef.current = null;
    }
    setIsScannerOpen(false);
  };

  const openBarcodeQrScanner = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error('Fotocamera non supportata su questo browser.');
      return;
    }
    setIsScannerOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      scannerStreamRef.current = stream;
      if (scannerVideoRef.current) {
        scannerVideoRef.current.srcObject = stream;
        await scannerVideoRef.current.play().catch(() => null);
      }

      const BarcodeDetectorClass = (window as any).BarcodeDetector;
      if (BarcodeDetectorClass) {
        const detector = new BarcodeDetectorClass({
          formats: ['qr_code', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'data_matrix'],
        });
        const scanLoop = async () => {
          if (!scannerVideoRef.current || scannerVideoRef.current.readyState < 2) {
            scannerAnimFrameRef.current = requestAnimationFrame(scanLoop);
            return;
          }
          try {
            const barcodes = await detector.detect(scannerVideoRef.current);
            if (barcodes && barcodes.length > 0) {
              const detected = barcodes[0].rawValue || '';
              if (detected.trim()) {
                playBeep();
                navigator.vibrate?.(100);
                const codeVal = detected.trim();
                setQueryText(codeVal);
                toast.success(`Codice rilevato (${barcodes[0].format}): ${codeVal}`);
                closeScanner();
                triggerBarcodeLookup(codeVal);
                return;
              }
            }
          } catch {
            // frame non decodificato
          }
          scannerAnimFrameRef.current = requestAnimationFrame(scanLoop);
        };
        scannerAnimFrameRef.current = requestAnimationFrame(scanLoop);
      } else {
        toast.info('Fotocamera attiva: inquadra il codice.');
      }
    } catch {
      toast.error('Accesso fotocamera negato o non disponibile.');
      setIsScannerOpen(false);
    }
  };

  const handleAcquireGps = () => {
    if (!navigator.geolocation) {
      toast.error('Sensore GPS non supportato dal browser.');
      return;
    }
    setIsLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        setIsLocatingGps(false);
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lng = Number(pos.coords.longitude.toFixed(4));
        if (Math.abs(lat) < 0.001 && Math.abs(lng) < 0.001) {
          toast.error('Coordinate GPS nulle o non valide (0,0).');
          return;
        }
        let city = `${lat}, ${lng}`;
        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`, {
            headers: { Accept: 'application/json' },
          });
          const geo = await res.json().catch(() => null);
          city =
            geo?.address?.city ||
            geo?.address?.town ||
            geo?.address?.village ||
            geo?.address?.municipality ||
            geo?.name ||
            city;
        } catch {
          // fallback coordinate
        }
        setGpsLocation({ lat, lng, label: city });
        toast.success(`Posizione GPS reale: ${city}`);
      },
      (err) => {
        setIsLocatingGps(false);
        if (err.code === 1) {
          toast.error('Permesso GPS negato dal browser.');
        } else if (err.code === 3) {
          toast.error('Timeout rilevamento GPS.');
        } else {
          toast.error('Posizione GPS non rilevabile.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const duplicateFindings = useMemo(() => detectDuplicateSources(), []);
  const marketplaceChannelsAudit = useMemo(() => auditMarketplaceChannels(), []);
  const repeatedMarketplaceOperators = useMemo(
    () => marketplaceChannelsAudit.filter((m) => m.countries.length > 1),
    [marketplaceChannelsAudit]
  );
  const informationalSourcesCount = useMemo(
    () => GLOBAL_INTELLIGENCE_SOURCES.filter((s) => getSourceRole(s) === 'fonte_informativa').length,
    []
  );
  const activeIntelPlan = useMemo(
    () => intelligencePlan || resolveIntelligenceForQuery(queryText || '', geoLabel),
    [intelligencePlan, queryText, geoLabel]
  );
  const uncoveredCategoriesCount = useMemo(
    () => GLOBAL_ECONOMIC_CATEGORIES.filter((c) => c.appCoverageStatus === 'scoperta').length,
    []
  );
  const familyLabelById = useMemo(
    () =>
      Object.fromEntries(
        SOURCE_FAMILIES.map((f) => [f.id, `${f.code} · ${f.shortLabel}`])
      ) as Record<SourceFamilyId, string>,
    []
  );
  const statusTone = (status: VerificationStatus): string => {
    if (status === 'Verificato') return 'text-emerald-300 border-emerald-500/40 bg-emerald-950/40';
    if (status === 'Parzialmente verificato') return 'text-amber-300 border-amber-500/40 bg-amber-950/40';
    if (status === 'Accesso a pagamento') return 'text-orange-300 border-orange-500/40 bg-orange-950/40';
    if (status === 'Accesso su autorizzazione') return 'text-purple-300 border-purple-500/40 bg-purple-950/40';
    return 'text-zinc-300 border-zinc-700 bg-zinc-900';
  };
  const renderMandatoryCard = (src: MandatorySourceCard) => (
    <div className="mt-2 pt-2 border-t border-zinc-800 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[10px] leading-relaxed">
      <div><span className="text-zinc-500">1. Nome:</span> <span className="text-white">{src.name}</span></div>
      <div><span className="text-zinc-500">2. Categoria:</span> <span className="text-zinc-200">{familyLabelById[src.family]} ({src.subType})</span></div>
      <div><span className="text-zinc-500">3. Paese sede:</span> <span className="text-zinc-200">{src.country}</span></div>
      <div><span className="text-zinc-500">4. Copertura geografica:</span> <span className="text-zinc-200">{src.geographicCoverage.join(', ')}</span></div>
      <div className="sm:col-span-2"><span className="text-zinc-500">5. Settori coperti:</span> <span className="text-zinc-200">{src.sectors.length} categorie collegate</span></div>
      <div><span className="text-zinc-500">6. Proprietario effettivo:</span> <span className="text-zinc-200">{src.beneficialOwner}</span></div>
      <div><span className="text-zinc-500">7. Finanziatori:</span> <span className="text-zinc-200">{src.funders}</span></div>
      <div><span className="text-zinc-500">8. Collegamenti societari:</span> <span className="text-zinc-200">{src.corporateLinks}</span></div>
      <div><span className="text-zinc-500">9. Tipologia informazioni:</span> <span className="text-zinc-200">{src.informationType}</span></div>
      <div><span className="text-zinc-500">10. Dati disponibili:</span> <span className="text-zinc-200">{src.availableDataTypes}</span></div>
      <div><span className="text-zinc-500">11. Prezzi/listini:</span> <span className="text-zinc-200">{src.pricingAvailability}</span></div>
      <div><span className="text-zinc-500">12. Documenti originali:</span> <span className="text-zinc-200">{src.originalDocsAvailability}</span></div>
      <div><span className="text-zinc-500">13. API ufficiale:</span> <span className="text-zinc-200">{src.officialApi}</span></div>
      <div className="truncate"><span className="text-zinc-500">14. Documentazione:</span> <span className="text-zinc-200">{src.technicalDocsUrl}</span></div>
      <div className="truncate"><span className="text-zinc-500">15. Endpoint:</span> <span className="text-zinc-200">{src.endpointUrl}</span></div>
      <div><span className="text-zinc-500">16. Autenticazione:</span> <span className="text-zinc-200">{src.authSystem}</span></div>
      <div><span className="text-zinc-500">17. Limiti utilizzo:</span> <span className="text-zinc-200">{src.rateLimits}</span></div>
      <div><span className="text-zinc-500">18. Costi accesso:</span> <span className="text-zinc-200">{src.accessCost}</span></div>
      <div><span className="text-zinc-500">19. Licenza e diritti:</span> <span className="text-zinc-200">{src.licenseAndRights}</span></div>
      <div><span className="text-zinc-500">20. Aggiornamento:</span> <span className="text-zinc-200">{src.updateFrequency}</span></div>
      <div><span className="text-zinc-500">21. Acquisizione:</span> <span className="text-zinc-200">{src.acquisitionMethod}</span></div>
      <div><span className="text-zinc-500">22. Attendibilità documentale:</span> <span className="text-zinc-200">{src.documentaryReliability}</span></div>
      <div className="sm:col-span-2"><span className="text-zinc-500">23. Conflitti d’interesse:</span> <span className="text-zinc-200">{src.conflictsOfInterest}</span></div>
      <div className="sm:col-span-2"><span className="text-zinc-500">24. Limiti e lacune:</span> <span className="text-zinc-200">{src.limitationsAndGaps}</span></div>
      <div className="sm:col-span-2"><span className="text-zinc-500">25. Verifica indipendente con:</span> <span className="text-zinc-200">{src.independentVerificationSources.join(', ')}</span></div>
    </div>
  );

  useEffect(() => {
    if (!isOpen && !embedded) return;
    const unsubReports = subscribeToCloudTrackTrickReports((reports) => {
      setSavedReports(reports);
    });
    const unsubKm0 = subscribeToCloudKmZeroProducts((items) => {
      setCloudKmZero(items.filter((i) => i && !i.isDemo));
    });
    const unsubShops = subscribeToCloudShops((items) => {
      setCloudShops(items.filter((i) => i && !i.isDemo));
    });
    const unsubReviews = subscribeToVerifiedReviews((items) => {
      setVerifiedReviews(items);
    });
    return () => {
      unsubReports();
      unsubKm0();
      unsubShops();
      unsubReviews();
    };
  }, [isOpen, embedded]);

  if (!isOpen && !embedded) return null;

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = queryText.trim() || (attachedImage ? `Verifica etichetta: ${attachedImage.name}` : '');
    if (!cleaned) return;

    setIsAnalyzing(true);
    try {
      const unified = collectUnifiedComparatorOffers({
        listings: Array.isArray(listings) ? listings : [],
        kmZeroProducts: cloudKmZero,
        internalMerchants: cloudShops,
        globalProducts: GLOBAL_PHYSICAL_PRODUCTS,
      });
      const cmp = compareOffers({
        offers: unified,
        query: cleaned,
        sector: 'ALL',
        criterion: 'miglior_rapporto_qp',
      });

      const matchedResults = cmp.results;
      const priced = matchedResults
        .map((r) => r.offer.totalEstimatedPi)
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      const lowestTotalPi = priced.length > 0 ? Math.min(...priced) : null;
      const missingDataCount = matchedResults.filter((r) => r.offer.datiMancanti.length > 0).length;

      const matchedSellers = Array.from(
        new Set(matchedResults.map((r) => r.offer.sourceName).filter(Boolean))
      );
      let verifiedReviewTotal = 0;
      let weightedSum = 0;
      for (const seller of matchedSellers) {
        const rep = computeSellerReputation(seller, verifiedReviews);
        if (rep.totalReviews > 0 && rep.averageStars !== null) {
          verifiedReviewTotal += rep.totalReviews;
          weightedSum += rep.averageStars * rep.totalReviews;
        }
      }
      const verifiedReviewAverage =
        verifiedReviewTotal > 0 ? Math.round((weightedSum / verifiedReviewTotal) * 10) / 10 : null;

      const evidenceSummary = {
        matchedOffersCount: matchedResults.length,
        lowestTotalPi,
        missingDataCount,
        verifiedReviewTotal,
        verifiedReviewAverage,
        topMatches: matchedResults.slice(0, 4).map((r) => ({
          title: r.offer.title,
          channelLabel: r.offer.channelLabel,
          sourceName: r.offer.sourceName,
          totalPi: r.offer.totalEstimatedPi,
        })),
      };
      setRealPlatformEvidence(evidenceSummary);

      // Raccoglie offerte interne con immagine reale + ricerche web live in parallelo
      const internalVisuals: WebComparisonItem[] = matchedResults
        .filter((r) => Boolean(toSafeExternalUrl(r.offer.imageUrl)))
        .slice(0, 4)
        .map((r) => ({
          id: `offer-${r.offer.id}`,
          title: r.offer.title,
          keyInfo: `${r.offer.channelLabel} · ${r.offer.sourceName}${
            r.offer.condition ? ` · ${r.offer.condition}` : ''
          }`,
          sourceName: r.offer.sourceName,
          imageUrl: toSafeExternalUrl(r.offer.imageUrl),
          externalUrl: toSafeExternalUrl(r.offer.sourceUrl),
          pricePi:
            typeof r.offer.totalEstimatedPi === 'number' && Number.isFinite(r.offer.totalEstimatedPi)
              ? r.offer.totalEstimatedPi
              : null,
        }));

      const intelPlan = resolveIntelligenceForQuery(cleaned, geoLabel);
      setIntelligencePlan(intelPlan);

      const authHeaders = await getClientAuthHeaders();
      const [webVisuals, aiRes] = await Promise.all([
        fetchDynamicWebComparisons(cleaned),
        fetch(resolveApiUrl('/api/ai/assist'), {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            targetSection: 'TRACKTRICK',
            textPrompt: cleaned,
            context: {
              ...evidenceSummary,
              gpsLocation: gpsLocation ? { lat: gpsLocation.lat, lng: gpsLocation.lng, city: gpsLocation.label } : null,
              attachedImageName: attachedImage?.name || null,
              barcodeEvidence: barcodeProduct
                ? {
                    barcode: barcodeProduct.barcode,
                    productName: barcodeProduct.productName,
                    brands: barcodeProduct.brands,
                    manufacturer: barcodeProduct.manufacturer,
                    origins: barcodeProduct.origins,
                    nutriscoreGrade: barcodeProduct.nutriscoreGrade,
                    ingredientsSnippet: barcodeProduct.ingredientsText
                      ? barcodeProduct.ingredientsText.slice(0, 300)
                      : null,
                  }
                : null,
              intelligenceNetwork: intelPlan.toPromptContext(),
            },
          }),
        }),
      ]);

      setWebComparisons([...internalVisuals, ...webVisuals].slice(0, 6));

      const data = await aiRes.json().catch(() => null);
      if (!aiRes.ok || !data?.analysis) {
        toast.error(
          aiRes.status === 401
            ? 'Accedi con il tuo account per avviare l’analisi Track & Trick AI.'
            : data?.error || 'Analisi Track & Trick non disponibile.'
        );
        return;
      }
      const parsed: TrackTrickAnalysisData = data.analysis;

      const enriched: TrackTrickAnalysisData = {
        ...parsed,
        provider: data?.provider || 'local',
      };
      setAnalysis(enriched);

      await saveTrackTrickReportToCloud({
        entityName: enriched.entityName,
        queryText: cleaned,
        summary: enriched.summary,
        riskScore: enriched.riskScore,
        trueCostHeadline: enriched.trueCost.headline,
        trickHeadline: enriched.trick.headline,
        watchHeadline: enriched.watch.headline,
        actHeadline: enriched.act.headline,
        trackHeadline: enriched.track.headline,
        certifiedHeadline: enriched.certified.headline,
        provider: enriched.provider,
      });
    } catch {
      toast.error('Errore connessione Track & Trick AI');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const isBackdropDimmed = Boolean(
    analysis || isAnalyzing || isIntelPanelOpen || barcodeProduct || isScannerOpen
  );
  const hasSearchedVisualResults = Boolean(
    analysis || barcodeProduct || webComparisons.length > 0
  );

  const handleBodyScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const nextTop = e.currentTarget.scrollTop;
    const prevTop = lastScrollTopRef.current;
    if (nextTop > 40 && nextTop > prevTop + 6) {
      setIntelBarVisible(false);
    } else if (nextTop < prevTop - 6 || nextTop <= 16) {
      setIntelBarVisible(true);
    }
    lastScrollTopRef.current = nextTop;
  };

  const trackTrickBarItems: ShowcaseAutoBarItem[] = [
    {
      id: 'tt_rilevate',
      label: 'Rilevate',
      icon: <Eye className="w-4 h-4 shrink-0" />,
      active: isIntelPanelOpen && intelTab === 'rilevate',
      accent: 'amber',
      onSelect: () => {
        setIsIntelPanelOpen(true);
        setIntelTab('rilevate');
      },
    },
    {
      id: 'tt_categorie',
      label: '35 Categorie',
      icon: <Layers className="w-4 h-4 shrink-0" />,
      active: isIntelPanelOpen && intelTab === 'categorie',
      accent: 'amber',
      onSelect: () => {
        setIsIntelPanelOpen(true);
        setIntelTab('categorie');
      },
    },
    {
      id: 'tt_fonti',
      label: 'Fonti A–F',
      icon: <Globe2 className="w-4 h-4 shrink-0" />,
      active: isIntelPanelOpen && intelTab === 'fonti',
      accent: 'amber',
      onSelect: () => {
        setIsIntelPanelOpen(true);
        setIntelTab('fonti');
      },
    },
    {
      id: 'tt_agenti',
      label: '16 Agenti',
      icon: <Bot className="w-4 h-4 shrink-0" />,
      active: isIntelPanelOpen && intelTab === 'agenti',
      accent: 'amber',
      onSelect: () => {
        setIsIntelPanelOpen(true);
        setIntelTab('agenti');
      },
    },
    {
      id: 'tt_copertura',
      label: 'Copertura',
      icon: <ShieldAlert className="w-4 h-4 shrink-0" />,
      active: isIntelPanelOpen && intelTab === 'copertura',
      accent: 'amber',
      onSelect: () => {
        setIsIntelPanelOpen(true);
        setIntelTab('copertura');
      },
    },
    ...(embedded && onLocateOfferOnMap
      ? [
          {
            id: 'tt_mappa',
            label: 'Mappa 3D',
            icon: <MapPin className="w-4 h-4 shrink-0" />,
            accent: 'emerald' as const,
            onSelect: () => onLocateOfferOnMap(queryText || geoLabel || ''),
          },
        ]
      : []),
    ...(onOpenLocalMarket
      ? [
          {
            id: 'tt_market',
            label: 'Market',
            icon: <CheckCircle2 className="w-4 h-4 shrink-0" />,
            accent: 'emerald' as const,
            onSelect: onOpenLocalMarket,
          },
        ]
      : []),
    ...(onOpenExternalMarket
      ? [
          {
            id: 'tt_esterni',
            label: 'Market Esterni',
            icon: <ExternalLink className="w-4 h-4 shrink-0" />,
            accent: 'amber' as const,
            onSelect: onOpenExternalMarket,
          },
        ]
      : []),
  ];

  return (
    <div
      className={
        embedded
          ? 'relative w-full h-full flex flex-col bg-[#060606] text-white overflow-hidden'
          : 'fixed inset-0 z-50 flex flex-col bg-[#060606] text-white overflow-hidden'
      }
    >
      {/* SFONDO CONDIVISO COLLAGE REALE + 11 BADGE VETTORIALI (attenuato automaticamente in ricerca / sottosezioni) */}
      <TrackTrickCollageBackdrop dimmed={isBackdropDimmed} />

      {/* ================================================================
          FASCIA 1 (IN ALTO): MARCHIO RICONOSCIBILE TRACK & TRICK + BARRA A SCOMPARSA
         ================================================================ */}
      <header className="relative z-20 shrink-0 px-4 pt-3 pb-2.5 bg-gradient-to-r from-[#241a05]/95 via-[#12100a]/95 to-black/95 border-b border-amber-400/25 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-amber-400/18 border border-amber-400/45 flex items-center justify-center shrink-0">
            <svg
              viewBox="0 0 24 24"
              className="w-5 h-5 text-[#fbbf24]"
              fill="none"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="2" />
              <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="2" />
              <path d="M12 12l6-5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-white leading-tight whitespace-nowrap">
              Track <span className="text-[#fbbf24]">&amp;</span> Trick
            </h1>
            <p className="text-xs text-zinc-300 truncate">
              Verifica prezzi, clausole e fonti
            </p>
          </div>
        </div>

        {!embedded && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi Track & Trick"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center bg-transparent border-0 text-zinc-300 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </header>

      <div className="relative z-20 shrink-0">
        <ShowcaseAutoBar
          items={trackTrickBarItems}
          visible={intelBarVisible}
          onReveal={() => setIntelBarVisible(true)}
          onHide={() => setIntelBarVisible(false)}
          ariaLabel="Track & Trick"
          autoRotate={true}
          accentTheme="amber"
        />
      </div>

      {/* CONTENUTO A FASCE */}
      <div
        onScroll={handleBodyScroll}
        className="relative z-10 flex-1 min-h-0 w-full overflow-y-auto overscroll-y-contain touch-pan-y"
      >
        <div className="max-w-4xl w-full min-h-full mx-auto px-4 pt-3 pb-10 flex flex-col justify-between gap-6">
          {analysis && <DisappearingAdBanner placement="tracktrick" countryCode={countryCode} />}

          {/* ================================================================
              FASCIA 2 (AL CENTRO): INTERFACCIA IA + OUTPUT SOLO TESTUALE ESSENZIALE
             ================================================================ */}
          <section className="my-auto w-full max-w-2xl mx-auto space-y-3">
            <div className="p-4 sm:p-5 rounded-3xl bg-black/85 border border-white/15 backdrop-blur-md shadow-2xl space-y-3">
              <div className="text-center">
                <p className="text-xs sm:text-sm font-bold text-white">
                  Verifica prezzi, clausole e fonti reali
                </p>
              </div>

              <form onSubmit={handleAnalyze} className="space-y-2">
                <input
                  type="file"
                  ref={fileInputRef}
                  accept="image/*"
                  capture="environment"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />

                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1 flex items-center">
                    <Search className="w-4 h-4 text-[#fbbf24] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={queryText}
                      onChange={(e) => setQueryText(e.target.value)}
                      placeholder="Prodotto, targa, polizza, bolletta, barcode..."
                      className="w-full pl-9 pr-36 py-2.5 rounded-xl bg-zinc-950 border border-zinc-700 text-xs sm:text-sm text-white placeholder-zinc-500 focus:border-[#fbbf24] focus:outline-none"
                      required={!attachedImage}
                    />

                    <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                      <button
                        type="button"
                        onClick={toggleSpeechRecognition}
                        title={isListening ? 'Ferma microfono' : 'Detta a voce'}
                        className={`p-1.5 rounded-lg border transition-all cursor-pointer ${
                          isListening
                            ? 'bg-red-500/25 border-red-500 text-red-300 animate-pulse'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-[#fbbf24]'
                        }`}
                      >
                        {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        title="Carica foto o etichetta"
                        className={`p-1.5 rounded-lg border transition-all cursor-pointer ${
                          attachedImage
                            ? 'bg-emerald-500/25 border-emerald-500 text-emerald-300'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-[#fbbf24]'
                        }`}
                      >
                        <Camera className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={openBarcodeQrScanner}
                        title="Scanner Barcode & QR"
                        className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-[#fbbf24] transition-all cursor-pointer"
                      >
                        <Barcode className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={handleAcquireGps}
                        disabled={isLocatingGps}
                        title="Posizione GPS reale"
                        className={`p-1.5 rounded-lg border transition-all cursor-pointer ${
                          gpsLocation
                            ? 'bg-sky-500/25 border-sky-500 text-sky-300'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-[#fbbf24]'
                        }`}
                      >
                        {isLocatingGps ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MapPin className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isAnalyzing || (!queryText.trim() && !attachedImage)}
                    className="px-5 py-2.5 rounded-xl bg-[#fbbf24] hover:bg-[#00e65c] text-black text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 shrink-0"
                  >
                    {isAnalyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    <span>{isAnalyzing ? 'Verifica...' : 'Verifica Ora'}</span>
                  </button>
                </div>

                {(attachedImage || gpsLocation || isListening) && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                    {isListening && (
                      <span className="px-2 py-0.5 rounded-md bg-red-950/60 border border-red-500/40 text-red-300 font-mono flex items-center gap-1 animate-pulse">
                        <Mic className="w-3 h-3" /> In ascolto...
                      </span>
                    )}
                    {attachedImage && (
                      <div className="px-2 py-0.5 rounded-md bg-emerald-950/50 border border-emerald-500/40 text-emerald-300 flex items-center gap-1.5">
                        <img src={attachedImage.dataUrl} alt="Etichetta" className="w-4 h-4 object-cover rounded" />
                        <span className="truncate max-w-[140px]">{attachedImage.name}</span>
                        <button
                          type="button"
                          onClick={() => setAttachedImage(null)}
                          className="hover:text-white cursor-pointer ml-1"
                        >
                          ×
                        </button>
                      </div>
                    )}
                    {gpsLocation && (
                      <div className="px-2 py-0.5 rounded-md bg-sky-950/50 border border-sky-500/40 text-sky-300 flex items-center gap-1">
                        <MapPin className="w-3 h-3" />
                        <span>{gpsLocation.label}</span>
                        <button
                          type="button"
                          onClick={() => setGpsLocation(null)}
                          className="hover:text-white cursor-pointer ml-1"
                        >
                          ×
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </form>

              {isLoadingBarcode && (
                <div className="p-2.5 rounded-xl bg-zinc-900/80 border border-amber-500/30 flex items-center gap-2 text-xs text-amber-300">
                  <Loader2 className="w-4 h-4 animate-spin text-[#fbbf24]" />
                  <span>Ricerca codice a barre nei database aperti...</span>
                </div>
              )}

              {/* OUTPUT IA SOLO TESTUALE ESSENZIALE */}
              {analysis && (
                <div id="track-trick-ai-text-output" className="space-y-3 pt-2 border-t border-white/10">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-sm sm:text-base font-black text-white truncate">
                        {analysis.entityName}
                      </h2>
                      <p className="text-xs text-zinc-300 mt-0.5 line-clamp-2">{analysis.summary}</p>
                    </div>
                    <span
                      className={`text-xs font-mono font-black shrink-0 px-2 py-1 rounded-lg border ${
                        (realPlatformEvidence?.matchedOffersCount || 0) > 0
                          ? 'text-emerald-300 border-emerald-500/40 bg-emerald-950/40'
                          : analysis.riskScore >= 65
                          ? 'text-red-300 border-red-500/40 bg-red-950/40'
                          : 'text-[#fbbf24] border-amber-500/40 bg-amber-950/40'
                      }`}
                    >
                      {(realPlatformEvidence?.matchedOffersCount || 0) > 0
                        ? 'Confronto Neutrale'
                        : `Attenzione ${analysis.riskScore}%`}
                    </span>
                  </div>

                  {/* Output testuale sintetico sui 6 pilastri essenziali */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
                    <div className="p-2.5 rounded-xl bg-zinc-950/90 border border-zinc-800 space-y-1">
                      <div className="flex items-center gap-1.5 font-black text-[#fbbf24]">
                        <Coins className="w-3.5 h-3.5" />
                        <span>TrueCost · Costi</span>
                      </div>
                      <div className="font-bold text-white">{analysis.trueCost.headline}</div>
                      <ul className="space-y-0.5 text-zinc-300">
                        {analysis.trueCost.points.slice(0, 2).map((pt, i) => (
                          <li key={i}>• {pt}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="p-2.5 rounded-xl bg-zinc-950/90 border border-zinc-800 space-y-1">
                      <div className="flex items-center gap-1.5 font-black text-red-400">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Trick · Clausole</span>
                      </div>
                      <div className="font-bold text-white">{analysis.trick.headline}</div>
                      <ul className="space-y-0.5 text-zinc-300">
                        {analysis.trick.points.slice(0, 2).map((pt, i) => (
                          <li key={i}>• {pt}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="p-2.5 rounded-xl bg-zinc-950/90 border border-zinc-800 space-y-1">
                      <div className="flex items-center gap-1.5 font-black text-amber-300">
                        <Eye className="w-3.5 h-3.5" />
                        <span>Watch · Segnali</span>
                      </div>
                      <div className="font-bold text-white">{analysis.watch.headline}</div>
                      <ul className="space-y-0.5 text-zinc-300">
                        {analysis.watch.points.slice(0, 2).map((pt, i) => (
                          <li key={i}>• {pt}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="p-2.5 rounded-xl bg-zinc-950/90 border border-zinc-800 space-y-1">
                      <div className="flex items-center gap-1.5 font-black text-sky-400">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Act · Cosa Fare</span>
                      </div>
                      <div className="font-bold text-white">{analysis.act.headline}</div>
                      <ul className="space-y-0.5 text-zinc-300">
                        {analysis.act.points.slice(0, 2).map((pt, i) => (
                          <li key={i}>• {pt}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="p-2.5 rounded-xl bg-zinc-950/90 border border-zinc-800 space-y-1">
                      <div className="flex items-center gap-1.5 font-black text-violet-300">
                        <Clock className="w-3.5 h-3.5" />
                        <span>Track (Andamento Nel Tempo)</span>
                      </div>
                      <div className="font-bold text-white">{analysis.track.headline}</div>
                      <ul className="space-y-0.5 text-zinc-300">
                        {analysis.track.points.slice(0, 2).map((pt, i) => (
                          <li key={i}>• {pt}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="p-2.5 rounded-xl bg-zinc-950/90 border border-zinc-800 space-y-1">
                      <div className="flex items-center gap-1.5 font-black text-emerald-300">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Certified (Verifiche Documentabili)</span>
                      </div>
                      <div className="font-bold text-white">{analysis.certified.headline}</div>
                      <ul className="space-y-0.5 text-zinc-300">
                        {analysis.certified.points.slice(0, 2).map((pt, i) => (
                          <li key={i}>• {pt}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {analysis.multiModelArbitrage && (
                    <div className="px-2.5 py-2 rounded-xl bg-zinc-950/90 border border-purple-500/30 grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-[10px]">
                      <div className="truncate">
                        <span className="font-bold text-emerald-400 mr-1">Consenso:</span>
                        <span className="text-zinc-300">
                          {analysis.multiModelArbitrage.consensus[0] || 'Allineato'}
                        </span>
                      </div>
                      <div className="truncate">
                        <span className="font-bold text-amber-400 mr-1">Rilievi:</span>
                        <span className="text-zinc-300">
                          {analysis.multiModelArbitrage.challenges[0] || 'Nessuno'}
                        </span>
                      </div>
                      <div className="truncate">
                        <span className="font-bold text-zinc-400 mr-1">Da verificare:</span>
                        <span className="text-zinc-400">
                          {analysis.multiModelArbitrage.unverified[0] || 'Completo'}
                        </span>
                      </div>
                    </div>
                  )}

                  {realPlatformEvidence && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-[11px]">
                      <span className="text-zinc-300">
                        Riscontri interni: <strong className="text-white">{realPlatformEvidence.matchedOffersCount}</strong>
                      </span>
                      <span className="text-[#fbbf24] font-mono font-bold">
                        {realPlatformEvidence.lowestTotalPi !== null
                          ? (() => {
                              const formatted = formatOfferPrice(realPlatformEvidence.lowestTotalPi, pricingQuote);
                              return formatted.localText
                                ? `Min ${formatted.localText} (${formatted.piText})`
                                : `Min ${formatted.piText}`;
                            })()
                          : 'Solo fonti web'}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Rete Fonti Indipendenti compatta espandibile */}
              <div className="rounded-xl bg-zinc-950/90 border border-zinc-800 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setIsIntelPanelOpen((prev) => !prev)}
                  aria-expanded={isIntelPanelOpen}
                  className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-zinc-900/70 transition-colors cursor-pointer"
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <Globe2 className="w-4 h-4 text-[#fbbf24] shrink-0" />
                    <span className="text-[11px] font-bold text-zinc-200 truncate">
                      Fonti Indipendenti · {activeIntelPlan.relevantSources.length} fonti
                    </span>
                  </div>
                  <span className="flex items-center gap-1 shrink-0 text-[10px] font-mono text-amber-300">
                    {isIntelPanelOpen ? 'Chiudi' : 'Fonti'}
                    {isIntelPanelOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </span>
                </button>

                {isIntelPanelOpen && (
                  <div className="border-t border-zinc-800 space-y-3 py-3">
                    <div className="px-3 space-y-3">

                    {intelTab === 'rilevate' && (
                      <div className="space-y-2 text-[11px]">
                        <div className="flex flex-wrap gap-1.5">
                          {activeIntelPlan.matchedCategories.map((cat) => (
                            <span
                              key={cat.id}
                              className="px-2 py-0.5 rounded-lg border border-emerald-500/30 bg-emerald-950/30 text-emerald-200 text-[10px]"
                            >
                              #{cat.number} {cat.label}
                            </span>
                          ))}
                        </div>
                        <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                          {activeIntelPlan.relevantSources.map((src) => {
                            const expanded = selectedSourceId === src.id;
                            return (
                              <div key={src.id} className="p-2 rounded-xl bg-zinc-900/70 border border-zinc-800">
                                <button
                                  type="button"
                                  onClick={() => setSelectedSourceId(expanded ? null : src.id)}
                                  className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                                >
                                  <span className="font-bold text-white truncate">{src.name}</span>
                                  <span className={`px-1.5 py-0.5 rounded border text-[9px] font-mono shrink-0 ${statusTone(src.documentaryReliability)}`}>
                                    {src.documentaryReliability}
                                  </span>
                                </button>
                                {expanded && renderMandatoryCard(src)}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {intelTab === 'categorie' && (
                      <div className="space-y-2 text-[11px]">
                        <div className="flex flex-wrap gap-2">
                          <input
                            type="text"
                            value={categoryFilter}
                            onChange={(e) => setCategoryFilter(e.target.value)}
                            placeholder="Filtra 35 categorie..."
                            className="flex-1 px-2.5 py-1 rounded-lg bg-black border border-zinc-800 text-[11px] text-white"
                          />
                          <button
                            type="button"
                            onClick={() => setOnlyUncoveredCats((v) => !v)}
                            className="px-2.5 py-1 rounded-lg text-[10px] font-bold border border-zinc-700 bg-zinc-900 text-amber-300 cursor-pointer"
                          >
                            Scoperte ({uncoveredCategoriesCount})
                          </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-56 overflow-y-auto pr-1">
                          {GLOBAL_ECONOMIC_CATEGORIES.filter((c) => {
                            if (onlyUncoveredCats && c.appCoverageStatus !== 'scoperta') return false;
                            const q = categoryFilter.trim().toLowerCase();
                            return !q || c.label.toLowerCase().includes(q);
                          }).map((cat) => (
                            <div key={cat.id} className="p-2 rounded-lg bg-zinc-900/60 border border-zinc-800 text-[10px]">
                              <span className="font-bold text-white">{cat.number}. {cat.label}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {intelTab === 'fonti' && (
                      <div className="space-y-2 text-[11px]">
                        <div className="flex flex-wrap gap-1.5">
                          <input
                            type="text"
                            value={sourceSearch}
                            onChange={(e) => setSourceSearch(e.target.value)}
                            placeholder="Cerca fonte..."
                            className="flex-1 px-2.5 py-1 rounded-lg bg-black border border-zinc-800 text-[11px] text-white"
                          />
                          <button
                            type="button"
                            onClick={() => setSourceFamilyFilter('ALL')}
                            className="px-2 py-1 rounded-lg text-[10px] font-mono border border-zinc-700 bg-zinc-900 text-zinc-200 cursor-pointer"
                          >
                            Tutte
                          </button>
                        </div>
                        <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                          {GLOBAL_INTELLIGENCE_SOURCES.filter((s) => {
                            if (sourceFamilyFilter !== 'ALL' && s.family !== sourceFamilyFilter) return false;
                            const q = sourceSearch.trim().toLowerCase();
                            return !q || s.name.toLowerCase().includes(q) || s.country.toLowerCase().includes(q);
                          }).map((src) => {
                            const expanded = selectedSourceId === src.id;
                            return (
                              <div key={src.id} className="p-2 rounded-lg bg-zinc-900/70 border border-zinc-800">
                                <button
                                  type="button"
                                  onClick={() => setSelectedSourceId(expanded ? null : src.id)}
                                  className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                                >
                                  <span className="font-bold text-white">{src.name}</span>
                                  <span className="text-[9px] font-mono text-zinc-400">{src.country}</span>
                                </button>
                                {expanded && renderMandatoryCard(src)}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {intelTab === 'agenti' && (
                      <div className="space-y-2 text-[10px] max-h-56 overflow-y-auto pr-1">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {OVERSIGHT_AI_ROLES.map((role) => (
                            <div key={role.id} className="p-2 rounded-lg bg-zinc-900/70 border border-zinc-800">
                              <span className="font-black text-[#fbbf24] block">{role.code} – {role.label}</span>
                            </div>
                          ))}
                          {SPECIALIZED_RESEARCH_AGENTS.slice(0, 8).map((ag) => (
                            <div key={ag.id} className="p-2 rounded-lg bg-zinc-900/50 border border-zinc-800">
                              <span className="font-bold text-white block">{ag.name}</span>
                              <span className="text-zinc-400">{ag.specialization}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {intelTab === 'copertura' && (
                      <div className="space-y-2 text-[10px] text-zinc-300">
                        <div>
                          Fonti informative: {informationalSourcesCount} · Canali commerciali: {marketplaceChannelsAudit.length} ({repeatedMarketplaceOperators.length} multi-Paese) · Duplicati: {duplicateFindings.length}
                        </div>
                        <div className="p-2 rounded-lg bg-zinc-900/60 border border-zinc-800">
                          {TRACK_TRICK_VERIFICATION_PERIMETER.included[0]}
                        </div>
                        <div className="flex items-center gap-2 text-zinc-400">
                          <Database className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                          <span>Motori discovery: {SEARCH_DISCOVERY_ENGINES.length}</span>
                          <Layers className="w-3.5 h-3.5 text-[#fbbf24] shrink-0" />
                          <span>Famiglie A–F: {SOURCE_FAMILIES.length}</span>
                          <Bot className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                          <span>Agenti: {SPECIALIZED_RESEARCH_AGENTS.length}</span>
                          <ShieldAlert className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                          <span>Perimetro verificato</span>
                        </div>
                      </div>
                    )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* ================================================================
              FASCIA 3 (IN BASSO — VISIBILE SOLO DOPO LA RICERCA):
              IMMAGINI REALI DAL WEB PER CONFRONTO + INFO SINTETICHE + VALUTA REALE / π
             ================================================================ */}
          {hasSearchedVisualResults ? (
            <section
              id="track-trick-web-comparison-band"
              className="w-full space-y-2.5 p-4 rounded-3xl bg-black/85 border border-white/15 backdrop-blur-md shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-black text-white">
                  Confronto Reale Web &amp; Offerte ({webComparisons.length + (barcodeProduct ? 1 : 0)})
                </span>
                <span className="text-[10px] font-mono text-[#fbbf24]">
                  {pricingQuote?.localEquivalent?.currency
                    ? `Valuta locale (${pricingQuote.localEquivalent.currency}) / π`
                    : 'Prezzi in Pi Coin (π)'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {barcodeProduct && (
                  <div className="rounded-2xl bg-zinc-950 border border-amber-500/40 overflow-hidden flex flex-col">
                    {barcodeProduct.imageUrl && (
                      <div className="w-full h-32 bg-black overflow-hidden">
                        <img
                          src={barcodeProduct.imageUrl}
                          alt={barcodeProduct.productName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain"
                        />
                      </div>
                    )}
                    <div className="p-3 space-y-1 flex-1 flex flex-col justify-between">
                      <div>
                        <span className="text-[9px] font-mono text-amber-300 uppercase">
                          Barcode · {barcodeProduct.barcode}
                        </span>
                        <h3 className="text-xs font-black text-white line-clamp-1">
                          {barcodeProduct.productName}
                        </h3>
                        <p className="text-[11px] text-zinc-400 line-clamp-2">
                          {barcodeProduct.brands || barcodeProduct.manufacturer || 'Database aperto'}
                        </p>
                      </div>
                      <span className="text-[11px] font-mono font-bold text-[#00ff66]">
                        {barcodeProduct.nutriscoreGrade
                          ? `Nutri-Score ${barcodeProduct.nutriscoreGrade.toUpperCase()}`
                          : barcodeProduct.sourceDatabase}
                      </span>
                    </div>
                  </div>
                )}

                {webComparisons.map((item) => {
                  const formatted = formatOfferPrice(item.pricePi, pricingQuote);
                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl bg-zinc-950 border border-zinc-800 overflow-hidden flex flex-col"
                    >
                      {item.imageUrl && (
                        <div className="w-full h-32 bg-zinc-900 overflow-hidden">
                          <img
                            src={item.imageUrl}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).style.display = 'none';
                            }}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}
                      <div className="p-3 space-y-1.5 flex-1 flex flex-col justify-between">
                        <div className="space-y-0.5">
                          <span className="text-[9px] font-mono text-zinc-400 truncate block">
                            {item.sourceName}
                          </span>
                          <h3 className="text-xs font-black text-white line-clamp-1">{item.title}</h3>
                          <p className="text-[11px] text-zinc-300 line-clamp-2">{item.keyInfo}</p>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-zinc-900">
                          <div className="text-[11px] font-mono font-bold">
                            {formatted.localText ? (
                              <span className="text-[#fbbf24]">
                                {formatted.localText}{' '}
                                <span className="text-zinc-400">({formatted.piText})</span>
                              </span>
                            ) : (
                              <span className="text-[#fbbf24]">{formatted.piText}</span>
                            )}
                          </div>

                          {item.externalUrl && (
                            <a
                              href={item.externalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[10px] font-bold text-sky-300 hover:text-white inline-flex items-center gap-1 shrink-0"
                            >
                              <span>Fonte</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {savedReports.length > 0 && (
                <div className="pt-2 border-t border-zinc-800 flex flex-wrap gap-2 text-[10px] text-zinc-400">
                  <span>Verifiche salvate: {savedReports.length}</span>
                </div>
              )}
            </section>
          ) : (
            <div aria-hidden="true" className="h-4 shrink-0" />
          )}
        </div>
      </div>

      {/* Modal Scanner Fotocamera Live (Codice a barre EAN / QR Code nativo sul dispositivo) */}
      {isScannerOpen && (
        <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex flex-col items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-zinc-950 border border-zinc-800 overflow-hidden shadow-2xl space-y-3 p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Barcode className="w-4 h-4 text-[#fbbf24]" />
                <span className="text-xs font-black text-white">Scanner Codice a Barre &amp; QR</span>
              </div>
              <button
                type="button"
                onClick={closeScanner}
                className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative w-full aspect-square rounded-xl overflow-hidden bg-black flex items-center justify-center border border-zinc-800">
              <video
                ref={scannerVideoRef}
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-8 border-2 border-dashed border-[#00ff66] rounded-xl pointer-events-none flex items-center justify-center">
                <div className="w-full h-0.5 bg-[#00ff66]/80 animate-pulse" />
              </div>
            </div>

            <button
              type="button"
              onClick={closeScanner}
              className="w-full py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-300 font-bold hover:text-white cursor-pointer"
            >
              Annulla Scansione
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
