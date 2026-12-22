/**
 * Paper snowflakes that are folded, snipped and unfolded (pure: no DOM, store or GL).
 *
 * The square sheet is folded in half, in thirds and in half again into a 30 degree wedge (12 layers). The user's snips
 * are made once, in WEDGE coordinates (mm; x along the middle of the wedge from the tip of the fold, y across), and every
 * layer gets them through its own reflection, plus its own small slip (the layers never lie exactly on each other).
 * Unfolding samples the sheet (mm, centred, y down) back through those reflections; whatever is no longer joined is a
 * separate piece. Nothing is random: the same recipe always unfolds into the same pieces.
 */
import { rasterizeRings, traceMask, type Ring } from '../fonts/geom';
import { taskSkill } from '../model/skillTasks';
import { beyondHumanScale } from '../model/skill';
import type { Vec2 } from '../model/types';
import { hashSeed, Rng } from '../util/random';

export const SNOW_VERSION = 1;
export const MAX_SNIPS = 60;
export const MAX_SNIP_POINTS = 400;
/** Width of the line the blades leave (mm). */
const KERF_MM = 0.35;
/** Resolution of the unfolded sheet (px per mm): just over 300 dpi, so a thin bridge survives. */
export const UNFOLD_PPM = 12;
/** Resolution of the folded packet's cut mask (px per mm). */
export const WEDGE_PPM = 8;
/** Bits smaller than this (mm2) are crumbs and are swept away. */
const CRUMB_MM2 = 14;
export const MAX_PARTS = 24;

/** How far from a fold the layers can lie off each other fully (mm). */
const FOLD_GRIP_MM = 6;
const DEG = Math.PI / 180;
const TAN15 = Math.tan(15 * DEG);
/** Which way each of the twelve crease lines was folded: 1 up (mountain), 0 down (valley). */
export const CREASE_UP = [1, 0, 1, 1, 1, 0, 1, 1, 0, 0, 0, 1];
/** Where each layer lies in the folded stack (outer layers go further round the fold). */
const STACK = [5, 9, 3, 1, 7, 11, 10, 6, 0, 2, 8, 4];

/** One snip: the line the scissors really took (flat x,y pairs, wedge mm), and where they ran on past a corner. */
export interface Snip {
  p: number[];
  /** Short runs past a corner or the end of the line (each flat x,y pairs). */
  s?: number[][];
  /** The line goes right across the folded paper on its own: the offcut goes in the bin. */
  trim?: true;
}

export interface SnowRecipe {
  v: 1;
  /** The same for every piece cut from one sheet. */
  id: string;
  seed: number;
  /** Side of the square sheet (mm). */
  sizeMm: number;
  /** Ladder value of the hands that folded it (the layers' slip). */
  skill: number;
  snips: Snip[];
}

/** What a paper-shape layer stores: the recipe and which of the pieces it is. */
export interface SnowPiece extends SnowRecipe {
  part: number;
  /** Middle of this piece's box on the unfolded sheet (mm from the sheet's centre): keeps it in place when re-snipped. */
  at: [number, number];
}

// ---------------------------------------------------------------------------
// The scissors in a hand
// ---------------------------------------------------------------------------

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const round2 = (v: number) => Math.round(v * 100) / 100;

const flat = (pts: readonly Vec2[]): number[] => pts.flatMap((p) => [round2(p[0]), round2(p[1])]);
export const pairs = (f: readonly number[]): Vec2[] => {
  const out: Vec2[] = [];
  for (let i = 0; i + 1 < f.length; i += 2) out.push([f[i], f[i + 1]]);
  return out;
};

