// Modulo Gateway Collegamenti Esterni & Servizi Reali nel Mondo
// ZERO archiviazione di dati pesanti terzi: solo routing verso fonti ufficiali dirette
// Gratuito, leggero, senza API a pagamento.

import { isValidCoord } from './worldAtlas';

export const ExternalPlaceService = {};
export interface ExternalPlaceService {
  id: string;
  name: string;
  category: 'supermarket_flyer' | 'nightlife' | 'event_fair' | 'locker' | 'pro_ethical';
  categoryLabel: string;
  badge?: string;
  lat: number;
  lng: number;
  address: string;
  city: string;
  countryCode: string;

  // Collegamento esterno UFFICIALE diretto
  externalLink: string;
  externalLinkText: string;

  // Link Navigatore nativo smartphone (Costo Zero, apre Google Maps o Apple Maps)
  navigationUrl: string;

  description: string;
  promoOrSpecial?: string;
  promo?: string;
  hours?: string;
}

// Generatore link Google Maps gratuito per navigatore turn-by-turn nativo
export function getDirectTurnByTurnUrl(lat: number, lng: number, placeName = '') {
  if (!isValidCoord(lat, lng)) {
    return placeName
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(placeName)}`
      : 'https://www.google.com/maps';
  }
  const query = placeName ? encodeURIComponent(`${placeName} @${lat},${lng}`) : `${lat},${lng}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&query=${query}`;
}

// Numeri Utili Internazionali (Chiamata Diretta tel: senza database interno)
export type EmergencyVisualKind =
  | 'universal'
  | 'medical'
  | 'police'
  | 'fire'
  | 'helpline'
  | 'coastguard'
  | 'forest'
  | 'finance'
  | 'child'
  | 'roadside'
  | 'poison'
  | 'non_emergency_medical';

export interface EmergencyServiceEntry {
  id: string;
  number: string;
  title: string;
  subtitle: string;
  kind: EmergencyVisualKind;
}

export interface CountryEmergencyNumbers {
  countryCode: string;
  countryName: string;
  flag: string;
  universalEmergency: string;
  medicalEmergency: string;
  police: string;
  firefighters: string;
  crisisOrWomenHelpline: string;
  officialEmergencyPortal: string;
  services: EmergencyServiceEntry[];
}

export const WORLD_EMERGENCY_SERVICES: Record<string, CountryEmergencyNumbers> = {
  IT: {
    countryCode: 'IT', countryName: 'Italia', flag: '🇮🇹',
    universalEmergency: '112', medicalEmergency: '118', police: '113', firefighters: '115',
    crisisOrWomenHelpline: '1522', officialEmergencyPortal: 'https://www.carabinieri.it/in-vostro-aiuto/emergenze',
    services: [
      { id: 'it-112', number: '112', title: 'Numero Unico Emergenze / Carabinieri', subtitle: 'Coordinamento emergenze, Carabinieri e pronto intervento 24/7', kind: 'universal' },
      { id: 'it-113', number: '113', title: 'Polizia di Stato', subtitle: 'Ordine pubblico, sicurezza cittadina e soccorso immediato', kind: 'police' },
      { id: 'it-118', number: '118', title: 'Emergenza Sanitaria / Ambulanza', subtitle: 'Pronto intervento medico e soccorso sanitario urgente', kind: 'medical' },
      { id: 'it-115', number: '115', title: 'Vigili del Fuoco', subtitle: 'Incendi, soccorso tecnico urgente, crolli e allagamenti', kind: 'fire' },
      { id: 'it-1530', number: '1530', title: 'Guardia Costiera / Emergenza in Mare', subtitle: 'Numero blu gratuito per soccorso in mare e sicurezza litorali', kind: 'coastguard' },
      { id: 'it-117', number: '117', title: 'Guardia di Finanza', subtitle: 'Polizia economico-finanziaria, frodi e soccorso alpino GdF', kind: 'finance' },
      { id: 'it-1515', number: '1515', title: 'Emergenza Ambientale / Incendi Boschivi', subtitle: 'Segnalazione incendi boschivi e reati ambientali', kind: 'forest' },
      { id: 'it-1522', number: '1522', title: 'Antiviolenza e Stalking', subtitle: 'Numero nazionale gratuito, anonimo e attivo 24/7', kind: 'helpline' },
      { id: 'it-114', number: '114', title: 'Emergenza Infanzia', subtitle: 'Aiuto e tutela immediata per bambini e adolescenti', kind: 'child' },
      { id: 'it-116117', number: '116117', title: 'Guardia Medica / Continuità Assistenziale', subtitle: 'Cure mediche non urgenti, notturne e nei giorni festivi', kind: 'non_emergency_medical' },
      { id: 'it-803116', number: '803116', title: 'Soccorso Stradale ACI (116)', subtitle: 'Assistenza stradale e rimozione veicoli 24/7 su strada e autostrada', kind: 'roadside' },
      { id: 'it-poison', number: '0266101029', title: 'Centro Antiveleni (Niguarda)', subtitle: 'Consulenza tossicologica urgente 24/7 per avvelenamenti', kind: 'poison' },
    ],
  },
  US: {
    countryCode: 'US', countryName: 'Stati Uniti (USA)', flag: '🇺🇸',
    universalEmergency: '911', medicalEmergency: '911', police: '911', firefighters: '911',
    crisisOrWomenHelpline: '1-800-799-7233', officialEmergencyPortal: 'https://www.ready.gov',
    services: [
      { id: 'us-911', number: '911', title: 'Emergenza Unica (911)', subtitle: 'Polizia locale, ambulanza EMS e vigili del fuoco 24/7', kind: 'universal' },
      { id: 'us-311', number: '311', title: 'Polizia Locale non urgente', subtitle: 'Segnalazioni cittadine e assistenza municipale non urgente', kind: 'police' },
      { id: 'us-coast', number: '1-800-368-5647', title: 'U.S. Coast Guard', subtitle: 'Emergenze marittime e ricerca e soccorso in mare', kind: 'coastguard' },
      { id: 'us-poison', number: '1-800-222-1222', title: 'Poison Control (Antiveleni)', subtitle: 'Consulenza tossicologica nazionale gratuita 24/7', kind: 'poison' },
      { id: 'us-988', number: '988', title: 'Linea Crisi & Supporto Mentale', subtitle: 'Prevenzione suicidi e supporto psicologico immediato', kind: 'non_emergency_medical' },
      { id: 'us-dv', number: '1-800-799-7233', title: 'Antiviolenza (Domestic Violence)', subtitle: 'Hotline nazionale riservata e gratuita 24/7', kind: 'helpline' },
      { id: 'us-child', number: '1-800-422-4453', title: 'Childhelp (Emergenza Infanzia)', subtitle: 'Protezione e supporto minori attivo 24/7', kind: 'child' },
      { id: 'us-road', number: '511', title: 'Viabilità & Soccorso Stradale', subtitle: 'Informazioni autostradali, guasti ed emergenze stradali', kind: 'roadside' },
    ],
  },
  CA: {
    countryCode: 'CA', countryName: 'Canada', flag: '🇨🇦',
    universalEmergency: '911', medicalEmergency: '911', police: '911', firefighters: '911',
    crisisOrWomenHelpline: '1-866-863-0511', officialEmergencyPortal: 'https://www.getprepared.gc.ca',
    services: [
      { id: 'ca-911', number: '911', title: 'Emergenza Unica (911)', subtitle: 'Polizia, ambulanza e vigili del fuoco in tutto il Paese', kind: 'universal' },
      { id: 'ca-811', number: '811', title: 'HealthLink (Guardia Medica)', subtitle: 'Consulenza infermieristica e medica non urgente 24/7', kind: 'non_emergency_medical' },
      { id: 'ca-poison', number: '1-844-764-7669', title: 'Centro Antiveleni Canada', subtitle: 'Supporto tossicologico d’urgenza gratuito', kind: 'poison' },
      { id: 'ca-coast', number: '1-800-267-7270', title: 'Guardia Costiera Canadese', subtitle: 'Ricerca e soccorso marittimo', kind: 'coastguard' },
      { id: 'ca-988', number: '988', title: 'Linea Crisi & Ascolto', subtitle: 'Supporto gratuito in inglese e francese 24/7', kind: 'helpline' },
      { id: 'ca-child', number: '1-800-668-6868', title: 'Kids Help Phone (Infanzia)', subtitle: 'Assistenza riservata per bambini e giovani', kind: 'child' },
      { id: 'ca-road', number: '511', title: 'Soccorso e Info Stradali', subtitle: 'Condizioni meteo stradali e assistenza viaggiatori', kind: 'roadside' },
    ],
  },
  GB: {
    countryCode: 'GB', countryName: 'Regno Unito (UK)', flag: '🇬🇧',
    universalEmergency: '999', medicalEmergency: '999', police: '101', firefighters: '999',
    crisisOrWomenHelpline: '0808 2000 247', officialEmergencyPortal: 'https://www.gov.uk/browse/justice/emergencies',
    services: [
      { id: 'gb-999', number: '999', title: 'Emergenza Unica (999 / 112)', subtitle: 'Polizia, ambulanza, vigili del fuoco e guardia costiera', kind: 'universal' },
      { id: 'gb-101', number: '101', title: 'Polizia Locale (non urgente)', subtitle: 'Segnalazioni e richieste alle forze dell’ordine', kind: 'police' },
      { id: 'gb-111', number: '111', title: 'NHS 111 (Guardia Medica)', subtitle: 'Consulenza sanitaria urgente ma non pericolosa per la vita', kind: 'non_emergency_medical' },
      { id: 'gb-coast', number: '999', title: 'HM Coastguard (Soccorso in Mare)', subtitle: 'Chiedi “Coastguard” per emergenze costiere e in mare', kind: 'coastguard' },
      { id: 'gb-dv', number: '0808 2000 247', title: 'Antiviolenza (Refuge)', subtitle: 'National Domestic Abuse Helpline gratuita 24/7', kind: 'helpline' },
      { id: 'gb-child', number: '0800 1111', title: 'Childline (Emergenza Infanzia)', subtitle: 'Supporto gratuito e confidenziale per minori', kind: 'child' },
      { id: 'gb-road', number: '0300 123 5000', title: 'National Highways (Stradale)', subtitle: 'Assistenza autostradale e segnalazione ostacoli', kind: 'roadside' },
    ],
  },
  FR: {
    countryCode: 'FR', countryName: 'Francia', flag: '🇫🇷',
    universalEmergency: '112', medicalEmergency: '15', police: '17', firefighters: '18',
    crisisOrWomenHelpline: '3919', officialEmergencyPortal: 'https://www.service-public.fr/particuliers/vosdroits/F3152',
    services: [
      { id: 'fr-112', number: '112', title: 'Numero Unico Europeo (112)', subtitle: 'Emergenze coordinate su tutto il territorio francese', kind: 'universal' },
      { id: 'fr-17', number: '17', title: 'Police Nationale / Gendarmerie', subtitle: 'Polizia e Gendarmeria per ordine pubblico e sicurezza', kind: 'police' },
      { id: 'fr-15', number: '15', title: 'SAMU (Ambulanza / Sanitario)', subtitle: 'Soccorso medico urgente e rianimazione 24/7', kind: 'medical' },
      { id: 'fr-18', number: '18', title: 'Sapeurs-Pompiers (Vigili del Fuoco)', subtitle: 'Incendi, incidenti e soccorso tecnico', kind: 'fire' },
      { id: 'fr-196', number: '196', title: 'CROSS (Guardia Costiera)', subtitle: 'Emergenze marittime e salvataggio in mare', kind: 'coastguard' },
      { id: 'fr-3919', number: '3919', title: 'Violences Femmes Info', subtitle: 'Numero nazionale gratuito antiviolenza', kind: 'helpline' },
      { id: 'fr-119', number: '119', title: 'Allô Enfance en Danger', subtitle: 'Emergenza e protezione infanzia 24/7', kind: 'child' },
      { id: 'fr-116117', number: '116117', title: 'Médecin de Garde', subtitle: 'Continuità assistenziale medica non urgente', kind: 'non_emergency_medical' },
      { id: 'fr-poison', number: '0140054848', title: 'Centre Antipoison (Parigi)', subtitle: 'Consulenza tossicologica d’urgenza 24/7', kind: 'poison' },
      { id: 'fr-road', number: '107.7', title: 'Autoroute Info / Soccorso', subtitle: 'Emergenze stradali dalle colonnine SOS o 112 in autostrada', kind: 'roadside' },
    ],
  },
  DE: {
    countryCode: 'DE', countryName: 'Germania', flag: '🇩🇪',
    universalEmergency: '112', medicalEmergency: '112', police: '110', firefighters: '112',
    crisisOrWomenHelpline: '116 016', officialEmergencyPortal: 'https://www.bbk.bund.de',
    services: [
      { id: 'de-112', number: '112', title: 'Emergenza Unica / Vigili del Fuoco', subtitle: 'Feuerwehr e ambulanza urgente (Notarzt) 24/7', kind: 'universal' },
      { id: 'de-110', number: '110', title: 'Polizei (Polizia)', subtitle: 'Forze dell’ordine e pronto intervento sicurezza', kind: 'police' },
      { id: 'de-116117', number: '116117', title: 'Ärztlicher Bereitschaftsdienst', subtitle: 'Guardia medica e cure non urgenti', kind: 'non_emergency_medical' },
      { id: 'de-sea', number: '124124', title: 'DGzRS (Soccorso in Mare)', subtitle: 'Ricerca e soccorso marittimo lungo le coste', kind: 'coastguard' },
      { id: 'de-dv', number: '116 016', title: 'Hilfetelefon Gewalt', subtitle: 'Antiviolenza gratuito, anonimo e multilingue 24/7', kind: 'helpline' },
      { id: 'de-child', number: '116 111', title: 'Nummer gegen Kummer', subtitle: 'Linea gratuita per bambini e ragazzi', kind: 'child' },
      { id: 'de-poison', number: '03019240', title: 'Giftnotruf (Antiveleni)', subtitle: 'Consulenza tossicologica d’urgenza 24/7', kind: 'poison' },
      { id: 'de-road', number: '222222', title: 'ADAC Pannenhilfe (Soccorso Stradale)', subtitle: 'Assistenza stradale e traino in Germania', kind: 'roadside' },
    ],
  },
  ES: {
    countryCode: 'ES', countryName: 'Spagna', flag: '🇪🇸',
    universalEmergency: '112', medicalEmergency: '061', police: '091', firefighters: '080',
    crisisOrWomenHelpline: '016', officialEmergencyPortal: 'https://www.proteccioncivil.es',
    services: [
      { id: 'es-112', number: '112', title: 'Emergencias (Numero Unico)', subtitle: 'Coordinamento nazionale emergenze 24/7', kind: 'universal' },
      { id: 'es-091', number: '091', title: 'Policía Nacional', subtitle: 'Polizia di Stato in ambito urbano', kind: 'police' },
      { id: 'es-062', number: '062', title: 'Guardia Civil', subtitle: 'Gendarmeria rurale, autostrade e sicurezza territoriale', kind: 'police' },
      { id: 'es-061', number: '061', title: 'Emergencias Sanitarias / Ambulanza', subtitle: 'Soccorso medico urgente', kind: 'medical' },
      { id: 'es-080', number: '080', title: 'Bomberos (Vigili del Fuoco)', subtitle: 'Incendi e soccorso tecnico', kind: 'fire' },
      { id: 'es-900202202', number: '900202202', title: 'Salvamento Marítimo', subtitle: 'Guardia Costiera e soccorso in mare', kind: 'coastguard' },
      { id: 'es-016', number: '016', title: 'Antiviolenza (016)', subtitle: 'Attenzione gratuita e riservata contro la violenza di genere', kind: 'helpline' },
      { id: 'es-116111', number: '116111', title: 'ANAR (Emergenza Infanzia)', subtitle: 'Supporto e tutela minori 24/7', kind: 'child' },
      { id: 'es-poison', number: '915620420', title: 'Instituto de Toxicología (Antiveleni)', subtitle: 'Emergenze avvelenamento 24/7', kind: 'poison' },
      { id: 'es-road', number: '900123505', title: 'DGT / Soccorso Stradale', subtitle: 'Emergenze e assistenza stradale in Spagna', kind: 'roadside' },
    ],
  },
  PT: {
    countryCode: 'PT', countryName: 'Portogallo', flag: '🇵🇹',
    universalEmergency: '112', medicalEmergency: '112', police: '217654242', firefighters: '112',
    crisisOrWomenHelpline: '800 202 148', officialEmergencyPortal: 'https://www.prociv.pt',
    services: [
      { id: 'pt-112', number: '112', title: 'Emergência Nacional (112)', subtitle: 'Polizia PSP/GNR, INEM ambulanza e bombeiros', kind: 'universal' },
      { id: 'pt-gnr', number: '217654242', title: 'GNR (Guarda Nacional Republicana)', subtitle: 'Gendarmeria, aree rurali e traffico stradale', kind: 'police' },
      { id: 'pt-808', number: '808242424', title: 'SNS 24 (Guardia Medica)', subtitle: 'Consulenza sanitaria nazionale non urgente', kind: 'non_emergency_medical' },
      { id: 'pt-forest', number: '117', title: 'Incêndios Florestais', subtitle: 'Segnalazione immediata incendi boschivi', kind: 'forest' },
      { id: 'pt-sea', number: '214401919', title: 'MRCC / Guardia Costiera', subtitle: 'Soccorso marittimo lungo le coste portoghesi', kind: 'coastguard' },
      { id: 'pt-dv', number: '800 202 148', title: 'Apoio à Vítima (Antiviolenza)', subtitle: 'Linea gratuita riservata', kind: 'helpline' },
      { id: 'pt-poison', number: '800250250', title: 'CIAV (Antiveleni)', subtitle: 'Centro informazione antiveleni 24/7', kind: 'poison' },
      { id: 'pt-road', number: '210912300', title: 'ACP (Soccorso Stradale)', subtitle: 'Assistenza stradale e traino', kind: 'roadside' },
    ],
  },
  CH: {
    countryCode: 'CH', countryName: 'Svizzera', flag: '🇨🇭',
    universalEmergency: '112', medicalEmergency: '144', police: '117', firefighters: '118',
    crisisOrWomenHelpline: '143', officialEmergencyPortal: 'https://www.ch.ch/it/sicurezza-e-giustizia/numeri-di-emergenza',
    services: [
      { id: 'ch-112', number: '112', title: 'Emergenza Europea (112)', subtitle: 'Centrale unica d’allarme attiva 24/7', kind: 'universal' },
      { id: 'ch-117', number: '117', title: 'Polizia', subtitle: 'Ordine pubblico e sicurezza sul territorio elvetico', kind: 'police' },
      { id: 'ch-144', number: '144', title: 'Ambulanza / Emergenza Sanitaria', subtitle: 'Soccorso medico urgente', kind: 'medical' },
      { id: 'ch-118', number: '118', title: 'Pompieri / Vigili del Fuoco', subtitle: 'Incendi e soccorso tecnico', kind: 'fire' },
      { id: 'ch-1414', number: '1414', title: 'REGA (Soccorso Alpino/Aereo)', subtitle: 'Elicottero di soccorso in montagna e aree remote', kind: 'coastguard' },
      { id: 'ch-145', number: '145', title: 'Tox Info Suisse (Antiveleni)', subtitle: 'Consulenza tossicologica gratuita 24/7', kind: 'poison' },
      { id: 'ch-140', number: '140', title: 'TCS (Soccorso Stradale)', subtitle: 'Assistenza stradale nazionale 24/7', kind: 'roadside' },
      { id: 'ch-143', number: '143', title: 'Telefono Amico (Ascolto)', subtitle: 'Supporto anonimo e riservato 24/7', kind: 'helpline' },
      { id: 'ch-147', number: '147', title: 'Pro Juventute (Infanzia)', subtitle: 'Aiuto per bambini e giovani', kind: 'child' },
    ],
  },
  NL: {
    countryCode: 'NL', countryName: 'Paesi Bassi', flag: '🇳🇱',
    universalEmergency: '112', medicalEmergency: '112', police: '0900-8844', firefighters: '112',
    crisisOrWomenHelpline: '0800-2000', officialEmergencyPortal: 'https://www.politie.nl',
    services: [
      { id: 'nl-112', number: '112', title: 'Emergenza Unica (112)', subtitle: 'Polizia, ambulanza e vigili del fuoco', kind: 'universal' },
      { id: 'nl-pol', number: '0900-8844', title: 'Politie (non urgente)', subtitle: 'Polizia locale per segnalazioni non urgenti', kind: 'police' },
      { id: 'nl-coast', number: '0900-0111', title: 'Kustwacht (Guardia Costiera)', subtitle: 'Emergenze in mare nel Mare del Nord', kind: 'coastguard' },
      { id: 'nl-dv', number: '0800-2000', title: 'Veilig Thuis (Antiviolenza)', subtitle: 'Supporto gratuito contro violenza domestica', kind: 'helpline' },
      { id: 'nl-113', number: '0800-0113', title: 'Linea Crisi (113)', subtitle: 'Prevenzione e ascolto psicologico 24/7', kind: 'non_emergency_medical' },
      { id: 'nl-road', number: '088-2692888', title: 'ANWB Wegenwacht (Stradale)', subtitle: 'Soccorso stradale nei Paesi Bassi', kind: 'roadside' },
    ],
  },
  BE: {
    countryCode: 'BE', countryName: 'Belgio', flag: '🇧🇪',
    universalEmergency: '112', medicalEmergency: '112', police: '101', firefighters: '112',
    crisisOrWomenHelpline: '1712', officialEmergencyPortal: 'https://www.sos112.be',
    services: [
      { id: 'be-112', number: '112', title: 'Emergenza Unica (112)', subtitle: 'Ambulanza, vigili del fuoco e coordinamento 24/7', kind: 'universal' },
      { id: 'be-101', number: '101', title: 'Polizia Federale / Locale', subtitle: 'Intervento urgente forze dell’ordine', kind: 'police' },
      { id: 'be-1733', number: '1733', title: 'Guardia Medica (1733)', subtitle: 'Medico di turno per urgenze lievi', kind: 'non_emergency_medical' },
      { id: 'be-poison', number: '070245245', title: 'Centre Antipoisons', subtitle: 'Consulenza tossicologica gratuita 24/7', kind: 'poison' },
      { id: 'be-1712', number: '1712', title: 'Antiviolenza (1712)', subtitle: 'Linea riservata contro violenza e abusi', kind: 'helpline' },
      { id: 'be-child', number: '116000', title: 'Child Focus (Infanzia)', subtitle: 'Segnalazione minori scomparsi e tutela', kind: 'child' },
      { id: 'be-road', number: '070344777', title: 'Touring (Soccorso Stradale)', subtitle: 'Assistenza stradale 24/7', kind: 'roadside' },
    ],
  },
  AT: {
    countryCode: 'AT', countryName: 'Austria', flag: '🇦🇹',
    universalEmergency: '112', medicalEmergency: '144', police: '133', firefighters: '122',
    crisisOrWomenHelpline: '0800 222 555', officialEmergencyPortal: 'https://www.oesterreich.gv.at',
    services: [
      { id: 'at-112', number: '112', title: 'Euro-Notruf (112)', subtitle: 'Numero unico europeo di emergenza', kind: 'universal' },
      { id: 'at-133', number: '133', title: 'Polizei (Polizia)', subtitle: 'Sicurezza pubblica e ordine', kind: 'police' },
      { id: 'at-144', number: '144', title: 'Rettung (Ambulanza)', subtitle: 'Pronto intervento sanitario', kind: 'medical' },
      { id: 'at-122', number: '122', title: 'Feuerwehr (Vigili del Fuoco)', subtitle: 'Incendi e soccorso tecnico', kind: 'fire' },
      { id: 'at-140', number: '140', title: 'Bergrettung (Soccorso Alpino)', subtitle: 'Emergenze in montagna', kind: 'forest' },
      { id: 'at-1450', number: '1450', title: 'Gesundheitsberatung (1450)', subtitle: 'Guardia medica e consulenza sanitaria', kind: 'non_emergency_medical' },
      { id: 'at-poison', number: '014064343', title: 'Vergiftungsinformation (Antiveleni)', subtitle: 'Emergenze tossicologiche 24/7', kind: 'poison' },
      { id: 'at-120', number: '120', title: 'ÖAMTC (Soccorso Stradale)', subtitle: 'Assistenza stradale nazionale', kind: 'roadside' },
      { id: 'at-dv', number: '0800 222 555', title: 'Frauenhelpline (Antiviolenza)', subtitle: 'Supporto gratuito e anonimo 24/7', kind: 'helpline' },
    ],
  },
  GR: {
    countryCode: 'GR', countryName: 'Grecia', flag: '🇬🇷',
    universalEmergency: '112', medicalEmergency: '166', police: '100', firefighters: '199',
    crisisOrWomenHelpline: '15900', officialEmergencyPortal: 'https://civilprotection.gov.gr',
    services: [
      { id: 'gr-112', number: '112', title: 'Emergenza Unica (112)', subtitle: 'Centrale unica europea multilingue', kind: 'universal' },
      { id: 'gr-100', number: '100', title: 'Polizia (EL.AS)', subtitle: 'Sicurezza e intervento rapido', kind: 'police' },
      { id: 'gr-166', number: '166', title: 'EKAB (Ambulanza)', subtitle: 'Emergenza sanitaria nazionale', kind: 'medical' },
      { id: 'gr-199', number: '199', title: 'Vigili del Fuoco', subtitle: 'Incendi e soccorso tecnico', kind: 'fire' },
      { id: 'gr-108', number: '108', title: 'Guardia Costiera Ellenica', subtitle: 'Emergenze in mare e traghetti', kind: 'coastguard' },
      { id: 'gr-191', number: '191', title: 'Incendi Boschivi', subtitle: 'Segnalazione immediata roghi forestali', kind: 'forest' },
      { id: 'gr-1571', number: '1571', title: 'Polizia Turistica', subtitle: 'Assistenza dedicata ai visitatori', kind: 'police' },
      { id: 'gr-15900', number: '15900', title: 'Antiviolenza (SOS 15900)', subtitle: 'Linea nazionale gratuita 24/7', kind: 'helpline' },
      { id: 'gr-poison', number: '2107793777', title: 'Centro Antiveleni (Atene)', subtitle: 'Emergenze tossicologiche 24/7', kind: 'poison' },
    ],
  },
  SE: {
    countryCode: 'SE', countryName: 'Svezia', flag: '🇸🇪',
    universalEmergency: '112', medicalEmergency: '1177', police: '11414', firefighters: '112',
    crisisOrWomenHelpline: '020-50 50 50', officialEmergencyPortal: 'https://www.sosalarm.se',
    services: [
      { id: 'se-112', number: '112', title: 'SOS Alarm (112)', subtitle: 'Polizia, ambulanza, vigili del fuoco e soccorso in mare', kind: 'universal' },
      { id: 'se-11414', number: '11414', title: 'Polisen (non urgente)', subtitle: 'Polizia per denunce e segnalazioni non urgenti', kind: 'police' },
      { id: 'se-1177', number: '1177', title: '1177 Vårdguiden', subtitle: 'Consulenza medica e continuità assistenziale', kind: 'non_emergency_medical' },
      { id: 'se-dv', number: '020-50 50 50', title: 'Kvinnofridslinjen (Antiviolenza)', subtitle: 'Supporto gratuito e riservato 24/7', kind: 'helpline' },
      { id: 'se-child', number: '116111', title: 'BRIS (Emergenza Infanzia)', subtitle: 'Aiuto e ascolto per bambini e ragazzi', kind: 'child' },
      { id: 'se-poison', number: '010-4566700', title: 'Giftinformationscentralen', subtitle: 'Centro antiveleni nazionale', kind: 'poison' },
      { id: 'se-road', number: '020-912912', title: 'Assistenza Stradale', subtitle: 'Soccorso stradale 24/7', kind: 'roadside' },
    ],
  },
  NO: {
    countryCode: 'NO', countryName: 'Norvegia', flag: '🇳🇴',
    universalEmergency: '112', medicalEmergency: '113', police: '112', firefighters: '110',
    crisisOrWomenHelpline: '116 123', officialEmergencyPortal: 'https://www.dsb.no',
    services: [
      { id: 'no-112', number: '112', title: 'Politi (Polizia / Emergenza)', subtitle: 'Intervento urgente forze dell’ordine', kind: 'police' },
      { id: 'no-113', number: '113', title: 'Ambulanse (Sanitario)', subtitle: 'Soccorso medico urgente 24/7', kind: 'medical' },
      { id: 'no-110', number: '110', title: 'Brann (Vigili del Fuoco)', subtitle: 'Incendi e soccorso tecnico', kind: 'fire' },
      { id: 'no-02800', number: '02800', title: 'Polizia (non urgente)', subtitle: 'Segnalazioni e richieste locali', kind: 'police' },
      { id: 'no-116117', number: '116117', title: 'Legevakt (Guardia Medica)', subtitle: 'Assistenza medica locale non critica', kind: 'non_emergency_medical' },
      { id: 'no-poison', number: '22591300', title: 'Giftinformasjonen (Antiveleni)', subtitle: 'Supporto tossicologico 24/7', kind: 'poison' },
      { id: 'no-dv', number: '116 123', title: 'Mental Helse / Ascolto', subtitle: 'Supporto gratuito e anonimo 24/7', kind: 'helpline' },
    ],
  },
  PL: {
    countryCode: 'PL', countryName: 'Polonia', flag: '🇵🇱',
    universalEmergency: '112', medicalEmergency: '999', police: '997', firefighters: '998',
    crisisOrWomenHelpline: '800 120 002', officialEmergencyPortal: 'https://www.gov.pl/web/numer-alarmowy-112',
    services: [
      { id: 'pl-112', number: '112', title: 'Numer Alarmowy (112)', subtitle: 'Centrale unica europea emergenze', kind: 'universal' },
      { id: 'pl-997', number: '997', title: 'Policja', subtitle: 'Polizia di Stato e sicurezza', kind: 'police' },
      { id: 'pl-999', number: '999', title: 'Pogotowie Ratunkowe (Ambulanza)', subtitle: 'Soccorso sanitario urgente', kind: 'medical' },
      { id: 'pl-998', number: '998', title: 'Straż Pożarna (Vigili del Fuoco)', subtitle: 'Incendi e soccorso tecnico', kind: 'fire' },
      { id: 'pl-986', number: '986', title: 'Straż Miejska (Polizia Locale)', subtitle: 'Sicurezza cittadina e municipale', kind: 'police' },
      { id: 'pl-981', number: '981', title: 'Pomoc Drogowa (Stradale)', subtitle: 'Soccorso stradale 24/7', kind: 'roadside' },
      { id: 'pl-dv', number: '800 120 002', title: 'Niebieska Linia (Antiviolenza)', subtitle: 'Linea nazionale gratuita 24/7', kind: 'helpline' },
      { id: 'pl-child', number: '116111', title: 'Telefon Zaufania (Infanzia)', subtitle: 'Supporto per bambini e adolescenti', kind: 'child' },
    ],
  },
  JP: {
    countryCode: 'JP', countryName: 'Giappone', flag: '🇯🇵',
    universalEmergency: '110', medicalEmergency: '119', police: '110', firefighters: '119',
    crisisOrWomenHelpline: '#8891', officialEmergencyPortal: 'https://www.fdma.go.jp',
    services: [
      { id: 'jp-110', number: '110', title: 'Polizia (Keisatsu)', subtitle: 'Pronto intervento polizia e sicurezza 24/7', kind: 'police' },
      { id: 'jp-119', number: '119', title: 'Ambulanza & Vigili del Fuoco', subtitle: 'Emergenze mediche, incendi e soccorso', kind: 'medical' },
      { id: 'jp-118', number: '118', title: 'Guardia Costiera (JCG)', subtitle: 'Emergenze marittime e in mare', kind: 'coastguard' },
      { id: 'jp-7119', number: '#7119', title: 'Consulenza Medica (#7119)', subtitle: 'Orientamento sanitario per casi non critici', kind: 'non_emergency_medical' },
      { id: 'jp-9110', number: '#9110', title: 'Polizia non urgente', subtitle: 'Consulenze e segnalazioni non urgenti', kind: 'police' },
      { id: 'jp-road', number: '#8139', title: 'JAF (Soccorso Stradale)', subtitle: 'Assistenza stradale in Giappone', kind: 'roadside' },
      { id: 'jp-dv', number: '#8891', title: 'Linea Antiviolenza (#8891)', subtitle: 'Supporto riservato per vittime di violenza', kind: 'helpline' },
    ],
  },
  KR: {
    countryCode: 'KR', countryName: 'Corea del Sud', flag: '🇰🇷',
    universalEmergency: '112', medicalEmergency: '119', police: '112', firefighters: '119',
    crisisOrWomenHelpline: '1366', officialEmergencyPortal: 'https://www.mois.go.kr',
    services: [
      { id: 'kr-112', number: '112', title: 'Polizia Nazionale (112)', subtitle: 'Ordine pubblico e pronto intervento sicurezza', kind: 'police' },
      { id: 'kr-119', number: '119', title: 'Ambulanza & Vigili del Fuoco', subtitle: 'Soccorso sanitario e incendi 24/7', kind: 'medical' },
      { id: 'kr-122', number: '122', title: 'Guardia Costiera Coreana', subtitle: 'Emergenze marittime', kind: 'coastguard' },
      { id: 'kr-1339', number: '1339', title: 'Centro Medico Emergenze', subtitle: 'Informazioni sanitarie e antiveleni', kind: 'non_emergency_medical' },
      { id: 'kr-1366', number: '1366', title: 'Women’s Emergency Hotline', subtitle: 'Supporto antiviolenza multilingue 24/7', kind: 'helpline' },
      { id: 'kr-1588', number: '1588-2504', title: 'Soccorso Stradale Autostradale', subtitle: 'Assistenza guasti su strada', kind: 'roadside' },
    ],
  },
  CN: {
    countryCode: 'CN', countryName: 'Cina', flag: '🇨🇳',
    universalEmergency: '110', medicalEmergency: '120', police: '110', firefighters: '119',
    crisisOrWomenHelpline: '12338', officialEmergencyPortal: 'https://www.mem.gov.cn',
    services: [
      { id: 'cn-110', number: '110', title: 'Polizia (110)', subtitle: 'Sicurezza pubblica e pronto intervento', kind: 'police' },
      { id: 'cn-120', number: '120', title: 'Ambulanza / Soccorso Medico', subtitle: 'Pronto intervento sanitario 24/7', kind: 'medical' },
      { id: 'cn-119', number: '119', title: 'Vigili del Fuoco (119)', subtitle: 'Incendi e soccorso tecnico', kind: 'fire' },
      { id: 'cn-122', number: '122', title: 'Polizia Stradale / Incidenti', subtitle: 'Incidenti stradali e soccorso viabilità', kind: 'roadside' },
      { id: 'cn-12395', number: '12395', title: 'Soccorso Marittimo (12395)', subtitle: 'Emergenze in mare e corsi d’acqua', kind: 'coastguard' },
      { id: 'cn-12338', number: '12338', title: 'Linea Tutela Donne e Famiglie', subtitle: 'Ascolto e assistenza legale antiviolenza', kind: 'helpline' },
    ],
  },
  IN: {
    countryCode: 'IN', countryName: 'India', flag: '🇮🇳',
    universalEmergency: '112', medicalEmergency: '108', police: '100', firefighters: '101',
    crisisOrWomenHelpline: '181', officialEmergencyPortal: 'https://www.ndma.gov.in',
    services: [
      { id: 'in-112', number: '112', title: 'Numero Unico Emergenze (112)', subtitle: 'Coordinamento nazionale polizia, ambulanza e fuoco', kind: 'universal' },
      { id: 'in-100', number: '100', title: 'Polizia (100)', subtitle: 'Ordine pubblico e pronto intervento', kind: 'police' },
      { id: 'in-108', number: '108', title: 'Ambulanza / Sanitario', subtitle: 'Emergenze mediche 24/7', kind: 'medical' },
      { id: 'in-101', number: '101', title: 'Vigili del Fuoco (101)', subtitle: 'Incendi e soccorso', kind: 'fire' },
      { id: 'in-1554', number: '1554', title: 'Indian Coast Guard', subtitle: 'Emergenze marittime', kind: 'coastguard' },
      { id: 'in-1033', number: '1033', title: 'Soccorso Stradale Autostrade', subtitle: 'Assistenza stradale NHAI 24/7', kind: 'roadside' },
      { id: 'in-181', number: '181', title: 'Women Helpline (Antiviolenza)', subtitle: 'Supporto gratuito per donne in difficoltà', kind: 'helpline' },
      { id: 'in-1098', number: '1098', title: 'Childline (Emergenza Infanzia)', subtitle: 'Aiuto immediato per minori', kind: 'child' },
    ],
  },
  SG: {
    countryCode: 'SG', countryName: 'Singapore', flag: '🇸🇬',
    universalEmergency: '999', medicalEmergency: '995', police: '999', firefighters: '995',
    crisisOrWomenHelpline: '1800-777-0000', officialEmergencyPortal: 'https://www.scdf.gov.sg',
    services: [
      { id: 'sg-999', number: '999', title: 'Singapore Police Force', subtitle: 'Polizia e pronto intervento sicurezza', kind: 'police' },
      { id: 'sg-995', number: '995', title: 'SCDF (Ambulanza & Pompieri)', subtitle: 'Emergenze mediche urgenti e incendi', kind: 'medical' },
      { id: 'sg-1777', number: '1777', title: 'Ambulanza non urgente', subtitle: 'Trasporto sanitario programmato', kind: 'non_emergency_medical' },
      { id: 'sg-police-info', number: '1800-255-0000', title: 'Polizia (non urgente)', subtitle: 'Segnalazioni e assistenza cittadina', kind: 'police' },
      { id: 'sg-dv', number: '1800-777-0000', title: 'National Anti-Violence Helpline', subtitle: 'Linea nazionale gratuita 24/7', kind: 'helpline' },
      { id: 'sg-road', number: '6748-9911', title: 'AA Soccorso Stradale', subtitle: 'Assistenza stradale e traino 24/7', kind: 'roadside' },
    ],
  },
  AE: {
    countryCode: 'AE', countryName: 'Emirati Arabi Uniti', flag: '🇦🇪',
    universalEmergency: '999', medicalEmergency: '998', police: '999', firefighters: '997',
    crisisOrWomenHelpline: '800111', officialEmergencyPortal: 'https://u.ae/en/information-and-services/justice-safety-and-the-law/handling-emergencies',
    services: [
      { id: 'ae-999', number: '999', title: 'Polizia (999)', subtitle: 'Sicurezza e pronto intervento in tutti gli Emirati', kind: 'police' },
      { id: 'ae-998', number: '998', title: 'Ambulanza (998)', subtitle: 'Soccorso sanitario urgente', kind: 'medical' },
      { id: 'ae-997', number: '997', title: 'Vigili del Fuoco / Civil Defence', subtitle: 'Incendi e soccorso tecnico', kind: 'fire' },
      { id: 'ae-996', number: '996', title: 'Guardia Costiera (UAE Coast Guard)', subtitle: 'Emergenze marittime', kind: 'coastguard' },
      { id: 'ae-901', number: '901', title: 'Polizia (non urgente)', subtitle: 'Assistenza cittadini e turisti', kind: 'police' },
      { id: 'ae-800111', number: '800111', title: 'Supporto & Antiviolenza', subtitle: 'Assistenza gratuita e riservata', kind: 'helpline' },
    ],
  },
  SA: {
    countryCode: 'SA', countryName: 'Arabia Saudita', flag: '🇸🇦',
    universalEmergency: '911', medicalEmergency: '997', police: '999', firefighters: '998',
    crisisOrWomenHelpline: '1919', officialEmergencyPortal: 'https://www.998.gov.sa',
    services: [
      { id: 'sa-911', number: '911', title: 'Emergenza Unificata (911)', subtitle: 'Centro operativo unico emergenze', kind: 'universal' },
      { id: 'sa-999', number: '999', title: 'Polizia (999)', subtitle: 'Sicurezza pubblica', kind: 'police' },
      { id: 'sa-997', number: '997', title: 'Mezzaluna Rossa (Ambulanza)', subtitle: 'Soccorso medico urgente', kind: 'medical' },
      { id: 'sa-998', number: '998', title: 'Difesa Civile / Vigili del Fuoco', subtitle: 'Incendi e salvataggi', kind: 'fire' },
      { id: 'sa-994', number: '994', title: 'Guardia Costiera', subtitle: 'Emergenze in mare e frontiere marittime', kind: 'coastguard' },
      { id: 'sa-993', number: '993', title: 'Incidenti Stradali', subtitle: 'Polizia del traffico e soccorso stradale', kind: 'roadside' },
      { id: 'sa-1919', number: '1919', title: 'Protezione Familiare (1919)', subtitle: 'Linea nazionale antiviolenza', kind: 'helpline' },
    ],
  },
  TR: {
    countryCode: 'TR', countryName: 'Turchia', flag: '🇹🇷',
    universalEmergency: '112', medicalEmergency: '112', police: '155', firefighters: '110',
    crisisOrWomenHelpline: '183', officialEmergencyPortal: 'https://www.afad.gov.tr',
    services: [
      { id: 'tr-112', number: '112', title: 'Acil Çağrı (Numero Unico)', subtitle: 'Coordinamento nazionale emergenze 24/7', kind: 'universal' },
      { id: 'tr-155', number: '155', title: 'Polis (Polizia Urbana)', subtitle: 'Sicurezza e ordine pubblico', kind: 'police' },
      { id: 'tr-156', number: '156', title: 'Jandarma (Gendarmeria)', subtitle: 'Aree extraurbane e territoriali', kind: 'police' },
      { id: 'tr-110', number: '110', title: 'İtfaiye (Vigili del Fuoco)', subtitle: 'Incendi e soccorso tecnico', kind: 'fire' },
      { id: 'tr-158', number: '158', title: 'Sahil Güvenlik (Guardia Costiera)', subtitle: 'Soccorso in mare', kind: 'coastguard' },
      { id: 'tr-177', number: '177', title: 'Incendi Boschivi (177)', subtitle: 'Segnalazione roghi forestali', kind: 'forest' },
      { id: 'tr-114', number: '114', title: 'Centro Antiveleni (114)', subtitle: 'Consulenza tossicologica urgente', kind: 'poison' },
      { id: 'tr-183', number: '183', title: 'Antiviolenza & Famiglia (183)', subtitle: 'Supporto sociale e tutela 24/7', kind: 'helpline' },
    ],
  },
  EG: {
    countryCode: 'EG', countryName: 'Egitto', flag: '🇪🇬',
    universalEmergency: '122', medicalEmergency: '123', police: '122', firefighters: '180',
    crisisOrWomenHelpline: '15115', officialEmergencyPortal: 'https://www.egypt.gov.eg',
    services: [
      { id: 'eg-122', number: '122', title: 'Polizia (122)', subtitle: 'Pronto intervento ordine pubblico', kind: 'police' },
      { id: 'eg-123', number: '123', title: 'Ambulanza (123)', subtitle: 'Emergenza sanitaria nazionale', kind: 'medical' },
      { id: 'eg-180', number: '180', title: 'Vigili del Fuoco (180)', subtitle: 'Incendi e salvataggi', kind: 'fire' },
      { id: 'eg-126', number: '126', title: 'Polizia Turistica (126)', subtitle: 'Assistenza dedicata ai viaggiatori', kind: 'police' },
      { id: 'eg-128', number: '128', title: 'Polizia Stradale (128)', subtitle: 'Incidenti e assistenza stradale', kind: 'roadside' },
      { id: 'eg-15115', number: '15115', title: 'Antiviolenza Donne (15115)', subtitle: 'Linea nazionale di supporto gratuito', kind: 'helpline' },
    ],
  },
  MA: {
    countryCode: 'MA', countryName: 'Marocco', flag: '🇲🇦',
    universalEmergency: '19', medicalEmergency: '15', police: '19', firefighters: '15',
    crisisOrWomenHelpline: '8350', officialEmergencyPortal: 'https://www.maroc.ma',
    services: [
      { id: 'ma-19', number: '19', title: 'Polizia Urbana (19)', subtitle: 'Sicurezza cittadina e interventi rapidi', kind: 'police' },
      { id: 'ma-177', number: '177', title: 'Gendarmerie Royale (177)', subtitle: 'Gendarmeria stradale e zone rurali', kind: 'police' },
      { id: 'ma-15', number: '15', title: 'Ambulanza & Pompieri (15)', subtitle: 'Emergenze mediche e incendi', kind: 'medical' },
      { id: 'ma-5050', number: '5050', title: 'Soccorso Stradale Autostrade', subtitle: 'Assistenza stradale ADM 24/7', kind: 'roadside' },
      { id: 'ma-8350', number: '8350', title: 'Antiviolenza (8350)', subtitle: 'Numero nazionale di ascolto e aiuto', kind: 'helpline' },
    ],
  },
  NG: {
    countryCode: 'NG', countryName: 'Nigeria', flag: '🇳🇬',
    universalEmergency: '112', medicalEmergency: '112', police: '112', firefighters: '112',
    crisisOrWomenHelpline: '0800-033-3333', officialEmergencyPortal: 'https://nema.gov.ng',
    services: [
      { id: 'ng-112', number: '112', title: 'Emergenza Nazionale (112)', subtitle: 'Polizia, ambulanza e vigili del fuoco', kind: 'universal' },
      { id: 'ng-122', number: '122', title: 'FRSC (Soccorso Stradale)', subtitle: 'Incidenti stradali e assistenza viabilità', kind: 'roadside' },
      { id: 'ng-nema', number: '080022556362', title: 'NEMA (Protezione Civile)', subtitle: 'Gestione emergenze e disastri', kind: 'fire' },
      { id: 'ng-dv', number: '0800-033-3333', title: 'Linea Antiviolenza', subtitle: 'Assistenza riservata contro abusi', kind: 'helpline' },
    ],
  },
  KE: {
    countryCode: 'KE', countryName: 'Kenya', flag: '🇰🇪',
    universalEmergency: '999', medicalEmergency: '1199', police: '999', firefighters: '999',
    crisisOrWomenHelpline: '1195', officialEmergencyPortal: 'https://www.nationalpolice.go.ke',
    services: [
      { id: 'ke-999', number: '999', title: 'Polizia & Emergenza (999)', subtitle: 'Pronto intervento polizia e incendi (anche 112)', kind: 'universal' },
      { id: 'ke-1199', number: '1199', title: 'Croce Rossa / Ambulanza (1199)', subtitle: 'Soccorso sanitario d’urgenza', kind: 'medical' },
      { id: 'ke-1195', number: '1195', title: 'Antiviolenza (GBV 1195)', subtitle: 'Linea nazionale gratuita 24/7', kind: 'helpline' },
      { id: 'ke-116', number: '116', title: 'Childline Kenya (Infanzia)', subtitle: 'Tutela minori gratuita 24/7', kind: 'child' },
    ],
  },
  ZA: {
    countryCode: 'ZA', countryName: 'Sudafrica', flag: '🇿🇦',
    universalEmergency: '112', medicalEmergency: '10177', police: '10111', firefighters: '10177',
    crisisOrWomenHelpline: '0800 428 428', officialEmergencyPortal: 'https://www.gov.za',
    services: [
      { id: 'za-112', number: '112', title: 'Emergenza Mobile (112)', subtitle: 'Numero unico da telefono cellulare', kind: 'universal' },
      { id: 'za-10111', number: '10111', title: 'SAPS (Polizia)', subtitle: 'Intervento urgente polizia sudafricana', kind: 'police' },
      { id: 'za-10177', number: '10177', title: 'Ambulanza & Vigili del Fuoco', subtitle: 'Emergenze mediche e incendi', kind: 'medical' },
      { id: 'za-nsri', number: '0870949774', title: 'NSRI (Soccorso in Mare)', subtitle: 'Salvataggio marittimo costiero', kind: 'coastguard' },
      { id: 'za-dv', number: '0800 428 428', title: 'GBV Command (Antiviolenza)', subtitle: 'Assistenza gratuita 24/7', kind: 'helpline' },
      { id: 'za-child', number: '116', title: 'Childline South Africa', subtitle: 'Protezione minori 24/7', kind: 'child' },
      { id: 'za-road', number: '0861000234', title: 'AA (Soccorso Stradale)', subtitle: 'Assistenza stradale nazionale', kind: 'roadside' },
    ],
  },
  CG: {
    countryCode: 'CG', countryName: 'Repubblica del Congo', flag: '🇨🇬',
    universalEmergency: '117', medicalEmergency: '118', police: '117', firefighters: '118',
    crisisOrWomenHelpline: '117', officialEmergencyPortal: 'https://gouvernement.cg',
    services: [
      { id: 'cg-117', number: '117', title: 'Polizia Nazionale (117)', subtitle: 'Ordine pubblico e pronto intervento', kind: 'police' },
      { id: 'cg-118', number: '118', title: 'Sapeurs-Pompiers & Sanitario', subtitle: 'Incendi, soccorso tecnico e ambulanza', kind: 'fire' },
      { id: 'cg-112', number: '112', title: 'Emergenza Mobile GSM (112)', subtitle: 'Instradamento d’emergenza da rete cellulare', kind: 'universal' },
    ],
  },
  CD: {
    countryCode: 'CD', countryName: 'RD Congo', flag: '🇨🇩',
    universalEmergency: '112', medicalEmergency: '118', police: '112', firefighters: '118',
    crisisOrWomenHelpline: '112', officialEmergencyPortal: 'https://www.presidence.cd',
    services: [
      { id: 'cd-112', number: '112', title: 'Polizia / Emergenza (112)', subtitle: 'Coordinamento nazionale emergenze', kind: 'universal' },
      { id: 'cd-118', number: '118', title: 'Vigili del Fuoco & Soccorso', subtitle: 'Incendi e assistenza d’urgenza', kind: 'fire' },
    ],
  },
  BR: {
    countryCode: 'BR', countryName: 'Brasile', flag: '🇧🇷',
    universalEmergency: '190', medicalEmergency: '192', police: '190', firefighters: '193',
    crisisOrWomenHelpline: '180', officialEmergencyPortal: 'https://www.gov.br',
    services: [
      { id: 'br-190', number: '190', title: 'Polícia Militar (190)', subtitle: 'Emergenza sicurezza e ordine pubblico', kind: 'police' },
      { id: 'br-191', number: '191', title: 'Polícia Rodoviária (Stradale)', subtitle: 'Incidenti e assistenza su autostrade federali', kind: 'roadside' },
      { id: 'br-192', number: '192', title: 'SAMU (Ambulanza)', subtitle: 'Soccorso sanitario mobile d’urgenza', kind: 'medical' },
      { id: 'br-193', number: '193', title: 'Corpo de Bombeiros', subtitle: 'Incendi, soccorso tecnico e salvataggi', kind: 'fire' },
      { id: 'br-185', number: '185', title: 'Guardia Costiera / Marina (185)', subtitle: 'Emergenze marittime e salvataggio', kind: 'coastguard' },
      { id: 'br-199', number: '199', title: 'Defesa Civil (199)', subtitle: 'Frane, alluvioni e protezione civile', kind: 'forest' },
      { id: 'br-180', number: '180', title: 'Central da Mulher (Antiviolenza)', subtitle: 'Linea nazionale gratuita 24/7', kind: 'helpline' },
      { id: 'br-100', number: '100', title: 'Disque 100 (Diritti & Infanzia)', subtitle: 'Segnalazione abusi e tutela minori', kind: 'child' },
      { id: 'br-poison', number: '08007226001', title: 'Disque-Intoxicação (Antiveleni)', subtitle: 'Consulenza tossicologica gratuita', kind: 'poison' },
    ],
  },
  AR: {
    countryCode: 'AR', countryName: 'Argentina', flag: '🇦🇷',
    universalEmergency: '911', medicalEmergency: '107', police: '101', firefighters: '100',
    crisisOrWomenHelpline: '144', officialEmergencyPortal: 'https://www.argentina.gob.ar/seguridad',
    services: [
      { id: 'ar-911', number: '911', title: 'Emergenza Unica (911)', subtitle: 'Coordinamento sicurezza e pronto intervento', kind: 'universal' },
      { id: 'ar-101', number: '101', title: 'Policía (101)', subtitle: 'Pronto intervento polizia locale', kind: 'police' },
      { id: 'ar-107', number: '107', title: 'SAME (Ambulanza)', subtitle: 'Emergenza sanitaria gratuita', kind: 'medical' },
      { id: 'ar-100', number: '100', title: 'Bomberos (Vigili del Fuoco)', subtitle: 'Incendi e soccorso tecnico', kind: 'fire' },
      { id: 'ar-106', number: '106', title: 'Prefectura Naval (Guardia Costiera)', subtitle: 'Emergenze in mare e fiumi', kind: 'coastguard' },
      { id: 'ar-103', number: '103', title: 'Defensa Civil (103)', subtitle: 'Protezione civile ed emergenze ambientali', kind: 'forest' },
      { id: 'ar-144', number: '144', title: 'Antiviolenza (144)', subtitle: 'Assistenza gratuita 24/7 per violenza di genere', kind: 'helpline' },
      { id: 'ar-102', number: '102', title: 'Línea Infancia (102)', subtitle: 'Protezione e ascolto bambini e ragazzi', kind: 'child' },
    ],
  },
  MX: {
    countryCode: 'MX', countryName: 'Messico', flag: '🇲🇽',
    universalEmergency: '911', medicalEmergency: '911', police: '911', firefighters: '911',
    crisisOrWomenHelpline: '800 911 2000', officialEmergencyPortal: 'https://www.gob.mx/911',
    services: [
      { id: 'mx-911', number: '911', title: 'Emergencias (911)', subtitle: 'Polizia, ambulanza, Croce Rossa e vigili del fuoco', kind: 'universal' },
      { id: 'mx-065', number: '065', title: 'Cruz Roja (Ambulanza)', subtitle: 'Pronto intervento sanitario Croce Rossa', kind: 'medical' },
      { id: 'mx-078', number: '078', title: 'Ángeles Verdes (Soccorso Stradale)', subtitle: 'Assistenza meccanica e stradale turistica', kind: 'roadside' },
      { id: 'mx-089', number: '089', title: 'Denuncia Anonima (089)', subtitle: 'Segnalazione sicura reati e frodi', kind: 'police' },
      { id: 'mx-forest', number: '8007370000', title: 'CONAFOR (Incendi Boschivi)', subtitle: 'Segnalazione incendi forestali', kind: 'forest' },
      { id: 'mx-dv', number: '800 911 2000', title: 'Línea de la Vida (Antiviolenza)', subtitle: 'Supporto gratuito e riservato 24/7', kind: 'helpline' },
    ],
  },
  AU: {
    countryCode: 'AU', countryName: 'Australia', flag: '🇦🇺',
    universalEmergency: '000', medicalEmergency: '000', police: '000', firefighters: '000',
    crisisOrWomenHelpline: '1800 737 732', officialEmergencyPortal: 'https://www.triplezero.gov.au',
    services: [
      { id: 'au-000', number: '000', title: 'Triple Zero (000)', subtitle: 'Polizia, ambulanza e vigili del fuoco 24/7', kind: 'universal' },
      { id: 'au-131444', number: '131444', title: 'Polizia (non urgente)', subtitle: 'Assistenza polizia statale', kind: 'police' },
      { id: 'au-132500', number: '132500', title: 'SES (Alluvioni e Tempeste)', subtitle: 'Protezione civile per disastri naturali', kind: 'forest' },
      { id: 'au-1800022222', number: '1800022222', title: 'Healthdirect (Guardia Medica)', subtitle: 'Consulenza infermieristica gratuita 24/7', kind: 'non_emergency_medical' },
      { id: 'au-131126', number: '131126', title: 'Poisons Information (Antiveleni)', subtitle: 'Consulenza tossicologica urgente 24/7', kind: 'poison' },
      { id: 'au-dv', number: '1800 737 732', title: '1800RESPECT (Antiviolenza)', subtitle: 'Linea nazionale gratuita 24/7', kind: 'helpline' },
      { id: 'au-child', number: '1800 55 1800', title: 'Kids Helpline (Infanzia)', subtitle: 'Supporto riservato per giovani e minori', kind: 'child' },
    ],
  },
  NZ: {
    countryCode: 'NZ', countryName: 'Nuova Zelanda', flag: '🇳🇿',
    universalEmergency: '111', medicalEmergency: '111', police: '111', firefighters: '111',
    crisisOrWomenHelpline: '0800 456 450', officialEmergencyPortal: 'https://www.police.govt.nz',
    services: [
      { id: 'nz-111', number: '111', title: 'Emergenza Unica (111)', subtitle: 'Polizia, ambulanza, vigili del fuoco e soccorso in mare', kind: 'universal' },
      { id: 'nz-105', number: '105', title: 'Polizia (non urgente)', subtitle: 'Denunce e segnalazioni non urgenti', kind: 'police' },
      { id: 'nz-health', number: '0800611116', title: 'Healthline (Guardia Medica)', subtitle: 'Consulenza sanitaria gratuita 24/7', kind: 'non_emergency_medical' },
      { id: 'nz-poison', number: '0800764766', title: 'National Poisons Centre', subtitle: 'Antiveleni attivo 24/7', kind: 'poison' },
      { id: 'nz-dv', number: '0800 456 450', title: 'Are You OK (Antiviolenza)', subtitle: 'Linea nazionale gratuita contro la violenza familiare', kind: 'helpline' },
    ],
  },
  DEFAULT: {
    countryCode: 'GLOBAL', countryName: 'Internazionale (Standard GSM 112)', flag: '🌐',
    universalEmergency: '112', medicalEmergency: '112', police: '112', firefighters: '112',
    crisisOrWomenHelpline: '112', officialEmergencyPortal: 'https://www.eena.org',
    services: [
      { id: 'gl-112', number: '112', title: 'Emergenza Internazionale GSM (112)', subtitle: 'Numero unico riconosciuto sulle reti mobili mondiali', kind: 'universal' },
      { id: 'gl-911', number: '911', title: 'Emergenza Americhe (911)', subtitle: 'Standard Nord/Centro/Sud America e Caraibi', kind: 'police' },
      { id: 'gl-999', number: '999', title: 'Emergenza UK / Commonwealth (999)', subtitle: 'Utilizzato in Regno Unito, Medio Oriente e parti di Asia/Africa', kind: 'medical' },
      { id: 'gl-000', number: '000', title: 'Emergenza Oceania (000)', subtitle: 'Standard principale Australia', kind: 'fire' },
    ],
  },
};

const EMERGENCY_CODE_ALIASES: Record<string, string> = {
  ITA: 'IT', ITALIA: 'IT', ITALY: 'IT',
  USA: 'US', 'STATI UNITI': 'US', 'UNITED STATES': 'US',
  CAN: 'CA', CANADA: 'CA',
  GBR: 'GB', UK: 'GB', 'REGNO UNITO': 'GB', 'UNITED KINGDOM': 'GB',
  FRA: 'FR', FRANCIA: 'FR', FRANCE: 'FR',
  DEU: 'DE', GERMANIA: 'DE', GERMANY: 'DE',
  ESP: 'ES', SPAGNA: 'ES', SPAIN: 'ES',
  PRT: 'PT', PORTOGALLO: 'PT', PORTUGAL: 'PT',
  CHE: 'CH', SVIZZERA: 'CH', SWITZERLAND: 'CH',
  NLD: 'NL', 'PAESI BASSI': 'NL', OLANDA: 'NL', NETHERLANDS: 'NL',
  BEL: 'BE', BELGIO: 'BE', BELGIUM: 'BE',
  AUT: 'AT', AUSTRIA: 'AT',
  GRC: 'GR', GRECIA: 'GR', GREECE: 'GR',
  SWE: 'SE', SVEZIA: 'SE', SWEDEN: 'SE',
  NOR: 'NO', NORVEGIA: 'NO', NORWAY: 'NO',
  POL: 'PL', POLONIA: 'PL', POLAND: 'PL',
  JPN: 'JP', GIAPPONE: 'JP', JAPAN: 'JP',
  KOR: 'KR', 'COREA DEL SUD': 'KR', 'SOUTH KOREA': 'KR',
  CHN: 'CN', CINA: 'CN', CHINA: 'CN',
  IND: 'IN', INDIA: 'IN',
  SGP: 'SG', SINGAPORE: 'SG',
  ARE: 'AE', 'EMIRATI ARABI UNITI': 'AE', UAE: 'AE',
  SAU: 'SA', 'ARABIA SAUDITA': 'SA',
  TUR: 'TR', TURCHIA: 'TR', TURKEY: 'TR',
  EGY: 'EG', EGITTO: 'EG', EGYPT: 'EG',
  MAR: 'MA', MAROCCO: 'MA', MOROCCO: 'MA',
  NGA: 'NG', NIGERIA: 'NG',
  KEN: 'KE', KENYA: 'KE',
  ZAF: 'ZA', SUDAFRICA: 'ZA', 'SOUTH AFRICA': 'ZA',
  COG: 'CG', 'REPUBBLICA DEL CONGO': 'CG',
  COD: 'CD', 'RD CONGO': 'CD',
  BRA: 'BR', BRASILE: 'BR', BRAZIL: 'BR',
  ARG: 'AR', ARGENTINA: 'AR',
  MEX: 'MX', MESSICO: 'MX', MEXICO: 'MX',
  AUS: 'AU', AUSTRALIA: 'AU',
  NZL: 'NZ', 'NUOVA ZELANDA': 'NZ', 'NEW ZEALAND': 'NZ',
};

export function resolveEmergencyCountryKey(raw?: string): string {
  const clean = String(raw || '').trim().toUpperCase();
  if (!clean) return 'DEFAULT';
  if (WORLD_EMERGENCY_SERVICES[clean]) return clean;
  if (EMERGENCY_CODE_ALIASES[clean]) return EMERGENCY_CODE_ALIASES[clean];
  return 'DEFAULT';
}

export function getEmergencyServicesForCountry(countryCode?: string): CountryEmergencyNumbers {
  const key = resolveEmergencyCountryKey(countryCode);
  return WORLD_EMERGENCY_SERVICES[key] || WORLD_EMERGENCY_SERVICES.DEFAULT;
}

// Esempi di Punti del Mondo Reale per dimostrare i collegamenti esterni senza salvare dati pesanti
export const SAMPLE_REAL_WORLD_GATEWAY_PLACES: ExternalPlaceService[] = [
  {
    id: 'totem-super-1',
    name: 'Supermercato IperConad & Volantino Settimanale',
    category: 'supermarket_flyer',
    categoryLabel: 'Totem Volantino Offerte',
    badge: 'Totem Digitale',
    lat: 41.8905,
    lng: 12.4930,
    address: 'Via dei Fori Imperiali, Roma',
    city: 'Roma',
    countryCode: 'IT',
    externalLink: 'https://www.conad.it/volantini',
    externalLinkText: 'Sfoglia Volantino Ufficiale Online',
    navigationUrl: getDirectTurnByTurnUrl(41.8905, 12.4930, 'IperConad Roma'),
    description: 'Offerte settimanali, sconti freschi e promozioni di prossimità visualizzabili con 1 tap.',
    promo: 'Sconti fino al 40% su prodotti locali e cassa veloce.',
    hours: 'Lun-Dom: 08:00 - 21:00',
  },
  {
    id: 'totem-super-2',
    name: 'Esselunga Point & Offerte Smart',
    category: 'supermarket_flyer',
    categoryLabel: 'Totem Volantino Offerte',
    badge: 'Totem Digitale',
    lat: 45.4650,
    lng: 9.1910,
    address: 'Corso Vittorio Emanuele II, Milano',
    city: 'Milano',
    countryCode: 'IT',
    externalLink: 'https://www.esselunga.it/promozioni/volantini',
    externalLinkText: 'Apri Volantino Esselunga Diretto',
    navigationUrl: getDirectTurnByTurnUrl(45.4650, 9.1910, 'Esselunga Milano'),
    description: 'Promozioni di corsia, freschissimi e punti fedeltà visualizzabili dal link ufficiale.',
    promo: 'Fidaty Pi: Speciale Bio e Filiera Corta.',
    hours: 'Lun-Sab: 07:30 - 21:00',
  },
  {
    id: 'nightlife-1',
    name: 'Alcatraz Live Club & Disco',
    category: 'nightlife',
    categoryLabel: 'Discoteca & Musica Live',
    badge: 'Locale Aperto Stasera',
    lat: 45.4950,
    lng: 9.1830,
    address: 'Via Valtellina 25, Milano',
    city: 'Milano',
    countryCode: 'IT',
    externalLink: 'https://alcatrazmilano.it',
    externalLinkText: 'Programma Serata Ufficiale & Biglietti',
    navigationUrl: getDirectTurnByTurnUrl(45.4950, 9.1830, 'Alcatraz Milano'),
    description: 'Grande club con 3 piste musicali, concerti internazionali e serate DJ set.',
    promo: 'Ingresso convenzionato in lista e promozioni drink.',
    hours: 'Ven-Sab: 23:00 - 05:00',
  },
  {
    id: 'nightlife-2',
    name: 'Spazio 900 Roma Disco',
    category: 'nightlife',
    categoryLabel: 'Clubbing & Elettronica',
    badge: 'Vita Notturna',
    lat: 41.8350,
    lng: 12.4680,
    address: 'Piazza Guglielmo Marconi 26, Roma (EUR)',
    city: 'Roma',
    countryCode: 'IT',
    externalLink: 'https://www.spazio900roma.it',
    externalLinkText: 'Vedi Eventi Ufficiali Spazio 900',
    navigationUrl: getDirectTurnByTurnUrl(41.8350, 12.4680, 'Spazio 900 Roma'),
    description: "Eventi musicali d'avanguardia, scenografie luminose e serate esclusive.",
    promo: 'Drink inclusi per gruppi e tavoli dedicati.',
    hours: 'Giov-Sab: 23:30 - 04:30',
  },
  {
    id: 'fair-1',
    name: "Fiera dell'Artigianato e Mercato Rionale",
    category: 'event_fair',
    categoryLabel: 'Fiera di Paese & Tradizione',
    badge: 'Evento in Corso',
    lat: 41.8920,
    lng: 12.4850,
    address: 'Piazza Navona / Campo de Fiori, Roma',
    city: 'Roma',
    countryCode: 'IT',
    externalLink: 'https://www.comune.roma.it/web/it/eventi.page',
    externalLinkText: 'Programma Istituzionale Comune',
    navigationUrl: getDirectTurnByTurnUrl(41.8920, 12.4850, 'Piazza Navona Roma'),
    description: "Bancarelle d'antiquariato, sapori tipici del territorio, musica popolare e artigianato dal vivo.",
    promo: 'Ingresso libero e degustazioni guidate.',
    hours: 'Sabato e Domenica: 09:00 - 20:00',
  },
  {
    id: 'locker-1',
    name: 'Amazon Locker "Cassiopea" 24/7',
    category: 'locker',
    categoryLabel: 'Punto di Ritiro & Spedizioni',
    badge: 'Locker Automatico 24/7',
    lat: 41.8940,
    lng: 12.4810,
    address: 'Stazione Termini / Centro, Roma',
    city: 'Roma',
    countryCode: 'IT',
    externalLink: 'https://www.amazon.it/ulp',
    externalLinkText: 'Verifica Disponibilità Locker',
    navigationUrl: getDirectTurnByTurnUrl(41.8940, 12.4810, 'Amazon Locker Roma'),
    description: 'Armadietto self-service per ritirare e rendere pacchi con codice a barre.',
    promo: 'Ritiro garantito in 3 giorni senza code.',
    hours: 'Aperto 24 ore su 24',
  },
  {
    id: 'locker-2',
    name: 'InPost Locker & Fermopoint',
    category: 'locker',
    categoryLabel: 'Punto di Ritiro & Spedizioni',
    badge: 'InPost 24/7',
    lat: 45.4660,
    lng: 9.1880,
    address: 'Via San Babila 4, Milano',
    city: 'Milano',
    countryCode: 'IT',
    externalLink: 'https://inpost.it/trova-il-tuo-locker',
    externalLinkText: 'Cerca Codice Ritiro InPost',
    navigationUrl: getDirectTurnByTurnUrl(45.4660, 9.1880, 'InPost Milano San Babila'),
    description: 'Locker multi-corriere per ritiro pacchi nel quartiere.',
    promo: 'Zero emissioni con ritiro a piedi.',
    hours: '24/7',
  },
  {
    id: 'pro-1',
    name: 'Presidio Sanitario & Primo Ascolto Etico',
    category: 'pro_ethical',
    categoryLabel: 'Professionista Etico della Comunità',
    badge: 'Consulenza Etica Gratuita',
    lat: 41.8910,
    lng: 12.4800,
    address: 'Roma Centro',
    city: 'Roma',
    countryCode: 'IT',
    externalLink: 'https://www.dottori.it',
    externalLinkText: 'Portale Medico & Prenotazioni',
    navigationUrl: getDirectTurnByTurnUrl(41.8910, 12.4800, 'Studio Medico Roma'),
    description: 'Primo orientamento sanitario e supporto territoriale alla comunità.',
    promo: 'Risposta discreta in chat.',
    hours: 'Lun-Ven 18:00 - 20:00',
  },
  {
    id: 'pro-2',
    name: 'Officina & Assistenza Tecnica Etica Milano',
    category: 'pro_ethical',
    categoryLabel: 'Professionista Etico della Comunità',
    badge: 'Soccorso Tecnico Etico',
    lat: 45.4620,
    lng: 9.1850,
    address: 'Via Ripamonti, Milano',
    city: 'Milano',
    countryCode: 'IT',
    externalLink: 'https://www.google.com/maps/search/meccanico+milano',
    externalLinkText: 'Scheda Assistenza locale',
    navigationUrl: getDirectTurnByTurnUrl(45.4620, 9.1850, 'Officina Milano'),
    description: 'Supporto tecnico rapido per emergenze veicolari e manutenzione.',
    promo: 'Diagnosi iniziale di cortesia.',
    hours: 'Lun-Sab: 08:00 - 19:00',
  },
];

// Cache spaziale Overpass per evitare chiamate ripetute sulla stessa area (TTL 15 minuti)
const OVERPASS_GATEWAY_CACHE = new Map<
  string,
  { timestamp: number; places: ExternalPlaceService[]; source: 'overpass' | 'unavailable'; error?: string }
>();
const OVERPASS_CACHE_TTL_MS = 15 * 60 * 1000;

function makeAreaCacheKey(lat: number, lng: number): string {
  return `${lat.toFixed(2)},${lng.toFixed(2)}`;
}

function mapOverpassNodeToExternalPlace(
  el: any,
  fallbackCity: string,
  fallbackCountryCode: string
): ExternalPlaceService | null {
  const tags = el?.tags || {};
  const elLat = typeof el.lat === 'number' ? el.lat : el.center?.lat;
  const elLng = typeof el.lon === 'number' ? el.lon : el.center?.lon;
  if (!isValidCoord(elLat, elLng)) return null;

  const shop = tags.shop || '';
  const amenity = tags.amenity || '';
  const nameRaw = tags.name || tags['name:it'] || tags['name:en'] || tags.operator || tags.brand;
  if (!nameRaw) return null;

  let category: ExternalPlaceService['category'] = 'event_fair';
  let categoryLabel = 'Luogo Pubblico OpenStreetMap';
  let badge = 'OSM Verificato';

  if (shop === 'supermarket' || shop === 'department_store' || amenity === 'marketplace') {
    category = 'supermarket_flyer';
    categoryLabel = 'Mercato & Supermercato OSM';
    badge = 'Approvvigionamento';
  } else if (amenity === 'post_office' || amenity === 'parcel_locker') {
    category = 'locker';
    categoryLabel = 'Punto Postale & Ritiro OSM';
    badge = 'Ritiro Pacchi';
  } else if (amenity === 'pharmacy' || amenity === 'clinic' || amenity === 'hospital') {
    category = 'pro_ethical';
    categoryLabel = 'Presidio Sanitario & Farmacia';
    badge = 'Salute & Supporto';
  } else if (amenity === 'theatre' || amenity === 'arts_centre' || amenity === 'community_centre') {
    category = 'nightlife';
    categoryLabel = 'Cultura & Incontri Serali OSM';
    badge = 'Cultura Locale';
  } else if (amenity === 'townhall') {
    category = 'event_fair';
    categoryLabel = 'Centro Civico & Municipio OSM';
    badge = 'Spazio Civico';
  }

  const cityName =
    tags['addr:city'] || tags['addr:town'] || tags['addr:village'] || fallbackCity || 'Territorio Locale';
  const street = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' ');
  const address = street ? `${street}, ${cityName}` : `${cityName} (${elLat.toFixed(4)}, ${elLng.toFixed(4)})`;
  const website = typeof tags.website === 'string' && /^https?:\/\//i.test(tags.website)
    ? tags.website
    : `https://www.openstreetmap.org/${el.type || 'node'}/${el.id}`;

  return {
    id: `osm-gw-${el.type || 'node'}-${el.id}`,
    name: String(nameRaw),
    category,
    categoryLabel,
    badge,
    lat: elLat,
    lng: elLng,
    address,
    city: cityName,
    countryCode: (tags['addr:country'] || fallbackCountryCode || 'GLOBAL').toUpperCase(),
    externalLink: website,
    externalLinkText: tags.website ? 'Sito Ufficiale Attività' : 'Apri Scheda OpenStreetMap',
    navigationUrl: getDirectTurnByTurnUrl(elLat, elLng, String(nameRaw)),
    description: `Punto reale estratto da OpenStreetMap Overpass (${categoryLabel}).`,
    hours: tags.opening_hours || 'Orari su OpenStreetMap',
  };
}

