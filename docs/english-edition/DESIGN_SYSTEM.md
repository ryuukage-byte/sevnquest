# Design System — "Linen & Letterpress"

Gaya visual SevnQuest English. **Layout, ukuran, jarak, radius, komponen, dan perilaku sama dengan
SevnQuest** ("Washi Scroll"); yang diganti adalah **material, palet, tipografi, motif, dan maskot**.

Metafora: **perpustakaan tua berbahasa Inggris** — sampul buku berlapis kain linen, huruf cetak
letterpress, garis bingkai ex libris, stempel lilin untuk hadiah. Malam = ruang baca berpanel kayu
walnut dengan lampu kuningan; siang = halaman perkamen.

| | SevnQuest (Jepang) | SevnQuest English |
|---|---|---|
| Nama gaya | Washi Scroll | **Linen & Letterpress** |
| Material panel | kertas washi (noise halus) | **kain linen** (serat silang horizontal-vertikal) |
| Jahitan / bingkai | sashiko: garis putus-putus `dashed` | **bingkai ganda ex libris**: garis tipis solid + garis titik `dotted` di dalamnya |
| Warna aksi utama | aizome indigo | **bottle green** (hijau botol tinta) |
| Warna hadiah | kinako gold | **brass** (kuningan) |
| Warna bahaya | hanko (stempel merah) | **oxblood** (merah sampul kulit) |
| Stempel / cap | hanko | **segel lilin** (wax seal) & cap ex libris |
| Font judul | Zen Old Mincho (serif Jepang) | **Fraunces** (serif bergaya cetak lama) |
| Font isi | Plus Jakarta Sans | **Atkinson Hyperlegible Next** (huruf I/l/1, O/0 mudah dibedakan) |
| Maskot | Naga Pemandu | **Rubah pustakawan** (usulan, §8) |

---

## 1. Aturan yang tetap berlaku (disalin dari SevnQuest)

1. **Tanpa sparkle** dalam bentuk apa pun (ikon, emoji, animasi). Penjaga: `noSparkle.test.ts`.
2. **Tanpa gradient dekoratif** pada panel, kartu, bagian, chip. Pakai permukaan polos token.
   Tekstur linen dibuat dengan **SVG noise**, bukan `linear-gradient`/`repeating-linear-gradient`.
3. **Panel penting wajib bertekstur + berbingkai**: `<div className="skeuo-grain" />` di dalam wadah
   `relative overflow-hidden` (konten `relative z-[2]`) dan bingkai (`panel panel-stitched` atau
   `skeuo-card`).
4. Warna lewat token, terbaca di tema gelap dan terang (`.theme-light`).
5. Standar viewport & z-index: `UI_POSITIONING_STANDARD.md` (disalin apa adanya).

> **Strategi nama kelas.** Fase porting: nama kelas (`skeuo-grain`, `panel-stitched`, `skeuo-card`,
> `rpg-badge`, …) **dipertahankan** supaya ratusan komponen tidak perlu disentuh; hanya isi CSS-nya yang
> diganti. Fase rapi (opsional): tambah alias semantik (`.linen-grain`, `.panel-framed`) lalu migrasi
> bertahap. Tes yang mencari `skeuo-grain`/`panel-stitched` diperbarui bersamaan.

## 2. Palet

Semua pasangan teks/latar di bawah **sudah dihitung** rasio kontrasnya (WCAG 2.1, rumus luminans relatif)
terhadap keempat permukaan (base, card, elevated, inset). Angka = rasio terendah dari keempat permukaan.
Ambang AA teks normal: 4,5:1.

### 2.1 Mode gelap — "Ruang Baca Walnut"

