import React, { useState, useEffect, useMemo } from 'react';
import PiChatUnifiedHub from './PiChatUnifiedHub';
import MarketplaceOrderModal, { MarketplaceOrderTarget } from './MarketplaceOrderModal';
import DisappearingAdBanner from './DisappearingAdBanner';
import { toast } from 'sonner';
import { saveKmZeroProductToCloud, subscribeToCloudKmZeroProducts } from '@/lib/firestoreService';
import { resolveApiUrl } from '@/lib/apiConfig';
import { getClientAuthHeaders } from '@/lib/clientAuthHeaders';
import { useRewardedAd } from '@/lib/useRewardedAd';
import { executePiSdkPayment, resolvePiSandboxMode } from '@/lib/piSdkService';
import { fetchPricingQuote, resolvePricingCountryCode, type PricingQuote } from '@/lib/priceLockClient';
import { X, Sprout, Navigation, Plus, Video, MessageCircle, MapPin, ShoppingBag, ChevronDown, ChevronUp, Sparkles, PlayCircle, Coins } from 'lucide-react';
import { getCategoryPhoto } from '@/lib/categoryPhotos';

interface VetrinaKmZeroProps {
  currentUser?: any;
  onOpenChat?: (merchantId: string) => void;
  isOpen?: boolean;
  onClose?: () => void;
  onTriggerHandshake?: (listing: any) => void;
  onPickupRoute?: (product: any) => void;
  embedded?: boolean;
  countryCode?: string;
}

