import React, { useState, useEffect } from 'react';
import { X, Globe2, PhoneCall } from 'lucide-react';
import {
  WORLD_EMERGENCY_SERVICES,
  CountryEmergencyNumbers,
  getEmergencyServicesForCountry,
} from '@/lib/externalGatewayServices';
import photo112 from '@/assets/images/emergency_photo_112_1796828471229.jpg';
import photoPolice from '@/assets/images/emergency_photo_police_1796828471482.jpg';
import photoAmbulance from '@/assets/images/emergency_photo_ambulance_1796828471244.jpg';
import photoFire from '@/assets/images/emergency_photo_fire_1796828471108.jpg';
import photoRoadside from '@/assets/images/emergency_roadside_1796831877646.jpg';
import photoCoastguard from '@/assets/images/emergency_coastguard_1796831877352.jpg';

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

  const [selectedCountryCode, setSelectedCountryCode] = useState(() => resolveCode(defaultCountryCode));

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

  const isItaly = selectedCountryCode === 'IT';
  const isUSA = selectedCountryCode === 'US' || selectedCountryCode === 'CA';

  const photoCards = [
    {
      id: 'universal',
      label: '112 Emergenza Unica',
      number: activeServices.universalEmergency || '112',
      image: photo112,
      badge: 'SOS',
    },
    {
      id: 'police',
      label: isItaly ? 'Polizia · Carabinieri' : 'Polizia',
      number: isItaly ? '113' : (activeServices.police || activeServices.universalEmergency),
      image: photoPolice,
      badge: isItaly ? '113' : 'POLICE',
    },
    {
      id: 'ambulance',
      label: isItaly ? 'Ambulanza · 118' : 'Soccorso Sanitario',
      number: isItaly ? '118' : (activeServices.medicalEmergency || activeServices.universalEmergency),
      image: photoAmbulance,
      badge: isItaly ? '118' : 'MED',
    },
    {
      id: 'firefighters',
      label: isItaly ? 'Vigili del Fuoco · 115' : 'Vigili del Fuoco',
      number: isItaly ? '115' : (activeServices.firefighters || activeServices.universalEmergency),
      image: photoFire,
      badge: isItaly ? '115' : 'FIRE',
    },
    {
      id: 'roadside',
      label: isItaly ? 'Soccorso Stradale ACI' : (isUSA ? 'Soccorso Stradale AAA' : 'Soccorso Stradale'),
      number: isItaly ? '803116' : (isUSA ? '18002224357' : '112'),
      image: photoRoadside,
      badge: isItaly ? '803.116' : 'CAR',
    },
    {
      id: 'coastguard',
      label: isItaly ? 'Guardia Costiera Mare' : 'Soccorso in Mare',
      number: isItaly ? '1530' : (activeServices.universalEmergency || '112'),
      image: photoCoastguard,
      badge: isItaly ? '1530' : 'SEA',
    },
  ];

  const emergencyEntries = Object.entries(WORLD_EMERGENCY_SERVICES);

  return (
    <div
      className={
        embedded
          ? 'w-full h-full flex flex-col items-center p-3 sm:p-5 pb-24 bg-black overflow-y-auto font-sans'
          : 'fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-md animate-fade-in font-sans'
      }
    >
      <div
        className={
          embedded
            ? 'w-full max-w-4xl flex flex-col gap-3'
            : 'w-full max-w-3xl bg-zinc-950 border border-zinc-800 rounded-3xl p-4 sm:p-5 shadow-2xl flex flex-col gap-3 max-h-[92vh] overflow-y-auto'
        }
      >
        {/* Selettore Nazione (36+ Paesi + Standard Internazionale 112) */}
        <div className="flex items-center gap-2">
          <div className="flex-1 flex items-center gap-2 bg-zinc-900 border border-zinc-800 rounded-2xl px-3 py-2">
            <Globe2 className="w-4 h-4 text-red-400 shrink-0" />
            <select
              aria-label="Seleziona Paese Emergenze"
              value={selectedCountryCode}
              onChange={(e) => setSelectedCountryCode(e.target.value)}
              className="flex-1 bg-transparent text-white text-xs sm:text-sm font-bold focus:outline-none cursor-pointer"
            >
              {emergencyEntries.map(([key, item]) => (
                <option key={key} value={key} className="bg-zinc-950 text-white">
                  {item.flag} {item.countryName} ({item.universalEmergency})
                </option>
              ))}
            </select>
          </div>
          {!embedded && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi"
              className="w-10 h-10 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0 border border-zinc-800"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Griglia Fotografica Compatta: Foto Più Piccole e Servizi Completi (Tocco = Chiamata diretta) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
          {photoCards.map((card) => (
            <a
              key={card.id}
              href={`tel:${card.number}`}
              aria-label={`${card.label} ${card.number}`}
              className="group relative h-28 sm:h-32 w-full rounded-2xl overflow-hidden bg-zinc-900 border border-zinc-800 hover:border-red-500 transition-all block shadow-lg cursor-pointer"
            >
              <img
                src={card.image}
                alt={card.label}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/40 to-transparent" />

              <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-red-600/90 text-white text-[10px] font-black font-mono tracking-wider shadow">
                {card.badge}
              </div>

              <div className="absolute bottom-2 inset-x-2.5 flex flex-col justify-end">
                <span className="text-xs sm:text-sm font-black text-white leading-tight truncate drop-shadow">
                  {card.label}
                </span>
                <span className="text-lg sm:text-xl font-black font-mono text-red-400 tracking-tight leading-none mt-0.5 drop-shadow flex items-center gap-1">
                  <PhoneCall className="w-3.5 h-3.5 text-red-400 shrink-0" />
                  <span>{card.number}</span>
                </span>
              </div>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
