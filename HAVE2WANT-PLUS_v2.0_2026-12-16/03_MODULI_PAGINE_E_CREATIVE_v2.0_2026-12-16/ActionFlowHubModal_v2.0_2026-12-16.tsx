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
import PageHeader from './PageHeader';
import TrackTrickPage from './TrackTrickPage';

interface ActionFlowHubModalProps {
  isOpen: boolean;
  onClose?: () => void;
  embedded?: boolean;
}

export default function ActionFlowHubModal({ isOpen, onClose, embedded = false }: ActionFlowHubModalProps) {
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
            ? 'w-full h-full flex items-start justify-center p-2 sm:p-5 bg-black overflow-y-auto'
            : 'fixed inset-0 z-50 pt-14 flex items-center justify-center p-3 sm:p-6 bg-black/90 backdrop-blur-md'
        }
      >
        <div
          className={
            embedded
              ? 'relative w-full max-w-4xl bg-zinc-950 rounded-3xl overflow-hidden flex flex-col text-white'
              : 'relative w-full max-w-3xl max-h-[90vh] bg-zinc-950 rounded-3xl overflow-hidden flex flex-col text-white'
          }
        >
          {/* PageHeader pulito: icona + titolo */}
          <div className="flex items-center justify-between pr-4">
            <div>
              <PageHeader icon={<Layers className="w-4 h-4" />} title="ActionFlow" />
              <div className="px-4 pb-1 text-[10px] font-mono uppercase tracking-widest text-zinc-500">
                ACTIONFLOW HUB
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowTrackTrick(true)}
                className="px-3 py-1.5 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] text-black text-xs font-black flex items-center gap-1.5 cursor-pointer"
              >
                <Radar className="w-3.5 h-3.5" />
                <span>TrackTrick AI</span>
              </button>
              <button
                type="button"
                onClick={handleResetAll}
                className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white cursor-pointer"
                title="Ripristina"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              {!embedded && onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="p-4 sm:p-5 overflow-y-auto grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {slots.map((slot, index) => {
              const isEditing = editingSlotId === slot.slotId && draftSlot;
              return (
                <div
                  key={slot.slotId}
                  className="rounded-2xl bg-zinc-900/75 border border-zinc-800 p-4 flex flex-col justify-between gap-3"
                >
                  {isEditing ? (
                    <form onSubmit={handleSaveEdit} className="space-y-2 text-xs">
                      <input
                        type="text"
                        value={draftSlot.name}
                        onChange={(e) => setDraftSlot({ ...draftSlot, name: e.target.value })}
                        placeholder="Nome App"
                        className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-zinc-700 text-white text-xs"
                        required
                      />
                      <input
                        type="url"
                        value={draftSlot.targetUrl}
                        onChange={(e) => setDraftSlot({ ...draftSlot, targetUrl: e.target.value })}
                        placeholder="https://..."
                        className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-zinc-700 text-white text-xs font-mono"
                        required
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
                          Chiudi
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
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xl">{slot.icon}</span>
                          <span className="text-[10px] font-mono text-zinc-500">Slot {index + 1}</span>
                        </div>
                        <h3 className="text-sm font-black text-white">{slot.name}</h3>
                        <p className="text-xs text-zinc-400 line-clamp-2">{slot.tagline}</p>
                      </div>

                      <div className="flex items-center gap-2 pt-2 border-t border-zinc-800">
                        <a
                          href={slot.targetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex-1 py-2 px-3 rounded-xl bg-lime-400 hover:bg-lime-300 text-black font-black text-xs flex items-center justify-center gap-1.5"
                        >
                          <span>Apri App</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => handleStartEdit(slot)}
                          className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white cursor-pointer"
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

      {showTrackTrick && (
        <TrackTrickPage isOpen={true} onClose={() => setShowTrackTrick(false)} />
      )}
    </>
  );
}
