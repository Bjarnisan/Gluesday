/**
 * The behaviour rules. Nothing here knows a card: each piece is classed by what it is (a letter, round, tall, pointy, a
 * photo, held fast, taped) and behaves so; how it was made (glue, skill) decides how far it gets. Every pose is a pure
 * function of time, so the whole walk can be worked out before a frame is drawn. Pure apart from reading a photo's outline.
 */
import { home, type Body, type Pose } from './motion';
import type { Actor, Pt, Stage } from './stage';

export type Role = 'letter' | 'round' | 'tall' | 'pointy' | 'photo' | 'stuck' | 'taped' | 'tape' | 'other';

/** The walk, s: the lamp is out by LAMP_OUT; by END everything has settled where it is and nothing moves any more. */
export const LAMP_OUT = 1.6;
export const END = 12.5;
/** With this few pieces that can walk, each one has a second act. */
export const FEW = 5;

export const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smooth = (x: number): number => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const seg = (t: number, a: number, b: number): number => clamp01((t - a) / (b - a));
const ease = (t: number, a: number, b: number): number => smooth(seg(t, a, b));
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
/** A damped wobble, 1 at d = 0. */
const ring = (d: number, f = 18, k = 6): number => (d < 0 ? 0 : Math.exp(-k * d) * Math.cos(f * d));
const rnd = (n: number): number => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

const ANAGRAMS: Record<string, string> = {
  SILENT: 'LISTEN', LISTEN: 'SILENT', STAR: 'RATS', NIGHT: 'THING', EARTH: 'HEART', HEART: 'EARTH', DEAR: 'READ',
  EAT: 'TEA', NOTE: 'TONE', LIVE: 'EVIL', STOP: 'POTS', ACT: 'CAT', GOD: 'DOG', DOG: 'GOD', PETS: 'PEST',
};

/** The word worth changing: the longest with an anagram, else the longest one (its ends swap). */
export function newSpelling(words: string[]): { word: number; text: string } {
  const order = words.map((w, i) => ({ w, i })).filter((q) => q.w).sort((a, b) => b.w.length - a.w.length);
  const hit = order.find((q) => ANAGRAMS[q.w]);
  if (hit) return { word: hit.i, text: ANAGRAMS[hit.w] };
  const w = [...order[0].w];
  [w[0], w[w.length - 1]] = [w[w.length - 1], w[0]];
  return { word: order[0].i, text: w.join('') };
}

const polyArea = (r: Pt[]): number => Math.abs(r.reduce((s, [x, y], i) => s + x * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * y, 0) / 2);
function hull(pts: Pt[]): Pt[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Pt, a: Pt, b: Pt): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: Pt[]): Pt[] => {
    const h: Pt[] = [];
    for (const q of list) {
      while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop();
      h.push(q);
    }
    return h.slice(0, -1);
  };
  return [...half(p), ...half([...p].reverse())];
}

export function roleOf(a: Actor): Role {
  if (a.kind === 'tape') return 'tape';
  if (a.taped) return 'taped';
  if (a.loose <= 0) return 'stuck';
  if (a.kind === 'letter') return 'letter';
  if (a.kind === 'photo') return 'photo';
  const big = a.rings.reduce((m, r) => (polyArea(r) > polyArea(m) ? r : m));
  const A = polyArea(big);
  const per = big.reduce((s, [x, y], i) => s + Math.hypot(big[(i + 1) % big.length][0] - x, big[(i + 1) % big.length][1] - y), 0);
  const solid = A / polyArea(hull(big));
  if (a.h / a.w > 1.15) return 'tall';
  if (solid < 0.72) return 'pointy';
  if ((4 * Math.PI * A) / (per * per) > 0.72 && Math.abs(a.h / a.w - 1) < 0.18) return 'round';
  return 'other';
}

