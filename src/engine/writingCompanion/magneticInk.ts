// Magnetic Ink — "tinta magnet" untuk tulisan tangan huruf Jepang.
//
// Goresan pengguna TIDAK diganti dengan bentuk huruf template. Getaran tangan dihaluskan, lalu tiap titik
// ditarik sebagian ke "rel" (garis tengah / median goresan rujukan). Kekuatan tarikan diatur pengguna:
//   0   = tulisan mentah apa adanya
//   ±.35 = getaran hilang, gaya tulisan (miring, proporsi, panjang-pendek) masih milik pengguna
//   1   = menempel penuh ke rel
// Titik yang jauh dari rel tidak ditarik (jangkauan magnet), jadi goresan yang memang salah tetap
// terlihat salah — tidak "dibetulkan diam-diam".
//
// Semua koordinat memakai ruang tampilan 1024×1024 (y ke bawah). Data hanzi-writer memakai y ke atas
// dengan alas 900, jadi median dikonversi lewat `medianToView`.

export type Pt = readonly [number, number];

export const VIEW_SIZE = 1024;
/** Jumlah titik hasil resample per goresan. */
export const SAMPLES = 48;
/** Jangkauan magnet penuh (satuan ruang 1024). Di luar ini tarikan melemah. */
export const CAPTURE_RADIUS = 120;
/** Rata-rata jarak goresan ke rel di atas nilai ini → dianggap tidak cocok dengan goresan mana pun. */
export const MATCH_LIMIT = 260;

