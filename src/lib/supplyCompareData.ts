import { GLOBAL_PHYSICAL_PRODUCTS, GlobalProduct } from './globalProductsCatalog';
import { calculateRealPiEquivalent } from './piRealPriceService';
import { calculateEcoFee } from './solidarityEconomy';
import { getCountryRadar } from './countryPortalsRadar';
import { getMarketplaces } from './externalMarketplaces';

export type SupplyChannelId =
  | 'H2W_P2P'
  | 'KM0_LOCALE'
  | 'VETRINA_PIN'
  | 'AMAZON_GLOBAL'
  | 'EBAY_PARTNER'
  | 'ALIEXPRESS_GLOBAL'
  | 'PORTALI_PAESE';

export type SupplyCriterionId =
  | 'priceEstimate'
  | 'platformFees'
  | 'settlementMethod'
  | 'barterSupport'
  | 'localPresence'
  | 'deliverySpeed'
  | 'reputationCheck'
  | 'privacyLevel'
  | 'sustainability'
  | 'destinationChannel';

export interface SupplyChannelDef {
  id: SupplyChannelId;
  order: number;
  name: string;
  shortName: string;
  scope: 'INTERNO_H2W' | 'TERRITORIO_H2W' | 'ESTERNO';
  targetHorizontalIndex: 1 | 5 | 7 | 8;
  accentColor: string;
}

export interface SupplyCriterionDef {
  id: SupplyCriterionId;
  order: number;
  label: string;
  shortLabel: string;
}

export interface ChannelComparisonRow {
  channel: SupplyChannelDef;
  isAvailableForProduct: boolean;
  values: Record<SupplyCriterionId, string>;
}

export interface ProductChannelComparisonResult {
  product: GlobalProduct;
  countryCode: string;
  countryLabel: string;
  localPortalNames: string[];
  basePiFormatted: string;
  rows: ChannelComparisonRow[];
}

// Esattamente 7 canali come da Direttiva Master H2W 1.1
export const SUPPLY_COMPARE_CHANNELS: readonly SupplyChannelDef[] = [
  {
    id: 'H2W_P2P',
    order: 1,
    name: 'Marketplace Interno H2W',
    shortName: 'Interno H2W',
    scope: 'INTERNO_H2W',
    targetHorizontalIndex: 5,
    accentColor: '#10b981',
  },
  {
    id: 'KM0_LOCALE',
    order: 2,
    name: 'Filiera Km 0 Locale',
    shortName: 'Km 0',
    scope: 'TERRITORIO_H2W',
    targetHorizontalIndex: 8,
    accentColor: '#22c55e',
  },
  {
    id: 'VETRINA_PIN',
    order: 3,
    name: 'Esercenti & Botteghe PIN',
    shortName: 'Vetrina PIN',
    scope: 'TERRITORIO_H2W',
    targetHorizontalIndex: 1,
    accentColor: '#8b5cf6',
  },
  {
    id: 'AMAZON_GLOBAL',
    order: 4,
    name: 'Amazon Global',
    shortName: 'Amazon',
    scope: 'ESTERNO',
    targetHorizontalIndex: 7,
    accentColor: '#f97316',
  },
  {
    id: 'EBAY_PARTNER',
    order: 5,
    name: 'eBay Network',
    shortName: 'eBay',
    scope: 'ESTERNO',
    targetHorizontalIndex: 7,
    accentColor: '#eab308',
  },
  {
    id: 'ALIEXPRESS_GLOBAL',
    order: 6,
    name: 'AliExpress Global',
    shortName: 'AliExpress',
    scope: 'ESTERNO',
    targetHorizontalIndex: 7,
    accentColor: '#fb7185',
  },
  {
    id: 'PORTALI_PAESE',
    order: 7,
    name: 'Portali Territoriali Paese',
    shortName: 'Portali Paese',
    scope: 'ESTERNO',
    targetHorizontalIndex: 7,
    accentColor: '#38bdf8',
  },
] as const;

