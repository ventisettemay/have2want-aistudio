import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Globe,
  Scale,
  ShoppingBag,
  Sprout,
  Store,
  ShieldCheck,
} from 'lucide-react';
import { DisappearingAdBanner, useCommandAdPair } from './DisappearingAdBanner';
import { GLOBAL_PHYSICAL_PRODUCTS } from '@/lib/globalProductsCatalog';
import { WORLD_COUNTRIES } from '@/lib/worldAtlas';
import {
  SUPPLY_COMPARE_CHANNELS,
  SUPPLY_COMPARE_CRITERIA,
  SupplyChannelId,
  buildProductChannelComparison,
} from '@/lib/supplyCompareData';

export interface SupplyCompareHubProps {
  selectedCountryCode?: string;
  onOpenInternalMarketplace?: () => void;
  onOpenExternalMarketplace?: () => void;
  onOpenKmZero?: () => void;
  onOpenVetrinaPin?: () => void;
}

export default function SupplyCompareHub({
  selectedCountryCode = 'IT',
  onOpenInternalMarketplace,
  onOpenExternalMarketplace,
  onOpenKmZero,
  onOpenVetrinaPin,
}: SupplyCompareHubProps) {
  const [selectedProductId, setSelectedProductId] = useState<string>(
    GLOBAL_PHYSICAL_PRODUCTS[0]?.id || 'prod_tech_1'
  );
  const [countryCode, setCountryCode] = useState<string>(selectedCountryCode || 'IT');
  const [focusedChannelId, setFocusedChannelId] = useState<SupplyChannelId>('H2W_P2P');

  const {
    activeAd,
    triggerLoadAd,
    clearAd,
  } = useCommandAdPair('Confronta & Risparmia H2W');

  const comparison = useMemo(
    () => buildProductChannelComparison(selectedProductId, countryCode),
    [selectedProductId, countryCode]
  );

  const focusedRow =
    comparison.rows.find((r) => r.channel.id === focusedChannelId) || comparison.rows[0];

  const handleRouteForChannel = (horizontalIndex: 1 | 5 | 7 | 8) => {
    if (horizontalIndex === 5) onOpenInternalMarketplace?.();
    else if (horizontalIndex === 7) onOpenExternalMarketplace?.();
    else if (horizontalIndex === 8) onOpenKmZero?.();
    else if (horizontalIndex === 1) onOpenVetrinaPin?.();
  };

  return (
    <div className="w-full h-full overflow-y-auto bg-zinc-950 text-white p-3 sm:p-6">
      <div className="max-w-6xl mx-auto space-y-5 pb-24">
        {/* Header compatto */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-teal-500/15 border border-teal-400/40 flex items-center justify-center text-teal-300 shrink-0">
              <Scale className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-white">
                Confronta &amp; Risparmia
              </h2>
              <p className="text-xs text-zinc-400">
                Codici SKU &amp; Part Number · Produttori di filiera · Promo vs Standard · 195 paesi
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Seleziona Paese di confronto"
              value={countryCode}
              onChange={(e) => setCountryCode(e.target.value)}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-bold text-white focus:outline-none focus:border-teal-400"
            >
              <option value="GLOBAL">🌐 Globale</option>
              {WORLD_COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.flag} {c.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={onOpenInternalMarketplace}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black flex items-center gap-1.5 cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Marketplace Interno</span>
            </button>

            <button
              type="button"
              onClick={onOpenExternalMarketplace}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-orange-500/20 hover:bg-orange-500/30 text-orange-200 border border-orange-500/40 text-xs font-black flex items-center gap-1.5 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Market Esterni</span>
            </button>
          </div>
        </div>

        {/* Scheda oggetto protagonista + selettore prodotto */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-7 rounded-2xl bg-black border border-zinc-800 overflow-hidden flex flex-col sm:flex-row">
            <div className="relative w-full sm:w-48 h-44 sm:h-auto shrink-0 bg-zinc-900">
              <img
                src={comparison.product.imageUrl}
                alt={comparison.product.title}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-4 flex-1 flex flex-col justify-between gap-3">
              <div className="space-y-1">
                <div className="text-[11px] font-bold text-teal-300 flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5" />
                  <span>{comparison.product.categoryLabel} · {comparison.countryLabel}</span>
                </div>
                <h3 className="text-sm sm:text-base font-black text-white leading-snug">
                  {comparison.product.title}
                </h3>
                <div className="flex items-baseline gap-3 pt-1 font-mono tabular-nums">
                  <span className="text-lg font-black text-[#00ff66]">
                    {comparison.basePiFormatted}
                  </span>
                  <span className="text-xs text-zinc-400">
                    Rif. mercato: {comparison.product.formattedPrice}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={onOpenVetrinaPin}
                  className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-bold text-purple-300 flex items-center gap-1 cursor-pointer"
                >
                  <Store className="w-3.5 h-3.5" />
                  <span>Botteghe PIN</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenKmZero}
                  className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-bold text-emerald-300 flex items-center gap-1 cursor-pointer"
                >
                  <Sprout className="w-3.5 h-3.5" />
                  <span>Filiera Km 0</span>
                </button>
              </div>
            </div>
          </div>

          {/* Selettore rapido prodotto */}
          <div className="lg:col-span-5 rounded-2xl bg-zinc-900/60 border border-zinc-800 p-3.5 flex flex-col justify-between gap-2">
            <label
              htmlFor="supply-compare-product-select"
              className="text-xs font-black text-zinc-200"
            >
              Scegli oggetto da confrontare
            </label>
            <select
              id="supply-compare-product-select"
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white focus:outline-none focus:border-teal-400"
            >
              {GLOBAL_PHYSICAL_PRODUCTS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} ({p.formattedPrice})
                </option>
              ))}
            </select>
            <div className="text-[11px] text-zinc-400">
              Portali attivi in area: {comparison.localPortalNames.slice(0, 3).join(' · ')}
            </div>
          </div>
        </div>

        {/* Selettore rapido dei 7 Canali */}
        <div className="space-y-2">
          <div className="text-xs font-black text-zinc-300">
            7 Canali di Approvvigionamento &amp; Confronto
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {SUPPLY_COMPARE_CHANNELS.map((ch) => {
              const active = focusedChannelId === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setFocusedChannelId(ch.id)}
                  className={`min-h-[44px] p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    active
                      ? 'bg-zinc-900 border-teal-400 text-white shadow-lg shadow-teal-500/10'
                      : 'bg-black border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700'
                  }`}
                >
                  <div
                    className="text-[10px] font-mono font-bold"
                    style={{ color: ch.accentColor }}
                  >
                    Canale {ch.order}/7
                  </div>
                  <div className="text-xs font-black mt-0.5 leading-tight">{ch.shortName}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scheda dettagliata 10 voci per il canale selezionato (mobile-first) */}
        <div className="rounded-2xl bg-black border border-zinc-800 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
            <div>
              <div
                className="text-[11px] font-mono font-bold"
                style={{ color: focusedRow.channel.accentColor }}
              >
                Dettaglio 10 Voci Essenziali · Canale {focusedRow.channel.order}/7
              </div>
              <h3 className="text-sm sm:text-base font-black text-white">
                {focusedRow.channel.name}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => handleRouteForChannel(focusedRow.channel.targetHorizontalIndex)}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-teal-400 hover:bg-teal-300 text-black text-xs font-black flex items-center gap-1.5 cursor-pointer"
            >
              <span>Apri Settore</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {SUPPLY_COMPARE_CRITERIA.map((crit) => (
              <div
                key={crit.id}
                className="p-3 rounded-xl bg-zinc-950 border border-zinc-800/90 flex items-start gap-2.5"
              >
                <CheckCircle2 className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-zinc-400">
                    {crit.order}. {crit.label}
                  </div>
                  <div className="text-xs font-semibold text-white mt-0.5 break-words tabular-nums">
                    {focusedRow.values[crit.id]}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Matrice comparativa completa 10 Voci × 7 Canali (scroll orizzontale protetto dallo swipe) */}
        <div className="rounded-2xl bg-black border border-zinc-800 overflow-hidden" data-no-swipe="true">
          <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
            <h3 className="text-xs sm:text-sm font-black text-white">
              Matrice Comparativa Completa (10 Voci × 7 Canali)
            </h3>
            <span className="text-[11px] text-zinc-400 font-mono">
              {SUPPLY_COMPARE_CRITERIA.length} voci · {SUPPLY_COMPARE_CHANNELS.length} canali
            </span>
          </div>

          <div className="overflow-x-auto" data-no-swipe="true">
            <table className="w-full text-left border-collapse min-w-[780px] text-xs">
              <thead>
                <tr className="bg-zinc-900/80 border-b border-zinc-800">
                  <th className="p-3 font-black text-zinc-300 sticky left-0 bg-zinc-900 z-10 min-w-[170px]">
                    Voce Essenziale
                  </th>
                  {comparison.rows.map((row) => (
                    <th key={row.channel.id} className="p-3 font-black text-white min-w-[140px]">
                      <button
                        type="button"
                        onClick={() => handleRouteForChannel(row.channel.targetHorizontalIndex)}
                        className="text-left hover:underline cursor-pointer"
                        style={{ color: row.channel.accentColor }}
                      >
                        {row.channel.shortName} ↗
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {SUPPLY_COMPARE_CRITERIA.map((crit) => (
                  <tr
                    key={crit.id}
                    className="border-b border-zinc-900 hover:bg-zinc-900/40 transition-colors"
                  >
                    <td className="p-3 font-bold text-zinc-300 sticky left-0 bg-black z-10 border-r border-zinc-900">
                      {crit.order}. {crit.shortLabel}
                    </td>
                    {comparison.rows.map((row) => (
                      <td
                        key={`${crit.id}-${row.channel.id}`}
                        className="p-3 text-zinc-200 align-top tabular-nums"
                      >
                        {row.values[crit.id]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="p-4 space-y-3 bg-black/60 border-t border-zinc-800">
            <DisappearingAdBanner ad={activeAd} onDismiss={clearAd} variant="inline" />
            <div className="p-4 rounded-2xl bg-zinc-900/50 border border-zinc-800 flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-teal-400 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs text-zinc-300">
                <span className="font-black text-white block">
                  Condizioni e Verifica Ufficiale (Copertura 195 Paesi)
                </span>
                <p className="leading-relaxed text-zinc-400">
                  Il comparatore <strong>Confronta &amp; Risparmia</strong> verifica codici SKU, part number e corrispondenze di filiera tra prodotti promozionati e standard su canali ufficiali. Tuttavia, possono sussistere variazioni territoriali o margini di errore involontari: si invita l&apos;utente a verificare sempre le condizioni sul canale di origine del paese selezionato.
                </p>
              </div>
            </div>
            <DisappearingAdBanner ad={activeAd} onDismiss={clearAd} variant="inline" />
          </div>
        </div>
      </div>
    </div>
  );
}
