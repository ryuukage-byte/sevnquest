// ==============================================================================
// SEVNEXPLAINER — ANIMATION EVALUATOR (deterministik, berbasis frame)
// Fungsi MURNI: (Explanation, frame) -> FrameState. Tidak ada state tersembunyi, tidak ada
// Date.now()/Math.random(). Frame yang sama selalu menghasilkan visual yang sama, baik diputar
// normal, di-scrub, maupun dirender ulang (Remotion memanggil fungsi yang sama per frame).
// Kamera tidak mengubah objek: ia hanya mengubah sudut pandang (world -> screen).
// ==============================================================================

import type { Easing, Explanation, ExplainerAction, ExplainerObject, ExplainerScene } from './dsl';

// ------------------------------------------------------------------ easing

export function ease(kind: Easing, t: number): number {
  const x = t <= 0 ? 0 : t >= 1 ? 1 : t;
  switch (kind) {
    case 'linear': return x;
    case 'easeIn': return x * x * x;
    case 'easeOut': return 1 - Math.pow(1 - x, 3);
    case 'easeInOut': return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    case 'spring': return 1 - Math.exp(-6 * x) * Math.cos(10 * x);
  }
}

// ------------------------------------------------------------------ ukuran teks (tanpa DOM)

/** Perkiraan lebar teks: aksara Jepang selebar 1em, huruf Latin ±0.55em. Sama di semua lingkungan. */
export function estimateTextWidth(text: string, fontSize: number): number {
  let w = 0;
  for (const ch of text) w += ch.codePointAt(0)! >= 0x2e80 ? fontSize : fontSize * 0.55;
  return w;
}

export function measureObject(o: Pick<ExplainerObject, 'text' | 'fontSize' | 'width' | 'height'>): { w: number; h: number } {
  return { w: o.width ?? estimateTextWidth(o.text, o.fontSize), h: o.height ?? o.fontSize * 1.3 };
}

/** Lebar satu karakter dalam satuan em (aksara Jepang 1, Latin 0.6). */
const charEm = (ch: string) => (ch.codePointAt(0)! >= 0x2e80 ? 1 : 0.6);

/** Bungkus teks menurut lebar maksimum dalam em (kata Latin tidak dipotong; teks Jepang dipotong per huruf). */
export function wrapText(text: string, maxEm: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    let w = 0;
    for (const word of para.split(/(\s+)/)) {
      if (!word) continue;
      const ww = [...word].reduce((n, c) => n + charEm(c), 0);
      if (w + ww > maxEm && line.trim()) { out.push(line.trim()); line = ''; w = 0; if (/^\s+$/.test(word)) continue; }
      if (ww > maxEm) {
        for (const ch of word) {
          const cw = charEm(ch);
          if (w + cw > maxEm && line) { out.push(line); line = ''; w = 0; }
          line += ch; w += cw;
        }
      } else { line += word; w += ww; }
    }
    if (line.trim()) out.push(line.trim());
  }
  return out.length ? out : [''];
}

export const ANNOTATION_STYLE = { padding: 32, titleSize: 44, bodySize: 34, lineHeight: 48, titleGap: 16 } as const;

/** Tata letak kartu anotasi (dipakai renderer interaktif & video agar identik). */
export function layoutAnnotation(a: { title?: string; text: string; width: number }): { lines: string[]; height: number } {
  const st = ANNOTATION_STYLE;
  const lines = wrapText(a.text, (a.width - st.padding * 2) / st.bodySize);
  const titleH = a.title ? st.titleSize + st.titleGap : 0;
  return { lines, height: st.padding * 2 + titleH + lines.length * st.lineHeight };
}

// ------------------------------------------------------------------ track

interface Seg { start: number; end: number; to: number[]; easing: Easing }
interface Track { initial: number[]; segs: Seg[] }

function trackValue(t: Track, f: number): number[] {
  let cur = t.initial;
  for (const s of t.segs) {
    if (f >= s.end) { cur = s.to; continue; }
    if (f > s.start) {
      const k = ease(s.easing, (f - s.start) / (s.end - s.start));
      return cur.map((v, i) => v + (s.to[i] - v) * k);
    }
    break;
  }
  return cur;
}

// ------------------------------------------------------------------ hasil evaluasi

