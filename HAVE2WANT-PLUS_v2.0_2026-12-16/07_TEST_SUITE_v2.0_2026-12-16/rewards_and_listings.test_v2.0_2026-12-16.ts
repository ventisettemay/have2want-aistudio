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

  it('Dovrebbe rispettare i vincoli zero-wallet e zero-payout del Modello v2.0', () => {
    expect(REWARDS_CONFIG.MIN_WITHDRAWAL_PI).toBe(0);
    expect(REWARDS_CONFIG.BLOCKCHAIN_TRANSACTION_FEE_PI).toBe(0);
    expect(REWARDS_CONFIG.PI_REWARDS.REAL_LISTING_VERIFIED).toBe(0);
    expect(REWARDS_CONFIG.PI_REWARDS.REAL_EXCHANGE_CONCLUDED).toBe(0);
  });

  it('Dovrebbe mantenere il saldo interno Pi azzerato (nessuna custodia interna)', () => {
    const state = getPioneerRewardsState();
    expect(state).toBeDefined();
    expect(state.piBalance).toBe(0);
    expect(state.merchantPiBalance).toBe(0);

    state.piBalance = 5;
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

  it('Non deve accreditare ricompense Pi interne tramite creditPiReward nel Modello v2.0', () => {
    const res = creditPiReward('REAL_LISTING_VERIFIED');
    expect(res.success).toBe(false);
    expect(res.piEarned).toBe(0);
    expect(res.newBalancePi).toBe(0);
  });

  it('Dovrebbe disabilitare qualsiasi calcolo prelievo interno (zero-custody v2.0)', () => {
    const breakdown = calculateWithdrawalBreakdown(1.0);
    expect(breakdown.isValidAmount).toBe(false);
    expect(breakdown.feePi).toBe(0);
    expect(breakdown.netReceivedPi).toBe(0);
    expect(breakdown.minPi).toBe(0);
  });

  it('Dovrebbe rifiutare prelievi interni executePiWithdrawal (tutto passa direttamente via Pi Network)', async () => {
    const res = await executePiWithdrawal(0.5, 'pi_wallet_address_valid_123', '@Pioneer_Tester');
    expect(res.success).toBe(false);
    expect(res.txHash).toBeUndefined();
    expect(res.error).toContain('Modello v2.0');
  });

  it('Dovrebbe mantenere disattivato spendPiBalance (pagamenti diretti Pi SDK o Pi Ads)', () => {
    const spendRes = spendPiBalance(0.02, 'Pubblicazione vetrina');
    expect(spendRes.success).toBe(false);
    expect(spendRes.piSpent).toBe(0);
    expect(spendRes.newBalancePi).toBe(0);
  });
});
