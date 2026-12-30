import React, { useState, useEffect } from 'react';
import {
  PhoneCall,
  ShieldAlert,
  HeartPulse,
  Flame,
  UserCheck,
  ExternalLink,
  X,
  ChevronRight,
  Globe2,
  Lock,
} from 'lucide-react';
import {
  WORLD_EMERGENCY_SERVICES,
  CountryEmergencyNumbers,
  getEmergencyServicesForCountry,
} from '@/lib/externalGatewayServices';
import { toSafeExternalUrl } from '@/lib/urlSafety';
import PageHeader from './PageHeader';
import DisappearingAdBanner from './DisappearingAdBanner';

import emergenzaUnicaImg from '@/assets/images/soccorso_emergenza_unica_1798653117784.jpg';
import sanitarioImg from '@/assets/images/soccorso_sanitario_ambulanza_1798653118196.jpg';
import poliziaImg from '@/assets/images/soccorso_polizia_ordine_1798653118490.jpg';
import vigiliFuocoImg from '@/assets/images/soccorso_vigili_fuoco_1798653119223.jpg';
import antiviolenzaImg from '@/assets/images/soccorso_antiviolenza_ascolto_1798653117755.jpg';

interface WorldEmergencyModalProps {
  isOpen: boolean;
  onClose?: () => void;
  defaultCountryCode?: string;
  embedded?: boolean;
}