| Token | Nilai | Peran | Kontras min. |
|---|---|---|---|
| `--bg-page` / `--color-surface-base` | `#15130f` | latar halaman | — |
| `--color-surface-card` | `#211c16` | kartu/panel | — |
| `--color-surface-elevated` | `#2c251d` | panel terangkat, tombol sekunder | — |
| `--color-surface-inset` | `#1b1712` | area cekung, input | — |
| `--text-primary` | `#f1eadc` | teks utama (kertas gading) | 12,63 |
| `--text-secondary` | `#c7bba6` | teks kedua | 7,98 |
| `--text-muted` | `#a89a82` | keterangan | 5,48 |
| `--primary-deep` (alias `--indigo-deep`) | `#2a5a4b` | latar tombol utama; teks `#f1eadc` di atasnya 6,59 | — |
| `--primary` (alias `--indigo`) | `#7fbfa6` | tautan, ikon aktif, fokus | 7,13 |
| `--brass` (alias `--gold`) | `#e2b85c` | EXP, koin, hadiah, milestone (**hanya** untuk hadiah) | 8,09 |
| `--brass-soft` (alias `--gold-soft`) | `#f3e0ad` | sorotan hadiah | — |
| `--oxblood` (alias `--wine`) | `#7a2a24` | latar peringatan | — |
| `--oxblood-accent` (alias `--wine-accent`) | `#e8735f` | teks bahaya/salah | 5,07 |
| `--color-state-success` | `#6dbb8a` | benar | 6,57 |
| `--rule` (alias `--thread`) | `rgba(226, 200, 150, 0.30)` | garis bingkai & jahitan | dekoratif |
| `--color-border-subtle` | `rgba(226, 200, 150, 0.14)` | border kartu | dekoratif |
| `--color-border-primary` | `rgba(127, 191, 166, 0.40)` | border aktif | dekoratif |

### 2.2 Mode terang — "Halaman Perkamen"

| Token | Nilai | Peran | Kontras min. |
|---|---|---|---|
| `--bg-page` / `--color-surface-base` | `#ece3cf` | latar halaman | — |
| `--color-surface-card` | `#f5eedf` | kartu/panel | — |
| `--color-surface-elevated` | `#faf5ea` | panel terangkat | — |
| `--color-surface-inset` | `#e3d8c0` | area cekung | — |
| `--text-primary` | `#2b2219` | teks utama (tinta sepia gelap) | 11,04 |
| `--text-secondary` | `#54463a` | teks kedua | 6,42 |
| `--text-muted` | `#6a5b48` | keterangan | 4,64 |
| `--primary-deep` | `#1f4d40` | latar tombol utama; teks `#faf5ea` di atasnya 8,80 | — |
| `--primary` | `#1f5a48` | tautan, ikon aktif | 5,68 |
| `--brass` | `#6e4f0c` | hadiah (versi gelap agar terbaca) | 5,33 |
| `--oxblood` | `#6e1f1a` | latar peringatan | — |
| `--oxblood-accent` | `#9e2b22` | teks bahaya | 5,26 |
| `--color-state-success` | `#275f3c` | benar | 5,33 |
| `--rule` | `rgba(110, 85, 50, 0.28)` | garis bingkai | dekoratif |
| `--color-border-subtle` | `rgba(110, 85, 50, 0.16)` | border kartu | dekoratif |

### 2.3 Warna pilar materi (pengganti `--color-kana/kanji/kotoba/bunpou/choukai/dokkai`)

| Token baru | Menggantikan | Gelap | min. | Terang | min. |
|---|---|---|---|---|---|
| `--color-sounds` | `--color-kana` | `#a6c46a` (zaitun) | 7,72 | `#435d18` | 5,27 |
| `--color-wordparts` | `--color-kanji` | `#e8737d` (merah delima) | 5,17 | `#9e2b3a` | 5,19 |
| `--color-vocab` | `--color-kotoba` | `#6fbfa3` (hijau teal) | 6,95 | `#1a5e4b` | 5,41 |
| `--color-grammar` | `--color-bunpou` | `#e2b85c` (kuningan) | 8,09 | `#6e4f0c` | 5,33 |
| `--color-listening` | `--color-choukai` | `#b590dc` (plum) | 5,75 | `#5f3a8a` | 6,04 |
| `--color-reading` | `--color-dokkai` | `#7aa8e0` (biru tinta) | 6,12 | `#22528c` | 5,60 |
| `--color-speaking` | **baru** | `#ec8a63` (terakota) | 6,03 | `#9a3f1c` | 4,79 |

Catatan: `--color-grammar` sama dengan `--brass`. Bila membingungkan dengan warna hadiah, pakai ikon
pembeda di chip grammar; jangan menambah warna kuning lain 🔶.

### 2.4 Blok CSS siap tempel

Ganti blok `:root, html.dark { … }` dan `html.theme-light, .theme-light { … }` di `src/index.css`.
Nama lama dipertahankan sebagai alias agar komponen lama langsung berfungsi.

