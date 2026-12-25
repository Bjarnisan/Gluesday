/** A torn card mended with gold, and a card that has been through the post (docs/GOLD_AND_POST.md). */
import { describe, expect, it } from 'vitest';
import { craftSpec, createCraftLayer } from '../../craftbox/model';
import { sideCracks, tearThrough } from '../../craftbox/goldTear';
import { buildSprite, type Sprite } from '../../craftbox/sprites';
import { bakeSheet } from '../../crumple/bake';
import { decodeSheet, encodeSheet } from '../../crumple/format';
import { createProject } from '../../model/factory';
import type { AssetMeta, CraftLayer, Project, Vec2 } from '../../model/types';
import { packProject, unpackProject } from '../../project/zip';
import { applyPost, postLayer } from '../actions';
import { tripSheet } from '../sheet';
import { planTrip } from '../trip';

const project = createProject();
const { widthPx: W, heightPx: H, dpi } = project.canvas;
const k = dpi / 25.4, wMm = W / k, hMm = H / k;

const gold = (skill: number): { layer: CraftLayer; path: Vec2[] } => {
  const path = tearThrough(W, H, k, [W / 2, H / 2], 77).map(([x, y]) => [x - W / 2, y - H / 2] as Vec2);
  const layer = createCraftLayer('gold', W / 2, H / 2, { seed: 77, path });
  return { layer: { ...layer, look: { cut: { skill } } }, path };
};

/** The farthest that shiny gold lies from the tear, mm. */
function farthest(s: Sprite, lines: Vec2[][], ppm: number): number {
  let worst = 0;
  for (let y = 0; y < s.h; y += 2)
    for (let x = 0; x < s.w; x += 2) {
      const i = y * s.w + x;
      if (s.alb[4 * i + 3] < 128 || s.geo[4 * i + 2] < 0.5) continue;
      const X = s.x0 + x + 0.5, Y = s.y0 + y + 0.5;
      let d = Infinity;
      for (const path of lines) for (let j = 0; j + 1 < path.length; j++) {
        const [ax, ay] = path[j], dx = path[j + 1][0] - ax, dy = path[j + 1][1] - ay;
        const t = Math.max(0, Math.min(1, ((X - ax) * dx + (Y - ay) * dy) / (dx * dx + dy * dy || 1)));
        d = Math.min(d, Math.hypot(X - ax - dx * t, Y - ay - dy * t));
      }
      worst = Math.max(worst, d / ppm);
    }
  return worst;
}

describe('gold mending', () => {
  it('the tear goes through the click from one edge of the card to another, the same every time', () => {
    const a = tearThrough(W, H, k, [W * 0.4, H * 0.6], 5);
    expect(tearThrough(W, H, k, [W * 0.4, H * 0.6], 5)).toEqual(a);
    const edge = ([x, y]: Vec2) => Math.min(x, W - x, y, H - y) / k;
    expect(edge(a[0])).toBeLessThan(1.5);
    expect(edge(a[a.length - 1])).toBeLessThan(1.5);
    expect(Math.min(...a.map(([x, y]) => Math.hypot(x - W * 0.4, y - H * 0.6))) / k).toBeLessThan(2);
  });
  it('at God-like the gold lies on the tear; a small child’s wanders off it', () => {
    const ppm = k;
    const at = (skill: number) => {
      const { layer, path } = gold(skill);
      const spec = craftSpec(project, layer, 1);
      // (the side cracks of the tear have gold of their own)
      return farthest(buildSprite(spec, ppm), [path, ...sideCracks(path, ppm, 77).map((c) => c.line as Vec2[])], ppm);
    };
    const [child, god] = [at(0), at(1)];
    expect(child).toBeGreaterThan(god + 0.5);
  }, 60000);
  it('is kept in the file, with its tear', () => {
    const { layer } = gold(1);
    const p: Project = { ...project, layers: [...project.layers, layer] };
    const back = unpackProject(packProject(p, [])).project.layers.find((l) => l.id === layer.id) as CraftLayer;
    expect(back.craft).toBe('gold');
    expect(back.path).toEqual(layer.path);
  });
});

describe('through the post', () => {
  const size = (rough: number) => {
    const t = planTrip(9, rough, wMm, hMm);
    return { corners: t.bent.length, reach: Math.max(...t.bent.map((b) => Math.hypot(b.a, b.b))), creases: t.creases.length, blunt: Math.max(...t.blunt) };
  };
  it('a rougher trip is the same trip, only rougher', () => {
    const [a, b] = [size(0.1), size(1)];
    expect(a.creases).toBe(0);
    expect(b.creases).toBeGreaterThan(1);
    expect(b.corners).toBeGreaterThan(a.corners);
    expect(b.reach).toBeGreaterThan(a.reach);
    expect(b.blunt).toBeGreaterThan(a.blunt);
    expect(planTrip(9, 0.1, wMm, hMm).lead).toBe(planTrip(9, 1, wMm, hMm).lead);
  });
  it('the bent corner stands up, cracked where it folded; the sheet is one every view can read', () => {
    for (const rough of [0.1, 0.5, 1]) {
      const sheet = tripSheet(planTrip(9, rough, wMm, hMm), 1);
      const back = decodeSheet(encodeSheet(sheet));
      expect(back.mat.length).toBe(sheet.mat.length);
      expect(Math.max(...back.z)).toBeGreaterThan(rough);
      expect(Math.max(...back.peak.map(Math.abs))).toBeGreaterThan(0.5);
      expect(bakeSheet(back)).toBeTruthy();
    }
  }, 60000);
  const meta = (id: string): AssetMeta => ({ id, kind: 'crease', mime: 'application/x-gluesday-crease', name: 'creases', createdAt: 0 }) as AssetMeta;
  it('is kept in the file; sending it again replaces the trip before; a card never posted has nothing of it', () => {
    const p = structuredClone(createProject());
    expect(postLayer(p)).toBeUndefined();
    expect(p.crease).toBeUndefined();
    applyPost(p, meta('a_one'), 9, 0.2);
    applyPost(p, meta('a_two'), 9, 0.9);
    expect(p.layers.filter((l) => l.kind === 'craft' && l.craft === 'post')).toHaveLength(1);
    expect(p.crease!.sheets).toEqual(['a_two']);
    expect(Object.keys(p.assets)).not.toContain('a_one');
    const l = postLayer(p)!;
    expect([l.trip, l.sheet, l.locked]).toEqual([0.9, 'a_two', true]);
    const back = unpackProject(packProject(p, [{ id: 'a_two', mime: 'application/x-gluesday-crease', bytes: encodeSheet(tripSheet(planTrip(9, 0.9, wMm, hMm), 1)) }])).project;
    expect([postLayer(back)!.trip, postLayer(back)!.sheet]).toEqual([0.9, 'a_two']);
  });
});
