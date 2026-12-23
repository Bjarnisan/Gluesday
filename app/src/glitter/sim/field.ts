/**
 * The input fields of the glitter simulation (docs/GLITTER.md 1.5): everything the sim needs to know about the card as
 * it is now, on one 0.25 mm lattice over the whole card, built from plain millimetre geometry (no DOM, no engine):
 *   - `grab`  glue: 0 = no glue, else the grab of the glue (0..255 = 0..1), glue stamped as discs along each stroke;
 *             a piece above a glue layer (later in the stack) covers it (the cells are zeroed);
 *   - `step`  height of the surface in 0.01 mm: a piece's paper thickness + its elevation, 0 for the bare card; a
 *             later (higher) piece wins;
 *   - `mat`   what a flake rests on, for its cling (0 = bare card, see skill.ts CLING_MULT).
 * Plus 1 mm block flags that let a flake's flight skip the empty parts of the card quickly.
 *
 * The caller (actions.ts) turns the project and the engine's builds into a `FieldSpec` in card millimetres, bottom
 * layer first. Piece edges use `glue/sdf.ts rasterizeRings(rings, ox, oy, cell, w, h)`.
 */
import { rasterizeRings } from '../../glue/sdf';

export const FIELD_CELL_MM = 0.25;
/** Hard limit on the field (cells); a card this big gets no field (the caller refuses the action). */
export const MAX_FIELD_CELLS = 6_000_000;

/** One glue layer: strokes as interleaved x,y points in card mm. */
export interface FieldGlue {
  kind: 'glue';
  /** Grab of the glue 0..1 (PVA 0.95 ... spray 0.6). */
  grab: number;
  strokes: { pts: ArrayLike<number>; widthMm: number }[];
  /** The glue as drawn, on the field's grid (sim/stub.ts GlueCover): when given it is the glue, not the strokes. */
  cover?: { i0: number; j0: number; w: number; h: number; data: ArrayLike<number> };
}
/** One layer of pieces: rings in card mm (even-odd), a surface height and a cling class per piece. */
export interface FieldPieces {
  kind: 'pieces';
  pieces: { rings: [number, number][][]; stepMm: number; cling: number; /** lies on top: its height adds to what is under it */ onTop?: boolean }[];
}
export type FieldLayerSpec = FieldGlue | FieldPieces;

export interface FieldSpec {
  wMm: number;
  hMm: number;
  /** Bottom layer first. */
  layers: FieldLayerSpec[];
}

export interface SimField {
  wMm: number;
  hMm: number;
  cell: number;
  fw: number;
  fh: number;
  grab: Uint8Array;
  step: Uint16Array;
  mat: Uint8Array;
  /** 1 mm blocks. */
  bw: number;
  bh: number;
  /** Per block: 1 when the block (or a neighbour) holds glue or a change of height: a flight must look closely there. */
  busy: Uint8Array;
  hasGlue: boolean;
  hasSteps: boolean;
  hasMaterial: boolean;
  /** Number of cells that hold glue. */
  glueCells: number;
}

export function fieldSize(wMm: number, hMm: number): { fw: number; fh: number } {
  return { fw: Math.max(1, Math.ceil(wMm / FIELD_CELL_MM)), fh: Math.max(1, Math.ceil(hMm / FIELD_CELL_MM)) };
}

export function emptyField(wMm: number, hMm: number): SimField {
  const { fw, fh } = fieldSize(wMm, hMm);
  if (fw * fh > MAX_FIELD_CELLS) throw new Error('the card is too big for glitter');
  const bw = Math.max(1, Math.ceil(wMm));
  const bh = Math.max(1, Math.ceil(hMm));
  return {
    wMm,
    hMm,
    cell: FIELD_CELL_MM,
    fw,
    fh,
    grab: new Uint8Array(fw * fh),
    step: new Uint16Array(fw * fh),
    mat: new Uint8Array(fw * fh),
    bw,
    bh,
    busy: new Uint8Array(bw * bh),
    hasGlue: false,
    hasSteps: false,
    hasMaterial: false,
    glueCells: 0,
  };
}