```css
:root,
html.dark {
  /* LINEN & LETTERPRESS — DARK ("Ruang Baca Walnut") */
  --bg-page: #15130f;
  --color-surface-base: #15130f;
  --color-surface-card: #211c16;
  --color-surface-elevated: #2c251d;
  --color-surface-inset: #1b1712;
  --leather-hi: var(--color-surface-elevated);
  --leather-mid: var(--color-surface-card);
  --leather-low: var(--color-surface-inset);

  --primary-deep: #2a5a4b;          /* bottle green */
  --primary: #7fbfa6;
  --indigo-deep: var(--primary-deep);   /* alias lama */
  --indigo: var(--primary);
  --choco: var(--primary-deep);
  --choco-hi: var(--primary);
  --color-leather-primary: var(--primary-deep);
  --color-leather-shadow: var(--color-surface-inset);

  --rule: rgba(226, 200, 150, 0.30);  /* benang linen / garis bingkai */
  --thread: var(--rule);
  --stitch: var(--rule);

  --brass: #e2b85c;
  --brass-soft: #f3e0ad;
  --gold: var(--brass);
  --gold-soft: var(--brass-soft);
  --color-gold-base: var(--brass);
  --color-gold-highlight: var(--brass-soft);
  --color-gold-shadow: #7a5a14;
  --color-ipa: #c7bba6;               /* pengganti --color-furigana */

  --text-primary: #f1eadc;
  --text-secondary: #c7bba6;
  --text-muted: #a89a82;
  --ivory: var(--text-primary);
  --ivory-dim: var(--text-secondary);
  --tan: var(--text-muted);
  --text-on-btn: #f1eadc;
  --crumb-color: var(--text-secondary);

  --oxblood: #7a2a24;
  --oxblood-accent: #e8735f;
  --wine: var(--oxblood);
  --wine-accent: var(--oxblood-accent);

  --neu-d: rgba(0, 0, 0, 0.55);
  --neu-l: rgba(255, 240, 210, 0.04);

  --color-border-subtle: rgba(226, 200, 150, 0.14);
  --color-border-primary: rgba(127, 191, 166, 0.40);
  --color-vignette: rgba(0, 0, 0, 0.4);

  --color-state-success: #6dbb8a;
  --color-state-danger: #e8735f;
  --color-state-locked: rgba(168, 154, 130, 0.2);

  --color-sounds: #a6c46a;
  --color-wordparts: #e8737d;
  --color-vocab: #6fbfa3;
  --color-grammar: #e2b85c;
  --color-listening: #b590dc;
  --color-reading: #7aa8e0;
  --color-speaking: #ec8a63;
}

html.theme-light,
.theme-light {
  color-scheme: light;
  /* LINEN & LETTERPRESS — LIGHT ("Halaman Perkamen") */
  --bg-page: #ece3cf;
  --color-surface-base: #ece3cf;
  --color-surface-card: #f5eedf;
  --color-surface-elevated: #faf5ea;
  --color-surface-inset: #e3d8c0;

  --primary-deep: #1f4d40;
  --primary: #1f5a48;
  --choco: #5a1f1a;                   /* sampul kulit oxblood untuk tombol fisik */
  --choco-hi: #6e2a22;
  --color-leather-primary: #6e2a22;
  --color-leather-shadow: #3a120e;

  --rule: rgba(110, 85, 50, 0.28);
  --brass: #6e4f0c;
  --brass-soft: #8a6514;
  --color-gold-shadow: #4a3406;
  --color-ipa: #54463a;

  --text-primary: #2b2219;
  --text-secondary: #54463a;
  --text-muted: #6a5b48;
  --text-on-btn: #faf5ea;

  --oxblood: #6e1f1a;
  --oxblood-accent: #9e2b22;

  --neu-d: rgba(110, 85, 50, 0.26);
  --neu-l: rgba(255, 255, 255, 0.80);
  --color-border-subtle: rgba(110, 85, 50, 0.16);
  --color-border-primary: rgba(110, 85, 50, 0.30);
  --color-vignette: rgba(110, 85, 50, 0.12);

  --color-state-success: #275f3c;
  --color-state-danger: #9e2b22;
  --color-state-locked: rgba(84, 70, 58, 0.25);

  /* alias lama: didefinisikan ulang agar .theme-light pada elemen turunan pun benar */
  --indigo-deep: var(--primary-deep);
  --indigo: var(--primary);
  --thread: var(--rule);
  --stitch: var(--rule);
  --gold: var(--brass);
  --gold-soft: var(--brass-soft);
  --color-gold-base: var(--brass);
  --color-gold-highlight: var(--brass-soft);
  --wine: var(--oxblood);
  --wine-accent: var(--oxblood-accent);
  --leather-hi: var(--color-surface-elevated);
  --leather-mid: var(--color-surface-card);
  --leather-low: var(--color-surface-inset);
  --ivory: var(--text-primary);
  --ivory-dim: var(--text-secondary);
  --tan: var(--text-muted);
  --crumb-color: var(--text-secondary);

  --color-sounds: #435d18;
  --color-wordparts: #9e2b3a;
  --color-vocab: #1a5e4b;
  --color-grammar: #6e4f0c;
  --color-listening: #5f3a8a;
  --color-reading: #22528c;
  --color-speaking: #9a3f1c;
}
```
Alias lama ditulis ulang di blok terang karena `var()` dihitung di elemen tempat ia dideklarasikan:
bila `.theme-light` dipasang di elemen turunan (bukan `html`), alias yang diwarisi dari `:root` masih
bernilai gelap. Uji dengan membuka kedua tema setelah menempel.

