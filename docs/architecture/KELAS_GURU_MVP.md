# Rancangan Teknis — Ruang Kelas (Mode Guru) MVP

Status: **MVP selesai (tahap 1-6) dan diluncurkan.** Migrasi diterapkan ke proyek live 2026-12-02
(`20261202054420_classroom`) bersama uji asap dalam satu transaksi; `CLASSROOM_ENABLED = true`.

## 1. Tujuan & ruang lingkup

Guru bahasa Jepang bisa membuat kelas, memberi tugas hafalan dan menulis dari konten SevnQuest,
lalu melihat siapa yang sudah mengerjakan dan berapa nilainya, tanpa memeriksa manual.

### Masuk MVP

| # | Fitur | Keterangan |
|---|---|---|
| F1 | Kelas + kode gabung | Guru membuat kelas, dapat kode 6 karakter + link. Siswa bergabung lewat kode. |
| F2 | Tugas **hafalan kosakata** | Kuis pilihan ganda/ketik dari `kotoba.json`, arah JP→ID / ID→JP / kanji→bacaan. Dinilai server. |
| F3 | Tugas **hafalan kanji** | Kuis makna/bacaan dari `kanji.json`. Dinilai server. |
| F4 | Tugas **menulis kanji/kana** | Memakai `KanjiWritingCanvas` (hanzi-writer) mode ujian: tanpa watermark, animasi, petunjuk. Nilai dari jumlah kesalahan goresan. |
| F5 | Dasbor guru | Tabel siswa × tugas (status + nilai) dan rincian per tugas (item yang paling sering salah). |
| F6 | Hadiah game | Pengerjaan pertama sebuah tugas memberi EXP/gold lewat `utils/rewards.ts`. |

### Tidak masuk MVP (fase berikutnya)

Tugas lisan/rekaman, sakubun, bunpou/konjugasi, dokkai, ekspor Excel/PDF, leaderboard kelas,
banyak guru per kelas, notifikasi push, tugas dari deck buatan guru sendiri.

## 2. Keputusan desain utama

1. **Tidak ada peran "guru" terpisah.** Siapa pun yang login bisa membuat kelas; pemilik kelas
   (`classes.teacher_id`) adalah gurunya. Tamu (anon) tidak bisa membuat atau bergabung ke kelas,
   sama seperti fitur surat.
2. **Semua penulisan lewat RPC `security definer`**, tabel hanya bisa di-SELECT lewat RLS. Pola ini
   sama dengan `supabase/migrations/20261107_messages.sql` dan `20261107b_letters.sql`.
3. **Snapshot item saat tugas dibuat.** Tugas menyimpan salinan item (kata, bacaan, makna) di
   `assignment_items`, bukan hanya id. Alasannya: (a) server bisa menilai jawaban tanpa memuat
   `kotoba.json`, (b) tugas tidak berubah walau data kamus diperbarui.
4. **Nilai dihitung server, bukan dikirim klien.** Klien mengirim *jawaban*, `submit_attempt`
   membandingkannya dengan snapshot. Klien tidak bisa mengirim "nilai 100".
   Batasan jujur: kunci jawaban tetap ada di bundle aplikasi (kamus offline), jadi ini mencegah
   manipulasi nilai dan nyontek kasual, bukan siswa yang membongkar aplikasi. Untuk tugas menulis,
   server hanya bisa memercayai jumlah kesalahan goresan yang dilaporkan klien (dibatasi/clamp).
5. **Tier akses:** item yang ditugaskan guru boleh dikerjakan siswa *di dalam runner tugas* walaupun
   tier siswa `basic` (lihat `utils/access.ts`). Di luar tugas, gerbang tier tetap berlaku.
   Ini menghilangkan hambatan terbesar adopsi di sekolah. Batas penyalahgunaan: lihat §9 (pertanyaan terbuka).
6. **Tidak menambah tab navigasi bawah** (sudah penuh). Pintu masuk: kartu "Kelas" di `HomeView`
   dan pencarian fitur (`FeatureSearch`), membuka tampilan layar penuh.

## 3. Model data (Supabase)

Sumber kebenaran: `supabase/migrations/20261201_classroom.sql` (idempoten, gaya sama dengan migrasi lain).

| Tabel | Isi |
|---|---|
| `classes` | `teacher_id`, `teacher_name`, `name`, `level`, `join_code` (6 karakter tanpa 0/O/1/I), `join_open`, `archived_at` |
| `class_members` | `(class_id, user_id)`, `display_name`, `student_no`, `consented_at`, `joined_at` |
| `assignments` | `kind`, `title`, `instructions`, `settings` (dinormalisasi server), `item_count`, `opens_at`, `due_at`, `max_attempts`, `status` |
| `assignment_items` | `(assignment_id, position)`, `ref_id`, `payload` (snapshot + kunci) |
| `submissions` | `attempt_no`, `seed`, `started_at`, `expires_at`, `submitted_at`, `score`, `item_results`, `total_ms`, `focus_lost`, `late` |
| `class_join_failures` | log kode salah (tidak terbaca klien) |

### 3.1 `assignments.settings`

