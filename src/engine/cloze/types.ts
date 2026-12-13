// Model latihan isi rumpang (cloze) — murni data, deterministik dari (id, seed) agar bisa dipakai ulang
// untuk Arena, Dungeon, maupun tugas guru (seed yang sama = soal yang sama untuk semua siswa).

export type ClozeKind = 'sentence' | 'dokkai';

/** Satu potongan teks. `blank` terisi (indeks rumpang) bila potongan ini dilubangi. */
export interface ClozeSegment {
  text: string;
  blank?: number;
}

/** Kata di "bank kata" yang bisa diseret. `id` unik walau teksnya kembar. */
export interface ClozeWord {
  id: string;
  text: string;
}

export interface ClozeExercise {
  /** Identitas stabil: `${kind}:${sumber}` — dengan seed yang sama menghasilkan soal identik. */
  id: string;
  kind: ClozeKind;
  level: string;
  title: string;
  sourceLabel: string;
  passageId: string;
  segments: ClozeSegment[];
  /** Jawaban benar per indeks rumpang. */
  answers: string[];
  /** Kata yang tersedia (jawaban + pengecoh), sudah diacak. */
  bank: ClozeWord[];
}

/** Isi rumpang: id kata dari bank, atau null bila kosong. Panjang = jumlah rumpang. */
export type ClozePlacements = (string | null)[];

export interface ClozeGrade {
  /** Benar/salah per rumpang; null = belum diisi. */
  perBlank: (boolean | null)[];
  correct: number;
  total: number;
  complete: boolean;
  perfect: boolean;
}
