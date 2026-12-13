// ==============================================================================
// PAPAN ISI RUMPANG — seret & lepas (drag and drop) yang nyaman di mouse maupun layar sentuh.
//  - Seret kata dari bank ke rumpang, antar-rumpang (menukar), atau kembali ke bank.
//  - Ketuk kata di bank = masuk ke rumpang kosong pertama; ketuk kata di rumpang = kembali ke bank.
//  - Memakai Pointer Events (bukan HTML5 DnD) supaya jalan di ponsel; kata "hantu" mengikuti jari.
//  - Layar menggulir sendiri saat kata diseret ke tepi atas/bawah area gulir (bacaan panjang).
//  - Keyboard: Enter/Spasi pada kata = ketuk.
// ==============================================================================

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Hand, Check, X } from 'lucide-react';
import { RubyText } from '../learning/RubyText';
import { ViewportPortal } from '../ui/ViewportPortal';
import { autoPlace, clearBlank, placeWord, remainingWords } from '../../engine/cloze/board';
import type { ClozeExercise, ClozeGrade, ClozePlacements } from '../../engine/cloze/types';

interface ClozeBoardProps {
  exercise: ClozeExercise;
  placements: ClozePlacements;
  onChange: (next: ClozePlacements) => void;
  /** Setelah dijawab: papan dikunci dan hasil per rumpang ditampilkan. */
  grade?: ClozeGrade | null;
  /** Bunyi klik/taruh (opsional). */
  onTick?: () => void;
  /** Tampilkan furigana di atas kanji (teks, kata di bank, dan kata yang diseret). */
  furigana?: boolean;
}

const KANJI_NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];

interface DragView {
  wordId: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const DRAG_THRESHOLD = 6;
const EDGE = 56;
const SCROLL_SPEED = 14;
const SNAP_RADIUS = 18;

function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let n = el?.parentElement ?? null; n; n = n.parentElement) {
    const oy = getComputedStyle(n).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight) return n;
  }
  return null;
}

