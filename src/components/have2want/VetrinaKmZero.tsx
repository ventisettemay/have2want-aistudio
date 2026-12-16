import React, { useState, useEffect } from 'react';
import { useH2W } from '../../lib/h2wContext';
import PiChatUnifiedHub from './PiChatUnifiedHub';
import MarketplaceOrderModal, { MarketplaceOrderTarget } from './MarketplaceOrderModal';
import DisappearingAdBanner from './DisappearingAdBanner';
import PageHeader from './PageHeader';
import { toast } from 'sonner';
import { saveKmZeroProductToCloud, subscribeToCloudKmZeroProducts } from '@/lib/firestoreService';
import { resolveApiUrl } from '@/lib/apiConfig';
import { X, Sprout, Navigation, Plus, Video, MessageCircle, MapPin, ShoppingBag, ChevronDown, ChevronUp, Sparkles } from 'lucide-react';

interface VetrinaKmZeroProps {
  currentUser?: any;
  onOpenChat?: (merchantId: string) => void;
  isOpen?: boolean;
  onClose?: () => void;
  onTriggerHandshake?: (listing: any) => void;
  onPickupRoute?: (product: any) => void;
  embedded?: boolean;
}

export default function VetrinaKmZero({
  currentUser,
  onOpenChat,
  isOpen = true,
  onClose,
  onTriggerHandshake,
  onPickupRoute,
  embedded = false,
}: VetrinaKmZeroProps) {
  const { merchantPiBalance, deductMerchantSubscription } = useH2W();
  const [acceptsPi, setAcceptsPi] = useState(false);
  const [isSubscribed, setIsSubscribed] = useState(false);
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

  useEffect(() => {
    const unsubscribe = subscribeToCloudKmZeroProducts((cloudProducts) => {
      setProducts(cloudProducts.filter((item) => item && !item.isDemo));
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    localStorage.setItem('h2w_share_location', String(shareLocation));
  }, [shareLocation]);

  const toggleExpand = (id: string | number) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handlePayAndPublish = (e: React.FormEvent) => {
    e.preventDefault();
    const cost = acceptsPi ? 10 : 20;
    const success = deductMerchantSubscription(acceptsPi ? "DAILY_SCONTO" : "DAILY");
    if (!success && merchantPiBalance < cost) {
      toast.error("Saldo Pi insufficiente per pubblicare la locandina aziendale.");
      return;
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
    setIsSubscribed(true);
    toast.success("Produzione agricola inserita nella Filiera Km 0!");
  };

  const handleRunKm0MerchantAi = async () => {
    setIsMerchantAiRunning(true);
    try {
      const res = await fetch(resolveApiUrl('/api/merchant/ai'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
          ? 'w-full h-full flex flex-col p-2 sm:p-5 bg-black overflow-y-auto items-center'
          : 'fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200'
      }
    >
      <div
        className={
          embedded
            ? 'relative w-full max-w-5xl rounded-2xl bg-zinc-950 border-0 shadow-2xl flex flex-col text-white overflow-hidden'
            : 'relative w-full max-w-4xl max-h-[92vh] rounded-2xl bg-zinc-950 border-0 shadow-2xl flex flex-col text-white overflow-hidden'
        }
      >
        {/* Header essenziale PageHeader */}
        <div className="flex items-center justify-between px-4 py-3 bg-zinc-950 shrink-0 border-b border-zinc-900">
          <PageHeader icon={<Sprout className="w-5 h-5" />} title="Filiera Agricola Locale (Km 0)" className="p-0" />

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setOrderTarget(null);
                setShowOrdersHistory(true);
              }}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-zinc-900 hover:bg-zinc-800 text-emerald-300 flex items-center gap-1.5 cursor-pointer transition-all shrink-0"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Ordini QR</span>
            </button>
            <button
              type="button"
              onClick={() => setShowUploadForm(!showUploadForm)}
              className="px-3 py-1.5 rounded-xl text-xs font-black bg-[#00ff66] hover:bg-[#00e65c] text-black flex items-center gap-1.5 cursor-pointer transition-all shrink-0"
            >
              <Plus className="w-3.5 h-3.5 stroke-[3]" />
              <span className="hidden sm:inline">Nuova Produzione</span>
            </button>
            {!embedded && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Corpo scorrevole */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-4">
          <DisappearingAdBanner placement="vetrina_km0" />

          {showUploadForm && (
            <form onSubmit={handlePayAndPublish} className="bg-zinc-900 p-4 sm:p-5 rounded-2xl border-0 space-y-4">
              <h3 className="text-sm font-black text-[#00ff66] uppercase">
                Inserisci Locandina di Vendita Diretta dal Produttore
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-white">
                <input
                  type="text"
                  placeholder="Nome Prodotto o Raccolto"
                  required
                  value={newProduct.name}
                  onChange={e => setNewProduct({ ...newProduct, name: e.target.value })}
                  className="p-2.5 rounded-xl text-sm bg-zinc-950 border-0 focus:outline-none focus:ring-1 focus:ring-[#00ff66]"
                />
                <select
                  value={newProduct.category}
                  onChange={e => setNewProduct({ ...newProduct, category: e.target.value })}
                  className="p-2.5 rounded-xl text-sm bg-zinc-950 border-0 text-white focus:outline-none focus:ring-1 focus:ring-[#00ff66]"
                >
                  <option value="ORTOFRUTTA">🥦 Ortofrutta Diretta dal Campo</option>
                  <option value="PESCHERIA">🐟 Pescato Locale di Banchina</option>
                  <option value="CASEIFICIO">🧀 Formaggi e Latticini di Masseria</option>
                  <option value="MACELLERIA">🥩 Macelleria Tradizionale & Allevamenti</option>
                  <option value="MIELE_OLIO">🍯 Miele, Olio e Conserve Artigianali</option>
                </select>
                <input
                  type="text"
                  placeholder="Località / Comune del fondo agricolo"
                  required
                  value={newProduct.location}
                  onChange={e => setNewProduct({ ...newProduct, location: e.target.value })}
                  className="p-2.5 rounded-xl text-sm bg-zinc-950 border-0 focus:outline-none focus:ring-1 focus:ring-[#00ff66]"
                />
                <input
                  type="number"
                  placeholder="Prezzo al pubblico (π)"
                  required
                  value={newProduct.pricePi}
                  onChange={e => setNewProduct({ ...newProduct, pricePi: e.target.value })}
                  className="p-2.5 rounded-xl text-sm bg-zinc-950 border-0 focus:outline-none focus:ring-1 focus:ring-[#00ff66]"
                />
                <input
                  type="text"
                  placeholder="SKU (opzionale)"
                  value={newProduct.sku}
                  onChange={e => setNewProduct({ ...newProduct, sku: e.target.value })}
                  className="p-2.5 rounded-xl text-xs bg-zinc-950 border-0 focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="EAN / Part Number (opzionale)"
                  value={newProduct.ean}
                  onChange={e => setNewProduct({ ...newProduct, ean: e.target.value })}
                  className="p-2.5 rounded-xl text-xs bg-zinc-950 border-0 focus:outline-none"
                />
              </div>

              <textarea
                rows={2}
                placeholder="Descrizione raccolta, origine e condizioni reali..."
                value={newProduct.description}
                onChange={e => setNewProduct({ ...newProduct, description: e.target.value })}
                className="w-full p-2.5 rounded-xl text-xs bg-zinc-950 text-white border-0 focus:outline-none focus:ring-1 focus:ring-[#00ff66]"
              />

              {km0AiReport && (
                <div className="p-3 rounded-xl bg-zinc-950 text-[11px] space-y-1">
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
                <span className="font-bold text-zinc-300">Accetti pagamenti diretti in Pi Network? (Tariffa agevolata 50%)</span>
                <input
                  type="checkbox"
                  checked={acceptsPi}
                  onChange={(e) => setAcceptsPi(e.target.checked)}
                  className="w-4 h-4 accent-[#00ff66] cursor-pointer"
                />
              </div>

              <div className="flex flex-wrap justify-end gap-2 text-xs font-bold pt-2">
                <button
                  type="button"
                  onClick={handleRunKm0MerchantAi}
                  disabled={isMerchantAiRunning}
                  className="px-3.5 py-2 rounded-xl bg-zinc-800 text-[#00ff66] hover:bg-zinc-700 flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isMerchantAiRunning ? 'Analisi...' : 'Commerciante AI'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowUploadForm(false)}
                  className="px-4 py-2 rounded-xl bg-zinc-800 text-zinc-300 hover:text-white cursor-pointer"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#00ff66] text-black font-black uppercase cursor-pointer hover:bg-[#00e65c]"
                >
                  Pubblica Locandina
                </button>
              </div>
            </form>
          )}

          {/* Griglia Prodotti a Km 0: 2 card per linea, zero cornici */}
          <div className="grid grid-cols-2 gap-3">
            {products.map((product) => {
              const isExpanded = Boolean(expandedIds[product.id]);
              const skuCode = product.sku || `KM0-${product.id}`;
              const eanCode = product.ean || `800${String(product.id).padStart(10, '0')}`;
              const partCode = product.partNumber || `PN-KM0-${product.id}`;

              return (
                <div
                  key={product.id}
                  className="bg-zinc-900/90 border-0 rounded-2xl overflow-hidden flex flex-col justify-between transition-colors"
                >
                  {/* Foto tappabile: tap sulla foto espande specifiche + SKU/EAN/Part Number sotto */}
                  <button
                    type="button"
                    onClick={() => toggleExpand(product.id)}
                    className="relative w-full h-32 sm:h-40 bg-zinc-800 overflow-hidden cursor-pointer border-0 p-0 text-left group"
                    title="Tocca la foto per descrizione, specifiche e codici SKU/EAN/Part Number"
                  >
                    {product.imageUrl ? (
                      <img
                        src={product.imageUrl}
                        alt={product.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-3xl bg-emerald-950/60">
                        🌱
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/25 pointer-events-none" />
                    <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-bold text-[#00ff66] flex items-center gap-0.5">
                      {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                      <span>Dettagli</span>
                    </span>
                  </button>

                  {/* Prima vista essenziale: titolo breve + prezzo π + stato + canale + 1 azione */}
                  <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                    <div className="space-y-1">
                      <h4 className="font-black text-white text-xs sm:text-sm line-clamp-1">
                        {product.name}
                      </h4>
                      <div className="flex items-center justify-between gap-1 text-xs">
                        <span className="font-mono font-black text-[#00ff66]">
                          {product.pricePi} π
                        </span>
                        <span className="text-[10px] font-bold text-amber-300">
                          {product.isDemo ? 'Demo' : 'Km 0'}
                        </span>
                      </div>
                      <div className="text-[10px] text-zinc-400 truncate">
                        Canale: Km 0 · {product.category}
                      </div>
                    </div>

                    {/* 1 azione principale */}
                    <button
                      type="button"
                      onClick={() => {
                        if (onPickupRoute) {
                          onPickupRoute(product);
                        } else {
                          toast.info(`Coordinate di ritiro individuate per ${product.name} a ${product.location}`);
                        }
                      }}
                      className="w-full py-2 px-2.5 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] text-black text-xs font-black cursor-pointer flex items-center justify-center gap-1.5 border-0"
                      title="Calcola percorso stradale OSRM in Urbano 3D (L+2)"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      <span>Ritiro Km 0</span>
                    </button>

                    {/* Dettagli espansi al tap sulla foto */}
                    {isExpanded && (
                      <div className="pt-2 space-y-2 text-[11px] bg-black/45 rounded-xl p-2.5">
                        <p className="text-zinc-300 leading-snug">{product.description}</p>
                        <div className="flex items-center gap-1 text-[#00ff66] font-mono text-[10px]">
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span>{product.location}</span>
                        </div>
                        <div className="font-mono text-[10px] text-zinc-400 space-y-0.5">
                          <div>SKU: <span className="text-zinc-200">{skuCode}</span></div>
                          <div>EAN: <span className="text-zinc-200">{eanCode}</span></div>
                          <div>Part Number: <span className="text-zinc-200">{partCode}</span></div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => onOpenChat && onOpenChat(product.merchantId)}
                            className="px-2 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[10px] font-bold text-zinc-200 cursor-pointer flex items-center gap-1 border-0"
                          >
                            <MessageCircle className="w-3 h-3" />
                            <span>Contatta</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedVideoProduct(product)}
                            className="px-2 py-1 rounded-lg bg-sky-950 hover:bg-sky-900 text-sky-300 text-[10px] font-bold cursor-pointer flex items-center gap-1 border-0"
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
                            className="px-2 py-1 rounded-lg bg-emerald-950 hover:bg-emerald-900 text-emerald-300 text-[10px] font-bold cursor-pointer flex items-center gap-1 border-0"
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