export interface RenderObject {
  id: string;
  kind: 'text' | 'rect';
  layer: string;
  zIndex: number;
  text: string;
  reading?: string;
  x: number; y: number; w: number; h: number;
  scale: number; rotation: number; opacity: number;
  fontSize: number; color: string;
  /** Boleh dipilih pengguna (selectable + layer interaktif + terlihat). */
  interactive: boolean;
  meta?: Record<string, string>;
}
export interface RenderHighlight { id: string; x: number; y: number; w: number; h: number; color: string; alpha: number }
export interface RenderAnnotation { id: string; title?: string; text: string; x: number; y: number; width: number; color: string; alpha: number }
export interface RenderConnector { id: string; x1: number; y1: number; x2: number; y2: number; label?: string; color: string; alpha: number }

export interface FrameState {
  sceneIndex: number;
  sceneId: string;
  sceneTitle: string;
  /** Frame lokal dalam scene. */
  localFrame: number;
  camera: { x: number; y: number; zoom: number };
  cursor: { x: number; y: number; visible: boolean; /** 0..1 saat klik, null bila tidak */ click: number | null };
  objects: RenderObject[];
  highlights: RenderHighlight[];
  annotations: RenderAnnotation[];
  connectors: RenderConnector[];
  subtitle: string | null;
}

// ------------------------------------------------------------------ kompilasi scene -> track

interface CompiledScene {
  scene: ExplainerScene;
  stage: { width: number; height: number };
  tracks: Map<string, Track>;
  clicks: { start: number; end: number }[];
  highlights: { id: string; layer: string; target: string; color: string; trackKey: string }[];
  annotations: { id: string; layer: string; p: { text: string; title?: string; x: number; y: number; color?: string; width?: number }; trackKey: string }[];
  connectors: { id: string; from: string; to: string; label?: string; color: string; trackKey: string }[];
  objById: Map<string, ExplainerObject>;
  layerZ: Map<string, number>;
  layerInteractive: Map<string, boolean>;
}

const compiledCache = new WeakMap<ExplainerScene, Map<string, CompiledScene>>();

/** Awal efektif aksi = max(start, akhir semua dependensi). Sama untuk setiap evaluasi. */
function effectiveStarts(scene: ExplainerScene): Map<string, number> {
  const byId = new Map(scene.timeline.map(a => [a.id, a] as const));
  const memo = new Map<string, number>();
  const visiting = new Set<string>();
  const eff = (a: ExplainerAction): number => {
    const m = memo.get(a.id);
    if (m !== undefined) return m;
    if (visiting.has(a.id)) return a.start; // siklus: sudah ditolak validator; jaga tetap berhenti
    visiting.add(a.id);
    let s = a.start;
    for (const d of a.dependsOn) {
      const da = byId.get(d);
      if (da) s = Math.max(s, eff(da) + da.duration);
    }
    visiting.delete(a.id);
    memo.set(a.id, s);
    return s;
  };
  for (const a of scene.timeline) eff(a);
  return memo;
}

