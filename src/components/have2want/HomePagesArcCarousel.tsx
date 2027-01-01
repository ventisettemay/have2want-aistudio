import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  HOME_HORIZONTAL_INDEX,
  HORIZONTAL_PAGES,
  type VerticalGlobeLevel,
} from '@/lib/invertedTNavigation';
import soccorsoImg from '@/assets/images/soccorso_emergenza_unica_1798653117784.jpg';
import profiloImg from '@/assets/images/card_ricariche_digital_1798276947329.jpg';
import pubblicitaImg from '@/assets/images/nuovo_tech_device_1798276945895.jpg';
import vetrinaImg from '@/assets/images/usato_casa_arredo_1798276945411.jpg';
import defianceImg from '@/assets/images/usato_moda_accessori_1798276945904.jpg';
import chatImg from '@/assets/images/soccorso_antiviolenza_ascolto_1798653117755.jpg';
import marketplaceImg from '@/assets/images/nuovo_attrezzi_mobilita_1798276947989.jpg';
import km0Img from '@/assets/images/km0_promo_basket_1798238317152.jpg';
import prodottiMondoImg from '@/assets/images/mondo_promo_box_1798276255705.jpg';
import marketEsterniImg from '@/assets/images/mondo_oli_formaggi_1798276255677.jpg';
import trackTrickImg from '@/assets/images/usato_tech_vintage_1798276945995.jpg';
import actionFlowImg from '@/assets/images/km0_frutta_stagione_1798238316647.jpg';
import geopoliticoImg from '@/assets/images/geopolitico_world_borders_1798806038434.jpg';
import mappa3dImg from '@/assets/images/soccorso_polizia_ordine_1798653118490.jpg';
import meteoLiveImg from '@/assets/images/meteo_live_radar_clouds_1798806037438.jpg';

const PAGE_PREVIEW_IMAGES: Record<string, string> = {
  soccorso: soccorsoImg,
  profilo: profiloImg,
  pubblicita: pubblicitaImg,
  vetrina_pin: vetrinaImg,
  defiance: defianceImg,
  chat: chatImg,
  marketplace: marketplaceImg,
  km0: km0Img,
  prodotti_mondo: prodottiMondoImg,
  market_esterni: marketEsterniImg,
  tracktrick: trackTrickImg,
  actionflow: actionFlowImg,
  geopolitico: geopoliticoImg,
  mappa_3d: mappa3dImg,
  meteo_live: meteoLiveImg,
};

interface ArcItem {
  id: string;
  label: string;
  accentColor: string;
  imageSrc: string;
  kind: 'horizontal' | 'vertical';
  targetIndex: number;
}

interface HomePagesArcCarouselProps {
  onSelectPage: (pageIndex: number) => void;
  onSelectVerticalLevel?: (level: VerticalGlobeLevel) => void;
  activeVerticalLevel?: VerticalGlobeLevel;
}

