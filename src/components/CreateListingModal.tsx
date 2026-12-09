import React, { useState, useRef, useEffect } from "react";
import { motion } from "motion/react";
import {
  Plus,
  X,
  Coins,
  HeartHandshake,
  Sparkles,
  MapPin,
  GraduationCap,
  CheckCircle2,
  Mic,
  Camera,
  Trash2,
  FlaskConical,
  ArrowRightLeft,
  SlidersHorizontal,
  Film,
  Sprout,
  Megaphone,
  ShoppingBag,
  Wand2,
  Link2,
  Loader2,
  Music,
} from "lucide-react";
import {
  HaveWantListing,
  InteractionIntent,
  InteractionForm9,
  RealCategoryKey,
  RealSubcategoryKey,
  PioneerUser,
} from "../types";
import { REAL_CATEGORIES_MATRIX } from "../categories";
import { toast } from "sonner";
import { publishProductApi } from "../lib/testnetEngine";
import { spendPoints } from "../lib/communityRewardsService";
import { getCachedPiMarketData } from "../lib/piRealPriceService";
import { findCountryByNameOrCode, isValidCoord, WORLD_COUNTRIES } from "../lib/worldAtlas";
import { getCurrentPiAccessToken } from "../lib/piSdkService";
import { buildApiUrl } from "../lib/apiConfig";
import {
  publishDefiancePostToCloud,
  publishKm0ListingToCloud,
  publishShopToCloud,
} from "../lib/firestoreService";
import { publishSyncMessage } from "../lib/freeServicesConfig";
import { DisappearingAdBanner, useCommandAdPair } from "./have2want/DisappearingAdBanner";
import illustrationP2p from "@/assets/images/ad_illustration_p2p_1796831877688.jpg";
import illustrationKm0 from "@/assets/images/ad_illustration_km0_1796831877862.jpg";
import illustrationPulse from "@/assets/images/ad_illustration_pulse_1796831879603.jpg";
import illustrationSponsor from "@/assets/images/ad_illustration_sponsor_1796831878336.jpg";

type TargetSection = "LISTING" | "KM0" | "PULSE" | "AD";
type PulseMediaKind = "VIDEO" | "MUSIC_VIDEO" | "AUDIO";

const TARGET_SECTION_CARDS: Array<{
  id: TargetSection;
  label: string;
  hint: string;
  illustration: string;
  badge: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "LISTING",
    label: "Annuncio / Scambio",
    hint: "Vendo, Baratto, Cerco",
    illustration: illustrationP2p,
    badge: "P2P",
    icon: ShoppingBag,
  },
  {
    id: "KM0",
    label: "Km0 / Vetrina",
    hint: "Produttori locali",
    illustration: illustrationKm0,
    badge: "Km 0",
    icon: Sprout,
  },
  {
    id: "PULSE",
    label: "Video / Musica",
    hint: "Defiance Pulse",
    illustration: illustrationPulse,
    badge: "Pulse",
    icon: Film,
  },
  {
    id: "AD",
    label: "Pubblicità H2W",
    hint: "Spot interno & Globo",
    illustration: illustrationSponsor,
    badge: "Sponsor",
    icon: Megaphone,
  },
];

const CITY_COORDINATES: Record<string, { lat: number; lng: number }> = {
  asti: { lat: 44.9008, lng: 8.2068 },
  torino: { lat: 45.0703, lng: 7.6869 },
  milano: { lat: 45.4642, lng: 9.1900 },
  roma: { lat: 41.9028, lng: 12.4964 },
  firenze: { lat: 43.7696, lng: 11.2558 },
  bologna: { lat: 44.4949, lng: 11.3426 },
  genova: { lat: 44.4056, lng: 8.9463 },
  napoli: { lat: 40.8518, lng: 14.2681 },
  verona: { lat: 45.4384, lng: 10.9916 },
  padova: { lat: 45.4064, lng: 11.8768 },
  biella: { lat: 45.5637, lng: 8.0577 },
  alessandria: { lat: 44.9126, lng: 8.6153 },
  cuneo: { lat: 44.3845, lng: 7.5427 },
};

interface CreateListingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddListing: (listing: HaveWantListing) => void;
  currentUser: PioneerUser;
  defaultIntent?: InteractionIntent;
  defaultCategory?: RealCategoryKey;
  defaultSection?: TargetSection;
}

const INTERACTION_FORMS_9_OPTIONS: { value: InteractionForm9; label: string }[] = [
  { value: "baratto_puro", label: "1. Baratto Puro (Oggetto ↔ Oggetto)" },
  { value: "cessione_pi", label: "2. Cessione in Pi Coin (π)" },
  { value: "ricerca_bisogno", label: "3. Ricerca & Bisogno (Cerco)" },
  { value: "prestito_temporaneo", label: "4. Prestito Temporaneo Utensili/Beni" },
  { value: "passaggio_carpool", label: "5. Passaggio & Trasferta Condivisa" },
  { value: "competenza_servizio", label: "6. Competenza & Manodopera Locale" },
  { value: "km0_filiera_corta", label: "7. Filiera Corta & Prodotti Km Zero" },
  { value: "scambio_libri_scuola", label: "8. Scambio Testi & Libri Scolastici" },
  { value: "orientamento_gratuito_specialista", label: "9. Orientamento Gratuito Specialisti" },
];