/** Ubah median hanzi-writer (y ke atas, alas 900) ke ruang tampilan (y ke bawah). */
export function medianToView(median: number[][]): Pt[] {
  return median.map(([x, y]) => [x, 900 - y] as const);
}

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function pathLength(pts: readonly Pt[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += dist(pts[i - 1], pts[i]);
  return len;
}

/** Resample sepanjang busur menjadi `n` titik berjarak sama. */
export function resample(pts: readonly Pt[], n = SAMPLES): Pt[] {
  if (pts.length === 0) return [];
  if (pts.length === 1 || n < 2) return Array.from({ length: Math.max(1, n) }, () => pts[0]);
  const total = pathLength(pts);
  if (total === 0) return Array.from({ length: n }, () => pts[0]);
  const step = total / (n - 1);
  const out: Pt[] = [pts[0]];
  let acc = 0;
  let i = 1;
  let prev = pts[0];
  while (out.length < n - 1 && i < pts.length) {
    const cur = pts[i];
    const seg = dist(prev, cur);
    if (acc + seg >= step && seg > 0) {
      const t = (step - acc) / seg;
      const p: Pt = [prev[0] + t * (cur[0] - prev[0]), prev[1] + t * (cur[1] - prev[1])];
      out.push(p);
      prev = p;
      acc = 0;
    } else {
      acc += seg;
      prev = cur;
      i++;
    }
  }
  while (out.length < n) out.push(pts[pts.length - 1]);
  return out;
}

/**
 * Haluskan getaran dengan rata-rata berbobot (kernel segitiga). Ujung goresan dipertahankan agar
 * titik mulai/akhir tetap milik pengguna. `radius` 0 = tanpa penghalusan.
 */
export function smooth(pts: readonly Pt[], radius: number): Pt[] {
  const r = Math.max(0, Math.round(radius));
  if (r === 0 || pts.length < 3) return pts.slice();
  return pts.map((p, i) => {
    if (i === 0 || i === pts.length - 1) return p;
    const k = Math.min(r, i, pts.length - 1 - i);
    let sx = 0, sy = 0, sw = 0;
    for (let j = -k; j <= k; j++) {
      const w = k + 1 - Math.abs(j);
      sx += pts[i + j][0] * w;
      sy += pts[i + j][1] * w;
      sw += w;
    }
    return [sx / sw, sy / sw] as const;
  });
}

/** Rata-rata jarak titik ke titik antara dua goresan yang sudah di-resample sama panjang. */
export function meanDistance(a: readonly Pt[], b: readonly Pt[]): number {
  const n = Math.min(a.length, b.length);
  if (n === 0) return Infinity;
  let s = 0;
  for (let i = 0; i < n; i++) s += dist(a[i], b[i]);
  return s / n;
}

export interface StrokeMatch {
  /** Indeks goresan rujukan yang dipasangkan, atau -1 bila tidak ada yang cocok. */
  ref: number;
  /** Rata-rata jarak ke rel (ruang 1024). */
  cost: number;
  /** Arah goresan terbalik dibanding rujukan (mis. ditarik dari kanan ke kiri). */
  reversed: boolean;
}

/**
 * Pasangkan satu goresan pengguna ke goresan rujukan. Goresan ke-`expected` (sesuai urutan) diutamakan;
 * goresan lain yang belum dipakai hanya dipilih bila jauh lebih mirip — supaya salah urutan tetap
 * dikenali tanpa membuat pencocokan melompat-lompat.
 */
export function matchStroke(
  user: readonly Pt[],
  refs: readonly (readonly Pt[])[],
  expected: number,
  used: ReadonlySet<number> = new Set(),
): StrokeMatch {
  const u = resample(user);
  const uRev = u.slice().reverse();
  let best: StrokeMatch = { ref: -1, cost: Infinity, reversed: false };
  let bestScore = Infinity;
  refs.forEach((ref, i) => {
    if (used.has(i)) return;
    const r = resample(ref);
    const fwd = meanDistance(u, r);
    const rev = meanDistance(uRev, r);
    const reversed = rev < fwd * 0.6;
    const cost = reversed ? rev : fwd;
    // Goresan di luar urutan harus 35% lebih mirip untuk mengalahkan goresan yang diharapkan.
    const score = i === expected ? cost : cost * 1.35 + 20;
    if (score < bestScore) { bestScore = score; best = { ref: i, cost, reversed }; }
  });
  if (best.cost > MATCH_LIMIT) return { ref: -1, cost: best.cost, reversed: false };
  return best;
}

/** Bobot jangkauan magnet: 1 di dalam radius, memudar linear hingga 0 pada 2× radius. */
export function captureFalloff(d: number, radius = CAPTURE_RADIUS): number {
  if (d <= radius) return 1;
  if (d >= radius * 2) return 0;
  return 1 - (d - radius) / radius;
}

/**
 * Tarik goresan ke rel. `strength` 0..1. Tanpa rel (`ref` kosong) hanya penghalusan getaran.
 * Hasil berupa SAMPLES titik siap digambar.
 */
export function magnetize(user: readonly Pt[], ref: readonly Pt[] | null, strength: number, reversed = false): Pt[] {
  const s = Math.min(1, Math.max(0, strength));
  // Penghalusan naik seiring kekuatan: 0 → mentah, 1 → halus sekali.
  const base = smooth(resample(user, SAMPLES), 1 + s * 4);
  if (!ref || ref.length === 0 || s === 0) return s === 0 ? resample(user, SAMPLES) : base;
  const r = resample(reversed ? ref.slice().reverse() : ref, SAMPLES);
  return base.map((p, i) => {
    const q = r[i];
    const w = s * captureFalloff(dist(p, q));
    return [p[0] + w * (q[0] - p[0]), p[1] + w * (q[1] - p[1])] as const;
  });
}

export interface InkStroke {
  raw: Pt[];
  match: StrokeMatch;
  /** Urutan goresan pengguna (0-based). */
  order: number;
}

/** Cocokkan semua goresan pengguna secara berurutan (rujukan yang sudah dipakai tidak dipakai lagi). */
export function matchAll(strokes: readonly (readonly Pt[])[], refs: readonly (readonly Pt[])[]): InkStroke[] {
  const used = new Set<number>();
  return strokes.map((raw, order) => {
    const match = refs.length ? matchStroke(raw, refs, order, used) : { ref: -1, cost: Infinity, reversed: false };
    if (match.ref >= 0) used.add(match.ref);
    return { raw: raw.slice(), match, order };
  });
}

/** Path SVG halus (kurva kuadratik lewat titik tengah) dari deretan titik. */
export function toSmoothPath(pts: readonly Pt[]): string {
  if (pts.length === 0) return '';
  const f = (n: number) => Math.round(n * 10) / 10;
  if (pts.length === 1) return `M${f(pts[0][0])},${f(pts[0][1])}l0.1,0`;
  let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2;
    const my = (pts[i][1] + pts[i + 1][1]) / 2;
    d += `Q${f(pts[i][0])},${f(pts[i][1])} ${f(mx)},${f(my)}`;
  }
  const last = pts[pts.length - 1];
  return `${d}L${f(last[0])},${f(last[1])}`;
}
