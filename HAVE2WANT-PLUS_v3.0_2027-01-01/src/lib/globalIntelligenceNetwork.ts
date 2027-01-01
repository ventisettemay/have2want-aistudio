// HAVE2WANT PLUS — Global Independent Intelligence Network
// Completa la rete mondiale di fonti, categorie (35), agenti specializzati (16),
// motori di ricerca/discovery (8+4) e controllo di provenienza/indipendenza
// per il motore True Cost / Track & Trick esistente, senza ricostruirlo né
// duplicare i 4 agenti AI già presenti in contextualAiAgents.ts.

import { ContextualAgentId } from './contextualAiAgents';
import { COUNTRY_MARKETPLACES, ExternalMarketplace } from './externalMarketplaces';

export type VerificationStatus =
  | 'Verificato'
  | 'Parzialmente verificato'
  | 'Non verificato'
  | 'Non disponibile'
  | 'Accesso a pagamento'
  | 'Accesso su autorizzazione';

export type SourceFamilyId =
  | 'A_MEDIA'
  | 'B_PRODUCERS'
  | 'C_COMMERCE'
  | 'D_RESEARCH'
  | 'E_DATABASES'
  | 'F_DIGITAL';

export interface SourceFamilyDef {
  id: SourceFamilyId;
  code: 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
  label: string;
  shortLabel: string;
  description: string;
}

export const SOURCE_FAMILIES: readonly SourceFamilyDef[] = [
  {
    id: 'A_MEDIA',
    code: 'A',
    label: 'Informazione e Giornalismo',
    shortLabel: 'Media',
    description: 'Quotidiani, riviste specializzate, TV, agenzie di stampa, inchieste economiche e archivi giornalistici.',
  },
  {
    id: 'B_PRODUCERS',
    code: 'B',
    label: 'Produttori e Industria',
    shortLabel: 'Industria',
    description: 'Fabbriche, OEM/ODM, subfornitori, materie prime, componenti, ricambi, cataloghi e listini diretti.',
  },
  {
    id: 'C_COMMERCE',
    code: 'C',
    label: 'Commercio e Distribuzione',
    shortLabel: 'Commercio',
    description: 'Grossisti, importatori, esportatori, borse merci, marketplace B2B, cooperative e catene distributive.',
  },
  {
    id: 'D_RESEARCH',
    code: 'D',
    label: 'Ricerca e Competenza',
    shortLabel: 'Ricerca',
    description: 'Università, centri di ricerca, laboratori indipendenti, certificazioni, brevetti e pubblicazioni scientifiche.',
  },
  {
    id: 'E_DATABASES',
    code: 'E',
    label: 'Database e Informazione Economica',
    shortLabel: 'Database',
    description: 'Registri internazionali, banche dati doganali, prezzi storici, quotazioni, statistiche industriali e trasporti.',
  },
  {
    id: 'F_DIGITAL',
    code: 'F',
    label: 'Fonti Digitali',
    shortLabel: 'Digitali',
    description: 'Motori di ricerca, archivi web, API pubbliche/commerciali, portali tecnici, forum professionali e recensioni.',
  },
] as const;

export type WorldRegion =
  | 'Globale'
  | 'Europa'
  | 'Americhe'
  | 'Asia'
  | 'Africa'
  | 'Medio Oriente'
  | 'Oceania';

export type EconomicCategoryId =
  | 'cat_01_animali_veterinaria'
  | 'cat_02_alimentari_agricoltura'
  | 'cat_03_energia_carburanti'
  | 'cat_04_telecomunicazioni'
  | 'cat_05_professionisti_legali'
  | 'cat_06_farmaci_dispositivi_medici'
  | 'cat_07_trasporti_logistica'
  | 'cat_08_veicoli_ricambi'
  | 'cat_09_immobiliare_mutui'
  | 'cat_10_edilizia_materiali'
  | 'cat_11_banche_servizi_finanziari'
  | 'cat_12_investimenti_assicurazioni'
  | 'cat_13_elettronica_software'
  | 'cat_14_elettrodomestici'
  | 'cat_15_abbigliamento_tessile'
  | 'cat_16_mobili_arredamento'
  | 'cat_17_metalli_materie_prime'
  | 'cat_18_chimica_plastica'
  | 'cat_19_acqua_depurazione'
  | 'cat_20_turismo_ristorazione'
  | 'cat_21_formazione_istruzione'
  | 'cat_22_servizi_digitali_abbonamenti'
  | 'cat_23_artigianato_servizi_persona'
  | 'cat_24_pulizie_manutenzione'
  | 'cat_25_macchinari_industriali'
  | 'cat_26_energia_rinnovabile'
  | 'cat_27_sicurezza_servizi_tecnici'
  | 'cat_28_spedizioni_imballaggi'
  | 'cat_29_bambini_infanzia'
  | 'cat_30_casa_giardinaggio'
  | 'cat_31_sport_tempo_libero'
  | 'cat_32_arte_collezionismo'
  | 'cat_33_lusso_beni_usati'
  | 'cat_34_servizi_pubblici_privati'
  | 'cat_35_altre_categorie';

export interface EconomicCategoryDef {
  number: number;
  id: EconomicCategoryId;
  label: string;
  existingAppCategoryKeys: string[];
  appCoverageStatus: 'parziale' | 'scoperta';
  keywords: string[];
}

// 35 categorie economiche universali collegate alle 9 categorie già presenti in src/categories.ts
export const GLOBAL_ECONOMIC_CATEGORIES: readonly EconomicCategoryDef[] = [
  {
    number: 1,
    id: 'cat_01_animali_veterinaria',
    label: 'Animali, cani, gatti, allevamento e veterinaria',
    existingAppCategoryKeys: [],
    appCoverageStatus: 'scoperta',
    keywords: ['cane', 'cani', 'gatto', 'gatti', 'animale', 'animali', 'pet', 'veterinari', 'crocchette', 'mangime', 'allevament', 'dog', 'cat', 'vet'],
  },
  {
    number: 2,
    id: 'cat_02_alimentari_agricoltura',
    label: 'Alimentari, agricoltura e bevande',
    existingAppCategoryKeys: ['alimentari_km0'],
    appCoverageStatus: 'parziale',
    keywords: ['cibo', 'aliment', 'frutta', 'verdura', 'olio', 'vino', 'pasta', 'pane', 'latte', 'formaggi', 'carne', 'pesce', 'bevande', 'agricol', 'km0', 'food', 'grocery'],
  },
  {
    number: 3,
    id: 'cat_03_energia_carburanti',
    label: 'Gas, luce, carburanti ed energia',
    existingAppCategoryKeys: [],
    appCoverageStatus: 'scoperta',
    keywords: ['gas', 'luce', 'elettricit', 'bolletta', 'energia', 'carburante', 'benzina', 'diesel', 'gpl', 'metano', 'kwh', 'smc', 'enel', 'eni', 'fuel', 'power'],
  },
  {
    number: 4,
    id: 'cat_04_telecomunicazioni',
    label: 'Telecomunicazioni, telefoni e internet',
    existingAppCategoryKeys: ['elettronica_informatica'],
    appCoverageStatus: 'parziale',
    keywords: ['fibra', 'internet', 'sim', 'mobile', 'telefono', 'smartphone', '5g', 'roaming', 'operatore', 'wifi', 'telecom', 'broadband', 'tim', 'vodafone', 'iliad'],
  },
  {
    number: 5,
    id: 'cat_05_professionisti_legali',
    label: 'Avvocati, commercialisti e professionisti',
    existingAppCategoryKeys: ['servizi_lavoro_buoni', 'rete_specialisti_supporto'],
    appCoverageStatus: 'parziale',
    keywords: ['avvocat', 'commercialist', 'notaio', 'consulent', 'geometra', 'architett', 'ingegner', 'parcella', 'legale', 'fiscale', 'lawyer', 'accountant'],
  },
  {
    number: 6,
    id: 'cat_06_farmaci_dispositivi_medici',
    label: 'Farmaci, integratori, cosmetici e dispositivi medici',
    existingAppCategoryKeys: [],
    appCoverageStatus: 'scoperta',
    keywords: ['farmac', 'medicin', 'integrator', 'cosmetic', 'crema', 'dispositiv', 'medic', 'farmacia', 'sanitar', 'salute', 'pharma', 'drug', 'vitamin', 'supplement'],
  },
  {
    number: 7,
    id: 'cat_07_trasporti_logistica',
    label: 'Trasporti, voli, treni, navi e logistica',
    existingAppCategoryKeys: [],
    appCoverageStatus: 'scoperta',
    keywords: ['volo', 'voli', 'aereo', 'treno', 'nave', 'traghett', 'autobus', 'taxi', 'logistic', 'trasport', 'bigliett', 'flight', 'train', 'ferry', 'freight'],
  },
  {
    number: 8,
    id: 'cat_08_veicoli_ricambi',
    label: 'Automobili, motocicli, veicoli e ricambi',
    existingAppCategoryKeys: ['auto_moto_veicoli'],
    appCoverageStatus: 'parziale',
    keywords: ['auto', 'macchin', 'moto', 'scooter', 'bici', 'ebike', 'furgon', 'ricamb', 'pneumatic', 'gomme', 'freni', 'tagliand', 'car', 'motorcycle', 'spare'],
  },
  {
    number: 9,
    id: 'cat_09_immobiliare_mutui',
    label: 'Immobiliare, affitti, mutui e compravendite',
    existingAppCategoryKeys: [],
    appCoverageStatus: 'scoperta',
    keywords: ['casa', 'appartament', 'affitt', 'mutu', 'immobiliar', 'compravendit', 'rogito', 'condomini', 'agenzia', 'rent', 'mortgage', 'real estate', 'property'],
  },
  {
    number: 10,
    id: 'cat_10_edilizia_materiali',
    label: 'Edilizia, ristrutturazioni e materiali',
    existingAppCategoryKeys: ['attrezzi_lavoro'],
    appCoverageStatus: 'parziale',
    keywords: ['ediliz', 'ristruttur', 'cemento', 'matton', 'piastrell', 'cantiere', 'murator', 'legno', 'cartongesso', 'isolament', 'infiss', 'construction'],
  },
  {
    number: 11,
    id: 'cat_11_banche_servizi_finanziari',
    label: 'Banche, conti, carte e servizi finanziari',
    existingAppCategoryKeys: [],
    appCoverageStatus: 'scoperta',
    keywords: ['banca', 'conto', 'corrente', 'carta', 'credito', 'debito', 'bancomat', 'commission', 'bonific', 'prestit', 'tan', 'taeg', 'bank', 'card', 'loan'],
  },
  {
    number: 12,
    id: 'cat_12_investimenti_assicurazioni',
    label: 'Investimenti, fondi, ETF e assicurazioni',
    existingAppCategoryKeys: [],
    appCoverageStatus: 'scoperta',
    keywords: ['investiment', 'fondo', 'fondi', 'etf', 'azion', 'obbligazion', 'assicuraz', 'polizz', 'rca', 'vita', 'pensione', 'ter', 'insurance', 'equity'],
  },
  {
    number: 13,
    id: 'cat_13_elettronica_software',
    label: 'Elettronica, informatica e software',
    existingAppCategoryKeys: ['elettronica_informatica'],
    appCoverageStatus: 'parziale',
    keywords: ['pc', 'computer', 'laptop', 'notebook', 'tablet', 'cpu', 'gpu', 'stampant', 'monitor', 'software', 'app', 'licenz', 'saas', 'tv', 'elettronic', 'electronics'],
  },
  {
    number: 14,
    id: 'cat_14_elettrodomestici',
    label: 'Elettrodomestici e apparecchiature',
    existingAppCategoryKeys: [],
    appCoverageStatus: 'scoperta',
    keywords: ['lavatric', 'lavastovigli', 'frigo', 'forno', 'aspirapolver', 'condizionator', 'caldaia', 'asciugatric', 'elettrodomestic', 'appliance', 'washer'],
  },
  {
    number: 15,
    id: 'cat_15_abbigliamento_tessile',
    label: 'Abbigliamento, calzature e tessile',
    existingAppCategoryKeys: ['abbigliamento_accessori'],
    appCoverageStatus: 'parziale',
    keywords: ['abbigliament', 'vestit', 'scarpe', 'calzatur', 'giacc', 'magli', 'tessil', 'cotone', 'pelle', 'borsa', 'dpi', 'fashion', 'shoes', 'textile'],
  },
  {
    number: 16,
    id: 'cat_16_mobili_arredamento',
    label: 'Mobili, arredamento e complementi',
    existingAppCategoryKeys: ['arredamento_casa'],
    appCoverageStatus: 'parziale',
    keywords: ['mobil', 'arred', 'divan', 'tavol', 'sedi', 'letto', 'materass', 'armadi', 'cucina', 'lampad', 'furniture', 'sofa'],
  },
  {
    number: 17,
    id: 'cat_17_metalli_materie_prime',
    label: 'Metalli, minerali e materie prime',
    existingAppCategoryKeys: [],
    appCoverageStatus: 'scoperta',
    keywords: ['acciaio', 'alluminio', 'rame', 'oro', 'argento', 'ferro', 'litio', 'nichel', 'mineral', 'materie prime', 'commodit', 'steel', 'copper', 'gold'],
  },
  {
    number: 18,
    id: 'cat_18_chimica_plastica',
    label: 'Chimica, plastica e prodotti industriali',
    existingAppCategoryKeys: [],
    appCoverageStatus: 'scoperta',
    keywords: ['chimic', 'plastic', 'polimer', 'resin', 'vernic', 'solvent', 'adhesive', 'pvc', 'pet', 'chemical', 'industrial'],
  },
  {
    number: 19,
    id: 'cat_19_acqua_depurazione',
    label: 'Acqua, gestione idrica e depurazione',
    existingAppCategoryKeys: [],
    appCoverageStatus: 'scoperta',
    keywords: ['acqua', 'idric', 'depuraz', 'filtro', 'addolcitor', 'acquedott', 'tariffe idriche', 'water', 'filtration'],
  },
  {
    number: 20,
    id: 'cat_20_turismo_ristorazione',
    label: 'Turismo, alberghi e ristorazione',
    existingAppCategoryKeys: [],
    appCoverageStatus: 'scoperta',
    keywords: ['hotel', 'alberg', 'b&b', 'vacanz', 'ristor', 'pizz', 'catering', 'turism', 'viagg', 'booking', 'travel', 'restaurant'],
  },
  {
    number: 21,
    id: 'cat_21_formazione_istruzione',
    label: 'Formazione, istruzione e corsi',
    existingAppCategoryKeys: ['libri_scuola_cultura'],
    appCoverageStatus: 'parziale',
    keywords: ['corso', 'corsi', 'master', 'universit', 'scuol', 'ripetizion', 'libro', 'libri', 'formazion', 'lezione', 'education', 'training'],
  },
  {
    number: 22,
    id: 'cat_22_servizi_digitali_abbonamenti',
    label: 'Servizi digitali e abbonamenti',
    existingAppCategoryKeys: [],
    appCoverageStatus: 'scoperta',
    keywords: ['abbonament', 'streaming', 'cloud', 'hosting', 'dominio', 'paywall', 'subscription', 'rinnovo', 'automatico', 'digital'],
  },
  {
    number: 23,
    id: 'cat_23_artigianato_servizi_persona',
    label: 'Artigianato e servizi alla persona',
    existingAppCategoryKeys: ['servizi_lavoro_buoni'],
    appCoverageStatus: 'parziale',
    keywords: ['artigian', 'falegnam', 'sart', 'parrucchier', 'estetist', 'barbier', 'fabbric', 'calzolaio', 'idraulic', 'elettricist'],
  },
  {
    number: 24,
    id: 'cat_24_pulizie_manutenzione',
    label: 'Pulizie, manutenzione e assistenza',
    existingAppCategoryKeys: ['servizi_lavoro_buoni'],
    appCoverageStatus: 'parziale',
    keywords: ['pulizi', 'manutenzion', 'assistenz', 'riparaz', 'sanificaz', 'disinfest', 'tecnic', 'cleaning', 'maintenance', 'repair'],
  },
  {
    number: 25,
    id: 'cat_25_macchinari_industriali',
    label: 'Macchinari e attrezzature industriali',
    existingAppCategoryKeys: ['attrezzi_lavoro'],
    appCoverageStatus: 'parziale',
    keywords: ['macchinari', 'cnc', 'tornio', 'pressa', 'compress', 'saldatric', 'muletto', 'escavator', 'attrezzatur', 'industrial', 'machinery'],
  },
  {
    number: 26,
    id: 'cat_26_energia_rinnovabile',
    label: 'Energia rinnovabile e impianti',
    existingAppCategoryKeys: [],
    appCoverageStatus: 'scoperta',
    keywords: ['fotovoltaic', 'solare', 'pannell', 'eolico', 'batteri', 'accumul', 'pompa di calore', 'inverter', 'renewable', 'solar', 'wind'],
  },
  {
    number: 27,
    id: 'cat_27_sicurezza_servizi_tecnici',
    label: 'Sicurezza e servizi tecnici',
    existingAppCategoryKeys: [],
    appCoverageStatus: 'scoperta',
    keywords: ['allarme', 'videosorveglianz', 'telecamera', 'antifurto', 'vigilanza', 'antincend', 'cyber', 'security', 'alarm'],
  },
  {
    number: 28,
    id: 'cat_28_spedizioni_imballaggi',
    label: 'Spedizioni, imballaggi e magazzinaggio',
    existingAppCategoryKeys: [],
    appCoverageStatus: 'scoperta',
    keywords: ['spedizion', 'corrier', 'pacco', 'dogana', 'imballagg', 'scatole', 'pallet', 'magazzin', 'shipping', 'courier', 'packaging'],
  },
  {
    number: 29,
    id: 'cat_29_bambini_infanzia',
    label: 'Prodotti per bambini e infanzia',
    existingAppCategoryKeys: [],
    appCoverageStatus: 'scoperta',
    keywords: ['bambin', 'neonato', 'passeggin', 'pannolin', 'seggiolin', 'giocattol', 'infanzi', 'baby', 'kids', 'toy'],
  },
  {
    number: 30,
    id: 'cat_30_casa_giardinaggio',
    label: 'Prodotti per la casa e giardinaggio',
    existingAppCategoryKeys: ['attrezzi_lavoro', 'arredamento_casa'],
    appCoverageStatus: 'parziale',
    keywords: ['giardin', 'piante', 'prato', 'tosaerba', 'motoseg', 'decespugliat', 'detersiv', 'casalingh', 'garden', 'home'],
  },
  {
    number: 31,
    id: 'cat_31_sport_tempo_libero',
    label: 'Sport, tempo libero e attrezzature',
    existingAppCategoryKeys: [],
    appCoverageStatus: 'scoperta',
    keywords: ['sport', 'palestr', 'fitness', 'calcio', 'tennis', 'sci', 'piscin', 'camping', 'tenda', 'chitarra', 'musica', 'outdoor'],
  },
  {
    number: 32,
    id: 'cat_32_arte_collezionismo',
    label: 'Arte, antiquariato e collezionismo',
    existingAppCategoryKeys: [],
    appCoverageStatus: 'scoperta',
    keywords: ['arte', 'quadr', 'antiquariat', 'collezion', 'monet', 'francoboll', 'vinil', 'scultur', 'auction', 'vintage'],
  },
  {
    number: 33,
    id: 'cat_33_lusso_beni_usati',
    label: 'Prodotti di lusso e beni usati',
    existingAppCategoryKeys: [],
    appCoverageStatus: 'scoperta',
    keywords: ['luss', 'orolog', 'rolex', 'gioiell', 'diamant', 'second hand', 'usat', 'ricondizionat', 'refurbished', 'luxury'],
  },
  {
    number: 34,
    id: 'cat_34_servizi_pubblici_privati',
    label: 'Servizi pubblici e privati',
    existingAppCategoryKeys: ['servizi_lavoro_buoni'],
    appCoverageStatus: 'parziale',
    keywords: ['comune', 'tasse', 'tari', 'rifiut', 'poste', 'pratiche', 'certificat', 'patronat', 'pubblic', 'municipal', 'utility'],
  },
  {
    number: 35,
    id: 'cat_35_altre_categorie',
    label: 'Qualsiasi altra categoria non elencata',
    existingAppCategoryKeys: [],
    appCoverageStatus: 'scoperta',
    keywords: [],
  },
] as const;

