import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { BookOpen, ListChecks, Flame, Settings2, Volume2, Check, ChevronRight, Minus, Plus, X } from 'lucide-react';
import type { PlayerStats } from '../../types/rpg';
import type { KotobaItem } from '../../types/content';
import { getTodayLocalDate } from '../../utils/time';
import { playSound, speakJapanese } from '../../utils/audio';
import { recallOverview } from '../../engine/recall/plan';
import {
  WIDGET_IDS, WIDGET_LABEL, WIDGET_SETTINGS_EVENT, WIDGET_LEVELS, WORD_COUNT_MAX, WORD_COUNT_MIN,
  buildTodayTasks, loadWidgetSettings, pickDailyWords, saveWidgetSettings,
  type TaskTarget, type WidgetId, type WidgetSettings,
} from '../../engine/widget/widgetEngine';

export interface HomeWidgetsProps {
  stats: PlayerStats;
  onNavigateTab: (tab: 'maps' | 'daily' | 'deck') => void;
  onStartRecall?: () => void;
}

/** Basis kosakata besar: dimuat saat dibutuhkan agar tidak membebani paket Beranda. */
let kotobaDbPromise: Promise<Record<string, KotobaItem>> | null = null;
const loadKotobaDb = () => (kotobaDbPromise ??= import('../../data/kotoba').then(m => m.KOTOBA_DATABASE));

