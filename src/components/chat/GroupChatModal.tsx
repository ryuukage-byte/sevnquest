import React, { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, Gamepad2, Send, ShieldCheck, Users, X } from 'lucide-react';
import { ViewportPortal } from '../ui/ViewportPortal';
import { playSound } from '../../utils/audio';
import { lazyWithRetry as lazy } from '../../utils/lazyWithRetry';
import { createScrabbleGame, getScrabbleGame, joinScrabbleGame, type ScrabbleView } from '../../lib/scrabble';
import { getQuiz, joinQuiz, type QuizState } from '../../lib/kotobaQuiz';
import { DialogShell } from '../classroom/ClassroomUi';
import { OverlaySkeleton } from '../common/Skeleton';
import {
  blockChatAuthor, deleteChat, fetchChat, inviteToChat, muteChatUser, reportChat, sendChat, subscribeChat, unblockAllChat,
} from '../../lib/groupChat';
import {
  CHAT_MAX_LENGTH, dayKey, dayLabel, mergeLatest, prependOlder, timeLabel, type ChatFeed, type ChatInvite, type ChatMessage,
} from '../../lib/groupChatCore';
import { ChatMessageItem, type ChatAction } from './ChatMessageItem';
import { ChatAdminPanel } from './ChatAdminPanel';

const ScrabbleGameScreen = lazy(() => import('../arcade/ScrabbleGameScreen').then(m => ({ default: m.ScrabbleGameScreen })), { fullData: false });
const QuizModal = lazy(() => import('../arcade/quiz/QuizModal').then(m => ({ default: m.QuizModal })), { fullData: false });

/** Cadangan bila Realtime tidak tersedia. */
const POLL_MS = 15_000;
const GROUP_GAP_MS = 5 * 60_000;

interface Props {
  playerName: string;
  soundEnabled?: boolean;
  onClose: () => void;
}

