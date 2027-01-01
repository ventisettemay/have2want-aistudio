/**
 * Test Fase 2 — Infrastruttura backend, isolamento dei tre motori,
 * regole Firestore deny-by-default, schema, indici e sicurezza API.
 */

import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  MARKETPLACE_COLLECTIONS,
  ALLOWED_EXTERNAL_ORDER_TRANSITIONS,
  EXTERNAL_ORDER_STATES,
  PHASE_2_CAPABILITY_FLAGS,
} from '../server/marketplace/types';
import {
  assertFlowIsolation,
  findForbiddenSecretInPayload,
  hasForbiddenClientPaymentClaim,
  hasVerifiedAdminClaim,
  isValidFirestoreDocId,
  isValidIdempotencyKey,
} from '../server/marketplace/accessGuard';
import {
  assertValidExternalOrderTransition,
  buildAppendOnlyOrderEvent,
  createMarketplaceDocumentIfAbsent,
  validateMarketplaceWrite,
} from '../server/marketplace/firestoreSchema';
import { getInternalCoreStatus } from '../server/marketplace/internalCoreBoundary';
import {
  getExternalEngineStatus,
  validateExternalOrderIntentPayload,
} from '../server/marketplace/externalEngineScaffold';
import {
  getAffiliateEngineStatus,
  validateAffiliateTargetUrl,
} from '../server/marketplace/affiliateEngineScaffold';
import { registerMarketplaceRoutes } from '../server/marketplace/routes';
import { resolvePiSandboxMode } from '../src/lib/piSdkService';

describe('Fase 2 — Isolamento rigoroso dei tre motori', () => {
  it('espone esattamente le 9 nuove collezioni previste', () => {
    const names = Object.values(MARKETPLACE_COLLECTIONS).sort();
    expect(names).toEqual([
      'affiliate_clicks',
      'affiliate_links',
      'deliveries',
      'exchange_transactions',
      'external_orders',
      'external_requests',
      'order_events',
      'pi_transactions',
      'supplier_transactions',
    ]);
  });

  it('blocca accessi incrociati tra INTERNAL, EXTERNAL e AFFILIATE', () => {
    // EXTERNAL e AFFILIATE non possono toccare collezioni del Core Interno
    expect(assertFlowIsolation('EXTERNAL', 'pi_payments').allowed).toBe(false);
    expect(assertFlowIsolation('EXTERNAL', 'pi_idempotency').allowed).toBe(false);
    expect(assertFlowIsolation('AFFILIATE', 'pi_payments').allowed).toBe(false);
    expect(assertFlowIsolation('AFFILIATE', 'user_entitlements').allowed).toBe(false);

    // AFFILIATE non può accedere a ordini/pagamenti/consegne dell'External Engine
    expect(assertFlowIsolation('AFFILIATE', 'external_orders').allowed).toBe(false);
    expect(assertFlowIsolation('AFFILIATE', 'pi_transactions').allowed).toBe(false);
    expect(assertFlowIsolation('AFFILIATE', 'supplier_transactions').allowed).toBe(false);
    expect(assertFlowIsolation('AFFILIATE', 'deliveries').allowed).toBe(false);

    // EXTERNAL non può scrivere su collezioni affiliate
    expect(assertFlowIsolation('EXTERNAL', 'affiliate_links').allowed).toBe(false);
    expect(assertFlowIsolation('EXTERNAL', 'affiliate_clicks').allowed).toBe(false);

    // Accessi legittimi per dominio
    expect(assertFlowIsolation('EXTERNAL', 'external_orders').allowed).toBe(true);
    expect(assertFlowIsolation('EXTERNAL', 'order_events').allowed).toBe(true);
    expect(assertFlowIsolation('AFFILIATE', 'affiliate_links').allowed).toBe(true);
    expect(assertFlowIsolation('AFFILIATE', 'affiliate_clicks').allowed).toBe(true);
  });

  it('mantiene disabilitate tutte le operazioni automatiche/commerciali in Fase 2', () => {
    expect(Object.values(PHASE_2_CAPABILITY_FLAGS).every((flag) => flag === false)).toBe(true);

    const extStatus = getExternalEngineStatus({});
    expect(extStatus.capabilities.externalWalletConfigured).toBe(false);
    expect(extStatus.capabilities.blockchainMonitorActive).toBe(false);
    expect(extStatus.capabilities.exchangeConnectorActive).toBe(false);
    expect(extStatus.capabilities.supplierConnectorActive).toBe(false);
    expect(extStatus.capabilities.automaticDeliveryActive).toBe(false);
    expect(extStatus.a2uAllowedForSuppliers).toBe(false);
    expect(extStatus.manualTxIdConfirmationAllowed).toBe(false);

    const affStatus = getAffiliateEngineStatus({});
    expect(affStatus.directPaymentsAllowed).toBe(false);
    expect(affStatus.internalOrdersCreated).toBe(false);
    expect(affStatus.redirectEnabled).toBe(false);

    const intStatus = getInternalCoreStatus({});
    expect(intStatus.zeroRewardMode).toBe(true);
    expect(intStatus.commercialSupplierPayoutAllowed).toBe(false);
  });
});

