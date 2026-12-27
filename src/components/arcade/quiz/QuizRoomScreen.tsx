// Satu ruang Cerdas Cermat: menunggu pemain -> soal -> hasil. Waktu mengikuti server (starts_in / ends_in).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, Check, Copy, Crown, LogOut, Play, RotateCcw, Send, WifiOff } from 'lucide-react';
import { KOTOBA_DATABASE } from '../../../data/kotoba';
import { buildQuizQuestions, kanaHint, kanaOf } from '../../../engine/kotobaQuiz/questions';
import { answerQuiz, getQuiz, leaveQuiz, rematchQuiz, startQuiz, subscribeQuiz, type QuizError, type QuizPlayer, type QuizState } from '../../../lib/kotobaQuiz';
import { inviteQuizToChat } from '../../../lib/groupChat';
import { convertRomajiToKana } from '../../../utils/imeEngine';
import { playSound } from '../../../utils/audio';
import { copyText, DialogShell, ErrorNote, INPUT, LABEL, ScreenShell, STITCH_CARD } from '../../classroom/ClassroomUi';
import { InviteToChatButton } from '../InviteToChatButton';

const QUESTION_MS = 20_000;
/** Harus di bawah jeda antarsoal di server (5 dtk) supaya soal diterima sebelum waktunya mulai. */
const POLL_ACTIVE_MS = 2000;
const POLL_IDLE_MS = 3000;
const PRIMARY = 'btn-physical-primary px-4 py-2.5 rounded-xl text-xs font-bold font-heading inline-flex items-center gap-2 disabled:opacity-50';
const SECONDARY = 'btn-physical-secondary px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 disabled:opacity-50';

interface Props {
  initial: QuizState;
  soundEnabled?: boolean;
  onExit: (message?: string) => void;
}

/** Peringkat 1, 1, 3, ... (skor sama = peringkat sama), urut skor. */
export function rankPlayers(players: QuizPlayer[]): { player: QuizPlayer; rank: number }[] {
  return [...players].sort((a, b) => b.score - a.score)
    .map((player) => ({ player, rank: 1 + players.filter((o) => o.score > player.score).length }));
}

const Scoreboard: React.FC<{ state: QuizState }> = ({ state }) => (
  <ul className="space-y-1.5" aria-label="Pemain">
    {(state.status === 'waiting' ? state.players.map((player) => ({ player, rank: 0 })) : rankPlayers(state.players)).map(({ player: p, rank }, i) => (
      <li key={i} className={`${STITCH_CARD} px-3 py-2 flex items-center gap-2 text-sm ${p.me ? 'border-gold' : ''} ${p.online ? '' : 'opacity-60'}`}>
        {rank > 0 && <span className="w-5 text-center font-mono font-bold text-text-muted">{rank}</span>}
        <span className="min-w-0 truncate font-bold text-text-primary">{p.name}</span>
        {p.me && <span className="text-xs text-text-muted shrink-0">(kamu)</span>}
        {p.host && state.status === 'waiting' && <span className="rpg-badge shrink-0">Pembuat</span>}
        {p.left ? <span className="text-xs text-text-muted shrink-0">keluar</span>
          : !p.online && <WifiOff className="w-3.5 h-3.5 text-text-muted shrink-0" aria-label="offline" />}
        <span className="ml-auto flex items-center gap-2 shrink-0">
          {p.points !== null && <span className="text-xs font-bold text-gold inline-flex items-center gap-1"><Check className="w-3.5 h-3.5" />+{p.points}</span>}
          {state.status !== 'waiting' && <span className="font-mono font-black text-gold">{p.score}</span>}
        </span>
      </li>
    ))}
  </ul>
);

