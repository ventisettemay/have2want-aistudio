import React, { useState, useEffect, useRef } from 'react';
import { ExternalLink, ChevronLeft, ChevronRight, X, CreditCard, Layers, Tag } from 'lucide-react';
import { fetchExternal, ExternalListing } from '@/lib/externalMarketplaces';
import {
  fetchPublicAffiliateLinks,
  resolveTrackedAffiliateGo,
  type AffiliateLinkClient,
} from '@/lib/marketplaceClient';
import { toSafeExternalUrl } from '@/lib/urlSafety';

import usatoTechImg from '@/assets/images/usato_tech_vintage_1798276945995.jpg';
import usatoCasaImg from '@/assets/images/usato_casa_arredo_1798276945411.jpg';
import usatoModaImg from '@/assets/images/usato_moda_accessori_1798276945904.jpg';
import nuovoTechImg from '@/assets/images/nuovo_tech_device_1798276945895.jpg';
import nuovoMobilitaImg from '@/assets/images/nuovo_attrezzi_mobilita_1798276947989.jpg';
import cardRicaricheImg from '@/assets/images/card_ricariche_digital_1798276947329.jpg';

export type ExternalCategoryMode = 'ALL' | 'USATO' | 'NUOVO' | 'CARD_RICARICHE';

const EXTERNAL_LISTING_PHOTOS = [
  nuovoTechImg,
  usatoTechImg,
  usatoCasaImg,
  nuovoMobilitaImg,
  usatoModaImg,
  cardRicaricheImg,
];