/** The narrowest row in the upper middle of a picture piece: where its head can fold. */
function neckOf(a: Actor): { neck: number; axis: number } {
  const g = a.sprite.getContext('2d')!;
  const { width: W, height: H } = a.sprite;
  const d = g.getImageData(0, 0, W, H).data;
  let best = { score: Infinity, y: H * 0.45, mid: W / 2 };
  for (let y = Math.round(H * 0.3); y < H * 0.56; y += 2) {
    let lo = W, hi = 0;
    for (let x = 0; x < W; x++)
      if (d[(y * W + x) * 4 + 3] > 128) {
        lo = Math.min(lo, x);
        hi = Math.max(hi, x);
      }
    const score = (hi - lo) * (1 + Math.abs(y / H - 0.45));
    if (score < best.score) best = { score, y, mid: (lo + hi) / 2 };
  }
  return { neck: ((best.y - H / 2) / H) * a.h, axis: ((best.mid - W / 2) / W) * a.w };
}

/** A glue footprint left where a walking piece set its foot down. */
export interface Print {
  t: number;
  x: number;
  y: number;
  size: number;
  seed: number;
}

export interface Player {
  actor: Actor;
  role: Role;
  body: Body;
  parent?: Player;
  /** Where on the parent it sits, and until when. */
  off?: Pt;
  until?: number;
  /** Where it is, t seconds after the lamp began to go out. */
  pose(t: number): Pose;
  /** Where it is stuck down again when the lamp comes back. */
  end: Pose;
  /** Glue strings: points of the piece and the length at which each gives way (Infinity: never). */
  strings: { u: number; v: number; max: number }[];
  prints: Print[];
}

