// Scrabble Kana (かなスクラブル) multipemain: lobi (daftar permainan, buat, gabung dengan kode) + layar permainan.
import React, { useCallback, useEffect, useState } from 'react';
import { Grid3x3, LogIn, Plus, RefreshCw, Users } from 'lucide-react';
import { getSession } from '../../lib/supabase';
import {
  createScrabbleGame, getScrabbleGame, joinScrabbleGame, listMyScrabbleGames,
  type ScrabbleError, type ScrabbleGame, type ScrabbleView,
} from '../../lib/scrabble';
import { ErrorNote, InfoNote, INPUT, LABEL, ScreenShell, Spinner, STITCH_CARD } from '../classroom/ClassroomUi';
import { ScrabbleGameScreen } from './ScrabbleGameScreen';
import { ScrabbleMatchmaking } from './ScrabbleMatchmaking';

interface Props {
  onClose: () => void;
  playerName?: string;
  onOpenAuth?: () => void;
}

const NAME_KEY = 'sevnquest_scrabble_name';

function describe(g: ScrabbleGame, uid: string): { label: string; tone: string } {
  const seat = g.p1 === uid ? 1 : 2;
  if (g.status === 'waiting') return { label: `Menunggu lawan · kode ${g.join_code}`, tone: 'text-text-secondary' };
  if (g.status === 'finished') {
    const r = g.winner === 0 ? 'Seri' : g.winner === seat ? 'Menang' : 'Kalah';
    return { label: `Selesai · ${r}`, tone: g.winner === seat ? 'text-gold' : 'text-text-secondary' };
  }
  return g.turn === seat ? { label: 'Giliranmu', tone: 'text-gold' } : { label: 'Giliran lawan', tone: 'text-text-secondary' };
}

