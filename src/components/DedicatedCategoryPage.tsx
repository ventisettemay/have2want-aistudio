import React, { useState, useMemo } from 'react';
import {
  ArrowLeft,
  Search,
  Plus,
  MapPin,
  Coins,
  HeartHandshake,
  Sparkles,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { HaveWantListing, PioneerUser } from '../types';
import { REAL_CATEGORIES_MATRIX, getCategoryDefinition } from '../categories';

interface DedicatedCategoryPageProps {
  categoryKey: string;
  listings: HaveWantListing[];
  currentUser: PioneerUser;
  onBack: () => void;
  onSelectCategory: (key: string) => void;
  onTriggerHandshake: (listing: HaveWantListing) => void;
  onOpenCreateListing: (preselectedCategory?: string) => void;
  onOpenWeather?: () => void;
  onOpenCraftKnowledge?: () => void;
}

export const DedicatedCategoryPage: React.FC<DedicatedCategoryPageProps> = ({
  categoryKey,
  listings,
  onBack,
  onSelectCategory,
  onTriggerHandshake,
  onOpenCreateListing,
}) => {
  const [selectedSubcategory, setSelectedSubcategory] = useState<string>('ALL');
  const [selectedIntent, setSelectedIntent] = useState<'ALL' | 'VENDO' | 'BARATTO_SCAMBIO' | 'ACQUISTO_CERCO'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const categoryDef = useMemo(() => {
    return getCategoryDefinition(categoryKey) || REAL_CATEGORIES_MATRIX[0];
  }, [categoryKey]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    listings.forEach((item: any) => {
      const k = item.category || item.category_key;
      if (k) counts[k] = (counts[k] || 0) + 1;
    });
    return counts;
  }, [listings]);

  const categoryListings = useMemo(() => {
    return listings.filter((item: any) => {
      const itemCat = item.category || item.category_key;
      if (categoryKey === 'attrezzi_lavoro') {
        const isTool =
          itemCat === 'attrezzi_lavoro' ||
          (itemCat === 'casa_fai_da_te' &&
            (item.subcategory === 'attrezzi_lavoro_utensili' ||
              /trapan|attrezz|chiav|smerigliat|officin|saldat/i.test(item.title || '')));
        if (!isTool) return false;
      } else if (categoryKey === 'arredamento_casa') {
        const isFurniture =
          itemCat === 'arredamento_casa' ||
          (itemCat === 'casa_fai_da_te' &&
            item.subcategory === 'arredamento_mobili' &&
            !/trapan|attrezz|chiav|smerigliat/i.test(item.title || ''));
        if (!isFurniture) return false;
      } else if (categoryKey === 'alimentari_km0') {
        const isFood =
          itemCat === 'alimentari_km0' ||
          /pomodor|olio|frutta|ortaggi|formagg|farina|km0/i.test(item.title || '');
        if (!isFood) return false;
      } else {
        if (itemCat !== categoryKey) return false;
      }

      if (selectedSubcategory !== 'ALL' && item.subcategory !== selectedSubcategory) {
        return false;
      }

      if (selectedIntent !== 'ALL') {
        const itemIntent =
          item.intent ||
          (item.action_type === 'vendo'
            ? 'VENDO'
            : item.action_type === 'cerco'
              ? 'ACQUISTO_CERCO'
              : 'BARATTO_SCAMBIO');
        if (itemIntent !== selectedIntent) return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const text = `${item.title || ''} ${item.description || ''} ${item.city || ''} ${(item.tags || []).join(' ')}`.toLowerCase();
        if (!text.includes(q)) return false;
      }

      return true;
    });
  }, [listings, categoryKey, selectedSubcategory, selectedIntent, searchQuery]);

  return (
    <div className="w-full min-h-screen pt-14 bg-black text-white flex flex-col font-sans selection:bg-[#00ff66] selection:text-black">
      {/* Barra superiore */}
      <header className="bg-black/95 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-[#00ff66] hover:text-white text-xs font-black flex items-center gap-2 transition-all cursor-pointer border-0"
          >
            <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
            <span>Torna al Globo 3D</span>
          </button>

          <span className="text-xs sm:text-sm font-black text-white tracking-wide">
            {categoryDef.label}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onOpenCreateListing(categoryKey)}
          className="px-3.5 py-1.5 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-xs flex items-center gap-1.5 cursor-pointer border-0 shrink-0"
        >
          <Plus className="w-4 h-4 stroke-[3]" />
          <span>Pubblica</span>
        </button>
      </header>

      {/* Switch categorie senza cornici e senza RotatingCategoryBar */}
      <div className="px-4 sm:px-8 py-2 flex flex-wrap items-center gap-1.5 bg-zinc-950">
        {REAL_CATEGORIES_MATRIX.map((cat) => (
          <button
            key={cat.key}
            type="button"
            onClick={() => {
              onSelectCategory(cat.key);
              setSelectedSubcategory('ALL');
              setSelectedIntent('ALL');
              setSearchQuery('');
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer border-0 transition-colors ${
              cat.key === categoryKey
                ? 'bg-[#00ff66] text-black font-black'
                : 'bg-zinc-900 text-zinc-300 hover:text-white'
            }`}
          >
            {cat.label} ({categoryCounts[cat.key] || 0})
          </button>
        ))}
      </div>

      {/* Filtri & Ricerca */}
      <div className="bg-zinc-950 px-4 sm:px-8 py-3 space-y-2.5">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#00ff66] absolute left-3 top-1/2 -translate-y-1/2 stroke-[2.5]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Cerca in ${categoryDef.label}...`}
              className="w-full h-9 pl-9 pr-8 rounded-xl bg-zinc-900 text-white placeholder-zinc-400 text-xs sm:text-sm border-0 focus:outline-none focus:ring-1 focus:ring-[#00ff66]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', 'VENDO', 'BARATTO_SCAMBIO', 'ACQUISTO_CERCO'] as const).map((intent) => (
              <button
                key={intent}
                type="button"
                onClick={() => setSelectedIntent(intent)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border-0 ${
                  selectedIntent === intent
                    ? 'bg-[#00ff66] text-black font-black'
                    : 'bg-zinc-900 text-zinc-300 hover:text-white'
                }`}
              >
                {intent === 'ALL'
                  ? 'Tutti'
                  : intent === 'VENDO'
                    ? 'Vendo (π)'
                    : intent === 'BARATTO_SCAMBIO'
                      ? 'Scambio'
                      : 'Cerco'}
              </button>
            ))}
          </div>
        </div>

        {categoryDef.subcategories && categoryDef.subcategories.length > 0 && (
          <div className="max-w-7xl mx-auto flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedSubcategory('ALL')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer border-0 ${
                selectedSubcategory === 'ALL' ? 'bg-[#00ff66] text-black font-black' : 'bg-zinc-900 text-zinc-400'
              }`}
            >
              Tutti
            </button>
            {categoryDef.subcategories.map((sub) => (
              <button
                key={sub.key}
                type="button"
                onClick={() => setSelectedSubcategory(sub.key)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer border-0 ${
                  selectedSubcategory === sub.key ? 'bg-[#00ff66] text-black font-black' : 'bg-zinc-900 text-zinc-300'
                }`}
              >
                {sub.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Griglia 2 card per linea, zero cornici */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-8 py-5">
        {categoryListings.length === 0 ? (
          <div className="w-full py-12 px-4 rounded-2xl bg-zinc-950 border-0 text-center space-y-3 max-w-xl mx-auto">
            <h3 className="text-base font-black text-white">Nessun annuncio in {categoryDef.label}</h3>
            <button
              type="button"
              onClick={() => onOpenCreateListing(categoryKey)}
              className="px-4 py-2 rounded-xl bg-[#00ff66] text-black font-black text-xs inline-flex items-center gap-2 cursor-pointer border-0"
            >
              <Plus className="w-4 h-4" />
              <span>Pubblica il primo annuncio</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {categoryListings.map((item: any) => {
              const isVendo = item.intent === 'VENDO' || item.action_type === 'vendo';
              const isScambio =
                item.intent === 'BARATTO_SCAMBIO' ||
                item.action_type === 'baratto_scambio' ||
                item.action_type === 'baratto';
              const isExpanded = Boolean(expandedIds[item.id]);
              const isInternal = item.originType === 'REAL_P2P' || (!item.isExternal && item.originType !== 'EXTERNAL');
              const cardImage =
                item.image ||
                item.imageUrl ||
                categoryDef.subcategories?.find((s) => s.key === item.subcategory)?.realImage ||
                categoryDef.realImage;

              const skuCode = item.sku || `H2W-${String(item.id).slice(-6).toUpperCase()}`;
              const eanCode = item.ean || 'N/D';
              const partCode = item.partNumber || 'N/D';

              return (
                <div
                  key={item.id}
                  className="rounded-2xl bg-zinc-950 border-0 overflow-hidden flex flex-col justify-between"
                >
                  <button
                    type="button"
                    onClick={() => toggleExpand(item.id)}
                    className="relative h-32 sm:h-40 w-full overflow-hidden bg-zinc-900 cursor-pointer border-0 p-0 text-left group"
                  >
                    <img
                      src={cardImage}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      loading="lazy"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/25 pointer-events-none" />
                    <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-bold text-[#00ff66] flex items-center gap-0.5">
                      {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                      <span>Dettagli</span>
                    </span>
                  </button>

                  <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                    <div className="space-y-1">
                      <h3 className="text-xs sm:text-sm font-black text-white line-clamp-1">{item.title}</h3>
                      <div className="flex items-center justify-between gap-1 text-xs">
                        <span className="font-mono font-black text-[#00ff66]">
                          {item.piPrice !== undefined && item.piPrice > 0
                            ? `${item.piPrice} π`
                            : isScambio
                              ? 'Baratto'
                              : 'In π'}
                        </span>
                        <span className="text-[10px] font-bold text-amber-300 flex items-center gap-1">
                          {isVendo ? <Coins className="w-3 h-3" /> : isScambio ? <HeartHandshake className="w-3 h-3" /> : <Sparkles className="w-3 h-3" />}
                          {isVendo ? 'VENDO' : isScambio ? 'SCAMBIO' : 'CERCO'}
                        </span>
                      </div>
                      <div className="text-[10px] text-zinc-400 truncate">
                        Canale: {isInternal ? 'H2W Diretto' : item.sourceMarketplace || 'Esterno'}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onTriggerHandshake(item)}
                      className="w-full py-2 px-2.5 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer border-0"
                    >
                      <HeartHandshake className="w-3.5 h-3.5" />
                      <span>Accordo</span>
                    </button>

                    {isExpanded && (
                      <div className="pt-2 space-y-1.5 text-[10px] bg-black/50 rounded-xl p-2.5">
                        {item.description && <p className="text-zinc-300 leading-snug">{item.description}</p>}
                        <div className="flex items-center gap-1 text-emerald-400 font-mono">
                          <MapPin className="w-3 h-3" />
                          <span>{item.city || item.locationArea || 'Territorio'}</span>
                        </div>
                        <div className="font-mono text-zinc-400 space-y-0.5">
                          <div>SKU: <span className="text-zinc-200">{skuCode}</span></div>
                          <div>EAN: <span className="text-zinc-200">{eanCode}</span></div>
                          <div>Part Number: <span className="text-zinc-200">{partCode}</span></div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
};
