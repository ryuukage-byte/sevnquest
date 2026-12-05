# PRD — SevnQuest English (nama kerja)

| | |
|---|---|
| Versi | 0.1 (draft untuk review pemilik) |
| Tanggal | 4 Desember 2026 |
| Basis kode | Fork dari `sevnquest` (commit `7b797ae`) |
| Status | Draft. Bagian bertanda 🔶 menunggu keputusan pemilik (daftar di §13) |

---

## 1. Ringkasan

SevnQuest English adalah web app (PWA) belajar **bahasa Inggris** untuk penutur bahasa Indonesia,
dari bunyi dasar (phonics) sampai CEFR C2, dibungkus sebagai RPG: EXP, level, tier, misi, menara,
arcade, dungeon, dan papan peringkat.

Produk ini **menyalin layout, alur, dan mesin** SevnQuest (Jepang) yang sudah teruji di produksi:
Recall (SRS), reward ledger, kurikulum personal (Guided Learning), Buku Saku (deck), Bedah Soal,
Ruang Kelas, monetisasi donasi QRIS, sinkron cloud. Bagian yang khas bahasa Jepang diganti padanan
yang masuk akal untuk bahasa Inggris, dan identitas visualnya dibuat baru (bukan washi & sashiko).

**Satu kalimat:** "SevnQuest, tapi untuk bahasa Inggris: kosakata, grammar, pelafalan, dan
mendengar, dengan sistem RPG dan SRS yang sama."

## 2. Latar belakang

- SevnQuest sudah punya mesin belajar lengkap: ±83 ribu baris kode, 50+ file tes, monetisasi dan
  Ruang Kelas yang sudah live. Sebagian besar mesin itu tidak bergantung pada bahasa Jepang.
- Pasar belajar bahasa Inggris di Indonesia jauh lebih besar dari bahasa Jepang (sekolah, kampus,
  syarat kerja/beasiswa), tetapi app yang ada umumnya tidak menjelaskan **dalam bahasa Indonesia**
  kenapa sebuah jawaban salah, dan jarang menyasar kesalahan khas penutur Indonesia (tense, artikel,
  -s orang ketiga, false friends seperti *actual*, *sympathy*, *pathetic*).
- Membangun dari nol butuh berbulan-bulan; fork + adaptasi bisa mencapai MVP jauh lebih cepat
  (estimasi di ROADMAP.md).

## 3. Target pengguna

| Persona | Kebutuhan | Prioritas |
|---|---|---|
| **Pelajar SMP/SMA** | Kosakata & grammar sekolah, latihan soal, belajar tanpa bosan | Utama |
| **Mahasiswa & pencari beasiswa** | Naik dari B1 ke B2/C1, latihan reading/listening gaya tes kemampuan | Utama |
| **Pekerja** | Kosakata kerja, email, percakapan dasar | Kedua |
| **Guru/les privat** | Memberi tugas & memantau murid (Ruang Kelas) | Kedua |
| **Pemula total** | Bunyi & ejaan dasar, 500 kata pertama | Kedua |

Bahasa UI: **Indonesia** ✅ (sama seperti SevnQuest). Penjelasan materi: Indonesia, dengan istilah
Inggris di dalam materi. Opsi UI bahasa Inggris penuh: fase berikutnya 🔶.

## 4. Tujuan & non-tujuan

### Tujuan
1. MVP live dengan konten **Phonics + A1–B1** lengkap (lihat target di CONTENT_MODEL.md §6).
2. Semua mesin inti SevnQuest berjalan untuk bahasa Inggris: Recall, kurikulum personal, deck,
   misi, menara, arcade, leaderboard, sinkron cloud.
3. Pengguna bisa melihat **kemajuan per level CEFR** (berapa persen kata/grammar A2 yang dikuasai).
4. Setiap materi punya audio (TTS) dan transkripsi IPA; setiap soal punya pembahasan berbahasa Indonesia.
5. Identitas visual sendiri yang tetap terasa satu keluarga dengan SevnQuest (layout sama, material beda).

