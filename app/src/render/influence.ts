/**
 * Which part of the picture a change to the card can touch (pure, no GL). The kept picture is then drawn anew only there
 * (Renderer.patchScene): the scene of a small rectangle into a small frame, as an export draws a tile, put into the kept one.
 *
 *   layerBox       how far one layer reaches: its paper, its shadows from every lamp, glue squeezed out and pulled threads
 *   changedBoxes   from two states of the card to the places that differ: what moved, where it lay and where it lies
 *   patchRects     from places on the card to rectangles of the picture, with what has to be drawn round them, or null when
 *                  that is no less work than drawing everything
 *
 * A box is never too small (tests/zoom/patch.mjs compares every kind of card with a whole drawing); where it cannot be known how far
 * something reaches the answer is everywhere.
 */
import type { RenderLayer, RigGpu } from './contracts';
import type { GlueTypeId, PeelMark, TapeLayer } from '../model/types';
import type { BuiltPiece } from '../build/types';
import { DUCT_FIB_MAX, DUCT_LONG_FIB_MAX, DUCT_WEFT_MM, tapeSpec } from '../glue/tapeLook';
import { tapeParts, tapePose } from '../glue/tapePose';
import { tapeHand } from '../glue/tapeSkill';
import { castShadowSoftTrim } from './light';
import { EDGE_AO_REACH_MM } from './edgeOcclusion';
import { craftTopMm } from '../craftbox/model';
import { mat3Apply, mat3Invert, mat3Mul, mat3Scale, mat3Translate, type Mat3 } from './glkit';
import { peelReachMm } from './peelBake';
import { sameLayer } from './under';

/** Canvas px: x0, y0, x1, y1. */
export type Box = [number, number, number, number];
const NOWHERE: Box = [Infinity, Infinity, -Infinity, -Infinity];
const EVERYWHERE: Box = [-1e9, -1e9, 1e9, 1e9];

export const join = (a: Box, b: Box): Box => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
export const meets = (a: Box, b: Box): boolean => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
const holds = (a: Box, b: Box): boolean => a[0] <= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] >= b[3];
export const grow = (b: Box, by: number): Box => [b[0] - by, b[1] - by, b[2] + by, b[3] + by];
const around = (m: Mat3, x0: number, y0: number, x1: number, y1: number): Box => {
  const p = [mat3Apply(m, x0, y0), mat3Apply(m, x1, y0), mat3Apply(m, x0, y1), mat3Apply(m, x1, y1)];
  return [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))];
};

/** What the reach of a layer hangs on beside the layer. */
export interface Setting {
  pxPerMm: number;
  cardThickMm: number;
  shadowSoftness: number;
  shadow: Pick<RigGpu['shadow'], 'n' | 'pos' | 'par'>;
  /** How high the most lifted part of a piece stands above the rest of it (mm). */
  liftMm: (p: BuiltPiece) => number;
  /** The project's skill (ladder): the hand of tape laid without one of its own. */
  skill: number;
}

/** Reach (mm) of what a piece's own glue leaves beside it (Renderer.drawPiece): only these leave its outline. Else the hairs of its cut edge. */
const OWN_GLUE_MM: Partial<Record<GlueTypeId, number>> = { 'hot-glue': 12, 'glitter-glue': 12, 'tape-corners': 30 };
const HAIRS_MM = 4;

/** How far (mm) glue from a bottle or a brush reaches beyond half its width (glue/strokes.ts buildStrokeMap: the hand's wander, swollen beads, a pulled thread). */
export function strokeReachMm(glue: GlueTypeId, widthMm: number): number {
  const h = widthMm / 2;
  if (glue === 'hot-glue') return 26;
  if (glue === 'spray') return Math.max(6, 1.2 * h + 21);
  return glue === 'pva' || glue === 'glitter-glue' ? 12 + 3 * h : 6 + h;
}

/** A strip of tape with all it draws beside itself: the quads of glue/gluePass.ts drawTape. */
function tapeBox(l: TapeLayer, toCanvas: Mat3, s: Setting): Box {
  const w = Math.max(1, l.widthMm), len = Math.max(1, l.lengthMm);
  const spec = tapeSpec(l.tape, len, w, l.color, l.pattern, l.seed, l.look.glue?.lift ?? 0.3, tapeHand(l.laid ? l.laid.skill : s.skill));
  const hand = spec.tear !== undefined ? Math.max(0, 3 * spec.tear + (spec.waver ?? 0) + (spec.jag ?? 0) + 0.5 * w * Math.max(...spec.endAngles.map((a) => Math.abs(Math.tan(a)))) - 3) : 0;
  // (8.2: the shadow where it spans a step; 0.8 for the target pixels round it)
  const x = len / 2 + 9 + (l.tape === 'duct' ? DUCT_FIB_MAX + 2 * DUCT_WEFT_MM + 1 : 0) + hand, y = w / 2 + 9 + (l.tape === 'duct' ? DUCT_LONG_FIB_MAX : 0);
  return tapeParts(tapePose(l), w).reduce((b: Box, q) => join(b, around(mat3Mul(toCanvas, q.m), -x, -y, x, y)), NOWHERE);
}

