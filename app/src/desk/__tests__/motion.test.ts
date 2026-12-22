import { describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import type { Project } from '../../model/types';
import { cleanDesk, tidyDesk } from '../log';
import { recordDesk } from '../record';
import { deskScene, placedRings } from '../scene';
import type { DeskScene } from '../types';
import { between, crossesCard, MOTION_MS, motionKind, REDUCED_MS } from '../ui/motion';

function worked(n = 14): Project {
  let p = createProject();
  p = { ...p, pieceDefaults: { ...p.pieceDefaults, skill: 0.2 } } as Project;
  for (let i = 0; i < n; i++) p = recordDesk(p, { ...p, layers: [...p.layers, createShapeLayer(p, i % 2 ? 'star' : 'heart')] }).project;
  return recordDesk(p, { ...p, layers: p.layers.slice(3) }).project;
}
const p = worked();
const from = deskScene(p);
const with_ = (desk: Project['desk']): DeskScene => deskScene({ ...p, desk });

describe('DOC-202 / DOC-194 motion', () => {
  it('is short: tidy and faders within 600 ms, clean within 650 ms, 150 ms with reduced motion', () => {
    expect(MOTION_MS.tidy).toBeLessThanOrEqual(600);
    expect(MOTION_MS.fader).toBeLessThanOrEqual(600);
    expect(MOTION_MS.clean).toBeLessThanOrEqual(650);
    expect(REDUCED_MS).toBe(150);
  });
  it('knows what happened from the two desks', () => {
    const d = p.desk!;
    expect(motionKind(d, tidyDesk(d))).toBe('tidy');
    expect(motionKind(d, cleanDesk(d))).toBe('clean');
    expect(motionKind(d, d)).toBe('fader');
    expect(motionKind({ ...d, events: d.events.slice(0, -1) }, d)).toBe('land');
    expect(motionKind(undefined, d)).toBe('land');
    expect(motionKind(d, { ...d, events: d.events.slice(0, -2) })).toBe('snap');
  });
  it('starts at the old desk and ends at exactly the new one', () => {
    const to = with_(tidyDesk(p.desk));
    const start = between(from, to, 'tidy', 0);
    const at = new Map(start.scraps.filter((s) => (s.alpha ?? 1) > 0).map((s) => [s.key, s]));
    for (const s of from.scraps) expect([at.get(s.key)?.x, at.get(s.key)?.y]).toEqual([expect.closeTo(s.x, 6), expect.closeTo(s.y, 6)]);
    expect(between(from, to, 'tidy', 1)).toBe(to);
    expect(between(from, to, 'snap', 0)).toBe(to);
  });
  it('no scrap flies over the card on its way: tidying, a fader, cleaning (DOC-192)', () => {
    const more = { ...p, pieceDefaults: { ...p.pieceDefaults, skill: 0.9 } } as Project;
    for (const [to, kind] of [[with_(tidyDesk(p.desk)), 'tidy'], [deskScene(more), 'fader'], [with_(undefined), 'clean']] as const)
      for (let i = 1; i < 20; i++)
        for (const s of between(from, to, kind, i / 20).scraps) {
          if (s.discs || (s.alpha ?? 1) < 0.01) continue;
          expect(s.x > 0 && s.x < from.card.w && s.y > 0 && s.y < from.card.h, `${kind} ${s.key}`).toBe(false);
        }
    expect(crossesCard({ x: -40, y: 80 }, { x: 200, y: 80 }, from)).toBe(true);
    expect(crossesCard({ x: 160, y: 10 }, { x: 170, y: 170 }, from)).toBe(false);
  });
  it('cleaning empties the desk; nothing is left at the end', () => {
    const to = with_(undefined);
    expect(between(from, to, 'clean', 0.3).scraps.length).toBe(from.scraps.length);
    expect(between(from, to, 'clean', 1).scraps).toHaveLength(0);
    expect(between(from, to, 'clean', 0.999).scraps.every((s) => s.alpha! < 0.05)).toBe(true);
  });
  it('with reduced motion nothing moves: the old desk fades into the new one', () => {
    const to = with_(tidyDesk(p.desk));
    const mid = between(from, to, 'tidy', 0.5, true);
    expect(mid.scraps).toHaveLength(from.scraps.length + to.scraps.length);
    mid.scraps.slice(0, from.scraps.length).forEach((s, i) => expect([s.x, s.y, s.rot, s.alpha]).toEqual([from.scraps[i].x, from.scraps[i].y, from.scraps[i].rot, 0.5]));
  });
  it('every place in a scene has an outline that can be drawn', () => {
    for (const s of from.scraps) if (!s.discs) expect(placedRings(s)[0].every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
  });
});
