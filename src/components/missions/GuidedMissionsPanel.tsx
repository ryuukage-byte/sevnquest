import React, { Suspense, useMemo, useState } from 'react';
import { lazyWithRetry as lazy } from '../../utils/lazyWithRetry';
import confetti from 'canvas-confetti';
import {
  BookOpen, PenTool, Layers, Brain, CheckCircle2, Trophy, Clock, Settings2, Play, AlertTriangle, Compass, ClipboardCheck, Info, Swords, ChevronRight,
} from 'lucide-react';
import type { PlayerStats, UserDeck, DeckItemCategory } from '../../types/rpg';
import type { BunpouItem } from '../../types/content';
import type { RewardHandler, RewardMeta, StudyCompleteResult } from '../../engine/reward/types';
import type { DayNote, GuidedCategory, GuidedItemState, GuidedMissionKey, GuidedProfile } from '../../engine/curriculum/types';
import {
  dayProgress, planOverview, itemState, isLearned, GUIDED_REWARDS, EVALUATION_EVERY_DAYS, type MissionProgress,
} from '../../engine/curriculum/curriculum';
import { getCurriculum } from '../../engine/curriculum/sources';
import {
  buildDailyRoute, dailyDungeonFloors, dailyDungeonKey, type RouteStage, type RouteStageId,
} from '../../engine/curriculum/route';
import type { DungeonPayload } from '../../utils/dungeonGenerator';
import { KOTOBA_DATABASE } from '../../data/kotoba';
import { KANJI_DATABASE } from '../../data/kanji';
import { BUNPOU_DATABASE } from '../../data/bunpou';
import { isItemBookmarked } from '../../utils/decks';
import { getTodayLocalDate } from '../../utils/time';
import { playSound } from '../../utils/audio';
import { GuidedSetupWizard } from './GuidedSetupWizard';

// Mode latihan dimuat saat dibutuhkan (kanvas menulis membawa hanzi-writer).
const DeckFlashcardRunner = lazy(() => import('../deck/DeckFlashcardRunner').then(m => ({ default: m.DeckFlashcardRunner })));
const DeckWritingRunner = lazy(() => import('../deck/DeckWritingRunner').then(m => ({ default: m.DeckWritingRunner })));
const UniversalEntityModal = lazy(() => import('../modals/UniversalEntityModal').then(m => ({ default: m.UniversalEntityModal })));
const DungeonSessionRunner = lazy(() => import('../dungeon/DungeonSessionRunner').then(m => ({ default: m.DungeonSessionRunner })));
const BunpouDetailModal = lazy(() => import('../library/BunpouDetailModal').then(m => ({ default: m.BunpouDetailModal })));

type StudyModule = 'bunpou' | 'kotoba' | 'kanji' | 'dokkai' | 'choukai' | 'boss' | 'questions' | 'tryOuts';

export interface GuidedMissionsPanelProps {
  stats: PlayerStats;
  soundEnabled?: boolean;
  onStartPlan: (profile: GuidedProfile) => void;
  onStopPlan: () => void;
  onClaim: (key: GuidedMissionKey) => void;
  onStartRecall: () => void;
  onExplore: () => void;
  /** Buka bank soal (Library → Soal) untuk evaluasi berkala. */
  onOpenQuestions: () => void;
  onRewardPlayer: RewardHandler;
  onCompleteStudyItem: (
    moduleId: StudyModule, expGained: number, goldGained: number, itemId?: string, score?: number, total?: number,
    interactionType?: 'writing' | 'flashcard' | 'quiz', rewardMeta?: RewardMeta
  ) => StudyCompleteResult;
  onRecordInteraction: (
    itemId: string, category: 'bunpou' | 'kotoba' | 'kanji' | 'dokkai' | 'choukai',
    interactionType: 'view' | 'writing' | 'flashcard' | 'quiz', success?: boolean
  ) => void;
  onToggleBookmark: (id: string, category: DeckItemCategory, notes?: string, targetDeckId?: string) => void;
  onUpdateDecks: (decks: UserDeck[]) => void;
}

const MISSION_META: Record<GuidedMissionKey, { title: string; unit: string; color: string; Icon: typeof BookOpen }> = {
  kotoba: { title: 'Kotoba Baru', unit: 'kosakata', color: 'var(--color-kotoba)', Icon: BookOpen },
  kanji: { title: 'Kanji Baru', unit: 'kanji', color: 'var(--color-kanji)', Icon: PenTool },
  bunpou: { title: 'Bunpou Baru', unit: 'pola kalimat', color: 'var(--color-bunpou)', Icon: Layers },
  recall: { title: 'Recall', unit: 'jawaban', color: 'var(--color-choukai)', Icon: Brain },
  evaluasi: { title: 'Evaluasi Mingguan', unit: 'soal', color: 'var(--color-dokkai)', Icon: ClipboardCheck },
};

