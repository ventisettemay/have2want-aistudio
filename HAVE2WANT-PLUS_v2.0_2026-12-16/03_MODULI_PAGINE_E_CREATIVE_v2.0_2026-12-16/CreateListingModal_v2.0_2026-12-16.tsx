import React, { useState, useRef, useEffect } from "react";
import { motion } from "motion/react";
import {
  Plus,
  X,
  Mic,
  Camera,
  Trash2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  PlayCircle,
  Sparkles,
} from "lucide-react";
import {
  HaveWantListing,
  InteractionIntent,
  RealCategoryKey,
  RealSubcategoryKey,
  PioneerUser,
} from "../types";
import { REAL_CATEGORIES_MATRIX } from "../categories";
import { toast } from "sonner";
import { publishProductApi } from "../lib/testnetEngine";
import { findCountryByNameOrCode, isValidCoord, WORLD_COUNTRIES } from "../lib/worldAtlas";
import { getClientAuthHeaders } from "../lib/clientAuthHeaders";
import {
  DEFAULT_LISTING_EXPIRY_DAYS,
  LISTING_EXPIRY_OPTIONS,
  ListingExpiryDays,
  computeListingExpiryIso,
  createListingLifecycleMeta,
  saveListingLifecycleRecord,
} from "../lib/listingExpiryConfig";
import { useRewardedAd } from "../lib/useRewardedAd";
import { resolveApiUrl } from "../lib/apiConfig";

const CITY_COORDINATES: Record<string, { lat: number; lng: number }> = {
  asti: { lat: 44.9008, lng: 8.2068 },
  torino: { lat: 45.0703, lng: 7.6869 },
  milano: { lat: 45.4642, lng: 9.19 },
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
  userListings?: HaveWantListing[];
  onToggleAutoRenew?: (listingId: string, enabled: boolean) => void;
  onManualRenew?: (listingId: string) => void;
  onOpenDefianceCreator?: () => void;
  onShopRegistered?: (shop: Record<string, any>) => void;
}

