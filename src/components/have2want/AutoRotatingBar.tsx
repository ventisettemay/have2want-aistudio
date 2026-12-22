import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Globe, Plus, ChevronDown, X } from 'lucide-react';
import {
  HORIZONTAL_PAGES,
  HOME_HORIZONTAL_INDEX,
  VERTICAL_GLOBE_LEVELS,
  getHorizontalPage,
  getVerticalLevelDef,
  type VerticalGlobeLevel,
} from '@/lib/invertedTNavigation';

export interface AutoRotatingBarProps {
  horizontalIndex: number;
  verticalLevel: VerticalGlobeLevel;
  selectedCountry?: { flag?: string; code?: string; name?: string } | null;
  onGoHome: () => void;
  onSelectHorizontal: (index: number) => void;
  onSelectVertical: (level: VerticalGlobeLevel) => void;
  onOpenCountrySelector: () => void;
  onOpenCreate: () => void;
  revealSignal?: number;
}

const AUTO_HIDE_DELAY_MS = 4500;
const AUTO_ROTATE_INTERVAL_MS = 55;

export default function AutoRotatingBar({
  horizontalIndex,
  verticalLevel,
  selectedCountry,
  onGoHome,
  onSelectHorizontal,
  onSelectVertical,
  onOpenCountrySelector,
  onOpenCreate,
  revealSignal = 0,
}: AutoRotatingBarProps) {
  const [isVisible, setIsVisible] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const hideTimerRef = useRef<number | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const prefersReducedMotionRef = useRef(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia) {
      prefersReducedMotionRef.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
  }, []);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const scheduleHide = useCallback(() => {
    clearHideTimer();
    hideTimerRef.current = window.setTimeout(() => {
      setIsVisible(false);
    }, AUTO_HIDE_DELAY_MS);
  }, [clearHideTimer]);

  const revealBar = useCallback(() => {
    setIsVisible(true);
    scheduleHide();
  }, [scheduleHide]);

  useEffect(() => {
    if (revealSignal > 0) {
      revealBar();
    }
  }, [revealSignal, revealBar]);

  useEffect(() => {
    return () => clearHideTimer();
  }, [clearHideTimer]);

  // Rotazione orizzontale continua e fluida della striscia navigazione mentre la barra è aperta
  useEffect(() => {
    if (!isVisible || isPaused || prefersReducedMotionRef.current) return;
    const el = scrollRef.current;
    if (!el) return;

    const timer = window.setInterval(() => {
      const maxScroll = el.scrollWidth - el.clientWidth;
      if (maxScroll <= 0) return;
      if (el.scrollLeft >= maxScroll - 1) {
        el.scrollLeft = 0;
      } else {
        el.scrollLeft += 1;
      }
    }, AUTO_ROTATE_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [isVisible, isPaused]);

  const currentLabel =
    horizontalIndex === HOME_HORIZONTAL_INDEX
      ? getVerticalLevelDef(verticalLevel).shortLabel
      : getHorizontalPage(horizontalIndex).shortLabel;

  const countryCode = selectedCountry
    ? String(selectedCountry.code || selectedCountry.name || '').toUpperCase().slice(0, 6)
    : 'PAESE';

  return (
    <>
      {/* Zona di tocco invisibile sul bordo superiore (nascosta di default, compare solo al tocco) */}
      {!isVisible && (
        <button
          type="button"
          id="btn-auto-rotating-bar-trigger"
          aria-label="Mostra barra di navigazione"
          onClick={revealBar}
          onTouchStart={revealBar}
          className="fixed top-0 left-0 right-0 h-6 z-50 flex items-start justify-center pt-1.5 bg-transparent border-0 cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-[#00ff66]"
        >
          <span className="w-10 h-0.5 rounded-full bg-white/30 transition-opacity duration-150 hover:bg-white/60" />
        </button>
      )}

      {/* UNICA barra rotante automatica a scomparsa per le pagine interne */}
      <nav
        id="auto-rotating-bar"
        aria-label="Barra di navigazione unica"
        onMouseEnter={() => {
          setIsPaused(true);
          clearHideTimer();
        }}
        onMouseLeave={() => {
          setIsPaused(false);
          scheduleHide();
        }}
        onTouchStart={() => {
          setIsPaused(true);
          clearHideTimer();
        }}
        onTouchEnd={() => {
          setIsPaused(false);
          scheduleHide();
        }}
        className={`fixed top-0 left-0 right-0 z-50 h-12 px-3 bg-black/90 backdrop-blur-md flex items-center gap-3 transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          isVisible
            ? 'translate-y-0 opacity-100 pointer-events-auto'
            : '-translate-y-full opacity-0 pointer-events-none'
        }`}
      >
        {/* Ritorno alla Home (Globo 3D puro) */}
        <button
          type="button"
          id="btn-brand-home"
          onClick={() => {
            setIsVisible(false);
            clearHideTimer();
            onGoHome();
          }}
          className="flex items-center gap-1.5 text-xs font-semibold text-[#00ff66] hover:text-white bg-transparent border-0 p-1 min-h-[40px] whitespace-nowrap shrink-0 cursor-pointer focus:outline-none focus-visible:underline"
          title="Torna alla Home Globo 3D"
        >
          <Globe className="w-4 h-4 shrink-0" />
          <span>Home</span>
        </button>

        <span className="text-zinc-600 text-xs shrink-0" aria-hidden="true">
          ·
        </span>

        {/* Pagina attiva (solo testo, zero pillole) */}
        <span className="text-xs font-semibold text-white whitespace-nowrap shrink-0 max-w-[110px] truncate">
          {currentLabel}
        </span>

        {/* Striscia rotante orizzontale con tutte le sezioni interne */}
        <div
          ref={scrollRef}
          className="flex-1 min-w-0 flex items-center gap-4 overflow-x-auto no-scrollbar py-1"
        >
          {VERTICAL_GLOBE_LEVELS.filter((v) => v.level >= 2).map((lvl) => {
            const active = horizontalIndex === HOME_HORIZONTAL_INDEX && verticalLevel === lvl.level;
            return (
              <button
                key={`v-${lvl.level}`}
                type="button"
                onClick={() => {
                  onSelectVertical(lvl.level);
                  scheduleHide();
                }}
                className={`bg-transparent border-0 border-b p-0 pb-0.5 text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors min-h-[32px] ${
                  active
                    ? 'text-[#00ff66] border-[#00ff66] font-semibold'
                    : 'text-zinc-300 border-transparent hover:text-white'
                }`}
              >
                {lvl.shortLabel}
              </button>
            );
          })}

          {HORIZONTAL_PAGES.filter((p) => p.index !== HOME_HORIZONTAL_INDEX).map((page) => {
            const active = horizontalIndex === page.index;
            return (
              <button
                key={`h-${page.index}`}
                type="button"
                onClick={() => {
                  onSelectHorizontal(page.index);
                  scheduleHide();
                }}
                className={`bg-transparent border-0 border-b p-0 pb-0.5 text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors min-h-[32px] ${
                  active
                    ? 'text-[#00ff66] border-[#00ff66] font-semibold'
                    : 'text-zinc-300 border-transparent hover:text-white'
                }`}
              >
                {page.shortLabel}
              </button>
            );
          })}
        </div>

        {/* Azioni rapide compatte: Paese + Pubblica + Chiudi */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            id="btn-open-country-selector"
            onClick={() => {
              setIsVisible(false);
              onOpenCountrySelector();
            }}
            className="flex items-center gap-1 bg-transparent border-0 p-1 min-h-[40px] text-xs text-zinc-200 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
            title="Scegli Stato"
          >
            <span>{selectedCountry?.flag || '🌍'}</span>
            <span className="hidden sm:inline">{countryCode}</span>
            <ChevronDown className="w-3 h-3 text-zinc-400" />
          </button>

          <button
            type="button"
            id="btn-create-listing"
            onClick={() => {
              setIsVisible(false);
              onOpenCreate();
            }}
            className="flex items-center gap-1 bg-transparent border-0 p-1 min-h-[40px] text-xs font-semibold text-[#00ff66] hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
            title="Pubblica"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Pubblica</span>
          </button>

          <button
            type="button"
            aria-label="Nascondi barra"
            onClick={() => {
              clearHideTimer();
              setIsVisible(false);
            }}
            className="flex items-center justify-center bg-transparent border-0 p-1 min-w-[32px] min-h-[40px] text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </nav>
    </>
  );
}
