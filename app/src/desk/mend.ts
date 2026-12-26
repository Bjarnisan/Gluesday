/**
 * Putting a piece back For keeps (DOC-177): nothing is undone for free. A ripped one is short of the strips and spots that
 * stayed on the card, a torn one is laid together again with a seam, one that was peeled off has a soft crease. Let go on
 * its old place it is laid back as straight as this hand can; anywhere else it goes down as it lay on the desk. A crumpled one has its folds already (desk/putBack.ts). Pure; only putBackScrap
 * calls it, and only on such a card, so every other piece is as before.
 */
import { paperFx } from '../fx/paperFx';
import { fbm2D } from '../geometry/noise';
import { layerScaleXY } from '../engine/layerGeometry';
import { resolveLook } from '../model/look';
import type { FromDesk } from '../model/fromDesk';
import type { Layer, PeelMark, Project, Vec2 } from '../model/types';
import { storedMode } from '../state/mode';
import { hashSeed, mulberry32 } from '../util/random';
import type { DiscardEvent, PlacedScrap } from './types';

/** From this skill on the repair cannot be seen. */
const SURE = 0.95;
/** A part dropped this near its old place (mm) is laid back there. */
const SNAP_MM = 25;

/** A figure for the five levels, and in between. */
const at = (v: readonly [number, number, number, number, number], s: number): number => {
  const u = Math.max(0, Math.min(1, s)) * 4, i = Math.min(3, Math.floor(u));
  return v[i] + (v[i + 1] - v[i]) * (u - i);
};
/** How crooked (degrees), how far off (mm), and how a torn part misses its other half: apart or over, and along the tear (mm). */
const TURN = [12, 5.5, 1.8, 0.4, 0] as const;
const OFF = [6.5, 3.5, 1.3, 0.3, 0] as const;
const GAP_LOW = [-3, -1, 0.15, 0.04, 0] as const;
const GAP_HIGH = [4.5, 2, 0.6, 0.15, 0] as const;
const SLIDE = [5.5, 2.8, 0.8, 0.2, 0] as const;
/** What stayed behind: strips along the edge, their length and depth (mm), and spots. */
const STRIPS = [6, 4.5, 3, 1.2, 0] as const;
const LENGTH = [22, 17, 12, 6, 0] as const;
const DEPTH = [4.2, 3, 2, 0.9, 0] as const;
const SPOTS = [5, 3, 1.6, 0.4, 0] as const;
/** The crease of a careful pull: how often and how strong. A sure hand leaves none. */
const CREASE_ODDS = [1, 0.9, 0.7, 0, 0] as const;
const CREASE = [0.9, 0.7, 0.5, 0, 0] as const;

export const forKeeps = (p: Project, src: Layer): boolean => storedMode(p) === 'keeps' && resolveLook(p, src).glue.type !== 'none';

const inside = (rings: readonly Vec2[][], x: number, y: number): boolean => {
  let hit = false;
  for (const r of rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) hit = !hit;
  return hit;
};

/** Points along a closed ring every `step` mm, each with the way into the paper. */
function walk(ring: readonly Vec2[], all: readonly Vec2[][], step: number): { p: Vec2; n: Vec2 }[] {
  const out: { p: Vec2; n: Vec2 }[] = [];
  let left = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    if (!l) continue;
    let n: Vec2 = [-dy / l, dx / l];
    if (!inside(all, a[0] + dx / 2 + n[0] * 0.3, a[1] + dy / 2 + n[1] * 0.3)) n = [-n[0], -n[1]];
    for (; left <= l; left += step) out.push({ p: [a[0] + (dx * left) / l, a[1] + (dy * left) / l], n });
    left -= l;
  }
  return out;
}

/** An uneven blob, long along `turn`: no two sides alike. */
function blob(c: Vec2, long: number, wide: number, turn: number, seed: number): Vec2[] {
  const cos = Math.cos(turn), sin = Math.sin(turn);
  return Array.from({ length: 22 }, (_, i): Vec2 => {
    const a = (i / 22) * 2 * Math.PI, x = Math.cos(a), y = Math.sin(a);
    const k = Math.max(0.25, 1 + 1.3 * fbm2D(2 * x, 2 * y, seed, 1, 3));
    const u = x * long * k, v = y * wide * k;
    return [c[0] + u * cos - v * sin, c[1] + u * sin + v * cos];
  });
}