describe('Fase 2 — Sicurezza, segreti vietati, idempotenza e macchina a 10 stati', () => {
  it('blocca qualsiasi campo seed/privateKey/mnemonic o stringa segreta Stellar S...', () => {
    expect(findForbiddenSecretInPayload({ seed: 'abc' })).toContain('Campo segreto vietato');
    expect(findForbiddenSecretInPayload({ nested: { privateKey: 'xyz' } })).toContain('Campo segreto vietato');
    const fakePem = ['-----BEGIN', ' PRIVATE KEY-----'].join('');
    expect(findForbiddenSecretInPayload({ memo: fakePem })).toContain('PEM');
    const fakeSeed = 'S' + 'A'.repeat(55);
    expect(findForbiddenSecretInPayload({ note: fakeSeed })).toContain('Stellar/Pi');
    expect(findForbiddenSecretInPayload({ orderId: 'ord_123', amountPi: 10 })).toBeNull();
  });

  it('valida ID documento, idempotencyKey e rifiuta conferme pagamento client', () => {
    expect(isValidFirestoreDocId('ord_2026-01')).toBe(true);
    expect(isValidFirestoreDocId('../evil')).toBe(false);
    expect(isValidFirestoreDocId('')).toBe(false);

    expect(isValidIdempotencyKey('order:req:2026-0001')).toBe(true);
    expect(isValidIdempotencyKey('short')).toBe(false);

    expect(hasForbiddenClientPaymentClaim({ manualTxId: 'abc' })).toBe(true);
    expect(hasForbiddenClientPaymentClaim({ screenshot: 'data:...' })).toBe(true);
    expect(hasForbiddenClientPaymentClaim({ status: 'PAYMENT_CONFIRMED' })).toBe(true);
    expect(hasForbiddenClientPaymentClaim({ productId: 'prod_1', idempotencyKey: 'idem_12345' })).toBe(false);

    const badIntent = validateExternalOrderIntentPayload({
      productId: 'prod_1',
      idempotencyKey: 'idem_12345',
      manualTxId: 'fake_tx',
    });
    expect(badIntent.ok).toBe(false);
  });

  it('applica rigorosamente la macchina a 10 stati e rifiuta salti illegali', () => {
    expect(EXTERNAL_ORDER_STATES.length).toBe(10);
    expect(assertValidExternalOrderTransition('CREATED', 'AWAITING_PAYMENT').ok).toBe(true);
    expect(assertValidExternalOrderTransition('AWAITING_PAYMENT', 'PAYMENT_DETECTED').ok).toBe(true);
    expect(assertValidExternalOrderTransition('PAYMENT_DETECTED', 'PAYMENT_CONFIRMED').ok).toBe(true);
    expect(assertValidExternalOrderTransition('PAYMENT_CONFIRMED', 'PROCESSING').ok).toBe(true);
    expect(assertValidExternalOrderTransition('PROCESSING', 'SUPPLIER_PAID').ok).toBe(true);
    expect(assertValidExternalOrderTransition('SUPPLIER_PAID', 'DELIVERED').ok).toBe(true);

    // Scorciatoie illegali vietate
    expect(assertValidExternalOrderTransition('CREATED', 'PAYMENT_CONFIRMED').ok).toBe(false);
    expect(assertValidExternalOrderTransition('AWAITING_PAYMENT', 'DELIVERED').ok).toBe(false);
    expect(ALLOWED_EXTERNAL_ORDER_TRANSITIONS.REFUNDED).toEqual([]);
  });

  it('costruisce order_events append-only validati e fallisce closed se Firestore non è configurato', async () => {
    const evt = buildAppendOnlyOrderEvent({
      id: 'evt_001',
      orderId: 'ord_001',
      eventType: 'ORDER_STATE_CHANGED',
      fromState: 'CREATED',
      toState: 'AWAITING_PAYMENT',
      actorType: 'SYSTEM',
      correlationId: 'corr_001',
      idempotencyKey: 'evt_idem_0001',
    });
    expect(evt.ok).toBe(true);

    const writeCheck = validateMarketplaceWrite('EXTERNAL', 'external_orders', 'ord_001', {
      id: 'ord_001',
      seed: 'vietato',
    });
    expect(writeCheck.ok).toBe(false);

    const commitRes = await createMarketplaceDocumentIfAbsent({
      callerFlow: 'EXTERNAL',
      collection: 'external_orders',
      docId: 'ord_001',
      data: { id: 'ord_001', flow: 'EXTERNAL' },
      env: {},
    });
    expect(commitRes.ok).toBe(false);
    expect(commitRes.status).toBe(503);
  });

  it('Affiliate Engine blocca URL non HTTPS, credenziali embedded e domini fuori allowlist', () => {
    expect(validateAffiliateTargetUrl('https://www.ebay.it/itm/123').ok).toBe(true);
    expect(validateAffiliateTargetUrl('http://www.ebay.it/itm/123').ok).toBe(false);
    expect(validateAffiliateTargetUrl('javascript:alert(1)').ok).toBe(false);
    expect(validateAffiliateTargetUrl('https://evil.example.com/phish').ok).toBe(false);
    expect(validateAffiliateTargetUrl('https://user:pass@www.ebay.it/itm/1').ok).toBe(false);
  });

  it('hasVerifiedAdminClaim nega l’accesso senza claim/allowlist server-side', () => {
    expect(hasVerifiedAdminClaim({}, null)).toBe(false);
    expect(hasVerifiedAdminClaim({}, { uid: 'user_1' })).toBe(false);
    expect(hasVerifiedAdminClaim({ MARKETPLACE_ADMIN_UIDS: 'admin_1' }, { uid: 'user_1' })).toBe(false);
    expect(hasVerifiedAdminClaim({ MARKETPLACE_ADMIN_UIDS: 'admin_1' }, { uid: 'admin_1' })).toBe(true);
    expect(
      hasVerifiedAdminClaim({ MARKETPLACE_ADMIN_EMAILS: 'ops@example.com' }, { uid: 'u2', email: 'ops@example.com' })
    ).toBe(true);
  });
});

