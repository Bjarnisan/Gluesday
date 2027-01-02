/** The white core of printed paper shows where the blades leaned outwards, snip by snip (cut/lean.ts), and a worn piece has lost print at its corners and creases (build/rubbed.ts). */
import { beforeAll, describe, expect, it } from 'vitest';
import { leanIn, leanOut, leansOf } from '../lean';
import { MM, circleRing, lookFor, source } from './fixtures';
import { rasterizePiece } from '../../build/rasterize';
import { paintRubbed } from '../../build/rubbed';
import { cutPiece } from '..';
import { engine } from '../../engine/Engine';
import type { Ring } from '../../geometry/polygon';
import { hashSeed } from '../../util/random';
import { createProject, createShapeLayer, NEW_PIECE_MARKS } from '../../model/factory';
import { resolveLook } from '../../model/look';
import { bladesLean, RIM_MOST, rimWander } from '../../model/rimWander';
import type { Layer, PaperParams, Project, ShapeLayer, Vec2 } from '../../model/types';
import { normalizeProject } from '../../project/zip';
import { PIECE_FS } from '../../render/shaders/piece';
import { SceneBuilder } from '../../three/scene3d';

const box = (w: number, h: number): Ring => { const out: Ring = [], go = (a: Vec2, b: Vec2): void => { for (let i = 0; i < 30; i++) out.push([(a[0] + ((b[0] - a[0]) * i) / 30) * MM, (a[1] + ((b[1] - a[1]) * i) / 30) * MM]); }; go([5, 5], [5 + w, 5]); go([5 + w, 5], [5 + w, 5 + h]); go([5 + w, 5 + h], [5, 5 + h]); go([5, 5 + h], [5, 5]); return out; };
const wanderAt = (skill: number): number => rimWander({ skill, unevenRim: true });
const leans = (ring: Ring, seed: number, skill = 0.25, knife = false) => leansOf(ring, { mm: MM, wander: wanderAt(skill), cut: { skill, tool: knife ? 'knife' : 'scissors' }, seed });
/** Of so many pieces: what share of the edge shows its side, and how broad it is where it does. */
function shown(ring: Ring, skill: number, n = 60): { on: number; broad: number; none: number } {
  let on = 0, all = 0, broad = 0;
  for (let seed = 1; seed <= n; seed++) {
    const l = leans(ring, seed, skill);
    ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]), v = (l.from[i] + l.to[i]) / 2; all += len; if (v > 0.1) { on += len; broad += v * len; } });
  }
  return { on: on / all, broad: broad / on, none: 1 - on / all };
}

describe('the lean of each snip', () => {
  it('a snip ends where the line turns: every corner of a box begins one, and within a snip the lean changes little by little', () => {
    const ring = box(50, 30);
    for (let seed = 1; seed < 40; seed++) {
      const l = leans(ring, seed), starts = new Set(l.starts);
      for (const corner of [0, 30, 60, 90]) expect(starts.has(corner), `corner ${corner}`).toBe(true);
      for (let i = 0; i < ring.length; i++) {
        const next = (i + 1) % ring.length;
        // (no jump inside a snip; a jump is where the blades were set on again)
        if (!starts.has(next)) expect(Math.abs(l.to[i] - l.from[next])).toBeLessThan(1e-5);
        expect(Math.abs(l.to[i] - l.from[i])).toBeLessThan(0.5);
      }
    }
  });

  it('a gentle turn ends a snip too: of a figure with fourteen sides each side is one, whatever way it is drawn', () => {
    const P = 14, per = 9, at = (i: number): Vec2 => [(30 + 20 * Math.cos((2 * Math.PI * i) / P)) * MM, (30 + 20 * Math.sin((2 * Math.PI * i) / P)) * MM];
    const ring: Ring = Array.from({ length: P * per }, (_, k): Vec2 => { const a = at(Math.floor(k / per)), b = at(Math.floor(k / per) + 1), t = (k % per) / per; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; });
    for (let seed = 1; seed < 20; seed++) expect([...leans(ring, seed).starts].sort((a, b) => a - b)).toEqual(Array.from({ length: P }, (_, i) => i * per));
  });

  it('it goes by the cuts and not by the place: the same snips moved and turned have the same leans, other snips others', () => {
    const ring = box(50, 30), c = Math.cos(0.7), s = Math.sin(0.7), moved = ring.map(([x, y]): Vec2 => [x * c - y * s + 300, x * s + y * c + 80]);
    const near = (a: Float32Array, b: Float32Array): number => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
    expect(near(leans(ring, 5).from, leans(moved, 5).from)).toBeLessThan(1e-3);
    expect(near(leans(ring, 5).from, leans(ring, 6).from)).toBeGreaterThan(0.5);
  });

  it('it comes and goes: broad on some snips, gone on others; more evenly from a surer hand, even from a perfect one', () => {
    for (const ring of [box(50, 30), circleRing(30 * MM, 30 * MM, 20 * MM)]) {
      const [child, hobby, master] = [0.25, 0.5, 0.75].map((s) => shown(ring, s));
      for (const q of [child, hobby]) { expect(q.on).toBeGreaterThan(0.35); expect(q.on).toBeLessThan(0.75); expect(q.broad).toBeGreaterThan(0.8); }
      expect(master.on).toBeGreaterThan(child.on + 0.1);
      expect(shown(ring, 1).on).toBe(1);
      const even = leans(ring, 3, 1);
      expect(even.from.every((v) => v === 1) && even.to.every((v) => v === 1)).toBe(true);
    }
  });

  it('a knife goes on for longer than scissors close', () => {
    const ring = circleRing(60 * MM, 60 * MM, 50 * MM), count = (knife: boolean): number => Array.from({ length: 20 }, (_, k) => leans(ring, k + 1, 0.5, knife).starts.length).reduce((a, b) => a + b, 0);
    expect(count(true)).toBeLessThan(0.95 * count(false));
  });
});

