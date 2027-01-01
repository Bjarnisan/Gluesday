/**
 * A strip of tape round a hole of version 2 (docs/HOLES.md). Tape has no way of its own: it sticks to the sheet, goes down into its dent, and gives way
 * where that sheet burst. Tape of paper (masking, washi) tears there too, short and crisp, and a little of it is pulled in over the rim; plastic
 * (clear, electrical, duct) stretches before it breaks, so its hole is smaller and rounder, with a smooth lip that is drawn in. A punch cuts all of them.
 *
 * Every view uses this one form: its outline is cut out of the strip (build/tapeHoles.ts), its light is painted on it (holes/tapeLight.ts), and in a photo
 * the strip itself goes down with the paper (raytrace/shape/pokedTape.ts). Pure and seeded.
 */
import { fbm2D } from '../geometry/noise';
import { groupIndex } from '../model/groups';
import { getPaperType } from '../model/papers';
import type { Poke } from '../model/pokes';
import type { Project, TapeKind, TapeLayer } from '../model/types';
import { mulberry32 } from '../util/random';
import { resolveLook } from '../model/look';
import { cardGrain } from './drawn';
import { holeForm, normalsOf, shag, type HoleForm, type Net } from './form';
import { outlineOf } from './lightForm';
import { turnBetween } from './shape';
import { grainOf, shapeIn, sheetOf, type FormShape } from './sheetOf';
import type { HoleStamp } from './stamp';

const TAU = 2 * Math.PI, COLS = 144, ROWS = 17, SIDE = 4;
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
/** Thickness of the tape round a hole, mm. */
const THICK = 0.06;

export const isPaperTape = (kind: TapeKind): boolean => kind === 'masking' || kind === 'washi' || kind === 'glitter';

/** The tape over the hole `under` in the sheet it sticks to; both in the frame of the push. `on`: so many strips of tape lie under it there (Poke.onTape), and `under` is the
 * uppermost of them. */