// Esattamente 10 voci essenziali come da Direttiva Master H2W 1.1
export const SUPPLY_COMPARE_CRITERIA: readonly SupplyCriterionDef[] = [
  { id: 'priceEstimate', order: 1, label: 'Prezzo Stimato (π / Rif.)', shortLabel: 'Prezzo' },
  { id: 'platformFees', order: 2, label: 'Costi & Commissioni', shortLabel: 'Commissioni' },
  { id: 'settlementMethod', order: 3, label: 'Modalità di Regolamento', shortLabel: 'Pagamento' },
  { id: 'barterSupport', order: 4, label: 'Baratto & Scambio Diretto', shortLabel: 'Baratto' },
  { id: 'localPresence', order: 5, label: 'Presenza sul Territorio', shortLabel: 'Territorio' },
  { id: 'deliverySpeed', order: 6, label: 'Tempi & Disponibilità', shortLabel: 'Consegna' },
  { id: 'reputationCheck', order: 7, label: 'Verifica & Reputazione', shortLabel: 'Verifica' },
  { id: 'privacyLevel', order: 8, label: 'Tutela Privacy Dati', shortLabel: 'Privacy' },
  { id: 'sustainability', order: 9, label: 'Impatto Sostenibile & Riuso', shortLabel: 'Sostenibilità' },
  { id: 'destinationChannel', order: 10, label: 'Canale di Destinazione', shortLabel: 'Canale' },
] as const;