export default function HomePagesArcCarousel({
  onSelectPage,
  onSelectVerticalLevel,
  activeVerticalLevel = 0,
}: HomePagesArcCarouselProps) {
  const items = useMemo<ArcItem[]>(() => {
    const horizontalItems: ArcItem[] = HORIZONTAL_PAGES.filter(
      (p) => p.index !== HOME_HORIZONTAL_INDEX
    ).map((p) => ({
      id: p.id,
      label: p.label,
      accentColor: p.accentColor,
      imageSrc: PAGE_PREVIEW_IMAGES[p.id] || km0Img,
      kind: 'horizontal' as const,
      targetIndex: p.index,
    }));

    const globeLevelItems: ArcItem[] = [
      {
        id: 'geopolitico',
        label: 'Geopolitico',
        accentColor: '#38bdf8',
        imageSrc: PAGE_PREVIEW_IMAGES.geopolitico,
        kind: 'vertical',
        targetIndex: 1,
      },
      {
        id: 'mappa_3d',
        label: 'Mappa 3D',
        accentColor: '#f59e0b',
        imageSrc: PAGE_PREVIEW_IMAGES.mappa_3d,
        kind: 'vertical',
        targetIndex: 2,
      },
      {
        id: 'meteo_live',
        label: 'Meteo Live',
        accentColor: '#0ea5e9',
        imageSrc: PAGE_PREVIEW_IMAGES.meteo_live,
        kind: 'vertical',
        targetIndex: 3,
      },
    ];

    // Tutte e 15 le schede fotografiche: 6 pagine sx + Geopolitico/Mappa 3D/Meteo Live + 6 pagine dx
    const leftHalf = horizontalItems.slice(0, 6);
    const rightHalf = horizontalItems.slice(6);
    return [...leftHalf, ...globeLevelItems, ...rightHalf];
  }, []);

  const initialCenterIdx = 7; // Mappa 3D al centro tra Geopolitico e Meteo Live
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [centeredIdx, setCenteredIdx] = useState<number>(initialCenterIdx);
  const [offsets, setOffsets] = useState<number[]>(() => items.map((_, i) => i - initialCenterIdx));

  const recomputeArc = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const rect = scroller.getBoundingClientRect();
    if (rect.width <= 0) return;
    const centerX = rect.left + rect.width / 2;
    const step = 145; // 135px card width + 10px gap

    let bestIdx = 0;
    let bestAbs = Number.POSITIVE_INFINITY;
    const nextOffsets: number[] = [];

    cardRefs.current.forEach((btn, idx) => {
      if (!btn) {
        nextOffsets.push(idx - centeredIdx);
        return;
      }
      const bRect = btn.getBoundingClientRect();
      const bCenter = bRect.left + bRect.width / 2;
      const normalized = (bCenter - centerX) / step;
      nextOffsets.push(normalized);
      const abs = Math.abs(normalized);
      if (abs < bestAbs) {
        bestAbs = abs;
        bestIdx = idx;
      }
    });

    setOffsets(nextOffsets);
    setCenteredIdx(bestIdx);
  }, [centeredIdx]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const targetBtn = cardRefs.current[initialCenterIdx];
    if (targetBtn) {
      const targetLeft =
        targetBtn.offsetLeft - scroller.clientWidth / 2 + targetBtn.offsetWidth / 2;
      scroller.scrollTo({ left: Math.max(0, targetLeft), behavior: 'auto' });
    }
    const id = requestAnimationFrame(() => recomputeArc());
    window.addEventListener('resize', recomputeArc);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('resize', recomputeArc);
    };
  }, []);

  const handleScroll = () => {
    requestAnimationFrame(() => recomputeArc());
  };

  const handleActivate = (item: ArcItem) => {
    if (item.kind === 'vertical') {
      const nextLevel =
        item.targetIndex === activeVerticalLevel ? 0 : (item.targetIndex as VerticalGlobeLevel);
      onSelectVerticalLevel?.(nextLevel);
      return;
    }
    onSelectPage(item.targetIndex);
  };

  return (
    <div
      id="home-pages-arc-carousel"
      data-no-swipe="true"
      className="absolute bottom-2 left-0 right-0 z-30 pointer-events-none select-none"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <div className="relative mx-auto w-full max-w-6xl pointer-events-auto">
        <div
          ref={scrollerRef}
          onScroll={handleScroll}
          className="flex items-end gap-2.5 overflow-x-auto snap-x snap-mandatory touch-pan-x scrollbar-none px-[calc(50%-67.5px)] pt-3 pb-2"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {items.map((item, idx) => {
            const norm = offsets[idx] ?? idx - centeredIdx;
            const absDist = Math.min(3.2, Math.abs(norm));
            const isCenter = idx === centeredIdx;
            const isActiveVertical =
              item.kind === 'vertical' && item.targetIndex === activeVerticalLevel;
            const scale = isCenter ? 1.0 : Math.max(0.78, 0.94 - absDist * 0.08);
            const arcDropY = Math.min(18, absDist * absDist * 3.2);
            const opacity = isCenter || isActiveVertical ? 1 : Math.max(0.72, 0.96 - absDist * 0.1);

            return (
              <button
                key={item.id}
                ref={(el) => {
                  cardRefs.current[idx] = el;
                }}
                type="button"
                id={`home-arc-card-${item.id}`}
                onClick={() => handleActivate(item)}
                className="relative shrink-0 snap-center w-[135px] h-[170px] rounded-2xl overflow-hidden cursor-pointer border-2 bg-zinc-950 p-0 text-left focus:outline-none"
                style={{
                  transform: `translateY(${arcDropY.toFixed(1)}px) scale(${scale.toFixed(3)})`,
                  opacity: Number(opacity.toFixed(2)),
                  borderColor:
                    isActiveVertical || isCenter ? item.accentColor : 'rgba(255,255,255,0.26)',
                  boxShadow:
                    isActiveVertical || isCenter
                      ? `0 12px 26px -8px rgba(0,0,0,0.9), 0 0 12px -2px ${item.accentColor}66`
                      : '0 8px 18px -8px rgba(0,0,0,0.8)',
                  transition: 'transform 160ms ease-out, opacity 160ms ease-out, border-color 160ms ease-out',
                  transformOrigin: 'bottom center',
                }}
                aria-label={`Apri ${item.label}`}
                title={`Apri ${item.label}`}
              >
                <img
                  src={item.imageSrc}
                  alt={item.label}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover"
                  loading="eager"
                  decoding="async"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/45 to-transparent" />
                <div className="absolute bottom-0 left-0 right-0 px-2.5 py-2.5">
                  <span
                    className="block w-6 h-0.5 rounded-full mb-1.5"
                    style={{ backgroundColor: item.accentColor }}
                    aria-hidden="true"
                  />
                  <span className="block text-[13px] font-black text-white leading-[1.15] whitespace-normal break-words drop-shadow">
                    {item.label}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
