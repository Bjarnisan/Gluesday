/**
 * Hot glue across cut-outs at different heights (GLU-162). RENDERED pictures only.
 *   hot-glue-cross   a line over two overlapping pieces and one on foam pads, a line over a heart's round edge, a dab.
 *     &skill=0..1, &over=0 (as a card saved before this: today's glue), &lay=edge,two,... (pieces laid on the glue), &bridge=0 (as saved before those were pressed over edges), &foot=0 (as a card saved before the foot went by its paper), &shade=0 (before it threw a shadow), &pp=construction (the pieces' paper), &w=4 (bead width), &seed,
 *     &flat=1: a line and a dab wholly on a flat piece, on a piece on foam pads and on the bare card; &on=1: a piece laid on them too,
 *     &cols=f1e6c8,c8372d,e8b23a,3b63b0 (the pieces' colours in turn), &rig=warm-evening (a ready light), &light=own (the light a card starts with),
 *     &as=standard|three|photo|low|table (low: a photo from low and close; table: as the program's own window takes it, shot &shot), &tilt, &yaw, &ax, &ay, &span, &px, &samples
 */
import type { SceneFn } from '../main';
import { captureFinish, captureFor } from '../../model/capture';
import { createGlueLayer, createProject, createShapeLayer } from '../../model/factory';
import { getPaperType } from '../../model/papers';
import { presetLighting } from '../../model/scene';
import type { GlueTypeId, PaperTypeId, Project, ShapeKind, Vec2 } from '../../model/types';

const DPI = 300;
const mm = (v: number) => Math.round((v * DPI) / 25.4);
const num = (q: URLSearchParams, k: string, d: number): number => {
  const v = q.get(k);
  return v === null ? d : parseFloat(v);
};

/** Pieces laid on the glue (&lay): width, height, x, y of the middle, rotation, on foam pads. */
const LAID: Record<string, [number, number, number, number, number, boolean?][]> = {
  edge: [[10, 10, 13, 13, 0.12]], // half on the cream piece, half on the card
  two: [[10, 10, 31, 14, -0.1]], // over the cream and the red piece
  foam: [[10, 10, 54, 14.5, 0.08]], // over the edge of the piece on foam pads
  bridge: [[18, 9, 49, 14.5, 0.03]], // from the red piece over bare card onto the one on foam pads
  heart: [[9, 9, 25, 33, 0.2]], // over the edge of the heart
  pads: [[9, 9, 14, 13.5, 0.1, true]], // on foam pads across an edge
  twice: [[8, 9, 13.5, 13, 0.12], [8, 9, 43.5, 14.5, -0.15]], // two on one bead
  brim: [[14, 9, 76, 15, 0.05]], // half over the card's own edge
};

