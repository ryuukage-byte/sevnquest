// Layar satu permainan Scrabble Kana: papan, rak, pratinjau skor, aksi (kirim, tukar, lewati, menyerah).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Flag, Grid3x3, RefreshCw, RotateCcw, SkipForward, Undo2 } from 'lucide-react';
import { evaluateMove, type Placement } from '../../engine/scrabble/rules';
import { EMPTY, BOARD_SIZE } from '../../engine/scrabble/board';
import { tilePoints } from '../../engine/scrabble/tiles';
import {
  ScrabbleError, exchangeScrabbleTiles, getScrabbleGame, listScrabbleMoves, loadScrabbleWords, passScrabbleTurn,
  playScrabbleMove, resignScrabbleGame, scrabbleErrorText, subscribeScrabbleGame,
  type ScrabbleMove, type ScrabbleView,
} from '../../lib/scrabble';
import { inviteToChat } from '../../lib/groupChat';
import { ScrabbleBoard } from './ScrabbleBoard';
import { InviteToChatButton } from './InviteToChatButton';
import { DialogShell, ErrorNote, InfoNote, ScreenShell, STITCH_CARD } from '../classroom/ClassroomUi';

interface Pending extends Placement { rackIdx: number }

interface Props {
  initial: ScrabbleView;
  onBack: () => void;
  onClose: () => void;
}

const POLL_MS = 8000;

