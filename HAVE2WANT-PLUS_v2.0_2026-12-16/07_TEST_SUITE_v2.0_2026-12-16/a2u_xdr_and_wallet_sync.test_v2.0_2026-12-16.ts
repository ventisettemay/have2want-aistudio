import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  encodeStellarStrKey,
  decodeStellarStrKey,
  buildSignedPiPaymentEnvelopeXdr,
  executeServerA2uPayout,
} from '../server/piA2uService';
import { handleWorkerRequest } from '../worker';

describe('A2U Stellar/Horizon Ed25519 XDR Signer & Wallet Points Firestore Sync', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function generateEd25519StrKeyPair() {
    const keyPair = (await crypto.subtle.generateKey(
      { name: 'Ed25519' },
      true,
      ['sign', 'verify']
    )) as CryptoKeyPair;
    const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', keyPair.privateKey));
    const spki = new Uint8Array(await crypto.subtle.exportKey('spki', keyPair.publicKey));
    // RFC 8410 Ed25519: PKCS#8 ultimi 32 byte = seed, SPKI ultimi 32 byte = pubkey
    const seed32 = pkcs8.slice(pkcs8.length - 32);
    const pub32 = spki.slice(spki.length - 32);
    return {
      publicKeyStr: encodeStellarStrKey('public', pub32),
      seedStr: encodeStellarStrKey('seed', seed32),
      publicKey: keyPair.publicKey,
      pub32,
      seed32,
    };
  }

  it('Decodifica StrKey con CRC16 e firma realmente TransactionV1 XDR verificabile con Ed25519', async () => {
    const sender = await generateEd25519StrKeyPair();
    const receiver = await generateEd25519StrKeyPair();

    expect(sender.publicKeyStr).toMatch(/^G[A-Z2-7]{55}$/);
    expect(sender.seedStr).toMatch(/^S[A-Z2-7]{55}$/);
    expect(decodeStellarStrKey(sender.publicKeyStr, 'public')).toEqual(sender.pub32);
    expect(decodeStellarStrKey(sender.seedStr, 'seed')).toEqual(sender.seed32);

    const signed = await buildSignedPiPaymentEnvelopeXdr({
      networkPassphrase: 'Pi Testnet',
      sourcePublicKey: sender.publicKeyStr,
      walletSeed: sender.seedStr,
      destinationAddress: receiver.publicKeyStr,
      amountPi: 1.49,
      memoPaymentId: 'a2u_pay_987',
      accountSequence: '1000',
      nowUnixSeconds: 1700000000,
    });

    expect(signed.txSeqNum).toBe('1001');
    expect(signed.amountStroops).toBe('14900000');
    expect(signed.txHashHex).toMatch(/^[0-9a-f]{64}$/);

    // Decodifica Base64 TransactionEnvelope XDR e verifica firma Ed25519 degli ultimi 64 byte
    const rawBin = atob(signed.envelopeBase64);
    const xdrBytes = new Uint8Array(rawBin.length);
    for (let i = 0; i < rawBin.length; i++) xdrBytes[i] = rawBin.charCodeAt(i);

    const view = new DataView(xdrBytes.buffer);
    expect(view.getUint32(0, false)).toBe(2); // ENVELOPE_TYPE_TX
    const signature64 = xdrBytes.slice(xdrBytes.length - 64);
    const txHashBytes = new Uint8Array(
      signed.txHashHex.match(/.{2}/g)!.map((h) => parseInt(h, 16))
    );

    const isValidSig = await crypto.subtle.verify(
      { name: 'Ed25519' },
      sender.publicKey,
      signature64,
      txHashBytes
    );
    expect(isValidSig).toBe(true);
  });

  it('executeServerA2uPayout usa il signer Ed25519 XDR integrato di default verso Horizon e completa A2U', async () => {
    const sender = await generateEd25519StrKeyPair();
    const receiver = await generateEd25519StrKeyPair();
    const seenUrls: string[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init: any) => {
      const url = typeof input === 'string' ? input : input.url;
      seenUrls.push(`${init?.method || 'GET'} ${url}`);

      if (url.endsWith('/payments/incomplete_server_payments')) {
        return new Response(JSON.stringify({ incomplete_server_payments: [] }), { status: 200 });
      }
      if (url.endsWith('/v2/payments')) {
        return new Response(
          JSON.stringify({ identifier: 'pay_xdr_001', to_address: receiver.publicKeyStr }),
          { status: 200 }
        );
      }
      if (url.includes(`/accounts/${sender.publicKeyStr}`)) {
        return new Response(JSON.stringify({ sequence: '4200' }), { status: 200 });
      }
      if (url.endsWith('/transactions')) {
        expect(String(init?.body || '')).toMatch(/^tx=/);
        return new Response(
          JSON.stringify({ hash: 'horizon_real_ed25519_hash_4201', ledger: 99123 }),
          { status: 200 }
        );
      }
      if (url.endsWith('/payments/pay_xdr_001/complete')) {
        return new Response(JSON.stringify({ identifier: 'pay_xdr_001' }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });

    const result = await executeServerA2uPayout({
      apiKey: 'pi_live_secret_key',
      uid: 'uid_pioneer_1',
      walletAddress: receiver.publicKeyStr,
      netPiSent: 2.49,
      requestedPi: 2.5,
      feeDeducted: 0.01,
      pioneerUsername: '@pioneer_one',
      sandbox: true,
      env: {
        PI_WALLET_PUBLIC_KEY: sender.publicKeyStr,
        PI_WALLET_SEED: sender.seedStr,
      },
    });

    expect(result.status).toBe(200);
    expect(result.body.completed).toBe(true);
    expect(result.body.txHash).toBe('horizon_real_ed25519_hash_4201');
    expect(result.body.ledger).toBe(99123);
    expect(seenUrls.some((u) => u.includes('https://api.testnet.minepi.com/transactions'))).toBe(true);
  });

  it('POST /api/wallet/points restituisce 410 (disattivato nel Modello v2.0)', async () => {
    const resUnauth = await handleWorkerRequest(
      new Request('https://urbano3d.example/api/wallet/points', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ walletId: 'uid_abc', pointsDelta: 120, txId: 'rew_1' }),
      }),
      {}
    );
    expect(resUnauth.status).toBe(410);
    const jsonUnauth: any = await resUnauth.json();
    expect(jsonUnauth.success).toBe(false);
    expect(jsonUnauth.synced).toBe(false);
    expect(jsonUnauth.disabled).toBe(true);

    const resAuth = await handleWorkerRequest(
      new Request('https://urbano3d.example/api/wallet/points', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid_pi_token',
        },
        body: JSON.stringify({
          walletId: 'uid_abc',
          pointsDelta: 120,
          actionType: 'REAL_LISTING_VERIFIED',
          txId: 'rew_verified_1',
        }),
      }),
      {}
    );
    expect(resAuth.status).toBe(410);
    const jsonAuth: any = await resAuth.json();
    expect(jsonAuth.disabled).toBe(true);
  });
});
