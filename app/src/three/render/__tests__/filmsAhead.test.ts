/** The films of tape and glue of a card that is on its way: painted before it is shown, each once, and only taken where they are the very ones that are asked for. */
import { beforeEach, expect, it } from 'vitest';
import type { Scene3D } from '../../scene3d';
import { DecalPainter, type DecalSource } from '../decals';

let painted: string[], freed: number, painter: DecalPainter;
beforeEach(() => {
  painted = [], freed = 0;
  painter = new DecalPainter({ gl: { deleteTexture: () => void freed++, deleteFramebuffer: () => {} } } as never, {} as never);
  // (without a graphics card: what is painted, and how sharp, is written down)
  Object.assign(painter, { paint: (s: { id: string }, _rl: unknown, _p: unknown, _src: unknown, ppm: number) => (painted.push(`${s.id} ${ppm}`), { tex: { of: s.id }, fbo: {}, bytes: 1000 }) });
});
const IDS = ['a', 'b', 'c'];
/** A card with three strips; `other`: those that are others now. */
const card = (other: string[] = [], was?: DecalSource): { scene: Scene3D; src: DecalSource } => ({
  scene: { cardThicknessMm: 0.3, sheets: IDS.map((id, n) => ({ id, layerId: id, castsShadow: false, material: { decal: { what: 'layer', rect: [30 * n, 0, 30 * n + 20, 15] } } })) } as unknown as Scene3D,
  src: {
    input: { project: { background: { color: '#ffffff', paper: { type: 'cardstock' } } }, layers: IDS.map((id, n) => (was && !other.includes(id) ? was.input.layers[n] : { layer: { id, kind: 'tape' }, built: null, layerMatrix: new Float32Array(9) })) },
    light: { dir: [0, 0, 1], intensity: 1, ambient: 0.5, softness: 0.2 }, camera: [0, 0, 500], fibreK: 1, gpu: () => null,
  } as unknown as DecalSource,
});
const films = (c: ReturnType<typeof card>, ppm = 6): unknown[] => [...painter.sync(c.scene, c.src, ppm).values()].map((f) => f.tex);

it('each is painted once, ahead, and is in the picture then; those that stay are not touched', () => {
  const was = card(), before = films(was);
  expect(painted).toHaveLength(3);
  const now = card(['b', 'c'], was.src);
  expect([...painter.ahead(now.scene, () => now.src, 6)]).toHaveLength(2);
  expect(painted.slice(3)).toEqual(['b 6', 'c 6']);
  expect(freed, 'the picture still shows the old ones').toBe(0);
  expect(films(was)).toEqual(before);
  const after = films(now);
  expect(painted).toHaveLength(5);
  expect(after[0]).toBe(before[0]);
  expect(freed).toBe(2);
  painter.dropSpare();
  expect(freed).toBe(2);
});

it('of a card that has changed again, or asked for sharper, none of them is taken; what nobody wants is freed', () => {
  const was = card();
  films(was);
  const soon = card(['a'], was.src), then = card(['a'], was.src);
  for (const _ of painter.ahead(soon.scene, () => soon.src, 6));
  films(then);
  expect(painted).toHaveLength(5);
  for (const _ of painter.ahead(soon.scene, () => soon.src, 6));
  films(soon, 12);
  expect(painted.at(-3)).toBe('a 12');
  painter.dropSpare();
  expect(painter.bytes).toBe(3000);
});
