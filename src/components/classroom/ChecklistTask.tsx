// Tugas checklist untuk siswa: deck tugas + daftar aktivitas. Tiap aktivitas membuka mode yang sudah ada
// (Flashcard & Menulis Buku Saku, Kanji Speed Rush, Tebak Kotoba) dengan deck tugas terpasang, lalu
// melaporkan sesi yang selesai ke server. Kuis memakai runner tugas (dinilai server).
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookmarkCheck, CheckCircle2, ChevronRight, ClipboardList, Gamepad2, Layers, ListChecks, Lock, MessageSquare, PenTool, Zap,
} from 'lucide-react';
import {
  ACTIVITY_HINT,
  ACTIVITY_LABEL,
  type ActivityProgress,
  type AssignmentSummary,
  type ChecklistActivity,
  type ChecklistSettings,
  activityTarget,
  checklistDone,
  describeActivity,
  formatGrade,
  progressFor,
} from '../../lib/classroomCore';
import { getStudentAssignmentItems, reportActivity } from '../../lib/classroom';
import { assignmentDeckId, buildAssignmentDeck, upsertAssignmentDeck } from '../../lib/classroomDeck';
import { ensureUserDecks } from '../../utils/decks';
import type { UserDeck } from '../../types/rpg';
import { useBackButton } from '../../hooks/useBackButton';
import { playSound } from '../../utils/audio';
import { ErrorNote, InfoNote, STITCH_CARD, ScreenShell, Spinner, formatDate } from './ClassroomUi';
import { useShelf } from './ShelfContext';

const AssignmentRunner = lazy(() => import('./AssignmentRunner').then(m => ({ default: m.AssignmentRunner })));
const DeckFlashcardRunner = lazy(() => import('../deck/DeckFlashcardRunner').then(m => ({ default: m.DeckFlashcardRunner })));
const DeckWritingRunner = lazy(() => import('../deck/DeckWritingRunner').then(m => ({ default: m.DeckWritingRunner })));
const KanjiSpeedRushModal = lazy(() => import('../arcade/KanjiSpeedRushModal').then(m => ({ default: m.KanjiSpeedRushModal })));
const KotobaGuessModal = lazy(() => import('../arcade/KotobaGuessModal').then(m => ({ default: m.KotobaGuessModal })));

const ACTIVITY_ICON: Record<ChecklistActivity['type'], React.ComponentType<{ className?: string }>> = {
  flashcard: Layers,
  writing: PenTool,
  kanji_speed: Zap,
  kotoba_guess: Gamepad2,
  quiz: ListChecks,
};

/** Arti skor terbaik per aktivitas untuk ditampilkan. */
export function scoreLabel(type: ChecklistActivity['type'], score: number | null): string | null {
  if (score == null) return null;
  if (type === 'quiz') return `nilai ${Math.round(score)}`;
  if (type === 'kanji_speed') return `terbaik ${Math.round(score)} kanji`;
  if (type === 'kotoba_guess') return `terbaik ${Math.round(score)} benar`;
  return null;
}

export interface ChecklistTaskProps {
  summary: AssignmentSummary & { settings: ChecklistSettings };
  className: string;
  classLevel: string | null;
  onClose: () => void;
  /** Progres berubah: muat ulang daftar tugas. */
  onChanged: () => void;
}

