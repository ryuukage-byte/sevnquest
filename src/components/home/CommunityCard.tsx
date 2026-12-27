import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { Lock, Users } from 'lucide-react';
import { useAccess } from '../../state/entitlement';
import { fetchChatBadge } from '../../lib/groupChat';
import { lazyWithRetry as lazy } from '../../utils/lazyWithRetry';
import { playSound } from '../../utils/audio';
import { OverlaySkeleton } from '../common/Skeleton';
import { CASTLE_TILE, CASTLE_TILE_LABEL } from './castleTile';

const GroupChatModal = lazy(() => import('../chat/GroupChatModal').then(m => ({ default: m.GroupChatModal })), { fullData: false });

const BADGE_POLL_MS = 3 * 60 * 1000;

interface CommunityCardProps {
  playerName: string;
  soundEnabled?: boolean;
  onOpenAuth?: () => void;
}

/** Ubin "Grup Chat" di Castle, khusus Premium (server ikut menolak lewat chat_require_uid). Lencana = pesan belum dibaca. */
export const CommunityCard: React.FC<CommunityCardProps> = ({ playerName, soundEnabled, onOpenAuth }) => {
  const { userId, entitlement, canUseFeature, guardFeature, monetizationVisible } = useAccess();
  // Admin selalu boleh masuk (moderasi), sama dengan aturan server.
  const allowed = canUseFeature('groupChat') || entitlement.isAdmin;
  const [open, setOpen] = useState(false);
  const [badge, setBadge] = useState(0);

  const refreshBadge = useCallback(async () => {
    setBadge(userId && allowed ? await fetchChatBadge() : 0);
  }, [userId, allowed]);

  useEffect(() => {
    if (open) return;
    void refreshBadge();
    const ifVisible = () => { if (document.visibilityState === 'visible') void refreshBadge(); };
    const timer = window.setInterval(ifVisible, BADGE_POLL_MS);
    document.addEventListener('visibilitychange', ifVisible);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', ifVisible); };
  }, [open, refreshBadge]);

  const onClick = () => {
    if (!userId) { playSound('click', soundEnabled); onOpenAuth?.(); return; }
    if (!allowed) { playSound('click', soundEnabled); guardFeature('groupChat', 'Grup Chat'); return; }
    playSound('open_modal', soundEnabled);
    setOpen(true);
  };

  const label = !userId
    ? 'Grup Chat: masuk ke akun untuk membuka'
    : !allowed ? 'Grup Chat: khusus Premium' : badge > 0 ? `Grup Chat: ${badge} baru` : 'Grup Chat';

  return (
    <>
      <button type="button" onClick={onClick} aria-label={label} title={label} data-tour="castle-chat" className={`${CASTLE_TILE} hover:bg-surface-elevated/40 cursor-pointer`}>
        <span className="p-2 rounded-xl bg-surface-inset/50 text-indigo border border-border-subtle shrink-0">
          <Users className="w-4 h-4 md:w-5 md:h-5" />
        </span>
        <span className={`${CASTLE_TILE_LABEL} group-hover:text-gold transition-colors`}>Grup Chat</span>
        {!allowed && monetizationVisible && (
          <span className="absolute top-1.5 right-1.5 w-[18px] h-[18px] rounded-full bg-surface-inset border border-border-subtle flex items-center justify-center" aria-hidden="true">
            <Lock className="w-2.5 h-2.5 text-gold" />
          </span>
        )}
        {allowed && badge > 0 && (
          <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-wine-accent text-white text-[10px] font-black leading-[18px]">
            {badge > 99 ? '99+' : badge}
          </span>
        )}
      </button>
      {open && allowed && (
        <Suspense fallback={<OverlaySkeleton label="Grup Chat" />}>
          <GroupChatModal playerName={playerName} soundEnabled={soundEnabled} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
};
