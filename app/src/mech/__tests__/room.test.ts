/** A new mechanism lands whole on the card, with the room its parts swing through: measured with the player itself, picture by picture. */
import { describe, expect, it } from 'vitest';
import { createProject } from '../../model/factory';
import type { MechKind, Project, Vec2 } from '../../model/types';
import { apply, inv, mul, scaling, type Mat } from '../frames';
import { makeMechanism } from '../make';
import { Player, type PlayerConfig } from '../player';
import { MECH_KINDS } from '../tag';
import { boxOf, geoFor, piece, put, read } from './helpers';

const sized = (w: number, h: number): Project => ({ ...createProject({ sizeMm: { w, h } }), layers: [], groups: undefined }) as Project;

/** Every place it touches from rest to the end and back, mm: [x0, y0, x1, y1]. */
function touched(p: Project, skill: number): number[] {
  const r = read(p);
  const m = r.mechs[0];
  const k = p.canvas.dpi / 25.4;
  const geo = geoFor(p);
  const mm = (f: Mat): Mat => mul(scaling(1 / k), f);
  const parts = [...m.parts].map(([part, f]) => ({ mech: 0, part, m: mm(f), box: [0, 0, 1, 1] as [number, number, number, number], pic: 0 }));
  const config = { v: 1, w: p.canvas.widthPx / k, h: p.canvas.heightPx / k, skill, light: [0, 0, 1], order: [], parts, mechs: [{ ...m, frame: mm(m.frame), wid: m.wid }] } as unknown as PlayerConfig;
  const pl = new Player(config, [], () => ({ width: 1, height: 1 }) as OffscreenCanvas);
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  const add = ([x, y]: Vec2) => {
    b[0] = Math.min(b[0], x);
    b[1] = Math.min(b[1], y);
    b[2] = Math.max(b[2], x);
    b[3] = Math.max(b[3], y);
  };
  const riding = new Map<string, Vec2[]>();
  for (const l of p.layers) {
    const pts = (geo.rings(l.id) ?? []).flat(2);
    pts.forEach((q) => add([q[0] / k, q[1] / k]));
    const part = r.carrier.get(l.id)?.part;
    const f = part && m.parts.get(part);
    if (f) riding.set(part, [...(riding.get(part) ?? []), ...pts.map((q) => apply(inv(f), q))]);
  }
  const look = () => {
    for (const [part, pts] of riding) {
      const s = (pl as unknown as { sheet(i: number, part: string): { m: Mat; axis: 'x' | 'y'; profile(u: number): { at: number } } }).sheet(0, part);
      for (const [x, y] of pts) add(apply(s.m, s.axis === 'x' ? [s.profile(x).at, y] : [x, s.profile(y).at]));
    }
  };
  // (at Daycare the second click takes it to the end)
  for (let click = 0; click < (m.kind === 'wheel' ? 8 : 4); click++) {
    pl.tap(0);
    for (let i = 0; i < 100; i++) {
      pl.step(1 / 60);
      look();
    }
  }
  return b;
}

const whole = (p: Project, skill: number, what: string) => {
  const k = p.canvas.dpi / 25.4;
  const [x0, y0, x1, y1] = touched(p, skill);
  expect(Math.min(x0, y0, p.canvas.widthPx / k - x1, p.canvas.heightPx / k - y1), what).toBeGreaterThanOrEqual(0);
};
const spots = (p: Project): Vec2[] => [0.01, 0.5, 0.99].flatMap((x) => [0.01, 0.5, 0.99].map((y): Vec2 => [x * p.canvas.widthPx, y * p.canvas.heightPx]));

describe('room on the card', () => {
  it.each(MECH_KINDS)('%s: whole on the card wherever it is asked for, at every skill', (kind) => {
    const c = sized(127, 178);
    for (const skill of [0, 0.5, 1]) for (const at of spots(c)) {
      const p = put(c, kind, { at, skill });
      whole(p, skill, `${kind} at ${at.map(Math.round)} skill ${skill}`);
      expect(read(p).mechs[0].problems).toEqual([]);
    }
  });

  it.each(MECH_KINDS)('%s: from the craft box, in the middle of a card of any shape', (kind) => {
    for (const [w, h] of [[105, 148], [148, 105], [210, 99], [60, 60], [50, 90], [297, 210]]) whole(put(sized(w, h), kind, { skill: 0.5 }), 0.5, `${kind} on ${w} x ${h}`);
  });

  it('is as large as ever where there is room, smaller only where there is not, and says so', () => {
    const make = (w: number, h: number, kind: MechKind) => {
      const p = sized(w, h);
      const m = makeMechanism(p, { kind, pick: [], boxOf: () => null, color: () => '#888888', skill: 1 });
      if (!m.ok) throw new Error(m.reason);
      return { scale: m.layers[0].transform.scale, note: m.note };
    };
    for (const kind of MECH_KINDS) expect(make(127, 178, kind)).toEqual({ scale: 1, note: undefined });
    const small = make(60, 60, 'jack');
    expect(small.scale).toBeLessThan(0.8);
    expect(small.note).toMatch(/smaller than usual, so that it fits/);
  });

  it('own pieces: moved over, or made smaller with the rest; never cut off', () => {
    const c = sized(127, 178);
    for (const [x, y, w, h] of [[14, 14, 24, 24], [115, 165, 20, 24], [63, 90, 100, 120], [63, 90, 200, 10]])
      for (const kind of ['pullup', 'jack', 'wheel'] as const) {
        if (kind === 'jack' && h < 14) continue; // (too thin for pins, and said so)
        const own = piece(c, 'Cat', x, y, w, h);
        const p = put({ ...c, layers: [own] }, kind, { pick: [own.id], skill: 0.5 });
        whole(p, 0.5, `${kind} of ${w} x ${h} at ${x}, ${y}`);
      }
  });

  it('a door stays over its picture and hangs where it can open over the card', () => {
    const c = sized(127, 178);
    for (const [x, y] of [[18, 90], [109, 90], [63, 24], [63, 150]]) for (const own of [false, true]) {
      const cat = piece(c, 'Cat', x, y, 24, 24);
      const p = put({ ...c, layers: [cat] }, 'flap', { pick: [cat.id], own, skill: 1 });
      expect(boxOf(p, cat.id)).toEqual(boxOf({ ...c, layers: [cat] }, cat.id));
      whole(p, 1, `door at ${x}, ${y}${own ? ', the piece itself' : ''}`);
    }
    // a picture wider than half the card: the open door cannot stay on it, and that is said
    const wide = piece(c, 'Banner', 63, 90, 90, 100);
    const made = makeMechanism({ ...c, layers: [wide] }, { kind: 'flap', pick: [wide.id], boxOf: (id) => boxOf({ ...c, layers: [wide] }, id), color: () => '#888888', skill: 1 });
    expect(made).toMatchObject({ ok: true, note: expect.stringContaining('past the edge') });
  });

  it('glued for keeps: the body stays exactly where it is, and the arms and legs fit the room', () => {
    const c = sized(127, 178);
    const cat = piece(c, 'Cat', 40, 80, 30, 40);
    const p = put({ ...c, layers: [cat] }, 'jack', { pick: [cat.id], fixed: true, skill: 1 });
    expect(p.layers.find((l) => l.id === cat.id)!.transform).toEqual(cat.transform);
    whole(p, 1, 'glued for keeps');
  });
});