export function crossCard(q: URLSearchParams): Project {
  const skill = num(q, 'skill', 0.5), p = createProject({ styleId: q.get('style') ?? 'kindergarten' });
  p.canvas = { widthPx: mm(80), heightPx: mm(46), dpi: DPI, presetId: 'custom' };
  p.id = 'scene_glue_cross';
  const bg = (q.get('bg') ?? 'construction') as PaperTypeId;
  p.background = { ...p.background, color: q.get('bgc') ?? (bg === 'construction' ? '#2f6d3f' : getPaperType(bg).baseColor), imageAssetId: null, paper: { ...p.background.paper, type: bg, tint: null } };
  p.finish = captureFinish(captureFor('clean'), false);
  // (&rig=warm-evening: a ready light of the program; &light=own: the light the card starts with)
  if (q.get('rig')) p.lighting = presetLighting(q.get('rig')!);
  else if (q.get('light') !== 'own') p.lighting = { ...p.lighting, azimuthDeg: 125, elevationDeg: num(q, 'el', 50), softness: 0.5, ambient: 0.4, intensity: 1 };
  const cols = q.get('cols')?.split(',') ?? [];
  let turn = 0;
  const piece = (id: string, shape: ShapeKind, plain: string, w: number, h: number, x: number, y: number, rot: number, seed: number, glue: GlueTypeId = 'glue-stick', paper: PaperTypeId = (q.get('pp') ?? 'cardstock') as PaperTypeId): void => {
    const own = cols[turn++], s = createShapeLayer(p, shape, own ? `#${own}` : plain);
    s.id = id;
    s.width = mm(w);
    s.height = mm(h);
    s.seed = seed;
    s.transform = { ...s.transform, x: mm(x), y: mm(y), rotation: rot };
    s.look = {
      cut: { ...s.look.cut, tool: 'scissors', skill: 0.75, marginMm: 0 },
      paper: { ...s.look.paper, type: paper, printMode: 'auto', wrinkle: 0, aging: 0 },
      glue: { ...s.look.glue, type: glue, amount: 0.3, mess: 0 },
    };
    p.layers.push(s);
  };
  const flat = q.get('flat') === '1';
  if (flat && q.get('pieces') !== '0') {
    piece('flat-a', 'rect', '#f1e6c8', 36, 20, 20, 12, 0.02, 11);
    piece('flat-b', 'rect', '#e8b23a', 36, 20, 59, 12, -0.02, 13, 'foam-pads');
  } else if (!flat && q.get('pieces') !== '0') {
    piece('cross-a', 'rect', '#f1e6c8', 20, 20, 23, 14, 0.05, 11);
    piece('cross-b', 'rect', '#c8372d', 14, 16, 37, 14, -0.09, 12);
    piece('cross-c', 'rect', '#e8b23a', 12, 18, 60, 14, 0.03, 13, 'foam-pads');
    piece('cross-d', 'heart', '#3b63b0', 18, 17, 26, 35, 0.1, 14);
  }
  const l = createGlueLayer(p), pt = (x: number, y: number): Vec2 => [mm(x), mm(y)];
  l.id = 'cross-glue';
  l.glue = 'hot-glue';
  l.seed = num(q, 'seed', 46);
  l.laid = { v: 1, skill, ...(q.get('over') === '0' ? {} : { over: 1 }), ...(q.get('bridge') === '0' || q.get('over') === '0' ? {} : { bridge: 1 }), ...(q.get('meet') === '0' ? {} : { meet: 1 }), ...(q.get('foot') === '0' ? {} : { foot: 1 }), ...(q.get('shade') === '0' || q.get('foot') === '0' ? {} : { shade: 1 }) } as typeof l.laid;
  const w = num(q, 'w', 4);
  l.strokes = [
    { points: [pt(7, 13), pt(73, 15)], widthMm: w },
    { points: [pt(8, 38), pt(24, 33), pt(44, 36)], widthMm: w },
    { points: [pt(66, 34)], widthMm: w },
  ];
  // (under a piece: further in, so that what is squeezed out stays on the piece below)
  const on = q.get('on') === '1';
  if (flat) l.strokes = [...(on ? [[10, 10, 27, 10], [14, 15.5], [49, 10, 66, 10], [54, 15.5]] : [[6, 9, 28, 10], [14, 17], [46, 9, 68, 10], [54, 17]]), [8, 32, 30, 33], [38, 32]].map((v) => ({ points: v.length > 2 ? [pt(v[0], v[1]), pt(v[2], v[3])] : [pt(v[0], v[1])], widthMm: w }));
  // (&one=1: only the long line over the pieces)
  if (q.get('one') === '1') { l.strokes = l.strokes.slice(0, 1); p.layers = p.layers.filter((x) => x.id !== 'cross-d'); }
  if (q.get('strokes') !== '0') p.layers.push(l);
  if (flat && on) { piece('on-a', 'rect', '#3b63b0', 9, 9, 22, 11, 0.1, 21); piece('on-b', 'rect', '#c8372d', 9, 9, 62, 11, 0.1, 22); }
  // (&lay=name,...: pieces laid ON the glue of the card with steps, GLU-168; &oc=rrggbb their colour, &off=x,y moves them (mm))
  const [ox, oy] = (q.get('off') ?? '0,0').split(',').map(Number), oc = `#${q.get('oc') ?? '7a4fa3'}`;
  for (const name of q.get('lay')?.split(',') ?? []) {
    const at = LAID[name];
    if (at) at.forEach(([w, h, x, y, rot, foam], i) => piece(`on-${name}${i}`, 'rect', oc, w, h, x + ox, y + oy, rot, 31 + i, foam ? 'foam-pads' : 'glue-stick'));
  }
  return p;
}

export const scenes: Record<string, SceneFn> = {
  async 'hot-glue-cross'(q) {
    const as = q.get('as') ?? 'standard', p = crossCard(q);
    if (as !== 'photo' && as !== 'low' && as !== 'table') return [{ label: `RENDERED ${as}, hot glue across pieces, skill ${q.get('skill') ?? 0.5}`, project: p }];
    (globalThis as { __gluePlain?: boolean }).__gluePlain = q.get('plain') === '1';
    const stage = document.getElementById('stage')!;
    const { openStudio } = await import('../../raytrace/photo/session');
    const { ANGLES } = await import('../../raytrace/photo/camera');
    const studio = await openStudio(p), width = Math.round(num(q, 'px', 1400)), height = Math.round(width * (as === 'photo' ? 46 / 80 : as === 'table' ? 0.75 : 0.5));
    const close = { ...ANGLES.find((a) => a.id === 'close')!, yaw: num(q, 'yaw', -14), tilt: num(q, 'tilt', 62), at: [num(q, 'ax', 0.4), num(q, 'ay', 0.3)] as [number, number], span: num(q, 'span', 0.6), blur: 0.0008 };
    // (table: shot number &shot, taken as the program's own window takes it)
    const px = as === 'table' ? await studio.take(ANGLES[0], { width, height, samples: Math.round(num(q, 'samples', 64)), take: { n: Math.round(num(q, 'shot', 0)), words: [] } }, {}) : await studio.take(as === 'photo' ? ANGLES.find((a) => a.id === 'card')! : close, { width, height, samples: Math.round(num(q, 'samples', 64)) }, {});
    studio.close();
    const c = document.createElement('canvas');
    c.width = px.width;
    c.height = px.height;
    c.id = 'photo';
    c.style.cssText = 'display:block;margin:10px';
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0);
    stage.appendChild(c);
    return [];
  },
};