/** What stayed stuck to the card: rings in the piece's frame, mm. `gone` is through the sheet, `skin` only its face. */
function stayed(rings: Vec2[][], torn: readonly Vec2[][], held: readonly Vec2[], skill: number, thin: boolean, seed: number): { gone: Vec2[][]; skin: Vec2[][] } {
  const rnd = mulberry32(hashSeed(seed, 'stayed'));
  const gone: Vec2[][] = [], skin: Vec2[][] = [];
  const edge = walk(rings[0], rings, 0.9);
  if (edge.length < 12) return { gone, skin };
  const xs = rings[0].map((q) => q[0]), ys = rings[0].map((q) => q[1]);
  const small = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const size = Math.max(0.4, Math.min(1.4, Math.sqrt((edge.length * 0.9) / 200)));
  // (the seam stays readable: nothing more is taken where it tore through)
  const onTear = (q: Vec2): boolean => torn.some((r) => r.some((t) => Math.hypot(t[0] - q[0], t[1] - q[1]) < 3.5));
  const count = Math.round(at(STRIPS, skill) * size * (0.8 + 0.4 * rnd()));
  for (let i = 0, tries = 0; i < count && tries < 8 * count + 8; tries++) {
    const long = Math.max(4, Math.round((at(LENGTH, skill) * (0.35 + 1.1 * rnd()) * size) / 0.9));
    // (spread round the piece, but never at even steps)
    const from = Math.floor(((i + 0.9 * rnd()) / count) * edge.length + tries * 7) % edge.length;
    const run = Array.from({ length: Math.min(long, edge.length >> 2) + 1 }, (_, k) => edge[(from + k) % edge.length]);
    if (run.length < 4 || onTear(run[0].p) || onTear(run[run.length >> 1].p) || onTear(run[run.length - 1].p)) continue;
    const deep = Math.min(0.16 * small, at(DEPTH, skill) * (0.35 + rnd()));
    const lean = 0.6 + 0.8 * rnd(); // (deepest near one end: a strip tapers away along the pull)
    const s = hashSeed(seed, 'strip', i);
    const inner = run.map(({ p, n }, k): Vec2 => {
      const t = k / (run.length - 1);
      const d = deep * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, lean))), 0.6) * Math.max(0.15, 1 + 1.6 * fbm2D(k * 0.23, 0.5, s, 1, 3)) + 0.25 * fbm2D(k * 1.4, 3.5, s, 1, 2);
      return [p[0] + n[0] * d, p[1] + n[1] * d];
    });
    const outer = run.map(({ p, n }): Vec2 => [p[0] - n[0] * 1.2, p[1] - n[1] * 1.2]).reverse();
    gone.push([...inner, ...outer]);
    // (beside some, only the face came away, a little further in)
    if (rnd() < 0.55) {
      const m = run[run.length >> 1], d = deep * (0.9 + 0.8 * rnd());
      skin.push(blob([m.p[0] + m.n[0] * d, m.p[1] + m.n[1] * d], deep * (1 + rnd()), 0.35 + 0.4 * deep * rnd(), Math.atan2(m.n[0], -m.n[1]) + (rnd() - 0.5) * 0.5, s + 1));
    }
    i++;
  }
  const spots = Math.round(at(SPOTS, skill) * size + rnd() * 0.4);
  for (let i = 0, tries = 0; i < spots && tries < 60; tries++) {
    const e = edge[Math.floor(rnd() * edge.length)];
    const deep = 1.5 + rnd() * Math.min(9, 0.3 * small);
    const c: Vec2 = [e.p[0] + e.n[0] * deep, e.p[1] + e.n[1] * deep];
    if (!inside(rings, c[0], c[1]) || onTear(c)) continue;
    const r = (0.5 + 1.8 * rnd() * rnd()) * (1.25 - skill);
    (thin && i % 2 ? gone : skin).push(blob(c, r * (1 + 1.4 * rnd()), r * 0.6, rnd() * Math.PI, hashSeed(seed, 'spot', i)));
    i++;
  }
  // (hot glue holds where its drops were)
  held.forEach((c, i) => {
    if (inside(rings, c[0], c[1]) && rnd() > skill) skin.push(blob(c, 2.6 * (1.2 - skill), 1.7 * (1.2 - skill), rnd() * Math.PI, hashSeed(seed, 'drop', i)));
  });
  return { gone, skin };
}

