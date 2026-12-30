/**
 * Registrazione rotte API isolate per i tre motori (Fase 2 — sola infrastruttura).
 * Non altera alcuna rotta `/api/pi/*` o `/api/ads/*` esistente.
 * Nessun ordine fittizio, nessun wallet simulato, nessun pagamento automatico.
 */

import type { Express, Request, Response } from 'express';
import { getInternalCoreStatus } from './internalCoreBoundary';
import {
  getExternalEngineStatus,
} from './externalEngineScaffold';
import {
  checkOrderPaymentOnHorizon,
  confirmExternalOrderWithPiSdkPayment,
  createExternalOrder,
  expireStaleAwaitingPaymentOrder,
  fulfillConfirmedOrderWithCode,
  getExternalOrderForActor,
  listExternalOrdersForAdmin,
  listExternalOrdersForUser,
  transitionExternalOrderState,
  type OrderManagerEnv,
} from './externalOrderManager';
import { listPricedManagedCatalog } from './managedCatalog';
import type { PriceLockDeps } from '../pricing/priceLock';
import {
  getAffiliateEngineStatus,
  resolveAllowedAffiliateDomains,
  validateAffiliateTargetUrl,
  type AffiliateEnv,
} from './affiliateEngineScaffold';
import {
  createAffiliateLink,
  getAffiliateStatsForAdmin,
  listAffiliateCatalogLinks,
  resolveAndTrackAffiliateClick,
  updateAffiliateLink,
} from './affiliateManager';
import {
  getExternalWalletSummary,
  verifyExternalWalletOnHorizon,
  type ExternalWalletEnv,
} from './externalWalletManager';
import {
  getBlockchainMonitorStatus,
  scanExternalWalletPaymentsOnHorizon,
  verifyTransactionOnHorizon,
  type PiMonitorEnv,
} from './piBlockchainMonitor';
import {
  executeExchangeStep,
  getExchangeConnectorStatus,
  listOrderExchangeTransactions,
  type ExchangeConnectorEnv,
} from './exchangeConnector';
import {
  executeSupplierStep,
  getSupplierConnectorStatus,
  listOrderSupplierTransactions,
  type SupplierConnectorEnv,
} from './supplierConnector';
import {
  getAdminNotifierStatus,
  notifyAdminOrderConfirmed,
  type AdminNotifierEnv,
} from './adminNotifier';
import {
  executeOrderDelivery,
  getDeliveryManagerStatus,
  getOrderDeliveryForActor,
  type DeliveryManagerEnv,
} from './deliveryManager';
import {
  getNotificationServiceStatus,
  notifyUserOrderStatus,
  type NotificationServiceEnv,
} from './notificationService';
import { hasForbiddenClientPaymentClaim, hasVerifiedAdminClaim } from './accessGuard';
import type { MarketplaceDbEnv } from './firestoreSchema';
import { MARKETPLACE_COLLECTIONS } from './types';

export interface VerifiedMarketplaceUser {
  uid: string;
  email?: string;
  isAdminClaim?: boolean;
}

export interface MarketplaceRouteDeps {
  getEnv: () => MarketplaceDbEnv &
    ExternalWalletEnv &
    PiMonitorEnv &
    OrderManagerEnv &
    ExchangeConnectorEnv &
    SupplierConnectorEnv &
    AdminNotifierEnv &
    DeliveryManagerEnv &
    NotificationServiceEnv &
    AffiliateEnv & { PI_API_KEY?: string; ZERO_REWARD_MODE?: string };
  verifyRequestUser: (req: Request) => Promise<VerifiedMarketplaceUser | null>;
  getPriceLockDeps?: () => PriceLockDeps | null;
}

