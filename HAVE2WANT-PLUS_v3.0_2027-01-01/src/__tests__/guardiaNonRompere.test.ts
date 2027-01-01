import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

function readIfExists(relPath: string): string | null {
  const fullPath = path.resolve(ROOT, relPath);
  if (!fs.existsSync(fullPath)) return null;
  return fs.readFileSync(fullPath, 'utf8');
}

function collectSourceFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      files.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

describe('Guardia Non Rompere — Vincoli Permanenti HAVE2WANT PLUS', () => {
  it('verifica che OrbitalSatellitesHub sia effettivamente montato in MapView3DContainer', () => {
    const mapView =
      readIfExists('src/components/have2want/MapView3DContainer.tsx') ??
      readIfExists('src/components/have2want/MapView3DContainer.jsx');

    expect(mapView).not.toBeNull();
    expect(mapView).toMatch(/import\s+OrbitalSatellitesHub\s+from\s+['"]\.\/OrbitalSatellitesHub['"]/);
    expect(mapView).toMatch(/<OrbitalSatellitesHub[\s/>]/);
  });

  it('vieta diciture obsolete "11 satelliti" o "12 satelliti" in src/ (devono essere 13)', () => {
    const srcDir = path.resolve(ROOT, 'src');
    const files = collectSourceFiles(srcDir);
    const selfPath = path.resolve(ROOT, 'src/__tests__/guardiaNonRompere.test.ts');
    const violations: string[] = [];

    for (const file of files) {
      if (path.resolve(file) === selfPath) continue;
      const content = fs.readFileSync(file, 'utf8');
      if (/\b11\s+satellit[ie]\b/i.test(content) || /\b12\s+satellit[ie]\b/i.test(content)) {
        violations.push(path.relative(ROOT, file));
      }
    }

    expect(violations, `Trovate diciture obsolete (11 o 12 satelliti) in: ${violations.join(', ')}`).toEqual([]);
  });

  it('vieta "// TODO" e simboli "€" in VetrinaKmZero.tsx e ProductShowcase.tsx / ProdottiMondoPage.tsx', () => {
    const targets = [
      'src/components/have2want/VetrinaKmZero.tsx',
      'src/components/have2want/ProductShowcase.tsx',
      'src/components/have2want/ProdottiMondoPage.tsx',
    ];
    const checked: string[] = [];

    for (const relPath of targets) {
      const content = readIfExists(relPath);
      if (content === null) continue;
      checked.push(relPath);
      expect(content, `Trovato "// TODO" in ${relPath}`).not.toMatch(/\/\/\s*TODO\b/i);
      expect(content, `Trovato simbolo "€" in ${relPath}`).not.toContain('€');
    }

    expect(checked.length).toBeGreaterThan(0);
  });
});
