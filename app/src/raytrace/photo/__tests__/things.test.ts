import { describe, expect, it } from 'vitest';
import { mk } from '../../../model/__tests__/groupsKit';
import { createProject, createShapeLayer } from '../../../model/factory';
import type { Project } from '../../../model/types';
import type { RtScene } from '../../scene';
import { ANGLES, aim } from '../camera';
import { addThings, cardFacts, seenFrom } from '../things';
import { fromCard } from '../things/place';

const scene = (): RtScene => ({ meshes: [], materials: [], textures: [], lights: [], env: { zenith: [1, 1, 1], horizon: [1, 1, 1] }, view: { x: 0, y: 0, width: 127, height: 178 }, cameraHeightMm: 0, seed: 1 });
// (a window low on the left)
const at = { w: 127, h: 178, top: 0.3, mat: null, lamp: [-900, -100, 380] as [number, number, number] };
const make = (id: string): RtScene => {
  const rt = scene();
  addThings(rt, { ...createProject(), id } as Project, at);
  return rt;
};
const made = new Map<string, RtScene>();
const lay = (id: string): RtScene => made.get(id) ?? made.set(id, make(id)).get(id)!;
const IDS = Array.from({ length: 12 }, (_, i) => `p_${i}`);

// (each card's things are a few tenths of a second to make, more on a busy computer)
describe('things on the table', { timeout: 60000 }, () => {
  it('are the same for the same card and differ between cards', () => {
    const bytes = (rt: RtScene): string => rt.meshes.map((m) => Array.from(m.positions.slice(0, 30)).join()).join('|');
    expect(bytes(lay('p_1'))).toBe(bytes(make('p_1')));
    expect(bytes(lay('p_1'))).not.toBe(bytes(lay('p_2')));
  });

  it('never lie on the card, and no shadow of theirs reaches it', () => {
    let near = Infinity, shade = Infinity;
    for (const id of IDS) for (const m of lay(id).meshes) for (let i = 0; i < m.positions.length; i += 3) {
      const [x, y, z] = m.positions.subarray(i, i + 3);
      near = Math.min(near, fromCard(x, y, at.w, at.h));
      // (where the low window throws the shadow of this point)
      const k = Math.max(0, z) / at.lamp[2];
      shade = Math.min(shade, fromCard(x - at.lamp[0] * k, y - at.lamp[1] * k, at.w, at.h));
    }
    expect(near).toBeGreaterThan(3);
    expect(shade).toBeGreaterThan(0);
  });

  it('stand on the table and are sound', () => {
    for (const id of IDS) {
      const rt = lay(id);
      expect(rt.meshes.length).toBeGreaterThan(3);
      for (const m of rt.meshes) {
        expect(rt.materials[m.material]).toBeDefined();
        expect(m.indices.reduce((a, b) => Math.max(a, b), 0)).toBeLessThan(m.positions.length / 3);
        expect(m.normals.length).toBe(m.positions.length);
        expect(m.positions.every(Number.isFinite) && m.normals.every(Number.isFinite)).toBe(true);
        expect(m.positions.every((v, i) => i % 3 !== 2 || v > -0.4)).toBe(true);
        // (beyond 0 and 1 a picture in the atlas is black)
        if (rt.materials[m.material].texture !== undefined) expect(m.uvs!.every((v) => v >= 0 && v <= 1)).toBe(true);
      }
    }
  });

  it('is partly in the picture: the pencil shows its point', () => {
    const seen = seenFrom(aim(ANGLES[0], at.w, at.h, at.top, 0.75, at.lamp[0]), 0);
    let shown = 0;
    for (const id of IDS) {
      const all = lay(id).meshes.flatMap((m) => Array.from({ length: m.positions.length / 3 }, (_, i) => seen(m.positions[3 * i], m.positions[3 * i + 1])));
      shown += all.filter(([a, b]) => Math.abs(a) < 1 && Math.abs(b) < 1).length / all.length;
    }
    expect(shown / IDS.length).toBeGreaterThan(0.4);
    expect(shown / IDS.length).toBeLessThan(0.98);
  });

  it('leaves out what is hidden with its group', () => {
    const base = createProject(), heart = createShapeLayer(base, 'heart', '#b3202a');
    const card = (visible: boolean): Project => {
      const p = mk([['G', 'a']], { groups: { G: { visible } } });
      return { ...base, groups: p.groups, layers: [{ ...heart, id: p.layers[0].id }] };
    };
    expect(cardFacts(card(true)).colours).toEqual(['#b3202a']);
    expect(cardFacts(card(false)).colours).not.toContain('#b3202a');
    expect(cardFacts(card(false)).scissors).toBe(false);
  });

  it('brings the tools this card took, and no others', () => {
    const p = createProject();
    expect(cardFacts(p)).toMatchObject({ colours: [p.background.color], scissors: false, glueStick: false, drawn: false, sewn: false });
    const heart = createShapeLayer(p, 'heart', '#b3202a');
    const made = cardFacts({ ...p, layers: [heart] });
    expect(made).toMatchObject({ colours: ['#b3202a'], scissors: true, glueStick: true, sewn: false });
    expect(made.cuts[0].kind).toBe('heart');
    expect(made.cuts[0].size).toBeGreaterThan(10);
    const sewn = cardFacts({ ...p, layers: [{ ...heart, look: { glue: { type: 'stitched' }, cut: { tool: 'knife' } } }] });
    expect(sewn).toMatchObject({ scissors: false, glueStick: false, sewn: true });
  });

  it('keeps the rules with every tool there is', () => {
    const p = createProject();
    const heart = createShapeLayer(p, 'heart', '#b3202a'), star = createShapeLayer(p, 'star', '#1e7a3c');
    const layers = [heart, { ...star, look: { glue: { type: 'stitched' as const } } }, { ...createShapeLayer(p, 'circle', '#f0b020'), look: { glue: { type: 'pva' as const } } }];
    for (const id of IDS) {
      const rt = scene();
      addThings(rt, { ...p, id, layers }, at);
      let near = Infinity, low = Infinity;
      for (const m of rt.meshes) for (let i = 0; i < m.positions.length; i += 3) {
        const [x, y, z] = m.positions.subarray(i, i + 3);
        near = Math.min(near, fromCard(x, y, at.w, at.h));
        low = Math.min(low, z);
      }
      expect(near).toBeGreaterThan(3);
      expect(low).toBeGreaterThan(-0.4);
    }
  });
});
