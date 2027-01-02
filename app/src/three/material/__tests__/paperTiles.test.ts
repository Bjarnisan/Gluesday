import { describe, expect, it } from 'vitest';
import { PAPER_BEND } from '../../../model/paperBend';
import { PAPER_GRAIN } from '../../../model/grain';
import { natureOf, sheetColour } from '../../../model/pulp';
import type { PaperTypeId } from '../../../model/types';
import { CARDSTOCKS, EMBOSS_MM, EMBOSS_SPREADS, surfacesOf, PAPER_TYPES, SHELF_PAPERS, WATERCOLOURS, getPaperSurface, getPaperType, isWatercolour, shelfPaperOf } from '../../../model/papers';
import { addFringe, fringeOf } from '../../scene3d/fringe';
import { triangulateSteps } from '../../scene3d/triangulate';
import type { Mesh3D } from '../../scene3d/types';
import { drawnOnce, formTile, paperTile, standardTile, tileTone, embossSlope, standardTileScale } from '../paperTiles';

const OWN = ['washi', 'crepe', 'recycled', 'greyboard', 'kraft', 'laid', 'linen', 'felt'] as const;
/** ... and card stock with a pattern pressed into it: nothing but height. */
const PRESSED = ['cardstock-ribbed', 'cardstock-canvas'] as const;

describe('papers with a tile of their own', () => {
  it('are the eight with strands, ridges, flecks, shives, lines, a weave or a mat', () => {
    expect(PAPER_TYPES.filter((p) => paperTile(p.id)).map((p) => p.id).sort()).toEqual([...OWN, ...PRESSED].sort());
  });
  it.each(OWN)('%s: height has mean 0 and SD 1, the strands stay between 0 and 1', (id) => {
    const t = paperTile(id)!;
    let s = 0, lo = 1, hi = 0;
    for (let i = 0; i < t.h.length; i++) {
      s += t.h[i];
      lo = Math.min(lo, t.pale[i], t.dark[i]);
      hi = Math.max(hi, t.pale[i], t.dark[i]);
    }
    if (id !== 'washi') expect(Math.abs(s / t.h.length)).toBeLessThan(0.01); // (washi: its strands lie on top of the sheet)
    expect(lo).toBeGreaterThanOrEqual(0);
    expect(hi).toBeLessThanOrEqual(1);
    expect(t.darkMean).toBeGreaterThan(0.002);
  });
  it.each(OWN)('%s: Standard and 3D paper draw the same strands', (id) => {
    const t = paperTile(id)!, a = standardTile(t), b = formTile(t, 5);
    for (let i = 0; i < a.length; i += 4 * 997) {
      expect(b[i + 1]).toBe(a[i + 1]);
      expect(b[i + 2]).toBe(a[i + 2]);
    }
  });
  it('keep their colour: the correction is small and is none without strands', () => {
    for (const id of OWN) {
      const s = getPaperSurface(id), k = tileTone(id, [0.6, 0.5, 0.4], s.fleckTint, 1, s.albedo[2], [0, 0]);
      expect(k).toBeGreaterThan(0.7);
      expect(k).toBeLessThan(1.3);
      expect(tileTone(id, [0.6, 0.5, 0.4], [0.4, 0.3, 0.2], 0, 0, [0, 0])).toBe(1);
    }
    expect(tileTone('cardstock', [0.6, 0.5, 0.4], [0.4, 0.3, 0.2], 1, 1)).toBe(1);
  });
});