```ts
type AssignmentSettings =
  | { kind: 'kotoba_quiz' | 'kanji_quiz';
      directions: ('jp_id' | 'id_jp' | 'kanji_reading')[];
      answerMode: 'choice' | 'typed';   // typed = ketik kana (wanakana)
      secondsPerQuestion: number;       // 0 = tanpa batas, default 20
      showResultToStudent: 'score' | 'score_and_answers' }
  | { kind: 'kanji_write';
      repetitions: number;              // tiap karakter ditulis N kali, default 1
      showOutline: false;               // MVP: selalu tanpa watermark
      showResultToStudent: 'score' | 'score_and_answers' };
```

### 3.2 RLS (hanya SELECT)

| Tabel | Siapa yang boleh membaca |
|---|---|
| `classes` | guru pemiliknya; anggota aktif |
| `class_members` | guru kelas itu; siswa hanya barisnya sendiri (siswa tidak melihat daftar teman di MVP) |
| `assignments` | guru; anggota aktif bila `status <> 'draft'` |
| `assignment_items` | **guru saja.** Siswa mendapat item lewat RPC `start_attempt` (tanpa kolom kunci yang tak perlu) |
| `submissions` | guru kelas itu; siswa barisnya sendiri |

Fungsi pembantu: `public.is_class_teacher(p_class uuid)`, `public.is_class_member(p_class uuid)`
(`security definer`, `stable`). `anon` tidak punya akses sama sekali.

### 3.3 RPC

| RPC | Pemanggil | Isi |
|---|---|---|
| `create_class(p_name, p_level, p_teacher_name)` → `{id, join_code}` | login | Kode acak dari alfabet tanpa 0/O/1/I; ulangi bila bentrok. Batas 10 kelas aktif per guru. |
| `regenerate_join_code(p_class)` / `set_join_open(p_class, p_open)` | guru | |
| `archive_class(p_class)` | guru | |
| `join_class(p_code, p_display_name, p_student_no, p_consent)` → `{ok, class_id, name}` atau `{ok:false, error}` | login | Kode dinormalisasi (huruf besar, tanpa spasi). Gagal bila kelas diarsip, `join_open = false`, atau anggota ≥ 60. Batas percobaan: 10 kode salah per jam per pengguna (anti tebak kode). |
| `leave_class(p_class)` | siswa | Hapus keanggotaan **dan semua pengerjaan** siswa di kelas itu. |
| `remove_member(p_class, p_user)` | guru | Sama seperti `leave_class`, untuk siswa lain. |
| `save_assignment(p_class, p_id?, p_kind, p_title, p_instructions, p_settings, p_items jsonb, p_opens_at, p_due_at, p_max_attempts)` | guru | Membuat/mengubah draf. `p_items` = snapshot dari klien, divalidasi (1–50 item, ukuran payload). Item tidak bisa diubah setelah ada pengumpulan. |
| `publish_assignment(p_id)` / `close_assignment(p_id)` / `delete_assignment(p_id)` | guru | Hapus hanya bila belum ada pengumpulan. |
| `list_my_classes()` | login | Kelas sebagai guru + sebagai siswa, beserta jumlah tugas aktif yang belum dikerjakan. |
| `list_class_assignments(p_class)` | guru/anggota | Untuk siswa: + status & nilai terbaiknya. |
| `start_attempt(p_assignment)` → `{submission_id, seed, items[], assignment, expires_at}` | anggota | Cek terbit, waktu buka, `max_attempts`. `items` berisi payload lengkap (klien butuh teks jawaban untuk menyusun pilihan ganda; kamus juga sudah ada di bundle). Bila ada pengerjaan yang belum dikumpulkan dan belum kedaluwarsa, kembalikan yang itu (lanjut, tidak menambah percobaan). `expires_at` = jumlah soal × detik per soal + 2 menit, atau 3 jam bila tanpa batas waktu; pengumpulan diterima sampai 30 menit setelahnya (antrean offline). |
| `submit_attempt(p_submission, p_answers jsonb, p_focus_lost int)` → `{score, item_results?, first_completion bool}` | pemilik submission | Menilai di server (§4). Idempoten: memanggil ulang mengembalikan hasil yang sama. Tolak bila lewat `expires_at` + toleransi. |
| `teacher_class_overview(p_class)` | guru | Matriks siswa × tugas: status, nilai terbaik, terlambat. |
| `teacher_assignment_report(p_assignment)` | guru | Per siswa (nilai, durasi, `focus_lost`, percobaan) + per item (persentase benar, jawaban salah terbanyak). |

## 4. Penilaian

Logika murni di `src/lib/classroomCore.ts` (diuji dengan `tsx --test`) dan dicerminkan di plpgsql
`submit_attempt`. Test golden memastikan keduanya memberi angka yang sama untuk kasus contoh.

**Kuis (kotoba/kanji):**
- Pilihan ganda: benar bila teks jawaban sama dengan nilai kunci untuk arah soal itu.
- Ketik: normalisasi (trim, katakana→hiragana, hapus spasi; untuk makna Indonesia: huruf kecil,
  cocok dengan salah satu makna dipisah `,`/`;`). Normalisasi kana dilakukan klien dengan `wanakana`
  lalu dicek ulang server dengan aturan sederhana yang sama.
- Soal yang melewati batas waktu = salah.
- `score = 100 × benar / total`.

**Menulis kanji (F4):**
- Klien melaporkan per karakter: `mistakes` (total kesalahan goresan dari kuis hanzi-writer),
  `completed`, `ms`.
