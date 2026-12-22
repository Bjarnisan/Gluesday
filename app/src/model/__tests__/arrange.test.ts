import { describe, expect, it } from 'vitest';
import { arrange, sortPieces, type Outlines } from '../arrange';
import { RECIPES } from '../compositionRecipes';
import { createProject, createShapeLayer, createTextLayer } from '../factory';
import type { Layer, Project, Transform } from '../types';

const LEVELS = ['daycare', 'kindergarten', 'weekend', 'master', 'god'] as const;

/** Every piece as a rectangle of its own size: enough to test the arranging without the engine. */
const sizes = new Map<string, [number, number]>();
function outlinesOf(p: Project): Outlines {
  return (id) => {
    const l = p.layers.find((x) => x.id === id)!;
    const [w, h] = sizes.get(id)!;
    const t = l.transform, sx = (w / 2) * t.scale * (t.aspect ?? 1), sy = (h / 2) * t.scale, c = Math.cos(t.rotation), s = Math.sin(t.rotation);
    return [[[-sx, -sy], [sx, -sy], [sx, sy], [-sx, sy]].map(([x, y]) => [t.x + x * c - y * s, t.y + x * s + y * c])];
  };
}

/** `at` = centre and size as shares of the card. */
function add(p: Project, l: Layer, id: string, at: [number, number, number, number]): Layer {
  const { widthPx: W, heightPx: H } = p.canvas;
  l.id = id;
  l.transform = { ...l.transform, x: at[0] * W, y: at[1] * H, rotation: 0, scale: 1 };
  sizes.set(id, [at[2] * W, at[3] * H]);
  p.layers.push(l);
  return l;
}

const card = () => createProject({ styleId: 'cutglue', name: 't', presetId: '5x7-portrait' });
const shape = (p: Project, id: string, at: [number, number, number, number]) => add(p, createShapeLayer(p, 'star', '#c8242f'), id, at);
const words = (p: Project, id: string, at: [number, number, number, number]) => add(p, createTextLayer(p, 'God jul', { balance: false }), id, at);

/** A tree with two baubles on it, four stars, two runs of words, a locked star, loose and holding tape. */
function sample(): Project {
  const p = card();
  shape(p, 'tree', [0.5, 0.4, 0.55, 0.45]);
  shape(p, 'bauble1', [0.45, 0.45, 0.07, 0.05]);
  shape(p, 'bauble2', [0.55, 0.35, 0.07, 0.05]);
  for (let i = 0; i < 4; i++) shape(p, `star${i}`, [0.12 + 0.25 * i, 0.08, 0.1, 0.07]);
  words(p, 'w1', [0.5, 0.75, 0.6, 0.08]);
  words(p, 'w2', [0.5, 0.86, 0.4, 0.06]);
  shape(p, 'held', [0.9, 0.93, 0.08, 0.06]).locked = true;
  const tape = { id: 'tape', kind: 'tape', tape: 'washi', lengthMm: 20, widthMm: 6, color: '#fff', pattern: 0, name: 'Tape', visible: true, locked: false, transform: { x: 0, y: 0, rotation: 0, scale: 1, flipX: false }, elevationMm: 0, opacity: 1, seed: 1 } as unknown as Layer;
  add(p, tape, 'tape', [0.5, 0.18, 0.16, 0.03]);
  add(p, { ...tape } as Layer, 'loose', [0.06, 0.95, 0.08, 0.02]);
  return p;
}

const applied = (p: Project, t: Map<string, Transform>): Project => ({ ...p, layers: p.layers.map((l) => (t.has(l.id) ? { ...l, transform: t.get(l.id)! } : l)) });
const box = (o: Outlines, id: string) => {
  const pts = o(id).flat();
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};
const over = (a: ReturnType<typeof box>, b: ReturnType<typeof box>) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

/** Convex ring, either way round. */
const inside = (ring: [number, number][], x: number, y: number) => {
  const s = ring.map(([ax, ay], i) => { const [bx, by] = ring[(i + 1) % ring.length]; return Math.sign((bx - ax) * (y - ay) - (by - ay) * (x - ax)); });
  return s.every((v) => v >= 0) || s.every((v) => v <= 0);
};

