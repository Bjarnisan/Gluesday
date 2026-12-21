import { describe, expect, it } from 'vitest';
import { createProject, createImageLayer } from '../../model/factory';
import type { AssetMeta, Project } from '../../model/types';
import { normalizeProject, packProject, unpackProject } from '../../project/zip';
import { inkBleedScale } from '../watercolour';

const SRC: AssetMeta = { id: 'a_src', kind: 'source', name: 'src', mime: 'image/png', width: 8, height: 8, createdAt: 1 };

function projectWith(ink: unknown): Project {
  const p = createProject({ name: 'Ink', styleId: 'matisse' });
  p.assets.a_src = SRC;
  const img = createImageLayer(p, { sourceAssetId: 'a_src', maskAssetId: null, crop: { x: 0, y: 0, w: 8, h: 8 } });
  img.look = { ...img.look, paper: { ...(img.look.paper ?? {}), type: 'watercolor', ...(ink === 'absent' ? {} : { inkBleed: ink }) } } as typeof img.look;
  p.layers.push(img);
  return p;
}
const roundTrip = (p: Project): Project => unpackProject(packProject(p, [{ id: 'a_src', mime: 'image/png', bytes: new Uint8Array([1, 2, 3]) }])).project;
const inkOf = (p: Project): unknown => (p.layers[0].look as { paper?: { inkBleed?: unknown } }).paper?.inkBleed;

describe('look.paper.inkBleed through the real save (packProject) and load (unpackProject)', () => {
  for (const v of [0, 0.3, 1]) {
    it(`keeps ${v}`, () => {
      const q = roundTrip(projectWith(v));
      expect(inkOf(q)).toBe(v);
      expect((q.layers[0].look as { paper: { type: string } }).paper.type).toBe('watercolor');
    });
  }
  it('absent stays absent (= the designed 50 % look)', () => {
    expect(inkOf(roundTrip(projectWith('absent')))).toBeUndefined();
    expect(inkBleedScale(undefined)).toBe(1);
  });
  it('a hand-edited file with a bad value loads, and the renderer scale is always sane', () => {
    // FINDING: project/zip.ts sanitizeLayerOptionals does not clean look.paper.inkBleed (it only does glue.pressing,
    // cutScale, grainAngle ...), so the raw value is kept; the consumer (inkBleedScale) clamps / defaults it.
    const cases: [unknown, number][] = [[5, 2], [-2, 0], [NaN, 1], ['0.2', 1], [null, 1], [Infinity, 1]];
    for (const [bad, scale] of cases) {
      const json = JSON.parse(JSON.stringify(projectWith(0.3)));
      json.layers[0].look.paper.inkBleed = bad;
      const q = normalizeProject(json);
      expect(q.layers).toHaveLength(1);
      expect(inkBleedScale(inkOf(q) as number)).toBe(scale);
    }
  });
});