export default function VetrinaKmZero({
  currentUser,
  onOpenChat,
  isOpen = true,
  onClose,
  onPickupRoute,
  embedded = false,
  countryCode,
}: VetrinaKmZeroProps) {
  const { isPlaying: isAdGatePlaying, runRewardedGate } = useRewardedAd();
  const [acceptsPi, setAcceptsPi] = useState(true);
  const [publishMode, setPublishMode] = useState<'AD_VIEW' | 'PI_SDK'>('AD_VIEW');
  const [isPublishing, setIsPublishing] = useState(false);
  const [liveQuote, setLiveQuote] = useState<PricingQuote | null>(null);
  const [selectedMerchant, setSelectedMerchant] = useState<string | null>(null);
  const [shareLocation, setShareLocation] = useState(() => localStorage.getItem('h2w_share_location') === 'true');
  const [showUploadForm, setShowUploadForm] = useState(false);
  const [selectedVideoProduct, setSelectedVideoProduct] = useState<any>(null);
  const [orderTarget, setOrderTarget] = useState<MarketplaceOrderTarget | null>(null);
  const [showOrdersHistory, setShowOrdersHistory] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string | number, boolean>>({});
  const [isMerchantAiRunning, setIsMerchantAiRunning] = useState(false);
  const [km0AiReport, setKm0AiReport] = useState<{
    missingFields: string[];
    drawbacksOrRisks: string[];
    transparencyNotices: string[];
  } | null>(null);

  const [newProduct, setNewProduct] = useState({
    name: '',
    description: '',
    imageUrl: '',
    category: 'ORTOFRUTTA',
    location: '',
    pricePi: '',
    sku: '',
    ean: '',
    partNumber: '',
  });

  const [products, setProducts] = useState<any[]>([]);
  const isTestnet = resolvePiSandboxMode();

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

  const discountedDailyPi = liveQuote ? liveQuote.discountedAmountPi : acceptsPi ? 10 : 20;
  const fullDailyPi = liveQuote ? liveQuote.fullAmountPi : 20;
  const localEquivalentLabel = liveQuote?.localEquivalent
    ? `${liveQuote.localEquivalent.amount.toFixed(2)} ${liveQuote.localEquivalent.currency}`
    : null;

  const km0Merchants = useMemo(() => {
    const map = new Map<string, { id: string; name: string; location?: string; imageUrl?: string; count: number }>();
    for (const p of products) {
      const id = String(p.merchantId || 'produttore_km0');
      const found = map.get(id);
      if (found) {
        found.count += 1;
        if (!found.imageUrl && p.imageUrl) found.imageUrl = p.imageUrl;
      } else {
        map.set(id, {
          id,
          name: p.merchantName || p.location || id,
          location: p.location,
          imageUrl: p.imageUrl || getCategoryPhoto(p.category),
          count: 1,
        });
      }
    }
    return Array.from(map.values());
  }, [products]);

  const visibleProducts = selectedMerchant
    ? products.filter((p) => String(p.merchantId || 'produttore_km0') === selectedMerchant)
    : products;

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
        merchantId: currentUser?.id || "m_local",
        sku: newProduct.sku.trim() || `KM0-${String(nowId).slice(-6)}`,
        ean: newProduct.ean.trim() || `800${String(nowId).slice(-10)}`,
        partNumber: newProduct.partNumber.trim() || `PN-KM0-${String(nowId).slice(-4)}`,
        createdAt: new Date().toISOString(),
        isDemo: false,
      };
      setProducts([productToAdd, ...products]);
      void saveKmZeroProductToCloud(productToAdd);
      setShowUploadForm(false);
      toast.success("Produzione agricola inserita nella Filiera Km 0!");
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

  if (!isOpen && !embedded) return null;

  return (
    <div
      className={
        embedded
          ? 'w-full h-full flex flex-col p-2 sm:p-5 bg-black overflow-hidden items-center'
          : 'fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200'
      }
    >
      <div
        className={
          embedded
            ? 'relative w-full max-w-5xl flex-1 min-h-0 bg-black border-0 flex flex-col text-white overflow-hidden'
            : 'relative w-full max-w-4xl max-h-[92vh] bg-zinc-950 border-0 shadow-2xl flex flex-col text-white overflow-hidden'
        }
      >
        {/* Azioni inline essenziali senza barra o testata duplicata */}
        <div className="flex items-center justify-end gap-4 px-4 pt-3 pb-1 bg-black shrink-0">
            <button
              type="button"
              onClick={() => {
                setOrderTarget(null);
                setShowOrdersHistory(true);
              }}
              className="bg-transparent border-0 p-0 text-xs font-bold text-emerald-300 hover:text-white flex items-center gap-1.5 cursor-pointer transition-all shrink-0"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Ordini QR</span>
            </button>
            <button
              type="button"
              onClick={() => setShowUploadForm(!showUploadForm)}
              className="bg-transparent border-0 p-0 text-xs font-black text-[#00ff66] hover:text-white flex items-center gap-1 cursor-pointer transition-all shrink-0"
            >
              <Plus className="w-3.5 h-3.5 stroke-[3]" />
              <span>Nuova Produzione</span>
            </button>
            {!embedded && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 bg-transparent border-0 text-zinc-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
        </div>

        {/* Corpo scorrevole */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y p-3 sm:p-5 space-y-4">
          <DisappearingAdBanner placement="vetrina_km0" />

          {showUploadForm && (
            <form onSubmit={handlePayAndPublish} className="bg-zinc-900/70 p-4 sm:p-5 border-0 space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="text-sm font-black text-[#00ff66] uppercase">
                  Inserisci Locandina di Vendita Diretta dal Produttore
                </h3>
                <span className="text-[10px] font-mono px-2 py-0.5 bg-amber-950/60 text-amber-300">
                  {isTestnet ? 'Pi Testnet · Spot Ads' : 'Pi SDK · Spot Ads'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-white">
                <input
                  type="text"
                  placeholder="Nome Prodotto o Raccolto"
                  required
                  value={newProduct.name}
                  onChange={e => setNewProduct({ ...newProduct, name: e.target.value })}
                  className="p-2.5 text-sm bg-black border-0 focus:outline-none"
                />
                <select
                  value={newProduct.category}
                  onChange={e => setNewProduct({ ...newProduct, category: e.target.value })}
                  className="p-2.5 text-sm bg-black border-0 text-white focus:outline-none"
                >
                  <option value="ORTOFRUTTA">Ortofrutta Diretta dal Campo</option>
                  <option value="PESCHERIA">Pescato Locale di Banchina</option>
                  <option value="CASEIFICIO">Formaggi e Latticini di Masseria</option>
                  <option value="MACELLERIA">Macelleria Tradizionale & Allevamenti</option>
                  <option value="MIELE_OLIO">Miele, Olio e Conserve Artigianali</option>
                </select>
                <input
                  type="text"
                  placeholder="Località / Comune del fondo agricolo"
                  required
                  value={newProduct.location}
                  onChange={e => setNewProduct({ ...newProduct, location: e.target.value })}
                  className="p-2.5 text-sm bg-black border-0 focus:outline-none"
                />
                <input
                  type="number"
                  placeholder="Prezzo al pubblico (π)"
                  required
                  value={newProduct.pricePi}
                  onChange={e => setNewProduct({ ...newProduct, pricePi: e.target.value })}
                  className="p-2.5 text-sm bg-black border-0 focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="SKU (opzionale)"
                  value={newProduct.sku}
                  onChange={e => setNewProduct({ ...newProduct, sku: e.target.value })}
                  className="p-2.5 text-xs bg-black border-0 focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="EAN / Part Number (opzionale)"
                  value={newProduct.ean}
                  onChange={e => setNewProduct({ ...newProduct, ean: e.target.value })}
                  className="p-2.5 text-xs bg-black border-0 focus:outline-none"
                />
              </div>

              <textarea
                rows={2}
                placeholder="Descrizione raccolta, origine e condizioni reali..."
                value={newProduct.description}
                onChange={e => setNewProduct({ ...newProduct, description: e.target.value })}
                className="w-full p-2.5 text-xs bg-black text-white border-0 focus:outline-none"
              />

              {km0AiReport && (
                <div className="p-3 bg-black text-[11px] space-y-1">
                  <div className="font-bold text-[#00ff66]">Verifica Commerciante AI</div>
                  {km0AiReport.missingFields.length > 0 && (
                    <div className="text-amber-300">
                      Campi mancanti: {km0AiReport.missingFields.join(', ')}
                    </div>
                  )}
                  {km0AiReport.drawbacksOrRisks.map((d, i) => (
                    <div key={i} className="text-amber-200">• {d}</div>
                  ))}
                  {km0AiReport.transparencyNotices.slice(0, 2).map((t, i) => (
                    <div key={i} className="text-zinc-400">• {t}</div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between py-2 text-xs">
                <span className="font-bold text-zinc-300">Accetti pagamenti diretti in Pi Network? (Tariffa scontata -50%)</span>
                <input
                  type="checkbox"
                  checked={acceptsPi}
                  onChange={(e) => setAcceptsPi(e.target.checked)}
                  className="w-4 h-4 accent-[#00ff66] cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setPublishMode('AD_VIEW')}
                  className={`p-2.5 text-left font-bold flex items-center gap-2 cursor-pointer border-0 ${
                    publishMode === 'AD_VIEW' ? 'bg-emerald-950/70 text-[#00ff66]' : 'bg-black text-zinc-400'
                  }`}
                >
                  <PlayCircle className="w-4 h-4 shrink-0" />
                  <span>Sblocca gratis con Spot Pi Ads</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPublishMode('PI_SDK')}
                  className={`p-2.5 text-left font-bold flex items-center justify-between gap-2 cursor-pointer border-0 ${
                    publishMode === 'PI_SDK' ? 'bg-amber-950/70 text-amber-300' : 'bg-black text-zinc-400'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <Coins className="w-4 h-4 shrink-0" />
                    <span>Pi SDK diretto ({discountedDailyPi} π)</span>
                  </span>
                  <span className="text-[10px] font-mono text-zinc-400 line-through">{fullDailyPi} π</span>
                </button>
              </div>

              {localEquivalentLabel && (
                <div className="text-[11px] font-mono text-zinc-400 bg-black/60 px-3 py-1.5">
                  Listino scontato -50%: <strong className="text-[#00ff66]">{discountedDailyPi} π</strong> ≈ {localEquivalentLabel}
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2 text-xs font-bold pt-2">
                <button
                  type="button"
                  onClick={handleRunKm0MerchantAi}
                  disabled={isMerchantAiRunning}
                  className="px-3.5 py-2 bg-zinc-800 text-[#00ff66] hover:bg-zinc-700 border-0 flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isMerchantAiRunning ? 'Analisi...' : 'Commerciante AI'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowUploadForm(false)}
                  className="px-4 py-2 bg-zinc-800 text-zinc-300 hover:text-white border-0 cursor-pointer"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={isPublishing || isAdGatePlaying}
                  className="px-4 py-2 bg-[#00ff66] text-black font-black uppercase border-0 cursor-pointer hover:bg-[#00e65c] disabled:opacity-60"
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

          {/* Esercenti locali: produttori, aziende agricole e botteghe */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-black uppercase tracking-wide text-[#00ff66]">
                {selectedMerchant ? "Negozio dell'esercente" : 'Esercenti locali Km 0'}
              </h3>
              {selectedMerchant && (
                <button
                  type="button"
                  onClick={() => setSelectedMerchant(null)}
                  className="bg-transparent border-0 p-0 text-[11px] font-bold text-amber-300 hover:text-white cursor-pointer"
                >
                  ← Tutti gli esercenti
                </button>
              )}
            </div>

            {!selectedMerchant ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {km0Merchants.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedMerchant(m.id)}
                    className="bg-zinc-900/55 border-0 overflow-hidden flex flex-col text-left cursor-pointer hover:bg-zinc-900 transition-colors"
                  >
                    <div className="w-full h-24 sm:h-28 bg-zinc-900 overflow-hidden">
                      {m.imageUrl ? (
                        <img
                          src={m.imageUrl}
                          alt={m.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                          loading="lazy"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-2xl bg-emerald-950/40">
                          🌱
                        </div>
                      )}
                    </div>
                    <div className="p-2.5 space-y-0.5">
                      <p className="text-xs font-black text-white truncate">{m.name}</p>
                      <p className="text-[10px] font-bold text-amber-300 truncate">
                        {m.location || 'Filiera locale'}
                      </p>
                      <p className="text-[10px] text-zinc-400">{m.count} prodotti</p>
                    </div>
                  </button>
                ))}
                {km0Merchants.length === 0 && (
                  <p className="col-span-2 sm:col-span-3 text-[11px] text-zinc-400">
                    Nessun esercente pubblicato: usa &quot;Nuova Produzione&quot; per il primo articolo.
                  </p>
                )}
              </div>
            ) : (
              <p className="text-[11px] text-zinc-400">
                {visibleProducts.length} prodotti fotografici · tocca la foto per codici e acquisto
              </p>
            )}
          </div>

          {/* Griglia Fotografica Km 0: 2 card per linea, zero cornici, zero testi sulla foto, spiegazione sotto */}
          <div className="grid grid-cols-2 gap-3.5">
            {visibleProducts.map((product) => {
              const isExpanded = Boolean(expandedIds[product.id]);
              const skuCode = product.sku || `KM0-${product.id}`;
              const eanCode = product.ean || `800${String(product.id).padStart(10, '0')}`;
              const partCode = product.partNumber || `PN-KM0-${product.id}`;

              return (
                <div
                  key={product.id}
                  className="bg-zinc-900/55 border-0 overflow-hidden flex flex-col justify-between transition-colors"
                >
                  {/* Foto pura senza alcun testo sovrapposto */}
                  <button
                    type="button"
                    onClick={() => toggleExpand(product.id)}
                    className="w-full h-36 sm:h-44 bg-zinc-900 overflow-hidden cursor-pointer border-0 p-0 text-left group block"
                    title="Tocca la foto per specifiche e codici SKU/EAN/Part Number"
                  >
                    <img
                      src={product.imageUrl || getCategoryPhoto(product.category)}
                      alt={product.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  </button>

                  {/* Tutto il testo e la spiegazione strettamente SOTTO l'immagine */}
                  <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        <h4 className="font-black text-white text-xs sm:text-sm line-clamp-1">
                          {product.name}
                        </h4>
                        <button
                          type="button"
                          onClick={() => toggleExpand(product.id)}
                          className="bg-transparent border-0 p-0 text-[10px] font-bold text-[#00ff66] flex items-center gap-0.5 shrink-0 cursor-pointer"
                        >
                          {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                          <span>Codici</span>
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-1 text-xs">
                        <span className="font-mono font-black text-[#00ff66]">
                          {product.pricePi} π
                        </span>
                        <span className="text-[10px] font-bold text-amber-300">
                          Km 0 · {product.category}
                        </span>
                      </div>
                      {product.description && (
                        <p className="text-[11px] text-zinc-300 leading-snug line-clamp-2">
                          {product.description}
                        </p>
                      )}
                      {product.location && (
                        <div className="flex items-center gap-1 text-zinc-400 text-[10px] truncate">
                          <MapPin className="w-3 h-3 text-[#00ff66] shrink-0" />
                          <span className="truncate">{product.location}</span>
                        </div>
                      )}
                    </div>

                    {/* Azione principale ritiro */}
                    <button
                      type="button"
                      onClick={() => {
                        if (onPickupRoute) {
                          onPickupRoute(product);
                        } else {
                          toast.info(`Coordinate di ritiro individuate per ${product.name} a ${product.location}`);
                        }
                      }}
                      className="w-full py-2 px-2.5 bg-[#00ff66] hover:bg-[#00e65c] text-black text-xs font-black cursor-pointer flex items-center justify-center gap-1.5 border-0"
                      title="Calcola percorso stradale OSRM in Urbano 3D (L+2)"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      <span>Ritiro Km 0</span>
                    </button>

                    {/* Codici tecnici e opzioni extra sotto l'immagine */}
                    {isExpanded && (
                      <div className="pt-2 space-y-2 text-[11px] bg-black/50 p-2.5 border-0">
                        <div className="font-mono text-[10px] text-zinc-400 space-y-0.5">
                          <div>SKU: <span className="text-zinc-200">{skuCode}</span></div>
                          <div>EAN: <span className="text-zinc-200">{eanCode}</span></div>
                          <div>Part Number: <span className="text-zinc-200">{partCode}</span></div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => onOpenChat && onOpenChat(product.merchantId)}
                            className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 text-[10px] font-bold text-zinc-200 cursor-pointer flex items-center gap-1 border-0"
                          >
                            <MessageCircle className="w-3 h-3" />
                            <span>Contatta</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedVideoProduct(product)}
                            className="px-2 py-1 bg-sky-950 hover:bg-sky-900 text-sky-300 text-[10px] font-bold cursor-pointer flex items-center gap-1 border-0"
                          >
                            <Video className="w-3 h-3" />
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
                            className="px-2 py-1 bg-emerald-950 hover:bg-emerald-900 text-emerald-300 text-[10px] font-bold cursor-pointer flex items-center gap-1 border-0"
                          >
                            <ShoppingBag className="w-3 h-3" />
                            <span>Ordina QR</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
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
