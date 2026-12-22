/**
 * EXPERIMENT (exp/crayon):
 *   crayon-media  the four media on printer, construction and watercolour paper (skill=, el=, only=<paper>)
 *   crayon-painted  strokes over a painted picture and a painted colour on watercolour paper, and on the bare paper beside them
 *   crayon-card   a whole card: drawings and handwriting among cut paper pieces (skill=, el=)
 */
import type { SceneFn } from '../main';
import { packStroke } from '../../build/drawing';
import { createImageLayer, createProject, createShapeLayer, createTextLayer } from '../../model/factory';
import { samplePhoto } from '../testImages';
import type { Layer, PaperTypeId, Project } from '../../model/types';
import type { Marks, MarkStroke } from '../../build/marks/types';
import { writeText } from '../../fonts/handwriting/write';

/** One line of handwriting with its left end on the baseline at (x, y). */
function write(text: string, x: number, y: number, capMm: number, o: { tool: MarkStroke['tool']; color: string; widthMm: number; skill: number; seed: number }): MarkStroke[] {
  const w = writeText({ text, tool: o.tool, sizeMm: capMm, skill: o.skill, handSeed: 7, seed: o.seed, maxWidthMm: 1000, align: 'left', letterSpacing: 0, lineSpacing: 1.35, wonkiness: 0.4, colorOf: () => o.color });
  return w.strokes.map((s) => ({ ...s, widthMm: o.widthMm, points: s.points.map(([px, py, ...r]) => [px + x - w.box[0], py + y - capMm / 2, ...r]) }));
}

const mm = (v: number) => Math.round((v * 300) / 25.4);
const AZ = 125;

function card(id: string, w: number, h: number, bg: string, el: number): Project {
  const p = createProject({ styleId: 'cartoon' });
  p.canvas = { widthPx: mm(w), heightPx: mm(h), dpi: 300, presetId: 'custom' };
  p.id = `scene_${id}`;
  p.background = { ...p.background, color: bg, paper: { ...p.background.paper, type: 'cardstock', tint: null } };
  p.finish = { mode: 'clean', vignette: 0, grain: 0, showSurface: false };
  p.lighting = { ...p.lighting, azimuthDeg: AZ, elevationDeg: el, softness: 0.3, ambient: 0.4, intensity: 1 };
  delete p.lighting.rig;
  return p;
}

/** Stroke points are written from the layer's top-left corner; marks are stored from its centre. */
const fromCorner = (strokes: MarkStroke[], w: number, h: number): Marks => ({
  strokes: strokes.map((s) => ({ ...s, points: s.points.map(([x, y, ...p]) => [x - w / 2, y - h / 2, ...p]) })),
  azimuthDeg: AZ,
});

function piece(p: Project, shape: 'rect' | 'star' | 'tree' | 'circle' | 'heart', color: string, paper: PaperTypeId, x: number, y: number, w: number, h: number, rot = 0, marks?: MarkStroke[]): Layer {
  const l = createShapeLayer(p, shape as never, color);
  l.width = mm(w);
  l.height = mm(h);
  l.transform = { ...l.transform, x: mm(x), y: mm(y), rotation: rot, scale: 1 };
  (l as { grainAngle?: number }).grainAngle = 0;
  l.look = {
    cut: { ...l.look.cut, tool: 'scissors', skill: shape === 'rect' && w > 60 ? 0.85 : 0.55, marginMm: 0 },
    paper: { ...l.look.paper, type: paper, tint: null, printMode: 'none', wrinkle: 0, aging: 0, marks: marks ? fromCorner(marks, w, h) : undefined },
    glue: { ...l.look.glue, type: 'glue-stick', amount: 0.4, mess: 0, lift: 0 },
  };
  p.layers.push(l);
  return l;
}

/** Back-and-forth colouring inside an ellipse, as a child scrubs (one continuous stroke). */
function scribble(tool: MarkStroke['tool'], color: string, widthMm: number, cx: number, cy: number, rx: number, ry: number, angle: number, spacing: number, skill: number, seed = 3): MarkStroke {
  const pts: number[][] = [];
  const c = Math.cos(angle), s = Math.sin(angle);
  let dir = 1;
  for (let v = -ry + spacing * 0.4; v <= ry - spacing * 0.3; v += spacing) {
    const half = rx * Math.sqrt(Math.max(0, 1 - (v / ry) * (v / ry)));
    const jit = Math.sin(v * 3.1 + seed) * (1 - skill) * 2;
    for (const [u, dv] of [[-half * dir, 0], [0, spacing * 0.25], [half * dir + jit, spacing * 0.5]]) {
      pts.push([cx + u * c - (v + dv) * s, cy + u * s + (v + dv) * c]);
    }
    dir = -dir;
  }
  return { tool, color, widthMm, points: pts, skill, seed };
}

