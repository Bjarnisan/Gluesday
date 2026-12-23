/**
 * View > Show hands in the films: card hands where a film otherwise shows no more than the shadow of one. A film is drawn picture by picture,
 * so there is no clock: a hand is where the work is, and in the picture after its work it is on its way out.
 *
 * Every place is given in the units the film draws in; the camera is read off the canvas.
 */
import { acrossOf, gripOf } from '../hands/path';
import { handsSent } from '../hands/settings';
import { whose } from '../hands/who';
import type { ToolId } from '../hands/tools';
import type { PoseId } from '../hands/shape';
import type { Project } from '../model/types';
import type { Pt } from '../motion/handMotion';

type Ctx = CanvasRenderingContext2D;

export interface AtWork {
  /** Which hand: the leading one unless told otherwise. */
  other?: boolean;
  /** How high it is held, film px. */
  lift?: number;
  /** 0 = at its work .. 1 = out of the picture. */
  away?: number;
  /** The paper it has hold of: the fingers go under it, the thumb over. */
  under?: readonly (readonly Pt[])[];
  /** Which way the fingers point: 0 = up, + = to the left (rad). Left out: as the arm of somebody who sits below comes. */
  turn?: number;
  /** The very ends of the fingers are there (a needle, the end of a thread). */
  tips?: boolean;
}

export interface FilmHands {
  /** Whether the left hand leads. */
  left: boolean;
  hand(pose: PoseId, x: number, y: number, o?: AtWork): void;
  /** Has hold of a piece by its rim, on the side it comes from. `rings`: the outline of the piece as it is held now. */
  hold(rings: readonly (readonly Pt[])[], o?: Pick<AtWork, 'other' | 'lift'>): void;
  /**
   * Cuts at (x, y) with a pair of scissors that it holds by the rings, `open` each half (rad). The hand keeps to its own side of the cut and
   * glides after it. The scissors are drawn too: fingers and rings go through each other.
   */
  cutter(x: number, y: number, open: number): void;
  tool(tool: ToolId, colour: string, x: number, y: number, o?: Pick<AtWork, 'lift' | 'away'>): void;
  /** The picture is finished: whoever had something to do in the last one and has nothing in this one is still seen leaving. */
  done(): void;
}

/** So far out of the picture a hand is in the one picture in which it leaves. */
const LEAVING = 0.45;
/** How much of the way to the cut a hand with scissors goes from one picture to the next. */
const GLIDE = 0.4;
const TIPS: Pt = [-11, 69];

/**
 * The hands for a film that draws on `g`, `mm` film px a mm of the card; null while the switch is off, and then nothing is loaded.
 * `size`: how much larger or smaller than usual (a close-up of a small thing).
 */
export async function filmHands(g: Ctx, project: Project, skill: number, mm: number, size = 1): Promise<FilmHands | null> {
  if (!handsSent()) return null;
  const { paint, paintTool, sizeOf } = await import('../hands/hold'), { takes } = await import('../hands/shape'), { paintSnip, SNIP_LONG } = await import('../hands/snip');
  const { width: w, height: h } = g.canvas, who = whose(project, skill);
  type Way = (away: number) => void;
  let now = new Map<string, Way>(), before = new Map<string, Way>();
  /** Where the hand with the scissors is, in the film's own units; null before a cut. */
  let scissors: { at: Pt; used: boolean } | null = null;

  /** Where the camera has a point, and how much larger it shows things. */
  const seen = (x: number, y: number): { at: Pt; zoom: number; to: DOMMatrix } => {
    const m = g.getTransform();
    return { at: [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f], zoom: Math.hypot(m.a, m.b), to: m };
  };
  const onScreen = (draw: () => void): void => {
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    draw();
    g.restore();
  };
  const put = (key: string, away: number, way: Way): void => {
    now.set(key, way);
    way(away);
  };

  const hands: FilmHands = {
    left: who.left,
    hold(rings, o = {}) {
      const all = rings.flat();
      if (!all.length) return;
      const mean = (i: 0 | 1): number => all.reduce((n, p) => n + p[i], 0) / all.length;
      // (from below, a little from its own side)
      const { zoom } = seen(0, 0), k = sizeOf({ w, h, dpr: 1, mm: mm * zoom * size, most: 0.3 }) / zoom, { pose, inside } = takes(acrossOf(rings) / k);
      const side = !!o.other !== who.left ? -0.4 : 0.4, l = Math.hypot(side, 1), at = gripOf(rings, [side / l, 1 / l], inside * k) ?? [mean(0), mean(1)];
      hands.hand(pose, at[0], at[1], { ...o, under: rings });
    },
    cutter(x, y, open) {
      const { at, zoom } = seen(x, y), room = { w, h, dpr: 1, mm: mm * zoom * size, most: 0.3 }, long = (SNIP_LONG * sizeOf(room)) / zoom;
      const m = who.left ? -1 : 1, want: Pt = [x + m * long * 0.45, y + long * 0.89];
      scissors = { at: scissors ? [scissors.at[0] + (want[0] - scissors.at[0]) * GLIDE, scissors.at[1] + (want[1] - scissors.at[1]) * GLIDE] : want, used: true };
      const turn = Math.atan2(scissors.at[0] - x, scissors.at[1] - y);
      put('lead', 0, (away) => onScreen(() => paintSnip(g, who, room, { tip: at, turn, open, lift: 2 * zoom, away })));
    },
    hand(pose, x, y, o = {}) {
      const { at, zoom, to } = seen(x, y), left = !!o.other !== who.left;
      const room = { w, h, dpr: 1, mm: mm * zoom * size, most: 0.3, turn: o.turn };
      let outside: Path2D | undefined;
      if (o.under) {
        outside = new Path2D();
        outside.rect(0, 0, w, h);
        for (const r of o.under) {
          r.forEach(([u, v], i) => outside![i ? 'lineTo' : 'moveTo'](to.a * u + to.c * v + to.e, to.b * u + to.d * v + to.f));
          outside.closePath();
        }
      }
      put(o.other ? 'other' : 'lead', o.away ?? 0, (away) => onScreen(() => {
        const p = { pose, at, away, lift: (o.lift ?? 2) * 0.5 * zoom, rot: 0, alpha: 1, touch: o.tips ? TIPS : undefined };
        // (once it leaves, it has let go)
        paint(g, { ...who, left }, room, p, 'under', away > (o.away ?? 0) ? undefined : outside);
        paint(g, { ...who, left }, room, p, 'over');
      }));
    },
    tool(tool, colour, x, y, o = {}) {
      const { at, zoom } = seen(x, y), room = { w, h, dpr: 1, mm: mm * zoom * size, most: 0.3 };
      put('lead', o.away ?? 0, (away) => onScreen(() => paintTool(g, who, room, tool, colour, at, { lift: (o.lift ?? 0) * zoom, away, alpha: 1 })));
    },
    done() {
      for (const [key, way] of before) if (!now.has(key)) way(LEAVING);
      before = now;
      now = new Map();
      scissors = scissors?.used ? { at: scissors.at, used: false } : null;
    },
  };
  return hands;
}
