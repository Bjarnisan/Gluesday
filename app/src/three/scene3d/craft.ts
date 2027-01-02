/**
 * Craft box things (button, eyes, yarn, cotton wool) as solids. Each comes as a relief (craftbox/sprites.ts: top and underside per
 * pixel, colour, normals); here that relief gets a closed mesh of its own, standing on what lies under it, and keeps its pictures as a
 * skin. What is too thin to have a body (loose fibres, glue that squeezed out) is a second, see-through mesh: the 'fuzz'.
 */
import { sdfFromCoverageSteps } from '../../geometry/edt';
import { marchingSquares } from '../../geometry/contour';
import type { Ring } from '../../geometry/polygon';
import type { Sprite } from '../../craftbox/canvas';
import type { CraftLayer } from '../../model/types';
import { hashSeed } from '../../util/random';
import { cleanRings, triangulateSheet } from './triangulate';
import type { Grid } from './heightfield';
import type { Skin3D, Solid3D } from './types';
import { eyePair } from '../../craftbox/model';
import { pomLookOf } from '../../craftbox/pomSprite';
import type { HandleLook } from '../../craftbox/handle';
import { handleSolids } from './handle';
import { linear, pomSolids } from './pom';
import { PRESSED, cottonGround, cottonSolids } from './cotton';
import type { CottonLook } from '../../craftbox/cotton';
import type { StrandOf } from '../../craftbox/strandOf';
import { strandSolids } from './strand';
import { stemSolids } from './stem';

/** Air under a thing, mm (as under glue). */
const AIR_MM = 0.012;
/** A mend in gold fills its crack: next to no air under it, its rim level with the paper, and its sides go on down into it. */
const FLUSH_MM = 0.003, INTO_MM = 0.02;
/** Glue beside a thing that stands on a pom-pom goes no further down than this. */
const OFF_BALL_MM = 0.7;
/** Wool has no outline: its mesh goes on to where next to nothing of it is left. */
const WOOL_FROM = 0.1;
/** A wall looks as the thing does this far inside its outline (the outermost pixels are half card). */
const RIM_MM = 0.18;

/**
 * The mesh of the post's marks, mm: each corner of it rests on the highest spot within one step, so that no triangle dips
 * into a piece it lies across (the ink floats that far past the edge, which straight from above cannot be seen).
 */
const POST_STEP_MM = 1.2;

type Part = Skin3D['part'];

/** One mesh over the sprite, flat, before it is put down. */
interface Plan {
  part: Part;
  /** Per vertex: place in sprite px (y down), uv, top and underside (mm above what it stands on, at scale 1), slope of the top per mm (y down). */
  px: Float32Array;
  uv: Float32Array;
  top: Float32Array;
  bot: Float32Array;
  slope: Float32Array;
  /** Triangles seen from above, counter-clockwise with y UP. */
  index: Uint32Array;
  /** Outline edges, the thing on the left (y up). */
  rim: Uint32Array;
}

interface Relief {
  plans: Plan[];
  /** RGBA8: gloss, roughness, how much of the pixel belongs to the body, height of the top / topMm. */
  surface: Uint8Array;
  topMm: number;
  color: [number, number, number];
  /** Placed last time. */
  last?: { key: string; solids: Solid3D[] };
}

/** So many px of a picture are gone through at once. */
const PAUSE_PX = 120_000;
const reliefs = new WeakMap<Sprite, Map<string, Relief>>();

/** Dried glue beside a thing: glossy, never more than about a third covering. */
const isGlue = (s: Sprite, i: number): boolean => s.geo[4 * i + 2] > 0.6 && s.alb[4 * i + 3] < 115;

function blur(a: Float32Array, w: number, h: number, r: number): Float32Array {
  if (r < 1) return a;
  const pass = (src: Float32Array, n: number, lines: number, step: number, line: number) => {
    const out = new Float32Array(src.length);
    for (let j = 0; j < lines; j++) {
      let sum = 0;
      for (let k = 0; k <= r && k < n; k++) sum += src[j * line + k * step];
      for (let i = 0; i < n; i++) {
        out[j * line + i * step] = sum / (2 * r + 1);
        if (i + r + 1 < n) sum += src[j * line + (i + r + 1) * step];
        if (i - r >= 0) sum -= src[j * line + (i - r) * step];
      }
    }
    return out;
  };
  return pass(pass(a, w, h, 1, w), h, w, w, 1);
}