export default function WorldEmergencyModal({
  isOpen,
  onClose,
  defaultCountryCode = 'GLOBAL',
  embedded = false,
}: WorldEmergencyModalProps) {
  const resolveCode = (raw?: string) => {
    const upper = String(raw || '').trim().toUpperCase();
    return WORLD_EMERGENCY_SERVICES[upper] ? upper : 'DEFAULT';
  };

  const [selectedCountryCode, setSelectedCountryCode] = useState(() =>
    resolveCode(defaultCountryCode)
  );

  useEffect(() => {
    if (isOpen || embedded) {
      setSelectedCountryCode(resolveCode(defaultCountryCode));
    }
  }, [isOpen, embedded, defaultCountryCode]);

  if (!isOpen && !embedded) return null;

  const activeServices: CountryEmergencyNumbers =
    selectedCountryCode === 'DEFAULT'
      ? WORLD_EMERGENCY_SERVICES.DEFAULT
      : getEmergencyServicesForCountry(selectedCountryCode);

  const emergencyEntries = Object.entries(WORLD_EMERGENCY_SERVICES);

  const cards = [
    {
      id: 'medical',
      href: `tel:${activeServices.medicalEmergency}`,
      title: `Soccorso Sanitario / Ambulanza (${activeServices.medicalEmergency})`,
      subtitle: 'Pronto intervento medico 24/7',
      image: sanitarioImg,
      imageAlt: 'Ambulanza di soccorso sanitario davanti al pronto soccorso',
      icon: <HeartPulse className="w-4 h-4 text-emerald-300" aria-hidden="true" />,
      fallbackGradient: 'from-emerald-950 via-zinc-900 to-zinc-950',
      number: activeServices.medicalEmergency,
    },
    {
      id: 'police',
      href: `tel:${activeServices.police}`,
      title: `Polizia / Carabinieri (${activeServices.police})`,
      subtitle: 'Sicurezza pubblica e ordine',
      image: poliziaImg,
      imageAlt: 'Auto delle forze dell’ordine in servizio sul territorio',
      icon: <ShieldAlert className="w-4 h-4 text-sky-300" aria-hidden="true" />,
      fallbackGradient: 'from-sky-950 via-zinc-900 to-zinc-950',
      number: activeServices.police,
    },
    {
      id: 'fire',
      href: `tel:${activeServices.firefighters}`,
      title: `Vigili del Fuoco (${activeServices.firefighters})`,
      subtitle: 'Soccorso tecnico urgente, incendi e allagamenti',
      image: vigiliFuocoImg,
      imageAlt: 'Vigili del fuoco accanto al mezzo di soccorso',
      icon: <Flame className="w-4 h-4 text-amber-300" aria-hidden="true" />,
      fallbackGradient: 'from-amber-950 via-zinc-900 to-zinc-950',
      number: activeServices.firefighters,
    },
    {
      id: 'helpline',
      href: `tel:${activeServices.crisisOrWomenHelpline}`,
      title: `Centro Antiviolenza & Ascolto (${activeServices.crisisOrWomenHelpline})`,
      subtitle: 'Numero gratuito, anonimo e protetto',
      image: antiviolenzaImg,
      imageAlt: 'Spazio tranquillo e riservato per ascolto e supporto',
      icon: <UserCheck className="w-4 h-4 text-purple-300" aria-hidden="true" />,
      fallbackGradient: 'from-purple-950 via-zinc-900 to-zinc-950',
      number: activeServices.crisisOrWomenHelpline,
    },
  ];

  return (
    <div
      className={
        embedded
          ? 'w-full h-full flex flex-col items-center p-2 sm:p-5 bg-black overflow-hidden font-sans'
          : 'fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fade-in font-sans'
      }
    >
      <div
        className={
          embedded
            ? 'w-full max-w-2xl flex-1 min-h-0 bg-black border-0 overflow-hidden flex flex-col'
            : 'w-full max-w-lg bg-zinc-950 border-0 overflow-hidden flex flex-col max-h-[90vh]'
        }
      >
        {!embedded && (
          <div className="px-4 py-3 border-0 flex items-center justify-between gap-2">
            <PageHeader
              icon={<PhoneCall className="w-5 h-5 text-red-400" />}
              title="Numeri Utili & Emergenze"
              className="p-0"
            />
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Chiudi emergenze"
                className="w-10 h-10 bg-transparent border-0 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {/* Selettore Nazione (36+ Paesi + Standard Internazionale 112) */}
        <div className="px-4 sm:px-5 py-2.5 bg-zinc-950 border-0 flex items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-slate-400 flex items-center gap-1.5 whitespace-nowrap font-medium">
            <Globe2 className="w-3.5 h-3.5 text-sky-400" /> Nazione:
          </span>
          <select
            value={selectedCountryCode}
            onChange={(e) => setSelectedCountryCode(e.target.value)}
            className="flex-1 min-h-[40px] bg-zinc-900 border-0 rounded-lg text-slate-100 text-xs font-semibold px-3 py-2 focus:outline-none cursor-pointer"
          >
            {emergencyEntries.map(([key, item]) => (
              <option key={key} value={key}>
                {item.flag} {item.countryName} ({item.universalEmergency})
              </option>
            ))}
          </select>
        </div>

        {/* Elenco Numeri a Chiamata Diretta tel: con fotografie reali */}
        <div className="p-4 sm:p-5 space-y-3.5 overflow-y-auto overscroll-y-contain touch-pan-y flex-1 min-h-0">
          <DisappearingAdBanner placement="soccorso" />

          {/* Hero Emergenza Generale Unica */}
          <a
            href={`tel:${activeServices.universalEmergency}`}
            className="group relative block rounded-2xl overflow-hidden bg-gradient-to-br from-red-950 via-zinc-900 to-black min-h-[156px]"
          >
            <img
              src={emergenzaUnicaImg}
              alt="Mezzi di soccorso coordinati per emergenza unica"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/55 to-black/25" />
            <div className="relative z-10 h-full min-h-[156px] p-4 flex flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-3">
                <span className="inline-flex items-center justify-center min-w-[54px] px-3 py-1.5 rounded-xl bg-red-600/95 text-white font-black text-xl tabular-nums shadow-md">
                  {activeServices.universalEmergency}
                </span>
                <span className="min-h-[40px] px-3.5 py-2 rounded-xl bg-red-500 group-hover:bg-red-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 transition-colors">
                  <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" /> Chiama
                </span>
              </div>
              <div>
                <h4 className="text-base font-bold text-white leading-tight">
                  Emergenza Generale Unica
                </h4>
                <p className="text-xs text-slate-200 mt-0.5">
                  Polizia, Ambulanza, Vigili del Fuoco · {activeServices.countryName}
                </p>
              </div>
            </div>
          </a>

          {/* Schede servizi con immagini reali */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {cards.map((card) => (
              <a
                key={card.id}
                href={card.href}
                className={`group relative block rounded-2xl overflow-hidden bg-gradient-to-br ${card.fallbackGradient} min-h-[136px]`}
              >
                <img
                  src={card.image}
                  alt={card.imageAlt}
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/55 to-black/20" />
                <div className="relative z-10 h-full min-h-[136px] p-3.5 flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="w-9 h-9 rounded-xl bg-black/55 backdrop-blur-sm flex items-center justify-center">
                      {card.icon}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-white tabular-nums bg-black/55 backdrop-blur-sm px-2.5 py-1 rounded-lg">
                      {card.number}
                      <ChevronRight className="w-3.5 h-3.5 text-slate-300 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
                    </span>
                  </div>
                  <div>
                    <h4 className="text-xs sm:text-sm font-bold text-white leading-snug">
                      {card.title}
                    </h4>
                    <p className="text-[11px] text-slate-200/90 mt-0.5">{card.subtitle}</p>
                  </div>
                </div>
              </a>
            ))}
          </div>

          {/* Collegamento esterno UFFICIALE Protezione Civile / Portale Emergenze */}
          {toSafeExternalUrl(activeServices.officialEmergencyPortal) && (
            <div className="pt-1">
              <a
                href={toSafeExternalUrl(activeServices.officialEmergencyPortal) ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-slate-200 hover:text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors border-0"
              >
                <span>Portale Istituzionale di Emergenza Ufficiale</span>
                <ExternalLink className="w-3.5 h-3.5 text-sky-400" />
              </a>
            </div>
          )}
        </div>

        {/* Footer Privacy */}
        <div className="p-3.5 bg-black border-t border-zinc-900 text-center">
          <p className="text-[11px] text-slate-500 flex items-center justify-center gap-1.5">
            <Lock className="w-3 h-3 text-emerald-400" /> Chiamata telefonica diretta nativa gestita dalla tua SIM. Nessun dato registrato.
          </p>
        </div>
      </div>
    </div>
  );
}
