/**
 * Cari bacaan Dokkai dari id materi, termasuk bacaan hasil "Rakit Dokkai" (id `gen_<template>_<level>_<seed>`)
 * yang tidak tersimpan di DOKKAI_DATABASE tetapi bisa dibangun ulang secara deterministik dari id-nya.
 * Dipakai Recall/mastery agar materi Dokkai buatan generator tidak jatuh ke soal cadangan berisi id mentah.
 */
import { DOKKAI_DATABASE } from '../../data/dokkai';
import { regenerateFromId } from './generator';
import type { Question } from '../../types/content';

export interface ResolvedDokkai {
  title: string;
  category: string;
  text: string;
  questions: Question[];
}

const generatedCache = new Map<string, ResolvedDokkai | null>();

export function resolveDokkai(id: string): ResolvedDokkai | undefined {
  const db = DOKKAI_DATABASE[id];
  if (db) return db;
  if (!id.startsWith('gen_')) return undefined;
  if (!generatedCache.has(id)) {
    const p = regenerateFromId(id);
    generatedCache.set(id, p ? { title: p.title, category: p.category || '', text: p.text, questions: p.questions as Question[] } : null);
  }
  return generatedCache.get(id) || undefined;
}
