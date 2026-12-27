import React, { useEffect, useRef, useState } from 'react';
import { EyeOff, Flag, Gamepad2, Reply, ShieldCheck, Trash2, VolumeX } from 'lucide-react';
import { timeLabel, type ChatInvite, type ChatMessage } from '../../lib/groupChatCore';

export type ChatAction = 'reply' | 'report' | 'hide' | 'delete' | 'mute';

interface Props {
  message: ChatMessage;
  /** Pesan sebelumnya dari orang yang sama: nama tidak diulang. */
  grouped: boolean;
  viewerIsAdmin: boolean;
  selected: boolean;
  onSelect: (id: number | null) => void;
  onAction: (action: ChatAction, message: ChatMessage) => void;
  onPlay: (invite: ChatInvite) => void;
  playBusy?: boolean;
}

function inviteState(i: ChatInvite): { text: string; button: string | null } {
  const mine = i.gameId !== null;
  switch (i.status) {
    case 'waiting': return { text: i.kind === 'quiz' ? `Menunggu pemain · ${i.players}/8` : 'Menunggu lawan', button: mine ? 'Buka permainan' : 'Gabung main' };
    case 'active': return { text: i.opponent ? `Sudah dimulai · lawan ${i.opponent}` : 'Sudah dimulai', button: mine ? 'Lanjut main' : null };
    case 'finished': return { text: 'Permainan selesai', button: mine ? 'Lihat hasil' : null };
    default: return { text: 'Ajakan dibatalkan', button: null };
  }
}

const ACTIONS: Record<ChatAction, { label: string; confirm?: string; Icon: typeof Reply }> = {
  reply: { label: 'Balas', Icon: Reply },
  report: { label: 'Laporkan', confirm: 'Yakin laporkan?', Icon: Flag },
  hide: { label: 'Sembunyikan orang ini', confirm: 'Yakin sembunyikan?', Icon: EyeOff },
  delete: { label: 'Hapus', confirm: 'Yakin hapus?', Icon: Trash2 },
  mute: { label: 'Bisukan 24 jam', confirm: 'Yakin bisukan?', Icon: VolumeX },
};

/** Satu gelembung pesan. Ketuk untuk membuka tindakan; tindakan berisiko butuh ketukan kedua. */
export const ChatMessageItem: React.FC<Props> = React.memo(({ message: m, grouped, viewerIsAdmin, selected, onSelect, onAction, onPlay, playBusy }) => {
  const [confirming, setConfirming] = useState<ChatAction | null>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  // Pesan terbawah: tombol tindakan bisa jatuh di bawah batas gulir.
  useEffect(() => { if (selected) actionsRef.current?.scrollIntoView({ block: 'nearest' }); }, [selected]);
  const actions: ChatAction[] = ['reply'];
  if (!m.mine && !m.isAdmin) actions.push('report', 'hide');
  if (m.mine || viewerIsAdmin) actions.push('delete');
  if (viewerIsAdmin && !m.mine && !m.isAdmin && m.authorId) actions.push('mute');

  const invite = m.invite ? inviteState(m.invite) : null;

  return (
    <div className={`flex flex-col ${m.mine ? 'items-end' : 'items-start'} ${grouped ? 'mt-1' : 'mt-3'}`}>
      {!grouped && !m.mine && (
        <span className="flex items-center gap-1.5 px-1 mb-1 text-[11px] font-bold text-text-secondary max-w-full">
          <span className="truncate">{m.name}</span>
          {m.isAdmin && <span className="rpg-badge-status inline-flex items-center gap-1 shrink-0"><ShieldCheck className="w-3 h-3" /> Admin</span>}
        </span>
      )}
      <button
        type="button"
        aria-expanded={selected}
        onClick={() => { setConfirming(null); onSelect(selected ? null : m.id); }}
        className={`max-w-[85%] sm:max-w-[75%] text-left rounded-2xl px-3 py-2 border text-text-primary ${
          m.mine ? 'bg-surface-elevated border-border-primary' : 'bg-surface-inset border-dashed border-thread'
        }`}
      >
        {m.reply && (
          <span className="block mb-1.5 pl-2 border-l-2 border-gold text-[11px] text-text-secondary">
            <span className="block font-bold truncate">{m.reply.name}</span>
            <span className="line-clamp-2 [overflow-wrap:anywhere]">{m.reply.body}</span>
          </span>
        )}
        <span className="block text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
          {invite && <Gamepad2 className="inline w-4 h-4 mr-1.5 -mt-0.5 text-gold" aria-hidden="true" />}{m.body}
        </span>
        {invite && <span className="block text-xs text-text-secondary">{invite.text}</span>}
        <span className="block text-right text-[10px] text-text-muted mt-0.5">{timeLabel(m.createdAt)}</span>
      </button>
      {invite?.button && m.invite && (
        <button type="button" disabled={playBusy} onClick={() => onPlay(m.invite!)}
          className="btn-physical-primary mt-1.5 !px-4 min-h-10 rounded-xl text-xs font-bold disabled:opacity-50">
          <Gamepad2 className="w-4 h-4" /> {invite.button}
        </button>
      )}
      {selected && (
        <div ref={actionsRef} className={`flex flex-wrap gap-1.5 mt-1.5 ${m.mine ? 'justify-end' : ''}`}>
          {actions.map(a => {
            const { label, confirm, Icon } = ACTIONS[a];
            const asking = confirming === a;
            return (
              <button
                key={a}
                type="button"
                onClick={() => (confirm && !asking ? setConfirming(a) : onAction(a, m))}
                className={`inline-flex items-center gap-1.5 min-h-9 px-3 rounded-xl text-xs font-bold border ${
                  asking ? 'border-wine-accent text-wine-accent bg-surface-card' : 'border-border-subtle text-text-secondary bg-surface-card'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {asking ? confirm : label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
});
ChatMessageItem.displayName = 'ChatMessageItem';
