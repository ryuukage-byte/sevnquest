import React, { useCallback, useEffect, useState } from 'react';
import { Check, Trash2, Volume2, VolumeX } from 'lucide-react';
import { deleteChat, fetchChatOverview, muteChatUser, resolveChatReport } from '../../lib/groupChat';
import { dayLabel, timeLabel, type ChatMute, type ChatReport } from '../../lib/groupChatCore';

const BTN = 'inline-flex items-center gap-1.5 min-h-9 px-3 rounded-xl text-xs font-bold border border-border-subtle bg-surface-card text-text-secondary disabled:opacity-50';

/** Laporan pesan dan daftar pengguna yang dibisukan (khusus admin; server memeriksa ulang). */
export const ChatAdminPanel: React.FC<{ onChanged: () => void }> = ({ onChanged }) => {
  const [data, setData] = useState<{ reports: ChatReport[]; mutes: ChatMute[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setData(await fetchChatOverview()); setError(null); } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try { await fn(); await load(); onChanged(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-5">
      {error && <p role="alert" className="text-xs text-wine-accent">{error}</p>}
      <section className="space-y-2">
        <h3 className="text-sm font-bold text-text-primary font-heading">Laporan</h3>
        {data?.reports.length === 0 && <p className="text-xs text-text-muted">Tidak ada laporan terbuka.</p>}
        {data?.reports.map(r => (
          <div key={r.messageId} className="rounded-2xl border border-dashed border-thread bg-surface-inset p-3 space-y-2">
            <p className="text-xs text-text-secondary"><b className="text-text-primary">{r.authorName}</b> · {r.count} laporan{r.messageExists ? '' : ' · pesan sudah dihapus'}</p>
            <p className="text-sm text-text-primary whitespace-pre-wrap [overflow-wrap:anywhere]">{r.body}</p>
            <div className="flex flex-wrap gap-1.5">
              {r.messageExists && (
                <button type="button" disabled={busy} className={BTN} onClick={() => void run(async () => { await deleteChat(r.messageId); await resolveChatReport(r.messageId); })}>
                  <Trash2 className="w-3.5 h-3.5" /> Hapus pesan
                </button>
              )}
              <button type="button" disabled={busy} className={BTN} onClick={() => void run(() => muteChatUser(r.authorId, r.authorName, 24))}>
                <VolumeX className="w-3.5 h-3.5" /> Bisukan 24 jam
              </button>
              <button type="button" disabled={busy} className={BTN} onClick={() => void run(() => muteChatUser(r.authorId, r.authorName, 720))}>
                <VolumeX className="w-3.5 h-3.5" /> Bisukan 30 hari
              </button>
              <button type="button" disabled={busy} className={BTN} onClick={() => void run(() => resolveChatReport(r.messageId))}>
                <Check className="w-3.5 h-3.5" /> Tandai selesai
              </button>
            </div>
          </div>
        ))}
      </section>
      <section className="space-y-2">
        <h3 className="text-sm font-bold text-text-primary font-heading">Sedang dibisukan</h3>
        {data?.mutes.length === 0 && <p className="text-xs text-text-muted">Tidak ada.</p>}
        {data?.mutes.map(m => (
          <div key={m.userId} className="flex items-center gap-2 rounded-2xl border border-border-subtle bg-surface-inset p-3">
            <p className="flex-1 min-w-0 text-xs text-text-secondary"><b className="text-text-primary">{m.name}</b> · sampai {dayLabel(m.until)} {timeLabel(m.until)}</p>
            <button type="button" disabled={busy} className={BTN} onClick={() => void run(() => muteChatUser(m.userId, m.name, 0))}>
              <Volume2 className="w-3.5 h-3.5" /> Buka
            </button>
          </div>
        ))}
      </section>
    </div>
  );
};
