import React, { useState } from 'react';
import { Store, MapPin, Coins, X, CheckCircle2, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import {
  getConfiguredLaunchCoefficient,
  getCountryAdPricingByType,
} from '@/lib/countryAdvertisingPricing';
import { executePiSdkPayment } from '@/lib/piSdkService';
import { spendMerchantPiBalance } from '@/lib/communityRewardsService';
import { publishShopToCloud } from '@/lib/firestoreService';
import { findCountryByNameOrCode, isValidCoord, searchAnyWorldPlace } from '@/lib/worldAtlas';

export interface RegisterShopModalProps {
  isOpen: boolean;
  onClose: () => void;
  onShopRegistered?: (shop: Record<string, any>) => void;
  defaultCity?: string;
  defaultCountryCode?: string;
}

const SHOP_CATEGORIES = [
  { value: 'bottega_artigiana', label: 'Bottega Artigiana & Servizi' },
  { value: 'emporio_bio', label: 'Alimentari & Filiera Corta Km 0' },
  { value: 'ciclofficina', label: 'Officina, Mobilità & Riparazioni' },
  { value: 'bazar_usato', label: 'Bazar, Usato & Ricondizionato' },
  { value: 'libreria_saperi', label: 'Libreria, Cultura & Studio' },
];

export const RegisterShopModal: React.FC<RegisterShopModalProps> = ({
  isOpen,
  onClose,
  onShopRegistered,
  defaultCity = '',
  defaultCountryCode = 'GLOBAL',
}) => {
  const [shopName, setShopName] = useState('');
  const [category, setCategory] = useState('bottega_artigiana');
  const [city, setCity] = useState(defaultCity);
  const [countryCode, setCountryCode] = useState(defaultCountryCode || 'GLOBAL');
  const [description, setDescription] = useState('');
  const [address, setAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'PI_SDK' | 'PI_WALLET_NONCUSTODIAL'>('PI_SDK');
  const [externalTxHash, setExternalTxHash] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const launchCoeff = getConfiguredLaunchCoefficient();
  const pricing = getCountryAdPricingByType(countryCode, 'EXTERNAL_GLOBE_PIN', 'MONTHLY', launchCoeff);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shopName.trim() || !city.trim()) {
      toast.error('Inserisci nome attività e città per aprire la vetrina.');
      return;
    }

    setIsSubmitting(true);
    try {
      let resolvedLat: number | undefined;
      let resolvedLng: number | undefined;
      let resolvedCountryCode = countryCode.toUpperCase();

      const matchedCountry =
        findCountryByNameOrCode(city.trim()) ||
        (resolvedCountryCode !== 'GLOBAL' ? findCountryByNameOrCode(resolvedCountryCode) : null);

      if (matchedCountry && isValidCoord(matchedCountry.lat, matchedCountry.lng)) {
        resolvedLat = matchedCountry.lat;
        resolvedLng = matchedCountry.lng;
        if (resolvedCountryCode === 'GLOBAL' && matchedCountry.code) {
          resolvedCountryCode = matchedCountry.code;
        }
      } else {
        try {
          const worldHits = await searchAnyWorldPlace(city.trim());
          const hit = worldHits.find((h) => isValidCoord(h.lat, h.lng));
          if (hit) {
            resolvedLat = hit.lat;
            resolvedLng = hit.lng;
            if (resolvedCountryCode === 'GLOBAL' && hit.countryCode) {
              resolvedCountryCode = hit.countryCode.toUpperCase();
            }
          }
        } catch {
          // Nessun fallback forzato su Roma se offline
        }
      }

      let txId = '';
      if (paymentMethod === 'PI_SDK') {
        const payRes = await executePiSdkPayment({
          amount: pricing.currentPricePi,
          memo: `Apertura Vetrina Commerciante (${pricing.durationDays}gg): ${shopName.trim()}`,
          metadata: { role: 'commerciante', shopName: shopName.trim(), pricePi: pricing.currentPricePi },
          requireLivePiBrowser: true,
        });
        if (!payRes.success || !payRes.txId) {
          toast.error(payRes.error || 'Pagamento Pi SDK non completato. Usa Wallet Pi Non-Custodial o apri in Pi Browser.');
          return;
        }
        txId = payRes.txId;
      } else if (externalTxHash.trim().length >= 8) {
        txId = externalTxHash.trim();
      } else {
        const spent = spendMerchantPiBalance(pricing.currentPricePi, `Apertura vetrina ${shopName.trim()}`);
        if (!spent?.success) {
          toast.error(`Saldo Pi Wallet commerciante insufficiente (${pricing.currentPricePi} π richiesti).`);
          return;
        }
        txId = `PI-SHOP-${Date.now()}`;
      }

      const shopRecord = {
        id: `shop_${Date.now()}`,
        name: shopName.trim(),
        type: category,
        category,
        description: description.trim() || 'Attività commerciale locale abilitata ai pagamenti in Pi Coin (π).',
        city: city.trim(),
        countryCode: resolvedCountryCode,
        realAddress: address.trim(),
        ...(typeof resolvedLat === 'number' && typeof resolvedLng === 'number'
          ? { lat: resolvedLat, lng: resolvedLng }
          : {}),
        acceptsPi: true,
        acceptsBarter: true,
        isKYCVerified: true,
        isLocalSponsor: true,
        badge: 'Gold Verified',
        piTxId: txId,
        paidPi: pricing.currentPricePi,
        createdAt: new Date().toISOString(),
      };

      await publishShopToCloud(shopRecord).catch(() => false);
      if (onShopRegistered) onShopRegistered(shopRecord);
      toast.success(`🏪 Vetrina "${shopRecord.name}" attivata!`, {
        description: `Piano ${pricing.currentPricePi} π (sconto lancio 50% applicato).`,
      });
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md">
      <div className="w-full max-w-lg bg-zinc-950 rounded-3xl p-5 sm:p-6 text-white shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-amber-400 text-black flex items-center justify-center">
              <Store className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-white">Apri Vetrina Commerciante</h3>
              <p className="text-xs text-zinc-400">Listino territoriale in Pi Coin (π) con sconto 50%</p>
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
            <label className="block font-bold text-zinc-300 mb-1">Nome Negozio / Attività *</label>
            <input
              type="text"
              required
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              placeholder="Es. Bottega del Gusto Km 0"
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-zinc-800 text-white focus:outline-none focus:border-amber-400"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-zinc-300 mb-1">Categoria Attività</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-black border border-zinc-800 text-white focus:outline-none focus:border-amber-400"
              >
                {SHOP_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-zinc-300 mb-1">Città *</label>
              <input
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Es. Milano"
                className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-zinc-800 text-white focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-zinc-300 mb-1">Indirizzo Punto Ritiro</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Via / Piazza"
                className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-zinc-800 text-white focus:outline-none focus:border-amber-400"
              />
            </div>
            <div>
              <label className="block font-bold text-zinc-300 mb-1">Codice Paese (ISO)</label>
              <input
                type="text"
                maxLength={4}
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value.toUpperCase())}
                className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-zinc-800 text-white uppercase font-mono focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-zinc-300 mb-1">Descrizione Vetrina</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Prodotti principali, orari e ritiro diretto..."
              className="w-full px-3.5 py-2 rounded-xl bg-black border border-zinc-800 text-white focus:outline-none focus:border-amber-400 resize-none"
            />
          </div>

          <div className="p-3.5 rounded-2xl bg-zinc-900 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-amber-300 flex items-center gap-1.5">
                <Coins className="w-4 h-4" />
                Costo Apertura Mensile (Sconto 50%)
              </span>
              <div className="text-right font-mono">
                <span className="line-through text-zinc-500 mr-2">{pricing.listPricePi} π</span>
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
                Wallet Pi Non-Custodial
              </button>
            </div>

            {paymentMethod === 'PI_WALLET_NONCUSTODIAL' && (
              <input
                type="text"
                value={externalTxHash}
                onChange={(e) => setExternalTxHash(e.target.value)}
                placeholder="Opzionale: TX Hash Pi oppure usa saldo commerciante"
                className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-800 text-white font-mono"
              />
            )}
          </div>

          <div className="flex items-center gap-2 text-[11px] text-emerald-300">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Pagamento esclusivo in Pi Coin (π) senza commissioni fiat o valute esterne.</span>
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
              disabled={isSubmitting}
              className="min-h-[44px] flex-1 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-black font-black cursor-pointer flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isSubmitting ? 'Attivazione...' : `Attiva Vetrina (${pricing.currentPricePi} π)`}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default RegisterShopModal;