describe('in the fields of a piece', () => {
  const made = (leaned: boolean, skill = 0.25, more: object = {}) => {
    const look = lookFor('scissors', skill, { seed: 4, v: 2, handCut: true, unevenRim: true, ...(leaned ? { leans: true } : {}), ...more }), src = { ...source({ width: 0, height: 0, data: new Uint8Array(0) }, { ...look, paper: { ...look.paper, type: 'glossy-photo' } }, { outline: [box(50, 30)] }) };
    const cut = cutPiece(src, MM);
    return { cut, piece: rasterizePiece(src, cut, MM) };
  };

  it('near the cut every pixel says how the blades leaned, as the snip nearest to it did; further in there is nothing', () => {
    const { piece: p } = made(true), { width: w, fields: F } = p, seen: number[] = [];
    let odd = 0;
    for (let k = 0; k < F.length; k += 4) {
      const d = Math.abs(F[k]) / MM, b = F[k + 2];
      if (d < 0.9 && b <= 0) { expect(b).toBeLessThanOrEqual(-0.5); expect(b).toBeGreaterThanOrEqual(-1); seen.push(leanOut(b)); } else if (d > 1.4 && b < 0) odd++;
    }
    expect(odd).toBe(0);
    expect(w).toBeGreaterThan(100);
    expect(Math.max(...seen)).toBeGreaterThan(1.2);
    expect(Math.min(...seen)).toBe(0);
  });

  it('beside every bit of the outline the number is that of its own snip, also where another side is as near as a mm', () => {
    const { cut: c, piece: p } = made(true), ring = c.rings[0], l = leansOf(ring, { mm: MM, wander: wanderAt(0.25), cut: { skill: 0.25, tool: 'scissors' }, seed: hashSeed(1234, 'main', 0) });
    let n = 0;
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length], long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let d = 5; d < long - 5; d += 3) {
        const t = d / long, x = Math.floor(a[0] + (b[0] - a[0]) * t - (p.x - 0)), y = Math.floor(a[1] + (b[1] - a[1]) * t - (p.y - 0));
        const b2 = p.fields[4 * (y * p.width + x) + 2], has = leanOut(b2), want = l.from[i] + (l.to[i] - l.from[i]) * t;
        // (where a slit or a crease meets the edge it says that instead)
        if (b2 > 0) continue;
        n++;
        expect(Math.abs(has - want), `${i} at ${d.toFixed(0)}`).toBeLessThan(0.12);
      }
    });
    expect(n).toBeGreaterThan(200);
  });

  it('a crease that runs out over the edge is a crease there, too', () => {
    const look = lookFor('scissors', 0.25, { seed: 4, unevenRim: true, leans: true }), src = source({ width: 0, height: 0, data: new Uint8Array(0) }, look, { outline: [box(50, 30)] }), rings = [box(50, 30)];
    const p = rasterizePiece(src, { rings, slits: [], creases: [{ a: [30 * MM, 2 * MM], b: [30 * MM, 20 * MM], strength: 0.8 }], flaps: [] }, MM), at = (x: number, y: number): number => p.fields[4 * (Math.round(y * MM - p.y) * p.width + Math.round(x * MM - p.x)) + 2];
    expect(at(30, 5.4)).toBeGreaterThan(0.1);
    expect(at(34, 5.4)).toBeLessThan(-0.4);
  });

  it('without the mark the fields, the picture and the outline are as they were, to the bit', () => {
    const [a, b] = [made(false), made(true)];
    expect(a.piece.fields.some((v, k) => k % 4 === 2 && v < 0)).toBe(false);
    expect(b.piece.rings).toEqual(a.piece.rings);
    expect(b.piece.albedo.data).toEqual(a.piece.albedo.data);
    // (all but the third number)
    expect(b.piece.fields.filter((_, k) => k % 4 !== 2)).toEqual(a.piece.fields.filter((_, k) => k % 4 !== 2));
    expect(b.piece.version).not.toBe(a.piece.version);
  });

  it('what is laid down is read again, and a crease stays a crease', () => {
    for (const v of [0, 0.3, 1, RIM_MOST]) expect(leanOut(leanIn(v))).toBeCloseTo(v, 6);
    expect([leanOut(0), leanOut(0.7)]).toEqual([1, 1]);
    expect([bladesLean({ tool: 'scissors', leans: true }), bladesLean({ tool: 'torn', leans: true }), bladesLean({ tool: 'burned', leans: true }), bladesLean({ tool: 'laser', leans: true }), bladesLean({ tool: 'scissors' })]).toEqual([true, false, false, false, false]);
  });

  it('Standard reads the same number in its shader: below -0.25 how broad, by the same sum', () => {
    expect(PIECE_FS).toContain(`clamp((tornBack - 0.5) * ${(2 * RIM_MOST).toFixed(1)}, 0.0, ${RIM_MOST.toFixed(1)})`);
    expect(PIECE_FS).toContain('if (u_rimWander < 0.0) return g_rimLean;');
  });
});

