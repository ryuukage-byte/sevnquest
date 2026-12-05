# Panduan Sistem Pendukung — Donasi, Kotak Pos, Pengumuman, Ruang Kelas, Komunitas

Dokumen ini menjelaskan cara menyalin sistem "di luar belajar" dari SevnQuest ke SevnQuest English:
apa isinya, bagaimana alurnya, file mana yang dipakai, dan apa yang perlu diganti. Semua sistem ini
**tidak tergantung bahasa Jepang**, jadi sebagian besar disalin apa adanya (lihat FEATURE_MAPPING.md,
baris "SALIN (fase 2)").

Sumber kebenaran di repo SevnQuest:

| Sistem | Dokumen / migrasi asli |
|---|---|
| Donasi & akses | `docs/prd/PRD_MONETISASI.md`, `supabase/migrations/20261104_monetization.sql`, `20261104b_donation_model.sql`, `20261106_auto_payment.sql`, `20261108_payment_concurrency.sql`, `20261108b_access_keys_devices.sql`, `20261113_monetization_flag.sql` |
| Kotak Pos | `20261107_messages.sql` (lama), `20261107b_letters.sql`, `20261107c_letter_tiers.sql`, `20261119c_donation_gift_letters.sql`, `20261119d_donation_processing_letter.sql` |
| Pengumuman | `20261106_announcements.sql`, `20261106b_announcements_v2.sql` |
| Ruang Kelas | `docs/architecture/KELAS_GURU_MVP.md`, `20261201_classroom.sql` s.d. `20261205_classroom_premium.sql` |

> Urutan menerapkan migrasi: ikuti urutan nama file (tanggal). Jangan lompati file "lama"
> (`20261104_monetization.sql`, `20261107_messages.sql`) karena file sesudahnya bergantung padanya.

---

## 0. Ringkasan cepat

| Sistem | Untuk apa | Fase di English | Ubah apa |
|---|---|---|---|
| **Donasi QRIS** | Membuka akses Full + badge donatur | Fase 2 | QR & merchant (bila beda), nama badge, batas Gratis (CEFR), teks |
| **Key akses & hadiah** | Donasi untuk orang lain, tukar key | Fase 2 | Prefiks key `SQ-` → `SE-` (opsional) |
| **Batas perangkat** | Maks 3 perangkat per akun | Fase 2 | Tidak ada |
| **Kotak Pos** | Surat pemain ↔ admin, surat hadiah donasi | Fase 2 | Prefiks alamat, nama kertas surat, teks templat surat |
| **Pengumuman** | Broadcast admin (popup/banner) | Fase 2 | Tidak ada (hanya isi) |
| **Ruang Kelas** | Guru memberi tugas, nilai dihitung server | Fase 2 | Sumber item (`itemSource`, `quizBuilder`) ke data Inggris; tugas menulis kanji → **spelling** |
| **Komunitas & Dukungan** | Tautan grup, tombol donasi di Home | Fase 1 | URL grup baru |

Prinsip yang tetap dipegang:

1. **Donasi bukan pay-to-win.** Donasi tidak memberi EXP, gold, atau bonus skor belajar. Papan
   donatur terpisah dari papan rank belajar; badge donatur tidak memakai nama tier RPG.
2. **Semua penulisan lewat RPC `security definer`.** Tabel hanya bisa di-SELECT lewat RLS. Klien
   tidak pernah menulis langsung ke tabel uang, surat, atau nilai.
3. **Admin = baris di tabel `admins`**, dicek dengan `public.is_admin()`. Tidak ada peran di klien.
4. **Tidak ada PII ke pihak ketiga.** Email di panel admin diburamkan; pengirim surat bisa anonim.

---

## 1. Donasi & Akses (Gratis / Full)

### 1.1 Dua tingkat akses

| Akses | Isi di SevnQuest English (cermin "kana sampai N5", keputusan K5 di PRD) |
|---|---|
| **Gratis** | Sounds (semua fonem & minimal pair), semua materi **A1** beserta soalnya, Tower lantai 001–060, tes penempatan, Recall dengan batas harian, 1 putaran Latihan Ekstra/hari, **Bedah Soal 3 soal/hari** |
| **Full** | A2–C1 (Vocabulary, Grammar, Word Parts, Reading, Listening) dan soalnya, Tower 061–100, semua Dungeon & tryout, Bedah Soal tanpa batas, Deck AI (30/hari), Imersi YouTube, Latihan Ekstra tanpa batas, Ruang Kelas |