- Server: `itemScore = max(0, 1 − mistakes / (strokeCount × 2))`, dengan `strokeCount` diambil dari
  snapshot dan `mistakes` di-clamp ke `0..strokeCount × 5`. Karakter yang tidak selesai = 0.
- `score = 100 × rata-rata itemScore`.

Pengacakan urutan soal dan pilihan pengecoh memakai `seed` dari server dengan PRNG deterministik
(mulberry32) di klien, sehingga pengerjaan yang dilanjutkan setelah aplikasi ditutup tetap menampilkan
urutan yang sama. Pengecoh diambil dari kamus lokal dengan level dan jenis kata yang sama.

## 5. Arsitektur klien

```
src/
  lib/
    classroomCore.ts        # murni: normalisasi kode, PRNG, penilaian, normalisasi jawaban, validasi snapshot
    classroomCore.test.ts
    classroom.ts            # pembungkus RPC (pola ClassroomResult<T> seperti MailResult di lib/mail.ts)
  engine/classroom/
    quizBuilder.ts          # (seed, items, settings) -> soal + pilihan pengecoh dari KOTOBA/KANJI_DATABASE
    quizBuilder.test.ts
    snapshot.ts             # ref_id -> payload snapshot dari data lokal
  components/classroom/
    ClassroomView.tsx           # daftar "Kelas saya" (sebagai siswa) + "Kelas yang saya ajar"
    JoinClassModal.tsx          # input kode / dari link ?kelas=XXXXXX
    CreateClassModal.tsx
    ClassDetailStudent.tsx      # daftar tugas + status
    ClassDetailTeacher.tsx      # tab: Tugas | Siswa | Ringkasan (matriks)
    AssignmentEditor.tsx        # pilih jenis, item, pengaturan, tenggat
    ItemPicker.tsx              # cari & centang dari kamus (pakai engine/search), filter level, pilih cepat per bab/list N5
    AssignmentRunner.tsx        # runner layar penuh: kuis atau menulis
    QuizRunner.tsx
    WritingRunner.tsx           # membungkus KanjiWritingCanvas mode ujian
    AssignmentResult.tsx
    AssignmentReport.tsx        # laporan guru per tugas
  hooks/
    useClassroom.ts             # status + cache + antrean kirim offline
```

### 5.1 Komponen yang dipakai ulang

| Kebutuhan | Pakai |
|---|---|
| Kanvas tulis + cek goresan | `components/learning/KanjiWritingCanvas.tsx` (hanzi-writer, `KANA_STROKE_DICT`, penanganan maru). Tambah prop `examMode` yang mematikan watermark, tombol animasi, petunjuk, dan reward bawaan, serta mengembalikan `mistakes` per karakter lewat callback baru `onCharResult`. |
| Data konten | `data/kotoba.ts`, `data/kanji.ts`, daftar `n5/n4/n3_kanji_list.txt` untuk pilih cepat. |
| Pencarian item | `engine/search` (universalSearch), `common/JapaneseSearchInput.tsx`. |
| Input kana | `wanakana`. |
| Hadiah | `calculateQuizReward`, `calculateWritingReward` di `utils/rewards.ts`, diterapkan sekali saat `first_completion = true` lewat jalur hadiah yang sama dengan modul lain (`usePlayerActions`). |
| Overlay | `ui/ViewportPortal.tsx` (wajib, lihat §6). |
| Link gabung | `qrcode` (sudah jadi dependensi) untuk QR kode kelas di layar guru. |
| Login | `auth/AuthModal.tsx` bila tamu membuka link gabung. |
| Proxy Supabase | Sudah otomatis lewat `lib/supabase.ts` (`/supabase-proxy`). |

### 5.2 Navigasi

- Tambah `'classroom'` ke `TabType` sebagai tampilan non-navbar (dibuka dari kartu Home), atau state
  overlay di `useAppNavigation` dengan `useBackButton('classroom_view')`. Rekomendasi: state overlay,
  agar `BottomNavigation` tidak berubah.
- Deep link `?kelas=ABC123`: dibaca saat start (`main.tsx`/`App.tsx`), disimpan sementara, lalu membuka
  `JoinClassModal` setelah login.

### 5.3 Offline & keandalan

- `start_attempt` butuh koneksi (untuk seed dan item). Setelah mulai, pengerjaan berjalan offline.
- Jawaban disimpan progresif di `localStorage` (`sevnquest_classroom_attempt_<submission_id>`, dibungkus
  try/catch). `submit_attempt` idempoten, jadi antrean kirim ulang aman.
- `focus_lost` dihitung dari `visibilitychange` selama runner terbuka.

## 6. UI & kepatuhan aturan proyek

- **Viewport:** `AssignmentRunner`, `AssignmentEditor`, `ItemPicker`, `JoinClassModal`,
  `CreateClassModal`, `AssignmentResult` dirender lewat `<ViewportPortal>`. Z-index mengikuti
  `UI_POSITIONING_STANDARD.md` §4: tampilan kelas `z-[80]`, editor/runner tugas `z-[100]`, picker yang
  dibuka dari editor `z-[110]` (tambahkan baris ke tabel skala). Latar `fixed inset-0 overflow-y-auto
  overscroll-contain`, dialog `my-auto`. Tidak ada `document.body.style.overflow` langsung.
  Tombol "Kumpulkan" yang menempel di bawah memperhitungkan `env(safe-area-inset-bottom)`.
