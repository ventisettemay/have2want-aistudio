// SPACECRAFT INSPECTOR & FLOTTA 11 SATELLITI – HAVE2WANT PLUS
// Ispezione telemetrica e lancio diretto di tutti gli 11 satelliti confermati senza interruttori ON/OFF superflui.

import React, { useState, useEffect } from 'react';
import {
  X,
  ArrowRight,
  Radio,
  ChevronLeft,
  ChevronRight,
  MapPin,
  RefreshCw,
  AlertTriangle,
  Power,
  SlidersHorizontal
} from 'lucide-react';
import {
  SatelliteId,
  PresetType,
  satelliteEngine,
  INITIAL_SATELLITES_CATALOG
} from '@/lib/satelliteModularEngine';
import {
  CONFIRMED_SATELLITES,
  ConfirmedSatelliteSpec
} from '@/lib/confirmedSatellites';
import {
  SatelliteTelemetry,
  satelliteTelemetryStore,
  formatCoordLat,
  formatCoordLng
} from '@/lib/satelliteTrackingService';

interface SpacecraftInspectorModalProps {
  isOpen: boolean;
  selectedSatelliteId: SatelliteId | string | null;
  onClose: () => void;
  onLaunchChannel: (satelliteId: SatelliteId) => void;
  onSelectSatellite?: (satelliteId: SatelliteId) => void;
  onFocusSatelliteOnGlobe?: (satelliteId: SatelliteId) => void;
  initialTab?: 'INSPECTOR' | 'CONTROLS';
}

function resolveConfirmedSat(id: string | null): ConfirmedSatelliteSpec {
  if (!id) {
    return CONFIRMED_SATELLITES.find((s) => s.id === 'METEO_SAT') || CONFIRMED_SATELLITES[0];
  }
  return (
    CONFIRMED_SATELLITES.find(
      (s) => s.id === id || s.orbitEngineId === id || s.channel === id
    ) || CONFIRMED_SATELLITES[0]
  );
}