describe('print that is gone', () => {
  const sheet = (much: number, seed = 3, creases: { a: Vec2; b: Vec2; strength: number }[] = []) => {
    const w = Math.round(60 * MM), h = Math.round(40 * MM), d = new Uint8ClampedArray(4 * w * h);
    for (let k = 0; k < d.length; k += 4) d.set([30, 50, 90, 255], k);
    paintRubbed(d, w, h, 0, 0, { rings: [box(50, 30)], creases }, { mm: MM, much, seed, core: [246, 244, 238] });
    const gone = (x0: number, y0: number, x1: number, y1: number): number => { let n = 0, all = 0; for (let y = Math.round(y0 * MM); y < y1 * MM; y++) for (let x = Math.round(x0 * MM); x < x1 * MM; x++, all++) if (d[4 * (y * w + x)] > 120) n++; return n / all; };
    return { d, gone };
  };

  it('at corners only, a mm or two in, and more on a piece that is more worn; none on a new one', () => {
    const at = (much: number): number => { let sum = 0; for (let seed = 1; seed < 12; seed++) { const { gone } = sheet(much, seed); for (const [x, y] of [[5, 5], [53, 5], [5, 33], [53, 33]]) sum += gone(x, y, x + 2, y + 2); expect(gone(8.2, 5, 51.8, 35)).toBe(0); expect(gone(5, 8.2, 55, 31.8)).toBe(0); } return sum; };
    expect(at(0.9)).toBeGreaterThan(2 * at(0.3));
    expect(at(0.3)).toBeGreaterThan(0.1);
    expect(at(0)).toBe(0);
    // (some corners, not each of them)
    let hit = 0;
    for (let seed = 1; seed < 21; seed++) for (const [x, y] of [[5, 5], [53, 5], [5, 33], [53, 33]]) if (sheet(0.3, seed).gone(x, y, x + 2, y + 2) > 0) hit++;
    expect(hit).toBeGreaterThan(20);
    expect(hit).toBeLessThan(65);
  });

  it('along a crease in a thin broken line', () => {
    let on = 0;
    for (let seed = 1; seed < 8; seed++) {
      const { gone } = sheet(0.6, seed, [{ a: [10 * MM, 20 * MM], b: [50 * MM, 20 * MM], strength: 0.4 }]), line = gone(12, 19.9, 48, 20.1);
      on += line;
      expect(line).toBeLessThan(0.8);
      expect(gone(12, 21, 48, 24)).toBe(0);
    }
    expect(on / 7).toBeGreaterThan(0.1);
  });
});

