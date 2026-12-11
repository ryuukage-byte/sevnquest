import React, { useEffect, useMemo, useState } from 'react';
import { Award, BookOpen, CalendarDays, CheckCircle2, Flame, ShieldAlert, Bookmark } from 'lucide-react';
import type { PlayerStats } from '../../types/rpg';
import {
  buildDailyRecallPlan, buildExtraQuestions, clampWeeklySize, isWeeklyStartWindow, localDateOf, nextWeeklyOpening,
  planProgress, RECALL_PLAN_LIMITS, weeklyMaterialCounts, weeklyPeriodKey, WEEKLY_SIZE_OPTIONS,
  type RecallPlanKind, type RecallPlanQuestion, type RecallPlanState,
} from '../../engine/recall/plan';
import { POOL_LABEL } from '../../engine/recall/skillQuestions';
import { LEARN_THRESHOLD } from '../../engine/recall/learned';
import { RecallSession, type RecallSessionKind, type RecallSessionProps } from './RecallSession';
import { useAccess } from '../../state/entitlement';
import { safeGetItem, safeSetItem } from '../../utils/storage';

type RecallStats = Pick<PlayerStats, 'itemMastery' | 'userDecks' | 'targetJlpt' | 'recallPlans' | 'weeklyRecallSize'>;

interface RecallModuleProps {
  stats: RecallStats;
  playerMp: number;
  playerInt: number;
  onUseMp?: (amount: number) => boolean;
  /** Buat rencana periode sekarang bila belum ada (harian: hari ini; mingguan: periode Jumat malam). */
  onEnsurePlan: (kind: RecallPlanKind, weeklySize?: number) => void;
  onAnswer: RecallSessionProps['onAnswer'];
  onCompleteRecallSession: RecallSessionProps['onCompleteRecallSession'];
  onExit: () => void;
  soundEnabled?: boolean;
  furiganaEnabled?: boolean;
  /** Status sinkron cloud; rencana harian tidak dibuat selama progres masih dimuat. */
  syncStatus?: 'idle' | 'syncing' | 'synced' | 'error';
  /** true bila pemain sudah punya catatan mastery (pernah belajar sesuatu). */
  hasProgress?: boolean;
  /** Waktu acuan (uji). */
  now?: Date;
}

const DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const fmtOpening = (d: Date) => `${DAY_NAMES[d.getDay()]}, ${d.getDate()}/${d.getMonth() + 1} pukul ${String(d.getHours()).padStart(2, '0')}.00`;

/** Panel polos bertekstur washi + jahitan (pola standar layar Recall). */
const Panel: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <div className={`relative overflow-hidden w-full max-w-lg mx-auto p-6 sm:p-8 rounded-3xl panel panel-stitched border border-border-subtle text-center shadow-xl ${className}`}>
    <div className="skeuo-grain" />
    <div className="relative z-[2] space-y-5">{children}</div>
  </div>
);

const StateCard: React.FC<{ icon: React.ReactNode; title: string; body: React.ReactNode; children?: React.ReactNode }> = ({ icon, title, body, children }) => (
  <Panel>
    <div className="p-4 inline-flex rounded-full bg-gold/15 border border-border-subtle text-gold shadow-md">{icon}</div>
    <div>
      <h2 className="text-xl sm:text-2xl font-bold text-gold font-heading">{title}</h2>
      <div className="text-xs sm:text-sm text-text-secondary mt-1 space-y-1">{body}</div>
    </div>
    {children}
  </Panel>
);

function remainingOf(plan: RecallPlanState): RecallPlanQuestion[] {
  return plan.questions.filter(q => !(q.key in plan.results));
}

function poolSummary(plan: RecallPlanState): string {
  const c: Record<string, number> = {};
  for (const q of plan.questions) c[q.pool] = (c[q.pool] || 0) + 1;
  return (Object.keys(POOL_LABEL) as (keyof typeof POOL_LABEL)[])
    .filter(k => c[k])
    .map(k => `${POOL_LABEL[k]} ${c[k]}`)
    .join(' · ');
}

