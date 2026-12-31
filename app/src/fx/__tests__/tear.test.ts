/** DOC-140, 172: how often a piece rips (owner, 22 Dec), how long it takes, and that the desk and the animation agree. */
import { describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import type { GlueTypeId, Layer, Project } from '../../model/types';
import { recordDesk } from '../../desk/record';
import { hashSeed } from '../../util/random';
import { chooseOutcome } from '../outcome';
import { planPiece } from '../plan';
import { ripsInHalf, SHARE_MAX, tearOdds, tearOf, type TearInput } from '../tear';
import { HALF_MAX_MS, PULL_MS, timelineFor, TOTAL_MAX_MS } from '../timing';
import type { Corner, Outcome, OutcomeInput, Pt } from '../types';
import { pieceFootprint, tornMark } from '../../model/peelMarks';
import { peelsOfEdit } from '../../state/peel';

/** The tears of a card go by its own number and its pieces': one card, always the same. (Of a new number each time, about one in a thousand has no tear among 60 pieces.) */
const card = (): Project => ({ ...createProject({ styleId: 'cutglue' }), id: 'p_tears', createdAt: 1_700_000_000_000, updatedAt: 1_700_000_000_000 });

const base: TearInput = { kind: 'paper', glued: true, glue: 'glue-stick', paper: 'printer', skill: 0.5 };
const odds = (o: Partial<TearInput> = {}) => tearOdds({ ...base, ...o });
const total = (o: Partial<TearInput> = {}) => odds(o).small + odds(o).half;

describe('how often', () => {
  it('a glued ordinary piece: 1 in 4 a small rip, 1 in 8 in half', () => {
    expect(odds()).toEqual({ small: 0.25, half: 0.125 });
  });
  it('never for loose pieces, removable or fresh glue, or God-like', () => {
    expect(total({ glued: false })).toBe(0);
    for (const glue of ['none', 'spray', 'rubber-cement', 'foam-pads', 'tape-corners'] as GlueTypeId[]) expect(total({ glue })).toBe(0);
    expect(total({ glue: 'pva', ageSeconds: 200 })).toBe(0); // sets in 600 s
    expect(total({ skill: 1 })).toBe(0);
    expect(total({ skill: 1, paper: 'tissue' })).toBe(0);
    expect(total({ skill: 1, kind: 'tape' })).toBe(0);
  });
  it('more for strong glue, thin paper and a clumsier hand; less for card', () => {
    expect(total({ glue: 'hot-glue' })).toBeGreaterThan(total({ glue: 'pva' }));
    expect(total({ glue: 'pva' })).toBeGreaterThan(total());
    expect(total({ paper: 'newspaper' })).toBeGreaterThan(total());
    expect(total({ paper: 'cardstock' })).toBeLessThan(total());
    let was = Infinity;
    for (const skill of [0, 0.25, 0.5, 0.75, 1]) {
      expect(total({ skill })).toBeLessThan(was);
      was = total({ skill });
    }
    expect(total({ glue: 'hot-glue', paper: 'newspaper', skill: 0 })).toBeLessThanOrEqual(0.9 + 1e-9);
  });
  it('tape, stickers rarely and never in half; letters never in half', () => {
    for (const kind of ['tape', 'sticker'] as const) expect(odds({ kind })).toEqual({ small: 0.04, half: 0 });
    expect(odds({ kind: 'letter' }).half).toBe(0);
  });
});

const input: OutcomeInput = { kind: 'paper', mode: 'stuck', glued: true, glue: 'glue-stick', paper: 'printer', wMm: 60, hMm: 50, skill: 0.5, pace: 0, frustration: 0, seed: 1 };

describe('the desk decides the half', () => {
  const proj = card();
  const piece = (i: number): Layer => ({ ...createShapeLayer(proj, 'heart', '#c33'), id: `p${i}`, seed: i + 1 });

  it('the animation follows what the desk says', () => {
    for (let seed = 0; seed < 300; seed++) {
      const yes = chooseOutcome({ ...input, seed, thrown: 'ripped' });
      expect([yes.removal, yes.parts, yes.disposal]).toEqual(['rip', 2, 'aside']);
      const whole = chooseOutcome({ ...input, seed, thrown: 'aside' });
      expect([whole.parts, whole.disposal]).toEqual([1, 'aside']);
      expect(chooseOutcome({ ...input, seed, thrown: 'ball' }).disposal).toBe('crumple');
    }
  });
  it('a deleted piece lands as two halves exactly when ripsInHalf says so, the same every time', () => {
    let halves = 0, checked = 0;
    for (let i = 0; i < 400; i++) {
      const layer = piece(i);
      const prev: Project = { ...proj, layers: [layer] };
      const next: Project = { ...prev, layers: [], updatedAt: prev.updatedAt + 1 };
      const said = ripsInHalf(prev, layer, next.updatedAt);
      expect(ripsInHalf(prev, layer, next.updatedAt)).toBe(said);
      if (i >= 40) {
        if (said) halves++;
        checked++;
        continue;
      }
      const ev = recordDesk(prev, next).project.desk!.events.find((e) => e.k === 'discard');
      expect(ev?.k === 'discard' && ev.how === 'ripped').toBe(said);
    }
    expect(checked).toBe(360);
    expect(halves).toBeGreaterThan(0);
  });
});

describe('how long', () => {
  const out = (o: Partial<Outcome>): Outcome => ({ removal: 'peel', disposal: 'aside', seed: 5, corner: 0, scrap: 0, parts: 1, tempo: 0, ...o });
  const rect: Pt[][] = [[[40, 60], [100, 60], [100, 105], [40, 105]]];
  const plan = (o: Partial<Outcome>, maxMs?: number) => planPiece({ id: 'a', layerId: 'a', kind: 'paper', outcome: out(o), paper: 'printer', rings: rect, rotation: 0, grainAngle: 0.2, card: { wMm: 127, hMm: 178 }, maxMs });

  it('a small rip with its second pull within 1.05 s, a rip in half within 1.25 s', () => {
    for (let seed = 0; seed < 200; seed++) {
      for (const disposal of ['aside', 'crumple', 'flick', 'wad', 'fold'] as const) expect(timelineFor(out({ removal: 'rip', scrap: 0.1, disposal, seed }), 150, 'paper').totalMs).toBeLessThanOrEqual(TOTAL_MAX_MS + PULL_MS);
      const t = timelineFor(out({ removal: 'rip', parts: 2, seed: hashSeed('t', seed) }), 150, 'paper');
      expect(t.totalMs).toBeGreaterThan(900);
      expect(t.totalMs).toBeLessThanOrEqual(HALF_MAX_MS);
    }
  });
  it('several at once: a piece that starts later is played faster', () => {
    const p = plan({ disposal: 'crumple' }, 550);
    expect(p.time.totalMs).toBe(550);
    expect(p.time.removeMs).toBeLessThan(p.time.totalMs);
  });
  it('ends where the desk has put its scraps', () => {
    const lies = [{ at: [-30, 20] as Pt, turn: 0.4 }, { at: [-40, 50] as Pt, turn: -0.2 }];
    const p = planPiece({ id: 'a', layerId: 'a', kind: 'paper', outcome: out({ removal: 'rip', parts: 2 }), paper: 'printer', rings: rect, rotation: 0, grainAngle: 0.2, card: { wMm: 127, hMm: 178 }, lies });
    expect(p.parts.map((q) => q.rest)).toEqual(lies);
  });
  it('in half: two parts that lie near each other off the card', () => {
    for (let seed = 0; seed < 30; seed++) {
      const p = plan({ removal: 'rip', parts: 2, seed });
      expect(p.parts).toHaveLength(2);
      const [a, b] = p.parts;
      expect(Math.hypot(a.rest.at[0] - b.rest.at[0], a.rest.at[1] - b.rest.at[1])).toBeLessThan(a.radiusMm + b.radiusMm + 30);
      for (const q of p.parts) expect(q.rest.at[0] < 0 || q.rest.at[0] > 127 || q.rest.at[1] < 0 || q.rest.at[1] > 178).toBe(true);
    }
  });
  it('a small rip is small: under 15 % stays behind, and is pulled off after the rest', () => {
    const star: Pt[][] = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i): Pt => [70 + (i % 2 ? 14 : 34) * Math.sin((i * Math.PI) / 5), 80 - (i % 2 ? 14 : 34) * Math.cos((i * Math.PI) / 5)])];
    for (const rings of [rect, star])
      for (let seed = 0; seed < 40; seed++) {
        const p = planPiece({ id: 'a', layerId: 'a', kind: 'paper', outcome: out({ removal: 'rip', scrap: SHARE_MAX, seed, corner: (seed % 4) as Corner }), paper: 'printer', rings, rotation: 0, grainAngle: 0.2, card: { wMm: 127, hMm: 178 } });
        const share = areaOf(p.scrap!.outline) / areaOf(rings);
        expect(share).toBeGreaterThan(0);
        expect(share).toBeLessThan(0.15);
        expect(p.time.pullMs).toBeGreaterThan(0);
      }
  });
});

