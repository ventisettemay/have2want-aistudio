import React, { useState, useEffect, useRef } from 'react';
import { ExternalLink, ChevronLeft, ChevronRight } from 'lucide-react';
import { fetchExternal, ExternalListing } from '@/lib/externalMarketplaces';

export function ExternalListings({
  country,
  query,
}: {
  country: string;
  query: string;
}) {
  const [list, setList] = useState<ExternalListing[]>([]);
  const carouselRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!query.trim() || country === 'ALL') {
      setList([]);
      return;
    }
    setList(fetchExternal(country, query));
  }, [country, query]);

  if (list.length === 0 || country === 'ALL') return null;

  const rotate = (dir: -1 | 1) => {
    carouselRef.current?.scrollBy({ left: dir * 240, behavior: 'smooth' });
  };

  return (
    <div className="external-listings-section mt-3 pt-2 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
          Esterni · {country}
        </h4>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => rotate(-1)}
            aria-label="Precedenti"
            className="p-1.5 rounded-lg bg-zinc-900 text-zinc-300 hover:text-[#00ff66] cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => rotate(1)}
            aria-label="Successivi"
            className="p-1.5 rounded-lg bg-zinc-900 text-zinc-300 hover:text-[#00ff66] cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Carosello compatto senza testi ingombranti sotto le foto */}
      <div
        ref={carouselRef}
        data-no-swipe="true"
        className="flex gap-2.5 overflow-x-auto snap-x snap-mandatory pb-1 no-scrollbar"
      >
        {list.map((l) => (
          <a
            key={l.id}
            href={l.url}
            target="_blank"
            rel="noopener noreferrer"
            className="w-44 shrink-0 snap-start rounded-xl bg-zinc-900/90 border border-zinc-800 hover:border-[#00ff66]/60 overflow-hidden flex flex-col justify-between transition-colors"
          >
            <div className="h-24 w-full bg-zinc-950 flex flex-col items-center justify-center p-2 relative">
              <span className="text-2xl">{l.flag || '🌐'}</span>
              <span className="text-[10px] font-bold text-zinc-400 mt-1 truncate max-w-full">
                {l.marketplace}
              </span>
            </div>
            <div className="p-2 flex items-center justify-between gap-1.5 bg-zinc-900">
              <span className="text-[11px] font-bold text-white line-clamp-1">{l.title}</span>
              <ExternalLink className="w-3 h-3 text-[#00ff66] shrink-0" />
            </div>
          </a>
        ))}
      </div>
    </div>
  );
}