export const GroupChatModal: React.FC<Props> = ({ playerName, soundEnabled = true, onClose }) => {
  const [feed, setFeed] = useState<ChatFeed>({ messages: [], hasMore: false });
  const [meta, setMeta] = useState<{ isAdmin: boolean; mutedUntil: string | null; blocked: number }>({ isAdmin: false, mutedUntil: null, blocked: 0 });
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [adminView, setAdminView] = useState(false);
  const [newBelow, setNewBelow] = useState(false);
  const [game, setGame] = useState<ScrabbleView | null>(null);
  /** 'lobby' = lobi Cerdas Cermat; QuizState = langsung masuk ruang dari kartu ajakan. */
  const [quiz, setQuiz] = useState<QuizState | 'lobby' | null>(null);
  const [pickGame, setPickGame] = useState(false);
  const [gameBusy, setGameBusy] = useState(false);

  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const atBottom = useRef(true);
  /** Tinggi isi sebelum pesan lama ditambahkan, supaya posisi baca tidak melompat. */
  const anchor = useRef<number | null>(null);
  const lastId = useRef(0);
  const running = useRef(false);
  const again = useRef(false);

  // Satu permintaan pada satu waktu; denyut yang datang di tengahnya memicu satu muat ulang lagi.
  const refresh = useCallback(async () => {
    if (running.current) { again.current = true; return; }
    running.current = true;
    try {
      do {
        again.current = false;
        const page = await fetchChat();
        setFeed(prev => mergeLatest(prev, page));
        setMeta({ isAdmin: page.isAdmin, mutedUntil: page.mutedUntil, blocked: page.blocked });
        setError(null);
      } while (again.current);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      running.current = false;
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const ifVisible = () => { if (document.visibilityState === 'visible') void refresh(); };
    const stop = subscribeChat(ifVisible);
    const timer = window.setInterval(ifVisible, POLL_MS);
    document.addEventListener('visibilitychange', ifVisible);
    return () => { stop(); window.clearInterval(timer); document.removeEventListener('visibilitychange', ifVisible); };
  }, [refresh]);

  const gameOpen = game !== null || quiz !== null || pickGame;
  useEffect(() => {
    if (gameOpen) return; // Escape tidak boleh menutup chat di belakang permainan
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.isComposing) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, gameOpen]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || adminView) return;
    const newest = feed.messages[feed.messages.length - 1]?.id ?? 0;
    if (anchor.current !== null) {
      el.scrollTop += el.scrollHeight - anchor.current;
      anchor.current = null;
    } else if (atBottom.current) {
      el.scrollTop = el.scrollHeight;
    } else if (newest > lastId.current) {
      setNewBelow(true);
    }
    lastId.current = newest;
  }, [feed, adminView]);

  const onScroll = () => {
    const el = scroller.current;
    if (!el || adminView) return;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (atBottom.current) setNewBelow(false);
  };

  const toBottom = () => {
    atBottom.current = true;
    setNewBelow(false);
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  };

  const loadOlder = async () => {
    const first = feed.messages[0];
    if (!first || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await fetchChat(first.id);
      anchor.current = scroller.current?.scrollHeight ?? null;
      setFeed(prev => prependOlder(prev, page));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoadingOlder(false);
    }
  };

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setNotice(null);
    try {
      await sendChat(body, playerName, replyTo?.id ?? null);
      playSound('click', soundEnabled);
      setText('');
      setReplyTo(null);
      atBottom.current = true;
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
      input.current?.focus();
    }
  };

  const act = useCallback(async (action: ChatAction, m: ChatMessage) => {
    setSelected(null);
    setNotice(null);
    if (action === 'reply') { setReplyTo(m); input.current?.focus(); return; }
    try {
      if (action === 'delete') await deleteChat(m.id);
      if (action === 'report') { await reportChat(m.id); setNotice('Laporan terkirim ke admin. Terima kasih.'); }
      if (action === 'hide') { await blockChatAuthor(m.id); setNotice(`Pesan dari ${m.name} disembunyikan untukmu.`); }
      if (action === 'mute' && m.authorId) { await muteChatUser(m.authorId, m.name, 24); setNotice(`${m.name} dibisukan 24 jam.`); }
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }, [refresh]);

  const play = useCallback(async (invite: ChatInvite) => {
    setGameBusy(true);
    setNotice(null);
    try {
      if (invite.kind === 'quiz') {
        if (invite.gameId) setQuiz(await getQuiz(invite.gameId));
        else if (invite.code) setQuiz(await joinQuiz(invite.code, playerName || 'Pemain'));
      } else if (invite.gameId) setGame(await getScrabbleGame(invite.gameId));
      else if (invite.code) setGame(await joinScrabbleGame(invite.code, playerName || 'Pemain'));
    } catch (e) {
      await refresh(); // kartu mungkin sudah diambil orang lain
      setError((e as Error).message);
    } finally {
      setGameBusy(false);
    }
  }, [playerName, refresh]);

  const invitePlay = async () => {
    setPickGame(false);
    setGameBusy(true);
    setNotice(null);
    try {
      // Pakai lagi ajakanku yang masih terbuka supaya permainan tidak menumpuk. Permainan yang belum pernah diajak ke
      // sini tidak dipakai: kodenya mungkin sudah dikirim ke teman tertentu.
      const mine = feed.messages.find(m => m.mine && m.invite?.kind === 'scrabble' && m.invite.status === 'waiting' && m.invite.gameId);
      const id = mine?.invite?.gameId ?? (await createScrabbleGame(playerName || 'Pemain')).id;
      await inviteToChat(id, playerName);
      atBottom.current = true;
      await refresh();
      setNotice('Ajakan terkirim. Kartunya berubah begitu ada yang bergabung.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setGameBusy(false);
    }
  };

  const closeGame = () => { setGame(null); setQuiz(null); void refresh(); };

  const unblock = async () => {
    try { await unblockAllChat(); setNotice(null); await refresh(); } catch (e) { setError((e as Error).message); }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    // Enter saat memilih kanji di IME Jepang tidak boleh mengirim; di layar sentuh Enter = baris baru.
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (window.matchMedia?.('(pointer: coarse)').matches) return;
    e.preventDefault();
    void send();
  };

  const { messages, hasMore } = feed;
  return (
    <ViewportPortal>
      <div className="fixed inset-0 z-[80] flex items-stretch sm:items-center justify-center sm:p-4 bg-black/80 overflow-y-auto overscroll-contain" onClick={onClose}>
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Grup Chat"
          onClick={e => e.stopPropagation()}
          className="relative w-full sm:max-w-2xl h-[100dvh] sm:h-[min(92dvh,760px)] bg-surface-card sm:rounded-3xl sm:border border-border-subtle overflow-hidden"
        >
          <div className="skeuo-grain" />
          <div className="relative z-[2] h-full flex flex-col">
            <header className="shrink-0 flex items-center gap-3 px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] border-b border-dashed border-thread">
              {adminView ? (
                <button type="button" onClick={() => setAdminView(false)} className="btn btn-pill text-xs" aria-label="Kembali ke chat"><ArrowLeft className="w-4 h-4" /></button>
              ) : (
                <span className="p-2 rounded-xl bg-surface-inset text-indigo border border-border-subtle shrink-0"><Users className="w-5 h-5" /></span>
              )}
              <div className="flex-1 min-w-0">
                <h2 className="text-base font-bold font-heading text-text-primary truncate">{adminView ? 'Moderasi Chat' : 'Grup Chat'}</h2>
                {!adminView && <p className="text-[11px] text-text-secondary truncate">Premium · direset tiap 00.00 WIB</p>}
              </div>
              {meta.isAdmin && !adminView && (
                <button type="button" onClick={() => setAdminView(true)} className="btn btn-pill text-xs" aria-label="Moderasi" title="Moderasi"><ShieldCheck className="w-4 h-4" /></button>
              )}
              <button type="button" onClick={onClose} className="btn btn-pill text-xs" aria-label="Tutup"><X className="w-4 h-4" /></button>
            </header>

            <div ref={scroller} onScroll={onScroll} className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-3">
              {adminView ? <ChatAdminPanel onChanged={() => void refresh()} /> : (
                <>
                  {hasMore && (
                    <div className="text-center">
                      <button type="button" onClick={() => void loadOlder()} disabled={loadingOlder} className="btn btn-pill text-xs">
                        {loadingOlder ? 'Memuat...' : 'Muat pesan lama'}
                      </button>
                    </div>
                  )}
                  {!loaded && <p role="status" className="text-xs text-text-muted text-center py-10">Memuat pesan...</p>}
                  {loaded && !error && messages.length === 0 && (
                    <p className="text-sm text-text-secondary text-center py-10">Belum ada pesan hari ini. Mulai obrolannya.</p>
                  )}
                  {messages.map((m, i) => {
                    const prev = messages[i - 1];
                    const newDay = !prev || dayKey(prev.createdAt) !== dayKey(m.createdAt);
                    const grouped = !newDay && prev.name === m.name && prev.mine === m.mine && prev.isAdmin === m.isAdmin
                      && Date.parse(m.createdAt) - Date.parse(prev.createdAt) < GROUP_GAP_MS;
                    return (
                      <React.Fragment key={m.id}>
                        {newDay && (
                          <div className="flex items-center gap-3 my-4 text-[10px] font-bold text-text-muted">
                            <span className="flex-1 border-t border-dashed border-thread" />{dayLabel(m.createdAt)}<span className="flex-1 border-t border-dashed border-thread" />
                          </div>
                        )}
                        <ChatMessageItem message={m} grouped={grouped} viewerIsAdmin={meta.isAdmin} selected={selected === m.id} onSelect={setSelected} onAction={act} onPlay={play} playBusy={gameBusy} />
                      </React.Fragment>
                    );
                  })}
                </>
              )}
            </div>

            {!adminView && (
              <footer className="relative shrink-0 px-4 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] border-t border-dashed border-thread space-y-2">
                {newBelow && (
                  <button type="button" onClick={toBottom} className="absolute -top-12 right-4 inline-flex items-center gap-1.5 min-h-9 px-3 rounded-full text-xs font-bold bg-surface-elevated text-text-primary border border-border-primary">
                    <ArrowDown className="w-3.5 h-3.5" /> Pesan baru
                  </button>
                )}
                {error && <p role="alert" className="text-xs text-wine-accent">{error}</p>}
                {notice && <p role="status" className="text-xs text-text-secondary">{notice}</p>}
                {meta.blocked > 0 && (
                  <p className="text-[11px] text-text-muted">
                    {meta.blocked} orang disembunyikan.{' '}
                    <button type="button" onClick={() => void unblock()} className="font-bold text-indigo underline">Tampilkan lagi semua</button>
                  </p>
                )}
                {meta.mutedUntil ? (
                  <p className="text-xs text-text-secondary py-2">Kamu dibisukan admin sampai {dayLabel(meta.mutedUntil)} {timeLabel(meta.mutedUntil)}. Kamu tetap bisa membaca.</p>
                ) : (
                  <>
                    {replyTo && (
                      <div className="flex items-center gap-2 pl-2 border-l-2 border-gold text-[11px] text-text-secondary">
                        <span className="flex-1 min-w-0"><b className="block truncate">Membalas {replyTo.mine ? 'pesanmu' : replyTo.name}</b><span className="block truncate">{replyTo.body}</span></span>
                        <button type="button" onClick={() => setReplyTo(null)} aria-label="Batal membalas" className="p-2"><X className="w-4 h-4" /></button>
                      </div>
                    )}
                    <div className="flex items-end gap-2">
                      <button type="button" onClick={() => setPickGame(true)} disabled={gameBusy} aria-label="Ajak main game" title="Ajak main game" className="btn-physical-secondary !px-3 min-h-11 rounded-2xl shrink-0 disabled:opacity-50">
                        <Gamepad2 className="w-5 h-5" />
                      </button>
                      <textarea
                        ref={input}
                        value={text}
                        onChange={e => setText(e.target.value)}
                        onKeyDown={onKeyDown}
                        maxLength={CHAT_MAX_LENGTH}
                        rows={Math.min(4, Math.max(1, text.split('\n').length, Math.ceil(text.length / 40)))}
                        aria-label="Tulis pesan"
                        placeholder="Tulis pesan..."
                        className="flex-1 min-w-0 resize-none bg-surface-inset border border-border-subtle focus:border-border-primary rounded-2xl px-3.5 py-2.5 text-base sm:text-sm text-text-primary outline-none"
                      />
                      <button type="button" onClick={() => void send()} disabled={!text.trim() || sending} aria-label="Kirim" className="btn-physical-primary !px-3.5 min-h-11 shrink-0 disabled:opacity-50">
                        <Send className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="flex justify-between gap-2 text-[10px] text-text-muted">
                      <span>Jaga sopan santun. Jangan bagikan data pribadi.</span>
                      {text.length > CHAT_MAX_LENGTH - 100 && <span>{text.length}/{CHAT_MAX_LENGTH}</span>}
                    </p>
                  </>
                )}
              </footer>
            )}
          </div>
        </div>
      </div>
      {/* Di luar latar chat: klik di permainan tidak boleh ikut menutup chat. */}
      {game && (
        <Suspense fallback={<OverlaySkeleton label="Scrabble Kana" />}>
          <ScrabbleGameScreen initial={game} onBack={closeGame} onClose={closeGame} />
        </Suspense>
      )}
      {quiz && (
        <Suspense fallback={<OverlaySkeleton label="Cerdas Cermat Kotoba" />}>
          <QuizModal onClose={closeGame} playerName={playerName} soundEnabled={soundEnabled} initial={quiz === 'lobby' ? undefined : quiz} />
        </Suspense>
      )}
      {pickGame && (
        <DialogShell z="z-[90]" titleId="chat-game-title" title="Ajak main apa?" icon={Gamepad2} onClose={() => setPickGame(false)}>
          <button type="button" onClick={() => { setPickGame(false); setQuiz('lobby'); }} className="btn-physical-primary w-full min-h-12 rounded-xl text-sm font-bold">Cerdas Cermat Kotoba (2-8 pemain)</button>
          <button type="button" onClick={() => void invitePlay()} className="btn-physical-secondary w-full min-h-12 rounded-xl text-sm font-bold">Scrabble Kana (2 pemain)</button>
          <p className="text-xs text-text-secondary">Cerdas Cermat: buat ruangnya dulu, lalu ketuk "Ajak di Grup Chat". Scrabble: ajakannya langsung terkirim.</p>
        </DialogShell>
      )}
    </ViewportPortal>
  );
};
