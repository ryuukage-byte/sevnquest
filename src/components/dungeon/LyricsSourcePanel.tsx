import React, { useEffect, useState } from 'react';
import { Search, Minus, Plus, Timer, Languages, ChevronDown } from 'lucide-react';
import type { LyricsCandidate } from '../../lib/lyricsClient';
import { formatMs } from '../../utils/youtube';

export interface LyricsMeta {
  id: number;
  track: string;
  artist: string;
  query: string;
  candidates: LyricsCandidate[];
}

interface Props {
  /** Lagu LRCLIB yang sedang dipakai; null bila lirik dari subtitle YouTube atau belum ketemu. */
  meta: LyricsMeta | null;
  /** Teks awal kotak cari (judul video yang sudah dibersihkan). */
  initialQuery: string;
  busy: boolean;
  offsetMs: number;
  onOffset: (ms: number) => void;
  onSearch: (query: string) => void;
  onPick: (candidate: LyricsCandidate) => void;
  autoTranslate: boolean;
  onAutoTranslate: (on: boolean) => void;
  translateStatus: 'idle' | 'loading' | 'done' | 'error';
  translateError?: string;
}

const STEPS = [-2000, -500, 500, 2000];

/** Sumber lirik Ruang Musik: cari lagu di LRCLIB, pilih versi lain, geser waktu, terjemahan otomatis. */
export const LyricsSourcePanel: React.FC<Props> = ({
  meta, initialQuery, busy, offsetMs, onOffset, onSearch, onPick, autoTranslate, onAutoTranslate, translateStatus, translateError,
}) => {
  const [query, setQuery] = useState(initialQuery);
  useEffect(() => setQuery(initialQuery), [initialQuery]);
  // Begitu lirik ketemu panel dilipat jadi satu baris, supaya video dan lirik tetap muat di layar.
  const [open, setOpen] = useState(!meta);
  const metaId = meta?.id ?? null;
  useEffect(() => setOpen(metaId === null), [metaId]);

  const submit = () => {
    if (query.trim() && !busy) onSearch(query.trim());
  };
  const sign = offsetMs > 0 ? '+' : offsetMs < 0 ? '−' : '';
  const chip = (on: boolean) => `ui-chip px-3 py-1.5 text-xs font-heading font-bold cursor-pointer ${on ? 'is-active' : ''}`;

  return (
    <div className="relative overflow-hidden panel panel-stitched rounded-2xl border border-border-subtle bg-surface-card p-3 sm:p-4">
      <div className="skeuo-grain" />
      <div className="relative z-[2] space-y-3">
        {meta && (
          <div className="flex items-center gap-2 text-xs min-w-0">
            <span className="rpg-badge shrink-0">LRCLIB</span>
            <span className="min-w-0 truncate">
              <span className="font-heading font-bold text-text-primary">{meta.track}</span>
              <span className="text-text-secondary"> · {meta.artist}</span>
            </span>
            {!open && (
              <span className="ml-auto flex items-center gap-1 shrink-0">
                <button type="button" onClick={() => onOffset(offsetMs - 500)} className="ui-chip w-7 h-7 p-0 flex items-center justify-center cursor-pointer" aria-label="Lirik lebih awal 0,5 detik">
                  <Minus className="w-3 h-3" />
                </button>
                <span className="font-mono text-[11px] text-text-primary min-w-10 text-center" title="Waktu lirik">{sign}{(Math.abs(offsetMs) / 1000).toFixed(1)}s</span>
                <button type="button" onClick={() => onOffset(offsetMs + 500)} className="ui-chip w-7 h-7 p-0 flex items-center justify-center cursor-pointer" aria-label="Lirik lebih lambat 0,5 detik">
                  <Plus className="w-3 h-3" />
                </button>
              </span>
            )}
            <button
              type="button"
              onClick={() => setOpen(v => !v)}
              aria-expanded={open}
              className={`ui-chip px-2.5 py-1 text-[11px] font-heading font-bold cursor-pointer flex items-center gap-1 shrink-0 ${open ? 'is-active ml-auto' : ''}`}
            >
              Atur <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
          </div>
        )}
        {(open || !meta) && (<>

        <div className="flex gap-2">
          <input
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') submit(); }}
            placeholder="Judul lagu dan nama artis, mis. 夜に駆ける YOASOBI"
            className="flex-1 min-w-0 px-3 py-2 bg-surface-inset border border-border-subtle rounded-xl text-sm font-body text-text-primary placeholder:text-text-muted focus:outline-hidden focus:border-border-primary shadow-inner"
          />
          <button
            type="button"
            onClick={submit}
            disabled={!query.trim() || busy}
            className="btn-physical-secondary shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-heading font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Search className="w-3.5 h-3.5" /> {busy ? 'Mencari…' : 'Cari lirik'}
          </button>
        </div>

        {meta && meta.candidates.length > 0 && (
          <label className="flex items-center gap-2 text-xs text-text-secondary">
            <span className="shrink-0">Versi lain:</span>
            <select
              value=""
              disabled={busy}
              onChange={e => {
                const c = meta.candidates.find(x => String(x.id) === e.target.value);
                if (c) onPick(c);
              }}
              className="flex-1 min-w-0 px-2 py-1.5 bg-surface-inset border border-border-subtle rounded-lg text-xs text-text-primary cursor-pointer"
            >
              <option value="">Pilih bila liriknya salah lagu…</option>
              {meta.candidates.map(c => (
                <option key={c.id} value={c.id}>
                  {c.track} · {c.artist}{c.durationSec ? ` · ${formatMs(c.durationSec * 1000)}` : ''}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-dashed border-border-subtle">
          <span className="flex items-center gap-1 text-xs font-heading font-bold text-text-secondary">
            <Timer className="w-3.5 h-3.5" /> Waktu lirik
          </span>
          {STEPS.map(step => (
            <button key={step} type="button" onClick={() => onOffset(offsetMs + step)} className={chip(false)} aria-label={`Geser ${step} ms`}>
              {step < 0 ? <Minus className="w-3 h-3 inline" /> : <Plus className="w-3 h-3 inline" />}
              {Math.abs(step) / 1000}s
            </button>
          ))}
          <span className="font-mono text-xs text-text-primary min-w-14 text-center">{sign}{(Math.abs(offsetMs) / 1000).toFixed(1)}s</span>
          {offsetMs !== 0 && (
            <button type="button" onClick={() => onOffset(0)} className={chip(false)}>Reset</button>
          )}
        </div>
        <p className="text-[11px] text-text-muted">Lirik muncul terlalu cepat? Tekan +. Terlambat? Tekan −. Disimpan per video.</p>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => onAutoTranslate(!autoTranslate)} className={chip(autoTranslate)}>
            <Languages className="w-3.5 h-3.5 inline mr-1" />Terjemahan otomatis
          </button>
          {autoTranslate && translateStatus === 'loading' && <span className="text-[11px] text-text-muted">Menerjemahkan…</span>}
          {autoTranslate && translateStatus === 'error' && <span className="text-[11px] text-crimson">{translateError}</span>}
        </div>
        {autoTranslate && (
          <p className="text-[11px] text-text-muted">Terjemahan mesin (Google Translate), bisa kurang pas untuk lirik puitis. Untuk terjemahan yang lebih rapi, pakai Prompt AI &amp; JSON.</p>
        )}
        </>)}
      </div>
    </div>
  );
};
