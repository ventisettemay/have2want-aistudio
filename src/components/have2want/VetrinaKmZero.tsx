import React, { useState, useEffect, useMemo, useRef } from 'react';
import PiChatUnifiedHub from './PiChatUnifiedHub';
import MarketplaceOrderModal, { MarketplaceOrderTarget } from './MarketplaceOrderModal';
import DisappearingAdBanner from './DisappearingAdBanner';
import ShowcaseAutoBar, { type ShowcaseAutoBarItem } from './ShowcaseAutoBar';
import { toast } from 'sonner';
import { saveKmZeroProductToCloud, subscribeToCloudKmZeroProducts } from '@/lib/firestoreService';
import { auth } from '@/lib/firebase';
import {
  buildMerchantPublicUrls,
  copyPublicShopLink,
  getMerchantActivityLabel,
  getShopPublicAccessState,
  MERCHANT_ACTIVITY_OPTIONS,
  syncMerchantProductFromPhone,
  syncMerchantShopFromPhone,
  type MerchantActivityType,
} from '@/lib/merchantPublicSyncService';
import { resolveApiUrl } from '@/lib/apiConfig';
import { getClientAuthHeaders } from '@/lib/clientAuthHeaders';
import { useRewardedAd } from '@/lib/useRewardedAd';
import { executePiSdkPayment, resolvePiSandboxMode } from '@/lib/piSdkService';
import { fetchPricingQuote, resolvePricingCountryCode, type PricingQuote } from '@/lib/priceLockClient';
import km0PromoBasketImg from '@/assets/images/km0_promo_basket_1798238317152.jpg';
import km0OrtaggiImg from '@/assets/images/km0_ortaggi_verdure_1798238317961.jpg';
import km0FruttaImg from '@/assets/images/km0_frutta_stagione_1798238316647.jpg';
import km0CarneImg from '@/assets/images/km0_carne_salumi_1798275236138.jpg';
import km0PescatoImg from '@/assets/images/km0_pescato_locale_1798238319245.jpg';
import km0FormaggiImg from '@/assets/images/km0_formaggi_latticini_1798275236720.jpg';
import km0AllevamentoImg from '@/assets/images/km0_allevamento_apicoltura_1798238319893.jpg';
import km0OlioImg from '@/assets/images/km0_olio_conserve_1798275236905.jpg';
import km0PaneImg from '@/assets/images/km0_pane_forno_1798275237970.jpg';
import {
  X,
  Navigation,
  Plus,
  Video,
  MessageCircle,
  MapPin,
  ShoppingBag,
  ChevronDown,
  ChevronUp,
  Sparkles,
  PlayCircle,
  Coins,
  Store,
  ShieldCheck,
  ArrowLeft,
  Smartphone,
  ExternalLink,
  Copy,
  RefreshCw,
  Award,
  Lock,
  Sprout,
  Fish,
  Tag,
  LayoutGrid,
  Users,
  Beef,
  Milk,
  Croissant,
  Droplets,
} from 'lucide-react';

interface VetrinaKmZeroProps {
  currentUser?: any;
  onOpenChat?: (merchantId: string) => void;
  isOpen?: boolean;
  onClose?: () => void;
  onTriggerHandshake?: (listing: any) => void;
  onPickupRoute?: (product: any) => void;
  embedded?: boolean;
  countryCode?: string;
  userLocationLabel?: string;
  userCoords?: { lat?: number | null; lng?: number | null } | null;
  internalMerchants?: Array<Record<string, any>>;
  onSelectMerchant?: (merchant: Record<string, any>) => void;
  onLocateMerchant?: (merchant: Record<string, any>) => void;
}

type KmZeroViewMode = 'TIPOLOGIE' | 'PRODUTTORI';

interface KmZeroMacroTile {
  id: string;
  label: string;
  shortTag: string;
  fallbackClass: string;
  isPromo?: boolean;
  imageUrl: string;
  matchKeywords: string[];
  matchCategories: string[];
}

interface ProducerProfileRef {
  key: string;
  name: string;
  location: string;
  verified: boolean;
  merchant: Record<string, any> | null;
  distanceKm: number | null;
}

const KM0_MACRO_TILES: KmZeroMacroTile[] = [
  {
    id: 'PROMO_KM0',
    label: 'Offerte di Zona',
    shortTag: 'Promo',
    fallbackClass: 'bg-gradient-to-br from-[#3D2532] via-[#2B2434] to-[#1D2330]',
    isPromo: true,
    imageUrl: km0PromoBasketImg,
    matchKeywords: ['promo', 'offerta', 'cesto', 'bundle', 'cassett'],
    matchCategories: ['PROMO'],
  },
  {
    id: 'ORTAGGI',
    label: 'Verdure e Ortaggi',
    shortTag: 'Verdure',
    fallbackClass: 'bg-gradient-to-br from-[#233630] via-[#202E34] to-[#1B222F]',
    imageUrl: km0OrtaggiImg,
    matchKeywords: ['ortagg', 'verdur', 'pomodor', 'insalat', 'zucchin', 'patat', 'orto', 'ortofru'],
    matchCategories: ['ORTAGGI', 'ORTOFRUTTA'],
  },
  {
    id: 'FRUTTA',
    label: 'Frutta di Stagione',
    shortTag: 'Frutta',
    fallbackClass: 'bg-gradient-to-br from-[#273832] via-[#232D36] to-[#1D2432]',
    imageUrl: km0FruttaImg,
    matchKeywords: ['frutt', 'mel', 'aranc', 'limon', 'fragol', 'cilieg', 'uva', 'pesc', 'ortofru'],
    matchCategories: ['FRUTTA', 'ORTOFRUTTA'],
  },
  {
    id: 'CARNE',
    label: 'Carne e Salumi',
    shortTag: 'Carne',
    fallbackClass: 'bg-gradient-to-br from-[#3B262B] via-[#2B2531] to-[#1E2430]',
    imageUrl: km0CarneImg,
    matchKeywords: ['carn', 'maceller', 'salum', 'prosciutt', 'bovin', 'suin', 'poll', 'allevament', 'salsicc'],
    matchCategories: ['CARNE', 'MACELLERIA'],
  },
  {
    id: 'ITTICO',
    label: 'Ittici e Frutti di Mare',
    shortTag: 'Ittici',
    fallbackClass: 'bg-gradient-to-br from-[#1F3549] via-[#1F2D3D] to-[#1A2332]',
    imageUrl: km0PescatoImg,
    matchKeywords: ['pesc', 'banchin', 'tonn', 'orat', 'spigol', 'sard', 'ittic', 'crostac', 'mollusc', 'gamber', 'cozz', 'vongol', 'polp', 'calamar', 'ostrich'],
    matchCategories: ['ITTICO', 'PESCATO', 'MOLLUSCHI', 'PESCHERIA'],
  },
  {
    id: 'LATTICINI',
    label: 'Formaggi e Latticini',
    shortTag: 'Latticini',
    fallbackClass: 'bg-gradient-to-br from-[#36322B] via-[#282B36] to-[#1E2533]',
    imageUrl: km0FormaggiImg,
    matchKeywords: ['formagg', 'latticin', 'caseific', 'latt', 'ricott', 'mozzarell', 'pecorin', 'yogurt', 'masser'],
    matchCategories: ['CASEIFICIO', 'LATTICINI'],
  },
  {
    id: 'UOVA_MIELE',
    label: 'Uova e Miele',
    shortTag: 'Uova e Miele',
    fallbackClass: 'bg-gradient-to-br from-[#3C3328] via-[#2B2B36] to-[#1E2533]',
    imageUrl: km0AllevamentoImg,
    matchKeywords: ['uov', 'miel', 'apicolt', 'fattori', 'pollin', 'propol', 'cera'],
    matchCategories: ['UOVA_MIELE'],
  },
  {
    id: 'OLIO_CONSERVE',
    label: 'Olio e Conserve',
    shortTag: 'Dispensa',
    fallbackClass: 'bg-gradient-to-br from-[#2B352A] via-[#252D33] to-[#1C2330]',
    imageUrl: km0OlioImg,
    matchKeywords: ['olio', 'oliv', 'frantoi', 'conserv', 'passat', 'sottol', 'marmellat', 'confettur', 'sugh'],
    matchCategories: ['OLIO_CONSERVE', 'MIELE_OLIO'],
  },
  {
    id: 'PANE_FORNO',
    label: 'Pane e Forno',
    shortTag: 'Forno',
    fallbackClass: 'bg-gradient-to-br from-[#383028] via-[#2A2B35] to-[#1D2432]',
    imageUrl: km0PaneImg,
    matchKeywords: ['pan', 'forn', 'farin', 'focacc', 'grano', 'biscott', 'lievit', 'pastific', 'pasta fresca'],
    matchCategories: ['PANE_FORNO', 'FORNO'],
  },
];

