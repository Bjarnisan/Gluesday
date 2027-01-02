/** The thin creases of paper that small hands carried about (raytrace/shape/thin.ts): a sparse net on some pieces, none on others. */
import { beforeAll, describe, expect, it } from 'vitest';
import { engine } from '../../../engine/Engine';
import { pointInRings, type Ring } from '../../../geometry/polygon';
import { createProject, createShapeLayer, DEFAULT_LIGHTING } from '../../../model/factory';
import type { Layer, Project, Vec2 } from '../../../model/types';
import { SceneBuilder, type Scene3D } from '../../../three/scene3d';
import { gripsOf } from '../grips';
import { creasesOf, kinkHeight, type Kink } from '../kinks';
import { LIFE } from '../life';
import { thinOf } from '../thin';

const strip = (w: number, h: number): Ring => [[0, 0], [w, 0], [w, -h], [0, -h]];
const nets = (ring: Ring, skill: number, n: number): { folds: Kink[]; thin: Kink[] }[] => Array.from({ length: n }, (_, k) => { const o = { seed: 500 + 13 * k, rings: [ring], thicknessMm: 0.22, skill }, folds = gripsOf(o); return { folds, thin: thinOf({ ...o, folds }) }; });
const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
const ends = (k: Kink): [Vec2, Vec2] => [k.at[0], k.at[k.at.length - 1]];

