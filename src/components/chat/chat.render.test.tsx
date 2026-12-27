import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChatMessageItem } from './ChatMessageItem';
import type { ChatMessage } from '../../lib/groupChatCore';

const base: ChatMessage = { id: 1, name: 'Ana', body: '<b>hai</b>', createdAt: '', mine: false, isAdmin: false, authorId: null, reply: null, invite: null };
const render = (m: Partial<ChatMessage>, viewerIsAdmin = false) => renderToStaticMarkup(
  <ChatMessageItem message={{ ...base, ...m }} grouped={false} viewerIsAdmin={viewerIsAdmin} selected onSelect={() => {}} onAction={() => {}} onPlay={() => {}} />,
);

test('pesan orang lain: bisa dilaporkan & disembunyikan, tidak bisa dihapus; HTML tidak dijalankan', () => {
  const html = render({});
  assert.ok(html.includes('Laporkan') && html.includes('Sembunyikan') && !html.includes('Hapus') && !html.includes('Bisukan'));
  assert.ok(html.includes('&lt;b&gt;'));
});

test('pesan sendiri: bisa dihapus, tidak bisa dilaporkan', () => {
  const html = render({ mine: true });
  assert.ok(html.includes('Hapus') && !html.includes('Laporkan'));
});

test('admin: bisa menghapus dan membisukan', () => {
  const html = render({ authorId: 'u1' }, true);
  assert.ok(html.includes('Hapus') && html.includes('Bisukan 24 jam'));
});

test('kartu ajakan: tombol sesuai status dan keikutsertaan', () => {
  const inv = { kind: 'scrabble' as const, status: 'waiting' as const, code: 'ABC234', opponent: null, players: 0, gameId: null };
  assert.ok(render({ invite: inv }).includes('Gabung main'));
  assert.ok(render({ invite: { ...inv, kind: 'quiz', players: 3 } }).includes('3/8'));
  assert.ok(render({ mine: true, invite: { ...inv, gameId: 'g' } }).includes('Buka permainan'));
  const started = render({ invite: { ...inv, status: 'active', code: null, opponent: 'Budi' } });
  assert.ok(started.includes('lawan Budi') && !started.includes('Gabung main') && !started.includes('Lanjut main'));
  assert.ok(render({ invite: { ...inv, status: 'gone', code: null } }).includes('Ajakan dibatalkan'));
});
