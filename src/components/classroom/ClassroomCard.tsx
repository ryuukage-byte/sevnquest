import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { School } from 'lucide-react';
import { useClassroomStatus } from '../../lib/classroom';
import { clearPendingJoinCode, peekPendingJoinCode } from '../../lib/classroomLaunch';
import { playSound } from '../../utils/audio';
import { CASTLE_TILE, CASTLE_TILE_LABEL } from '../home/castleTile';
import type { RewardHandler } from '../../engine/reward/types';
import type { UserDeck } from '../../types/rpg';
import { ShelfProvider, type StudyCompleteHandler } from './ShelfContext';

const ClassroomHub = lazy(() => import('./ClassroomHub').then(m => ({ default: m.ClassroomHub })));

interface ClassroomCardProps {
  playerName: string;
  soundEnabled?: boolean;
  onOpenAuth?: () => void;
  onRewardPlayer?: RewardHandler;
  userDecks?: UserDeck[];
  onUpdateDecks?: (decks: UserDeck[]) => void;
  onCompleteStudyItem?: StudyCompleteHandler;
  playerLevel?: number;
  playerTierIndex?: number;
}

/** Ubin "Kelas" di Castle. Lencana = jumlah tugas yang belum dikerjakan. */
export const ClassroomCard: React.FC<ClassroomCardProps> = ({ playerName, soundEnabled, onOpenAuth, onRewardPlayer, userDecks, onUpdateDecks, onCompleteStudyItem, playerLevel, playerTierIndex }) => {
  const status = useClassroomStatus();
  const [open, setOpen] = useState(false);
  const [joinCode, setJoinCode] = useState<string | null>(null);
  const askedAuth = useRef(false);

  // Dibuka lewat link ?kelas=KODE: setelah login, langsung tampilkan dialog gabung.
  useEffect(() => {
    if (!status.loaded) return;
    const pending = peekPendingJoinCode();
    if (!pending) return;
    if (status.signedIn) {
      clearPendingJoinCode();
      setJoinCode(pending);
      setOpen(true);
    } else if (!askedAuth.current) {
      askedAuth.current = true;
      onOpenAuth?.();
    }
  }, [status.loaded, status.signedIn, onOpenAuth]);

  const onClick = () => {
    if (!status.signedIn) {
      playSound('click', soundEnabled);
      onOpenAuth?.();
      return;
    }
    playSound('open_modal', soundEnabled);
    setJoinCode(null);
    setOpen(true);
  };

  const badge = status.pending;
  const label = !status.signedIn
    ? 'Kelas: masuk ke akun untuk membuka'
    : badge > 0 ? `Kelas: ${badge} tugas belum dikerjakan` : 'Kelas';

  return (
    <>
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        title={label}
        data-tour="castle-classroom"
        className={`${CASTLE_TILE} hover:bg-surface-elevated/40 cursor-pointer`}
      >
        <School className="w-[30px] h-[30px] text-gold" />
        <span className={`${CASTLE_TILE_LABEL} group-hover:text-gold transition-colors`}>Kelas</span>
        {badge > 0 && (
          <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-wine-accent text-white text-[10px] font-black leading-[18px]">
            {badge > 99 ? '99+' : badge}
          </span>
        )}
      </button>

      {open && (
        <ShelfProvider value={{ decks: userDecks, onUpdateDecks, onCompleteStudyItem, onReward: onRewardPlayer, playerLevel, playerTierIndex, soundEnabled }}>
        <Suspense fallback={null}>
          <ClassroomHub
            playerName={playerName}
            soundEnabled={soundEnabled}
            initialJoinCode={joinCode}
            onReward={onRewardPlayer}
            onClose={() => { setOpen(false); setJoinCode(null); }}
          />
        </Suspense>
        </ShelfProvider>
      )}
    </>
  );
};
