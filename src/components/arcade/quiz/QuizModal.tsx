// Cerdas Cermat Kotoba: lobi (buat ruang, ruang terbuka, gabung dengan kode) + layar permainan.
import React, { useCallback, useEffect, useState } from 'react';
import { BellRing, LogIn, Play, Plus, Users } from 'lucide-react';
import { getSession } from '../../../lib/supabase';
import { KOTOBA_DATABASE } from '../../../data/kotoba';
import { buildQuizQuestions, QUIZ_LEVELS, type QuizLevel } from '../../../engine/kotobaQuiz/questions';
import { createQuiz, fetchQuizLobby, getQuiz, joinQuiz, type QuizLobby, type QuizState } from '../../../lib/kotobaQuiz';
import { useAccess } from '../../../state/entitlement';
import { ErrorNote, InfoNote, INPUT, LABEL, ScreenShell, Spinner, STITCH_CARD } from '../../classroom/ClassroomUi';
import { QuizRoomScreen } from './QuizRoomScreen';

interface Props {
  onClose: () => void;
  playerName?: string;
  soundEnabled?: boolean;
  onOpenAuth?: () => void;
  /** Langsung masuk ke ruang ini (dari ajakan Grup Chat). */
  initial?: QuizState;
}

const NAME_KEY = 'sevnquest_quiz_name';
const LOBBY_POLL_MS = 5000;
const COUNTS = [10, 20] as const;
const PRIMARY = 'btn-physical-primary px-4 py-2.5 rounded-xl text-xs font-bold font-heading inline-flex items-center gap-2 disabled:opacity-50';
export const levelLabel = (l: QuizLevel) => (l === 'ALL' ? 'Semua level' : l);

const Choice: React.FC<{ active: boolean; onClick: () => void; children: React.ReactNode }> = ({ active, onClick, children }) => (
  <button type="button" aria-pressed={active} onClick={onClick}
    className={`min-h-10 px-3 rounded-xl border text-xs font-bold ${active ? 'border-gold text-gold bg-surface-elevated' : 'border-dashed border-thread text-text-secondary'}`}>
    {children}
  </button>
);

