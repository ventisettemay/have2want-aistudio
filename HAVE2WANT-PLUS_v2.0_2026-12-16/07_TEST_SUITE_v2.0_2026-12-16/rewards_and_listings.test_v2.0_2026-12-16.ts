import { describe, it, expect, vi } from 'vitest';
import {
  REWARDS_CONFIG,
  getPioneerRewardsState,
  savePioneerRewardsState,
  creditPiReward,
  spendPiBalance,
  calculateWithdrawalBreakdown,
  executePiWithdrawal,
} from '../src/lib/communityRewardsService';

describe('Ricompense Pi Coin (π) & Logica Geospaziale Annunci', () => {
  function calculateHaversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371.0;
    const toRad = (deg: number) => (deg * Math.PI) / 180.0;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return Math.round(R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))) * 10) / 10;
  }

  it('Dovrebbe rispettare i vincoli economici esclusivi in Pi Coin (π)', () => {
    expect(REWARDS_CONFIG.MIN_WITHDRAWAL_PI).toBe(0.5);
    expect(REWARDS_CONFIG.BLOCKCHAIN_TRANSACTION_FEE_PI).toBe(0.01);
    expect(REWARDS_CONFIG.PI_REWARDS.REAL_LISTING_VERIFIED).toBe(0.12);
    expect(REWARDS_CONFIG.PI_REWARDS.REAL_EXCHANGE_CONCLUDED).toBe(0.25);
  });

  it('Dovrebbe inizializzare e persistere lo stato del portafoglio Pi del Pioneer', () => {
    const state = getPioneerRewardsState();
    expect(state).toBeDefined();
    expect(state.piBalance).toBeGreaterThanOrEqual(0.12);

    const updatedTarget = Number((state.piBalance + 0.05).toFixed(6));
    state.piBalance = updatedTarget;
    savePioneerRewardsState(state);

    const reloaded = getPioneerRewardsState();
    expect(reloaded.piBalance).toBeCloseTo(updatedTarget, 5);
  });

  it('Dovrebbe calcolare con accuratezza le distanze geospaziali chilometriche (Haversine)', () => {
    const distRomaMilano = calculateHaversineDistance(41.9028, 12.4964, 45.4642, 9.19);
    expect(distRomaMilano).toBeGreaterThan(470);
    expect(distRomaMilano).toBeLessThan(490);

    const distZero = calculateHaversineDistance(41.9028, 12.4964, 41.9028, 12.4964);
    expect(distZero).toBe(0);
  });

  it('Dovrebbe accreditare Pi Coin diretti per azioni comunitarie (creditPiReward)', () => {
    const before = getPioneerRewardsState().piBalance;
    const res = creditPiReward('REAL_LISTING_VERIFIED');

    expect(res.success).toBe(true);
    expect(res.piEarned).toBe(0.12);
    expect(res.newBalancePi).toBeCloseTo(before + 0.12, 5);
  });

  it('Dovrebbe calcolare la ripartizione del prelievo rispettando soglie e commissioni', () => {
    const validBreakdown = calculateWithdrawalBreakdown(1.0);
    expect(validBreakdown.isValidAmount).toBe(true);
    expect(validBreakdown.feePi).toBe(0.01);
    expect(validBreakdown.netReceivedPi).toBe(0.99);
    expect(validBreakdown.minPi).toBe(0.5);

    const invalidBreakdown = calculateWithdrawalBreakdown(0.2);
    expect(invalidBreakdown.isValidAmount).toBe(false);
    expect(invalidBreakdown.netReceivedPi).toBe(0);
  });

  it('Dovrebbe gestire la procedura di prelievo Pi (executePiWithdrawal) con validazione completa', async () => {
    creditPiReward('REAL_EXCHANGE_CONCLUDED');
    creditPiReward('REAL_EXCHANGE_CONCLUDED');

    const failMin = await executePiWithdrawal(0.2, 'pi_wallet_address_xyz');
    expect(failMin.success).toBe(false);
    expect(failMin.error).toContain('soglia minima');

    const failWallet = await executePiWithdrawal(0.5, '');
    expect(failWallet.success).toBe(false);
    expect(failWallet.error).toContain('indirizzo Pi Wallet');

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        txHash: 'pi_live_tx_confirmed_123',
        netPiSent: 0.49,
        feeDeducted: 0.01,
        mode: 'live_pi_api',
      }),
    }));
    const success = await executePiWithdrawal(0.5, 'pi_wallet_address_valid_123', '@Pioneer_Tester');
    expect(success.success).toBe(true);
    expect(success.netPiSent).toBe(0.49);
    expect(success.txHash).toMatch(/^pi_live_tx_/);
    vi.unstubAllGlobals();

    const failInsufficient = await executePiWithdrawal(50.0, 'pi_wallet_address_valid_123');
    expect(failInsufficient.success).toBe(false);
    expect(failInsufficient.error).toContain('Saldo Pi insufficiente');
  });

  it('Non deve dichiarare un prelievo riuscito senza conferma del server Pi', async () => {
    creditPiReward('REAL_EXCHANGE_CONCLUDED');
    const before = getPioneerRewardsState().piBalance;

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'PI_API_KEY non configurata' }),
    }));

    const result = await executePiWithdrawal(0.5, 'pi_wallet_address_valid_123', '@Pioneer_Tester');
    vi.unstubAllGlobals();

    expect(result.success).toBe(false);
    expect(result.txHash).toBeUndefined();
    expect(getPioneerRewardsState().piBalance).toBeCloseTo(before, 5);
  });

  it('Dovrebbe scalare Pi Coin con spendPiBalance e bloccare se saldo insufficiente', () => {
    const st = getPioneerRewardsState();
    st.piBalance = 0.06;
    savePioneerRewardsState(st);

    const spendSimple = spendPiBalance(0.02, 'Pubblicazione vetrina');
    expect(spendSimple.success).toBe(true);
    expect(spendSimple.piSpent).toBe(0.02);
    expect(spendSimple.newBalancePi).toBeCloseTo(0.04, 5);

    const spendPromo = spendPiBalance(0.04, 'Spinta locale');
    expect(spendPromo.success).toBe(true);
    expect(spendPromo.piSpent).toBe(0.04);
    expect(spendPromo.newBalancePi).toBe(0);

    const failInsufficient = spendPiBalance(0.02, 'Spesa senza saldo');
    expect(failInsufficient.success).toBe(false);
    expect(failInsufficient.piSpent).toBe(0);
    expect(failInsufficient.newBalancePi).toBe(0);
  });
});
