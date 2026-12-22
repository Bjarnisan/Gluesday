/**
 * Turn the picked pieces about the middle of their box (state/groupTurn.ts, the "Turn left 15" / "Turn right 15" buttons of the
 * group card): one undo step, every piece's own position turned about the centre and its own rotation grown by the angle,
 * locked pieces stay, a locked group is refused with the plain line, no centre means "Show the group to move it".
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: { getItem: (k: string) => (data.has(k) ? data.get(k)! : null), setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k), clear: () => data.clear(), key: () => null, length: 0 },
    configurable: true,
    writable: true,
  });
});

import { endCoalesce, useStore } from '../store';
import { mk, mkGlue, type MkOpts, type Spec } from '../../model/__tests__/groupsKit';
import { turnPicked } from '../groupTurn';
import { flipPicked, OP_MESSAGES } from '../groupOps';

const st = () => useStore.getState();
const layer = (id: string) => st().project.layers.find((l) => l.id === id)!;
const lastLabel = () => st().past[st().past.length - 1]?.label;
const RIGHT = (15 * Math.PI) / 180;

function open(spec: readonly Spec[], opts?: MkOpts) {
  st().setProject(mk(spec, opts), { savedName: 'Turn', resetHistory: true });
  endCoalesce();
  st().setUi({ status: 'Ready' });
}
const at = (x: number, y: number, rotation = 0) => ({ transform: { x, y, rotation, scale: 1, flipX: false } });
const snow = (opts: MkOpts = {}) =>
  open(['star', ['G', 'a', 'b'], 'moon'], { ...opts, groups: { G: { name: 'Snowman', ...opts.groups?.G } }, layers: { a: at(100, 0), b: at(300, 0, 0.5), ...opts.layers } });

beforeEach(() => {
  st().setUi({ status: 'Ready' });
});

describe('turnPicked', () => {
  it('turns every picked piece about the centre in one step, and says how far', () => {
    snow();
    st().select(['a', 'b']);
    const starBefore = layer('star').transform;
    const r = turnPicked(RIGHT, [200, 0]);
    expect(r).toMatchObject({ ok: true, changed: true, turned: ['a', 'b'] });
    expect(st().past).toHaveLength(1);
    expect(lastLabel()).toBe('Turn group “Snowman”');
    // a is 100 left of the centre: turned 15 degrees clockwise on the card (y down) about it
    expect(layer('a').transform.x).toBeCloseTo(200 - 100 * Math.cos(RIGHT), 9);
    expect(layer('a').transform.y).toBeCloseTo(-100 * Math.sin(RIGHT), 9);
    expect(layer('b').transform.x).toBeCloseTo(200 + 100 * Math.cos(RIGHT), 9);
    expect(layer('b').transform.y).toBeCloseTo(100 * Math.sin(RIGHT), 9);
    // each piece's own turn grows by the angle
    expect(layer('a').transform.rotation).toBeCloseTo(RIGHT, 9);
    expect(layer('b').transform.rotation).toBeCloseTo(0.5 + RIGHT, 9);
    // the distances inside the group are kept
    const dx = layer('b').transform.x - layer('a').transform.x;
    const dy = layer('b').transform.y - layer('a').transform.y;
    expect(Math.hypot(dx, dy)).toBeCloseTo(200, 9);
    // the loose pieces never moved
    expect(layer('star').transform).toEqual(starBefore);
    expect(st().ui.status).toBe('Turned “Snowman” 15° to the right');
  });

  // the box of turned pieces does not turn with them, so its centre has moved when the next turn is asked for
  it('left then right comes back although the box centre measured in between is another one; so does flip, turn, back, flip', () => {
    snow();
    st().select(['a', 'b']);
    const pose = () => ['a', 'b'].flatMap((id) => [layer(id).transform.x, layer(id).transform.y, layer(id).transform.rotation]);
    const was = pose();
    turnPicked(-RIGHT, [200, 0]);
    turnPicked(RIGHT, [203, 7]);
    pose().forEach((v, i) => expect(v).toBeCloseTo(was[i], 9));
    flipPicked(200);
    turnPicked(RIGHT, [200, 0]);
    turnPicked(-RIGHT, [197, -4]);
    flipPicked(204);
    pose().forEach((v, i) => expect(v).toBeCloseTo(was[i], 9));
  });

  it('left is a negative angle; left then right comes back to where it started; two undo steps', () => {
    snow();
    st().select(['a', 'b']);
    const before = layer('b').transform;
    turnPicked(-RIGHT, [200, 0]);
    expect(st().ui.status).toBe('Turned “Snowman” 15° to the left');
    expect(layer('b').transform.rotation).toBeCloseTo(0.5 - RIGHT, 9);
    turnPicked(RIGHT, [200, 0]);
    expect(layer('b').transform.x).toBeCloseTo(before.x, 9);
    expect(layer('b').transform.y).toBeCloseTo(before.y, 9);
    expect(layer('b').transform.rotation).toBeCloseTo(before.rotation, 9);
    expect(st().past).toHaveLength(2);
    st().undo();
    expect(layer('b').transform.rotation).toBeCloseTo(0.5 - RIGHT, 9);
    st().undo();
    expect(layer('b').transform).toEqual(before);
    st().redo();
    expect(layer('b').transform.rotation).toBeCloseTo(0.5 - RIGHT, 9);
  });

  it('a rotation is kept inside (-180, 180] degrees', () => {
    snow({ layers: { a: at(100, 0, 3.1) } });
    st().select(['a', 'b']);
    turnPicked(RIGHT, [200, 0]);
    expect(layer('a').transform.rotation).toBeLessThanOrEqual(Math.PI);
    expect(layer('a').transform.rotation).toBeGreaterThan(-Math.PI);
    expect(layer('a').transform.rotation).toBeCloseTo(3.1 + RIGHT - Math.PI * 2, 9);
  });

  it('several loose pieces: the label counts them', () => {
    snow();
    st().select(['star', 'moon']);
    turnPicked(RIGHT, [0, 0]);
    expect(lastLabel()).toBe('Turn 2 pieces');
    expect(st().ui.status).toBe('Turned 2 pieces 15° to the right');
  });

  it('locked pieces stay and the status line says so; the rest turn', () => {
    snow({ layers: { b: { ...at(300, 0, 0.5), locked: true } } });
    st().select(['a', 'b']);
    const r = turnPicked(RIGHT, [200, 0]);
    expect(r).toMatchObject({ ok: true, changed: true, turned: ['a'] });
    expect(layer('b').transform).toMatchObject({ x: 300, y: 0, rotation: 0.5 });
    expect(layer('a').transform.rotation).toBeCloseTo(RIGHT, 9);
    expect(st().ui.status).toBe('1 locked piece stayed');
  });

  it('a locked group: refused with the plain line, nothing changes', () => {
    snow({ groups: { G: { locked: true } } });
    st().select(['a', 'b']);
    const project = st().project;
    const r = turnPicked(RIGHT, [200, 0]);
    expect(r).toMatchObject({ ok: false, changed: false, message: '“Snowman” is locked — unlock it to move it', turned: [] });
    expect(st().ui.status).toBe('“Snowman” is locked — unlock it to move it');
    expect(st().project).toBe(project);
    expect(st().past).toHaveLength(0);
  });

  it('no centre (nothing of the group can be measured): "Show the group to move it"', () => {
    snow({ groups: { G: { visible: false } } });
    st().select(['a', 'b']);
    const project = st().project;
    const r = turnPicked(RIGHT, null);
    expect(r).toMatchObject({ ok: false, changed: false, message: OP_MESSAGES.showToMove });
    expect(st().ui.status).toBe('Show the group to move it');
    expect(st().project).toBe(project);
    expect(st().past).toHaveLength(0);
  });

  it('nothing picked: nothing happens and nothing is said', () => {
    snow();
    st().select([]);
    expect(turnPicked(RIGHT, [0, 0])).toMatchObject({ ok: true, changed: false, turned: [] });
    expect(st().past).toHaveLength(0);
    expect(st().ui.status).toBe('Ready');
  });

  describe('glue smears turn with the group (owner answer layers-glue-turn)', () => {
    type L = ReturnType<typeof layer>;
    /** Where a layer-local point lands on the card: T(x, y) R(rotation) S(scale) point, like Engine `layerMatrix`. */
    const world = (l: L, [px, py]: [number, number]): [number, number] => {
      const t = l.transform;
      const sx = (t.flipX ? -1 : 1) * t.scale * (t.aspect ?? 1);
      const sy = t.scale;
      const x = px * sx;
      const y = py * sy;
      return [t.x + x * Math.cos(t.rotation) - y * Math.sin(t.rotation), t.y + x * Math.sin(t.rotation) + y * Math.cos(t.rotation)];
    };
    const PT: [number, number] = [30, 25];
    const turnAbout = ([x, y]: [number, number], [cx, cy]: [number, number], a: number): [number, number] => [
      cx + (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a),
      cy + (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a),
    ];
    const withGlue = () =>
      open(['star', ['G', 'a', 'g'], 'moon'], {
        groups: { G: { name: 'Snowman' } },
        layers: { a: at(100, 0) },
        objects: { g: mkGlue('g', { transform: { x: 150, y: 40, rotation: 0, scale: 1, flipX: false } }) },
      });

    it('every point of the smear turns about the same centre as the pieces; the strokes themselves never change', () => {
      withGlue();
      st().select(['a', 'g']);
      const strokes = layer('g').kind === 'glue' ? (layer('g') as { strokes: unknown }).strokes : null;
      const before = world(layer('g'), PT);
      const r = turnPicked(RIGHT, [200, 0]);
      expect(r).toMatchObject({ ok: true, changed: true, turned: ['a', 'g'] });
      const after = world(layer('g'), PT);
      const want = turnAbout(before, [200, 0], RIGHT);
      expect(after[0]).toBeCloseTo(want[0], 9);
      expect(after[1]).toBeCloseTo(want[1], 9);
      expect(layer('g').transform.rotation).toBeCloseTo(RIGHT, 9);
      expect((layer('g') as { strokes: unknown }).strokes).toBe(strokes); // (same object: nothing was rewritten)
      expect(st().past).toHaveLength(1);
    });

    it('left then right comes back, and undo gives the very same project back', () => {
      withGlue();
      st().select(['a', 'g']);
      const start = st().project;
      const before = world(layer('g'), PT);
      turnPicked(-RIGHT, [200, 0]);
      turnPicked(RIGHT, [200, 0]);
      const after = world(layer('g'), PT);
      expect(after[0]).toBeCloseTo(before[0], 9);
      expect(after[1]).toBeCloseTo(before[1], 9);
      st().undo();
      st().undo();
      expect(st().project).toEqual(start);
    });

    it('a turn of 90 degrees and then a mirror keep the smear at the same place relative to its piece', () => {
      withGlue();
      st().select(['a', 'g']);
      const rel = (p: [number, number]) => {
        const a = layer('a').transform;
        const w = world(layer('g'), p);
        return Math.hypot(w[0] - a.x, w[1] - a.y);
      };
      const d0 = rel(PT);
      turnPicked(Math.PI / 2, [200, 0]);
      expect(rel(PT)).toBeCloseTo(d0, 9);
      // the mirror of the same pick keeps the distance too (glue mirrors by negating its stroke points: PT becomes [-30, 25])
      flipPicked(200);
      expect(rel([-PT[0], PT[1]])).toBeCloseTo(d0, 9);
    });

    it('a locked smear stays; a smear alone turns about its own place', () => {
      open(['a', 'g'], { layers: { a: at(100, 0) }, objects: { g: mkGlue('g', { locked: true, transform: { x: 150, y: 40, rotation: 0, scale: 1, flipX: false } }) } });
      st().select(['a', 'g']);
      turnPicked(RIGHT, [200, 0]);
      expect(layer('g').transform).toMatchObject({ x: 150, y: 40, rotation: 0 });
      expect(st().ui.status).toBe('1 locked piece stayed');
    });
  });

  it('hidden pieces of the group turn with it', () => {
    snow({ layers: { b: { ...at(300, 0, 0.5), visible: false } } });
    st().select(['a', 'b']);
    turnPicked(RIGHT, [200, 0]);
    expect(layer('b').transform.rotation).toBeCloseTo(0.5 + RIGHT, 9);
  });
});