/** Tampilan tiap tahap rute harian. `category` = materi yang chip-nya ditampilkan saat tahap dibuka. */
const STAGE_META: Record<RouteStageId, {
  title: string; step: string; unit: string; color: string; Icon: typeof BookOpen; category?: GuidedCategory;
}> = {
  kotoba_kenali: { title: 'Kenali Kosakata', step: 'Belajar', unit: 'kosakata', color: 'var(--color-kotoba)', Icon: BookOpen, category: 'kotoba' },
  kotoba_tulis: { title: 'Tulis Kosakata', step: 'Menulis', unit: 'kosakata ditulis', color: 'var(--color-kotoba)', Icon: PenTool, category: 'kotoba' },
  kanji_tulis: { title: 'Tulis Kanji', step: 'Menulis', unit: 'kanji', color: 'var(--color-kanji)', Icon: PenTool, category: 'kanji' },
  bunpou_pola: { title: 'Pahami Pola', step: 'Belajar', unit: 'pola kalimat', color: 'var(--color-bunpou)', Icon: Layers, category: 'bunpou' },
  dungeon: { title: 'Dungeon Harian', step: 'Uji', unit: 'lantai', color: 'var(--color-state-danger)', Icon: Swords },
  recall: { title: 'Recall', step: 'Ulang', unit: 'jawaban', color: 'var(--color-choukai)', Icon: Brain },
  evaluasi: { title: 'Evaluasi Mingguan', step: 'Boss', unit: 'soal', color: 'var(--color-dokkai)', Icon: ClipboardCheck },
};

function readDungeonDone(date: string | undefined): boolean {
  if (!date || typeof window === 'undefined') return false;
  try { return window.localStorage.getItem(dailyDungeonKey(date)) === '1'; } catch { return false; }
}

const isCategory = (key: GuidedMissionKey): key is GuidedCategory => key === 'kotoba' || key === 'kanji' || key === 'bunpou';

const NOTE_TEXT: Record<DayNote, string> = {
  recall_heavy: 'Banyak materi jatuh tempo diulang hari ini, jadi materi baru dikurangi supaya Recall tidak menumpuk.',
  recall_light: 'Belum banyak yang perlu diulang, jadi hari ini ada sedikit lebih banyak materi baru.',
  retention_low: 'Hasil Recall menunjukkan banyak materi belum bertahan. Materi baru dikurangi dulu sampai ingatanmu menguat.',
};

const STATE_LABEL: Record<GuidedItemState, string> = {
  baru: 'Baru', dibuka: 'Dibuka', dipelajari: 'Dipelajari', dikuasai: 'Dikuasai',
};

const stateStyle = (s: GuidedItemState): React.CSSProperties =>
  s === 'dikuasai' ? { borderColor: 'var(--color-gold-base)', color: 'var(--color-gold-base)' }
  : s === 'dipelajari' ? { borderColor: 'var(--color-state-success)', color: 'var(--color-state-success)' }
  : s === 'dibuka' ? { borderStyle: 'dashed' }
  : {};

function itemLabel(category: GuidedCategory, id: string): { main: string; sub: string } {
  if (category === 'kotoba') {
    const k = KOTOBA_DATABASE[id];
    return { main: k?.word || id, sub: k?.meaningId || '' };
  }
  if (category === 'kanji') {
    const k = KANJI_DATABASE[id];
    return { main: k?.character || id, sub: k?.meaningId || '' };
  }
  const b = BUNPOU_DATABASE[id];
  return { main: b?.title || id, sub: b?.meaningId || '' };
}

function virtualDeck(category: GuidedCategory, ids: string[], date: string): UserDeck {
  const now = new Date().toISOString();
  return {
    id: `guided_${category}_${date}`,
    title: `Misi ${MISSION_META[category].title}`,
    type: category,
    createdAt: now,
    updatedAt: now,
    items: ids.map(id => ({ id, category, addedAt: now })),
  };
}

type Runner = { mode: 'flashcard' | 'writing'; deck: UserDeck } | null;