describe('Fase 2 — Regole Firestore, Blueprint, Indici e Route HTTP', () => {
  it('firestore.rules applica deny-by-default su tutte e 9 le nuove collezioni', () => {
    const rules = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
    for (const col of Object.values(MARKETPLACE_COLLECTIONS)) {
      const matchRegex = new RegExp(`match\\s+/${col}/\\{[a-zA-Z]+\\}\\s*\\{\\s*allow read, write: if false;\\s*\\}`);
      expect(rules, `Regola deny-by-default mancante per ${col}`).toMatch(matchRegex);
    }
  });

  it('firebase-blueprint.json e firestore.indexes.json coprono tutte e 9 le nuove collezioni', () => {
    const blueprint = JSON.parse(fs.readFileSync(path.resolve('firebase-blueprint.json'), 'utf8'));
    const indexes = JSON.parse(fs.readFileSync(path.resolve('firestore.indexes.json'), 'utf8'));

    for (const col of Object.values(MARKETPLACE_COLLECTIONS)) {
      const hasPath = Object.keys(blueprint.firestore).some((p) => p.startsWith(`/${col}/`));
      expect(hasPath, `Path mancante in blueprint per ${col}`).toBe(true);
      const hasIndex = indexes.indexes.some((idx: any) => idx.collectionGroup === col);
      expect(hasIndex, `Indice mancante in firestore.indexes.json per ${col}`).toBe(true);
    }
  });

  it('registerMarketplaceRoutes registra rotte isolate con auth fail-closed e 501 su POST /api/external/orders', async () => {
    const handlers = new Map<string, (req: any, res: any) => any>();
    const fakeApp = {
      get: (route: string, fn: any) => handlers.set(`GET ${route}`, fn),
      post: (route: string, fn: any) => handlers.set(`POST ${route}`, fn),
    } as any;

    let currentUser: any = null;
    registerMarketplaceRoutes(fakeApp, {
      getEnv: () => ({}),
      verifyRequestUser: async () => currentUser,
    });

    const invoke = async (key: string, body: any = {}) => {
      let statusCode = 200;
      let payload: any = null;
      const res = {
        status(code: number) {
          statusCode = code;
          return this;
        },
        json(data: any) {
          payload = data;
          return this;
        },
      };
      await handlers.get(key)!({ body, headers: {} }, res);
      return { statusCode, payload };
    };

    // Unauthenticated POST /api/external/orders -> 401
    expect((await invoke('POST /api/external/orders', {})).statusCode).toBe(401);
    // Unauthenticated GET /api/admin/external/status -> 401
    expect((await invoke('GET /api/admin/external/status')).statusCode).toBe(401);

    // Authenticated non-admin -> 403 on admin endpoint
    currentUser = { uid: 'regular_user' };
    expect((await invoke('GET /api/admin/external/status')).statusCode).toBe(403);

    // Authenticated valid order intent without configured Firestore/wallet/priceLock -> 503 fail-closed (Fase 5)
    const orderRes = await invoke('POST /api/external/orders', {
      productId: 'prod_1',
      idempotencyKey: 'idem_test_123456',
    });
    expect(orderRes.statusCode).toBe(503);
    expect(orderRes.payload.code).toBe('FIRESTORE_UNAVAILABLE');

    // Authenticated order intent with manualTxId -> 400 rejected
    const spoofRes = await invoke('POST /api/external/orders', {
      productId: 'prod_1',
      idempotencyKey: 'idem_test_123456',
      manualTxId: 'spoofed',
    });
    expect(spoofRes.statusCode).toBe(400);

    // Core Pi SDK resolvePiSandboxMode invariato
    expect(resolvePiSandboxMode()).toBe(false);
    expect(resolvePiSandboxMode(true)).toBe(true);
  });
});