export const CreateListingModal: React.FC<CreateListingModalProps> = ({
  isOpen,
  onClose,
  onAddListing,
  currentUser,
  defaultIntent = "BARATTO_SCAMBIO",
  defaultCategory = "casa_fai_da_te",
  defaultSection = "LISTING",
}) => {
  const [targetSection, setTargetSection] = useState<TargetSection>(defaultSection);
  const [lensInput, setLensInput] = useState("");
  const [mediaUrlInput, setMediaUrlInput] = useState("");
  const [pulseMediaKind, setPulseMediaKind] = useState<PulseMediaKind>("VIDEO");
  const [isAiAnalyzing, setIsAiAnalyzing] = useState(false);
  const [aiReady, setAiReady] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);

  const [newTitle, setNewTitle] = useState("");
  const [newIntent, setNewIntent] = useState<InteractionIntent>(defaultIntent);
  const [newInteractionForm, setNewInteractionForm] = useState<InteractionForm9>("baratto_puro");
  const [newCategory, setNewCategory] = useState<RealCategoryKey>(defaultCategory);
  const [newSubcategory, setNewSubcategory] = useState<RealSubcategoryKey>("arredamento_mobili");
  const [newDescription, setNewDescription] = useState("");
  const [newPiPrice, setNewPiPrice] = useState<number>(14.5);
  const [localFiatPrice, setLocalFiatPrice] = useState<number>(10.0);
  const [selectedCurrency, setSelectedCurrency] = useState<string>("EUR");

  const marketData = getCachedPiMarketData();
  const currentRate =
    selectedCurrency === "USD" ? marketData.marketPrice.priceUsd : marketData.marketPrice.priceEur;

  const handleFiatChange = (valStr: string) => {
    const val = parseFloat(valStr);
    if (isNaN(val) || val < 0) {
      setLocalFiatPrice(0);
      setNewPiPrice(0);
      return;
    }
    setLocalFiatPrice(val);
    const convertedPi = Number((val / (currentRate || 1)).toFixed(2));
    setNewPiPrice(convertedPi);
  };

  const handlePiChange = (valStr: string) => {
    const val = parseFloat(valStr);
    if (isNaN(val) || val < 0) {
      setNewPiPrice(0);
      setLocalFiatPrice(0);
      return;
    }
    setNewPiPrice(val);
    const convertedFiat = Number((val * (currentRate || 1)).toFixed(2));
    setLocalFiatPrice(convertedFiat);
  };

  const [newDesiredExchange, setNewDesiredExchange] = useState("");
  const [newCity, setNewCity] = useState(currentUser.city?.split("/")[0]?.trim() || "");
  const [newProvince, setNewProvince] = useState(currentUser.province || "");
  const [newImageUrl, setNewImageUrl] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [selectedVideoOrAudioUrl, setSelectedVideoOrAudioUrl] = useState<string>("");
  const [isDragging, setIsDragging] = useState(false);
  const [dictatingField, setDictatingField] = useState<"lens" | "title" | "description" | "exchange" | null>(null);
  const [hasUsedVoiceAI, setHasUsedVoiceAI] = useState(false);
  const [isDemoListing, setIsDemoListing] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeRecognitionRef = useRef<any>(null);

  const {
    activeAd: commandAd,
    triggerLoadAd,
    triggerPublishAd,
    clearAd,
  } = useCommandAdPair("Creazione Unificata H2W");

  useEffect(() => {
    if (isOpen) {
      triggerLoadAd();
      setTargetSection(defaultSection);
    }
  }, [isOpen, defaultSection, triggerLoadAd]);

  const runGoogleLensAssist = async (opts?: {
    overridePrompt?: string;
    overrideImageBase64?: string;
    overrideMimeType?: string;
    overrideMediaUrl?: string;
    section?: TargetSection;
  }) => {
    const activeSection = opts?.section || targetSection;
    const promptText = (opts?.overridePrompt ?? lensInput).trim();
    const imgData =
      opts?.overrideImageBase64 ??
      (imagePreview && imagePreview.startsWith("data:image/") ? imagePreview : "");
    const urlText = (opts?.overrideMediaUrl ?? (mediaUrlInput || newImageUrl)).trim();

    if (!promptText && !imgData && !urlText) {
      toast.info("Inserisci una Foto, detta con la Voce o scrivi 2 parole / URL.");
      return;
    }

    setIsAiAnalyzing(true);
    try {
      const res = await fetch(buildApiUrl("/api/ai/assist"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetSection: activeSection,
          textPrompt: promptText,
          imageBase64: imgData,
          mimeType: opts?.overrideMimeType || selectedFile?.type || "image/jpeg",
          mediaUrl: urlText,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload?.success || !payload?.suggestion) {
        const msg =
          payload?.error ||
          "Assistente AI non disponibile: puoi completare manualmente i dettagli qui sotto.";
        toast.warning(msg);
        if (promptText && !newTitle) setNewTitle(promptText.slice(0, 55));
        if (promptText && !newDescription) setNewDescription(promptText);
        setShowDetails(true);
        return;
      }

      const s = payload.suggestion;
      if (s.title) setNewTitle(String(s.title).slice(0, 65));
      if (s.description) setNewDescription(String(s.description));

      const matchedCat = REAL_CATEGORIES_MATRIX.find((c) => c.key === s.category);
      if (matchedCat) {
        setNewCategory(matchedCat.key);
        if (matchedCat.subcategories[0]) {
          setNewSubcategory(matchedCat.subcategories[0].key as RealSubcategoryKey);
        }
      }

      if (s.intent === "VENDO" || s.intent === "BARATTO_SCAMBIO" || s.intent === "ACQUISTO_CERCO") {
        setNewIntent(s.intent);
      }
      if (typeof s.estimatedPriceEur === "number" && s.estimatedPriceEur > 0) {
        const eur = Number(s.estimatedPriceEur.toFixed(2));
        setLocalFiatPrice(eur);
        setNewPiPrice(Number((eur / (currentRate || 1)).toFixed(2)));
      }
      if (s.mediaKind === "VIDEO" || s.mediaKind === "MUSIC_VIDEO" || s.mediaKind === "AUDIO") {
        setPulseMediaKind(s.mediaKind);
      }

      setAiReady(true);
      toast.success("AI Google Lens: anteprima pronta!");
    } catch {
      toast.warning("Connessione AI non raggiunta: apriamo i campi rapidi per te.");
      if (promptText && !newTitle) setNewTitle(promptText.slice(0, 55));
      setShowDetails(true);
    } finally {
      setIsAiAnalyzing(false);
    }
  };

  const startVoiceDictation = (field: "lens" | "title" | "description" | "exchange") => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      toast.error("Riconoscimento vocale non supportato dal browser in uso");
      return;
    }

    if (dictatingField === field) {
      if (activeRecognitionRef.current) {
        try {
          activeRecognitionRef.current.stop();
        } catch {}
      }
      setDictatingField(null);
      return;
    }

    if (activeRecognitionRef.current) {
      try {
        activeRecognitionRef.current.abort();
      } catch {}
    }

    const rec = new SpeechRecognition();
    rec.continuous = false;
    rec.lang = (typeof navigator !== "undefined" && navigator.language) || "it-IT";
    rec.interimResults = false;

    rec.onstart = () => {
      setDictatingField(field);
      toast.info("Ascolto attivo...");
    };

    rec.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      setHasUsedVoiceAI(true);
      setDictatingField(null);
      if (field === "lens") {
        const combined = lensInput ? `${lensInput} ${transcript}` : transcript;
        setLensInput(combined);
        void runGoogleLensAssist({ overridePrompt: combined });
      } else if (field === "title") {
        setNewTitle((prev) => (prev ? `${prev} ${transcript}` : transcript));
      } else if (field === "description") {
        setNewDescription((prev) => (prev ? `${prev} ${transcript}` : transcript));
      } else if (field === "exchange") {
        setNewDesiredExchange((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };

    rec.onerror = () => setDictatingField(null);
    rec.onend = () => setDictatingField(null);

    activeRecognitionRef.current = rec;
    rec.start();
  };

  const handleFileUpload = (file: File) => {
    const isMedia =
      file.type.startsWith("image/") ||
      file.type.startsWith("video/") ||
      file.type.startsWith("audio/");

    if (!isMedia) {
      toast.error("Seleziona un'immagine, un video o un file audio valido");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      toast.error("Il file non deve superare 15MB");
      return;
    }

    setSelectedFile(file);

    if (file.type.startsWith("video/") || file.type.startsWith("audio/")) {
      const objUrl = URL.createObjectURL(file);
      setSelectedVideoOrAudioUrl(objUrl);
      setTargetSection("PULSE");
      setPulseMediaKind(file.type.startsWith("audio/") ? "AUDIO" : "VIDEO");
      const baseTitle = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");
      setLensInput(baseTitle);
      void runGoogleLensAssist({
        overridePrompt: baseTitle,
        overrideMediaUrl: objUrl,
        section: "PULSE",
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      const result = ev.target?.result as string;
      setImagePreview(result);
      setNewImageUrl(result);
      void runGoogleLensAssist({
        overrideImageBase64: result,
        overrideMimeType: file.type,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileUpload(e.dataTransfer.files[0]);
    }
  };

  if (!isOpen) return null;

  const fallbackCoverUrl =
    newImageUrl.trim() ||
    imagePreview ||
    (newCategory === "libri_scuola_cultura"
      ? "https://images.unsplash.com/photo-1497633762265-9d179a990aa6?w=600&auto=format&fit=crop&q=80"
      : newCategory === "auto_moto_veicoli"
      ? "https://images.unsplash.com/photo-1485965120184-e220f721d03e?w=600&auto=format&fit=crop&q=80"
      : newCategory === "elettronica_informatica"
      ? "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=600&auto=format&fit=crop&q=80"
      : newCategory === "alimentari_km0"
      ? "https://images.unsplash.com/photo-1542838132-92c53300491e?w=600&auto=format&fit=crop&q=80"
      : "https://images.unsplash.com/photo-1581783342308-f792dbdd27c5?w=600&auto=format&fit=crop&q=80");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const effectiveTitle = (newTitle || lensInput).trim();
    const effectiveDescription = (newDescription || effectiveTitle).trim();

    if (!effectiveTitle) {
      toast.error("Inserisci una foto, 2 parole o un URL per pubblicare.");
      return;
    }

    setIsPublishing(true);
    try {
      const effectiveCity = newCity.trim() || currentUser.city?.split("/")[0]?.trim() || "Italia";
      const normCity = effectiveCity.toLowerCase();
      let cityCoord: { lat: number; lng: number } | null = CITY_COORDINATES[normCity] || null;
      let resolvedCountryCode: string | undefined;

      if (!cityCoord && normCity) {
        const matchedCountry = findCountryByNameOrCode(effectiveCity);
        if (matchedCountry && isValidCoord(matchedCountry.lat, matchedCountry.lng)) {
          cityCoord = { lat: matchedCountry.lat, lng: matchedCountry.lng };
          resolvedCountryCode = matchedCountry.code;
        } else {
          for (const c of WORLD_COUNTRIES) {
            const reg = c.regions?.find(
              (r) =>
                r.name.toLowerCase() === normCity ||
                (r.capital && r.capital.toLowerCase() === normCity)
            );
            if (reg && isValidCoord(reg.lat, reg.lng)) {
              cityCoord = { lat: reg.lat, lng: reg.lng };
              resolvedCountryCode = c.code;
              break;
            }
          }
        }
      }

      if (targetSection === "PULSE") {
        const finalMediaUrl = selectedVideoOrAudioUrl || mediaUrlInput.trim();
        const postId = `pulse-${Date.now()}`;
        await publishDefiancePostToCloud({
          id: postId,
          title: effectiveTitle,
          kind: pulseMediaKind === "AUDIO" ? "track" : "reel",
          authorHandle: currentUser.username || currentUser.name || "@pioniere",
          tag: newCategory,
          description: effectiveDescription,
          mediaUrl: finalMediaUrl || undefined,
          placement: "CREATOR_SPACE",
        }).catch(() => false);

        publishSyncMessage("CREATOR_PROMO_PUBLISHED", {
          id: postId,
          title: effectiveTitle,
          mediaKind: pulseMediaKind,
          mediaUrl: finalMediaUrl,
          posterUrl: imagePreview || newImageUrl || undefined,
          creatorName: currentUser.name || "Pioniere H2W",
          creatorHandle: currentUser.username || "@pioniere",
          countryCode: resolvedCountryCode || "IT",
          description: effectiveDescription,
          durationKind: "short",
          createdAt: new Date().toISOString(),
        });

        triggerPublishAd();
        toast.success("Pubblicato su Defiance Pulse!");
        onClose();
        return;
      }

      if (targetSection === "KM0") {
        const okKm0 = await publishKm0ListingToCloud({
          name: effectiveTitle,
          description: effectiveDescription,
          imageUrl: fallbackCoverUrl,
          category: newCategory || "alimentari_km0",
          location: effectiveCity,
          pricePi: Math.max(0.25, Number(newPiPrice) || 2),
          acceptsPi: true,
        }).catch(() => false);

        publishSyncMessage("LISTING_SYNC", {
          section: "KM0",
          title: effectiveTitle,
          location: effectiveCity,
          pricePi: Math.max(0.25, Number(newPiPrice) || 2),
        });

        triggerPublishAd();
        toast.success(okKm0 ? "Prodotto Km0 pubblicato in vetrina!" : "Prodotto Km0 inviato in coda locale!");
        onClose();
        return;
      }

      if (targetSection === "AD") {
        const shopPayload = {
          id: `ad-h2w-${Date.now()}`,
          name: effectiveTitle,
          category: newCategory,
          city: effectiveCity,
          description: effectiveDescription,
          approvedH2W: true,
          createdInApp: true,
          isAd: true,
          piAccepted: true,
          adHeadline: effectiveTitle,
          flyerUrl: fallbackCoverUrl,
          lat: cityCoord?.lat ?? 41.8902,
          lng: cityCoord?.lng ?? 12.4922,
          countryCode: resolvedCountryCode || "IT",
        };
        await publishShopToCloud(shopPayload).catch(() => false);
        triggerPublishAd();
        toast.success("Spazio Pubblicitario H2W approvato e pubblicato!");
        onClose();
        return;
      }

      // === TARGET_SECTION === 'LISTING' ===
      const cost = hasUsedVoiceAI ? 4 : 2;
      const spend = spendPoints(cost, `Pubblicazione annuncio: "${effectiveTitle}"`);
      if (!spend.success) {
        toast.error(`Ti servono ${cost} punti per pubblicare.`, {
          description: `Saldo attuale: ${spend.newBalance} punti.`,
        });
        return;
      }

      if (!cityCoord && effectiveCity.length >= 2 && typeof fetch === "function") {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 2200);
          const nomRes = await fetch(
            `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
              [effectiveCity, newProvince.trim()].filter(Boolean).join(", ")
            )}`,
            { signal: controller.signal }
          );
          clearTimeout(timer);
          if (nomRes.ok) {
            const nomData = await nomRes.json();
            if (Array.isArray(nomData) && nomData[0]) {
              const pLat = parseFloat(nomData[0].lat);
              const pLng = parseFloat(nomData[0].lon);
              if (isValidCoord(pLat, pLng)) cityCoord = { lat: pLat, lng: pLng };
            }
          }
        } catch {}
      }

      if (!cityCoord && isValidCoord((currentUser as any)?.lat, (currentUser as any)?.lng)) {
        cityCoord = { lat: (currentUser as any).lat, lng: (currentUser as any).lng };
      }

      const fuzzyOffsetLat = (Math.random() - 0.5) * 0.012;
      const fuzzyOffsetLng = (Math.random() - 0.5) * 0.012;
      const hasValidCoord = Boolean(cityCoord && isValidCoord(cityCoord.lat, cityCoord.lng));
      const fuzzyLat = hasValidCoord ? cityCoord!.lat + fuzzyOffsetLat : undefined;
      const fuzzyLng = hasValidCoord ? cityCoord!.lng + fuzzyOffsetLng : undefined;

      const newListing: HaveWantListing = {
        id: `list-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        intent: newIntent,
        interactionForm: newInteractionForm,
        title: effectiveTitle,
        description: effectiveDescription,
        category: newCategory,
        subcategory: newSubcategory,
        piPrice: newIntent === "VENDO" || newIntent === "ACQUISTO_CERCO" ? Number(newPiPrice) : 0,
        price: newIntent === "VENDO" || newIntent === "ACQUISTO_CERCO" ? Number(localFiatPrice) : 0,
        currency: selectedCurrency,
        concreteExchange:
          newIntent !== "VENDO" && newDesiredExchange.trim()
            ? {
                offer: {
                  item: effectiveTitle,
                  quantity: 1,
                  unit: "pezzi",
                  condition: "usato_ottimo",
                },
                wanted: {
                  item: newDesiredExchange.trim(),
                  quantity: 1,
                  unit: "pezzi",
                },
                territorialScope: "citta_area",
                itemOrServiceAccepted: newDesiredExchange.trim(),
              }
            : undefined,
        author: {
          name: currentUser.name || "Pioniere Solidale",
          username: currentUser.username || "@pioniere_001",
          avatar:
            currentUser.avatar ||
            "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80",
          reputation: currentUser.reputation || 5.0,
          isPioneerVerified: true,
          city: effectiveCity,
          province: newProvince.trim().toUpperCase(),
        },
        ...(hasValidCoord && isValidCoord(fuzzyLat, fuzzyLng)
          ? { lat: fuzzyLat, lng: fuzzyLng }
          : {}),
        ...(resolvedCountryCode ? { countryCode: resolvedCountryCode } : {}),
        locationArea: newProvince.trim()
          ? `${effectiveCity} (${newProvince.trim().toUpperCase()})`
          : effectiveCity,
        isFuzzyLocation: true,
        imageUrl: fallbackCoverUrl,
        createdAt: new Date().toISOString(),
        tags: [newCategory, newIntent, newSubcategory, newInteractionForm],
        status: "active",
        isDemo: isDemoListing,
        isExternal: false,
        originType: "REAL_P2P",
        piAuthenticated: Boolean(
          (currentUser as any)?.piAuthenticated ||
            currentUser?.verifiedKYC ||
            getCurrentPiAccessToken()
        ),
      };

      onAddListing(newListing);
      triggerPublishAd();

      if (isValidCoord(fuzzyLat, fuzzyLng)) {
        publishProductApi({
          product_name: effectiveTitle,
          specs_anno: "2024",
          user_lat: fuzzyLat!,
          user_lng: fuzzyLng!,
          is_18_plus: false,
          imageFile: selectedFile,
          imageUrl: newImageUrl.trim() || undefined,
        }).catch(() => {});
      }

      toast.success("Annuncio pubblicato!", {
        description: `Spesi ${cost} punti · Saldo: ${spend.newBalance} pt`,
      });
      setHasUsedVoiceAI(false);
      onClose();
    } finally {
      setIsPublishing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-md overflow-y-auto">
      <motion.div
        initial={{ scale: 0.96, opacity: 0, y: 12 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        exit={{ scale: 0.96, opacity: 0, y: 12 }}
        className="w-full max-w-xl bg-slate-900 rounded-3xl border border-slate-700/80 p-5 sm:p-6 space-y-4 shadow-2xl my-6 text-slate-100 relative"
      >
        {/* Header Essenziale */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-400 text-slate-950 flex items-center justify-center font-black shadow-md">
              <Wand2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-white">Crea con AI · Google Lens</h3>
              <p className="text-[11px] text-slate-400">Foto, Voce o URL · pubblica nella sezione scelta</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Banner 1+1 (Caricamento) Pi Ads / H2W */}
        {commandAd && (
          <DisappearingAdBanner ad={commandAd} onDismiss={clearAd} variant="inline" />
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* 1. Scelta Sezione di Destinazione con Illustrazioni Grafiche per tipologia */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {TARGET_SECTION_CARDS.map((card) => {
              const active = targetSection === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setTargetSection(card.id)}
                  className={`group relative rounded-2xl border text-left transition-all cursor-pointer overflow-hidden p-1.5 flex flex-col gap-1.5 ${
                    active
                      ? "bg-amber-400 text-slate-950 border-amber-300 shadow-lg ring-2 ring-amber-300"
                      : "bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700"
                  }`}
                >
                  <div className="relative aspect-[16/11] w-full rounded-xl overflow-hidden bg-slate-900">
                    <img
                      src={card.illustration}
                      alt={card.label}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/70 text-[9px] font-black text-white backdrop-blur-sm">
                      {card.badge}
                    </span>
                  </div>
                  <div className="px-1 pb-0.5">
                    <span className="text-[11px] font-black leading-tight block truncate">
                      {card.label}
                    </span>
                    <span
                      className={`text-[9px] leading-tight block truncate ${
                        active ? "text-slate-900 font-semibold" : "text-slate-400"
                      }`}
                    >
                      {card.hint}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* 2. Box Cattura Unica Google Lens (Foto / Voce / URL o 2 Parole) */}
          <div className="rounded-2xl bg-slate-950/90 border border-slate-800 p-3.5 space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept={targetSection === "PULSE" ? "image/*,video/*,audio/*" : "image/*"}
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files[0]) {
                  handleFileUpload(e.target.files[0]);
                }
              }}
            />

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`py-3 px-3 rounded-2xl border-2 border-dashed flex items-center justify-center gap-2 text-xs font-black transition-all cursor-pointer ${
                  isDragging
                    ? "border-amber-400 bg-amber-400/15 text-amber-300"
                    : "border-slate-700 hover:border-amber-400/70 bg-slate-900 text-white"
                }`}
              >
                <Camera className="w-4 h-4 text-amber-400" />
                <span>{targetSection === "PULSE" ? "Foto / Video / Audio" : "Scatta o Carica Foto"}</span>
              </button>

              <button
                type="button"
                onClick={() => startVoiceDictation("lens")}
                className={`py-3 px-3 rounded-2xl border flex items-center justify-center gap-2 text-xs font-black transition-all cursor-pointer ${
                  dictatingField === "lens"
                    ? "bg-red-500 text-white border-red-400 animate-pulse"
                    : "bg-slate-900 hover:bg-slate-800 text-white border-slate-700"
                }`}
              >
                <Mic className="w-4 h-4 text-sky-400" />
                <span>{dictatingField === "lens" ? "In ascolto..." : "Detta a Voce"}</span>
              </button>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Scrivi 2 parole (es. Bici corsa usata, Miele acacia...)"
                value={lensInput}
                onChange={(e) => setLensInput(e.target.value)}
                className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white text-xs focus:outline-none focus:border-amber-400"
              />
              <button
                type="button"
                disabled={isAiAnalyzing}
                onClick={() => void runGoogleLensAssist()}
                className="px-3.5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 text-white font-black text-xs flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                {isAiAnalyzing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>Compila AI</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <Link2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                type="url"
                placeholder={
                  targetSection === "PULSE"
                    ? "Incolla URL diretto video o audio (qualsiasi fonte dei 195 paesi)"
                    : "Oppure incolla URL immagine o scheda (https://...)"
                }
                value={mediaUrlInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setMediaUrlInput(val);
                  if (targetSection !== "PULSE") {
                    setNewImageUrl(val);
                    setImagePreview(val || null);
                  }
                }}
                className="w-full px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-white text-[11px] focus:outline-none focus:border-amber-400"
              />
            </div>

            {targetSection === "PULSE" && (
              <div className="flex items-center gap-1.5 pt-1">
                {([
                  { id: "VIDEO", label: "Video", icon: Film },
                  { id: "MUSIC_VIDEO", label: "Video Musicale", icon: Sparkles },
                  { id: "AUDIO", label: "Musica / Audio", icon: Music },
                ] as const).map((m) => {
                  const MIcon = m.icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPulseMediaKind(m.id)}
                      className={`flex-1 py-1.5 px-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 border cursor-pointer ${
                        pulseMediaKind === m.id
                          ? "bg-pink-500 text-white border-pink-400"
                          : "bg-slate-900 text-slate-400 border-slate-800"
                      }`}
                    >
                      <MIcon className="w-3 h-3" />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. Scheda Anteprima Pulita (AI-Populated) */}
          {(aiReady || newTitle || imagePreview || selectedVideoOrAudioUrl) && (
            <div className="rounded-2xl bg-slate-950 border border-emerald-500/35 p-3 flex items-center gap-3">
              <img
                src={fallbackCoverUrl}
                alt="Anteprima"
                className="w-16 h-16 rounded-xl object-cover border border-slate-700 shrink-0"
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-black uppercase px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                    {targetSection === "LISTING"
                      ? newIntent === "VENDO"
                        ? `${newPiPrice} π`
                        : newIntent === "ACQUISTO_CERCO"
                        ? "CERCO"
                        : "SCAMBIO"
                      : targetSection}
                  </span>
                  <span className="text-[10px] text-slate-400 truncate">
                    {REAL_CATEGORIES_MATRIX.find((c) => c.key === newCategory)?.label}
                  </span>
                </div>
                <p className="text-sm font-black text-white truncate mt-0.5">
                  {newTitle || lensInput || "Bozza pronta"}
                </p>
                <p className="text-[11px] text-slate-400 line-clamp-1">
                  {newDescription || "Pronto per la pubblicazione immediata"}
                </p>
              </div>
              {imagePreview && (
                <button
                  type="button"
                  onClick={() => {
                    setImagePreview(null);
                    setNewImageUrl("");
                    setSelectedFile(null);
                  }}
                  className="p-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 cursor-pointer"
                  title="Rimuovi foto"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          {/* Toggle Modifica Dettagli Completi (preserva tutte le 9 modalità, Pi/Fiat, città, libri) */}
          <button
            type="button"
            onClick={() => setShowDetails((prev) => !prev)}
            className="w-full py-2 px-3 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs font-bold text-slate-300 flex items-center justify-between cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400" />
              <span>{showDetails ? "Nascondi dettagli avanzati" : "Modifica titolo, prezzo, baratto o città"}</span>
            </span>
            <span className="text-[10px] text-slate-400">{showDetails ? "▲" : "▼"}</span>
          </button>

          {showDetails && (
            <div className="space-y-3.5 pt-2 border-t border-slate-800">
              {targetSection === "LISTING" && (
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewIntent("VENDO")}
                    className={`py-2 px-2 rounded-xl font-black text-xs flex items-center justify-center gap-1 cursor-pointer ${
                      newIntent === "VENDO"
                        ? "bg-emerald-400 text-slate-950"
                        : "bg-slate-950 text-slate-400 border border-slate-800"
                    }`}
                  >
                    <Coins className="w-3.5 h-3.5" />
                    <span>VENDO</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewIntent("BARATTO_SCAMBIO")}
                    className={`py-2 px-2 rounded-xl font-black text-xs flex items-center justify-center gap-1 cursor-pointer ${
                      newIntent === "BARATTO_SCAMBIO"
                        ? "bg-amber-400 text-slate-950"
                        : "bg-slate-950 text-slate-400 border border-slate-800"
                    }`}
                  >
                    <HeartHandshake className="w-3.5 h-3.5" />
                    <span>SCAMBIO</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewIntent("ACQUISTO_CERCO")}
                    className={`py-2 px-2 rounded-xl font-black text-xs flex items-center justify-center gap-1 cursor-pointer ${
                      newIntent === "ACQUISTO_CERCO"
                        ? "bg-sky-400 text-slate-950"
                        : "bg-slate-950 text-slate-400 border border-slate-800"
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>CERCO</span>
                  </button>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-300">Titolo</label>
                  <button
                    type="button"
                    onClick={() => startVoiceDictation("title")}
                    className="text-[11px] px-2 py-0.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-400 hover:text-amber-300 cursor-pointer flex items-center gap-1"
                  >
                    <Mic className="w-3 h-3" />
                    <span>Detta</span>
                  </button>
                </div>
                <input
                  type="text"
                  placeholder="Titolo breve"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-300">Descrizione</label>
                  <button
                    type="button"
                    onClick={() => startVoiceDictation("description")}
                    className="text-[11px] px-2 py-0.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-400 hover:text-amber-300 cursor-pointer flex items-center gap-1"
                  >
                    <Mic className="w-3 h-3" />
                    <span>Detta</span>
                  </button>
                </div>
                <textarea
                  rows={2}
                  placeholder="Condizioni o dettagli..."
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs focus:outline-none focus:border-amber-400 resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">Categoria</label>
                  <select
                    value={newCategory}
                    onChange={(e) => {
                      const catKey = e.target.value as RealCategoryKey;
                      setNewCategory(catKey);
                      const catObj = REAL_CATEGORIES_MATRIX.find((c) => c.key === catKey);
                      if (catObj && catObj.subcategories[0]) {
                        setNewSubcategory(catObj.subcategories[0].key as RealSubcategoryKey);
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs cursor-pointer"
                  >
                    {REAL_CATEGORIES_MATRIX.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">Sottocategoria</label>
                  <select
                    value={newSubcategory}
                    onChange={(e) => setNewSubcategory(e.target.value as RealSubcategoryKey)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs cursor-pointer"
                  >
                    {(REAL_CATEGORIES_MATRIX.find((c) => c.key === newCategory)?.subcategories || []).map(
                      (sub) => (
                        <option key={sub.key} value={sub.key}>
                          {sub.label}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              {targetSection === "LISTING" && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setNewCategory("libri_scuola_cultura");
                      setNewSubcategory("scambio_libri_scolastici");
                      setNewInteractionForm("scambio_libri_scuola");
                      if (!newTitle) setNewTitle("Libri Scolastici Usati");
                      toast.info("Impostata categoria: Libri Scolastici");
                    }}
                    className="text-[11px] px-2.5 py-1 rounded-xl bg-orange-500/20 text-orange-300 border border-orange-500/30 font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <GraduationCap className="w-3.5 h-3.5" />
                    <span>Libri Scolastici</span>
                  </button>

                  <select
                    value={newInteractionForm}
                    onChange={(e) => {
                      const form = e.target.value as InteractionForm9;
                      setNewInteractionForm(form);
                      if (form === "cessione_pi") setNewIntent("VENDO");
                      else if (form === "ricerca_bisogno") setNewIntent("ACQUISTO_CERCO");
                      else if (form === "baratto_puro" || form === "prestito_temporaneo")
                        setNewIntent("BARATTO_SCAMBIO");
                    }}
                    className="flex-1 min-w-[200px] px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs cursor-pointer"
                  >
                    {INTERACTION_FORMS_9_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {(newIntent === "VENDO" || newIntent === "ACQUISTO_CERCO" || targetSection === "KM0") ? (
                <div className="grid grid-cols-1 sm:grid-cols-[1fr,auto,1fr] items-center gap-2">
                  <div className="flex items-center rounded-xl bg-slate-950 border border-slate-700 overflow-hidden">
                    <select
                      value={selectedCurrency}
                      onChange={(e) => setSelectedCurrency(e.target.value)}
                      className="bg-slate-900 text-white font-bold text-xs px-2 py-2 border-r border-slate-800"
                    >
                      <option value="EUR">EUR</option>
                      <option value="USD">USD</option>
                      <option value="GBP">GBP</option>
                      <option value="CHF">CHF</option>
                    </select>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={localFiatPrice || ""}
                      onChange={(e) => handleFiatChange(e.target.value)}
                      placeholder="Valore"
                      className="w-full px-3 py-2 bg-transparent text-white font-mono text-xs focus:outline-none"
                    />
                  </div>
                  <ArrowRightLeft className="w-4 h-4 text-amber-400 hidden sm:block" />
                  <div className="flex items-center rounded-xl bg-slate-950 border border-amber-500/40 overflow-hidden">
                    <span className="px-2.5 py-2 bg-amber-500/10 text-amber-400 font-bold text-xs font-mono">
                      π
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={newPiPrice || ""}
                      onChange={(e) => handlePiChange(e.target.value)}
                      placeholder="Pi Coin"
                      className="w-full px-3 py-2 bg-transparent text-amber-300 font-mono text-xs focus:outline-none"
                    />
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Cosa cerchi in cambio?"
                    value={newDesiredExchange}
                    onChange={(e) => setNewDesiredExchange(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs focus:outline-none focus:border-amber-400"
                  />
                  <button
                    type="button"
                    onClick={() => startVoiceDictation("exchange")}
                    className="p-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-400 hover:text-amber-300 cursor-pointer"
                  >
                    <Mic className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={newCity}
                  onChange={(e) => setNewCity(e.target.value)}
                  placeholder="Città o Territorio"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs"
                />
                <input
                  type="text"
                  maxLength={4}
                  value={newProvince}
                  onChange={(e) => setNewProvince(e.target.value.toUpperCase())}
                  placeholder="Sigla (es. RM, MI)"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs uppercase font-mono"
                />
              </div>

              {targetSection === "LISTING" && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setIsDemoListing(false)}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                      !isDemoListing
                        ? "bg-emerald-500/15 border-emerald-500/50 text-emerald-300"
                        : "bg-slate-950 border-slate-800 text-slate-400"
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Annuncio Reale</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsDemoListing(true)}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                      isDemoListing
                        ? "bg-sky-500/15 border-sky-500/50 text-sky-300"
                        : "bg-slate-950 border-slate-800 text-slate-400"
                    }`}
                  >
                    <FlaskConical className="w-3.5 h-3.5" />
                    <span>Di Prova / Test</span>
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2 text-[10px] text-slate-400">
                <MapPin className="w-3 h-3 text-emerald-400 shrink-0" />
                <span>Posizione mascherata in baricentro urbano per proteggere la privacy.</span>
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs cursor-pointer"
            >
              Annulla
            </button>
            <button
              type="submit"
              disabled={isPublishing}
              className="flex-1 py-2.5 rounded-2xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-black text-xs shadow-lg shadow-amber-500/20 cursor-pointer flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>{isPublishing ? "Pubblicazione..." : "Pubblica"}</span>
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
};

export default CreateListingModal;
