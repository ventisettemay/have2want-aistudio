import React, { useState, useEffect } from 'react';
import { useH2W } from '../../lib/h2wContext';
import PiChatUnifiedHub from './PiChatUnifiedHub';
import MarketplaceOrderModal, { MarketplaceOrderTarget } from './MarketplaceOrderModal';
import DisappearingAdBanner from './DisappearingAdBanner';
import { toast } from 'sonner';
import { X, Sprout, Navigation, Plus, Video, MessageCircle, MapPin, ShoppingBag, ChevronDown, ChevronUp } from 'lucide-react';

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

  const [products, setProducts] = useState<any[]>([
    {
      id: 1,
      name: "Arance Rosse di Sicilia IGP",
      description: "Raccolte direttamente dal campo al mattino, non trattate con buccia edibile, ideali per spremute.",
      imageUrl: "https://images.unsplash.com/photo-1611080626919-7cf5a9dbab5b?w=600&auto=format&fit=crop&q=80",
      category: "ORTOFRUTTA",
      location: "Lentini (SR)",
      lat: 37.2845,
      lng: 14.9963,
      pricePi: 0.8,
      merchantId: "m_orto",
      sku: "KM0-ORTO-001",
      ean: "8001234000011",
      partNumber: "LOT-SIC-AR1",
      isDemo: true,
    },
    {
      id: 2,
      name: "Pescato Locale del Giorno",
      description: "Sbarcato al porto canale all'alba. Consegna immediata al banco ittico di prossimità per i residenti.",
      imageUrl: "https://images.unsplash.com/photo-1534948216015-843149f72be3?w=600&auto=format&fit=crop&q=80",
      category: "PESCHERIA",
      location: "Porto di Mazara del Vallo",
      lat: 37.6513,
      lng: 12.5917,
      pricePi: 2.5,
      merchantId: "m_porto",
      sku: "KM0-PESC-002",
      ean: "8001234000028",
      partNumber: "LOT-MAZ-PS2",
      isDemo: true,
    },
    {
      id: 3,
      name: "Caciocavallo Ragusano DOP di Masseria",
      description: "Formaggio tipico a pasta filata prodotto con latte intero crudo di mucche al pascolo naturale.",
      imageUrl: "https://images.unsplash.com/photo-1486297678162-eb2a19b0a32d?w=600&auto=format&fit=crop&q=80",
      category: "CASEIFICIO",
      location: "Ragusa",
      lat: 36.9269,
      lng: 14.7255,
      pricePi: 1.8,
      merchantId: "m_casaro",
      sku: "KM0-CASE-003",
      ean: "8001234000035",
      partNumber: "LOT-RAG-CC3",
      isDemo: true,
    }
  ]);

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
      id: nowId,
      pricePi: parseFloat(newProduct.pricePi) || 5,
      merchantId: currentUser?.id || "m_local",
      sku: newProduct.sku.trim() || `KM0-${String(nowId).slice(-6)}`,
      ean: newProduct.ean.trim() || `800${String(nowId).slice(-10)}`,
      partNumber: newProduct.partNumber.trim() || `PN-KM0-${String(nowId).slice(-4)}`,
      isDemo: false,
    };
    setProducts([productToAdd, ...products]);
    setShowUploadForm(false);
    setIsSubscribed(true);
    toast.success("Produzione agricola inserita nella Filiera Km 0!");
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
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 bg-zinc-950 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-950/80 text-emerald-400 flex items-center justify-center">
              <Sprout className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-white">
                  FILIERA AGRICOLA LOCALE (KM 0)
                </h2>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-950 text-emerald-400">
                  SENTINEL-2
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                Vendita diretta dal produttore locale in Pi Coin (π)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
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

              <div className="flex items-center justify-between py-2 text-xs">
                <span className="font-bold text-zinc-300">Accetti pagamenti diretti in Pi Network? (Tariffa agevolata 50%)</span>
                <input
                  type="checkbox"
                  checked={acceptsPi}
                  onChange={(e) => setAcceptsPi(e.target.checked)}
                  className="w-4 h-4 accent-[#00ff66] cursor-pointer"
                />
              </div>

              <div className="flex justify-end gap-2 text-xs font-bold pt-2">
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
