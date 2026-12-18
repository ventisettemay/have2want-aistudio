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

  it('Dovrebbe rispettare i vincoli Modello v2.0 (nessuna ricompensa o prelievo utente in Pi)', () => {
    expect(REWARDS_CONFIG.MIN_WITHDRAWAL_PI).toBe(0);
    expect(REWARDS_CONFIG.BLOCKCHAIN_TRANSACTION_FEE_PI).toBe(0);
    expect(REWARDS_CONFIG.PI_REWARDS.REAL_LISTING_VERIFIED).toBe(0);
    expect(REWARDS_CONFIG.PI_REWARDS.REAL_EXCHANGE_CONCLUDED).toBe(0);
  });

  it('Dovrebbe mantenere a zero il saldo Pi del Pioneer nel Modello v2.0', () => {
    const state = getPioneerRewardsState();
    expect(state).toBeDefined();
    expect(state.piBalance).toBe(0);

    state.piBalance = 99;
    savePioneerRewardsState(state);

    const reloaded = getPioneerRewardsState();
    expect(reloaded.piBalance).toBe(0);
  });

  it('Dovrebbe calcolare con accuratezza le distanze geospaziali chilometriche (Haversine)', () => {
    const distRomaMilano = calculateHaversineDistance(41.9028, 12.4964, 45.4642, 9.19);
    expect(distRomaMilano).toBeGreaterThan(470);
    expect(distRomaMilano).toBeLessThan(490);

    const distZero = calculateHaversineDistance(41.9028, 12.4964, 41.9028, 12.4964);
    expect(distZero).toBe(0);
  });

  it('creditPiReward è disattivato nel Modello v2.0 e restituisce 0', () => {
    const res = creditPiReward('REAL_LISTING_VERIFIED');
    expect(res.success).toBe(false);
    expect(res.piEarned).toBe(0);
    expect(res.newBalancePi).toBe(0);
  });

  it('calculateWithdrawalBreakdown indica prelievi disattivati nel Modello v2.0', () => {
    const breakdown = calculateWithdrawalBreakdown(1.0);
    expect(breakdown.isValidAmount).toBe(false);
    expect(breakdown.feePi).toBe(0);
    expect(breakdown.netReceivedPi).toBe(0);
    expect(breakdown.minPi).toBe(0);
  });

  it('executePiWithdrawal è disattivato nel Modello v2.0 (nessuna chiamata server A2U)', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const result = await executePiWithdrawal(0.5, 'pi_wallet_address_valid_123', '@Pioneer_Tester');
    expect(result.success).toBe(false);
    expect(result.error).toContain('Modello v2.0');
    expect(result.txHash).toBeUndefined();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('spendPiBalance è disattivato nel Modello v2.0 e mantiene saldo a 0', () => {
    const spendSimple = spendPiBalance(0.02, 'Pubblicazione vetrina');
    expect(spendSimple.success).toBe(false);
    expect(spendSimple.piSpent).toBe(0);
    expect(spendSimple.newBalancePi).toBe(0);
  });
});
