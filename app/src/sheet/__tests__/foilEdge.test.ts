/** The cut edge of foil goes with its creases (RND-231): only on cards with the mark, by skill, never far, and old foil keeps its smooth edge, its core and its thickness. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Ring } from '../../geometry/polygon';
import { createProject, createShapeLayer } from '../../model/factory';
import type { Project } from '../../model/types';
import { packProject, unpackProject } from '../../project/zip';
import { sheetMaterials } from '../../raytrace/materials';
import bodySrc from '../../raytrace/matter/body.ts?raw';
import { LIFE } from '../../raytrace/shape/life';
import { SceneBuilder, type Sheet3D } from '../../three/scene3d';
import { lainAs } from '../../three/scene3d/build';
import { FOIL_MM, FOIL_OUT_MM, foilLift, foilOut, foilOutline } from '../foilEdge';
import { creaseHeight, facetFoil, fleckOf, foilHash, photoFoil, type FoilRelief } from '../foilRelief';

type EngineModule = typeof import('../../engine/Engine');
let E: EngineModule;
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  E = await import('../../engine/Engine');
  E.engine.builder.setWorkers(false);
});

const R = 20, circle = (n = 300, turn = 1): Ring => Array.from({ length: n }, (_, i) => [30 + R * Math.cos((turn * i * 2 * Math.PI) / n), -30 + R * Math.sin((turn * i * 2 * Math.PI) / n)]) as Ring;
const inside = (u: number, v: number): number => R - Math.hypot(u - 30, v + 30);
const photo = (seed: number): FoilRelief => { const f = photoFoil(seed * 7919, fleckOf(seed * 104729), 0.42); return { key: `${seed}`, height: (u, v) => f.height(u, -v), slow: (u, v) => f.slow(u, -v) }; };
const seeds = [1, 2, 3, 4, 5, 6, 7, 8], rms = (a: number[]): number => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);

describe('the creases as heights', () => {
  /** `creases` of body.ts, word for word. */
  const slope = (px: number, py: number, seed: number): [number, number] => {
    const fract = (v: number): number => v - Math.floor(v), step = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    let sx = 0, sy = 0;
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) {
      const cx = Math.floor(px) + x, cy = Math.floor(py) + y, h = foilHash(cx + seed, cy + seed), rx = px - cx - h[0], ry = py - cy - h[1];
      if (rx * rx + ry * ry > 3.6) continue;
      const k = foilHash(cx + seed + 31, cy + seed + 31);
      for (let j = 0; j < 3; j++) {
        const q = foilHash(cx * 1.3 + seed + 7.7 * (j + 1), cy * 1.3 + seed + 7.7 * (j + 1)), g = 6.2831853 * (k[0] + (j + 0.7 * q[0]) / 3), ux = Math.cos(g), uy = Math.sin(g);
        const t = (rx * ux + ry * uy) / (0.7 + 1.2 * q[1]);
        if (t <= 0 || t >= 1) continue;
        const across = -rx * uy + ry * ux + 0.1 * Math.sin(6 * t + 6 * q[0]) * t, w = 0.03 + 0.3 * t * (0.4 + q[0]);
        const up = (fract(17 * q[1] + 5 * k[1]) > 0.45 ? 1 : -1) * (0.35 + 0.65 * fract(9 * q[0] + 3 * k[1]));
        const s = Math.sign(across) * up * step(0, 0.06, t) * (1 - t) * Math.exp(-Math.abs(across) / w) * step(0, 0.02 + 0.03 * t, Math.abs(across));
        sx -= uy * s; sy += ux * s;
      }
    }
    return [sx, sy];
  };
  it('are the creases that light the face: where the face is steep, the height goes that way', () => {
    // (that the shader still says these sums)
    for (const line of ['let w = 0.03 + 0.3 * t * (0.4 + q.x);', 'let across = dot(r, vec2f(-u.y, u.x)) + 0.1 * sin(6.0 * t + 6.0 * q.x) * t;', 'let t = dot(r, u) / (0.7 + 1.2 * q.y);', 'bent / vec2f(8.5, 6.0), i == 0), select(select(91.0, 57.0, i == 1), 3.0, i == 0)']) expect(bodySrc).toContain(line);
    for (const seed of [3, 57, 91]) {
      const h = creaseHeight(seed), e = 0.004;
      let ab = 0, aa = 0, bb = 0;
      for (let i = 0; i < 1500; i++) {
        const x = 5 + ((i * 0.618034) % 1) * 9, y = 5 + ((i * 0.754878) % 1) * 9, [sx, sy] = slope(x, y, seed), gx = (h(x + e, y) - h(x - e, y)) / (2 * e), gy = (h(x, y + e) - h(x, y - e)) / (2 * e);
        ab += sx * gx + sy * gy; aa += sx * sx + sy * sy; bb += gx * gx + gy * gy;
      }
      expect(ab / Math.sqrt(aa * bb), `seed ${seed}`).toBeGreaterThan(0.8); // (not 1: the slopes of the face bend, and no height has just those)
      expect(ab / aa, `seed ${seed}`).toBeGreaterThan(0.75);
      expect(ab / aa, `seed ${seed}`).toBeLessThan(1.3);
    }
  });
  it('the facets of 3D paper stand up and down about the middle, the same every time', () => {
    const f = facetFoil(5, 28.8, 0.32), g = facetFoil(5, 28.8, 0.32), h = Array.from({ length: 4000 }, (_, i) => f((i * 0.37) % 90, (i * 0.83) % 70));
    expect(Math.abs(h.reduce((a, b) => a + b, 0) / h.length)).toBeLessThan(0.5 * rms(h));
    expect(g(12.3, 45.6)).toBe(f(12.3, 45.6));
  });
});