- **Gaya Washi:** kartu kelas dan tugas memakai `panel panel-stitched` / `skeuo-card` + `skeuo-grain`,
  status dengan `rpg-badge-status`, nilai dengan `rpg-badge-reward`. Tanpa gradient.
- **Tanpa sparkle:** ikon yang disarankan dari lucide: `School`, `Users`, `ClipboardList`, `PenLine`,
  `Timer`, `BarChart3`, `QrCode`, `Megaphone` (tugas baru), `Star` (nilai sempurna).

### 6.1 Alur layar

**Guru**
1. Home → kartu "Kelas" → "Buat kelas" (nama, level, nama guru) → tampil kode + QR + tombol salin link.
2. Kelas → "Tugas baru" → pilih jenis → pilih item (cari, atau pilih cepat "N5 kanji 1–20") →
   pengaturan (arah soal, waktu per soal, jumlah percobaan, tenggat) → pratinjau sebagai siswa →
   "Terbitkan".
3. Kelas → tab "Ringkasan": matriks siswa × tugas (warna status, nilai). Klik sel/tugas → laporan:
   daftar siswa, item paling sering salah, siswa dengan `focus_lost` tinggi (ditandai, bukan dihukum).

**Siswa**
1. Buka link/ketik kode → login bila perlu → isi nama tampilan (+ no. absen) → masuk kelas.
2. Home menampilkan lencana jumlah tugas belum dikerjakan. Kelas → tugas → "Mulai" (peringatan:
   waktu berjalan, jangan keluar aplikasi) → kerjakan → "Kumpulkan".
3. Hasil: nilai (+ jawaban benar bila guru mengizinkan) + EXP/gold yang didapat.

## 7. Rencana kerja & estimasi

| Tahap | Isi | Perkiraan |
|---|---|---|
| 1 | Migrasi SQL + RPC + uji RLS manual (anon, siswa lain, guru lain) di branch Supabase | 2–3 hari |
| 2 | `classroomCore` + `quizBuilder` + test (penilaian, normalisasi, PRNG, golden test server = klien) | 2 hari |
| 3 | Kelas & gabung: `ClassroomView`, Create/Join, deep link, QR | 2 hari |
| 4 | Editor tugas + `ItemPicker` | 3 hari |
| 5 | Runner kuis + runner menulis (`examMode` di `KanjiWritingCanvas`) + antrean offline | 3–4 hari |
| 6 | Dasbor & laporan guru | 2–3 hari |
| 7 | Hadiah, polish, uji viewport (mobile/desktop, landscape, gulir atas/tengah/bawah), uji dengan 1–2 guru | 2–3 hari |

Total sekitar 3–4 minggu untuk satu pengembang.

## 8. Pengujian

- **Unit (masuk `npm test`):** `classroomCore.test.ts` (kode gabung, normalisasi jawaban kana/makna,
  rumus nilai menulis, clamp), `quizBuilder.test.ts` (deterministik untuk seed sama, pengecoh tidak
  sama dengan jawaban, tidak ada duplikat), test render `AssignmentRunner` minimal.
- Test yang sudah ada otomatis menjaga aturan: `noSparkle`, `viewportPositioning`, `scrollLock`.
- **Database:** skrip SQL uji akses dijalankan di branch Supabase: siswa tidak bisa membaca
  `assignment_items` atau submission orang lain; guru A tidak bisa membaca kelas guru B; `submit_attempt`
  dua kali tidak menggandakan; lewat tenggat ditandai `late`; percobaan ke-(max+1) ditolak.
- **Manual:** satu kelas uji 3 akun (guru + 2 siswa), di HP Android (Chrome, PWA) dan desktop.

## 9. Keputusan (disetujui pemilik, 2026-12-01)

1. **Monetisasi:** membuat kelas gratis untuk semua pengguna login di MVP. Batas dijaga di RPC:
   10 kelas aktif per guru, 60 siswa per kelas, 200 tugas per kelas, 50 item per tugas.
2. **Akses konten di tugas:** item yang ditugaskan guru boleh dikerjakan siswa tier `basic` di dalam
   runner tugas, termasuk materi N4–N1. Di luar tugas, gerbang tier tetap berlaku.
3. **Privasi:** siswa wajib menyetujui pemberian nama tampilan dan nilainya kepada guru saat bergabung
   (`join_class(p_consent = true)`, dicatat di `consented_at`). Nama tampilan bebas, bukan nama akun.
   Keluar kelas atau dikeluarkan guru menghapus keanggotaan dan semua pengerjaan di kelas itu.
   Penghapusan akun menghapus semuanya lewat `on delete cascade`.
4. **Pengingat tenggat:** cukup lencana jumlah tugas tertunda di aplikasi (`list_my_classes().studying[].pending_count`).
   Surat otomatis lewat Kotak Pos ditunda ke fase berikutnya.

## 10. Status tahap 1

- Migrasi: `supabase/migrations/20261201_classroom.sql` (idempoten).
- Uji: `supabase/tests/classroom_test.sql` + tiruan skema auth `supabase/tests/supabase_shim.sql`,
  dijalankan oleh `npm run test:db` (`scripts/test_classroom_db.sh`) di PostgreSQL lokal sementara, dan ikut CI.
  Mencakup: akses anon, RLS antarsiswa/antarguru, siswa tidak bisa membaca kunci jawaban, penilaian
  kuis (makna, katakana→hiragana, okurigana/batang kunyomi) dan menulis (clamp), idempotensi pengumpulan,
  batas percobaan/waktu/kelas/tebak kode, tugas ditutup, kelas diarsip, hapus data saat keluar.
