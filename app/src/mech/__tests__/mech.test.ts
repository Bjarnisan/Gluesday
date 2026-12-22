import { describe, expect, it } from 'vitest';
import { packProject, unpackProject } from '../../project/zip';
import { withPeels } from '../../state/peel';
import type { Layer, MechKind, Project, ShapeLayer, Vec2 } from '../../model/types';
import { layOut } from '../art';
import { apply, inv } from '../frames';
import { Player } from '../player';
import { FOOT_MM, STOP_MM, makeMechanism } from '../make';
import { Motion } from '../physics';
import { rides } from '../resolve';
import { MECH_KINDS, MECH_PARTS, hasMechanism, normalizeMoveTag, ownMechanisms } from '../tag';
import { allShut, isOpen, openOrShut } from '../work';
import { boxOf, card, geoFor, piece, put, read } from './helpers';

const named = (p: Project, name: string): Layer => p.layers.find((l) => l.name === name)!;
const order = (p: Project) => p.layers.map((l) => l.name);

describe('a ready-made mechanism', () => {
  it.each(MECH_KINDS)('%s: works straight away, at every skill, with nothing to complain about', (kind) => {
    for (const skill of [0, 0.25, 0.5, 0.75, 1]) {
      const p = put(card(), kind, { skill });
      const r = read(p);
      expect(r.mechs.map((m) => m.kind)).toEqual([kind]);
      expect(r.mechs[0].problems, `${kind} at ${skill}`).toEqual([]);
      expect(r.mechs[0].ids.length).toBe(p.layers.length);
      expect(hasMechanism(p.layers)).toBe(true);
    }
  });

  it('is held together with tape at Daycare only', () => {
    const tapes = (skill: number, kind: MechKind) => put(card(), kind, { skill }).layers.filter((l) => l.kind === 'tape').length;
    for (const kind of MECH_KINDS) {
      expect(tapes(0, kind)).toBeGreaterThan(0);
      expect(tapes(0.25, kind)).toBe(0);
      expect(tapes(1, kind)).toBe(0);
    }
  });

  it('God-like puts it down exactly where it was asked for', () => {
    const p = put(card(), 'flap', { at: [500, 700] });
    const b = boxOf(p, p.layers[0].id)!;
    expect((b.y0 + b.y1) / 2).toBeCloseTo(700, 3);
    expect(p.layers[0].transform.rotation).toBe(0);
  });

  it('is one group, so that it is picked and moved as one thing', () => {
    const p = put(card(), 'pullup');
    expect(p.groups!.list).toHaveLength(1);
    expect(new Set(p.layers.map((l) => p.groups!.parent[l.id])).size).toBe(1);
  });

  it('the foot of a pull-up is wider than its opening, and stops before the strip comes out', () => {
    const p = put(card(), 'pullup');
    const m = read(p).mechs[0];
    const k = p.canvas.dpi / 25.4;
    const strip = named(p, 'Pull-up strip').moves!.box!;
    const pocket = named(p, 'Pocket').moves!.box!;
    expect(strip[2] - strip[0]).toBeLessThan(pocket[2] - pocket[0]);
    // at the stop the foot is still behind the pocket
    expect(strip[3] / k - m.travel).toBeCloseTo(FOOT_MM + STOP_MM, 5);
    // and the whole figure is out
    const star = named(p, 'Star');
    const b = boxOf(p, star.id)!;
    const mouth = apply(m.frame, [0, 0])[1];
    expect(b.y0).toBeGreaterThan(mouth);
    expect(b.y1 - m.travel * k).toBeLessThan(mouth + 0.5 * k);
  });
});