const WIDGET_ICON: Record<WidgetId, React.ComponentType<{ className?: string }>> = {
  kosakata: BookOpen,
  tugas: ListChecks,
  streak: Flame,
};

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative w-11 h-6 rounded-full border transition-colors shrink-0 ${
        checked ? 'bg-surface-elevated border-gold/60' : 'bg-surface-inset border-border-primary'
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full transition-transform duration-150 ${
          checked ? 'translate-x-5 bg-gold' : 'translate-x-0 bg-text-muted'
        }`}
      />
    </button>
  );
}

/** Kerangka widget: panel washi polos + jahitan, tanpa gradient. */
function WidgetShell({ id, extra, children }: { id: WidgetId; extra?: React.ReactNode; children: React.ReactNode }) {
  const Icon = WIDGET_ICON[id];
  return (
    <section className="panel panel-stitched relative overflow-hidden !p-3.5 min-w-0" aria-label={WIDGET_LABEL[id]}>
      <div className="skeuo-grain" />
      <div className="relative z-[2] space-y-2.5">
        <header className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 min-w-0">
            <span className="p-1.5 rounded-lg bg-surface-inset/60 border border-border-subtle text-gold shrink-0">
              <Icon className="w-4 h-4" />
            </span>
            <h3 className="text-sm font-bold font-heading text-text-primary truncate">{WIDGET_LABEL[id]}</h3>
          </span>
          {extra}
        </header>
        {children}
      </div>
    </section>
  );
}

function WordRow({ word, showMeaning, soundEnabled }: { word: KotobaItem; showMeaning: boolean; soundEnabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const revealed = showMeaning || open;
  return (
    <li className="rounded-xl bg-surface-inset/50 border border-dashed border-border-subtle p-2.5">
      <div className="flex items-start gap-2">
        <button
          type="button"
          onClick={() => setOpen(o => !o)}
          aria-expanded={revealed}
          className="flex-1 min-w-0 text-left cursor-pointer"
        >
          <span className="flex items-baseline gap-2 flex-wrap">
            <span className="text-xl font-bold font-jp text-text-primary leading-tight">{word.word}</span>
            <span className="text-xs font-jp text-gold-soft">{word.reading}</span>
            <span className="rpg-badge !text-[9px]">{word.jlpt}</span>
          </span>
          {revealed ? (
            <>
              <span className="block text-sm text-text-primary mt-0.5">{word.meaningId}</span>
              {word.exampleSentence && (
                <span className="block text-[11px] text-text-secondary mt-1 font-jp leading-snug">
                  {word.exampleSentence.japanese}
                  <span className="block font-body">{word.exampleSentence.meaningId}</span>
                </span>
              )}
            </>
          ) : (
            <span className="block text-[11px] text-text-muted mt-0.5">Ketuk untuk lihat arti</span>
          )}
        </button>
        <button
          type="button"
          onClick={() => {
            playSound('click', soundEnabled);
            void speakJapanese(word.reading || word.word);
          }}
          aria-label={`Dengarkan ${word.word}`}
          className="p-2 rounded-lg bg-surface-inset border border-border-subtle text-text-secondary hover:text-gold shrink-0 cursor-pointer"
        >
          <Volume2 className="w-4 h-4" />
        </button>
      </div>
    </li>
  );
}

function SettingsPanel({ settings, onChange, onClose }: { settings: WidgetSettings; onChange: (s: WidgetSettings) => void; onClose: () => void }) {
  return (
    <div className="panel panel-stitched relative overflow-hidden !p-3.5" role="group" aria-label="Pengaturan widget">
      <div className="skeuo-grain" />
      <div className="relative z-[2] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold font-heading text-text-primary">Atur Widget</h3>
          <button type="button" onClick={onClose} aria-label="Tutup pengaturan widget" className="p-1.5 rounded-lg text-text-secondary hover:text-gold cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <ul className="space-y-2">
          {WIDGET_IDS.map(id => (
            <li key={id} className="flex items-center justify-between gap-3">
              <span className="text-sm text-text-primary">{WIDGET_LABEL[id]}</span>
              <Toggle
                checked={settings.enabled[id]}
                label={`Tampilkan ${WIDGET_LABEL[id]}`}
                onChange={v => onChange({ ...settings, enabled: { ...settings.enabled, [id]: v } })}
              />
            </li>
          ))}
        </ul>

        <div className="border-t border-dashed border-border-subtle pt-3 space-y-2.5">
          <p className="text-[10px] font-bold tracking-wider text-text-secondary font-mono">KOSAKATA HARI INI</p>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-text-primary">Jumlah kata</span>
            <span className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Kurangi jumlah kata"
                disabled={settings.wordCount <= WORD_COUNT_MIN}
                onClick={() => onChange({ ...settings, wordCount: settings.wordCount - 1 })}
                className="p-1.5 rounded-lg bg-surface-inset border border-border-subtle disabled:opacity-40 cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="w-5 text-center font-mono font-bold text-text-primary">{settings.wordCount}</span>
              <button
                type="button"
                aria-label="Tambah jumlah kata"
                disabled={settings.wordCount >= WORD_COUNT_MAX}
                onClick={() => onChange({ ...settings, wordCount: settings.wordCount + 1 })}
                className="p-1.5 rounded-lg bg-surface-inset border border-border-subtle disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="widget-level" className="text-sm text-text-primary">Level</label>
            <select
              id="widget-level"
              value={settings.level}
              onChange={e => onChange({ ...settings, level: e.target.value as WidgetSettings['level'] })}
              className="rounded-lg bg-surface-inset border border-border-subtle text-sm text-text-primary px-2 py-1.5"
            >
              {WIDGET_LEVELS.map(l => (
                <option key={l} value={l}>{l === 'auto' ? 'Otomatis (ikut rencana)' : l}</option>
              ))}
            </select>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-text-primary">Langsung tampilkan arti</span>
            <Toggle checked={settings.showMeaning} label="Langsung tampilkan arti" onChange={v => onChange({ ...settings, showMeaning: v })} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Widget Beranda: Kosakata Hari Ini, Tugas Hari Ini, Streak. Bisa dinyalakan/dimatikan & diatur. */
export const HomeWidgets: React.FC<HomeWidgetsProps> = ({ stats, onNavigateTab, onStartRecall }) => {
  const [settings, setSettings] = useState<WidgetSettings>(() => loadWidgetSettings());
  const [editing, setEditing] = useState(false);
  const [db, setDb] = useState<Record<string, KotobaItem> | null>(null);
  const today = getTodayLocalDate();

  const update = useCallback((next: WidgetSettings) => {
    setSettings(next);
    saveWidgetSettings(next);
    window.dispatchEvent(new Event(WIDGET_SETTINGS_EVENT));
  }, []);

  const needsDb = settings.enabled.kosakata;
  useEffect(() => {
    if (!needsDb || db) return;
    let alive = true;
    loadKotobaDb().then(d => { if (alive) setDb(d); }).catch(() => { kotobaDbPromise = null; });
    return () => { alive = false; };
  }, [needsDb, db]);

  const daily = useMemo(
    () => (db && settings.enabled.kosakata ? pickDailyWords(stats, settings, today, db) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [db, settings.enabled.kosakata, settings.level, settings.wordCount, stats.guidedPlan, stats.targetJlpt, today],
  );

  const recall = useMemo(
    () => recallOverview(stats),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stats.itemMastery, stats.userDecks, stats.recallPlans, stats.targetJlpt, today],
  );
  const tasks = useMemo(
    () => buildTodayTasks(stats, recall, today),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stats.guidedPlan, stats.itemMastery, stats.recallDaily, stats.studyStats, recall, today],
  );

  const goTask = (target: TaskTarget) => {
    playSound('click', stats.soundEnabled);
    if (target === 'recall' && onStartRecall) onStartRecall();
    else if (target === 'recall' || target === 'deck') onNavigateTab('deck');
    else onNavigateTab(target);
  };

  const anyEnabled = WIDGET_IDS.some(id => settings.enabled[id]);
  const gear = (
    <button
      type="button"
      onClick={() => { playSound('click', stats.soundEnabled); setEditing(e => !e); }}
      aria-label="Atur widget"
      aria-expanded={editing}
      className="p-1.5 rounded-lg bg-surface-inset/60 border border-border-subtle text-text-secondary hover:text-gold cursor-pointer"
    >
      <Settings2 className="w-4 h-4" />
    </button>
  );

  return (
    <div data-tour="home-widgets" className="space-y-2.5">
      <div className="flex items-center justify-between gap-2 px-1">
        <h2 className="breadcrumb-label text-text-secondary">WIDGET HARI INI</h2>
        {gear}
      </div>

      {editing && <SettingsPanel settings={settings} onChange={update} onClose={() => setEditing(false)} />}

      {!anyEnabled && !editing && (
        <p className="text-xs text-text-secondary px-1">Semua widget dimatikan. Ketuk ikon pengaturan untuk menyalakannya.</p>
      )}

      {anyEnabled && (
        <div className="grid gap-2.5 sm:gap-3 md:grid-cols-2 lg:grid-cols-3 items-start">
          {settings.enabled.kosakata && (
            <WidgetShell
              id="kosakata"
              extra={daily && <span className="text-[10px] font-mono text-text-secondary shrink-0">{daily.source === 'rencana' ? 'Dari rencana' : daily.level}</span>}
            >
              {!daily ? (
                <p className="text-xs text-text-secondary">Memuat kosakata…</p>
              ) : daily.words.length === 0 ? (
                <p className="text-xs text-text-secondary">Belum ada kosakata untuk level ini. Ganti level di pengaturan widget.</p>
              ) : (
                <ul className="space-y-2">
                  {daily.words.map(w => (
                    <WordRow key={w.id} word={w} showMeaning={settings.showMeaning} soundEnabled={stats.soundEnabled} />
                  ))}
                </ul>
              )}
            </WidgetShell>
          )}

          {settings.enabled.tugas && (
            <WidgetShell
              id="tugas"
              extra={tasks.totalCount > 0 && (
                <span className="text-[10px] font-mono font-bold text-gold-soft shrink-0">{tasks.doneCount}/{tasks.totalCount} selesai</span>
              )}
            >
              {tasks.totalCount === 0 ? (
                <button
                  type="button"
                  onClick={() => goTask('daily')}
                  className="w-full flex items-center justify-between gap-2 rounded-xl bg-surface-inset/50 border border-dashed border-border-subtle p-2.5 text-left cursor-pointer"
                >
                  <span className="text-xs text-text-secondary">Belum ada tugas hari ini. Susun program belajar di Misi Harian.</span>
                  <ChevronRight className="w-4 h-4 text-text-secondary shrink-0" />
                </button>
              ) : (
                <ul className="space-y-1.5">
                  {tasks.tasks.map(t => (
                    <li key={t.key}>
                      <button
                        type="button"
                        onClick={() => goTask(t.target)}
                        className="w-full flex items-center gap-2.5 rounded-xl bg-surface-inset/50 border border-dashed border-border-subtle p-2.5 text-left cursor-pointer hover:bg-surface-elevated/40"
                      >
                        <span className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                          t.complete ? 'bg-gold/20 border-gold/60 text-gold' : 'border-border-primary text-transparent'
                        }`}>
                          <Check className="w-3.5 h-3.5" />
                        </span>
                        <span className={`flex-1 min-w-0 text-sm truncate ${t.complete ? 'text-text-secondary line-through' : 'text-text-primary'}`}>
                          {t.label}
                        </span>
                        <span className="text-xs font-mono font-bold text-text-secondary shrink-0">{t.done}/{t.total}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </WidgetShell>
          )}

          {settings.enabled.streak && (
            <WidgetShell id="streak">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-3xl font-bold font-mono text-gold leading-none">{stats.streakDays}</p>
                  <p className="text-[11px] text-text-secondary mt-1">hari beruntun</p>
                </div>
                <div className="text-right">
                  <p className="text-lg font-bold font-mono text-text-primary leading-none">{stats.totalExp.toLocaleString()}</p>
                  <p className="text-[11px] text-text-secondary mt-1">total EXP · Lv. {stats.level}</p>
                </div>
              </div>
            </WidgetShell>
          )}
        </div>
      )}
    </div>
  );
};