function compile(scene: ExplainerScene, stage: { width: number; height: number }): CompiledScene {
  const key = `${stage.width}x${stage.height}`;
  let perStage = compiledCache.get(scene);
  if (!perStage) { perStage = new Map(); compiledCache.set(scene, perStage); }
  const hit = perStage.get(key);
  if (hit) return hit;

  const tracks = new Map<string, Track>();
  const objById = new Map(scene.objects.map(o => [o.id, o] as const));
  const layerZ = new Map(scene.layers.map(l => [l.id, l.zIndex] as const));
  const layerInteractive = new Map(scene.layers.map(l => [l.id, l.interactive] as const));
  const out: CompiledScene = {
    scene, stage, tracks, clicks: [], highlights: [], annotations: [], connectors: [], objById, layerZ, layerInteractive,
  };

  const track = (k: string, initial: number[]): Track => {
    let t = tracks.get(k);
    if (!t) { t = { initial, segs: [] }; tracks.set(k, t); }
    return t;
  };
  const push = (k: string, initial: number[], start: number, dur: number, to: number[], easing: Easing) => {
    track(k, initial).segs.push({ start, end: start + dur, to, easing });
  };
  const at = (k: string, f: number): number[] => trackValue(tracks.get(k)!, f);

  // nilai awal
  const created = new Set(scene.timeline.filter(a => a.type === 'object.create' && a.target).map(a => a.target!));
  for (const o of scene.objects) {
    track(`o:${o.id}:pos`, [o.x, o.y]);
    track(`o:${o.id}:scale`, [1]);
    track(`o:${o.id}:rot`, [0]);
    track(`o:${o.id}:op`, [created.has(o.id) ? 0 : o.opacity]);
  }
  for (const l of scene.layers) track(`l:${l.id}:op`, [l.visible ? l.opacity : 0]);
  track('cam', [stage.width / 2, stage.height / 2, 1]);
  track('cur', [stage.width / 2, stage.height / 2, 0]);

  const starts = effectiveStarts(scene);
  const order = scene.timeline
    .map((a, i) => ({ a, i, s: starts.get(a.id) ?? a.start }))
    .sort((p, q) => p.s - q.s || p.i - q.i);

  for (const { a, s } of order) {
    const p = a.params as Record<string, unknown>;
    const d = a.duration;
    const e = a.easing;
    const camNow = () => at('cam', s);
    const objCenter = (id: string): { x: number; y: number } | null => {
      if (!objById.has(id)) return null;
      const [x, y] = at(`o:${id}:pos`, s);
      return { x, y };
    };

    switch (a.type) {
      case 'camera.focus': {
        const cur = camNow();
        const ids = (p.targets as string[] | undefined) ?? [];
        let cx = p.x as number | undefined;
        let cy = p.y as number | undefined;
        if (ids.length) {
          let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
          for (const id of ids) {
            const o = objById.get(id); const c = objCenter(id);
            if (!o || !c) continue;
            const m = measureObject(o);
            minX = Math.min(minX, c.x - m.w / 2); maxX = Math.max(maxX, c.x + m.w / 2);
            minY = Math.min(minY, c.y - m.h / 2); maxY = Math.max(maxY, c.y + m.h / 2);
          }
          if (Number.isFinite(minX)) { cx = (minX + maxX) / 2; cy = (minY + maxY) / 2; }
        }
        push('cam', [stage.width / 2, stage.height / 2, 1], s, d, [cx ?? cur[0], cy ?? cur[1], (p.zoom as number | undefined) ?? cur[2]], e);
        break;
      }
      case 'camera.zoom': { const c = camNow(); push('cam', c, s, d, [c[0], c[1], p.zoom as number], e); break; }
      case 'camera.pan': { const c = camNow(); push('cam', c, s, d, [c[0] + (p.dx as number), c[1] + (p.dy as number), c[2]], e); break; }
      case 'camera.reset': push('cam', [stage.width / 2, stage.height / 2, 1], s, d, [stage.width / 2, stage.height / 2, 1], e); break;

      case 'cursor.move': case 'cursor.drag':
        push('cur', [stage.width / 2, stage.height / 2, 0], s, d, [p.x as number, p.y as number, 1], e); break;
      case 'cursor.point': {
        const c = a.target ? objCenter(a.target) : null;
        const o = a.target ? objById.get(a.target) : undefined;
        const m = o ? measureObject(o) : { w: 0, h: 0 };
        const x = (p.x as number | undefined) ?? (c ? c.x + m.w * 0.15 : at('cur', s)[0]);
        const y = (p.y as number | undefined) ?? (c ? c.y + m.h * 0.45 : at('cur', s)[1]);
        push('cur', [stage.width / 2, stage.height / 2, 0], s, d, [x, y, 1], e);
        break;
      }
      case 'cursor.draw': {
        const pts = p.points as { x: number; y: number }[];
        const per = Math.max(1, Math.round(d / (pts.length - 1)));
        pts.forEach((pt, i) => push('cur', [stage.width / 2, stage.height / 2, 0], s + i * per, i === 0 ? 0 : per, [pt.x, pt.y, 1], e));
        break;
      }
      case 'cursor.click': out.clicks.push({ start: s, end: s + Math.max(1, d) }); break;

      case 'object.create': {
        const o = objById.get(a.target!);
        if (o) push(`o:${o.id}:op`, [0], s, d, [o.opacity], e);
        break;
      }
      case 'object.remove': if (objById.has(a.target!)) push(`o:${a.target}:op`, [0], s, d, [0], e); break;
      case 'object.move': if (objById.has(a.target!)) push(`o:${a.target}:pos`, [0, 0], s, d, [p.x as number, p.y as number], e); break;
      case 'object.scale': if (objById.has(a.target!)) push(`o:${a.target}:scale`, [1], s, d, [p.scale as number], e); break;
      case 'object.transform': {
        const id = a.target!;
        if (!objById.has(id)) break;
        if (p.scale !== undefined) push(`o:${id}:scale`, [1], s, d, [p.scale as number], e);
        if (p.rotation !== undefined) push(`o:${id}:rot`, [0], s, d, [p.rotation as number], e);
        if (p.opacity !== undefined) push(`o:${id}:op`, [1], s, d, [p.opacity as number], e);
        break;
      }

      case 'layer.show': { const l = scene.layers.find(x => x.id === a.target); if (l) push(`l:${l.id}:op`, [0], s, d, [l.opacity], e); break; }
      case 'layer.hide': if (layerZ.has(a.target!)) push(`l:${a.target}:op`, [0], s, d, [0], e); break;
      case 'layer.highlight': {
        for (const t of p.targets as string[]) {
          const hid = `${a.id}:${t}`;
          out.highlights.push({ id: hid, layer: a.target!, target: t, color: (p.color as string | undefined) ?? '#e0b050', trackKey: `h:${hid}` });
          push(`h:${hid}`, [0], s, d, [1], e);
        }
        break;
      }
      case 'layer.annotate': {
        out.annotations.push({ id: a.id, layer: a.target!, p: p as never, trackKey: `a:${a.id}` });
        push(`a:${a.id}`, [0], s, d, [1], e);
        break;
      }
      case 'connector.create': {
        out.connectors.push({
          id: a.target!, from: p.from as string, to: p.to as string,
          label: p.label as string | undefined, color: (p.color as string | undefined) ?? '#e0b050', trackKey: `c:${a.target}`,
        });
        push(`c:${a.target}`, [0], s, d, [1], e);
        break;
      }
      case 'connector.remove': {
        const k = `c:${a.target}`;
        if (tracks.has(k)) push(k, [0], s, d, [0], e);
        break;
      }
      default: break; // animation.play/pause/transition & layer.create: penanda, tidak mengubah visual
    }
  }

  perStage.set(key, out);
  return out;
}