export async function fetchRealExternalServicesForArea(
  lat: number,
  lng: number,
  cityName = '',
  countryCode = '',
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<{
  places: ExternalPlaceService[];
  source: 'overpass' | 'cache' | 'unavailable';
  error?: string;
}> {
  if (!isValidCoord(lat, lng)) {
    return { places: [], source: 'unavailable', error: 'Coordinate geografiche non valide' };
  }

  const key = makeAreaCacheKey(lat, lng);
  const now = Date.now();
  const cached = OVERPASS_GATEWAY_CACHE.get(key);
  if (cached && now - cached.timestamp < OVERPASS_CACHE_TTL_MS) {
    return {
      places: cached.places,
      source: cached.source === 'overpass' ? 'cache' : 'unavailable',
      error: cached.error,
    };
  }

  if (typeof fetchImpl !== 'function') {
    return { places: [], source: 'unavailable', error: 'Fetch API non disponibile' };
  }

  const query = `[out:json][timeout:10];(node["shop"="supermarket"](around:2500,${lat},${lng});node["amenity"~"^(pharmacy|post_office|parcel_locker|marketplace|townhall|community_centre)$"](around:2500,${lat},${lng});way["amenity"~"^(marketplace|townhall|hospital)$"](around:2500,${lat},${lng}););out center 20;`;
  const endpoints = [
    'https://overpass.openstreetmap.fr/api/interpreter',
    'https://overpass-api.de/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  ];

  const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';
  const useLocalProxy = isBrowser && fetchImpl === globalThis.fetch;

  if (useLocalProxy) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 11000) : null;
    try {
      const proxyRes = await fetchImpl('/api/osm/overpass', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ query }),
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (timeoutId) clearTimeout(timeoutId);
      if (proxyRes.ok) {
        const data = await proxyRes.json();
        const rawElements = Array.isArray(data?.elements) ? data.elements : [];
        const seenIds = new Set<string>();
        const places: ExternalPlaceService[] = [];
        for (const el of rawElements) {
          const mapped = mapOverpassNodeToExternalPlace(el, cityName, countryCode);
          if (!mapped) continue;
          if (seenIds.has(mapped.id)) continue;
          seenIds.add(mapped.id);
          places.push(mapped);
          if (places.length >= 16) break;
        }
        OVERPASS_GATEWAY_CACHE.set(key, {
          timestamp: now,
          places,
          source: 'overpass',
        });
        return { places, source: 'overpass' };
      }
    } catch {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }

  const requestHeaders: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
    Accept: 'application/json',
    ...(!isBrowser ? { 'User-Agent': 'HAVE2WANT-PLUS/1.0 (https://have2want.app)' } : {}),
  };

  let lastErrorMsg = 'Errore Overpass API';
  for (const endpoint of endpoints) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 9000) : null;

    try {
      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: requestHeaders,
        body: `data=${encodeURIComponent(query)}`,
        ...(controller ? { signal: controller.signal } : {}),
      });

      if (!res.ok) {
        lastErrorMsg = `Overpass HTTP ${res.status}`;
        if (timeoutId) clearTimeout(timeoutId);
        // Riprova sul mirror successivo solo per errori transitori o HTTP 406/429/5xx
        if ([406, 429, 500, 502, 503, 504].includes(res.status)) {
          continue;
        }
        return { places: [], source: 'unavailable', error: lastErrorMsg };
      }

      const data = await res.json();
      const rawElements = Array.isArray(data?.elements) ? data.elements : [];
      const seenIds = new Set<string>();
      const places: ExternalPlaceService[] = [];

      for (const el of rawElements) {
        const mapped = mapOverpassNodeToExternalPlace(el, cityName, countryCode);
        if (!mapped) continue;
        if (seenIds.has(mapped.id)) continue;
        seenIds.add(mapped.id);
        places.push(mapped);
        if (places.length >= 16) break;
      }

      OVERPASS_GATEWAY_CACHE.set(key, {
        timestamp: now,
        places,
        source: 'overpass',
      });

      if (timeoutId) clearTimeout(timeoutId);
      return { places, source: 'overpass' };
    } catch (err: any) {
      if (timeoutId) clearTimeout(timeoutId);
      lastErrorMsg =
        err?.name === 'AbortError' ? 'Timeout Overpass API' : err?.message || 'Errore Overpass API';
    }
  }

  return { places: [], source: 'unavailable', error: lastErrorMsg };
}

