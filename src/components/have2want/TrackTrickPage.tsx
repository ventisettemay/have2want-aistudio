import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Radar,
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
  QrCode,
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
import PageHeader from './PageHeader';
import DisappearingAdBanner from './DisappearingAdBanner';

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

interface TrackTrickPageProps {
  isOpen?: boolean;
  onClose?: () => void;
  embedded?: boolean;
  onOpenLocalMarket?: () => void;
  onOpenExternalMarket?: () => void;
  initialQuery?: string;
  initialQueryTrigger?: number;
  geoLabel?: string;
  listings?: any[];
  onLocateOfferOnMap?: (query: string) => void;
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
  const [intelligencePlan, setIntelligencePlan] = useState<ResolvedIntelligencePlan | null>(null);
  const [isIntelPanelOpen, setIsIntelPanelOpen] = useState(false);
  const [intelTab, setIntelTab] = useState<'rilevate' | 'categorie' | 'fonti' | 'agenti' | 'copertura'>('rilevate');
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [onlyUncoveredCats, setOnlyUncoveredCats] = useState(false);
  const [sourceFamilyFilter, setSourceFamilyFilter] = useState<'ALL' | SourceFamilyId>('ALL');
  const [sourceSearch, setSourceSearch] = useState('');

  // === INGRESSI MULTIMODALI DIRETTI SUL DISPOSITIVO UTENTE (100% client-side, zero carico server) ===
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
        toast.success(`🏷️ Riscontro Open Facts: ${res.productName} (${res.brands || 'Marchio'})`);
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

  // 1. Voce (Microfono / Web Speech API)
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
      rec.lang = navigator.language || 'it-IT';
      rec.onstart = () => {
        setIsListening(true);
        toast.info('🎤 In ascolto... parla pure');
      };
      rec.onresult = (evt: any) => {
        const text = evt.results?.[0]?.[0]?.transcript || '';
        if (text.trim()) {
          setQueryText((prev) => (prev ? `${prev} ${text.trim()}` : text.trim()));
          toast.success(`🎤 Trascritto: "${text.trim()}"`);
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

  // 2. Foto / Etichetta / Documento (elaborato in locale nel browser)
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      const dataUrl = evt.target?.result as string;
      setAttachedImage({ name: file.name, dataUrl });
      toast.success(`📷 Foto acquisita: ${file.name}`);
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

  // Segnale audio leggero quando rileva un codice a barre / QR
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
      // audio feedback opzionale
    }
  };

  // 3. Scanner Fotocamera Reale (Codice a barre EAN-13 / UPC / QR Code)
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