const line = (tool: MarkStroke['tool'], color: string, widthMm: number, points: number[][], skill: number, seed = 1): MarkStroke => ({ tool, color, widthMm, points, skill, seed });

function starPts(cx: number, cy: number, r: number): number[][] {
  const out: number[][] = [];
  for (let i = 0; i <= 5; i++) {
    const a = -Math.PI / 2 + (i * 4 * Math.PI) / 5;
    const p = [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    out.push(p, p);
  }
  return out;
}

/** The same test drawing for every paper: rows crayon, felt-tip, pencil, poster paint. */
function swatches(skill: number): MarkStroke[] {
  const out: MarkStroke[] = [];
  // crayon: a scrubbed patch, a single line and a star
  out.push(scribble('crayon', '#c8202c', 2.6, 17, 13, 13, 9, -0.6, 1.9, skill, 5));
  out.push(line('crayon', '#1f7a3a', 2.4, [[34, 18], [40, 8], [46, 17], [52, 7], [57, 15]], skill, 9));
  out.push(line('crayon', '#1c4aa8', 2.2, starPts(70, 13, 8), skill, 11));
  // felt-tip: a filled patch with overlap, writing, crossing lines
  out.push(scribble('felt', '#1b8fc4', 2.4, 17, 32, 13, 8, 0.1, 1.9, skill, 7));
  out.push(...write('Grandma', 34, 36, 8, { tool: 'felt', color: '#c01c6a', widthMm: 1.3, skill, seed: 21 }));
  // coloured pencil: shading and a line
  out.push(scribble('pencil', '#7a3cb0', 1.1, 17, 51, 13, 8, -0.9, 0.85, skill, 13));
  out.push(line('pencil', '#8a4a18', 0.9, [[33, 54], [39, 46], [45, 54], [51, 46], [57, 54]], skill, 15));
  out.push(...write('love', 61, 55, 8, { tool: 'pencil', color: '#2a2a80', widthMm: 0.9, skill, seed: 31 }));
  // poster paint: two dabs and a sweep
  out.push(line('poster', '#e8b400', 6, [[6, 70], [16, 66], [30, 69]], skill, 17));
  out.push(line('poster', '#d8381c', 5, [[36, 69], [46, 65], [56, 71], [70, 66]], skill, 19));
  return out;
}

export const scenes: Record<string, SceneFn> = {
  /** A drawing layer (as drawn by hand in the program): the four pens filling and lining. az= turns the lamp. */
  'crayon-draw'(q) {
    const skill = parseFloat(q.get('skill') ?? '0.5');
    const p = card(`draw_${q.get('az') ?? AZ}`, 100, 70, '#f6f2e8', parseFloat(q.get('el') ?? '35'));
    p.lighting.azimuthDeg = parseFloat(q.get('az') ?? String(AZ));
    const l = createTextLayer(p, ' ');
    const strokes = [
      scribble('crayon', '#c8202c', 4, 16, 20, 13, 16, -1.1, 2.6, skill, 5),
      line('crayon', '#c8202c', 4, [[5, 48], [14, 42], [24, 52], [30, 44]], skill, 6),
      scribble('felt', '#1b8fc4', 1.8, 39, 20, 11, 16, -1.0, 1.5, skill, 7),
      line('felt', '#1b8fc4', 1.4, [[30, 56], [38, 49], [48, 60], [52, 50]], skill, 8),
      scribble('pencil', '#1f7a3a', 1, 63, 20, 11, 16, -1.1, 0.95, skill, 9),
      line('pencil', '#1f7a3a', 1, [[55, 48], [63, 42], [72, 52], [76, 44]], skill, 10),
      scribble('poster', '#e8a400', 5, 87, 20, 10, 16, -1.4, 3.8, skill, 11),
      line('poster', '#e8a400', 5, [[80, 56], [87, 49], [95, 58]], skill, 12),
      // crayon over the dry paint
      line('crayon', '#1c3f94', 4, [[76, 14], [86, 24], [97, 17]], skill, 13),
    ].map((s) => packStroke(s.tool, s.color, s.widthMm, s.points.map(([x, y]) => [x - 50, y - 35]), skill, s.seed ?? 1));
    Object.assign(l, { id: 'draw', seed: 9, text: '', written: { v: 1, tool: 'crayon', strokes } });
    l.transform = { ...l.transform, x: mm(50), y: mm(35), rotation: 0, scale: 1 };
    // a cut square and star under the drawing (the drawing goes over pieces too)
    piece(p, 'rect', '#f4f2ea', 'construction', 40, 38, 30, 40, 0.08);
    piece(p, 'star', '#2c5c9e', 'construction', 80, 40, 34, 34, -0.1);
    p.layers.push(l);
    return p;
  },

  'crayon-media'(q) {
    const skill = parseFloat(q.get('skill') ?? '0.45');
    const el = parseFloat(q.get('el') ?? '35');
    const only = q.get('only');
    const papers: [PaperTypeId, string][] = [['printer', '#f8f8f4'], ['construction', q.get('cons') ?? '#e9d9a8'], ['watercolor', '#f7f3e8']];
    return papers
      .filter(([t]) => !only || only === t)
      .map(([type, color]) => {
        const p = card(`crayon_${type}`, 86, 82, '#8a8f98', el);
        piece(p, 'rect', color, type, 43, 41, 82, 78, 0, swatches(skill));
        return { label: type, project: p };
      });
  },

  async 'crayon-painted'(q) {
    const skill = parseFloat(q.get('skill') ?? '0.5');
    const p = card('crayon_painted', 150, 100, '#8a8f98', parseFloat(q.get('el') ?? '35'));
    const a = await samplePhoto('dog-corgi.jpg');
    if (!a) throw new Error('no sample picture');
    p.assets[a.image.id] = a.image;
    const w = a.image.width ?? 900, h = a.image.height ?? 1350;
    const pic = createImageLayer(p, { sourceAssetId: a.image.id, maskAssetId: null, crop: { x: 0, y: 0, w, h }, fitFraction: 0.9 });
    pic.sourceScale = mm(88) / h;
    pic.transform = { ...pic.transform, x: mm(35), y: mm(50), rotation: 0, scale: 1 };
    const over = (cw: number, ch: number): Marks => fromCorner([
      line('crayon', '#c8202c', 2.4, [[6, 12], [cw * 0.35, 6], [cw * 0.65, 13], [cw - 6, 7]], skill, 5),
      line('felt', '#1c4aa8', 1.4, [[6, ch * 0.5], [cw * 0.5, ch * 0.46], [cw - 6, ch * 0.52]], skill, 7),
      line('pencil', '#2a2a80', 0.9, [[6, ch * 0.7], [cw * 0.5, ch * 0.66], [cw - 6, ch * 0.72]], skill, 9),
      line('poster', '#e8b400', 4, [[8, ch - 8], [cw * 0.5, ch - 11], [cw - 8, ch - 7]], skill, 11),
    ], cw, ch);
    pic.look = {
      cut: { ...pic.look.cut, tool: 'scissors', skill, marginMm: 0 },
      paper: { ...pic.look.paper, type: 'watercolor', tint: null, printMode: 'auto', wrinkle: 0, aging: 0, marks: over((88 * w) / h, 88) },
      glue: { ...pic.look.glue, type: 'glue-stick', amount: 0.4, mess: 0, lift: 0 },
    };
    p.layers.push(pic);
    for (const [k, mode] of (['inkjet', 'none'] as const).entries()) {
      const s = piece(p, 'rect', mode === 'none' ? '#f7f3e8' : '#5a9bc4', 'watercolor', 110, 27 + k * 46, 66, 42);
      s.look = { ...s.look, paper: { ...s.look.paper, printMode: mode, marks: over(66, 42) } };
    }
    return p;
  },

  'crayon-card'(q) {
    const skill = parseFloat(q.get('skill') ?? '0.3');
    const el = parseFloat(q.get('el') ?? '38');
    const p = card('crayon_card', 127, 178, '#f4efe2', el);
    // a white sheet with "To Grandma" and a felt-tip border of dots
    piece(p, 'rect', '#f8f8f4', 'printer', 63, 27, 104, 34, -0.03, [
      ...write('To Grandma', 9, 22, 10.5, { tool: 'felt', color: '#c4141f', widthMm: 1.7, skill, seed: 41 }),
      line('crayon', '#1f7a3a', 2.6, [[10, 29], [30, 27], [55, 29.5], [80, 27.5], [95, 29]], skill, 43),
    ]);
    // sky drawing on the card itself is carried by a thin full-size sheet
    piece(p, 'rect', '#2c5c9e', 'construction', 40, 100, 62, 86, 0.04, [
      line('crayon', '#f4f2ea', 2.4, starPts(12, 14, 6), skill, 51),
      line('crayon', '#ffd21c', 2.6, starPts(48, 10, 7), skill, 53),
      line('crayon', '#f4f2ea', 2.4, starPts(52, 36, 4.5), skill, 55),
      scribble('crayon', '#f4f2ea', 3, 31, 77, 34, 9, 0.02, 2.4, skill, 57),
      line('poster', '#f6f4ee', 3, [[9, 32], [10, 33]], skill, 59),
      line('poster', '#f6f4ee', 3, [[24, 22], [25, 22.5]], skill, 60),
      line('poster', '#f6f4ee', 2.6, [[46, 56], [46.5, 57]], skill, 61),
    ]);
    piece(p, 'tree', '#2f7a45', 'construction', 40, 103, 46, 62, -0.05, [
      line('crayon', '#f4d21c', 2, [[9, 28], [18, 33], [30, 32], [37, 27]], skill, 63),
      line('crayon', '#e8382c', 2.2, [[5, 46], [17, 51], [31, 50], [42, 44]], skill, 64),
      line('poster', '#e02018', 4.5, [[16, 24], [16.8, 25]], skill, 65),
      line('poster', '#f2b20a', 4.5, [[29, 38], [30, 38.5]], skill, 66),
      line('poster', '#e02018', 4.5, [[13, 43], [13.6, 44]], skill, 67),
      line('poster', '#f2b20a', 4.5, [[25, 17], [26, 17.6]], skill, 68),
    ]);
    piece(p, 'star', '#e8b23a', 'construction', 39, 66, 20, 20, 0.12);
    // a watercolour-paper square with a child's drawing: house, sun, grass
    piece(p, 'rect', '#f7f3e8', 'watercolor', 97, 87, 46, 56, -0.07, [
      scribble('crayon', '#f2b20a', 2.2, 35, 11, 6, 6, 0.5, 1.6, skill, 71),
      ...[0, 1, 2, 3, 4, 5].map((i) => {
        const a = i * 1.05 + 0.3;
        return line('crayon', '#f08c0a', 1.6, [[35 + 8 * Math.cos(a), 11 + 8 * Math.sin(a)], [35 + 11.5 * Math.cos(a), 11 + 11.5 * Math.sin(a)]], skill, 72 + i);
      }),
      line('felt', '#181818', 1.1, [[10, 45], [10, 28], [10, 28], [30, 28], [30, 28], [30, 45], [30, 45], [10, 45]], skill, 80),
      scribble('crayon', '#c8202c', 2, 20, 22.5, 11, 5.5, 0, 1.5, skill, 81),
      line('felt', '#181818', 1.1, [[8, 28], [20, 16], [20, 16], [32, 28]], skill, 82),
      scribble('pencil', '#1c4aa8', 1.2, 20, 39, 3.5, 5.5, 1.4, 0.9, skill, 83),
      scribble('crayon', '#2a8c34', 2.4, 23, 50, 21, 4.5, -0.04, 1.6, skill, 84),
    ]);
    // the message, in three tools on plain paper
    piece(p, 'rect', '#f8f8f4', 'printer', 72, 154, 96, 36, 0.025, [
      ...write('Merry Christmas', 6, 15, 7.5, { tool: 'crayon', color: '#14632c', widthMm: 1.8, skill, seed: 91 }),
      ...write('love from me', 34, 29, 6.5, { tool: 'pencil', color: '#3a2a70', widthMm: 0.85, skill, seed: 111 }),
    ]);
    piece(p, 'heart', '#c8262c', 'construction', 19, 164, 15, 14, -0.2);
    return p;
  },
};
