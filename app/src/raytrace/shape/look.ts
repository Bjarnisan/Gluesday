/** How the edge of each sheet was made, in numbers for edges.ts: from the tool, the hand and the paper. */
import type { Sheet3D } from '../../three/scene3d';
import type { V3 } from '../scene';
import type { EdgeBreak, EdgeLook } from './edges';
import { messOf } from './mess';
import { LEAN_PRINTED, LEAN_RUN, tiltAt } from './rims';
import { isFelt } from '../../three/scene3d/feltRim';
import { fringeOf } from '../../three/scene3d/fringe';
import { bandAt, tearBand } from './tear';
import { mulberry32 } from '../../util/random';

/** The width of the pale band at a spot of the outline (mm), from the two lines of the piece, or of the card; none where the back skin came away. */
function tearLines(s: Sheet3D, cardMm?: readonly [number, number]): EdgeLook['tear'] {
  const p = s.piece, mm = s.material.mmPerTexel, own = s.tear;
  if (own && cardMm) return { gap: (u, v) => { const b = tearBand(own, u * cardMm[0], -v * cardMm[1]); return b.back > 0.5 ? 0 : b.gap; }, thick: s.material.thicknessMm };
  if (!p) return undefined;
  const gap = (u: number, v: number): number => {
    const x = Math.min(p.width - 1, Math.max(0, Math.floor(u * p.width))), y = Math.min(p.height - 1, Math.max(0, Math.floor(v * p.height))), k = 4 * (y * p.width + x);
    const b = bandAt(p.fields[k], p.fields[k + 1], p.fields[k + 2], mm);
    return b.back > 0.5 ? 0 : b.gap;
  };
  return { gap, thick: s.material.thicknessMm };
}

/**
 * Estimated by eye from references 14 (cardstock green-card, copy-paper three-sheet-edges), 03 (white-paper-on-black) and 01: a cut stands proud by a
 * few hundredths of a millimetre, copy paper less than card, and carries a loose fibre of 0.1-0.4 mm every millimetre or so; a tear
 * is a mat of them, some thirty a millimetre, most under 0.1 mm, hardly one as long as the paper's own fibres (reference 03 rainbow-dyed-through: seen whole, a paler band without hairs).
 */
export function edgeLookOf(s: Sheet3D, cardMm?: readonly [number, number], unbroken = false): EdgeLook {
  const m = s.material, t = m.thicknessMm, fuzz = m.paper.edgeFuzz, seed = m.seed ^ 0x2e6b;
  // the card came from a machine; a folded-over flap was cut with its piece
  const mess = s.kind === 'card' ? 0.4 : messOf(s.piece?.look.cut.skill ?? 0.5), some = 0.35 + 0.65 * mess;
  if (m.cut === 'torn') return tornLook(s, cardMm);
  // (felt: the same mat as its face, standing out soft and round; its fibres are matter/feltHairs.ts)
  if (isFelt(m.paper.id) && !m.tornBandMm) return { bulge: 0.15 * t, rough: 0.07 * t, burr: 0, hairs: 0, hairMm: 0, hairMax: 0, hairR: 0, band: 0, seed };
  const clean = m.cut === 'laser' || m.cut === 'clean' ? 0.35 : m.cut === 'knife' ? 0.55 : 1;
  // A thick sheet shows what the tool and the hand did to its side; the best hands leave a clean one
  // (unbroken: the side as it is where fire took the paper, which has no break: fromScene3d.ts)
  const thick = unbroken ? 0 : Math.min(1, Math.max(0, (t - 0.23) / 0.06)) * (COATED.has(m.paper.id) ? 0.3 : 1), rough = Math.max(0, mess - 0.1) / 0.9;
  const broke = thick > 0 && (m.cut === 'scissors' || m.cut === 'knife') && rough > 0 ? brokenSide(m.cut === 'knife', t, fuzz, rough * thick, SOFT.has(m.paper.id)) : undefined;
  const calm = 1 - thick * (1 - Math.min(1, 0.35 + 0.65 * rough));
  const cut: EdgeLook = {
    bulge: 0.05 * t, rough: (0.006 + 0.09 * t) * some * clean * calm, burr: Math.min(0.045, 0.012 + 0.11 * t) * some * clean * calm,
    // (a resin-coated print is cut through plastic: no fibre stands out of its side)
    hairs: m.paper.id === 'glossy-photo' ? 0 : 2.6 * fuzz * some * clean * calm, hairMm: 0.075, hairMax: 0.45, hairR: 0.006, band: 0, seed, broke,
  };
  // a torn half fetched back from the desk: cut by this tool, torn along one run (build/keptPiece.ts)
  if (s.kind === 'paper' && s.piece && m.tornBandMm > 0) cut.part = { look: tornLook(s), share: rippedShare(s) };
  // (a pale piece of a card with uneven rims, RND-227: its side leans. Not where the face is darker than the core, which would show as a white border)
  if (m.rims && m.rims !== 'stiff' && s.kind !== 'card' && Math.hypot(...m.coreColor.map((c, i) => c - m.faceColor[i])) < 0.2) cut.lean = { run: m.rims === 'pale' ? LEAN_RUN : LEAN_PRINTED, tilt: (x, y) => tiltAt(x, y, m.seed, mess) };
  return cut;
}

