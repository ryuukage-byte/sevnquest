import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import './src/index.css';
import { GuidedMissionsPanel } from './src/components/missions/GuidedMissionsPanel';
import { createPlan, ensureToday } from './src/engine/curriculum/curriculum';
import { getCurriculum } from './src/engine/curriculum/sources';
import { getTodayLocalDate } from './src/utils/time';
const profile = { mode: 'time', currentLevel: 'PEMULA', targetLevel: 'N2', durationDays: 120, minutesPerDay: 90, focus: 'balanced' } as any;
const cur = getCurriculum(profile);
const today = getTodayLocalDate();
let plan = ensureToday(createPlan(profile, today, cur, {}), cur, {}, today, {} as any)!;
plan = { ...plan, today: { ...plan.today!, dungeonDone: true } };
const mastery: any = {};
for (const id of [...plan.today!.kotoba, ...plan.today!.kanji, ...plan.today!.bunpou]) mastery[id] = { flashcardCount: 1, writingCount: 1, nextReviewDue: new Date(Date.now() + 864e5).toISOString() };
const noop = () => ({} as any);
function App() {
  const [stats] = useState<any>({ guidedPlan: plan, itemMastery: mastery, userDecks: [], studyStats: {}, soundEnabled: false });
  return <div className="max-w-2xl mx-auto p-3"><GuidedMissionsPanel stats={stats} soundEnabled={false}
    onStartPlan={noop} onStopPlan={noop} onClaim={noop} onCompleteDungeon={noop} onStartRecall={noop} onExplore={noop} onOpenQuestions={noop}
    onRewardPlayer={noop} onCompleteStudyItem={noop} onRecordInteraction={noop} onToggleBookmark={noop} onUpdateDecks={noop} /></div>;
}
createRoot(document.getElementById('root')!).render(<App />);
