/**
 * How a hand sets cut-out letters in a line (docs/SKILL_MODEL.md 'place.lettering'): each letter a little turned and off the
 * line, uneven gaps, a line that climbs or sags, and at the child levels the last letters squeezed in where the room ran out.
 * Used by layoutText for lettering that follows skill (TextLayer.jitter absent); lettering with a Wonkiness of its own is laid
 * out by that number alone. Pure: every draw is seeded by the letter, so changing one letter leaves the others where they were.
 *
 * Everything stays inside letteringLimitsAt(skill): from Weekend crafter up the words can always be read, no two letters
 * overlap, and at God-like every letter stands exactly where it was meant.
 */
import { letteringLimitsAt, letteringPlacement, SLIP_SD_LIMIT } from '../model/skillTasks';
import { hashSeed, Rng } from '../util/random';
import type { GlyphBox } from './common';

/** What Wonkiness 1 turns (degrees), shifts (share of the letter height) and resizes a letter by at most (fonts/layout.ts). */
export const WONK = { rotDeg: 12, baseline: 0.07, x: 0.03, size: 0.08 } as const;
/** Spread (SD) of an even draw between -1 and 1. */
const EVEN_SD = 1 / Math.sqrt(3);

/** The Wonkiness 0..1 whose letters are as crooked as this hand sets them (what the slider shows while it follows skill). */
export const handWonkiness = (skill: number): number => Math.min(1, letteringPlacement(skill).rotSdDeg / (WONK.rotDeg * EVEN_SD));

type FontJitter = { rot?: number; baseline?: number; size?: number; min?: number };

/** One letter of a line, in cap heights. `x` is moved by setGaps. */
interface LineItem {
  kind: 'glyph' | 'space';
  ch: string;
  occurrence: number;
  box?: GlyphBox;
  x: number;
}

export interface HandSetting {
  /** Turn (radians), height off the line and size of one letter. */
  letter(ch: string, occurrence: number): { rot: number; dy: number; size: number };
  /** Moves the letters of a placed line to uneven gaps; returns its new width. */
  setGaps(line: LineItem[], lineIndex: number, width: number): number;
  /** How far the letter at `u` (-0.5 left end .. 0.5 right end) of a line of `letters` letters is below the straight line. */
  drift(lineIndex: number, letters: number, u: number): number;
}

/** Ink distance between two neighbours when `b` starts at a's advance (their closest height, or their boxes). */
function inkGap(a: GlyphBox, b: GlyphBox): number {
  const pa = a.profile;
  const pb = b.profile;
  let gap = Infinity;
  if (pa && pb)
    for (let i = 0; i < pa.R.length; i++)
      for (let j = Math.max(0, i - 1); j <= Math.min(pb.L.length - 1, i + 1); j++) if (Number.isFinite(pa.R[i]) && Number.isFinite(pb.L[j])) gap = Math.min(gap, a.advance - pa.R[i]! + pb.L[j]!);
  return Number.isFinite(gap) ? gap : a.advance - a.ink.x1 + b.ink.x0;
}

const clampTo = (v: number, max: number): number => Math.max(-max, Math.min(max, v));

/**
 * The hand of `skill` (a ladder value). `lineSign`: +1 = this maker's lines climb to the right (model/skillTasks makerTraits).
 * `font`: a font that is crooked by design keeps that at every level (min); a font that sits on chips or strips turns less.
 */
export function handSetting(skill: number, seed: number, lineSign: number, font: FontJitter = {}): HandSetting {
  const p = letteringPlacement(skill);
  const limits = letteringLimitsAt(skill);
  const min = font.min ?? 0;
  const draw = (...key: (string | number)[]): Rng => new Rng(hashSeed(seed, 'hand', ...key));
  const gauss = (r: Rng): number => clampTo(r.gauss(), SLIP_SD_LIMIT);
  /** SD and limit of one kind of slip: the hand's, or the font's own character where that is more. */
  const slip = (sd: number, max: number, k: number, wonk: number, limit: number): [number, number] => [
    Math.max(sd * Math.min(1, k), min * k * wonk * EVEN_SD),
    Math.min(limit, Math.max(max * Math.min(1, k), min * k * wonk)),
  ];
  const [rotSd, rotMax] = slip(p.rotSdDeg, p.rotMaxDeg, font.rot ?? 1, WONK.rotDeg, limits.maxRotDeg);
  const [dySd, dyMax] = slip(p.baselineSdFrac, p.baselineMaxFrac, font.baseline ?? 1, WONK.baseline, limits.maxBaselineFrac);
  const size = Math.max(handWonkiness(skill) * Math.min(1, font.size ?? 1), min * (font.size ?? 1)) * WONK.size;
  const letter: HandSetting['letter'] = (ch, occurrence) => {
    const r = draw('letter', ch, occurrence);
    const rot = clampTo(gauss(r) * rotSd, rotMax);
    const dy = clampTo(gauss(r) * dySd, dyMax);
    return { rot: (rot * Math.PI) / 180, dy, size: 1 + (r.float() * 2 - 1) * size };
  };
  // from Kindergarten up a maker sees that a turned letter needs room: its corner does not land on the next one
  const sees = Math.min(1, Math.max(0, skill) / 0.25);
  const lean = (it: LineItem): number => 0.5 * sees * Math.abs(Math.sin(letter(it.ch, it.occurrence).rot));
  return {
    letter,
    setGaps(line, lineIndex, width) {
      if (!(p.gapCv > 0)) return width;
      const letters = line.filter((it) => it.kind === 'glyph').length;
      const r = draw('room', lineIndex);
      const ranOut = letters > 4 && r.float() < p.squeezeChance;
      const squeeze = p.squeezeFrac * (0.5 + 0.5 * r.float());
      let shift = 0;
      let k = 0;
      let prev: LineItem | null = null;
      for (const it of line) {
        if (it.kind === 'space') {
          prev = null;
          continue;
        }
        k++;
        if (prev) {
          // (prev.x is moved already, it.x not yet)
          const gap = inkGap(prev.box!, it.box!) + it.x + shift - prev.x - prev.box!.advance;
          if (gap > 0) {
            let scale = Math.max(p.gapMinScale, Math.min(p.gapMaxScale, 1 + p.gapCv * gauss(draw('gap', prev.ch, prev.occurrence, it.ch, it.occurrence))));
            if (ranOut && k > letters * 0.6) scale = Math.max(1 - p.squeezeFrac, scale * (1 - squeeze));
            shift += Math.max(gap * scale, Math.min(gap, lean(prev) + lean(it))) - gap;
          }
        }
        it.x += shift;
        prev = it;
      }
      return width + shift;
    },
    drift(lineIndex, letters, u) {
      const total = Math.min(p.lineDriftMaxFrac, p.lineDriftFrac * (letters / 10) * (0.6 + 0.8 * draw('drift', lineIndex).float()));
      return -lineSign * total * u;
    },
  };
}