describe('bits in the pulp', () => {
  const { pale, dark, n, mm } = paperTile('greyboard')!, cm2 = (mm / 10) ** 2;
  /** Spots that pass, counted by their first pixel. */
  const spots = (is: (p: number) => boolean): number => {
    const seen = new Uint8Array(n * n), m = n - 1;
    let count = 0;
    for (let p = 0; p < n * n; p++) {
      if (seen[p] || !is(p)) continue;
      count++;
      const todo = [p];
      seen[p] = 1;
      while (todo.length) {
        const q = todo.pop()!, x = q % n, y = (q - x) / n;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const k = ((y + dy) & m) * n + ((x + dx) & m);
          if (!seen[k] && is(k)) {
            seen[k] = 1;
            todo.push(k);
          }
        }
      }
    }
    return count;
  };

  it('grey board has a few bits of other paper: more white ones than ochre ones, and never many', () => {
    const ochre = spots((p) => Math.min(pale[p], dark[p]) > 0.55) / cm2, white = spots((p) => pale[p] > 0.76 && dark[p] < 0.5) / cm2;
    expect(ochre).toBeGreaterThan(0.5);
    expect(ochre).toBeLessThan(3);
    expect(white).toBeGreaterThan(ochre);
    expect(white).toBeLessThan(20);
  });
  it('kraft has a few dark shives in an even ground (two copies of the tile: some 1.6 times as many on the sheet)', () => {
    const k = paperTile('kraft')!, shives = spots((p) => k.dark[p] > 0.85) / cm2, ground = k.dark.reduce((s, v) => s + (v > 0.35 ? 1 : 0), 0) / k.dark.length;
    expect(k.mm).toBe(mm);
    expect(shives).toBeGreaterThan(1);
    expect(shives).toBeLessThan(6);
    expect(ground).toBeLessThan(0.02);
  });
});

describe('ruled papers', () => {
  it('laid and linen are drawn once (two copies would make a moire), and their lines meet at the edge of the tile', () => {
    expect(OWN.filter(drawnOnce)).toEqual(['laid', 'linen']);
    for (const id of ['laid', 'linen'] as const) {
      const { h, n } = paperTile(id)!;
      // (the step across the edge is like the steps inside)
      const step = (x: number, y: number, dx: number, dy: number) => Math.abs(h[y * n + x] - h[((y + dy) % n) * n + ((x + dx) % n)]);
      let edge = 0, inside = 0;
      for (let i = 0; i < n; i++) {
        edge += step(n - 1, i, 1, 0) + step(i, n - 1, 0, 1);
        inside += step(500, i, 1, 0) + step(505, i, 1, 0) + step(511, i, 1, 0) + step(i, 500, 0, 1) + step(i, 505, 0, 1) + step(i, 511, 0, 1);
      }
      expect(edge / n, id).toBeLessThan(inside / n + 0.05);
    }
  });
});

