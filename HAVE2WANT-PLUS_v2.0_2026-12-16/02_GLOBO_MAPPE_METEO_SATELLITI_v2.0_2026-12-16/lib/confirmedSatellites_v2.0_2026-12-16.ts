/**
 * CONFIRMED SATELLITES – HAVE2WANT PLUS
 * Elenco canonico dei 13 satelliti ufficiali confermati dal proprietario.
 * Fonte unica di verità per tutti i moduli che necessitano l'elenco completo.
 */

export type ConfirmedSatelliteId =
  | 'MAP_SAT'
  | 'METEO_SAT'
  | 'KM0_SAT'
  | 'GLOBAL_MARKET_SAT'
  | 'WORLD_PRODUCTS_SAT'
  | 'TRACKTRICK_SAT'
  | 'PI_CHAT_SAT'
  | 'SOCCORSO_SAT'
  | 'DEFIANCE_PULSE_SAT'
  | 'ACTIONFLOW_SAT'
  | 'EXTERNAL_MARKET_SAT'
  | 'CREATOR_ADS_SAT'
  | 'PUBLISH_STORE_SAT';

export interface ConfirmedSatellite {
  id: ConfirmedSatelliteId;
  orbitEngineId: ConfirmedSatelliteId;
  channel: string;
  name: string;
  codeName: string;
  icon: string;
  color: string;
  targetComponent: string;
  shortDescription: string;
  category: 'TERRITORIO' | 'METEO' | 'MERCATI' | 'COMUNICAZIONE' | 'COMUNITA';
}

export type ConfirmedSatelliteSpec = ConfirmedSatellite;

