import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseExplanation, ExplanationSchema, FPS } from './dsl';
import { evaluateFrame, evaluateScene, getTimeline, locateFrame, ease, wrapText } from './evaluator';
import { planGrammarExplanation, planFollowUp, comparablePartikel, MAX_SENTENCE_CHARS } from './planner';

const SENT = '私は昨日学校へ行きました。';
const plan = () => planGrammarExplanation({ sentence: SENT, level: 'N4' });

// ---------------------------------------------------------------- DSL

test('DSL: dokumen hasil perencana lolos validasi penuh', () => {
  const r = plan();
  assert.equal(r.ok, true);
  const again = parseExplanation(JSON.parse(JSON.stringify(r.explanation)));
  assert.equal(again.ok, true, again.errors.join('\n'));
});

test('DSL: versi skema salah ditolak', () => {
  const r = plan();
  const bad = { ...JSON.parse(JSON.stringify(r.explanation)), schemaVersion: '9.9' };
  assert.equal(parseExplanation(bad).ok, false);
});

test('DSL: referensi rusak dilaporkan (objek, layer, dependensi, siklus, durasi)', () => {
  const base = JSON.parse(JSON.stringify(plan().explanation));
  const mut = (fn: (s: any) => void) => { const c = JSON.parse(JSON.stringify(base)); fn(c.scenes[1]); return parseExplanation(c); };

  assert.match(mut(s => { s.timeline[0].target = 'tidak_ada'; s.timeline[0].type = 'object.move'; s.timeline[0].params = { x: 1, y: 1 }; }).errors.join('|'), /tidak ada/);
  assert.match(mut(s => { s.objects[0].layer = 'hantu'; }).errors.join('|'), /layer "hantu"/);
  assert.match(mut(s => { s.timeline[0].dependsOn = ['zzz']; }).errors.join('|'), /dependsOn "zzz"/);
  assert.match(mut(s => { s.timeline[0].dependsOn = [s.timeline[1].id]; s.timeline[1].dependsOn = [s.timeline[0].id]; }).errors.join('|'), /siklus/);
  assert.match(mut(s => { s.timeline[0].start = s.duration; s.timeline[0].duration = 50; }).errors.join('|'), /melewati durasi/);
});

test('DSL: params dicek per tipe aksi', () => {
  const base = JSON.parse(JSON.stringify(plan().explanation));
  base.scenes[1].timeline.push({ id: 'x1', type: 'camera.zoom', params: { zoom: 99 }, start: 0, duration: 10, easing: 'linear', dependsOn: [] });
  const r = parseExplanation(base);
  assert.equal(r.ok, false);
  assert.match(r.errors.join('|'), /camera\.zoom/);
});

test('DSL: AI tidak bisa menyelundupkan tipe aksi sembarang (mis. kode)', () => {
  const base = JSON.parse(JSON.stringify(plan().explanation));
  base.scenes[0].timeline.push({ id: 'evil', type: 'eval', params: { code: 'alert(1)' }, start: 0, duration: 0 });
  assert.equal(ExplanationSchema.safeParse(base).success, false);
});

// ---------------------------------------------------------------- evaluator: determinisme

test('Evaluator: frame yang sama selalu menghasilkan state identik (urutan evaluasi tidak berpengaruh)', () => {
  const exp = plan().explanation!;
  const total = getTimeline(exp).total;
  const frames = [0, 7, 33, 120, 200, 301, 555, total - 1];
  const forward = frames.map(f => JSON.stringify(evaluateFrame(exp, f)));
  const backward = [...frames].reverse().map(f => JSON.stringify(evaluateFrame(exp, f))).reverse();
  assert.deepEqual(forward, backward);
  // salinan dokumen terpisah (tanpa cache) -> hasil sama persis
  const clone = JSON.parse(JSON.stringify(exp));
  assert.deepEqual(frames.map(f => JSON.stringify(evaluateFrame(clone, f))), forward);
});

test('Evaluator: scrub ke belakang tidak meninggalkan sisa state', () => {
  const exp = plan().explanation!;
  const a = JSON.stringify(evaluateFrame(exp, 5));
  evaluateFrame(exp, 400); evaluateFrame(exp, 900);
  assert.equal(JSON.stringify(evaluateFrame(exp, 5)), a);
});

