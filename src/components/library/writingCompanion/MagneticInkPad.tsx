// Prototipe "Tinta Magnet" untuk Writing Companion.
// Pengguna menulis dengan jari/stylus/mouse; goresannya dihaluskan dan ditarik sebagian ke rel (median
// goresan rujukan). Tulisan asli tetap terlihat sebagai tulisan pengguna — bukan diganti huruf template.
// Logika murni ada di engine/writingCompanion/magneticInk.ts.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Eye, EyeOff, Magnet, Route, Undo2 } from 'lucide-react';
import {
  VIEW_SIZE, magnetize, matchAll, medianToView, toSmoothPath, smooth, type InkStroke, type Pt,
} from '../../../engine/writingCompanion/magneticInk';
import { playSound } from '../../../utils/audio';

interface StrokeData {
  strokes: string[];
  medians: number[][][];
}

interface Props {
  char: string;
  /** Data goresan rujukan; null = mode bebas (hanya penghalusan getaran, tanpa rel). */
  data: StrokeData | null;
  soundEnabled?: boolean;
}

const STROKE_WIDTH = 40;

type Verdict = 'ok' | 'order' | 'reversed' | 'off' | 'free';

function verdictOf(s: InkStroke, hasRef: boolean): Verdict {
  if (!hasRef) return 'free';
  if (s.match.ref < 0) return 'off';
  if (s.match.reversed) return 'reversed';
  if (s.match.ref !== s.order) return 'order';
  return 'ok';
}

const VERDICT_STYLE: Record<Verdict, string> = {
  ok: 'border-state-success/60 text-state-success',
  order: 'border-gold/60 text-gold',
  reversed: 'border-indigo/60 text-indigo',
  off: 'border-wine-accent/60 text-wine-accent',
  free: 'border-border-subtle text-text-muted',
};

const VERDICT_LABEL: Record<Verdict, string> = {
  ok: 'pas',
  order: 'urutan beda',
  reversed: 'arah terbalik',
  off: 'di luar rel',
  free: 'bebas',
};

