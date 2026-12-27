# Panduan Porting Teknis — dari `sevnquest` ke repo English

Urutan kerja untuk developer (atau AI coding agent). Setiap langkah punya **kriteria selesai** yang bisa
dicek. Jangan melompat ke adaptasi konten sebelum langkah 1–4 hijau.

---

## 0. Prinsip
1. **Repo baru, bukan branch.** Riwayat dua produk terpisah; perbaikan bersama dipindah lewat cherry-pick
   atau (nanti) paket bersama.
2. **Buang dulu, baru adaptasi.** Kode mati SevnQuest dibuang di awal agar tidak ikut diadaptasi.
3. **Hijau di tiap langkah**: `npm run lint` (tsc), `npm test`, `npm run build` lulus sebelum lanjut.
4. **Tidak ada data Jepang di bundel akhir** (cek ukuran `dist/` dan cari karakter CJK, §9).

## 1. Membuat repo

```bash
# salin snapshot tanpa riwayat
git clone --depth 1 https://github.com/<owner>/sevnquest.git sevnquest-english
cd sevnquest-english && rm -rf .git && git init && git checkout -b main
git add -A && git commit -m "chore: snapshot awal dari sevnquest 7b797ae"
```
- Ganti `package.json` `name` (`react-example` → `sevnquest-english`).
- Salin `docs/english-edition/*` ke `docs/` repo baru; `templates/CLAUDE.template.md` → `CLAUDE.md` di root repo baru.
- Hapus `docs/audit/*`, `docs/prd/*`, `docs/SYSTEM_AUDIT.md` lama **atau** pindahkan ke `docs/legacy-sevnquest/`
  sebagai referensi (disarankan dipindah).
- **Pertahankan** `docs/architecture/UI_POSITIONING_STANDARD.md` di tempatnya (dirujuk `CLAUDE.md` dan tes viewport).

**Selesai bila**: repo baru di GitHub, CI (`.github/workflows/ci.yml`) jalan dan hijau pada snapshot awal.

## 2. Infrastruktur baru (jangan berbagi dengan produk Jepang)

| Hal | Tindakan |
|---|---|
| Supabase | Proyek baru. Terapkan migrasi `supabase/migrations/*` **berurutan**; migrasi monetisasi & kelas boleh ditunda ke fase 2 (lihat §8) |
| `src/lib/supabase.ts` | URL & anon key default yang di-hardcode diganti milik proyek baru (lebih baik: wajib dari `VITE_SUPABASE_*`) |
| Proxy `/supabase-proxy` (`functions/supabase-proxy`) | Salin; `SUPABASE_URL` env baru (alasan proxy — ISP memblokir `*.supabase.co` — tetap berlaku) |
| Google OAuth | Client ID baru, origin domain baru |
| Cloudflare Pages | Proyek baru, domain baru; `public/_headers` disalin + **tambah CSP** |
| PWA | `public/sw.js` `CACHE_NAME = 'sevnquest-en-v1'`; `manifest.webmanifest` nama, `theme_color` `#15130f`, `background_color`, ikon baru |
| QRIS/billing (fase 2) | Pastikan data merchant yang dipakai memang untuk produk ini; `public/qris.png`, `public/payment/*` |
| Deck AI (fase 3) | env `DECK_AI_*` terpisah |

## 3. Buang kode mati & khas Jepang

### 3.1 Kode mati (dari audit SevnQuest)
`src/engine/tower/*` (lama) + state `nq_tower_*` di `towerCloudState` · `stageProgress`, `data/world`,
`STORAGE_KEY_STAGES` · `data/templateDecks.ts` · `data/entityAdapters.ts` · `utils/grammarHighlight` ·
`utils/questionUtils` · `data/tower2/index.ts` · ekspor mati di `utils/mastery.ts`
(`generateAdaptiveRecommendation`, `generateBossBattleDiagnostic`, `diagnoseDokkaiMistake`,
`calculateOverallMastery`, `getLevelInfo`) · misi `dm_*`/`wm_*` tanpa pemicu ·
field `PlayerStats` tak terpakai (`currentWorldId/MapId/StageId`, `currentExp/maxExp`,
`overallMasteryPercentage`, `categoryMastery`, `totalMasteredItems`, `totalPerfectedItems`,
`errorHistory`, `languageProfile`, `equippedTitle`, `selectedSkinId`).

