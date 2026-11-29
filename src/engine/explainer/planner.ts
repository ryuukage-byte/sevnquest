// ==============================================================================
// SEVNEXPLAINER — PERENCANA PENJELASAN TATA BAHASA JEPANG (aturan lokal)
// Mengubah satu kalimat Jepang menjadi dokumen DSL. Analisis linguistik memakai
// analyzer yang sudah ada (database kotoba + aturan partikel) dan tabel aturan yang
// ditulis tangan di sini; BUKAN tebakan model. Keluaran selalu lewat `assertExplanation`.
//
// Batasan jujur: pemindai berbasis kamus lokal. Kata di luar database ditandai
// "belum dikenal" di anotasi, bukan dikarang artinya. Perencana AI (Gemini/Claude) bisa
// menggantikan modul ini nanti selama keluarannya lolos `parseExplanation`.
// ==============================================================================

import { analyzeText, FORM_LABEL, PARTICLE_FN, splitSentences, type SentenceAnalysis, type WordHit } from '../textStudy/textAnalyzer';
import { assertExplanation, FPS, type Explanation, type ExplainerAction, type ExplainerObject, type ExplainerScene } from './dsl';
import { estimateTextWidth } from './evaluator';

// ------------------------------------------------------------------ konstanta tampilan

const STAGE_W = 1920;
const STAGE_H = 1080;
const ROW_Y = 400;
const CARD_Y = 600;
const C_TEXT = '#f3ead7';
const C_DIM = '#8a8573';
const C_GOLD = '#e0b050';
const C_TEAL = '#6cc3b0';
const C_ROSE = '#e08a8a';
export const MAX_SENTENCE_CHARS = 40;

const L_BASE = 'base', L_HL = 'hl', L_CONN = 'conn', L_ANN = 'ann', L_EXPL = 'expl', L_CUR = 'cursor', L_SUB = 'subtitle';
const LAYERS: ExplainerScene['layers'] = [
  { id: L_HL, type: 'highlight', zIndex: 10, visible: true, opacity: 1, interactive: false },
  { id: L_BASE, type: 'base', zIndex: 20, visible: true, opacity: 1, interactive: true },
  { id: L_CONN, type: 'connector', zIndex: 25, visible: true, opacity: 1, interactive: false },
  { id: L_EXPL, type: 'explanation', zIndex: 28, visible: true, opacity: 1, interactive: true },
  { id: L_ANN, type: 'annotation', zIndex: 30, visible: true, opacity: 1, interactive: false },
  { id: L_CUR, type: 'cursor', zIndex: 40, visible: true, opacity: 1, interactive: false },
  { id: L_SUB, type: 'subtitle', zIndex: 50, visible: true, opacity: 1, interactive: false },
];

// ------------------------------------------------------------------ pengetahuan linguistik (tabel tulis tangan)

/** Peran kata benda menurut partikel yang mengikutinya. */
const ROLE_BY_PARTICLE: Record<string, string> = {
  は: 'topik kalimat', が: 'subjek', を: 'objek langsung', に: 'sasaran / waktu / tempat keberadaan', で: 'tempat aksi / alat',
  へ: 'tujuan (arah)', と: 'teman beraksi / kutipan', も: 'hal yang "juga"', の: 'pemilik / penjelas', から: 'titik awal / alasan',
  まで: 'batas akhir', より: 'pembanding', や: 'daftar tidak lengkap',
};

const TIME_WORDS = new Set([
  '昨日', '今日', '明日', '毎日', '今朝', '今晩', '今夜', '昨夜', '毎朝', '毎晩', '毎週', '毎月', '毎年', '先週', '今週', '来週',
  '先月', '今月', '来月', '去年', '今年', '来年', '今', 'さっき', 'あした', 'きのう', 'きょう', 'おととい', 'あさって', '朝', '夜', '昼',
]);

