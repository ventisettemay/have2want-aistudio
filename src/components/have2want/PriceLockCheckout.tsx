import { useCallback, useEffect, useMemo, useState } from 'react';
import { Lock, ShieldCheck, AlertTriangle, Loader2, Globe2 } from 'lucide-react';
import {
  PriceLockApiError,
  fetchPricingCatalog,
  requestPriceLock,
  type PriceLock,
  type PriceLockCatalogResponse,
  type PriceLockCountryOption,
} from '../../lib/priceLockClient';
import { executePiSdkPayment } from '../../lib/piSdkService';
import { formatLocalCurrency } from '../../lib/formatCurrency';

interface PriceLockCheckoutProps {
  initialCountryCode?: string;
  initialDurationDays?: number;
  onLocked?: (lock: PriceLock) => void;
  enablePayment?: boolean;
}

function formatLocalEquivalent(lock: PriceLock): string | null {
  if (!lock.localEquivalent) return null;
  return formatLocalCurrency(lock.localEquivalent.amount, lock.localEquivalent.currency);
}

function formatPiQuote(lock: PriceLock): string {
  const rate = lock.localEquivalent?.rate;
  if (!lock.localEquivalent || !Number.isFinite(rate) || rate <= 0) {
    return `quotazione ${lock.piPriceSource} del ${new Date(lock.piPriceFetchedAt).toLocaleString('it-IT')}`;
  }
  return `1 π ≈ ${formatLocalCurrency(lock.piPriceUsd * rate, lock.localEquivalent.currency)}`;
}

function remainingLabel(expiresAt: string, nowMs: number): string {
  const diff = new Date(expiresAt).getTime() - nowMs;
  if (!Number.isFinite(diff)) return 'scadenza non disponibile';
  if (diff <= 0) return 'scaduto';
  const minutes = Math.floor(diff / 60000);
  const seconds = Math.floor((diff % 60000) / 1000);
  return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
}