/** Top and underside round a point: means over the covered pixels within r (`grow`: or as near as there are any), so an edge keeps its height. */
function heightAt(s: Sprite, x: number, y: number, r: number, own: (i: number) => number, grow = true): [number, number] | null {
  for (let R = r; R < r + (grow ? 8 : 1); R += 2) {
    let n = 0, top = 0, bot = 0;
    for (let j = Math.max(0, Math.floor(y - R)); j <= Math.min(s.h - 1, y + R); j++)
      for (let i = Math.max(0, Math.floor(x - R)); i <= Math.min(s.w - 1, x + R); i++) {
        const k = j * s.w + i;
        const w = own(k);
        n += w;
        top += w * s.geo[4 * k];
        bot += w * s.geo[4 * k + 1];
      }
    if (n > 0.2) return [top / n, bot / n];
  }
  return null;
}

/** (a thing's relief takes a second or more: it is worked out in parts, craftSolidsSteps) */
function* finish(s: Sprite, part: Part, px: number[], index: Uint32Array, rim: Uint32Array, r: number, pxMm: number, own: (i: number) => number, at = (x: number, y: number): [number, number] => [x, y]): Generator<void, Plan> {
  const n = px.length / 2;
  const p: Plan = { part, px: Float32Array.from(px), uv: new Float32Array(2 * n), top: new Float32Array(n), bot: new Float32Array(n), slope: new Float32Array(2 * n), index, rim };
  for (let i = 0; i < n; i++) {
    if (i % 128 === 127) yield;
    // (the look and height of an outline are those just inside it)
    const [x, y] = at(px[2 * i], px[2 * i + 1]);
    const [t, b] = heightAt(s, x, y, r, own) ?? [0, 0];
    p.uv[2 * i] = x / s.w;
    p.uv[2 * i + 1] = y / s.h;
    p.bot[i] = b;
    p.top[i] = Math.max(t, b + 0.02);
    const e = Math.max(1, 1.5 * r);
    // (beside the thing there is no height: one-sided there)
    const slope = (dx: number, dy: number) => {
      const p1 = heightAt(s, x + dx, y + dy, r, own, false), p0 = heightAt(s, x - dx, y - dy, r, own, false);
      return p1 || p0 ? (((p1 ? p1[0] : t) - (p0 ? p0[0] : t)) / (e * ((p1 ? 1 : 0) + (p0 ? 1 : 0)))) * pxMm : 0;
    };
    p.slope[2 * i] = slope(e, 0);
    p.slope[2 * i + 1] = slope(0, e);
  }
  return p;
}

