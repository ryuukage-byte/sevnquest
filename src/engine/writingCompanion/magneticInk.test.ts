// Jalankan: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAPTURE_RADIUS, SAMPLES, magnetize, matchAll, matchStroke, meanDistance, medianToView, resample, smooth, toSmoothPath,
  type Pt,
} from './magneticInk';

const line = (a: Pt, b: Pt, n = 30): Pt[] =>
  Array.from({ length: n }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / (n - 1), a[1] + ((b[1] - a[1]) * i) / (n - 1)] as const);

/** Garis horizontal bergetar (zig-zag ±amp). */
const shaky = (y: number, amp: number, n = 60): Pt[] =>
  Array.from({ length: n }, (_, i) => [200 + (600 * i) / (n - 1), y + (i % 2 ? amp : -amp)] as const);

const REF_H: Pt[] = line([200, 500], [800, 500]); // 一
const REF_V: Pt[] = line([500, 200], [500, 800]); // 丨

const roughness = (pts: readonly Pt[]) => {
  let s = 0;
  for (let i = 1; i < pts.length - 1; i++) s += Math.abs(pts[i - 1][1] - 2 * pts[i][1] + pts[i + 1][1]);
  return s / (pts.length - 2);
};

test('resample menghasilkan n titik berjarak sama dengan ujung tetap', () => {
  const r = resample([[0, 0], [10, 0], [100, 0]], 11);
  assert.equal(r.length, 11);
  assert.deepEqual(r[0], [0, 0]);
  assert.ok(Math.abs(r[10][0] - 100) < 1e-6);
  assert.ok(Math.abs(r[5][0] - 50) < 1e-6);
});

test('smooth meredam getaran tapi ujung goresan tetap', () => {
  const raw = resample(shaky(500, 12), SAMPLES);
  const sm = smooth(raw, 3);
  assert.ok(roughness(sm) < roughness(raw) * 0.5);
  assert.deepEqual(sm[0], raw[0]);
  assert.deepEqual(sm[sm.length - 1], raw[raw.length - 1]);
});

test('kekuatan 0 = tulisan mentah, kekuatan 1 = menempel ke rel', () => {
  const user = shaky(530, 10);
  const raw = magnetize(user, REF_H, 0);
  assert.ok(meanDistance(raw, resample(user)) < 1e-6);
  const full = magnetize(user, REF_H, 1);
  assert.ok(meanDistance(full, resample(REF_H)) < 1);
});

test('kekuatan sedang: getaran hilang, tapi posisi tulisan pengguna masih terlihat', () => {
  const user = shaky(560, 10); // 60 di bawah rel
  const mid = magnetize(user, REF_H, 0.35);
  const avgY = mid.reduce((s, p) => s + p[1], 0) / mid.length;
  assert.ok(avgY > 520 && avgY < 560, `rata-rata y ${avgY} harus di antara rel dan tulisan asli`);
  assert.ok(roughness(mid) < roughness(resample(user)) * 0.3);
});

test('titik di luar jangkauan magnet tidak ditarik — goresan salah tetap terlihat salah', () => {
  const far = line([200, 500 + CAPTURE_RADIUS * 3], [800, 500 + CAPTURE_RADIUS * 3]);
  const out = magnetize(far, REF_H, 1);
  assert.ok(meanDistance(out, resample(far)) < 1);
});

test('pencocokan: urutan benar, salah urutan, arah terbalik, dan goresan nyasar', () => {
  const refs = [REF_H, REF_V];
  assert.equal(matchStroke(shaky(505, 6), refs, 0).ref, 0);
  // Pengguna menulis yang vertikal duluan → tetap dikenali sebagai goresan ke-2 rujukan.
  const swapped = matchStroke(line([505, 210], [495, 790]), refs, 0);
  assert.equal(swapped.ref, 1);
  // Ditarik dari bawah ke atas.
  const rev = matchStroke(line([500, 800], [500, 200]), refs, 1);
  assert.equal(rev.ref, 1);
  assert.equal(rev.reversed, true);
  // Coretan jauh di pojok → tidak cocok.
  assert.equal(matchStroke(line([20, 20], [60, 40]), refs, 0).ref, -1);
});

test('matchAll tidak memakai satu rujukan dua kali', () => {
  const all = matchAll([shaky(500, 5), shaky(510, 5)], [REF_H, REF_V]);
  assert.equal(all[0].match.ref, 0);
  assert.notEqual(all[1].match.ref, 0);
});

test('medianToView membalik sumbu y data hanzi-writer', () => {
  assert.deepEqual(medianToView([[100, 900], [100, 0]]), [[100, 0], [100, 900]]);
});

test('toSmoothPath menghasilkan path SVG valid', () => {
  assert.match(toSmoothPath(REF_H), /^M200,500(Q[\d.,\s]+)+L800,500$/);
  assert.equal(toSmoothPath([]), '');
});