function merchantMatchesTile(merchant: Record<string, any>, tile: KmZeroMacroTile | null): boolean {
  if (!tile) return true;
  const hay = `${merchant?.name || ''} ${merchant?.category || ''} ${merchant?.description || ''} ${merchant?.badge || ''}`.toLowerCase();
  if (tile.matchKeywords.some((k) => hay.includes(k))) return true;
  const catUpper = String(merchant?.category || '').toUpperCase();
  return tile.matchCategories.some((c) => catUpper.includes(c));
}

function productMatchesTile(product: any, tile: KmZeroMacroTile | null): boolean {
  if (!tile) return true;
  const catUpper = String(product?.category || '').toUpperCase();
  if (tile.matchCategories.includes(catUpper)) return true;
  const hay = `${product?.name || ''} ${product?.description || ''} ${product?.category || ''}`.toLowerCase();
  return tile.matchKeywords.some((k) => hay.includes(k));
}

function isKmZeroMerchant(merchant: Record<string, any>): boolean {
  if (!merchant) return false;
  const hay = `${merchant?.name || ''} ${merchant?.category || ''} ${merchant?.description || ''} ${merchant?.badge || ''}`.toLowerCase();
  return (
    hay.includes('km 0') ||
    hay.includes('km0') ||
    hay.includes('agricol') ||
    hay.includes('ort') ||
    hay.includes('frutt') ||
    hay.includes('carn') ||
    hay.includes('maceller') ||
    hay.includes('salum') ||
    hay.includes('pesc') ||
    hay.includes('ittic') ||
    hay.includes('fattori') ||
    hay.includes('masser') ||
    hay.includes('apicolt') ||
    hay.includes('miel') ||
    hay.includes('caseific') ||
    hay.includes('formagg') ||
    hay.includes('frantoi') ||
    hay.includes('olio') ||
    hay.includes('forn') ||
    hay.includes('pan') ||
    hay.includes('azienda') ||
    hay.includes('produttor')
  );
}

