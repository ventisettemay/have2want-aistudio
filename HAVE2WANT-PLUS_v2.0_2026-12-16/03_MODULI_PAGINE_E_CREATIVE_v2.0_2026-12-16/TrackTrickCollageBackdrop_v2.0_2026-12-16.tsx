import React from 'react';
import { REAL_CATEGORIES_MATRIX } from '@/categories';

import attrezziPhoto from '../08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/attrezzi.jpg';
import alimentariPhoto from '../08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/alimentari.jpg';
import arredoPhoto from '../08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/arredo.jpg';
import immobiliPhoto from '../08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/immobili.jpg';
import autoPhoto from '../08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/auto.jpg';
import techPhoto from '../08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/tech.jpg';
import modaPhoto from '../08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/moda.jpg';
import libriPhoto from '../08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/libri.jpg';
import serviziPhoto from '../08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/servizi.jpg';
import geometriPhoto from '../08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/geometri.jpg';
import avvocatiPhoto from '../08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/avvocati.jpg';
import salutePhoto from '../08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/salute.jpg';
import animaliPhoto from '../08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/animali.jpg';
import voliPhoto from '../08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/voli.jpg';
import assicurazioniPhoto from '../08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/assicurazioni.jpg';
import energiaPhoto from '../08_ASSET_PUBBLICI_E_DOCUMENTI_v2.0_2026-12-16/public/track-trick/energia.jpg';

export type CollageBadgeKind = 'check' | 'cross' | 'question' | 'alert';

interface CollageTileDef {
  id: string;
  categoryKey: string;
  fallbackLabel: string;
  src: string;
  badge: CollageBadgeKind | null;
  positionClass: string;
  badgeCornerClass: string;
  rotateClass: string;
  zClass: string;
}

const categoryLabelMap = new Map(
  REAL_CATEGORIES_MATRIX.map((cat) => [cat.key, cat.label])
);