/**
 * The shadows of a piece, every lamp's, in canvas px: the quads of Renderer.drawPiece, but for the height it really has. (A quad is made
 * for 3 mm of lift; the shader throws nothing further than the highest part stands, shaders/shadow.ts u_casterH + u_liftTop. 2.4: how
 * far beyond its half-width a blur can read, its smaller copies included.)
 */
function castBox(m: Mat3, b: Box, topMm: number, s: Setting): Box {
  const inv = mat3Invert(m), k = s.pxPerMm, sh = s.shadow, dh = topMm, soft = castShadowSoftTrim(s.shadowSoftness);
  const psMin = Math.min(Math.hypot(m[0], m[1]), Math.hypot(m[3], m[4]));
  let out = NOWHERE;
  for (let n = 0; n < sh.n; n++) {
    let ox0 = 0, oy0 = 0, ox1 = 0, oy1 = 0;
    for (const [tx, ty] of [[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]]) {
      const [cx, cy] = mat3Apply(m, tx, ty), w = sh.pos[4 * n + 3];
      const d = [sh.pos[4 * n] - (cx / k) * w, sh.pos[4 * n + 1] - (cy / k) * w, sh.pos[4 * n + 2]];
      const dz = Math.max(d[2], 0.12 * Math.hypot(d[0], d[1], d[2]));
      const c = [(-d[0] / dz) * dh * k, (-d[1] / dz) * dh * k];
      const t = [inv[0] * c[0] + inv[3] * c[1], inv[1] * c[0] + inv[4] * c[1]];
      ox0 = Math.min(ox0, t[0]); oy0 = Math.min(oy0, t[1]); ox1 = Math.max(ox1, t[0]); oy1 = Math.max(oy1, t[1]);
    }
    const pen = (((0.12 + dh * Math.max(0.32, sh.par[4 * n]) * soft) * 2.4 + EDGE_AO_REACH_MM) * k) / psMin + 3;
    out = join(out, around(m, b[0] + ox0 - pen, b[1] + oy0 - pen, b[2] + ox1 + pen, b[3] + oy1 + pen));
  }
  return out;
}

/** How far the layer reaches (writing on another piece: see layerBoxes). */
export function layerBox(rl: RenderLayer, s: Setting): Box {
  const l = rl.layer, k = s.pxPerMm;
  if (l.kind === 'glitter') return EVERYWHERE;
  if (l.kind === 'tape') {
    const b = tapeBox(l, mat3Mul(rl.layerMatrix, mat3Scale(k, k)), s);
    const o = rl.ownEdge;
    return o ? join(b, [o.x0, o.y0, o.x0 + o.cell * o.w, o.y0 + o.cell * o.h]) : b;
  }
  if (l.kind === 'glue') {
    let b = NOWHERE;
    for (const st of l.strokes) for (const [x, y] of st.points) b = join(b, grow([x, y, x, y], (st.widthMm / 2 + strokeReachMm(l.glue, st.widthMm)) * k));
    return b[2] < b[0] ? NOWHERE : around(rl.layerMatrix, ...b);
  }
  if (!rl.built) return NOWHERE;
  if (l.kind === 'craft') {
    const c = rl.built.craft;
    if (!c) return NOWHERE;
    const size = Math.abs(l.transform.scale), rest = l.sizeMm * size * k;
    const b = grow(around(rl.layerMatrix, c.x0, c.y0, c.x0 + c.w, c.y0 + c.h), ((craftTopMm(l.craft, l.sizeMm) * size + 1) * 2.5 + 2) * k);
    return join(b, grow([l.transform.x, l.transform.y, l.transform.x, l.transform.y], rest));
  }
  let out = NOWHERE;
  for (const p of rl.built.pieces) {
    const m = mat3Mul(rl.layerMatrix, mat3Translate(p.x, p.y));
    if (p.ink) {
      if (!p.ink.on) out = join(out, grow(around(m, 0, 0, p.width, p.height), 2 * k));
      continue;
    }
    const pad = Math.max(0, Math.min(p.pad, Math.floor(Math.min(p.width, p.height) / 2) - 1));
    const top = s.cardThickMm + rl.baseHeightMm + rl.elevationMm + p.elevationMm + (p.look.paper.thicknessMm ?? p.paper.thicknessMm) + s.liftMm(p);
    out = join(out, grow(around(m, 0, 0, p.width, p.height), (OWN_GLUE_MM[p.look.glue.type] ?? HAIRS_MM) * k));
    out = join(out, castBox(m, [pad, pad, p.width - pad, p.height - pad], top, s));
  }
  return out;
}

