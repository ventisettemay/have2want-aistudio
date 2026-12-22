import React, { useState, useMemo } from 'react';
import {
  Package,
  Search,
  ExternalLink,
  ShieldCheck,
  MapPin,
  X,
  ShoppingBag,
} from 'lucide-react';
import {
  GLOBAL_PHYSICAL_PRODUCTS,
  GlobalProduct,
  searchGlobalProducts,
  buildMonetizedProductUrl,
  getPartnerWalletConfig,
} from '@/lib/globalProductsCatalog';
import { toSafeExternalUrl } from '@/lib/urlSafety';
import DisappearingAdBanner from './DisappearingAdBanner';
import { TerritorialAdBanner } from './TerritorialAdBanner';
import MarketplaceOrderModal, { MarketplaceOrderTarget } from './MarketplaceOrderModal';
import { PioneerUser } from '@/types';

interface ProdottiMondoPageProps {
  externalSearchQuery?: string;
  externalCategory?: string;
  currentUser?: PioneerUser | null;
  onVerifyProduct?: (product: GlobalProduct) => void;
  onOpenMarketplace?: () => void;
  onLocateOnMap?: () => void;
}

const CATEGORIES = [
  { id: 'ALL', label: 'Tutti' },
  { id: 'tecnologia', label: 'Tech' },
  { id: 'bricolage', label: 'Attrezzi' },
  { id: 'mobilita', label: 'Mobilità' },
  { id: 'motori', label: 'Motori' },
  { id: 'moda', label: 'Moda' },
  { id: 'casa', label: 'Casa' },
];

