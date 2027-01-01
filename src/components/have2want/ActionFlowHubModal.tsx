import React, { useState } from 'react';
import { X, ExternalLink, Settings, RotateCcw, Check, Layers, Compass, MapPin, ShoppingBag, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import {
  ActionFlowAppSlot,
  loadActionFlowSlots,
  saveActionFlowSlots,
  resetActionFlowSlots,
  isSafeExternalUrl,
} from '@/lib/actionFlowAppsConfig';
import { toSafeExternalUrl } from '@/lib/urlSafety';
import ShowcaseAutoBar, { type ShowcaseAutoBarItem } from './ShowcaseAutoBar';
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
  const [slotFilter, setSlotFilter] = useState<'ALL' | 'CONFIGURED' | 'EMPTY'>('ALL');
  const [actionBarVisible, setActionBarVisible] = useState(true);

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

  const configuredCount = slots.filter((s) => s.isConfigured).length;
  const visibleSlots = slots.filter((s) => {
    if (slotFilter === 'CONFIGURED') return s.isConfigured;
    if (slotFilter === 'EMPTY') return !s.isConfigured;
    return true;
  });

  const actionBarItems: ShowcaseAutoBarItem[] = [
    {
      id: 'af_all',
      label: `Tutti (${slots.length})`,
      icon: <Layers className="w-4 h-4 shrink-0" />,
      active: slotFilter === 'ALL',
      accent: 'lime',
      onSelect: () => setSlotFilter('ALL'),
    },
    {
      id: 'af_active',
      label: `Attivi (${configuredCount})`,
      icon: <Check className="w-4 h-4 shrink-0" />,
      active: slotFilter === 'CONFIGURED',
      accent: 'emerald',
      onSelect: () => setSlotFilter('CONFIGURED'),
    },
    {
      id: 'af_empty',
      label: `Liberi (${slots.length - configuredCount})`,
      icon: <Compass className="w-4 h-4 shrink-0" />,
      active: slotFilter === 'EMPTY',
      accent: 'slate',
      onSelect: () => setSlotFilter('EMPTY'),
    },
    {
      id: 'af_tracktrick',
      label: 'Track & Trick',
      icon: <ShieldCheck className="w-4 h-4 shrink-0" />,
      accent: 'amber',
      onSelect: () => (onOpenTrackTrickPage ? onOpenTrackTrickPage() : setShowTrackTrick(true)),
    },
    ...(onLocateOnMap
      ? [
          {
            id: 'af_map',
            label: 'Mappa',
            icon: <MapPin className="w-4 h-4 shrink-0" />,
            accent: 'sky' as const,
            onSelect: onLocateOnMap,
          },
        ]
      : []),
    ...(onOpenMarketplace
      ? [
          {
            id: 'af_market',
            label: 'Marketplace',
            icon: <ShoppingBag className="w-4 h-4 shrink-0" />,
            accent: 'emerald' as const,
            onSelect: onOpenMarketplace,
          },
        ]
      : []),
    {
      id: 'af_reset',
      label: 'Ripristina',
      icon: <RotateCcw className="w-4 h-4 shrink-0" />,
      accent: 'slate',
      onSelect: handleResetAll,
    },
  ];

  return (
    <>
      <div
        className={
          embedded
            ? 'w-full h-full flex flex-col items-center bg-[#06080c] overflow-hidden'
            : 'fixed inset-0 z-50 pt-14 flex items-center justify-center p-3 sm:p-6 bg-black/90 backdrop-blur-md'
        }
      >
        <div
          className={
            embedded
              ? 'relative w-full max-w-5xl flex-1 min-h-0 bg-[#06080c] border-0 overflow-hidden flex flex-col text-white'
              : 'relative w-full max-w-3xl max-h-[90vh] rounded-2xl bg-zinc-950 border border-lime-400/25 overflow-hidden flex flex-col text-white shadow-2xl'
          }
        >
          {/* Marchio riconoscibile ActionFlow Hub (identità di pagina unica) */}
          <header className="relative shrink-0 px-4 pt-3 pb-2.5 bg-gradient-to-r from-[#111b08] via-[#0c1209] to-[#06080c] border-b border-lime-400/20 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-lime-400/15 border border-lime-400/40 flex items-center justify-center shrink-0">
                <svg
                  viewBox="0 0 24 24"
                  className="w-5 h-5 text-lime-300"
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
              </div>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-white leading-tight truncate">
                  ActionFlow <span className="text-lime-400">Hub</span>
                </h1>
                <p className="text-xs text-zinc-300 truncate">
                  {configuredCount} su {slots.length} spazi attivi
                </p>
              </div>
              <span className="sr-only">ACTIONFLOW HUB</span>
            </div>

            {!embedded && onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Chiudi ActionFlow Hub"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-transparent border-0 text-zinc-300 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </header>

          {/* Unica barra categorie a scomparsa con rotazione automatica */}
          <ShowcaseAutoBar
            items={actionBarItems}
            visible={actionBarVisible}
            onReveal={() => setActionBarVisible(true)}
            onHide={() => setActionBarVisible(false)}
            ariaLabel="Categorie ActionFlow Hub"
            autoRotate={true}
            accentTheme="lime"
          />

          <div className="flex-1 min-h-0 p-4 sm:p-5 overflow-y-auto overscroll-y-contain touch-pan-y space-y-4">
            <DisappearingAdBanner placement="actionflow_hub" countryCode={countryCode} />

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {visibleSlots.length === 0 ? (
                <div className="md:col-span-3 p-6 text-center text-sm text-zinc-300 bg-zinc-900/50 rounded-2xl border border-white/10">
                  Nessuno spazio presente in questa categoria.
                </div>
              ) : (
                visibleSlots.map((slot) => {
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
                            <span className="text-[10px] font-mono text-zinc-500">Slot {slots.findIndex((x) => x.slotId === slot.slotId) + 1}</span>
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
              })
              )}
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