/** The polyline with points at most `step` apart along it (ends and sharp corners kept). */
function resample(pts: readonly Vec2[], step: number): Vec2[] {
  const out: Vec2[] = [pts[0]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let at = step - carry;
    while (at < d - 1e-9) {
      out.push([lerp(a[0], b[0], at / d), lerp(a[1], b[1], at / d)]);
      at += step;
    }
    carry = d - (at - step);
    if (i < pts.length - 1 && turnAt(pts, i) > 40 * DEG) {
      out.push(b);
      carry = 0;
    }
  }
  const last = pts[pts.length - 1];
  const tail = out[out.length - 1];
  if (Math.hypot(last[0] - tail[0], last[1] - tail[1]) > 1e-6) out.push(last);
  return out;
}

function turnAt(pts: readonly Vec2[], i: number): number {
  const a = pts[i - 1], b = pts[i], c = pts[i + 1];
  const u = Math.atan2(b[1] - a[1], b[0] - a[0]), v = Math.atan2(c[1] - b[1], c[0] - b[0]);
  return Math.abs(((v - u + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
}

/** Ramer-Douglas-Peucker: the corners the hand meant, without the jitter of the pointer. */
export function simplify(pts: readonly Vec2[], tol: number): Vec2[] {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = pts[a], dx = pts[b][0] - ax, dy = pts[b][1] - ay;
    const l = Math.hypot(dx, dy);
    let worst = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = l > 1e-9 ? Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / l : Math.hypot(pts[i][0] - ax, pts[i][1] - ay);
      if (d > worst) (worst = d), (at = i);
    }
    if (worst > tol && at > 0) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** How this maker's scissors behave (mm), from the skill model. All zero at God-like. */
export function scissorsHand(skill: number): { wanderMm: number; chordMm: number; runOnMm: number } {
  const curve = taskSkill(skill, 'scissors.curve').measures;
  const over = taskSkill(skill, 'scissors.insideCorner').faults.overcut;
  const human = beyondHumanScale(skill);
  return {
    wanderMm: curve.devRmsMm.value * 0.8,
    chordMm: Math.min(8, curve.facetMm.value * 0.5) * (human > 0 ? 1 : 0),
    runOnMm: over.sizeHi * Math.min(1, over.rate * 1.5),
  };
}

/** Is the point on the folded packet? `halfSide` = half the sheet's side (mm). */
export function onPacket(x: number, y: number, halfSide: number, room = 0): boolean {
  if (x <= -room || Math.abs(y) > x * TAN15 + room) return false;
  // every layer reaches at least half a side: only further out is it worth asking which
  if (x * x + y * y <= halfSide * halfSide) return true;
  return Math.hypot(x, y) <= packetRadius(Math.max(-15, Math.min(15, Math.atan2(y, x) / DEG)), halfSide) + room;
}

/** How far out the longest of the twelve layers reaches at this angle of the wedge (degrees, -15..15). */
export function packetRadius(phi: number, halfSide: number): number {
  let max = 0;
  for (let j = 0; j < 6; j++)
    for (const a of [60 * j + phi + 15, 60 * j + 45 - phi]) {
      const r = halfSide / Math.max(Math.abs(Math.cos(a * DEG)), Math.abs(Math.sin(a * DEG)));
      if (r > max) max = r;
    }
  return max;
}

/**
 * One snip: what the scissors make of the line the hand drew. A consequence of the line and the skill only: the same line
 * from the same hand is always the same cut.
 */
export function cutStroke(drawn: readonly Vec2[], skill: number, halfSide: number): Snip | null {
  let want = simplify(drawn, 0.25);
  if (want.length < 2) return null;
  let length = 0;
  for (let i = 1; i < want.length; i++) length += Math.hypot(want[i][0] - want[i - 1][0], want[i][1] - want[i - 1][1]);
  if (length < 1.5) return null;
  if (want.length > MAX_SNIP_POINTS / 2) want = simplify(want, 0.8);
  const trim = goesAcross(want, halfSide);
  const hand = scissorsHand(skill);
  const phase = (hashSeed('snip', round2(want[0][0]), round2(want[0][1]), round2(length)) % 1000) * 0.37;
  let got: Vec2[] = want.slice();
  if (hand.chordMm > 0.05) {
    const pts = resample(want, hand.chordMm);
    let s = 0;
    got = pts.map((p, i) => {
      if (i) s += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const l = Math.hypot(dx, dy) || 1;
      const off = hand.wanderMm * 1.4 * (Math.sin(s * 0.55 + phase) * 0.65 + Math.sin(s * 1.31 + phase * 2.3) * 0.35);
      return [p[0] - (dy / l) * off, p[1] + (dx / l) * off] as Vec2;
    });
  }
  // a cut that goes right across must still get right across: an end left just inside the paper is carried out of it
  if (trim) got = extendEnds(got, 2.5, halfSide);
  if (got.length > MAX_SNIP_POINTS) got = simplify(got, 0.3).slice(0, MAX_SNIP_POINTS);
  const runs: number[][] = [];
  if (hand.runOnMm > 0.15) {
    const run = (from: Vec2, before: Vec2, len: number) => {
      const dx = from[0] - before[0], dy = from[1] - before[1];
      const l = Math.hypot(dx, dy);
      if (l > 1e-6 && onPacket(from[0], from[1], halfSide)) runs.push(flat([from, [from[0] + (dx / l) * len, from[1] + (dy / l) * len]]));
    };
    const corners = simplify(want, 1.2);
    for (let i = 1; i < corners.length - 1; i++) {
      const t = turnAt(corners, i);
      if (t < 50 * DEG) continue;
      // the corner as the hand reached it: the nearest point of the line it really took
      let best = 0;
      got.forEach((p, k) => {
        if (Math.hypot(p[0] - corners[i][0], p[1] - corners[i][1]) < Math.hypot(got[best][0] - corners[i][0], got[best][1] - corners[i][1])) best = k;
      });
      const from = got[best];
      run(from, [from[0] - (corners[i][0] - corners[i - 1][0]), from[1] - (corners[i][1] - corners[i - 1][1])], hand.runOnMm);
    }
    if (got.length > 1) run(got[got.length - 1], got[Math.max(0, got.length - 3)], hand.runOnMm);
  }
  return { p: flat(got), ...(runs.length ? { s: runs } : {}), ...(trim ? { trim: true as const } : {}) };
}

/** The line carried on at both ends (with `halfSide`: only an end that was left inside the paper). */
function extendEnds(pts: readonly Vec2[], by: number, halfSide?: number): Vec2[] {
  if (pts.length < 2) return pts.slice();
  const ext = (a: Vec2, b: Vec2): Vec2[] => {
    if (halfSide !== undefined && !onPacket(a[0], a[1], halfSide)) return [];
    const dx = a[0] - b[0], dy = a[1] - b[1];
    const l = Math.hypot(dx, dy) || 1;
    return [[a[0] + (dx / l) * by, a[1] + (dy / l) * by]];
  };
  return [...ext(pts[0], pts[1]), ...pts, ...ext(pts[pts.length - 1], pts[pts.length - 2])];
}

// ---------------------------------------------------------------------------
// Masks
// ---------------------------------------------------------------------------

export interface WedgeMask {
  /** 255 = cut away. */
  data: Uint8Array;
  width: number;
  height: number;
  ppm: number;
  /** Wedge coordinates of pixel (0,0). */
  x0: number;
  y0: number;
}

function emptyWedge(halfSide: number, ppm: number): WedgeMask {
  const R = halfSide * Math.SQRT2;
  const x0 = -8, y0 = -Math.ceil(R * Math.sin(15 * DEG) + 8);
  const width = Math.ceil((R + 16) * ppm), height = Math.ceil(-2 * y0 * ppm);
  return { data: new Uint8Array(width * height), width, height, ppm, x0, y0 };
}

/** A thick line as one polygon per segment, with a square-ish end (each painted on its own, so they never cancel). */
function segmentRings(pts: readonly Vec2[], half: number): Ring[] {
  const out: Ring[] = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const l = Math.hypot(dx, dy);
    if (l < 1e-6) continue;
    const tx = (dx / l) * half, ty = (dy / l) * half;
    out.push([
      [a[0] - tx - ty, a[1] - ty + tx],
      [b[0] + tx - ty, b[1] + ty + tx],
      [b[0] + tx + ty, b[1] + ty - tx],
      [a[0] - tx + ty, a[1] - ty - tx],
    ]);
  }
  return out;
}

/** Paints a ring (wedge mm) into the mask (union). */
function paint(m: WedgeMask, ring: readonly Vec2[]): void {
  if (ring.length < 3) return;
  const pts: Ring = ring.map((p) => [(p[0] - m.x0) * m.ppm, (p[1] - m.y0) * m.ppm]);
  let ax = Infinity, ay = Infinity, bx = -Infinity, by = -Infinity;
  for (const [x, y] of pts) (ax = Math.min(ax, x)), (ay = Math.min(ay, y)), (bx = Math.max(bx, x)), (by = Math.max(by, y));
  const ox = Math.max(0, Math.floor(ax)), oy = Math.max(0, Math.floor(ay));
  const w = Math.min(m.width, Math.ceil(bx) + 1) - ox, h = Math.min(m.height, Math.ceil(by) + 1) - oy;
  if (w <= 0 || h <= 0) return;
  // (a ring that leaves the window: rasterizeRings holds x inside it, rows outside are dropped)
  const r = rasterizeRings([pts], w, h, ox, oy).data;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const v = r[j * w + i];
      const k = (j + oy) * m.width + i + ox;
      if (v > m.data[k]) m.data[k] = v;
    }
}

interface Labels {
  lab: Int32Array;
  /** Per label (1..), pixels. */
  area: number[];
}

/** 4-connected pieces of the pixels `solid` says are paper. */
function label(width: number, height: number, solid: Uint8Array): Labels {
  const lab = new Int32Array(width * height);
  const parent: number[] = [0];
  const find = (a: number): number => {
    while (parent[a] !== a) a = parent[a] = parent[parent[a]];
    return a;
  };
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const k = row + x;
      if (!solid[k]) continue;
      const left = x && solid[k - 1] ? find(lab[k - 1]) : 0;
      const up = y && solid[k - width] ? find(lab[k - width]) : 0;
      if (!left && !up) lab[k] = parent.push(parent.length) - 1;
      else if (left && up && left !== up) lab[k] = parent[Math.max(left, up)] = Math.min(left, up);
      else lab[k] = left || up;
    }
  }
  const map = new Int32Array(parent.length);
  const area: number[] = [0];
  for (let k = 0; k < lab.length; k++) {
    if (!lab[k]) continue;
    const r = find(lab[k]);
    if (!map[r]) map[r] = area.push(0) - 1;
    lab[k] = map[r];
    area[lab[k]]++;
  }
  return { lab, area };
}

