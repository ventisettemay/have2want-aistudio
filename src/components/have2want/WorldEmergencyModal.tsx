import React, { useState, useEffect } from 'react';
import {
  PhoneCall,
  ShieldAlert,
  HeartPulse,
  Flame,
  UserCheck,
  ExternalLink,
  X,
  Globe2,
  Lock,
  Anchor,
  Trees,
  Landmark,
  Baby,
  Stethoscope,
  Car,
  FlaskConical,
} from 'lucide-react';
import {
  WORLD_EMERGENCY_SERVICES,
  CountryEmergencyNumbers,
  EmergencyServiceEntry,
  EmergencyVisualKind,
  getEmergencyServicesForCountry,
  resolveEmergencyCountryKey,
} from '@/lib/externalGatewayServices';
import { toSafeExternalUrl } from '@/lib/urlSafety';
import PageHeader from './PageHeader';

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

interface EmergencyVisualMeta {
  image: string;
  imageAlt: string;
  fallbackGradient: string;
  buttonClass: string;
  badgeClass: string;
  icon: React.ReactNode;
}

function getVisualForKind(kind: EmergencyVisualKind): EmergencyVisualMeta {
  switch (kind) {
    case 'universal':
      return {
        image: emergenzaUnicaImg,
        imageAlt: 'Mezzi di soccorso coordinati per emergenza unica',
        fallbackGradient: 'from-red-950 via-zinc-900 to-black',
        buttonClass: 'bg-red-500 hover:bg-red-400 text-slate-950',
        badgeClass: 'bg-red-600/95 text-white',
        icon: <PhoneCall className="w-4 h-4 text-red-300" aria-hidden="true" />,
      };
    case 'medical':
      return {
        image: sanitarioImg,
        imageAlt: 'Ambulanza di soccorso sanitario davanti al pronto soccorso',
        fallbackGradient: 'from-emerald-950 via-zinc-900 to-zinc-950',
        buttonClass: 'bg-emerald-500 hover:bg-emerald-400 text-slate-950',
        badgeClass: 'bg-emerald-600/95 text-white',
        icon: <HeartPulse className="w-4 h-4 text-emerald-300" aria-hidden="true" />,
      };
    case 'non_emergency_medical':
      return {
        image: sanitarioImg,
        imageAlt: 'Servizio di continuità assistenziale e guardia medica',
        fallbackGradient: 'from-teal-950 via-zinc-900 to-zinc-950',
        buttonClass: 'bg-teal-400 hover:bg-teal-300 text-slate-950',
        badgeClass: 'bg-teal-600/95 text-white',
        icon: <Stethoscope className="w-4 h-4 text-teal-300" aria-hidden="true" />,
      };
    case 'poison':
      return {
        image: sanitarioImg,
        imageAlt: 'Centro antiveleni e consulenza tossicologica d’urgenza',
        fallbackGradient: 'from-lime-950 via-zinc-900 to-zinc-950',
        buttonClass: 'bg-lime-400 hover:bg-lime-300 text-slate-950',
        badgeClass: 'bg-lime-700/95 text-white',
        icon: <FlaskConical className="w-4 h-4 text-lime-300" aria-hidden="true" />,
      };
    case 'police':
      return {
        image: poliziaImg,
        imageAlt: 'Auto delle forze dell’ordine in servizio sul territorio',
        fallbackGradient: 'from-sky-950 via-zinc-900 to-zinc-950',
        buttonClass: 'bg-sky-400 hover:bg-sky-300 text-slate-950',
        badgeClass: 'bg-sky-600/95 text-white',
        icon: <ShieldAlert className="w-4 h-4 text-sky-300" aria-hidden="true" />,
      };
    case 'finance':
      return {
        image: poliziaImg,
        imageAlt: 'Polizia economico-finanziaria e soccorso sul territorio',
        fallbackGradient: 'from-indigo-950 via-zinc-900 to-zinc-950',
        buttonClass: 'bg-indigo-400 hover:bg-indigo-300 text-slate-950',
        badgeClass: 'bg-indigo-600/95 text-white',
        icon: <Landmark className="w-4 h-4 text-indigo-300" aria-hidden="true" />,
      };
    case 'fire':
      return {
        image: vigiliFuocoImg,
        imageAlt: 'Vigili del fuoco accanto al mezzo di soccorso',
        fallbackGradient: 'from-amber-950 via-zinc-900 to-zinc-950',
        buttonClass: 'bg-amber-400 hover:bg-amber-300 text-slate-950',
        badgeClass: 'bg-amber-600/95 text-white',
        icon: <Flame className="w-4 h-4 text-amber-300" aria-hidden="true" />,
      };
    case 'coastguard':
      return {
        image: vigiliFuocoImg,
        imageAlt: 'Mezzi di soccorso e guardia costiera per emergenze in mare',
        fallbackGradient: 'from-cyan-950 via-zinc-900 to-zinc-950',
        buttonClass: 'bg-cyan-400 hover:bg-cyan-300 text-slate-950',
        badgeClass: 'bg-cyan-600/95 text-white',
        icon: <Anchor className="w-4 h-4 text-cyan-300" aria-hidden="true" />,
      };
    case 'forest':
      return {
        image: vigiliFuocoImg,
        imageAlt: 'Intervento per emergenza ambientale e incendi boschivi',
        fallbackGradient: 'from-orange-950 via-zinc-900 to-zinc-950',
        buttonClass: 'bg-orange-400 hover:bg-orange-300 text-slate-950',
        badgeClass: 'bg-orange-600/95 text-white',
        icon: <Trees className="w-4 h-4 text-orange-300" aria-hidden="true" />,
      };
    case 'roadside':
      return {
        image: vigiliFuocoImg,
        imageAlt: 'Servizio di soccorso stradale e assistenza veicoli',
        fallbackGradient: 'from-yellow-950 via-zinc-900 to-zinc-950',
        buttonClass: 'bg-yellow-400 hover:bg-yellow-300 text-slate-950',
        badgeClass: 'bg-yellow-600/95 text-white',
        icon: <Car className="w-4 h-4 text-yellow-300" aria-hidden="true" />,
      };
    case 'child':
      return {
        image: antiviolenzaImg,
        imageAlt: 'Linea di aiuto e tutela immediata per bambini e adolescenti',
        fallbackGradient: 'from-pink-950 via-zinc-900 to-zinc-950',
        buttonClass: 'bg-pink-400 hover:bg-pink-300 text-slate-950',
        badgeClass: 'bg-pink-600/95 text-white',
        icon: <Baby className="w-4 h-4 text-pink-300" aria-hidden="true" />,
      };
    case 'helpline':
    default:
      return {
        image: antiviolenzaImg,
        imageAlt: 'Spazio tranquillo e riservato per ascolto e supporto',
        fallbackGradient: 'from-purple-950 via-zinc-900 to-zinc-950',
        buttonClass: 'bg-purple-400 hover:bg-purple-300 text-slate-950',
        badgeClass: 'bg-purple-600/95 text-white',
        icon: <UserCheck className="w-4 h-4 text-purple-300" aria-hidden="true" />,
      };
  }
}

