/** Print that is rubbed off at the corners of a piece and round its holes (build/edgeWear.ts, CUT-247): how many, how far, and only where there is print. */
import { beforeAll, describe, expect, it } from 'vitest';
import { engine } from '../../engine/Engine';
import type { Ring } from '../../geometry/polygon';
import { createProject, createShapeLayer } from '../../model/factory';
import type { Poke } from '../../model/pokes';
import type { Layer, Project, ShapeLayer } from '../../model/types';
import { olderLook, toNewestLook } from '../../project/newestLook';
import { packProject, unpackProject } from '../../project/zip';
import { wholeInput } from '../../holes/whole';
import { edgeWear, wearOf, type EdgeWear, type WornHole } from '../edgeWear';
import type { BuiltPiece } from '../types';
import { wornPiece } from '../worn';

/** Dots to a mm, and how far a distance is known. */
const K = 8, PAD = 32;
const inRing = (x: number, y: number, r: Ring): boolean => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
const toRing = (x: number, y: number, r: Ring): number => { let e = 1e9; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const dx = r[i][0] - r[j][0], dy = r[i][1] - r[j][1], t = Math.min(1, Math.max(0, ((x - r[j][0]) * dx + (y - r[j][1]) * dy) / (dx * dx + dy * dy))); e = Math.min(e, Math.hypot(x - r[j][0] - t * dx, y - r[j][1] - t * dy)); } return e; };
/** A piece with this outline and round holes (x, y, radius), all mm, and a way to wear it. */
function sheet(ring: Ring, round: readonly (readonly [number, number, number])[] = []) {
  const W = Math.ceil((Math.max(...ring.map((p) => p[0])) + 3) * K), H = Math.ceil((Math.max(...ring.map((p) => p[1])) + 3) * K), fields = new Float32Array(4 * W * H), circles = round.map(([x, y, r]): Ring => Array.from({ length: 48 }, (_, q) => [x + r * Math.cos((q * Math.PI) / 24), y + r * Math.sin((q * Math.PI) / 24)]));
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = (i + 0.5) / K, y = (j + 0.5) / K, all = [ring, ...circles], open = !inRing(x, y, ring) || circles.some((c) => inRing(x, y, c));
    fields[4 * (j * W + i)] = Math.max(-PAD, Math.min(PAD, (open ? -1 : 1) * K * Math.min(...all.map((r) => toRing(x, y, r)))));
  }
  const px = (r: Ring): Ring => r.map(([x, y]) => [x * K, y * K]), holes: WornHole[] = round.map(([x, y], i) => ({ x: x * K, y: y * K, ring: circles[i].map(([u, v]) => [u - x, v - y]), seed: 50 + i }));
  return { W, H, fields, wear: (much: number, seed: number): EdgeWear | null => edgeWear({ w: W, h: H, mm: 1 / K, rings: [ring, ...circles].map(px), fields, pad: PAD, holes, much, seed, speckle: 0.35 }) };
}
/** The most within so many mm of a place, and how far from it there is any of it, mm. */
function round(s: ReturnType<typeof sheet>, w: EdgeWear | null, x: number, y: number, r: number): { most: number; far: number } {
  let most = 0, far = 0;
  for (const k of w?.dots ?? []) { const d = Math.hypot(((k % s.W) + 0.5) / K - x, (Math.floor(k / s.W) + 0.5) / K - y); if (d < r) { most = Math.max(most, w!.at[k]); if (w!.at[k] > 0.06) far = Math.max(far, d); } }
  return { most, far };
}
const box: Ring = [[3, 3], [43, 3], [43, 33], [3, 33]], CHILD = wearOf(0.25, 0), MASTER = wearOf(0.25, 0.75);
const star: Ring = Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? 8 : 20; return [23 + q * Math.cos(a), 23 + q * Math.sin(a)]; });

describe('how much', () => {
  it('goes by the handling of the card and by the hand: most at Daycare, a trace at Master, nothing at God-like or on a card nobody held', () => {
    const at = [0, 0.25, 0.5, 0.75, 1].map((s) => wearOf(0.25, s));
    for (let i = 1; i < 5; i++) expect(at[i]).toBeLessThan(at[i - 1]);
    expect(at[3]).toBeGreaterThan(0.1);
    expect(at[3]).toBeLessThan(0.35);
    expect(at[4]).toBe(0);
    expect(wearOf(0, 0)).toBe(0);
    expect(wearOf(0.8, 0)).toBeGreaterThan(wearOf(0.25, 0));
    expect(wearOf(0.1, 0)).toBeLessThan(wearOf(0.25, 0));
  });
});

