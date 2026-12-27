# Model Konten — SevnQuest English

Skema data, sumber, lisensi, dan target jumlah konten. Skema ditulis sebagai TypeScript supaya
langsung bisa dipakai di `src/types/content.ts` repo baru.

---

## 1. Prinsip

1. **Satu ID kanonik per materi**, stabil selamanya (mastery & Recall bergantung padanya).
   Format: `v_<lemma>_<pos>[_<n>]` (vocabulary), `g_<slug>` (grammar), `wp_<morfem>` (word part),
   `s_<fonem>` (sound), `q_<sumber>_<n>` (soal), `r_<slug>` (bacaan). Contoh: `v_book_noun`, `v_book_verb`,
   `g_present_perfect`, `wp_pre`, `s_th_voiceless`.
   Belajar dari SevnQuest: jangan sampai perlu `canonicalizeStats` untuk alias lama — tetapkan ID sejak awal.
2. **Tiap materi punya `reviewStatus`.** Hanya `reviewed` yang masuk kurikulum inti dan Recall otomatis.
3. **Tiap materi menyimpan asal datanya** (`sources`) untuk atribusi & audit lisensi.
4. **Data dipecah per level CEFR** (`vocab_a1.json`, …) dan dimuat lazy. Target: tidak ada file > 2 MB.
5. **Arti Indonesia ditulis untuk pelajar**, pendek (≤ 60 karakter untuk `meaningId`), penjelasan di `noteId`.

## 2. Tipe dasar

```ts
export type Cefr = 'PRE_A1' | 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
export type Accent = 'us' | 'uk';
export type ReviewStatus = 'draft' | 'machine' | 'reviewed';

export interface SourceRef {
  id: 'wiktionary' | 'ngsl' | 'tatoeba' | 'cmudict' | 'wordnet' | 'manual' | string;
  license: string;          // "CC BY-SA 4.0", "CC BY 2.0 FR", "BSD-2-Clause", "own"
  ref?: string;             // id/URL entri di sumber
}

export interface Example {
  en: string;               // kalimat Inggris; kata sasaran boleh ditandai [[...]]
  id: string;               // terjemahan Indonesia
  ipa?: string;             // opsional untuk kalimat pendek A1
  source?: SourceRef;
}
```

## 3. Entitas

### 3.1 Vocabulary (pengganti `KotobaItem`)
```ts
export type PartOfSpeech =
  | 'noun' | 'verb' | 'adjective' | 'adverb' | 'pronoun' | 'preposition' | 'conjunction'
  | 'determiner' | 'interjection' | 'phrasal_verb' | 'idiom' | 'phrase' | 'modal' | 'number';

export interface VocabItem {
  id: string;                         // v_book_noun
  word: string;                       // "book"
  pos: PartOfSpeech;
  cefr: Cefr;
  freqRank?: number;                  // peringkat frekuensi (kecil = sering)
  ipa: { us?: string; uk?: string };  // "/bʊk/"; boleh sama
  stress?: number;                    // indeks suku kata bertekanan (0-based) untuk kata ≥ 2 suku
  syllables: number;
  spelling?: { us?: string; uk?: string };   // "color" / "colour" bila berbeda
  meaningId: string;                  // "buku"
  noteId?: string;                    // penjelasan nuansa dalam bahasa Indonesia
  definitionEn?: string;              // definisi Inggris sederhana (≤ 15 kata)
  forms?: {                           // diisi mesin infleksi, override hanya untuk irregular
    plural?: string; past?: string; pastParticiple?: string; ing?: string; thirdPerson?: string;
    comparative?: string; superlative?: string;
  };
  wordParts?: string[];               // ["wp_un", "wp_believe", "wp_able"]
  family?: string[];                  // ID kata sekeluarga: decide → decision, decisive
  collocations?: string[];            // "read a book", "book a table"
  examples: Example[];                // ≥ 1 untuk reviewed
  falseFriend?: { idWord: string; noteId: string };   // actual ≠ aktual
  topics?: string[];                  // "school", "work", "travel"
  tags?: string[];
  reviewStatus: ReviewStatus;
  sources: SourceRef[];
}
```

### 3.2 Grammar (pengganti `BunpouItem`)
```ts
export interface GrammarItem {
  id: string;                         // g_present_perfect
  title: string;                      // "Present Perfect"
  titleId: string;                    // "Kala sudah/pernah (hasil sampai sekarang)"
  cefr: Cefr;
  formula: string;                    // "S + have/has + V3"
  subFormulas?: { label: string; formula: string; example: Example }[];   // positif/negatif/tanya
  explanationId: string;              // penjelasan utama
  whenToUse: string[];                // daftar fungsi
  signalWords?: string[];             // already, yet, since, for
  examples: Example[];
  commonMistakesId?: {                // KHAS penutur Indonesia
    wrong: string; right: string; whyId: string;
  }[];
  compareWith?: { id: string; noteId: string }[];   // vs g_past_simple
  prerequisites: string[];            // urutan belajar (padanan bunpouOrder.ts)
  questions: string[];                // ID soal di bank soal
  reviewStatus: ReviewStatus;
  sources: SourceRef[];
}
```

