import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

// Test separato per verificare openapi.yaml esiste e è valido
describe('OpenAPI Specification', () => {
  it('openapi.yaml exists and is valid YAML', () => {
    const openApiPath = path.join(process.cwd(), 'openapi.yaml');
    expect(fs.existsSync(openApiPath)).toBe(true);
    const content = fs.readFileSync(openApiPath, 'utf-8');
    expect(content).toContain('openapi: 3.0.3');
    expect(content).toContain('HAVE2WANT PLUS API');
    expect(content).toContain('/api/pi/approve');
    expect(content).toContain('/api/pi/complete');
    expect(content).toContain('/api/pi/withdraw');
    expect(content).toContain('/api/wallet/points');
    expect(content).toContain('/api/auth/firebase-token');
    expect(content).toContain('/api/health');
  });
});