/** Akhiran predikat -> label bentuk. Urutan penting: yang terpanjang lebih dulu. */
const PREDICATE_ENDINGS: [string, string][] = [
  // Pola bertingkat didahulukan: akhiran umum (ません, ます) akan salah melabelinya.
  ['なければなりません', 'pola kewajiban sopan (〜なければなりません: "harus")'],
  ['なければいけません', 'pola kewajiban sopan (〜なければいけません: "harus")'],
  ['てはいけません', 'pola larangan sopan (〜てはいけません: "tidak boleh")'],
  ['てもいいです', 'pola izin (〜てもいいです: "boleh")'],
  ['ないでください', 'permintaan negatif sopan (〜ないでください: "tolong jangan")'],
  ['てください', 'permintaan sopan (〜てください: "tolong")'],
  ['ませんでした', 'bentuk sopan negatif lampau (〜ませんでした)'],
  ['ではありませんでした', 'bentuk sopan negatif lampau (〜ではありませんでした)'],
  ['ではありません', 'bentuk sopan negatif (〜ではありません)'],
  ['ていました', 'bentuk sopan lampau berlangsung (〜ていました)'],
  ['ています', 'bentuk sopan berlangsung / keadaan (〜ています)'],
  ['ましょう', 'bentuk sopan ajakan (〜ましょう)'],
  ['ました', 'bentuk sopan lampau (〜ました)'],
  ['ません', 'bentuk sopan negatif (〜ません)'],
  ['でした', 'bentuk sopan lampau (〜でした)'],
  ['です', 'bentuk sopan (〜です)'],
  ['ます', 'bentuk sopan (〜ます)'],
  ['なかった', 'bentuk biasa negatif lampau (〜なかった)'],
  ['ない', 'bentuk biasa negatif (〜ない)'],
  ['たい', 'bentuk keinginan (〜たい)'],
  ['た', 'bentuk biasa lampau (〜た)'],
  ['だ', 'bentuk biasa (〜だ)'],
];

/** Penjelasan inti per partikel dengan contoh kalimat natural (Jepang, bacaan, Indonesia). */
const PARTICLE_EXAMPLES: Record<string, [jp: string, id: string][]> = {
  は: [['私は学生です。', 'Saya (adalah) mahasiswa.'], ['これは本です。', 'Ini (adalah) buku.']],
  が: [['猫が好きです。', 'Saya suka kucing.'], ['雨が降っています。', 'Hujan sedang turun.']],
  を: [['水を飲みます。', 'Saya minum air.'], ['本を読みます。', 'Saya membaca buku.']],
  に: [['七時に起きます。', 'Saya bangun jam tujuh.'], ['友達に会います。', 'Saya bertemu teman.']],
  で: [['図書館で勉強します。', 'Saya belajar di perpustakaan.'], ['バスで行きます。', 'Saya pergi naik bus.']],
  へ: [['学校へ行きます。', 'Saya pergi ke sekolah.'], ['日本へ来ました。', 'Saya datang ke Jepang.']],
  も: [['私も行きます。', 'Saya juga pergi.'], ['これも本です。', 'Ini juga buku.']],
  の: [['私の本です。', 'Ini buku saya.'], ['日本語の先生です。', 'Dia guru bahasa Jepang.']],
  と: [['友達と食べます。', 'Saya makan bersama teman.']],
  から: [['九時から始まります。', 'Mulai dari jam sembilan.']],
  まで: [['五時まで働きます。', 'Saya bekerja sampai jam lima.']],
};

/** Pasangan partikel yang sering membingungkan: kunci diurutkan "a|b". */
const PARTICLE_COMPARE: Record<string, { a: string; b: string; ruleA: string; ruleB: string; exA: [string, string]; exB: [string, string]; summary: string }> = {
  'は|が': {
    a: 'は', b: 'が',
    ruleA: 'は menandai TOPIK: hal yang sedang dibicarakan atau sudah diketahui. Yang penting adalah apa yang dikatakan tentang topik itu.',
    ruleB: 'が menandai SUBJEK: pelaku/hal yang baru muncul atau menjawab "siapa/apa". Fokusnya ada pada subjek itu sendiri.',
    exA: ['私は学生です。', 'Saya (kalau bicara soal saya) adalah mahasiswa.'],
    exB: ['誰が来ましたか。', 'Siapa yang datang?'],
    summary: 'Pakai は untuk membahas sesuatu yang sudah jelas; pakai が untuk memperkenalkan subjek baru atau menjawab "siapa/apa".',
  },
  'で|に': {
    a: 'に', b: 'で',
    ruleA: 'に menunjuk tujuan/sasaran, waktu, atau tempat KEBERADAAN (ある・いる).',
    ruleB: 'で menunjuk tempat BERLANGSUNGNYA aksi, atau alat/cara.',
    exA: ['図書館に本があります。', 'Ada buku di perpustakaan.'],
    exB: ['図書館で本を読みます。', 'Saya membaca buku di perpustakaan.'],
    summary: 'Ada/tinggal/tiba di suatu tempat = に. Melakukan aksi di suatu tempat = で.',
  },
  'に|へ': {
    a: 'へ', b: 'に',
    ruleA: 'へ menekankan ARAH gerakan ("menuju ke").',
    ruleB: 'に menunjuk titik tujuan; juga dipakai untuk waktu dan penerima, yang tidak bisa memakai へ.',
    exA: ['学校へ行きます。', 'Saya pergi ke (arah) sekolah.'],
    exB: ['七時に起きます。', 'Saya bangun jam tujuh.'],
    summary: 'Untuk tujuan gerakan, へ dan に hampir sama. Untuk waktu dan penerima, hanya に.',
  },
};

