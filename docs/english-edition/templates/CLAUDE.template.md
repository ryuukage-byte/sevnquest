# SevnQuest English

Web app (PWA) belajar bahasa Inggris untuk penutur Indonesia, gaya RPG. Fork dari SevnQuest (Jepang).
UI berbahasa Indonesia. Dokumen produk: `docs/PRD.md`; peta fitur: `docs/FEATURE_MAPPING.md`;
skema konten: `docs/CONTENT_MODEL.md`; gaya visual: `docs/DESIGN_SYSTEM.md`.

Perintah: `npm run dev` · `npm run lint` (tsc) · `npm test` · `npm run build`.
Semua harus hijau sebelum menyatakan pekerjaan selesai.

## ATURAN UTAMA — DILARANG SPARKLE

Berlaku untuk **setiap** perubahan, fitur baru, dan update, tanpa pengecualian:

- **Jangan pernah** memakai ikon, emoji, simbol, atau efek "sparkle"/berkilau di mana pun:
  - ikon lucide `Sparkle`, `Sparkles`, `WandSparkles`, atau varian `*Sparkle*` lainnya
  - emoji/simbol bintang berkilau dan sejenisnya (daftar lengkap di `SPARKLE_SYMBOLS` pada
    `src/utils/noSparkle.test.ts`)
  - nama ikon string seperti `'sparkle'` / `'sparkles'`
  - animasi berkilau / twinkle / glitter
- Termasuk teks UI, data konten, pesan, pengumuman, dan dokumen yang tampil ke pengguna.
- Untuk menandai "baru", "AI", "update", atau "spesial", pakai ikon lain yang sesuai makna,
  misalnya `Rocket`, `Bot`, `Lightbulb`, `Atom`, `Zap`, `Star`, `Megaphone`, `Wand`.
- Pengecualian satu-satunya: kata "sparkle" sebagai **isi kamus** (entri vocabulary di `src/data/content/`),
  karena itu materi bahasa Inggris, bukan elemen visual. Emoji tetap dilarang di sana.

Dijaga otomatis oleh `src/utils/noSparkle.test.ts` (ikut `npm test` dan CI). Jika gagal, hapus
sparkle-nya — **jangan** melonggarkan atau menonaktifkan tesnya.

## ATURAN UTAMA — VIEWPORT & POSITIONING INTEGRITY

> "Every UI component must behave correctly within its intended viewport, regardless of document
> scroll position, parent layout, or device dimensions."

Dokumen lengkap: `docs/architecture/UI_POSITIONING_STANDARD.md`. Ringkasnya:

- **Overlay layar penuh** (modal, dialog, popup, konfirmasi, bottom sheet, drawer, loading/onboarding,
  placement test) **wajib** dirender lewat `<ViewportPortal>` (`src/components/ui/ViewportPortal.tsx`)
  ke `document.body`. Jangan mengandalkan `position: fixed` di tempat.
- Latar overlay: `fixed inset-0 … overflow-y-auto overscroll-contain`; dialog: `my-auto`
  (+ `max-h-[..dvh]` bila panjang).
- **Kunci gulir** hanya lewat `ViewportPortal` / `useBodyScrollLock`. Dilarang menulis
  `document.body.style.overflow` langsung.
- **Pembungkus tata letak** tidak boleh mendapat `transform`/`will-change: transform`/`filter`/
  `perspective`/`contain` yang menetap.
- Ikuti **skala z-index** di dokumen standar. Dropdown: menu `absolute` + lapisan penutup `data-dismiss-layer`.
- Elemen yang mengambang di atas navigasi bawah memperhitungkan tingginya + `env(safe-area-inset-bottom)`.
- Sebelum menyatakan selesai: uji mobile & desktop, layar pendek (landscape), posisi gulir
  atas/tengah/bawah, dan buka-tutup berulang.

