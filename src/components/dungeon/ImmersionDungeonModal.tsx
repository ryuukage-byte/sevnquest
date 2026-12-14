import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { X, Headphones, Music, Clapperboard, ChevronRight, ChevronLeft, Play, Bot } from 'lucide-react';
import { parseYouTubeId } from '../../utils/youtube';
import { playSound } from '../../utils/audio';
import { ImmersionStage, type SentenceRecallHooks } from './ImmersionStage';
import { ImmersionTemplatePanel } from './ImmersionTemplatePanel';
import type { ImmersionTemplate } from '../../engine/textStudy/immersionTemplate';
import type { CaptionState, LyricLine, SubDungeon } from './immersionTypes';
import { authHeaders } from '../../lib/billing';
import { LyricsSourcePanel, type LyricsMeta } from './LyricsSourcePanel';
import {
  LyricsFetchError, cachedTranslations, fetchLyrics, loadOffset, saveOffset, translateLyrics,
  type LyricsCandidate, type LyricsResult,
} from '../../lib/lyricsClient';

interface Props {
  onClose: () => void;
  soundEnabled?: boolean;
  /** Langsung buka Ruang Video dengan video ini (mis. dari Library Choukai). */
  initialVideoId?: string;
  /** Transkrip tersimpan untuk video itu: dipakai langsung, tanpa mengambil subtitle dari YouTube. */
  initialTemplate?: ImmersionTemplate;
  /** Aktifkan "Simpan kalimat ke Recall" (hanya selama transkrip tersimpan yang dipakai). */
  sentenceRecall?: SentenceRecallHooks;
  /** Video ini belum punya transkrip tersimpan: jangan ambil subtitle dari YouTube, tampilkan "segera hadir". */
  transcriptComingSoon?: boolean;
}

const SUB_DUNGEONS: { id: SubDungeon; title: string; icon: React.ComponentType<{ className?: string }>; description: string; placeholder: string }[] = [
  {
    id: 'music',
    title: 'Ruang Musik',
    icon: Music,
    description: 'Dengarkan lagu Jepang, ikuti liriknya baris demi baris.',
    placeholder: 'Tempel link lagu YouTube…',
  },
  {
    id: 'video',
    title: 'Ruang Video',
    icon: Clapperboard,
    description: 'Tonton video Jepang apa pun, bedah subtitle-nya jadi bahan belajar.',
    placeholder: 'Tempel link video YouTube…',
  },
];

const CAPTION_ERRORS: Record<string, string> = {
  no_captions: 'Video ini tidak punya subtitle.',
  no_japanese: 'Video ini tidak punya subtitle bahasa Jepang.',
  unavailable: 'Video tidak tersedia atau dibatasi (usia/login), jadi subtitle tidak bisa diambil.',
  blocked: 'YouTube menolak permintaan dari server. Coba lagi nanti.',
  login_required: 'Sesi login habis. Silakan masuk lagi.',
  tier_required: 'Imersi YouTube tersedia di paket Full atau Lifetime.',
  entitlement_unavailable: 'Status paket belum bisa dicek. Coba lagi sebentar lagi.',
};

const AUTO_TR_KEY = 'sevnquest.immersion.autoTranslate.v1';

type CaptionBody = { kind: 'manual' | 'auto'; lines: LyricLine[] };

async function fetchCaptions(videoId: string, signal: AbortSignal): Promise<CaptionBody> {
  const res = await fetch(`/api/captions?v=${videoId}`, { signal, headers: await authHeaders() });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(CAPTION_ERRORS[body?.error] ?? 'Subtitle gagal diambil.');
  return body as CaptionBody;
}

const toMeta = (r: LyricsResult): LyricsMeta => ({ id: r.id, track: r.track, artist: r.artist, query: r.query, candidates: r.candidates });