const OFFCUT_ROOM_MM = 3.5;
const packets = new Map<string, Uint8Array>();
/** 1 where the folded packet is (for the mask's grid). */
export function packetPixels(m: WedgeMask, halfSide: number, room = 0): Uint8Array {
  const key = `${halfSide}:${m.ppm}:${room}`;
  let out = packets.get(key);
  if (out) return out;
  out = new Uint8Array(m.width * m.height);
  for (let j = 0; j < m.height; j++) {
    const y = m.y0 + (j + 0.5) / m.ppm;
    for (let i = 0; i < m.width; i++) if (onPacket(m.x0 + (i + 0.5) / m.ppm, y, halfSide, room)) out[j * m.width + i] = 1;
  }
  if (packets.size > 4) packets.clear();
  packets.set(key, out);
  return out;
}

function paperOf(m: WedgeMask, halfSide: number, room = 0): Uint8Array {
  const packet = packetPixels(m, halfSide, room);
  const out = new Uint8Array(packet.length);
  for (let i = 0; i < out.length; i++) out[i] = packet[i] && m.data[i] < 128 ? 1 : 0;
  return out;
}

const pieceCount = (l: Labels, ppm: number): number => l.area.filter((a) => a > 0.8 * ppm * ppm).length;

/** Does the line, on an uncut packet, part it in two? (Then the hand means to snip that off, not to lift a shape out.) */
export function goesAcross(want: readonly Vec2[], halfSide: number): boolean {
  const a = want[0], b = want[want.length - 1];
  if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 5) return false; // a loop is a hole
  const m = emptyWedge(halfSide, 3);
  for (const r of segmentRings(want, 0.6)) paint(m, r);
  return pieceCount(label(m.width, m.height, paperOf(m, halfSide)), m.ppm) > 1;
}