export function registerMarketplaceRoutes(app: Express, deps: MarketplaceRouteDeps): void {
  // 1. Stato architetturale globale (soli booleani/metadati sicuri, zero segreti)
  app.get('/api/marketplace/architecture/status', (_req: Request, res: Response) => {
    const env = deps.getEnv();
    return res.status(200).json({
      success: true,
      phase: 'PHASE_8_AFFILIATE_ENGINE_READY',
      flows: {
        internal: getInternalCoreStatus(env),
        external: getExternalEngineStatus(env),
        affiliate: getAffiliateEngineStatus(env),
      },
      newFirestoreCollections: Object.values(MARKETPLACE_COLLECTIONS),
    });
  });

  // 2. Core Interno (read-only boundary status)
  app.get('/api/internal/core/status', (_req: Request, res: Response) => {
    return res.status(200).json({
      success: true,
      ...getInternalCoreStatus(deps.getEnv()),
    });
  });

  // 3. External Engine (read-only status + stato collegamento wallet + contratto fail-closed creazione ordine)
  app.get('/api/external/status', (_req: Request, res: Response) => {
    return res.status(200).json({
      success: true,
      ...getExternalEngineStatus(deps.getEnv()),
    });
  });

  app.get('/api/external/wallet/status', (_req: Request, res: Response) => {
    return res.status(200).json({
      success: true,
      ...getExternalWalletSummary(deps.getEnv()),
    });
  });

  app.get('/api/external/catalog', async (req: Request, res: Response) => {
    const countryCode = typeof req.query?.countryCode === 'string' ? req.query.countryCode : undefined;
    const result = await listPricedManagedCatalog({ countryCode });
    if (result.ok === false && 'error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
      });
    }
    return res.status(200).json({
      success: true,
      piPriceUsd: result.piPriceUsd,
      piPriceSource: result.piPriceSource,
      piPriceFetchedAt: result.piPriceFetchedAt,
      piPriceIsStale: result.piPriceIsStale,
      items: result.items,
    });
  });

  app.post('/api/external/orders', async (req: Request, res: Response) => {
    const user = await deps.verifyRequestUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticazione richiesta per accedere all’External Engine.',
      });
    }

    const env = deps.getEnv();
    const priceLockDeps = deps.getPriceLockDeps ? deps.getPriceLockDeps() || undefined : undefined;
    const result = await createExternalOrder({
      userUid: user.uid,
      body: req.body,
      env,
      priceLockDeps,
    });

    if (result.ok === false && 'error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
      });
    }

    return res.status(result.status).json({
      success: true,
      idempotentReplay: result.idempotentReplay,
      order: result.customerView,
      paymentInstructions: result.paymentInstructions,
    });
  });

  app.get('/api/external/orders', async (req: Request, res: Response) => {
    const user = await deps.verifyRequestUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticazione richiesta per visualizzare i tuoi ordini.',
      });
    }

    const limitParam = req.query?.limit ? Number(req.query.limit) : 20;
    const result = await listExternalOrdersForUser({
      userUid: user.uid,
      limit: Number.isFinite(limitParam) ? limitParam : 20,
      env: deps.getEnv(),
    });

    if (result.ok === false && 'error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
      });
    }

    return res.status(200).json({
      success: true,
      orders: result.orders,
    });
  });

  app.get('/api/external/orders/:orderId', async (req: Request, res: Response) => {
    const user = await deps.verifyRequestUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticazione richiesta per consultare l’ordine.',
      });
    }

    const env = deps.getEnv();
    const isAdmin = hasVerifiedAdminClaim(env, user);
    const result = await getExternalOrderForActor({
      orderId: String(req.params.orderId || ''),
      actor: { type: isAdmin ? 'ADMIN' : 'USER', uid: user.uid, isAdmin },
      env,
    });

    if (result.ok === false && 'error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
      });
    }

    return res.status(200).json({
      success: true,
      order: result.customerView,
      deliveryCode: result.deliveryCode,
      paymentInstructions: result.paymentInstructions,
      ...(isAdmin ? { internalOrder: result.order, events: result.events } : {}),
    });
  });

  app.post('/api/external/orders/:orderId/check-payment', async (req: Request, res: Response) => {
    const user = await deps.verifyRequestUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticazione richiesta per verificare il pagamento dell’ordine.',
      });
    }

    if (hasForbiddenClientPaymentClaim(req.body)) {
      return res.status(400).json({
        success: false,
        code: 'FORBIDDEN_CLIENT_CLAIM',
        error:
          'Campi dichiarati dal client (manualTxId, screenshot, status, amountPi, verified) non sono consentiti: la verifica avviene solo su Horizon tramite txHash.',
      });
    }

    const env = deps.getEnv();
    const isAdmin = hasVerifiedAdminClaim(env, user);
    const result = await checkOrderPaymentOnHorizon({
      orderId: String(req.params.orderId || ''),
      txHash: req.body?.txHash,
      actor: { type: isAdmin ? 'ADMIN' : 'USER', uid: user.uid, isAdmin },
      env,
      persistMonitor: true,
    });

    if (result.ok === false && 'error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
      });
    }

    return res.status(200).json({
      success: true,
      order: result.customerView,
      verificationStatus: result.verificationStatus,
      advanced: result.advanced,
      alreadyProcessed: result.alreadyProcessed,
      reason: result.reason,
    });
  });

  app.post('/api/external/orders/:orderId/confirm-pi-sdk', async (req: Request, res: Response) => {
    const user = await deps.verifyRequestUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticazione richiesta per confermare il pagamento Pi SDK.',
      });
    }

    if (hasForbiddenClientPaymentClaim(req.body)) {
      return res.status(400).json({
        success: false,
        code: 'FORBIDDEN_CLIENT_CLAIM',
        error:
          'Campi dichiarati dal client (status, amountPi, verified, manualTxId) non sono consentiti: la verifica avviene solo tramite api.minepi.com con paymentId.',
      });
    }

    const env = deps.getEnv();
    const isAdmin = hasVerifiedAdminClaim(env, user);
    const result = await confirmExternalOrderWithPiSdkPayment({
      orderId: String(req.params.orderId || ''),
      paymentId: req.body?.paymentId,
      actor: { type: isAdmin ? 'ADMIN' : 'USER', uid: user.uid, isAdmin },
      env,
    });

    if (result.ok === false && 'error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
      });
    }

    return res.status(200).json({
      success: true,
      order: result.customerView,
      alreadyProcessed: result.alreadyProcessed,
      advanced: result.advanced,
      adminNotified: result.adminNotified,
      piSdkPaymentId: result.piSdkPaymentId,
      txId: result.txId,
    });
  });

  // 4. Affiliate Engine (read-only status + validazione sicura URL affiliato)
  app.get('/api/affiliate/status', (_req: Request, res: Response) => {
    return res.status(200).json({
      success: true,
      ...getAffiliateEngineStatus(deps.getEnv()),
    });
  });

  app.post('/api/affiliate/validate-url', async (req: Request, res: Response) => {
    const user = await deps.verifyRequestUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticazione richiesta.',
      });
    }

    const checked = validateAffiliateTargetUrl(
      req.body?.url,
      resolveAllowedAffiliateDomains(deps.getEnv())
    );
    if (checked.ok === false && 'error' in checked) {
      return res.status(400).json({
        success: false,
        code: 'AFFILIATE_URL_REJECTED',
        error: checked.error,
      });
    }

    return res.status(200).json({
      success: true,
      valid: true,
      domain: checked.domain,
      normalizedUrl: checked.normalizedUrl,
    });
  });

  // 5. Area Admin External Engine (protetta da autenticazione + claim admin verificato server-side)
  app.get('/api/admin/external/status', async (req: Request, res: Response) => {
    const user = await deps.verifyRequestUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticazione richiesta per l’area amministrazione.',
      });
    }

    const env = deps.getEnv();
    if (!hasVerifiedAdminClaim(env, user)) {
      return res.status(403).json({
        success: false,
        code: 'ADMIN_FORBIDDEN',
        error: 'Accesso riservato agli amministratori autorizzati lato server.',
      });
    }

    return res.status(200).json({
      success: true,
      adminUid: user.uid,
      external: getExternalEngineStatus(env),
      affiliate: getAffiliateEngineStatus(env),
    });
  });

  app.get('/api/admin/external/wallet/verify-horizon', async (req: Request, res: Response) => {
    const user = await deps.verifyRequestUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticazione richiesta per verificare il collegamento Horizon.',
      });
    }

    const env = deps.getEnv();
    if (!hasVerifiedAdminClaim(env, user)) {
      return res.status(403).json({
        success: false,
        code: 'ADMIN_FORBIDDEN',
        error: 'Accesso riservato agli amministratori autorizzati lato server.',
      });
    }

    const report = await verifyExternalWalletOnHorizon({ env });
    return res.status(report.valid ? 200 : 400).json({
      success: report.valid && report.reachable,
      ...report,
    });
  });

  // 6. Pi Blockchain Monitor (Fase 4 — solo admin, solo GET verso Horizon, fail-closed se Firestore assente)
  app.get('/api/admin/external/monitor/status', async (req: Request, res: Response) => {
    const user = await deps.verifyRequestUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticazione richiesta per lo stato del Blockchain Monitor.',
      });
    }

    const env = deps.getEnv();
    if (!hasVerifiedAdminClaim(env, user)) {
      return res.status(403).json({
        success: false,
        code: 'ADMIN_FORBIDDEN',
        error: 'Accesso riservato agli amministratori autorizzati lato server.',
      });
    }

    return res.status(200).json({
      success: true,
      ...getBlockchainMonitorStatus(env),
    });
  });

  app.post('/api/admin/external/monitor/scan', async (req: Request, res: Response) => {
    const user = await deps.verifyRequestUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticazione richiesta per avviare la scansione Horizon.',
      });
    }

    const env = deps.getEnv();
    if (!hasVerifiedAdminClaim(env, user)) {
      return res.status(403).json({
        success: false,
        code: 'ADMIN_FORBIDDEN',
        error: 'Accesso riservato agli amministratori autorizzati lato server.',
      });
    }

    if (hasForbiddenClientPaymentClaim(req.body)) {
      return res.status(400).json({
        success: false,
        code: 'FORBIDDEN_CLIENT_CLAIM',
        error: 'Campi di conferma manuale, importo o stato non sono consentiti nella scansione Horizon.',
      });
    }

    const result = await scanExternalWalletPaymentsOnHorizon({
      cursor: req.body?.cursor,
      limit: req.body?.limit,
      env,
      persist: true,
    });

    if (result.ok === false && 'error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
      });
    }

    return res.status(200).json({
      success: true,
      ...result,
    });
  });

  app.post('/api/admin/external/monitor/verify-tx', async (req: Request, res: Response) => {
    const user = await deps.verifyRequestUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticazione richiesta per verificare una transazione su Horizon.',
      });
    }

    const env = deps.getEnv();
    if (!hasVerifiedAdminClaim(env, user)) {
      return res.status(403).json({
        success: false,
        code: 'ADMIN_FORBIDDEN',
        error: 'Accesso riservato agli amministratori autorizzati lato server.',
      });
    }

    if (hasForbiddenClientPaymentClaim(req.body)) {
      return res.status(400).json({
        success: false,
        code: 'FORBIDDEN_CLIENT_CLAIM',
        error:
          'Campi dichiarati dal client (manualTxId, screenshot, status, amountPi, verified) non sono consentiti: è ammesso solo txHash come chiave di ricerca su Horizon.',
      });
    }

    const result = await verifyTransactionOnHorizon({
      txHash: req.body?.txHash,
      env,
      persist: true,
    });

    if (result.ok === false && 'error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
      });
    }

    return res.status(200).json({
      success: true,
      ...result.outcome,
    });
  });

  // 7. Lista & Transizioni ordine Admin (Fase 5–9 — nessuna conferma manuale di pagamento ammessa)
  app.get('/api/admin/external/orders', async (req: Request, res: Response) => {
    const user = await deps.verifyRequestUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticazione richiesta per consultare gli ordini esterni Admin.',
      });
    }

    const env = deps.getEnv();
    if (!hasVerifiedAdminClaim(env, user)) {
      return res.status(403).json({
        success: false,
        code: 'ADMIN_FORBIDDEN',
        error: 'Accesso riservato agli amministratori autorizzati lato server.',
      });
    }

    const limitParam = req.query?.limit ? Number(req.query.limit) : 50;
    const result = await listExternalOrdersForAdmin({
      limit: Number.isFinite(limitParam) ? limitParam : 50,
      env,
    });

    if (result.ok === false && 'error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
      });
    }

    return res.status(200).json({
      success: true,
      orders: result.orders,
      accountingSummary: result.accountingSummary,
    });
  });

  app.post('/api/admin/external/orders/:orderId/transition', async (req: Request, res: Response) => {
    const user = await deps.verifyRequestUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticazione richiesta per gestire gli ordini esterni.',
      });
    }

    const env = deps.getEnv();
    if (!hasVerifiedAdminClaim(env, user)) {
      return res.status(403).json({
        success: false,
        code: 'ADMIN_FORBIDDEN',
        error: 'Accesso riservato agli amministratori autorizzati lato server.',
      });
    }

    const result = await transitionExternalOrderState({
      orderId: String(req.params.orderId || ''),
      toState: req.body?.toState,
      actor: { type: 'ADMIN', uid: user.uid, isAdmin: true },
      reason: req.body?.reason,
      supplierId: req.body?.supplierId,
      supplierRef: req.body?.supplierRef,
      refundRef: req.body?.refundRef,
      deliverySummaryInput: req.body?.deliverySummary,
      idempotencyKey: req.body?.idempotencyKey,
      env,
    });

    if (result.ok === false && 'error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
      });
    }

    return res.status(200).json({
      success: true,
      order: result.order,
      customerView: result.customerView,
      event: result.event,
    });
  });

  app.post('/api/admin/external/orders/:orderId/expire', async (req: Request, res: Response) => {
    const user = await deps.verifyRequestUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticazione richiesta per chiudere ordini scaduti.',
      });
    }

    const env = deps.getEnv();
    if (!hasVerifiedAdminClaim(env, user)) {
      return res.status(403).json({
        success: false,
        code: 'ADMIN_FORBIDDEN',
        error: 'Accesso riservato agli amministratori autorizzati lato server.',
      });
    }

    const result = await expireStaleAwaitingPaymentOrder({
      orderId: String(req.params.orderId || ''),
      actor: { type: 'ADMIN', uid: user.uid, isAdmin: true },
      env,
    });

    if (result.ok === false && 'error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
      });
    }

    return res.status(200).json({
      success: true,
      order: result.order,
      customerView: result.customerView,
      event: result.event,
    });
  });

  app.post('/api/admin/external/orders/:orderId/fulfill', async (req: Request, res: Response) => {
    const user = await deps.verifyRequestUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticazione richiesta per evadere l’ordine con codice cifrato.',
      });
    }

    const env = deps.getEnv();
    if (!hasVerifiedAdminClaim(env, user)) {
      return res.status(403).json({
        success: false,
        code: 'ADMIN_FORBIDDEN',
        error: 'Accesso riservato agli amministratori autorizzati lato server.',
      });
    }

    if (hasForbiddenClientPaymentClaim(req.body)) {
      return res.status(400).json({
        success: false,
        code: 'FORBIDDEN_CLIENT_CLAIM',
        error: 'Campi di pagamento o stato dichiarati dal client non sono consentiti.',
      });
    }

    const result = await fulfillConfirmedOrderWithCode({
      orderId: String(req.params.orderId || ''),
      deliveryCode: req.body?.deliveryCode,
      supplierRef: req.body?.supplierRef,
      supplierId: req.body?.supplierId,
      deliveryType: req.body?.deliveryType,
      referenceNote: req.body?.referenceNote,
      adminUid: user.uid,
      idempotencyKey: req.body?.idempotencyKey,
      env,
    });

    if (result.ok === false && 'error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
      });
    }

    return res.status(200).json({
      success: true,
      orderId: result.orderId,
      status: result.status,
      deliveredAt: result.deliveredAt,
      supplierRef: result.supplierRef,
      order: result.order,
      customerView: result.customerView,
      events: result.events,
    });
  });

  // 8. Fase 6 — Exchange Connector, Supplier Connector & Notifica Telegram (solo Admin)
  app.get('/api/admin/external/connectors/status', async (req: Request, res: Response) => {
    const user = await deps.verifyRequestUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticazione richiesta per lo stato dei connettori esterni.',
      });
    }

    const env = deps.getEnv();
    if (!hasVerifiedAdminClaim(env, user)) {
      return res.status(403).json({
        success: false,
        code: 'ADMIN_FORBIDDEN',
        error: 'Accesso riservato agli amministratori autorizzati lato server.',
      });
    }

    return res.status(200).json({
      success: true,
      exchange: getExchangeConnectorStatus(env),
      supplier: getSupplierConnectorStatus(env),
      notifier: getAdminNotifierStatus(env),
      deliveryManager: getDeliveryManagerStatus(env),
      notificationService: getNotificationServiceStatus(env),
    });
  });

  app.get('/api/admin/external/orders/:orderId/connectors', async (req: Request, res: Response) => {
    const user = await deps.verifyRequestUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticazione richiesta per consultare i connettori dell’ordine.',
      });
    }

    const env = deps.getEnv();
    if (!hasVerifiedAdminClaim(env, user)) {
      return res.status(403).json({
        success: false,
        code: 'ADMIN_FORBIDDEN',
        error: 'Accesso riservato agli amministratori autorizzati lato server.',
      });
    }

    const orderId = String(req.params.orderId || '');
    const [exchRes, suppRes] = await Promise.all([
      listOrderExchangeTransactions({ orderId, env }),
      listOrderSupplierTransactions({ orderId, env }),
    ]);

    if (exchRes.ok === false && 'error' in exchRes) {
      return res.status(exchRes.status).json({
        success: false,
        code: exchRes.code,
        error: exchRes.error,
      });
    }
    if (suppRes.ok === false && 'error' in suppRes) {
      return res.status(suppRes.status).json({
        success: false,
        code: suppRes.code,
        error: suppRes.error,
      });
    }

    return res.status(200).json({
      success: true,
      orderId,
      exchangeTransactions: exchRes.items,
      supplierTransactions: suppRes.items,
    });
  });

  app.post('/api/admin/external/orders/:orderId/exchange', async (req: Request, res: Response) => {
    const user = await deps.verifyRequestUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticazione richiesta per avviare Exchange Connector.',
      });
    }

    const env = deps.getEnv();
    if (!hasVerifiedAdminClaim(env, user)) {
      return res.status(403).json({
        success: false,
        code: 'ADMIN_FORBIDDEN',
        error: 'Accesso riservato agli amministratori autorizzati lato server.',
      });
    }

    if (hasForbiddenClientPaymentClaim(req.body)) {
      return res.status(400).json({
        success: false,
        code: 'FORBIDDEN_CLIENT_CLAIM',
        error: 'Campi di stato o pagamento dichiarati dal client non sono consentiti.',
      });
    }

    const result = await executeExchangeStep({
      orderId: String(req.params.orderId || ''),
      executionMode: req.body?.executionMode,
      pair: req.body?.pair,
      side: req.body?.side,
      amountIn: req.body?.amountIn,
      amountOut: req.body?.amountOut,
      externalRef: req.body?.externalRef,
      manualStatus: req.body?.manualStatus,
      providerLabel: req.body?.providerLabel,
      idempotencyKey: req.body?.idempotencyKey,
      adminUid: user.uid,
      env,
    });

    if (result.ok === false && 'error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
      });
    }

    return res.status(200).json({
      success: true,
      idempotentReplay: result.idempotentReplay,
      exchangeTx: result.exchangeTx,
      order: result.order,
      events: result.events,
    });
  });

  app.post('/api/admin/external/orders/:orderId/supplier', async (req: Request, res: Response) => {
    const user = await deps.verifyRequestUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticazione richiesta per avviare Supplier Connector.',
      });
    }

    const env = deps.getEnv();
    if (!hasVerifiedAdminClaim(env, user)) {
      return res.status(403).json({
        success: false,
        code: 'ADMIN_FORBIDDEN',
        error: 'Accesso riservato agli amministratori autorizzati lato server.',
      });
    }

    if (hasForbiddenClientPaymentClaim(req.body)) {
      return res.status(400).json({
        success: false,
        code: 'FORBIDDEN_CLIENT_CLAIM',
        error: 'Campi di stato o pagamento dichiarati dal client non sono consentiti.',
      });
    }

    const result = await executeSupplierStep({
      orderId: String(req.params.orderId || ''),
      executionMode: req.body?.executionMode,
      supplierId: req.body?.supplierId,
      supplierOrderRef: req.body?.supplierOrderRef,
      paymentMethod: req.body?.paymentMethod,
      amountRef: req.body?.amountRef,
      currencyRef: req.body?.currencyRef,
      manualStatus: req.body?.manualStatus,
      deliveryCode: req.body?.deliveryCode,
      deliveryType: req.body?.deliveryType,
      referenceNote: req.body?.referenceNote,
      idempotencyKey: req.body?.idempotencyKey,
      adminUid: user.uid,
      env,
    });

    if (result.ok === false && 'error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
      });
    }

    return res.status(200).json({
      success: true,
      idempotentReplay: result.idempotentReplay,
      supplierTx: result.supplierTx,
      ...(result.delivery ? { delivery: result.delivery } : {}),
      order: result.order,
      events: result.events,
      deliveredWithEncryptedCode: result.deliveredWithEncryptedCode,
      userNotified: result.userNotified,
    });
  });

  app.post('/api/admin/external/orders/:orderId/notify-telegram', async (req: Request, res: Response) => {
    const user = await deps.verifyRequestUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticazione richiesta per inviare la notifica Telegram.',
      });
    }

    const env = deps.getEnv();
    if (!hasVerifiedAdminClaim(env, user)) {
      return res.status(403).json({
        success: false,
        code: 'ADMIN_FORBIDDEN',
        error: 'Accesso riservato agli amministratori autorizzati lato server.',
      });
    }

    const orderRes = await getExternalOrderForActor({
      orderId: String(req.params.orderId || ''),
      actor: { type: 'ADMIN', uid: user.uid, isAdmin: true },
      env,
    });
    if (orderRes.ok === false && 'error' in orderRes) {
      return res.status(orderRes.status).json({
        success: false,
        code: orderRes.code,
        error: orderRes.error,
      });
    }

    const notifyRes = await notifyAdminOrderConfirmed({
      order: orderRes.order,
      env,
    });
    if (notifyRes.ok === false && 'error' in notifyRes) {
      return res.status(notifyRes.status).json({
        success: false,
        code: notifyRes.code,
        error: notifyRes.error,
      });
    }

    return res.status(200).json({
      success: true,
      messageId: notifyRes.messageId,
      orderUrl: notifyRes.orderUrl,
    });
  });

  // 9. Fase 7 — Delivery Manager & Notification Service
  app.get('/api/external/orders/:orderId/delivery', async (req: Request, res: Response) => {
    const user = await deps.verifyRequestUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticazione richiesta per consultare i dettagli di consegna.',
      });
    }

    const env = deps.getEnv();
    const isAdmin = hasVerifiedAdminClaim(env, user);
    const result = await getOrderDeliveryForActor({
      orderId: String(req.params.orderId || ''),
      actor: { type: isAdmin ? 'ADMIN' : 'USER', uid: user.uid, isAdmin },
      env,
    });

    if (result.ok === false && 'error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
      });
    }

    return res.status(200).json({
      success: true,
      orderId: result.orderId,
      orderStatus: result.orderStatus,
      delivery: result.delivery,
      deliverySummary: result.deliverySummary,
      deliveryCode: result.deliveryCode,
    });
  });

  app.post('/api/admin/external/orders/:orderId/deliver', async (req: Request, res: Response) => {
    const user = await deps.verifyRequestUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticazione richiesta per eseguire la consegna ordine.',
      });
    }

    const env = deps.getEnv();
    if (!hasVerifiedAdminClaim(env, user)) {
      return res.status(403).json({
        success: false,
        code: 'ADMIN_FORBIDDEN',
        error: 'Accesso riservato agli amministratori autorizzati lato server.',
      });
    }

    if (hasForbiddenClientPaymentClaim(req.body)) {
      return res.status(400).json({
        success: false,
        code: 'FORBIDDEN_CLIENT_CLAIM',
        error: 'Campi di stato o pagamento dichiarati dal client non sono consentiti.',
      });
    }

    const result = await executeOrderDelivery({
      orderId: String(req.params.orderId || ''),
      deliveryType: req.body?.deliveryType,
      outcomeStatus: req.body?.outcomeStatus,
      deliveryCode: req.body?.deliveryCode,
      trackingCode: req.body?.trackingCode,
      carrier: req.body?.carrier,
      referenceNote: req.body?.referenceNote,
      failureReason: req.body?.failureReason,
      markOrderFailed: req.body?.markOrderFailed,
      supplierRef: req.body?.supplierRef,
      supplierId: req.body?.supplierId,
      idempotencyKey: req.body?.idempotencyKey,
      adminUid: user.uid,
      env,
    });

    if (result.ok === false && 'error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
      });
    }

    return res.status(200).json({
      success: true,
      idempotentReplay: result.idempotentReplay,
      delivery: result.delivery,
      order: result.order,
      events: result.events,
      userNotified: result.userNotified,
      adminNotified: result.adminNotified,
    });
  });

  app.post('/api/admin/external/orders/:orderId/notify-user', async (req: Request, res: Response) => {
    const user = await deps.verifyRequestUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticazione richiesta per inviare la notifica utente.',
      });
    }

    const env = deps.getEnv();
    if (!hasVerifiedAdminClaim(env, user)) {
      return res.status(403).json({
        success: false,
        code: 'ADMIN_FORBIDDEN',
        error: 'Accesso riservato agli amministratori autorizzati lato server.',
      });
    }

    const orderRes = await getExternalOrderForActor({
      orderId: String(req.params.orderId || ''),
      actor: { type: 'ADMIN', uid: user.uid, isAdmin: true },
      env,
    });
    if (orderRes.ok === false && 'error' in orderRes) {
      return res.status(orderRes.status).json({
        success: false,
        code: orderRes.code,
        error: orderRes.error,
      });
    }

    const notifyRes = await notifyUserOrderStatus({
      order: orderRes.order,
      idempotencyKey: typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey : undefined,
      env,
    });
    if (notifyRes.ok === false && 'error' in notifyRes) {
      return res.status(notifyRes.status).json({
        success: false,
        code: notifyRes.code,
        error: notifyRes.error,
      });
    }

    return res.status(200).json({
      success: true,
      notificationId: notifyRes.notificationId,
      status: notifyRes.status,
      auditRecorded: notifyRes.auditRecorded,
      notification: notifyRes.payload,
    });
  });

  // 10. Fase 8 — Affiliate Engine (catalogo pubblico, redirect sicuro con deduplica click, CRUD & stats Admin)
  app.get('/api/affiliate/links', async (req: Request, res: Response) => {
    const limitParam = req.query?.limit ? Number(req.query.limit) : 50;
    const result = await listAffiliateCatalogLinks({
      productId: typeof req.query?.productId === 'string' ? req.query.productId : undefined,
      category: typeof req.query?.category === 'string' ? req.query.category : undefined,
      countryCode: typeof req.query?.countryCode === 'string' ? req.query.countryCode : undefined,
      partnerNetwork: typeof req.query?.partnerNetwork === 'string' ? req.query.partnerNetwork : undefined,
      activeOnly: true,
      limit: Number.isFinite(limitParam) ? limitParam : 50,
      env: deps.getEnv(),
    });

    if (result.ok === false && 'error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
      });
    }

    return res.status(200).json({
      success: true,
      flow: 'AFFILIATE',
      directPaymentsAllowed: false,
      internalOrdersCreated: false,
      links: result.links,
    });
  });

  app.get('/api/affiliate/go/:linkId', async (req: Request, res: Response) => {
    const result = await resolveAndTrackAffiliateClick({
      linkId: String(req.params.linkId || ''),
      countryCode: typeof req.query?.countryCode === 'string' ? req.query.countryCode : undefined,
      referrerUrl: req.headers.referer || req.headers.referrer,
      userAgent: req.headers['user-agent'],
      env: deps.getEnv(),
    });

    if (result.ok === false && 'error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
      });
    }

    if (String(req.query?.mode || '').toLowerCase() === 'json') {
      return res.status(200).json({
        success: true,
        flow: 'AFFILIATE',
        linkId: result.linkId,
        targetUrl: result.targetUrl,
        merchantDomain: result.merchantDomain,
        partnerNetwork: result.partnerNetwork,
        clickId: result.clickId,
        tracked: result.tracked,
        deduplicated: result.deduplicated,
      });
    }

    return res.redirect(302, result.targetUrl);
  });

  app.get('/api/admin/affiliate/links', async (req: Request, res: Response) => {
    const user = await deps.verifyRequestUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticazione richiesta per consultare tutti i link affiliati Admin.',
      });
    }

    const env = deps.getEnv();
    if (!hasVerifiedAdminClaim(env, user)) {
      return res.status(403).json({
        success: false,
        code: 'ADMIN_FORBIDDEN',
        error: 'Accesso riservato agli amministratori autorizzati lato server.',
      });
    }

    const limitParam = req.query?.limit ? Number(req.query.limit) : 50;
    const result = await listAffiliateCatalogLinks({
      productId: typeof req.query?.productId === 'string' ? req.query.productId : undefined,
      category: typeof req.query?.category === 'string' ? req.query.category : undefined,
      countryCode: typeof req.query?.countryCode === 'string' ? req.query.countryCode : undefined,
      partnerNetwork: typeof req.query?.partnerNetwork === 'string' ? req.query.partnerNetwork : undefined,
      activeOnly: false,
      limit: Number.isFinite(limitParam) ? limitParam : 50,
      env,
    });

    if (result.ok === false && 'error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
      });
    }

    return res.status(200).json({
      success: true,
      flow: 'AFFILIATE',
      links: result.links,
    });
  });

  app.post('/api/admin/affiliate/links', async (req: Request, res: Response) => {
    const user = await deps.verifyRequestUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticazione richiesta per gestire i link affiliati.',
      });
    }

    const env = deps.getEnv();
    if (!hasVerifiedAdminClaim(env, user)) {
      return res.status(403).json({
        success: false,
        code: 'ADMIN_FORBIDDEN',
        error: 'Accesso riservato agli amministratori autorizzati lato server.',
      });
    }

    const result = await createAffiliateLink({
      body: (req.body || {}) as Record<string, unknown>,
      adminUid: user.uid,
      env,
    });
    if (result.ok === false && 'error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
      });
    }

    return res.status(result.status).json({
      success: true,
      link: result.link,
    });
  });

  const handleAdminAffiliateLinkUpdate = async (req: Request, res: Response) => {
    const user = await deps.verifyRequestUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticazione richiesta per aggiornare i link affiliati.',
      });
    }

    const env = deps.getEnv();
    if (!hasVerifiedAdminClaim(env, user)) {
      return res.status(403).json({
        success: false,
        code: 'ADMIN_FORBIDDEN',
        error: 'Accesso riservato agli amministratori autorizzati lato server.',
      });
    }

    const result = await updateAffiliateLink({
      linkId: String(req.params.linkId || ''),
      body: (req.body || {}) as Record<string, unknown>,
      adminUid: user.uid,
      env,
    });
    if (result.ok === false && 'error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
      });
    }

    return res.status(200).json({
      success: true,
      link: result.link,
    });
  };

  if (typeof (app as unknown as { patch?: unknown }).patch === 'function') {
    app.patch('/api/admin/affiliate/links/:linkId', handleAdminAffiliateLinkUpdate);
  }
  app.post('/api/admin/affiliate/links/:linkId', handleAdminAffiliateLinkUpdate);

  app.get('/api/admin/affiliate/stats', async (req: Request, res: Response) => {
    const user = await deps.verifyRequestUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticazione richiesta per consultare le statistiche affiliate.',
      });
    }

    const env = deps.getEnv();
    if (!hasVerifiedAdminClaim(env, user)) {
      return res.status(403).json({
        success: false,
        code: 'ADMIN_FORBIDDEN',
        error: 'Accesso riservato agli amministratori autorizzati lato server.',
      });
    }

    const result = await getAffiliateStatsForAdmin({
      linkId: typeof req.query?.linkId === 'string' ? req.query.linkId : undefined,
      env,
    });
    if (result.ok === false && 'error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
      });
    }

    return res.status(200).json({
      success: true,
      flow: 'AFFILIATE',
      ...result,
    });
  });
}