export interface TapeForm extends HoleForm { /** How many strips it lies on. */ on: number; /** How far its own small creases stand up at a place, mm. */ creaseAt(x: number, y: number): number }
export function tapeForm(q: Poke, kind: TapeKind, under: HoleForm, on = 0): TapeForm {
  // (each strip tears and creases by itself)
  const u = mulberry32((q.n ^ 0x3c6ef372 ^ Math.imul(on, 0x9e3779b1)) >>> 0), seed = (q.n % 99991) + 311 + 17 * on, r = under.r, paper = isPaperTape(kind), punch = q.t === 'punch', c = 1 - q.s, rim = Array.from({ length: COLS }, (_, i) => under.rimAt((i / COLS) * TAU));
  // plastic does not follow the corners: what it does goes round in two slow waves
  const wave = (i: number): number => { let v = 0; for (let k = 0; k <= 2; k++) { let a = 0, b = 0; rim.forEach(([h], n) => { a += h * Math.cos((k * n * TAU) / COLS); b += h * Math.sin((k * n * TAU) / COLS); }); v += ((k ? 2 : 1) / COLS) * (a * Math.cos((k * i * TAU) / COLS) + b * Math.sin((k * i * TAU) / COLS)); } return v; };
  const lip = punch ? 0 : clamp((kind === 'duct' ? 0.08 : 0.12) + (kind === 'duct' ? 0.08 : 0.15) * r, 0.08, 0.42), turn = u() * TAU;
  /** Where the tape bends down, and where it ends. */
  const ends = rim.map(([h, end], i): [number, number] => {
    const a = (i / COLS) * TAU, x = h * Math.cos(a), y = h * Math.sin(a);
    if (punch) return [h, h];
    if (paper) {
      const left = h - end, tear = left > 0 ? Math.min(left, q.t === 'pin' ? left : 0.12 + 0.12 * r) : 0.55 * left;
      return [h, Math.max(0.06 * r, h - tear - Math.min(0.07, 0.12 * r) - 0.06 * Math.min(1, r + 0.2) * fbm2D(x, y, seed, 0.38, 2) - 0.05 * fbm2D(x, y, seed + 1, 0.11, 2))];
    }
    const w = wave(i), rough = kind === 'duct' ? 0.05 * fbm2D(x, y, seed + 2, 0.2, 2) : 0.012 * fbm2D(x, y, seed + 2, 0.5, 2);
    return [w, Math.max(0.1 * r, w - lip * (0.8 + 0.35 * Math.cos(a - turn)) - rough)];
  });
  // (so thin a hole has no corners in tape: what is stuck on holds the paper together)
  if (paper && q.t === 'pin') { const e = ends.map((v) => v[1]); ends.forEach((v, i) => { let s = 0, n = 0; for (let t = -16; t <= 16; t++) { const w = Math.exp(-((t / 8) ** 2)); s += w * e[(i + t + COLS) % COLS]; n += w; } v[1] = 0.75 * (s / n) + 0.25 * v[1]; }); }
  // small creases that run out from the hole: only up, for below is the sheet
  const creases = punch ? [] : Array.from({ length: 3 + Math.floor(3 * u()) }, () => ({ a: u() * TAU, w: 0.06 + 0.07 * u(), high: (paper ? 0.03 : 0.018) * (0.5 + 0.7 * u()) * Math.min(1, 0.4 + 0.5 * r) * (0.55 + 0.45 * c), long: (0.4 + 0.7 * u()) * (0.4 + r), way: (u() - 0.5) * 0.4 }));
  const crease = (a: number, d: number, rho: number): number => { let z = 0; if (d > 0) for (const e of creases) { const v = Math.abs(turnBetween(a, e.a + (e.way * d) / (0.5 + r))) / (e.w * (1 + 0.5 / (0.4 + rho))); if (v < 4) z += e.high * Math.exp(-v * v) * Math.exp(-d / e.long) * Math.min(1, d / 0.12); } return z; };
  const at = (a: number, rho: number): number => {
    const v = (((a / TAU) % 1) + 1) % 1 * COLS, i = Math.floor(v) % COLS, f = v - Math.floor(v), n = (i + 1) % COLS, h = ends[i][0] * (1 - f) + ends[n][0] * f, s = h - rho;
    let z = under.dent(rho * Math.cos(a), rho * Math.sin(a)) + crease(a, -s, rho);
    // over the rim: tape of paper folds down with the tongue, plastic is drawn into a round lip
    // (not on another strip: that has gone down there already, and this one lies on it)
    if (s > 0 && !on) z -= paper ? 0.75 * s + 0.6 * s * s : 0.25 * s + (1.1 * s * s) / Math.max(0.1, lip);
    return z;
  };
  const net = (cols: number, rows: number): Net => ({ cols, rows, was: new Float32Array(2 * cols * rows), pos: new Float32Array(3 * cols * rows) });
  const front = net(COLS, ROWS), back = net(COLS, ROWS), side = net(COLS, SIDE), outer = Math.round(0.6 * ROWS), low = under.back.pos.reduce((v, z, i) => (i % 3 === 2 ? Math.min(v, z) : v), 0);
  for (let i = 0; i < COLS; i++) {
    const a = (i / COLS) * TAU, [h, end] = ends[i], from = Math.max(h, end);
    for (let j = 0; j < ROWS; j++) {
      const v = 1 - j / outer, rho = j <= outer ? from + (under.reach - from) * (0.25 * v + 0.75 * v * v * v) : from + (end - from) * ((j - outer) / (ROWS - 1 - outer)), o = j * COLS + i;
      front.was[2 * o] = front.pos[3 * o] = rho * Math.cos(a); front.was[2 * o + 1] = front.pos[3 * o + 1] = rho * Math.sin(a);
      front.pos[3 * o + 2] = Math.max(low + THICK, at(a, rho));
    }
  }
  const up = normalsOf(front);
  back.was.set(front.was);
  for (let i = 0; i < back.pos.length; i += 3) for (let e = 0; e < 3; e++) back.pos[i + e] = front.pos[i + e] - THICK * (i / 3 < COLS ? (e === 2 ? 1 : 0) : up[i + e]);
  const last = (ROWS - 1) * COLS;
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < COLS; i++) {
    const o = j * COLS + i, f = last + i, v = j / (SIDE - 1);
    for (let e = 0; e < 3; e++) side.pos[3 * o + e] = front.pos[3 * f + e] * (1 - v) + back.pos[3 * f + e] * v;
    side.was[2 * o] = front.was[2 * f]; side.was[2 * o + 1] = front.was[2 * f + 1];
  }
  // (a thin pale line where paper tape tore: its colour is on top)
  if (paper && !punch) for (let i = 0; i < COLS; i++) { const f = 3 * (last + i), l = Math.hypot(side.pos[3 * i], side.pos[3 * i + 1]) || 1, by = 0.03 + 0.03 * fbm2D(side.pos[3 * i], side.pos[3 * i + 1], seed + 7, 0.3, 2); front.pos[f] *= 1 + by / l; front.pos[f + 1] *= 1 + by / l; side.pos[3 * i] = front.pos[f]; side.pos[3 * i + 1] = front.pos[f + 1]; }
  const fibres = paper && !punch ? shag(side, { perMm: kind === 'washi' ? 7 : 4, mm: 0.035, most: 0.22, r: 0.006 }, seed, u) : [];
  return {
    on,
    creaseAt: (x, y) => { const a = Math.atan2(y, x), rho = Math.hypot(x, y), v = (((a / TAU) % 1) + 1) % 1 * COLS; return crease(a, rho - ends[Math.floor(v) % COLS][0], rho); },
    r, reach: under.reach, front, back, side, rimAt: (a) => ends[Math.floor(((((a / TAU) % 1) + 1) % 1) * COLS) % COLS], frontDirt: new Float32Array(COLS * ROWS), sideDirt: new Float32Array(COLS * SIDE), dirtAt: null, dot: null, fibres,
    dent: (x, y) => { const rho = Math.hypot(x, y); return rho >= under.reach ? 0 : at(Math.atan2(y, x), rho); }, gone: null,
  };
}

