import test from 'node:test';
import assert from 'node:assert/strict';
import { chatErrorText, dayLabel, mergeLatest, parseChatPage, prependOlder, type ChatMessage } from './groupChatCore';

const msg = (id: number): ChatMessage => ({ id, name: 'A', body: String(id), createdAt: '', mine: false, isAdmin: false, authorId: null, reply: null, invite: null });
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => msg(a + i));
const ids = (f: { messages: ChatMessage[] }) => f.messages.map(m => m.id);

test('mergeLatest: pesan lama dipertahankan, pesan terhapus hilang, hasMore mengikuti halaman tertua', () => {
  const out = mergeLatest({ messages: range(1, 6), hasMore: false }, { messages: [msg(4), msg(6), msg(7)], hasMore: true });
  assert.deepEqual(ids(out), [1, 2, 3, 4, 6, 7]);
  assert.equal(out.hasMore, false);
});

test('mergeLatest: tertinggal lebih dari satu halaman tidak menyisakan celah', () => {
  const out = mergeLatest({ messages: range(1, 5), hasMore: false }, { messages: range(20, 25), hasMore: true });
  assert.deepEqual(ids(out), [20, 21, 22, 23, 24, 25]);
  assert.equal(out.hasMore, true);
});

test('mergeLatest: tanpa halaman lebih lama, server adalah daftar lengkap', () => {
  assert.deepEqual(ids(mergeLatest({ messages: range(1, 3), hasMore: false }, { messages: [msg(3)], hasMore: false })), [3]);
  assert.deepEqual(ids(mergeLatest({ messages: range(1, 3), hasMore: false }, { messages: [], hasMore: false })), []);
});

test('prependOlder tidak menggandakan pesan', () => {
  assert.deepEqual(ids(prependOlder({ messages: range(4, 5), hasMore: true }, { messages: range(2, 4), hasMore: false })), [2, 3, 4, 5]);
});

test('parseChatPage tahan data rusak', () => {
  assert.deepEqual(parseChatPage(null).messages, []);
  const p = parseChatPage({ messages: [{ id: 1, body: 'x', name: 'B', reply: null }, { id: 'z' }, null], has_more: true });
  assert.equal(p.messages.length, 1);
  assert.equal(p.messages[0].reply, null);
  assert.equal(p.hasMore, true);
});

test('parseChatPage: ajakan game', () => {
  const parse = (invite: unknown) => parseChatPage({ messages: [{ id: 1, body: 'x', invite }] }).messages[0].invite;
  assert.deepEqual(parse({ kind: 'scrabble', status: 'waiting', code: 'ABC234', opponent: null, game_id: null }),
    { kind: 'scrabble', status: 'waiting', code: 'ABC234', opponent: null, players: 0, gameId: null });
  assert.equal(parse({ kind: 'scrabble', status: 'aneh' })?.status, 'gone');
  assert.equal(parse({ kind: 'quiz', status: 'waiting', players: 3 })?.players, 3);
  assert.equal(parse({ kind: 'lain' }), null);
  assert.equal(parse(null), null);
});

test('chatErrorText menerjemahkan kode server', () => {
  assert.match(chatErrorText({ message: 'premium_required' }), /Premium/);
  assert.match(chatErrorText({ message: 'chat:too_fast' }), /cepat/);
  assert.match(chatErrorText({ code: 'PGRST202', message: 'Could not find the function' }), /belum aktif/);
});

test('dayLabel: hari ini dan kemarin', () => {
  const now = new Date(2026, 11, 27, 12);
  assert.equal(dayLabel(new Date(2026, 11, 27, 1).toISOString(), now), 'Hari ini');
  assert.equal(dayLabel(new Date(2026, 11, 26, 23).toISOString(), now), 'Kemarin');
});