- Sebelum diterapkan ke proyek live: jalankan di branch Supabase atau proyek staging, cek
  `get_advisors` (keamanan), lalu terapkan atas persetujuan pemilik.

## 11. Status tahap 2

- `src/lib/classroomCore.ts`: tipe, batas, kode gabung (normalisasi, link `?kelas=`), PRNG mulberry32,
  normalisasi jawaban, penilaian kuis/menulis, `gradeSubmission`, `normalizeSettings`, `validateItems`,
  status tugas untuk siswa. Penilaian adalah cermin fungsi SQL; server tetap sumber kebenaran.
- `src/engine/classroom/quizBuilder.ts`: `buildQuiz` (urutan, arah, pilihan ganda deterministik dari seed;
  pengecoh dari level/jenis kata yang sama dan tidak pernah berupa sinonim yang juga dinilai benar),
  `buildWritePlan`, `aggregateWriteResults`. Soal "Apa bahasa Jepangnya?" untuk kanji selalu pilihan ganda.
- `src/engine/classroom/snapshot.ts` (kosakata, kanji, kana) dan `pool.ts` (pengecoh dari kamus, di-cache).
- Kesamaan klien dan server dijaga `supabase/tests/classroom_grading_cases.json`, diuji di
  `src/lib/classroomCore.test.ts` (`npm test`) dan `supabase/tests/classroom_test.sql` (`npm run test:db`).

## 12. Status tahap 3

- Saklar: `CLASSROOM_ENABLED = false` di `src/data/featureFlags.ts` sampai migrasi diterapkan. Untuk uji di
  preview: buka aplikasi dengan `?fitur=kelas` sekali (tersimpan di perangkat), `?fitur=-kelas` untuk mematikan.
- `src/lib/classroomLaunch.ts`: menangkap `?kelas=KODE` dan `?fitur=` di `main.tsx`, lalu menghapusnya dari URL.
- `src/lib/classroom.ts`: pembungkus RPC (tidak pernah melempar) + store status untuk lencana tugas tertunda.
- UI `src/components/classroom/`: ubin **Kelas** di Castle (grid 2×2 di HP bila aktif), layar Kelas
  (daftar diikuti/diajar/arsip), detail guru (kode + QR + salin/bagikan link, buka/tutup pendaftaran,
  ganti kode, daftar siswa + keluarkan, daftar tugas, arsip/pulihkan), detail siswa (daftar tugas + status,
  keluar kelas), dialog gabung (dengan persetujuan data) dan buat kelas. Link `?kelas=` membuka dialog
  gabung otomatis setelah login.
- Diuji di build produksi dengan Supabase tiruan (Playwright): HP, desktop, landscape pendek, setelah
  halaman digulir ke bawah, buka-tutup berulang (kunci gulir dilepas), tombol back sistem.
  Catatan: di mode dev (StrictMode) `useBackButton` bisa mundur terlalu jauh saat riwayat browser pendek;
  ini perilaku hook yang sudah ada dan tidak terjadi di build produksi.

## 13. Status tahap 4

- `src/engine/classroom/itemSource.ts`: cari & pilih item dari kamus lokal per sumber (kosakata, kanji,
  hiragana, katakana) dengan filter level; kueri boleh kanji/kana, romaji (dicocokkan ke bacaan), atau arti.
  Kana: 46 dasar + dakuten/handakuten per aksara (tanpa kana kecil, kana usang, tanda panjang).
- `src/lib/classroom.ts`: `saveAssignment`, `setAssignmentStatus`, `deleteAssignment`, `getAssignmentItems`.
- `src/lib/classroomCore.ts`: `toLocalInput`/`fromLocalInput` (datetime-local), `itemFitsKind`, `draftProblem`;
  `AssignmentSummary` kini membawa `settings`.
- UI: `AssignmentEditor` (z-[100]): jenis tugas, judul, instruksi, item, arah soal, cara menjawab, waktu per
  soal / jumlah pengulangan menulis, hasil yang dilihat siswa, waktu buka, tenggat, jumlah percobaan,
  pratinjau soal (memakai `buildQuiz` yang sama dengan siswa), simpan draf / terbitkan / tutup / buka lagi /
  hapus. Tugas yang sudah dikerjakan siswa mengunci jenis, item, dan pengaturan soal (sama dengan server).
  `ItemPicker` (z-[110]): tab sumber, chip level, pencarian, centang, "pilih semua yang tampil", batas 50.
- Diuji di build produksi dengan Supabase tiruan: kuis kosakata 50 item terbit, tugas menulis 5 kana
  tersimpan dengan jumlah goresan benar dan dimuat ulang dari server, layar landscape pendek.

## 14. Status tahap 5

