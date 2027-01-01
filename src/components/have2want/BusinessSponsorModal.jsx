import { useState, useEffect } from 'react';
import { Store, Megaphone, X, ChevronDown, ChevronUp, Sparkles, Lock, Award, Clock } from 'lucide-react';
import { toast } from 'sonner';
import {
  AD_PLACEMENT_CATALOG,
  CRYPTO_PAYMENT_METHODS_META,
  getConfiguredLaunchCoefficient,
  getCountryAdPricingByType,
} from '@/lib/countryAdvertisingPricing';
import { executePiSdkPayment, resolvePiSandboxMode } from '@/lib/piSdkService';
import { findCountryByNameOrCode, WORLD_COUNTRIES } from '@/lib/worldAtlas';
import { HAVE2WANT_COMMERCIAL_CHARTER } from '@/data/commercialCharter';
import PriceLockCheckout from '@/components/have2want/PriceLockCheckout';
import { resolveApiUrl } from '@/lib/apiConfig';
import { getClientAuthHeaders } from '@/lib/clientAuthHeaders';
import { auth } from '@/lib/firebase';
import { resolveShopIdForOwner } from '@/lib/firestoreService';
import { fetchPricingQuote, resolvePricingCountryCode } from '@/lib/priceLockClient';
import { useRewardedAd } from '@/lib/useRewardedAd';
import {
  buildMerchantPublicUrls,
  claimExclusiveCategoryFounderSlot,
  EXCLUSIVE_CATEGORY_LABELS,
  EXCLUSIVE_FOUNDER_CATEGORIES,
  EXCLUSIVE_TRIAL_DAYS,
  EXCLUSIVE_TRUST_DISCOUNT_PERCENT,
  generateValidShopId,
  getShopTrialRemainingDays,
  MERCHANT_ACTIVITY_OPTIONS,
  subscribeToExclusiveCategoryFounders,
} from '@/lib/merchantPublicSyncService';

