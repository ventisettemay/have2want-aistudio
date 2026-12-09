import React, { useState } from 'react';
import { Sparkles, Globe, ShieldCheck, Zap, Megaphone, Mic, Store, ExternalLink, X, Copy, Check, Coins, ArrowRight } from 'lucide-react';
import { toast } from 'sonner';

export default function PiNetworkHub({
  isOpen = false,
  onClose = () => {},
  onOpenAdModal = () => {},
  onOpenRewardsHub = () => {},
}) {
  const [copiedUrl, setCopiedUrl] = useState(false);

  const currentAppUrl = window.location.origin;

  const handleCopyUrl = () => {
    navigator.clipboard.writeText(currentAppUrl);
    setCopiedUrl(true);
    toast.success('📋 URL copiato negli appunti!', {
      description: 'Incollalo nel campo "App Hosting URL / External Pi" su Pi App Studio',
    });
    setTimeout(() => setCopiedUrl(false), 2500);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-2xl bg-slate-900 border border-amber-500/40 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header con Grafica Pi Network */}
        <div className="px-6 py-5 bg-gradient-to-r from-amber-500/20 via-purple-950/40 to-slate-950 border-b border-amber-500/30 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-400 via-amber-500 to-yellow-600 flex items-center justify-center text-slate-950 font-black text-2xl shadow-xl shadow-amber-500/30">
              π
            </div>
            <div>
              <h2 className="text-lg font-black text-white flex items-center gap-2">
                <span>Pi App Studio & Integrazione External Pi</span>
                <span className="px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-300 text-[10px] font-bold">
                  2.0 SDK Ready
                </span>
              </h2>
              <p className="text-xs text-slate-300">
                Piattaforma 3D WebGL, Google 3D Mappe, Inserzionisti e Note Vocali
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-all cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo informativo */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-slate-200 text-xs">
          {/* Box 1: URL per Pi App Studio */}
          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="font-black text-sm text-amber-300 flex items-center gap-2">
                <Zap className="w-4 h-4 text-amber-400" />
                URL External Hosting (Pi App Studio)
              </span>
              <button
                onClick={handleCopyUrl}
                className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
              >
                {copiedUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedUrl ? 'Copiato!' : 'Copia URL'}</span>
              </button>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-950/80 font-mono text-[11px] text-amber-200 break-all select-all">
              {currentAppUrl}
            </div>
          </div>

          {/* BOX PUNTI COMUNITARI & PRELIEVO PI NETWORK */}
          <div className="p-4 rounded-2xl bg-zinc-900 border border-amber-500/30 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <Coins className="w-4 h-4 text-amber-400" />
                <h3 className="font-black text-white text-sm">Punti Comunitari &amp; Prelievo Pi</h3>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-bold">
                  Soglia: 0.50 π
                </span>
              </div>
              <p className="text-slate-400 text-xs">
                Preleva sul tuo Pi Wallet esterno senza custodia (fee rete: -0.01 π). Login e pagamenti usano Pi Browser SDK 2.0 ufficiale e indirizzo pubblico Pioneer: nessuna passphrase o seed viene mai richiesta all&apos;utente.
              </p>
            </div>
            <button
              onClick={() => {
                onClose();
                onOpenRewardsHub();
              }}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-400 hover:from-amber-300 text-slate-950 font-black text-xs shrink-0 cursor-pointer active:scale-95 transition-all flex items-center gap-1.5"
            >
              <span>Gestisci Punti &amp; Preleva π</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 3 Pilastri Compatti */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-2xl bg-slate-800/60 space-y-1.5">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-cyan-400" />
                <h4 className="font-black text-slate-100 text-xs">Mappe &amp; Città 3D</h4>
              </div>
              <p className="text-[11px] text-slate-400">
                Edifici 3D e rilievo DEM nativi WebGL per Pi Browser.
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-800/60 space-y-1.5">
              <div className="flex items-center gap-2">
                <Store className="w-4 h-4 text-amber-400" />
                <h4 className="font-black text-slate-100 text-xs">Negozi in Risalto</h4>
              </div>
              <p className="text-[11px] text-slate-400">
                Pin dorati 3D con vetrina, sconti Pi e orari reali.
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-800/60 space-y-1.5">
              <div className="flex items-center gap-2">
                <Mic className="w-4 h-4 text-emerald-400" />
                <h4 className="font-black text-slate-100 text-xs">Chat &amp; Note Vocali</h4>
              </div>
              <p className="text-[11px] text-slate-400">
                Contatto rapido tra acquirente e negoziante sul posto.
              </p>
            </div>
          </div>

          {/* Sezione Pubblicizza Attività */}
          <div className="p-4 rounded-2xl bg-emerald-950/35 border border-emerald-500/35 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h3 className="font-black text-white text-sm flex items-center gap-1.5">
                <Megaphone className="w-4 h-4 text-emerald-400" />
                Metti in risalto il tuo negozio sulla mappa 3D
              </h3>
              <p className="text-slate-400 text-xs">
                Scheda vetrina dorata e pagamenti diretti in Pi.
              </p>
            </div>
            <button
              onClick={() => {
                onClose();
                onOpenAdModal();
              }}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-400 hover:from-amber-300 text-slate-950 font-black text-xs shrink-0 cursor-pointer active:scale-95 transition-all flex items-center gap-1.5"
            >
              <Store className="w-4 h-4" />
              <span>Pubblicizza Attività</span>
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-950 border-t border-slate-800 flex items-center justify-between">
          <span className="text-[11px] text-slate-400">
            Pi SDK v2.0 • Sandbox & Mainnet Ready • WebGL 3D
          </span>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold transition-all cursor-pointer"
          >
            Chiudi
          </button>
        </div>
      </div>
    </div>
  );
}
