import React, { useState } from 'react';
import { submitHandshakeProposalToCloud, updateListingInCloud } from '@/lib/firestoreService';
import { auth } from '@/lib/firebase';
import { getCurrentPiAccessToken } from '@/lib/piSdkService';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import { CheckCircle2, Lock, Sparkles, MapPin, Handshake, ChevronDown, ChevronUp, UserCheck, Check } from 'lucide-react';
import { getListingOriginBadge } from '@/lib/listingOrigin';

async function buildHandshakeAuthHeaders(uid) {
  const headers = { 'Content-Type': 'application/json' };
  if (uid) headers['x-user-id'] = uid;
  const piToken = getCurrentPiAccessToken();
  if (piToken) headers['Authorization'] = `Bearer ${piToken}`;
  try {
    const fbToken = await auth.currentUser?.getIdToken?.();
    if (fbToken) headers['X-Firebase-Token'] = fbToken;
  } catch {
    // fallback to Pi/uid headers
  }
  return headers;
}

/**
 * Conferma di un punto d'incontro già proposto via API.
 * La verifica del PIN avviene esclusivamente lato server (handshakeService / /api/handshakes/confirm).
 */
async function confirmPuntoIncontroViaApi({ handshakeId, listingId, counterpartyUid, uid, pinCode }) {
  if (!uid) return { ok: false, status: 401 };
  const headers = await buildHandshakeAuthHeaders(uid);

  if (handshakeId) {
    try {
      const res = await fetch('/api/punto-incontro/confirm', {
        method: 'POST',
        headers,
        body: JSON.stringify({ handshakeId, ...(pinCode ? { pinCode } : {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, status: res.status, error: data?.error || 'Conferma rifiutata dal server.' };
      }
      return { ok: Boolean(data?.success), handshake: data?.handshake || null, status: res.status };
    } catch {
      return { ok: false, status: 0 };
    }
  }

  if (!listingId) return { ok: false, status: 400 };
  try {
    const res = await fetch('/api/handshakes/confirm', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        listingId,
        ...(counterpartyUid ? { counterpartyUid } : {}),
        ...(pinCode ? { pinCode } : {}),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, status: res.status, error: data?.error || 'Conferma rifiutata dal server.' };
    }
    return { ok: Boolean(data?.success), status: res.status };
  } catch {
    return { ok: false, status: 0 };
  }
}

/**
 * Proposta di punto d'incontro tramite API del Worker, con identità negli header.
 * Se l'API non è raggiungibile il chiamante ricade sul salvataggio Firestore esistente.
 */
async function proposePuntoIncontroViaApi({ listingId, toUserId, message, uid, pin }) {
  if (!uid) return { ok: false, status: 401 };
  try {
    const headers = await buildHandshakeAuthHeaders(uid);
    const res = await fetch('/api/punto-incontro/propose', {
      method: 'POST',
      headers,
      body: JSON.stringify({ listingId, toUserId, message, ...(pin ? { pin } : {}) }),
    });
    if (!res.ok) return { ok: false, status: res.status };
    const data = await res.json().catch(() => ({}));
    return {
      ok: Boolean(data?.success),
      status: res.status,
      handshake: data?.handshake || null,
      duplicate: Boolean(data?.duplicate),
    };
  } catch {
    return { ok: false, status: 0 };
  }
}

/**
 * Consegna & Ritiro a Mano
 * Azione semplice e umana tra due persone che si incontrano di persona.
 * Con un solo tocco: "Ho ritirato l'oggetto (Tutto a posto)".
 * Codice di sicurezza numerico verificato solo lato server.
 */
export default function PuntoIncontro({
  listing,
  currentProfile,
  onVerificationSuccess,
  onClose,
}) {
  const [showOptionalPin, setShowOptionalPin] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isConfirmed, setIsConfirmed] = useState(false);

  const offererName = listing?.author?.name || listing?.author?.username || 'Chi consegna';
  const requesterName = currentProfile?.name || currentProfile?.username || 'Chi ritira';
  const currentUid = auth.currentUser?.uid || '';
  const isOwner = Boolean(currentUid && listing?.ownerUid && currentUid === listing.ownerUid);
  const isMatchedBuyer = Boolean(currentUid && listing?.handshakeBuyerUid && currentUid === listing.handshakeBuyerUid);

  const handleConfirmExchange = async () => {
    setIsSubmitting(true);
    try {
      if (listing?.id) {
        if (isOwner || isMatchedBuyer) {
          const apiConfirm = await confirmPuntoIncontroViaApi({
            handshakeId: listing.handshakeApiId,
            listingId: listing.id,
            counterpartyUid: isOwner ? listing.handshakeBuyerUid : listing.ownerUid,
            uid: currentUid,
            pinCode: pinInput.trim() || undefined,
          });
          if (!apiConfirm.ok && apiConfirm.status === 400) {
            toast.error(
              apiConfirm.error ||
                'Codice PIN obbligatorio errato o mancante. Richiedi il codice esatto all\'altra parte.'
            );
            setShowOptionalPin(true);
            return;
          }
          if (!apiConfirm.ok && apiConfirm.status === 403) {
            toast.error(apiConfirm.error || 'Conferma non autorizzata per questo punto d\'incontro.');
            return;
          }
          const updated = await updateListingInCloud(listing.id, {
            handshake_confirmed: true,
            status: 'completed',
            handshake_timestamp: new Date().toISOString(),
          });
          if (!updated) {
            toast.error('Impossibile completare il punto d\'incontro su Firestore. Verifica l\'autenticazione Pi/Firebase.');
            return;
          }
          if (listing.handshakeApiId && !apiConfirm.ok) {
            toast.warning('Conferma salvata su Firestore, ma non registrata lato API.');
          }
        } else {
          if (!currentUid) {
            toast.error('Accedi prima con Pi Network per avviare il punto d\'incontro a due parti.');
            return;
          }
          const apiProposal = await proposePuntoIncontroViaApi({
            listingId: listing.id,
            toUserId: listing.ownerUid,
            message: 'Proposta punto d\'incontro inviata dal ritirante',
            uid: currentUid,
            pin: pinInput.trim() || undefined,
          });
          const propRes = apiProposal.ok
            ? { ok: true }
            : await submitHandshakeProposalToCloud(listing.id, {
                listingId: listing.id,
                ownerUid: listing.ownerUid,
                buyerUsername: requesterName,
                note: 'Proposta punto d\'incontro inviata dal ritirante',
                status: 'pending',
              });
          if (!propRes.ok) {
            toast.error(propRes.error || 'Impossibile registrare la proposta di ritiro su cloud.');
            return;
          }
          const pendingUpdated = await updateListingInCloud(listing.id, {
            status: 'pending',
            handshakeApiId: apiProposal.handshake?.id || null,
            handshakeBuyerUid: currentUid,
            handshake_timestamp: new Date().toISOString(),
          });
          if (!pendingUpdated) {
            toast.error('Impossibile aggiornare lo stato annuncio su cloud.');
            return;
          }
        }
      }

      setIsConfirmed(true);

      toast.success(isOwner || isMatchedBuyer || !listing?.id ? 'Ritiro confermato!' : 'Richiesta Punto d\'Incontro registrata!', {
        description: 'Accordo diretto registrato in sicurezza su HAVE2WANT.',
        duration: 4000,
      });

      if (onVerificationSuccess) {
        onVerificationSuccess();
      }
    } catch (err) {
      toast.error(err?.message || 'Impossibile completare la conferma. Riprova tra poco.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // SCHERMATA DI RITIRO CONFERMATO CON SUCCESSO
  if (isConfirmed) {
    return (
      <div
        id="delivery-confirmed-screen"
        className="p-6 bg-zinc-950 border border-emerald-500/50 rounded-3xl text-zinc-100 max-w-md w-full mx-auto flex flex-col items-center text-center gap-4 shadow-2xl select-none"
      >
        <div className="w-16 h-16 rounded-2xl bg-emerald-500/20 border border-emerald-400 flex items-center justify-center text-emerald-400">
          <CheckCircle2 className="w-9 h-9" />
        </div>

        <div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-500/40 text-xs font-bold uppercase tracking-wider mb-2">
            <Check className="w-3.5 h-3.5 text-emerald-400" />
            Ritiro Completato
          </span>
          <h3 className="text-xl font-black text-white">
            Consegna & Ritiro Fatto!
          </h3>
          <p className="text-xs text-zinc-300 mt-1 max-w-xs mx-auto leading-relaxed">
            L'accordo tra <strong className="text-white">{offererName}</strong> e <strong className="text-white">{requesterName}</strong> è andato a buon fine.
          </p>
        </div>

        {/* Ricevuta Umana Semplice */}
        <div className="w-full bg-zinc-900 border border-zinc-800 p-4 rounded-2xl flex flex-col gap-2.5 text-left text-xs">
          <div className="flex justify-between items-center pb-2 border-b border-zinc-800">
            <span className="text-zinc-400">Oggetto o Servizio:</span>
            <span className="font-bold text-white break-words">{listing?.title || 'Scambio a mano'}</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-zinc-400">Comunità & Fiducia:</span>
            <span className="text-amber-400 font-bold flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" /> +0.20 Reputazione per entrambi
            </span>
          </div>
          <div className="flex justify-between items-center pt-1 border-t border-zinc-800 text-[11px] text-zinc-400">
            <span>Stato:</span>
            <span className="text-emerald-400 font-bold">Scambio concluso sul posto ✓</span>
          </div>
        </div>

        <Button
          id="btn-close-delivery-confirmation"
          className="w-full bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-xs uppercase py-3 rounded-2xl cursor-pointer shadow-lg"
          onClick={() => {
            if (onClose) onClose();
          }}
        >
          Perfetto, Torna alla Mappa
        </Button>
      </div>
    );
  }

  return (
    <div
      id="delivery-confirmation-modal"
      className="p-5 sm:p-6 bg-zinc-950 border border-zinc-800 rounded-3xl text-zinc-100 max-w-md w-full mx-auto flex flex-col gap-4 shadow-2xl select-none"
    >
      {/* Header Modal */}
      <div className="flex items-start justify-between gap-3 border-b border-zinc-800 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2.5 rounded-2xl bg-emerald-950 text-[#00ff66] border border-emerald-500/40">
            <Handshake className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-sm font-black tracking-wide text-white uppercase">
              Consegna & Ritiro a Mano
            </h4>
            <p className="text-[11px] text-zinc-400">
              Conferma dell'incontro e passaggio del bene dal vivo
            </p>
          </div>
        </div>
      </div>

      {/* Scheda Oggetto e Persone */}
      <div className="bg-zinc-900 p-3.5 rounded-2xl border border-zinc-800 flex flex-col gap-2.5 text-xs">
        <div className="text-[11px] text-zinc-400 flex items-center justify-between">
          <span>Oggetto / Accordo:</span>
          <span className="font-bold text-white break-words">
            {listing?.title || 'Scambio tra persone'}
          </span>
        </div>

        {/* Le due persone */}
        <div className="grid grid-cols-2 gap-2 pt-1 border-t border-zinc-800">
          <div className="bg-zinc-950 p-2.5 rounded-xl border border-zinc-800">
            <span className="text-[10px] text-[#00ff66] font-bold block uppercase">Chi Consegna:</span>
            <span className="text-xs text-white font-semibold break-words block">
              {offererName}
            </span>
          </div>
          <div className="bg-zinc-950 p-2.5 rounded-xl border border-zinc-800">
            <span className="text-[10px] text-sky-400 font-bold block uppercase">Chi Ritira:</span>
            <span className="text-xs text-white font-semibold break-words block">
              {requesterName}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-[10px] text-zinc-400 bg-zinc-950 p-2 rounded-xl border border-zinc-800">
          <MapPin className="w-3.5 h-3.5 text-[#00ff66] shrink-0" />
          <span>Incontro dal vivo nel comune • Zero banche e zero intermediari</span>
        </div>
      </div>

      {/* AZIONE PRINCIPALE A UN TOCCO */}
      <div className="space-y-3 pt-1">
        <Button
          disabled={isSubmitting}
          className="w-full bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-sm uppercase py-3.5 rounded-2xl shadow-xl cursor-pointer flex items-center justify-center gap-2"
          onClick={handleConfirmExchange}
        >
          <CheckCircle2 className="w-5 h-5 stroke-[2.5]" />
          <span>{isSubmitting ? 'Conferma in corso...' : '✅ Ho ritirato l\'oggetto (Tutto a posto)'}</span>
        </Button>

        {/* Codice numerico opzionale */}
        <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowOptionalPin(!showOptionalPin)}
            className="w-full px-3 py-2 text-[11px] text-zinc-400 hover:text-zinc-200 flex items-center justify-between cursor-pointer"
          >
            <span>Vuoi verificare con codice numerico? (Facoltativo)</span>
            {showOptionalPin ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {showOptionalPin && (
            <div className="p-3 border-t border-zinc-800/80 space-y-2 bg-zinc-950">
              <p className="text-[10px] text-zinc-400">
                Se vuoi essere certo dell'identità, inserisci il codice a 4 cifre visibile all'altra persona:
              </p>
              <div className="flex gap-2">
                <Input
                  type="text"
                  maxLength={6}
                  placeholder="Codice PIN a 4 cifre"
                  className="bg-zinc-900 border-zinc-700 text-center font-mono font-bold text-sm text-white focus-visible:ring-[#00ff66] h-9"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {onClose && (
        <button
          onClick={onClose}
          className="text-xs text-zinc-500 hover:text-zinc-400 underline cursor-pointer text-center pt-1"
        >
          Chiudi finestra
        </button>
      )}
    </div>
  );
}