Dijaga otomatis oleh `src/utils/viewportPositioning.test.ts` dan `src/utils/scrollLock.test.ts`.
Jika gagal, perbaiki komponennya — **jangan** melonggarkan tesnya.

## ATURAN UTAMA — GAYA LINEN & LETTERPRESS (TANPA GRADIENT)

Semua UI mengikuti design system "Linen & Letterpress" di `src/index.css` (`docs/DESIGN_SYSTEM.md`):

- **Dilarang gradient dekoratif** (`bg-gradient-*`, `linear-gradient`/`radial-gradient`/
  `repeating-*-gradient` baru) pada panel, kartu, bagian, atau chip. Pakai permukaan polos token:
  `bg-surface-card`, `bg-surface-inset`, `bg-surface-elevated`.
- **Kain/tekstur wajib**: panel & bagian penting memakai serat linen (`<div className="skeuo-grain" />` di dalam
  wadah `relative overflow-hidden`, konten di atasnya `relative z-[2]`) dan **bingkai ex libris**
  (`panel panel-stitched`, `skeuo-card`, atau garis `border-dotted` warna `--rule`/aksen di dalam kartu).
- **Tanpa motif Jepang** (washi, sashiko dashed, hanko, torii, kanji dekoratif). Motif yang dipakai:
  perpustakaan, buku, pena bulu, segel lilin.
- Label/lencana pakai kelas yang ada (`rpg-badge`, `rpg-badge-reward`, `rpg-badge-status`, `ui-chip`),
  warna lewat token (`text-gold`, `text-text-*`, `--color-vocab`, …) agar terbaca di tema gelap dan terang.
- Warna `--brass`/`--gold` **hanya** untuk hadiah (EXP, koin, milestone).
- Pengecualian: gradient fungsional yang sudah ada (fade tepi area gulir, bayangan tombol fisik).

## ATURAN KONTEN BAHASA INGGRIS

- **Jangan mengarang materi.** Arti, IPA, contoh, etimologi, dan pembahasan soal berasal dari data
  (`src/data/content/`) atau tulisan manusia. Bila data tidak ada, sembunyikan bagian itu atau tulis
  "belum ada data" — jangan diisi tebakan (sama dengan aturan Bedah Soal).
- **ID materi kanonik & stabil** (`v_<lemma>_<pos>`, `g_<slug>`, `wp_<morfem>`, `s_<fonem>`, …).
  Jangan mengganti ID yang sudah rilis; mastery pemain bergantung padanya.
- **Ejaan UK/US**: tampilkan sesuai setelan `accent`; penilaian jawaban menerima keduanya kecuali soal
  memang menguji perbedaannya.
- **IPA** selalu ditulis di antara garis miring `/…/` dan dirender dengan `--font-ipa`.
- **Lisensi**: dilarang menyalin daftar kata/definisi/soal berhak cipta (Oxford 3000/5000, English
  Vocabulary Profile, kamus komersial, soal resmi TOEFL/IELTS/TOEIC). Setiap materi menyimpan `sources`;
  data CC BY/CC BY-SA wajib diatribusikan di `README.md`.
- Hanya materi `reviewStatus: 'reviewed'` yang masuk kurikulum inti dan Recall otomatis.
- Integritas data dijaga `src/data/content.golden.test.ts`.

## ATURAN SISTEM (WARISAN SEVNQUEST)

- Semua EXP/gold lewat pintu tunggal `awardExp` + `REWARD_POLICY` (`src/engine/reward/*`). Jangan menambah
  `setStats` yang menambah EXP langsung.
- Hasil Recall harus dari jawaban yang **dinilai sistem**, bukan penilaian diri ("ingat/lupa").
- Storage key hanya didefinisikan di `src/state/storageKeys.ts` dengan prefiks `seq_`.
- Fitur yang belum siap ditutup lewat `src/data/featureFlags.ts`, bukan dihapus.
- Tidak ada aksara Jepang/CJK di `src/` (dijaga `src/utils/noCjk.test.ts`).