describe('the outline of cut foil', () => {
  /** How far each point of the outline is out, without what was torn or folded away. */
  const out = (skill: number, seed: number, ring = circle()): number[] => foilOutline([ring], photo(seed), { skill, seed, inside }).rings[0].map(([x, y]) => -inside(x, y));
  it('wanders where its creases are: out at a ridge, in at a groove, and never by more than some tenths', () => {
    const relief = photo(3), d = foilOutline([circle()], relief, { skill: 1, seed: 3, inside }).rings[0];
    for (const [x, y] of d) expect(Math.abs(inside(x, y))).toBeLessThan(0.1);
    for (const h of [-3, -0.2, 0, 0.2, 3]) { expect(Math.abs(foilOut(h, 0))).toBeLessThanOrEqual(FOIL_OUT_MM); expect(Math.sign(foilOut(h, 0.5))).toBe(Math.sign(h)); }
    for (const s of seeds) expect(Math.max(...out(0, s))).toBeLessThan(FOIL_OUT_MM + 0.02);
    // (and what is torn or folded in is small)
    for (const s of seeds) expect(Math.min(...out(0, s))).toBeGreaterThan(-1.6);
  });
  it('is rough from a clumsy hand and as good as smooth from a perfect one, and has no nick or folded bit then', () => {
    const much = [0, 0.25, 0.5, 0.75, 1].map((k) => rms(seeds.flatMap((s) => out(k, s))));
    for (let i = 1; i < much.length; i++) expect(much[i]).toBeLessThan(much[i - 1]);
    expect(much[2]).toBeGreaterThan(0.12);
    expect(much[4]).toBeLessThan(0.03);
    const folded = (k: number): number => seeds.reduce((n, s) => n + foilOutline([circle()], photo(s), { skill: k, seed: s, inside }).folded.length, 0);
    expect(folded(1)).toBe(0);
    expect(folded(0)).toBeGreaterThan(folded(0.75));
  });
  it('is the same whichever way the ring runs, and in a hole the paper is the outer side', () => {
    const a = rms(out(0.5, 2)), b = rms(out(0.5, 2, circle(300, -1)));
    expect(b).toBeGreaterThan(0.5 * a);
    const relief: FoilRelief = { key: '', height: () => 0.1, slow: () => 0 }, hole = (u: number, v: number): number => -inside(u, v);
    for (const turn of [1, -1]) {
      const ring = foilOutline([circle(300, turn)], relief, { skill: 0.5, seed: 1, inside: hole }).rings[0], paper = foilOutline([circle(300, turn)], relief, { skill: 0.5, seed: 1, inside }).rings[0];
      expect(inside(...(ring[40] as [number, number]))).toBeGreaterThan(0.05); // (out of the paper: into the hole)
      expect(inside(...(paper[40] as [number, number]))).toBeLessThan(-0.05);
    }
  });
  it('folded bits lie on the piece', () => {
    for (const s of seeds) for (const bit of foilOutline([circle()], photo(s), { skill: 0, seed: s, inside }).folded) {
      expect(bit.ring.length).toBeGreaterThan(2);
      for (const [x, y] of bit.ring) expect(inside(x, y)).toBeGreaterThan(-0.06);
    }
  });
  it('stands up with its creases at every skill, by less than a mm, and not further in', () => {
    const relief = photo(4), at = circle().map(([x, y]) => [30 + (x - 30) * 0.98, -30 + (y + 30) * 0.98]);
    for (const skill of [0, 1]) {
      const { z } = foilLift(relief, inside, skill), h = at.map(([x, y]) => z(x, y));
      expect(Math.min(...h)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...h) - Math.min(...h)).toBeGreaterThan(0.2);
      expect(Math.max(...h)).toBeLessThan(1);
      expect(z(30, -30)).toBe(0);
    }
  });
});

