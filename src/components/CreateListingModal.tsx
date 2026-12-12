import React, { useState, useRef } from "react";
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
  Globe,
  Store,
  Film,
  User,
  Clock,
  Barcode,
  PlayCircle,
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
import { findCountryByNameOrCode, isValidCoord, WORLD_COUNTRIES } from "../lib/worldAtlas";
import { checkIsPiBrowser } from "../lib/piSdkService";
import {
  DEFAULT_LISTING_EXPIRY_DAYS,
  LISTING_EXPIRY_OPTIONS,
  ListingExpiryDays,
  computeListingExpiryIso,
  createListingLifecycleMeta,
  saveListingLifecycleRecord,
} from "../lib/listingExpiryConfig";
import { ListingExpiryManager } from "./have2want/ListingExpiryManager";
import RegisterShopModal from "./RegisterShopModal";
import AdPublishModal from "./have2want/AdPublishModal";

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

type CreationRole = "privato" | "commerciante" | "creator";

interface CreateListingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddListing: (listing: HaveWantListing) => void;
  currentUser: PioneerUser;
  defaultIntent?: InteractionIntent;
  defaultCategory?: RealCategoryKey;
  userListings?: HaveWantListing[];
  onToggleAutoRenew?: (listingId: string, enabled: boolean) => void;
  onManualRenew?: (listingId: string) => void;
  onOpenDefianceCreator?: () => void;
  onShopRegistered?: (shop: Record<string, any>) => void;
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
  userListings = [],
  onToggleAutoRenew = () => {},
  onManualRenew = () => {},
  onOpenDefianceCreator,
  onShopRegistered,
}) => {
  const [creationRole, setCreationRole] = useState<CreationRole>("privato");
  const [showExpiryManager, setShowExpiryManager] = useState(false);
  const [isRegisterShopOpen, setIsRegisterShopOpen] = useState(false);
  const [isAdPublishOpen, setIsAdPublishOpen] = useState(false);

  const [newTitle, setNewTitle] = useState("");
  const [newIntent, setNewIntent] = useState<InteractionIntent>(defaultIntent);
  const [newInteractionForm, setNewInteractionForm] = useState<InteractionForm9>("baratto_puro");
  const [newCategory, setNewCategory] = useState<RealCategoryKey>(defaultCategory);
  const [newSubcategory, setNewSubcategory] = useState<RealSubcategoryKey>("arredamento_mobili");
  const [newDescription, setNewDescription] = useState("");
  const [newPiPrice, setNewPiPrice] = useState<number>(5);
  const [expiryDays, setExpiryDays] = useState<ListingExpiryDays>(DEFAULT_LISTING_EXPIRY_DAYS);
  const [sku, setSku] = useState("");
  const [ean, setEan] = useState("");
  const [partNumber, setPartNumber] = useState("");

  const [newDesiredExchange, setNewDesiredExchange] = useState("");
  const [newCity, setNewCity] = useState(currentUser.city?.split("/")[0]?.trim() || "");
  const [newProvince, setNewProvince] = useState(currentUser.province || "");
  const [newImageUrl, setNewImageUrl] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isDemoListing, setIsDemoListing] = useState<boolean>(false);
  const [dictatingField, setDictatingField] = useState<"title" | "description" | "exchange" | null>(null);
  const [spotWatched, setSpotWatched] = useState(false);
  const [isWatchingSpot, setIsWatchingSpot] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeRecognitionRef = useRef<any>(null);

  const startVoiceDictation = (field: "title" | "description" | "exchange") => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      toast.error("Riconoscimento vocale non supportato dal browser in uso");
      return;
    }

    if (dictatingField === field) {
      try {
        activeRecognitionRef.current?.stop();
      } catch {}
      setDictatingField(null);
      return;
    }

    try {
      activeRecognitionRef.current?.abort();
    } catch {}

    const rec = new SpeechRecognition();
    rec.continuous = false;
    rec.lang = (typeof navigator !== "undefined" && navigator.language) || "it-IT";
    rec.interimResults = false;

    rec.onstart = () => {
      setDictatingField(field);
      toast.info(`Ascolto attivo per: ${field === "title" ? "Titolo" : field === "description" ? "Descrizione" : "Cosa cerchi"}`);
    };

    rec.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      if (field === "title") {
        setNewTitle((prev) => (prev ? `${prev} ${transcript}` : transcript));
      } else if (field === "description") {
        setNewDescription((prev) => (prev ? `${prev} ${transcript}` : transcript));
      } else if (field === "exchange") {
        setNewDesiredExchange((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
      setDictatingField(null);
      toast.success("Testo acquisito a voce!");
    };

    rec.onerror = () => setDictatingField(null);
    rec.onend = () => setDictatingField(null);

    activeRecognitionRef.current = rec;
    rec.start();
  };

  const handleFileUpload = (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("Seleziona un file immagine valido (JPEG, PNG, WEBP)");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("L'immagine non deve superare 5MB");
      return;
    }

    setSelectedFile(file);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const result = ev.target?.result as string;
      setImagePreview(result);
      setNewImageUrl(result);
      toast.success("Immagine caricata con successo!");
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

  const handleWatchFreeSpot = async () => {
    setIsWatchingSpot(true);
    try {
      const piAds = (window as any).Pi?.Ads;
      if (checkIsPiBrowser() && typeof piAds?.showAd === "function") {
        if (typeof piAds.isAdReady === "function" && typeof piAds.requestAd === "function") {
          const readyRes = await piAds.isAdReady("rewarded").catch(() => null);
          if (!readyRes?.ready) {
            await piAds.requestAd("rewarded").catch(() => null);
          }
        }
        const showRes = await piAds.showAd("rewarded");
        if (showRes?.result === "AD_REWARDED" || showRes?.result === "AD_CLOSED") {
          setSpotWatched(true);
          toast.success("Spot completato! Pubblicazione gratuita sbloccata.");
          return;
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 1400));
      setSpotWatched(true);
      toast.success("Spot completato! Pubblicazione gratuita sbloccata (zero punti, zero costi).");
    } catch {
      setSpotWatched(true);
      toast.success("Spot completato! Pubblicazione gratuita sbloccata.");
    } finally {
      setIsWatchingSpot(false);
    }
  };

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newDescription.trim()) {
      toast.error("Compila titolo e descrizione per pubblicare");
      return;
    }

    if (!spotWatched) {
      await handleWatchFreeSpot();
    }

    const normCity = newCity.trim().toLowerCase();
    let cityCoord: { lat: number; lng: number } | null = CITY_COORDINATES[normCity] || null;
    let resolvedCountryCode: string | undefined;

    if (!cityCoord && normCity) {
      const matchedCountry = findCountryByNameOrCode(newCity.trim());
      if (matchedCountry && isValidCoord(matchedCountry.lat, matchedCountry.lng)) {
        cityCoord = { lat: matchedCountry.lat, lng: matchedCountry.lng };
        resolvedCountryCode = matchedCountry.code;
      } else {
        for (const c of WORLD_COUNTRIES) {
          const reg = c.regions?.find(
            (r) => r.name.toLowerCase() === normCity || (r.capital && r.capital.toLowerCase() === normCity)
          );
          if (reg && isValidCoord(reg.lat, reg.lng)) {
            cityCoord = { lat: reg.lat, lng: reg.lng };
            resolvedCountryCode = c.code;
            break;
          }
        }
      }
    }

    if (!cityCoord && newCity.trim().length >= 2 && typeof fetch === "function") {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 2200);
        const nomRes = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
            [newCity.trim(), newProvince.trim()].filter(Boolean).join(", ")
          )}`,
          { signal: controller.signal }
        );
        clearTimeout(timer);
        if (nomRes.ok) {
          const nomData = await nomRes.json();
          if (Array.isArray(nomData) && nomData[0]) {
            const pLat = parseFloat(nomData[0].lat);
            const pLng = parseFloat(nomData[0].lon);
            if (isValidCoord(pLat, pLng)) {
              cityCoord = { lat: pLat, lng: pLng };
            }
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

    const listingId = `list-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const nowMs = Date.now();
    const expiresAt = computeListingExpiryIso(expiryDays, nowMs);
    const piPrice = newIntent === "VENDO" || newIntent === "ACQUISTO_CERCO" ? Number(newPiPrice) || 0 : 0;

    const newListing: HaveWantListing = {
      id: listingId,
      intent: newIntent,
      interactionForm: newInteractionForm,
      title: newTitle.trim(),
      description: newDescription.trim(),
      category: newCategory,
      subcategory: newSubcategory,
      piPrice,
      price: piPrice,
      currency: "PI",
      sku: sku.trim() || undefined,
      ean: ean.trim() || undefined,
      partNumber: partNumber.trim() || undefined,
      expiryDays,
      expiresAt,
      creationRole: "privato",
      concreteExchange:
        newIntent !== "VENDO" && newDesiredExchange.trim()
          ? {
              offer: {
                item: newTitle.trim(),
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
        city: newCity.trim(),
        province: newProvince.trim().toUpperCase(),
      },
      ...(hasValidCoord && isValidCoord(fuzzyLat, fuzzyLng) ? { lat: fuzzyLat, lng: fuzzyLng } : {}),
      ...(resolvedCountryCode ? { countryCode: resolvedCountryCode } : {}),
      locationArea: newProvince.trim()
        ? `${newCity.trim()} (${newProvince.trim().toUpperCase()})`
        : newCity.trim(),
      isFuzzyLocation: true,
      imageUrl:
        newImageUrl.trim() ||
        (newCategory === "libri_scuola_cultura"
          ? "https://images.unsplash.com/photo-1497633762265-9d179a990aa6?w=600&auto=format&fit=crop&q=80"
          : newCategory === "auto_moto_veicoli"
            ? "https://images.unsplash.com/photo-1485965120184-e220f721d03e?w=600&auto=format&fit=crop&q=80"
            : newCategory === "elettronica_informatica"
              ? "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=600&auto=format&fit=crop&q=80"
              : "https://images.unsplash.com/photo-1581783342308-f792dbdd27c5?w=600&auto=format&fit=crop&q=80"),
      createdAt: new Date(nowMs).toISOString(),
      tags: [newCategory, newIntent, newSubcategory, newInteractionForm],
      status: "active",
      isDemo: isDemoListing,
    };

    saveListingLifecycleRecord(createListingLifecycleMeta(listingId, expiryDays, false, nowMs));
    onAddListing(newListing);

    if (isValidCoord(fuzzyLat, fuzzyLng)) {
      publishProductApi({
        product_name: newTitle.trim(),
        specs_anno: "2024",
        user_lat: fuzzyLat!,
        user_lng: fuzzyLng!,
        is_18_plus: false,
        imageFile: selectedFile,
        imageUrl: newImageUrl.trim() || undefined,
      }).catch((err) => {
        console.warn("Testnet sync notification:", err);
      });
    }

    toast.success("🎉 Annuncio Privato Pubblicato Gratis!", {
      description: `Visibile per ${expiryDays} giorni • Valuta unica Pi Coin (π).`,
    });

    setSpotWatched(false);
    onClose();
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md overflow-y-auto">
        <motion.div
          initial={{ scale: 0.95, opacity: 0, y: 15 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.95, opacity: 0, y: 15 }}
          className="w-full max-w-xl bg-slate-900 rounded-3xl border border-slate-700/80 p-5 sm:p-7 space-y-4 sm:space-y-5 shadow-2xl my-6 text-slate-100 relative max-h-[92vh] overflow-y-auto"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-800 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-400 text-slate-950 flex items-center justify-center font-black shadow-md">
                <Plus className="w-5 h-5 stroke-[3]" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-black text-white">Pubblica su Have2Want</h3>
                <p className="text-xs text-slate-400">Scegli il tuo ruolo · Unica valuta Pi Coin (π)</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-all cursor-pointer flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Separazione netta dei 3 Ruoli */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setCreationRole("privato")}
              className={`min-h-[48px] p-2.5 rounded-2xl text-xs font-black flex flex-col items-center justify-center gap-1 cursor-pointer transition-all ${
                creationRole === "privato"
                  ? "bg-emerald-400 text-slate-950 shadow-md"
                  : "bg-slate-950 text-slate-400 hover:text-white"
              }`}
            >
              <User className="w-4 h-4" />
              <span>Privato</span>
              <span className="text-[9px] font-bold opacity-80">Gratis dopo spot</span>
            </button>

            <button
              type="button"
              onClick={() => setCreationRole("commerciante")}
              className={`min-h-[48px] p-2.5 rounded-2xl text-xs font-black flex flex-col items-center justify-center gap-1 cursor-pointer transition-all ${
                creationRole === "commerciante"
                  ? "bg-amber-400 text-slate-950 shadow-md"
                  : "bg-slate-950 text-slate-400 hover:text-white"
              }`}
            >
              <Store className="w-4 h-4" />
              <span>Commerciante</span>
              <span className="text-[9px] font-bold opacity-80">Vetrine &amp; Promo π</span>
            </button>

            <button
              type="button"
              onClick={() => setCreationRole("creator")}
              className={`min-h-[48px] p-2.5 rounded-2xl text-xs font-black flex flex-col items-center justify-center gap-1 cursor-pointer transition-all ${
                creationRole === "creator"
                  ? "bg-sky-400 text-slate-950 shadow-md"
                  : "bg-slate-950 text-slate-400 hover:text-white"
              }`}
            >
              <Film className="w-4 h-4" />
              <span>Creator</span>
              <span className="text-[9px] font-bold opacity-80">Defiance Pulse</span>
            </button>
          </div>

          {/* RUOLO 2: COMMERCIANTE */}
          {creationRole === "commerciante" && (
            <div className="space-y-3 py-2">
              <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                <h4 className="text-sm font-black text-amber-300">Area Commerciante (Pi Coin π)</h4>
                <p className="text-xs text-slate-300">
                  Apri la tua vetrina territoriale con PIN su mappa 3D oppure lancia promozioni e banner 1+1 pagati esclusivamente in Pi Coin (π) con sconto 50%.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsRegisterShopOpen(true)}
                className="min-h-[48px] w-full py-3 px-4 rounded-2xl bg-amber-400 hover:bg-amber-300 text-black font-black text-xs cursor-pointer flex items-center justify-center gap-2"
              >
                <Store className="w-4 h-4" />
                <span>Apri Vetrina &amp; PIN Negozio (in π)</span>
              </button>
              <button
                type="button"
                onClick={() => setIsAdPublishOpen(true)}
                className="min-h-[48px] w-full py-3 px-4 rounded-2xl bg-sky-400 hover:bg-sky-300 text-black font-black text-xs cursor-pointer flex items-center justify-center gap-2"
              >
                <Sparkles className="w-4 h-4" />
                <span>Pubblica Promo / Banner 1+1 (in π)</span>
              </button>
            </div>
          )}

          {/* RUOLO 3: CREATOR (Defiance Pulse) */}
          {creationRole === "creator" && (
            <div className="space-y-3 py-2">
              <div className="p-4 rounded-2xl bg-sky-500/10 border border-sky-500/30 space-y-2">
                <h4 className="text-sm font-black text-sky-300">Area Creator — Defiance Pulse</h4>
                <p className="text-xs text-slate-300">
                  Accedi direttamente allo studio multimediale Defiance Pulse per realizzare clip video verticali/orizzontali, creatività e campagne per la tua community in π.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  if (onOpenDefianceCreator) {
                    onOpenDefianceCreator();
                  } else {
                    toast.info("Apertura Defiance Pulse...");
                  }
                }}
                className="min-h-[48px] w-full py-3 px-4 rounded-2xl bg-sky-400 hover:bg-sky-300 text-black font-black text-xs cursor-pointer flex items-center justify-center gap-2"
              >
                <Film className="w-4 h-4" />
                <span>Apri Defiance Pulse &amp; Video Creator</span>
              </button>
            </div>
          )}

          {/* RUOLO 1: PRIVATO */}
          {creationRole === "privato" && (
            <>
              <div className="flex items-center justify-between gap-2 bg-slate-950/70 rounded-2xl px-3.5 py-2.5 text-xs">
                <div className="flex items-center gap-2 text-emerald-300 font-bold">
                  <PlayCircle className="w-4 h-4 shrink-0" />
                  <span>
                    {spotWatched
                      ? "Spot completato: pubblicazione gratuita pronta ✓"
                      : "Privato: pubblicazione gratuita dopo breve spot"}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {!spotWatched && (
                    <button
                      type="button"
                      onClick={handleWatchFreeSpot}
                      disabled={isWatchingSpot}
                      className="px-2.5 py-1 rounded-xl bg-emerald-400 text-black font-black text-[11px] cursor-pointer"
                    >
                      {isWatchingSpot ? "Spot..." : "Guarda Spot"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowExpiryManager((v) => !v)}
                    className="px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-[11px] cursor-pointer flex items-center gap-1"
                  >
                    <Clock className="w-3 h-3" />
                    <span>{showExpiryManager ? "Chiudi Scadenze" : "Scadenze"}</span>
                  </button>
                </div>
              </div>

              {showExpiryManager ? (
                <ListingExpiryManager
                  userListings={userListings}
                  onToggleAutoRenew={onToggleAutoRenew}
                  onManualRenew={onManualRenew}
                  onClose={() => setShowExpiryManager(false)}
                />
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  {/* 3 Action Switches */}
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1.5">
                      Intento di Scambio <span className="text-amber-400">*</span>
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => setNewIntent("VENDO")}
                        className={`py-2.5 px-2 rounded-2xl font-black text-xs transition-all flex flex-col items-center gap-1 cursor-pointer ${
                          newIntent === "VENDO"
                            ? "bg-emerald-400 text-slate-950 shadow-md"
                            : "bg-slate-950 text-slate-400 hover:bg-slate-800"
                        }`}
                      >
                        <Coins className="w-4 h-4" />
                        <span>VENDO (in π)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setNewIntent("BARATTO_SCAMBIO")}
                        className={`py-2.5 px-2 rounded-2xl font-black text-xs transition-all flex flex-col items-center gap-1 cursor-pointer ${
                          newIntent === "BARATTO_SCAMBIO"
                            ? "bg-amber-400 text-slate-950 shadow-md"
                            : "bg-slate-950 text-slate-400 hover:bg-slate-800"
                        }`}
                      >
                        <HeartHandshake className="w-4 h-4" />
                        <span>SCAMBIO</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setNewIntent("ACQUISTO_CERCO")}
                        className={`py-2.5 px-2 rounded-2xl font-black text-xs transition-all flex flex-col items-center gap-1 cursor-pointer ${
                          newIntent === "ACQUISTO_CERCO"
                            ? "bg-sky-400 text-slate-950 shadow-md"
                            : "bg-slate-950 text-slate-400 hover:bg-slate-800"
                        }`}
                      >
                        <Sparkles className="w-4 h-4" />
                        <span>CERCO</span>
                      </button>
                    </div>
                  </div>

                  {/* Title */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-bold text-slate-300">
                        Titolo dell&apos;Oggetto, Bene o Servizio <span className="text-amber-400">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => startVoiceDictation("title")}
                        className={`text-[11px] px-2 py-0.5 rounded-lg flex items-center gap-1 transition-all cursor-pointer ${
                          dictatingField === "title"
                            ? "bg-red-500 text-white animate-pulse"
                            : "bg-slate-950 text-slate-400 hover:text-amber-300"
                        }`}
                      >
                        <Mic className="w-3 h-3" />
                        <span>{dictatingField === "title" ? "In ascolto..." : "Detta"}</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      required
                      placeholder="Es: Trapano Bosch 18V, Bici da città, Libri scolastici..."
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-950 border border-slate-800 text-white text-xs sm:text-sm focus:outline-none focus:border-amber-400"
                    />
                  </div>

                  {/* Quick preset & 9 Modalità */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          setNewCategory("libri_scuola_cultura");
                          setNewSubcategory("scambio_libri_scolastici");
                          setNewInteractionForm("scambio_libri_scuola");
                          if (!newTitle) setNewTitle("Libri Scolastici Usati");
                          toast.info("Impostata categoria: Libri Scolastici e Cultura");
                        }}
                        className="text-[11px] px-2.5 py-1 rounded-xl bg-orange-500/20 hover:bg-orange-500/30 text-orange-300 font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <GraduationCap className="w-3.5 h-3.5" />
                        <span>Libri Scolastici</span>
                      </button>

                      {/* Durata 15 / 30 giorni */}
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] text-slate-400 font-bold flex items-center gap-1">
                          <Clock className="w-3 h-3" /> Scadenza:
                        </span>
                        {LISTING_EXPIRY_OPTIONS.map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setExpiryDays(opt)}
                            className={`px-2.5 py-1 rounded-xl text-[11px] font-black cursor-pointer ${
                              expiryDays === opt
                                ? "bg-amber-400 text-black"
                                : "bg-slate-950 text-slate-400 hover:text-white"
                            }`}
                          >
                            {opt} gg
                          </button>
                        ))}
                      </div>
                    </div>

                    <select
                      value={newInteractionForm}
                      onChange={(e) => {
                        const form = e.target.value as InteractionForm9;
                        setNewInteractionForm(form);
                        if (form === "cessione_pi") setNewIntent("VENDO");
                        else if (form === "ricerca_bisogno") setNewIntent("ACQUISTO_CERCO");
                        else if (form === "baratto_puro" || form === "prestito_temporaneo")
                          setNewIntent("BARATTO_SCAMBIO");
                        else if (form === "passaggio_carpool") {
                          setNewCategory("servizi_lavoro_buoni");
                          setNewSubcategory("trasferte_passaggi_carpool");
                        } else if (form === "scambio_libri_scuola") {
                          setNewCategory("libri_scuola_cultura");
                          setNewSubcategory("scambio_libri_scolastici");
                        } else if (form === "competenza_servizio") {
                          setNewCategory("servizi_lavoro_buoni");
                          setNewSubcategory("manodopera_mestieri_riparazioni");
                        } else if (form === "km0_filiera_corta") {
                          setNewCategory("alimentari_km0");
                          setNewSubcategory("ortofrutta_fresca_stagione");
                        } else if (form === "orientamento_gratuito_specialista") {
                          setNewCategory("rete_specialisti_supporto");
                          setNewSubcategory("medici_comunita");
                        }
                      }}
                      className="w-full px-3 py-2 rounded-2xl bg-slate-950 border border-slate-800 text-white text-xs focus:outline-none focus:border-amber-400 cursor-pointer"
                    >
                      {INTERACTION_FORMS_9_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Category & Subcategory */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1">Categoria Reale</label>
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
                        className="w-full px-3 py-2 rounded-2xl bg-slate-950 border border-slate-800 text-white text-xs focus:outline-none focus:border-amber-400 cursor-pointer"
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
                        className="w-full px-3 py-2 rounded-2xl bg-slate-950 border border-slate-800 text-white text-xs focus:outline-none focus:border-amber-400 cursor-pointer"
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

                    {newIntent === "VENDO" || newIntent === "ACQUISTO_CERCO" ? (
                      <div className="col-span-1 sm:col-span-2 py-2 border-y border-slate-800 space-y-1.5">
                        <label className="text-xs font-bold text-amber-300 block">
                          {newIntent === "VENDO" ? "Prezzo in Pi Coin (π)" : "Budget in Pi Coin (π)"}
                        </label>
                        <div className="flex items-center rounded-xl bg-slate-950 border border-amber-500/40 overflow-hidden">
                          <span className="px-3.5 py-2.5 bg-amber-500/15 text-amber-300 font-black text-sm font-mono">
                            π
                          </span>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            required
                            value={newPiPrice || ""}
                            onChange={(e) => setNewPiPrice(Math.max(0, parseFloat(e.target.value) || 0))}
                            placeholder="Es: 5.00"
                            className="w-full px-3 py-2.5 bg-transparent text-amber-300 font-mono font-bold text-sm focus:outline-none"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="col-span-1 sm:col-span-2">
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-xs font-bold text-slate-300">
                            Formula Baratto: Cosa cerchi in cambio
                          </label>
                          <button
                            type="button"
                            onClick={() => startVoiceDictation("exchange")}
                            className="text-[10px] px-2 py-0.5 rounded bg-slate-950 text-slate-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
                          >
                            <Mic className="w-2.5 h-2.5" />
                            <span>Detta</span>
                          </button>
                        </div>
                        <input
                          type="text"
                          placeholder="Es: Libri di narrativa, attrezzi..."
                          value={newDesiredExchange}
                          onChange={(e) => setNewDesiredExchange(e.target.value)}
                          className="w-full px-3 py-2 rounded-2xl bg-slate-950 border border-slate-800 text-white text-xs focus:outline-none focus:border-amber-400"
                        />
                      </div>
                    )}
                  </div>

                  {/* Description */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-bold text-slate-300">
                        Descrizione Dettagliata <span className="text-amber-400">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => startVoiceDictation("description")}
                        className="text-[11px] px-2 py-0.5 rounded-lg bg-slate-950 text-slate-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
                      >
                        <Mic className="w-3 h-3" />
                        <span>Detta Descrizione</span>
                      </button>
                    </div>
                    <textarea
                      rows={3}
                      required
                      placeholder="Descrivi dettagli, condizioni d'uso, disponibilità per lo scambio in presenza..."
                      value={newDescription}
                      onChange={(e) => setNewDescription(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-2xl bg-slate-950 border border-slate-800 text-white text-xs focus:outline-none focus:border-amber-400 resize-none"
                    />
                  </div>

                  {/* Codici Identificativi SKU / EAN / Part Number (Opzionali) */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                      <Barcode className="w-3.5 h-3.5 text-sky-400" />
                      <span>Codici Prodotto Opzionali (SKU / EAN / Part Number)</span>
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      <input
                        type="text"
                        placeholder="SKU"
                        value={sku}
                        onChange={(e) => setSku(e.target.value)}
                        className="px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white text-[11px] font-mono focus:outline-none focus:border-sky-400"
                      />
                      <input
                        type="text"
                        placeholder="EAN"
                        value={ean}
                        onChange={(e) => setEan(e.target.value)}
                        className="px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white text-[11px] font-mono focus:outline-none focus:border-sky-400"
                      />
                      <input
                        type="text"
                        placeholder="Part Number"
                        value={partNumber}
                        onChange={(e) => setPartNumber(e.target.value)}
                        className="px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white text-[11px] font-mono focus:outline-none focus:border-sky-400"
                      />
                    </div>
                  </div>

                  {/* Location */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1">Città o Territorio</label>
                      <input
                        type="text"
                        required
                        value={newCity}
                        onChange={(e) => setNewCity(e.target.value)}
                        placeholder="Es. Roma, Milano, Madrid..."
                        className="w-full px-3 py-2 rounded-2xl bg-slate-950 border border-slate-800 text-white text-xs focus:outline-none focus:border-amber-400"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1">Regione / Sigla</label>
                      <input
                        type="text"
                        maxLength={4}
                        value={newProvince}
                        onChange={(e) => setNewProvince(e.target.value.toUpperCase())}
                        placeholder="Es. RM, MI, 75..."
                        className="w-full px-3 py-2 rounded-2xl bg-slate-950 border border-slate-800 text-white text-xs focus:outline-none focus:border-amber-400 uppercase font-mono"
                      />
                    </div>
                  </div>

                  {/* Image Upload */}
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      Foto dell&apos;Articolo (File o URL)
                    </label>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          handleFileUpload(e.target.files[0]);
                        }
                      }}
                    />

                    {imagePreview || newImageUrl ? (
                      <div className="relative rounded-2xl bg-slate-950 p-2 flex items-center gap-3">
                        <img
                          src={imagePreview || newImageUrl}
                          alt="Anteprima"
                          className="w-16 h-16 rounded-xl object-cover shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-slate-200">Immagine allegata</p>
                          <p className="text-[10px] text-emerald-400 flex items-center gap-1 mt-0.5">
                            <CheckCircle2 className="w-3 h-3" /> Pronta
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setImagePreview(null);
                            setNewImageUrl("");
                          }}
                          className="p-2 rounded-xl bg-red-500/10 text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <div
                        onDragOver={(e) => {
                          e.preventDefault();
                          setIsDragging(true);
                        }}
                        onDragLeave={() => setIsDragging(false)}
                        onDrop={handleDrop}
                        onClick={() => fileInputRef.current?.click()}
                        className={`p-3.5 rounded-2xl border-2 border-dashed transition-all cursor-pointer text-center flex flex-col items-center gap-1.5 ${
                          isDragging ? "border-amber-400 bg-amber-400/10" : "border-slate-800 bg-slate-950/60"
                        }`}
                      >
                        <Camera className="w-4 h-4 text-amber-400" />
                        <p className="text-xs font-bold text-slate-200">Scatta o scegli una foto (fino a 5MB)</p>
                      </div>
                    )}

                    <input
                      type="url"
                      placeholder="Oppure URL immagine (https://...)"
                      value={imagePreview?.startsWith("data:") ? "" : newImageUrl}
                      onChange={(e) => {
                        setNewImageUrl(e.target.value);
                        setImagePreview(e.target.value || null);
                      }}
                      className="mt-2 w-full px-3 py-1.5 rounded-xl bg-slate-950/60 border border-slate-800 text-white text-[11px] focus:outline-none focus:border-amber-400 placeholder-slate-500"
                    />
                  </div>

                  {/* Reale vs Test */}
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setIsDemoListing(false)}
                      className={`p-2.5 rounded-xl text-left flex items-start gap-2 cursor-pointer ${
                        !isDemoListing ? "bg-emerald-500/15 text-emerald-300" : "bg-slate-950 text-slate-400"
                      }`}
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <div className="text-xs font-black">Annuncio Reale</div>
                        <div className="text-[10px] opacity-80">Disponibile per scambio</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsDemoListing(true)}
                      className={`p-2.5 rounded-xl text-left flex items-start gap-2 cursor-pointer ${
                        isDemoListing ? "bg-sky-500/15 text-sky-300" : "bg-slate-950 text-slate-400"
                      }`}
                    >
                      <FlaskConical className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <div className="text-xs font-black">Di Prova / Test</div>
                        <div className="text-[10px] opacity-80">Modalità dimostrativa</div>
                      </div>
                    </button>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-950/60 flex items-start gap-2 text-[11px] text-slate-400">
                    <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Posizione offuscata (Privacy Fuzzy) fino all&apos;accordo ai Punti Certificati.</span>
                  </div>

                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={onClose}
                      className="min-h-[44px] flex-1 py-2.5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs cursor-pointer"
                    >
                      Annulla
                    </button>
                    <button
                      type="submit"
                      disabled={isWatchingSpot}
                      className="min-h-[44px] flex-1 py-2.5 rounded-2xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 text-slate-950 font-black text-xs shadow-lg cursor-pointer"
                    >
                      {isWatchingSpot
                        ? "Spot in corso..."
                        : spotWatched
                          ? "Pubblica Gratis Adesso"
                          : "Guarda Spot & Pubblica Gratis"}
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </motion.div>
      </div>

      <RegisterShopModal
        isOpen={isRegisterShopOpen}
        onClose={() => setIsRegisterShopOpen(false)}
        defaultCity={newCity}
        onShopRegistered={(shop) => {
          if (onShopRegistered) onShopRegistered(shop);
          onClose();
        }}
      />

      <AdPublishModal
        isOpen={isAdPublishOpen}
        onClose={() => setIsAdPublishOpen(false)}
        defaultCity={newCity}
        onPublishAd={() => {
          onClose();
        }}
      />
    </>
  );
};
export default CreateListingModal;
