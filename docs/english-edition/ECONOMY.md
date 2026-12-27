# Ekonomi EXP, Level, Tier — versi Inggris

Basis: `docs/audit/EXP_ECONOMY.md` SevnQuest. Yang **sama persis** cukup dirujuk; yang berubah ditulis lengkap.

## 1. Yang disalin tanpa perubahan ✅
- Representasi EXP bulat + `expFraction` (`utils/expAward.ts`).
- Rumus level: `L = max(1, ⌊(−1 + √(9 + 0,16·EXP)) / 2⌋)`; EXP awal level L = `25L² + 25L − 50`.
- Salinan SQL `nq_level_for_exp`/`nq_tier_for_exp` (ganti prefiks fungsi bila mau, mis. `eq_`), batas kredit
  leaderboard 400 EXP/menit.
- Pintu tunggal `awardExp` + ledger + `REWARD_POLICY` + batas EXP harian per keluarga.
- Multiplier engine: flip 0,005 · flashcard 1,0 · quiz 1,2 · writing→**spelling 1,5** · sentence 2,0 ·
  recall 1,0 · arcade 0,35.
- Interval SRS `[1,2,4,7,14,30]`, ambang status mastery (COMPLETED/MASTERED/PERFECTED).
- Recall: 40 jawaban/hari, 10 materi baru/hari, Latihan Ekstra.

## 2. Tier ↔ CEFR

Ambang EXP tier **sama** dengan SevnQuest (agar laju naik tier sudah teruji). Yang berubah: label level.

| Tier | EXP | Level awal | Nama | Label CEFR | Gerbang Ascend |
|---|---|---|---|---|---|
| T1 | 0 | 1 | Villager | Pre-A1 | — |
| T2 | 1.200 | 6 | Novice | A1 | **ya**: Sounds + A1 ≥ 75% |
| T3 | 4.000 | 12 | Apprentice | A2 | — |
| T4 | 10.000 | 19 | Squire | A2+ | **ya**: A2 ≥ 75% |
| T5 | 22.000 | 29 | Knight | B1 | — |
| T6 | 45.000 | 41 | Elite Knight | B1+ | **ya**: B1 ≥ 75% |
| T7 | 80.000 | 56 | Paladin | B2 | — |
| T8 | 135.000 | 73 | Hero | B2+ | **ya**: B2 ≥ 75% |
| T9 | 210.000 | 91 | Champion | C1 | — |
| T10 | 320.000 | 112 | Mythic Deity | C2 | — |

**Gerbang Ascend versi Inggris**: Vocabulary, Grammar, dan Word Parts level itu masing-masing ≥ 75%
**dan** rata-rata ≥ 75% (padanan kanji/kotoba/bunpou). Di gerbang A1, Word Parts diganti **Sounds**
(Word Parts baru relevan mulai A2). Definisi "dikuasai" sama: `masteryPercentage ≥ 70` atau MASTERED/PERFECTED.

> Perbaiki sekalian (utang SevnQuest): kirim **tier efektif** (yang digerbang) ke leaderboard, bukan tier
> murni-EXP, agar tampilan in-app dan papan skor sama.

## 3. Base EXP per materi

Rumus SevnQuest memakai jumlah goresan & jumlah kanji. Padanan Inggris memakai **suku kata, panjang
ejaan, dan ketidakteraturan**.

### 3.1 Level base
| CEFR | PRE_A1 | A1 | A2 | B1 | B2 | C1 | C2 |
|---|---|---|---|---|---|---|---|
| Vocabulary | 12 | 15 | 22 | 32 | 48 | 65 | 80 |
| Grammar | — | 25 | 35 | 50 | 70 | 95 | 110 |
| Word Part | — | 20 | 30 | 45 | 65 | 90 | 100 |
| Sound | 12 | 15 | — | — | — | — | — |
| Soal kuis per butir | 15 | 18 | 25 | 35 | 50 | 70 | 80 |
Nilai A1–C1 sengaja menyamai N5–N1 SevnQuest.

