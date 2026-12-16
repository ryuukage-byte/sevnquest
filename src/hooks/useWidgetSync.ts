import { useEffect, useRef, useState } from 'react';
import type { PlayerStats } from '../types/rpg';
import type { KotobaItem } from '../types/content';
import { getTodayLocalDate } from '../utils/time';
import { recallOverview } from '../engine/recall/plan';
import { loadWidgetSettings, WIDGET_SETTINGS_EVENT } from '../engine/widget/widgetEngine';
import { buildWidgetSnapshot } from '../engine/widget/widgetSnapshot';
import { isAndroidWidgetHost, pushWidgetSnapshot } from '../lib/widgetBridge';

const DEBOUNCE_MS = 1500;

/**
 * Menjaga widget layar utama Android tetap sinkron dengan aplikasi. Hanya aktif di aplikasi Android (Capacitor);
 * di web tidak melakukan apa pun. Snapshot dikirim setelah progres/pengaturan berubah (di-debounce) dan saat
 * aplikasi kembali ke layar (mis. hari berganti). Snapshot yang isinya sama tidak dikirim ulang.
 */
export function useWidgetSync(stats: PlayerStats, enabled: boolean): void {
  const host = isAndroidWidgetHost();
  const [tick, setTick] = useState(0);
  const lastSent = useRef('');
  const dbRef = useRef<Record<string, KotobaItem> | null>(null);

  // Pengaturan widget berubah, atau aplikasi kembali terlihat → hitung ulang.
  useEffect(() => {
    if (!host) return;
    const bump = () => setTick(t => t + 1);
    const onVisible = () => { if (document.visibilityState === 'visible') bump(); };
    window.addEventListener(WIDGET_SETTINGS_EVENT, bump);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener(WIDGET_SETTINGS_EVENT, bump);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [host]);

  useEffect(() => {
    if (!host || !enabled) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const settings = loadWidgetSettings();
      if (settings.enabled.kosakata && !dbRef.current) {
        try {
          dbRef.current = (await import('../data/kotoba')).KOTOBA_DATABASE;
        } catch {
          /* kamus gagal dimuat: kirim tanpa kosakata, coba lagi di pembaruan berikutnya */
        }
      }
      if (cancelled) return;
      const today = getTodayLocalDate();
      const snapshot = buildWidgetSnapshot(stats, settings, recallOverview(stats), today, dbRef.current);
      const json = JSON.stringify(snapshot);
      if (json === lastSent.current) return;
      if (await pushWidgetSnapshot(snapshot)) lastSent.current = json;
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // Field stats yang memengaruhi isi snapshot; objek `stats` berubah tiap detik karena pelacak waktu belajar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host, enabled, tick, stats.guidedPlan, stats.itemMastery, stats.recallDaily, stats.recallPlans, stats.userDecks,
      stats.studyStats, stats.targetJlpt, stats.streakDays, stats.totalExp, stats.level]);
}
