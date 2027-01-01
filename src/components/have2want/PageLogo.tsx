import React from 'react';
import {
  Activity,
  ExternalLink,
  Globe2,
  Layers,
  Megaphone,
  MessageCircle,
  Package,
  Radar,
  ShoppingBag,
  Siren,
  Sprout,
  Store,
  Wallet,
} from 'lucide-react';
import { HORIZONTAL_PAGES, type HorizontalPageId } from '@/lib/invertedTNavigation';

interface PageLogoBrand {
  from: string;
  to: string;
  glow: string;
  head: string;
  tail: string;
  tagline: string;
  icon: React.ReactNode;
}

// Marchi con identità grafica propria: simbolo, parola e gradiente dedicati.
const PAGE_LOGOS: Partial<Record<HorizontalPageId, PageLogoBrand>> = {
  // HOME porta il marchio della piattaforma: HAVE2WANT compare solo qui.
  home: {
    from: '#00ff66',
    to: '#0ea5e9',
    glow: 'rgba(0,255,102,0.45)',
    head: 'HAVE2WANT',
    tail: 'PLUS',
    tagline: 'Simply Discreet',
    icon: <Globe2 className="w-4 h-4 text-black" strokeWidth={2.8} />,
  },
  defiance: {
    from: '#f43f5e',
    to: '#a855f7',
    glow: 'rgba(244,63,94,0.45)',
    head: 'Defiance',
    tail: 'Pulse',
    tagline: 'Video & musica',
    icon: <Activity className="w-4 h-4 text-black" strokeWidth={2.8} />,
  },
  tracktrick: {
    from: '#fbbf24',
    to: '#f97316',
    glow: 'rgba(251,191,36,0.45)',
    head: 'Track',
    tail: '& Trick',
    tagline: 'Radar antifrode',
    icon: <Radar className="w-4 h-4 text-black" strokeWidth={2.8} />,
  },
  actionflow: {
    from: '#a3e635',
    to: '#14b8a6',
    glow: 'rgba(163,230,53,0.45)',
    head: 'ActionFlow',
    tail: 'Hub',
    tagline: 'Azioni & app',
    icon: <Layers className="w-4 h-4 text-black" strokeWidth={2.8} />,
  },
};

const PAGE_GLYPHS: Partial<Record<HorizontalPageId, React.ReactNode>> = {
  soccorso: <Siren className="w-4 h-4 text-black" strokeWidth={2.6} />,
  profilo: <Wallet className="w-4 h-4 text-black" strokeWidth={2.6} />,
  pubblicita: <Megaphone className="w-4 h-4 text-black" strokeWidth={2.6} />,
  vetrina_pin: <Store className="w-4 h-4 text-black" strokeWidth={2.6} />,
  chat: <MessageCircle className="w-4 h-4 text-black" strokeWidth={2.6} />,
  home: <Globe2 className="w-4 h-4 text-black" strokeWidth={2.6} />,
  marketplace: <ShoppingBag className="w-4 h-4 text-black" strokeWidth={2.6} />,
  km0: <Sprout className="w-4 h-4 text-black" strokeWidth={2.6} />,
  prodotti_mondo: <Package className="w-4 h-4 text-black" strokeWidth={2.6} />,
  market_esterni: <ExternalLink className="w-4 h-4 text-black" strokeWidth={2.6} />,
};

interface PageLogoProps {
  page: HorizontalPageId;
  compact?: boolean;
  className?: string;
}

/**
 * Nome e simbolo della pagina corrente. Marchio dedicato per DefiancePulse,
 * Track & Trick e ActionFlow Hub, tinta dell'accento per le altre pagine.
 */
export default function PageLogo({ page, compact = false, className = '' }: PageLogoProps) {
  const def = HORIZONTAL_PAGES.find((item) => item.id === page);
  const brand = PAGE_LOGOS[page];
  const accent = def?.accentColor || '#00ff66';
  const label = def?.label || 'HAVE2WANT PLUS';
  const markSize = compact ? 'w-6 h-6' : 'w-7 h-7';

  return (
    <span
      data-page-logo={page}
      className={`inline-flex items-center gap-2 min-w-0 ${className}`}
    >
      <span
        aria-hidden="true"
        className={`${markSize} flex items-center justify-center shrink-0 rounded-md`}
        style={{
          backgroundImage: `linear-gradient(135deg, ${brand?.from ?? accent}, ${brand?.to ?? `${accent}b3`})`,
          boxShadow: `0 0 12px ${brand?.glow ?? `${accent}55`}`,
        }}
      >
        {brand?.icon ?? PAGE_GLYPHS[page]}
      </span>

      <span className="flex flex-col min-w-0 leading-none">
        <span
          className={`truncate font-black tracking-tight ${compact ? 'text-[11px]' : 'text-sm'}`}
          style={{ color: '#ffffff' }}
        >
          {brand ? (
            <>
              {brand.head}
              <span
                className="ml-1"
                style={{
                  backgroundImage: `linear-gradient(90deg, ${brand.from}, ${brand.to})`,
                  WebkitBackgroundClip: 'text',
                  backgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  color: 'transparent',
                }}
              >
                {brand.tail}
              </span>
            </>
          ) : (
            label
          )}
        </span>
        {brand && !compact && (
          <span
            className="mt-1 text-[9px] font-mono uppercase tracking-[0.22em] truncate"
            style={{ color: brand.from }}
          >
            {brand.tagline}
          </span>
        )}
      </span>
    </span>
  );
}