// ------------------------------------------------------------------ token

interface Tok {
  text: string;
  kind: 'word' | 'particle' | 'pred' | 'punct' | 'other';
  reading?: string;
  meaning?: string;
  jlpt?: string;
  role?: string;
  /** Bentuk kamus + bentuk konjugasi, untuk predikat. */
  dict?: string;
  form?: string;
  example?: string;
  unknown?: boolean;
}

const HAS_KANJI = /[一-龯㐀-䶿々]/;

function formLabelFor(pred: string, hit: WordHit | undefined): string {
  for (const [end, label] of PREDICATE_ENDINGS) if (pred.endsWith(end)) return label;
  if (hit?.form && FORM_LABEL[hit.form]) return FORM_LABEL[hit.form];
  return 'bentuk kamus (bentuk biasa)';
}

function tokenize(a: SentenceAnalysis): Tok[] {
  let s = a.text.trim();
  let tail = '';
  while (s && /[。！？!?．.]$/.test(s)) { tail = s.slice(-1) + tail; s = s.slice(0, -1); }

  // predikat = chunk terakhir tanpa partikel
  const last = a.chunks[a.chunks.length - 1];
  let predStart = s.length;
  if (last && !last.particle && s.endsWith(last.text)) predStart = s.length - last.text.length;

  const particles = a.particles.filter(p => p.end <= predStart);
  const words = a.words.filter(w => w.end <= predStart);
  const toks: Tok[] = [];

  let pos = 0;
  let otherBuf = '';
  const flushOther = () => { if (otherBuf) { toks.push({ text: otherBuf, kind: 'other', unknown: HAS_KANJI.test(otherBuf) }); otherBuf = ''; } };
  while (pos < predStart) {
    const p = particles.find(x => x.start === pos);
    if (p) { flushOther(); toks.push({ text: s.slice(p.start, p.end), kind: 'particle' }); pos = p.end; continue; }
    const w = words.find(x => x.start === pos);
    if (w) {
      flushOther();
      toks.push({
        text: w.surface, kind: 'word', meaning: w.item.meaningId, jlpt: w.item.jlpt,
        reading: HAS_KANJI.test(w.surface) ? w.item.reading : undefined,
        example: w.item.exampleSentence ? `${w.item.exampleSentence.japanese}|${w.item.exampleSentence.meaningId}` : undefined,
      });
      pos = w.end; continue;
    }
    otherBuf += s[pos]; pos++;
  }
  flushOther();

  if (predStart < s.length) {
    const text = s.slice(predStart);
    const hit = a.words.find(w => w.start >= predStart);
    toks.push({
      text, kind: 'pred', reading: undefined,
      dict: hit?.item.word, meaning: hit?.item.meaningId, jlpt: hit?.item.jlpt,
      form: formLabelFor(text, hit),
      example: hit?.item.exampleSentence ? `${hit.item.exampleSentence.japanese}|${hit.item.exampleSentence.meaningId}` : undefined,
      unknown: !hit,
      // bacaan kamus ditaruh di reading hanya bila predikat mengandung kanji
      ...(hit && HAS_KANJI.test(text) ? { reading: hit.item.reading } : {}),
    });
  }
  if (tail) toks.push({ text: tail, kind: 'punct' });

  // peran kata benda dari partikel penerus; keterangan waktu dari daftar tertutup
  toks.forEach((t, i) => {
    if (t.kind !== 'word' && t.kind !== 'other') return;
    const next = toks[i + 1];
    if (TIME_WORDS.has(t.text) && (!next || next.kind !== 'particle' || next.text === 'に' || next.text === 'は' || next.text === 'も')) t.role = 'keterangan waktu';
    else if (next?.kind === 'particle') t.role = ROLE_BY_PARTICLE[next.text];
  });
  return toks;
}

// ------------------------------------------------------------------ pembangun scene

class SceneBuilder {
  objects: ExplainerObject[] = [];
  timeline: ExplainerAction[] = [];
  lines: { start: number; end: number; text: string }[] = [];
  private n = 0;
  constructor(readonly id: string, readonly title: string, readonly duration: number) {}