/**
 * What a line that goes right across parts from the sheet on its own is the offcut the crafter means to throw away (an
 * end, a notch, the point of the fold): all but the body of the sheet. Paper that comes loose only because two snips
 * met is nobody's offcut: it stays, as pieces of its own.
 *
 * The body is the part that reaches furthest from the middle of the sheet towards its edge (pixels weighted 1/r, so a
 * part counts by how much of the way out it covers, not by its area): snipping the end off keeps the inside, snipping
 * the point of the fold off keeps the outside.
 */
function paintOffcut(m: WedgeMask, line: readonly Vec2[], halfSide: number): void {
  const one: WedgeMask = { ...m, data: new Uint8Array(m.data.length) };
  // (the layers slip, so the offcut is taken a little beyond the packet's edges, and the cut reaches that far too)
  for (const r of segmentRings(extendEnds(line, OFFCUT_ROOM_MM * 2), KERF_MM / 2 + 0.6 / m.ppm)) paint(one, r);
  const parts = label(m.width, m.height, paperOf(one, halfSide, OFFCUT_ROOM_MM));
  const weight = new Float64Array(parts.area.length);
  for (let k = 0; k < parts.lab.length; k++) {
    const l = parts.lab[k];
    if (!l) continue;
    const r = Math.hypot(m.x0 + ((k % m.width) + 0.5) / m.ppm, m.y0 + (Math.floor(k / m.width) + 0.5) / m.ppm);
    if (r <= halfSide) weight[l] += 1 / Math.max(3, r);
  }
  let body = 1;
  for (let l = 2; l < weight.length; l++) if (weight[l] > weight[body]) body = l;
  for (let k = 0; k < parts.lab.length; k++) {
    const l = parts.lab[k];
    if (!l || l === body) continue;
    // (and its soft rim)
    for (const d of [0, -1, 1, -m.width, m.width]) if (k + d >= 0 && k + d < m.data.length) m.data[k + d] = 255;
  }
}

