import React, { useState, useEffect } from 'react';
import {
  User,
  Wallet,
  Coins,
  MapPin,
  ShieldCheck,
  X,
  ArrowDownToLine,
  PlayCircle,
  CheckCircle2,
  Zap,
  Award,
  Wrench,
  Search,
  LayoutGrid,
  Car,
  BookOpen,
  Navigation,
  Settings,
  Globe,
  EyeOff,
  Compass,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/lib/AuthContext';
import {
  getPioneerRewardsState,
  subscribeRewardsState,
  REWARDS_CONFIG,
  PioneerRewardsState,
} from '@/lib/communityRewardsService';
import AdRewardHub from './AdRewardHub';
import { PioneerRewardsHubModal } from './PioneerRewardsHubModal';

export interface ProfileWalletModalProps {
  isOpen: boolean;
  onClose?: () => void;
  savedCity: string;
  onSaveCity: (city: string) => void;
  onOpenPiVerification: () => void;
  onOpenZoneListings?: () => void;
  onOpenPiHub?: () => void;
  onOpenAuthorship?: () => void;
  onOpenBacheca?: () => void;
  onToggleClassicMode?: () => void;
  onOpenCarpool?: () => void;
  onOpenGuides?: () => void;
  onOpenMeetingPoints?: () => void;
  onOpenDriveBackup?: () => void;
  onOpenSettings?: () => void;
  onOpenSearch?: () => void;
  onResetWorld?: () => void;
  onToggleDiscreetMode?: () => void;
  onCycleProximity?: () => void;
  isDiscreetMode?: boolean;
  isClassicMode?: boolean;
  proximityLabel?: string;
  initialTab?: 'PROFILO' | 'WALLET' | 'PI_ADS' | 'STRUMENTI';
  embedded?: boolean;
}

export default function ProfileWalletModal({
  isOpen,
  onClose,
  savedCity,
  onSaveCity,
  onOpenPiVerification,
  onOpenZoneListings,
  onOpenPiHub,
  onOpenAuthorship,
  onOpenBacheca,
  onToggleClassicMode,
  onOpenCarpool,
  onOpenGuides,
  onOpenMeetingPoints,
  onOpenDriveBackup,
  onOpenSettings,
  onOpenSearch,
  onResetWorld,
  onToggleDiscreetMode,
  onCycleProximity,
  isDiscreetMode = false,
  isClassicMode = false,
  proximityLabel = 'Tutto il Mondo',
  initialTab = 'PROFILO',
  embedded = false,
}: ProfileWalletModalProps) {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'PROFILO' | 'WALLET' | 'PI_ADS' | 'STRUMENTI'>(initialTab);
  const [cityInput, setCityInput] = useState(savedCity || '');
  const [rewardsState, setRewardsState] = useState<PioneerRewardsState>(() => getPioneerRewardsState());
  const [showFullRewardsHub, setShowFullRewardsHub] = useState(false);

  useEffect(() => {
    if (!isOpen && !embedded) return;
    setActiveTab(initialTab);
    setCityInput(savedCity || user?.city || '');
    setRewardsState(getPioneerRewardsState());
    const unsub = subscribeRewardsState((next) => setRewardsState(next));
    return () => unsub();
  }, [isOpen, embedded, initialTab, savedCity, user?.city]);

  if (!isOpen && !embedded) return null;

  const currentPiBalance = Number(rewardsState.piBalance || 0);
  const merchantPiBalance = Number(rewardsState.merchantPiBalance || 0);
  const displayName = user?.name || 'Utente Have2Want';
  const displayHandle = user?.username || '@utente_locale';
  const isVerifiedPioneer = Boolean(user?.verified_pioneer);

  const handleSaveCitySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = cityInput.trim();
    onSaveCity(cleaned);
    toast.success(
      cleaned
        ? `📍 Zona salvata nel profilo: ${cleaned}`
        : '📍 Zona del profilo rimossa'
    );
  };

  const hasTools = Boolean(
    onOpenBacheca ||
      onToggleClassicMode ||
      onOpenCarpool ||
      onOpenGuides ||
      onOpenMeetingPoints ||
      onOpenDriveBackup ||
      onOpenSettings ||
      onOpenSearch ||
      onResetWorld ||
      onToggleDiscreetMode ||
      onCycleProximity
  );

  return (
    <>
      <div
        id="modal-profile-wallet"
        className={
          embedded
            ? 'w-full h-full flex items-start justify-center pt-14 px-3 pb-4 sm:px-6 bg-black overflow-y-auto'
            : 'fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-md animate-in fade-in duration-200'
        }
      >
        <div
          className={
            embedded
              ? 'relative w-full max-w-3xl bg-zinc-950 rounded-3xl shadow-2xl overflow-hidden flex flex-col text-white'
              : 'relative w-full max-w-2xl max-h-[92vh] bg-zinc-950 rounded-3xl shadow-2xl overflow-hidden flex flex-col text-white'
          }
        >
          <div className="px-5 py-4 border-b border-zinc-800 bg-zinc-900/70 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-purple-500/20 flex items-center justify-center text-amber-300 shrink-0">
                <Wallet className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base sm:text-lg font-black text-white">
                    Profilo Utente &amp; Wallet Pi (π)
                  </h2>
                  {isVerifiedPioneer && (
                    <span className="text-[10px] font-bold text-[#00ff66] flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> Pioneer Verificato
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-400">
                  {displayName} · {displayHandle} · Saldo: {currentPiBalance.toFixed(4)} π
                </p>
              </div>
            </div>

            {!embedded && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] min-w-[44px] p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white cursor-pointer flex items-center justify-center shrink-0"
                aria-label="Chiudi Profilo e Wallet"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="px-5 py-2.5 border-b border-zinc-900 bg-black flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('PROFILO')}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'PROFILO'
                  ? 'bg-purple-500/25 text-purple-200'
                  : 'bg-zinc-950 text-zinc-400 hover:text-white'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>Profilo &amp; Zona</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('WALLET')}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'WALLET'
                  ? 'bg-amber-500/25 text-amber-300'
                  : 'bg-zinc-950 text-zinc-400 hover:text-white'
              }`}
            >
              <Coins className="w-3.5 h-3.5" />
              <span>Wallet π</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('PI_ADS')}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'PI_ADS'
                  ? 'bg-emerald-500/25 text-[#00ff66]'
                  : 'bg-zinc-950 text-zinc-400 hover:text-white'
              }`}
            >
              <PlayCircle className="w-3.5 h-3.5" />
              <span>Pi Ads SDK</span>
            </button>

            {hasTools && (
              <button
                type="button"
                onClick={() => setActiveTab('STRUMENTI')}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer transition-colors ${
                  activeTab === 'STRUMENTI'
                    ? 'bg-sky-500/25 text-sky-300'
                    : 'bg-zinc-950 text-zinc-400 hover:text-white'
                }`}
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>Strumenti &amp; Impostazioni</span>
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {activeTab === 'PROFILO' && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-zinc-900/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-xs font-bold text-zinc-400">Identità Account &amp; Rete Pi</div>
                    <div className="text-base font-black text-white">{displayName}</div>
                    <div className="text-xs text-purple-300 font-mono">{displayHandle}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!embedded && onClose) onClose();
                      onOpenPiVerification();
                    }}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-zinc-950 hover:bg-zinc-900 text-amber-300 text-xs font-black flex items-center gap-2 cursor-pointer shrink-0"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>{isVerifiedPioneer ? 'Verifica & Stato Pi SDK' : 'Accedi / Verifica con Pi Network'}</span>
                  </button>
                </div>

                {(onOpenPiHub || onOpenAuthorship) && (
                  <div className="flex flex-wrap gap-2">
                    {onOpenPiHub && (
                      <button
                        type="button"
                        onClick={onOpenPiHub}
                        className="min-h-[44px] flex-1 min-w-[180px] py-2.5 px-3.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 text-xs font-black flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Zap className="w-4 h-4 text-amber-400" />
                        <span>Pi Studio Hub</span>
                      </button>
                    )}
                    {onOpenAuthorship && (
                      <button
                        type="button"
                        onClick={onOpenAuthorship}
                        className="min-h-[44px] flex-1 min-w-[180px] py-2.5 px-3.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-amber-200 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Award className="w-4 h-4 text-amber-400" />
                        <span>Paternità &amp; Crediti</span>
                      </button>
                    )}
                  </div>
                )}

                <form
                  onSubmit={handleSaveCitySubmit}
                  className="p-4 rounded-2xl bg-zinc-900/70 space-y-3"
                >
                  <div className="flex items-center gap-2 text-xs font-black text-[#00ff66]">
                    <MapPin className="w-4 h-4" />
                    <span>La tua Zona / Città (funziona anche senza GPS attivo)</span>
                  </div>
                  <p className="text-xs text-zinc-400">
                    Salva qui la tua città per vedere subito gli annunci della tua zona anche senza attivare il GPS del dispositivo.
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={cityInput}
                      onChange={(e) => setCityInput(e.target.value)}
                      placeholder="Es. Milano, Roma, Napoli, Madrid..."
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-black border border-zinc-800 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-[#00ff66]"
                    />
                    <button
                      type="submit"
                      className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-xs cursor-pointer shrink-0"
                    >
                      Salva Zona
                    </button>
                  </div>
                  {savedCity && onOpenZoneListings && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!embedded && onClose) onClose();
                        onOpenZoneListings();
                      }}
                      className="min-h-[44px] w-full py-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 font-black text-xs flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <MapPin className="w-4 h-4" />
                      <span>Apri Annunci nella tua zona ({savedCity})</span>
                    </button>
                  )}
                </form>

                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-2xl bg-zinc-900/60">
                    <div className="text-[11px] text-zinc-400 font-bold">Saldo Wallet Pi</div>
                    <div className="text-xl font-black font-mono text-amber-300 mt-0.5">
                      {currentPiBalance.toFixed(4)} π
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      Vetrina commerciante: {merchantPiBalance.toFixed(2)} π
                    </div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-zinc-900/60">
                    <div className="text-[11px] text-zinc-400 font-bold">Affidabilità Scambi</div>
                    <div className="text-xl font-black font-mono text-[#00ff66] mt-0.5 flex items-center gap-1.5">
                      <Award className="w-5 h-5" />
                      <span>{(user?.trust_rating ?? 4.9).toFixed(1)}</span>
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      Soglia prelievo: {REWARDS_CONFIG.MIN_WITHDRAWAL_PI} π
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'WALLET' && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-zinc-900/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                      <Zap className="w-4 h-4" />
                      <span>Saldo Wallet Pi Interno</span>
                    </div>
                    <div className="text-2xl font-black font-mono text-white mt-1">
                      {currentPiBalance.toFixed(4)} π
                    </div>
                    <div className="text-xs text-zinc-400 mt-1">
                      Wallet non-custodial Pi SDK 2.0 · Prelievo minimo {REWARDS_CONFIG.MIN_WITHDRAWAL_PI} π · Unica valuta interna: Pi Coin (π).
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowFullRewardsHub(true)}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-black text-xs flex items-center gap-2 cursor-pointer shrink-0"
                  >
                    <ArrowDownToLine className="w-4 h-4" />
                    <span>Preleva π / Gestisci Wallet</span>
                  </button>
                </div>

                <div className="p-4 rounded-2xl bg-zinc-900/60 space-y-2 text-xs text-zinc-300">
                  <div className="font-black text-white">Wallet Pi Non-Custodial collegato</div>
                  <div className="font-mono text-amber-200 break-all">
                    {rewardsState.pioneerWalletAddress || 'Nessun indirizzo Pi Wallet salvato — impostalo nella finestra Prelievo.'}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'PI_ADS' && (
              <div className="space-y-2">
                <p className="text-xs text-zinc-400 text-center">
                  Area ufficiale <strong>Pi Network Ads SDK</strong> per accrediti diretti in Pi Coin (π).
                </p>
                <AdRewardHub />
              </div>
            )}

            {activeTab === 'STRUMENTI' && (
              <div className="grid grid-cols-2 gap-2.5">
                {onOpenSearch && (
                  <button
                    type="button"
                    onClick={onOpenSearch}
                    className="min-h-[48px] p-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-left flex items-center gap-2.5 cursor-pointer"
                  >
                    <Search className="w-4 h-4 text-[#00ff66] shrink-0" />
                    <span className="text-xs font-bold text-white">Cerca &amp; Categorie</span>
                  </button>
                )}
                {onOpenBacheca && (
                  <button
                    type="button"
                    onClick={onOpenBacheca}
                    className="min-h-[48px] p-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-left flex items-center gap-2.5 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="text-xs font-bold text-white">Bacheca Lavoro P2P</span>
                  </button>
                )}
                {onToggleClassicMode && (
                  <button
                    type="button"
                    onClick={onToggleClassicMode}
                    className="min-h-[48px] p-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-left flex items-center gap-2.5 cursor-pointer"
                  >
                    <LayoutGrid className="w-4 h-4 text-sky-400 shrink-0" />
                    <span className="text-xs font-bold text-white">
                      {isClassicMode ? 'Torna a Globo 3D' : 'Lista Classica'}
                    </span>
                  </button>
                )}
                {onOpenCarpool && (
                  <button
                    type="button"
                    onClick={onOpenCarpool}
                    className="min-h-[48px] p-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-left flex items-center gap-2.5 cursor-pointer"
                  >
                    <Car className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="text-xs font-bold text-white">Passaggi &amp; Carpooling</span>
                  </button>
                )}
                {onOpenGuides && (
                  <button
                    type="button"
                    onClick={onOpenGuides}
                    className="min-h-[48px] p-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-left flex items-center gap-2.5 cursor-pointer"
                  >
                    <BookOpen className="w-4 h-4 text-amber-300 shrink-0" />
                    <span className="text-xs font-bold text-white">Guide Salvavatutto</span>
                  </button>
                )}
                {onOpenMeetingPoints && (
                  <button
                    type="button"
                    onClick={onOpenMeetingPoints}
                    className="min-h-[48px] p-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-left flex items-center gap-2.5 cursor-pointer"
                  >
                    <Navigation className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span className="text-xs font-bold text-white">Punti Incontro Sicuri</span>
                  </button>
                )}
                {onCycleProximity && (
                  <button
                    type="button"
                    onClick={onCycleProximity}
                    className="min-h-[48px] p-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-left flex items-center gap-2.5 cursor-pointer"
                  >
                    <Compass className="w-4 h-4 text-emerald-300 shrink-0" />
                    <span className="text-xs font-bold text-white truncate">Raggio: {proximityLabel}</span>
                  </button>
                )}
                {onToggleDiscreetMode && (
                  <button
                    type="button"
                    onClick={onToggleDiscreetMode}
                    className="min-h-[48px] p-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-left flex items-center gap-2.5 cursor-pointer"
                  >
                    <EyeOff className="w-4 h-4 text-purple-300 shrink-0" />
                    <span className="text-xs font-bold text-white">
                      Discreta: {isDiscreetMode ? 'ON' : 'OFF'}
                    </span>
                  </button>
                )}
                {onOpenDriveBackup && (
                  <button
                    type="button"
                    onClick={onOpenDriveBackup}
                    className="min-h-[48px] p-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-left flex items-center gap-2.5 cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="text-xs font-bold text-white">Backup Accordi (Drive)</span>
                  </button>
                )}
                {onResetWorld && (
                  <button
                    type="button"
                    onClick={onResetWorld}
                    className="min-h-[48px] p-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-left flex items-center gap-2.5 cursor-pointer"
                  >
                    <Globe className="w-4 h-4 text-sky-400 shrink-0" />
                    <span className="text-xs font-bold text-white">Reset Globo Mondo</span>
                  </button>
                )}
                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="min-h-[48px] p-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-left flex items-center gap-2.5 cursor-pointer col-span-2"
                  >
                    <Settings className="w-4 h-4 text-zinc-300 shrink-0" />
                    <span className="text-xs font-bold text-white">Impostazioni &amp; Interruttori App</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <PioneerRewardsHubModal
        isOpen={showFullRewardsHub}
        onClose={() => setShowFullRewardsHub(false)}
      />
    </>
  );
}
