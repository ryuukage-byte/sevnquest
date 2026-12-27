# Peta Fitur — SevnQuest (Jepang) → SevnQuest English

Setiap fitur SevnQuest diberi salah satu label:

| Label | Arti |
|---|---|
| **SALIN** | Kode dipakai apa adanya; hanya teks, nama, dan storage key yang diganti |
| **ADAPTASI** | Struktur & UI dipakai, isi/logika bahasa ditulis ulang |
| **GANTI** | Fitur khas Jepang dibuang, diganti fitur Inggris yang mengisi peran yang sama |
| **BUANG** | Tidak dibawa |
| **BARU** | Tidak ada di SevnQuest |

Lokasi file merujuk repo `sevnquest` (lihat `docs/audit/FEATURE_INVENTORY.md`).

---

## 1. Padanan konsep inti

Ini tabel terpenting: semua istilah di kode dan UI mengikuti padanan ini.

| SevnQuest (Jepang) | English | Kenapa padanan ini |
|---|---|---|
| JLPT N5 → N1 | **CEFR A1 → C2** (+ "Pre-A1/Sounds") | Standar level yang dikenal sekolah & kampus |
| Kana (hiragana/katakana) | **Sounds** (44 fonem, phonics, pola ejaan) | Sama-sama "lapisan paling dasar" sebelum kata |
| Kanji | **Word Parts** (prefix, root, suffix) | Kanji = komponen pembawa makna; dalam bahasa Inggris peran itu dipegang morfem (*pre-*, *dict*, *-tion*) |
| Kotoba | **Vocabulary** | |
| Bunpou | **Grammar** | |
| Dokkai | **Reading** | |
| Choukai | **Listening** | |
| — | **Speaking** (fase 3) | Bahasa Inggris butuh pelafalan; Jepang tidak memilikinya di SevnQuest |
| Furigana (bacaan di atas kanji) | **IPA** di bawah/di samping kata + tombol audio | Membantu membaca bunyi, bisa disembunyikan |
| Romaji | (tidak perlu) | Aksara sudah Latin |
| IME romaji→kana (`wanakana`, `JapaneseImeInput`) | Input biasa + **toleransi ejaan** (UK/US, huruf besar, typo 1 huruf untuk kata panjang di mode latihan) | |
| Stroke order kanji/kana (`hanzi-writer`, `KanjiWritingCanvas`) | **Spelling**: dengar audio → ketik kata | Menulis Inggris = mengeja, bukan menggores |
| Konjugasi (`morphology/inflectionEngine`) | **Verb Forms & Inflection**: V1/V2/V3, -ing, -s, comparative/superlative, plural | |
| Onyomi/kunyomi | **Pengucapan UK/US**, stressed syllable | |
| Kaigo, SSW (kosakata kerja) | **English for Work** (fase 3) | Jalur kosakata kerja |
| Tryout JLPT resmi | **Simulasi Tes Kemampuan** per level CEFR (soal orisinal) | Lihat PRD §11 soal merek |

---

## 2. Shell & navigasi

| Fitur | Label | Perubahan |
|---|---|---|
| Boot splash + retry muat modul | SALIN | logo/nama baru |
| Header + timer belajar | SALIN | |
| Navigasi bawah 7 tab | ADAPTASI | label baru (PRD §7); ikon disesuaikan |
| Back button, tab keep-alive, error boundary, toast | SALIN | |
| Onboarding spotlight + Panduan | ADAPTASI | teks tur baru; tambah langkah pilih aksen + placement test |
| PWA (`sw.js`, manifest) | ADAPTASI | nama cache baru (`sevnquest-en-v1`), ikon, warna tema |
| Pencarian universal (`universalSearch`, `indonesianText.ts`) | ADAPTASI | cari dalam Inggris **dan** Indonesia; normalisasi huruf besar/UK-US (*colour/color*) |
| **Placement test** | **BARU** | 20–30 soal adaptif (naik/turun level), hasil: perkiraan CEFR + item awal ditandai "sudah dikenal" (tidak dihitung MASTERED) |

## 3. Home, karakter, profil

