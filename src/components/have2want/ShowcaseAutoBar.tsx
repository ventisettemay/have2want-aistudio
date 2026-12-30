import React from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

export interface ShowcaseAutoBarItem {
  id: string;
  label: string;
  imageSrc?: string;
  imageAlt?: string;
  icon?: React.ReactNode;
  active?: boolean;
  accent?: 'emerald' | 'sky' | 'amber' | 'rose' | 'slate';
  onSelect: () => void;
}

interface ShowcaseAutoBarProps {
  items: ShowcaseAutoBarItem[];
  visible: boolean;
  onReveal: () => void;
  onHide?: () => void;
  ariaLabel?: string;
}

const ACTIVE_STYLE: Record<NonNullable<ShowcaseAutoBarItem['accent']>, string> = {
  emerald: 'bg-emerald-500/20 border-emerald-400/75 text-emerald-50 shadow-sm shadow-emerald-500/20',
  sky: 'bg-sky-500/20 border-sky-400/75 text-sky-50 shadow-sm shadow-sky-500/20',
  amber: 'bg-amber-500/20 border-amber-400/75 text-amber-50 shadow-sm shadow-amber-500/20',
  rose: 'bg-rose-500/20 border-rose-400/75 text-rose-50 shadow-sm shadow-rose-500/20',
  slate: 'bg-white/20 border-white/60 text-white shadow-sm shadow-white/15',
};

/**
 * Barra comandi interna a comparsa/scomparsa controllata dall'utente.
 * Mostra esclusivamente nomi leggibili (+ icona) per introdurre i bottoni della sezione.
 * Nessuna foto nella barra, nessuno scorrimento automatico, solo scroll manuale.
 */
export default function ShowcaseAutoBar({
  items,
  visible,
  onReveal,
  onHide,
  ariaLabel = 'Comandi sezione',
}: ShowcaseAutoBarProps) {
  if (!visible) {
    return (
      <div className="relative z-20 shrink-0 w-full flex justify-center bg-[#161C27]/90 border-b border-white/12" data-no-swipe="true">
        <button
          type="button"
          onClick={onReveal}
          aria-label={`Apri ${ariaLabel}`}
          aria-expanded={false}
          className="inline-flex items-center gap-2 h-10 px-5 text-[13px] sm:text-sm font-semibold text-slate-100 hover:text-white cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/70"
        >
          <span className="whitespace-nowrap">{ariaLabel}</span>
          <ChevronDown className="w-4 h-4 text-slate-300 shrink-0" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <nav
      aria-label={ariaLabel}
      data-no-swipe="true"
      className="relative z-20 shrink-0 w-full bg-[#161C27]/95 backdrop-blur-xl border-b border-white/15"
    >
      <div className="w-full flex items-center gap-2 px-3 py-2 min-h-[56px]">
        <div
          data-no-swipe="true"
          className="flex-1 min-w-0 flex items-center gap-2 overflow-x-auto no-scrollbar touch-pan-x select-none"
        >
          {items.map((item) => {
            const tone = item.accent || 'emerald';
            return (
              <button
                key={item.id}
                type="button"
                data-no-swipe="true"
                aria-pressed={item.active ? true : undefined}
                onClick={item.onSelect}
                className={`relative shrink-0 h-11 px-3.5 rounded-xl border inline-flex items-center gap-2 cursor-pointer transition-colors duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/70 ${
                  item.active
                    ? ACTIVE_STYLE[tone]
                    : 'bg-white/[0.07] hover:bg-white/[0.14] border-white/15 text-slate-100 hover:text-white'
                }`}
              >
                {item.icon && (
                  <span className="shrink-0 flex items-center justify-center" aria-hidden="true">
                    {item.icon}
                  </span>
                )}
                <span className="text-[13px] sm:text-sm font-semibold leading-none whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>

        {onHide && (
          <button
            type="button"
            onClick={onHide}
            aria-label={`Nascondi ${ariaLabel}`}
            title={`Nascondi ${ariaLabel}`}
            aria-expanded={true}
            className="shrink-0 h-11 px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.15] border border-white/15 text-slate-200 hover:text-white inline-flex items-center gap-1.5 text-[13px] font-medium cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/70"
          >
            <span className="hidden sm:inline whitespace-nowrap">Nascondi</span>
            <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
          </button>
        )}
      </div>
    </nav>
  );
}
