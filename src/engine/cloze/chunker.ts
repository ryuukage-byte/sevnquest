// ==============================================================================
// PEMOTONG KALIMAT (文節) UNTUK LATIHAN RUMPANG
// Memecah kalimat Jepang menjadi potongan "kata" yang enak diseret: kata isi + partikel/akhiran yang
// menempel (コーヒーを, 飲んでから, 行きます。). Gabungan semua potongan SELALU sama persis dengan kalimat asli.
// ==============================================================================

const KANA_ONLY = /^[぀-ゟ]+$/;
const HAS_WORD_CHAR = /[぀-ヿ一-龯Ａ-Ｚａ-ｚ０-９A-Za-z0-9]/;
const OPEN_BRACKET = /^[「『（(［\[【]+$/;
const CLOSE_BRACKET = /^[」』）)］\]】]+$/;
const PUNCT_ONLY = /^[、。，．,.！？!?…・：:；;]+$/;

/** Partikel yang menutup sebuah potongan (kata isi + partikel = satu potongan). */
const PARTICLES = new Set([
  'は', 'が', 'を', 'に', 'へ', 'で', 'と', 'も', 'の', 'や', 'か', 'ね', 'よ',
  'から', 'まで', 'より', 'など', 'ので', 'けど', 'だけ', 'しか', 'には', 'では', 'とは', 'からは',
]);
/** Partikel kedua yang boleh menempel pada partikel sebelumnya (には, での, からの, …). */
const STACKABLE = new Set(['は', 'も', 'に', 'で', 'の', 'を', 'が', 'へ', 'と', 'から', 'まで']);

/** Awalan sopan yang menempel ke kata berikutnya (お茶, ご飯). */
const HONORIFIC_PREFIX = /^[おご御]$/;

type Segmenter = { segment(input: string): Iterable<{ segment: string }> };

function tokenize(sentence: string): string[] {
  const Seg = (Intl as unknown as { Segmenter?: new (l: string, o: { granularity: string }) => Segmenter }).Segmenter;
  if (Seg) {
    try {
      return [...new Seg('ja', { granularity: 'word' }).segment(sentence)].map(s => s.segment);
    } catch { /* jatuh ke cadangan */ }
  }
  // Cadangan tanpa Intl.Segmenter: pecah per jenis huruf (kanji / hiragana / katakana / lain).
  return sentence.match(/[一-龯々]+|[぀-ゟ]+|[゠-ヿー]+|[A-Za-z0-9Ａ-Ｚａ-ｚ０-９]+|\s+|./gu) ?? [sentence];
}

export function chunkSentence(sentence: string): string[] {
  const tokens = tokenize(sentence).filter(t => t.length > 0);
  const chunks: string[] = [];
  let cur = '';
  let closed = true;       // potongan berjalan sudah ditutup partikel / tanda baca
  let lastWasParticle = false;

  const flush = () => { if (cur) chunks.push(cur); cur = ''; };

  for (const tok of tokens) {
    if (/^\s+$/.test(tok)) { cur += tok; continue; }

    if (OPEN_BRACKET.test(tok)) {
      if (cur && closed) flush();
      cur += tok; closed = false; lastWasParticle = false; continue;
    }
    if (CLOSE_BRACKET.test(tok)) { cur += tok; closed = true; lastWasParticle = false; continue; }
    if (PUNCT_ONLY.test(tok)) { cur += tok; closed = true; lastWasParticle = false; continue; }

    const kana = KANA_ONLY.test(tok);
    const isParticle = kana && PARTICLES.has(tok);

    if (isParticle) {
      if (!cur || (closed && !(lastWasParticle && STACKABLE.has(tok)))) {
        // partikel di awal potongan baru (jarang): mulai potongan sendiri
        if (cur) flush();
      }
      cur += tok; closed = true; lastWasParticle = true; continue;
    }

    // Token isi / akhiran
    const onlyOpenBracket = cur !== '' && [...cur].every(ch => OPEN_BRACKET.test(ch));
    const startsNew = !onlyOpenBracket && (closed || (!kana && HAS_WORD_CHAR.test(tok) && !HONORIFIC_PREFIX.test(cur)));
    if (startsNew) flush();
    cur += tok;
    closed = false;
    lastWasParticle = false;
  }
  flush();
  return chunks;
}

const BRACKET_PAIRS: [string, string][] = [['「', '」'], ['『', '』'], ['（', '）'], ['(', ')']];

/** Potongan layak jadi rumpang: bukan tanda baca saja, minimal 2 huruf, dan kurungnya tidak terpotong. */
export function isMeaningfulChunk(chunk: string): boolean {
  const core = chunk.replace(/[、。，．,.！？!?…・：:；;「」『』（）()［］\[\]【】\s]/g, '');
  if (core.length < 2) return false;
  return BRACKET_PAIRS.every(([o, c]) => chunk.split(o).length === chunk.split(c).length);
}

// ------------------------------------------------------------------------------ Kata (untuk bacaan)

export interface WordToken { text: string; start: number; end: number }

const HAS_KANJI_OR_KATAKANA = /[一-龯々゠-ヿ]/;
const DIGITS_ONLY = /^[0-9０-９]+$/;

/** Kata isi (berkanji / katakana, 2–6 huruf) yang layak dilubangi dalam bacaan, beserta posisinya. */
export function contentWords(text: string): WordToken[] {
  const out: WordToken[] = [];
  let pos = 0;
  for (const tok of tokenize(text)) {
    const start = pos;
    pos += tok.length;
    if (tok.length < 2 || tok.length > 6) continue;
    if (!HAS_KANJI_OR_KATAKANA.test(tok) || DIGITS_ONLY.test(tok)) continue;
    if (/[0-9０-９A-Za-zＡ-Ｚａ-ｚ]/.test(tok)) continue;
    if (/^[゠-ヿー]+$/.test(tok) && tok.length < 3) continue;
    out.push({ text: tok, start, end: pos });
  }
  return out;
}