  obj(o: Partial<ExplainerObject> & Pick<ExplainerObject, 'id' | 'x' | 'y'>): ExplainerObject {
    const full: ExplainerObject = {
      kind: 'text', layer: L_BASE, text: '', fontSize: 100, color: C_TEXT, opacity: 1, selectable: false, ...o,
    };
    this.objects.push(full);
    return full;
  }
  act(type: ExplainerAction['type'], start: number, duration: number, extra: { target?: string; params?: Record<string, unknown>; easing?: ExplainerAction['easing']; dependsOn?: string[] } = {}): string {
    const id = `a${++this.n}`;
    this.timeline.push({
      id, type, start, duration: Math.min(duration, Math.max(0, this.duration - start)), target: extra.target,
      params: extra.params ?? {}, easing: extra.easing ?? 'easeInOut', dependsOn: extra.dependsOn ?? [],
    });
    return id;
  }
  say(text: string, start = 6, end = this.duration - 6) { this.lines.push({ start, end, text }); }
  build(): ExplainerScene {
    return {
      id: this.id, title: this.title, duration: this.duration, objects: this.objects, layers: LAYERS,
      timeline: this.timeline, narration: { lines: this.lines, script: this.lines.map(l => l.text).join(' ') },
    };
  }
}

interface Laid { tok: Tok; id: string; x: number; y: number; font: number; w: number }

/** Susun token menjadi satu baris di tengah panggung. */
function layout(toks: Tok[], y: number, spread = 1): Laid[] {
  const chars = toks.reduce((n, t) => n + [...t.text].length, 0);
  const font = Math.max(56, Math.min(120, Math.floor(1700 / Math.max(1, chars))));
  const gap = font * 0.06;
  const widths = toks.map(t => estimateTextWidth(t.text, font));
  const total = widths.reduce((a, b) => a + b, 0) + gap * (toks.length - 1);
  let cursor = STAGE_W / 2 - total / 2;
  const out = toks.map((tok, i) => {
    const x = cursor + widths[i] / 2;
    cursor += widths[i] + gap;
    return { tok, id: `tok_${i}`, x, y, font, w: widths[i] };
  });
  if (spread === 1) return out;
  return out.map((l, i) => ({ ...l, x: STAGE_W / 2 + (l.x - STAGE_W / 2) * spread, y: l.y + (i % 2 ? 60 : -60) }));
}

function tokenObjects(sb: SceneBuilder, laid: Laid[], opts: { create?: boolean; selectable?: boolean } = {}) {
  for (const l of laid) {
    const t = l.tok;
    const color = t.kind === 'particle' ? C_GOLD : t.kind === 'pred' ? C_TEAL : t.kind === 'punct' ? C_DIM : C_TEXT;
    sb.obj({
      id: l.id, x: l.x, y: l.y, text: t.text, fontSize: l.font, color, reading: t.reading,
      selectable: (opts.selectable ?? true) && t.kind !== 'punct' && t.kind !== 'other',
      meta: tokMeta(t),
    });
  }
  if (opts.create) laid.forEach((l, i) => sb.act('object.create', 4 + i * 6, 14, { target: l.id, easing: 'easeOut' }));
}

function tokMeta(t: Tok): Record<string, string> {
  const m: Record<string, string> = { kind: t.kind, text: t.text };
  if (t.reading) m.reading = t.reading;
  if (t.meaning) m.meaning = t.meaning.slice(0, 200);
  if (t.role) m.role = t.role;
  if (t.jlpt) m.jlpt = t.jlpt;
  if (t.dict) m.dict = t.dict;
  if (t.form) m.form = t.form;
  if (t.example) m.example = t.example.slice(0, 280);
  return m;
}

function clampX(x: number, width = 1000): number { const m = width / 2 + 40; return Math.max(m, Math.min(STAGE_W - m, x)); }

/** Kartu anotasi bertitik jangkar tengah-atas; muncul setelah sorotan. */
function annotate(sb: SceneBuilder, start: number, x: number, y: number, title: string, text: string, color = C_TEXT, width = 1000) {
  return sb.act('layer.annotate', start, 14, { target: L_ANN, easing: 'easeOut', params: { title, text, x: clampX(x, width), y, color, width } });
}

function dimOthers(sb: SceneBuilder, laid: Laid[], keep: string[], start = 0) {
  for (const l of laid) if (!keep.includes(l.id)) sb.act('object.transform', start, 16, { target: l.id, params: { opacity: 0.28 } });
}

// ------------------------------------------------------------------ scene per jenis

function describeWord(t: Tok): { title: string; body: string } {
  const head = t.reading ? `${t.text}  (${t.reading})` : t.text;
  const parts: string[] = [];
  if (t.meaning) parts.push(`Arti: ${t.meaning}`);
  else parts.push('Kata ini belum ada di database lokal, jadi artinya tidak ditebak.');
  if (t.role) parts.push(`Peran di kalimat: ${t.role}.`);
  if (t.jlpt) parts.push(`Level: ${t.jlpt}`);
  return { title: head, body: parts.join('\n') };
}