const COATED = new Set(['glossy-photo', 'matte-photo', 'magazine', 'wrapping', 'glitter', 'foil']);
/** Loosely made papers, which fray; a dense card breaks more evenly. */
const SOFT = new Set(['construction', 'handmade', 'greyboard', 'cardboard']);
/**
 * Scissors press the sheet down to about two fifths and then it breaks; a knife goes most of the way through and only drags fine scores.
 * ESTIMATES, by eye: no photo here shows the side of a cut card from close by (reference 08 construction-paper macro-cut-edge shows fibres
 * and little shreds that hang on; reference 02 cardboard and mat board only the edge from afar).
 */
function brokenSide(knife: boolean, t: number, fuzz: number, rough: number, soft: boolean): EdgeBreak {
  const r = Math.min(1.8, rough), much = Math.min(0.14, 0.03 + 0.13 * t) * r * (soft ? 1 : 0.5);
  return { at: knife ? 0.72 : 0.4, out: much * (knife ? 0.3 : 1), streak: (knife ? 0.012 : 0.006) * r, shoulder: knife ? 0.35 : 0.9, hairs: (knife ? 1.5 : 7) * Math.max(0.25, fuzz) * r * (soft ? 1 : 1 / 3), hairMm: knife ? 0.04 : soft ? 0.09 : 0.055, apartMm: 40 / Math.max(0.1, r * r), thick: t };
}

/**
 * The fibres that were pulled out and stand past the edge of a tear. MEASURED on three real tears of white paper on black (reference 03 tear-profile): 4 of 1800 pixels (some 0.15 mm, their scale is not known)
 * out there is 11, 3 and 1 % of the paper's light, so no two sheets are alike; within a sheet edges.ts makes furry and bare lengths. Coarse papers have more
 * and longer ones (`edgeFuzz`, `tearFiberMm`). The amounts per paper are by eye. Washi has its own (three/scene3d/fringe.ts).
 */
function furOf(fuzz: number, longMm: number, seed: number): EdgeLook['fur'] {
  const r = mulberry32(seed ^ 0x3b7), sheet = Math.min(3, Math.max(0.1, Math.exp(0.8 * Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.283185307 * r()))));
  return { perMm: 10 * Math.max(0.1, fuzz) * sheet, mm: 0.1 + 0.08 * Math.min(2.4, longMm), most: 0.5 + 0.5 * Math.min(2.4, longMm), r: 0.011 };
}

/** The edge a tear leaves. */
function tornLook(s: Sheet3D, cardMm?: readonly [number, number]): EdgeLook {
  const m = s.material, t = m.thicknessMm, fuzz = m.paper.edgeFuzz, seed = m.seed ^ 0x2e6b;
  // single fibres that lie flat; a dyed-through sheet has a finer, denser nap of its own colour (reference 03)
  const dyed = !!m.paper.dyedThrough;
  const long = m.paper.tearFiberMm;
  // (copy paper: a fringe of hairs as thick as a real fibre, 0.02 mm, most of a tenth or two and here and there a long one; reference 03
  // blue-paper-white-core-band and black-paper-jagged-tear)
  return { bulge: 0.004, rough: 0.02 + 0.05 * t, burr: 0, lie: 0.25, shreds: dyed ? 45 : 22, hairs: dyed ? 36 : 22 + 6 * fuzz, hairMm: dyed ? 0.06 + 0.045 * long : 0.12 + 0.04 * long, hairMax: dyed ? 0.4 * long : 0.4 + 0.3 * long, hairR: dyed ? 0.005 : 0.009, band: 0.6 * m.tornBandMm, tear: tearLines(s, cardMm), long: fringeOf(m.paper.id), fur: fringeOf(m.paper.id) ? undefined : furOf(fuzz, long, seed), seed };
}

/** How much of the outline at a uv is the ripped run, 0..1: its second line (field G, below 0) on a millimetre around the spot. */
function rippedShare(s: Sheet3D): (u: number, v: number) => number {
  const p = s.piece!, step = 0.5 / s.material.mmPerTexel;
  return (u, v) => {
    let n = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const x = Math.min(p.width - 1, Math.max(0, Math.floor(u * p.width + i * step))), y = Math.min(p.height - 1, Math.max(0, Math.floor(v * p.height + j * step)));
      if (p.fields[4 * (y * p.width + x) + 1] < -0.5) n++;
    }
    return n / 9;
  };
}

/**
 * The dye of fibres that lie in a felt, linear. Light goes from one to the next and takes the dye on each time: with the paper's own colour
 * the band came out a deeper hue than the sheet (yellow turned orange), which reference 03 rainbow-dyed-through does not show. Never lifted
 * by more than a third: a green with hardly any red in it went grey.
 */
export const feltColour = (c: readonly number[]): V3 => {
  const top = Math.max(c[0], c[1], c[2], 1e-4);
  return [0, 1, 2].map((i) => Math.min(1.35 * c[i], top * (c[i] / top) ** 0.55)) as V3;
};
