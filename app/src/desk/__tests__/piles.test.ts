/** Scraps lie in loose piles by source (desk/piles.ts). */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Project } from '../../model/types';
import { createProject, createShapeLayer, createTextLayer } from '../../model/factory';
import { docForWrite, normalizeProject } from '../../project/zip';
import { useStore } from '../../state/store';
import { pileFor, PILE_GAP_MM, sourceKey } from '../piles';
import { cardBounds, deskScene } from '../scene';
import { isClear } from '../place';
import type { CardBounds } from '../shapes';
import { seeded } from '../../project/__tests__/workedCard';
import { handFollows, setPileUp, startDesk, stopDesk } from '../session';
import { DESK_UNIT_MM, type DeskEvent, type PileSpot } from '../types';

const st = () => useStore.getState();
const events = () => st().project.desk!.events;
const COLOURS = ['#c03030', '#2a7a3a', '#2850a0'];
/** The pieces go round the card, three colours in turn. */
function add(i: number, colour = COLOURS[i % 3]): string {
  const l = createShapeLayer(st().project, 'star', colour);
  l.transform.x = 150 + ((i * 370) % 1100);
  l.transform.y = 200 + ((i * 530) % 1700);
  st().addLayer(l);
  handFollows(st().selection);
  return l.id;
}
const spots = (): PileSpot[] => [...new Map(events().flatMap((e) => (e.pile ? [[e.pile.k, e.pile] as const] : []))).values()];
const apart = (a: PileSpot, b: PileSpot) => (Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r) * DESK_UNIT_MM;
const card = (skill: number): Project => ({ ...createProject(), pieceDefaults: { ...createProject().pieceDefaults, skill } }) as Project;

beforeEach(() => {
  stopDesk();
  setPileUp(true);
  st().setProject(card(0.75));
  startDesk({ picked: () => st().selection });
});
afterEach(() => stopDesk());

/** The search as it was written first: every spot of the desk looked at to the end. */
function everySpot(events: readonly DeskEvent[], near: readonly [number, number], radius: number, c: CardBounds): [number, number] {
  const others = [...new Map(events.flatMap((e) => (e.pile ? [[e.pile.k, e.pile] as const] : []))).values()].map((p) => ({ x: p.x * DESK_UNIT_MM, y: p.y * DESK_UNIT_MM, r: p.r * DESK_UNIT_MM }));
  const { w, h } = c, body = radius * 0.6;
  let free: [number, number] | null = null, freeCost = Infinity, full: [number, number] = [w + c.clearMm + body, near[1]], fullRoom = -Infinity, fullCost = Infinity;
  for (let x = -0.9 * w; x <= 1.9 * w; x += 6)
    for (let y = -0.3 * h; y <= 1.3 * h; y += 6) {
      if (!isClear(x, y, body, body, c)) continue;
      const cost = Math.hypot(x - near[0], y - near[1]) + (y < 0 || y > h ? radius : 0) + (x < 0 ? 10 : 0), room = Math.min(...others.map((p) => Math.hypot(x - p.x, y - p.y) - p.r - radius), Infinity);
      if (room >= PILE_GAP_MM) {
        if (cost < freeCost) (free = [x, y]), (freeCost = cost);
      } else if (room > fullRoom + 1 || (room > fullRoom - 1 && cost < fullCost)) (full = [x, y]), (fullRoom = Math.max(room, fullRoom)), (fullCost = cost);
    }
  return free ?? full;
}

