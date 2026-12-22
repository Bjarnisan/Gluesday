import { describe, expect, it } from 'vitest';
import { mk } from '../../../model/__tests__/groupsKit';
import { createProject, createShapeLayer } from '../../../model/factory';
import type { Project } from '../../../model/types';
import type { RtScene } from '../../scene';
import { ANGLES, aim } from '../camera';
import { addThings, cardFacts, seenFrom } from '../things';
import { fromCard, sliver } from '../things/place';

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

  it('puts no large tool between the card and the camera', () => {
    const near: number[][] = [];
    for (const id of IDS) {
      const p = createProject(), rt = scene();
      const poses = addThings(rt, { ...p, id, layers: [createShapeLayer(p, 'heart', '#b3202a')] }, at);
      // (tools: scissors and glue, and the pencil, which may lie along the edge)
      for (const q of poses) if (q.tool) {
        const x = q.cover.reduce((a, c) => a + c[0], 0) / q.cover.length, y = q.cover.reduce((a, c) => a + c[1], 0) / q.cover.length;
        if (y > at.h + 10) near.push([x, y, Math.abs(Math.sin(q.turn)), q.high]);
      }
    }
    // (only the pencil, which is low, and lying along)
    for (const [, , across, high] of near) {
      expect(high).toBeLessThan(10);
      expect(across).toBeLessThan(0.5);
    }
  });

  it('knows a sliver of a tool from a tool and from none', () => {
    // (a picture that ends at x = 100 both ways)
    const seen = (x: number, y: number): [number, number] => [x / 100, y / 100];
    const stick = (from: number): [number, number, number][] => Array.from({ length: 6 }, (_, i) => [from + 20 * i, 0, 13]);
    expect(sliver(stick(0), 26, seen)).toBe(false); // well in
    expect(sliver(stick(90), 26, seen)).toBe(true); // one end only
    expect(sliver(stick(108), 26, seen)).toBe(true); // only its side reaches in
    expect(sliver(stick(130), 26, seen)).toBe(false); // not there
    expect(sliver([[115.5, 118, 25]], 8, seen)).toBe(true); // a wide loop, only just over a corner
    expect(sliver(stick(130), 26, seen, [-1, 0])).toBe(true); // not there, but its shadow is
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