/** The box of every layer. Writing on a piece is drawn with that piece: it lies there, and that piece reaches as far as it. */
export function layerBoxes(layers: readonly RenderLayer[], s: Setting): Box[] {
  const boxes = layers.map((rl) => layerBox(rl, s));
  layers.forEach((rl, i) => {
    for (const p of rl.built?.pieces ?? []) {
      const on = p.ink?.on;
      if (!on) continue;
      layers.forEach((host, h) => {
        if (host.layer.id !== on.id || !host.built) return;
        const k = host.built.buildScale, b = 1 / rl.built!.buildScale;
        const m = mat3Mul(mat3Mul(mat3Mul(mat3Mul(host.layerMatrix, mat3Scale(k, k)), Float32Array.from(on.m)), mat3Scale(b, b)), mat3Translate(p.x, p.y));
        const at = grow(around(m, 0, 0, p.width, p.height), 2 * s.pxPerMm);
        boxes[i] = join(boxes[i], at);
        boxes[h] = join(boxes[h], at);
      });
    }
  });
  return boxes;
}

/**
 * Where a layer changes the height of what lies there: paper and craft things. Tape, glue and glitter do not (Renderer.drawScene: a strip
 * only says that it is lit), so tape across tape is no reason to drape the lower one anew.
 */
export function solidBoxes(layers: readonly RenderLayer[], boxes: readonly Box[], pxPerMm: number): Box[] {
  return layers.map((rl, i) => {
    if (rl.layer.kind === 'craft') return boxes[i];
    let out = NOWHERE;
    for (const p of rl.built?.pieces ?? []) if (!p.ink) out = join(out, grow(around(mat3Mul(rl.layerMatrix, mat3Translate(p.x, p.y)), 0, 0, p.width, p.height), 2 * pxPerMm));
    return out;
  });
}

/** A state of the card as far as the picture of its scene hangs on it. */
export interface Held {
  /** Everything beside the layers and the marks where pieces were taken off. */
  base: unknown[];
  peels: readonly PeelMark[] | undefined;
  layers: readonly RenderLayer[];
  boxes: Box[];
  /** Where each layer changes the height of the card (solidBoxes). */
  solids: Box[];
}

/** The marks that one of two cards has and the other has not, as boxes; null: they lie in another order. */
function changedMarks(a: readonly PeelMark[], b: readonly PeelMark[], k: number): Box[] | null {
  if (a === b) return [];
  const inA = new Set(a), inB = new Set(b), common = b.filter((m) => inA.has(m));
  if (a.filter((m) => inB.has(m)).some((m, i) => m !== common[i])) return null;
  let out = [...a.filter((m) => !inB.has(m)), ...b.filter((m) => !inA.has(m))];
  // (which way tape lay across a corner is told from the marks of the other corners)
  const taped = new Set(out.filter((m) => m.glue === 'tape-corners').map((m) => m.layerId));
  if (taped.size) out = [...out, ...[...a, ...b].filter((m) => m.glue === 'tape-corners' && taped.has(m.layerId))];
  return out.map((m) => grow([m.x * k, m.y * k, m.x * k, m.y * k], (peelReachMm(m) + 1.5) * k));
}

/** Drawn the same. (What a strip of tape holds is written on it at the first change of a card that came without: nothing to see, model/tapeHold.ts.) */
function looksSame(a: RenderLayer, b: RenderLayer): boolean {
  if (sameLayer(a, b)) return true;
  const p = a.layer as unknown as Record<string, unknown>, q = b.layer as unknown as Record<string, unknown>;
  return p.kind === 'tape' && sameLayer({ ...a, layer: b.layer }, b) && [...Object.keys(p), ...Object.keys(q)].every((k) => k === 'holds' || p[k] === q[k]);
}