/** Stamps a disc (centre and radius in mm) into `grab` with `max`. */
export function stampDisc(f: SimField, cx: number, cy: number, r: number, g: number): void {
  const c = f.cell;
  const j0 = Math.max(0, Math.floor((cy - r) / c));
  const j1 = Math.min(f.fh - 1, Math.floor((cy + r) / c));
  const r2 = r * r;
  for (let j = j0; j <= j1; j++) {
    const dy = (j + 0.5) * c - cy;
    const rest = r2 - dy * dy;
    if (rest < 0) continue;
    const dx = Math.sqrt(rest);
    const i0 = Math.max(0, Math.ceil((cx - dx) / c - 0.5));
    const i1 = Math.min(f.fw - 1, Math.floor((cx + dx) / c - 0.5));
    const row = j * f.fw;
    for (let i = i0; i <= i1; i++) if (f.grab[row + i] < g) f.grab[row + i] = g;
  }
}

/** Glue strokes as discs spaced at 0.4 of the radius (at least one cell) along each stroke. */
export function stampStroke(f: SimField, pts: ArrayLike<number>, widthMm: number, g: number): void {
  const r = Math.max(0.05, widthMm / 2);
  const spacing = Math.max(f.cell, r * 0.4);
  const n = Math.floor(pts.length / 2);
  if (n === 0) return;
  stampDisc(f, pts[0], pts[1], r, g);
  let carry = 0;
  for (let k = 1; k < n; k++) {
    const ax = pts[2 * k - 2];
    const ay = pts[2 * k - 1];
    const bx = pts[2 * k];
    const by = pts[2 * k + 1];
    const len = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay));
    if (len === 0) continue;
    let d = spacing - carry;
    while (d <= len) {
      const t = d / len;
      stampDisc(f, ax + (bx - ax) * t, ay + (by - ay) * t, r, g);
      d += spacing;
    }
    carry = len - (d - spacing);
  }
  stampDisc(f, pts[2 * n - 2], pts[2 * n - 1], r, g);
}

/** Rasterises the rings of one piece into the cell window they cover, calling `fn(cellIndex)` for every inside cell. */
function eachCellInRings(f: SimField, rings: [number, number][][], fn: (idx: number) => void): void {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const r of rings) {
    for (const p of r) {
      if (p[0] < x0) x0 = p[0];
      if (p[0] > x1) x1 = p[0];
      if (p[1] < y0) y0 = p[1];
      if (p[1] > y1) y1 = p[1];
    }
  }
  if (!(x1 >= x0) || !(y1 >= y0)) return;
  const c = f.cell;
  const i0 = Math.max(0, Math.floor(x0 / c) - 1);
  const j0 = Math.max(0, Math.floor(y0 / c) - 1);
  const i1 = Math.min(f.fw - 1, Math.ceil(x1 / c) + 1);
  const j1 = Math.min(f.fh - 1, Math.ceil(y1 / c) + 1);
  const w = i1 - i0 + 1;
  const h = j1 - j0 + 1;
  if (w <= 0 || h <= 0) return;
  const mask = rasterizeRings(rings, i0 * c, j0 * c, c, w, h);
  for (let j = 0; j < h; j++) {
    const row = (j0 + j) * f.fw + i0;
    const mrow = j * w;
    for (let i = 0; i < w; i++) if (mask[mrow + i]) fn(row + i);
  }
}

/** Builds the field from a spec (bottom layer first). */
export function buildField(spec: FieldSpec): SimField {
  const f = emptyField(spec.wMm, spec.hMm);
  for (const layer of spec.layers) {
    if (layer.kind === 'glue') {
      const g = Math.max(0, Math.min(255, Math.round(layer.grab * 255)));
      if (g <= 0) continue;
      const c = layer.cover;
      if (c) {
        // (a cell holds glue when the drawing covers half of it or more)
        for (let j = Math.max(0, -c.j0); j < Math.min(c.h, f.fh - c.j0); j++)
          for (let i = Math.max(0, -c.i0); i < Math.min(c.w, f.fw - c.i0); i++) {
            if (c.data[j * c.w + i] < 128) continue;
            const idx = (c.j0 + j) * f.fw + c.i0 + i;
            if (f.grab[idx] < g) f.grab[idx] = g;
          }
      } else for (const s of layer.strokes) stampStroke(f, s.pts, s.widthMm, g);
    } else {
      for (const pc of layer.pieces) {
        const st = Math.max(0, Math.min(65535, Math.round(pc.stepMm * 100)));
        eachCellInRings(f, pc.rings, (idx) => {
          f.grab[idx] = 0; // a piece above the glue covers it
          f.step[idx] = pc.onTop ? Math.min(65535, f.step[idx] + st) : st;
          f.mat[idx] = pc.cling;
        });
      }
    }
  }
  finishField(f);
  return f;
}

