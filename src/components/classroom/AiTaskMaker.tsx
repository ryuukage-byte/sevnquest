// AI task maker: topik -> daftar kotoba/kanji untuk tugas, memakai pembuat deck otomatis yang sama dengan Buku Saku
// (pencarian universal + perluasan kata kunci AI bila tersedia). Dibuka dari editor tugas (z-[100]) di z-[110].
import React, { useState } from 'react';
import { Bot, Loader2, X } from 'lucide-react';
import { type ContentType, CLASSROOM_LIMITS } from '../../lib/classroomCore';
import { buildDeckFromTopic, getTheme } from '../../engine/deck/deckBuilder';
import { requestTopicPlan } from '../../utils/deckAiClient';
import { DECK_THEMES } from '../../data/deckThemes';
import { type PickItem, picksFromIds } from '../../engine/classroom/itemSource';
import { DialogShell, ErrorNote, INPUT, InfoNote, LABEL, PrimaryButton, SecondaryButton } from './ClassroomUi';

const LEVELS = ['ALL', 'N5', 'N4', 'N3', 'N2', 'N1'] as const;
const COUNTS = [5, 10, 15, 20, 30] as const;

export interface AiTaskResult {
  items: PickItem[];
  /** Saran judul tugas dari topik. */
  title: string;
}

export function AiTaskMaker({ content, defaultLevel, existingCount, onApply, onClose }: {
  content: ContentType;
  defaultLevel: string | null;
  existingCount: number;
  onApply: (result: AiTaskResult, mode: 'replace' | 'append') => void;
  onClose: () => void;
}) {
  const [topic, setTopic] = useState('');
  const [themeId, setThemeId] = useState<string | undefined>();
  const [level, setLevel] = useState<string>(defaultLevel && (LEVELS as readonly string[]).includes(defaultLevel) ? defaultLevel : 'ALL');
  const [count, setCount] = useState<number>(10);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<(AiTaskResult & { aiUsed: boolean; shortfall: boolean }) | null>(null);

  const build = async () => {
    const text = topic.trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    const theme = getTheme(themeId);
    // Tema siap pakai tidak perlu AI; topik bebas diperluas AI bila tersedia, kalau tidak dicocokkan lokal.
    const plan = theme ? null : await requestTopicPlan(text);
    const built = buildDeckFromTopic({
      topic: text,
      themeId: theme?.id,
      focus: content === 'kotoba' ? 'kotoba' : 'kanji',
      levels: [level],
      count,
      extraKeywords: plan?.keywords,
    });
    const items = picksFromIds(content, built.items.map(i => i.entityId)).slice(0, CLASSROOM_LIMITS.maxItems);
    setBusy(false);
    if (items.length === 0) { setResult(null); setError('Tidak ada materi yang cocok. Coba topik lain atau level "Semua".'); return; }
    const name = theme?.title || plan?.title || text;
    setResult({
      items,
      title: `${content === 'kotoba' ? 'Kotoba' : 'Kanji'} ${name}`.slice(0, CLASSROOM_LIMITS.maxTitleLength),
      aiUsed: Boolean(plan),
      shortfall: built.shortfall || items.length < count,
    });
  };

  const room = CLASSROOM_LIMITS.maxItems - existingCount;

  return (
    <DialogShell title="AI Task Maker" subtitle="Pilih kotoba otomatis dari topik" icon={Bot}
      onClose={onClose} titleId="classroom-ai-title" z="z-[110]" wide>
      <label className="block space-y-1.5">
        <span className={LABEL}>Topik</span>
        <input value={topic} maxLength={80} autoFocus
          onChange={e => { setTopic(e.target.value); setThemeId(undefined); }}
          onKeyDown={e => { if (e.key === 'Enter') void build(); }}
          placeholder="mis. makanan, keluarga, rumah sakit, Bab 5 Minna…" className={INPUT} aria-label="Topik tugas" />
      </label>
      <div className="flex flex-wrap gap-1.5">
        {DECK_THEMES.map(t => (
          <button key={t.id} type="button" onClick={() => { setThemeId(themeId === t.id ? undefined : t.id); setTopic(themeId === t.id ? '' : t.title); }}
            className={`ui-chip px-3 py-1 rounded-full text-xs font-bold ${themeId === t.id ? 'is-active' : ''}`}>{t.label}</button>
        ))}
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <span className={LABEL}>Level</span>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Level">
            {LEVELS.map(l => (
              <button key={l} type="button" role="radio" aria-checked={level === l} onClick={() => setLevel(l)}
                className={`ui-chip px-2.5 py-1 rounded-full text-xs font-bold ${level === l ? 'is-active' : ''}`}>{l === 'ALL' ? 'Semua' : l}</button>
            ))}
          </div>
        </div>
        <div className="space-y-1.5">
          <span className={LABEL}>Jumlah</span>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Jumlah item">
            {COUNTS.map(n => (
              <button key={n} type="button" role="radio" aria-checked={count === n} onClick={() => setCount(n)}
                className={`ui-chip px-2.5 py-1 rounded-full text-xs font-bold ${count === n ? 'is-active' : ''}`}>{n}</button>
            ))}
          </div>
        </div>
      </div>

      <PrimaryButton type="button" onClick={() => void build()} disabled={!topic.trim() || busy} className="w-full">
        {busy ? <><Loader2 className="w-4 h-4 animate-spin" /> Menyusun…</> : <><Bot className="w-4 h-4" /> Susun daftar</>}
      </PrimaryButton>
      <ErrorNote message={error} />

      {result && (
        <section className="space-y-2" aria-label="Hasil AI">
          <div className="flex items-center justify-between text-[11px] text-text-secondary">
            <span>{result.items.length} item{result.aiUsed ? ' · kata kunci diperluas AI' : ''}</span>
            {result.shortfall && <span>Materi yang cocok terbatas</span>}
          </div>
          <ul className="flex flex-wrap gap-1.5 max-h-[35dvh] overflow-y-auto overscroll-contain">
            {result.items.map(i => (
              <li key={i.ref_id} className="inline-flex items-center gap-1 rounded-full bg-surface-inset border border-dashed border-thread pl-3 pr-1 py-1">
                <span className="text-sm font-bold text-text-primary" lang="ja" title={i.sub}>{i.label}</span>
                <span className="text-[10px] text-text-muted max-w-[8rem] truncate">{i.sub.split(' · ').pop()}</span>
                <button type="button" aria-label={`Buang ${i.label}`}
                  onClick={() => setResult({ ...result, items: result.items.filter(x => x.ref_id !== i.ref_id) })}
                  className="w-6 h-6 rounded-full flex items-center justify-center text-text-muted hover:text-text-primary">
                  <X className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
          {existingCount > 0 && <InfoNote>Tugas sudah berisi {existingCount} item. Ganti semuanya, atau tambahkan (maks. {CLASSROOM_LIMITS.maxItems}).</InfoNote>}
          <div className="flex gap-2">
            {existingCount > 0 && (
              <SecondaryButton className="flex-1 py-3" disabled={room <= 0}
                onClick={() => onApply({ ...result, items: result.items.slice(0, room) }, 'append')}>Tambahkan</SecondaryButton>
            )}
            <PrimaryButton type="button" className="flex-1" disabled={result.items.length === 0} onClick={() => onApply(result, 'replace')}>
              {existingCount > 0 ? 'Ganti' : 'Pakai'} {result.items.length} item
            </PrimaryButton>
          </div>
        </section>
      )}
    </DialogShell>
  );
}