const made = new WeakMap<Poke, { under: HoleForm; kind: TapeKind; on: number; shape: TapeShape }>();
/** The same as something to draw, made once. */
export function tapeShapeOn(q: Poke, kind: TapeKind, under: HoleForm, on = 0): TapeShape {
  const had = made.get(q);
  if (had?.under === under && had.kind === kind && had.on === on) return had.shape;
  const form = tapeForm(q, kind, under, on), ring = outlineOf(form), roomMm = Math.max(0.1, THICK - Math.min(0, ...ring.map(([x, y]) => form.dent(x, y))));
  const shape: TapeShape = { ring, r: form.r, far: Math.max(...ring.map(([x, y]) => Math.hypot(x, y))), tears: [], flap: null, lean: { a: 0, by: 0 }, rough: 1 - q.s, form, roomMm };
  made.set(q, { under, kind, on, shape });
  return shape;
}

export interface TapeShape extends FormShape { form: TapeForm }
/** The hole that the same push made in the sheet right under the strip: another strip, a piece below it, else the card. (A hole without `onTape` passes over strips.) */
export function tapeShape(p: Project, l: TapeLayer, q: Poke): TapeShape {
  const shown = groupIndex(p);
  for (let i = p.layers.findIndex((v) => v.id === l.id) - 1; i >= 0; i--) {
    const v = p.layers[i];
    if (v.kind === 'tape' && q.onTape && shown.visible(v)) {
      const below = v.pokes?.list.find((h) => h.n === q.n && h.f === 2);
      if (below) { const { form } = tapeShape(p, v, below); return tapeShapeOn(q, l.tape, form, form.on + 1); }
      continue;
    }
    const hole = v.kind === 'tape' || !shown.visible(v) ? undefined : v.pokes?.list.find((h) => h.n === q.n && h.f === 2);
    if (hole) { const paper = getPaperType(resolveLook(p, v).paper.type); return tapeShapeOn(q, l.tape, asForm(hole, shapeIn(hole, grainOf(paper, 0), sheetOf(paper)))); }
  }
  const card = p.pokes?.list.find((h) => h.n === q.n && h.f === 2), bg = p.background.paper;
  if (card) return tapeShapeOn(q, l.tape, asForm(card, shapeIn(card, cardGrain(p), sheetOf(getPaperType(bg.type), bg.thicknessMm))));
  const own = shapeIn(q, { angle: 0, strength: 0 }, { thickMm: 0.25, fibreMm: 0.4, fuzz: 0.6 });
  return tapeShapeOn(q, l.tape, asForm(q, own));
}
const asForm = (q: Poke, s: object): HoleForm => (s as Partial<FormShape>).form ?? holeForm(q, { thickMm: 0.25, roomMm: 0.6, grain: { angle: 0, strength: 0 }, fibreMm: 0.4, fuzz: 0.6 });

/**
 * The thin line of light that the lip of plastic tape catches, 0..1 a texel, to be added. `k`: texels a mm; the picture lies as the card does. The lip
 * leans into the hole, so it faces the lamp on the side that is farther from it.
 */
export function gleamOf(s: Pick<HoleStamp, 'w' | 'h' | 'sdf' | 'open'>, kind: TapeKind, k: number, cx: number, cy: number, light: readonly [number, number]): Float32Array | null {
  if (isPaperTape(kind)) return null;
  const out = new Float32Array(s.w * s.h), l = Math.hypot(light[0], light[1]) || 1, wide = Math.max(0.035, 0.6 / k), much = kind === 'duct' ? 0.16 : kind === 'electrical' ? 0.3 : 0.42;
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
    const o = y * s.w + x, d = Math.abs(s.sdf[o]) / k;
    if (s.open[o] >= 1 || d > 0.3) continue;
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy, e = Math.hypot(dx, dy) || 1, faces = Math.max(0, -(dx * light[0] + dy * light[1]) / (e * l));
    out[o] = much * (1 - s.open[o]) * (Math.exp(-(((d - 0.07) / wide) ** 2)) * (0.1 + 0.9 * faces ** 2.5) + 0.12 * Math.exp(-(((d - 0.2) / (1.6 * wide)) ** 2)) * faces);
  }
  return out;
}