### Non-tujuan (versi ini)
- Tidak membuat percakapan AI (chatbot speaking) di MVP.
- Tidak menilai esai/writing panjang secara otomatis.
- Tidak menyalin soal resmi tes berlisensi (TOEFL®, IELTS™, TOEIC®). Semua soal orisinal (§11).
- Tidak menyatukan akun dengan SevnQuest Jepang di MVP (usulan; lihat keputusan K3 di §13).
- Tidak ada app native; tetap PWA.

## 5. Prinsip produk

1. **Dijelaskan, bukan hanya dinilai.** Tiap salah jawab bisa dibedah (Bedah Soal) dalam bahasa Indonesia.
2. **Recall adalah pusat.** Semua latihan yang dinilai sistem masuk mastery dan jadwal SRS.
3. **Tidak mengarang.** Arti, IPA, contoh kalimat, dan pembahasan berasal dari data atau kurasi manusia.
4. **Donasi bukan pay-to-win.** Papan donatur terpisah dari papan skor belajar (warisan PRD Monetisasi).
5. **Ringan di HP murah & koneksi lambat.** Data dipecah per level CEFR, dimuat saat dibutuhkan.

## 6. Ruang lingkup fitur

Detail per fitur dan asalnya di SevnQuest ada di FEATURE_MAPPING.md. Ringkasan:

### 6.1 MVP (wajib saat peluncuran)

| # | Fitur | Asal SevnQuest | Catatan bahasa Inggris |
|---|---|---|---|
| F1 | Shell: header, navigasi bawah 7 tab, onboarding, PWA, tema gelap/terang | Salin | Nama tab disesuaikan (§7) |
| F2 | Akun & sinkron cloud (email + Google) | Salin | Proyek Supabase baru |
| F3 | **Library → Vocabulary**: daftar, filter CEFR/kelas kata/topik, detail (IPA UK/US, audio, arti ID, definisi EN, contoh, kolokasi, word family) | Adaptasi dari Kotoba | Ganti furigana → IPA |
| F4 | **Library → Grammar**: pola, rumus, penjelasan, contoh, kesalahan umum penutur Indonesia, kuis kecil | Adaptasi dari Bunpou | |
| F5 | **Library → Word Parts** (prefix, root, suffix) | **Ganti** Kanji | Komponen pembentuk makna, padanan kanji |
| F6 | **Library → Sounds** (44 fonem, minimal pairs, pola ejaan) | **Ganti** Kana | |
| F7 | **Library → Questions**: bank soal, drill, simulasi tes per level CEFR | Adaptasi | Soal orisinal |
| F8 | **Bedah Soal** (Question Insight) | Adaptasi | + "jebakan penutur Indonesia" |
| F9 | **Word Insight** (pelajaran 1–3 menit per kata) | Adaptasi dari Kotoba Insight | Langkah baru (§FEATURE_MAPPING) |
| F10 | **Verb Forms Dojo** (irregular verbs, tense, perbandingan, plural) | Adaptasi dari Dojo Konjugasi | Mesin infleksi Inggris baru |
| F11 | **Spelling practice** (dengar → ketik) | **Ganti** kanvas menulis kanji | Toleransi UK/US |
| F12 | **Recall (SRS)** | Salin | Engine soal baru: spelling, listening, gap-fill |
| F13 | **Misi harian = Guided Learning** (kurikulum personal) | Adaptasi | Target = level CEFR, urutan per frekuensi |
| F14 | **Buku Saku** (deck, flashcard, preset, deck dari topik) | Salin | Runner menulis → runner spelling |
| F15 | **World: Arcade** 5 mode | Adaptasi | Lihat mapping per mode |
| F16 | **World: Tower** 100 lantai | Adaptasi (konten ditulis ulang) | Menara 1 = Sounds & 300 kata pertama |
| F17 | Leaderboard all-time & mingguan | Salin | |
| F18 | Lembar Status, tier, Ascend | Adaptasi | Tier ↔ CEFR (ECONOMY.md) |
| F19 | Pengaturan (audio, aksen UK/US, kecepatan TTS, tampilkan IPA, tampilkan terjemahan, tema) | Adaptasi | Ganti toggle furigana |
| F20 | **Placement test** (tes penempatan 10–15 menit) | **Baru** | Mengisi target CEFR & pengetahuan awal |

