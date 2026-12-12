import React, { useState, useMemo } from 'react';
import {
  Search,
  ExternalLink,
  ShoppingBag,
  Repeat,
  Wallet,
  X,
  Star,
  Settings,
  Briefcase,
  Handshake,
  Truck,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  GlobalProduct,
  searchGlobalProducts,
  getPartnerWalletConfig,
  savePartnerWalletConfig,
  buildMonetizedProductUrl,
  PartnerWalletConfig,
} from '@/lib/globalProductsCatalog';
import { HaveWantListing, PioneerUser, RealCategoryKey, RealSubcategoryKey } from '@/types';
import MarketplaceOrderModal, { MarketplaceOrderTarget } from './MarketplaceOrderModal';
import BachecaLavoroP2P from './BachecaLavoroP2P';
import DisappearingAdBanner from './DisappearingAdBanner';

export type GlobalMarketSection = 'CATALOGO' | 'BARATTO' | 'LAVORO';

interface GlobalMarketplaceViewProps {
  onBack?: () => void;
  onAddWantListing?: (listing: HaveWantListing) => void;
  currentUser?: PioneerUser;
  initialSection?: GlobalMarketSection;
  embedded?: boolean;
}

export function GlobalMarketplaceView({
  onBack,
  onAddWantListing,
  currentUser,
  initialSection = 'CATALOGO',
  embedded = false,
}: GlobalMarketplaceViewProps) {
  const [activeSection, setActiveSection] = useState<GlobalMarketSection>(initialSection);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [walletConfig, setWalletConfig] = useState<PartnerWalletConfig>(getPartnerWalletConfig());
  const [showWalletModal, setShowWalletModal] = useState(false);
  const [tempWalletAddress, setTempWalletAddress] = useState(walletConfig.payoutWalletAddress);
  const [tempPartnerId, setTempPartnerId] = useState(walletConfig.partnerTrackingId);
  const [orderTarget, setOrderTarget] = useState<MarketplaceOrderTarget | null>(null);
  const [showOrdersModal, setShowOrdersModal] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  // Baratto / Cerco / Acquisto state
  const [barattoIntent, setBarattoIntent] = useState<'BARATTO_SCAMBIO' | 'ACQUISTO_CERCO'>('BARATTO_SCAMBIO');
  const [barattoHave, setBarattoHave] = useState('');
  const [barattoWant, setBarattoWant] = useState('');
  const [barattoCity, setBarattoCity] = useState(currentUser?.city || 'Roma');
  const [barattoItems, setBarattoItems] = useState([
    {
      id: 'brt_1',
      intent: 'BARATTO_SCAMBIO',
      title: 'Offro: Bicicletta Gravel 28" · Cerco: Trapano a batteria o Pannello Solare',
      city: 'Bologna',
      author: 'Marco R.',
    },
    {
      id: 'brt_2',
      intent: 'ACQUISTO_CERCO',
      title: 'Cerco: Forno elettrico da banco / Impastatrice per laboratorio',
      city: 'Napoli',
      author: 'Lucia M.',
    },
  ]);

  React.useEffect(() => {
    setActiveSection(initialSection);
  }, [initialSection]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const categories = [
    { id: 'ALL', label: 'Tutti i Prodotti', icon: '🌐' },
    { id: 'tecnologia', label: 'Tech & Smartphone', icon: '📱' },
    { id: 'bricolage', label: 'Bricolage & Attrezzi', icon: '🛠️' },
    { id: 'mobilita', label: 'Bici & Mobilità', icon: '🚲' },
    { id: 'motori', label: 'Ricambi Auto & Moto', icon: '🔧' },
    { id: 'moda', label: 'Moda & Outdoor', icon: '🧥' },
    { id: 'casa', label: 'Casa & Pulizia Smart', icon: '🏠' },
  ];

  const products = useMemo(() => {
    return searchGlobalProducts(searchQuery, selectedCategory);
  }, [searchQuery, selectedCategory]);

  const handleSaveWalletConfig = (e: React.FormEvent) => {
    e.preventDefault();
    const updated: PartnerWalletConfig = {
      ...walletConfig,
      payoutWalletAddress: tempWalletAddress.trim() || walletConfig.payoutWalletAddress,
      partnerTrackingId: tempPartnerId.trim() || walletConfig.partnerTrackingId,
      piPublicWallet: tempWalletAddress.trim() || walletConfig.piPublicWallet,
      network: 'PI_WALLET_NONCUSTODIAL',
    };
    savePartnerWalletConfig(updated);
    setWalletConfig(updated);
    setShowWalletModal(false);
    toast.success('Configurazione Pi Wallet salvata con successo!', {
      description: `Indirizzo Pi Wallet non-custodial: ${updated.payoutWalletAddress.slice(0, 14)}...`,
      duration: 3500,
    });
  };

  const handleCreateWantFromProduct = (product: GlobalProduct) => {
    let catKey: RealCategoryKey = 'elettronica_informatica';
    let subKey: RealSubcategoryKey = 'telefonia_smartphone';

    if (product.category === 'bricolage') {
      catKey = 'attrezzi_lavoro';
      subKey = 'elettroutensili_professionali';
    } else if (product.category === 'mobilita' || product.category === 'motori') {
      catKey = 'auto_moto_veicoli';
      subKey = 'componenti_meccanici_ricambi';
    } else if (product.category === 'moda') {
      catKey = 'abbigliamento_accessori';
      subKey = 'vestiario_abiti';
    } else if (product.category === 'casa') {
      catKey = 'arredamento_casa';
      subKey = 'illuminazione_complementi';
    }

    const wantItem: any = {
      id: `want_${Date.now()}`,
      title: `CERCO: ${product.title}`,
      description: `Cerco questo prodotto o modello equivalente per baratto o scambio in Pi Coin. Valore indicativo: ${product.formattedPrice}.`,
      have_description: 'Offro baratto con altri oggetti o accordo in Pi Coin (π).',
      want_description: product.title,
      category: catKey,
      subcategory: subKey,
      intent: 'ACQUISTO_CERCO',
      action_type: 'acquisto_cerco',
      originType: 'REAL_P2P',
      isExternal: false,
      piPrice: product.pricePi,
      sku: product.sku,
      ean: product.ean,
      partNumber: product.partNumber,
      imageUrl: product.imageUrl,
      images: [product.imageUrl],
      created_at: new Date().toISOString(),
      city: currentUser?.city || 'Roma',
      author: {
        name: currentUser?.name || 'Pioneer User',
        username: currentUser?.username || 'pioneer_me',
        avatar:
          currentUser?.avatar ||
          'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=150&q=80',
        city: currentUser?.city || 'Roma',
        reputation: 5.0,
        isPioneerVerified: true,
      },
    };

    if (onAddWantListing) {
      onAddWantListing(wantItem);
    }
    toast.success(`Annuncio 'CERCO' pubblicato su Have2Want!`);
  };

  return (
    <div
      className={`w-full ${embedded ? 'h-full overflow-y-auto' : 'min-h-screen pt-14'} bg-black text-white flex flex-col`}
    >
      {/* Header Catalogo Globale */}
      <div className="bg-black/95 backdrop-blur-md px-4 sm:px-8 py-4 sticky top-0 z-30 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-start">
          {onBack && !embedded && (
            <button
              type="button"
              onClick={onBack}
              className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white text-xs font-bold transition-colors cursor-pointer border-0"
            >
              ← Torna Indietro
            </button>
          )}
          <div>
            <h1 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
              <span>MERCATO GLOBALE</span>
              <span className="text-[10px] uppercase font-black px-2 py-0.5 rounded-full bg-emerald-500/20 text-[#00ff66]">
                Listino Pi Coin (π)
              </span>
            </h1>
            <p className="text-[11px] text-zinc-400">
              Regolamento esclusivo in Pi Coin (π) via Pi SDK 2.0 o Pi Wallet non-custodial
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => {
              setOrderTarget(null);
              setShowOrdersModal(true);
            }}
            className="px-3.5 py-2 rounded-xl bg-emerald-950/60 hover:bg-emerald-900/70 text-emerald-300 font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer shrink-0 border-0"
            title="Gestisci ordini tracciati in Pi Coin (π)"
          >
            <ShoppingBag className="w-4 h-4 text-[#00ff66]" />
            <span>Ordini (π)</span>
          </button>
          <button
            type="button"
            onClick={() => setShowWalletModal(true)}
            className="w-full sm:w-auto px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-amber-300 font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer border-0 active:scale-95"
            title="Imposta il tuo indirizzo Pi Wallet non-custodial (π)"
          >
            <Wallet className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="font-mono whitespace-nowrap">
              Pi: {walletConfig.payoutWalletAddress.slice(0, 6)}...{walletConfig.payoutWalletAddress.slice(-4)}
            </span>
            <Settings className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          </button>
        </div>
      </div>

      {/* Sotto-barra unificata senza cornici */}
      <div className="bg-zinc-950/90 px-4 sm:px-8 py-2.5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveSection('CATALOGO')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer border-0 transition-all ${
            activeSection === 'CATALOGO'
              ? 'bg-[#00ff66] text-black'
              : 'bg-zinc-900 text-zinc-300 hover:text-white'
          }`}
        >
          <ShoppingBag className="w-3.5 h-3.5" />
          <span>Prodotti del Mondo</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('BARATTO')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer border-0 transition-all ${
            activeSection === 'BARATTO'
              ? 'bg-amber-400 text-black'
              : 'bg-zinc-900 text-zinc-300 hover:text-white'
          }`}
        >
          <Handshake className="w-3.5 h-3.5" />
          <span>Baratto / Cerco / Acquisto</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('LAVORO')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer border-0 transition-all ${
            activeSection === 'LAVORO'
              ? 'bg-purple-500 text-white'
              : 'bg-zinc-900 text-zinc-300 hover:text-white'
          }`}
        >
          <Briefcase className="w-3.5 h-3.5" />
          <span>Lavoro P2P</span>
        </button>
      </div>

      {activeSection === 'LAVORO' ? (
        <div className="px-2 sm:px-6 py-4 max-w-6xl mx-auto w-full">
          <BachecaLavoroP2P isOpen={true} currentUser={currentUser} />
        </div>
      ) : activeSection === 'BARATTO' ? (
        <div className="px-4 sm:px-8 py-6 max-w-5xl mx-auto w-full space-y-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!barattoWant.trim()) return;
              const titleText =
                barattoIntent === 'BARATTO_SCAMBIO'
                  ? `SCAMBIO: ${barattoHave.trim() || 'Proposta'} -> ${barattoWant.trim()}`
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
                  description: `${barattoIntent === 'BARATTO_SCAMBIO' ? 'Proposta baratto diretto' : 'Richiesta acquisto / cerco'} su Mercato Globale.`,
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
              toast.success('Proposta Baratto / Cerco pubblicata');
            }}
            className="p-5 rounded-2xl bg-zinc-950 border-0 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-black text-amber-300 uppercase">
                Pubblica Scambio Diretto, Baratto o Richiesta Acquisto
              </h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setBarattoIntent('BARATTO_SCAMBIO')}
                  className={`px-3 py-1 rounded-lg text-xs font-black cursor-pointer border-0 ${
                    barattoIntent === 'BARATTO_SCAMBIO' ? 'bg-amber-400 text-black' : 'bg-zinc-900 text-zinc-300'
                  }`}
                >
                  Baratto / Scambio
                </button>
                <button
                  type="button"
                  onClick={() => setBarattoIntent('ACQUISTO_CERCO')}
                  className={`px-3 py-1 rounded-lg text-xs font-black cursor-pointer border-0 ${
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
                placeholder={barattoIntent === 'BARATTO_SCAMBIO' ? 'Cosa offri in scambio...' : 'Budget in π o scambio...'}
                className="px-3 py-2 rounded-xl bg-black border-0 text-xs text-white"
              />
              <input
                type="text"
                value={barattoWant}
                onChange={(e) => setBarattoWant(e.target.value)}
                placeholder="Cosa cerchi o vuoi acquistare..."
                required
                className="px-3 py-2 rounded-xl bg-black border-0 text-xs text-white"
              />
              <input
                type="text"
                value={barattoCity}
                onChange={(e) => setBarattoCity(e.target.value)}
                placeholder="Città / Area"
                className="px-3 py-2 rounded-xl bg-black border-0 text-xs text-white"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] text-black text-xs font-black cursor-pointer border-0"
            >
              Pubblica in Bacheca P2P
            </button>
          </form>

          <div className="grid grid-cols-2 gap-3">
            {barattoItems.map((b) => (
              <div key={b.id} className="p-3.5 rounded-2xl bg-zinc-950 border-0 space-y-1.5">
                <span className="text-[10px] font-black px-2 py-0.5 rounded bg-amber-500/20 text-amber-300">
                  {b.intent === 'BARATTO_SCAMBIO' ? 'BARATTO' : 'CERCO'}
                </span>
                <div className="text-xs sm:text-sm font-black text-white line-clamp-2">{b.title}</div>
                <div className="text-[11px] text-zinc-400">
                  {b.author} · {b.city}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="px-3 sm:px-8 py-4 max-w-7xl mx-auto w-full space-y-4">
          <DisappearingAdBanner onOpenRewardsHub={() => setShowOrdersModal(true)} />

          {/* Barra di Ricerca senza cornici */}
          <div className="relative w-full rounded-2xl bg-zinc-950 border-0 transition-all">
            <Search className="w-4 h-4 text-[#00ff66] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Cerca prodotti fisici, SKU, EAN o Part Number..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-10 py-3 bg-transparent text-white text-xs sm:text-sm font-medium placeholder-zinc-500 focus:outline-none"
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

          {/* Categorie senza cornici */}
          <div className="flex flex-wrap items-center gap-2 pb-1">
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer border-0 ${
                  selectedCategory === cat.id
                    ? 'bg-[#00ff66] text-black font-black'
                    : 'bg-zinc-900 text-zinc-300 hover:text-white hover:bg-zinc-800'
                }`}
              >
                <span>{cat.icon}</span>
                <span>{cat.label}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>{products.length} prodotti disponibili in Pi Coin (π)</span>
            <span className="flex items-center gap-1 text-emerald-400 font-medium">
              <Truck className="w-3.5 h-3.5" />
              <span>Tocca la foto per SKU / EAN / Part Number</span>
            </span>
          </div>

          {/* Griglia 2 card per linea, zero cornici */}
          {products.length === 0 ? (
            <div className="p-10 text-center rounded-2xl bg-zinc-950 border-0 space-y-2">
              <ShoppingBag className="w-10 h-10 text-zinc-600 mx-auto" />
              <h3 className="text-base font-bold text-white">Nessun prodotto trovato</h3>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {products.map((item) => {
                const buyUrl = buildMonetizedProductUrl(item, walletConfig);
                const isExpanded = Boolean(expandedIds[item.id]);

                return (
                  <div
                    key={item.id}
                    className="rounded-2xl bg-zinc-950 border-0 overflow-hidden flex flex-col justify-between transition-all group"
                  >
                    {/* Foto tappabile: apre descrizione, specifiche e SKU/EAN/Part Number sotto */}
                    <button
                      type="button"
                      onClick={() => toggleExpand(item.id)}
                      className="relative h-36 sm:h-44 w-full overflow-hidden bg-zinc-900 cursor-pointer border-0 p-0 text-left"
                      title="Tocca la foto per specifiche tecniche e SKU/EAN/Part Number"
                    >
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        loading="lazy"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/25 pointer-events-none" />
                      <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-bold text-[#00ff66] flex items-center gap-0.5">
                        {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                        <span>Specifiche</span>
                      </span>
                    </button>

                    {/* Prima vista essenziale: titolo breve + prezzo in Pi Coin (π) + stato + canale + 1 azione */}
                    <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                      <div className="space-y-1">
                        <h3 className="text-xs sm:text-sm font-black text-white line-clamp-1">
                          {item.title}
                        </h3>
                        <div className="flex items-center justify-between gap-1 text-xs">
                          <span className="font-mono font-black text-[#00ff66]">
                            {item.formattedPrice}
                          </span>
                          <span className="text-[10px] text-amber-300 font-bold truncate">
                            {item.condition}
                          </span>
                        </div>
                        <div className="text-[10px] text-zinc-400 truncate">
                          Canale: {item.store}
                        </div>
                      </div>

                      {/* 1 azione principale */}
                      <button
                        type="button"
                        onClick={() => {
                          setShowOrdersModal(false);
                          setOrderTarget({
                            itemTitle: item.title,
                            sellerUsername: item.store || 'global_partner',
                            itemPricePi: item.pricePi,
                            defaultKmZeroPickup: false,
                            defaultShippingFeePi: 3.0,
                          });
                        }}
                        className="w-full py-2 px-2.5 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer border-0"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>Ordina ({item.formattedPrice})</span>
                      </button>

                      {/* Espansione sotto al tap sulla foto */}
                      {isExpanded && (
                        <div className="pt-2 space-y-2 text-[10px] bg-black/50 rounded-xl p-2.5">
                          <div className="flex items-center justify-between text-amber-400 font-bold">
                            <span className="flex items-center gap-1">
                              <Star className="w-3 h-3 fill-amber-400" />
                              {item.rating} ({item.reviewsCount})
                            </span>
                            <span className="text-emerald-400">{item.shipping}</span>
                          </div>

                          <div className="flex flex-wrap gap-1">
                            {Object.entries(item.specifications).map(([k, v]) => (
                              <span
                                key={k}
                                className="font-mono px-1.5 py-0.5 rounded bg-zinc-900 text-zinc-300"
                              >
                                {k}: {v}
                              </span>
                            ))}
                          </div>

                          <div className="font-mono text-zinc-400 space-y-0.5 pt-1">
                            <div>SKU: <span className="text-emerald-300">{item.sku}</span></div>
                            <div>EAN: <span className="text-zinc-200">{item.ean}</span></div>
                            <div>Part Number: <span className="text-zinc-200">{item.partNumber}</span></div>
                          </div>

                          <div className="flex flex-col gap-1.5 pt-1">
                            <a
                              href={buyUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="w-full py-1.5 px-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white font-bold flex items-center justify-center gap-1"
                            >
                              <span>Vai al Partner Esterno</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                            <button
                              type="button"
                              onClick={() => handleCreateWantFromProduct(item)}
                              className="w-full py-1.5 px-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 font-bold flex items-center justify-center gap-1 cursor-pointer border-0"
                            >
                              <Repeat className="w-3 h-3" />
                              <span>Cerco in Baratto (WANT)</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODALE CONFIGURAZIONE PI WALLET NON-CUSTODIAL */}
      {showWalletModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
          <div className="w-full max-w-md bg-zinc-950 rounded-2xl shadow-2xl overflow-hidden p-6 text-white space-y-4">
            <div className="flex items-center justify-between pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-400/20 text-amber-400 flex items-center justify-center">
                  <Wallet className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-white">Configurazione Pi Wallet Non-Custodial</h3>
                  <p className="text-[11px] text-zinc-400">Accredito diretto in Pi Coin (π) via Pi SDK 2.0</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowWalletModal(false)}
                className="p-1 rounded-lg text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveWalletConfig} className="space-y-4 text-xs">
              <div className="space-y-1.5">
                <label className="font-bold text-zinc-200 block text-[11px]">
                  Indirizzo Pubblico Pi Wallet Non-Custodial (π)
                </label>
                <input
                  type="text"
                  value={tempWalletAddress}
                  onChange={(e) => setTempWalletAddress(e.target.value)}
                  placeholder="Es. GD4HAVE2WANTPIWALLET..."
                  className="w-full p-2.5 rounded-xl bg-black text-white font-mono text-xs focus:outline-none focus:ring-1 focus:ring-[#00ff66]"
                  required
                />
                <p className="text-[10px] text-zinc-400">
                  Inserisci la tua chiave pubblica Pi Network per i regolamenti diretti P2P in Pi Coin (π).
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-zinc-200 block text-[11px]">
                  Codice Partner / Tracking Tag
                </label>
                <input
                  type="text"
                  value={tempPartnerId}
                  onChange={(e) => setTempPartnerId(e.target.value)}
                  placeholder="have2want_global"
                  className="w-full p-2.5 rounded-xl bg-black text-white font-mono text-xs focus:outline-none focus:ring-1 focus:ring-[#00ff66]"
                  required
                />
              </div>

              <div className="pt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowWalletModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-bold"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] text-black font-black"
                >
                  Salva Pi Wallet
                </button>
              </div>
            </form>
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
