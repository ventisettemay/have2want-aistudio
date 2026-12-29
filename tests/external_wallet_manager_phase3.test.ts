/**
 * Test Fase 3 — External Wallet Manager (solo collegamento a wallet Pi esistente).
 * Nessuna creazione wallet, nessuna seed, nessuna chiave privata, mai A2U.
 */

import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { encodeStellarStrKey } from '../server/piA2uService';
import {
  INTERNAL_PI_SDK_WALLET_ADDRESS,
  MAX_STELLAR_MEMO_TEXT_LENGTH,
  buildExternalPaymentInstructions,
  generateOrderPaymentMemoCode,
  getExternalWalletSummary,
  resolveExternalWalletNetwork,
  validateExternalWalletPublicKey,
  verifyExternalWalletOnHorizon,
} from '../server/marketplace/externalWalletManager';
import { getExternalEngineStatus } from '../server/marketplace/externalEngineScaffold';
import { registerMarketplaceRoutes } from '../server/marketplace/routes';
import { buildIntegrationsStatus } from '../server/integrationsStatus';

// Chiavi deterministiche fittizie generate al solo scopo di testare la validazione StrKey/CRC16
const TEST_EXT_PUB = encodeStellarStrKey('public', new Uint8Array(32).fill(7));
const TEST_OTHER_PUB = encodeStellarStrKey('public', new Uint8Array(32).fill(9));
const TEST_FORBIDDEN_SEED = encodeStellarStrKey('seed', new Uint8Array(32).fill(3));