export type SearchEngineId =
  | 'google_search'
  | 'bing_search'
  | 'brave_search'
  | 'exa'
  | 'tavily'
  | 'you_com'
  | 'firecrawl'
  | 'serpapi'
  | 'common_crawl'
  | 'wayback_machine'
  | 'mojeek'
  | 'marginalia';

export interface SearchEngineDef {
  id: SearchEngineId;
  name: string;
  isCoreRequested: boolean;
  isTruthSource: false;
  role: string;
  apiEndpoint: string;
  authMode: string;
  accessStatus: VerificationStatus;
  verificationStatus: VerificationStatus;
  note: string;
}

// Motori di ricerca e discovery: NON fonti di verità, solo strumenti per individuare fonti originali.
export const SEARCH_DISCOVERY_ENGINES: readonly SearchEngineDef[] = [
  {
    id: 'google_search',
    name: 'Google Search',
    isCoreRequested: true,
    isTruthSource: false,
    role: 'Scoperta web globale, PDF tecnici, listini e news locali in tutte le lingue.',
    apiEndpoint: 'https://www.googleapis.com/customsearch/v1',
    authMode: 'API Key + Programmable Search Engine ID (server-side)',
    accessStatus: 'Accesso a pagamento',
    verificationStatus: 'Verificato',
    note: 'Non ancora collegato nel runtime Have2Want; quota gratuita limitata oltre la quale è a pagamento.',
  },
  {
    id: 'bing_search',
    name: 'Microsoft Bing',
    isCoreRequested: true,
    isTruthSource: false,
    role: 'Indicizzazione alternativa web/news/commerce e verifica incrociata di copertura.',
    apiEndpoint: 'https://api.bing.microsoft.com/v7.0/search',
    authMode: 'Ocp-Apim-Subscription-Key (server-side)',
    accessStatus: 'Accesso a pagamento',
    verificationStatus: 'Parzialmente verificato',
    note: 'Stato API commerciali soggetto a variazioni Microsoft/Azure; verificare disponibilità contrattuale.',
  },
  {
    id: 'brave_search',
    name: 'Brave Search',
    isCoreRequested: true,
    isTruthSource: false,
    role: 'Indice web indipendente per ridurre la dipendenza da un singolo motore.',
    apiEndpoint: 'https://api.search.brave.com/res/v1/web/search',
    authMode: 'X-Subscription-Token (server-side)',
    accessStatus: 'Accesso a pagamento',
    verificationStatus: 'Verificato',
    note: 'Non ancora collegato nel runtime; richiede chiave server-side dedicata.',
  },
  {
    id: 'exa',
    name: 'Exa',
    isCoreRequested: true,
    isTruthSource: false,
    role: 'Ricerca semantica di documentazione tecnica, studi, fornitori e fonti primarie.',
    apiEndpoint: 'https://api.exa.ai/search',
    authMode: 'x-api-key (server-side)',
    accessStatus: 'Accesso a pagamento',
    verificationStatus: 'Verificato',
    note: 'Non ancora collegato nel runtime; utile per scoprire produttori OEM/ODM e paper tecnici.',
  },
  {
    id: 'tavily',
    name: 'Tavily',
    isCoreRequested: true,
    isTruthSource: false,
    role: 'Discovery orientata a agenti di ricerca con estrazione citazioni e fonti.',
    apiEndpoint: 'https://api.tavily.com/search',
    authMode: 'API Key (server-side)',
    accessStatus: 'Accesso a pagamento',
    verificationStatus: 'Verificato',
    note: 'Non ancora collegato nel runtime; verificare sempre il documento originale citato.',
  },
  {
    id: 'you_com',
    name: 'You.com',
    isCoreRequested: true,
    isTruthSource: false,
    role: 'Ricerca web/news con snippet strutturati per discovery rapida.',
    apiEndpoint: 'https://api.ydc-index.io/search',
    authMode: 'X-API-Key (server-side)',
    accessStatus: 'Accesso a pagamento',
    verificationStatus: 'Parzialmente verificato',
    note: 'Richiede verifica contrattuale API e attribuzione chiara delle fonti primarie.',
  },
  {
    id: 'firecrawl',
    name: 'Firecrawl',
    isCoreRequested: true,
    isTruthSource: false,
    role: 'Acquisizione strutturata di pagine pubbliche, cataloghi e schede tecniche nel rispetto dei ToS.',
    apiEndpoint: 'https://api.firecrawl.dev/v1/scrape',
    authMode: 'Bearer API Key (server-side)',
    accessStatus: 'Accesso a pagamento',
    verificationStatus: 'Verificato',
    note: 'Non aggirare mai paywall, login o protezioni anti-bot; rispettare robots.txt e ToS.',
  },
  {
    id: 'serpapi',
    name: 'SerpAPI',
    isCoreRequested: true,
    isTruthSource: false,
    role: 'Accesso strutturato multi-motore per risultati shopping, mappe e news per paese/lingua.',
    apiEndpoint: 'https://serpapi.com/search.json',
    authMode: 'api_key query server-side',
    accessStatus: 'Accesso a pagamento',
    verificationStatus: 'Verificato',
    note: 'Solo discovery di riferimenti esterni; verificare sempre la pagina originale del venditore.',
  },
  {
    id: 'common_crawl',
    name: 'Common Crawl',
    isCoreRequested: false,
    isTruthSource: false,
    role: 'Archivio web aperto storico su scala globale per recuperare pagine e listini archiviati.',
    apiEndpoint: 'https://index.commoncrawl.org/',
    authMode: 'Nessuna (rispettare rate limit pubblici)',
    accessStatus: 'Verificato',
    verificationStatus: 'Verificato',
    note: 'Dati storici: non presentare mai uno snapshot passato come prezzo attuale.',
  },
  {
    id: 'wayback_machine',
    name: 'Internet Archive Wayback Machine',
    isCoreRequested: false,
    isTruthSource: false,
    role: 'Verifica storica di pagine prodotto, termini contrattuali e variazioni di listino nel tempo.',
    apiEndpoint: 'https://archive.org/wayback/available',
    authMode: 'Nessuna per lookup base (rispettare rate limit)',
    accessStatus: 'Verificato',
    verificationStatus: 'Verificato',
    note: 'Fondamentale per la catena di provenienza e per controllare modifiche retroattive ai contratti.',
  },
  {
    id: 'mojeek',
    name: 'Mojeek',
    isCoreRequested: false,
    isTruthSource: false,
    role: 'Motore di ricerca con crawler e indice indipendenti da Google/Bing.',
    apiEndpoint: 'https://www.mojeek.com/search',
    authMode: 'API su autorizzazione / chiave commerciale',
    accessStatus: 'Accesso su autorizzazione',
    verificationStatus: 'Parzialmente verificato',
    note: 'Copertura linguistica più ristretta ma indipendenza di indice.',
  },
  {
    id: 'marginalia',
    name: 'Marginalia Search',
    isCoreRequested: false,
    isTruthSource: false,
    role: 'Discovery di blog tecnici, siti artigianali e documentazione non commerciale.',
    apiEndpoint: 'https://search.marginalia.nu/',
    authMode: 'Non disponibile / API limitata',
    accessStatus: 'Non disponibile',
    verificationStatus: 'Parzialmente verificato',
    note: 'Utile per scoprire documentazione indipendente e guide tecniche di nicchia.',
  },
] as const;

// I 4 ruoli AI di supervisione esistenti richiesti dal Master Prompt (non riscritti, solo integrati)
export type OversightAiRoleId =
  | 'AI_1_RESEARCH'
  | 'AI_2_VERIFICATION'
  | 'AI_3_COMPARISON'
  | 'AI_4_AUDIT_LEGAL';

export interface OversightAiRoleDef {
  id: OversightAiRoleId;
  code: 'AI 1' | 'AI 2' | 'AI 3' | 'AI 4';
  label: string;
  challengePowers: string[];
}

export const OVERSIGHT_AI_ROLES: readonly OversightAiRoleDef[] = [
  {
    id: 'AI_1_RESEARCH',
    code: 'AI 1',
    label: 'Intelligence Research',
    challengePowers: ['Provenienza', 'Fonti mancanti', 'Copertura geografica e linguistica'],
  },
  {
    id: 'AI_2_VERIFICATION',
    code: 'AI 2',
    label: 'Verification Intelligence',
    challengePowers: ['Attendibilità', 'Dipendenza tra fonti', 'Contraddizioni e conflitti d’interesse'],
  },
  {
    id: 'AI_3_COMPARISON',
    code: 'AI 3',
    label: 'Comparison Intelligence',
    challengePowers: ['Prezzi esposti vs parametri ufficiali', 'Equivalenze prodotto/servizio', 'Rietichettatura e filiera pre-commercializzazione'],
  },
  {
    id: 'AI_4_AUDIT_LEGAL',
    code: 'AI 4',
    label: 'Audit & Legal Intelligence',
    challengePowers: ['Obblighi, doveri e clausole', 'Assenza di riscontri o produttore non dichiarato', 'GDPR, licenze, limiti della fonte (inclusa AI)'],
  },
] as const;

export const TRACK_TRICK_VERIFICATION_PERIMETER = {
  included: [
    'Filiera pre-commercializzazione: rietichettatura, private label e produttore effettivo dichiarato o assente su atti, etichette, codici modello, brevetti e richiami.',
    'Opacità di prodotto e servizio: documentazione incompleta, assenza di riferimenti per verifica indipendente, garanzie e condizioni contrattuali.',
    'Prezzi liberi contro parametri pubblici: confronto con tabelle, tariffe di riferimento, obblighi e doveri pubblicati nei servizi (es. professionisti, energia, banche, assicurazioni).',
    'Pesatura delle fonti: nessuna notizia, sito web o risposta AI è neutra assoluta — ogni informazione va pesata su origine, interessi economici, documenti citati e conferme indipendenti.',
  ],
  excluded: [
    'Costi aziendali interni: spese private di fabbrica, stipendi, contabilità industriale e margini interni non documentati.',
    'Accuse senza riscontro: nessuna imputazione contro marchi, professionisti o testate in assenza di documento verificabile.',
    'Verità uniche o automatiche: giornali, TV, motori di ricerca, marketplace e la stessa AI non vengono mai trattati come fonti infallibili.',
  ],
} as const;