test('Evaluator: locateFrame memetakan frame global ke scene & klem di ujung', () => {
  const exp = plan().explanation!;
  const { offsets, total } = getTimeline(exp);
  assert.deepEqual(locateFrame(exp, 0), { sceneIndex: 0, localFrame: 0 });
  assert.deepEqual(locateFrame(exp, offsets[2] + 5), { sceneIndex: 2, localFrame: 5 });
  assert.equal(locateFrame(exp, 10 ** 9).sceneIndex, exp.scenes.length - 1);
  assert.equal(locateFrame(exp, -50).localFrame, 0);
  assert.equal(total, exp.scenes.reduce((n, s) => n + s.duration, 0));
});

test('Evaluator: easing berawal 0, berakhir 1, monoton untuk kurva halus', () => {
  for (const k of ['linear', 'easeIn', 'easeOut', 'easeInOut', 'spring'] as const) {
    assert.ok(Math.abs(ease(k, 0)) < 1e-9, k);
    assert.ok(Math.abs(ease(k, 1) - 1) < 0.01, k);
  }
  let prev = -1;
  for (let i = 0; i <= 20; i++) { const v = ease('easeInOut', i / 20); assert.ok(v >= prev); prev = v; }
});

// ---------------------------------------------------------------- evaluator: perilaku

test('Evaluator: objek ber-create tak terlihat sebelum waktunya, penuh sesudahnya', () => {
  const exp = plan().explanation!;
  const s0 = exp.scenes[0];
  assert.equal(evaluateScene(s0, exp.stage, 0).objects.find(o => o.id === 'tok_6'), undefined);
  assert.equal(evaluateScene(s0, exp.stage, s0.duration - 1).objects.length, s0.objects.length);
});

test('Evaluator: kamera memusat ke fokus dan objek dunia tidak berubah', () => {
  const exp = plan().explanation!;
  const sc = exp.scenes[1]; // fokus 私
  const early = evaluateScene(sc, exp.stage, 0);
  const late = evaluateScene(sc, exp.stage, 60);
  assert.equal(early.camera.zoom, 1);
  assert.ok(late.camera.zoom > 1.2);
  const px = (st: ReturnType<typeof evaluateScene>) => st.objects.find(o => o.id === 'tok_0')!.x;
  assert.equal(px(early), px(late)); // kamera tidak menggeser objek asli
});

test('Evaluator: scene rakit-ulang menggerakkan objek ke posisi akhir', () => {
  const exp = plan().explanation!;
  const sc = exp.scenes[exp.scenes.length - 3];
  assert.equal(sc.title, 'Rakit ulang');
  const a = evaluateScene(sc, exp.stage, 0).objects.find(o => o.id === 'tok_2')!;
  const b = evaluateScene(sc, exp.stage, sc.duration - 1).objects.find(o => o.id === 'tok_2')!;
  assert.notEqual(a.x, b.x);
  const target = sc.timeline.find(t => t.type === 'object.move' && t.target === 'tok_2')!.params as { x: number };
  assert.equal(b.x, target.x);
});

test('Evaluator: kursor tersembunyi sampai aksi pertama, klik punya progres 0..1', () => {
  const exp = plan().explanation!;
  const sc = exp.scenes[1];
  assert.equal(evaluateScene(sc, exp.stage, 0).cursor.visible, false);
  assert.equal(evaluateScene(sc, exp.stage, 60).cursor.visible, true);
  const click = sc.timeline.find(t => t.type === 'cursor.click')!;
  const mid = evaluateScene(sc, exp.stage, click.start + Math.floor(click.duration / 2)).cursor.click;
  assert.ok(mid !== null && mid >= 0 && mid <= 1);
  assert.equal(evaluateScene(sc, exp.stage, click.start + click.duration + 5).cursor.click, null);
});

test('Evaluator: dependsOn menunda awal aksi sampai dependensi selesai', () => {
  const exp = plan().explanation!;
  const sc = JSON.parse(JSON.stringify(exp.scenes[1]));
  sc.timeline = [
    { id: 'm1', type: 'object.move', target: 'tok_0', params: { x: 100, y: 100 }, start: 0, duration: 30, easing: 'linear', dependsOn: [] },
    { id: 'm2', type: 'object.move', target: 'tok_0', params: { x: 500, y: 100 }, start: 0, duration: 30, easing: 'linear', dependsOn: ['m1'] },
  ];
  const at = (f: number) => evaluateScene(sc, exp.stage, f).objects.find((o: any) => o.id === 'tok_0')!.x;
  assert.equal(at(30), 100);          // m1 selesai, m2 belum mulai
  assert.ok(at(45) > 100 && at(45) < 500);
  assert.equal(at(60), 500);
});

