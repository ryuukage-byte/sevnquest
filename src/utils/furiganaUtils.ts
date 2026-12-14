// Furigana / Ruby Text Utilities
// Provides kanji detection, normalization, dictionary fallback, and kanji-reading alignment for inline ruby text rendering.

import furiganaDictRaw from '../data/furiganaDictionary.json';

export interface RubySegment {
  text: string;
  ruby?: string;
  isKanji: boolean;
}

interface FuriganaDict {
  /** Bacaan kun (batang okurigana) per kanji, dipakai bila kanji berdiri sendiri / diikuti okurigana. */
  kanji: Record<string, string>;
  words: Record<string, string>;
  /** Bacaan on per kanji, dipakai untuk kanji di dalam kata majemuk yang tidak ada di kamus (自動化 → か). */
  kanjiOn?: Record<string, string>;
  /** Bacaan kun berokurigana per kanji ("お.わる", "か.く"), untuk memilih batang yang cocok dengan okurigana. */
  kanjiKun?: Record<string, string[]>;
}

const furiganaDict: FuriganaDict = furiganaDictRaw as FuriganaDict;

/**
 * Check if a character is a CJK Unified Ideograph (kanji) or ideographic iteration mark.
 */
export function isKanji(char: string): boolean {
  if (!char) return false;
  const code = char.charCodeAt(0);
  return (
    (code >= 0x4E00 && code <= 0x9FFF) ||
    (code >= 0x3400 && code <= 0x4DBF) ||
    (code >= 0xF900 && code <= 0xFAFF) ||
    code === 0x3005 || // 々 (Ideographic Iteration Mark)
    code === 0x3006    // 〆 (Ideographic Closing Mark)
  );
}

/**
 * Check if a character is hiragana.
 */
function isHiragana(char: string): boolean {
  if (!char) return false;
  const code = char.charCodeAt(0);
  return code >= 0x3040 && code <= 0x309F;
}

/**
 * Check if a character is katakana.
 */
function isKatakana(char: string): boolean {
  if (!char) return false;
  const code = char.charCodeAt(0);
  return code >= 0x30A0 && code <= 0x30FF;
}

/**
 * Normalize punctuation, parentheses, and blank underscores to prevent desync between Japanese prompt and reading.
 */
export function normalizeJapanesePunctuation(str: string): string {
  if (!str) return '';
  return str
    .replace(/（[\s　]*）/g, '（　）')
    .replace(/\([\s　]*\)/g, '（　）')
    .replace(/[＿_]{2,}/g, '＿＿＿');
}

/**
 * Convert a single katakana character to hiragana.
 */
function katakanaToHiragana(char: string): string {
  if (!char) return '';
  const code = char.charCodeAt(0);
  if (code >= 0x30A1 && code <= 0x30F6) {
    return String.fromCharCode(code - 0x60);
  }
  return char;
}

/**
 * Compare two characters, treating katakana and hiragana equivalents as equal.
 */
function charsMatch(c1: string, c2: string): boolean {
  if (!c1 || !c2) return false;
  if (c1 === c2) return true;
  return katakanaToHiragana(c1) === katakanaToHiragana(c2);
}

/**
 * Check if haystack starts with needle at given position, kana-insensitive.
 */
function startsWithKana(haystack: string, needle: string, pos: number): boolean {
  if (pos + needle.length > haystack.length) return false;
  for (let i = 0; i < needle.length; i++) {
    if (!charsMatch(haystack[pos + i], needle[i])) return false;
  }
  return true;
}

/**
 * Merge adjacent non-kanji segments into single segments for clean DOM rendering.
 */
function mergeNonKanjiSegments(segments: RubySegment[]): RubySegment[] {
  const merged: RubySegment[] = [];

  for (const seg of segments) {
    if (!seg.isKanji && merged.length > 0 && !merged[merged.length - 1].isKanji) {
      merged[merged.length - 1].text += seg.text;
    } else {
      merged.push({ ...seg });
    }
  }

  return merged;
}

/**
 * Detect context-sensitive stem readings for inflected verbs and adjectives
 * when the inflected surface form (e.g. 食べました, 来ました, 行った) is not in the dictionary.
 */
