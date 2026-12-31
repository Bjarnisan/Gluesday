/**
 * What a pom-pom costs in 3D paper (RND-226), counted without a graphics card: the triangles each draw of one pass gives three.js, as the
 * renderer sets them up (SheetSet: colour and height picture from `group`, each shadow tile from `casters`, the ring light's tops through
 * `asTops`, the glow map from `glowing`). And the lighter copy drawn while things move (pomQuick.ts): off unless turned on, and at rest the
 * very geometry that was built. `POM_COST=1` prints the counts.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createCraftLayer } from '../../../craftbox/model';
import { createProject } from '../../../model/factory';
import type { Project } from '../../../model/types';
import type { RenderInput } from '../../../render/contracts';
import type { SheetSet as Sheets } from '../sheets';
import { movedShape } from '../held';
import { pomQuickOn, quickGeometry, quickNow, quickPlan } from '../pomQuick';

const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;

let make: (p: Project) => Promise<RenderInput>, sheets: () => Promise<Sheets>, build: (i: RenderInput) => import('../../scene3d').Scene3D;

beforeAll(async () => {
  const [E, { SheetSet }, { SampledLights }, { buildScene3D }] = await Promise.all([import('../../../engine/Engine'), import('../sheets'), import('../lighting'), import('../../scene3d')]);
  E.engine.builder.setWorkers(false);
  make = async (p) => {
    for (const l of p.layers) await E.engine.builder.ensure(p, l);
    return E.engine.renderInput(p);
  };
  sheets = async () => new SheetSet(new SampledLights().u);
  build = buildScene3D;
}, 120_000);

/** A card with `n` balls of 2 cm. */
function card(n: number, pom: 'tinsel' | 'fluffy' = 'tinsel'): Project {
  const p = createProject({ dpi: 100 });
  for (let i = 0; i < n; i++) p.layers.push(createCraftLayer('pompom', 100 + (i % 4) * 100, 150 + Math.floor(i / 4) * 150, { sizeMm: 20, seed: 9 + i, pom }));
  return p;
}

type Mesh = THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[]>;
/** Triangles three.js draws for a mesh: per group whose material is seen, as far as its index goes. */
function drawn(m: Mesh): number {
  if (!m.visible) return 0;
  const g = m.geometry, count = g.index ? g.index.count : g.getAttribute('position').count;
  if (!Array.isArray(m.material)) return m.material.visible ? Math.floor(count / 3) : 0;
  let n = 0;
  for (const q of g.groups) if ((m.material[q.materialIndex ?? 0] as THREE.Material | undefined)?.visible) n += Math.floor(Math.max(0, Math.min(q.start + q.count, count) - q.start) / 3);
  return n;
}
function inScene(s: THREE.Object3D | null, only?: (m: Mesh) => boolean): number {
  let n = 0;
  s?.traverseVisible((o) => {
    if ((o as Mesh).isMesh && (!only || only(o as Mesh))) n += drawn(o as Mesh);
  });
  return n;
}

/** What one pass draws: colour, height picture (once a picture), one shadow tile, the ring's tops (when the light moves), glow map. */
function passes(set: Sheets, poms: Set<THREE.BufferGeometry>) {
  const of = (m: Mesh) => poms.has(m.geometry);
  const count = (f?: (m: Mesh) => boolean) => {
    const colour = inScene(set.group, f);
    set.showFilms(false);
    const height = inScene(set.group, f);
    set.showFilms(true);
    const shadow = inScene(set.casters, f);
    let tops = 0;
    set.asTops((s) => void (tops = inScene(s, f)));
    return { colour, height, shadow, tops, glow: inScene(set.glowing, f) };
  };
  return { all: count(), pom: count(of) };
}

async function counted(p: Project) {
  const input = await make(p), scene = build(input), set = await sheets();
  set.sync(scene, new Map(), p);
  const poms = new Set<THREE.BufferGeometry>();
  set.group.traverse((o) => { if ((o as Mesh).isMesh && scene.solids.some((s) => s.pom && (o as Mesh).geometry.getAttribute('position').array === s.mesh.position)) poms.add((o as Mesh).geometry); });
  return { scene, set, poms, lamps: scene.lights.length };
}