function toDialHref(rawNumber: string): string {
  const cleaned = String(rawNumber || '').replace(/[^0-9+*#]/g, '');
  return `tel:${cleaned}`;
}

export default function WorldEmergencyModal({
  isOpen,
  onClose,
  defaultCountryCode = 'GLOBAL',
  embedded = false,
}: WorldEmergencyModalProps) {
  const [selectedCountryCode, setSelectedCountryCode] = useState<string>(() =>
    resolveEmergencyCountryKey(defaultCountryCode)
  );

  // Sincronizzazione automatica con la nazione attiva nell'intestazione dell'app
  useEffect(() => {
    if (isOpen || embedded) {
      setSelectedCountryCode(resolveEmergencyCountryKey(defaultCountryCode));
    }
  }, [isOpen, embedded, defaultCountryCode]);

  if (!isOpen && !embedded) return null;

  const activeServices: CountryEmergencyNumbers =
    selectedCountryCode === 'DEFAULT'
      ? WORLD_EMERGENCY_SERVICES.DEFAULT
      : getEmergencyServicesForCountry(selectedCountryCode);

  const emergencyEntries = Object.entries(WORLD_EMERGENCY_SERVICES).sort(
    ([keyA, itemA], [keyB, itemB]) => {
      if (keyA === 'DEFAULT') return 1;
      if (keyB === 'DEFAULT') return -1;
      return itemA.countryName.localeCompare(itemB.countryName, 'it');
    }
  );

  const allServices: EmergencyServiceEntry[] = activeServices.services || [];
  const heroService = allServices[0] || null;
  const secondaryServices = allServices.slice(1);
  const heroVisual = heroService ? getVisualForKind(heroService.kind) : null;

  return (
    <div
      className={
        embedded
          ? 'w-full h-full flex flex-col items-center bg-black overflow-hidden font-sans'
          : 'fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fade-in font-sans'
      }
    >
      <div
        className={
          embedded
            ? 'w-full max-w-2xl flex-1 min-h-0 bg-black border-0 overflow-hidden flex flex-col'
            : 'w-full max-w-xl bg-zinc-950 border-0 overflow-hidden flex flex-col max-h-[90vh] rounded-2xl'
        }
      >
        <div className="px-4 py-2.5 border-b border-zinc-900 flex items-center justify-between gap-2 shrink-0 bg-black">
          <PageHeader
            icon={<PhoneCall className="w-4 h-4 text-red-400" />}
            title="Soccorso"
            className="p-0"
          />
          {!embedded && onClose && (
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

        {/* Selettore Nazione sincronizzato con l'intestazione */}
        <div className="px-4 sm:px-5 py-3 bg-zinc-950 border-b border-zinc-900/80 flex items-center justify-between gap-3 shrink-0 min-w-0">
          <label
            htmlFor="soccorso-country-select"
            className="text-xs text-slate-300 flex items-center gap-1.5 whitespace-nowrap font-semibold shrink-0"
          >
            <Globe2 className="w-4 h-4 text-sky-400" aria-hidden="true" /> Nazione:
          </label>
          <select
            id="soccorso-country-select"
            value={selectedCountryCode}
            onChange={(e) => setSelectedCountryCode(e.target.value)}
            className="flex-1 min-w-0 w-full min-h-[42px] bg-zinc-900 border-0 rounded-xl text-slate-100 text-sm font-semibold px-3 py-2 focus:outline-none focus:ring-2 focus:ring-sky-500/60 cursor-pointer truncate"
          >
            {emergencyEntries.map(([key, item]) => (
              <option key={key} value={key}>
                {item.flag} {item.countryName} ({item.services.length} numeri)
              </option>
            ))}
          </select>
        </div>

        {/* Elenco completo numeri reali con schede fotografiche leggibili */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto overscroll-y-contain touch-pan-y flex-1 min-h-0">
          {/* Scheda principale Hero */}
          {heroService && heroVisual && (
            <div
              id={`soccorso-card-${heroService.id}`}
              className={`group relative rounded-2xl overflow-hidden bg-gradient-to-br ${heroVisual.fallbackGradient} min-h-[176px]`}
            >
              <img
                src={heroVisual.image}
                alt={heroVisual.imageAlt}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/65 to-black/30" />
              <div className="relative z-10 h-full min-h-[176px] p-4 sm:p-5 flex flex-col justify-between gap-4">
                <div className="flex items-start justify-between gap-3">
                  <span
                    className={`inline-flex items-center justify-center min-w-[72px] px-3.5 py-2 rounded-xl font-black text-2xl sm:text-3xl tracking-tight tabular-nums shadow-lg ${heroVisual.badgeClass}`}
                  >
                    {heroService.number}
                  </span>
                  <a
                    href={toDialHref(heroService.number)}
                    className={`min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-extrabold flex items-center gap-2 transition-colors shrink-0 shadow-md ${heroVisual.buttonClass}`}
                  >
                    <PhoneCall className="w-4 h-4" aria-hidden="true" />
                    Chiama
                  </a>
                </div>
                <div>
                  <h3 className="text-lg sm:text-xl font-extrabold text-white leading-tight drop-shadow">
                    {heroService.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-100/95 mt-1 leading-snug">
                    {heroService.subtitle} · {activeServices.countryName}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Tutte le altre schede fotografiche dei servizi del Paese */}
          {secondaryServices.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {secondaryServices.map((service) => {
                const visual = getVisualForKind(service.kind);
                return (
                  <div
                    key={service.id}
                    id={`soccorso-card-${service.id}`}
                    className={`group relative rounded-2xl overflow-hidden bg-gradient-to-br ${visual.fallbackGradient} min-h-[184px]`}
                  >
                    <img
                      src={visual.image}
                      alt={visual.imageAlt}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/70 to-black/35" />
                    <div className="relative z-10 h-full min-h-[184px] p-4 flex flex-col justify-between gap-3">
                      <div className="flex items-start justify-between gap-2">
                        <span className="w-9 h-9 rounded-xl bg-black/60 backdrop-blur-sm flex items-center justify-center shrink-0">
                          {visual.icon}
                        </span>
                        <span className="text-xl sm:text-2xl font-black text-white tracking-tight tabular-nums leading-none drop-shadow bg-black/55 backdrop-blur-sm px-2.5 py-1.5 rounded-xl">
                          {service.number}
                        </span>
                      </div>

                      <div className="space-y-2.5">
                        <div>
                          <h4 className="text-sm sm:text-base font-extrabold text-white leading-snug drop-shadow">
                            {service.title}
                          </h4>
                          <p className="text-xs text-slate-200 leading-relaxed mt-1">
                            {service.subtitle}
                          </p>
                        </div>
                        <a
                          href={toDialHref(service.number)}
                          className={`w-full min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition-colors shadow-sm ${visual.buttonClass}`}
                        >
                          <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
                          Chiama {service.number}
                        </a>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Collegamento esterno ufficiale */}
          {toSafeExternalUrl(activeServices.officialEmergencyPortal) && (
            <div className="pt-1">
              <a
                href={toSafeExternalUrl(activeServices.officialEmergencyPortal) ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-slate-200 hover:text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors border-0"
              >
                <span>Portale Istituzionale di Emergenza Ufficiale</span>
                <ExternalLink className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
              </a>
            </div>
          )}
        </div>

        {/* Footer Privacy */}
        <div className="p-3.5 bg-black border-t border-zinc-900 text-center shrink-0">
          <p className="text-[11px] text-slate-400 flex items-center justify-center gap-1.5">
            <Lock className="w-3 h-3 text-emerald-400 shrink-0" aria-hidden="true" /> Chiamata telefonica diretta nativa gestita dalla tua SIM. Nessun dato registrato.
          </p>
        </div>
      </div>
    </div>
  );
}