function getInflectedKanjiReading(kanjiChar: string, followingText: string): string | null {
  if (!followingText) return null;

  // 1. 食べる (taberu) and its inflections (食べた, 食べて, 食べます, 食べない, 食べたい, etc.)
  if (kanjiChar === '食' && followingText.startsWith('べ')) {
    return 'た';
  }

  // 2. 来る (kuru / kuru-family verbs)
  if (kanjiChar === '来') {
    // 来ます, 来て, 来た, 来たい, 来たら
    if (/^[まてたい]/.test(followingText)) return 'き';
    // 来ない, 来られる, 来させる, 来よう, 来い
    if (/^[ならさよい]/.test(followingText)) return 'こ';
    // 来る, 来れば
    if (/^[るれ]/.test(followingText)) return 'く';
  }

  // 3. 飲む (nomu) -> 飲んだ, 飲んで, 飲みます, 飲まない
  if (kanjiChar === '飲' && /^[みんまめも]/.test(followingText)) return 'の';

  // 4. 行く (iku) vs 行う (okonau)
  if (kanjiChar === '行') {
    if (/^[きっかけこ]/.test(followingText)) return 'い';
    if (/^[いうわっえ]/.test(followingText)) return 'おこな';
  }

  // 5. 話す (hanasu) -> 話した, 話して, 話します
  if (kanjiChar === '話' && /^[しさせそ]/.test(followingText)) return 'はな';

  // 6. 待つ (matsu) -> 待った, 待って, 待ちます
  if (kanjiChar === '待' && /^[ちったてと]/.test(followingText)) return 'ま';

  // 7. 買う (kau) -> 買った, 買って, 買います
  if (kanjiChar === '買' && /^[いっわえお]/.test(followingText)) return 'か';

  // 8. 書く (kaku) -> 書いた, 書いて, 書きます
  if (kanjiChar === '書' && /^[きいかけこ]/.test(followingText)) return 'か';

  // 9. 読む (yomu) -> 読んだ, 読んで, 読みます
  if (kanjiChar === '読' && /^[みんまめも]/.test(followingText)) return 'よ';

  // 10. 泳ぐ (oyogu) -> 泳いだ, 泳いで, 泳ぎます
  if (kanjiChar === '泳' && /^[ぎいがげご]/.test(followingText)) return 'およ';

  // 11. 遊ぶ (asobu) -> 遊んだ, 遊んで, 遊びます
  if (kanjiChar === '遊' && /^[びんばべぼ]/.test(followingText)) return 'あそ';

  // 12. 死ぬ (shinu) -> 死んだ, 死んで, 死にます
  if (kanjiChar === '死' && /^[にんなねの]/.test(followingText)) return 'し';

  // 13. 作る (tsukuru) -> 作った, 作って, 作ります
  if (kanjiChar === '作' && /^[りっられろ]/.test(followingText)) return 'つく';

  // 14. 使う (tsukau) -> 使った, 使って, 使います
  if (kanjiChar === '使' && /^[いっわえお]/.test(followingText)) return 'つか';

  // 15. 見る (miru) / 見せる (miseru)
  if (kanjiChar === '見' && /^[まてたなよろらせ]/.test(followingText)) return 'み';

  // 16. 寝る (neru)
  if (kanjiChar === '寝' && /^[まてたなよろら]/.test(followingText)) return 'ね';

  // 17. 起きる (okiru)
  if (kanjiChar === '起' && followingText.startsWith('き')) return 'お';

  // 18. 教える (oshieru)
  if (kanjiChar === '教' && followingText.startsWith('え')) return 'おし';

  // 19. 答える (kotaeru)
  if (kanjiChar === '答' && followingText.startsWith('え')) return 'こた';

  // 20. 始める (hajimeru)
  if (kanjiChar === '始' && followingText.startsWith('め')) return 'はじ';

  // 21. 終わる (owaru)
  if (kanjiChar === '終' && /^[わっり]/.test(followingText)) return 'お';

  // 22. 忘れる (wasureru)
  if (kanjiChar === '忘' && followingText.startsWith('れ')) return 'わす';

  // 23. 疲れる (tsukareru)
  if (kanjiChar === '疲' && followingText.startsWith('れ')) return 'つか';

  // 24. 覚える (oboeru)
  if (kanjiChar === '覚' && followingText.startsWith('え')) return 'おぼ';

  // 25. 調べる (shiraberu)
  if (kanjiChar === '調' && followingText.startsWith('べ')) return 'しら';

  // 26. 考える (kangaeru)
  if (kanjiChar === '考' && followingText.startsWith('え')) return 'かんが';

  // 27. 立つ (tatsu)
  if (kanjiChar === '立' && /^[ちったて]/.test(followingText)) return 'た';

  // 28. 座る (suwaru)
  if (kanjiChar === '座' && /^[りっられ]/.test(followingText)) return 'すわ';

  // 29. 乗る (noru)
  if (kanjiChar === '乗' && /^[りっられ]/.test(followingText)) return 'の';

  // 30. 降りる (oriru) vs 降る (furu)
  if (kanjiChar === '降') {
    if (followingText.startsWith('り')) return 'お';
    if (/^[るっら]/.test(followingText)) return 'ふ';
  }

  // 31. 貸す (kasu)
  if (kanjiChar === '貸' && /^[しさせ]/.test(followingText)) return 'か';

  // 32. 借りる (kariru)
  if (kanjiChar === '借' && followingText.startsWith('り')) return 'か';

  // 33. 走る (hashiru)
  if (kanjiChar === '走' && /^[りっられ]/.test(followingText)) return 'はし';

  // 34. 帰る (kaeru)
  if (kanjiChar === '帰' && /^[りっられ]/.test(followingText)) return 'かえ';

  // 35. 入る (hairu) vs 入れる (ireru)
  if (kanjiChar === '入') {
    if (followingText.startsWith('れ')) return 'い';
    if (/^[りっられ]/.test(followingText)) return 'はい';
  }

  // 36. 出す (dasu) vs 出る (deru) vs 出かける (dekakeru)
  if (kanjiChar === '出') {
    if (followingText.startsWith('か')) return 'で';
    if (/^[しさせ]/.test(followingText)) return 'だ';
    if (/^[るてたなよ]/.test(followingText)) return 'で';
  }

  // 37. 切る (kiru)
  if (kanjiChar === '切' && /^[りっられ]/.test(followingText)) return 'き';

  // 38. 知る (shiru)
  if (kanjiChar === '知' && /^[りっられ]/.test(followingText)) return 'し';

  // 39. 洗う (arau)
  if (kanjiChar === '洗' && /^[いっわえ]/.test(followingText)) return 'あら';

  // 40. 開ける (akeru) vs 開く (aku / hiraku)
  if (kanjiChar === '開') {
    if (followingText.startsWith('け')) return 'あ';
    if (/^[きいかけ]/.test(followingText)) return 'あ';
  }

  // 41. 閉める (shimeru) / 閉まる (shimaru)
  if (kanjiChar === '閉') {
    if (/^[めま]/.test(followingText)) return 'し';
  }

  // 42. 消す (kesu) vs 消える (kieru)
  if (kanjiChar === '消') {
    if (/^[しさせ]/.test(followingText)) return 'け';
    if (followingText.startsWith('え')) return 'き';
  }

  // 43. 置く (oku)
  if (kanjiChar === '置' && /^[きいかけ]/.test(followingText)) return 'お';

  // 44. 落とす (otosu) vs 落ちる (ochiru)
  if (kanjiChar === '落' && /^[とち]/.test(followingText)) return 'お';

  // 45. 直す (naosu) / 直る (naoru)
  if (kanjiChar === '直' && /^[しりっ]/.test(followingText)) return 'なお';

  // 46. 呼ぶ (yobu)
  if (kanjiChar === '呼' && /^[びんばべぼ]/.test(followingText)) return 'よ';

  // 47. 頼む (tanomu)
  if (kanjiChar === '頼' && /^[みんまめも]/.test(followingText)) return 'たの';

  // 48. 運ぶ (hakobu)
  if (kanjiChar === '運' && /^[びんばべぼ]/.test(followingText)) return 'はこ';

  // 49. 急ぐ (isogu)
  if (kanjiChar === '急' && /^[ぎいがげご]/.test(followingText)) return 'いそ';

  // 50. 働く (hataraku)
  if (kanjiChar === '働' && /^[きいかけこ]/.test(followingText)) return 'はたら';

  return null;
}

