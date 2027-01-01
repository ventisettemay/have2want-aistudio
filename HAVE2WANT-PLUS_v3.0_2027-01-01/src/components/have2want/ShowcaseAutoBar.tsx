import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

export interface ShowcaseAutoBarItem {
  id: string;
  domId?: string;
  label: string;
  ariaLabel?: string;
  imageSrc?: string;
  imageAlt?: string;
  icon?: React.ReactNode;
  active?: boolean;
  accent?: 'emerald' | 'sky' | 'amber' | 'rose' | 'lime' | 'slate';
  onSelect: () => void;
}

interface ShowcaseAutoBarProps {
  items: ShowcaseAutoBarItem[];
  visible: boolean;
  onReveal: () => void;
  onHide?: () => void;
  ariaLabel?: string;
  autoRotate?: boolean;
  autoRotateIntervalMs?: number;
  accentTheme?: 'emerald' | 'sky' | 'amber' | 'rose' | 'lime' | 'slate';
}

const ACTIVE_TEXT_STYLE: Record<NonNullable<ShowcaseAutoBarItem['accent']>, string> = {
  emerald: 'text-emerald-300',
  sky: 'text-sky-300',
  amber: 'text-amber-300',
  rose: 'text-rose-300',
  lime: 'text-lime-300',
  slate: 'text-white',
};

const ACTIVE_LINE_STYLE: Record<NonNullable<ShowcaseAutoBarItem['accent']>, string> = {
  emerald: 'bg-emerald-400',
  sky: 'bg-sky-400',
  amber: 'bg-amber-400',
  rose: 'bg-rose-400',
  lime: 'bg-lime-400',
  slate: 'bg-white',
};

const BORDER_LINE_STYLE: Record<NonNullable<ShowcaseAutoBarProps['accentTheme']>, string> = {
  emerald: 'from-emerald-400/70 via-cyan-400/30 to-transparent',
  sky: 'from-sky-400/70 via-cyan-300/30 to-transparent',
  amber: 'from-amber-400/85 via-orange-400/30 to-transparent',
  rose: 'from-rose-500/85 via-pink-400/30 to-transparent',
  lime: 'from-lime-400/85 via-emerald-400/30 to-transparent',
  slate: 'from-white/50 via-white/20 to-transparent',
};

const REVEAL_TEXT_STYLE: Record<NonNullable<ShowcaseAutoBarProps['accentTheme']>, string> = {
  emerald: 'text-emerald-200 hover:text-white',
  sky: 'text-sky-200 hover:text-white',
  amber: 'text-amber-200 hover:text-white',
  rose: 'text-rose-200 hover:text-white',
  lime: 'text-lime-200 hover:text-white',
  slate: 'text-slate-100 hover:text-white',
};

/**
 * Barra unica a scomparsa, leggibile, senza bottoni incorniciati (solo immagini/icone e testo),
 * con rotazione orizzontale continua fluida e scorrimento libero col dito.
 */