export function buildProductChannelComparison(
  productId?: string,
  countryCode = 'IT'
): ProductChannelComparisonResult {
  const product =
    GLOBAL_PHYSICAL_PRODUCTS.find((p) => p.id === productId) || GLOBAL_PHYSICAL_PRODUCTS[0];

  const normalizedCountry = (countryCode || 'IT').toUpperCase();
  const radar = getCountryRadar(normalizedCountry === 'GLOBAL' ? 'IT' : normalizedCountry);
  const countryMarketplaces = getMarketplaces(normalizedCountry);
  const localPortalNames = radar.mainExchangePortals.map((p) => p.name);

  const piEquiv = calculateRealPiEquivalent(product.priceEur, 'EUR');
  const eco = calculateEcoFee(piEquiv.piAmount);
  const isFreshOrArtisan = product.category === 'casa' || product.category === 'bricolage';

  const amazonLabel =
    countryMarketplaces.find((m) => m.id.includes('amazon'))?.name || 'Amazon Global';
  const ebayLabel =
    countryMarketplaces.find((m) => m.id.includes('ebay'))?.name || 'eBay Partner';

  const rows: ChannelComparisonRow[] = SUPPLY_COMPARE_CHANNELS.map((channel) => {
    switch (channel.id) {
      case 'H2W_P2P':
        return {
          channel,
          isAvailableForProduct: true,
          values: {
            priceEstimate: `${piEquiv.formattedPi} (rif. ${product.formattedPrice})`,
            platformFees: `0% baratto/cerco · ${(eco.percentage * 100).toFixed(1)}% eco-fee (${eco.ecoFeePi.toFixed(2)} π)`,
            settlementMethod: 'Pi Network (π) o Baratto P2P non-custodial',
            barterSupport: 'Sì: scambio beni/competenze senza denaro',
            localPresence: 'Prossimità locale P2P o zona scelta',
            deliverySpeed: 'Incontro diretto o spedizione concordata',
            reputationCheck: 'Pioneer verificato + storico Trust Score',
            privacyLevel: 'Centroide ~2.5 km · Zero tracking esterno',
            sustainability: 'Alta: riuso diretto e zero imballi superflui',
            destinationChannel: 'Marketplace Interno (Settore 6)',
          },
        };

      case 'KM0_LOCALE':
        return {
          channel,
          isAvailableForProduct: isFreshOrArtisan,
          values: {
            priceEstimate: isFreshOrArtisan
              ? `${Math.max(1, Number((piEquiv.piAmount * 0.92).toFixed(2)))} π (stima locale)`
              : 'Dedicato a filiera agricola / artigianale',
            platformFees: '0% su ritiro QR in azienda',
            settlementMethod: 'Pi Network (π) con codice QR ritiro',
            barterSupport: 'Concordabile con il produttore locale',
            localPresence: 'Diretta sul fondo / laboratorio del territorio',
            deliverySpeed: 'Ritiro in giornata sul posto',
            reputationCheck: 'Produttore Km 0 + coordinate verificate',
            privacyLevel: 'Centroide zona · Contatto diretto in app',
            sustainability: 'Massima: filiera corta a Km 0',
            destinationChannel: 'Km 0 (Settore 9)',
          },
        };

      case 'VETRINA_PIN':
        return {
          channel,
          isAvailableForProduct: true,
          values: {
            priceEstimate: `${piEquiv.formattedPi} (tariffa negozio)`,
            platformFees: '0% all’acquirente in negozio',
            settlementMethod: 'Pi Network (π) in cassa o saldo diretto',
            barterSupport: 'No, vendita al dettaglio / promo',
            localPresence: 'Negozio fisico geolocalizzato sul Globo 3D',
            deliverySpeed: 'Disponibilità immediata in bottega',
            reputationCheck: 'Vetrina Verificata + recensioni reali',
            privacyLevel: 'Nessuna condivisione posizione utente',
            sustainability: 'Media-Alta: commercio di quartiere',
            destinationChannel: 'Vetrina PIN (Settore 2)',
          },
        };

      case 'AMAZON_GLOBAL':
        return {
          channel,
          isAvailableForProduct: true,
          values: {
            priceEstimate: `${product.formattedPrice} (~${piEquiv.formattedPi})`,
            platformFees: 'Incluse nel listino rivenditore',
            settlementMethod: 'Checkout esterno su portale Amazon',
            barterSupport: 'No',
            localPresence: 'Logistica centralizzata internazionale',
            deliverySpeed: '24-48h con corriere espresso',
            reputationCheck: `${product.rating.toFixed(1)}★ (${product.reviewsCount} recensioni)`,
            privacyLevel: 'Soggetto a policy portale esterno',
            sustainability: 'Standard: spedizione imballata',
            destinationChannel: `${amazonLabel} · Market Esterni (Settore 8)`,
          },
        };

      case 'EBAY_PARTNER':
        return {
          channel,
          isAvailableForProduct: true,
          values: {
            priceEstimate: `${product.formattedPrice} (~${piEquiv.formattedPi})`,
            platformFees: 'Tag Partner H2W non invasivo',
            settlementMethod: 'Checkout esterno su eBay Network',
            barterSupport: 'No (aste o compra subito)',
            localPresence: 'Venditori internazionali / ricondizionato',
            deliverySpeed: product.shipping,
            reputationCheck: `${product.condition} · Feedback verificato`,
            privacyLevel: 'Soggetto a policy eBay esterna',
            sustainability:
              product.condition === 'Ricondizionato Garantito'
                ? 'Alta: ricondizionato garantito'
                : 'Standard: spedizione corriere',
            destinationChannel: `${ebayLabel} · Market Esterni (Settore 8)`,
          },
        };

      case 'ALIEXPRESS_GLOBAL':
        return {
          channel,
          isAvailableForProduct: true,
          values: {
            priceEstimate: `${(product.priceEur * 0.94).toFixed(2)} € (stima import)`,
            platformFees: 'Incluse nel fornitore globale',
            settlementMethod: 'Checkout esterno su AliExpress',
            barterSupport: 'No',
            localPresence: 'Magazzini esteri o hub UE',
            deliverySpeed: '48h Hub UE / 5-12gg internazionale',
            reputationCheck: 'Valutazione venditore fornitore',
            privacyLevel: 'Soggetto a policy AliExpress esterna',
            sustainability: 'Media-Bassa su tratte lunghe',
            destinationChannel: 'AliExpress · Market Esterni (Settore 8)',
          },
        };

      case 'PORTALI_PAESE':
        return {
          channel,
          isAvailableForProduct: true,
          values: {
            priceEstimate: `Variabile usato ${radar.countryName} (~${piEquiv.formattedPi} rif.)`,
            platformFees: 'Dipende dal portale locale',
            settlementMethod: radar.preferredPaymentMethods.slice(0, 2).join(' / '),
            barterSupport: 'Possibile in chat su portali annunci',
            localPresence: `${radar.flag} ${localPortalNames.slice(0, 2).join(', ')}`,
            deliverySpeed: 'Scambio a mano o spedizione portale',
            reputationCheck: 'Profili esterni locali non verificati H2W',
            privacyLevel: 'Policy esterna del portale selezionato',
            sustainability: 'Alta: mercato second-hand nazionale',
            destinationChannel: 'Radar Portali · Market Esterni (Settore 8)',
          },
        };
    }
  });

  return {
    product,
    countryCode: normalizedCountry,
    countryLabel: `${radar.flag} ${radar.countryName}`,
    localPortalNames,
    basePiFormatted: piEquiv.formattedPi,
    rows,
  };
}