export const QuizModal: React.FC<Props> = ({ onClose, playerName, soundEnabled = true, onOpenAuth, initial }) => {
  const { guardLevel } = useAccess();
  const [signedIn, setSignedIn] = useState<boolean | undefined>(initial ? true : undefined);
  const [room, setRoom] = useState<QuizState | null>(initial ?? null);
  const [lobby, setLobby] = useState<QuizLobby | null>(null);
  const [name, setName] = useState(() => {
    try { return localStorage.getItem(NAME_KEY) || playerName || ''; } catch { return playerName || ''; }
  });
  const [level, setLevel] = useState<QuizLevel>('N5');
  const [count, setCount] = useState<number>(10);
  const [open, setOpen] = useState(true);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getSession().then((s) => { if (alive) setSignedIn(!!s?.user); });
    return () => { alive = false; };
  }, []);

  const inRoom = room !== null;
  useEffect(() => {
    if (!signedIn || inRoom) return;
    let alive = true;
    const load = () => fetchQuizLobby().then(
      (l) => { if (alive) setLobby(l); },
      (e: Error) => { if (alive) { setLobby((cur) => cur ?? { mine: null, rooms: [] }); setError(e.message); } },
    );
    void load();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, LOBBY_POLL_MS);
    return () => { alive = false; window.clearInterval(timer); };
  }, [signedIn, inRoom]);

  const enter = async (fn: (cleanName: string) => Promise<QuizState>) => {
    const clean = name.trim().slice(0, 30) || 'Pemain';
    try { localStorage.setItem(NAME_KEY, clean); } catch { /* abaikan */ }
    setBusy(true);
    setError(null);
    try {
      setRoom(await fn(clean));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const create = () => {
    if (!guardLevel(level, `Cerdas Cermat ${levelLabel(level)}`)) return;
    void enter((n) => createQuiz(n, level, open, buildQuizQuestions(KOTOBA_DATABASE, level, count)));
  };

  const exitRoom = useCallback((message?: string) => {
    if (initial) { onClose(); return; }
    setLobby(null);
    setRoom(null);
    setError(message ?? null);
  }, [initial, onClose]);

  if (room) return <QuizRoomScreen initial={room} soundEnabled={soundEnabled} onExit={exitRoom} />;

  return (
    <ScreenShell z="z-[100]" titleId="quiz-lobby-title" title="Cerdas Cermat Kotoba"
      subtitle="Adu cepat menulis · 2-8 pemain" icon={BellRing} onClose={onClose}>
      <div className="space-y-4">
        {signedIn === undefined && <Spinner />}

        {signedIn === false && (
          <div className="space-y-3">
            <InfoNote>Bermain bersama pemain lain butuh akun. Masuk dulu, lalu buka permainan ini lagi.</InfoNote>
            {onOpenAuth && (
              <button type="button" onClick={() => { onClose(); onOpenAuth(); }} className={PRIMARY}><LogIn className="w-4 h-4" /> Masuk</button>
            )}
          </div>
        )}

        {signedIn && (
          <>
            {lobby?.mine && (
              <div className={`${STITCH_CARD} border-gold p-3 flex items-center justify-between gap-3`}>
                <span className="text-sm font-bold text-text-primary">Kamu masih ada di sebuah ruang.</span>
                <button type="button" disabled={busy} onClick={() => void enter(() => getQuiz(lobby.mine!))} className={`${PRIMARY} shrink-0`}>Lanjutkan</button>
              </div>
            )}

            <div className="space-y-1.5">
              <label className={LABEL} htmlFor="quiz-name">Namamu di permainan</label>
              <input id="quiz-name" className={INPUT} value={name} maxLength={30} placeholder="Pemain" onChange={(e) => setName(e.target.value)} />
            </div>

            <ErrorNote message={error} />

            <div className={`${STITCH_CARD} p-3 space-y-2`}>
              <div className={LABEL}>Ruang terbuka</div>
              {lobby === null && <Spinner />}
              {lobby && lobby.rooms.length === 0 && <p className="text-xs text-text-secondary">Belum ada ruang yang menunggu pemain. Buat satu di bawah, orang lain akan melihatnya di sini.</p>}
              {lobby?.rooms.map((r) => (
                <div key={r.code} className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-text-primary truncate">{r.host}</div>
                    <div className="text-xs text-text-secondary">{levelLabel(r.level)} · {r.total} soal · {r.players}/8 pemain</div>
                  </div>
                  <button type="button" disabled={busy} aria-label={`Gabung ke ruang ${r.host}`} className={`${PRIMARY} shrink-0`}
                    onClick={() => { if (guardLevel(r.level, `Cerdas Cermat ${levelLabel(r.level)}`)) void enter((n) => joinQuiz(r.code, n)); }}>
                    <Play className="w-4 h-4" /> Gabung
                  </button>
                </div>
              ))}
            </div>

            <div className={`${STITCH_CARD} p-3 space-y-3`}>
              <div className={LABEL}>Buat ruang</div>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Level">
                {QUIZ_LEVELS.map((l) => <Choice key={l} active={level === l} onClick={() => setLevel(l)}>{levelLabel(l)}</Choice>)}
              </div>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Jumlah soal">
                {COUNTS.map((c) => <Choice key={c} active={count === c} onClick={() => setCount(c)}>{c} soal</Choice>)}
              </div>
              <label className="flex items-center gap-2 text-xs text-text-secondary cursor-pointer min-h-8">
                <input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} className="w-4 h-4 accent-current" />
                Terbuka untuk siapa saja (tanpa centang: hanya lewat kode atau ajakan)
              </label>
              <button type="button" disabled={busy} onClick={create} className={PRIMARY}><Plus className="w-4 h-4" /> Buat ruang</button>
            </div>

            <div className={`${STITCH_CARD} p-3 space-y-2`}>
              <div className={LABEL}>Gabung dengan kode</div>
              <div className="flex gap-2">
                <input className={`${INPUT} font-mono tracking-[0.25em] uppercase`} value={code} maxLength={6} placeholder="ABC234"
                  aria-label="Kode ruang" onChange={(e) => setCode(e.target.value.toUpperCase())} />
                <button type="button" disabled={busy || code.trim().length !== 6} onClick={() => void enter((n) => joinQuiz(code.trim(), n))} className={`${PRIMARY} shrink-0`}>
                  <Users className="w-4 h-4" /> Gabung
                </button>
              </div>
            </div>

            <InfoNote>
              <b className="text-text-primary">Cara main.</b> Arti kata muncul bersamaan di semua layar. Ketik kotobanya dengan romaji,
              kana, atau kanji, lalu tekan Enter. Yang tercepat dapat 5 poin, kedua 3, ketiga 2, sisanya 1. Salah boleh coba lagi
              selama waktunya masih ada.
            </InfoNote>
          </>
        )}
      </div>
    </ScreenShell>
  );
};
