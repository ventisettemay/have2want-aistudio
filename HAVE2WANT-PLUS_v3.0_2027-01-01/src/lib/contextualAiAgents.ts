// Agenti AI contestuali on-demand (Bussola Intelligente HAVE2WANT PLUS)
// Attivati esclusivamente su richiesta esplicita dell'utente (mai invadenti).

export type ContextualAgentId =
  | 'SEARCH_TRADE'
  | 'CREATOR_ADS'
  | 'TRACKTRICK'
  | 'ACTIONFLOW';

export interface ContextualAgentDef {
  id: ContextualAgentId;
  actionCode: string;
  label: string;
  shortLabel: string;
  role: string;
  description: string;
  accentClass: string;
  emoji: string;
  targetPageIndex?: number;
  targetSubTab?: string;
}

export const CONTEXTUAL_AI_AGENTS: readonly ContextualAgentDef[] = [
  {
    id: 'SEARCH_TRADE',
    actionCode: 'agent_search_trade',
    label: 'Agente Ricerca & Scambio',
    shortLabel: 'Scambi',
    role: 'Marketplace & Mappa',
    description: 'Trova oggetti o servizi nella zona attiva e confronta proposte di baratto o Pi Coin (π).',
    accentClass: 'text-emerald-300 border-emerald-500/40 bg-emerald-950/40 hover:border-emerald-400',
    emoji: '🔍',
    targetPageIndex: 6,
  },
  {
    id: 'CREATOR_ADS',
    actionCode: 'agent_creator_ads',
    label: 'Agente Creator & Ads',
    shortLabel: 'Creator',
    role: 'Annunci, Video & PIN Ads',
    description: 'Ti guida nella creazione rapida di un annuncio, video DefiancePulse o spazio pubblicitario geolocalizzato.',
    accentClass: 'text-pink-300 border-pink-500/40 bg-pink-950/40 hover:border-pink-400',
    emoji: '📢',
    targetPageIndex: 2,
    targetSubTab: 'STUDIO',
  },
  {
    id: 'TRACKTRICK',
    actionCode: 'agent_tracktrick',
    label: 'Agente Anti-Furbi (Track&Trick)',
    shortLabel: 'Prezzi',
    role: 'Trasparenza Offerte',
    description: 'Analizza prezzi reali, costi nascosti e recensioni verificate prima di concludere un accordo.',
    accentClass: 'text-amber-300 border-amber-500/40 bg-amber-950/40 hover:border-amber-400',
    emoji: '🛡️',
    targetPageIndex: 7,
  },
  {
    id: 'ACTIONFLOW',
    actionCode: 'agent_actionflow',
    label: 'Agente Guadagni (ActionFlow)',
    shortLabel: 'Guadagni',
    role: 'Missioni & Slot Zona',
    description: 'Mostra gli slot e le opportunità attive nel territorio selezionato tramite ActionFlow Hub.',
    accentClass: 'text-lime-300 border-lime-500/40 bg-lime-950/40 hover:border-lime-400',
    emoji: '⚡',
    targetPageIndex: 10,
  },
] as const;

export function getContextualAgentHint(
  agentId: ContextualAgentId,
  countryName?: string | null,
  activeListingCount = 0
): string {
  const zoneLabel = countryName && countryName !== 'Mondo' ? countryName : 'questa area globale';
  switch (agentId) {
    case 'SEARCH_TRADE':
      return activeListingCount > 0
        ? `${activeListingCount} annunci reali collegati in ${zoneLabel}. Apri per filtrare scambi e offerte.`
        : `Esplora il Marketplace e cerca nuovi scambi disponibili in ${zoneLabel}.`;
    case 'CREATOR_ADS':
      return `Crea un annuncio, un video DefiancePulse o uno spazio pubblicitario visibile su ${zoneLabel}.`;
    case 'TRACKTRICK':
      return `Verifica costi reali, offerte collegate e recensioni verificate prima di scambiare in ${zoneLabel}.`;
    case 'ACTIONFLOW':
      return `Controlla gli strumenti e gli slot ActionFlow attivi per ${zoneLabel}.`;
  }
}