`<meta name="theme-color">`: gelap `#15130f`, terang `#ece3cf`.

## 3. Tekstur & bingkai

### 3.1 Serat linen (`.skeuo-grain`)
Linen = serat **horizontal dan vertikal** yang bersilang, berbeda dari noise acak washi. Dibuat dengan dua
`feTurbulence` anisotropik (frekuensi tinggi di satu sumbu, rendah di sumbu lain), tanpa gradient:

```css
.skeuo-grain {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 1;
  opacity: 0.06;                      /* terang: 0.07; sesuaikan dengan mata */
  mix-blend-mode: multiply;           /* gelap: coba 'soft-light' */
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='h'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.02 0.9' numOctaves='2' seed='3'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Cfilter id='v'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9 0.02' numOctaves='2' seed='7'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23h)'/%3E%3Crect width='100%25' height='100%25' filter='url(%23v)' opacity='0.6'/%3E%3C/svg%3E");
  background-size: 160px 160px;
}
```
Uji di HP kelas bawah: bila berat, ganti dengan PNG 160×160 hasil render SVG yang sama (≤ 15 KB).

### 3.2 Bingkai ex libris (`.panel-stitched`)
Pengganti jahitan sashiko `dashed`: **garis ganda** seperti bingkai cap buku perpustakaan.

```css
.panel-stitched::after,
.panel.stitched::after {
  content: '';
  position: absolute;
  inset: 7px;
  border: 1px solid var(--rule);
  border-radius: 13px;
  pointer-events: none;
}
.panel-stitched::before,
.panel.stitched::before {
  content: '';
  position: absolute;
  inset: 11px;
  border: 1px dotted var(--rule);
  border-radius: 10px;
  pointer-events: none;
}
```
Aturan CLAUDE.md yang menyebut "garis `border-dashed` warna `--thread`" diganti
"garis `border-dotted` atau bingkai ganda warna `--rule`" (lihat `templates/CLAUDE.template.md`).

### 3.3 Bayangan & tombol
- Panel: bayangan ganda neumorfik SevnQuest **dipertahankan** (fungsional) tetapi lebih datar:
  `4px 4px 10px var(--neu-d), -3px -3px 8px var(--neu-l)`.
- Tombol utama (`.btn`): latar `--primary-deep`, teks `--text-on-btn`, sudut 12px, tepi bawah
  "tebal kertas": `box-shadow: 0 2px 0 var(--color-leather-shadow), …` — kesan cetak timbul (letterpress).
- Teks judul besar boleh memakai efek **deboss** halus: `text-shadow: 0 1px 0 var(--neu-l)`.

### 3.4 Segel & lencana
- `rpg-badge-reward`: bentuk **segel lilin** (lingkaran tepi bergelombang SVG) warna `--brass`, bukan cap hanko.
- Lencana level CEFR: label bingkai persegi panjang kecil seperti label punggung buku
  (`A1`, `B2`) dengan warna pilar di garis kiri 3px.
- Tidak ada efek berkilau, kilap bergerak, atau partikel bintang pada hadiah. Konfeti level-up
  (`canvas-confetti`) boleh tetap, warna dari palet brass/hijau/oxblood 🔶.

## 4. Tipografi

| Token | SevnQuest | English | Lisensi |
|---|---|---|---|
| `--font-heading` | Zen Old Mincho | **Fraunces** (600/700, opsional sumbu `SOFT`) | OFL |
| `--font-display` | Plus Jakarta Sans | Fraunces | OFL |
| `--font-body` / `--font-sans` | Plus Jakarta Sans | **Atkinson Hyperlegible Next** ❓ (cek ketersediaan di Google Fonts; cadangan: Atkinson Hyperlegible) | OFL |
| `--font-mono` | JetBrains Mono | JetBrains Mono | OFL |
| `--font-jp` | Noto Sans JP | — (hapus) | |
| `--font-ipa` | — | **Noto Sans** (cakupan IPA lengkap); opsi Charis SIL self-host | OFL |