/** The solid part: its outline, meshed. `body` = coverage of it per pixel, `iso` = where it ends. */
function* bodyPlan(s: Sprite, body: Float32Array, iso: number, pxMm: number, spacing: number, flush: boolean): Generator<void, Plan | null> {
  const { w, h } = s;
  const cov = Float32Array.from(body, (v) => Math.min(1, Math.max(0, (v - iso) * 4 + 0.5)));
  yield;
  const rings = marchingSquares(body, w, h, iso).map((r) => r.map(([x, y]) => [x / pxMm, -y / pxMm] as [number, number]) as Ring);
  yield;
  const clean = cleanRings(rings, 0.02, 0.15);
  if (!clean.length) return null;
  yield;
  const sdf = yield* sdfFromCoverageSteps(cov, w, h);
  yield;
  const dist = (x: number, y: number) => {
    const fx = Math.min(w - 1.001, Math.max(0, x - 0.5)), fy = Math.min(h - 1.001, Math.max(0, y - 0.5));
    const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, k = j * w + i;
    return ((sdf[k] * (1 - u) + sdf[k + 1] * u) * (1 - v) + (sdf[k + w] * (1 - u) + sdf[k + w + 1] * u) * v) / pxMm;
  };
  let area = 0;
  for (const v of cov) area += v;
  const wide = Math.max(spacing, Math.sqrt(area / (pxMm * pxMm) / 9000));
  const tri = triangulateSheet(clean, wide, (x, y) => dist(x * pxMm, -y * pxMm));
  if (!tri) return null;
  yield;
  const px = Array.from(tri.xy, (v, k) => (k % 2 ? -v : v) * pxMm);
  const r = Math.max(1, 0.35 * wide * pxMm);
  const made = yield* finish(s, 'body', px, tri.index, tri.boundary, r, pxMm, (i) => cov[i], (x, y) => {
    // step off the outline, inwards
    const d = dist(x, y);
    if (flush || d > RIM_MM) return [x, y];
    const e = 0.3 * pxMm;
    const gx = dist(x + e, y) - dist(x - e, y), gy = dist(x, y + e) - dist(x, y - e);
    const l = Math.hypot(gx, gy);
    return l > 1e-6 ? [x + (gx / l) * (RIM_MM - d) * pxMm, y + (gy / l) * (RIM_MM - d) * pxMm] : [x, y];
  });
  if (flush) for (const i of made.rim) made.top[i] = 0;
  return made;
}

/** Fibres and glue: a see-through sheet over every patch that has any, at their height. */
function* fuzzPlan(s: Sprite, mask: (i: number) => number, pxMm: number, step: number): Generator<void, Plan | null> {
  const g = Math.max(2, Math.round(step * pxMm));
  const nx = Math.ceil(s.w / g), ny = Math.ceil(s.h / g);
  const px: number[] = [], index: number[] = [];
  const node = new Map<number, number>();
  const at = (i: number, j: number) => {
    const k = j * (nx + 1) + i;
    let v = node.get(k);
    if (v === undefined) {
      node.set(k, (v = px.length / 2));
      px.push(Math.min(s.w, i * g), Math.min(s.h, j * g));
    }
    return v;
  };
  const own = (i: number) => (s.alb[4 * i + 3] / 255) * (1 - mask(i));
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      let any = false;
      for (let y = j * g; y < Math.min(s.h, (j + 1) * g) && !any; y++) for (let x = i * g; x < Math.min(s.w, (i + 1) * g); x++) if (own(y * s.w + x) > 0.02) {
        any = true;
        break;
      }
      if (!any) continue;
      const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      index.push(a, c, b, a, d, c);
    }
  if (!index.length) return null;
  return yield* finish(s, 'fuzz', px, Uint32Array.from(index), new Uint32Array(0), 0.6 * g, pxMm, own);
}

const toLinear = (v: number): number => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)), LIN = Float64Array.from({ length: 256 }, (_, i) => toLinear(i / 255));

