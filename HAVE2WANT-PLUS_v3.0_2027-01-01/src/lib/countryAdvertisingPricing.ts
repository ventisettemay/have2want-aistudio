/**
 * Country Advertising Pricing Engine – HAVE2WANT PLUS
 *
 * Sistema tariffario configurabile per Paese, tipologia di inserzione e durata
 * (Giornaliera, Settimanale, Mensile), espresso esclusivamente in Pi Coin (π)
 * con sconto lancio 50% (coefficiente 0.50).
 * Pagamenti supportati esclusivamente in Pi Coin (π):
 *   - Pi SDK 2.0 (PI_SDK)
 *   - Pi Wallet Non-Custodial (PI_WALLET_NONCUSTODIAL)
 *   - Pi Ad Network (PI_AD_NETWORK)
 * Zero EUR, zero USDT, zero punti e zero valute fiat tradizionali.
 */

export type AdPlacementType = 'EXTERNAL_GLOBE_PIN' | 'INTERNAL_LISTING_AD' | 'CREATOR_PROMO' | 'AUDIO_SPOT';
export type AdDurationTier = 'DAILY' | 'WEEKLY' | 'MONTHLY';
export type CryptoPaymentMethod =
  | 'PI_SDK'
  | 'PI_WALLET_NONCUSTODIAL'
  | 'PI_AD_NETWORK';

export interface AdTypeCatalogMeta {
  type: AdPlacementType;
  label: string;
  shortLabel: string;
  description: string;
  marketMultiplier: number; // Relativo allo spillo geografico 3D (1.0x)
}

export const AD_PLACEMENT_CATALOG: Record<AdPlacementType, AdTypeCatalogMeta> = {
  EXTERNAL_GLOBE_PIN: {
    type: 'EXTERNAL_GLOBE_PIN',
    label: 'Spilla Pubblicitaria Globo 3D & Mappa Urbana',
    shortLabel: 'Spilla Mappa 3D',
    description: 'Pin animato su Globo 3D e Mappa Urbana con scheda vetrina, volantino e navigazione OSRM.',
    marketMultiplier: 1.0,
  },
  INTERNAL_LISTING_AD: {
    type: 'INTERNAL_LISTING_AD',
    label: 'Inserzione Evidenziata Vetrina & Ricerca',
    shortLabel: 'Vetrina Interna',
    description: 'Posizionamento prioritario nei risultati Marketplace, Km 0 e rotazione territoriale.',
    marketMultiplier: 0.65,
  },
  CREATOR_PROMO: {
    type: 'CREATOR_PROMO',
    label: 'Promozione Creator & Defiance Pulse',
    shortLabel: 'Creator Pulse',
    description: 'Spinta audio/video e vetrina creator nelle 4 sezioni di Defiance Pulse.',
    marketMultiplier: 0.85,
  },
  AUDIO_SPOT: {
    type: 'AUDIO_SPOT',
    label: 'Spot Audio Vocale & Radio Comunitaria H2W',
    shortLabel: 'Spot Radio H2W',
    description: 'Messa in onda a rotazione nella Radio Comunitaria H2W con voce AI adattiva e musica libera da diritti.',
    marketMultiplier: 0.70,
  },
};

export const CRYPTO_PAYMENT_METHODS_META: Record<
  CryptoPaymentMethod,
  {
    id: CryptoPaymentMethod;
    label: string;
    networkBadge: string;
    isCryptoOnly: true;
    description: string;
  }
> = {
  PI_SDK: {
    id: 'PI_SDK',
    label: 'Pi Coin (Pi SDK 2.0)',
    networkBadge: 'Pi Mainnet / Testnet',
    isCryptoOnly: true,
    description: 'Pagamento diretto non-custodial tramite Pi Browser / Pi SDK 2.0.',
  },
  PI_WALLET_NONCUSTODIAL: {
    id: 'PI_WALLET_NONCUSTODIAL',
    label: 'Pi Wallet Non-Custodial',
    networkBadge: 'Pi Blockchain Direct',
    isCryptoOnly: true,
    description: 'Regolamento diretto dal tuo Pi Wallet non-custodial o saldo esercente in π.',
  },
  PI_AD_NETWORK: {
    id: 'PI_AD_NETWORK',
    label: 'Pi Ad Network (π)',
    networkBadge: 'Pi Ads Ecosystem',
    isCryptoOnly: true,
    description: 'Compensazione tramite impressioni e crediti ecosistemici Pi Ad Network in π.',
  },
};