export const RecallModule: React.FC<RecallModuleProps> = ({
  stats, playerMp: _playerMp, playerInt, onUseMp, onEnsurePlan, onAnswer, onCompleteRecallSession, onExit,
  soundEnabled = true, furiganaEnabled = true, syncStatus = 'idle', hasProgress = true, now: nowProp,
}) => {
  const now = nowProp ?? new Date();
  const today = localDateOf(now);
  const weekKey = weeklyPeriodKey(now);
  const daily = stats.recallPlans?.daily?.periodKey === today ? stats.recallPlans.daily : undefined;
  const weekly = stats.recallPlans?.weekly?.periodKey === weekKey ? stats.recallPlans.weekly : undefined;
  const dailyProg = planProgress(daily);
  const weeklyProg = planProgress(weekly);
  const weeklyOpen = weekly ? !weeklyProg.done : isWeeklyStartWindow(now);

  // Pratinjau rencana harian (belum disimpan) untuk membedakan "kosong" dari "sedang disiapkan".
  const dailyPreview = useMemo(
    () => (daily ? null : buildDailyRecallPlan(stats, now)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [daily, stats.itemMastery, stats.userDecks, today],
  );

  const [mode, setMode] = useState<RecallPlanKind>(() =>
    (daily ? dailyProg.done || daily.questions.length === 0 : (dailyPreview?.plan.questions.length ?? 0) === 0) && weeklyOpen ? 'weekly' : 'daily');
  // Sesi aktif: soal dibekukan saat dimulai supaya jawaban (yang mengubah stats) tidak mengocok ulang layar.
  const [session, setSession] = useState<null | { kind: RecallSessionKind; questions: RecallPlanQuestion[]; answeredBefore: number; planTotal: number }>(null);

  // Rencana harian dibuat saat Recall dibuka (tidak selama progres cloud masih dimuat).
  useEffect(() => {
    if (syncStatus === 'syncing') return;
    onEnsurePlan('daily');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncStatus, today]);

  const { canAccessTier, openUpgrade } = useAccess();
  const startExtra = () => {
    // Gratis: 1 putaran Latihan Ekstra per hari; Full tanpa batas.
    if (!canAccessTier('full')) {
      const key = 'sevnquest_extra_recall_day';
      if (safeGetItem(key) === today) {
        openUpgrade({ requiredTier: 'full', label: 'Latihan Ekstra tanpa batas' });
        return;
      }
      safeSetItem(key, today);
    }
    const questions = buildExtraQuestions(stats, daily?.questions || []);
    if (questions.length > 0) setSession({ kind: 'extra', questions, answeredBefore: 0, planTotal: questions.length });
  };

  const startPlan = (plan: RecallPlanState) => {
    const questions = remainingOf(plan);
    if (questions.length === 0) return;
    setSession({ kind: plan.kind, questions, answeredBefore: plan.questions.length - questions.length, planTotal: plan.questions.length });
  };

  if (session) {
    return (
      <RecallSession
        key={`${session.kind}_${session.answeredBefore}_${session.questions[0]?.key}`}
        kind={session.kind}
        questions={session.questions}
        answeredBefore={session.answeredBefore}
        planTotal={session.planTotal}
        itemMastery={stats.itemMastery || {}}
        playerInt={playerInt}
        onUseMp={onUseMp}
        onAnswer={onAnswer}
        onCompleteRecallSession={onCompleteRecallSession}
        weeklyPeriodKey={session.kind === 'weekly' ? weekKey : undefined}
        onExit={() => setSession(null)}
        soundEnabled={soundEnabled}
        furiganaEnabled={furiganaEnabled}
      />
    );
  }

  const tabs = (
    <div className="w-full max-w-lg mx-auto grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-surface-inset border border-border-subtle text-xs">
      {(['daily', 'weekly'] as const).map(k => (
        <button
          key={k}
          onClick={() => setMode(k)}
          className={`px-3 py-2 rounded-xl font-bold transition-all flex items-center justify-center gap-1.5 ${
            mode === k ? 'seg-active text-gold' : 'text-text-secondary hover:text-text-primary'
          }`}
        >
          {k === 'daily' ? <Flame className="w-3.5 h-3.5" /> : <CalendarDays className="w-3.5 h-3.5" />}
          <span>{k === 'daily' ? 'Harian' : 'Mingguan'}</span>
          {k === 'weekly' && weeklyOpen && <span className="rpg-badge-reward">Buka</span>}
        </button>
      ))}
    </div>
  );

  const back = (
    <button onClick={onExit} className="rpg-btn rpg-btn-secondary w-full py-3.5 text-xs sm:text-sm font-heading">
      Kembali ke Beranda
    </button>
  );

  // ------------------------------------------------------------------ HARIAN
  const dailyView = (() => {
    if (!daily) {
      const previewCount = dailyPreview?.plan.questions.length ?? 0;
      if (syncStatus === 'syncing') {
        return <StateCard icon={<ShieldAlert className="w-10 h-10" />} title="MEMUAT PROGRESMU…" body="Sedang mengambil progres dari cloud. Recall disusun setelah selesai.">{back}</StateCard>;
      }
      if (previewCount === 0) {
        if (syncStatus === 'error') {
          return <StateCard icon={<ShieldAlert className="w-10 h-10" />} title="PROGRES BELUM TERMUAT" body="Sinkronisasi dengan cloud gagal, jadi Recall belum bisa disusun. Progresmu tidak hilang. Periksa koneksi lalu buka Recall lagi.">{back}</StateCard>;
        }
        return (
          <StateCard
            icon={hasProgress ? <CheckCircle2 className="w-10 h-10" /> : <BookOpen className="w-10 h-10" />}
            title={hasProgress ? 'BELUM ADA YANG PERLU DI-RECALL' : 'BELUM ADA MATERI DIULANG'}
            body={<>
              <p>Materi masuk Recall setelah ditulis {LEARN_THRESHOLD.writing}x dan dibolak-balik di flashcard {LEARN_THRESHOLD.flashcard}x, atau langsung bila kamu tandai (bookmark).</p>
              <p>Materi yang selesai dipelajari hari ini diuji besok.</p>
            </>}
          >
            {back}
          </StateCard>
        );
      }
      return <StateCard icon={<Flame className="w-10 h-10" />} title="MENYIAPKAN RECALL…" body={`${previewCount} soal disusun untuk hari ini.`}>{back}</StateCard>;
    }
    if (daily.questions.length === 0 || dailyProg.done) {
      const extraAvailable = buildExtraQuestions(stats, daily.questions).length > 0;
      return (
        <StateCard
          icon={<Award className="w-10 h-10" />}
          title={daily.questions.length === 0 ? 'BELUM ADA YANG PERLU DI-RECALL' : 'RECALL HARI INI TUNTAS'}
          body={daily.questions.length === 0
            ? <p>Belum ada materi yang memenuhi syarat sebelum hari ini. Materi yang kamu pelajari hari ini muncul di Recall besok.</p>
            : <p>{dailyProg.correct}/{dailyProg.total} benar. Materi berikutnya menunggu jadwal SRS besok.</p>}
        >
          {extraAvailable && (
            <button onClick={startExtra} className="rpg-btn rpg-btn-primary w-full py-3.5 text-xs sm:text-sm font-heading">
              Latihan Ekstra ({RECALL_PLAN_LIMITS.extraSize} soal materi lampau)
            </button>
          )}
          {back}
        </StateCard>
      );
    }
    return (
      <Panel>
        <div className="p-4 inline-flex rounded-full bg-gold/15 border border-border-subtle text-gold shadow-md"><Flame className="w-10 h-10" /></div>
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-bold text-gold font-heading">RECALL HARIAN</h2>
          <p className="text-xs sm:text-sm text-text-secondary">
            {dailyProg.answered > 0 ? `Lanjutkan: ${dailyProg.answered}/${dailyProg.total} soal sudah dijawab.` : `${dailyProg.total} soal hari ini.`}
          </p>
          <p className="text-[11px] text-text-muted font-mono">{poolSummary(daily)}</p>
        </div>
        <div className="p-3 rounded-2xl bg-surface-inset border border-dashed border-border-subtle text-[11px] text-text-secondary text-left space-y-1">
          <p>Materi kemarin diuji 4 cara: menulis, tebak bahasa Jepang, yomikata, dan tebak arti.</p>
          <p>Materi lampau 1 soal (jenis yang paling sering salah). Konjugasi selalu ada; membuat kalimat untuk pola minggu ini.</p>
        </div>
        <button onClick={() => startPlan(daily)} className="rpg-btn rpg-btn-primary w-full py-3.5 text-xs sm:text-sm font-heading">
          {dailyProg.answered > 0 ? 'Lanjutkan Recall' : 'Mulai Recall'}
        </button>
        {back}
      </Panel>
    );
  })();

  // ------------------------------------------------------------------ MINGGUAN
  const weeklyView = (() => {
    if (weekly && weeklyProg.done) {
      return (
        <StateCard icon={<Award className="w-10 h-10" />} title="RECALL MINGGUAN TUNTAS" body={<>
          <p>{weeklyProg.correct}/{weeklyProg.total} benar minggu ini.</p>
          <p>Recall Mingguan berikutnya dibuka {fmtOpening(nextWeeklyOpening(now))}.</p>
        </>}>{back}</StateCard>
      );
    }
    if (weekly) {
      return (
        <Panel>
          <div className="p-4 inline-flex rounded-full bg-gold/15 border border-border-subtle text-gold shadow-md"><CalendarDays className="w-10 h-10" /></div>
          <div className="space-y-1">
            <h2 className="text-xl sm:text-2xl font-bold text-gold font-heading">RECALL MINGGUAN</h2>
            <p className="text-xs sm:text-sm text-text-secondary">{weeklyProg.answered}/{weeklyProg.total} soal sudah dijawab.</p>
            <p className="text-[11px] text-text-muted font-mono">{poolSummary(weekly)}</p>
            <p className="text-[11px] text-text-muted">Bisa dilanjutkan sampai {fmtOpening(nextWeeklyOpening(now))}.</p>
          </div>
          <button onClick={() => startPlan(weekly)} className="rpg-btn rpg-btn-primary w-full py-3.5 text-xs sm:text-sm font-heading">
            {weeklyProg.answered > 0 ? 'Lanjutkan Recall Mingguan' : 'Mulai Recall Mingguan'}
          </button>
          {back}
        </Panel>
      );
    }
    const counts = weeklyMaterialCounts(stats);
    if (!isWeeklyStartWindow(now)) {
      return (
        <StateCard icon={<CalendarDays className="w-10 h-10" />} title="RECALL MINGGUAN" body={<>
          <p>Dibuka setiap malam Sabtu (Jumat pukul {RECALL_PLAN_LIMITS.weeklyOpenHour}.00) dan bisa dimulai sampai Minggu malam.</p>
          <p>Berikutnya: <strong className="text-text-primary">{fmtOpening(nextWeeklyOpening(now))}</strong>.</p>
          <p>Materi tersedia: {counts.bookmarked} ditandai · {counts.other} lainnya.</p>
        </>}>{back}</StateCard>
      );
    }
    return (
      <WeeklyIntro
        counts={counts}
        defaultSize={clampWeeklySize(stats.weeklyRecallSize)}
        onStart={size => onEnsurePlan('weekly', size)}
        back={back}
      />
    );
  })();

  return (
    <div className="w-full max-w-2xl mx-auto space-y-4 pb-6">
      {tabs}
      {mode === 'daily' ? dailyView : weeklyView}
    </div>
  );
};

const WeeklyIntro: React.FC<{
  counts: { bookmarked: number; other: number };
  defaultSize: number;
  onStart: (size: number) => void;
  back: React.ReactNode;
}> = ({ counts, defaultSize, onStart, back }) => {
  const [size, setSize] = useState(defaultSize);
  const [custom, setCustom] = useState(String(defaultSize));
  const isPreset = (WEEKLY_SIZE_OPTIONS as readonly number[]).includes(size);
  const totalMaterials = counts.bookmarked + counts.other;
  return (
    <Panel>
      <div className="p-4 inline-flex rounded-full bg-gold/15 border border-border-subtle text-gold shadow-md"><CalendarDays className="w-10 h-10" /></div>
      <div className="space-y-1">
        <h2 className="text-xl sm:text-2xl font-bold text-gold font-heading">RECALL MINGGUAN DIBUKA</h2>
        <p className="text-xs sm:text-sm text-text-secondary">Materi yang kamu tandai diuji lebih dulu, sisanya diisi materi lampau yang paling lemah.</p>
      </div>
      <div className="flex items-center justify-center gap-2 text-[11px] text-text-secondary">
        <Bookmark className="w-3.5 h-3.5 text-gold" />
        <span>{counts.bookmarked} ditandai · {counts.other} materi lain sudah dipelajari</span>
      </div>
      {totalMaterials === 0 ? (
        <p className="text-xs text-text-muted">Belum ada materi yang dipelajari atau ditandai. Tandai materi di Library atau latih sampai {LEARN_THRESHOLD.writing}x menulis + {LEARN_THRESHOLD.flashcard}x flashcard.</p>
      ) : (
        <>
          <div className="space-y-2 text-left">
            <span className="text-[11px] font-bold text-text-primary font-heading">Jumlah soal</span>
            <div className="grid grid-cols-4 gap-1.5">
              {WEEKLY_SIZE_OPTIONS.map(n => (
                <button
                  key={n}
                  onClick={() => { setSize(n); setCustom(String(n)); }}
                  className={`py-2 rounded-xl text-xs font-bold font-mono border transition-all ${size === n ? 'seg-active text-gold border-border-primary' : 'bg-surface-inset text-text-secondary border-border-subtle'}`}
                >
                  {n}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-[11px] text-text-secondary">
              <span>Kustom</span>
              <input
                type="number"
                inputMode="numeric"
                min={RECALL_PLAN_LIMITS.weeklyMinSize}
                max={RECALL_PLAN_LIMITS.weeklyMaxSize}
                value={custom}
                onChange={e => { setCustom(e.target.value); const v = Number(e.target.value); if (Number.isFinite(v) && v > 0) setSize(clampWeeklySize(v)); }}
                className={`w-24 px-2 py-1.5 rounded-lg bg-surface-inset border text-text-primary font-mono ${!isPreset ? 'border-border-primary' : 'border-border-subtle'}`}
              />
              <span className="text-text-muted">({RECALL_PLAN_LIMITS.weeklyMinSize}–{RECALL_PLAN_LIMITS.weeklyMaxSize})</span>
            </label>
            <p className="text-[11px] text-text-muted">Jumlah soal bisa lebih sedikit bila materimu belum cukup untuk {size} soal.</p>
          </div>
          <button onClick={() => onStart(size)} className="rpg-btn rpg-btn-primary w-full py-3.5 text-xs sm:text-sm font-heading">
            Siapkan {size} Soal
          </button>
        </>
      )}
      {back}
    </Panel>
  );
};