export default function BusinessSponsorModal({
  isOpen = false,
  onClose = () => {},
  onAddSponsoredBusiness = () => {},
  onOpenCreativeStudio = null,
  attachedCommercialBanner = null,
  currentLocation = { lat: 0, lng: 0, city: '', region: '', countryCode: '' },
  embedded = false,
}) {
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem('h2w_saved_business_name') || '';
    } catch {
      return '';
    }
  });
  const [category, setCategory] = useState('artigianato');
  const [activityType, setActivityType] = useState('negozio');
  const [itineraryNote, setItineraryNote] = useState('');
  const [countryCode, setCountryCode] = useState(currentLocation.countryCode || 'GLOBAL');
  const [city, setCity] = useState(() => {
    if (currentLocation?.city) return currentLocation.city;
    try {
      return localStorage.getItem('h2w_saved_user_city') || '';
    } catch {
      return '';
    }
  });
  const [region, setRegion] = useState(currentLocation.region || '');
  const [description, setDescription] = useState('');
  const [promo, setPromo] = useState('');
  const [flyerUrl, setFlyerUrl] = useState('');
  const [videoAdUrl] = useState('');
  const [phone, setPhone] = useState('');
  const [website, setWebsite] = useState('');
  const [hours, setHours] = useState('Lun-Sab: 09:00 - 19:30');

  const [adType, setAdType] = useState('EXTERNAL_GLOBE_PIN');
  const [durationTier, setDurationTier] = useState('WEEKLY');
  const [launchCoeff] = useState(() => getConfiguredLaunchCoefficient());
  const [paymentMethod, setPaymentMethod] = useState('PI_SDK');
  const [externalPiTx, setExternalPiTx] = useState('');
  const [isPaying, setIsPaying] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [showCharter, setShowCharter] = useState(false);
  const [isAiChecking, setIsAiChecking] = useState(false);
  const [aiAuditResult, setAiAuditResult] = useState(null);
  const [liveQuote, setLiveQuote] = useState(null);
  const [exclusiveFounders, setExclusiveFounders] = useState({});
  const [allowStandardWhenLocked, setAllowStandardWhenLocked] = useState(false);
  const [lockedPrice, setLockedPrice] = useState(null);
  const { isPlaying: isAdGatePlaying, runRewardedGate } = useRewardedAd();
  const isTestnet = resolvePiSandboxMode();

  useEffect(() => {
    if (!isOpen && !embedded) return;
    const unsubscribe = subscribeToExclusiveCategoryFounders((foundersMap) => {
      setExclusiveFounders(foundersMap || {});
    }, countryCode);
    return unsubscribe;
  }, [isOpen, embedded, countryCode]);

  const currentFounderForCategory = exclusiveFounders?.[category] || null;
  const currentUid = auth.currentUser?.uid || '';
  const isCategoryClaimed = Boolean(currentFounderForCategory);
  const isCategoryClaimedByMe = Boolean(
    currentFounderForCategory && currentUid && currentFounderForCategory.ownerUid === currentUid
  );
  const isExclusiveBlockedForSubmit = isCategoryClaimed && !allowStandardWhenLocked;

  // Auto-prefill dati utente / posizione
  useEffect(() => {
    if (!isOpen && !embedded) return;
    if (currentLocation?.countryCode) {
      setCountryCode(currentLocation.countryCode.toUpperCase());
    }
    if (currentLocation?.city) {
      setCity(currentLocation.city);
    } else {
      try {
        const savedCity = localStorage.getItem('h2w_saved_user_city');
        if (savedCity && !city) setCity(savedCity);
      } catch {
        // ignore
      }
    }
    if (currentLocation?.region) {
      setRegion(currentLocation.region);
    }
    if (!name) {
      try {
        const savedName = localStorage.getItem('h2w_saved_business_name');
        if (savedName) setName(savedName);
      } catch {
        // ignore
      }
    }
    if (attachedCommercialBanner?.mediaUrl) {
      setFlyerUrl(attachedCommercialBanner.mediaUrl);
    }
  }, [isOpen, embedded, currentLocation?.countryCode, currentLocation?.city, currentLocation?.region, attachedCommercialBanner?.mediaUrl]);

  const quoteCountry = resolvePricingCountryCode(countryCode);
  const quoteDays = durationTier === 'DAILY' ? 1 : durationTier === 'MONTHLY' ? 30 : 7;

  useEffect(() => {
    if (!isOpen && !embedded) return;
    if (!quoteCountry) {
      setLiveQuote(null);
      return;
    }
    const controller = new AbortController();
    fetchPricingQuote(quoteCountry, quoteDays, controller.signal)
      .then((q) => setLiveQuote(q))
      .catch(() => {
        setLiveQuote(null);
      });
    return () => controller.abort();
  }, [isOpen, embedded, quoteCountry, quoteDays]);

  const pricing = getCountryAdPricingByType(countryCode, adType, durationTier, launchCoeff);
  const isLockedPriceValid = Boolean(
    lockedPrice &&
    lockedPrice.status !== 'CONSUMED' &&
    new Date(lockedPrice.expiresAt).getTime() > Date.now()
  );
  const effectivePiAmount = isLockedPriceValid
    ? lockedPrice.amountPi
    : liveQuote?.discountedAmountPi ?? pricing.currentPricePi;
  const fullPiAmount = liveQuote?.fullAmountPi ?? pricing.listPricePi;

  if (!isOpen && !embedded) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isExclusiveBlockedForSubmit) {
      toast.error(
        'Esclusiva #1 per questa categoria già assegnata. Seleziona un’altra categoria libera oppure attiva la pubblicazione standard in App.'
      );
      return;
    }
    if (!name.trim() || !description.trim()) {
      toast.error('Inserisci nome attività e descrizione.');
      return;
    }

    try {
      localStorage.setItem('h2w_saved_business_name', name.trim());
      if (city.trim()) localStorage.setItem('h2w_saved_user_city', city.trim());
    } catch {
      // ignore
    }

    let baseLat = Number(currentLocation?.lat);
    let baseLng = Number(currentLocation?.lng);
    if (!Number.isFinite(baseLat) || !Number.isFinite(baseLng) || (baseLat === 0 && baseLng === 0)) {
      const countryEntry = findCountryByNameOrCode(countryCode) || findCountryByNameOrCode(city);
      if (countryEntry) {
        baseLat = countryEntry.lat;
        baseLng = countryEntry.lng;
      }
    }
    if (!Number.isFinite(baseLat) || !Number.isFinite(baseLng) || (baseLat === 0 && baseLng === 0)) {
      toast.error('Seleziona prima un Paese o una Città valida.');
      return;
    }

    setIsPaying(true);
    try {
      let resolvedTxId = '';

      if (paymentMethod === 'PI_SDK') {
        const paymentResult = await executePiSdkPayment({
          amount: effectivePiAmount,
          memo: `HAVE2WANT Ads (${pricing.adType}) ${pricing.durationDays}gg: ${name.trim()}`,
          metadata: {
            type: pricing.adType,
            durationTier,
            countryCode,
            pricePi: effectivePiAmount,
            ...(isLockedPriceValid && lockedPrice?.id ? { priceLockId: lockedPrice.id } : {}),
          },
          requireLivePiBrowser: true,
        });
        if (!paymentResult.success || !paymentResult.txId) {
          toast.error(
            paymentResult.error || 'Pagamento Pi SDK non completato.'
          );
          return;
        }
        resolvedTxId = paymentResult.txId;
      } else if (paymentMethod === 'PI_WALLET_NONCUSTODIAL') {
        const cleanHash = externalPiTx.trim();
        if (cleanHash.length < 10) {
          toast.error('Inserisci il TX Hash Pi Blockchain (almeno 10 caratteri) oppure paga direttamente via Pi SDK 2.0.');
          return;
        }
        resolvedTxId = cleanHash;
      } else {
        const adGate = await runRewardedGate(`Spot Pi Ads · ${name.trim()}`);
        if (!adGate.completed) {
          toast.error('Visione dello spot pubblicitario non completata.');
          return;
        }
        resolvedTxId = `PI-AD-NET-${Date.now()}`;
      }

      // Dopo il pagamento la campagna va registrata sulla rotta reale POST /api/campaigns
      try {
        const campaignHeaders = await getClientAuthHeaders();
        const budgetPi = Math.max(0.01, Number(effectivePiAmount) || 1);
        const estimatedCpm = Math.max(0.001, Number((budgetPi / Math.max(100, pricing.durationDays * 100)).toFixed(6)));
        const campaignRes = await fetch(resolveApiUrl('/api/campaigns'), {
          method: 'POST',
          headers: campaignHeaders,
          body: JSON.stringify({
            title: name.trim(),
            description: description.trim() || promo.trim() || 'Campagna vetrina Have2Want Plus',
            advertiserId: auth.currentUser?.uid || undefined,
            budgetTotal: budgetPi,
            costPerImpression: estimatedCpm,
            durationDays: pricing.durationDays,
            countryCode: countryCode || undefined,
            ...(isLockedPriceValid && lockedPrice?.id ? { priceLockId: lockedPrice.id } : {}),
            idempotencyKey: resolvedTxId,
            targeting: {
              city: city.trim(),
              adType: pricing.adType,
              durationDays: pricing.durationDays,
              lat: baseLat,
              lng: baseLng,
            },
          }),
        });
        if (!campaignRes.ok) {
          const errPayload = await campaignRes.json().catch(() => null);
          toast.warning(
            errPayload?.error
              ? `Vetrina salvata; registrazione campagna server in attesa: ${errPayload.error}`
              : 'Vetrina salvata; campagna server non registrata (accedi per sincronizzare).'
          );
        }
      } catch {
        toast.warning('Vetrina salvata localmente; server campagne non raggiungibile.');
      }

      const effectivePromo = promo.trim() || 'Vetrina attiva su Have2Want Plus';
      const shopId = (await resolveShopIdForOwner(currentUid)) || generateValidShopId('biz');
      const { publicPath } = buildMerchantPublicUrls(shopId);
      const baseBiz = {
        id: shopId,
        name: name.trim(),
        category,
        activityType,
        itineraryNote: itineraryNote.trim(),
        isAvailableToday: true,
        publicPath,
        categoryLabel:
          category === 'ospitalita'
            ? 'Ospitalità & B&B'
            : category === 'ristorazione'
            ? 'Ristorazione & Bar'
            : category === 'tecnologia'
            ? 'Informatica'
            : category === 'bio_agricoltura'
            ? 'Prodotti Bio & KM0'
            : 'Artigianato & Servizi',
        badge: 'Pi Merchant',
        city: city.trim(),
        region,
        countryCode,
        lat: baseLat + ((globalThis.crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296) - 0.5) * 0.004,
        lng: baseLng + ((globalThis.crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296) - 0.5) * 0.004,
        rating: null,
        reviewCount: 0,
        description: description.trim(),
        promo: effectivePromo,
        adHeadline: effectivePromo,
        adPlacementType: adType,
        paymentMethod,
        piAccepted: true,
        hasAd: true,
        isAd: true,
        flyerUrl: flyerUrl.trim() || undefined,
        videoAdUrl: videoAdUrl.trim() || undefined,
        p2pDirectWallet: true,
        durationDays: pricing.durationDays,
        durationLabel: pricing.durationLabel,
        paidPricePi: effectivePiAmount,
        listPricePi: fullPiAmount,
        txId: resolvedTxId,
        expiresAt: new Date(Date.now() + pricing.durationDays * 24 * 60 * 60 * 1000).toISOString(),
        phone: phone.trim(),
        website: website.trim(),
        hours: hours.trim(),
        voiceIntro: `Benvenuti da ${name.trim()}.`,
      };

      let finalBiz = {
        ...baseBiz,
        exclusiveCategoryFounder: false,
        publicPageDisabled: false,
      };

      if (!isCategoryClaimed) {
        const claimRes = await claimExclusiveCategoryFounderSlot({
          category,
          countryCode,
          shop: baseBiz,
        });
        if (claimRes.claimed) {
          finalBiz = {
            ...baseBiz,
            ...claimRes.shop,
            exclusiveCategoryFounder: true,
            exclusiveCategory: category,
            exclusiveDiscountPercent: EXCLUSIVE_TRUST_DISCOUNT_PERCENT,
            trialDays: EXCLUSIVE_TRIAL_DAYS,
            publicPageDisabled: false,
          };
          toast.success(
            `Esclusiva #1 "${EXCLUSIVE_CATEGORY_LABELS[category]}" (${countryCode || 'GLOBAL'}) sbloccata! -${EXCLUSIVE_TRUST_DISCOUNT_PERCENT}% + Prova ${EXCLUSIVE_TRIAL_DAYS}gg · Pagina & QR: ${publicPath}`
          );
        } else if (claimRes.reason === 'already_claimed') {
          toast.warning(
            'Il posto Esclusivo #1 per questa categoria e Stato è stato appena assegnato: vetrina e pagina pubblica attivate in modalità standard.'
          );
        } else if (claimRes.reason === 'auth_required') {
          toast.warning(
            'Accesso richiesto per bloccare lo slot Esclusivo #1 su Firestore: vetrina e pagina pubblica salvate in modalità standard.'
          );
        } else {
          toast.warning(
            'Slot esclusivo non assegnato su cloud: vetrina e pagina pubblica attivate in modalità standard.'
          );
        }
      } else {
        toast.success(`Vetrina "${name.trim()}" con pagina web e QR attivata (${effectivePiAmount} π).`);
      }

      onAddSponsoredBusiness(finalBiz);
      onClose();
    } finally {
      setIsPaying(false);
    }
  };

  return (
    <div
      className={
        embedded
          ? 'w-full h-full flex flex-col items-center p-2 sm:p-4 bg-zinc-950 overflow-hidden'
          : 'fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm'
      }
    >
      <div
        className={
          embedded
            ? 'relative w-full max-w-2xl flex-1 min-h-0 bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col text-white'
            : 'relative w-full max-w-2xl bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] text-white'
        }
      >
        <div className="px-5 py-3.5 bg-zinc-900/90 border-b border-zinc-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Megaphone className="w-4 h-4 text-[#00ff66]" />
            <h3 className="text-sm font-black text-white">Promuovi attività</h3>
          </div>
          {!embedded && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi Promuovi attività"
              className="p-1.5 rounded-lg bg-zinc-950 text-zinc-400 hover:text-white border border-zinc-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto overscroll-y-contain touch-pan-y text-xs flex-1 min-h-0">
          {/* Campi essenziali visibili */}
          <div className="space-y-1.5">
            <label className="font-bold text-zinc-200 text-[11px] block">Nome attività</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Es. Bottega del Gusto"
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-zinc-800 text-white placeholder-zinc-500 focus:outline-none focus:border-[#00ff66]"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="font-bold text-zinc-200 text-[11px] block">Categoria</label>
              <select
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setAllowStandardWhenLocked(false);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-zinc-800 text-white cursor-pointer focus:outline-none focus:border-[#00ff66]"
              >
                <option value="artigianato">
                  Artigianato &amp; Riparazioni {exclusiveFounders?.artigianato ? '(Esclusiva #1 Bloccata)' : '(Esclusiva #1 Libera)'}
                </option>
                <option value="ristorazione">
                  Ristorazione &amp; Bar {exclusiveFounders?.ristorazione ? '(Esclusiva #1 Bloccata)' : '(Esclusiva #1 Libera)'}
                </option>
                <option value="bio_agricoltura">
                  Agricoltura &amp; KM0 {exclusiveFounders?.bio_agricoltura ? '(Esclusiva #1 Bloccata)' : '(Esclusiva #1 Libera)'}
                </option>
                <option value="tecnologia">
                  Informatica &amp; Elettronica {exclusiveFounders?.tecnologia ? '(Esclusiva #1 Bloccata)' : '(Esclusiva #1 Libera)'}
                </option>
                <option value="ospitalita">
                  Ospitalità &amp; B&amp;B {exclusiveFounders?.ospitalita ? '(Esclusiva #1 Bloccata)' : '(Esclusiva #1 Libera)'}
                </option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-zinc-200 text-[11px] block">Città</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Città"
                className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-zinc-800 text-white focus:outline-none focus:border-[#00ff66]"
              />
            </div>
          </div>

          {/* Stato automatico Esclusiva #1 Categoria (max 1 commerciante per categoria) */}
          <div
            className={`p-3.5 rounded-xl border space-y-2.5 ${
              isCategoryClaimed
                ? 'bg-zinc-900/80 border-zinc-700'
                : 'bg-emerald-950/35 border-emerald-500/60'
            }`}
          >
            <div className="flex items-start justify-between gap-2 flex-wrap">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider">
                  {isCategoryClaimed ? (
                    <>
                      <Lock className="w-3.5 h-3.5 text-amber-400" />
                      <span className="text-amber-300">
                        Esclusiva #1 Categoria Bloccata ({EXCLUSIVE_CATEGORY_LABELS[category]})
                      </span>
                    </>
                  ) : (
                    <>
                      <Award className="w-3.5 h-3.5 text-[#00ff66]" />
                      <span className="text-[#00ff66]">
                        Esclusiva #1 Categoria Libera ({EXCLUSIVE_CATEGORY_LABELS[category]})
                      </span>
                    </>
                  )}
                </div>

                {!isCategoryClaimed ? (
                  <p className="text-[11px] text-emerald-100 leading-snug">
                    1° commerciante in <strong>{countryCode && countryCode !== 'GLOBAL' ? countryCode : 'questo territorio'}</strong>:
                    {' '}<strong>-{EXCLUSIVE_TRUST_DISCOUNT_PERCENT}%</strong> futuro e <strong>{EXCLUSIVE_TRIAL_DAYS}gg gratis</strong>.
                  </p>
                ) : (
                  <div className="space-y-1 text-[11px] text-zinc-300 leading-snug">
                    <p>
                      {isCategoryClaimedByMe
                        ? `Hai già lo slot Esclusivo #1 per ${countryCode || 'GLOBAL'}.`
                        : `Slot #1 occupato in ${countryCode || 'GLOBAL'}${
                            currentFounderForCategory?.businessName
                              ? ` (${currentFounderForCategory.businessName})`
                              : ''
                          }.`}
                    </p>
                    <label className="flex items-center gap-2 pt-1 text-zinc-200 font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowStandardWhenLocked}
                        onChange={(e) => setAllowStandardWhenLocked(e.target.checked)}
                        className="accent-[#00ff66]"
                      />
                      <span>Pubblica come vetrina standard (con Pagina Web &amp; QR inclusi)</span>
                    </label>
                  </div>
                )}
              </div>

              {!isCategoryClaimed ? (
                <span className="px-2 py-1 rounded-lg bg-[#00ff66] text-black font-black text-[10px] shrink-0 flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  <span>-{EXCLUSIVE_TRUST_DISCOUNT_PERCENT}% · {EXCLUSIVE_TRIAL_DAYS}GG GRATIS</span>
                </span>
              ) : (
                <span className="px-2 py-1 rounded-lg bg-zinc-800 text-amber-300 font-bold text-[10px] shrink-0">
                  {(() => {
                    const days = getShopTrialRemainingDays(currentFounderForCategory?.trialEndsAt);
                    return days !== null ? `Slot occupato · ${days}gg prova` : 'Slot occupato';
                  })()}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 pt-1">
              {EXCLUSIVE_FOUNDER_CATEGORIES.map((catKey) => {
                const taken = Boolean(exclusiveFounders?.[catKey]);
                const selected = category === catKey;
                return (
                  <button
                    key={catKey}
                    type="button"
                    disabled={taken && !selected}
                    onClick={() => {
                      if (!taken) {
                        setCategory(catKey);
                        setAllowStandardWhenLocked(false);
                      }
                    }}
                    className={`px-2 py-1.5 rounded-lg border text-[10px] font-bold flex items-center justify-between gap-1 transition-colors ${
                      taken
                        ? 'bg-zinc-950 border-zinc-800 text-zinc-500 cursor-not-allowed'
                        : selected
                        ? 'bg-emerald-900/70 border-[#00ff66] text-white cursor-pointer'
                        : 'bg-black border-zinc-800 text-zinc-300 hover:border-emerald-500 cursor-pointer'
                    }`}
                    title={
                      taken
                        ? `${EXCLUSIVE_CATEGORY_LABELS[catKey]}: Esclusiva #1 già assegnata`
                        : `${EXCLUSIVE_CATEGORY_LABELS[catKey]}: Esclusiva #1 libera (-50% + 30gg)`
                    }
                  >
                    <span className="truncate">{EXCLUSIVE_CATEGORY_LABELS[catKey].split('&')[0].trim()}</span>
                    {taken ? (
                      <Lock className="w-3 h-3 text-amber-400 shrink-0" />
                    ) : (
                      <span className="text-[#00ff66] shrink-0">#1</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="font-bold text-zinc-200 text-[11px] block">Tipologia attività</label>
              <select
                value={activityType}
                onChange={(e) => setActivityType(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-zinc-800 text-white cursor-pointer focus:outline-none focus:border-[#00ff66]"
              >
                {MERCHANT_ACTIVITY_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="font-bold text-zinc-200 text-[11px] block">
                Zona / Itinerario oggi (opzionale)
              </label>
              <input
                type="text"
                value={itineraryNote}
                onChange={(e) => setItineraryNote(e.target.value)}
                placeholder="Es. Mercato centrale, tratta nord, disponibile in zona"
                maxLength={180}
                className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-zinc-800 text-white placeholder-zinc-500 focus:outline-none focus:border-[#00ff66]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="font-bold text-zinc-200 text-[11px] block">Descrizione</label>
              <button
                type="button"
                disabled={isAiChecking}
                onClick={async () => {
                  setIsAiChecking(true);
                  try {
                    const aiHeaders = await getClientAuthHeaders();
                    const res = await fetch(resolveApiUrl('/api/merchant/ai'), {
                      method: 'POST',
                      headers: aiHeaders,
                      body: JSON.stringify({
                        draft: {
                          title: name.trim(),
                          description: description.trim(),
                          category,
                          location: city.trim(),
                          deliveryMode: hours ? `Orari: ${hours}` : '',
                        },
                        context: { channel: 'MERCHANT_AD' },
                      }),
                    });
                    const data = await res.json().catch(() => null);
                    if (data?.success) {
                      setAiAuditResult(data);
                      if (!description.trim() && data?.suggestion?.description) {
                        setDescription(data.suggestion.description);
                      }
                      toast.success('Verifica trasparenza Commerciante AI completata');
                    }
                  } catch {
                    toast.error('Commerciante AI non raggiungibile');
                  } finally {
                    setIsAiChecking(false);
                  }
                }}
                className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-[#00ff66] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <Sparkles className="w-3 h-3" />
                <span>{isAiChecking ? 'Verifica...' : 'Commerciante AI'}</span>
              </button>
            </div>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Cosa offri in breve..."
              rows={2}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-zinc-800 text-white placeholder-zinc-500 focus:outline-none focus:border-[#00ff66]"
              required
            />
            {aiAuditResult && (
              <div className="p-3 rounded-xl bg-black border border-zinc-800 text-[11px] space-y-1">
                {Array.isArray(aiAuditResult.missingFields) && aiAuditResult.missingFields.length > 0 && (
                  <div className="text-amber-300 font-semibold">
                    Campi commerciali mancanti: {aiAuditResult.missingFields.join(', ')}
                  </div>
                )}
                {Array.isArray(aiAuditResult.drawbacksOrRisks) &&
                  aiAuditResult.drawbacksOrRisks.map((line, i) => (
                    <div key={i} className="text-amber-200">• {line}</div>
                  ))}
                {Array.isArray(aiAuditResult.transparencyNotices) &&
                  aiAuditResult.transparencyNotices.slice(0, 2).map((line, i) => (
                    <div key={i} className="text-zinc-400">• {line}</div>
                  ))}
              </div>
            )}
          </div>

          {/* Telefono, sito, orari e opzioni dentro Dettagli */}
          <div className="pt-1 border-t border-zinc-800">
            <button
              type="button"
              onClick={() => setShowDetails((v) => !v)}
              className="w-full flex items-center justify-between py-2 text-xs font-bold text-zinc-300 hover:text-white cursor-pointer"
            >
              <span>Dettagli</span>
              {showDetails ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {showDetails && (
              <div className="pt-2 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Telefono"
                    className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-800 text-white focus:outline-none focus:border-[#00ff66]"
                  />
                  <input
                    type="url"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    placeholder="Sito web"
                    className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-800 text-white focus:outline-none focus:border-[#00ff66]"
                  />
                  <input
                    type="text"
                    value={hours}
                    onChange={(e) => setHours(e.target.value)}
                    placeholder="Orari"
                    className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-800 text-white focus:outline-none focus:border-[#00ff66]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <select
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-800 text-white"
                  >
                    <option value="GLOBAL">Globale (π)</option>
                    {WORLD_COUNTRIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.flag} {c.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={adType}
                    onChange={(e) => setAdType(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-800 text-white"
                  >
                    {Object.values(AD_PLACEMENT_CATALOG).map((item) => (
                      <option key={item.type} value={item.type}>
                        {item.shortLabel}
                      </option>
                    ))}
                  </select>
                  <select
                    value={durationTier}
                    onChange={(e) => setDurationTier(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-800 text-white"
                  >
                    <option value="DAILY">24 ore</option>
                    <option value="WEEKLY">7 giorni</option>
                    <option value="MONTHLY">30 giorni</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={promo}
                    onChange={(e) => setPromo(e.target.value)}
                    placeholder="Slogan / Offerta (opzionale)"
                    className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-800 text-white"
                  />
                  {onOpenCreativeStudio && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenCreativeStudio();
                      }}
                      className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-200 hover:border-[#00ff66] font-bold cursor-pointer"
                    >
                      Allega grafica da Creative Studio
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {Object.values(CRYPTO_PAYMENT_METHODS_META).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPaymentMethod(m.id)}
                      className={`p-2 rounded-xl border text-left cursor-pointer ${
                        paymentMethod === m.id
                          ? 'bg-emerald-950/60 border-[#00ff66] text-white'
                          : 'bg-black border-zinc-800 text-zinc-400'
                      }`}
                    >
                      <div className="font-bold text-[11px]">{m.label}</div>
                    </button>
                  ))}
                </div>

                {paymentMethod === 'PI_WALLET_NONCUSTODIAL' && (
                  <input
                    type="text"
                    value={externalPiTx}
                    onChange={(e) => setExternalPiTx(e.target.value)}
                    placeholder="TX Hash Pi Wallet (opzionale)"
                    className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-800 font-mono text-[11px] text-white"
                  />
                )}
              </div>
            )}
          </div>

          {/* Principi Fondanti & Regolamento Commerciale */}
          <div className="pt-2 border-t border-zinc-800 space-y-2">
            <div className="flex items-start justify-between gap-2 text-[11px] text-zinc-400 leading-relaxed">
              <span>
                <strong className="text-zinc-200">Regolamento Commerciale (Art. 3–7):</strong> la promozione è identificabile e offre visibilità, senza mai comprare posizioni migliori nel comparatore o valutazioni positive. Prezzi, provenienza e condizioni devono essere trasparenti.
              </span>
              <button
                type="button"
                onClick={() => setShowCharter((v) => !v)}
                className="text-[#00ff66] hover:underline font-bold shrink-0 cursor-pointer"
              >
                {showCharter ? 'Chiudi carta' : 'Leggi principi'}
              </button>
            </div>
            {showCharter && (
              <div className="max-h-48 overflow-y-auto p-3 rounded-xl bg-black/70 border border-zinc-800 space-y-2 text-[11px] text-zinc-300">
                <div className="font-bold text-white">{HAVE2WANT_COMMERCIAL_CHARTER.heading}</div>
                {HAVE2WANT_COMMERCIAL_CHARTER.articles.map((art) => (
                  <div key={art.number} className="space-y-0.5">
                    <div className="font-semibold text-zinc-100">
                      {art.number}. {art.title}
                    </div>
                    {art.paragraphs.map((p, idx) => (
                      <p key={idx} className="text-zinc-400">
                        {p}
                      </p>
                    ))}
                  </div>
                ))}
                <div className="pt-1 border-t border-zinc-800 space-y-0.5">
                  <div className="font-bold text-[#00ff66]">
                    {HAVE2WANT_COMMERCIAL_CHARTER.finalDeclaration.title}
                  </div>
                  {HAVE2WANT_COMMERCIAL_CHARTER.finalDeclaration.paragraphs.map((p, idx) => (
                    <p key={idx} className="text-zinc-300">
                      {p}
                    </p>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Prezzo internazionale bloccato lato server: un solo flusso di pagamento nel footer */}
          <PriceLockCheckout
            initialCountryCode={quoteCountry || undefined}
            initialDurationDays={durationTier === 'DAILY' ? 1 : durationTier === 'MONTHLY' ? 30 : 7}
            enablePayment={false}
            onLocked={(lock) => setLockedPrice(lock)}
          />

          {/* Prezzo finale scontato con conversione valuta locale e stato Pi Testnet */}
          <div className="pt-3 border-t border-zinc-800 flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] text-zinc-400 flex items-center gap-2 flex-wrap">
                <span>Totale ({pricing.durationLabel}) · Sconto lancio -50%</span>
                <span className="px-1.5 py-0.5 rounded bg-amber-950/70 text-amber-300 font-mono text-[10px]">
                  {liveQuote?.sandbox ?? isTestnet ? 'Pi Testnet (Test-Pi)' : 'Pi SDK Ready'}
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-lg font-black text-[#00ff66] font-mono">{effectivePiAmount} π</span>
                <span className="text-xs text-zinc-500 line-through font-mono">{fullPiAmount} π</span>
                {liveQuote?.localEquivalent && (
                  <span className="text-xs text-zinc-300 font-mono">
                    ≈ {liveQuote.localEquivalent.amount.toFixed(2)} {liveQuote.localEquivalent.currency}
                  </span>
                )}
              </div>
            </div>
            <button
              type="submit"
              disabled={isPaying || isAdGatePlaying || isExclusiveBlockedForSubmit}
              className="px-5 py-2.5 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] disabled:opacity-50 disabled:cursor-not-allowed text-black text-xs font-black flex items-center gap-2 cursor-pointer"
            >
              {isExclusiveBlockedForSubmit ? (
                <Lock className="w-4 h-4 text-black" />
              ) : (
                <Store className="w-4 h-4 text-black" />
              )}
              <span>
                {isAdGatePlaying
                  ? 'Spot Ads...'
                  : isPaying
                    ? 'Attivazione...'
                    : isExclusiveBlockedForSubmit
                      ? 'Categoria Esclusiva #1 Bloccata'
                      : !isCategoryClaimed
                        ? `Attiva Esclusiva #1 (${effectivePiAmount} π)`
                        : `Pubblica in App (${effectivePiAmount} π)`}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