// Sconto lancio territoriale 50% (0.50 del listino pieno in Pi Coin)
export const DEFAULT_LAUNCH_COEFFICIENT = 0.5;
const STORAGE_LAUNCH_COEFF_KEY = 'h2w_ad_launch_coefficient_v2';

export function getConfiguredLaunchCoefficient(): number {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_LAUNCH_COEFFICIENT;
    const raw = localStorage.getItem(STORAGE_LAUNCH_COEFF_KEY);
    if (!raw) return DEFAULT_LAUNCH_COEFFICIENT;
    const num = Number(raw);
    if (Number.isFinite(num) && num >= 0.1 && num <= 1.0) {
      return Math.round(num * 100) / 100;
    }
    return DEFAULT_LAUNCH_COEFFICIENT;
  } catch {
    return DEFAULT_LAUNCH_COEFFICIENT;
  }
}

export function setConfiguredLaunchCoefficient(coeff: number): number {
  const clamped = Math.max(0.1, Math.min(1.0, Math.round((Number(coeff) || DEFAULT_LAUNCH_COEFFICIENT) * 100) / 100));
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_LAUNCH_COEFF_KEY, String(clamped));
    }
  } catch {
    // ignore storage errors
  }
  return clamped;
}

export interface CountryPricingTier {
  countryCode: string;
  countryName: string;
  currencyCode: 'PI';
  currencySymbol: 'π';
  fullListPricePi: number;
}

export const COUNTRY_PRICING_CATALOG: Record<string, CountryPricingTier> = {
  IT: {
    countryCode: 'IT',
    countryName: 'Italia',
    currencyCode: 'PI',
    currencySymbol: 'π',
    fullListPricePi: 100,
  },
  US: {
    countryCode: 'US',
    countryName: 'United States',
    currencyCode: 'PI',
    currencySymbol: 'π',
    fullListPricePi: 100,
  },
  GB: {
    countryCode: 'GB',
    countryName: 'United Kingdom',
    currencyCode: 'PI',
    currencySymbol: 'π',
    fullListPricePi: 105,
  },
  FR: {
    countryCode: 'FR',
    countryName: 'France',
    currencyCode: 'PI',
    currencySymbol: 'π',
    fullListPricePi: 100,
  },
  DE: {
    countryCode: 'DE',
    countryName: 'Deutschland',
    currencyCode: 'PI',
    currencySymbol: 'π',
    fullListPricePi: 110,
  },
  ES: {
    countryCode: 'ES',
    countryName: 'España',
    currencyCode: 'PI',
    currencySymbol: 'π',
    fullListPricePi: 95,
  },
  JP: {
    countryCode: 'JP',
    countryName: 'Japan',
    currencyCode: 'PI',
    currencySymbol: 'π',
    fullListPricePi: 105,
  },
  IN: {
    countryCode: 'IN',
    countryName: 'India',
    currencyCode: 'PI',
    currencySymbol: 'π',
    fullListPricePi: 50,
  },
  BR: {
    countryCode: 'BR',
    countryName: 'Brasil',
    currencyCode: 'PI',
    currencySymbol: 'π',
    fullListPricePi: 60,
  },
  CN: {
    countryCode: 'CN',
    countryName: 'China',
    currencyCode: 'PI',
    currencySymbol: 'π',
    fullListPricePi: 100,
  },
  GLOBAL: {
    countryCode: 'GLOBAL',
    countryName: 'Internazionale',
    currencyCode: 'PI',
    currencySymbol: 'π',
    fullListPricePi: 100,
  },
};

