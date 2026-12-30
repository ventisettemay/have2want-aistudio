import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { registerAdsReadOnlyRoutes } from '../server/adsReadOnlyRoutes';
import { registerMarketplaceRoutes } from '../server/marketplace/routes';

async function invokeExpress(
  app: express.Express,
  method: string,
  urlPath: string,
  headers: Record<string, string> = {}
): Promise<{ status: number; json: any }> {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, '127.0.0.1', async () => {
      try {
        const addr = server.address();
        if (!addr || typeof addr === 'string') {
          throw new Error('Impossibile aprire porta di test');
        }
        const res = await fetch(`http://127.0.0.1:${addr.port}${urlPath}`, {
          method,
          headers: { 'Content-Type': 'application/json', ...headers },
        });
        const text = await res.text();
        let json: any = null;
        try {
          json = text ? JSON.parse(text) : null;
        } catch {
          json = { raw: text };
        }
        resolve({ status: res.status, json });
      } catch (err) {
        reject(err);
      } finally {
        server.close();
      }
    });
  });
}

describe('API Contracts Verification (Express Server + OpenAPI)', () => {
  it('openapi.yaml esiste ed espone tutti i contratti critici HAVE2WANT PLUS', () => {
    const openApiPath = path.join(process.cwd(), 'openapi.yaml');
    expect(fs.existsSync(openApiPath)).toBe(true);
    const content = fs.readFileSync(openApiPath, 'utf-8');
    expect(content).toContain('openapi: 3.0.3');
    expect(content).toContain('HAVE2WANT PLUS API');
    for (const route of [
      '/api/health',
      '/api/pi/config',
      '/api/auth/firebase-token',
      '/api/pi/approve',
      '/api/pi/complete',
      '/api/pi/withdraw',
      '/api/wallet/points',
      '/api/weather/rainviewer',
      '/api/testnet/query',
      '/api/calls',
    ]) {
      expect(content, `Contratto mancante in openapi.yaml: ${route}`).toContain(route);
    }
  });

  it('server.ts registra gli endpoint core e il router marketplace', () => {
    const serverSrc = fs.readFileSync(path.join(process.cwd(), 'server.ts'), 'utf-8');
    for (const needle of [
      '/api/health',
      '/api/pi/approve',
      '/api/pi/complete',
      '/api/pi/withdraw',
      '/api/wallet/points',
      '/api/auth/firebase-token',
      '/api/pricing/countries',
      '/api/pricing/currencies',
      'registerMarketplaceRoutes',
    ]) {
      expect(serverSrc, `Route/registrazione mancante in server.ts: ${needle}`).toContain(needle);
    }
  });

  it('GET /api/ads/counter risponde 200 read-only e GET /api/ads/stats blocca anonimi (401)', async () => {
    const app = express();
    app.use(express.json());
    registerAdsReadOnlyRoutes(app);

    const counter = await invokeExpress(app, 'GET', '/api/ads/counter');
    expect(counter.status).toBe(200);
    expect(counter.json?.success).toBe(true);
    expect(typeof counter.json?.counters?.impressions).toBe('number');
    expect(typeof counter.json?.counters?.clicks).toBe('number');
    expect(typeof counter.json?.counters?.certified).toBe('number');

    const unauthStats = await invokeExpress(app, 'GET', '/api/ads/stats');
    expect(unauthStats.status).toBe(401);
  });

  it('Rotte marketplace admin e ordini rispettano fail-closed auth (401 per anonimi)', async () => {
    const app = express();
    app.use(express.json());
    registerMarketplaceRoutes(app, {
      getEnv: () => ({}),
      verifyRequestUser: async () => null,
    });

    const statusRes = await invokeExpress(app, 'GET', '/api/external/status');
    expect(statusRes.status).toBe(200);
    expect(statusRes.json?.success).toBe(true);

    const adminOrders = await invokeExpress(app, 'GET', '/api/admin/external/orders');
    expect(adminOrders.status).toBe(401);

    const adminStats = await invokeExpress(app, 'GET', '/api/admin/affiliate/stats');
    expect(adminStats.status).toBe(401);
  });
});