export type SpecializedAgentId =
  | 'global_source_discovery'
  | 'industrial_intelligence'
  | 'manufacturer_intelligence'
  | 'wholesale_intelligence'
  | 'commodity_intelligence'
  | 'retail_intelligence'
  | 'service_intelligence'
  | 'local_market_intelligence'
  | 'media_intelligence'
  | 'scientific_intelligence'
  | 'ownership_intelligence'
  | 'conflict_intelligence'
  | 'api_discovery_intelligence'
  | 'source_verification_intelligence'
  | 'historical_price_intelligence'
  | 'global_language_intelligence';

export interface SpecializedResearchAgentDef {
  id: SpecializedAgentId;
  name: string;
  specialization: string;
  sourceFamilies: SourceFamilyId[];
  feedsAiRoles: OversightAiRoleId[];
  linkedContextualAgentId: ContextualAgentId;
  canDeclareFinalConclusion: false;
}

export const SPECIALIZED_RESEARCH_AGENTS: readonly SpecializedResearchAgentDef[] = [
  {
    id: 'global_source_discovery',
    name: 'Global Source Discovery',
    specialization: 'Ricerca mondiale di fonti primarie e secondarie per qualsiasi prodotto, servizio o Paese.',
    sourceFamilies: ['A_MEDIA', 'B_PRODUCERS', 'C_COMMERCE', 'D_RESEARCH', 'E_DATABASES', 'F_DIGITAL'],
    feedsAiRoles: ['AI_1_RESEARCH'],
    linkedContextualAgentId: 'TRACKTRICK',
    canDeclareFinalConclusion: false,
  },
  {
    id: 'industrial_intelligence',
    name: 'Industrial Intelligence',
    specialization: 'Filiera pre-commercializzazione, rietichettatura, produttore effettivo dichiarato o assente (esclusi costi aziendali interni).',
    sourceFamilies: ['B_PRODUCERS', 'E_DATABASES'],
    feedsAiRoles: ['AI_1_RESEARCH', 'AI_3_COMPARISON'],
    linkedContextualAgentId: 'TRACKTRICK',
    canDeclareFinalConclusion: false,
  },
  {
    id: 'manufacturer_intelligence',
    name: 'Manufacturer Intelligence',
    specialization: 'Identificazione dei produttori originali (OEM/ODM), stabilimenti e subfornitori.',
    sourceFamilies: ['B_PRODUCERS', 'D_RESEARCH', 'E_DATABASES'],
    feedsAiRoles: ['AI_1_RESEARCH', 'AI_2_VERIFICATION'],
    linkedContextualAgentId: 'TRACKTRICK',
    canDeclareFinalConclusion: false,
  },
  {
    id: 'wholesale_intelligence',
    name: 'Wholesale Intelligence',
    specialization: 'Prezzi all’ingrosso, importatori, esportatori, borse merci e piattaforme B2B.',
    sourceFamilies: ['C_COMMERCE', 'E_DATABASES'],
    feedsAiRoles: ['AI_1_RESEARCH', 'AI_3_COMPARISON'],
    linkedContextualAgentId: 'SEARCH_TRADE',
    canDeclareFinalConclusion: false,
  },
  {
    id: 'commodity_intelligence',
    name: 'Commodity Intelligence',
    specialization: 'Materie prime, metalli, energia, prodotti agricoli e quotazioni storiche.',
    sourceFamilies: ['C_COMMERCE', 'E_DATABASES', 'A_MEDIA'],
    feedsAiRoles: ['AI_1_RESEARCH', 'AI_3_COMPARISON'],
    linkedContextualAgentId: 'TRACKTRICK',
    canDeclareFinalConclusion: false,
  },
  {
    id: 'retail_intelligence',
    name: 'Retail Intelligence',
    specialization: 'Prezzi al dettaglio, promozioni, spese accessorie e confronti equivalenti.',
    sourceFamilies: ['C_COMMERCE', 'F_DIGITAL'],
    feedsAiRoles: ['AI_3_COMPARISON'],
    linkedContextualAgentId: 'SEARCH_TRADE',
    canDeclareFinalConclusion: false,
  },
  {
    id: 'service_intelligence',
    name: 'Service Intelligence',
    specialization: 'Costi e tariffe dei servizi professionali, energia, telco, banche, assicurazioni e trasporti.',
    sourceFamilies: ['A_MEDIA', 'D_RESEARCH', 'E_DATABASES', 'F_DIGITAL'],
    feedsAiRoles: ['AI_3_COMPARISON', 'AI_4_AUDIT_LEGAL'],
    linkedContextualAgentId: 'TRACKTRICK',
    canDeclareFinalConclusion: false,
  },
  {
    id: 'local_market_intelligence',
    name: 'Local Market Intelligence',
    specialization: 'Prezzi territoriali, produttori locali Km 0, artigiani e mercati cittadini.',
    sourceFamilies: ['C_COMMERCE', 'A_MEDIA', 'F_DIGITAL'],
    feedsAiRoles: ['AI_1_RESEARCH', 'AI_3_COMPARISON'],
    linkedContextualAgentId: 'SEARCH_TRADE',
    canDeclareFinalConclusion: false,
  },
  {
    id: 'media_intelligence',
    name: 'Media Intelligence',
    specialization: 'Giornali, TV, agenzie di stampa, giornalismo investigativo ed economico.',
    sourceFamilies: ['A_MEDIA'],
    feedsAiRoles: ['AI_1_RESEARCH', 'AI_2_VERIFICATION'],
    linkedContextualAgentId: 'TRACKTRICK',
    canDeclareFinalConclusion: false,
  },
  {
    id: 'scientific_intelligence',
    name: 'Scientific Intelligence',
    specialization: 'Studi accademici, brevetti, laboratori indipendenti e documentazione tecnica.',
    sourceFamilies: ['D_RESEARCH'],
    feedsAiRoles: ['AI_2_VERIFICATION', 'AI_4_AUDIT_LEGAL'],
    linkedContextualAgentId: 'TRACKTRICK',
    canDeclareFinalConclusion: false,
  },
  {
    id: 'ownership_intelligence',
    name: 'Ownership Intelligence',
    specialization: 'Proprietà effettiva, codici LEI, partecipazioni societarie e collegamenti di gruppo.',
    sourceFamilies: ['E_DATABASES', 'A_MEDIA'],
    feedsAiRoles: ['AI_2_VERIFICATION', 'AI_4_AUDIT_LEGAL'],
    linkedContextualAgentId: 'TRACKTRICK',
    canDeclareFinalConclusion: false,
  },
  {
    id: 'conflict_intelligence',
    name: 'Conflict Intelligence',
    specialization: 'Conflitti d’interesse, finanziatori, sponsorizzazioni e dipendenze economiche.',
    sourceFamilies: ['A_MEDIA', 'E_DATABASES', 'D_RESEARCH'],
    feedsAiRoles: ['AI_2_VERIFICATION', 'AI_4_AUDIT_LEGAL'],
    linkedContextualAgentId: 'TRACKTRICK',
    canDeclareFinalConclusion: false,
  },
  {
    id: 'api_discovery_intelligence',
    name: 'API Discovery Intelligence',
    specialization: 'Scoperta di API ufficiali, documentazione tecnica, licenze, limiti e costi di accesso.',
    sourceFamilies: ['F_DIGITAL', 'E_DATABASES'],
    feedsAiRoles: ['AI_1_RESEARCH', 'AI_4_AUDIT_LEGAL'],
    linkedContextualAgentId: 'ACTIONFLOW',
    canDeclareFinalConclusion: false,
  },
  {
    id: 'source_verification_intelligence',
    name: 'Source Verification Intelligence',
    specialization: 'Autenticazione documentale, catena di provenienza e controllo duplicazioni tra fonti.',
    sourceFamilies: ['A_MEDIA', 'D_RESEARCH', 'E_DATABASES', 'F_DIGITAL'],
    feedsAiRoles: ['AI_2_VERIFICATION'],
    linkedContextualAgentId: 'TRACKTRICK',
    canDeclareFinalConclusion: false,
  },
  {
    id: 'historical_price_intelligence',
    name: 'Historical Price Intelligence',
    specialization: 'Storico dei prezzi, archivi web e distinzione netta tra prezzi passati e attuali.',
    sourceFamilies: ['E_DATABASES', 'F_DIGITAL'],
    feedsAiRoles: ['AI_3_COMPARISON', 'AI_2_VERIFICATION'],
    linkedContextualAgentId: 'TRACKTRICK',
    canDeclareFinalConclusion: false,
  },
  {
    id: 'global_language_intelligence',
    name: 'Global Language Intelligence',
    specialization: 'Ricerca multilingue locale su fonti non inglesi/non italiane in ogni continente.',
    sourceFamilies: ['A_MEDIA', 'B_PRODUCERS', 'C_COMMERCE', 'D_RESEARCH', 'F_DIGITAL'],
    feedsAiRoles: ['AI_1_RESEARCH'],
    linkedContextualAgentId: 'CREATOR_ADS',
    canDeclareFinalConclusion: false,
  },
] as const;

// Scheda obbligatoria a 25 campi per OGNI fonte del catalogo mondiale
export interface MandatorySourceCard {
  id: string;
  // 1. Nome
  name: string;
  // 2. Categoria (macro-famiglia A-F)
  family: SourceFamilyId;
  subType: string;
  // 3. Paese sede / origine
  country: string;
  // 4. Copertura geografica
  geographicCoverage: WorldRegion[];
  // 5. Settori coperti (ID dalle 35 categorie economiche)
  sectors: EconomicCategoryId[];
  // 6. Proprietario effettivo, se verificabile
  beneficialOwner: string;
  // 7. Finanziatori, se documentati
  funders: string;
  // 8. Eventuali collegamenti societari
  corporateLinks: string;
  // 9. Tipologia di informazioni possedute
  informationType: string;
  // 10. Tipologia di dati realmente disponibili
  availableDataTypes: string;
  // 11. Prezzi e listini disponibili
  pricingAvailability: VerificationStatus;
  // 12. Disponibilità di documenti originali
  originalDocsAvailability: VerificationStatus;
  // 13. API ufficiale
  officialApi: VerificationStatus;
  // 14. Documentazione tecnica
  technicalDocsUrl: string;
  // 15. Endpoint
  endpointUrl: string;
  // 16. Sistema di autenticazione
  authSystem: string;
  // 17. Limiti di utilizzo
  rateLimits: string;
  // 18. Costi di accesso
  accessCost: VerificationStatus;
  // 19. Licenza e diritti di utilizzo
  licenseAndRights: string;
  // 20. Frequenza di aggiornamento
  updateFrequency: string;
  // 21. Modalità di acquisizione
  acquisitionMethod: string;
  // 22. Attendibilità documentale (mai automatica per reputazione o natura statale)
  documentaryReliability: VerificationStatus;
  // 23. Eventuali conflitti d'interesse
  conflictsOfInterest: string;
  // 24. Limiti e lacune informative
  limitationsAndGaps: string;
  // 25. Fonti indipendenti con cui effettuare la verifica
  independentVerificationSources: string[];
  // Ruolo reale: fonte informativa/documentale oppure canale commerciale di confronto offerte
  roleType?: 'fonte_informativa' | 'canale_commerciale';
  // Stato integrazione tecnica nel runtime Have2Want
  runtimeStatus: 'integrata' | 'catalogo_pronto' | 'richiede_chiave_o_accordo';
  // Dominio normalizzato per controllo duplicati (include primo path per domini ombrello come ec.europa.eu)
  domain?: string;
}

export type SourceRoleType = 'fonte_informativa' | 'canale_commerciale';

/** Distingue nettamente le fonti informative dai canali commerciali/marketplace. */
export function getSourceRole(src: MandatorySourceCard): SourceRoleType {
  return src.roleType ?? 'fonte_informativa';
}

const ALL_SECTORS_NOTE: EconomicCategoryId[] = [
  'cat_02_alimentari_agricoltura',
  'cat_03_energia_carburanti',
  'cat_07_trasporti_logistica',
  'cat_11_banche_servizi_finanziari',
  'cat_13_elettronica_software',
  'cat_17_metalli_materie_prime',
  'cat_34_servizi_pubblici_privati',
  'cat_35_altre_categorie',
];

