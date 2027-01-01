/**
 * Catalogo gestito server-side HAVE2WANT PLUS (Fase 9).
 *
 * REGOLE DI SICUREZZA & CONFORMITA:
 *  - Fonte autoritativa unica lato server per SKU, regione/valuta valida delle Gift Card,
 *    micro-ricariche per mercati ad alta domanda Pi (PH, NG, ID, VN, IN, BR, ecc.),
 *    Hardware Wallet e Card Crypto/Prepagate gestite dall'Admin.
 *  - Prezzo in Pi (`amountPi`) calcolato ESCLUSIVAMENTE lato server in tempo reale
 *    tramite il feed CoinGecko ufficiale già presente (`../pricing/coingecko`) in sola lettura.
 *  - Supporta micro-importi < 1 π (es. ricariche frazionate da 0.15 π nei paesi emergenti).
 */

import { ceilToCent, getCountryPricing } from '../pricing/core';
import { getPiPrice, type PiPriceQuote } from '../pricing/coingecko';
import type { ExternalProductCategory } from './types';

export interface ManagedCatalogItem {
  id: string;
  title: string;
  subtitle: string;
  category: ExternalProductCategory;
  providerCode: string;
  regionCode: string; // ISO alpha-2 (es. 'PH', 'NG', 'IT', 'US') oppure 'GLOBAL'
  currencyCode: string; // Valuta reale dello store (es. 'PHP', 'NGN', 'IDR', 'USD', 'EUR')
  faceValueFiat: number;
  denominationLabel: string;
  priceUsd: number;
  deliveryType: 'CODE' | 'LINK' | 'CONFIRMATION' | 'SHIPMENT_TRACKING';
  requiresTargetRef?: boolean;
  targetRefHint?: string;
  isHighDemandEmerging?: boolean;
}

export interface PricedManagedCatalogItem extends ManagedCatalogItem {
  amountPi: number;
  piPriceUsd: number;
  piPriceSource: string;
  piPriceIsStale: boolean;
  countryName?: string;
}

