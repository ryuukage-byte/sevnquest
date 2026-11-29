import React, { useEffect, useState } from 'react';
import { KotobaLibraryView } from './KotobaLibraryView';
import { KanjiLibraryView } from './KanjiLibraryView';
import { BunpouLibraryView } from './BunpouLibraryView';
import { QuestionLibraryView } from './QuestionLibraryView';
import { DokkaiLibraryView } from './DokkaiLibraryView';
import { ChoukaiLibraryView } from './ChoukaiLibraryView';
import { WritingCompanionView } from './WritingCompanionView';
import { ExplainerView } from '../explainer/ExplainerView';
import { playSound } from '../../utils/audio';
import { UserDeck, DeckItemCategory } from '../../types/rpg';
import { ItemMasteryRecord } from '../../types/content';

export type LibraryTab = 'kotoba' | 'kanji' | 'bunpou' | 'dokkai' | 'choukai' | 'soal' | 'menulis' | 'explainer';

interface LibraryViewProps {
  soundEnabled?: boolean;
  itemMastery?: Record<string, ItemMasteryRecord>;
  onRewardPlayer?: (exp: number, gold: number) => void;
  onRecordStudy?: (category: 'tryOuts' | 'questions' | 'dokkai' | 'choukai' | 'bunpou' | 'bossBattles' | 'kanjiWriting' | 'flashcards', id: string, count?: number) => void;
  onRecordInteraction?: (
    itemId: string,
    category: 'bunpou' | 'kotoba' | 'kanji' | 'dokkai' | 'choukai',
    interactionType: 'view' | 'writing' | 'flashcard' | 'quiz',
    success?: boolean
  ) => void;
  onCompleteStudyItem?: (
    moduleId: 'bunpou' | 'kotoba' | 'kanji' | 'dokkai' | 'choukai' | 'boss' | 'questions' | 'tryOuts',
    expGained: number,
    goldGained: number,
    itemId?: string,
    score?: number,
    total?: number,
    interactionType?: 'writing' | 'flashcard' | 'quiz'
  ) => void;
  userDecks?: UserDeck[];
  onToggleBookmark?: (id: string, category: DeckItemCategory, notes?: string, targetDeckId?: string) => void;
  onUpdateDecks?: (decks: UserDeck[]) => void;
  /** Permintaan membuka tab tertentu dari luar (mis. misi evaluasi kurikulum -> Soal). `n` berubah tiap permintaan. */
  tabRequest?: { tab: LibraryTab; n: number };
}


