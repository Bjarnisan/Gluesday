/**
 * After the fire: what it means for the card and for each layer (model/burn.ts maps, shrunk tape, spread glue), from the grid it burnt on (burn/grid.ts).
 * Plain numbers in and out, so that a worker can do it (burn/work.ts): no DOM, no store. In steps (util/steps.ts), for a page without workers.
 */
import { BURN_MET } from '../model/newMarks';
import { decodeBurn, emptyGrid, encodeBurn, hasHoles, keepDecoded, mirrorBurn, sampleBurn, type BurnGrid, type BurnMap } from '../model/burn';
import type { PageId } from '../model/pages';
import { mat3Apply, type Mat3 } from '../render/glkit';
import { dropCrumbs, ragAt, ragShift, widened } from './rag';
import { blackStripSteps, holeFarSteps, joinedGone, joinedScorch, lipMm } from './meet';
import { singeSteps, type OpenSides } from './edges';
import { finishStrip, stripScorch, type Strip } from './tape';
import { underChar } from './layered';
import { HOLE_F, LEVELS, Sim, incombustible, type SimParts } from './sim';

/**
 * How brown a spot of a level is. The card stays cleaner under what was glued on it, as long as that lies there: where it charred or burnt away the
 * fire was at the card itself, and no white shows in the hole (the glue kept the card from charring, so its brown comes from the heat).
 */
export function scorchAt(g: { sim: Sim }, l: number, i: number): number {
  const { sim } = g, s = sim.scorch(l, i);
  if (l > 0) return s;
  let under = false, open = 0;
  for (let k = 1; k < LEVELS; k++) {
    if (!sim.mat[k][i] || incombustible(sim.mat[k][i])) continue;
    under = true;
    open = Math.max(open, sim.f[k][i] < HOLE_F ? 1 : Math.min(1, sim.c[k][i] / 0.35));
  }
  if (!under) return s;
  // (yellow brown at the least: a tooth of the hole above reaches a little beyond what was hottest)
  return s * 0.6 * (1 - open) + Math.max(s, 0.38, Math.min(0.7, (sim.Tmax[i] - 0.16) * 0.9)) * open;
}

export const goneAt = (sim: Sim, l: number, i: number): number => (sim.mat[l][i] ? Math.min(1, Math.max(0, (1 - sim.f[l][i]) * 1.5 - 0.25)) : 0);

/** A map is this much finer than the fire's own cells: its edge has teeth that those are too coarse for. */
const FINER = 2;
/** Crumbs of hole beside the real ones, and of paper hanging in a hole, are not kept when smaller than this, mm2. */
const CRUMB_MM2 = 3;

/** Rows of a map that are read between two pauses. */
const STEP_ROWS = 4;

/** A map with its grid known already: whoever reads it next need not decode it. */
const encoded = (g: BurnGrid): BurnMap => {
  const m = encodeBurn(g);
  keepDecoded(m, g);
  return m;
};
/** The same marks with another word on them. */
const marked = (m: BurnMap): BurnMap => {
  const to = { ...m, met: BURN_MET };
  keepDecoded(to, decodeBurn(m));
  return to;
};

/** Beyond the edge of the card a strip of tape is warmed so far, mm. */
const HEAT_MM = 4;

/** What `read` says where the fire did nothing. */
const UNTOUCHED = [0, 0, 0] as const;

/**
 * A map made from `read` over a box of `w` x `h` cells, never less than what was there; null = nothing new. `toMm2`: how many cells a square mm has
 * (0: crumbs are kept). `last`: does something more to a map that is new.
 */
