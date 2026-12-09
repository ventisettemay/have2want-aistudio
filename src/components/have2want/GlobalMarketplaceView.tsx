import React, { useState, useMemo } from 'react';
import {
  Search,
  ShoppingBag,
  ArrowRight,
  X,
  Briefcase,
  Handshake,
  Scale,
  ExternalLink,
  Truck,
  MapPin,
  Coins,
} from 'lucide-react';
import { toast } from 'sonner';
import { HaveWantListing, PioneerUser } from '@/types';
import { calculateRealPiEquivalent } from '@/lib/piRealPriceService';
import MarketplaceOrderModal, { MarketplaceOrderTarget } from './MarketplaceOrderModal';
import BachecaLavoroP2P from './BachecaLavoroP2P';

export type GlobalMarketSection = 'VENDITE_P2P' | 'BARATTO' | 'LAVORO' | 'CATALOGO';

interface GlobalMarketplaceViewProps {
  onBack?: () => void;
  onAddWantListing?: (listing: HaveWantListing) => void;
  listings?: HaveWantListing[];
  onTriggerHandshake?: (listing: HaveWantListing) => void;
  onOpenSupplyCompare?: () => void;
  onOpenExternalMarket?: () => void;
  currentUser?: PioneerUser;
  initialSection?: GlobalMarketSection;
  embedded?: boolean;
}

function normalizeSection(sec?: GlobalMarketSection): 'VENDITE_P2P' | 'BARATTO' | 'LAVORO' {
  if (sec === 'BARATTO') return 'BARATTO';
  if (sec === 'LAVORO') return 'LAVORO';
  return 'VENDITE_P2P';
}

