import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';

vi.mock('@/lib/firestoreService', () => ({
  subscribeToCloudKmZeroProducts: (cb: (items: any[]) => void) => {
    cb([]);
    return () => {};
  },
  subscribeToCloudShops: (cb: (items: any[]) => void) => {
    cb([]);
    return () => {};
  },
  subscribeToCloudTrackTrickReports: (cb: (items: any[]) => void) => {
    cb([]);
    return () => {};
  },
  saveTrackTrickReportToCloud: vi.fn(async () => ({ id: 'mock_report' })),
}));

import PriceComparator from '../src/components/have2want/PriceComparator';
import TrackTrickPage from '../src/components/have2want/TrackTrickPage';

describe('UI Comparatore Neutrale Track & Trick (Punto 4)', () => {
  it('1. PriceComparator usa universalComparator (zero legacy) e mostra trasparenza neutrale non sponsorizzata', () => {
    const legacyPath = path.resolve(process.cwd(), 'src/lib/universalComparatorLegacy.ts');
    expect(fs.existsSync(legacyPath)).toBe(false);

    const html = renderToStaticMarkup(
      React.createElement(PriceComparator, {
        initialQuery: 'Olio DOP',
        internalMerchants: [
          {
            id: 'm_1',
            name: 'Frantoio Trasparente Olio DOP 1L',
            pricePi: 12,
            city: 'Siena',
            category: 'alimentari',
            description: 'Olio DOP 1L',
            isSponsored: true,
          },
        ],
        onOpenTrackTrick: () => {},
      })
    );

    expect(html).toContain('Comparatore universale · Track &amp; Trick');
    expect(html).toContain('nessuna sponsorizzazione altera');
    expect(html).toContain('Informativa neutrale, non sponsorizzata');
    expect(html).toContain('Frantoio Trasparente Olio DOP 1L');
  });

  it('2. PriceComparator non inventa prezzi e dichiara quando non trova offerte', () => {
    const html = renderToStaticMarkup(
      React.createElement(PriceComparator, {
        initialQuery: 'CODICE-INESISTENTE-XYZ',
        listings: [],
        internalMerchants: [],
        externalResults: [],
      })
    );

    expect(html).toContain('Nessuna offerta trovata. Nessun prezzo viene stimato.');
  });

  it('3. TrackTrickPage integra il comparatore unificato neutrale senza legacy', () => {
    const pageHtml = renderToStaticMarkup(
      React.createElement(TrackTrickPage, {
        isOpen: true,
        embedded: true,
        initialQuery: 'Farina Bio',
        listings: [],
      })
    );

    expect(pageHtml).toContain('Track');
    const source = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/TrackTrickPage.tsx'),
      'utf8'
    );
    expect(source).toContain("from '@/lib/universalComparator'");
    expect(source).not.toContain('universalComparatorLegacy');
    expect(source).toContain('collectUnifiedComparatorOffers');
    expect(source).toContain('compareOffers');
  });
});
