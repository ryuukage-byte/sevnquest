# SevnExplainer: arsitektur & status

Mesin penjelasan visual untuk bahasa Jepang. Satu dokumen DSL menjadi dua keluaran: pengalaman interaktif
dan (nanti) video, lewat satu evaluator yang sama.

```
Perencana (aturan lokal / AI)  ->  DSL v1.0 (Zod)  ->  evaluateFrame(exp, frame)  ->  FrameState  ->  ExplainerStage (SVG)
                                                                                         ^ pemutar interaktif (rAF -> indeks frame)
                                                                                         ^ Remotion (nanti): frame -> FrameState
```

| Berkas | Peran |
|---|---|
| `src/engine/explainer/dsl.ts` | Skema Zod, 24 tipe aksi, validasi referensi (objek, layer, dependensi, siklus, durasi), `parseExplanation` |
| `src/engine/explainer/evaluator.ts` | Fungsi murni `(Explanation, frame) -> FrameState`; track/segmen, easing, kamera, kursor, sorotan, anotasi, konektor, subtitle |
| `src/engine/explainer/planner.ts` | Perencana tata bahasa lokal + penjelasan lanjutan (cabang) |
| `src/components/explainer/ExplainerStage.tsx` | Renderer murni `FrameState -> SVG`; `interactive={false}` untuk video |
| `src/components/explainer/ExplainerView.tsx` | Mode hibrid, transport, kamera pengguna, pilih unsur, cabang & riwayat |

Prinsip yang ditegakkan oleh tes (`explainer.test.ts`, ikut `npm test`):
AI hanya menghasilkan data DSL (tipe aksi di luar daftar ditolak); frame yang sama selalu menghasilkan state yang sama
(urutan evaluasi tidak berpengaruh); kamera tidak mengubah posisi objek; cabang tidak mengubah penjelasan utama.

## Status terhadap spesifikasi

Sudah: DSL + validasi, evaluator deterministik, panggung (kamera/zoom/pan), layer, kursor, sorotan, anotasi, konektor,
timeline + scrub, mode hibrid (jeda, jelajah, pilih unsur), cabang penjelasan lanjutan dengan riwayat, perencana
kalimat Jepang berbasis aturan.

Belum (fase berikutnya):
- **Perencana AI** (Gemini/Claude via endpoint server) beserta putaran validasi-dan-perbaikan; `parseExplanation().errors`
  sudah berformat untuk dikirim balik ke model. Pertanyaan bebas saat ini hanya dikenali lewat kata kunci.
- **Ekspor MP4**: butuh Remotion + render server + TTS/voice-over. `evaluateFrame` + `ExplainerStage` adalah komposisinya.
- **Persistensi** (Supabase: explanations, versions, sessions, exports + RLS) dan versi immutable.
- Aksi `animation.*` dan `layer.create` hanya penanda (divalidasi, tidak mengubah visual); `cursor.draw` bergerak
  sepanjang titik tanpa jejak gambar.

## Akurasi bahasa
Analisis memakai database kotoba lokal dan tabel aturan tulis tangan (peran partikel, akhiran predikat, pasangan
perbandingan partikel). Terjemahan ditampilkan sebagai "natural" hanya bila sudah ditinjau (`REVIEWED_TRANSLATIONS`) atau ada
di database; selain itu diberi label "arti per kata (bukan terjemahan natural)". Kata yang tidak dikenal tidak ditebak.