export const ImmersionDungeonModal: React.FC<Props> = ({ onClose, soundEnabled = true, initialVideoId, initialTemplate, sentenceRecall, transcriptComingSoon }) => {
  const [sub, setSub] = useState<SubDungeon | null>(initialVideoId ? 'video' : null);
  const [input, setInput] = useState(initialVideoId ? `https://youtu.be/${initialVideoId}` : '');
  const [videoId, setVideoId] = useState<string | null>(initialVideoId ?? null);
  const [error, setError] = useState(false);
  const [captions, setCaptions] = useState<CaptionState>({ status: 'idle' });
  // Subtitle YouTube yang terambil (dipakai prompt AI) dan template JSON yang dimuat pengguna.
  const [fetched, setFetched] = useState<LyricLine[] | null>(null);
  const [template, setTemplate] = useState<ImmersionTemplate | null>(initialTemplate ?? null);
  const [showAi, setShowAi] = useState(false);
  // Ruang Musik: lirik LRCLIB, geser waktu, dan terjemahan otomatis.
  const [lyricsMeta, setLyricsMeta] = useState<LyricsMeta | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [lyricsBusy, setLyricsBusy] = useState(false);
  const [offsetMs, setOffsetMs] = useState(0);
  const [autoTranslate, setAutoTranslate] = useState(() => {
    try {
      return localStorage.getItem(AUTO_TR_KEY) !== 'off';
    } catch {
      return true;
    }
  });
  const [translations, setTranslations] = useState<(string | null)[] | null>(null);
  const [trStatus, setTrStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [trError, setTrError] = useState('');

  const click = () => playSound('click', soundEnabled);
  const current = SUB_DUNGEONS.find(s => s.id === sub);

  const isMusic = sub === 'music';

  useEffect(() => {
    setLyricsMeta(null);
    setSearchQuery('');
    setOffsetMs(videoId ? loadOffset(videoId) : 0);
    if (!videoId) {
      setCaptions({ status: 'idle' });
      setFetched(null);
      return;
    }
    if (template && template.videoId === videoId) {
      setCaptions({ status: 'ready', lines: template.lines, kind: 'template' });
      return;
    }
    setFetched(null);
    if (transcriptComingSoon && videoId === initialVideoId) {
      setCaptions({ status: 'error', message: 'Transkrip video ini segera hadir. Untuk sekarang, tonton dan latih pendengaranmu dulu tanpa teks.' });
      return;
    }
    const ctrl = new AbortController();
    setCaptions({ status: 'loading' });
    // Urutan sumber. Ruang Musik: subtitle manual YouTube > lirik LRCLIB > subtitle otomatis
    // (subtitle otomatis untuk lagu sering salah dengar). Ruang Video: subtitle YouTube saja.
    (async () => {
      let cap: CaptionBody | null = null;
      let capError: unknown = null;
      try {
        cap = await fetchCaptions(videoId, ctrl.signal);
      } catch (err) {
        capError = err;
      }
      if (ctrl.signal.aborted) return;
      if (cap && (cap.kind === 'manual' || !isMusic)) {
        setFetched(cap.lines);
        setCaptions({ status: 'ready', lines: cap.lines, kind: cap.kind });
        return;
      }
      if (isMusic) {
        try {
          const lr = await fetchLyrics({ v: videoId }, ctrl.signal);
          if (ctrl.signal.aborted) return;
          setLyricsMeta(toMeta(lr));
          setSearchQuery(lr.query);
          setFetched(lr.lines);
          setCaptions({ status: 'ready', lines: lr.lines, kind: 'lrclib' });
          return;
        } catch (err) {
          if (ctrl.signal.aborted) return;
          if (err instanceof LyricsFetchError) setSearchQuery(err.query);
          if (!cap) {
            setCaptions({ status: 'error', message: err instanceof Error ? err.message : 'Lirik gagal diambil.' });
            return;
          }
        }
      }
      if (cap) {
        setFetched(cap.lines);
        setCaptions({ status: 'ready', lines: cap.lines, kind: cap.kind });
        return;
      }
      setCaptions({ status: 'error', message: capError instanceof Error && capError.message ? capError.message : 'Subtitle gagal diambil.' });
    })();
    return () => ctrl.abort();
  }, [videoId, template, transcriptComingSoon, initialVideoId, isMusic]);

  /** Ganti lirik dengan hasil pencarian / pilihan versi lain dari LRCLIB. */
  const loadLyrics = async (params: { q?: string; id?: number }) => {
    setLyricsBusy(true);
    try {
      const lr = await fetchLyrics(params);
      setLyricsMeta(prev => {
        const next = toMeta(lr);
        // memilih versi lain: pertahankan daftar kandidat dari pencarian sebelumnya
        if (params.id && prev) {
          const others = prev.candidates.filter(c => c.id !== lr.id);
          next.candidates = prev.id !== lr.id ? [...others, { id: prev.id, track: prev.track, artist: prev.artist, durationSec: 0 }] : others;
        }
        if (!next.query && prev) next.query = prev.query;
        return next;
      });
      setFetched(lr.lines);
      setCaptions({ status: 'ready', lines: lr.lines, kind: 'lrclib' });
    } catch (err) {
      setCaptions({ status: 'error', message: err instanceof Error ? err.message : 'Lirik gagal diambil.' });
    } finally {
      setLyricsBusy(false);
    }
  };

  const changeOffset = (ms: number) => {
    const clamped = Math.max(-60_000, Math.min(60_000, ms));
    setOffsetMs(clamped);
    if (videoId) saveOffset(videoId, clamped);
  };

  const changeAutoTranslate = (on: boolean) => {
    setAutoTranslate(on);
    try {
      localStorage.setItem(AUTO_TR_KEY, on ? 'on' : 'off');
    } catch { /* diblokir: berlaku selama sesi */ }
  };

  // Terjemahan otomatis untuk lirik tanpa terjemahan (bukan template JSON, yang sudah membawanya).
  const readyLines = captions.status === 'ready' && captions.kind !== 'template' ? captions.lines : null;
  useEffect(() => {
    setTranslations(null);
    setTrStatus('idle');
    if (!isMusic || !autoTranslate || !readyLines || readyLines.length === 0) return;
    const texts = readyLines.map(l => l.text);
    const cached = cachedTranslations(texts);
    setTranslations(cached);
    if (cached.every((t, i) => t || !texts[i].trim())) {
      setTrStatus('done');
      return;
    }
    const ctrl = new AbortController();
    setTrStatus('loading');
    translateLyrics(texts, ctrl.signal)
      .then(tr => {
        if (ctrl.signal.aborted) return;
        setTranslations(tr);
        setTrStatus('done');
      })
      .catch(err => {
        if (ctrl.signal.aborted) return;
        setTrStatus('error');
        setTrError(err instanceof Error ? err.message : 'Terjemahan otomatis gagal.');
      });
    return () => ctrl.abort();
  }, [readyLines, autoTranslate, isMusic]);

  const stageCaptions = useMemo<CaptionState>(() => {
    if (captions.status !== 'ready' || !translations) return captions;
    return { ...captions, lines: captions.lines.map((l, i) => (l.translation || !translations[i] ? l : { ...l, translation: translations[i]! })) };
  }, [captions, translations]);

  const backToChoice = () => {
    click();
    setSub(null);
    setInput('');
    setVideoId(null);
    setTemplate(null);
    setShowAi(false);
    setError(false);
  };

  const handleLoad = () => {
    click();
    const id = parseYouTubeId(input);
    setTemplate(null); // tekan Putar = kembali memakai subtitle YouTube
    setVideoId(id);
    setError(!id);
  };

  const loadTemplate = (t: ImmersionTemplate) => {
    setInput(`https://youtu.be/${t.videoId}`);
    setError(false);
    setTemplate(t);
    setVideoId(t.videoId);
  };

  return createPortal(
    <motion.div
      className="fixed inset-0 z-[80] flex items-center justify-center p-2 sm:p-4 bg-black/85"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <div
        className={`panel panel-stitched relative w-full ${videoId ? 'max-w-6xl' : 'max-w-3xl'} max-h-[94vh] flex flex-col border border-border-subtle rounded-3xl shadow-2xl overflow-hidden bg-surface-card animate-scale-up`}
      >
        <div className="flex items-center justify-between gap-3 p-4 border-b border-border-subtle shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gold/15 text-gold border border-border-subtle flex items-center justify-center shrink-0">
              <Headphones className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h3 className="font-heading font-black text-text-primary truncate">Dungeon Imersi{current ? ` · ${current.title}` : ''}</h3>
                <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-gold/20 text-gold border border-border-subtle uppercase tracking-wider">
                  Dalam pengembangan
                </span>
              </div>
              <p className="text-[11px] text-text-secondary truncate">Belajar dari konten Jepang yang kamu suka.</p>
            </div>
          </div>
          <button type="button" aria-label="Tutup" onClick={() => { click(); onClose(); }} className="btn-physical-secondary w-9 h-9 rounded-xl flex items-center justify-center shrink-0 cursor-pointer p-0">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {!current && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {SUB_DUNGEONS.map(s => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => { click(); setSub(s.id); }}
                  className="panel panel-stitched p-5 rounded-3xl border border-border-subtle bg-surface-card hover:bg-surface-elevated transition-all cursor-pointer text-left space-y-3 group"
                >
                  <div className="w-11 h-11 rounded-2xl bg-surface-inset border border-border-subtle flex items-center justify-center text-text-primary group-hover:text-gold transition-colors shadow-inner">
                    <s.icon className="w-5 h-5" />
                  </div>
                  <h4 className="text-base font-bold text-text-primary font-heading group-hover:text-gold transition-colors">{s.title}</h4>
                  <p className="text-xs sm:text-sm text-text-secondary leading-relaxed font-body">{s.description}</p>
                  <span className="flex items-center gap-1 text-xs font-bold text-indigo font-heading">
                    Masuk <ChevronRight className="w-4 h-4" />
                  </span>
                </button>
              ))}
            </div>
          )}

          {current && (
            <div className="space-y-4">
              <div className="space-y-3">
                {!videoId && (
                  <button type="button" onClick={backToChoice} className="flex items-center gap-1 text-xs font-bold text-text-secondary hover:text-text-primary cursor-pointer">
                    <ChevronLeft className="w-4 h-4" /> Pilih ruang lain
                  </button>
                )}

                {!videoId && <p className="text-sm text-text-secondary">{current.description}</p>}

                {/* Setelah video dimuat semua kendali muat di satu baris, agar video dan lirik dapat ruang. */}
                <div className="flex gap-2">
                  {videoId && (
                    <button type="button" onClick={backToChoice} aria-label="Pilih ruang lain" title="Pilih ruang lain"
                      className="btn-physical-secondary w-11 shrink-0 rounded-2xl flex items-center justify-center cursor-pointer p-0">
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  )}
                  <input
                    type="text"
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter' && input.trim()) handleLoad(); }}
                    placeholder={current.placeholder}
                    className={`flex-1 min-w-0 px-4 ${videoId ? 'py-2.5' : 'py-3'} bg-surface-inset border border-border-subtle rounded-2xl text-sm font-body text-text-primary placeholder:text-text-muted focus:outline-hidden focus:border-border-primary shadow-inner`}
                  />
                  <button
                    type="button"
                    disabled={!input.trim()}
                    onClick={handleLoad}
                    className={`btn-physical-primary shrink-0 flex items-center gap-2 ${videoId ? 'px-3 sm:px-5' : 'px-5'} py-2.5 rounded-2xl font-heading font-black text-sm select-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed`}
                  >
                    <Play className="w-4 h-4 text-gold" />
                    <span className={videoId ? 'hidden sm:inline' : ''}>Putar</span>
                  </button>
                  {videoId && (
                    <button
                      type="button"
                      onClick={() => setShowAi(v => !v)}
                      aria-label="Prompt AI & JSON"
                      title="Prompt AI & JSON"
                      className={`ui-chip shrink-0 px-3 text-xs font-heading font-bold cursor-pointer flex items-center gap-1.5 ${showAi ? 'is-active' : ''}`}
                    >
                      <Bot className="w-4 h-4" /><span className="hidden sm:inline">Prompt AI &amp; JSON</span>
                    </button>
                  )}
                </div>

                {error && <p className="text-xs text-crimson font-medium">Link YouTube tidak dikenali. Coba salin ulang dari tombol Bagikan.</p>}

                {!videoId && (
                  <button
                    type="button"
                    onClick={() => setShowAi(v => !v)}
                    className={`ui-chip px-3 py-1.5 text-xs font-heading font-bold cursor-pointer flex items-center gap-1.5 ${showAi ? 'is-active' : ''}`}
                  >
                    <Bot className="w-3.5 h-3.5" /> Prompt AI &amp; JSON
                  </button>
                )}
                {showAi && <ImmersionTemplatePanel videoId={videoId} fetchedLines={fetched} onLoad={loadTemplate} />}
              </div>

              {videoId && isMusic && captions.status !== 'loading' && (!template || template.videoId !== videoId) && (
                <LyricsSourcePanel
                  meta={captions.status === 'ready' && captions.kind === 'lrclib' ? lyricsMeta : null}
                  initialQuery={searchQuery}
                  busy={lyricsBusy}
                  offsetMs={offsetMs}
                  onOffset={changeOffset}
                  onSearch={q => loadLyrics({ q })}
                  onPick={(c: LyricsCandidate) => loadLyrics({ id: c.id, q: lyricsMeta?.query })}
                  autoTranslate={autoTranslate}
                  onAutoTranslate={changeAutoTranslate}
                  translateStatus={trStatus}
                  translateError={trError}
                />
              )}

              {videoId && <ImmersionStage videoId={videoId} captions={stageCaptions} offsetMs={offsetMs}
                sentenceRecall={sentenceRecall && initialTemplate && template === initialTemplate && videoId === initialTemplate.videoId ? sentenceRecall : undefined} />}

              <p className="text-[11px] text-text-muted leading-relaxed">
                Pemutar memakai embed resmi YouTube. Subtitle diambil dari YouTube, lirik lagu dari LRCLIB; keduanya hanya ditampilkan untukmu, tidak disimpan di server.
              </p>
            </div>
          )}
        </div>
      </div>
    </motion.div>,
    document.body
  );
};