describe('a card with foil', { timeout: 120000 }, () => {
  const card = (mark: boolean, type: 'foil' | 'cardstock' = 'foil', skill = 0.5): Project => {
    const p = createProject({ dpi: 100 });
    p.id = 'foil-edge-test';
    if (!mark) delete p.foiledAs;
    const l = createShapeLayer(p, 'circle', '#d8a93a');
    l.id = 'gold'; l.seed = 4242;
    l.look = { ...l.look, cut: { ...l.look.cut, skill, seed: 7 }, paper: { ...l.look.paper, type, printMode: 'none' } };
    p.layers = [l];
    return p;
  };
  const sheets = async (p: Project, photos: boolean): Promise<Sheet3D[]> => {
    for (const l of p.layers) await E.engine.builder.ensure(p, l);
    return new SceneBuilder().build(E.engine.renderInput(p), photos ? { photo: LIFE } : {}).sheets.filter((s) => s.layerId === 'gold' && (s.kind === 'paper' || s.material.foil));
  };
  it('a new card has the mark, it is saved and opened, and an old card stays without it', () => {
    const p = createProject();
    for (const mark of [p.foiledAs, 2, 1] as const) expect(unpackProject(packProject({ ...p, foiledAs: mark }, [])).project.foiledAs).toBe(mark);
    expect(p.foiledAs).toBe(3);
    delete p.foiledAs;
    expect('foiledAs' in unpackProject(packProject(p, [])).project).toBe(false);
  });
  it('without the mark it has the edge it had: as thick, with its white core, along the line it was cut', async () => {
    for (const photos of [false, true]) {
      const [s, ...more] = await sheets(card(false), photos);
      expect(more).toHaveLength(0);
      expect(s.material.foil).toBeUndefined();
      expect(s.material.thicknessMm).toBeGreaterThan(0.09);
      expect(s.material.coreColor[2]).toBeGreaterThan(0.7);
    }
  });
  it('with it there is no thickness and no white, in photos and in 3D paper; card is as it was', async () => {
    for (const photos of [false, true]) {
      const all = await sheets(card(true), photos), [s] = all;
      expect(s.material.foil).toBe('cut');
      expect(s.material.thicknessMm).toBeLessThan(1.3 * FOIL_MM);
      expect(s.material.coreColor[2]).toBeLessThan(0.3);
      for (const bit of all.slice(1)) expect(bit.material.foil).toBe('back');
      const now = card(true, 'cardstock'), old = structuredClone(now);
      delete old.foiledAs;
      const [was] = await sheets(old, photos), [is] = await sheets(now, photos);
      expect(is.mesh.position).toEqual(was.mesh.position);
      expect(is.mesh.normal).toEqual(was.mesh.normal);
    }
    const [s] = await sheets(card(true), true), wall = sheetMaterials(s, { quality: 'photo' }).wall;
    expect(wall.metal).toBeGreaterThan(0.5);
    const [old] = await sheets(card(false), true);
    expect(sheetMaterials(old, { quality: 'photo' }).wall.metal).toBe(0);
  });

  it('its bends go with the piece and are the same in 3D paper and in a photo; on a card of before they belong to the table', async () => {
    /** The outline as it is on the piece, mm, whatever way that lies. */
    const onPiece = async (p: Project, photos: boolean): Promise<[number, number][]> => (await sheets(p, photos)).filter((x) => x.kind === 'paper').flatMap(({ mesh, material: { fields, mmPerTexel: k } }) => {
      const { start, count } = mesh.groups.find((g) => g.part === 'wall')!;
      return [...new Set(mesh.index.subarray(start, start + count))].map((i): [number, number] => [mesh.uv[2 * i] * fields!.width * k, mesh.uv[2 * i + 1] * fields!.height * k]);
    });
    /** mm between the two outlines where they are farthest apart (the far one's points are joined up first). */
    const apart = (a: [number, number][], b: [number, number][]): number => {
      const [mx, my] = [0, 1].map((k) => a.reduce((t, p) => t + p[k], 0) / a.length), round = (q: [number, number][]) => q.map(([x, y]) => [Math.atan2(y - my, x - mx), x, y]).sort((p, r) => p[0] - r[0]), rb = round(b);
      return Math.max(...a.filter((_, i) => i % 4 === 0).map(([x, y]) => Math.min(...rb.map(([, x0, y0], i) => {
        const [, x1, y1] = rb[(i + 1) % rb.length], dx = x1 - x0, dy = y1 - y0, t = Math.min(1, Math.max(0, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy || 1)));
        return Math.hypot(x0 + t * dx - x, y0 + t * dy - y);
      }))));
    };
    const lay = (foiledAs: 1 | 2 | 3, x: number, y: number, rotation: number, id = 'foil-edge-test'): Project => {
      const p = card(true); p.id = id; p.foiledAs = foiledAs;
      Object.assign(p.layers[0].transform, { x, y, rotation });
      return p;
    };
    const here = lay(2, 200, 260, 0), there = lay(2, 300, 330, 0.7, 'another card');
    const first = await onPiece(here, true);
    expect(first.length).toBeGreaterThan(50);
    expect(apart(first, await onPiece(here, false))).toBeLessThan(0.12);
    expect(apart(first, await onPiece(there, true))).toBeLessThan(0.12);
    expect(apart(first, await onPiece(there, false))).toBeLessThan(0.12);
    // (with few large faces, mark 3: the same, asked from the other side. A photo has more points, and at a deep nick two of them lie at one angle from the middle, which `apart` joins up the wrong way round)
    const faces = await onPiece(lay(3, 200, 260, 0), true);
    expect(apart(await onPiece(lay(3, 200, 260, 0), false), faces)).toBeLessThan(0.01);
    expect(apart(await onPiece(lay(3, 300, 330, 0.7, 'another card'), false), faces)).toBeLessThan(0.01);
    expect(apart(await onPiece(lay(3, 300, 330, 0.7, 'another card'), true), faces)).toBeLessThan(0.01);
    expect(apart(faces, first)).toBeGreaterThan(0.1);
    const old = await onPiece(lay(1, 200, 260, 0), true);
    expect(apart(old, await onPiece(lay(1, 300, 330, 0.7), true))).toBeGreaterThan(0.2);
    expect(apart(old, await onPiece(lay(1, 200, 260, 0), false))).toBeGreaterThan(0.2);
  });
  it('a photo is told how the piece lies, so that the creases of its face go with it too', async () => {
    for (const [a, flip] of [[0, false], [0.7, false], [-2, true]] as const) {
      const c = Math.cos(a), s = Math.sin(a), F = { a: c, b: s, c: flip ? s : -s, d: flip ? -c : c, e: 12, f: -34 }, [turn, x, y] = lainAs(F);
      // (the shader's sums, matter/body.ts foilOwn, for one spot of the piece)
      const t = turn > 18 ? turn - 20 : turn - 10, ax = [Math.cos(t), Math.sin(t)], ay = turn > 18 ? [ax[1], -ax[0]] : [-ax[1], ax[0]], u = 5, v = -8;
      const px = F.a * u + F.c * v + F.e - x, py = -(F.b * u + F.d * v + F.f) - y;
      expect(px * ax[0] + py * ax[1]).toBeCloseTo(u, 9);
      expect(px * ay[0] + py * ay[1]).toBeCloseTo(-v, 9);
    }
    const p = card(true), [s] = await sheets(p, true), paper = sheetMaterials(s, { quality: 'photo' }).front.paper!;
    expect(paper.lain?.[0]).toBeGreaterThanOrEqual(10);
    p.foiledAs = 1;
    expect(sheetMaterials((await sheets(p, true))[0], { quality: 'photo' }).front.paper).not.toHaveProperty('lain');
  });
});