// Catalogo mondiale esteso e verificato con stati onesti (senza inventare proprietà/costi ignoti).
export const GLOBAL_INTELLIGENCE_SOURCES: readonly MandatorySourceCard[] = [
  // === A. INFORMAZIONE E GIORNALISMO ===
  {
    id: 'src_media_reuters',
    name: 'Reuters',
    family: 'A_MEDIA',
    subType: 'Agenzia di stampa internazionale',
    country: 'Canada / Regno Unito',
    geographicCoverage: ['Globale', 'Europa', 'Americhe', 'Asia', 'Africa', 'Medio Oriente', 'Oceania'],
    sectors: ALL_SECTORS_NOTE,
    beneficialOwner: 'Parzialmente verificato (gruppo Thomson Reuters; assetto azionario pubblico da riverificare per singolo dispaccio)',
    funders: 'Abbonamenti editoriali, terminali e licenze dati commerciali',
    corporateLinks: 'Thomson Reuters Corporation; verificare collegamenti commerciali per settore',
    informationType: 'Notizie economiche, materie prime, aziende e mercati globali',
    availableDataTypes: 'Articoli, dispacci, segnalazioni di bilancio e trend prezzi',
    pricingAvailability: 'Accesso a pagamento',
    originalDocsAvailability: 'Parzialmente verificato',
    officialApi: 'Accesso su autorizzazione',
    technicalDocsUrl: 'https://www.reuters.com/',
    endpointUrl: 'Non disponibile',
    authSystem: 'Contratto enterprise / licenza news',
    rateLimits: 'Accesso su autorizzazione',
    accessCost: 'Accesso a pagamento',
    licenseAndRights: 'Copyright proprietario; vietato scraping o ripubblicazione non licenziata',
    updateFrequency: 'Tempo reale',
    acquisitionMethod: 'Riferimento verificabile / licenza commerciale',
    documentaryReliability: 'Parzialmente verificato',
    conflictsOfInterest: 'Potenziali relazioni commerciali con inserzionisti e abbonati corporate; verificare fonte primaria citata',
    limitationsAndGaps: 'Molti dispacci sono protetti da paywall o ripresi da altri giornali (non contarli come conferme separate)',
    independentVerificationSources: ['src_db_sec_edgar', 'src_db_eurostat', 'src_media_ap'],
    runtimeStatus: 'richiede_chiave_o_accordo',
    domain: 'reuters.com',
  },
  {
    id: 'src_media_ap',
    name: 'Associated Press (AP)',
    family: 'A_MEDIA',
    subType: 'Agenzia di stampa cooperativa',
    country: 'Stati Uniti',
    geographicCoverage: ['Globale', 'Americhe', 'Europa', 'Asia', 'Africa', 'Medio Oriente', 'Oceania'],
    sectors: ALL_SECTORS_NOTE,
    beneficialOwner: 'Cooperativa non profit di testate giornalistiche (statuto pubblico; verificare soci rilevanti)',
    funders: 'Quote dei membri e licenze di sindacazione',
    corporateLinks: 'Rete di testate affiliate',
    informationType: 'Cronaca economica, inchieste, energia, sanità e mercati',
    availableDataTypes: 'Dispacci testuali, foto e reportage',
    pricingAvailability: 'Non disponibile',
    originalDocsAvailability: 'Parzialmente verificato',
    officialApi: 'Accesso su autorizzazione',
    technicalDocsUrl: 'https://developer.ap.org/',
    endpointUrl: 'Non disponibile',
    authSystem: 'API Key su contratto AP Media API',
    rateLimits: 'Accesso su autorizzazione',
    accessCost: 'Accesso a pagamento',
    licenseAndRights: 'Licenza commerciale AP; vietata redistribuzione non autorizzata',
    updateFrequency: 'Tempo reale',
    acquisitionMethod: 'Riferimento verificabile / licenza',
    documentaryReliability: 'Parzialmente verificato',
    conflictsOfInterest: 'Dipendenza dalle quote delle testate socie; incrociare sempre con atti primari',
    limitationsAndGaps: 'I lanci AP ripubblicati da decine di siti costituiscono una sola fonte originale',
    independentVerificationSources: ['src_media_reuters', 'src_db_worldbank', 'src_media_icij'],
    runtimeStatus: 'richiede_chiave_o_accordo',
    domain: 'apnews.com',
  },
  {
    id: 'src_media_icij',
    name: 'ICIJ (International Consortium of Investigative Journalists)',
    family: 'A_MEDIA',
    subType: 'Giornalismo investigativo internazionale',
    country: 'Stati Uniti',
    geographicCoverage: ['Globale', 'Europa', 'Americhe', 'Asia', 'Africa', 'Medio Oriente', 'Oceania'],
    sectors: ['cat_05_professionisti_legali', 'cat_11_banche_servizi_finanziari', 'cat_12_investimenti_assicurazioni', 'cat_17_metalli_materie_prime', 'cat_34_servizi_pubblici_privati'],
    beneficialOwner: 'Organizzazione giornalistica non profit (verificare report annuale donatori)',
    funders: 'Donazioni filantropiche e fondazioni dichiarate nel bilancio pubblico',
    corporateLinks: 'Rete indipendente di giornalisti e testate partner',
    informationType: 'Inchieste su società offshore, proprietà effettiva e catene finanziarie',
    availableDataTypes: 'Reportage, database Offshore Leaks (CSV/grafo pubblico)',
    pricingAvailability: 'Non disponibile',
    originalDocsAvailability: 'Verificato',
    officialApi: 'Non disponibile',
    technicalDocsUrl: 'https://offshoreleaks.icij.org/',
    endpointUrl: 'https://offshoreleaks.icij.org/pages/database',
    authSystem: 'Nessuna per consultazione pubblica database',
    rateLimits: 'Rispettare condizioni d’uso e scarico dati',
    accessCost: 'Verificato',
    licenseAndRights: 'Licenza open data / attribuzione per Offshore Leaks; diritti riservati sugli articoli',
    updateFrequency: 'Per ciclo di inchiesta',
    acquisitionMethod: 'Dataset pubblici + verifica incrociata',
    documentaryReliability: 'Parzialmente verificato',
    conflictsOfInterest: 'Verificare sempre finanziatori delle singole inchieste; non presumere illiceità dalla sola presenza nei leak',
    limitationsAndGaps: 'Copre solo entità emerse in fughe documentali; dati non esaustivi',
    independentVerificationSources: ['src_db_gleif', 'src_db_sec_edgar', 'src_db_opencorporates'],
    runtimeStatus: 'catalogo_pronto',
    domain: 'icij.org',
  },
  {
    id: 'src_media_ft',
    name: 'Financial Times',
    family: 'A_MEDIA',
    subType: 'Quotidiano economico e finanziario',
    country: 'Regno Unito',
    geographicCoverage: ['Globale', 'Europa', 'Americhe', 'Asia', 'Medio Oriente', 'Africa'],
    sectors: ['cat_03_energia_carburanti', 'cat_11_banche_servizi_finanziari', 'cat_12_investimenti_assicurazioni', 'cat_17_metalli_materie_prime', 'cat_25_macchinari_industriali'],
    beneficialOwner: 'Parzialmente verificato (gruppo editoriale Nikkei Inc., Giappone)',
    funders: 'Abbonamenti e pubblicità B2B/finanziaria',
    corporateLinks: 'Controllata da Nikkei Inc.; verificare eventuali conflitti su settori coperti',
    informationType: 'Analisi mercati, fusioni, materie prime, supply chain e prezzi energetici',
    availableDataTypes: 'Articoli, grafici macro e inchieste industriali',
    pricingAvailability: 'Accesso a pagamento',
    originalDocsAvailability: 'Parzialmente verificato',
    officialApi: 'Accesso su autorizzazione',
    technicalDocsUrl: 'https://developer.ft.com/',
    endpointUrl: 'Non disponibile',
    authSystem: 'API Key / contratto enterprise',
    rateLimits: 'Accesso su autorizzazione',
    accessCost: 'Accesso a pagamento',
    licenseAndRights: 'Paywall e licenza proprietaria; divieto di scraping',
    updateFrequency: 'Quotidiano / continuo',
    acquisitionMethod: 'Riferimento verificabile / abbonamento autorizzato',
    documentaryReliability: 'Parzialmente verificato',
    conflictsOfInterest: 'Legami con il settore finanziario e inserzionisti istituzionali; incrociare con fonti primarie',
    limitationsAndGaps: 'Accesso completo riservato agli abbonati',
    independentVerificationSources: ['src_db_ecb', 'src_db_fred', 'src_db_un_comtrade'],
    runtimeStatus: 'richiede_chiave_o_accordo',
    domain: 'ft.com',
  },
  {
    id: 'src_media_bbc_public_tv',
    name: 'BBC News & Emittenti Pubbliche Internazionali (es. RAI, DW, NHK, Al Jazeera)',
    family: 'A_MEDIA',
    subType: 'Televisioni pubbliche e internazionali',
    country: 'Multi-paese',
    geographicCoverage: ['Globale', 'Europa', 'Americhe', 'Asia', 'Africa', 'Medio Oriente', 'Oceania'],
    sectors: ['cat_02_alimentari_agricoltura', 'cat_03_energia_carburanti', 'cat_06_farmaci_dispositivi_medici', 'cat_07_trasporti_logistica', 'cat_20_turismo_ristorazione', 'cat_34_servizi_pubblici_privati'],
    beneficialOwner: 'Non verificato per singola emittente (ente pubblico/statale o fondazione: verificare statuto specifico)',
    funders: 'Canoni pubblici, fondi statali o pubblicità commerciale (variabile per emittente)',
    corporateLinks: 'Controllo pubblico/governativo o parlamentare variabile per Paese',
    informationType: 'Reportage, documentari, inchieste consumatori e notizie locali/globali',
    availableDataTypes: 'Articoli web, video reportage, trascrizioni e feed RSS pubblici',
    pricingAvailability: 'Non disponibile',
    originalDocsAvailability: 'Parzialmente verificato',
    officialApi: 'Non disponibile',
    technicalDocsUrl: 'https://www.bbc.co.uk/news',
    endpointUrl: 'Non disponibile',
    authSystem: 'Consultazione web / RSS pubblici',
    rateLimits: 'Rispettare policy feed RSS e robots.txt',
    accessCost: 'Verificato',
    licenseAndRights: 'Diritti d’autore delle rispettive emittenti; citazione con link',
    updateFrequency: 'Continuo',
    acquisitionMethod: 'RSS / discovery via motori di ricerca',
    documentaryReliability: 'Parzialmente verificato',
    conflictsOfInterest: 'Possibile influenza editoriale governativa o commerciale a seconda del Paese; confrontare sempre più emittenti di blocchi diversi',
    limitationsAndGaps: 'Nessuna API prezzi strutturata; copertura disomogenea per micro-settori industriali',
    independentVerificationSources: ['src_media_icij', 'src_db_eurostat', 'src_db_worldbank'],
    runtimeStatus: 'catalogo_pronto',
    domain: 'bbc.co.uk',
  },
  {
    id: 'src_media_local_consumer_press',
    name: 'Testate Economiche e Consumatori Locali (es. Il Sole 24 Ore, Altroconsumo, Consumer Reports)',
    family: 'A_MEDIA',
    subType: 'Giornalismo economico e associazioni test consumatori',
    country: 'Multi-paese',
    geographicCoverage: ['Europa', 'Americhe', 'Globale'],
    sectors: ['cat_01_animali_veterinaria', 'cat_03_energia_carburanti', 'cat_04_telecomunicazioni', 'cat_09_immobiliare_mutui', 'cat_11_banche_servizi_finanziari', 'cat_12_investimenti_assicurazioni', 'cat_14_elettrodomestici', 'cat_22_servizi_digitali_abbonamenti'],
    beneficialOwner: 'Variabile per testata (verificare singola proprietà associativa o societaria)',
    funders: 'Abbonamenti, quote soci o pubblicità (verificare separazione editoriale)',
    corporateLinks: 'Controllare eventuali partnership assicurative/affiliate di ciascuna testata',
    informationType: 'Test comparativi, segnalazioni clausole, tariffe energia/telco e analisi consumatori',
    availableDataTypes: 'Articoli, comparazioni e risultati test di laboratorio dichiarati',
    pricingAvailability: 'Parzialmente verificato',
    originalDocsAvailability: 'Parzialmente verificato',
    officialApi: 'Non disponibile',
    technicalDocsUrl: 'Non disponibile',
    endpointUrl: 'Non disponibile',
    authSystem: 'Consultazione pubblica / abbonamento',
    rateLimits: 'Non applicabile (consultazione)',
    accessCost: 'Accesso a pagamento',
    licenseAndRights: 'Proprietà editoriale; nessun riuso automatico dei test protetti',
    updateFrequency: 'Settimanale / mensile',
    acquisitionMethod: 'Riferimento manuale / discovery',
    documentaryReliability: 'Parzialmente verificato',
    conflictsOfInterest: 'Alcune testate offrono servizi di comparazione affiliati o convenzioni commerciali: dichiarare sempre',
    limitationsAndGaps: 'Molti test comparativi completi sono dietro paywall',
    independentVerificationSources: ['src_res_safety_gate', 'src_db_eurostat', 'src_res_openalex'],
    runtimeStatus: 'richiede_chiave_o_accordo',
  },

  // === B. PRODUTTORI E INDUSTRIA ===
  {
    id: 'src_prod_open_food_facts',
    name: 'Open Food Facts / Open Beauty Facts / Open Pet Food Facts',
    family: 'B_PRODUCERS',
    subType: 'Cataloghi aperti prodotti, ingredienti e produttori',
    country: 'Francia (collaborativo mondiale)',
    geographicCoverage: ['Globale', 'Europa', 'Americhe', 'Asia', 'Africa', 'Medio Oriente', 'Oceania'],
    sectors: ['cat_01_animali_veterinaria', 'cat_02_alimentari_agricoltura', 'cat_06_farmaci_dispositivi_medici', 'cat_29_bambini_infanzia'],
    beneficialOwner: 'Associazione no-profit Open Food Facts (Francia)',
    funders: 'Donazioni pubbliche, volontari e sovvenzioni trasparenti',
    corporateLinks: 'Indipendente dai produttori alimentari (contributi comunitari verificati da moderazione)',
    informationType: 'Ingredienti, origine, produttori, imballaggi, codici EAN/GTIN ed etichette',
    availableDataTypes: 'JSON strutturato per codice a barre, immagini etichette originali',
    pricingAvailability: 'Non disponibile',
    originalDocsAvailability: 'Verificato',
    officialApi: 'Verificato',
    technicalDocsUrl: 'https://openfoodfacts.github.io/openfoodfacts-server/api/',
    endpointUrl: 'https://world.openfoodfacts.org/api/v2/product/',
    authSystem: 'Nessuna per lettura (User-Agent identificativo richiesto)',
    rateLimits: '100 req/min ricerca e lettura responsabile',
    accessCost: 'Verificato',
    licenseAndRights: 'Open Database License (ODbL) con attribuzione',
    updateFrequency: 'Continuo (crowd-sourced)',
    acquisitionMethod: 'API REST JSON pubblica',
    documentaryReliability: 'Parzialmente verificato',
    conflictsOfInterest: 'Dati inseriti anche da utenti o aziende: verificare foto etichetta originale',
    limitationsAndGaps: 'Non include prezzi all’ingrosso né costi di produzione; copertura variabile fuori Europa/Nord America',
    independentVerificationSources: ['src_res_fda_openfda', 'src_res_safety_gate', 'src_db_un_comtrade'],
    runtimeStatus: 'catalogo_pronto',
    domain: 'openfoodfacts.org',
  },
  {
    id: 'src_prod_oem_catalogs',
    name: 'Cataloghi e Schede Tecniche Dirette Produttori (OEM / ODM)',
    family: 'B_PRODUCERS',
    subType: 'Produttori originali e fabbriche',
    country: 'Globale (multi-paese)',
    geographicCoverage: ['Globale', 'Europa', 'Americhe', 'Asia', 'Africa', 'Medio Oriente', 'Oceania'],
    sectors: ['cat_08_veicoli_ricambi', 'cat_10_edilizia_materiali', 'cat_13_elettronica_software', 'cat_14_elettrodomestici', 'cat_18_chimica_plastica', 'cat_25_macchinari_industriali', 'cat_26_energia_rinnovabile', 'cat_27_sicurezza_servizi_tecnici'],
    beneficialOwner: 'Singole aziende manifatturiere (da verificare tramite LEI / registro imprese)',
    funders: 'Capitale proprio dell’azienda produttrice',
    corporateLinks: 'Verificare gruppo industriale di appartenenza via Ownership Intelligence',
    informationType: 'Specifiche tecniche, materiali, codici ricambio, garanzie e listini MSRP quando pubblicati',
    availableDataTypes: 'PDF datasheet, manuali tecnici, pagine prodotto',
    pricingAvailability: 'Parzialmente verificato',
    originalDocsAvailability: 'Verificato',
    officialApi: 'Non disponibile',
    technicalDocsUrl: 'Variabile per produttore',
    endpointUrl: 'Non disponibile',
    authSystem: 'Consultazione pubblica o portale rivenditori autorizzati',
    rateLimits: 'Variabile per sito produttore',
    accessCost: 'Verificato',
    licenseAndRights: 'Rispettare copyright e ToS di ciascun produttore',
    updateFrequency: 'Ad ogni release/listino',
    acquisitionMethod: 'Discovery via motori + verifica manuale datasheet',
    documentaryReliability: 'Parzialmente verificato',
    conflictsOfInterest: 'Interesse diretto del produttore a promuovere il proprio prodotto; non usare come unica fonte per costi/margini',
    limitationsAndGaps: 'I costi industriali reali di fabbrica quasi mai vengono pubblicati',
    independentVerificationSources: ['src_res_patentsview', 'src_res_safety_gate', 'src_db_un_comtrade'],
    runtimeStatus: 'catalogo_pronto',
  },
  {
    id: 'src_prod_raw_materials_associations',
    name: 'Consorzi e Cataloghi Produttori Materie Prime / Componenti',
    family: 'B_PRODUCERS',
    subType: 'Fornitori materie prime e subfornitori',
    country: 'Multi-paese',
    geographicCoverage: ['Globale', 'Europa', 'Americhe', 'Asia', 'Africa', 'Medio Oriente', 'Oceania'],
    sectors: ['cat_10_edilizia_materiali', 'cat_17_metalli_materie_prime', 'cat_18_chimica_plastica', 'cat_25_macchinari_industriali', 'cat_28_spedizioni_imballaggi'],
    beneficialOwner: 'Associazioni di settore o produttori privati (verificare singoli membri)',
    funders: 'Quote associative dei produttori membri',
    corporateLinks: 'Rappresentanza diretta delle aziende produttrici aderenti',
    informationType: 'Standard di qualità, schede SDS/sicurezza, capacità produttive e listini indicativi',
    availableDataTypes: 'Report PDF, schede tecniche, comunicati prezzi di riferimento',
    pricingAvailability: 'Accesso su autorizzazione',
    originalDocsAvailability: 'Parzialmente verificato',
    officialApi: 'Non disponibile',
    technicalDocsUrl: 'Non disponibile',
    endpointUrl: 'Non disponibile',
    authSystem: 'Portale pubblico o accesso riservato soci',
    rateLimits: 'Non verificato',
    accessCost: 'Accesso su autorizzazione',
    licenseAndRights: 'Variabile per consorzio',
    updateFrequency: 'Mensile / trimestrale',
    acquisitionMethod: 'Discovery documentale',
    documentaryReliability: 'Parzialmente verificato',
    conflictsOfInterest: 'Forte rappresentanza degli interessi di categoria; incrociare con database doganali e ricerche indipendenti',
    limitationsAndGaps: 'Dati spesso aggregati o riservati ai soli iscritti',
    independentVerificationSources: ['src_db_un_comtrade', 'src_db_worldbank', 'src_res_echa'],
    runtimeStatus: 'richiede_chiave_o_accordo',
  },

  // === C. COMMERCIO E DISTRIBUZIONE ===
  {
    id: 'src_comm_external_marketplaces',
    name: 'Marketplace Internazionali già mappati (Have2Want externalMarketplaces.ts — 21 Paesi)',
    family: 'C_COMMERCE',
    subType: 'Marketplace commerciali B2C/B2B',
    country: 'Multi-paese (21 mercati)',
    geographicCoverage: ['Europa', 'Americhe', 'Asia', 'Africa', 'Medio Oriente', 'Oceania'],
    sectors: ['cat_01_animali_veterinaria', 'cat_08_veicoli_ricambi', 'cat_13_elettronica_software', 'cat_14_elettrodomestici', 'cat_15_abbigliamento_tessile', 'cat_16_mobili_arredamento', 'cat_29_bambini_infanzia', 'cat_30_casa_giardinaggio', 'cat_31_sport_tempo_libero', 'cat_32_arte_collezionismo', 'cat_33_lusso_beni_usati'],
    beneficialOwner: 'Singoli operatori quotati o privati (verificare proprietà di ciascun marketplace)',
    funders: 'Commissioni di vendita, abbonamenti venditori e pubblicità interna',
    corporateLinks: 'Rete commerciale distinta per gruppo',
    informationType: 'Prezzi al dettaglio dichiarati, spedizioni e disponibilità locale',
    availableDataTypes: 'Link di ricerca tracciati per 21 Paesi (senza scraping abusivo)',
    pricingAvailability: 'Parzialmente verificato',
    originalDocsAvailability: 'Parzialmente verificato',
    officialApi: 'Accesso su autorizzazione',
    technicalDocsUrl: 'src/lib/externalMarketplaces.ts',
    endpointUrl: 'Non disponibile',
    authSystem: 'Programmi affiliati ufficiali per singolo marketplace',
    rateLimits: 'Variabile per programma affiliato',
    accessCost: 'Accesso su autorizzazione',
    licenseAndRights: 'ToS commerciali / programmi affiliazione',
    updateFrequency: 'Tempo reale sul sito di origine',
    acquisitionMethod: 'Riferimento esterno integrato in Have2Want',
    documentaryReliability: 'Parzialmente verificato',
    conflictsOfInterest: 'I marketplace guadagnano commissioni sulle transazioni e sugli spazi sponsorizzati; non rappresentano il costo industriale',
    limitationsAndGaps: 'Copre 21 Paesi; mancano ancora mercati emergenti e piattaforme B2B verticali',
    independentVerificationSources: ['src_db_un_comtrade', 'src_prod_oem_catalogs', 'src_dig_wayback'],
    roleType: 'canale_commerciale',
    runtimeStatus: 'integrata',
  },
  {
    id: 'src_comm_b2b_wholesale',
    name: 'Marketplace B2B & Grossisti Globali (es. Alibaba, Made-in-China, IndiaMART, Thomasnet, Europages)',
    family: 'C_COMMERCE',
    subType: 'Grossisti, importatori, esportatori e marketplace B2B',
    country: 'Multi-paese',
    geographicCoverage: ['Globale', 'Europa', 'Americhe', 'Asia', 'Africa', 'Medio Oriente'],
    sectors: ['cat_08_veicoli_ricambi', 'cat_10_edilizia_materiali', 'cat_13_elettronica_software', 'cat_15_abbigliamento_tessile', 'cat_16_mobili_arredamento', 'cat_18_chimica_plastica', 'cat_25_macchinari_industriali', 'cat_28_spedizioni_imballaggi'],
    beneficialOwner: 'Gruppi privati/quotati distinti per piattaforma (verificare per singolo portale)',
    funders: 'Abbonamenti fornitori, commissioni e pubblicità B2B',
    corporateLinks: 'Variabili per piattaforma (es. gruppi e-commerce asiatici/europei)',
    informationType: 'Fasce di prezzo all’ingrosso FOB/EXW, MOQ minimi e profili fornitori',
    availableDataTypes: 'Schede prodotto B2B, gamme di prezzo indicative per lotto',
    pricingAvailability: 'Parzialmente verificato',
    originalDocsAvailability: 'Non verificato',
    officialApi: 'Accesso su autorizzazione',
    technicalDocsUrl: 'Non disponibile',
    endpointUrl: 'Non disponibile',
    authSystem: 'Account business / API partner ufficiali',
    rateLimits: 'Accesso su autorizzazione',
    accessCost: 'Accesso su autorizzazione',
    licenseAndRights: 'ToS commerciali; vietato scraping automatizzato non autorizzato',
    updateFrequency: 'Continuo',
    acquisitionMethod: 'Discovery autorizzata / confronto preventivo',
    documentaryReliability: 'Non verificato',
    conflictsOfInterest: 'I fornitori pagano per visibilità e badge: verificare sempre realtà produttiva, dazi e spedizioni',
    limitationsAndGaps: 'I prezzi esposti online sono spesso indicativi e soggetti a negoziazione/quantità',
    independentVerificationSources: ['src_db_un_comtrade', 'src_db_gleif', 'src_prod_oem_catalogs'],
    roleType: 'canale_commerciale',
    runtimeStatus: 'richiede_chiave_o_accordo',
    domain: 'alibaba.com',
  },
  {
    id: 'src_comm_commodity_exchanges',
    name: 'Borse Merci & Mercati all’Ingrosso (es. LME, CME, ICE, ISMEA Mercati)',
    family: 'C_COMMERCE',
    subType: 'Borse merci e mercati agricoli/energetici',
    country: 'Multi-paese',
    geographicCoverage: ['Globale', 'Europa', 'Americhe', 'Asia'],
    sectors: ['cat_02_alimentari_agricoltura', 'cat_03_energia_carburanti', 'cat_17_metalli_materie_prime', 'cat_26_energia_rinnovabile'],
    beneficialOwner: 'Operator di borsa / enti pubblici agricoli (es. ISMEA in Italia, HKEX/LME nel Regno Unito)',
    funders: 'Commissioni di scambio, licenze dati o finanziamenti pubblici',
    corporateLinks: 'Verificare struttura societaria della singola borsa',
    informationType: 'Quotazioni spot/futures di metalli, energia, cereali, oli e materie agricole',
    availableDataTypes: 'Serie storiche prezzi, report giornalieri/settimanali',
    pricingAvailability: 'Accesso a pagamento',
    originalDocsAvailability: 'Parzialmente verificato',
    officialApi: 'Accesso su autorizzazione',
    technicalDocsUrl: 'https://www.ismeamercati.it/',
    endpointUrl: 'Non disponibile',
    authSystem: 'Licenze dati market-feed per tempo reale; consultazione pubblica differita',
    rateLimits: 'Accesso su autorizzazione',
    accessCost: 'Accesso a pagamento',
    licenseAndRights: 'Diritti stretti sulle quotazioni in tempo reale',
    updateFrequency: 'Giornaliera / differita / tempo reale',
    acquisitionMethod: 'Riferimento differito pubblico o licenza dati',
    documentaryReliability: 'Parzialmente verificato',
    conflictsOfInterest: 'I prezzi di borsa includono componenti finanziarie e speculative, non solo il costo fisico di produzione',
    limitationsAndGaps: 'Feed real-time molto costosi; verificare sempre unità di misura e valuta',
    independentVerificationSources: ['src_db_worldbank', 'src_db_fred', 'src_db_un_comtrade'],
    runtimeStatus: 'richiede_chiave_o_accordo',
  },

  // === D. RICERCA E COMPETENZA ===
  {
    id: 'src_res_openalex',
    name: 'OpenAlex',
    family: 'D_RESEARCH',
    subType: 'Catalogo scientifico globale aperto',
    country: 'Stati Uniti',
    geographicCoverage: ['Globale', 'Europa', 'Americhe', 'Asia', 'Africa', 'Medio Oriente', 'Oceania'],
    sectors: ['cat_01_animali_veterinaria', 'cat_02_alimentari_agricoltura', 'cat_06_farmaci_dispositivi_medici', 'cat_13_elettronica_software', 'cat_17_metalli_materie_prime', 'cat_18_chimica_plastica', 'cat_19_acqua_depurazione', 'cat_21_formazione_istruzione', 'cat_26_energia_rinnovabile'],
    beneficialOwner: 'OurResearch (organizzazione non profit)',
    funders: 'Donazioni filantropiche e sostegni istituzionali dichiarati',
    corporateLinks: 'Indipendente da editori commerciali chiusi',
    informationType: 'Pubblicazioni accademiche, autori, università, citazioni e finanziamenti di ricerca',
    availableDataTypes: 'JSON REST aperto con metadati di oltre 200M+ pubblicazioni',
    pricingAvailability: 'Non disponibile',
    originalDocsAvailability: 'Parzialmente verificato',
    officialApi: 'Verificato',
    technicalDocsUrl: 'https://docs.openalex.org/',
    endpointUrl: 'https://api.openalex.org/works',
    authSystem: 'Nessuna obbligatoria (mailto consigliato nel polite pool)',
    rateLimits: 'Polite pool gratuito (verificare limiti aggiornati)',
    accessCost: 'Verificato',
    licenseAndRights: 'CC0 metadati (rispettare licenze dei PDF originali)',
    updateFrequency: 'Continua / settimanale',
    acquisitionMethod: 'API REST JSON pubblica',
    documentaryReliability: 'Parzialmente verificato',
    conflictsOfInterest: 'I paper indicizzati possono avere sponsor privati: controllare sempre la sezione funding/COI',
    limitationsAndGaps: 'Contiene metadati e abstract; il testo integrale dipende dall’editore',
    independentVerificationSources: ['src_res_crossref', 'src_res_fda_openfda', 'src_res_echa'],
    runtimeStatus: 'catalogo_pronto',
    domain: 'openalex.org',
  },
  {
    id: 'src_res_crossref',
    name: 'Crossref',
    family: 'D_RESEARCH',
    subType: 'Registro DOI e pubblicazioni scientifiche',
    country: 'Stati Uniti',
    geographicCoverage: ['Globale'],
    sectors: ['cat_06_farmaci_dispositivi_medici', 'cat_18_chimica_plastica', 'cat_21_formazione_istruzione', 'cat_26_energia_rinnovabile', 'cat_35_altre_categorie'],
    beneficialOwner: 'Organizzazione non profit di infrastruttura DOI',
    funders: 'Quote degli editori membri',
    corporateLinks: 'Partecipata da editori scientifici internazionali',
    informationType: 'Metadati bibliografici ufficiali, DOI, editori, date e dichiarazioni di finanziamento',
    availableDataTypes: 'JSON REST pubblico',
    pricingAvailability: 'Non disponibile',
    originalDocsAvailability: 'Parzialmente verificato',
    officialApi: 'Verificato',
    technicalDocsUrl: 'https://api.crossref.org/swagger-ui/index.html',
    endpointUrl: 'https://api.crossref.org/works',
    authSystem: 'Nessuna obbligatoria (mailto polite pool)',
    rateLimits: 'Rate limit dinamici pubblici documentati',
    accessCost: 'Verificato',
    licenseAndRights: 'Dati bibliografici liberi (rispettare copyright degli articoli)',
    updateFrequency: 'Continua',
    acquisitionMethod: 'API REST JSON pubblica',
    documentaryReliability: 'Parzialmente verificato',
    conflictsOfInterest: 'Infrastruttura finanziata dagli editori: verifica qualità/peer-review indipendentemente',
    limitationsAndGaps: 'Non certifica da solo la validità scientifica delle conclusioni dello studio',
    independentVerificationSources: ['src_res_openalex'],
    runtimeStatus: 'catalogo_pronto',
    domain: 'crossref.org',
  },
  {
    id: 'src_res_fda_openfda',
    name: 'OpenFDA (farmaci, dispositivi medici, alimenti, veterinaria)',
    family: 'D_RESEARCH',
    subType: 'Database regolatorio e sicurezza sanitaria',
    country: 'Stati Uniti',
    geographicCoverage: ['Americhe', 'Globale'],
    sectors: ['cat_01_animali_veterinaria', 'cat_02_alimentari_agricoltura', 'cat_06_farmaci_dispositivi_medici', 'cat_29_bambini_infanzia'],
    beneficialOwner: 'U.S. Food and Drug Administration (agenzia federale USA)',
    funders: 'Bilancio federale statunitense e tariffe regolatorie',
    corporateLinks: 'Ente pubblico; verificare sempre decisioni parallele EMA/OMS',
    informationType: 'Richiami, eventi avversi, etichette farmaci, dispositivi medici e sicurezza veterinaria',
    availableDataTypes: 'JSON REST aperto',
    pricingAvailability: 'Non disponibile',
    originalDocsAvailability: 'Verificato',
    officialApi: 'Verificato',
    technicalDocsUrl: 'https://open.fda.gov/apis/',
    endpointUrl: 'https://api.fda.gov/',
    authSystem: 'Opzionale (API key gratuita alza la quota)',
    rateLimits: 'Quota pubblica per IP; più alta con chiave gratuita',
    accessCost: 'Verificato',
    licenseAndRights: 'Pubblico dominio governo USA (con disclaimer sui dati segnalati)',
    updateFrequency: 'Giornaliera / settimanale',
    acquisitionMethod: 'API REST JSON pubblica',
    documentaryReliability: 'Parzialmente verificato',
    conflictsOfInterest: 'Valutare sempre anche enti regolatori non statunitensi e studi indipendenti',
    limitationsAndGaps: 'Non contiene prezzi commerciali né costi di produzione; focalizzata sul mercato USA',
    independentVerificationSources: ['src_res_safety_gate', 'src_res_openalex', 'src_prod_open_food_facts'],
    runtimeStatus: 'catalogo_pronto',
    domain: 'open.fda.gov',
  },
  {
    id: 'src_res_safety_gate',
    name: 'EU Safety Gate (RAPEX) — Prodotti pericolosi e richiami',
    family: 'D_RESEARCH',
    subType: 'Sistema di allerta sicurezza prodotti',
    country: 'Unione Europea',
    geographicCoverage: ['Europa', 'Globale'],
    sectors: ['cat_01_animali_veterinaria', 'cat_06_farmaci_dispositivi_medici', 'cat_08_veicoli_ricambi', 'cat_13_elettronica_software', 'cat_14_elettrodomestici', 'cat_15_abbigliamento_tessile', 'cat_18_chimica_plastica', 'cat_29_bambini_infanzia'],
    beneficialOwner: 'Commissione Europea',
    funders: 'Bilancio Unione Europea / Stati membri',
    corporateLinks: 'Rete di autorità nazionali di vigilanza del mercato',
    informationType: 'Notifiche ufficiali di prodotti non conformi o ritirati dal mercato con foto e difetti',
    availableDataTypes: 'Schede XML/CSV/HTML pubbliche',
    pricingAvailability: 'Non disponibile',
    originalDocsAvailability: 'Verificato',
    officialApi: 'Parzialmente verificato',
    technicalDocsUrl: 'https://ec.europa.eu/safety-gate-alerts/',
    endpointUrl: 'Non disponibile',
    authSystem: 'Nessuna per consultazione pubblica',
    rateLimits: 'Rispettare policy portale UE',
    accessCost: 'Verificato',
    licenseAndRights: 'Riutilizzo ammesso con attribuzione Commissione Europea',
    updateFrequency: 'Settimanale',
    acquisitionMethod: 'Download periodico / link di verifica',
    documentaryReliability: 'Parzialmente verificato',
    conflictsOfInterest: 'Verifica anche segnalazioni extra-UE per marchi globali',
    limitationsAndGaps: 'Rileva solo prodotti ispezionati o segnalati in UE',
    independentVerificationSources: ['src_res_fda_openfda', 'src_res_echa', 'src_media_local_consumer_press'],
    runtimeStatus: 'catalogo_pronto',
    domain: 'ec.europa.eu/safety-gate-alerts',
  },
  {
    id: 'src_res_echa',
    name: 'ECHA (Agenzia Europea per le Sostanze Chimiche)',
    family: 'D_RESEARCH',
    subType: 'Database sicurezza chimica e materiali industriali',
    country: 'Finlandia / Unione Europea',
    geographicCoverage: ['Europa', 'Globale'],
    sectors: ['cat_10_edilizia_materiali', 'cat_15_abbigliamento_tessile', 'cat_17_metalli_materie_prime', 'cat_18_chimica_plastica', 'cat_19_acqua_depurazione'],
    beneficialOwner: 'Unione Europea',
    funders: 'Bilancio UE e tariffe registrazioni REACH',
    corporateLinks: 'Agenzia regolatoria europea',
    informationType: 'Sostanze registrate REACH, restrizioni, pericoli e conformità materiali',
    availableDataTypes: 'Schede pubbliche e dataset scaricabili',
    pricingAvailability: 'Non disponibile',
    originalDocsAvailability: 'Verificato',
    officialApi: 'Non disponibile',
    technicalDocsUrl: 'https://echa.europa.eu/information-on-chemicals',
    endpointUrl: 'Non disponibile',
    authSystem: 'Nessuna per consultazione base',
    rateLimits: 'Rispettare ToS ECHA',
    accessCost: 'Verificato',
    licenseAndRights: 'Termini legali ECHA (attribuzione richiesta)',
    updateFrequency: 'Periodica',
    acquisitionMethod: 'Consultazione dataset / verifica tecnica',
    documentaryReliability: 'Parzialmente verificato',
    conflictsOfInterest: 'Molti dossier iniziali sono compilati dalle aziende registranti',
    limitationsAndGaps: 'Nessun dato su prezzi di mercato o margini',
    independentVerificationSources: ['src_res_openalex', 'src_res_safety_gate'],
    runtimeStatus: 'catalogo_pronto',
    domain: 'echa.europa.eu',
  },
  {
    id: 'src_res_patentsview',
    name: 'PatentsView / Espacenet / WIPO PATENTSCOPE',
    family: 'D_RESEARCH',
    subType: 'Registri mondiali di brevetti e proprietà industriale',
    country: 'Stati Uniti / Europa / Globale',
    geographicCoverage: ['Globale', 'Europa', 'Americhe', 'Asia', 'Medio Oriente', 'Oceania'],
    sectors: ['cat_06_farmaci_dispositivi_medici', 'cat_08_veicoli_ricambi', 'cat_13_elettronica_software', 'cat_18_chimica_plastica', 'cat_25_macchinari_industriali', 'cat_26_energia_rinnovabile', 'cat_27_sicurezza_servizi_tecnici'],
    beneficialOwner: 'USPTO / EPO / WIPO (enti pubblici e intergovernativi)',
    funders: 'Tasse di deposito brevetti e contributi Stati membri',
    corporateLinks: 'Rete di uffici brevetti nazionali e internazionali',
    informationType: 'Titolari originali, inventori, tecnologie, componenti e date di scadenza brevetti',
    availableDataTypes: 'API REST JSON / ricerca avanzata brevetti',
    pricingAvailability: 'Non disponibile',
    originalDocsAvailability: 'Verificato',
    officialApi: 'Parzialmente verificato',
    technicalDocsUrl: 'https://search.patentsview.org/docs/',
    endpointUrl: 'https://search.patentsview.org/api/v1/patent/',
    authSystem: 'Chiave gratuita per API v1 PatentsView / registrazione OPS EPO',
    rateLimits: 'Soggetti a registrazione gratuita',
    accessCost: 'Verificato',
    licenseAndRights: 'Dati brevettuali pubblici; verificare licenza singola banca dati',
    updateFrequency: 'Settimanale / mensile',
    acquisitionMethod: 'API su registrazione gratuita / lookup documentale',
    documentaryReliability: 'Parzialmente verificato',
    conflictsOfInterest: 'I brevetti provano la titolarità tecnologica, non la convenienza commerciale o il costo di fabbrica',
    limitationsAndGaps: 'Molte aziende usano segreti industriali non brevettati',
    independentVerificationSources: ['src_res_openalex', 'src_prod_oem_catalogs', 'src_db_gleif'],
    runtimeStatus: 'richiede_chiave_o_accordo',
    domain: 'patentsview.org',
  },

  // === E. DATABASE E INFORMAZIONE ECONOMICA ===
  {
    id: 'src_db_un_comtrade',
    name: 'UN Comtrade (Commercio Internazionale e Dogane)',
    family: 'E_DATABASES',
    subType: 'Database doganale e flussi import/export mondiali',
    country: 'Internazionale (ONU)',
    geographicCoverage: ['Globale', 'Europa', 'Americhe', 'Asia', 'Africa', 'Medio Oriente', 'Oceania'],
    sectors: ['cat_01_animali_veterinaria', 'cat_02_alimentari_agricoltura', 'cat_03_energia_carburanti', 'cat_06_farmaci_dispositivi_medici', 'cat_08_veicoli_ricambi', 'cat_13_elettronica_software', 'cat_14_elettrodomestici', 'cat_15_abbigliamento_tessile', 'cat_17_metalli_materie_prime', 'cat_18_chimica_plastica', 'cat_25_macchinari_industriali', 'cat_28_spedizioni_imballaggi'],
    beneficialOwner: 'Nazioni Unite (UN Statistics Division)',
    funders: 'Bilancio ONU e abbonamenti dati premium',
    corporateLinks: 'Dati trasmessi dalle dogane degli Stati membri',
    informationType: 'Volumi e valori import/export per codice HS, Paese di origine e destinazione',
    availableDataTypes: 'JSON/CSV con prezzi medi unitari doganali (valore / quantità)',
    pricingAvailability: 'Parzialmente verificato',
    originalDocsAvailability: 'Verificato',
    officialApi: 'Verificato',
    technicalDocsUrl: 'https://comtradeplus.un.org/',
    endpointUrl: 'https://comtradeapi.un.org/public/v1/preview/C/A/HS',
    authSystem: 'Preview pubblica senza chiave; subscription key per query estese',
    rateLimits: 'Limitati sul tier preview pubblico',
    accessCost: 'Parzialmente verificato',
    licenseAndRights: 'Attribuzione ONU; piani commerciali per volume elevato',
    updateFrequency: 'Mensile / annuale (con ritardo statistico)',
    acquisitionMethod: 'API REST JSON pubblica/registrata',
    documentaryReliability: 'Parzialmente verificato',
    conflictsOfInterest: 'I valori doganali dichiarati possono divergere dai prezzi reali di transazione per errori o sottofatturazione',
    limitationsAndGaps: 'Ritardo di mesi; mostra valori medi aggregati per codice HS, non singoli modelli di marca',
    independentVerificationSources: ['src_db_eurostat', 'src_db_worldbank', 'src_comm_b2b_wholesale'],
    runtimeStatus: 'catalogo_pronto',
    domain: 'comtradeplus.un.org',
  },
  {
    id: 'src_db_eurostat',
    name: 'Eurostat',
    family: 'E_DATABASES',
    subType: 'Statistiche ufficiali economiche, prezzi e lavoro UE',
    country: 'Lussemburgo / Unione Europea',
    geographicCoverage: ['Europa'],
    sectors: ALL_SECTORS_NOTE,
    beneficialOwner: 'Commissione Europea',
    funders: 'Bilancio Unione Europea',
    corporateLinks: 'Rete degli istituti nazionali di statistica (es. ISTAT, Destatis, INSEE)',
    informationType: 'Inflazione, prezzi energia/gas/acqua, costo manodopera, produzione industriale e commercio',
    availableDataTypes: 'JSON-stat / CSV REST aperto',
    pricingAvailability: 'Parzialmente verificato',
    originalDocsAvailability: 'Verificato',
    officialApi: 'Verificato',
    technicalDocsUrl: 'https://wikis.ec.europa.eu/display/EUROSTATHELP/API+Statistics+-+data+query',
    endpointUrl: 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/',
    authSystem: 'Nessuna',
    rateLimits: 'Limiti pubblici di dimensione risposta',
    accessCost: 'Verificato',
    licenseAndRights: 'Open data con attribuzione Eurostat',
    updateFrequency: 'Mensile / trimestrale / annuale',
    acquisitionMethod: 'API REST JSON aperta',
    documentaryReliability: 'Parzialmente verificato',
    conflictsOfInterest: 'Dati macro statistici ufficiali: incrociare sempre con listini reali al dettaglio per il singolo contratto',
    limitationsAndGaps: 'Solo Europa; aggregazioni nazionali/settoriali con ritardo statistico',
    independentVerificationSources: ['src_db_un_comtrade', 'src_db_ecb', 'src_db_worldbank'],
    runtimeStatus: 'catalogo_pronto',
    domain: 'ec.europa.eu/eurostat',
  },
  {
    id: 'src_db_worldbank',
    name: 'World Bank Open Data',
    family: 'E_DATABASES',
    subType: 'Database economico e materie prime globale',
    country: 'Internazionale',
    geographicCoverage: ['Globale', 'Europa', 'Americhe', 'Asia', 'Africa', 'Medio Oriente', 'Oceania'],
    sectors: ['cat_02_alimentari_agricoltura', 'cat_03_energia_carburanti', 'cat_07_trasporti_logistica', 'cat_11_banche_servizi_finanziari', 'cat_17_metalli_materie_prime', 'cat_19_acqua_depurazione', 'cat_26_energia_rinnovabile', 'cat_34_servizi_pubblici_privati'],
    beneficialOwner: 'Banca Mondiale (organizzazione intergovernativa)',
    funders: 'Paesi membri e mercati obbligazionari',
    corporateLinks: 'Istituzione finanziaria internazionale (non neutrale sulle politiche macro)',
    informationType: 'Indicatori globali, prezzi storici materie prime (Pink Sheet), inflazione e salari',
    availableDataTypes: 'JSON REST aperto e fogli CSV/Excel',
    pricingAvailability: 'Parzialmente verificato',
    originalDocsAvailability: 'Verificato',
    officialApi: 'Verificato',
    technicalDocsUrl: 'https://datahelpdesk.worldbank.org/knowledgebase/articles/889392-about-the-indicators-api-documentation',
    endpointUrl: 'https://api.worldbank.org/v2/',
    authSystem: 'Nessuna',
    rateLimits: 'Uso responsabile pubblico',
    accessCost: 'Verificato',
    licenseAndRights: 'CC-BY 4.0 (con eccezioni per serie terze)',
    updateFrequency: 'Mensile / annuale',
    acquisitionMethod: 'API REST JSON aperta',
    documentaryReliability: 'Parzialmente verificato',
    conflictsOfInterest: 'Valutare sempre anche fonti statistiche regionali e indipendenti',
    limitationsAndGaps: 'Dati aggregati Paese/commodity, non micro-offerte commerciali',
    independentVerificationSources: ['src_db_un_comtrade', 'src_db_fred', 'src_db_eurostat'],
    runtimeStatus: 'catalogo_pronto',
    domain: 'worldbank.org',
  },
  {
    id: 'src_db_ecb',
    name: 'ECB Data Portal (Banca Centrale Europea)',
    family: 'E_DATABASES',
    subType: 'Database tassi, valute, mutui e condizioni bancarie',
    country: 'Germania / Area Euro',
    geographicCoverage: ['Europa'],
    sectors: ['cat_09_immobiliare_mutui', 'cat_11_banche_servizi_finanziari', 'cat_12_investimenti_assicurazioni'],
    beneficialOwner: 'Banca Centrale Europea',
    funders: 'Banche centrali nazionali dell’area euro',
    corporateLinks: 'Istituzione monetaria europea',
    informationType: 'Tassi di riferimento, Euribor/depositi, tassi medi mutui e cambi FX ufficiali',
    availableDataTypes: 'SDMX/JSON/CSV aperto',
    pricingAvailability: 'Parzialmente verificato',
    originalDocsAvailability: 'Verificato',
    officialApi: 'Verificato',
    technicalDocsUrl: 'https://data.ecb.europa.eu/help/api/overview',
    endpointUrl: 'https://data-api.ecb.europa.eu/service/data/',
    authSystem: 'Nessuna',
    rateLimits: 'Rate limit pubblici ECB',
    accessCost: 'Verificato',
    licenseAndRights: 'Riutilizzo libero con attribuzione BCE',
    updateFrequency: 'Giornaliera / mensile',
    acquisitionMethod: 'API REST pubblica',
    documentaryReliability: 'Parzialmente verificato',
    conflictsOfInterest: 'Istituzione di politica monetaria; i tassi medi non coincidono con le commissioni specifiche della singola banca',
    limitationsAndGaps: 'Focus area euro (già affiancato da Frankfurter/CoinGecko nel pricing live Have2Want)',
    independentVerificationSources: ['src_db_fred', 'src_db_eurostat'],
    runtimeStatus: 'catalogo_pronto',
    domain: 'data.ecb.europa.eu',
  },
  {
    id: 'src_db_fred',
    name: 'FRED (Federal Reserve Economic Data)',
    family: 'E_DATABASES',
    subType: 'Archivio storico prezzi, energia, trasporti e macroeconomia',
    country: 'Stati Uniti',
    geographicCoverage: ['Americhe', 'Globale'],
    sectors: ['cat_03_energia_carburanti', 'cat_07_trasporti_logistica', 'cat_09_immobiliare_mutui', 'cat_11_banche_servizi_finanziari', 'cat_12_investimenti_assicurazioni', 'cat_17_metalli_materie_prime'],
    beneficialOwner: 'Federal Reserve Bank of St. Louis',
    funders: 'Sistema Federal Reserve USA',
    corporateLinks: 'Banca centrale regionale statunitense',
    informationType: 'Oltre 800k serie storiche (indici prezzi produzione PPI, petrolio, noli, tassi)',
    availableDataTypes: 'JSON/CSV REST',
    pricingAvailability: 'Parzialmente verificato',
    originalDocsAvailability: 'Verificato',
    officialApi: 'Verificato',
    technicalDocsUrl: 'https://fred.stlouisfed.org/docs/api/fred/',
    endpointUrl: 'https://api.stlouisfed.org/fred/series/observations',
    authSystem: 'API Key gratuita',
    rateLimits: 'Quota pubblica documentata',
    accessCost: 'Verificato',
    licenseAndRights: 'Verificare copyright della singola serie primaria riprodotta in FRED',
    updateFrequency: 'Giornaliera / settimanale / mensile',
    acquisitionMethod: 'API REST JSON (richiede chiave gratuita)',
    documentaryReliability: 'Parzialmente verificato',
    conflictsOfInterest: 'FRED aggrega anche serie di terzi: verificare sempre la fonte originaria di ogni serie',
    limitationsAndGaps: 'Centrato su indicatori macro/USA',
    independentVerificationSources: ['src_db_worldbank', 'src_db_ecb', 'src_db_eurostat'],
    runtimeStatus: 'richiede_chiave_o_accordo',
    domain: 'stlouisfed.org',
  },
  {
    id: 'src_db_gleif',
    name: 'GLEIF (Global Legal Entity Identifier Foundation)',
    family: 'E_DATABASES',
    subType: 'Registro mondiale entità legali e catene di controllo',
    country: 'Svizzera (globale)',
    geographicCoverage: ['Globale', 'Europa', 'Americhe', 'Asia', 'Africa', 'Medio Oriente', 'Oceania'],
    sectors: ALL_SECTORS_NOTE,
    beneficialOwner: 'Fondazione non profit istituita dal Financial Stability Board',
    funders: 'Quote annuali di emissione/rinnovo codici LEI',
    corporateLinks: 'Rete di Local Operating Units accreditate',
    informationType: 'Identità legale verificata, sedi, capogruppo diretta e controllante ultima',
    availableDataTypes: 'JSON REST aperto senza chiave',
    pricingAvailability: 'Non disponibile',
    originalDocsAvailability: 'Verificato',
    officialApi: 'Verificato',
    technicalDocsUrl: 'https://www.gleif.org/en/lei-data/gleif-api',
    endpointUrl: 'https://api.gleif.org/api/v1/lei-records',
    authSystem: 'Nessuna',
    rateLimits: 'Uso responsabile pubblico',
    accessCost: 'Verificato',
    licenseAndRights: 'CC0 (pubblico dominio)',
    updateFrequency: 'Giornaliera',
    acquisitionMethod: 'API REST JSON aperta',
    documentaryReliability: 'Parzialmente verificato',
    conflictsOfInterest: 'Non rileva automaticamente tutti i titolari effettivi tramite trust o società non tenute al codice LEI',
    limitationsAndGaps: 'Obbligatorio principalmente per soggetti finanziari; copertura parziale su piccole imprese locali',
    independentVerificationSources: ['src_db_sec_edgar', 'src_db_opencorporates', 'src_media_icij'],
    runtimeStatus: 'catalogo_pronto',
    domain: 'gleif.org',
  },
  {
    id: 'src_db_sec_edgar',
    name: 'SEC EDGAR (Bilanci e partecipazioni quotate USA/ADR)',
    family: 'E_DATABASES',
    subType: 'Archivio ufficiale bilanci e documenti societari',
    country: 'Stati Uniti',
    geographicCoverage: ['Americhe', 'Globale'],
    sectors: ALL_SECTORS_NOTE,
    beneficialOwner: 'U.S. Securities and Exchange Commission',
    funders: 'Bilancio federale USA e fee di mercato',
    corporateLinks: 'Autorità pubblica di vigilanza finanziaria',
    informationType: 'Bilanci 10-K/10-Q, costi venduto, margini lordi dichiarati, azionisti e rischi legali',
    availableDataTypes: 'JSON XBRL / HTML / TXT documenti originali',
    pricingAvailability: 'Parzialmente verificato',
    originalDocsAvailability: 'Verificato',
    officialApi: 'Verificato',
    technicalDocsUrl: 'https://www.sec.gov/search-filings/edgar-application-programming-interfaces',
    endpointUrl: 'https://data.sec.gov/submissions/',
    authSystem: 'Nessuna chiave (obbligatorio header User-Agent con contatto)',
    rateLimits: 'Max 10 req/sec',
    accessCost: 'Verificato',
    licenseAndRights: 'Pubblico dominio USA',
    updateFrequency: 'Tempo reale ai depositi',
    acquisitionMethod: 'API REST JSON pubblica',
    documentaryReliability: 'Parzialmente verificato',
    conflictsOfInterest: 'Documenti depositati sotto responsabilità legale ma redatti dall’emittente; incrociare con audit e stampa',
    limitationsAndGaps: 'Copre solo società quotate/emittenti SEC; i margini per singolo prodotto spesso sono aggregati',
    independentVerificationSources: ['src_db_gleif', 'src_media_ft', 'src_media_reuters'],
    runtimeStatus: 'catalogo_pronto',
    domain: 'sec.gov',
  },
  {
    id: 'src_db_opencorporates',
    name: 'OpenCorporates',
    family: 'E_DATABASES',
    subType: 'Database mondiale registri imprese',
    country: 'Regno Unito',
    geographicCoverage: ['Globale', 'Europa', 'Americhe', 'Asia', 'Africa', 'Medio Oriente', 'Oceania'],
    sectors: ALL_SECTORS_NOTE,
    beneficialOwner: 'Società privata OpenCorporates Ltd (verificare assetto aggiornato)',
    funders: 'Licenze dati commerciali e clienti enterprise',
    corporateLinks: 'Aggrega registri pubblici societari in oltre 140 giurisdizioni',
    informationType: 'Registrazione imprese, amministratori, sedi e storico cambi denominazione',
    availableDataTypes: 'JSON REST su piano commerciale',
    pricingAvailability: 'Non disponibile',
    originalDocsAvailability: 'Parzialmente verificato',
    officialApi: 'Accesso su autorizzazione',
    technicalDocsUrl: 'https://api.opencorporates.com/documentation/API-Reference',
    endpointUrl: 'https://api.opencorporates.com/v0.4/',
    authSystem: 'API Token commerciale',
    rateLimits: 'Accesso su autorizzazione',
    accessCost: 'Accesso a pagamento',
    licenseAndRights: 'Licenza commerciale / open share-alike solo su piani idonei',
    updateFrequency: 'Variabile per registro nazionale',
    acquisitionMethod: 'API commerciale o verifica manuale registro locale',
    documentaryReliability: 'Parzialmente verificato',
    conflictsOfInterest: 'Società privata commerciale; incrociare con visure camerali nazionali ufficiali',
    limitationsAndGaps: 'Non include bilanci completi o costi per la maggior parte delle PMI',
    independentVerificationSources: ['src_db_gleif', 'src_db_sec_edgar'],
    runtimeStatus: 'richiede_chiave_o_accordo',
    domain: 'opencorporates.com',
  },

  // === F. FONTI DIGITALI ===
  {
    id: 'src_dig_wikidata',
    name: 'Wikidata (Grafo aperto marchi, aziende, entità e codici)',
    family: 'F_DIGITAL',
    subType: 'Knowledge graph pubblico collaborativo',
    country: 'Globale (Wikimedia Foundation)',
    geographicCoverage: ['Globale', 'Europa', 'Americhe', 'Asia', 'Africa', 'Medio Oriente', 'Oceania'],
    sectors: ALL_SECTORS_NOTE,
    beneficialOwner: 'Wikimedia Foundation (non profit USA)',
    funders: 'Donazioni individuali e grant trasparenti',
    corporateLinks: 'Indipendente da gruppi commerciali',
    informationType: 'Relazioni tra marchi, società madri, paesi, identificativi LEI/ISIN/EAN e siti ufficiali',
    availableDataTypes: 'JSON REST / SPARQL aperto',
    pricingAvailability: 'Non disponibile',
    originalDocsAvailability: 'Parzialmente verificato',
    officialApi: 'Verificato',
    technicalDocsUrl: 'https://www.wikidata.org/wiki/Wikidata:Data_access',
    endpointUrl: 'https://query.wikidata.org/sparql',
    authSystem: 'Nessuna (User-Agent identificativo)',
    rateLimits: 'Timeout e rate limit pubblici SPARQL',
    accessCost: 'Verificato',
    licenseAndRights: 'CC0 (pubblico dominio)',
    updateFrequency: 'Continua',
    acquisitionMethod: 'API SPARQL / JSON pubblica',
    documentaryReliability: 'Non verificato',
    conflictsOfInterest: 'Essendo editabile da chiunque, non va mai usata come prova unica senza citazione di fonte primaria',
    limitationsAndGaps: 'Rischio di dati obsoleti o imprecisi su proprietà societarie recenti',
    independentVerificationSources: ['src_db_gleif', 'src_db_sec_edgar'],
    runtimeStatus: 'catalogo_pronto',
    domain: 'wikidata.org',
  },
  {
    id: 'src_dig_wayback',
    name: 'Internet Archive / Wayback Machine',
    family: 'F_DIGITAL',
    subType: 'Archivio web storico',
    country: 'Stati Uniti',
    geographicCoverage: ['Globale'],
    sectors: ALL_SECTORS_NOTE,
    beneficialOwner: 'Internet Archive (non profit USA)',
    funders: 'Donazioni, biblioteche e grant',
    corporateLinks: 'Organizzazione indipendente di preservazione digitale',
    informationType: 'Snapshot storici di pagine web, prezzi passati, clausole e listini modificati',
    availableDataTypes: 'API CDX/availability JSON + pagine HTML archiviate',
    pricingAvailability: 'Parzialmente verificato',
    originalDocsAvailability: 'Verificato',
    officialApi: 'Verificato',
    technicalDocsUrl: 'https://archive.org/help/wayback_api.php',
    endpointUrl: 'https://archive.org/wayback/available',
    authSystem: 'Nessuna per lookup base',
    rateLimits: 'Rispettare rate limit pubblici',
    accessCost: 'Verificato',
    licenseAndRights: 'I contenuti archiviati restano soggetti ai diritti dei rispettivi autori',
    updateFrequency: 'Continua (snapshot irregolari)',
    acquisitionMethod: 'API JSON pubblica',
    documentaryReliability: 'Parzialmente verificato',
    conflictsOfInterest: 'Nessun interesse sui singoli prodotti; possibile incompletezza di cattura',
    limitationsAndGaps: 'Mostra dati storici: mai spacciarli come prezzi o condizioni vigenti oggi',
    independentVerificationSources: ['src_prod_oem_catalogs', 'src_comm_external_marketplaces'],
    runtimeStatus: 'catalogo_pronto',
    domain: 'archive.org',
  },
  {
    id: 'src_dig_have2want_live',
    name: 'Connettori Live già integrati in Have2Want (CoinGecko, Frankfurter, MET Norway, OSRM, OpenFreeMap, Firestore)',
    family: 'F_DIGITAL',
    subType: 'API pubbliche e backend già attivi nel runtime',
    country: 'Globale',
    geographicCoverage: ['Globale', 'Europa', 'Americhe', 'Asia', 'Africa', 'Medio Oriente', 'Oceania'],
    sectors: ['cat_03_energia_carburanti', 'cat_07_trasporti_logistica', 'cat_11_banche_servizi_finanziari', 'cat_12_investimenti_assicurazioni', 'cat_20_turismo_ristorazione'],
    beneficialOwner: 'Operator distinti per ciascun connettore (vedere server/pricing e src/lib/)',
    funders: 'Misti (pubblici, freemium e commerciali)',
    corporateLinks: 'Servizi esterni indipendenti',
    informationType: 'Cambi FX/Pi live, meteo reale, routing stradale e recensioni verificate interne',
    availableDataTypes: 'JSON REST live già collegati al backend',
    pricingAvailability: 'Parzialmente verificato',
    originalDocsAvailability: 'Verificato',
    officialApi: 'Verificato',
    technicalDocsUrl: 'server/integrationsStatus.ts',
    endpointUrl: '/api/integrations/status',
    authSystem: 'Gestito server-side via environment variables',
    rateLimits: 'Gestiti dai singoli provider e cache backend',
    accessCost: 'Verificato',
    licenseAndRights: 'Attribuzione per provider (es. OSM/ODbL, MET Norway)',
    updateFrequency: 'Live / cache breve',
    acquisitionMethod: 'Runtime Have2Want attivo',
    documentaryReliability: 'Parzialmente verificato',
    conflictsOfInterest: 'Verificare sempre la coerenza dei tassi tra due fonti distinte',
    limitationsAndGaps: 'Non coprono listini merceologici B2B o bilanci industriali',
    independentVerificationSources: ['src_db_ecb', 'src_db_worldbank'],
    runtimeStatus: 'integrata',
  },
  {
    id: 'src_dig_technical_forums',
    name: 'Comunità Tecniche & Forum Professionali (es. Stack Exchange, forum settoriali, recensioni verificate)',
    family: 'F_DIGITAL',
    subType: 'Forum tecnici, segnalazioni guasti e recensioni utenti',
    country: 'Globale',
    geographicCoverage: ['Globale', 'Europa', 'Americhe', 'Asia', 'Africa', 'Medio Oriente', 'Oceania'],
    sectors: ['cat_04_telecomunicazioni', 'cat_08_veicoli_ricambi', 'cat_13_elettronica_software', 'cat_14_elettrodomestici', 'cat_24_pulizie_manutenzione', 'cat_25_macchinari_industriali', 'cat_26_energia_rinnovabile'],
    beneficialOwner: 'Società private o community indipendenti (variabile)',
    funders: 'Pubblicità, abbonamenti enterprise o donazioni',
    corporateLinks: 'Controllare eventuali sponsorizzazioni o moderazioni aziendali',
    informationType: 'Problemi ricorrenti, durata reale, costi di riparazione e feedback d’uso',
    availableDataTypes: 'Thread testuali, segnalazioni e Q&A',
    pricingAvailability: 'Non disponibile',
    originalDocsAvailability: 'Non verificato',
    officialApi: 'Parzialmente verificato',
    technicalDocsUrl: 'https://api.stackexchange.com/docs',
    endpointUrl: 'Non disponibile',
    authSystem: 'Consultazione pubblica / API specifica per community',
    rateLimits: 'Variabile per community',
    accessCost: 'Verificato',
    licenseAndRights: 'Variabile (es. CC BY-SA per Stack Exchange)',
    updateFrequency: 'Continua',
    acquisitionMethod: 'Discovery selettiva + filtro anti-astroturfing',
    documentaryReliability: 'Non verificato',
    conflictsOfInterest: 'Rischio recensioni false, affiliate o campagne coordinate; verificare sempre indipendenza',
    limitationsAndGaps: 'Esperienze aneddotiche: mai usarle come unica prova di difetto o prezzo',
    independentVerificationSources: ['src_res_safety_gate', 'src_res_openalex', 'src_media_local_consumer_press'],
    runtimeStatus: 'catalogo_pronto',
  },
] as const;