export function cast(stage: Stage): Player[] {
  const actors = stage.actors;
  const players: Player[] = [];
  const level = (a: Actor): number =>
    actors.filter((b) => b.order < a.order && Math.abs(a.home[0] - b.home[0]) < b.w / 2 && Math.abs(a.home[1] - b.home[1]) < b.h / 2).length;
  const movers = new Set(actors.filter((a) => a.kind !== 'tape' && a.loose > 0).map((a) => a.layerId)).size;
  const walkers = actors.filter((a) => a.kind !== 'tape' && a.loose > 0).length;
  const few = walkers <= FEW && movers <= FEW;

  // the word worth re-spelling (only among letters that can walk)
  const words: string[] = [];
  const letters = actors.filter((a) => a.kind === 'letter' && a.loose > 0 && a.word !== undefined);
  for (const a of letters) words[a.word!] = (words[a.word!] ?? '') + a.char!;
  const spelling = words.some((w) => w && w.length > 1) ? newSpelling(Array.from(words, (w) => w ?? '')) : null;
  const target = new Map<Actor, number>();
  if (spelling) {
    const src = letters.filter((a) => a.word === spelling.word).sort((a, b) => a.slot! - b.slot!);
    const gaps = src.slice(1).map((a, i) => a.home[0] - a.w / 2 - (src[i].home[0] + src[i].w / 2));
    const gap = gaps.reduce((s, g) => s + g, 0) / Math.max(1, gaps.length);
    const used = new Set<Actor>();
    let x = src[0].home[0] - src[0].w / 2;
    for (const c of spelling.text) {
      // (keep a letter where it is only if nobody else has that character: a swap should be seen)
      const all = src.filter((a) => a.char === c && !used.has(a));
      const a = all[all.length - 1];
      if (!a) continue;
      used.add(a);
      target.set(a, x + a.w / 2);
      x += a.w + gap;
    }
  }

  const photo = actors.find((a) => a.kind === 'photo');
  const counts: Partial<Record<Role, number>> = {};
  const inX = (x: number): number => Math.max(-stage.wMm / 2 + 10, Math.min(stage.wMm / 2 - 10, x));
  const inY = (y: number): number => Math.max(-stage.hMm / 2 + 10, Math.min(stage.hMm / 2 - 10, y));

  for (const a of actors) {
    const role = roleOf(a);
    const n = (counts[role] = (counts[role] ?? 0) + 1) - 1;
    const z0 = 0.45 + level(a) * 0.45 + a.order * 0.035; // (no two pieces at one height)
    const skill = a.skill;
    const clumsy = clamp01(1 - skill * 1.6);
    const careless = clamp01(1 - skill);
    /** How much of its antics a piece manages: a God-like stuck one barely stirs. */
    const vigor = 0.16 + 0.84 * clamp01(careless * 2);
    /** How far it gets: loose pieces furthest. */
    const far = (0.2 + 1.15 * a.loose * (0.35 + 1.3 * careless)) * (few ? 1.35 : 1);
    const body: Body = { w: a.w, h: a.h, ...(a.kind === 'photo' ? neckOf(a) : { neck: -1e3, axis: 0 }) };
    const [hx, hy] = a.home;
    const at = (): Pose => home(hx, hy, z0);
    const prints: Print[] = [];
    const seed = a.order * 13 + 5;
    const end: Pose = { ...home(a.to[0], a.to[1], z0), rot: a.turn };
    const player: Player = { actor: a, role, body, pose: at, end, strings: [], prints };

    const corner = (nx: number, ny: number): [number, number] => {
      // the outline point furthest that way
      let best: Pt = [0, 0], s = -Infinity;
      for (const r of a.rings)
        for (const q of r)
          if (q[0] * nx + q[1] * ny > s) {
            s = q[0] * nx + q[1] * ny;
            best = q;
          }
      return best;
    };
    const stringsAt = (dirs: Pt[], max: number): void => {
      if (a.glue === 'none' || a.glue === 'tape-corners' || a.glue === 'foam-pads' || a.glue === 'stitched') return; // nothing to draw out
      player.strings = dirs.map(([x, y], i) => {
        const [u, v] = corner(x, y);
        return { u: u * 0.94, v: v * 0.94, max: max * (0.75 + 0.5 * rnd(seed + i)) };
      });
    };
    /** A corner works itself loose from t0 to t1 with two tugs, then the sheet springs free. */
    const loosen = (p: Pose, t: number, t0: number, t1: number, nx: number, ny: number): void => {
      if (t < t0) return;
      const c = corner(nx, ny);
      const reach = c[0] * nx + c[1] * ny;
      const L = Math.min(a.w, a.h) * 0.66;
      const d = t1 - t0;
      let k = 0.45 * ease(t, t0, t0 + 0.3 * d) - 0.16 * ease(t, t0 + 0.36 * d, t0 + 0.46 * d) + 0.45 * ease(t, t0 + 0.52 * d, t0 + 0.66 * d) - 0.14 * ease(t, t0 + 0.7 * d, t0 + 0.77 * d) + 0.4 * ease(t, t0 + 0.83 * d, t1);
      if (t > t1) k = 1 * ring(t - t1, 17, 7);
      if (Math.abs(k) < 0.01) return;
      p.curls.push({ nx, ny, s0: reach - L * Math.abs(k), r: Math.min(a.w, a.h) * 0.24 + 1.5, max: 2.2 * Math.sign(k) });
      if (t > t1) p.z += 5 * Math.sin(Math.PI * seg(t, t1, t1 + 0.3));
    };
    /**
     * Walking on its two bottom corners along `path` between t0 and t1: it rocks onto one corner, swings the other forward,
     * sets it down. A Daycare piece limps: one step big and dragging, the next hardly anything.
     */
    const walk = (p: Pose, t: number, t0: number, t1: number, path: Pt[], steps: number): void => {
      if (t <= t0) return;
      const lens = path.slice(1).map((q, i) => Math.hypot(q[0] - path[i][0], q[1] - path[i][1]));
      const total = lens.reduce((s, v) => s + v, 0);
      const pos = (k: number): Pt => {
        let d = k * total;
        for (let i = 0; i < lens.length; i++) {
          if (d <= lens[i] || i === lens.length - 1) {
            const f = lens[i] ? d / lens[i] : 0;
            return [lerp(path[i][0], path[i + 1][0], f), lerp(path[i][1], path[i + 1][1], f)];
          }
          d -= lens[i];
        }
        return path[0];
      };
      const u = seg(t, t0, t1) * steps;
      const i = Math.min(steps - 1, Math.floor(u));
      let f = u - i;
      if (clumsy > 0.3) f = i % 2 ? smooth(f * f) : Math.min(1, f * 1.5);
      const k = (i + smooth(f)) / steps;
      [p.x, p.y] = pos(k);
      if (t >= t1) return;
      const side = i % 2 ? 1 : -1;
      const amp = (skill > 0.5 ? 0.17 : 0.24) * (1 + clumsy * (i % 2 ? -0.7 : 0.9));
      p.roll = side * amp * Math.sin(Math.PI * f);
      p.pivot = [(side * a.w) / 2.4, a.h / 2];
      p.rot += side * 0.07 * Math.sin(Math.PI * f) + clumsy * 0.08;
      p.z += (skill > 0.5 ? 1.1 : 0.5) * Math.sin(Math.PI * f);
    };
    const footfalls = (t0: number, t1: number, path: Pt[], steps: number): void => {
      if (a.glue === 'none') return; // nothing sticky under its feet
      for (let i = 1; i <= steps; i += 2) {
        const q = home(hx, hy, 0);
        const tt = lerp(t0, t1, i / steps);
        walk(q, tt, t0, t1, path, steps);
        const side = i % 2 ? -1 : 1;
        prints.push({ t: tt, x: q.x + (side * a.w) / 3.2 + (rnd(seed + i * 5) - 0.5) * 3, y: q.y + a.h / 2 - 0.6 + (rnd(seed * 2 + i) - 0.5) * 2.5, size: Math.max(0.9, Math.min(2.6, a.w * 0.06)) * (0.6 + rnd(seed + i * 11)), seed: seed + i });
      }
    };
    /** Antics as far as this piece manages them: distance by `far`, everything else by `vigor`. */
    const scaled = (raw: (t: number) => Pose, distance: number): ((t: number) => Pose) => (t) => {
      const p = raw(t);
      p.x = hx + (p.x - hx) * distance;
      p.y = hy + (p.y - hy) * distance;
      p.z = z0 + (p.z - z0) * vigor;
      p.pitch *= vigor;
      p.roll *= vigor;
      p.rot *= vigor;
      p.yaw *= vigor;
      p.nod *= vigor;
      p.cup *= vigor;
      p.curls = p.curls.map((c) => ({ ...c, max: c.max * vigor }));
      return p;
    };
    /** With few pieces on the card: off again to somewhere else, hopping, with a turn about for good measure. */
    const encore = (during: (t: number) => Pose, k: number): ((t: number) => Pose) => (t) => {
      const p = during(t);
      const t0 = 8.6 + (k % FEW) * 0.3;
      if (t <= t0) return p;
      const from = during(t0);
      const way = rnd(seed + 40) * Math.PI * 2;
      const reach = (28 + 34 * a.loose * careless) * vigor;
      const to: Pt = [inX(from.x + Math.cos(way) * reach * 1.4), inY(from.y + Math.sin(way) * reach)];
      const f = seg(t, t0, t0 + 2.2);
      p.x = lerp(p.x, to[0], smooth(f));
      p.y = lerp(p.y, to[1], smooth(f));
      p.z += 9 * vigor * Math.abs(Math.sin(Math.PI * 3 * f)) * (f < 1 ? 1 : 0);
      p.rot += Math.PI * 2 * ease(t, t0 + 0.7, t0 + 1.45) * (k % 2 ? -1 : 1) * (vigor > 0.7 ? 1 : 0);
      p.pitch *= 1 - 0.6 * ease(t, t0, t0 + 0.4);
      return p;
    };
    const D = Math.SQRT1_2;

    if (role === 'tall') {
      const to: Pt = [hx - 9, hy + 17];
      const path: Pt[] = [[hx, hy], [hx + 9, hy + 8], to];
      const peel0 = 1.8 + (n % 4) * 0.5;
      const during = (t: number): Pose => {
        const p = at();
        loosen(p, t, peel0, peel0 + 1.45, -D, D);
        p.pitch = (skill > 0.5 ? 1.12 : 0.95) * ease(t, 4.0, 4.55) + 0.12 * ring(t - 4.55, 16, 5);
        walk(p, t, 4.55, 6.3, path, 6);
        // shakes itself like a wet dog
        if (t > 6.5 && t < 7.3) {
          const s = Math.sin((t - 6.5) * 38) * Math.sin(Math.PI * seg(t, 6.5, 7.3));
          p.roll = 0.17 * s;
          p.pivot = [0, a.h / 2];
          p.rot += 0.1 * s;
        }
        p.rot += 0.22 * ease(t, 8.3, 8.8);
        p.pitch += 0.14 * ease(t, 8.4, 8.9);
        return p;
      };
      footfalls(4.55, 6.3, path, 6);
      stringsAt([[-D, D], [-0.9, 0.45], [-0.45, 0.9], [-1, 0.1], [0, 1], [D, D], [-0.5, -0.87]], 40);
      player.pose = scaled(during, far);
    } else if (role === 'round') {
      const parent = players.find((q) => q.role === 'tall' && Math.abs(a.home[0] - q.actor.home[0]) < q.actor.w / 2 && Math.abs(a.home[1] - q.actor.home[1]) < q.actor.h / 2);
      const drop = parent ? 5.8 + (n % 5) * 0.22 : 3.2 + (n % 5) * 0.55;
      const r = a.w / 2;
      const dir = n % 2 ? -1 : 1;
      if (parent) {
        player.parent = parent;
        player.off = [hx - parent.actor.home[0], hy - parent.actor.home[1]];
        player.until = drop;
      }
      // where it comes off: on the standing parent, the point rides up and forward with it
      const from = (): { x: number; y: number; z: number } => {
        if (!parent) return { x: hx, y: hy, z: z0 };
        const P = parent.pose(drop);
        const dv = player.off![1] - parent.actor.h / 2;
        return { x: P.x + player.off![0], y: P.y + parent.actor.h / 2 + dv * Math.cos(P.pitch), z: -dv * Math.sin(P.pitch) };
      };
      let f0: { x: number; y: number; z: number } | null = null;
      const goal: Pt = [inX(hx + [34, -24, 52, 18][n % 4] * far), inY(hy + ([26, 31, 17, 22][n % 4] + (parent ? 6 : 0)) * far)];
      const during = (t: number): Pose => {
        const p = at();
        if (!parent) {
          loosen(p, t, drop - 1, drop, D * dir, D);
          p.pitch = 1.45 * ease(t, drop + 0.15, drop + 0.55);
        }
        if (t < drop) return p;
        const f = (f0 ??= from());
        const fall = seg(t, drop, drop + 0.4);
        const rollK = ease(t, drop + 0.4, drop + 2.4);
        const x1 = f.x + dir * 4, y1 = parent ? f.y + 9 : f.y;
        p.x = lerp(lerp(f.x, x1, fall), goal[0], rollK);
        p.y = lerp(lerp(f.y, y1, fall), goal[1], rollK);
        p.z = lerp(f.z, z0, fall * fall) + 4 * Math.abs(Math.sin(Math.PI * seg(t, drop + 0.4, drop + 0.75)));
        const stand = parent ? 1.45 * ease(t, drop, drop + 0.3) : p.pitch;
        // rolls on its rim, then spins down like a dropped coin
        const down = ease(t, drop + 2.4, drop + 3.1);
        p.pitch = lerp(stand, 0, down) + (down > 0 && down < 1 ? 0.3 * Math.sin((t - drop) * 26) * (1 - down) : 0);
        p.roll = (goal[0] - x1 > 0 ? 1 : -1) * (Math.hypot(goal[0] - x1, goal[1] - y1) / r) * rollK;
        p.pivot = [0, 0];
        return p;
      };
      if (a.glue !== 'none') for (let i = 1; i < 5; i++) prints.push({ t: drop + 0.4 + i * 0.4, x: lerp(hx, goal[0], i / 5), y: lerp(hy, goal[1], i / 5) + r - 1, size: 1.2, seed: seed + i });
      stringsAt([[0, 1], [-D, -D], [D, D]], 18);
      player.pose = during;
    } else if (role === 'letter') {
      const tx = target.get(a) ?? hx;
      const moves = Math.abs(tx - hx) > 2;
      const lane = moves ? (tx > hx ? 8.5 : -16) : 0;
      const t0 = 2.6 + ((0.13 * a.order) % 1.6);
      const w0 = 4.8 + ((a.slot ?? a.order) % 3) * 0.18;
      const w1 = 8.6 + ((a.slot ?? a.order) % 3) * 0.2;
      const stroll: Pt = [(rnd(seed + 8) - 0.5) * 14 * far, (8 + rnd(seed + 9) * 12) * far * (a.order % 3 ? 1 : -1)];
      const path: Pt[] = moves ? [[hx, hy], [hx, hy + lane], [tx, hy + lane], [tx, hy]] : [[hx, hy], [hx + stroll[0], hy + stroll[1]], [hx + stroll[0] * 0.4, hy + stroll[1] * 1.3]];
      const steps = moves ? (skill > 0.5 ? 11 : 9) : 6;
      const during = (t: number): Pose => {
        const p = at();
        loosen(p, t, t0, t0 + 0.75, a.order % 2 ? D : -D, -D);
        p.pitch = 0.92 * ease(t, t0 + 0.85, t0 + 1.35) + 0.1 * ring(t - t0 - 1.35, 18, 6);
        walk(p, t, w0, w1, path, steps);
        if (!moves) p.rot += 0.3 * ease(t, 8.8, 9.1) - 0.55 * ease(t, 9.6, 10.0) + 0.25 * ease(t, 10.6, 11);
        // arrived: a little bow
        if (t > w1) p.pitch *= 1 - 0.55 * ease(t, w1 + 0.15, w1 + 0.6);
        return p;
      };
      footfalls(w0, w1, path, steps);
      stringsAt([[0, -1], [0, 1], [-D, D]], 19);
      player.pose = scaled(during, moves ? 1 : 1.0);
    } else if (role === 'pointy') {
      const land: Pt = [inX(hx + (photo ? 22 : 18) * (hx > 0 ? -1 : 1) * far), inY(hy + 47 * far)];
      const tilt = hx > 30 ? -1 : 1;
      const k = n % 3;
      const t0 = 5.6 + k * 0.7;
      const during = (t: number): Pose => {
        const p = at();
        loosen(p, t, t0 - 1.4, t0 - 0.4, D, D);
        // crouches, then leaps for the sky
        p.cup = 7 * ease(t, t0, t0 + 0.45) - 9 * ease(t, t0 + 0.45, t0 + 0.57) + 2 * ease(t, t0 + 1.15, t0 + 1.45);
        const up = seg(t, t0 + 0.45, t0 + 1.2);
        const fall = seg(t, t0 + 1.4, t0 + 2.8);
        p.z += 66 * (1 - (1 - up) * (1 - up)) * (1 - smooth(fall));
        p.pitch = 1.35 * ease(t, t0 + 0.45, t0 + 0.8) * (1 - ease(t, t0 + 1.4, t0 + 1.7));
        p.x = lerp(hx, hx - 6 * tilt, up);
        p.y = lerp(hy, hy - 7, up);
        p.rot = 0.5 * Math.sin((t - t0) * 9) * up * (1 - fall);
        if (fall > 0) {
          // comes down the way a sheet does: swinging from side to side, then over on its back
          const sway = Math.sin(fall * Math.PI * 3);
          p.x = lerp(hx - 6 * tilt, land[0], smooth(fall)) + 13 * sway * (1 - fall);
          p.y = lerp(hy - 7, land[1], smooth(fall));
          p.z = z0 + 66 * (1 - fall) * (1 - fall * 0.25) + 3 * Math.abs(sway) * (1 - fall);
          p.pitch = 0.75 * Math.sin(fall * Math.PI * 3.5) * (1 - fall);
          p.rot = -0.7 * Math.cos(fall * Math.PI * 3) * (1 - fall) + 0.3 * fall;
          p.flip = vigor > 0.7 ? Math.PI * ease(t, t0 + 2.2, t0 + 2.8) : 0;
          p.cup = 0;
        }
        const after = t - (t0 + 2.8);
        if (after > 0) {
          // stunned; one point twitches
          p.z += 3 * Math.abs(Math.sin(after * 14)) * Math.exp(-after * 7);
          const c = corner(D, -D);
          const tw = Math.max(0, Math.sin(after * 16)) * (after > 0.4 && after < 1 ? 1 : 0);
          if (tw > 0.05) p.curls.push({ nx: D, ny: -D, s0: c[0] * D - c[1] * D - 7, r: 4, max: -1.2 * tw });
        }
        return p;
      };
      stringsAt([[D, D], [-1, 0], [0, 1]], 34);
      player.pose = scaled(during, 1);
    } else if (role === 'photo') {
      const path: Pt[] = [[hx, hy], [hx + (hx > 0 ? -12 : 12), hy + 9]];
      const during = (t: number): Pose => {
        const p = at();
        loosen(p, t, 2.4, 3.8, D, D);
        walk(p, t, 7.6, 9.4, path, 6);
        p.nod = 0.62 * ease(t, 4.2, 4.9) - 0.18 * ease(t, 9.5, 10.0) + 0.2 * ease(t, 10.3, 10.7);
        // looks at the letters, then up after the star, then down at it
        p.yaw = -0.66 * ease(t, 5.4, 5.9) + 1.15 * ease(t, 7.1, 7.4) - 1.25 * ease(t, 9.4, 9.9);
        p.rot += -0.05 * ease(t, 5.9, 6.4) + (clumsy > 0.3 ? 0.05 * Math.sin(t * 5) * ease(t, 5, 6) : 0);
        return p;
      };
      footfalls(7.6, 9.4, path, 6);
      stringsAt([[D, D], [-D, -D], [-D, D]], 28);
      player.pose = scaled(during, far);
    } else if (role === 'stuck') {
      const during = (t: number): Pose => {
        const p = at();
        for (const [i, [nx, ny]] of ([[-D, -D], [D, -D], [D, D], [-D, D]] as Pt[]).entries()) {
          // one corner after another strains; the glue will not have it
          const t1 = 2.4 + i * 0.55 + (n % 3) * 0.4;
          const burst = Math.max(0, Math.sin((t - t1) * 2.6));
          const k = t > t1 && t < END - 0.4 ? burst * (0.75 + 0.25 * Math.sin(t * 31)) : 0;
          if (k < 0.05) continue;
          const c = corner(nx, ny);
          p.curls.push({ nx, ny, s0: c[0] * nx + c[1] * ny - Math.min(14, Math.min(a.w, a.h) * 0.4) * k, r: 4.5, max: 1.9 * k });
          p.rot += 0.11 * Math.sin(t * 23 + i) * k;
        }
        return p;
      };
      stringsAt([[-D, -D], [D, -D], [D, D]], Infinity);
      player.pose = scaled(during, 1);
    } else if (role === 'taped') {
      const during = (t: number): Pose => {
        const p = at();
        const c = corner(0, 1);
        const on = ease(t, 2.6, 3.1) * (1 - ease(t, END - 1, END - 0.4));
        const flap = on * Math.max(0, 0.55 + 0.6 * Math.sin((t - 2.6) * 8) + 0.15 * Math.sin((t - 2.6) * 19));
        if (flap > 0.02) p.curls.push({ nx: 0, ny: 1, s0: c[1] - a.h * 0.28, r: Math.max(3, a.h * 0.12), max: 1.05 * flap });
        p.rot += 0.02 * on * Math.sin(t * 6);
        return p;
      };
      player.pose = scaled(during, 1);
    } else if (role === 'tape') {
      player.pose = () => home(hx, hy, z0 + 0.5);
      player.end = home(hx, hy, z0 + 0.5);
    } else {
      const way = hx > 0 ? -1 : 1;
      const path: Pt[] = [[hx, hy], [hx + way * 6, hy + 14], [hx + way * 24, hy + 18]];
      const during = (t: number): Pose => {
        const p = at();
        loosen(p, t, 2.6 + (n % 4) * 0.4, 3.8 + (n % 4) * 0.4, D, D);
        p.pitch = 0.8 * ease(t, 3.9, 4.3) * (1 - 0.4 * ease(t, 7.8, 8.3));
        walk(p, t, 4.5 + (n % 3) * 0.2, 7.6 + (n % 3) * 0.2, path, 9);
        return p;
      };
      footfalls(4.5, 7.6, path, 9);
      stringsAt([[D, D], [-D, D], [0, -1]], 24);
      player.pose = scaled(during, far);
    }
    if (few && role !== 'stuck' && role !== 'taped' && role !== 'tape' && !player.parent) player.pose = encore(player.pose, a.order);
    players.push(player);
  }
  return players;
}
