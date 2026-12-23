/** Papers with a structure of their own in the ray tracer: washi, crepe, recycled. */
import { describe, expect, it } from 'vitest';
import { getPaperType } from '../../model/papers';
import { paperPbr } from '../../three/material/params';
import { paperTile } from '../../three/material/paperTiles';
import { grainOf } from '../materials';
import { matterOf, matterRows, photoMaterial } from '../matter/table';
import { ownLevels, paperDetailOf, withOwn } from '../paper';
import type { RtMaterial } from '../scene';

const sheet = (id: 'washi' | 'crepe' | 'recycled' | 'cardstock'): RtMaterial => {
  const p = paperPbr(getPaperType(id), 'front');
  return {
    color: [0.5, 0.2, 0.2], transmit: p.transmittance, thicknessMm: 0.1, roughness: 0.4, f0: 0.04, tooth: 0, matter: matterOf(id, 'front'),
    paper: withOwn(paperDetailOf(p, 7), id, p, [0.5, 0.2, 0.2], () => 0),
  };
};

describe('papers with a structure of their own', () => {
  it('take their relief and strands from the tile Standard and 3D paper draw', () => {
    for (const id of ['washi', 'crepe', 'recycled'] as const) {
      const p = sheet(id).paper!;
      expect(p.own).toBe(id);
      expect(p.tooth.tileMm).toBe(paperTile(id)!.mm);
      expect(p.tooth.slope).toBeGreaterThan(0.05);
      // the strands, ridges and flecks leave the sheet as a whole its colour (surface.ts withStrands, two copies of the tile)
      const t = paperTile(id)!, n = t.pale.length, L = 0.2126 * 0.5 + 0.7874 * 0.2, dark = 0.2126 * p.fleckTint[0] + 0.7152 * p.fleckTint[1] + 0.0722 * p.fleckTint[2];
      let sum = 0;
      for (let i = 0; i < n; i++) {
        const j = (i * 7919 + 4321) % n, light = Math.min(1, p.lightFibres * Math.max(t.pale[i], 0.85 * t.pale[j])), deep = Math.min(1, p.darkFlecks * Math.max(t.dark[i], 0.85 * t.dark[j]));
        sum += (L + (0.45 + 0.55 * L - L) * light) * (1 - (1 - dark) * deep) * p.ownTone!;
      }
      expect(Math.abs(sum / n / L - 1), id).toBeLessThan(0.02);
    }
    expect(sheet('cardstock').paper!.own).toBeUndefined();
    const l = ownLevels('washi', 7);
    expect(l.map((x) => x[0].length)).toEqual([4 << 20, 4 << 20]);
    expect(ownLevels('washi', 7)).toBe(l);
  });

  it('keep their strands in a photo, and are denser where these lie', () => {
    expect(photoMaterial(sheet('washi')).paper!.lightFibres).toBeGreaterThan(0);
    expect(photoMaterial(sheet('cardstock')).paper!.lightFibres).toBe(0);
    const [w, c, d] = (['washi', 'crepe', 'cardstock'] as const).map((id) => matterRows([sheet(id)], ['coarse', 'fine'])[11]);
    expect(w).toBeGreaterThan(1);
    expect(c).toBe(0);
    expect(d).toBe(0);
  });

  it('run the way the sheet was cut from its paper', () => {
    const a = 0.7;
    const xy = [[0, 0], [60, 0], [60, 40], [0, 40], [90, 90]];
    // (the last point is a loose fibre at the tear: it says nothing about the sheet)
    const mesh = {
      position: Float32Array.from(xy.flatMap(([x, y]) => [x, y, 0])),
      paperMm: Float32Array.from(xy.flatMap(([x, y], i) => (i === 4 ? [5, 5] : [x * Math.cos(a) + y * Math.sin(a), y * Math.cos(a) - x * Math.sin(a)]))),
      edgeMm: Float32Array.from([1, 1, 1, 1, 0]),
    };
    expect(grainOf(mesh)).toBeCloseTo(a, 5);
  });
});
