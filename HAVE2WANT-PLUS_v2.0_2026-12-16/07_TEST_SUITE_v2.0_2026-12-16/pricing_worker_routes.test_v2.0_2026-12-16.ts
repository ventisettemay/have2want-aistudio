import { describe, expect, it } from 'vitest';
import { handleWorkerRequest } from '../worker';

const req = (url: string, init?: RequestInit) => new Request(`https://example.test${url}`, init);

describe('Cloudflare Worker pricing, ads, integrations, handshake & 404 routes', () => {
  it('returns 249 countries from GET /api/pricing/countries', async () => {
    const res = await handleWorkerRequest(req('/api/pricing/countries'), {});
    expect(res.status).toBe(200);
    const body: any = await res.json();
    expect(body.success).toBe(true);
    expect(body.count).toBe(249);
    expect(body.countries).toHaveLength(249);
  });

  it('fails closed with 503 on price lock routes when D1 DB binding is missing', async () => {
    const postRes = await handleWorkerRequest(
      req('/api/pricing/lock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ countryCode: 'IT', durationDays: 7 }),
      }),
      {}
    );
    expect(postRes.status).toBe(503);

    const getRes = await handleWorkerRequest(
      req('/api/pricing/lock/pl_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'),
      {}
    );
    expect(getRes.status).toBe(503);
  });

  it('exposes only booleans from GET /api/integrations/status without leaking secrets', async () => {
    const secretVal = 'super-secret-value-never-leak';
    const res = await handleWorkerRequest(req('/api/integrations/status'), {
      GROQ_API_KEY: secretVal,
      UPSTASH_REDIS_REST_URL: 'https://upstash.example',
      UPSTASH_REDIS_REST_TOKEN: secretVal,
    });
    expect(res.status).toBe(200);
    const raw = await res.text();
    expect(raw).not.toContain(secretVal);
    const body = JSON.parse(raw);
    expect(body.groups.groq).toBe(true);
    expect(body.groups.upstash).toBe(true);
    expect(body.groups.tomtom).toBe(false);
    expect(body.allConfigured).toBe(false);
  });

  it('reports geo country from CF-IPCountry header without silent fallback', async () => {
    const unknown = await handleWorkerRequest(req('/api/geo/ip'), {});
    expect((await unknown.json() as any).countryCode).toBeNull();

    const known = await handleWorkerRequest(
      req('/api/geo/ip', { headers: { 'CF-IPCountry': 'IT' } }),
      {}
    );
    const data: any = await known.json();
    expect(data.success).toBe(true);
    expect(data.countryCode).toBe('IT');
  });

  it('signs and verifies ad session tokens with HMAC and fails closed without secret', async () => {
    const missing = await handleWorkerRequest(
      req('/api/ads/session/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: 'u1', campaignId: 'c1' }),
      }),
      {}
    );
    expect(missing.status).toBe(503);

    const env = { AD_SESSION_SECRET: 'ad-session-secret-0123456789' };
    const tokRes = await handleWorkerRequest(
      req('/api/ads/session/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: 'u1', campaignId: 'c1' }),
      }),
      env
    );
    expect(tokRes.status).toBe(200);
    const { token }: any = await tokRes.json();

    const okRes = await handleWorkerRequest(
      req('/api/ads/session/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      }),
      env
    );
    expect(okRes.status).toBe(200);
    expect((await okRes.json() as any).valid).toBe(true);

    const badRes = await handleWorkerRequest(
      req('/api/ads/session/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: `${token}x` }),
      }),
      env
    );
    expect(badRes.status).toBe(401);
  });

  it('blocks immutable fields in PATCH /api/ads/campaigns/:id/adjust', async () => {
    const createRes = await handleWorkerRequest(
      req('/api/ads/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-user-id': 'adv_1' },
        body: JSON.stringify({
          title: 'Campagna Test',
          budgetTotal: 10,
          costPerImpression: 0.1,
          endDate: Date.now() + 86_400_000,
          targeting: { countryCode: 'IT' },
        }),
      }),
      {}
    );
    expect(createRes.status).toBe(201);
    const { campaign }: any = await createRes.json();

    const blockedRes = await handleWorkerRequest(
      req(`/api/ads/campaigns/${campaign.id}/adjust`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-user-id': 'adv_1' },
        body: JSON.stringify({ amountPi: 1 }),
      }),
      {}
    );
    expect(blockedRes.status).toBe(400);

    const okRes = await handleWorkerRequest(
      req(`/api/ads/campaigns/${campaign.id}/adjust`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-user-id': 'adv_1' },
        body: JSON.stringify({ title: 'Titolo Aggiornato' }),
      }),
      {}
    );
    expect(okRes.status).toBe(200);
    expect((await okRes.json() as any).campaign.title).toBe('Titolo Aggiornato');
  });

  it('enforces recipient-only confirmation on punto-incontro handshakes', async () => {
    const proposeRes = await handleWorkerRequest(
      req('/api/punto-incontro/propose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-user-id': 'buyer_1' },
        body: JSON.stringify({ listingId: 'lst_1', toUserId: 'seller_1', message: 'Ci troviamo?' }),
      }),
      {}
    );
    expect(proposeRes.status).toBe(201);
    const { handshake }: any = await proposeRes.json();

    const wrongConfirm = await handleWorkerRequest(
      req('/api/punto-incontro/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-user-id': 'buyer_1' },
        body: JSON.stringify({ handshakeId: handshake.id }),
      }),
      {}
    );
    expect(wrongConfirm.status).toBe(403);

    const rightConfirm = await handleWorkerRequest(
      req('/api/punto-incontro/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-user-id': 'seller_1' },
        body: JSON.stringify({ handshakeId: handshake.id }),
      }),
      {}
    );
    expect(rightConfirm.status).toBe(200);
    expect((await rightConfirm.json() as any).handshake.status).toBe('confirmed');
  });

  it('returns 503 on POST /api/uploads without D1 and JSON 404 on unknown /api/* paths', async () => {
    const uploadRes = await handleWorkerRequest(
      req('/api/uploads', { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: new Uint8Array([1, 2, 3]) }),
      {}
    );
    expect(uploadRes.status).toBe(503);

    const notFound = await handleWorkerRequest(req('/api/does-not-exist'), {});
    expect(notFound.status).toBe(404);
    expect(notFound.headers.get('content-type')).toContain('application/json');
  });
});