describe('what a pom-pom costs in a pass of 3D paper', () => {
  it('is drawn in colour, in the height picture and in every shadow tile; not in the ring light\'s tops nor in the glow map', async () => {
    const one = await counted(card(1)), none = await counted(card(0));
    const a = passes(one.set, one.poms), b = passes(none.set, none.poms);
    expect(one.poms.size).toBe(3);
    expect(a.pom.colour).toBeGreaterThan(20000);
    expect([a.pom.height, a.pom.shadow]).toEqual([a.pom.colour, a.pom.colour]);
    expect([a.pom.tops, a.pom.glow]).toEqual([0, 0]);
    expect(a.all.colour - b.all.colour).toBe(a.pom.colour);
    expect(a.all.shadow - b.all.shadow).toBe(a.pom.colour);
    if ((globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env.POM_COST) {
      const table: Record<string, unknown> = {};
      for (const [name, p] of [['none', card(0)], ['1 tinsel', card(1)], ['8 tinsel', card(8)], ['1 plain', card(1, 'fluffy')], ['8 plain', card(8, 'fluffy')]] as const) {
        const c = await counted(p), x = passes(c.set, c.poms), tiles = c.lamps + 2;
        c.set.quickPoms(true);
        const q = passes(c.set, c.poms);
        c.set.quickPoms(false);
        table[name] = { lamps: c.lamps, ...Object.fromEntries(Object.entries(x.all).map(([k, v]) => [k, v])), pomPerDraw: x.pom.colour, quickPerDraw: q.all.colour - (x.all.colour - x.pom.colour), quickPerPicture64: q.all.height + 64 * (q.all.colour + tiles * q.all.shadow), perPass: x.all.colour + tiles * x.all.shadow, perPicture64: x.all.height + 64 * (x.all.colour + tiles * x.all.shadow) };
        c.set.dispose();
      }
      console.table(table);
    }
    for (const c of [one, none]) c.set.dispose();
  }, 300_000);
});

describe('the lighter copy while things move (pomQuick.ts)', () => {
  it('is off unless turned on, and then only on screen, while something moves, on a card with a ball', () => {
    expect(pomQuickOn()).toBe(false);
    const go = { on: true, spread: true, filing: false, interacting: true, poms: true };
    expect(quickNow(go)).toBe(true);
    for (const off of [{ on: false }, { spread: false }, { filing: true }, { interacting: false }, { poms: false }]) expect(quickNow({ ...go, ...off }), JSON.stringify(off)).toBe(false);
  });

  it('draws a third (tinsel) or a half (plain) as many triangles, and off puts back the very geometry that was built, untouched', async () => {
    for (const [pom, most] of [['tinsel', 0.4], ['fluffy', 0.55]] as const) {
      const { set, poms } = await counted(card(1, pom));
      const meshes: Mesh[] = [];
      set.group.traverse((o) => { if ((o as Mesh).isMesh && poms.has((o as Mesh).geometry)) meshes.push(o as Mesh); });
      const was = meshes.map((m) => ({ g: m.geometry, index: m.geometry.index!.array.slice(), arrays: Object.values(m.geometry.attributes).map((a) => (a as THREE.BufferAttribute).array.slice()) }));
      const full = passes(set, poms).pom.colour;
      set.quickPoms(true);
      const quick = meshes.reduce((n, m) => n + drawn(m), 0);
      expect(meshes.every((m, i) => m.geometry !== was[i].g)).toBe(true);
      expect(quick, pom).toBeLessThan(most * full);
      expect(quick, pom).toBeGreaterThan(0.2 * full);
      set.quickPoms(false);
      meshes.forEach((m, i) => {
        expect(m.geometry).toBe(was[i].g);
        expect(m.geometry.index!.array).toEqual(was[i].index);
        Object.values(m.geometry.attributes).forEach((a, k) => expect((a as THREE.BufferAttribute).array).toEqual(was[i].arrays[k]));
      });
      expect(passes(set, poms).pom.colour).toBe(full);
      set.dispose();
    }
  }, 300_000);

  it('a ball turned over, and one in the hand, are made lighter as well: the copy of the moved ball is the moved copy', async () => {
    const { scene } = await counted(card(1));
    for (const s of scene.solids.filter((q) => q.pom)) {
      const { position, normal, index } = s.mesh, part = s.pom!.part;
      const plan = quickPlan(part, s.pom!.tinsel, index, position)!;
      expect(plan, part).not.toBeNull();
      // (turned over: inWorld swaps the last two corners of each triangle)
      const turned = index.slice();
      for (let i = 0; i < turned.length; i += 3) [turned[i + 1], turned[i + 2]] = [turned[i + 2], turned[i + 1]];
      expect(quickPlan(part, s.pom!.tinsel, turned, position)!.index.length, part).toBe(plan.index.length);
      const geo = (p: Float32Array, n: Float32Array) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(p, 3));
        g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
        g.setAttribute('aPom', new THREE.BufferAttribute(s.pom!.shade, 2));
        g.setIndex(new THREE.BufferAttribute(index, 1));
        return g;
      };
      const move = [0.8, 0.6, -0.6, 0.8, 12, -7] as const, moved = movedShape({ position, normal }, move, 0.6);
      const a = quickGeometry(plan, geo(moved.position, moved.normal)).getAttribute('position').array as Float32Array;
      const b = movedShape({ position: quickGeometry(plan, geo(position, normal)).getAttribute('position').array as Float32Array, normal: new Float32Array(a.length) }, move, 0.6).position;
      let most = 0;
      for (let i = 0; i < a.length; i++) most = Math.max(most, Math.abs(a[i] - b[i]));
      expect(most, part).toBeLessThan(1e-3);
    }
  }, 300_000);
});