- `AssignmentRunner` (z-[100]): intro (jumlah soal, waktu, tenggat, kesempatan, peringatan) → kuis atau menulis →
  kumpulkan → hasil (nilai, terlambat, hadiah, rincian per item bila guru mengizinkan).
  - Kuis: satu soal per layar, tanpa kembali ke soal sebelumnya; timer per soal (habis = salah); pilihan ganda
    atau ketik. Ketik untuk arah Jepang memakai konversi romaji → kana saat mengetik (`wanakana.toKana` IMEMode).
  - Menulis: `ExamWritingPad` (HanziWriter mode kuis, tanpa contoh garis/animasi/petunjuk); soal berupa arti +
    bacaan, bukan hurufnya; "Ulangi" tidak menghapus kesalahan; "Lewati" = nilai 0.
  - Progres disimpan di perangkat tiap jawaban (`src/lib/classroomAttemptStore.ts`) dan dilanjutkan dengan seed
    yang sama; timer per soal tahan muat ulang.
  - `focus_lost` dari `visibilitychange` selama mengerjakan.
  - Gagal kirim karena jaringan → antrean perangkat; dikirim ulang saat layar Kelas dibuka / event `online`.
- Hadiah: sumber baru `classroom_assignment` (policy `lifetime`, limit 1, ref = id tugas), dibayar hanya untuk
  pengerjaan pertama yang dikumpulkan (`first_completion` dari server), rumus `calculateQuizReward` berdasarkan
  nilai. Diteruskan dari `MainContent` (`handleRewardPlayer`) → `HomeView` → `ClassroomCard` → layar Kelas.
- Keputusan tier (bagian 9.2) terpenuhi: runner hanya memakai snapshot item dari server, tidak membuka modal
  materi, sehingga gerbang tier tidak terlibat.
- Diuji di build produksi dengan Supabase tiruan yang menilai memakai `gradeSubmission` asli: pilihan ganda +
  lanjut setelah muat ulang (66,67), ketik romaji ("shoku" → しょく, 100), menulis dengan goresan digambar
  sungguhan (く benar 0 salah, い dilewati → 50), offline → antrean → terkirim saat dibuka lagi.

## 15. Status tahap 6

- Tab **Nilai** di kelas guru (`ClassOverviewTable`): tabel siswa × tugas berisi nilai terbaik (warna per rentang),
  tanda terlambat, belum dikumpulkan / belum dimulai, dan baris rata-rata. Kolom siswa menempel; tabel digeser di
  dalam kotaknya sendiri, halaman tidak ikut bergeser.
- **Laporan tugas** (`AssignmentReportScreen`, z-[100]), dibuka dari judul tugas di tabel atau dari daftar tugas
  (tugas draf langsung membuka editor): ringkasan (mengumpulkan, rata-rata, terlambat, keluar aplikasi 3+ kali),
  item paling sering salah + jawaban salah terbanyak (atau semua item), daftar siswa (nilai, durasi, waktu
  kumpul, percobaan, keluar aplikasi), tombol muat ulang dan ubah tugas.
- Logika murni `parseClassOverview`, `parseAssignmentReport`, `summarizeReport`, `formatDuration` + tes.

## 16. Peluncuran (dilakukan 2026-12-02, atas persetujuan pemilik)

1. Branch Supabase tidak dipakai (berbayar). Sebagai gantinya migrasi + `supabase/tests/classroom_live_smoke.sql`
   dijalankan di live dalam **satu transaksi**: bila satu pemeriksaan gagal, seluruh migrasi batal. Uji asap
   memeriksa: anon tanpa akses, guru membuat kelas & tugas, siswa bergabung (kode salah ditolak), siswa tidak
   membaca kunci jawaban, penilaian server (100), siswa tidak bisa menulis nilai, orang luar tidak melihat data
   atau laporan, laporan & ringkasan guru benar, lalu pengguna uji dihapus dan tidak ada data tersisa.
2. Diverifikasi setelahnya: 0 kelas / 0 pengguna uji tersisa; anon tanpa EXECUTE/SELECT; authenticated hanya
   EXECUTE RPC dan SELECT (tanpa INSERT/UPDATE langsung).
3. Advisor keamanan: tidak ada temuan anon untuk objek Kelas. Temuan yang ada untuk Kelas sesuai desain
   (`class_join_failures` tanpa policy = tidak terbaca klien; RPC security definer untuk pengguna login
   memeriksa `auth.uid()` sendiri).
4. `CLASSROOM_ENABLED = true`. Untuk menyembunyikan lagi: ubah ke `false` (data server tetap).
5. Saran berikutnya: uji bersama 1-2 guru sungguhan sebelum diumumkan luas.

## 17. Fase berikutnya (di luar MVP)

Tugas lisan/rekaman, sakubun, bunpou/konjugasi, dokkai, ekspor nilai ke Excel/PDF, leaderboard kelas,
banyak guru per kelas, pengingat tenggat lewat Kotak Pos, tugas dari deck buatan guru.


## 18. Tugas kustom (2026-12-02)

Masukan pemilik: jenis tugas tidak boleh terkunci pada tiga pilihan. Guru memilih **item** lalu menyusun
**langkah** sendiri, dengan **saran tugas** dari aplikasi.

Keputusan pemilik:
- Menulis kosakata = menulis **seluruh kata** (kanji + okurigana), huruf demi huruf, tiap huruf dicek goresannya.
- Ada langkah **Hafalan** opsional (kartu bolak-balik, tidak dinilai).
- Nilai akhir = **rata-rata langkah yang dinilai** (menulis & kuis berbobot sama).

