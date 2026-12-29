import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/have2want/VoiceNoteChat', () => ({
  default: ({ initialVoiceIntro, recipientName }: { initialVoiceIntro?: string; recipientName?: string }) =>
    React.createElement('div', { 'data-testid': 'mock-voice-chat' }, `${recipientName || ''}|${initialVoiceIntro || ''}`),
}));

vi.mock('@/components/have2want/VideoChatModal', () => ({
  VideoChatModal: () => React.createElement('div', { 'data-testid': 'mock-video-chat' }),
}));

vi.mock('@/components/have2want/DisappearingAdBanner', () => ({
  default: () => React.createElement('div', { 'data-testid': 'mock-ad-banner' }),
}));

vi.mock('@/lib/turnService', () => ({
  getDynamicIceServers: vi.fn().mockResolvedValue([]),
}));

import PiChatUnifiedHub from '@/components/have2want/PiChatUnifiedHub';

const ROOT = process.cwd();
const readRel = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('Rimozione Punto Incontro e integrazione annuncio in PiChatUnifiedHub', () => {
  it('i file PuntoIncontro e gli alias /api/punto-incontro sono stati rimossi', () => {
    expect(fs.existsSync(path.join(ROOT, 'src/components/have2want/PuntoIncontro.jsx'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, 'server/puntoIncontroAliases.ts'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, 'tests/punto_incontro_alias_parity.test.ts'))).toBe(false);
  });

  it('server.ts ha rimosso sia gli alias punto-incontro sia gli endpoint /api/handshakes', () => {
    const serverSrc = readRel('server.ts');
    expect(serverSrc).not.toContain('puntoIncontroAliases');
    expect(serverSrc).not.toContain('/api/punto-incontro/');
    expect(serverSrc).not.toContain('/api/handshakes/propose');
    expect(serverSrc).not.toContain('/api/handshakes/confirm');
  });

  it('CertifiedMeetingPointsModal resta presente e montato in src/App.jsx senza riferimenti a PuntoIncontro', () => {
    expect(fs.existsSync(path.join(ROOT, 'src/components/CertifiedMeetingPointsModal.tsx'))).toBe(true);
    const appSrc = readRel('src/App.jsx');
    expect(appSrc).toContain('<CertifiedMeetingPointsModal');
    expect(appSrc).not.toContain('PuntoIncontro');
    expect(appSrc).not.toContain('selectedHandshakeListing');
    expect(appSrc).not.toContain('handleTriggerHandshake');
  });

  it('ListingDetailModal rimuove Proponi Baratto P2P e mantiene Contatta Venditore', () => {
    const modalSrc = readRel('src/components/have2want/ListingDetailModal.tsx');
    expect(modalSrc).not.toContain('Proponi Baratto P2P');
    expect(modalSrc).not.toContain('onProposeBarter');
    expect(modalSrc).toContain('Contatta Venditore');
  });

  it('MapView3DContainer collega linkedChatListing a PiChatUnifiedHub e non importa PuntoIncontro', () => {
    const mapSrc = readRel('src/components/have2want/MapView3DContainer.jsx');
    expect(mapSrc).not.toContain('PuntoIncontro');
    expect(mapSrc).not.toContain('handshakeListing');
    expect(mapSrc).not.toContain('onTriggerHandshake');
    expect(mapSrc).toContain('linkedListing={linkedChatListing}');
  });

  it('PiChatUnifiedHub mostra la barra "Proponi incontro / baratto" solo quando linkedListing è presente', () => {
    const withoutListingHtml = renderToStaticMarkup(
      React.createElement(PiChatUnifiedHub, {
        isOpen: true,
        embedded: true,
        recipientName: 'Negozio Pi',
        linkedListing: null,
      })
    );
    expect(withoutListingHtml).not.toContain('chat-linked-listing-bar');
    expect(withoutListingHtml).not.toContain('Proponi incontro / baratto');

    const withListingHtml = renderToStaticMarkup(
      React.createElement(PiChatUnifiedHub, {
        isOpen: true,
        embedded: true,
        recipientName: 'Venditore Test',
        linkedListing: {
          id: 'listing-42',
          title: 'Bici elettrica pieghevole',
          priceLabel: '120 π',
        },
      })
    );
    expect(withListingHtml).toContain('chat-linked-listing-bar');
    expect(withListingHtml).toContain('Proponi incontro / baratto');
    expect(withListingHtml).toContain('Bici elettrica pieghevole');
    expect(withListingHtml).toContain('120 π');
  });

  it('PiChatUnifiedHub non chiama endpoint PIN/handshake', () => {
    const hubSrc = readRel('src/components/have2want/PiChatUnifiedHub.tsx');
    expect(hubSrc).not.toContain('/api/handshakes');
    expect(hubSrc).not.toContain('/api/punto-incontro');
  });
});
