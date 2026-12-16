import React, { useState } from 'react';
import { Megaphone, Coins, X, Sparkles, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  AD_PLACEMENT_CATALOG,
  getConfiguredLaunchCoefficient,
  getCountryAdPricingByType,
} from '@/lib/countryAdvertisingPricing';
import { executePiSdkPayment } from '@/lib/piSdkService';
import { spendMerchantPiBalance } from '@/lib/communityRewardsService';

export default function AdPublishModal({
  isOpen = false,
  onClose = () => {},
  onPublishAd = () => {},
  defaultCountryCode = 'GLOBAL',
  defaultCity = '',
}) {
  const [title, setTitle] = useState('');
  const [offerText, setOfferText] = useState('');
  const [adType, setAdType] = useState('LOCAL_PIN_PULSE');
  const [durationTier, setDurationTier] = useState('WEEKLY');
  const [mediaUrl, setMediaUrl] = useState('');
  const [countryCode, setCountryCode] = useState(defaultCountryCode || 'GLOBAL');
  const [paymentMethod, setPaymentMethod] = useState('PI_SDK');
  const [isPublishing, setIsPublishing] = useState(false);

  if (!isOpen) return null;

  const launchCoeff = getConfiguredLaunchCoefficient();
  const pricing = getCountryAdPricingByType(countryCode, adType, durationTier, launchCoeff);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim() || !offerText.trim()) {
      toast.error('Inserisci titolo e messaggio promozionale.');
      return;
    }

    setIsPublishing(true);
    try {
      let txId = '';
      if (paymentMethod === 'PI_SDK') {
        const payRes = await executePiSdkPayment({
          amount: pricing.currentPricePi,
          memo: `Promo Commerciante (${adType}): ${title.trim()}`,
          metadata: { role: 'commerciante', adType, durationTier, pricePi: pricing.currentPricePi },
          requireLivePiBrowser: true,
        });
        if (!payRes.success || !payRes.txId) {
          toast.error(payRes.error || 'Pagamento Pi SDK non riuscito.');
          return;
        }
        txId = payRes.txId;
      } else {
        const spent = spendMerchantPiBalance(pricing.currentPricePi, `Campagna promo: ${title.trim()}`);
        if (!spent?.success) {
          toast.error(`Saldo Pi Wallet commerciante insufficiente (${pricing.currentPricePi} π richiesti).`);
          return;
        }
        txId = `PI-AD-${Date.now()}`;
      }

      const adPayload = {
        id: `ad_promo_${Date.now()}`,
        title: title.trim(),
        description: offerText.trim(),
        adType,
        durationTier,
        durationDays: pricing.durationDays,
        pricePi: pricing.currentPricePi,
        countryCode: countryCode.toUpperCase(),
        city: defaultCity,
        mediaUrl: mediaUrl.trim() || undefined,
        piTxId: txId,
        createdAt: new Date().toISOString(),
      };

      onPublishAd(adPayload);
      toast.success(`📣 Promo "${adPayload.title}" pubblicata!`, {
        description: `Piano ${pricing.currentPricePi} π (${pricing.durationDays} giorni, schema banner 1+1).`,
      });
      onClose();
    } finally {
      setIsPublishing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md">
      <div className="w-full max-w-lg bg-zinc-950 rounded-3xl p-5 sm:p-6 text-white shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-sky-400 text-black flex items-center justify-center">
              <Megaphone className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-white">Promozione Commerciante in π</h3>
              <p className="text-xs text-zinc-400">Campagne PIN &amp; Banner a scomparsa 1+1 in Pi Coin (π)</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white cursor-pointer flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-bold text-zinc-300 mb-1">Titolo Promozione *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Es. Offerta Settimanale Cassetta Bio"
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-zinc-800 text-white focus:outline-none focus:border-sky-400"
            />
          </div>

          <div>
            <label className="block font-bold text-zinc-300 mb-1">Testo Offerta / Vantaggio *</label>
            <textarea
              rows={2}
              required
              value={offerText}
              onChange={(e) => setOfferText(e.target.value)}
              placeholder="Descrivi lo sconto o la promo attiva per i clienti..."
              className="w-full px-3.5 py-2 rounded-xl bg-black border border-zinc-800 text-white focus:outline-none focus:border-sky-400 resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-zinc-300 mb-1">Posizionamento Campagna</label>
              <select
                value={adType}
                onChange={(e) => setAdType(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-black border border-zinc-800 text-white focus:outline-none focus:border-sky-400"
              >
                {Object.values(AD_PLACEMENT_CATALOG).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-zinc-300 mb-1">Durata</label>
              <select
                value={durationTier}
                onChange={(e) => setDurationTier(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-black border border-zinc-800 text-white focus:outline-none focus:border-sky-400"
              >
                <option value="DAILY">Giornaliero (1gg)</option>
                <option value="WEEKLY">Settimanale (7gg)</option>
                <option value="MONTHLY">Mensile (30gg)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-zinc-300 mb-1">URL Immagine / Banner</label>
              <input
                type="url"
                value={mediaUrl}
                onChange={(e) => setMediaUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2.5 rounded-xl bg-black border border-zinc-800 text-white focus:outline-none focus:border-sky-400"
              />
            </div>
            <div>
              <label className="block font-bold text-zinc-300 mb-1">Paese Target</label>
              <input
                type="text"
                maxLength={4}
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value.toUpperCase())}
                className="w-full px-3 py-2.5 rounded-xl bg-black border border-zinc-800 text-white font-mono uppercase focus:outline-none focus:border-sky-400"
              />
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-zinc-900 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-amber-300 flex items-center gap-1.5">
                <Coins className="w-4 h-4" />
                Listino Territoriale (-50% lancio)
              </span>
              <div className="font-mono">
                <span className="line-through text-zinc-500 mr-2">{pricing.basePricePi} π</span>
                <span className="text-base font-black text-amber-300">{pricing.currentPricePi} π</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPaymentMethod('PI_SDK')}
                className={`py-2 px-3 rounded-xl font-black cursor-pointer ${
                  paymentMethod === 'PI_SDK' ? 'bg-amber-400 text-black' : 'bg-black text-zinc-300'
                }`}
              >
                Pi SDK 2.0
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('PI_WALLET_NONCUSTODIAL')}
                className={`py-2 px-3 rounded-xl font-black cursor-pointer ${
                  paymentMethod === 'PI_WALLET_NONCUSTODIAL' ? 'bg-amber-400 text-black' : 'bg-black text-zinc-300'
                }`}
              >
                Saldo Vetrina (π)
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-sky-300">
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>Attivazione immediata nello schema a scomparsa 1+1 e sui PIN territoriali.</span>
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] flex-1 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-bold cursor-pointer"
            >
              Annulla
            </button>
            <button
              type="submit"
              disabled={isPublishing}
              className="min-h-[44px] flex-1 py-2.5 rounded-xl bg-sky-400 hover:bg-sky-300 disabled:opacity-50 text-black font-black cursor-pointer flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isPublishing ? 'Invio...' : `Pubblica Promo (${pricing.currentPricePi} π)`}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