/** Computes the flags and the block grid (call after the grids were filled). */
export function finishField(f: SimField): void {
  let glue = 0;
  let steps = false;
  let mat = false;
  const n = f.fw * f.fh;
  for (let i = 0; i < n; i++) {
    if (f.grab[i]) glue++;
    if (f.step[i]) steps = true;
    if (f.mat[i]) mat = true;
  }
  f.glueCells = glue;
  f.hasGlue = glue > 0;
  f.hasSteps = steps;
  f.hasMaterial = mat;
  f.busy.fill(0);
  if (!f.hasGlue && !f.hasSteps) return;
  // per block: glue present, and min / max height
  const per = Math.round(1 / f.cell);
  const mn = new Uint16Array(f.bw * f.bh).fill(65535);
  const mx = new Uint16Array(f.bw * f.bh);
  const glueB = new Uint8Array(f.bw * f.bh);
  for (let j = 0; j < f.fh; j++) {
    const bj = Math.min(f.bh - 1, Math.floor(j / per));
    for (let i = 0; i < f.fw; i++) {
      const b = bj * f.bw + Math.min(f.bw - 1, Math.floor(i / per));
      const idx = j * f.fw + i;
      const s = f.step[idx];
      if (s < mn[b]) mn[b] = s;
      if (s > mx[b]) mx[b] = s;
      if (f.grab[idx]) glueB[b] = 1;
    }
  }
  // a block is busy when it or a neighbour holds glue, or heights differ within the 3 x 3 blocks
  for (let bj = 0; bj < f.bh; bj++) {
    for (let bi = 0; bi < f.bw; bi++) {
      let lo = 65535;
      let hi = 0;
      let g = 0;
      for (let dj = -1; dj <= 1; dj++) {
        const j = bj + dj;
        if (j < 0 || j >= f.bh) continue;
        for (let di = -1; di <= 1; di++) {
          const i = bi + di;
          if (i < 0 || i >= f.bw) continue;
          const b = j * f.bw + i;
          if (mn[b] < lo) lo = mn[b];
          if (mx[b] > hi) hi = mx[b];
          if (glueB[b]) g = 1;
        }
      }
      f.busy[bj * f.bw + bi] = g || hi !== lo ? 1 : 0;
    }
  }
}

/** Cells within `radiusMm` of a glue cell, as sorted cell indices (the region "Cover all glue" pours over). */
export function dilatedGlueCells(f: SimField, radiusMm: number): Int32Array {
  const n = f.fw * f.fh;
  const r = Math.max(0, radiusMm / f.cell);
  const r2 = r * r;
  const out: number[] = [];
  if (!f.hasGlue) return new Int32Array(0);
  const ri = Math.ceil(r);
  const INF = 1e9;
  // exact squared distance in two passes (vertical, then horizontal), limited to ri cells sideways
  // pass 1: per column, distance (in rows, squared) to the nearest glue cell in that column, limited to ri rows
  const col = new Float32Array(n);
  for (let i = 0; i < f.fw; i++) {
    let last = -INF;
    for (let j = 0; j < f.fh; j++) {
      if (f.grab[j * f.fw + i]) last = j;
      const d = j - last;
      col[j * f.fw + i] = d * d;
    }
    last = INF;
    for (let j = f.fh - 1; j >= 0; j--) {
      if (f.grab[j * f.fw + i]) last = j;
      const d = last - j;
      const v = d * d;
      if (v < col[j * f.fw + i]) col[j * f.fw + i] = v;
    }
  }
  // pass 2: per row, min over |dx| <= ri of col + dx^2 (the exact Euclidean distance)
  for (let j = 0; j < f.fh; j++) {
    const row = j * f.fw;
    for (let i = 0; i < f.fw; i++) {
      let best = INF;
      const a = Math.max(0, i - ri);
      const b = Math.min(f.fw - 1, i + ri);
      for (let k = a; k <= b; k++) {
        const dx = k - i;
        const v = col[row + k] + dx * dx;
        if (v < best) best = v;
      }
      if (best <= r2) out.push(row + i);
    }
  }
  return Int32Array.from(out);
}
