import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  Copy,
  Share2,
  QrCode,
  ExternalLink,
  Award,
  Lock,
  Download,
} from 'lucide-react';
import { toast } from 'sonner';
import { classifyMerchantPin, computeMerchantTransparency, MerchantPinCategory } from '@/lib/merchantPinClassifier';
import { executePiSdkPayment } from '@/lib/piSdkService';
import { computeSellerReputation } from '@/lib/verifiedReviewsService';
import {
  buildMerchantPublicUrls,
  copyPublicShopLink,
  getMerchantActivityLabel,
  getShopPublicAccessState,
  sharePublicShopPage,
} from '@/lib/merchantPublicSyncService';
import VideoBannerAndPin from './VideoBannerAndPin';
import PageHeader from './PageHeader';
import ShowcaseAutoBar, { type ShowcaseAutoBarItem } from './ShowcaseAutoBar';
import VerifiedReviewModal from './VerifiedReviewModal';
import DisappearingAdBanner from './DisappearingAdBanner';
import BusinessSponsorModal from './BusinessSponsorModal';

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
  activityType?: string;
  itineraryNote?: string;
  isAvailableToday?: boolean;
  ownerUid?: string;
  exclusiveCategoryFounder?: boolean;
  exclusiveCategory?: string;
  exclusiveDiscountPercent?: number;
  trialDays?: number;
  trialStartedAt?: string;
  trialEndsAt?: string;
  publicPageDisabled?: boolean;
  countryCode?: string;
}

interface MerchantDetailModalProps {
  isOpen: boolean;
  onClose?: () => void;
  businesses: MerchantBusinessItem[];
  selectedBusiness: MerchantBusinessItem | null;
  onSelectBusiness: (biz: MerchantBusinessItem | null) => void;
  onOpenVoiceChat?: (biz: MerchantBusinessItem) => void;
  onFlyToBusiness?: (biz: MerchantBusinessItem) => void;
  onNavigateToBusiness?: (biz: MerchantBusinessItem) => void;
  onOpenPromoteModal?: () => void;
  embedded?: boolean;
  countryCode?: string;
}

type CategoryFilter = 'ALL' | MerchantPinCategory;