export default function SpacecraftInspectorModal({
  isOpen,
  selectedSatelliteId,
  onClose,
  onLaunchChannel,
  onSelectSatellite,
  onFocusSatelliteOnGlobe,
  initialTab = 'INSPECTOR',
}: SpacecraftInspectorModalProps) {
  const [activeTab, setActiveTab] = useState<'INSPECTOR' | 'CONTROLS'>(initialTab);
  const [satelliteStates, setSatelliteStates] = useState<Record<SatelliteId, boolean>>(() => {
    const states: Record<string, boolean> = {};
    INITIAL_SATELLITES_CATALOG.forEach((s) => {
      states[s.id] = satelliteEngine.isSatelliteActive(s.id);
    });
    return states as Record<SatelliteId, boolean>;
  });

  const [telemetryMap, setTelemetryMap] = useState<Record<SatelliteId, SatelliteTelemetry>>(() =>
    satelliteTelemetryStore.getSnapshot(new Date())
  );
  const [isRefreshingTelemetry, setIsRefreshingTelemetry] = useState(false);

  const [currentSatId, setCurrentSatId] = useState<string>(() =>
    resolveConfirmedSat(selectedSatelliteId).id
  );

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, isOpen]);

  useEffect(() => {
    if (selectedSatelliteId) {
      setCurrentSatId(resolveConfirmedSat(selectedSatelliteId).id);
    }
  }, [selectedSatelliteId]);

  useEffect(() => {
    const unsubscribeStates = satelliteEngine.subscribe((states) => {
      setSatelliteStates(states);
    });
    return () => unsubscribeStates();
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const unsubscribeTelemetry = satelliteTelemetryStore.subscribe((snap) => {
      setTelemetryMap(snap);
    });
    satelliteTelemetryStore.refreshAll().catch(() => {});
    const ticker = setInterval(() => {
      setTelemetryMap(satelliteTelemetryStore.getSnapshot(new Date()));
    }, 1000);
    return () => {
      unsubscribeTelemetry();
      clearInterval(ticker);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const currentConfirmed = resolveConfirmedSat(currentSatId);
  const currentEngineSat =
    INITIAL_SATELLITES_CATALOG.find((s) => s.id === currentConfirmed.orbitEngineId) ||
    INITIAL_SATELLITES_CATALOG[0];

  const currentTelemetry = telemetryMap[currentEngineSat.id];
  const isCurrentActive = satelliteStates[currentEngineSat.id] ?? true;

  const currentIndex = CONFIRMED_SATELLITES.findIndex((s) => s.id === currentConfirmed.id);
  const prevSat =
    CONFIRMED_SATELLITES[(currentIndex - 1 + CONFIRMED_SATELLITES.length) % CONFIRMED_SATELLITES.length];
  const nextSat =
    CONFIRMED_SATELLITES[(currentIndex + 1) % CONFIRMED_SATELLITES.length];

  const handleSelect = (sat: ConfirmedSatelliteSpec) => {
    setCurrentSatId(sat.id);
    if (onSelectSatellite) {
      onSelectSatellite(sat.orbitEngineId as SatelliteId);
    }
  };

  const handleManualTelemetryRetry = async () => {
    setIsRefreshingTelemetry(true);
    try {
      const snap = await satelliteTelemetryStore.refreshAll(true);
      setTelemetryMap(snap);
    } finally {
      setIsRefreshingTelemetry(false);
    }
  };

  const totalCount = CONFIRMED_SATELLITES.length;
  const liveTrackedCount = (Object.values(telemetryMap) as SatelliteTelemetry[]).filter(
    (t) => t.status === 'live'
  ).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
      <div
        className="relative w-full max-w-3xl max-h-[92vh] bg-zinc-950 border border-zinc-800 rounded-3xl overflow-hidden shadow-2xl flex flex-col text-white"
        style={{ boxShadow: `0 0 60px -15px ${currentConfirmed.color}35` }}
      >
        {/* HEADER MODALE */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-850 bg-zinc-900/70">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-2xl flex items-center justify-center border text-lg shrink-0"
              style={{
                backgroundColor: `${currentConfirmed.color}15`,
                borderColor: `${currentConfirmed.color}60`,
              }}
            >
              {currentConfirmed.icon}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-zinc-400">
                  {currentEngineSat.category}
                </span>
                <span className="text-zinc-600">·</span>
                <span className="text-[10px] font-bold" style={{ color: currentConfirmed.color }}>
                  {currentEngineSat.codeName}
                </span>
                {currentEngineSat.noradId && (
                  <>
                    <span className="text-zinc-600">·</span>
                    <span className="text-[10px] font-mono text-zinc-400">
                      NORAD {currentEngineSat.noradId}
                    </span>
                  </>
                )}
              </div>
              <h2 className="text-base sm:text-lg font-black tracking-tight text-white">
                {currentConfirmed.name}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab((prev) => (prev === 'INSPECTOR' ? 'CONTROLS' : 'INSPECTOR'))}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'CONTROLS'
                  ? 'bg-[#00ff66] text-black border-[#00ff66]'
                  : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border-zinc-800'
              }`}
              title="Pannello interruttori e preset flotta"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{activeTab === 'CONTROLS' ? 'Telemetria' : 'Preset & ON/OFF'}</span>
            </button>
            <button
              onClick={onClose}
              className="w-9 h-9 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white transition-colors cursor-pointer shrink-0"
              title="Chiudi"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* CORPO MODALE: TELEMETRIA E FLOTTA 11 SATELLITI */}
        <div className="overflow-y-auto p-5 sm:p-6 space-y-6">
          {activeTab === 'CONTROLS' && (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-black uppercase tracking-wider text-[#00ff66]">
                  Controlli Flotta &amp; Preset Orbitali
                </span>
                <button
                  type="button"
                  onClick={() => satelliteEngine.toggleSatellite(currentEngineSat.id)}
                  className={`px-3 py-1 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer border ${
                    isCurrentActive
                      ? 'bg-emerald-950 text-emerald-300 border-emerald-500/50'
                      : 'bg-zinc-950 text-zinc-400 border-zinc-700'
                  }`}
                >
                  <Power className="w-3.5 h-3.5" />
                  <span>{currentConfirmed.name}: {isCurrentActive ? 'ON' : 'OFF'}</span>
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['ACCENDI_TUTTI', 'Accendi Tutti (11)'],
                    ['SOLO_METEO', 'Solo Meteo'],
                    ['SOLO_CHAT', 'Solo Chat'],
                    ['KM0_METEO', 'Km 0 + Meteo'],
                    ['SOLO_MERCATI', 'Solo Mercati'],
                    ['SOLO_TERRITORIO', 'Solo Territorio'],
                    ['SPEGNI_TUTTI', 'Spegni Tutti'],
                  ] as [PresetType, string][]
                ).map(([presetId, label]) => (
                  <button
                    key={presetId}
                    type="button"
                    onClick={() => satelliteEngine.applyPreset(presetId)}
                    className="px-2.5 py-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-[11px] font-bold text-zinc-200 cursor-pointer"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* SCHEDA TELEMETRIA REALE DEL SATELLITE */}
          <div
            className="relative rounded-2xl overflow-hidden border border-zinc-800 p-5 sm:p-6 flex flex-col justify-between bg-gradient-to-b from-zinc-900/80 to-black"
            style={{ borderColor: `${currentConfirmed.color}40` }}
          >
            <div>
              <span className="text-[10px] font-mono font-bold tracking-wider text-zinc-400 uppercase">
                Designazione &amp; Stato Tracciamento Reale
              </span>
              <h3 className="text-xl sm:text-2xl font-black text-white mt-0.5">
                {currentTelemetry?.objectName ||
                  currentEngineSat.officialDesignation ||
                  currentEngineSat.codeName}
              </h3>
              <p className="text-[11px] text-zinc-400 font-medium mt-1">
                {currentEngineSat.isPhysicalSpacecraft
                  ? `Operatore: ${currentTelemetry?.operator || 'Orbita Reale'} • Fonte: ${currentTelemetry?.source || 'CelesTrak GP/OMM'}`
                  : 'Canale applicativo HAVE2WANT'}
              </p>
            </div>

            {/* TELEMETRIA ORBITALE IN TEMPO REALE */}
            <div className="mt-4">
              {currentTelemetry?.status === 'live' ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="p-3 rounded-xl bg-black/70 border border-zinc-800">
                    <div className="text-[10px] font-mono uppercase text-zinc-400">Latitudine Reale</div>
                    <div className="text-sm font-black text-[#00ff66] mt-0.5 font-mono">
                      {formatCoordLat(currentTelemetry.lat)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-black/70 border border-zinc-800">
                    <div className="text-[10px] font-mono uppercase text-zinc-400">Longitudine Reale</div>
                    <div className="text-sm font-black text-[#00ff66] mt-0.5 font-mono">
                      {formatCoordLng(currentTelemetry.lng)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-black/70 border border-zinc-800">
                    <div className="text-[10px] font-mono uppercase text-zinc-400">Quota Orbitale</div>
                    <div className="text-sm font-black text-sky-300 mt-0.5 font-mono">
                      {typeof currentTelemetry.altitudeKm === 'number'
                        ? `${currentTelemetry.altitudeKm.toFixed(1)} km`
                        : 'N/D'}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-black/70 border border-zinc-800">
                    <div className="text-[10px] font-mono uppercase text-zinc-400">Velocità &amp; Orbita</div>
                    <div className="text-sm font-black text-white mt-0.5 font-mono">
                      {typeof currentTelemetry.velocityKms === 'number'
                        ? `${currentTelemetry.velocityKms.toFixed(2)} km/s`
                        : 'N/D'}
                    </div>
                  </div>
                  <div className="col-span-2 sm:col-span-4 px-3 py-2 rounded-xl bg-emerald-950/30 border border-emerald-500/25 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-zinc-300">
                    <span>
                      📡 NORAD CATNR: <strong className="text-white">{currentTelemetry.noradId}</strong> • Propagatore:{' '}
                      <strong className="text-sky-300">
                        {currentTelemetry.propagationModel || 'SGP4/SDP4 (satellite.js)'}
                      </strong>{' '}
                      • Regime: <strong className="text-emerald-300">{currentTelemetry.orbitRegime}</strong> •
                      Inclinazione:{' '}
                      <strong className="text-white">{currentTelemetry.inclinationDeg?.toFixed(2)}°</strong> • Periodo:{' '}
                      <strong className="text-white">{currentTelemetry.periodMinutes?.toFixed(1)} min</strong>
                    </span>
                    <span className="text-emerald-400">
                      Agg.{' '}
                      {currentTelemetry.computedAtIso
                        ? new Date(currentTelemetry.computedAtIso).toLocaleTimeString('it-IT')
                        : 'Live'}
                    </span>
                  </div>
                </div>
              ) : currentTelemetry?.status === 'logical_channel' ? (
                <div className="p-3 rounded-xl bg-zinc-900/70 border border-amber-500/30 flex items-center gap-2.5 text-xs text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  <div>
                    <span className="font-bold text-white">Canale Logico Territoriale</span>
                    <span className="text-[11px] text-zinc-300">
                      {' '}
                      — {currentTelemetry.unavailableReason}
                    </span>
                  </div>
                </div>
              ) : currentTelemetry?.status === 'loading' ? (
                <div className="p-3.5 rounded-xl bg-zinc-900/80 border border-sky-500/30 flex items-center justify-between gap-3 text-xs text-sky-200">
                  <div className="flex items-center gap-2">
                    <RefreshCw className="w-4 h-4 text-sky-400 animate-spin" />
                    <span>
                      Caricamento elementi orbitali reali CelesTrak GP/OMM (NORAD {currentEngineSat.noradId})...
                    </span>
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-red-950/30 border border-red-500/35 flex flex-wrap items-center justify-between gap-3 text-xs text-red-200">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-white">Dati orbitali non disponibili</div>
                      <p className="text-[11px] text-zinc-300 mt-0.5">
                        {currentTelemetry?.unavailableReason ||
                          'Elementi CelesTrak momentaneamente non raggiungibili.'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleManualTelemetryRetry}
                    disabled={isRefreshingTelemetry}
                    className="px-3 py-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 border border-red-400/40 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingTelemetry ? 'animate-spin' : ''}`} />
                    <span>Riprova CelesTrak</span>
                  </button>
                </div>
              )}
            </div>

            {/* RUOLO APPLICATIVO H2W */}
            <div className="mt-4 pt-4 border-t border-zinc-800/80">
              <div className="flex items-center gap-2 mb-1">
                <Radio className="w-4 h-4" style={{ color: currentConfirmed.color }} />
                <span className="text-xs font-bold uppercase tracking-wider text-white">
                  Funzione Operativa HAVE2WANT
                </span>
              </div>
              <p className="text-xs text-zinc-300 leading-relaxed">
                {currentConfirmed.shortDescription}
              </p>
            </div>

            {/* PULSANTI AZIONE: COLLEGAMENTO GLOBO 3D + LANCIO CANALE */}
            <div className="mt-4 flex flex-col sm:flex-row gap-2.5">
              {onFocusSatelliteOnGlobe && (
                <button
                  type="button"
                  disabled={
                    currentTelemetry?.status !== 'live' &&
                    currentTelemetry?.status !== 'logical_channel'
                  }
                  onClick={() => {
                    onClose();
                    onFocusSatelliteOnGlobe(currentEngineSat.id);
                  }}
                  className={`sm:flex-1 py-3 px-4 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 border transition-all ${
                    currentTelemetry?.status === 'live' ||
                    currentTelemetry?.status === 'logical_channel'
                      ? 'bg-zinc-900 hover:bg-zinc-800 text-white border-zinc-700 hover:border-[#00ff66] cursor-pointer'
                      : 'bg-zinc-950 text-zinc-500 border-zinc-800 cursor-not-allowed'
                  }`}
                >
                  <MapPin className="w-4 h-4 text-[#00ff66]" />
                  <span>
                    {currentTelemetry?.status === 'live' ||
                    currentTelemetry?.status === 'logical_channel'
                      ? 'Mostra Posizione sul Globo 3D'
                      : 'Posizione 3D in caricamento'}
                  </span>
                </button>
              )}

              <button
                onClick={() => {
                  onClose();
                  onLaunchChannel(currentConfirmed.id as SatelliteId);
                }}
                className="sm:flex-1 py-3 px-4 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-98 shadow-lg"
                style={{
                  backgroundColor: currentConfirmed.color,
                  color: '#000000',
                }}
              >
                <span>Apri Canale {currentConfirmed.name}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* NAVIGAZIONE RAPIDA TRA TUTTI GLI 11 SATELLITI */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider">
                Flotta Completa ({totalCount} Satelliti • {liveTrackedCount}/{totalCount} Tracciati Live CelesTrak SGP4)
              </span>
              <div className="flex items-center gap-1 text-xs">
                <button
                  onClick={() => handleSelect(prevSat)}
                  className="p-1 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
                  title="Precedente"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="text-[10px] font-mono font-bold px-1 text-zinc-400">
                  {currentIndex + 1} / {totalCount}
                </span>
                <button
                  onClick={() => handleSelect(nextSat)}
                  className="p-1 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
                  title="Successivo"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-4 gap-2">
              {CONFIRMED_SATELLITES.map((s) => {
                const isSelected = s.id === currentConfirmed.id;
                const t = telemetryMap[s.orbitEngineId as SatelliteId];
                return (
                  <button
                    key={s.id}
                    onClick={() => handleSelect(s)}
                    className={`p-2 rounded-xl border flex flex-col items-center gap-1 transition-all cursor-pointer text-left ${
                      isSelected
                        ? 'border-white bg-zinc-850 shadow-md scale-102'
                        : 'border-zinc-850 bg-zinc-900/60 hover:bg-zinc-800'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span className="text-base">{s.icon}</span>
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          t?.status === 'logical_channel'
                            ? 'bg-amber-400'
                            : t?.status === 'live'
                              ? 'bg-emerald-400 shadow-[0_0_6px_#10b981]'
                              : t?.status === 'loading'
                                ? 'bg-sky-400'
                                : 'bg-red-500'
                        }`}
                      />
                    </div>
                    <span className="text-[11px] font-bold text-white w-full break-words leading-snug">
                      {s.name}
                    </span>
                    <span className="text-[9px] font-mono text-zinc-400 w-full">
                      {t?.status === 'live'
                        ? `${formatCoordLat(t.lat)} · ${t.altitudeKm?.toFixed(0)}km`
                        : t?.status === 'logical_channel'
                          ? 'Canale logico'
                          : t?.status === 'loading'
                            ? 'Caricamento...'
                            : 'Dati N/D'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