function* mapOf(
  old: BurnMap | undefined,
  x0: number, y0: number, cell: number, w: number, h: number,
  read: (x: number, y: number) => readonly [number, number, number],
  toMm2 = 0,
  last?: (g: BurnGrid) => void,
): Generator<void, BurnMap | null> {
  const g = emptyGrid(x0, y0, cell, w, h);
  const was = old ? decodeBurn(old) : null;
  // (burnt before on the same cells: no need to read between them)
  const same = !!was && was.w === w && was.h === h && was.cell === cell && was.x0 === x0 && was.y0 === y0;
  const to = [g.scorch, g.gone, g.melt], from = was && [was.scorch, was.gone, was.melt];
  let fresh = false;
  for (let j = 0; j < h; j++) {
    if (j % STEP_ROWS === 0) yield;
    for (let i = 0; i < w; i++) {
      const x = x0 + (i + 0.5) * cell, y = y0 + (j + 0.5) * cell;
      const k = j * w + i;
      const now = read(x, y);
      if (now === UNTOUCHED && !was) continue;
      for (let c = 0; c < 3; c++) {
        const before = !from ? 0 : same ? from[c][k] : Math.round(sampleBurn(was!, from[c], x, y) * 255);
        const v = Math.round(now[c] * 255);
        if (v > before + 14) fresh = true;
        // (coarse steps: smaller files, and no visible banding in brown paper)
        to[c][k] = Math.max(before, v < 10 ? 0 : v > 246 ? 255 : v & ~3);
      }
    }
  }
  yield;
  if (fresh && toMm2) dropCrumbs(g.gone, w, h, CRUMB_MM2 * toMm2);
  if (fresh) last?.(g);
  yield;
  return fresh ? encoded(g) : null;
}

export interface LayerChange {
  id: string;
  burn?: BurnMap;
  remove?: boolean;
  /** Tape: the shrunk strip. */
  tape?: { lengthMm: number; widthMm: number; color: string };
  /** Hot glue and other smears: run and spread, and gone where the paper under them is. */
  strokes?: { points: [number, number][]; widthMm: number }[];
}

export interface BurnResult {
  card?: BurnMap;
  layers: LayerChange[];
  /** The other face of the same sheet (a card that opens). */
  back?: { page: PageId; burn: BurnMap };
}


function darker(hex: string, t: number): string {
  const n = parseInt(hex.slice(1, 7), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v, i) => Math.round(v * (1 - t * [0.45, 0.65, 0.78][i])));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** What the fire did: the result, with the grid of every map in it (model/burn.ts keepDecoded). */
export interface MarksMade {
  result: BurnResult;
  grids: { map: BurnMap; grid: BurnGrid }[];
  /** The card's marks as they are drawn under these layers (burn/layered.ts underChar), if any lie over them. */
  under?: { map: BurnMap; ids: string[] };
}

/** One layer as the fire sees it. Matrices: from its own units to canvas px. */
export interface MarksLayer {
  id: string;
  kind: 'tape' | 'glue' | 'craft' | 'paper';
  matrix: Mat3;
  /** Its stacking level and its cells (CardGrid.level, foot), when it lies on the card's grid. */
  level?: number;
  cells?: Int32Array;
  tape?: { lengthMm: number; widthMm: number; color: string };
  /** Hot glue stays where the paper under it burns away. */
  hot?: boolean;
  strokes?: { points: [number, number][]; widthMm: number }[];
  /** Holes pricked in the card go where the card goes. */
  pins?: boolean;
  /** Burnt right through something of it is still there (craftbox/model.ts staysBurnt): it stays as long as it lies on something. */
  stays?: boolean;
  /** It lies behind the card. */
  behind?: boolean;
  /** The marks it had. */
  burn?: BurnMap;
  /** A strip of paper tape (burn/tape.ts). */
  strip?: Strip;
  /** The box round what is built of it, own units; null: nothing is. */
  box?: [number, number, number, number] | null;
}

