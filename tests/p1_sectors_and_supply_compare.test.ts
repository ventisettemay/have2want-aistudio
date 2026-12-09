import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import {
  SUPPLY_COMPARE_CHANNELS,
  SUPPLY_COMPARE_CRITERIA,
  buildProductChannelComparison,
} from '../src/lib/supplyCompareData';
import SupplyCompareHub from '../src/components/have2want/SupplyCompareHub';
import DefiancePulseHub from '../src/components/have2want/DefiancePulseHub';
import ActionFlowHubModal from '../src/components/have2want/ActionFlowHubModal';
import MerchantDetailModal from '../src/components/have2want/MerchantDetailModal';
import { GlobalMarketplaceView } from '../src/components/have2want/GlobalMarketplaceView';
import { PubblicitaPage, MarketEsterniPage, DefiancePage } from '../src/components/have2want/InvertedTPages';
import { AuthProvider } from '../src/lib/AuthContext';

describe('P1 — Sectors Specialization, SupplyCompareHub (10×7) & Deduplication', () => {
  it('defines exactly 7 Supply Compare channels and 10 essential criteria', () => {
    expect(SUPPLY_COMPARE_CHANNELS).toHaveLength(7);
    expect(SUPPLY_COMPARE_CHANNELS.map((c) => c.id)).toEqual([
      'H2W_P2P',
      'KM0_LOCALE',
      'VETRINA_PIN',
      'AMAZON_GLOBAL',
      'EBAY_PARTNER',
      'ALIEXPRESS_GLOBAL',
      'PORTALI_PAESE',
    ]);

    expect(SUPPLY_COMPARE_CRITERIA).toHaveLength(10);
    const comparison = buildProductChannelComparison(undefined, 'IT');
    expect(comparison.rows).toHaveLength(7);
    for (const row of comparison.rows) {
      for (const crit of SUPPLY_COMPARE_CRITERIA) {
        expect(typeof row.values[crit.id]).toBe('string');
        expect(row.values[crit.id].length).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('renders SupplyCompareHub with 10x7 comparison matrix and sector links', () => {
    const html = renderToStaticMarkup(
      React.createElement(SupplyCompareHub, {
        selectedCountryCode: 'IT',
        onOpenInternalMarketplace: () => {},
        onOpenExternalMarketplace: () => {},
        onOpenKmZero: () => {},
        onOpenVetrinaPin: () => {},
      })
    );
    expect(html).toContain('Confronta &amp; Risparmia');
    expect(html).toContain('Codici SKU &amp; Part Number');
    expect(html).toContain('Marketplace Interno');
    expect(html).toContain('Market Esterni');
    expect(html).toContain('Matrice Comparativa Completa (10 Voci × 7 Canali)');
  });

  it('keeps DefiancePulseHub & DefiancePage video-first with interactions and Creator Studio', () => {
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
    expect(pulseHtml).toContain('Commenti');
    expect(pulseHtml).toContain('Condividi');
    expect(pulseHtml).not.toContain('Attiva Spazio Pubblicitario Crypto');

    const defianceSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/InvertedTPages.tsx'),
      'utf8'
    );
    expect(defianceSrc).toContain('initialSection="VIDEO"');
  });

  it('keeps PubblicitaPage focused on Sponsor & Creative Studio without AdRewardHub', () => {
    const pubHtml = renderToStaticMarkup(
      React.createElement(PubblicitaPage, {
        onAddSponsoredBusiness: () => {},
        onAddCommercialAd: () => {},
      })
    );
    expect(pubHtml).toContain('Sponsorizza Pin/Vetrina');
    expect(pubHtml).toContain('Creative Studio H2W');
    expect(pubHtml).not.toContain('Pi Ads SDK');
    expect(pubHtml).not.toContain('AdRewardHub');
  });

  it('keeps ActionFlowHubModal transparent on verifiable initiatives with zero simulated credits', () => {
    const actionHtml = renderToStaticMarkup(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(ActionFlowHubModal, {
          isOpen: true,
          embedded: true,
          onClose: () => {},
        })
      )
    );
    expect(actionHtml).toContain('ACTIONFLOW HUB');
    expect(actionHtml).toContain('Iniziative &amp; Airdrop Verificati');
    expect(actionHtml).not.toContain('SATELLITE BRIDGE ESTERNO');
  });

  it('gives MerchantDetailModal clean Esplora Vetrine / Gestisci Attività separation without INTELSAT-40E pill', () => {
    const merchantHtml = renderToStaticMarkup(
      React.createElement(MerchantDetailModal, {
        isOpen: true,
        embedded: true,
        businesses: [],
        selectedBusiness: null,
        onSelectBusiness: () => {},
        onSaveBusiness: () => {},
      })
    );
    expect(merchantHtml).toContain('Esplora Vetrine');
    expect(merchantHtml).toContain('Gestisci Attività');
    expect(merchantHtml).not.toContain('INTELSAT-40E');
  });

  it('separates Marketplace Interno (GlobalMarketplaceView) from MarketEsterniPage and removes HomeFeedView nesting', () => {
    const internalSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/GlobalMarketplaceView.tsx'),
      'utf8'
    );
    expect(internalSrc).not.toContain('buildMonetizedProductUrl');
    expect(internalSrc).not.toContain('getPartnerWalletConfig');
    expect(internalSrc).toContain('MARKETPLACE INTERNO H2W');

    const internalHtml = renderToStaticMarkup(
      React.createElement(GlobalMarketplaceView, {
        embedded: true,
        listings: [],
        onOpenSupplyCompare: () => {},
        onOpenExternalMarket: () => {},
      })
    );
    expect(internalHtml).toContain('MARKETPLACE INTERNO H2W');
    expect(internalHtml).toContain('Supply Compare');
    expect(internalHtml).toContain('Market Esterni');

    const externalHtml = renderToStaticMarkup(
      React.createElement(MarketEsterniPage, {
        externalSearchQuery: '',
        onChangeSearchQuery: () => {},
        externalCountryCode: 'IT',
        onChangeCountryCode: () => {},
        onOpenSupplyCompare: () => {},
        onCreateWantFromExternal: () => {},
      })
    );
    expect(externalHtml).toContain('Market Esterni &amp; Portali Globali');
    expect(externalHtml).toContain('Catalogo Store Esteri');
    expect(externalHtml).not.toContain('GATEWAY-RELAIS');

    const homeFeedSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/HomeFeedView.tsx'),
      'utf8'
    );
    expect(homeFeedSrc).not.toContain('GlobalMarketplaceView');

    const mapSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/MapView3DContainer.jsx'),
      'utf8'
    );
    expect(mapSrc).toContain('<SupplyCompareHub');
  });
});