describe('the thin creases of a piece', () => {
  it('two pieces in three have some at Daycare, one in two at Kindergarten, half as many; none from Weekend crafter up', () => {
    const at = (skill: number, ring = strip(100, 40)) => { const q = nets(ring, skill, 300), some = q.filter((e) => e.thin.length); return { share: some.length / q.length, many: mean(some.map((e) => e.thin.length)), least: Math.min(...some.map((e) => e.thin.length)), most: Math.max(...some.map((e) => e.thin.length)) }; };
    const [day, kinder] = [at(0), at(0.25)];
    expect(Math.abs(day.share - 2 / 3)).toBeLessThan(0.07);
    expect(Math.abs(kinder.share - 1 / 2)).toBeLessThan(0.07);
    expect(day.many).toBeGreaterThan(11);
    expect(day.many).toBeLessThan(17);
    expect(day.least).toBeGreaterThan(6);
    expect(day.most).toBeLessThan(23);
    expect(kinder.many / day.many).toBeGreaterThan(0.4);
    expect(kinder.many / day.many).toBeLessThan(0.65);
    for (const skill of [0.5, 0.75, 1]) expect(nets(strip(100, 40), skill, 60).every((e) => !e.thin.length)).toBe(true);
    // (a small piece was hardly held)
    const small = nets(strip(16, 12), 0, 300);
    expect(small.filter((e) => e.thin.length).length / 300).toBeLessThan(0.4);
    expect(Math.max(...small.map((e) => e.thin.length))).toBeLessThan(4);
  });

  it('5 to 30 mm long, inside the piece, straight or with one bend; some meet in threes', () => {
    let bent = 0, straight = 0, threes = 0, pieces = 0;
    for (const { thin } of nets(strip(100, 40), 0, 80)) {
      if (!thin.length) continue;
      pieces++;
      const from = new Map<string, number>();
      for (const k of thin) {
        expect(k.long).toBeGreaterThan(4.4);
        expect(k.long).toBeLessThan(30.01);
        const way = k.at.slice(1).map(([x, y], i) => Math.atan2(y - k.at[i][1], x - k.at[i][0])), turns = way.slice(1).filter((w, i) => Math.abs(Math.sin(w - way[i])) > 1e-3).length;
        expect(turns).toBeLessThan(2);
        if (turns) bent++; else straight++;
        expect(k.at.slice(1, -2).every(([x, y]) => pointInRings(x, y, [strip(100, 40)]))).toBe(true);
        const at = k.at[0].join(); from.set(at, (from.get(at) ?? 0) + 1);
      }
      threes += [...from.values()].filter((n) => n === 3).length;
      // (a speck only where three meet)
      for (const k of thin) if (k.pale!.length) expect(from.get(k.at[0].join())).toBe(3);
    }
    expect(bent / (bent + straight)).toBeGreaterThan(0.2);
    expect(straight / (bent + straight)).toBeGreaterThan(0.4);
    expect(threes / pieces).toBeGreaterThan(1);
  });

  it('closer together near the edges than in the middle, with empty places of 2 cm and more', () => {
    let rim = 0, middle = 0, wide = 0, n = 0;
    for (const { thin } of nets(strip(100, 40), 0, 120)) {
      if (!thin.length) continue;
      const pts = thin.flatMap((k) => k.at);
      for (const [x, y] of pts) if (Math.min(x, 100 - x, -y, 40 + y) < 8) rim++; else middle++;
      // the widest round place without any
      let most = 0;
      for (let x = 10; x <= 90; x += 4) for (let y = -10; y >= -30; y -= 4) most = Math.max(most, Math.min(...pts.map(([a, b]) => Math.hypot(a - x, b - y))));
      n++; if (2 * most > 20) wide++;
    }
    // (so much of the strip is nearer than 8 mm to its edge)
    const area = 1 - (84 * 24) / 4000;
    expect(rim / area / (middle / (1 - area))).toBeGreaterThan(1.15);
    expect(wide / n).toBeGreaterThan(0.8);
  });

  it('none goes across a large fold: they end at it', () => {
    const over = ([ax, ay]: Vec2, [bx, by]: Vec2, [cx, cy]: Vec2, [dx, dy]: Vec2): boolean => { const q = (px: number, py: number, rx: number, ry: number, sx: number, sy: number): number => (rx - px) * (sy - py) - (ry - py) * (sx - px); return q(ax, ay, bx, by, cx, cy) * q(ax, ay, bx, by, dx, dy) < -1e-9 && q(cx, cy, dx, dy, ax, ay) * q(cx, cy, dx, dy, bx, by) < -1e-9; };
    let both = 0, meet = 0;
    for (const { folds, thin } of nets(strip(60, 26), 0, 500)) for (const f of folds.filter((k) => !k.beside)) for (const k of thin) {
      both++;
      for (let i = 1; i < k.at.length - 1; i++) for (let j = 1; j < f.at.length; j++) expect(over(k.at[i - 1], k.at[i], f.at[j - 1], f.at[j])).toBe(false);
      if (f.at.some(([x, y]) => Math.hypot(x - ends(k)[1][0], y - ends(k)[1][1]) < 0.6)) meet++;
    }
    expect(both).toBeGreaterThan(300);
    expect(meet).toBeGreaterThan(5);
  });

  it('very shallow: beside it the paper is 2 to 5 % lighter on one side and as much darker on the other, and that within a mm', () => {
    const tone = (slope: number): number => ((1 - DEFAULT_LIGHTING.ambient) * Math.abs(slope)) / Math.tan((DEFAULT_LIGHTING.elevationDeg * Math.PI) / 180), at: number[] = [];
    for (const { thin } of nets(strip(100, 40), 0, 60)) for (const k of thin) {
      const z = kinkHeight([k]), [a, b] = [k.at[1], k.at[2]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, i = Math.floor(k.at.length / 2), m = k.at[i];
      if (Math.abs(Math.atan2(k.at[i + 1][1] - m[1], k.at[i + 1][0] - m[0]) - Math.atan2(ny === 0 ? 0 : b[1] - a[1], b[0] - a[0])) > 1e-6) continue;
      const slope = (d: number): number => (z(m[0] + nx * (d + 0.05), m[1] + ny * (d + 0.05)) - z(m[0] + nx * (d - 0.05), m[1] + ny * (d - 0.05))) / 0.1;
      expect(slope(0.4) * slope(-0.4)).toBeLessThan(0);
      at.push(tone(slope(0.4)));
      expect(tone(slope(1.4))).toBeLessThan(0.005);
      expect(Math.abs(z(m[0], m[1]))).toBeLessThan(0.15);
    }
    at.sort((p, q) => p - q);
    expect(at.length).toBeGreaterThan(200);
    expect(at[Math.floor(0.05 * at.length)]).toBeGreaterThan(0.02);
    expect(at[Math.floor(0.95 * at.length)]).toBeLessThan(0.055);
  });

  it('leaves no pale line, only a few specks; every piece has its own', () => {
    for (const { thin } of nets(strip(100, 40), 0, 40)) {
      const map = creasesOf(thin, 100, 40);
      if (!map || !thin.length) continue;
      let pale = 0;
      for (let q = 0; q < map.data.length; q += 4) if (map.data[q] > 20) pale++;
      // (mm2 of 4000)
      expect(pale * 0.16).toBeLessThan(12);
    }
    // (and the line of a large fold stays as it is beside them)
    for (const { folds, thin } of nets(strip(60, 26), 0, 60)) if (folds.length && thin.length) expect(creasesOf([...folds, ...thin.map((k) => ({ ...k, pale: [] }))], 60, 26)!.data).toEqual(creasesOf(folds, 60, 26)!.data);
    const [a, b] = nets(strip(100, 40), 0, 12).filter((e) => e.thin.length);
    expect(a.thin.map((k) => k.at)).not.toEqual(b.thin.map((k) => k.at));
    expect(nets(strip(100, 40), 0, 6)).toEqual(nets(strip(100, 40), 0, 6));
  });
});

describe('on a card', () => {
  beforeAll(() => { (globalThis as unknown as { requestAnimationFrame: unknown }).requestAnimationFrame ??= () => 0; engine.builder.setWorkers(false); });
  const card = (handV: Layer['handV'], skill: number): Project => {
    const p = createProject({ dpi: 200, sizeMm: { w: 100, h: 70 } }), K = 200 / 25.4;
    p.id = 'carried';
    p.layers = [0, 1, 2].map((i) => ({ ...createShapeLayer(p, 'rect', '#6a4aa0'), id: `l${i}`, handV, seed: 60 + 17 * i, width: 80 * K, height: 18 * K, look: { cut: { tool: 'scissors', skill }, paper: { type: 'construction' } }, transform: { x: 50 * K, y: (12 + 23 * i) * K, rotation: 0, scale: 1, flipX: false } }) as Layer);
    return p;
  };
  const scene = async (p: Project, photo: boolean): Promise<Scene3D> => { for (const l of p.layers) await engine.builder.ensure(p, l); return new SceneBuilder().build(engine.renderInput(p), photo ? { photo: LIFE } : {}); };
  const places = (s: Scene3D): number[][] => s.sheets.map((m) => [...m.mesh.position]);

  it.each([false, true])('a small child\'s paper has them in both views, a Weekend crafter\'s is as it was to the bit (photo: %s)', async (photo) => {
    expect(places(await scene(card(5, 0), photo))).not.toEqual(places(await scene(card(4, 0), photo)));
    expect(places(await scene(card(5, 0.5), photo))).toEqual(places(await scene(card(4, 0.5), photo)));
  }, 120000);
});