/** All that the marks are worked out from, in plain numbers (burn/grid.ts marksAsk). */
export interface MarksAsk {
  w: number;
  h: number;
  cellMm: number;
  cellPx: number;
  pxPerMm: number;
  widthPx: number;
  heightPx: number;
  sim: SimParts;
  before: Float32Array[];
  joined: Uint8Array[];
  skill: number;
  seed: number;
  /** The card is no rectangle: how deep inside its outline each cell lies, mm. */
  inMm?: Float32Array;
  /** CardGrid.out, as a list. */
  out?: Int32Array;
  /** "Burn the edges": they are singed first, by this hand (burn/edges.ts), and what hangs on nothing falls off. */
  edges?: { skill: number; seed: number; open?: OpenSides };
  /** The other face of this sheet has burnt already: its marks as they are seen from here. What is gone is gone on both, in the very same places. */
  through?: BurnMap;
  /** The marks the card had. */
  burn?: BurnMap;
  /** A card made since Project.burnedAs. */
  marked: boolean;
  /** Those that are seen, from the lowest up. */
  layers: MarksLayer[];
  /** A card that opens: the other face of the same leaf, how it is turned over, and the marks it had. */
  back?: { page: PageId; axis: 'x' | 'y'; burn?: BurnMap };
}

/** What the fire in `ask` changes on the card. `mine`: its arrays may be written in (they are when edges are singed). */
export function* marksSteps(ask: MarksAsk, mine = false): Generator<void, MarksMade> {
  const { w, h, cellPx, cellMm, pxPerMm: k } = ask;
  let parts = ask.sim;
  if (ask.edges && !mine) parts = { ...parts, Tmax: parts.Tmax.slice(), c: parts.c.map((a) => a.slice()), f: parts.f.map((a) => a.slice()), had: parts.had.map((a) => a.slice()) };
  const sim = new Sim(w, h, cellMm, 0, parts);
  const g = { sim, cellMm, before: ask.before, joined: ask.joined, inMm: ask.inMm, skill: ask.skill, seed: ask.seed, out: ask.out && new Set(ask.out) };
  if (ask.edges) {
    yield* singeSteps(g, ask.edges.skill, ask.edges.seed, ask.edges.open);
    yield;
    sim.crumble();
  }
  yield;
  const cellAt = (x: number, y: number): number => {
    const i = Math.floor(x / cellPx), j = Math.floor(y / cellPx);
    return i < 0 || j < 0 || i >= w || j >= h ? -1 : j * w + i;
  };
  const topAt = (i: number): number => {
    for (let l = LEVELS - 1; l > 0; l--) if (i >= 0 && sim.mat[l][i]) return l;
    return 0;
  };
  // (beside a card with a shape: what its nearest paper is, for the same reason as below)
  const paper = (i: number, j: number): number => {
    if (!g.inMm || sim.mat[0][j * w + i]) return j * w + i;
    let best = j * w + i, near = 9;
    for (let v = Math.max(0, j - 2); v <= Math.min(h - 1, j + 2); v++)
      for (let u = Math.max(0, i - 2); u <= Math.min(w - 1, i + 2); u++) {
        const d = (u - i) ** 2 + (v - j) ** 2;
        if (d < near && sim.mat[0][v * w + u]) (near = d), (best = v * w + u);
      }
    return best;
  };
  const out: BurnResult = { layers: [] };
  /** Cells of each level that the fire was at just now, or within 2 mm of: there the new edge is drawn. An older hole keeps its own. */
  const reach = Math.ceil(2 / g.cellMm);
  const near = sim.f.map((f, l) => {
    const a = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      if (f[i] === g.before[l][i]) continue;
      const x = i % w, y = (i - x) / w;
      for (let v = Math.max(0, y - reach); v <= Math.min(h - 1, y + reach); v++) a.fill(1, v * w + Math.max(0, x - reach), v * w + Math.min(w - 1, x + reach) + 1);
    }
    return a;
  });
  /** Where there is anything to see: cells that are brown, molten or burnt just now, and what is read from a few cells away (between cells, `paper`). */
  const seenAt = new Uint8Array(w * h);
  yield;
  for (let i = 0; i < w * h; i++) {
    let any = 255 * sim.melt[i] >= 9;
    for (let l = 0; l < LEVELS && !any; l++) any = !!near[l][i] || (!!sim.mat[l][i] && 255 * scorchAt(g, l, i) >= 9);
    if (any) seenAt[i] = 1;
  }
  const busy = widened(seenAt, w, h, 4);
  yield;
  const rag = [0, 0, 0, 0];
  /**
   * What the fire did at a spot (canvas px), between its cells: brown and molten as it left it, and the hole with its ragged edge. A cell is read at
   * the level `level` says (-1: nothing there), on the cell `cell` says.
   */
  const seen = (x: number, y: number, own: number, level: (i: number) => number, cell: (i: number) => number = (i) => i): readonly [number, number, number] => {
    const here = Math.min(h - 1, Math.max(0, Math.floor(y / cellPx))) * w + Math.min(w - 1, Math.max(0, Math.floor(x / cellPx)));
    if (!busy[here]) return UNTOUCHED;
    const at = (px: number, py: number, read: (l: number, i: number) => number): number => {
      const fx = Math.min(w - 1, Math.max(0, px / cellPx - 0.5)), fy = Math.min(h - 1, Math.max(0, py / cellPx - 0.5)), ix = Math.min(w - 2, Math.floor(fx)), iy = Math.min(h - 2, Math.floor(fy)), tx = fx - ix, ty = fy - iy;
      const of = (i: number): number => { const c = cell(i), l = level(c); return l < 0 || !sim.mat[l][c] ? 0 : read(l, c); }, i = iy * w + ix;
      return (of(i) * (1 - tx) + of(i + 1) * tx) * (1 - ty) + (of(i + w) * (1 - tx) + of(i + w + 1) * tx) * ty;
    };
    const scorch = at(x, y, (l, i) => scorchAt(g, l, i)), melt = at(x, y, (_, i) => sim.melt[i]);
    const c = cell(here), l = level(c);
    if (l < 0 || !near[l][c]) return [scorch, 0, melt];
    const [sx, sy] = ragShift(own);
    ragAt(x / k + sx, y / k + sy, rag);
    return [scorch, at(x + rag[0] * k, y + rag[1] * k, (v, i) => (near[v][i] ? goneAt(sim, v, i) : 0)), melt];
  };
  const toMm2 = ((FINER * k) / cellPx) ** 2;
  // one cell wider than the card all round: a map is read as unburnt beyond its own edge, which would leave a thread of
  // paper along the card's edge where the fire took it all
  const own = (x: number, y: number): readonly [number, number, number] => seen(x, y, 0, () => 0, (i) => paper(i % w, Math.floor(i / w)));
  const thru = ask.through && decodeBurn(ask.through);
  const card = thru
    ? yield* mapOf(ask.burn, thru.x0, thru.y0, thru.cell, thru.w, thru.h, (x, y) => { const v = own(x, y), gone = thru.gone[Math.round((y - thru.y0) / thru.cell - 0.5) * thru.w + Math.round((x - thru.x0) / thru.cell - 0.5)] / 255; return v === UNTOUCHED && !gone ? v : [v[0], gone, v[2]]; })
    : yield* mapOf(ask.burn, -cellPx, -cellPx, cellPx / FINER, FINER * (w + 2), FINER * (h + 2), own, toMm2);
  if (card) out.card = card;

  // glued paper has its holes from the card under it (burn/meet.ts)
  /** Is this spot under paper glued on a burning card? (Read between the cells and well inside the paper: beside a letter there is no strip.) */
  const covered = (x: number, y: number): boolean => {
    const fx = Math.min(w - 1, Math.max(0, x / cellPx - 0.5)), fy = Math.min(h - 1, Math.max(0, y / cellPx - 0.5)), i = Math.min(w - 2, Math.floor(fx)), j = Math.min(h - 2, Math.floor(fy)), tx = fx - i, ty = fy - j;
    const paper = (c: number): boolean => g.joined.some((m) => m[c]);
    const at = (c: number): number => ([c, c - 2, c + 2, c - 2 * w, c + 2 * w].every((q) => q >= 0 && q < w * h && paper(q)) ? 1 : 0), c = j * w + i;
    return (at(c) * (1 - tx) + at(c + 1) * tx) * (1 - ty) + (at(c + w) * (1 - tx) + at(c + w + 1) * tx) * ty > 0.6;
  };
  /** How brown the card itself is at a spot, read between the cells. */
  const cardBrown = (x: number, y: number): number => {
    const fx = Math.min(w - 1, Math.max(0, x / cellPx - 0.5)), fy = Math.min(h - 1, Math.max(0, y / cellPx - 0.5)), i = Math.min(w - 2, Math.floor(fx)), j = Math.min(h - 2, Math.floor(fy)), tx = fx - i, ty = fy - j, c = j * w + i;
    return (sim.scorch(0, c) * (1 - tx) + sim.scorch(0, c + 1) * tx) * (1 - ty) + (sim.scorch(0, c + w) * (1 - tx) + sim.scorch(0, c + w + 1) * tx) * ty;
  };
  const holes = out.card ?? ask.burn, far = (holes ? yield* holeFarSteps(holes, 1 / k) : null) ?? (() => 99);
  yield;
  const lipAt = (x: number, y: number): number => lipMm(x / k, y / k, g.skill, g.seed);
  if (out.card && holes) out.card = yield* blackStripSteps(out.card, covered, far, 1 / k, g.skill, g.seed);

  for (const layer of ask.layers) {
    yield;
    const { level: l, cells } = layer;
    if (cells && l !== undefined) {
      // (where it is glued on the card it is gone only where the card is)
      const lost = (i: number): boolean => (g.joined[l][i] ? g.before[l][i] <= 0 || far(((i % w) + 0.5) * cellPx, (Math.floor(i / w) + 0.5) * cellPx) <= lipAt(((i % w) + 0.5) * cellPx, (Math.floor(i / w) + 0.5) * cellPx) : sim.f[l][i] <= 0);
      const gone = cells.filter(lost).length / cells.length;
      // (a charred lump or bare wires lie where they lay, as long as there is something under them)
      const lies = layer.stays && cells.some((i) => sim.mat.some((m, q) => q < l && m[i] && (q || !g.joined[l][i]) && sim.f[q][i] >= HOLE_F));
      if (gone > 0.92 && !lies) {
        out.layers.push({ id: layer.id, remove: true });
        continue;
      }
    }
    // a pin or a button holds on to paper: with none left under it, it drops off (it never hangs over a hole)
    if (layer.kind === 'craft' && cells && l !== undefined && incombustible(sim.mat[l][cells[0]])) {
      // (looked for round about it: its own head shields the dot of paper right under it)
      let cx = 0, cy = 0, r = 0;
      for (const c of cells) (cx += c % w), (cy += Math.floor(c / w));
      (cx /= cells.length), (cy /= cells.length);
      for (const c of cells) r = Math.max(r, Math.hypot((c % w) - cx, Math.floor(c / w) - cy));
      let held = 0, was = 0;
      for (let a = 0; a < 16; a++) {
        const x = Math.round(cx + Math.cos((a * Math.PI) / 8) * (r + 3)), y = Math.round(cy + Math.sin((a * Math.PI) / 8) * (r + 3));
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const paper = (k: number): boolean => k !== l && !!sim.mat[k][y * w + x] && !incombustible(sim.mat[k][y * w + x]);
        if (sim.mat.some((_, k) => paper(k))) was++;
        if (sim.mat.some((_, k) => paper(k) && sim.f[k][y * w + x] >= HOLE_F)) held++;
      }
      if (was && held < 0.35 * was) {
        out.layers.push({ id: layer.id, remove: true });
        continue;
      }
    }
    if (layer.kind === 'tape') {
      if (!cells) continue;
      let heat = 0;
      for (const i of cells) heat += Math.min(1, Math.max(0, (sim.Tmax[i] - 0.2) * 2));
      heat /= cells.length;
      if (heat > 0.04) {
        out.layers.push({ id: layer.id, tape: { lengthMm: layer.tape!.lengthMm * (1 - 0.45 * heat), widthMm: layer.tape!.widthMm * (1 - 0.15 * heat), color: darker(layer.tape!.color, Math.min(0.8, heat * 0.9)) } });
      }
      continue;
    }
    const m = layer.matrix;
    if (layer.kind === 'glue') {
      let changed = false;
      const strokes: { points: [number, number][]; widthMm: number }[] = [];
      for (const s of layer.strokes!) {
        let melt = 0;
        const at = s.points.map((p) => cellAt(...mat3Apply(m, p[0], p[1])));
        for (const i of at) if (i >= 0) melt = Math.max(melt, sim.melt[i]);
        // half the bead: where the paper is gone that far round, the glue went with it
        const r = s.widthMm * 0.45 * k;
        const lost = ([x, y]: readonly number[]): boolean => {
          // hot glue is tough: it stays, browned and bubbled
          if (layer.hot) return false;
          const [cx, cy] = mat3Apply(m, x, y);
          return [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].some(([dx, dy]) => {
            const i = cellAt(cx + dx, cy + dy);
            return i >= 0 && sim.f[0][i] <= 0 && topAt(i) === 0;
          });
        };
        let run: [number, number][] = [];
        const flush = (): void => {
          if (!run.length) return;
          // it sags: the bead runs out a little flatter and wider, down the card
          strokes.push({ points: run.map((p) => [p[0], p[1] + melt * 0.8 * k]), widthMm: s.widthMm * (1 + 0.25 * melt) });
          run = [];
        };
        s.points.forEach((p) => {
          if (lost(p)) {
            changed = true;
            flush();
          } else run.push([p[0], p[1]]);
        });
        flush();
        if (melt > 0.15) changed = true;
      }
      if (changed) out.layers.push(strokes.length ? { id: layer.id, strokes } : { id: layer.id, remove: true });
      continue;
    }
    // paper, handwriting, craft box: a map in the layer's own coordinates
    if (!layer.box) continue;
    const [x0, y0, x1, y1] = layer.box;
    // canvas px per local unit
    const s = Math.sqrt(Math.abs(m[0] * m[4] - m[1] * m[3])) || 1;
    const cell = cellPx / s / FINER;
    let joins = false, left = 1;
    const read = (x: number, y: number): readonly [number, number, number] => {
      let [cx, cy] = mat3Apply(m, x, y);
      if (cellAt(cx, cy) < 0) {
        if (!layer.strip) return UNTOUCHED;
        // (a strip that hangs out over the edge is as hot there as at the edge, less and less)
        const X = Math.min((w - 0.5) * cellPx, Math.max(0.5 * cellPx, cx)), Y = Math.min((h - 0.5) * cellPx, Math.max(0.5 * cellPx, cy)), away = Math.hypot(X - cx, Y - cy) / k;
        if (away > HEAT_MM) return UNTOUCHED;
        [cx, cy] = [X, Y];
        const [s, g, melt] = on(cx, cy);
        return [s * (1 - away / HEAT_MM), away < 0.6 ? g : 0, melt * (1 - away / HEAT_MM)];
      }
      return on(cx, cy);
    };
    const on = (cx: number, cy: number): readonly [number, number, number] => {
      // beyond the paper's own outline lies what was smeared out round it (glue): that goes where what it lies on goes
      // (holes pricked in the card go where the card goes)
      const v = seen(cx, cy, l ?? 0, (i) => {
        let k = layer.pins ? 0 : (l ?? topAt(i));
        while (k > 0 && !sim.mat[k][i]) k--;
        return k;
      });
      const c = cellAt(cx, cy);
      if (v === UNTOUCHED || l === undefined || !g.joined[l][c]) return v;
      joins = true;
      const d = far(cx, cy), lip = lipAt(cx, cy);
      return [layer.strip ? stripScorch(cx / k, cy / k, v[0], (x, y) => far(x * k, y * k), (x, y) => lipAt(x * k, y * k), (x, y) => cardBrown(x * k, y * k)) : joinedScorch(cardBrown(cx, cy), v[0], d - lip), joinedGone(d, lip), v[2]];
    };
    const burn = yield* mapOf(layer.burn, x0, y0, cell, Math.min(2000, Math.ceil((x1 - x0) / cell)), Math.min(2000, Math.ceil((y1 - y0) / cell)), read, toMm2, layer.strip && ((made) => {
      left = finishStrip(made, layer.strip!, (x, y) => {
        const [cx, cy] = mat3Apply(m, x, y), c = cellAt(cx, cy);
        if (c < 0) return layer.strip!.held;
        const card = !!sim.mat[0][c] && sim.f[0][c] > 0 && far(cx, cy) > 0;
        if (card) return true;
        for (let q = 1; q < (l ?? 0); q++) if (sim.mat[q][c] && !incombustible(sim.mat[q][c]) && !g.joined[q][c] && sim.f[q][c] >= HOLE_F) return true;
        return false;
      });
    }));
    // (hardly any of the strip is left)
    if (burn && left < 0.08) out.layers.push({ id: layer.id, remove: true });
    else if (burn) out.layers.push({ id: layer.id, burn: joins || layer.burn?.met || ask.marked ? marked(burn) : burn });
  }

  // (the same mark on the card's own: its holes get ash and cracks, build/burnPiece.ts)
  if (ask.marked && out.card) out.card = marked(out.card);

  if (ask.back && out.card) {
    // (the other face of the same leaf: the back of a top fold and the inside bottom left for right, model/pages.ts)
    const { page, axis, burn: was } = ask.back;
    const mirrored = mirrorBurn(out.card, axis === 'x' ? ask.widthPx : ask.heightPx, axis);
    yield;
    const a = decodeBurn(mirrored);
    out.back = {
      page,
      burn: was
        ? ((yield* mapOf(was, a.x0, a.y0, a.cell, a.w, a.h, (x, y) => [sampleBurn(a, a.scorch, x, y), sampleBurn(a, a.gone, x, y), sampleBurn(a, a.melt, x, y)])) ?? was)
        : mirrored,
    };
  }
  yield;
  // (what the next picture asks for first)
  let under: MarksMade['under'];
  if (out.card) {
    const changed = new Map(out.layers.map((c) => [c.id, c]));
    const over = ask.layers.flatMap((l) => {
      const c = changed.get(l.id), map = c?.burn ?? l.burn;
      return !c?.remove && !l.behind && map?.met && hasHoles(map) ? [{ id: l.id, map, matrix: l.matrix }] : [];
    });
    if (over.length) under = { map: underChar(out.card, over, k), ids: over.map((o) => o.id) };
  }
  const maps = [out.card, out.back?.burn, ...out.layers.map((c) => c.burn), under?.map].filter((m) => !!m);
  return { result: out, grids: maps.map((map) => ({ map, grid: decodeBurn(map) })), ...(under ? { under } : {}) };
}

/** "Burn the edges" of a card that folds: every page with its pieces, and how the sheet is turned over from an outer face to the inner one behind it. */
export interface OpenAsk {
  sheets: { axis: 'x' | 'y'; size: number; outer: { page: PageId; marks: MarksAsk }; inner: { page: PageId; marks: MarksAsk } }[];
}
export type OpenMade = { page: PageId; made: MarksMade }[];
/** What that does to all four pages. The outer face of a sheet first; the inner one has its holes and its burnt edge where that has them. */
export function* openSteps(ask: OpenAsk, mine = false): Generator<void, OpenMade> {
  const out: OpenMade = [];
  for (const { axis, size, outer, inner } of ask.sheets) {
    const made = yield* marksSteps(outer.marks, mine), map = made.result.card ?? outer.marks.burn;
    yield;
    const through = map && mirrorBurn(map, size, axis);
    yield;
    out.push({ page: outer.page, made }, { page: inner.page, made: yield* marksSteps({ ...inner.marks, ...(through ? { through } : {}) }, mine) });
    yield;
  }
  return out;
}