export interface SourceClaim {
  claimId: string;
  sourceId: string;
  sourceName: string;
  /** Se più fonti ripubblicano la stessa origine, condividono questo ID */
  originalSourceId: string;
  isOriginalSource: boolean;
  publishedAt?: string;
  acquiredAt: string;
  supportingDocument?: string;
  statement: string;
  numericValue?: number | null;
}

export interface ProvenanceChainReport {
  originalSourceId: string;
  originalSourceName: string | null;
  secondarySources: string[];
  totalClaims: number;
  independentConfirmationsCount: number;
  publishedAtDates: string[];
  acquiredAtDates: string[];
  supportingDocuments: string[];
  independenceLevel: 'alta' | 'media' | 'bassa' | 'non_verificata';
  contradictions: string[];
}

/**
 * Controllo della dipendenza tra le fonti:
 * 5 siti che ripubblicano lo stesso comunicato contano come 1 sola conferma indipendente.
 */
export function analyzeSourceIndependence(claims: SourceClaim[]): ProvenanceChainReport[] {
  const groups = new Map<string, SourceClaim[]>();
  for (const claim of claims) {
    const key = (claim.originalSourceId || claim.sourceId).trim().toLowerCase();
    if (!key) continue;
    const list = groups.get(key) || [];
    list.push(claim);
    groups.set(key, list);
  }

  const reports: ProvenanceChainReport[] = [];
  for (const [originKey, items] of groups.entries()) {
    const original = items.find((i) => i.isOriginalSource) || null;
    const secondarySources = Array.from(
      new Set(
        items
          .filter((i) => !original || i.sourceId !== original.sourceId)
          .map((i) => i.sourceName)
      )
    );
    const publishedAtDates = Array.from(
      new Set(items.map((i) => i.publishedAt).filter((v): v is string => Boolean(v)))
    ).sort();
    const acquiredAtDates = Array.from(
      new Set(items.map((i) => i.acquiredAt).filter((v): v is string => Boolean(v)))
    ).sort();
    const supportingDocuments = Array.from(
      new Set(items.map((i) => i.supportingDocument).filter((v): v is string => Boolean(v)))
    );

    const contradictions: string[] = [];
    const numericValues = items
      .map((i) => i.numericValue)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    if (numericValues.length >= 2) {
      const minVal = Math.min(...numericValues);
      const maxVal = Math.max(...numericValues);
      if (maxVal > 0 && (maxVal - minVal) / maxVal > 0.15) {
        contradictions.push(
          `Valori discordanti collegati alla stessa origine (${minVal} vs ${maxVal}).`
        );
      }
    }

    const independenceLevel: ProvenanceChainReport['independenceLevel'] =
      groups.size >= 3
        ? 'alta'
        : groups.size === 2
        ? 'media'
        : original
        ? 'bassa'
        : 'non_verificata';

    reports.push({
      originalSourceId: originKey,
      originalSourceName: original ? original.sourceName : null,
      secondarySources,
      totalClaims: items.length,
      independentConfirmationsCount: 1,
      publishedAtDates,
      acquiredAtDates,
      supportingDocuments,
      independenceLevel,
      contradictions,
    });
  }

  return reports;
}

