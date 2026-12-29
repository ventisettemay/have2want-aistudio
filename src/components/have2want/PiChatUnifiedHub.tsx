import React, { useState, useEffect } from 'react';
import { Handshake, MessageCircle, Video, X } from 'lucide-react';
import VoiceNoteChat from './VoiceNoteChat';
import { VideoChatModal } from './VideoChatModal';
import { GOOGLE_PUBLIC_STUN_SERVERS, IceServerEntry } from '@/lib/freeServicesConfig';
import { getDynamicIceServers } from '@/lib/turnService';
import DisappearingAdBanner from './DisappearingAdBanner';

const VoiceNoteChatComponent = VoiceNoteChat as React.ComponentType<Record<string, any>>;

export interface LinkedChatListing {
  id?: string;
  title?: string;
  authorName?: string;
  priceLabel?: string;
}

export interface PiChatUnifiedHubProps {
  isOpen: boolean;
  onClose?: () => void;
  initialTab?: 'CHAT' | 'VIDEO';
  chatRoomId?: string;
  recipientName?: string;
  recipientRole?: string;
  initialVoiceIntro?: string | null;
  currentUserId?: string;
  onSendVoiceNote?: (payload: any) => void;
  embedded?: boolean;
  linkedListing?: LinkedChatListing | null;
}

export default function PiChatUnifiedHub({
  isOpen,
  onClose,
  initialTab = 'CHAT',
  chatRoomId = 'h2w_p2p',
  recipientName = 'Inserzionista / Negozio',
  recipientRole = 'Negozio Verificato Pi',
  initialVoiceIntro = null,
  currentUserId = 'pioneer_local',
  onSendVoiceNote,
  embedded = false,
  linkedListing = null,
}: PiChatUnifiedHubProps) {
  const [activeTab, setActiveTab] = useState<'CHAT' | 'VIDEO'>(initialTab);
  const [iceServers, setIceServers] = useState<IceServerEntry[]>(GOOGLE_PUBLIC_STUN_SERVERS);
  const [proposalMessage, setProposalMessage] = useState<string | null>(null);
  const [proposalNonce, setProposalNonce] = useState(0);

  const linkedListingId = linkedListing?.id || '';
  const linkedListingTitle = linkedListing?.title || '';

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, isOpen, embedded]);

  useEffect(() => {
    setProposalMessage(null);
  }, [linkedListingId, linkedListingTitle]);

  useEffect(() => {
    if (!isOpen && !embedded) return;
    let active = true;
    getDynamicIceServers()
      .then((servers) => {
        if (active && Array.isArray(servers) && servers.length > 0) {
          setIceServers(servers);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOpen, embedded]);

  const handleProposeMeetingInChat = () => {
    if (!linkedListing) return;
    const titleLabel = linkedListing.title || 'questo annuncio';
    setProposalMessage(
      `Proposta di incontro/baratto per "${titleLabel}": possiamo concordare luogo, orario o scambio direttamente qui in chat.`
    );
    setProposalNonce((prev) => prev + 1);
    setActiveTab('CHAT');
  };

  if (!isOpen && !embedded) return null;

  const hasLinkedListing = Boolean(linkedListing && (linkedListing.id || linkedListing.title));

  return (
    <div
      data-testid="pi-chat-unified-hub"
      className={
        embedded
          ? 'w-full h-full flex flex-col bg-black overflow-hidden'
          : 'fixed inset-0 z-50 flex flex-col bg-black/80 backdrop-blur-md'
      }
    >
      {/* Barra superiore unificata Chat / Videochiamata senza bottoni né cornici */}
      <div className="relative z-[60] w-full max-w-2xl mx-auto mt-2 px-3 space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => setActiveTab('CHAT')}
              className={`bg-transparent border-0 p-0 pb-1 text-xs font-black flex items-center gap-1.5 cursor-pointer transition-colors border-b-2 ${
                activeTab === 'CHAT'
                  ? 'text-[#00ff66] border-[#00ff66]'
                  : 'text-zinc-400 hover:text-white border-transparent'
              }`}
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Chat &amp; Vocali</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('VIDEO')}
              className={`bg-transparent border-0 p-0 pb-1 text-xs font-black flex items-center gap-1.5 cursor-pointer transition-colors border-b-2 ${
                activeTab === 'VIDEO'
                  ? 'text-[#00ff66] border-[#00ff66]'
                  : 'text-zinc-400 hover:text-white border-transparent'
              }`}
            >
              <Video className="w-3.5 h-3.5" />
              <span>Videochiamata</span>
            </button>
          </div>

          {!embedded && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 bg-transparent border-0 text-zinc-300 hover:text-white cursor-pointer flex items-center justify-center"
              aria-label="Chiudi Chat Unificata"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {hasLinkedListing && (
          <div
            data-testid="chat-linked-listing-bar"
            className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-900/90 border border-[#00ff66]/30"
          >
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-[#00ff66] truncate">
                Annuncio: {linkedListing?.title || linkedListing?.id}
              </p>
              {proposalMessage ? (
                <p className="text-[10px] text-zinc-300 truncate">
                  Proposta pronta in chat (accordo diretto senza PIN)
                </p>
              ) : (
                <p className="text-[10px] text-zinc-400 truncate">
                  {linkedListing?.priceLabel
                    ? `${linkedListing.priceLabel} • Accordo diretto in chat`
                    : 'Accordo diretto tra utenti in chat'}
                </p>
              )}
            </div>
            <button
              type="button"
              data-testid="chat-propose-meeting-btn"
              onClick={handleProposeMeetingInChat}
              className="shrink-0 px-3 py-1.5 rounded-lg bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-[11px] flex items-center gap-1.5 cursor-pointer transition-transform active:scale-95"
            >
              <Handshake className="w-3.5 h-3.5" />
              <span>Proponi incontro / baratto</span>
            </button>
          </div>
        )}

        <DisappearingAdBanner placement="chat_hub" />
      </div>

      <div className="flex-1 relative min-h-0 flex flex-col overflow-hidden">
        {activeTab === 'CHAT' ? (
          <VoiceNoteChatComponent
            key={`${chatRoomId}:${linkedListingId || 'generic'}:${proposalNonce}`}
            isOpen={true}
            embedded={embedded}
            onClose={onClose || (() => {})}
            chatRoomId={chatRoomId}
            recipientName={recipientName}
            recipientRole={recipientRole}
            initialVoiceIntro={proposalMessage || initialVoiceIntro}
            onSendVoiceNote={onSendVoiceNote}
            onOpenVideoChat={() => setActiveTab('VIDEO')}
          />
        ) : (
          <VideoChatModal
            isOpen={true}
            embedded={embedded}
            onClose={() => setActiveTab('CHAT')}
            listingId={chatRoomId}
            otherUserName={recipientName}
            currentUserId={currentUserId}
            iceServersOverride={iceServers}
          />
        )}
      </div>
    </div>
  );
}