function wordScene(index: number, laid: Laid[], i: number): ExplainerScene {
  const l = laid[i];
  const sb = new SceneBuilder(`scene_${String(index).padStart(3, '0')}`, `Fokus: ${l.tok.text}`, 5 * FPS);
  tokenObjects(sb, laid);
  dimOthers(sb, laid, [l.id]);
  const focus = sb.act('camera.focus', 0, 30, { params: { x: clampX(l.x), y: l.y + 130, zoom: 1.3 }, easing: 'easeInOut' });
  const point = sb.act('cursor.point', 10, 26, { target: l.id, dependsOn: [] });
  sb.act('cursor.click', 40, 10, { dependsOn: [point] });
  sb.act('layer.highlight', 40, 10, { target: L_HL, params: { targets: [l.id], color: C_GOLD }, easing: 'easeOut' });
  const d = describeWord(l.tok);
  annotate(sb, 52, l.x, CARD_Y, d.title, d.body, C_TEXT);
  void focus;
  sb.say(l.tok.role
    ? `${l.tok.text} berperan sebagai ${l.tok.role}.${l.tok.meaning ? ` Artinya: ${l.tok.meaning}.` : ''}`
    : `Perhatikan ${l.tok.text}.${l.tok.meaning ? ` Artinya: ${l.tok.meaning}.` : ''}`);
  return sb.build();
}

function particleScene(index: number, laid: Laid[], i: number): ExplainerScene {
  const l = laid[i];
  const prev = laid[i - 1];
  const pred = laid.find(x => x.tok.kind === 'pred');
  const sb = new SceneBuilder(`scene_${String(index).padStart(3, '0')}`, `Partikel ${l.tok.text}`, 6 * FPS);
  tokenObjects(sb, laid);
  const keep = [l.id, ...(prev ? [prev.id] : []), ...(pred ? [pred.id] : [])];
  dimOthers(sb, laid, keep);
  sb.act('camera.focus', 0, 30, { params: { x: clampX(l.x), y: l.y + 130, zoom: 1.1 } });
  const point = sb.act('cursor.point', 8, 26, { target: l.id });
  sb.act('cursor.click', 38, 10, { dependsOn: [point] });
  sb.act('layer.highlight', 38, 10, { target: L_HL, params: { targets: [l.id], color: C_GOLD }, easing: 'easeOut' });
  const fn = PARTICLE_FN[l.tok.text] ?? 'Partikel ini belum punya penjelasan di tabel lokal.';
  const role = ROLE_BY_PARTICLE[l.tok.text];
  if (pred && prev) {
    sb.act('connector.create', 58, 20, { target: `conn_${i}`, params: { from: l.id, to: pred.id, label: role ?? 'hubungan', color: C_GOLD }, easing: 'easeOut' });
  }
  annotate(sb, 52, l.x, CARD_Y, `Partikel 「${l.tok.text}」`, `${fn}${prev ? `\n${prev.tok.text} ${role ? `= ${role}` : ''}` : ''}`.trim(), C_TEXT);
  sb.say(`Partikel ${l.tok.text}: ${fn}`);
  return sb.build();
}

function predicateScene(index: number, laid: Laid[], i: number): ExplainerScene {
  const l = laid[i];
  const t = l.tok;
  const sb = new SceneBuilder(`scene_${String(index).padStart(3, '0')}`, `Predikat: ${t.text}`, 6 * FPS);
  tokenObjects(sb, laid);
  dimOthers(sb, laid, [l.id]);
  sb.act('camera.focus', 0, 30, { params: { x: clampX(l.x, 1200), y: l.y + 130, zoom: 1.3 } });
  const point = sb.act('cursor.point', 8, 26, { target: l.id });
  sb.act('cursor.click', 38, 10, { dependsOn: [point] });
  sb.act('layer.highlight', 38, 10, { target: L_HL, params: { targets: [l.id], color: C_TEAL }, easing: 'easeOut' });
  const lines: string[] = [];
  if (t.dict) lines.push(`Bentuk kamus: ${t.dict}${t.meaning ? `  (${t.meaning})` : ''}`);
  else lines.push('Kata kerja ini belum ada di database lokal, jadi bentuk kamusnya tidak ditebak.');
  lines.push(`Bentuk di kalimat: ${t.form}`);
  lines.push('Predikat selalu di akhir kalimat dan menjadi inti yang dilengkapi unsur lain.');
  annotate(sb, 52, l.x, CARD_Y, t.reading ? `${t.text}  (${t.reading})` : t.text, lines.join('\n'), C_TEXT, 1200);
  sb.say(`${t.text} adalah predikat dalam ${t.form}.${t.dict ? ` Bentuk kamusnya ${t.dict}.` : ''}`);
  return sb.build();
}

