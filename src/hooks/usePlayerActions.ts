/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import confetti from 'canvas-confetti';
import type { PlayerStats, StageClearData, Mission, DeckItemCategory, UserDeck } from '../types/rpg';
import { calculateMaxHp, calculateMaxMp } from '../data/tiers';
import { getEffectiveTier, getJlptLevelForTierIndex } from '../utils/ascension';
import { INITIAL_DAILY_MISSIONS, INITIAL_WEEKLY_MISSIONS } from '../data/missions';
import { createDefaultBookmarkDeck, toggleBookmarkItem, toggleItemInDeck, DEFAULT_BOOKMARK_DECK_ID } from '../utils/decks';
import { playSound } from '../utils/audio';
import { recordItemAttempt, recordItemInteraction, buildSmartRecallQueue, hasBeenRecallTested } from '../utils/mastery';
import { recordRecallAnswer, recordRecallSession } from '../engine/recall/session';
import { applyRecallAnswer, ensureRecallPlan, clampWeeklySize, recallOverview, type RecallPlanKind, type RecallPlanQuestion } from '../engine/recall/plan';
import { recordStudyActivity } from '../utils/activity';
import { safeSetItem } from '../utils/storage';
import { getTodayLocalDate, getLocalIsoWeekId } from '../utils/time';
import { advanceDailyMissions, advanceWeeklyMissions, syncStreakMission, type MissionCategory } from '../state/missions';
import { touchActiveDay } from '../state/streak';
import { awardExp, LEGACY_META } from '../engine/reward/awardExp';
import { REWARD_POLICY } from '../engine/reward/policy';
import { sendScoreEvent, resetMyLeaderboard } from '../lib/supabase';
import type { RewardDecision, RewardMeta, StudyCompleteResult } from '../engine/reward/types';
import { getGameOverHp, HP_POTION_ID } from '../utils/recovery';
import { DEFAULT_STATS } from '../state/defaultStats';
import { canonicalEntityId } from '../state/canonicalizeStats';
import { STORAGE_KEY_SIGNATURE } from '../state/storageKeys';
import {
  applyStudyToStats, getStudyMissionAdvances, resolveStudyInteraction, inferStudyRewardMeta, isSessionAggregateId,
} from '../state/playerProgress';
import { consumePendingErrors } from '../utils/errorClassifier';
import { KOTOBA_DATABASE } from '../data/kotoba';
import { KANJI_DATABASE } from '../data/kanji';
import { BUNPOU_DATABASE } from '../data/bunpou';
import type { TabType } from '../components/layout/BottomNavigation';
import { createPlan, ensureToday, markClaimed, markDungeonDone, dayProgress, GUIDED_REWARDS } from '../engine/curriculum/curriculum';
import { getCurriculum } from '../engine/curriculum/sources';
import type { GuidedMissionKey, GuidedProfile } from '../engine/curriculum/types';

interface Params {
  stats: PlayerStats;
  setStats: Dispatch<SetStateAction<PlayerStats>>;
  dailyMissions: Mission[];
  setDailyMissions: Dispatch<SetStateAction<Mission[]>>;
  setWeeklyMissions: Dispatch<SetStateAction<Mission[]>>;
  setStageProgress: Dispatch<SetStateAction<Record<string, StageClearData>>>;
  setIsRecallActive: Dispatch<SetStateAction<boolean>>;
  setActiveTab: Dispatch<SetStateAction<TabType>>;
  showToast: (message: string, ms?: number) => void;
}

