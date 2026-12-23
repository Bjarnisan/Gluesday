/**
 * The card as the wind sees it (sim2): on the 0.25 mm lattice of sim/field.ts, the height of whatever lies there (mm), the
 * surface a flake would rest on (an index into surfaces.ts SURFACES) and wet glue (grab, as in sim/field.ts).
 * Built from plain shapes for the test cards, or from the program's own SimField. Pure and DOM-free.
 */
import { rasterizeRings } from '../../glue/sdf';
import { FIELD_CELL_MM, type SimField } from '../sim/field';
import { SURFACE_OF_CLING } from './surfaces';

export interface Card2 {
  wMm: number;
  hMm: number;
  cell: number;
  fw: number;
  fh: number;
  /** Height above the base card, mm. */
  h: Float32Array;
  surf: Uint8Array;
  /** Wet glue: 0 or its grab x 255. */
  grab: Uint8Array;
  /** Highest thing on the card (mm). */
  hMax: number;
}

export function makeCard(wMm: number, hMm: number, baseSurf: number): Card2 {
  const fw = Math.ceil(wMm / FIELD_CELL_MM);
  const fh = Math.ceil(hMm / FIELD_CELL_MM);
  return { wMm, hMm, cell: FIELD_CELL_MM, fw, fh, h: new Float32Array(fw * fh), surf: new Uint8Array(fw * fh).fill(baseSurf), grab: new Uint8Array(fw * fh), hMax: 0 };
}

export interface Lay {
  /** Thickness of the piece (mm); it lies on whatever is there. 0 = only the surface changes (ink, wax). */
  thick?: number;
  surf?: number;
  /** Wet glue grab 0..1 (0 clears it: a piece covers glue). */
  grab?: number;
}

function put(c: Card2, idx: number, add: number, lay: Lay): void {
  if (add > 0) {
    c.h[idx] += add;
    if (c.h[idx] > c.hMax) c.hMax = c.h[idx];
  }
  if (lay.surf !== undefined) c.surf[idx] = lay.surf;
  c.grab[idx] = lay.grab ? Math.round(lay.grab * 255) : 0;
}

/** A piece given by rings (even-odd), in card mm. */
export function layRings(c: Card2, rings: [number, number][][], lay: Lay): void {
  const mask = rasterizeRings(rings, 0, 0, c.cell, c.fw, c.fh);
  for (let i = 0; i < mask.length; i++) if (mask[i]) put(c, i, lay.thick ?? 0, lay);
}

/** Only the surface of a piece (its height and the glue are left as they are). */
export function surfRings(c: Card2, rings: [number, number][][], surf: number): void {
  const mask = rasterizeRings(rings, 0, 0, c.cell, c.fw, c.fh);
  for (let i = 0; i < mask.length; i++) if (mask[i]) c.surf[i] = surf;
}

export function layRect(c: Card2, x0: number, y0: number, x1: number, y1: number, lay: Lay): void {
  layRings(c, [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]], lay);
}

/**
 * A bead along a polyline: a rounded cross-section (parabola) of the given width and top height. A later bead that crosses an
 * earlier one takes the higher of the two (they melt together). `rim` > 0 gives the outer part of the width another surface.
 */
export function layBead(c: Card2, pts: [number, number][], widthMm: number, topMm: number, lay: Lay): void {
  const r = widthMm / 2;
  const best = new Map<number, number>();
  for (let k = 0; k + 1 < pts.length || k === 0; k++) {
    const [ax, ay] = pts[k];
    const [bx, by] = pts[Math.min(pts.length - 1, k + 1)];
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - r) / c.cell));
    const i1 = Math.min(c.fw - 1, Math.ceil((Math.max(ax, bx) + r) / c.cell));
    const j0 = Math.max(0, Math.floor((Math.min(ay, by) - r) / c.cell));
    const j1 = Math.min(c.fh - 1, Math.ceil((Math.max(ay, by) + r) / c.cell));
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const px = (i + 0.5) * c.cell - ax;
        const py = (j + 0.5) * c.cell - ay;
        const t = l2 > 0 ? Math.min(1, Math.max(0, (px * dx + py * dy) / l2)) : 0;
        const ex = px - t * dx;
        const ey = py - t * dy;
        const d2 = ex * ex + ey * ey;
        if (d2 >= r * r) continue;
        const z = topMm * (1 - d2 / (r * r));
        const idx = j * c.fw + i;
        if (z > (best.get(idx) ?? 0)) best.set(idx, z);
      }
    }
    if (pts.length === 1) break;
  }
  for (const [idx, z] of best) put(c, idx, z, lay);
}

/** Every cell within `bandMm` inside the outline of a rectangle gets another surface (the oozing rim of tape). */
export function rimRect(c: Card2, x0: number, y0: number, x1: number, y1: number, bandMm: number, surf: number): void {
  for (let j = Math.max(0, Math.floor(y0 / c.cell)); j < Math.min(c.fh, Math.ceil(y1 / c.cell)); j++) {
    for (let i = Math.max(0, Math.floor(x0 / c.cell)); i < Math.min(c.fw, Math.ceil(x1 / c.cell)); i++) {
      const x = (i + 0.5) * c.cell;
      const y = (j + 0.5) * c.cell;
      if (x - x0 < bandMm || x1 - x < bandMm || y - y0 < bandMm || y1 - y < bandMm) c.surf[j * c.fw + i] = surf;
    }
  }
}

/** The program's own field (sim/field.ts) as a card: step heights, cling classes as surfaces, glue as wet glue. */
export function cardOfField(f: SimField, baseSurf: number): Card2 {
  const c = makeCard(f.wMm, f.hMm, baseSurf);
  for (let i = 0; i < f.fw * f.fh; i++) {
    c.h[i] = f.step[i] / 100;
    if (c.h[i] > c.hMax) c.hMax = c.h[i];
    if (f.mat[i]) c.surf[i] = SURFACE_OF_CLING[f.mat[i]] ?? baseSurf;
    c.grab[i] = f.grab[i];
  }
  return c;
}

/** The same card as a SimField (so today's blow can run on it): heights to steps, surfaces to the nearest cling class. */
export function fieldOfCard(c: Card2, clingOfSurf: (s: number) => number, emptyField: (w: number, h: number) => SimField, finish: (f: SimField) => void): SimField {
  const f = emptyField(c.wMm, c.hMm);
  for (let i = 0; i < c.fw * c.fh; i++) {
    f.step[i] = Math.min(65535, Math.round(c.h[i] * 100));
    f.mat[i] = clingOfSurf(c.surf[i]);
    f.grab[i] = c.grab[i];
  }
  finish(f);
  return f;
}
