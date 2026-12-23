/**
 * The fixed test cards of the blown-glitter experiment (the same for today's blow and the new one):
 *   surfacesCard   every surface side by side, as strips on a white card
 *   patchCard      one surface over a whole small card (the retention table: no neighbours, one breath)
 *   lettersCard    paper letters, a raised foil star, a bead of dried hot glue, a button, a strip of tape, a line of wet glue
 * and `sprinkle`, which lays loose glitter over a whole card (thin, with heaps here and there, held where glue is wet).
 * Pure and DOM-free.
 */
import { addLattice, emptyDeposit, latticeKey, SIZE_PITCH_MM, COUNT_SHIFT, SLOT_HELD, type Deposit, type FlakeSize } from '../deposit/format';
import { luck, patchNoise } from '../sim/patch';
import { rnd } from '../sim/rng';
import { layBead, layRect, layRings, makeCard, rimRect, type Card2 } from './card';
import { sinCosTurn } from './det';
import { SURF } from './surfaces';

export const STRIPS: readonly { surf: string; thick: number }[] = [
  { surf: 'copy', thick: 0.1 },
  { surf: 'card', thick: 0 },
  { surf: 'watercolor', thick: 0.4 },
  { surf: 'glossy', thick: 0.25 },
  { surf: 'foil', thick: 0.1 },
  { surf: 'tape', thick: 0.05 },
  { surf: 'sticker', thick: 0.12 },
  { surf: 'dryglue', thick: 0.5 },
  { surf: 'wetglue', thick: 0 },
];
export const STRIP_W = 20;

function zigzag(x0: number, x1: number, y0: number, y1: number, n: number): [number, number][] {
  const pts: [number, number][] = [];
  for (let k = 0; k <= n; k++) pts.push([k % 2 ? x1 : x0, y0 + ((y1 - y0) * k) / n]);
  return pts;
}

/** 180 x 64 mm: nine strips of 20 mm; each piece is 16 mm wide with bare white card between. */
export function surfacesCard(): Card2 {
  const c = makeCard(STRIPS.length * STRIP_W, 64, SURF.card);
  STRIPS.forEach((s, k) => {
    const x0 = k * STRIP_W + 2;
    const x1 = (k + 1) * STRIP_W - 2;
    if (s.surf === 'card') return;
    if (s.surf === 'dryglue') {
      // a spread of dried white glue: a low film with a thicker zigzag bead in it
      layRect(c, x0, 6, x1, 58, { thick: 0.08, surf: SURF.dryglue });
      layBead(c, zigzag(x0 + 2.5, x1 - 2.5, 9, 55, 6), 3.2, 0.5, { surf: SURF.dryglue });
    } else if (s.surf === 'wetglue') {
      layBead(c, zigzag(x0 + 2, x1 - 2, 9, 55, 6), 3, 0.12, { grab: 0.95 });
    } else {
      layRect(c, x0, 6, x1, 58, { thick: s.thick, surf: SURF[s.surf] });
      if (s.surf === 'tape') rimRect(c, x0, 6, x1, 58, 0.5, SURF.tapeedge);
    }
  });
  return c;
}

/** 56 x 60 mm of one surface (or wet glue as a zigzag on white card): one breath covers it. */
export function patchCard(surf: string): Card2 {
  if (surf === 'wetglue') {
    const c = makeCard(56, 60, SURF.card);
    layBead(c, zigzag(8, 48, 8, 52, 8), 3, 0.12, { grab: 0.95 });
    return c;
  }
  if (surf === 'dryglue') {
    const c = makeCard(56, 60, SURF.dryglue);
    layBead(c, zigzag(8, 48, 8, 52, 8), 3.2, 0.5, { surf: SURF.dryglue });
    return c;
  }
  return makeCard(56, 60, SURF[surf]);
}

function star(cx: number, cy: number, r: number): [number, number][] {
  const pts: [number, number][] = [];
  for (let k = 0; k < 10; k++) {
    const [s, co] = sinCosTurn(k / 10);
    const rr = k % 2 ? r * 0.42 : r;
    pts.push([cx + rr * s, cy - rr * co]);
  }
  return pts;
}
function disc(cx: number, cy: number, r: number, n = 40): [number, number][] {
  const pts: [number, number][] = [];
  for (let k = 0; k < n; k++) {
    const [s, co] = sinCosTurn(k / n);
    pts.push([cx + r * co, cy + r * s]);
  }
  return pts;
}