/** One soft crease across a corner, where the pull bent it: the two ends, piece frame mm. */
function creaseAcross(rings: Vec2[][], rnd: () => number): [Vec2, Vec2] | null {
  const xs = rings[0].map((q) => q[0]), ys = rings[0].map((q) => q[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const sx = rnd() < 0.5 ? -1 : 1, sy = rnd() < 0.5 ? -1 : 1;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hw = (x1 - x0) / 2, hh = (y1 - y0) / 2;
  const half = Math.hypot(hw, hh);
  if (half < 6) return null;
  const turn = Math.atan2(sy * hw, sx * hh) + (rnd() - 0.5) * 0.5; // (square to the pull, roughly)
  const d = half * (0.3 + 0.3 * rnd());
  const m: Vec2 = [cx + sx * hw - Math.cos(turn) * d, cy + sy * hh - Math.sin(turn) * d];
  const along: Vec2 = [-Math.sin(turn), Math.cos(turn)];
  const end = (way: number): Vec2 => {
    let t = 0;
    while (t < 2 * half && inside(rings, m[0] + way * along[0] * (t + 0.5), m[1] + way * along[1] * (t + 0.5))) t += 0.5;
    return [m[0] + way * along[0] * t, m[1] + way * along[1] * t];
  };
  if (!inside(rings, m[0], m[1])) return null;
  return [end(-1), end(1)];
}

/** Changes `out` (the layer coming back, as putBack made it) as this hand gets it back, and returns what to add to the card's marks. */
export function mend(project: Project, e: DiscardEvent, s: PlacedScrap, out: Layer, where?: readonly [number, number]): PeelMark[] {
  const src = e.src!;
  const look = resolveLook(project, src);
  const skill = look.cut.skill;
  const sure = skill >= SURE;
  const perMm = project.canvas.dpi / 25.4;
  const [sx, sy] = layerScaleXY(src.transform);
  const flip = src.transform.flipX ? -1 : 1;
  const crumpled = s.kind === 'ball' || s.kind === 'wad';
  const own: Vec2[][] = s.rings.map((r) => r.map(([x, y]): Vec2 => [x + s.off[0], y + s.off[1]]));
  // the middle of what lies there, in the piece's own frame
  const xs = own.flatMap((r) => r.map((q) => q[0])), ys = own.flatMap((r) => r.map((q) => q[1]));
  const mid: Vec2 = crumpled || !xs.length ? [0, 0] : [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  const rnd = mulberry32(hashSeed(e.sd, 'mend', s.part, s.key));

  // (one of two halves; a bitten piece is one piece still)
  const half = s.kind === 'half' && !!s.rip?.length;
  const turned = (q: Vec2, rot: number): Vec2 => [flip * q[0] * Math.cos(rot) - q[1] * Math.sin(rot), flip * q[0] * Math.sin(rot) + q[1] * Math.cos(rot)];
  // Where it goes. Let go ON its old place (or a half beside its other half) it is laid back to fit, the right way up.
  // Let go anywhere else it stays as it lay on the desk (DOC-285, "as it lies there"). From the menu: its old place.
  type Frame = { x: number; y: number; rot: number };
  const near = (f: Frame): boolean => {
    const o = turned(mid, f.rot);
    return !where || Math.hypot(where[0] - f.x - o[0], where[1] - f.y - o[1]) <= SNAP_MM;
  };
  const old: Frame = { x: src.transform.x / perMm, y: src.transform.y / perMm, rot: src.transform.rotation };
  const others = where && half ? project.layers.filter((l) => l.id !== out.id && l.fromDesk?.mend?.k === e.sd).map((l) => l.fromDesk!.mend!) : [];
  const fit = others.find(near) ?? (near(old) ? old : null);
  const o = turned(mid, fit ? fit.rot : s.rot);
  const frame: Frame = fit ? { x: fit.x, y: fit.y, rot: fit.rot } : { x: where![0] - o[0], y: where![1] - o[1], rot: s.rot };
  let cx = frame.x + o[0], cy = frame.y + o[1];
  const rot = frame.rot + ((at(TURN, skill) * Math.PI) / 180) * (rnd() < 0.5 ? -1 : 1) * (0.55 + 0.45 * rnd());
  if (half && fit) {
    // away from the other half (or over it), and a little along the tear
    const l = Math.hypot(o[0], o[1]) || 1, n: Vec2 = [o[0] / l, o[1] / l];
    const gap = (at(GAP_LOW, skill) + rnd() * (at(GAP_HIGH, skill) - at(GAP_LOW, skill))) / 2;
    const slide = at(SLIDE, skill) * (2 * rnd() - 1) * 0.6;
    cx += n[0] * gap - n[1] * slide;
    cy += n[1] * gap + n[0] * slide;
  } else {
    const a = rnd() * 2 * Math.PI, far = at(OFF, skill) * (0.3 + 0.7 * rnd());
    cx += Math.cos(a) * far;
    cy += Math.sin(a) * far;
  }
  const back = turned(mid, rot);
  out.transform = { ...out.transform, rotation: rot, x: (cx - back[0]) * perMm, y: (cy - back[1]) * perMm };
  // (put down somewhere new, its other half is laid against it where it really lies)
  if (!fit) Object.assign(frame, { x: cx - back[0], y: cy - back[1], rot });

  const fromDesk: FromDesk = { ...(out.fromDesk ?? { v: 1 }), mend: { k: e.sd, x: frame.x, y: frame.y, rot: frame.rot } };
  if (src.kind === 'text') fromDesk.text = src.text;
  out.fromDesk = fromDesk;
  const local = (q: Vec2): number[] => [Math.round(((q[0] * perMm) / sx) * 10) / 10, Math.round(((q[1] * perMm) / sy) * 10) / 10];
  if (sure) {
    delete fromDesk.torn; // (the seam closes and leaves no mark)
    return [];
  }
  if (crumpled || !own.length) return [];

  if (e.torn) {
    const torn = (s.rip ?? []).map(({ ring, from, to }) => {
      const r = own[ring] ?? [];
      return Array.from({ length: ((to - from + r.length) % r.length) + 1 }, (_, i) => r[(from + i) % r.length]).filter(Boolean);
    });
    // the drops of hot glue, as the card kept them (card mm), in the piece's frame
    const was = src.transform.rotation, wx = src.transform.x / perMm, wy = src.transform.y / perMm;
    const held = (project.peels ?? [])
      .filter((m) => m.layerId === e.of && m.glue === 'hot-glue')
      .map((m): Vec2 => [flip * ((m.x - wx) * Math.cos(was) + (m.y - wy) * Math.sin(was)), -(m.x - wx) * Math.sin(was) + (m.y - wy) * Math.cos(was)]);
    const { gone, skin } = stayed(own, torn, held, skill, paperFx(look.paper.type).stiffness < 0.45, hashSeed(e.sd, s.part));
    if (gone.length) fromDesk.gone = gone.map((r) => r.flatMap(local));
    if (skin.length) fromDesk.skin = skin.map((r) => r.flatMap(local));
    // under each of them the card keeps the paper that stayed, where the piece was stuck
    return gone.map((ring, i): PeelMark => {
      const card = ring.map((q): Vec2 => {
        const v = turned(q, was);
        return [wx + v[0], wy + v[1]];
      });
      const x = card.map((q) => q[0]), y = card.map((q) => q[1]);
      const mx = (Math.min(...x) + Math.max(...x)) / 2, my = (Math.min(...y) + Math.max(...y)) / 2;
      const r2 = (v: number): number => Math.round(v * 100) / 100 + 0;
      return {
        x: r2(mx), y: r2(my), rotation: 0, w: r2(Math.max(...x) - Math.min(...x)), h: r2(Math.max(...y) - Math.min(...y)),
        kind: 'fibre-tear', strength: 1, seed: hashSeed(e.sd, 'left', s.part, i), glue: look.glue.type, layerId: e.of, skill: Math.round(skill * 1000) / 1000,
        outline: [card.map((q): Vec2 => [r2(q[0] - mx), r2(q[1] - my)])],
      };
    });
  }
  if (s.kind === 'letter' || rnd() >= at(CREASE_ODDS, skill)) return [];
  const ends = creaseAcross(own, rnd);
  if (ends) fromDesk.crease = [...local(ends[0]), ...local(ends[1]), Math.round(at(CREASE, skill) * (0.75 + 0.5 * rnd()) * 100) / 100];
  return [];
}