const COLLAGE_TILES: CollageTileDef[] = [
  // Fascia alta perimetrale (lascia pulito il centro superiore per il logo)
  {
    id: 'attrezzi',
    categoryKey: 'attrezzi_lavoro',
    fallbackLabel: 'Attrezzi & Ferramenta',
    src: attrezziPhoto,
    badge: 'check',
    positionClass: 'top-2 left-2 w-28 h-20 sm:w-40 sm:h-28',
    badgeCornerClass: '-bottom-2 -right-2',
    rotateClass: '-rotate-6',
    zClass: 'z-[2]',
  },
  {
    id: 'alimentari',
    categoryKey: 'alimentari_km0',
    fallbackLabel: 'Km 0 & Alimentari',
    src: alimentariPhoto,
    badge: 'check',
    positionClass: 'top-5 left-[18%] sm:left-[16%] w-24 h-18 sm:w-36 sm:h-24',
    badgeCornerClass: '-top-2 -right-2',
    rotateClass: 'rotate-3',
    zClass: 'z-[1]',
  },
  {
    id: 'arredo',
    categoryKey: 'arredamento_casa',
    fallbackLabel: 'Arredo & Mobili',
    src: arredoPhoto,
    badge: null,
    positionClass: 'top-1 left-[34%] hidden md:block w-32 h-22',
    badgeCornerClass: '-bottom-2 -right-2',
    rotateClass: '-rotate-2',
    zClass: 'z-[1]',
  },
  {
    id: 'immobili',
    categoryKey: 'immobili',
    fallbackLabel: 'Immobili & Edilizia',
    src: immobiliPhoto,
    badge: null,
    positionClass: 'top-1 right-[34%] hidden md:block w-32 h-22',
    badgeCornerClass: '-bottom-2 -left-2',
    rotateClass: 'rotate-2',
    zClass: 'z-[1]',
  },
  {
    id: 'tech',
    categoryKey: 'elettronica_informatica',
    fallbackLabel: 'Tech & Hardware',
    src: techPhoto,
    badge: 'check',
    positionClass: 'top-4 right-[17%] sm:right-[15%] w-24 h-18 sm:w-36 sm:h-24',
    badgeCornerClass: '-bottom-2 -left-2',
    rotateClass: '-rotate-3',
    zClass: 'z-[2]',
  },
  {
    id: 'auto',
    categoryKey: 'auto_moto_veicoli',
    fallbackLabel: 'Auto & Veicoli',
    src: autoPhoto,
    badge: 'alert',
    positionClass: 'top-2 right-2 w-28 h-20 sm:w-40 sm:h-28',
    badgeCornerClass: '-bottom-2 -left-2',
    rotateClass: 'rotate-6',
    zClass: 'z-[3]',
  },

  // Colonna sinistra sfalsata attorno al vuoto centrale scuro
  {
    id: 'geometri',
    categoryKey: 'geometri',
    fallbackLabel: 'Geometri & Rilievi',
    src: geometriPhoto,
    badge: 'question',
    positionClass: 'top-[24%] -left-3 sm:left-3 w-26 h-20 sm:w-40 sm:h-28',
    badgeCornerClass: '-top-2 -right-2',
    rotateClass: 'rotate-4',
    zClass: 'z-[3]',
  },
  {
    id: 'servizi',
    categoryKey: 'servizi_lavoro_buoni',
    fallbackLabel: 'Lavoro & Servizi',
    src: serviziPhoto,
    badge: null,
    positionClass: 'top-[44%] -left-2 sm:left-6 w-24 h-18 sm:w-36 sm:h-24',
    badgeCornerClass: '-bottom-2 -right-2',
    rotateClass: '-rotate-5',
    zClass: 'z-[2]',
  },
  {
    id: 'assicurazioni',
    categoryKey: 'assicurazioni',
    fallbackLabel: 'Assicurazioni & Polizze',
    src: assicurazioniPhoto,
    badge: 'cross',
    positionClass: 'top-[62%] left-1 sm:left-4 w-28 h-20 sm:w-40 sm:h-28',
    badgeCornerClass: '-top-2 -right-2',
    rotateClass: 'rotate-3',
    zClass: 'z-[3]',
  },

  // Colonna destra sfalsata attorno al vuoto centrale scuro
  {
    id: 'avvocati',
    categoryKey: 'avvocati',
    fallbackLabel: 'Avvocati & Contratti',
    src: avvocatiPhoto,
    badge: 'question',
    positionClass: 'top-[23%] -right-3 sm:right-3 w-26 h-20 sm:w-40 sm:h-28',
    badgeCornerClass: '-top-2 -left-2',
    rotateClass: '-rotate-4',
    zClass: 'z-[3]',
  },
  {
    id: 'moda',
    categoryKey: 'abbigliamento_accessori',
    fallbackLabel: 'Abbigliamento & DPI',
    src: modaPhoto,
    badge: null,
    positionClass: 'top-[43%] -right-2 sm:right-6 w-24 h-18 sm:w-36 sm:h-24',
    badgeCornerClass: '-bottom-2 -left-2',
    rotateClass: 'rotate-5',
    zClass: 'z-[2]',
  },
  {
    id: 'voli',
    categoryKey: 'voli',
    fallbackLabel: 'Voli & Viaggi',
    src: voliPhoto,
    badge: 'cross',
    positionClass: 'top-[62%] right-1 sm:right-4 w-28 h-20 sm:w-40 sm:h-28',
    badgeCornerClass: '-top-2 -left-2',
    rotateClass: '-rotate-3',
    zClass: 'z-[3]',
  },

  // Fascia bassa perimetrale
  {
    id: 'libri',
    categoryKey: 'libri_scuola_cultura',
    fallbackLabel: 'Libri & Cultura',
    src: libriPhoto,
    badge: 'check',
    positionClass: 'bottom-3 left-2 sm:left-6 w-28 h-20 sm:w-40 sm:h-28',
    badgeCornerClass: '-top-2 -right-2',
    rotateClass: '-rotate-4',
    zClass: 'z-[3]',
  },
  {
    id: 'animali',
    categoryKey: 'animali',
    fallbackLabel: 'Animali & Veterinaria',
    src: animaliPhoto,
    badge: null,
    positionClass: 'bottom-2 left-[24%] sm:left-[22%] w-24 h-18 sm:w-36 sm:h-24',
    badgeCornerClass: '-top-2 -right-2',
    rotateClass: 'rotate-3',
    zClass: 'z-[2]',
  },
  {
    id: 'salute',
    categoryKey: 'rete_specialisti_supporto',
    fallbackLabel: 'Salute & Specialisti',
    src: salutePhoto,
    badge: 'check',
    positionClass: 'bottom-2 right-[24%] sm:right-[22%] w-24 h-18 sm:w-36 sm:h-24',
    badgeCornerClass: '-top-2 -left-2',
    rotateClass: '-rotate-3',
    zClass: 'z-[2]',
  },
  {
    id: 'energia',
    categoryKey: 'energia',
    fallbackLabel: 'Energia & Bollette',
    src: energiaPhoto,
    badge: 'check',
    positionClass: 'bottom-3 right-2 sm:right-6 w-28 h-20 sm:w-40 sm:h-28',
    badgeCornerClass: '-top-2 -left-2',
    rotateClass: 'rotate-4',
    zClass: 'z-[3]',
  },
];

