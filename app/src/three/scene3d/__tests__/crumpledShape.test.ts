/**
 * A crumpled card with a shape, in 3D paper (and the photo, which reads the same scene): its own outline goes in and out with the
 * creases, as a crumpled rectangle's does (crumple/edge.ts), instead of staying dead straight where it was cut.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { creaseMeta } from '../../../crumple/apply';
import { bakeSheet } from '../../../crumple/bake';
import { encodeSheet, type CreaseSheet } from '../../../crumple/format';
import { startBake } from '../../../crumple/maps';
import { CREASE_MIME } from '../../../crumple/record';
import { makeSheet } from '../../../crumple/sim';
import { createProject, createShapeLayer } from '../../../model/factory';
import type { Project } from '../../../model/types';
import type { RenderInput } from '../../../render/contracts';
import { buildScene3D, type Scene3D } from '..';
import { rimOf } from '../rim';

/** Paper that has come in towards the middle by a wave of up to 2 mm, as creases take up its length. */
const crumpled = (w: number, h: number): Required<Omit<CreaseSheet, 'ruled' | 'feel'>> => {
  const s = makeSheet(w, h, 4, 1), N = s.mat.length / 2, n = s.bend.length / 4;
  const off = new Float32Array(N * 2), z = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const x = s.mat[i * 2], y = s.mat[i * 2 + 1], wave = 1 + Math.sin(x / 9 + y / 7);
    off[i * 2] = (-x / (w / 2)) * wave;
    off[i * 2 + 1] = (-y / (h / 2)) * wave;
    z[i] = 1;
  }
  return { ...s, z, off, peak: new Float32Array(n), rest: new Float32Array(n), core: { w: 1, h: 1, data: new Uint8Array(1) } };
};

let renderInput: (p: Project) => RenderInput;
let card: Project;
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  const E = await import('../../../engine/Engine');
  E.engine.builder.setWorkers(false);
  renderInput = (p) => E.engine.renderInput(p);
  const p = createProject({ dpi: 100 }), W = (p.canvas.widthPx * 25.4) / p.canvas.dpi, H = (p.canvas.heightPx * 25.4) / p.canvas.dpi;
  bakeSheet(crumpled(W, H), 2);
  await startBake('cr_shape', new Blob([encodeSheet(crumpled(W, H)) as Uint8Array<ArrayBuffer>], { type: CREASE_MIME }));
  p.background = { ...p.background, edge: 'scissors', shape: { v: 1, kind: 'heart' } };
  p.finish = { ...p.finish, showSurface: true };
  p.layers = [];
  p.assets = { cr_shape: creaseMeta('cr_shape', 1) };
  card = { ...p, crease: { v: 1, sheets: ['cr_shape'], relief: 1, page: 'front', at: {} } as unknown as Project['crease'] };
}, 120_000);

/** How far each point of the card's sheet has gone from where it lay on the flat card, by its distance in from the cut outline (mm). */
function moves(p: Project): { near: number[]; deep: number[] } {
  const s: Scene3D = buildScene3D(renderInput(p)), m = s.sheets[0].mesh, rim = rimOf(p)!, out = { near: [] as number[], deep: [] as number[] };
  const flat = m.inkXY ?? Float32Array.from({ length: (m.position.length / 3) * 2 }, (_, k) => m.position[3 * (k >> 1) + (k & 1)]);
  for (let i = 0, k = 0; i < m.position.length; i += 3, k += 2) {
    const d = rim.inside(flat[k], flat[k + 1]), by = Math.hypot(m.position[i] - flat[k], m.position[i + 1] - flat[k + 1]);
    if (Math.abs(d) < 0.05) out.near.push(by);
    else if (d > 35) out.deep.push(by);
  }
  return out;
}

describe('a crumpled card with a shape, in 3D paper', { timeout: 120_000 }, () => {
  it('its outline goes in and out with the creases, a millimetre or two; the middle stays', () => {
    const { near, deep } = moves(card);
    expect(near.length).toBeGreaterThan(50);
    const mean = near.reduce((a, b) => a + b, 0) / near.length, spread = Math.sqrt(near.reduce((a, b) => a + (b - mean) ** 2, 0) / near.length);
    expect(mean, 'how far the outline moved').toBeGreaterThan(0.4);
    expect(Math.max(...near), 'never far').toBeLessThan(4);
    expect(spread, 'in waves, not all alike').toBeGreaterThan(0.15);
    expect(Math.max(...deep), 'the middle').toBeLessThan(0.01);
  });

  it('a flat card with a shape, and a crumpled one with pieces over its edge, keep the outline where it was cut', () => {
    const over = { ...card, background: { ...card.background, overEdge: 'out' as const }, layers: [{ ...createShapeLayer(card, 'star'), transform: { ...createShapeLayer(card, 'star').transform, x: 2 } }] };
    for (const p of [{ ...card, crease: undefined }, over]) expect(Math.max(...moves(p).near), p.crease ? 'pieces over the edge' : 'flat').toBeLessThan(1e-6);
  });
});