export default function ProdottiMondoPage({
  externalSearchQuery = '',
  externalCategory = 'ALL',
  currentUser,
  onVerifyProduct,
  onOpenMarketplace,
  onLocateOnMap,
}: ProdottiMondoPageProps) {
  const [searchQuery, setSearchQuery] = useState(externalSearchQuery);
  const [selectedCategory, setSelectedCategory] = useState(externalCategory || 'ALL');
  const [selectedProduct, setSelectedProduct] = useState<GlobalProduct | null>(null);
  const [orderTarget, setOrderTarget] = useState<MarketplaceOrderTarget | null>(null);
  const [pendingExternalTarget, setPendingExternalTarget] = useState<{
    url: string;
    storeName: string;
  } | null>(null);

  React.useEffect(() => {
    if (typeof externalSearchQuery === 'string' && externalSearchQuery) {
      setSearchQuery(externalSearchQuery);
    }
  }, [externalSearchQuery]);

  React.useEffect(() => {
    if (typeof externalCategory === 'string' && externalCategory) {
      setSelectedCategory(externalCategory);
    }
  }, [externalCategory]);

  const walletConfig = useMemo(() => getPartnerWalletConfig(), []);

  const products = useMemo(() => {
    return searchGlobalProducts(searchQuery, selectedCategory);
  }, [searchQuery, selectedCategory]);

  return (
    <div className="w-full h-full min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y bg-zinc-950 text-white p-4 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-4 pb-20">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-white">
                Prodotti del Mondo
              </h2>
              <p className="text-[11px] text-zinc-400">
                Catalogo prodotti fisici verificabili con SKU/EAN/Part Number e pagamento diretto Pi (π)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onOpenMarketplace && (
              <button
                type="button"
                onClick={onOpenMarketplace}
                className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-bold text-zinc-200 flex items-center gap-1.5 cursor-pointer"
              >
                <ShoppingBag className="w-3.5 h-3.5 text-emerald-400" />
                <span>Marketplace P2P</span>
              </button>
            )}
            {onLocateOnMap && (
              <button
                type="button"
                onClick={onLocateOnMap}
                className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-bold text-sky-300 flex items-center gap-1.5 cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>Mappa 3D</span>
              </button>
            )}
          </div>
        </div>

        <TerritorialAdBanner />
        <DisappearingAdBanner placement="prodotti_mondo" />

        <div className="relative bg-zinc-900/80 border border-zinc-800 rounded-xl">
          <Search className="w-4 h-4 text-amber-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cerca prodotto, SKU, EAN o Part Number..."
            className="w-full pl-9 pr-9 py-2.5 bg-transparent text-xs sm:text-sm text-white placeholder-zinc-500 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
              aria-label="Pulisci ricerca"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {CATEGORIES.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 cursor-pointer border transition-colors ${
                  active
                    ? 'bg-amber-400 text-black border-amber-400'
                    : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-700'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {products.length === 0 ? (
          <div className="p-8 rounded-2xl bg-zinc-900/50 border border-zinc-800 text-center text-xs text-zinc-400">
            Nessun prodotto trovato su {GLOBAL_PHYSICAL_PRODUCTS.length} referenze globali.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {products.map((prod) => {
              const partnerUrl = toSafeExternalUrl(buildMonetizedProductUrl(prod, walletConfig));
              return (
                <div
                  key={prod.id}
                  className="bg-zinc-900/70 border border-zinc-800 rounded-2xl overflow-hidden flex flex-col justify-between"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedProduct(prod)}
                    className="h-44 w-full bg-zinc-900 overflow-hidden text-left block cursor-pointer"
                  >
                    <img
                      src={prod.imageUrl}
                      alt={prod.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                      loading="lazy"
                    />
                  </button>

                  <div className="p-3.5 space-y-2.5 flex-1 flex flex-col justify-between">
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-xs sm:text-sm font-black text-white line-clamp-1">
                          {prod.title}
                        </h3>
                        <span className="font-mono font-black text-xs text-[#00ff66] shrink-0">
                          {prod.formattedPrice}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400">
                        {prod.store} · {prod.condition}
                      </p>
                      <div className="text-[10px] font-mono text-zinc-400 flex flex-wrap gap-x-2 gap-y-0.5">
                        <span>SKU: {prod.sku}</span>
                        <span>EAN: {prod.ean}</span>
                      </div>
                      <p className="text-[10px] text-zinc-400 line-clamp-1">
                        {prod.shipping}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          setOrderTarget({
                            itemTitle: prod.title,
                            sellerUsername: prod.store,
                            itemPricePi: prod.pricePi,
                            defaultKmZeroPickup: false,
                            defaultShippingFeePi: 3.0,
                          })
                        }
                        className="flex-1 py-1.5 px-2.5 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-[11px] cursor-pointer"
                      >
                        Ordina in π
                      </button>

                      {onVerifyProduct && (
                        <button
                          type="button"
                          onClick={() => onVerifyProduct(prod)}
                          className="py-1.5 px-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-300 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                          title="Verifica codice e confronta prezzi su Track & Trick"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Track&amp;Trick</span>
                        </button>
                      )}

                      {partnerUrl && (
                        <a
                          href={partnerUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => {
                            e.preventDefault();
                            setPendingExternalTarget({
                              url: partnerUrl,
                              storeName: prod.store,
                            });
                          }}
                          className="p-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
                          aria-label={`Apri ${prod.store}`}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {selectedProduct && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="w-full max-w-lg rounded-2xl bg-zinc-950 border border-zinc-800 p-5 space-y-4 text-white shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-white">{selectedProduct.title}</h3>
                <p className="text-xs text-amber-300">{selectedProduct.categoryLabel}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                className="p-1.5 rounded-xl bg-zinc-900 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <img
              src={selectedProduct.imageUrl}
              alt={selectedProduct.title}
              referrerPolicy="no-referrer"
              className="w-full h-48 object-cover rounded-xl bg-zinc-900"
            />

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-xl bg-zinc-900">
                <span className="text-zinc-400 block text-[10px]">Prezzo Pi</span>
                <strong className="text-[#00ff66] font-mono">{selectedProduct.formattedPrice}</strong>
              </div>
              <div className="p-2.5 rounded-xl bg-zinc-900">
                <span className="text-zinc-400 block text-[10px]">Canale</span>
                <strong>{selectedProduct.store}</strong>
              </div>
              <div className="p-2.5 rounded-xl bg-zinc-900">
                <span className="text-zinc-400 block text-[10px]">SKU / Part Number</span>
                <strong className="font-mono text-[11px]">{selectedProduct.sku} · {selectedProduct.partNumber}</strong>
              </div>
              <div className="p-2.5 rounded-xl bg-zinc-900">
                <span className="text-zinc-400 block text-[10px]">EAN</span>
                <strong className="font-mono text-[11px]">{selectedProduct.ean}</strong>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {Object.entries(selectedProduct.specifications || {}).map(([k, v]) => (
                <div key={k} className="px-2.5 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-[11px]">
                  <span className="text-zinc-400">{k}: </span>
                  <strong className="text-white">{v}</strong>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  const target = selectedProduct;
                  setSelectedProduct(null);
                  setOrderTarget({
                    itemTitle: target.title,
                    sellerUsername: target.store,
                    itemPricePi: target.pricePi,
                    defaultKmZeroPickup: false,
                    defaultShippingFeePi: 3.0,
                  });
                }}
                className="flex-1 py-2.5 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-xs cursor-pointer"
              >
                Ordina con Pi Network (π)
              </button>
              {onVerifyProduct && (
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedProduct;
                    setSelectedProduct(null);
                    onVerifyProduct(target);
                  }}
                  className="py-2.5 px-3 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-300 font-black text-xs cursor-pointer"
                >
                  Verifica Track&amp;Trick
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {orderTarget && (
        <MarketplaceOrderModal
          isOpen={true}
          targetItem={orderTarget}
          currentUsername={currentUser?.username || 'pioneer_guest'}
          onClose={() => setOrderTarget(null)}
        />
      )}

      {pendingExternalTarget && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-zinc-950 border border-zinc-800 p-5 text-white space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-black text-white">Stai uscendo da HAVE2WANT PLUS</h3>
                <p className="text-[11px] text-amber-300 font-semibold">
                  Partner esterno: {pendingExternalTarget.storeName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingExternalTarget(null)}
                className="p-1.5 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed">
              Stai per aprire <strong className="text-white">{pendingExternalTarget.storeName}</strong> al di fuori
              dell&apos;app. L&apos;eventuale acquisto avviene alle condizioni dello store terzo.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingExternalTarget(null)}
                className="px-3 py-1.5 rounded-lg bg-zinc-900 text-zinc-200 text-xs font-bold cursor-pointer"
              >
                Annulla
              </button>
              <a
                href={toSafeExternalUrl(pendingExternalTarget.url) ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setPendingExternalTarget(null)}
                className="px-3.5 py-1.5 rounded-lg bg-[#00ff66] text-black text-xs font-black inline-flex items-center gap-1.5"
              >
                <span>Apri sito esterno</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