export default function MerchantDetailModal({
  isOpen,
  onClose,
  businesses = [],
  selectedBusiness,
  onSelectBusiness,
  onOpenVoiceChat,
  onFlyToBusiness,
  onNavigateToBusiness,
  onOpenPromoteModal,
  embedded = false,
  countryCode = 'GLOBAL',
}: MerchantDetailModalProps) {
  const [filterCategory, setFilterCategory] = useState<CategoryFilter>('ALL');
  const [barVisible, setBarVisible] = useState(true);
  const lastScrollTopRef = useRef(0);
  const [piAmount, setPiAmount] = useState<string>('0.5');
  const [isPayingPi, setIsPayingPi] = useState(false);
  const [showReviewsModal, setShowReviewsModal] = useState(false);
  const [showSponsorModal, setShowSponsorModal] = useState(false);
  const [showPublicQr, setShowPublicQr] = useState(false);
  const [qrSvgMarkup, setQrSvgMarkup] = useState<string | null>(null);
  const [qrLoadState, setQrLoadState] = useState<'idle' | 'loading' | 'ready' | 'missing'>('idle');

  useEffect(() => {
    setShowPublicQr(false);
    setQrSvgMarkup(null);
    setQrLoadState('idle');
  }, [selectedBusiness?.id]);

  useEffect(() => {
    if (!showPublicQr || !selectedBusiness?.id) return;
    let cancelled = false;
    const { qrSvgPath } = buildMerchantPublicUrls(selectedBusiness.id);
    setQrLoadState('loading');
    fetch(qrSvgPath, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return null;
        return res.text();
      })
      .then((svgText) => {
        if (cancelled) return;
        if (svgText && svgText.includes('<svg')) {
          setQrSvgMarkup(svgText);
          setQrLoadState('ready');
        } else {
          setQrSvgMarkup(null);
          setQrLoadState('missing');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setQrSvgMarkup(null);
          setQrLoadState('missing');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [showPublicQr, selectedBusiness?.id]);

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

  // VISTA 1: DETTAGLIO SINGOLO COMMERCIANTE
  if (selectedBusiness) {
    const visual = classifyMerchantPin(selectedBusiness);
    const transparency = computeMerchantTransparency(selectedBusiness);
    const activeVideoUrl = selectedBusiness.videoAdUrl || selectedBusiness.creatorVideoUrl;

    return (
      <div
        className={
          embedded
            ? 'w-full h-full flex flex-col items-center p-2 sm:p-5 bg-black overflow-hidden'
            : 'fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-md animate-in fade-in duration-200'
        }
      >
        <div
          className={
            embedded
              ? 'relative w-full max-w-3xl flex-1 min-h-0 bg-black border-0 overflow-hidden flex flex-col text-white'
              : 'relative w-full max-w-2xl bg-zinc-950 border-0 rounded-2xl overflow-hidden flex flex-col max-h-[92vh] text-white'
          }
        >
          <div className="px-4 py-2.5 border-b border-zinc-900 flex items-center justify-between gap-2 bg-black shrink-0">
            <PageHeader icon={<Store className="w-4 h-4" />} title="Vetrina Annunci" className="p-0" />
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (onOpenPromoteModal) {
                    onOpenPromoteModal();
                  } else {
                    setShowSponsorModal(true);
                  }
                }}
                className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-xs font-black flex items-center gap-1 cursor-pointer whitespace-nowrap"
                title="Promuovi o ripubblica attività con BusinessSponsorModal"
              >
                <Megaphone className="w-3.5 h-3.5" />
                <span>Promuovi / Ripubblica</span>
              </button>
              {!embedded && onClose && (
                <button
                  onClick={onClose}
                  className="min-h-[36px] min-w-[36px] bg-transparent border-0 text-zinc-300 hover:text-white cursor-pointer shrink-0 flex items-center justify-center"
                  title="Chiudi scheda"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="px-5 py-4 border-b border-zinc-900 flex items-start justify-between gap-3 bg-black shrink-0">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-12 h-12 rounded-xl bg-zinc-950 flex items-center justify-center text-2xl shrink-0">
                {visual.icon}
              </div>
              <div className="min-w-0">
                {(() => {
                  const rep = computeSellerReputation(selectedBusiness.id || selectedBusiness.name);
                  const ratingLabel =
                    rep.averageStars !== null
                      ? `${rep.averageStars.toFixed(1)} ★ (${rep.totalReviews} verific.)`
                      : 'Nessuna recensione verificata';
                  return (
                    <div className="flex items-center gap-2 flex-wrap text-[11px] font-bold text-amber-300">
                      <span>{visual.badgeLabel} · {ratingLabel}</span>
                      <button
                        type="button"
                        onClick={() => setShowReviewsModal(true)}
                        className="text-zinc-300 hover:text-white hover:underline text-[10px] cursor-pointer"
                      >
                        Storico recensioni
                      </button>
                    </div>
                  );
                })()}
                <h2 className="text-lg font-black text-white break-words">{selectedBusiness.name}</h2>
                <p className="text-xs text-zinc-400">
                  {selectedBusiness.categoryLabel || selectedBusiness.category || 'Attività Locale'}
                </p>
                {selectedBusiness.exclusiveCategoryFounder && (() => {
                  const access = getShopPublicAccessState(selectedBusiness);
                  return (
                    <div className="mt-1 inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-amber-950/70 border border-amber-500/50 text-amber-200 text-[10px] font-black">
                      <Award className="w-3 h-3 text-amber-300" />
                      <span>
                        Esclusiva #1 · Premio Fiducia -{selectedBusiness.exclusiveDiscountPercent || 50}% ·{' '}
                        {access.reason === 'trial_expired'
                          ? 'Prova 30gg scaduta'
                          : access.remainingDays !== null
                            ? `Prova 30gg (${access.remainingDays}gg rimasti)`
                            : 'Prova 30gg'}
                      </span>
                    </div>
                  );
                })()}
              </div>
            </div>
            {!embedded && onClose && (
              <button
                onClick={onClose}
                className="min-h-[40px] min-w-[40px] p-2 bg-zinc-950 hover:bg-zinc-900 text-zinc-300 hover:text-white cursor-pointer shrink-0 flex items-center justify-center"
                title="Chiudi scheda"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y p-5 space-y-4 text-xs">
            <DisappearingAdBanner placement="vetrina_pin" countryCode={selectedBusiness?.countryCode || countryCode} />
            {(activeVideoUrl || selectedBusiness.hasAd || selectedBusiness.isAd) && (
              <VideoBannerAndPin
                mode="BANNER"
                adId={`merchant_${selectedBusiness.id}`}
                title={selectedBusiness.adHeadline || selectedBusiness.promo || selectedBusiness.name}
                subtitle={selectedBusiness.city ? `${selectedBusiness.city} · Spot Attività` : 'Spot Attività Locale'}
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
                  <span>Promo Attiva</span>
                </div>
                <p className="text-sm font-bold text-white">
                  {selectedBusiness.adHeadline || selectedBusiness.promo}
                </p>
              </div>
            )}

            <div className="p-3 rounded-xl bg-zinc-900/70 border border-zinc-800 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className={`font-black text-[11px] uppercase tracking-wider ${transparency.isComplete ? 'text-emerald-300' : 'text-zinc-200'}`}>
                  {transparency.badgeText}
                </span>
                <span className="font-mono text-[10px] text-zinc-400">
                  {transparency.criteriaMet}/{transparency.totalCriteria} requisiti
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 leading-snug">
                {transparency.disclaimer}
              </p>
              {transparency.missingItems.length > 0 && (
                <p className="text-[10px] text-zinc-500">
                  Dati non ancora dichiarati: {transparency.missingItems.join(', ')}.
                </p>
              )}
            </div>

            {visual.hasPi ? (
              <div className="p-4 rounded-xl bg-zinc-950 border-0 space-y-3">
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
                    className="w-28 px-3 py-2 rounded-lg bg-black border-0 text-white font-mono font-bold tabular-nums focus:outline-none"
                    aria-label="Importo in Pi"
                  />
                  <button
                    onClick={() => handlePayWithPi(selectedBusiness)}
                    disabled={isPayingPi}
                    className="flex-1 py-2.5 px-4 rounded-lg bg-gradient-to-r from-purple-600 to-amber-500 hover:from-purple-500 hover:to-amber-400 text-white font-black text-xs cursor-pointer transition-all active:scale-95 disabled:opacity-50"
                  >
                    {isPayingPi ? 'Connessione Pi Wallet...' : `Paga ${piAmount} π in Negozio`}
                  </button>
                </div>
              </div>
            ) : (
              <div className="py-2.5 border-y border-zinc-900 text-amber-200 font-semibold">
                Vetrina commerciale promozionale · pagamento diretto in sede.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="flex items-center gap-2.5 py-2 border-b border-zinc-900">
                <MapPin className="w-4 h-4 text-[#00ff66] shrink-0" />
                <div>
                  <span className="text-[10px] text-zinc-400 block uppercase font-bold">Territorio</span>
                  <span className="text-zinc-100 font-semibold">
                    {selectedBusiness.city || 'Locale'}
                    {selectedBusiness.region ? ` (${selectedBusiness.region})` : ''}
                  </span>
                </div>
              </div>
              <div className="p-3 rounded-xl bg-zinc-950 border-0 flex items-center gap-2.5">
                <Clock className="w-4 h-4 text-sky-400 shrink-0" />
                <div className="min-w-0">
                  <span className="text-[10px] text-zinc-400 block uppercase font-bold">Orari</span>
                  <span className="text-zinc-100 font-semibold block break-words">
                    {selectedBusiness.hours || 'Lun-Sab: 09:00 - 19:30'}
                  </span>
                </div>
              </div>
              {selectedBusiness.phone && (
                <div className="p-3 rounded-xl bg-zinc-950 border-0 flex items-center gap-2.5">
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
                <div className="p-3 rounded-xl bg-zinc-950 border-0 flex items-center gap-2.5">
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

            {selectedBusiness.id && (() => {
              const accessState = getShopPublicAccessState(selectedBusiness);
              if (!accessState.allowed) {
                return (
                  <div className="p-3.5 rounded-xl bg-zinc-900/70 border border-zinc-800 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-300">
                      <Lock className="w-3.5 h-3.5" />
                      <span>Pagina Web Pubblica &amp; Mini-App non attive</span>
                    </div>
                    <p className="text-[11px] text-zinc-400 leading-snug">
                      {accessState.reason === 'trial_expired'
                        ? 'Il periodo di prova gratuita di 30 giorni per Pagina Web e Mini-App è terminato.'
                        : 'Lo slot Esclusivo #1 (Pagina Web pubblica + Mini-App) per questa categoria è già assegnato a un altro commerciante. Questa attività resta attiva in App.'}
                    </p>
                  </div>
                );
              }
              return (
              <div className="p-3.5 rounded-xl bg-zinc-900/70 border border-zinc-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <div className="text-[11px] font-black uppercase tracking-wider text-[#00ff66]">
                      Pagina Web Pubblica & Mini-App
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      {getMerchantActivityLabel(selectedBusiness.activityType)}
                      {selectedBusiness.itineraryNote ? ` · ${selectedBusiness.itineraryNote}` : ''}
                      {selectedBusiness.exclusiveCategoryFounder && accessState.remainingDays !== null
                        ? ` · Prova 30gg (${accessState.remainingDays}gg)`
                        : ''}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      selectedBusiness.isAvailableToday === false
                        ? 'bg-zinc-800 text-zinc-300'
                        : 'bg-emerald-950 text-emerald-300'
                    }`}
                  >
                    {selectedBusiness.isAvailableToday === false ? 'Non operativo oggi' : 'Attivo oggi'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={buildMerchantPublicUrls(selectedBusiness.id).publicPath}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-[11px] inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Apri Pagina & Mini-App</span>
                  </a>
                  <button
                    type="button"
                    onClick={async () => {
                      const copied = await copyPublicShopLink(selectedBusiness.id);
                      if (copied) toast.success('Link pagina pubblica copiato!');
                      else toast.info(`Link: ${buildMerchantPublicUrls(selectedBusiness.id).publicUrl}`);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-bold text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copia Link</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const outcome = await sharePublicShopPage(selectedBusiness.id, selectedBusiness.name);
                      if (outcome === 'copied') toast.success('Link pagina pubblica copiato!');
                      else if (outcome === 'unavailable') toast.info('Condivisione non supportata su questo browser.');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-bold text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Condividi</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPublicQr((prev) => !prev)}
                    className="px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 hover:border-[#00ff66] text-zinc-200 font-bold text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5 text-[#00ff66]" />
                    <span>{showPublicQr ? 'Nascondi QR' : 'QR Vetrina'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const urls = buildMerchantPublicUrls(selectedBusiness.id);
                      const safeName = String(selectedBusiness.name || selectedBusiness.id || 'negozio')
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, '-')
                        .replace(/^-|-$/g, '') || 'negozio';
                      try {
                        let svgText = qrSvgMarkup;
                        if (!svgText) {
                          const res = await fetch(urls.qrSvgPath, { cache: 'no-store' });
                          if (!res.ok) throw new Error('QR non ancora disponibile');
                          svgText = await res.text();
                          setQrSvgMarkup(svgText);
                          setQrLoadState('ready');
                        }
                        const svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
                        const svgUrl = URL.createObjectURL(svgBlob);
                        try {
                          const img = new Image();
                          await new Promise<void>((resolve, reject) => {
                            img.onload = () => resolve();
                            img.onerror = () => reject(new Error('Canvas decode failed'));
                            img.src = svgUrl;
                          });
                          const size = 512;
                          const canvas = document.createElement('canvas');
                          canvas.width = size;
                          canvas.height = size;
                          const ctx = canvas.getContext('2d');
                          if (!ctx) throw new Error('Canvas unavailable');
                          ctx.fillStyle = '#ffffff';
                          ctx.fillRect(0, 0, size, size);
                          ctx.drawImage(img, 0, 0, size, size);
                          const pngUrl = canvas.toDataURL('image/png');
                          const a = document.createElement('a');
                          a.href = pngUrl;
                          a.download = `qr-${safeName}.png`;
                          document.body.appendChild(a);
                          a.click();
                          document.body.removeChild(a);
                          toast.success('QR Code PNG scaricato!');
                        } catch {
                          const a = document.createElement('a');
                          a.href = svgUrl;
                          a.download = `qr-${safeName}.svg`;
                          document.body.appendChild(a);
                          a.click();
                          document.body.removeChild(a);
                          toast.success('QR Code SVG scaricato!');
                        } finally {
                          URL.revokeObjectURL(svgUrl);
                        }
                      } catch {
                        toast.error('Salva prima l’attività su Firestore per scaricare il QR.');
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-bold text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#00ff66]" />
                    <span>Scarica QR</span>
                  </button>
                </div>

                {showPublicQr && (
                  <div className="pt-2 border-t border-zinc-800">
                    {qrLoadState === 'loading' && (
                      <div className="text-[11px] text-zinc-400">Verifica scheda pubblica su Firestore...</div>
                    )}
                    {qrLoadState === 'ready' && qrSvgMarkup && (
                      <div className="flex items-center gap-3 flex-wrap">
                        <div className="w-24 h-24 bg-white p-1.5 rounded-lg shrink-0 flex items-center justify-center">
                          <img
                            src={buildMerchantPublicUrls(selectedBusiness.id).qrSvgPath}
                            alt={`QR ${selectedBusiness.name}`}
                            className="w-full h-full object-contain"
                          />
                        </div>
                        <div className="text-[11px] text-zinc-300 space-y-1 min-w-0 flex-1">
                          <div className="font-bold text-white">QR Code reale collegato a /negozio</div>
                          <div className="font-mono text-[10px] text-[#00ff66] break-all">
                            {buildMerchantPublicUrls(selectedBusiness.id).publicUrl}
                          </div>
                        </div>
                      </div>
                    )}
                    {qrLoadState === 'missing' && (
                      <div className="text-[11px] text-amber-300">
                        QR e pagina pubblica disponibili solo dopo il salvataggio reale dell&apos;attività su Firestore (utente autenticato).
                      </div>
                    )}
                  </div>
                )}
              </div>
              );
            })()}
          </div>

          {/* Footer azioni */}
          <div className="px-6 py-4 bg-black border-t border-zinc-900 flex flex-wrap items-center justify-between gap-2">
            <button
              onClick={() => onSelectBusiness(null)}
              className="py-1.5 text-zinc-300 hover:text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Tutti i Commercianti</span>
            </button>

            <div className="flex items-center gap-3 flex-wrap">
              {onNavigateToBusiness && (
                <button
                  onClick={() => {
                    onNavigateToBusiness(selectedBusiness);
                    if (!embedded && onClose) onClose();
                  }}
                  className="px-3.5 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer"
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
                  className="px-3 py-2 text-[#00ff66] hover:underline text-xs font-black flex items-center gap-1.5 cursor-pointer"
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
                  className="px-4 py-2 rounded-lg bg-[#00ff66] hover:bg-[#00e65c] text-black text-xs font-black flex items-center gap-1.5 cursor-pointer"
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>Chat Vocale</span>
                </button>
              )}
            </div>
          </div>
        </div>
        <VerifiedReviewModal
          isOpen={showReviewsModal}
          onClose={() => setShowReviewsModal(false)}
          sellerUsername={selectedBusiness.id || selectedBusiness.name}
        />
        <BusinessSponsorModal
          isOpen={showSponsorModal}
          onClose={() => setShowSponsorModal(false)}
          onAddSponsoredBusiness={() => {
            setShowSponsorModal(false);
            toast.success('Attività registrata con successo!');
          }}
          currentLocation={{
            lat: selectedBusiness?.lat || 0,
            lng: selectedBusiness?.lng || 0,
            city: selectedBusiness?.city || '',
            region: selectedBusiness?.region || '',
            countryCode: selectedBusiness?.countryCode || countryCode || 'GLOBAL',
          }}
        />
      </div>
    );
  }

  const handleBodyScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const nextTop = e.currentTarget.scrollTop;
    const prevTop = lastScrollTopRef.current;
    if (nextTop > 40 && nextTop > prevTop + 6) {
      setBarVisible(false);
    } else if (nextTop < prevTop - 6 || nextTop <= 16) {
      setBarVisible(true);
    }
    lastScrollTopRef.current = nextTop;
  };

  const firstFlyerAll = enrichedBusinesses.find((e) => e.biz.flyerUrl)?.biz.flyerUrl;
  const firstFlyerDouble = enrichedBusinesses.find((e) => e.visual.type === 'DOUBLE_RING' && e.biz.flyerUrl)?.biz.flyerUrl;
  const firstFlyerPi = enrichedBusinesses.find((e) => e.visual.type === 'PI_ACCEPTED' && e.biz.flyerUrl)?.biz.flyerUrl;
  const firstFlyerAd = enrichedBusinesses.find((e) => e.visual.type === 'AD_ONLY' && e.biz.flyerUrl)?.biz.flyerUrl;

  const vetrinaBarItems: ShowcaseAutoBarItem[] = [
    {
      id: 'vetrina_all',
      label: `Tutti (${counts.ALL})`,
      imageSrc: firstFlyerAll,
      icon: <Store className="w-4 h-4 shrink-0" />,
      active: filterCategory === 'ALL',
      accent: 'emerald',
      onSelect: () => setFilterCategory('ALL'),
    },
    {
      id: 'vetrina_double',
      label: `Pi + Promo (${counts.DOUBLE_RING})`,
      imageSrc: firstFlyerDouble,
      icon: <Award className="w-4 h-4 shrink-0" />,
      active: filterCategory === 'DOUBLE_RING',
      accent: 'amber',
      onSelect: () => setFilterCategory('DOUBLE_RING'),
    },
    {
      id: 'vetrina_pi',
      label: `Accetta Pi (${counts.PI_ACCEPTED})`,
      imageSrc: firstFlyerPi,
      icon: <Coins className="w-4 h-4 shrink-0" />,
      active: filterCategory === 'PI_ACCEPTED',
      accent: 'sky',
      onSelect: () => setFilterCategory('PI_ACCEPTED'),
    },
    {
      id: 'vetrina_ad',
      label: `Solo Pubblicità (${counts.AD_ONLY})`,
      imageSrc: firstFlyerAd,
      icon: <Megaphone className="w-4 h-4 shrink-0" />,
      active: filterCategory === 'AD_ONLY',
      accent: 'amber',
      onSelect: () => setFilterCategory('AD_ONLY'),
    },
  ];

  // VISTA 2: ELENCO SATELLITE BUSINESS_ADS_SAT (3 TIER DISTINTI)
  return (
    <div
      className={
        embedded
          ? 'w-full h-full flex flex-col items-center bg-black overflow-hidden'
          : 'fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200'
      }
    >
      <div
        className={
          embedded
            ? 'relative w-full max-w-4xl flex-1 min-h-0 bg-black border-0 overflow-hidden flex flex-col text-white'
            : 'relative w-full max-w-3xl bg-zinc-950 border-0 rounded-2xl overflow-hidden flex flex-col max-h-[90vh] text-white'
        }
      >
        <div className="px-4 py-2.5 border-b border-zinc-900 flex items-center justify-between gap-2 bg-black shrink-0">
          <PageHeader icon={<Store className="w-4 h-4" />} title="Vetrina Annunci" className="p-0" />
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => {
                if (onOpenPromoteModal) {
                  if (!embedded) onClose?.();
                  onOpenPromoteModal();
                } else {
                  setShowSponsorModal(true);
                }
              }}
              className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-xs font-black flex items-center gap-1 cursor-pointer whitespace-nowrap"
              title="Promuovi o ripubblica attività con BusinessSponsorModal"
            >
              <Megaphone className="w-3.5 h-3.5" />
              <span>Promuovi / Ripubblica</span>
            </button>
            {!embedded && onClose && (
              <button
                onClick={onClose}
                className="p-2 text-zinc-400 hover:text-white cursor-pointer"
                aria-label="Chiudi vetrina"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <ShowcaseAutoBar
          items={vetrinaBarItems}
          visible={barVisible}
          onReveal={() => setBarVisible(true)}
          onHide={() => setBarVisible(false)}
          ariaLabel="Vetrina Annunci"
          autoRotate={true}
          accentTheme="amber"
        />

        <div className="px-4 sm:px-6 pt-3 shrink-0">
          <DisappearingAdBanner placement="vetrina_pin" countryCode={countryCode} />
        </div>

        {/* Griglia Esercizi Commerciali fotografica senza cornici LED */}
        <div
          onScroll={handleBodyScroll}
          className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y p-4 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-4"
        >
          {filteredList.map(({ biz, visual }) => (
            <div
              key={biz.id}
              onClick={() => onSelectBusiness(biz)}
              className="bg-zinc-950 hover:bg-zinc-900/70 border-0 transition-colors cursor-pointer flex flex-col justify-between group overflow-hidden"
            >
              {biz.flyerUrl && (
                <div className="w-full aspect-video bg-zinc-900 overflow-hidden">
                  <img
                    src={biz.flyerUrl}
                    alt={biz.name}
                    className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                  />
                </div>
              )}
              <div className="p-3.5 space-y-2 flex-1 flex flex-col justify-between">
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xl shrink-0">{visual.icon}</span>
                      <div className="min-w-0">
                        <h3 className="text-sm font-black text-white break-words group-hover:text-[#00ff66] transition-colors">
                          {biz.name}
                        </h3>
                        <span className="text-[11px] text-zinc-400 block">
                          {biz.city} {biz.region ? `· ${biz.region}` : ''}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="text-[10px] font-black uppercase text-amber-300 flex items-center gap-1.5 flex-wrap">
                    <span>{visual.badgeLabel}</span>
                    {biz.exclusiveCategoryFounder && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-950/70 border border-amber-500/40 text-amber-200 text-[9px]">
                        Esclusiva #1 · -{biz.exclusiveDiscountPercent || 50}% · 30gg
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-zinc-300 leading-relaxed">
                    {biz.adHeadline || biz.promo || biz.description}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-2 text-[11px]">
                  <span className="text-amber-300 font-bold flex items-center gap-1">
                    <Sparkles className="w-3 h-3" />
                    {visual.hasPi ? 'Accetta π' : 'Vetrina Oro'}
                  </span>
                  <span className="text-[#00ff66] font-black group-hover:underline">
                    Apri Scheda →
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
      <BusinessSponsorModal
        isOpen={showSponsorModal}
        onClose={() => setShowSponsorModal(false)}
        onAddSponsoredBusiness={() => {
          setShowSponsorModal(false);
          toast.success('Attività registrata con successo!');
        }}
        currentLocation={{
          lat: 0,
          lng: 0,
          city: '',
          region: '',
          countryCode: countryCode || 'GLOBAL',
        }}
      />
    </div>
  );
}