describe('dressing it with own pieces', () => {
  it('a door goes over the picked piece and leaves it alone', () => {
    const c = card();
    const own = piece(c, 'Cat', 60, 80, 20, 24);
    const p = put({ ...c, layers: [own] }, 'flap', { pick: [own.id] });
    expect(order(p)).toEqual(['Cat', 'Door']);
    expect(p.layers[0]).toBe(own);
    expect(rides(read(p), own.id)).toBe(false);
    const d = boxOf(p, p.layers[1].id)!;
    const o = boxOf(p, own.id)!;
    expect(d.x0).toBeLessThan(o.x0);
    expect(d.x1).toBeGreaterThan(o.x1);
  });

  it('a picked piece can be the door itself, also turned, enlarged and mirrored', () => {
    const c = card();
    const own = piece(c, 'Cat', 60, 80, 20, 24);
    own.transform = { ...own.transform, scale: 1.4, flipX: true };
    const p = put({ ...c, layers: [own] }, 'flap', { pick: [own.id], own: true });
    const m = read(p).mechs[0];
    expect(p.layers).toHaveLength(1);
    expect(m.len + 20 * 0.14).toBeCloseTo(20, 1); // (its own mm: the frame carries the scale)
    // it hangs from the edge that is on the left on the card
    expect(apply(m.frame, [m.len, 0])[0]).toBeGreaterThan(apply(m.frame, [0, 0])[0]);
  });

  it('whatever lies on the door rides along, whatever lies beside it does not', () => {
    const p = put(card(), 'flap', { at: [600, 700] });
    const k = p.canvas.dpi / 25.4;
    const on = piece(p, 'On', 600 / k, 700 / k, 8, 8);
    const onTop = piece(p, 'On top', 600 / k, 700 / k, 4, 4);
    const beside = piece(p, 'Beside', 600 / k + 50, 700 / k, 8, 8);
    const r = read({ ...p, layers: [...p.layers, on, onTop, beside] });
    expect([on, onTop, beside].map((l) => rides(r, l.id))).toEqual([true, true, false]);
  });

  it('a window and a secret under a door belong to the card, never to the door or on top of it', () => {
    const p = put(card(), 'flap', { at: [600, 700] });
    const b = boxOf(p, named(p, 'Door').id)!;
    const k = p.canvas.dpi / 25.4;
    const at = (name: string) => piece(p, name, (b.x0 + b.x1) / 2 / k, (b.y0 + b.y1) / 2 / k, 8, 8);
    const hole = { ...at('hole'), window: { v: 1, tissue: null } } as Layer, secret = { ...at('secret'), behind: true } as Layer;
    const q = { ...p, layers: [...p.layers, hole, secret] };
    const { base, runs } = layOut(q, geoFor(q), read(q));
    expect(base).toEqual(expect.arrayContaining([hole.id, secret.id]));
    expect(runs.flatMap((r) => r.ids)).not.toContain(hole.id);
    expect(runs.flatMap((r) => r.ids)).not.toContain(secret.id);
  });

  it('a piece can be told what it is stuck to', () => {
    const p = put(card(), 'flap', { at: [600, 700] });
    const id = p.layers[0].moves!.id;
    const k = p.canvas.dpi / 25.4;
    const far = piece(p, 'Far', 20, 20, 8, 8);
    far.moves = { v: 1, id, kind: 'flap', part: 'door', on: true };
    const near = piece(p, 'Near', 600 / k, 700 / k, 8, 8);
    near.moves = { v: 1, id, kind: 'flap', part: 'still', on: true };
    const r = read({ ...p, layers: [...p.layers, far, near] });
    expect([rides(r, far.id), rides(r, near.id)]).toEqual([true, false]);
  });

  it('picked pieces become the figure, the body, or the pictures on the wheel', () => {
    const c = card();
    const own = piece(c, 'Cat', 70, 90, 24, 30);
    const base = { ...c, layers: [own] };
    const up = put(base, 'pullup', { pick: [own.id] });
    expect(order(up)).toEqual(['Pull-up strip', 'Cat', 'Pocket']);
    expect(rides(read(up), own.id)).toBe(true);
    const jack = put(base, 'jack', { pick: [own.id] });
    expect(named(jack, 'Cat').moves!.part).toBe('body');
    expect(read(jack).mechs[0].problems).toEqual([]);
    const two = piece(c, 'Dog', 40, 40, 30, 20);
    const three = piece(c, 'Cow', 40, 140, 30, 20);
    const wheel = put({ ...c, layers: [own, two, three] }, 'wheel', { pick: [own.id, two.id, three.id] });
    const m = read(wheel).mechs[0];
    expect(m.stops).toBe(3);
    expect(m.problems).toEqual([]);
  });

  it('says in plain words when there is no room, and changes nothing', () => {
    const c = card();
    const own = piece(c, 'Banner', 8, 90, 16, 16);
    const p = { ...c, layers: [own] };
    const made = makeMechanism(p, { kind: 'jack', pick: [own.id], boxOf: (id) => boxOf(p, id), color: () => '#fff', skill: 1, fixed: true });
    expect(made).toEqual({ ok: false, reason: expect.stringContaining('no room for arms and legs') });
  });
});