// ------------------------------------------------------------------ rencana utama

export interface PlanInput { sentence: string; level?: string }
export interface PlanResult { ok: boolean; explanation?: Explanation; error?: string }

/** Contoh yang terjemahannya sudah ditinjau manusia. Kalimat lain memakai database atau arti per kata. */
const REVIEWED_TRANSLATIONS: Record<string, string> = {
  '私は昨日学校へ行きました。': 'Kemarin saya pergi ke sekolah.',
  '私は毎日日本語を勉強します。': 'Setiap hari saya belajar bahasa Jepang.',
  '猫がご飯を食べています。': 'Kucing sedang makan nasi.',
};

export function planGrammarExplanation(input: PlanInput): PlanResult {
  const raw = (input.sentence ?? '').normalize('NFKC').trim();
  if (!raw) return { ok: false, error: 'Masukkan satu kalimat Jepang.' };
  if (!/[぀-ヿ一-龯]/.test(raw)) return { ok: false, error: 'Teks tidak mengandung aksara Jepang.' };
  const first = splitSentences(raw)[0] ?? raw;
  const sentence = /[。！？!?]$/.test(first) ? first : `${first}。`;
  if ([...sentence].length > MAX_SENTENCE_CHARS) return { ok: false, error: `Kalimat terlalu panjang (maks ${MAX_SENTENCE_CHARS} karakter). Pecah menjadi kalimat lebih pendek.` };

  const analysis = analyzeText(sentence).sentences[0];
  if (!analysis) return { ok: false, error: 'Kalimat tidak bisa dianalisis.' };
  const toks = tokenize(analysis);
  if (toks.filter(t => t.kind !== 'punct').length < 2) return { ok: false, error: 'Kalimat terlalu pendek untuk dibongkar. Coba kalimat dengan partikel dan predikat.' };

  const laid = layout(toks, ROW_Y);
  const scenes: ExplainerScene[] = [];
  let n = 1;

  // 1 — kalimat asli
  {
    const sb = new SceneBuilder(`scene_${String(n++).padStart(3, '0')}`, 'Kalimat asli', 4 * FPS);
    tokenObjects(sb, laid, { create: true });
    sb.act('camera.reset', 0, 0);
    sb.say(`Kita bongkar kalimat ini: ${sentence}`);
    scenes.push(sb.build());
  }

  // 2.. — satu scene per unsur
  laid.forEach((l, i) => {
    if (l.tok.kind === 'word' || l.tok.kind === 'other') scenes.push(wordScene(n++, laid, i));
    else if (l.tok.kind === 'particle') scenes.push(particleScene(n++, laid, i));
    else if (l.tok.kind === 'pred') scenes.push(predicateScene(n++, laid, i));
  });

  // rakit ulang: unsur terpisah -> menyatu
  {
    const sb = new SceneBuilder(`scene_${String(n++).padStart(3, '0')}`, 'Rakit ulang', 4 * FPS);
    const sp = Math.min(1.35, 1750 / Math.max(1, laid[laid.length - 1].x + laid[laid.length - 1].w / 2 - (laid[0].x - laid[0].w / 2)));
    const spread = layout(toks, ROW_Y, Math.max(1, sp));
    tokenObjects(sb, spread);
    spread.forEach((s, i) => sb.act('object.move', 12 + i * 5, 36, { target: s.id, params: { x: laid[i].x, y: laid[i].y }, easing: 'easeInOut' }));
    sb.say('Sekarang semua unsur kita rakit kembali menjadi kalimat utuh.');
    scenes.push(sb.build());
  }

  // terjemahan
  {
    const reviewed = REVIEWED_TRANSLATIONS[sentence];
    const fromDb = analysis.translation;
    const sb = new SceneBuilder(`scene_${String(n++).padStart(3, '0')}`, 'Terjemahan', 5 * FPS);
    tokenObjects(sb, laid);
    const tr = reviewed ?? fromDb;
    if (tr) {
      annotate(sb, 18, STAGE_W / 2, CARD_Y, 'Terjemahan natural', tr, C_TEXT);
      sb.say(`Terjemahan wajar: ${tr}`);
    } else {
      annotate(sb, 18, STAGE_W / 2, CARD_Y, 'Arti per kata (bukan terjemahan natural)', analysis.gloss || 'Belum ada kata yang dikenali di database lokal.', C_DIM);
      sb.say('Terjemahan natural untuk kalimat ini belum tersedia di database lokal. Berikut arti per kata.');
    }
    scenes.push(sb.build());
  }

  // ringkasan + pertanyaan pemahaman
  {
    const firstP = toks.find(t => t.kind === 'particle');
    const sb = new SceneBuilder(`scene_${String(n++).padStart(3, '0')}`, 'Ringkasan', 8 * FPS);
    const top = layout(toks, 190);
    tokenObjects(sb, top);
    const bullets = toks
      .filter(t => t.kind === 'particle' || t.kind === 'pred' || t.role === 'keterangan waktu')
      .map(t => t.kind === 'particle' ? `• ${t.text}: ${PARTICLE_FN[t.text] ?? 'partikel'}` : t.kind === 'pred' ? `• ${t.text}: predikat, ${t.form}` : `• ${t.text}: keterangan waktu`);
    annotate(sb, 10, STAGE_W / 2, 360, 'Ringkasan', bullets.join('\n') || 'Kalimat ini disusun dari unsur-unsur di atas.', C_TEXT, 1300);
    if (firstP) {
      annotate(sb, 100, STAGE_W / 2, 700, 'Cek pemahaman', `Apa fungsi 「${firstP.text}」 dalam kalimat ini?`, C_GOLD, 1000);
      sb.say(`Pertanyaan: apa fungsi ${firstP.text} dalam kalimat ini? Jawabannya ada di ringkasan.`, 100, 8 * FPS - 6);
    }
    sb.say('Ringkasan: setiap unsur punya fungsi sendiri, dan predikat di akhir menyatukan semuanya.', 6, firstP ? 96 : 8 * FPS - 6);
    scenes.push(sb.build());
  }

  const exp = assertExplanation({
    schemaVersion: '1.0',
    metadata: { title: `Membongkar: ${sentence}`, language: 'id', subject: 'japanese', level: input.level, source: 'local-rules' },
    stage: { width: STAGE_W, height: STAGE_H, background: '#14161f' },
    assets: [],
    scenes,
  });
  return { ok: true, explanation: exp };
}

