import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  HAVE2WANT_COMMERCIAL_CHARTER,
  REVIEW_VERIFICATION_DIMENSIONS,
} from '../src/data/commercialCharter';
import { MERCHANT_AI_CHARTER_BINDING } from '../server/merchantAi';

describe('HAVE2WANT — Principi Fondanti e Regolamento Commerciale', () => {
  it('contiene tutti gli 8 articoli ufficiali e la Dichiarazione Finale', () => {
    expect(HAVE2WANT_COMMERCIAL_CHARTER.heading).toBe(
      'HAVE2WANT — PRINCIPI FONDANTI E REGOLAMENTO COMMERCIALE'
    );
    expect(HAVE2WANT_COMMERCIAL_CHARTER.subheading).toBe(
      'Indipendenza, trasparenza e rispetto reciproco'
    );
    expect(HAVE2WANT_COMMERCIAL_CHARTER.articles).toHaveLength(8);
    expect(HAVE2WANT_COMMERCIAL_CHARTER.articles.map((a) => a.title)).toEqual([
      'La nostra missione',
      'Libertà commerciale e rispetto reciproco',
      'Nessun favoritismo commerciale',
      'Indipendenza del comparatore',
      'Recensioni e reputazione',
      "Tutela dell'utente",
      'Parità di trattamento',
      'Principio di reciprocità',
    ]);
    expect(HAVE2WANT_COMMERCIAL_CHARTER.finalDeclaration.title).toBe('DICHIARAZIONE FINALE');
    expect(HAVE2WANT_COMMERCIAL_CHARTER.finalDeclaration.paragraphs.join(' ')).toContain(
      'La nostra reputazione non è in vendita.'
    );
    expect(HAVE2WANT_COMMERCIAL_CHARTER.finalDeclaration.paragraphs.join(' ')).toContain(
      'La fiducia si conquista con i fatti.'
    );
  });

  it('separa le 5 dimensioni di verifica delle recensioni previste dall’Art. 5', () => {
    expect(REVIEW_VERIFICATION_DIMENSIONS.map((d) => d.key)).toEqual([
      'identity',
      'purchase',
      'payment',
      'delivery',
      'product_experience',
    ]);
  });

  it('LegalWelcomeShield espone la scheda Principi & Regolamento senza privilegi nel comparatore', () => {
    const shieldSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/LegalWelcomeShield.tsx'),
      'utf-8'
    );
    expect(shieldSrc).toContain('HAVE2WANT_COMMERCIAL_CHARTER');
    expect(shieldSrc).toContain('7. Principi & Regolamento');
    expect(shieldSrc).toContain('REVIEW_VERIFICATION_DIMENSIONS');
    expect(shieldSrc).not.toContain('priorità territoriale assoluta');
  });

  it('BusinessSponsorModal, public/terms.html e server/merchantAi rispettano il Regolamento Commerciale', () => {
    const sponsorSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/have2want/BusinessSponsorModal.jsx'),
      'utf-8'
    );
    const termsHtml = fs.readFileSync(path.resolve(process.cwd(), 'public/terms.html'), 'utf-8');

    expect(sponsorSrc).toContain('HAVE2WANT_COMMERCIAL_CHARTER');
    expect(sponsorSrc).toContain('senza mai comprare posizioni migliori nel comparatore');

    expect(termsHtml).toContain('HAVE2WANT — PRINCIPI FONDANTI E REGOLAMENTO COMMERCIALE');
    expect(termsHtml).toContain('4. Indipendenza del comparatore');
    expect(termsHtml).toContain('DICHIARAZIONE FINALE');

    expect(MERCHANT_AI_CHARTER_BINDING).toContain('nessun favoritismo commerciale');
  });
});