export const QuizRoomScreen: React.FC<Props> = ({ initial, soundEnabled = true, onExit }) => {
  // `at` = jam lokal saat keadaan diterima; hitung mundur server dihitung dari sini.
  const [{ state, at }, setSnap] = useState(() => ({ state: initial, at: performance.now() }));
  const [now, setNow] = useState(() => performance.now());
  const [text, setText] = useState('');
  const [wrong, setWrong] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);
  const applied = useRef(0);
  const exit = useRef(onExit);
  exit.current = onExit;

  /** Jalankan panggilan; jawaban yang datang terlambat tidak menimpa keadaan yang lebih baru. */
  const run = useCallback(async <T,>(fn: () => Promise<T>, pick: (r: T) => QuizState): Promise<T> => {
    const mine = ++seq.current;
    const result = await fn();
    const next = pick(result);
    if (mine > applied.current) {
      applied.current = mine;
      const t = performance.now();
      setSnap((cur) => (next.rev < cur.state.rev ? cur : { state: next, at: t }));
      setNow(t);
    }
    return result;
  }, []);

  const roomId = initial.id;
  const refresh = useCallback(async () => {
    try {
      await run(() => getQuiz(roomId), (s) => s);
    } catch (e) {
      if ((e as QuizError).code === 'not_found') exit.current((e as Error).message);
      /* jaringan putus: dicoba lagi pada putaran berikutnya */
    }
  }, [run, roomId]);

  const active = state.status === 'active';
  useEffect(() => {
    const stop = subscribeQuiz(roomId, () => void refresh());
    const timer = window.setInterval(() => void refresh(), active ? POLL_ACTIVE_MS : POLL_IDLE_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { stop(); window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [roomId, refresh, active]);

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(performance.now()), 200);
    return () => window.clearInterval(timer);
  }, [active]);

  const startsIn = (state.starts_in ?? 0) - (now - at);
  const endsIn = (state.ends_in ?? 0) - (now - at);
  const asking = active && startsIn <= 0 && endsIn > 0;
  const timeUp = active && endsIn <= 0;
  const me = state.players.find((p) => p.me);
  const answered = me?.points ?? null;
  const item = state.item ? KOTOBA_DATABASE[state.item] : undefined;
  const prev = state.prev_item ? KOTOBA_DATABASE[state.prev_item] : undefined;

  useEffect(() => { if (timeUp) void refresh(); }, [timeUp, refresh]);

  // Kotak jawaban selalu terpasang dan aktif, supaya papan ketik HP tidak menutup di antara soal.
  useEffect(() => { setText(''); setWrong(null); }, [state.q_no, state.status]);
  useEffect(() => {
    if (!asking) return;
    playSound('click', soundEnabled);
    inputRef.current?.focus();
  }, [asking, state.q_no, soundEnabled]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const answer = text.trim();
    if (!answer || !asking || answered !== null || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await run(() => answerQuiz(roomId, state.q_no, answer), (r) => r.state);
      if (res.correct) playSound('correct', soundEnabled);
      else if (res.state.q_no === state.q_no && res.state.status === 'active') {
        playSound('wrong', soundEnabled);
        setWrong(answer);
        setText('');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  const act = async (fn: () => Promise<QuizState>) => {
    setBusy(true);
    setError(null);
    try { await run(fn, (s) => s); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const leave = () => { void leaveQuiz(roomId).catch(() => {}); onExit(); };
  const requestExit = () => { if (state.status === 'finished') leave(); else setConfirmExit(true); };

  const online = state.players.filter((p) => p.online).length;
  const host = state.players.find((p) => p.host);
  const canStart = !!me?.host || !host?.online;
  const winners = useMemo(() => rankPlayers(state.players).filter((r) => r.rank === 1).map((r) => r.player), [state.players]);
  const preview = convertRomajiToKana(text);
  const kana = item ? kanaOf(item) : '';

  const prevCard = prev && (
    <div className={`${STITCH_CARD} p-3 text-center`}>
      <div className="text-xs text-text-secondary">Jawaban soal {state.status === 'finished' ? state.q_no : state.q_no - 1}: {prev.meaningId}</div>
      <div className="text-xl font-black text-gold" lang="ja">{prev.word}{prev.reading && prev.reading !== prev.word ? `（${prev.reading}）` : ''}</div>
      <div className="text-xs text-text-secondary">
        {me?.prev_points ? `Kamu +${me.prev_points} dalam ${((me.prev_ms ?? 0) / 1000).toFixed(1)} detik` : 'Kamu belum dapat poin di soal ini'}
      </div>
    </div>
  );

  return (
    <>
      <ScreenShell z="z-[100]" titleId="quiz-room-title" title="Cerdas Cermat Kotoba" icon={BellRing} onClose={requestExit}
        subtitle={state.status === 'waiting' ? `Menunggu pemain · kode ${state.code}` : state.status === 'finished' ? 'Selesai' : `Soal ${state.q_no} dari ${state.total}`}>
        <div className="space-y-3">
          {state.status === 'waiting' && (
            <div className={`${STITCH_CARD} p-4 text-center space-y-2`}>
              <p className="text-xs text-text-secondary">
                {state.level === 'ALL' ? 'Semua level' : state.level} · {state.total} soal · {state.open ? 'terbuka untuk siapa saja' : 'hanya lewat kode atau ajakan'}
              </p>
              <div className="text-3xl font-black font-mono tracking-[0.3em] text-gold">{state.code}</div>
              <button type="button" className={SECONDARY} onClick={() => void copyText(state.code).then((ok) => { if (ok) { setCopied(true); window.setTimeout(() => setCopied(false), 1500); } })}>
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />} {copied ? 'Tersalin' : 'Salin kode'}
              </button>
              <InviteToChatButton send={() => inviteQuizToChat(roomId, me?.name ?? 'Pemain')} sentNote="Anggota yang bergabung akan muncul di daftar pemain." />
            </div>
          )}

          {active && (
            <>
              <div className={`${STITCH_CARD} p-4 text-center min-h-[7.5rem] flex flex-col items-center justify-center gap-2`} aria-live="polite">
                {!asking && !timeUp && (
                  <>
                    <div className="text-xs text-text-secondary">Soal {state.q_no} dimulai dalam</div>
                    <div className="text-4xl font-black font-mono text-gold">{Math.max(1, Math.ceil(startsIn / 1000))}</div>
                  </>
                )}
                {asking && (item ? (
                  <>
                    <div className="text-xl font-black font-heading text-text-primary [overflow-wrap:anywhere]">{item.meaningId}</div>
                    <div className="flex flex-wrap justify-center gap-1" aria-label={`${[...kana].length} kana`}>
                      {kanaHint(kana, endsIn < QUESTION_MS / 2).map((ch, i) => (
                        <span key={i} className="w-7 h-8 rounded-lg border border-dashed border-thread bg-surface-card text-gold font-bold flex items-center justify-center">{ch}</span>
                      ))}
                    </div>
                  </>
                ) : <div className="text-sm text-text-secondary">Soal ini belum ada di aplikasimu. Muat ulang halaman setelah permainan selesai.</div>)}
                {timeUp && <div className="text-sm font-bold text-text-secondary">Waktu habis</div>}
              </div>

              <div className="h-2 rounded-full bg-surface-inset overflow-hidden" aria-hidden="true">
                <div className="h-full bg-gold" style={{ width: `${asking ? Math.max(0, Math.min(100, (endsIn / QUESTION_MS) * 100)) : 0}%` }} />
              </div>

              <form onSubmit={submit} className="space-y-1.5">
                <div className="flex gap-2">
                  <input ref={inputRef} className={`${INPUT} !text-base`} value={text} maxLength={40} onChange={(e) => { setText(e.target.value); setWrong(null); }}
                    aria-label="Jawaban kotoba" placeholder="Ketik kotobanya" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} enterKeyHint="send" />
                  <button type="submit" aria-label="Kirim jawaban" onPointerDown={(e) => e.preventDefault()} className={`${PRIMARY} shrink-0`}><Send className="w-4 h-4" /></button>
                </div>
                <div className="min-h-6 text-sm" role="status">
                  {answered !== null ? <b className="text-gold">Benar! +{answered} poin. Menunggu pemain lain...</b>
                    : wrong ? <span className="text-wine-accent"><span lang="ja">{convertRomajiToKana(wrong)}</span> belum tepat, coba lagi.</span>
                    : preview !== text ? <span className="text-text-primary font-bold" lang="ja">{preview}</span> : null}
                </div>
              </form>

              {!asking && prevCard}
            </>
          )}

          {state.status === 'finished' && (
            <>
              <div className={`${STITCH_CARD} border-gold p-4 text-center space-y-1`}>
                <Crown className="w-7 h-7 text-gold mx-auto" aria-hidden="true" />
                <div className="text-lg font-black font-heading text-text-primary [overflow-wrap:anywhere]">
                  {winners[0].score === 0 ? 'Belum ada yang mencetak poin' : winners.length > 1 ? `Seri: ${winners.map((w) => w.name).join(', ')}` : winners[0].me ? 'Kamu juara!' : `${winners[0].name} juara!`}
                </div>
              </div>
              {prevCard}
            </>
          )}

          <ErrorNote message={error} />

          <div className={LABEL}>{state.status === 'waiting' ? `Pemain (${state.players.length}/8)` : 'Skor'}</div>
          <Scoreboard state={state} />

          <div className="flex flex-wrap gap-2 pt-1">
            {state.status === 'waiting' && (canStart ? (
              <button type="button" disabled={busy || online < 2} onClick={() => void act(() => startQuiz(roomId))} className={PRIMARY}>
                <Play className="w-4 h-4" /> {online < 2 ? 'Menunggu pemain lain' : 'Mulai'}
              </button>
            ) : <p className="text-xs text-text-secondary self-center">Menunggu {host?.name} memulai.</p>)}
            {state.status === 'finished' && (
              <button type="button" disabled={busy} onClick={() => void act(() => rematchQuiz(roomId, buildQuizQuestions(KOTOBA_DATABASE, state.level, state.total)))} className={PRIMARY}>
                <RotateCcw className="w-4 h-4" /> Main lagi
              </button>
            )}
            <button type="button" onClick={requestExit} className={SECONDARY}><LogOut className="w-4 h-4" /> Keluar</button>
          </div>
        </div>
      </ScreenShell>

      {confirmExit && (
        <DialogShell z="z-[110]" titleId="quiz-exit-title" title="Keluar dari ruang?" icon={LogOut} onClose={() => setConfirmExit(false)}>
          <p className="text-sm text-text-secondary">
            {active ? 'Permainan berjalan terus tanpamu. Kalau hanya tersisa satu pemain, permainan langsung selesai.' : 'Kamu bisa bergabung lagi dengan kode yang sama selama permainan belum dimulai.'}
          </p>
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={() => setConfirmExit(false)} className={SECONDARY}>Tetap di sini</button>
            <button type="button" onClick={leave} className={PRIMARY}>Keluar</button>
          </div>
        </DialogShell>
      )}
    </>
  );
};