### 3.3 Word Part (pengganti `KanjiItem`)
```ts
export interface WordPartItem {
  id: string;                         // wp_pre
  form: string;                       // "pre-"
  kind: 'prefix' | 'root' | 'suffix';
  variants?: string[];                // "in-", "im-", "il-", "ir-"
  meaningId: string;                  // "sebelum"
  origin?: 'latin' | 'greek' | 'old_english' | 'french' | 'other';
  changesPos?: { from?: PartOfSpeech; to: PartOfSpeech };   // -tion: verb → noun
  cefr: Cefr;                         // level saat morfem ini mulai berguna
  exampleWords: string[];             // ID VocabItem yang memakainya
  reviewStatus: ReviewStatus;
  sources: SourceRef[];
}
```
Catatan: hanya morfem yang **produktif dan transparan** bagi pelajar (±150–250). Etimologi yang
diragukan tidak dimasukkan — Word Insight langkah 03 disembunyikan bila tidak ada data.

### 3.4 Sound (pengganti kana)
```ts
export interface SoundItem {
  id: string;                         // s_th_voiceless
  ipa: string;                        // "θ"
  kind: 'short_vowel' | 'long_vowel' | 'diphthong' | 'consonant';
  nameId: string;                     // "th tak bersuara"
  howToId: string;                    // cara membentuk mulut/lidah, dalam bahasa Indonesia
  spellings: { pattern: string; examples: string[] }[];   // "th": think, three
  minimalPairs?: { a: string; b: string; contrastWith: string }[];   // thin/tin vs s_t
  indonesianTrapId?: string;          // "sering diucapkan /t/ atau /s/"
  cefr: 'PRE_A1' | 'A1';
  reviewStatus: ReviewStatus;
}
```

### 3.5 Soal
```ts
export type QuestionKind =
  | 'vocab_meaning' | 'vocab_in_context' | 'grammar_gap' | 'error_spotting' | 'sentence_order'
  | 'word_form' | 'reading_mcq' | 'listening_mcq' | 'spelling' | 'minimal_pair';

export interface QuestionItem {
  id: string;
  kind: QuestionKind;
  cefr: Cefr;
  instructionId?: string;             // perintah dalam bahasa Indonesia (opsional)
  prompt: string;                     // "She ___ here since 2020."
  audioText?: string;                 // teks yang dibacakan TTS (listening/spelling)
  passageId?: string;                 // untuk reading
  options?: string[];
  answer: number | string;            // indeks opsi atau jawaban teks
  acceptedAnswers?: string[];         // variasi UK/US yang diterima
  explanationId: string;              // WAJIB: alasan jawaban benar
  distractorNotesId?: string[];       // kenapa tiap opsi salah (dipakai Bedah Soal)
  trap?: 'false_friend' | 'tense' | 'article' | 'preposition' | 'agreement' | 'word_order' | 'spelling';
  targets: string[];                  // ID materi yang diuji → masuk mastery
  reviewStatus: ReviewStatus;
  sources: SourceRef[];
}
```

### 3.6 Bacaan & listening (fase 2)
```ts
export interface ReadingPassage {
  id: string; title: string; cefr: Cefr; wordCount: number;
  paragraphs: string[];
  glossary?: string[];                // ID VocabItem yang mungkin baru
  questions: string[];
  reviewStatus: ReviewStatus; sources: SourceRef[];
}

export interface ListeningVideo {     // padanan choukaiYoutube
  videoId: string; title: string; cefr: Cefr; accent: Accent;
  transcript?: { startMs: number; endMs: number; text: string }[];
  license: 'youtube_embed';           // hanya embed resmi, transkrip disimpan hanya bila izin jelas 🔶
}
```

### 3.7 Simulasi tes
Format JSON tryout SevnQuest (`src/data/tryouts/*.json`) **dipakai ulang**, bagian diganti:
`vocab_grammar` · `reading` · `listening`. Skor skala per bagian + total; ambang lulus per CEFR 🔶.

## 4. Mesin infleksi & tokenizer (kebutuhan data)

- `data/irregularVerbs.json`: ±200 kata kerja tak beraturan (V1, V2, V3, catatan UK/US: *learnt/learned*).
- `data/irregularPlurals.json`: *child/children*, *mouse/mice*, kata tanpa plural (*information*).
- `data/irregularComparatives.json`: *good/better/best*.
- Aturan reguler (penggandaan konsonan, *-y → -ies*, *-e* hilang) di kode, diuji dengan tabel golden test
  (padanan `bunpou.golden.test.ts`).
