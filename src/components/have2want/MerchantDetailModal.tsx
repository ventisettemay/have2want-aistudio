import React, { useMemo, useState } from 'react';
import {
  Store,
  X,
  MapPin,
  Clock,
  Phone,
  Globe,
  Mic,
  Sparkles,
  Megaphone,
  Coins,
  Navigation,
  ChevronLeft,
  Plus,
} from 'lucide-react';
import { toast } from 'sonner';
import { classifyMerchantPin, MerchantPinCategory } from '@/lib/merchantPinClassifier';
import { executePiSdkPayment } from '@/lib/piSdkService';
import { findCountryByNameOrCode } from '@/lib/worldAtlas';
import { isSafeCoordinates } from '@/lib/invertedTNavigation';
import VideoBannerAndPin from './VideoBannerAndPin';
import { DisappearingAdBanner, useCommandAdPair } from './DisappearingAdBanner';

export interface MerchantBusinessItem {
  id: string;
  name: string;
  category?: string;
  categoryLabel?: string;
  badge?: string;
  city?: string;
  region?: string;
  lat: number;
  lng: number;
  rating?: number;
  reviewCount?: number;
  description?: string;
  promo?: string;
  adHeadline?: string;
  piAccepted?: boolean;
  fiatAccepted?: boolean;
  hasAd?: boolean;
  isAd?: boolean;
  flyerUrl?: string;
  videoAdUrl?: string;
  creatorVideoUrl?: string;
  phone?: string;
  website?: string;
  hours?: string;
  voiceIntro?: string;
  createdInApp?: boolean;
  approvedH2W?: boolean;
}

interface MerchantDetailModalProps {
  isOpen: boolean;
  onClose?: () => void;
  businesses: MerchantBusinessItem[];
  selectedBusiness: MerchantBusinessItem | null;
  onSelectBusiness: (biz: MerchantBusinessItem | null) => void;
  onSaveBusiness?: (biz: MerchantBusinessItem) => void;
  defaultCoords?: { lat: number; lng: number } | null;
  defaultCity?: string;
  onOpenVoiceChat?: (biz: MerchantBusinessItem) => void;
  onFlyToBusiness?: (biz: MerchantBusinessItem) => void;
  onNavigateToBusiness?: (biz: MerchantBusinessItem) => void;
  onOpenPromoteModal?: () => void;
  embedded?: boolean;
}

type CategoryFilter = 'ALL' | MerchantPinCategory;
type MerchantViewMode = 'EXPLORE' | 'MANAGE';