      // Rilevamento continuo con BarcodeDetector standard nativo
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
                toast.success(`🏷️ Codice rilevato (${barcodes[0].format}): ${codeVal}`);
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
        toast.info('Fotocamera attiva: inquadra il codice o inseriscilo se il browser non supporta la decodifica automatica.');
      }
    } catch {
      toast.error('Accesso fotocamera negato o non disponibile.');
      setIsScannerOpen(false);
    }
  };

  // 4. GPS Reale con controllo anti-zero e reverse geocoding libero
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
          toast.error('Coordinate GPS nulle o non valide (0,0): posizione non acquisita.');
          return;
        }
        let city = `${lat}, ${lng}`;
        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`, {
            headers: { 'Accept': 'application/json' },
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
        toast.success(`📍 Posizione GPS reale: ${city}`);
      },
      (err) => {
        setIsLocatingGps(false);
        if (err.code === 1) {
          toast.error('Permesso GPS negato dal browser. Consenti la posizione per localizzarti.');
        } else if (err.code === 3) {
          toast.error('Timeout rilevamento GPS (segnale debole). Riprova.');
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

      const intelPlan = resolveIntelligenceForQuery(cleaned, geoLabel);
      setIntelligencePlan(intelPlan);

      const authHeaders = await getClientAuthHeaders();
      const res = await fetch(resolveApiUrl('/api/ai/assist'), {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          targetSection: 'TRACKTRICK',
          textPrompt: cleaned,
          context: {
            ...evidenceSummary,
            gpsLocation: gpsLocation ? { lat: gpsLocation.lat, lng: gpsLocation.lng, city: gpsLocation.label } : null,
            attachedImageName: attachedImage?.name || null,
            barcodeEvidence: barcodeProduct ? {
              barcode: barcodeProduct.barcode,
              productName: barcodeProduct.productName,
              brands: barcodeProduct.brands,
              manufacturer: barcodeProduct.manufacturer,
              origins: barcodeProduct.origins,
              nutriscoreGrade: barcodeProduct.nutriscoreGrade,
              ingredientsSnippet: barcodeProduct.ingredientsText ? barcodeProduct.ingredientsText.slice(0, 300) : null,
            } : null,
            intelligenceNetwork: intelPlan.toPromptContext(),
          },
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.analysis) {
        toast.error(
          res.status === 401
            ? 'Accedi con il tuo account per avviare l’analisi Track&Trick AI.'
            : data?.error || 'Analisi TrackTrick non disponibile.'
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
      toast.error('Errore connessione TrackTrick AI');
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div
      className={
        embedded
          ? 'w-full h-full bg-[#0a0800] text-white flex flex-col overflow-y-auto'
          : 'fixed inset-0 z-50 pt-16 bg-zinc-950/95 backdrop-blur-md text-white flex flex-col overflow-y-auto'
      }
    >
      {embedded && (
        <div
          data-page="tracktrick"
          className="relative w-full border-b border-amber-500/25 bg-gradient-to-b from-amber-500/10 via-[#0a0800] to-[#0a0800] px-4 pt-4 pb-3"
        >
          <div className="max-w-3xl w-full mx-auto flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[10px] font-mono uppercase tracking-[0.25em] text-amber-400/80">
                Pagina 8 · Radar antifrode &amp; Trasparenza
              </div>
              <div className="text-sm sm:text-base font-black tracking-wide text-white truncate">
                Track <span className="text-amber-400">&amp;</span> Trick
              </div>
              <div className="text-[10px] font-mono text-zinc-400 truncate">
                Tra Prodotti del Mondo e Market esterni · track, trick, act
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {onLocateOfferOnMap && (
                <button
                  type="button"
                  onClick={() => onLocateOfferOnMap(queryText || geoLabel || '')}
                  className="px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-[10px] font-black text-[#00ff66] hover:border-[#00ff66] cursor-pointer"
                >
                  📍 Mappa
                </button>
              )}
              {onOpenLocalMarket && (
                <button
                  type="button"
                  onClick={onOpenLocalMarket}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[10px] font-black text-emerald-300 hover:border-emerald-400 cursor-pointer"
                >
                  ← Market interno
                </button>
              )}
              {onOpenExternalMarket && (
                <button
                  type="button"
                  onClick={onOpenExternalMarket}
                  className="px-2.5 py-1.5 rounded-lg bg-orange-500/10 border border-orange-500/30 text-[10px] font-black text-orange-300 hover:border-orange-400 cursor-pointer"
                >
                  Market esterni →
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="max-w-3xl w-full mx-auto px-4 pt-4 pb-10 space-y-4">
        {!embedded && (
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <svg
                viewBox="0 0 24 24"
                className="w-6 h-6 shrink-0 text-[#fbbf24]"
                fill="none"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="2" opacity="0.65" />
                <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="2" />
                <path d="M12 12l6-5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-base sm:text-lg font-black tracking-wider text-white">
                    Track<span className="text-[#fbbf24]">Trick</span>
                  </h1>
                  <span className="text-[10px] font-mono font-bold text-[#fbbf24]">
                    RADAR ANTIFRODE
                  </span>
                </div>
                <p className="text-[11px] font-mono tracking-widest text-zinc-400">
                  TRACK. TRICK. ACT. · Trasparenza e svelamento costi nascosti
                </p>
              </div>
            </div>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Chiudi TrackTrick AI"
                className="p-2 bg-transparent border-0 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        <DisappearingAdBanner placement="tracktrick" />

        {/* Input ricerca multimodale: Tastiera, Voce, Foto, Codice a barre/QR, GPS reale */}
        <form onSubmit={handleAnalyze} className="space-y-2">
          {/* Hidden input per scatto foto / galleria */}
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
                placeholder="Inserisci o scansiona prodotto, etichetta, bolletta, barcode..."
                className="w-full pl-9 pr-36 py-2.5 rounded-xl bg-black border border-zinc-800 text-xs sm:text-sm text-white placeholder-zinc-500 focus:border-[#fbbf24] focus:outline-none"
                required={!attachedImage}
              />

              {/* Bottoni hardware integrati (100% sul dispositivo utente) */}
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                {/* 1. Voce / Microfono */}
                <button
                  type="button"
                  onClick={toggleSpeechRecognition}
                  title={isListening ? 'Ferma microfono' : 'Detta a voce (Web Speech)'}
                  className={`p-1.5 rounded-lg border transition-all cursor-pointer ${
                    isListening
                      ? 'bg-red-500/25 border-red-500 text-red-300 animate-pulse'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-[#fbbf24] hover:border-zinc-700'
                  }`}
                >
                  {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                </button>

                {/* 2. Foto / Etichetta */}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Scatta foto o carica etichetta da galleria"
                  className={`p-1.5 rounded-lg border transition-all cursor-pointer ${
                    attachedImage
                      ? 'bg-emerald-500/25 border-emerald-500 text-emerald-300'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-[#fbbf24] hover:border-zinc-700'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" />
                </button>

                {/* 3. Barcode & QR Scanner Live */}
                <button
                  type="button"
                  onClick={openBarcodeQrScanner}
                  title="Scanner fotocamera per Codice a barre EAN e QR"
                  className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-[#fbbf24] hover:border-zinc-700 transition-all cursor-pointer"
                >
                  <Barcode className="w-3.5 h-3.5" />
                </button>

                {/* 4. GPS Reale */}
                <button
                  type="button"
                  onClick={handleAcquireGps}
                  disabled={isLocatingGps}
                  title="Rileva posizione GPS reale (mai 0,0)"
                  className={`p-1.5 rounded-lg border transition-all cursor-pointer ${
                    gpsLocation
                      ? 'bg-sky-500/25 border-sky-500 text-sky-300'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-[#fbbf24] hover:border-zinc-700'
                  }`}
                >
                  {isLocatingGps ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MapPin className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isAnalyzing || (!queryText.trim() && !attachedImage)}
              className="px-5 py-2.5 rounded-xl bg-[#fbbf24] hover:bg-[#00e65c] text-black text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 shrink-0 shadow-lg shadow-[#fbbf24]/20"
            >
              {isAnalyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              <span>{isAnalyzing ? 'Scansione in corso...' : 'Scansiona Trucco'}</span>
            </button>
          </div>

          {/* Badges contestuali degli ingressi hardware acquisiti */}
          {(attachedImage || gpsLocation || isListening) && (
            <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
              {isListening && (
                <span className="px-2 py-0.5 rounded-md bg-red-950/60 border border-red-500/40 text-red-300 font-mono flex items-center gap-1 animate-pulse">
                  <Mic className="w-3 h-3" /> Microfono attivo: parla...
                </span>
              )}
              {attachedImage && (
                <div className="px-2 py-0.5 rounded-md bg-emerald-950/50 border border-emerald-500/40 text-emerald-300 flex items-center gap-1.5">
                  <img src={attachedImage.dataUrl} alt="Thumbnail" className="w-4 h-4 object-cover rounded" />
                  <span className="truncate max-w-[140px]">{attachedImage.name}</span>
                  <button
                    type="button"
                    onClick={() => setAttachedImage(null)}
                    className="hover:text-white cursor-pointer ml-1"
                    title="Rimuovi foto"
                  >
                    ×
                  </button>
                </div>
              )}
              {gpsLocation && (
                <div className="px-2 py-0.5 rounded-md bg-sky-950/50 border border-sky-500/40 text-sky-300 flex items-center gap-1">
                  <MapPin className="w-3 h-3" />
                  <span>GPS: {gpsLocation.label}</span>
                  <button
                    type="button"
                    onClick={() => setGpsLocation(null)}
                    className="hover:text-white cursor-pointer ml-1"
                    title="Rimuovi posizione"
                  >
                    ×
                  </button>
                </div>
              )}
            </div>
          )}
        </form>

        {/* Riscontro Live Open Food Facts / Beauty Facts (Zero costi, globale, client-side) */}
        {isLoadingBarcode && (
          <div className="p-3 rounded-2xl bg-zinc-900/70 border border-amber-500/30 flex items-center gap-2.5 text-xs text-amber-300">
            <Loader2 className="w-4 h-4 animate-spin text-[#fbbf24]" />
            <span>Interrogazione database mondiali aperti (Open Food Facts / Open Beauty Facts)...</span>
          </div>
        )}

        {barcodeProduct && (
          <div className="p-3.5 rounded-2xl bg-gradient-to-r from-zinc-900 via-zinc-900/90 to-amber-950/20 border border-amber-500/40 space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                {barcodeProduct.imageUrl ? (
                  <img
                    src={barcodeProduct.imageUrl}
                    alt={barcodeProduct.productName}
                    className="w-12 h-12 object-contain rounded-lg bg-black border border-zinc-800 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-lg bg-black border border-zinc-800 flex items-center justify-center shrink-0 text-amber-400">
                    <Barcode className="w-6 h-6" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-[9px] font-mono text-amber-300">
                      🏷️ Barcode: {barcodeProduct.barcode}
                    </span>
                    <span className="text-[10px] font-mono text-zinc-400">
                      Fonte: {barcodeProduct.sourceDatabase}
                    </span>
                    {barcodeProduct.nutriscoreGrade && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-950 border border-emerald-500/40 text-[9px] font-black uppercase text-emerald-300">
                        Nutri-Score: {barcodeProduct.nutriscoreGrade}
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-black text-white truncate mt-0.5">
                    {barcodeProduct.productName}
                  </div>
                  {barcodeProduct.brands && (
                    <div className="text-xs text-zinc-300">
                      Marchio commerciale: <span className="font-semibold text-white">{barcodeProduct.brands}</span>
                    </div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBarcodeProduct(null)}
                className="text-zinc-400 hover:text-white text-xs cursor-pointer p-1"
                title="Chiudi scheda prodotto"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] pt-1 border-t border-zinc-800/80">
              <div className="space-y-1">
                <div>
                  <span className="text-zinc-500">Fabbrica / Stabilimento reale:</span>{' '}
                  <span className="font-medium text-amber-300">
                    {barcodeProduct.manufacturer || 'Non specificato in etichetta'}
                  </span>
                </div>
                <div>
                  <span className="text-zinc-500">Origine ingredienti dichiarata:</span>{' '}
                  <span className="text-zinc-200">
                    {barcodeProduct.origins || 'Dichiarazione generale'}
                  </span>
                </div>
              </div>
              <div className="space-y-1">
                {barcodeProduct.labels.length > 0 && (
                  <div>
                    <span className="text-zinc-500">Certificazioni / Etichette:</span>{' '}
                    <span className="text-emerald-300">{barcodeProduct.labels.join(', ')}</span>
                  </div>
                )}
                {barcodeProduct.ingredientsText && (
                  <div className="text-zinc-400 line-clamp-2">
                    <span className="text-zinc-500">Ingredienti:</span> {barcodeProduct.ingredientsText}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-zinc-800/80">
              <div className="text-[10px] text-zinc-400">
                Dati aperti globali · zero costi · elaborazione sul dispositivo
              </div>
              <button
                type="button"
                onClick={(e) => {
                  if (!queryText.trim() && barcodeProduct.productName) {
                    setQueryText(`${barcodeProduct.productName} ${barcodeProduct.brands || ''}`.trim());
                  }
                  handleAnalyze(e);
                }}
                className="px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-black text-xs font-black cursor-pointer flex items-center gap-1 shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Avvia Audit Trucco su questo Prodotto</span>
              </button>
            </div>
          </div>
        )}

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
                {/* Mirino ottico */}
                <div className="absolute inset-8 border-2 border-dashed border-[#00ff66] rounded-xl pointer-events-none flex items-center justify-center">
                  <div className="w-full h-0.5 bg-[#00ff66]/60 animate-pulse" />
                </div>
              </div>

              <div className="text-[11px] text-center text-zinc-400 space-y-1">
                <div>Inquadra il codice a barre EAN sul retro del prodotto o un codice QR.</div>
                <div className="text-[10px] font-mono text-zinc-500">
                  Elaborato a 60 fps sul tuo dispositivo · Nessuna immagine inviata al server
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

        {/* Canali di Soluzione Diretti: Offerte Locali Pi Coin vs Cataloghi Esteri Affiliati */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => {
              if (onOpenLocalMarket) onOpenLocalMarket();
              else if (onClose) onClose();
            }}
            className="p-3 rounded-2xl bg-gradient-to-r from-emerald-950/60 to-zinc-900 border border-emerald-500/30 hover:border-[#fbbf24] flex items-center justify-between text-left group transition-all cursor-pointer"
          >
            <div className="space-y-0.5">
              <span className="text-[10px] font-mono text-[#fbbf24] uppercase font-bold block">
                Circuito Interno Pi Network
              </span>
              <span className="text-xs font-black text-white group-hover:text-[#fbbf24] transition-colors">
                Negozi Locali &amp; Annunci P2P (π)
              </span>
              <p className="text-[10px] text-zinc-400">Prezzi trasparenti in Pi Coin sul Globo e Km0</p>
            </div>
            <span className="text-xs font-bold text-[#fbbf24] group-hover:translate-x-1 transition-transform">
              →
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (onOpenExternalMarket) onOpenExternalMarket();
              else if (onClose) onClose();
            }}
            className="p-3 rounded-2xl bg-gradient-to-r from-purple-950/40 to-zinc-900 border border-purple-500/30 hover:border-purple-400 flex items-center justify-between text-left group transition-all cursor-pointer"
          >
            <div className="space-y-0.5">
              <span className="text-[10px] font-mono text-purple-300 uppercase font-bold block">
                Canale Esterno Tracciato
              </span>
              <span className="text-xs font-black text-white group-hover:text-purple-300 transition-colors">
                Cataloghi Affiliati Mondiali
              </span>
              <p className="text-[10px] text-zinc-400">Verifica offerta sui marketplace internazionali</p>
            </div>
            <span className="text-xs font-bold text-purple-300 group-hover:translate-x-1 transition-transform">
              →
            </span>
          </button>
        </div>

        {/* Pannello a scomparsa: Rete Mondiale Fonti Indipendenti (integrata con True Cost esistente) */}
        <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 overflow-hidden">
          <button
            type="button"
            onClick={() => setIsIntelPanelOpen((prev) => !prev)}
            aria-expanded={isIntelPanelOpen}
            className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-zinc-900/70 transition-colors cursor-pointer"
          >
            <div className="min-w-0 flex items-center gap-2">
              <Globe2 className="w-4 h-4 text-[#fbbf24] shrink-0" />
              <div className="min-w-0">
                <div className="text-[11px] font-black text-white truncate">
                  Rete Mondiale Fonti Indipendenti · 35 categorie · {informationalSourcesCount} fonti informative · {SPECIALIZED_RESEARCH_AGENTS.length} agenti
                </div>
                <div className="text-[10px] font-mono text-zinc-400 truncate">
                  {activeIntelPlan.matchedCategories.length} cat. attive
                  {activeIntelPlan.hasUncoveredAppCategory ? ' (non in app)' : ''} ·{' '}
                  {activeIntelPlan.relevantSources.length} fonti pertinenti ·{' '}
                  {activeIntelPlan.independentSourceGroupsCount} gruppi A–F · 4 AI supervisione
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 text-[10px] font-mono text-amber-300">
              <span>{isIntelPanelOpen ? 'Chiudi' : 'Apri'}</span>
              {isIntelPanelOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </div>
          </button>

          {isIntelPanelOpen && (
            <div className="border-t border-zinc-800 p-3 space-y-3">
              {/* Tabs */}
              <div className="flex flex-wrap gap-1.5">
                {([
                  ['rilevate', 'Rilevate'],
                  ['categorie', '35 Categorie'],
                  ['fonti', 'Fonti A–F'],
                  ['agenti', '16 Agenti & 4 AI'],
                  ['copertura', 'Copertura & Duplicati'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setIntelTab(key)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-black border cursor-pointer transition-colors ${
                      intelTab === key
                        ? 'bg-[#fbbf24] text-black border-[#fbbf24]'
                        : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-600'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {intelTab === 'rilevate' && (
                <div className="space-y-3 text-[11px]">
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-mono uppercase text-zinc-400">
                      Categorie economiche rilevate ({activeIntelPlan.matchedCategories.length}/35)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {activeIntelPlan.matchedCategories.map((cat) => (
                        <div
                          key={cat.id}
                          className={`px-2 py-1 rounded-lg border text-[10px] ${
                            cat.appCoverageStatus === 'scoperta'
                              ? 'border-amber-500/40 bg-amber-950/30 text-amber-200'
                              : 'border-emerald-500/30 bg-emerald-950/30 text-emerald-200'
                          }`}
                        >
                          #{cat.number} {cat.label}{' '}
                          <span className="font-mono opacity-80">
                            ({cat.appCoverageStatus === 'scoperta' ? 'scoperta in app' : 'copertura parziale'})
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[10px] font-mono uppercase text-zinc-400">
                      Fonti informative pertinenti ({activeIntelPlan.relevantSources.length}) · API aperte: {activeIntelPlan.openApiSourcesCount} · A pagamento/autorizzate: {activeIntelPlan.commercialOrAuthorizedCount}
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 max-h-60 overflow-y-auto pr-1">
                      {activeIntelPlan.relevantSources.map((src) => {
                        const expanded = selectedSourceId === src.id;
                        return (
                          <div
                            key={src.id}
                            className="p-2 rounded-xl bg-zinc-900/70 border border-zinc-800"
                          >
                            <button
                              type="button"
                              onClick={() => setSelectedSourceId(expanded ? null : src.id)}
                              className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                            >
                              <div className="min-w-0">
                                <span className="text-[10px] font-mono text-amber-300 mr-1.5">
                                  {familyLabelById[src.family]}
                                </span>
                                <span className="font-bold text-white">{src.name}</span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <span className={`px-1.5 py-0.5 rounded border text-[9px] font-mono ${statusTone(src.documentaryReliability)}`}>
                                  {src.documentaryReliability}
                                </span>
                                <span className="text-[9px] font-mono text-zinc-500">
                                  {expanded ? '− 25 campi' : '+ 25 campi'}
                                </span>
                              </div>
                            </button>
                            {expanded && renderMandatoryCard(src)}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {activeIntelPlan.commercialChannels.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-mono uppercase text-purple-300">
                        Canali commerciali / Marketplace separati ({activeIntelPlan.commercialChannels.length}) · solo confronto offerte, NON fonti informative
                      </div>
                      <div className="grid grid-cols-1 gap-1">
                        {activeIntelPlan.commercialChannels.map((ch) => (
                          <div key={ch.id} className="p-2 rounded-xl bg-purple-950/20 border border-purple-500/30 flex items-center justify-between gap-2 text-[10px]">
                            <span className="font-bold text-white truncate">{ch.name}</span>
                            <span className="px-1.5 py-0.5 rounded border border-purple-500/40 text-purple-200 font-mono text-[9px] shrink-0">
                              Canale commerciale
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="p-2.5 rounded-xl bg-zinc-900/50 border border-zinc-800 space-y-1">
                    <div className="flex items-center gap-1.5 text-[10px] font-black text-amber-300">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>Perimetro di verifica e peso delle fonti (inclusi media, web e AI)</span>
                    </div>
                    <ul className="space-y-0.5 text-[10px] text-zinc-300">
                      {activeIntelPlan.uncertaintyNotices.map((n, i) => (
                        <li key={i}>• {n}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              {intelTab === 'categorie' && (
                <div className="space-y-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value)}
                      placeholder="Filtra tra le 35 categorie economiche..."
                      className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg bg-black border border-zinc-800 text-[11px] text-white placeholder-zinc-500 focus:border-[#fbbf24] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setOnlyUncoveredCats((v) => !v)}
                      className={`px-2.5 py-1.5 rounded-lg text-[10px] font-black border cursor-pointer ${
                        onlyUncoveredCats
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-300'
                      }`}
                    >
                      Solo scoperte ({uncoveredCategoriesCount})
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-72 overflow-y-auto pr-1">
                    {GLOBAL_ECONOMIC_CATEGORIES.filter((c) => {
                      if (onlyUncoveredCats && c.appCoverageStatus !== 'scoperta') return false;
                      const q = categoryFilter.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        c.label.toLowerCase().includes(q) ||
                        c.keywords.some((k) => k.toLowerCase().includes(q))
                      );
                    }).map((cat) => (
                      <div
                        key={cat.id}
                        className="p-2 rounded-xl bg-zinc-900/60 border border-zinc-800 flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-white text-[11px]">
                            {cat.number}. {cat.label}
                          </div>
                          <div className="text-[10px] text-zinc-400 truncate">
                            {cat.existingAppCategoryKeys.length > 0
                              ? `App: ${cat.existingAppCategoryKeys.join(', ')}`
                              : 'Non ancora presente in src/categories.ts'}
                          </div>
                        </div>
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[9px] font-mono shrink-0 ${
                            cat.appCoverageStatus === 'scoperta'
                              ? 'border-amber-500/40 bg-amber-950/30 text-amber-200'
                              : 'border-emerald-500/30 bg-emerald-950/30 text-emerald-200'
                          }`}
                        >
                          {cat.appCoverageStatus}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {intelTab === 'fonti' && (
                <div className="space-y-2.5 text-[11px]">
                  <div className="flex flex-wrap gap-1.5">
                    <input
                      type="text"
                      value={sourceSearch}
                      onChange={(e) => setSourceSearch(e.target.value)}
                      placeholder="Cerca fonte, Paese, dati..."
                      className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg bg-black border border-zinc-800 text-[11px] text-white placeholder-zinc-500 focus:border-[#fbbf24] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setSourceFamilyFilter('ALL')}
                      className={`px-2 py-1 rounded-lg text-[10px] font-mono border cursor-pointer ${
                        sourceFamilyFilter === 'ALL'
                          ? 'bg-[#fbbf24] text-black border-[#fbbf24]'
                          : 'bg-zinc-900 text-zinc-300 border-zinc-800'
                      }`}
                    >
                      Tutte
                    </button>
                    {SOURCE_FAMILIES.map((fam) => (
                      <button
                        key={fam.id}
                        type="button"
                        onClick={() => setSourceFamilyFilter(fam.id)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-mono border cursor-pointer ${
                          sourceFamilyFilter === fam.id
                            ? 'bg-[#fbbf24] text-black border-[#fbbf24]'
                            : 'bg-zinc-900 text-zinc-300 border-zinc-800'
                        }`}
                      >
                        {fam.code}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                    {GLOBAL_INTELLIGENCE_SOURCES.filter((s) => {
                      if (sourceFamilyFilter !== 'ALL' && s.family !== sourceFamilyFilter) return false;
                      const q = sourceSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        s.name.toLowerCase().includes(q) ||
                        s.country.toLowerCase().includes(q) ||
                        s.informationType.toLowerCase().includes(q) ||
                        s.subType.toLowerCase().includes(q)
                      );
                    }).map((src) => {
                      const expanded = selectedSourceId === src.id;
                      return (
                        <div key={src.id} className="p-2 rounded-xl bg-zinc-900/70 border border-zinc-800">
                          <button
                            type="button"
                            onClick={() => setSelectedSourceId(expanded ? null : src.id)}
                            className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                          >
                            <div className="min-w-0">
                              <span className="text-[10px] font-mono text-amber-300 mr-1.5">
                                {familyLabelById[src.family]}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded border text-[9px] font-mono mr-1.5 ${
                                  getSourceRole(src) === 'canale_commerciale'
                                    ? 'border-purple-500/40 bg-purple-950/30 text-purple-200'
                                    : 'border-sky-500/30 bg-sky-950/20 text-sky-200'
                                }`}
                              >
                                {getSourceRole(src) === 'canale_commerciale' ? 'Canale commerciale' : 'Fonte informativa'}
                              </span>
                              <span className="font-bold text-white">{src.name}</span>
                              <div className="text-[10px] text-zinc-400 truncate">
                                {src.country} · API: {src.officialApi} · Costo: {src.accessCost}
                              </div>
                            </div>
                            <span className={`px-1.5 py-0.5 rounded border text-[9px] font-mono shrink-0 ${statusTone(src.documentaryReliability)}`}>
                              {expanded ? 'Chiudi scheda' : 'Scheda 25 campi'}
                            </span>
                          </button>
                          {expanded && renderMandatoryCard(src)}
                        </div>
                      );
                    })}
                  </div>

                  <div className="pt-1 border-t border-zinc-800 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase text-zinc-400">
                      <Database className="w-3.5 h-3.5 text-sky-300" />
                      <span>Motori di ricerca e discovery ({SEARCH_DISCOVERY_ENGINES.length}) · Non fonte di verità</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {SEARCH_DISCOVERY_ENGINES.map((eng) => (
                        <div key={eng.id} className="p-2 rounded-lg bg-zinc-900/50 border border-zinc-800 text-[10px]">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-bold text-white">{eng.name}</span>
                            <span className={`px-1.5 py-0.5 rounded border text-[9px] font-mono ${statusTone(eng.accessStatus)}`}>
                              {eng.accessStatus}
                            </span>
                          </div>
                          <div className="text-zinc-400 mt-0.5">{eng.note}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {intelTab === 'agenti' && (
                <div className="space-y-3 text-[11px]">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase text-zinc-400">
                      <Layers className="w-3.5 h-3.5 text-[#fbbf24]" />
                      <span>I 4 ruoli AI di supervisione (esistenti, non duplicati)</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {OVERSIGHT_AI_ROLES.map((role) => (
                        <div key={role.id} className="p-2 rounded-xl bg-zinc-900/70 border border-zinc-800">
                          <div className="font-black text-[#fbbf24] text-[11px]">
                            {role.code} – {role.label}
                          </div>
                          <div className="text-[10px] text-zinc-300 mt-0.5">
                            Contesta: {role.challengePowers.join(' · ')}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase text-zinc-400">
                      <Bot className="w-3.5 h-3.5 text-sky-300" />
                      <span>16 agenti specializzati (nessuno può dichiarare conclusioni definitive)</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-64 overflow-y-auto pr-1">
                      {SPECIALIZED_RESEARCH_AGENTS.map((ag) => (
                        <div key={ag.id} className="p-2 rounded-xl bg-zinc-900/60 border border-zinc-800">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-bold text-white text-[11px]">{ag.name}</span>
                            <span className="text-[9px] font-mono text-zinc-400">
                              → {ag.linkedContextualAgentId}
                            </span>
                          </div>
                          <div className="text-[10px] text-zinc-300 mt-0.5">{ag.specialization}</div>
                          <div className="text-[9px] font-mono text-amber-300/90 mt-1">
                            Solo raccolta dati · alimenta {ag.feedsAiRoles.map((r) => r.slice(0, 4).replace('_', ' ')).join(', ')}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {intelTab === 'copertura' && (
                <div className="space-y-2.5 text-[11px]">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px]">
                    <div className="p-2 rounded-lg bg-zinc-900 border border-zinc-800">
                      <div className="text-zinc-400">Categorie scoperte in app</div>
                      <div className="font-mono font-black text-amber-300 text-sm">
                        {uncoveredCategoriesCount} / {GLOBAL_ECONOMIC_CATEGORIES.length}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-zinc-900 border border-zinc-800">
                      <div className="text-zinc-400">Fonti informative live</div>
                      <div className="font-mono font-black text-emerald-300 text-sm">
                        {GLOBAL_INTELLIGENCE_SOURCES.filter((s) => getSourceRole(s) === 'fonte_informativa' && s.runtimeStatus === 'integrata').length}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-zinc-900 border border-zinc-800">
                      <div className="text-zinc-400">Motori core senza chiave</div>
                      <div className="font-mono font-black text-orange-300 text-sm">
                        {SEARCH_DISCOVERY_ENGINES.filter((e) => e.isCoreRequested).length}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-zinc-900 border border-zinc-800">
                      <div className="text-zinc-400">Duplicati tra fonti info</div>
                      <div className="font-mono font-black text-sky-300 text-sm">
                        {duplicateFindings.length}
                      </div>
                    </div>
                  </div>

                  {duplicateFindings.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[10px] font-mono uppercase text-zinc-400">
                        Duplicati reali tra fonti informative ({duplicateFindings.length})
                      </div>
                      <div className="max-h-32 overflow-y-auto space-y-1 pr-1">
                        {duplicateFindings.map((dup) => (
                          <div key={dup.normalizedKey} className="p-2 rounded-lg bg-zinc-900/60 border border-zinc-800 text-[10px]">
                            <span className="font-mono font-bold text-sky-300">{dup.normalizedKey}</span>
                            <span className="text-zinc-400"> · {dup.entries.length} voci ({dup.reason})</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <div className="text-[10px] font-mono uppercase text-purple-300">
                      Canali commerciali in externalMarketplaces.ts ({marketplaceChannelsAudit.length} domini unici · NON fonti informative)
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      Operatori di vendita presenti su più Paesi (solo link di confronto offerte):{' '}
                      {repeatedMarketplaceOperators.length > 0
                        ? repeatedMarketplaceOperators
                            .map((m) => `${m.normalizedDomain} (${m.countries.join(', ')})`)
                            .join(' · ')
                        : 'nessuno'}
                    </div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-zinc-900/50 border border-zinc-800 text-[10px] text-zinc-300 space-y-1.5">
                    <div>
                      <div className="font-bold text-emerald-300">Cosa verifichiamo (il verificabile diretto):</div>
                      {TRACK_TRICK_VERIFICATION_PERIMETER.included.map((item, idx) => (
                        <div key={idx}>• {item}</div>
                      ))}
                    </div>
                    <div>
                      <div className="font-bold text-amber-300">Cosa resta fuori dal perimetro:</div>
                      {TRACK_TRICK_VERIFICATION_PERIMETER.excluded.map((item, idx) => (
                        <div key={idx}>• {item}</div>
                      ))}
                    </div>
                    <div className="pt-1 border-t border-zinc-800">
                      <div className="font-bold text-white">Stato accessi esterni:</div>
                      <div>• Gli 8 motori di ricerca richiesti (Google, Bing, Brave, Exa, Tavily, You.com, Firecrawl, SerpAPI) non hanno ancora chiavi API configurate lato server.</div>
                      <div>• Le fonti “Accesso a pagamento” o “Accesso su autorizzazione” (Reuters, AP, FT, OpenCorporates, borse merci) restano catalogate ma non interrogabili senza contratti/chiavi autorizzate.</div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Scheda Analisi 6 Pilastri */}
        {analysis && (
          <div className="space-y-3 pt-2">
            <div className="p-4 rounded-2xl bg-zinc-900/80 border border-zinc-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest block">
                  Entità scansionata
                </span>
                <h3 className="text-sm sm:text-base font-black text-white truncate">{analysis.entityName}</h3>
                <p className="text-xs text-zinc-400 line-clamp-2 mt-0.5">{analysis.summary}</p>
              </div>
                <div className="text-right shrink-0">
                  <div
                    className={`text-base font-mono font-black ${
                      (realPlatformEvidence?.matchedOffersCount || 0) > 0
                        ? 'text-emerald-300'
                        : analysis.riskScore >= 65
                        ? 'text-red-400'
                        : analysis.riskScore >= 40
                        ? 'text-amber-300'
                        : 'text-[#fbbf24]'
                    }`}
                  >
                    {(realPlatformEvidence?.matchedOffersCount || 0) > 0
                      ? 'Confronto Neutrale'
                      : `Indice Attenzione ${analysis.riskScore}%`}
                  </div>
                  <div className="text-[10px] font-mono text-zinc-500 uppercase">
                    Motore: {analysis.provider || 'AI Radar'}
                  </div>
                </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* TrueCost */}
              <div className="p-3.5 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-black text-[#fbbf24]">
                  <Coins className="w-3.5 h-3.5" />
                  <span>TrueCost (Confronto Costi Dichiarati)</span>
                </div>
                <div className="text-xs font-bold text-white">{analysis.trueCost.headline}</div>
                <ul className="space-y-1 text-[11px] text-zinc-300">
                  {analysis.trueCost.points.map((pt, i) => (
                    <li key={i}>• {pt}</li>
                  ))}
                </ul>
              </div>

              {/* Trick */}
              <div className="p-3.5 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-1.5">
                <div
                  className={`flex items-center gap-1.5 text-xs font-black ${
                    (realPlatformEvidence?.matchedOffersCount || 0) > 0 ? 'text-sky-300' : 'text-red-400'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>
                    {(realPlatformEvidence?.matchedOffersCount || 0) > 0
                      ? 'Confronto & Parere Su Richiesta'
                      : 'Clausole & Costi Esterni da Verificare'}
                  </span>
                </div>
                <div className="text-xs font-bold text-white">{analysis.trick.headline}</div>
                <ul className="space-y-1 text-[11px] text-zinc-300">
                  {analysis.trick.points.map((pt, i) => (
                    <li key={i}>• {pt}</li>
                  ))}
                </ul>
              </div>

              {/* Watch */}
              <div className="p-3.5 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-black text-amber-300">
                  <Eye className="w-3.5 h-3.5" />
                  <span>Watch (Cosa Tenere d'Occhio)</span>
                </div>
                <div className="text-xs font-bold text-white">{analysis.watch.headline}</div>
                <ul className="space-y-1 text-[11px] text-zinc-300">
                  {analysis.watch.points.map((pt, i) => (
                    <li key={i}>• {pt}</li>
                  ))}
                </ul>
              </div>

              {/* Act */}
              <div className="p-3.5 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-black text-sky-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Act (Azione Consigliata per Risparmiare)</span>
                </div>
                <div className="text-xs font-bold text-white">{analysis.act.headline}</div>
                <ul className="space-y-1 text-[11px] text-zinc-300">
                  {analysis.act.points.map((pt, i) => (
                    <li key={i}>• {pt}</li>
                  ))}
                </ul>
              </div>

              {/* Track */}
              <div className="p-3.5 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-black text-violet-300">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Track (Andamento Nel Tempo)</span>
                </div>
                <div className="text-xs font-bold text-white">{analysis.track.headline}</div>
                <ul className="space-y-1 text-[11px] text-zinc-300">
                  {analysis.track.points.map((pt, i) => (
                    <li key={i}>• {pt}</li>
                  ))}
                </ul>
              </div>

              {/* Certified */}
              <div className="p-3.5 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-black text-emerald-300">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Certified (Verifiche Documentabili)</span>
                </div>
                <div className="text-xs font-bold text-white">{analysis.certified.headline}</div>
                <ul className="space-y-1 text-[11px] text-zinc-300">
                  {analysis.certified.points.map((pt, i) => (
                    <li key={i}>• {pt}</li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Arbitraggio & Contraddittorio Multi-Modello AI */}
            {analysis.multiModelArbitrage && (
              <div className="p-3.5 rounded-2xl bg-zinc-900/80 border border-purple-500/30 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Scale className="w-4 h-4 text-purple-400" />
                    <span className="text-xs font-black text-white">
                      Arbitraggio &amp; Contraddittorio Multi-Modello AI
                    </span>
                  </div>
                  <div className="flex items-center gap-1 flex-wrap">
                    {analysis.multiModelArbitrage.activeModels.map((m, idx) => (
                      <span
                        key={idx}
                        className="px-1.5 py-0.5 rounded bg-purple-950 border border-purple-500/40 text-[9px] font-mono text-purple-300"
                      >
                        {m}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                  {/* Consensus */}
                  <div className="p-2.5 rounded-xl bg-black/60 border border-emerald-500/30 space-y-1">
                    <div className="text-[10px] font-bold text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Consenso tra Modelli</span>
                    </div>
                    <ul className="space-y-1 text-zinc-300 text-[10px]">
                      {analysis.multiModelArbitrage.consensus.map((c, i) => (
                        <li key={i}>• {c}</li>
                      ))}
                    </ul>
                  </div>

                  {/* Challenges */}
                  <div className="p-2.5 rounded-xl bg-black/60 border border-amber-500/30 space-y-1">
                    <div className="text-[10px] font-bold text-amber-400 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" />
                      <span>Rilievi &amp; Contestazioni</span>
                    </div>
                    <ul className="space-y-1 text-zinc-300 text-[10px]">
                      {analysis.multiModelArbitrage.challenges.map((ch, i) => (
                        <li key={i}>• {ch}</li>
                      ))}
                    </ul>
                  </div>

                  {/* Unverified */}
                  <div className="p-2.5 rounded-xl bg-black/60 border border-zinc-700 space-y-1">
                    <div className="text-[10px] font-bold text-zinc-400 flex items-center gap-1">
                      <HelpCircle className="w-3 h-3" />
                      <span>Dati Non Documentati</span>
                    </div>
                    <ul className="space-y-1 text-zinc-400 text-[10px]">
                      {analysis.multiModelArbitrage.unverified.map((u, i) => (
                        <li key={i}>• {u}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}

            {realPlatformEvidence && (
              <div className="p-3.5 rounded-2xl bg-black border border-zinc-800 space-y-2 text-xs">
                <div className="font-black text-[#fbbf24]">
                  Riscontri Reali Piattaforma HAVE2WANT (Comparatore &amp; Recensioni Verificate)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                  <div className="p-2 rounded-lg bg-zinc-950 border border-zinc-900">
                    <div className="text-zinc-500">Offerte collegate</div>
                    <div className="font-mono font-bold text-white">
                      {realPlatformEvidence.matchedOffersCount}
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-zinc-950 border border-zinc-900">
                    <div className="text-zinc-500">Minimo totale rilevato</div>
                    <div className="font-mono font-bold text-[#fbbf24]">
                      {realPlatformEvidence.lowestTotalPi !== null
                        ? `${realPlatformEvidence.lowestTotalPi.toFixed(2)} π`
                        : 'Non rilevato'}
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-zinc-950 border border-zinc-900">
                    <div className="text-zinc-500">Dati mancanti</div>
                    <div className="font-mono font-bold text-amber-300">
                      {realPlatformEvidence.missingDataCount} offerte
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-zinc-950 border border-zinc-900">
                    <div className="text-zinc-500">Recensioni verificate</div>
                    <div className="font-mono font-bold text-white">
                      {realPlatformEvidence.verifiedReviewAverage !== null
                        ? `${realPlatformEvidence.verifiedReviewAverage.toFixed(1)} (${realPlatformEvidence.verifiedReviewTotal})`
                        : '0 recensioni'}
                    </div>
                  </div>
                </div>
                {realPlatformEvidence.topMatches.length > 0 && (
                  <div className="space-y-1 text-[11px] text-zinc-300">
                    {realPlatformEvidence.topMatches.map((m, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-2 border-t border-zinc-900 pt-1">
                        <span className="truncate">
                          {m.title} · <span className="text-zinc-500">{m.channelLabel} · {m.sourceName}</span>
                        </span>
                        <span className="font-mono text-[#fbbf24] shrink-0">
                          {m.totalPi !== null ? `${m.totalPi.toFixed(2)} π` : 'N/D'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Archivio privato utente su Firestore */}
        {savedReports.length > 0 && (
          <div className="space-y-2 pt-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-zinc-400">
              <Clock className="w-3.5 h-3.5 text-[#fbbf24]" />
              <span>Verifiche salvate ({savedReports.length})</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {savedReports.slice(0, 6).map((rep) => (
                <div
                  key={rep.id}
                  className="p-3 rounded-xl bg-zinc-900/50 border border-zinc-800 text-xs flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate">{rep.entityName}</div>
                    <div className="text-[11px] text-zinc-400 truncate">{rep.summary}</div>
                  </div>
                  <span className="text-[11px] font-mono font-black text-amber-300 shrink-0">
                    {rep.riskScore}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
