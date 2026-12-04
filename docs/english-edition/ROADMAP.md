# Roadmap — SevnQuest English

Estimasi untuk **1 developer + 1–2 penyusun konten** 🔶. Jalur kritis adalah konten (CONTENT_MODEL.md §6),
bukan kode. Fase kode dan konten berjalan paralel.

## Fase 0 — Keputusan & persiapan (±1 minggu)
| Item | Selesai bila |
|---|---|
| Pemilik menjawab K1–K10 (PRD §13) | tabel keputusan diisi di PRD (versi 0.2) |
| Nama, domain, logo kerja | domain terdaftar |
| Uji palet & tekstur di HP nyata (DESIGN_SYSTEM.md) | screenshot kedua tema disetujui |
| Sumber data: cek lisensi NGSL, Wiktionary/Kaikki, Tatoeba, CMUdict | catatan lisensi + tanggal cek di `docs/LICENSES.md` |

## Fase 1 — Fondasi fork (±2–3 minggu)
PORTING_GUIDE.md langkah 1–4 + 7 (tes yang disalin).
| Selesai bila |
|---|
| Repo baru, CI hijau; proyek Supabase baru dengan migrasi inti (`user_saves`, leaderboard, score events, mastery, activity, visitors) |
| Kode mati & khas Jepang terbuang; aplikasi jalan dengan fixture Inggris kecil |
| Storage key prefiks `seq_`, tipe `PlayerStats`/konten baru, `tsc` bersih |
| Palet & tekstur "Linen & Letterpress" terpasang di kedua tema |

## Fase 2 — MVP inti (±6–8 minggu kode; konten paralel)
| Blok | Selesai bila |
|---|---|
| Mesin bahasa (PORTING §5) | golden test infleksi ≥ 200 kasus hijau; tokenizer & lemmatizer teruji |
| Library: Vocabulary, Grammar, Word Parts, Sounds, Questions, Verb Forms Dojo | semua tab terbuka dengan data A1; detail kata menampilkan IPA US/UK + audio |
| Word Insight & Bedah Soal | langkah tanpa data tersembunyi; Bedah Soal menampilkan jebakan untuk ≥ 80% soal ber-`trap` |
| Spelling (Recall, Notebook, Arcade) | jawaban dinilai sistem; UK/US diterima |
| Recall + Guided Learning | kurikulum A1 terbangun; misi harian adaptif berjalan 7 hari simulasi (tes) |
| Tower 100 lantai (konten A1–A2) | lantai memperbarui mastery item (jembatan Tower → Recall) |
| Arcade 5 mode, Leaderboard, Status, Ascend | gerbang A1 berfungsi |
| Placement test | 20–30 soal; hasil mengisi `targetCefr` & penandaan awal |
| **Konten MVP**: Sounds + A1–B1 (CONTENT_MODEL.md §6) | `content.golden.test` hijau; semua inti `reviewed` |

## Fase 3 — Beta tertutup (±2 minggu)
| Selesai bila |
|---|
| 20–50 penguji (pelajar, mahasiswa, 1–2 guru) memakai ≥ 7 hari |
| Laporan materi salah ≤ 2 per 1.000 materi dibuka; bug kritis 0 |
| Pemeriksaan rilis PORTING_GUIDE.md §9 lulus semua |
| Metrik aktivasi & D7 terukur (instrumentasi PRD §10) |

## Fase 4 — Rilis publik MVP
Rilis; pantau metrik PRD §10 selama 4 minggu; setel ulang heuristik menit (ECONOMY.md §5) dari data.

## Fase 5 — Pasca-MVP (urut nilai)
1. Konten B2 + simulasi tes B2.
2. Reading Library & Reading Study; Listening Library (YouTube + transkrip) + Kalimat Listening di Recall.
3. Monetisasi donasi (salin PRD Monetisasi; batas Gratis = keputusan K5).
4. Ruang Kelas (guru), Pengumuman, Kotak Pos.
5. Dungeon (disesuaikan), Imersi YouTube, Reading Companion, Sentence Fusion, Minimal Pair Duel.
6. Maskot pemandu (setelah aset jadi).
7. Eksperimen: Speaking (Web Speech), Deck AI, English for Work, konten C1–C2, UI bahasa Inggris.

## Risiko jadwal
- Konten tertinggal → rilis MVP dengan A1–A2 saja, B1 menyusul (saklar level di Library).
- Suara TTS bermasalah di perangkat tertentu → audio pra-render untuk ±1.000 kata A1–A2 (perlu cek lisensi suara).
