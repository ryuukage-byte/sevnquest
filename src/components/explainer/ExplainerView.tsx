// ==============================================================================
// SEVNEXPLAINER — TAMPILAN (Jilid VIII, 説)
// Mode hibrid: presentasi otomatis (play) dan jelajah (pause). Pengguna bisa menghentikan
// kapan saja, memilih unsur, memperbesar/menggeser kamera, dan meminta penjelasan lanjutan
// yang dibuka sebagai CABANG; penjelasan utama tidak pernah diubah dan bisa dilanjutkan.
// ==============================================================================

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CornerUpLeft, Pause, Play, RotateCcw, SkipBack, SkipForward, Telescope, Wand, ZoomIn, ZoomOut, Bot,
} from 'lucide-react';
import { evaluateFrame, getTimeline, locateFrame, type RenderObject } from '../../engine/explainer/evaluator';
import { FPS, type Explanation } from '../../engine/explainer/dsl';
import { comparablePartikel, MAX_SENTENCE_CHARS, planFollowUp, planGrammarExplanation } from '../../engine/explainer/planner';
import { ExplainerStage, type UserCamera } from './ExplainerStage';

const SAMPLES = ['私は昨日学校へ行きました。', '猫がご飯を食べています。', '毎日日本語を勉強しなければなりません。'];
const LEVELS = ['N5', 'N4', 'N3'] as const;
const SPEEDS = [0.75, 1, 1.5] as const;
const STORE_KEY = 'sevnexplainer.v1';

interface Branch { exp: Explanation; resumeFrame: number; selectedId: string | null }

function loadSaved(): { sentence: string; level: string } {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) { const p = JSON.parse(raw); if (typeof p.sentence === 'string' && typeof p.level === 'string') return p; }
  } catch { /* storage opsional */ }
  return { sentence: SAMPLES[0], level: 'N4' };
}

const btn = 'inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-border-subtle bg-surface-inset text-text-primary text-xs font-bold hover:border-gold transition-colors disabled:opacity-40 disabled:cursor-not-allowed';
const chip = (active: boolean) => `ui-chip px-3 py-1.5 text-xs font-bold ${active ? 'text-gold' : 'text-text-secondary'}`;

