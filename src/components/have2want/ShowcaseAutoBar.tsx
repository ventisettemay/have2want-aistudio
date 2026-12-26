import React, { useEffect, useRef } from 'react';

export interface ShowcaseAutoBarItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  active?: boolean;
  accent?: 'emerald' | 'sky' | 'amber' | 'rose' | 'slate';
  onSelect: () => void;
}

interface ShowcaseAutoBarProps {
  items: ShowcaseAutoBarItem[];
  visible: boolean;
  onReveal: () => void;
  ariaLabel?: string;
}

const ACTIVE_CLASS: Record<NonNullable<ShowcaseAutoBarItem['accent']>, string> = {
  emerald: 'text-emerald-100 bg-emerald-400/22 border-emerald-300/50 shadow-sm',
  sky: 'text-sky-100 bg-sky-400/22 border-sky-300/50 shadow-sm',
  amber: 'text-amber-100 bg-amber-400/22 border-amber-300/50 shadow-sm',
  rose: 'text-rose-100 bg-rose-400/25 border-rose-300/50 shadow-sm',
  slate: 'text-white bg-white/18 border-white/35 shadow-sm',
};

export default function ShowcaseAutoBar({
  items,
  visible,
  onReveal,
  ariaLabel = 'Azioni vetrina',
}: ShowcaseAutoBarProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const pausedUntilRef = useRef<number>(0);
  const isInteractingRef = useRef<boolean>(false);

  const pauseAuto = (durationMs = 2600) => {
    pausedUntilRef.current = Date.now() + durationMs;
  };

  useEffect(() => {
    if (!visible || items.length === 0) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    let rafId = 0;
    let lastTs = 0;

    const step = (ts: number) => {
      const el = trackRef.current;
      if (el) {
        const dt = lastTs ? Math.min(ts - lastTs, 64) : 16;
        lastTs = ts;
        const halfWidth = el.scrollWidth / 2;
        if (
          halfWidth > el.clientWidth + 4 &&
          !isInteractingRef.current &&
          Date.now() > pausedUntilRef.current
        ) {
          el.scrollLeft += (dt * 26) / 1000;
          if (el.scrollLeft >= halfWidth) {
            el.scrollLeft -= halfWidth;
          }
        }
      }
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [visible, items.length]);

  const handleScroll = () => {
    const el = trackRef.current;
    if (!el) return;
    const halfWidth = el.scrollWidth / 2;
    if (halfWidth <= el.clientWidth + 4) return;
    if (el.scrollLeft >= halfWidth) {
      el.scrollLeft -= halfWidth;
    } else if (el.scrollLeft < 0) {
      el.scrollLeft += halfWidth;
    }
  };

  const renderSequence = (copyKey: string, isDuplicate: boolean) =>
    items.map((item) => {
      const tone = item.accent || 'emerald';
      return (
        <button
          key={`${copyKey}_${item.id}`}
          type="button"
          data-no-swipe="true"
          tabIndex={isDuplicate ? -1 : 0}
          aria-hidden={isDuplicate ? true : undefined}
          onClick={() => {
            pauseAuto(2200);
            item.onSelect();
          }}
          className={`inline-flex items-center gap-2 min-h-[38px] px-3.5 py-2 rounded-xl border text-[13px] sm:text-sm font-semibold tracking-[0.01em] whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/70 ${
            item.active
              ? ACTIVE_CLASS[tone]
              : 'bg-white/[0.04] border-white/10 text-slate-100 hover:text-white hover:bg-white/[0.12]'
          }`}
        >
          {item.icon}
          <span>{item.label}</span>
        </button>
      );
    });

  return (
    <>
      {!visible && (
        <button
          type="button"
          onClick={onReveal}
          aria-label="Mostra barra vetrina"
          className="absolute top-0 left-0 right-0 h-7 z-30 bg-transparent border-0 flex items-center justify-center cursor-pointer group focus-visible:outline-none"
        >
          <span className="w-12 h-1.5 rounded-full bg-white/45 group-hover:bg-white/75 shadow-sm transition-colors duration-150" />
        </button>
      )}
      <nav
        aria-label={ariaLabel}
        aria-hidden={!visible}
        data-no-swipe="true"
        className={`relative z-20 shrink-0 bg-[#161C27]/95 backdrop-blur-xl border-b border-white/15 transition-[max-height,transform,opacity] duration-250 ease-out overflow-hidden ${
          visible
            ? 'max-h-14 h-13 translate-y-0 opacity-100 pointer-events-auto'
            : 'max-h-0 h-0 -translate-y-2 opacity-0 pointer-events-none border-b-0'
        }`}
      >
        <div
          ref={trackRef}
          data-no-swipe="true"
          onScroll={handleScroll}
          onPointerDown={() => {
            isInteractingRef.current = true;
            pauseAuto(3200);
          }}
          onPointerUp={() => {
            isInteractingRef.current = false;
            pauseAuto(2800);
          }}
          onPointerCancel={() => {
            isInteractingRef.current = false;
            pauseAuto(2400);
          }}
          onTouchStart={() => {
            isInteractingRef.current = true;
            pauseAuto(3200);
          }}
          onTouchEnd={() => {
            isInteractingRef.current = false;
            pauseAuto(2800);
          }}
          onMouseEnter={() => {
            isInteractingRef.current = true;
          }}
          onMouseLeave={() => {
            isInteractingRef.current = false;
            pauseAuto(1400);
          }}
          onWheel={() => pauseAuto(2600)}
          className="h-full w-full flex items-center gap-1.5 px-3 overflow-x-auto no-scrollbar touch-pan-x select-none"
        >
          <div className="flex items-center gap-1.5 pr-4 shrink-0">
            {renderSequence('a', false)}
          </div>
          <div className="flex items-center gap-1.5 pr-4 shrink-0" aria-hidden="true">
            {renderSequence('b', true)}
          </div>
        </div>
      </nav>
    </>
  );
}
