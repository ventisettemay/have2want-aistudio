import React, { useState, useEffect } from 'react';
import { useH2W } from '../../lib/h2wContext';
import PiChatUnifiedHub from './PiChatUnifiedHub';
import MarketplaceOrderModal, { MarketplaceOrderTarget } from './MarketplaceOrderModal';
import { toast } from 'sonner';
import { X, Sprout, Navigation, Plus, Video, MessageCircle, MapPin, ShoppingBag } from 'lucide-react';
import { publishKm0ListingToCloud, subscribeToKm0Listings } from '@/lib/firestoreService';

interface VetrinaKmZeroProps {
  currentUser?: any;
  onOpenChat?: (merchantId: string) => void;
  isOpen?: boolean;
  onClose?: () => void;
  onTriggerHandshake?: (listing: any) => void;
  embedded?: boolean;
}

const KM0_CATEGORY_IMAGES: Record<string, string> = {
  ORTOFRUTTA: 'https://images.unsplash.com/photo-1611080626919-7cf5a9dbab5b?w=600&auto=format&fit=crop&q=80',
  PESCHERIA: 'https://images.unsplash.com/photo-1534948216015-843149f72be3?w=600&auto=format&fit=crop&q=80',
  CASEIFICIO: 'https://images.unsplash.com/photo-1486297678162-eb2a19b0a32d?w=600&auto=format&fit=crop&q=80',
  MACELLERIA: 'https://images.unsplash.com/photo-1607623814075-e51df1bdc82f?w=600&auto=format&fit=crop&q=80',
  MIELE_OLIO: 'https://images.unsplash.com/photo-1587049352846-4a222e784d38?w=600&auto=format&fit=crop&q=80',
};