export default function ShowcaseAutoBar({
  items,
  visible,
  onReveal,
  onHide,
  ariaLabel = 'Comandi sezione',
  autoRotate = true,
  autoRotateIntervalMs = 3400,
  accentTheme = 'slate',
}: ShowcaseAutoBarProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const primaryTrackRef = useRef<HTMLDivElement | null>(null);
  const scrollFloatRef = useRef(0);
  const resumeTimerRef = useRef<number | null>(null);
  const [isInteracting, setIsInteracting] = useState(false);

  const scheduleResume = () => {
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
    resumeTimerRef.current = window.setTimeout(() => {
      const container = scrollerRef.current;
      if (container) {
        scrollFloatRef.current = container.scrollLeft;
      }
      setIsInteracting(false);
    }, 1100);
  };

  const pauseInteraction = () => {
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
    setIsInteracting(true);
  };

  useEffect(() => {
    return () => {
      if (resumeTimerRef.current !== null) {
        window.clearTimeout(resumeTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!visible || !autoRotate || isInteracting || items.length < 4) {
      return;
    }
    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      return;
    }
    const prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const container = scrollerRef.current;
    if (!container) return;
    scrollFloatRef.current = container.scrollLeft;

    let rafId = 0;
    let fallbackIntervalId = 0;
    let lastTime = performance.now();
    // Velocità morbida e sempre leggibile (circa 26-30 px/sec)
    const speedPxPerSec = Math.max(20, Math.min(34, 96000 / Math.max(2400, autoRotateIntervalMs)));

    const advance = (now: number) => {
      const elapsedSec = (now - lastTime) / 1000;
      if (elapsedSec <= 0.004) return;
      const dt = Math.min(0.45, elapsedSec);
      lastTime = now;

      const el = scrollerRef.current;
      const primary = primaryTrackRef.current;
      if (el && primary) {
        const loopWidth = primary.offsetWidth;
        const maxScroll = el.scrollWidth - el.clientWidth;
        if (loopWidth > 16 && maxScroll > 4) {
          // Rispetta eventuali spostamenti manuali (touch/wheel) rilevati sullo scroller
          if (Math.abs(el.scrollLeft - scrollFloatRef.current) > 3) {
            scrollFloatRef.current = el.scrollLeft;
          }
          scrollFloatRef.current += speedPxPerSec * dt;
          if (scrollFloatRef.current >= loopWidth) {
            scrollFloatRef.current -= loopWidth;
          }
          if (scrollFloatRef.current > maxScroll) {
            scrollFloatRef.current = scrollFloatRef.current % loopWidth;
          }
          el.scrollLeft = scrollFloatRef.current;
        }
      }
    };

    const step = (now: number) => {
      advance(now);
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    // Rete di sicurezza se rAF rallenta durante caricamenti grafici o WebGL
    fallbackIntervalId = window.setInterval(() => {
      const now = performance.now();
      if (now - lastTime >= 75) {
        advance(now);
      }
    }, 80);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearInterval(fallbackIntervalId);
    };
  }, [visible, autoRotate, isInteracting, items.length, autoRotateIntervalMs]);

  if (!visible) {
    return (
      <div
        className="relative z-20 shrink-0 w-full flex justify-center bg-[#0b1019]/92 border-b border-white/10"
        data-no-swipe="true"
      >
        <button
          type="button"
          onClick={onReveal}
          aria-label={`Apri ${ariaLabel}`}
          aria-expanded={false}
          className={`w-full inline-flex items-center justify-center gap-2 min-h-[38px] px-4 bg-transparent border-0 text-[13px] font-semibold cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-300/70 ${REVEAL_TEXT_STYLE[accentTheme]}`}
        >
          <span className="whitespace-nowrap truncate">{ariaLabel}</span>
          <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
        </button>
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r ${BORDER_LINE_STYLE[accentTheme]}`}
        />
      </div>
    );
  }

  const renderTrackItem = (item: ShowcaseAutoBarItem, isClone: boolean, cloneIdx: number) => {
    const tone = item.accent || accentTheme || 'emerald';
    return (
      <button
        key={isClone ? `${item.id}_clone_${cloneIdx}` : item.id}
        id={isClone ? undefined : item.domId}
        type="button"
        tabIndex={isClone ? -1 : undefined}
        aria-hidden={isClone ? true : undefined}
        data-no-swipe="true"
        aria-label={isClone ? undefined : item.ariaLabel}
        aria-pressed={!isClone && item.active ? true : undefined}
        onClick={item.onSelect}
        className="group relative shrink-0 min-h-[44px] px-1.5 py-1.5 bg-transparent border-0 inline-flex items-center gap-2 cursor-pointer transition-opacity duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-300/70"
      >
        {item.imageSrc ? (
          <img
            src={item.imageSrc}
            alt={isClone ? '' : item.imageAlt || item.label}
            referrerPolicy="no-referrer"
            className={`w-8 h-8 rounded-lg object-cover shrink-0 transition-transform duration-200 ${
              item.active ? 'scale-105 ring-1 ring-white/85' : 'opacity-90 group-hover:opacity-100'
            }`}
          />
        ) : item.icon ? (
          <span
            className={`shrink-0 flex items-center justify-center transition-colors ${
              item.active ? ACTIVE_TEXT_STYLE[tone] : 'text-zinc-300 group-hover:text-white'
            }`}
            aria-hidden="true"
          >
            {item.icon}
          </span>
        ) : null}

        <span
          className={`text-[13px] sm:text-sm leading-none whitespace-nowrap transition-colors ${
            item.active
              ? `font-extrabold ${ACTIVE_TEXT_STYLE[tone]}`
              : 'font-semibold text-zinc-200 group-hover:text-white'
          }`}
        >
          {item.label}
        </span>

        {item.active && (
          <span
            aria-hidden="true"
            className={`absolute left-1.5 right-1.5 bottom-0.5 h-[2px] rounded-full ${ACTIVE_LINE_STYLE[tone]}`}
          />
        )}
      </button>
    );
  };

  const shouldCloneLoop = false;
  const cloneIndices: number[] = [];

  return (
    <nav
      aria-label={ariaLabel}
      data-no-swipe="true"
      onMouseEnter={pauseInteraction}
      onMouseLeave={scheduleResume}
      onTouchStart={pauseInteraction}
      onTouchEnd={scheduleResume}
      onTouchCancel={scheduleResume}
      onFocusCapture={pauseInteraction}
      onBlurCapture={scheduleResume}
      className="relative z-20 shrink-0 w-full bg-[#0b1019]/92 backdrop-blur-xl border-b border-white/10"
    >
      <div className="w-full flex items-center gap-1 px-2.5 sm:px-3 py-1 min-h-[48px]">
        <div
          ref={scrollerRef}
          data-no-swipe="true"
          className="flex-1 min-w-0 flex items-center overflow-x-auto no-scrollbar touch-pan-x select-none"
        >
          <div
            ref={primaryTrackRef}
            className={`flex items-center shrink-0 ${
              items.length <= 3 ? 'w-full justify-center gap-5 sm:gap-7' : 'gap-3.5 sm:gap-4 pr-3'
            }`}
          >
            {items.map((item) => renderTrackItem(item, false, 0))}
          </div>

          {shouldCloneLoop &&
            cloneIndices.map((copyIdx) => (
              <div
                key={`loop_copy_${copyIdx}`}
                aria-hidden="true"
                className="flex items-center shrink-0 gap-4 pr-4"
              >
                {items.map((item) => renderTrackItem(item, true, copyIdx))}
              </div>
            ))}
        </div>

        {onHide && (
          <button
            type="button"
            onClick={onHide}
            aria-label={`Nascondi ${ariaLabel}`}
            title={`Nascondi ${ariaLabel}`}
            aria-expanded={true}
            className="shrink-0 min-h-[44px] px-2 bg-transparent border-0 text-zinc-400 hover:text-white inline-flex items-center justify-center cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-300/70"
          >
            <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
          </button>
        )}
      </div>
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r ${BORDER_LINE_STYLE[accentTheme]}`}
      />
    </nav>
  );
}