export interface DuplicateSourceFinding {
  normalizedKey: string;
  entries: string[];
  reason: string;
}

export interface MarketplaceChannelSummary {
  normalizedDomain: string;
  entries: string[];
  countries: string[];
  note: string;
}

function normalizeSourceKey(rawKey: string | undefined): string {
  const withoutProto = (rawKey || '')
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split('?')[0]
    .replace(/\/+$/, '')
    .trim();
  return withoutProto;
}

function normalizeDomainOnly(rawUrl: string | undefined): string {
  return normalizeSourceKey(rawUrl).split('/')[0].trim();
}

/**
 * Rileva eventuali duplicati reali SOLO tra le fonti informative/documentali.
 * I marketplace commerciali (es. eBay, Amazon, AliExpress) NON vengono mai inclusi qui.
 */
export function detectDuplicateSources(
  sources: readonly MandatorySourceCard[] = GLOBAL_INTELLIGENCE_SOURCES
): DuplicateSourceFinding[] {
  const byKey = new Map<string, Set<string>>();
  for (const s of sources) {
    if (getSourceRole(s) !== 'fonte_informativa') continue;
    const clean = normalizeSourceKey(s.domain);
    if (!clean) continue;
    const set = byKey.get(clean) || new Set<string>();
    set.add(`intelligence:${s.id}`);
    byKey.set(clean, set);
  }

  const findings: DuplicateSourceFinding[] = [];
  for (const [key, set] of byKey.entries()) {
    if (set.size > 1) {
      findings.push({
        normalizedKey: key,
        entries: Array.from(set),
        reason: 'Stesso indirizzo presente su più voci informative (verificare eventuale duplicazione).',
      });
    }
  }
  return findings;
}