export const LibraryView: React.FC<LibraryViewProps> = ({
  soundEnabled = true,
  itemMastery,
  onRewardPlayer,
  onRecordStudy,
  onRecordInteraction,
  onCompleteStudyItem,
  userDecks,
  onToggleBookmark,
  onUpdateDecks,
  tabRequest,
}) => {
  const [libraryTab, setLibraryTab] = useState<LibraryTab>(tabRequest?.tab ?? 'kotoba');
  const [visitedTabs, setVisitedTabs] = useState<Record<LibraryTab, boolean>>({
    kotoba: true,
    kanji: false,
    bunpou: false,
    dokkai: false,
    choukai: false,
    soal: false,
    menulis: false,
    explainer: false,
  });

  useEffect(() => {
    if (!tabRequest) return;
    setLibraryTab(tabRequest.tab);
    setVisitedTabs(prev => (prev[tabRequest.tab] ? prev : { ...prev, [tabRequest.tab]: true }));
  }, [tabRequest?.n]);

  const handleTabChange = (tab: LibraryTab) => {
    setLibraryTab(tab);
    setVisitedTabs(prev => (prev[tab] ? prev : { ...prev, [tab]: true }));
    playSound('click', soundEnabled);
  };

  return (
    <div className="w-full max-w-6xl xl:max-w-none mx-auto space-y-6 animate-fade-in pb-16">
      {/* Clean Header & 4 Grimoire Volume Tabs */}
      <div className="panel panel-stitched p-5 sm:p-6 rounded-3xl space-y-4 shadow-sm border border-border-subtle">
        <div className="flex flex-col lg:flex-row items-center justify-between gap-5">
          <div className="text-center lg:text-left space-y-1 min-w-0 lg:min-w-[16rem]">
            <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-text-muted">
              Pustaka Referensi JLPT & Identity Architecture
            </span>
            <h1 className="text-xl sm:text-2xl font-bold text-text-primary font-heading tracking-wide">
              Perpustakaan & Grimoire Bahasa Jepang
            </h1>
            <p className="text-xs sm:text-sm text-text-secondary font-medium">
              Ensiklopedia terpadu: Kosakata, Kanji, Pola Kalimat, Dokkai, Choukai, Bank Soal, dan Writing Companion berstandar resmi JLPT (N5〜N1)
            </p>
          </div>

          {/* Volume Tab Switcher */}
          <div data-tour="library-tabs" className="book-tab-nav flex-wrap justify-center sm:justify-start min-w-0">
            {/* Jilid I: Kosakata */}
            <button
              onClick={() => handleTabChange('kotoba')}
              className={`book-tab-btn ${
                libraryTab === 'kotoba' ? 'active' : 'inactive'
              }`}
            >
              <div className="w-6 h-6 rounded-lg bg-surface-inset border border-border-subtle flex items-center justify-center text-xs font-jp font-bold text-text-primary">
                語
              </div>
              <div className="text-left">
                <span className="block text-xs leading-none font-bold">Kosakata</span>
                <span className="text-[10px] opacity-70 font-mono">Jilid I</span>
              </div>
            </button>

            {/* Jilid II: Kanji */}
            <button
              onClick={() => handleTabChange('kanji')}
              className={`book-tab-btn ${
                libraryTab === 'kanji' ? 'active' : 'inactive'
              }`}
            >
              <div className="w-6 h-6 rounded-lg bg-surface-inset border border-border-subtle flex items-center justify-center text-xs font-jp font-bold text-text-primary">
                字
              </div>
              <div className="text-left">
                <span className="block text-xs leading-none font-bold">Kanji</span>
                <span className="text-[10px] opacity-70 font-mono">Jilid II</span>
              </div>
            </button>

            {/* Jilid III: Tata Bahasa */}
            <button
              onClick={() => handleTabChange('bunpou')}
              className={`book-tab-btn ${
                libraryTab === 'bunpou' ? 'active' : 'inactive'
              }`}
            >
              <div className="w-6 h-6 rounded-lg bg-surface-inset border border-border-subtle flex items-center justify-center text-xs font-jp font-bold text-text-primary">
                文
              </div>
              <div className="text-left">
                <span className="block text-xs leading-none font-bold">Tata Bahasa</span>
                <span className="text-[10px] opacity-70 font-mono">Jilid III</span>
              </div>
            </button>

            {/* Jilid IV: Dokkai */}
            <button
              onClick={() => handleTabChange('dokkai')}
              className={`book-tab-btn ${
                libraryTab === 'dokkai' ? 'active' : 'inactive'
              }`}
            >
              <div className="w-6 h-6 rounded-lg bg-surface-inset border border-border-subtle flex items-center justify-center text-xs font-jp font-bold text-text-primary">
                読
              </div>
              <div className="text-left">
                <span className="block text-xs leading-none font-bold">Dokkai</span>
                <span className="text-[10px] opacity-70 font-mono">Jilid IV</span>
              </div>
            </button>

            {/* Jilid V: Choukai (Library YouTube) */}
            <button
              onClick={() => handleTabChange('choukai')}
              className={`book-tab-btn ${
                libraryTab === 'choukai' ? 'active' : 'inactive'
              }`}
            >
              <div className="w-6 h-6 rounded-lg bg-surface-inset border border-border-subtle flex items-center justify-center text-xs font-jp font-bold text-text-primary">
                聴
              </div>
              <div className="text-left">
                <span className="block text-xs leading-none font-bold">Choukai</span>
                <span className="text-[10px] opacity-70 font-mono">Jilid V</span>
              </div>
            </button>

            {/* Jilid VI: Bank Soal JLPT */}
            <button
              onClick={() => handleTabChange('soal')}
              className={`book-tab-btn ${
                libraryTab === 'soal' ? 'active' : 'inactive'
              }`}
            >
              <div className="w-6 h-6 rounded-lg bg-surface-inset border border-border-subtle flex items-center justify-center text-xs font-jp font-bold text-text-primary">
                問
              </div>
              <div className="text-left">
                <span className="block text-xs leading-none font-bold">Bank Soal</span>
                <span className="text-[10px] opacity-70 font-mono">Jilid VI (JLPT)</span>
              </div>
            </button>
            {/* Jilid VII: Writing Companion (menyalin dengan tangan) */}
            <button
              onClick={() => handleTabChange('menulis')}
              className={`book-tab-btn ${
                libraryTab === 'menulis' ? 'active' : 'inactive'
              }`}
            >
              <div className="w-6 h-6 rounded-lg bg-surface-inset border border-border-subtle flex items-center justify-center text-xs font-jp font-bold text-text-primary">
                書
              </div>
              <div className="text-left">
                <span className="block text-xs leading-none font-bold">Menulis</span>
                <span className="text-[10px] opacity-70 font-mono">Jilid VII</span>
              </div>
            </button>
            {/* Jilid VIII: SevnExplainer (penjelasan visual interaktif) */}
            <button
              onClick={() => handleTabChange('explainer')}
              className={`book-tab-btn ${
                libraryTab === 'explainer' ? 'active' : 'inactive'
              }`}
            >
              <div className="w-6 h-6 rounded-lg bg-surface-inset border border-border-subtle flex items-center justify-center text-xs font-jp font-bold text-text-primary">
                説
              </div>
              <div className="text-left">
                <span className="block text-xs leading-none font-bold">Explainer</span>
                <span className="text-[10px] opacity-70 font-mono">Jilid VIII</span>
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* Active Grimoire Views with Lazy Keep-Alive for 0ms Tab Switching */}
      {visitedTabs.kotoba && (
        <div className={libraryTab === 'kotoba' ? 'block' : 'hidden'}>
          <KotobaLibraryView
            soundEnabled={soundEnabled}
            itemMastery={itemMastery}
            userDecks={userDecks}
            onToggleBookmark={onToggleBookmark}
            onUpdateDecks={onUpdateDecks}
            onRewardPlayer={onRewardPlayer}
            onRecordStudy={onRecordStudy as any}
            onRecordInteraction={onRecordInteraction}
            onCompleteStudyItem={onCompleteStudyItem}
          />
        </div>
      )}
      {visitedTabs.kanji && (
        <div className={libraryTab === 'kanji' ? 'block' : 'hidden'}>
          <KanjiLibraryView
            soundEnabled={soundEnabled}
            itemMastery={itemMastery}
            userDecks={userDecks}
            onToggleBookmark={onToggleBookmark}
            onUpdateDecks={onUpdateDecks}
            onRewardPlayer={onRewardPlayer}
            onRecordStudy={onRecordStudy as any}
            onRecordInteraction={onRecordInteraction}
            onCompleteStudyItem={onCompleteStudyItem}
          />
        </div>
      )}
      {visitedTabs.bunpou && (
        <div className={libraryTab === 'bunpou' ? 'block' : 'hidden'}>
          <BunpouLibraryView
            soundEnabled={soundEnabled}
            itemMastery={itemMastery}
            userDecks={userDecks}
            onToggleBookmark={onToggleBookmark}
            onUpdateDecks={onUpdateDecks}
            onRewardPlayer={onRewardPlayer}
            onRecordInteraction={onRecordInteraction}
            onCompleteStudyItem={onCompleteStudyItem}
          />
        </div>
      )}
      {visitedTabs.dokkai && (
        <div className={libraryTab === 'dokkai' ? 'block' : 'hidden'}>
          <DokkaiLibraryView
            soundEnabled={soundEnabled}
            onRewardPlayer={onRewardPlayer}
            onCompleteStudyItem={onCompleteStudyItem}
          />
        </div>
      )}
      {visitedTabs.choukai && (
        <div className={libraryTab === 'choukai' ? 'block' : 'hidden'}>
          <ChoukaiLibraryView soundEnabled={soundEnabled} itemMastery={itemMastery} onRecordInteraction={onRecordInteraction} />
        </div>
      )}
      {visitedTabs.soal && (
        <div className={libraryTab === 'soal' ? 'block' : 'hidden'}>
          <QuestionLibraryView
            soundEnabled={soundEnabled}
            userDecks={userDecks}
            onUpdateDecks={onUpdateDecks}
            onRecordInteraction={onRecordInteraction}
            onRewardPlayer={onRewardPlayer}
            onRecordStudy={onRecordStudy as any}
            onCompleteStudyItem={onCompleteStudyItem}
          />
        </div>
      )}
      {visitedTabs.menulis && (
        <div className={libraryTab === 'menulis' ? 'block' : 'hidden'}>
          <WritingCompanionView soundEnabled={soundEnabled} />
        </div>
      )}
      {visitedTabs.explainer && (
        <div className={libraryTab === 'explainer' ? 'block' : 'hidden'}>
          <ExplainerView soundEnabled={soundEnabled} />
        </div>
      )}
    </div>
  );
};
