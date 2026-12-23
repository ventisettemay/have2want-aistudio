import React, { useState, useEffect, useRef } from 'react';
import { ExternalLink, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { fetchExternal, ExternalListing } from '@/lib/externalMarketplaces';
import { toSafeExternalUrl } from '@/lib/urlSafety';
import { pickPhoto } from '@/lib/categoryPhotos';

const EXTERNAL_LISTING_PHOTOS = [
  'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?w=600&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1472851294608-062f824d29cc?w=600&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1607082348824-0a96f2a4b9da?w=600&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1563013544-824ae1b704d3?w=600&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=600&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1586880244406-556ebe35f282?w=600&auto=format&fit=crop&q=80',
];

export function ExternalListings({
  country,
  query,
}: {
  country: string;
  query: string;
}) {
  const [list, setList] = useState<ExternalListing[]>([]);
  const [pendingExternalTarget, setPendingExternalTarget] = useState<{
    url: string;
    storeName: string;
  } | null>(null);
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
            className="p-1.5 bg-transparent border-0 text-zinc-300 hover:text-[#00ff66] cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => rotate(1)}
            aria-label="Successivi"
            className="p-1.5 bg-transparent border-0 text-zinc-300 hover:text-[#00ff66] cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Layout fotografico senza cornici: solo immagine pura sopra e testo + spiegazione sotto */}
      <div
        ref={carouselRef}
        data-no-swipe="true"
        className="flex gap-3 overflow-x-auto snap-x snap-mandatory pb-2 no-scrollbar"
      >
        {list.map((l, idx) => {
          const safeListingUrl = toSafeExternalUrl(l.url);
          return (
          <a
            key={l.id}
            href={safeListingUrl ?? undefined}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              e.preventDefault();
              if (!safeListingUrl) return;
              setPendingExternalTarget({
                url: safeListingUrl,
                storeName: l.marketplace || 'Marketplace esterno',
              });
            }}
            className="w-52 shrink-0 snap-start bg-zinc-900/60 hover:bg-zinc-900 border-0 overflow-hidden flex flex-col justify-between transition-colors"
          >
            <div className="h-32 w-full bg-zinc-900 overflow-hidden">
              <img
                src={pickPhoto(l.id)}
                alt={l.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
                loading="lazy"
              />
            </div>
            <div className="p-2.5 space-y-1">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs font-black text-white line-clamp-1">{l.title}</span>
                <ExternalLink className="w-3.5 h-3.5 text-[#00ff66] shrink-0" />
              </div>
              <div className="text-[11px] font-semibold text-zinc-300 truncate">
                {l.flag || '🌐'} {l.marketplace}
              </div>
              <p className="text-[10px] text-zinc-400 leading-snug line-clamp-2">
                Ricerca diretta su {l.marketplace} per &ldquo;{query.trim()}&rdquo; ({country}). Conferma prima di uscire dall&apos;app.
              </p>
            </div>
          </a>
          );
        })}
      </div>

      {pendingExternalTarget && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="external-listings-confirm-title"
        >
          <div className="w-full max-w-md bg-zinc-950 border-0 p-5 text-white space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 flex items-center justify-center shrink-0">
                  <ExternalLink className="w-4 h-4" />
                </div>
                <div>
                  <h3 id="external-listings-confirm-title" className="text-sm font-black text-white">
                    Stai uscendo da HAVE2WANT PLUS
                  </h3>
                  <p className="text-[11px] text-amber-300 font-semibold">
                    Store esterno: {pendingExternalTarget.storeName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingExternalTarget(null)}
                className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
                aria-label="Chiudi conferma"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed">
              Stai per aprire <strong className="text-white">{pendingExternalTarget.storeName}</strong> al di fuori di{' '}
              <strong className="text-white">HAVE2WANT PLUS</strong>. L&apos;eventuale acquisto avviene fuori
              dall&apos;app, direttamente sul sito terzo e alle condizioni del sito terzo.
            </p>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingExternalTarget(null)}
                className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-xs font-bold cursor-pointer"
              >
                Annulla
              </button>
              <a
                href={toSafeExternalUrl(pendingExternalTarget.url) ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setPendingExternalTarget(null)}
                className="px-4 py-2 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] text-black text-xs font-black inline-flex items-center gap-1.5"
              >
                <span>Apri sito esterno</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
