/**
 * The seeds in "Plant the card" and how each grows: where it lies in the paper, whether and when it germinates,
 * and its shape at time t. Pure, in mm with the card centred on 0, times in seconds.
 */
import { rng, range, phase, smooth, easeOut, lerp } from '../kit/math';

export interface Seed {
  x: number;
  y: number;
  /** Long axis of the seed, radians. */
  angle: number;
  /** Seed size factor ~1. */
  size: number;
  /** null: this one stays a seed. */
  sprouts: null | {
    /** The radicle shows (germination). */
    at: number;
    /** Final height of the cotyledons above the paper, mm. */
    tall: number;
    /** Final cotyledon length, mm. */
    leaf: number;
    /** Direction the stem leans (toward the light, with some spread), radians; the cotyledons' axis. */
    lean: number;
    axis: number;
    /** Carries the seed coat on a leaf tip for a while. */
    cap: boolean;
  };
}

export interface SeedOptions {
  seed: number;
  w: number;
  h: number;
  count: number;
  /** Margin from the card's edge, mm. */
  margin: number;
  /** Seeds keep at least this far apart, mm. */
  spacing: number;
  germinate: number;
  /** Germination times are spread over [from, to]. */
  from: number;
  to: number;
  /** Direction of the light (the stems lean to it), radians in screen space (y down). */
  toLight: number;
}

export function placeSeeds(o: SeedOptions): Seed[] {
  const r = rng(o.seed);
  const out: Seed[] = [];
  for (let tries = 0; out.length < o.count && tries < o.count * 200; tries++) {
    const x = range(r, -o.w / 2 + o.margin, o.w / 2 - o.margin), y = range(r, -o.h / 2 + o.margin, o.h / 2 - o.margin);
    if (out.some((s) => Math.hypot(s.x - x, s.y - y) < o.spacing)) continue;
    const grows = r() < o.germinate;
    out.push({
      x,
      y,
      angle: r() * Math.PI,
      size: range(r, 0.85, 1.15),
      sprouts: grows
        ? {
            at: range(r, o.from, o.to),
            tall: range(r, 9, 17),
            leaf: range(r, 4.2, 6.2),
            lean: o.toLight + range(r, -0.6, 0.6),
            axis: o.toLight + Math.PI / 2 + range(r, -0.5, 0.5),
            cap: r() < 0.35,
          }
        : null,
    });
  }
  return out;
}

export interface PlantShape {
  /** Seed swell, 1 dry. */
  swell: number;
  /** Visible root tip length, mm. */
  root: number;
  /** Height of the leaves above the paper, mm (0: no shoot yet). */
  height: number;
  /** 0 closed (leaves together, pale), 1 spread flat. */
  open: number;
  /** Cotyledon length now, mm. */
  leaf: number;
  /** 0 pale yellow, 1 green. */
  green: number;
  /** The seed coat still sits on a leaf tip. */
  capOn: boolean;
}

/** Swelling starts once the paper is wet (`wetAt`). */
export function plantAt(s: Seed, t: number, wetAt: number): PlantShape {
  const swellTo = s.sprouts ? 1.35 : 1.15;
  const swell = lerp(1, swellTo, smooth(phase(t, wetAt, wetAt + 2.5)));
  const g = s.sprouts;
  if (!g) return { swell, root: 0, height: 0, open: 0, leaf: 0, green: 0, capOn: false };
  const root = 2.4 * easeOut(phase(t, g.at, g.at + 1.2));
  const up = phase(t, g.at + 0.6, g.at + 5.2);
  const height = g.tall * easeOut(up) ** 0.9;
  const open = smooth(phase(t, g.at + 2.0, g.at + 3.6));
  const leaf = g.leaf * lerp(0.28, 1, easeOut(phase(t, g.at + 1.2, g.at + 5.6)));
  const green = smooth(phase(t, g.at + 2.2, g.at + 4.4));
  return { swell, root, height, open, leaf: up > 0 ? leaf : 0, green, capOn: g.cap && open < 0.55 };
}