/** Cuts one snip into the mask. */
function applySnip(m: WedgeMask, snip: Snip, halfSide: number): void {
  const pts = pairs(snip.p);
  // a line that ends inside the paper takes out what lies between it and the straight line back to its start
  if (snip.trim) paintOffcut(m, pts, halfSide);
  else paint(m, pts);
  for (const r of segmentRings(pts, KERF_MM / 2)) paint(m, r);
  for (const s of snip.s ?? []) for (const r of segmentRings(pairs(s), KERF_MM / 2)) paint(m, r);
}

const wedgeCache: { key: string; snips: string[]; masks: WedgeMask[] }[] = [];

/** What has been cut away after all the snips. Masks of earlier snips are kept, so one more snip costs one. */
export function wedgeMask(sizeMm: number, snips: readonly Snip[], ppm = WEDGE_PPM): WedgeMask {
  const halfSide = sizeMm / 2;
  const key = `${sizeMm}:${ppm}`;
  const texts = snips.map((s) => JSON.stringify(s));
  let entry = wedgeCache.find((e) => e.key === key && (e.snips[0] ?? texts[0]) === texts[0]);
  if (!entry) {
    entry = { key, snips: [], masks: [] };
    wedgeCache.unshift(entry);
    wedgeCache.length = Math.min(wedgeCache.length, 3);
  }
  let same = 0;
  while (same < texts.length && entry.snips[same] === texts[same]) same++;
  entry.snips.length = same;
  entry.masks.length = same;
  let cur = same ? entry.masks[same - 1] : emptyWedge(halfSide, ppm);
  for (let n = same; n < texts.length; n++) {
    cur = { ...cur, data: cur.data.slice() };
    applySnip(cur, snips[n], halfSide);
    entry.snips.push(texts[n]);
    entry.masks.push(cur);
  }
  return cur;
}