test('Evaluator: layer.hide menyembunyikan objek di layer itu', () => {
  const exp = plan().explanation!;
  const sc = JSON.parse(JSON.stringify(exp.scenes[1]));
  sc.timeline = [{ id: 'h', type: 'layer.hide', target: 'base', params: {}, start: 10, duration: 10, easing: 'linear', dependsOn: [] }];
  assert.ok(evaluateScene(sc, exp.stage, 0).objects.length > 0);
  assert.equal(evaluateScene(sc, exp.stage, 25).objects.length, 0);
});

test('wrapText: tidak memotong kata Latin dan memecah teks Jepang panjang', () => {
  assert.deepEqual(wrapText('aku pergi ke sekolah', 6.5), ['aku pergi', 'ke sekolah']);
  assert.ok(wrapText('あ'.repeat(25), 10).length === 3);
});

// ---------------------------------------------------------------- perencana (akurasi bahasa)

test('Perencana: kalimat contoh dipecah sesuai spesifikasi (私 は 昨日 学校 へ 行きました)', () => {
  const exp = plan().explanation!;
  const toks = exp.scenes[0].objects.map(o => o.meta!.text);
  assert.deepEqual(toks, ['私', 'は', '昨日', '学校', 'へ', '行きました', '。']);
  const m = Object.fromEntries(exp.scenes[0].objects.map(o => [o.meta!.text, o.meta!]));
  assert.equal(m['は'].kind, 'particle');
  assert.equal(m['へ'].kind, 'particle');
  assert.equal(m['昨日'].role, 'keterangan waktu');
  assert.equal(m['学校'].role, 'tujuan (arah)');
  assert.equal(m['私'].role, 'topik kalimat');
  assert.equal(m['行きました'].kind, 'pred');
  assert.match(m['行きました'].form, /sopan lampau/);
  assert.equal(m['行きました'].dict, '行く');
});

test('Perencana: terjemahan hanya "natural" bila sudah ditinjau; selain itu diberi label arti per kata', () => {
  const texts = (s: string) => planGrammarExplanation({ sentence: s }).explanation!.scenes
    .flatMap(sc => sc.timeline.filter(t => t.type === 'layer.annotate').map(t => (t.params as { title?: string }).title));
  assert.ok(texts(SENT).includes('Terjemahan natural'));
  const unknown = texts('彼女は毎朝公園を散歩します。');
  assert.ok(unknown.includes('Terjemahan natural') || unknown.includes('Arti per kata (bukan terjemahan natural)'));
});

test('Perencana: pola bertingkat tidak salah dilabeli (〜なければなりません bukan "negatif")', () => {
  const exp = planGrammarExplanation({ sentence: '毎日日本語を勉強しなければなりません。' }).explanation!;
  const pred = exp.scenes[0].objects.find(o => o.meta?.kind === 'pred')!;
  assert.match(pred.meta!.form, /kewajiban/);
  assert.doesNotMatch(pred.meta!.form, /negatif sopan \(〜ません\)/);
});

test('Perencana: urutan scene = asli, unsur satu per satu, rakit ulang, terjemahan, ringkasan', () => {
  const t = plan().explanation!.scenes.map(s => s.title);
  assert.equal(t[0], 'Kalimat asli');
  assert.deepEqual(t.slice(-3), ['Rakit ulang', 'Terjemahan', 'Ringkasan']);
  assert.ok(t.includes('Partikel は') && t.includes('Partikel へ') && t.includes('Predikat: 行きました'));
});

test('Perencana: masukan tidak valid ditolak dengan pesan jelas', () => {
  assert.equal(planGrammarExplanation({ sentence: '' }).ok, false);
  assert.equal(planGrammarExplanation({ sentence: 'hello world' }).ok, false);
  const long = planGrammarExplanation({ sentence: 'あ'.repeat(MAX_SENTENCE_CHARS + 5) });
  assert.equal(long.ok, false);
  assert.match(long.error!, /terlalu panjang/);
});

