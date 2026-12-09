import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { AuthProvider } from '../src/lib/AuthContext';
import VideoCreator from '../src/components/have2want/VideoCreator';
import CreativeStudio from '../src/components/have2want/CreativeStudio';
import { InvertedTNavigatorOverlay } from '../src/components/have2want/InvertedTPages';
import { HOME_HORIZONTAL_INDEX } from '../src/lib/invertedTNavigation';
import BusinessSponsorModal from '../src/components/have2want/BusinessSponsorModal';
import DefiancePulseHub from '../src/components/have2want/DefiancePulseHub';
import { HomeFeedView } from '../src/components/HomeFeedView';
import { CURRENT_PIONEER } from '../src/data';

describe('FASE 3 — Semplificazione UI, VideoCreator/CreativeStudio, Navigazione ⊥ & Deduplicazione', () => {
  it('VideoCreator uses responsive flex-col md:flex-row layout, preloads media cache, hides embedded header and removes FFmpeg/MediaRecorder jargon', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/VideoCreator.tsx'),
      'utf8'
    );
    expect(src).toContain('flex-col md:flex-row');
    expect(src).toContain('mediaCacheRef');
    expect(src).toContain('currentTimeRef');
    expect(src).not.toContain('FFmpeg');
    expect(src).not.toContain('MediaRecorder + Canvas');
    expect(src).not.toContain('Browser-native');

    const html = renderToStaticMarkup(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(VideoCreator, {
          isOpen: true,
          embedded: true,
          onClose: () => {},
        })
      )
    );
    expect(html).toContain('Crea e Pubblica Video');
    expect(html).not.toContain('FFmpeg');
    expect(html).not.toContain('MediaRecorder + Canvas');
    expect(html).not.toContain('aria-label="Chiudi"');
  });

  it('CreativeStudio uses responsive flex-col md:flex-row layout, hides embedded header and removes AdCreative 1.0 footer', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/CreativeStudio.tsx'),
      'utf8'
    );
    expect(src).toContain('flex-col md:flex-row');
    expect(src).toContain('createdBgUrlRef');
    expect(src).not.toContain('AdCreative 1.0');
    expect(src).not.toContain('Nessuna dipendenza esterna');

    const html = renderToStaticMarkup(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(CreativeStudio, {
          isOpen: true,
          embedded: true,
          onClose: () => {},
        })
      )
    );
    expect(html).toContain('Usa Banner PNG');
    expect(html).not.toContain('AdCreative 1.0');
  });

  it('InvertedTNavigatorOverlay renders unified HUD with prev/next arrows and readable level buttons without L+0 or 6/11 text-[9px] codes', () => {
    const htmlHome = renderToStaticMarkup(
      React.createElement(InvertedTNavigatorOverlay, {
        horizontalIndex: HOME_HORIZONTAL_INDEX,
        verticalLevel: 0,
        onHorizontalChange: () => {},
        onVerticalChange: () => {},
        geoLabel: 'Italia',
      })
    );
    expect(htmlHome).toContain('id="inverted-t-hud"');
    expect(htmlHome).toContain('id="btn-t-home-reset"');
    expect(htmlHome).toContain('id="btn-t-prev-sector"');
    expect(htmlHome).toContain('id="btn-t-next-sector"');
    expect(htmlHome).toContain('id="btn-t-level-0"');
    expect(htmlHome).toContain('id="btn-t-level-1"');
    expect(htmlHome).toContain('id="btn-t-level-2"');
    expect(htmlHome).toContain('id="btn-t-level-3"');
    expect(htmlHome).not.toContain('L+0');
    expect(htmlHome).not.toContain('6/11');
    expect(htmlHome).not.toContain('text-[9px]');

    const htmlSector = renderToStaticMarkup(
      React.createElement(InvertedTNavigatorOverlay, {
        horizontalIndex: 5,
        verticalLevel: 0,
        onHorizontalChange: () => {},
        onVerticalChange: () => {},
      })
    );
    expect(htmlSector).toContain('Marketplace');
    expect(htmlSector).not.toContain('HOME ·');
    expect(htmlSector).not.toContain('6/11');
  });

  it('HomeFeedView removes LIVE PI-BUILD badge and PAGINA technical pill', () => {
    const html = renderToStaticMarkup(
      React.createElement(HomeFeedView, {
        listings: [],
        currentUser: CURRENT_PIONEER,
        onAddListing: () => {},
        onSelectListingForTrade: () => {},
      })
    );
    expect(html).not.toContain('LIVE PI-BUILD');
    expect(html).not.toContain('PAGINA');
    expect(html).toContain('Cosa vuoi fare oggi?');
  });

  it('BusinessSponsorModal & DefiancePulseHub avoid duplicate headers when embedded while preserving DEFIANCE PULSE', () => {
    const sponsorHtml = renderToStaticMarkup(
      React.createElement(BusinessSponsorModal, {
        isOpen: true,
        embedded: true,
        onClose: () => {},
        onAddSponsoredBusiness: () => {},
      })
    );
    expect(sponsorHtml).not.toContain('Sponsorizza Attività');

    const pulseHtml = renderToStaticMarkup(
      React.createElement(DefiancePulseHub, {
        isOpen: true,
        embedded: true,
        currentCountryCode: 'IT',
      })
    );
    expect(pulseHtml).toContain('DEFIANCE PULSE');
    expect(pulseHtml).toContain('Video');
    expect(pulseHtml).toContain('Musica');
    expect(pulseHtml).toContain('Creator Studio');
  });
});