// ---------------------------------------------------------------------------
// Unfolding
// ---------------------------------------------------------------------------

export interface Slip {
  dx: number;
  dy: number;
  turn: number;
}

/** How far each of the twelve layers lies off the others (by sector of the sheet). Nothing at God-like. */
export function layerSlip(seed: number, skill: number, sizeMm: number): Slip[] {
  const x = [0, 0.25, 0.5, 0.75, 1];
  const at = (ys: number[]) => {
    const i = Math.min(3, Math.max(0, Math.floor(skill / 0.25)));
    return lerp(ys[i], ys[i + 1], Math.min(1, Math.max(0, (skill - x[i]) / 0.25)));
  };
  const mm = at([2.4, 1.5, 0.6, 0.18, 0]) * Math.min(1, sizeMm / 160);
  const turn = at([0.045, 0.028, 0.008, 0.002, 0]);
  const rng = new Rng(hashSeed(seed, 'slip'));
  // the slip grows with the depth in the stack: outer layers go further round the fold
  return STACK.map((o) => ({ dx: (o / 11 - 0.5) * 2 * mm + rng.range(-0.25, 0.25) * mm, dy: rng.range(-0.5, 0.5) * mm, turn: rng.range(-1, 1) * turn }));
}

export interface FlakePart {
  /** Outlines and holes (even-odd), mm from the sheet's centre. */
  rings: Ring[];
  /** Box of the outline (mm from the sheet's centre). */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  areaMm2: number;
}

export interface Unfolded {
  /** Biggest first. */
  parts: FlakePart[];
  /** Bits too small to keep. */
  crumbs: number;
}

const unfoldCache = new Map<string, Unfolded>();
export const recipeKey = (r: SnowRecipe): string => `${r.seed}:${r.sizeMm}:${r.skill}:${JSON.stringify(r.snips)}`;

/** Affine sheet -> wedge for sector k (30 degrees each, from +x): u = a x + b y + e, v = c x + d y + f. */
export function sectorMap(k: number, slip: Slip): [number, number, number, number, number, number] {
  const t = -(30 * k + 15) * DEG;
  const c = Math.cos(t), s = Math.sin(t);
  // rotate the sector's middle onto the wedge's middle, mirror every other one (that is what folding does)
  const m = k % 2 ? -1 : 1;
  const ct = Math.cos(slip.turn), st = Math.sin(slip.turn);
  const a = c, b = -s, cc = m * s, d = m * c;
  return [ct * a - st * cc, ct * b - st * d, st * a + ct * cc, st * b + ct * d, slip.dx, slip.dy];
}