Pemetaan `tier_required` dari level materi:

```ts
// src/utils/access.ts (versi English)
export function tierForCefr(level: Cefr | 'sounds'): 'basic' | 'full' {
  return level === 'sounds' || level === 'A1' ? 'basic' : 'full';
}
```

> Catatan: di SevnQuest, A1–A2 ≈ N5–N4. Kalau ingin Gratis lebih longgar (A1 + A2), cukup ubah fungsi di
> atas; aturan tier ada di satu tempat dan teruji di `access.test.ts`.

### 1.2 Dua jalur donasi

| | Jalur Bulanan | Jalur Lifetime |
|---|---|---|
| Nominal | Bebas, minimal Rp 5.000 | Kelipatan Rp 25.000 per setoran |
| Akumulasi | Per bulan kalender WIB, kembali ke 0 tiap awal bulan | Seumur hidup |
| Hadiah | Total bulan itu ≥ **Rp 17.000** → Full 30 hari (sekali per bulan) | Tiap setoran → Full 30 hari. Total **Rp 700.000** → Full selamanya |
| Tampilan | "Bulan ini Rp 5.000 · kurang Rp 12.000 lagi untuk Full" | Progres ke Rp 700.000 dan badge berikutnya |

Aturan:
- Full 30 hari **bersambung** dari akhir masa Full yang masih aktif (tidak ada hari hilang).
- Masa 30 hari dihitung sejak donasi diverifikasi, bukan sejak awal bulan.
- Nominal yang dikreditkan = nominal yang dipilih; potongan kode unik (Rp 1–99) ditanggung app.
- Setoran lifetime dibatasi supaya total tidak melewati Rp 700.000.
- Semua angka ada di satu fungsi SQL `public.donation_config()`. Ubah di sana, bukan di klien.

Masa habis: pengingat di app H-3 dan H-1 (`ExpiryBanner.tsx`), masa tenggang 3 hari, lalu turun ke
Gratis. Progres, mastery, dan riwayat **tidak dihapus**.

### 1.3 Badge donatur (versi English)

Badge permanen dari total jalur lifetime. Nama Jepang (Sakura … Eien) diganti tema perpustakaan /
alat tulis agar sesuai "Linen & Letterpress". Angka ambang tetap sama.

| Level | SevnQuest | **SevnQuest English** | Total setoran lifetime |
|---|---|---|---|
| 1 | 桜 Sakura | **Pencil** | Rp 25.000 |
| 2 | 梅 Ume | **Quill** | Rp 50.000 |
| 3 | 竹 Take | **Inkwell** | Rp 100.000 |
| 4 | 松 Matsu | **Bookmark** | Rp 200.000 |
| 5 | 月 Tsuki | **Lantern** | Rp 300.000 |
| 6 | 太陽 Taiyou | **Bookshelf** | Rp 450.000 |
| 7 | 富士 Fuji | **Library** | Rp 600.000 |
| 8 | 永遠 Eien | **Ex Libris** (Full selamanya) | Rp 700.000 |

Yang perlu diubah: array `v_titles` di `mail_plan_for()` (20261107c), fungsi `badge_for()`
(20261104b), dan label di `DonorBoard.tsx` / `SubscriptionPanel.tsx`. Ikon badge: pakai ikon
lucide yang ada (mis. `Pencil`, `Feather`, `PenTool`, `Bookmark`, `Lamp`, `Library`, `BookMarked`),
**bukan** ikon sparkle (aturan proyek).

Papan donatur (tab Rank → Donatur, `DonorBoard.tsx`): hanya di dalam app (perlu login), tanpa
nominal, nama tampilan atau anonim (opsi di Pengaturan). Urutan: Lifetime → pemegang badge (tertinggi
dulu) → donatur bulan ini.

### 1.4 Alur pembayaran (QRIS statis)