export const ChecklistTask: React.FC<ChecklistTaskProps> = ({ summary, className, classLevel, onClose, onChanged }) => {
  const shelf = useShelf();
  const { soundEnabled } = shelf;
  const settings = summary.settings;
  const [deck, setDeck] = useState<UserDeck | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [progress, setProgress] = useState<ActivityProgress[]>(summary.progress ?? []);
  const [active, setActive] = useState<number | null>(null);
  const [savedToShelf, setSavedToShelf] = useState(false);

  useEffect(() => { setProgress(summary.progress ?? []); }, [summary.progress]);

  // Ambil item tugas, susun deck, dan simpan otomatis ke Buku Saku (sekali per pembukaan).
  useEffect(() => {
    let alive = true;
    void (async () => {
      const res = await getStudentAssignmentItems(summary.id);
      if (!alive) return;
      if (!res.ok) { setLoadError(res.error); return; }
      const built = buildAssignmentDeck({ assignmentId: summary.id, title: res.data.title || summary.title, className, content: res.data.content, items: res.data.items });
      setDeck(built);
      if (shelf.onUpdateDecks) {
        shelf.onUpdateDecks(upsertAssignmentDeck(ensureUserDecks(shelf.decks), built));
        setSavedToShelf(true);
      }
    })();
    return () => { alive = false; };
    // Sengaja hanya saat tugas dibuka: menyimpan ke rak mengubah shelf.decks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary.id]);

  // Deck tugas di depan rak supaya mode arcade bisa memilihnya walau rak belum tersimpan.
  const arcadeDecks = useMemo(() => {
    if (!deck) return [];
    return [deck, ...ensureUserDecks(shelf.decks).filter(d => d.id !== deck.id)];
  }, [deck, shelf.decks]);

  const opened = new Date(summary.opensAt).getTime() <= Date.now();
  const canWork = summary.status === 'published' && opened;
  const done = checklistDone(settings, progress);

  useBackButton(active === null, () => { onClose(); }, 'classroom_checklist');

  const report = useCallback(async (index: number, score?: number) => {
    setError(null);
    const res = await reportActivity(summary.id, index, score ?? null);
    if (!res.ok) { setError(res.error); return; }
    if (!res.data.counted) return;
    setProgress(prev => {
      const others = prev.filter(p => p.activity !== index);
      const old = progressFor(prev, index);
      const best = score == null ? old.bestScore : Math.max(old.bestScore ?? -Infinity, score);
      return [...others, { activity: index, count: res.data.count, bestScore: best }];
    });
    const a = settings.activities[index];
    setNotice(`${ACTIVITY_LABEL[a.type]} tercatat: ${Math.min(res.data.count, activityTarget(a))}/${activityTarget(a)}.`);
    onChanged();
  }, [summary.id, settings.activities, onChanged]);

  const start = (index: number) => {
    if (!canWork && settings.activities[index].type !== 'quiz') return;
    playSound('open_modal', soundEnabled);
    setNotice(null);
    setError(null);
    setActive(index);
  };
  const stop = () => setActive(null);

  const activeActivity = active !== null ? settings.activities[active] : null;

  return (
    <>
      <ScreenShell
        title={summary.title}
        subtitle={<>{className} · {summary.itemCount} {settings.content === 'kotoba' ? 'kata' : 'huruf'}{summary.dueAt ? ` · tenggat ${formatDate(summary.dueAt, true)}` : ''}</>}
        icon={ClipboardList}
        onClose={() => { playSound('click', soundEnabled); onClose(); }}
        titleId="classroom-checklist-title"
        z="z-[90]"
      >
        <div className="space-y-4">
          {summary.instructions && (
            <div className={`${STITCH_CARD} p-4`}>
              <div className="text-[11px] font-bold uppercase tracking-wider text-text-secondary font-heading mb-1">Pesan guru</div>
              <p className="text-sm text-text-primary whitespace-pre-line">{summary.instructions}</p>
            </div>
          )}

          {summary.grade != null || summary.gradeComment ? (
            <div className={`${STITCH_CARD} p-4 flex items-start gap-3`} data-testid="checklist-grade">
              <span className="w-12 h-12 ui-icon-box rounded-xl text-gold shrink-0 text-lg font-black">
                {summary.grade != null ? formatGrade(summary.grade) : <MessageSquare className="w-5 h-5" />}
              </span>
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-wider text-text-secondary font-heading">Nilai dari guru</div>
                {summary.gradeComment
                  ? <p className="text-sm text-text-primary whitespace-pre-line">{summary.gradeComment}</p>
                  : <p className="text-xs text-text-secondary">Tanpa catatan.</p>}
              </div>
            </div>
          ) : null}

          {/* Deck tugas */}
          <div className={`${STITCH_CARD} p-4 space-y-2`}>
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-text-secondary font-heading">Deck tugas</div>
              {savedToShelf && (
                <span className="ui-chip text-[10px] px-2 py-0.5 inline-flex items-center gap-1"><BookmarkCheck className="w-3 h-3 text-gold" /> Ada di Buku Saku</span>
              )}
            </div>
            {loadError ? <ErrorNote message={loadError} /> : !deck ? <Spinner /> : (
              <div className="flex flex-wrap gap-1.5" data-testid="checklist-deck">
                {deck.items.map(it => (
                  <span key={it.id} className="ui-chip px-2 py-1 text-xs">
                    <span className="font-jp font-bold text-text-primary">{it.customData?.word}</span>
                    {it.customData?.meaning && <span className="text-text-secondary"> · {it.customData.meaning}</span>}
                  </span>
                ))}
              </div>
            )}
          </div>

          {!canWork && (
            <InfoNote>
              <span className="inline-flex items-center gap-1.5"><Lock className="w-3.5 h-3.5" />
                {summary.status === 'closed' ? 'Tugas sudah ditutup guru. Progres tidak bertambah lagi.' : `Tugas dibuka ${formatDate(summary.opensAt, true)}.`}
              </span>
            </InfoNote>
          )}
          {notice && <InfoNote><b className="text-text-primary">{notice}</b></InfoNote>}
          <ErrorNote message={error} />

          {/* Checklist aktivitas */}
          <section className="space-y-2" aria-label="Checklist aktivitas">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-text-secondary font-heading">Yang harus dikerjakan</h3>
              {done && <span className="rpg-badge-reward">Semua selesai</span>}
            </div>
            {settings.activities.map((a, i) => {
              const p = progressFor(progress, i);
              const target = activityTarget(a);
              const complete = p.count >= target;
              const Icon = ACTIVITY_ICON[a.type];
              const quizBlocked = a.type === 'quiz' && (summary.status !== 'published' || !opened || (!summary.inProgressId && (summary.attemptsUsed ?? 0) >= summary.maxAttempts));
              const disabled = !deck || (a.type === 'quiz' ? quizBlocked : !canWork);
              const extra = scoreLabel(a.type, p.bestScore);
              return (
                <button key={i} type="button" disabled={disabled} onClick={() => start(i)}
                  data-testid={`checklist-activity-${a.type}`}
                  className={`${STITCH_CARD} w-full p-3 flex items-center gap-3 text-left transition-colors ${disabled ? 'opacity-60' : 'hover:bg-surface-elevated/60'}`}>
                  <span className={`w-10 h-10 ui-icon-box rounded-xl shrink-0 ${complete ? 'text-emerald-500' : 'text-gold'}`}>
                    {complete ? <CheckCircle2 className="w-5 h-5" /> : <Icon className="w-5 h-5" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold text-text-primary">{describeActivity(a)}</span>
                    <span className="block text-[11px] text-text-secondary">{ACTIVITY_HINT[a.type]}</span>
                    <span className="mt-1.5 flex items-center gap-2">
                      <span className="h-1.5 flex-1 rounded-full bg-surface-elevated overflow-hidden">
                        <span className="block h-full bg-gold rounded-full" style={{ width: `${Math.min(100, (p.count / target) * 100)}%` }} />
                      </span>
                      <span className="text-[11px] font-mono text-text-secondary shrink-0">{Math.min(p.count, target)}/{target}</span>
                    </span>
                    {extra && <span className="block text-[11px] text-text-muted mt-0.5">{extra}</span>}
                  </span>
                  <ChevronRight className="w-4 h-4 text-text-muted shrink-0" />
                </button>
              );
            })}
          </section>
          <p className="text-[11px] text-text-muted leading-relaxed">
            Tiap aktivitas membuka mode yang biasa kamu pakai dengan deck tugas ini. Selesaikan satu sesi sampai akhir agar tercatat.
            Gurumu melihat progres dan nilai kuismu.
          </p>
        </div>
      </ScreenShell>

      {deck && activeActivity && active !== null && (
        <Suspense fallback={null}>
          {activeActivity.type === 'flashcard' && (
            <DeckFlashcardRunner
              deck={deck}
              onClose={stop}
              onReward={shelf.onReward}
              onCompleteStudyItem={shelf.onCompleteStudyItem}
              soundEnabled={soundEnabled}
              onRoundComplete={() => void report(active)}
            />
          )}
          {activeActivity.type === 'writing' && (
            <DeckWritingRunner
              deck={deck}
              onClose={stop}
              onReward={shelf.onReward}
              onCompleteStudyItem={shelf.onCompleteStudyItem}
              soundEnabled={soundEnabled}
              onSessionComplete={({ written, total }) => {
                if (written >= total) void report(active);
                else setNotice(`Sesi menulis belum dihitung: ${written}/${total} kata ditulis. Tulis semua kata dalam satu sesi.`);
              }}
            />
          )}
          {activeActivity.type === 'kanji_speed' && (
            <KanjiSpeedRushModal
              isOpen
              onClose={stop}
              soundEnabled={soundEnabled}
              userDecks={arcadeDecks}
              playerLevel={shelf.playerLevel}
              playerTierIndex={shelf.playerTierIndex}
              onRewardPlayer={shelf.onReward}
              onCompleteStudyItem={shelf.onCompleteStudyItem}
              initialDeckId={assignmentDeckId(summary.id)}
              onRunFinished={({ score }) => void report(active, score)}
            />
          )}
          {activeActivity.type === 'kotoba_guess' && (
            <KotobaGuessModal
              isOpen
              onClose={stop}
              soundEnabled={soundEnabled}
              userDecks={arcadeDecks}
              playerLevel={shelf.playerLevel}
              playerTierIndex={shelf.playerTierIndex}
              onRewardPlayer={shelf.onReward}
              onCompleteStudyItem={shelf.onCompleteStudyItem}
              initialDeckId={assignmentDeckId(summary.id)}
              onRunFinished={({ score }) => void report(active, score)}
            />
          )}
          {activeActivity.type === 'quiz' && (
            <AssignmentRunner
              summary={summary}
              className={className}
              classLevel={classLevel}
              soundEnabled={soundEnabled}
              onReward={shelf.onReward}
              onClose={stop}
              onFinished={onChanged}
            />
          )}
        </Suspense>
      )}
    </>
  );
};
