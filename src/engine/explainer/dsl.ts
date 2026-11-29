// ==============================================================================
// SEVNEXPLAINER — EXPLANATION DSL (v1.0)
// Format instruksi antara perencana (AI / aturan lokal) dan mesin visual.
// Tidak bergantung pada teknologi render: hanya data. AI tidak pernah menghasilkan kode,
// hanya dokumen yang lolos `parseExplanation` (Zod + pemeriksaan referensi).
// Satuan waktu: FRAME (30 fps). Semua `start` bersifat relatif terhadap awal scene.
// ==============================================================================

import { z } from 'zod';

export const DSL_SCHEMA_VERSION = '1.0' as const;
export const FPS = 30;

const id = z.string().min(1).max(64).regex(/^[A-Za-z0-9_.:-]+$/, 'id hanya boleh huruf/angka/_ . : -');
const frame = z.number().int().min(0).max(60 * 60 * FPS);
const color = z.string().regex(/^#[0-9a-fA-F]{3,8}$/, 'warna harus hex');

export const EASINGS = ['linear', 'easeIn', 'easeOut', 'easeInOut', 'spring'] as const;
export type Easing = (typeof EASINGS)[number];

export const ACTION_TYPES = [
  'camera.focus', 'camera.zoom', 'camera.pan', 'camera.reset',
  'cursor.move', 'cursor.click', 'cursor.point', 'cursor.drag', 'cursor.draw',
  'object.create', 'object.move', 'object.scale', 'object.transform', 'object.remove',
  'layer.create', 'layer.show', 'layer.hide', 'layer.highlight', 'layer.annotate',
  'connector.create', 'connector.remove',
  'animation.play', 'animation.pause', 'animation.transition',
] as const;
export type ActionType = (typeof ACTION_TYPES)[number];

export const LAYER_TYPES = [
  'base', 'highlight', 'annotation', 'connector', 'diagram', 'explanation', 'cursor', 'subtitle',
] as const;
export type LayerType = (typeof LAYER_TYPES)[number];

// ------------------------------------------------------------------ objek & layer

export const ObjectSchema = z.object({
  id,
  kind: z.enum(['text', 'rect']).default('text'),
  layer: id,
  text: z.string().max(400).default(''),
  /** Bacaan kecil di atas teks (furigana), opsional. */
  reading: z.string().max(80).optional(),
  /** Pusat objek dalam koordinat dunia. */
  x: z.number(),
  y: z.number(),
  width: z.number().positive().max(4000).optional(),
  height: z.number().positive().max(4000).optional(),
  fontSize: z.number().min(8).max(400).default(100),
  color: color.default('#f3ead7'),
  opacity: z.number().min(0).max(1).default(1),
  /** Elemen yang bisa dipilih pengguna pada mode eksplorasi. */
  selectable: z.boolean().default(false),
  /** Metadata linguistik (peran, bentuk) untuk tanya-jawab lanjutan. */
  meta: z.record(z.string(), z.string().max(300)).optional(),
});
export type ExplainerObject = z.infer<typeof ObjectSchema>;

export const LayerSchema = z.object({
  id,
  type: z.enum(LAYER_TYPES),
  zIndex: z.number().int().min(0).max(100),
  visible: z.boolean().default(true),
  opacity: z.number().min(0).max(1).default(1),
  /** false = pengguna tidak boleh berinteraksi dengan objek di layer ini. */
  interactive: z.boolean().default(true),
  parent: id.optional(),
});
export type ExplainerLayer = z.infer<typeof LayerSchema>;

// ------------------------------------------------------------------ aksi

const Point = z.object({ x: z.number(), y: z.number() });

export const ActionSchema = z.object({
  id,
  type: z.enum(ACTION_TYPES),
  /** Objek / layer / konektor sasaran (arti bergantung pada tipe). */
  target: id.optional(),
  params: z.record(z.string(), z.unknown()).default({}),
  start: frame,
  duration: frame.default(0),
  easing: z.enum(EASINGS).default('easeInOut'),
  dependsOn: z.array(id).default([]),
});
export type ExplainerAction = z.infer<typeof ActionSchema>;

/** Parameter per tipe aksi (divalidasi terpisah supaya pesan galat jelas). */
const num = z.number().finite();
export const PARAM_SCHEMAS: Partial<Record<ActionType, z.ZodType>> = {
  'camera.focus': z.object({
    targets: z.array(id).optional(), x: num.optional(), y: num.optional(),
    zoom: num.min(0.25).max(6).optional(),
  }).refine(p => (p.targets && p.targets.length > 0) || (p.x !== undefined && p.y !== undefined), 'butuh targets atau x+y'),
  'camera.zoom': z.object({ zoom: num.min(0.25).max(6) }),
  'camera.pan': z.object({ dx: num, dy: num }),
  'camera.reset': z.object({}),
  'cursor.move': Point,
  'cursor.point': z.object({ x: num.optional(), y: num.optional() }),
  'cursor.click': z.object({}),
  'cursor.drag': z.object({ x: num, y: num }),
  'cursor.draw': z.object({ points: z.array(Point).min(2).max(64) }),
  'object.move': Point,
  'object.scale': z.object({ scale: num.min(0.05).max(10) }),
  'object.transform': z.object({
    scale: num.min(0.05).max(10).optional(), rotation: num.min(-360).max(360).optional(),
    opacity: num.min(0).max(1).optional(),
  }),
  'layer.highlight': z.object({ targets: z.array(id).min(1).max(12), color: color.optional() }),
  'layer.annotate': z.object({
    text: z.string().min(1).max(400), x: num, y: num,
    title: z.string().max(80).optional(), color: color.optional(), width: num.min(200).max(1600).optional(),
  }),
  'connector.create': z.object({
    from: id, to: id, label: z.string().max(60).optional(), color: color.optional(),
  }),
};

/** Aksi yang wajib punya `target`. */
const NEEDS_TARGET = new Set<ActionType>([
  'object.create', 'object.move', 'object.scale', 'object.transform', 'object.remove',
  'layer.show', 'layer.hide', 'layer.highlight', 'layer.annotate', 'connector.create', 'connector.remove',
  'cursor.point',
]);

// ------------------------------------------------------------------ scene & dokumen

export const NarrationSchema = z.object({
  /** Baris subtitle/narasi; waktu relatif terhadap scene. */
  lines: z.array(z.object({ start: frame, end: frame, text: z.string().min(1).max(500) })).default([]),
  /** Teks narasi utuh untuk TTS / voice-over (opsional). */
  script: z.string().max(4000).optional(),
});

export const SceneSchema = z.object({
  id,
  title: z.string().max(120).default(''),
  duration: z.number().int().min(1).max(60 * 60 * FPS),
  objects: z.array(ObjectSchema).max(200),
  layers: z.array(LayerSchema).min(1).max(32),
  timeline: z.array(ActionSchema).max(600),
  narration: NarrationSchema.default({ lines: [] }),
});
export type ExplainerScene = z.infer<typeof SceneSchema>;

export const ExplanationSchema = z.object({
  schemaVersion: z.literal(DSL_SCHEMA_VERSION),
  metadata: z.object({
    title: z.string().min(1).max(200),
    language: z.string().min(2).max(8).default('id'),
    subject: z.string().max(40).default('japanese'),
    level: z.string().max(8).optional(),
    /** Asal rencana: aturan lokal atau model AI. Untuk audit & versi. */
    source: z.enum(['local-rules', 'ai']).default('local-rules'),
  }),
  stage: z.object({
    width: z.number().int().min(320).max(7680).default(1920),
    height: z.number().int().min(180).max(4320).default(1080),
    background: color.default('#14161f'),
  }),
  assets: z.array(z.object({ id, type: z.string().max(20), uri: z.string().max(500) })).default([]),
  scenes: z.array(SceneSchema).min(1).max(60),
});
export type Explanation = z.infer<typeof ExplanationSchema>;

// ------------------------------------------------------------------ validasi lengkap

export interface ParseResult {
  ok: boolean;
  explanation?: Explanation;
  /** Pesan galat terbaca manusia/AI (cocok untuk putaran "repair"). */
  errors: string[];
}

function sceneIntegrity(scene: ExplainerScene, errors: string[]) {
  const where = `scene ${scene.id}`;
  const layerIds = new Set<string>();
  for (const l of scene.layers) {
    if (layerIds.has(l.id)) errors.push(`${where}: layer ganda "${l.id}"`);
    layerIds.add(l.id);
  }
  for (const l of scene.layers) if (l.parent && !layerIds.has(l.parent)) errors.push(`${where}: parent layer "${l.parent}" tidak ada`);

  const objIds = new Set<string>();
  for (const o of scene.objects) {
    if (objIds.has(o.id)) errors.push(`${where}: objek ganda "${o.id}"`);
    objIds.add(o.id);
    if (!layerIds.has(o.layer)) errors.push(`${where}: objek "${o.id}" memakai layer "${o.layer}" yang tidak ada`);
  }

  const actionIds = new Map<string, ExplainerAction>();
  for (const a of scene.timeline) {
    if (actionIds.has(a.id)) errors.push(`${where}: aksi ganda "${a.id}"`);
    actionIds.set(a.id, a);
  }

  const connectorIds = new Set<string>();
  for (const a of scene.timeline) {
    const at = `${where} aksi "${a.id}" (${a.type})`;
    if (NEEDS_TARGET.has(a.type) && !a.target) errors.push(`${at}: butuh target`);
    const schema = PARAM_SCHEMAS[a.type];
    if (schema) {
      const r = schema.safeParse(a.params);
      if (!r.success) errors.push(`${at}: params tidak valid (${r.error.issues.map(i => `${i.path.join('.') || 'params'} ${i.message}`).join('; ')})`);
    }
    if (a.start + a.duration > scene.duration) errors.push(`${at}: berakhir di frame ${a.start + a.duration}, melewati durasi scene (${scene.duration})`);

    if (a.type.startsWith('object.') && a.target && !objIds.has(a.target)) errors.push(`${at}: objek "${a.target}" tidak ada`);
    if ((a.type === 'layer.show' || a.type === 'layer.hide') && a.target && !layerIds.has(a.target)) errors.push(`${at}: layer "${a.target}" tidak ada`);
    if (a.type === 'camera.focus' && Array.isArray((a.params as { targets?: string[] }).targets)) {
      for (const t of (a.params as { targets: string[] }).targets) if (!objIds.has(t)) errors.push(`${at}: objek fokus "${t}" tidak ada`);
    }
    if (a.type === 'layer.highlight' && Array.isArray((a.params as { targets?: string[] }).targets)) {
      for (const t of (a.params as { targets: string[] }).targets) if (!objIds.has(t)) errors.push(`${at}: objek sorot "${t}" tidak ada`);
    }
    if (a.type === 'connector.create') {
      const p = a.params as { from?: string; to?: string };
      if (p.from && !objIds.has(p.from)) errors.push(`${at}: objek asal "${p.from}" tidak ada`);
      if (p.to && !objIds.has(p.to)) errors.push(`${at}: objek tujuan "${p.to}" tidak ada`);
      if (a.target) connectorIds.add(a.target);
    }
    if (a.type === 'connector.remove' && a.target && !connectorIds.has(a.target)) errors.push(`${at}: konektor "${a.target}" belum dibuat`);
    if (a.type === 'cursor.point' && a.target && !objIds.has(a.target)) errors.push(`${at}: objek "${a.target}" tidak ada`);
    for (const d of a.dependsOn) if (!actionIds.has(d)) errors.push(`${at}: dependsOn "${d}" tidak ada`);
  }

  // Siklus dependensi
  const state = new Map<string, 0 | 1 | 2>();
  const visit = (aid: string, path: string[]): void => {
    if (state.get(aid) === 2) return;
    if (state.get(aid) === 1) { errors.push(`${where}: siklus dependensi ${[...path, aid].join(' -> ')}`); return; }
    state.set(aid, 1);
    for (const d of actionIds.get(aid)?.dependsOn ?? []) if (actionIds.has(d)) visit(d, [...path, aid]);
    state.set(aid, 2);
  };
  for (const aid of actionIds.keys()) visit(aid, []);

  for (const line of scene.narration.lines) {
    if (line.end <= line.start) errors.push(`${where}: baris narasi dengan end <= start`);
    if (line.end > scene.duration) errors.push(`${where}: narasi melewati durasi scene`);
  }
}

/** Validasi struktur (Zod) lalu integritas referensi. Tidak melempar galat. */
export function parseExplanation(input: unknown): ParseResult {
  const r = ExplanationSchema.safeParse(input);
  if (!r.success) {
    return {
      ok: false,
      errors: r.error.issues.map(i => `${i.path.join('.') || '(root)'}: ${i.message}`).slice(0, 40),
    };
  }
  const errors: string[] = [];
  const sceneIds = new Set<string>();
  for (const s of r.data.scenes) {
    if (sceneIds.has(s.id)) errors.push(`scene ganda "${s.id}"`);
    sceneIds.add(s.id);
    sceneIntegrity(s, errors);
  }
  if (errors.length) return { ok: false, errors: errors.slice(0, 40) };
  return { ok: true, explanation: r.data, errors: [] };
}

/** Versi yang melempar galat; untuk kode internal yang menghasilkan DSL sendiri. */
export function assertExplanation(input: unknown): Explanation {
  const r = parseExplanation(input);
  if (!r.ok || !r.explanation) throw new Error(`DSL tidak valid:\n${r.errors.join('\n')}`);
  return r.explanation;
}