export const MagneticInkPad: React.FC<Props> = ({ char, data, soundEnabled = true }) => {
  const [strokes, setStrokes] = useState<Pt[][]>([]);
  const [live, setLive] = useState<Pt[] | null>(null);
  const [strength, setStrength] = useState(35);
  const [showRaw, setShowRaw] = useState(false);
  const [showRail, setShowRail] = useState(true);
  const svgRef = useRef<SVGSVGElement>(null);
  const drawing = useRef<{ id: number; pts: Pt[] } | null>(null);
  const click = () => playSound('click', soundEnabled);

  // Huruf berganti → kertas bersih.
  useEffect(() => { setStrokes([]); setLive(null); drawing.current = null; }, [char]);

  const refs = useMemo(() => (data ? data.medians.map(medianToView) : []), [data]);
  const hasRef = refs.length > 0;
  const total = data?.strokes.length ?? 0;
  const matched = useMemo(() => matchAll(strokes, refs), [strokes, refs]);
  const inked = useMemo(
    () => matched.map(s => magnetize(s.raw, s.match.ref >= 0 ? refs[s.match.ref] : null, strength / 100, s.match.reversed)),
    [matched, refs, strength],
  );

  const toView = (e: React.PointerEvent | PointerEvent): Pt => {
    const r = svgRef.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * VIEW_SIZE, ((e.clientY - r.top) / r.height) * VIEW_SIZE];
  };

  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (drawing.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = toView(e);
    drawing.current = { id: e.pointerId, pts: [p] };
    setLive([p]);
  };

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drawing.current;
    if (!d || d.id !== e.pointerId) return;
    const events = typeof e.nativeEvent.getCoalescedEvents === 'function' ? e.nativeEvent.getCoalescedEvents() : [];
    for (const ev of events.length ? events : [e.nativeEvent]) d.pts.push(toView(ev));
    setLive(d.pts.slice());
  };

  const onUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drawing.current;
    if (!d || d.id !== e.pointerId) return;
    drawing.current = null;
    setLive(null);
    if (d.pts.length >= 2) setStrokes(prev => [...prev, d.pts]);
  };

  const undo = () => { click(); setStrokes(prev => prev.slice(0, -1)); };
  const clear = () => { click(); setStrokes([]); };

  const verdicts = matched.map(s => verdictOf(s, hasRef));
  const btn = 'btn-physical-secondary px-2.5 py-1.5 text-[11px] inline-flex items-center gap-1 disabled:opacity-50';

  return (
    <section className="relative overflow-hidden rounded-2xl bg-surface-card border border-border-subtle">
      <div className="skeuo-grain" />
      <div className="relative z-[2] p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-[10px] font-mono font-bold uppercase tracking-wider text-gold-soft inline-flex items-center gap-1.5">
            <Magnet className="w-3.5 h-3.5" /> Tinta magnet — coba tulis
          </h4>
          <span className="rpg-badge-status text-[10px]">Prototipe</span>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 items-start">
          <div className="relative shrink-0 w-full max-w-[280px] aspect-square mx-auto sm:mx-0 rounded-2xl bg-surface-inset border-2 border-dashed border-thread overflow-hidden">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}
              className="absolute inset-0 w-full h-full cursor-crosshair select-none"
              style={{ touchAction: 'none' }}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              role="img"
              aria-label={`Kertas latihan menulis ${char}`}
            >
              <line x1="512" y1="0" x2="512" y2="1024" className="stroke-border-subtle" strokeWidth="5" strokeDasharray="22 22" />
              <line x1="0" y1="512" x2="1024" y2="512" className="stroke-border-subtle" strokeWidth="5" strokeDasharray="22 22" />

              {showRail && data && (
                <g transform="translate(0, 900) scale(1, -1)" className="pointer-events-none">
                  {data.strokes.map((d, i) => <path key={i} d={d} className="fill-text-muted opacity-[0.12]" />)}
                </g>
              )}

              {showRaw && strokes.map((s, i) => (
                <path key={`raw-${i}`} d={toSmoothPath(s)} fill="none" className="stroke-wine-accent opacity-60" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
              ))}

              {inked.map((pts, i) => (
                <path key={`ink-${i}`} d={toSmoothPath(pts)} fill="none" className="stroke-text-primary" strokeWidth={STROKE_WIDTH} strokeLinecap="round" strokeLinejoin="round" />
              ))}

              {live && (
                <path d={toSmoothPath(smooth(live, 1))} fill="none" className="stroke-text-primary opacity-80" strokeWidth={STROKE_WIDTH} strokeLinecap="round" strokeLinejoin="round" />
              )}
            </svg>
            {strokes.length === 0 && !live && (
              <p className="absolute inset-x-0 bottom-2 text-center text-[10.5px] text-text-muted pointer-events-none">
                Tulis <span className="font-jp text-text-secondary">{char}</span> di sini
              </p>
            )}
          </div>

          <div className="flex-1 min-w-0 w-full space-y-2.5">
            <label className="block space-y-1">
              <span className="flex items-center justify-between text-[11px] text-text-secondary">
                <span className="font-bold">Kekuatan magnet</span>
                <span className="font-mono text-text-primary">{strength}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={strength}
                onChange={e => setStrength(Number(e.target.value))}
                className="w-full accent-[var(--color-gold,#d4a017)]"
                aria-label="Kekuatan magnet"
              />
              <span className="flex justify-between text-[10px] text-text-muted">
                <span>Tulisan asli</span><span>Menempel rel</span>
              </span>
            </label>

            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={undo} disabled={!strokes.length} className={btn}>
                <Undo2 className="w-3.5 h-3.5" /> Urungkan
              </button>
              <button type="button" onClick={clear} disabled={!strokes.length} className={btn}>
                <Eraser className="w-3.5 h-3.5" /> Hapus
              </button>
              <button type="button" onClick={() => { click(); setShowRaw(v => !v); }} aria-pressed={showRaw} className={`ui-chip px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 ${showRaw ? 'is-active' : ''}`}>
                {showRaw ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />} Garis asli
              </button>
              {data && (
                <button type="button" onClick={() => { click(); setShowRail(v => !v); }} aria-pressed={showRail} className={`ui-chip px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 ${showRail ? 'is-active' : ''}`}>
                  <Route className="w-3.5 h-3.5" /> Bayangan huruf
                </button>
              )}
            </div>

            <div className="space-y-1">
              <p className="text-[11px] text-text-secondary">
                {hasRef ? `${strokes.length}/${total} goresan` : 'Mode bebas — data goresan tidak tersedia, hanya getaran yang dihaluskan.'}
              </p>
              {verdicts.length > 0 && (
                <div className="flex flex-wrap gap-1" aria-label="Hasil tiap goresan">
                  {verdicts.map((v, i) => (
                    <span key={i} className={`px-1.5 py-0.5 rounded-md border border-dashed text-[10px] font-bold ${VERDICT_STYLE[v]}`}>
                      {i + 1} · {VERDICT_LABEL[v]}
                    </span>
                  ))}
                </div>
              )}
              <p className="text-[10px] text-text-muted leading-snug">
                Getaran dihaluskan dan goresan ditarik pelan ke rel, tapi gaya tulisanmu tetap. Goresan yang terlalu jauh dari rel tidak ditarik.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
