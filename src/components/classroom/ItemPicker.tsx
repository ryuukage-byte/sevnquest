// Pemilih item tugas: cari & centang kosakata / kanji / kana dari kamus lokal (pencarian universal SevnQuest).
// Dibuka dari editor tugas (z-[100]) sehingga berada di z-[110].
import React, { useMemo, useState } from 'react';
import { Check, ListChecks, Search } from 'lucide-react';
import { type ContentType, CLASSROOM_LIMITS } from '../../lib/classroomCore';
import { type ItemSourceId, type PickItem, SOURCE_LABEL, SOURCE_LEVELS, listItems, sourcesForContent } from '../../engine/classroom/itemSource';
import { DialogShell, INPUT, PrimaryButton, SecondaryButton } from './ClassroomUi';

const SHOW_LIMIT = 80;

export function ItemPicker({
  content,
  defaultLevel,
  selected,
  onChange,
  onClose,
}: {
  content: ContentType;
  defaultLevel: string | null;
  selected: PickItem[];
  onChange: (next: PickItem[]) => void;
  onClose: () => void;
}) {
  const sources = sourcesForContent(content);
  const [source, setSource] = useState<ItemSourceId>(sources[0]);
  const levels = SOURCE_LEVELS[source];
  const [level, setLevel] = useState<string | null>(defaultLevel && SOURCE_LEVELS[sources[0]].includes(defaultLevel) ? defaultLevel : levels[0] ?? null);
  const [query, setQuery] = useState('');

  const { items, total } = useMemo(
    // Saat mencari: semua level, memakai mesin pencarian yang sama dengan pencarian global.
    () => listItems({ source, level: levels.length && !query.trim() ? level : null, query, limit: SHOW_LIMIT }),
    [source, level, query, levels.length],
  );
  const selectedIds = useMemo(() => new Set(selected.map(s => s.ref_id)), [selected]);
  const full = selected.length >= CLASSROOM_LIMITS.maxItems;

  const toggle = (item: PickItem) => {
    if (selectedIds.has(item.ref_id)) onChange(selected.filter(s => s.ref_id !== item.ref_id));
    else if (!full) onChange([...selected, item]);
  };

  const addVisible = () => {
    const room = CLASSROOM_LIMITS.maxItems - selected.length;
    const add = items.filter(i => !selectedIds.has(i.ref_id)).slice(0, room);
    if (add.length) onChange([...selected, ...add]);
  };

  const switchSource = (s: ItemSourceId) => {
    setSource(s);
    const lv = SOURCE_LEVELS[s];
    setLevel(lv.length ? (level && lv.includes(level) ? level : lv[0]) : null);
  };

  return (
    <DialogShell title="Pilih Item" subtitle={`${selected.length}/${CLASSROOM_LIMITS.maxItems} dipilih`} icon={ListChecks}
      onClose={onClose} titleId="classroom-picker-title" z="z-[110]" wide>
      {sources.length > 1 && (
        <div className="grid gap-1.5 p-1 rounded-2xl bg-surface-inset border border-border-subtle" style={{ gridTemplateColumns: `repeat(${sources.length}, minmax(0, 1fr))` }} role="tablist">
          {sources.map(s => (
            <button key={s} type="button" role="tab" aria-selected={source === s} onClick={() => switchSource(s)}
              className={`rounded-xl py-2 text-xs font-bold ${source === s ? 'bg-surface-elevated text-text-primary shadow-xs' : 'text-text-muted'}`}>
              {SOURCE_LABEL[s]}
            </button>
          ))}
        </div>
      )}

      {levels.length > 0 && !query.trim() && (
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Level">
          {levels.map(l => (
            <button key={l} type="button" role="radio" aria-checked={level === l} onClick={() => setLevel(l)}
              className={`ui-chip px-3 py-1 rounded-full text-xs font-bold ${level === l ? 'is-active' : ''}`}>{l}</button>
          ))}
        </div>
      )}

      <label className="relative block">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Cari: 食べる, taberu, makan…"
          className={`${INPUT} pl-10`} aria-label="Cari item" />
      </label>

      <div className="flex items-center justify-between gap-2 text-[11px] text-text-secondary">
        <span>{total > SHOW_LIMIT ? `${SHOW_LIMIT} dari ${total} item (persempit pencarian)` : `${total} item`}</span>
        <button type="button" onClick={addVisible} disabled={full || items.length === 0}
          className="font-bold text-gold disabled:opacity-40 disabled:cursor-not-allowed">
          + Pilih semua yang tampil
        </button>
      </div>

      <ul className="max-h-[45dvh] overflow-y-auto overscroll-contain -mx-1 px-1 space-y-1.5" aria-label="Hasil">
        {items.map(item => {
          const on = selectedIds.has(item.ref_id);
          return (
            <li key={item.ref_id}>
              <button type="button" onClick={() => toggle(item)} aria-pressed={on} disabled={!on && full}
                className={`w-full flex items-center gap-3 rounded-xl px-3 py-2 text-left border transition-colors disabled:opacity-40 ${
                  on ? 'bg-surface-elevated border-gold/60' : 'bg-surface-inset border-dashed border-thread'}`}>
                <span className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${on ? 'bg-gold border-gold text-slate-900' : 'border-border-subtle'}`}>
                  {on && <Check className="w-3.5 h-3.5" />}
                </span>
                <span className="text-lg font-bold text-text-primary min-w-[2.5rem] shrink-0" lang="ja">{item.label}</span>
                <span className="text-[11px] text-text-secondary truncate min-w-0 flex-1">{item.sub}</span>
                {query.trim() && item.level && <span className="ui-chip text-[10px] px-1.5 py-0.5 shrink-0">{item.level}</span>}
              </button>
            </li>
          );
        })}
        {items.length === 0 && <li className="text-center text-xs text-text-muted py-6">Tidak ada item yang cocok.</li>}
      </ul>

      <div className="flex gap-2">
        {selected.length > 0 && (
          <SecondaryButton className="py-3" onClick={() => onChange([])}>Kosongkan</SecondaryButton>
        )}
        <PrimaryButton type="button" onClick={onClose} className="flex-1">
          Selesai ({selected.length})
        </PrimaryButton>
      </div>
    </DialogShell>
  );
}