### 3.2 Rumus
| Jenis | Rumus |
|---|---|
| Vocabulary | `base(cefr) + 2·suku_kata + 4·[ejaan tak beraturan] + 3·[phrasal verb/idiom]` |
| Grammar | `base(cefr) + 5·jumlah_subFormula` |
| Word Part | `base(cefr) + 2·min(jumlah_contoh_kata, 10)` |
| Sound | `base + 3·jumlah_pola_ejaan` |

`[ejaan tak beraturan]` = 1 bila ejaan tidak bisa ditebak dari bunyi (daftar manual: *colonel*, *yacht*,
*Wednesday*, …) atau kata kerja/plural tak beraturan. Hitung di skrip konten dan simpan sebagai `baseExp`
di JSON agar tidak dihitung ulang di klien 🔶.

Contoh: *book* (A1, 1 suku) = 15 + 2 = 17 · *beautiful* (A1, 3 suku) = 15 + 6 = 21 ·
*give up* (A2, phrasal) = 22 + 4 + 3 = 29 · present perfect (A2, 3 sub-rumus) = 35 + 15 = 50.

### 3.3 Spelling (pengganti bonus menulis kanji)
`perf = clamp(mult/1,2 ; 0,8 ; 1,25)` dengan
`mult = 1,2 + 0,35·[tanpa petunjuk huruf] + 0,25·[sekali coba benar] + 0,10·[waktu ≤ max(8 dtk; 1,5 dtk·huruf)]`.
Diputar ulang audio tidak mengurangi skor (penting untuk pelajar dengar).

## 4. Kebijakan reward (`REWARD_POLICY`) — perubahan dari SevnQuest

| Sumber | SevnQuest | English |
|---|---|---|
| `writing_practice` | hari × materi (5), keluarga `writing` 2.000/hari | → **`spelling_practice`**, sama |
| `conjugation_dojo` | hari × (verb\|bentuk) | → **`verb_forms_dojo`**, sama |
| `fusion_*` | | → `sentence_fusion_*`, sama |
| `tryout_exam` | 1×/ujian/hari + keluarga 2.400 | sama (+ **batas harian total**, rekomendasi audit SevnQuest) |
| `placement_test` | — | **baru**: 1× seumur akun, 200 EXP tetap |
| `word_insight` | — | **baru**: 1×/kata/hari, `base·0,5` setelah langkah 06 dijawab benar |
| `minimal_pair` | — | **baru**: hari × pasangan, 1; masuk keluarga `drill` |
| `dungeon_session` | dibayar walau salah | **hanya jawaban benar** dibayar penuh; salah 0 🔶 (keputusan K4 SevnQuest diputus di sini) |
| Tower | clear pertama | sama, **dan** memperbarui mastery item di Room |

## 5. Beban menit kurikulum (Guided Learning)
Heuristik awal (disetel ulang dari data `user_activity` setelah 4 minggu) 🔶:

| Materi | Menit belajar baru | Menit per review SRS |
|---|---|---|
| Vocabulary A1–A2 | 1,0 | 0,25 |
| Vocabulary B1–B2 | 1,5 | 0,3 |
| Vocabulary C1–C2 | 2,0 | 0,4 |
| Grammar | 6 × pengali level (A1 1,0 · A2 1,2 · B1 1,4 · B2 1,6 · C1 1,8) | 1,0 |
| Word Part | 2,0 | 0,3 |
| Sound | 4,0 | 0,5 |

## 6. Total konten vs ambang tier (cek kewajaran)
Dengan target MVP (CONTENT_MODEL.md §6): ±2.500 kata × rata-rata ±22 EXP ≈ 55.000;
±120 grammar × ±40 ≈ 4.800; ±80 word parts × ±35 ≈ 2.800; Tower ≈ 23.000. Total "sekali selesai"
±86.000 EXP ≈ T7 — ditambah Recall & misi, pemain yang menuntaskan A1–B1 akan mencapai T6–T7 (B1+/B2).
**Konsekuensi**: label CEFR tier bisa mendahului kemampuan nyata. Karena itu gerbang Ascend (berbasis
penguasaan, bukan EXP) **wajib aktif sejak hari pertama**.

## 7. Gold & sink
Sama dengan SevnQuest (Dojo istirahat, potion). Backlog: streak freeze & toko kosmetik sebagai sink gold
(rekomendasi roadmap SevnQuest Gelombang 3).