function* reliefOf(s: Sprite, craft: CraftLayer['craft'], pxMm: number, flush: boolean, pom: boolean): Generator<void, Relief> {
  const key = `${craft}|${pom}|${pxMm.toFixed(3)}`;
  let all = reliefs.get(s);
  if (!all) reliefs.set(s, (all = new Map()));
  const hit = all.get(key);
  if (hit) return hit;
  const wool = craft === 'cotton';
  const n = s.w * s.h;
  let body = new Float32Array(n);
  // (of a mend, only the glossy gold and lacquer stand up: the torn lips beside them are a film on the card)
  // (the marks of the post are all film: ink and dirt have no body)
  for (let i = 0; i < n; i++) {
    if (i % PAUSE_PX === PAUSE_PX - 1) yield;
    body[i] = craft === 'post' || isGlue(s, i) || (craft === 'gold' && s.geo[4 * i + 2] < 0.5) ? 0 : s.alb[4 * i + 3] / 255;
  }
  // (single fibres and the frayed ends of yarn have no body)
  if ((s.drape || wool) && !pom) for (let k = 0; k < 2; k++, yield) body = blur(body, s.w, s.h, Math.round(0.25 * pxMm)) as Float32Array<ArrayBuffer>;
  const iso = wool ? WOOL_FROM : 0.5;
  // (a pom-pom is a body of its own, pom.ts: of its relief only the glue beside it is wanted)
  const solid = pom ? null : yield* bodyPlan(s, body, iso, pxMm, craft === 'cotton' ? 0.6 : craft === 'yarn' ? 0.3 : flush ? 0.25 : 0.4, flush);
  const mask = (i: number) => (pom ? (isGlue(s, i) ? 0 : 1) : solid ? Math.min(1, Math.max(0, (body[i] - iso) * (wool ? 40 : 6) + 0.5)) : 0);
  yield;
  const fuzz = yield* fuzzPlan(s, mask, pxMm, craft === 'post' ? POST_STEP_MM : 0.6);
  const surface = new Uint8Array(4 * n);
  let topMm = 0.01;
  for (let i = 0; i < n; i++) if (s.geo[4 * i] > topMm) topMm = s.geo[4 * i];
  const sum = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    if (i % PAUSE_PX === PAUSE_PX - 1) yield;
    const m = mask(i);
    surface[4 * i] = Math.round(255 * Math.min(1, s.geo[4 * i + 2]));
    surface[4 * i + 1] = Math.round(255 * Math.min(1, s.geo[4 * i + 3]));
    surface[4 * i + 2] = Math.round(255 * m);
    surface[4 * i + 3] = Math.round((255 * s.geo[4 * i]) / topMm);
    for (let k = 0; k < 3; k++) sum[k] += m * LIN[s.alb[4 * i + k]];
    sum[3] += m;
  }
  const made: Relief = { plans: [fuzz, solid].filter((p) => !!p), surface, topMm, color: sum.slice(0, 3).map((v) => (sum[3] ? v / sum[3] : 0.8)) as Relief['color'] };
  all.set(key, made);
  return made;
}

export interface CraftSite {
  layer: CraftLayer;
  sprite: Sprite;
  /** Changes with the sprite. */
  spriteVersion: string;
  /** Sprite px (y down, from the layer's origin) -> world: (a x + c y + e, b x + d y + f). */
  at: readonly [number, number, number, number, number, number];
  /** Height of what lies under a world point. */
  ground: (X: number, Y: number) => number;
  /** Changes with what lies under the thing. */
  version: string;
  /** There is a pom-pom on the card: glue beside a thing that stands on it does not hang down its side. */
  onBall?: boolean;
  /** For a photo: as fine as it gets. */
  photo?: boolean;
  /** Pom-pom: how good the hand was that glued it on, 0..1. */
  skill?: number;
  /** Canvas px to a mm. */
  pxPerMm?: number;
  /** Cotton wool that is a body of its own (cotton.ts); null or absent: its relief. */
  cotton?: CottonLook | null;
  /** A pipe cleaner that stands up: how it was bent. */
  handle?: HandleLook;
  /** Cord or wool with paper glued on over it: what is left of its height at a spot of the card (craftbox/underPaper.ts). */
  low?: (X: number, Y: number) => number;
  /** Cord, wool (strand.ts) or a pipe cleaner that lies (stem.ts) as a round body: its line and kind, where there is card under it, and how that is bent. */
  strand?: StrandOf & { on(X: number, Y: number): boolean; lies(X: number, Y: number): number };
}

const stood = new WeakMap<Sprite, { key: string; solids: Solid3D[] }>();
/** A handle has nothing to do with its picture: it is a body of its own, held by its holes, with no glue. */
function standing(site: CraftSite, look: HandleLook, size: number): Solid3D[] {
  const key = [...site.at, site.layer.color, site.layer.yarn, site.version, !!site.photo, JSON.stringify(look)].join('|'), had = stood.get(site.sprite);
  if (had?.key === key) return had.solids;
  // (the ground at its two holes: the higher one)
  const [a, b, c, d, e, f] = site.at, k = size / Math.hypot(a, b), ground = ([x, y]: readonly [number, number]): number => site.ground(k * (a * x + c * y) + e, k * (b * x + d * y) + f);
  const solids = handleSolids(site, look, Math.max(ground(look.a), ground(look.b)), size, String(hashSeed(key)));
  stood.set(site.sprite, { key, solids });
  return solids;
}