/** 110 x 80 mm white card: J O Y in 0.3 mm card, a foil star on a 1.5 mm foam pad, a hot-glue bead, a button, tape, wet glue. */
export function lettersCard(): Card2 {
  const c = makeCard(110, 80, SURF.card);
  const L = { thick: 0.3, surf: SURF.copy };
  // J
  layRect(c, 20, 14, 24.5, 34, L);
  const hook: [number, number][] = [];
  for (let k = 0; k <= 16; k++) {
    const [s, co] = sinCosTurn(k / 32);
    hook.push([17 + 7.5 * co, 34 + 7.5 * s]);
  }
  for (let k = 16; k >= 0; k--) {
    const [s, co] = sinCosTurn(k / 32);
    hook.push([17 + 3 * co, 34 + 3 * s]);
  }
  layRings(c, [hook], L);
  // O
  layRings(c, [disc(42, 27, 12), disc(42, 27, 7.2)], L);
  // Y
  layRings(c, [[[58, 14], [63, 14], [68, 24], [73, 14], [78, 14], [70.5, 29], [70.5, 40], [65.5, 40], [65.5, 29]]], L);
  // star on a foam pad, foil on top
  layRings(c, [star(92, 22, 11)], { thick: 1.5, surf: SURF.foil });
  // a wavy bead of dried hot glue (2 mm high)
  const bead: [number, number][] = [];
  for (let k = 0; k <= 24; k++) {
    const [s] = sinCosTurn(k / 12);
    bead.push([10 + k * 2.2, 52 + 3 * s]);
  }
  layBead(c, bead, 3.6, 2, { surf: SURF.dryglue });
  // a button (12 mm, 3 mm high), a strip of tape, a line of wet glue
  layRings(c, [disc(84, 54, 6)], { thick: 3, surf: SURF.sticker });
  layRect(c, 68, 64, 104, 74, { thick: 0.05, surf: SURF.tape });
  rimRect(c, 68, 64, 104, 74, 0.5, SURF.tapeedge);
  const glue: [number, number][] = [];
  for (let k = 0; k <= 20; k++) {
    const [s] = sinCosTurn(k / 10);
    glue.push([8 + k * 2.6, 69 + 2.5 * s]);
  }
  layBead(c, glue, 2.5, 0.12, { grab: 0.95 });
  return c;
}

/**
 * 127 x 178 mm white card, laid out like the program's demo card: a paper tree, a foil star, a moon, a bauble, a strip of
 * tape, a wavy line of wet glue and a row of paper letters under it. The card the blow is tuned on.
 */
export function demoCard(): Card2 {
  const c = makeCard(127, 178, SURF.card);
  const P = { thick: 0.3, surf: SURF.copy };
  layRings(c, [[[62, 62], [92, 132], [74, 132], [74, 146], [56, 146], [56, 132], [22, 132]]], P);
  layRings(c, [star(95, 38, 9)], { thick: 0.3, surf: SURF.foil });
  layRings(c, [disc(30, 30, 9)], P);
  layRings(c, [disc(93, 128, 14)], P);
  layRect(c, 76, 86, 108, 102, { thick: 0.05, surf: SURF.tape });
  rimRect(c, 76, 86, 108, 102, 0.5, SURF.tapeedge);
  const glue: [number, number][] = [];
  for (let k = 0; k <= 24; k++) {
    const [s] = sinCosTurn(k / 12);
    glue.push([20 + k * 3.6, 150 + 3 * s]);
  }
  layBead(c, glue, 5, 0.12, { grab: 0.95 });
  for (let k = 0; k < 9; k++) layRect(c, 14 + k * 11.5, 158, 22 + k * 11.5, 170, P);
  return c;
}

/**
 * Loose glitter over the whole card: `cover` of the slots hold a flake, with heaps (2-5 deep) in blotches, and where glue is
 * wet a flake is held (9 in 10 slots) with loose ones lying on top. The same hash decides every time.
 */
export function sprinkle(card: Card2, seed: number, opts: { size?: FlakeSize; ink?: string; cover?: number; heaps?: number } = {}): Deposit {
  const size = opts.size ?? 'fine';
  const d = emptyDeposit(card.wMm, card.hMm);
  const lat = addLattice(d, latticeKey(opts.ink ?? 'gold', size), opts.ink ?? 'gold', SIZE_PITCH_MM[size]);
  const cover = opts.cover ?? 0.3;
  const heaps = opts.heaps ?? 0.25;
  const p = lat.pitchMm;
  for (let j = 0; j < lat.h; j++) {
    for (let i = 0; i < lat.w; i++) {
      const x = (i + 0.5) * p;
      const y = (j + 0.5) * p;
      const k = j * lat.w + i;
      const fc = Math.min(card.fh - 1, Math.floor(y / card.cell)) * card.fw + Math.min(card.fw - 1, Math.floor(x / card.cell));
      const heap = luck(patchNoise(seed ^ 0x3311, x * 1.6, y * 1.6), 0.62, 0.9) * heaps;
      let v = 0;
      if (rnd(seed, k, 1, 0) < cover + heap * 3) v = 1 + (rnd(seed, k, 2, 0) < heap * 2.5 ? 1 + Math.floor(rnd(seed, k, 3, 0) * 3.99) : 0);
      let b = v << COUNT_SHIFT;
      if (card.grab[fc] && rnd(seed, k, 4, 0) < 0.9) b |= SLOT_HELD;
      lat.data[k] = b;
    }
  }
  return d;
}