/** Hiragana yang biasanya partikel, bukan okurigana (脳の, 書を). */
const PARTICLE_START = /^[のはがをでともへやになだ]/;

/** Huruf yang dapat menggantikan huruf terakhir bentuk kamus saat berkonjugasi. */
const CONJUGATION_ROW: Record<string, string> = {
  う: 'わいうえおっ', く: 'かきくけこい', ぐ: 'がぎぐげごい', す: 'さしすせそ', つ: 'たちつてとっ',
  ぬ: 'なにぬねのん', ぶ: 'ばびぶべぼん', む: 'まみむめもん', る: 'らりるれろっ', い: 'かくけさ',
};

/**
 * Batang kun yang okuriganya cocok dengan teks sesudah kanji: 上がる → あ (あ.がる, bukan あ.げる),
 * 生まれ → う, 書いて → か (godan: huruf terakhir okurigana berubah). null bila tidak ada yang cocok.
 */
function pickKunStem(kanjiChar: string, following: string): string | null {
  const entries = furiganaDict.kanjiKun?.[kanjiChar];
  if (!entries || !following || !isHiragana(following[0])) return null;
  let best: string | null = null;
  let bestScore = 0;
  for (const entry of entries) {
    const dot = entry.indexOf('.');
    const stem = entry.slice(0, dot);
    const okuri = entry.slice(dot + 1);
    let common = 0;
    while (common < okuri.length && common < following.length && okuri[common] === following[common]) common++;
    let score = common;
    // Konjugasi godan/adjektiva-i: semua okurigana cocok kecuali huruf terakhirnya, dan huruf penggantinya
    // sebaris dengan huruf kamus (書く → 書いて, 話す → 話して, 多い → 多く; 発つ tidak menjadi 発さ).
    const lastOkuri = okuri[okuri.length - 1];
    const conjugatesLast =
      common === okuri.length - 1 &&
      common < following.length &&
      (CONJUGATION_ROW[lastOkuri]?.includes(following[common]) ?? false);
    if (conjugatesLast && !(common === 0 && PARTICLE_START.test(following))) score = common + 0.5;
    if (score > bestScore) {
      bestScore = score;
      best = stem;
    }
  }
  return best;
}

/**
 * Kanji tunggal di posisi i berada di dalam kata majemuk yang tidak ada di kamus: bertetangga kanji lain
 * (tanpa okurigana, atau diikuti する/partikel). Di sana bacaan on jauh lebih mungkin daripada bacaan kun/kata
 * tunggal (自動化 → か, 占有率 → せん・ゆう・りつ).
 */
function isInsideCompound(text: string, i: number): boolean {
  const prev = i > 0 ? text[i - 1] : '';
  const next = text[i + 1] ?? '';
  return (
    (isKanji(prev) && prev !== '々' && (!isHiragana(next) || /^[さしすせ]/.test(next) || PARTICLE_START.test(next))) ||
    (isKanji(next) && next !== '々')
  );
}

/** Akhiran yang di ujung kata majemuk dibaca kun, bukan on (試験前 → まえ, 担当者様 → さま, 靴屋 → や). */
const COMPOUND_SUFFIX_READING: Record<string, string> = { 前: 'まえ', 様: 'さま', 屋: 'や', 達: 'たち', 先: 'さき', 君: 'くん' };

/**
 * Kanji yang juga kata tunggal tetapi di ujung kata majemuk menjadi akhiran berbacaan on
 * (指導者 → しゃ bukan もの, 完成度 → ど bukan たび, 想像力 → りょく bukan ちから). Kata tunggal lain
 * sesudah kata majemuk tetap dibaca sebagai kata sendiri (一日中雨が → あめ).
 */
const ON_SUFFIX_WORDS = new Set(Array.from('者力度性的化感費料率論員課店室券席欲類品用式製学史界法権層量額数金書部長会館場中内外後時上下間業国市分児名心形色所林生物鏡成風'));

