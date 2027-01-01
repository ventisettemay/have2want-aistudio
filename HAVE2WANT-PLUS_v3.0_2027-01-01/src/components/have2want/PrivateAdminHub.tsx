import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Link2,
  Lock,
  PackageCheck,
  RefreshCw,
  ShieldAlert,
  Wallet,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  createAdminAffiliateLink,
  executeAdminOrderDeliver,
  fetchAdminAffiliateLinks,
  fetchAdminAffiliateStats,
  fetchAdminExternalOrders,
  transitionAdminExternalOrder,
  updateAdminAffiliateLink,
  type AdminExternalOrderItem,
  type AffiliateAdminStatsClient,
  type AffiliateLinkClient,
  type ExternalAccountingSummaryClient,
} from '@/lib/marketplaceClient';

interface PrivateAdminHubProps {
  isOpen: boolean;
  onClose: () => void;
  adminUid?: string;
}

const ADMIN_AFFILIATE_PRESET_COUNTRIES = [
  { code: 'GLOBAL', label: 'GLOBAL (Tutti i Paesi)' },
  { code: 'PH', label: 'PH · Filippine' },
  { code: 'NG', label: 'NG · Nigeria' },
  { code: 'ID', label: 'ID · Indonesia' },
  { code: 'VN', label: 'VN · Vietnam' },
  { code: 'IN', label: 'IN · India' },
  { code: 'BR', label: 'BR · Brasile' },
  { code: 'IT', label: 'IT · Italia' },
  { code: 'US', label: 'US · Stati Uniti' },
  { code: 'DE', label: 'DE · Germania' },
  { code: 'GB', label: 'GB · Regno Unito' },
  { code: 'FR', label: 'FR · Francia' },
  { code: 'ES', label: 'ES · Spagna' },
] as const;