export default function MerchantDetailModal({
  isOpen,
  onClose,
  businesses = [],
  selectedBusiness,
  onSelectBusiness,
  onSaveBusiness,
  defaultCoords = null,
  defaultCity = '',
  onOpenVoiceChat,
  onFlyToBusiness,
  onNavigateToBusiness,
  onOpenPromoteModal,
  embedded = false,
}: MerchantDetailModalProps) {
  const [viewMode, setViewMode] = useState<MerchantViewMode>('EXPLORE');
  const [filterCategory, setFilterCategory] = useState<CategoryFilter>('ALL');
  const [piAmount, setPiAmount] = useState<string>('0.5');
  const [isPayingPi, setIsPayingPi] = useState(false);

  // Modulo Gestione Attività Locale (presenza esercente, distinta da Pubblicità)
  const [bizName, setBizName] = useState('');
  const [bizCategory, setBizCategory] = useState('artigianato');
  const [bizCity, setBizCity] = useState(defaultCity || '');
  const [bizRegion, setBizRegion] = useState('');
  const [bizDescription, setBizDescription] = useState('');
  const [bizPromo, setBizPromo] = useState('');
  const [bizHours, setBizHours] = useState('Lun-Sab: 09:00 - 19:30');
  const [bizPhone, setBizPhone] = useState('');
  const [bizImageUrl, setBizImageUrl] = useState('');
  const [bizPiAccepted, setBizPiAccepted] = useState(true);

  const {
    activeAd: commandAd,
    triggerLoadAd,
    triggerPublishAd,
    clearAd,
  } = useCommandAdPair('Gestione Vetrina PIN H2W');

  const enrichedBusinesses = useMemo(
    () =>
      businesses.map((biz) => ({
        biz,
        visual: classifyMerchantPin(biz),
      })),
    [businesses]
  );

  const filteredList = useMemo(() => {
    if (filterCategory === 'ALL') return enrichedBusinesses;
    return enrichedBusinesses.filter((entry) => entry.visual.type === filterCategory);
  }, [enrichedBusinesses, filterCategory]);

  const counts = useMemo(() => {
    const c = { ALL: enrichedBusinesses.length, PI_ACCEPTED: 0, AD_ONLY: 0, DOUBLE_RING: 0 };
    enrichedBusinesses.forEach((entry) => {
      c[entry.visual.type]++;
    });
    return c;
  }, [enrichedBusinesses]);

  if (!isOpen && !embedded) return null;

  const handlePayWithPi = async (biz: MerchantBusinessItem) => {
    const parsedAmount = Number(piAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      toast.error('Inserisci un importo in Pi valido.');
      return;
    }

    setIsPayingPi(true);
    try {
      const payment = await executePiSdkPayment({
        amount: parsedAmount,
        memo: `Pagamento Pi presso ${biz.name} (${biz.city || 'Territorio'})`,
        metadata: { merchantId: biz.id, merchantName: biz.name },
      });

      if (payment.success) {
        toast.success(`Pagamento di ${parsedAmount} π completato!`, {
          description: `Ricevuta: ${payment.txId || 'Pi Network Verificato'}`,
        });
      } else {
        toast.error(payment.error || 'Pagamento Pi annullato o non disponibile.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Errore durante il pagamento Pi Network.');
    } finally {
      setIsPayingPi(false);
    }
  };

  const handleCreateMerchantCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bizName.trim() || !bizDescription.trim()) {
      toast.error('Inserisci almeno il nome dell’attività e la descrizione.');
      return;
    }

    const cityLookup = findCountryByNameOrCode(bizCity.trim() || defaultCity);
    const resolvedLat = isSafeCoordinates(defaultCoords?.lat, defaultCoords?.lng)
      ? defaultCoords!.lat
      : cityLookup?.lat ?? Number.NaN;
    const resolvedLng = isSafeCoordinates(defaultCoords?.lat, defaultCoords?.lng)
      ? defaultCoords!.lng
      : cityLookup?.lng ?? Number.NaN;

    if (!isSafeCoordinates(resolvedLat, resolvedLng)) {
      toast.error('Seleziona prima un territorio sul Globo o inserisci una città valida.');
      return;
    }

    const categoryLabels: Record<string, string> = {
      artigianato: 'Artigianato & Bottega',
      ristorazione: 'Ristorazione & Alimentari',
      ospitalita: 'Ospitalità & B&B',
      tecnologia: 'Tecnologia & Riparazioni',
      servizi: 'Servizi Professionali',
    };

    const newMerchant: MerchantBusinessItem = {
      id: `merchant_${Date.now()}`,
      name: bizName.trim(),
      category: bizCategory,
      categoryLabel: categoryLabels[bizCategory] || 'Attività Locale',
      badge: bizPiAccepted ? 'Pi Merchant' : 'Vetrina Locale',
      city: bizCity.trim() || defaultCity || 'Territorio',
      region: bizRegion.trim() || undefined,
      lat: resolvedLat,
      lng: resolvedLng,
      rating: 5.0,
      reviewCount: 0,
      description: bizDescription.trim(),
      promo: bizPromo.trim() || undefined,
      piAccepted: bizPiAccepted,
      hasAd: false,
      isAd: false,
      flyerUrl: bizImageUrl.trim() || undefined,
      hours: bizHours.trim() || 'Lun-Sab: 09:00 - 19:30',
      phone: bizPhone.trim() || undefined,
      voiceIntro: `Ciao! Benvenuto da ${bizName.trim()}.`,
      createdInApp: true,
      approvedH2W: true,
    };

    if (onSaveBusiness) {
      onSaveBusiness(newMerchant);
    }
    triggerPublishAd();
    onSelectBusiness(newMerchant);
    setViewMode('EXPLORE');
    setBizName('');
    setBizDescription('');
    setBizPromo('');
    setBizImageUrl('');
    toast.success(`Scheda attività "${newMerchant.name}" pubblicata in Vetrina PIN.`);
  };

  // VISTA 1: DETTAGLIO SINGOLO COMMERCIANTE
  if (selectedBusiness) {
    const visual = classifyMerchantPin(selectedBusiness);
    const activeVideoUrl = selectedBusiness.videoAdUrl || selectedBusiness.creatorVideoUrl;

    return (
      <div
        className={
          embedded
            ? 'w-full h-full flex items-start justify-center p-2 sm:p-5 bg-black overflow-y-auto'
            : 'fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-md animate-in fade-in duration-200'
        }
      >
        <div
          className={
            embedded
              ? 'relative w-full max-w-3xl bg-zinc-950 border border-zinc-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col text-white'
              : 'relative w-full max-w-2xl bg-zinc-950 border border-zinc-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] text-white'
          }
        >
          <div className="px-5 py-4 border-b border-zinc-800 flex items-start justify-between gap-3 bg-zinc-900/70">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center text-2xl shrink-0 border-2"
                style={{
                  borderColor: visual.outerRingColor,
                  backgroundColor: 'rgba(0,0,0,0.65)',
                }}
              >
                {visual.icon}
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-amber-300 tabular-nums">
                  {visual.badgeLabel} · {(selectedBusiness.rating ?? 4.9).toFixed(1)} ★
                </div>
                <h2 className="text-lg font-black text-white break-words">{selectedBusiness.name}</h2>
                <p className="text-xs text-zinc-400">
                  {selectedBusiness.categoryLabel || selectedBusiness.category || 'Attività Locale'}
                </p>
              </div>
            </div>
            {!embedded && onClose && (
              <button
                onClick={onClose}
                className="min-h-[40px] min-w-[40px] p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-700 cursor-pointer shrink-0 flex items-center justify-center"
                title="Chiudi scheda"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs pb-24">
            {(activeVideoUrl || selectedBusiness.flyerUrl) && (
              <VideoBannerAndPin
                mode="BANNER"
                adId={`merchant_${selectedBusiness.id}`}
                title={selectedBusiness.adHeadline || selectedBusiness.promo || selectedBusiness.name}
                subtitle={selectedBusiness.city ? `${selectedBusiness.city} · Vetrina Attività` : 'Vetrina Locale'}
                videoUrl={activeVideoUrl}
                posterUrl={selectedBusiness.flyerUrl}
                badgeText={visual.badgeLabel}
              />
            )}

            <p className="text-zinc-200 leading-relaxed text-sm">
              {selectedBusiness.description || visual.description}
            </p>

            {(selectedBusiness.adHeadline || selectedBusiness.promo) && (
              <div className="py-3 border-y border-zinc-800 space-y-1">
                <div className="flex items-center gap-1.5 text-amber-300 font-black uppercase tracking-wider text-[11px]">
                  <Megaphone className="w-4 h-4" />
                  <span>Offerta in Vetrina</span>
                </div>
                <p className="text-sm font-bold text-white">
                  {selectedBusiness.adHeadline || selectedBusiness.promo}
                </p>
              </div>
            )}

            {visual.hasPi ? (
              <div className="p-4 rounded-2xl bg-purple-950/30 border border-purple-500/40 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Coins className="w-4 h-4 text-purple-300" />
                    <span className="font-black text-purple-200 uppercase tracking-wider text-[11px]">
                      Paga in Pi Network (π)
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.1"
                    min="0.01"
                    value={piAmount}
                    onChange={(e) => setPiAmount(e.target.value)}
                    className="w-28 px-3 py-2 rounded-xl bg-black border border-purple-500/40 text-white font-mono font-bold tabular-nums focus:outline-none focus:border-amber-400"
                    aria-label="Importo in Pi"
                  />
                  <button
                    onClick={() => handlePayWithPi(selectedBusiness)}
                    disabled={isPayingPi}
                    className="flex-1 min-h-[40px] py-2.5 px-4 rounded-xl bg-gradient-to-r from-purple-600 to-amber-500 hover:from-purple-500 hover:to-amber-400 text-white font-black text-xs cursor-pointer transition-all active:scale-95 disabled:opacity-50"
                  >
                    {isPayingPi ? 'Connessione Pi Wallet...' : `Paga ${piAmount} π in Negozio`}
                  </button>
                </div>
              </div>
            ) : (
              <div className="py-2.5 border-y border-zinc-800 text-amber-200 font-semibold">
                Vetrina commerciale locale · regolamento diretto in sede.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="flex items-center gap-2.5 py-2 border-b border-zinc-800/80">
                <MapPin className="w-4 h-4 text-[#00ff66] shrink-0" />
                <div>
                  <span className="text-[10px] text-zinc-400 block uppercase font-bold">Territorio</span>
                  <span className="text-zinc-100 font-semibold">
                    {selectedBusiness.city || 'Locale'}
                    {selectedBusiness.region ? ` (${selectedBusiness.region})` : ''}
                  </span>
                </div>
              </div>
              <div className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center gap-2.5">
                <Clock className="w-4 h-4 text-sky-400 shrink-0" />
                <div className="min-w-0">
                  <span className="text-[10px] text-zinc-400 block uppercase font-bold">Orari</span>
                  <span className="text-zinc-100 font-semibold block break-words">
                    {selectedBusiness.hours || 'Lun-Sab: 09:00 - 19:30'}
                  </span>
                </div>
              </div>
              {selectedBusiness.phone && (
                <div className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center gap-2.5">
                  <Phone className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <span className="text-[10px] text-zinc-400 block uppercase font-bold">Contatto</span>
                    <span className="text-zinc-100 font-mono font-semibold block break-all">
                      {selectedBusiness.phone}
                    </span>
                  </div>
                </div>
              )}
              {selectedBusiness.website && (
                <div className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center gap-2.5">
                  <Globe className="w-4 h-4 text-purple-400 shrink-0" />
                  <div className="min-w-0">
                    <span className="text-[10px] text-zinc-400 block uppercase font-bold">Sito Web</span>
                    <span className="text-zinc-100 font-semibold block break-all">
                      {selectedBusiness.website}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="px-6 py-4 bg-black border-t border-zinc-900 flex flex-wrap items-center justify-between gap-2">
            <button
              onClick={() => onSelectBusiness(null)}
              className="px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Tutti i Commercianti</span>
            </button>

            <div className="flex items-center gap-2 flex-wrap">
              {onNavigateToBusiness && (
                <button
                  onClick={() => {
                    onNavigateToBusiness(selectedBusiness);
                    if (!embedded && onClose) onClose();
                  }}
                  className="px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-lg shadow-sky-500/20"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>Avvia Navigazione</span>
                </button>
              )}
              {onFlyToBusiness && (
                <button
                  onClick={() => {
                    onFlyToBusiness(selectedBusiness);
                    if (!embedded && onClose) onClose();
                  }}
                  className="px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-[#00ff66] border border-[#00ff66]/40 text-xs font-black flex items-center gap-1.5 cursor-pointer"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>Vai in Urbano 3D</span>
                </button>
              )}
              {onOpenVoiceChat && (
                <button
                  onClick={() => {
                    if (!embedded && onClose) onClose();
                    onOpenVoiceChat(selectedBusiness);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] text-black text-xs font-black flex items-center gap-1.5 cursor-pointer"
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>Chat Vocale</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // VISTA 2: VETRINE SUL TERRITORIO + GESTIONE PRESENZA ESERCENTE
  return (
    <div
      className={
        embedded
          ? 'w-full h-full flex items-start justify-center p-2 sm:p-5 bg-black overflow-y-auto'
          : 'fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200'
      }
    >
      <div
        className={
          embedded
            ? 'relative w-full max-w-4xl bg-zinc-950 border border-amber-500/40 rounded-3xl shadow-2xl overflow-hidden flex flex-col text-white'
            : 'relative w-full max-w-3xl bg-zinc-950 border border-amber-500/40 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] text-white'
        }
      >
        {/* Header Vetrina PIN */}
        <div className="px-5 sm:px-6 py-4 bg-gradient-to-r from-amber-500/15 via-purple-900/20 to-black border-b border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-400/50 flex items-center justify-center text-amber-300 shrink-0">
              <Store className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-white">
                Vetrina Commercianti &amp; Presenza PIN
              </h2>
              <p className="text-xs text-zinc-400">
                Botteghe locali, offerte territoriali e pagamenti in Pi
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onOpenPromoteModal && (
              <button
                type="button"
                onClick={() => {
                  if (!embedded && onClose) onClose();
                  onOpenPromoteModal();
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 text-amber-200 border border-amber-400/40 text-xs font-black flex items-center gap-1.5 cursor-pointer"
              >
                <Megaphone className="w-3.5 h-3.5" />
                <span>Campagne su Pubblicità →</span>
              </button>
            )}
            {!embedded && onClose && (
              <button
                onClick={onClose}
                className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white border border-zinc-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Selettore Vista: Esplora Vetrine | Gestisci La Tua Attività */}
        <div className="px-5 sm:px-6 py-2.5 border-b border-zinc-900 bg-zinc-950 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode('EXPLORE')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-black cursor-pointer border transition-colors ${
                viewMode === 'EXPLORE'
                  ? 'bg-white text-black border-white'
                  : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:text-white'
              }`}
            >
              Esplora Vetrine ({counts.ALL})
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('MANAGE');
                triggerLoadAd();
              }}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-black cursor-pointer border flex items-center gap-1.5 transition-colors ${
                viewMode === 'MANAGE'
                  ? 'bg-[#00ff66] text-black border-[#00ff66]'
                  : 'bg-zinc-900 text-emerald-300 border-emerald-500/40 hover:bg-emerald-950/40'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Gestisci Attività</span>
            </button>
          </div>
        </div>

        {commandAd && (
          <div className="px-5 sm:px-6 pt-2">
            <DisappearingAdBanner ad={commandAd} onDismiss={clearAd} variant="inline" />
          </div>
        )}

        {viewMode === 'MANAGE' ? (
          <form onSubmit={handleCreateMerchantCard} className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-3 text-xs pb-24">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="text-sm font-black text-white">
                Registra o Aggiorna la tua Vetrina Locale sul Globo
              </h3>
              {onOpenPromoteModal && (
                <button
                  type="button"
                  onClick={() => {
                    if (!embedded && onClose) onClose();
                    onOpenPromoteModal();
                  }}
                  className="text-[11px] font-bold text-amber-300 hover:underline cursor-pointer"
                >
                  Vuoi un banner a pagamento? Apri Pubblicità →
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={bizName}
                onChange={(e) => setBizName(e.target.value)}
                placeholder="Nome Bottega / Attività *"
                required
                className="px-3 py-2.5 rounded-xl bg-black border border-zinc-700 text-white focus:outline-none focus:border-[#00ff66]"
              />
              <select
                value={bizCategory}
                onChange={(e) => setBizCategory(e.target.value)}
                className="px-3 py-2.5 rounded-xl bg-black border border-zinc-700 text-white focus:outline-none focus:border-[#00ff66]"
              >
                <option value="artigianato">Artigianato &amp; Bottega</option>
                <option value="ristorazione">Ristorazione &amp; Alimentari</option>
                <option value="ospitalita">Ospitalità &amp; B&amp;B</option>
                <option value="tecnologia">Tecnologia &amp; Riparazioni</option>
                <option value="servizi">Servizi Professionali</option>
              </select>
              <input
                type="text"
                value={bizCity}
                onChange={(e) => setBizCity(e.target.value)}
                placeholder="Città o Territorio *"
                className="px-3 py-2.5 rounded-xl bg-black border border-zinc-700 text-white focus:outline-none focus:border-[#00ff66]"
              />
              <input
                type="text"
                value={bizRegion}
                onChange={(e) => setBizRegion(e.target.value)}
                placeholder="Provincia / Regione (opzionale)"
                className="px-3 py-2.5 rounded-xl bg-black border border-zinc-700 text-white focus:outline-none focus:border-[#00ff66]"
              />
            </div>

            <textarea
              value={bizDescription}
              onChange={(e) => setBizDescription(e.target.value)}
              placeholder="Prodotti, servizi e specialità della tua attività *"
              rows={2}
              required
              className="w-full px-3 py-2.5 rounded-xl bg-black border border-zinc-700 text-white focus:outline-none focus:border-[#00ff66]"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={bizPromo}
                onChange={(e) => setBizPromo(e.target.value)}
                placeholder="Offerta / Sconto riservato in vetrina"
                className="px-3 py-2.5 rounded-xl bg-black border border-zinc-700 text-white focus:outline-none focus:border-[#00ff66]"
              />
              <input
                type="text"
                value={bizHours}
                onChange={(e) => setBizHours(e.target.value)}
                placeholder="Orari di apertura"
                className="px-3 py-2.5 rounded-xl bg-black border border-zinc-700 text-white focus:outline-none focus:border-[#00ff66]"
              />
              <input
                type="text"
                value={bizPhone}
                onChange={(e) => setBizPhone(e.target.value)}
                placeholder="Telefono / Contatto"
                className="px-3 py-2.5 rounded-xl bg-black border border-zinc-700 text-white focus:outline-none focus:border-[#00ff66]"
              />
              <input
                type="url"
                value={bizImageUrl}
                onChange={(e) => setBizImageUrl(e.target.value)}
                placeholder="URL immagine vetrina (opzionale)"
                className="px-3 py-2.5 rounded-xl bg-black border border-zinc-700 text-white focus:outline-none focus:border-[#00ff66]"
              />
            </div>

            <label className="flex items-center justify-between p-3 rounded-xl bg-zinc-900 border border-zinc-800 cursor-pointer">
              <span className="font-bold text-zinc-200">Accetta pagamenti diretti in Pi Network (π)</span>
              <input
                type="checkbox"
                checked={bizPiAccepted}
                onChange={(e) => setBizPiAccepted(e.target.checked)}
                className="w-4 h-4 accent-[#00ff66]"
              />
            </label>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setViewMode('EXPLORE')}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-zinc-900 text-zinc-300 font-bold cursor-pointer border border-zinc-800"
              >
                Annulla
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-5 py-2 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] text-black font-black cursor-pointer"
              >
                Pubblica Scheda Attività
              </button>
            </div>
          </form>
        ) : (
          <>
            {/* Filtri Categoria Pin */}
            <div className="px-5 sm:px-6 py-2.5 border-b border-zinc-900 flex flex-wrap items-center gap-2 bg-black/50">
              <button
                onClick={() => setFilterCategory('ALL')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border transition-colors ${
                  filterCategory === 'ALL'
                    ? 'bg-white text-black border-white'
                    : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-600'
                }`}
              >
                Tutti ({counts.ALL})
              </button>
              <button
                onClick={() => setFilterCategory('DOUBLE_RING')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border transition-colors flex items-center gap-1.5 ${
                  filterCategory === 'DOUBLE_RING'
                    ? 'bg-gradient-to-r from-amber-400 to-purple-500 text-black border-amber-300 font-black'
                    : 'bg-zinc-900 text-amber-300 border-amber-500/40 hover:bg-amber-950/40'
                }`}
              >
                <span>👑</span>
                <span>Pi + Promo ({counts.DOUBLE_RING})</span>
              </button>
              <button
                onClick={() => setFilterCategory('PI_ACCEPTED')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border transition-colors flex items-center gap-1.5 ${
                  filterCategory === 'PI_ACCEPTED'
                    ? 'bg-purple-500 text-white border-purple-300 font-black'
                    : 'bg-zinc-900 text-purple-300 border-purple-500/40 hover:bg-purple-950/40'
                }`}
              >
                <span>🪙</span>
                <span>Accetta Pi ({counts.PI_ACCEPTED})</span>
              </button>
              <button
                onClick={() => setFilterCategory('AD_ONLY')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border transition-colors flex items-center gap-1.5 ${
                  filterCategory === 'AD_ONLY'
                    ? 'bg-amber-400 text-black border-amber-300 font-black'
                    : 'bg-zinc-900 text-amber-300 border-amber-500/40 hover:bg-amber-950/40'
                }`}
              >
                <span>📢</span>
                <span>Vetrina Oro ({counts.AD_ONLY})</span>
              </button>
            </div>

            {/* Griglia Fotografica Stile Vinted Vetrine: Foto protagonista + 1 riga (Nome · Città) */}
            <div className="flex-1 overflow-y-auto p-5 sm:p-6 grid grid-cols-2 sm:grid-cols-3 gap-3.5 pb-24">
              {filteredList.map(({ biz, visual }) => {
                const thumbSrc =
                  biz.flyerUrl ||
                  'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?w=600&auto=format&fit=crop&q=80';
                return (
                  <button
                    key={biz.id}
                    type="button"
                    onClick={() => onSelectBusiness(biz)}
                    className="group text-left rounded-2xl overflow-hidden bg-black hover:opacity-95 transition-all cursor-pointer flex flex-col"
                  >
                    <div className="relative aspect-[4/5] w-full rounded-2xl overflow-hidden bg-zinc-900">
                      <img
                        src={thumbSrc}
                        alt={biz.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        loading="lazy"
                      />
                    </div>
                    <div className="px-1 pt-2 pb-1 flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-white truncate">{biz.name}</span>
                      <span className="font-mono text-amber-300 shrink-0">
                        {biz.city || (visual.hasPi ? 'π' : 'Locale')}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