describe('at the corners', () => {
  const s = sheet(box), t = sheet(star), tips = star.filter((_, i) => i % 2 === 0);
  it('two in three, and never all of them alike', () => {
    let hit = 0, all = 0, every = 0;
    const sizes: number[] = [];
    for (let seed = 1; seed <= 60; seed++) for (const [q, at] of [[s, box], [t, tips]] as const) {
      const w = q.wear(CHILD, seed), worn = at.map(([x, y]) => round(q, w, x, y, 7.5)).filter((e) => e.most > 0.5);
      hit += worn.length; all += at.length; if (worn.length === at.length) every++;
      sizes.push(...worn.map((e) => e.far));
    }
    expect(Math.abs(hit / all - 2 / 3)).toBeLessThan(0.06);
    expect(every).toBe(0);
    sizes.sort((a, b) => a - b);
    expect(sizes[Math.floor(0.9 * sizes.length)] - sizes[Math.floor(0.1 * sizes.length)]).toBeGreaterThan(1.5);
  });

  it('the tip is bare for 0.3 to 1 mm; from there it is paler for 3 to 8 mm along an edge, and only 1 to 3 mm into the sheet', () => {
    const bare: number[] = [], along: number[] = [], into: number[] = [];
    for (let seed = 1; seed <= 80; seed++) {
      const w = s.wear(CHILD, seed);
      box.forEach(([x, y], c) => {
        if (round(s, w, x, y, 7.5).most < 0.5) return;
        const sx = c === 0 || c === 3 ? 1 : -1, sy = c < 2 ? 1 : -1, at = (u: number, v: number): number => w!.at[Math.floor((y + sy * v) * K) * s.W + Math.floor((x + sx * u) * K)];
        const end = (f: (d: number) => number, least: number): number => { let far = 0; /* (a hairline further on is none of it) */ for (let d = 0.1; d < 11 && d < far + 1.2; d += 0.1) if (f(d) > least) far = d; return far; };
        bare.push(end((d) => at(d * 0.707, d * 0.707), 0.93));
        along.push(end((d) => at(d, 0.4), 0.04), end((d) => at(0.4, d), 0.04));
        // (straight in from an edge, further from the other than it can reach)
        const deep = end((d) => at(3.1, d), 0.04);
        if (deep) into.push(deep);
      });
    }
    const part = (v: number[], q: number): number => v.sort((a, b) => a - b)[Math.floor(q * v.length)];
    expect(bare.length).toBeGreaterThan(150);
    expect(part(bare, 0.1)).toBeGreaterThan(0.2);
    expect(part(bare, 0.95)).toBeLessThan(1.3);
    expect(part(along, 0.1)).toBeGreaterThan(2.4);
    expect(part(along, 0.5)).toBeGreaterThan(3.5);
    expect(part(along, 1 - 1e-9)).toBeLessThan(8.3);
    expect(part(into, 0.5)).toBeGreaterThan(0.7);
    expect(part(into, 1 - 1e-9)).toBeLessThan(3.1);
    expect(part(along, 0.5)).toBeGreaterThan(2 * part(into, 0.5));
  });

  it('a blunt corner has none, and the long edges only a faint hairline here and there', () => {
    const eight: Ring = Array.from({ length: 8 }, (_, i) => [22 + 18 * Math.cos((i * Math.PI) / 4), 22 + 18 * Math.sin((i * Math.PI) / 4)]), e = sheet(eight);
    let edge = 0, most = 0, deep = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const w = e.wear(CHILD, seed);
      for (const k of w?.dots ?? []) { most = Math.max(most, w!.at[k]); deep = Math.max(deep, e.fields[4 * k] / K); edge++; }
    }
    expect(most).toBeLessThan(0.35);
    expect(deep).toBeLessThan(0.35);
    // (a share of the rim, which is two dots wide)
    expect(edge / 40 / (2 * 110 * K)).toBeLessThan(0.15);
    expect(edge).toBeGreaterThan(0);
  });

  it('nor has a corner of 120 degrees, which is still one to the paper that bends (corners.ts) but not a sharp one', () => {
    const six: Ring = Array.from({ length: 6 }, (_, i) => [22 + 18 * Math.cos((i * Math.PI) / 3), 22 + 18 * Math.sin((i * Math.PI) / 3)]), e = sheet(six);
    for (let seed = 1; seed <= 40; seed++) { const w = e.wear(CHILD, seed); for (const k of w?.dots ?? []) { expect(w!.at[k]).toBeLessThan(0.35); expect(e.fields[4 * k] / K).toBeLessThan(0.35); } }
  });

  it('it runs out softly in the sheet, beside a slit that a clumsy hand cut as well: nowhere does it stop at a line', () => {
    const slit: Ring = [[3, 3], [43, 3], [43, 33], [22, 33], [14, 32.6], [20, 31.2], [3, 33]], e = sheet(slit);
    let hard = 0, all = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const w = e.wear(CHILD, seed);
      for (const k of w?.dots ?? []) if (w!.at[k] > 0.2) { all++; for (const q of [k - 1, k + 1, k - e.W, k + e.W]) if (e.fields[4 * q] > 0 && w!.at[q] === 0) hard++; }
    }
    expect(all).toBeGreaterThan(2000);
    expect(hard / all).toBeLessThan(0.002);
  });

  it('a Master\'s sheet shows a trace: fewer corners, none bare', () => {
    let hit = 0, most = 0;
    for (let seed = 1; seed <= 60; seed++) { const w = s.wear(MASTER, seed); for (const [x, y] of box) { const e = round(s, w, x, y, 6); if (e.most > 0.1) hit++; most = Math.max(most, e.most); } }
    expect(hit / 240).toBeGreaterThan(0.1);
    expect(hit / 240).toBeLessThan(0.4);
    expect(most).toBeLessThan(0.5);
    expect(s.wear(wearOf(0.25, 1), 3)).toBeNull();
  });
});

