import React, { useState } from 'react';
import { X, ExternalLink, Settings, RotateCcw, Check, Layers, Radar } from 'lucide-react';
import { toast } from 'sonner';
import {
  ActionFlowAppSlot,
  loadActionFlowSlots,
  saveActionFlowSlots,
  resetActionFlowSlots,
  isSafeExternalUrl,
} from '@/lib/actionFlowAppsConfig';
import { toSafeExternalUrl } from '@/lib/urlSafety';
import PageHeader from './PageHeader';
import TrackTrickPage from './TrackTrickPage';
import DisappearingAdBanner from './DisappearingAdBanner';

interface ActionFlowHubModalProps {
  isOpen: boolean;
  onClose?: () => void;
  embedded?: boolean;
  onOpenTrackTrickPage?: () => void;
  geoLabel?: string;
  countryCode?: string;
  onLocateOnMap?: () => void;
  onOpenMarketplace?: () => void;
}

export default function ActionFlowHubModal({
  isOpen,
  onClose,
  embedded = false,
  onOpenTrackTrickPage,
  geoLabel = 'Mondo',
  countryCode = 'GLOBAL',
  onLocateOnMap,
  onOpenMarketplace,
}: ActionFlowHubModalProps) {
  const [slots, setSlots] = useState<ActionFlowAppSlot[]>(() => loadActionFlowSlots());
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [draftSlot, setDraftSlot] = useState<ActionFlowAppSlot | null>(null);
  const [showTrackTrick, setShowTrackTrick] = useState(false);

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
    toast.info('Slot ActionFlow ripristinati');
  };

  return (
    <>
      <div
        className={
          embedded
            ? 'w-full h-full flex flex-col items-center p-2 sm:p-5 bg-black overflow-hidden'
            : 'fixed inset-0 z-50 pt-14 flex items-center justify-center p-3 sm:p-6 bg-black/90 backdrop-blur-md'
        }
      >
        <div
          className={
            embedded
              ? 'relative w-full max-w-4xl flex-1 min-h-0 bg-black border-0 overflow-hidden flex flex-col text-white'
              : 'relative w-full max-w-3xl max-h-[90vh] bg-zinc-950 border-0 overflow-hidden flex flex-col text-white'
          }
        >
          {/* Testata dedicata ActionFlow Hub senza cornici né bottoni */}
          <div className="flex items-center justify-between px-4 py-2 border-0 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <svg
                viewBox="0 0 24 24"
                className="w-4 h-4 shrink-0 text-lime-400"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M12 3L4 7.5 12 12l8-4.5L12 3z"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinejoin="round"
                />
                <path
                  d="M4 12l8 4.5 8-4.5M4 16.5L12 21l8-4.5"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="text-sm font-black tracking-wide text-lime-300 truncate">
                ActionFlow <span className="text-white">Hub</span>
              </span>
              <span className="sr-only">ACTIONFLOW HUB</span>
            </div>

            <div className="flex items-center gap-3.5 shrink-0">
              <button
                type="button"
                onClick={() =>
                  onOpenTrackTrickPage ? onOpenTrackTrickPage() : setShowTrackTrick(true)
                }
                className="bg-transparent border-0 p-0 text-[#00ff66] hover:text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" fill="none" aria-hidden="true">
                  <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="2" opacity="0.65" />
                  <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="2" />
                  <path d="M12 12l6-5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                </svg>
                <span>TrackTrick</span>
              </button>
              <button
                type="button"
                onClick={handleResetAll}
                className="p-1 bg-transparent border-0 text-zinc-300 hover:text-white cursor-pointer"
                title="Ripristina"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              {!embedded && onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="p-1 bg-transparent border-0 text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="px-4 pb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400 shrink-0">
            <span>
              Zona attiva: <strong className="text-lime-300">{geoLabel || 'Mondo'}</strong> ({countryCode}) · {slots.filter((s) => s.isConfigured).length}/{slots.length} slot attivi
            </span>
            <div className="flex items-center gap-2">
              {onLocateOnMap && (
                <button
                  type="button"
                  onClick={onLocateOnMap}
                  className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-[#00ff66] font-bold cursor-pointer"
                >
                  Apri Mappa
                </button>
              )}
              {onOpenMarketplace && (
                <button
                  type="button"
                  onClick={onOpenMarketplace}
                  className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-emerald-300 font-bold cursor-pointer"
                >
                  Marketplace
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 min-h-0 p-4 sm:p-5 overflow-y-auto overscroll-y-contain touch-pan-y space-y-4">
            <DisappearingAdBanner placement="actionflow_hub" />

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {slots.map((slot, index) => {
                const isEditing = editingSlotId === slot.slotId && draftSlot;
                return (
                  <div
                    key={slot.slotId}
                    className="bg-zinc-900/60 border-0 p-4 flex flex-col justify-between gap-3"
                  >
                    {isEditing ? (
                      <form onSubmit={handleSaveEdit} className="space-y-2 text-xs">
                        <input
                          type="text"
                          value={draftSlot.name}
                          onChange={(e) => setDraftSlot({ ...draftSlot, name: e.target.value })}
                          placeholder="Nome App"
                          className="w-full px-2.5 py-1.5 bg-black border-0 text-white text-xs focus:outline-none"
                          required
                        />
                        <input
                          type="url"
                          value={draftSlot.targetUrl}
                          onChange={(e) => setDraftSlot({ ...draftSlot, targetUrl: e.target.value })}
                          placeholder="https://..."
                          className="w-full px-2.5 py-1.5 bg-black border-0 text-white text-xs font-mono focus:outline-none"
                          required
                        />
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSlotId(null);
                              setDraftSlot(null);
                            }}
                            className="flex-1 py-1.5 bg-zinc-800 border-0 text-zinc-300 font-bold cursor-pointer"
                          >
                            Chiudi
                          </button>
                          <button
                            type="submit"
                            className="flex-1 py-1.5 bg-lime-400 border-0 text-black font-black flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Salva</span>
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xl">{slot.icon}</span>
                            <span className="text-[10px] font-mono text-zinc-500">Slot {index + 1}</span>
                          </div>
                          <h3 className="text-sm font-black text-white">{slot.name}</h3>
                          <p className="text-xs text-zinc-400 line-clamp-2">{slot.tagline}</p>
                        </div>

                        <div className="flex items-center gap-2 pt-2">
                          <a
                            href={toSafeExternalUrl(slot.targetUrl) ?? undefined}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 py-2 px-3 bg-lime-400 hover:bg-lime-300 text-black font-black text-xs flex items-center justify-center gap-1.5"
                          >
                            <span>Apri App</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => handleStartEdit(slot)}
                            className="p-2 bg-zinc-800 hover:bg-zinc-700 border-0 text-zinc-300 hover:text-white cursor-pointer"
                            title="Configura slot"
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

      {showTrackTrick && (
        <TrackTrickPage isOpen={true} onClose={() => setShowTrackTrick(false)} />
      )}
    </>
  );
}