| Fitur | Label | Perubahan |
|---|---|---|
| HomeView (sapaan, EXP, streak, Recall) | SALIN | |
| Lembar Status (level, EXP, HP/MP, atribut) | ADAPTASI | profil bahasa 5 pilar → Vocabulary, Grammar, Reading, Listening, Sounds/Spelling |
| Tier 10 + Ascend (gerbang 75%) | ADAPTASI | gerbang per CEFR: vocabulary + grammar + word parts (ganti kanji) — ECONOMY.md |
| Avatar tier (`assets/avatars`) | ADAPTASI | cek apakah ada unsur Jepang di gambar; bila ada, buat ulang. Nama tier tetap fantasi (Villager → Mythic Deity) dengan label CEFR |
| `generateAdaptiveRecommendation` (mati) | BUANG | |
| Atribut STR/AGI tanpa efek, potion, skin | SALIN apa adanya | jangan tambah utang; efek nyata = backlog |

## 4. Misi

| Fitur | Label | Perubahan |
|---|---|---|
| Guided Learning (`engine/curriculum/*`, wizard, panel) | ADAPTASI | lihat §4a |
| Misi lama `dm_*` tersembunyi | BUANG | state & UI-nya tidak dibawa |
| Misi mingguan | ADAPTASI | hanya misi yang punya pemicu hidup: streak 5 hari, clear 5 lantai Tower, 1 simulasi tes, 20 Bedah Soal |

### 4a. Kurikulum personal versi Inggris
- **Materi inti per level** = Vocabulary inti CEFR + Grammar CEFR + Word Parts level itu (+ Sounds untuk Pre-A1/A1).
- **Urutan**: Sounds → kata berfrekuensi tinggi dulu (peringkat frekuensi dari daftar terbuka) → Word Parts
  sebelum kata yang memakainya (padanan "kanji → kotoba yang memakainya") → Grammar sesuai prasyarat
  (padanan `bunpouOrder.ts`; contoh: *to be* → present simple → present continuous → past simple → …).
- Mode Kejar Tenggat / Waktu Tetap / Atur Keduanya: **salin** (`analyzePlan`, `planDay`).
- Beban menit per materi: heuristik baru (ECONOMY.md §5).
- Evaluasi mingguan 10 soal: **salin**.

## 5. Library

| Sub-fitur SevnQuest | English | Label | Catatan |
|---|---|---|---|
| Kotoba (daftar, filter, detail, tulis, audio, bookmark) | **Vocabulary** | ADAPTASI | filter: CEFR, kelas kata, topik, frekuensi; detail: IPA UK/US, audio dua aksen, arti ID, definisi EN singkat, contoh, kolokasi, word family, bentuk (plural/V2/V3), catatan "false friend" |
| Kotoba Insight (6 langkah) | **Word Insight** | ADAPTASI | 01 Kenali Kata (arti, IPA, audio, stress) · 02 Bedah Kata (prefix/root/suffix, bila ada) · 03 Asal Makna (hanya bila data etimologi ada) · 04 Keluarga Kata (*decide, decision, decisive*) · 05 Pemakaian (kolokasi + contoh) · 06 Uji Pemahaman. Langkah tanpa data disembunyikan (aturan yang sama) |
| Kanji (daftar, detail, kanvas, kosakata terkait) | **Word Parts** | GANTI | daftar morfem: arti, asal (Latin/Yunani/Inggris Kuno), contoh kata, kata terkait di Library |
| Kana | **Sounds** | GANTI | 44 fonem: simbol IPA, contoh kata, pola ejaan (*ee, ea, ie*), **minimal pairs** (*ship/sheep*, *thin/tin*), latihan dengar-pilih |
| Bunpou (rumus, sub-formula, contoh, kuis kecil) | **Grammar** | ADAPTASI | tambah bagian "Kesalahan umum penutur Indonesia" dan "Bandingkan" (mis. *since vs for*) |
| `GrammarAnimation` | ADAPTASI | animasi rumus (S + V + O, posisi kata) — tanpa efek berkilau |
| Dojo Konjugasi + Sandbox | **Verb Forms Dojo** | ADAPTASI | mesin infleksi baru (PORTING_GUIDE.md §5) |
| Soal: penjelajah, drill, simulasi ujian | **Questions** | ADAPTASI | bagian tes: Vocabulary & Grammar · Reading · Listening (aktif sejak awal karena audio TTS) |
| Bedah Soal (`questionInsight`) | **Bedah Soal** | ADAPTASI | Pahami Perintah → Bedah Kalimat → Analisis Pilihan → Kunci & Alasan → **Jebakan Umum** → Soal Serupa. `readingTraps` (jebakan bacaan kanji) diganti jebakan Inggris: false friends, tense, artikel, preposisi, agreement |
| Dokkai Library + Dokkai Study | **Reading** | ADAPTASI (fase 2) | teks bertingkat CEFR, ketuk kata → arti |
| Choukai Library (YouTube + transkrip) | **Listening** | ADAPTASI (fase 2) | jauh lebih mudah dari Jepang: banyak video Inggris punya caption |
| Kalimat Choukai di Recall | **Kalimat Listening di Recall** | ADAPTASI (fase 2) | id `ls:<videoId>:<startMs>`, isian kata hilang |
| Writing Companion (salin paragraf Jepang dengan tangan) | **Reading Companion** | ADAPTASI (fase 2) | tempel/pilih paragraf Inggris → ketuk kata/frasa → arti, IPA, bentuk dasar, pola grammar |
| `UniversalEntityModal` | SALIN | |

