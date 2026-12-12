import React, { useState, useEffect } from "react";
import { motion } from "motion/react";
import {
  Clock,
  RotateCcw,
  AlertTriangle,
  Sparkles,
  X,
} from "lucide-react";
import { HaveWantListing, ListingLifecycleRecord } from "@/types";
import { ListingOriginBadge } from "@/components/have2want/ListingOriginBadge";
import {
  DEFAULT_LISTING_EXPIRY_DAYS,
  LISTING_EXPIRY_OPTIONS,
  ListingExpiryDays,
  computeListingExpiryIso,
  getListingDaysRemaining,
  createListingLifecycleMeta,
  loadSavedLifecycles,
  saveLifecyclesMap,
} from "@/lib/listingExpiryConfig";

interface ListingExpiryManagerProps {
  userListings: HaveWantListing[];
  onToggleAutoRenew: (listingId: string, enabled: boolean) => void;
  onManualRenew: (listingId: string, days?: ListingExpiryDays) => void;
  onClose?: () => void;
}

export const ListingExpiryManager: React.FC<ListingExpiryManagerProps> = ({
  userListings,
  onToggleAutoRenew,
  onManualRenew,
  onClose,
}) => {
  const [lifecycles, setLifecycles] = useState<Record<string, ListingLifecycleRecord>>(() =>
    loadSavedLifecycles()
  );
  const [renewDuration, setRenewDuration] = useState<ListingExpiryDays>(DEFAULT_LISTING_EXPIRY_DAYS);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    setLifecycles((prev) => {
      const next = { ...loadSavedLifecycles(), ...prev };
      let changed = false;
      for (const listing of userListings) {
        if (!next[listing.id]) {
          const days = listing.expiryDays || DEFAULT_LISTING_EXPIRY_DAYS;
          const baseMs = listing.createdAt ? Date.parse(listing.createdAt) || Date.now() : Date.now();
          next[listing.id] = createListingLifecycleMeta(listing.id, days, false, baseMs);
          if (listing.expiresAt) {
            next[listing.id].expiresAt = listing.expiresAt;
            next[listing.id].daysRemaining = getListingDaysRemaining(listing.expiresAt);
          }
          changed = true;
        }
      }
      if (changed) {
        saveLifecyclesMap(next);
      }
      return next;
    });
  }, [userListings]);

  useEffect(() => {
    saveLifecyclesMap(lifecycles);
  }, [lifecycles]);

  const handleToggle = (id: string) => {
    const existing = lifecycles[id] || createListingLifecycleMeta(id, DEFAULT_LISTING_EXPIRY_DAYS, false);
    const nextVal = !existing.autoRenewEnabled;
    const days = existing.expiryDays || DEFAULT_LISTING_EXPIRY_DAYS;
    setLifecycles((prev) => ({
      ...prev,
      [id]: { ...existing, autoRenewEnabled: nextVal },
    }));
    onToggleAutoRenew(id, nextVal);
    setToastMsg(
      nextVal
        ? "Rinnovo automatico ATTIVATO"
        : `Rinnovo automatico DISATTIVATO (scadenza automatica dopo ${days} giorni)`
    );
    setTimeout(() => setToastMsg(null), 3000);
  };

  const handleRenewNow = (id: string, days: ListingExpiryDays = renewDuration) => {
    const existing = lifecycles[id] || createListingLifecycleMeta(id, days, false);
    const nextExpiresAt = computeListingExpiryIso(days);
    setLifecycles((prev) => ({
      ...prev,
      [id]: {
        ...existing,
        expiryDays: days,
        daysRemaining: days,
        status: "rinnovato",
        expiresAt: nextExpiresAt,
        notificationSent5DaysBefore: false,
      },
    }));
    onManualRenew(id, days);
    setToastMsg(`Annuncio rinnovato per altri ${days} giorni sulla mappa 3D!`);
    setTimeout(() => setToastMsg(null), 3500);
  };

  return (
    <div className="bg-slate-950 border border-slate-800 rounded-3xl p-5 sm:p-6 space-y-5 font-sans">
      <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-amber-500/20 border border-amber-500/30 text-amber-400">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-black text-white flex items-center gap-2 flex-wrap">
              <span>Scadenza Annunci (15 / 30 Giorni)</span>
              <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 font-bold border border-sky-500/30">
                Pulizia Mappa 3D
              </span>
            </h3>
            <p className="text-xs text-slate-400">
              Scadenza predefinita {DEFAULT_LISTING_EXPIRY_DAYS} giorni con opzione rapida 15 giorni
            </p>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <Sparkles className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs text-slate-300 leading-relaxed">
            <b>Regola Centralizzata ({LISTING_EXPIRY_OPTIONS.join(" / ")} gg)</b>: ogni annuncio rimane visibile per{" "}
            <b>15 o 30 giorni</b>. Se scade senza rinnovo viene archiviato automaticamente per evitare annunci obsoleti.
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {LISTING_EXPIRY_OPTIONS.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setRenewDuration(opt)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black cursor-pointer transition-colors ${
                renewDuration === opt
                  ? "bg-amber-400 text-black"
                  : "bg-slate-800 text-slate-300 hover:text-white"
              }`}
            >
              +{opt}gg
            </button>
          ))}
        </div>
      </div>

      {toastMsg && (
        <motion.div
          initial={{ opacity: 0, y: -5 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-3 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold text-center"
        >
          {toastMsg}
        </motion.div>
      )}

      <div className="space-y-3">
        <span className="text-xs font-mono font-bold uppercase text-slate-400">
          I Tuoi Annunci ({userListings.length}):
        </span>

        {userListings.length === 0 ? (
          <div className="p-6 rounded-2xl bg-slate-900/50 border border-slate-800 text-center text-xs text-slate-400">
            Nessun annuncio pubblicato attualmente dal tuo profilo.
          </div>
        ) : (
          userListings.map((listing) => {
            const cycle =
              lifecycles[listing.id] ||
              createListingLifecycleMeta(
                listing.id,
                listing.expiryDays || DEFAULT_LISTING_EXPIRY_DAYS,
                false
              );
            const daysRemaining = getListingDaysRemaining(cycle.expiresAt);
            const isNearExpiry = daysRemaining <= 5;

            return (
              <div
                key={listing.id}
                className={`p-4 rounded-2xl transition-all space-y-3 ${
                  isNearExpiry
                    ? "bg-amber-950/25 border border-amber-500/50"
                    : "bg-slate-900/60 border border-slate-800"
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`text-[9px] font-black uppercase px-2 py-0.5 rounded font-mono ${
                          listing.intent === "VENDO"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : listing.intent === "BARATTO_SCAMBIO"
                              ? "bg-amber-500/20 text-amber-300"
                              : "bg-purple-500/20 text-purple-300"
                        }`}
                      >
                        {listing.intent}
                      </span>
                      <ListingOriginBadge listing={listing} size="xs" compact={true} />
                      <h4 className="text-xs font-bold text-white line-clamp-1">{listing.title}</h4>
                    </div>

                    <div className="flex items-center gap-3 text-[11px] text-slate-400 font-mono flex-wrap">
                      <span>
                        Città: <b className="text-slate-200">{listing.author?.city || listing.city || "Locale"}</b>
                      </span>
                      <span>•</span>
                      <span className={`flex items-center gap-1 font-bold ${isNearExpiry ? "text-amber-400" : "text-emerald-400"}`}>
                        <Clock className="w-3 h-3" />
                        <span>{daysRemaining} giorni rimasti (su {cycle.expiryDays || DEFAULT_LISTING_EXPIRY_DAYS}gg)</span>
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      type="button"
                      onClick={() => handleToggle(listing.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                        cycle.autoRenewEnabled
                          ? "bg-emerald-950/60 text-emerald-300"
                          : "bg-slate-800 text-slate-400"
                      }`}
                    >
                      <span>Auto:</span>
                      <b className={cycle.autoRenewEnabled ? "text-emerald-400" : "text-slate-400"}>
                        {cycle.autoRenewEnabled ? "ON" : "OFF"}
                      </b>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleRenewNow(listing.id, renewDuration)}
                      className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center gap-1 shadow-md transition-all cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Rinnova +{renewDuration}gg</span>
                    </button>
                  </div>
                </div>

                {isNearExpiry && (
                  <div className="p-2.5 rounded-xl bg-amber-500/20 flex items-center gap-2 text-xs text-amber-200">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>
                      <b>In scadenza:</b> mancano {daysRemaining} giorni prima della rimozione automatica.
                    </span>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};