/** Highest point of what the thing rests on: craftPass.ts restMm(). */
function restOf(site: CraftSite, size: number): number {
  const { e, f, reach } = { e: site.at[4], f: site.at[5], reach: (site.layer.craft === 'eyes' ? 1 : 0.25) * site.layer.sizeMm * size };
  let h = site.ground(e, f);
  for (let k = 0; k < 4; k++) {
    const a = k * (Math.PI / 2) + Math.PI / 4;
    h = Math.max(h, site.ground(e + Math.cos(a) * reach, f + Math.sin(a) * reach));
  }
  return h;
}

/** How steeply an eye can lean on the edge of what is under it. */
const LEANS = 0.3;
/** One of a pair of googly eyes: its middle in the sprite (px), and the plane its back lies in, over its middle (world: z = c + a X + b Y). */
interface Eye { px: readonly [number, number]; X: number; Y: number; a: number; b: number; c: number }
/** Each of the two lies on what is under it (CraftLayer.bodyV), leaning where that is an edge. Null: a pair of before, one stiff thing. */
function eyesOf(site: CraftSite, size: number): Eye[] | null {
  const { layer, at: [a, b, c, d, e, f] } = site;
  if (layer.craft !== 'eyes' || !layer.bodyV) return null;
  const k = size / Math.hypot(a, b);
  return eyePair(layer.sizeMm, site.skill ?? 1, layer.seed >>> 0).map((p): Eye => {
    const px = [p.x * k, p.y * k] as const, X = a * px[0] + c * px[1] + e, Y = b * px[0] + d * px[1] + f, r = p.r * size;
    const spots = [[0, 0], ...[0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].flatMap((far) => Array.from({ length: 16 }, (_, i) => [far * r * Math.cos(i * 0.3927), far * r * Math.sin(i * 0.3927)]))].map(([x, y]) => [x, y, site.ground(X + x, Y + y)]);
    // (the lowest it can come to rest: nothing under it comes up through it)
    const over = (u: number, v: number): number => { let m = -Infinity; for (const [x, y, z] of spots) m = Math.max(m, z - u * x - v * y); return m; };
    const best = (g: (t: number) => number): number => { let lo = -LEANS, hi = LEANS; for (let i = 0; i < 24; i++) { const p0 = lo + (hi - lo) * 0.382, p1 = lo + (hi - lo) * 0.618; if (g(p0) > g(p1)) lo = p0; else hi = p1; } return (lo + hi) / 2; };
    const along = (u: number): number => best((v) => over(u, v)), u = best((t) => over(t, along(t))), v = along(u), flat = over(0, 0), c0 = over(u, v);
    return flat - c0 < 0.02 ? { px, X, Y, a: 0, b: 0, c: flat } : { px, X, Y, a: u, b: v, c: c0 };
  });
}
const nearer = (eyes: readonly Eye[], x: number, y: number): Eye => eyes.reduce((m, q) => (Math.hypot(x - q.px[0], y - q.px[1]) < Math.hypot(x - m.px[0], y - m.px[1]) ? q : m));

/** The colour of a strand as it is painted, all over, linear: what its body is in. */
function meanOf(s: Sprite): [number, number, number] {
  const sum = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < s.w * s.h; i += 7) if (s.alb[4 * i + 3] > 200 && !isGlue(s, i)) { for (let k = 0; k < 3; k++) sum[k] += LIN[s.alb[4 * i + k]]; n++; }
  return sum.map((v) => (n ? v / n : 0.8)) as [number, number, number];
}

/** The thing standing on the card; empty when there is nothing to see of it. */
export function craftSolids(site: CraftSite): Solid3D[] {
  const work = craftSolidsSteps(site);
  for (;;) {
    const r = work.next();
    if (r.done) return r.value;
  }
}

