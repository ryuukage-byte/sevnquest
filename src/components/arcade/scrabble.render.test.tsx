import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ScrabbleBoard } from './ScrabbleBoard';
import { ScrabbleGameScreen } from './ScrabbleGameScreen';
import { ScrabbleModal } from './ScrabbleModal';
import { emptyBoard, placeOn } from '../../engine/scrabble/board';
import type { ScrabbleView } from '../../lib/scrabble';

const noop = () => {};

function view(over: Partial<ScrabbleView> = {}): ScrabbleView {
  let board = emptyBoard();
  board = placeOn(board, 7, 6, 'さ');
  board = placeOn(board, 7, 7, 'く');
  return {
    id: 'g1', join_code: 'ABC234', p1: 'u1', p2: 'u2', p1_name: 'Ana', p2_name: 'Budi', status: 'active',
    board, score1: 8, score2: 0, turn: 1, move_no: 1, passes: 0, bag_count: 90, rack1_count: 7, rack2_count: 7,
    last_move: null, winner: null, end_reason: null, created_at: '', updated_at: '', seat: 1, my_rack: 'あいうえおかき',
    ...over,
  };
}

test('papan: 225 kotak, ubin terpasang dan ubin sementara tampil', () => {
  const html = renderToStaticMarkup(
    <ScrabbleBoard board={view().board} pending={[{ r: 7, c: 8, ch: 'ら' }]} onCell={noop} />
  );
  assert.equal((html.match(/<button/g) || []).length, 225);
  assert.ok(html.includes('さ') && html.includes('く') && html.includes('ら'));
  assert.ok(html.includes('aria-label="Papan Scrabble Kana"'));
});

test('layar permainan: giliranmu, rak, dan skor tampil', () => {
  const html = renderToStaticMarkup(<ScrabbleGameScreen initial={view()} onBack={noop} onClose={noop} />);
  assert.ok(html.includes('Giliranmu'));
  assert.ok(html.includes('Ana') && html.includes('Budi'));
  for (const ch of 'あいうえおかき') assert.ok(html.includes(ch));
  assert.ok(html.includes('Kirim kata') && html.includes('Menyerah'));
});

test('layar permainan: menunggu lawan menampilkan kode undangan', () => {
  const html = renderToStaticMarkup(
    <ScrabbleGameScreen initial={view({ status: 'waiting', p2: null, p2_name: null })} onBack={noop} onClose={noop} />
  );
  assert.ok(html.includes('ABC234'));
  assert.ok(html.includes('Batalkan undangan'));
});

test('layar permainan: hasil akhir', () => {
  const html = renderToStaticMarkup(
    <ScrabbleGameScreen initial={view({ status: 'finished', winner: 1, end_reason: 'resign' })} onBack={noop} onClose={noop} />
  );
  assert.ok(html.includes('Kamu menang'));
});

test('lobi: tampil spinner saat sesi dimuat', () => {
  const html = renderToStaticMarkup(<ScrabbleModal onClose={noop} />);
  assert.ok(html.includes('Memuat'));
  assert.ok(html.includes('かなスクラブル'));
});
