import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanTitle, parseLrc, score } from './lyrics';

test('parseLrc: waktu, metadata dibuang, baris kosong menutup baris sebelumnya', () => {
  const lines = parseLrc(['[ar:YOASOBI]', '[00:12.50]沈むように溶けてゆくように', '[00:17.2]', '[00:20.345]二人だけの空が広がる夜に'].join('\n'));
  assert.deepEqual(lines, [
    { startMs: 12500, endMs: 17200, text: '沈むように溶けてゆくように' },
    { startMs: 20345, endMs: 24345, text: '二人だけの空が広がる夜に' },
  ]);
});

test('parseLrc: satu baris dengan beberapa waktu (reff diulang) diurutkan', () => {
  const lines = parseLrc('[01:00.00][00:30.00]君の名前を\n[00:40.00]呼ぶ');
  assert.deepEqual(lines.map(l => [l.startMs, l.text]), [[30000, '君の名前を'], [40000, '呼ぶ'], [60000, '君の名前を']]);
  assert.equal(lines[0].endMs, 40000);
});

test('parseLrc: tag waktu per kata (enhanced LRC) tidak ikut teks', () => {
  assert.equal(parseLrc('[00:01.00]<00:01.00>夜に<00:01.50>駆ける')[0].text, '夜に駆ける');
});

test('cleanTitle: buang penanda MV dan ambil judul dalam kurung Jepang', () => {
  assert.equal(cleanTitle('YOASOBI「夜に駆ける」 Official Music Video'), 'YOASOBI 夜に駆ける');
  assert.equal(cleanTitle('【MV】Lemon / 米津玄師'), 'Lemon 米津玄師');
  assert.equal(cleanTitle('マリーゴールド', 'あいみょん - Topic'), 'マリーゴールド あいみょん');
  assert.equal(cleanTitle('Pretender [Official Video]', 'Official髭男dism'), 'Pretender 髭男dism');
});

test('score: versi asli berbahasa Jepang menang atas versi instrumental', () => {
  const q = 'YOASOBI 夜に駆ける';
  const ja = '[00:01.00]沈むように';
  assert.ok(score({ trackName: '夜に駆ける', syncedLyrics: ja }, q) > score({ trackName: '夜に駆ける(inst)', syncedLyrics: ja }, q));
  assert.ok(score({ trackName: 'Racing Into The Night', syncedLyrics: '[00:01.00]Like sinking' }, q) < score({ trackName: 'x', syncedLyrics: ja }, q));
  assert.equal(score({ trackName: 'a', syncedLyrics: null }, q), 0);
});

test('cleanTitle: nama artis dari channel tidak digandakan', () => {
  assert.equal(cleanTitle('米津玄師 MV「Lemon」', 'Kenshi Yonezu 米津玄師'), '米津玄師 Lemon');
});