/** craftSolids() in small parts, for a page that has to answer in between. The same solids. */
export function* craftSolidsSteps(site: CraftSite): Generator<void, Solid3D[]> {
  const { layer, sprite: s, at: [a, b, c, d, e, f] } = site;
  const size = Math.abs(layer.transform.scale);
  const mmPx = Math.hypot(a, b);
  if (!(mmPx > 0) || !(size > 0)) return [];
  if (site.handle) return standing(site, site.handle, size);
  // (burnt: what the fire left of it is in its picture only; but a ball made since stays one)
  const fire = layer.craft === 'pompom' && layer.bodyV === 1 && layer.burn && site.pxPerMm ? { map: layer.burn, pxPerMm: site.pxPerMm } : undefined, ball = layer.craft === 'pompom' && (!layer.burn || !!fire), wad = site.cotton ?? null, flush = !!layer.mend, relief = yield* reliefOf(s, layer.craft, size / mmPx, flush, ball || !!wad || !!site.strand);
  const opacity = layer.opacity ?? 1;
  const key = [site.spriteVersion, ...site.at, size, opacity, site.version, ...(site.photo && (layer.craft === 'pompom' || wad) ? ['photo'] : []), ...(site.strand ? [site.strand.look.tuft ? 'full' : 'round'] : []), ...(layer.craft === 'eyes' && layer.bodyV === 2 ? ['clear'] : [])].join('|');
  if (relief.last?.key === key) return relief.last.solids;
  const rest = restOf(site, size), eyes = eyesOf(site, size);
  const flip = a * -d - b * -c < 0;
  // unit directions of the sprite's axes in the world
  const [ux, uy, vx, vy] = [a / mmPx, b / mmPx, c / Math.hypot(c, d), d / Math.hypot(c, d)];
  const r = layer.craft === 'post' ? POST_STEP_MM : 0.4;
  const round = layer.craft === 'post' ? [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]] : [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const under = (X: number, Y: number) => {
    let g = site.ground(X, Y);
    for (const [i, j] of round) g = Math.max(g, site.ground(X + i * r, Y + j * r));
    return g;
  };
  /** A mend is filled up to what stands beside it: a short slope at every step, not a cliff. */
  const filled = (X: number, Y: number, steep: number) => {
    let g = site.ground(X, Y);
    for (const q of [0.15, 0.3, 0.5, 0.75, 1.05]) for (let k = 0; k < 8; k++) g = Math.max(g, site.ground(X + q * Math.cos(k * 0.7854), Y + q * Math.sin(k * 0.7854)) - steep * Math.max(0, q - 0.15));
    return g;
  };
  const version = String(hashSeed(key));
  const body = ball ? yield* pomSolids(site, pomLookOf({ sizeMm: layer.sizeMm, seed: layer.seed, skill: site.skill ?? 1, pom: layer.pom, fire }), rest + AIR_MM, size, version) : wad ? yield* cottonSolids(site, wad, size, version) : site.strand ? yield* (site.strand.look.pipe === undefined ? strandSolids : stemSolids)({ strand: site.strand, id: layer.id, layerId: layer.id, color: site.strand.look.pipe === undefined ? meanOf(s) : linear(layer.color), opacity, version, ground: (x, y) => (site.strand!.on(x, -y) ? site.ground(x, -y) : 0) - site.strand!.lies(x, -y), lies: (x, y) => site.strand!.lies(x, -y) }) : [];
  yield;
  const topZ = (z: number) => z + relief.topMm * size;
  const solids = relief.plans.map((p): Solid3D => {
    const rim = flush ? new Set(p.rim) : null;
    const n = p.top.length, m = p.index.length, nr = p.rim.length / 2;
    const hollow = p.part === 'fuzz';
    const position = new Float32Array(3 * (2 * n + 4 * nr)), normal = new Float32Array(position.length), uv = new Float32Array(2 * (2 * n + 4 * nr));
    let most = 0;
    for (let i = 0; i < n; i++) {
      const x = p.px[2 * i] + s.x0, y = p.px[2 * i + 1] + s.y0;
      const X = a * x + c * y + e, Y = b * x + d * y + f;
      const eye = eyes && !hollow ? nearer(eyes, x, y) : null;
      // glue lies on what is there; so does a thing that drapes; a stiff one rests on the highest spot
      const base = (flush && !hollow ? filled(X, Y, rim!.has(i) ? 2.2 : 0.9) : s.drape || hollow ? under(X, Y) : eye ? eye.c + eye.a * (X - eye.X) + eye.b * (Y - eye.Y) : rest) + (flush ? FLUSH_MM : AIR_MM);
      most = Math.max(most, base);
      const k = site.low && !hollow ? site.low(X, Y) : 1, tall = size * k;
      const zt = base + p.top[i] * tall, zb = flush && !hollow ? site.ground(X, Y) - INTO_MM : hollow ? Math.max(base - 0.5 * AIR_MM, zt - 0.05) : base + p.bot[i] * tall;
      position.set([X, Y, zt], 3 * i);
      position.set([X, Y, Math.min(zb, zt - 0.004)], 3 * (n + i));
      const sx = p.slope[2 * i] * k, sy = p.slope[2 * i + 1] * k;
      const l = 1 / Math.hypot(sx, sy, 1);
      normal.set([-(sx * ux + sy * vx) * l, -(sx * uy + sy * vy) * l, l], 3 * i);
      normal[3 * (n + i) + 2] = -1;
      if (eye && (eye.a || eye.b)) {
        // (it leans: it looks that way)
        const gx = sx * ux + sy * vx + eye.a, gy = sx * uy + sy * vy + eye.b, m = 1 / Math.hypot(gx, gy, 1), q = 1 / Math.hypot(eye.a, eye.b, 1);
        normal.set([-gx * m, -gy * m, m], 3 * i);
        normal.set([eye.a * q, eye.b * q, -q], 3 * (n + i));
      }
      uv.set(p.uv.subarray(2 * i, 2 * i + 2), 2 * i);
      uv.set(p.uv.subarray(2 * i, 2 * i + 2), 2 * (n + i));
    }
    const index = new Uint32Array(2 * m + 6 * nr);
    for (let t = 0; t < m; t += 3) {
      const [i, j, k] = [p.index[t], p.index[t + 1], p.index[t + 2]];
      if (site.onBall && hollow && Math.min(position[3 * i + 2], position[3 * j + 2], position[3 * k + 2]) < rest - OFF_BALL_MM) continue;
      index.set(flip ? [i, k, j] : [i, j, k], t);
      index.set(flip ? [n + i, n + j, n + k] : [n + i, n + k, n + j], m + 6 * nr + t);
    }
    // walls between the two rims, rounded along the outline
    const nx = new Float32Array(n), ny = new Float32Array(n);
    for (let k = 0; k < nr; k++) {
      const i = p.rim[2 * k], j = p.rim[2 * k + 1];
      const dx = position[3 * j] - position[3 * i], dy = position[3 * j + 1] - position[3 * i + 1];
      for (const q of [i, j]) {
        nx[q] += flip ? -dy : dy;
        ny[q] += flip ? dx : -dx;
      }
    }
    for (let k = 0; k < nr; k++) {
      const i = p.rim[2 * k], j = p.rim[2 * k + 1], q = 2 * n + 4 * k;
      [i, n + i, n + j, j].forEach((from, o) => {
        position.copyWithin(3 * (q + o), 3 * from, 3 * from + 3);
        uv.copyWithin(2 * (q + o), 2 * from, 2 * from + 2);
        const v = from % n, l = Math.hypot(nx[v], ny[v]) || 1;
        // (a mend's thin side is round: it mirrors the room, not the dark under the piece beside it)
        const lean = flush ? 0.77 : 0, out = Math.sqrt(1 - lean * lean);
        normal.set([(nx[v] / l) * out, (ny[v] / l) * out, lean], 3 * (q + o));
      });
      index.set(flip ? [q, q + 2, q + 1, q, q + 3, q + 2] : [q, q + 1, q + 2, q, q + 2, q + 3], m + 6 * k);
    }
    const skin: Skin3D = {
      version: site.spriteVersion, part: p.part, width: s.w, height: s.h,
      albedo: s.alb, normal: s.nrm, light: s.ext, surface: relief.surface, turn: [ux, uy, vx, vy], sizeMm: [s.w * mmPx, s.h * mmPx],
      topMm: relief.topMm * size, topZ: topZ(s.drape || eyes ? most : rest + AIR_MM), airy: s.drape || (layer.craft === 'cotton' && !wad), wool: layer.craft === 'cotton' && !wad, opacity, ...(layer.craft === 'eyes' && layer.bodyV === 2 ? { clear: true as const } : {}), ...(layer.craft === 'gold' && p.part === 'body' ? { metal: flush ? ('powder' as const) : (true as const) } : layer.craft === 'yarn' && layer.yarn === 'tinsel' ? { metal: 'tinsel' as const } : {}),
    };
    return {
      id: `${layer.id}#${p.part}`, layerId: layer.id, kind: 'craft', mesh: { position, normal, index, uv, topCount: m + 6 * nr }, meshVersion: version,
      color: relief.color, roughness: layer.craft === 'cotton' || layer.craft === 'yarn' ? 0.9 : 0.25, opacity, ior: 1.5, skin,
    };
  });
  solids.push(...body);
  relief.last = { key, solids };
  return solids;
}