/** The entries of `a` that `b` has not, and those of `b` that `a` has not. As many as can be stay, in the same order: a piece brought to the front is the only one that goes. */
function unlike(a: readonly RenderLayer[], b: readonly RenderLayer[]): { gone: number[]; come: number[] } {
  // (one layer may have several entries: the first belongs to the first, and so on)
  const where = new Map<string, number[]>();
  b.forEach((rl, i) => where.set(rl.layer.id, [...(where.get(rl.layer.id) ?? []), i]));
  const pairs: [number, number][] = [];
  a.forEach((rl, i) => {
    const j = where.get(rl.layer.id)?.shift();
    if (j !== undefined && looksSame(rl, b[j])) pairs.push([i, j]);
  });
  // the longest row of pairs that rises on both sides
  const long: number[] = [], from: number[] = [];
  let end = -1;
  pairs.forEach(([, j], n) => {
    long[n] = 1;
    from[n] = -1;
    for (let m = 0; m < n; m++) if (pairs[m][1] < j && long[m] >= long[n]) (long[n] = long[m] + 1), (from[n] = m);
    if (end < 0 || long[n] > long[end]) end = n;
  });
  const inA = new Set<number>(), inB = new Set<number>();
  for (let n = end; n >= 0; n = from[n]) inA.add(pairs[n][0]), inB.add(pairs[n][1]);
  return { gone: a.map((_, i) => i).filter((i) => !inA.has(i)), come: b.map((_, i) => i).filter((i) => !inB.has(i)) };
}

/**
 * The places where the two cards can look different; null: everywhere. (The caller has compared `base`.)
 */
export function changedBoxes(a: Held, b: Held, pxPerMm: number): Box[] | null {
  const marks = changedMarks(a.peels ?? [], b.peels ?? [], pxPerMm);
  if (!marks) return null;
  const { gone, come } = unlike(a.layers, b.layers);
  const out = [...marks, ...gone.map((i) => a.boxes[i]), ...come.map((i) => b.boxes[i])].filter((q) => q[2] >= q[0]);
  if (!out.length) return out;
  const changed = [...gone.map((i) => a.layers[i]), ...come.map((i) => b.layers[i])];
  // what is one thing from end to end: tape draped over what lies under it, glue pressed flat by what lies on it, a button that rests on
  // its highest point. If the height of the card changes under a part of it all of it may
  const isHot = (rl: RenderLayer) => rl.layer.kind === 'glue' && rl.layer.glue === 'hot-glue';
  const craft = changed.some((rl) => rl.layer.kind === 'craft'), solids = [...gone.map((i) => a.solids[i]), ...come.map((i) => b.solids[i])].filter((q) => q[2] >= q[0]);
  const hots = [...gone.filter((i) => isHot(a.layers[i])).map((i) => a.boxes[i]), ...come.filter((i) => isHot(b.layers[i])).map((i) => b.boxes[i])];
  const whole = b.layers.map((rl) => rl.layer.kind === 'tape' || rl.layer.kind === 'craft' || (rl.layer.kind === 'glue' && rl.layer.glue === 'hot-glue') || !!rl.built?.pieces.some((p) => p.look.glue.type === 'tape-corners'));
  const taken = new Set<number>();
  for (let more = true; more; ) {
    more = false;
    b.layers.forEach((rl, i) => {
      if (taken.has(i) || b.boxes[i][2] < b.boxes[i][0]) return;
      const near = (list: readonly Box[]) => list.some((q) => meets(q, b.boxes[i]));
      // (tape is not pressed flat over a card with something solid on it: glue/tapePress.ts; a piece on hot glue has no glue of its own)
      if (!((whole[i] && ((craft && rl.layer.kind === 'tape') || near(solids) || (isHot(rl) && near(hots)))) || (rl.built && near(hots)))) return;
      taken.add(i);
      // (it may rest higher or lower now, and what drapes over it with it)
      if (rl.layer.kind === 'craft') solids.push(b.solids[i]), (more = true);
      if (!out.some((q) => holds(q, b.boxes[i]))) out.push(b.boxes[i]);
    });
  }
  return out;
}

/** A rectangle of the picture to draw (`draw`: the size of a small frame) and the part of it that is then right (`put`), target px. */
export interface Patch {
  put: Box;
  draw: Box;
}

const size = (b: Box): number => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
/** Sizes of the small frames are rounded up to this: few of them, used again and again. */
export const PATCH_BUCKET = 256;
/** Target px are whole multiples of this from the picture's corner (viewRegion.ts VIEW_ALIGN: the same pixels as the whole). */
const ALIGN = 64;
/** Getting one more patch ready costs about as much as so many pixels (a few ms of a slow computer, whatever its size). */
const PATCH_COSTS_PX = 200_000;

/**
 * Along one side: from `a` to `b` in a small frame wholly inside the picture (`full` long). Where it ends with the picture, what is drawn
 * there ends as in the whole one.
 */