```mermaid
sequenceDiagram
  participant U as Pengguna
  participant A as App
  participant S as Supabase
  participant G as QRIS Merchant
  participant M as Admin / HP admin
  U->>A: Pilih jalur + nominal
  A->>S: create_payment_order()
  S-->>A: kode order + nominal unik (berlaku 24 jam)
  A-->>U: QR + nominal persis yang harus dibayar
  U->>G: Scan & bayar nominal persis
  U->>A: "Saya sudah bayar" (+ jam bayar, screenshot opsional)
  A->>S: submit_payment_claim()
  S-->>U: Surat "pengajuan sedang diproses" di Kotak Pos
  alt Otomatis
    M->>S: /api/payment-notify (notifikasi uang masuk)
    S->>S: gateway_payment_received(): cocok tepat 1 order → setujui
  else Manual
    M->>S: approve_payment() / reject_payment()
  end
  S-->>U: Full aktif + key akses + surat hadiah di Kotak Pos
```

**Nominal unik.** QRIS statis tidak membawa ID pesanan, jadi transaksi dicocokkan lewat nominal:
harga dikurangi kode unik 1–99 (donasi Rp 17.000 → bayar Rp 16.937). Pengguna tidak pernah membayar
di atas harga. Keunikan dijamin **indeks unik parsial** pada order terbuka
(`20261108_payment_concurrency.sql`), sehingga 100 order dalam satu menit tetap tidak bentrok.

**Status order:** `pending` → `claimed` → `paid` / `rejected` / `expired` (24 jam). Maks 3 order
`pending` per pengguna.

**Bukti bayar:** bucket Storage privat `payment-proofs`, path `<user_id>/<order_id>.jpg`. Screenshot
hanya pendukung; persetujuan **wajib** dicocokkan dengan riwayat transaksi merchant.

### 1.5 Verifikasi

| Mode | Cara | File |
|---|---|---|
| **Manual** | Admin membuka Pengaturan → Verifikasi Pembayaran, cocokkan nominal + jam dengan riwayat merchant, setujui/tolak (bisa massal). Admin boleh menulis pesan pribadi untuk surat hadiah. | `AdminPaymentsModal.tsx` |
| **Otomatis (jalan tengah)** | HP Android admin yang memasang aplikasi merchant meneruskan notifikasi "uang masuk" (mis. lewat MacroDroid) ke `POST /api/payment-notify` dengan header `X-Webhook-Key`. Bila nominal cocok **tepat satu** order terbuka → disetujui otomatis; selain itu dicatat untuk verifikasi manual. | `functions/api/payment-notify.ts`, `api/_paymentNotify.ts`, `AutoVerifyPanel.tsx` |
| **Gateway (nanti)** | QRIS dinamis per order + webhook (Midtrans/Xendit/Duitku/Tripay). Pindah bila > 30 order/malam selama 2 minggu. Tabel order & langganan tidak berubah, hanya sumber konfirmasinya. | — |

Kunci webhook dibuat admin dari halaman Verifikasi (`admin_rotate_gateway_key`); server hanya
menyimpan hash SHA-256. Batas notifikasi 600/menit.

### 1.6 Key akses, hadiah, dan batas perangkat

- Setiap order yang disetujui menghasilkan satu **key** unik (`SQ-XXXX-XXXX-XXXX`; untuk English
  boleh diganti `SE-` di `new_access_key_code()`).
  - Order biasa: key langsung ditukarkan ke akun pembeli.
  - Order **hadiah** (`as_gift`): key belum dipakai; pembeli mendapatkannya di surat, lalu bisa
    diberikan ke siapa pun dan ditukar **sekali** lewat `redeem_access_key`.
- `list_my_access_keys` menampilkan key milik pengguna di panel langganan.
- **Batas perangkat:** maks 3 perangkat aktif per akun (`register_device`, `remove_device`); admin
  bebas. Angka batas sengaja tidak dikirim ke klien.

### 1.7 Gating

| Jenis | Berlaku untuk | Cara |
|---|---|---|
| **Lunak** | Konten yang dibundel di klien (A2–C1, Tower 061+, Dungeon, tryout) | Klien membaca `get_my_entitlement()` saat login, cache lokal maks 7 hari offline, tampilkan gembok + CTA Upgrade |
| **Keras** | Fitur server: Deck AI, Imersi, Ruang Kelas | Cloudflare Function memverifikasi JWT Supabase lalu `get_my_entitlement` (`api/_entitlement.ts`); Ruang Kelas lewat `classroom_require_uid()` di SQL |