- Lemmatizer = kebalikan tabel bentuk di atas + aturan reguler; dipakai Reading Companion & pencarian.

## 5. Sumber data & lisensi

| Sumber | Dipakai untuk | Lisensi | Catatan |
|---|---|---|---|
| **NGSL / NAWL** (New General Service List & New Academic Word List) | daftar kata inti + frekuensi | CC BY-SA 4.0 ❓ (cek ulang di situs resmi sebelum dipakai) | dasar penetapan CEFR mandiri |
| **Wiktionary** (via ekstrak Kaikki) | definisi, kelas kata, IPA, etimologi, bentuk | CC BY-SA 4.0 (+ GFDL) | atribusi wajib; produk turunan ikut share-alike untuk data itu |
| **CMU Pronouncing Dictionary** | pelafalan US (ARPAbet → IPA), suku kata, stress | BSD-style | konversi otomatis, cek sampel |
| **Princeton WordNet** | definisi Inggris, relasi kata | WordNet License (permisif) | |
| **Tatoeba** | contoh kalimat EN–ID | CC BY 2.0 FR (sebagian CC0) | simpan ID kalimat untuk atribusi; kualitas bervariasi → wajib review |
| **Tulisan sendiri** | arti Indonesia, penjelasan grammar, pembahasan soal, bacaan, soal | milik sendiri | sumber utama untuk yang tampil ke pengguna |
| ~~Oxford 3000/5000~~, ~~English Vocabulary Profile~~, ~~Cambridge/Longman~~, ~~soal TOEFL/IELTS/TOEIC~~ | — | berhak cipta | **dilarang disalin** |

Pipeline (padanan `scripts/jmdict/`): `scripts/content/` berisi skrip Python yang menarik sumber
terbuka → menggabung per lemma → menulis JSON per level dengan `reviewStatus: 'machine'`. Kurasi manusia
mengubahnya jadi `reviewed`. Atribusi ditulis di `README.md` dan halaman Tentang.

### Cara menetapkan CEFR (tanpa daftar berhak cipta) 🔶
1. Peringkat frekuensi NGSL/korpus terbuka → level awal (contoh ambang: 1–500 A1, 501–1.200 A2,
   1.201–2.500 B1, 2.501–4.000 B2, 4.001–8.000 C1, sisanya C2).
2. Penyesuaian manual: kata konkret sehari-hari turun level, kata fungsi abstrak naik level.
3. Tandai `cefr` sebagai "estimasi" di UI (sama seperti tag `jlpt-estimasi` di SevnQuest).

## 6. Target jumlah konten

| Jenis | MVP (Sounds + A1–B1) | Fase 2 (+B2) | Penuh (C1–C2) | Pembanding SevnQuest |
|---|---|---|---|---|
| Sounds | 44 fonem + ±120 minimal pairs | — | — | kana 143 |
| Vocabulary `reviewed` | ±2.500 | ±4.000 | ±8.000+ (C1–C2 boleh `machine` + tag estimasi) | kotoba 18.353 |
| Word Parts | ±80 | ±150 | ±250 | kanji 2.507 |
| Grammar | ±120 | ±170 | ±220 | bunpou 915 |
| Irregular verbs | ±150 | ±200 | — | — |
| Bank soal | ±2.000 | ±4.000 | ±8.000 | 10.279 |
| Simulasi tes | 2 per level (A1, A2, B1) | + B2 | + C1, C2 | tryout 37 |
| Bacaan | 30 | 80 | 150 | dokkai |
| Lantai Tower | 100 (konten A1–A2) | — | Menara 3 🔶 | 100 |

**Estimasi kerja kurasi** (kasar 🔶): 1 kata `reviewed` ≈ 2–3 menit (cek arti, contoh, IPA) →
2.500 kata ≈ 100–125 jam. 1 soal dengan pembahasan ≈ 5–8 menit → 2.000 soal ≈ 170–270 jam.
Inilah jalur kritis MVP, bukan kode.

## 7. Kontrol kualitas

- **Tes data otomatis** (`src/data/content.golden.test.ts`): ID unik, semua `targets`/`wordParts`/`family`
  mengarah ke ID yang ada, `reviewed` punya ≥ 1 contoh dan `explanationId`, IPA hanya berisi simbol IPA
  valid, tidak ada karakter sparkle (aturan proyek), panjang `meaningId` ≤ 60.
- **Tombol "Laporkan materi"** di setiap detail → tabel `content_reports` (fase 1).
- **Sampel acak 5%** per batch impor dicek manusia sebelum batch ditandai `reviewed`.
