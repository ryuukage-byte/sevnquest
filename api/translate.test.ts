import test from 'node:test';
import assert from 'node:assert/strict';
import { groupLines, parseGtx, translateLines } from './translate';

test('parseGtx: gabungkan potongan terjemahan', () => {
  const raw = [[['memanggil namamu\n', '君の名前を呼ぶ\n', null], ['malam ini', '今夜', null]], null, 'ja'];
  assert.equal(parseGtx(raw), 'memanggil namamu\nmalam ini');
  assert.equal(parseGtx(null), '');
});

test('groupLines: kelompok tidak melewati batas panjang', () => {
  assert.deepEqual(groupLines(['aaaa', 'bbbb', 'cccc'], 10), [[0, 1], [2]]);
  assert.deepEqual(groupLines([], 10), []);
});

test('translateLines: tolak masukan yang bukan daftar, baris non-Jepang tidak dikirim', async () => {
  await assert.rejects(() => translateLines('x'), /bad_request/);
  await assert.rejects(() => translateLines([]), /bad_request/);
  assert.deepEqual(await translateLines(['Hello', '   ', 'la la la']), [null, null, null]);
});
