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
  Car,
  BookOpen,
  Navigation,
  Settings,
  Globe,
  EyeOff,
  Compass,
  Lock,
  Radar,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/lib/AuthContext';
import { auth } from '@/lib/firebase';
import {
  getPioneerRewardsState,
  subscribeRewardsState,
  REWARDS_CONFIG,
  PioneerRewardsState,
} from '@/lib/communityRewardsService';
import AdRewardHub from './AdRewardHub';
import { PioneerRewardsHubModal } from './PioneerRewardsHubModal';
import TrackTrickPage from './TrackTrickPage';
import PageHeader from './PageHeader';
import CommercialPlansModal from './CommercialPlansModal';
import VerifiedReviewModal from './VerifiedReviewModal';
import DisappearingAdBanner from './DisappearingAdBanner';
import {
  computeSellerReputation,
  listVerifiedReviews,
  subscribeToVerifiedReviews,
  VerifiedReviewRecord,
} from '@/lib/verifiedReviewsService';
import {
  getPlanLabel,
  getStoredUserEntitlement,
  subscribeToUserEntitlement,
  UserEntitlementState,
} from '@/lib/commercialPlansService';
import {
  getStoredPiIdentitySnapshot,
  PiIdentitySnapshot,
  subscribePiIdentitySnapshot,
} from '@/lib/piIdentityService';

export interface ProfileWalletModalProps {
  isOpen: boolean;
  onClose?: () => void;
  savedCity: string;
  onSaveCity: (city: string) => void;
  onOpenPiVerification: () => void;
  onOpenZoneListings?: () => void;
  onOpenPiHub?: () => void;
  onOpenAuthorship?: () => void;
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
  proximityLabel?: string;
  initialTab?: 'PROFILO' | 'WALLET' | 'PI_ADS' | 'STRUMENTI';
  embedded?: boolean;
  onOpenTrackTrickPage?: () => void;
}

type ProfileSectionKey = 'PUBBLICA' | 'PRIVATA' | 'AD_STREAM' | 'STRUMENTI';

