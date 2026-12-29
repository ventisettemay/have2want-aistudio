// Route Express read-only per statistiche e contatori Ads (Intervento 2).
// NON modifica importi, pagamenti, ordini, ledger, adStore.ts, adOrders.ts o adService.ts.
// Espone:
//   - GET /api/ads/counter  (pubblico read-only, solo conteggi aggregati anonimi)
//   - GET /api/ads/stats    (protetto: 401 non autenticato, 403 ruolo !== 'platform', 200 piattaforma)

import type { Express } from 'express';
import {
  getCampaign,
  listAllCampaigns,
  listCreativesByCampaign,
  listImpressionsByCampaign,
  safeKey,
} from './adStore';
import {
  adsAuthMiddleware,
  adsRateLimitMiddleware,
  adsRoleMiddleware,
} from './adSecurity';

export interface AdCountersSnapshot {
  impressions: number;
  clicks: number;
  certified: number;
}

const VALID_COUNTER_KEY_RE = /^[A-Za-z0-9_.:-]+$/;

function computeCountersForCampaign(stats?: {
  impressions?: number;
  certifiedImpressions?: number;
}): AdCountersSnapshot {
  const impressions = Number.isFinite(Number(stats?.impressions))
    ? Number(stats?.impressions)
    : 0;
  const certified = Number.isFinite(Number(stats?.certifiedImpressions))
    ? Number(stats?.certifiedImpressions)
    : 0;
  return { impressions, clicks: 0, certified };
}

function computeGlobalCountersAndTotals(): {
  campaigns: number;
  creatives: number;
  impressions: number;
  counters: AdCountersSnapshot;
} {
  const campaigns = listAllCampaigns();
  let creatives = 0;
  let impressionsRecords = 0;
  let totalImpressions = 0;
  let totalCertified = 0;

  for (const campaign of campaigns) {
    creatives += listCreativesByCampaign(campaign.id).length;
    impressionsRecords += listImpressionsByCampaign(campaign.id).length;
    const c = computeCountersForCampaign(campaign.stats);
    totalImpressions += c.impressions;
    totalCertified += c.certified;
  }

  return {
    campaigns: campaigns.length,
    creatives,
    impressions: impressionsRecords,
    counters: {
      impressions: totalImpressions,
      clicks: 0,
      certified: totalCertified,
    },
  };
}

export function registerAdsReadOnlyRoutes(app: Express): void {
  // Contatori aggregati anonimi read-only (zero modifiche a ledger/ordini/campagne).
  app.get('/api/ads/counter', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const rawKey = req.query.key;
      let key = 'global';
      if (rawKey !== undefined) {
        if (typeof rawKey !== 'string') {
          return res.status(400).json({
            success: false,
            code: 'ADS_INVALID_COUNTER_KEY',
            error: 'Parametro query "key" non valido.',
          });
        }
        const trimmed = rawKey.trim();
        if (trimmed !== '') {
          const checked = safeKey(trimmed);
          if (!checked || checked.length > 128 || !VALID_COUNTER_KEY_RE.test(checked)) {
            return res.status(400).json({
              success: false,
              code: 'ADS_INVALID_COUNTER_KEY',
              error: 'Parametro query "key" non valido.',
            });
          }
          key = checked;
        }
      }

      if (key === 'global') {
        const totals = computeGlobalCountersAndTotals();
        return res.status(200).json({
          success: true,
          key,
          counters: totals.counters,
        });
      }

      const campaign = getCampaign(key);
      return res.status(200).json({
        success: true,
        key,
        counters: campaign
          ? computeCountersForCampaign(campaign.stats)
          : { impressions: 0, clicks: 0, certified: 0 },
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Errore lettura contatori Ads',
      });
    }
  });

  // Statistiche globali Ads read-only: riservato a ruolo piattaforma (401/403 sugli altri accessi).
  app.get(
    '/api/ads/stats',
    adsAuthMiddleware,
    adsRateLimitMiddleware,
    adsRoleMiddleware(['platform']),
    (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      try {
        const totals = computeGlobalCountersAndTotals();
        return res.status(200).json({
          success: true,
          campaigns: totals.campaigns,
          creatives: totals.creatives,
          impressions: totals.impressions,
          counters: totals.counters,
        });
      } catch (err: any) {
        return res.status(500).json({
          success: false,
          error: err?.message || 'Errore lettura statistiche globali Ads',
        });
      }
    }
  );
}