/**
 * Cataloga separatamente gli operatori commerciali/marketplace già presenti in externalMarketplaces.ts
 * (es. eBay su più Paesi): canali di confronto offerte e vendita, NON fonti informative.
 */
export function auditMarketplaceChannels(
  marketplacesByCountry: Record<string, ExternalMarketplace[]> = COUNTRY_MARKETPLACES
): MarketplaceChannelSummary[] {
  const byDomain = new Map<string, { entries: Set<string>; countries: Set<string> }>();
  for (const [country, list] of Object.entries(marketplacesByCountry)) {
    for (const mp of list) {
      const domain = normalizeDomainOnly(mp.url || mp.name);
      if (!domain) continue;
      const bucket = byDomain.get(domain) || { entries: new Set<string>(), countries: new Set<string>() };
      bucket.entries.add(`${country}: ${mp.name}`);
      bucket.countries.add(country);
      byDomain.set(domain, bucket);
    }
  }
  const results: MarketplaceChannelSummary[] = [];
  for (const [domain, bucket] of byDomain.entries()) {
    results.push({
      normalizedDomain: domain,
      entries: Array.from(bucket.entries),
      countries: Array.from(bucket.countries),
      note:
        bucket.countries.size > 1
          ? 'Canale commerciale presente su più Paesi (NON fonte informativa).'
          : 'Canale commerciale di confronto offerte (NON fonte informativa).',
    });
  }
  return results.sort((a, b) => b.countries.length - a.countries.length || a.normalizedDomain.localeCompare(b.normalizedDomain));
}

