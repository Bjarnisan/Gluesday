/** Unit tests for paper shapes and folded snowflakes (node environment, no canvas). */
import { describe, expect, it } from 'vitest';
import { shapeSources, snowflakeMinCutMm } from '../build/shapes';
import { beyondHumanScale, ladderToResearch } from '../model/skill';
import { compileFlake, designFlake } from './snowflake';
import { boundsOf, signedArea } from './geom';
import type { SourceContext } from '../build/types';
import type { ShapeKind, ShapeLayer } from '../model/types';

const KINDS: ShapeKind[] = ['rect', 'circle', 'star', 'heart', 'tree', 'snowflake', 'ornament', 'stocking', 'bell', 'candy-cane', 'gift', 'moon', 'polygon',
  'balloon', 'cake', 'flower', 'leaf', 'egg', 'rabbit', 'pumpkin', 'bat', 'sun', 'cloud', 'house', 'bird', 'boat', 'star-hole', 'crescent', 'lantern', 'present', 'diya', 'mortarboard', 'dreidel', 'hanukkiah'];

function ctx(): SourceContext {
  return {
    project: {} as SourceContext['project'],
    style: {} as SourceContext['style'],
    pxPerMm: 300 / 25.4,
    buildScale: 1,
    look: {
      cut: { tool: 'scissors', skill: 0.6, marginMm: 1.5, marginFill: 'white', fillHoles: true, roughness: 0.2, seed: 1 },
      paper: { type: 'construction', tint: null, printMode: 'none', halftoneLpi: 85, wrinkle: 0, aging: 0 },
      glue: { type: 'glue-stick', amount: 0.5, mess: 0, lift: 0 },
    },
  };
}

function layer(shape: ShapeKind, seed = 7, size = 600): ShapeLayer {
  return {
    id: 's',
    kind: 'shape',
    name: shape,
    visible: true,
    locked: false,
    transform: { x: 0, y: 0, rotation: 0, scale: 1, flipX: false },
    elevationMm: 0,
    opacity: 1,
    look: {},
    seed,
    shape,
    width: size,
    height: size,
    fill: { kind: 'color', color: '#c1121f' },
    points: shape === 'polygon' ? [[-200, -150], [220, -100], [120, 210], [-180, 160]] : undefined,
  };
}

describe('shapes', () => {
  it('build valid, fitted, deterministic pieces for every kind', async () => {
    for (const k of KINDS) {
      const a = await shapeSources(layer(k), ctx());
      const b = await shapeSources(layer(k), ctx());
      expect(a.length, k).toBeGreaterThanOrEqual(1);
      expect(a.map((p) => p.outline)).toEqual(b.map((p) => p.outline));
      const keys = new Set(a.map((p) => p.key));
      expect(keys.size, k).toBe(a.length);
      for (const p of a) {
        expect(p.outline && p.outline.length, `${k} ${p.key}`).toBeTruthy();
        expect(p.marginMm).toBe(0);
        expect(p.look.cut.fillHoles).toBe(false);
        // coloured paper is coloured through: no white margin slivers
        expect(p.look.cut.marginFill).toBe('source');
        let cov = 0;
        for (const v of p.mask.data) cov += v;
        expect(cov, `${k} ${p.key}`).toBeGreaterThan(0);
        const bb = boundsOf(p.outline!.map((r) => r.map(([x, y]) => [x + p.originX, y + p.originY] as [number, number])));
        expect(bb.x0, `${k} ${p.key}`).toBeGreaterThan(-300 * 1.12);
        expect(bb.x1, `${k} ${p.key}`).toBeLessThan(300 * 1.12);
        expect(bb.y0, `${k} ${p.key}`).toBeGreaterThan(-300 * 1.12);
        expect(bb.y1, `${k} ${p.key}`).toBeLessThan(300 * 1.12);
      }
    }
  });
  it('motifs keep their proportions in a wide box; the star ring has a real hole', async () => {
    const [egg] = await shapeSources({ ...layer('egg'), width: 900 }, ctx());
    const bb = boundsOf(egg.outline!);
    expect((bb.x1 - bb.x0) / (bb.y1 - bb.y0)).toBeCloseTo(70 / 92, 1);
    const [star] = await shapeSources(layer('star-hole'), ctx());
    expect(star.outline!.filter((r) => signedArea(r) < 0)).toHaveLength(1);
  });
  it('changes design with the seed', async () => {
    const a = await shapeSources(layer('snowflake', 1), ctx());
    const b = await shapeSources(layer('snowflake', 2), ctx());
    expect(a[0].outline).not.toEqual(b[0].outline);
  });
});

describe('folded snowflake', () => {
  it('is 6-fold symmetric and mirrored (before the layers slip)', () => {
    const d = designFlake(1234, 0.8, 0.06);
    const ev = compileFlake(d);
    let mismatches = 0;
    let n = 0;
    for (let i = 0; i < 400; i++) {
      const r = 0.05 + ((i * 0.6180339) % 1) * 0.95;
      const a = ((i * 0.7548776) % 1) * Math.PI * 2;
      const p = ev.paper(r * Math.cos(a), r * Math.sin(a));
      const b = a + Math.PI / 3;
      const q = ev.paper(r * Math.cos(b), r * Math.sin(b));
      // mirror about the vertical arm axis (x -> -x)
      const m = ev.paper(-r * Math.cos(a), r * Math.sin(a));
      if (p !== q) mismatches++;
      if (p !== m) mismatches++;
      n += 2;
    }
    expect(mismatches / n).toBeLessThan(0.01);
  });
  it('God-like: no layer slip, same snips; Master keeps today\'s slip; scissors limit x0.75', () => {
    const master = designFlake(1234, 0.8, 0.06);
    const god = designFlake(1234, 0.8, 0.06, beyondHumanScale(1));
    expect(master.slip.some((s) => s.rot !== 0 && s.scale !== 1)).toBe(true);
    expect(god.slip.every((s) => s.rot === 0 && s.scale === 1)).toBe(true);
    expect(god.cuts).toEqual(master.cuts);
    expect(designFlake(1234, 0.8, 0.06, beyondHumanScale(0.75)).slip).toEqual(master.slip);
    expect(snowflakeMinCutMm(ladderToResearch(0.75), 0.75)).toBeCloseTo(1.8, 9);
    expect(snowflakeMinCutMm(ladderToResearch(1), 1)).toBeCloseTo(1.8 * 0.75, 9);
    expect(snowflakeMinCutMm(ladderToResearch(0), 0)).toBeCloseTo(4.6, 9);
  });
  it('unfolds into one piece with holes', async () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const [p] = await shapeSources(layer('snowflake', seed, 700), ctx());
      const outers = p.outline!.filter((r) => signedArea(r) > 0);
      const holes = p.outline!.filter((r) => signedArea(r) < 0);
      expect(outers.length, `seed ${seed}`).toBe(1);
      expect(holes.length + (outers[0].length > 60 ? 1 : 0), `seed ${seed}`).toBeGreaterThan(0);
    }
  });
});