describe('on a card', () => {
  beforeAll(() => { (globalThis as unknown as { requestAnimationFrame: unknown }).requestAnimationFrame ??= () => 0; engine.builder.setWorkers(false); });
  const p = createProject({ dpi: 200 }), of = (more: Partial<ShapeLayer>, paper: Partial<PaperParams> = {}, skill = 0.25): ShapeLayer => ({ ...createShapeLayer(p, 'rect', '#1d3f63'), id: 'a', seed: 5, look: { cut: { tool: 'scissors', skill }, paper: { type: 'magazine', ...paper } }, ...more }) as ShapeLayer;

  it('in 3D paper the side leans where the piece says so: the rim of the face lies further in there', async () => {
    const q = { ...p, layers: [of({ transform: { x: 500, y: 700, rotation: 0, scale: 1, flipX: false } as never })] } as Project;
    await engine.builder.ensure(q, q.layers[0]);
    const input = engine.renderInput(q), piece = input.layers[0].built!.pieces[0], s = new SceneBuilder().build(input).sheets.find((m) => m.layerId === 'a' && m.kind === 'paper')!, { position: P, normal: N } = s.mesh, wall = s.mesh.groups.find((g) => g.part === 'wall')!, I = s.mesh.index;
    // of each strip of the side: from the foot to the rim of the face, across (mm), against what the fields say there
    const across: { run: number; share: number }[] = [], mm = 25.4 / 200, x0 = (500 + piece.x) * mm, y0 = -(700 + piece.y) * mm;
    for (let t = wall.start; t < wall.start + wall.count; t += 6) {
      const ids = [...new Set([...I.slice(t, t + 6)])].map((i) => 3 * i), top = ids.reduce((a, b) => (P[a + 2] > P[b + 2] ? a : b)), foot = ids.filter((i) => P[i + 2] < P[top + 2] - 0.02).sort((a, b) => Math.hypot(P[a] - P[top], P[a + 1] - P[top + 1]) - Math.hypot(P[b] - P[top], P[b + 1] - P[top + 1]))[0];
      if (foot === undefined) continue;
      const u = Math.round((P[foot] - x0) / mm), v = Math.round(-(P[foot + 1] - y0) / mm), b = piece.fields[4 * (v * piece.width + u) + 2];
      if (b < -0.25) across.push({ run: Math.hypot(P[top] - P[foot], P[top + 1] - P[foot + 1]), share: leanOut(b) });
    }
    void N;
    const mean = (q2: typeof across): number => q2.reduce((a, e) => a + e.run, 0) / q2.length, none = across.filter((e) => e.share < 0.05), broad = across.filter((e) => e.share > 1);
    expect(none.length).toBeGreaterThan(5);
    expect(broad.length).toBeGreaterThan(5);
    expect(mean(none)).toBeLessThan(0.01);
    expect(mean(broad)).toBeGreaterThan(0.025);
  }, 60000);

  it('new pieces have the mark, it is kept, and older ones are resolved as they were', () => {
    const l = createShapeLayer(p, 'star');
    expect([l.coreV, NEW_PIECE_MARKS.coreV]).toEqual([1, 1]);
    const again = (q: object): Layer => normalizeProject({ ...p, layers: [q as Layer] }).layers[0];
    expect(again(l).coreV).toBe(1);
    expect('coreV' in again({ ...l, coreV: 2 })).toBe(false);
    const old = resolveLook(p, { ...l, coreV: undefined });
    expect([old.cut.leans, old.paper.rub]).toEqual([undefined, undefined]);
  });

  it('only a worn piece loses print: new and never handled it has all, a sticker always', () => {
    const fresh = { ...p, finish: { ...p.finish, handling: 0 } }, rub = (q: Project, l: ShapeLayer): number | undefined => resolveLook(q, l).paper.rub;
    expect(rub(fresh, of({}, { aging: 0, wrinkle: 0 }))).toBeUndefined();
    const worn = rub(fresh, of({}, { aging: 0.5, wrinkle: 0.3 }))!, handled = rub({ ...p, finish: { ...p.finish, handling: 0.3 } }, of({}, { aging: 0, wrinkle: 0 }))!;
    expect(worn).toBeGreaterThan(0.5);
    expect(handled).toBeGreaterThan(0);
    expect(handled).toBeLessThan(0.2);
    // (how much the card is handled changes nothing: every piece would be built anew while the slider is dragged)
    expect(rub({ ...p, finish: { ...p.finish, handling: 0.9 } }, of({}, { aging: 0, wrinkle: 0 }))).toBe(handled);
  });
});