/** Raises the ground to the thing's top, for what is glued on later. Returns its box and version (build.ts `placed`), null when it has no body. */
export function raiseOnCraft(g: Grid, site: CraftSite, solids: readonly Solid3D[]): { x0: number; y0: number; x1: number; y1: number; version: string } | null {
  // (nothing lies on a handle that stands: it goes over what is there)
  const body = solids.find((q) => q.skin?.part === 'body' || q.strand?.part === 'body' || (q.pom?.part === 'fur' && !q.stem) || (q.stem?.flat && (q.pom?.part === 'fur' || q.pom?.part === 'film')));
  if (!body) return null;
  const { sprite: s, at: [a, b, c, d, e, f] } = site;
  const size = Math.abs(site.layer.transform.scale);
  const rest = restOf(site, size), eyes = eyesOf(site, size);
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let k = 0; k < body.mesh.position.length; k += 3) {
    x0 = Math.min(x0, body.mesh.position[k]); x1 = Math.max(x1, body.mesh.position[k]);
    y0 = Math.min(y0, body.mesh.position[k + 1]); y1 = Math.max(y1, body.mesh.position[k + 1]);
  }
  const det = a * d - b * c, lies = site.cotton ? cottonGround(site, x0, y0, x1, y1) : null;
  for (let j = Math.max(0, Math.floor((y0 - g.y0) / g.cell)); j <= Math.min(g.h - 1, (y1 - g.y0) / g.cell); j++)
    for (let i = Math.max(0, Math.floor((x0 - g.x0) / g.cell)); i <= Math.min(g.w - 1, (x1 - g.x0) / g.cell); i++) {
      const X = g.x0 + i * g.cell - e, Y = g.y0 + j * g.cell - f;
      const x = Math.floor((d * X - c * Y) / det - s.x0), y = Math.floor((a * Y - b * X) / det - s.y0);
      if (x < 0 || y < 0 || x >= s.w || y >= s.h) continue;
      const q = y * s.w + x;
      if (s.alb[4 * q + 3] < 128) continue;
      const k = j * g.w + i, eye = eyes && nearer(eyes, x + s.x0, y + s.y0);
      g.z[k] = Math.max(g.z[k], (s.drape ? g.z[k] : lies ? lies(X + e, Y + f) : eye ? eye.c + eye.a * (X + e - eye.X) + eye.b * (Y + f - eye.Y) : rest) + s.geo[4 * q] * size * (lies ? PRESSED : site.low ? site.low(X + e, Y + f) : 1));
    }
  return { x0, y0, x1, y1, version: body.meshVersion };
}
