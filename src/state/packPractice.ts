/**
 * Riwayat latihan ruang fokus Ijin Kompe per pack (rekor Tebak Kotoba / Kanji Rush, sesi & akurasi Latihan Soal).
 * Disimpan per akun di perangkat ini; progres kata sendiri berasal dari itemMastery yang ikut sinkron cloud.
 */
import { useCallback, useEffect, useState } from 'react';
import { EMPTY_PRACTICE, parsePractice, recordPractice, type PackPracticeStats, type PracticeEvent } from '../lib/packStats';
import { safeGetItem, safeSetItem } from '../utils/storage';
import { useAccess } from './entitlement';

const PREFIX = 'sevnquest_pack_practice_v1:';

const keyFor = (userId: string | null, packId: string) => `${PREFIX}${userId || 'anon'}:${packId}`;

function read(userId: string | null, packId: string): PackPracticeStats {
  const raw = safeGetItem(keyFor(userId, packId));
  if (!raw) return EMPTY_PRACTICE;
  try {
    return parsePractice(JSON.parse(raw));
  } catch {
    return EMPTY_PRACTICE;
  }
}

export function usePackPractice(packId: string): [PackPracticeStats, (ev: PracticeEvent) => void] {
  const { userId } = useAccess();
  const [stats, setStats] = useState<PackPracticeStats>(() => read(userId, packId));
  useEffect(() => { setStats(read(userId, packId)); }, [userId, packId]);
  const record = useCallback((ev: PracticeEvent) => {
    setStats(prev => {
      const next = recordPractice(prev, ev);
      safeSetItem(keyFor(userId, packId), JSON.stringify(next));
      return next;
    });
  }, [userId, packId]);
  return [stats, record];
}
