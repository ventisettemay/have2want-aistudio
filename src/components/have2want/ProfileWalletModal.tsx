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
  Lock,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/lib/AuthContext';
import {
  getPioneerRewardsState,
  subscribeRewardsState,
  pointsToPi,
  REWARDS_CONFIG,
  PioneerRewardsState,
} from '@/lib/communityRewardsService';
import {
  getPrivacyConsentState,
  updatePrivacyConsentState,
  subscribePrivacyConsent,
  clearAllLocalH2WStorage,
  PrivacyConsentState,
} from '@/lib/privacyConsent';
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
  initialTab?: 'PROFILO' | 'WALLET' | 'PI_ADS' | 'PRIVACY';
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
  initialTab = 'PROFILO',
  embedded = false,
}: ProfileWalletModalProps) {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'PROFILO' | 'WALLET' | 'PI_ADS' | 'PRIVACY'>(initialTab);
  const [cityInput, setCityInput] = useState(savedCity || '');
  const [rewardsState, setRewardsState] = useState<PioneerRewardsState>(() => getPioneerRewardsState());
  const [privacyState, setPrivacyState] = useState<PrivacyConsentState>(() => getPrivacyConsentState());
  const [showFullRewardsHub, setShowFullRewardsHub] = useState(false);

  useEffect(() => {
    if (!isOpen && !embedded) return;
    setActiveTab(initialTab);
    setCityInput(savedCity || user?.city || '');
    setRewardsState(getPioneerRewardsState());
    setPrivacyState(getPrivacyConsentState());
    const unsub = subscribeRewardsState((next) => setRewardsState(next));
    const unsubPrivacy = subscribePrivacyConsent((next) => setPrivacyState(next));
    return () => {
      unsub();
      unsubPrivacy();
    };
  }, [isOpen, embedded, initialTab, savedCity, user?.city]);

  if (!isOpen && !embedded) return null;

  const currentPiBalance = pointsToPi(rewardsState.pointsBalance);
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

  return (
    <>
      <div
        id="modal-profile-wallet"
        className={
          embedded
            ? 'w-full h-full flex items-start justify-center p-3 sm:p-6 pb-16 bg-black overflow-y-auto'
            : 'fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-md animate-in fade-in duration-200'
        }
      >
        <div
          className={
            embedded
              ? 'relative w-full max-w-3xl bg-zinc-950 border border-purple-500/40 rounded-3xl shadow-2xl overflow-hidden flex flex-col text-white'
              : 'relative w-full max-w-2xl max-h-[92vh] bg-zinc-950 border border-purple-500/40 rounded-3xl shadow-2xl overflow-hidden flex flex-col text-white'
          }
        >
          {/* Header */}
          <div className="px-5 py-4 border-b border-zinc-800 bg-zinc-900/70 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-purple-500/20 border border-amber-400/50 flex items-center justify-center text-amber-300 shrink-0">
                <Wallet className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base sm:text-lg font-black text-white">
                    Profilo Utente &amp; Wallet Interno
                  </h2>
                  {isVerifiedPioneer && (
                    <span className="text-[10px] font-bold text-[#00ff66] flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> Pioneer Verificato
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-400">
                  {displayName} · {displayHandle} · Saldo: {currentPiBalance} π ({rewardsState.pointsBalance} pts)
                </p>
              </div>
            </div>

            {!embedded && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] min-w-[40px] p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white cursor-pointer flex items-center justify-center shrink-0"
                aria-label="Chiudi Profilo e Wallet"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Tabs */}
          <div className="px-5 py-2.5 border-b border-zinc-900 bg-black flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('PROFILO')}
              className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer border transition-colors ${
                activeTab === 'PROFILO'
                  ? 'bg-purple-500/20 text-purple-200 border-purple-400'
                  : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-white'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>Profilo &amp; Tua Zona</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('WALLET')}
              className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer border transition-colors ${
                activeTab === 'WALLET'
                  ? 'bg-amber-500/20 text-amber-300 border-amber-400'
                  : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-white'
              }`}
            >
              <Coins className="w-3.5 h-3.5" />
              <span>Wallet Pi &amp; Prelievi</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('PI_ADS')}
              className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer border transition-colors ${
                activeTab === 'PI_ADS'
                  ? 'bg-emerald-500/20 text-[#00ff66] border-[#00ff66]'
                  : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-white'
              }`}
            >
              <PlayCircle className="w-3.5 h-3.5" />
              <span>Pi Ads SDK</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('PRIVACY')}
              className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer border transition-colors ${
                activeTab === 'PRIVACY'
                  ? 'bg-sky-500/20 text-sky-300 border-sky-400'
                  : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-white'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Privacy &amp; Permessi</span>
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {activeTab === 'PROFILO' && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
                    className="px-4 py-2.5 rounded-xl bg-zinc-950 hover:bg-zinc-900 border border-amber-400/60 text-amber-300 text-xs font-black flex items-center gap-2 cursor-pointer shrink-0"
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
                        className="flex-1 min-w-[180px] py-2.5 px-3.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-amber-200 text-xs font-black flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Zap className="w-4 h-4 text-amber-400" />
                        <span>Pi Studio Hub</span>
                      </button>
                    )}
                    {onOpenAuthorship && (
                      <button
                        type="button"
                        onClick={onOpenAuthorship}
                        className="flex-1 min-w-[180px] py-2.5 px-3.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-amber-200 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Award className="w-4 h-4 text-amber-400" />
                        <span>Paternità &amp; Crediti</span>
                      </button>
                    )}
                  </div>
                )}

                <form
                  onSubmit={handleSaveCitySubmit}
                  className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-3"
                >
                  <div className="flex items-center gap-2 text-xs font-black text-[#00ff66]">
                    <MapPin className="w-4 h-4" />
                    <span>La tua Zona / Città (funziona anche senza GPS attivo)</span>
                  </div>
                  <p className="text-xs text-zinc-400">
                    Imposta la tua città per filtrare gli annunci locali senza attivare il GPS.
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={cityInput}
                      onChange={(e) => setCityInput(e.target.value)}
                      placeholder="Es. Milano, Roma, Napoli, Madrid..."
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-black border border-zinc-700 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-[#00ff66]"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2.5 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-xs cursor-pointer shrink-0"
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
                      className="w-full py-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/50 text-sky-300 font-black text-xs flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <MapPin className="w-4 h-4" />
                      <span>Apri Annunci nella tua zona ({savedCity})</span>
                    </button>
                  )}
                </form>

                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-2xl bg-zinc-900/60 border border-zinc-800">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="text-[11px] text-zinc-400 font-bold">Saldo Wallet Interno</div>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-black border ${
                          rewardsState.balanceMode === 'server_confirmed'
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                            : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                        }`}
                      >
                        {rewardsState.balanceMode === 'server_confirmed' ? 'Saldo Verificato Server' : 'Anteprima Locale'}
                      </span>
                    </div>
                    <div className="text-xl font-black font-mono text-amber-300 mt-0.5">
                      {currentPiBalance} π
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      {rewardsState.pointsBalance} punti comunitari
                      {rewardsState.pendingSyncCount > 0 ? ` · ${rewardsState.pendingSyncCount} in attesa sync` : ''}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-zinc-900/60 border border-zinc-800">
                    <div className="text-[11px] text-zinc-400 font-bold">Affidabilità Scambi</div>
                    <div className="text-xl font-black font-mono text-[#00ff66] mt-0.5 flex items-center gap-1.5">
                      <Award className="w-5 h-5" />
                      <span>{(user?.trust_rating ?? 4.9).toFixed(1)}</span>
                    </div>
                    <div className="text-[11px] text-zinc-500">Soglia prelievo: {REWARDS_CONFIG.MIN_WITHDRAWAL_PI} π</div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'WALLET' && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-zinc-900/80 border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-amber-300 flex items-center gap-2 flex-wrap">
                      <span className="flex items-center gap-1.5">
                        <Zap className="w-4 h-4" />
                        <span>Saldo Wallet Pi Interno</span>
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-black border ${
                          rewardsState.balanceMode === 'server_confirmed'
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                            : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                        }`}
                      >
                        {rewardsState.balanceMode === 'server_confirmed' ? 'Saldo Verificato Server' : 'Anteprima Locale'}
                      </span>
                    </div>
                    <div className="text-2xl font-black font-mono text-white mt-1">
                      {currentPiBalance} π{' '}
                      <span className="text-xs text-zinc-400 font-normal">
                        ({rewardsState.pointsBalance} pts)
                      </span>
                    </div>
                    <div className="text-xs text-zinc-400 mt-1">
                      Prelievo non-custodial su Pi Wallet (minimo {REWARDS_CONFIG.MIN_WITHDRAWAL_PI} π). In Pi Browser tutti i pagamenti e i riscatti avvengono esclusivamente in Pi Coin (π) tramite Pi SDK.
                      {rewardsState.pendingSyncCount > 0 && (
                        <span className="block text-amber-300 mt-0.5">
                          {rewardsState.pendingSyncCount} accrediti locali in attesa di conferma server.
                        </span>
                      )}
                      {rewardsState.lastSyncError && (
                        <span className="block text-rose-300 mt-0.5">
                          Stato sincronizzazione: {rewardsState.lastSyncError}
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowFullRewardsHub(true)}
                    className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-black text-xs flex items-center gap-2 cursor-pointer shrink-0"
                  >
                    <ArrowDownToLine className="w-4 h-4" />
                    <span>Preleva π / Gestisci Wallet</span>
                  </button>
                </div>

                <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-2 text-xs text-zinc-300">
                  <div className="font-black text-white">Wallet Esterno collegato (Pi Browser SDK 2.0)</div>
                  <div className="font-mono text-amber-200 break-all">
                    {rewardsState.pioneerWalletAddress || 'Nessun indirizzo Pi Wallet salvato — impostalo nella finestra Prelievo.'}
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    Accesso e pagamenti Pi utilizzano esclusivamente Pi Browser SDK 2.0: nessuna seed phrase o passphrase viene mai richiesta all&apos;utente.
                  </p>
                </div>
              </div>
            )}

            {activeTab === 'PI_ADS' && (
              <div className="space-y-2">
                <p className="text-xs text-zinc-400 text-center">
                  Area <strong>Pi Network Ads SDK</strong> collegata al tuo Wallet personale.
                </p>
                <AdRewardHub />
              </div>
            )}

            {activeTab === 'PRIVACY' && (
              <div className="space-y-3">
                <div className="p-4 rounded-2xl bg-zinc-900/70 border border-sky-500/30 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-black text-white">Controllo Privacy &amp; Autorizzazioni</div>
                      <div className="text-[11px] text-zinc-400">
                        Ogni consenso parte disattivato e può essere revocato in qualunque momento.
                      </div>
                    </div>
                  </div>

                  <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-black border border-zinc-800 cursor-pointer">
                    <div>
                      <div className="text-xs font-black text-white">Posizione per ricerca e mappa</div>
                      <div className="text-[11px] text-zinc-400">Richiede il GPS solo quando avvii una ricerca locale</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={privacyState.locationSearchConsent}
                      onChange={(e) => {
                        const next = updatePrivacyConsentState({ locationSearchConsent: e.target.checked });
                        setPrivacyState(next);
                        toast.info(e.target.checked ? 'Posizione ricerca abilitata' : 'Posizione ricerca revocata');
                      }}
                      className="w-4 h-4 accent-[#00ff66] cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-black border border-zinc-800 cursor-pointer">
                    <div>
                      <div className="text-xs font-black text-white">Zona d&apos;incontro in Chat</div>
                      <div className="text-[11px] text-zinc-400">Permette di condividere una zona pubblica concordata in chat</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={privacyState.chatLocationConsent}
                      onChange={(e) => {
                        const next = updatePrivacyConsentState({ chatLocationConsent: e.target.checked });
                        setPrivacyState(next);
                        toast.info(e.target.checked ? 'Condivisione zona chat abilitata' : 'Condivisione zona chat revocata');
                      }}
                      className="w-4 h-4 accent-[#00ff66] cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-black border border-zinc-800 cursor-pointer">
                    <div>
                      <div className="text-xs font-black text-white">Visibilità presenze sul Globo 3D</div>
                      <div className="text-[11px] text-zinc-400">Mostra i segnali presenza utenti sul globo (predefinito: nascosto)</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={privacyState.globePresenceVisible}
                      onChange={(e) => {
                        const next = updatePrivacyConsentState({ globePresenceVisible: e.target.checked });
                        setPrivacyState(next);
                        toast.info(e.target.checked ? 'Presenze sul Globo visibili' : 'Presenze sul Globo nascoste');
                      }}
                      className="w-4 h-4 accent-[#00ff66] cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-black border border-zinc-800 cursor-pointer">
                    <div>
                      <div className="text-xs font-black text-white">Ricorda preferenze su questo dispositivo</div>
                      <div className="text-[11px] text-zinc-400">Disattivato: i dati restano solo nella sessione corrente (RAM)</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={privacyState.rememberPreferences}
                      onChange={(e) => {
                        const next = updatePrivacyConsentState({ rememberPreferences: e.target.checked });
                        setPrivacyState(next);
                        toast.info(
                          e.target.checked
                            ? 'Preferenze memorizzate su questo dispositivo'
                            : 'Modalità non memorizzata attiva (solo sessione RAM)'
                        );
                      }}
                      className="w-4 h-4 accent-[#00ff66] cursor-pointer"
                    />
                  </label>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    clearAllLocalH2WStorage();
                    setPrivacyState(getPrivacyConsentState());
                    setCityInput('');
                    onSaveCity('');
                    toast.success('Tutti i dati locali e i permessi H2W sono stati azzerati.');
                  }}
                  className="w-full py-3 rounded-xl bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/50 text-rose-200 font-black text-xs flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Cancella dati locali H2W e revoca tutto</span>
                </button>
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
