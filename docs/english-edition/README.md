# Paket Dokumen — SevnQuest English (nama kerja)

Dokumen perencanaan untuk website belajar **bahasa Inggris** yang dibangun dari kode SevnQuest
(Jepang). Layout, sistem RPG, SRS, ekonomi EXP, cloud sync, monetisasi, dan Ruang Kelas disalin;
bagian yang khas Jepang (kanji, kana, furigana, IME, stroke order, JLPT) diganti padanan bahasa
Inggris; tekstur dan palet warna dibuat baru.

Folder ini ditulis supaya bisa **disalin utuh ke repo baru** (`docs/` repo English) sebagai titik awal.

## Urutan baca

| # | Dokumen | Isi | Pembaca utama |
|---|---|---|---|
| 1 | [PRD.md](./PRD.md) | Visi, target pengguna, ruang lingkup, fitur MVP, metrik, risiko, pertanyaan terbuka | Pemilik produk, semua |
| 2 | [FEATURE_MAPPING.md](./FEATURE_MAPPING.md) | Peta fitur SevnQuest → English: **Salin / Adaptasi / Ganti / Buang / Baru** | Pemilik produk, developer |
| 3 | [CONTENT_MODEL.md](./CONTENT_MODEL.md) | Skema data (vocabulary, grammar, word parts, phonics, soal, bacaan, audio), sumber data & lisensi, target jumlah konten | Penyusun konten, developer |
| 4 | [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) | Gaya visual baru "Linen & Letterpress": palet gelap/terang (kontras sudah dihitung), tekstur, font, ikon, maskot | Desainer, developer UI |
| 5 | [ECONOMY.md](./ECONOMY.md) | Level, tier ↔ CEFR, rumus base EXP versi Inggris, batas harian | Developer, pemilik produk |
| 6 | [PORTING_GUIDE.md](./PORTING_GUIDE.md) | Langkah teknis menyalin repo: apa yang dihapus, diganti nama, dibuat ulang (Supabase, storage key, PWA, tes) | Developer |
| 7 | [ROADMAP.md](./ROADMAP.md) | Fase 0–5 dengan kriteria selesai yang bisa diuji | Semua |
| 8 | [SUPPORT_SYSTEMS.md](./SUPPORT_SYSTEMS.md) | Panduan sistem donasi QRIS, key akses & hadiah, Kotak Pos, pengumuman, Ruang Kelas, komunitas | Pemilik produk, developer |
| 9 | [templates/CLAUDE.template.md](./templates/CLAUDE.template.md) | Aturan proyek untuk repo baru (untuk AI coding agent & kontributor) | Developer, AI agent |

## Prinsip yang dipegang semua dokumen

1. **Salin mesin, ganti isi.** Mesin yang tidak tergantung bahasa (reward ledger, mastery, Recall/SRS,
   kurikulum, deck, sinkron cloud, billing, kelas) dipakai ulang. Yang tergantung bahasa ditulis ulang.
2. **Tidak mengarang materi.** Arti, contoh, IPA, dan pembahasan berasal dari data berlisensi jelas atau
   ditulis/dicek manusia. Mesin boleh bilang "tidak tahu", tidak boleh mengarang (sama seperti Bedah Soal).
3. **Identitas visual sendiri.** Layout sama, tapi tidak memakai motif Jepang (washi, sashiko, hanko,
   aizome). Lihat DESIGN_SYSTEM.md.
4. **Aturan permanen SevnQuest tetap berlaku**: tanpa sparkle, standar viewport & positioning, tanpa
   gradient dekoratif. Ketiganya disalin ke `templates/CLAUDE.template.md` beserta tes penjaganya.
5. **Penanda status**: ✅ sudah diputuskan / diverifikasi · 🔶 usulan, perlu konfirmasi pemilik ·
   ❓ belum diketahui.

## Sumber

Semua angka tentang SevnQuest diambil dari repo ini per 2026-12-04 (commit `7b797ae`), terutama
`docs/audit/*`, `docs/prd/PRD_MONETISASI.md`, `docs/architecture/*`, `src/index.css`, `src/data/*`.