it('round a hole there is a pale, uneven ring, 0.3 to 1 mm wide, and none on a third of the way', () => {
  const s = sheet(box, [[23, 18, 2]]), none: number[] = [], wide: number[] = [];
  let all = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const w = s.wear(CHILD, seed)!;
    let bare = 0;
    for (let a = 0; a < 60; a++) {
      const th = (a * Math.PI) / 30;
      let far = 0;
      for (let d = 0.07; d < 2; d += 0.06) { const v = w.at[Math.floor((18 + (2 + d) * Math.sin(th)) * K) * s.W + Math.floor((23 + (2 + d) * Math.cos(th)) * K)]; if (v > 0.05) far = d; all = Math.max(all, v); }
      if (far) wide.push(far); else bare++;
    }
    none.push(bare / 60);
  }
  const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
  expect(Math.abs(mean(none) - 1 / 3)).toBeLessThan(0.08);
  for (const n of none) expect(n).toBeGreaterThan(0.2);
  wide.sort((a, b) => a - b);
  expect(wide[Math.floor(0.95 * wide.length)]).toBeLessThan(1.1);
  expect(wide[Math.floor(0.75 * wide.length)]).toBeGreaterThan(wide[Math.floor(0.25 * wide.length)] + 0.15);
  expect(all).toBeGreaterThan(0.4);
  expect(all).toBeLessThan(0.97);
});