## 6. Notebook (Buku Saku)

| Fitur | Label | Perubahan |
|---|---|---|
| Deck bawaan Bookmark, deck kustom | SALIN | |
| Preset otomatis, deck dari topik (`deckBuilder`) | ADAPTASI | topik: sekolah, kerja, travel, kesehatan, teknologi, … |
| Deck AI | SALIN (fase 3) | prompt baru |
| Buku resmi/tematik | ADAPTASI | "buku" = daftar kata tematik buatan sendiri; jangan menyalin isi buku teks berhak cipta |
| Runner flashcard | SALIN | sisi depan: kata + audio; belakang: arti + IPA + contoh (bisa dibalik arah ID→EN) |
| Runner menulis | GANTI → **Runner spelling** | dengar → ketik, dinilai sistem (memperbaiki kelemahan "1/1 benar tanpa skor" di SevnQuest) |

## 7. World

### 7a. Arcade
| SevnQuest | English | Label |
|---|---|---|
| Kanji Speed Rush (kanvas 60 dtk) | **Spelling Speed Rush** (dengar → ketik, 60 dtk) | GANTI |
| Kotoba Guess | **Word Guess** (arti → kata / kata → arti) | ADAPTASI |
| Sudden Death Streak | **Sudden Death Streak** | SALIN (sumber kata baru) |
| Conjugation Speed Rush | **Verb Forms Rush** (V1 → V2/V3, 60 dtk) | ADAPTASI |
| Star Sentence Rush | **Sentence Order Rush** (susun kata jadi kalimat) | ADAPTASI |
| — | **Minimal Pair Duel** (dengar → pilih *ship*/*sheep*) | BARU (fase 2) |

### 7b. Dungeon (fase 2)
| SevnQuest | English |
|---|---|
| Menulis aksara | Spelling Hall |
| Gerbang Ingatan (flashcard) | SALIN |
| Kuil Tata Bahasa (sakubun) | Grammar Temple (perbaiki kalimat salah) |
| Altar Konjugasi | Verb Forms Altar |
| Arena Kuis Cepat | SALIN |
| Kanji Extreme (100 stage) | **Spelling Bee 100** (kata makin sulit) |
| Kreasi Kalimat Pola | Pattern Builder |
| Papan Tulis Pola | Pattern Board |
| Grammar Fusion | **Sentence Fusion** (gabung dua kalimat: relative clause, conditional, conjunction) |
| Perpustakaan Teks (Text Study) | Reading Study |
| Imersi (YouTube karaoke) | Immersion (caption Inggris) |

### 7c. Tower (100 lantai)
Struktur, graf prasyarat, Room (lesson/choice/pair/build/pick), dan reward **SALIN**. Konten **ditulis ulang**:
- **Menara 1 (001–016)**: Sounds (vokal pendek/panjang, konsonan sulit /θ/ /ð/ /v/), alfabet & ejaan,
  *to be*, angka, 100 kata pertama.
- **Menara 2 (017–100)**: kata A1–A2, Word Parts dasar, grammar A1–A2, verb forms; Penjaga tiap kelipatan 10.
- **Perbaiki sekalian**: Room membawa `entityId` sehingga clear lantai memperbarui mastery/Recall
  (di SevnQuest belum; lihat ROADMAP SevnQuest "Jembatan Tower → Recall").

## 8. Recall (SRS)
**SALIN** seluruh `engine/recall/*` dan `buildSmartRecallQueue`. Engine soal:
| Engine SevnQuest | English |
|---|---|
| Pilihan ganda kurasi | SALIN |
| Konteks (isi kalimat) | SALIN — gap-fill |
| Canvas menulis | GANTI → **Spelling** (dengar → ketik) |
| Grammar Fusion | → Sentence Fusion |
| Konjugasi | → Verb Forms |
| Listening (kotoba) | SALIN — dengar → pilih arti |
| Dokkai/Choukai | → Reading / Kalimat Listening |
| — | **BARU**: Minimal pair (dengar → pilih kata) untuk kategori Sounds |

Aturan "hasil Recall harus dinilai sistem, bukan penilaian diri" tetap berlaku.

## 9. Leaderboard, akun, sosial, monetisasi

| Fitur | Label | Catatan |
|---|---|---|
| Leaderboard all-time & mingguan, RPC aman | SALIN | proyek Supabase baru, migrasi disalin |
| Auth email + Google | SALIN | Client ID Google baru |
| Pengaturan | ADAPTASI | aksen UK/US, tampilkan IPA, tampilkan terjemahan ID, kecepatan TTS, tema |
| Monetisasi donasi QRIS, badge donatur, akses Gratis/Full | SALIN (fase 2) | batas Gratis: K5 di PRD |
| Kunci & perangkat (`access_keys`, `DeviceGate`) | SALIN (fase 2) | |
| Pengumuman, Kotak Pos & surat | SALIN (fase 2) | |
| Ruang Kelas (guru) | SALIN (fase 2) | `itemSource`/`quizBuilder` diarahkan ke data Inggris |
| Komunitas & dukungan di Home | ADAPTASI | tautan baru |

## 10. Maskot & pemandu
| SevnQuest | English | Label |
|---|---|---|
| Naga Pemandu (`engine/dragon`, `components/dragon`) | **Pemandu baru** (usulan: rubah pustakawan, lihat DESIGN_SYSTEM.md §8) | ADAPTASI — mesin intent & tur disalin, aset & teks baru |

## 11. Mesin bahasa (lib internal)

| SevnQuest | English | Label |
|---|---|---|
| `morphology/inflectionEngine` | `morphology/englishInflection` (aturan reguler + tabel irregular) | GANTI |
| `syntax/patternSchemas`, `particleRules` | pola kalimat Inggris; `particleRules` → **preposition & article rules** | GANTI |
| `synthesis/sentenceSynthesizer`, `practice/sentenceBuilderEngine` | ADAPTASI (urutan kata SVO) | |
| `registry/entityRegistry`, `traits/traits` | SALIN (jenis entitas baru) | |
| `textStudy/textAnalyzer` (longest-match atas DB Jepang) | **tokenizer Inggris** (spasi + tanda baca + lemmatizer sederhana dari tabel bentuk) | GANTI |
| `utils/furiganaUtils`, `imeEngine`, `kotobaInsight/readingSplit`, `questionInsight/readingTraps`, `data/kanaStrokeDict`, `public/data/*-strokes` | — | BUANG |
| `utils/audio` (TTS + SFX) | SALIN, pilih suara `en-US`/`en-GB` | ADAPTASI |

## 12. Yang sengaja tidak dibawa (BUANG)
Kode mati yang tercatat di `docs/audit/FEATURE_INVENTORY.md §12` dan `TECHNICAL_DEBT.md`:
`engine/tower/*` lama, `stageProgress`/`data/world`, `templateDecks`, `entityAdapters`,
`grammarHighlight`, `questionUtils`, misi `dm_*`, field `PlayerStats` tak terpakai
(`currentWorldId`, `categoryMastery`, dst.), dependensi tak terpakai (`express`, `dotenv`, `jimp`).
Detail langkah di PORTING_GUIDE.md §3.