/** The sheet opened out again: the pieces it is in now. */
export function unfold(recipe: SnowRecipe): Unfolded {
  const key = recipeKey(recipe);
  const hit = unfoldCache.get(key);
  if (hit) return hit;
  const H = recipe.sizeMm / 2;
  const ppm = UNFOLD_PPM;
  const cut = wedgeMask(recipe.sizeMm, recipe.snips);
  const maps = layerSlip(recipe.seed, recipe.skill, recipe.sizeMm).map((s, k) => sectorMap(k, s));
  const true_ = maps.map((_, k) => sectorMap(k, { dx: 0, dy: 0, turn: 0 }));
  const N = Math.round(recipe.sizeMm * ppm);
  const cov = new Uint8Array(N * N);
  const solid = new Uint8Array(N * N);
  const { data, width, height } = cut;
  for (let j = 0; j < N; j++) {
    const y = (j + 0.5) / ppm - H;
    for (let i = 0; i < N; i++) {
      const x = (i + 0.5) / ppm - H;
      let turns = Math.atan2(y, x) / (30 * DEG);
      if (turns < 0) turns += 12;
      const k = Math.floor(turns) % 12;
      const m = maps[k], z = true_[k];
      // at a fold the two layers are one piece of paper, so a cut there meets itself: the slip only opens up away from it
      const in_ = turns - Math.floor(turns);
      const w = Math.min(1, (Math.min(in_, 1 - in_) * 30 * DEG * Math.hypot(x, y)) / FOLD_GRIP_MM);
      const wx = z[0] * x + z[1] * y, wy = z[2] * x + z[3] * y;
      const fx = (wx + w * (m[0] * x + m[1] * y + m[4] - wx) - cut.x0) * cut.ppm - 0.5;
      const fy = (wy + w * (m[2] * x + m[3] * y + m[5] - wy) - cut.y0) * cut.ppm - 0.5;
      let gone = 0;
      if (fx >= 0 && fy >= 0 && fx < width - 1 && fy < height - 1) {
        const ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy, o = iy * width + ix;
        const a = data[o] + (data[o + 1] - data[o]) * tx;
        const b = data[o + width] + (data[o + width + 1] - data[o + width]) * tx;
        gone = a + (b - a) * ty;
      }
      const v = 255 - gone;
      cov[j * N + i] = v;
      if (v > 127.5) solid[j * N + i] = 1;
    }
  }
  const { lab, area } = label(N, N, solid);
  const order = area.map((a, id) => ({ a, id })).filter((c) => c.a >= CRUMB_MM2 * ppm * ppm).sort((p, q) => q.a - p.a);
  const keep = order.slice(0, MAX_PARTS);
  const box = new Map(keep.map((c) => [c.id, [N, N, 0, 0]]));
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const b = box.get(lab[j * N + i]);
      if (!b) continue;
      if (i < b[0]) b[0] = i;
      if (j < b[1]) b[1] = j;
      if (i > b[2]) b[2] = i;
      if (j > b[3]) b[3] = j;
    }
  const parts: FlakePart[] = keep.map((c) => {
    const [ax, ay, bx, by] = box.get(c.id)!;
    const w = bx - ax + 3, h = by - ay + 3;
    const mask = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) {
      const y = j + ay - 1;
      if (y < 0 || y >= N) continue;
      for (let i = 0; i < w; i++) {
        const x = i + ax - 1;
        if (x < 0 || x >= N) continue;
        const o = y * N + x;
        // its own pixels, and the soft rim that belongs to nobody
        if (lab[o] === c.id || !lab[o]) mask[j * w + i] = cov[o];
      }
    }
    const rings = traceMask({ width: w, height: h, data: mask }, 127.5, 0.7).map((r) => r.map(([x, y]) => [(x + ax - 1) / ppm - H, (y + ay - 1) / ppm - H] as Vec2));
    return { rings, x0: ax / ppm - H, y0: ay / ppm - H, x1: (bx + 1) / ppm - H, y1: (by + 1) / ppm - H, areaMm2: c.a / (ppm * ppm) };
  });
  const out: Unfolded = { parts, crumbs: area.length - 1 - parts.length };
  unfoldCache.set(key, out);
  if (unfoldCache.size > 6) unfoldCache.delete(unfoldCache.keys().next().value!);
  return out;
}

// ---------------------------------------------------------------------------
// Surprise me
// ---------------------------------------------------------------------------