export function ExternalListings({
  country,
  query,
  mode = 'ALL',
}: {
  country: string;
  query: string;
  mode?: ExternalCategoryMode;
}) {
  const [list, setList] = useState<ExternalListing[]>([]);
  const [curatedLinks, setCuratedLinks] = useState<AffiliateLinkClient[]>([]);
  const [pendingExternalTarget, setPendingExternalTarget] = useState<{
    url: string;
    storeName: string;
  } | null>(null);
  const carouselRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!query.trim() || country === 'ALL') {
      setList([]);
    } else {
      setList(fetchExternal(country, query));
    }
  }, [country, query]);

  useEffect(() => {
    let active = true;
    const categoryParam =
      mode === 'USATO'
        ? 'USATO'
        : mode === 'NUOVO'
          ? 'NUOVO'
          : mode === 'CARD_RICARICHE'
            ? 'CARD_RICARICHE'
            : undefined;
    void fetchPublicAffiliateLinks({
      countryCode: country === 'ALL' ? 'GLOBAL' : country,
      category: categoryParam,
      limit: 12,
    }).then((res) => {
      if (!active) return;
      if (res.ok) {
        setCuratedLinks(res.data.links);
      } else {
        setCuratedLinks([]);
      }
    });
    return () => {
      active = false;
    };
  }, [country, mode]);

  if ((list.length === 0 || country === 'ALL') && curatedLinks.length === 0) return null;

  const rotate = (dir: -1 | 1) => {
    carouselRef.current?.scrollBy({ left: dir * 260, behavior: 'smooth' });
  };

  const isUsato = mode === 'USATO';
  const isNuovo = mode === 'NUOVO';
  const isCard = mode === 'CARD_RICARICHE';

  const headingLabel = isUsato
    ? `Esterni Usato · ${country}`
    : isNuovo
      ? `Esterni Nuovo · ${country}`
      : isCard
        ? `Esterni Card & Ricariche · ${country}`
        : `Esterni · ${country}`;

  const headingColor = isUsato
    ? 'text-amber-300'
    : isNuovo
      ? 'text-cyan-300'
      : isCard
        ? 'text-violet-300'
        : 'text-zinc-400';

  const iconAccent = isUsato
    ? 'text-amber-400'
    : isNuovo
      ? 'text-cyan-300'
      : isCard
        ? 'text-sky-300'
        : 'text-[#00ff66]';

  const openConfirm = (e: React.MouseEvent, l: ExternalListing, safeListingUrl: string | null) => {
    e.preventDefault();
    if (!safeListingUrl) return;
    setPendingExternalTarget({
      url: safeListingUrl,
      storeName: l.marketplace || 'Marketplace esterno',
    });
  };

  const openCuratedAffiliateConfirm = async (e: React.MouseEvent, link: AffiliateLinkClient) => {
    e.preventDefault();
    const goRes = await resolveTrackedAffiliateGo(link.id, country);
    const resolvedUrl = toSafeExternalUrl(goRes.ok ? goRes.data.targetUrl : link.targetUrl);
    if (!resolvedUrl) return;
    setPendingExternalTarget({
      url: resolvedUrl,
      storeName: link.merchantDomain || link.partnerNetwork || 'Store partner esterno',
    });
  };

  return (
    <div className="external-listings-section mt-3 pt-2 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h4 className={`text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 ${headingColor}`}>
          {isUsato && <Tag className="w-3.5 h-3.5" />}
          {isNuovo && <Layers className="w-3.5 h-3.5" />}
          {isCard && <CreditCard className="w-3.5 h-3.5" />}
          <span>{headingLabel}</span>
        </h4>
        {(mode === 'ALL' || isUsato) && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => rotate(-1)}
              aria-label="Precedenti"
              className={`p-1.5 bg-transparent border-0 text-zinc-300 hover:${iconAccent} cursor-pointer`}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => rotate(1)}
              aria-label="Successivi"
              className={`p-1.5 bg-transparent border-0 text-zinc-300 hover:${iconAccent} cursor-pointer`}
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {isUsato ? (
        /* USATO: card orizzontali calde terracotta/ocra */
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
                onClick={(e) => openConfirm(e, l, safeListingUrl)}
                className="w-72 shrink-0 snap-start bg-[#180F0C] hover:bg-[#241510] border border-[#4A3214] overflow-hidden flex flex-row transition-colors"
              >
                <div className="w-24 h-24 shrink-0 bg-[#4A1C17] overflow-hidden">
                  <img
                    src={EXTERNAL_LISTING_PHOTOS[idx % EXTERNAL_LISTING_PHOTOS.length]}
                    alt={l.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                </div>
                <div className="p-2.5 flex-1 min-w-0 flex flex-col justify-between gap-1">
                  <div className="flex items-start justify-between gap-1.5">
                    <span className="text-xs font-black text-amber-50 line-clamp-1">{l.marketplace}</span>
                    <ExternalLink className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  </div>
                  <div className="text-[11px] font-semibold text-amber-200/90 truncate">
                    {l.flag || '🌐'} Affiliazione esterna
                  </div>
                  <p className="text-[10px] text-amber-100/70 leading-snug line-clamp-2">
                    Apri &ldquo;{query.trim()}&rdquo; su {l.marketplace} ({country}).
                  </p>
                </div>
              </a>
            );
          })}
        </div>
      ) : isNuovo ? (
        /* NUOVO: griglia Bento geometrica smeraldo/cobalto */
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {list.map((l, idx) => {
            const safeListingUrl = toSafeExternalUrl(l.url);
            return (
              <a
                key={l.id}
                href={safeListingUrl ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => openConfirm(e, l, safeListingUrl)}
                className={`bg-[#0D1A18] hover:bg-[#112622] border border-[#143622] overflow-hidden flex flex-col justify-between transition-colors ${
                  idx === 0 ? 'sm:col-span-2' : ''
                }`}
              >
                <div className="h-24 w-full bg-[#0F2942] overflow-hidden">
                  <img
                    src={EXTERNAL_LISTING_PHOTOS[idx % EXTERNAL_LISTING_PHOTOS.length]}
                    alt={l.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                </div>
                <div className="p-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-black text-white line-clamp-1">{l.marketplace}</span>
                    <ExternalLink className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                  </div>
                  <div className="text-[10px] font-semibold text-emerald-200/80 truncate">
                    {l.flag || '🌐'} Store esterno · {country}
                  </div>
                </div>
              </a>
            );
          })}
        </div>
      ) : isCard ? (
        /* CARD & RICARICHE: pass digitali indaco/viola */
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {list.map((l) => {
            const safeListingUrl = toSafeExternalUrl(l.url);
            return (
              <a
                key={l.id}
                href={safeListingUrl ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => openConfirm(e, l, safeListingUrl)}
                className="rounded-2xl bg-gradient-to-br from-[#3B0D36] via-[#1E1B4B] to-[#0E0B1A] hover:brightness-110 border border-indigo-500/45 p-4 flex flex-col justify-between gap-3 transition-all"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-violet-300">
                      {l.flag || '🌐'} Partner Card &amp; Ricariche
                    </span>
                    <div className="text-sm font-black text-white truncate">{l.marketplace}</div>
                  </div>
                  <div className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                    <CreditCard className="w-4 h-4 text-sky-300" />
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                  <span className="text-[11px] text-indigo-100/80 truncate">
                    Cerca &ldquo;{query.trim()}&rdquo; ({country})
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                </div>
              </a>
            );
          })}
        </div>
      ) : (
        /* ALL: carosello fotografico pulito originale */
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
                onClick={(e) => openConfirm(e, l, safeListingUrl)}
                className="w-52 shrink-0 snap-start bg-zinc-900/60 hover:bg-zinc-900 border-0 overflow-hidden flex flex-col justify-between transition-colors"
              >
                <div className="h-32 w-full bg-zinc-900 overflow-hidden">
                  <img
                    src={EXTERNAL_LISTING_PHOTOS[idx % EXTERNAL_LISTING_PHOTOS.length]}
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
      )}

      {curatedLinks.length > 0 && (
        <div className="pt-3 border-t border-white/10 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h5 className="text-[11px] font-black uppercase tracking-wider text-slate-300">
              Offerte Partner Selezionate · {country === 'ALL' ? 'GLOBAL' : country}
            </h5>
            <span className="text-[10px] text-slate-400">
              Prodotto esterno non gestito da HAVE2WANT PLUS
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {curatedLinks.map((link) => {
              const safeHref = toSafeExternalUrl(link.targetUrl);
              return (
                <a
                  key={link.id}
                  href={safeHref ?? undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => void openCuratedAffiliateConfirm(e, link)}
                  className="p-3 bg-white/[0.04] hover:bg-white/[0.08] border border-white/12 flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs font-black text-white truncate">
                      {link.productId} · {link.merchantDomain}
                    </div>
                    <div className="text-[11px] text-slate-300 truncate">
                      {link.countryCode || 'GLOBAL'} · {link.category}
                      {link.priceRef ? ` · ${link.priceRef} ${link.currencyRef || ''}` : ''}
                    </div>
                    <div className="text-[10px] text-amber-300/90 truncate">
                      Prodotto esterno non gestito da HAVE2WANT PLUS
                    </div>
                  </div>
                  <ExternalLink className="w-4 h-4 text-[#00ff66] shrink-0" />
                </a>
              );
            })}
          </div>
        </div>
      )}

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
