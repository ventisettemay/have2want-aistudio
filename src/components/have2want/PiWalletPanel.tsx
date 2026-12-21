import React from 'react';
import { ShieldCheck, Coins, ExternalLink } from 'lucide-react';
import { checkIsPiBrowser, resolvePiSandboxMode } from '@/lib/piSdkService';

interface PiWalletPanelProps {
  onManagePlans?: () => void;
  onOpenAdModal?: () => void;
}

export default function PiWalletPanel({
  onManagePlans,
  onOpenAdModal,
}: PiWalletPanelProps) {
  const isPiBrowser = checkIsPiBrowser();
  const isTestnet = resolvePiSandboxMode();

  return (
    <div className="p-4 rounded-xl bg-zinc-950 border-0 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="text-xs font-black text-amber-300 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#00ff66]" />
            <span>Pagamenti Diretti Wallet Pi della Piattaforma (Modello v2.0)</span>
          </div>
          <p className="text-[11px] text-zinc-400 leading-relaxed">
            Nessuna custodia fondi utente, nessun saldo punti interno e nessun prelievo A2U: piani commerciali, vetrina esercenti e inserzioni vengono pagati direttamente dal tuo Pi Wallet verso il wallet della piattaforma ({isTestnet ? 'Test-Pi su Testnet attivo' : 'Pi Network SDK / Testnet pronto'}).
          </p>
        </div>

        <div className="flex flex-col items-end gap-1 shrink-0">
          <span
            className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold ${
              isPiBrowser
                ? 'bg-emerald-950/60 text-[#00ff66]'
                : 'bg-zinc-900 text-zinc-300'
            }`}
          >
            {isPiBrowser ? 'Pi Browser Attivo' : 'Modalità Web'}
          </span>
          <span className="px-2 py-0.5 rounded bg-amber-950/60 text-amber-300 text-[10px] font-mono font-bold">
            {isTestnet ? 'Pi Testnet (Sandbox)' : 'Pi Network SDK'}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 pt-1">
        {onManagePlans && (
          <button
            type="button"
            onClick={onManagePlans}
            className="px-3.5 py-2 rounded-lg bg-[#00ff66] hover:bg-[#00e65c] text-black text-xs font-black flex items-center gap-1.5 cursor-pointer"
          >
            <Coins className="w-3.5 h-3.5" />
            <span>Piani &amp; Checkout Pi</span>
          </button>
        )}
        {onOpenAdModal && (
          <button
            type="button"
            onClick={onOpenAdModal}
            className="px-3.5 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-amber-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Promuovi con Pi SDK</span>
          </button>
        )}
      </div>
    </div>
  );
}
