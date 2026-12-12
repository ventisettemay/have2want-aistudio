import React, { useState, useEffect } from 'react';
import { ExternalLink, ChevronDown, ChevronUp } from 'lucide-react';
import { fetchExternal, ExternalListing } from '@/lib/externalMarketplaces';

function buildDeterministicExternalCodes(item: ExternalListing) {
  const clean = item.id.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8) || 'EXT001';
  const hashNum = Array.from(item.id).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return {
    sku: `SKU-${item.country || 'GLB'}-${clean}`,
    ean: `80${String(10000000000 + (hashNum % 89999999999)).slice(0, 11)}`,
    partNumber: `PN-${clean.slice(0, 4)}-${String(hashNum % 999).padStart(3, '0')}`,
  };
}

export function ExternalListings({
  country,
  query,
}: {
  country: string;
  query: string;
}) {
  const [list, setList] = useState<ExternalListing[]>([]);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!query.trim() || country === 'ALL') {
      setList([]);
      return;
    }
    const res = fetchExternal(country, query);
    setList(res);
  }, [country, query]);

  if (list.length === 0 || country === 'ALL') return null;

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="external-listings-section mt-4 pt-3">
      <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
          Marketplace Esterni · {country}
        </h4>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] bg-emerald-950/70 text-[#00ff66] px-2 py-0.5 rounded font-bold">
            Solo Pi Coin (π · Zero Fiat/PayPal)
          </span>
          <span className="text-[10px] bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded">
            Esterno
          </span>
        </div>
      </div>

      {/* Griglia 2 card per linea, zero cornici */}
      <div className="grid grid-cols-2 gap-3">
        {list.map((l) => {
          const isExpanded = Boolean(expandedIds[l.id]);
          const codes = buildDeterministicExternalCodes(l);

          return (
            <div
              key={l.id}
              className="rounded-xl bg-slate-900/70 border-0 overflow-hidden flex flex-col justify-between text-left"
            >
              {/* Foto / anteprima tappabile per espandere specifiche e SKU/EAN/Part Number */}
              <button
                type="button"
                onClick={() => toggleExpand(l.id)}
                className="relative w-full h-24 bg-gradient-to-br from-slate-800 via-slate-900 to-emerald-950/50 flex flex-col items-center justify-center p-2 cursor-pointer border-0 text-center group"
                title="Tocca per vedere specifiche e codici SKU/EAN/Part Number"
              >
                <span className="text-2xl mb-1">{l.flag || '🌐'}</span>
                <span className="text-[10px] font-mono text-slate-300 truncate max-w-full">
                  {l.marketplace}
                </span>
                <span className="absolute bottom-1.5 right-1.5 text-[9px] font-bold text-[#00ff66] flex items-center gap-0.5 bg-black/70 px-1.5 py-0.5 rounded">
                  {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  <span>Dettagli</span>
                </span>
              </button>

              <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-white line-clamp-1">{l.title}</div>
                  <div className="flex items-center justify-between gap-1 mt-1 text-[10px]">
                    <span className="font-mono font-black text-[#00ff66]">Stima in π</span>
                    <span className="text-slate-400">Esterno</span>
                  </div>
                  <div className="text-[10px] text-slate-400 truncate mt-0.5">
                    Canale: {l.marketplace}
                  </div>
                </div>

                <a
                  href={l.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-1.5 px-2 rounded-lg bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-[11px] flex items-center justify-center gap-1 transition-colors"
                >
                  <span>Apri</span>
                  <ExternalLink className="w-3 h-3" />
                </a>

                {isExpanded && (
                  <div className="pt-2 space-y-1 text-[10px] text-slate-300 bg-black/40 rounded-lg p-2">
                    <div className="text-slate-200 font-semibold">{l.price}</div>
                    <div className="font-mono text-emerald-300">SKU: {codes.sku}</div>
                    <div className="font-mono text-zinc-400">EAN: {codes.ean}</div>
                    <div className="font-mono text-zinc-400">Part: {codes.partNumber}</div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