export function GlobalMarketplaceView({
  onBack,
  onAddWantListing,
  listings = [],
  onTriggerHandshake,
  onOpenSupplyCompare,
  onOpenExternalMarket,
  currentUser,
  initialSection = 'VENDITE_P2P',
  embedded = false,
}: GlobalMarketplaceViewProps) {
  const [activeSection, setActiveSection] = useState<'VENDITE_P2P' | 'BARATTO' | 'LAVORO'>(() =>
    normalizeSection(initialSection)
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [intentFilter, setIntentFilter] = useState<'ALL' | 'VENDO' | 'BARATTO' | 'CERCO'>('ALL');
  const [selectedItem, setSelectedItem] = useState<any | null>(null);
  const [orderTarget, setOrderTarget] = useState<MarketplaceOrderTarget | null>(null);
  const [showOrdersModal, setShowOrdersModal] = useState(false);

  // Baratto / Cerco / Acquisto state
  const [barattoIntent, setBarattoIntent] = useState<'BARATTO_SCAMBIO' | 'ACQUISTO_CERCO'>('BARATTO_SCAMBIO');
  const [barattoHave, setBarattoHave] = useState('');
  const [barattoWant, setBarattoWant] = useState('');
  const [barattoCity, setBarattoCity] = useState(currentUser?.city || '');
  const [barattoItems, setBarattoItems] = useState<
    Array<{
      id: string;
      intent: 'BARATTO_SCAMBIO' | 'ACQUISTO_CERCO';
      title: string;
      city: string;
      author: string;
    }>
  >([]);

  React.useEffect(() => {
    setActiveSection(normalizeSection(initialSection));
  }, [initialSection]);

  const internalListings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (listings || []).filter((item: any) => {
      if (item?.isExternal || item?.source_type === 'external') return false;
      const itemIntent = String(item?.intent || item?.action_type || '').toUpperCase();
      if (intentFilter === 'VENDO' && !itemIntent.includes('VENDO')) return false;
      if (intentFilter === 'BARATTO' && !itemIntent.includes('BARATTO')) return false;
      if (intentFilter === 'CERCO' && !itemIntent.includes('CERCO') && !itemIntent.includes('ACQUISTO')) {
        return false;
      }
      if (!q) return true;
      return (
        String(item?.title || '').toLowerCase().includes(q) ||
        String(item?.description || '').toLowerCase().includes(q) ||
        String(item?.author?.city || item?.locationArea || '').toLowerCase().includes(q)
      );
    });
  }, [listings, searchQuery, intentFilter]);

  const resolveItemPi = (item: any) => {
    const piPrice = Number(item?.piPrice || 0);
    const fallbackPi = item?.price ? calculateRealPiEquivalent(Number(item.price), 'EUR').piAmount : 0;
    return piPrice > 0 ? piPrice : fallbackPi;
  };

  return (
    <div className={`w-full ${embedded ? 'h-full overflow-y-auto' : 'min-h-screen'} bg-black text-white flex flex-col`}>
      {/* Header Marketplace Interno */}
      <div className="border-b border-zinc-900 bg-black/95 backdrop-blur-md px-4 sm:px-8 py-3.5 sticky top-0 z-30 flex flex-col sm:flex-row items-center justify-between gap-2.5">
        <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-start">
          {onBack && !embedded && (
            <button
              onClick={onBack}
              className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white text-xs font-bold transition-colors cursor-pointer"
            >
              ← Indietro
            </button>
          )}
          <h1 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-[#00ff66]" />
            <span>MARKETPLACE INTERNO H2W</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {onOpenSupplyCompare && (
            <button
              type="button"
              onClick={onOpenSupplyCompare}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-teal-500/15 hover:bg-teal-500/25 border border-teal-500/40 text-teal-200 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Scale className="w-3.5 h-3.5" />
              <span>Supply Compare</span>
            </button>
          )}
          {onOpenExternalMarket && (
            <button
              type="button"
              onClick={onOpenExternalMarket}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-orange-300 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Market Esterni</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setOrderTarget(null);
              setShowOrdersModal(true);
            }}
            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-950/60 hover:bg-emerald-900/70 border border-emerald-500/40 text-emerald-300 font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer shrink-0"
          >
            <Coins className="w-4 h-4 text-[#00ff66]" />
            <span>Ordini (π)</span>
          </button>
        </div>
      </div>

      {/* Sotto-barra interna: Scambi P2P | Baratto / Cerco | Lavoro P2P */}
      <div className="border-b border-zinc-900 bg-zinc-950/90 px-4 sm:px-8 py-2.5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveSection('VENDITE_P2P')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer border transition-all ${
            activeSection === 'VENDITE_P2P'
              ? 'bg-[#00ff66] text-black border-[#00ff66]'
              : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:text-white'
          }`}
        >
          <ShoppingBag className="w-3.5 h-3.5" />
          <span>Scambi &amp; Offerte H2W</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('BARATTO')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer border transition-all ${
            activeSection === 'BARATTO'
              ? 'bg-amber-400 text-black border-amber-300'
              : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:text-white'
          }`}
        >
          <Handshake className="w-3.5 h-3.5" />
          <span>Baratto / Cerco / Acquisto</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('LAVORO')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer border transition-all ${
            activeSection === 'LAVORO'
              ? 'bg-purple-500 text-white border-purple-400'
              : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:text-white'
          }`}
        >
          <Briefcase className="w-3.5 h-3.5" />
          <span>Lavoro P2P</span>
        </button>
      </div>

      {activeSection === 'LAVORO' ? (
        <div className="px-2 sm:px-6 py-4 max-w-6xl mx-auto w-full pb-28">
          <BachecaLavoroP2P isOpen={true} currentUser={currentUser} />
        </div>
      ) : activeSection === 'BARATTO' ? (
        <div className="px-4 sm:px-8 py-6 max-w-5xl mx-auto w-full space-y-5 pb-28">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!barattoWant.trim()) return;
              const titleText =
                barattoIntent === 'BARATTO_SCAMBIO'
                  ? `SCAMBIO: ${barattoHave.trim() || 'Proposta'} ➔ ${barattoWant.trim()}`
                  : `CERCO: ${barattoWant.trim()}`;
              const newItem = {
                id: `baratto_${Date.now()}`,
                intent: barattoIntent,
                title: titleText,
                city: barattoCity || 'Territorio',
                author: currentUser?.name || 'Utente Have2Want',
              };
              setBarattoItems((prev) => [newItem, ...prev]);
              if (onAddWantListing) {
                onAddWantListing({
                  id: newItem.id,
                  title: titleText,
                  description: `${barattoIntent === 'BARATTO_SCAMBIO' ? 'Proposta baratto diretto' : 'Richiesta acquisto / cerco'} su Marketplace Interno.`,
                  have_description: barattoHave.trim() || 'Oggetto / prestazione da concordare',
                  want_description: barattoWant.trim(),
                  category: 'casa_fai_da_te',
                  subcategory: 'accessori_varie',
                  intent: barattoIntent,
                  action_type: barattoIntent === 'BARATTO_SCAMBIO' ? 'baratto_scambio' : 'acquisto_cerco',
                  originType: 'REAL_P2P',
                  isExternal: false,
                  piPrice: 0,
                  created_at: new Date().toISOString(),
                  city: newItem.city,
                  author: {
                    name: newItem.author,
                    username: currentUser?.username || 'pioneer_me',
                    city: newItem.city,
                    reputation: 5.0,
                    isPioneerVerified: true,
                  },
                } as any);
              }
              setBarattoHave('');
              setBarattoWant('');
              toast.success('Proposta pubblicata su Marketplace Interno');
            }}
            className="p-5 rounded-2xl bg-zinc-950 border border-amber-500/40 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-black text-amber-300 uppercase">
                Pubblica Scambio o Richiesta
              </h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setBarattoIntent('BARATTO_SCAMBIO')}
                  className={`px-3 py-1 rounded-lg text-xs font-black cursor-pointer ${
                    barattoIntent === 'BARATTO_SCAMBIO' ? 'bg-amber-400 text-black' : 'bg-zinc-900 text-zinc-300'
                  }`}
                >
                  Baratto / Scambio
                </button>
                <button
                  type="button"
                  onClick={() => setBarattoIntent('ACQUISTO_CERCO')}
                  className={`px-3 py-1 rounded-lg text-xs font-black cursor-pointer ${
                    barattoIntent === 'ACQUISTO_CERCO' ? 'bg-sky-400 text-black' : 'bg-zinc-900 text-zinc-300'
                  }`}
                >
                  Cerco / Acquisto
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                value={barattoHave}
                onChange={(e) => setBarattoHave(e.target.value)}
                placeholder={barattoIntent === 'BARATTO_SCAMBIO' ? 'Cosa offri...' : 'Budget / Metodo...'}
                className="px-3 py-2 rounded-xl bg-black border border-zinc-800 text-xs text-white"
              />
              <input
                type="text"
                value={barattoWant}
                onChange={(e) => setBarattoWant(e.target.value)}
                placeholder="Cosa cerchi..."
                required
                className="px-3 py-2 rounded-xl bg-black border border-zinc-800 text-xs text-white"
              />
              <input
                type="text"
                value={barattoCity}
                onChange={(e) => setBarattoCity(e.target.value)}
                placeholder="Città / Area"
                className="px-3 py-2 rounded-xl bg-black border border-zinc-800 text-xs text-white"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] text-black text-xs font-black cursor-pointer"
            >
              Pubblica in Marketplace P2P
            </button>
          </form>

          {barattoItems.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {barattoItems.map((b) => (
                <div key={b.id} className="p-3.5 rounded-2xl bg-zinc-950 border border-zinc-800 flex items-center justify-between gap-2">
                  <span className="text-sm font-black text-white truncate">{b.title}</span>
                  <span className="text-xs font-bold text-amber-300 shrink-0">{b.city}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="px-4 sm:px-8 py-5 max-w-7xl mx-auto w-full space-y-4 pb-28">
          {/* Ricerca e filtri interni H2W */}
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1 rounded-2xl border-2 border-zinc-800 focus-within:border-[#00ff66] bg-zinc-950 transition-all">
              <Search className="w-4 h-4 text-[#00ff66] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Cerca annunci (oggetto, città)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-10 py-2.5 bg-transparent text-white text-xs sm:text-sm font-medium placeholder-zinc-500 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(['ALL', 'VENDO', 'BARATTO', 'CERCO'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setIntentFilter(key)}
                  className={`px-3 py-2 rounded-xl text-xs font-black cursor-pointer border transition-all ${
                    intentFilter === key
                      ? 'bg-[#00ff66] text-black border-[#00ff66]'
                      : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:text-white'
                  }`}
                >
                  {key === 'ALL' ? 'Tutti' : key}
                </button>
              ))}
            </div>
          </div>

          {internalListings.length === 0 ? (
            <div className="p-10 text-center rounded-2xl bg-zinc-950 border border-zinc-900 space-y-3">
              <ShoppingBag className="w-9 h-9 text-zinc-600 mx-auto" />
              <h3 className="text-sm font-bold text-white">Nessun annuncio P2P interno trovato</h3>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setActiveSection('BARATTO')}
                  className="px-4 py-2 rounded-xl bg-amber-400 text-black text-xs font-black cursor-pointer"
                >
                  Pubblica Scambio / Cerco
                </button>
                {onOpenExternalMarket && (
                  <button
                    type="button"
                    onClick={onOpenExternalMarket}
                    className="px-4 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-orange-300 text-xs font-bold cursor-pointer"
                  >
                    Market Esterni <ArrowRight className="w-3.5 h-3.5 inline" />
                  </button>
                )}
              </div>
            </div>
          ) : (
            /* GRIGLIA FOTOGRAFICA STILE VINTED: Solo Foto + 1 riga (Titolo · Prezzo/Valore) */
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
              {internalListings.map((item: any) => {
                const displayPi = resolveItemPi(item);
                const imageSrc =
                  item?.imageUrl ||
                  item?.images?.[0] ||
                  'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?w=600&auto=format&fit=crop&q=80';
                const priceTag = displayPi > 0 ? `${displayPi} π` : item?.intent === 'ACQUISTO_CERCO' ? 'Cerco' : 'Scambio';

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedItem(item)}
                    className="group text-left rounded-2xl overflow-hidden bg-zinc-950 hover:opacity-95 transition-all cursor-pointer flex flex-col"
                  >
                    <div className="relative aspect-[4/5] w-full overflow-hidden rounded-2xl bg-zinc-900">
                      <img
                        src={imageSrc}
                        alt={item.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        loading="lazy"
                      />
                    </div>
                    <div className="px-1 pt-2 pb-1 flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-white truncate">{item.title}</span>
                      <span className="font-black font-mono text-[#00ff66] shrink-0">{priceTag}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* DETTAGLIO PRODOTTO ALL'INTERNO (SOLO SU CLICK DELLA FOTO) */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="w-full max-w-lg rounded-3xl bg-zinc-950 border border-zinc-800 overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
            <div className="relative aspect-[4/3] w-full bg-zinc-900 shrink-0">
              <img
                src={
                  selectedItem?.imageUrl ||
                  selectedItem?.images?.[0] ||
                  'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?w=600&auto=format&fit=crop&q=80'
                }
                alt={selectedItem.title}
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/80 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto">
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-lg font-black text-white">{selectedItem.title}</h2>
                <span className="text-base font-black font-mono text-[#00ff66] shrink-0">
                  {resolveItemPi(selectedItem) > 0 ? `${resolveItemPi(selectedItem)} π` : 'Scambio'}
                </span>
              </div>
              {selectedItem.description && (
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">{selectedItem.description}</p>
              )}
              <div className="text-xs text-zinc-400 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#00ff66]" />
                <span>{selectedItem?.author?.city || selectedItem?.locationArea || selectedItem?.city || 'Territorio locale'}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                {onTriggerHandshake && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedItem;
                      setSelectedItem(null);
                      onTriggerHandshake(target);
                    }}
                    className="w-full py-2.5 px-3 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Handshake className="w-4 h-4" />
                    <span>Stretta di Mano P2P</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedItem;
                    const displayPi = resolveItemPi(target);
                    setSelectedItem(null);
                    setShowOrdersModal(false);
                    setOrderTarget({
                      itemTitle: target.title,
                      sellerUsername: target?.author?.username || 'pioneer_h2w',
                      itemPricePi: displayPi > 0 ? displayPi : 5,
                      defaultKmZeroPickup: true,
                      defaultShippingFeePi: 0,
                    });
                  }}
                  className="w-full py-2.5 px-3 rounded-xl bg-emerald-950/60 hover:bg-emerald-900/70 text-emerald-300 border border-emerald-500/40 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Truck className="w-4 h-4 text-[#00ff66]" />
                  <span>Ordine Tracciato (π)</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <MarketplaceOrderModal
        isOpen={Boolean(orderTarget) || showOrdersModal}
        targetItem={orderTarget}
        currentUsername={currentUser?.username || 'pioneer_me'}
        onClose={() => {
          setOrderTarget(null);
          setShowOrdersModal(false);
        }}
      />
    </div>
  );
}