// ------------------------------------------------------------------ penjelasan lanjutan (cabang)

export interface FollowUpResult { ok: boolean; explanation?: Explanation; error?: string; note?: string }

function findObject(exp: Explanation, objectId: string): ExplainerObject | undefined {
  for (const s of exp.scenes) { const o = s.objects.find(x => x.id === objectId); if (o) return o; }
  return undefined;
}

function wrapBranch(title: string, scenes: ExplainerScene[], level?: string): Explanation {
  return assertExplanation({
    schemaVersion: '1.0',
    metadata: { title, language: 'id', subject: 'japanese', level, source: 'local-rules' },
    stage: { width: STAGE_W, height: STAGE_H, background: '#14161f' },
    assets: [],
    scenes,
  });
}

function exampleScene(index: number, jp: string, id: string, label: string): ExplainerScene {
  const sb = new SceneBuilder(`scene_${String(index).padStart(3, '0')}`, label, 5 * FPS);
  const y = 300;
  const font = Math.max(56, Math.min(110, Math.floor(1700 / [...jp].length)));
  sb.obj({ id: 'ex', x: STAGE_W / 2, y, text: jp, fontSize: font, selectable: false });
  sb.act('object.create', 4, 16, { target: 'ex', easing: 'easeOut' });
  annotate(sb, 24, STAGE_W / 2, 480, label, id, C_TEXT, 1100);
  sb.say(`${jp}  ${id}`);
  return sb.build();
}

/**
 * Hasilkan sub-penjelasan untuk satu objek. `question` bebas; kata kunci dikenali:
 * "beda/banding/vs" + partikel pembanding -> perbandingan. Selain itu: penjelasan ulang elemen.
 */
