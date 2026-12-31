/**
 * A piece laid down anew because something near it changed, and the same to the bit, keeps its mesh and its name (build.ts sameBits): what
 * is worked out from them is found again. Every build is what a new builder builds, and no name stands for two different meshes.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../../model/factory';
import type { Project, ShapeLayer } from '../../../model/types';
import { setSeededRandom } from '../../../util/random';
import { LIFE } from '../../../raytrace/shape/life';
import { SceneBuilder, type Scene3D } from '..';
import { sameBits } from '../build';

let E: typeof import('../../../engine/Engine');
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  E = await import('../../../engine/Engine');
  E.engine.builder.setWorkers(false);
}, 90000);

/**
 * A small star `dx`, `dy` (shares of the card's width) from the middle of a square cut with fire and turned by 45 degrees, under it in the
 * corner of its box where it has no paper; a square under both and one over the fire's square.
 */
function card(dx: number, dy: number, rot = 0, over = true): Project {
  setSeededRandom(1);
  const p = createProject({ dpi: 100 }), { widthPx: W, heightPx: H } = p.canvas;
  p.id = 'equal';
  p.background = { ...p.background, overEdge: 'out' };
  const piece = (id: string, kind: 'rect' | 'star', x: number, y: number, size: number, seed: number, tool: 'burned' | 'scissors', rotation = 0): ShapeLayer => {
    const l = createShapeLayer(p, kind, '#c03028') as ShapeLayer;
    return { ...l, id, seed, width: size * W, height: size * W, transform: { ...l.transform, x: x * W, y: y * H, scale: 1, rotation }, look: { ...l.look, cut: { ...l.look.cut, tool } } };
  };
  p.layers = [
    piece('base', 'rect', 0.3, 0.3, 0.2, 5, 'scissors'),
    piece('star', 'star', 0.5 + dx, 0.5 + (dy * W) / H, 0.08, 6, 'scissors', rot),
    piece('burnt', 'rect', 0.5, 0.5, 0.3, 7, 'burned', 45),
    ...(over ? [piece('top', 'rect', 0.55, 0.45, 0.1, 8, 'scissors')] : []),
  ];
  setSeededRandom(null);
  return p;
}

/** A hash of the mesh's points and triangles, bit for bit (FNV-1a over their words). */
const bitsOf = (m: { position: Float32Array; index: Uint32Array }): number => {
  let h = 0x811c9dc5;
  for (const a of [new Uint32Array(m.position.buffer, m.position.byteOffset, m.position.length), m.index]) for (let i = 0; i < a.length; i++) h = Math.imul(h ^ a[i], 0x01000193) >>> 0;
  return h;
};

describe('a mesh the same to the bit', () => {
  it('is kept with its name when laid down anew; every build as a new builder makes it, no name for two meshes', async () => {
    // (the star about the square's corner: its box over the square's, its points mostly not)
    const states: [string, Project][] = [
      ['first', card(0.17, 0.17)],
      ['star moved', card(0.18, 0.16)],
      ['star turned', card(0.18, 0.16, 15)],
      ['star further', card(0.19, -0.17, 15)],
      ['photo', card(0.19, -0.17, 15)],
      ['star away', card(-0.4, 0.2)],
      ['top gone', card(-0.4, 0.2, 0, false)],
      ['star under the square', card(0.03, 0.03)],
      ['star over the edge', card(0.55, 0)],
      ['back to the first', card(0.17, 0.17)],
    ];
    const B = new SceneBuilder(), names = new Map<string, number>();
    let kept = 0, was: Scene3D | null = null;
    for (const [what, p] of states) {
      for (const l of p.layers) await E.engine.builder.ensure(p, l);
      const photo = what === 'photo', opts = photo ? { photo: LIFE } : {};
      const input = E.engine.renderInput(p);
      const keys = new Map([...(B as unknown as { meshes: Map<string, { key: string; value: unknown }> }).meshes].map(([id, h]) => [id, h]));
      const s = B.build(input, opts), fresh = new SceneBuilder().build(input, opts);
      // what a new builder builds, mesh for mesh
      expect(s.sheets.map((q) => q.id), what).toEqual(fresh.sheets.map((q) => q.id));
      s.sheets.forEach((q, i) => expect(sameBits(q.mesh, fresh.sheets[i].mesh), `${what}: ${q.id}`).toBe(true));
      // one name, one mesh, over the whole run
      for (const q of s.sheets) {
        const b = bitsOf(q.mesh), had = names.get(q.meshVersion);
        if (had !== undefined) expect(had, `${what}: ${q.id} ${q.meshVersion}`).toBe(b);
        names.set(q.meshVersion, b);
      }
      // laid down anew (another key) and kept
      if (was && !photo) for (const [id, h] of (B as unknown as { meshes: Map<string, { key: string; value: unknown }> }).meshes) {
        const o = keys.get(id);
        if (o && o !== h && o.key !== h.key && o.value === h.value) kept++;
      }
      was = photo ? was : s;
    }
    expect(kept, 'some were kept').toBeGreaterThan(0);
  }, 400000);
});