### 3.2 Khas Jepang
| Hapus | Ganti dengan |
|---|---|
| dependensi `wanakana`, `@types/wanakana`, `hanzi-writer`, `hanzi-writer-data` | — |
| `public/data/kanji-strokes/*` (4.994 file), `public/data/kana-strokes/*` (486) | — |
| `src/data/db/*` (kotoba, kanji, bunpou, soal, dokkai, sentences), `src/data/tryouts/*`, `src/data/choukai*`, `furiganaDictionary.json`, `bunpouCuratedDict.json`, `kanaStrokeDict.ts`, `conjugationRules.ts`, `conjugationBank.ts`, `kotobaInsights.ts`, `questionInsightGuide.ts`, `writingCompanionTexts.ts`, `officialBooks.ts`, `thematicBooks.ts`, `tower1/*`, `tower2/*` (konten) | data Inggris baru (CONTENT_MODEL.md) |
| `components/common/JapaneseImeInput.tsx`, `JapaneseSearchInput.tsx` | `SpellingInput`, input pencarian biasa |
| `components/learning/KanjiWritingCanvas.tsx`, `KanjiDetailCard.tsx`, `KanjiComponentsSection.tsx`, `KotobaWritingPractice.tsx`, `library/writingCompanion/StrokeOrderPlayer.tsx` | komponen Spelling & Word Parts |
| `utils/furiganaUtils`, `imeEngine`, `engine/kotobaInsight/readingSplit.ts`, `engine/questionInsight/readingTraps.ts`, `engine/morphology/inflectionEngine.ts`, `engine/syntax/particleRules.ts`, `engine/textStudy/textAnalyzer.ts` (bagian longest-match Jepang) | padanan Inggris (§5) |
| `scripts/jmdict/`, `scripts/choukai/` | `scripts/content/` (pipeline sumber terbuka) |
| Atribusi JMdict di `README.md` | atribusi sumber baru |
| Font `Noto Sans JP`, `Noto Serif JP`, `Zen Old Mincho` di `index.html` | Fraunces, Atkinson Hyperlegible Next, Noto Sans (IPA) |

**Strategi aman**: hapus data Jepang dan ganti dengan **fixture kecil Inggris** (±20 kata, 5 grammar,
5 word parts, 10 soal) dulu, supaya aplikasi tetap bisa dijalankan & dites sementara konten penuh disusun.

**Selesai bila**: `npm run build` lulus, `grep -rP '[\x{3040}-\x{30ff}\x{4e00}-\x{9fff}]' src --include=*.ts --include=*.tsx`
hanya menemukan komentar yang disengaja (idealnya nol), `dist/` < 10 MB.

## 4. Ganti nama & identitas

| Item | Lama | Baru |
|---|---|---|
| Storage key (`state/storageKeys.ts` + semua literal `nq_*`, `nihongo_quest_*`, `n3quest_*`, `sevnquest.*`) | `nihongo_quest_player_stats_v2`, … | prefiks tunggal **`seq_`** (mis. `seq_player_stats_v1`) — kumpulkan **semua** key ke `storageKeys.ts` |
| Judul HTML, meta, manifest | "SevnQuest - Petualangan Bahasa Jepang (N5 - N1)" | nama baru (keputusan K1) |
| Field `PlayerStats` | `targetJlpt`, `furiganaEnabled` | `targetCefr`, `showIpa`, + `accent: 'us' \| 'uk'`, `showTranslation` |
| `studyStats` | `kanjiWriting`, `dokkai`, `choukai`, `bunpou` | `spelling`, `reading`, `listening`, `grammar`, `wordParts`, `sounds` |
| Kategori mastery | `'kanji' \| 'kotoba' \| 'bunpou' \| 'dokkai' \| 'choukai'` | `'sounds' \| 'wordparts' \| 'vocab' \| 'grammar' \| 'reading' \| 'listening'` (+ `'speaking'` nanti) |
| Token warna pilar | `--color-kana/kanji/kotoba/bunpou/choukai/dokkai` | `--color-sounds/wordparts/vocab/grammar/listening/reading/speaking` (DESIGN_SYSTEM.md §2.3) |
| Teks UI | istilah Jepang (kotoba, bunpou, Buku Saku, Castle, …) | istilah §7 PRD; cari lewat grep `kotoba\|bunpou\|kanji\|kana\|choukai\|dokkai\|JLPT\|Naga` |
| `data/appFeatures.ts` | daftar fitur Jepang | ditulis ulang (dipakai pencarian & maskot) |

Tip: ubah tipe dulu (`types/rpg.ts`, `types/content.ts`), biarkan `tsc` menunjukkan semua tempat yang harus diganti.

**Selesai bila**: `tsc` bersih; tidak ada string `nihongo`, `n3quest`, `JLPT` di `src/` kecuali dokumen lama.

## 5. Mesin bahasa Inggris baru

