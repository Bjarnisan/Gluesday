/** A folded card in a photo: it stands on the table on its own edges, and what is worked out on a flat page fits the page that stands. */
import { describe, expect, it } from 'vitest';
import { PAGE_IDS, type FoldKind, type PageId } from '../../../model/pages';
import { foldCard, pageProject } from '../../../model/pages';
import { createProject, createShapeLayer } from '../../../model/factory';
import type { Scene3D } from '../../../three/scene3d';
import { bookSize, crumpleOf, leafPanel, onPage, panelSpan } from '../../../ui/pages/card3d/book';
import { bookFrom } from '../../../ui/pages/card3d/folded';
import { aim, anglesOf, shotSize, STANDING } from '../../photo/camera';
import { addThings, covered, seenFrom } from '../../photo/things';
import { fromOutline, outline, sliver } from '../../photo/things/place';
import type { RtScene, V3 } from '../../scene';
import { leafAt, panel, putDown, stand, type FoldedCard, type Pages } from '../standing';

const TABLE = -0.049;
const LAMP = Math.atan2(-0.4, -0.6);
function folded(fold: FoldKind, small?: Partial<ReturnType<typeof createProject>['background']>): { card: FoldedCard; project: ReturnType<typeof createProject> } {
  const made = createProject({ styleId: 'cutglue' });
  made.id = 'stands';
  // (these measure a dead straight card, as `null` for its sheet below says too: the bend of the leaves has tests of its own, leafBend.test.ts)
  delete made.curledAs;
  if (small) {
    const px = (mm: number): number => Math.round((mm * made.canvas.dpi) / 25.4);
    made.canvas = { ...made.canvas, widthPx: px(30), heightPx: px(36) };
    made.background = { ...made.background, ...small };
  }
  const project = foldCard(made, fold);
  const of = Object.fromEntries(PAGE_IDS.map((p) => [p, pageProject(project, p)])) as Record<PageId, typeof project>;
  const scenes = Object.fromEntries(PAGE_IDS.map((p) => [p, { sheets: [], solids: [] }])) as unknown as Pages<Scene3D>;
  return { project, card: { book: { ...bookFrom(of, fold, scenes, null), fine: true }, scenes, inputs: {} as FoldedCard['inputs'] } };
}
const point = (f: (x: number, y: number, z: number, nx: number, ny: number, nz: number, p: V3, n: V3) => void, x: number, y: number, z: number): V3 => {
  const p: V3 = [0, 0, 0];
  f(x, y, z, 0, 0, 1, p, [0, 0, 0]);
  return p;
};