### 6.2 Fase 2 (setelah MVP stabil)
Konten B2–C2; Dungeon 11 jenis (disesuaikan); Reading Library + Reading Study; Listening Library
(video YouTube + transkrip) dan **Kalimat Listening di Recall** (padanan Kalimat Choukai);
Imersi YouTube (karaoke caption); Reading Companion (padanan Writing Companion); Sentence Fusion;
monetisasi (QRIS donasi); Ruang Kelas; Kotak Pos & pengumuman; maskot pemandu.

### 6.3 Fase 3 (eksperimen)
Speaking: cek pelafalan dengan Web Speech API (hanya browser yang mendukung); Deck AI; jalur khusus
(English for Work, persiapan tes kemampuan); UI bahasa Inggris penuh.

## 7. Struktur navigasi

Navigasi bawah tetap 7 tab (sama dengan SevnQuest), nama disesuaikan 🔶:

| SevnQuest | English | Isi |
|---|---|---|
| Castle | **Home** (Hall) | sapaan, EXP, streak, tombol Recall, pencarian |
| World | **World** | Arcade, Dungeon, Tower |
| Misi | **Quests** | Guided Learning + mingguan |
| Rank | **Rank** | leaderboard |
| Library | **Library** | Vocabulary, Grammar, Word Parts, Sounds, Reading, Listening, Questions |
| Buku Saku | **Notebook** | deck & buku |
| Menu | **Menu** | pengaturan, akun, dukungan |

## 8. Alur utama pengguna

1. **Pertama kali**: splash → pilih aksen (UK/US, bisa diganti) → placement test singkat (boleh dilewati)
   → hasil: perkiraan level CEFR + rekomendasi target → setup Guided Learning (mode tenggat / waktu tetap)
   → tur onboarding.
2. **Harian**: buka Home → Recall (item jatuh tempo) → misi harian (materi baru sesuai jatah) →
   opsional Arcade/Tower → klaim misi.
3. **Saat salah jawab**: tombol Bedah Soal → langkah demi langkah → "Soal serupa" → item masuk Recall.
4. **Belajar kata**: Library → kata → Word Insight (6 langkah) → simpan ke Notebook.

## 9. Kebutuhan non-fungsional

| Aspek | Target |
|---|---|
| Performa | Muat awal ≤ 3 dtk di 4G Android kelas menengah; tidak ada chunk data > 2 MB (SevnQuest: kotoba 8,5 MB, jangan diulang) |
| Offline | Materi level yang sudah dibuka dan Recall jalan offline (PWA) |
| Aksesibilitas | WCAG 2.1 AA: kontras teks ≥ 4,5:1 (sudah dihitung di DESIGN_SYSTEM.md), target sentuh ≥ 44px, semua audio punya teks |
| Viewport | Mematuhi `UI_POSITIONING_STANDARD` (disalin) |
| Audio | TTS Web Speech dengan pilihan suara en-GB/en-US; fallback pesan jelas bila browser tak punya suara Inggris |
| Keamanan | RLS di semua tabel user, RPC `SECURITY DEFINER` untuk skor (salin pola SevnQuest), tambah CSP |
| Data | Tidak ada PII dikirim ke pihak ketiga; email di panel admin diburamkan (warisan) |

## 10. Metrik keberhasilan

| Metrik | Definisi | Target 3 bulan setelah rilis 🔶 |
|---|---|---|
| Aktivasi | % akun baru yang menyelesaikan 1 sesi Recall/misi di hari pertama | ≥ 50% |
| Retensi D7 / D30 | % pengguna aktif belajar di hari ke-7 / ke-30 | ≥ 25% / ≥ 12% |
| Kebiasaan | median hari aktif per minggu (pengguna aktif) | ≥ 3 |
| Pembelajaran | rata-rata item baru yang mencapai MASTERED per pengguna aktif per minggu | ≥ 30 |
| Kualitas konten | laporan "materi salah" per 1.000 materi dibuka | ≤ 2 |
| Monetisasi (fase 2) | jumlah donatur bulanan yang menutup biaya server | ≥ titik impas |