/** Handler aksi pemain (reward, misi, mastery, stage, atribut, reset, bookmark). Dipindah dari App.tsx. */
export function usePlayerActions({
  stats, setStats, dailyMissions, setDailyMissions, setWeeklyMissions, setStageProgress,
  setIsRecallActive, setActiveTab,
  showToast,
}: Params) {
// Give EXP & Gold reward directly (pure base EXP, respects JLPT Ascension gates)
  const capNotified = useRef(new Set<string>());

  const handleRewardPlayer = (expGained: number, goldGained: number = 0, meta: RewardMeta = LEGACY_META): RewardDecision => {
    const req = { ...meta, exp: expGained, gold: goldGained };
    // Pratinjau terhadap snapshot render: untuk toast level-up dan nilai kembalian ke UI. Keputusan RESMI
    // (idempotency/batas/ledger) diambil di dalam updater di bawah terhadap state terbaru.
    const preview = awardExp(stats, req);
    if (preview.decision.granted && preview.stats.level > stats.level) {
      playSound('levelup', stats.soundEnabled);
      showToast(`Naik ke Level ${preview.stats.level}! +${preview.stats.unallocatedPoints - (stats.unallocatedPoints || 0)} poin atribut`, 4000);
    }
    setStats(prev => awardExp(prev, req).stats);
    // Beri tahu sekali per keluarga per sesi halaman saat batas EXP harian tercapai (latihan tetap tercatat).
    const family = REWARD_POLICY[req.source]?.family;
    const d = preview.decision;
    if (family && (d.capped || d.reason === 'daily_cap') && !capNotified.current.has(family)) {
      capNotified.current.add(family);
      showToast(`Batas EXP harian untuk mode ini tercapai. Latihan tetap tercatat; EXP lanjut besok.`, 5000);
    }
    return preview.decision;
  };

  const advanceMissions = (
    category: MissionCategory,
    amount: number = 1,
    extra?: { isPerfect?: boolean; streakCount?: number }
  ) => {
    setDailyMissions(prev => advanceDailyMissions(prev, category, amount));
    setWeeklyMissions(prev => advanceWeeklyMissions(prev, category, amount, extra));
  };

  // Misi streak mingguan mengikuti streak belajar (state/streak.ts); dihitung ulang saat streak berubah.
  useEffect(() => {
    const now = new Date();
    setWeeklyMissions(prev => syncStreakMission(prev, stats, getTodayLocalDate(), now));
  }, [stats.streakDays, stats.lastActiveDate]);

  // Universal Study Activity Completion Handler (Works across Stages, Library, Decks, & Practice)
  const handleStudyComplete = (
    moduleId: 'bunpou' | 'kotoba' | 'kanji' | 'dokkai' | 'choukai' | 'boss' | 'questions' | 'tryOuts',
    expGained: number,
    goldGained: number,
    itemId?: string,
    score?: number,
    total?: number,
    interactionTypeOverride?: 'writing' | 'flashcard' | 'quiz',
    rewardMeta?: RewardMeta
  ): StudyCompleteResult => {
    // ID kanonik: alias lama / karakter kanji tidak boleh membuat record mastery ganda.
    if (itemId) itemId = canonicalEntityId(itemId);
    // Jenis kesalahan dari sesi kuis yang baru selesai (sekali pakai; kosong untuk mode tanpa kuis)
    const detectedErrors = consumePendingErrors();
    const interaction = resolveStudyInteraction(moduleId, interactionTypeOverride);
    let rewardDecision: RewardDecision | undefined;
    if (expGained > 0 || goldGained > 0) {
      // Pemanggil boleh menyebut sumber; bila tidak, dikenali dari ID/interaksi (dungeon_/drill_/menulis).
      const meta: RewardMeta = rewardMeta ?? inferStudyRewardMeta(moduleId, interaction, itemId);
      rewardDecision = handleRewardPlayer(expGained, goldGained, meta);
    }

    for (const adv of getStudyMissionAdvances({ moduleId, interaction, score, total, itemId })) {
      advanceMissions(adv.category, adv.amount, adv.extra);
    }

    // score/total undefined = tidak ada penilaian (mis. flashcard): dicatat sebagai latihan, bukan attempt.
    setStats(prev => applyStudyToStats(prev, { moduleId, itemId, score, total, interaction, detectedErrors }));

    // Skor arena mingguan: satu jawaban bernilai (bukan menulis; kanvas mengirim 'kanji_write' sendiri) = satu event.
    // Server membatasi 40 event/menit dan mengabaikan duplikat 10 dtk; tamu diabaikan di sendScoreEvent.
    if (itemId && !isSessionAggregateId(moduleId, itemId) && score !== undefined && total === 1 && interaction !== 'writing') {
      void sendScoreEvent('quiz_answer', itemId, score >= 1);
    }
    return rewardDecision;
  };

  // Lightweight Item Interaction Handler (Flashcard flip, Quick Kanji draw, Bunpou practice)
  const handleRecordItemInteraction = useCallback((
    itemId: string,
    category: 'bunpou' | 'kotoba' | 'kanji' | 'dokkai' | 'choukai',
    interactionType: 'view' | 'writing' | 'flashcard' | 'quiz',
    success: boolean = true
  ) => {
    itemId = canonicalEntityId(itemId);
    setStats(prev => {
      const currentItem = prev.itemMastery ? prev.itemMastery[itemId] : undefined;
      const updatedRecord = recordItemInteraction(
        currentItem,
        itemId,
        category,
        interactionType,
        success,
        'library'
      );
      // Event ganda (re-render / StrictMode) mengembalikan record yang sama: tidak ada perubahan state.
      if (updatedRecord === currentItem) return prev;
      const updatedMastery = {
        ...(prev.itemMastery || {}),
        [itemId]: updatedRecord
      };
      // Antrean Recall adalah turunan itemMastery: harus dihitung ulang di sini juga, kalau tidak
      // interaksi Library baru muncul di Recall setelah refresh.
      let recallQueue = prev.recallQueue || [];
      try { recallQueue = buildSmartRecallQueue(updatedMastery); } catch (e) { console.warn('Failed to update recall queue', e); }
      let newStats: PlayerStats = {
        ...prev,
        itemMastery: updatedMastery,
        recallQueue
      };

      if (interactionType === 'view') {
        // Paparan bukan aktivitas belajar: tidak masuk statistik studi.
      } else if (interactionType === 'writing') {
        newStats = recordStudyActivity(newStats, 'kanjiWriting', itemId, 1);
      } else if (interactionType === 'flashcard') {
        newStats = recordStudyActivity(newStats, 'flashcards', itemId, 1);
      } else if (interactionType === 'quiz') {
        newStats = recordStudyActivity(newStats, category === 'bunpou' ? 'bunpou' : 'questions', itemId, 1);
      }

      return newStats;
    });
  }, []);

  // Hasil lantai Tower -> mastery/SRS & activity. masteryGain = { itemId: totalDelta }; delta > 0 = benar.
  // ID yang bukan materi (mis. "round_2_INSCRIPTION") dilewati.
  const handleTowerMastery = useCallback((masteryGain: Record<string, number>) => {
    setStats(prev => {
      let mastery = prev.itemMastery || {};
      let next: PlayerStats = prev;
      let changed = false;
      for (const [rawId, delta] of Object.entries(masteryGain || {})) {
        const id = canonicalEntityId(rawId);
        const category: 'kotoba' | 'kanji' | 'bunpou' | null =
          KOTOBA_DATABASE[id] ? 'kotoba' : KANJI_DATABASE[id] ? 'kanji' : BUNPOU_DATABASE[id] ? 'bunpou' : null;
        if (!category) continue;
        mastery = { ...mastery, [id]: recordItemInteraction(mastery[id], id, category, 'quiz', delta > 0) };
        next = recordStudyActivity(next, 'questions', id, 1);
        changed = true;
      }
      if (!changed) return prev;
      let recallQueue = next.recallQueue || [];
      try { recallQueue = buildSmartRecallQueue(mastery); } catch (e) { console.warn('Failed to update recall queue', e); }
      return { ...next, itemMastery: mastery, recallQueue };
    });
  }, []);

  // Launch targeted remediation recall directly from diagnostic
  const handleStartRemediationRecall = (_itemIds: string[]) => {
    setIsRecallActive(true);
  };

  // Recall handlers
  const handleItemReviewed = (
    itemId: string,
    category: 'bunpou' | 'kotoba' | 'kanji' | 'dokkai' | 'choukai',
    isCorrect: boolean,
    interactionType: 'writing' | 'flashcard' | 'quiz' = 'quiz'
  ) => {
    itemId = canonicalEntityId(itemId);
    void sendScoreEvent('quiz_answer', itemId, isCorrect);
    setStats(prev => {
      const currentMastery = { ...(prev.itemMastery || {}) };
      const existing = currentMastery[itemId];
      const updated = recordItemAttempt(
        existing,
        itemId,
        category,
        isCorrect ? 7 : 4,
        7,
        undefined,
        false,
        interactionType,
        'recall'
      );
      currentMastery[itemId] = updated;
      return touchActiveDay({
        ...prev,
        itemMastery: currentMastery,
        recallQueue: buildSmartRecallQueue(currentMastery),
        // Kuota harian: jawaban ini + apakah materinya baru pertama kali diuji (dihitung dari record SEBELUM dijawab).
        recallDaily: recordRecallAnswer(prev.recallDaily, getTodayLocalDate(), !existing || !hasBeenRecallTested(existing))
      }, getTodayLocalDate());
    });
  };

  // Rencana Recall (harian / mingguan): dibuat sekali per periode lalu disimpan di stats.
  const handleEnsureRecallPlan = (kind: RecallPlanKind, weeklySize?: number) => {
    setStats(prev => {
      const sized = weeklySize !== undefined ? { ...prev, weeklyRecallSize: clampWeeklySize(weeklySize) } : prev;
      return ensureRecallPlan(sized, kind, { weeklySize: sized.weeklyRecallSize });
    });
  };

  // Satu jawaban Recall. Hasil SRS materi dicatat sekali setelah semua soal materi itu di rencana terjawab.
  const handleRecallPlanAnswer = (kind: RecallPlanKind | 'extra', question: RecallPlanQuestion, isCorrect: boolean) => {
    if (question.itemId) void sendScoreEvent('quiz_answer', canonicalEntityId(question.itemId), isCorrect);
    setStats(prev => {
      const next = applyRecallAnswer(prev, kind, question, isCorrect);
      return next === prev ? prev : touchActiveDay(next, getTodayLocalDate());
    });
  };

  const handleCompleteRecallSession = (
    totalReviewed: number, correctCount: number, expGained: number, goldGained: number,
    opts?: { sessionKey?: string; partial?: boolean; extra?: boolean; weeklyBonus?: { periodKey: string; exp: number; gold: number } }
  ) => {
    handleRewardPlayer(expGained, goldGained, {
      source: opts?.extra ? 'recall_extra' : 'recall_session',
      ...(opts?.sessionKey ? { eventKey: opts.sessionKey } : {}),
      note: `${correctCount}/${totalReviewed} benar${opts?.partial ? ' (sesi ditinggalkan)' : ''}`,
    });
    // Bonus menuntaskan Recall Mingguan: sekali per periode (Jumat pembukaannya).
    if (opts?.weeklyBonus && !opts.partial) {
      handleRewardPlayer(opts.weeklyBonus.exp, opts.weeklyBonus.gold, {
        source: 'recall_weekly',
        ref: opts.weeklyBonus.periodKey,
        note: 'Recall Mingguan tuntas',
      });
    }

    advanceMissions('kotoba', Math.min(5, totalReviewed));
    if (correctCount > 0) {
      advanceMissions('quiz', correctCount);
    }

    // Sesi yang ditinggalkan di tengah tidak dihitung sebagai sesi selesai.
    if (!opts?.partial) {
      setStats(prev => ({ ...prev, recallDaily: recordRecallSession(prev.recallDaily, getTodayLocalDate()) }));
    }
    // Layar ringkasan sesi (RecallModule) ditutup lewat tombolnya (onExit); menutup di sini membuatnya tak pernah terlihat.
  };

  // Mana usage helper (e.g. for quiz hints)
  const handleUseMp = (amount: number): boolean => {
    if (stats.mp >= amount) {
      setStats(prev => ({ ...prev, mp: prev.mp - amount }));
      return true;
    }
    return false;
  };

  // Attribute Point allocation inside CharacterStatusModal
  const handleAllocateStat = (statName: 'str' | 'agi' | 'int' | 'vit') => {
    if (stats.unallocatedPoints <= 0) return;
    playSound('coin', stats.soundEnabled);

    setStats(prev => {
      const updated = {
        ...prev,
        [statName]: prev[statName] + 1,
        unallocatedPoints: prev.unallocatedPoints - 1,
      };
      updated.maxHp = calculateMaxHp(updated.level, updated.vit);
      updated.maxMp = calculateMaxMp(updated.level, updated.int);
      return updated;
    });
  };

  // Handle Ascension across JLPT tiers
  const handleAscendTier = (targetTierIndex: number, _targetJlpt: string | null) => {
    playSound('levelup', stats.soundEnabled);
    try {
      confetti({
        particleCount: 120,
        spread: 90,
        origin: { y: 0.6 }
      });
    } catch (e) {
      console.log('Confetti effect failed', e);
    }

    setStats(prev => {
      const currentJlpt = getJlptLevelForTierIndex(prev.tierIndex ?? 0);
      const existingAscended = prev.ascendedLevels || [];
      const updatedAscended = Array.from(new Set([...existingAscended, currentJlpt as any]));

      const candidateStats: PlayerStats = {
        ...prev,
        tierIndex: targetTierIndex,
        ascendedLevels: updatedAscended as ('N5' | 'N4' | 'N3' | 'N2' | 'N1')[],
        tierPromotionGated: false,
        gatedReason: undefined,
      };

      const { effectiveTierIndex } = getEffectiveTier(candidateStats);
      candidateStats.tierIndex = Math.max(targetTierIndex, effectiveTierIndex);

      return candidateStats;
    });
  };



  // Claim Mission Reward
  const handleClaimMission = (mission: Mission) => {
    if (mission.claimed) return;
    if (!mission.completed && (mission.progress || 0) < mission.target) return;

    // Identitas klaim = misi + periode (hari / minggu ISO): klik ganda atau klaim ulang tidak dibayar dua kali.
    const period = mission.type === 'daily' ? getTodayLocalDate() : getLocalIsoWeekId();
    const decision = handleRewardPlayer(mission.rewardExp, mission.rewardGold, {
      source: 'mission_claim',
      ref: `${mission.id}:${period}`,
      note: mission.title,
    });
    const alreadyPaid = !decision.granted && decision.reason !== 'empty';
    if (mission.rewardGems && !alreadyPaid) {
      setStats(prev => ({ ...prev, gems: prev.gems + (mission.rewardGems || 0) }));
    }

    if (dailyMissions.some(m => m.id === mission.id)) {
      setDailyMissions(prev =>
        prev.map(m => (m.id === mission.id ? { ...m, claimed: true } : m))
      );
    } else {
      setWeeklyMissions(prev =>
        prev.map(m => (m.id === mission.id ? { ...m, claimed: true } : m))
      );
    }
  };

  // Guided Learning: mulai / ganti program. Kurikulum diturunkan dari profil; yang disimpan hanya profil + misi hari ini.
  const handleStartGuidedPlan = useCallback((profile: GuidedProfile) => {
    setStats(prev => {
      const today = getTodayLocalDate();
      const curriculum = getCurriculum(profile);
      const plan = createPlan(profile, today, curriculum, prev.itemMastery);
      return {
        ...prev,
        guidedPlan: ensureToday(plan, curriculum, prev.itemMastery, today, { studyStats: prev.studyStats, dueCount: recallOverview(prev).dailyTotal }),
      };
    });
  }, []);

  // Dihentikan = disimpan sebagai penanda (bukan dihapus) supaya sinkronisasi cloud tidak menghidupkannya lagi.
  const handleStopGuidedPlan = useCallback(() => {
    setStats(prev => (prev.guidedPlan
      ? { ...prev, guidedPlan: { ...prev.guidedPlan, status: 'stopped', updatedAt: new Date().toISOString() } }
      : prev));
  }, []);

  // Klaim misi kurikulum: sekali per misi per hari (dijaga ledger `mission_claim`, berlaku lintas perangkat).
  const handleClaimGuidedMission = (key: GuidedMissionKey) => {
    const day = stats.guidedPlan?.today;
    if (!day || day.date !== getTodayLocalDate() || day.claimed[key]) return;
    const mission = dayProgress(day, stats.itemMastery, stats.recallDaily, stats.studyStats).missions.find(m => m.key === key);
    if (!mission?.complete) return;
    const reward = GUIDED_REWARDS[key];
    handleRewardPlayer(reward.exp, reward.gold, {
      source: 'mission_claim',
      ref: `guided_${key}:${day.date}`,
      note: `Misi kurikulum: ${key}`,
    });
    setStats(prev => (prev.guidedPlan ? { ...prev, guidedPlan: markClaimed(prev.guidedPlan, key, day.date) } : prev));
  };

  // Dungeon Harian ditamatkan: status disimpan di rencana (ikut sinkron cloud) agar misinya bisa diklaim.
  const handleCompleteGuidedDungeon = useCallback((date: string) => {
    setStats(prev => (prev.guidedPlan ? { ...prev, guidedPlan: markDungeonDone(prev.guidedPlan, date) } : prev));
  }, []);

  // Reset Progress
  const handleGameOver = () => {
    playSound('wrong', stats.soundEnabled);
    // Kekalahan punya konsekuensi: HP tersisa minimal. Pulihkan lewat Potion atau Istirahat di Dojo
    // (Profil Karakter). Auto-heal hanya aktif saat pengembangan.
    setStats(prev => ({ ...prev, hp: import.meta.env.DEV ? prev.maxHp : getGameOverHp(prev.maxHp) }));
    showToast('HP habis! Gunakan Potion atau Istirahat di Dojo (Profil Karakter) untuk memulihkan HP.', 6000);
  };

  const handleHpDamage = (amount: number) => {
    setStats(prev => ({ ...prev, hp: Math.max(0, prev.hp - amount) }));
  };

  const handleResetData = () => {
    // userId dipertahankan: identitas leaderboard/cloud tidak boleh hilang saat progres di-reset,
    // dan autosave (yang membutuhkan userId) akan menimpa save cloud dengan state yang sudah bersih.
    setStats(prev => ({
      ...DEFAULT_STATS,
      userId: prev.userId,
      lastStudyDate: getTodayLocalDate(),
      userDecks: [createDefaultBookmarkDeck()],
    }));
    setStageProgress({});
    setDailyMissions(INITIAL_DAILY_MISSIONS);
    setWeeklyMissions(INITIAL_WEEKLY_MISSIONS);
    setIsRecallActive(false);
    setActiveTab('home');
    playSound('click', true);
    // Leaderboard tidak pernah turun lewat sinkron biasa; nolkan lewat RPC khusus milik sendiri.
    void resetMyLeaderboard().then(ok => {
      if (!ok) showToast('Progres direset, tetapi leaderboard belum ikut ter-reset. Coba lagi saat online.', 6000);
    });
  };

  // Handle Name Update
  const handleUpdateName = (newName: string) => {
    const trimmed = newName.trim().slice(0, 30);
    if (!trimmed) return;
    setStats(prev => ({ ...prev, playerName: trimmed }));
  };

  // Handle Player Signature / Bio Motto Update
  const handleUpdateSignature = (newSignature: string) => {
    const trimmed = newSignature.trim().slice(0, 60);
    safeSetItem('nihongo_quest_player_signature', trimmed);
    setStats(prev => ({ ...prev, signature: trimmed }));
  };

  const handleToggleBookmark = useCallback((id: string, category: DeckItemCategory, notes?: string, targetDeckId?: string) => {
    setStats(prev => {
      let updatedDecks: UserDeck[];
      if (targetDeckId && targetDeckId !== DEFAULT_BOOKMARK_DECK_ID) {
        const { userDecks } = toggleItemInDeck(prev.userDecks, targetDeckId, id, category, notes);
        updatedDecks = userDecks;
      } else {
        const { userDecks } = toggleBookmarkItem(prev.userDecks, id, category, notes);
        updatedDecks = userDecks;
      }
      return { ...prev, userDecks: updatedDecks };
    });
  }, []);

  // Pembaruan deck dari semua tab. Persistensi lokal & cloud ditangani efek debounce + flush di atas,
  // bukan di dalam updater state.
  const handleUpdateDecks = useCallback((updatedDecks: UserDeck[]) => {
    setStats(prev => ({ ...prev, userDecks: updatedDecks }));
  }, []);

  return {
    handleRewardPlayer, advanceMissions, handleStudyComplete, handleRecordItemInteraction, handleTowerMastery,
    handleStartRemediationRecall, handleItemReviewed, handleCompleteRecallSession,
    handleEnsureRecallPlan, handleRecallPlanAnswer,
    handleUseMp, handleAllocateStat, handleAscendTier, handleClaimMission, handleGameOver, handleHpDamage,
    handleResetData, handleUpdateName, handleUpdateSignature, handleToggleBookmark,
    handleUpdateDecks,
    handleStartGuidedPlan, handleStopGuidedPlan, handleClaimGuidedMission, handleCompleteGuidedDungeon,
  };
}