export default function PrivateAdminHub({ isOpen, onClose, adminUid }: PrivateAdminHubProps) {
  const [tab, setTab] = useState<'ORDERS' | 'ACCOUNTING' | 'AFFILIATES'>('ORDERS');

  const [orders, setOrders] = useState<AdminExternalOrderItem[]>([]);
  const [accounting, setAccounting] = useState<ExternalAccountingSummaryClient | null>(null);
  const [ordersLoading, setOrdersLoading] = useState(false);

  const [fulfillingOrder, setFulfillingOrder] = useState<AdminExternalOrderItem | null>(null);
  const [deliveryType, setDeliveryType] = useState<'CODE' | 'LINK' | 'CONFIRMATION' | 'SHIPMENT_TRACKING'>('CODE');
  const [deliveryCode, setDeliveryCode] = useState('');
  const [trackingCode, setTrackingCode] = useState('');
  const [carrier, setCarrier] = useState('');
  const [supplierRef, setSupplierRef] = useState('');
  const [referenceNote, setReferenceNote] = useState('');
  const [fulfillSubmitting, setFulfillSubmitting] = useState(false);

  const [affLinks, setAffLinks] = useState<AffiliateLinkClient[]>([]);
  const [affStats, setAffStats] = useState<AffiliateAdminStatsClient | null>(null);
  const [affLoading, setAffLoading] = useState(false);

  const [newProductId, setNewProductId] = useState('');
  const [newPartner, setNewPartner] = useState('amazon_associates');
  const [newCategory, setNewCategory] = useState('TECH');
  const [newCountry, setNewCountry] = useState('GLOBAL');
  const [newTargetUrl, setNewTargetUrl] = useState('');
  const [newTrackingParam, setNewTrackingParam] = useState('');
  const [newPriceRef, setNewPriceRef] = useState('');
  const [newCurrencyRef, setNewCurrencyRef] = useState('USD');
  const [affSubmitting, setAffSubmitting] = useState(false);

  const loadOrders = useCallback(async () => {
    setOrdersLoading(true);
    const res = await fetchAdminExternalOrders(50);
    setOrdersLoading(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setOrders(res.data.orders);
    setAccounting(res.data.accountingSummary);
  }, []);

  const loadAffiliates = useCallback(async () => {
    setAffLoading(true);
    const [linksRes, statsRes] = await Promise.all([
      fetchAdminAffiliateLinks(50),
      fetchAdminAffiliateStats(),
    ]);
    setAffLoading(false);
    if (linksRes.ok) setAffLinks(linksRes.data.links);
    else toast.error(linksRes.error);
    if (statsRes.ok) setAffStats(statsRes.data);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    if (tab === 'ORDERS' || tab === 'ACCOUNTING') {
      void loadOrders();
    } else {
      void loadAffiliates();
    }
  }, [isOpen, tab, loadOrders, loadAffiliates]);

  const handleDeliverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fulfillingOrder || fulfillSubmitting) return;

    setFulfillSubmitting(true);
    const res = await executeAdminOrderDeliver(fulfillingOrder.order.id, {
      deliveryType,
      outcomeStatus: 'DELIVERED',
      ...(deliveryType === 'SHIPMENT_TRACKING'
        ? { trackingCode: trackingCode.trim(), carrier: carrier.trim() || undefined }
        : { deliveryCode: deliveryCode.trim() }),
      supplierRef: supplierRef.trim(),
      referenceNote: referenceNote.trim() || undefined,
    });
    setFulfillSubmitting(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success(`Ordine ${fulfillingOrder.order.id} consegnato e utente notificato.`);
    setFulfillingOrder(null);
    setDeliveryCode('');
    setTrackingCode('');
    setCarrier('');
    setSupplierRef('');
    setReferenceNote('');
    void loadOrders();
  };

  const handleQuickRefundRequest = async (orderId: string) => {
    const res = await transitionAdminExternalOrder(orderId, {
      toState: 'REFUND_PENDING',
      reason: 'Revisione rimborso avviata da Pagina Privata Admin.',
    });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`Ordine ${orderId} spostato in REFUND_PENDING.`);
    void loadOrders();
  };

  const handleCreateAffiliate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (affSubmitting) return;
    setAffSubmitting(true);
    const parsedPrice = newPriceRef.trim() ? Number(newPriceRef.trim()) : undefined;
    const res = await createAdminAffiliateLink({
      productId: newProductId.trim(),
      partnerNetwork: newPartner.trim(),
      category: newCategory.trim(),
      countryCode: newCountry.trim().toUpperCase() || 'GLOBAL',
      targetUrl: newTargetUrl.trim(),
      ...(newTrackingParam.trim() ? { trackingParam: newTrackingParam.trim() } : {}),
      ...(parsedPrice && Number.isFinite(parsedPrice) && parsedPrice > 0
        ? { priceRef: parsedPrice, currencyRef: newCurrencyRef.trim().toUpperCase() || 'USD' }
        : {}),
    });
    setAffSubmitting(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`Link affiliato ${res.data.link.merchantDomain} creato!`);
    setNewProductId('');
    setNewTargetUrl('');
    setNewTrackingParam('');
    setNewPriceRef('');
    void loadAffiliates();
  };

  const handleToggleAffiliateActive = async (link: AffiliateLinkClient) => {
    const res = await updateAdminAffiliateLink(link.id, { isActive: !link.isActive });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(res.data.link.isActive ? 'Link riattivato' : 'Link disattivato');
    void loadAffiliates();
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center p-2 sm:p-4 bg-black/90 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="private-admin-hub-title"
    >
      <div className="w-full max-w-5xl max-h-[93vh] bg-[#0F141D] border border-amber-400/35 text-white flex flex-col overflow-hidden shadow-2xl">
        {/* Header Admin */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 bg-[#0A0E14]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-amber-300 shrink-0" />
              <h2 id="private-admin-hub-title" className="text-sm sm:text-base font-black text-white truncate">
                Pagina Privata Operativa · HAVE2WANT PLUS
              </h2>
            </div>
            <p className="text-[11px] text-slate-400 truncate">
              Accesso verificato lato server {adminUid ? `· UID ${adminUid}` : ''} · Wallet 1 App vs Wallet 2 Esterno
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {[
              { id: 'ORDERS', label: 'Ordini & Consegne' },
              { id: 'ACCOUNTING', label: 'Wallet 1 ↔ Wallet 2' },
              { id: 'AFFILIATES', label: 'Link & Video Affiliati' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as 'ORDERS' | 'ACCOUNTING' | 'AFFILIATES')}
                className={`px-3 py-2 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer border ${
                  tab === item.id
                    ? 'bg-amber-400 text-black border-amber-400'
                    : 'bg-white/5 text-slate-200 border-white/15 hover:bg-white/10'
                }`}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi Area Privata Admin"
              className="p-2 bg-white/5 hover:bg-white/10 border border-white/15 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Workspace Content */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y p-4 sm:p-5 space-y-5">
          {tab === 'ACCOUNTING' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-wider text-amber-300">
                  Contabilità Separata · Wallet 1 (App Pi SDK) ↔ Wallet 2 (Personale / Esterno)
                </h3>
                <button
                  type="button"
                  onClick={() => void loadOrders()}
                  className="px-3 py-1.5 bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-white cursor-pointer flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${ordersLoading ? 'animate-spin' : ''}`} />
                  <span>Ricalcola</span>
                </button>
              </div>

              {accounting && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="p-4 bg-white/[0.04] border border-white/12 space-y-1">
                    <div className="text-[11px] font-bold uppercase text-slate-400">Incassi Wallet 1 App</div>
                    <div className="text-xl font-black text-[#00ff66] tabular-nums">
                      {accounting.wallet1AppConfirmedPi} π
                    </div>
                    <div className="text-[11px] text-slate-400 tabular-nums">
                      {accounting.wallet1AppCount} ordini tramite Pi.createPayment
                    </div>
                  </div>

                  <div className="p-4 bg-amber-950/25 border border-amber-400/40 space-y-1">
                    <div className="text-[11px] font-bold uppercase text-amber-200">
                      Da Trasferire Wallet 1 → Wallet 2
                    </div>
                    <div className="text-xl font-black text-amber-300 tabular-nums">
                      {accounting.pendingTransferWallet1ToWallet2Pi} π
                    </div>
                    <div className="text-[11px] text-amber-100/75 tabular-nums">
                      {accounting.readyToFulfillCount} ordini pagati da evadere
                    </div>
                  </div>

                  <div className="p-4 bg-white/[0.04] border border-white/12 space-y-1">
                    <div className="text-[11px] font-bold uppercase text-slate-400">Wallet 1 Evasi / Riconciliati</div>
                    <div className="text-xl font-black text-sky-300 tabular-nums">
                      {accounting.fulfilledWallet1Pi} π
                    </div>
                    <div className="text-[11px] text-slate-400 tabular-nums">
                      {accounting.deliveredCount} consegne completate totali
                    </div>
                  </div>

                  <div className="p-4 bg-white/[0.04] border border-white/12 space-y-1">
                    <div className="text-[11px] font-bold uppercase text-slate-400">Wallet 2 Esterno Diretto</div>
                    <div className="text-xl font-black text-white tabular-nums">
                      {accounting.wallet2ExternalConfirmedPi} π
                    </div>
                    <div className="text-[11px] text-slate-400 tabular-nums">
                      {accounting.wallet2ExternalCount} ordini · {accounting.refundPendingCount} rimborsi aperti
                    </div>
                  </div>
                </div>
              )}

              <div className="p-4 bg-white/[0.03] border border-white/10 text-xs text-slate-300 space-y-1.5">
                <div className="font-bold text-white flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>Separazione Contabile &amp; Sicurezza Chiavi</span>
                </div>
                <p>
                  Gli utenti pagano esclusivamente tramite <strong>Pi.createPayment</strong> sul Wallet 1 dell&apos;App.
                  Questa sezione tiene traccia separata degli incassi relativi agli ordini esterni così puoi
                  trasferire periodicamente i Pi dal Wallet 1 al tuo Wallet 2 personale senza mai esporre seed phrase,
                  chiavi private o exchange all&apos;interno dell&apos;app.
                </p>
              </div>
            </div>
          )}

          {tab === 'ORDERS' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-300">
                  Coda Ordini Gestiti &amp; Evasione Codici Cifrati
                </h3>
                <button
                  type="button"
                  onClick={() => void loadOrders()}
                  className="px-3 py-1.5 bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-white cursor-pointer flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${ordersLoading ? 'animate-spin' : ''}`} />
                  <span>Aggiorna Coda</span>
                </button>
              </div>

              {fulfillingOrder && (
                <form
                  onSubmit={handleDeliverSubmit}
                  className="p-4 bg-[#161E2C] border border-[#00ff66]/60 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-black text-[#00ff66]">
                      Evadi Ordine {fulfillingOrder.order.id} · {fulfillingOrder.order.productId} (
                      {fulfillingOrder.order.amountPiExpected} π)
                    </div>
                    <button
                      type="button"
                      onClick={() => setFulfillingOrder(null)}
                      className="text-xs text-slate-400 hover:text-white cursor-pointer bg-transparent border-0"
                    >
                      Annulla
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <select
                      value={deliveryType}
                      onChange={(e) => setDeliveryType(e.target.value as any)}
                      className="min-h-[40px] px-3 bg-[#0A0E14] border border-white/20 text-xs text-white"
                    >
                      <option value="CODE">Codice / Gift Card (AES-256)</option>
                      <option value="CONFIRMATION">Conferma Ricarica Mobile</option>
                      <option value="LINK">Link Riscatto</option>
                      <option value="SHIPMENT_TRACKING">Tracking Spedizione Fisica</option>
                    </select>

                    <input
                      type="text"
                      required
                      value={supplierRef}
                      onChange={(e) => setSupplierRef(e.target.value)}
                      placeholder="Riferimento ricevuta / fornitore (es. SUP_123)"
                      className="min-h-[40px] px-3 bg-[#0A0E14] border border-white/20 text-xs text-white sm:col-span-2"
                    />
                  </div>

                  {deliveryType === 'SHIPMENT_TRACKING' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        required
                        value={trackingCode}
                        onChange={(e) => setTrackingCode(e.target.value)}
                        placeholder="Codice tracking spedizione..."
                        className="min-h-[40px] px-3 bg-[#0A0E14] border border-white/20 text-xs text-white"
                      />
                      <input
                        type="text"
                        value={carrier}
                        onChange={(e) => setCarrier(e.target.value)}
                        placeholder="Corriere (es. DHL, Poste)"
                        className="min-h-[40px] px-3 bg-[#0A0E14] border border-white/20 text-xs text-white"
                      />
                    </div>
                  ) : (
                    <input
                      type="text"
                      required
                      value={deliveryCode}
                      onChange={(e) => setDeliveryCode(e.target.value)}
                      placeholder={
                        deliveryType === 'CONFIRMATION'
                          ? 'Es. Ricarica 50 PHP completata su numero destinatario'
                          : 'Inserisci codice voucher / PIN / link (cifrato AES-256-GCM)'
                      }
                      className="w-full min-h-[40px] px-3 bg-[#0A0E14] border border-white/20 text-xs text-white"
                    />
                  )}

                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="text"
                      value={referenceNote}
                      onChange={(e) => setReferenceNote(e.target.value)}
                      placeholder="Nota cliente opzionale (es. Store Filippine PHP)"
                      className="flex-1 min-h-[40px] px-3 bg-[#0A0E14] border border-white/20 text-xs text-white"
                    />
                    <button
                      type="submit"
                      disabled={fulfillSubmitting}
                      className="px-4 py-2 bg-[#00ff66] hover:bg-[#00e65c] text-black text-xs font-black whitespace-nowrap shrink-0 cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <PackageCheck className="w-4 h-4 shrink-0" />
                      <span>{fulfillSubmitting ? 'Salvataggio...' : 'Consegna al Cliente'}</span>
                    </button>
                  </div>
                </form>
              )}

              {orders.length === 0 && !ordersLoading ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Nessun ordine esterno registrato al momento.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {orders.map((entry) => {
                    const o = entry.order;
                    const canDeliver =
                      o.status === 'PAYMENT_CONFIRMED' ||
                      o.status === 'PROCESSING' ||
                      o.status === 'SUPPLIER_PAID';
                    return (
                      <div
                        key={o.id}
                        className="p-3.5 bg-white/[0.04] border border-white/12 flex flex-col md:flex-row md:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                            <span className="font-black text-white">{o.productId}</span>
                            <span className="text-[#00ff66] font-black tabular-nums">{o.amountPiExpected} π</span>
                            <span className="text-sky-300 font-bold">{o.status}</span>
                            <span className="text-slate-400">
                              {o.accountingWallet === 'WALLET_1_APP' ? 'Wallet 1 App' : 'Wallet 2 Esterno'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-300 break-all">
                            Ordine: <span className="font-mono">{o.id}</span> · Utente: {o.userUid}
                            {o.categoryMeta?.regionCode ? ` · Store ${o.categoryMeta.regionCode} (${o.categoryMeta.currencyCode || o.currencyRef})` : ''}
                            {o.categoryMeta?.targetRef ? ` · Target: ${o.categoryMeta.targetRef}` : ''}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {canDeliver && (
                            <button
                              type="button"
                              onClick={() => {
                                setFulfillingOrder(entry);
                                setDeliveryType(
                                  o.category === 'PHYSICAL_PRODUCT'
                                    ? 'SHIPMENT_TRACKING'
                                    : o.category === 'MOBILE_TOPUP'
                                      ? 'CONFIRMATION'
                                      : 'CODE'
                                );
                              }}
                              className="px-3 py-1.5 bg-[#00ff66] hover:bg-[#00e65c] text-black text-xs font-black whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Evadi &amp; Consegna
                            </button>
                          )}
                          {o.status !== 'REFUNDED' && o.status !== 'REFUND_PENDING' && o.status !== 'FAILED' && (
                            <button
                              type="button"
                              onClick={() => void handleQuickRefundRequest(o.id)}
                              className="px-3 py-1.5 bg-white/10 hover:bg-rose-900/60 text-xs font-bold text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Segna Rimborso
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'AFFILIATES' && (
            <div className="space-y-4">
              {affStats && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 bg-white/[0.04] border border-white/12">
                    <div className="text-[10px] uppercase font-bold text-slate-400">Link Totali</div>
                    <div className="text-lg font-black tabular-nums">{affStats.totalLinks}</div>
                  </div>
                  <div className="p-3 bg-white/[0.04] border border-white/12">
                    <div className="text-[10px] uppercase font-bold text-slate-400">Link Attivi</div>
                    <div className="text-lg font-black text-[#00ff66] tabular-nums">{affStats.activeLinks}</div>
                  </div>
                  <div className="p-3 bg-white/[0.04] border border-white/12">
                    <div className="text-[10px] uppercase font-bold text-slate-400">Click Deduplicati</div>
                    <div className="text-lg font-black text-sky-300 tabular-nums">{affStats.totalClicks}</div>
                  </div>
                  <div className="p-3 bg-white/[0.04] border border-white/12">
                    <div className="text-[10px] uppercase font-bold text-slate-400">Paesi Attivi</div>
                    <div className="text-lg font-black text-amber-300 tabular-nums">
                      {Object.keys(affStats.clicksByCountry).length}
                    </div>
                  </div>
                </div>
              )}

              <form onSubmit={handleCreateAffiliate} className="p-4 bg-[#161E2C] border border-white/15 space-y-3">
                <div className="text-xs font-black uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                  <Link2 className="w-4 h-4 shrink-0" />
                  <span>Nuovo Link Affiliato (Globale o Selettivo per Paese)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    required
                    value={newProductId}
                    onChange={(e) => setNewProductId(e.target.value)}
                    placeholder="Titolo/Slug (es. shopee_ph_smartphone)"
                    className="min-h-[40px] px-3 bg-[#0A0E14] border border-white/20 text-xs text-white"
                  />
                  <input
                    type="text"
                    required
                    value={newPartner}
                    onChange={(e) => setNewPartner(e.target.value)}
                    placeholder="Network (es. shopee_aff, amazon_associates)"
                    className="min-h-[40px] px-3 bg-[#0A0E14] border border-white/20 text-xs text-white"
                  />
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="min-h-[40px] px-3 bg-[#0A0E14] border border-white/20 text-xs text-white"
                  >
                    <option value="TECH">TECH / Elettronica</option>
                    <option value="CARD_RICARICHE">CARD_RICARICHE</option>
                    <option value="HARDWARE_WALLET">HARDWARE_WALLET</option>
                    <option value="USATO">USATO</option>
                    <option value="NUOVO">NUOVO</option>
                    <option value="DEFIANCE_VIDEO">DEFIANCE_VIDEO (Feed Video)</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="url"
                    required
                    value={newTargetUrl}
                    onChange={(e) => setNewTargetUrl(e.target.value)}
                    placeholder="URL HTTPS allowlisted (es. https://shopee.ph/...)"
                    className="min-h-[40px] px-3 bg-[#0A0E14] border border-white/20 text-xs text-white sm:col-span-2"
                  />
                  <select
                    value={newCountry}
                    onChange={(e) => setNewCountry(e.target.value)}
                    className="min-h-[40px] px-3 bg-[#0A0E14] border border-white/20 text-xs text-white"
                  >
                    {ADMIN_AFFILIATE_PRESET_COUNTRIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <input
                    type="text"
                    value={newTrackingParam}
                    onChange={(e) => setNewTrackingParam(e.target.value)}
                    placeholder="Tracking (es. tag=have2want-21)"
                    className="min-h-[40px] px-3 bg-[#0A0E14] border border-white/20 text-xs text-white sm:col-span-2"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={newPriceRef}
                    onChange={(e) => setNewPriceRef(e.target.value)}
                    placeholder="Prezzo ref opzionale"
                    className="min-h-[40px] px-3 bg-[#0A0E14] border border-white/20 text-xs text-white"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={3}
                      value={newCurrencyRef}
                      onChange={(e) => setNewCurrencyRef(e.target.value.toUpperCase())}
                      placeholder="USD"
                      className="w-20 min-h-[40px] px-2 bg-[#0A0E14] border border-white/20 text-xs text-white uppercase"
                    />
                    <button
                      type="submit"
                      disabled={affSubmitting}
                      className="flex-1 min-h-[40px] px-3 bg-sky-400 hover:bg-sky-300 text-black text-xs font-black whitespace-nowrap cursor-pointer"
                    >
                      {affSubmitting ? 'Salva...' : 'Aggiungi Link'}
                    </button>
                  </div>
                </div>
              </form>

              <div className="space-y-2">
                {affLoading && affLinks.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">Caricamento link affiliati...</div>
                ) : affLinks.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">
                    Nessun link affiliato salvato nel database.
                  </div>
                ) : (
                  affLinks.map((link) => {
                    const clicks = affStats?.clicksByLink?.[link.id] || 0;
                    return (
                      <div
                        key={link.id}
                        className="p-3 bg-white/[0.04] border border-white/12 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-x-2 text-xs">
                            <span className="font-black text-white">{link.productId}</span>
                            <span className="text-sky-300 font-bold">{link.merchantDomain}</span>
                            <span className="text-slate-400">
                              {link.countryCode || 'GLOBAL'} · {link.category} · {clicks} click
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 truncate flex items-center gap-1">
                            <ExternalLink className="w-3 h-3 shrink-0" />
                            <span className="truncate">{link.targetUrl}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleToggleAffiliateActive(link)}
                          className={`px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer border ${
                            link.isActive
                              ? 'bg-emerald-950/50 border-[#00ff66]/50 text-[#00ff66]'
                              : 'bg-white/5 border-white/20 text-slate-400'
                          }`}
                        >
                          {link.isActive ? 'Attivo (Disattiva)' : 'Disattivo (Attiva)'}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