export interface ResolvedIntelligencePlan {
  query: string;
  geoLabel: string;
  matchedCategories: EconomicCategoryDef[];
  hasUncoveredAppCategory: boolean;
  /** Solo fonti informative/documentali (esclusi marketplace e canali di vendita). */
  relevantSources: MandatorySourceCard[];
  /** Canali commerciali/marketplace tenuti separati per il solo confronto offerte. */
  commercialChannels: MandatorySourceCard[];
  openApiSourcesCount: number;
  commercialOrAuthorizedCount: number;
  integratedSourcesCount: number;
  searchEngines: readonly SearchEngineDef[];
  activeAgents: SpecializedResearchAgentDef[];
  oversightRoles: readonly OversightAiRoleDef[];
  independentSourceGroupsCount: number;
  uncertaintyNotices: string[];
  toPromptContext: () => {
    matchedCategories: string[];
    hasUncoveredAppCategory: boolean;
    suggestedSourcesCount: number;
    commercialChannelsCount: number;
    openApiSourcesCount: number;
    independentSourceGroupsCount: number;
    activeAgents: string[];
    note: string;
  };
}

function normalizeSearchToken(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Risolve categorie (su 35), fonti informative indipendenti, canali commerciali separati,
 * agenti (16) e ruoli AI (1-4) per qualsiasi query di Track & Trick.
 */
export function resolveIntelligenceForQuery(
  query: string,
  geoLabel = ''
): ResolvedIntelligencePlan {
  const norm = normalizeSearchToken(query || '');
  const matchedCategories = GLOBAL_ECONOMIC_CATEGORIES.filter((cat) => {
    if (cat.id === 'cat_35_altre_categorie') return false;
    return cat.keywords.some((kw) => norm.includes(normalizeSearchToken(kw)));
  });

  if (matchedCategories.length === 0) {
    const fallback = GLOBAL_ECONOMIC_CATEGORIES.find((c) => c.id === 'cat_35_altre_categorie')!;
    matchedCategories.push(fallback);
  }

  const sectorIds = new Set<EconomicCategoryId>(matchedCategories.map((c) => c.id));
  const matchedEntries = GLOBAL_INTELLIGENCE_SOURCES.filter((src) =>
    src.sectors.some((s) => sectorIds.has(s) || s === 'cat_35_altre_categorie')
  );
  const relevantSources = matchedEntries.filter((src) => getSourceRole(src) === 'fonte_informativa');
  const commercialChannels = matchedEntries.filter((src) => getSourceRole(src) === 'canale_commerciale');

  // Conta SOLO gruppi di famiglie informative distinte (mai marketplace o e-commerce)
  const independentFamilies = new Set(relevantSources.map((s) => s.family));
  const openApiSourcesCount = relevantSources.filter((s) => s.officialApi === 'Verificato').length;
  const commercialOrAuthorizedCount = relevantSources.filter(
    (s) =>
      s.accessCost === 'Accesso a pagamento' ||
      s.accessCost === 'Accesso su autorizzazione' ||
      s.officialApi === 'Accesso su autorizzazione'
  ).length;
  const integratedSourcesCount = relevantSources.filter((s) => s.runtimeStatus === 'integrata').length;

  const activeAgentIds = new Set<SpecializedAgentId>([
    'global_source_discovery',
    'source_verification_intelligence',
    'ownership_intelligence',
    'conflict_intelligence',
    'global_language_intelligence',
  ]);
  for (const family of independentFamilies) {
    if (family === 'A_MEDIA') activeAgentIds.add('media_intelligence');
    if (family === 'B_PRODUCERS') {
      activeAgentIds.add('industrial_intelligence');
      activeAgentIds.add('manufacturer_intelligence');
    }
    if (family === 'C_COMMERCE') {
      activeAgentIds.add('wholesale_intelligence');
      activeAgentIds.add('retail_intelligence');
    }
    if (family === 'D_RESEARCH') activeAgentIds.add('scientific_intelligence');
    if (family === 'E_DATABASES') {
      activeAgentIds.add('commodity_intelligence');
      activeAgentIds.add('historical_price_intelligence');
    }
    if (family === 'F_DIGITAL') activeAgentIds.add('api_discovery_intelligence');
  }
  if (
    matchedCategories.some((c) =>
      [
        'cat_03_energia_carburanti',
        'cat_04_telecomunicazioni',
        'cat_05_professionisti_legali',
        'cat_07_trasporti_logistica',
        'cat_09_immobiliare_mutui',
        'cat_11_banche_servizi_finanziari',
        'cat_12_investimenti_assicurazioni',
        'cat_19_acqua_depurazione',
        'cat_22_servizi_digitali_abbonamenti',
        'cat_24_pulizie_manutenzione',
        'cat_34_servizi_pubblici_privati',
      ].includes(c.id)
    )
  ) {
    activeAgentIds.add('service_intelligence');
  }
  if (geoLabel.trim().length > 0) {
    activeAgentIds.add('local_market_intelligence');
  }

  const activeAgents = SPECIALIZED_RESEARCH_AGENTS.filter((a) => activeAgentIds.has(a.id));
  const hasUncoveredAppCategory = matchedCategories.some((c) => c.appCoverageStatus === 'scoperta');

  const uncertaintyNotices = [
    'Nessuna fonte è automaticamente neutra (inclusi giornali, TV, web e questa stessa AI): verificare sempre origine, interessi e documento primario.',
    'I costi aziendali interni restano esclusi: il focus è la filiera pre-commercializzazione (rietichettatura, produttore dichiarato/assente), parametri pubblici, obblighi e doveri.',
    'I marketplace commerciali (es. eBay, Amazon, Alibaba) sono canali di confronto offerte/vendita, NON fonti informative.',
    'I motori di ricerca e l’AI sono strumenti di orientamento e discovery, non fonti di verità assoluta.',
  ];
  if (hasUncoveredAppCategory) {
    uncertaintyNotices.push(
      'Almeno una categoria rilevata non ha ancora copertura nativa in src/categories.ts (copertura solo tramite rete fonti).'
    );
  }

  return {
    query: query.trim(),
    geoLabel: geoLabel.trim() || 'Globale',
    matchedCategories,
    hasUncoveredAppCategory,
    relevantSources,
    commercialChannels,
    openApiSourcesCount,
    commercialOrAuthorizedCount,
    integratedSourcesCount,
    searchEngines: SEARCH_DISCOVERY_ENGINES,
    activeAgents,
    oversightRoles: OVERSIGHT_AI_ROLES,
    independentSourceGroupsCount: independentFamilies.size,
    uncertaintyNotices,
    toPromptContext: () => ({
      matchedCategories: matchedCategories.map((c) => c.label),
      hasUncoveredAppCategory,
      suggestedSourcesCount: relevantSources.length,
      commercialChannelsCount: commercialChannels.length,
      openApiSourcesCount,
      independentSourceGroupsCount: independentFamilies.size,
      activeAgents: activeAgents.map((a) => a.name),
      note: 'Escludere costi aziendali interni. Verificare il verificabile: rietichettatura/produttore dichiarato o assente, tariffe vs parametri/obblighi pubblici, e peso di fonti media/web/AI.',
    }),
  };
}