describe('what real paper cannot do', () => {
  const moved = (p: Project, dx: number, dy: number): Project => ({ ...p, layers: p.layers.map((l) => ({ ...l, transform: { ...l.transform, x: l.transform.x + dx, y: l.transform.y + dy } })) });
  const words = (p: Project) => read(p).mechs[0].problems.join(' ');

  it('a pocket that runs off the card, a door without card behind its hinge, a pin beside the card', () => {
    expect(words(moved(put(card(), 'pullup'), 900, 0))).toMatch(/pocket runs off the card/);
    expect(words(moved(put(card(), 'flap'), -900, 0))).toMatch(/hangs from the edge/);
    expect(words(moved(put(card(), 'wheel'), 900, 0))).toMatch(/pin has no card behind it/);
  });
  it('a piece that is its own door but hangs by a thread', () => {
    const c = card();
    const own = { ...(piece(c, 'Tree', 60, 80, 40, 40) as ShapeLayer), shape: 'polygon' as const };
    const k = c.canvas.dpi / 25.4;
    // (a wide foot with thin ends: 4 mm of paper where it folds at the side, 25 mm at the bottom)
    own.points = [[-20, 18], [-8, 13], [0, -20], [8, 13], [20, 18], [20, 20], [-20, 20]].map(([x, y]): Vec2 => [x * k, y * k]);
    const p = put({ ...c, layers: [own] }, 'flap', { pick: [own.id], own: true });
    expect(words(p)).toMatch(/“Tree” has hardly any paper where it folds/);
    p.layers[0].moves = { ...p.layers[0].moves!, side: 'bottom' };
    expect(words(p)).toBe('');
  });
  it('a piece stuck across the door', () => {
    const p = put(card(), 'flap', { at: [760, 700] });
    const k = p.canvas.dpi / 25.4;
    const bar = piece(p, 'Bar', 760 / k + 20, 700 / k - 8, 60, 5);
    expect(words({ ...p, layers: [...p.layers, bar] })).toMatch(/“Bar” is stuck across the door/);
  });
  it('a figure wider than its pocket, or too thick for it', () => {
    const p = put(card(), 'pullup');
    const k = p.canvas.dpi / 25.4;
    const wide = p.layers.map((l) => (l.name === 'Star' ? ({ ...l, width: 60 * k } as Layer) : l));
    expect(words({ ...p, layers: wide })).toMatch(/wider than the pocket/);
    const thick = p.layers.map((l) => (l.name === 'Star' ? { ...l, elevationMm: 3 } : l));
    expect(words({ ...p, layers: thick })).toMatch(/too thick to slide/);
  });
  it('an arm whose pin misses the body, and a jumping jack without a string', () => {
    const p = put(card(), 'jack');
    expect(words({ ...p, layers: p.layers.map((l) => (l.name === 'Left arm' ? { ...l, transform: { ...l.transform, x: l.transform.x - 300 } } : l)) })).toMatch(/pin of the left arm misses the body/);
    expect(words({ ...p, layers: p.layers.filter((l) => l.moves?.part !== 'string') })).toMatch(/string is gone/);
  });
  it('a wheel no finger can reach', () => {
    const p = put(card(), 'wheel');
    const cover = named(p, 'Cover with a window') as ShapeLayer;
    const low = Math.max(...cover.points!.map((q) => q[1]));
    const big = p.layers.map((l) => (l === cover ? { ...cover, points: cover.points!.map(([x, y]): Vec2 => [x, y === low ? y + 150 : y]) } : l));
    expect(words({ ...p, layers: big })).toMatch(/No finger can reach the wheel/);
  });
});