// ------------------------------------------------------------------ evaluasi scene

export function evaluateScene(
  scene: ExplainerScene,
  stage: { width: number; height: number },
  localFrame: number,
  sceneIndex = 0,
): FrameState {
  const c = compile(scene, stage);
  // Frame boleh pecahan: pemutar interaktif berjalan di 60 fps+, ekspor video memakai bilangan bulat.
  const f = Math.max(0, Math.min(scene.duration - 1, localFrame));
  const v = (k: string) => trackValue(c.tracks.get(k)!, f);
  const layerOp = (id: string) => (c.tracks.has(`l:${id}:op`) ? v(`l:${id}:op`)[0] : 1);

  const objects: RenderObject[] = [];
  for (const o of scene.objects) {
    const lo = layerOp(o.layer);
    const opacity = v(`o:${o.id}:op`)[0] * lo;
    if (opacity <= 0.001) continue;
    const [x, y] = v(`o:${o.id}:pos`);
    const m = measureObject(o);
    objects.push({
      id: o.id, kind: o.kind, layer: o.layer, zIndex: c.layerZ.get(o.layer) ?? 0,
      text: o.text, reading: o.reading, x, y, w: m.w, h: m.h,
      scale: v(`o:${o.id}:scale`)[0], rotation: v(`o:${o.id}:rot`)[0], opacity,
      fontSize: o.fontSize, color: o.color,
      interactive: o.selectable && (c.layerInteractive.get(o.layer) ?? true) && lo > 0.5,
      meta: o.meta,
    });
  }
  objects.sort((a, b) => a.zIndex - b.zIndex); // sort stabil: urutan dokumen dipertahankan dalam satu layer

  const posOf = (id: string) => (c.tracks.has(`o:${id}:pos`) ? v(`o:${id}:pos`) : null);

  const highlights: RenderHighlight[] = [];
  for (const h of c.highlights) {
    const alpha = v(h.trackKey)[0] * layerOp(h.layer);
    const o = c.objById.get(h.target); const p = posOf(h.target);
    if (alpha <= 0.001 || !o || !p) continue;
    const m = measureObject(o);
    const sc = v(`o:${o.id}:scale`)[0];
    const pad = o.fontSize * 0.12;
    highlights.push({ id: h.id, x: p[0], y: p[1], w: (m.w + pad * 2) * sc, h: (m.h + pad) * sc, color: h.color, alpha });
  }

  const annotations: RenderAnnotation[] = [];
  for (const a of c.annotations) {
    const alpha = v(a.trackKey)[0] * layerOp(a.layer);
    if (alpha <= 0.001) continue;
    annotations.push({ id: a.id, title: a.p.title, text: a.p.text, x: a.p.x, y: a.p.y, width: a.p.width ?? 1000, color: a.p.color ?? '#f3ead7', alpha });
  }

  const connectors: RenderConnector[] = [];
  for (const k of c.connectors) {
    const alpha = v(k.trackKey)[0];
    const a = posOf(k.from); const b = posOf(k.to);
    if (alpha <= 0.001 || !a || !b) continue;
    connectors.push({ id: k.id, x1: a[0], y1: a[1], x2: b[0], y2: b[1], label: k.label, color: k.color, alpha });
  }

  let click: number | null = null;
  for (const cl of c.clicks) if (f >= cl.start && f < cl.end) click = (f - cl.start) / (cl.end - cl.start);

  const cam = v('cam');
  const cur = v('cur');
  const line = scene.narration.lines.find(l => f >= l.start && f < l.end);

  return {
    sceneIndex, sceneId: scene.id, sceneTitle: scene.title, localFrame: f,
    camera: { x: cam[0], y: cam[1], zoom: cam[2] },
    cursor: { x: cur[0], y: cur[1], visible: cur[2] > 0.01, click },
    objects, highlights, annotations, connectors,
    subtitle: line ? line.text : null,
  };
}