describe('piles by source', () => {
  it('a new pile lies where it did when every spot was looked at to the end, on an empty desk and a full one', () => {
    const rnd = seeded(3), c = cardBounds(card(0.5));
    for (let n = 0; n < 12; n++) {
      const list: DeskEvent[] = [];
      for (let i = 0; i < 4 * n; i++) list.push({ id: `s${i}`, sd: i, k: 'tape', of: `t${i}`, what: 'wad', tape: 'clear', c: '#fff', w: 1, l: 1, pile: { k: `p${i}`, x: Math.round(((rnd() * 2.8 - 0.9) * c.w) / DESK_UNIT_MM), y: Math.round(((rnd() * 1.6 - 0.3) * c.h) / DESK_UNIT_MM), r: Math.round((16 + 30 * rnd()) / DESK_UNIT_MM) } } as DeskEvent);
      for (let k = 0; k < 4; k++) {
        const near: [number, number] = [rnd() * c.w, rnd() * c.h], radius = 16 + 40 * rnd(), got = pileFor(list, 'new', near, radius, c, 7), want = everySpot(list, near, radius, c);
        // (it is laid up to 3 mm beside the spot, by a seed: the same seed, so the same way off)
        const off = pileFor([], 'new', near, radius, c, 7), bare = everySpot([], near, radius, c);
        expect(Math.abs((got.x - off.x) * DESK_UNIT_MM - (want[0] - bare[0]))).toBeLessThanOrEqual(1.01 * DESK_UNIT_MM);
        expect(Math.abs((got.y - off.y) * DESK_UNIT_MM - (want[1] - bare[1]))).toBeLessThanOrEqual(1.01 * DESK_UNIT_MM);
      }
    }
  });

  it('one pile per paper colour, with clear desk between them and the card left free', () => {
    for (let i = 0; i < 9; i++) add(i);
    expect(spots().map((p) => p.k)).toEqual(COLOURS.map((c) => `cardstock:${c}`));
    for (let i = 0; i < 9; i++) expect(events()[i].pile).toEqual(events()[i % 3].pile);
    for (const [i, a] of spots().entries()) for (const b of spots().slice(i + 1)) expect(apart(a, b)).toBeGreaterThan(PILE_GAP_MM - 7);
    const scene = deskScene(st().project);
    for (const s of scene.scraps) {
      const p = s.pile!;
      const nearest = spots().map((q) => Math.hypot(s.x - q.x * DESK_UNIT_MM, s.y - q.y * DESK_UNIT_MM));
      // (every scrap is by its own pile: none sits on the card)
      expect(s.x < 0 || s.x > scene.card.w || s.y < 0 || s.y > scene.card.h).toBe(true);
      expect(Math.min(...nearest)).toBeLessThanOrEqual(Math.hypot(s.x - p.x, s.y - p.y) + 1e-6);
    }
  });
  it('the letters of a word go together, and a peeled or deleted piece lies by its own offcuts', () => {
    const a = add(0);
    const word = createTextLayer(st().project, 'Noel');
    st().addLayer(word);
    handFollows([]);
    expect(events().at(-1)!.pile!.k).toBe(sourceKey(word, 'cardstock'));
    st().removeLayers([a, word.id]);
    for (const e of events()) expect(e.pile).toEqual(events().find((f) => 'of' in f && 'of' in e && f.of === e.of)!.pile);
    expect(spots()).toHaveLength(2);
  });
  it('a piece recoloured while still in the hand joins that colour', () => {
    add(0);
    add(1);
    const c = add(2);
    st().select([c]);
    st().updateLayer(c, (l) => { if (l.kind === 'shape') l.fill = { kind: 'color', color: COLOURS[0] }; });
    expect(events()[2].pile).toEqual(events()[0].pile);
  });
  it('more scraps move nothing, not even taking pieces away', () => {
    const ids = [0, 1, 2].map((i) => add(i));
    const seen = () => new Map(deskScene(st().project).scraps.map((s) => [s.key, [s.x, s.y, s.rot]]));
    const before = seen();
    for (let i = 3; i < 20; i++) add(i, i % 4 === 0 ? '#e0a020' : undefined);
    st().removeLayers([ids[1]]);
    const after = seen();
    for (const [k, v] of before) expect(after.get(k)).toEqual(v);
  });
  it('the same desk after undo and redo, and after saving and opening', () => {
    for (let i = 0; i < 8; i++) add(i);
    const now = deskScene(st().project);
    st().undo();
    st().redo();
    expect(deskScene(st().project)).toEqual(now);
    expect(deskScene(normalizeProject(JSON.parse(JSON.stringify(docForWrite(st().project)))))).toEqual(now);
  });
  it('a full desk: new piles overlap instead of covering the card', () => {
    const c = cardBounds(st().project);
    const log: DeskEvent[] = [];
    for (let i = 0; i < 30; i++) {
      const pile = pileFor(log, `k${i}`, [c.w / 2, c.h / 2], 40, c, i);
      log.push({ id: `s${i + 1}`, sd: i, k: 'cut', of: `p${i}`, pile });
      const x = pile.x * DESK_UNIT_MM, y = pile.y * DESK_UNIT_MM;
      expect(x < 0 || x > c.w || y < 0 || y > c.h).toBe(true);
    }
    expect(new Set(log.map((e) => `${e.pile!.x},${e.pile!.y}`)).size).toBeGreaterThan(8);
  });
  it('a sure hand keeps tighter piles than a messy one', () => {
    const spread = (skill: number) => {
      st().setProject(card(skill));
      for (let i = 0; i < 9; i++) add(i);
      const s = deskScene(st().project).scraps.filter((x) => x.kind === 'snip' || x.kind === 'sheet');
      return s.reduce((a, x) => a + Math.hypot(x.x - x.pile!.x, x.y - x.pile!.y), 0) / s.length;
    };
    expect(spread(0)).toBeGreaterThan(spread(0.75) * 2);
  });
});
