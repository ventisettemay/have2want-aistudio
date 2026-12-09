import React, { useMemo, useState } from 'react';
import {
  X,
  ExternalLink,
  Settings,
  RotateCcw,
  Check,
  Layers,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  ActionFlowAppSlot,
  loadActionFlowSlots,
  saveActionFlowSlots,
  resetActionFlowSlots,
  isSafeExternalUrl,
} from '@/lib/actionFlowAppsConfig';
import { useAuth } from '@/lib/AuthContext';
import { checkIsPiBrowser } from '@/lib/piSdkService';
import { REWARDS_CONFIG } from '@/lib/communityRewardsService';

interface ActionFlowHubModalProps {
  isOpen: boolean;
  onClose?: () => void;
  embedded?: boolean;
}

interface VerifiedInitiativeItem {
  id: string;
  title: string;
  sponsor: string;
  eligibilityRequirement: string;
  conditionSummary: string;
  statusLabel: string;
  isEligibleNow: boolean;
  referenceUrl: string;
}

export default function ActionFlowHubModal({ isOpen, onClose, embedded = false }: ActionFlowHubModalProps) {
  const { user } = useAuth();
  const [slots, setSlots] = useState<ActionFlowAppSlot[]>(() => loadActionFlowSlots());
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [draftSlot, setDraftSlot] = useState<ActionFlowAppSlot | null>(null);

  const isPiBrowser = checkIsPiBrowser();
  const isVerifiedPioneer = Boolean(user?.verified_pioneer);

  const verifiedInitiatives: VerifiedInitiativeItem[] = useMemo(
    () => [
      {
        id: 'init_pi_grants',
        title: 'Pi Network Ecosystem Grants & Hackathon',
        sponsor: 'Pi Core Team (Esterno Ufficiale)',
        eligibilityRequirement: 'Richiede account Pi Browser autenticato e progetto pubblico verificato.',
        conditionSummary: 'Valutazione diretta sul portale ufficiale MinePi · nessun accredito automatico in app.',
        statusLabel: isPiBrowser && isVerifiedPioneer
          ? 'Requisito Pi Browser soddisfatto · Verifica su portale'
          : 'Richiede accesso da Pi Browser + Pioneer Verificato',
        isEligibleNow: isPiBrowser && isVerifiedPioneer,
        referenceUrl: 'https://minepi.com/developers/',
      },
      {
        id: 'init_h2w_real_listing',
        title: 'Incentivo Annuncio Verificato H2W P2P',
        sponsor: 'Economia Comunitaria Have2Want',
        eligibilityRequirement: `Pubblicazione reale con foto e territorio (${REWARDS_CONFIG.EARN_RATES.REAL_LISTING_BASIC}–${REWARDS_CONFIG.EARN_RATES.REAL_LISTING_VERIFIED} pts).`,
        conditionSummary: `Conversione prelevabile al raggiungimento di ${REWARDS_CONFIG.MIN_WITHDRAWAL_PI} π (${REWARDS_CONFIG.MIN_WITHDRAWAL_POINTS} pts) con verifica server.`,
        statusLabel: isVerifiedPioneer
          ? 'Attivo alla pubblicazione reale verificata sul backend'
          : 'Richiede verifica identità Pi per prelievi reali',
        isEligibleNow: isVerifiedPioneer,
        referenceUrl: 'https://minepi.com',
      },
      {
        id: 'init_solidarity_handshake',
        title: 'Scambio Reale & Pasto Sospeso Territoriale',
        sponsor: 'Solidarietà P2P Have2Want',
        eligibilityRequirement: `Stretta di mano reale conclusa tra due utenti (${REWARDS_CONFIG.EARN_RATES.REAL_EXCHANGE_CONCLUDED} pts dopo conferma).`,
        conditionSummary: 'Nessun airdrop gratuito senza scambio effettivo o verifica server completata.',
        statusLabel: isPiBrowser && isVerifiedPioneer
          ? 'Disponibile su transazioni P2P verificate'
          : 'Solo su sessione Pi Browser autenticata',
        isEligibleNow: isPiBrowser && isVerifiedPioneer,
        referenceUrl: 'https://minepi.com/white-paper/',
      },
    ],
    [isPiBrowser, isVerifiedPioneer]
  );

  const [selectedInitiative, setSelectedInitiative] = useState<VerifiedInitiativeItem | null>(null);

  if (!isOpen && !embedded) return null;

  const handleStartEdit = (slot: ActionFlowAppSlot) => {
    setEditingSlotId(slot.slotId);
    setDraftSlot({ ...slot });
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftSlot) return;
    if (!isSafeExternalUrl(draftSlot.targetUrl)) {
      toast.error('Inserisci un URL valido che inizi con https:// o http://');
      return;
    }
    const updated = slots.map((s) => (s.slotId === draftSlot.slotId ? { ...draftSlot, isConfigured: true } : s));
    setSlots(updated);
    saveActionFlowSlots(updated);
    setEditingSlotId(null);
    setDraftSlot(null);
    toast.success(`Slot "${draftSlot.name}" aggiornato`);
  };

  const handleResetAll = () => {
    const defaults = resetActionFlowSlots();
    setSlots(defaults);
    setEditingSlotId(null);
    setDraftSlot(null);
    toast.info('Slot ActionFlow Hub ripristinati ai valori predefiniti');
  };

  return (
    <div
      className={
        embedded
          ? 'w-full h-full flex items-start justify-center p-3 sm:p-6 bg-black overflow-y-auto'
          : 'fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-md animate-in fade-in duration-200'
      }
    >
      <div
        className={
          embedded
            ? 'relative w-full max-w-4xl bg-zinc-950 border border-zinc-800 rounded-3xl overflow-hidden shadow-2xl flex flex-col text-white mb-20'
            : 'relative w-full max-w-3xl max-h-[90vh] bg-zinc-950 border border-zinc-800 rounded-3xl overflow-hidden shadow-2xl flex flex-col text-white'
        }
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-zinc-800 bg-zinc-900/70 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Layers className="w-4 h-4 text-lime-300" />
            <div>
              <span className="text-[10px] font-black uppercase tracking-widest text-lime-400 mr-2">
                ACTIONFLOW HUB
              </span>
              <h2 className="text-sm sm:text-base font-black text-white inline">
                Iniziative Verificate &amp; Slot App
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetAll}
              className="px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-bold text-zinc-300 hover:text-white flex items-center gap-1.5 cursor-pointer"
              title="Ripristina i 3 slot predefiniti"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Ripristina</span>
            </button>
            {!embedded && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Content */}
        <div className="p-5 overflow-y-auto space-y-5 pb-20">
          {/* Sezione Iniziative & Airdrop Verificati */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs sm:text-sm font-black text-lime-300 uppercase tracking-wider flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" />
                <span>Iniziative &amp; Airdrop Verificati</span>
              </h3>
              <span className="text-[11px] font-mono text-zinc-400">
                {isPiBrowser ? 'Pi Browser' : 'Web'} ·{' '}
                {isVerifiedPioneer ? 'Pioneer verificato' : 'Non autenticato'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {verifiedInitiatives.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedInitiative(item)}
                  className="p-3.5 rounded-2xl bg-zinc-900/75 hover:bg-zinc-900 border border-zinc-800 text-left flex flex-col justify-between gap-2 cursor-pointer transition-all"
                >
                  <div className="text-xs font-black text-white line-clamp-2">{item.title}</div>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className={item.isEligibleNow ? 'text-[#00ff66] font-bold' : 'text-amber-300 font-bold'}>
                      {item.isEligibleNow ? 'Idoneo' : 'Verifica'}
                    </span>
                    <span className="text-zinc-400 truncate">{item.sponsor}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {selectedInitiative && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
              <div className="w-full max-w-md rounded-3xl bg-zinc-950 border border-zinc-800 p-5 space-y-3 shadow-2xl">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-bold text-lime-400">{selectedInitiative.sponsor}</div>
                    <h4 className="text-base font-black text-white">{selectedInitiative.title}</h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedInitiative(null)}
                    className="p-1.5 rounded-xl bg-zinc-900 text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-xs text-zinc-300">{selectedInitiative.eligibilityRequirement}</p>
                <p className="text-xs text-zinc-400">{selectedInitiative.conditionSummary}</p>
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                  {selectedInitiative.isEligibleNow ? (
                    <Check className="w-3.5 h-3.5 text-[#00ff66]" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 text-amber-300" />
                  )}
                  <span>{selectedInitiative.statusLabel}</span>
                </div>
                <a
                  href={selectedInitiative.referenceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 rounded-xl bg-lime-400 hover:bg-lime-300 text-black font-black text-xs flex items-center justify-center gap-1.5"
                >
                  <span>Apri Portale Ufficiale</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          )}

          {/* 3 Slot App Esterne Configurabili */}
          <div className="space-y-2.5">
            <h3 className="text-xs sm:text-sm font-black text-zinc-300 uppercase tracking-wider">
              3 Slot App Esterne Configurabili
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {slots.map((slot, index) => {
                const isEditing = editingSlotId === slot.slotId && draftSlot;
                return (
                  <div
                    key={slot.slotId}
                    className="rounded-2xl bg-zinc-900/75 border border-zinc-800 p-4 flex flex-col justify-between gap-3"
                  >
                    {isEditing ? (
                      <form onSubmit={handleSaveEdit} className="space-y-2.5 text-xs">
                        <div className="font-black text-lime-300 uppercase text-[10px]">
                          Configura Slot #{index + 1}
                        </div>
                        <input
                          type="text"
                          value={draftSlot.name}
                          onChange={(e) => setDraftSlot({ ...draftSlot, name: e.target.value })}
                          placeholder="Nome App"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-zinc-700 text-white text-xs"
                          required
                        />
                        <input
                          type="text"
                          value={draftSlot.category}
                          onChange={(e) => setDraftSlot({ ...draftSlot, category: e.target.value })}
                          placeholder="Categoria"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-zinc-700 text-white text-xs"
                        />
                        <input
                          type="url"
                          value={draftSlot.targetUrl}
                          onChange={(e) => setDraftSlot({ ...draftSlot, targetUrl: e.target.value })}
                          placeholder="https://..."
                          className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-zinc-700 text-white text-xs font-mono"
                          required
                        />
                        <textarea
                          value={draftSlot.tagline}
                          onChange={(e) => setDraftSlot({ ...draftSlot, tagline: e.target.value })}
                          placeholder="Descrizione breve"
                          rows={2}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-zinc-700 text-white text-xs resize-none"
                        />
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSlotId(null);
                              setDraftSlot(null);
                            }}
                            className="flex-1 py-1.5 rounded-lg bg-zinc-800 text-zinc-300 font-bold cursor-pointer"
                          >
                            Annulla
                          </button>
                          <button
                            type="submit"
                            className="flex-1 py-1.5 rounded-lg bg-lime-400 text-black font-black flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Salva</span>
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-2xl">{slot.icon}</span>
                            <span className="text-[10px] font-mono text-zinc-400">
                              Slot {index + 1}
                            </span>
                          </div>
                          <div>
                            <div className="text-[10px] font-bold uppercase text-lime-400">
                              {slot.category}
                            </div>
                            <h3 className="text-sm font-black text-white mt-0.5">{slot.name}</h3>
                            <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                              {slot.tagline}
                            </p>
                          </div>
                          <div className="text-[10px] font-mono text-zinc-500 break-all">
                            {slot.targetUrl}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pt-2 border-t border-zinc-800">
                          <a
                            href={slot.targetUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 py-2 px-3 rounded-xl bg-lime-400 hover:bg-lime-300 text-black font-black text-xs flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <span>Apri App</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => handleStartEdit(slot)}
                            className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white cursor-pointer"
                            title="Sostituisci o configura questa app"
                          >
                            <Settings className="w-4 h-4" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