/** Bacaan kanji tunggal di dalam kata majemuk yang tidak ada di kamus. */
function compoundReading(text: string, i: number): string | undefined {
  const char = text[i];
  const prev = i > 0 ? text[i - 1] : '';
  const next = text[i + 1] ?? '';
  // 何 + penggolong (何年, 何日, 何歳, 何回) → なん
  if (char === '何' && isKanji(next)) return 'なん';
  if (COMPOUND_SUFFIX_READING[char] && isKanji(prev) && !isKanji(next)) return COMPOUND_SUFFIX_READING[char];
  return furiganaDict.kanjiOn?.[char];
}

interface WordEntry {
  word: string;
  reading: string;
  /** Batang kata kerja/adjektiva-i (間違え dari 間違える, 手伝 dari 手伝う) untuk bentuk berkonjugasi. */
  stem: boolean;
}

const CONJUGABLE_ENDING = /[うくぐすつぬぶむるい]$/;
let wordIndex: Map<string, WordEntry[]> | null = null;

/**
 * Indeks kata kamus per huruf pertama (hanya kata yang berkanji; kata kana murni tidak diberi furigana).
 * Kata kerja/adjektiva-i juga didaftarkan sebagai batang, supaya 間違えて, 手伝って, 頑張って memakai bacaan
 * kamus kata utuhnya, bukan bacaan per kanji. Batang satu kanji (見, 来) tidak didaftarkan: bacaannya
 * bergantung pada konjugasi dan sudah ditangani getInflectedKanjiReading.
 */
function getWordIndex(): Map<string, WordEntry[]> {
  if (wordIndex) return wordIndex;
  const index = new Map<string, WordEntry[]>();
  const add = (e: WordEntry) => {
    const bucket = index.get(e.word[0]);
    if (bucket) bucket.push(e);
    else index.set(e.word[0], [e]);
  };
  const words = furiganaDict.words;
  for (const [word, reading] of Object.entries(words)) {
    if (!reading || !Array.from(word).some(c => isKanji(c))) continue;
    add({ word, reading, stem: false });
    const stem = word.slice(0, -1);
    const isSingleKanjiStem = stem.length === 1 && isKanji(stem);
    if (
      word.length >= 2 &&
      !isSingleKanjiStem &&
      CONJUGABLE_ENDING.test(word) &&
      reading.length >= 2 &&
      reading.endsWith(word.slice(-1)) &&
      Array.from(stem).some(c => isKanji(c)) &&
      !(stem in words)
    ) {
      add({ word: stem, reading: reading.slice(0, -1), stem: true });
    }
  }
  for (const bucket of index.values()) {
    bucket.sort((a, b) => b.word.length - a.word.length || Number(a.stem) - Number(b.stem));
  }
  wordIndex = index;
  return index;
}

/** Kata kamus terpanjang yang dimulai di posisi i (batang hanya bila diikuti hiragana/okurigana). */
function matchWordAt(text: string, i: number, excludeKanji?: Set<string>): WordEntry | null {
  const bucket = getWordIndex().get(text[i]);
  if (!bucket) return null;
  for (const e of bucket) {
    if (!text.startsWith(e.word, i)) continue;
    if (e.stem && !isHiragana(text[i + e.word.length] ?? '')) continue;
    if (excludeKanji && Array.from(e.word).some(c => excludeKanji.has(c))) continue;
    return e;
  }
  return null;
}

/**
 * Automatically annotate kanji words in Japanese text using the comprehensive built-in dictionary.
 * Used as an automatic fallback when no explicit reading string is provided for a question.
 */
const KANJI_NUMERAL = /[一二三四五六七八九十百千万〇]/;
const DIGIT = /[0-9０-９]/;
const DAY_READING: Record<number, string> = {
  2: 'ふつか', 3: 'みっか', 4: 'よっか', 5: 'いつか', 6: 'むいか', 7: 'なのか', 8: 'ようか', 9: 'ここのか',
  10: 'とおか', 14: 'じゅうよっか', 20: 'はつか', 24: 'にじゅうよっか',
};
/** Penggolong yang bunyinya berubah setelah angka (1・6・8・10 → p, 3 → b): [biasa, p, b]. */
const HANDAKU_COUNTER: Record<string, [string, string, string]> = {
  本: ['ほん', 'ぽん', 'ぼん'], 杯: ['はい', 'ぱい', 'ばい'], 匹: ['ひき', 'ぴき', 'びき'], 泊: ['はく', 'ぱく', 'ぱく'],
  分: ['ふん', 'ぷん', 'ぷん'], 百: ['ひゃく', 'ぴゃく', 'びゃく'],
};
const PLAIN_COUNTER: Record<string, string> = {
  年: 'ねん', 月: 'がつ', 日: 'にち', 人: 'にん', 時: 'じ', 回: 'かい', 歳: 'さい', 才: 'さい', 円: 'えん', 階: 'かい',
  個: 'こ', 枚: 'まい', 冊: 'さつ', 台: 'だい', 番: 'ばん', 号: 'ごう', 名: 'めい', 度: 'ど', 倍: 'ばい', 割: 'わり',
  件: 'けん', 点: 'てん', 位: 'い', 週: 'しゅう', 秒: 'びょう', 曲: 'きょく', 軒: 'けん', 足: 'そく', 万: 'まん',
  億: 'おく', 千: 'せん', 問: 'もん', 級: 'きゅう', 期: 'き', 席: 'せき', 部: 'ぶ', 列: 'れつ', 社: 'しゃ', 校: 'こう',
};

/**
 * Penggolong setelah angka Arab (3人, 5分, 10日, 2023年). Mengembalikan teks segmen + bacaannya; bacaan khusus
 * (1人 → ひとり, 3日 → みっか, 4月 → しがつ) menelan angkanya ke dalam ruby.
 */
