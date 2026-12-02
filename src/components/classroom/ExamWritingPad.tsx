// Papan tulis mode ujian untuk tugas kelas: tanpa contoh garis, tanpa animasi, tanpa petunjuk goresan.
// Memakai HanziWriter (kuis goresan) + pemuat data goresan & penanganan maru dari KanjiWritingCanvas.
import React, { useEffect, useRef, useState } from 'react';
import HanziWriter from 'hanzi-writer';
import { Loader2, RotateCcw, SkipForward } from 'lucide-react';
import { attachMaruHandler, fetchSingleCharStrokeData, getCachedStrokeData } from '../learning/KanjiWritingCanvas';

export interface ExamWriteResult {
  mistakes: number;
  completed: boolean;
  ms: number;
}

function isKanaChar(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return c >= 0x3040 && c <= 0x30ff;
}

export function ExamWritingPad({
  character,
  onDone,
}: {
  character: string;
  /** Dipanggil sekali: selesai (semua goresan benar) atau dilewati. */
  onDone: (r: ExamWriteResult) => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const writerRef = useRef<any>(null);
  const startedRef = useRef(Date.now());
  const mistakesRef = useRef(0);
  const doneRef = useRef(false);
  const [mistakes, setMistakes] = useState(0);
  const [strokesDone, setStrokesDone] = useState(0);
  const [totalStrokes, setTotalStrokes] = useState(0);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>(() => (getCachedStrokeData(character) ? 'ready' : 'loading'));
  const [size, setSize] = useState(280);
  const [light] = useState(() => typeof document !== 'undefined' && document.documentElement.classList.contains('theme-light'));

  useEffect(() => {
    const el = hostRef.current?.parentElement;
    if (!el) return;
    const fit = () => setSize(Math.max(200, Math.min(340, el.clientWidth - 8, Math.round(window.innerHeight * 0.48))));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  const finish = (completed: boolean) => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDone({ mistakes: mistakesRef.current, completed, ms: Date.now() - startedRef.current });
  };

  const startQuiz = () => {
    const w = writerRef.current;
    if (!w) return;
    const kana = isKanaChar(character);
    try {
      attachMaruHandler(w, character);
      w.quiz({
        leniency: kana ? 1.05 : 1.0,
        averageDistanceThreshold: kana ? 400 : 360,
        acceptBackwardsStrokes: kana,
        showHintAfterMisses: false,
        highlightOnComplete: false,
        onMistake: () => {
          mistakesRef.current += 1;
          setMistakes(mistakesRef.current);
        },
        onCorrectStroke: (d: { strokeNum?: number }) => setStrokesDone((d.strokeNum ?? 0) + 1),
        onComplete: () => window.setTimeout(() => finish(true), 450),
      });
    } catch {
      setState('error');
    }
  };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    host.innerHTML = '';
    doneRef.current = false;
    mistakesRef.current = 0;
    startedRef.current = Date.now();
    setMistakes(0);
    setStrokesDone(0);
    let cancelled = false;
    try {
      const writer = HanziWriter.create(host, character, {
        width: size,
        height: size,
        padding: 15,
        showOutline: false,
        showCharacter: false,
        strokeColor: light ? '#262420' : '#f8fafc',
        drawingColor: light ? '#262420' : '#f8fafc',
        highlightColor: '#e2555b',
        drawingWidth: 12,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        charDataLoader: (ch: string, ok: (d: any) => void, fail: (e?: any) => void) => {
          const cached = getCachedStrokeData(ch);
          if (cached) { ok(cached); return; }
          fetchSingleCharStrokeData(ch)
            .then(d => { if (!cancelled) ok(d); })
            .catch(e => { if (!cancelled) { setState('error'); fail(e); } });
        },
      });
      writerRef.current = writer;
      writer.getCharacterData().then((cd: { strokes?: unknown[] }) => {
        if (cancelled) return;
        setTotalStrokes(cd?.strokes?.length ?? 0);
        setState('ready');
        startQuiz();
      }).catch(() => { if (!cancelled) setState('error'); });
    } catch {
      setState('error');
    }
    return () => {
      cancelled = true;
      try { writerRef.current?.cancelQuiz?.(); } catch { /* abaikan */ }
      writerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [character, size, light]);

  const restart = () => {
    // Mulai ulang karakter ini: kesalahan yang sudah terjadi tetap dihitung (tidak bisa "menghapus" salah).
    try {
      writerRef.current?.cancelQuiz?.();
      writerRef.current?.hideCharacter?.();
    } catch { /* abaikan */ }
    setStrokesDone(0);
    startQuiz();
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-[11px] text-text-secondary">
        <span>Goresan {Math.min(strokesDone, totalStrokes || strokesDone)}/{totalStrokes || '?'}</span>
        <span className={mistakes > 0 ? 'text-rose-400 font-bold' : ''}>Salah: {mistakes}</span>
      </div>
      <div className="relative mx-auto rounded-2xl bg-surface-inset border border-dashed border-thread overflow-hidden touch-none select-none"
        style={{ width: size, height: size }}>
        {/* garis bantu kotak (bukan contoh huruf) */}
        <svg className="absolute inset-0 pointer-events-none opacity-40" width={size} height={size} aria-hidden="true">
          <line x1={size / 2} y1={0} x2={size / 2} y2={size} stroke="var(--thread)" strokeDasharray="6 6" />
          <line x1={0} y1={size / 2} x2={size} y2={size / 2} stroke="var(--thread)" strokeDasharray="6 6" />
        </svg>
        <div ref={hostRef} className="relative" aria-label="Area menulis" />
        {state === 'loading' && (
          <div className="absolute inset-0 flex items-center justify-center text-text-secondary text-xs gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Memuat goresan…
          </div>
        )}
        {state === 'error' && (
          <div className="absolute inset-0 flex items-center justify-center p-4 text-center text-xs text-rose-400">
            Data goresan tidak bisa dimuat. Periksa koneksi, atau lewati karakter ini.
          </div>
        )}
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={restart} disabled={state !== 'ready'}
          className="btn-physical-secondary flex-1 rounded-xl py-2.5 text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50">
          <RotateCcw className="w-3.5 h-3.5" /> Ulangi
        </button>
        <button type="button" onClick={() => finish(false)}
          className="btn-physical-secondary flex-1 rounded-xl py-2.5 text-xs font-bold flex items-center justify-center gap-1.5">
          <SkipForward className="w-3.5 h-3.5" /> Lewati (nilai 0)
        </button>
      </div>
    </div>
  );
}