describe('arrange', () => {
  it('sorts what lies on what', () => {
    const p = sample();
    const s = sortPieces(p, outlinesOf(p));
    const tree = s.units.find((u) => u.items.some((i) => i.layer.id === 'tree'))!;
    expect(tree.items.map((i) => i.layer.id).sort()).toEqual(['bauble1', 'bauble2', 'tree']);
    expect(s.loose.map((i) => i.layer.id)).toEqual(['loose']);
    expect([...s.followers.keys()].map((i) => i.layer.id)).toEqual(['tape']);
  });

  it('keeps locked and loose things, moves the rest, for every recipe, level and seed', () => {
    const p = sample();
    for (const recipe of RECIPES) for (const level of LEVELS) for (let seed = 1; seed <= 5; seed++) {
      const what = `${recipe.id} ${level} ${seed}`;
      const r = arrange(p, outlinesOf(p), { seed, level, recipe: recipe.id });
      expect(r.transforms.has('held'), what).toBe(false);
      expect(r.transforms.has('loose'), what).toBe(false);
      for (const id of ['tree', 'bauble1', 'bauble2', 'star0', 'star3', 'w1', 'w2', 'tape']) expect(r.transforms.has(id), `${what} ${id}`).toBe(true);
      for (const t of r.transforms.values()) for (const v of [t.x, t.y, t.rotation, t.scale]) expect(Number.isFinite(v), what).toBe(true);
      // the bauble stays at the same place on the tree
      const tree = r.transforms.get('tree')!, b = r.transforms.get('bauble1')!;
      const k = tree.scale, a = -tree.rotation;
      const dx = b.x - tree.x, dy = b.y - tree.y;
      expect((dx * Math.cos(a) - dy * Math.sin(a)) / k, what).toBeCloseTo(-0.05 * p.canvas.widthPx, 3);
      // tape keeps its own size
      expect(r.transforms.get('tape')!.scale, what).toBe(1);
      const o = outlinesOf(applied(p, r.transforms));
      if (level === 'weekend' || level === 'master' || level === 'god') {
        for (const id of ['tree', 'w1', 'w2', 'star0', 'star1', 'star2', 'star3']) {
          const q = box(o, id);
          expect(q.x0 >= -1 && q.y0 >= -1 && q.x1 <= p.canvas.widthPx + 1 && q.y1 <= p.canvas.heightPx + 1, `${what} ${id} outside`).toBe(true);
        }
        for (let i = 0; i < 4; i++) for (const w of ['w1', 'w2']) expect(over(box(o, `star${i}`), box(o, w)), `${what} star${i} over ${w}`).toBe(0);
      }
    }
  }, 120000);

  it('does not let a child bury the main thing', () => {
    const p = card();
    shape(p, 'main', [0.5, 0.4, 0.6, 0.45]);
    for (let i = 0; i < 24; i++) shape(p, `s${i}`, [0.04 + 0.039 * i, 0.9, 0.17, 0.12]);
    for (let seed = 1; seed <= 10; seed++) {
      const r = arrange(p, outlinesOf(p), { seed, level: 'daycare' });
      const o = outlinesOf(applied(p, r.transforms));
      const m = box(o, 'main');
      let covered = 0, all = 0;
      for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) {
        const x = m.x0 + ((i + 0.5) / 20) * (m.x1 - m.x0), y = m.y0 + ((j + 0.5) / 20) * (m.y1 - m.y0);
        if (!inside(o('main')[0], x, y)) continue;
        all++;
        if (p.layers.slice(1).some((l) => inside(o(l.id)[0], x, y))) covered++;
      }
      // (sampling slack over the 15% aimed for)
      expect(covered / all, `seed ${seed}`).toBeLessThan(0.2);
    }
  });

  it('works with one thing only, and says so when there is nothing', () => {
    const one = card();
    shape(one, 'only', [0.1, 0.1, 0.2, 0.15]);
    const text = card();
    words(text, 'word', [0.2, 0.9, 0.3, 0.05]);
    for (const p of [one, text]) for (const level of LEVELS) for (let seed = 1; seed <= 5; seed++) {
      const r = arrange(p, outlinesOf(p), { seed, level });
      const t = r.transforms.get(p.layers[0].id)!;
      expect(Math.abs(t.x / p.canvas.widthPx - 0.5)).toBeLessThan(0.25);
    }
    expect(arrange(card(), () => [], { seed: 1 }).notes[0]).toMatch(/Nothing to arrange/);
  });

  it('gives another arrangement for another seed, the same for the same', () => {
    const p = sample();
    const at = (seed: number) => JSON.stringify([...arrange(p, outlinesOf(p), { seed, level: 'weekend' }).transforms]);
    expect(at(3)).toBe(at(3));
    expect(at(3)).not.toBe(at(4));
  });
});