function digitCounterReading(digits: string, counter: string): { withNumber: boolean; ruby: string } | null {
  const n = Number(digits.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)));
  if (!Number.isFinite(n)) return null;
  const last = n % 10;
  if (counter === '日' && DAY_READING[n]) return { withNumber: true, ruby: DAY_READING[n] };
  if (counter === '人' && (n === 1 || n === 2)) return { withNumber: true, ruby: n === 1 ? 'ひとり' : 'ふたり' };
  if (n === 4 && (counter === '人' || counter === '時' || counter === '年')) {
    return { withNumber: true, ruby: { 人: 'よにん', 時: 'よじ', 年: 'よねん' }[counter]! };
  }
  if (counter === '月' && (n === 4 || n === 7 || n === 9)) {
    return { withNumber: true, ruby: { 4: 'しがつ', 7: 'しちがつ', 9: 'くがつ' }[n]! };
  }
  if (counter === '時' && (n === 7 || n === 9)) return { withNumber: true, ruby: n === 7 ? 'しちじ' : 'くじ' };
  const handaku = HANDAKU_COUNTER[counter];
  if (handaku) {
    if (last === 3) return { withNumber: false, ruby: handaku[2] };
    if (last === 1 || last === 6 || last === 8 || last === 0) return { withNumber: false, ruby: handaku[1] };
    return { withNumber: false, ruby: handaku[0] };
  }
  if (counter === '階' && last === 3) return { withNumber: false, ruby: 'がい' };
  if ((counter === '軒' || counter === '足') && last === 3) return { withNumber: false, ruby: counter === '軒' ? 'げん' : 'ぞく' };
  const plain = PLAIN_COUNTER[counter];
  return plain ? { withNumber: false, ruby: plain } : null;
}

function autoAnnotateFurigana(text: string, excludeKanji?: Set<string>): RubySegment[] {
  if (!text) return [];

  const segments: RubySegment[] = [];
  let i = 0;


  while (i < text.length) {
    // 1. Suffix pattern 〜方 / ～方 / ~方 (way of doing, e.g. 〜方) is always 'かた'
    if (text.startsWith('〜方', i) || text.startsWith('～方', i) || text.startsWith('~方', i)) {
      segments.push({ text: text[i], isKanji: false });
      segments.push({ text: '方', ruby: 'かた', isKanji: true });
      i += 2;
      continue;
    }

    // 2. Verb stem + 方 (e.g. 使い方, 書き方, 作り方, やり方, 食べ方, 教え方, 行き方, 読み方) or suffix 〜方
    // When 方 is preceded by '〜'/'～'/'~' or hiragana other than 'の' (which is usually noun modifier の方 / hou),
    // it functions as the action-method nominalizer suffix 'かた' (kata).
    if (text[i] === '方') {
      const prev = i > 0 ? text[i - 1] : '';
      // 方法, 方向, 方針 (kata kamus yang dimulai dengan 方) bukan akhiran 〜方.
      const startsCompound = (matchWordAt(text, i, excludeKanji)?.word.length ?? 0) > 1;
      if (!startsCompound && (prev === '〜' || prev === '～' || prev === '~' || (isHiragana(prev) && prev !== 'の' && prev !== '之'))) {
        segments.push({ text: '方', ruby: 'かた', isKanji: true });
        i++;
        continue;
      }
    }

    // の間 sebagai kata benda "antara/selama" dibaca あいだ (二人の間, 夏休みの間), bukan ま/かん, juga bila
    // langsung disusul kata lain tanpa partikel seperti dalam lirik (二人の間通り過ぎた). 間に合う tetap ま;
    // kata kamus yang dimulai dengan 間 (間違い, 間もなく) didahulukan.
    if (
      text[i] === '間' &&
      !excludeKanji?.has('間') &&
      i > 0 &&
      text[i - 1] === 'の' &&
      !text.startsWith('間に合', i) &&
      (matchWordAt(text, i, excludeKanji)?.word.length ?? 0) < 2
    ) {
      segments.push({ text: '間', ruby: 'あいだ', isKanji: true });
      i++;
      continue;
    }

    // Penggolong setelah angka (3人, 5分, 三人, 十分前). Kata kamus yang dimulai di sini (時間, 年生) didahulukan.
    if (isKanji(text[i]) && !excludeKanji?.has(text[i]) && i > 0 && (matchWordAt(text, i, excludeKanji)?.word.length ?? 0) < 2) {
      const prev = text[i - 1];
      if (DIGIT.test(prev)) {
        let start = i;
        while (start > 0 && DIGIT.test(text[start - 1])) start--;
        const counter = digitCounterReading(text.slice(start, i), text[i]);
        if (counter) {
          const last = segments[segments.length - 1];
          const digits = text.slice(start, i);
          if (counter.withNumber && last && !last.isKanji && last.text.endsWith(digits)) {
            last.text = last.text.slice(0, -digits.length);
            if (!last.text) segments.pop();
            segments.push({ text: digits + text[i], ruby: counter.ruby, isKanji: true });
          } else {
            segments.push({ text: text[i], ruby: counter.ruby, isKanji: true });
          }
          i++;
          continue;
        }
      } else if (KANJI_NUMERAL.test(prev) && !KANJI_NUMERAL.test(text[i]) && PLAIN_COUNTER[text[i]]) {
        segments.push({ text: text[i], ruby: PLAIN_COUNTER[text[i]], isKanji: true });
        i++;
        continue;
      }
    }

    // Check if substring matches known compound word
    const entry = matchWordAt(text, i, excludeKanji);
    const wordMatch = entry?.word ?? null;

    if (entry && wordMatch) {
      let reading = entry.reading;
      const hasKanji = Array.from(wordMatch).some(c => isKanji(c));
      const hasNonKanji = Array.from(wordMatch).some(c => !isKanji(c));
      const readingHasKanji = reading ? Array.from(reading).some(c => isKanji(c)) : true;

      // If a single kanji matched as a word but is immediately followed by hiragana (okurigana),
      // prefer the verb/adjective stem kunyomi from kanji dictionary (e.g. 終わった -> お, 割った -> わ, 乾いた -> かわ)
      const nextChar = text[i + 1] ?? '';
      const prevChar = i > 0 ? text[i - 1] : '';
      const wordInCompound =
        (isKanji(nextChar) && nextChar !== '々') ||
        (isInsideCompound(text, i) && (ON_SUFFIX_WORDS.has(wordMatch) || COMPOUND_SUFFIX_READING[wordMatch] !== undefined)) ||
        (isKanji(prevChar) && prevChar !== '々' && !isHiragana(nextChar) && !PARTICLE_START.test(nextChar));
      const compoundOn = !entry.stem && wordMatch.length === 1 && wordInCompound ? compoundReading(text, i) : undefined;
      if (compoundOn) {
        segments.push({ text: wordMatch, ruby: compoundOn, isKanji: true });
      } else if (!entry.stem && wordMatch.length === 1 && i + 1 < text.length && isHiragana(text[i + 1])) {
        // Diikuti partikel (脳の, 心が): kata benda, pakai bacaan kamus kata. Selain itu okurigana.
        const following = text.slice(i + 1);
        const kun = getInflectedKanjiReading(wordMatch, following) ?? pickKunStem(wordMatch, following);
        reading = kun ?? entry.reading;
        segments.push({ text: wordMatch, ruby: reading, isKanji: true });
      } else if (hasKanji && hasNonKanji && !readingHasKanji) {
        // Word contains both kanji and okurigana (e.g. 飽きる, 食べる, 思い出す)
        // Align wordMatch against reading so only kanji characters receive ruby, leaving okurigana as plain text
        const subSegments = alignKanjiReadings(wordMatch, reading, excludeKanji);
        segments.push(...subSegments);
      } else if (hasKanji) {
        segments.push({ text: wordMatch, ruby: readingHasKanji ? undefined : reading, isKanji: true });
      } else {
        segments.push({ text: wordMatch, isKanji: false });
      }
      i += wordMatch.length;
      continue;
    }

    const char = text[i];
    if (isKanji(char)) {
      if (excludeKanji && excludeKanji.has(char)) {
        segments.push({ text: char, isKanji: false });
      } else {
        // 1. Check dynamic inflection rules for common verbs and adjectives
        const followingText = text.slice(i + 1);
        const inflectedReading = getInflectedKanjiReading(char, followingText) ?? pickKunStem(char, followingText);
        if (inflectedReading) {
          segments.push({ text: char, ruby: inflectedReading, isKanji: true });
        } else {
          // 2. Fallback to kanji dictionary. Di dalam kata majemuk yang tidak ada di kamus (kanji bertetangga
          // kanji, tanpa okurigana, atau 〜化する), bacaan on jauh lebih mungkin daripada batang kun (化 → か, bukan ば).
          const onReading = isInsideCompound(text, i) ? compoundReading(text, i) : undefined;
          const singleReading = onReading || furiganaDict.kanji[char];
          segments.push({ text: char, ruby: singleReading || undefined, isKanji: true });
        }
      }
      i++;
      continue;
    }

    // Collect continuous non-kanji text
    let nonKanji = '';
    while (i < text.length && !isKanji(text[i])) {
      if (text.startsWith('〜方', i) || text.startsWith('～方', i) || text.startsWith('~方', i)) break;
      if (matchWordAt(text, i, excludeKanji)) break;
      nonKanji += text[i];
      i++;
    }
    if (nonKanji) {
      segments.push({ text: nonKanji, isKanji: false });
    }
  }

  return mergeNonKanjiSegments(segments);
}