describe('following the hand', () => {
  const run = (m: Motion, s: number) => {
    for (let t = 0; t < s; t += 1 / 60) m.step(1 / 60);
  };
  const pull = (m: Motion) => {
    m.grab();
    const from = m.pos;
    for (let i = 1; i <= 30; i++) {
      m.drag(from + ((1 - from) * i) / 30);
      m.step(1 / 60);
    }
    run(m, 1);
  };

  it('Daycare jams halfway, and the second pull always takes it to the end', () => {
    for (const kind of ['flap', 'pullup', 'jack'] as const)
      for (let seed = 1; seed < 400; seed += 13) {
        const m = new Motion({ kind, skill: 0, seed });
        pull(m);
        expect(m.jammed).toBe(true);
        expect(m.pos).toBeGreaterThan(0.3);
        expect(m.pos).toBeLessThan(0.62);
        m.release();
        run(m, 1.5);
        pull(m);
        expect(m.pos, `${kind} ${seed}`).toBeGreaterThan(0.99);
      }
  });
  it('every other skill gets there with one pull or, at worst, two', () => {
    for (const skill of [0.25, 0.3, 0.5, 0.75, 1])
      for (const kind of ['flap', 'pullup', 'jack'] as const)
        for (const seed of [3, 99, 512]) {
          const m = new Motion({ kind, skill, seed });
          pull(m);
          if (skill >= 0.5) expect(m.pos, `${kind} ${skill}`).toBeGreaterThan(0.99);
          else {
            m.release();
            run(m, 1.5);
            pull(m);
            expect(m.pos).toBeGreaterThan(0.99);
          }
        }
  });
  it('a click takes it there too, with a second one where it stuck', () => {
    for (const skill of [0, 1]) {
      const m = new Motion({ kind: 'flap', skill, seed: 9 });
      m.tap();
      run(m, 2);
      if (skill === 0) {
        expect(m.jammed).toBe(true);
        m.tap();
        run(m, 2);
      }
      expect(m.pos).toBeGreaterThan(0.99);
      m.tap();
      run(m, 2);
      expect(m.pos).toBeLessThan(0.01);
    }
  });
  it('God-like comes to the hand without catching or swinging past', () => {
    const m = new Motion({ kind: 'pullup', skill: 1, seed: 1 });
    m.grab();
    let most = 0;
    for (let i = 1; i <= 60; i++) {
      m.drag(i / 120);
      m.step(1 / 60);
      expect(m.strain).toBe(0);
      most = Math.max(most, m.pos);
    }
    run(m, 0.5);
    expect(m.pos).toBeCloseTo(0.5, 2);
    expect(most).toBeLessThan(0.505);
  });
  it('let go: a figure stays up, a jack drops, a door falls to the nearer side', () => {
    const after = (kind: MechKind, at: number) => {
      const m = new Motion({ kind, skill: 1, seed: 1 });
      m.grab();
      m.drag(at);
      run(m, 1);
      m.release();
      run(m, 3);
      return m.pos;
    };
    expect(after('pullup', 0.6)).toBeCloseTo(0.6, 1);
    expect(after('jack', 1)).toBeCloseTo(0, 2);
    expect(after('flap', 0.8)).toBeCloseTo(1, 2);
    expect(after('flap', 0.2)).toBeCloseTo(0, 2);
  });
});

describe('arms and legs', () => {
  it('go outward, also when the whole figure is turned and mirrored', () => {
    const p = put(card(), 'jack');
    const mirror = (l: Layer): Layer => ({ ...l, transform: { ...l.transform, x: -l.transform.x, rotation: -l.transform.rotation, flipX: !l.transform.flipX } });
    for (const q of [p, { ...p, layers: p.layers.map(mirror) }]) {
      const m = read(q).mechs[0];
      const parts = [...m.parts].filter(([part]) => part !== 'string').map(([part, f]) => ({ mech: 0, part, m: f, box: [0, 0, 1, 1] as [number, number, number, number], pic: 0 }));
      const cv = () => ({ width: 1, height: 1 }) as OffscreenCanvas;
      const pl = new Player({ v: 1, w: 1, h: 1, skill: 1, light: [0, 0, 1], order: [], parts, mechs: [{ ...m, seed: 1 }] }, [], cv);
      pl.motions[0].grab();
      pl.motions[0].drag(1);
      for (let i = 0; i < 90; i++) pl.step(1 / 60);
      for (const { part, m: f } of parts) {
        const now = (pl as unknown as { sheet(i: number, part: string): { m: typeof f } }).sheet(0, part).m;
        const away = (g: typeof f) => Math.abs(apply(inv(m.frame), apply(g, [0, 25]))[0]);
        expect(away(now), part).toBeGreaterThan(away(f) + 5);
      }
    }
  });
});