export const ScrabbleModal: React.FC<Props> = ({ onClose, playerName, onOpenAuth }) => {
  const [uid, setUid] = useState<string | null | undefined>(undefined); // undefined = memuat
  const [games, setGames] = useState<ScrabbleGame[] | null>(null);
  const [active, setActive] = useState<ScrabbleView | null>(null);
  const [name, setName] = useState(() => {
    try { return localStorage.getItem(NAME_KEY) || playerName || ''; } catch { return playerName || ''; }
  });
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getSession().then((s) => { if (alive) setUid(s?.user?.id ?? null); });
    return () => { alive = false; };
  }, []);

  const reload = useCallback(async () => {
    try {
      setGames(await listMyScrabbleGames());
    } catch (e) {
      setError((e as ScrabbleError).message);
      setGames([]);
    }
  }, []);

  useEffect(() => { if (uid) reload(); }, [uid, reload]);

  const cleanName = () => {
    const n = name.trim().slice(0, 30) || 'Pemain';
    try { localStorage.setItem(NAME_KEY, n); } catch { /* abaikan */ }
    return n;
  };

  const act = async (fn: () => Promise<ScrabbleView>) => {
    setBusy(true);
    setError(null);
    try {
      setActive(await fn());
    } catch (e) {
      setError((e as ScrabbleError).message);
    } finally {
      setBusy(false);
    }
  };

  const open = (id: string) => act(() => getScrabbleGame(id));

  if (active) {
    return (
      <ScrabbleGameScreen
        initial={active}
        onBack={() => { setActive(null); reload(); }}
        onClose={onClose}
      />
    );
  }

  return (
    <ScreenShell
      z="z-[100]"
      titleId="scrabble-lobby-title"
      title="かなスクラブル"
      subtitle="Scrabble kana untuk dua pemain · giliran bergantian"
      icon={Grid3x3}
      onClose={onClose}
    >
      <div className="space-y-4">
        {uid === undefined && <Spinner />}

        {uid === null && (
          <div className="space-y-3">
            <InfoNote>Bermain melawan pemain lain butuh akun, supaya giliran dan skormu tersimpan di server. Masuk dulu, lalu buka permainan ini lagi.</InfoNote>
            {onOpenAuth && (
              <button type="button" onClick={() => { onClose(); onOpenAuth(); }}
                className="btn-physical-primary px-5 py-2.5 rounded-xl text-xs font-bold font-heading inline-flex items-center gap-2">
                <LogIn className="w-4 h-4" /> Masuk
              </button>
            )}
          </div>
        )}

        {uid && (
          <>
            <div className="space-y-1.5">
              <label className={LABEL} htmlFor="scrabble-name">Namamu di permainan</label>
              <input id="scrabble-name" className={INPUT} value={name} maxLength={30} placeholder="Pemain"
                onChange={(e) => setName(e.target.value)} />
            </div>

            <ScrabbleMatchmaking getName={cleanName} disabled={busy} onMatched={setActive} />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className={`${STITCH_CARD} p-3 space-y-2`}>
                <div className={LABEL}>Permainan baru</div>
                <p className="text-xs text-text-secondary">Main dengan teman: kirim kodenya, atau ajak anggota di Grup Chat.</p>
                <button type="button" disabled={busy} onClick={() => act(() => createScrabbleGame(cleanName()))}
                  className="btn-physical-primary px-4 py-2.5 rounded-xl text-xs font-bold font-heading inline-flex items-center gap-2 disabled:opacity-50">
                  <Plus className="w-4 h-4" /> Buat permainan
                </button>
              </div>
              <div className={`${STITCH_CARD} p-3 space-y-2`}>
                <div className={LABEL}>Gabung dengan kode</div>
                <div className="flex gap-2">
                  <input className={`${INPUT} font-mono tracking-[0.25em] uppercase`} value={code} maxLength={6} placeholder="ABC234"
                    aria-label="Kode undangan" onChange={(e) => setCode(e.target.value.toUpperCase())} />
                  <button type="button" disabled={busy || code.trim().length !== 6}
                    onClick={() => act(() => joinScrabbleGame(code.trim(), cleanName()))}
                    className="btn-physical-primary px-4 rounded-xl text-xs font-bold inline-flex items-center gap-2 disabled:opacity-50 shrink-0">
                    <Users className="w-4 h-4" /> Gabung
                  </button>
                </div>
              </div>
            </div>

            <ErrorNote message={error} />

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className={LABEL}>Permainanmu</div>
                <button type="button" onClick={reload} aria-label="Muat ulang" title="Muat ulang"
                  className="btn-physical-secondary w-8 h-8 rounded-lg flex items-center justify-center p-0">
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
              {games === null && <Spinner />}
              {games && games.length === 0 && <InfoNote>Belum ada permainan. Buat satu atau gabung dengan kode dari temanmu.</InfoNote>}
              {games?.map((g) => {
                const d = describe(g, uid);
                const seat = g.p1 === uid ? 1 : 2;
                const oppName = (seat === 1 ? g.p2_name : g.p1_name) || '—';
                const mine = seat === 1 ? g.score1 : g.score2;
                const theirs = seat === 1 ? g.score2 : g.score1;
                return (
                  <button key={g.id} type="button" disabled={busy} onClick={() => open(g.id)}
                    className={`${STITCH_CARD} w-full text-left p-3 flex items-center justify-between gap-3 hover:border-border-primary disabled:opacity-60`}>
                    <div className="min-w-0">
                      <div className="text-sm font-bold font-heading text-text-primary truncate">vs {oppName}</div>
                      <div className={`text-xs ${d.tone}`}>{d.label}</div>
                    </div>
                    <div className="text-sm font-black font-mono text-gold shrink-0">{mine} : {theirs}</div>
                  </button>
                );
              })}
            </div>

            <InfoNote>
              <b className="text-text-primary">Aturan singkat.</b> Susun kata kana (hiragana) mendatar atau menurun, minimal 2 huruf, dan harus
              menyambung ke ubin yang sudah ada. Kata pertama melewati bintang di tengah. Kata dicek ke kamus bacaan kata SevnQuest
              (kanji tidak dipakai di papan). Pakai ke-7 ubin sekaligus untuk bonus 50. Permainan selesai saat ubin habis,
              empat giliran berturut-turut dilewati, atau seseorang menyerah.
            </InfoNote>
          </>
        )}
      </div>
    </ScreenShell>
  );
};
