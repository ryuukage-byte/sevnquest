// Cari lawan otomatis untuk Scrabble Kana. Server hanya memasangkan orang yang layar pencariannya masih terbuka.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Swords, X } from 'lucide-react';
import { cancelScrabbleMatch, findScrabbleMatch, type ScrabbleError, type ScrabbleView } from '../../lib/scrabble';
import { playSound } from '../../utils/audio';
import { ErrorNote, LABEL, STITCH_CARD } from '../classroom/ClassroomUi';

/** Harus jauh di bawah batas 20 detik di server (scrabble_find_match). */
const POLL_MS = 4000;
const LONG_WAIT_S = 30;

interface Props {
  getName: () => string;
  disabled?: boolean;
  onMatched: (game: ScrabbleView) => void;
}

export const ScrabbleMatchmaking: React.FC<Props> = ({ getName, disabled, onMatched }) => {
  const [searching, setSearching] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [canceling, setCanceling] = useState(false);
  const matched = useRef(onMatched);
  matched.current = onMatched;
  const name = useRef('');
  /** Server sudah diberi tahu lewat tombol Batal. */
  const canceled = useRef(false);

  const found = useCallback((game: ScrabbleView) => {
    setSearching(false);
    playSound('open_modal', true);
    matched.current(game);
  }, []);

  useEffect(() => {
    if (!searching) return;
    let alive = true;
    let done = false;
    let first = true;
    let busy = false;
    const began = Date.now();
    const poll = async () => {
      if (busy || done) return;
      busy = true;
      try {
        const res = await findScrabbleMatch(name.current, first);
        first = false;
        if (!('searching' in res)) {
          done = true;
          // Layar sudah ditutup: permainannya tetap ada di daftar "Permainanmu".
          if (alive) found(res);
        } else if (!alive) {
          void cancelScrabbleMatch().catch(() => {});
        }
      } catch (e) {
        const err = e as ScrabbleError;
        // Jaringan putus: coba lagi pada putaran berikutnya. Penolakan server: berhenti.
        if (alive && err.code !== 'network') { done = true; setError(err.message); setSearching(false); }
      } finally {
        busy = false;
      }
    };
    void poll();
    const timer = window.setInterval(poll, POLL_MS);
    const clock = window.setInterval(() => setSeconds(Math.floor((Date.now() - began) / 1000)), 1000);
    const onVisible = () => { if (document.visibilityState === 'visible') void poll(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      window.clearInterval(timer);
      window.clearInterval(clock);
      document.removeEventListener('visibilitychange', onVisible);
      if (!done && !canceled.current) void cancelScrabbleMatch().catch(() => {});
    };
  }, [searching, found]);

  const start = () => { canceled.current = false; name.current = getName(); setError(null); setSeconds(0); setSearching(true); };

  const cancel = async () => {
    setCanceling(true);
    try {
      const res = await cancelScrabbleMatch();
      canceled.current = true;
      if ('searching' in res) setSearching(false);
      else found(res); // keburu dapat lawan tepat saat dibatalkan
    } catch {
      setSearching(false);
    } finally {
      setCanceling(false);
    }
  };

  return (
    <div className={`${STITCH_CARD} p-3 space-y-2`}>
      <div className={LABEL}>Cari lawan</div>
      {searching ? (
        <>
          <p role="status" className="text-sm font-bold text-text-primary">
            Mencari lawan... <span className="font-mono text-gold" aria-hidden="true">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>
          </p>
          <p className="text-xs text-text-secondary">
            {seconds >= LONG_WAIT_S
              ? 'Belum ada yang mencari lawan sekarang. Kamu bisa terus menunggu, atau buat permainan lalu ajak orang di Grup Chat.'
              : 'Biarkan layar ini terbuka. Permainan langsung dimulai begitu ada lawan.'}
          </p>
          <button type="button" disabled={canceling} onClick={() => void cancel()}
            className="btn-physical-secondary px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 disabled:opacity-50">
            <X className="w-4 h-4" /> Batal
          </button>
        </>
      ) : (
        <>
          <p className="text-xs text-text-secondary">Dipasangkan dengan pemain lain yang juga sedang mencari lawan.</p>
          <button type="button" disabled={disabled} onClick={start}
            className="btn-physical-primary px-4 py-2.5 rounded-xl text-xs font-bold font-heading inline-flex items-center gap-2 disabled:opacity-50">
            <Swords className="w-4 h-4" /> Cari lawan
          </button>
        </>
      )}
      <ErrorNote message={error} />
    </div>
  );
};