/**
 * Parse an annotated reading string where kanji is accompanied by inline reading or bracketed furigana
 * (e.g. "これはあくまでも仮かりの数字すうじであって" or "日本[にほん]に行[い]く")
 */
function parseAnnotatedReading(
  japanese: string,
  reading: string,
  excludeKanji?: Set<string>
): RubySegment[] {
  const segments: RubySegment[] = [];
  let jIdx = 0;
  let rIdx = 0;

  while (jIdx < japanese.length && rIdx < reading.length) {
    const jChar = japanese[jIdx];

    if (isKanji(jChar)) {
      if (excludeKanji && excludeKanji.has(jChar)) {
        segments.push({ text: jChar, isKanji: false });
        jIdx++;
        if (rIdx < reading.length && reading[rIdx] === jChar) rIdx++;
        continue;
      }

      let kanjiSeq = '';
      while (jIdx < japanese.length && isKanji(japanese[jIdx]) && !(excludeKanji && excludeKanji.has(japanese[jIdx]))) {
        kanjiSeq += japanese[jIdx];
        jIdx++;
      }

      if (reading.startsWith(kanjiSeq, rIdx)) {
        rIdx += kanjiSeq.length;
      }

      let ruby = '';
      if (reading[rIdx] === '[' || reading[rIdx] === '(' || reading[rIdx] === '（' || reading[rIdx] === '《') {
        const closeChar = reading[rIdx] === '[' ? ']' : reading[rIdx] === '(' ? ')' : reading[rIdx] === '（' ? '）' : '》';
        rIdx++;
        while (rIdx < reading.length && reading[rIdx] !== closeChar) {
          ruby += reading[rIdx];
          rIdx++;
        }
        if (rIdx < reading.length) rIdx++;
      } else {
        const nextJChar = jIdx < japanese.length ? japanese[jIdx] : null;
        if (nextJChar) {
          while (rIdx < reading.length && reading[rIdx] !== nextJChar && !isKanji(reading[rIdx])) {
            ruby += reading[rIdx];
            rIdx++;
          }
        } else {
          while (rIdx < reading.length && !isKanji(reading[rIdx])) {
            ruby += reading[rIdx];
            rIdx++;
          }
        }
      }

      const finalRuby = ruby || furiganaDict.words[kanjiSeq] || furiganaDict.kanji[kanjiSeq] || undefined;
      segments.push({ text: kanjiSeq, ruby: finalRuby, isKanji: true });
    } else {
      segments.push({ text: jChar, isKanji: false });
      jIdx++;
      if (rIdx < reading.length && reading[rIdx] === jChar) {
        rIdx++;
      }
    }
  }

  while (jIdx < japanese.length) {
    const jChar = japanese[jIdx];
    if (isKanji(jChar)) {
      const finalRuby = furiganaDict.kanji[jChar] || undefined;
      segments.push({ text: jChar, ruby: finalRuby, isKanji: true });
    } else {
      segments.push({ text: jChar, isKanji: false });
    }
    jIdx++;
  }

  return mergeNonKanjiSegments(segments);
}

