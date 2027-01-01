// ============================================================================
// HAVE2WANT - MOTORE CATALOGO PRODOTTI FISICI GLOBALI IN PI COIN (π)
// ============================================================================
// Fornisce un catalogo internazionale di prodotti fisici reali con foto in alta
// definizione, prezzi in Pi Coin (π), codici SKU/EAN/Part Number e pagamento
// tramite Pi SDK 2.0 o Pi Wallet non-custodial. Zero EUR, zero USDT.

export interface GlobalProduct {
  id: string;
  title: string;
  category: 'tecnologia' | 'bricolage' | 'mobilita' | 'motori' | 'moda' | 'casa' | 'artigianato';
  categoryLabel: string;
  pricePi: number;
  formattedPrice: string;
  imageUrl: string;
  condition: 'Nuovo' | 'Ricondizionato Garantito' | 'Ottimo Stato';
  shipping: string;
  store: 'eBay Partner Network' | 'AliExpress Global' | 'Uquid Web3 Merchant';
  countryCode: string;
  rating: number;
  reviewsCount: number;
  rawUrl: string;
  sku: string;
  ean: string;
  partNumber: string;
  specifications: Record<string, string>;
  isPhysicalProduct: true;
}

export interface PartnerWalletConfig {
  payoutWalletAddress: string; // Indirizzo pubblico Pi Wallet non-custodial
  partnerTrackingId: string;   // Codice partner affiliate
  piPublicWallet: string;       // Public Key Pi Network
  network: 'PI_SDK' | 'PI_WALLET_NONCUSTODIAL';
  lastUpdated?: string;
}

const STORAGE_KEY = 'h2w_partner_wallet_config';

export function getPartnerWalletConfig(): PartnerWalletConfig {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      const validNetwork =
        parsed?.network === 'PI_SDK' || parsed?.network === 'PI_WALLET_NONCUSTODIAL'
          ? parsed.network
          : 'PI_WALLET_NONCUSTODIAL';
      return {
        payoutWalletAddress: typeof parsed?.payoutWalletAddress === 'string' ? parsed.payoutWalletAddress.trim() : '',
        partnerTrackingId: parsed?.partnerTrackingId || 'have2want_global',
        piPublicWallet: typeof parsed?.piPublicWallet === 'string' ? parsed.piPublicWallet.trim() : '',
        network: validNetwork,
        lastUpdated: parsed?.lastUpdated,
      };
    }
  } catch (e) {
    console.warn('Errore lettura config wallet partner:', e);
  }
  return {
    payoutWalletAddress: '',
    partnerTrackingId: 'have2want_global',
    piPublicWallet: '',
    network: 'PI_WALLET_NONCUSTODIAL',
  };
}