describe('open to work on it, and put back', () => {
  const work = (p: Project, open: boolean): Project => {
    const r = read(p);
    return { ...p, ...openOrShut(p, geoFor(p), r, r.mechs[0], open) } as Project;
  };
  it('a door is off and comes back over what was put behind it', () => {
    const p = put(card(), 'flap', { at: [600, 700], skill: 0 });
    const k = p.canvas.dpi / 25.4;
    const off = work(p, true);
    expect(isOpen(off, p.layers[0].moves!.id)).toBe(true);
    expect(named(off, 'Door').visible).toBe(false);
    const inside = piece(off, 'Surprise', 600 / k, 700 / k, 12, 12);
    const back = work({ ...off, layers: [...off.layers, inside] }, false);
    expect(order(back).slice(0, 2)).toEqual(['Surprise', 'Door']);
    expect(named(back, 'Door').visible).toBe(true);
    expect(rides(read(back), inside.id)).toBe(false);
  });
  it('a figure held up takes what was glued on it back into the pocket', () => {
    const p = put(card(), 'pullup');
    const up = work(p, true);
    const star = boxOf(up, named(up, 'Star').id)!;
    const k = p.canvas.dpi / 25.4;
    const nose = piece(up, 'Nose', (star.x0 + star.x1) / 2 / k, (star.y0 + star.y1) / 2 / k, 3, 3);
    const back = work({ ...up, layers: [...up.layers, nose] }, false);
    expect(order(back)).toEqual(['Pull-up strip', 'Star', 'Nose', 'Pocket']);
    expect(named(back, 'Star').transform.y).toBeCloseTo(named(p, 'Star').transform.y, 6);
    expect(read(back).mechs[0].problems).toEqual([]);
  });
  it('holding it up tears nothing off the card, not even in For keeps', () => {
    const p = put(card(), 'pullup');
    for (const editMode of ['stuck', 'keeps'] as const) {
      const before = { ...p, editMode } as Project;
      const up = work(before, true);
      const next = withPeels(before, up);
      expect(next.peels).toBeUndefined();
      expect(named(next, 'Star').transform.y).toBeLessThan(named(p, 'Star').transform.y);
    }
  });
  it('for giving away everything is put back; a card with nothing open is the very same card', () => {
    const p = put(card(), 'wheel');
    expect(allShut(p, geoFor(p))).toBe(p);
    const open = work(p, true);
    expect(named(open, 'Cover with a window').visible).toBe(false);
    const shut = allShut(open, geoFor(open));
    expect(shut.layers.every((l) => l.visible && !l.moves?.off)).toBe(true);
  });
});

describe('saved and copied', () => {
  it.each(MECH_KINDS)('%s comes back from the file as it was', (kind) => {
    const p = put(card(), kind, { skill: 0 });
    const back = unpackProject(packProject(p, [])).project;
    expect(back.layers.map((l) => l.moves)).toEqual(p.layers.map((l) => (l.moves ? JSON.parse(JSON.stringify(l.moves)) : undefined)));
    expect(read(back).mechs[0].problems).toEqual([]);
  });
  it('a card without one has no trace of it in the file', () => {
    const c = card();
    const bytes = unpackProject(packProject({ ...c, layers: [piece(c, 'Cat', 50, 50, 10, 10)] }, [])).project;
    expect('moves' in bytes.layers[0]).toBe(false);
  });
  it('bad tags are dropped, never trusted', () => {
    const ok = { v: 1, id: 'm_1', kind: 'flap', part: 'door' };
    expect(normalizeMoveTag(ok)).toEqual(ok);
    for (const bad of [null, 5, 'x', {}, { ...ok, v: 2 }, { ...ok, id: '<b>' }, { ...ok, kind: 'rocket' }, { ...ok, part: 'pocket' }, { ...ok, part: '__proto__' }]) expect(normalizeMoveTag(bad)).toBeNull();
    expect(normalizeMoveTag({ ...ok, side: 'up', box: [0, 0, -1, 5], at: [NaN, 1], up: -3, off: 'yes' })).toEqual(ok);
    for (const kind of MECH_KINDS) for (const part of MECH_PARTS[kind]) expect(normalizeMoveTag({ v: 1, id: 'a', kind, part })).not.toBeNull();
  });
  it('a copy is a mechanism of its own; an arm copied alone is just an arm', () => {
    const p = put(card(), 'jack');
    const id = p.layers[0].moves!.id;
    const copies = p.layers.map((l) => ({ ...l, id: `${l.id}x` }) as Layer);
    ownMechanisms(copies);
    expect(new Set(copies.filter((l) => l.moves).map((l) => l.moves!.id)).size).toBe(1);
    expect(copies[0].moves!.id).not.toBe(id);
    expect(p.layers[0].moves!.id).toBe(id);
    expect(read({ ...p, layers: [...p.layers, ...copies] }).mechs).toHaveLength(2);
    const arm = [{ ...named(p, 'Left arm') } as Layer];
    ownMechanisms(arm);
    expect(arm[0].moves).toBeUndefined();
  });
  it('without its main part the rest is ordinary paper', () => {
    const p = put(card(), 'pullup');
    const r = read({ ...p, layers: p.layers.filter((l) => l.name !== 'Pocket') });
    expect(r.mechs).toEqual([]);
  });
});