/** A handful of lines a practised crafter might draw: a shaped end, notches in both folds, a hole or two. */
export function surpriseStrokes(seed: number, sizeMm: number): Vec2[][] {
  const rng = new Rng(hashSeed(seed, 'surprise'));
  const H = sizeMm / 2;
  const out: Vec2[][] = [];
  const edge = (x: number, side: number, outMm = 0): Vec2 => [x, side * (x * TAN15 + outMm)];
  const end = H * rng.range(0.86, 0.98);
  const half = end * TAN15;
  const shape = rng.int(0, 2);
  // the end: a point, a dome or a fish tail, from one fold to the other
  if (shape === 0) out.push([edge(end * 0.72, -1, 3), [end, -half * 0.12], [end * 1.04, 0], [end, half * 0.1], edge(end * 0.8, 1, 3)]);
  else if (shape === 1) out.push([edge(end * 0.84, -1, 3), [end * 0.97, -half * 0.55], [end, 0], [end * 0.97, half * 0.55], edge(end * 0.84, 1, 3)]);
  else out.push([edge(end, -1, 3), [end * 0.97, -half * 0.5], [end * 0.8, 0], [end * 0.97, half * 0.5], edge(end, 1, 3)]);
  // notches, taking turns on the two folds so they pass each other without meeting
  let side = rng.chance(0.5) ? 1 : -1;
  let x = H * rng.range(0.24, 0.3);
  while (x < end * 0.64) {
    const w = H * rng.range(0.06, 0.1);
    const deep = x * TAN15 * rng.range(0.7, 1.15);
    const lean = w * rng.range(0, 0.3);
    const tip: Vec2 = [x + w / 2 + lean, side * (x * TAN15 - deep)];
    if (rng.chance(0.3)) out.push([edge(x, side, 3), [tip[0] - w * 0.55, tip[1] + side * deep * 0.3], tip, [tip[0] + w * 0.2, tip[1] + side * deep * 0.45], edge(x + w, side, 3)]);
    else out.push([edge(x, side, 3), tip, edge(x + w, side, 3)]);
    x += w + H * rng.range(0.045, 0.07);
    side = -side;
  }
  // the tip of the fold: a little star-shaped hole in the middle
  if (rng.chance(0.75)) {
    const r = H * rng.range(0.08, 0.15);
    out.push([edge(r, -1, 3), [r * rng.range(0.45, 1.1), 0], edge(r, 1, 3)]);
  }
  return out;
}

/** Surprise me: the strokes, cut by this maker's hand. */
export function surpriseSnips(seed: number, sizeMm: number, skill: number): Snip[] {
  return surpriseStrokes(seed, sizeMm).flatMap((s) => cutStroke(s, skill, sizeMm / 2) ?? []);
}

/** A recipe read from a file (never trusted): undefined when it is not one this version can read. */
export function normalizeSnow(raw: unknown): SnowPiece | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown, d: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
  if (r.v !== SNOW_VERSION || !Array.isArray(r.snips)) return undefined;
  const line = (v: unknown): number[] => (Array.isArray(v) ? v.slice(0, MAX_SNIP_POINTS * 2).map((n) => num(n, 0, -600, 600)) : []);
  const snips: Snip[] = [];
  for (const s of r.snips.slice(0, MAX_SNIPS)) {
    const o = (s ?? {}) as Record<string, unknown>;
    const p = line(o.p);
    if (p.length < 4) continue;
    const runs = Array.isArray(o.s) ? o.s.slice(0, 40).map(line).filter((q) => q.length >= 4) : [];
    snips.push({ p, ...(runs.length ? { s: runs } : {}), ...(o.trim === true ? { trim: true as const } : {}) });
  }
  const at = Array.isArray(r.at) ? r.at : [];
  return {
    v: SNOW_VERSION,
    id: typeof r.id === 'string' ? r.id.slice(0, 60) : 'snow',
    seed: num(r.seed, 1, 0, 0xffffffff) >>> 0,
    sizeMm: num(r.sizeMm, 120, 30, 250),
    skill: num(r.skill, 0.5, 0, 1),
    snips,
    part: Math.floor(num(r.part, 0, 0, MAX_PARTS - 1)),
    at: [num(at[0], 0, -300, 300), num(at[1], 0, -300, 300)],
  };
}
