# Rancangan Teknis — Ruang Kelas (Mode Guru) MVP

Status: **RANCANGAN** (belum diimplementasikan, migrasi belum diterapkan ke proyek live).
Tanggal: 2026-12-01.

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

File migrasi baru: `supabase/migrations/20261201_classroom.sql` (idempoten, gaya sama dengan migrasi lain).

```sql
-- Kelas
create table public.classes (
  id           uuid primary key default gen_random_uuid(),
  teacher_id   uuid not null references auth.users(id) on delete cascade,
  teacher_name text check (teacher_name is null or char_length(teacher_name) <= 60),
  name         text not null check (char_length(btrim(name)) between 1 and 60),
  level        text,                       -- 'N5'..'N1', 'Kaigo', bebas
  join_code    text not null unique check (join_code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  join_open    boolean not null default true,  -- guru bisa menutup pendaftaran
  archived_at  timestamptz,
  created_at   timestamptz not null default now()
);

-- Anggota (siswa)
create table public.class_members (
  class_id     uuid not null references public.classes(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 60),
  student_no   text check (student_no is null or char_length(student_no) <= 20), -- no. absen, opsional
  joined_at    timestamptz not null default now(),
  removed_at   timestamptz,
  primary key (class_id, user_id)
);

-- Tugas
create table public.assignments (
  id           uuid primary key default gen_random_uuid(),
  class_id     uuid not null references public.classes(id) on delete cascade,
  kind         text not null check (kind in ('kotoba_quiz','kanji_quiz','kanji_write')),
  title        text not null check (char_length(btrim(title)) between 1 and 80),
  instructions text check (instructions is null or char_length(instructions) <= 500),
  settings     jsonb not null default '{}'::jsonb,  -- lihat 3.1
  opens_at     timestamptz not null default now(),
  due_at       timestamptz,
  max_attempts int not null default 1 check (max_attempts between 1 and 10),
  status       text not null default 'draft' check (status in ('draft','published','closed')),
  created_at   timestamptz not null default now()
);

-- Snapshot item tugas (+ kunci jawaban)
create table public.assignment_items (
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  position      int  not null,
  ref_id        text not null,   -- id di kotoba.json / kanji.json
  payload       jsonb not null,  -- {word, reading, meaningId} atau {character, onyomi, kunyomi, meaningId, strokeCount}
  primary key (assignment_id, position)
);

-- Pengerjaan
create table public.submissions (
  id            uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  user_id       uuid not null references auth.users(id) on delete cascade,
  attempt_no    int  not null,
  seed          int  not null,            -- untuk mengacak soal/pilihan, dibuat server
  started_at    timestamptz not null default now(),
  submitted_at  timestamptz,
  score         numeric(5,2),             -- 0..100, diisi server
  item_results  jsonb,                    -- [{pos, correct, answer, mistakes?, ms}]
  focus_lost    int not null default 0,   -- berapa kali keluar aplikasi saat mengerjakan
  late          boolean not null default false,
  unique (assignment_id, user_id, attempt_no)
);
create index on public.submissions (assignment_id, user_id);
create index on public.class_members (user_id);
```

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
| `join_class(p_code, p_display_name, p_student_no)` → `{class_id, name}` | login | Kode dinormalisasi (huruf besar, tanpa spasi). Gagal bila kelas diarsip, `join_open = false`, atau anggota ≥ 60. Batas percobaan: 10 kode salah per jam per pengguna (anti tebak kode). |
| `leave_class(p_class)` | siswa | set `removed_at` |
| `remove_member(p_class, p_user)` | guru | |
| `save_assignment(p_class, p_id?, p_kind, p_title, p_instructions, p_settings, p_items jsonb, p_opens_at, p_due_at, p_max_attempts)` | guru | Membuat/mengubah draf. `p_items` = snapshot dari klien, divalidasi (1–50 item, ukuran payload). Item tidak bisa diubah setelah ada pengumpulan. |
| `publish_assignment(p_id)` / `close_assignment(p_id)` / `delete_assignment(p_id)` | guru | Hapus hanya bila belum ada pengumpulan. |
| `list_my_classes()` | login | Kelas sebagai guru + sebagai siswa, beserta jumlah tugas aktif yang belum dikerjakan. |
| `list_class_assignments(p_class)` | guru/anggota | Untuk siswa: + status & nilai terbaiknya. |
| `start_attempt(p_assignment)` → `{submission_id, seed, items[], settings, expires_at}` | anggota | Cek terbuka, tenggat, `max_attempts`. Untuk kuis, `items` tanpa field jawaban yang tidak perlu ditampilkan. Bila ada pengerjaan yang belum dikumpulkan, kembalikan yang itu (lanjut, tidak menambah percobaan). |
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

## 9. Pertanyaan terbuka

1. **Monetisasi:** apakah membuat kelas gratis untuk semua guru, atau gratis sampai batas tertentu
   (misalnya 1 kelas / 40 siswa) dan selebihnya butuh tier Full? Rekomendasi: gratis di MVP untuk mencari
   guru pertama, batasi lewat konstanta di RPC.
2. **Akses konten di tugas (keputusan 5):** setuju membuka item N4–N1 untuk siswa basic di dalam tugas?
   Alternatif: hanya bila gurunya tier Full.
3. **Privasi siswa di bawah umur:** nama tampilan bebas (bukan nama akun Google), guru bisa melihat
   nilai saja. Perlu kalimat persetujuan singkat saat bergabung dan kebijakan hapus data saat keluar kelas.
4. **Pengingat tenggat:** cukup lencana di aplikasi, atau perlu surat otomatis lewat fitur Kotak Pos?