Saklar monetisasi publik: `admin_set_monetization_public(p_enabled)` (`20261113_monetization_flag.sql`). Saat **mati**, semua pengguna
login mendapat semuanya (gating tidak tampil, `monetizationVisible = false`), tetapi tombol Donasi
tetap ada. Pakai ini saat peluncuran awal: nyalakan setelah konten A2+ siap.

### 1.8 Yang perlu disiapkan pemilik sebelum menyalakan donasi

- [ ] Gambar QR merchant di `public/payment/` (kode QR saja, tanpa poster penyedia) + nama merchant & NMID di `UpgradeModal.tsx`.
- [ ] Cek biaya MDR QRIS dan ketentuan penjualan produk digital di akun merchant.
- [ ] Isi tabel `admins` dengan akun pemilik (lewat SQL editor, bukan dari klien).
- [ ] Buat bucket `payment-proofs` (privat) — sudah ada di migrasi, cek setelah apply.
- [ ] Bila memakai verifikasi otomatis: buat kunci webhook, pasang di macro HP admin, uji dengan transaksi kecil.
- [ ] Tulis kebijakan refund (mis. hanya bila akses gagal aktif dalam 3 hari) dan tampilkan di halaman Upgrade.
- [ ] Uji end-to-end: order → bayar nominal kecil → klaim → otomatis/manual → Full aktif → surat hadiah → key.

---

## 2. Kotak Pos (pesan pemain ↔ admin)

Model **kantor pos, bukan chat**. Satu surat = perihal + isi + kertas + pengirim + penerima. Balasan
admin adalah surat baru (`reply_to` menunjuk surat asal).

### 2.1 Data

| Tabel | Isi |
|---|---|
| `mailboxes` | Kotak pos tiap pemain, alamat unik (mis. `SQ-K7MP-2Q4X`), dibuat otomatis oleh `mail_ensure_mailbox` |
| `letters` | Surat: `subject`, `body`, `category` (`general` / `bug` / `account` / `suggestion` / `thanks`), `stationery`, `is_anonymous`, `reply_to`, `gift` (kotak hadiah), `gift_order_id` |

Alamat admin: **"Kantor Pos Pusat"**, `SQ-PUSAT`. Untuk English boleh diganti, mis. `SE-HQ`
("Central Post Office"); ubah di `mail_new_address()` dan teks UI.

### 2.2 RPC

| RPC | Siapa | Fungsi |
|---|---|---|
| `my_mail_status()` | pemain | Alamat, tier Kotak Pos, sisa kuota hari ini, jumlah belum dibaca |
| `send_letter(...)` | pemain | Kirim ke admin; cek kuota harian & kertas sesuai tier |
| `mark_letter_read`, `archive_letter` | pemain | Tandai dibaca / arsipkan |
| `open_gift_letter` | pemain | Buka kotak hadiah di surat donasi |
| `admin_list_letters`, `admin_reply_letter` | admin | Baca semua (tanpa `sender_id`), balas |

**Anonim:** pengirim bisa menyembunyikan nama & alamat. Admin tidak pernah melihat `sender_id`, tetapi
balasan tetap sampai karena server yang mengantar.

### 2.3 Tier Kotak Pos (diturunkan dari donasi)

| Rank | Tier | Syarat | Surat/hari |
|---|---|---|---|
| 0 | Free | akses Gratis | 3 |
| 1 | Premium | akses Full | 6 |
| 2–8 | Super Premium Lv.1–7 | badge donatur 1–7 (badge 8 dihitung Lv.7) | 8, 10, 12, 15, 18, 22, 30 |
| — | Admin | tabel `admins` | tanpa batas |

Prioritas surat = rank (admin melihat surat donatur lebih dulu). Hari dihitung per tanggal WIB. Semua
angka di `public.mail_plan_for()`.

**Kertas surat** (tiap tier membuka kertasnya + semua kertas tier di bawahnya, divalidasi server di
`mail_paper_rank()`). Usulan nama English:

| Rank min | SevnQuest | **English** |
|---|---|---|
| 0 | classic, sakura, night | `classic` (linen), `parchment`, `night` (walnut) |
| 1 | kilat | `airmail` |
| 2–8 | hanami, ume, take, matsu, tsuki, taiyou, fuji | `pencil`, `quill`, `inkwell`, `bookmark`, `lantern`, `bookshelf`, `library` |

Kertas digambar di `MailScenes.tsx` / `MailboxCard.tsx`. Pakai tekstur linen + bingkai ex libris; **tanpa**
gradient dekoratif dan tanpa efek berkilau.

### 2.4 Surat otomatis dari sistem donasi

| Kapan | Surat | Fungsi |
|---|---|---|
| Pemain mengajukan klaim | "Pengajuan sedang diproses" (tanpa hadiah), sekali per order | `mail_send_processing_letter` |
| Order disetujui (otomatis/manual) | Surat terima kasih + **kotak hadiah** berisi rincian akses | `mail_send_donation_letter` |
| Order hadiah disetujui | Surat ke pembeli berisi **key** | idem |
| Key hadiah ditukar | Penukar juga menerima surat hadiah | `redeem_access_key` |

Templat teks surat ada di SQL (`20261119c`, `20261119d`). Tulis ulang dengan nada SevnQuest English
(nama app, nama badge baru, "Full" alih-alih level JLPT).

### 2.5 Batas & keamanan

- Tamu (anon) tidak punya akses Kotak Pos.
- Klien tidak bisa INSERT/UPDATE langsung; semua lewat RPC.
- `from_admin` ditentukan server, tidak bisa dipalsukan.
- Kertas & kuota divalidasi server, bukan klien.

---

## 3. Pengumuman (broadcast admin)

Tabel `announcements` + `announcement_reads`. Siapa pun (termasuk tamu) hanya bisa membaca pengumuman
yang terbit dan masih dalam jendela waktunya; hanya admin yang membuat/mengubah/menghapus.

Opsi per pengumuman:

| Kolom | Nilai | Arti |
|---|---|---|
| `display` | `popup` / `banner` / `both` | Modal saat buka app, kartu di Home, atau keduanya |
| `popup_frequency` | `once` / `every_open` | Sekali per pengguna, atau setiap membuka app |
| `dismissible` | bool | Boleh ditutup |
| `min_read_seconds` | 0–120 | Tombol tutup aktif setelah N detik |
| `require_ack` | bool | Wajib menekan "Saya mengerti" |
| jendela waktu | mulai / selesai | Terbit otomatis dan hilang sendiri |

RPC: `mark_announcement_read` (dedup per pengguna), `admin_announcement_stats` (berapa yang sudah
membaca; hanya admin).

UI: `AnnouncementModal.tsx` (wajib lewat `ViewportPortal`), `AnnouncementBanners.tsx`,
`AdminBroadcastPanel.tsx`, isi markdown di `AnnouncementBody.tsx`.

Pakai pengumuman untuk: peluncuran konten level baru, perubahan akses Gratis/Full (umumkan **sebelum**
berlaku), jadwal maintenance, event mingguan.

Penanda "baru/update" di kartu pengumuman: ikon `Megaphone` atau `Rocket`, **bukan** sparkle.

---

## 4. Ruang Kelas (mode guru)

Ringkas dari `docs/architecture/KELAS_GURU_MVP.md`:

- Siapa pun yang login bisa membuat kelas; pemilik kelas = guru. Kode gabung 6 karakter + link.
- Tugas menyimpan **snapshot item** (`assignment_items`), jadi server bisa menilai tanpa memuat kamus
  dan tugas tidak berubah walau data diperbarui.
- Nilai dihitung server (`submit_attempt`); klien hanya mengirim jawaban.
- Dasbor guru: tabel siswa × tugas, item yang paling sering salah, laporan (`ClassReports.tsx`).
- Pengerjaan pertama memberi EXP/gold lewat `utils/rewards.ts`.
- **Khusus akses Full** (guru dan siswa) saat saklar monetisasi nyala; `leave_class` tetap boleh
  tanpa Full. Klien mengenali error `premium_required` dan membuka modal Upgrade.

Adaptasi English:

| SevnQuest | English |
|---|---|
| Hafalan kosakata JP→ID / ID→JP / kanji→bacaan | Vocabulary EN→ID / ID→EN / **dengar→ketik** (spelling) |
| Hafalan kanji (makna/bacaan) | **Word Parts** (arti prefiks/sufiks/akar) |
| Menulis kanji/kana (`KanjiWritingCanvas`) | **Spelling** (ketik dari audio; nilai = huruf benar) |
| Checklist, langkah, aktivitas kustom | Salin apa adanya |
| AI Task Maker | Salin; ganti prompt ke materi Inggris |

File yang diubah: `src/engine/classroom/itemSource.ts`, `quizBuilder.ts`, `resolve.ts`, `snapshot.ts`,
`ItemPicker.tsx`, `AssignmentRunner.tsx`. Kolom `kind` tugas di SQL ditambah nilai `spelling` dan
`wordparts` bila perlu.

---

## 5. Komunitas & Dukungan di Home

| Kartu | Isi | File |
|---|---|---|
| **Donasi** | Membuka modal Upgrade/QRIS. Tooltip menampilkan "Kurang Rp X untuk Full bulan ini" atau "Kamu Lifetime" | `SupportCard.tsx` |
| **Komunitas** | Tautan ke grup (WhatsApp/Telegram/Discord). Bila `COMMUNITY_URL = ''`, kartu tampil "segera hadir" dan tidak bisa diklik | `CommunityCard.tsx` |
| **Kotak Pos** | Jumlah surat belum dibaca (`my_mail_status`) | `MailboxCard.tsx` |
| **Kelas** | Masuk ke Ruang Kelas | `ClassroomCard.tsx` |

Di Pengaturan: "Dukung Developer" membuka halaman QRIS (menggantikan Trakteer), toggle anonim di papan
donatur, panel langganan & key akses (`SubscriptionPanel.tsx`), dan untuk admin: Verifikasi
Pembayaran + Broadcast Pengumuman.

---

## 6. Urutan kerja yang disarankan

1. **Fase 1 (MVP belajar):** saklar monetisasi **mati**, `CLASSROOM_ENABLED = false`. Kartu Donasi
   tetap ada (donasi sukarela). Komunitas diisi URL grup.
2. **Fase 2a:** terapkan migrasi monetisasi + Kotak Pos + pengumuman. Ganti nama badge & kertas. Uji
   alur donasi manual dengan transaksi kecil.
3. **Fase 2b:** nyalakan verifikasi otomatis (HP admin + kunci webhook). Umumkan perubahan akses lewat
   pengumuman minimal 7 hari sebelum saklar monetisasi dinyalakan.
4. **Fase 2c:** Ruang Kelas dengan sumber item Inggris.
5. **Nanti:** gateway QRIS dinamis bila volume order melewati kapasitas verifikasi.

## 7. Checklist uji

- [ ] Order bersamaan (≥ 20 dalam satu menit) mendapat nominal unik berbeda.
- [ ] Order kedaluwarsa setelah 24 jam dan kode unik dilepas.
- [ ] Bulanan: Rp 5.000 + Rp 12.000 di bulan yang sama → Full 30 hari, sekali saja.
- [ ] Lifetime: setoran ke-28 (Rp 700.000) → Full selamanya + badge Ex Libris; setoran yang melewati batas ditolak.
- [ ] Full bersambung dari masa aktif yang tersisa.
- [ ] Key hadiah hanya bisa ditukar sekali; penukar menerima surat hadiah.
- [ ] Perangkat ke-4 ditolak; menghapus perangkat membuka slot.
- [ ] Surat "diproses" terkirim sekali per order; surat hadiah setelah disetujui.
- [ ] Kuota surat harian sesuai tier; kertas tier atas ditolak untuk tier bawah.
- [ ] Surat anonim: admin tidak melihat pengirim, balasan tetap sampai.
- [ ] Pengumuman `once` tampil sekali; `min_read_seconds` menahan tombol tutup; modal benar di posisi gulir mana pun.
- [ ] Kelas: siswa Gratis ditolak saat saklar nyala (`premium_required`), tetap bisa keluar kelas.
- [ ] `npm test` hijau, termasuk `noSparkle.test.ts` dan `viewportPositioning.test.ts`.
