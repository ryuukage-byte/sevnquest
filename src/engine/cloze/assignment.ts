// ==============================================================================
// JEMBATAN LATIHAN RUMPANG <-> TUGAS GURU
//  - exerciseToPayload : soal rumpang -> snapshot yang disimpan di assignment_items (payload).
//  - payloadToExercise : snapshot -> soal siap tampil di ClozeBoard (bank kata diacak dengan seed pengerjaan
//                        dari server, jadi tiap siswa melihat urutan tetap yang sama bila pengerjaan dilanjutkan).
//  - searchCloze       : daftar kalimat/bacaan yang bisa dipilih guru (filter level + kata kunci).
// ==============================================================================

import { deriveSeed, mulberry32, seededShuffle, type ClozePayload } from '../../lib/classroomCore';
import {
  buildExerciseById, getDokkaiClozePool, getSentencePool, levelMatches, type ClozeLevelFilter,
} from './builder';
import type { ClozeExercise, ClozeKind, ClozeWord } from './types';

export function exerciseToPayload(ex: ClozeExercise): ClozePayload {
  const parts: string[] = [''];
  const answers: string[] = [];
  for (const seg of ex.segments) {
    if (seg.blank === undefined) parts[parts.length - 1] += seg.text;
    else { answers.push(seg.text); parts.push(''); }
  }
  // Pengecoh = isi bank yang bukan jawaban (multiset: kata kembar di jawaban tidak dihitung dua kali).
  const pool = [...answers];
  const decoys: string[] = [];
  for (const w of ex.bank) {
    const at = pool.indexOf(w.text);
    if (at >= 0) pool.splice(at, 1); else decoys.push(w.text);
  }
  return { kind: ex.kind, level: ex.level, title: ex.title.slice(0, 60), parts, answers, decoys };
}

/** Soal siap tampil. `seed` dari server (submissions.seed) mengacak bank; `id` memberi identitas stabil. */
export function payloadToExercise(p: ClozePayload, id: string, seed: number): ClozeExercise {
  const segments: ClozeExercise['segments'] = [];
  p.parts.forEach((text, i) => {
    if (text) segments.push({ text });
    if (i < p.answers.length) segments.push({ text: p.answers[i], blank: i });
  });
  const words: ClozeWord[] = [...p.answers, ...(p.decoys ?? [])].map((text, i) => ({ id: `w${i}`, text }));
  const rng = mulberry32(deriveSeed(seed, id));
  let bank = seededShuffle(words, rng);
  for (let tries = 0; tries < 4 && words.length > 1 && bank.every((w, i) => w.text === (p.answers[i] ?? w.text)); tries++) {
    bank = seededShuffle(words, rng);
  }
  return {
    id, kind: p.kind, level: p.level ?? '', title: p.title ?? '', sourceLabel: p.title ?? '', passageId: id,
    segments, answers: [...p.answers], bank,
  };
}

export interface ClozeCandidate {
  /** Identitas soal (juga dipakai sebagai ref_id tugas). */
  id: string;
  kind: ClozeKind;
  level: string;
  title: string;
  /** Teks utuh untuk pencarian & pratinjau singkat. */
  text: string;
}

const SEARCH_LIMIT = 40;

/** Cari soal untuk dipilih guru. Kosong = acak-stabil menurut urutan data. */
export function searchCloze(opts: { kind: ClozeKind; level: ClozeLevelFilter; query?: string; limit?: number }): { items: ClozeCandidate[]; total: number } {
  const q = (opts.query ?? '').trim().toLowerCase();
  const all: ClozeCandidate[] = opts.kind === 'sentence'
    ? getSentencePool().map(s => ({ id: `sentence:${s.id}`, kind: 'sentence' as const, level: s.passage.level, title: s.passage.sourceLabel, text: s.text }))
    : getDokkaiClozePool().map(p => ({ id: `dokkai:${p.id}`, kind: 'dokkai' as const, level: p.level, title: p.title, text: p.text }));
  const hit = all.filter(c => levelMatches(c.level, opts.level)
    && (!q || c.text.toLowerCase().includes(q) || c.title.toLowerCase().includes(q)));
  return { items: hit.slice(0, opts.limit ?? SEARCH_LIMIT), total: hit.length };
}

/** Buat soal rumpang untuk guru dari kandidat. `variant` mengganti rumpang yang dipilih (acak ulang). */
export function buildForTeacher(candidateId: string, variant = 0): ClozeExercise | null {
  return buildExerciseById(candidateId, 1000 + variant);
}