export const ClozeBoard: React.FC<ClozeBoardProps> = ({ exercise, placements, onChange, grade, onTick, furigana = false }) => {
  const locked = !!grade;
  const rootRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<DragView | null>(null);
  const [overBlank, setOverBlank] = useState<number | null>(null);
  const [overBank, setOverBank] = useState(false);

  // Nilai terbaru untuk handler window (tanpa memasang ulang listener tiap render).
  const live = useRef({ placements, onChange, onTick, locked });
  live.current = { placements, onChange, onTick, locked };
  const cleanupRef = useRef<(() => void) | null>(null);
  useEffect(() => () => cleanupRef.current?.(), []);

  const wordText = useMemo(() => new Map(exercise.bank.map(w => [w.id, w.text])), [exercise.bank]);
  const bankWords = remainingWords(exercise, placements);

  const hitTest = useCallback((x: number, y: number): { blank: number | null; bank: boolean } => {
    const root = rootRef.current;
    if (!root) return { blank: null, bank: false };
    let best: { i: number; d: number } | null = null;
    root.querySelectorAll<HTMLElement>('[data-blank-index]').forEach(el => {
      const r = el.getBoundingClientRect();
      const dx = Math.max(r.left - x, 0, x - r.right);
      const dy = Math.max(r.top - y, 0, y - r.bottom);
      const d = Math.hypot(dx, dy);
      if (d <= SNAP_RADIUS && (!best || d < best.d)) best = { i: Number(el.dataset.blankIndex), d };
    });
    if (best) return { blank: (best as { i: number }).i, bank: false };
    const bankEl = root.querySelector<HTMLElement>('[data-bank-zone]');
    if (bankEl) {
      const r = bankEl.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return { blank: null, bank: true };
    }
    return { blank: null, bank: false };
  }, []);

  const tap = useCallback((wordId: string) => {
    const { placements: p, onChange: change, onTick: tick } = live.current;
    tick?.();
    const at = p.indexOf(wordId);
    change(at >= 0 ? clearBlank(p, at) : autoPlace(p, wordId));
  }, []);

  const startPress = useCallback((e: React.PointerEvent<HTMLElement>, wordId: string) => {
    if (live.current.locked) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    cleanupRef.current?.();

    const rect = e.currentTarget.getBoundingClientRect();
    const grabDx = e.clientX - rect.left;
    const grabDy = e.clientY - rect.top;
    const press = { id: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false, lx: e.clientX, ly: e.clientY };
    const scroller = scrollParent(rootRef.current);
    let speed = 0;
    let raf = 0;

    const refreshHover = () => {
      const h = hitTest(press.lx, press.ly);
      setOverBlank(h.blank);
      setOverBank(h.bank);
    };
    const loop = () => {
      if (!scroller || speed === 0) { raf = 0; return; }
      scroller.scrollTop += speed;
      refreshHover();
      raf = requestAnimationFrame(loop);
    };
    const setScrollSpeed = (y: number) => {
      if (!scroller) return;
      const r = scroller.getBoundingClientRect();
      // Bank menempel di dasar area gulir: zona gulir-bawah berakhir di tepi atas bank (di atas bank tidak menggulir).
      const bankTop = rootRef.current?.querySelector<HTMLElement>('[data-bank-zone]')?.getBoundingClientRect().top ?? r.bottom;
      const bottom = Math.min(r.bottom, bankTop);
      const next = y < r.top + EDGE ? -SCROLL_SPEED : y > bottom - EDGE && y < bottom ? SCROLL_SPEED : 0;
      speed = next;
      if (next !== 0 && !raf) raf = requestAnimationFrame(loop);
    };

    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      if (raf) cancelAnimationFrame(raf);
      speed = 0;
      cleanupRef.current = null;
    };
    const reset = () => { setDrag(null); setOverBlank(null); setOverBank(false); };

    function move(ev: PointerEvent) {
      if (ev.pointerId !== press.id) return;
      press.lx = ev.clientX; press.ly = ev.clientY;
      if (!press.moved && Math.hypot(ev.clientX - press.sx, ev.clientY - press.sy) < DRAG_THRESHOLD) return;
      press.moved = true;
      ev.preventDefault();
      setDrag({ wordId, x: ev.clientX - grabDx, y: ev.clientY - grabDy, w: rect.width, h: rect.height });
      refreshHover();
      setScrollSpeed(ev.clientY);
    }
    function up(ev: PointerEvent) {
      if (ev.pointerId !== press.id) return;
      stop();
      if (!press.moved) { reset(); tap(wordId); return; }
      const { placements: p, onChange: change, onTick: tick } = live.current;
      const h = hitTest(ev.clientX, ev.clientY);
      reset();
      if (h.blank !== null) {
        const next = placeWord(p, wordId, h.blank);
        if (next !== p) { tick?.(); change(next); }
      } else if (h.bank) {
        const at = p.indexOf(wordId);
        if (at >= 0) { tick?.(); change(clearBlank(p, at)); }
      }
    }
    function cancel(ev: PointerEvent) {
      if (ev.pointerId !== press.id) return;
      stop();
      reset();
    }

    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    cleanupRef.current = () => { stop(); reset(); };
  }, [hitTest, tap]);

  const onKey = (e: React.KeyboardEvent, wordId: string) => {
    if (live.current.locked) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(wordId); }
  };

  const word = (text: string) => <RubyText text={text} showFurigana={furigana} />;

  const renderChip = (wordId: string, extra: string) => (
    <button
      type="button"
      key={wordId}
      data-word-id={wordId}
      lang="ja"
      disabled={locked}
      onPointerDown={e => startPress(e, wordId)}
      onKeyDown={e => onKey(e, wordId)}
      onClick={e => e.preventDefault()}
      className={`cloze-tile font-jp text-[1.1rem] sm:text-xl leading-tight select-none whitespace-nowrap ${extra} ${drag?.wordId === wordId ? 'opacity-30' : ''} ${locked ? '' : 'cursor-grab active:cursor-grabbing'}`}
      style={{ touchAction: 'none' }}
    >
      <span className="relative z-[1]">{word(wordText.get(wordId) ?? '')}</span>
    </button>
  );

  const blankWord = (i: number) => placements[i];

  return (
    <div ref={rootRef} className="space-y-4">
      {/* KALIMAT / BACAAN — kertas washi berjahit sashiko */}
      <div className="cloze-paper">
        <div className="skeuo-grain" />
        <div className="relative z-[2] px-4 py-5 sm:px-7 sm:py-6">
          <p
            lang="ja"
            className="font-jp text-[1.15rem] sm:text-[1.3rem] text-text-primary break-words whitespace-pre-wrap"
            style={{ lineHeight: furigana ? 3.1 : 2.7 }}
          >
            {exercise.segments.map((seg, idx) => {
              if (seg.blank === undefined) {
                return <React.Fragment key={idx}>{furigana ? <RubyText text={seg.text} showFurigana /> : seg.text}</React.Fragment>;
              }
              const i = seg.blank;
              const wid = blankWord(i);
              const verdict = grade?.perBlank[i] ?? null;
              const isOver = overBlank === i && !!drag;
              return (
                <span key={idx} className="inline-flex flex-col items-center align-middle mx-1 relative">
                  <span
                    data-blank-index={i}
                    aria-label={`Rumpang ${i + 1}`}
                    className={`cloze-slot ${wid ? 'is-filled' : ''} ${isOver ? 'is-over' : ''}`}
                  >
                    {wid
                      ? renderChip(wid, `${verdict === true ? 'is-ok' : verdict === false ? 'is-bad' : ''} ${isOver ? 'is-lifted' : ''}`)
                      : <span className="cloze-slot-no" lang="ja">{KANJI_NUM[i] ?? i + 1}</span>}
                  </span>
                  {verdict !== null && (
                    <span className={`cloze-stamp ${verdict ? 'is-ok' : 'is-bad'}`} aria-hidden>
                      {verdict ? <Check className="w-3 h-3" strokeWidth={3} /> : <X className="w-3 h-3" strokeWidth={3} />}
                    </span>
                  )}
                  {verdict === false && (
                    <span lang="ja" className="font-jp text-xs leading-none mt-1 text-state-success font-bold">{word(exercise.answers[i])}</span>
                  )}
                </span>
              );
            })}
          </p>
        </div>
      </div>

      {/* BANK KATA — nampan cekung, menempel di dasar area gulir supaya selalu terlihat */}
      <div className="sticky bottom-0 z-[5] -mx-4 sm:-mx-6 px-4 sm:px-6 pt-2 pb-3 bg-surface-card border-t border-border-subtle">
        <div data-bank-zone className={`cloze-tray ${overBank && drag ? 'is-over' : ''}`}>
          <div className="skeuo-grain" />
          <div className="relative z-[2] p-3 sm:p-4 max-h-[34dvh] overflow-y-auto overscroll-contain">
            <div className="flex items-center gap-1.5 mb-2.5 text-[10px] font-mono font-bold uppercase tracking-wider text-text-muted">
              <Hand className="w-3.5 h-3.5" />
              <span>{locked ? 'Kata tersedia' : 'Seret kata ke rumpang · atau ketuk'}</span>
            </div>
            <div className="flex flex-wrap gap-2.5 min-h-[2.9rem] items-center">
              {bankWords.map(w => renderChip(w.id, ''))}
              {bankWords.length === 0 && (
                <span className="text-xs text-text-muted">Semua kata sudah terpakai. Seret kata kembali ke sini untuk melepasnya.</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* KATA "HANTU" YANG MENGIKUTI JARI */}
      {drag && (
        <ViewportPortal lockScroll={false}>
          <div
            aria-hidden
            className="cloze-tile is-lifted font-jp text-[1.1rem] sm:text-xl leading-tight select-none whitespace-nowrap fixed z-[9990] pointer-events-none"
            style={{ left: drag.x, top: drag.y, minWidth: drag.w, minHeight: drag.h }}
            lang="ja"
          >
            <span className="relative z-[1]">{word(wordText.get(drag.wordId) ?? '')}</span>
          </div>
        </ViewportPortal>
      )}
    </div>
  );
};
