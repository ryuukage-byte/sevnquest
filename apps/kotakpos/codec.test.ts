import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeLetter, encodeLetter, letterUrl, readHash, type Letter } from './codec.ts';

const sample: Letter = {
  to: '植村先生', from: 'Ryu', date: '2026-11-29',
  body: '植村先生、\n\nお久しぶりです！お元気ですか？\n'.repeat(60),
  paper: 'sakura', vertical: true,
};

test('surat bolak-balik utuh (Jepang, baris baru, emoji)', async () => {
  const l = { ...sample, body: sample.body + '😀' };
  assert.deepEqual(await decodeLetter(await encodeLetter(l)), l);
});

test('hasil encode aman untuk URL dan terkompres', async () => {
  const data = await encodeLetter(sample);
  assert.match(data, /^[A-Za-z0-9_-]+$/);
  assert.ok(data.length < sample.body.length * 3, 'harus lebih kecil dari UTF-8 mentah');
  assert.equal(readHash(letterUrl('https://x.test/a#old', data).slice('https://x.test/a'.length)), data);
});

test('data rusak ditolak, kertas tak dikenal jatuh ke klasik', async () => {
  assert.equal(await decodeLetter('bukan-surat'), null);
  assert.equal(await decodeLetter(''), null);
  const odd = await decodeLetter(await encodeLetter({ ...sample, paper: 'zzz' as never }));
  assert.equal(odd?.paper, 'classic');
});