describe('card stock with a surface', () => {
  const rms = (id: 'cardstock-ribbed' | 'cardstock-canvas', way?: 'x' | 'y'): number => {
    const { h, n, mm } = paperTile(id)!, m = n - 1, k = n / mm / 2;
    let s = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) s += (way === 'y' ? 0 : ((h[y * n + ((x + 1) & m)] - h[y * n + ((x - 1) & m)]) * k) ** 2) + (way === 'x' ? 0 : ((h[((y + 1) & m) * n + x] - h[((y - 1) & m) * n + x]) * k) ** 2);
    return Math.sqrt(s / (n * n));
  };
  it('is height and no print: nothing paler or darker, and the sheet keeps its colour', () => {
    for (const id of PRESSED) {
      const t = paperTile(id)!;
      expect(t.pale.some((v) => v > 0) || t.dark.some((v) => v > 0), id).toBe(false);
      expect(t.single).toBe(true);
      expect(Math.abs(t.h.reduce((a, b) => a + b, 0) / t.h.length)).toBeLessThan(0.01);
      expect(getPaperSurface(id).toothAlbedo).toBeLessThan(0.3 * getPaperSurface('cardstock').toothAlbedo);
    }
  });
  it('is one depth in all views: the slope of 3D paper and photos is that of the tile pressed as deep as Standard draws it', () => {
    for (const id of PRESSED) {
      const p = getPaperType(id), spread = (getPaperSurface(id).bump[0] * p.fiberScaleMm * (0.5 + p.roughness)) / 6;
      expect(spread).toBeCloseTo(EMBOSS_MM[id]! / EMBOSS_SPREADS, 6);
      expect(Math.abs(embossSlope(id)! / (rms(id) * spread) - 1), id).toBeLessThan(0.06);
    }
    expect(embossSlope('linen')).toBeUndefined();
  });
  it('is as wide in Standard, and to the writing on it, as in 3D paper; every other paper keeps its size to the last digit', () => {
    for (const id of PRESSED) expect(standardTileScale(id) * 48).toBeCloseTo(paperTile(id)!.mm, 9);
    for (const p of PAPER_TYPES) if (p.id !== PRESSED[0] && p.id !== PRESSED[1]) expect(standardTileScale(p.id), p.id).toBe(p.fiberScaleMm);
  });
  it('ribs run one way, 0.6 to 1 mm apart, no two alike; canvas goes both ways, 0.5 to 0.8 mm', () => {
    expect(rms('cardstock-ribbed', 'y')).toBeGreaterThan(3 * rms('cardstock-ribbed', 'x'));
    expect(rms('cardstock-canvas', 'y') / rms('cardstock-canvas', 'x')).toBeGreaterThan(0.75);
    expect(rms('cardstock-canvas', 'y') / rms('cardstock-canvas', 'x')).toBeLessThan(1.35);
    /** Distances between the hollows along a line across, mm, of the mean over a strip 3 mm wide. */
    const gaps = (id: 'cardstock-ribbed' | 'cardstock-canvas'): number[] => {
      const { h, n, mm } = paperTile(id)!, px = n / mm, wide = Math.round((id === 'cardstock-ribbed' ? 3 : 12) * px), v = Array.from({ length: n }, (_, y) => { let s = 0; for (let j = -2; j <= 2; j++) for (let x = 0; x < wide; x++) s += h[((y + j + n) % n) * n + x]; return s; });
      const low = v.flatMap((a, y) => (v.slice(Math.max(0, y - 4), y + 5).every((b) => b >= a) ? [y] : []));
      return low.slice(1).map((y, i) => (y - low[i]) / px);
    };
    for (const [id, from, to] of [['cardstock-ribbed', 0.6, 1], ['cardstock-canvas', 0.5, 0.8]] as const) {
      const g = gaps(id).sort((a, b) => a - b), mid = g[g.length >> 1];
      expect(mid, id).toBeGreaterThan(from);
      expect(mid, id).toBeLessThan(to);
      expect(g[Math.floor(0.9 * g.length)] / g[Math.floor(0.1 * g.length)], id).toBeGreaterThan(1.2);
    }
  });
  it('is card stock in everything else: one paper in the list, the same sheet, edge, bend and colour', () => {
    expect(CARDSTOCKS.map((c) => c.label)).toEqual(['Smooth', 'Ribbed', 'Canvas']);
    const of = (id: PaperTypeId) => { const { id: _i, description: _d, ...rest } = getPaperType(id); return rest; };
    for (const id of PRESSED) {
      expect(shelfPaperOf(id)).toBe('cardstock');
      expect(of(id)).toEqual(of('cardstock'));
      expect(PAPER_GRAIN[id]).toEqual(PAPER_GRAIN.cardstock);
      expect(PAPER_BEND[id]).toEqual(PAPER_BEND.cardstock);
      expect(natureOf('a card', id, [0.4, 0.1, 0.1])).toEqual(natureOf('a card', 'cardstock', [0.4, 0.1, 0.1]));
      expect(sheetColour('a card', id, '#b3272d', 0.3)).toBe(sheetColour('a card', 'cardstock', '#b3272d', 0.3));
    }
    expect(surfacesOf('kraft')).toBeNull();
  });
});