function along(a: number, b: number, full: number): [number, number] {
  const from = Math.max(0, Math.floor(a / ALIGN) * ALIGN), to = Math.min(full, b);
  const long = Math.min(full, Math.ceil((to - from) / PATCH_BUCKET) * PATCH_BUCKET);
  const at = Math.max(0, Math.min(from, Math.floor((full - long) / ALIGN) * ALIGN));
  return [at, at + long];
}

/**
 * The rectangles to draw for `boxes` (canvas px; what reads the scene there is `reach` target px round it) and `strips` (target px, as they
 * are). `toPx`: canvas px -> target px (x * scale + dx, y * scale + dy). Null when all of them together are more than `most` of the picture.
 * `entire` (canvas px): things that have to be in the small frame as a whole when a part of them is put in (how tape drapes is worked out
 * from all that lies under the strip).
 */
export function patchRects(boxes: readonly Box[], toPx: { scale: number; dx: number; dy: number }, pic: { w: number; h: number }, reach: number, most: number, strips: readonly Box[] = [], entire: readonly Box[] = []): Patch[] | null {
  const inside = (b: Box): Box => [Math.max(0, b[0]), Math.max(0, b[1]), Math.min(pic.w, b[2]), Math.min(pic.h, b[3])];
  const all = entire.map((b) => inside([Math.floor(b[0] * toPx.scale + toPx.dx) - 4, Math.floor(b[1] * toPx.scale + toPx.dy) - 4, Math.ceil(b[2] * toPx.scale + toPx.dx) + 4, Math.ceil(b[3] * toPx.scale + toPx.dy) + 4]));
  const wide = (put: Box): Box => {
    const d = all.reduce((q, b) => (meets(b, put) ? join(q, b) : q), grow(put, reach));
    const x = along(d[0], d[2], pic.w), y = along(d[1], d[3], pic.h);
    return [x[0], y[0], x[1], y[1]];
  };
  let puts = [
    ...boxes.map((b): Box => [Math.floor(b[0] * toPx.scale + toPx.dx) - reach, Math.floor(b[1] * toPx.scale + toPx.dy) - reach, Math.ceil(b[2] * toPx.scale + toPx.dx) + reach, Math.ceil(b[3] * toPx.scale + toPx.dy) + reach]),
    ...strips,
  ].map(inside).filter((b) => b[2] > b[0] && b[3] > b[1]);
  // two that are less work as one become one
  for (let again = true; again; ) {
    again = false;
    for (let i = 0; i < puts.length && !again; i++)
      for (let j = i + 1; j < puts.length && !again; j++) {
        const one = join(puts[i], puts[j]);
        if (size(wide(one)) > size(wide(puts[i])) + size(wide(puts[j])) + PATCH_COSTS_PX) continue;
        puts = [...puts.filter((_, n) => n !== i && n !== j), one];
        again = true;
      }
  }
  const out = puts.map((put) => ({ put, draw: wide(put) }));
  return out.reduce((n, p) => n + size(p.draw), 0) > most * pic.w * pic.h ? null : out;
}

/**
 * The picture moved by whole target px (`dx`, `dy`: where the old picture's corner lies in the new one): which part of the new one the old one
 * has (`have`), and the strips it lacks. `edge`: along each side of the old picture (left, top, right, bottom) so much of it is not right.
 */
export function shifted(pic: { w: number; h: number }, dx: number, dy: number, edge: readonly [number, number, number, number]): { have: Box; strips: Box[] } | null {
  const have: Box = [Math.max(0, dx + edge[0]), Math.max(0, dy + edge[1]), Math.min(pic.w, dx + pic.w - edge[2]), Math.min(pic.h, dy + pic.h - edge[3])];
  if (have[2] <= have[0] || have[3] <= have[1]) return null;
  const strips: Box[] = [[0, 0, pic.w, have[1]], [0, have[3], pic.w, pic.h], [0, have[1], have[0], have[3]], [have[2], have[1], pic.w, have[3]]];
  return { have, strips: strips.filter((b) => size(b) > 0) };
}

/** The tiles (at most `w` x `h`) to move `have` in, in the order in which none is overwritten before it was read (new place; the old one is `dx`, `dy` back). */
export function moveOrder(have: Box, dx: number, dy: number, w: number, h: number): Box[] {
  const xs: number[] = [], ys: number[] = [], out: Box[] = [];
  for (let x = have[0]; x < have[2]; x += w) xs.push(x);
  for (let y = have[1]; y < have[3]; y += h) ys.push(y);
  if (dx > 0) xs.reverse();
  if (dy > 0) ys.reverse();
  for (const y of ys) for (const x of xs) out.push([x, y, Math.min(have[2], x + w), Math.min(have[3], y + h)]);
  return out;
}