export interface WeeklyPricingResult {
  countryCode: string;
  countryName: string;
  currencySymbol: 'π';
  durationDays: number;
  durationLabel: string;
  durationTier: AdDurationTier;
  adType: AdPlacementType;
  adTypeLabel: string;
  listPricePi: number;
  currentPricePi: number;
  discountPercent: number;
  appliedCoefficient: number;
  weeklyViews: number;
  trafficTierLabel: string;
  supportedPaymentMethods: CryptoPaymentMethod[];
  isTestnet: boolean;
}

const DURATION_META: Record<AdDurationTier, { days: number; label: string; factor: number }> = {
  DAILY: { days: 1, label: 'Giornaliera (24 ore)', factor: 0.2 },
  WEEKLY: { days: 7, label: 'Settimanale (7 giorni)', factor: 1.0 },
  MONTHLY: { days: 30, label: 'Mensile (30 giorni)', factor: 3.6 },
};

/**
 * Calcola il listino territoriale in Pi Coin (π) con sconto 50% di lancio (0.50).
 */
export function getCountryAdPricingByType(
  countryCodeInput: string = 'GLOBAL',
  adType: AdPlacementType = 'EXTERNAL_GLOBE_PIN',
  durationTier: AdDurationTier = 'WEEKLY',
  customCoefficient?: number,
  simulatedViews?: number
): WeeklyPricingResult {
  const code = (countryCodeInput || 'GLOBAL').toUpperCase();
  const tier = COUNTRY_PRICING_CATALOG[code] || COUNTRY_PRICING_CATALOG.GLOBAL;
  const adMeta = AD_PLACEMENT_CATALOG[adType] || AD_PLACEMENT_CATALOG.EXTERNAL_GLOBE_PIN;
  const durMeta = DURATION_META[durationTier] || DURATION_META.WEEKLY;

  const views = typeof simulatedViews === 'number' ? simulatedViews : 450;
  const defaultLaunchCoeff = getConfiguredLaunchCoefficient();

  let coefficient = defaultLaunchCoeff;
  let trafficTierLabel = `Sconto Lancio Territoriale (-${Math.round((1 - defaultLaunchCoeff) * 100)}%)`;

  if (typeof customCoefficient === 'number' && Number.isFinite(customCoefficient)) {
    coefficient = Math.max(0.1, Math.min(1.0, customCoefficient));
    trafficTierLabel = `Listino territoriale ${Math.round(coefficient * 100)}% (-${Math.round((1 - coefficient) * 100)}%)`;
  } else if (views >= 50000) {
    coefficient = 1.0;
    trafficTierLabel = 'Alta affluenza';
  } else if (views >= 10000) {
    coefficient = 0.8;
    trafficTierLabel = 'Traffico consolidato (-20%)';
  } else if (views >= 1000) {
    coefficient = 0.5;
    trafficTierLabel = 'Sconto Lancio Territoriale (-50%)';
  }

  const listPricePi = Math.max(
    1,
    Math.round(tier.fullListPricePi * adMeta.marketMultiplier * durMeta.factor)
  );
  const currentPricePi = Math.max(
    1,
    Math.round(listPricePi * coefficient * 10) / 10
  );
  const discountPercent = Math.max(0, Math.round((1 - currentPricePi / listPricePi) * 100));

  return {
    countryCode: tier.countryCode,
    countryName: tier.countryName,
    currencySymbol: 'π',
    durationDays: durMeta.days,
    durationLabel: durMeta.label,
    durationTier,
    adType,
    adTypeLabel: adMeta.label,
    listPricePi,
    currentPricePi,
    discountPercent,
    appliedCoefficient: coefficient,
    weeklyViews: views,
    trafficTierLabel,
    supportedPaymentMethods: [
      'PI_SDK',
      'PI_WALLET_NONCUSTODIAL',
      'PI_AD_NETWORK',
    ],
    isTestnet: true,
  };
}

/**
 * Funzione retrocompatibile per il prezzo settimanale base in Pi Coin (π).
 */
export function getWeeklyAdvertisingPrice(
  countryCodeInput: string = 'GLOBAL',
  simulatedViews?: number
): WeeklyPricingResult {
  return getCountryAdPricingByType(
    countryCodeInput,
    'EXTERNAL_GLOBE_PIN',
    'WEEKLY',
    undefined,
    simulatedViews
  );
}