describe('Fase 3 — External Wallet Manager (collegamento sola lettura/ricezione)', () => {
  it('resolveExternalWalletNetwork resta su testnet per default e passa a mainnet solo se esplicito', () => {
    expect(resolveExternalWalletNetwork({})).toBe('testnet');
    expect(resolveExternalWalletNetwork({ PI_EXT_WALLET_NETWORK: 'testnet' })).toBe('testnet');
    expect(resolveExternalWalletNetwork({ PI_EXT_WALLET_NETWORK: 'invalid' })).toBe('testnet');
    expect(resolveExternalWalletNetwork({ PI_EXT_WALLET_NETWORK: 'mainnet' })).toBe('mainnet');
  });

  it('valida StrKey G... + CRC16 e rifiuta indirizzi malformati o non configurati', () => {
    const missing = validateExternalWalletPublicKey('', {});
    expect(missing.ok).toBe(false);
    if (missing.ok === false && 'code' in missing) {
      expect(missing.code).toBe('NOT_CONFIGURED');
    }

    const valid = validateExternalWalletPublicKey(TEST_EXT_PUB, {});
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.publicKey).toBe(TEST_EXT_PUB);
      expect(valid.separatedFromInternalSdk).toBe(true);
      expect(valid.separatedFromA2uWallet).toBe(true);
      expect(valid.network).toBe('testnet');
    }

    const corrupted = TEST_EXT_PUB.slice(0, -1) + (TEST_EXT_PUB.endsWith('A') ? 'B' : 'A');
    const badCrc = validateExternalWalletPublicKey(corrupted, {});
    expect(badCrc.ok).toBe(false);
    if (badCrc.ok === false && 'code' in badCrc) {
      expect(badCrc.code).toBe('INVALID_STRKEY');
    }

    const tooShort = validateExternalWalletPublicKey('GSHORT', {});
    expect(tooShort.ok).toBe(false);
  });

  it('rifiuta immediatamente qualsiasi chiave segreta S... senza mai riportarla nell’errore', () => {
    const res = validateExternalWalletPublicKey(TEST_FORBIDDEN_SEED, {});
    expect(res.ok).toBe(false);
    if (res.ok === false && 'code' in res) {
      expect(res.code).toBe('SECRET_KEY_FORBIDDEN');
      expect(res.error).not.toContain(TEST_FORBIDDEN_SEED);
    }
  });

  it('rifiuta se il wallet esterno coincide con il wallet interno Pi SDK (GC4QNJ...) o con A2U', () => {
    const sameAsSdk = validateExternalWalletPublicKey(INTERNAL_PI_SDK_WALLET_ADDRESS, {});
    expect(sameAsSdk.ok).toBe(false);
    if (sameAsSdk.ok === false && 'code' in sameAsSdk) {
      expect(sameAsSdk.code).toBe('SAME_AS_INTERNAL_SDK_WALLET');
      expect(sameAsSdk.separatedFromInternalSdk).toBe(false);
    }

    const sameAsA2u = validateExternalWalletPublicKey(TEST_EXT_PUB, {
      PI_WALLET_PUBLIC_KEY: TEST_EXT_PUB,
    });
    expect(sameAsA2u.ok).toBe(false);
    if (sameAsA2u.ok === false && 'code' in sameAsA2u) {
      expect(sameAsA2u.code).toBe('SAME_AS_A2U_WALLET');
      expect(sameAsA2u.separatedFromA2uWallet).toBe(false);
    }
  });

  it('genera memo univoco <= 28 byte e istruzioni receive_only senza capacità di spesa', () => {
    const memo1 = generateOrderPaymentMemoCode('ord_1001');
    const memo2 = generateOrderPaymentMemoCode('ord_1002');
    expect(memo1.length).toBeLessThanOrEqual(MAX_STELLAR_MEMO_TEXT_LENGTH);
    expect(memo1).toBe(generateOrderPaymentMemoCode('ord_1001'));
    expect(memo1).not.toBe(memo2);

    const built = buildExternalPaymentInstructions({
      orderId: 'ord_1001',
      amountPi: 12.3456789,
      env: { PI_EXT_WALLET_PUBLIC_KEY: TEST_EXT_PUB, PI_EXT_WALLET_NETWORK: 'testnet' },
      expiresAt: '2026-12-28T15:00:00.000Z',
    });
    expect(built.ok).toBe(true);
    if (built.ok) {
      expect(built.instructions.destinationAddress).toBe(TEST_EXT_PUB);
      expect(built.instructions.amountStroops).toBe('123456789');
      expect(built.instructions.amountPi).toBe(12.3456789);
      expect(built.instructions.memoCode).toBe(memo1);
      expect(built.instructions.mode).toBe('receive_only');
      expect(built.instructions.spendingControl).toBe('external_only_no_keys_stored');
      expect(built.instructions.a2uAllowed).toBe(false);
    }

    const blocked = buildExternalPaymentInstructions({
      orderId: 'ord_1002',
      amountPi: 5,
      env: { PI_EXT_WALLET_PUBLIC_KEY: INTERNAL_PI_SDK_WALLET_ADDRESS },
    });
    expect(blocked.ok).toBe(false);
  });

  it('verifyExternalWalletOnHorizon esegue solo GET in lettura verso Horizon', async () => {
    const calls: Array<{ url: string; method?: string }> = [];
    const okRes = await verifyExternalWalletOnHorizon({
      env: { PI_EXT_WALLET_PUBLIC_KEY: TEST_EXT_PUB, PI_EXT_WALLET_NETWORK: 'testnet' },
      fetchImpl: async (url, init) => {
        calls.push({ url, method: init?.method });
        return { ok: true, status: 200 };
      },
    });
    expect(okRes.reachable).toBe(true);
    expect(okRes.accountExists).toBe(true);
    expect(calls.length).toBe(1);
    expect(calls[0].method).toBe('GET');
    expect(calls[0].url).toBe(`https://api.testnet.minepi.com/accounts/${TEST_EXT_PUB}`);

    const notFunded = await verifyExternalWalletOnHorizon({
      env: { PI_EXT_WALLET_PUBLIC_KEY: TEST_OTHER_PUB, PI_EXT_WALLET_NETWORK: 'mainnet' },
      fetchImpl: async () => ({ ok: false, status: 404 }),
    });
    expect(notFunded.reachable).toBe(true);
    expect(notFunded.accountExists).toBe(false);
    expect(notFunded.httpStatus).toBe(404);

    // Non effettua chiamate se non configurato o non valido
    let calledOnMissing = false;
    const unconf = await verifyExternalWalletOnHorizon({
      env: {},
      fetchImpl: async () => {
        calledOnMissing = true;
        return { ok: true, status: 200 };
      },
    });
    expect(unconf.valid).toBe(false);
    expect(calledOnMissing).toBe(false);
  });

  it('integra lo stato read-only con ExternalEngineStatus, integrationsStatus e rotte admin protette', async () => {
    const summary = getExternalWalletSummary({ PI_EXT_WALLET_PUBLIC_KEY: TEST_EXT_PUB });
    expect(summary.valid).toBe(true);
    expect(summary.walletCreatedByApp).toBe(false);
    expect(summary.a2uAllowed).toBe(false);

    const extStatus = getExternalEngineStatus({ PI_EXT_WALLET_PUBLIC_KEY: TEST_EXT_PUB });
    expect(extStatus.capabilities.externalWalletConfigured).toBe(true);
    expect(extStatus.capabilities.blockchainMonitorActive).toBe(false);

    const intStatus = buildIntegrationsStatus({ PI_EXT_WALLET_PUBLIC_KEY: TEST_EXT_PUB });
    expect(intStatus.integrations.PI_EXT_WALLET_PUBLIC_KEY.configured).toBe(true);
    expect(intStatus.groups.externalWallet).toBe(true);

    const handlers = new Map<string, (req: any, res: any) => any>();
    const fakeApp = {
      get: (route: string, fn: any) => handlers.set(`GET ${route}`, fn),
      post: (route: string, fn: any) => handlers.set(`POST ${route}`, fn),
    } as any;
    let user: any = null;
    registerMarketplaceRoutes(fakeApp, {
      getEnv: () => ({ PI_EXT_WALLET_PUBLIC_KEY: TEST_EXT_PUB }),
      verifyRequestUser: async () => user,
    });

    const call = async (key: string) => {
      let status = 200;
      let payload: any = null;
      await handlers.get(key)!(
        { body: {}, headers: {} },
        {
          status(c: number) {
            status = c;
            return this;
          },
          json(d: any) {
            payload = d;
            return this;
          },
        }
      );
      return { status, payload };
    };

    expect((await call('GET /api/external/wallet/status')).status).toBe(200);
    expect((await call('GET /api/admin/external/wallet/verify-horizon')).status).toBe(401);
    user = { uid: 'regular_user' };
    expect((await call('GET /api/admin/external/wallet/verify-horizon')).status).toBe(403);
  });

  it('audit statico: nessuna creazione wallet, nessuna seed, nessun invio transazioni in externalWalletManager.ts', () => {
    const src = fs.readFileSync(path.resolve('server/marketplace/externalWalletManager.ts'), 'utf8');
    expect(src).not.toMatch(/Keypair\.random|generateKey|createWallet/i);
    expect(src).not.toContain('PI_EXT_WALLET_SEED');
    expect(src).not.toContain('PI_EXT_WALLET_PRIVATE_KEY');
    expect(src).not.toContain('/transactions');
    expect(src).not.toContain('method: \'POST\'');
    expect(src).toContain(INTERNAL_PI_SDK_WALLET_ADDRESS);
  });
});