describe('a folded card in a photo', () => {
  it('a stiff thing comes to rest on the plane under it', () => {
    const [r, d, u, shift] = putDown([[0, 0, 5], [10, 0, 6], [0, 10, 5], [10, 10, 6], [5, 5, 40]]);
    const z = (p: V3): number => u[0] * p[0] + u[1] * p[1] + u[2] * p[2] + shift[2];
    for (const p of [[0, 0, 5], [10, 0, 6], [0, 10, 5], [10, 10, 6]] as V3[]) expect(z(p)).toBeCloseTo(0, 2);
    for (const a of [r, d, u]) expect(Math.hypot(...a)).toBeCloseTo(1, 6);
  });

  for (const fold of ['side', 'top'] as const) for (const pose of ['standing', 'open', 'closed'] as const) {
    it(`${fold} fold, ${pose}: touches the table, nothing goes through it, all of it is in the picture`, () => {
      const { card, project } = folded(fold), at = stand(project, card, { pose }, LAMP), { W, H, t } = card.book;
      let low = Infinity;
      const lows: Partial<Record<PageId, number>> = {};
      for (const page of PAGE_IDS) {
        const m = panel(card.book, page), P = m.position;
        for (let i = 0; i < P.length; i += 3) {
          const z = point(at.place[page], P[i], -P[i + 1], P[i + 2])[2];
          low = Math.min(low, z);
          lows[page] = Math.min(lows[page] ?? Infinity, z);
        }
      }
      expect(low).toBeGreaterThan(TABLE - 0.03);
      expect(low).toBeLessThan(TABLE + 0.03);
      if (pose === 'standing') {
        // (both panels stand on the table, not only one)
        expect(lows.front!).toBeLessThan(TABLE + 0.35);
        expect(lows.back!).toBeLessThan(TABLE + 0.35);
        expect(at.top).toBeGreaterThan(0.6 * Math.min(W, H));
      } else expect(at.top).toBeLessThan(0.35 * W);
      for (const a of anglesOf({ pose })) {
        if (a.at) continue;
        const [w, h] = shotSize(project, { pose }), aspect = w > h ? 4 / 3 : 3 / 4, c = aim(a, at.w, at.h, at.face[2], aspect, -0.6, { points: at.points, face: at.face, wide: W, yaw: at.yaw });
        for (const p of at.points) {
          const v = p.map((x, k) => x - c.eye[k]), on = (e: V3): number => v[0] * e[0] + v[1] * e[1] + v[2] * e[2], z = on(c.forward);
          expect(z).toBeGreaterThan(0);
          for (const e of [c.right, c.down] as V3[]) expect(Math.abs(on(e) / (e[0] ** 2 + e[1] ** 2 + e[2] ** 2) / z), `${a.name}`).toBeLessThan(1 + 1e-6);
        }
      }
      expect(t).toBeGreaterThan(0);
    });
  }

  it('touches the table at the fold and at its corners, with a slit between them', () => {
    for (const fold of ['side', 'top'] as const) {
      const { card, project } = folded(fold), b = card.book, at = stand(project, card, { pose: 'standing' }, LAMP), { Hc } = bookSize(b);
      for (const page of ['front', 'back'] as const) {
        const { edgeX, outerX } = panelSpan(b, page), ends = fold === 'side' ? [[edgeX(-Hc), -Hc], [outerX, -Hc]] : [[outerX, 0], [outerX, -Hc]];
        const high = (u: number, up = 0): number => {
          const [x, y] = onPage(b, page)(ends[0][0] + (ends[1][0] - ends[0][0]) * u - (fold === 'top' ? Math.sign(outerX - edgeX(0)) * up : 0), ends[0][1] + (ends[1][1] - ends[0][1]) * u + (fold === 'side' ? up : 0));
          return point(at.place[page], x, -y, b.t)[2];
        };
        const line = (u: number): number => high(0) + (high(1) - high(0)) * u, mid = Math.max(...[0.35, 0.45, 0.55, 0.65].map((u) => high(u) - line(u)));
        expect(mid, `${fold} ${page}`).toBeGreaterThan(0.3);
        expect(mid, `${fold} ${page}`).toBeLessThan(1);
        // (only the edge is uneven: the page stays where it was)
        expect(high(0.5, 40) - (high(0, 40) + high(1, 40)) / 2, `${fold} ${page}`).toBeCloseTo(0, 2);
      }
    }
  });

  for (const [name, edge] of [['a heart', { edge: 'scissors', shape: { v: 1, kind: 'heart' } }], ['a torn card', { edge: 'torn' }]] as const) for (const fold of ['side', 'top'] as const)
    it(`${name}, ${fold} fold: stands with both halves on what reaches the table, not over it`, () => {
      const { card, project } = folded(fold, edge), at = stand(project, card, { pose: 'standing' }, LAMP);
      expect(card.book.rims).toBeDefined();
      let low = Infinity;
      for (const page of ['front', 'back'] as const) {
        // (its outline is what it stands on, by one side of the board or the other)
        const { xy } = leafPanel(card.book, page, { first: 0.4, round: 0, grow: 0.2, most: 1 })!;
        let least = Infinity;
        for (let i = 0; i < xy.length; i += 2) for (const side of [0, card.book.t]) least = Math.min(least, point(at.place[page], xy[i], -xy[i + 1], side)[2]);
        expect(least, page).toBeLessThan(TABLE + 0.35);
        low = Math.min(low, least);
      }
      expect(low).toBeGreaterThan(TABLE - 0.05);
      expect(low).toBeLessThan(TABLE + 0.05);
    });

  it('the page as it lies and as it stands are one: there and back', () => {
    const { card, project } = folded('side'), at = stand(project, card, { pose: 'standing' }, LAMP), { W, H, t } = card.book;
    for (const page of PAGE_IDS) {
      const m = leafAt(at.place[page], W / 2, H / 2, t);
      for (const [x, y, z] of [[W / 2, H / 2, t], [W * 0.8, H * 0.2, t], [W * 0.7, H * 0.6, t + 1]]) {
        const q = point(at.place[page], x, y, z), back = [0, 4, 8].map((o) => m[o] * q[0] + m[o + 1] * q[1] + m[o + 2] * q[2] + m[o + 3]);
        [x, y, z].forEach((v, k) => expect(back[k], `${page} ${k}`).toBeCloseTo(v, 1));
      }
    }
  });

  it('a crumpled panel is one sheet too: its page is a fine lattice, its edge goes all round', () => {
    const { card } = folded('side'), wavy = (x: number, y: number): [number, number, number] => [2 + Math.sin(x / 9) * Math.cos(y / 7), 0, 0];
    const all = <T>(v: T): Pages<T> => ({ front: v, 'inside-left': v, 'inside-right': v, back: v });
    const b = { ...card.book, crumple: { at: all(wavy), ground: all((x: number, y: number) => wavy(x, y)[0]), top: 3, runMm: 6 } } as FoldedCard['book'];
    const m = panel(b, 'front'), [front, , wall] = m.groups;
    expect(front.count).toBeGreaterThan(300000); // (more than fit in one call's arguments)
    expect(front.count + wall.count).toBe(m.index.length);
    expect(Math.max(...[0, 1, 2].map((k) => m.index[m.index.length - 1 - k]))).toBeLessThan(m.position.length / 3);
    expect(panel(b, 'inside-left').groups[2].count).toBe(0);
  });
  it('the fold of a crumpled card wanders with its creases, and its two panels still meet in it', () => {
    for (const fold of ['side', 'top'] as const) for (const pose of ['standing', 'open', 'closed'] as const) {
      const { card, project } = folded(fold), b = card.book, wave = (a: number) => (x: number, y: number): number => 2.5 + Math.sin(x / 9 + a) * Math.cos(y / 7 - a) + 0.6 * Math.sin(y / 2.5);
      const still = (): [number, number] => [0.8, -0.6], all = <T>(f: (i: number) => T): Pages<T> => ({ front: f(0), 'inside-left': f(1), 'inside-right': f(2), back: f(3) });
      const crumple = crumpleOf(b, all(wave), all(() => still), 7, b.crease), at = stand(project, { ...card, book: { ...b, crumple } }, { pose }, LAMP), { Hc } = bookSize(b);
      const line: V3[] = [];
      for (let y = 0; y >= -Hc; y -= 1) {
        const [p, q, inside] = (['front', 'back', 'inside-left'] as const).map((page) => {
          const [x, py] = onPage(b, page)(panelSpan(b, page).edgeX(y), y), v: V3 = [0, 0, 0];
          at.place[page](x, -py, b.t + crumple.ground[page](x, py), 0, 0, 1, v, [0, 0, 0]);
          return v;
        });
        expect(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), `${fold} ${pose} ${y}`).toBeLessThan(0.15);
        expect(Math.hypot(p[0] - inside[0], p[1] - inside[1], p[2] - inside[2]), `${fold} ${pose} ${y} inside`).toBeLessThan(b.t + 0.15);
        line.push(p);
      }
      // (how far it leaves the straight line between its ends)
      const [s, e] = [line[0], line[line.length - 1]], l = Math.hypot(e[0] - s[0], e[1] - s[1], e[2] - s[2]), d = [0, 1, 2].map((k) => (e[k] - s[k]) / l);
      const off = line.map((p) => { const v = [0, 1, 2].map((k) => p[k] - s[k]), a = v[0] * d[0] + v[1] * d[1] + v[2] * d[2]; return Math.sqrt(Math.max(0, v[0] ** 2 + v[1] ** 2 + v[2] ** 2 - a * a)); });
      if (pose !== 'closed') expect(Math.max(...off), `${fold} ${pose}`).toBeGreaterThan(0.6);
      expect(Math.max(...off), `${fold} ${pose}`).toBeLessThan(6);
    }
  });
  it('is the same card each time, stands as far open as it was drawn, and never over the horizon', () => {
    const { card, project } = folded('side'), a = stand(project, card, { pose: 'standing' }, LAMP), b = stand(project, card, { pose: 'standing' }, LAMP);
    expect(a.points).toEqual(b.points);
    const far = (angle: number): number => { const s = stand(project, card, { pose: 'standing', angle }, LAMP); return Math.hypot(...point(s.place.front, card.book.W, 50, 0.3).map((v, k) => v - point(s.place.back, 0, 50, 0.3)[k])); };
    expect(far(2.4)).toBeGreaterThan(far(1.2) + 30);
    for (const s of STANDING) expect(s.tilt + 0.5 * s.view).toBeLessThan(85);
  });

  it('things on the table lie beside it: not under it, not where it hides them, no shadow of theirs on it', { timeout: 60000 }, () => {
    let laid = 0;
    for (const fold of ['side', 'top'] as const) for (const pose of ['standing', 'open'] as const) for (const id of ['p_1', 'p_2', 'p_3']) {
      const { card, project } = folded(fold), at = stand(project, card, { pose }, LAMP), lamp: V3 = [-900, -100, 380];
      const body = { points: at.points, face: at.face, wide: card.book.W, yaw: at.yaw }, [sw, sh] = shotSize(project, { pose }), aspect = sw > sh ? 4 / 3 : 3 / 4, angle = anglesOf({ pose })[0];
      const rt: RtScene = { meshes: [], materials: [], textures: [], lights: [], env: { zenith: [1, 1, 1], horizon: [1, 1, 1] }, view: { x: 0, y: 0, width: at.w, height: at.h }, cameraHeightMm: 0, seed: 1 };
      addThings(rt, { ...project, id }, { w: at.w, h: at.h, top: at.face[2], mat: null, lamp, stands: { body, angle, aspect } });
      laid += rt.meshes.length;
      const stood = outline(at.points.map((p) => [p[0], p[1]] as const)), hidden = covered(at.points, aim(angle, at.w, at.h, at.face[2], aspect, lamp[0], body).eye);
      let near = Infinity, shade = Infinity, behind = 0;
      for (const m of rt.meshes) for (let i = 0; i < m.positions.length; i += 3) {
        const [x, y, z] = m.positions.subarray(i, i + 3), k = Math.max(0, z) / lamp[2];
        near = Math.min(near, fromOutline(stood, x, y));
        shade = Math.min(shade, fromOutline(stood, x - lamp[0] * k, y - lamp[1] * k));
        if (!fromOutline(hidden, x, y)) behind++;
      }
      expect(near).toBeGreaterThan(3);
      expect(shade).toBeGreaterThan(0);
      expect(behind).toBe(0);
    }
    expect(laid / 12).toBeGreaterThan(4); // (there is room for them)
  });

  it('in another view than the first, a standing card shows no tool as a sliver', { timeout: 60000 }, () => {
    let shown = 0, left = 0;
    for (const id of ['p_1', 'p_2', 'p_3', 'p_4', 'p_5', 'p_6']) for (const other of STANDING.slice(1)) {
      const { card, project } = folded('side'), at = stand(project, card, { pose: 'standing' }, LAMP), lamp: V3 = [-900, -100, 380];
      const body = { points: at.points, face: at.face, wide: card.book.W, yaw: at.yaw }, [sw, sh] = shotSize(project, { pose: 'standing' }), aspect = sw > sh ? 4 / 3 : 3 / 4;
      const rt: RtScene = { meshes: [], materials: [], textures: [], lights: [], env: { zenith: [1, 1, 1], horizon: [1, 1, 1] }, view: { x: 0, y: 0, width: at.w, height: at.h }, cameraHeightMm: 0, seed: 1 };
      const heart = createShapeLayer(project, 'heart', '#b3202a');
      const poses = addThings(rt, { ...project, id, layers: [heart] }, { w: at.w, h: at.h, top: at.face[2], mat: null, lamp, angle: other.id, stands: { body, angle: STANDING[0], aspect } });
      const c = aim(other, at.w, at.h, at.face[2], aspect, lamp[0], body), seen = seenFrom(c, TABLE), hidden = covered(at.points, c.eye);
      const sees = (x: number, y: number, up: number): [number, number] => (fromOutline(hidden, x, y) === 0 ? [9, 9] : seen(x, y, up));
      // (the tools: pencil, scissors, glue stick; one is drawn if anything lies inside its circles)
      for (const q of poses.filter((p) => p.tool)) {
        const drawn = rt.meshes.some((m) => m.positions.some((x, i) => i % 3 === 0 && q.cover.some(([a, b, r]) => Math.hypot(x - a, m.positions[i + 1] - b) < 0.8 * r)));
        if (!drawn) left++;
        else {
          shown++;
          expect(sliver(q.cover, q.high, sees), `${id} ${other.name}`).toBe(false);
        }
      }
    }
    console.log('tools in the other views: drawn', shown, 'left out', left);
    expect(shown).toBeGreaterThan(6);
  });
});