export const GuidedMissionsPanel: React.FC<GuidedMissionsPanelProps> = ({
  stats, soundEnabled = true, onStartPlan, onStopPlan, onClaim, onStartRecall, onExplore, onOpenQuestions,
  onRewardPlayer, onCompleteStudyItem, onRecordInteraction, onToggleBookmark, onUpdateDecks,
}) => {
  const plan = stats.guidedPlan?.status === 'active' ? stats.guidedPlan : undefined;
  const [isEditing, setIsEditing] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  const [runner, setRunner] = useState<Runner>(null);
  const [inspect, setInspect] = useState<{ id: string; category: 'kotoba' | 'kanji' } | null>(null);
  const [bunpouItem, setBunpouItem] = useState<BunpouItem | null>(null);
  /** Tahap rute yang sedang dibuka; null = ikuti tahap "sekarang", '' = semua tertutup. */
  const [openStage, setOpenStage] = useState<RouteStageId | '' | null>(null);
  const [dungeonPayload, setDungeonPayload] = useState<DungeonPayload | null>(null);
  const [dungeonDoneDate, setDungeonDoneDate] = useState<string | null>(null);

  const curriculum = useMemo(
    () => (plan ? getCurriculum(plan.profile) : undefined),
    [plan?.profile.currentLevel, plan?.profile.targetLevel]
  );
  const mastery = stats.itemMastery;
  const day = plan?.today;
  const today = getTodayLocalDate();

  if (!plan || !curriculum || isEditing) {
    return (
      <GuidedSetupWizard
        initial={stats.guidedPlan?.profile}
        hasActivePlan={Boolean(plan)}
        mastery={mastery}
        soundEnabled={soundEnabled}
        onCancel={plan ? () => setIsEditing(false) : undefined}
        onSubmit={(profile) => {
          onStartPlan(profile);
          setIsEditing(false);
        }}
      />
    );
  }

  const overview = planOverview(plan, curriculum, mastery, today);
  const progress = day ? dayProgress(day, mastery, stats.recallDaily, stats.studyStats, curriculum.learnMinutes) : undefined;
  // "Sampai tuntas" = sasaran program mencakup seluruh materi inti yang belum dipelajari saat program dibuat.
  const goalIsFull = overview.goal + (plan.baseline ? plan.baseline.kotoba + plan.baseline.kanji + plan.baseline.bunpou : 0) >= overview.planned;
  const levelsLabel = curriculum.levels.length > 1
    ? `${curriculum.levels[0]}–${curriculum.levels[curriculum.levels.length - 1]}`
    : curriculum.levels[0];
  const dueNow = Math.max(0, (day?.recallTarget || 0) - Math.min(10, (day?.kotoba.length || 0) + (day?.kanji.length || 0) + (day?.bunpou.length || 0)));
  const levelFrom = plan.profile.currentLevel === 'PEMULA' ? 'Pemula' : plan.profile.currentLevel;

  const dungeonDone = Boolean(day && (dungeonDoneDate === day.date || readDungeonDone(day.date)));
  const route = day && progress ? buildDailyRoute(day, progress.missions, mastery, dungeonDone) : undefined;
  const missionByKey = new Map((progress?.missions || []).map(m => [m.key, m] as const));
  const dungeonFloors = day ? dailyDungeonFloors(day) : 0;
  const currentStageId = route && route.currentIndex >= 0 ? route.stages[route.currentIndex].id : undefined;
  const openStageId = openStage === null ? currentStageId : openStage;

  const stageDescription = (stage: RouteStage): string => {
    switch (stage.id) {
      case 'kotoba_kenali': return `Buka kartu ${stage.total} kosakata baru: arti, bacaan, dan contoh kalimatnya.`;
      case 'kotoba_tulis': return 'Tulis ulang kosakata tadi di kanvas supaya bentuk dan bacaannya menempel.';
      case 'kanji_tulis': return `Tulis ${stage.total} kanji di kanvas mengikuti urutan goresan, lalu cek cara bacanya.`;
      case 'bunpou_pola': return `Pelajari ${stage.total} pola kalimat: makna, cara sambung, dan contohnya.`;
      case 'dungeon': return `Uji ${dungeonFloors} soal campuran dari materi hari ini. Tahap ini tuntas saat kamu mencapai lantai terakhir.`;
      case 'recall': return `${stage.total} jawaban: ${dueNow} materi jatuh tempo diulang + materi baru hari ini. Setiap jawaban menentukan jadwal ulang berikutnya.`;
      case 'evaluasi': return `Uji kemampuanmu di soal level ${plan.profile.targetLevel}. Muncul tiap ${EVALUATION_EVERY_DAYS} hari; selesai setelah ${stage.total} soal latihan atau satu simulasi ujian di Library → Soal.`;
    }
  };

  const renderChips = (category: GuidedCategory, ids: string[], byWriting = false) => {
    const carried = new Set(day?.carried || []);
    return (
      <div className="flex flex-wrap gap-1.5">
        {ids.map(id => {
          const s = itemState(mastery?.[id]);
          const label = itemLabel(category, id);
          const checked = byWriting ? (mastery?.[id]?.writingCount || 0) > 0 : s === 'dipelajari' || s === 'dikuasai';
          return (
            <button
              key={id}
              onClick={() => openItem(category, id)}
              title={`${label.sub} — ${STATE_LABEL[s]}${carried.has(id) ? ' (tertunda)' : ''}`}
              className="px-2 py-1 rounded-lg bg-surface-inset border border-border-subtle text-xs text-text-primary hover:bg-surface-elevated transition-colors flex items-center gap-1 max-w-full"
              style={byWriting ? (checked ? stateStyle('dipelajari') : {}) : stateStyle(s)}
            >
              {checked && <CheckCircle2 className="w-3 h-3 shrink-0" />}
              <span className="font-bold truncate">{label.main}</span>
              {carried.has(id) && !checked && (
                <span className="text-[9px] font-mono" style={{ color: 'var(--color-bunpou)' }}>tunda</span>
              )}
            </button>
          );
        })}
      </div>
    );
  };

  const openKotobaWriting = () => {
    if (!day || day.kotoba.length === 0) return;
    const pending = day.kotoba.filter(id => !((mastery?.[id]?.writingCount || 0) > 0));
    playSound('click', soundEnabled);
    setRunner({ mode: 'writing', deck: virtualDeck('kotoba', pending.length > 0 ? pending : day.kotoba, day.date) });
  };

  const dailyDungeonDeck = (): UserDeck | null => {
    if (!day) return null;
    const now = new Date().toISOString();
    const items = (['kotoba', 'kanji', 'bunpou'] as const).flatMap(c => day[c].map(id => ({ id, category: c, addedAt: now })));
    if (items.length === 0) return null;
    return { id: `guided_dungeon_${day.date}`, title: 'Dungeon Harian', type: 'mixed', createdAt: now, updatedAt: now, items };
  };

  const openDailyDungeon = async () => {
    const deck = dailyDungeonDeck();
    if (!deck || dungeonFloors === 0) return;
    playSound('click', soundEnabled);
    const { generateDungeonSession } = await import('../../utils/dungeonGenerator');
    setDungeonPayload(generateDungeonSession({
      type: 'quiz', levelCategory: 'all', floorCount: dungeonFloors, mode: 'standard',
      deckId: deck.id, deckTitle: deck.title, sourceType: 'deck',
    }, [deck]));
  };

  // Dungeon melapor lewat onCompleteStudyItem saat lantai terakhir dicapai (itemId `dungeon_*`).
  const handleDungeonComplete: GuidedMissionsPanelProps['onCompleteStudyItem'] = (moduleId, exp, gold, itemId, ...rest) => {
    if (day && itemId?.startsWith('dungeon_')) {
      try { window.localStorage.setItem(dailyDungeonKey(day.date), '1'); } catch { /* penyimpanan opsional */ }
      setDungeonDoneDate(day.date);
    }
    return onCompleteStudyItem(moduleId, exp, gold, itemId, ...rest);
  };

  const handleClaim = (key: GuidedMissionKey) => {
    playSound('coin', soundEnabled);
    try { confetti({ particleCount: 60, spread: 60, origin: { y: 0.7 } }); } catch { /* efek opsional */ }
    onClaim(key);
  };

  // Sesi latihan memuat materi yang BELUM dipelajari; bila semua sudah, seluruh materi misi (untuk mengulang).
  const openRunner = (m: MissionProgress, mode: 'flashcard' | 'writing') => {
    if (!day || !isCategory(m.key)) return;
    const pending = m.ids.filter(id => !isLearned(mastery, id));
    playSound('click', soundEnabled);
    setRunner({ mode, deck: virtualDeck(m.key, pending.length > 0 ? pending : m.ids, day.date) });
  };

  const openItem = (category: GuidedCategory, id: string) => {
    playSound('click', soundEnabled);
    if (category === 'bunpou') {
      const item = BUNPOU_DATABASE[id];
      if (item) setBunpouItem(item);
    } else {
      setInspect({ id, category });
    }
  };

  const openNextBunpou = (m: MissionProgress) => {
    const next = m.ids.find(id => !isLearned(mastery, id)) || m.ids[0];
    if (next) openItem('bunpou', next);
  };

  const paceBadge = {
    on_track: { text: 'Sesuai jadwal', color: 'var(--color-state-success)' },
    ahead: { text: 'Lebih cepat dari jadwal', color: 'var(--color-state-success)' },
    behind: { text: `Tertinggal ${overview.behindBy} materi dari sasaran`, color: 'var(--color-state-danger)' },
    finished: { text: 'Materi inti target tuntas', color: 'var(--color-gold-base)' },
  }[overview.pace];

  return (
    <div className="space-y-3">
      {/* Ringkasan program */}
      <div className="panel panel-stitched p-4 sm:p-5 shadow-md border border-border-subtle">
        <div className="flex items-start justify-between gap-3 relative z-10">
          <div className="min-w-0">
            <p className="text-[10px] font-mono tracking-widest text-text-muted uppercase">
              {levelFrom} → {plan.profile.targetLevel} · {goalIsFull ? 'Program sampai tuntas' : 'Program prioritas'}
            </p>
            <h3 className="text-lg sm:text-xl font-bold font-heading text-text-primary">
              Day {String(overview.dayIndex).padStart(2, '0')}
              <span className="text-xs font-mono font-normal text-text-secondary"> / {overview.durationDays} hari</span>
            </h3>
            <p className="text-xs font-bold mt-0.5" style={{ color: paceBadge.color }}>{paceBadge.text}</p>
          </div>
          <button
            onClick={() => { setIsEditing(true); playSound('click', soundEnabled); }}
            className="btn-physical-secondary px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 shrink-0"
            aria-label="Ubah kurikulum"
          >
            <Settings2 className="w-3.5 h-3.5" /> Ubah
          </button>
        </div>

        <div className="space-y-1 mt-3 relative z-10">
          <div className="flex justify-between text-[11px] font-mono text-text-muted">
            <span>Cakupan: {overview.learned} / {overview.planned} materi inti {levelsLabel}</span>
            <span>{overview.percent}%</span>
          </div>
          <div className="skeuo-progress-track">
            <div className={`skeuo-progress-bar ${overview.pace === 'finished' ? 'completed' : ''}`} style={{ width: `${overview.percent}%`, transition: 'width 0.4s ease' }} />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 mt-3 relative z-10">
          <div className="rounded-xl bg-surface-inset border border-border-subtle px-2.5 py-2 shadow-inner">
            <p className="text-[10px] font-mono uppercase tracking-wider text-text-muted">Cakupan</p>
            <p className="text-sm font-bold font-mono text-text-primary">{overview.percent}%</p>
            <p className="text-[10px] text-text-muted">sudah dipelajari</p>
          </div>
          <div className="rounded-xl bg-surface-inset border border-border-subtle px-2.5 py-2 shadow-inner">
            <p className="text-[10px] font-mono uppercase tracking-wider text-text-muted">Retensi</p>
            <p className="text-sm font-bold font-mono text-text-primary">{overview.retentionPercent === null ? '—' : `${overview.retentionPercent}%`}</p>
            <p className="text-[10px] text-text-muted">{overview.tested > 0 ? `dari ${overview.tested} yang diuji` : 'belum ada yang diuji'}</p>
          </div>
          <div className="rounded-xl bg-surface-inset border border-border-subtle px-2.5 py-2 shadow-inner">
            <p className="text-[10px] font-mono uppercase tracking-wider text-text-muted">Dikuasai</p>
            <p className="text-sm font-bold font-mono text-text-primary">{overview.masteredPercent}%</p>
            <p className="text-[10px] text-text-muted">{overview.mastered} materi</p>
          </div>
        </div>
        <p className="text-[11px] text-text-muted mt-2 relative z-10">
          {overview.pace === 'finished'
            ? 'Semua materi inti sudah dipelajari. Pertahankan lewat Recall sampai retensi dan penguasaannya naik.'
            : plan.profile.mode === 'deadline' && goalIsFull
              ? `Tenggat ${overview.daysLeft} hari lagi. Anggaran hari ini ±${day?.minutes ?? plan.profile.minutesPerDay} menit, dihitung dari sisa materi ÷ sisa hari: naik bila tertinggal, turun bila lebih cepat.`
            : goalIsFull
              ? `Sasaran: seluruh materi inti tuntas dalam ${overview.durationDays} hari. Sisa materi butuh ±${overview.daysToComplete} hari belajar dengan ${plan.profile.minutesPerDay} menit/hari.`
              : `Sasaran program: ${overview.goal} materi prioritas dalam ${overview.durationDays} hari (tercapai ${overview.progressed}). Menuntaskan seluruh materi inti butuh ±${overview.daysToComplete} hari dengan ${plan.profile.minutesPerDay} menit/hari.`}
        </p>

        <div className="grid grid-cols-3 gap-2 mt-3 relative z-10">
          {(['kotoba', 'kanji', 'bunpou'] as const).map(c => (
            <div key={c} className="rounded-xl bg-surface-inset border border-border-subtle px-2.5 py-2 shadow-inner">
              <p className="text-[10px] font-mono uppercase tracking-wider" style={{ color: MISSION_META[c].color }}>{c}</p>
              <p className="text-sm font-bold font-mono text-text-primary">
                {overview.categories[c].learned}<span className="text-text-muted text-[11px]">/{overview.categories[c].planned}</span>
              </p>
              <p className="text-[10px] text-text-muted">{overview.categories[c].mastered} dikuasai</p>
            </div>
          ))}
        </div>
      </div>

      {(day?.notes || []).map(note => (
        <div key={note} className="p-3 rounded-2xl border border-border-subtle bg-surface-card flex items-start gap-2 text-xs text-text-secondary">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-gold" />
          <span>{NOTE_TEXT[note]}</span>
        </div>
      ))}

      {progress && progress.carriedCount > 0 && (
        <div className="p-3 rounded-2xl border border-border-subtle bg-surface-card flex items-start gap-2 text-xs text-text-secondary">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--color-bunpou)' }} />
          <span>
            <strong className="text-text-primary">{progress.carriedCount} materi tertunda</strong> dari hari sebelumnya didahulukan hari ini.
            Jadwal berikutnya sudah disesuaikan, kurikulum tidak perlu dibuat ulang.
          </span>
        </div>
      )}

      {progress?.allComplete && (
        <div className="panel panel-stitched p-4 border border-border-subtle text-center space-y-2">
          <p className="text-sm font-bold font-heading text-gold relative z-10">Misi hari ini selesai</p>
          <p className="text-xs text-text-secondary relative z-10">
            Materi hari ini sudah masuk jadwal Recall. Misi berikutnya terbuka besok — sampai itu, kamu bebas menjelajah.
          </p>
          <button onClick={onExplore} className="btn-physical-secondary px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 relative z-10">
            <Compass className="w-3.5 h-3.5 text-gold" /> Jelajah Library
          </button>
        </div>
      )}

      {progress && progress.missions.length === 0 && (
        <div className="panel panel-stitched p-5 border border-border-subtle text-center space-y-2">
          <p className="text-sm font-bold font-heading text-gold relative z-10">Semua materi kurikulum sudah dipelajari</p>
          <p className="text-xs text-text-secondary relative z-10">Lanjutkan Recall untuk mempertahankannya, atau susun kurikulum ke level berikutnya.</p>
        </div>
      )}

      {/* Rute hari ini: misi disusun menjadi tahap berurutan (daftar tugas harian) */}
      {progress && route && route.stages.length > 0 && (
        <div className="panel panel-stitched relative overflow-hidden p-4 sm:p-5 border border-border-subtle shadow-md">
          <div className="skeuo-grain" />
          <div className="relative z-[2] flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-mono tracking-widest text-text-muted uppercase">Rute hari ini</p>
              <h3 className="text-base sm:text-lg font-bold font-heading text-text-primary">
                Tahap {Math.min(route.stages.length, route.completeCount + (route.currentIndex >= 0 ? 1 : 0))}
                <span className="text-xs font-mono font-normal text-text-secondary"> / {route.stages.length}</span>
              </h3>
              <p className="text-[11px] text-text-muted flex items-center gap-1">
                <Clock className="w-3 h-3 text-gold" /> ±{Math.round(progress.estimatedMinutes)} menit · {progress.doneCount}/{progress.totalCount} misi inti
              </p>
            </div>
            <div className="flex items-center gap-1 pt-1 shrink-0" aria-hidden>
              {route.stages.map(s => (
                <span
                  key={s.id}
                  className="w-2 h-2 rounded-full border"
                  style={s.complete
                    ? { background: 'var(--color-gold-base)', borderColor: 'var(--color-gold-base)' }
                    : s.status === 'current'
                      ? { borderColor: 'var(--color-gold-base)' }
                      : { borderColor: 'var(--thread)' }}
                />
              ))}
            </div>
          </div>

          <ol className="relative z-[2] mt-4">
            {route.stages.map((stage, i) => {
              const meta = STAGE_META[stage.id];
              const isLast = i === route.stages.length - 1;
              const isOpen = openStageId === stage.id;
              const m = stage.missionKey ? missionByKey.get(stage.missionKey) : undefined;
              const reward = stage.missionKey ? GUIDED_REWARDS[stage.missionKey] : undefined;
              const percent = Math.min(100, Math.round((stage.done / Math.max(1, stage.total)) * 100));
              const claimable = Boolean(m && m.complete && !m.claimed);
              return (
                <li key={stage.id} className={`relative pl-12 ${isLast ? '' : 'pb-4'}`}>
                  {!isLast && (
                    <span
                      aria-hidden
                      className="absolute left-[19px] top-10 bottom-0 border-l-2 border-dashed"
                      style={{ borderColor: stage.complete ? 'var(--color-gold-base)' : 'var(--thread)' }}
                    />
                  )}
                  <span
                    aria-hidden
                    className="absolute left-0 top-0 w-10 h-10 rounded-full border-2 flex items-center justify-center bg-surface-inset shadow-inner"
                    style={stage.complete
                      ? { borderColor: 'var(--color-gold-base)', color: 'var(--color-gold-base)' }
                      : stage.status === 'current'
                        ? { borderColor: meta.color, color: meta.color }
                        : { borderColor: 'var(--thread)', borderStyle: 'dashed', color: 'var(--color-text-muted)' }}
                  >
                    {stage.complete ? <CheckCircle2 className="w-5 h-5" /> : <meta.Icon className="w-4 h-4" />}
                  </span>

                  <div
                    className={`rounded-2xl border transition-colors ${isOpen ? 'bg-surface-card border-border-subtle shadow-md' : 'border-transparent'} ${stage.status === 'next' && !isOpen ? 'opacity-75' : ''}`}
                  >
                    <div className="flex items-center gap-2 px-2.5 py-2">
                      <button
                        type="button"
                        onClick={() => { setOpenStage(isOpen ? '' : stage.id); playSound('click', soundEnabled); }}
                        aria-expanded={isOpen}
                        className="flex-1 min-w-0 text-left"
                      >
                        <p className="text-[10px] font-mono uppercase tracking-wider text-text-muted">
                          Tahap {i + 1} · {meta.step}
                          {stage.status === 'current' && <span className="text-gold font-bold"> · sekarang</span>}
                        </p>
                        <p className={`text-sm font-bold font-heading ${stage.complete ? 'text-text-secondary' : 'text-text-primary'}`}>
                          {meta.title}
                          <span className="ml-1.5 text-[11px] font-mono font-normal text-text-muted">
                            {stage.id === 'dungeon' ? (stage.complete ? 'tuntas' : `${dungeonFloors} lantai`) : `${stage.done}/${stage.total}`}
                          </span>
                        </p>
                      </button>
                      {claimable ? (
                        <button onClick={() => handleClaim(m!.key)} className="btn-cta animate-pulse !w-auto flex items-center justify-center gap-1 py-1.5 px-3 text-[11px] shrink-0">
                          <Trophy className="w-3.5 h-3.5" /> KLAIM
                        </button>
                      ) : m?.claimed ? (
                        <span className="rpg-badge-status shrink-0 text-[10px]">Terklaim</span>
                      ) : stage.bonus ? (
                        <span className="rpg-badge shrink-0 text-[10px]">Bonus</span>
                      ) : reward ? (
                        <span className="text-[11px] font-mono font-bold text-gold shrink-0">+{reward.exp} EXP</span>
                      ) : null}
                    </div>

                    {isOpen && (
                      <div className="px-2.5 pb-3 space-y-3 border-t border-dashed" style={{ borderColor: 'var(--thread)' }}>
                        <p className="text-xs text-text-secondary pt-2.5">{stageDescription(stage)}</p>

                        {stage.id !== 'dungeon' && (
                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px] font-mono text-text-muted">
                              <span>{stage.done} / {stage.total} {meta.unit}</span>
                              <span className={stage.complete ? 'text-gold font-bold' : ''}>
                                {stage.complete ? 'Selesai' : m && m.key !== 'evaluasi' ? `±${m.minutesLeft} menit lagi` : `${stage.total - stage.done} lagi`}
                              </span>
                            </div>
                            <div className="skeuo-progress-track">
                              <div className={`skeuo-progress-bar ${stage.complete ? 'completed' : ''}`} style={{ width: `${percent}%`, transition: 'width 0.4s ease' }} />
                            </div>
                          </div>
                        )}

                        {meta.category && day && renderChips(meta.category, day[meta.category], stage.id === 'kotoba_tulis')}

                        <div className="flex flex-wrap items-center gap-2">
                          {stage.id === 'kotoba_kenali' && m && (
                            <button onClick={() => openRunner(m, 'flashcard')} className="btn-physical-primary px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5">
                              <Play className="w-3.5 h-3.5" /> {stage.complete ? 'Ulangi Kartu' : 'Mulai Kenali'}
                            </button>
                          )}
                          {stage.id === 'kotoba_tulis' && (
                            <button onClick={openKotobaWriting} className="btn-physical-primary px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5">
                              <PenTool className="w-3.5 h-3.5" /> {stage.complete ? 'Tulis Lagi' : 'Mulai Menulis'}
                            </button>
                          )}
                          {stage.id === 'kanji_tulis' && m && (
                            <>
                              <button onClick={() => openRunner(m, 'writing')} className="btn-physical-primary px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5">
                                <PenTool className="w-3.5 h-3.5" /> {stage.complete ? 'Tulis Lagi' : 'Tulis di Kanvas'}
                              </button>
                              <button onClick={() => openRunner(m, 'flashcard')} className="btn-physical-secondary px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5">
                                <BookOpen className="w-3.5 h-3.5" /> Kartu Bacaan
                              </button>
                            </>
                          )}
                          {stage.id === 'bunpou_pola' && m && (
                            <>
                              <button onClick={() => openNextBunpou(m)} className="btn-physical-primary px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5">
                                <Play className="w-3.5 h-3.5" /> {stage.complete ? 'Buka Pola' : 'Pelajari Pola'}
                              </button>
                              <button onClick={() => openRunner(m, 'flashcard')} className="btn-physical-secondary px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5">
                                <BookOpen className="w-3.5 h-3.5" /> Kartu Pola
                              </button>
                            </>
                          )}
                          {stage.id === 'dungeon' && (
                            <button onClick={openDailyDungeon} className="btn-physical-primary px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5">
                              <Swords className="w-3.5 h-3.5" /> {stage.complete ? 'Masuk Lagi' : 'Masuk Dungeon'}
                            </button>
                          )}
                          {stage.id === 'recall' && (
                            <button onClick={onStartRecall} className="btn-physical-primary px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5">
                              <Brain className="w-3.5 h-3.5" /> Mulai Recall
                            </button>
                          )}
                          {stage.id === 'evaluasi' && (
                            <button onClick={onOpenQuestions} className="btn-physical-primary px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5">
                              <ClipboardCheck className="w-3.5 h-3.5" /> Kerjakan Soal
                            </button>
                          )}
                          {stage.status === 'current' && i + 1 < route.stages.length && (
                            <span className="text-[10px] text-text-muted ml-auto flex items-center gap-1">
                              Lanjut: {STAGE_META[route.stages[i + 1].id].title} <ChevronRight className="w-3 h-3" />
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>

          <p className="relative z-[2] text-[10px] text-text-muted mt-3">
            Urutan ini saran guru: kenali dulu, lalu tulis, uji di dungeon, dan kunci lewat Recall. Semua tahap tetap bisa dibuka kapan saja.
            Tahap <span className="font-bold">Bonus</span> tidak memengaruhi klaim misi.
          </p>
        </div>
      )}

      {/* Keterangan status materi */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[10px] text-text-muted">
        <span>Status materi:</span>
        {(['baru', 'dibuka', 'dipelajari', 'dikuasai'] as const).map(s => (
          <span key={s} className="px-1.5 py-0.5 rounded-md border border-border-subtle bg-surface-inset" style={stateStyle(s)}>{STATE_LABEL[s]}</span>
        ))}
        <span>Misi selesai saat materinya dipelajari (berlatih), bukan sekadar dibuka.</span>
      </div>

      {/* Hentikan program */}
      <div className="text-center pt-1">
        {confirmStop ? (
          <div className="inline-flex items-center gap-2 text-xs text-text-secondary">
            <span>Hentikan kurikulum? Progres materi tetap tersimpan.</span>
            <button onClick={() => { onStopPlan(); setConfirmStop(false); }} className="btn-physical-secondary px-3 py-1 rounded-lg text-[11px] font-bold">Ya, hentikan</button>
            <button onClick={() => setConfirmStop(false)} className="btn-physical-secondary px-3 py-1 rounded-lg text-[11px] font-bold">Batal</button>
          </div>
        ) : (
          <button onClick={() => setConfirmStop(true)} className="text-[11px] text-text-muted underline underline-offset-2 hover:text-text-secondary">
            Hentikan kurikulum
          </button>
        )}
      </div>

      {/* Mode latihan */}
      <Suspense fallback={null}>
        {runner?.mode === 'flashcard' && (
          <DeckFlashcardRunner
            deck={runner.deck}
            onClose={() => setRunner(null)}
            onReward={onRewardPlayer}
            onCompleteStudyItem={onCompleteStudyItem}
            soundEnabled={soundEnabled}
          />
        )}
        {runner?.mode === 'writing' && (
          <DeckWritingRunner
            deck={runner.deck}
            onClose={() => setRunner(null)}
            onReward={onRewardPlayer}
            onCompleteStudyItem={onCompleteStudyItem}
            soundEnabled={soundEnabled}
          />
        )}
        {dungeonPayload && (
          <DungeonSessionRunner
            payload={dungeonPayload}
            onClose={() => setDungeonPayload(null)}
            onRestart={async (cfg) => {
              const deck = dailyDungeonDeck();
              if (!deck) return;
              const { generateDungeonSession } = await import('../../utils/dungeonGenerator');
              setDungeonPayload(generateDungeonSession(cfg, [deck]));
            }}
            onRewardPlayer={onRewardPlayer}
            onCompleteStudyItem={handleDungeonComplete}
            soundEnabled={soundEnabled}
            userDecks={stats.userDecks}
          />
        )}
        {inspect && (
          <UniversalEntityModal
            isOpen
            entityId={inspect.id}
            category={inspect.category}
            onClose={() => setInspect(null)}
            soundEnabled={soundEnabled}
            userDecks={stats.userDecks}
            onToggleBookmark={onToggleBookmark}
            onRewardPlayer={onRewardPlayer}
            onCompleteStudyItem={onCompleteStudyItem}
          />
        )}
        {bunpouItem && (
          <BunpouDetailModal
            item={bunpouItem}
            masteryRecord={mastery?.[bunpouItem.id]}
            onClose={() => setBunpouItem(null)}
            soundEnabled={soundEnabled}
            isBookmarked={Boolean(isItemBookmarked(stats.userDecks, bunpouItem.id, 'bunpou'))}
            onToggleBookmark={() => onToggleBookmark(bunpouItem.id, 'bunpou')}
            userDecks={stats.userDecks}
            onToggleDeckItem={(deckId) => onToggleBookmark(bunpouItem.id, 'bunpou', undefined, deckId)}
            onUpdateDecks={onUpdateDecks}
            onRewardPlayer={onRewardPlayer}
            onRecordInteraction={onRecordInteraction}
            onCompleteStudyItem={onCompleteStudyItem}
          />
        )}
      </Suspense>
    </div>
  );
};