function VectorStatusBadge({
  kind,
  positionClass,
}: {
  kind: CollageBadgeKind;
  positionClass: string;
}) {
  if (kind === 'check') {
    return (
      <span
        data-badge-kind="check"
        aria-hidden="true"
        className={`absolute ${positionClass} w-7 h-7 rounded-full bg-[#22c55e] border-2 border-black shadow-lg flex items-center justify-center`}
      >
        <svg viewBox="0 0 24 24" className="w-4 h-4 text-black" fill="none">
          <path
            d="M5 12.5l4.5 4.5L19 7.5"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    );
  }

  if (kind === 'cross') {
    return (
      <span
        data-badge-kind="cross"
        aria-hidden="true"
        className={`absolute ${positionClass} w-7 h-7 rounded-full bg-[#ef4444] border-2 border-black shadow-lg flex items-center justify-center`}
      >
        <svg viewBox="0 0 24 24" className="w-4 h-4 text-white" fill="none">
          <path
            d="M6.5 6.5l11 11M17.5 6.5l-11 11"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </svg>
      </span>
    );
  }

  if (kind === 'question') {
    return (
      <span
        data-badge-kind="question"
        aria-hidden="true"
        className={`absolute ${positionClass} w-7 h-7 rounded-full bg-[#0284c7] border-2 border-black shadow-lg flex items-center justify-center`}
      >
        <svg viewBox="0 0 24 24" className="w-4 h-4 text-white" fill="none">
          <path
            d="M9.5 9a2.7 2.7 0 0 1 5.2.9c0 1.8-2.7 2.1-2.7 3.9"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <circle cx="12" cy="17.5" r="1.4" fill="currentColor" />
        </svg>
      </span>
    );
  }

  return (
    <span
      data-badge-kind="alert"
      aria-hidden="true"
      className={`absolute ${positionClass} w-7 h-7 rounded-full bg-[#fbbf24] border-2 border-black shadow-lg flex items-center justify-center`}
    >
      <svg viewBox="0 0 24 24" className="w-4 h-4 text-black" fill="none">
        <path
          d="M12 6.5v7.5"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx="12" cy="17.5" r="1.5" fill="currentColor" />
      </svg>
    </span>
  );
}

export interface TrackTrickCollageBackdropProps {
  dimmed?: boolean;
}

export default function TrackTrickCollageBackdrop({
  dimmed = false,
}: TrackTrickCollageBackdropProps) {
  return (
    <div
      id="track-trick-collage-backdrop"
      data-dimmed={dimmed ? 'true' : 'false'}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden bg-[#060606] select-none"
    >
      {/* Mosaico perimetrale di foto reali a colori legate alle categorie interne */}
      <div
        className={`absolute inset-0 transition-all duration-500 ${
          dimmed ? 'brightness-[0.35] saturate-75 scale-[0.99]' : 'brightness-95 saturate-110 scale-100'
        }`}
      >
        {COLLAGE_TILES.map((tile) => {
          const categoryLabel =
            categoryLabelMap.get(tile.categoryKey) || tile.fallbackLabel;
          return (
            <div
              key={tile.id}
              data-collage-card={tile.id}
              data-category-key={tile.categoryKey}
              className={`absolute ${tile.positionClass} ${tile.rotateClass} ${tile.zClass} rounded-xl border border-white/20 bg-zinc-900 shadow-2xl overflow-visible`}
            >
              <div className="w-full h-full rounded-xl overflow-hidden relative">
                <img
                  src={tile.src}
                  alt={categoryLabel}
                  loading="eager"
                  decoding="async"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 px-1.5 py-0.5 bg-black/75 text-[9px] font-bold text-zinc-100 truncate">
                  {categoryLabel}
                </div>
              </div>

              {tile.badge && (
                <VectorStatusBadge
                  kind={tile.badge}
                  positionClass={tile.badgeCornerClass}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Spazio centrale scuro radiale per la massima leggibilità dell'interfaccia IA */}
      <div
        className={`absolute inset-0 transition-colors duration-500 ${
          dimmed
            ? 'bg-[radial-gradient(ellipse_at_center,rgba(5,5,5,0.96)_0%,rgba(5,5,5,0.88)_48%,rgba(5,5,5,0.78)_100%)]'
            : 'bg-[radial-gradient(ellipse_at_center,rgba(5,5,5,0.94)_0%,rgba(5,5,5,0.78)_44%,rgba(5,5,5,0.32)_100%)]'
        }`}
      />
    </div>
  );
}