// ------------------------------------------------------------------ timeline dokumen

export interface TimelineIndex { offsets: number[]; total: number }

const timelineCache = new WeakMap<Explanation, TimelineIndex>();

export function getTimeline(exp: Explanation): TimelineIndex {
  const hit = timelineCache.get(exp);
  if (hit) return hit;
  const offsets: number[] = [];
  let acc = 0;
  for (const s of exp.scenes) { offsets.push(acc); acc += s.duration; }
  const idx = { offsets, total: acc };
  timelineCache.set(exp, idx);
  return idx;
}

export function locateFrame(exp: Explanation, frame: number): { sceneIndex: number; localFrame: number } {
  const { offsets, total } = getTimeline(exp);
  const f = Math.max(0, Math.min(total - 1, frame));
  let i = offsets.length - 1;
  while (i > 0 && offsets[i] > f) i--;
  return { sceneIndex: i, localFrame: f - offsets[i] };
}

/** Lamanya peralihan antar-scene (frame). Kamera, posisi, dan opasitas dicampur dari akhir scene sebelumnya. */
export const TRANSITION_FRAMES = 14;

const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** Campur dua FrameState (a = akhir scene lama, b = scene baru) dengan k 0..1. Murni & deterministik. */
function blendStates(a: FrameState, b: FrameState, k: number): FrameState {
  const bIds = new Map(b.objects.map(o => [o.id, o] as const));
  const aIds = new Map(a.objects.map(o => [o.id, o] as const));
  const objects: RenderObject[] = b.objects.map(o => {
    const p = aIds.get(o.id);
    if (!p) return { ...o, opacity: o.opacity * k };
    return { ...o, x: mix(p.x, o.x, k), y: mix(p.y, o.y, k), scale: mix(p.scale, o.scale, k), rotation: mix(p.rotation, o.rotation, k), opacity: mix(p.opacity, o.opacity, k) };
  });
  for (const p of a.objects) if (!bIds.has(p.id)) objects.push({ ...p, opacity: p.opacity * (1 - k) });
  objects.sort((x, y) => x.zIndex - y.zIndex);
  const fade = <T extends { alpha: number; id: string }>(old: T[], cur: T[]): T[] => [
    ...old.map(x => ({ ...x, id: `prev:${x.id}`, alpha: x.alpha * (1 - k) })),
    ...cur.map(x => ({ ...x, alpha: x.alpha * k })),
  ];
  return {
    ...b,
    camera: { x: mix(a.camera.x, b.camera.x, k), y: mix(a.camera.y, b.camera.y, k), zoom: mix(a.camera.zoom, b.camera.zoom, k) },
    cursor: a.cursor.visible && b.cursor.visible
      ? { ...b.cursor, x: mix(a.cursor.x, b.cursor.x, k), y: mix(a.cursor.y, b.cursor.y, k) }
      : b.cursor,
    objects,
    highlights: fade(a.highlights, b.highlights),
    annotations: fade(a.annotations, b.annotations),
    connectors: fade(a.connectors, b.connectors),
  };
}

/** Titik masuk tunggal untuk pemutar interaktif DAN renderer video. */
export function evaluateFrame(exp: Explanation, frame: number): FrameState {
  const { sceneIndex, localFrame } = locateFrame(exp, frame);
  const cur = evaluateScene(exp.scenes[sceneIndex], exp.stage, localFrame, sceneIndex);
  if (sceneIndex === 0 || localFrame >= TRANSITION_FRAMES) return cur;
  const prevScene = exp.scenes[sceneIndex - 1];
  const prev = evaluateScene(prevScene, exp.stage, prevScene.duration - 1, sceneIndex - 1);
  return blendStates(prev, cur, ease('easeInOut', localFrame / TRANSITION_FRAMES));
}