| Modul | Isi | Tes wajib |
|---|---|---|
| `engine/morphology/englishInflection.ts` | `pluralize`, `pastTense`, `pastParticiple`, `ingForm`, `thirdPerson`, `comparative`, `superlative`; aturan reguler + tabel irregular | golden test ≥ 200 kasus (padanan `bunpou.golden.test.ts`) |
| `engine/morphology/lemmatize.ts` | bentuk → lemma (kebalikan tabel + aturan) | *studies→study*, *went→go*, *better→good* |
| `engine/textStudy/englishTokenizer.ts` | token kata/tanda baca, kontraksi (*don't*), phrasal verb dari kamus (*give up*) | |
| `engine/spelling/grade.ts` | nilai jawaban ejaan: persis, varian UK/US diterima, diff per huruf | |
| `engine/questionInsight/englishTraps.ts` | deteksi jebakan: false friend, tense, artikel, preposisi, agreement | |
| `engine/curriculum/grammarOrder.ts` | urutan grammar per prasyarat (padanan `bunpouOrder.ts`) | DAG tanpa siklus, semua prasyarat ada |
| `engine/search/indonesianText.ts` | tetap; tambah normalisasi Inggris | `colour` menemukan `color` |
| `utils/audio.ts` | pilih suara `en-US`/`en-GB` sesuai setelan; deteksi tidak ada suara | |

## 6. Komponen yang diadaptasi (urut prioritas)
1. Library: `KotobaLibraryView`→`VocabularyLibraryView`, `KotobaDetailModal`→`VocabDetailModal`,
   `KanjiLibraryView`→`WordPartsLibraryView`, kana → `SoundsLibraryView`, `BunpouLibraryView`→`GrammarLibraryView`,
   `ConjugationDojoView`→`VerbFormsDojoView`, `KotobaInsightModal`→`WordInsightModal`, `QuestionInsightModal` (adaptasi).
2. `learning/UniversalFlashcard`, `UniversalWritingCard`→`UniversalSpellingCard`, `RubyText`→`IpaText`.
3. `RecallModule` + engine soal baru (spelling, minimal pair).
4. `missions/*` + `engine/curriculum/*` (sumber materi Inggris di `curriculum/sources.ts`).
5. `deck/*` (runner spelling), `arcade/*`, `tower1/*` (konten baru).
6. Onboarding + **placement test** (komponen baru, overlay lewat `ViewportPortal`).
7. `index.css` (DESIGN_SYSTEM.md), maskot.

## 7. Tes
- **Disalin & tetap jalan** (tidak bergantung bahasa): `weekId`, `recallHistory`, `recall/session`, `expAward`,
  `rewards`, `mastery`, `cloudMerge`, `ascension` (sesuaikan kategori), `reward`, `playerProgress`, `missions`,
  `noSparkle`, `scrollLock`, `viewportPositioning`, `access`, `_entitlement`, `billing`, `qris`, `_paymentNotify`,
  `device`, `proofCheck`, `classroomCore`, `classroomAttemptStore`, `classroomDeck`, `classroomChecklist`,
  `announcementsCore`, `mailCore`, `youtube`, `dragon/intent` & `tours` (teks baru).
- **Ditulis ulang**: `bunpouOrder`→`grammarOrder`, `curriculum`, `universalSearch`, `deckBuilder`,
  `RecallModule.empty`, `bunpou.golden`→`englishInflection.golden`, `kotobaInsight`→`wordInsight`,
  `questionInsight`, `textAnalyzer`→`englishTokenizer`, `writingCompanion`→`readingCompanion`,
  `tower1`/`tower2` (konten), `classroom/quizBuilder` & `itemSource`.
- **Dihapus**: `kanjiWritingRecord`, `inflectionEngine` (Jepang), `grammarAnimations` (bila animasi diganti),
  `choukaiYoutube`, `choukaiSentence` (diganti versi listening di fase 2), `fusion` (diganti sentence fusion).
- **Baru**: `content.golden.test.ts` (integritas data, CONTENT_MODEL.md §7), `spelling/grade.test.ts`,
  `lemmatize.test.ts`, `placement.test.ts`, `noCjk.test.ts` (tidak ada aksara Jepang tak sengaja di `src/`).
- `package.json` script `test` memuat daftar file eksplisit — perbarui saat menambah/menghapus tes.

## 8. Fitur bertahap lewat saklar
Pakai pola `src/data/featureFlags.ts`:
```ts
export const TOWER_ENABLED = true;
export const LISTENING_ENABLED = false;   // fase 2
export const READING_ENABLED = false;    // fase 2
export const DUNGEON_ENABLED = false;    // fase 2
export const MONETIZATION_ENABLED = false; // fase 2 (pola 20261113_monetization_flag)
export const CLASSROOM_ENABLED = false;  // fase 2
export const MASCOT_ENABLED = false;     // sampai aset siap
export const SPEAKING_ENABLED = false;   // fase 3, eksperimen
```
Fitur yang dimatikan: pintunya ditutup, kodenya tetap dikompilasi dan dites.

## 9. Pemeriksaan sebelum rilis MVP
- [ ] `npm run lint`, `npm test`, `npm run build` hijau di CI.
- [ ] Tidak ada karakter CJK di `src/` (tes `noCjk`); tidak ada sparkle (tes `noSparkle`).
- [ ] Tidak ada chunk JS > 2 MB (`vite build` output).
- [ ] Login email & Google di domain produksi; data tersimpan di `user_saves` proyek baru.
- [ ] Dua perangkat: belajar di A, login di B → progres pulih.
- [ ] Audio TTS en-US & en-GB di Chrome Android, Safari iOS, Chrome desktop; pesan jelas bila tidak ada suara.
- [ ] Viewport: semua overlay diuji mobile/desktop, landscape pendek, gulir atas/tengah/bawah.
- [ ] Atribusi data di README & halaman Tentang.
- [ ] RLS: pengguna A tidak bisa membaca `user_saves`/`user_mastery` pengguna B (uji dengan dua akun).