function toValidCoords(input: { lat?: unknown; lng?: unknown } | null | undefined): { lat: number; lng: number } | null {
  if (!input) return null;
  const lat = Number(input.lat);
  const lng = Number(input.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

function computeDistanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos((a.lat * Math.PI) / 180) *
      Math.cos((b.lat * Math.PI) / 180) *
      sinLng *
      sinLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}

function formatKmLabel(km: number): string {
  if (km < 1) {
    return `${Math.max(1, Math.round(km * 1000))} m`;
  }
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

function getTileFallbackIcon(tileId: string) {
  switch (tileId) {
    case 'PROMO_KM0':
      return Tag;
    case 'CARNE':
      return Beef;
    case 'ITTICO':
      return Fish;
    case 'LATTICINI':
      return Milk;
    case 'OLIO_CONSERVE':
      return Droplets;
    case 'PANE_FORNO':
      return Croissant;
    default:
      return Sprout;
  }
}

const KM0_RADIUS_OPTIONS: Array<{ value: number | null; label: string }> = [
  { value: null, label: 'Tutta la zona' },
  { value: 5, label: '5 km' },
  { value: 25, label: '25 km' },
  { value: 100, label: '100 km' },
];

export default function VetrinaKmZero({
  currentUser,
  onOpenChat,
  isOpen = true,
  onClose,
  onPickupRoute,
  embedded = false,
  countryCode,
  userLocationLabel,
  userCoords,
  internalMerchants = [],
  onSelectMerchant,
  onLocateMerchant,
}: VetrinaKmZeroProps) {
  const { isPlaying: isAdGatePlaying, runRewardedGate } = useRewardedAd();
  const [acceptsPi, setAcceptsPi] = useState(true);
  const [publishMode, setPublishMode] = useState<'AD_VIEW' | 'PI_SDK'>('AD_VIEW');
  const [isPublishing, setIsPublishing] = useState(false);
  const [liveQuote, setLiveQuote] = useState<PricingQuote | null>(null);
  const [shareLocation, setShareLocation] = useState(() => localStorage.getItem('h2w_share_location') === 'true');
  const [showUploadForm, setShowUploadForm] = useState(false);
  const [showRadiusPanel, setShowRadiusPanel] = useState(false);
  const [selectedVideoProduct, setSelectedVideoProduct] = useState<any>(null);
  const [orderTarget, setOrderTarget] = useState<MarketplaceOrderTarget | null>(null);
  const [showOrdersHistory, setShowOrdersHistory] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string | number, boolean>>({});
  const [brokenTileIds, setBrokenTileIds] = useState<Record<string, boolean>>({});
  const [brokenProductIds, setBrokenProductIds] = useState<Record<string | number, boolean>>({});

  // Flusso pulito a 3 livelli senza duplicati: Tipologie -> Prodotti -> Pagina Produttore
  const [viewMode, setViewMode] = useState<KmZeroViewMode>('TIPOLOGIE');
  const [selectedMacroTileId, setSelectedMacroTileId] = useState<string | null>(null);
  const [selectedProducer, setSelectedProducer] = useState<ProducerProfileRef | null>(null);
  const [producerFilterKey, setProducerFilterKey] = useState<string>('ALL');

  const [radiusFilterKm, setRadiusFilterKm] = useState<number | null>(null);
  const [isMerchantAiRunning, setIsMerchantAiRunning] = useState(false);
  const [km0AiReport, setKm0AiReport] = useState<{
    missingFields: string[];
    drawbacksOrRisks: string[];
    transparencyNotices: string[];
  } | null>(null);

  // Barra unica a scomparsa, auto-rotante e trascinabile col dito
  const [isBarVisible, setIsBarVisible] = useState(true);
  const lastScrollTopRef = useRef(0);

  const [newProduct, setNewProduct] = useState({
    name: '',
    description: '',
    imageUrl: '',
    category: 'ORTAGGI',
    location: '',
    pricePi: '',
    sku: '',
    ean: '',
    partNumber: '',
  });

  const [products, setProducts] = useState<any[]>([]);
  const [showMobileSyncPanel, setShowMobileSyncPanel] = useState(false);
  const [editingShopDraft, setEditingShopDraft] = useState<{
    shopId: string;
    city: string;
    itineraryNote: string;
    isAvailableToday: boolean;
    activityType: MerchantActivityType;
  } | null>(null);
  const [isSavingShopMobile, setIsSavingShopMobile] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [productEditDraft, setProductEditDraft] = useState<{
    pricePi: string;
    location: string;
    description: string;
  }>({ pricePi: '', location: '', description: '' });
  const [isSavingProductMobile, setIsSavingProductMobile] = useState(false);
  const isTestnet = resolvePiSandboxMode();

  const currentFirebaseUid = auth.currentUser?.uid || '';
  const myOwnedCloudShops = useMemo(() => {
    if (!currentFirebaseUid) return [];
    return (internalMerchants || []).filter(
      (m) => m && !m.isDemo && m.id && m.ownerUid === currentFirebaseUid
    );
  }, [internalMerchants, currentFirebaseUid]);

  const myOwnedCloudProducts = useMemo(() => {
    if (!currentFirebaseUid) return [];
    return products.filter((p) => p && !p.isDemo && p.id && p.ownerUid === currentFirebaseUid);
  }, [products, currentFirebaseUid]);

  useEffect(() => {
    if (showMobileSyncPanel && myOwnedCloudShops.length > 0 && !editingShopDraft) {
      const first = myOwnedCloudShops[0];
      setEditingShopDraft({
        shopId: String(first.id),
        city: String(first.city || ''),
        itineraryNote: String(first.itineraryNote || ''),
        isAvailableToday: first.isAvailableToday !== false,
        activityType: (first.activityType as MerchantActivityType) || 'negozio',
      });
    }
  }, [showMobileSyncPanel, myOwnedCloudShops, editingShopDraft]);

  useEffect(() => {
    const unsubscribe = subscribeToCloudKmZeroProducts((cloudProducts) => {
      setProducts(cloudProducts.filter((item) => item && !item.isDemo));
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    localStorage.setItem('h2w_share_location', String(shareLocation));
  }, [shareLocation]);

  const quoteCountry = resolvePricingCountryCode(countryCode);

  useEffect(() => {
    if ((!isOpen && !embedded) || !showUploadForm) return;
    if (!quoteCountry) {
      setLiveQuote(null);
      return;
    }
    const controller = new AbortController();
    fetchPricingQuote(quoteCountry, 1, controller.signal)
      .then((q) => setLiveQuote(q))
      .catch(() => {
        setLiveQuote(null);
      });
    return () => controller.abort();
  }, [isOpen, embedded, showUploadForm, quoteCountry]);

  const toggleExpand = (id: string | number) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const selectedMacroTile = useMemo(
    () => KM0_MACRO_TILES.find((t) => t.id === selectedMacroTileId) || null,
    [selectedMacroTileId]
  );

  const safeUserCoords = useMemo(() => toValidCoords(userCoords), [userCoords]);

  const realKmZeroMerchants = useMemo(() => {
    const valid = (internalMerchants || []).filter((m) => m && !m.isDemo);
    return valid.filter(isKmZeroMerchant);
  }, [internalMerchants]);

  const getItemDistanceKm = useMemo(() => {
    return (item: { lat?: unknown; lng?: unknown } | null | undefined): number | null => {
      if (!safeUserCoords) return null;
      const itemCoords = toValidCoords(item);
      if (!itemCoords) return null;
      return computeDistanceKm(safeUserCoords, itemCoords);
    };
  }, [safeUserCoords]);

  const resolveProducerForProduct = (product: any): ProducerProfileRef => {
    const prodMerchantId = String(product?.merchantId || '').trim();
    const prodOwnerUid = String(product?.ownerUid || '').trim();
    const matchedMerchant =
      (internalMerchants || []).find(
        (m) =>
          m &&
          !m.isDemo &&
          ((prodMerchantId && String(m.id || '') === prodMerchantId) ||
            (prodOwnerUid && String(m.ownerUid || '') === prodOwnerUid))
      ) || null;
    const key = String(matchedMerchant?.id || prodMerchantId || prodOwnerUid || product?.location || 'produttore_locale');
    const name = String(matchedMerchant?.name || product?.merchantName || product?.sellerName || product?.location || 'Produttore Km 0');
    const location = String(
      matchedMerchant?.city || matchedMerchant?.address || product?.location || 'Filiera locale'
    );
    return {
      key,
      name,
      location,
      verified: Boolean(matchedMerchant?.verified || matchedMerchant?.badge),
      merchant: matchedMerchant,
      distanceKm: getItemDistanceKm(matchedMerchant || product),
    };
  };

  const productBelongsToProducer = (product: any, producer: ProducerProfileRef): boolean => {
    const prodMerchantId = String(product?.merchantId || '').trim();
    const prodOwnerUid = String(product?.ownerUid || '').trim();
    if (producer.merchant) {
      if (prodMerchantId && prodMerchantId === String(producer.merchant.id || '')) return true;
      if (prodOwnerUid && prodOwnerUid === String(producer.merchant.ownerUid || '')) return true;
    }
    if (prodMerchantId && prodMerchantId === producer.key) return true;
    if (prodOwnerUid && prodOwnerUid === producer.key) return true;
    return String(product?.location || '').trim() === producer.location && !prodMerchantId;
  };

  // Livello 2: prodotti della tipologia scelta (con filtro raggio GPS se attivo)
  const baseTileProducts = useMemo(() => {
    if (!selectedMacroTile) return [];
    return products.filter((p) => productMatchesTile(p, selectedMacroTile));
  }, [products, selectedMacroTile]);

  const availableProducers = useMemo(() => {
    const map = new Map<string, ProducerProfileRef>();
    realKmZeroMerchants.forEach((m) => {
      const key = String(m.id || m.ownerUid || m.name || '');
      if (!key) return;
      map.set(key, {
        key,
        name: String(m.name || 'Produttore Km 0'),
        location: String(m.city || m.address || 'Filiera locale'),
        verified: Boolean(m.verified || m.badge),
        merchant: m,
        distanceKm: getItemDistanceKm(m),
      });
    });
    products.forEach((p) => {
      const ref = resolveProducerForProduct(p);
      if (!map.has(ref.key)) map.set(ref.key, ref);
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'it'));
  }, [realKmZeroMerchants, products, getItemDistanceKm]);

  const { items: filteredProducts, hiddenWithoutCoords: productsHiddenNoCoords } = useMemo(() => {
    const activeProducerObj =
      producerFilterKey !== 'ALL'
        ? availableProducers.find((pr) => pr.key === producerFilterKey) || null
        : null;
    const producerScoped = activeProducerObj
      ? baseTileProducts.filter((p) => productBelongsToProducer(p, activeProducerObj))
      : baseTileProducts;
    const enriched = producerScoped.map((item) => ({
      item,
      distanceKm: getItemDistanceKm(item),
    }));
    const sorted = safeUserCoords
      ? [...enriched].sort((a, b) => {
          if (a.distanceKm === null && b.distanceKm === null) return 0;
          if (a.distanceKm === null) return 1;
          if (b.distanceKm === null) return -1;
          return a.distanceKm - b.distanceKm;
        })
      : enriched;
    if (radiusFilterKm === null || !safeUserCoords) {
      return { items: sorted, hiddenWithoutCoords: 0 };
    }
    let hiddenWithoutCoords = 0;
    const within = sorted.filter((entry) => {
      if (entry.distanceKm === null) {
        hiddenWithoutCoords += 1;
        return false;
      }
      return entry.distanceKm <= radiusFilterKm;
    });
    return { items: within, hiddenWithoutCoords };
  }, [baseTileProducts, availableProducers, producerFilterKey, getItemDistanceKm, radiusFilterKm, safeUserCoords]);

  // Livello 3: tutti i prodotti di quel produttore
  const producerProducts = useMemo(() => {
    if (!selectedProducer) return [];
    return products
      .filter((p) => productBelongsToProducer(p, selectedProducer))
      .map((item) => ({ item, distanceKm: getItemDistanceKm(item) }));
  }, [products, selectedProducer, getItemDistanceKm]);

  // Elenco produttori (solo nella vista dedicata Produttori)
  const { items: filteredMerchants, hiddenWithoutCoords: merchantsHiddenNoCoords } = useMemo(() => {
    const enriched = realKmZeroMerchants.map((item) => ({
      item,
      distanceKm: getItemDistanceKm(item),
    }));
    const sorted = safeUserCoords
      ? [...enriched].sort((a, b) => {
          if (a.distanceKm === null && b.distanceKm === null) return 0;
          if (a.distanceKm === null) return 1;
          if (b.distanceKm === null) return -1;
          return a.distanceKm - b.distanceKm;
        })
      : enriched;
    if (radiusFilterKm === null || !safeUserCoords) {
      return { items: sorted, hiddenWithoutCoords: 0 };
    }
    let hiddenWithoutCoords = 0;
    const within = sorted.filter((entry) => {
      if (entry.distanceKm === null) {
        hiddenWithoutCoords += 1;
        return false;
      }
      return entry.distanceKm <= radiusFilterKm;
    });
    return { items: within, hiddenWithoutCoords };
  }, [realKmZeroMerchants, getItemDistanceKm, radiusFilterKm, safeUserCoords]);

  const matchingMerchantsCountForTile = useMemo(() => {
    if (!selectedMacroTile) return 0;
    return realKmZeroMerchants.filter((m) => merchantMatchesTile(m, selectedMacroTile)).length;
  }, [realKmZeroMerchants, selectedMacroTile]);

  const discountedDailyPi = liveQuote ? liveQuote.discountedAmountPi : acceptsPi ? 10 : 20;
  const fullDailyPi = liveQuote ? liveQuote.fullAmountPi : 20;
  const localEquivalentLabel = liveQuote?.localEquivalent
    ? `${liveQuote.localEquivalent.amount.toFixed(2)} ${liveQuote.localEquivalent.currency}`
    : null;

  const handleBodyScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const top = e.currentTarget.scrollTop;
    const delta = top - lastScrollTopRef.current;
    if (top < 24) {
      setIsBarVisible(true);
    } else if (delta > 12) {
      setIsBarVisible(false);
    } else if (delta < -10) {
      setIsBarVisible(true);
    }
    lastScrollTopRef.current = top;
  };

  const handleBack = () => {
    if (selectedProducer) {
      setSelectedProducer(null);
      return;
    }
    if (selectedMacroTileId) {
      setSelectedMacroTileId(null);
      return;
    }
    if (viewMode === 'PRODUTTORI') {
      setViewMode('TIPOLOGIE');
    }
  };

  const handleOpenTipologia = (tileId: string) => {
    setSelectedProducer(null);
    setViewMode('TIPOLOGIE');
    setSelectedMacroTileId(tileId);
    setIsBarVisible(true);
  };

  const handleOpenProducerPage = (producer: ProducerProfileRef) => {
    setSelectedProducer(producer);
    setIsBarVisible(true);
  };

  const handlePayAndPublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsPublishing(true);
    try {
      if (publishMode === 'AD_VIEW') {
        const gateRes = await runRewardedGate('Locandina Filiera Km 0');
        if (!gateRes.completed) {
          toast.error('Visione dello spot pubblicitario non completata.');
          return;
        }
        toast.success('Pubblicazione sbloccata con visione pubblicitaria!');
      } else {
        const payRes = await executePiSdkPayment({
          amount: discountedDailyPi,
          memo: `HAVE2WANT Km 0 24h: ${newProduct.name}`,
          metadata: {
            channel: 'KM0',
            acceptsPi,
            amountPi: discountedDailyPi,
          },
          requireLivePiBrowser: true,
        });
        if (!payRes.success) {
          toast.error(payRes.error || 'Pagamento Pi SDK non completato. Puoi sbloccare gratis con Spot Pi Ads.');
          return;
        }
      }

      const nowId = Date.now();
      const productToAdd = {
        ...newProduct,
        id: `km0_${nowId}`,
        pricePi: parseFloat(newProduct.pricePi) || 5,
        merchantId: currentUser?.id || 'm_local',
        sku: newProduct.sku.trim() || `KM0-${String(nowId).slice(-6)}`,
        ean: newProduct.ean.trim() || `800${String(nowId).slice(-10)}`,
        partNumber: newProduct.partNumber.trim() || `PN-KM0-${String(nowId).slice(-4)}`,
        createdAt: new Date().toISOString(),
        isDemo: false,
      };
      setProducts([productToAdd, ...products]);
      void saveKmZeroProductToCloud(productToAdd);
      setShowUploadForm(false);
      toast.success('Produzione inserita nella Filiera Km 0!');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleRunKm0MerchantAi = async () => {
    setIsMerchantAiRunning(true);
    try {
      const authHeaders = await getClientAuthHeaders();
      const res = await fetch(resolveApiUrl('/api/merchant/ai'), {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          draft: {
            title: newProduct.name,
            description: newProduct.description,
            pricePi: newProduct.pricePi ? Number(newProduct.pricePi) : null,
            category: newProduct.category,
            location: newProduct.location,
            deliveryMode: 'Ritiro in azienda Km 0',
          },
          context: { channel: 'KM0' },
        }),
      });
      const data = await res.json().catch(() => null);
      if (data?.success && data?.suggestion) {
        setNewProduct((prev) => ({
          ...prev,
          name: prev.name.trim() || data.suggestion.title || prev.name,
          description: prev.description.trim() || data.suggestion.description || prev.description,
        }));
        setKm0AiReport({
          missingFields: Array.isArray(data.missingFields) ? data.missingFields : [],
          drawbacksOrRisks: Array.isArray(data.drawbacksOrRisks) ? data.drawbacksOrRisks : [],
          transparencyNotices: Array.isArray(data.transparencyNotices)
            ? data.transparencyNotices
            : [],
        });
        toast.success('Controllo Commerciante AI completato.');
      } else {
        toast.error('Commerciante AI non disponibile.');
      }
    } catch {
      toast.error('Errore connessione Commerciante AI');
    } finally {
      setIsMerchantAiRunning(false);
    }
  };

  const renderProductCard = (product: any, distanceKm: number | null, hideProducerLink = false) => {
    const isExpanded = Boolean(expandedIds[product.id]);
    const isBrokenImg = Boolean(brokenProductIds[product.id]);
    const skuCode = product.sku || `KM0-${product.id}`;
    const eanCode = product.ean || `800${String(product.id).padStart(10, '0')}`;
    const partCode = product.partNumber || `PN-KM0-${product.id}`;
    const producer = resolveProducerForProduct(product);

    return (
      <article
        key={product.id}
        className="rounded-2xl bg-white/[0.06] backdrop-blur-md border border-white/12 overflow-hidden flex flex-col justify-between transition-colors hover:bg-white/[0.08]"
      >
        <button
          type="button"
          onClick={() => toggleExpand(product.id)}
          className="relative w-full h-36 sm:h-48 bg-gradient-to-br from-[#2C3546] to-[#1D2432] overflow-hidden cursor-pointer border-0 p-0 text-left group block"
          title="Tocca la foto per dettagli e codici SKU/EAN/Part Number"
        >
          {product.imageUrl && !isBrokenImg ? (
            <img
              src={product.imageUrl}
              alt={product.name}
              referrerPolicy="no-referrer"
              onError={() =>
                setBrokenProductIds((prev) => ({
                  ...prev,
                  [product.id]: true,
                }))
              }
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 ease-out"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <Sprout className="w-8 h-8 text-emerald-300/65" />
            </div>
          )}
        </button>

        <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
          <div className="space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <h4 className="font-semibold text-slate-50 text-xs sm:text-sm line-clamp-1">
                {product.name}
              </h4>
              <button
                type="button"
                onClick={() => toggleExpand(product.id)}
                className="bg-transparent border-0 p-0 text-xs font-medium text-emerald-200 hover:text-white flex items-center gap-0.5 shrink-0 cursor-pointer"
              >
                {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                <span>Dettagli</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-300">
              <span>{product.category || 'Km 0'}</span>
              {distanceKm !== null && (
                <>
                  <span aria-hidden="true" className="text-slate-500">·</span>
                  <span className="text-sky-200 font-mono tabular-nums">
                    {formatKmLabel(distanceKm)}
                  </span>
                </>
              )}
            </div>

            {product.description && (
              <p className="text-xs text-slate-300/90 leading-snug line-clamp-2">
                {product.description}
              </p>
            )}

            {!hideProducerLink && (
              <button
                type="button"
                onClick={() => handleOpenProducerPage(producer)}
                className="w-full text-left bg-transparent border-0 p-0 pt-0.5 flex items-center gap-1.5 text-xs font-medium text-amber-200 hover:text-white cursor-pointer transition-colors"
              >
                <Store className="w-3.5 h-3.5 shrink-0 text-amber-300/85" />
                <span className="truncate">{producer.name}</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              if (onPickupRoute) {
                onPickupRoute(product);
              } else {
                toast.info(`Coordinate di ritiro individuate per ${product.name} a ${product.location}`);
              }
            }}
            className="w-full py-2 px-3 rounded-lg bg-white/[0.12] hover:bg-emerald-300 text-slate-50 hover:text-[#16202A] text-xs font-semibold cursor-pointer flex items-center justify-center gap-1.5 border border-white/15 hover:border-emerald-300 transition-colors"
            title="Calcola percorso stradale OSRM in Urbano 3D (L+2)"
          >
            <Navigation className="w-3.5 h-3.5" />
            <span>Ritiro Km 0</span>
          </button>

          {isExpanded && (
            <div className="pt-2.5 space-y-2.5 text-xs rounded-xl bg-[#1A202C]/70 border border-white/10 p-3">
              <div className="font-mono text-[11px] text-slate-300 space-y-0.5 tabular-nums">
                <div>SKU: <span className="text-slate-100">{skuCode}</span></div>
                <div>EAN: <span className="text-slate-100">{eanCode}</span></div>
                <div>Part Number: <span className="text-slate-100">{partCode}</span></div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => onOpenChat && onOpenChat(product.merchantId)}
                  className="px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] text-xs font-medium text-slate-100 cursor-pointer flex items-center gap-1 border border-white/10 transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Contatta</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedVideoProduct(product)}
                  className="px-2.5 py-1.5 rounded-lg bg-sky-400/15 hover:bg-sky-400/25 text-sky-200 text-xs font-medium cursor-pointer flex items-center gap-1 border border-sky-300/25 transition-colors"
                >
                  <Video className="w-3.5 h-3.5" />
                  <span>Video Live</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowOrdersHistory(false);
                    setOrderTarget({
                      itemTitle: product.name,
                      sellerUsername: product.merchantId || 'produttore_km0',
                      itemPricePi: Number(product.pricePi) || 1,
                      defaultKmZeroPickup: true,
                      defaultShippingFeePi: 0,
                      locationLabel: product.location,
                    });
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-400/15 hover:bg-emerald-400/25 text-emerald-200 text-xs font-medium cursor-pointer flex items-center gap-1 border border-emerald-300/25 transition-colors"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>Ordina QR</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </article>
    );
  };

  const autoBarItems: ShowcaseAutoBarItem[] = [
    {
      id: 'tipologie',
      label: 'Tipologie',
      imageSrc: km0OrtaggiImg,
      active: viewMode === 'TIPOLOGIE' && !selectedMacroTile && !selectedProducer,
      accent: 'emerald',
      onSelect: () => {
        setSelectedProducer(null);
        setSelectedMacroTileId(null);
        setViewMode('TIPOLOGIE');
      },
    },
    {
      id: 'promo',
      label: 'Promo',
      imageSrc: km0PromoBasketImg,
      active: selectedMacroTileId === 'PROMO_KM0' && !selectedProducer,
      accent: 'rose',
      onSelect: () => handleOpenTipologia('PROMO_KM0'),
    },
    {
      id: 'produttori',
      label: 'Produttori',
      imageSrc: km0FormaggiImg,
      active: viewMode === 'PRODUTTORI' && !selectedProducer,
      accent: 'amber',
      onSelect: () => {
        setSelectedProducer(null);
        setSelectedMacroTileId(null);
        setViewMode('PRODUTTORI');
      },
    },
    {
      id: 'raggio',
      label: radiusFilterKm ? `Raggio ${radiusFilterKm} km` : 'Raggio GPS',
      imageSrc: km0FruttaImg,
      active: showRadiusPanel || radiusFilterKm !== null,
      accent: 'sky',
      onSelect: () => setShowRadiusPanel((prev) => !prev),
    },
    {
      id: 'ordini',
      label: 'Ordini QR',
      imageSrc: km0OlioImg,
      active: showOrdersHistory,
      accent: 'emerald',
      onSelect: () => {
        setOrderTarget(null);
        setShowOrdersHistory(true);
      },
    },
    {
      id: 'gestisci',
      label: 'Gestisci',
      imageSrc: km0PaneImg,
      active: showMobileSyncPanel,
      accent: 'sky',
      onSelect: () => setShowMobileSyncPanel((prev) => !prev),
    },
    {
      id: 'pubblica',
      label: 'Pubblica',
      imageSrc: km0PescatoImg,
      active: showUploadForm,
      accent: 'emerald',
      onSelect: () => setShowUploadForm((prev) => !prev),
    },
  ];

  const isInnerLevel = Boolean(selectedProducer || selectedMacroTile || viewMode === 'PRODUTTORI');
  const headerTitle = selectedProducer
    ? selectedProducer.name
    : selectedMacroTile
      ? selectedMacroTile.label
      : viewMode === 'PRODUTTORI'
        ? 'Produttori Km 0'
        : 'Filiera Km 0';

  if (!isOpen && !embedded) return null;

  return (
    <div
      className={
        embedded
          ? 'w-full h-full flex flex-col bg-[#232A38] bg-[radial-gradient(ellipse_at_top,_rgba(125,211,252,0.09),_transparent_55%),radial-gradient(ellipse_at_bottom_right,_rgba(110,231,183,0.07),_transparent_50%)] overflow-hidden items-center'
          : 'fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-[#12161F]/80 backdrop-blur-md animate-in fade-in duration-200'
      }
    >
      <div
        className={
          embedded
            ? 'relative w-full max-w-5xl flex-1 min-h-0 bg-transparent flex flex-col text-slate-50 overflow-hidden'
            : 'relative w-full max-w-5xl max-h-[92vh] rounded-2xl bg-[#232A38]/95 backdrop-blur-xl border border-white/15 shadow-2xl flex flex-col text-slate-50 overflow-hidden'
        }
      >
        {/* Header essenziale: solo titolo + indietro quando serve */}
        <header className="px-4 sm:px-6 h-12 bg-[#232A38]/80 backdrop-blur-xl border-b border-white/10 shrink-0 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {isInnerLevel && (
              <button
                type="button"
                onClick={handleBack}
                className="p-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-slate-100 border border-white/12 cursor-pointer shrink-0 transition-colors"
                aria-label="Indietro"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <h2 className="text-sm sm:text-base font-semibold tracking-tight text-slate-50 truncate">
              {headerTitle}
            </h2>
            {!isInnerLevel && userLocationLabel && (
              <span className="hidden sm:inline text-xs text-slate-400 truncate">
                · {userLocationLabel}
              </span>
            )}
          </div>

          {!embedded && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] border border-white/10 text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
              aria-label="Chiudi vetrina Km 0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </header>

        {/* Barra interna a scomparsa solo immagini, leggibile e rotante continua */}
        <ShowcaseAutoBar
          items={autoBarItems}
          visible={isBarVisible}
          onReveal={() => setIsBarVisible(true)}
          onHide={() => setIsBarVisible(false)}
          ariaLabel="Filiera Km 0"
          autoRotate={true}
          accentTheme="emerald"
        />

        {/* Corpo scorrevole */}
        <div
          onScroll={handleBodyScroll}
          className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y px-4 sm:px-6 py-4 space-y-5"
        >
          <DisappearingAdBanner placement="vetrina_km0" countryCode={countryCode} />

          {/* Pannello raggio GPS (solo se richiamato dalla barra) */}
          {showRadiusPanel && (
            <div className="rounded-2xl bg-white/[0.06] backdrop-blur-xl border border-white/12 p-3.5 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-slate-300 mr-1 flex items-center gap-1 shrink-0">
                  <MapPin className="w-3.5 h-3.5 text-emerald-300/85" />
                  <span>Raggio:</span>
                </span>
                {KM0_RADIUS_OPTIONS.map((opt) => {
                  const isSelected = radiusFilterKm === opt.value;
                  const disabled = opt.value !== null && !safeUserCoords;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      disabled={disabled}
                      onClick={() => setRadiusFilterKm(opt.value)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                        disabled
                          ? 'bg-white/[0.02] border-white/5 text-slate-500 cursor-not-allowed'
                          : isSelected
                            ? 'bg-emerald-300/20 border-emerald-300/40 text-emerald-100 cursor-pointer'
                            : 'bg-white/[0.05] border-white/10 text-slate-300 hover:text-white cursor-pointer'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
                {!safeUserCoords && (
                  <span className="text-xs text-amber-200/85 ml-1">
                    Coordinate GPS non disponibili: filtro distanze disattivato.
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowRadiusPanel(false)}
                className="bg-transparent border-0 text-xs text-slate-300 hover:text-white cursor-pointer"
              >
                Chiudi
              </button>
            </div>
          )}

          {showMobileSyncPanel && (
            <section className="rounded-2xl bg-white/[0.06] backdrop-blur-xl border border-white/12 p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-sky-300" />
                  <h3 className="text-sm font-semibold text-slate-50">
                    Aggiorna dal Cellulare (App, Web e Mini-App)
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMobileSyncPanel(false)}
                  className="bg-transparent border-0 text-slate-300 hover:text-white text-xs font-medium cursor-pointer"
                >
                  Chiudi
                </button>
              </div>

              {!currentFirebaseUid ? (
                <p className="text-xs text-amber-200/90 leading-relaxed">
                  Accedi al tuo profilo per modificare in tempo reale la tua attività e sincronizzarla sia dentro HAVE2WANT sia sulla pagina pubblica /negozio.
                </p>
              ) : (
                <div className="space-y-4">
                  {myOwnedCloudShops.length === 0 ? (
                    <p className="text-xs text-slate-300 leading-relaxed">
                      Non hai ancora un&apos;attività registrata con questo account su Firestore. Quando ne crei una dal pannello attività, qui potrai aggiornarne posizione itinerante, disponibilità e vetrina in un tocco.
                    </p>
                  ) : (
                    <div className="space-y-3 rounded-xl bg-[#1A202C]/60 border border-white/10 p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <select
                          value={editingShopDraft?.shopId || myOwnedCloudShops[0].id}
                          onChange={(e) => {
                            const found = myOwnedCloudShops.find((s) => String(s.id) === e.target.value);
                            if (found) {
                              setEditingShopDraft({
                                shopId: String(found.id),
                                city: String(found.city || ''),
                                itineraryNote: String(found.itineraryNote || ''),
                                isAvailableToday: found.isAvailableToday !== false,
                                activityType: (found.activityType as MerchantActivityType) || 'negozio',
                              });
                            }
                          }}
                          className="px-3 py-2 rounded-lg text-xs bg-[#232A38] text-slate-100 border border-white/15 focus:outline-none focus:border-sky-300/60"
                        >
                          {myOwnedCloudShops.map((shop) => (
                            <option key={shop.id} value={shop.id}>
                              {shop.name} ({getMerchantActivityLabel(shop.activityType)})
                            </option>
                          ))}
                        </select>

                        {editingShopDraft?.shopId && (() => {
                          const activeShop = myOwnedCloudShops.find(
                            (s) => String(s.id) === editingShopDraft.shopId
                          );
                          const access = getShopPublicAccessState(activeShop);
                          return (
                            <div className="flex items-center gap-2 flex-wrap">
                              {activeShop?.exclusiveCategoryFounder && access.allowed && (
                                <span className="inline-flex items-center gap-1 text-xs text-amber-200 font-medium">
                                  <Award className="w-3.5 h-3.5 text-amber-300" />
                                  <span>
                                    Esclusiva #1 · -{activeShop.exclusiveDiscountPercent || 50}% Fiducia
                                    {access.remainingDays !== null ? ` · ${access.remainingDays}gg prova` : ''}
                                  </span>
                                </span>
                              )}
                              {!access.allowed ? (
                                <span className="inline-flex items-center gap-1 text-xs text-amber-200/90 font-medium">
                                  <Lock className="w-3.5 h-3.5" />
                                  <span>
                                    {access.reason === 'trial_expired'
                                      ? 'Prova 30gg scaduta'
                                      : 'Solo App (Esclusiva #1 già assegnata)'}
                                  </span>
                                </span>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const copied = await copyPublicShopLink(editingShopDraft.shopId);
                                      if (copied) toast.success('Link Mini-App copiato!');
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-xs font-medium text-slate-100 border border-white/10 flex items-center gap-1.5 cursor-pointer transition-colors"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                    <span>Copia Link</span>
                                  </button>
                                  <a
                                    href={buildMerchantPublicUrls(editingShopDraft.shopId).publicPath}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-3 py-1.5 rounded-lg bg-emerald-300 hover:bg-emerald-200 text-[#16202A] text-xs font-semibold flex items-center gap-1.5 transition-colors"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                    <span>Apri Mini-App</span>
                                  </a>
                                </>
                              )}
                            </div>
                          );
                        })()}
                      </div>

                      {editingShopDraft && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                          <select
                            value={editingShopDraft.activityType}
                            onChange={(e) =>
                              setEditingShopDraft((prev) =>
                                prev ? { ...prev, activityType: e.target.value as MerchantActivityType } : prev
                              )
                            }
                            className="p-2.5 rounded-lg bg-[#232A38] border border-white/12 text-slate-100 focus:outline-none focus:border-sky-300/60"
                          >
                            {MERCHANT_ACTIVITY_OPTIONS.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={editingShopDraft.city}
                            onChange={(e) =>
                              setEditingShopDraft((prev) =>
                                prev ? { ...prev, city: e.target.value } : prev
                              )
                            }
                            placeholder="Città o zona attuale"
                            className="p-2.5 rounded-lg bg-[#232A38] border border-white/12 text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-300/60"
                          />
                          <label className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#232A38] border border-white/12 cursor-pointer text-slate-200">
                            <input
                              type="checkbox"
                              checked={editingShopDraft.isAvailableToday}
                              onChange={(e) =>
                                setEditingShopDraft((prev) =>
                                  prev ? { ...prev, isAvailableToday: e.target.checked } : prev
                                )
                              }
                              className="accent-emerald-300"
                            />
                            <span>Disponibile oggi</span>
                          </label>
                          <input
                            type="text"
                            value={editingShopDraft.itineraryNote}
                            onChange={(e) =>
                              setEditingShopDraft((prev) =>
                                prev ? { ...prev, itineraryNote: e.target.value } : prev
                              )
                            }
                            placeholder="Itinerario, mercato o tratta di oggi"
                            className="sm:col-span-2 p-2.5 rounded-lg bg-[#232A38] border border-white/12 text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-300/60"
                          />
                          <button
                            type="button"
                            disabled={isSavingShopMobile}
                            onClick={async () => {
                              const targetShop = myOwnedCloudShops.find(
                                (s) => String(s.id) === editingShopDraft.shopId
                              );
                              if (!targetShop) return;
                              setIsSavingShopMobile(true);
                              try {
                                const ok = await syncMerchantShopFromPhone(targetShop, {
                                  city: editingShopDraft.city.trim(),
                                  itineraryNote: editingShopDraft.itineraryNote.trim(),
                                  isAvailableToday: editingShopDraft.isAvailableToday,
                                  activityType: editingShopDraft.activityType,
                                });
                                if (ok) {
                                  toast.success('Aggiornato live su App, Web e Mini-App!');
                                } else {
                                  toast.error('Impossibile salvare su Firestore.');
                                }
                              } finally {
                                setIsSavingShopMobile(false);
                              }
                            }}
                            className="px-3 py-2.5 rounded-lg bg-sky-300 hover:bg-sky-200 disabled:opacity-50 text-[#16202A] font-semibold border-0 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>{isSavingShopMobile ? 'Sync...' : 'Salva Live'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {myOwnedCloudProducts.length > 0 && (
                    <div className="space-y-2.5">
                      <div className="text-xs font-medium text-emerald-200">
                        I tuoi prodotti pubblicati ({myOwnedCloudProducts.length})
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {myOwnedCloudProducts.slice(0, 6).map((prod) => {
                          const isEditing = editingProductId === prod.id;
                          return (
                            <div
                              key={prod.id}
                              className="p-3 rounded-xl bg-[#1A202C]/60 border border-white/10 space-y-2 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <strong className="text-slate-100 font-semibold truncate">{prod.name}</strong>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isEditing) {
                                      setEditingProductId(null);
                                    } else {
                                      setEditingProductId(prod.id);
                                      setProductEditDraft({
                                        pricePi: String(prod.pricePi ?? ''),
                                        location: String(prod.location || ''),
                                        description: String(prod.description || ''),
                                      });
                                    }
                                  }}
                                  className="px-2.5 py-1 rounded-md bg-white/[0.08] hover:bg-white/[0.15] text-sky-200 text-xs font-medium border-0 cursor-pointer transition-colors"
                                >
                                  {isEditing ? 'Annulla' : 'Modifica'}
                                </button>
                              </div>
                              {isEditing ? (
                                <div className="space-y-2">
                                  <div className="grid grid-cols-2 gap-2">
                                    <input
                                      type="number"
                                      step="0.1"
                                      value={productEditDraft.pricePi}
                                      onChange={(e) =>
                                        setProductEditDraft((p) => ({ ...p, pricePi: e.target.value }))
                                      }
                                      placeholder="Quota interna (π)"
                                      className="p-2 rounded-lg bg-[#232A38] border border-white/12 text-slate-100 placeholder:text-slate-400"
                                    />
                                    <input
                                      type="text"
                                      value={productEditDraft.location}
                                      onChange={(e) =>
                                        setProductEditDraft((p) => ({ ...p, location: e.target.value }))
                                      }
                                      placeholder="Zona oggi"
                                      className="p-2 rounded-lg bg-[#232A38] border border-white/12 text-slate-100 placeholder:text-slate-400"
                                    />
                                  </div>
                                  <input
                                    type="text"
                                    value={productEditDraft.description}
                                    onChange={(e) =>
                                      setProductEditDraft((p) => ({ ...p, description: e.target.value }))
                                    }
                                    placeholder="Descrizione aggiornata"
                                    className="w-full p-2 rounded-lg bg-[#232A38] border border-white/12 text-slate-100 placeholder:text-slate-400"
                                  />
                                  <button
                                    type="button"
                                    disabled={isSavingProductMobile}
                                    onClick={async () => {
                                      setIsSavingProductMobile(true);
                                      try {
                                        const parsedPrice = Number(productEditDraft.pricePi);
                                        const ok = await syncMerchantProductFromPhone(prod, {
                                          pricePi:
                                            Number.isFinite(parsedPrice) && parsedPrice >= 0
                                              ? parsedPrice
                                              : prod.pricePi,
                                          location: productEditDraft.location.trim(),
                                          description: productEditDraft.description.trim(),
                                        });
                                        if (ok) {
                                          setProducts((prev) =>
                                            prev.map((item) =>
                                              item.id === prod.id
                                                ? {
                                                    ...item,
                                                    pricePi:
                                                      Number.isFinite(parsedPrice) && parsedPrice >= 0
                                                        ? parsedPrice
                                                        : item.pricePi,
                                                    location: productEditDraft.location.trim(),
                                                    description: productEditDraft.description.trim(),
                                                  }
                                                : item
                                            )
                                          );
                                          setEditingProductId(null);
                                          toast.success('Prodotto sincronizzato live!');
                                        } else {
                                          toast.error('Errore salvataggio prodotto.');
                                        }
                                      } finally {
                                        setIsSavingProductMobile(false);
                                      }
                                    }}
                                    className="w-full py-2 rounded-lg bg-emerald-300 hover:bg-emerald-200 text-[#16202A] font-semibold border-0 cursor-pointer transition-colors"
                                  >
                                    {isSavingProductMobile ? 'Salvataggio...' : 'Aggiorna Live'}
                                  </button>
                                </div>
                              ) : (
                                <div className="text-xs text-slate-300">
                                  {prod.category || 'Km 0'} · {prod.location || 'Zona locale'}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {showUploadForm && (
            <form
              onSubmit={handlePayAndPublish}
              className="rounded-2xl bg-white/[0.06] backdrop-blur-xl border border-white/12 p-4 sm:p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="text-sm font-semibold text-slate-50">
                  Nuova locandina diretta dal produttore
                </h3>
                <span className="text-xs font-mono text-amber-200/90 tabular-nums">
                  {isTestnet ? 'Pi Testnet · Spot Ads' : 'Pi SDK · Spot Ads'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-slate-100">
                <input
                  type="text"
                  placeholder="Nome prodotto o raccolto"
                  required
                  value={newProduct.name}
                  onChange={(e) => setNewProduct({ ...newProduct, name: e.target.value })}
                  className="p-2.5 rounded-lg text-sm bg-[#1A202C]/70 border border-white/12 text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-300/60"
                />
                <select
                  value={newProduct.category}
                  onChange={(e) => setNewProduct({ ...newProduct, category: e.target.value })}
                  className="p-2.5 rounded-lg text-sm bg-[#1A202C]/70 border border-white/12 text-slate-100 focus:outline-none focus:border-emerald-300/60"
                >
                  <option value="ORTAGGI">Verdure e Ortaggi</option>
                  <option value="FRUTTA">Frutta di Stagione</option>
                  <option value="CARNE">Carne e Salumi</option>
                  <option value="ITTICO">Ittici e Frutti di Mare</option>
                  <option value="CASEIFICIO">Formaggi e Latticini</option>
                  <option value="UOVA_MIELE">Uova e Miele</option>
                  <option value="OLIO_CONSERVE">Olio e Conserve</option>
                  <option value="PANE_FORNO">Pane e Forno</option>
                  <option value="PROMO">Promo / Cesto Misto di Zona</option>
                  <option value="PESCATO">Pescato Locale di Banchina</option>
                  <option value="MOLLUSCHI">Crostacei e Molluschi</option>
                  <option value="MACELLERIA">Macelleria Tradizionale</option>
                  <option value="MIELE_OLIO">Miele, Olio e Conserve Artigianali</option>
                  <option value="ORTOFRUTTA">Ortofrutta Diretta dal Campo</option>
                  <option value="PESCHERIA">Pescheria</option>
                </select>
                <input
                  type="text"
                  placeholder="Località o comune del produttore"
                  required
                  value={newProduct.location}
                  onChange={(e) => setNewProduct({ ...newProduct, location: e.target.value })}
                  className="p-2.5 rounded-lg text-sm bg-[#1A202C]/70 border border-white/12 text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-300/60"
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="Valore ordine QR interno (π, nascosto in vetrina)"
                  required
                  value={newProduct.pricePi}
                  onChange={(e) => setNewProduct({ ...newProduct, pricePi: e.target.value })}
                  className="p-2.5 rounded-lg text-sm bg-[#1A202C]/70 border border-white/12 text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-300/60"
                />
                <input
                  type="text"
                  placeholder="SKU (opzionale)"
                  value={newProduct.sku}
                  onChange={(e) => setNewProduct({ ...newProduct, sku: e.target.value })}
                  className="p-2.5 rounded-lg text-xs bg-[#1A202C]/70 border border-white/12 text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-300/60"
                />
                <input
                  type="text"
                  placeholder="EAN / Part Number (opzionale)"
                  value={newProduct.ean}
                  onChange={(e) => setNewProduct({ ...newProduct, ean: e.target.value })}
                  className="p-2.5 rounded-lg text-xs bg-[#1A202C]/70 border border-white/12 text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-300/60"
                />
              </div>

              <textarea
                rows={2}
                placeholder="Descrizione raccolta, origine e condizioni reali..."
                value={newProduct.description}
                onChange={(e) => setNewProduct({ ...newProduct, description: e.target.value })}
                className="w-full p-2.5 rounded-lg text-xs bg-[#1A202C]/70 border border-white/12 text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-300/60"
              />

              {km0AiReport && (
                <div className="p-3 rounded-xl bg-[#1A202C]/70 border border-white/10 text-xs space-y-1">
                  <div className="font-semibold text-emerald-200">Verifica Commerciante AI</div>
                  {km0AiReport.missingFields.length > 0 && (
                    <div className="text-amber-200">
                      Campi mancanti: {km0AiReport.missingFields.join(', ')}
                    </div>
                  )}
                  {km0AiReport.drawbacksOrRisks.map((d, i) => (
                    <div key={i} className="text-amber-100/90">• {d}</div>
                  ))}
                  {km0AiReport.transparencyNotices.slice(0, 2).map((t, i) => (
                    <div key={i} className="text-slate-300">• {t}</div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between py-1 text-xs">
                <span className="font-medium text-slate-200">
                  Accetti pagamenti diretti in Pi Network? (Tariffa scontata -50%)
                </span>
                <input
                  type="checkbox"
                  checked={acceptsPi}
                  onChange={(e) => setAcceptsPi(e.target.checked)}
                  className="w-4 h-4 accent-emerald-300 cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <button
                  type="button"
                  onClick={() => setPublishMode('AD_VIEW')}
                  className={`p-3 rounded-xl text-left font-medium flex items-center gap-2 cursor-pointer border transition-colors ${
                    publishMode === 'AD_VIEW'
                      ? 'bg-emerald-300/20 border-emerald-300/45 text-emerald-50'
                      : 'bg-[#1A202C]/60 border-white/10 text-slate-300 hover:text-white'
                  }`}
                >
                  <PlayCircle className="w-4 h-4 shrink-0 text-emerald-300" />
                  <span>Sblocca gratis con Spot Pi Ads</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPublishMode('PI_SDK')}
                  className={`p-3 rounded-xl text-left font-medium flex items-center justify-between gap-2 cursor-pointer border transition-colors ${
                    publishMode === 'PI_SDK'
                      ? 'bg-amber-300/20 border-amber-300/45 text-amber-100'
                      : 'bg-[#1A202C]/60 border-white/10 text-slate-300 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <Coins className="w-4 h-4 shrink-0 text-amber-300" />
                    <span>Pi SDK diretto ({discountedDailyPi} π)</span>
                  </span>
                  <span className="text-[11px] font-mono text-slate-400 line-through tabular-nums">
                    {fullDailyPi} π
                  </span>
                </button>
              </div>

              {localEquivalentLabel && (
                <div className="text-xs font-mono text-slate-300 bg-[#1A202C]/60 border border-white/10 rounded-lg px-3 py-2 tabular-nums">
                  Listino scontato -50%: <strong className="text-emerald-200">{discountedDailyPi} π</strong> ≈ {localEquivalentLabel}
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2 text-xs font-medium pt-1">
                <button
                  type="button"
                  onClick={handleRunKm0MerchantAi}
                  disabled={isMerchantAiRunning}
                  className="px-4 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] border border-white/10 text-emerald-200 flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isMerchantAiRunning ? 'Analisi...' : 'Commerciante AI'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowUploadForm(false)}
                  className="px-4 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-slate-200 hover:text-white cursor-pointer transition-colors"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={isPublishing || isAdGatePlaying}
                  className="px-4 py-2 rounded-lg bg-emerald-300 hover:bg-emerald-200 text-[#16202A] font-semibold border-0 cursor-pointer disabled:opacity-60 transition-colors"
                >
                  {isAdGatePlaying
                    ? 'Spot in corso...'
                    : isPublishing
                      ? 'Pubblicazione...'
                      : publishMode === 'AD_VIEW'
                        ? 'Guarda Spot e Pubblica'
                        : `Paga ${discountedDailyPi} π e Pubblica`}
                </button>
              </div>
            </form>
          )}

          {/* LIVELLO 1: SOLO le 9 Tipologie (mosaico asimmetrico "su e giù" 3x3 — zero duplicati sotto!) */}
          {!selectedProducer && !selectedMacroTile && viewMode === 'TIPOLOGIE' && (
            <section className="pt-2 pb-12 sm:pb-14 space-y-3">
              {availableProducers.length > 0 && (
                <div className="flex items-center gap-2 rounded-xl bg-white/[0.06] border border-white/12 px-3 py-2">
                  <Users className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  <select
                    id="km0-producer-filter-home"
                    aria-label="Filtra per produttore o agricoltore"
                    value={producerFilterKey}
                    onChange={(e) => {
                      const val = e.target.value;
                      setProducerFilterKey(val);
                      if (val !== 'ALL') {
                        const chosen = availableProducers.find((p) => p.key === val);
                        if (chosen) setSelectedProducer(chosen);
                      }
                    }}
                    className="flex-1 bg-transparent text-xs text-white focus:outline-none cursor-pointer"
                  >
                    <option value="ALL" className="bg-slate-900 text-white">
                      Tutti i produttori / agricoltori ({availableProducers.length})
                    </option>
                    {availableProducers.map((pr) => (
                      <option key={pr.key} value={pr.key} className="bg-slate-900 text-white">
                        {pr.name} · {pr.location}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="grid grid-cols-3 gap-2 sm:gap-3.5">
                {KM0_MACRO_TILES.map((tile, idx) => {
                  const colOffset =
                    idx % 3 === 1
                      ? 'translate-y-5 sm:translate-y-7'
                      : idx % 3 === 2
                        ? '-translate-y-2 sm:-translate-y-3'
                        : '';
                  const imgBroken = Boolean(brokenTileIds[tile.id]);
                  const FallbackIcon = getTileFallbackIcon(tile.id);
                  return (
                    <button
                      key={tile.id}
                      type="button"
                      onClick={() => handleOpenTipologia(tile.id)}
                      className={`group relative aspect-[3/4] rounded-2xl overflow-hidden border border-white/15 p-0 text-left cursor-pointer ${tile.fallbackClass} ${colOffset} shadow-lg transition-transform duration-200 ease-out hover:-translate-y-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300`}
                    >
                      {!imgBroken ? (
                        <img
                          src={tile.imageUrl}
                          alt={tile.label}
                          loading="eager"
                          decoding="async"
                          className="absolute inset-0 w-full h-full object-cover opacity-95 group-hover:scale-105 transition-transform duration-300 ease-out"
                        />
                      ) : (
                        <div className="absolute inset-0 flex items-center justify-center">
                          <FallbackIcon className="w-10 h-10 text-white/40" />
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-[#111722]/92 via-[#111722]/22 to-[#111722]/28" />

                      <div className="relative h-full p-2.5 sm:p-4 flex flex-col justify-end">
                        <div className="rounded-xl bg-[#1C2432]/65 backdrop-blur-md border border-white/12 px-2.5 py-2 sm:px-3 sm:py-2.5">
                          <div className="text-xs sm:text-sm font-semibold text-white leading-snug whitespace-normal break-words">
                            {tile.id === 'OLIO_CONSERVE' ? (
                              <>
                                Olio e<br />Conserve
                              </>
                            ) : (
                              tile.label
                            )}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* LIVELLO 2: SOLO i Prodotti della Tipologia scelta (zero prezzi; clic sul produttore -> Livello 3) */}
          {!selectedProducer && selectedMacroTile && (
            <section className="space-y-4 pb-8">
              {availableProducers.length > 0 && (
                <div className="flex items-center gap-2 rounded-xl bg-white/[0.06] border border-white/12 px-3 py-2">
                  <Users className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  <select
                    id="km0-producer-filter"
                    aria-label="Filtra per singolo produttore o agricoltore"
                    value={producerFilterKey}
                    onChange={(e) => setProducerFilterKey(e.target.value)}
                    className="flex-1 bg-transparent text-xs text-white focus:outline-none cursor-pointer"
                  >
                    <option value="ALL" className="bg-slate-900 text-white">
                      Tutti i produttori / agricoltori ({availableProducers.length})
                    </option>
                    {availableProducers.map((pr) => (
                      <option key={pr.key} value={pr.key} className="bg-slate-900 text-white">
                        {pr.name} · {pr.location}
                      </option>
                    ))}
                  </select>
                  {producerFilterKey !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => setProducerFilterKey('ALL')}
                      className="text-[10px] font-bold text-amber-300 hover:text-amber-200 cursor-pointer whitespace-nowrap"
                    >
                      Azzera
                    </button>
                  )}
                </div>
              )}

              {productsHiddenNoCoords > 0 && (
                <div className="text-xs text-amber-200/90">
                  {productsHiddenNoCoords} prodotto/i nascosti dal filtro raggio perché privi di coordinate GPS valide.
                </div>
              )}

              {filteredProducts.length === 0 ? (
                <div className="rounded-2xl p-6 bg-white/[0.06] backdrop-blur-md border border-white/12 text-xs text-slate-300 space-y-3">
                  <p className="leading-relaxed">
                    {radiusFilterKm !== null && safeUserCoords
                      ? `Nessun prodotto pubblicato in "${selectedMacroTile.label}" entro ${radiusFilterKm} km.`
                      : `Nessun prodotto pubblicato finora in "${selectedMacroTile.label}".`}
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setShowUploadForm(true)}
                      className="px-4 py-2 rounded-lg bg-emerald-300 hover:bg-emerald-200 text-[#16202A] text-xs font-semibold border-0 cursor-pointer transition-colors"
                    >
                      Pubblica il primo prodotto
                    </button>
                    {matchingMerchantsCountForTile > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMacroTileId(null);
                          setViewMode('PRODUTTORI');
                        }}
                        className="px-4 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-amber-200 text-xs font-medium border border-white/12 cursor-pointer transition-colors"
                      >
                        Vedi produttori ({matchingMerchantsCountForTile})
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3.5 sm:gap-4">
                  {filteredProducts.map(({ item: product, distanceKm }) =>
                    renderProductCard(product, distanceKm, false)
                  )}
                </div>
              )}
            </section>
          )}

          {/* Vista Elenco Produttori (solo se selezionata dalla barra a scomparsa) */}
          {!selectedProducer && !selectedMacroTile && viewMode === 'PRODUTTORI' && (
            <section className="space-y-3 pb-8">
              {merchantsHiddenNoCoords > 0 && (
                <div className="text-xs text-amber-200/90">
                  {merchantsHiddenNoCoords} produttore/i nascosti dal filtro raggio perché privi di coordinate GPS valide.
                </div>
              )}

              {filteredMerchants.length === 0 ? (
                <div className="rounded-2xl p-5 bg-white/[0.06] backdrop-blur-md border border-white/12 text-xs text-slate-300 leading-relaxed">
                  {radiusFilterKm !== null && safeUserCoords
                    ? `Nessun produttore Km 0 verificato entro ${radiusFilterKm} km dalla tua posizione.`
                    : 'Nessun produttore Km 0 verificato registrato al momento. I profili reali compaiono qui appena le aziende attivano il loro PIN sulla mappa.'}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {filteredMerchants.map(({ item: merchant, distanceKm }, idx) => {
                    const key = String(merchant.id || `m_${idx}`);
                    const profileRef: ProducerProfileRef = {
                      key,
                      name: String(merchant.name || 'Produttore Km 0'),
                      location: String(merchant.city || merchant.address || merchant.location || merchant.category || 'Filiera locale'),
                      verified: Boolean(merchant.verified || merchant.badge),
                      merchant,
                      distanceKm,
                    };
                    const count = products.filter((p) => productBelongsToProducer(p, profileRef)).length;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleOpenProducerPage(profileRef)}
                        className="rounded-2xl bg-white/[0.06] hover:bg-white/[0.1] backdrop-blur-md border border-white/12 p-4 text-left flex items-center justify-between gap-3 cursor-pointer transition-colors"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="text-sm font-semibold text-slate-50 truncate">
                            {profileRef.name}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-300">
                            <span className="truncate">{profileRef.location}</span>
                            {profileRef.verified && (
                              <>
                                <span aria-hidden="true" className="text-slate-500">·</span>
                                <span className="inline-flex items-center gap-1 text-emerald-200 font-medium">
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                  <span>Verificato</span>
                                </span>
                              </>
                            )}
                            {distanceKm !== null && (
                              <>
                                <span aria-hidden="true" className="text-slate-500">·</span>
                                <span className="text-sky-200 font-mono tabular-nums">
                                  {formatKmLabel(distanceKm)}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                        <span className="text-xs text-slate-300 tabular-nums shrink-0">
                          {count} {count === 1 ? 'prodotto' : 'prodotti'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* LIVELLO 3: Pagina dedicata del Produttore con TUTTI i suoi prodotti */}
          {selectedProducer && (
            <section className="space-y-5 pb-8">
              <div className="rounded-2xl bg-white/[0.07] backdrop-blur-xl border border-white/14 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Store className="w-4 h-4 text-amber-300 shrink-0" />
                    <h3 className="text-base font-semibold text-slate-50 truncate">
                      {selectedProducer.name}
                    </h3>
                    {selectedProducer.verified && (
                      <span className="inline-flex items-center gap-1 text-xs text-emerald-200 font-medium">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Verificato</span>
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-300">
                    <span>{selectedProducer.location}</span>
                    {selectedProducer.distanceKm !== null && (
                      <>
                        <span aria-hidden="true" className="text-slate-500">·</span>
                        <span className="text-sky-200 font-mono tabular-nums">
                          {formatKmLabel(selectedProducer.distanceKm)}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true" className="text-slate-500">·</span>
                    <span className="tabular-nums">
                      {producerProducts.length} {producerProducts.length === 1 ? 'prodotto' : 'prodotti'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {selectedProducer.merchant && Boolean(toValidCoords(selectedProducer.merchant)) && onLocateMerchant && (
                    <button
                      type="button"
                      onClick={() => onLocateMerchant(selectedProducer.merchant!)}
                      className="px-3 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] border border-white/12 text-sky-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Mappa 3D</span>
                    </button>
                  )}
                  {onOpenChat && (
                    <button
                      type="button"
                      onClick={() => onOpenChat(selectedProducer.key)}
                      className="px-3 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] border border-white/12 text-slate-100 text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Contatta</span>
                    </button>
                  )}
                  {selectedProducer.merchant && onSelectMerchant && (
                    <button
                      type="button"
                      onClick={() => onSelectMerchant(selectedProducer.merchant!)}
                      className="px-3 py-2 rounded-lg bg-emerald-300 hover:bg-emerald-200 text-[#16202A] text-xs font-semibold border-0 cursor-pointer transition-colors"
                    >
                      Scheda PIN
                    </button>
                  )}
                </div>
              </div>

              {producerProducts.length === 0 ? (
                <div className="rounded-2xl p-5 bg-white/[0.05] backdrop-blur-md border border-white/10 text-xs text-slate-300">
                  Questo produttore non ha ancora pubblicato prodotti in vetrina.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3.5 sm:gap-4">
                  {producerProducts.map(({ item: product, distanceKm }) =>
                    renderProductCard(product, distanceKm, true)
                  )}
                </div>
              )}
            </section>
          )}
        </div>

        {selectedVideoProduct && (
          <PiChatUnifiedHub
            isOpen={true}
            initialTab="VIDEO"
            currentUserId={currentUser?.id || 'u1'}
            chatRoomId={`km0_${selectedVideoProduct.id}`}
            recipientName={selectedVideoProduct.name}
            onClose={() => setSelectedVideoProduct(null)}
          />
        )}

        <MarketplaceOrderModal
          isOpen={Boolean(orderTarget) || showOrdersHistory}
          targetItem={orderTarget}
          currentUsername={currentUser?.username || 'pioneer_me'}
          onClose={() => {
            setOrderTarget(null);
            setShowOrdersHistory(false);
          }}
        />
      </div>
    </div>
  );
}
