// Parameter URL Ruang Kelas yang dibaca sekali saat aplikasi dibuka (tanpa Supabase, agar ringan):
//   ?kelas=ABC23K   -> kode gabung tertunda, dibuka otomatis di layar Kelas
//   ?fitur=kelas    -> nyalakan fitur Kelas di perangkat ini (uji preview); ?fitur=-kelas mematikan
import { CLASSROOM_ENABLED } from '../data/featureFlags';
import { JOIN_QUERY_PARAM, parseJoinCodeFromSearch } from './classroomCore';

export const STORAGE_KEY_CLASSROOM_FLAG = 'sevnquest_feature_classroom';
export const STORAGE_KEY_PENDING_JOIN = 'sevnquest_classroom_pending_join';
const FEATURE_PARAM = 'fitur';

function safeGet(store: () => Storage, key: string): string | null {
  try { return store().getItem(key); } catch { return null; }
}
function safeSet(store: () => Storage, key: string, value: string | null): void {
  try {
    if (value === null) store().removeItem(key);
    else store().setItem(key, value);
  } catch { /* penyimpanan tidak tersedia */ }
}

export function isClassroomEnabled(): boolean {
  return CLASSROOM_ENABLED || safeGet(() => localStorage, STORAGE_KEY_CLASSROOM_FLAG) === '1';
}

/** Baca & hapus parameter kelas dari URL. Aman dipanggil berkali-kali. */
export function captureClassroomUrlParams(): void {
  if (typeof window === 'undefined' || !window.location) return;
  let params: URLSearchParams;
  try { params = new URLSearchParams(window.location.search); } catch { return; }
  const feature = params.get(FEATURE_PARAM);
  const hasJoin = params.has(JOIN_QUERY_PARAM);
  if (feature !== 'kelas' && feature !== '-kelas' && !hasJoin) return;

  if (feature === 'kelas') safeSet(() => localStorage, STORAGE_KEY_CLASSROOM_FLAG, '1');
  if (feature === '-kelas') safeSet(() => localStorage, STORAGE_KEY_CLASSROOM_FLAG, null);
  const code = parseJoinCodeFromSearch(window.location.search);
  if (code) safeSet(() => sessionStorage, STORAGE_KEY_PENDING_JOIN, code);

  params.delete(JOIN_QUERY_PARAM);
  if (feature === 'kelas' || feature === '-kelas') params.delete(FEATURE_PARAM);
  const qs = params.toString();
  try {
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`);
  } catch { /* abaikan */ }
}

export function peekPendingJoinCode(): string | null {
  return safeGet(() => sessionStorage, STORAGE_KEY_PENDING_JOIN);
}

export function clearPendingJoinCode(): void {
  safeSet(() => sessionStorage, STORAGE_KEY_PENDING_JOIN, null);
}