export default function PriceLockCheckout({
  initialCountryCode,
  initialDurationDays = 7,
  onLocked,
  enablePayment = true,
}: PriceLockCheckoutProps) {
  const [catalog, setCatalog] = useState<PriceLockCatalogResponse | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [countryCode, setCountryCode] = useState(() => {
    const normalized = String(initialCountryCode || '').trim().toUpperCase();
    return /^[A-Z]{2}$/.test(normalized) ? normalized : 'US';
  });
  const [durationDays, setDurationDays] = useState<number>(initialDurationDays);
  const [lock, setLock] = useState<PriceLock | null>(null);
  const [isLocking, setIsLocking] = useState(false);
  const [isPaying, setIsPaying] = useState(false);
  const [error, setError] = useState<{ message: string; code: string } | null>(null);
  const [paymentMessage, setPaymentMessage] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const controller = new AbortController();
    fetchPricingCatalog(controller.signal)
      .then((data) => {
        setCatalog(data);
        if (data.countries.length > 0 && !data.countries.some((c) => c.alpha2 === countryCode)) {
          setCountryCode(data.countries[0].alpha2);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setCatalogError(err?.message || 'Catalogo Paesi non disponibile');
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const selectedCountry: PriceLockCountryOption | null = useMemo(
    () => catalog?.countries.find((c) => c.alpha2 === countryCode) || null,
    [catalog, countryCode]
  );

  const handleLock = useCallback(async () => {
    setIsLocking(true);
    setError(null);
    setPaymentMessage(null);
    try {
      const created = await requestPriceLock(countryCode, durationDays);
      setLock(created);
      onLocked?.(created);
    } catch (err) {
      if (err instanceof PriceLockApiError) {
        setError({ message: err.message, code: err.code });
      } else {
        setError({ message: (err as Error)?.message || 'Blocco prezzo non riuscito', code: 'network-error' });
      }
    } finally {
      setIsLocking(false);
    }
  }, [countryCode, durationDays, onLocked]);

  const handlePay = useCallback(async () => {
    if (!lock) return;
    setIsPaying(true);
    setError(null);
    setPaymentMessage(null);
    try {
      const result = await executePiSdkPayment({
        amount: lock.amountPi,
        memo: `HAVE2WANT ${lock.countryName} ${lock.durationDays}g`,
        metadata: {
          priceLockId: lock.id,
          countryCode: lock.countryCode,
          durationDays: lock.durationDays,
        },
      });
      if (result.success) {
        setPaymentMessage(
          result.isSimulated
            ? 'Pagamento simulato completato: il prezzo bloccato è stato consumato.'
            : `Pagamento completato (${result.paymentId || result.txId || 'ok'}).`
        );
        setLock((prev) => (prev ? { ...prev, status: 'CONSUMED' } : prev));
      } else {
        setError({ message: result.error || 'Pagamento non completato', code: 'payment-failed' });
      }
    } catch (err) {
      setError({ message: (err as Error)?.message || 'Pagamento non riuscito', code: 'payment-error' });
    } finally {
      setIsPaying(false);
    }
  }, [lock]);

  const localEquivalent = lock ? formatLocalEquivalent(lock) : null;
  const isExpired = lock ? new Date(lock.expiresAt).getTime() <= nowMs : false;

  return (
    <div className="rounded-2xl border border-zinc-800 bg-black/60 p-3.5 space-y-3">
      <div className="flex items-center gap-2">
        <Globe2 className="w-4 h-4 text-[#00ff66]" />
        <div className="text-xs font-black text-white">Prezzo internazionale bloccato</div>
        <span className="ml-auto text-[10px] text-zinc-500">{catalog ? `${catalog.count} Paesi` : 'caricamento...'}</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <select
          value={countryCode}
          onChange={(e) => {
            setCountryCode(e.target.value);
            setLock(null);
          }}
          className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-800 text-white text-xs"
        >
          {(catalog?.countries || []).map((c) => (
            <option key={c.alpha2} value={c.alpha2}>
              {c.nameIt} ({c.alpha2}){c.currency ? ` · ${c.currency.code}` : ''}
            </option>
          ))}
        </select>
        <select
          value={durationDays}
          onChange={(e) => {
            setDurationDays(Number(e.target.value));
            setLock(null);
          }}
          className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-800 text-white text-xs"
        >
          {(catalog?.durations || [{ days: 1, factor: 0.2 }, { days: 7, factor: 1 }, { days: 14, factor: 2 }, { days: 30, factor: 3.6 }]).map(
            (d) => (
              <option key={d.days} value={d.days}>
                {d.days} giorni
              </option>
            )
          )}
        </select>
      </div>

      {catalogError && (
        <div className="flex items-start gap-2 text-[11px] text-red-300">
          <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <span>{catalogError}</span>
        </div>
      )}

      <button
        type="button"
        onClick={handleLock}
        disabled={isLocking || !selectedCountry}
        className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 hover:border-[#00ff66] disabled:opacity-50 text-xs font-bold text-white flex items-center justify-center gap-2 cursor-pointer"
      >
        {isLocking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
        <span>{isLocking ? 'Calcolo sul server...' : 'Blocca prezzo (15 minuti)'}</span>
      </button>

      {error && (
        <div className="rounded-xl border border-red-900/60 bg-red-950/30 p-2.5 text-[11px] text-red-200 space-y-1">
          <div className="font-bold">{error.message}</div>
          <div className="text-red-300/70 font-mono">{error.code}</div>
        </div>
      )}

      {lock && (
        <div className="rounded-xl border border-[#00ff66]/30 bg-emerald-950/20 p-3 space-y-2">
          <div className="flex items-end justify-between gap-2">
            <div>
              <div className="text-[10px] uppercase tracking-wide text-emerald-300/80">Importo bloccato</div>
              <div className="text-xl font-black text-[#00ff66] font-mono">{lock.amountPi} π</div>
              {localEquivalent && (
                <div className="text-[11px] text-zinc-200 font-semibold">≈ {localEquivalent}</div>
              )}
            </div>
            <div className="text-right text-[10px] text-zinc-300 space-y-0.5">
              <div>{lock.countryName} · {lock.durationDays} giorni</div>
              <div className="font-mono text-emerald-300">Valido {remainingLabel(lock.expiresAt, nowMs)}</div>
            </div>
          </div>

          <details className="text-[10px] text-zinc-400">
            <summary className="cursor-pointer select-none text-zinc-400 hover:text-zinc-200 font-semibold">
              Dettagli tecnici e firma
            </summary>
            <div className="mt-1.5 space-y-0.5 pl-1 border-l border-zinc-800">
              {localEquivalent ? (
                <div>
                  Cambio {lock.localEquivalent?.rate} del {lock.localEquivalent?.rateDate} ({lock.localEquivalent?.source})
                </div>
              ) : (
                <div>
                  Valuta locale non disponibile ({lock.currencyFallback ? 'non coperta' : 'assente'}).
                </div>
              )}
              <div>
                Pi usato: <span className="text-zinc-200 font-mono">{formatPiQuote(lock)}</span>{' '}
                <span className="text-zinc-500">({lock.piPriceSource}, {new Date(lock.piPriceFetchedAt).toLocaleString('it-IT')})</span>
                {lock.piPriceIsStale && <span className="ml-1 text-amber-300 font-bold">dato in cache</span>}
              </div>
              <div>
                Listino base {lock.B} · indice {lock.I} ({lock.I_source}) · fattore {lock.durationFactor} · coefficiente {lock.launchCoefficient}
              </div>
              <div className="font-mono text-zinc-500 break-all">firma {lock.signature.slice(0, 24)}…</div>
              <div className="text-zinc-500 pt-1">
                Prezzo calcolato e firmato dal server con la quotazione Pi del momento.
              </div>
            </div>
          </details>

          {isExpired && (
            <div className="text-[11px] text-amber-300 font-bold">Blocco scaduto: richiedi un nuovo prezzo.</div>
          )}

          {enablePayment && (
            <button
              type="button"
              onClick={handlePay}
              disabled={isPaying || isExpired || lock.status === 'CONSUMED'}
              className="w-full px-3 py-2 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] disabled:opacity-50 text-black text-xs font-black flex items-center justify-center gap-2 cursor-pointer"
            >
              {isPaying ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              <span>
                {lock.status === 'CONSUMED' ? 'Prezzo già pagato' : isPaying ? 'Pagamento...' : `Paga ${lock.amountPi} π`}
              </span>
            </button>
          )}

          {paymentMessage && <div className="text-[11px] text-emerald-300">{paymentMessage}</div>}
        </div>
      )}
    </div>
  );
}