/**
 * Align a Japanese text (with kanji) against its full-hiragana reading
 * to produce ruby segments with kanji → reading mappings.
 */
function alignKanjiReadings(
  origJapanese: string,
  origReading: string,
  excludeKanji?: Set<string>
): RubySegment[] {
  if (!origJapanese) {
    return [];
  }
  if (!origReading) {
    return autoAnnotateFurigana(origJapanese, excludeKanji);
  }

  const japanese = normalizeJapanesePunctuation(origJapanese);
  const reading = normalizeJapanesePunctuation(origReading).replace(/\s{2,}/g, ' / ');

  if (japanese === reading) {
    const hasKanji = Array.from(japanese).some(c => isKanji(c));
    if (hasKanji) {
      return autoAnnotateFurigana(origJapanese, excludeKanji);
    }
    return [{ text: origJapanese, isKanji: false }];
  }

  // If reading itself contains kanji, parse it as an annotated reading string (e.g. 漢字[かんじ] or 漢字かんじ)
  const readingHasKanji = Array.from(reading).some(c => isKanji(c));
  if (readingHasKanji) {
    const inlineSegments = parseAnnotatedReading(japanese, reading, excludeKanji);
    if (inlineSegments.some(s => s.isKanji && s.ruby)) {
      return inlineSegments;
    }
    return autoAnnotateFurigana(origJapanese, excludeKanji);
  }

  const segments: RubySegment[] = [];
  let jIdx = 0;
  let rIdx = 0;

  while (jIdx < japanese.length) {
    const jChar = japanese[jIdx];

    if (isKanji(jChar) && !(excludeKanji?.has(jChar))) {
      let kanjiSeq = '';
      while (jIdx < japanese.length && isKanji(japanese[jIdx]) && !(excludeKanji?.has(japanese[jIdx]))) {
        kanjiSeq += japanese[jIdx];
        jIdx++;
      }

      // Collect the following non-kanji anchor sequence in japanese
      let anchor = '';
      let lookAhead = jIdx;
      while (lookAhead < japanese.length && (!isKanji(japanese[lookAhead]) || excludeKanji?.has(japanese[lookAhead]))) {
        anchor += japanese[lookAhead];
        lookAhead++;
      }

      let readingEnd = rIdx;
      if (anchor.length > 0) {
        // In Japanese, each kanji has at least 1 mora (character) in reading
        const minLen = kanjiSeq.length;
        let found = -1;

        // Try matching anchor sequence with up to 4 characters prefix
        for (let aLen = Math.min(anchor.length, 4); aLen >= 1; aLen--) {
          const subAnchor = anchor.substring(0, aLen);
          for (let i = rIdx + minLen; i <= reading.length - aLen; i++) {
            if (startsWithKana(reading, subAnchor, i)) {
              found = i;
              break;
            }
          }
          if (found >= 0) break;
        }

        // Fallback: if minLen was too strict, try from rIdx + 1
        if (found < 0) {
          for (let aLen = Math.min(anchor.length, 4); aLen >= 1; aLen--) {
            const subAnchor = anchor.substring(0, aLen);
            for (let i = rIdx + 1; i <= reading.length - aLen; i++) {
              if (startsWithKana(reading, subAnchor, i)) {
                found = i;
                break;
              }
            }
            if (found >= 0) break;
          }
        }

        if (found >= 0) {
          readingEnd = found;
        } else {
          readingEnd = Math.min(rIdx + kanjiSeq.length * 3, reading.length);
        }
      } else {
        readingEnd = reading.length;
      }

      const rubyText = reading.substring(rIdx, readingEnd);
      // Fallback to dictionary if rubyText is empty
      const finalRuby = rubyText || furiganaDict.words[kanjiSeq] || furiganaDict.kanji[kanjiSeq] || undefined;
      segments.push({ text: kanjiSeq, ruby: finalRuby, isKanji: true });
      rIdx = readingEnd;
    } else if (isKanji(jChar) && excludeKanji?.has(jChar)) {
      let excludedSeq = '';
      while (jIdx < japanese.length && isKanji(japanese[jIdx]) && excludeKanji?.has(japanese[jIdx])) {
        excludedSeq += japanese[jIdx];
        jIdx++;
      }
      segments.push({ text: excludedSeq, isKanji: false });
    } else {
      segments.push({ text: jChar, isKanji: false });
      jIdx++;
      // Skip any extraneous whitespace in reading if jChar is not whitespace
      while (rIdx < reading.length && /[\s　]/.test(reading[rIdx]) && !/[\s　]/.test(jChar)) {
        rIdx++;
      }
      // Advance rIdx if reading matches jChar
      if (rIdx < reading.length && charsMatch(jChar, reading[rIdx])) {
        rIdx++;
      } else if (rIdx < reading.length && /[\s　]/.test(jChar) && /[\s　]/.test(reading[rIdx])) {
        rIdx++;
      }
    }
  }

  return mergeNonKanjiSegments(segments);
}