export const ScrabbleGameScreen: React.FC<Props> = ({ initial, onBack, onClose }) => {
  const [view, setView] = useState<ScrabbleView>(initial);
  const [moves, setMoves] = useState<ScrabbleMove[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [exchangeMode, setExchangeMode] = useState(false);
  const [exSel, setExSel] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [words, setWords] = useState<Set<string> | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);
  const [copied, setCopied] = useState(false);
  const viewRef = useRef(view);
  viewRef.current = view;

  const seat = view.seat;
  const opp = seat === 1 ? 2 : 1;
  const myName = seat === 1 ? view.p1_name : view.p2_name || 'Aku';
  const oppName = (opp === 1 ? view.p1_name : view.p2_name) || 'Menunggu lawan';
  const myScore = seat === 1 ? view.score1 : view.score2;
  const oppScore = seat === 1 ? view.score2 : view.score1;
  const myTurn = view.status === 'active' && view.turn === seat;
  const rack = useMemo(() => view.my_rack.split(''), [view.my_rack]);
  const usedIdx = useMemo(() => new Set(pending.map((p) => p.rackIdx)), [pending]);
  const isFirst = view.board === EMPTY.repeat(BOARD_SIZE * BOARD_SIZE);

  useEffect(() => { loadScrabbleWords().then(setWords).catch(() => setWords(null)); }, []);

  const apply = useCallback((v: ScrabbleView) => {
    setView(v);
    setPending([]);
    setSel(null);
    setExSel([]);
    setExchangeMode(false);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const v = await getScrabbleGame(viewRef.current.id);
      const cur = viewRef.current;
      if (v.move_no !== cur.move_no || v.status !== cur.status || v.my_rack !== cur.my_rack || v.p2 !== cur.p2) apply(v);
    } catch { /* jaringan putus: coba lagi pada putaran berikutnya */ }
  }, [apply]);

  // Realtime + polling + saat tab kembali aktif
  useEffect(() => {
    if (view.status === 'finished') return;
    const stop = subscribeScrabbleGame(view.id, refresh);
    const timer = window.setInterval(refresh, POLL_MS);
    const onVis = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { stop(); window.clearInterval(timer); document.removeEventListener('visibilitychange', onVis); };
  }, [view.id, view.status, refresh]);

  useEffect(() => {
    listScrabbleMoves(view.id).then(setMoves).catch(() => {});
  }, [view.id, view.move_no]);

  const preview = useMemo(() => {
    if (pending.length === 0) return null;
    return evaluateMove(view.board, pending, isFirst, words ? (w) => words.has(w) : undefined);
  }, [pending, view.board, isFirst, words]);

  const onCell = (r: number, c: number) => {
    if (!myTurn || busy || exchangeMode) return;
    setError(null);
    const at = pending.find((p) => p.r === r && p.c === c);
    if (at) { setPending((ps) => ps.filter((p) => p !== at)); return; }
    let idx = sel;
    if (idx === null) idx = rack.findIndex((_, i) => !usedIdx.has(i));
    if (idx === null || idx < 0 || usedIdx.has(idx)) return;
    setPending((ps) => [...ps, { r, c, ch: rack[idx!], rackIdx: idx! }]);
    setSel(null);
  };

  const onRack = (i: number) => {
    if (!myTurn || busy) return;
    if (exchangeMode) {
      setExSel((s) => (s.includes(i) ? s.filter((x) => x !== i) : [...s, i]));
      return;
    }
    if (usedIdx.has(i)) { setPending((ps) => ps.filter((p) => p.rackIdx !== i)); return; }
    setSel((s) => (s === i ? null : i));
  };

  const run = async (fn: () => Promise<ScrabbleView | { deleted: true }>) => {
    setBusy(true);
    setError(null);
    try {
      const v = await fn();
      if ('deleted' in v) { onBack(); return; }
      apply(v);
    } catch (e) {
      const err = e as ScrabbleError;
      const bad = err.badWords?.length ? ` (${err.badWords.join('、')})` : '';
      setError((err.message || scrabbleErrorText('unknown')) + bad);
      if (err.code === 'not_your_turn' || err.code === 'not_active') refresh();
    } finally {
      setBusy(false);
    }
  };

  const submit = () => run(() => playScrabbleMove(view.id, pending.map(({ r, c, ch }) => ({ r, c, ch }))));
  const pass = () => run(() => passScrabbleTurn(view.id));
  const exchange = () => run(() => exchangeScrabbleTiles(view.id, exSel.map((i) => rack[i]).join('')));
  const resign = () => { setConfirmResign(false); return run(() => resignScrabbleGame(view.id)); };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(view.join_code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch { /* clipboard tidak tersedia */ }
  };

  const lastCells = useMemo(() => {
    const s = new Set<number>();
    const lm = view.last_move as { placements?: Placement[] } | null;
    for (const p of lm?.placements ?? []) s.add(p.r * BOARD_SIZE + p.c);
    return s;
  }, [view.last_move]);

  const resultText = (() => {
    if (view.status !== 'finished') return null;
    const how = view.end_reason === 'resign' ? 'lawan menyerah' : view.end_reason === 'out' ? 'ubin habis' : 'semua pemain melewati giliran';
    if (view.winner === 0) return `Seri (${how}).`;
    return view.winner === seat ? `Kamu menang! (${how})` : `Kamu kalah (${how}).`;
  })();

  const previewLine = (() => {
    if (!myTurn) return null;
    if (pending.length === 0) return <span className="text-text-secondary">Pilih ubin di rak, lalu ketuk kotak di papan.</span>;
    if (!preview) return null;
    if (preview.ok) {
      return (
        <span className="text-text-primary">
          <b className="text-gold">+{preview.score}</b> · {preview.words.map((w) => `${w.text} (${w.score})`).join('、')}
          {preview.bingo && ' · semua 7 ubin: bonus 50'}
        </span>
      );
    }
    const soft = preview.error === 'has_gap' || preview.error === 'not_in_line' || preview.error === 'no_word';
    return (
      <span className={soft ? 'text-text-secondary' : 'text-rose-400'}>
        {scrabbleErrorText(preview.error || 'unknown')}
        {preview.badWords?.length ? ` (${preview.badWords.join('、')})` : ''}
      </span>
    );
  })();

  const subtitle = view.status === 'waiting'
    ? `Menunggu lawan · kode ${view.join_code}`
    : view.status === 'finished' ? 'Selesai' : myTurn ? 'Giliranmu' : `Giliran ${oppName}`;

  return (
    <>
      <ScreenShell
        z="z-[100]"
        titleId="scrabble-game-title"
        title="かなスクラブル"
        subtitle={subtitle}
        icon={Grid3x3}
        onBack={onBack}
        onClose={onClose}
      >
        <div className="space-y-4">
          {/* Skor */}
          <div className="grid grid-cols-2 gap-2">
            {([
              { name: myName, score: myScore, active: myTurn, label: 'Kamu' },
              { name: oppName, score: oppScore, active: view.status === 'active' && !myTurn, label: 'Lawan' },
            ]).map((p) => (
              <div key={p.label} className={`${STITCH_CARD} p-3 ${p.active ? 'border-gold' : ''}`}>
                <div className="text-[10px] font-mono uppercase tracking-wider text-text-muted">{p.label}</div>
                <div className="text-sm font-bold font-heading text-text-primary truncate">{p.name}</div>
                <div className="text-2xl font-black font-heading text-gold">{p.score}</div>
              </div>
            ))}
          </div>

          {view.status === 'waiting' && (
            <div className={`${STITCH_CARD} p-4 text-center space-y-2`}>
              <p className="text-xs text-text-secondary">Bagikan kode ini ke temanmu supaya dia bisa bergabung.</p>
              <div className="text-3xl font-black font-mono tracking-[0.3em] text-gold">{view.join_code}</div>
              <button type="button" onClick={copyCode} className="btn-physical-secondary px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2">
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copied ? 'Tersalin' : 'Salin kode'}
              </button>
              <InviteToChatButton send={() => inviteToChat(view.id, view.p1_name)} sentNote="Permainan dimulai begitu ada anggota yang bergabung." />
            </div>
          )}

          {resultText && <InfoNote><b className="text-text-primary">{resultText}</b></InfoNote>}

          <ScrabbleBoard
            board={view.board}
            pending={pending}
            lastCells={lastCells}
            disabled={!myTurn || busy || exchangeMode}
            onCell={onCell}
          />

          <div className="flex flex-wrap gap-x-3 gap-y-1 justify-center text-[10px] font-mono text-text-muted">
            <span>2H/3H = huruf x2/x3</span><span>2K/3K = kata x2/x3</span>
            <span>Kantong: {view.bag_count}</span><span>Ubin lawan: {opp === 1 ? view.rack1_count : view.rack2_count}</span>
          </div>

          {/* Rak */}
          {view.status !== 'waiting' && (
            <div className="space-y-2">
              <div className="flex justify-center gap-1.5 sm:gap-2" role="group" aria-label="Rakmu">
                {rack.map((ch, i) => {
                  const used = usedIdx.has(i);
                  const picked = sel === i || exSel.includes(i);
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => onRack(i)}
                      disabled={!myTurn || busy}
                      aria-pressed={picked}
                      aria-label={`Ubin ${ch}`}
                      className={`relative w-10 h-12 sm:w-12 sm:h-14 rounded-xl border text-xl sm:text-2xl font-bold flex items-center justify-center p-0 ${
                        used ? 'opacity-30 border-dashed border-thread bg-surface-inset'
                          : picked ? 'bg-gold/30 border-wine-accent ring-2 ring-wine-accent -translate-y-1'
                          : 'bg-gold/20 border-gold/60'
                      } text-text-primary transition-transform`}
                    >
                      {ch}
                      <span className="absolute right-1 bottom-0.5 text-[8px] sm:text-[10px] font-mono text-text-secondary">{tilePoints(ch)}</span>
                    </button>
                  );
                })}
              </div>
              <div className="min-h-[2.5rem] text-center text-xs leading-relaxed">{exchangeMode ? <span className="text-text-secondary">Pilih ubin yang mau ditukar, lalu tekan Tukar.</span> : previewLine}</div>
            </div>
          )}

          <ErrorNote message={error} />

          {/* Aksi */}
          {view.status === 'active' && (
            <div className="flex flex-wrap gap-2 justify-center">
              {exchangeMode ? (
                <>
                  <button type="button" disabled={busy || exSel.length === 0} onClick={exchange}
                    className="btn-physical-primary px-4 py-2.5 rounded-xl text-xs font-bold font-heading inline-flex items-center gap-2 disabled:opacity-50">
                    <RefreshCw className="w-4 h-4" /> Tukar {exSel.length} ubin
                  </button>
                  <button type="button" onClick={() => { setExchangeMode(false); setExSel([]); }}
                    className="btn-physical-secondary px-4 py-2.5 rounded-xl text-xs font-bold">Batal</button>
                </>
              ) : (
                <>
                  <button type="button" disabled={!myTurn || busy || pending.length === 0 || (preview ? !preview.ok : true)} onClick={submit}
                    className="btn-physical-primary px-5 py-2.5 rounded-xl text-xs font-bold font-heading inline-flex items-center gap-2 disabled:opacity-50">
                    <Check className="w-4 h-4" /> Kirim kata
                  </button>
                  <button type="button" disabled={pending.length === 0 || busy} onClick={() => { setPending([]); setSel(null); }}
                    className="btn-physical-secondary px-3 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 disabled:opacity-50">
                    <Undo2 className="w-4 h-4" /> Tarik
                  </button>
                  <button type="button" disabled={!myTurn || busy || view.bag_count < 7} onClick={() => { setPending([]); setExchangeMode(true); }}
                    title={view.bag_count < 7 ? 'Kantong kurang dari 7 ubin' : undefined}
                    className="btn-physical-secondary px-3 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 disabled:opacity-50">
                    <RotateCcw className="w-4 h-4" /> Tukar
                  </button>
                  <button type="button" disabled={!myTurn || busy} onClick={pass}
                    className="btn-physical-secondary px-3 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 disabled:opacity-50">
                    <SkipForward className="w-4 h-4" /> Lewati
                  </button>
                </>
              )}
              <button type="button" disabled={busy} onClick={() => setConfirmResign(true)}
                className="btn-physical-secondary px-3 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 text-rose-400 disabled:opacity-50">
                <Flag className="w-4 h-4" /> Menyerah
              </button>
            </div>
          )}
          {view.status === 'waiting' && (
            <div className="flex justify-center">
              <button type="button" disabled={busy} onClick={() => setConfirmResign(true)}
                className="btn-physical-secondary px-3 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 text-rose-400">
                <Flag className="w-4 h-4" /> Batalkan undangan
              </button>
            </div>
          )}

          {/* Riwayat */}
          {moves.length > 0 && (
            <div className={`${STITCH_CARD} p-3 space-y-1.5`}>
              <div className="text-[10px] font-mono uppercase tracking-wider text-text-muted">Langkah terakhir</div>
              <ul className="space-y-1 text-xs text-text-secondary">
                {moves.slice(0, 8).map((m) => {
                  const who = m.player === 1 ? view.p1_name : view.p2_name || 'Lawan';
                  const what = m.kind === 'play' ? `${(m.words || []).map((w) => w.text).join('、')} +${m.score}`
                    : m.kind === 'pass' ? 'melewati giliran'
                    : m.kind === 'exchange' ? 'menukar ubin' : 'menyerah';
                  return <li key={m.move_no}><b className="text-text-primary">{who}</b> {what}</li>;
                })}
              </ul>
            </div>
          )}
        </div>
      </ScreenShell>

      {confirmResign && (
        <DialogShell
          z="z-[110]"
          titleId="scrabble-resign-title"
          title={view.status === 'waiting' ? 'Batalkan undangan?' : 'Menyerah?'}
          icon={Flag}
          onClose={() => setConfirmResign(false)}
        >
          <p className="text-sm text-text-secondary">
            {view.status === 'waiting' ? 'Undangan dan kodenya akan dihapus.' : 'Lawanmu akan dinyatakan menang.'}
          </p>
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={() => setConfirmResign(false)} className="btn-physical-secondary px-4 py-2.5 rounded-xl text-xs font-bold">Kembali</button>
            <button type="button" onClick={resign} className="btn-physical-primary px-4 py-2.5 rounded-xl text-xs font-bold">
              {view.status === 'waiting' ? 'Batalkan' : 'Menyerah'}
            </button>
          </div>
        </DialogShell>
      )}
    </>
  );
};