export const MANAGED_CATALOG_ITEMS: readonly ManagedCatalogItem[] = [
  // Mercati emergenti ad alta domanda Pi — Micro-ricariche e Voucher reali (< 1 π / pochi π)
  {
    id: 'topup_ph_globe_50',
    title: 'Ricarica Mobile Filippine (Globe / Smart)',
    subtitle: 'Taglio piccolo 50 PHP · Attivazione su numero mobile PH',
    category: 'MOBILE_TOPUP',
    providerCode: 'GLOBE_PH',
    regionCode: 'PH',
    currencyCode: 'PHP',
    faceValueFiat: 50,
    denominationLabel: '50 PHP (Store Filippine)',
    priceUsd: 0.95,
    deliveryType: 'CONFIRMATION',
    requiresTargetRef: true,
    targetRefHint: '+63917xxxxxxx',
    isHighDemandEmerging: true,
  },
  {
    id: 'gift_ph_shopee_100',
    title: 'Shopee Filippine Voucher',
    subtitle: 'Valido solo su account Shopee PH (valuta PHP)',
    category: 'GIFT_CARD',
    providerCode: 'SHOPEE_PH',
    regionCode: 'PH',
    currencyCode: 'PHP',
    faceValueFiat: 100,
    denominationLabel: '100 PHP (PH Only)',
    priceUsd: 1.85,
    deliveryType: 'CODE',
    isHighDemandEmerging: true,
  },
  {
    id: 'topup_ng_mtn_1000',
    title: 'Ricarica Mobile Nigeria (MTN / Airtel)',
    subtitle: 'Airtime & Dati 1.000 NGN · Mercato Nigeria ad alta domanda Pi',
    category: 'MOBILE_TOPUP',
    providerCode: 'MTN_NG',
    regionCode: 'NG',
    currencyCode: 'NGN',
    faceValueFiat: 1000,
    denominationLabel: '1.000 NGN (Store Nigeria)',
    priceUsd: 0.72,
    deliveryType: 'CONFIRMATION',
    requiresTargetRef: true,
    targetRefHint: '+23480xxxxxxxx',
    isHighDemandEmerging: true,
  },
  {
    id: 'topup_id_telkomsel_25k',
    title: 'Pulsa & Dati Indonesia (Telkomsel / XL)',
    subtitle: 'Ricarica 25.000 IDR · Valida su rete mobile Indonesia',
    category: 'MOBILE_TOPUP',
    providerCode: 'TELKOMSEL_ID',
    regionCode: 'ID',
    currencyCode: 'IDR',
    faceValueFiat: 25000,
    denominationLabel: '25.000 IDR (ID Only)',
    priceUsd: 1.65,
    deliveryType: 'CONFIRMATION',
    requiresTargetRef: true,
    targetRefHint: '+62812xxxxxxxx',
    isHighDemandEmerging: true,
  },
  {
    id: 'gift_vn_viettel_50k',
    title: 'Ricarica & Data Vietnam (Viettel / Mobifone)',
    subtitle: 'Taglio 50.000 VND · Valido in Vietnam',
    category: 'MOBILE_TOPUP',
    providerCode: 'VIETTEL_VN',
    regionCode: 'VN',
    currencyCode: 'VND',
    faceValueFiat: 50000,
    denominationLabel: '50.000 VND (VN Only)',
    priceUsd: 2.05,
    deliveryType: 'CONFIRMATION',
    requiresTargetRef: true,
    targetRefHint: '+849xxxxxxxx',
    isHighDemandEmerging: true,
  },
  {
    id: 'gift_in_amazon_250',
    title: 'Amazon Pay India Gift Card',
    subtitle: 'Valida esclusivamente su Amazon.in (INR)',
    category: 'GIFT_CARD',
    providerCode: 'AMAZON_IN',
    regionCode: 'IN',
    currencyCode: 'INR',
    faceValueFiat: 250,
    denominationLabel: '250 INR (Amazon.in Only)',
    priceUsd: 3.10,
    deliveryType: 'CODE',
    isHighDemandEmerging: true,
  },
  {
    id: 'gift_br_ifood_30',
    title: 'Vale Presente Brasile (iFood / Uber BR)',
    subtitle: 'Valido solo in Brasile (BRL)',
    category: 'GIFT_CARD',
    providerCode: 'IFOOD_BR',
    regionCode: 'BR',
    currencyCode: 'BRL',
    faceValueFiat: 30,
    denominationLabel: '30 BRL (Brasile Only)',
    priceUsd: 5.50,
    deliveryType: 'CODE',
    isHighDemandEmerging: true,
  },
  // Gift Card & Ricariche internazionali + EU/US (regione e valuta dichiarate esplicitamente)
  {
    id: 'gift_us_amazon_10',
    title: 'Amazon.com US Gift Card',
    subtitle: 'Valida solo sullo store Amazon Stati Uniti (USD)',
    category: 'GIFT_CARD',
    providerCode: 'AMAZON_US',
    regionCode: 'US',
    currencyCode: 'USD',
    faceValueFiat: 10,
    denominationLabel: '10 USD (Amazon.com US)',
    priceUsd: 10.25,
    deliveryType: 'CODE',
  },
  {
    id: 'gift_it_amazon_15',
    title: 'Amazon.it Italia Buono Regalo',
    subtitle: 'Valido esclusivamente su Amazon.it (EUR)',
    category: 'GIFT_CARD',
    providerCode: 'AMAZON_IT',
    regionCode: 'IT',
    currencyCode: 'EUR',
    faceValueFiat: 15,
    denominationLabel: '15 EUR (Amazon.it Only)',
    priceUsd: 16.50,
    deliveryType: 'CODE',
  },
  {
    id: 'gift_eu_steam_10',
    title: 'Steam Wallet Digital Key (EUR)',
    subtitle: 'Riscattabile su account Steam regione Europa (EUR)',
    category: 'DIGITAL_VOUCHER',
    providerCode: 'STEAM_EU',
    regionCode: 'EU',
    currencyCode: 'EUR',
    faceValueFiat: 10,
    denominationLabel: '10 EUR (Steam EU)',
    priceUsd: 11.10,
    deliveryType: 'CODE',
  },
  {
    id: 'prepaid_global_crypto_25',
    title: 'Card Prepagata Digitale Globale (USD)',
    subtitle: 'Emissione gestita · Ricaricabile internazionale USD',
    category: 'DIGITAL_VOUCHER',
    providerCode: 'PREPAID_USD_25',
    regionCode: 'GLOBAL',
    currencyCode: 'USD',
    faceValueFiat: 25,
    denominationLabel: '25 USD (Multi-Country)',
    priceUsd: 26.50,
    deliveryType: 'CODE',
  },
  {
    id: 'hw_wallet_cold_global',
    title: 'Hardware Cold Wallet (Spedizione Internazionale)',
    subtitle: 'Dispositivo fisico sigillato · Tracking spedizione tracciabile',
    category: 'PHYSICAL_PRODUCT',
    providerCode: 'COLD_WALLET_HW',
    regionCode: 'GLOBAL',
    currencyCode: 'USD',
    faceValueFiat: 79,
    denominationLabel: '79 USD (Spedizione Globale)',
    priceUsd: 79.00,
    deliveryType: 'SHIPMENT_TRACKING',
    requiresTargetRef: true,
    targetRefHint: 'Citta e CAP consegna o contatto email',
  },
] as const;