test('Perencana: teks mengandung markup tidak dieksekusi (hanya jadi teks objek)', () => {
  const r = planGrammarExplanation({ sentence: '私は<script>alert(1)</script>学校へ行きます。' });
  if (r.ok) assert.ok(r.explanation!.scenes.every(s => s.timeline.every(a => !String(a.type).includes('script'))));
});

// ---------------------------------------------------------------- cabang penjelasan lanjutan

test('Follow-up: は dibandingkan dengan が menghasilkan cabang baru tanpa mengubah penjelasan asli', () => {
  const exp = plan().explanation!;
  const before = JSON.stringify(exp);
  const r = planFollowUp(exp, 'tok_1', 'apa beda dengan が?');
  assert.equal(r.ok, true);
  assert.equal(r.explanation!.metadata.title, 'は vs が');
  assert.ok(parseExplanation(JSON.parse(JSON.stringify(r.explanation))).ok);
  assert.equal(JSON.stringify(exp), before, 'penjelasan asli harus tetap utuh');
});

test('Follow-up: へ vs に dan で vs に tersedia; partikel tanpa pasangan jatuh ke penjelasan ulang', () => {
  assert.deepEqual(comparablePartikel('は'), ['が']);
  assert.ok(comparablePartikel('へ').includes('に'));
  const exp = plan().explanation!;
  const r = planFollowUp(exp, 'tok_4', 'bedanya apa dengan に');
  assert.equal(r.explanation!.metadata.title, 'へ vs に');
  const re = planFollowUp(exp, 'tok_4', '');
  assert.match(re.explanation!.metadata.title, /Penjelasan ulang/);
});

test('Follow-up: kata dan predikat bisa dijelaskan ulang; objek tak dikenal ditolak', () => {
  const exp = plan().explanation!;
  assert.equal(planFollowUp(exp, 'tok_5').ok, true);
  assert.equal(planFollowUp(exp, 'tok_3').ok, true);
  assert.equal(planFollowUp(exp, 'tok_6').ok, false); // tanda baca
  assert.equal(planFollowUp(exp, 'nope').ok, false);
});

test('Frame rate konstan 30 fps', () => { assert.equal(FPS, 30); });

test('Perencana: kartu anotasi selalu berada di dalam panggung dan di dalam pandangan kamera', () => {
  for (const sentence of [SENT, '猫がご飯を食べています。', '毎日日本語を勉強しなければなりません。']) {
    const exp = planGrammarExplanation({ sentence }).explanation!;
    for (const sc of exp.scenes) {
      const focus = sc.timeline.find(t => t.type === 'camera.focus')?.params as { x?: number; zoom?: number } | undefined;
      for (const t of sc.timeline.filter(a => a.type === 'layer.annotate')) {
        const p = t.params as { x: number; width?: number };
        const w = p.width ?? 1000;
        assert.ok(p.x - w / 2 >= 0 && p.x + w / 2 <= exp.stage.width, `${sc.id}: kartu keluar panggung`);
        if (focus?.x !== undefined) {
          const half = exp.stage.width / (focus.zoom ?? 1) / 2;
          assert.ok(Math.abs(p.x - focus.x) + w / 2 <= half + 1, `${sc.id}: kartu terpotong kamera`);
        }
      }
    }
  }
});

test('Halus: frame pecahan valid dan kontinu; batas scene tidak melompat', () => {
  const exp = plan().explanation!;
  const { offsets } = getTimeline(exp);
  // frame pecahan deterministik
  assert.equal(JSON.stringify(evaluateFrame(exp, 61.37)), JSON.stringify(evaluateFrame(exp, 61.37)));
  // kamera di awal scene = kamera di akhir scene sebelumnya (tanpa lompatan)
  for (let i = 1; i < offsets.length; i++) {
    const before = evaluateFrame(exp, offsets[i] - 1e-6).camera;
    const after = evaluateFrame(exp, offsets[i]).camera;
    assert.ok(Math.abs(before.x - after.x) < 1 && Math.abs(before.zoom - after.zoom) < 0.01, `lompatan kamera di scene ${i}`);
  }
  // selama peralihan kamera bergerak monoton menuju target (tanpa melampaui)
  const z = [0, 4, 8, 12, 16].map(d => evaluateFrame(exp, offsets[1] + d).camera.zoom);
  for (let i = 1; i < z.length; i++) assert.ok(z[i] >= z[i - 1] - 1e-9);
});