export const CONFIRMED_SATELLITES: ConfirmedSatellite[] = [
  {
    id: 'MAP_SAT',
    orbitEngineId: 'MAP_SAT',
    channel: 'MAP',
    name: 'MAPPA 3D — Navigazione & Territorio',
    codeName: 'Landsat 9',
    icon: '🗺️',
    color: '#06b6d4',
    targetComponent: 'MapView3DContainer',
    shortDescription: 'Mappa 3D, strade OSM, navigazione GPS, Stradario 360°, Webcam e Radar Prossimità.',
    category: 'TERRITORIO',
  },
  {
    id: 'METEO_SAT',
    orbitEngineId: 'METEO_SAT',
    channel: 'WEATHER',
    name: 'METEO LIVE — Globo Mondiale',
    codeName: 'GOES-18',
    icon: '🌦️',
    color: '#38bdf8',
    targetComponent: 'LiveWeatherModal',
    shortDescription: 'Previsioni Open-Meteo, venti, onde marine e precipitazioni radar RainViewer.',
    category: 'METEO',
  },
  {
    id: 'KM0_SAT',
    orbitEngineId: 'KM0_SAT',
    channel: 'KMZERO',
    name: 'KM 0 — Filiera Corta',
    codeName: 'SMAP',
    icon: '🌾',
    color: '#10b981',
    targetComponent: 'VetrinaKmZero',
    shortDescription: 'Produttori agricoli e ittici locali entro 100 km.',
    category: 'TERRITORIO',
  },
  {
    id: 'GLOBAL_MARKET_SAT',
    orbitEngineId: 'GLOBAL_MARKET_SAT',
    channel: 'SUPERMARKET',
    name: 'PRODOTTI DEL MONDO — Marketplace Interno',
    codeName: 'TDRS-13',
    icon: '🌍',
    color: '#a855f7',
    targetComponent: 'GlobalMarketplaceView',
    shortDescription: 'Marketplace internazionale, Baratto, Cerco, Lavoro P2P e ordini.',
    category: 'MERCATI',
  },
  {
    id: 'PI_CHAT_SAT',
    orbitEngineId: 'PI_CHAT_SAT',
    channel: 'CHAT',
    name: 'CHAT & VIDEOCHAT — Comunicazione Diretta',
    codeName: 'TDRS-12',
    icon: '💬',
    color: '#22c55e',
    targetComponent: 'PiChatUnifiedHub',
    shortDescription: 'Chat privata, note vocali, gruppi quartiere e videochiamata WebRTC gratuita.',
    category: 'COMUNICAZIONE',
  },
  {
    id: 'SOCCORSO_SAT',
    orbitEngineId: 'SOCCORSO_SAT',
    channel: 'EMERGENCY',
    name: 'SOCCORSO — Emergenze & Mutuo Aiuto',
    codeName: 'NOAA-20',
    icon: '🆘',
    color: '#ef4444',
    targetComponent: 'WorldEmergencyModal',
    shortDescription: 'Numeri di emergenza e soccorso mondiale immediato.',
    category: 'COMUNITA',
  },
  {
    id: 'DEFIANCE_PULSE_SAT',
    orbitEngineId: 'DEFIANCE_PULSE_SAT',
    channel: 'DEFIANCE_PULSE',
    name: 'DEFIANCE PULSE — Multimedia AI (Creator, Music, Video)',
    codeName: 'ISS (Zarya)',
    icon: '⚡',
    color: '#ec4899',
    targetComponent: 'DefiancePulseHub',
    shortDescription: 'Spazio Creator, Musica, Video e VideoCreator senza pubblicità commerciale.',
    category: 'COMUNICAZIONE',
  },
  {
    id: 'ACTIONFLOW_SAT',
    orbitEngineId: 'ACTIONFLOW_SAT',
    channel: 'ACTIONFLOW',
    name: 'ACTIONFLOW HUB — Portal App Esterne',
    codeName: 'TDRS-11',
    icon: '🎮',
    color: '#8b5cf6',
    targetComponent: 'ActionFlowHubModal',
    shortDescription: 'Bridge per 3 applicazioni esterne configurabili.',
    category: 'COMUNITA',
  },
  {
    id: 'EXTERNAL_MARKET_SAT',
    orbitEngineId: 'EXTERNAL_MARKET_SAT',
    channel: 'EXTERNAL',
    name: 'MARKETPLACE ESTERNI — Canali Esterni',
    codeName: 'AQUA',
    icon: '🛒',
    color: '#f97316',
    targetComponent: 'ExternalListings',
    shortDescription: 'Cataloghi esterni con regolamento esclusivamente in criptovalute.',
    category: 'MERCATI',
  },
  {
    id: 'CREATOR_ADS_SAT',
    orbitEngineId: 'CREATOR_ADS_SAT',
    channel: 'CREATOR_ADS',
    name: 'CREATOR ADS — Pubblicità VIP a Pagamento',
    codeName: 'TERRA',
    icon: '📢',
    color: '#ffd700',
    targetComponent: 'BusinessSponsorModal',
    shortDescription: 'Creazione e gestione spilli, banner video e volantini promozionali.',
    category: 'TERRITORIO',
  },
  {
    id: 'PUBLISH_STORE_SAT',
    orbitEngineId: 'PUBLISH_STORE_SAT',
    channel: 'PUBLISH_STORE',
    name: 'PUBLISH & STORE — Vetrina Pubblica',
    codeName: 'ICESAT-2',
    icon: '🏪',
    color: '#8b5cf6',
    targetComponent: 'MerchantDetailModal',
    shortDescription: 'Vetrina pubblica per negozi, professionisti e attività geolocalizzate sul globo.',
    category: 'TERRITORIO',
  },
  {
    id: 'WORLD_PRODUCTS_SAT',
    orbitEngineId: 'WORLD_PRODUCTS_SAT',
    channel: 'WORLD_PRODUCTS',
    name: 'PRODOTTI DEL MONDO — Catalogo Globale',
    codeName: 'SENTINEL-2A',
    icon: '📦',
    color: '#f59e0b',
    targetComponent: 'ProdottiMondoPage',
    shortDescription: 'Catalogo prodotti fisici globali con SKU/EAN, pagamenti diretti Pi e verifica Track & Trick.',
    category: 'MERCATI',
  },
  {
    id: 'TRACKTRICK_SAT',
    orbitEngineId: 'TRACKTRICK_SAT',
    channel: 'TRACKTRICK',
    name: 'TRACK & TRICK — Comparazione & Trasparenza',
    codeName: 'SENTINEL-2B',
    icon: '🛡️',
    color: '#fbbf24',
    targetComponent: 'TrackTrickPage',
    shortDescription: 'Confronto neutrale prezzi/codici, costi nascosti e trasparenza informativa commercianti.',
    category: 'COMUNITA',
  },
];

export const CONFIRMED_SATELLITE_TO_COMPONENT: Record<ConfirmedSatelliteId, string> = {
  MAP_SAT: 'MapView3DContainer',
  METEO_SAT: 'LiveWeatherModal',
  KM0_SAT: 'VetrinaKmZero',
  GLOBAL_MARKET_SAT: 'GlobalMarketplaceView',
  WORLD_PRODUCTS_SAT: 'ProdottiMondoPage',
  TRACKTRICK_SAT: 'TrackTrickPage',
  PI_CHAT_SAT: 'PiChatUnifiedHub',
  SOCCORSO_SAT: 'WorldEmergencyModal',
  DEFIANCE_PULSE_SAT: 'DefiancePulseHub',
  ACTIONFLOW_SAT: 'ActionFlowHubModal',
  EXTERNAL_MARKET_SAT: 'ExternalListings',
  CREATOR_ADS_SAT: 'BusinessSponsorModal',
  PUBLISH_STORE_SAT: 'MerchantDetailModal',
};

export function isConfirmedSatellite(id: string): id is ConfirmedSatelliteId {
  return CONFIRMED_SATELLITES.some((s) => s.id === id);
}

export function getConfirmedSatellite(id: ConfirmedSatelliteId): ConfirmedSatellite | undefined {
  return CONFIRMED_SATELLITES.find((s) => s.id === id);
}

export function getConfirmedSatelliteById(id: string): ConfirmedSatellite | undefined {
  return CONFIRMED_SATELLITES.find((s) => s.id === id || s.channel === id);
}