const CATALOG_BY_ID = new Map<string, ManagedCatalogItem>(
  MANAGED_CATALOG_ITEMS.map((item) => [item.id, item])
);

export function getManagedCatalogItem(productId: unknown): ManagedCatalogItem | null {
  if (typeof productId !== 'string') return null;
  return CATALOG_BY_ID.get(productId.trim()) || null;
}

export function computeCatalogItemPiAmount(priceUsd: number, piPriceUsd: number): number {
  if (!Number.isFinite(priceUsd) || priceUsd <= 0) {
    throw new Error('Prezzo USD catalogo non valido.');
  }
  if (!Number.isFinite(piPriceUsd) || piPriceUsd <= 0) {
    throw new Error('Quotazione Pi USD non disponibile.');
  }
  return Math.max(0.01, ceilToCent(priceUsd / piPriceUsd));
}

export async function listPricedManagedCatalog(params: {
  countryCode?: string;
  getPiPriceImpl?: () => Promise<PiPriceQuote>;
} = {}): Promise<
  | {
      ok: true;
      piPriceUsd: number;
      piPriceSource: string;
      piPriceFetchedAt: string;
      piPriceIsStale: boolean;
      items: PricedManagedCatalogItem[];
    }
  | { ok: false; status: number; code: string; error: string }
> {
  let piQuote: PiPriceQuote;
  try {
    piQuote = await (params.getPiPriceImpl ? params.getPiPriceImpl() : getPiPrice());
  } catch (err: any) {
    return {
      ok: false,
      status: 503,
      code: 'PI_PRICE_UNAVAILABLE',
      error: err?.message || 'Quotazione live Pi non disponibile.',
    };
  }

  const normalizedCountry =
    typeof params.countryCode === 'string' && params.countryCode.trim()
      ? params.countryCode.trim().toUpperCase()
      : 'GLOBAL';

  const priced: PricedManagedCatalogItem[] = MANAGED_CATALOG_ITEMS.map((item) => {
    const countryMeta = item.regionCode !== 'GLOBAL' && item.regionCode !== 'EU'
      ? getCountryPricing(item.regionCode)
      : null;
    return {
      ...item,
      amountPi: computeCatalogItemPiAmount(item.priceUsd, piQuote.usd),
      piPriceUsd: piQuote.usd,
      piPriceSource: piQuote.source,
      piPriceIsStale: piQuote.isStale,
      ...(countryMeta ? { countryName: countryMeta.nameIt } : {}),
    };
  });

  // Priorita ordinamento: paese selezionato -> mercati emergenti ad alta domanda -> globale -> altri
  priced.sort((a, b) => {
    const score = (x: PricedManagedCatalogItem) => {
      if (normalizedCountry !== 'GLOBAL' && normalizedCountry !== 'ALL') {
        if (x.regionCode === normalizedCountry) return 0;
      }
      if (x.regionCode === 'GLOBAL') return 1;
      if (x.isHighDemandEmerging) return 2;
      return 3;
    };
    const diff = score(a) - score(b);
    return diff !== 0 ? diff : a.priceUsd - b.priceUsd;
  });

  return {
    ok: true,
    piPriceUsd: piQuote.usd,
    piPriceSource: piQuote.source,
    piPriceFetchedAt: piQuote.fetchedAt,
    piPriceIsStale: piQuote.isStale,
    items: priced,
  };
}