Model (`supabase/migrations/20261202_classroom_custom.sql`, jenis `custom`):
- `settings = { kind:'custom', content:'kotoba'|'kanji', steps:[...], showResultToStudent }`, 1-6 langkah,
  minimal satu dinilai. Langkah: `study`, `write {repetitions 1..10}`, `quiz {directions, answerMode, secondsPerQuestion}`.
- Item kosakata dengan langkah menulis membawa `payload.writeStrokes` (total goresan kata) untuk penilaian.
- Jawaban ditandai `step`; penilaian murni `classroom_grade_custom` (cermin `gradeCustomSubmission`), kasus
  bersama di `classroom_grading_cases.json` bagian `custom`.
- Laporan guru menambah `steps` (rata-rata per langkah); rata-rata item menggabungkan semua langkah.
- Jenis lama (`kotoba_quiz`, `kanji_quiz`, `kanji_write`) tetap berjalan; klien menampilkannya sebagai tugas
  satu langkah (`legacyToCustom`) dengan seed yang sama seperti sebelumnya.

Saran tugas (`suggestSteps`): Hafalan → Menulis N kali → Kuis bahasa Jepang & arti (+ Kuis cara baca untuk kosakata
berkanji). N = sekitar 70 tulisan per tugas dibagi jumlah item, dibatasi 2..10 (10 kotoba → 7x). Langkah mengikuti
saran sampai guru mengubahnya sendiri; tombol "Pakai saran" mengembalikannya. Perkiraan durasi ditampilkan.

Siswa: runner menjalankan langkah berurutan. Menulis kata menampilkan arti + bacaan (romaji untuk kata tanpa kanji
agar tidak menyalin) dan kotak huruf yang sudah ditulis.

Uji: `npm test` (penilaian kustom, saran, rencana langkah, goresan kata), `npm run test:db` (kasus bersama, validasi,
alur penuh + laporan per langkah, uji asap `classroom_custom_live_smoke.sql`), Playwright dengan Supabase tiruan
(guru: 10 kotoba → saran 4 langkah, menulis 7x, simpan; siswa: hafalan → menulis いぬ/ねこ digambar → kuis = 100).

Peluncuran: migrasi `20261202_classroom_custom.sql` diterapkan ke live 2026-12-02 (`20261202071509_classroom_custom`)
bersama `classroom_custom_live_smoke.sql` dalam satu transaksi (lulus; data uji bersih). Diverifikasi: constraint jenis
menerima `custom`, anon tanpa EXECUTE `save_assignment`, fungsi penilai internal tidak bisa dipanggil klien.


## 19. Memakai mesin Library + simpan ke Buku Saku (2026-12-02)

Masukan pemilik: runner tugas harus memakai komponen yang sudah ada, dan tiap tugas bisa dimasukkan siswa ke rak
buku (Buku Saku) masing-masing.

- **Hafalan** memakai `UniversalFlashcard` (animasi flip, audio, data kamus lengkap), sama dengan Buku Saku/Dungeon.
- **Menulis kosakata** memakai `KotobaWritingPractice` (Active Recall per huruf, layar selesai, tombol Lanjut);
  **menulis kanji/kana** memakai `KanjiWritingCanvas` seperti di Library. Watermark dan animasi tetap tersedia,
  tetapi masing-masing dihitung 1 kesalahan. Satu langkah menulis kosakata = satu kata utuh per ulangan.
- `KanjiWritingCanvas` mendapat callback `onSheetResult` (kesalahan & bantuan mentah) dan `KotobaWritingPractice`
  mendapat `onWordResult`. Sekalian diperbaiki: callback kuis goresan membaca jumlah kesalahan dari state lama
  (selalu 0), sekarang dari ref sehingga skor & EXP latihan menulis di Library juga benar.
- `src/engine/classroom/resolve.ts`: item snapshot → item kamus (bila ada) atau objek setara.
- `ExamWritingPad` dihapus (diganti komponen Library).
- **Buku Saku:** tombol "Simpan ke Buku Saku" di daftar tugas (setelah dikumpulkan / tugas ditutup), halaman awal
  tugas, dan layar hasil. Deck berid tetap `deck_kelas_<id tugas>` (simpan ulang = perbarui, catatan item
  dipertahankan), item kamus sebagai referensi ID + `customData` cadangan (kana tetap terbaca).
  Item diambil lewat RPC baru `student_assignment_items` (`supabase/migrations/20261203_classroom_student_items.sql`),
  yang hanya memberi item setelah siswa mengumpulkan atau tugas ditutup, agar kunci tidak bocor sebelum dikerjakan.

Peluncuran: `20261203_classroom_student_items.sql` diterapkan ke live 2026-12-02 (`20261202090837_classroom_student_items`)
bersama uji asapnya dalam satu transaksi (lulus, data uji bersih). Diverifikasi: anon tanpa EXECUTE, authenticated bisa.

## 20. Tugas = perintah guru: checklist aktivitas (2026-12-02)

Tugas baru tidak lagi menjalankan "langkah" di runner khusus. Guru memilih kotoba, lalu mencentang aktivitas dari
mode yang **sudah ada** di aplikasi beserta targetnya. Siswa melihat checklist + deck tugas; tiap aktivitas membuka
mode tersebut dengan deck tugas terpasang.

