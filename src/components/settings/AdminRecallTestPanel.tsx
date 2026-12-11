import React, { useState } from 'react';
import { FlaskConical, RotateCcw, CalendarDays } from 'lucide-react';
import type { PlayerStats } from '../../types/rpg';
import { buildRecallTestScenario } from '../../engine/recall/testScenario';
import { isWeeklyWindowForced, setWeeklyWindowForced } from '../../engine/recall/plan';
import { buildSmartRecallQueue } from '../../utils/mastery';
import { safeGetItem, safeSetItem } from '../../utils/storage';

const BACKUP_KEY = 'sevnquest_admin_recall_backup_v1';

interface Props {
  stats: PlayerStats;
  onUpdateSettings: (s: Partial<PlayerStats>) => void;
}

type Backup = Pick<PlayerStats, 'itemMastery' | 'userDecks' | 'recallPlans' | 'recallDaily'> & { savedAt: string };

/**
 * Admin: isi skenario data uji Recall (riwayat 7 hari terakhir) dan pulihkan data asli.
 * Data asli dicadangkan di perangkat ini sebelum diganti. Data uji ikut tersimpan ke cloud seperti progres biasa.
 */
export const AdminRecallTestPanel: React.FC<Props> = ({ stats, onUpdateSettings }) => {
  const [summary, setSummary] = useState<string[] | null>(null);
  const [hasBackup, setHasBackup] = useState(() => !!safeGetItem(BACKUP_KEY));
  const [weeklyForced, setWeeklyForced] = useState(isWeeklyWindowForced);

  const seed = () => {
    if (!window.confirm('Ganti riwayat belajar akun ini dengan data uji Recall? Data asli dicadangkan di perangkat ini dan bisa dipulihkan.')) return;
    // Cadangan hanya dibuat sekali (isi ulang berkali-kali tidak menimpa data asli dengan data uji).
    if (!safeGetItem(BACKUP_KEY)) {
      const backup: Backup = {
        itemMastery: stats.itemMastery, userDecks: stats.userDecks, recallPlans: stats.recallPlans,
        recallDaily: stats.recallDaily, savedAt: new Date().toISOString(),
      };
      safeSetItem(BACKUP_KEY, JSON.stringify(backup));
      setHasBackup(true);
    }
    const sc = buildRecallTestScenario(new Date(), stats.userDecks);
    onUpdateSettings({
      itemMastery: sc.itemMastery,
      userDecks: sc.userDecks,
      recallPlans: undefined,
      recallDaily: undefined,
      recallQueue: buildSmartRecallQueue(sc.itemMastery),
    });
    setSummary(sc.summary.lines);
  };

  const restore = () => {
    const raw = safeGetItem(BACKUP_KEY);
    if (!raw) return;
    if (!window.confirm('Pulihkan riwayat belajar asli dan hapus data uji?')) return;
    try {
      const b = JSON.parse(raw) as Backup;
      onUpdateSettings({
        itemMastery: b.itemMastery || {},
        userDecks: b.userDecks,
        recallPlans: b.recallPlans,
        recallDaily: b.recallDaily,
        recallQueue: buildSmartRecallQueue(b.itemMastery || {}),
      });
      localStorage.removeItem(BACKUP_KEY);
      setHasBackup(false);
      setSummary(null);
    } catch {
      alert('Cadangan rusak; data tidak diubah.');
    }
  };

  const toggleWeekly = () => {
    setWeeklyWindowForced(!weeklyForced);
    setWeeklyForced(!weeklyForced);
  };

  return (
    <div className="relative overflow-hidden panel panel-stitched p-4 sm:p-5 space-y-3 shadow-md">
      <div className="skeuo-grain" />
      <div className="relative z-[2] space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-text-secondary flex items-center gap-1.5 font-heading">
          <FlaskConical className="w-4 h-4 text-gold" /> Admin: Data Uji Recall
        </h3>
        <p className="text-[11px] text-text-secondary leading-relaxed">
          Mengganti riwayat belajar dengan skenario 7 hari terakhir: materi lampau (sebagian jatuh tempo), pola minggu ini,
          materi terlewat, materi kemarin, materi hari ini, materi di bawah ambang, dan materi ditandai.
          Data asli dicadangkan di perangkat ini.
        </p>
        <div className="flex flex-col sm:flex-row gap-2">
          <button onClick={seed} className="rpg-btn rpg-btn-primary flex-1 py-2.5 text-xs gap-2">
            <FlaskConical className="w-3.5 h-3.5" /> Isi Data Uji
          </button>
          <button onClick={restore} disabled={!hasBackup} className="rpg-btn rpg-btn-secondary flex-1 py-2.5 text-xs gap-2 disabled:opacity-40">
            <RotateCcw className="w-3.5 h-3.5" /> Pulihkan Data Asli
          </button>
        </div>
        <button onClick={toggleWeekly} className="rpg-btn rpg-btn-secondary w-full py-2.5 text-xs gap-2">
          <CalendarDays className="w-3.5 h-3.5" />
          {weeklyForced ? 'Recall Mingguan: dibuka paksa (ketuk untuk normal)' : 'Buka Recall Mingguan sekarang (uji)'}
        </button>
        {summary && (
          <ul className="p-3 rounded-xl bg-surface-inset border border-dashed border-border-subtle text-[11px] text-text-secondary space-y-1 list-disc pl-5">
            {summary.map((l, i) => <li key={i}>{l}</li>)}
          </ul>
        )}
      </div>
    </div>
  );
};