/**
 * Universal helper that returns ruby segments for any Japanese text,
 * whether an explicit reading string is provided or auto-annotated.
 */
/**
 * Bacaan kana tiap kata sebuah baris, dihitung dari anotasi seluruh baris agar kata yang dirender terpisah
 * (lirik karaoke per kata) tetap memakai konteks kalimatnya: 「の」「間」 → あいだ, bukan ま dari 間 berdiri sendiri.
 * undefined untuk kata tanpa kanji, atau bila segmen kanji melintasi batas kata (bacaannya tak bisa dipisah).
 */
export function lineWordReadings(words: string[]): (string | undefined)[] {
  const line = words.join('');
  const segs = autoAnnotateFurigana(line);
  const bounds: number[] = [];
  let acc = 0;
  for (const w of words) bounds.push((acc += w.length));
  const out: (string | undefined)[] = words.map(() => '');
  let pos = 0;
  let wi = 0;
  for (const seg of segs) {
    const start = pos;
    const end = pos + seg.text.length;
    pos = end;
    while (wi < words.length && bounds[wi] <= start) wi++;
    if (wi >= words.length) break;
    if (seg.isKanji) {
      if (end > bounds[wi] || !seg.ruby) {
        // Kata majemuk melintasi batas kata, atau tanpa bacaan: biarkan kata ini dianotasi sendiri.
        for (let k = wi; k < words.length && (k === wi || bounds[k - 1] < end); k++) out[k] = undefined;
        continue;
      }
      if (out[wi] !== undefined) out[wi] += seg.ruby;
      continue;
    }
    // Teks kana bisa melintasi beberapa kata: bagi per batas kata.
    let cur = start;
    while (cur < end && wi < words.length) {
      const stop = Math.min(end, bounds[wi]);
      if (out[wi] !== undefined) out[wi] += line.slice(cur, stop);
      cur = stop;
      if (cur >= bounds[wi]) wi++;
    }
  }
  return out.map((r, i) => (r && r !== words[i] && Array.from(words[i]).some(c => isKanji(c)) ? r : undefined));
}

export function getFuriganaSegments(
  japanese: string,
  reading?: string,
  excludeKanji?: Set<string>
): RubySegment[] {
  if (!japanese) return [];
  if (reading && reading.trim() && reading.trim() !== japanese.trim()) {
    return alignKanjiReadings(japanese, reading, excludeKanji);
  }
  return autoAnnotateFurigana(japanese, excludeKanji);
}

const BLANK_PATTERN = /[（(][\s　]*[）)]|＿{2,}|_{2,}/;

/**
 * Bacaan jawaban kanji di dalam kalimatnya, untuk soal isian (語形成 問題3): 「日本を代表する（　）選手」 + 名
 * → めい (dari 名選手), bukan な (bacaan 名 berdiri sendiri). Kosong lumpang diisi jawaban, kalimatnya
 * dianotasi, lalu bacaan bagian jawabannya diambil. undefined bila tidak ada kosong atau bacaannya tak bisa dipisah.
 */
export function readingInFilledBlank(prompt: string, answer: string): string | undefined {
  if (!prompt || !answer || !Array.from(answer).every(c => isKanji(c))) return undefined;
  const blank = BLANK_PATTERN.exec(prompt);
  if (!blank) return undefined;
  const filled = prompt.slice(0, blank.index) + answer + prompt.slice(blank.index + blank[0].length);
  const start = blank.index;
  const end = start + answer.length;

  const kanaOf = (text: string): string | undefined => {
    const word = furiganaDict.words[text];
    if (word) return word;
    const segs = autoAnnotateFurigana(text);
    if (segs.some(s => s.isKanji && !s.ruby)) return undefined;
    return segs.map(s => (s.isKanji ? s.ruby : s.text)).join('');
  };

  let pos = 0;
  let reading = '';
  for (const seg of getFuriganaSegments(filled)) {
    const segStart = pos;
    const segEnd = pos + seg.text.length;
    pos = segEnd;
    if (segEnd <= start || segStart >= end) continue;
    if (!seg.isKanji || !seg.ruby) return undefined;
    if (segStart >= start && segEnd <= end) {
      reading += seg.ruby;
      continue;
    }
    // Segmen kata majemuk yang memuat jawaban + tetangganya (名選手): kurangi bacaan bagian tetangganya.
    const before = seg.text.slice(0, Math.max(0, start - segStart));
    const after = seg.text.slice(seg.text.length - Math.max(0, segEnd - end));
    const beforeKana = before ? kanaOf(before) : '';
    const afterKana = after ? kanaOf(after) : '';
    if (beforeKana === undefined || afterKana === undefined) return undefined;
    if (!seg.ruby.startsWith(beforeKana) || !seg.ruby.endsWith(afterKana)) return undefined;
    const middle = seg.ruby.slice(beforeKana.length, seg.ruby.length - afterKana.length);
    if (!middle) return undefined;
    reading += middle;
  }
  return reading || undefined;
}