describe('the paper list', () => {
  it('shows every paper once, and watercolour paper as one', () => {
    expect(SHELF_PAPERS.map((p) => p.id).sort()).toEqual([...new Set(PAPER_TYPES.map((p) => shelfPaperOf(p.id)))].sort());
    expect(SHELF_PAPERS).toHaveLength(23);
    expect(SHELF_PAPERS[0].id).toBe('cardstock');
  });
  it('watercolour paper has three surfaces, each rougher than the one before', () => {
    expect(WATERCOLOURS.map((w) => w.label)).toEqual(['Smooth', 'Medium', 'Rough']);
    const cells = WATERCOLOURS.map((w) => getPaperSurface(w.id).bump[3] * getPaperType(w.id).fiberScaleMm);
    expect(cells[0]).toBeLessThan(cells[1]);
    expect(cells[1]).toBeLessThan(cells[2]);
    expect(PAPER_TYPES.filter((p) => isWatercolour(p.id))).toHaveLength(3);
    expect(shelfPaperOf('kraft')).toBe('kraft');
  });
});

describe('long fibres at a tear', () => {
  const steps = triangulateSteps([[[0, 0], [40, 0], [40, 20], [0, 20]]], 4, (u, v) => Math.min(u, 40 - u, v, 20 - v));
  let step = steps.next();
  while (!step.done) step = steps.next();
  const tri = step.value!, n = tri.xy.length / 2, flat = (k: number) => new Float32Array(k * n);
  const position = flat(3);
  for (let i = 0; i < n; i++) position.set([tri.xy[2 * i], tri.xy[2 * i + 1], 0.2], 3 * i);
  const index = Uint32Array.from([...tri.index, ...tri.index]);
  const bare: Mesh3D = {
    position, normal: flat(3), uv: flat(2), paperMm: flat(2), edgeMm: flat(1), index,
    groups: [{ start: 0, count: tri.index.length, side: 'front' }, { start: tri.index.length, count: tri.index.length, side: 'back' }],
  } as unknown as Mesh3D;
  const grow = (seed: number, strength: number) => addFringe(bare, tri, fringeOf('washi')!, seed, strength, () => 0);

  it('grow only where told: the torn side of a fetched half', () => {
    const m = addFringe(bare, tri, fringeOf('washi')!, 5, 1, () => 0, (x) => x > 39.9);
    expect(m.index.length).toBeGreaterThan(index.length);
    // (roots on the right side: a fibre reaches 5 mm and its root 0.35 mm at most)
    for (let i = n; i < m.position.length / 3; i++) expect(m.position[3 * i]).toBeGreaterThan(34);
    expect(m.index.length).toBeLessThan(grow(5, 1).index.length);
  });

  it('belong to the front, and leave the other sides as they were', () => {
    const m = grow(5, 1), verts = m.position.length / 3, more = m.index.length - index.length;
    expect(more).toBeGreaterThan(0);
    expect(m.groups[0].count).toBe(tri.index.length + more);
    expect(m.groups[1].start).toBe(tri.index.length + more);
    expect([...m.index.subarray(m.groups[1].start)]).toEqual([...tri.index]);
    expect(m.index.every((i) => i < verts)).toBe(true);
    expect(m.position.every(Number.isFinite)).toBe(true);
    for (const [a, k] of [[m.normal, 3], [m.uv, 2], [m.paperMm, 2], [m.edgeMm, 1]] as const) expect(a.length).toBe(k * verts);
  });
  it('are the same every time, more with more Edge fibres, and none for other papers', () => {
    expect(grow(5, 1).position).toEqual(grow(5, 1).position);
    expect(grow(5, 2).index.length).toBeGreaterThan(grow(5, 0.5).index.length);
    expect(fringeOf('cardstock')).toBeUndefined();
  });
  it('stay above what they lie on and near the sheet', () => {
    const p = grow(9, 1).position;
    for (let i = 3 * n; i < p.length; i += 3) {
      expect(p[i + 2]).toBeGreaterThan(0);
      expect(p[i]).toBeGreaterThan(-6);
      expect(p[i]).toBeLessThan(46);
    }
  });
});