export default function VetrinaKmZero({
  currentUser,
  onOpenChat,
  isOpen = true,
  onClose,
  embedded = false,
}: VetrinaKmZeroProps) {
  const { merchantPiBalance, deductMerchantSubscription } = useH2W();
  const [acceptsPi, setAcceptsPi] = useState(false);
  const [showUploadForm, setShowUploadForm] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<any>(null);
  const [selectedVideoProduct, setSelectedVideoProduct] = useState<any>(null);
  const [orderTarget, setOrderTarget] = useState<MarketplaceOrderTarget | null>(null);
  const [showOrdersHistory, setShowOrdersHistory] = useState(false);

  const [newProduct, setNewProduct] = useState({
    name: '',
    description: '',
    imageUrl: '',
    category: 'ORTOFRUTTA',
    location: '',
    pricePi: ''
  });

  const [products, setProducts] = useState([
    {
      id: 1,
      name: "Arance Rosse di Sicilia IGP",
      description: "Raccolte direttamente dal campo al mattino, non trattate con buccia edibile, ideali per spremute.",
      imageUrl: KM0_CATEGORY_IMAGES.ORTOFRUTTA,
      category: "ORTOFRUTTA",
      location: "Lentini (SR)",
      pricePi: 0.8,
      merchantId: "m_orto",
      isDemo: true,
    },
    {
      id: 2,
      name: "Pescato Locale del Giorno",
      description: "Sbarcato al porto canale all'alba. Consegna immediata al banco ittico di prossimità per i residenti.",
      imageUrl: KM0_CATEGORY_IMAGES.PESCHERIA,
      category: "PESCHERIA",
      location: "Porto di Mazara del Vallo",
      pricePi: 2.5,
      merchantId: "m_porto",
      isDemo: true,
    },
    {
      id: 3,
      name: "Caciocavallo Ragusano DOP di Masseria",
      description: "Formaggio tipico a pasta filata prodotto con latte intero crudo di mucche al pascolo naturale.",
      imageUrl: KM0_CATEGORY_IMAGES.CASEIFICIO,
      category: "CASEIFICIO",
      location: "Ragusa",
      pricePi: 1.8,
      merchantId: "m_casaro",
      isDemo: true,
    }
  ]);

  useEffect(() => {
    if (!isOpen && !embedded) return;
    const unsub = subscribeToKm0Listings((cloudItems) => {
      if (!cloudItems || cloudItems.length === 0) return;
      setProducts((prev) => {
        const nonDuplicatePrev = prev.filter((p) => !cloudItems.some((c) => c.id === p.id));
        return [...cloudItems.map((c) => ({ ...c, isDemo: false })), ...nonDuplicatePrev];
      });
    });
    return () => unsub();
  }, [isOpen, embedded]);

  const handlePayAndPublish = (e: React.FormEvent) => {
    e.preventDefault();
    const cost = acceptsPi ? 10 : 20;
    const success = deductMerchantSubscription(acceptsPi ? "DAILY_SCONTO" : "DAILY");
    if (!success && merchantPiBalance < cost) {
      toast.error("Saldo Pi insufficiente per pubblicare la locandina aziendale.");
      return;
    }
    const productToAdd = {
      ...newProduct,
      imageUrl: newProduct.imageUrl || KM0_CATEGORY_IMAGES[newProduct.category] || KM0_CATEGORY_IMAGES.ORTOFRUTTA,
      id: Date.now(),
      pricePi: parseFloat(newProduct.pricePi) || 5,
      merchantId: currentUser?.id || "m_local",
      isDemo: false,
    };
    setProducts([productToAdd, ...products]);
    void publishKm0ListingToCloud({
      ...productToAdd,
      acceptsPi,
    }).catch(() => {});
    setShowUploadForm(false);
    toast.success("Produzione agricola inserita nella Filiera Km 0!");
  };

  if (!isOpen && !embedded) return null;

  return (
    <div
      className={
        embedded
          ? 'w-full h-full flex flex-col p-3 sm:p-5 pb-24 bg-black overflow-y-auto items-center'
          : 'fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200'
      }
    >
      <div
        className={
          embedded
            ? 'relative w-full max-w-5xl flex flex-col gap-4 text-white'
            : 'relative w-full max-w-4xl max-h-[92vh] rounded-2xl bg-zinc-950 border border-zinc-800 shadow-2xl flex flex-col text-white overflow-hidden'
        }
      >
        {/* Barra comandi compatta */}
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-900 shrink-0">
          <div className="flex items-center gap-2">
            <Sprout className="w-4 h-4 text-emerald-400 shrink-0" />
            <h2 className="text-sm sm:text-base font-black text-white">
              FILIERA AGRICOLA LOCALE (KM 0)
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setOrderTarget(null);
                setShowOrdersHistory(true);
              }}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-zinc-900 hover:bg-zinc-800 text-emerald-300 border border-emerald-500/40 flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Ordini QR</span>
            </button>
            <button
              onClick={() => setShowUploadForm(!showUploadForm)}
              className="px-3 py-1.5 rounded-xl text-xs font-black bg-[#00ff66] hover:bg-[#00e65c] text-black flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5 stroke-[3]" />
              <span className="hidden sm:inline">Nuova Produzione</span>
            </button>
            {!embedded && onClose && (
              <button
                onClick={onClose}
                className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white cursor-pointer border border-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Corpo scorrevole */}
        <div className="flex-1 overflow-y-auto space-y-4 pb-8">
          {showUploadForm && (
            <form onSubmit={handlePayAndPublish} className="bg-zinc-900 p-4 sm:p-5 rounded-2xl border border-zinc-800 space-y-4">
              <h3 className="text-sm font-black text-[#00ff66] uppercase">
                Inserisci Produzione Km 0
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-white">
                <input
                  type="text"
                  placeholder="Nome Prodotto o Raccolto"
                  required
                  value={newProduct.name}
                  onChange={e => setNewProduct({...newProduct, name: e.target.value})}
                  className="p-2.5 rounded-xl text-sm bg-zinc-950 border border-zinc-700 focus:outline-none focus:border-[#00ff66]"
                />
                <select
                  value={newProduct.category}
                  onChange={e => setNewProduct({...newProduct, category: e.target.value})}
                  className="p-2.5 rounded-xl text-sm bg-zinc-950 border border-zinc-700 text-white focus:outline-none focus:border-[#00ff66]"
                >
                  <option value="ORTOFRUTTA">🥦 Ortofrutta</option>
                  <option value="PESCHERIA">🐟 Pescato Locale</option>
                  <option value="CASEIFICIO">🧀 Latticini</option>
                  <option value="MACELLERIA">🥩 Macelleria</option>
                  <option value="MIELE_OLIO">🍯 Miele & Olio</option>
                </select>
                <input
                  type="text"
                  placeholder="Località / Comune"
                  required
                  value={newProduct.location}
                  onChange={e => setNewProduct({...newProduct, location: e.target.value})}
                  className="p-2.5 rounded-xl text-sm bg-zinc-950 border border-zinc-700 focus:outline-none focus:border-[#00ff66]"
                />
                <input
                  type="number"
                  placeholder="Prezzo (π)"
                  required
                  value={newProduct.pricePi}
                  onChange={e => setNewProduct({...newProduct, pricePi: e.target.value})}
                  className="p-2.5 rounded-xl text-sm bg-zinc-950 border border-zinc-700 focus:outline-none focus:border-[#00ff66]"
                />
              </div>

              <div className="flex items-center justify-between py-2 border-t border-b border-zinc-800 text-xs">
                <span className="font-bold text-zinc-300">Pagamenti diretti in Pi Network</span>
                <input
                  type="checkbox"
                  checked={acceptsPi}
                  onChange={(e) => setAcceptsPi(e.target.checked)}
                  className="w-4 h-4 accent-[#00ff66] cursor-pointer"
                />
              </div>

              <div className="flex justify-end gap-2 text-xs font-bold">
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

          {/* Griglia Fotografica Stile Vinted Km 0: Foto protagonista + 1 riga (Nome · Prezzo π) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
            {products.map(product => {
              const photoUrl = product.imageUrl || KM0_CATEGORY_IMAGES[product.category] || KM0_CATEGORY_IMAGES.ORTOFRUTTA;
              return (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => setSelectedProduct({ ...product, imageUrl: photoUrl })}
                  className="group text-left rounded-2xl overflow-hidden bg-zinc-950 hover:opacity-95 transition-all cursor-pointer flex flex-col"
                >
                  <div className="relative aspect-[4/5] w-full rounded-2xl overflow-hidden bg-zinc-900">
                    <img
                      src={photoUrl}
                      alt={product.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      loading="lazy"
                    />
                  </div>
                  <div className="px-1 pt-2 pb-1 flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-white truncate">{product.name}</span>
                    <span className="font-black font-mono text-[#00ff66] shrink-0">{product.pricePi} π</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scheda Dettaglio Completa (aperta SOLO al clic sulla foto) */}
        {selectedProduct && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
            <div className="w-full max-w-lg rounded-3xl bg-zinc-950 border border-zinc-800 overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
              <div className="relative aspect-[4/3] w-full bg-zinc-900 shrink-0">
                <img
                  src={selectedProduct.imageUrl}
                  alt={selectedProduct.name}
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => setSelectedProduct(null)}
                  className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/80 text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-4 overflow-y-auto">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-lg font-black text-white">{selectedProduct.name}</h3>
                  <span className="text-base font-black font-mono text-[#00ff66] shrink-0">
                    {selectedProduct.pricePi} π
                  </span>
                </div>
                {selectedProduct.description && (
                  <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">{selectedProduct.description}</p>
                )}
                <div className="text-xs text-zinc-400 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#00ff66]" />
                  <span>{selectedProduct.location}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedProduct;
                      setSelectedProduct(null);
                      if (onOpenChat) onOpenChat(target.merchantId);
                    }}
                    className="py-2.5 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-xs font-bold text-white cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Contatta</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedProduct;
                      setSelectedProduct(null);
                      setSelectedVideoProduct(target);
                    }}
                    className="py-2.5 px-3 rounded-xl bg-sky-950 hover:bg-sky-900 border border-sky-800 text-sky-300 text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Video className="w-3.5 h-3.5" />
                    <span>Video Live</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      toast.info(`Coordinate di ritiro: ${selectedProduct.location}`);
                    }}
                    className="py-2.5 px-3 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] text-black text-xs font-black cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>Ritiro Km 0</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedProduct;
                      setSelectedProduct(null);
                      setShowOrdersHistory(false);
                      setOrderTarget({
                        itemTitle: target.name,
                        sellerUsername: target.merchantId || 'produttore_km0',
                        itemPricePi: Number(target.pricePi) || 1,
                        defaultKmZeroPickup: true,
                        defaultShippingFeePi: 0,
                        locationLabel: target.location,
                      });
                    }}
                    className="py-2.5 px-3 rounded-xl bg-emerald-950 hover:bg-emerald-900 border border-emerald-500/40 text-emerald-300 text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <ShoppingBag className="w-3.5 h-3.5" />
                    <span>Ordina QR</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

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