export const ExplainerView: React.FC<{ soundEnabled?: boolean }> = () => {
  const saved = useMemo(loadSaved, []);
  const [sentence, setSentence] = useState(saved.sentence);
  const [level, setLevel] = useState(saved.level);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const [main, setMain] = useState<Explanation | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const current = branches.length ? branches[branches.length - 1].exp : main;

  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [selected, setSelected] = useState<RenderObject | null>(null);
  const [question, setQuestion] = useState('');
  const [userCam, setUserCam] = useState<UserCamera | null>(null);

  const total = current ? getTimeline(current).total : 0;
  const state = useMemo(() => (current ? evaluateFrame(current, frame) : null), [current, frame]);

  // ------------------------------------------------ perencanaan
  const generate = useCallback((text: string) => {
    const r = planGrammarExplanation({ sentence: text, level });
    if (!r.ok || !r.explanation) { setError(r.error ?? 'Gagal membuat penjelasan.'); return; }
    setError(null); setNote(null);
    setMain(r.explanation); setBranches([]); setSelected(null); setUserCam(null);
    setFrame(0); setPlaying(true);
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ sentence: text, level })); } catch { /* opsional */ }
  }, [level]);

  // ------------------------------------------------ pemutar (waktu hanya menggerakkan indeks frame)
  const raf = useRef<number | null>(null);
  const last = useRef(0);
  const acc = useRef(0);
  useEffect(() => {
    if (!playing || !current) return;
    last.current = performance.now();
    acc.current = 0;
    const tick = (now: number) => {
      acc.current += ((now - last.current) / 1000) * FPS * speed;
      last.current = now;
      const step = Math.floor(acc.current);
      if (step > 0) {
        acc.current -= step;
        setFrame(f => {
          const nf = f + step;
          if (nf >= total - 1) { setPlaying(false); return total - 1; }
          return nf;
        });
      }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => { if (raf.current !== null) cancelAnimationFrame(raf.current); };
  }, [playing, current, speed, total]);

  const pause = () => setPlaying(false);
  const play = () => {
    if (!current) return;
    setUserCam(null); setSelected(null);
    if (frame >= total - 1) setFrame(0);
    setPlaying(true);
  };

  const jumpScene = (dir: -1 | 1) => {
    if (!current) return;
    const { offsets } = getTimeline(current);
    const { sceneIndex, localFrame } = locateFrame(current, frame);
    const target = dir === 1 ? Math.min(offsets.length - 1, sceneIndex + 1) : localFrame > 30 ? sceneIndex : Math.max(0, sceneIndex - 1);
    setFrame(offsets[target]);
    setUserCam(null);
  };

  // ------------------------------------------------ jelajah: kamera pengguna & pilih unsur
  const baseCam = (): UserCamera => userCam ?? (state ? { ...state.camera } : { x: 960, y: 540, zoom: 1 });
  const zoomBy = (k: number) => { pause(); const c = baseCam(); setUserCam({ ...c, zoom: Math.max(0.5, Math.min(4, c.zoom * k)) }); };

  const drag = useRef<{ px: number; py: number; cam: UserCamera; moved: boolean } | null>(null);
  const svgWidth = useRef(1);
  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (playing) return;
    svgWidth.current = e.currentTarget.getBoundingClientRect().width || 1;
    drag.current = { px: e.clientX, py: e.clientY, cam: baseCam(), moved: false };
  };
  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d || !current) return;
    const dx = e.clientX - d.px; const dy = e.clientY - d.py;
    if (!d.moved && Math.hypot(dx, dy) < 6) return;
    d.moved = true;
    const worldPerPx = current.stage.width / svgWidth.current / d.cam.zoom;
    setUserCam({ ...d.cam, x: d.cam.x - dx * worldPerPx, y: d.cam.y - dy * worldPerPx });
  };
  const onPointerUp = () => { const d = drag.current; drag.current = null; if (d?.moved) suppressClick.current = true; };
  const suppressClick = useRef(false);

  const onSelect = (o: RenderObject) => {
    if (suppressClick.current) { suppressClick.current = false; return; }
    pause(); // interupsi presentasi AI kapan saja
    setSelected(o); setNote(null);
  };

  // ------------------------------------------------ cabang penjelasan lanjutan
  const openBranch = (obj: RenderObject, q: string) => {
    if (!current) return;
    const r = planFollowUp(current, obj.id, q);
    if (!r.ok || !r.explanation) { setNote(r.error ?? 'Tidak bisa membuat penjelasan lanjutan.'); return; }
    setBranches(b => [...b, { exp: r.explanation!, resumeFrame: frame, selectedId: obj.id }]);
    setNote(r.note ?? null);
    setSelected(null); setUserCam(null); setQuestion('');
    setFrame(0); setPlaying(true);
  };
  const closeBranch = () => {
    const b = branches[branches.length - 1];
    if (!b) return;
    setBranches(bs => bs.slice(0, -1));
    setFrame(b.resumeFrame); setPlaying(false); setUserCam(null); setNote(null); setSelected(null);
  };

  const comparable = selected?.meta?.kind === 'particle' ? comparablePartikel(selected.meta.text) : [];
  const mode = playing ? 'Presentasi AI' : 'Jelajah';
  const sceneCount = current?.scenes.length ?? 0;

  return (
    <div className="w-full space-y-4">
      {/* Masukan */}
      <div className="panel panel-stitched relative overflow-hidden p-4 sm:p-5 rounded-3xl border border-border-subtle">
        <div className="skeuo-grain" />
        <div className="relative z-[2] space-y-3">
          <div>
            <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-text-muted">SevnExplainer · Jilid VIII</span>
            <h2 className="text-lg sm:text-xl font-bold text-text-primary font-heading">説 Bongkar kalimat secara visual</h2>
            <p className="text-xs sm:text-sm text-text-secondary">
              Tulis satu kalimat Jepang. Kalimat dipecah per unsur: kamera, kursor, sorotan, dan anotasi menjelaskan peran tiap bagian.
              Hentikan kapan saja untuk memilih unsur dan bertanya.
            </p>
          </div>
          <form className="flex flex-col sm:flex-row gap-2" onSubmit={e => { e.preventDefault(); generate(sentence); }}>
            <label className="sr-only" htmlFor="explainer-input">Kalimat Jepang</label>
            <input
              id="explainer-input" value={sentence} onChange={e => setSentence(e.target.value)} lang="ja"
              maxLength={MAX_SENTENCE_CHARS + 10} placeholder="例: 私は昨日学校へ行きました。"
              className="flex-1 min-h-[44px] px-3 rounded-xl bg-surface-inset border border-border-subtle text-text-primary font-jp text-base focus:outline-none focus:border-gold"
            />
            <select
              aria-label="Level JLPT" value={level} onChange={e => setLevel(e.target.value)}
              className="min-h-[44px] px-3 rounded-xl bg-surface-inset border border-border-subtle text-text-primary text-sm font-bold"
            >
              {LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
            </select>
            <button type="submit" className="btn-physical-primary min-h-[44px] px-5 rounded-xl text-sm font-bold font-heading inline-flex items-center justify-center gap-2">
              <Wand className="w-4 h-4" aria-hidden /> Jelaskan
            </button>
          </form>
          <div className="flex flex-wrap gap-2" aria-label="Contoh kalimat">
            {SAMPLES.map(s => (
              <button key={s} type="button" className="ui-chip px-3 py-1.5 text-xs font-jp text-text-secondary" onClick={() => { setSentence(s); generate(s); }}>{s}</button>
            ))}
          </div>
          {error && <p role="alert" className="text-xs font-bold text-rose-400">{error}</p>}
        </div>
      </div>

      {current && state && (
        <div className="panel panel-stitched relative overflow-hidden p-3 sm:p-4 rounded-3xl border border-border-subtle">
          <div className="skeuo-grain" />
          <div className="relative z-[2] space-y-3">
            {/* Status */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rpg-badge rpg-badge-status inline-flex items-center gap-1">
                {playing ? <Bot className="w-3.5 h-3.5" aria-hidden /> : <Telescope className="w-3.5 h-3.5" aria-hidden />} Mode: {mode}
              </span>
              <span className="text-text-secondary font-mono">Scene {state.sceneIndex + 1}/{sceneCount} · {state.sceneTitle}</span>
              {branches.length > 0 && (
                <button type="button" onClick={closeBranch} className={`${btn} ml-auto`}>
                  <CornerUpLeft className="w-4 h-4" aria-hidden /> Kembali ke penjelasan utama
                </button>
              )}
            </div>
            {branches.length > 0 && (
              <p className="text-[11px] text-text-muted font-mono">
                Riwayat: {main?.metadata.title} {branches.map(b => ` › ${b.exp.metadata.title}`).join('')}
              </p>
            )}

            {/* Panggung */}
            <div className="rounded-2xl overflow-hidden border border-border-subtle" style={{ background: current.stage.background }}>
              <ExplainerStage
                frame={state} stage={current.stage} interactive selectedId={selected?.id ?? null}
                userCamera={userCam} onSelect={onSelect}
                onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
              />
            </div>

            {/* Transport */}
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={btn} onClick={() => jumpScene(-1)} aria-label="Scene sebelumnya"><SkipBack className="w-4 h-4" aria-hidden /></button>
              {playing
                ? <button type="button" className={btn} onClick={pause}><Pause className="w-4 h-4" aria-hidden /> Jeda</button>
                : <button type="button" className={btn} onClick={play}><Play className="w-4 h-4" aria-hidden /> {frame >= total - 1 ? 'Ulangi' : 'Lanjut'}</button>}
              <button type="button" className={btn} onClick={() => jumpScene(1)} aria-label="Scene berikutnya"><SkipForward className="w-4 h-4" aria-hidden /></button>
              <input
                type="range" min={0} max={Math.max(0, total - 1)} value={frame} aria-label="Posisi pemutaran"
                onChange={e => { pause(); setFrame(Number(e.target.value)); setUserCam(null); }}
                className="flex-1 min-w-[120px] accent-[var(--gold,#e0b050)]"
              />
              <span className="text-[11px] font-mono text-text-secondary tabular-nums">{(frame / FPS).toFixed(1)}s / {(total / FPS).toFixed(1)}s</span>
              <div className="flex gap-1" role="group" aria-label="Kecepatan">
                {SPEEDS.map(s => <button key={s} type="button" className={chip(speed === s)} onClick={() => setSpeed(s)}>{s}x</button>)}
              </div>
            </div>

            {/* Kamera pengguna (jelajah) */}
            {!playing && (
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={btn} onClick={() => zoomBy(1.25)}><ZoomIn className="w-4 h-4" aria-hidden /> Perbesar</button>
                <button type="button" className={btn} onClick={() => zoomBy(0.8)}><ZoomOut className="w-4 h-4" aria-hidden /> Perkecil</button>
                <button type="button" className={btn} onClick={() => setUserCam(null)} disabled={!userCam}><RotateCcw className="w-4 h-4" aria-hidden /> Kamera otomatis</button>
                <span className="text-[11px] text-text-muted">Seret panggung untuk menggeser. Ketuk unsur untuk memilih.</span>
              </div>
            )}

            {/* Unsur terpilih */}
            {selected?.meta && (
              <div className="rounded-2xl bg-surface-inset border border-border-subtle p-3 space-y-2">
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="text-2xl font-jp font-bold text-text-primary">{selected.meta.text}</span>
                  {selected.meta.reading && <span className="text-sm font-jp text-text-secondary">{selected.meta.reading}</span>}
                  <span className="ui-chip px-2 py-0.5 text-[10px] font-bold text-text-secondary">{selected.meta.kind === 'particle' ? 'partikel' : selected.meta.kind === 'pred' ? 'predikat' : 'kata'}</span>
                </div>
                {selected.meta.meaning && <p className="text-sm text-text-secondary">Arti: {selected.meta.meaning}</p>}
                {selected.meta.role && <p className="text-sm text-text-secondary">Peran: {selected.meta.role}</p>}
                {selected.meta.form && <p className="text-sm text-text-secondary">Bentuk: {selected.meta.form}</p>}
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={btn} onClick={() => openBranch(selected, '')}>Jelaskan ulang</button>
                  {comparable.map(c => (
                    <button key={c} type="button" className={btn} onClick={() => openBranch(selected, `beda dengan ${c}`)}>
                      Bandingkan dengan {c}
                    </button>
                  ))}
                </div>
                <form className="flex gap-2" onSubmit={e => { e.preventDefault(); openBranch(selected, question); }}>
                  <label className="sr-only" htmlFor="explainer-q">Pertanyaan tentang unsur ini</label>
                  <input
                    id="explainer-q" value={question} onChange={e => setQuestion(e.target.value)} maxLength={120}
                    placeholder={`Tanya tentang 「${selected.meta.text}」, mis. "beda dengan が?"`}
                    className="flex-1 min-h-[40px] px-3 rounded-xl bg-surface-card border border-border-subtle text-text-primary text-sm focus:outline-none focus:border-gold"
                  />
                  <button type="submit" className={btn}>Tanya</button>
                </form>
              </div>
            )}
            {note && <p className="text-xs text-text-secondary">{note}</p>}
          </div>
        </div>
      )}
    </div>
  );
};

export default ExplainerView;