function resolveInitialSection(tab: ProfileWalletModalProps['initialTab']): ProfileSectionKey {
  if (tab === 'PI_ADS') return 'AD_STREAM';
  if (tab === 'WALLET') return 'PRIVATA';
  if (tab === 'STRUMENTI') return 'STRUMENTI';
  return 'PUBBLICA';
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
  proximityLabel = 'Tutto il Mondo',
  initialTab = 'PROFILO',
  embedded = false,
  onOpenTrackTrickPage,
}: ProfileWalletModalProps) {
  const { user } = useAuth();
  const [activeSection, setActiveSection] = useState<ProfileSectionKey>(() =>
    resolveInitialSection(initialTab)
  );
  const [cityInput, setCityInput] = useState(savedCity || '');
  const [rewardsState, setRewardsState] = useState<PioneerRewardsState>(() => getPioneerRewardsState());
  const [showFullRewardsHub, setShowFullRewardsHub] = useState(false);
  const [showTrackTrick, setShowTrackTrick] = useState(false);
  const [showPlansModal, setShowPlansModal] = useState(false);
  const [showReviewsModal, setShowReviewsModal] = useState(false);
  const [verifiedReviews, setVerifiedReviews] = useState<VerifiedReviewRecord[]>(() =>
    listVerifiedReviews()
  );
  const [entitlement, setEntitlement] = useState<UserEntitlementState>(() =>
    getStoredUserEntitlement(user?.id)
  );
  const [piIdentity, setPiIdentity] = useState<PiIdentitySnapshot>(() =>
    getStoredPiIdentitySnapshot()
  );

  useEffect(() => {
    if (!isOpen && !embedded) return;
    setActiveSection(resolveInitialSection(initialTab));
    setCityInput(savedCity || user?.city || '');
    setRewardsState(getPioneerRewardsState());
    setVerifiedReviews(listVerifiedReviews());
    setEntitlement(getStoredUserEntitlement(user?.id));
    setPiIdentity(getStoredPiIdentitySnapshot());
    const unsubRewards = subscribeRewardsState((next) => setRewardsState(next));
    const unsubReviews = subscribeToVerifiedReviews((items) => setVerifiedReviews(items));
    const unsubEntitlement = subscribeToUserEntitlement(user?.id, (next) => setEntitlement(next));
    const unsubIdentity = subscribePiIdentitySnapshot((next) => setPiIdentity(next));
    return () => {
      unsubRewards();
      unsubReviews();
      unsubEntitlement();
      unsubIdentity();
    };
  }, [isOpen, embedded, initialTab, savedCity, user?.city, user?.id]);

  if (!isOpen && !embedded) return null;

  const currentPiBalance = Number(rewardsState.piBalance || 0);
  const merchantPiBalance = Number(rewardsState.merchantPiBalance || 0);
  const displayName = user?.name || 'Utente Have2Want';
  const displayHandle = user?.username || '@utente_locale';
  const cleanHandle = displayHandle.replace(/^@/, '');
  const isVerifiedPioneer = Boolean(user?.verified_pioneer && piIdentity.piAccountAuthenticated);
  const firebaseUid = auth?.currentUser?.uid || null;
  const sellerReputation = computeSellerReputation(cleanHandle, verifiedReviews);

  const handleSaveCitySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = cityInput.trim();
    onSaveCity(cleaned);
    toast.success(
      cleaned ? `Zona salvata nel profilo: ${cleaned}` : 'Zona del profilo rimossa'
    );
  };

  const hasTools = Boolean(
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
            ? 'w-full h-full flex items-start justify-center px-3 pb-4 sm:px-6 bg-black overflow-y-auto'
            : 'fixed inset-0 z-50 pt-14 flex items-start justify-center p-3 sm:p-5 bg-black/90 backdrop-blur-md overflow-y-auto'
        }
      >
        <div className="relative w-full max-w-3xl bg-black rounded-2xl overflow-hidden flex flex-col text-white border-0">
          {!embedded && (
            <div className="flex items-center justify-between pr-4 border-b border-zinc-900">
              <PageHeader icon={<User className="w-4 h-4" />} title="Profilo & Wallet" />
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="p-2 text-zinc-300 hover:text-white cursor-pointer"
                  aria-label="Chiudi Profilo"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          {/* Separazione netta Sezione Pubblica vs Sezione Privata & Protetta + AdStreamManager */}
          <div className="px-4 py-2.5 border-b border-zinc-900 bg-black flex flex-wrap gap-5">
            <button
              type="button"
              onClick={() => setActiveSection('PUBBLICA')}
              className={`pb-1.5 text-xs font-black flex items-center gap-1.5 cursor-pointer border-b-2 transition-colors ${
                activeSection === 'PUBBLICA'
                  ? 'border-[#00ff66] text-[#00ff66]'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Sezione Pubblica</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection('PRIVATA')}
              className={`pb-1.5 text-xs font-black flex items-center gap-1.5 cursor-pointer border-b-2 transition-colors ${
                activeSection === 'PRIVATA'
                  ? 'border-amber-400 text-amber-300'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Privata &amp; Protetta</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection('AD_STREAM')}
              className={`pb-1.5 text-xs font-black flex items-center gap-1.5 cursor-pointer border-b-2 transition-colors ${
                activeSection === 'AD_STREAM'
                  ? 'border-emerald-400 text-emerald-300'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <PlayCircle className="w-3.5 h-3.5" />
              <span>AdStreamManager</span>
            </button>

            {hasTools && (
              <button
                type="button"
                onClick={() => setActiveSection('STRUMENTI')}
                className={`pb-1.5 text-xs font-black flex items-center gap-1.5 cursor-pointer border-b-2 transition-colors ${
                  activeSection === 'STRUMENTI'
                    ? 'border-sky-400 text-sky-300'
                    : 'border-transparent text-zinc-400 hover:text-white'
                }`}
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>Strumenti</span>
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            <DisappearingAdBanner placement="wallet_profilo" />
            {/* =====================================================
                1. SEZIONE PUBBLICA (profilo visibile, zona, scambi)
               ===================================================== */}
            {activeSection === 'PUBBLICA' && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-zinc-950 border-0 flex items-center justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-[#00ff66]">
                      Profilo Pubblico Creatore &amp; Scambi
                    </div>
                    <div className="text-base font-black text-white truncate">{displayName}</div>
                    <div className="text-xs text-zinc-400 font-mono truncate">{displayHandle}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowReviewsModal(true)}
                      className="text-xs font-black text-[#00ff66] flex items-center justify-end gap-1 cursor-pointer hover:underline"
                    >
                      <Award className="w-4 h-4" />
                      <span>
                        {sellerReputation.averageStars !== null
                          ? `${sellerReputation.averageStars.toFixed(1)} (${sellerReputation.totalReviews})`
                          : 'Nessuna recensione'}
                      </span>
                    </button>
                    <div className="text-[10px] text-zinc-500">
                      Recensioni verificate ({sellerReputation.totalReviews})
                    </div>
                  </div>
                </div>

                {/* Zona pubblica per annunci locali */}
                <form
                  onSubmit={handleSaveCitySubmit}
                  className="p-4 rounded-xl bg-zinc-950 border-0 space-y-3"
                >
                  <div className="flex items-center gap-2 text-xs font-black text-[#00ff66]">
                    <MapPin className="w-4 h-4" />
                    <span>Zona pubblica di riferimento</span>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={cityInput}
                      onChange={(e) => setCityInput(e.target.value)}
                      placeholder="Città (es. Milano, Roma, Madrid...)"
                      className="flex-1 px-3 py-2 rounded-lg bg-zinc-900 border-0 text-xs sm:text-sm text-white placeholder-zinc-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-xs cursor-pointer shrink-0"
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
                      className="w-full py-2 rounded-xl bg-zinc-950 hover:bg-zinc-900 text-sky-300 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Annunci a {savedCity}</span>
                    </button>
                  )}
                </form>

                {(onOpenPiHub || onOpenAuthorship) && (
                  <div className="flex flex-wrap gap-2">
                    {onOpenPiHub && (
                      <button
                        type="button"
                        onClick={onOpenPiHub}
                        className="flex-1 min-w-[160px] py-2.5 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-amber-300 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Zap className="w-3.5 h-3.5" />
                        <span>Pi Studio Hub</span>
                      </button>
                    )}
                    {onOpenAuthorship && (
                      <button
                        type="button"
                        onClick={onOpenAuthorship}
                        className="flex-1 min-w-[160px] py-2.5 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Award className="w-3.5 h-3.5 text-amber-300" />
                        <span>Crediti</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* =====================================================
                2. SEZIONE PRIVATA & PROTETTA (Portafoglio, Credenziali,
                   TrackTrick privato — solo SDK ufficiali Pi / Firebase Auth)
               ===================================================== */}
            {activeSection === 'PRIVATA' && (
              <div className="space-y-4">
                <div className="p-3 rounded-xl bg-zinc-950 border-0 flex items-center gap-2 text-xs text-amber-200">
                  <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>
                    Area isolata e non accessibile da altri utenti: gestita solo tramite SDK ufficiali Pi Network &amp; Firebase Auth.
                  </span>
                </div>

                {/* Credenziali SDK ufficiali & Separazione Identità / KYC / Transazioni */}
                <div className="p-4 rounded-xl bg-zinc-950 border-0 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-xs font-black text-white flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-[#00ff66]" />
                        <span>Identità Pi Network &amp; Stato Verifiche</span>
                      </div>
                      <div className="text-[11px] font-mono text-zinc-400">
                        Account Pi (/v2/me):{' '}
                        {piIdentity.piAccountAuthenticated
                          ? `Autenticato (@${piIdentity.username || cleanHandle})`
                          : 'Non autenticato'}{' '}
                        · Firebase UID: {firebaseUid ? `${firebaseUid.slice(0, 8)}…` : 'Sessione locale'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (!embedded && onClose) onClose();
                        onOpenPiVerification();
                      }}
                      className="px-4 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border-0 text-amber-300 text-xs font-black flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>{isVerifiedPioneer ? 'Stato Pi SDK' : 'Accedi con Pi SDK'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                    <div className="p-2.5 rounded-lg bg-black border-0">
                      <div className="text-zinc-500">1. Identità Pi</div>
                      <div className="font-bold text-white mt-0.5">
                        {piIdentity.piAccountAuthenticated ? 'Autenticato via Pi SDK' : 'Ospite / Non autenticato'}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-black border-0">
                      <div className="text-zinc-500">2. KYC Ufficiale</div>
                      <div className="font-bold text-amber-300 mt-0.5">
                        {piIdentity.kycAttestationLabel}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-black border-0">
                      <div className="text-zinc-500">3. Transazioni Verificate</div>
                      <div className="font-bold text-[#00ff66] font-mono mt-0.5">
                        {piIdentity.transactionsVerifiedCount} completate
                      </div>
                    </div>
                  </div>

                  {piIdentity.isDemoSession && (
                    <div className="text-[11px] text-amber-300 bg-zinc-900 border-0 rounded-lg px-2.5 py-1.5">
                      Sessione di anteprima / dimostrativa separata da identità e ordini reali.
                    </div>
                  )}
                </div>

                {/* Piano Commerciale HAVE2WANT (BASE 5 π / VIP 25 π / PREMIUM 50 π) */}
                <div className="p-4 rounded-xl bg-zinc-950 border-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-xs font-black text-white flex items-center gap-1.5">
                      <Coins className="w-4 h-4 text-[#00ff66]" />
                      <span>Piano Strumenti HAVE2WANT: {getPlanLabel(entitlement.activePlan)}</span>
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Sblocca funzionalità di analisi e comparazione (BASE 5 π · VIP 25 π · PREMIUM 50 π). Nessuna influenza sui risultati.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPlansModal(true)}
                    className="px-4 py-2 rounded-lg bg-[#00ff66] hover:bg-[#00e65c] text-black text-xs font-black cursor-pointer shrink-0"
                  >
                    Gestisci Piani
                  </button>
                </div>

                {/* Wallet Pi Non-Custodial privato */}
                <div className="p-4 rounded-xl bg-zinc-950 border-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                      <Wallet className="w-4 h-4" />
                      <span>Portafoglio Pi Privato</span>
                    </div>
                    <div className="text-2xl font-black font-mono text-white mt-1">
                      {currentPiBalance.toFixed(4)} π
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Vetrina commerciante: {merchantPiBalance.toFixed(2)} π · Soglia {REWARDS_CONFIG.MIN_WITHDRAWAL_PI} π
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowFullRewardsHub(true)}
                    className="px-4 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-black font-black text-xs flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <ArrowDownToLine className="w-4 h-4" />
                    <span>Preleva / Gestisci</span>
                  </button>
                </div>

                {/* Indirizzo Pi privato */}
                <div className="p-3.5 rounded-xl bg-zinc-950 border-0 text-xs">
                  <div className="text-[10px] font-bold uppercase text-zinc-400">Indirizzo Wallet Pi Non-Custodial</div>
                  <div className="font-mono text-amber-200 break-all mt-1">
                    {rewardsState.pioneerWalletAddress || 'Non configurato'}
                  </div>
                </div>

                {/* TrackTrick AI privato utente */}
                <button
                  type="button"
                  onClick={() =>
                    onOpenTrackTrickPage ? onOpenTrackTrickPage() : setShowTrackTrick(true)
                  }
                  className="w-full p-3.5 rounded-xl bg-zinc-950 hover:bg-zinc-900 border-0 flex items-center justify-between cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 text-left">
                    <Radar className="w-5 h-5 text-[#00ff66] shrink-0" />
                    <div>
                      <div className="text-xs font-black text-white">TrackTrick AI (Privato)</div>
                      <div className="text-[11px] text-zinc-400">Analisi riservata costi nascosti, anomalie e alert</div>
                    </div>
                  </div>
                  <span className="text-xs font-black text-[#00ff66]">Apri →</span>
                </button>
              </div>
            )}

            {/* =====================================================
                3. SUPPORTO PI ADS (Ricavo Piattaforma · Uso Gratuito)
               ===================================================== */}
            {activeSection === 'AD_STREAM' && (
              <div className="space-y-3">
                <div className="text-xs font-black text-[#00ff66] uppercase tracking-wider text-center">
                  Supporto Gratuito Piattaforma · Pi Ads SDK
                </div>
                <AdRewardHub />
              </div>
            )}

            {/* =====================================================
                4. STRUMENTI & IMPOSTAZIONI
               ===================================================== */}
            {activeSection === 'STRUMENTI' && (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    onOpenTrackTrickPage ? onOpenTrackTrickPage() : setShowTrackTrick(true)
                  }
                  className="min-h-[48px] p-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-left flex items-center gap-2.5 cursor-pointer"
                >
                  <Radar className="w-4 h-4 text-[#fbbf24] shrink-0" />
                  <span className="text-xs font-bold text-white">TrackTrick AI</span>
                </button>
                {onOpenSearch && (
                  <button
                    type="button"
                    onClick={onOpenSearch}
                    className="min-h-[48px] p-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-left flex items-center gap-2.5 cursor-pointer"
                  >
                    <Search className="w-4 h-4 text-[#00ff66] shrink-0" />
                    <span className="text-xs font-bold text-white">Cerca</span>
                  </button>
                )}
                {onOpenCarpool && (
                  <button
                    type="button"
                    onClick={onOpenCarpool}
                    className="min-h-[48px] p-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-left flex items-center gap-2.5 cursor-pointer"
                  >
                    <Car className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="text-xs font-bold text-white">Carpooling</span>
                  </button>
                )}
                {onOpenGuides && (
                  <button
                    type="button"
                    onClick={onOpenGuides}
                    className="min-h-[48px] p-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-left flex items-center gap-2.5 cursor-pointer"
                  >
                    <BookOpen className="w-4 h-4 text-amber-300 shrink-0" />
                    <span className="text-xs font-bold text-white">Guide</span>
                  </button>
                )}
                {onOpenMeetingPoints && (
                  <button
                    type="button"
                    onClick={onOpenMeetingPoints}
                    className="min-h-[48px] p-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-left flex items-center gap-2.5 cursor-pointer"
                  >
                    <Navigation className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span className="text-xs font-bold text-white">Punti Incontro</span>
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
                    <span className="text-xs font-bold text-white">Backup Drive</span>
                  </button>
                )}
                {onResetWorld && (
                  <button
                    type="button"
                    onClick={onResetWorld}
                    className="min-h-[48px] p-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-left flex items-center gap-2.5 cursor-pointer"
                  >
                    <Globe className="w-4 h-4 text-sky-400 shrink-0" />
                    <span className="text-xs font-bold text-white">Reset Globo</span>
                  </button>
                )}
                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="min-h-[48px] p-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-left flex items-center gap-2.5 cursor-pointer col-span-2"
                  >
                    <Settings className="w-4 h-4 text-zinc-300 shrink-0" />
                    <span className="text-xs font-bold text-white">Impostazioni App</span>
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

      {showTrackTrick && (
        <TrackTrickPage isOpen={true} onClose={() => setShowTrackTrick(false)} />
      )}

      <CommercialPlansModal
        isOpen={showPlansModal}
        onClose={() => setShowPlansModal(false)}
        userUid={user?.id}
        username={cleanHandle}
      />

      <VerifiedReviewModal
        isOpen={showReviewsModal}
        onClose={() => setShowReviewsModal(false)}
        sellerUsername={cleanHandle}
        currentUsername={cleanHandle}
        currentUid={user?.id || firebaseUid || undefined}
      />
    </>
  );
}