- **Jenis tugas** `checklist` (migrasi `20261204_classroom_checklist.sql`). Pengaturan:
  `{content, activities: [{type: flashcard|writing|kanji_speed|kotoba_guess, times 1..10} | {type: quiz, directions,
  answerMode, secondsPerQuestion}], showResultToStudent}`; 1–6 aktivitas, maksimal satu kuis.
- **Aktivitas → mode**: Flashcard = `DeckFlashcardRunner` (kartu flip Library), Menulis = `DeckWritingRunner`
  (1 kali = satu sesi menulis semua kata; dihitung hanya bila semua kata ditulis), Kanji Speed Rush & Tebak Kotoba =
  modal arcade dengan `initialDeckId` (Tebak Kotoba butuh ≥4 kata), Kuis = runner tugas (dinilai server, kesempatan
  sesuai `max_attempts`). EXP/emas tetap lewat `handleStudyComplete` seperti biasa (diteruskan lewat `ShelfContext`).
- **Progres**: `report_activity(assignment, activity, score)` menambah `classroom_progress.count` (abaikan ulangan < 5 dtk;
  kuis tidak bisa dilaporkan langsung, dicatat oleh `submit_attempt`). Selesai = semua aktivitas mencapai target
  (`classroom_student_done`), dipakai juga untuk lencana "belum dikerjakan" dan jumlah "selesai" di sisi guru.
- **Penilaian oleh guru**: `set_student_grade(assignment, user, grade 0..100 | null, comment ≤500)` →
  `classroom_grades`. Laporan menampilkan progres per aktivitas, nilai kuis otomatis, skor arcade terbaik, dan form nilai.
  Siswa melihat nilai & catatan di checklist dan di daftar tugas. Ringkasan kelas memakai nilai guru bila ada.
- **Kunci**: setelah ada pengerjaan *atau* progres (`classroom_has_work`), isi & aktivitas dikunci dan tugas tidak bisa
  dihapus (indeks aktivitas = kunci progres).
- **Deck tugas** otomatis disimpan ke Buku Saku saat checklist dibuka (`deck_kelas_<id>`); item checklist bisa dibaca
  siswa sejak tugas dibuka.
- **Editor**: "AI Task Maker" (topik/tema + level + jumlah → `buildDeckFromTopic`, kata kunci diperluas AI bila tersedia,
  sama dengan pembuat deck otomatis) dan "Cari & pilih" memakai `searchJapanese` (mesin pencarian universal, semua level).
  Saran aktivitas: Flashcard 1x, Menulis round(70/n) kali (2–10), Tebak Kotoba (≥4 kata), Kanji Speed Rush (bila ada kanji).
- Tugas kustom/lama tetap bisa dibuka dan diubah seperti sebelumnya.
- Uji: `classroom_checklist_smoke.sql` (ikut `npm run test:db`), `src/lib/classroomChecklist.test.ts`.

## 21. Khusus Premium (akses Full)

Ruang Kelas hanya untuk akun Premium (akses Full), **guru dan siswa**.

- Server (`20261205_classroom_premium.sql`): gerbang di `classroom_require_uid()`, yang dipanggil semua RPC kelas.
  Saat saklar `monetization_public` menyala, akun tanpa akses Full ditolak dengan pesan `premium_required`.
  Saat saklar mati, semua akun login lolos (sama seperti Deck AI/Imersi).
- Pengecualian: `leave_class` tetap bisa dipakai tanpa Premium agar siswa bisa keluar kelas.
  Data kelas tidak dihapus saat akses habis; semuanya terbuka lagi begitu Premium aktif.
- Klien: `FEATURE_TIER.classroom = 'full'`. Ubin Kelas menampilkan gembok dan membuka modal Upgrade.
  Link undangan `?kelas=KODE` tetap tersimpan sampai akses terbuka. Pesan server dipetakan ke
  `PREMIUM_REQUIRED_MESSAGE`.
- Uji: `supabase/tests/classroom_premium_smoke.sql` (lokal memakai `monetization_stub.sql`).

## 22. Tugas Isi Rumpang Dokkai (`kind = 'cloze'`)

- Guru memilih kalimat (4 kata hilang di tengah) atau bacaan dokkai (4-8 kata dilubangi + pengecoh) dari data aplikasi; app membuat rumpangnya dan menyimpan **snapshot** per item di `assignment_items.payload`: `{kind, level, title, parts, answers, decoys}` (`parts.length = answers.length + 1`). Guru bisa mengacak ulang rumpang per soal.
- Siswa menyeret kata dari bank ke rumpang (`ClozeTask`, memakai `ClozeBoard` yang sama dengan Arena/Dungeon). Bank diacak dengan `submissions.seed`, jadi urutan tetap sama saat pengerjaan dilanjutkan. Jawaban: `[{position, words:[teks|null], ms}]`.
- Server menilai (`classroom_grade_cloze`, dipanggil `submit_attempt`): kata di rumpang harus persis sama; nilai = 100 x rumpang benar / total rumpang. `classroomCore.gradeClozeSubmission` mencerminkannya.
- Laporan guru: `correct_rate` per soal (laporan biasa) + `teacher_cloze_blank_stats` (ketepatan & jawaban salah terbanyak per rumpang, hanya guru).
- Migrasi: `supabase/migrations/20261207_classroom_cloze.sql` (uji: `supabase/tests/classroom_cloze_smoke.sql`, lewat `scripts/test_classroom_db.sh`). Harus diterapkan ke Supabase sebelum fitur dipakai.
