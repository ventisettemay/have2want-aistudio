import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { toast } from 'sonner';
import { useH2W } from '../../lib/h2wContext';
import DisappearingAdBanner from './DisappearingAdBanner';

const JOB_CARD_PHOTOS = [
  'https://images.unsplash.com/photo-1500937386664-56d1dfef3854?w=700&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1521737711867-e3b97375f902?w=700&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1504307651254-35680f356dfd?w=700&auto=format&fit=crop&q=80',
];

interface BachecaLavoroP2PProps {
  currentUser?: any;
  isOpen?: boolean;
  onClose?: () => void;
}

export default function BachecaLavoroP2P({
  currentUser,
  isOpen = true,
  onClose,
}: BachecaLavoroP2PProps) {
  const { deductMerchantSubscription } = useH2W();
  const [acceptsPi, setAcceptsPi] = useState(false);
  const [shareLocation, setShareLocation] = useState(() => localStorage.getItem('h2w_share_location') === 'true');
  const [showUploadForm, setShowUploadForm] = useState(false);
  const [newAnnuncio, setNewAnnuncio] = useState({ titolo: '', azienda: '', descrizione: '', tipo: 'LAVORO_DIRETTO', location: '', compenso: '' });
  const [annunci, setAnnunci] = useState([
    { id: 1, titolo: "Raccolta e Manodopera Stagionale", azienda: "Azienda Agricola Diretta", descrizione: "Supporto raccolta. Possibile scambio manodopera con ceste di prodotti artigianali.", tipo: "SCAMBIO_MERCE_LAVORO", location: "Lentini", compenso: "Baratto Merce", merchantId: "m_job1" }
  ]);

  useEffect(() => {
    localStorage.setItem('h2w_share_location', String(shareLocation));
  }, [shareLocation]);

  if (!isOpen) return null;

  const handlePayAndPublish = (e: React.FormEvent) => {
    e.preventDefault();
    const success = deductMerchantSubscription(acceptsPi ? "DAILY_SCONTO" : "DAILY");
    if (!success) {
      toast.error("Saldo Pi insufficiente sul tuo conto.");
      return;
    }
    setAnnunci([{ ...newAnnuncio, id: Date.now(), merchantId: currentUser?.id || "m_job" }, ...annunci]);
    setShowUploadForm(false);
    setNewAnnuncio({ titolo: '', azienda: '', descrizione: '', tipo: 'LAVORO_DIRETTO', location: '', compenso: '' });
    toast.success("Abbonamento saldato e Locandina Lavoro pubblicata con successo!");
  };

  const content = (
    <div className="w-full max-w-5xl mx-auto bg-black text-white p-3 sm:p-5 space-y-4 border-0">
      <DisappearingAdBanner placement="bacheca_lavoro" />

      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-3">
        <div>
          <h2 className="text-base sm:text-lg font-black text-amber-400">Lavoro P2P Diretto (No Agenzie)</h2>
          <p className="text-zinc-400 text-xs">Annunci diretti aziende/privati, Scambio Merce per Lavoro. Intermediari interinali vietati.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 bg-transparent border-0 text-xs font-bold cursor-pointer">
            <span>Georadar</span>
            <input type="checkbox" checked={shareLocation} onChange={(e) => setShareLocation(e.target.checked)} className="sr-only peer" />
            <div className="w-8 h-4 bg-zinc-700 rounded-full peer peer-checked:bg-[#00ff66] relative after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:after:translate-x-full"></div>
          </label>
          <button
            type="button"
            onClick={() => setShowUploadForm(!showUploadForm)}
            className="bg-transparent border-0 p-0 text-[#00ff66] hover:text-white font-black text-xs uppercase cursor-pointer transition-colors"
          >
            + Genera Annuncio
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 bg-transparent border-0 text-zinc-400 hover:text-white cursor-pointer transition-colors"
              title="Chiudi Bacheca Lavoro P2P"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {showUploadForm && (
        <form onSubmit={handlePayAndPublish} className="bg-zinc-900/70 p-4 border-0 max-w-xl mx-auto space-y-3">
          <h3 className="text-sm font-black text-amber-400 uppercase">Crea Locandina Offerta Lavoro</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              placeholder="Titolo Annuncio"
              required
              value={newAnnuncio.titolo}
              onChange={e => setNewAnnuncio({...newAnnuncio, titolo: e.target.value})}
              className="p-2.5 text-sm bg-black border-0 text-white placeholder-zinc-500 focus:outline-none"
            />
            <input
              type="text"
              placeholder="Nome Azienda/Privato"
              required
              value={newAnnuncio.azienda}
              onChange={e => setNewAnnuncio({...newAnnuncio, azienda: e.target.value})}
              className="p-2.5 text-sm bg-black border-0 text-white placeholder-zinc-500 focus:outline-none"
            />
            <input
              type="text"
              placeholder="Località Sede Lavoro"
              required
              value={newAnnuncio.location}
              onChange={e => setNewAnnuncio({...newAnnuncio, location: e.target.value})}
              className="p-2.5 text-sm bg-black border-0 text-white placeholder-zinc-500 focus:outline-none"
            />
            <input
              type="text"
              placeholder="Compenso o Tipo Merce Baratto"
              required
              value={newAnnuncio.compenso}
              onChange={e => setNewAnnuncio({...newAnnuncio, compenso: e.target.value})}
              className="p-2.5 text-sm bg-black border-0 text-white placeholder-zinc-500 focus:outline-none"
            />
            <select
              value={newAnnuncio.tipo}
              onChange={e => setNewAnnuncio({...newAnnuncio, tipo: e.target.value})}
              className="p-2.5 text-sm sm:col-span-2 bg-black border-0 text-white focus:outline-none"
            >
              <option value="LAVORO_DIRETTO">Impiego Aziendale Diretto</option>
              <option value="SCAMBIO_MERCE_LAVORO">Scambio Merce per Lavoro (Baratto)</option>
            </select>
          </div>
          <textarea
            placeholder="Descrizione mansione, ore richieste o merci offerte in cambio..."
            value={newAnnuncio.descrizione}
            onChange={e => setNewAnnuncio({...newAnnuncio, descrizione: e.target.value})}
            className="p-2.5 text-sm w-full h-20 bg-black border-0 text-white placeholder-zinc-500 focus:outline-none"
          />
          <label className="flex items-center justify-between bg-black/70 p-3 border-0 cursor-pointer">
            <span className="text-xs font-bold text-zinc-300">Accetti Pi Coin? (Sconto 50% Tariffa)</span>
            <input type="checkbox" checked={acceptsPi} onChange={(e) => setAcceptsPi(e.target.checked)} className="w-4 h-4 accent-[#00ff66] cursor-pointer" />
          </label>
          <div className="flex justify-end gap-3 text-xs font-bold">
            <button type="button" onClick={() => setShowUploadForm(false)} className="bg-zinc-800 hover:bg-zinc-700 border-0 px-4 py-2 cursor-pointer">Annulla</button>
            <button type="submit" className="bg-[#00ff66] hover:bg-[#00e65c] border-0 text-black px-4 py-2 uppercase cursor-pointer">Salda ed Inserisci (20π/10π)</button>
          </div>
        </form>
      )}

      {/* Griglia fotografica: foto sopra, tutto il testo e la spiegazione sotto */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {annunci.map((a, idx) => (
          <div key={a.id} className="bg-zinc-900/60 border-0 overflow-hidden flex flex-col justify-between">
            <div className="w-full h-36 bg-zinc-900 overflow-hidden">
              <img
                src={JOB_CARD_PHOTOS[idx % JOB_CARD_PHOTOS.length]}
                alt={a.titolo}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
                loading="lazy"
              />
            </div>
            <div className="p-3 space-y-1.5 flex-1 flex flex-col justify-between">
              <div className="space-y-1">
                <div className="text-[10px] font-mono font-bold text-amber-300">
                  {a.tipo === 'SCAMBIO_MERCE_LAVORO' ? 'Scambio Merce per Lavoro' : 'Impiego Diretto'} · {a.compenso}
                </div>
                <h4 className="font-black text-sm text-white">{a.titolo}</h4>
                <div className="text-xs text-zinc-400">
                  {a.azienda} · {a.location}
                </div>
                {a.descrizione && (
                  <p className="text-xs text-zinc-300 leading-snug">{a.descrizione}</p>
                )}
              </div>
              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={async () => {
                    const { processChatInteractionBilling } = await import('../../lib/geoPrivacy');
                    const res = await processChatInteractionBilling(`job_${a.id}`);
                    if (!res.success) {
                      toast.error(res.reason || "Saldo punti insufficiente per Quota X (0.25 π = 250 punti)");
                      return;
                    }
                    toast.success(`Candidatura registrata: Quota X 0.25 π (250 punti) applicata. Punti rimasti: ${res.pointsRemaining}`);
                  }}
                  className="bg-[#00ff66] hover:bg-[#00e65c] border-0 text-black font-black text-xs px-3 py-1.5 cursor-pointer transition-colors"
                >
                  Candidati (0.25π)
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  if (onClose) {
    return (
      <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md overflow-y-auto p-3 sm:p-6 animate-in fade-in duration-200">
        {content}
      </div>
    );
  }

  return <div className="min-h-screen bg-black text-white p-2">{content}</div>;
}