const areaOf = (rings: Pt[][]): number =>
  Math.abs(rings.reduce((s, r) => s + r.reduce((a, [x, y], i) => a + x * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * y, 0) / 2, 0));

describe('the torn patch on the card', () => {
  const proj = card();
  const piece = (i: number): Layer => ({ ...createShapeLayer(proj, 'heart', '#c33'), id: `p${i}`, seed: i + 1 });

  it('a delete that tears leaves one more fibre-tear mark, at full strength; a move does not', () => {
    let torn = 0;
    for (let i = 0; i < 60; i++) {
      const layer = piece(i);
      const prev: Project = { ...proj, layers: [layer] };
      const gone: Project = { ...prev, layers: [] };
      const t = tearOf(prev, layer, gone.updatedAt);
      const patch = peelsOfEdit(prev, gone, false).filter((m) => m.kind === 'fibre-tear' && m.strength === 1);
      expect(patch.length).toBe(t ? 1 : 0);
      if (t) torn++;
      const moved: Project = { ...prev, layers: [{ ...layer, transform: { ...layer.transform, x: layer.transform.x + 200 } }] };
      expect(peelsOfEdit(prev, moved, false).filter((m) => m.strength === 1)).toHaveLength(0);
    }
    expect(torn).toBeGreaterThan(0);
  });
  it('that holds for other cards too, and each of them has a tear among so many pieces', () => {
    for (let c = 0; c < 40; c++) {
      const prev = { ...proj, id: `p_tears_${c}` };
      let torn = 0;
      for (let i = 0; i < 60; i++) {
        const layer = piece(i), t = tearOf({ ...prev, layers: [layer] }, layer, prev.updatedAt);
        expect(peelsOfEdit({ ...prev, layers: [layer] }, { ...prev, layers: [] }, false).filter((m) => m.kind === 'fibre-tear' && m.strength === 1).length).toBe(t ? 1 : 0);
        if (t) torn++;
      }
      expect(torn, `card ${c}`).toBeGreaterThan(0);
    }
  });
  it('a small rip marks the corner opposite the one pulled; half marks a strip across', () => {
    const f = pieceFootprint(piece(1), proj.canvas.dpi)!;
    const a = { layerId: 'x', glue: 'pva' as const, skill: 0.5, paper: { edgeFuzz: 1, stiffness: 0.4 }, footprint: { ...f, rotation: 0, outline: undefined }, seed: 1 };
    const small = tornMark(a, { kind: 'small', corner: 0, share: 0.08 });
    expect(small.x).toBeGreaterThan(f.x);
    expect(small.y).toBeGreaterThan(f.y);
    expect(small.w * small.h).toBeLessThan(0.15 * f.w * f.h);
    const half = tornMark(a, { kind: 'half', corner: 0, share: 0 });
    expect(Math.min(half.w, half.h)).toBeLessThan(0.3 * Math.min(f.w, f.h));
  });
});