export function clearExternalGatewayCacheForTests(): void {
  OVERPASS_GATEWAY_CACHE.clear();
}

// Restituisce esclusivamente punti reali già in cache Overpass o nodi curati espliciti di Roma/Milano (ZERO pin inventati)
export function getExternalServicesForArea(
  lat: number,
  lng: number,
  cityName = '',
  _countryCode = ''
): ExternalPlaceService[] {
  if (!isValidCoord(lat, lng)) return [];

  const cached = OVERPASS_GATEWAY_CACHE.get(makeAreaCacheKey(lat, lng));
  if (cached && cached.places.length > 0) {
    return cached.places;
  }

  const cityLower = (cityName || '').toLowerCase();
  const isNearRome = Math.abs(lat - 41.8902) < 0.25 && Math.abs(lng - 12.4922) < 0.25;
  const isNearMilan = Math.abs(lat - 45.4642) < 0.25 && Math.abs(lng - 9.1900) < 0.25;

  if (cityLower.includes('roma') || isNearRome) {
    return SAMPLE_REAL_WORLD_GATEWAY_PLACES.filter((p) => p.city === 'Roma');
  }
  if (cityLower.includes('milan') || isNearMilan) {
    return SAMPLE_REAL_WORLD_GATEWAY_PLACES.filter((p) => p.city === 'Milano');
  }

  // Nessuna coordinata geometrica inventata per altre città: si attendono dati reali Overpass
  return [];
}