Instrumentasi memakai `user_activity` dan `rewardLedger` yang sudah ada; tambah event `placement_done`,
`insight_open`, `report_content`.

## 11. Konten & hukum

- **Merek tes**: TOEFL®, TOEIC® (ETS), IELTS™ (British Council/IDP/Cambridge) adalah merek dagang.
  Jangan memakai nama itu sebagai nama fitur atau mengklaim "soal asli". Boleh menulis
  "latihan berformat mirip … (tidak berafiliasi)" setelah dicek ulang 🔶. Nama fitur default:
  **"Simulasi Tes Kemampuan"** per level CEFR.
- **Daftar kata berhak cipta**: Oxford 3000/5000 dan English Vocabulary Profile **tidak boleh disalin**.
  Level CEFR ditetapkan sendiri dari data terbuka (frekuensi + kurasi). Sumber yang aman ada di
  CONTENT_MODEL.md §5.
- **Atribusi**: data CC BY / CC BY-SA wajib diatribusikan di README dan halaman Tentang (pola sama dengan
  atribusi JMdict di SevnQuest).
- **Audio**: TTS browser tidak disimpan/didistribusikan. Bila nanti memakai audio rekaman, perlu lisensi.

## 12. Risiko

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Konten adalah pekerjaan terbesar (arti ID, contoh, pembahasan) | MVP molor | Mulai dari data terbuka + pipeline skrip; kurasi manusia fokus A1–B1; target per fase |
| Kualitas terjemahan Indonesia dari mesin | Materi salah | Tandai `reviewStatus`; hanya `reviewed` yang masuk kurikulum inti; tombol laporkan |
| Suara TTS Inggris tidak tersedia di sebagian Android | Listening & spelling tak jalan | Deteksi suara saat boot; fallback teks + pesan; fase 2 pertimbangkan audio pra-render untuk A1 |
| Web Speech recognition tidak merata | Fitur speaking tak andal | Speaking di fase 3, ditandai eksperimen |
| Fork menyimpan utang teknis SevnQuest (state mati, `usePlayerActions` besar, kotoba 8,5 MB) | Lambat & rumit | PORTING_GUIDE.md: buang kode mati **sebelum** adaptasi |
| Dua codebase harus dirawat | Perbaikan bug dobel | Catat modul bersama; fase lanjut pertimbangkan paket bersama (monorepo) 🔶 |
| Kemiripan visual memicu kebingungan merek | Pengguna salah kira | Palet, tekstur, maskot, logo baru (DESIGN_SYSTEM.md) |

## 13. Keputusan yang dibutuhkan dari pemilik 🔶

| # | Pertanyaan | Usulan default |
|---|---|---|
| K1 | Nama produk & domain | "SevnQuest English" sebagai nama kerja; nama final menyusul |
| K2 | Aksen default | US untuk ejaan & audio default, UK bisa dipilih; IPA tampil sesuai pilihan |
| K3 | Akun bersama dengan SevnQuest Jepang? | **Terpisah** (proyek Supabase baru). Satu akun bersama menambah kerumitan RLS & billing |
| K4 | Donasi Full berlaku di kedua app? | Terpisah dulu; paket gabungan dibahas setelah ada data |
| K5 | Akses Gratis | Sounds + A1 penuh + Tower lantai 001–060 + Bedah Soal 3/hari (cermin "kana sampai N5") |
| K6 | Maskot | Lihat DESIGN_SYSTEM.md §8 (usulan: rubah pustakawan) |
| K7 | Target ujian khusus (persiapan tes kemampuan) masuk fase berapa | Fase 3 |
| K8 | Perlu UI bahasa Inggris penuh? | Tidak di MVP |
| K9 | Aturan "tanpa sparkle" dan "tanpa gradient" tetap berlaku | Ya, disalin ke `templates/CLAUDE.template.md` |
| K10 | Siapa yang mengkurasi konten (arti ID, pembahasan) | Pemilik + 1–2 kontributor; perlu rencana kapasitas |

## 14. Dokumen terkait
FEATURE_MAPPING.md · CONTENT_MODEL.md · DESIGN_SYSTEM.md · ECONOMY.md · PORTING_GUIDE.md · ROADMAP.md ·
templates/CLAUDE.template.md