- IPA **wajib** memakai `--font-ipa`: banyak font tampilan tidak punya glyph ʃ ʒ θ ð ŋ ə ɜː.
  Tes visual: render `/ˈθɪŋk ðə ʃʊd ˈmeʒər/` di semua font fallback.
- Kata sasaran dalam contoh kalimat: **tebal** + warna pilar, bukan garis bawah (garis bawah dipakai tautan).
- Ukuran isi minimum 16px di HP (pelajar membaca kalimat panjang).

## 5. Ikon
- `lucide-react` tetap. Ikon pilar: Sounds `AudioLines`, Word Parts `Puzzle`, Vocabulary `BookA`,
  Grammar `Braces`/`ListTree`, Reading `BookOpenText`, Listening `Headphones`, Speaking `Mic`,
  Spelling `Keyboard`. (Cek nama ikon terhadap versi lucide yang terpasang.)
- `EngravingIcons`/`RpgLineIcons` dan `src/assets/engravings/*.svg`: audit; ganti yang bermotif Jepang
  (gerbang torii, kipas, dsb.) dengan motif perpustakaan (pena bulu, kunci, lampu, timbangan, kompas).
- Larangan sparkle berlaku: untuk "baru" pakai `Megaphone`/`Rocket`, untuk "spesial" pakai `Star`/`Award`.

## 6. Komponen khusus bahasa Inggris

| Komponen | Pengganti | Spesifikasi |
|---|---|---|
| `IpaText` | `RubyText`/furigana | kata di atas, IPA di bawah (ukuran 0,8em, `--color-ipa`), bisa disembunyikan lewat setelan "Tampilkan IPA"; tombol speaker 44×44 |
| `AccentToggle` | — | chip `US` / `UK` di detail kata; mengubah IPA & suara TTS |
| `StressDots` | — | titik di atas suku kata; titik besar = suku bertekanan |
| `SpellingInput` | `JapaneseImeInput` | `autocapitalize=off`, `autocorrect=off`, `spellcheck=false`; umpan balik per huruf (benar/salah/hilang) setelah submit |
| `MinimalPairCard` | — | dua tombol kata besar + tombol putar; tidak menampilkan IPA sebelum dijawab |
| `TranslationReveal` | toggle furigana | terjemahan Indonesia contoh kalimat tersembunyi sampai diketuk (setelan default: tersembunyi mulai B1) |

## 7. Motion
- Durasi & easing SevnQuest dipertahankan. Hormati `prefers-reduced-motion`.
- Tidak ada `transform`/`will-change`/`filter` menetap pada pembungkus tata letak (aturan viewport).
- Animasi "membalik halaman" untuk flashcard boleh, sebatas kartu itu sendiri.

## 8. Maskot (pengganti Naga Pemandu) 🔶

| Opsi | Karakter | Kelebihan | Catatan |
|---|---|---|---|
| **A (usulan)** | **Rubah pustakawan** berkacamata bulat, syal hijau botol, membawa pena bulu | hangat, cerdas, cocok tema perpustakaan; tidak dipakai app bahasa besar | |
| B | Griffin penjaga buku | cocok RPG, gagah | lebih sulit digambar dalam banyak pose |
| C | Gagak pembawa surat | cocok Kotak Pos | konotasi suram bagi sebagian orang |

Hindari burung hantu dan burung hijau (asosiasi kuat dengan app bahasa lain).
Mesin pemandu (`engine/dragon/intent`, `tours`) disalin; aset `components/dragon/*` dan teks dibuat baru.

## 9. Checklist sebelum menyatakan UI selesai
- [ ] Kontras teks ≥ 4,5:1 di kedua tema (tabel §2 untuk token; cek kombinasi baru dengan skrip kontras).
- [ ] Panel penting: tekstur linen + bingkai ex libris.
- [ ] Tidak ada gradient dekoratif, tidak ada sparkle.
- [ ] IPA terbaca di semua font fallback.
- [ ] Overlay lewat `ViewportPortal`; diuji di mobile/desktop, landscape pendek, posisi gulir atas/tengah/bawah.
- [ ] Target sentuh ≥ 44px; tombol audio bisa dipakai dengan keyboard.