export const CreateListingModal: React.FC<CreateListingModalProps> = ({
  isOpen,
  onClose,
  onAddListing,
  currentUser,
  defaultIntent = "VENDO",
  defaultCategory = "casa_fai_da_te",
}) => {
  const { isPlaying: isAdGatePlaying, providerLabel, runRewardedGate, resetGate } = useRewardedAd();
  const [spotUnlocked, setSpotUnlocked] = useState(false);

  const [newIntent, setNewIntent] = useState<InteractionIntent>(defaultIntent);
  const [newTitle, setNewTitle] = useState("");
  const [newPiPrice, setNewPiPrice] = useState<string>("");
  const [newDescription, setNewDescription] = useState("");
  const [newCity, setNewCity] = useState<string>(() => {
    const userCity = currentUser?.city?.split("/")[0]?.trim() || "";
    if (userCity) return userCity;
    try {
      return localStorage.getItem("h2w_saved_user_city") || "";
    } catch {
      return "";
    }
  });
  const [selectedCountryName, setSelectedCountryName] = useState<string>(() => {
    return (currentUser as any)?.country || "";
  });

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Campi in "Avanzate"
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [isDemoListing, setIsDemoListing] = useState<boolean>(false);
  const [newCategory, setNewCategory] = useState<RealCategoryKey>(defaultCategory);
  const [newSubcategory, setNewSubcategory] = useState<RealSubcategoryKey>("arredamento_mobili");
  const [expiryDays, setExpiryDays] = useState<ListingExpiryDays>(DEFAULT_LISTING_EXPIRY_DAYS);

  const [isDictating, setIsDictating] = useState(false);
  const [isAiFilling, setIsAiFilling] = useState(false);
  const [merchantAiReport, setMerchantAiReport] = useState<{
    missingFields: string[];
    drawbacksOrRisks: string[];
    transparencyNotices: string[];
    complianceNote?: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeRecognitionRef = useRef<any>(null);

  // Recupero automatico città/paese e video-gate all'apertura
  useEffect(() => {
    if (!isOpen) {
      resetGate();
      setSpotUnlocked(false);
      return;
    }

    const savedCity = (() => {
      try {
        return localStorage.getItem("h2w_saved_user_city") || "";
      } catch {
        return "";
      }
    })();
    const resolvedCity = currentUser?.city?.split("/")[0]?.trim() || savedCity;
    if (resolvedCity && !newCity) {
      setNewCity(resolvedCity);
    }
    if ((currentUser as any)?.country && !selectedCountryName) {
      setSelectedCountryName((currentUser as any).country);
    }

    runRewardedGate("Apertura +").then((res) => {
      if (res.completed) setSpotUnlocked(true);
    });
  }, [isOpen]);

  const startTitleVoiceDictation = () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      toast.error("Microfono vocale non disponibile su questo browser");
      return;
    }

    if (isDictating) {
      try {
        activeRecognitionRef.current?.stop();
      } catch {}
      setIsDictating(false);
      return;
    }

    try {
      activeRecognitionRef.current?.abort();
    } catch {}

    const rec = new SpeechRecognition();
    rec.continuous = false;
    rec.lang = (typeof navigator !== "undefined" && navigator.language) || "it-IT";
    rec.interimResults = false;

    rec.onstart = () => setIsDictating(true);
    rec.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript || "";
      if (transcript) {
        setNewTitle((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
      setIsDictating(false);
    };
    rec.onerror = () => setIsDictating(false);
    rec.onend = () => setIsDictating(false);

    activeRecognitionRef.current = rec;
    rec.start();
  };

  const handleAiAssist = async () => {
    if (!newTitle.trim() && !newDescription.trim() && !imagePreview) return;
    setIsAiFilling(true);
    try {
      const authHeaders = await getClientAuthHeaders();
      const [assistRes, merchantRes] = await Promise.all([
        fetch(resolveApiUrl("/api/ai/assist"), {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({
            targetSection: "LISTING",
            textPrompt: newTitle.trim(),
            imageBase64: imagePreview || "",
          }),
        }),
        fetch(resolveApiUrl("/api/merchant/ai"), {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({
            draft: {
              title: newTitle.trim(),
              description: newDescription.trim(),
              pricePi: newIntent === "VENDO" && newPiPrice ? Number(newPiPrice) : null,
              category: newCategory,
              location: newCity.trim(),
              deliveryMode: "Ritiro a mano o spedizione P2P",
            },
            context: { channel: "LISTING", merchantVerified: Boolean((currentUser as any)?.verified_pioneer) },
          }),
        }),
      ]);

      const data = await assistRes.json().catch(() => null);
      if (data?.success && data.suggestion) {
        const s = data.suggestion;
        if (s.title) setNewTitle(s.title);
        if (s.description && !newDescription.trim()) setNewDescription(s.description);
        if (s.estimatedPiPrice && newIntent === "VENDO" && !newPiPrice) {
          setNewPiPrice(String(s.estimatedPiPrice));
        }
        if (s.category) setNewCategory(s.category as RealCategoryKey);
      }

      const merchantData = await merchantRes.json().catch(() => null);
      if (merchantData?.success) {
        setMerchantAiReport({
          missingFields: Array.isArray(merchantData.missingFields) ? merchantData.missingFields : [],
          drawbacksOrRisks: Array.isArray(merchantData.drawbacksOrRisks)
            ? merchantData.drawbacksOrRisks
            : [],
          transparencyNotices: Array.isArray(merchantData.transparencyNotices)
            ? merchantData.transparencyNotices
            : [],
          complianceNote: merchantData?.suggestion?.complianceNote,
        });
      }
    } catch {
      // silent fallback
    } finally {
      setIsAiFilling(false);
    }
  };

  const handleFileUpload = (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("Seleziona una foto valida (JPEG, PNG, WEBP)");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Immagine max 5MB");
      return;
    }

    setSelectedFile(file);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const result = ev.target?.result as string;
      setImagePreview(result);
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newDescription.trim() || !newCity.trim()) {
      toast.error("Compila titolo, descrizione e città");
      return;
    }

    // Video-gate alla pubblicazione (H2W interno -> Pi Ads -> fallback)
    if (!spotUnlocked) {
      await runRewardedGate("Pubblicazione");
      setSpotUnlocked(true);
    } else {
      await runRewardedGate("Verifica finale");
    }

    try {
      localStorage.setItem("h2w_saved_user_city", newCity.trim());
    } catch {}

    const normCity = newCity.trim().toLowerCase();
    let cityCoord: { lat: number; lng: number } | null = CITY_COORDINATES[normCity] || null;
    let resolvedCountryCode: string | undefined;

    if (!cityCoord && normCity) {
      const matchedCountry = findCountryByNameOrCode(newCity.trim()) || findCountryByNameOrCode(selectedCountryName);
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
        const timer = setTimeout(() => controller.abort(), 2000);
        const nomRes = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
            [newCity.trim(), selectedCountryName].filter(Boolean).join(", ")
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

    const randBuf = new Uint32Array(3);
    globalThis.crypto.getRandomValues(randBuf);
    const fuzzyOffsetLat = ((randBuf[0] / 4294967296) - 0.5) * 0.012;
    const fuzzyOffsetLng = ((randBuf[1] / 4294967296) - 0.5) * 0.012;
    const hasValidCoord = Boolean(cityCoord && isValidCoord(cityCoord.lat, cityCoord.lng));
    const fuzzyLat = hasValidCoord ? cityCoord!.lat + fuzzyOffsetLat : undefined;
    const fuzzyLng = hasValidCoord ? cityCoord!.lng + fuzzyOffsetLng : undefined;

    const listingId = `list-${Date.now()}-${randBuf[2] % 1000}`;
    const nowMs = Date.now();
    const expiresAt = computeListingExpiryIso(expiryDays, nowMs);
    const piPrice = newIntent === "VENDO" ? Math.max(0, Number(newPiPrice) || 0) : 0;

    const newListing: HaveWantListing = {
      id: listingId,
      intent: newIntent,
      interactionForm:
        newIntent === "VENDO"
          ? "cessione_pi"
          : newIntent === "ACQUISTO_CERCO"
            ? "ricerca_bisogno"
            : "baratto_puro",
      title: newTitle.trim(),
      description: newDescription.trim(),
      category: newCategory,
      subcategory: newSubcategory,
      piPrice,
      price: piPrice,
      currency: "PI",
      expiryDays,
      expiresAt,
      creationRole: "privato",
      author: {
        name: currentUser?.name || "Pioniere H2W",
        username: currentUser?.username || "@pioniere",
        avatar:
          currentUser?.avatar ||
          "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80",
        reputation:
          typeof (currentUser as any)?.reputation === "number"
            ? (currentUser as any).reputation
            : typeof (currentUser as any)?.trust_rating === "number"
            ? (currentUser as any).trust_rating
            : null,
        isPioneerVerified: Boolean((currentUser as any)?.verified_pioneer),
        city: newCity.trim(),
      },
      ...(hasValidCoord && isValidCoord(fuzzyLat, fuzzyLng) ? { lat: fuzzyLat, lng: fuzzyLng } : {}),
      ...(resolvedCountryCode ? { countryCode: resolvedCountryCode } : {}),
      locationArea: selectedCountryName ? `${newCity.trim()}, ${selectedCountryName}` : newCity.trim(),
      isFuzzyLocation: true,
      imageUrl:
        imagePreview ||
        (newCategory === "libri_scuola_cultura"
          ? "https://images.unsplash.com/photo-1497633762265-9d179a990aa6?w=600&auto=format&fit=crop&q=80"
          : newCategory === "auto_moto_veicoli"
            ? "https://images.unsplash.com/photo-1485965120184-e220f721d03e?w=600&auto=format&fit=crop&q=80"
            : newCategory === "elettronica_informatica"
              ? "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=600&auto=format&fit=crop&q=80"
              : "https://images.unsplash.com/photo-1581783342308-f792dbdd27c5?w=600&auto=format&fit=crop&q=80"),
      createdAt: new Date(nowMs).toISOString(),
      tags: [newCategory, newIntent],
      status: "active",
      isDemo: isDemoListing,
    };

    saveListingLifecycleRecord(createListingLifecycleMeta(listingId, expiryDays, false, nowMs));
    onAddListing(newListing);

    if (isValidCoord(fuzzyLat, fuzzyLng)) {
      publishProductApi({
        product_name: newTitle.trim(),
        specs_anno: "2025",
        user_lat: fuzzyLat!,
        user_lng: fuzzyLng!,
        is_18_plus: false,
        imageFile: selectedFile,
      }).catch(() => {});
    }

    toast.success("Annuncio pubblicato su Have2Want Plus!");
    setNewTitle("");
    setNewDescription("");
    setNewPiPrice("");
    setSelectedFile(null);
    setImagePreview(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md overflow-y-auto">
      <motion.div
        initial={{ scale: 0.96, opacity: 0, y: 10 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        exit={{ scale: 0.96, opacity: 0, y: 10 }}
        className="w-full max-w-lg bg-zinc-950 rounded-3xl border border-zinc-800 p-5 sm:p-6 space-y-4 shadow-2xl my-4 text-white relative max-h-[92vh] overflow-y-auto"
      >
        {/* Header essenziale */}
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#00ff66] text-black flex items-center justify-center font-black">
              <Plus className="w-5 h-5 stroke-[3]" />
            </div>
            <div>
              <h3 className="text-base font-black text-white">Nuovo Annuncio</h3>
              <p className="text-[11px] text-zinc-400">
                {isAdGatePlaying ? providerLabel || "Spot H2W..." : "Verifica zona e pubblica"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi"
            className="min-h-[40px] min-w-[40px] p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white cursor-pointer flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Barra Video Gate compatta */}
        {isAdGatePlaying && (
          <div className="px-3 py-2 rounded-xl bg-zinc-900 border border-[#00ff66]/40 flex items-center gap-2 text-xs text-[#00ff66] font-bold">
            <PlayCircle className="w-4 h-4 animate-pulse shrink-0" />
            <span>{providerLabel || "Spot H2W in corso..."}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* 1. Intento (3 chip) */}
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: "VENDO" as InteractionIntent, label: "VENDO" },
              { id: "BARATTO_SCAMBIO" as InteractionIntent, label: "SCAMBIO" },
              { id: "ACQUISTO_CERCO" as InteractionIntent, label: "CERCO" },
            ].map((chip) => {
              const active = newIntent === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setNewIntent(chip.id)}
                  className={`py-2.5 px-3 rounded-xl font-black text-xs transition-all cursor-pointer border ${
                    active
                      ? "bg-[#00ff66] text-black border-[#00ff66]"
                      : "bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-700"
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>

          {/* 2. Titolo con 1 solo microfono */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-zinc-200">Titolo</label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleAiAssist}
                  disabled={isAiFilling || (!newTitle.trim() && !newDescription.trim() && !imagePreview)}
                  className="text-[11px] px-2.5 py-1 rounded-lg bg-zinc-900 text-[#00ff66] border border-zinc-800 hover:border-[#00ff66]/60 disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>{isAiFilling ? "..." : "Commerciante AI"}</span>
                </button>
                <button
                  type="button"
                  onClick={startTitleVoiceDictation}
                  aria-label="Detta titolo"
                  className={`text-[11px] px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer border ${
                    isDictating
                      ? "bg-[#00ff66] text-black border-[#00ff66] font-bold"
                      : "bg-zinc-900 text-zinc-300 border-zinc-800 hover:text-[#00ff66]"
                  }`}
                >
                  <Mic className="w-3 h-3" />
                  <span>{isDictating ? "Ascolto..." : "Voce"}</span>
                </button>
              </div>
            </div>
            <input
              type="text"
              required
              placeholder="Cosa offri o cerchi..."
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-zinc-800 text-white text-sm focus:outline-none focus:border-[#00ff66]"
            />
          </div>

          {/* 3. Prezzo (solo se VENDO) */}
          {newIntent === "VENDO" && (
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-zinc-200">Prezzo in Pi (π)</label>
              <div className="flex items-center rounded-xl bg-black border border-zinc-800 focus-within:border-[#00ff66] overflow-hidden">
                <span className="px-3.5 py-2.5 bg-zinc-900 text-[#00ff66] font-black text-sm font-mono">
                  π
                </span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  required
                  value={newPiPrice}
                  onChange={(e) => setNewPiPrice(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2.5 bg-transparent text-[#00ff66] font-mono font-bold text-sm focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* 4. Descrizione */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-zinc-200">Descrizione</label>
            <textarea
              rows={2}
              required
              placeholder="Dettagli essenziali..."
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-zinc-800 text-white text-xs sm:text-sm focus:outline-none focus:border-[#00ff66] resize-none"
            />
          </div>

          {/* 5. Città precompilata */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-zinc-200">Città</label>
            <input
              type="text"
              required
              value={newCity}
              onChange={(e) => setNewCity(e.target.value)}
              placeholder="Città o zona"
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-zinc-800 text-white text-xs sm:text-sm focus:outline-none focus:border-[#00ff66]"
            />
          </div>

          {/* 6. Foto opzionale (solo upload file, niente campo URL) */}
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.[0]) handleFileUpload(e.target.files[0]);
              }}
            />

            {imagePreview ? (
              <div className="rounded-xl bg-black border border-zinc-800 p-2 flex items-center gap-3">
                <img src={imagePreview} alt="Anteprima" className="w-12 h-12 rounded-lg object-cover shrink-0" />
                <div className="flex-1 text-xs font-bold text-[#00ff66] flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Foto allegata</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setImagePreview(null);
                    setSelectedFile(null);
                  }}
                  className="p-2 rounded-lg bg-zinc-900 text-zinc-400 hover:text-white cursor-pointer"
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
                className={`p-3 rounded-xl border border-dashed cursor-pointer text-center flex items-center justify-center gap-2 text-xs ${
                  isDragging
                    ? "border-[#00ff66] bg-[#00ff66]/10 text-[#00ff66]"
                    : "border-zinc-800 bg-black text-zinc-400 hover:border-zinc-700 hover:text-white"
                }`}
              >
                <Camera className="w-4 h-4 text-[#00ff66]" />
                <span>Aggiungi foto (opzionale)</span>
              </div>
            )}
          </div>

          {/* Toggle Di Prova & Opzioni dentro Avanzate */}
          <div className="pt-1 border-t border-zinc-800">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="w-full flex items-center justify-between py-1.5 text-xs font-bold text-zinc-400 hover:text-white cursor-pointer"
            >
              <span>Avanzate</span>
              {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {showAdvanced && (
              <div className="mt-2 space-y-3 pt-2 border-t border-zinc-900">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-zinc-300">Annuncio Di Prova</span>
                  <button
                    type="button"
                    onClick={() => setIsDemoListing((v) => !v)}
                    className={`px-3 py-1 rounded-lg text-xs font-black cursor-pointer border ${
                      isDemoListing
                        ? "bg-[#00ff66] text-black border-[#00ff66]"
                        : "bg-zinc-900 text-zinc-400 border-zinc-800"
                    }`}
                  >
                    {isDemoListing ? "Di Prova: ON" : "Reale"}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={newCategory}
                    onChange={(e) => {
                      const catKey = e.target.value as RealCategoryKey;
                      setNewCategory(catKey);
                      const catObj = REAL_CATEGORIES_MATRIX.find((c) => c.key === catKey);
                      if (catObj?.subcategories?.[0]) {
                        setNewSubcategory(catObj.subcategories[0].key as RealSubcategoryKey);
                      }
                    }}
                    className="px-2.5 py-2 rounded-xl bg-black border border-zinc-800 text-white text-xs"
                  >
                    {REAL_CATEGORIES_MATRIX.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-1">
                    {LISTING_EXPIRY_OPTIONS.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setExpiryDays(opt)}
                        className={`flex-1 py-2 rounded-xl text-xs font-bold cursor-pointer border ${
                          expiryDays === opt
                            ? "bg-[#00ff66] text-black border-[#00ff66]"
                            : "bg-black text-zinc-400 border-zinc-800"
                        }`}
                      >
                        {opt}gg
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {merchantAiReport && (
            <div className="p-3 rounded-xl bg-zinc-900/80 border border-zinc-800 text-[11px] space-y-1">
              <div className="font-bold text-[#00ff66]">
                Analisi Commerciante AI (oggettiva e imparziale)
              </div>
              {merchantAiReport.missingFields.length > 0 && (
                <div className="text-amber-300">
                  Campi mancanti: {merchantAiReport.missingFields.join(", ")}
                </div>
              )}
              {merchantAiReport.drawbacksOrRisks.map((d, i) => (
                <div key={i} className="text-amber-200">• Limite rilevato: {d}</div>
              ))}
              {merchantAiReport.transparencyNotices.slice(0, 2).map((t, i) => (
                <div key={i} className="text-zinc-400">• {t}</div>
              ))}
            </div>
          )}

          <button
            type="submit"
            disabled={isAdGatePlaying}
            className="min-h-[46px] w-full py-3 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] disabled:opacity-50 text-black font-black text-sm cursor-pointer transition-colors"
          >
            {isAdGatePlaying ? "Verifica spot..." : "Pubblica Annuncio"}
          </button>
        </form>
      </motion.div>
    </div>
  );
};

export default CreateListingModal;
