import React, { useState } from 'react';
import { Satellite } from 'lucide-react';
import SpacecraftInspectorModal from './SpacecraftInspectorModal';
import { SatelliteId } from '@/lib/satelliteModularEngine';

interface OrbitalSatellitesHubProps {
  currentUser?: any;
  onOpenChat?: (merchantId: string) => void;
  onTogglePolitical?: () => void;
  isPoliticalActive?: boolean;
  onToggleWeather?: () => void;
  isWeatherActive?: boolean;
  onLaunchSatellite?: (satId: SatelliteId) => void;
  onFocusSatelliteOnGlobe?: (satId: SatelliteId) => void;
  onIsolateSatellite?: (satId: SatelliteId) => void;
  onShowAllSatellites?: () => void;
  isolatedSatelliteId?: SatelliteId | null;
  onAddWantListing?: (listing: any) => void;
  showFloatingDock?: boolean;
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  selectedSatelliteId?: SatelliteId | null;
}

export default function OrbitalSatellitesHub({
  onLaunchSatellite,
  onFocusSatelliteOnGlobe,
  onIsolateSatellite,
  onShowAllSatellites,
  isolatedSatelliteId = null,
  showFloatingDock = false,
  isOpen: controlledIsOpen,
  onOpenChange,
  selectedSatelliteId: controlledSelectedSat = null,
}: OrbitalSatellitesHubProps) {
  const [internalIsOpen, setInternalIsOpen] = useState(false);
  const [selectedSatForFleet, setSelectedSatForFleet] = useState<SatelliteId | null>(
    controlledSelectedSat
  );
  const [fleetTab] = useState<'INSPECTOR' | 'CONTROLS'>('INSPECTOR');

  const isFleetModalOpen =
    typeof controlledIsOpen === 'boolean' ? controlledIsOpen : internalIsOpen;

  const setFleetModalOpen = (next: boolean) => {
    if (typeof controlledIsOpen !== 'boolean') {
      setInternalIsOpen(next);
    }
    if (onOpenChange) {
      onOpenChange(next);
    }
  };

  const activeSelectedSat = controlledSelectedSat ?? selectedSatForFleet;

  return (
    <>
      {/* Dock opzionale Flotta 13 Satelliti (disattivo di default per mantenere il Globo pulito) */}
      {showFloatingDock && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-30 flex items-center shrink-0 px-2 py-1.5 rounded-2xl bg-black/75 backdrop-blur-md border border-zinc-800/90 shadow-2xl">
          <button
            id="btn-orbital-satellites-menu"
            type="button"
            onClick={() => {
              setFleetModalOpen(true);
            }}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-black flex items-center gap-2 cursor-pointer transition-all shadow-lg border whitespace-nowrap ${
              isFleetModalOpen
                ? 'bg-[#00ff66] text-black border-[#00ff66] shadow-[#00ff66]/20'
                : 'bg-zinc-950/90 hover:bg-zinc-900 text-white border-zinc-700/80 hover:border-emerald-500/70'
            }`}
            title="Flotta 13 Satelliti: Telemetria Reale, Ispezione 3D e Lancio Canali"
          >
            <Satellite className="w-3.5 h-3.5 text-[#00ff66] shrink-0" />
            <span className="font-black tracking-wide">FLOTTA 13 SATELLITI</span>
          </button>
        </div>
      )}

      {/* 🛰️ MODALE FLOTTA 13 SATELLITI & ISPEZIONE 3D */}
      <SpacecraftInspectorModal
        isOpen={isFleetModalOpen}
        selectedSatelliteId={activeSelectedSat}
        initialTab={fleetTab}
        onClose={() => setFleetModalOpen(false)}
        onLaunchChannel={(satId) => {
          setFleetModalOpen(false);
          if (onLaunchSatellite) {
            onLaunchSatellite(satId);
          }
        }}
        onSelectSatellite={(satId) => setSelectedSatForFleet(satId)}
        onFocusSatelliteOnGlobe={onFocusSatelliteOnGlobe}
        onIsolateSatellite={onIsolateSatellite}
        onShowAllSatellites={onShowAllSatellites}
        isolatedSatelliteId={isolatedSatelliteId}
      />
    </>
  );
}