export function planFollowUp(parent: Explanation, objectId: string, question = ''): FollowUpResult {
  const obj = findObject(parent, objectId);
  if (!obj?.meta || obj.meta.kind === 'punct') return { ok: false, error: 'Elemen itu tidak bisa dijelaskan lebih lanjut.' };
  const m = obj.meta;
  const q = question.normalize('NFKC');

  if (m.kind === 'particle') {
    const p = m.text;
    const wantsCompare = /beda|banding|vs|dengan|compare|atau/i.test(q);
    const mentioned = [...q].filter(ch => ch !== p && Object.values(PARTICLE_COMPARE).some(c => c.a === ch || c.b === ch));
    const pair = Object.entries(PARTICLE_COMPARE).find(([, c]) =>
      (c.a === p || c.b === p) && (mentioned.length === 0 || mentioned.some(ch => c.a === ch || c.b === ch)));
    if ((wantsCompare || mentioned.length) && pair) {
      const c = pair[1];
      const level = parent.metadata.level;
      const s1 = new SceneBuilder('scene_001', `${c.a} vs ${c.b}`, 6 * FPS);
      s1.obj({ id: 'pa', x: 560, y: 330, text: c.a, fontSize: 200, color: C_GOLD });
      s1.obj({ id: 'pb', x: 1360, y: 330, text: c.b, fontSize: 200, color: C_TEAL });
      s1.act('object.create', 4, 16, { target: 'pa', easing: 'easeOut' });
      s1.act('object.create', 14, 16, { target: 'pb', easing: 'easeOut' });
      s1.act('layer.highlight', 30, 10, { target: L_HL, params: { targets: ['pa'], color: C_GOLD }, easing: 'easeOut' });
      annotate(s1, 34, 560, 520, `「${c.a}」`, c.ruleA, C_TEXT, 760);
      s1.act('layer.highlight', 100, 10, { target: L_HL, params: { targets: ['pb'], color: C_TEAL }, easing: 'easeOut' });
      annotate(s1, 104, 1360, 520, `「${c.b}」`, c.ruleB, C_TEXT, 760);
      s1.say(`Perbedaan ${c.a} dan ${c.b}.`, 6, 100);
      s1.say(c.summary, 104, 6 * FPS - 6);
      const scenes = [
        s1.build(),
        exampleScene(2, c.exA[0], c.exA[1], `Contoh 「${c.a}」`),
        exampleScene(3, c.exB[0], c.exB[1], `Contoh 「${c.b}」`),
      ];
      return { ok: true, explanation: wrapBranch(`${c.a} vs ${c.b}`, scenes, level), note: c.summary };
    }
    const ex = PARTICLE_EXAMPLES[p] ?? [];
    const sb = new SceneBuilder('scene_001', `Partikel ${p}`, 5 * FPS);
    sb.obj({ id: 'p', x: STAGE_W / 2, y: 320, text: p, fontSize: 220, color: C_GOLD });
    sb.act('object.create', 4, 16, { target: 'p', easing: 'easeOut' });
    annotate(sb, 24, STAGE_W / 2, 540, `Partikel 「${p}」`, PARTICLE_FN[p] ?? 'Belum ada penjelasan di tabel lokal.', C_TEXT, 1100);
    sb.say(PARTICLE_FN[p] ?? `Partikel ${p}.`);
    const scenes = [sb.build(), ...ex.map(([jp, id], i) => exampleScene(i + 2, jp, id, `Contoh 「${p}」`))];
    return { ok: true, explanation: wrapBranch(`Penjelasan ulang: ${p}`, scenes, parent.metadata.level) };
  }

  // kata benda / predikat
  const sb = new SceneBuilder('scene_001', `Penjelasan ulang: ${m.text}`, 7 * FPS);
  sb.obj({ id: 'w', x: STAGE_W / 2, y: 300, text: m.text, reading: m.reading, fontSize: 150, color: m.kind === 'pred' ? C_TEAL : C_TEXT });
  sb.act('object.create', 4, 16, { target: 'w', easing: 'easeOut' });
  const lines: string[] = [];
  if (m.dict) lines.push(`Bentuk kamus: ${m.dict}`);
  if (m.meaning) lines.push(`Arti: ${m.meaning}`);
  else lines.push('Kata ini belum ada di database lokal; artinya tidak ditebak.');
  if (m.form) lines.push(`Bentuk: ${m.form}`);
  if (m.role) lines.push(`Peran: ${m.role}`);
  if (m.jlpt) lines.push(`Level: ${m.jlpt}`);
  annotate(sb, 24, STAGE_W / 2, 520, m.reading ? `${m.text}  (${m.reading})` : m.text, lines.join('\n'), C_TEXT, 1200);
  sb.say(`${m.text}: ${lines.join('. ')}`);
  const scenes = [sb.build()];
  if (m.example) {
    const [jp, id] = m.example.split('|');
    if (jp && id) scenes.push(exampleScene(2, jp, id, `Contoh dengan ${m.dict ?? m.text}`));
  }
  const note = q.trim() && !/jelas|ulang|arti|apa/i.test(q)
    ? 'Pertanyaan bebas butuh perencana AI (belum aktif); ini penjelasan ulang elemen yang dipilih.' : undefined;
  return { ok: true, explanation: wrapBranch(`Penjelasan ulang: ${m.text}`, scenes, parent.metadata.level), note };
}

/** Partikel pembanding yang tersedia untuk sebuah partikel (untuk tombol cepat di UI). */
export function comparablePartikel(p: string): string[] {
  const out: string[] = [];
  for (const c of Object.values(PARTICLE_COMPARE)) {
    if (c.a === p) out.push(c.b);
    else if (c.b === p) out.push(c.a);
  }
  return out;
}

