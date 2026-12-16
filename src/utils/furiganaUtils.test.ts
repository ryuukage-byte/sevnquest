// Furigana otomatis (kamus + aturan): kasus yang pernah salah dibaca di Bank Soal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { getFuriganaSegments, lineWordReadings, readingInFilledBlank } from './furiganaUtils';
import { answerRuby, getQuestionLibrary } from '../data/questionLibrary';

/** 漢字[かな] untuk kanji, teks biasa untuk sisanya. */
const ruby = (text: string) =>
  getFuriganaSegments(text)
    .map(s => (s.isKanji && s.ruby ? `${s.text}[${s.ruby}]` : s.text))
    .join('');

test('kata kamus yang dulu salah memakai bacaan yang benar', () => {
  assert.equal(ruby('途中で'), '途中[とちゅう]で');
  assert.equal(ruby('上手に'), '上手[じょうず]に');
  assert.equal(ruby('一人で'), '一人[ひとり]で');
  assert.equal(ruby('甘いケーキ'), '甘[あま]いケーキ');
});

test('nama orang dan kata majemuk tidak dibaca per kanji', () => {
  assert.equal(ruby('中村選手'), '中村[なかむら]選手[せんしゅ]');
  assert.equal(ruby('山田さん'), '山田[やまだ]さん');
  assert.equal(ruby('その方法'), 'その方法[ほうほう]');
});

test('kata kerja berkonjugasi memakai bacaan kata utuhnya', () => {
  assert.equal(ruby('値段を間違えて'), '値段[ねだん]を間違[まちが]えて');
  assert.equal(ruby('手伝ってくれた'), '手伝[てつだ]ってくれた');
  assert.equal(ruby('頑張って'), '頑張[がんば]って');
  assert.equal(ruby('授業が終わった'), '授業[じゅぎょう]が終[お]わった');
  assert.equal(ruby('毎日話して'), '毎日[まいにち]話[はな]して');
  assert.equal(ruby('生まれた'), '生[う]まれた');
});

test('kanji di dalam kata majemuk yang tidak ada di kamus memakai bacaan on', () => {
  assert.equal(ruby('効率化に'), '効率[こうりつ]化[か]に');
  assert.equal(ruby('誘発させる'), '誘[ゆう]発[はつ]させる');
  assert.equal(ruby('指導者が'), '指導[しどう]者[しゃ]が');
  assert.equal(ruby('試験前は'), '試験[しけん]前[まえ]は');
  assert.equal(ruby('一日中雨が'), '一日中[いちにちじゅう]雨[あめ]が');
  assert.equal(ruby('脳の'), '脳[のう]の');
  assert.equal(ruby('上の階'), '上[うえ]の階[かい]');
});

test('angka + penggolong', () => {
  assert.equal(ruby('3人で'), '3人[にん]で');
  assert.equal(ruby('1人で'), '1人[ひとり]で');
  assert.equal(ruby('3日前'), '3日[みっか]前[まえ]');
  assert.equal(ruby('4月'), '4月[しがつ]');
  assert.equal(ruby('10分'), '10分[ぷん]');
  assert.equal(ruby('5分'), '5分[ふん]');
  assert.equal(ruby('三人'), '三人[さんにん]');
});

test('bacaan jawaban soal isian (語形成) diambil dari kalimatnya', () => {
  assert.equal(readingInFilledBlank('中村選手は日本を代表する（　　）選手だ。', '名'), 'めい');
  assert.equal(readingInFilledBlank('今日は月が地球に（　　）接近する日なので', '最'), 'さい');
  assert.equal(readingInFilledBlank('壁（　）のソファーに座る。', '際'), 'ぎわ');
  assert.equal(readingInFilledBlank('kosong tidak ada', '名'), undefined);

  const q = getQuestionLibrary().find(x => x.id === 'to_n2_2024_12_mg_n2_2024_12_mg_soal-11');
  assert.ok(q, 'soal 名選手 ada di Bank Soal');
  assert.deepEqual(answerRuby(q!), [{ text: '名', reading: 'めい' }]);
});

test('の間 dibaca あいだ, bukan ま/かん (lirik 二人の間通り過ぎた風は)', () => {
  const rubyOf = (text: string) => getFuriganaSegments(text).find(s => s.text === '間')?.ruby;
  assert.equal(rubyOf('二人の間通り過ぎた風は'), 'あいだ');
  assert.equal(rubyOf('夏休みの間に'), 'あいだ');
  assert.equal(rubyOf('間に合う'), 'ま');
  assert.ok(getFuriganaSegments('の間違い').some(s => s.text === '間違'));
});

test('lineWordReadings: kata karaoke yang dirender terpisah memakai konteks barisnya', () => {
  assert.deepEqual(lineWordReadings(['二人', 'の', '間', '通り', '過ぎた', '風', 'は']), [
    'ふたり', undefined, 'あいだ', 'とおり', 'すぎた', 'かぜ', undefined,
  ]);
  // Kata majemuk terbelah batas kata: bacaan dilepas, kata dianotasi sendiri.
  assert.deepEqual(lineWordReadings(['二', '人の']), [undefined, undefined]);
});