export function savePartnerWalletConfig(config: PartnerWalletConfig): void {
  try {
    config.lastUpdated = new Date().toISOString();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch (e) {
    console.error('Errore salvataggio config wallet partner:', e);
  }
}

export function buildMonetizedProductUrl(product: GlobalProduct, config?: PartnerWalletConfig): string {
  const currentConfig = config || getPartnerWalletConfig();
  const tag = currentConfig.partnerTrackingId || 'have2want_global';
  const walletPrefix = currentConfig.payoutWalletAddress.trim();

  if (product.store === 'eBay Partner Network') {
    const customPart = walletPrefix ? `&customid=${encodeURIComponent(walletPrefix.slice(0, 10))}` : '';
    return `${product.rawUrl}&campid=${encodeURIComponent(tag)}${customPart}`;
  }
  if (product.store === 'AliExpress Global') {
    const walletPart = walletPrefix ? `&wallet=${encodeURIComponent(walletPrefix.slice(0, 8))}` : '';
    return `${product.rawUrl}&sub_id=${encodeURIComponent(tag)}${walletPart}`;
  }
  return product.rawUrl;
}

export const GLOBAL_PHYSICAL_PRODUCTS: GlobalProduct[] = [
  {
    id: 'prod_tech_1',
    title: 'Apple iPhone 13 128GB Mezzanotte',
    category: 'tecnologia',
    categoryLabel: 'Telefonia & Informatica',
    pricePi: 77.8,
    formattedPrice: '77.80 π',
    imageUrl: 'https://images.unsplash.com/photo-1592750475338-74b7b21085ab?w=800&auto=format&fit=crop&q=80',
    condition: 'Ricondizionato Garantito',
    shipping: 'Spedizione Tracciata 24-48h con Corriere',
    store: 'eBay Partner Network',
    countryCode: 'GLOBAL',
    rating: 4.9,
    reviewsCount: 1420,
    rawUrl: 'https://www.ebay.com/sch/i.html?_nkw=iPhone+13+128GB+ricondizionato',
    sku: 'H2W-TECH-IP13-128',
    ean: '0194252707524',
    partNumber: 'MLPF3QL/A',
    specifications: { Memoria: '128 GB', Batteria: '100% Certificata', Garanzia: '12 Mesi' },
    isPhysicalProduct: true,
  },
  {
    id: 'prod_tech_2',
    title: 'Sony WH-1000XM4 Wireless ANC',
    category: 'tecnologia',
    categoryLabel: 'Audio & Gadget',
    pricePi: 43.9,
    formattedPrice: '43.90 π',
    imageUrl: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=800&auto=format&fit=crop&q=80',
    condition: 'Nuovo',
    shipping: 'Spedizione Espressa 24h Assicurata',
    store: 'eBay Partner Network',
    countryCode: 'GLOBAL',
    rating: 4.8,
    reviewsCount: 890,
    rawUrl: 'https://www.ebay.com/sch/i.html?_nkw=Sony+WH-1000XM4+wireless',
    sku: 'H2W-AUD-XM4-BLK',
    ean: '4548736112162',
    partNumber: 'WH1000XM4B.CE7',
    specifications: { Autonomia: '30 Ore', 'Cancellazione Rumore': 'Attiva Dual Sensor', Colore: 'Nero Opaco' },
    isPhysicalProduct: true,
  },
  {
    id: 'prod_tech_3',
    title: 'Samsung Galaxy Tab S9 FE 128GB',
    category: 'tecnologia',
    categoryLabel: 'Tablet & Studio',
    pricePi: 73.8,
    formattedPrice: '73.80 π',
    imageUrl: 'https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?w=800&auto=format&fit=crop&q=80',
    condition: 'Nuovo',
    shipping: 'Consegna Rapida 48h con Tracciamento',
    store: 'AliExpress Global',
    countryCode: 'GLOBAL',
    rating: 4.7,
    reviewsCount: 654,
    rawUrl: 'https://www.aliexpress.com/wholesale?SearchText=Samsung+Galaxy+Tab+S9+FE',
    sku: 'H2W-TAB-S9FE-128',
    ean: '8806095156545',
    partNumber: 'SM-X510NZAEEUE',
    specifications: { Schermo: '10.9 Pollici 90Hz', Pennino: 'S-Pen originale', Resistenza: 'IP68' },
    isPhysicalProduct: true,
  },
  {
    id: 'prod_brico_1',
    title: 'Trapano Percussione Brushless 18V',
    category: 'bricolage',
    categoryLabel: 'Bricolage & Utensili',
    pricePi: 18.0,
    formattedPrice: '18.00 π',
    imageUrl: 'https://images.unsplash.com/photo-1504148455328-c376907d081c?w=800&auto=format&fit=crop&q=80',
    condition: 'Nuovo',
    shipping: 'Consegna Diretta da Hub Regionale in 48h',
    store: 'AliExpress Global',
    countryCode: 'GLOBAL',
    rating: 4.9,
    reviewsCount: 2310,
    rawUrl: 'https://www.aliexpress.com/wholesale?SearchText=trapano+avvitatore+18v+brushless',
    sku: 'H2W-BRC-DRL-18V',
    ean: '3165140982108',
    partNumber: 'BL18-65NM-KIT2',
    specifications: { Motore: 'Brushless', Coppia: '65 Nm', Batterie: '2x Litio 18V' },
    isPhysicalProduct: true,
  },
  {
    id: 'prod_brico_2',
    title: 'Set Attrezzi Officina 158 Pezzi Cr-V',
    category: 'bricolage',
    categoryLabel: 'Officina & Meccanica',
    pricePi: 14.8,
    formattedPrice: '14.80 π',
    imageUrl: 'https://images.unsplash.com/photo-1581783342308-f792dbdd27c5?w=800&auto=format&fit=crop&q=80',
    condition: 'Nuovo',
    shipping: 'Spedizione Corriere Espresso 24-48h',
    store: 'eBay Partner Network',
    countryCode: 'GLOBAL',
    rating: 4.8,
    reviewsCount: 1120,
    rawUrl: 'https://www.ebay.com/sch/i.html?_nkw=valigia+attrezzi+158+pezzi+cromo+vanadio',
    sku: 'H2W-OFF-CRV-158',
    ean: '4003315715801',
    partNumber: 'CRV-158-PRO',
    specifications: { Pezzi: '158 Pezzi', Materiale: 'Acciaio Cromo-Vanadio', Cricchetti: '1/2" e 1/4"' },
    isPhysicalProduct: true,
  },
  {
    id: 'prod_brico_3',
    title: 'Smerigliatrice Angolare 125mm 900W',
    category: 'bricolage',
    categoryLabel: 'Bricolage & Utensili',
    pricePi: 10.4,
    formattedPrice: '10.40 π',
    imageUrl: 'https://images.unsplash.com/photo-1572981779307-38b8cabb2407?w=800&auto=format&fit=crop&q=80',
    condition: 'Nuovo',
    shipping: 'Spedizione 24-48h da Hub Locale',
    store: 'AliExpress Global',
    countryCode: 'GLOBAL',
    rating: 4.7,
    reviewsCount: 780,
    rawUrl: 'https://www.aliexpress.com/wholesale?SearchText=smerigliatrice+angolare+125mm',
    sku: 'H2W-BRC-GRD-125',
    ean: '4059952521251',
    partNumber: 'AG900-125D',
    specifications: { Potenza: '900 W', Disco: '125 mm', Protezione: 'Anti-riavvio' },
    isPhysicalProduct: true,
  },
  {
    id: 'prod_mobi_1',
    title: 'Mountain Bike 29" Shimano 21V',
    category: 'mobilita',
    categoryLabel: 'Ciclismo & Mobilità',
    pricePi: 59.8,
    formattedPrice: '59.80 π',
    imageUrl: 'https://images.unsplash.com/photo-1485965120184-e220f721d03e?w=800&auto=format&fit=crop&q=80',
    condition: 'Nuovo',
    shipping: 'Imballo Rinforzato con Corriere Tecnico',
    store: 'eBay Partner Network',
    countryCode: 'GLOBAL',
    rating: 4.8,
    reviewsCount: 432,
    rawUrl: 'https://www.ebay.com/sch/i.html?_nkw=mountain+bike+29+shimano',
    sku: 'H2W-MOB-MTB29',
    ean: '8051277002918',
    partNumber: 'MTB29-ALU-21S',
    specifications: { Ruote: '29 Pollici', Freni: 'Disco Meccanico', Forcella: '100mm' },
    isPhysicalProduct: true,
  },
  {
    id: 'prod_mobi_2',
    title: 'Monopattino Elettrico 350W 30Km',
    category: 'mobilita',
    categoryLabel: 'Mobilità Elettrica',
    pricePi: 47.0,
    formattedPrice: '47.00 π',
    imageUrl: 'https://images.unsplash.com/photo-1597733336794-12d05021d510?w=800&auto=format&fit=crop&q=80',
    condition: 'Nuovo',
    shipping: 'Spedizione Espressa 48h Certificata',
    store: 'AliExpress Global',
    countryCode: 'GLOBAL',
    rating: 4.7,
    reviewsCount: 965,
    rawUrl: 'https://www.aliexpress.com/wholesale?SearchText=monopattino+elettrico+350w+pieghevole',
    sku: 'H2W-MOB-ESC350',
    ean: '6934177743504',
    partNumber: 'ES350-FOLD-PRO',
    specifications: { Velocita: '25 km/h', Portata: '120 kg', Gomme: '8.5" Tubeless' },
    isPhysicalProduct: true,
  },
  {
    id: 'prod_moto_1',
    title: 'Avviatore Batteria Auto 12V 1500A',
    category: 'motori',
    categoryLabel: 'Ricambi Auto & Moto',
    pricePi: 13.6,
    formattedPrice: '13.60 π',
    imageUrl: 'https://images.unsplash.com/photo-1563720223185-11003d516935?w=800&auto=format&fit=crop&q=80',
    condition: 'Nuovo',
    shipping: 'Consegna 24h per Emergenze e Viaggi',
    store: 'AliExpress Global',
    countryCode: 'GLOBAL',
    rating: 4.9,
    reviewsCount: 3120,
    rawUrl: 'https://www.aliexpress.com/wholesale?SearchText=avviatore+batteria+auto+booster+1500a',
    sku: 'H2W-MOT-JMP1500',
    ean: '6971153015002',
    partNumber: 'JS-12V-1500A',
    specifications: { Picco: '1500 A', Motori: '6.0L Benzina / 4.0L Diesel', Porte: 'USB QC 3.0' },
    isPhysicalProduct: true,
  },
  {
    id: 'prod_moto_2',
    title: 'Scanner Diagnosi Auto OBD2 Pro',
    category: 'motori',
    categoryLabel: 'Diagnostica & Officina',
    pricePi: 7.9,
    formattedPrice: '7.90 π',
    imageUrl: 'https://images.unsplash.com/photo-1619642751034-765dfdf7c58e?w=800&auto=format&fit=crop&q=80',
    condition: 'Nuovo',
    shipping: 'Spedizione 24-48h Tracciata',
    store: 'eBay Partner Network',
    countryCode: 'GLOBAL',
    rating: 4.8,
    reviewsCount: 1450,
    rawUrl: 'https://www.ebay.com/sch/i.html?_nkw=diagnosi+auto+obd2+multimarca',
    sku: 'H2W-MOT-OBD2',
    ean: '6928824002019',
    partNumber: 'OBD2-V318-IT',
    specifications: { Compatibilita: 'Auto dal 2000+', Schermo: '2.8 Pollici', Lingua: 'Multilingua' },
    isPhysicalProduct: true,
  },
  {
    id: 'prod_moda_1',
    title: 'Giacca Tecnica Softshell Trekking',
    category: 'moda',
    categoryLabel: 'Abbigliamento & Outdoor',
    pricePi: 12.0,
    formattedPrice: '12.00 π',
    imageUrl: 'https://images.unsplash.com/photo-1544441893-675973e31985?w=800&auto=format&fit=crop&q=80',
    condition: 'Nuovo',
    shipping: 'Spedizione 48h con Reso Gratuito',
    store: 'AliExpress Global',
    countryCode: 'GLOBAL',
    rating: 4.8,
    reviewsCount: 812,
    rawUrl: 'https://www.aliexpress.com/wholesale?SearchText=giacca+softshell+impermeabile+trekking',
    sku: 'H2W-MOD-SHL10K',
    ean: '8058291041120',
    partNumber: 'SF-3L-WP10K',
    specifications: { Tessuto: 'Softshell 3 strati', Impermeabilita: '10.000 mm', Tasche: 'Termonastrate' },
    isPhysicalProduct: true,
  },
  {
    id: 'prod_moda_2',
    title: 'Zaino Tattico Modulare 45L MOLLE',
    category: 'moda',
    categoryLabel: 'Zaini & Viaggio',
    pricePi: 8.4,
    formattedPrice: '8.40 π',
    imageUrl: 'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=800&auto=format&fit=crop&q=80',
    condition: 'Nuovo',
    shipping: 'Spedizione Tracciata Express 24h',
    store: 'eBay Partner Network',
    countryCode: 'GLOBAL',
    rating: 4.9,
    reviewsCount: 2210,
    rawUrl: 'https://www.ebay.com/sch/i.html?_nkw=zaino+tattico+45+litri+molle',
    sku: 'H2W-MOD-BAG45L',
    ean: '4046872310454',
    partNumber: 'TAC-900D-45L',
    specifications: { Capienza: '45 Litri', Materiale: 'Nylon 900D Oxford', Cinghie: 'Ergonomiche' },
    isPhysicalProduct: true,
  },
  {
    id: 'prod_casa_1',
    title: 'Robot Aspirapolvere Laser LiDAR',
    category: 'casa',
    categoryLabel: 'Casa & Pulizia Smart',
    pricePi: 37.8,
    formattedPrice: '37.80 π',
    imageUrl: 'https://images.unsplash.com/photo-1518770660439-4636190af475?w=800&auto=format&fit=crop&q=80',
    condition: 'Nuovo',
    shipping: 'Consegna Espressa 48h da Hub Regionale',
    store: 'AliExpress Global',
    countryCode: 'GLOBAL',
    rating: 4.8,
    reviewsCount: 1740,
    rawUrl: 'https://www.aliexpress.com/wholesale?SearchText=robot+aspirapolvere+lavapavimenti+lidar',
    sku: 'H2W-CAS-LIDAR4K',
    ean: '6934177794001',
    partNumber: 'ROB-L4000-EU',
    specifications: { Aspirazione: '4000 Pa', Navigazione: 'Laser 3D', Controllo: 'App + Telecomando' },
    isPhysicalProduct: true,
  },
  {
    id: 'prod_casa_2',
    title: 'Idropulitrice 135 Bar 1800W',
    category: 'casa',
    categoryLabel: 'Giardino & Esterni',
    pricePi: 19.6,
    formattedPrice: '19.60 π',
    imageUrl: 'https://images.unsplash.com/photo-1584820927498-cfe5211fd8bf?w=800&auto=format&fit=crop&q=80',
    condition: 'Nuovo',
    shipping: 'Spedizione 24-48h con Imballo Protetto',
    store: 'eBay Partner Network',
    countryCode: 'GLOBAL',
    rating: 4.7,
    reviewsCount: 650,
    rawUrl: 'https://www.ebay.com/sch/i.html?_nkw=idropulitrice+135+bar+1800w',
    sku: 'H2W-CAS-PW135',
    ean: '4054278651354',
    partNumber: 'PW-135BAR-1800',
    specifications: { Pressione: '135 Bar Max', Portata: '420 l/h', Tubo: '6 Metri rinforzato' },
    isPhysicalProduct: true,
  },
  {
    id: 'prod_art_1',
    title: 'Miele di Acacia Artigianale 500 g',
    category: 'artigianato',
    categoryLabel: 'Miele & Dolci',
    pricePi: 6.4,
    formattedPrice: '6.40 π',
    imageUrl: 'https://images.unsplash.com/photo-1587049352846-4a222e784d38?w=800&auto=format&fit=crop&q=80',
    condition: 'Nuovo',
    shipping: 'Spedizione Tracciata 24-48h con Corriere',
    store: 'Uquid Web3 Merchant',
    countryCode: 'IT',
    rating: 4.9,
    reviewsCount: 312,
    rawUrl: 'https://www.uquid.com/it/search?q=miele+acacia+artigianale',
    sku: 'H2W-ART-MIE-500',
    ean: '8005550001015',
    partNumber: 'MIE-AC-500',
    specifications: { Formato: '500 g', Produzione: 'Artigianale', Filiera: 'Apicoltore locale' },
    isPhysicalProduct: true,
  },
  {
    id: 'prod_art_2',
    title: 'Salumi di Filiera - Selezione 1,2 kg',
    category: 'artigianato',
    categoryLabel: 'Salumi & Salumeria',
    pricePi: 24.5,
    formattedPrice: '24.50 π',
    imageUrl: 'https://images.unsplash.com/photo-1544025162-d76694265947?w=800&auto=format&fit=crop&q=80',
    condition: 'Nuovo',
    shipping: 'Spedizione Refrigerata 24-48h',
    store: 'Uquid Web3 Merchant',
    countryCode: 'IT',
    rating: 4.8,
    reviewsCount: 208,
    rawUrl: 'https://www.uquid.com/it/search?q=salumi+artigianali+selezione',
    sku: 'H2W-ART-SAL-1200',
    ean: '8005550001022',
    partNumber: 'SAL-FIL-12',
    specifications: { Peso: '1,2 kg', Stagionatura: 'Media 6-12 mesi', Confezione: 'Sottovuoto' },
    isPhysicalProduct: true,
  },
  {
    id: 'prod_art_3',
    title: 'Biscotti Artigianali al Burro 400 g',
    category: 'artigianato',
    categoryLabel: 'Biscotti & Forno',
    pricePi: 8.9,
    formattedPrice: '8.90 π',
    imageUrl: 'https://images.unsplash.com/photo-1499636136210-6f4ee915583e?w=800&auto=format&fit=crop&q=80',
    condition: 'Nuovo',
    shipping: 'Spedizione Tracciata 24-48h con Corriere',
    store: 'Uquid Web3 Merchant',
    countryCode: 'IT',
    rating: 4.7,
    reviewsCount: 174,
    rawUrl: 'https://www.uquid.com/it/search?q=biscotti+artigianali+burro',
    sku: 'H2W-ART-BIS-400',
    ean: '8005550001039',
    partNumber: 'BIS-BUR-400',
    specifications: { Formato: '400 g', Cottura: 'Forno a legna', Conservanti: 'Nessuno' },
    isPhysicalProduct: true,
  },
  {
    id: 'prod_art_4',
    title: 'Olio Extravergine di Oliva 1 L',
    category: 'artigianato',
    categoryLabel: 'Olio & Conserve',
    pricePi: 12.8,
    formattedPrice: '12.80 π',
    imageUrl: 'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=800&auto=format&fit=crop&q=80',
    condition: 'Nuovo',
    shipping: 'Spedizione Tracciata 24-48h con Corriere',
    store: 'Uquid Web3 Merchant',
    countryCode: 'IT',
    rating: 4.9,
    reviewsCount: 401,
    rawUrl: 'https://www.uquid.com/it/search?q=olio+extravergine+artigianale+1l',
    sku: 'H2W-ART-OLI-1000',
    ean: '8005550001046',
    partNumber: 'OLI-EV-1L',
    specifications: { Formato: '1 L', Estrazione: 'Freddo', Acidità: '0,3%' },
    isPhysicalProduct: true,
  },
];

export function searchGlobalProducts(query?: string, category?: string): GlobalProduct[] {
  let results = [...GLOBAL_PHYSICAL_PRODUCTS];
  if (category && category !== 'ALL') {
    results = results.filter((p) => p.category === category);
  }
  if (query && query.trim()) {
    const q = query.toLowerCase().trim();
    results = results.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.categoryLabel.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.ean.toLowerCase().includes(q) ||
        p.partNumber.toLowerCase().includes(q) ||
        Object.values(p.specifications).some((v) => v.toLowerCase().includes(q))
    );
  }
  return results;
}