describe('on a card', () => {
  beforeAll(() => { (globalThis as unknown as { requestAnimationFrame: unknown }).requestAnimationFrame ??= () => 0; engine.builder.setWorkers(false); });
  const MM = 200 / 25.4, hole = (n: number, more: object = {}): Poke => ({ x: 0, y: 0, d: 4, t: 'punch', s: 1, n, f: 2, ...more }) as Poke;
  const card = (more: Partial<ShapeLayer> = {}, type = 'wrapping', skill = 0): Project => {
    const p = createProject({ dpi: 200, sizeMm: { w: 80, h: 60 } });
    p.id = 'rubbed'; p.finish = { ...p.finish, handling: 0.25 };
    p.layers = [{ ...createShapeLayer(p, 'rect', '#a11f2c'), id: 'a', seed: 4, width: 50 * MM, height: 36 * MM, look: { cut: { tool: 'scissors', skill }, paper: { type } }, transform: { x: 40 * MM, y: 30 * MM, rotation: 0, scale: 1, flipX: false }, ...more } as Layer];
    return p;
  };
  const made = async (p: Project): Promise<BuiltPiece> => { await engine.builder.ensure(p, p.layers[0]); return engine.renderInput(p).layers[0].built!.pieces[0]; };
  /** Dots that are another colour than without the wear. */
  const changed = (a: BuiltPiece, b: BuiltPiece): number => { let n = 0; for (let i = 0; i < a.albedo.data.length; i += 4) if (a.albedo.data[i + 1] !== b.albedo.data[i + 1]) n++; return n; };
  const off = (p: Project): Project => { const q = { ...p }; delete q.rubbedAs; return q; };

  it('printed paper and gift wrap are rubbed; paper dyed through, a tear, a sticker and a perfect hand\'s piece are not, nor a card with the mark of before', async () => {
    const at = async (q: Project): Promise<number> => { let n = 0; for (const seed of [4, 5, 6, 7]) { const p = { ...q, layers: [{ ...q.layers[0], seed }] }; n += changed(await made(p), await made(off(p))); } return n; };
    expect(await at(card())).toBeGreaterThan(50);
    expect(await at(card({}, 'magazine'))).toBeGreaterThan(50);
    expect(await at(card({}, 'construction'))).toBe(0);
    expect(await at(card({}, 'wrapping', 1))).toBe(0);
    expect(await at(card({ look: { cut: { tool: 'torn', skill: 0 }, paper: { type: 'wrapping' } } as never }))).toBe(0);
    expect(await at(card({ sticker: { border: 2 } as never }))).toBe(0);
    expect(await at({ ...card(), finish: { ...card().finish, handling: 0 } })).toBe(0);
  }, 60000);

  it('round a hole the piece had before it was glued; one made through the card with it is as fresh as the card', async () => {
    const near = (a: BuiltPiece, b: BuiltPiece): number => { const cx = -a.x, cy = -a.y; let n = 0; for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) { const i = 4 * (y * a.width + x), d = Math.hypot(x - cx, y - cy) / MM; if (d < 3.4 && a.fields[i] > 0 && Math.abs(a.albedo.data[i + 1] - b.albedo.data[i + 1]) > 8) n++; } return n; };
    const own = card({ pokes: { v: 1, list: [hole(7)] } }), through = { ...own, pokes: { v: 1 as const, list: [hole(7, { x: 40 * MM, y: 30 * MM })] } };
    expect(near(await made(own), await made(off(own)))).toBeGreaterThan(20);
    expect(near(await made(through), await made(off(through)))).toBe(0);
    // (3D paper and photos make such a hole themselves, in the piece as it was before: that one is rubbed as well)
    const whole = wholeInput(engine.renderInput(own)).layers[0].built!.pieces[0], before = wholeInput(engine.renderInput(off(own))).layers[0].built!.pieces[0];
    expect(whole.rings.length).toBe(1);
    expect(changed(whole, before)).toBeGreaterThan(50);
    expect(near(whole, before)).toBeGreaterThan(20);
  }, 60000);

  it('also where the scissors went past the edge of the picture: that rim is printed, but no part of the picture', async () => {
    const p = card({ seed: 5 }), b = await made(off(p)), data = new Uint8ClampedArray(b.albedo.data);
    for (let k = 3; k < data.length; k += 4) data[k] = 0;
    const cut = { ...engine.renderInput(off(p)).layers[0], built: { version: 'x', buildScale: 1, pieces: [{ ...b, albedo: { ...b.albedo, data } }] } } as never;
    expect(changed(wornPiece(p, cut).built!.pieces[0], b)).toBeGreaterThan(50);
  }, 60000);

  it('each piece has its own wear: nothing of the piece that was worked on before it', async () => {
    const p = card({ seed: 5 }), q = card({ seed: 6, width: 44 * MM }); q.id = 'other';
    await made(p); await made(q);
    const a = engine.renderInput(off(p)).layers[0], b = engine.renderInput(off(q)).layers[0], data = (w: Project, l: typeof a): Uint8ClampedArray => wornPiece(w, { ...l, built: { ...l.built! } }).built!.pieces[0].albedo.data as Uint8ClampedArray;
    const first = data(q, b); data(p, a);
    const then = data(q, b);
    expect(then.every((v, i) => v === first[i])).toBe(true);
    expect(changed({ albedo: { data: then } } as never, b.built!.pieces[0])).toBeGreaterThan(50);
  }, 60000);

  it('what was made is kept until the card is handled more', async () => {
    const p = card({ seed: 5 }); await made(p);
    const rl = { ...engine.renderInput(off(p)).layers[0] }, a = wornPiece(p, rl), b = wornPiece({ ...p }, rl), c = wornPiece({ ...p, finish: { ...p.finish, handling: 0.9 } }, rl);
    expect(b.built).toBe(a.built);
    expect(c.built).not.toBe(a.built);
    expect(c.built!.version).not.toBe(a.built!.version);
  }, 60000);

  it('"Update the card" says so where there is print to rub', () => {
    const say = (p: Project): string[] => olderLook(off(p)).items.map((i) => i.id);
    expect(say(card())).toContain('rubbed');
    expect(say(card({}, 'construction'))).not.toContain('rubbed');
    expect(say(card({}, 'wrapping', 1))).not.toContain('rubbed');
    expect(toNewestLook(off(card())).rubbedAs).toBe(1);
  });

  it('the mark: new cards have it, and it is saved and opened', () => {
    expect(createProject().rubbedAs).toBe(1);
    expect(unpackProject(packProject(card(), [])).project.rubbedAs).toBe(1);
    expect('rubbedAs' in unpackProject(packProject(off(card()), [])).project).toBe(false);
  });
});
